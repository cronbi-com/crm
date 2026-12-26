import hashlib

from frappe.model.document import Document


def kayit_adi(kullanici: str, proje: str) -> str:
    """Kaydın adı kullanıcıdan ve projeden türer. Böylece aynı kullanıcının bir projede tek kaydı olur."""
    return hashlib.sha256(f"{proje}\n{kullanici}".encode()).hexdigest()[:32]


class SPCRMBildirimTercihi(Document):
    """Kullanıcının bir projedeki bildirim tercihleri. Bütün kanallar kapalı başlar."""

    def autoname(self):
        self.name = kayit_adi(self.kullanici, self.proje)
