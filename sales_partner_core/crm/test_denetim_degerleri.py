"""Denetim satırındaki eski ve yeni değerin saf kuralları. Bu testler Frappe istemez.

Çalıştırma: `python3 -m unittest sales_partner_core.crm.test_denetim_degerleri`
"""

import json
import unittest

from sales_partner_core.crm import denetim_degerleri as dd


ALANLAR = {
    "eposta": {"title": "E-posta", "x-sira": 2},
    "telefon": {"title": "Telefon", "x-sira": 1},
    "anahtar": {"title": "Anahtar", "format": "password", "x-sira": 3},
}


class TestDegerMetni(unittest.TestCase):
    def test_deger_okunacak_halde_yazilir(self):
        for tanim, deger, beklenen in (
            ({"title": "Kaynak", "x-etiketler": {"fuar": "Fuar"}}, "fuar", "Fuar"),
            ({"title": "Kaynak", "x-etiketler": {}}, "Silinen seçenek", "Silinen seçenek"),
            ({"title": "Gün", "format": "date"}, "2026-12-29", "29 Aralık 2026"),
            ({"title": "Tutar (₺)"}, 42000.0, "42.000 ₺"),
            ({"title": "Tutar (₺)"}, 0, "0 ₺"),
            ({"title": "KDV yüzdesi"}, 8.5, "8,5"),
            ({"title": "Kuruluş yılı"}, 2026.0, "2026"),
            ({"title": "Bayi mi?"}, False, "Hayır"),
            ({"title": "Bayi mi?"}, True, "Evet"),
            ({"title": "Telefon"}, "", None),
            ({"title": "Telefon"}, None, None),
        ):
            self.assertEqual(dd.deger_metni(tanim, deger), beklenen, (tanim, deger))

    def test_bozuk_eski_deger_isi_durdurmaz(self):
        self.assertEqual(dd.deger_metni({"title": "Gün", "format": "date"}, "dün"), "dün")
        self.assertEqual(dd.deger_metni({"title": "Tutar (₺)"}, 1e40), "1e+40")
        self.assertEqual(dd.deger_metni({"title": "Sayı"}, float("inf")), "inf")


class TestFarklar(unittest.TestCase):
    def test_yalniz_degisen_alan_formdaki_sirayla_yazilir(self):
        eski = {"telefon": "1", "eposta": None, "ad": "Şemada yok"}
        self.assertEqual(
            dd.form_farklari(ALANLAR, eski, {"telefon": "2", "eposta": "a@b.test"}),
            [{"alan": "Telefon", "eski": "1", "yeni": "2"}, {"alan": "E-posta", "eski": None, "yeni": "a@b.test"}],
        )
        self.assertEqual(dd.form_farklari(ALANLAR, {"telefon": ""}, {"telefon": None}), [])

    def test_parola_alani_yazilmaz(self):
        self.assertEqual(dd.form_farklari(ALANLAR, {"anahtar": "gizli-1"}, {"anahtar": "gizli-2"}), [])

    def test_ayni_deger_fark_sayilmaz(self):
        self.assertEqual(dd.fark("Durum", "Yeni", "Yeni"), [])
        self.assertEqual(dd.fark("Durum", None, ""), [])


class TestSinir(unittest.TestCase):
    def test_uzun_metin_kesilir_ve_kesildigi_yazar(self):
        (satir,) = dd.sinirla(dd.fark("Not", "kısa", "u" * 5000))
        self.assertEqual(satir["eski"], "kısa")
        self.assertEqual(satir["yeni"], "u" * dd.DEGER_EN_UZUN + dd.KESILDI)

    def test_basi_ayni_uzun_metinlerin_farki_gorunur(self):
        (satir,) = dd.sinirla(dd.fark("Özellikler", "a" * 3000 + "ESKİ", "a" * 3000 + "YENİ"))
        self.assertIn("ESKİ", satir["eski"])
        self.assertIn("YENİ", satir["yeni"])
        self.assertTrue(satir["eski"].startswith("… "))

    def test_toplam_boyut_sinirlidir_ve_sigmayan_alan_sayilir(self):
        cok = [x for i in range(200) for x in dd.fark(f"Alan {i}", "e" * 900, "y" * 900)]
        sonuc = dd.sinirla(cok)
        self.assertLess(len(json.dumps(sonuc)), dd.TOPLAM_EN_UZUN + 2000)
        self.assertEqual(sonuc[-1]["alan"], dd.SIGMAYAN)
        self.assertIn(f"{200 - (len(sonuc) - 1)} alan daha değişti.", sonuc[-1]["yeni"])

    def test_eski_ve_bozuk_satir_bos_listedir(self):
        for ham in (None, "", "bozuk", "{}"):
            self.assertEqual(dd.oku(ham), [])


if __name__ == "__main__":
    unittest.main()
