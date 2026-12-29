"""Bağımsız denetimin silme ve geri alma bulgularının testleri.

Kabul cümlesi: Silme, başka bir işi bozmaz. Geri gelen kayıt yalnız kendi eski bağlarına bağlanır.
Silinen kaydın bekleyen e-postası gitmez ve dosyası kimseye açılmaz.
"""

import json
from unittest.mock import MagicMock, patch

import frappe
import pymysql

from sales_partner_core import rest, sinama
from sales_partner_core.crm import depo, eposta, eposta_sonucu, erpnext_randevu, silme, silme_deposu
from sales_partner_core.crm.test_crm import OPERASYON, ORTAK, SAHIP, EpostaTesti
from sales_partner_core.crm.test_kisa_eposta import kisa
from sales_partner_core.crm.test_silme import DESTEK, SilmeTesti, goruntu

KURUM_ALANLARI = {"ad": "Eski Müşteri", "sektor": "Mobilya", "sehir": "Bursa", "sahip_kodu": "istoc-cozum-05"}


class DenetimTesti(SilmeTesti):
    def belge_adi(self, tablo: str, kod: str) -> str:
        return frappe.db.get_value(tablo, {"sp_kod": kod})

    def kurum_ac(self, ad: str = "Eski Müşteri") -> str:
        yanit = self.ekle(SAHIP, "crm/kurumlar", {"alanlar": {**KURUM_ALANLARI, "ad": ad}})
        return (yanit.get("kurum") or yanit)["kod"]

    def kisi_ac(self, ad: str = "Eski Kişi") -> str:
        alanlar = {"ad": ad, "eposta": f"{frappe.generate_hash(length=8)}@ornek.test", "sahip_kodu": "istoc-cozum-05"}
        yanit = self.ekle(SAHIP, "crm/kisiler", {"alanlar": alanlar})
        return (yanit.get("kisi") or yanit)["kod"]

    def baska_projenin_kurumu(self, ad: str) -> str:
        frappe.set_user("Administrator")
        return frappe.get_doc({"doctype": "CRM Organization", "organization_name": ad, "sp_sahip": self.sahip2}).insert().sp_kod

    def dosya_ekle(self, kod: str, kullanici: str = ORTAK) -> str:
        frappe.set_user(kullanici)
        form = {"kayit_turu": "aday", "kayit_kodu": kod, "dosya": ("Sozlesme.txt", b"gizli dosya")}
        durum, ek, _ = sinama.cagir("POST", "crm/ekler", form=form)
        self.assertEqual(durum, 201, ek)
        return ek["kod"]


class TestTabloYokken(DenetimTesti):
    """Yayından sonra `bench migrate` çalışmazsa silinen kayıt tablosu yoktur. Öteki işler yine sürer."""

    def setUp(self):
        super().setUp()
        self.kod = self.aday_ac(ORTAK, "Dolu")
        self.ek = self.dosya_ekle(self.kod)
        self.surumu = self.surum("adaylar", self.kod)
        gercek_oku, gercek_var = frappe.get_all, frappe.db.table_exists

        def oku(tablo, *girdiler, **adli):
            if tablo == silme_deposu.TABLO:
                raise pymysql.err.ProgrammingError(1146, "Table doesn't exist")
            return gercek_oku(tablo, *girdiler, **adli)

        def var(tablo, *girdiler, **adli):
            return tablo != silme_deposu.TABLO and gercek_var(tablo, *girdiler, **adli)

        for yama in (patch.object(frappe, "get_all", oku), patch.object(frappe.local.db, "table_exists", var)):
            yama.start()
            self.addCleanup(yama.stop)

    def test_urun_ozel_alan_ve_dosya_isleri_surer(self):
        self.ekle(SAHIP, "crm/urunler", {"alanlar": {"ad": "Yeni ürün", "birim_fiyat": 10, "kdv_yuzdesi": 20}})
        durum, yanit = self.istek(SAHIP, "POST", "crm/ozel-alanlar", {"alanlar": {"hedef": "aday", "etiket": "Araç sayısı", "tur": "sayi"}})
        self.assertIn(durum, (200, 201), yanit)
        self.assertEqual(self.istek(SAHIP, "DELETE", f"crm/ekler/{self.ek}")[0], 204)

    def test_silme_kapali_gorunur_ve_nedenini_soyler(self):
        izin = self.al(SAHIP, "crm/izinler")
        izin = izin.get("izinler") or izin
        for ad in ("kayit_silebilir", "kendi_kaydini_silebilir", "silinenleri_gorebilir"):
            self.assertIs(izin[ad], False, ad)
        self.ekle(ORTAK, "crm/notlar", {"kayit_turu": "aday", "kayit_kodu": self.kod, "metin": "Not."})
        notlar = [n for n in self.al(ORTAK, f"crm/adaylar/{self.kod}")["notlar"] if n.get("duzenlenebilir")]
        self.assertTrue(notlar)
        self.assertFalse(any(n["silinebilir"] for n in notlar))
        for yontem, yol, sorgu in (
            ("DELETE", f"crm/adaylar/{self.kod}", {"surum": self.surumu}),
            ("GET", f"crm/adaylar/{self.kod}/silme-onizleme", None),
            ("DELETE", "crm/notlar/NOT-0001", {"surum": "2026-01-01 00:00:00"}),
            ("GET", "crm/silinenler", None),
            ("POST", "crm/silinenler/SLN-0001/geri-al", None),
        ):
            durum, yanit = self.istek(SAHIP, yontem, yol, sorgu=sorgu)
            self.assertEqual([durum, yanit["kod"]], [409, "silme-hazir-degil"], yol)
            self.assertIn("Yöneticinize", yanit["mesaj"])
        self.assertTrue(frappe.db.exists("CRM Lead", {"sp_kod": self.kod}))

    def test_bugunku_kendi_notunu_geri_alma_eskisi_gibi_calisir(self):
        """Hızlı kayıt ekranı sürüm göndermez. O ekranın geri al düğmesi göçü beklemez."""
        self.ekle(ORTAK, "crm/notlar", {"kayit_turu": "aday", "kayit_kodu": self.kod, "metin": "Yanlış not."})
        kod = frappe.db.get_value("FCRM Note", {"content": ("like", "%Yanlış not.%")}, "sp_kod")
        yol = f"crm/notlar/{kod}"
        self.assertEqual(self.istek(SAHIP, "DELETE", yol)[1]["mesaj"], "Yalnız kendi yazdığınız notu geri alabilirsiniz.")
        yazildi = frappe.db.get_value("FCRM Note", {"sp_kod": kod}, "creation")
        frappe.db.set_value("FCRM Note", {"sp_kod": kod}, "creation", "2026-11-17 10:00:00", update_modified=False)
        self.assertEqual(self.istek(ORTAK, "DELETE", yol)[1]["kod"], "not-eski")
        frappe.db.set_value("FCRM Note", {"sp_kod": kod}, "creation", yazildi, update_modified=False)
        self.assertEqual(self.istek(ORTAK, "DELETE", yol)[0], 204)
        self.assertFalse(frappe.db.exists("FCRM Note", {"sp_kod": kod}))
        self.assertEqual(self.istek(ORTAK, "DELETE", yol)[0], 404)


class TestAyniAd(DenetimTesti):
    """Kayıt silinir ve aynı adla yeni kayıt açılır. Eski bağ yeni kayda kurulmaz."""

    def firsat_ve_kurumu_sil(self) -> tuple[str, str, str]:
        kurum = self.kurum_ac()
        firsat = self.belge_adi("CRM Deal", "FRS-0005")
        frappe.db.set_value("CRM Deal", firsat, "organization", self.belge_adi("CRM Organization", kurum), update_modified=False)
        silinen = self.sil("firsatlar", "FRS-0005")["silinen_kod"]
        return firsat, silinen, self.sil("kurumlar", kurum)["silinen_kod"]

    def test_ayni_adla_yeniden_acilan_kurum(self):
        _, firsat, _ = self.firsat_ve_kurumu_sil()
        self.kurum_ac()
        satir = self.listede(firsat)
        self.assertFalse(satir["geri_alinabilir"])
        self.assertIn("Önce o kaydı geri alın", satir["engel"])
        self.geri_al(firsat, beklenen=409)

    def test_ayni_adi_baska_proje_alirsa(self):
        ad, firsat, kurum = self.firsat_ve_kurumu_sil()
        yabanci = self.baska_projenin_kurumu("Eski Müşteri")
        self.geri_al(firsat, beklenen=409)
        self.geri_al(kurum)
        self.geri_al(firsat)
        bagli = frappe.db.get_value("CRM Deal", ad, "organization")
        self.assertNotEqual(bagli, self.belge_adi("CRM Organization", yabanci))
        self.assertEqual(frappe.db.get_value("CRM Organization", bagli, "sp_sahip"), ORTAK)

    def kurumun_kisisi(self, kurum: str, ad: str) -> str:
        kisi = self.kisi_ac(ad)
        frappe.db.set_value("Contact", self.belge_adi("Contact", kisi), "company_name", self.belge_adi("CRM Organization", kurum), update_modified=False)
        return kisi

    def kisinin_kurumu(self, kisi: str) -> str:
        return frappe.db.get_value("Contact", {"sp_kod": kisi}, "company_name")

    def test_yeni_adla_donen_kurumun_kisileri_de_tasinir(self):
        """Kişi kurumun adını düz metin olarak taşır. Taşınmazsa başka projenin kurumunda görünürdü."""
        kurum = self.kurum_ac()
        kalan, degisen, once, sonra = (self.kurumun_kisisi(kurum, ad) for ad in ("Kalan Kişi", "Değişen Kişi", "Önce Silinen", "Sonra Silinen"))
        silinen_once = self.sil("kisiler", once)["silinen_kod"]
        silinen = self.sil("kurumlar", kurum)["silinen_kod"]
        silinen_sonra = self.sil("kisiler", sonra)["silinen_kod"]
        frappe.db.set_value("Contact", {"sp_kod": degisen}, "company_name", "Başka Kurum", update_modified=False)
        self.baska_projenin_kurumu("Eski Müşteri")
        self.geri_al(silinen)
        yeni_ad = self.belge_adi("CRM Organization", kurum)
        self.assertNotEqual(yeni_ad, "Eski Müşteri")
        self.geri_al(silinen_once)
        self.geri_al(silinen_sonra)
        self.assertEqual([self.kisinin_kurumu(k) for k in (kalan, once, sonra)], [yeni_ad] * 3)
        self.assertEqual(self.kisinin_kurumu(degisen), "Başka Kurum")

    def test_baska_projenin_kisisi_kurumla_tasinmaz(self):
        kurum = self.kurum_ac()
        kendi = self.kurumun_kisisi(kurum, "Bizim Kişi")
        frappe.set_user("Administrator")
        yabanci = frappe.get_doc({"doctype": "Contact", "first_name": "Öteki Projenin Kişisi", "sp_sahip": self.sahip2, "company_name": "Eski Müşteri"}).insert()
        silinen = self.sil("kurumlar", kurum)["silinen_kod"]
        kisiler = silme_deposu.veriyi_oku(frappe.db.get_value(silme_deposu.TABLO, silinen, "veri"))["kurum_kisileri"]
        self.assertEqual([k["kod"] for k in kisiler], [kendi])
        self.baska_projenin_kurumu("Eski Müşteri")
        self.geri_al(silinen)
        self.assertEqual(frappe.db.get_value("Contact", yabanci.name, "company_name"), "Eski Müşteri")

    def test_kisi_kurumdan_once_donerse_kurumla_tasinir(self):
        kurum = self.kurum_ac()
        kisi = self.kurumun_kisisi(kurum, "Erken Dönen")
        silinen_kisi = self.sil("kisiler", kisi)["silinen_kod"]
        silinen = self.sil("kurumlar", kurum)["silinen_kod"]
        self.baska_projenin_kurumu("Eski Müşteri")
        self.geri_al(silinen_kisi)
        self.geri_al(silinen)
        self.assertEqual(self.kisinin_kurumu(kisi), self.belge_adi("CRM Organization", kurum))

    def test_adayin_yazdigi_kurum_adi_degismez(self):
        """Adayın kurumu serbest metindir ve hiçbir kuruma bağlanmaz. Geri gelen aday yazıldığı gibi döner."""
        kurum = self.kurum_ac()
        aday = self.aday_ac(ORTAK, "Metin")
        frappe.db.set_value("CRM Lead", {"sp_kod": aday}, "organization", "Eski Müşteri", update_modified=False)
        silinen_aday = self.sil("adaylar", aday)["silinen_kod"]
        silinen = self.sil("kurumlar", kurum)["silinen_kod"]
        self.baska_projenin_kurumu("Eski Müşteri")
        self.geri_al(silinen)
        self.geri_al(silinen_aday)
        self.assertEqual(frappe.db.get_value("CRM Lead", {"sp_kod": aday}, "organization"), "Eski Müşteri")

    def test_ayni_adla_yeniden_acilan_kisi(self):
        kisi = self.kisi_ac()
        firsat = self.belge_adi("CRM Deal", "FRS-0005")
        frappe.set_user("Administrator")
        belge = frappe.get_doc("CRM Deal", firsat)
        belge.append("contacts", {"contact": self.belge_adi("Contact", kisi)})
        belge.save()
        silinen = self.sil("firsatlar", "FRS-0005")["silinen_kod"]
        silinen_kisi = self.sil("kisiler", kisi)["silinen_kod"]
        yeni = self.belge_adi("Contact", self.kisi_ac())
        self.assertEqual(yeni, "Eski Kişi")
        self.geri_al(silinen)
        self.assertFalse(frappe.db.exists("CRM Contacts", {"parent": firsat, "contact": yeni}))
        # Eski kişi dönünce bağ da döner. Kişinin adı dolu olduğu için adına kodu eklenir.
        self.geri_al(silinen_kisi)
        eski = self.belge_adi("Contact", kisi)
        self.assertNotEqual(eski, yeni)
        self.assertEqual(frappe.db.count("CRM Contacts", {"parent": firsat, "contact": eski}), 1)

    def test_kopan_bag_ayni_adli_yeni_kuruma_yazilmaz(self):
        for yeni_ac in (lambda: self.kurum_ac("Şube"), lambda: self.baska_projenin_kurumu("Şube")):
            frappe.db.savepoint("ayni_ad")
            ust, sube = self.kurum_ac("Merkez"), self.kurum_ac("Şube")
            frappe.db.set_value("CRM Organization", self.belge_adi("CRM Organization", sube), "sp_ust_kurum", self.belge_adi("CRM Organization", ust))
            silinen_ust = self.sil("kurumlar", ust)["silinen_kod"]
            silinen_sube = self.sil("kurumlar", sube)["silinen_kod"]
            yeni = yeni_ac()
            self.geri_al(silinen_ust)
            self.assertFalse(frappe.db.get_value("CRM Organization", self.belge_adi("CRM Organization", yeni), "sp_ust_kurum"))
            # Bağ, silinmiş duran şubenin verisinde bekler.
            veri = json.loads(frappe.db.get_value(silme_deposu.TABLO, silinen_sube, "veri"))
            self.assertEqual(veri["satirlar"][0]["d"]["sp_ust_kurum"], self.belge_adi("CRM Organization", ust))
            frappe.db.rollback(save_point="ayni_ad")

    def test_adlari_yer_degistiren_kurumlar_karismaz(self):
        ust, alt = self.kurum_ac("Bir Kurum"), self.kurum_ac("İki Kurum")
        adlar = {k: self.belge_adi("CRM Organization", k) for k in (ust, alt)}
        veri = {
            "satirlar": [{"tablo": "CRM Organization", "d": {"name": "X", "sp_ust_kurum": adlar[ust], "tradehub_parent_org": adlar[alt]}}],
            "dis": {"CRM Organization": {adlar[ust]: {"kod": alt, "ad": "a"}, adlar[alt]: {"kod": ust, "ad": "b"}}},
            "kopanlar": [], "dosyalar": [],
        }  # fmt: skip
        self.assertEqual(silme_deposu.kayip_baglar(veri), [])
        d = veri["satirlar"][0]["d"]
        self.assertEqual([d["sp_ust_kurum"], d["tradehub_parent_org"]], [adlar[alt], adlar[ust]])

    def test_tirnakli_ad_bekleyen_verilerde_bulunur(self):
        for ad in ('Bir "Tırnak" Kurum', "Ters\\Çizgi", "Yüzde%_Kurum"):
            veri = json.dumps({"satirlar": [{"tablo": "CRM Organization", "d": {"name": ad}}]}, ensure_ascii=False)
            satir = {"tur": "kurumlar", "kod": "KRM-9", "tablo": "CRM Organization", "belge_adi": ad, "silen": SAHIP, "zaman": depo.simdi(), "veri": veri}
            kod = silme_deposu.sakla(satir)
            self.assertEqual(silme_deposu._Bekleyenler()._bul("CRM Organization", ad, None)[0], kod, ad)


class TestErpnextKancasi(DenetimTesti):
    def test_kisinin_erpnext_sorunu_geri_almada_baglanir(self):
        """ERPNext kişi silinince `Issue.contact` alanını boşaltır. Geri alma bağı yeniden kurar."""
        if not frappe.db.table_exists("Issue"):
            self.skipTest("ERPNext kurulu değil.")
        kisi = self.kisi_ac()
        ad = self.belge_adi("Contact", kisi)
        frappe.set_user("Administrator")
        sorun = frappe.get_doc({"doctype": "Issue", "subject": "Deneme", "contact": ad})
        sorun.name = "DENEME-SORUN"
        sorun.db_insert()
        silinen = self.sil("kisiler", kisi)["silinen_kod"]
        self.assertFalse(frappe.db.get_value("Issue", sorun.name, "contact"))
        self.geri_al(silinen)
        self.assertEqual(frappe.db.get_value("Issue", sorun.name, "contact"), ad)


class TestKanitTeklifi(DenetimTesti):
    def test_teklifi_giden_kayip_firsatin_kurumu_ve_kisisi_silinmez(self):
        kurum, kisi = self.kurum_ac(), self.kisi_ac()
        firsat = self.belge_adi("CRM Deal", "FRS-0005")
        baglar = {"organization": self.belge_adi("CRM Organization", kurum), "contact": self.belge_adi("Contact", kisi)}
        frappe.db.set_value("CRM Deal", firsat, baglar, update_modified=False)
        frappe.db.set_value("SP CRM Teklif", "TKL-0002", "firsat", firsat, update_modified=False)
        for durum in ("gonderildi", "red", "kabul"):
            frappe.db.set_value("SP CRM Teklif", "TKL-0002", "durum", durum, update_modified=False)
            for tur, kod in (("kurumlar", kurum), ("kisiler", kisi)):
                on = self.onizle(tur, kod)
                self.assertFalse(on["silinebilir"], (durum, tur))
                self.assertIn("gönderilmiş ya da karara bağlanmış 1 teklifi var", on["engel"])
                self.assertIn("kaydı düzeltin", on["engel"])
                self.assertEqual(self.sil(tur, kod, beklenen=409)["mesaj"], on["engel"])
        frappe.db.set_value("SP CRM Teklif", "TKL-0002", "durum", "taslak", update_modified=False)
        self.assertTrue(self.onizle("kurumlar", kurum)["silinebilir"])

    def test_firsati_silinen_aday_nedenini_soyler(self):
        kod = self.firsat_ac(ORTAK, "Deneme")
        aday = frappe.db.get_value("CRM Lead", frappe.db.get_value("CRM Deal", {"sp_kod": kod}, "lead"), "sp_kod")
        self.assertNotIn("silindi", self.onizle("adaylar", aday)["engel"])
        self.sil("firsatlar", kod)
        self.assertIn("o fırsat silindi", self.onizle("adaylar", aday)["engel"])


class TestTalepTuru(DenetimTesti):
    def test_gelmeyen_tur_kalir_acik_null_kaldirir(self):
        frappe.db.set_single_value("HD Settings", "default_ticket_type", None)
        kod = self.al(SAHIP, "crm/destek/talepler")["talepler"][0]["kod"]
        ad = self.belge_adi("HD Ticket", kod)
        tur = self.al(DESTEK, "crm/sema/destek-talep-duzenle")["sema"]["properties"]["tur"]["enum"][0]
        frappe.db.set_value("HD Ticket", ad, "ticket_type", tur, update_modified=False)
        for ek, beklenen in (({}, tur), ({"tur": None}, None)):
            yanit = self.al(SAHIP, f"crm/destek/talepler/{kod}")
            alanlar = {k: v for k, v in yanit["form_degerleri"].items() if v is not None and k != "tur"}
            govde = {"alanlar": {**alanlar, **ek}, "surum": yanit["talep"]["surum"]}
            durum, yanit = self.istek(SAHIP, "PATCH", f"crm/destek/talepler/{kod}", govde)
            self.assertEqual(durum, 200, yanit)
            self.assertEqual(frappe.db.get_value("HD Ticket", ad, "ticket_type") or None, beklenen)


class TestListeHizi(DenetimTesti):
    def test_not_gorev_ve_gorusme_silme_butun_listeyi_okumaz(self):
        hedef = {"kayit_turu": "aday", "kayit_kodu": self.aday_ac(ORTAK, "Hız")}
        self.ekle(ORTAK, "crm/notlar", {**hedef, "metin": "Hız notu."})
        self.ekle(ORTAK, "crm/gorevler", {**hedef, "alanlar": {"baslik": "Hız görevi.", "bitis_tarihi": "2026-11-20"}})
        self.ekle(ORTAK, "crm/hareketler", {**hedef, "alanlar": {"tur": "arama", "ozet": "Hız görüşmesi."}})
        a = self.al(SAHIP, f"crm/adaylar/{hedef['kayit_kodu']}")
        satirlar = {
            "notlar": next(n for n in a["notlar"] if n["metin"] == "Hız notu."),
            "gorevler": next(g for g in a["gorevler"] if g["baslik"] == "Hız görevi."),
            "hareketler": next(h for h in a["hareketler"] if h["ozet"] == "Hız görüşmesi."),
        }
        okunan, gercek = [], depo.Depo._adaylari_oku

        def oku(d, filters):
            okunan.append(filters)
            return gercek(d, filters)

        with patch.object(depo.Depo, "_adaylari_oku", oku):
            for tur, s in satirlar.items():
                self.sil(tur, s["kod"], surum=s["surum"])
        self.assertTrue(okunan)
        # Süzgeç yoksa bütün adaylar okunur. Çok adlı süzgeç de listedeki öteki satırların adaylarını okur.
        self.assertFalse([f for f in okunan if not f or len(f.get("name", ("in", []))[1]) > 1], "Başka adaylar da okundu.")

    def test_liste_tek_depo_kullanir_ve_kurum_butun_adaylari_okumaz(self):
        for no in range(3):
            self.sil("kurumlar", self.kurum_ac(f"Silinen {no}"))
        kurum = self.kurum_ac("Işıl & Çağrı Mob. A.Ş.")
        lead = self.belge_adi("CRM Lead", self.aday_ac(ORTAK, "Benzer"))
        frappe.db.set_value("CRM Lead", lead, "organization", "IŞIL ÇAĞRI  mob", update_modified=False)
        with patch.object(silme, "Depo", wraps=depo.Depo) as acilan:
            self.al(SAHIP, "crm/silinenler")
        self.assertEqual(acilan.call_count, 1)
        with patch.object(depo.Depo, "adaylar", property(lambda d: self.fail("Bütün adaylar okundu."))):
            self.assertIn("1 açık adayı var", self.onizle("kurumlar", kurum)["engel"])


class TestKilitlenme(DenetimTesti):
    def test_kilitlenme_yeniden_deneyin_yaniti_olur(self):
        for hata in (frappe.QueryDeadlockError, frappe.QueryTimeoutError):
            with patch.object(frappe.local.db, "rollback") as geri:
                yanit = rest.calistir(MagicMock(side_effect=hata("kilit")))
            geri.assert_called_once()
            self.assertEqual([yanit.status_code, json.loads(yanit.get_data())["kod"]], [409, "kayit-mesgul"])


class TestRandevuSaati(DenetimTesti):
    def randevu_ver(self, kod: str, tur: str = "ziyaret") -> str:
        govde = {"tur": tur, "tarih": "2026-11-19", "saat": "14:30"}
        durum, yanit = self.istek(ORTAK, "POST", f"crm/adaylar/{kod}/randevu", govde, basliklar={"Idempotency-Key": f"denetim-{kod}-000001"})
        self.assertIn(durum, (200, 201), yanit)
        return frappe.db.get_value("CRM Task", {"sp_randevu_turu": tur, "reference_docname": self.belge_adi("CRM Lead", kod)}, "name")

    def acilmadi(self, gorev: str, yanit: dict) -> None:
        self.assertIn("1 randevunun saati geçti ya da doldu", yanit["cumle"])
        durum, randevu = frappe.db.get_value("CRM Task", gorev, ["status", "sp_randevu"])
        self.assertEqual(durum, "Canceled")
        if erpnext_randevu.kurulu():
            self.assertEqual(frappe.db.get_value("Appointment", randevu, "status"), "Closed")

    def test_saati_baskasina_verilen_randevu_acilmaz(self):
        gorev = self.randevu_ver("ADY-0002")
        silinen = self.sil("adaylar", "ADY-0002")["silinen_kod"]
        self.randevu_ver(self.aday_ac(ORTAK, "Yeni"))
        self.acilmadi(gorev, self.geri_al(silinen))

    def test_saati_gecen_randevu_acilmaz(self):
        gorev = self.randevu_ver("ADY-0002")
        kod = frappe.db.get_value("CRM Task", gorev, "sp_kod")
        silinen = self.sil("gorevler", kod)["silinen_kod"]
        with patch.dict(frappe.conf, {"sp_bugun": "2026-11-25"}):
            self.acilmadi(gorev, self.geri_al(silinen))

    def test_saati_bos_randevu_acilir(self):
        gorev = self.randevu_ver("ADY-0002")
        self.assertIn("Saat geçtiyse ya da dolduysa açılmaz.", self.onizle("adaylar", "ADY-0002")["cumle"])
        yanit = self.geri_al(self.sil("adaylar", "ADY-0002")["silinen_kod"])
        self.assertTrue(yanit["cumle"].endswith("geri alındı."), yanit)
        self.assertNotEqual(frappe.db.get_value("CRM Task", gorev, "status"), "Canceled")


class TestGizlilik(DenetimTesti):
    def test_geri_alinan_notun_metni_arsivde_kalmaz(self):
        self.ekle(ORTAK, "crm/notlar", {"kayit_turu": "aday", "kayit_kodu": "ADY-0002", "metin": "Gizli not metni."})
        kod = frappe.db.get_value("FCRM Note", {"content": ("like", "Gizli not%")}, "sp_kod")
        durum, yanit = self.istek(ORTAK, "DELETE", f"crm/notlar/{kod}")
        self.assertEqual(durum, 200, yanit)
        self.assertIn("Gizli not", frappe.db.get_value(silme_deposu.TABLO, yanit["silinen_kod"], "ad"))
        self.geri_al(yanit["silinen_kod"], ORTAK)
        satir = frappe.db.get_value(silme_deposu.TABLO, yanit["silinen_kod"], "*", as_dict=True)
        self.assertNotIn("Gizli not", json.dumps(satir, default=str, ensure_ascii=False))

    def test_arsiv_satirini_sistem_yoneticisi_de_silemez(self):
        self.assertFalse(any(i.delete or i.write or i.create for i in frappe.get_meta(silme_deposu.TABLO).permissions))

    def test_dosyayi_yukleyen_kisi_silinen_dosyayi_acamaz(self):
        kod = self.aday_ac(ORTAK, "Dosyalı")
        dosya = frappe.db.get_value("SP CRM Ek", self.dosya_ekle(kod), "dosya")
        frappe.db.set_value("File", dosya, "owner", ORTAK, update_modified=False)
        frappe.get_doc({"doctype": "DocShare", "share_doctype": "File", "share_name": dosya, "user": OPERASYON, "read": 1}).db_insert()
        once = goruntu()
        silinen = self.sil("adaylar", kod)["silinen_kod"]
        for kullanici in (ORTAK, OPERASYON):
            frappe.set_user(kullanici)
            self.assertFalse(frappe.get_doc("File", dosya).has_permission("read"), kullanici)
            self.assertFalse(frappe.get_doc("File", dosya).is_downloadable(), kullanici)
        self.geri_al(silinen)
        self.esit(once, goruntu())

    def test_kalan_kayittan_da_silinen_ortak_dosya_geri_gelir(self):
        kod = self.aday_ac(ORTAK, "Dosyalı")
        ek = self.dosya_ekle(kod)
        dosya = frappe.db.get_value("SP CRM Ek", ek, "dosya")
        frappe.set_user("Administrator")
        oteki = frappe.copy_doc(frappe.get_doc("SP CRM Ek", ek))
        kurum = self.belge_adi("CRM Organization", "KRM-0001")
        oteki.update({"kayit_turu": "kurum", "belge_turu": "CRM Organization", "belge_adi": kurum})
        oteki.insert(ignore_permissions=True)
        frappe.db.set_value("File", dosya, {"attached_to_doctype": "CRM Organization", "attached_to_name": kurum, "owner": ORTAK})
        silinen = self.sil("adaylar", kod)["silinen_kod"]
        self.assertEqual(self.istek(SAHIP, "DELETE", f"crm/ekler/{oteki.name}")[0], 204)
        frappe.set_user(ORTAK)
        self.assertFalse(frappe.get_doc("File", dosya).has_permission("read"))
        self.geri_al(silinen)
        satir = frappe.db.get_value("File", dosya, ["attached_to_doctype", "attached_to_name", "owner"])
        self.assertEqual(satir, ("CRM Lead", self.belge_adi("CRM Lead", kod), ORTAK))
        self.assertEqual(self.istek(ORTAK, "GET", f"crm/ekler/{ek}")[1], b"gizli dosya")


class TestBekleyenEposta(DenetimTesti, EpostaTesti):
    def gonder(self, tur: str, kod: str):
        self.ol(ORTAK)
        frappe.set_user(ORTAK)
        return frappe.get_doc("SP Eposta Gonderimi", eposta.gonder(self.b, kisa(tur, kod))["kod"])

    def test_silinen_kaydin_bekleyen_epostasi_gitmez(self):
        for tur, yol, kod in (("aday", "adaylar", "ADY-0002"), ("firsat", "firsatlar", "FRS-0005")):
            kayit = self.gonder(tur, kod)
            kuyruk = kayit.kuyruk_kaydi
            self.assertEqual(frappe.db.get_value("Email Queue", kuyruk, "status"), "Not Sent")
            self.assertIn("Sırada bekleyen 1 e-posta gitmeyecek.", self.onizle(yol, kod)["cumle"])
            silinen = self.sil(yol, kod)["silinen_kod"]
            frappe.set_user("Administrator")
            belge = frappe.get_doc("Email Queue", kuyruk)
            self.assertFalse(belge.is_to_be_sent(), tur)
            self.geri_al(silinen)
            donen = frappe.get_doc("SP Eposta Gonderimi", kayit.name)
            self.assertEqual([donen.durum, donen.neden], ["hata", "silindi"])
            olaylar = [h for h in self.al(SAHIP, f"crm/{yol}/{kod}")["hareketler"] if h["tur"] == "eposta-gitmedi" or "posta" in str(h.get("cumle"))]
            self.assertIn("durdu", json.dumps(olaylar, ensure_ascii=False))

    def test_yazismasi_olmayan_kaydin_silinmesi_baska_kuyruk_satirina_dokunmaz(self):
        """Yazışması olmayan kuyruk satırının `communication` alanı boş metin olabilir. O satır başka işindir."""
        kayit = self.gonder("aday", "ADY-0002")
        frappe.db.set_value("Email Queue", kayit.kuyruk_kaydi, {"communication": "", "reference_name": "baska"}, update_modified=False)
        for tur, kod in (("kurumlar", self.kurum_ac()), ("kisiler", self.kisi_ac())):
            self.sil(tur, kod)
        self.assertEqual(frappe.db.get_value("Email Queue", kayit.kuyruk_kaydi, "status"), "Not Sent")

    def test_silinen_kaydin_mailgun_isi_eposta_gondermez(self):
        kayit = self.gonder("aday", "ADY-0002")
        frappe.db.set_value("SP Eposta Gonderimi", kayit.name, {"gonderim_yolu": "mailgun-api", "kuyruk_kaydi": None})
        silinen = self.sil("adaylar", "ADY-0002")["silinen_kod"]
        frappe.set_user("Administrator")
        with patch.object(eposta, "_mailgun_cagir") as cagri:
            eposta.mailgun_ile_gonder(kayit.name)
            self.geri_al(silinen)
            frappe.set_user("Administrator")
            eposta.mailgun_ile_gonder(kayit.name)
        cagri.assert_not_called()

    def test_mailguna_verilmis_olabilecek_eposta_geri_gelince_yeniden_gonderilemez(self):
        """İş e-postayı verdikten sonra ölmüş olabilir. Kayıt bunu bilmez, bu yüzden e-posta ikinci kez gitmez."""
        kayit = self.gonder("aday", "ADY-0002")
        frappe.db.set_value("SP Eposta Gonderimi", kayit.name, {"gonderim_yolu": "mailgun-api", "kuyruk_kaydi": None})
        self.geri_al(self.sil("adaylar", "ADY-0002")["silinen_kod"])
        donen = frappe.get_doc("SP Eposta Gonderimi", kayit.name)
        self.assertEqual([donen.durum, donen.neden], ["hata", "belirsiz"])
        self.assertFalse(eposta_sonucu.yanit(donen)["yeniden_gonderilebilir"])

    def test_o_anda_giden_eposta_silmeyi_bekletmez(self):
        self.gonder("aday", "ADY-0002")
        surum = self.surum("adaylar", "ADY-0002")
        gercek = frappe.local.db.get_values

        def mesgul(tablo, *girdiler, **adli):
            if tablo == "SP Eposta Gonderimi" and adli.get("wait") is False:
                raise frappe.QueryTimeoutError
            return gercek(tablo, *girdiler, **adli)

        with patch.object(frappe.local.db, "get_values", mesgul):
            durum, yanit = self.istek(SAHIP, "DELETE", "crm/adaylar/ADY-0002", sorgu={"surum": surum})
        self.assertEqual([durum, yanit["kod"]], [409, "gonderim-suruyor"])


class TestGorusmeSonucuOlayi(DenetimTesti):
    def test_olay_silinince_durum_ve_takip_gorevi_kalir(self):
        """Takip günü yazan olay, görevden ayrı bir yazıdır. Durumu değiştiren olay ise sistem olayıdır ve silinmez."""
        kod = self.aday_ac(ORTAK, "Sonuç")
        durum, yanit = self.istek(ORTAK, "POST", f"crm/adaylar/{kod}/gorusme-sonucu", {"not": "Konuştuk.", "takip_tarihi": "2026-11-25", "gorusme_turu": "arama"})
        self.assertEqual(durum, 200, yanit)
        lead = self.belge_adi("CRM Lead", kod)
        olay = frappe.db.get_value("SP CRM Hareket", {"belge_adi": lead, "tur": "arama"})
        aday, gorevler = (lambda: frappe.db.get_value("CRM Lead", lead, "*")), (lambda: frappe.db.count("CRM Task", {"reference_docname": lead}))
        once, sayi = aday(), gorevler()
        surum = next(h for h in yanit["hareketler"] if h["kod"] == olay)["surum"]
        silinen = self.istek(ORTAK, "DELETE", f"crm/hareketler/{olay}", sorgu={"surum": surum})
        self.assertEqual(silinen[0], 200, silinen)
        self.assertEqual([aday(), gorevler()], [once, sayi])
        self.assertTrue(frappe.db.exists("CRM Task", {"reference_docname": lead, "due_date": ("like", "2026-11-25%"), "status": "Todo"}))
        self.geri_al(silinen[1]["silinen_kod"], ORTAK)
        self.assertEqual([aday(), gorevler()], [once, sayi])


class TestListeVeDizin(DenetimTesti):
    def test_verisi_olmayan_satir_listeye_girmez(self):
        kalan = self.sil("adaylar", self.aday_ac(ORTAK, "Dolu Satır"))["silinen_kod"]
        once = self.al(SAHIP, "crm/silinenler")
        bos = self.sil("adaylar", self.aday_ac(ORTAK, "Boş Satır"))["silinen_kod"]
        for deger in (None, ""):
            frappe.db.set_value(silme_deposu.TABLO, bos, "veri", deger, update_modified=False)
            sonra = self.al(SAHIP, "crm/silinenler")
            self.assertIn(kalan, [s["silinen_kod"] for s in sonra["satirlar"]])
            self.assertEqual(sonra, once)

    def test_arama_dizini_hatasi_kesinlesen_istegi_dusurmez(self):
        with (
            patch.object(silme_deposu.frappe.db, "sql", side_effect=frappe.QueryTimeoutError),
            patch.object(silme_deposu.frappe, "logger") as gunluk,
        ):
            silme_deposu._dizine_yaz("delete from `__global_search` where name = %s", ("x",))
        gunluk.return_value.exception.assert_called_once()
