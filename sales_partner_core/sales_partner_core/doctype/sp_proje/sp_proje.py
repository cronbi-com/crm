import re

import frappe
from frappe.model.document import Document

# Projenin kodu: küçük harf, rakam ve tire. Örnek: `istoc`. Kod kayıt adıdır ve sonradan değişmez.
KOD_KURALI = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
KOD_EN_KISA, KOD_EN_UZUN = 2, 40


def kod_gecerli(kod: str) -> bool:
    return KOD_EN_KISA <= len(kod) <= KOD_EN_UZUN and bool(KOD_KURALI.match(kod))


class SPProje(Document):
    def validate(self):
        # Masaüstü formundan açılan proje de aynı kuraldan geçer.
        if self.is_new() and not kod_gecerli(self.kod or ""):
            frappe.throw(
                "Projenin kodu 2 ile 40 karakter arasında olmalı. Kodda küçük harf, rakam ve tire kullanın. Örnek: istoc",
                frappe.ValidationError,
            )
        if not (self.ad or "").strip():
            frappe.throw("Projenin adını yazın.", frappe.ValidationError)
