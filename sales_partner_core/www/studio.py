"""`/studio`. Yönetici sayfayı Frappe'deki hâliyle açar. Misafir ve ekip dışındaki kişi ürünün adını görmeden yönlenir."""

import frappe

from sales_partner_core.crm.sayfa_kabugu import projeye_yonlendir

no_cache = 1


def get_context(context):
    if frappe.session.user == "Guest" or frappe.get_cached_value("User", frappe.session.user, "user_type") != "System User":
        projeye_yonlendir("giris")
    try:
        from frappe.www.studio import get_context as frappe_studyosu
    except ImportError:
        # Frappe 15'te bu sayfa yoktur.
        raise frappe.PageDoesNotExistError from None
    return frappe_studyosu(context)
