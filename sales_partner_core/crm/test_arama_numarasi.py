"""Karttaki arama düğmesinin numarası.

Kabul cümlesi: Aday, kişi, fırsat ve görev kartında aranacak numara yazar.
Müşteri "Aramayın" dediyse numara hiçbir kartta yazmaz. Görülmeyen kişinin numarası da yazmaz.
"""

import frappe

from sales_partner_core.crm.test_crm import ORTAK, SAHIP
from sales_partner_core.crm.test_aday_durumu import DurumTesti


class TestAramaNumarasi(DurumTesti):
    def satirlar(self, uc, alan, kullanici=ORTAK):
        durum, govde = self.istek(kullanici, "GET", uc)
        self.assertEqual(durum, 200, govde)
        return govde[alan]

    def test_aday_ve_kisi_kendi_numarasini_tasir(self):
        for uc, alan in (("crm/adaylar", "adaylar"), ("crm/kisiler", "kisiler")):
            satirlar = self.satirlar(uc, alan)
            self.assertTrue(any(s["arama_telefonu"] for s in satirlar))
            for s in satirlar:
                self.assertIn(s["arama_telefonu"], (s["telefon"], None))

    def test_firsat_ve_gorev_ilgili_kisinin_numarasini_tasir(self):
        kisiler = {k["kod"]: k["telefon"] for k in self.satirlar("crm/kisiler", "kisiler")}
        firsatlar = {f["kod"]: f for f in self.satirlar("crm/firsatlar", "firsatlar")}
        numarali = [f for f in firsatlar.values() if f["arama_telefonu"]]
        self.assertTrue(numarali)
        for f in numarali:
            self.assertEqual(f["arama_telefonu"], kisiler[f["kisi_kodu"]])
        gorevler = [g for g in self.satirlar("crm/gorevler", "gorevler") if g["kayit_turu"] == "firsat"]
        self.assertTrue(gorevler)
        for g in gorevler:
            self.assertEqual(g["arama_telefonu"], firsatlar[g["kayit_kodu"]]["arama_telefonu"])

    def test_sayfali_liste_ayni_numarayi_verir(self):
        for uc, alan in (("crm/firsatlar", "firsatlar"), ("crm/gorevler", "gorevler")):
            butun = {s["kod"]: s["arama_telefonu"] for s in self.satirlar(uc, alan)}
            durum, sayfa = self.istek(ORTAK, "GET", uc, sayfa="1", sayfa_boyutu="5")
            self.assertEqual(durum, 200)
            for s in sayfa[alan]:
                self.assertEqual(s["arama_telefonu"], butun[s["kod"]], s["kod"])

    def test_aramayin_diyen_musterinin_numarasi_hicbir_kartta_yazmaz(self):
        firsat = next(f for f in self.satirlar("crm/firsatlar", "firsatlar") if f["arama_telefonu"])
        numara = firsat["arama_telefonu"]
        # Adayın numarası kişininkiyle aynıdır ama başka biçimde yazılmıştır.
        yalin = "".join(h for h in numara if h.isdigit())[-10:]
        ad = frappe.db.get_value("CRM Lead", {"sp_kod": "ADY-0001"})
        frappe.db.set_value("CRM Lead", ad, "mobile_no", f"0{yalin}", update_modified=False)
        self.sec("arama", "aramayin")
        self.assertIsNone(self.aday()["aday"]["arama_telefonu"])
        for uc, alan in (("crm/firsatlar", "firsatlar"), ("crm/kisiler", "kisiler"), ("crm/gorevler", "gorevler")):
            for kullanici in (ORTAK, SAHIP):
                self.assertNotIn(numara, [s["arama_telefonu"] for s in self.satirlar(uc, alan, kullanici)], uc)

    def test_adayin_firsati_baska_numara_tasisa_da_aranmaz(self):
        firsat = next(f for f in self.satirlar("crm/firsatlar", "firsatlar") if f["arama_telefonu"])
        aday = frappe.db.get_value("CRM Lead", {"sp_kod": "ADY-0001"})
        frappe.db.set_value("CRM Deal", {"sp_kod": firsat["kod"]}, "lead", aday, update_modified=False)
        self.sec("arama", "aramayin")
        yeni = {f["kod"]: f["arama_telefonu"] for f in self.satirlar("crm/firsatlar", "firsatlar")}
        self.assertIsNone(yeni[firsat["kod"]])
        kisi = next(k for k in self.satirlar("crm/kisiler", "kisiler") if k["kod"] == firsat["kisi_kodu"])
        self.assertIsNone(kisi["arama_telefonu"])
