app_name = "sales_partner_core"
app_title = "Sales Partner Core"
app_publisher = "karacaismail"
app_description = "Asistan çalışmaları, olay günlüğü, taslaklar, kararlar ve denetim kaydı."
app_email = "35493655+karacaismail@users.noreply.github.com"
app_license = "Henüz seçilmedi"

# REST yolları nginx tarafından bu yönlendiriciye çevrilir.
# Ayrıntı README.md içindeki "Uç eşlemesi" bölümündedir.

# Frappe CRM tablolarına eklenen alanlar ve kod eşlemeleri her göçten sonra denetlenir.
# İşlev yeniden çalışınca zarar vermez. Frappe CRM kurulu değilse hiçbir şey yapmaz.
after_migrate = ["sales_partner_core.crm.kurulum.calistir"]

# Sözleşmedeki kayıt kodu (`sp_kod`). Frappe CRM ekranından açılan kayıt da kod alır.
_KOD_VER = {"before_insert": "sales_partner_core.crm.kodlar.kod_ver"}
doc_events = {
    "CRM Lead": _KOD_VER,
    # Kazanılan fırsat hakediş modülüne müşteri olarak kaydedilir. Hakediş satırı ödemeden doğar.
    # Satışı kapatan ortak fırsatın sahibidir (`deal_owner`), kaydı giren kişi değildir.
    "CRM Deal": {**_KOD_VER, "on_update": "sales_partner_core.hakedis.kancalar.firsat_degisti"},
    "CRM Organization": _KOD_VER,
    "Contact": _KOD_VER,
    "CRM Task": _KOD_VER,
    "FCRM Note": _KOD_VER,
    # Destek talebi Helpdesk ekranından ya da e-postayla açılsa da kod alır.
    "HD Ticket": _KOD_VER,
    "Helpdesk Canned Response": _KOD_VER,
    "HD Saved Reply": _KOD_VER,
}
