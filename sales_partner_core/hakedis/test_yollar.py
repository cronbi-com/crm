"""Yol tablosunun testleri. Frappe gerekmez.

Çalıştırma: `python3 -m unittest sales_partner_core.hakedis.test_yollar`
"""

from __future__ import annotations

import inspect
import re
import sys
import unittest

# Bu değer `yollar` içe aktarılmadan önce ölçülür. Bench testlerinde Frappe zaten yüklüdür.
FRAPPE_ONCEDEN_YUKLU = "frappe" in sys.modules

from sales_partner_core.hakedis import yollar

# Eşleştirme belgesindeki 49 uçtan yazılanlar. Yöntem ve örnek yol.
YAZILAN_UCLAR = """
GET hakedis | GET hakedis/aylar | GET hakedis/prim | GET hakedis/oduller | GET hakedis/HS-000001/aciklama
GET ozet | GET hareketler
GET musteriler | GET musteriler/IST-0001 | GET musteriler/IST-0001/odemeler
GET ortaklar | GET ortaklar/istoc-cozum-05 | GET ortaklar/istoc-cozum-05/odemeler | GET ag | GET ag/istoc-cozum-05
GET profil | PUT profil
GET turler | POST turler | GET turler/cozum-ortagi | GET turler/cozum-ortagi/kurallar/1
POST turler/cozum-ortagi/kurallar/3 | PUT turler/cozum-ortagi/kurallar/2 | PATCH turler/cozum-ortagi/kurallar/2
GET kural-bloklari | GET kural-matrisi | GET sema/ortak-turu/cozum-ortagi | GET sema/kural-blogu/kota
GET senaryolar | POST senaryolar | GET senaryolar/S-0001 | GET karlilik
GET yonetim/ay-kapanisi/2026-10 | PATCH yonetim/ay-kapanisi/2026-10 | POST ay-kapanisi/2026-10/baslat | GET takvim
GET odemeler | GET yonetim/odemeler | PATCH yonetim/odemeler | PATCH yonetim/odemeler/OT-2026-10-0001
GET belgeler | POST belgeler | GET vergi/profiller
GET baglantilar | GET baglantilar/huni
"""
# Kurallı uçlar: süren işler, arama, süzgeç, açıklama ve rapor. Ayrı tablodadır, çünkü yanıtları
# örnek veri başlığını her zaman taşır. Geri bildirim ucu kayıt yazar ve `rest.py` dosyasındadır.
KURALLI_UCLAR = """
GET asistan/isler | GET asistan/arama | POST suzgec/cozumle | GET suzgec/oneriler
GET aciklama/hakedis-satiri/HS-000001 | GET rapor/hakedis-satiri/HS-000001
"""


def _uclar(metin: str) -> list:
    return [tuple(parca.split()) for parca in metin.replace("\n", "|").split("|") if parca.strip()]


def _eslesenler(yontem: str, yol: str) -> list:
    return [(y, d, i) for y, d, i in yollar.TABLO if y == yontem and re.fullmatch(d, yol)]


class YolTablosu(unittest.TestCase):
    def test_tablo_frappe_olmadan_ice_aktarilir(self):
        if FRAPPE_ONCEDEN_YUKLU:
            # Bench testleri Frappe'yi önceden yükler. Bu denetim yalnız Frappe'siz çalıştırmada anlamlıdır.
            self.skipTest("Frappe bu süreçte önceden yüklü.")
        self.assertNotIn("frappe", sys.modules)

    def test_kirk_bes_uc_tam_bir_yolla_eslesir(self):
        uclar = _uclar(YAZILAN_UCLAR)
        self.assertEqual(len(uclar), 45)
        self.assertEqual(len(yollar.TABLO), 45)
        self.assertEqual(len(yollar.HAKEDIS_YOLLARI), 45)
        kullanilan = set()
        for yontem, yol in uclar:
            eslesen = _eslesenler(yontem, yol)
            self.assertEqual(len(eslesen), 1, f"{yontem} {yol}")
            kullanilan.add((eslesen[0][0], eslesen[0][1]))
        self.assertEqual(len(kullanilan), 45)

    def test_alti_kuralli_uc_kendi_tablosunda_tam_bir_yolla_eslesir(self):
        uclar = _uclar(KURALLI_UCLAR)
        self.assertEqual(len(uclar), 6)
        self.assertEqual(len(yollar.KURALLI_TABLO), 6)
        self.assertEqual(len(yollar.KURALLI_YOLLAR), 6)
        kullanilan = set()
        for yontem, yol in uclar:
            eslesen = [(y, d) for y, d, _ in yollar.KURALLI_TABLO if y == yontem and re.fullmatch(d, yol)]
            self.assertEqual(len(eslesen), 1, f"{yontem} {yol}")
            kullanilan.add(eslesen[0])
            # Kurallı uç hakediş tablosundaki hiçbir yolla çakışmaz.
            self.assertEqual(_eslesenler(yontem, yol), [], f"{yontem} {yol}")
        self.assertEqual(len(kullanilan), 6)
        # Hakediş uçları da kurallı tabloya düşmez. Örneğin satır açıklaması kendi ucunda kalır.
        for yontem, yol in _uclar(YAZILAN_UCLAR):
            self.assertEqual([d for y, d, _ in yollar.KURALLI_TABLO if y == yontem and re.fullmatch(d, yol)], [], f"{yontem} {yol}")

    def test_nesne_ve_kimlik_egik_cizgi_tasimaz(self):
        desenler = [d for _, d, _ in yollar.KURALLI_TABLO if "nesne" in d]
        self.assertEqual(len(desenler), 2)
        for desen in desenler:
            self.assertIsNone(re.fullmatch(desen, desen.split("/")[0] + "/hakedis-ayi/2026-11/ek"))
            self.assertIsNone(re.fullmatch(desen, desen.split("/")[0] + "/hakedis-ayi"))
            eslesme = re.fullmatch(desen, desen.split("/")[0] + "/seviye/istoc-cozum-05-2026-11")
            self.assertEqual(eslesme.groupdict(), {"nesne": "seviye", "kimlik": "istoc-cozum-05-2026-11"})

    def test_yol_girdileri_isin_girdileriyle_ayni(self):
        for yontem, desen, is_ in [*yollar.TABLO, *yollar.KURALLI_TABLO]:
            girdiler = inspect.signature(is_).parameters
            self.assertEqual(list(girdiler)[:2], ["depo", "b"], is_.__name__)
            for ad in re.compile(desen).groupindex:
                self.assertIn(ad, girdiler, f"{yontem} {desen}")
            zorunlu = [a for a, p in girdiler.items() if p.default is inspect.Parameter.empty and a not in ("depo", "b")]
            self.assertEqual(sorted(zorunlu), sorted(re.compile(desen).groupindex), f"{yontem} {desen}")

    def test_sorgu_girdileri(self):
        sorgular = {is_.__name__: yollar.sorgu_adlari(is_, re.compile(d).groupindex) for _, d, is_ in yollar.TABLO}
        self.assertEqual(sorgular["ay_getir"], ["ay", "ortak"])
        self.assertEqual(sorgular["yonetim_odemelerini_getir"], ["ay", "durum", "belge"])
        self.assertEqual(sorgular["ortaklari_getir"], ["tur", "durum"])
        self.assertEqual(sorgular["hareketleri_getir"], ["sinir"])
        self.assertEqual(sorgular["belge_yukle"], [])
        self.assertEqual(sorgular["ozet_getir"], [])
        kuralli = {is_.__name__: yollar.sorgu_adlari(is_, re.compile(d).groupindex) for _, d, is_ in yollar.KURALLI_TABLO}
        self.assertEqual(
            kuralli,
            {
                "isleri_getir": [],
                "kayit_ara": ["q"],
                "cumleyi_cozumle": [],
                "onerileri_getir": ["ekran"],
                "aciklama_getir": ["ortak"],
                "rapor_getir": ["ortak"],
            },
        )

    def test_bicim_rest_tablosuyla_ayni(self):
        for yontem, desen, uc in [*yollar.HAKEDIS_YOLLARI, *yollar.KURALLI_YOLLAR]:
            self.assertIn(yontem, ("GET", "POST", "PUT", "PATCH"))
            self.assertFalse(desen.startswith("/"))
            self.assertTrue(callable(uc))


if __name__ == "__main__":
    unittest.main()
