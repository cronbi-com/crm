import hashlib

from frappe.model.document import Document


def kayit_adi(proje: str, kural: str) -> str:
    """Kaydın adı projeden ve kuraldan türer. Böylece bir kuralın bir projede tek ayarı olur."""
    return hashlib.sha256(f"{proje}\n{kural}".encode()).hexdigest()[:32]


class SPCRMKuralAyari(Document):
    """Bir otomatik kuralın bir projedeki ayarı."""

    def autoname(self):
        self.name = kayit_adi(self.proje, self.kural)
