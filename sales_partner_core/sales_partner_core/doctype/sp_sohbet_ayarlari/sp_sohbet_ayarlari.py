import frappe
from frappe.model.document import Document

from sales_partner_core.sohbet import gonderici, oturum


class SPSohbetAyarlari(Document):
    """Sohbet sitesinin bağlantı ayarları. İmza anahtarı şifreli saklanır ve hiçbir uçtan dönmez."""

    def validate(self):
        self.sohbet_kaynagi = (self.sohbet_kaynagi or "").strip()
        for alan, ad in (
            ("sohbet_adresi", "Sohbet sitesinin adresi"),
            ("sohbet_ic_adresi", "Sohbet sitesinin iç adresi"),
        ):
            deger = (self.get(alan) or "").strip()
            if deger:
                try:
                    deger = oturum.site_adresi(deger)
                except ValueError:
                    frappe.throw(f"{ad} https://site.ornek.com biçiminde olmalı.")
            self.set(alan, deger)
        try:
            self.sohbet_panel_adresi = "\n".join(oturum.panel_adresleri(self.sohbet_panel_adresi))
        except ValueError:
            frappe.throw("Panelin adresleri https://site.ornek.com biçiminde olmalı. Her satıra bir adres yazın.")

    def on_update(self):
        # Yönetici adresi ya da anahtarı düzeltince bekleyen bildirimler yeniden gönderilir.
        gonderici.bekleyen_varsa_gonder()

    def get_password(self, fieldname="password", raise_exception=True):
        """Anahtarın değeri hiçbir uçtan okunamaz. Frappe'nin `frappe.client.get_password` ucu bu yöntemi çağırır."""
        frappe.throw("Anahtarın değeri okunamaz. Yeni bir değer yazabilirsiniz.", frappe.PermissionError)
