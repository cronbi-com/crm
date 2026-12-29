"""Randevunun ERPNext kaydının testleri.

Kabul cümlesi: Demo ve kurulum randevusu ERPNext'te `Appointment` kaydı olarak da durur. İki kayıt birlikte değişir.
ERPNext bu randevu için ikinci bir aday, İngilizce e-posta ya da herkese açık etkinlik üretmez.
ERPNext kurulu olmayan sitede yalnız ilk sınıf çalışır.
"""

from unittest.mock import patch

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm import baglanti, erpnext_randevu, kurulum, proje_izni, randevu
from sales_partner_core.crm.test_crm import ORTAK
from sales_partner_core.crm.test_randevu import ADAY, YARIN, RandevuTesti


class TestErpnextYoksa(RandevuTesti):
    def test_randevu_yalniz_crm_gorevinde_durur(self):
        with patch.object(erpnext_randevu, "kurulu", return_value=False):
            self.assertEqual(self.sec(self.baglanti())[0], 303)
        self.assertEqual(len(self.randevular()), 1)
        self.assertFalse(frappe.db.get_value("CRM Task", {"sp_durum_grubu": "tanisma", "status": "Todo"}, "sp_randevu"))


class ErpnextTesti(RandevuTesti):
    def setUp(self):
        super().setUp()
        if not erpnext_randevu.kurulu():
            self.skipTest("ERPNext kurulu değil.")
        self.sayilar = self.say()

    def say(self) -> dict:
        return {t: frappe.db.count(t) for t in ("Lead", "Event", "Email Queue", "ToDo", "Appointment")}

    def kayit(self, kod=ADAY):
        aday = frappe.db.get_value("CRM Lead", {"sp_kod": kod})
        ad = frappe.db.get_value("Appointment", {"party": aday}, "name", order_by="creation desc")
        return frappe.get_doc("Appointment", ad) if ad else None

    def gorev(self, randevu_kaydi):
        return frappe.get_doc("CRM Task", {"sp_randevu": randevu_kaydi.name})


class TestGorevdenRandevuya(ErpnextTesti):
    def test_musterinin_randevusu_appointment_olur(self):
        self.sec(self.baglanti())
        r = self.kayit()
        self.assertEqual((r.appointment_with, str(r.scheduled_time), r.status, r.calendar_event), ("CRM Lead", f"{YARIN} 14:30:00", "Open", None))
        self.assertEqual(self.gorev(r).reference_docname, r.party)
        # ERPNext başka kayıt açmaz ve e-posta göndermez.
        self.assertEqual(self.say(), {**self.sayilar, "Appointment": self.sayilar["Appointment"] + 1})

    def test_saat_degisince_ve_kayit_kapaninca_appointment_uyar(self):
        yol = self.baglanti()
        self.sec(yol)
        eski = self.kayit().name
        self.sec(yol, YARIN, "16:00")
        self.assertEqual(frappe.db.get_value("Appointment", eski, "status"), "Closed")
        yeni = self.kayit()
        self.assertEqual((str(yeni.scheduled_time), yeni.status), (f"{YARIN} 16:00:00", "Open"))
        self.durum("arama", "aramayin")
        self.assertEqual(self.kayit().status, "Closed")

    def test_arama_gorevi_appointment_acmaz(self):
        self.durum("arama", "tekrar-aranacak", tarih=YARIN, saat="10:00")
        self.assertIsNone(self.kayit())

    def test_epostasiz_ve_ozel_harfli_aday_da_yazilir(self):
        ad = frappe.db.get_value("CRM Lead", {"sp_kod": ADAY})
        frappe.db.set_value("CRM Lead", ad, {"email": None, "lead_name": "<Örnek> " + "a" * 130})
        self.sec(self.baglanti())
        self.assertIsNotNone(self.kayit())

    def test_erpnext_hatasi_randevuyu_durdurmaz(self):
        with patch.object(erpnext_randevu, "_kaydi_yaz", side_effect=RuntimeError("ERPNext hatası")):
            self.assertEqual(self.sec(self.baglanti())[0], 303)
        self.assertEqual(len(self.randevular()), 1)
        # Eksik kayıt sonraki göçte açılır.
        self.assertIsNone(self.kayit())
        frappe.set_user("Administrator")
        erpnext_randevu.eksikleri_ac()
        self.assertEqual(self.kayit().status, "Open")


    def test_eski_surumde_verilen_randevu_goctan_sonra_korunur(self):
        """Eski sürüm görevin grubunu yazmıyordu."""
        with patch.object(erpnext_randevu, "kurulu", return_value=False):
            self.sec(self.baglanti())
        frappe.set_user("Administrator")
        frappe.db.set_value("CRM Task", {"sp_durum_grubu": "tanisma", "status": "Todo"}, "sp_durum_grubu", None)
        kurulum.randevu_gruplarini_yaz()
        erpnext_randevu.eksikleri_ac()
        self.assertEqual(self.kayit().status, "Open")
        self.durum("arama", "gorusuldu")
        self.assertEqual(len(self.randevular()), 1)


class TestRandevudanGoreve(ErpnextTesti):
    def setUp(self):
        super().setUp()
        self.sec(self.baglanti())
        frappe.set_user("Administrator")

    def test_erpnextte_degisen_saat_goreve_gelir(self):
        r = self.kayit()
        r.scheduled_time = "2026-11-20 11:00:00"
        r.save()
        g = self.gorev(r)
        self.assertEqual((str(g.due_date), g.title), ("2026-11-20 11:00:00", "Kurulum görüşmesini yapın. Saat 11:00."))

    def test_erpnextte_kapanan_ve_silinen_randevu_gorevi_kapatir(self):
        r = self.kayit()
        gorev = self.gorev(r).name
        r.status = "Closed"
        r.save()
        self.assertEqual(frappe.db.get_value("CRM Task", gorev, "status"), "Canceled")
        frappe.db.set_value("CRM Task", gorev, "status", "Todo")
        frappe.delete_doc("Appointment", r.name)
        self.assertEqual(frappe.db.get_value("CRM Task", gorev, ["status", "sp_randevu"]), ("Canceled", None))

    def test_epostasiz_adayin_randevusu_iki_ekrandan_da_degisir(self):
        r = self.kayit()
        frappe.db.set_value("CRM Lead", r.party, "email", None)
        frappe.db.set_value("Appointment", r.name, "customer_email", None)
        gorev = self.gorev(r).name
        r.reload()
        r.scheduled_time = "2026-11-20 11:00:00"
        r.save()
        self.assertEqual(str(frappe.db.get_value("CRM Task", gorev, "due_date")), "2026-11-20 11:00:00")
        r.reload()
        r.status = "Closed"
        r.save()
        self.assertEqual(frappe.db.get_value("CRM Task", gorev, "status"), "Canceled")
        # Görev silinince randevuyu kapatan sistem yolu da e-posta istemez.
        r.reload()
        r.status = "Open"
        r.save()
        frappe.delete_doc("CRM Task", gorev)
        self.assertEqual(frappe.db.get_value("Appointment", r.name, "status"), "Closed")

    def test_adaya_bagli_randevuda_oteki_zorunlu_alanlar_kalir(self):
        r = self.kayit()
        for alan in ("scheduled_time", "customer_name"):
            r.reload()
            r.set(alan, None)
            with self.assertRaises(frappe.MandatoryError):
                r.save()

    def test_yeniden_acilan_randevunun_gorevi_de_acilir(self):
        r = self.kayit()
        gorev = self.gorev(r).name
        for durum, beklenen in (("Closed", "Canceled"), ("Open", "Todo")):
            r.reload()
            r.status = durum
            r.save()
            self.assertEqual(frappe.db.get_value("CRM Task", gorev, "status"), beklenen)
        self.assertEqual(frappe.db.get_value("Appointment", r.name, "status"), "Open")

    def test_takvimde_degisen_ve_silinen_randevu_appointmenta_gecer(self):
        r = self.kayit()
        gorev = self.gorev(r).name
        baglanti.goreve_yaz(gorev, None, "2026-11-20 11:00:00", tam_gun=False)
        self.assertEqual(str(frappe.db.get_value("Appointment", r.name, "scheduled_time")), "2026-11-20 11:00:00")
        baglanti.randevuyu_kapat(gorev)
        self.assertEqual(frappe.db.get_value("Appointment", r.name, "status"), "Closed")

    def test_oteki_projenin_kullanicisi_randevuyu_goremez(self):
        r = self.kayit()
        segika = sinama.IKINCI_PROJE_KULLANICILARI["ortak"][0]
        self.assertFalse(proje_izni.kayit_izni(r, "read", segika) is None)
        self.assertIsNone(proje_izni.kayit_izni(r, "read", ORTAK))
        frappe.set_user(segika)
        self.assertNotIn(r.name, frappe.get_list("Appointment", pluck="name") if frappe.has_permission("Appointment", "read") else [])


class TestErpnextRandevusu(ErpnextTesti):
    def test_adaya_bagli_olmayan_randevuda_erpnext_ayni_calisir(self):
        r = frappe.get_doc(
            {
                "doctype": "Appointment",
                "customer_name": "Örnek Müşteri",
                "customer_email": "musteri@ornek.test",
                "scheduled_time": frappe.utils.add_days(frappe.utils.now_datetime(), 2),
                "status": "Open",
            }
        ).insert()
        self.assertEqual((r.appointment_with, bool(r.party), bool(r.calendar_event)), ("Lead", True, True))
        r.reload()
        r.customer_email = None
        with self.assertRaises(frappe.MandatoryError):
            r.save()


class TestCalismaSaatleri(ErpnextTesti):
    def setUp(self):
        super().setUp()
        frappe.set_user("Administrator")
        tatil = frappe.get_doc(
            {
                "doctype": "Holiday List",
                "holiday_list_name": "Deneme Tatilleri",
                "from_date": "2026-11-01",
                "to_date": "2026-12-31",
                "holidays": [{"holiday_date": "2026-11-20", "description": "Tatil"}],
            }
        ).insert()
        ayar = frappe.get_single(erpnext_randevu.AYAR)
        saatler = [("Thursday", "10:00:00", "11:00:00"), ("Friday", "10:00:00", "11:00:00"), ("Saturday", "13:00:00", "14:00:00")]
        ayar.update(
            {
                "enable_scheduling": 1,
                "number_of_agents": 1,
                "appointment_duration": 30,
                "holiday_list": tatil.name,
                "agent_list": [{"user": ORTAK}],
                "availability_of_slots": [{"day_of_week": g, "from_time": b, "to_time": s} for g, b, s in saatler],
            }
        )
        ayar.flags.ignore_mandatory = True
        ayar.save()
        self.addCleanup(lambda: frappe.clear_document_cache(erpnext_randevu.AYAR, erpnext_randevu.AYAR))

    def test_sayfa_erpnextteki_saatleri_ve_tatili_kullanir(self):
        gunler = randevu.bos_saatler(ORTAK, "yok")
        self.assertEqual(list(gunler), ["2026-11-19", "2026-11-21", "2026-11-26", "2026-11-27", "2026-11-28"])
        self.assertEqual((gunler["2026-11-19"], gunler["2026-11-21"]), (["10:00", "10:30"], ["13:00", "13:30"]))
