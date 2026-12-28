"""Bildirim tercihlerinin ve e-posta kanalının testleri.

Kabul cümlesi: Kullanıcı hangi bildirimi hangi yoldan da alacağını kendisi seçer. Bütün yollar kapalı başlar.
Açık yoldan her bildirim bir kez gider. Yolun hatası kullanıcının işini durdurmaz.

Testler gerçek e-posta göndermez. E-posta Frappe'nin kuyruğuna yazılır ve test sonunda geri alınır.
Anlık bildirim servisine istek gitmez. Dağıtım testleri `anlik_bildirim.sirala` işlevini taklit eder. Bir test gerçek
işlevle kuyruğa girişi sayar.
"""

import sys
from types import SimpleNamespace
from unittest.mock import patch

import frappe

from sales_partner_core.crm import bildirim, bildirim_eposta, bildirim_tercihi, eposta
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, OPERASYON, ORTAK, SAHIP
from sales_partner_core.crm.test_proje_yalitimi import YalitimTesti

YOL = "crm/bildirimler/tercihler"
TABLO = "SP CRM Bildirim"


class TercihTesti(YalitimTesti):
    def setUp(self):
        super().setUp()
        self.sifirla()

    def tearDown(self):
        self.sifirla()
        # Hata günlüğü tablosu işlemle geri alınmaz. Testin yazdığı satır burada silinir.
        frappe.db.delete("Error Log", {"method": ("like", "Bildirim gönderilemedi%")})
        super().tearDown()

    def sifirla(self):
        """Test isteği kesinleştirmez. Bekleyen işler bir sonraki teste kalmaz."""
        bildirim_eposta._unut()
        frappe.db.after_commit.reset()

    def ac(self, kullanici: str, **turler) -> dict:
        """`ac(ORTAK, atama=("eposta",))`: verilen türlerde yazan yolları açar, ötekileri kapatır."""
        surum = self.istek(kullanici, "GET", YOL)[1]["surum"]
        govde = {
            "surum": surum,
            "turler": [
                {"tur": tur.replace("_", "-"), "eposta": "eposta" in yollar, "anlik": "anlik" in yollar}
                for tur, yollar in turler.items()
            ],
        }
        durum, yanit = self.istek(kullanici, "PUT", YOL, govde)
        self.assertEqual(durum, 200, yanit)
        return yanit

    def yaz(self, alici: str = ORTAK, tur: str = "atama", kayit: tuple = ("aday", "ADY-0001"), kaynak=None) -> str | None:
        """Bildirimi yazar ve adını döner."""
        once = set(frappe.get_all(TABLO, filters={"alici": alici}, pluck="name", limit=0))
        bildirim._ekle(alici, tur, "Size “Ayşe <b>Korkmaz</b>” adlı aday atandı.", *kayit, kaynak=kaynak)
        yeni = set(frappe.get_all(TABLO, filters={"alici": alici}, pluck="name", limit=0)) - once
        return yeni.pop() if yeni else None

    def isler(self) -> list[list[str]]:
        """İstek kesinleşseydi başlayacak e-posta işleri. Her iş bir alıcının bildirimlerini taşır."""
        with patch.object(frappe, "enqueue") as kuyruk:
            bildirim_eposta.ise_ver()
        self.assertTrue(all(c.args == ("sales_partner_core.crm.bildirim_eposta.gonder",) for c in kuyruk.call_args_list))
        return [c.kwargs["bildirimler"] for c in kuyruk.call_args_list]

    def hesap_ac(self) -> None:
        """Projenin gönderime açık e-posta hesabı. Parola yoktur ve bağlantı kurulmaz."""
        ad = frappe.db.get_value("SP Eposta Ayarlari", "istoc", "eposta_hesabi")
        if not eposta.eposta_hesabi(ad, "istoc"):
            hesap = frappe.get_doc(
                {"doctype": "Email Account", "email_account_name": "Bildirim deneme", "email_id": "satis@ornek.test", "sp_proje": "istoc"}
            )
            hesap.flags.ignore_validate = True
            hesap.insert(ignore_permissions=True)
            frappe.db.set_value("Email Account", hesap.name, "enable_outgoing", 1)
            frappe.db.set_value("SP Eposta Ayarlari", "istoc", "eposta_hesabi", hesap.name)
        frappe.db.set_value(
            "SP Eposta Ayarlari", "istoc", {"gonderim_yolu": "frappe-hesabi", "gonderen_adi": "Satış", "gonderen_adresi": "satis@ornek.test", "yanit_adresi": None}
        )


class TestTercihUclari(TercihTesti):
    def test_butun_yollar_kapali_baslar_ve_okuma_kayit_acmaz(self):
        for kullanici in (SAHIP, MUHASEBE, OPERASYON, LIDER, ORTAK, self.ikinci["ortak"]):
            durum, yanit = self.istek(kullanici, "GET", YOL)
            self.assertEqual([durum, yanit["surum"]], [200, "0"])
            self.assertEqual([t["tur"] for t in yanit["turler"]], list(bildirim_tercihi.TURLER))
            self.assertFalse(any(t["eposta"] or t["anlik"] for t in yanit["turler"]), kullanici)
        self.assertEqual(frappe.db.count(bildirim_tercihi.TABLO), 0)

    def test_tur_listesi_bildirim_tablosunun_turleridir(self):
        self.assertEqual(frappe.get_meta(TABLO).get_field("tur").options.split("\n"), list(bildirim_tercihi.TURLER))

    def test_iki_yol_ayri_acilir_ve_istekte_olmayan_tur_degismez(self):
        self.ac(ORTAK, atama=("eposta",), musteri_yaniti=("anlik",))
        yanit = self.ac(ORTAK, teklif=("eposta", "anlik"))
        acik = {(t["tur"], k) for t in yanit["turler"] for k in ("eposta", "anlik") if t[k]}
        self.assertEqual(acik, {("atama", "eposta"), ("musteri-yaniti", "anlik"), ("teklif", "eposta"), ("teklif", "anlik")})
        for tur in bildirim_tercihi.TURLER:
            for kanal in bildirim_tercihi.KANALLAR:
                self.assertEqual(bildirim_tercihi.kanal_acik(ORTAK, tur, kanal), (tur, kanal) in acik)
        self.assertFalse(bildirim_tercihi.kanal_acik(ORTAK, "yok", "eposta"))
        self.assertFalse(bildirim_tercihi.kanal_acik(ORTAK, "atama", "sms"))
        # Tercih kişiseldir. Başka kullanıcıyı ve öteki projeyi etkilemez.
        self.assertFalse(bildirim_tercihi.kanal_acik(LIDER, "atama", "eposta"))
        self.assertFalse(bildirim_tercihi.kanal_acik(self.ikinci["ortak"], "atama", "eposta"))
        self.assertEqual(self.istek(ORTAK, "GET", YOL)[1], yanit)
        frappe.set_user("Administrator")
        cumle = frappe.get_all("SP CRM Denetim", filters={"kullanici": ORTAK}, order_by="creation desc, name desc", limit=1, pluck="cumle")[0]
        self.assertTrue(cumle.endswith("kendi bildirim tercihlerini değiştirdi."), cumle)

    def test_baska_projeye_gecen_kullanicinin_yollari_kapali_baslar(self):
        self.ac(ORTAK, atama=("eposta",))
        frappe.db.set_value("SP Kullanici Profili", {"kullanici": ORTAK}, "proje", "segika")
        frappe.clear_cache(user=ORTAK)
        self.assertFalse(bildirim_tercihi.kanal_acik(ORTAK, "atama", "eposta"))

    def test_eski_surum_409_alir(self):
        govde = {"surum": "0", "turler": [{"tur": "atama", "eposta": True, "anlik": False}]}
        self.assertEqual(self.istek(ORTAK, "PUT", YOL, govde)[0], 200)
        durum, hata = self.istek(ORTAK, "PUT", YOL, {**govde, "turler": [{"tur": "atama", "eposta": False, "anlik": False}]})
        self.assertEqual([durum, hata["kod"]], [409, "surum-eski"])
        self.assertTrue(bildirim_tercihi.kanal_acik(ORTAK, "atama", "eposta"))

    def test_bozuk_istek_400_alir_ve_kayit_acmaz(self):
        satir = {"tur": "atama", "eposta": True, "anlik": False}
        for turler in (None, [], "atama", [{**satir, "tur": "yok"}], [{**satir, "tur": ["atama"]}], [satir, satir], [{**satir, "eposta": 1}], [{"tur": "atama", "eposta": True}], [None]):
            durum, hata = self.istek(ORTAK, "PUT", YOL, {"surum": "0", "turler": turler})
            self.assertEqual([durum, hata["kod"]], [400, "tercih-gecersiz"], turler)
        self.assertEqual(frappe.db.count(bildirim_tercihi.TABLO), 0)

    def test_oturumsuz_istek_ve_frappe_yolu_kapalidir(self):
        self.assertEqual(self.istek("Guest", "GET", YOL)[0], 401)
        self.assertEqual(self.istek("Guest", "PUT", YOL, {})[0], 401)
        self.ac(ORTAK, atama=("eposta",))
        for kullanici in (SAHIP, ORTAK, self.ikinci["sahip"]):
            frappe.set_user(kullanici)
            for izin in ("read", "write", "create", "delete"):
                self.assertFalse(frappe.has_permission(bildirim_tercihi.TABLO, izin), f"{kullanici} {izin}")

    def test_eposta_ayari_eksikse_yanit_bunu_soyler(self):
        frappe.db.set_value("SP Eposta Ayarlari", "istoc", "gonderen_adresi", None)
        yanit = self.istek(ORTAK, "GET", YOL)[1]
        self.assertFalse(yanit["eposta_hazir"])
        self.assertEqual(yanit["eposta_cumlesi"], "Şu an e-posta gitmez. İşletme sahibi önce e-posta ayarlarını tamamlamalı.")
        self.hesap_ac()
        yanit = self.istek(ORTAK, "GET", YOL)[1]
        self.assertEqual([yanit["eposta_hazir"], yanit["eposta_cumlesi"]], [True, f"E-postalar {ORTAK} adresine gider."])


class TestDagitim(TercihTesti):
    def test_kapali_yola_hicbir_sey_verilmez(self):
        with patch.dict(sys.modules, {"sales_partner_core.crm.anlik_bildirim": None}):
            self.assertTrue(self.yaz())
            self.ac(ORTAK, teklif=("eposta", "anlik"))
            self.assertTrue(self.yaz(tur="atama"))
        self.assertEqual(self.isler(), [])
        self.assertEqual(frappe.db.count("Error Log", {"method": ("like", "Bildirim gönderilemedi%")}), 0)

    def test_acik_yol_bildirimi_adiyla_alir(self):
        self.ac(ORTAK, atama=("eposta",), dosya=("anlik",), talep=("eposta", "anlik"))
        gelen: list[str] = []
        modul = SimpleNamespace(sirala=lambda bildirim_adi: gelen.append(bildirim_adi))
        # `from sales_partner_core.crm import anlik_bildirim` önce paketin özelliğine bakar.
        import sales_partner_core.crm as paket

        with patch.object(paket, "anlik_bildirim", modul, create=True):
            atama, dosya, talep = (self.yaz(tur=tur) for tur in ("atama", "dosya", "talep"))
        self.assertEqual(gelen, [dosya, talep])
        # Bir istekte aynı kişiye yazılan bildirimler tek işte gider. İş ikinci kez başlamaz.
        self.assertEqual(self.isler(), [[atama, talep]])
        self.assertEqual(self.isler(), [])

    def test_anlik_bildirim_yalniz_yol_aciksa_ve_bir_kez_kuyruga_girer(self):
        """Gerçek `anlik_bildirim.sirala` çalışır. Kuyruk taklittir."""
        from sales_partner_core.crm import anlik_bildirim

        frappe.get_doc(
            {"doctype": anlik_bildirim.TABLO, "kullanici": ORTAK, "ozet": "a" * 64, "cihaz_adi": "Deneme", "adres": "https://web.push.apple.com/x", "acik_anahtar": "x", "gizli": "x"}
        ).insert(ignore_permissions=True, ignore_mandatory=True)

        def anlik_isler() -> list[str]:
            return [c.kwargs["bildirim_adi"] for c in kuyruk.call_args_list if c.args[0].endswith("anlik_bildirim.gonder")]

        with patch.object(frappe, "enqueue") as kuyruk:
            self.assertTrue(self.yaz())
            self.ac(ORTAK, atama=("eposta",))
            self.assertTrue(self.yaz())
            self.assertEqual(anlik_isler(), [])
            self.ac(ORTAK, atama=("anlik",))
            ad = self.yaz(kaynak="atama:deneme")
            self.assertIsNone(self.yaz(kaynak="atama:deneme"))
            self.assertEqual(anlik_isler(), [ad])
            self.ac(ORTAK, atama=())
            self.assertTrue(self.yaz())
            self.assertEqual(anlik_isler(), [ad])

    def test_ayni_kaynak_ikinci_kez_dagitilmaz(self):
        self.ac(ORTAK, hatirlatma=("eposta",))
        ilk = self.yaz(tur="hatirlatma", kaynak="gorev:GRV-9999")
        self.assertIsNone(self.yaz(tur="hatirlatma", kaynak="gorev:GRV-9999"))
        self.assertEqual(self.isler(), [[ilk]])

    def test_her_alicinin_kendi_isi_vardir(self):
        self.ac(ORTAK, atama=("eposta",))
        self.ac(LIDER, atama=("eposta",))
        birinci, ikinci = self.yaz(ORTAK), self.yaz(LIDER)
        self.assertEqual(sorted(self.isler()), sorted([[birinci], [ikinci]]))

    def test_yolun_hatasi_bildirimi_ve_oteki_yolu_durdurmaz_gunluge_yazilir(self):
        self.ac(ORTAK, atama=("eposta", "anlik"))

        def bozuk(bildirim_adi):
            frappe.db.set_value(TABLO, bildirim_adi, "cumle", "Yarım kalan yazı")
            raise RuntimeError("kanal kapalı")

        import sales_partner_core.crm as paket

        with patch.object(paket, "anlik_bildirim", SimpleNamespace(sirala=bozuk), create=True):
            ad = self.yaz()
        self.assertNotEqual(frappe.db.get_value(TABLO, ad, "cumle"), "Yarım kalan yazı")
        self.assertEqual(self.isler(), [[ad]])
        self.assertTrue(frappe.db.exists("Error Log", {"method": "Bildirim gönderilemedi: anlik"}))

    def test_kuyruk_calismazsa_kullanicinin_isi_surer(self):
        self.ac(ORTAK, atama=("eposta",))
        self.assertTrue(self.yaz())
        with patch.object(frappe, "enqueue", side_effect=RuntimeError("kuyruk kapalı")), patch.object(frappe, "logger") as gunluk:
            bildirim_eposta.ise_ver()
        gunluk.return_value.exception.assert_called_once()

    def test_geri_alinan_istek_eposta_isi_birakmaz(self):
        bildirim_eposta.sirala("BLD-0001", ORTAK)
        bildirim_eposta._unut()
        self.assertEqual(self.isler(), [])


class TestEpostaKanali(TercihTesti):
    def setUp(self):
        super().setUp()
        self.hesap_ac()
        self.ac(ORTAK, atama=("eposta",), talep=("eposta",))
        frappe.set_user("Administrator")

    def gonderim(self, ad: str):
        return frappe.get_doc(eposta.GONDERIM_TABLOSU, ad)

    def test_eposta_kuyruga_projenin_gonderen_adresiyle_ve_bir_kez_girer(self):
        # Bağlantının kökü site ayarından gelir. Test, çalıştığı sitenin ayarına güvenmez.
        self.addCleanup(frappe.conf.__setitem__, "sp_on_yuz_adresi", frappe.conf.get("sp_on_yuz_adresi"))
        frappe.conf.sp_on_yuz_adresi = "https://ornek.test/panel"
        ad = self.yaz()
        kayit = self.gonderim(bildirim_eposta.gonder([ad]))
        self.assertEqual(
            [kayit.kullanici, kayit.alici_adresi, kayit.proje, kayit.tur, kayit.belge_adi, kayit.gonderen, kayit.yanit_adresi, kayit.konu],
            [ORTAK, ORTAK, "istoc", "bildirim", ad, "Satış <satis@ornek.test>", "satis@ornek.test", "Yeni bildiriminiz var"],
        )
        self.assertIn("Size “Ayşe &lt;b&gt;Korkmaz&lt;/b&gt;” adlı aday atandı.", kayit.html)
        self.assertIn("https://ornek.test/panel/crm/adaylar/ADY-0001", kayit.html)
        self.assertIn("/panel/crm/bildirimler", kayit.duz_metin)
        kuyruk = frappe.get_doc("Email Queue", kayit.kuyruk_kaydi)
        self.assertEqual([r.recipient for r in kuyruk.recipients], [ORTAK])
        self.assertIsNone(bildirim_eposta.gonder([ad]))
        self.assertEqual(frappe.db.count(eposta.GONDERIM_TABLOSU, {"anahtar": f"bildirim:{ad}"}), 1)

    def test_cok_bildirim_tek_epostada_gider_ve_sayi_sinirlidir(self):
        adlar = [self.yaz(kayit=("talep", "TLP-0001"), tur="talep") for _ in range(bildirim_eposta.EN_COK_SATIR + 3)]
        kayit = self.gonderim(bildirim_eposta.gonder(adlar))
        self.assertEqual(kayit.konu, "23 yeni bildiriminiz var")
        self.assertEqual(kayit.html.count("/crm/destek/TLP-0001"), bildirim_eposta.EN_COK_SATIR)
        self.assertIn("Ayrıca 3 bildiriminiz daha var.", kayit.duz_metin)

    def test_arada_kapatilan_tercih_kapali_hesap_ve_eksik_ayar_eposta_gondermez(self):
        ad = self.yaz()
        self.ac(ORTAK, atama=())
        frappe.set_user("Administrator")
        self.assertIsNone(bildirim_eposta.gonder([ad]))
        self.ac(ORTAK, atama=("eposta",))
        frappe.set_user("Administrator")
        frappe.db.set_value("User", ORTAK, "enabled", 0)
        self.assertIsNone(bildirim_eposta.gonder([ad]))
        frappe.db.set_value("User", ORTAK, "enabled", 1)
        frappe.db.set_value("SP Eposta Ayarlari", "istoc", "gonderen_adresi", None)
        self.assertIsNone(bildirim_eposta.gonder([ad]))
        self.assertIsNone(bildirim_eposta.gonder(["BLD-YOK"]))
        self.assertEqual(frappe.db.count(eposta.GONDERIM_TABLOSU, {"tur": "bildirim"}), 0)

    def test_baskasinin_bildirimi_ayni_epostaya_girmez(self):
        self.ac(LIDER, atama=("eposta",))
        frappe.set_user("Administrator")
        benim, onun = self.yaz(ORTAK), self.yaz(LIDER, kayit=("aday", "ADY-0002"))
        kayit = self.gonderim(bildirim_eposta.gonder([benim, onun]))
        self.assertEqual(kayit.konu, "Yeni bildiriminiz var")
        self.assertNotIn("ADY-0002", kayit.html)

    def test_mailgun_yolunda_is_kesinlesince_baslar(self):
        ayar = frappe.get_doc("SP Eposta Ayarlari", "istoc")
        ayar.update({"gonderim_yolu": "mailgun-api", "alan_adi": "mg.ornek.test", "api_tabani": "https://api.mailgun.net", "api_anahtari": "deneme"})
        ayar.save(ignore_permissions=True)
        ad = self.yaz()
        with patch.object(frappe, "enqueue") as kuyruk:
            gonderim = bildirim_eposta.gonder([ad])
        self.assertEqual(kuyruk.call_args.args, ("sales_partner_core.crm.eposta.mailgun_ile_gonder",))
        self.assertEqual([kuyruk.call_args.kwargs["gonderim"], kuyruk.call_args.kwargs["enqueue_after_commit"]], [gonderim, True])
        self.assertFalse(self.gonderim(gonderim).kuyruk_kaydi)

    def test_dosya_ekleme_ucu_ve_hatirlatma_okumasi_acik_yola_is_birakir(self):
        """Uçtan uca: kayda dosya eklenir ya da görevin günü gelir. Bildirim ucun kendisinden doğar."""
        ortak, sahip = self.ikinci["ortak"], self.ikinci["sahip"]
        self.ac(ortak, dosya=("eposta",), hatirlatma=("eposta",))
        self.sifirla()
        self.ekle(
            sahip, "crm/ekler", form={"kayit_turu": "aday", "kayit_kodu": self.kodlar["aday"], "dosya": ("ikinci.txt", b"metin")}
        )
        frappe.set_user("Administrator")
        (adlar,) = self.isler()
        self.assertEqual({frappe.db.get_value(TABLO, ad, "tur") for ad in adlar}, {"dosya"})
        self.assertEqual({frappe.db.get_value(TABLO, ad, "alici") for ad in adlar}, {ortak})
        # Okuma ucu hatırlatmayı yazar ve yazıyı kesinleştirir. E-posta işi de o zaman başlar.
        frappe.db.delete(TABLO, {"alici": ortak, "tur": "hatirlatma"})
        with patch.object(frappe, "enqueue") as kuyruk:
            self.assertEqual(self.istek(ortak, "GET", "crm/bildirimler")[0], 200)
            bildirim_eposta.ise_ver()
        (adlar,) = [c.kwargs["bildirimler"] for c in kuyruk.call_args_list]
        self.assertEqual([frappe.db.get_value(TABLO, ad, "tur") for ad in adlar], ["hatirlatma"])
