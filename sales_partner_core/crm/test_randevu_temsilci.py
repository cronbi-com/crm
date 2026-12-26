"""Temsilcinin randevu vermesinin testleri.

Kabul cümlesi: Temsilci “Planlandı” seçince adayın sorumlusunun boş saatlerini görür. Dolu saate randevu yazılmaz.
Çalışan bağlantı ve alınmış randevu sayfa açılınca görünür. Takvimdeki işin adı hiçbir yanıtta yer almaz.
"""

from unittest.mock import patch

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm import randevu
from sales_partner_core.crm.test_crm import BUGUN, MUHASEBE, ORTAK, SAHIP
from sales_partner_core.crm.test_randevu import ADAY, OTEKI_ADAY, YARIN, RandevuTesti

SEGIKA_ORTAK = sinama.IKINCI_PROJE_KULLANICILARI["ortak"][0]


class TemsilciTesti(RandevuTesti):
    def bos(self, tarih=YARIN, kullanici=ORTAK, kod=ADAY, beklenen=200):
        durum, govde, _ = self.istek(kullanici, "GET", f"crm/adaylar/{kod}/bos-saatler", sorgu={"tarih": tarih})
        self.assertEqual(durum, beklenen, govde)
        return govde

    def bilgi(self, kullanici=ORTAK, kod=ADAY, beklenen=200):
        durum, govde, _ = self.istek(kullanici, "GET", f"crm/adaylar/{kod}/randevu")
        self.assertEqual(durum, beklenen, govde)
        return govde

    def planla(self, saat, tarih=YARIN, kod=ADAY, kullanici=ORTAK, beklenen=200):
        surum = self.istek(SAHIP, "GET", f"crm/adaylar/{kod}")[1]["aday"]["surum"]
        govde = {"grup": "tanisma", "durum": "planlandi", "cevaplar": {"tarih": tarih, "saat": saat}, "surum": surum}
        durum, yanit, _ = self.istek(kullanici, "POST", f"crm/adaylar/{kod}/durum", govde=govde)
        self.assertEqual(durum, beklenen, yanit)
        return yanit

    def etkinlik(self, bas, son, kullanici=ORTAK):
        frappe.set_user(kullanici)
        belge = {"doctype": "Event", "subject": "Gizli iş", "event_type": "Private", "starts_on": f"{YARIN} {bas}:00", "ends_on": f"{YARIN} {son}:00"}
        frappe.get_doc(belge).insert(ignore_permissions=True)


class TestBosSaatler(TemsilciTesti):
    def test_dolu_ve_gecmis_saat_listede_yoktur(self):
        self.etkinlik("10:15", "11:00")
        saatler = self.bos()["saatler"]
        self.assertEqual((saatler[0], saatler[-1]), ("08:00", "20:00"))
        self.assertNotIn("10:00", saatler)
        self.assertNotIn("10:30", saatler)
        self.assertIn("11:00", saatler)
        # Şu an 10:10. Bugünün geçmiş saatleri gelmez.
        self.assertEqual(self.bos(BUGUN)["saatler"][0], "10:30")

    def test_yonetim_sorumlunun_takvimini_gorur_isin_adini_gormez(self):
        self.etkinlik("10:00", "11:00")
        self.etkinlik("15:00", "16:00", kullanici=SAHIP)
        # Test ortamı Frappe'nin rol denetimini kapatır. Gerçek istekte denetim açıktır.
        frappe.flags.in_test = False
        try:
            yanit = self.bos(kullanici=SAHIP)
        finally:
            frappe.flags.in_test = True
        self.assertNotIn("10:00", yanit["saatler"])
        self.assertIn("15:00", yanit["saatler"])
        self.assertNotIn("Gizli iş", str(yanit))
        self.assertEqual(yanit["cumle"], "Bu saatlerde Seda Özdemir adlı satış temsilcisi boş.")
        self.assertEqual(self.bos()["cumle"], "Bu saatlerde takviminiz boş.")

    def test_bos_saati_olmayan_gun_cumleyle_anlatilir(self):
        self.etkinlik("00:00", "23:59")
        yanit = self.bos()
        self.assertEqual((yanit["saatler"], yanit["cumle"]), ([], "Bu günde boş saat yok. Başka bir gün seçin."))

    def test_hatali_gun_ve_yetkisiz_istek(self):
        self.assertEqual(self.bos("2026-02-31", beklenen=400)["kod"], "alan-gecersiz")
        self.bos("2026-11-17", beklenen=400)
        self.bos(kullanici=MUHASEBE, beklenen=403)
        self.bos(kullanici=SEGIKA_ORTAK, beklenen=404)


class TestCakisma(TemsilciTesti):
    def test_dolu_saate_randevu_yazilmaz(self):
        self.planla("14:30", kod=OTEKI_ADAY)
        self.assertEqual(self.planla("14:30", beklenen=409)["kod"], "saat-dolu")
        self.assertEqual(self.istek(ORTAK, "GET", f"crm/adaylar/{ADAY}")[1]["aday"]["tanisma"], None)
        self.planla("15:00")
        # Aday kendi randevusunu yakın bir saate taşıyabilir.
        self.planla("15:30")

    def test_yonetim_sorumlunun_dolu_saatine_randevu_yazamaz(self):
        self.etkinlik("14:00", "15:00")
        self.planla("14:30", kullanici=SAHIP, beklenen=409)
        self.planla("15:00", kullanici=SAHIP)

    def test_gecmis_saat_ve_eksik_bilgi_reddedilir(self):
        self.assertEqual(self.planla("09:00", tarih=BUGUN, beklenen=400)["mesaj"], "Bu saat geçti. Daha sonraki bir saati seçin.")
        self.assertEqual(self.planla("", beklenen=400)["mesaj"], "Saati seçin.")

    def test_saat_kilitten_sonra_yeniden_okunur(self):
        gercek = randevu.temsilciyi_kilitle

        def once_oteki_alir(kullanici):
            gercek(kullanici)
            aday = frappe.db.get_value("CRM Lead", {"sp_kod": OTEKI_ADAY})
            randevu.aday_durumu._gorev_ac({"_ad": aday}, "Kurulum görüşmesini yapın.", YARIN, "14:30", grup="tanisma")

        with patch.object(randevu, "temsilciyi_kilitle", once_oteki_alir):
            self.planla("14:30", beklenen=409)


class TestRandevuBilgisi(TemsilciTesti):
    def test_baglanti_ve_randevu_sayfa_acilinca_gelir(self):
        self.assertEqual(self.bilgi(), {"verilebilir": True, "baglanti": None, "randevu": None})
        olusan = self.istek(ORTAK, "POST", f"crm/adaylar/{ADAY}/randevu-baglantisi")[1]
        self.planla("14:30")
        bilgi = self.bilgi()
        self.assertEqual(bilgi["baglanti"], olusan)
        self.assertEqual(
            bilgi["randevu"],
            {"tarih": YARIN, "saat": "14:30", "cumle": "Randevu 19 Kasım 2026 Perşembe günü saat 14:30 için alındı."},
        )

    def test_yalniz_yazabilen_kullanici_baglantiyi_alir(self):
        self.istek(ORTAK, "POST", f"crm/adaylar/{ADAY}/randevu-baglantisi")
        self.assertIsNone(self.bilgi(MUHASEBE)["baglanti"])
        self.assertIsNotNone(self.bilgi(SAHIP)["baglanti"])
        self.bilgi(SEGIKA_ORTAK, beklenen=404)

    def test_gorusmesi_biten_adayin_baglantisi_gorunmez(self):
        self.istek(ORTAK, "POST", f"crm/adaylar/{ADAY}/randevu-baglantisi")
        self.durum("tanisma", "urun-yukleniyor")
        self.assertEqual(self.bilgi(), {"verilebilir": False, "baglanti": None, "randevu": None})
