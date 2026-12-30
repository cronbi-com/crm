"""Deneme aracı yalnız test sitesine yazar ve hatada da kendi satırlarını kaldırır."""

import unittest
from unittest.mock import Mock, patch

from deploy import crm_liste_olc as olc


class ListeOlcumTesti(unittest.TestCase):
    def test_kapali_site(self):
        frappe = Mock()
        frappe.conf.get.return_value = "0"
        with self.assertRaises(PermissionError):
            olc.calistir(frappe, Mock())
        frappe.db.savepoint.assert_not_called()

    def test_hatada_da_temizler(self):
        frappe = Mock()
        frappe.conf.get.return_value = 1
        with patch.object(olc, "_ekle", side_effect=RuntimeError), self.assertRaises(RuntimeError):
            olc.calistir(frappe, Mock())
        frappe.db.rollback.assert_called_once_with(save_point=olc.NOKTA)

    def test_iki_surume_ayni_sorgular(self):
        self.assertEqual(olc.ADET, 46000)
        self.assertEqual(set(olc.SORGULAR), {"crm/liste-ozeti", "crm/liste-alanlari", "crm/adaylar"})
        self.assertIn("sehir", olc.SORGULAR["crm/adaylar"]["kosul"])

    def test_tam_olcum_ve_temizlik(self):
        """Üç uç da bir ısınma ve beş ölçüm isteği alır."""
        frappe = Mock()
        frappe.conf.get.return_value = True
        frappe.db.get_table_columns.return_value = ["name", "sp_kod", "sp_sehir"]
        cagir = Mock(
            return_value=(200, {"toplam": 46000, "sayfalama": {"toplam": 23000}, "adaylar": [{"sehir": "Ankara"}], "alanlar": [{}]}, {})
        )
        sonuc = olc.calistir(frappe, cagir)
        self.assertEqual(sum(len(cagri.args[2]) for cagri in frappe.db.bulk_insert.call_args_list), 46000)
        self.assertEqual(cagir.call_count, 18)
        self.assertEqual(len(sonuc["crm/adaylar"]["sureler_ms"]), 5)
        frappe.db.rollback.assert_called_once_with(save_point=olc.NOKTA)
