"""`/me` ve `/profile`. Ekibin hesap sayfası projenin ekranındadır. Ekip dışındaki kişi buradaki kısa sayfayı görür."""

import frappe

from sales_partner_core.crm.sayfa_kabugu import projeye_yonlendir, uye_mi

no_cache = 1


def get_context(context):
    if not uye_mi():
        projeye_yonlendir("profil")
    context.update({"eposta": frappe.session.user, "destek": "helpdesk" in frappe.get_installed_apps()})
    return context
