import frappe
from frappe.model.document import Document


class SPDenetimKaydi(Document):
    """Bu kayıt yalnız eklenir. Kayıt değiştirilemez ve silinemez."""

    def validate(self):
        if not self.is_new():
            frappe.throw("Bu kayıt değiştirilemez. Kayıt yalnız eklenir.")

    def on_trash(self):
        frappe.throw("Bu kayıt silinemez. Kayıt yalnız eklenir.")
