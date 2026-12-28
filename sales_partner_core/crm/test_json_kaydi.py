"""Kayda yazılan JSON metni. Frappe 16 etiket gördüğü metni temizler ve JSON metnini bozardı.

Çalıştırma: `bench --site <site> run-tests --module sales_partner_core.crm.test_json_kaydi`.
"""

import json

import frappe

from sales_partner_core.bicim import json_kaydi
from sales_partner_core.crm.test_crm import CrmTesti

METIN = "Fiyat <b>100 TL</b> ve 3 < 5. Satır\nsonu “tırnak” ve \"çift\"."


class TestJsonKaydi(CrmTesti):
    def test_okunan_deger_yazilanla_aynidir_ve_metinde_etiket_kalmaz(self):
        ham = json_kaydi({"ad": METIN, "liste": ["<div class=\"x y\">", 1, None]})
        self.assertNotIn("<", ham)
        self.assertEqual(json.loads(ham), {"ad": METIN, "liste": ["<div class=\"x y\">", 1, None]})
        self.assertEqual(json_kaydi({"ad": "Ayşe"}), '{"ad": "Ayşe"}')

    def test_kaydedilen_metin_iki_frappe_surumunde_de_okunur(self):
        aday = frappe.get_doc("CRM Lead", frappe.db.get_value("CRM Lead", {"sp_kod": "ADY-0001"}))
        aday.sp_ozel = json_kaydi({"not": METIN})
        aday.save(ignore_permissions=True)
        self.assertEqual(json.loads(frappe.db.get_value("CRM Lead", aday.name, "sp_ozel")), {"not": METIN})
