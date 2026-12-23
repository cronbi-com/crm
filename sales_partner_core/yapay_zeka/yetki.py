"""Yapay zekâ ayarlarını kimin yönettiği.

Proje sahibinin sözü "süper admin"dir. Bu sitede karşılığı Frappe'nin sistem yöneticisidir:
`System Manager` rolü ve `Administrator` hesabı. iStoc panelindeki en katı denetim de aynı iki koşula bakar:
`tradehub_core/listing_purge/preview.py` dosyasındaki `require_superadmin` işlevi.
`Marketplace Admin` ve `Platform Admin` rolleri platform işletmecisidir, süper admin değildir. Bu roller ayarı göremez.

Denetim `frappe.only_for` ile yapılmaz. O işlev testte hiçbir şeyi denetlemez.
"""

import frappe

from sales_partner_core.baglam import ApiHatasi, oturum_yok

YONETICI_ROLU = "System Manager"
YALNIZ_YONETICI = "Bu ekranı yalnız sistem yöneticisi açabilir."


def super_yonetici_mi(kullanici: str | None = None) -> bool:
    kullanici = kullanici or frappe.session.user
    if not kullanici or kullanici == "Guest":
        return False
    return kullanici == "Administrator" or YONETICI_ROLU in frappe.get_roles(kullanici)


def super_yonetici_sart() -> str:
    """Oturum yoksa 401, sistem yöneticisi değilse 403 verir. Kullanıcıyı döner."""
    kullanici = frappe.session.user
    if not kullanici or kullanici == "Guest":
        raise oturum_yok()
    if not super_yonetici_mi(kullanici):
        raise ApiHatasi(403, "yetki-yok", YALNIZ_YONETICI)
    return kullanici
