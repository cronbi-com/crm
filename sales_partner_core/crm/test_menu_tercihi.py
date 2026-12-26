"""Telefon alt menüsü seçiminin testleri.

Kabul cümlesi: Kullanıcı alt menüde 2. ve 3. yeri kendisi seçer. Seçim hesabında kalır.
Yalnız açabildiği ekranları görür. Yetkisi kalkan ekranın yerine hazır ekran gelir.
"""

from unittest.mock import patch

import frappe

from sales_partner_core.crm import menu_tercihi
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, OPERASYON, ORTAK, SAHIP
from sales_partner_core.crm.test_proje_yalitimi import YalitimTesti

YOL = "crm/menu-tercihi"


class TestMenuTercihi(YalitimTesti):
    def oku(self, kullanici: str = ORTAK) -> dict:
        durum, yanit = self.istek(kullanici, "GET", YOL)[:2]
        self.assertEqual(durum, 200, yanit)
        return yanit

    def yaz(self, sekmeler, kullanici: str = ORTAK, surum=None):
        surum = surum if surum is not None else self.oku(kullanici)["surum"]
        return self.istek(kullanici, "PUT", YOL, {"sekmeler": sekmeler, "surum": surum})[:2]

    def test_hazir_siralama_ve_okuma_kayit_acmaz(self):
        for kullanici in (SAHIP, MUHASEBE, OPERASYON, LIDER, ORTAK, self.ikinci["ortak"]):
            yanit = self.oku(kullanici)
            self.assertEqual([yanit["sekmeler"], yanit["surum"]], [["crm-adaylar", "crm-firsatlar"], "0"], kullanici)
            self.assertIn("crm-gorevler", yanit["secenekler"])
        self.assertEqual(frappe.db.count(menu_tercihi.TABLO), 0)

    def test_secim_hesapta_kalir_ve_yalniz_o_kullaniciyi_etkiler(self):
        durum, yanit = self.yaz(["crm-gorevler", "crm-raporlar"])
        self.assertEqual([durum, yanit["sekmeler"]], [200, ["crm-gorevler", "crm-raporlar"]])
        self.assertEqual(self.oku(), yanit)
        self.assertEqual(self.yaz(["crm-raporlar", "crm-gorevler"])[1]["sekmeler"], ["crm-raporlar", "crm-gorevler"])
        self.assertEqual(frappe.db.count(menu_tercihi.TABLO), 1)
        for baskasi in (LIDER, self.ikinci["ortak"]):
            self.assertEqual(self.oku(baskasi)["sekmeler"], list(menu_tercihi.HAZIR))
        # Muhasebe CRM kaydına yazamaz ama kendi menüsünü seçer.
        self.assertEqual(self.yaz(["crm-gorevler", "dashboard"], MUHASEBE)[0], 200)
        frappe.set_user("Administrator")
        cumleler = frappe.get_all("SP CRM Denetim", filters={"kullanici": ORTAK}, pluck="cumle", limit=0)
        self.assertTrue(any(c.endswith("kendi telefon alt menüsünü değiştirdi.") for c in cumleler))

    def test_baska_projede_hazir_siralama_gecerlidir(self):
        self.yaz(["crm-gorevler", "crm-raporlar"])
        frappe.db.set_value("SP Kullanici Profili", {"kullanici": ORTAK}, "proje", "segika")
        frappe.clear_cache(user=ORTAK)
        self.assertEqual(self.oku()["sekmeler"], list(menu_tercihi.HAZIR))

    def test_yetkisi_kalkan_ekranin_yerine_hazir_ekran_gelir_ve_listelenmez(self):
        self.yaz(["crm-firsatlar", "crm-gorevler"])
        gercek = frappe.has_permission
        kapali = lambda tablo, *a, **k: tablo != "CRM Task" and gercek(tablo, *a, **k)  # noqa: E731
        with patch.object(menu_tercihi.frappe, "has_permission", side_effect=kapali):
            yanit = self.oku()
            self.assertNotIn("crm-gorevler", yanit["secenekler"])
            # "Fırsatlar" zaten seçili. Boş kalan yere öteki hazır ekran gelir, aynı ekran iki kez çizilmez.
            self.assertEqual(yanit["sekmeler"], ["crm-firsatlar", "crm-adaylar"])
            durum, hata = self.yaz(["crm-adaylar", "crm-gorevler"])
            self.assertEqual([durum, hata["kod"]], [400, "menu-gecersiz"])
        # Yetki geri gelince seçim de geri gelir.
        self.assertEqual(self.oku()["sekmeler"], ["crm-firsatlar", "crm-gorevler"])

    def test_hakedis_ekranini_yalniz_hakedis_goren_secer(self):
        self.assertIn("hakedis-aylar", self.oku()["secenekler"])
        frappe.db.set_value("SP Kullanici Profili", {"kullanici": ORTAK}, "ortak_kodu", None)
        frappe.clear_cache(user=ORTAK)
        self.assertFalse(set(menu_tercihi.HAKEDIS_EKRANLARI) & set(self.oku()["secenekler"]))

    def test_hatali_girdi_400_eski_surum_409_oturumsuz_401(self):
        for sekmeler in (None, "crm-gorevler", [], ["crm-gorevler"], ["crm-gorevler"] * 2, ["crm-gorevler", 3],
                         ["crm-gorevler", "crm-raporlar", "crm-ara"], ["crm-gorevler", "olmayan"], ["bugun", "crm-gorevler"],
                         ["crm-gorevler", "crm-kullanicilar"]):  # fmt: skip
            durum, hata = self.yaz(sekmeler)
            self.assertEqual([durum, hata["kod"]], [400, "menu-gecersiz"], sekmeler)
        self.assertEqual(self.yaz(["crm-gorevler", "crm-ara"])[0], 200)
        durum, hata = self.yaz(["crm-gorevler", "crm-raporlar"], surum="0")
        self.assertEqual([durum, hata["kod"]], [409, "surum-eski"])
        self.assertEqual(self.oku()["sekmeler"], ["crm-gorevler", "crm-ara"])
        for yontem in ("GET", "PUT"):
            self.assertEqual(self.istek("Guest", yontem, YOL, {"sekmeler": list(menu_tercihi.HAZIR), "surum": "0"})[0], 401)
