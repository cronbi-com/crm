"""`/third_party_apps`. Kişinin hesap sayfası projenin ekranındadır."""

from sales_partner_core.crm.sayfa_kabugu import projeye_yonlendir

no_cache = 1


def get_context(context):
    projeye_yonlendir("profil")
