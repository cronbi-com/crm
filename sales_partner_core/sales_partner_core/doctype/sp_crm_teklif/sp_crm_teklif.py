from frappe.model.document import Document

from sales_partner_core.crm.depo import bugun


class SPCRMTeklif(Document):
    def before_save(self):
        """Teklifin gönderildiği günü yazar. Durumu değiştiren bütün yollar belgeyi kaydeder."""
        if self.durum != "gonderildi" or self.gonderim_tarihi:
            return
        if self.is_new():
            self.gonderim_tarihi = self.olusturma_tarihi
        elif self.has_value_changed("durum"):
            self.gonderim_tarihi = bugun()
