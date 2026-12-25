"""Durum gruplarının saf kuralları. Veritabanı gerekmez.

Çalıştırma: `python3 -m unittest sales_partner_core.crm.test_durum_gruplari`
"""

import json
import os
import unittest
from unittest.mock import patch

from sales_partner_core.crm import durum_gruplari as dg

DEPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ORNEK_KOPYA = os.path.join(DEPO, "frontend", "src", "baglanti", "api", "mock", "veri", "durumGruplari.json")
BOS = {}


def sec(proje, ham, grup, durum, eski="yeni", **cevap):
    return dg.degistir(proje, dg.coz(proje, eski, ham), grup, durum, **cevap)


class TestKatalog(unittest.TestCase):
    def test_grup_ve_durum_sayilari(self):
        for proje, beklenen in (("segika", [7, 4, 7, 5, 6]), ("istoc", [7, 4, 8, 6, 6]), ("thoptan", [7, 4, 8, 6, 6])):
            gruplar = dg.katalog(dg.kol(proje))["gruplar"]
            self.assertEqual([len(g["durumlar"]) for g in gruplar], beklenen, proje)
            self.assertEqual([g["kod"] for g in gruplar if g["otomatik"]], ["eposta_durumu"])

    def test_projenin_kendi_adlari(self):
        self.assertEqual(dg.grup("segika", "tanisma")["ad"], "Demo")
        self.assertEqual(dg.grup("istoc", "tanisma")["ad"], "Kurulum")
        self.assertIsNone(dg.durum("segika", "ilgi", "alici"))
        self.assertIsNone(dg.durum("istoc", "tanisma", "ertelendi"))
        self.assertIsNone(dg.konu("istoc", "tesvik"))
        self.assertEqual(dg.neden("segika", "musavir-bakiyor")["ad"], "Müşavir bakıyor")

    def test_kodlar_tektir_ve_her_durumun_aciklamasi_vardir(self):
        for kol in ("segika", "istoc"):
            for g in dg.katalog(kol)["gruplar"]:
                kodlar = [x["kod"] for x in g["durumlar"]]
                self.assertEqual(len(kodlar), len(set(kodlar)))
                self.assertTrue(all(isinstance(x["aciklama"], str) and x["aciklama"].endswith(".") for x in g["durumlar"]))

    @unittest.skipUnless(os.path.exists(ORNEK_KOPYA), "Örnek API'nin kopyası bu kurulumda yok.")
    def test_ornek_api_ayni_dosyayi_kullanir(self):
        with open(ORNEK_KOPYA, encoding="utf-8") as a, open(dg.DOSYA, encoding="utf-8") as b:
            self.assertEqual(json.load(a), json.load(b))


class TestCozum(unittest.TestCase):
    def test_eski_kayit_genel_durumundan_okunur_ve_durumu_degismez(self):
        for eski in ("yeni", "gorusuluyor", "uygun", "kayip"):
            for proje in ("segika", "istoc"):
                g = dg.coz(proje, eski, BOS)
                self.assertEqual(dg.genel_durum(proje, g), eski)

    def test_eski_kaydin_sirasi(self):
        beklenen = {"yeni": "arama", "gorusuluyor": "ilgi", "uygun": "tanisma", "kayip": "kapali", "donustu": "firsat"}
        self.assertEqual({e: dg.satir("segika", e, BOS)["adim"] for e in beklenen}, beklenen)

    def test_masada_degisen_durum_gecerlidir(self):
        yazili = {"arama": "acmadi", "ilgi": "anlatilmadi"}
        self.assertEqual(dg.coz("segika", "yeni", yazili)["arama"], "acmadi")
        self.assertEqual(dg.coz("segika", "uygun", yazili)["ilgi"], "ilgileniyor")

    def test_aramayin_diyen_kayit_baska_yerden_acilmaz(self):
        for eski in ("yeni", "uygun", "kayip", "donustu"):
            self.assertEqual(dg.satir("istoc", eski, {"arama": "aramayin"})["durum_adi"], "Aramayın", eski)

    def test_taninmayan_deger_yazilmamis_sayilir(self):
        g = dg.coz("segika", "yeni", {"arama": "bozuk", "konu": "bozuk", "neden": "bozuk"})
        self.assertEqual((g["arama"], g["konu"], g["neden"]), ("aranacak", None, None))


class TestSatir(unittest.TestCase):
    def test_ayni_durum_bir_kez_hesaplanir_ve_satirlar_birbirini_degistirmez(self):
        """Listede on binlerce aday vardır, farklı durum sayısı ise azdır."""
        dg._satir.cache_clear()
        ham = {ad: None for ad in dg.SAKLANANLAR}
        with patch.object(dg, "coz", wraps=dg.coz) as coz:
            ilk, ikinci = dg.satir("istoc", "yeni", ham), dg.satir("istoc", "yeni", dict(ham))
            segika = dg.satir("segika", "yeni", ham)
        self.assertEqual(coz.call_count, 2)
        self.assertEqual(ilk, ikinci)
        ilk["durum_adi"] = "değişti"
        self.assertNotEqual(ilk, dg.satir("istoc", "yeni", ham))
        self.assertEqual(segika, dg.satir("segika", "yeni", ham))


class TestDegisim(unittest.TestCase):
    def test_musterinin_yolu(self):
        g = dg.coz("segika", "yeni", BOS)
        adimlar = []
        for grup, durum in (
            ("arama", "acmadi"), ("arama", "gorusuldu"), ("ilgi", "ilgileniyor"), ("tanisma", "planlandi"),
            ("tanisma", "yapildi"), ("abonelik", "denemede"), ("abonelik", "ucretli"),
        ):  # fmt: skip
            g = dg.degistir("segika", g, grup, durum)
            adimlar.append((dg.adim("segika", "yeni", g)[0], dg.genel_durum("segika", g)))
        self.assertEqual(
            adimlar,
            [("arama", "yeni"), ("ilgi", "gorusuluyor"), ("tanisma", "uygun"), ("tanisma", "uygun"),
             ("abonelik", "uygun"), ("abonelik", "uygun"), ("abonelik", "uygun")],
        )  # fmt: skip

    def test_ilgi_secilince_arama_gorusuldu_olur(self):
        self.assertEqual(sec("istoc", BOS, "ilgi", "bilgi-istedi")["arama"], "gorusuldu")

    def test_acilmayan_telefon_ilgiyi_silmez(self):
        g = sec("segika", {"arama": "gorusuldu", "ilgi": "dusunuyor"}, "arama", "acmadi", "gorusuluyor")
        self.assertEqual((g["ilgi"], dg.adim("segika", "gorusuluyor", g)[0]), ("dusunuyor", "arama"))

    def test_onceki_gruba_donunce_sonraki_gruplar_bosalir(self):
        ham = {"arama": "gorusuldu", "ilgi": "ilgileniyor", "tanisma": "yapildi", "abonelik": "denemede"}
        g = sec("segika", ham, "tanisma", "ertelendi", "uygun")
        self.assertIsNone(g["abonelik"])
        g = sec("segika", ham, "ilgi", "dusunuyor", "uygun")
        self.assertEqual((g["tanisma"], g["abonelik"]), (None, None))

    def test_kapanan_kayit_yeniden_acilir(self):
        for ham, grup, durum in (
            ({"arama": "gorusuldu", "ilgi": "istemiyor", "neden": "fiyat"}, "arama", "aranacak"),
            ({"arama": "ulasilamadi"}, "ilgi", "bilgi-istedi"),
            ({"arama": "gorusuldu", "ilgi": "ilgileniyor", "abonelik": "birakti", "neden": "fiyat"}, "tanisma", "planlanacak"),
            ({"arama": "aramayin"}, "arama", "aranacak"),
        ):
            g = sec("segika", ham, grup, durum, "kayip")
            self.assertNotEqual(dg.genel_durum("segika", g), "kayip", ham)
            self.assertIsNone(g["neden"])

    def test_kapanis_nedeni_ve_konu_saklanir(self):
        g = sec("segika", BOS, "ilgi", "istemiyor", neden="fiyat", konu="tesvik")
        self.assertEqual((g["neden"], g["konu"], dg.genel_durum("segika", g)), ("fiyat", "tesvik", "kayip"))
        self.assertEqual(dg.degistir("segika", g, "ilgi", "dusunuyor")["konu"], "tesvik")

    def test_yeni_numara_gelince_kayit_aranacak_olur(self):
        self.assertEqual(sec("istoc", BOS, "arama", "numara-yanlis", telefon="+90 555 000 00 00")["arama"], "aranacak")
        self.assertEqual(sec("istoc", BOS, "arama", "numara-yanlis")["arama"], "numara-yanlis")

    def test_firsata_donusen_adayda_abonelik_gorunur(self):
        g = dg.degistir("segika", dg.coz("segika", "donustu", BOS), "abonelik", "ucretli")
        self.assertEqual(dg.adim("segika", "donustu", g), ("abonelik", "Abonelik", "Ücretli"))


class TestSonrakiIsGunu(unittest.TestCase):
    def test_hafta_sonu_atlanir(self):
        self.assertEqual(dg.sonraki_is_gunu("2026-12-24"), "2026-12-25")
        self.assertEqual(dg.sonraki_is_gunu("2026-12-25"), "2026-12-28")
        self.assertEqual(dg.sonraki_is_gunu("2026-12-26"), "2026-12-28")


if __name__ == "__main__":
    unittest.main()
