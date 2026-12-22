import frappe
from frappe import _
from frappe.model.document import Document


class SPCRMDenetim(Document):
    """CRM denetim kaydı. Kayıt yalnız eklenir. Kayıt değiştirilemez ve silinemez."""

    def validate(self):
        if not self.is_new():
            frappe.throw(_("Bu kayıt değiştirilemez. Kayıt yalnız eklenir."))

    def on_trash(self):
        frappe.throw(_("Bu kayıt silinemez. Kayıt yalnız eklenir."))
