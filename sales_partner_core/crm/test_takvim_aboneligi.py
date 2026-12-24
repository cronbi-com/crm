"""Telefon takviminin testleri.

Kabul cümlesi: Her kullanıcı kendi telefon takvimini yönetici kurulumu olmadan açar. Takvim uygulaması adresi
oturum açmadan okur ve yalnız o kullanıcının açık görevlerini görür. Yenilenen ve kapatılan adres çalışmaz.
"""

import re
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm import takvim_aboneligi as takvim
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, ORTAK, SAHIP, CrmTesti

YOL = "crm/telefon-takvimi"
GECERSIZ = (404, "takvim-gecersiz")


class TakvimTesti(CrmTesti):
    def setUp(self):
        super().setUp()
        frappe.db.delete(takvim.TABLO)
        self.sayaci_sifirla()

    def tearDown(self):
        self.sayaci_sifirla()
        super().tearDown()

    def sayaci_sifirla(self):
        for anahtar in frappe.cache.get_keys("rl:"):
            frappe.cache.delete(anahtar)

    def istek(self, kullanici: str, yontem: str, yol: str = YOL):
        frappe.set_user(kullanici)
        durum, yanit, _ = sinama.cagir(yontem, yol)
        self.assertEqual(durum, 200, yanit)
        return yanit

    def belirtec(self, yanit: dict) -> str:
        yol = parse_qs(urlsplit(yanit["adres"]).query)["yol"][0]
        return re.fullmatch(r"takvim-aboneligi/(.+)\.ics", yol).group(1)

    def oku(self, belirtec: str, uygulama: str = "iOS/18.1 dataaccessd/1.0"):
        frappe.set_user("Guest")
        durum, govde, basliklar = sinama.cagir("GET", f"takvim-aboneligi/{belirtec}.ics", basliklar={"User-Agent": uygulama})
        self.assertEqual(frappe.session.user, "Guest")
        return durum, govde.decode("utf-8") if isinstance(govde, bytes) else govde, basliklar

    def gecersiz_mi(self, belirtec: str):
        durum, govde, _ = self.oku(belirtec)
        self.assertEqual((durum, govde["kod"]), GECERSIZ)

    def kendi_gorevleri(self, kullanici: str) -> list[dict]:
        """Kullanıcının sorumlusu olduğu açık görevler. Beklenen sonuç görev listesinden hesaplanır."""
        ad = frappe.db.get_value("User", kullanici, "full_name")
        gorevler = self.istek(kullanici, "GET", "crm/gorevler")["gorevler"]
        return [g for g in gorevler if g["durum"] == "acik" and g["sorumlu_adi"] == ad]

    def basliklari(self, dosya: str) -> list[str]:
        duz = dosya.replace("\r\n ", "")
        return sorted(s[len("SUMMARY:") :].replace("\\,", ",").replace("\\;", ";") for s in duz.split("\r\n") if s.startswith("SUMMARY:"))


class TestAdres(TakvimTesti):
    def test_her_rol_takvimini_yonetici_kurulumu_olmadan_acar(self):
        for kullanici in (ORTAK, LIDER, SAHIP, MUHASEBE):
            self.assertFalse(self.istek(kullanici, "GET")["acik"])
            yanit = self.istek(kullanici, "POST")
            self.assertTrue(yanit["acik"], kullanici)
            self.assertEqual(self.oku(self.belirtec(yanit))[0], 200, kullanici)

    def test_ayni_adres_yeniden_verilir_ve_uc_baglanti_ayni_belirteci_tasir(self):
        ilk = self.istek(ORTAK, "POST")
        self.assertEqual(self.istek(ORTAK, "POST"), ilk)
        self.assertEqual(self.istek(ORTAK, "GET"), ilk)
        belirtec = self.belirtec(ilk)
        self.assertGreaterEqual(len(belirtec), 43)
        self.assertTrue(ilk["telefon_adresi"].startswith("webcal://"))
        self.assertTrue(ilk["telefon_adresi"].endswith(f"{belirtec}.ics"))
        google = parse_qs(urlsplit(ilk["google_adresi"]).query)["cid"][0]
        self.assertEqual(google, ilk["telefon_adresi"])
        outlook = parse_qs(urlsplit(ilk["outlook_adresi"]).query)["url"][0]
        self.assertEqual(outlook, ilk["adres"])

    def test_yenilenen_ve_kapatilan_adres_calismaz(self):
        eski = self.belirtec(self.istek(ORTAK, "POST"))
        yeni = self.belirtec(self.istek(ORTAK, "POST", f"{YOL}/yenile"))
        self.assertNotEqual(eski, yeni)
        self.gecersiz_mi(eski)
        self.assertEqual(self.oku(yeni)[0], 200)
        self.assertFalse(self.istek(ORTAK, "DELETE")["acik"])
        self.gecersiz_mi(yeni)
        self.assertFalse(self.istek(ORTAK, "DELETE")["acik"])

    def test_kapali_takvim_yenilenmez(self):
        frappe.set_user(ORTAK)
        self.assertEqual(sinama.cagir("POST", f"{YOL}/yenile")[0], 404)

    def test_baska_kullanicinin_adresi_gorunmez_ve_degismez(self):
        ortak = self.istek(ORTAK, "POST")
        self.assertFalse(self.istek(SAHIP, "GET")["acik"])
        self.istek(SAHIP, "DELETE")
        self.assertEqual(self.istek(ORTAK, "GET"), ortak)

    def test_belirtec_duz_metin_saklanmaz(self):
        belirtec = self.belirtec(self.istek(ORTAK, "POST"))
        satir = frappe.db.sql(f"select * from `tab{takvim.TABLO}`", as_dict=True)
        self.assertEqual(len(satir), 1)
        self.assertNotIn(belirtec, str(satir))

    def test_dis_erisim_yalniz_internet_adresinde_vardir(self):
        for adres, beklenen in (
            ("https://crm.ornek.com/api", True), ("http://crm.ornek.com/api", False), ("http://localhost:8510/api", False),
            ("https://panel.localhost/api", False), ("https://192.168.1.4/api", False), ("https://8.8.8.8/api", True),
        ):  # fmt: skip
            self.assertEqual(takvim.internetten_ulasilir(adres), beklenen, adres)


class TestDosya(TakvimTesti):
    def test_dosyada_yalniz_kullanicinin_kendi_acik_gorevleri_vardir(self):
        toplam = 0
        for kullanici in (ORTAK, LIDER, SAHIP):
            beklenen = sorted(g["baslik"] for g in self.kendi_gorevleri(kullanici))
            durum, dosya, basliklar = self.oku(self.belirtec(self.istek(kullanici, "POST")))
            self.assertEqual(durum, 200)
            self.assertEqual(self.basliklari(dosya), beklenen, kullanici)
            self.assertTrue(basliklar["Content-Type"].startswith("text/calendar"))
            self.assertEqual(basliklar["Cache-Control"], "no-store")
            toplam += len(beklenen)
        self.assertGreater(toplam, 0)

    def test_biten_gorev_takvimden_cikar(self):
        belirtec = self.belirtec(self.istek(ORTAK, "POST"))
        gorev = self.kendi_gorevleri(ORTAK)[0]
        once = self.oku(belirtec)[1].count("BEGIN:VEVENT")
        frappe.set_user("Administrator")
        frappe.db.set_value("CRM Task", {"sp_kod": gorev["kod"]}, "status", "Done")
        self.assertEqual(self.oku(belirtec)[1].count("BEGIN:VEVENT"), once - 1)

    def test_saati_olan_gorev_saatinde_saatsiz_gorev_butun_gun_durur(self):
        belirtec = self.belirtec(self.istek(ORTAK, "POST"))
        gorev = self.kendi_gorevleri(ORTAK)[0]
        self.assertIn("DTSTART;VALUE=DATE:", self.oku(belirtec)[1])
        frappe.db.set_value("CRM Task", {"sp_kod": gorev["kod"]}, "due_date", "2026-11-20 14:30:00")
        with patch.object(frappe.utils, "get_system_timezone", return_value="Europe/Istanbul"):
            dosya = self.oku(belirtec)[1]
        self.assertIn("DTSTART:20261120T113000Z\r\nDTEND:20261120T120000Z\r\n", dosya)

    def test_baslik_dosyaya_yeni_alan_ekleyemez_ve_satirlar_75_bayti_asmaz(self):
        belirtec = self.belirtec(self.istek(ORTAK, "POST"))
        gorev = self.kendi_gorevleri(ORTAK)[0]
        kotu = "Şu müşteriyi arayın, sonra yazın; çok önemli\nATTENDEE:mailto:x@ornek.test " + "ğüşiöç" * 10
        frappe.db.set_value("CRM Task", {"sp_kod": gorev["kod"]}, "title", kotu)
        dosya = self.oku(belirtec)[1]
        satirlar = dosya.split("\r\n")
        self.assertFalse([s for s in satirlar if s.startswith("ATTENDEE")])
        self.assertNotIn("\n", dosya.replace("\r\n", ""))
        self.assertLessEqual(max(len(s.encode("utf-8")) for s in satirlar), 75)
        self.assertIn("arayın\\, sonra yazın\\; çok önemli\\nATTENDEE", dosya.replace("\r\n ", ""))

    def test_okuyan_uygulama_ve_zamani_ekranda_yazar(self):
        yanit = self.istek(ORTAK, "POST")
        self.assertIsNone(yanit["son_okuma_cumlesi"])
        self.oku(self.belirtec(yanit))
        self.assertRegex(self.istek(ORTAK, "GET")["son_okuma_cumlesi"], r"^iPhone Takvimi görevlerinizi en son .+ günü saat \d\d\.\d\d okudu\.$")
        self.oku(self.belirtec(yanit), "Google-Calendar-Importer")
        self.assertIn("Google Takvim", self.istek(ORTAK, "GET")["son_okuma_cumlesi"])


    def test_tarayicida_acilan_adres_takvim_okumasi_sayilmaz(self):
        belirtec = self.belirtec(self.istek(ORTAK, "POST"))
        for tarayici in (
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.1 Safari/605.1.15",
            "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1",
        ):
            self.assertEqual(self.oku(belirtec, tarayici)[0], 200)
            self.assertIsNone(self.istek(ORTAK, "GET")["son_okuma_cumlesi"])

    def test_ayni_anda_acan_iki_sekmeden_ikincisi_yazilan_adresi_okur(self):
        """Yazma başkasında kaldıysa eski görüntü bırakılır. Yoksa ekran takvimi kapalı sanır."""
        with patch.object(takvim, "_yaz", side_effect=frappe.UniqueValidationError), patch.object(frappe.db, "rollback") as geri_al:
            self.istek(ORTAK, "POST")
        geri_al.assert_called()


class TestGuvenlik(TakvimTesti):
    def test_oturumlu_kisi_adresi_acinca_oturum_verisi_kalir(self):
        belirtec = self.belirtec(self.istek(ORTAK, "POST"))
        frappe.set_user(SAHIP)
        veri = frappe._dict(csrf_token="deneme-belirteci")
        frappe.local.session.sid, frappe.local.session.data = "deneme-oturumu", veri
        durum, _, _ = sinama.cagir("GET", f"takvim-aboneligi/{belirtec}.ics")
        self.assertEqual(durum, 200)
        self.assertEqual([frappe.session.user, frappe.session.sid], [SAHIP, "deneme-oturumu"])
        self.assertIs(frappe.session.data, veri)

    def test_sistem_yoneticisi_baskasinin_belirtecini_okuyamaz(self):
        self.istek(ORTAK, "POST")
        frappe.set_user("Administrator")
        belge = frappe.get_doc(takvim.TABLO, {"kullanici": ORTAK})
        with self.assertRaises(frappe.PermissionError):
            belge.get_password("belirtec")

    def test_sema_hatasinda_belirtec_hata_kaydina_yazilmaz(self):
        belirtec = self.belirtec(self.istek(ORTAK, "POST"))
        hata = frappe.db.ProgrammingError(1146, "Table yok")
        with patch.object(takvim, "takvim_dosyasi", side_effect=hata), patch.object(frappe, "log_error") as kayit, patch.object(frappe.db, "rollback"), patch.object(frappe.db, "commit"):
            self.assertEqual(self.oku(belirtec)[0], 409)
        self.assertIn("takvim-aboneligi/***", kayit.call_args.kwargs["message"])
        self.assertNotIn(belirtec, str(kayit.call_args))

    def test_bilinmeyen_ve_bozuk_belirtec_ayni_yaniti_alir(self):
        for belirtec in ("x" * 43, "kisa", "a.b"):
            self.gecersiz_mi(belirtec)

    def test_hesabi_kapatilan_kisinin_adresi_calismaz(self):
        belirtec = self.belirtec(self.istek(ORTAK, "POST"))
        frappe.db.set_value("User", ORTAK, "enabled", 0)
        self.gecersiz_mi(belirtec)

    def test_crmden_cikarilan_kisinin_adresi_calismaz(self):
        belirtec = self.belirtec(self.istek(ORTAK, "POST"))
        with patch.object(takvim, "crm_baglami", side_effect=takvim.ApiHatasi(403, "profil-yok", "Yok.")):
            self.gecersiz_mi(belirtec)

    def test_istek_sayisi_sinirlidir(self):
        durumlar = [self.oku("x" * 43)[0] for _ in range(takvim.ACIK_UC_SINIRI + 1)]
        self.assertEqual(set(durumlar[:-1]), {404})
        self.assertEqual(durumlar[-1], 429)
