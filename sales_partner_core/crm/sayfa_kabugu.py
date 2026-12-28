"""Giriş akışında görünen sayfaların ortak kabuğu: projenin logosu, simgesi, renkleri ve Türkçe metni.

Sayfalar `www/` klasöründedir ve Frappe'nin aynı adresteki sayfalarının yerine geçer: giriş, parola, ileti, hata, 404,
kare kod ve çıkış. Ortak görünüm `templates/sayfa.html` dosyasındadır.
Girişi, iki adımlı doğrulamayı ve dönüş adresinin denetimini Frappe yapar. Burada yalnız görünüm ve metin vardır.
"""

import re
from urllib.parse import quote

import frappe
from bs4 import BeautifulSoup

from sales_partner_core.crm import eposta_sablonu as sablon
from sales_partner_core.crm.adres import on_yuz_adresi
from sales_partner_core.crm.eposta_kabugu import IMZA_KALIBI, TABLOLAR, cevir, cumleleri_cevir, kaliplar, projenin_markasi
from sales_partner_core.crm.proje_izni import profil_projesi
from sales_partner_core.crm.yetki import kullanicinin_projesi

# E-posta adresinin ya da web adresinin içindeki ad sayılmaz. Örnek: helpdesk@firma.com
URUN_ADI = re.compile(r"(?<![\w@./-])(?:frappe|erpnext|helpdesk)(?![\w@-]|\.\w)", re.I)
# Ürün adı yalnız sistemin İngilizce cümlesinde silinir. Kişinin ya da kaydın metnindeki ürün adı doğru bilgidir.
SISTEM_CUMLESI = re.compile(r"\b(?:the|this|your?|to|is|not|please|by|on|with|login|open|welcome|error|app|site)\b", re.I)
YALNIZ_URUN = re.compile(r"(?:Frappe|ERPNext|Helpdesk)(?: (?:Framework|CRM|Helpdesk|Desk|HR|Cloud))?", re.I)
YEDEK_ILETI = "Bu işlem şu an yapılamıyor. Biraz sonra yeniden deneyin."

# Frappe'nin giriş betiğindeki (`templates/includes/login/login.js`) metinler. Betik değişmez, yalnız `_` işlevi değişir.
GIRIS_METINLERI = {
    "Email is required.": "E-posta adresinizi yazın.",
    "Password is required.": "Parolanızı yazın.",
    "Please enter a valid email.": "E-posta adresinizi tam yazın. Örneğin: ad@firma.com",
    "Full name is required.": "Adınızı ve soyadınızı yazın.",
    "Invalid Email.": "E-posta adresinizi tam yazın. Örneğin: ad@firma.com",
    # Frappe 15 giriş betiğinin cümleleri
    "Valid email and name required": "E-posta adresinizi, adınızı ve soyadınızı yazın.",
    "Valid Login id required.": "E-posta adresinizi yazın.",
    "Login link sent to your email": "Gönderildi",
    "Instructions Emailed": "Gönderildi",
    "Verifying...": "Bekleyin…",
    "Invalid Login. Try again.": "E-posta adresi ya da parola yanlış. Yeniden deneyin.",
    "Hide": "Gizleyin",
    "Show": "Gösterin",
    "Send Link": "Bağlantıyı gönderin",
    "Send login link": "Giriş bağlantısı gönderin",
    "Create Account": "Hesap açın",
    "Both login and password required": "E-posta adresinizi ve parolanızı yazın.",
    "Success": "Tamam",
    "Reset link emailed": "Bağlantı gönderildi",
    "Sent": "Gönderildi",
    "Invalid credentials, try again.": "E-posta adresi ya da parola yanlış. Yeniden deneyin.",
    "Oops! Something went wrong.": "Giriş yapılamadı. Sayfayı yenileyin, sonra yeniden deneyin.",
    "Too many requests. Please try again later.": "Çok fazla deneme yaptınız. Biraz bekleyin, sonra yeniden deneyin.",
    "Something went wrong.": "Giriş yapılamadı. Biraz sonra yeniden deneyin.",
    "Login token required": "Doğrulama kodunu yazın.",
    "Verification": "Doğrulama",
    "Verification Code": "Doğrulama kodu",
    "Verify": "Kodu onaylayın",
    "Enter Code displayed in OTP App.": "Telefonunuzdaki doğrulama uygulamasını açın. Orada görünen kodu yazın.",
    "OTP setup using OTP App was not completed. Please contact Administrator.": "Doğrulama uygulamasının kurulumu yarım kaldı. Yöneticinizden yardım isteyin.",
    "SMS was not sent. Please contact Administrator.": "SMS gönderilemedi. Yöneticinizden yardım isteyin.",
    "Verification code email not sent. Please contact Administrator.": "Kod e-postası gönderilemedi. Yöneticinizden yardım isteyin.",
}

# Sunucunun yanıtındaki ve ileti sayfalarındaki cümleler.
SAYFA_CUMLELERI = {
    "Login": "Giriş yapın",
    "Home": "Giriş sayfasına dönün",
    "Unsubscribed": "Aboneliğiniz kapandı",
    "{} has left the conversation in {} {}": "Bu konuda size artık e-posta göndermeyeceğiz.",
    "You need to be logged in to access this page": "Bu sayfa için önce giriş yapın.",
    "Message": "Bilgi",
    "Logged Out": "Çıkış yaptınız",
    "You have been successfully logged out": "Oturumunuz kapandı.",
    "Session Expired": "Oturumunuz kapandı",
    "Your session has expired, please login again to continue.": "Devam etmek için yeniden giriş yapın.",
    "Not Permitted": "Bu sayfa açılamadı",
    "Not permitted": "Bu sayfa açılamadı",
    "Not Allowed": "Giriş yapılamadı",
    "Not Found": "Sayfa bulunamadı",
    "You do not have enough permissions to complete the action": "Bu işlem için izniniz yok. Yöneticinizden izin isteyin.",
    "The resource you are looking for is not available": "Aradığınız sayfa yok ya da taşındı.",
    "Server Error": "Sayfa açılamadı",
    "Uncaught Server Exception": "Sayfa açılamadı",
    "Uncaught Exception": "Sunucuda bir hata oldu. Biraz sonra yeniden deneyin.",
    "There was an error building this page": "Sunucuda bir hata oldu. Biraz sonra yeniden deneyin.",
    "Page has expired!": "Bu sayfanın süresi doldu. Yeniden giriş yapın.",
    "Invalid Request": "Bağlantı geçerli değil",
    "Invalid Login Token": "Bu giriş bağlantısı artık geçerli değil. Yeniden giriş yapın.",
    "The link you trying to login is invalid or expired.": "Bu giriş bağlantısı kullanılmış ya da süresi dolmuş. Giriş sayfasından yeni bağlantı isteyin.",
    "Your login attempt is invalid or has expired. Please try again.": "Girişin süresi doldu. Yeniden giriş yapın.",
    "Please ensure that your profile has an email address": "Giriş yaptığınız hesapta e-posta adresi yok. Hesabınıza e-posta adresi ekleyin.",
    "Login Failed": "Giriş yapılamadı",
    "Login was cancelled or could not be completed. Please try again.": "Giriş yarıda kaldı. Yeniden giriş yapın.",
    "User {} is disabled": "Bu hesap kapalı: {}. Yöneticinizden yardım isteyin.",
    "Updating": "Site güncelleniyor",
    "The system is being updated. Please refresh again after a few moments.": "Birkaç dakika bekleyin, sonra sayfayı yenileyin.",
    "Confirm Access": "Hesabınıza erişim izni",
    "Temporarily Disabled": "Kayıt şu an kapalı",
    "Too many users signed up recently, so the registration is disabled. Please try back in an hour": "Kısa sürede çok fazla kayıt oldu. Bir saat sonra yeniden deneyin.",
    # Giriş uçlarının yanıtı
    "Your account has been locked and will resume after {} seconds": "Çok fazla yanlış deneme oldu. Hesabınız {} saniye sonra yeniden açılır.",
    "You hit the rate limit because of too many requests. Please try after sometime.": "Çok fazla deneme yaptınız. Biraz bekleyin, sonra yeniden deneyin.",
    "Login with username and password is not allowed.": "Bu sitede parolayla giriş kapalı.",
    "Login not allowed at this time": "Bu saatte giriş yapamazsınız. Yöneticinizden yardım isteyin.",
    "Access not allowed from this IP Address: {}": "Bu internet bağlantısından giriş yapamazsınız. Yöneticinizden yardım isteyin.",
    "Login session expired, refresh page to retry": "Kodun süresi doldu. Baştan giriş yapın.",
    "Incomplete login details": "Girişin süresi doldu. Baştan giriş yapın.",
    "Incorrect Verification code": "Kod yanlış. Kodu yeniden yazın.",
    "Verification code has been sent to your registered email address.": "Kodu e-posta adresinize gönderdik.",
    "Enter verification code sent to {}": "Kodu telefonunuza gönderdik: {}",
    "Please check your registered email address for instructions on how to proceed. Do not close this window as you will have to return to it.": (
        "Size bir e-posta gönderdik. E-postadaki adımları yapın, sonra bu sayfaya dönün. Bu sayfayı kapatmayın."
    ),
    "Sign Up is disabled": "Bu sitede hesap açma kapalı.",
    "Already Registered": "Bu e-posta adresiyle açılmış bir hesap var. Giriş yapın.",
    "Registered but disabled": "Bu hesap kapalı. Yöneticinizden yardım isteyin.",
    "Please check your email for verification": "E-postanıza bakın. Hesabınızı açmak için oradaki düğmeye basın.",
    "Please ask your administrator to verify your sign-up": "Kaydınızı aldık. Yöneticiniz hesabınızı onaylayınca giriş yapabilirsiniz.",
}
TABLOLAR["sayfa"] = SAYFA_CUMLELERI
# CRM ekibinden olmayan kişinin hesap sayfası: `www/me.html`
HESAP_YOLU = "/me"


def _veri_adresi(svg: str) -> str:
    return "data:image/svg+xml," + quote(svg)


def _logo_resmi(proje: str | None) -> str:
    """Girişten sonra bir an görünen geçiş ekranının resmi. Frappe'nin betiği yalnız resim adresi alır."""
    if not proje:
        return _veri_adresi('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>')
    logo = sablon.veri(proje)["logo"]
    return _veri_adresi(
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{logo["en"]}" height="{logo["boy"]}" viewBox="{logo["kutu"]}">{logo["cizim"]}</svg>'
    )


def _simge(ad: str | None, renk: str) -> str:
    """Tarayıcı sekmesindeki simge: projenin renginde kare ve adının ilk harfi."""
    harf = sablon.kacis((ad or "")[:1])
    return _veri_adresi(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="{renk}"/>'
        f'<text x="32" y="46" text-anchor="middle" font-family="Roboto,Arial,sans-serif" font-size="40" font-weight="700" fill="#fff">{harf}</text></svg>'
    )


def _sayfanin_projesi() -> str | None:
    """Oturumu olan kişinin projesi. Oturum yoksa adresteki proje kodu, o da yoksa sitenin varsayılan projesi."""
    if frappe.session.user != "Guest":
        return kullanicinin_projesi(frappe.session.user)
    kod = frappe.form_dict.get("proje")
    # Kod adresten gelir. Yalnız kayıtlı projenin logosunu seçer, hiçbir yetki vermez.
    if isinstance(kod, str) and kod and frappe.db.exists("SP Proje", kod):
        return kod
    return kullanicinin_projesi(None)


def uye_mi() -> bool:
    """Oturumu olan ama CRM ekibinden olmayan kişi. Örneğin destek talebi açan müşteri. Onun yeri CRM girişi değildir."""
    kisi = frappe.session.user
    return kisi != "Guest" and frappe.get_cached_value("User", kisi, "user_type") == "Website User" and not profil_projesi(kisi)


def sp_sayfa_bilgisi() -> dict:
    """Şablon işlevi. Sayfa kabuğunun logosu, renkleri, simgesi ve bağlantıları."""
    uye = uye_mi()
    proje = _sayfanin_projesi()
    marka = projenin_markasi(proje)
    g = {"proje": marka["proje"], "kisa": True}
    renk = sablon.renkler(g)
    iletisim = sablon.veri(marka["proje"])["iletisim"] if marka["proje"] else {}
    return {
        "marka": marka["ad"] or "",
        "renk": renk,
        "logo": sablon.logo_html(g) if marka["proje"] else sablon.kacis(marka["ad"] or ""),
        "logo_resmi": _logo_resmi(marka["proje"]),
        "simge": _simge(marka["ad"], renk["yesil"]),
        "telefon": iletisim.get("telefon"),
        "telefon_baglantisi": iletisim.get("telefon_baglantisi"),
        "giris": HESAP_YOLU if uye else f"{on_yuz_adresi(proje)}/giris",
        "donus_yazisi": "Hesabınıza dönün" if uye else "Giriş sayfasına dönün",
        "uye": uye,
        "profil": f"{on_yuz_adresi(proje)}/profil",
        "site": iletisim_sitesi(marka["proje"]),
        "yonetici": frappe.session.user != "Guest" and "System Manager" in frappe.get_roles(),
    }


def iletisim_sitesi(proje: str | None) -> str | None:
    return f"{sablon.veri(proje)['site_adresi']}/" if proje else None


def projeye_yonlendir(sayfa: str) -> None:
    """Frappe'nin kendi hesap ve iletişim sayfaları yerine projenin sayfasını açar."""
    bilgi = sp_sayfa_bilgisi()
    frappe.local.flags.redirect_location = HESAP_YOLU if sayfa == "profil" and bilgi["uye"] else bilgi[sayfa] or bilgi["giris"]
    # Kalıcı yönlendirme tarayıcıda saklanır. Projenin adresi değişebilir, bu yüzden geçici kod kullanılır.
    raise frappe.Redirect(302)


def sp_sayfa_metni(yazi: str | None, yedek: str = YEDEK_ILETI) -> str:
    """Şablon işlevi. İletinin Türkçesi. Ürün adı geçen sistem cümlesi silinir, geriye yazı kalmazsa `yedek` yazılır."""
    belge = BeautifulSoup(str(yazi or ""), "html.parser")
    cumleleri_cevir(belge, None, "sayfa")
    # Formda kişi karar verir. Örneğin izin isteyen uygulamanın adı olduğu gibi görünür ve form eksilmez.
    if belge.find("form"):
        return belge.decode()
    silindi = False
    for parca in belge.find_all(string=True):
        sade = " ".join(parca.split())
        if URUN_ADI.search(sade) and (SISTEM_CUMLESI.search(sade) or YALNIZ_URUN.fullmatch(sade) or IMZA_KALIBI.search(sade)):
            parca.extract()
            silindi = True
    if belge.get_text(strip=True):
        return belge.decode()
    return yedek if silindi or yazi else ""


def giris_metni(cumle: str, *_args, **_kwargs) -> str:
    """Giriş sayfasındaki `_` işlevi. Sitenin dili ne olursa olsun Türkçe döner."""
    return GIRIS_METINLERI.get(cumle) or cevir(cumle, None, "sayfa")


def sunucu_kaliplari() -> list[list[str]]:
    """Sunucunun yanıtını tarayıcıda Türkçeye çeviren kalıplar: `[JavaScript kalıbı, Türkçe cümle]`."""
    return [[k.pattern.replace("(?P<", "(?<"), _numarali(bizim)] for k, bizim in kaliplar("sayfa")]


def _numarali(cumle: str) -> str:
    sira = iter(range(9))
    return re.sub(r"\{\}", lambda _: f"{{{next(sira)}}}", cumle)
