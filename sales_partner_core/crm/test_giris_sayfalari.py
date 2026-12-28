"""Giriş akışında görünen Frappe sayfaları projenin sayfasıdır.

Sayfalar gerçek yoldan çizilir: `frappe.website.serve.get_response`. Test görünen yazıda ve logo yolunda
Frappe, ERPNext ya da İngilizce metin bulursa düşer.

Çalıştırma: `bench --site <site> run-tests --module sales_partner_core.crm.test_giris_sayfalari`
"""

import json
import re
from pathlib import Path
from unittest import skipIf
from unittest.mock import patch

import frappe
from bs4 import BeautifulSoup, Comment
from frappe.tests.utils import FrappeTestCase
from frappe.utils import set_request
from frappe.website.serve import get_response

from sales_partner_core.crm.test_sistem_epostalari import kopya_mi, projeyi_hazirla

YASAK = re.compile(r"frappe|erpnext|helpdesk|great doers|mogem", re.I)
INGILIZCE = re.compile(
    r"\b(login|log in|sign|signup|password|email|forgot|welcome|please|continue|home|page|not|found|permitted|logged|out|"
    r"you|your|have|has|been|the|to|with|send|link|back|status|error|server|expired|access|allow|deny|wants|verify|"
    r"verification|code|scan|open|session|invalid|request|updating|message|account|create|name|full)\b",
    re.I,
)
# Betik dosyasının yolu Frappe'nindir ve ekranda görünmez. Öteki dosya yolları (logo, simge, stil) yasaktır.
YABANCI_DOSYA = re.compile(r"/assets/(?!frappe/dist/js/)|frappe\.io|frappeframework|erpnext-logo|favicon", re.I)


def gorunen(html: str) -> str:
    """Kişinin gördüğü ve ekran okuyucunun okuduğu yazı."""
    belge = BeautifulSoup(html, "html.parser")
    for oge in belge.find_all(["script", "style"]):
        oge.decompose()
    for yorum in belge.find_all(string=lambda s: isinstance(s, Comment)):
        yorum.extract()
    ozellikler = [str(o[a]) for o in belge.find_all(True) for a in ("alt", "title", "placeholder", "aria-label") if o.get(a)]
    return " ".join([belge.get_text(" "), *ozellikler])


@skipIf(kopya_mi(), "Sayfalar yalnız bu uygulamanın kendi kökünde çalışır.")
class GirisSayfasi(FrappeTestCase):
    def setUp(self):
        super().setUp()
        projeyi_hazirla(self)
        self.addCleanup(frappe.set_user, "Administrator")
        frappe.set_user("Guest")
        self.temizle()
        self.addCleanup(self.temizle)

    def temizle(self):
        for ad in ("message", "message_title", "message_success", "no_cache"):
            if hasattr(frappe.local, ad):
                delattr(frappe.local, ad)
        frappe.local.response = frappe._dict(docs=[])

    def ayar(self, tablo: str, **degerler):
        for alan, deger in degerler.items():
            eski = frappe.db.get_single_value(tablo, alan, cache=False)
            self.addCleanup(frappe.db.set_single_value, tablo, alan, eski)
            frappe.db.set_single_value(tablo, alan, deger)
        frappe.clear_document_cache(tablo, tablo)
        frappe.client_cache.delete_value("website_settings") if hasattr(frappe, "client_cache") else None

    def sayfa(self, yol: str = "/login", kod: int = 200, **sorgu) -> str:
        set_request(method="GET", path=yol, query_string=sorgu)
        frappe.local.form_dict = frappe._dict(sorgu)
        yanit = get_response()
        self.assertEqual(yanit.status_code, kod)
        return yanit.get_data(as_text=True)

    def ileti_sayfasi(self, *a, **k) -> str:
        frappe.respond_as_web_page(*a, **k)
        set_request(method="GET", path="/message")
        frappe.local.form_dict = frappe._dict()
        html = get_response("message", http_status_code=k.get("http_status_code")).get_data(as_text=True)
        self.temizle()
        return html

    def denetle(self, html: str, haric: str = "") -> str:
        yazi = gorunen(html)
        self.assertNotRegex(yazi, YASAK)
        self.assertNotRegex(yazi.replace(haric, "") if haric else yazi, INGILIZCE)
        self.assertNotRegex(html, YABANCI_DOSYA)
        self.assertNotRegex(html, r'(?i)content="frappe"|Built on Frappe')
        self.assertIn('<html lang="tr">', html)
        self.assertEqual(html.count('data-bolum="logo"'), 1)
        self.assertRegex(html, r'<link rel="icon" href="data:image/svg\+xml')
        self.assertRegex(BeautifulSoup(html, "html.parser").title.get_text(), r"\| Segika$")
        return yazi


class TestGiris(GirisSayfasi):
    def test_giris_sayfasi(self):
        yazi = self.denetle(self.sayfa())
        for beklenen in ("Giriş yapın", "E-posta adresiniz", "Parolanız", "Parolanızı mı unuttunuz?", "0212"):
            self.assertIn(beklenen, yazi)

    def test_kok_adres_de_ayni_sayfayi_acar(self):
        with patch("frappe.website.utils.get_home_page", return_value="login"), patch("frappe.website.path_resolver.get_home_page", return_value="login", create=True):
            self.denetle(self.sayfa("/"))

    def test_sunucu_ayarlari_gecerlidir(self):
        self.ayar("Website Settings", disable_signup=1)
        self.ayar("System Settings", login_with_email_link=0, disable_user_pass_login=0)
        kapali = self.sayfa()
        self.assertNotIn('id="signup_email"', kapali)
        self.assertNotIn('href="#signup"', kapali)
        self.assertNotIn('href="#login-with-email-link"', kapali)
        self.ayar("Website Settings", disable_signup=0)
        self.ayar("System Settings", login_with_email_link=1, allow_login_using_mobile_number=1, allow_login_using_user_name=1)
        acik = self.sayfa()
        yazi = self.denetle(acik)
        self.assertIn('id="signup_email"', acik)
        self.assertIn('href="#login-with-email-link"', acik)
        self.assertIn("E-posta adresiniz, telefon numaranız ya da kullanıcı adınız", yazi)
        self.ayar("System Settings", disable_user_pass_login=1)
        parolasiz = self.sayfa()
        self.denetle(parolasiz)
        self.assertNotIn('id="login_password"', parolasiz)
        self.assertIn('id="login_with_email_link_email"', parolasiz)

    def test_sosyal_giris_dugmesi(self):
        from frappe.www import login as frappe_girisi

        asil = frappe_girisi.get_context

        def sahte(context):
            asil(context)
            context.update(social_login=True, provider_logins=[{"name": "ornek", "provider_name": "Örnek Şirket", "auth_url": "https://giris.ornek.test/yetki?a=1&b=2", "icon": None}])
            return context

        with patch.object(frappe_girisi, "get_context", sahte):
            html = self.sayfa()
        self.assertIn("Örnek Şirket ile giriş yapın", self.denetle(html))
        self.assertIn('href="https://giris.ornek.test/yetki?a=1&amp;b=2"', html)

    def test_oturum_aciksa_donus_adresine_gider(self):
        frappe.set_user("Administrator")
        set_request(method="GET", path="/login", query_string={"redirect-to": "/api/method/ping"})
        frappe.local.form_dict = frappe._dict()
        yanit = get_response()
        self.assertIn(yanit.status_code, (301, 302))
        self.assertTrue(yanit.headers["Location"].endswith("/api/method/ping"))

    def test_giris_betigindeki_her_metin_cevrilidir(self):
        # Betik Frappe'nindir. Yeni sürüm yeni bir cümle eklerse test düşer ve cümle listeye eklenir.
        from sales_partner_core.crm.sayfa_kabugu import GIRIS_METINLERI

        yol = frappe.get_app_path("frappe", "templates", "includes", "login", "login.js")
        with open(yol, encoding="utf-8") as dosya:
            cumleler = {c for _, c in re.findall(r"""\b_\((["'])(.+?)\1\)""", dosya.read())}
        self.assertGreater(len(cumleler), 10)
        self.assertEqual(cumleler - set(GIRIS_METINLERI), set())
        for cumle in GIRIS_METINLERI.values():
            self.assertNotRegex(cumle, INGILIZCE)
        # `data-text` görünmez, betiğin iç bilgisidir.
        html = re.sub(r'data-text="[^"]*"', "", self.sayfa())
        for cumle in cumleler:
            self.assertNotIn(json.dumps(cumle), html)

    def test_giristen_sonraki_gecis_ekrani_projenin_logosudur(self):
        html = self.sayfa()
        gecis = re.search(r'class="centered splash">(.*?)</div>', html, re.S)
        self.assertIn("data:image/svg+xml", gecis[1])


class TestOrtakSayfalar(GirisSayfasi):
    def test_parola_sayfasi(self):
        self.denetle(self.sayfa("/update-password"))

    def test_bulunamayan_sayfa(self):
        yazi = self.denetle(self.sayfa("/boyle-bir-sayfa-yok", 404))
        self.assertIn("Sayfa bulunamadı", yazi)

    def test_ileti_sayfalari(self):
        iletiler = [
            (("Logged Out", "You have been successfully logged out"), {"indicator_color": "green"}),
            (("Not Permitted", "The link you trying to login is invalid or expired."), {"http_status_code": 403}),
            (("Invalid Request", "Invalid Login Token"), {"http_status_code": 417}),
            (("Invalid Request", "Your login attempt is invalid or has expired. Please try again."), {"http_status_code": 417}),
            (("Login Failed", "Login was cancelled or could not be completed. Please try again."), {"primary_action": "/login", "primary_label": "Login"}),
            (("Not Allowed", "User ayse@ornek.test is disabled"), {}),
            (("Updating", "The system is being updated. Please refresh again after a few moments."), {"http_status_code": 503, "primary_action": None}),
        ]
        for girdi, secenek in iletiler:
            for dil in ("tr", "en"):
                with self.subTest(girdi=girdi[0], dil=dil):
                    baslik, ileti = (frappe._(g, lang=dil) for g in girdi)
                    self.denetle(self.ileti_sayfasi(baslik, ileti, **secenek))

    def test_iletideki_urun_adi_gorunmez(self):
        self.denetle(self.ileti_sayfasi("Frappe Framework", "Open ERPNext to continue"))

    def test_izin_yok_sayfasi(self):
        from frappe.website.page_renderers.not_permitted_page import NotPermittedPage

        set_request(method="GET", path="/gizli")
        frappe.local.form_dict = frappe._dict()
        html = NotPermittedPage("gizli", exception="").render().get_data(as_text=True)
        self.assertIn("/login?redirect-to=%2Fgizli", html)
        self.denetle(html)

    def test_hata_sayfasi(self):
        from frappe.website.page_renderers.error_page import ErrorPage

        for kod, baslik, ileti in (
            (500, "Server Error", "Uncaught Exception"),
            (401, "Session Expired", "Your session has expired, please login again to continue."),
            (403, "Not Permitted", "You do not have enough permissions to complete the action"),
            (404, "Not Found", "The resource you are looking for is not available"),
        ):
            with self.subTest(kod=kod):
                set_request(method="GET", path="/hata")
                frappe.local.form_dict = frappe._dict()
                with patch("frappe.utils.response.is_traceback_allowed", return_value=False):
                    hata = frappe.ValidationError()
                    hata.http_status_code, hata.title, hata.message = kod, baslik, ileti
                    sayfa = ErrorPage(http_status_code=kod, exception=hata)
                    yanit = sayfa.render()
                self.assertEqual(yanit.status_code, kod)
                self.denetle(yanit.get_data(as_text=True))

    def test_hata_dokumunu_yalniz_sistem_yoneticisi_gorur(self):
        from frappe.website.page_renderers.error_page import ErrorPage

        def hata_sayfasi() -> str:
            set_request(method="GET", path="/hata")
            frappe.local.form_dict = frappe._dict()
            hata = RuntimeError("gizli-ayrinti <b>x</b>")
            hata.command = "gizli-komut <b>x</b>"
            try:
                raise hata
            except RuntimeError as e:
                return ErrorPage(exception=e, http_status_code=500).render().get_data(as_text=True)

        if not frappe.db.exists("User", "ekip@ornek.test"):
            frappe.get_doc(
                {"doctype": "User", "email": "ekip@ornek.test", "first_name": "Ekip", "send_welcome_email": 0, "roles": [{"role": "Sales User"}]}
            ).insert(ignore_permissions=True)
        with patch("frappe.www.error.is_traceback_allowed", return_value=True):
            for kisi in ("Guest", "ekip@ornek.test"):
                with self.subTest(kisi=kisi):
                    frappe.set_user(kisi)
                    html = hata_sayfasi()
                    self.assertNotIn("gizli-", html)
                    self.assertNotIn("Traceback", html)
                    self.denetle(html)
            frappe.set_user("Administrator")
            html = hata_sayfasi()
        self.assertIn("Traceback", html)
        self.assertNotIn("<b>x</b>", html)

    def uye_ac(self) -> str:
        if not frappe.db.exists("User", "uye@ornek.test"):
            frappe.get_doc({"doctype": "User", "email": "uye@ornek.test", "first_name": "Üye", "send_welcome_email": 0, "user_type": "Website User"}).insert(ignore_permissions=True)
        return "uye@ornek.test"

    def test_uye_crm_girisine_gonderilmez(self):
        frappe.set_user(self.uye_ac())
        html = self.sayfa("/me")
        self.assertIn("uye@ornek.test", self.denetle(html))
        set_request(method="GET", path="/portal")
        self.assertEqual(get_response().headers["Location"], "/me")
        for html in (self.sayfa("/yok-boyle-sayfa", kod=404), self.ileti_sayfasi("Bilgi", "Merhaba", primary_action="/")):
            self.assertNotIn("/giris", html)
            self.assertRegex(html, r'href="/me"[^>]*>Hesabınıza dönün')
        parola = self.sayfa("/update-password", durum="tamam")
        self.assertNotIn("/giris", parola)

    def test_frappenin_hesap_sayfalari_projenin_ekranina_gider(self):
        from sales_partner_core.crm.sayfa_kabugu import sp_sayfa_bilgisi

        for kisi in ("Guest", "Administrator"):
            frappe.set_user(kisi)
            ekran = sp_sayfa_bilgisi()["giris"].removesuffix("/giris")
            for yol in ("/me", "/profile", "/portal", *(["/third_party_apps"] if kisi == "Guest" else [])):
                with self.subTest(kisi=kisi, yol=yol):
                    set_request(method="GET", path=yol)
                    frappe.local.form_dict = frappe._dict()
                    yanit = get_response()
                    self.assertIn(yanit.status_code, (301, 302))
                    self.assertEqual(yanit.headers["Location"], f"{ekran}/profil")

    def test_abonelikten_cikma_sonucu(self):
        from frappe.email.queue import return_unsubscribed_page

        for dil in ("tr", "en"):
            frappe.local.lang = dil
            return_unsubscribed_page("ayse@ornek.test", "User", "KAYIT-7")
            set_request(method="GET", path="/message")
            frappe.local.form_dict = frappe._dict()
            yazi = self.denetle(get_response("message").get_data(as_text=True))
            self.temizle()
            self.assertIn("artık e-posta göndermeyeceğiz", yazi)

    def test_odak_her_sayfada_cevrelemeden_gorunur(self):
        for yol in ("/login", "/update-password", "/logout"):
            html = self.sayfa(yol)
            stil = "".join(re.findall(r"<style>(.*?)</style>", html, re.S))
            self.assertIn("data-klavye", html.split("</head>")[0], yol)
            # Odağı gizleyen kural, yalnız göstergesi olan genel kuralla birlikte durabilir.
            self.assertRegex(stil, r"html:not\(\[data-klavye=kapali\]\) :focus-visible\{")
            for secici, govde in re.findall(r"([^{}]*:focus[^{}]*)\{([^}]*)\}", stil.split("@media (forced-colors")[0]):
                self.assertNotRegex(govde, r"outline:(?!0)|box-shadow:0 0 0", secici)

    def test_baglanti_gonderildi_metni_iki_akista_aynidir(self):
        self.ayar("System Settings", login_with_email_link=1)
        kutular = re.findall(r'login-success-banner[^>]*>(.*?)</(?:div|p)>', self.sayfa(), re.S)
        metinler = {" ".join(re.sub(r"<[^>]+>", " ", k).split()) for k in kutular if "Spam" in k}
        self.assertEqual(len([k for k in kutular if "Spam" in k]), 2)
        self.assertEqual(len(metinler), 1)

    def test_yetki_onayinda_istemcinin_adi_urun_adi_olabilir(self):
        govde = frappe.render_template(
            "templates/includes/oauth_confirmation.html",
            {"client_id": "Frappe Helpdesk", "success_url": "/onay", "failure_url": "/ret", "details": ["all"], "csrf_token": "abc"},
        )
        html = self.ileti_sayfasi(frappe._("Confirm Access"), govde, primary_action=None)
        for parca in ("Frappe Helpdesk", 'name="csrf_token"', 'action="/onay"', "İzin verin"):
            self.assertIn(parca, html)

    def test_iletideki_adres_ve_kisi_yazisi_kalir(self):
        self.assertIn("helpdesk@firma.com", gorunen(self.ileti_sayfasi("Bilgi", "Sorularınız için helpdesk@firma.com adresine yazın.")))
        self.assertIn("ERPNext geçişi", gorunen(self.ileti_sayfasi("Randevu", "ERPNext geçişi için randevunuz alındı.")))
        yazi = self.denetle(self.ileti_sayfasi("Frappe", "<p>Please login to Frappe</p>"))
        self.assertIn("Bu işlem şu an yapılamıyor", yazi)

    def test_yetki_onayi(self):
        govde = frappe.render_template(
            "templates/includes/oauth_confirmation.html",
            {"client_id": "Örnek Uygulama", "success_url": "/onay?a=1&b=2", "failure_url": 'https://ornek.test/?error=access_denied"><script>x', "details": ["all", "Full Name", "Email", "User Image", "Roles"], "csrf_token": "abc"},
        )
        html = self.ileti_sayfasi(frappe._("Confirm Access"), govde, primary_action=None)
        yazi = self.denetle(html)
        for beklenen in ("Örnek Uygulama", "İzin verin", "İzin vermeyin"):
            self.assertIn(beklenen, yazi)
        self.assertIn('name="csrf_token"', html)
        self.assertIn('action="/onay?a=1&amp;b=2"', html)
        self.assertNotIn("<script>x", html)

    def test_kare_kod_sayfasi(self):
        with patch("frappe.www.qrcode.get_user_svg_from_cache", return_value=(frappe._dict(first_name="Ayşe"), "PHN2Zy8+")):
            yazi = self.denetle(self.sayfa("/qrcode", k="abc"), haric="Google Authenticator")
        self.assertIn("Merhaba Ayşe", yazi)

    def test_cikis_sayfasi(self):
        self.denetle(self.sayfa("/logout"))

    def test_yonetici_masaustu_degismez(self):
        import os

        kok = frappe.get_app_path("sales_partner_core")
        for yol in ("www/desk.html", "www/app.html", "templates/includes/splash_screen.html", "templates/base.html", "templates/web.html"):
            self.assertFalse(os.path.exists(os.path.join(kok, yol)), yol)

    def test_frappenin_her_sayfasi_ezilir_ya_da_gerekcesi_yazar(self):
        """Frappe'nin `www` klasörü taranır. Yeni sürüm yeni bir sayfa eklerse bu test düşer.

        Sayfayı okuyun. Müşteri görebiliyorsa `www/` klasörüne kendi sayfamızı ekleyin. Göremiyorsa nedenini listeye yazın.
        """
        from sales_partner_core.crm.sayfa_kabugu import EZILMEYEN_SAYFALAR

        def sayfalar(uygulama: str) -> set[str]:
            kok = Path(frappe.get_app_path(uygulama, "www"))
            return {str(d.relative_to(kok).with_suffix("")).removesuffix("/index") for d in kok.rglob("*") if d.suffix in (".html", ".md") and "_test" not in d.parts}

        frappenin, bizim = sayfalar("frappe"), sayfalar("sales_partner_core")
        self.assertGreater(len(frappenin), 15)
        self.assertEqual(sorted(frappenin - bizim - set(EZILMEYEN_SAYFALAR)), [])
        self.assertEqual(sorted(bizim & set(EZILMEYEN_SAYFALAR)), [])
        for ad, neden in EZILMEYEN_SAYFALAR.items():
            self.assertTrue(neden.endswith("."), ad)

    def test_ezilmeyen_sayfa_musteriye_urun_adi_gostermez(self):
        from sales_partner_core.crm.sayfa_kabugu import EZILMEYEN_SAYFALAR

        # Bazı Frappe sayfaları açılırken işlemi kaydeder. Deneme kayıtları veritabanında kalmasın diye kayıt kapatılır.
        yama = patch.object(frappe.db, "commit")
        yama.start()
        self.addCleanup(yama.stop)
        self.addCleanup(setattr, frappe.session, "data", frappe.session.data)
        for kisi in ("Guest", self.uye_ac()):
            # Yalnız Frappe 15'te olan sayfalar burada denenmez. Canlı sürüm Frappe 16'dır.
            for ad in (*(a for a, neden in EZILMEYEN_SAYFALAR.items() if not neden.startswith("Frappe 15")), "studio", "studio/deneme", "about", "complete_signup", "modified_doc_alert"):
                with self.subTest(kisi=kisi, ad=ad):
                    frappe.set_user(kisi)
                    # Gerçek istekte kullanıcının türü oturum kaydında yazar.
                    frappe.session.data = frappe._dict(user_type="Website User")
                    self.temizle()
                    frappe.local.flags.redirect_location = None
                    set_request(method="GET", path=f"/{ad}")
                    frappe.local.form_dict = frappe._dict()
                    yanit = get_response()
                    if yanit.status_code == 200:
                        self.assertNotRegex(gorunen(yanit.get_data(as_text=True)), YASAK)

    def test_yonetici_studyoyu_acar(self):
        if not Path(frappe.get_app_path("frappe", "www", "studio.html")).exists():
            self.skipTest("Bu sürümde o sayfa yok.")
        frappe.set_user("Administrator")
        with patch.object(frappe.db, "commit"):
            self.assertIn('id="studio"', self.sayfa("/studio"))

    def onay_sayfasi(self, **ek) -> str:
        baglam = {"title": "TKL-7", "doctype": "Quotation", "docname": "TKL-7 <i>x</i>", "action": "Approve", "alert_doc_change": False, "is_guest": True, "action_link": "https://site.ornek.test/api/method/onay?a=1&_signature=b", "pdf_link": "/api/method/pdf?name=TKL-7&a=1", **ek}
        frappe.respond_as_web_page(title=None, html=None, template="confirm_workflow_action", context=baglam)
        set_request(method="GET", path="/confirm_workflow_action")
        html = get_response("confirm_workflow_action").get_data(as_text=True)
        self.temizle()
        return html

    def test_is_akisi_onayi(self):
        html = self.onay_sayfasi()
        yazi = self.denetle(html)
        self.assertIn("TKL-7 <i>x</i>", yazi)
        self.assertNotIn("<i>x", html)
        self.assertIn("Yapılacak işlem: Onaylayın", " ".join(yazi.split()))
        self.assertNotIn("Approve", yazi)
        self.assertIn("Müdüre gönderin", self.denetle(self.onay_sayfasi(action="Müdüre gönderin")))
        self.assertIn('href="/login?redirect-to=https%3A//site.ornek.test/api/method/onay%3Fa%3D1%26_signature%3Db"', html)
        self.assertIn('href="/api/method/pdf?name=TKL-7&amp;a=1"', html)
        self.assertNotIn("sonra değişti", yazi)
        html = self.onay_sayfasi(is_guest=False, alert_doc_change=True)
        self.assertIn('href="https://site.ornek.test/api/method/onay?a=1&amp;_signature=b"', html)
        self.assertNotIn("/login?", html)
        self.assertIn("sonra değişti", self.denetle(html))

    def test_is_akisi_ve_veri_silme_sonuclari(self):
        for baslik, ileti in (
            ("Link Expired", frappe._("Document {0} has been set to state {1} by {2}", lang="en").format("<strong>TKL-7</strong>", "<strong>Onaylandı</strong>", "<strong>Ayşe</strong>")),
            ("Success", "Teklif: <strong>TKL-7</strong> is set to state <strong>Onaylandı</strong>"),
            ("Invalid Link", "This link is invalid or expired. Please make sure you have pasted correctly."),
            ("Confirmed", "The process for deletion of https://site.ornek.test data associated with ayse@ornek.test has been initiated."),
            ("Link Expired", "This link has already been activated for verification."),
        ):
            with self.subTest(ileti=ileti):
                self.denetle(self.ileti_sayfasi(baslik, ileti))

    def test_davetin_hata_sayfasi_ne_yapilacagini_soyler(self):
        for cumle, beklenen in (("Invalid or expired key", "yeni davet isteyin"), ("Invitation is expired", "Davetin süresi doldu"), ("Invitation is cancelled", "iptal edildi"), ("Invitation already accepted", "daha önce kabul ettiniz")):
            for dil in ("tr", "en"):
                with self.subTest(cumle=cumle, dil=dil):
                    frappe.clear_messages()
                    hata = None
                    try:
                        frappe.throw(title=frappe._("Error", lang=dil), msg=frappe._(cumle, lang=dil))
                    except frappe.ValidationError as e:
                        hata = e
                    if hasattr(frappe.local, "response_headers"):
                        from frappe.website.page_renderers.error_page import ErrorPage

                        set_request(method="GET", path="/hata")
                        frappe.local.form_dict = frappe._dict()
                        html = ErrorPage(http_status_code=hata.http_status_code, title="Server Error", message="Uncaught Exception").render().get_data(as_text=True)
                    else:
                        html = self.ileti_sayfasi("Server Error", "", http_status_code=417)
                    frappe.clear_messages()
                    yazi = self.denetle(html)
                    self.assertIn(beklenen, yazi)
                    self.assertNotIn("Sunucuda bir hata oldu", yazi)

    def test_ileti_sayfasi_adresini_disari_soylemez(self):
        self.assertIn('<meta name="referrer" content="no-referrer">', self.ileti_sayfasi("Bilgi", "Merhaba"))

    def test_taninmayan_hata_iletisi_ekrana_gelmez(self):
        frappe.clear_messages()
        frappe.msgprint("gizli-ayrinti: tablo adı")
        frappe.local.form_dict = frappe._dict()
        self.assertNotIn("gizli-ayrinti", self.ileti_sayfasi("Server Error", "", http_status_code=417))
        frappe.clear_messages()

    def test_bagli_uygulamanin_izni_kaldirilir(self):
        from frappe.www.third_party_apps import delete_client

        kisi = self.uye_ac()
        frappe.set_user("Administrator")
        istemci = frappe.get_doc(
            {"doctype": "OAuth Client", "app_name": "Örnek <b>Uygulama</b>", "scopes": "all", "redirect_uris": "https://a.ornek.test", "default_redirect_uri": "https://a.ornek.test", "grant_type": "Authorization Code", "response_type": "Code"}
        ).insert(ignore_permissions=True)
        for kullanici in (kisi, "Administrator"):
            frappe.get_doc(
                {"doctype": "OAuth Bearer Token", "client": istemci.name, "user": kullanici, "scopes": "all", "access_token": frappe.generate_hash(length=20), "refresh_token": frappe.generate_hash(length=20), "expires_in": 60, "status": "Active"}
            ).insert(ignore_permissions=True)
        ad = frappe.db.get_value("OAuth Client", istemci.name, "app_name")
        for kullanici in (kisi, "Administrator"):
            frappe.set_user(kullanici)
            html = self.sayfa("/third_party_apps")
            yazi = self.denetle(html)
            self.assertIn("Uygulama", yazi)
            self.assertIn(f'href="/third_party_apps?app={istemci.name}"', html)
            self.assertNotIn("<b>Uygulama", html)
            onay = self.sayfa("/third_party_apps", app=istemci.name)
            self.denetle(onay)
            self.assertIn(f'data-istemci="{istemci.client_id}"', onay)
            self.assertIn("X-Frappe-CSRF-Token", onay)
            self.assertNotIn(istemci.client_secret or "yok-sır", onay)
        self.assertTrue(ad)
        frappe.set_user(kisi)
        delete_client(istemci.client_id)
        self.assertIn("Bağlı uygulama yok", self.denetle(self.sayfa("/third_party_apps")))
        # Başkasının izni kalır. Başkasının uygulaması adresten açılamaz.
        self.assertTrue(frappe.db.exists("OAuth Bearer Token", {"user": "Administrator", "client": istemci.name}))
        self.assertNotIn("data-istemci=", self.sayfa("/third_party_apps", app=istemci.name))


class TestKisaYol(GirisSayfasi):
    def git(self, yol: str, sorgu: str = "", yontem: str = "GET"):
        set_request(method=yontem, path=yol, query_string=sorgu)
        frappe.local.form_dict = frappe._dict()
        return get_response()

    def test_yalniz_listedeki_islev_acilir(self):
        from sales_partner_core.crm.kisa_yol import KISA_YOLLAR

        self.assertLessEqual(len(KISA_YOLLAR), 6)
        for ad, islev in KISA_YOLLAR.items():
            for sorgu in ("", "key=a%20b%2Bc&x=%C5%9F&_signature=d", "redirect-to=https://kotu.ornek.test"):
                yanit = self.git(f"/baglanti/{ad}", sorgu)
                self.assertEqual(yanit.status_code, 302)
                self.assertEqual(yanit.headers["Location"], f"/api/method/{islev}" + (f"?{sorgu}" if sorgu else ""))
                self.assertEqual(yanit.headers["Cache-Control"], "no-store")
                self.assertEqual(yanit.headers["Referrer-Policy"], "no-referrer")
                self.assertEqual(yanit.get_data(), b"")
        for yol in ("/baglanti", "/baglanti/", "/baglanti/yok", "/baglanti/frappe.client.get", "/baglanti/giris/ek", "/baglanti//kotu.ornek.test", "/baglanti/https://kotu.ornek.test", "/baglanti/GIRIS"):
            self.assertEqual(self.git(yol).status_code, 404, yol)
        self.assertEqual(self.git("/baglanti/giris", yontem="POST").status_code, 404)

    def test_islevler_frappede_vardir(self):
        from sales_partner_core.crm.kisa_yol import KISA_YOLLAR

        for ad, islev in KISA_YOLLAR.items():
            if ad == "davet" and not hasattr(frappe.local, "response_headers"):
                continue  # Frappe 15'in bazı sürümlerinde davet yoktur.
            # Frappe eski adı `override_whitelisted_methods` kancasıyla yeni işleve bağlar.
            islev = (frappe.get_hooks("override_whitelisted_methods").get(islev) or [islev])[-1]
            islev = f"frappe.handler.{islev}" if "." not in islev else islev
            self.assertIn(frappe.get_attr(islev), frappe.whitelisted, ad)

    def test_anahtar_onbellege_ve_hata_kaydina_yazilmaz(self):
        once = frappe.db.count("Error Log")
        self.git("/baglanti/giris", "key=cokgizlianahtar")
        self.assertEqual(frappe.db.count("Error Log"), once)
        for tablo in ("website_404", "website_redirects"):
            self.assertNotIn("cokgizlianahtar", str(frappe.cache().hgetall(tablo)))
