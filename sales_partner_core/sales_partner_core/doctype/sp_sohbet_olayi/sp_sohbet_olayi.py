from frappe.model.document import Document

from sales_partner_core.sohbet import gonderici


class SPSohbetOlayi(Document):
    """Gönderim kutusu. Yönetici durumu “Bekliyor” yapıp kaydedince bildirim yeniden gönderilir."""

    def on_update(self):
        if self.get_doc_before_save() and self.durum == gonderici.BEKLIYOR:
            gonderici.kuyruga_al()

    def on_trash(self):
        # Frappe silinen kaydı “Deleted Document” tablosuna kopyalar. Müşterinin metni oraya gitmez.
        self.govde = ""
