"""Hiçbir e-posta dışarıdan resim yüklemez. Yüklerse alıcı "resimler görünmüyor" uyarısı görür.

E-postada yalnız logo resmi bulunur. Logo PNG'dir ve e-postanın ek parçasıdır (CID).
HTML'in içine yazılan resim (`data:`) yalnız önizlemede durur. Outlook ona uyarı verir, Gmail ve SOGo onu göstermez.
Bu dosya CRM'in kendi şablonlarını dener. Sistem e-postalarını `test_sistem_epostalari` aynı işlevle dener.

Çalıştırma: `bench --site <site> run-tests --module sales_partner_core.crm.test_eposta_resimleri`
"""

import base64
import email
import io
import json
import os
import re
import unittest
from email import policy

from bs4 import BeautifulSoup
from PIL import Image

from sales_partner_core.crm import eposta, eposta_kabugu, eposta_resmi, eposta_sablonu

ONIZLEME_RESMI = r'\ssrc="data:image/png;base64,[A-Za-z0-9+/=]+"'
EK_RESIM = r'\ssrc="cid:[0-9a-f]+\.png"'
YASAK = {
    "svg": r"<svg",
    "background": r"\sbackground\s*=",
    "css url()": r"url\s*\(",
    "@import": r"@import",
    "link": r"<link\b",
    "başka kaynak": r"<(?:image|picture|source|video|audio|iframe|object|embed|use)\b|\ssrcset\s*=",
    "okundu resmi": r"email_open_check",
}
PROJELER = ("segika", "thoptan", "istoc")


def resimleri_denetle(test: unittest.TestCase, html: str, logo: int = 1, ileti=None) -> None:
    """E-postada yalnız `logo` kadar logo vardır. `ileti` verilirse HTML gönderilen iletinindir, verilmezse önizlemenindir."""
    test.assertNotRegex(html, rf"<img(?![^>]*{EK_RESIM if ileti else ONIZLEME_RESMI})", "başka resim")
    for ad, desen in YASAK.items():
        test.assertNotRegex(html, re.compile(desen, re.I), ad)
    belge = BeautifulSoup(html, "html.parser")
    test.assertEqual(len(belge.find_all("img")), logo)
    kutular = belge.select('[data-bolum="logo"]')
    test.assertEqual(len(kutular), logo)
    for kutu in kutular:
        resim = kutu.find("img")
        # Resim görünmezse yerinde marka adı yazar. Ad ikinci kez yazılmaz.
        test.assertRegex(resim["alt"], r"^(Segika|Thoptan|iStoc)$")
        test.assertEqual(kutu.get_text(strip=True), "")
        # Windows'taki Outlook ölçüyü bu iki alandan okur.
        test.assertTrue(int(resim["width"]) and int(resim["height"]))
    if ileti:
        ek_resimleri_denetle(test, ileti, html)


def ek_resimleri_denetle(test: unittest.TestCase, ileti, html: str) -> None:
    """HTML'deki her `cid:` adresinin PNG parçası iletidedir. Sahipsiz resim yoktur, çünkü o ek gibi görünür."""
    resimler = {}
    for kap in (p for p in ileti.walk() if p.get_content_type() == "multipart/related"):
        for parca in kap.iter_parts():
            if parca.get_content_maintype() == "image":
                test.assertEqual(parca.get_content_disposition(), "inline")
                resimler[parca["Content-ID"].strip("<>")] = parca.get_content()
    test.assertEqual(set(re.findall(r'src="cid:([^"]+)"', html)), set(resimler))
    test.assertEqual(sum(p.get_content_maintype() == "image" for p in ileti.walk()), len(resimler))
    for veri in resimler.values():
        test.assertTrue(veri.startswith(b"\x89PNG\r\n\x1a\n"))
        test.assertLess(len(veri), 40_000)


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

    def test_logo_beyaz_zeminde_durur(self):
        """Logonun yazısı koyudur. Koyu modda okunması için beyaz zemin ve boşluk resmin içindedir."""
        for proje, olcu in (("segika", (144, 56)), ("istoc", (116, 56)), ("thoptan", (162, 56))):
            with self.subTest(proje=proje):
                html = eposta_sablonu.logo_html({"proje": proje, "kisa": True})
                resim = Image.open(io.BytesIO(base64.b64decode(re.search(r"base64,([^\"]+)", html)[1]))).convert("RGBA")
                en, boy = resim.size
                self.assertEqual((en // 2, boy // 2), olcu)
                self.assertIn(f'width="{olcu[0]}" height="{olcu[1]}"', html)
                self.assertEqual(resim.getpixel((0, 0))[3], 0)
                for kutu in ((16, 0, en - 16, 24), (16, boy - 24, en - 16, boy), (0, 16, 30, boy - 16)):
                    self.assertEqual(resim.crop(kutu).getcolors(), [((kutu[2] - kutu[0]) * (kutu[3] - kutu[1]), (255,) * 4)])

    def test_iletideki_resim_ek_parca_olur(self):
        logo = eposta_sablonu.logo_html({"proje": "segika", "kisa": True})
        ham = email.message.EmailMessage(policy=policy.SMTP)
        ham["Subject"] = "Şğü"
        ham.set_content("Merhaba ![Segika](data:image/png;base64,AAAA) çğı")
        # Aynı resim iki yerde geçerse bir kez eklenir. Çözülemeyen resim e-postayı durdurmaz.
        ham.add_alternative(f'<p>çğı</p>{logo}{logo}<img src="data:image/png;base64,A">', subtype="html")
        ham.add_attachment(b'<img src="data:image/png;base64,AAAA">', "text", "html", filename="ek.html")
        self.assertTrue(eposta_resmi.resimleri_ekle(ham, eposta_kabugu.icerik_yaz))
        ileti = email.message_from_string(ham.as_string(), policy=policy.default)
        html = ileti.get_body(("html",)).get_content()
        self.assertIn("<p>çğı</p>", html)
        self.assertEqual(html.count('src="cid:'), 2)
        ek_resimleri_denetle(self, ileti, html)
        self.assertEqual(ileti.get_body(("plain",)).get_content().strip(), "Merhaba Segika çğı")
        ekler = [p for p in ileti.walk() if p.get_content_disposition() == "attachment"]
        self.assertIn(b"data:image/png", ekler[0].get_payload(decode=True))
        self.assertFalse(eposta_resmi.resimleri_ekle(ileti, eposta_kabugu.icerik_yaz))

    def test_web_sayfasinda_logo_svg_cizimidir(self):
        """Tarayıcı SVG'yi gösterir. SVG her ekranda keskindir."""
        html = eposta_sablonu.logo_html({"proje": "segika", "kisa": True}, sayfa=True)
        self.assertIn("<svg", html)
        self.assertNotIn("<img", html)
