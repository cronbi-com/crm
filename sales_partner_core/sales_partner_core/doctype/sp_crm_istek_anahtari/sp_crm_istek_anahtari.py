import hashlib

from frappe.model.document import Document


def kayit_adi(proje: str, kullanici: str, islem: str, anahtar: str) -> str:
    """Kaydın adı isteğin kendisinden türer. Aynı istek ikinci kez gelirse veritabanı ikinci satırı kabul etmez."""
    return hashlib.sha256("\n".join((proje, kullanici, islem, anahtar)).encode()).hexdigest()[:40]


class SPCRMIstekAnahtari(Document):
    """Bir kullanıcının bir kez çalışması gereken isteği. Adı `istek_tekrari.py` verir."""
