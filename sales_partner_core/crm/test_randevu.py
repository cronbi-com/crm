"""Müşterinin randevu almasının testleri.

Kabul cümlesi: Satış temsilcisi müşteriye bir bağlantı gönderir. Müşteri oturum açmadan boş bir saat seçer.
Randevu CRM'e görev olarak düşer, durum “Planlandı” olur ve temsilci haber alır. Aynı saat iki kişiye verilmez.
"""

import re
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm import randevu
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, ORTAK, CrmTesti
from sales_partner_core.crm.yetki import satis_ekibi_var

ADAY = "ADY-0001"
OTEKI_ADAY = "ADY-0007"
# Örnek verinin günü 18 Kasım 2026 Çarşamba günüdür.
SIMDI = "2026-11-18 10:10:00"
YARIN = "2026-11-19"


class RandevuTesti(CrmTesti):
    def setUp(self):
        super().setUp()
        self._onceki_simdi = frappe.conf.get("sp_simdi")
        frappe.conf.sp_simdi = SIMDI
        self.sayaci_sifirla()
        # Örnek görevler saatsizdir. Test başka saatli iş kalmadığından emin olur.
        frappe.db.delete("Event", {"owner": ORTAK})

    def tearDown(self):
        frappe.conf.sp_simdi = self._onceki_simdi
        self.sayaci_sifirla()
        super().tearDown()

    def sayaci_sifirla(self):
        for anahtar in frappe.cache.get_keys("rl:"):
            frappe.cache.delete(anahtar)
        frappe.cache().delete_keys("sp_randevu_secimi:")

    def istek(self, kullanici, yontem, yol, **girdiler):
        frappe.set_user(kullanici)
        durum, govde, basliklar = sinama.cagir(yontem, yol, **girdiler)
        self.assertEqual(frappe.session.user, kullanici)
        return durum, govde.decode("utf-8") if isinstance(govde, bytes) else govde, basliklar

    def baglanti(self, kod=ADAY, kullanici=ORTAK) -> str:
        durum, govde, _ = self.istek(kullanici, "POST", f"crm/adaylar/{kod}/randevu-baglantisi")
        self.assertEqual(durum, 200, govde)
        return parse_qs(urlsplit(govde["adres"]).query)["yol"][0]

    def sayfa(self, yol, **sorgu):
        return self.istek("Guest", "GET", yol, sorgu=sorgu or None)

    def sec(self, yol, tarih=YARIN, saat="14:30"):
        return self.istek("Guest", "POST", yol, form={"an": f"{tarih} {saat}"})

    def saatler(self, yol, tarih=YARIN) -> list[str]:
        return re.findall(rf'value="{tarih} (\d\d:\d\d)"', self.sayfa(yol, gun=tarih, degistir="1")[1])

    def durum(self, grup, durum, kod=ADAY, **cevaplar):
        surum = self.istek(ORTAK, "GET", f"crm/adaylar/{kod}")[1]["aday"]["surum"]
        govde = {"grup": grup, "durum": durum, "cevaplar": cevaplar, "surum": surum}
        kod_, yanit, _ = self.istek(ORTAK, "POST", f"crm/adaylar/{kod}/durum", govde=govde)
        self.assertEqual(kod_, 200, yanit)

    def randevular(self, kod=ADAY):
        ad = frappe.db.get_value("CRM Lead", {"sp_kod": kod})
        return frappe.get_all("CRM Task", filters={"reference_docname": ad, "sp_durum_gorevi": 1, "status": "Todo"}, fields=["title", "due_date"])


class TestBaglanti(RandevuTesti):
    def test_ayni_adaya_ayni_baglanti_verilir(self):
        self.assertEqual(self.baglanti(), self.baglanti())
        self.assertNotEqual(self.baglanti(), self.baglanti(OTEKI_ADAY))

    def test_belirtec_duz_metin_saklanmaz(self):
        belirtec = self.baglanti().split("/", 1)[1]
        self.assertGreaterEqual(len(belirtec), 43)
        satir = frappe.db.get_value(randevu.TABLO, {"aday_kodu": ADAY}, "*", as_dict=True)
        self.assertNotIn(belirtec, [str(x) for x in satir.values()])

    def test_yazamayan_ve_goremeyen_kullanici_baglanti_alamaz(self):
        self.assertEqual(self.istek(MUHASEBE, "POST", f"crm/adaylar/{ADAY}/randevu-baglantisi")[0], 403)
        segika = sinama.IKINCI_PROJE_KULLANICILARI["ortak"][0]
        self.assertEqual(self.istek(segika, "POST", f"crm/adaylar/{ADAY}/randevu-baglantisi")[0], 404)

    def test_iptal_edilen_ve_bilinmeyen_baglanti_ayni_cevabi_alir(self):
        yol = self.baglanti()
        self.assertEqual(self.istek(ORTAK, "DELETE", f"crm/adaylar/{ADAY}/randevu-baglantisi")[0], 204)
        iptal = self.sayfa(yol)
        self.assertEqual((iptal[0], iptal[1]), self.sayfa("randevu/" + "a" * 43)[:2])
        self.assertEqual(iptal[0], 404)
        self.assertIn("Bu bağlantı çalışmıyor", iptal[1])
        self.assertEqual(self.sec(yol)[0], 404)
        self.assertNotEqual(self.baglanti(), yol)

    def test_suresi_dolan_baglanti_calismaz(self):
        yol = self.baglanti()
        frappe.db.set_value(randevu.TABLO, {"aday_kodu": ADAY}, "bitis_tarihi", "2026-11-17")
        self.assertEqual(self.sayfa(yol)[0], 404)


class TestSaatler(RandevuTesti):
    def test_sayfa_yalniz_bos_is_saatlerini_gosterir(self):
        durum, html, basliklar = self.sayfa(self.baglanti())
        self.assertEqual(durum, 200)
        self.assertIn("text/html", basliklar["Content-Type"])
        self.assertEqual((basliklar["Cache-Control"], basliklar["Referrer-Policy"], basliklar["X-Robots-Tag"]), ("no-store", "no-referrer", "noindex"))
        self.assertIn("frame-ancestors 'none'", basliklar["Content-Security-Policy"])
        # Bugün en erken saat iki saat sonradır.
        self.assertIn('value="2026-11-18 12:30"', html)
        self.assertNotIn('value="2026-11-18 12:00"', html)
        yol = self.baglanti()
        self.assertEqual((self.saatler(yol)[0], self.saatler(yol)[-1], len(self.saatler(yol))), ("09:00", "17:30", 18))
        # 21 Kasım 2026 Cumartesi günüdür.
        self.assertNotIn("2026-11-21", self.sayfa(yol, gun="2026-11-21")[1])

    def test_sayfa_telefonu_ve_musteri_bilgisini_tasimaz(self):
        aday = self.istek(ORTAK, "GET", f"crm/adaylar/{ADAY}")[1]["aday"]
        html = self.sayfa(self.baglanti())[1]
        for deger in (aday["ad"], aday["telefon"], aday["eposta"], ADAY):
            if deger:
                self.assertNotIn(deger, html)

    def test_temsilcinin_dolu_saati_gorunmez(self):
        self.sec(self.baglanti(OTEKI_ADAY), saat="14:30")
        frappe.set_user(ORTAK)
        frappe.get_doc({"doctype": "Event", "subject": "Diş", "event_type": "Private", "starts_on": f"{YARIN} 10:15:00", "ends_on": f"{YARIN} 11:00:00"}).insert(ignore_permissions=True)
        saatler = self.saatler(self.baglanti())
        for dolu in ("14:30", "10:00", "10:30"):
            self.assertNotIn(dolu, saatler)
        for bos in ("14:00", "15:00", "09:30", "11:00"):
            self.assertIn(bos, saatler)


class TestSecim(RandevuTesti):
    def test_musteri_oturum_acmadan_randevu_alir(self):
        yol = self.baglanti()
        frappe.db.delete("SP CRM Bildirim", {"kayit_kodu": ADAY})
        durum, _, basliklar = self.sec(yol)
        # Yönlendirme sayesinde sayfayı yenilemek formu yeniden göndermez.
        self.assertEqual(durum, 303)
        self.assertEqual(parse_qs(urlsplit(basliklar["Location"]).query)["yol"], [yol])
        self.assertEqual([(g.title, str(g.due_date)) for g in self.randevular()], [("Kurulum görüşmesini yapın. Saat 14:30.", f"{YARIN} 14:30:00")])
        ayrinti = self.istek(ORTAK, "GET", f"crm/adaylar/{ADAY}")[1]
        self.assertEqual((ayrinti["aday"]["tanisma"], ayrinti["aday"]["ilgi"]), ("planlandi", "ilgileniyor"))
        self.assertIn("Müşteri 19 Kasım 2026 Perşembe günü saat 14:30 için randevu aldı.", str(ayrinti["hareketler"]))
        self.assertTrue(frappe.db.exists("SP CRM Bildirim", {"kayit_kodu": ADAY, "alici": ORTAK, "cumle": ("like", "%randevu aldı%")}))
        html = self.sayfa(yol)[1]
        self.assertIn("19 Kasım 2026 Perşembe", html)
        self.assertIn("calendar.google.com", html)
        self.assertIn("20261119T113000Z", html)

    def test_musteri_saati_degistirince_tek_randevu_kalir(self):
        yol = self.baglanti()
        self.sec(yol)
        self.assertIn('value="2026-11-20 09:00"', self.sayfa(yol, gun="2026-11-20", degistir="1")[1])
        self.assertEqual(self.sec(yol, "2026-11-20", "09:00")[0], 303)
        self.assertEqual([str(g.due_date) for g in self.randevular()], ["2026-11-20 09:00:00"])
        # Yapılmayan görüşme tamamlanmış sayılmaz. İptal edilen görev takvimden de çıkar.
        ad = frappe.db.get_value("CRM Lead", {"sp_kod": ADAY})
        self.assertEqual(frappe.db.get_value("CRM Task", {"reference_docname": ad, "due_date": f"{YARIN} 14:30:00"}, "status"), "Canceled")

    def test_dolu_gecmis_ve_uydurma_saat_kabul_edilmez(self):
        self.sec(self.baglanti(OTEKI_ADAY))
        yol = self.baglanti()
        durum, html, _ = self.sec(yol)
        self.assertEqual(durum, 409)
        self.assertIn("Bu saat doldu", html)
        for tarih, saat in ((YARIN, "14:45"), (YARIN, "03:00"), ("2026-11-18", "09:00"), ("2026-11-21", "10:00"), ("2027-11-19", "10:00"), ("x", "y")):
            self.assertEqual(self.sec(yol, tarih, saat)[0], 409, (tarih, saat))
        self.assertEqual(self.istek("Guest", "POST", yol, form={})[0], 409)
        self.assertEqual(self.randevular(), [])

    def test_iki_musteri_ayni_anda_ayni_saati_alamaz(self):
        """Saat, temsilcinin kaydı kilitlendikten sonra yeniden okunur."""
        yol = self.baglanti()
        self.assertEqual(self.saatler(yol).count("14:30"), 1)
        gercek, sira = randevu.temsilciyi_kilitle, []

        def once_oteki_alir(kullanici):
            gercek(kullanici)
            if not sira:
                sira.append(1)
                aday = frappe.db.get_value("CRM Lead", {"sp_kod": OTEKI_ADAY})
                randevu.aday_durumu._gorev_ac({"_ad": aday}, "Kurulum görüşmesini yapın.", YARIN, "14:30", grup="tanisma")

        with patch.object(randevu, "temsilciyi_kilitle", once_oteki_alir):
            self.assertEqual(self.sec(yol)[0], 409)

    def test_kapanan_kaydin_baglantisi_calismaz(self):
        yol = self.baglanti()
        surum = self.istek(ORTAK, "GET", f"crm/adaylar/{ADAY}")[1]["aday"]["surum"]
        govde = {"grup": "arama", "durum": "aramayin", "cevaplar": {}, "surum": surum}
        self.assertEqual(self.istek(ORTAK, "POST", f"crm/adaylar/{ADAY}/durum", govde=govde)[0], 200)
        self.assertEqual(self.sayfa(yol)[0], 404)
        self.assertEqual(self.sec(yol)[0], 404)

    def test_arama_gorevi_musteriye_randevu_diye_gosterilmez(self):
        yol = self.baglanti()
        self.sec(yol)
        self.durum("arama", "tekrar-aranacak", tarih=YARIN, saat="10:00")
        html = self.sayfa(yol)[1]
        self.assertIn("günü saat 14:30", html)
        self.assertNotIn("10:00", html)

    def test_kurulumu_yapilan_adayin_baglantisi_geriye_goturmez(self):
        yol = self.baglanti()
        self.durum("tanisma", "urun-yukleniyor")
        self.assertEqual(self.sayfa(yol)[0], 404)
        self.assertEqual(self.sec(yol)[0], 404)

    def test_crmden_cikarilan_temsilcinin_baglantisi_nedeni_soylemez(self):
        yol = self.baglanti()
        with patch.object(randevu, "crm_baglami", side_effect=randevu.ApiHatasi(403, "profil-yok", "Bu hesabın profili yok.")):
            durum, html, _ = self.sayfa(yol)
        self.assertEqual(durum, 404)
        self.assertNotIn("profili", html)

    def test_ayni_saat_haber_uretmez_ve_gunluk_sinir_vardir(self):
        yol = self.baglanti()
        self.sec(yol)
        sayi = frappe.db.count("SP CRM Bildirim")
        self.assertEqual(self.sec(yol)[0], 303)
        self.assertEqual((frappe.db.count("SP CRM Bildirim"), len(self.randevular())), (sayi, 1))
        with patch.object(randevu, "GUNLUK_SECIM_SINIRI", 1):
            self.assertEqual(self.sec(yol, YARIN, "16:00")[0], 429)
        self.assertEqual([str(g.due_date) for g in self.randevular()], [f"{YARIN} 14:30:00"])

    def test_sema_hatasinda_belirtec_hata_kaydina_yazilmaz(self):
        yol = self.baglanti()
        hata = frappe.db.ProgrammingError(1146, "Table yok")
        with patch.object(randevu, "sec", side_effect=hata), patch.object(frappe, "log_error") as kayit, patch.object(frappe.db, "rollback"), patch.object(frappe.db, "commit"):
            self.sec(yol)
        self.assertIn("randevu/***", kayit.call_args.kwargs["message"])
        self.assertNotIn(yol.split("/")[1], str(kayit.call_args))

    def test_takvim_dosyasi_randevuyu_hatirlatmayla_tasir(self):
        yol = self.baglanti()
        self.assertEqual(self.sayfa(f"{yol}.ics")[0], 404)
        self.sec(yol)
        durum, dosya, basliklar = self.sayfa(f"{yol}.ics")
        self.assertEqual((durum, basliklar["Content-Type"]), (200, "text/calendar; charset=utf-8"))
        for satir in ("DTSTART:20261119T113000Z", "DTEND:20261119T120000Z", "BEGIN:VALARM", "TRIGGER:-PT1H"):
            self.assertIn(satir + "\r\n", dosya)

    def test_cok_istek_sinirlanir(self):
        yol = self.baglanti()
        sonuclar = {self.sayfa(yol)[0] for _ in range(randevu.ACIK_UC_SINIRI + 1)}
        self.assertEqual(sonuclar, {200, 429})

    def test_ag_lideri_ekibindeki_adaya_baglanti_verir(self):
        if not satis_ekibi_var():
            self.skipTest("tradehub_core kurulu değil. Satış ekibi tablosu yok.")
        frappe.set_user("Administrator")
        frappe.get_doc(
            {"doctype": "Sales Team", "team_name": "Deneme Ekibi", "leader": LIDER, "is_active": 1, "members": [{"agent": ORTAK}]}
        ).insert(ignore_permissions=True)
        yol = self.baglanti(kullanici=LIDER)
        # Randevu lidere değil, adayın kendi temsilcisine yazılır.
        self.assertIn(frappe.db.get_value("User", ORTAK, "full_name"), self.sayfa(yol)[1])
        self.assertEqual(self.sec(yol)[0], 303)
        self.assertEqual(len(self.randevular()), 1)
