"""`/third_party_apps`. Kişi hesabına bağladığı uygulamaları görür ve iznini kaldırır.

Listeyi Frappe hazırlar. İzni Frappe'nin kendi `delete_client` ucu kaldırır. O uç yalnız oturumdaki kişinin iznini siler.
"""

import frappe
from babel.dates import format_date
from frappe.www.third_party_apps import get_context as frappe_listesi

from sales_partner_core.crm.sayfa_kabugu import projeye_yonlendir

no_cache = 1


def get_context(context):
    if frappe.session.user == "Guest":
        projeye_yonlendir("profil")
    frappe_listesi(context)
    for uygulama in context.apps:
        uygulama["tarih"] = format_date(uygulama["creation"], "d MMMM y", locale="tr") if uygulama["creation"] else ""
    context.csrf = frappe.sessions.get_csrf_token()
    return context
