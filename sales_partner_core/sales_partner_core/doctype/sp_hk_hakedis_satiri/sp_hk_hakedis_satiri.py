import frappe
from frappe.model.document import Document


class SPHKHakedisSatiri(Document):
    """Hakediş defterinin satırı. Kapanan ayın satırı değişmez ve silinmez.

    Açık ayın satırı yeni ödeme gelince yeniden hesaplanır. Kesinleşen satır değişmez.
    Düzeltme yeni satırla yapılır. Hata ters kayıtla geri alınır.
    """

    def validate(self):
        if not self.is_new() and frappe.db.get_value(self.doctype, self.name, "kesin"):
            frappe.throw("Bu satır kesinleşti. Satır değiştirilemez.")

    def on_trash(self):
        if self.kesin:
            frappe.throw("Bu satır kesinleşti. Satır silinemez.")
