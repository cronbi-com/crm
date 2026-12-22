"""Kayıt kodları. Sözleşmedeki `kod` alanı Frappe kaydının `sp_kod` alanıdır.

Frappe CRM kayıt adları tabloya göre değişir. Kişinin ve kurumun adı serbest metindir.
Bu yüzden her kayda kısa ve değişmeyen bir kod verilir. Örnek: ADY-0001.
Kodu `before_insert` kancası verir. Böylece Frappe CRM ekranından açılan kayıt da kod alır.
"""

import frappe
from frappe.model.naming import make_autoname

from sales_partner_core.crm.sabitler import KOD_ONEKLERI


def kod_gerekli(doc) -> bool:
    """Kullanıcı hesabının kendi kişi kartı CRM kişisi sayılmaz. O karta kod verilmez."""
    if not doc.meta.has_field("sp_kod"):
        return False
    return not (doc.doctype == "Contact" and doc.get("user"))


def kod_ver(doc, method=None) -> None:
    """`doc_events` kancası. Kodu boş olan yeni kayda sıradaki kodu verir."""
    if doc.doctype in KOD_ONEKLERI and kod_gerekli(doc) and not doc.get("sp_kod"):
        doc.sp_kod = make_autoname(f"{KOD_ONEKLERI[doc.doctype]}-.####")


def belge_adi(tablo: str, kod) -> str | None:
    """Kodun Frappe kayıt adını bulur. Yetkiyi denetlemez. Yetkiyi çağıran denetler."""
    if not isinstance(kod, str) or not kod:
        return None
    return frappe.db.get_value(tablo, {"sp_kod": kod}, "name")
