import json

import frappe
from frappe.model.document import Document

from sales_partner_core.yapay_zeka.cekirdek import saglayicilar
from sales_partner_core.yapay_zeka.cekirdek.turler import SaglayiciAyari


class SPYZSaglayici(Document):
    """Sağlayıcının site ayarı. Anahtarlar `SP YZ Anahtar` kaydındadır."""

    def validate(self):
        # Kural hangi yoldan yazılırsa yazılsın uygulanır: uç, masaüstü ya da içe aktarma.
        try:
            secenekler = json.loads(self.secenekler) if self.secenekler else {}
        except ValueError:
            frappe.throw("Seçenekler geçerli bir JSON nesnesi olmalı.")
        if not isinstance(secenekler, dict) or any(ad not in saglayicilar.SECENEKLER for ad in secenekler):
            frappe.throw("Seçenekler yalnız bilinen adları taşıyabilir: " + ", ".join(saglayicilar.SECENEKLER))
        hata = saglayicilar.ayar_hatasi(SaglayiciAyari(kod=self.saglayici or "", api=self.api or "", taban_adres=self.taban_adres or ""))
        if hata:
            frappe.throw(hata)
