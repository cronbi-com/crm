"""`/message` sayfası. Çıkış, izin ve giriş hatası iletileri bu sayfada görünür. İletiyi Frappe hazırlar."""

from frappe.www.message import get_context as frappe_iletisi

from sales_partner_core.crm.sayfa_kabugu import baglanti_hatasi

no_cache = 1


def get_context(context):
    sonuc = frappe_iletisi(context)
    # Frappe 15 hatayı bu sayfada gösterir ve nedenini yazmaz.
    hata = baglanti_hatasi()
    if hata and sonuc.get("title") == "Server Error":
        sonuc.update(title="Bağlantı geçerli değil", message=hata)
        context.error_code = None
    return sonuc
