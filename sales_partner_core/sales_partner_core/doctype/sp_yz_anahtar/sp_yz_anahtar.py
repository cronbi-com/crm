import frappe
from frappe.model.document import Document

from sales_partner_core.yapay_zeka.cekirdek import guvenlik

DURUM_SIFIR = {
    "durum": "hazir",
    "durum_bitis": 0,
    "ardisik_hata": 0,
    "devre_bitis": 0,
    "devre_sayaci": 0,
    "sinir_sayaci": 0,
    "son_hata_sinifi": None,
}


class SPYZAnahtar(Document):
    """Bir sağlayıcı anahtarı. Değer şifreli saklanır ve hiçbir uçtan dönmez.

    Durum alanlarını yalnız sunucu yazar. Kural `yapay_zeka/depo.py` dosyasındadır.
    """

    def validate(self):
        self.etiket = (self.etiket or "").strip()
        if not self.etiket:
            frappe.throw("Anahtarın etiketi boş olamaz.")
        ayni = frappe.db.get_value("SP YZ Anahtar", {"saglayici": self.saglayici, "etiket": self.etiket, "name": ["!=", self.name]}, "name")
        if ayni:
            frappe.throw("Bu sağlayıcıda aynı etiketle başka bir anahtar var.")
        key_degeri = self.api_key
        if key_degeri and not self.is_dummy_password(key_degeri):
            # Yeni değer yazıldı: son dört harf yenilenir, sürüm artar ve durum sıfırlanır.
            self.son_dort = guvenlik.son_dort(key_degeri)
            self.sir_surumu = (self.sir_surumu or 0) + 1
            self.update(DURUM_SIFIR)
        elif self.is_new() and (self.kaynak or "kendi") == "kendi":
            # Frappe'nin kendi kaydındaki anahtarın satırı değer taşımaz. Yalnız kendi anahtarımızda değer zorunludur.
            frappe.throw("Anahtarın değeri boş olamaz.")

    def get_password(self, fieldname="password", raise_exception=True):
        """Anahtarın değeri hiçbir uçtan okunamaz. Frappe'nin `frappe.client.get_password` ucu bu yöntemi çağırır.

        Sunucu değeri `frappe.utils.password.get_decrypted_password` işleviyle okur. O yol bu yöntemden geçmez.
        """
        frappe.throw("Anahtarın değeri okunamaz. Yeni bir değer yazabilirsiniz.", frappe.PermissionError)
