"""Sohbet köprüsü imzasının testleri. Frappe gerekmez.

Çalıştırma: `python3 -m unittest sales_partner_core.sohbet.test_imza`

Kabul cümlesi: İmza kaynağı, zamanı, olay kimliğini ve gövdeyi kapsar. Bunlardan biri değişirse imza
geçersiz olur. İki depodaki imza hesabı aynı sonucu verir.
"""

from __future__ import annotations

import unittest

from sales_partner_core.sohbet import imza

IMZA_KEY = "ornek-imza-anahtari-0123456789abcdef"  # uydurma test değeri
GOVDE = b'{"event_id": "ornek-1", "type": "ticket.created"}'
# Bu değer sohbet deposundaki `cronbi_chat.bridge.signature.sign` işlevinden alındı.
# İki depo aynı girdiyle aynı imzayı üretmelidir.
ORTAK_IMZA = "v1=76a8864a8d4f3097ea696983caf813af5a69f26b142339da3baf22aee2241376"


class ImzaTesti(unittest.TestCase):
    def test_iki_depo_ayni_imzayi_uretir(self):
        self.assertEqual(imza.imzala(IMZA_KEY, "a-sirketi", "1798000000", "ornek-1", GOVDE), ORTAK_IMZA)

    def test_govde_degisirse_imza_degisir(self):
        ilk = imza.imzala(IMZA_KEY, "a-sirketi", "1798000000", "ornek-1", GOVDE)
        self.assertNotEqual(ilk, imza.imzala(IMZA_KEY, "a-sirketi", "1798000000", "ornek-1", GOVDE + b" "))

    def test_olay_kimligi_degisirse_imza_degisir(self):
        ilk = imza.imzala(IMZA_KEY, "a-sirketi", "1798000000", "ornek-1", GOVDE)
        self.assertNotEqual(ilk, imza.imzala(IMZA_KEY, "a-sirketi", "1798000000", "ornek-2", GOVDE))

    def test_kaynak_degisirse_imza_degisir(self):
        ilk = imza.imzala(IMZA_KEY, "a-sirketi", "1798000000", "ornek-1", GOVDE)
        self.assertNotEqual(ilk, imza.imzala(IMZA_KEY, "b-sirketi", "1798000000", "ornek-1", GOVDE))

    def test_zaman_degisirse_imza_degisir(self):
        ilk = imza.imzala(IMZA_KEY, "a-sirketi", "1798000000", "ornek-1", GOVDE)
        self.assertNotEqual(ilk, imza.imzala(IMZA_KEY, "a-sirketi", "1798000001", "ornek-1", GOVDE))

    def test_basliklar_dort_alani_tasir(self):
        basliklar = imza.istek_basliklari("a-sirketi", IMZA_KEY, "ornek-1", GOVDE, simdi=1798000000)
        self.assertEqual(basliklar["X-Cronbi-Source"], "a-sirketi")
        self.assertEqual(basliklar["X-Cronbi-Timestamp"], "1798000000")
        self.assertEqual(basliklar["X-Cronbi-Event-Id"], "ornek-1")
        self.assertEqual(basliklar["X-Cronbi-Signature"], ORTAK_IMZA)
        self.assertEqual(basliklar["Content-Type"], "application/json")

    def test_gelen_istek_dogrulanir(self):
        basliklar = imza.istek_basliklari("a-sirketi", IMZA_KEY, "ornek-1", GOVDE, simdi=1798000000)
        self.assertTrue(imza.dogrula(basliklar, "a-sirketi", IMZA_KEY, GOVDE, simdi=1798000300))
        self.assertFalse(imza.dogrula(basliklar, "a-sirketi", IMZA_KEY, GOVDE, simdi=1798000301))
        self.assertFalse(imza.dogrula(basliklar, "a-sirketi", IMZA_KEY, GOVDE, simdi=1797999699))
        self.assertFalse(imza.dogrula(basliklar, "b-sirketi", IMZA_KEY, GOVDE, simdi=1798000000))
        self.assertFalse(imza.dogrula(basliklar, "a-sirketi", IMZA_KEY, GOVDE + b" ", simdi=1798000000))
        self.assertFalse(imza.dogrula(basliklar, "a-sirketi", "", GOVDE, simdi=1798000000))
        self.assertFalse(imza.dogrula({}, "a-sirketi", IMZA_KEY, GOVDE, simdi=1798000000))
        for ad, deger in (("X-Cronbi-Signature", "v1=ç"), ("X-Cronbi-Timestamp", "yarın"), ("X-Cronbi-Timestamp", "٣" * 10), ("X-Cronbi-Event-Id", "")):
            self.assertFalse(imza.dogrula({**basliklar, ad: deger}, "a-sirketi", IMZA_KEY, GOVDE, simdi=1798000000), deger)

    def test_bos_anahtarla_imza_uretilmez(self):
        with self.assertRaises(ValueError):
            imza.imzala("", "a-sirketi", "1798000000", "ornek-1", GOVDE)


if __name__ == "__main__":
    unittest.main()
