"""Google ve Microsoft izin sayfasından dönüş.

Frappe'nin dönüş ucu yalnız başarılı dönüşü karşılar. Kullanıcı izin vermeden dönerse ham bir hata sayfası açılır.
Bu işlev aynı adresi karşılar. Başarılı dönüşü Frappe'ye bırakır. Öteki dönüşlerde kullanıcıyı bağlantılar ekranına
gönderir ve nedeni adrese yazar. Ekran nedeni yalın bir cümleyle söyler.

Adres yalnız kullanıcının kendi `Token Cache` kaydından okunur. O değeri `baglanti.baslat` denetleyerek yazmıştır.
Sağlayıcının gönderdiği hata metni ekrana taşınmaz.
"""

import hmac
from urllib.parse import urlencode

import frappe
from frappe.integrations.doctype.connected_app import connected_app

from sales_partner_core.crm import baglanti

NEDEN_ALANI = "baglanti_sonucu"
TAMAM, IZIN_YOK, IZIN_EKSIK = "tamam", "izin-verilmedi", "izin-eksik"
YONETICI_ONAYI, HATA = "yonetici-onayi", "baglanamadi"
# Microsoft'un "şirket yöneticisi onaylamalı" kodları.
YONETICI_KODLARI = ("AADSTS65001", "AADSTS90094", "AADSTS900941")


@frappe.whitelist(methods=["GET"], allow_guest=True)
def donus(code: str | None = None, state: str | None = None):
    kayit = _baslayan_baglanti(state)
    if not kayit:
        # Oturum yoktur, bağlantı bu uygulamanın değildir ya da dönüş bu kullanıcının başlattığı istek değildir.
        return connected_app.callback(code=code, state=state)
    if not code:
        return _ekrana_don(kayit, _neden())
    if _izin_eksik(kayit.uygulama):
        return _ekrana_don(kayit, IZIN_EKSIK)
    try:
        connected_app.callback(code=code, state=state)
    except Exception:
        # Bilerek geniş yakalama: belirteci sağlayıcı verir. Kullanıcı ekranına döner, ayrıntı hata kaydına yazılır.
        iz = frappe.get_traceback()
        frappe.db.rollback()
        frappe.clear_messages()
        frappe.log_error(title="Hesap bağlanamadı", message=f"Tür: {kayit.tur}\n\n{iz}")
        frappe.db.commit()
        return _ekrana_don(kayit, HATA)
    return _ekrana_don(kayit, TAMAM)


def _baslayan_baglanti(state: str | None):
    parcalar = frappe.request.path.strip("/").split("/") if frappe.request else []
    if frappe.session.user == "Guest" or not state or len(parcalar) != 4:
        return None
    tur = baglanti._uygulamanin_turu(parcalar[3], frappe.session.user)
    if not tur:
        return None
    alanlar = ["name", "state", "success_uri"]
    kayit = frappe.db.get_value("Token Cache", f"{parcalar[3]}-{frappe.session.user}", alanlar, as_dict=True)
    if not kayit or not kayit.success_uri or not hmac.compare_digest(str(kayit.state or ""), str(state)):
        return None
    kayit.tur, kayit.uygulama = tur, parcalar[3]
    return kayit


def _izin_eksik(uygulama: str) -> bool:
    """Google her izni ayrı bir kutuyla sorar. Kullanıcı kutuyu boş bırakırsa hesap bağlanır ama eşitleme çalışmaz.

    Google verilen izinleri dönüş adresine yazar. Microsoft yazmaz, orada izinler bir bütündür.
    """
    verilen = str(frappe.form_dict.get("scope") or "").split()
    istenen = frappe.get_all("OAuth Scope", filters={"parent": uygulama, "parenttype": "Connected App"}, pluck="scope")
    return bool(verilen) and any(s.startswith("https://www.googleapis.com/auth/") and s not in verilen for s in istenen)


def _neden() -> str:
    aciklama = str(frappe.form_dict.get("error_description") or "")
    if any(kod in aciklama for kod in YONETICI_KODLARI):
        return YONETICI_ONAYI
    return IZIN_YOK if frappe.form_dict.get("error") in (None, "access_denied", "consent_required") else HATA


def _ekrana_don(kayit, neden: str) -> None:
    ayrac = "&" if "?" in kayit.success_uri else "?"
    frappe.local.response["type"] = "redirect"
    frappe.local.response["location"] = f"{kayit.success_uri}{ayrac}{urlencode({NEDEN_ALANI: neden, 'tur': kayit.tur})}"
