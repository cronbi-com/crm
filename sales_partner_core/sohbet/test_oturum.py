"""Sohbet tek oturum isteğinin testleri. Frappe gerekmez.

Çalıştırma: `python3 -m unittest sales_partner_core.sohbet.test_oturum`

Kabul cümlesi: CRM sitesi, giriş yapmış kişi için sohbet sitesinden tek kullanımlık kod ister.
İstek kişinin e-posta adresini ve panelin adresini taşır. İstek imzalıdır.
"""

from __future__ import annotations

import json
import unittest

from sales_partner_core.sohbet import imza, oturum

IMZA_KEY = "ornek-imza-anahtari-0123456789abcdef"  # uydurma test değeri


class KodIstegiTesti(unittest.TestCase):
    def test_govde_dort_alani_tasir(self):
        govde = oturum.kod_istegi_govdesi("kisi@ornek.test", "https://panel.a-sirketi.example", "istek-1")
        self.assertEqual(
            govde,
            {
                "purpose": "sso.issue",
                "request_id": "istek-1",
                "email": "kisi@ornek.test",
                "origin": "https://panel.a-sirketi.example",
            },
        )

    def test_eposta_kucuk_harfe_cevrilir(self):
        govde = oturum.kod_istegi_govdesi(" Kisi@Ornek.TEST ", "https://panel.a-sirketi.example", "istek-2")
        self.assertEqual(govde["email"], "kisi@ornek.test")

    def test_adres_yalniz_site_adresidir(self):
        for adres in ("", "panel.a-sirketi.example", "https://panel.a-sirketi.example/panel", "ftp://x.example"):
            with self.assertRaises(ValueError):
                oturum.kod_istegi_govdesi("kisi@ornek.test", adres, "istek-3")

    def test_bos_eposta_ve_bos_kimlik_reddedilir(self):
        with self.assertRaises(ValueError):
            oturum.kod_istegi_govdesi("", "https://panel.a-sirketi.example", "istek-4")
        with self.assertRaises(ValueError):
            oturum.kod_istegi_govdesi("kisi@ornek.test", "https://panel.a-sirketi.example", "")

    def test_istek_imzali_basliklarla_hazirlanir(self):
        basliklar, govde = oturum.kod_istegi(
            "a-sirketi", IMZA_KEY, "kisi@ornek.test", "https://panel.a-sirketi.example", "istek-5", simdi=1798000000
        )
        self.assertEqual(json.loads(govde)["request_id"], "istek-5")
        self.assertEqual(basliklar["X-Cronbi-Event-Id"], "istek-5")
        self.assertEqual(
            basliklar["X-Cronbi-Signature"], imza.imzala(IMZA_KEY, "a-sirketi", "1798000000", "istek-5", govde)
        )

    def test_yanit_karari(self):
        self.assertEqual(oturum.yanit_karari(200), oturum.KOD_VAR)
        for durum in (401, 403, 404, 409, 422, 429, 500, None):
            self.assertEqual(oturum.yanit_karari(durum), oturum.SOHBETI_GIZLE, durum)


if __name__ == "__main__":
    unittest.main()
