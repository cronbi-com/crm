"""Frappe CRM tablolarına bu uygulamanın eklediği alanlar ve kod eşlemeleri.

`after_install` kancası uygulama siteye kurulunca, `after_migrate` kancası her `bench migrate` sonunda
`calistir` işlevini çağırır. Frappe Press uygulamayı `install-app` ile kurar. O komut `after_migrate` kancasını
çalıştırmaz. Bu yüzden aynı iş kurulumda da yapılır: yoksa alanlar ilk göçe kadar eklenmezdi.
İşlev yeniden çalışınca zarar vermez. Var olan alanı ve dolu kodu değiştirmez.
Frappe CRM kurulu değilse işlev yalnız site ayarındaki ilk projeyi açar.

Canlı sitede kayıtları Frappe CRM'in kendisi açmıştır. O kayıtların kodu yoktur. `eksik_kodlari_ver` kodları verir.
İş parti parti yapılır ve her parti ayrı kesinleşir. Yarıda kalan iş sonraki çalışmada kaldığı yerden sürer.

Frappe Helpdesk de kuruluysa destek talebine (`HD Ticket`) alan eklenir.
Helpdesk kurulu değilse destek alanları eklenmez. CRM uçları yine çalışır.
"""

import json

import frappe
from frappe.custom.doctype.custom_field.custom_field import create_custom_fields
from frappe.model.naming import make_autoname

from sales_partner_core.crm import anlik_bildirim, erpnext_randevu, segment
from sales_partner_core.crm.sabitler import ACILABILEN_TABLOLAR, KOD_ONEKLERI, VARSAYILAN_ESLEME

MODUL = "Sales Partner Core"
# Bir partide kodlanan kayıt sayısı. Her parti ayrı kesinleşir: tek ve dev bir işlem açılmaz.
PARTI = 1000


def _kod_alani(etiket: str = "Sales Partner kodu") -> dict:
    return {
        "fieldname": "sp_kod",
        "fieldtype": "Data",
        "label": etiket,
        "unique": 1,
        "read_only": 1,
        "no_copy": 1,
        "module": MODUL,
    }


def _esleme_alani(etiket: str, kodlar: str) -> dict:
    """Sözleşme kodunu Frappe CRM kaydına bağlayan alan. Sistem yöneticisi masaüstünde değiştirir.

    Canlı sitede durum, aşama, kaynak ve kayıp nedeni kayıtlarının adı farklı olabilir. O zaman ilk kurulum
    kodu bağlayamaz. Alan yazılabilir olduğu için yönetici bağı kabuk kullanmadan kurar.
    """
    return {**_kod_alani(etiket), "read_only": 0, "description": f"Sales Partner panelindeki karşılığı. Kodlar: {kodlar}."}


def _sahip_alani() -> dict:
    return {
        "fieldname": "sp_sahip",
        "fieldtype": "Link",
        "options": "User",
        "label": "Sales Partner sorumlusu",
        "search_index": 1,
        "module": MODUL,
    }


def _ihtiyac_alani() -> dict:
    return {
        "fieldname": "sp_ihtiyac",
        "fieldtype": "Small Text",
        "label": "Müşterinin ihtiyacı",
        "module": MODUL,
    }


def _ozel_deger_alani() -> dict:
    """Şirketin forma eklediği alanların değerleri. Tanımlar `SP CRM Ozel Alan` tablosundadır.

    Değerler tek alanda JSON olarak durur. Böylece yeni alan için veritabanı yapısı değişmez.
    Aday, fırsat, kurum ve kişi kaydı aynı alanı taşır.
    """
    return {
        "fieldname": "sp_ozel",
        "fieldtype": "Long Text",
        "label": "Şirket alanlarının değerleri (JSON)",
        "hidden": 1,
        "no_copy": 1,
        "module": MODUL,
    }


def _proje_alani(aciklama: str, duzey: int = 0) -> dict:
    """Kaydın ait olduğu proje. Her proje yalnız kendi kaydını görür ve kullanır."""
    return {
        "fieldname": "sp_proje",
        "fieldtype": "Link",
        "options": "SP Proje",
        "label": "Sales Partner projesi",
        "description": aciklama,
        "search_index": 1,
        "permlevel": duzey,
        "module": MODUL,
    }


def _durum_alanlari() -> list[dict]:
    """Adayın durum grupları. Değerler `veri/durum_gruplari.json` dosyasındaki kodlardır.

    Alan masada yalnız okunur. Durumu `aday_durumu.py` yazar: görevi, geçmişi ve genel durumu da o değiştirir.
    """
    adlar = {
        "arama": "Arama durumu",
        "eposta_durumu": "Tanıtım e-postasının durumu",
        "ilgi": "İlgi durumu",
        "tanisma": "Demo ya da kurulum durumu",
        "abonelik": "Abonelik durumu",
        "konu": "Müşterinin ilgisini çeken konu",
        "neden": "Kaydın kapanma nedeni",
    }
    return [
        {"fieldname": f"sp_{ad}", "fieldtype": "Data", "label": etiket, "read_only": 1, "no_copy": 1, "module": MODUL}
        for ad, etiket in adlar.items()
    ]


# Frappe CRM'de karşılığı olmayan bilgiler. Hepsi `sp_` ile başlar.
def _segment_alanlari():
    """Filtreleri ve kuralın son yazdığı değerleri saklar."""
    return [
        *(
            {
                "fieldname": "sp_" + ad,
                "fieldtype": "Small Text" if ad in segment.COKLU or ad == "etiket" else "Data",
                "label": etiket,
                "module": MODUL,
                "no_copy": 1,
            }
            for ad, etiket in segment.ALANLAR.items()
        ),
        {
            "fieldname": "sp_segment_iz",
            "fieldtype": "Long Text",
            "label": "Segment kuralları",
            "module": MODUL,
            "hidden": 1,
            "read_only": 1,
            "no_copy": 1,
        },
    ]


OZEL_ALANLAR = {
    "CRM Lead": [
        *_segment_alanlari(),
        {
            "fieldname": "sp_plan_adayi", "fieldtype": "Check", "label": "Planla açıldı", "module": MODUL,
            "hidden": 1, "read_only": 1, "no_copy": 1, "default": "0",
        },
        {"fieldname": "sp_segment_kaynak", "fieldtype": "Small Text", "label": "Kaynak etiketleri", "module": MODUL},
        *(
            {
                "fieldname": ad,
                "fieldtype": "Data",
                "label": etiket,
                "module": MODUL,
                "hidden": 1,
                "read_only": 1,
                "no_copy": 1,
                "search_index": int(ad != "sp_kurum_adi"),
            }
            for ad, etiket in (
                ("sp_tel1", "İlk telefon anahtarı"),
                ("sp_tel2", "İkinci telefon anahtarı"),
                ("sp_eposta_anahtari", "E-posta anahtarı"),
                ("sp_kurum_adi", "Addan ayrılan kurum"),
            )
        ),
        _kod_alani(),
        _ihtiyac_alani(),
        {"fieldname": "sp_sehir", "fieldtype": "Data", "label": "Şehir", "module": MODUL},
        {"fieldname": "sp_ilce", "fieldtype": "Data", "label": "İlçe", "module": MODUL},
        {"fieldname": "sp_is_merkezi", "fieldtype": "Data", "label": "İş merkezi", "module": MODUL},
        {"fieldname": "sp_son_temas", "fieldtype": "Date", "label": "Son görüşme günü", "module": MODUL},
        *_durum_alanlari(),
        _ozel_deger_alani(),
    ],
    "CRM Deal": [
        _kod_alani(),
        {"fieldname": "sp_ad", "fieldtype": "Data", "label": "Fırsatın adı", "module": MODUL},
        _ihtiyac_alani(),
        _ozel_deger_alani(),
    ],
    "CRM Organization": [
        *_segment_alanlari(),
        _kod_alani(),
        _sahip_alani(),
        {"fieldname": "sp_sehir", "fieldtype": "Data", "label": "Şehir", "module": MODUL},
        {"fieldname": "sp_ilce", "fieldtype": "Data", "label": "İlçe", "module": MODUL},
        {"fieldname": "sp_is_merkezi", "fieldtype": "Data", "label": "İş merkezi", "module": MODUL},
        {
            "fieldname": "sp_ust_kurum",
            "fieldtype": "Link",
            "options": "CRM Organization",
            "label": "Bağlı olduğu kurum",
            "module": MODUL,
        },
        _ozel_deger_alani(),
    ],
    "Contact": [
        _kod_alani(),
        _sahip_alani(),
        _ozel_deger_alani(),
        *_segment_alanlari(),
        *(
            {"fieldname": ad, "fieldtype": "Data", "label": etiket, "module": MODUL}
            for ad, etiket in (("sp_sehir", "Şehir"), ("sp_ilce", "İlçe"), ("sp_is_merkezi", "İş merkezi"))
        ),
    ],
    "CRM Task": [
        _kod_alani(),
        {
            "fieldname": "sp_hatirlatma",
            "fieldtype": "Check",
            "label": "Görev gününde hatırlatılsın",
            "default": "1",
            "module": MODUL,
        },
        {
            # Görevi durum seçimi açtı. Yeni durum seçilince CRM bu görevi kendisi kapatır.
            "fieldname": "sp_durum_gorevi",
            "fieldtype": "Check",
            "label": "Görevi durum seçimi açtı",
            "read_only": 1,
            "no_copy": 1,
            "module": MODUL,
        },
        {
            # Görevi açan durumun grubu. Demo ve kurulum randevusunun grubu `tanisma` olur.
            "fieldname": "sp_durum_grubu",
            "fieldtype": "Data",
            "label": "Görevi açan durum grubu",
            "hidden": 1,
            "read_only": 1,
            "no_copy": 1,
            "module": MODUL,
        },
        {
            # Hızlı kayıtta verilen randevunun türü: arama, ziyaret ya da tanisma. Öteki görevlerde boştur.
            "fieldname": "sp_randevu_turu",
            "fieldtype": "Data",
            "label": "Randevunun türü",
            "hidden": 1,
            "read_only": 1,
            "no_copy": 1,
            "module": MODUL,
        },
        {
            # Randevunun ERPNext'teki `Appointment` kaydı. ERPNext kurulu değilse alan boş kalır.
            "fieldname": "sp_randevu",
            "fieldtype": "Data",
            "label": "ERPNext randevusu",
            "hidden": 1,
            "read_only": 1,
            "no_copy": 1,
            "search_index": 1,
            "module": MODUL,
        },
        {
            # Görevin tamamlandığı gün. Görev hunisi "zamanında tamamlanan" adımını bu günle sayar.
            # Görev yeniden açılınca gün silinir. Bu gün sözleşmede yoktur, yanıta çıkmaz.
            "fieldname": "sp_tamamlanma",
            "fieldtype": "Date",
            "label": "Tamamlandığı gün",
            "read_only": 1,
            "no_copy": 1,
            "module": MODUL,
        },
        {
            # Görevin Microsoft Takvim'deki etkinliğinin kimliği. Google'da bu bağı Frappe'nin `Event` kaydı tutar.
            "fieldname": "sp_ms_etkinlik",
            "fieldtype": "Data",
            "label": "Microsoft Takvim etkinliği",
            "hidden": 1,
            "read_only": 1,
            "no_copy": 1,
            "length": 255,
            "module": MODUL,
        },
        {
            # Etkinliğin durduğu Microsoft hesabı. Aday başka temsilciye geçince etkinlik bu hesaptan silinir.
            "fieldname": "sp_ms_hesabi",
            "fieldtype": "Data",
            "label": "Microsoft Takvim hesabı",
            "hidden": 1,
            "read_only": 1,
            "no_copy": 1,
            "length": 255,
            "module": MODUL,
        },
    ],
    "FCRM Note": [_kod_alani()],
    "CRM Deal Status": [_esleme_alani("Sales Partner aşama kodu", "gorusme, teklif, pazarlik, kazanildi, kaybedildi")],
    "CRM Lead Status": [_esleme_alani("Sales Partner durum kodu", "yeni, gorusuluyor, uygun, kayip, donustu")],
    "CRM Lead Source": [_esleme_alani("Sales Partner kaynak kodu", "web-formu, tavsiye, fuar, telefon")],
    "CRM Lost Reason": [
        _esleme_alani("Sales Partner kayıp nedeni kodu", "fiyat, rakip, zamanlama, ihtiyac-yok, ulasilamadi, diger")
    ],
    # Kullanıcının posta kutusu ve takvim bağlantısının durumu. Kayıt Frappe'nin kendi belirteç kaydıdır.
    "Token Cache": [
        {"fieldname": "sp_adres", "fieldtype": "Data", "label": "Bağlanan hesabın adresi", "read_only": 1, "module": MODUL},
        {
            "fieldname": "sp_son_esitleme",
            "fieldtype": "Datetime",
            "label": "Son eşitleme zamanı",
            "read_only": 1,
            "module": MODUL,
        },
        {
            "fieldname": "sp_hata",
            "fieldtype": "Check",
            "label": "Sağlayıcı belirteci geri çevirdi",
            "read_only": 1,
            "module": MODUL,
        },
        # Bağlanan Microsoft hesabının özeti. Randevunun hangi hesapta durduğunu ayırır.
        {"fieldname": "sp_hesap", "fieldtype": "Data", "label": "Bağlanan hesabın özeti", "hidden": 1, "read_only": 1, "module": MODUL},
        # Microsoft'un değişiklik haberi. Sırrın kendisi saklanmaz, yalnız özeti saklanır: `takvim_bildirimi.py`.
        {"fieldname": "sp_haber", "fieldtype": "Data", "label": "Değişiklik haberi", "hidden": 1, "read_only": 1, "search_index": 1, "module": MODUL},
        {"fieldname": "sp_haber_ozeti", "fieldtype": "Data", "label": "Değişiklik haberinin özeti", "hidden": 1, "read_only": 1, "module": MODUL},
        {"fieldname": "sp_haber_bitisi", "fieldtype": "Datetime", "label": "Değişiklik haberinin bitişi", "hidden": 1, "read_only": 1, "module": MODUL},
    ],
    # Google Takvim'e yazılan CRM görevi. İşaret, kişinin elle açtığı etkinliği korur.
    "Event": [
        {"fieldname": "sp_gorev_etkinligi", "fieldtype": "Check", "label": "CRM görevinin etkinliği", "hidden": 1, "read_only": 1, "no_copy": 1, "module": MODUL},
    ],
    "CRM Product": [
        _proje_alani("Ürünün ait olduğu proje. Her proje yalnız kendi ürünlerini görür ve teklife ekler."),
        {
            "fieldname": "sp_kdv_yuzdesi",
            "fieldtype": "Percent",
            "label": "KDV yüzdesi",
            "module": MODUL,
        },
        {
            # Ürünün özellikleri. Her satır bir özelliktir. Teklif belgesi özellikleri ürün adının altına yazar.
            "fieldname": "sp_ozellikler",
            "fieldtype": "Small Text",
            "label": "Özellikler (her satıra bir özellik)",
            "module": MODUL,
        },
    ],
}


# Helpdesk'te 8. izin düzeyi yalnız destek ekibine açıktır. Müşteri bu alanları okuyamaz ve yazamaz.
HELPDESK_IC_DUZEY = 8
KATEGORI_SECENEKLERI = "\nsatis-oncesi\nsatis-sonrasi"


def _bag_alani(ad: str, tablo: str, etiket: str) -> dict:
    return {
        "fieldname": ad,
        "fieldtype": "Link",
        "options": tablo,
        "label": etiket,
        "search_index": 1,
        "permlevel": HELPDESK_IC_DUZEY,
        "module": MODUL,
    }


def _kategori_alani(duzey: int = 0) -> dict:
    return {
        "fieldname": "sp_kategori",
        "fieldtype": "Select",
        "options": KATEGORI_SECENEKLERI,
        "label": "Destek kategorisi",
        "permlevel": duzey,
        "module": MODUL,
    }


# Destek talebine eklenen alanlar. Kod müşteriye de görünür. Diğer alanlar yalnız ekibe görünür.
# Kodun izin düzeyi 0 kalır. Düzey yükselirse Frappe, müşterinin açtığı talepte kodu siler.
DESTEK_ALANLARI = {
    "HD Ticket": [
        _kod_alani(),
        _kategori_alani(HELPDESK_IC_DUZEY),
        _bag_alani("sp_kisi", "Contact", "Bağlı kişi"),
        _bag_alani("sp_kurum", "CRM Organization", "Bağlı kurum"),
        _bag_alani("sp_firsat", "CRM Deal", "Bağlı fırsat"),
        _bag_alani("sp_aday", "CRM Lead", "Bağlı aday"),
        # Talebin projesi. Yönetim ekibi yalnız kendi projesinin talebini görür.
        _bag_alani("sp_proje", "SP Proje", "Sales Partner projesi"),
    ],
}
# tradehub_core kuruluysa hazır yanıt onun tablosunda durur. Bu uygulama tabloya yalnız iki alan ekler.
# tradehub_core kurulu değilse hazır yanıt Helpdesk'in kendi tablosunda durur: `HD Saved Reply`.
# Hazır yanıt projeye aittir. İki tabloda da kaydın adı başlığıdır ve sitede tektir.
# Bu yüzden projenin gördüğü başlık ayrı alanda durur. Böylece iki proje aynı başlığı kullanabilir.
def _hazir_yanit_alanlari() -> list[dict]:
    return [
        _kod_alani(),
        _kategori_alani(),
        _proje_alani("Hazır yanıtın ait olduğu proje. Her proje yalnız kendi hazır yanıtlarını görür."),
        {
            "fieldname": "sp_baslik",
            "fieldtype": "Data",
            "label": "Projedeki başlık",
            "description": "Projenin gördüğü başlık. Kaydın adı sitede tek olduğu için başlık burada durur.",
            "module": MODUL,
        },
    ]


HAZIR_YANIT_ALANLARI = {
    "Helpdesk Canned Response": _hazir_yanit_alanlari(),
    "HD Saved Reply": _hazir_yanit_alanlari(),
}
# Gönderim hesabı projeye aittir. Bir proje başka projenin hesabıyla e-posta gönderemez.
EPOSTA_HESABI_ALANLARI = {
    "Email Account": [
        _proje_alani("Hesabı gönderimde kullanabilen proje. Boşsa hesap sitenin varsayılan projesine aittir."),
        # Şirket posta kutusu. Alanları yalnız `crm/posta_kutusu.py` yazar. Masada değiştirilemezler.
        *(
            {
                "fieldname": ad,
                "fieldtype": tur,
                "label": etiket,
                "description": aciklama,
                "read_only": 1,
                "no_copy": 1,
                "search_index": 1 if ad == "sp_kutu" else 0,
                "module": MODUL,
            }
            for ad, tur, etiket, aciklama in (
                ("sp_kutu", "Data", "Şirket posta kutusu", "kisisel ya da ortak. Boşsa hesap şirket posta kutusu değildir."),
                ("sp_hata", "Data", "Kutunun hatası", "parola ya da sunucu. Doluysa kutu yeniden bağlanana kadar okunmaz."),
                ("sp_son_esitleme", "Datetime", "Son okuma zamanı", "Kutunun son okunduğu zaman."),
            )
        ),
    ],
}
# Sözleşmedeki "beklemede" durumunun Helpdesk kaydı. Helpdesk 15 bu durumu hazır getirmez.
BEKLEME_DURUMU = "Paused"
# Satış rollerinin ürün tablosundaki izinleri.
URUN_IZINLERI = {
    "Sales Manager": {"read": 1, "write": 1, "create": 1},
    "Sales User": {"read": 1, "write": 0, "create": 0},
}


def crm_kurulu() -> bool:
    return "crm" in frappe.get_installed_apps()


def helpdesk_kurulu() -> bool:
    return "helpdesk" in frappe.get_installed_apps()


def tablo_var(tablo: str) -> bool:
    return bool(frappe.db.exists("DocType", tablo))


def taraflari_guncelle() -> None:
    """Eski çift rolü ve yalnız o role ait kural izini birlikte taşır."""
    for tablo in ("CRM Lead", "Contact", "CRM Organization"):
        while satirlar := frappe.get_all(
            tablo, filters={"sp_taraf": segment.ESKI_TARAF}, fields=["name", "sp_segment_iz"], limit=PARTI
        ):
            for satir in satirlar:
                alanlar = {"sp_taraf": segment.IKI_TARAF}
                iz = json.loads(satir.sp_segment_iz or "{}")
                if iz.get("taraf", {}).get("deger") == segment.ESKI_TARAF:
                    iz["taraf"]["deger"] = segment.IKI_TARAF
                    alanlar["sp_segment_iz"] = json.dumps(iz, ensure_ascii=False, sort_keys=True)
                frappe.db.set_value(tablo, satir.name, alanlar, update_modified=False)


def calistir() -> None:
    ilk_projeyi_ac()
    if not crm_kurulu():
        return
    alanlar = dict(OZEL_ALANLAR)
    if helpdesk_kurulu():
        alanlar.update(DESTEK_ALANLARI)
        bekleme_durumunu_kur()
    alanlar.update({tablo: tanim for tablo, tanim in HAZIR_YANIT_ALANLARI.items() if tablo_var(tablo)})
    alanlar.update(EPOSTA_HESABI_ALANLARI)
    create_custom_fields(alanlar, ignore_validate=True)
    taraflari_guncelle()
    urun_izinlerini_kur()
    eslesmeleri_kur()
    eksik_kodlari_ver()
    kullanici_kodlarini_ver()
    ozel_alan_projelerini_yaz()
    eposta_durumlarini_yaz()
    randevu_gruplarini_yaz()
    erpnext_randevu.eksikleri_ac()
    anlik_bildirim.anahtari_kur()
    # İş modülü bu dosyayı kullanan modülleri yükler. Bu yüzden burada yüklenir.
    from sales_partner_core.crm import posta_kutusu, sabah_isi

    posta_kutusu.kapali_hesaplari_temizle()
    sabah_isi.kur()


def uygulama_kurulunca(ad: str) -> None:
    """Siteye sonradan kurulan uygulamanın tablolarına alanlarımızı ekler. Göç beklenmez."""
    if ad in ("crm", "helpdesk"):
        calistir()


def randevu_gruplarini_yaz() -> None:
    """Görevin grubu yazılmadan önce verilmiş randevuları işaretler. İşaretsiz randevu, ilk aramada kapanırdı."""
    gorevler = frappe.get_all(
        "CRM Task",
        filters={
            "sp_durum_gorevi": 1,
            "sp_durum_grubu": ("is", "not set"),
            "status": ("not in", ("Done", "Canceled")),
            "reference_doctype": "CRM Lead",
            "title": ("like", "%yapın. Saat %"),
        },
        fields=["name", "reference_docname"],
        limit=0,
    )
    planli = set(frappe.get_all("CRM Lead", filters={"name": ("in", [g.reference_docname for g in gorevler]), "sp_tanisma": "planlandi"}, pluck="name", limit=0)) if gorevler else set()
    for g in gorevler:
        if g.reference_docname in planli:
            frappe.db.set_value("CRM Task", g.name, "sp_durum_grubu", "tanisma", update_modified=False)


def eposta_durumlarini_yaz() -> None:
    """Durum grupları gelmeden önce gönderilen tanıtım e-postalarını adaya yazar. Yazılmış duruma dokunmaz."""
    if not tablo_var("SP Eposta Gonderimi"):
        return
    gonderimler = frappe.get_all(
        "SP Eposta Gonderimi",
        filters={"tur": "tanitim", "belge_turu": "CRM Lead"},
        fields=["belge_adi", "durum"],
        order_by="creation asc",
        limit=0,
    )
    # Son gönderim geçerlidir.
    son = {g.belge_adi: "ulasmadi" if g.durum == "hata" else "gonderildi" for g in gonderimler}
    if not son:
        return
    for ad in frappe.get_all(
        "CRM Lead", filters={"name": ("in", list(son)), "sp_eposta_durumu": ("is", "not set")}, pluck="name", limit=0
    ):
        frappe.db.set_value("CRM Lead", ad, "sp_eposta_durumu", son[ad], update_modified=False)


def ilk_projeyi_ac() -> None:
    """`sp_ilk_proje` site ayarı doluysa ve sitede hiç proje yoksa projeyi açar. Ayrıntı `ilk_kurulum.py` dosyasındadır.

    Bozuk ayar göçü durdurmaz. Uyarı göç çıktısına ve hata kaydına yazılır.
    """
    from sales_partner_core.crm import ilk_kurulum

    try:
        sonuc = ilk_kurulum.ayardan_kur()
    except Exception:
        frappe.log_error(title="Sales Partner: ilk proje açılamadı")
        print("Sales Partner: `sp_ilk_proje` ayarındaki proje açılamadı. Ayrıntı hata kaydındadır.")
        return
    for cumle in [*sonuc["yapilanlar"], *sonuc["uyarilar"]] if sonuc else []:
        print(f"Sales Partner: {cumle}")


def ozel_alan_projelerini_yaz() -> None:
    """Projesi yazılmamış eski özel alan tanımlarına sitenin varsayılan projesini yazar.

    Özel alan tanımı projeye aittir. Eski tanımda proje yoktur. Varsayılan proje belirsizse tanıma dokunulmaz.
    O durumda yönetici `sp_varsayilan_proje` ayarını yazar ve `bench migrate` komutunu yeniden çalıştırır.
    """
    from sales_partner_core.crm.yetki import varsayilan_proje

    proje = varsayilan_proje()
    if not proje or not frappe.db.exists("DocType", "SP CRM Ozel Alan"):
        return
    for ad in frappe.get_all("SP CRM Ozel Alan", filters={"proje": ("is", "not set")}, pluck="name", limit=5000):
        frappe.db.set_value("SP CRM Ozel Alan", ad, "proje", proje, update_modified=False)


def bekleme_durumunu_kur() -> None:
    """Helpdesk'te "Paused" durumu yoksa açar. Durumun türü de "Paused" olur.

    Helpdesk "Replied" durumunu da "Paused" türünde tutar. Sözleşme ise yanıtlanan talebi
    ve bekleyen talebi ayırır. Bu yüzden ikinci bir durum gerekir.
    """
    if frappe.db.exists("HD Ticket Status", BEKLEME_DURUMU):
        return
    frappe.get_doc(
        {
            "doctype": "HD Ticket Status",
            "label_agent": BEKLEME_DURUMU,
            "label_customer": "On Hold",
            "category": "Paused",
            "color": "Gray",
            "enabled": 1,
        }
    ).insert()


def urun_izinlerini_kur() -> None:
    """Satış rollerine ürün tablosunun iznini verir. Rolün kuralı varsa ona dokunmaz.

    Frappe CRM 1.56 bu tabloyu yalnız sistem yöneticisine açar. O zaman satış ekibi teklif hazırlayamaz.
    Sonraki sürümler iki satış rolüne de izin verir. Burada satış kullanıcısı yalnız okur.
    Ürünü kimin değiştireceğini ayrıca `urun.py` denetler. Proje ayrımını `proje_izni.py` uygular.
    """
    from frappe.permissions import setup_custom_perms

    eksik = [rol for rol in URUN_IZINLERI if rol not in {p.role for p in frappe.get_meta("CRM Product").permissions}]
    if not eksik:
        return
    # Özel kural yazılınca hazır kurallar okunmaz. Bu işlev önce hazır kuralları özel kurala kopyalar.
    setup_custom_perms("CRM Product")
    for rol in eksik:
        frappe.get_doc(
            {
                "doctype": "Custom DocPerm",
                "parent": "CRM Product",
                "parenttype": "DocType",
                "parentfield": "permissions",
                "role": rol,
                "permlevel": 0,
                **URUN_IZINLERI[rol],
            }
        ).insert(ignore_permissions=True)
    frappe.clear_cache(doctype="CRM Product")


def eslesmeleri_kur() -> None:
    """Sözleşme kodlarını Frappe CRM'in hazır kayıtlarına bağlar. Dolu eşlemeye dokunmaz.

    Aday kaynağı sitede yoksa açılır. Örnek: Frappe CRM 1.56 "Web Form" kaynağını hazır getirmez.
    """
    for tablo, eslesme in VARSAYILAN_ESLEME.items():
        for kod, ad in eslesme.items():
            if frappe.db.exists(tablo, {"sp_kod": kod}):
                continue
            if not frappe.db.exists(tablo, ad):
                ad_alani = ACILABILEN_TABLOLAR.get(tablo)
                if not ad_alani:
                    continue
                ad = frappe.get_doc({"doctype": tablo, ad_alani: ad}).insert(ignore_permissions=True).name
            if frappe.db.get_value(tablo, ad, "sp_kod"):
                continue
            # Yalnız eşleme kodu yazılır. Kaydın kendi kuralları bu alanla ilgilenmez.
            frappe.db.set_value(tablo, ad, "sp_kod", kod, update_modified=False)


def _kodsuz_kosulu(tablo: str) -> str:
    """Kodu olmayan kayıtların SQL koşulu. Koşul `sp_kod` dizinini kullanır: kodsuz kayıt yoksa sorgu hemen biter."""
    kosul = "(`sp_kod` is null or `sp_kod` = '')"
    if tablo == "Contact":
        # Kullanıcı hesabının kendi kişi kartı CRM kişisi sayılmaz.
        kosul += " and (`user` is null or `user` = '')"
    return kosul


def kodsuz_sayisi(tablo: str) -> int:
    return int(frappe.db.sql(f"select count(*) from `tab{tablo}` where {_kodsuz_kosulu(tablo)}")[0][0])


def kodlanan_tablolar() -> list[str]:
    """Kod alanı olan tablolar. Helpdesk ya da tradehub_core kurulu değilse o tablolar listede olmaz."""
    return [tablo for tablo in KOD_ONEKLERI if tablo_var(tablo) and frappe.get_meta(tablo).has_field("sp_kod")]


def _numara_ayir(onek: str, adet: int) -> int:
    """Kod sayacından `adet` numara ayırır ve ilk numarayı döner.

    Sayaç tek sorguda açılır ya da artırılır ve satırı kilitlenir. Böylece sayaç hiç yokken bile
    aynı anda çalışan iki süreç aynı numarayı almaz ve biri hatayla durmaz.
    """
    sayac = f"{onek}-"
    frappe.db.sql(
        "insert into `tabSeries` (`name`, `current`) values (%s, %s) on duplicate key update `current` = `current` + %s",
        (sayac, adet, adet),
    )
    return int(frappe.db.sql("select `current` from `tabSeries` where `name` = %s", (sayac,))[0][0]) - adet + 1


def kodlari_yaz(tablo: str, satirlar: list[tuple[str, str]]) -> None:
    """Bir partinin kodlarını tek sorguyla yazar. `satirlar`: `(kayıt adı, kod)` ikilileri.

    Yalnız kod yazılır. Kaydın `modified` ve `modified_by` değeri değişmez. Böylece açık formlar eskimez.
    Sorgu doğrudan çalışır: belge kancaları, bildirim ve e-posta tetiklenmez.
    """
    if not satirlar:
        return
    durumlar = " ".join("when %s then %s" for _ in satirlar)
    yerler = ", ".join("%s" for _ in satirlar)
    girdiler = [deger for ad, kod in satirlar for deger in (ad, kod)] + [ad for ad, _ in satirlar]
    frappe.db.sql(
        f"update `tab{tablo}` set `sp_kod` = case `name` {durumlar} end where `name` in ({yerler}) and {_kodsuz_kosulu(tablo)}",
        girdiler,
    )


def _eski_hatirlatmalari_kapat(adlar: list[str]) -> None:
    """Kurulumdan önce açılmış ve günü geçmiş görevin hatırlatmasını kapatır.

    `sp_hatirlatma` alanı eklenince bütün eski görevlerde açık olur. Kapatılmazsa kullanıcı ilk girişinde
    günü aylar önce geçmiş her görev için bir hatırlatma alır. Günü bugün ya da ileride olan görev hatırlatılır.
    Günü yazılmamış görev açıldığı günün görevi sayılır. Kural listedeki kuralla aynıdır.
    """
    from sales_partner_core.crm.depo import bugun

    yerler = ", ".join("%s" for _ in adlar)
    frappe.db.sql(
        f"update `tabCRM Task` set `sp_hatirlatma` = 0 where `name` in ({yerler}) and coalesce(`due_date`, date(`creation`)) < %s",
        [*adlar, bugun()],
    )


def eksik_kodlari_ver(parti: int = PARTI, kesinlestir=None, tablolar: tuple[str, ...] | None = None) -> dict[str, int]:
    """Bu uygulamadan önce açılmış kayıtlara kod verir. `tablo -> kodlanan kayıt sayısı` döner.

    - Kayıtlar açılış sırasıyla kodlanır. Aynı anda açılan kayıtlar ada göre sıralanır. Örnek: ADY-0001.
    - İş parti parti yapılır. Her parti ayrı kesinleşir. Süreç yarıda kesilirse kesinleşen kodlar kalır.
    - Sonraki çalışma kalan kayıtları sıradaki numaralarla kodlar. Dolu koda dokunulmaz.
    - Kodsuz kayıt yoksa işlev tablo başına tek bir sorgu yapar ve hiçbir şey yazmaz.
    `kesinlestir` her partiden sonra çağrılır. Verilmezse işlem kesinleştirilir. Testte kesinleştirme yapılmaz:
    test kendi geri alma noktasını korur.
    """
    if kesinlestir is None:
        kesinlestir = (lambda: None) if frappe.flags.in_test else frappe.db.commit
    sonuc = {}
    for tablo in kodlanan_tablolar():
        if tablolar and tablo not in tablolar:
            continue
        onek, kosul, toplam = KOD_ONEKLERI[tablo], _kodsuz_kosulu(tablo), 0
        while True:
            # Sistem işi: geri doldurma bütün kayıtları görür. Kullanıcıya veri dönmez.
            adlar = frappe.db.sql(
                f"select `name` from `tab{tablo}` where {kosul} order by `creation` asc, `name` asc limit %s", (int(parti),), pluck=True
            )
            if not adlar:
                break
            ilk = _numara_ayir(onek, len(adlar))
            if tablo == "CRM Task":
                _eski_hatirlatmalari_kapat(adlar)
            kodlari_yaz(tablo, [(ad, f"{onek}-{ilk + sira:04d}") for sira, ad in enumerate(adlar)])
            toplam += len(adlar)
            kesinlestir()
        sonuc[tablo] = toplam
        if toplam:
            print(f"Sales Partner: {tablo} tablosunda {toplam} eski kayda kod verildi.")
    return sonuc


def kullanici_kodlarini_ver() -> None:
    """Kodu olmayan kullanıcı profiline kod verir. Profiller açılış sırasıyla kodlanır. Örnek: KLN-0001."""
    from sales_partner_core.sales_partner_core.doctype.sp_kullanici_profili.sp_kullanici_profili import KOD_SERISI

    if not frappe.get_meta("SP Kullanici Profili").has_field("kod"):
        return
    # Sistem işi: yama bütün profilleri görür. Kullanıcıya veri dönmez.
    adlar = frappe.get_all(
        "SP Kullanici Profili", filters={"kod": ("is", "not set")}, pluck="name", order_by="creation asc, name asc"
    )
    for ad in adlar:
        frappe.db.set_value("SP Kullanici Profili", ad, "kod", make_autoname(KOD_SERISI), update_modified=False)
