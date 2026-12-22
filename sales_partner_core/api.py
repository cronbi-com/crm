"""Frappe yöntem adresleri: `/api/method/sales_partner_core.api.<ad>`.

Bu adresler REST yollarıyla aynı işi yapar ve aynı gövdeyi döner.
Gövde `{message: ...}` zarfına girmez. Asıl kullanılan yol REST yoludur.
"""

import frappe

from sales_partner_core import rest

HEPSI = ["GET", "POST", "PATCH", "PUT", "DELETE"]


@frappe.whitelist(allow_guest=True, methods=["GET"])
def oturum():
    return rest.calistir(rest.oturum_getir)


@frappe.whitelist(allow_guest=True, methods=["POST"])
def calisma_baslat(**_):
    return rest.calistir(rest.calisma_baslat)


@frappe.whitelist(allow_guest=True, methods=["GET"])
def calisma_olaylari(kod: str, sonra=None, **_):
    return rest.calistir(lambda: rest.calisma_olaylari(kod))


@frappe.whitelist(allow_guest=True, methods=["POST"])
def calisma_iptal(kod: str, **_):
    return rest.calistir(lambda: rest.calisma_iptal(kod))


@frappe.whitelist(allow_guest=True, methods=["POST"])
def taslak_hazirla(**_):
    return rest.calistir(rest.taslak_hazirla)


@frappe.whitelist(allow_guest=True, methods=["GET"])
def taslak_getir(kimlik: str, **_):
    return rest.calistir(lambda: rest.taslak_getir(kimlik))


@frappe.whitelist(allow_guest=True, methods=["POST"])
def taslak_reddet(kimlik: str, **_):
    return rest.calistir(lambda: rest.taslak_reddet(kimlik))


@frappe.whitelist(allow_guest=True, methods=["GET"])
def yetkiler(ekran=None, **_):
    return rest.calistir(rest.yetkiler_getir)


@frappe.whitelist(allow_guest=True, methods=["GET"])
def kararlar(**_):
    return rest.calistir(rest.kararlari_getir)


@frappe.whitelist(allow_guest=True, methods=["PATCH", "POST"])
def karar_ver(**_):
    return rest.calistir(rest.karar_ver)
