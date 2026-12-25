"""Gerçek kayıtlara bağlı asistanın testleri: araçlar, kurallı cevap ve modelin cevabı.

Hiçbir sağlayıcı gerçekten çağrılmaz. İstekler sahte taşıyıcıya gider.
Her test yazdığını geri alır.
"""

import json
from unittest.mock import patch

import frappe

from sales_partner_core import kararlar, sinama
from sales_partner_core.asistan import araclar as model_araclari
from sales_partner_core.asistan import calisma, canli, gercek
from sales_partner_core.asistan import gercek_araclar as araclar
from sales_partner_core.baglam import baglam_al
from sales_partner_core.crm import kayitlar
from sales_partner_core.crm.test_crm import OPERASYON, ORTAK, SAHIP
from sales_partner_core.crm.test_gercek_site import GercekSiteTesti
from sales_partner_core.yapay_zeka import cagri
from sales_partner_core.yapay_zeka.cekirdek.sinama import SahteTasiyici, ag_kilidini_kur, yanit
from sales_partner_core.yapay_zeka.depo import ANAHTAR as ANAHTAR_TABLOSU

ag_kilidini_kur()

ANAHTAR = "sk-ant-TEST-GIZLI-gercek-site-EEEE5555"


def yazi(metin: str):
    return yanit(200, {"content": [{"type": "text", "text": metin}], "stop_reason": "end_turn", "usage": {"input_tokens": 1, "output_tokens": 1}})


def arac(ad: str, **girdi):
    blok = {"type": "tool_use", "id": "t1", "name": ad, "input": girdi}
    return yanit(200, {"content": [blok], "stop_reason": "tool_use", "usage": {"input_tokens": 1, "output_tokens": 1}})


class AsistanTesti(GercekSiteTesti):
    def setUp(self):
        super().setUp()
        # Testler sınıf bitince geri alınır. Önceki testin anahtarı bu teste kalmasın.
        frappe.db.delete(ANAHTAR_TABLOSU)
        # Asistan her olayı kalıcı yazar. Testte yazılanlar geri alınabilsin diye kalıcı yazma ve geri alma durur.
        for hedef, ad in ((frappe.db, "commit"), (frappe.db, "rollback"), (frappe, "enqueue")):
            yama = patch.object(hedef, ad)
            yama.start()
            self.addCleanup(yama.stop)

    def calistir(self, kullanici, soru, *yanitlar, **ek):
        """Soruyu çalışma ucundan sorar ve işi hemen yürütür. Yanıt verilmezse sitede anahtar da yoktur."""
        frappe.set_user("Administrator")
        frappe.db.delete(ANAHTAR_TABLOSU)
        if yanitlar:
            durum, govde, _ = sinama.cagir("POST", "yapay-zeka/saglayicilar/anthropic/anahtarlar", {"etiket": "Ana", "api_key": ANAHTAR})
            self.assertEqual(durum, 201, govde)
        frappe.set_user(kullanici)
        kod = calisma.baslat({"soru": soru, **ek}, None)["kod"]
        self.tasiyici = SahteTasiyici(*yanitlar)
        with patch.object(cagri, "tasiyici", lambda: self.tasiyici):
            calisma.yurut(kod)
        frappe.set_user(kullanici)
        return kod, calisma.olaylar(kod, 0)[0]

    def giden(self, sira: int = -1) -> str:
        return json.dumps(self.tasiyici.cagrilar[sira]["govde"]["messages"], ensure_ascii=False)

    @staticmethod
    def metin(olaylar) -> str:
        return "".join(o["parca"] for o in olaylar if o["tur"] == "metin")

    @staticmethod
    def adimlar(olaylar) -> list:
        return [(o["adim"]["adim_no"], o["adim"]["arac"], o["adim"]["durum"]) for o in olaylar if o["tur"] == "adim"]


class TestAraclar(AsistanTesti):
    def test_telefon_ve_eposta_kapanir_diger_degerler_kalir(self):
        kapali = araclar.gizle({"a": ["Ara: +90 532 123 45 67", "yaz ali.veli@ornek.test"], "b": "0(532) 123-45-67", "c": 5321234567})
        self.assertNotRegex(str({k: kapali[k] for k in "ab"}), r"532|@")
        self.assertNotIn("532", araclar.gizle("2026-12-23 5321234567"))
        for acik in ("2026-12-23 14:30", "23.12.2026 14:30", "CRM-LEAD-2026-00012", "126.000,00 ₺", "2026-11"):
            self.assertEqual(araclar.gizle(acik), acik)

    def test_arac_sonucunda_iletisim_alani_yoktur(self):
        frappe.set_user(SAHIP)
        b = baglam_al()
        aday = araclar.aday_ara(b)["veri"]["adaylar"][0]
        firsat = araclar.firsat_ara(b)["veri"]["firsatlar"][0]
        for satir in (aday, firsat, araclar.kayit_oku(b, "aday", aday["kod"])["veri"]["kayit"]):
            self.assertFalse({"telefon", "eposta", "cep", "adres"} & set(satir))

    def test_kayit_okuma_en_yeni_notlari_verir(self):
        frappe.set_user(SAHIP)
        b = baglam_al()
        kod = araclar.aday_ara(b)["veri"]["adaylar"][0]["kod"]
        for no in range(1, 8):
            kayitlar.not_ekle(b, {"kayit_turu": "aday", "kayit_kodu": kod, "metin": f"Not {no}."})
        notlar = araclar.kayit_oku(b, "aday", kod)["veri"]["son_notlar"]
        self.assertEqual([n["metin"] for n in notlar], ["Not 3.", "Not 4.", "Not 5.", "Not 6.", "Not 7."])

    def test_ortak_yalniz_kendi_kayitlarini_ve_kendi_hakedisini_gorur(self):
        frappe.set_user(SAHIP)
        hepsi = araclar.firsat_ara(baglam_al(), yalniz_acik=False)["veri"]["sayi"]
        frappe.set_user(ORTAK)
        b = baglam_al()
        kendi = araclar.firsat_ara(b, yalniz_acik=False)["veri"]["sayi"]
        self.assertLess(kendi, hepsi)
        self.assertNotIn("sirkete_kalan", araclar.hakedis_ozeti(b)["veri"])
        self.assertEqual(araclar.karar_listele(b)["veri"], {})

    def test_satir_sayisi_sinirlidir_sayi_toplami_soyler(self):
        frappe.set_user(SAHIP)
        for adet, beklenen in ((2, 2), (0, 1), ("x", araclar.VARSAYILAN_SATIR), (999, araclar.EN_COK_SATIR)):
            veri = araclar.aday_ara(baglam_al(), adet=adet)["veri"]
            self.assertEqual(len(veri["adaylar"]), min(beklenen, veri["sayi"]))


class TestKuralliCevap(AsistanTesti):
    def sor(self, soru, kip="sor", kullanici=SAHIP, **kapsam):
        frappe.set_user(kullanici)
        return gercek.cevapla(baglam_al(), soru, kip, gercek.soru_kapsami({"kapsam": kapsam}))

    def test_soru_dogru_araca_gider(self):
        for soru, arac in (
            ("Günü geçen görevler hangileri?", "gorev_listele"),
            ("Fırsat listesi", "firsat_ara"),
            ("Açık fırsatların durumu nedir?", "firsat_ara"),
            ("Henüz görüşülmemiş adaylar hangileri?", "aday_ara"),
            ("Satış özetini anlatın.", "satis_raporu"),
            ("Bu ay ne kadar kazandım?", "hakedis_ozeti"),
            ("Hangi kararlar beni bekliyor?", "karar_listele"),
        ):
            self.assertEqual([a["arac"] for a in self.sor(soru)["adimlar"]], [arac], soru)

    def test_kayit_adi_ve_bakilan_kayit_ayrintiyi_acar(self):
        frappe.set_user(SAHIP)
        aday = araclar.aday_ara(baglam_al())["veri"]["adaylar"][0]
        cevap = self.sor(f"{aday['ad']} adayının durumu nedir?")
        self.assertIn(aday["ad"], cevap["cevap"])
        cevap = self.sor("Ne yapmalıyım?", nesne={"tur": "aday", "kimlik": aday["kod"]})
        self.assertEqual(cevap["adimlar"][0]["arac"], "kayit_oku")

    def test_hakedis_kaydinin_sorusu_hesap_aciklamasini_okur(self):
        frappe.set_user(SAHIP)
        ay = kararlar.bu_ay()
        aciklama = araclar.hesap_acikla(baglam_al(), "ay-kapanisi", ay)
        self.assertTrue(aciklama["ozet"])
        for soru in ("Ay kapanışı neden böyle? Bana açıklayın.", "Bu karar neden böyle? Bana açıklayın.", "Ne yapmalıyım?"):
            cevap = self.sor(soru, nesne={"tur": "ay-kapanisi", "kimlik": ay})
            self.assertEqual([a["arac"] for a in cevap["adimlar"]], ["hesap_acikla"], soru)
            self.assertIn(aciklama["ozet"], cevap["cevap"])
        # Ay kapanışını yalnız yönetim ekibi görür.
        cevap = self.sor("Ay kapanışı neden böyle?", kullanici=ORTAK, nesne={"tur": "ay-kapanisi", "kimlik": ay})
        self.assertEqual(cevap["adimlar"], [])
        self.assertNotIn(aciklama["ozet"], cevap["cevap"])

    def test_gorulemeyen_kaydin_bilgisi_verilmez(self):
        frappe.set_user(ORTAK)
        kendi = {f["kod"] for f in araclar.firsat_ara(baglam_al(), yalniz_acik=False, adet=20)["veri"]["firsatlar"]}
        frappe.set_user(SAHIP)
        yabanci = next(f for f in araclar.firsat_ara(baglam_al(), adet=20)["veri"]["firsatlar"] if f["kod"] not in kendi)
        cevap = self.sor("Ne yapmalıyım?", kullanici=ORTAK, nesne={"tur": "firsat", "kimlik": yabanci["kod"]})
        self.assertEqual(cevap["adimlar"], [])
        self.assertNotIn(yabanci["ad"], cevap["cevap"])

    def test_taninmayan_soru_uydurma_cevap_almaz(self):
        cevap = self.sor("Yarın hava nasıl olacak?")
        self.assertEqual((cevap["cevap"], cevap["adimlar"]), (gercek.ANLASILMADI, []))

    def test_yazma_istegi_ve_taslak_arac_calistirmaz(self):
        self.assertEqual(self.sor("Fırsatı kapat", "islem")["cevap"], gercek.REDDEDILEN_EMIR)
        self.assertEqual(self.sor("Bir mesaj yaz", "taslak")["cevap"], gercek.TASLAK_YOK)

    def test_uclar_gercek_sitede_ornek_veri_basligi_olmadan_calisir(self):
        durum, yanit, basliklar = self.istek(SAHIP, "GET", "asistan/oneriler")
        self.assertEqual(durum, 200)
        self.assertTrue(yanit["oneriler"])
        self.assertNotIn("X-Ornek-Veri", basliklar)
        durum, yanit, _ = self.istek(SAHIP, "POST", "asistan/sor", {"soru": "Fırsat listesi"})
        self.assertEqual((durum, yanit["uretim"]), (200, "kural"))


class TestYapayZeka(AsistanTesti):
    def test_adim_metin_ve_uretim_olay_olur(self):
        _, olaylar = self.calistir(SAHIP, "Adaylar nasıl?", arac("crm_listele", tur="aday"), yazi("Adaylar iyi gidiyor."))
        self.assertEqual(self.adimlar(olaylar), [(1, "crm_listele", "basladi"), (1, "crm_listele", "tamamlandi")])
        self.assertEqual(self.metin(olaylar), "Adaylar iyi gidiyor.")
        self.assertEqual((olaylar[-1]["bitti"]["sonuc"], olaylar[-1]["bitti"]["uretim"]), ("tamam", canli.URETIM_MODEL))

    def test_kurallarin_tanimadigi_soruyu_model_cevaplar(self):
        _, olaylar = self.calistir(SAHIP, "Selam", yazi("Merhaba."))
        self.assertEqual(self.metin(olaylar), "Merhaba.")

    def test_arac_soran_kullanicinin_izniyle_calisir(self):
        sayilar = []
        for kullanici in (SAHIP, ORTAK):
            _, olaylar = self.calistir(kullanici, "Fırsatlar?", arac("crm_listele", tur="firsat"), yazi("Tamam."))
            sayilar.append(next(o["adim"]["sonuc"] for o in olaylar if o["tur"] == "adim" and o["adim"]["durum"] == "tamamlandi"))
        self.assertNotEqual(*sayilar)

    def test_ornek_veri_araci_ve_ornek_gun_gercek_sitede_yoktur(self):
        frappe.set_user(SAHIP)
        b = baglam_al()
        self.assertNotIn("prim_senaryosu", model_araclari.Okuyucu(b, {"ay": kararlar.bu_ay(), "ortak_kodu": None}).araclar())
        self.calistir(SAHIP, "Selam", yazi("Merhaba."))
        self.assertIn(kararlar.bugun(), self.giden(0))

    def test_modelin_kararlari_gercek_kuyruktan_gelir(self):
        karar = {
            "proje": "istoc",
            "no": "K-AK",
            "tur": "ay_kapanisi",
            "baslik": "Deneme ayını kapatın",
            "aciklama": "x",
            "durum": "bekliyor",
            "son_tarih": None,
            "etki_tutari": None,
            "adres": "/yonetim",
        }
        with patch.object(kararlar, "proje_kararlari", return_value=[karar]):
            self.calistir(SAHIP, "Kararlar?", arac("bekleyen_kararlar"), yazi("Bir karar var."))
        self.assertIn("Deneme ayını kapatın", self.giden())

    def test_aramadaki_telefon_ve_eposta_modele_ve_kayda_gitmez(self):
        satir = {"tur": "aday", "kod": "ADY-0001", "ad": "Ada", "aciklama": "0532 123 45 67, ali@ornek.test"}
        with patch("sales_partner_core.crm.arama.ara", return_value={"sonuclar": [satir]}):
            kod, olaylar = self.calistir(SAHIP, "Bul", arac("crm_ara", sorgu="0532 123 45 67"), yazi("Ada bulundu."))
        kayit = frappe.get_all("SP Arac Cagrisi", {"calisma": kod}, pluck="girdi")
        self.assertNotRegex(json.dumps([olaylar, kayit]), r"532|ali@")
        sonuc = json.dumps(self.tasiyici.cagrilar[-1]["govde"]["messages"][-1], ensure_ascii=False)
        self.assertIn("Ada", sonuc)
        self.assertNotRegex(sonuc, r"532|ali@")

    def test_metindeki_telefon_ve_eposta_hicbir_aractan_modele_gitmez(self):
        frappe.set_user(SAHIP)
        aday = araclar.aday_ara(baglam_al())["veri"]["adaylar"][0]["kod"]
        frappe.db.set_value("CRM Lead", {"sp_kod": aday}, "sp_ihtiyac", "0532 123 45 67 ya da ali@ornek.test")
        frappe.db.set_value("CRM Task", {"sp_kod": ("is", "set"), "status": ("!=", "Done")}, "title", "0532 123 45 67 numarasını arayın")
        ilk, _ = self.calistir(SAHIP, "ali@ornek.test kim?", yazi("Bilmiyorum."))
        self.calistir(
            SAHIP, "0532 123 45 67 kimin?", arac("bugunun_isleri"), arac("crm_kayit_oku", tur="aday", kod=aday), yazi("Tamam."),
            onceki_calisma=ilk,
        )  # fmt: skip
        self.assertIn("[numara]", self.giden())
        self.assertIn("[e-posta]", self.giden())
        self.assertNotRegex(self.giden(), r"532 123|ali@")

    def test_servis_cevap_vermezse_gercek_kayitlardan_kuralli_cevap_gelir(self):
        beklenen = self.metin(self.calistir(SAHIP, "Fırsat listesi")[1])
        for hata in (yanit(401, {"type": "error", "error": {"type": "authentication_error", "message": ANAHTAR}}), yazi("  ")):
            _, olaylar = self.calistir(SAHIP, "Fırsat listesi", hata)
            self.assertEqual(self.metin(olaylar), beklenen)
            self.assertEqual((olaylar[-1]["bitti"]["sonuc"], olaylar[-1]["bitti"]["uretim"]), ("tamam", "kural"))
            self.assertNotIn(ANAHTAR, json.dumps(olaylar))
        self.assertFalse(frappe.get_all("Error Log", {"error": ("like", f"%{ANAHTAR}%")}))

    def test_konusma_yalniz_ayni_kullanicinin_gecmisiyle_surer(self):
        ilk, _ = self.calistir(SAHIP, "Adaylar?", yazi("Adaylar iyi."))
        self.calistir(SAHIP, "Kaçı yeni?", yazi("Birkaçı."), onceki_calisma=ilk)
        self.assertIn("Adaylar iyi.", self.giden(0))
        for kullanici, onceki in ((OPERASYON, ilk), (SAHIP, "calisma-yok"), (SAHIP, {"a": 1})):
            self.calistir(kullanici, "Kaçı yeni?", yazi("Birkaçı."), onceki_calisma=onceki)
            self.assertNotIn("Adaylar iyi.", self.giden(0))

    def test_baska_ortaga_baglanan_kullanici_eski_konusmayi_tasimaz(self):
        ilk, _ = self.calistir(ORTAK, "Adaylar?", yazi("Adaylar iyi."))
        frappe.db.set_value("SP Asistan Calismasi", ilk, "ortak_kodu", "baska-ortak")
        self.calistir(ORTAK, "Kaçı yeni?", yazi("Birkaçı."), onceki_calisma=ilk)
        self.assertNotIn("Adaylar iyi.", self.giden(0))

    def test_is_bitince_iscinin_kullanicisi_geri_gelir(self):
        frappe.set_user(SAHIP)
        kod = calisma.baslat({"soru": "Fırsat listesi"}, None)["kod"]
        frappe.set_user("Administrator")
        calisma.yurut(kod)
        self.assertEqual(frappe.session.user, "Administrator")

    def test_yazma_kipi_yapay_zekaya_gitmez(self):
        _, olaylar = self.calistir(SAHIP, "Fırsatı sil", yazi("Yaptım."), kip="islem")
        self.assertEqual((self.tasiyici.cagrilar, self.metin(olaylar)), ([], gercek.REDDEDILEN_EMIR))
