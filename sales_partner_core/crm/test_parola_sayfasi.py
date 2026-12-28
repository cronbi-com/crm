"""Parola belirleme sayfası projenin sayfasıdır. Frappe'nin sayfası ve adı görünmez."""

import re
from unittest import skipIf

import frappe
from frappe.tests.utils import FrappeTestCase
from frappe.utils import set_request
from frappe.website.serve import get_response

from sales_partner_core.crm.test_sistem_epostalari import kopya_mi, projeyi_hazirla


@skipIf(kopya_mi(), "Sayfa yalnız bu uygulamanın kendi kökünde çalışır.")
class TestParolaSayfasi(FrappeTestCase):
    def setUp(self):
        super().setUp()
        projeyi_hazirla(self)
        self.addCleanup(frappe.set_user, "Administrator")
        frappe.set_user("Guest")

    def sayfa(self, **sorgu) -> tuple[str, dict]:
        set_request(method="GET", path="/update-password")
        frappe.local.form_dict = frappe._dict(sorgu)
        if hasattr(frappe.local, "response_headers"):
            frappe.local.response_headers = frappe.local.response_headers.__class__()
        yanit = get_response()
        self.assertEqual(yanit.status_code, 200)
        return yanit.get_data(as_text=True), dict(getattr(frappe.local, "response_headers", {}))

    def test_projenin_logosu_ve_turkce_metin_vardir(self):
        html, _ = self.sayfa()
        self.assertEqual(html.count('data-bolum="logo"'), 1)
        self.assertIn('<html lang="tr">', html)
        self.assertIn("Parolanızı belirleyin", html)
        gorunen = re.sub(r"<(script|style).*?</\1>|<[^>]+>", " ", html, flags=re.S)
        self.assertNotRegex(gorunen, re.compile("frappe|erpnext|set password|sent via", re.I))
        # Sayfa dışarıdan hiçbir dosya yüklemez. Anahtar bu yüzden üçüncü tarafa gitmez.
        self.assertNotRegex(html, r"<(?:script|img|iframe)[^>]+src=|<link(?! rel=\"icon\" href=\"data:)")

    def test_adresteki_proje_kodu_yalniz_kayitli_projenin_logosunu_secer(self):
        for kod in ("yok-boyle-proje", "<script>", "../x"):
            html, _ = self.sayfa(proje=kod)
            self.assertIn("| Segika</title>", html)
            self.assertNotIn(kod, html)

    def test_adres_disari_sizmaz(self):
        html, basliklar = self.sayfa(key="gizli-anahtar")
        self.assertIn('<meta name="referrer" content="no-referrer">', html)
        if not hasattr(frappe.local, "response_headers"):
            # Frappe 15: kural sayfanın içindedir ve betiklerden önce gelir.
            self.assertLess(html.index('http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'nonce-'), html.index("<script"))
            return
        self.assertEqual((basliklar["Cache-Control"], basliklar["Referrer-Policy"], basliklar["X-Robots-Tag"]), ("no-store", "no-referrer", "noindex"))
        for kural in ("default-src 'none'", "connect-src 'self'", "frame-ancestors 'none'", "script-src 'nonce-"):
            self.assertIn(kural, basliklar["Content-Security-Policy"])

    def test_anahtar_sayfaya_yazilmaz(self):
        self.assertNotIn("gizli-anahtar", self.sayfa(key="gizli-anahtar")[0])

    def test_basari_ekrani_crm_girisine_goturur(self):
        html, _ = self.sayfa(durum="tamam")
        self.assertRegex(html, r'<a class="dugme" id="devam" href="https?://[^"]+/giris">')
        self.assertNotIn("/desk", html)

    def test_oteki_oturumlar_kapanir(self):
        # Frappe'nin kendi sayfası da böyle yapar. Parola çalınmışsa açık oturum da kapanmalıdır.
        html, _ = self.sayfa()
        self.assertEqual(html.count("logout_all_sessions: 1"), 1)
        self.assertEqual(html.count("gonder('update_password'"), 1)

    def test_eski_baglanti_parola_yazmadan_yenilenir(self):
        belirle = re.search(r'<section id="belirle".*?</section>', self.sayfa()[0], re.S)[0]
        self.assertLess(belirle.index("yeni bağlantı isteyin"), belirle.index('id="parola-formu"'))

    def test_gonderildi_ekraninda_cikis_yolu_vardir(self):
        gonderildi = re.search(r'<section id="gonderildi".*?</section>', self.sayfa()[0], re.S)[0]
        for parca in ("Spam", "Yeniden gönderin", "Adresi düzeltin", "Giriş sayfasına dönün"):
            self.assertIn(parca, gonderildi)

    def test_her_bolumde_giris_yolu_vardir(self):
        html = self.sayfa()[0]
        for ad in ("belirle", "yenile", "gonderildi"):
            bolum = re.search(rf'<section id="{ad}".*?</section>', html, re.S)[0]
            self.assertRegex(bolum, r'<a class="yazi-bag" href="https?://[^"]+/giris">Giriş sayfasına dönün</a>', ad)
        self.assertIn("Parolanızı daha önce belirlediyseniz giriş yapın.", html)

    def test_yalniz_zayif_parola_kolay_tahmin_edilir_der(self):
        self.assertIn("Password requirements not met", self.sayfa()[0])
        from frappe.core.doctype.user import user

        with open(user.__file__, encoding="utf-8") as dosya:
            self.assertIn('title=_("Password requirements not met")', dosya.read())

    def test_proje_kodu_adreste_kalir(self):
        self.assertNotRegex(self.sayfa()[0], r"replaceState\(null, '', location\.pathname\)|location\.pathname \+ '\?durum")

    def test_acik_sayfada_yeni_baglanti_okunur(self):
        self.assertIn("addEventListener('hashchange'", self.sayfa()[0])
