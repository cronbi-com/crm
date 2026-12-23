app_name = "sales_partner_core"
app_title = "Sales Partner Core"
app_publisher = "karacaismail"
app_description = "Asistan çalışmaları, olay günlüğü, taslaklar, kararlar ve denetim kaydı."
app_email = "35493655+karacaismail@users.noreply.github.com"
app_license = "Henüz seçilmedi"

# REST yolları nginx kuralıyla ya da `/panel` ön yüzünde tarayıcıda bu yönlendiriciye çevrilir.
# Ayrıntı README.md içindeki "Uç eşlemesi" bölümündedir.

# Ön yüz `/panel` adresinde açılır. Alt adresleri tarayıcıdaki uygulama kendisi çözer.
# Sayfayı `npm run build:frappe` üretir. Bu yolda nginx kuralı gerekmez.
website_route_rules = [{"from_route": "/panel/<path:app_path>", "to_route": "panel"}]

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
    # Günü olan görev, satış temsilcisinin bağlı takvimine yazılır. Zamanlanmış iş yoktur.
    "CRM Task": {
        **_KOD_VER,
        "on_update": "sales_partner_core.crm.baglanti.gorev_degisti",
        "on_trash": "sales_partner_core.crm.baglanti.gorev_silindi",
    },
    # Takvimde değişen etkinlik görevi günceller. Değişikliği Frappe'nin hazır Google eşitlemesi getirir.
    "Event": {"on_update": "sales_partner_core.crm.baglanti.etkinlik_degisti"},
    # Kullanıcı hesabına izin verince Frappe belirteci yazar. Posta kutusu ve takvim o anda kurulur.
    "Token Cache": {"on_update": "sales_partner_core.crm.baglanti.belirtec_degisti"},
    "FCRM Note": _KOD_VER,
    # Destek talebi Helpdesk ekranından ya da e-postayla açılsa da kod alır.
    "HD Ticket": _KOD_VER,
    "Helpdesk Canned Response": _KOD_VER,
    "HD Saved Reply": _KOD_VER,
    # Müşterinin gelen e-postası kaydın geçmişine yazılır ve satış temsilcisine bildirilir.
    "Communication": {"after_insert": "sales_partner_core.crm.gelen_eposta.iletisim_eklendi"},
}
