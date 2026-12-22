"""`SP Hazir Yanit` kayıtlarını Helpdesk'in kendi tablosuna taşır ve eski tabloyu kaldırır.

Hazır yanıt artık stok tabloda durur: tradehub_core kuruluysa `Helpdesk Canned Response`,
değilse `HD Saved Reply`. Kayıt taşınırken kodu korunur. Böylece sözleşmedeki kod değişmez.
Yama yeniden çalışınca zarar vermez. Kodu hedef tabloda olan kayıt ikinci kez eklenmez.
"""

import frappe

ESKI = "SP Hazir Yanit"


def execute() -> None:
    if not frappe.db.exists("DocType", ESKI):
        return
    from sales_partner_core.crm import destek, kurulum

    if frappe.db.table_exists(ESKI) and kurulum.helpdesk_kurulu():
        # Hedef tablonun kod ve kategori alanları bu adımda açılır.
        kurulum.calistir()
        depo = destek._hazir_yanit_deposu()
        satirlar = frappe.db.sql(
            f"select name, baslik, icerik, kategori from `tab{ESKI}` order by creation asc, name asc", as_dict=True
        )
        for s in satirlar:
            if frappe.db.exists(depo["tablo"], {depo["kod"]: s.name}):
                continue
            belge = frappe.new_doc(depo["tablo"])
            belge.update(depo["sabit"])
            belge.set(depo["kod"], s.name)
            destek._hazir_yanit_doldur(belge, depo, {"baslik": s.baslik, "icerik": s.icerik or "", "kategori": s.kategori})
            belge.insert(ignore_permissions=True)
    # Eski tablo artık kullanılmaz. Tanımı kaldırılır.
    frappe.delete_doc("DocType", ESKI, force=True, ignore_missing=True)
