"""E-postadaki işlev adreslerinin kısa yolu: `/baglanti/<ad>`.

Frappe bazı bağlantılara kendi işlevinin uzun adını yazar. Örnek: `/api/method/frappe.www.login.login_via_key?key=...`.
Müşteri bu adı e-postada görmemelidir. E-posta kısa yolu taşır. Bu sınıf kısa yolu asıl adrese yönlendirir.

Güvenlik kuralları:
- Yalnız `KISA_YOLLAR` listesindeki adlar açılır. Listede olmayan ad 404 alır.
- Hedef hep aynı sitedeki bir işlevdir. Adresten hedef okunmaz, bu yüzden başka siteye yönlendirme yapılamaz.
- Sorgu dizesi harfi harfine taşınır, çünkü Frappe imzayı o dizeyle denetler.
- Kısa yol yetki vermez. Oturumu, imzayı ve izni asıl adres denetler.
- Sorguda anahtar olabilir. Yanıt saklanmaz, başka siteye adresini söylemez. Burada günlük yazılmaz.
"""

import frappe
from werkzeug.wrappers import Response

KISA_KOK = "/baglanti/"
YONTEM_KOKU = "/api/method/"
KISA_YOLLAR = {
    "giris": "frappe.www.login.login_via_key",
    "davet": "frappe.core.api.user_invitation.accept_invitation",
    "onay": "frappe.workflow.doctype.workflow_action.workflow_action.apply_action",
    "ayril": "frappe.email.queue.unsubscribe",
    "bilgilerim": "frappe.utils.file_manager.download_file",
    "hesap-silme": "frappe.website.doctype.personal_data_deletion_request.personal_data_deletion_request.confirm_deletion",
}
_ADLAR = {f"{YONTEM_KOKU}{islev}": f"{KISA_KOK}{ad}" for ad, islev in KISA_YOLLAR.items()}
AYRILMA_YOLU = f"{KISA_KOK}ayril"


def kisalt(yol: str) -> str:
    """Listedeki işlevin yolunu kısaltır. Öteki yollar olduğu gibi döner."""
    kok, isaret, sorgu = yol.partition("?")
    return f"{_ADLAR.get(kok, kok)}{isaret}{sorgu}"


class KisaYol:
    """Frappe'nin `page_renderer` kancası. Her sayfa isteğinde önce `can_render` sorulur."""

    def __init__(self, path: str, http_status_code: int | None = None):
        adres = f"/{path or ''}"
        self.islev = KISA_YOLLAR.get(adres[len(KISA_KOK) :]) if adres.startswith(KISA_KOK) else None

    def can_render(self) -> bool:
        return bool(self.islev) and frappe.request.method in ("GET", "HEAD")

    def render(self) -> Response:
        sorgu = frappe.request.query_string.decode("latin-1")
        return Response(
            status=302,
            headers={
                "Location": f"{YONTEM_KOKU}{self.islev}{'?' if sorgu else ''}{sorgu}",
                "Cache-Control": "no-store",
                "Referrer-Policy": "no-referrer",
                "X-Robots-Tag": "noindex",
            },
        )
