"""Not ve görüşme düzeltme, silme ve özel alan silme uçlarının testleri.

Kabul cümlesi: Kişi kendi yazdığı notu ve görüşmeyi düzeltir ve siler. Sahip ve operasyon herkesinkini düzeltir ve siler.
Sistemin yazdığı olay değişmez ve silinmez.
"""

import frappe

from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, OPERASYON, ORTAK, SAHIP
from sales_partner_core.crm.test_silme import DESTEK, SilmeTesti, goruntu

ADAY = "ADY-0002"
HEDEF = {"kayit_turu": "aday", "kayit_kodu": ADAY}


class YaziTesti(SilmeTesti):
    def not_yaz(self, kullanici: str = ORTAK, yazi: str = "İlk hâli.") -> dict:
        return self.ekle(kullanici, "crm/notlar", {**HEDEF, "metin": yazi})

    def gorusme_yaz(self, kullanici: str = ORTAK) -> dict:
        return self.ekle(kullanici, "crm/hareketler", {**HEDEF, "alanlar": {"tur": "arama", "ozet": "İlk görüşme."}})

    def notlar(self, kullanici: str = SAHIP) -> dict:
        return {n["kod"]: n for n in self.al(kullanici, f"crm/adaylar/{ADAY}")["notlar"]}

    def hareketler(self, kullanici: str = SAHIP) -> dict:
        return {h["kod"]: h for h in self.al(kullanici, f"crm/adaylar/{ADAY}")["hareketler"]}


class TestNot(YaziTesti):
    def duzelt(self, kod: str, govde: dict, kullanici: str = ORTAK) -> tuple:
        return self.istek(kullanici, "PATCH", f"crm/notlar/{kod}", govde)

    def test_yazan_sahip_ve_operasyon_notu_duzeltir(self):
        not_ = self.not_yaz()
        self.assertEqual([not_["duzenlenebilir"], not_["silinebilir"]], [True, True])
        for kullanici in (ORTAK, SAHIP, OPERASYON):
            durum, yeni = self.duzelt(not_["kod"], {"metin": f"  <b>{kullanici}</b> & not  ", "surum": not_["surum"]}, kullanici)
            self.assertEqual(durum, 200, yeni)
            self.assertEqual(yeni["metin"], f"<b>{kullanici}</b> & not")
            self.assertNotEqual(yeni["surum"], not_["surum"])
            # Notu yazan kişi ve notun günü değişmez.
            self.assertEqual([yeni["yazan_adi"], yeni["zaman"]], [not_["yazan_adi"], not_["zaman"]])
            self.assertEqual(self.duzelt(not_["kod"], {"metin": "Eski.", "surum": not_["surum"]}, kullanici)[1]["kod"], "surum-eski")
            not_ = yeni
        cumle = self.al(SAHIP, "crm/denetim-kaydi")["kayitlar"][0]["cumle"]
        self.assertTrue(cumle.endswith("kaydındaki notu düzeltti."), cumle)

    def test_kotu_istekler(self):
        not_ = self.not_yaz()
        for govde, kod in (({"metin": "  "}, "not-bos"), ({}, "not-bos"), ({"metin": "a" * 1001}, "not-uzun")):
            durum, yanit = self.duzelt(not_["kod"], {**govde, "surum": not_["surum"]})
            self.assertEqual([durum, yanit["kod"]], [400, kod])
        self.assertEqual(self.duzelt(not_["kod"], {"metin": "Sürümsüz."})[1]["kod"], "surum-eski")

    def test_baskasi_duzeltemez_ve_silemez(self):
        not_ = self.not_yaz(SAHIP)
        govde = {"metin": "Olmaz.", "surum": not_["surum"]}
        for kullanici, durum, kod in ((ORTAK, 403, "not-baskasinin"), (LIDER, 404, "kayit-yok"), (MUHASEBE, 403, "salt-okur"),
                                      (DESTEK, 403, "not-baskasinin"), (self.sahip2, 404, "kayit-yok")):  # fmt: skip
            yanit = self.duzelt(not_["kod"], govde, kullanici)
            self.assertEqual([yanit[0], yanit[1]["kod"]], [durum, kod], kullanici)
        for kullanici, durum, kod in ((ORTAK, 403, "silemez"), (LIDER, 404, "kayit-yok"), (MUHASEBE, 403, "salt-okur"),
                                      (DESTEK, 403, "silemez"), (self.sahip2, 404, "kayit-yok")):  # fmt: skip
            yanit = self.istek(kullanici, "DELETE", f"crm/notlar/{not_['kod']}", sorgu={"surum": not_["surum"]})
            self.assertEqual([yanit[0], yanit[1]["kod"]], [durum, kod], kullanici)
        self.assertEqual(self.notlar()[not_["kod"]]["metin"], "İlk hâli.")
        satir = self.notlar(ORTAK)[not_["kod"]]
        self.assertEqual([satir["duzenlenebilir"], satir["silinebilir"]], [False, False])

    def test_destek_kendi_notunu_duzeltir_ama_silemez(self):
        not_ = self.not_yaz(DESTEK)
        self.assertEqual([not_["duzenlenebilir"], not_["silinebilir"]], [True, False])
        self.assertEqual(self.duzelt(not_["kod"], {"metin": "Düzeldi.", "surum": not_["surum"]}, DESTEK)[0], 200)
        self.assertEqual(self.istek(DESTEK, "DELETE", f"crm/notlar/{not_['kod']}")[1]["kod"], "silemez")

    def test_not_silinir_ve_aynen_geri_gelir(self):
        not_ = self.not_yaz()
        once = goruntu()
        self.assertEqual(self.istek(ORTAK, "DELETE", f"crm/notlar/{not_['kod']}", sorgu={"surum": "eski"})[1]["kod"], "surum-eski")
        durum, silinen = self.istek(ORTAK, "DELETE", f"crm/notlar/{not_['kod']}", sorgu={"surum": not_["surum"]})
        self.assertEqual([durum, silinen["tur"], silinen["ad"]], [200, "notlar", "İlk hâli."])
        self.assertNotIn(not_["kod"], self.notlar())
        self.assertLessEqual({"tur": "notlar", "kod": not_["kod"]}.items(), self.geri_al(silinen["silinen_kod"], ORTAK).items())
        self.esit(once, goruntu())

    def test_kaydi_baskasina_gecen_kisi_notu_geri_alamaz(self):
        not_ = self.not_yaz()
        silinen = self.istek(ORTAK, "DELETE", f"crm/notlar/{not_['kod']}")[1]["silinen_kod"]
        frappe.db.set_value("CRM Lead", {"sp_kod": ADAY}, "lead_owner", LIDER)
        self.geri_al(silinen, ORTAK, 404)
        self.geri_al(silinen, OPERASYON)


class TestGorusme(YaziTesti):
    def test_yazan_ve_yonetim_gorusmeyi_duzeltir(self):
        h = self.gorusme_yaz()
        self.assertEqual([h["duzenlenebilir"], h["silinebilir"]], [True, True])
        for kullanici in (ORTAK, OPERASYON):
            govde = {"alanlar": {"tur": "toplanti", "ozet": f"{kullanici} düzeltti."}, "surum": h["surum"]}
            durum, yeni = self.istek(kullanici, "PATCH", f"crm/hareketler/{h['kod']}", govde)
            self.assertEqual([durum, yeni.get("tur"), yeni.get("ozet")], [200, "toplanti", f"{kullanici} düzeltti."], yeni)
            self.assertEqual(yeni["tarih"], h["tarih"])
            self.assertEqual(self.istek(kullanici, "PATCH", f"crm/hareketler/{h['kod']}", govde)[1]["kod"], "surum-eski")
            h = yeni
        durum, yanit = self.istek(ORTAK, "PATCH", f"crm/hareketler/{h['kod']}", {"alanlar": {"tur": "olmayan"}, "surum": h["surum"]})
        self.assertEqual([durum, yanit["kod"]], [400, "alan-gecersiz"])

    def test_baskasinin_gorusmesi(self):
        h = self.gorusme_yaz(SAHIP)
        govde = {"alanlar": {"tur": "arama", "ozet": "Olmaz."}, "surum": h["surum"]}
        for kullanici, durum, duzelt, sil in (
            (ORTAK, 403, "gorusme-baskasinin", "silemez"), (LIDER, 404, "kayit-yok", "kayit-yok"),
            (MUHASEBE, 403, "salt-okur", "salt-okur"), (DESTEK, 403, "gorusme-baskasinin", "silemez"), (self.sahip2, 404, "kayit-yok", "kayit-yok"),
        ):  # fmt: skip
            yanit = self.istek(kullanici, "PATCH", f"crm/hareketler/{h['kod']}", govde)
            self.assertEqual([yanit[0], yanit[1]["kod"]], [durum, duzelt], kullanici)
            yanit = self.istek(kullanici, "DELETE", f"crm/hareketler/{h['kod']}", sorgu={"surum": h["surum"]})
            self.assertEqual([yanit[0], yanit[1]["kod"]], [durum, sil], kullanici)

    def test_gorusme_silinir_ve_aynen_geri_gelir(self):
        h = self.gorusme_yaz()
        once = goruntu()
        self.assertEqual(self.istek(ORTAK, "DELETE", f"crm/hareketler/{h['kod']}")[1]["kod"], "surum-eski")
        durum, silinen = self.istek(ORTAK, "DELETE", f"crm/hareketler/{h['kod']}", sorgu={"surum": h["surum"]})
        self.assertEqual([durum, silinen["tur"], silinen["ad"]], [200, "hareketler", "İlk görüşme."])
        self.assertNotIn(h["kod"], self.hareketler())
        self.assertEqual(self.geri_al(silinen["silinen_kod"])["kod"], h["kod"])
        self.esit(once, goruntu())

    def test_sistem_olayi_degismez_ve_silinmez(self):
        yeni = self.aday_ac(ORTAK, "Olaylı")
        hareketler = self.al(ORTAK, f"crm/adaylar/{yeni}")["hareketler"]
        self.assertTrue(hareketler)
        for h in hareketler:
            self.assertEqual([h["duzenlenebilir"], h["silinebilir"]], [False, False], h)
            govde = {"alanlar": {"tur": "arama", "ozet": "x"}, "surum": "x"}
            for kullanici in (ORTAK, SAHIP):
                self.assertEqual(self.istek(kullanici, "PATCH", f"crm/hareketler/{h['kod']}", govde)[1]["kod"], "sistem-olayi")
                self.assertEqual(self.istek(kullanici, "DELETE", f"crm/hareketler/{h['kod']}", sorgu={"surum": "x"})[1]["kod"], "sistem-olayi")

    def test_durum_seciminin_ve_epostanin_olayi_elle_yazilmis_sayilmaz(self):
        h = self.gorusme_yaz()
        for alan, deger in (("grup", "arama"), ("ek", "eposta:X"), ("posta_yonu", "gelen"), ("asama", 1)):
            bos = 0 if alan == "asama" else None
            frappe.db.set_value("SP CRM Hareket", h["kod"], alan, deger, update_modified=False)
            self.assertFalse(self.hareketler()[h["kod"]]["silinebilir"], alan)
            frappe.db.set_value("SP CRM Hareket", h["kod"], alan, bos, update_modified=False)
        self.assertTrue(self.hareketler()[h["kod"]]["silinebilir"])


class TestOzelAlan(YaziTesti):
    def alan(self, etiket: str = "Bayi numarası") -> dict:
        return self.ekle(SAHIP, "crm/ozel-alanlar", {"alanlar": {"etiket": etiket, "tur": "metin"}})

    def kapat(self, alan: dict) -> dict:
        durum, yeni = self.istek(SAHIP, "PATCH", f"crm/ozel-alanlar/{alan['anahtar']}", {"etkin": False, "surum": alan["surum"]})
        self.assertEqual(durum, 200, yeni)
        return yeni

    def test_acik_ve_dolu_alan_silinmez_bos_ve_kapali_alan_silinir(self):
        alan = self.alan()
        yol = f"crm/ozel-alanlar/{alan['anahtar']}"
        self.assertEqual([*self.istek(SAHIP, "DELETE", yol)][0], 409)
        self.assertEqual(self.istek(SAHIP, "DELETE", yol)[1]["kod"], "alan-acik")
        self.kapat(alan)
        lead = frappe.db.get_value("CRM Lead", {"sp_kod": ADAY})
        onceki = frappe.db.get_value("CRM Lead", lead, "sp_ozel")
        frappe.db.set_value("CRM Lead", lead, "sp_ozel", f'{{"{alan["anahtar"]}": "42"}}', update_modified=False)
        self.assertEqual(self.istek(SAHIP, "DELETE", yol)[1]["kod"], "alan-dolu")
        frappe.db.set_value("CRM Lead", lead, "sp_ozel", onceki, update_modified=False)
        once = goruntu()
        durum, silinen = self.istek(SAHIP, "DELETE", yol)
        self.assertEqual([durum, silinen["tur"], silinen["ad"]], [200, "ozel-alanlar", "Bayi numarası"])
        # Sabit ad başka alana verilmez. Yoksa silinen alan geri gelemezdi.
        self.assertNotEqual(self.alan("Bayi numarası")["anahtar"], alan["anahtar"])
        yeni = next(a for a in self.al(SAHIP, "crm/ozel-alanlar")["alanlar"] if a["etiket"] == "Bayi numarası")
        self.assertFalse(self.listede(silinen["silinen_kod"])["geri_alinabilir"])
        frappe.db.delete("SP CRM Ozel Alan", {"name": yeni["anahtar"]})
        self.assertEqual(self.geri_al(silinen["silinen_kod"])["kod"], alan["anahtar"])
        self.esit(once, goruntu())

    def test_alani_yalniz_sahip_siler_ve_gorur(self):
        alan = self.kapat(self.alan())
        yol = f"crm/ozel-alanlar/{alan['anahtar']}"
        for kullanici in (OPERASYON, ORTAK, LIDER, MUHASEBE, DESTEK):
            self.assertEqual(self.istek(kullanici, "DELETE", yol)[0], 403, kullanici)
        self.assertEqual(self.istek(self.sahip2, "DELETE", yol)[0], 404)
        silinen = self.istek(SAHIP, "DELETE", yol)[1]["silinen_kod"]
        self.assertIsNone(self.listede(silinen, OPERASYON))
        self.geri_al(silinen, OPERASYON, 404)
        self.geri_al(silinen)
