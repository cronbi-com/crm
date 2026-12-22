"""Yerel doğrulama. Tablolardaki satırları sayar ve değişmezlik kuralını dener.

Çalıştırma: `bench --site <site> execute sales_partner_core.dogrula.ozet`
Deneme değişikliği geri alınır. Tabloda kalıcı değişiklik olmaz.
"""

import frappe

TABLOLAR = [
    "SP Asistan Calismasi",
    "SP Asistan Olayi",
    "SP Arac Cagrisi",
    "SP Taslak",
    "SP Taslak Surumu",
    "SP Karar",
    "SP Denetim Kaydi",
]


def ozet() -> None:
    for t in TABLOLAR:
        print(f"{t}: {frappe.db.count(t)} satır")
    islemler = frappe.db.sql(
        "select islem, count(*) from `tabSP Denetim Kaydi` group by islem order by islem"
    )
    print("Denetim kaydı işlemleri:", ", ".join(f"{i}={n}" for i, n in islemler))
    for t in ("SP Asistan Olayi", "SP Arac Cagrisi", "SP Karar", "SP Taslak Surumu", "SP Denetim Kaydi"):
        ad = frappe.get_all(t, limit=1, pluck="name")
        if not ad:
            continue
        belge = frappe.get_doc(t, ad[0])
        belge.flags.ignore_permissions = True
        try:
            belge.save()
            print(f"{t}: güncelleme ENGELLENMEDİ")
        except frappe.ValidationError:
            print(f"{t}: güncelleme engellendi")
        try:
            belge.delete(ignore_permissions=True)
            print(f"{t}: silme ENGELLENMEDİ")
        except frappe.ValidationError:
            print(f"{t}: silme engellendi")
        frappe.db.rollback()
