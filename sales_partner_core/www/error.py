"""Hata sayfası. Hata ayrıntısını Frappe yalnız yetkili kişiye verir."""

from frappe.www.error import get_context as frappe_hatasi

from sales_partner_core.crm.sayfa_kabugu import baglanti_hatasi

no_cache = 1


def get_context(context):
    sonuc = frappe_hatasi(context) or {}
    return {**sonuc, "baglanti_hatasi": baglanti_hatasi()}
