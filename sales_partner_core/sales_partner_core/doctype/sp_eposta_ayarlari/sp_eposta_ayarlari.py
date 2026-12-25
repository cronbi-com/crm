from frappe.model.document import Document

from sales_partner_core.crm.baglanti import donus_adreslerini_yaz


class SPEpostaAyarlari(Document):
    def on_update(self):
        donus_adreslerini_yaz(self)
