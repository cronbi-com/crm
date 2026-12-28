import frappe
from frappe.model.document import Document


class SPCRMAnlikAnahtar(Document):
    """Anlık bildirimi imzalayan anahtar."""

    def get_password(self, fieldname="password", raise_exception=True):
        """Gizli değer hiçbir ekrana çıkmaz. Frappe'nin `frappe.client.get_password` ucu bu yöntemi çağırır."""
        frappe.throw("Bu gizli değer gösterilmez.", frappe.PermissionError)
