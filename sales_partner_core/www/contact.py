"""`/contact`. İletişim sayfası projenin tanıtım sitesindedir."""

from sales_partner_core.crm.sayfa_kabugu import projeye_yonlendir

no_cache = 1


def get_context(context):
    projeye_yonlendir("site")
