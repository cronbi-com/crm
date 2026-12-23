import re

import frappe
from frappe.model.document import Document

# Projenin kodu: küçük harf, rakam ve tire. Örnek: `great-doers`. Kod kayıt adıdır ve sonradan değişmez.
# Desen sözleşmedeki `Proje` şemasının desenidir. Frontend bu desene uymayan kodla oturumu kabul etmez.
KOD_KURALI = re.compile(r"^[a-z0-9-]+$")
# Sözleşmede üst sınır yoktur. Backend kodu 40 karakterle sınırlar: kod başka kayıt adlarının parçası olur.
KOD_EN_UZUN = 40
KOD_CUMLESI = "Projenin kodunda yalnız küçük harf, rakam ve tire kullanın. Kod en çok 40 karakter olur. Örnek: great-doers"


def kod_gecerli(kod) -> bool:
    return isinstance(kod, str) and len(kod) <= KOD_EN_UZUN and bool(KOD_KURALI.fullmatch(kod))


class SPProje(Document):
    def validate(self):
        # Masaüstü formundan açılan proje de aynı kuraldan geçer. Eski kayıt adını koruduğu için yeniden denetlenmez.
        if self.is_new() and not kod_gecerli(self.kod):
            frappe.throw(KOD_CUMLESI, frappe.ValidationError)
        if not (self.ad or "").strip():
            frappe.throw("Projenin adını yazın.", frappe.ValidationError)
