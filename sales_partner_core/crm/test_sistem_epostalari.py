"""Siteden giden sistem e-postaları projenin markasını taşır ve Türkçedir.

Testler gerçek yolu kullanır: e-posta `frappe.sendmail` ile hazırlanır ve `Email Queue` kaydından okunur.
Şablon listesi kurulu uygulamalardan okunur. Frappe'ye eklenen yeni bir şablon bu testlere kendiliğinden girer.

Çalıştırma: `bench --site <site> run-tests --module sales_partner_core.crm.test_sistem_epostalari`
"""

import email
import inspect
import os
import re
import unittest
from email import policy
from unittest.mock import patch

import frappe
from bs4 import BeautifulSoup, Comment
from jinja2 import meta

from sales_partner_core.crm import adres, eposta_sablonu
from sales_partner_core.crm.test_eposta_resimleri import ek_resimleri_denetle, resimleri_denetle

EKRAN = "https://crm.ornek.test"
ALICI = "ayse.davet@ornek.test"
YASAK = re.compile(r"frappe|erpnext|sent via|powered by|great doers|mogem", re.I)
# Türkçe metinde geçmeyen İngilizce sözcükler.
INGILIZCE = re.compile(
    r"\b(hi|hello|dear|welcome|click|your?|please|password|login|the|this|has|have|been|thanks|regards|reset|open|"
    r"document|unsubscribe|verify|account|message|view|new|from|to|will|not|you're|complete|registration|by|on|and|with|"
    r"ticket|reply|changed|row|field|table|update|download|request|expires?|days?|good|morning|more)\b",
    re.I,
)
# Bunlar e-posta değildir: başka şablonun içine giren parçalar ve kaplar.
PARCALAR = {"standard", "auth_email", "email_footer", "email_header", "macros", "print_link", "newsletter"}
# Depo ve üretim e-postaları. CRM kullanıcısına gitmezler. Çevirileri ERPNext'indir. Marka onlarda da aranır.
YALNIZ_MARKA = {"reorder_item", "daily_project_summary"}
# ERPNext bu e-postaya çalışanın fotoğrafını ek olarak koyar. Resim dışarıdan yüklenmez.
RESIM_EKLEYEN = "daily_project_summary"
# İçinde sisteme özgü bir cümle olmayan şablonlar. Kişinin yazısından ayrılamazlar, bu yüzden gönderen adı hesabın adı kalır.
AYRILAMAYAN = {*YALNIZ_MARKA, "appointment_confirmed", "confirm_appointment", "notification", "energy_points_summary"}
# Frappe'nin kendi kabına benzeyen ama uygulamanın tanımadığı bir kap.
YABANCI_KAP = """<!DOCTYPE html><html><head><title>Welcome to Frappe</title></head><body>
<table class="body-table"><tr><td class="email-masthead"><a href="https://frappe.io">
<img src="/assets/frappe/images/frappe-framework-logo.svg" alt="Frappe"><span class="brand-name">ERPNext</span></a></td></tr>
<tr><td><h1 class="email-title">Yeni duyuru</h1><p>Toplantı saat 10.00’da.</p>
<a class="email-btn email-btn-primary" href="https://crm.ornek.test/crm">Takvimi açın</a></td></tr>
<tr><td class="email-footer"><div class="default-mail-footer"><div>Sent via <a href="https://frappe.io/erpnext">ERPNext</a></div></div>
</td></tr></table><!--email_open_check--></body></html>"""


class Sahte(str):
    """Şablonun istediği her değerin yerine geçer. Alt alanı, listesi ve işlevi de kendisidir."""

    def __getattr__(self, ad):
        if ad.startswith("__") or ad in ("unsafe_callable", "alters_data"):
            raise AttributeError(ad)
        return Sahte(self)

    def __getitem__(self, anahtar):
        return Sahte(str.__getitem__(self, anahtar)) if isinstance(anahtar, (int, slice)) else Sahte(self)

    def __iter__(self):
        return iter([Sahte("Örnek")])

    def __call__(self, *a, **k):
        return Sahte(self)


def eposta_sablonlari() -> list[tuple[str, str]]:
    """Kurulu uygulamaların e-posta şablonları: `(uygulama, ad)`."""
    sonuc = []
    for uygulama in frappe.get_installed_apps():
        klasor = frappe.get_app_path(uygulama, "templates", "emails")
        if uygulama in ("tradehub_core", "sales_partner_core") or not os.path.isdir(klasor):
            continue
        sonuc += [(uygulama, d[:-5]) for d in sorted(os.listdir(klasor)) if d.endswith(".html") and d[:-5] not in PARCALAR]
    return sonuc


def sahte_girdi(ad: str) -> dict:
    ortam = frappe.get_jenv()
    kaynak = ortam.loader.get_source(ortam, f"templates/emails/{ad}.html")[0]
    adlar = meta.find_undeclared_variables(ortam.parse(kaynak)) - set(ortam.globals)
    adresler = ("link", "url", "path")
    return {a: Sahte(f"{frappe.utils.get_url()}/app/user" if any(x in a for x in adresler) else "Örnek") for a in adlar}


def gorunen(html: str) -> str:
    belge = BeautifulSoup(html, "html.parser")
    for oge in belge.find_all(["style", "script", "svg"]):
        oge.decompose()
    for yorum in belge.find_all(string=lambda s: isinstance(s, Comment)):
        yorum.extract()
    resimler = " ".join(r.get("alt", "") for r in belge.find_all("img"))
    return re.sub(r"\s+", " ", f"{belge.get_text(' ')} {resimler}").strip()


def kopya_mi() -> bool:
    """Kod tradehub_core içine kopyalanınca kancası ve şablonları orada yoktur. O sitelerin kendi e-postaları vardır."""
    return __name__.startswith("tradehub_core.")


def projeyi_hazirla(test) -> None:
    """Boş sitede de çalışsın diye örnek projeyi açar ve varsayılan yapar. Test bitince site eski hâline döner."""
    if not frappe.db.exists("SP Proje", "segika"):
        frappe.get_doc({"doctype": "SP Proje", "kod": "segika", "ad": "Segika"}).insert(ignore_permissions=True)
    onceki = frappe.conf.get("sp_varsayilan_proje")
    test.addCleanup(lambda: frappe.conf.update({"sp_varsayilan_proje": onceki}))
    frappe.conf["sp_varsayilan_proje"] = "segika"


@unittest.skipIf(kopya_mi(), "Bu kural yalnız Sales Partner Core uygulamasının kurulu olduğu sitede geçerlidir.")
class SistemEpostasi(unittest.TestCase):
    def setUp(self):
        frappe.set_user("Administrator")
        self.addCleanup(frappe.db.rollback)
        self.addCleanup(setattr, frappe.local, "lang", frappe.local.lang)
        frappe.local.lang = "tr"
        onceki = frappe.conf.get("sp_on_yuz_adresi")
        self.addCleanup(lambda: frappe.conf.update({"sp_on_yuz_adresi": onceki}))
        frappe.conf["sp_on_yuz_adresi"] = EKRAN
        projeyi_hazirla(self)
        yama = patch.object(adres, "_backende_ulasiyor", return_value=False)
        yama.start()
        self.addCleanup(yama.stop)
        self.hesap_ac()

    def hesap_ac(self):
        frappe.db.set_value("Email Account", {"default_outgoing": 1}, "default_outgoing", 0)
        hesap = frappe.get_doc({"doctype": "Email Account", "email_account_name": "Sistem deneme", "email_id": "sistem@ornek.test"})
        hesap.flags.ignore_validate = True
        hesap.insert(ignore_permissions=True)
        frappe.db.set_value("Email Account", hesap.name, {"enable_outgoing": 1, "default_outgoing": 1, "awaiting_password": 0})
        frappe.clear_document_cache("Email Account", hesap.name)
        for ad in ("outgoing_email_account", "default_outgoing_email_account"):
            if hasattr(frappe.local, ad):
                delattr(frappe.local, ad)
        frappe.db.set_default("site_name", "Great Doers")
        self.addCleanup(frappe.clear_cache)

    def kullanici_ac(self):
        if not frappe.db.exists("User", ALICI):
            frappe.get_doc(
                {"doctype": "User", "email": ALICI, "first_name": "Ayşe", "last_name": "Örnek", "send_welcome_email": 0}
            ).insert(ignore_permissions=True)
        frappe.db.delete("Email Queue")
        return frappe.get_doc("User", ALICI)

    def son(self) -> dict:
        satir = frappe.get_all("Email Queue", fields=["name", "message"], order_by="creation desc", limit=1)
        self.assertTrue(satir, "E-posta kuyruğa girmedi.")
        return self.coz(satir[0].message)

    def coz(self, ham: str) -> dict:
        ileti = email.message_from_string(ham, policy=policy.default)
        bolum = {p.get_content_type(): p.get_content() for p in ileti.walk() if not p.is_multipart()}
        return {"ileti": ileti, "konu": ileti["Subject"], "html": bolum["text/html"], "metin": bolum["text/plain"], "kimden": str(ileti["From"]), "yanit": str(ileti["Reply-To"] or "")}

    def denetle(self, e: dict, ingilizce: bool = True, logo: int = 1, resimler: bool = True) -> None:
        site = frappe.utils.get_url().split("//")[1].split(":")[0]
        for yer, yazi in (("konu", e["konu"]), ("html", gorunen(e["html"])), ("metin", e["metin"]), ("kimden", e["kimden"]), ("yanıt", e["yanit"])):
            self.assertNotRegex(yazi, YASAK, yer)
            self.assertNotIn(site, yazi, yer)
            if ingilizce:
                self.assertNotRegex(re.sub(r"https?://\S+|\S+@\S+", "", yazi), INGILIZCE, yer)
        self.assertNotRegex(e["html"], r"(?i)(alt|title)=\"[^\"]*(frappe|erpnext)|frappe\.io|frappeframework|/assets/(frappe|erpnext)/")
        self.assertEqual(e["html"].count('data-bolum="logo"'), logo)
        if resimler:
            resimleri_denetle(self, e["html"], logo, e["ileti"])
            self.assertNotRegex(e["metin"], "data:image|cid:")

    def kancadan_gecir(self, html: str, konu: str = "Örnek konu", metin: str = "Sent via ERPNext", baslik: dict | None = None) -> tuple:
        """Hazır bir iletiyi kuyruğa yazar. Kaydın önceki ve sonraki iletisini döner."""
        from frappe.email.email_body import get_email

        ileti = get_email(recipients=[ALICI], sender="sistem@ornek.test", subject=konu, formatted=html, text_content=metin, content=html)
        for ad, deger in (baslik or {}).items():
            ileti.set_header(ad, deger)
        ham = ileti.as_string()
        kayit = frappe.get_doc({"doctype": "Email Queue", "message": ham, "sender": "sistem@ornek.test", "recipients": [{"recipient": ALICI}]})
        kayit.insert(ignore_permissions=True)
        return ham, kayit.message


class TestGirisEpostalari(SistemEpostasi):
    def davet(self) -> dict:
        self.kullanici_ac().send_welcome_mail_to_user()
        return self.son()

    def sure(self, saniye: int) -> None:
        frappe.db.set_single_value("System Settings", "reset_password_link_expiry_duration", saniye)
        frappe.clear_document_cache("System Settings", "System Settings")

    def test_davet_ne_yapilacagini_soyler(self):
        self.sure(86400)
        e = self.davet()
        self.denetle(e)
        self.assertEqual(e["konu"], "Segika hesabınız açıldı. Parolanızı belirleyin.")
        yazi = gorunen(e["html"])
        for parca in ("Merhaba Ayşe,", "Parolanızı belirleyin", ALICI, "Bu bağlantı 1 gün geçerlidir.", "0212"):
            self.assertIn(parca, yazi)
            self.assertIn(parca, e["metin"])

    def test_davette_giris_adresi_yazar(self):
        # Ekip dışındaki kişi CRM ekranına değil, sitenin giriş sayfasına gider.
        uye = self.davet()
        self.assertRegex(uye["html"], r'href="https?://[^"/]+/login"')
        self.assertIn(f"Giriş sayfasını açın: {EKRAN}/gecis#/login", " ".join(uye["metin"].split()))
        for yazi in (gorunen(uye["html"]), uye["metin"]):
            self.assertNotIn("Bağlantıyı açın", yazi)
        frappe.get_doc("User", ALICI).add_roles("Sales User")
        e = self.davet()
        self.assertIn(f'href="{EKRAN}/giris"', e["html"])
        self.assertIn(f"{EKRAN}/giris", gorunen(e["html"]))
        self.assertIn(f"{EKRAN}/giris", e["metin"])

    def test_ingilizce_sitede_de_turkcedir(self):
        frappe.local.lang = "en"
        self.denetle(self.davet())
        self.kullanici_ac()._reset_password(send_email=True)
        self.denetle(self.son())

    def test_gecerlilik_suresi_ayardan_gelir(self):
        for saniye, yazi in ((1200, "20 dakika"), (3600, "1 saat"), (172800, "2 gün"), (0, None)):
            self.sure(saniye)
            e = self.davet()
            if yazi:
                self.assertIn(f"Bu bağlantı {yazi} geçerlidir.", e["metin"])
            else:
                self.assertNotIn("geçerlidir", e["metin"])

    def test_anahtar_sunucu_gunlugune_giden_yerde_yazmaz(self):
        """Anahtar adresin `#` işaretinden sonrasındadır. Tarayıcı o parçayı hiçbir sunucuya göndermez."""
        e = self.davet()
        adresler = re.findall(r'href="([^"]*update-password[^"]*)"', e["html"])
        self.assertTrue(adresler)
        for a in adresler:
            self.assertRegex(a, r"^https?://[^#?]+/update-password(\?proje=\w+)?#key=\w+$")
        self.assertRegex(e["metin"], rf"{re.escape(EKRAN)}/gecis#/update-password\?(proje=\w+&)?key=\w+")

    def test_parola_sifirlama(self):
        self.sure(1200)
        self.kullanici_ac()._reset_password(send_email=True)
        e = self.son()
        self.denetle(e)
        self.assertEqual(e["konu"], "Segika parolanızı yenileyin")
        self.assertIn("Bu bağlantı 20 dakika geçerlidir.", e["metin"])
        self.assertIn("Bu isteği siz yapmadıysanız", gorunen(e["html"]))

    def test_epostayla_giris_baglantisi(self):
        from frappe.www import login

        self.kullanici_ac()
        gonder = getattr(login, "_send_login_link", None)
        with patch.object(frappe, "get_system_settings") as ayar:
            ayar.side_effect = lambda ad: 1 if ad == "login_with_email_link" else frappe.db.get_single_value("System Settings", ad)
            if gonder:
                gonder(ALICI, "en")
            else:
                inspect.unwrap(login.send_login_link)(ALICI)
        e = self.son()
        self.denetle(e)
        self.assertRegex(e["html"], r'href="https?://[^"/]+/baglanti/giris\?key=\w+"')
        self.assertRegex(e["metin"], rf"{re.escape(EKRAN)}/gecis#/baglanti/giris\?key=\w+")
        self.assertEqual(e["konu"], "Segika giriş bağlantınız")
        self.assertRegex(e["metin"], r"Bu bağlantı \d+ dakika geçerlidir")

    def test_dogrulama_kodu(self):
        from frappe.twofactor import send_token_via_email

        self.kullanici_ac()
        for dil in ("tr", "en"):
            frappe.local.lang = dil
            send_token_via_email(ALICI, "1", "JBSWY3DPEHPK3PXP", "Frappe Framework")
            e = self.son()
            self.denetle(e)
            self.assertEqual(e["konu"], "Segika doğrulama kodunuz")
            self.assertRegex(e["metin"], r"\b\d{6}\b")

    def test_sure_dolunca_ne_yapilacagi_yazar(self):
        girdiler = {
            "user_invitation": ({"invite_link": "https://a.test/x", "expiry_days": 3}, "Süre dolarsa sizi davet eden kişiden yeni davet isteyin."),
            "login_with_email_link": ({"link": "https://a.test/x", "minutes": 10}, "Süre dolarsa giriş sayfasından yeni bağlantı isteyin."),
            "verification_code": ({"code": "123456", "minutes": 5}, "Süre dolarsa baştan giriş yapın. Size yeni kod göndeririz."),
        }
        for ad, (girdi, cumle) in girdiler.items():
            with self.subTest(sablon=ad):
                frappe.sendmail(recipients=[ALICI], subject="Örnek konu", template=ad, args=girdi)
                e = self.son()
                self.assertIn(cumle, gorunen(e["html"]))
                self.assertIn(cumle, e["metin"])

    def test_parola_degisti_uyarisi(self):
        frappe.local.lang = "en"
        frappe.sendmail(
            recipients=[ALICI],
            subject="Security Alert: Your password has been changed.",
            content="Your password has been changed and you might have been logged out of all systems.<br>"
            "Please contact the Administrator for further assistance.",
        )
        self.denetle(self.son())

    def test_uygulamanin_kurulum_sirasi_sonucu_degistirmez(self):
        from frappe.utils import jinja

        sirali = [a for a in frappe.get_installed_apps() if a not in ("frappe", "sales_partner_core")]

        def sifirla():
            for ad in ("_get_jloader", "_get_jenv"):
                getattr(getattr(jinja, ad, None), "clear_cache", lambda: None)()
            for ad in ("jloader", "jenv"):
                if hasattr(frappe.local, ad):
                    delattr(frappe.local, ad)

        self.addCleanup(sifirla)
        with patch.object(frappe, "get_installed_apps", side_effect=lambda *a, **k: ["frappe", "sales_partner_core", *sirali]):
            sifirla()
            e = self.davet()
        self.denetle(e)
        self.assertEqual(e["konu"], "Segika hesabınız açıldı. Parolanızı belirleyin.")


class TestButunSablonlar(SistemEpostasi):
    def test_kurulu_her_sablon_markasiz_ve_turkcedir(self):
        """Frappe sürüm yükseltince gelen yeni İngilizce şablon bu testi düşürür."""
        sablonlar = eposta_sablonlari()
        self.assertGreater(len(sablonlar), 20)
        for uygulama, ad in sablonlar:
            for dil in ("tr", "en"):
                with self.subTest(uygulama=uygulama, sablon=ad, dil=dil):
                    frappe.local.lang = dil
                    frappe.db.delete("Email Queue")
                    frappe.sendmail(recipients=[ALICI], subject="Örnek konu", template=ad, args=sahte_girdi(ad), with_container=True)
                    e = self.son()
                    self.denetle(e, ingilizce=ad not in YALNIZ_MARKA, resimler=ad != RESIM_EKLEYEN)
                    if ad not in AYRILAMAYAN:
                        self.assertEqual(e["kimden"], "Segika <sistem@ornek.test>")

    def test_yazismaya_bagli_sablon_da_sistem_epostasidir(self):
        self.kullanici_ac()
        kayit = frappe.get_doc(
            {"doctype": "Communication", "communication_type": "Communication", "communication_medium": "Email", "subject": "x", "content": "<p>Kişinin yazısı</p>", "recipients": ALICI}
        ).insert(ignore_permissions=True)
        # ERPNext randevu e-postasını hiçbir zaman yazışmaya bağlamaz.
        for uygulama, ad in ((u, a) for u, a in eposta_sablonlari() if a not in ("appointment_confirmed", "confirm_appointment")):
            for dil in ("tr", "en"):
                with self.subTest(uygulama=uygulama, sablon=ad, dil=dil):
                    frappe.local.lang = dil
                    frappe.db.delete("Email Queue")
                    frappe.sendmail(recipients=[ALICI], subject="Örnek konu", template=ad, args=sahte_girdi(ad), with_container=True, communication=kayit.name)
                    self.denetle(self.son(), ingilizce=ad not in YALNIZ_MARKA, resimler=ad != RESIM_EKLEYEN)

    def test_frappenin_butun_kaplari_projenin_kabina_doner(self):
        """Frappe'nin kendi kap dosyası okunur. Böylece uygulamanın ezmediği yeni bir kap denenmiş olur."""
        from frappe.email import email_body

        klasor = frappe.get_app_path("frappe", "templates", "emails")
        denenen = 0
        for kap in sorted(os.listdir(klasor)):
            if not kap.endswith(".html"):
                continue
            with open(os.path.join(klasor, kap), encoding="utf-8") as dosya:
                if "<body" not in dosya.read():
                    continue
            denenen += 1
            with self.subTest(kap=kap):
                asil = frappe.get_template
                yama = patch.object(
                    frappe,
                    "get_template",
                    side_effect=lambda y, kap=kap: asil(f"frappe/templates/emails/{kap}" if y.endswith("standard.html") else y),
                )
                with yama:
                    html = email_body.get_formatted_html("Konu", "<p>Merhaba</p>", with_container=True)
                e = self.coz(self.kancadan_gecir(html)[1])
                self.denetle(e)
                self.assertIn("Merhaba", e["metin"])
        self.assertGreater(denenen, 0)

    def test_taninmayan_kap_ve_alt_bilgi_temizlenir(self):
        e = self.coz(self.kancadan_gecir(YABANCI_KAP, "Welcome to Frappe")[1])
        self.denetle(e)
        self.assertIn("Toplantı saat 10.00’da.", gorunen(e["html"]))
        self.assertIn("Takvimi açın", e["metin"])
        # Frappe bu yorumun yerine dışarıdan yüklenen gizli bir resim koyar.
        self.assertNotIn("email_open_check", e["html"])


class TestGenelEposta(SistemEpostasi):
    def test_bildirim_ve_atama(self):
        from frappe.desk.doctype.notification_log.notification_log import send_notification_email

        self.kullanici_ac()
        for tur in ("Assignment", "Mention", "Share", "Alert"):
            for dil in ("tr", "en"):
                with self.subTest(tur=tur, dil=dil):
                    frappe.local.lang = dil
                    kayit = frappe.get_doc(
                        {"doctype": "Notification Log", "for_user": ALICI, "type": tur, "document_type": "User", "document_name": ALICI,
                         "subject": "Murat Bey size bir görev atadı", "email_content": "<p>Müşteriyi arayın</p>", "from_user": "Administrator"}
                    )
                    send_notification_email(kayit)
                    e = self.son()
                    self.denetle(e)
                    self.assertIn("Müşteriyi arayın", e["metin"])

    def test_crm_kaydinin_baglantisi_kendi_ekranini_acar(self):
        aday = frappe.get_doc({"doctype": "CRM Lead", "first_name": "Örnek", "status": "New"}).insert(ignore_permissions=True)
        ad, kod = aday.name, aday.sp_kod
        self.assertTrue(kod)
        frappe.sendmail(recipients=[ALICI], subject="Yeni aday", message=f'<p><a href="{frappe.utils.get_url_to_form("CRM Lead", ad)}">Kaydı açın</a></p>')
        e = self.son()
        self.assertIn(f'href="{EKRAN}/crm/adaylar/{kod}"', e["html"])
        self.assertIn(f"{EKRAN}/crm/adaylar/{kod}", e["metin"])

    def test_duz_govde_ve_basligi(self):
        frappe.sendmail(recipients=[ALICI], subject="Haftalık özet", message="<p>Üç yeni aday geldi.</p>", header=["Özet", "green"])
        e = self.son()
        self.denetle(e)
        self.assertIn("Özet", gorunen(e["html"]))
        self.assertIn("Üç yeni aday geldi.", e["metin"])
        self.assertIn("Segika", e["metin"])

    def test_kisinin_yazdigi_metin_degismez(self):
        """Kullanıcının yazısındaki ürün adı doğru bilgidir. Sistem onu değiştirirse bilgi yanlış olur."""
        frappe.sendmail(recipients=[ALICI], subject="Geçiş planı", message="<p>Firma bugün ERPNext kullanıyor.</p>")
        self.assertIn("Firma bugün ERPNext kullanıyor.", gorunen(self.son()["html"]))

    def test_metin_en_az_on_alti_pikseldir(self):
        frappe.sendmail(recipients=[ALICI], subject="Özet", message='<p class="text-small" style="font-size:11px">Küçük</p><a class="btn btn-primary" href="https://a.test">Aç</a>')
        html = self.son()["html"]
        self.assertFalse([b for b in re.findall(r"font-size:\s*([\d.]+)px", html) if float(b) < 16])

    def test_projesi_ve_metni_olmayan_sitede_de_marka_sizmaz(self):
        from sales_partner_core.crm import eposta_kabugu

        for ad in (None, "Yeni Proje"):
            marka = {"proje": None, "ad": ad}
            with patch.object(eposta_kabugu, "marka_bul", return_value=marka):
                self.kullanici_ac().send_welcome_mail_to_user()
            e = self.son()
            self.denetle(e, logo=0)
            self.assertNotIn("Segika", e["html"] + e["metin"])
            self.assertEqual(e["konu"], f"{ad} hesabınız açıldı. Parolanızı belirleyin." if ad else "Hesabınız açıldı. Parolanızı belirleyin.")

    def test_kabuk_hata_verirse_eposta_yine_markasiz_gider(self):
        from sales_partner_core.crm import eposta_kabugu

        with patch.object(eposta_kabugu, "kabuga_koy", side_effect=RuntimeError("deneme")):
            self.kullanici_ac().send_welcome_mail_to_user()
        e = self.son()
        for yazi in (e["konu"], gorunen(e["html"]), e["metin"]):
            self.assertNotRegex(yazi, YASAK)
        self.assertEqual(e["konu"], "Segika hesabınız açıldı. Parolanızı belirleyin.")
        self.assertIn("Segika", gorunen(e["html"]))

    def test_teklif_ve_tanitim_epostasinda_yalniz_logo_ek_parca_olur(self):
        """O e-postalar kendi logosunu taşır. Kanca konuyu, metni ve tasarımı değiştirmez."""
        html = f'<html><body>{eposta_sablonu.logo_html({"proje": "segika", "kisa": True})}<p>Teklifiniz hazır.</p></body></html>'
        once, sonra = self.kancadan_gecir(html, "Teklif", "Teklifiniz hazır.", {"X-Mailgun-Variables": '{"sp_gonderim": "EPG-1"}'})
        once, sonra = (email.message_from_string(ham, policy=policy.default) for ham in (once, sonra))
        html_once, html_sonra = (ileti.get_body(("html",)).get_content() for ileti in (once, sonra))
        resimleri_denetle(self, html_sonra, ileti=sonra)
        kaynaksiz = [re.sub(r'src="(data|cid):[^"]+"', "", html).strip() for html in (html_once, html_sonra)]
        self.assertEqual(kaynaksiz[0], kaynaksiz[1])
        self.assertEqual(sonra.get_body(("plain",)).get_content(), once.get_body(("plain",)).get_content())
        self.assertEqual([sonra[b] for b in ("Subject", "To", "X-Mailgun-Variables")], [once[b] for b in ("Subject", "To", "X-Mailgun-Variables")])


class TestBaskasininMetni(SistemEpostasi):
    """Kişinin ya da başka bir uygulamanın yazdığı metin, konu ve tasarım değişmez."""

    def test_yorumdaki_baglanti_kalir_resmin_yerine_aciklamasi_gelir(self):
        yorum = '<p>Şuna bakın: <a href="https://docs.frappe.io/crm">Frappe belgesi</a> <img src="https://frappe.io/ekran.png" alt="ekran"></p>'
        frappe.sendmail(recipients=[ALICI], subject="New Notification", template="new_notification", args={"body_content": "Yeni yorum", "description": yorum, "doc_link": None})
        e = self.son()
        self.assertIn('href="https://docs.frappe.io/crm"', e["html"])
        self.assertNotIn("ekran.png", e["html"])
        self.assertRegex(e["html"], r"Frappe belgesi</a>\s+ekran")
        resimleri_denetle(self, e["html"], ileti=e["ileti"])
        self.assertIn("Frappe belgesi", e["metin"])

    def test_gonderen_adi(self):
        kisi = "Ayşe Örnek <ayse@ornek.test>"
        frappe.sendmail(recipients=[ALICI], subject="New Notification", template="new_notification", args={"body_content": "Yeni görev"}, sender="Frappe <sistem@ornek.test>")
        self.assertEqual(self.son()["kimden"], "Segika <sistem@ornek.test>")
        from sales_partner_core.crm.eposta_kabugu import gondereni_duzelt

        ileti = email.message_from_string("From: Ali <ali@ornek.test>\nReply-To: ERPNext <yanit@ornek.test>\n\nx", policy=policy.default)
        gondereni_duzelt(ileti, "Segika", False)
        self.assertEqual((ileti["From"], ileti["Reply-To"]), ("Ali <ali@ornek.test>", "Segika <yanit@ornek.test>"))
        e = self.communication_epostasi("Merhaba", "<p>Merhaba</p>", sender=kisi, reply_to=kisi)
        self.assertIn("Ayşe Örnek", e["kimden"])
        self.assertIn("ayse@ornek.test", e["yanit"])
        frappe.sendmail(recipients=[ALICI], subject="Haftalık", message="<p>Merhaba</p>", sender="Ekip Postası <sistem@ornek.test>")
        self.assertNotIn("Segika", self.son()["kimden"])

    def test_sablona_konan_kisi_metni_korunur(self):
        self.kullanici_ac()
        kayit = frappe.get_doc(
            {"doctype": "Communication", "communication_type": "Communication", "communication_medium": "Email", "subject": "x", "recipients": ALICI,
             "content": '<p>Hello,</p><p><a href="https://docs.frappe.io/x">Good morning</a></p>'}
        ).insert(ignore_permissions=True)
        govde = f"{kayit.content}<p>Please visit the customer portal to reply to this message</p>"
        frappe.sendmail(recipients=[ALICI], subject="Re: Hello", message=govde, communication=kayit.name)
        e = self.son()
        self.assertEqual(e["konu"], "Re: Hello")
        for parca in ("Hello,", "Good morning", "Yanıt yazmak için talebi açın."):
            self.assertIn(parca, e["metin"])
        self.assertIn('href="https://docs.frappe.io/x"', e["html"])

    def test_eposta_adresinin_alan_adi_degismez(self):
        alan = frappe.utils.get_url().split("//")[1].split(":")[0]
        frappe.sendmail(recipients=[ALICI], subject="Bilgi", message=f"<p>Bize destek@{alan} adresinden yazın.</p>")
        self.assertIn(f"destek@{alan}", gorunen(self.son()["html"]))

    def test_rapor_hucresi_cevrilmez(self):
        frappe.sendmail(
            recipients=[ALICI], subject="Rapor",
            message='<p>This report was generated on 1</p><table class="table"><tr><th>Message</th></tr><tr><td>Message</td></tr><tr><td><div>Good morning</div></td></tr></table>',
        )
        e = self.son()
        self.assertIn("Good morning", e["metin"])
        self.assertRegex(e["html"], r"<td[^>]*>Message</td>")

    def test_liste_ve_sabit_yazi_duz_metinde_kalir(self):
        e = self.communication_epostasi("Liste", "<ul><li>Bir</li><li><p>İki</p></li></ul><ol><li>Üç</li><li>Dört</li></ol><pre>satır 1\nsatır 2</pre>")
        for satir in ("- Bir", "- İki", "1. Üç", "2. Dört", "satır 1", "satır 2"):
            self.assertIn(satir, e["metin"].splitlines())

    def test_bultenin_bicimi_degismez(self):
        govde = '<p style="font-size:13px;color:#c00">Kampanya</p>'
        from sales_partner_core.crm import eposta_kabugu

        ham, _ = self.kancadan_gecir(f"<html><body><!--sp-govde-->{govde}<!--/sp-govde--></body></html>", "Kampanya")
        kayit = frappe.get_doc({"doctype": "Email Queue", "message": ham, "reference_doctype": "Newsletter", "recipients": [{"recipient": ALICI}]})
        eposta_kabugu.kuyruga_girerken(kayit)
        self.assertIn(govde, self.coz(kayit.message)["html"])

    def communication_epostasi(self, konu: str, icerik: str, **ek) -> dict:
        self.kullanici_ac()
        kayit = frappe.get_doc(
            {"doctype": "Communication", "communication_type": "Communication", "communication_medium": "Email", "subject": konu, "content": icerik, "recipients": ALICI}
        ).insert(ignore_permissions=True)
        frappe.db.delete("Email Queue")
        frappe.sendmail(recipients=[ALICI], subject=konu, message=icerik, communication=kayit.name, **ek)
        return self.son()

    def test_kisinin_konusu_ve_metni_aynen_gider(self):
        for konu, icerik in (
            ("Welcome to Segika Summit", "<p>Hello,</p><p>Good morning</p>"),
            ("Message", "<p>Message</p><p>Subject: Prices</p>"),
            ("Password Reset", '<p style="font-size:12px;color:red">Hi,</p>'),
        ):
            with self.subTest(konu=konu):
                e = self.communication_epostasi(konu, icerik)
                self.assertEqual(e["konu"], konu)
                for cumle in re.findall(r">([^<]+)</p>", icerik):
                    self.assertIn(cumle, gorunen(e["html"]))
                    self.assertIn(cumle, e["metin"])
        self.assertIn("font-size:12px", e["html"].replace(" ", ""))

    def test_uygulamanin_serbest_metni_cevrilmez(self):
        for konu in ("Welcome to our new office", "Message", "You have been invited to join our webinar"):
            with self.subTest(konu=konu):
                frappe.sendmail(recipients=[ALICI], subject=konu, message='<p>Hello,</p><p>Message</p><p><a href="https://frappe.io/blog">Yazıyı okuyun</a></p>')
                e = self.son()
                self.assertEqual(e["konu"], konu)
                self.assertIn("Hello,", e["metin"])
                self.assertIn("Message", e["metin"])
                self.assertIn('href="https://frappe.io/blog"', e["html"])

    def test_bildirimdeki_aciklama_cevrilmez(self):
        frappe.sendmail(
            recipients=[ALICI], subject="New Notification", template="new_notification", header=["New Notification", "green"],
            args={"body_content": "Yeni görev", "description": "Message", "doc_link": None},
        )
        e = self.son()
        self.assertEqual(e["konu"], "Yeni bildiriminiz var")
        self.assertIn("Message", e["metin"])

    def test_tam_html_tasarimina_dokunulmaz(self):
        tasarim = '<html><body><table class="kampanya" style="width:700px"><tr><td style="font-size:12px">Hello,</td></tr></table></body></html>'
        once, sonra = self.kancadan_gecir(tasarim, "Welcome to Segika", "Hello,")
        self.assertEqual(once, sonra)
        if "raw_html" not in inspect.signature(frappe.sendmail).parameters:
            return  # Frappe 15 tam tasarımı ayrı bir seçenekle almaz.
        frappe.sendmail(recipients=[ALICI], subject="Kampanya", message=tasarim, raw_html=True)
        self.assertNotIn('data-bolum="logo"', self.son()["html"])

    def test_yazdirilan_belge_kaybolmaz(self):
        self.kullanici_ac()
        from frappe.email.email_body import get_formatted_html

        html = get_formatted_html("Belge", "<p>Belge ektedir.</p>", print_html="<div>BELGE-GOVDESI-7</div>")
        self.assertIn("BELGE-GOVDESI-7", self.coz(self.kancadan_gecir(html)[1])["html"])


class TestHataYolu(SistemEpostasi):
    def test_hata_olursa_ozgun_ileti_gider(self):
        from sales_partner_core.crm import eposta_kabugu

        html = '<html><body><!--sp-govde--><p>Merhaba</p><!--/sp-govde--></body></html>'
        with patch.object(eposta_kabugu, "kabuga_koy", side_effect=RuntimeError("deneme")):
            once, sonra = self.kancadan_gecir(html, "Fiyat listesi")
            self.assertEqual(once, sonra)
            with patch.object(eposta_kabugu, "konuyu_duzelt", side_effect=RuntimeError("yedek")), patch.object(frappe, "log_error", side_effect=RuntimeError("günlük")):
                once, sonra = self.kancadan_gecir(html, "Fiyat listesi")
            self.assertEqual(once, sonra)

    def test_logo_ek_parca_olamazsa_eposta_yine_gider(self):
        from sales_partner_core.crm import eposta_kabugu

        html = '<html><body><!--sp-govde--><p>Merhaba</p><!--/sp-govde--></body></html>'
        with patch.object(eposta_kabugu, "resimleri_ekle", side_effect=RuntimeError("deneme")), patch.object(frappe, "log_error", side_effect=RuntimeError("günlük")):
            _, sonra = self.kancadan_gecir(html, "Fiyat listesi")
        self.assertIn("Merhaba", gorunen(self.coz(sonra)["html"]))
        self.assertIn('data-bolum="logo"', self.coz(sonra)["html"])

    def test_bozuk_yazi_boyutu(self):
        from sales_partner_core.crm.eposta_kabugu import _boyut

        for girdi, beklenen in (("1.2.3px", "16px"), ("12px", "16px"), ("20px", "20px"), ("1.5rem", "1.5rem"), (".", "16px"), ("x-small", "16px"), ("inherit", "inherit")):
            self.assertEqual(_boyut(girdi), beklenen, girdi)


class TestTasima(SistemEpostasi):
    """Ek, resim, takvim, alıcılar ve abonelik bağlantısı gönderilen son iletide yerindedir."""

    def gonderilen(self, alici: str = ALICI, **ek) -> email.message.EmailMessage:
        from frappe.email.doctype.email_queue.email_queue import SendMailContext

        self.kullanici_ac()
        frappe.sendmail(**{"recipients": [ALICI], "subject": "Haftalık özet", "message": "<p>Merhaba</p>", **ek})
        kayit = frappe.get_last_doc("Email Queue")
        baglam = SendMailContext.__new__(SendMailContext)
        baglam.queue_doc, baglam.email_account_doc, baglam.smtp_server, baglam.is_background_task = kayit, kayit.get_email_account(), None, False
        baglam.sent_to_atleast_one_recipient, baglam.retain_smtp_session = False, False
        son = baglam.build_message(alici)
        return email.message_from_bytes(son if isinstance(son, bytes) else son.encode(), policy=policy.default)

    def test_ek_ve_takvim_daveti(self):
        takvim = "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n"
        ileti = self.gonderilen(attachments=[{"fname": "teklif.txt", "fcontent": b"EK-7"}, {"fname": "davet.ics", "fcontent": takvim.encode()}])
        # Logo ek gibi görünmez. Onun yeri HTML'in yanıdır ("inline").
        ekler = {p.get_filename(): p for p in ileti.walk() if p.get_content_disposition() == "attachment"}
        self.assertEqual(set(ekler), {"teklif.txt", "davet.ics"})
        self.assertIn(b"EK-7", ekler["teklif.txt"].get_payload(decode=True))
        self.assertIn(b"BEGIN:VCALENDAR", ekler["davet.ics"].get_payload(decode=True))
        self.assertIn("Segika", ileti.get_body(("plain",)).get_content())

    def test_govdedeki_resim(self):
        ileti = self.gonderilen(message='<p>Resim</p><img embed="resim.png">', inline_images=[{"filename": "resim.png", "filecontent": b"\x89PNG\r\n\x1a\n-7"}])
        resimler = [p for p in ileti.walk() if p.get_content_maintype() == "image"]
        # Logo ve gövdedeki resim. İkisi de HTML'in yanındadır.
        self.assertEqual(len(resimler), 2)
        ek_resimleri_denetle(self, ileti, next(p for p in ileti.walk() if p.get_content_type() == "text/html").get_content())

    def test_abonelik_baglantisi_iki_govdede_de_calisir(self):
        ileti = self.gonderilen(reference_doctype="User", reference_name=ALICI, add_unsubscribe_link=1, unsubscribe_message="Unsubscribe", unsubscribe_method="/api/method/frappe.email.queue.unsubscribe")
        html = next(p for p in ileti.walk() if p.get_content_type() == "text/html").get_content()
        metin = next(p for p in ileti.walk() if p.get_content_type() == "text/plain").get_content()
        adresler = set()
        for govde in (html, metin):
            adresler.add(re.search(r"https?://[^\s\"/]+/baglanti/ayril\?[^\s\"]+_signature=\w+", govde.replace("&amp;", "&"))[0])
            self.assertNotIn("api/method", govde)
            self.assertNotIn("<!--", govde)
        self.assertEqual(len(adresler), 1)
        self.abonelik_kapanir(adresler.pop())

    def abonelik_kapanir(self, adres: str):
        """Kısa yolun gittiği asıl adresi çağırır. İmza ve kişinin adresi yolda bozulmamalıdır."""
        from urllib.parse import parse_qsl

        from frappe.email.queue import unsubscribe
        from frappe.utils import set_request
        from frappe.website.serve import get_response

        yol, sorgu = adres.split("//", 1)[1].split("/", 1)[1].split("?", 1)
        set_request(method="GET", path=f"/{yol}", query_string=sorgu)
        hedef = get_response().headers["Location"]
        self.assertEqual(hedef, f"/api/method/frappe.email.queue.unsubscribe?{sorgu}")
        set_request(method="GET", path=hedef.split("?")[0], query_string=hedef.split("?")[1])
        frappe.db.delete("Email Unsubscribe", {"email": ALICI})
        # Test kipinde Frappe imzaya bakmaz. İmzayı burada ayrıca denetliyoruz.
        from frappe.utils.verified_command import verify_request

        self.assertTrue(verify_request())
        with patch.object(frappe.db, "commit"):
            unsubscribe(**{k: d for k, d in parse_qsl(hedef.split("?")[1], keep_blank_values=True) if k != "_signature"})
        self.assertTrue(frappe.db.exists("Email Unsubscribe", {"email": ALICI, "reference_doctype": "User", "reference_name": ALICI}))

    def test_cok_alicili_abonelik_adresi_gizli_kalir(self):
        """Frappe 16 kişinin adresini şifreler. Birden çok alıcıda bu şifre korunur, bu yüzden adres uzun kalır."""
        self.gonderilen(recipients=[ALICI, "ikinci@ornek.test"], reference_doctype="User", reference_name=ALICI, add_unsubscribe_link=1, unsubscribe_message="Unsubscribe")
        kayit = frappe.get_last_doc("Email Queue")
        if kayit.meta.has_field("unsubscribe_params"):
            self.assertTrue(kayit.unsubscribe_method.endswith("frappe.email.queue.unsubscribe"))
        else:
            self.assertEqual(kayit.unsubscribe_method, "/baglanti/ayril")

    def test_alici_listesi_alt_bilgide_turkcedir(self):
        ileti = self.gonderilen(
            recipients=[ALICI, "ikinci@ornek.test"], cc=["bilgi@ornek.test"], expose_recipients="footer", reference_doctype="User", reference_name=ALICI, add_unsubscribe_link=1, unsubscribe_message="Unsubscribe"
        )
        for tur in ("html", "plain"):
            yazi = " ".join(next(p for p in ileti.walk() if p.get_content_type() == f"text/{tur}").get_content().split())
            liste = re.search(r"Bu e-postayı alanlar: ([^<]*?ornek\.test)(?=<| Bu)", yazi)[1]
            # Frappe 15 alıcıları sırasız tutar.
            self.assertEqual(set(liste.split(", ")), {ALICI, "ikinci@ornek.test", "bilgi@ornek.test"})
            self.assertNotIn("sent to", yazi)

    def test_gizli_alici_alt_bilgide_gorunmez(self):
        from sales_partner_core.crm.eposta_kabugu import alici_cumlesi

        def kayit(gizli: str | None, **ek):
            alicilar = [ALICI, "gizli@ornek.test", "hesap@ornek.test"]
            return frappe.get_doc({"doctype": "Email Queue", "expose_recipients": "footer", "show_as_bcc": gizli, "recipients": [{"recipient": a} for a in alicilar], **ek})

        self.assertEqual(alici_cumlesi(kayit(None)), "")
        hesap = frappe.db.get_value("Email Account", {"default_outgoing": 1}, "name")
        frappe.db.set_value("Email Account", hesap, "always_bcc", "HESAP@ornek.test")
        for gizli in ('"Öztürk, Ayşe" <Gizli@ornek.test>', "GIZLI@ORNEK.TEST", "Gizli Kişi <gizli@ornek.test>"):
            self.assertEqual(alici_cumlesi(kayit(gizli, email_account=hesap)), f"Bu e-postayı alanlar: {ALICI}", gizli)
        # Gizli alıcı okunamıyorsa satır yazılmaz.
        self.assertEqual(alici_cumlesi(kayit("Bozuk <gizli")), "")
        yazi = alici_cumlesi(kayit('"Öztürk, Ayşe" <gizli@ornek.test>', email_account=hesap, show_as_cc='"Kaya, Ali" <bilgi@ornek.test>'))
        self.assertEqual(yazi, f"Bu e-postayı alanlar: {ALICI}, bilgi@ornek.test")

    def test_is_akisi_dugmeleri_turkcedir(self):
        eylemler = [frappe._dict(action_name=ad, action_link=f"https://site.ornek.test/{n}") for n, ad in enumerate(("Approve", "Reject", "Review", "Müdüre gönderin"))]
        html = frappe.render_template("templates/emails/workflow_action.html", {"message": "Teklif", "actions": eylemler}, is_path=True)
        self.assertEqual(re.findall(r">([^<>]+)</a>", html), ["Onaylayın", "Reddedin", "İnceleyin", "Müdüre gönderin"])

    def test_gercek_gonderimde_gizli_alici_gorunmez(self):
        # Frappe 15 adında virgül olan alıcıya hiç e-posta hazırlamaz. Virgüllü ad orada yalnız üstteki testte denenir.
        ad = "Ayşe Öztürk" if frappe.__version__.startswith("15.") else "Öztürk, Ayşe"
        ileti = self.gonderilen(
            recipients=[ALICI], cc=["bilgi@ornek.test"], bcc=[f'"{ad}" <Gizli@ornek.test>'], expose_recipients="footer", reference_doctype="User", reference_name=ALICI, add_unsubscribe_link=1, unsubscribe_message="Unsubscribe"
        )
        self.assertIn("gizli@ornek.test", " ".join(r.recipient for r in frappe.get_last_doc("Email Queue").recipients).lower())
        for tur in ("html", "plain"):
            yazi = next(p for p in ileti.walk() if p.get_content_type() == f"text/{tur}").get_content()
            self.assertIn(f"Bu e-postayı alanlar: {ALICI}, bilgi@ornek.test", " ".join(yazi.split()))
            self.assertNotRegex(yazi, r"(?i)gizli@|Öztürk")

    def test_cok_alici_ve_bilgi_alicisi(self):
        ileti = self.gonderilen(recipients=[ALICI, "ikinci@ornek.test"], cc=["bilgi@ornek.test"], expose_recipients="header")
        self.assertIn("ikinci@ornek.test", ileti["To"])
        self.assertIn("bilgi@ornek.test", ileti["CC"])
        self.assertEqual({r.recipient for r in frappe.get_last_doc("Email Queue").recipients}, {ALICI, "ikinci@ornek.test", "bilgi@ornek.test"})

    def test_buyuk_rapor_kisa_surede_hazirlanir(self):
        import time

        satirlar = "".join("<tr>" + "".join(f"<td>Değer {i}-{j}</td>" for j in range(10)) + "</tr>" for i in range(500))
        html = f'<html><body><!--sp-govde--><table class="table">{satirlar}</table><!--/sp-govde--></body></html>'
        bas = time.monotonic()
        e = self.coz(self.kancadan_gecir(html)[1])
        self.assertLess(time.monotonic() - bas, 6)
        self.assertIn("Değer 499-9", e["metin"])


class TestAdresVeProje(SistemEpostasi):
    def test_baglanti_adresinde_urun_adi_yoktur(self):
        from sales_partner_core.crm.eposta_kabugu import Adresler
        from sales_partner_core.crm.kisa_yol import KISA_YOLLAR

        kok = frappe.utils.get_url()
        for ayri in (True, False):
            frappe.conf["sp_on_yuz_adresi"] = EKRAN if ayri else None
            adresler = Adresler("segika")
            for ad, islev in KISA_YOLLAR.items():
                html = adresler.bag(f"{kok}/api/method/{islev}?key=a%20b&_signature=c%2Bd")
                self.assertEqual(html, f"{kok}/baglanti/{ad}?key=a%20b&_signature=c%2Bd")
                self.assertEqual(adresler.metin(html), html.replace(kok, f"{EKRAN}/gecis#") if ayri else html)
            # Listede olmayan işlev ve başka sitenin adresi değişmez.
            for adres_ in (f"{kok}/api/method/frappe.client.get?a=1", f"https://baska.ornek.test/api/method/{KISA_YOLLAR['giris']}?key=1", f"{kok}/api/method/{KISA_YOLLAR['giris']}x?key=1"):
                self.assertEqual(adresler.bag(adres_), adres_)

    def test_bilinmeyen_sistem_cumlesinde_urun_adi_kalmaz(self):
        govde = (
            "<!--sp-sablon--><p>Your ERPNext site storage is almost full.</p><p>Open <b>Frappe Cloud</b></p>"
            "<p>Kayıt: <b>ERPNext geçişi</b></p><p>ERPNext kurulumu için toplantı var.</p><blockquote>Please open ERPNext for this.</blockquote>"
            '<p>Write to help@erpnext.ornek.test about this.</p><table class="table"><tr><td>Your ERPNext plan is ready</td></tr></table>'
        )
        frappe.sendmail(recipients=[ALICI], subject="Your Frappe site is not ready", message=govde)
        e = self.son()
        for yazi in (gorunen(e["html"]), e["metin"]):
            for beklenen in ("Your Segika site storage is almost full.", "Open Segika", "ERPNext geçişi", "ERPNext kurulumu için", "Please open ERPNext for this.", "help@erpnext.ornek.test", "Your ERPNext plan is ready"):
                self.assertIn(beklenen, " ".join(yazi.split()))
        self.assertEqual(e["konu"], "Your Segika site is not ready")

    def test_alt_bilgi_baglantilari_dokunmaya_uygundur(self):
        html = eposta_sablonu.iletisim_html({"proje": "segika", "kisa": True})
        baglantilar = re.findall(r'<a [^>]*style="([^"]*)"', html)
        self.assertGreater(len(baglantilar), 3)
        for stil in baglantilar:
            self.assertIn("display:inline-block", stil)
            self.assertIn("line-height:44px", stil)
            self.assertIn("margin-right:", stil)

    def test_kanca_dis_ag_istegi_yapmaz(self):
        frappe.cache().delete_value(f"sp_backend_adresi:{EKRAN}")
        frappe.cache().delete_value(f"sp_backend_adresi:{EKRAN}:son")
        patch.stopall()
        with patch.object(adres.requests, "get", side_effect=AssertionError("ağ isteği")) as istek:
            self.kullanici_ac().send_welcome_mail_to_user()
        istek.assert_not_called()
        self.denetle(self.son())

    def test_iki_backend_adresi_de_taninir(self):
        from sales_partner_core.crm import eposta_kabugu
        from sales_partner_core.crm.eposta_kabugu import Adresler

        asil = frappe.utils.get_url

        def sahte(uri=None, full_address=False, allow_header_override=True, **k):
            return ("https://istek.ornek.test" if allow_header_override else "https://asil.ornek.test") + (uri or "")

        with patch.object(frappe.utils, "get_url", sahte), patch.object(eposta_kabugu, "cok_projeli_mi", return_value=False):
            adresler = Adresler("segika")
            for kok in ("https://istek.ornek.test", "https://asil.ornek.test"):
                self.assertEqual(adresler.bag(f"{kok}/update-password?key=abc"), f"{kok}/update-password#key=abc")
                self.assertEqual(adresler.metin(f"{kok}/update-password#key=abc"), f"{EKRAN}/gecis#/update-password?key=abc")
        self.assertIs(frappe.utils.get_url, asil)

    def test_marka_sirasi(self):
        from sales_partner_core.crm import eposta_kabugu

        projeler = {"gonderen@ornek.test": "istoc", ALICI: "segika", "gizli@ornek.test": "thoptan"}
        kayit = frappe._dict(reference_doctype="CRM Lead", reference_name="L-1", sender="gonderen@ornek.test", email_account=None, recipients=[frappe._dict(recipient="gizli@ornek.test"), frappe._dict(recipient=ALICI)])
        with (
            patch.object(eposta_kabugu, "kisinin_projesi", side_effect=lambda e: projeler.get(e)),
            patch.object(eposta_kabugu, "kaydin_projesi", side_effect=lambda t, a: "thoptan" if t else None),
            patch.object(eposta_kabugu, "gizli_alicilar", return_value={"gizli@ornek.test"}),
        ):
            self.assertEqual(eposta_kabugu.epostanin_projesi(kayit), "thoptan")
            kayit.reference_doctype = None
            self.assertEqual(eposta_kabugu.epostanin_projesi(kayit), "istoc")
            kayit.sender = "sistem@ornek.test"
            self.assertEqual(eposta_kabugu.epostanin_projesi(kayit), "segika")
            kayit.recipients = [frappe._dict(recipient="gizli@ornek.test")]
            self.assertEqual(eposta_kabugu.epostanin_projesi(kayit), "segika")
