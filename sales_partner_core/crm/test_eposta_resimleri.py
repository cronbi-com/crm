"""Hiçbir e-posta dışarıdan resim yüklemez. Yüklerse alıcı "resimler görünmüyor" uyarısı görür.

E-postada yalnız logo resmi bulunur. Logo PNG'dir ve base64 olarak e-postanın içindedir.
SVG kullanılmaz, çünkü SOGo, Gmail, Outlook ve Yahoo gömülü SVG'yi siler.
Bu dosya CRM'in kendi şablonlarını dener. Sistem e-postalarını `test_sistem_epostalari` aynı işlevle dener.

Çalıştırma: `bench --site <site> run-tests --module sales_partner_core.crm.test_eposta_resimleri`
"""

import base64
import json
import os
import re
import unittest

from bs4 import BeautifulSoup

from sales_partner_core.crm import eposta, eposta_kabugu, eposta_sablonu

GOMULU = r'\ssrc="data:image/png;base64,[A-Za-z0-9+/=]+"'
YASAK = {
    "dışarıdan resim": rf"<img(?![^>]*{GOMULU})",
    "svg": r"<svg",
    "background": r"\sbackground\s*=",
    "css url()": r"url\s*\(",
    "@import": r"@import",
    "link": r"<link\b",
    "başka kaynak": r"<(?:image|picture|source|video|audio|iframe|object|embed|use)\b|\ssrcset\s*=",
    "ek resim": r"cid:",
    "okundu resmi": r"email_open_check",
}
PROJELER = ("segika", "thoptan", "istoc")


def resimleri_denetle(test: unittest.TestCase, html: str, logo: int = 1) -> None:
    """E-postada yalnız `logo` kadar gömülü logo vardır. Resim görünmezse yerinde marka adı kalır."""
    for ad, desen in YASAK.items():
        test.assertNotRegex(html, re.compile(desen, re.I), ad)
    belge = BeautifulSoup(html, "html.parser")
    test.assertEqual(len(belge.find_all("img")), logo)
    kutular = belge.select('[data-bolum="logo"]')
    test.assertEqual(len(kutular), logo)
    for kutu in kutular:
        resim = kutu.find("img")
        # Ekran okuyucu resmi atlar ve marka adını bir kez okur.
        test.assertEqual(resim["alt"], "")
        # Sabit ölçü yazılırsa resim görünmeyince yerinde boş çerçeve kalır.
        test.assertFalse(resim.has_attr("width") or resim.has_attr("height"))
        test.assertNotRegex(resim["style"], r"(?<!max-)(?:width|height)\s*:")
        test.assertTrue(base64.b64decode(resim["src"].split(",", 1)[1]).startswith(b"\x89PNG\r\n\x1a\n"))
        test.assertRegex(kutu["style"], r"height:\d+px;overflow:hidden")
        resim.decompose()
        test.assertRegex(kutu.get_text(strip=True), r"(?i)^(segika\.|thoptan|istoc)$")


class TestEpostaResimleri(unittest.TestCase):
    def test_crm_sablonlari_disaridan_resim_istemez(self):
        with open(os.path.join(eposta_sablonu.KLASOR, "sablon_eslik.json"), encoding="utf-8") as dosya:
            eslik = json.load(dosya)
        self.assertGreater(len(eslik["epostalar"]), 10)
        for proje in PROJELER:
            for ad in eslik["epostalar"]:
                with self.subTest(proje=proje, eposta=ad):
                    html = eposta_sablonu.eposta_html({**eslik["girdi"][ad], "proje": proje})
                    resimleri_denetle(self, html, logo=0 if eslik["girdi"][ad].get("kisa") else 1)
                    self.assertEqual(eposta._tam_belge(html).count("<img"), html.count("<img"))

    def test_kisa_govde_belgeye_okundu_resmi_koymaz(self):
        resimleri_denetle(self, eposta._tam_belge("<p>Merhaba</p>"), logo=0)

    def test_hesabin_alt_yazisindaki_resmin_yerine_aciklamasi_gelir(self):
        alt = '<p background="https://ornek.test/z.png" style="color:red;background:url(https://ornek.test/b.png)">İyi günler <img src="https://ornek.test/imza.png" alt="Örnek imza"></p>'
        for kisi_yazdi in (True, False):
            with self.subTest(kisi_yazdi=kisi_yazdi):
                parca = {"baslik": "", "govde": "<p>Merhaba</p>", "alt": alt, "sistem": False}
                html, metin = eposta_kabugu.kabuga_koy({"proje": "segika", "ad": "Segika"}, "Konu", parca, kisi_yazdi)
                resimleri_denetle(self, html)
                self.assertIn("İyi günler Örnek imza", html)
                self.assertNotIn("imza.png", metin)

    def test_kisinin_kendi_resmi_ve_ek_resim_kalir(self):
        govde = '<p>Bakın <img src="https://ornek.test/a.png" alt="ekran"><img src="cid:7"></p>'
        for kisi_yazdi in (True, False):
            with self.subTest(kisi_yazdi=kisi_yazdi):
                parca = {"baslik": "", "govde": govde, "alt": "", "sistem": not kisi_yazdi}
                html, _ = eposta_kabugu.kabuga_koy({"proje": "segika", "ad": "Segika"}, "Konu", parca, kisi_yazdi)
                self.assertEqual("https://ornek.test/a.png" in html, kisi_yazdi)
                self.assertIn('src="cid:7"', html)

    def test_aciklamasiz_resim_iz_birakir(self):
        for resim, beklenen in (
            ('<a href="https://ornek.test"><img src="https://ornek.test/a.png"></a>', ">Resim</a>"),
            ('<picture><source srcset="https://ornek.test/b.png"><img src="https://ornek.test/b.png" alt="Afiş"></picture>', "Bakın Afiş</p>"),
            ('<img src="https://ornek.test/p.png" width="1" height="1">', "Bakın </p>"),
            ('<img src="https://ornek.test/s.png" alt="">', "Bakın </p>"),
        ):
            with self.subTest(resim=resim):
                parca = {"baslik": "", "govde": f"<p>Bakın {resim}</p>", "alt": "", "sistem": True}
                html, _ = eposta_kabugu.kabuga_koy({"proje": "segika", "ad": "Segika"}, "Konu", parca, False)
                resimleri_denetle(self, html)
                self.assertIn(beklenen, html)

    def test_web_sayfasinda_logo_svg_cizimidir(self):
        """Tarayıcı SVG'yi gösterir. SVG her ekranda keskindir."""
        html = eposta_sablonu.logo_html({"proje": "segika", "kisa": True}, sayfa=True)
        self.assertIn("<svg", html)
        self.assertNotIn("<img", html)
