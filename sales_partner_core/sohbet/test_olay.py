"""Sohbet köprüsü olay gövdesinin ve yanıt kararının testleri. Frappe gerekmez.

Çalıştırma: `python3 -m unittest sales_partner_core.sohbet.test_olay`

Kabul cümlesi: Gövde sohbet sitesinin beklediği alanları taşır. Uzun metin kısaltılır. Boş alan
gönderilmez. Gönderici yanıtın koduna göre olayı bitirir, yeniden dener ya da bırakır.
"""

from __future__ import annotations

import json
import unittest

from sales_partner_core.sohbet import olay

TALEP = {
    "kod": "TLP-0001",
    "konu": "Fatura adresi yanlış",
    "durum": "Açık",
    "adres": "https://a-sirketi.example/panel/crm/destek/TLP-0001",
}


class GovdeTesti(unittest.TestCase):
    def test_yeni_talep_govdesi(self):
        govde = olay.olay_govdesi(
            "ticket.created", "a-projesi", TALEP, "olay-1", "2026-12-23T14:00:00+03:00", musteri="Örnek Müşteri"
        )
        self.assertEqual(
            govde,
            {
                "event_id": "olay-1",
                "type": "ticket.created",
                "project": "a-projesi",
                "occurred_at": "2026-12-23T14:00:00+03:00",
                "ticket": {
                    "code": "TLP-0001",
                    "subject": "Fatura adresi yanlış",
                    "status": "Açık",
                    "url": "https://a-sirketi.example/panel/crm/destek/TLP-0001",
                },
                "customer": {"name": "Örnek Müşteri"},
            },
        )

    def test_bos_alanlar_gonderilmez(self):
        govde = olay.olay_govdesi("ticket.status_changed", "a-projesi", TALEP, "olay-2", "2026-12-23T14:00:00+03:00")
        for alan in ("customer", "actor", "assignee", "text"):
            self.assertNotIn(alan, govde)

    def test_uzun_metin_kisaltilir(self):
        govde = olay.olay_govdesi(
            "ticket.customer_message", "a-projesi", TALEP, "olay-3", "2026-12-23T14:00:00+03:00", metin="a" * 5000
        )
        self.assertEqual(len(govde["text"]), olay.EN_UZUN_METIN)

    def test_bilinmeyen_tur_reddedilir(self):
        with self.assertRaises(ValueError):
            olay.olay_govdesi("ticket.deleted", "a-projesi", TALEP, "olay-4", "2026-12-23T14:00:00+03:00")

    def test_eksik_talep_alani_reddedilir(self):
        eksik = dict(TALEP, adres="")
        with self.assertRaises(ValueError):
            olay.olay_govdesi("ticket.created", "a-projesi", eksik, "olay-5", "2026-12-23T14:00:00+03:00")

    def test_govde_baytlari_turkce_harfi_korur(self):
        govde = olay.olay_govdesi("ticket.created", "a-projesi", TALEP, "olay-6", "2026-12-23T14:00:00+03:00")
        baytlar = olay.govde_baytlari(govde)
        self.assertIn("yanlış".encode(), baytlar)
        self.assertEqual(json.loads(baytlar), govde)

    def test_govde_sinirin_altinda_kalir(self):
        govde = olay.olay_govdesi(
            "ticket.customer_message", "a-projesi", TALEP, "olay-7", "2026-12-23T14:00:00+03:00", metin="ş" * 5000
        )
        self.assertLess(len(olay.govde_baytlari(govde)), olay.EN_BUYUK_GOVDE)


class YanitKarariTesti(unittest.TestCase):
    def test_basarili_yanit_olayi_bitirir(self):
        self.assertEqual(olay.yanit_karari(200), olay.BITTI)

    def test_gecici_hata_yeniden_denenir(self):
        for durum in (409, 429, 500, 502, 503, 504, None):
            self.assertEqual(olay.yanit_karari(durum), olay.YENIDEN, durum)

    def test_adres_konuda_metinde_ve_adda_gizlenir(self):
        govde = olay.olay_govdesi(
            "ticket.created",
            "istoc",
            {"kod": "TLP-1", "konu": "ali@firma.test yazdı", "adres": "https://panel.test/crm/destek/TLP-1"},
            "k1",
            "2026-12-24T10:00:00+00:00",
            musteri="Ali (ali.veli+1@firma.com.tr)",
            metin="Kimden: <ali@firma.test>\nmailto:ali@firma.test, x",
        )
        self.assertNotIn("@", str(govde))
        self.assertEqual(govde["ticket"]["subject"], "[e-posta adresi] yazdı")

    def test_kalici_hata_birakilir(self):
        for durum in (400, 413, 422):
            self.assertEqual(olay.yanit_karari(durum), olay.BIRAK, durum)

    def test_yetki_hatasi_yeniden_denenir(self):
        # Saat kayması ya da yeni yazılmış anahtar düzelebilir. Olay kaybolmamalıdır.
        self.assertEqual(olay.yanit_karari(401), olay.YENIDEN)


if __name__ == "__main__":
    unittest.main()
