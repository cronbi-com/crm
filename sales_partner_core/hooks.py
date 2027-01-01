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
# E-postadaki kısa bağlantılar: `/baglanti/giris` gibi. Yalnız sabit listedeki işlevlere gider (`crm/kisa_yol.py`).
page_renderer = ["sales_partner_core.crm.kisa_yol.KisaYol"]
website_route_rules = [{"from_route": "/panel/<path:app_path>", "to_route": "panel"}]

# Frappe CRM tablolarına eklenen alanlar, kod eşlemeleri ve eski kayıtların kodları her göçten sonra denetlenir.
# İşlev yeniden çalışınca zarar vermez. Yapacak iş kalmadıysa hiçbir şey yazmaz.
after_migrate = ["sales_partner_core.crm.kurulum.calistir"]
# Frappe Press uygulamayı `install-app` ile kurar. O komut `after_migrate` kancasını çalıştırmaz.
# Aynı iş kurulumda da yapılır. Böylece alanlar ve kodlar ilk göç beklenmeden hazır olur.
after_install = ["sales_partner_core.crm.kurulum.calistir"]
# Frappe CRM ya da Helpdesk bu uygulamadan sonra kurulabilir. O zaman eksik alanlar aynı kurulumda eklenir.
after_app_install = ["sales_partner_core.crm.kurulum.uygulama_kurulunca"]

# E-posta şablonları ve giriş sayfaları projenin adını, logosunu ve Türkçe metnini bu işlevlerden okur.
jinja = {
    "methods": [
        "sales_partner_core.crm.eposta_kabugu.sp_eposta_adi",
        "sales_partner_core.crm.eposta_kabugu.sp_eposta_suresi",
        "sales_partner_core.crm.eposta_kabugu.sp_eposta_girisi",
        "sales_partner_core.crm.eposta_kabugu.sp_eylem_adi",
        "sales_partner_core.crm.sayfa_kabugu.sp_sayfa_bilgisi",
        "sales_partner_core.crm.sayfa_kabugu.sp_sayfa_metni",
    ]
}

# Kullanıcı çıkınca o tarayıcıya anlık bildirim gitmez.
on_logout = ["sales_partner_core.crm.anlik_bildirim.oturum_kapandi"]

# Bu uygulamanın tek zamanlanmış işi: otomatik kurallar her sabah 09.00'da çalışır.
# Frappe saati sitenin saat dilimiyle hesaplar. Site İstanbul saatinde değilse `sabah_isi.saati_ayarla` saati çevirir.
scheduler_events = {"cron": {"0 9 * * *": ["sales_partner_core.crm.sabah_isi.sabah_isi"]}}

# Test çalıştırıcısı testlerden önce ağ kilidini kurar: hiçbir test gerçek yapay zekâ sağlayıcısına gidemez.
# Frappe bu kancayı yalnız `bench run-tests` komutunda okur. Web isteği ve arka plan işi bu kancayı çalıştırmaz.
before_tests = ["sales_partner_core.yapay_zeka.cekirdek.sinama.ag_kilidini_kur"]

# Frappe 16.60 ve sonrası bu araçları kendi asistanına (Flow) kaydeder. Frappe 15 bu kancayı okumaz.
# Araçlar oturumdaki kullanıcının izniyle ve bu uygulamanın iş kurallarıyla çalışır. Yazan araç insan onayı ister.
flow_tools = [
    "sales_partner_core.yapay_zeka.flow_araclari.crm_ara",
    "sales_partner_core.yapay_zeka.flow_araclari.hakedis_sor",
    "sales_partner_core.yapay_zeka.flow_araclari.crm_not_ekle",
]

# Proje yalıtımı Frappe'nin kendi yollarında da geçerlidir: `/api/resource`, `frappe.client`, `/app` ve `/crm`.
# İş kuralı `crm/proje_izni.py` dosyasındadır. Kancalar yalnız proje kullanıcısında çalışır ve yalnız daraltır.
# Proje kullanıcısı profili olan kullanıcıdır ya da profili olmayan CRM rollü kullanıcıdır.
# Kayıt kancası `*` ile bağlanır: böylece başka uygulamanın kancasından önce sorulur.
# Liste kancası tabloya göre bağlanır. Frappe koşulları parantezsiz "and" ile birleştirir.
# Bu yüzden `kosullari_sar` öteki uygulamaların koşulunu parantezle sarar. Gerekçe `crm/proje_izni.py` dosyasındadır.
_PROJE_KOSULU = "sales_partner_core.crm.proje_izni.sorgu_kosulu"
permission_query_conditions = {
    "CRM Lead": _PROJE_KOSULU,
    "CRM Deal": _PROJE_KOSULU,
    "CRM Organization": _PROJE_KOSULU,
    "Contact": _PROJE_KOSULU,
    "CRM Product": _PROJE_KOSULU,
    "CRM Task": _PROJE_KOSULU,
    "FCRM Note": _PROJE_KOSULU,
    "CRM Call Log": _PROJE_KOSULU,
    "HD Ticket": _PROJE_KOSULU,
    "Comment": _PROJE_KOSULU,
    "Communication": _PROJE_KOSULU,
    "File": _PROJE_KOSULU,
    "ToDo": _PROJE_KOSULU,
    "Tag Link": _PROJE_KOSULU,
    "Version": _PROJE_KOSULU,
    "Appointment": _PROJE_KOSULU,
}
has_permission = {"*": "sales_partner_core.crm.proje_izni.kayit_izni_kancasi"}
# Öteki uygulamaların liste koşulu ilk sorgudan önce parantezle sarılır.
# Şirket posta kutusunu Frappe'nin okuma işlevi yerine `crm/posta_kutusu.py` okur. İkinci satır o işlevi bağlar.
before_request = ["sales_partner_core.crm.proje_izni.kosullari_sar", "sales_partner_core.crm.posta_kutusu.cekmeyi_bagla"]
# Çok projeli sitede proje kullanıcısı yalnız izinli Frappe işlevlerini çağırır.
# Tek projeli sitede kural yalnız müşteri desteği ve muhasebe rolünün yazan isteklerini kapatır.
# Frappe bu kancayı çerez, API anahtarı ve belirteç doğrulamasından sonra çağırır. Liste `crm/proje_izni.py` dosyasındadır.
auth_hooks = ["sales_partner_core.crm.proje_izni.istek_denetle"]
# Arka plan işi de liste sorgusu çalıştırır. Koşullar işten önce sarılır.
before_job = ["sales_partner_core.crm.proje_izni.kosullari_sar", "sales_partner_core.crm.posta_kutusu.cekmeyi_bagla"]
# Adaya bağlı ERPNext randevusu ikinci bir aday kaydı ve İngilizce e-posta üretmez. ERPNext yoksa satır etkisizdir.
override_doctype_class = {"Appointment": "sales_partner_core.crm.erpnext_appointment.CrmRandevusu"}
# Kullanıcı Google ya da Microsoft sayfasında izin vermezse Frappe ham hata sayfası açar. Bu işlev kullanıcıyı ekrana döndürür.
override_whitelisted_methods = {
    "frappe.integrations.doctype.connected_app.connected_app.callback": "sales_partner_core.crm.baglanti_donusu.donus"
}
# Öteki projenin kaydı yeniden adlandırılamaz ve birleştirilemez.
_ADLANDIRMA = "sales_partner_core.crm.proje_izni.yeniden_adlandirma_denetle"
_PROFIL_DEGISTI = "sales_partner_core.crm.proje_izni.profil_degisti"

# Sözleşmedeki kayıt kodu (`sp_kod`). Frappe CRM ekranından açılan kayıt da kod alır.
_KOD_VER = {"before_insert": "sales_partner_core.crm.kodlar.kod_ver"}
# Sahibi boş yeni adaya ve fırsata oturumdaki proje kullanıcısı yazılır. Böylece kayıt varsayılan projeye düşmez.
# Kişide ve kurumda boş sahibin yerine kaydı açan kullanıcı geçer. O tablolarda bu kanca gerekmez.
_KOD_VE_SAHIP = {
    "before_insert": ["sales_partner_core.crm.kodlar.kod_ver", "sales_partner_core.crm.proje_izni.sahip_yaz"],
}
_SEGMENT = "sales_partner_core.crm.segment_doldurma.kaydet"
doc_events = {
    # Siteden giden her sistem e-postası projenin logosunu ve bilgisini taşır. Frappe ve ERPNext adı e-postada yazmaz.
    "Email Queue": {"before_insert": "sales_partner_core.crm.eposta_kabugu.kuyruga_girerken"},
    # Hesabı kapanan ya da silinen kullanıcının şirket posta kutusu kapanır ve şifreli parolası silinir.
    "User": {
        "on_update": "sales_partner_core.crm.posta_kutusu.kullanici_degisti",
        "on_trash": "sales_partner_core.crm.posta_kutusu.kullanici_degisti",
    },
    "CRM Lead": {
        **_KOD_VE_SAHIP,
        "before_save": _SEGMENT,
        "validate": "sales_partner_core.crm.aday_durumu.durum_alanlarini_koru",
        # Aday başka temsilciye geçince randevusu onun takvimine taşınır.
        "on_update": "sales_partner_core.crm.baglanti.sahip_degisti",
        "before_rename": _ADLANDIRMA,
    },
    # Kazanılan fırsat hakediş modülüne müşteri olarak kaydedilir. Hakediş satırı ödemeden doğar.
    # Satışı kapatan ortak fırsatın sahibidir (`deal_owner`), kaydı giren kişi değildir.
    "CRM Deal": {
        **_KOD_VE_SAHIP,
        "on_update": ["sales_partner_core.hakedis.kancalar.firsat_degisti", "sales_partner_core.crm.baglanti.sahip_degisti"],
        "before_rename": _ADLANDIRMA,
    },
    "CRM Organization": {**_KOD_VER, "before_save": _SEGMENT, "before_rename": _ADLANDIRMA},
    # Kişi değişince sorumlusunun Google ya da Microsoft rehberi de güncellenir. Zamanlanmış iş yoktur.
    "Contact": {
        **_KOD_VER,
        "before_save": _SEGMENT,
        "on_update": "sales_partner_core.crm.rehber.kisi_degisti",
        "on_trash": "sales_partner_core.crm.rehber.kisi_degisti",
        "before_rename": _ADLANDIRMA,
    },
    # Ürün projeye aittir. Frappe ekranından eklenen ürün, ekleyen kullanıcının projesini alır.
    "CRM Product": {"before_insert": "sales_partner_core.crm.proje_izni.proje_yaz", "before_rename": _ADLANDIRMA},
    # Paylaşılan kayıt izin kancalarını aşar. Bu yüzden paylaşım kaydı yazılırken proje kuralı uygulanır.
    "DocShare": {"validate": "sales_partner_core.crm.proje_izni.paylasim_denetle"},
    # Frappe CRM atanan kişiyi adayın ve fırsatın sahibi yapar. Proje dışına atama kaydı öteki projeye taşırdı.
    "ToDo": {
        "validate": "sales_partner_core.crm.proje_izni.atama_denetle",
        "after_insert": "sales_partner_core.sohbet.gonderici.atama_eklendi",
    },
    # Kullanıcının projesi istek boyunca önbellekte durur. Profil değişince önbellek boşalır.
    "SP Kullanici Profili": {"after_insert": _PROFIL_DEGISTI, "on_update": _PROFIL_DEGISTI, "on_trash": _PROFIL_DEGISTI},
    # İkinci proje eklenince site çok projeli olur. O anda proje dışına açılmış eski paylaşımlar silinir.
    "SP Proje": {
        "after_insert": "sales_partner_core.crm.proje_izni.proje_eklendi",
        "on_trash": "sales_partner_core.crm.proje_izni.proje_silindi",
    },
    # Günü olan görev, satış temsilcisinin bağlı takvimine yazılır. Zamanlanmış iş yoktur.
    "CRM Task": {
        **_KOD_VER,
        "on_update": [
            "sales_partner_core.crm.baglanti.gorev_degisti",
            # Demo ve kurulum randevusu ERPNext'in `Appointment` kaydına da yazılır. ERPNext yoksa kanca iş yapmaz.
            "sales_partner_core.crm.erpnext_randevu.randevuyu_yaz",
        ],
        "on_trash": [
            "sales_partner_core.crm.baglanti.gorev_silindi",
            "sales_partner_core.crm.erpnext_randevu.randevuyu_birak",
        ],
    },
    # Takvimde değişen etkinlik görevi günceller. Değişikliği Frappe'nin hazır Google eşitlemesi getirir.
    "Event": {"on_update": "sales_partner_core.crm.baglanti.etkinlik_degisti"},
    # Google Takvim'den silinen randevu CRM'de iptal edilir. Frappe silmeyi yalnız etkinliğin yorumuna yazar.
    "Comment": {"after_insert": "sales_partner_core.crm.baglanti.yorum_eklendi"},
    # Kullanıcı hesabına izin verince Frappe belirteci yazar. Posta kutusu ve takvim o anda kurulur.
    "Token Cache": {"on_update": "sales_partner_core.crm.baglanti.belirtec_degisti"},
    "FCRM Note": _KOD_VER,
    # Destek talebi Helpdesk ekranından ya da e-postayla açılsa da kod alır.
    # Talebin olayları ekip sohbetine bildirilir. Sohbet ayarı boşsa kancalar iş yapmaz.
    "HD Ticket": {
        **_KOD_VER,
        "after_insert": [
            "sales_partner_core.sohbet.gonderici.talep_eklendi",
            # Sorumlusu olmayan yeni talebi müşteri desteği hemen öğrenir.
            "sales_partner_core.crm.talep_haberi.talep_haberi_ver",
        ],
        "on_update": "sales_partner_core.sohbet.gonderici.talep_degisti",
        "on_trash": "sales_partner_core.sohbet.gonderici.talep_silindi",
    },
    "Helpdesk Canned Response": _KOD_VER,
    "HD Saved Reply": _KOD_VER,
    # Müşterinin gelen e-postası kaydın geçmişine yazılır ve satış temsilcisine bildirilir.
    # Bağlı kutudan okunan ama hiçbir kaydı olmayan e-posta hiç saklanmaz.
    "Communication": {
        "before_insert": ["sales_partner_core.crm.gelen_eposta.iletisim_eklenecek"],
        "after_insert": [
            "sales_partner_core.crm.gelen_eposta.iletisim_eklendi",
            "sales_partner_core.sohbet.gonderici.mesaj_eklendi",
        ]
    },
}
