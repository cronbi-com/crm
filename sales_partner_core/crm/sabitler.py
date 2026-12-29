"""Sözleşmedeki sabit kodlar ve bu kodların Frappe CRM kayıtlarıyla eşleşmesi.

Kodlar OpenAPI sözleşmesindeki sabit listelerdir. Türkçe adlar da sözleşmenin parçasıdır.
Frappe CRM kaydının hangi koda denk geldiği o kaydın `sp_kod` alanında yazar.
`VARSAYILAN_ESLEME` yalnız ilk kurulumda kullanılır. Yönetici eşlemeyi sonra değiştirebilir.
"""

# Sözleşmedeki kayıt türü -> Frappe tablosu.
TABLOLAR = {
    "aday": "CRM Lead",
    "firsat": "CRM Deal",
    "kisi": "Contact",
    "kurum": "CRM Organization",
}
KAYIT_TURLERI = {tablo: tur for tur, tablo in TABLOLAR.items()}

# Kayıt kodlarının önekleri. Kod `sp_kod` alanında durur. Örnek: ADY-0001.
KOD_ONEKLERI = {
    "CRM Lead": "ADY",
    "CRM Deal": "FRS",
    "CRM Organization": "KRM",
    "Contact": "KSI",
    "CRM Task": "GRV",
    "FCRM Note": "NOT",
    # Destek talebi resmî Frappe Helpdesk kaydıdır. Tablo yalnız Helpdesk kuruluysa vardır.
    "HD Ticket": "TLP",
    # Hazır yanıt tradehub_core kuruluysa onun tablosunda durur. Tablo yoksa atlanır.
    "Helpdesk Canned Response": "HZY",
    # tradehub_core kurulu değilse hazır yanıt Helpdesk'in kendi tablosunda durur.
    "HD Saved Reply": "HZY",
}

# Fırsat aşamaları. `acik` ve `olasilik` eşleşen `CRM Deal Status` kaydından okunur.
ASAMALAR = [
    {"kod": "gorusme", "ad": "Görüşme", "sira": 1},
    {"kod": "teklif", "ad": "Teklif", "sira": 2},
    {"kod": "pazarlik", "ad": "Pazarlık", "sira": 3},
    {"kod": "kazanildi", "ad": "Kazanıldı", "sira": 4},
    {"kod": "kaybedildi", "ad": "Kaybedildi", "sira": 5},
]
ASAMA_ADLARI = {a["kod"]: a["ad"] for a in ASAMALAR}

ADAY_DURUM_ADLARI = {
    "yeni": "Yeni",
    "gorusuluyor": "Görüşülüyor",
    "uygun": "Uygun",
    "kayip": "Kayıp",
    "donustu": "Fırsata dönüştü",
}

KAYNAK_ADLARI = {
    "web-formu": "Web formu",
    "tavsiye": "Tavsiye",
    "fuar": "Fuar",
    "telefon": "Telefon",
    "diger": "Diğer",
}

KAYIP_NEDENLERI = [
    {"kod": "fiyat", "ad": "Fiyat yüksek geldi"},
    {"kod": "rakip", "ad": "Rakibi seçti"},
    {"kod": "zamanlama", "ad": "Zamanı uygun değil"},
    {"kod": "ihtiyac-yok", "ad": "İhtiyacı kalmadı"},
    {"kod": "ulasilamadi", "ad": "Müşteriye ulaşılamadı"},
    {"kod": "diger", "ad": "Başka neden"},
]
KAYIP_NEDENI_ADLARI = {n["kod"]: n["ad"] for n in KAYIP_NEDENLERI}

# Teklif belgesi, tanıtım e-postası ve logosu hazır olan projeler. Her projenin dosyaları kendisine aittir (`crm/veri`).
# Listede olmayan proje belge üretemez. Böylece müşteri yanlış firmanın adını ve logosunu görmez.
HAZIR_METIN_PROJELERI = ("segika", "istoc", "thoptan")

GORUSME_TURLERI = ("arama", "eposta", "toplanti", "ziyaret")

TEKLIF_DURUM_ADLARI = {
    "taslak": "Taslak",
    "gonderildi": "Gönderildi",
    "kabul": "Kabul edildi",
    "red": "Reddedildi",
}
# Teklifin durum sırası. Kabul ve ret son durumdur.
TEKLIF_GECISLERI = {
    "taslak": ["gonderildi"],
    "gonderildi": ["kabul", "red"],
    "kabul": [],
    "red": [],
}
PARA_BIRIMLERI = ("TRY", "USD", "EUR")

# İlk kurulumda kodların bağlandığı Frappe CRM kayıtları. Bunlar Frappe CRM'in hazır kayıtlarıdır.
VARSAYILAN_ESLEME = {
    "CRM Deal Status": {
        "gorusme": "Qualification",
        "teklif": "Proposal/Quotation",
        "pazarlik": "Negotiation",
        "kazanildi": "Won",
        "kaybedildi": "Lost",
    },
    "CRM Lead Status": {
        "yeni": "New",
        "gorusuluyor": "Contacted",
        "uygun": "Qualified",
        "kayip": "Unqualified",
        "donustu": "Converted",
    },
    "CRM Lead Source": {
        "web-formu": "Web Form",
        "tavsiye": "Reference",
        "fuar": "Exhibition",
        "telefon": "Cold Calling",
        "diger": "Other",
    },
    "CRM Lost Reason": {
        "fiyat": "Pricing",
        "rakip": "Competition",
        "zamanlama": "Long Sales Cycle",
        "ihtiyac-yok": "Poor Fit",
        "ulasilamadi": "Unresponsive Prospect",
        "diger": "Other",
    },
}

# Frappe CRM'in bazı sürümlerinde hazır gelmeyen kayıtlar. Kayıt yoksa kurulum açar.
# Durum ve aşama kayıtları burada yoktur: onların türü, sırası ve olasılığı da vardır.
ACILABILEN_TABLOLAR = {"CRM Lead Source": "source_name"}

NOT_EN_UZUN = 1000
# Bir yardımcı sorguda okunan en çok satır sayısı. Sınır P-3 kuralı içindir.
OKUMA_SINIRI = 5000
# Bir listede okunan en çok kayıt sayısı: aday, fırsat, kişi, kurum, görev ve not.
# BORC(scale): Panelin liste ekranları bütün görünen kayıtları tek istekte okur. Uçlar sayfalamayı destekler
# (`liste_sayfalari.py`), ekranlar henüz kullanmaz.
# Etkisi: bir türde 100.000 kayıttan fazlası varsa en eski kayıtlar panelde görünmez. En yeni kayıtlar hep görünür.
# Önceki sınır 20.000 idi. Aday sayısı bunu geçen sitede en eski kayıtlar gizleniyordu.
# Eski sınır 5.000 idi ve en eski kayıtları bırakıyordu: 5.001. kayıt görünmüyor, yeni aday 404 dönüyordu.
# Sorumlu: proje sahibi. Kapanma koşulu: ekranlar kayıtları sayfa sayfa ister.
KAYIT_SINIRI = 100000

# --- Destek talepleri -------------------------------------------------------------
# Durum ve öncelik kodları sözleşmenin sabit listeleridir. Karşılıkları Frappe Helpdesk'in hazır kayıtlarıdır.
TALEP_DURUM_ADLARI = {
    "acik": "Açık",
    "yanitlandi": "Yanıtlandı",
    "beklemede": "Beklemede",
    "cozuldu": "Çözüldü",
    "kapali": "Kapalı",
}
HELPDESK_DURUMLARI = {
    "acik": "Open",
    "yanitlandi": "Replied",
    "beklemede": "Paused",
    "cozuldu": "Resolved",
    "kapali": "Closed",
}
# Adı listede olmayan Helpdesk durumunun kodu, durumun türünden bulunur.
TALEP_DURUMU_TURDEN = {"Open": "acik", "Paused": "beklemede", "Resolved": "cozuldu"}
# Talebin geçebileceği durumlar. "yanitlandi" durumunu yalnız müşteriye yazılan yanıt verir.
TALEP_GECISLERI = {
    "acik": ["beklemede", "cozuldu"],
    "yanitlandi": ["beklemede", "cozuldu"],
    "beklemede": ["acik", "cozuldu"],
    "cozuldu": ["kapali", "acik"],
    "kapali": ["acik"],
}
TALEP_ONCELIK_ADLARI = {"dusuk": "Düşük", "orta": "Orta", "yuksek": "Yüksek", "acil": "Acil"}
HELPDESK_ONCELIKLERI = {"dusuk": "Low", "orta": "Medium", "yuksek": "High", "acil": "Urgent"}
TALEP_KATEGORI_ADLARI = {"satis-oncesi": "Satış öncesi soru", "satis-sonrasi": "Satış sonrası destek"}
# Kategorisi yazılmamış talep Helpdesk ekranından ya da e-postayla açılmıştır. Teknik destek sayılır.
VARSAYILAN_TALEP_KATEGORISI = "satis-sonrasi"
# Helpdesk'in hazır talep türlerinin Türkçe adları. Listede olmayan türün adı olduğu gibi yazılır.
TALEP_TURU_ADLARI = {"Question": "Soru", "Bug": "Hata", "Incident": "Arıza", "Unspecified": "Belirtilmedi"}
# Süre kuralı yazılmamış önceliğin çözüm süresi, dakika.
VARSAYILAN_SLA_DAKIKA = {"acil": 240, "yuksek": 480, "orta": 1440, "dusuk": 4320}
# Çözüm süresi "yaklaşıyor" sayılır: sürenin beşte birinden azı ya da 2 saatten azı kaldıysa.
SLA_YAKLASMA_ORANI = 0.2
SLA_YAKLASMA_DAKIKA = 120
TALEP_METNI_EN_UZUN = 5000

# Denetim kaydının işlem türleri. Sıra sözleşmedeki sıradır.
DENETIM_EYLEM_ADLARI = {
    "kayit-ekleme": "Kayıt ekleme",
    "kayit-degisikligi": "Kayıt değişikliği",
    "birlestirme": "Kayıt birleştirme",
    "silme": "Silme ve geri alma",
    "ice-aktarma": "İçe aktarma",
    "disa-aktarma": "Dışa aktarma",
    "eposta": "E-posta gönderimi",
    "dosya": "Dosya ekleme ve silme",
    "ayar": "Ayar değişikliği",
    "kullanici": "Kullanıcı ve rol değişikliği",
    "odeme": "Ödeme ve abonelik",
    "yapay-zeka": "Yapay zekâ isteği",
}
# Şirket posta kutusunun türleri ve olayda yazan adları. Değer `Email Account.sp_kutu` alanındadır. Kural `crm/posta_kutusu.py` dosyasındadır.
SIRKET_KUTULARI = {"kisisel": "Şirket e-postası", "ortak": "Ortak e-posta"}
ROL_ADLARI = {
    "sahip": "Sahip",
    "muhasebe": "Muhasebe",
    "operasyon": "Operasyon",
    "destek": "Müşteri desteği",
    "ag-lideri": "Ağ lideri",
    "ortak": "Ortak",
}
# Davetle verilebilen roller. Ortak hesabı ortak kaydından açılır, davetle açılmaz.
DAVET_ROLLERI = ("sahip", "muhasebe", "operasyon", "destek")
# Destek formlarının uzunluk sınırları. Değerler ön yüzün örnek API'sindeki şemalarla aynıdır.
TALEP_ACIKLAMASI_EN_UZUN = 4000
HAZIR_YANIT_EN_UZUN = 2000

# Saati olan görevin takvimde kapladığı süre.
SAATLI_GOREV_DAKIKASI = 30
