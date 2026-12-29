"""Thoptan'ın e-postası ve teklif belgesi.

Kabul cümlesi: Thoptan ekibi kendi adını ve logosunu taşıyan e-postayı ve teklifi hazırlar.
Onaylı metin tek yerde durur. Thoptan'ın dosyası onu kopyalamaz.
"""

import json
from unittest.mock import patch

from sales_partner_core.crm import eposta, eposta_sablonu, teklif_belgesi
from sales_partner_core.crm.test_crm import SAHIP
from sales_partner_core.crm.test_eposta_resimleri import resimleri_denetle
from sales_partner_core.crm.test_gercek_site import GercekSiteTesti


class TestThoptan(GercekSiteTesti):
    def setUp(self):
        super().setUp()
        # Test sitesinde Thoptan projesi yoktur. Kullanıcının projesi yerine yalnız metnin projesi değişir.
        yama = patch("sales_partner_core.crm.eposta.metin_projesi", lambda proje: "thoptan")
        yama.start()
        self.addCleanup(yama.stop)

    def onizle(self, **govde):
        temel = {"tur": "tanitim", "kayit_turu": "aday", "kayit_kodu": "ADY-0001", "alanlar": {"kitle": "satici"}}
        durum, yanit, _ = self.istek(SAHIP, "POST", "crm/eposta/onizle", {**temel, **govde})
        self.assertEqual(durum, 200, yanit)
        return yanit

    def test_proje_hazir_metin_listesindedir(self):
        self.assertTrue(eposta.hazir_metin_var("thoptan"))
        self.assertEqual(eposta_sablonu.marka("thoptan"), "Thoptan")

    def test_tanitim_metni_onayli_metnin_aynisidir(self):
        thoptan, onayli = eposta_sablonu.veri("thoptan"), eposta_sablonu.veri("istoc")
        for ad in ("kitleler", "kartlar", "urunler", "renk", "tasarim", "gorusme_turleri", "ana_dugme"):
            self.assertEqual(thoptan[ad], onayli[ad], ad)
        # Logo da onaylı dosyadaki Thoptan logosudur.
        self.assertEqual(thoptan["logo"], onayli["tasarim"]["tanitim_basligi"]["logo"])
        self.assertEqual(self.onizle()["konu"], "Thoptan sizi istoc.com ağına bağlar")

    def test_firma_unvani_ve_adresi_thoptana_aittir(self):
        yanit = self.onizle()
        for metin in (yanit["html"], yanit["duz_metin"]):
            self.assertIn("THOPTAN ELEKTRONİK HİZMETLER VE DIŞ TİCARET LİMİTED ŞİRKETİ", metin)
            self.assertIn("destek@thoptan.com", metin)
            for yabanci in ("iStoc Private Company Limited", "info@istoc.com", "support@istoc.com", "İngiltere ve Galler"):
                self.assertNotIn(yabanci, metin)

    def test_teklif_epostasi_ve_belgesi_thoptan_adini_tasir(self):
        yanit = self.onizle(tur="teklif", kayit_turu="firsat", kayit_kodu="FRS-0001", teklif_kodu="TKL-0001", alanlar={})
        resimleri_denetle(self, yanit["html"])
        self.assertIn('alt="Thoptan"', yanit["html"])
        self.assertNotIn("segika", yanit["duz_metin"].lower())
        belge = yanit["belge_html"]
        self.assertIn("Neden Thoptan?", belge)
        self.assertIn(teklif_belgesi.logo_verisi("thoptan"), belge)
        self.assertNotIn("Neden iStoc?", belge)

    def test_belgede_fiyat_ve_firma_unvani_yoktur(self):
        """Fiyat teklifin kaleminden, firma unvanı ayarlardan gelir. Hazır metin ikisini de yazmaz."""
        ham = json.dumps(teklif_belgesi.sablon("thoptan"), ensure_ascii=False)
        for yasak in ("€", "₺", "$", "LİMİTED", "Limited", "A.Ş."):
            self.assertNotIn(yasak, ham)
        self.assertIn("thoptan.com", teklif_belgesi.sablon("thoptan")["istatistik_kaynagi"])
