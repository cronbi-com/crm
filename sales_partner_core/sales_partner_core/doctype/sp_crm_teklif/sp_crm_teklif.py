import frappe
from frappe.model.document import Document

from sales_partner_core.crm.depo import bugun


class SPCRMTeklif(Document):
    def validate(self):
        """Seçenekli teklif paket seçilmeden kabul edilemez. Kabul dışındaki durumda seçim yoktur.

        Kural burada durur, çünkü teklifi kaydeden bütün yollar buradan geçer. Fırsatın tutarı seçilen paketten gelir.
        """
        if self.durum != "kabul":
            # Karar değişti. Sabitlenen belge ve gün o karara aitti.
            self.kabul_belgesi = None
            self.kabul_tarihi = None
        if self.sunum != "secenek" or self.durum != "kabul":
            self.secilen_paket = 0
        elif not 1 <= (self.secilen_paket or 0) <= len(self.kalemler):
            frappe.throw("Seçenekli teklifi kabul etmek için bir paket seçin.")

    def on_update(self):
        """Sabitlenen belge yaklaşık 140 KB tutar. Sürüm geçmişi belgeyi kopyalamaz, durum değişikliğini yazar.

        Frappe sürüm satırını bu adımdan sonra, önceki kayıtla karşılaştırarak yazar. İki kayıtta belge aynı görünür.
        """
        onceki = self.get_doc_before_save()
        if onceki:
            onceki.kabul_belgesi = self.kabul_belgesi

    def before_save(self):
        """Teklifin gönderildiği günü yazar. Durumu değiştiren bütün yollar belgeyi kaydeder."""
        if self.durum != "gonderildi" or self.gonderim_tarihi:
            return
        if self.is_new():
            self.gonderim_tarihi = self.olusturma_tarihi
        elif self.has_value_changed("durum"):
            self.gonderim_tarihi = bugun()
