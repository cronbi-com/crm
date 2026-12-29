"""Sistem e-postalarının ortak kabuğu: projenin logosu, Türkçe metin ve projenin iletişim bilgisi.

Sistem e-postası Frappe'nin ve öteki uygulamaların gönderdiği e-postadır: davet, parola, giriş kodu, bildirim, atama.
Frappe bu e-postalara kendi adını, logosunu ve "Sent via ERPNext" satırını yazar. Müşteri bunları görmemelidir.

İş iki yerde yapılır:
- `templates/emails/` klasörü Frappe'nin aynı adlı şablonlarının yerine geçer. Metinler oradadır.
- `kuyruga_girerken` her e-posta kuyruğa yazılırken çalışır. Gövdeyi alır ve projenin kabuğuna koyar.
  Bu yüzden Frappe'ye eklenen yeni bir şablon ya da kap da projenin görünümüyle gider.

CRM'in kendi teklif ve tanıtım e-postaları kendi tasarımını taşır. Kanca onlara dokunmaz.
Projesi ya da hazır metni olmayan sitede logo yerine projenin adı yazar. Ad da yoksa üst satır boş kalır.
"""

import re
from contextlib import suppress
from email.headerregistry import Address
from email.parser import Parser
from email.policy import SMTP
from email.utils import getaddresses, parseaddr
from functools import lru_cache
from html import unescape
from urllib.parse import unquote, urlsplit

import frappe
from bs4 import BeautifulSoup, Comment, NavigableString
from frappe.utils.password import encrypt

from sales_partner_core.crm import eposta_sablonu as sablon
from sales_partner_core.crm.adres import ON_YUZ_AYARI, on_yuz_adresi, sakli_backend_adresi
from sales_partner_core.crm.eposta import hazir_metin_var, metin_projesi
from sales_partner_core.crm.eposta_resmi import resimleri_ekle
from sales_partner_core.crm.kisa_yol import AYRILMA_YOLU, kisalt
from sales_partner_core.crm.proje_izni import cok_projeli_mi, profil_projesi
from sales_partner_core.crm.yetki import kullanicinin_projesi
from sales_partner_core.rest import proje_adi

# CRM'in kendi gönderimi bu başlığı taşır. Değeri `eposta._frappe_kuyruguna_al` yazar.
KENDI_BASLIGI = "X-Mailgun-Variables"
# Yalnız düz metinde kullanılan geçiş sayfası. Ekran bu sayfadan backend'in adresine geçer.
GECIS_YOLU = "/gecis"
PAROLA_YOLU = "/update-password"
# `crm/kisa_yol.py` listesinde olmayan bir işlev düz metinde bu biçimde yazar. Geçiş sayfası onu uzun yola çevirir.
YONTEM_YOLU, KISA_YONTEM_YOLU = "/api/method/frappe.", "/islem/"
AYRILMA = "<!--unsubscribe_url-->"
ALICILAR = "<!--cc_message-->"
# Frappe masaüstündeki kaydın adresi, CRM'de kendi ekranını açar: tablo ve ekranın adresi.
KAYIT_TURLERI = {
    "crm-lead": ("CRM Lead", "adaylar"),
    "crm-deal": ("CRM Deal", "firsatlar"),
    "contact": ("Contact", "kisiler"),
    "crm-organization": ("CRM Organization", "kurumlar"),
    "hd-ticket": ("HD Ticket", "destek"),
}
# Tanınmayan bir kabın üst ve alt bölümü. Yerlerine projenin logosu ve künyesi gelir.
YABANCI_BOLUMLER = (
    ".email-masthead, .email-footer, .email-footer-cell, .email-footer-meta, .email-footer-container, .default-mail-footer,"
    " .email-unsubscribe, .brand-logo, .brand-name, .email-brand-logo, .email-brand-name, .brand-image, style, script, link, meta, title"
)
# Frappe'nin kaplarında bulunan bölümler. Yeni bir kap da marka satırını ya da alt bilgiyi bu adlarla taşır.
YABANCI_KAP_IZI = ".email-masthead, .email-footer, .email-footer-cell, .email-footer-container, .default-mail-footer, .email-brand-logo, .email-brand-name, .body-table"
# Bu uygulamanın konusu olmayan şablonları bu işareti taşır. Metnin sistemden geldiğini gösterir.
SABLON_ISARETI = "<!--sp-sablon-->"
YABANCI_ADRES = re.compile(r"//(?:[\w-]+\.)*(?:frappe\.io|frappeframework\.com|erpnext\.com|frappecloud\.com)\b|/assets/(?:frappe|erpnext)/", re.I)
_MARKA = r"(?:Frappe(?: Framework| CRM| Helpdesk| Desk| HR| Cloud)?|ERPNext|Helpdesk)"
IMZA_KALIBI = re.compile(rf"(?:Sent via|Powered by|Built on)\s+{_MARKA}\.?|Thanks,?\s+Team Frappe|Team Frappe", re.I)
# E-posta adresinin ya da web adresinin içindeki ad sayılmaz. Örnek: help@erpnext.ornek.test
URUN_ADI = re.compile(r"(?<![\w@./-])(?:Frappe(?: (?:Framework|CRM|Helpdesk|Desk|HR|Cloud))?|ERPNext)(?![\w@-]|\.\w)", re.I)
# Sistemin İngilizce cümlesini tanıtan sözcükler. Türkçede de kullanılan sözcükler listede yoktur.
INGILIZCE_SOZCUK = re.compile(r"\b(?:the|this|your?|to|is|are|was|has|have|been|not|please|by|on|with|from|for|of|and|welcome|open|login)\b", re.I)
TURKCE_HARF = re.compile(r"[çğıöşüÇĞİÖŞÜ]")
# Gönderenin adında geçen ürün adı.
GONDEREN_URUNU = re.compile(r"\b(?:frappe|erpnext|great doers)\b", re.I)
SABIT_YAZI = re.compile(r"white-space:\s*pre", re.I)
KAYIT_TURU = r"(?:(?:CRM|HD|SP) )?\S+"
BLOKLAR = ("p", "h1", "h2", "h3", "h4", "div", "td", "th", "li", "blockquote", "pre")

# Kaynağı İngilizce olan hazır cümleler. `{}` kişiye ya da kayda göre değişen yerdir ve olduğu gibi kalır.
# Cümlenin bütünü eşleşirse çevrilir. Çeviri yalnız sistemden geldiği kesin e-postada çalışır (`sistemden_mi`).
# `[marka]` projenin adıdır. Ad yoksa sözcük düşer.
CUMLELER = {
    # Konular ve başlıklar
    "Welcome to {}": "[marka] hesabınız açıldı",
    "Complete Registration": "Hesabınız açıldı",
    "Enter this code to complete your login:": "Girişi tamamlamak için bu kodu giriş sayfasına yazın:",
    "Password Reset": "Parolanızı yenileyin",
    "Login To {}": "Giriş bağlantınız",
    "Login Verification Code from {}": "[marka] doğrulama kodunuz",
    # Aynı konunun Frappe 15 çevirisi
    "{} adresinden Giriş Doğrulama Kodu": "[marka] doğrulama kodunuz",
    "One Time Password (OTP) Registration Code from {}": "Giriş doğrulamasını kurun",
    "OTP Secret Reset - {}": "Giriş doğrulamanız sıfırlandı",
    "Administrator Logged In": "Yönetici hesabına giriş yapıldı",
    "Security Alert: Your password has been changed.": "Parolanız değişti",
    "Security Alert: Your account is being impersonated": "Hesabınıza bir yönetici girdi",
    "You've been invited to join {}": "[marka] davetiniz",
    "You have been invited to join {}": "[marka] davetiniz",
    "Invitation to join {} cancelled": "[marka] davetiniz iptal edildi",
    "Invitation to join {} expired": "[marka] davetinizin süresi doldu",
    "New Notification": "Yeni bildiriminiz var",
    "New notification": "Yeni bildiriminiz var",
    "New Mention on {}": "Bir kayıtta sizden söz edildi",
    "Assignment Update on {}": "Görev bildirimi",
    "New Document Shared {}": "Sizinle bir kayıt paylaşıldı",
    "Document Follow Notification": "İzlediğiniz kayıtlar değişti",
    "We've received your query!": "Mesajınızı aldık",
    "New Message from Website Contact Page": "İletişim sayfasından yeni mesaj",
    "Download Your Data": "Verilerinizi indirin",
    "Confirm Deletion of Account": "Hesabınızın silinmesini onaylayın",
    "User {} has requested for data deletion": "{} verilerinin silinmesini istedi",
    "Your account has been deleted": "Hesabınız silindi",
    "File backup is ready": "Dosya yedeği hazır",
    "Auto Repeat Document Creation Failed": "Yinelenen kayıt oluşturulamadı",
    "Workflow Action on {}: {}": "Onayınızı bekleyen bir kayıt var: {1}",
    "New reply on {} (#{})": "{} talebine yeni yanıt geldi (#{})",
    "Ticket #{}: We've received your request": "{} numaralı talebinizi aldık",
    "Failed to send email with subject: {}": "Bu e-posta gönderilemedi: {}",
    # Atama ve paylaşma cümleleri
    "{} assigned a new task {} {} to you": "{0} size bir görev atadı: {2}",
    "Your assignment on {} {} has been removed by {}": "{2} sizi bu görevden aldı: {1}",
    "{} mentioned you in a comment in {} {}": "{0} bir yorumda sizden söz etti: {2}",
    "{} shared a document {} {} with you": "{0} sizinle bir kayıt paylaştı: {2}",
    "{} just impersonated as you. They gave this reason: {}": "{} hesabınıza yönetici olarak girdi. Yazdığı neden: {}",
    "Your password was changed by {}": "Parolanızı {} değiştirdi",
    # Hesap
    "Your password has been changed and you might have been logged out of all systems. Please contact the Administrator for further assistance.": (
        "Parolanız değişti. Oturumunuz bütün cihazlarda kapanmış olabilir. Parolayı siz değiştirmediyseniz hemen yöneticinize haber verin."
    ),
    "User {} has started an impersonation session as you. Reason provided: {}": "{} hesabınıza yönetici olarak girdi. Yazdığı neden: {}",
    "You have been invited to join Frappe CRM": "Sizi [marka] kullanmaya davet ettiler.",
    "Accept Invitation": "Daveti kabul edin",
    # Destek talebi
    "Hello,": "Merhaba,",
    "Hi,": "Merhaba,",
    "Please confirm your email address by clicking the button below:": "E-posta adresinizi doğrulamak için düğmeye basın.",
    "Verify Account": "Adresinizi doğrulayın",
    "Ticket #{}": "Talep #{}",
    "You have a new reply on this ticket": "Talebinize yeni bir yanıt geldi",
    "Message": "Mesaj",
    "Please visit the customer portal to reply to this message": "Yanıt yazmak için talebi açın.",
    "View in Portal": "Talebi açın",
    "You have a new reply on the ticket #{}.": "#{} numaralı talebe yeni bir yanıt geldi.",
    "Subject: {}": "Konu: {}",
    "Raised By: {}": "Talebi açan: {}",
    "Priority: {}": "Öncelik: {}",
    "Ticket ID: {} Subject: {}": "Talep numarası: {0}. Konu: {1}",
    "You can view and respond to this ticket by": "Talebi okumak ve yanıtlamak için",
    "clicking here": "buraya basın",
    "Regards, Support Team": "Destek ekibi",
    "Best, Support Team": "Destek ekibi",
    "Thank you! Support Team": "Teşekkür ederiz. Destek ekibi",
    "Thanks for reaching out to us. We’d love your feedback on your recent support experience with ticket #{}.": (
        "Bize yazdığınız için teşekkür ederiz. #{} numaralı talepteki desteğimizi değerlendirir misiniz?"
    ),
    "Share Feedback": "Görüşünüzü yazın",
    "Thank you for reaching out to us. We've received your request and created a support ticket.": "Bize yazdığınız için teşekkür ederiz. Destek talebinizi açtık.",
    "Our team is reviewing it and will get back to you shortly.": "Ekibimiz talebinizi inceliyor. Size kısa sürede yanıt vereceğiz.",
    # Zamanlanmış rapor ve puan özeti
    "This report was generated on {}": "Rapor {} tarihinde hazırlandı.",
    "View report in your browser:": "Raporu tarayıcınızda açın:",
    "View report in your browser: {}": "Raporu tarayıcınızda açın: {}",
    "Edit Auto Email Report Settings: {}": "Bu e-postanın ayarları: {}",
    "Top Performer": "En çok puan alan",
    "Top Reviewer": "En çok puan veren",
    # CRM'in sabah özeti
    "Good morning": "Günaydın",
    "Good morning, {}": "Günaydın {}",
    "and {} more": "ve {} kayıt daha",
    "Open CRM Home": "CRM'i açın",
    "You can turn off this email in CRM under Settings, Profile.": "Bu e-postayı CRM ayarlarınızdan kapatabilirsiniz.",
    # ERPNext randevusu
    "Dear {},": "Merhaba {},",
    "Your email has been verified and your appointment has been confirmed for {}.": "E-posta adresiniz doğrulandı. Randevunuz kesinleşti: {}.",
    "We look forward to meeting you.": "Sizinle görüşmek için sabırsızlanıyoruz.",
    "This email was sent from {}": "",
    "A new appointment has been created for you with {}.": "Sizin için bir randevu açtık.",
    "Click on the link below to verify your email and confirm the appointment.": "Randevuyu kesinleştirmek için düğmeye basın.",
    "This link is valid for {} minutes.": "Bu bağlantı {} dakika geçerlidir.",
    "Verify Email": "Randevuyu onaylayın",
    "You can also copy-paste this link in your browser": "Düğme çalışmazsa bu bağlantıyı kullanın:",
}
# Bu cümleler yalnız Frappe'nin ve öteki uygulamaların hazır e-postalarında geçer. Bir tanesi varsa e-posta sistemden gelmiştir.
# "Message" ya da "Hello," gibi kısa cümleler kanıt sayılmaz, çünkü onları kişi de yazar.
IMZA_CUMLELERI = {
    "Login Verification Code from {}",
    "{} adresinden Giriş Doğrulama Kodu",
    "This link is valid for {} minutes.",
    "Security Alert: Your password has been changed.",
    "Your password has been changed and you might have been logged out of all systems. Please contact the Administrator for further assistance.",
    "Security Alert: Your account is being impersonated",
    "User {} has started an impersonation session as you. Reason provided: {}",
    "You have been invited to join Frappe CRM",
    "Please confirm your email address by clicking the button below:",
    "You have a new reply on this ticket",
    "Please visit the customer portal to reply to this message",
    "You have a new reply on the ticket #{}.",
    "Thanks for reaching out to us. We’d love your feedback on your recent support experience with ticket #{}.",
    "Thank you for reaching out to us. We've received your request and created a support ticket.",
    "You can turn off this email in CRM under Settings, Profile.",
    "Your email has been verified and your appointment has been confirmed for {}.",
    "Click on the link below to verify your email and confirm the appointment.",
    "New Message from Website Contact Page",
    "We've received your query!",
    "Failed to send email with subject: {}",
    "This report was generated on {}",
    "View report in your browser:",
    "View report in your browser: {}",
}

# Çeviri tabloları. Giriş akışının sayfaları kendi tablosunu buraya ekler (`crm/sayfa_kabugu.py`).
TABLOLAR = {"eposta": CUMLELER}


# --- Projenin markası ----------------------------------------------------------------


def projenin_markasi(proje: str | None) -> dict:
    """`proje` hazır logosu ve künyesi olan projenin kodudur. Yoksa `None` olur ve yalnız ad kullanılır."""
    if hazir_metin_var(proje):
        kod = metin_projesi(proje)
        return {"proje": kod, "ad": sablon.marka(kod), "ekran": proje}
    return {"proje": None, "ad": proje_adi(proje), "ekran": proje}


def kisinin_projesi(eposta: str | None) -> str | None:
    """Kişinin profilindeki proje. Profili yoksa `None` döner, varsayılan proje burada kullanılmaz."""
    adres = parseaddr(eposta or "")[1] or eposta
    return profil_projesi(frappe.db.get_value("User", {"email": adres}, "name")) if adres else None


def kaydin_projesi(tablo: str | None, ad: str | None) -> str | None:
    """E-postanın bağlı olduğu kaydın projesi."""
    if not tablo or not ad or not frappe.db.exists("DocType", tablo) or not frappe.get_meta(tablo).has_field("sp_proje"):
        return None
    return frappe.db.get_value(tablo, ad, "sp_proje") or None


def gizli_alicilar(doc) -> set[str]:
    """Gizli kopyayı alan adresler. Hesabın `always_bcc` ayarı her e-postaya bir adres ekler."""
    hesap = doc.get("email_account")
    # Alan veritabanında yoktur, yalnız yeni kayıtta bulunur. Bu yüzden hesabın ayarına da bakılır.
    return set(adresleri_ayir(doc.get("show_as_bcc")) + adresleri_ayir(frappe.db.get_value("Email Account", hesap, "always_bcc") if hesap else None))


def adresleri_ayir(yazi: str | None) -> list[str]:
    """Adresler küçük harfle. Kişinin adında virgül olabilir: `"Kaya, Ali" <ali@firma.com>`. Okunamayan adres boş metindir."""
    return [adres.lower() if "@" in adres else "" for _, adres in getaddresses([yazi])] if yazi and yazi.strip() else []


def epostanin_projesi(doc) -> str | None:
    """Sıra şöyledir: bağlı kayıt, gönderen, "Kime" alıcısı, varsayılan proje."""
    bilgi = {*adresleri_ayir(doc.get("show_as_cc")), *gizli_alicilar(doc)}
    alicilar = [r.recipient for r in doc.recipients if not bilgi.intersection(adresleri_ayir(r.recipient))]
    projeler = {p for p in map(kisinin_projesi, alicilar) if p}
    return (
        kaydin_projesi(doc.get("reference_doctype"), doc.get("reference_name"))
        or kisinin_projesi(doc.get("sender"))
        or profil_projesi(frappe.session.user)
        # Alıcılar ayrı projelerdeyse hiçbirinin markası öne geçmez.
        or (projeler.pop() if len(projeler) == 1 else None)
        or kullanicinin_projesi(None)
    )


def marka_bul(doc) -> dict:
    return projenin_markasi(epostanin_projesi(doc))


def sp_eposta_adi(kelime: str, alici: str | None = None) -> str:
    """Şablon işlevi. Örnek: `Segika hesabınız`. Projenin adı bilinmiyorsa `Hesabınız` döner."""
    return adli(f"[marka] {kelime}", projenin_markasi(profil_projesi(frappe.session.user) or kisinin_projesi(alici) or kullanicinin_projesi(None))["ad"])


# Frappe'nin hazır iş akışı eylemleri. Frappe'nin Türkçe dosyasında bu adlar yoktur.
EYLEM_ADLARI = {"Approve": "Onaylayın", "Reject": "Reddedin", "Review": "İnceleyin"}


def sp_eylem_adi(ad: str | None) -> str:
    """Şablon işlevi. İş akışı düğmesinin Türkçe adı. Ekibin kendi yazdığı ad değişmez."""
    return EYLEM_ADLARI.get(ad or "") or (frappe._(ad, lang="tr") if ad else "Devam edin")


def sp_eposta_girisi(alici: str | None = None) -> str:
    """Şablon işlevi. Kişinin sonraki girişlerde açacağı adres. Ekip projenin ekranına, ekip dışındaki kişi siteye girer."""
    kisi = frappe.db.get_value("User", {"email": alici}, ["name", "user_type"], as_dict=True) if alici else None
    proje = profil_projesi(kisi.name) if kisi else None
    if kisi and not proje and kisi.user_type == "Website User":
        return frappe.utils.get_url("/login")
    return f"{on_yuz_adresi(proje or profil_projesi(frappe.session.user) or kullanicinin_projesi(None))}/giris"


def adli(cumle: str, ad: str | None) -> str:
    """`[marka]` yerine projenin adını yazar. Ad yoksa sözcük düşer ve cümle büyük harfle başlar."""
    if "[marka]" not in cumle:
        return cumle
    sonuc = " ".join(cumle.replace("[marka]", ad or "").split())
    return sonuc[:1].replace("i", "İ").upper() + sonuc[1:]


def sp_eposta_suresi(saniye=None) -> str:
    """Şablon işlevi. Parola bağlantısının süresi. Örnek: `20 dakika`. Süre sınırı yoksa boş döner."""
    if saniye is None:
        saniye = frappe.db.get_single_value("System Settings", "reset_password_link_expiry_duration")
    saniye = int(saniye or 0)
    for birim, ad in ((86400, "gün"), (3600, "saat")):
        if saniye and saniye % birim == 0:
            return f"{saniye // birim} {ad}"
    return f"{max(saniye // 60, 1)} dakika" if saniye else ""


# --- Kuyruk kancası ------------------------------------------------------------------


def kuyruga_girerken(doc, method=None) -> None:
    """`Email Queue` kaydı yazılmadan önce çalışır. Hiçbir hata e-postayı durdurmaz: o zaman özgün ileti gider."""
    if not doc.message:
        return
    kabugu_koy(doc)
    try:
        ileti = iletiyi_coz(doc.message)[0]
        if resimleri_ekle(ileti, icerik_yaz):
            doc.message = ileti.as_string()
    except Exception:  # noqa: BLE001 - resim eklenemezse e-posta yine gitmelidir
        with suppress(Exception):
            frappe.log_error(title="E-posta resmi eklenemedi", message=frappe.get_traceback())


def kabugu_koy(doc) -> None:
    """İletiyi projenin kabuğuyla yeniden yazar."""
    ozgun = doc.message
    kisi = None
    try:
        kisi = kisinin_yazisi(doc)
        doc.message = iletiyi_duzenle(ozgun, kisi, lambda: marka_bul(doc), alici_cumlesi(doc))
        ayrilma_yolunu_kisalt(doc)
        return
    except Exception:  # noqa: BLE001 - kabuk çizilemezse davet ve giriş kodu yine gitmelidir
        doc.message = ozgun
        # İletide giriş anahtarı olabilir. Günlüğe yalnız hatanın yeri yazılır.
        with suppress(Exception):
            frappe.log_error(title="E-posta kabuğu çizilemedi", message=frappe.get_traceback())
    with suppress(Exception):
        doc.message = konuyu_duzelt(ozgun, kisi, doc)


def ayrilma_yolunu_kisalt(doc) -> None:
    """Frappe abonelik adresini gönderirken bu alandan kurar. Uzun işlev adı yerine kısa yol yazılır.

    Frappe 16 kişinin e-posta adresini yalnız kendi uzun yolunda şifreler. Bu yüzden şifreli değer burada hazırlanır.
    Değer tek kişiye aittir. Alıcı birden çoksa uzun yol kalır, çünkü kısa yolda kişinin adresi açık yazardı.
    """
    if kisalt(doc.get("unsubscribe_method") or "") != AYRILMA_YOLU or AYRILMA not in doc.message:
        return
    if doc.meta.has_field("unsubscribe_params"):
        if len(doc.recipients) != 1:
            return
        ekler = frappe.parse_json(doc.unsubscribe_params or "{}")
        doc.unsubscribe_params = frappe.as_json({**ekler, "email": "", "token": encrypt(doc.recipients[0].recipient)})
    doc.unsubscribe_method = AYRILMA_YOLU


def kisinin_yazisi(doc) -> str | None:
    """Kişinin yazdığı HTML. E-posta bir yazışmaya bağlı değilse `None` döner. Bültenin tamamı kişinindir."""
    if doc.get("reference_doctype") == "Newsletter":
        return iletiyi_coz(doc.message)[1].get_content()
    return (frappe.db.get_value("Communication", doc.communication, "content") or "") if doc.communication else None


def alici_cumlesi(doc) -> str:
    """Alıcıların alt bilgideki listesi. Frappe bu cümleyi yalnız İngilizce yazar, bu yüzden cümle burada kurulur."""
    if doc.get("expose_recipients") != "footer":
        return ""
    gizli = gizli_alicilar(doc)
    # Gizli alıcı bilinmiyorsa ya da adresi okunamıyorsa liste onu açığa çıkarabilir, bu yüzden hiç yazılmaz.
    if doc.get("show_as_bcc") is None or "" in gizli:
        return ""
    bilgi = [a for a in adresleri_ayir(doc.get("show_as_cc")) if a and a not in gizli]
    kime = [a for r in doc.recipients for a in adresleri_ayir(r.recipient) if a and a not in bilgi and a not in gizli]
    return f"Bu e-postayı alanlar: {', '.join([*kime, *bilgi])}"


def iletiyi_coz(ham: str) -> tuple:
    """İleti, HTML bölümü ve düz metin bölümü. Ek dosyalar gövde sayılmaz."""
    ileti = Parser(policy=SMTP.clone(refold_source="none")).parsestr(ham)
    bolumler = [p for p in ileti.walk() if not p.is_multipart() and p.get_content_disposition() != "attachment"]
    return ileti, *(next((p for p in bolumler if p.get_content_type() == tur), None) for tur in ("text/html", "text/plain"))


def iletiyi_duzenle(ham: str, kisi: str | None, markayi_bul, alicilar: str = "") -> str:
    """Hazır iletinin konusunu, HTML gövdesini ve düz metnini projenin kabuğuyla yeniden yazar.

    Kendi tasarımını taşıyan ileti olduğu gibi döner. Kişinin yazdığı e-postanın konusu ve metni değişmez.
    `kisi` kişinin yazdığı HTML'dir. Yazı bir hazır şablonun içindeyse yalnız şablonun kendi metni düzenlenir.
    """
    ileti, html_bolumu, metin_bolumu = iletiyi_coz(ham)
    if html_bolumu is None or "sp_gonderim" in str(ileti[KENDI_BASLIGI] or ""):
        return ham
    html = html_bolumu.get_content()
    kisi_yazdi = kisi is not None and not sablon_metni_mi(html, kisi)
    parca = ayikla(html, kisi_yazdi)
    if parca is None:
        return ham
    marka = markayi_bul()
    eski_konu = str(ileti["Subject"] or "")
    parca["kisi"] = kisi or ""
    parca["sistem"] = not kisi_yazdi and (parca["sistem"] or sistemden_mi(eski_konu, parca["govde"]))
    if kisi_yazdi:
        konu = eski_konu
    elif parca["konu"]:
        konu = adli(parca["konu"], marka["ad"])
    else:
        # Yazışmanın konusunu kişi yazar. Yalnız şablonun verdiği konu onun yerine geçer.
        konu = urun_adini_degistir(cevir(eski_konu, marka["ad"]), marka["ad"]) if parca["sistem"] and kisi is None else eski_konu
    if not kisi_yazdi:
        gondereni_duzelt(ileti, marka["ad"], parca["sistem"])
    yeni_html, yeni_metin = kabuga_koy(marka, konu, parca, kisi_yazdi, ayrilma=AYRILMA in html, alicilar=alicilar if ALICILAR in html else "")
    if metin_bolumu is not None:
        icerik_yaz(metin_bolumu, yeni_metin, "plain")
    icerik_yaz(html_bolumu, yeni_html, "html")
    if konu != eski_konu:
        konuyu_yaz(ileti, konu)
    return ileti.as_string()


def gondereni_duzelt(ileti, ad: str | None, sistem: bool) -> None:
    """Sistem e-postasında gönderen projedir. Öteki e-postada yalnız ürün adı taşıyan gönderen adı değişir. Adres aynı kalır."""
    kimden = str(ileti["From"] or "")
    for baslik in ("From", "Reply-To"):
        adresler = getattr(ileti[baslik], "addresses", ())
        # Yanıt adresinin adı, gönderenin eski adı ya da ürün adıysa değişir.
        yeni = [
            Address(ad or "", addr_spec=a.addr_spec)
            if a.addr_spec and (GONDEREN_URUNU.search(a.display_name) or (sistem and (baslik == "From" or str(a) == kimden)))
            else a
            for a in adresler
        ]
        if yeni != list(adresler):
            del ileti[baslik]
            ileti[baslik] = yeni


def sablon_metni_mi(html: str, kisi: str) -> bool:
    """Kişinin yazısı dışında hazır şablon metni var mı? Kişi eski bir e-postayı alıntıladıysa o metin sayılmaz."""
    if any(isaret in html and isaret not in kisi for isaret in (SABLON_ISARETI, "<!--sp-konu:")):
        return True
    return sistemden_mi("", html, cumleler(kisi))


def cumleler(html: str) -> set[str]:
    """Metindeki parçalar ve paragraflar, boşlukları sadeleşmiş olarak."""
    belge = BeautifulSoup(html, "html.parser")
    bloklar = [*belge.find_all(BLOKLAR), belge]
    return {_sade(y) for y in [*belge.find_all(string=True), *(b.get_text(" ") for b in bloklar if not b.find(BLOKLAR))]} - {""}


def konuyu_yaz(ileti, konu: str) -> None:
    del ileti["Subject"]
    ileti["Subject"] = konu


def konuyu_duzelt(ham: str, kisi: str | None, doc) -> str:
    """Kabuk çizilemediğinde yalnız şablonun kendi konusunu yazar. Şablon konu vermediyse ileti değişmez."""
    ileti, html_bolumu, _ = iletiyi_coz(ham)
    html = html_bolumu.get_content() if html_bolumu is not None else ""
    konu = sablonun_konusu(html) if kisi is None or sablon_metni_mi(html, kisi) else ""
    if not konu:
        return ham
    ad = marka_bul(doc)["ad"]
    konuyu_yaz(ileti, adli(konu, ad))
    gondereni_duzelt(ileti, ad, True)
    return ileti.as_string()


def sablonun_konusu(html: str) -> str:
    konu = re.search(r"<!--sp-konu:(.*?)-->", html, re.S)
    return sablon.t(BeautifulSoup(konu[1], "html.parser").get_text()) if konu else ""


def sistemden_mi(konu: str, govde: str, haric: set[str] = frozenset()) -> bool:
    """E-postada yalnız hazır e-postalarda geçen bir cümle var mı?"""
    sade = {_sade(konu), *cumleler(govde)} - haric
    return any(k.fullmatch(y) for k in imza_kaliplari() for y in sade)


def icerik_yaz(bolum, yazi: str, tur: str) -> None:
    """Frappe gönderirken yer tutucuları bu metinde arar. Bu yüzden gövde okunur biçimde kodlanır."""
    bolum.set_content(yazi, subtype=tur, charset="utf-8", cte="quoted-printable")


def ayikla(html: str, kisi_yazdi: bool = False) -> dict | None:
    """E-postanın konusu, başlığı, gövdesi ve hesabın alt yazısı. İletinin kendi tasarımı varsa `None` döner."""

    def arasi(ad: str) -> str:
        bulunan = re.search(rf"<!--sp-{ad}-->(.*?)<!--/sp-{ad}-->", html, re.S)
        return bulunan[1] if bulunan else ""

    if "<!--sp-govde-->" not in html:
        belge = BeautifulSoup(html, "html.parser")
        # Frappe'nin yeni bir kabı değilse bu, başkasının hazırladığı tam bir tasarımdır.
        if kisi_yazdi or not belge.select_one(YABANCI_KAP_IZI):
            return None
        for oge in belge.select(YABANCI_BOLUMLER):
            oge.decompose()
        # Kabın yerleşimi projenin kabuğunda gerekmez. Boyut ve zemin de onunla gider.
        for oge in belge.find_all(["table", "tr", "td", "div"], class_=True):
            for ad in ("style", "width", "height", "bgcolor", "align"):
                del oge[ad]
        return {"konu": "", "baslik": "", "govde": (belge.body or belge).decode_contents(), "alt": "", "sistem": True}
    govde = arasi("govde")
    konu = sablonun_konusu(govde)
    return {
        "konu": konu,
        "baslik": "" if konu and not kisi_yazdi else arasi("baslik"),
        "govde": govde,
        "alt": arasi("alt"),
        "sistem": bool(konu) or SABLON_ISARETI in govde,
    }


# --- Kabuk ---------------------------------------------------------------------------


def kabuga_koy(
    marka: dict, konu: str, parca: dict, kisi_yazdi: bool = False, ayrilma: bool = False, alicilar: str = ""
) -> tuple[str, str]:
    """Gövdeyi projenin kabuğuna koyar. Tam HTML belgesini ve düz metni döner."""
    g = {"proje": marka["proje"], "kisa": True}
    r = sablon.renkler(g)
    adresler = Adresler(marka["ekran"] if "ekran" in marka else marka["proje"])
    sistem = parca.get("sistem", False)
    ic = govdeyi_duzenle(parca["baslik"] + parca["govde"], r, marka["ad"], adresler, kisi_yazdi, sistem, parca.get("kisi", ""))
    alt = govdeyi_duzenle(parca["alt"], r, marka["ad"], adresler, kisi_yazdi, False) if parca["alt"].strip() else None
    if not kisi_yazdi:
        # Kişinin kendi yazdığı e-postadaki resim kişinindir, yerinde kalır.
        resmi_yaziya_cevir(ic, yedek="Resim")
    if alt:
        resmi_yaziya_cevir(alt)
    ust = sablon.logo_html(g) if marka["proje"] else sablon.kacis(marka["ad"] or "")
    kucuk = f"font-size:16px;line-height:25px;color:{r['soluk']}"
    satirlar = [
        sablon.satir(r, ust, f"font-size:20px;line-height:28px;font-weight:bold;color:{r['murekkep']};{sablon.LOGO_DOLGUSU + ' 4px' if marka['proje'] else 'padding:24px 24px 16px'};border-bottom:1px solid {r['cizgi']}")
        if ust
        else "",
        sablon.satir(r, ic.decode_contents(), f"{sablon.govde(r)};padding:24px 24px 12px"),
        sablon.satir(r, alt.decode_contents(), f"{kucuk};padding:0 24px 12px") if alt else "",
        sablon.iletisim_html(g) if marka["proje"] else "",
    ]
    if alicilar:
        satirlar.append(sablon.satir(r, sablon.kacis(alicilar), f"{kucuk};padding:0 24px 8px"))
    if ayrilma:
        bag = f'\n<a href="{AYRILMA}"\n style="color:{r["bag"]};text-decoration:underline">aboneliğinizi kapatın</a>'
        satirlar.append(sablon.satir(r, f"Bu e-postaları almak istemiyorsanız {bag}.", f"{kucuk};padding:0 24px 8px"))
    satirlar.append(sablon.satir(r, "", "padding:0 0 16px;font-size:16px;line-height:0"))
    html = (
        '<!doctype html>\n<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" '
        f'content="width=device-width, initial-scale=1"><title>{sablon.kacis(konu)}</title></head>'
        f'<body style="margin:0;padding:0;background-color:{r["zemin"]}">'
        f"{sablon.tablo(r, ''.join(satirlar))}</body></html>"
    )
    son = [duz_metin(ic, adresler), duz_metin(alt, adresler) if alt else "", "--\n" + iletisim_metni(marka) if iletisim_metni(marka) else ""]
    if alicilar:
        son.append(alicilar)
    if ayrilma:
        # Adres kendi satırındadır. Frappe gönderirken yerine kişinin kendi bağlantısını yazar.
        son.append(f"Bu e-postaları almak istemiyorsanız aboneliğinizi kapatın:\n{AYRILMA}")
    return html, "\n\n".join(b for b in son if b) + "\n"


def sistem_epostasi(alici: str, konu: str, govde: str) -> tuple[str, str]:
    """CRM'in kendi bildirimini projenin kabuğuna koyar. Mailgun yolu kuyruğu kullanmadığı için kabuk burada çizilir."""
    marka = projenin_markasi(kisinin_projesi(alici) or kullanicinin_projesi(None))
    return kabuga_koy(marka, konu, {"konu": konu, "baslik": "", "govde": govde, "alt": ""})


def iletisim_metni(marka: dict) -> str:
    if not marka["proje"]:
        return marka["ad"] or ""
    v = sablon.veri(marka["proje"])
    iletisim = v["iletisim"]
    satirlar = (marka["ad"], f"{v['site_adresi']}/", sablon.kunye(v), iletisim.get("telefon"), iletisim["eposta"])
    return "\n".join(dict.fromkeys(s for s in satirlar if s))


# --- Metin ---------------------------------------------------------------------------


def _sade(yazi: str) -> str:
    """Boşlukları ve kesme işaretini tek biçime getirir. Etiketler arasında kalan boşluk noktalamadan önce silinir."""
    yazi = " ".join(yazi.split()).replace("’", "'")
    return re.sub(r"\s+([.,:;)])", r"\1", re.sub(r"([#(])\s+", r"\1", yazi))


def _kaynak_kaliplari(kaynak: str) -> list[re.Pattern]:
    """Cümlenin aranan hâlleri. Frappe'nin kendi çevirisi de aranır, çünkü çeviriler yarım ve tutarsızdır."""
    sira_ = iter(range(9))
    numarali = re.sub(r"\{\}", lambda _: f"{{{next(sira_)}}}", kaynak)
    sonuc = []
    for aday in {kaynak, *(frappe._(k, lang="tr") for k in (kaynak, numarali))}:
        sira, parcalar = 0, []
        dilimler = re.split(r"(\{\d*\})", _sade(re.sub(r"<br\s*/?>", " ", aday)))
        for yer, p in enumerate(dilimler):
            if re.fullmatch(r"\{\d*\}", p):
                # Yan yana iki değerin ilki kaydın türüdür. Örnek: `CRM Lead Örnek Tekstil`.
                turu = yer + 1 < len(dilimler) and dilimler[yer + 1] == " "
                parcalar.append(f"(?P<g{p[1:-1] or sira}>{KAYIT_TURU if turu else '.+?'})")
                sira += 1
            else:
                parcalar.append(re.escape(p))
        with suppress(re.error):  # çeviride aynı yer iki kez geçebilir
            sonuc.append(re.compile("".join(parcalar), re.S))
    return sonuc


@lru_cache(maxsize=4)
def kaliplar(tablo: str) -> list[tuple[re.Pattern, str]]:
    return [(kalip, bizim) for kaynak, bizim in TABLOLAR[tablo].items() for kalip in _kaynak_kaliplari(kaynak)]


@lru_cache(maxsize=1)
def imza_kaliplari() -> list[re.Pattern]:
    return [kalip for kaynak in IMZA_CUMLELERI for kalip in _kaynak_kaliplari(kaynak)]


@lru_cache(maxsize=2048)
def cevir(yazi: str, marka: str | None, tablo: str = "eposta") -> str:
    """Hazır cümlenin Türkçesi. Tanınmayan yazı olduğu gibi döner."""
    sade = _sade(yazi)
    if not sade:
        return yazi
    if IMZA_KALIBI.fullmatch(sade):
        return ""
    for kalip, bizim in kaliplar(tablo):
        bulunan = kalip.fullmatch(sade)
        if bulunan:
            degerler = [bulunan.groupdict().get(f"g{i}") or "" for i in range(9)]
            return adli(bizim.format(*degerler) if re.search(r"\{\d*\}", bizim) else bizim, marka)
    return yazi


class Adresler:
    """Backend'in adresini müşterinin tanıdığı adrese çevirir. İki adres aynıysa hiçbir şey değişmez."""

    def __init__(self, proje: str | None):
        self.ekran = on_yuz_adresi(proje)
        # Projenin kodu gizli değildir. Parola sayfası çok projeli sitede doğru logoyu bu kodla bulur ve kodu sunucuda denetler.
        self.proje = proje if proje and cok_projeli_mi() else None
        # Bağlantı isteğin adresiyle ya da sitenin ayarındaki adresle kurulmuş olabilir.
        self.kokler = sorted({frappe.utils.get_url().rstrip("/"), frappe.utils.get_url(allow_header_override=False).rstrip("/")}, key=len, reverse=True)
        # Ekranın adresi isteği backend'e iletiyorsa geçiş sayfası gerekmez. E-posta beklerken ağ isteği yapılmaz, saklı yanıt okunur.
        ayri = ayri_adres_mi(proje) and sakli_backend_adresi(proje) in self.kokler
        self.gizliler = [k for k in self.kokler if ayri and not self.ekran.startswith(k)]
        self.siteler = [urlsplit(k).netloc for k in self.gizliler]

    def _yol(self, adres: str, kokler: list[str]) -> tuple[str, str] | None:
        for kok in kokler:
            if adres.startswith(kok) and adres[len(kok) : len(kok) + 1] in ("", "/", "?", "#"):
                return kok, adres[len(kok) :]
        return None

    def bag(self, adres: str) -> str:
        """HTML'deki bağlantı. CRM kaydı kendi ekranını açar. Parola anahtarı `#` işaretinden sonraya geçer."""
        parca = self._yol(adres, self.kokler)
        if not parca:
            return adres
        kok, yol = parca
        kayit = re.fullmatch(r"/(?:app|desk)/([\w-]+)/([^/?#]+)", yol)
        if kayit and kayit[1] in KAYIT_TURLERI:
            tablo, sayfa = KAYIT_TURLERI[kayit[1]]
            kod = frappe.db.get_value(tablo, unquote(kayit[2]), "sp_kod")
            if kod:
                return f"{self.ekran}/crm/{sayfa}/{kod}"
        if yol.startswith(f"{PAROLA_YOLU}?"):
            sorgu = f"?proje={self.proje}" if self.proje else ""
            return f"{kok}{PAROLA_YOLU}{sorgu}#{yol[len(PAROLA_YOLU) + 1 :]}"
        # İşlevin uzun adında ürünün adı yazar. Kısa yolu sunucunun kendisi açar (`crm/kisa_yol.py`).
        return f"{kok}{kisalt(yol)}"

    def metin(self, adres: str) -> str:
        """Düz metinde görünen adres. Backend'in alan adı yerine ekranın geçiş sayfası yazar."""
        parca = self._yol(adres, self.gizliler)
        if not parca:
            return adres
        yol = kisalt(parca[1] or "/")
        if yol.startswith(PAROLA_YOLU):
            # Bazı e-posta uygulamaları ikinci `#` işaretinde bağlantıyı keser. Geçiş sayfası anahtarı geri taşır.
            yol = yol.replace("#", "&" if "?" in yol else "?", 1)
        if yol.startswith(YONTEM_YOLU):
            yol = KISA_YONTEM_YOLU + yol[len(YONTEM_YOLU) :]
        return f"{self.ekran}{GECIS_YOLU}#{yol}"

    def yazi(self, yazi: str) -> str:
        """Görünen cümledeki backend adresi."""
        for kok, site in zip(self.gizliler, self.siteler, strict=True):
            if site in yazi:
                yazi = re.sub(rf"{re.escape(kok)}[^\s<>\"']*", lambda m: self.metin(m[0]), yazi)
                # E-posta adresinin alan adı değişmez. Değişirse yazı yanlış kişiye gider.
                yazi = re.sub(rf"(?<![@\w.-]){re.escape(site)}", lambda _: urlsplit(self.ekran).netloc, yazi)
        return yazi


def ayri_adres_mi(proje: str | None) -> bool:
    """Ekranın adresi site ayarında yazıyor mu? Yazmıyorsa ekran ile backend aynı adrestedir."""
    ayar = frappe.conf.get(ON_YUZ_AYARI)
    return bool(ayar.get(proje) if isinstance(ayar, dict) else ayar)


# --- Gövde ---------------------------------------------------------------------------


def _stil(oge) -> dict[str, str]:
    parcalar = (p.split(":", 1) for p in (oge.get("style") or "").split(";") if ":" in p)
    return {ad.strip().lower(): deger.replace("!important", "").strip() for ad, deger in parcalar}


def _boyut(deger: str) -> str:
    """16 pikselden küçük yazı 16 piksele çıkar."""
    sayi = re.fullmatch(r"(\d+(?:\.\d+)?|\.\d+)(px|pt|em|rem|%)?", deger)
    if not sayi:
        # Sayıya benzeyen bozuk değer ve "small" gibi küçük boyutlar.
        return "16px" if "small" in deger or re.match(r"[\d.]", deger) else deger
    piksel = float(sayi[1]) * {"pt": 4 / 3, "em": 16, "rem": 16, "%": 0.16}.get(sayi[2] or "px", 1)
    return deger if piksel >= 16 else "16px"


def govdeyi_duzenle(html: str, r: dict, marka: str | None, adresler: Adresler, kisi_yazdi: bool, sistem: bool, kisi: str = "") -> BeautifulSoup:
    """Gövdeyi projenin yazı düzenine çevirir. Kişinin yazdığı e-postada metne ve biçime dokunulmaz."""
    belge = BeautifulSoup(html, "html.parser")
    for yorum in belge.find_all(string=lambda s: isinstance(s, Comment)):
        yorum.extract()
    for oge in belge.find_all(["script", "style", "link", "meta", "title"]):
        oge.decompose()
    if kisi_yazdi:
        return belge
    for a in belge.find_all("a", href=True):
        a["href"] = adresler.bag(a["href"].strip())
    if sistem:
        # Frappe'nin logosu ve kendi sitesine giden bağlantısı. Başkasının metnindeki bağlantı silinmez.
        for oge in belge.find_all(["a", "img"]):
            adres = "" if oge.decomposed or _alintida(oge) else oge.get("href") or oge.get("src") or ""
            if YABANCI_ADRES.search(adres) and adres not in unescape(kisi):
                oge.decompose()
        cumleleri_cevir(belge, marka, haric=cumleler(kisi))
        kalan_urun_adlari(belge, marka, cumleler(kisi))
    for yazi in belge.find_all(string=True):
        if any(site in yazi for site in adresler.siteler):
            icinde = yazi.find_parent("a")
            yazi.replace_with("Bağlantıyı açın" if icinde and yazi.strip().startswith("http") else adresler.yazi(str(yazi)))
    for oge in belge.find_all(True):
        _bicimle(oge, r)
    _boslari_at(belge)
    for alinti in belge.find_all("blockquote"):
        # Kutunun son paragrafı altta fazladan boşluk bırakmasın.
        if alinti.find_all("p"):
            alinti.find_all("p")[-1]["style"] = "margin:0"
    return belge


def resmi_yaziya_cevir(belge: BeautifulSoup, yedek: str = "") -> None:
    """Dışarıdan yüklenen resmin yerine açıklamasını yazar. Resim yüklenseydi alıcı uyarı görürdü.

    E-postanın kendi içindeki resim (`data:`) ve ek olarak giden resim (`cid:`, `embed`) kalır.
    Açıklaması olmayan resmin yerine `yedek` yazılır. Alıcı orada bir resim olduğunu böyle anlar.
    """
    for oge in belge.find_all(["img", "image", "picture", "source", "video", "audio", "iframe", "object", "embed"]):
        icinde = str(oge.get("src") or "").startswith(("cid:", "data:image/png;base64,")) or oge.has_attr("embed")
        if not oge.decomposed and not icinde:
            resim = oge.find("img") or oge
            # Bir piksellik resim okundu işaretidir. `alt=""` ise süs demektir.
            sessiz = resim.name != "img" or resim.has_attr("alt") or "1" in (resim.get("width"), resim.get("height"))
            oge.replace_with(resim.get("alt") or oge.get_text(" ", strip=True) or ("" if sessiz else yedek))
    for oge in belge.find_all(True):
        for ad in ("background", "srcset", "poster") if oge.name == "img" else ("background", "src", "srcset", "poster"):
            del oge[ad]
        if "url(" in (oge.get("style") or ""):
            oge["style"] = ";".join(p for p in oge["style"].split(";") if "url(" not in p)


def cumleleri_cevir(belge: BeautifulSoup, marka: str | None, tablo: str = "eposta", haric: set[str] = frozenset()) -> None:
    """Hazır cümleleri çevirir. Alıntı kutusundaki yazı, rapor hücresi ve `haric` cümleleri değişmez."""
    # Bazı e-postalarda hiç paragraf yoktur. O zaman gövdenin kendisi bir bloktur.
    for blok in [*reversed(belge.find_all(BLOKLAR)), belge]:
        # İçinde bağlantı ya da başka blok olan öğe parça parça çevrilir.
        if blok.find(["a", "form", "table", "img", *BLOKLAR]) or _veri_mi(blok):
            continue
        eski = _sade(blok.get_text(" "))
        yeni = cevir(eski, marka, tablo)
        if yeni != eski and eski not in haric:
            blok.clear()
            blok.append(NavigableString(yeni))
    for yazi in belge.find_all(string=True):
        sade = _sade(yazi)
        yeni = cevir(sade, marka, tablo)
        if sade and yeni != sade and sade not in haric and not _veri_mi(yazi):
            # Yandaki sözcüğe yapışmasın diye metnin kenar boşlukları korunur.
            bas, son = str(yazi)[:1].isspace(), str(yazi)[-1:].isspace()
            yazi.replace_with(NavigableString(f"{' ' if bas else ''}{yeni}{' ' if son else ''}"))


def urun_adini_degistir(yazi: str, marka: str | None, cumle: str | None = None) -> str:
    """İngilizce sistem cümlesindeki ürün adının yerine projenin adını yazar. Türkçe yazı ve kaydın adı değişmez."""
    cumle = _sade(cumle or yazi)
    ingilizce = {s.lower() for s in INGILIZCE_SOZCUK.findall(cumle)}
    if not URUN_ADI.search(yazi) or not ingilizce or (len(ingilizce) < 2 and TURKCE_HARF.search(cumle)):
        return yazi
    yeni = URUN_ADI.sub(marka or "", yazi)
    return yeni if marka else re.sub(r" {2,}| (?=[.,!?])", lambda b: " " if len(b[0]) > 1 else "", yeni)


def kalan_urun_adlari(belge: BeautifulSoup, marka: str | None, haric: set[str]) -> None:
    """Çeviri listesinde olmayan sistem cümlesi için son temizlik. Alıntıya, rapor hücresine ve kişinin yazısına dokunmaz."""
    for yazi in belge.find_all(string=URUN_ADI):
        blok = yazi.find_parent(BLOKLAR)
        cumle = blok.get_text(" ") if blok else str(yazi)
        if _veri_mi(yazi) or _sade(yazi) in haric or _sade(cumle) in haric:
            continue
        yazi.replace_with(NavigableString(urun_adini_degistir(str(yazi), marka, cumle)))


def _alintida(oge) -> bool:
    return getattr(oge, "name", None) == "blockquote" or oge.find_parent("blockquote") is not None


def _veri_mi(oge) -> bool:
    """Alıntı ya da rapor tablosunun gövde hücresi mi? Oradaki yazı kaydın ya da kişinindir."""
    hucre = oge if getattr(oge, "name", None) == "td" else oge.find_parent("td")
    return _alintida(oge) or (hucre is not None and hucre.find_parent("table", class_="table") is not None)


def _bicimle(oge, r: dict) -> None:
    siniflar = set(oge.get("class") or [])
    ustteki = set((oge.parent.get("class") if oge.parent else None) or [])
    ad, stil = oge.name, _stil(oge)
    if ad == "a" and (siniflar & {"btn", "email-btn"} or "button" in ustteki or "background-color" in stil):
        stil = dict(p.split(":", 1) for p in sablon.dugme_stili(r).split(";"))
    elif ad == "a":
        stil = {**stil, "color": r["bag"], "text-decoration": "underline"}
        stil.pop("font-weight", None)
    elif ad in ("h1", "h2", "h3", "h4"):
        boyut, satir = ("22px", "30px") if ad == "h1" else ("18px", "26px")
        stil = {"margin": "0 0 12px", "font-size": boyut, "line-height": satir, "font-weight": "bold", "color": r["murekkep"]}
    elif "email-code" in siniflar:
        stil = {
            "margin": "4px 0 16px", "padding": "16px 20px", "background-color": r["nane"], "color": r["murekkep"],
            "font-size": "28px", "line-height": "36px", "font-weight": "bold", "letter-spacing": "4px",
        }
    elif ad == "blockquote":
        stil = {"margin": "0 0 16px", "padding": "12px 20px", "background-color": r["kart"]}
    elif ad == "p":
        stil = {"margin": "0 0 12px", **{k: d for k, d in stil.items() if k in ("text-align", "font-weight")}}
    elif siniflar:
        # Sınıfın görünümü Frappe'nindir. Yalnız hizalama kalır.
        stil = {k: d for k, d in stil.items() if k == "text-align"}
        if siniflar & {"more-info", "text-muted", "email-ignore"}:
            stil["color"] = r["soluk"]
    if ad in ("td", "th"):
        stil = {**stil, **dict([r["yazi"].split(":", 1)]), "font-size": "16px", "line-height": "24px"}
        if oge.find_parent("table", class_="table"):
            stil |= {"padding": "8px", "border-bottom": f"1px solid {r['cizgi']}", "text-align": stil.get("text-align", "left")}
    if "font-size" in stil:
        stil["font-size"] = _boyut(stil["font-size"])
    if ad not in ("td", "th", "a"):
        stil.pop("font-family", None)
    # Renkli kenar çizgisi projenin tasarımında yoktur.
    stil = {k: d for k, d in stil.items() if not k.startswith(("border-left", "border-right"))}
    if ad == "img":
        stil |= {"max-width": "100%", "height": "auto"}
    oge["style"] = ";".join(f"{k}:{d}" for k, d in stil.items())
    if not oge["style"]:
        del oge["style"]
    if ad == "small":
        oge.name = "span"


def _boslari_at(belge: BeautifulSoup) -> None:
    """Metni kalmayan paragraf ve başlıklar e-postada boş satır bırakmasın. Sınıflar en son silinir."""
    for oge in reversed(belge.find_all(["p", "h1", "h2", "h3", "h4", "div", "span", "li", "ul", "b", "strong"])):
        if not oge.get_text(strip=True) and not oge.find(["img", "a", "table"]):
            oge.decompose()
    for oge in belge.find_all(class_=True):
        del oge["class"]


def duz_metin(belge: BeautifulSoup, adresler: Adresler) -> str:
    """Gövdenin düz metni. Her paragraf ayrı durur, bağlantının adresi yazısının altındadır."""
    parcalar: list[str] = []

    def gez(oge) -> None:
        for alt in oge.children:
            if isinstance(alt, NavigableString):
                sabit = alt.find_parent("pre") or alt.find_parent(style=SABIT_YAZI)
                parcalar.append(str(alt) if sabit else re.sub(r"\s+", " ", str(alt)))
            elif alt.name == "br":
                parcalar.append("\n")
            elif alt.name == "a":
                yazi, adres = " ".join(alt.get_text(" ").split()), alt.get("href") or ""
                if not adres.startswith("http"):
                    parcalar.append(yazi)
                elif yazi.startswith("http") or not yazi:
                    parcalar.append(adresler.metin(adres))
                else:
                    parcalar.append(f"{yazi}:\n{adresler.metin(adres)}\n")
            elif alt.name in (*BLOKLAR, "table", "tr", "ul", "ol"):
                hucre = alt.name in ("td", "th")
                parcalar.append(" " if hucre else "\n\n" if alt.name not in ("tr", "li") else "\n")
                if alt.name == "li":
                    parcalar.append(f"{len(alt.find_previous_siblings('li')) + 1}. " if alt.parent.name == "ol" else "- ")
                gez(alt)
                parcalar.append(" " if hucre else "\n\n" if alt.name not in ("tr", "li") else "\n")
            else:
                gez(alt)

    gez(belge)
    yazi = "\n".join(" ".join(s.split()) for s in "".join(parcalar).split("\n"))
    # Maddenin içindeki paragraf işaretin yanında başlar.
    yazi = re.sub(r"^(-|\d+\.)\n+(?=\S)", r"\1 ", yazi, flags=re.M)
    return re.sub(r"\n{3,}", "\n\n", yazi).strip()
