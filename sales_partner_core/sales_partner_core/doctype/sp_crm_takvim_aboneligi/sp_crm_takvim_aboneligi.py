import frappe
from frappe.model.document import Document


class SPCRMTakvimAboneligi(Document):
    """Kullanıcının telefon takvimi için gizli adresi. Her kullanıcının en çok bir adresi vardır."""

    def get_password(self, fieldname="password", raise_exception=True):
        """Belirteci yalnız sahibi kendi ekranında görür. Frappe'nin `frappe.client.get_password` ucu bu yöntemi çağırır."""
        frappe.throw("Takvim adresini yalnız sahibi görebilir.", frappe.PermissionError)
