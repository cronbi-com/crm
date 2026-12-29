"""CRM e-posta uçları: seçenekler, önizleme, gönderim, ayarlar, bağlantı sınaması ve teklif PDF'i.

Alıcıyı, metni, eki ve teklif belgesini sunucu hazırlar. Ön yüz yalnız gösterir.
Sağlayıcı Mailgun'dur. Gönderimin iki yolu vardır. Yolu `SP Eposta Ayarlari` kaydı seçer.

1. `frappe-hesabi`: Olağan yol. E-posta Frappe'nin e-posta kuyruğuna girer.
   Kuyruk e-postayı adı ayarlarda yazan "Email Account" kaydının SMTP bilgisiyle gönderir.
   Yeniden denemeyi ve gönderim durumunu Frappe yürütür.
2. `mailgun-api`: E-posta arka plan işinde Mailgun'ın HTTP adresine gönderilir.

Her gönderim için üç kayıt açılır:
- `SP Eposta Gonderimi`: gönderimin durumu ve tekrar önleme anahtarı,
- `Communication`: Frappe CRM'in zaman akışında görünen e-posta kaydı,
- `SP CRM Hareket`: bu uygulamanın geçmişindeki e-posta olayı.

Gönderimin sonucu, nedenleri ve yeniden gönderme `eposta_sonucu.py` dosyasındadır.

İmza oturumdaki kullanıcınındır. Ad, unvan, telefon ve e-posta `SP Kullanici Imzasi` kaydından gelir.
Kullanıcı adını ya da e-postasını yazmadıysa hesabındaki değer kullanılır.
Unvanını ya da telefonunu yazmadıysa ayarlardaki ortak değer kullanılır.

Kullanıcı e-postanın metnini şablonun üstünde değiştirir. Değişen metinler `SP Eposta Taslagi` kaydında durur.
Taslak kullanıcıya ve kayda özeldir. Bir müşteriye yazılan metin başka müşteriye gitmez. E-posta gidince taslak silinir.

Kısa e-postada (`kisa`) şablon yoktur. Kullanıcı konuyu ve düz metni yazar, imza eklenir.
CC, BCC ve dosya ekinin kuralları `eposta_ekleri.py` dosyasındadır. Üç e-posta türü de bu kuralları kullanır.

Teklif belgesi `teklif_belgesi.py` dosyasındadır. PDF'i `pdf_uret` işlevi wkhtmltopdf ile üretir.

Gizli anahtarlar `Password` alanındadır. Değerleri yanıta ve günlüğe yazılmaz.

Ayarlar projeye aittir. `SP Eposta Ayarlari` tablosunda her projenin bir kaydı vardır. Kaydın adı projenin kodudur.
- Proje oturumdan gelir. Gönderim, önizleme, imza ve teklif belgesi çağıranın projesinin ayarını kullanır.
- Gönderim kaydı (`SP Eposta Gonderimi`) projesini taşır. Arka plan işi ayarı bu projeden okur.
- Gönderim hesabı (`Email Account`) da projeye aittir. Bir proje başka projenin hesabıyla gönderemez.
- Mailgun bildirimi yalnız imzasını doğrulayan projenin gönderimini değiştirir.
"""

import datetime
import hashlib
import hmac
import json
import re
import time

import frappe
import requests
from frappe.utils import get_datetime, now_datetime
from frappe.utils.password import get_decrypted_password

from sales_partner_core.baglam import ApiHatasi, Baglam, ayni_anda_yazmaya_izin_ver, kayit_yok, yetki_yok
from sales_partner_core.bicim import _tr_bicim, _yuvarla, gun_metni, kurussuz_tutar_metni, json_kaydi
from sales_partner_core.crm import eposta_sablonu as sablon
from sales_partner_core.crm import teklif_belgesi as belge_sablonu
from sales_partner_core.crm import aday_durumu, denetim, durum_gruplari, eposta_ekleri, eposta_sonucu, posta_sunucusu, randevu
from sales_partner_core.crm.depo import Depo, zaman_metni  # noqa: F401 - `destek.py` zamanı buradan okur
from sales_partner_core.crm.eposta_resmi import resimleri_ayir
from sales_partner_core.crm.kayitlar import hareket_yaz, musteriye_kurum_adi, nesne, surum_eski, ust_kaydi_kilitle
from sales_partner_core.crm.sabitler import HAZIR_METIN_PROJELERI, TABLOLAR
from sales_partner_core.crm.sema import AYAR_BOLUMLERI, form_semasi, semayla_dogrula
from sales_partner_core.crm.teklif import fiyatlari_dogrula, suresi_doldu, suresi_doldu_mu, teklif_bul
from sales_partner_core.crm.teklif_baglantisi import (
    baglanti_olustur,
    baglantinin_belgesi,
    belgeyi_esitle,
    kilitli_baglanti,
    musterinin_belgesi,
    onay_bilgisi,
    onaylanan_belge,
    teklifi_kilitle,
)
from sales_partner_core.crm.yetki import kullanicinin_projesi, projesinde, yazma_izni

AYAR_TABLOSU = "SP Eposta Ayarlari"
GONDERIM_TABLOSU = "SP Eposta Gonderimi"
IMZA_TABLOSU = "SP Kullanici Imzasi"
TASLAK_TABLOSU = "SP Eposta Taslagi"
IMZA_ALANLARI = ("ad", "unvan", "telefon", "eposta")
TURLER = ("tanitim", "teklif", "kisa")
# Bir e-postada değiştirilebilen metnin sınırı. Hazır metinlerin toplamı bu sayının çok altındadır.
EN_COK_METIN = 200
EN_UZUN_TASLAK = 100_000
METIN_ANAHTARI = re.compile(r"[a-z0-9:_-]{1,140}")
GIZLI_ALANLAR = ("api_anahtari", "webhook_anahtari")
# Sunucu yalnız bu Mailgun adreslerine istek gönderir. Liste ayar formundaki seçeneklerle aynıdır.
MAILGUN_TABANLARI = ("https://api.mailgun.net", "https://api.eu.mailgun.net")
MAILGUN_SURESI = 20
BILDIRIM_ADRESI = "/api/method/sales_partner_core.eposta.mailgun_olayi"
# Mailgun bildirimi bu süreden eskiyse reddedilir.
BILDIRIM_OMRU = 15 * 60
# Mailgun olayı -> gönderimin durumu. Listede olmayan olay durumu değiştirmez.
OLAY_DURUMLARI = {"delivered": "teslim", "failed": "hata", "rejected": "hata"}
TEKLIF_GIRISI = (
    "Görüşmemizde konuştuğumuz fiyat teklifini hazırladık.\nTeklifin ayrıntısı ekteki PDF dosyasındadır."
)
# Paketli teklifte müşterinin yapacağı iş vardır. Hazır metin bu işi de söyler.
PAKETLI_TEKLIF_GIRISI = (
    "Görüşmemizde konuştuğumuz fiyat teklifini hazırladık.\n"
    "Paketinizi web sayfasında seçin. Bunun için “Paketinizi seçin” yazısına basın.\n"
    "Teklifin ayrıntısı ekteki PDF dosyasındadır."
)
TEKLIF_KAPANISI = "Sorunuz olursa bu e-postayı yanıtlayabilirsiniz."
DOVIZ_SIMGELERI = {"USD": "$", "EUR": "€"}
METIN_YOK_CUMLESI = "Bu projenin teklif belgesi ve e-posta metni henüz hazır değil. Yöneticinize haber verin."
KUYRUK_CUMLESI = eposta_sonucu.CUMLELER["kuyrukta"]
# Mailgun işi bu süre içinde sonuç yazmadıysa iş yarıda kalmıştır. Sonuç beklenmez.
ISIN_OMRU = 60 * 60
# wkhtmltopdf seçenekleri. Belge sayfayı kendi doldurur: kenar boşluğu sıfırdır ve küçültme kapalıdır.
# Belge betik çalıştırmaz ve sunucudaki dosyaları okuyamaz.
PDF_SECENEKLERI = {
    "page-size": "A4",
    "orientation": "Portrait",
    "margin-top": "0",
    "margin-bottom": "0",
    "margin-left": "0",
    "margin-right": "0",
    "disable-smart-shrinking": "",
    "print-media-type": "",
    "encoding": "UTF-8",
    "disable-javascript": "",
    "disable-local-file-access": "",
    "quiet": "",
}


def adres_yok() -> ApiHatasi:
    return ApiHatasi(409, "eposta-yok", "Bu kaydın e-posta adresi yok. Önce e-posta adresini yazın.")


def hazir_degil() -> ApiHatasi:
    return ApiHatasi(409, "eposta-hazir-degil", "E-posta ayarları eksik. İşletme sahibi ayarları tamamlamalı.")


def metin_yok() -> ApiHatasi:
    return ApiHatasi(409, "hazir-metin-yok", METIN_YOK_CUMLESI)


def hazir_metin_var(proje: str | None) -> bool:
    """Projenin teklif belgesi ve e-posta metni var mı? Örnek veri yüklüyken bütün projeler hazır metni kullanır."""
    from sales_partner_core.crm.yollar import ornek_veri_mi

    return proje in HAZIR_METIN_PROJELERI or ornek_veri_mi()


def alan_hatasi(mesaj: str) -> ApiHatasi:
    return ApiHatasi(400, "alan-gecersiz", mesaj)


def metin(deger) -> str:
    return deger.strip() if isinstance(deger, str) else ""


def para(deger: float, birim: str) -> str:
    if birim == "TRY":
        return kurussuz_tutar_metni(deger)
    return f"{DOVIZ_SIMGELERI[birim]}{_tr_bicim(_yuvarla(deger, 2), 2, 2)}"


def yuzde(oran: float) -> str:
    sayi = round(oran * 10_000) / 100
    return "%" + (str(int(sayi)) if float(sayi).is_integer() else str(sayi)).replace(".", ",")


# --- Ayarlar -------------------------------------------------------------------


def acik_alan_adlari() -> list[str]:
    """Ayar formunun gizli olmayan alanları. Liste form şemasından okunur."""
    return [ad for ad in form_semasi("eposta-ayarlari", {})["properties"] if ad not in GIZLI_ALANLAR]


def ayar_belgesi(proje: str | None, kilitle: bool = False):
    """Projenin e-posta ayarları. Projenin kaydı yoksa boş ve kaydedilmemiş bir kayıt döner.

    Ayar kaydını her rol dolaylı kullanır: gönderen satırı ve imza buradan gelir.
    Kullanıcıların bu tabloda Frappe izni yoktur. Yanıta yalnız gerekli alanlar çıkar.
    Kayıt adıyla okunur. Ad projenin kodudur ve oturumdan gelir. Başka projenin kaydı okunamaz.
    """
    if proje and frappe.db.exists(AYAR_TABLOSU, proje):
        return frappe.get_doc(AYAR_TABLOSU, proje, for_update=kilitle)
    belge = frappe.new_doc(AYAR_TABLOSU)
    belge.proje = proje
    return belge


def alanlar(belge) -> dict[str, str]:
    return {ad: str(belge.get(ad)) for ad in acik_alan_adlari() if belge.get(ad)}


def anahtar_var(belge, alan: str) -> bool:
    return bool(belge.get_password(alan, raise_exception=False))


def hazir_mi(belge) -> bool:
    if not belge.gonderen_adresi:
        return False
    if belge.gonderim_yolu == "mailgun-api":
        return bool(belge.alan_adi) and anahtar_var(belge, "api_anahtari")
    return bool(belge.eposta_hesabi)


def alan_adi(adres: str | None) -> str:
    parcalar = (adres or "").split("@")
    return parcalar[1].lower() if len(parcalar) > 1 else ""


def kullanici_adresi(b: Baglam) -> str:
    return frappe.db.get_value("User", b.kullanici, "email") or b.kullanici


def _baslik_adi(ad: str) -> str:
    """Gönderen satırındaki ad. Adı kullanıcı yazar. Satırı bozan işaretler ve satır sonları atılır."""
    return " ".join(re.sub(r"[^\w .'’-]+", " ", ad).split())


def gonderen_bilgisi(b: Baglam, belge) -> tuple[str, str]:
    """Gönderen satırını ve yanıt adresini belirler.

    Kullanıcının adresi gönderen alan adındaysa e-posta kullanıcı adına gider.
    Alan adı farklıysa e-posta sabit adresten gider ve yanıt kullanıcıya döner.
    Böylece Mailgun doğrulanmamış alan adından gönderim yapmaz.
    """
    sabit_adres = belge.gonderen_adresi or ""
    sabit = f"{belge.gonderen_adi or ''} <{sabit_adres}>"
    if belge.gonderen_kisi == "sabit":
        return sabit, belge.yanit_adresi or sabit_adres
    adres = kullanici_adresi(b)
    if alan_adi(adres) and alan_adi(adres) == alan_adi(sabit_adres):
        return f"{_baslik_adi(imza_bul(b, belge)['ad'])} <{adres}>", adres
    return sabit, adres


def imza_bul(b: Baglam, ayar) -> dict:
    """E-postanın ve teklif belgesinin imzası. İmza oturumdaki kullanıcınındır.

    Kullanıcı adını ya da e-postasını yazmadıysa hesabındaki değer kullanılır.
    Unvanını ya da telefonunu yazmadıysa ayarlardaki ortak değer kullanılır.
    """
    # İç tablo. Süzgeç oturumdaki kullanıcının kendi imzasını okur.
    kendi = frappe.db.get_value(IMZA_TABLOSU, {"kullanici": b.kullanici}, IMZA_ALANLARI, as_dict=True) or {}
    return {
        "ad": kendi.get("ad") or b.ad,
        "unvan": kendi.get("unvan") or ayar.imza_unvani or "",
        "telefon": kendi.get("telefon") or ayar.imza_telefonu or "",
        "eposta": kendi.get("eposta") or kullanici_adresi(b),
    }


def metin_projesi(proje: str | None) -> str:
    """Metni, logosu ve renkleri kullanılacak proje. Örnek veride bütün projeler ön yüzün örnek metnini kullanır."""
    from sales_partner_core.crm.yollar import ornek_veri_mi

    return sablon.KOK_PROJE if ornek_veri_mi() else proje


def imza_kurumu(b: Baglam, ayar) -> str:
    """Destek yanıtının imzasındaki kurum adı. Hazır metni olmayan projede ayardaki firma ya da proje adı yazılır."""
    if hazir_metin_var(b.proje):
        return sablon.marka(metin_projesi(b.proje))
    return ayar.firma_adi or frappe.db.get_value("SP Proje", b.proje, "ad") or ""


def imza_getir(b: Baglam) -> dict:
    return imza_bul(b, ayar_belgesi(b.proje))


def imza_yaz(b: Baglam, govde) -> dict:
    """Kullanıcı yalnız kendi imzasını değiştirir. İstekte olmayan alan değişmez.

    Boş gönderilen alan hazır değere döner: ad ve e-posta hesaptan, unvan ve telefon ayarlardan gelir.
    İmzadaki e-posta adresi yalnız görünen adrestir. Gönderen ve yanıt adresi hesaptan gelmeye devam eder.

    İmza bir CRM kaydı değildir. Bu yüzden `yazma_izni` aranmaz: muhasebe de kendi imzasını yazar.
    """
    istek = nesne(nesne(govde).get("alanlar"))
    # Boş metin alanı siler. Şema boş e-posta adresini kabul etmez, bu yüzden yalnız dolu alanlar denetlenir.
    bos = {ad for ad in IMZA_ALANLARI if ad in istek and istek[ad] in (None, "")}
    gelen, mesaj = semayla_dogrula(form_semasi("eposta-imza", {}), {ad: d for ad, d in istek.items() if ad not in bos})
    if mesaj:
        raise alan_hatasi(mesaj)
    alanlar = {ad: metin(gelen.get(ad)) or None for ad in IMZA_ALANLARI if ad in istek}
    ad = frappe.db.get_value(IMZA_TABLOSU, {"kullanici": b.kullanici}, "name")
    kayit = frappe.get_doc(IMZA_TABLOSU, ad, for_update=True) if ad else frappe.new_doc(IMZA_TABLOSU)
    kayit.update({"kullanici": b.kullanici, **alanlar})
    # İç tablo. Kullanıcıların bu tabloda Frappe izni yoktur. Yetkiyi oturum denetimi verir.
    # Kayıt oturumdaki kullanıcının adıyla açılır. Kullanıcı başkasının imzasına yazamaz.
    kayit.save(ignore_permissions=True)
    return imza_bul(b, ayar_belgesi(b.proje))


def uc_noktalari(belge) -> list[dict]:
    taban = belge.api_tabani or ""
    alan = belge.alan_adi or ""
    return [
        {
            "ad": "Kayıtlı e-posta hesabı",
            "yontem": "SMTP",
            "adres": belge.eposta_hesabi or "",
            "aciklama": "Sistem e-postayı bu hesapla gönderir.",
        },
        {
            "ad": "Mailgun: e-posta gönderimi",
            "yontem": "POST",
            "adres": f"{taban}/v3/{alan}/messages",
            "aciklama": "Gönderim yolu “Doğrudan Mailgun ile” ise sistem e-postayı bu adrese yollar.",
        },
        {
            "ad": "Mailgun: teslim olayları",
            "yontem": "GET",
            "adres": f"{taban}/v3/{alan}/events",
            "aciklama": "Sistem e-postanın teslim edilip edilmediğini bu adresten okur.",
        },
        {
            "ad": "Mailgun: alan adı durumu",
            "yontem": "GET",
            "adres": f"{taban}/v4/domains/{alan}",
            "aciklama": "Bağlantı sınaması alan adının doğrulandığını bu adresten denetler.",
        },
        {
            "ad": "Mailgun bildirim adresi",
            "yontem": "POST",
            "adres": BILDIRIM_ADRESI,
            "aciklama": "Mailgun teslim sonucunu bu adrese bildirir. Adresi Mailgun paneline yazın.",
        },
    ]


def surum(belge) -> str:
    return str(belge.modified or "0")


def ayar_yaniti(belge) -> dict:
    hazir = hazir_mi(belge)
    return {
        "alanlar": alanlar(belge),
        "api_anahtari_var": anahtar_var(belge, "api_anahtari"),
        "webhook_anahtari_var": anahtar_var(belge, "webhook_anahtari"),
        "hazir": hazir,
        "durum_cumlesi": "E-posta gönderimi hazır."
        if hazir
        else "E-posta gönderimi hazır değil. Eksik alanları doldurun.",
        "uc_noktalari": uc_noktalari(belge),
        "surum": surum(belge),
    }


def sahip_olmali(b: Baglam) -> None:
    """Ayarları yalnız işletme sahibi görür ve değiştirir."""
    if b.rol != "sahip":
        raise yetki_yok()


def ayarlari_getir(b: Baglam) -> dict:
    sahip_olmali(b)
    return ayar_yaniti(ayar_belgesi(b.proje))


# Bölümün denetim kaydındaki cümlesi. Bölüm yazılmadıysa bütün form gelir.
BOLUM_CUMLELERI = {
    None: "e-posta ayarlarını değiştirdi.",
    "eposta-gonderimi": "e-posta ayarlarını değiştirdi.",
    "teklif-kosullari": "teklif koşullarını değiştirdi.",
    "yardim-kisileri": "yardım ekranındaki kişileri değiştirdi.",
}


def ayarlari_yaz(b: Baglam, govde) -> dict:
    """Ayarları kaydeder. `bolum` gelirse yalnız o bölümün alanları doğrulanır ve yazılır. Öteki alanlar değişmez."""
    sahip_olmali(b)
    govde = nesne(govde)
    bolum = govde.get("bolum")
    if bolum is not None and (not isinstance(bolum, str) or bolum not in AYAR_BOLUMLERI):
        raise ApiHatasi(400, "bolum-gecersiz", "Bu ayar bölümü tanınmıyor.")
    sema = form_semasi(bolum or "eposta-ayarlari", {})
    gelen, mesaj = semayla_dogrula(sema, nesne(govde.get("alanlar")))
    if mesaj:
        raise alan_hatasi(mesaj)
    # Kayıt çağıranın projesinin kaydıdır. Proje oturumdan gelir, istekten gelmez.
    belge = ayar_belgesi(b.proje, kilitle=True)
    if govde.get("surum") != surum(belge):
        raise surum_eski()
    if "posta_sunuculari" in sema["properties"]:
        gelen["posta_sunuculari"], mesaj = posta_sunucusu.ayari_denetle(gelen.get("posta_sunuculari"), belge.get("posta_sunuculari"))
        if mesaj:
            raise alan_hatasi(mesaj)
    for ad in sema["properties"]:
        if ad not in GIZLI_ALANLAR:
            belge.set(ad, gelen.get(ad))
    # Boş gelen anahtar kayıtlı anahtarı değiştirmez.
    for ad in GIZLI_ALANLAR:
        if metin(gelen.get(ad)):
            belge.set(ad, metin(gelen[ad]))
    # Yetkiyi yukarıdaki rol denetimi verir. İşletme sahibinin bu kayıtta Frappe izni olmayabilir.
    # Projenin ilk yazmasında kayıt açılır. Sonraki yazmalar aynı kaydı değiştirir.
    belge.save(ignore_permissions=True)
    denetim.denetim_yaz(b, "ayar", BOLUM_CUMLELERI[bolum])
    return ayar_yaniti(ayar_belgesi(b.proje))


def hesap_bu_projenin(ad: str | None, proje: str | None) -> bool:
    """Frappe e-posta hesabı var mı ve bu projenin mi? Başka projenin hesabı yok sayılır."""
    if not ad or not frappe.db.exists("Email Account", ad):
        return False
    # Sistem işi: yalnız hesabın projesi okunur. Yanıta hesabın bilgisi çıkmaz.
    return projesinde(frappe.db.get_value("Email Account", ad, "sp_proje"), proje)


def eposta_hesabi(ad: str | None, proje: str | None):
    """Projenin gönderime açık Frappe e-posta hesabı. Hesap yoksa, kapalıysa ya da başka projeninse `None` döner."""
    if not hesap_bu_projenin(ad, proje):
        return None
    # Sistem işi: hesabın SMTP bilgisi yalnız kuyruğa verilir. Yanıta yalnız hesabın adı çıkar.
    if not frappe.db.get_value("Email Account", ad, "enable_outgoing"):
        return None
    return frappe.get_doc("Email Account", ad)


def gonderim_hesabi_hazir(belge, proje: str | None) -> bool:
    """E-posta gerçekten gönderilebilir mi? Ayarın dolu olması yetmez, kayıtlı hesabın gönderime açık olması da gerekir."""
    return hazir_mi(belge) and (belge.gonderim_yolu == "mailgun-api" or bool(eposta_hesabi(belge.eposta_hesabi, proje)))


def mailgun_adresi(belge, yol: str) -> str:
    """Mailgun adresini ayarlardan kurar. Taban adresi izinli listede değilse hata verir."""
    if belge.api_tabani not in MAILGUN_TABANLARI or not belge.alan_adi:
        raise hazir_degil()
    return f"{belge.api_tabani}{yol.format(alan=belge.alan_adi)}"


MAILGUN_ADIMI = "Mailgun bağlantısı"


def sina(b: Baglam) -> dict:
    """Bağlantıyı sınar. E-posta göndermez."""
    sahip_olmali(b)
    belge = ayar_belgesi(b.proje)
    api_yolu = belge.gonderim_yolu == "mailgun-api"
    adimlar = []

    def adim(kod: str, ad: str, durum: str, cumle: str) -> None:
        adimlar.append({"kod": kod, "ad": ad, "durum": durum, "cumle": cumle})

    if belge.gonderen_adresi:
        adim("gonderen", "Gönderen adresi", "gecti", f"Gönderen adresi {belge.gonderen_adresi} olarak yazılmış.")
    else:
        adim("gonderen", "Gönderen adresi", "kaldi", "Gönderen adresini yazın.")

    hesap_adi = "Kayıtlı e-posta hesabı"
    if not belge.eposta_hesabi:
        adim("hesap", hesap_adi, "atlandi" if api_yolu else "kaldi", "Kayıtlı e-posta hesabının adını yazın.")
    elif not hesap_bu_projenin(belge.eposta_hesabi, b.proje):
        # Başka projenin hesabı da "yok" yanıtını alır. Böylece yanıt öteki projenin hesabını ele vermez.
        adim("hesap", hesap_adi, "kaldi", f'"{belge.eposta_hesabi}" adlı kayıtlı e-posta hesabı yok.')
    elif not eposta_hesabi(belge.eposta_hesabi, b.proje):
        adim("hesap", hesap_adi, "kaldi", f'"{belge.eposta_hesabi}" hesabı gönderime açık değil.')
    else:
        adim("hesap", hesap_adi, "gecti", f'"{belge.eposta_hesabi}" hesabı kayıtlı ve gönderime açık.')

    # Açık anahtar adında `key` geçen değişkende durur. Frappe hata günlüğünde bu adı maskeler.
    api_key = belge.get_password("api_anahtari", raise_exception=False)
    if not api_key:
        adim(
            "mailgun-api",
            MAILGUN_ADIMI,
            "kaldi" if api_yolu else "atlandi",
            "Gönderim anahtarı yazılmadı. Gönderim kayıtlı e-posta hesabıyla yapılır.",
        )
    elif not api_yolu:
        adim("mailgun-api", MAILGUN_ADIMI, "gecti", "Gönderim anahtarı kayıtlı. Gönderim kayıtlı e-posta hesabıyla yapılır.")
    else:
        durum, cumle = _mailgun_alanini_dene(belge, api_key)
        adim("mailgun-api", MAILGUN_ADIMI, durum, cumle)

    basarili = all(a["durum"] != "kaldi" for a in adimlar)
    return {
        "basarili": basarili,
        "cumle": "Bağlantı sınaması geçti." if basarili else "Bağlantı sınaması kaldı. Kalan adımı düzeltin.",
        "adimlar": adimlar,
    }


def _mailgun_cagir(yontem: str, adres: str, api_key: str, **girdi):
    """Mailgun'a HTTP isteği atar. Kütüphanenin içindeki hata bu işlevden yeni bir hata olarak çıkar.

    Frappe geliştirici kipinde hatanın izine yerel değişkenleri de yazar. `requests` kütüphanesinin çerçeveleri
    API anahtarını `auth` adlı değişkende tutar. Frappe o adı maskelemez.
    Yeni hatanın izi bu işlevden başlar. Böylece kütüphanenin çerçeveleri hata günlüğüne girmez.
    Bağlantı hatası aynı türde yeniden kurulur. Çağıran kod `requests.RequestException` türünü eskisi gibi yakalar.
    """
    try:
        return getattr(requests, yontem)(adres, auth=("api", api_key), **girdi)
    except requests.RequestException as hata:
        raise type(hata)(str(hata)) from None
    except Exception as hata:  # noqa: BLE001 - kütüphanenin çerçevesi günlüğe girmemelidir
        raise RuntimeError(f"Mailgun isteği beklenmeyen bir hata verdi: {type(hata).__name__}") from None


def _mailgun_alanini_dene(belge, api_key: str) -> tuple[str, str]:
    try:
        yanit = _mailgun_cagir("get", mailgun_adresi(belge, "/v4/domains/{alan}"), api_key, timeout=MAILGUN_SURESI)
    except ApiHatasi:
        return "kaldi", "Mailgun bölgesini ve alan adını yazın."
    except requests.RequestException:
        return "kaldi", "Mailgun’a bağlanılamadı. Biraz sonra yeniden deneyin."
    if yanit.status_code == 200:
        return "gecti", f"Mailgun {belge.alan_adi} alan adını tanıyor."
    return "kaldi", f"Mailgun alan adını doğrulamadı. Mailgun {yanit.status_code} kodunu döndü."


# --- Seçenekler ve önizleme ------------------------------------------------------


def secenekler(b: Baglam) -> dict:
    if not hazir_metin_var(b.proje):
        return {"kitleler": [], "kartlar": [], "urunler": [], "en_cok_kart": 0, "gonderim_hazir": False, "gonderim_cumlesi": METIN_YOK_CUMLESI}
    veri = sablon.veri(metin_projesi(b.proje))
    hazir = hazir_mi(ayar_belgesi(b.proje))
    return {
        "kitleler": [dict(k) for k in veri["kitleler"]],
        "kartlar": [{"kod": k["kod"], "baslik": k["baslik"], "metin": k["metin"]} for k in veri["kartlar"]],
        "urunler": [{"kod": u["kod"], "ad": u["ad"], "ozet": u["ozet"]} for u in veri["urunler"]],
        "en_cok_kart": veri["en_cok_kart"],
        "gonderim_hazir": hazir,
        "gonderim_cumlesi": "E-posta gönderimi hazır."
        if hazir
        else "E-posta ayarları eksik. İşletme sahibi ayarları tamamlamalı.",
    }


def kod_listesi(deger, gecerli: list[str]) -> list[str] | None:
    if deger is None:
        return []
    if not isinstance(deger, list) or not all(isinstance(k, str) and k in gecerli for k in deger):
        return None
    return deger


def alici_bul(d: Depo, tur, kod) -> tuple[dict, dict]:
    """Alıcıyı kayıttan bulur. Kayıt görünmüyorsa 404, adresi yoksa 409 verir. Kaydı ve alıcıyı döner."""
    if tur == "aday":
        aday = d.bul("aday", kod)
        if not aday:
            raise kayit_yok()
        if not aday["eposta"]:
            raise adres_yok()
        return aday, {"ad": aday["ad"], "unvan": "", "firma": aday["kurum_adi"] or "", "adres": aday["eposta"]}
    if tur == "firsat":
        firsat = d.bul("firsat", kod)
        if not firsat:
            raise kayit_yok()
        kisi = d.bul("kisi", firsat["kisi_kodu"]) if firsat["kisi_kodu"] else None
        if not kisi or not kisi["eposta"]:
            raise adres_yok()
        return firsat, {
            "ad": kisi["ad"],
            "unvan": kisi["unvan"] or "",
            "firma": musteriye_kurum_adi(d, firsat["kurum_kodu"]),
            "adres": kisi["eposta"],
        }
    raise ApiHatasi(400, "kayit-turu-gecersiz", "E-posta adaya ya da fırsata gönderilir.")


def randevu_girdisi(veri: dict, gelen: dict) -> dict | None:
    """Formdaki randevu. Yarım ya da bozuk randevu hata verir. Böylece bilgi e-postadan sessizce düşmez."""
    if not veri.get("gorusme_turleri"):
        return None
    tarih, saat, tur, baglanti = (
        metin(gelen.get(ad)) for ad in ("randevu_tarihi", "randevu_saati", "gorusme_turu", "gorusme_baglantisi")
    )
    if not tarih:
        if saat or tur or baglanti:
            raise alan_hatasi("Randevu gününü seçin.")
        return None
    if not sablon.randevu_metni(tarih):
        raise alan_hatasi("Randevu günü takvimde yok. Günü düzeltin.")
    if baglanti and not sablon.guvenli_baglanti(baglanti):
        raise alan_hatasi("Görüşme bağlantısı https:// ile başlamalı.")
    tur_adi = next((x["ad"] for x in veri["gorusme_turleri"] if x["kod"] == tur), "")
    return {"tarih": tarih, "saat": saat, "tur": tur_adi, "baglanti": baglanti}


def gecerlilik_cumlesi(teklif: dict) -> str | None:
    if not teklif["gecerlilik_tarihi"]:
        return None
    return f"Teklif {gun_metni(teklif['gecerlilik_tarihi'])} gününe kadar geçerlidir."


def gun_farki(ilk: str, son: str | None) -> str | None:
    """İki gün arasındaki süreyi "20 gün" biçiminde yazar. Son gün yoksa ya da geçmişteyse `None` döner."""
    if not son:
        return None
    try:
        gun = (datetime.date.fromisoformat(son) - datetime.date.fromisoformat(ilk)).days
    except (TypeError, ValueError):
        return None
    return f"{gun} gün" if gun >= 0 else None


def paketler(teklif: dict) -> list[dict]:
    """Seçenekli teklifin paketleri. Belge ve e-posta aynı metinleri yazar."""
    return [
        {"ad": k["urun_adi"], "fiyat": k["fiyat_metni"], "notlar": k["notlar"], "ozellikler": k["ozellikler"]}
        for k in teklif["kalemler"]
    ]


def belge_girdisi(proje: str, teklif: dict, alici: dict, gonderen: dict, ayar) -> dict:
    """Teklif belgesinin içeriği. E-posta eki ve PDF ucu aynı içeriği kullanır.

    `gonderen` oturumdaki kullanıcının imzasıdır: ad, unvan, telefon ve e-posta.
    Kalemin `ozellikler` listesi teklifin kalemindeki kopyadır. Belge özellikleri ürün adının altına yazar.
    """
    son_gun = teklif["gecerlilik_tarihi"]
    birim = teklif["para_birimi"]

    def yaz(deger: float) -> str:
        return para(deger, birim)

    # İskonto yoksa belgede iskonto sütunu ve iskonto satırı olmaz.
    secenekli = teklif["sunum"] == "secenek"
    iskonto_var = not secenekli and teklif["iskonto_tutari"] > 0
    return {
        "proje": proje,
        "kod": teklif["kod"],
        "tarih": f"{gun_metni(teklif['olusturma_tarihi'])} günü",
        "alici": {"ad": alici["ad"], "firma": alici["firma"]},
        "kalemler": [
            {
                "ad": k["urun_adi"],
                "miktar": k["miktar"],
                "birim": yaz(k["birim_fiyat"]),
                "iskonto": yuzde(k["iskonto_orani"]),
                "kdv": yuzde(k["kdv_orani"]),
                "toplam": yaz(k["toplam"]),
                "ozellikler": k.get("ozellikler") or [],
                **({"kapsam": k["kapsam"]} if k.get("kapsam") else {}),
            }
            for k in ([] if secenekli else teklif["kalemler"])
        ],
        # Seçenekli teklifte hesap tablosunun yerine paketler çizilir. Toplam yazılmaz.
        "paketler": paketler(teklif) if secenekli else [],
        "toplamlar": [] if secenekli else [
            ("Ara toplam", yaz(teklif["ara_toplam"])),
            *([("İskonto", yaz(teklif["iskonto_tutari"]))] if iskonto_var else []),
            ("KDV", yaz(teklif["kdv_tutari"])),
            ("Genel toplam", yaz(teklif["genel_toplam"])),
        ],
        "iskonto_var": iskonto_var,
        "gecerlilik": gecerlilik_cumlesi(teklif),
        "gecerlilik_suresi": gun_farki(teklif["olusturma_tarihi"], son_gun),
        "gecerlilik_gunu": f"{gun_metni(son_gun)} günü" if son_gun else None,
        # Teklife özel metin boşsa projenin ortak metni kullanılır.
        "giris": (teklif["kapak_yazisi"] or "").split("\n") if teklif["kapak_yazisi"] else None,
        "kosullar": [k for k in (teklif["kosullar"] or ayar.teklif_kosullari or "").split("\n") if k.strip()],
        "gonderen": gonderen,
        "firma": {
            "ad": ayar.firma_adi or "",
            "adres": [s for s in (ayar.firma_adresi or "").split("\n") if s.strip()],
            "telefon": ayar.firma_telefonu or "",
            "site": ayar.firma_sitesi or "",
        },
    }


def konu_kartlari(proje: str, kayit: dict, veri: dict, kartlar: list[str]) -> list[str]:
    """Müşterinin ilgisini çeken konunun kartı başa gelir. Konu yoksa kitlenin kartları aynen kalır."""
    konu = durum_gruplari.konu(proje, kayit.get("konu"))
    if not konu or konu["kart"] not in {k["kod"] for k in veri["kartlar"]}:
        return kartlar
    return [konu["kart"], *(k for k in kartlar if k != konu["kart"])][: veri["en_cok_kart"]]


def metinleri_coz(gelen) -> dict[str, str]:
    """Kullanıcının şablonun üstünde değiştirdiği metinler. Metni şablon kaçışlar, burada yalnız biçim denetlenir."""
    if gelen is None:
        return {}
    if not isinstance(gelen, dict) or len(gelen) > EN_COK_METIN:
        raise alan_hatasi("Değiştirdiğiniz metinler okunamadı. Sayfayı yeniden açın.")
    for anahtar, deger in gelen.items():
        if not METIN_ANAHTARI.fullmatch(anahtar) or not isinstance(deger, str):
            raise alan_hatasi("Değiştirdiğiniz metinler okunamadı. Sayfayı yeniden açın.")
        sinir = sablon.metin_siniri(anahtar)
        if len(deger) > sinir:
            raise alan_hatasi(f"Bu metin en çok {sinir} karakter olabilir. Metni kısaltın: “{deger[:40]}…”")
    _, mesaj = semayla_dogrula(form_semasi("eposta-imza", {}), epostaya_ozel_imza(gelen))
    if mesaj:
        raise alan_hatasi(mesaj)
    return gelen


def randevu_secimi(b: Baglam, govde: dict, kayit: dict) -> str | None:
    """Adayın randevu bağlantısı. Bağlantıyı kullanıcı `randevu_baglantisi` alanıyla ister. Adresi sunucu bulur.

    Bağlantı iptal edildiyse ya da süresi dolduysa adres boştur. Ekran bağlantının e-postada olmadığını gösterir.
    """
    if not randevu_istendi_mi(govde):
        return None
    baglanti = randevu.calisan_baglanti(b, kayit)
    return baglanti["adres"] if baglanti else None


def randevu_istendi_mi(govde: dict) -> bool:
    istek = govde.get("randevu_baglantisi")
    if istek not in (None, False, True):
        raise alan_hatasi("Randevu bağlantısı seçimi okunamadı. Sayfayı yeniden açın.")
    if istek and govde.get("kayit_turu") != "aday":
        raise alan_hatasi("Randevu bağlantısı yalnız adayın e-postasına eklenir.")
    return istek is True


def epostaya_ozel_imza(metinler: dict[str, str]) -> dict[str, str]:
    """Yalnız bu e-postada kullanılan imza satırları. Kullanıcının kayıtlı imzası değişmez."""
    satirlar = {ad: metin(metinler.get(f"imza:{ad}")) for ad in IMZA_ALANLARI}
    return {ad: yazi for ad, yazi in satirlar.items() if yazi}


def _musteri_bekleniyor_mu(teklif: dict) -> bool:
    """Müşteri bu teklifi hâlâ onaylayabilir mi? Yalnız o zaman yeni bağlantı gerekir."""
    return teklif["durum"] in ("taslak", "gonderildi")


def _baglanti_gerekir_mi(teklif: dict, bugun_: str) -> bool:
    """Giden e-posta için yeni bağlantı oluşur mu? Önizleme ve gönderim aynı kuralı kullanır."""
    if teklif["baglanti"] or not _musteri_bekleniyor_mu(teklif):
        return False
    if not suresi_doldu_mu(teklif, bugun_):
        return True
    if teklif["sunum"] == "secenek":
        # Müşteri paket seçemezdi. Satışçı ne yapacağını önizlemede okur.
        raise suresi_doldu(teklif)
    # Günü geçen tek toplamlı teklif bağlantısız gider.
    return False


def _onay_baglantisi(b: Baglam, teklif: dict, bugun_: str) -> dict | None:
    """Giden e-postanın bağlantısı. Geçerli bağlantı yoksa yenisi oluşur."""
    return baglanti_olustur(b, teklif["kod"]) if _baglanti_gerekir_mi(teklif, bugun_) else teklif["baglanti"]


def hazirla(b: Baglam, govde, gidiyor: bool = False) -> dict:
    """Önizlemeyi ve gönderimi aynı yoldan hazırlar. Böylece gönderilen e-posta önizlemeyle aynı olur.

    Tek fark teklifin web bağlantısıdır. Bağlantı yalnız e-posta giderken (`gidiyor`) oluşur.
    """
    govde = nesne(govde)
    tur = govde.get("tur")
    if tur not in TURLER:
        raise alan_hatasi("E-postanın türünü seçin.")
    if tur == "teklif" and govde.get("kayit_turu") != "firsat":
        raise alan_hatasi("Teklif fırsata gönderilir.")
    if not hazir_metin_var(b.proje):
        raise metin_yok()
    d = Depo(b)
    kayit, alici = alici_bul(d, govde.get("kayit_turu"), govde.get("kayit_kodu"))
    if tur != "teklif" and aday_durumu.tanitim_kapali_mi(govde["kayit_turu"], kayit):
        gitmeyen = "Tanıtım e-postası" if tur == "tanitim" else "E-posta"
        raise ApiHatasi(409, "aramayin", f"Bu müşteri aranmak istemiyor. {gitmeyen} gönderilmez.")
    cc, bcc = eposta_ekleri.adresler(govde, alici["adres"])
    eposta_ekleri.istemeyeni_reddet(b, cc + bcc, TABLOLAR[govde["kayit_turu"]], kayit["_ad"])
    dosyalar = eposta_ekleri.dosyalari_bul(d, govde["kayit_turu"], govde["kayit_kodu"], govde.get("ekler"))
    ayar = ayar_belgesi(b.proje)
    gelen = nesne(govde.get("alanlar"))
    metinler = metinleri_coz(govde.get("metinler"))
    # Eski ekran bu üç metni formla gönderir. Yeni ekran metni `metinler` alanında gönderir.
    metinleri_coz({ad: gelen[ad] for ad in ("konu", "giris", "kapanis") if isinstance(gelen.get(ad), str)})
    # Teklif belgesi hesabın imzasını taşır. Teklifte özel imza yok sayılır.
    gonderen = {**imza_bul(b, ayar), **(epostaya_ozel_imza(metinler) if tur != "teklif" else {})}
    gonderen_satiri, yanit_adresi = gonderen_bilgisi(b, ayar)
    sonuc = {"d": d, "tur": tur, "kayit_turu": govde["kayit_turu"], "kayit": kayit, "teklif": None, "belge": None}
    sonuc |= {"cc": cc, "bcc": bcc, "dosyalar": dosyalar}
    girdi_alici = {"ad": alici["ad"], "unvan": alici["unvan"], "firma": alici["firma"]}

    if tur == "tanitim":
        _, mesaj = semayla_dogrula(form_semasi("eposta", {"metin_projesi": metin_projesi(b.proje)}), gelen)
        if mesaj:
            raise alan_hatasi(mesaj)
        veri = sablon.veri(metin_projesi(b.proje))
        kitle = next((k for k in veri["kitleler"] if k["kod"] == gelen.get("kitle")), None)
        if not kitle:
            raise alan_hatasi("Alıcı kitlesini seçin.")
        kartlar = kod_listesi(gelen.get("kartlar"), [k["kod"] for k in veri["kartlar"]])
        urunler = kod_listesi(gelen.get("urunler"), [u["kod"] for u in veri["urunler"]])
        if kartlar is None or urunler is None:
            raise alan_hatasi("Kartları ve ürünleri listeden seçin.")
        if len(kartlar) > veri["en_cok_kart"]:
            raise alan_hatasi(f"En çok {veri['en_cok_kart']} kart seçin.")
        girdi = {
            "proje": metin_projesi(b.proje),
            "alici": girdi_alici,
            "konu": metin(gelen.get("konu")) or kitle["konu"],
            "kitle": kitle["kod"],
            "talep": gelen.get("talep") is True,
            "giris": metin(gelen.get("giris")) or kitle["giris"],
            "kapanis": metin(gelen.get("kapanis")) or kitle["kapanis"],
            "kartlar": kartlar or konu_kartlari(b.proje, kayit, veri, kitle["kartlar"]),
            "urunler": urunler or kitle["urunler"],
            "randevu": randevu_girdisi(veri, gelen),
            "gonderen": gonderen,
        }
        ekler = []
        belge_html = None
    elif tur == "kisa":
        girdi = {"proje": metin_projesi(b.proje), "alici": girdi_alici, "kisa": True, "gonderen": gonderen}
        ekler = []
        belge_html = None
    else:
        if not isinstance(govde.get("teklif_kodu"), str):
            raise alan_hatasi("Gönderilecek teklifi seçin.")
        teklif = teklif_bul(d, govde["teklif_kodu"])
        if not teklif or teklif["firsat_kodu"] != govde.get("kayit_kodu"):
            raise kayit_yok()
        _, mesaj = semayla_dogrula(form_semasi("eposta-teklif", {}), gelen)
        if mesaj:
            raise alan_hatasi(mesaj)
        if gidiyor:
            # Kilitten sonra teklif değişmez. E-posta, ekteki belge ve web sayfası aynı tekliften üretilir.
            teklifi_kilitle(teklif)
            teklif["baglanti"] = kilitli_baglanti(teklif, b.proje)
        # Ekteki PDF tutarı 0 olan paketi gösterirdi.
        fiyatlari_dogrula(teklif)
        paket_secilecek = teklif["sunum"] == "secenek" and _musteri_bekleniyor_mu(teklif)
        baglanti = _onay_baglantisi(b, teklif, d.bugun) if gidiyor else teklif["baglanti"]
        sonuc["baglanti_olusacak"] = not gidiyor and _baglanti_gerekir_mi(teklif, d.bugun)
        birim = teklif["para_birimi"]
        girdi = {
            "proje": metin_projesi(b.proje),
            "alici": girdi_alici,
            "konu": metin(gelen.get("konu")) or f"Fiyat teklifiniz ({teklif['kod']})",
            "talep": False,
            "giris": metin(gelen.get("giris")) or (PAKETLI_TEKLIF_GIRISI if paket_secilecek else TEKLIF_GIRISI),
            "kapanis": metin(gelen.get("kapanis")) or TEKLIF_KAPANISI,
            "kartlar": [],
            "urunler": [],
            "teklif": {
                **({"paketler": paketler(teklif)} if teklif["sunum"] == "secenek" else {}),
                "satirlar": [] if teklif["sunum"] == "secenek" else [
                    f"{k['urun_adi']}, {k['miktar']} adet: {para(k['toplam'], birim)}" for k in teklif["kalemler"]
                ],
                "toplam": "" if teklif["sunum"] == "secenek" else f"Genel toplam: {para(teklif['genel_toplam'], birim)}",
                "gecerlilik": gecerlilik_cumlesi(teklif),
                # Paket seçecek müşteri doğrudan seçim adımına gider. Belge o adımda da açılır.
                "baglanti": f"{baglanti['adres']}{'/onay' if paket_secilecek else ''}" if baglanti else None,
                "baglanti_olusacak": sonuc["baglanti_olusacak"],
                "baglanti_yazisi": "Paketinizi seçin" if paket_secilecek else None,
            },
            "gonderen": gonderen,
        }
        sonuc["teklif"] = teklif
        sonuc["belge"] = belge_girdisi(metin_projesi(b.proje), teklif, alici, gonderen, ayar)
        ekler = [
            {
                "ad": f"Teklif-{teklif['kod']}.pdf",
                "tur": "application/pdf",
                "aciklama": "Teklif belgesi PDF olarak eklenir.",
            }
        ]
        belge_html = _son_belge(b, teklif, onaylanan_belge(teklif) or belge_sablonu.teklif_belgesi(sonuc["belge"]))

    girdi["metinler"] = metinler
    girdi["randevu_secimi"] = randevu_secimi(b, govde, kayit)
    sonuc["girdi"] = girdi
    konu_anahtari, konu = sablon.konu(girdi)
    # Kullanıcının yazmadığı bilgiler. Biri değişirse kullanıcı yeni önizlemeyi görmeden e-posta gitmez.
    # Bağlantı e-posta giderken oluşur. Bu yüzden önizlemenin eskidiğini göstermez.
    izlenen = {a: d for a, d in (girdi.get("teklif") or {}).items() if a not in ("baglanti", "baglanti_olusacak")} or None
    kaynak = [girdi_alici, alici["adres"], yanit_adresi, izlenen, (sonuc["teklif"] or {}).get("surum")]
    kaynak.append(girdi["randevu_secimi"])
    if belge_html:
        # Ortak koşullar ve firma bilgileri belgededir. Biri değişirse kullanıcı ekteki PDF'i yeniden görür.
        kaynak.append(hashlib.sha256(belge_html.encode()).hexdigest())
    sonuc["onizleme"] = {
        "konu": konu,
        "konu_anahtari": konu_anahtari,
        "alici_adi": alici["ad"],
        "alici_adresi": alici["adres"],
        "marka": sablon.baslik_bilgisi(girdi)["marka"],
        "gonderen": gonderen_satiri,
        "yanit_adresi": yanit_adresi,
        "html": sablon.eposta_html(girdi),
        # Aynı e-posta. Yalnız imzanın boş satırları da çizilir. Böylece kullanıcı eksik bilgiyi yazabilir.
        "duzenleme_html": sablon.eposta_html({**girdi, "duzenleme": True}),
        "duz_metin": sablon.eposta_metni(girdi),
        "ekler": ekler + eposta_ekleri.onizleme_satirlari(dosyalar),
        "belge_html": belge_html,
        "randevu_baglantisi": girdi["randevu_secimi"],
        "baglanti_notu": "Müşterinin açacağı bağlantı e-posta giderken oluşur." if sonuc.get("baglanti_olusacak") else None,
        "kaynak_izi": hashlib.sha256(json.dumps(kaynak, ensure_ascii=False).encode()).hexdigest(),
    }
    return sonuc


def onizle(b: Baglam, govde) -> dict:
    return hazirla(b, govde)["onizleme"]


# --- Taslak ------------------------------------------------------------------------


def _taslak_hedefi(d: Depo, tur, kayit_turu, kayit_kodu, teklif_kodu) -> dict:
    """Taslağın bağlı olduğu kayıt. Kullanıcının göremediği kayıt 404 verir."""
    if tur not in TURLER or kayit_turu not in ("aday", "firsat"):
        raise alan_hatasi("E-postanın türünü seçin.")
    if tur == "teklif" and kayit_turu != "firsat":
        raise alan_hatasi("Teklif fırsata gönderilir.")
    kayit = d.bul(kayit_turu, kayit_kodu) if isinstance(kayit_kodu, str) else None
    if not kayit:
        raise kayit_yok()
    teklif_adi = ""
    if tur == "teklif":
        teklif = teklif_bul(d, teklif_kodu) if isinstance(teklif_kodu, str) else None
        if not teklif or teklif["firsat_kodu"] != kayit_kodu:
            raise kayit_yok()
        teklif_adi = teklif["kod"]
    return _taslak_kimligi(d.b, tur, TABLOLAR[kayit_turu], kayit["_ad"], teklif_adi)


def _taslak_kimligi(b: Baglam, tur: str, belge_turu: str, belge_adi: str, teklif: str) -> dict:
    hedef = {
        "kullanici": b.kullanici,
        "proje": b.proje or "",
        "tur": tur,
        "belge_turu": belge_turu,
        "belge_adi": belge_adi,
        "teklif": teklif,
    }
    return {"anahtar": hashlib.sha256(json.dumps(list(hedef.values())).encode()).hexdigest(), **hedef}


def _secenekleri_dogrula(b: Baglam, gelen) -> tuple[dict | None, str | None]:
    """Kitle, kart, ürün ve randevu seçimleri. Taslakta eksik seçim hata değildir."""
    sema = {**form_semasi("eposta", {"metin_projesi": metin_projesi(b.proje)}), "required": []}
    return semayla_dogrula(sema, nesne(gelen))


def _taslak_yaniti(icerik: dict | None) -> dict:
    icerik = icerik or {}
    return {
        "alanlar": nesne(icerik.get("alanlar")),
        "metinler": nesne(icerik.get("metinler")),
        **{ad: icerik[ad] for ad in ("cc", "bcc", "ekler", "randevu_baglantisi") if icerik.get(ad)},
    }


def taslak_getir(b: Baglam, tur, kayit_turu, kayit_kodu, teklif_kodu=None) -> dict:
    """Kullanıcının bu kayda yazdığı taslak. Taslak yoksa iki alan da boştur."""
    d = Depo(b)
    hedef = _taslak_hedefi(d, tur, kayit_turu, kayit_kodu, teklif_kodu)
    # İç tablo. Anahtar oturumdaki kullanıcıyı taşır. Başkasının taslağı okunamaz.
    ham = frappe.db.get_value(TASLAK_TABLOSU, hedef["anahtar"], "icerik")
    icerik = json.loads(ham) if ham else {}
    icerik = _taslak_yaniti({**icerik, "ekler": eposta_ekleri.duran_dosyalar(d, kayit_turu, kayit_kodu, icerik.get("ekler"))})
    if hedef["tur"] == "tanitim":
        # Taslak yazıldıktan sonra listeden kalkan seçim sayfayı kilitlemez. Seçimler hazır değere döner.
        icerik["alanlar"] = _secenekleri_dogrula(b, icerik["alanlar"])[0] or {}
    return icerik


def taslak_yaz(b: Baglam, govde) -> dict:
    """Taslağı kaydeder. Ekran her değişiklikten sonra çağırır. İçi boş taslak silinir."""
    yazma_izni(b, "eposta")
    govde = nesne(govde)
    d = Depo(b)
    hedef = _taslak_hedefi(d, *(govde.get(ad) for ad in ("tur", "kayit_turu", "kayit_kodu", "teklif_kodu")))
    alanlar = {}
    if hedef["tur"] == "tanitim":
        alanlar, mesaj = _secenekleri_dogrula(b, govde.get("alanlar"))
        if mesaj:
            raise alan_hatasi(mesaj)
    cc, bcc = eposta_ekleri.adresler(govde)
    dosyalar = eposta_ekleri.dosyalari_bul(d, govde["kayit_turu"], govde["kayit_kodu"], govde.get("ekler"))
    icerik = {
        "alanlar": alanlar,
        "metinler": metinleri_coz(govde.get("metinler")),
        "cc": cc,
        "bcc": bcc,
        "ekler": [s.name for s in dosyalar],
        "randevu_baglantisi": randevu_istendi_mi(govde),
    }
    if not any(icerik.values()):
        _taslagi_sil(hedef)
        return _taslak_yaniti(None)
    ham = json_kaydi(icerik)
    if len(ham) > EN_UZUN_TASLAK:
        raise alan_hatasi("E-postanın metni çok uzun. Metni kısaltın.")
    if not _taslagi_guncelle(hedef, ham):
        frappe.db.savepoint("eposta_taslagi")
        try:
            # İç tablo. Kullanıcıların Frappe izni yoktur. Hedef kayıt depoda yetki denetiminden geçti.
            frappe.get_doc({"doctype": TASLAK_TABLOSU, **hedef, "icerik": ham}).insert(ignore_permissions=True)
        except frappe.DuplicateEntryError:
            # Aynı taslağı başka sekme aynı anda açtı. Son yazılan geçerlidir.
            frappe.db.rollback(save_point="eposta_taslagi")
            frappe.clear_last_message()
            # Öteki sekmenin satırı bu işlemde henüz okunamayabilir. Bu yüzden satır aranmadan güncellenir.
            frappe.db.set_value(TASLAK_TABLOSU, hedef["anahtar"], "icerik", ham)
    return _taslak_yaniti(icerik)


def _taslagi_guncelle(hedef: dict, ham: str) -> bool:
    if not frappe.db.exists(TASLAK_TABLOSU, hedef["anahtar"]):
        return False
    frappe.db.set_value(TASLAK_TABLOSU, hedef["anahtar"], "icerik", ham)
    return True


def _taslagi_sil(hedef: dict) -> None:
    frappe.db.delete(TASLAK_TABLOSU, {"name": hedef["anahtar"]})


# --- PDF ---------------------------------------------------------------------------


def pdf_uret(belge_html: str) -> bytes:
    """Teklif belgesinin HTML'ini PDF yapar: dikey A4, kenar boşluğu yok.

    Yazı tipi ve logo belgeye gömülüdür. PDF üretilirken ağdan dosya istenmez.
    Frappe'nin `get_pdf` işlevi kullanılmaz. O işlev HTML'i yeniden yazar ve stilleri ayrıştırır.
    Ayrıca oturum çerezini PDF aracına verir. Bu belge için bunların hiçbiri gerekmez.
    """
    import pdfkit

    # Frappe bu modülü yüklerken PDF aracının HTML içindeki `meta` etiketinden seçenek okumasını kapatır.
    import frappe.utils.pdf  # noqa: F401

    return pdfkit.from_string(belge_html, False, options=dict(PDF_SECENEKLERI))


def _son_belge(b: Baglam, teklif: dict, belge_html: str) -> str:
    """Müşteriye giden belge. Kabul edilen teklifte onayın günü ve seçilen paket ayrı bir sayfada yazar.

    Saklanan belge değişmez. Sayfa yalnız PDF'e ve e-posta ekine eklenir.
    """
    return belge_sablonu.onay_ekli(belge_html, onay_bilgisi(teklif), metin_projesi(b.proje))


def teklif_pdf(b: Baglam, kod: str) -> tuple[str, bytes]:
    """Teklifin PDF dosyası. Dosyanın adını ve içeriğini döner. Görülemeyen teklif 404 verir."""
    d = Depo(b)
    teklif = teklif_bul(d, kod)
    if not teklif:
        raise kayit_yok()
    fiyatlari_dogrula(teklif)
    # Gönderilen teklifin PDF'i müşterinin gördüğü belgedir. Elle kabulde de aynı belge sabitlenir.
    # Taslak yalnız geçerli bağlantının belgesini izler. Bağlantı yoksa bugünkü ortak koşulla üretilir.
    gorulen = baglantinin_belgesi if teklif["durum"] == "taslak" else musterinin_belgesi
    belge = onaylanan_belge(teklif) or gorulen(teklif) or teklif_belgesi_html(b, d, teklif)
    return f"Teklif-{kod}.pdf", pdf_uret(_son_belge(b, teklif, belge))


def teklif_belgesi_html(b: Baglam, d: Depo, teklif: dict) -> str:
    """Teklif belgesinin HTML metni. PDF ucu ve web bağlantısı aynı belgeyi kullanır.

    Belgeyi hazırlayan kişi oturumdaki kullanıcıdır. Alıcı fırsatın kişisidir. Kişi yoksa belge "Sayın Yetkili" diye başlar.
    """
    if not hazir_metin_var(b.proje):
        raise metin_yok()
    firsat = d.bul("firsat", teklif["firsat_kodu"])
    kisi = d.bul("kisi", firsat["kisi_kodu"]) if firsat["kisi_kodu"] else None
    alici = {"ad": kisi["ad"] if kisi else "", "firma": musteriye_kurum_adi(d, firsat["kurum_kodu"])}
    ayar = ayar_belgesi(b.proje)
    return belge_sablonu.teklif_belgesi(belge_girdisi(metin_projesi(b.proje), teklif, alici, imza_bul(b, ayar), ayar))


# --- Gönderim ------------------------------------------------------------------------


def gonderim_yaniti(kayit) -> dict:
    return eposta_sonucu.yanit(kayit)


def _onceki_gonderim(b: Baglam, anahtar: str | None):
    """Aynı anahtarla daha önce açılmış gönderim. Aynı anahtar ikinci e-postayı göndermez."""
    if not anahtar:
        return None
    # İç tablo. Süzgeç oturumdaki kullanıcının kendi gönderimini arar.
    adlar = frappe.get_all(
        GONDERIM_TABLOSU, filters={"kullanici": b.kullanici, "anahtar": anahtar}, pluck="name", limit=1
    )
    if not adlar:
        return None
    # Sonucu şu anda başka iş yazıyorsa o iş beklenir. Kilitli okuma yazılan sonucu görür.
    kayit = frappe.get_doc(GONDERIM_TABLOSU, adlar[0], for_update=True)
    kuyruk_durumunu_isle(kayit)
    return kayit


def kuyruk_durumunu_isle(kayit) -> None:
    """Bekleyen gönderimin sonucunu Frappe kuyruğundan alır. Frappe yeniden deniyorsa durum değişmez."""
    if kayit.durum != "kuyrukta":
        return
    if not kayit.kuyruk_kaydi:
        # Mailgun işi yarıda kaldıysa e-posta gitmiş olabilir. Ekran sonsuza kadar "sırada" demez.
        if kayit.gonderim_yolu == "mailgun-api" and (now_datetime() - get_datetime(kayit.modified)).total_seconds() > ISIN_OMRU:
            hatayi_yaz(kayit, "belirsiz", "İş sonuç yazmadı.")
        return
    kuyruk = frappe.db.get_value("Email Queue", kayit.kuyruk_kaydi, ["status", "error"], as_dict=True)
    if not kuyruk:
        hatayi_yaz(kayit, "belirsiz", "Kuyruk satırı silinmiş.")
        return
    # CC ya da BCC adresi hata verse bile müşterinin kendi satırı "Sent" ise e-posta müşteriye gitmiştir.
    musteri = frappe.db.get_value("Email Queue Recipient", {"parent": kayit.kuyruk_kaydi, "recipient": kayit.alici_adresi}, "status")
    if "Sent" in (kuyruk.status, musteri):
        durumu_yaz(kayit, "gonderildi", eposta_sonucu.CUMLELER["gonderildi"])
    elif kuyruk.status == "Error":
        satirlar = (kuyruk.error or "").strip().splitlines()
        hatayi_yaz(kayit, "kuyruk", satirlar[-1] if satirlar else None)


def hatayi_yaz(kayit, neden: str, ayrinti: str | None = None) -> None:
    """Gönderimi "gitmedi" yapar. `ayrinti` teknik bilgidir ve ekrana çıkmaz."""
    durumu_yaz(kayit, "hata", eposta_sonucu.hata_cumlesi(neden), ayrinti, neden)


def durumu_yaz(kayit, durum: str, cumle: str, hata: str | None = None, neden: str | None = None) -> None:
    onceki = kayit.durum
    kayit.durum = durum
    kayit.cumle = cumle
    kayit.neden = neden
    if hata:
        kayit.hata = hata[:500]
    # İç tablo. Durumu sistem yazar: kuyruk sonucu, arka plan işi ya da imzası doğrulanmış bildirim.
    kayit.save(ignore_permissions=True)
    eposta_sonucu.yan_etkiler(kayit, onceki)


def _sonuclari_isle(adlar: list[str]) -> int:
    """Bekleyen gönderimlerin sonucunu işler. Sonucu değişen gönderim sayısını döner."""
    degisen = 0
    for ad in adlar:
        frappe.db.savepoint("kuyruk_sonucu")
        try:
            kayit = frappe.get_doc(GONDERIM_TABLOSU, ad, for_update=True)
            kuyruk_durumunu_isle(kayit)
            degisen += kayit.durum != "kuyrukta"
        except frappe.ValidationError:
            # Aynı kaydı başka bir istek işlemiş olabilir. Okuma isteği bu yüzden hata vermez.
            frappe.db.rollback(save_point="kuyruk_sonucu")
            frappe.clear_last_message()
    return degisen


def kuyrugu_isle(kullanici: str) -> int:
    """Kullanıcının kuyrukta bekleyen gönderimlerinin sonucunu işler. Sonucu değişen gönderim sayısını döner."""
    gonderim, kuyruk = frappe.qb.DocType(GONDERIM_TABLOSU), frappe.qb.DocType("Email Queue")
    # İç tablo. Süzgeç oturumdaki kullanıcının kendi gönderimlerini arar. Sonucu belli olmayan gönderim okunmaz.
    adlar = (
        frappe.qb.from_(gonderim)
        .join(kuyruk)
        .on(kuyruk.name == gonderim.kuyruk_kaydi)
        .select(gonderim.name)
        .where((gonderim.kullanici == kullanici) & (gonderim.durum == "kuyrukta") & kuyruk.status.isin(["Sent", "Error"]))
        .orderby(gonderim.creation)
        .limit(20)
    ).run(pluck=True)
    return _sonuclari_isle(adlar)


def bekleyenleri_isle(tur: str, belge_adi: str) -> int:
    """Kaydın sırada bekleyen gönderimlerinin sonucunu işler. Kaydın ya da destek talebinin sayfası açılınca çalışır."""
    # İç tablo. Çağıran, kaydı görme kuralından geçirmiştir.
    adlar = frappe.get_all(
        GONDERIM_TABLOSU,
        filters={"belge_adi": belge_adi, "belge_turu": "HD Ticket" if tur == "talep" else TABLOLAR[tur], "durum": "kuyrukta"},
        order_by="creation asc",
        pluck="name",
        limit=20,
    )
    return _sonuclari_isle(adlar)


def gonderim_suruyor() -> ApiHatasi:
    return ApiHatasi(409, "gonderim-suruyor", "Bu teklifin e-postası gönderim sırasında bekliyor. Sonucu bekleyin.")


def _suren_gonderim_var(firsat_adi: str, teklif_kodu: str) -> bool:
    """Kilitli okuma, başka isteğin az önce sıraya aldığı e-postayı da görür.

    Satırı başka iş tutuyorsa beklemez: o iş e-postayı şu anda gönderiyordur. Beklersek iki iş birbirini kilitlerdi.
    """
    suren = {"belge_adi": firsat_adi, "teklif": teklif_kodu, "durum": "kuyrukta"}
    try:
        return bool(frappe.db.get_value(GONDERIM_TABLOSU, suren, "name", for_update=True, wait=False))
    except (frappe.QueryTimeoutError, frappe.QueryDeadlockError) as hata:
        raise gonderim_suruyor() from hata


def gonderim_surerken_durdur(firsat_adi: str, teklif_kodu: str) -> None:
    """Teklifin e-postası sırada bekliyorsa 409 verir. Teklif, e-postanın sonucu gelmeden değişmez."""
    if _suren_gonderim_var(firsat_adi, teklif_kodu):
        bekleyenleri_isle("firsat", firsat_adi)
        if _suren_gonderim_var(firsat_adi, teklif_kodu):
            raise gonderim_suruyor()


def mailgun_isini_ac(gonderim: str) -> None:
    """Dış istek kayıt kesinleşince arka planda yapılır. İş kaydı yeniden okur."""
    frappe.enqueue(
        "sales_partner_core.crm.eposta.mailgun_ile_gonder",
        queue="short",
        timeout=120,
        enqueue_after_commit=True,
        gonderim=gonderim,
    )


def _onden_pdf(b: Baglam, govde) -> tuple[str, bytes] | None:
    """Frappe kuyruğuyla gidecek teklifin belgesi ve PDF'i. Mailgun yolunda PDF'i arka plan işi üretir."""
    if nesne(govde).get("tur") != "teklif":
        return None
    ayar = ayar_belgesi(b.proje)
    if not hazir_mi(ayar) or ayar.gonderim_yolu == "mailgun-api" or not eposta_hesabi(ayar.eposta_hesabi, b.proje):
        return None
    belge_html = hazirla(b, govde)["onizleme"]["belge_html"]
    return belge_html, pdf_uret(belge_html)


def gonder(b: Baglam, govde, anahtar: str | None = None) -> dict:
    yazma_izni(b, "eposta")
    if nesne(govde).get("tur") == "teklif":
        # Teklifi göndermek teklifin durumunu değiştirir. Teklifi yazamayan rol gönderemez.
        yazma_izni(b, "teklif-ekle")
    # Önceki gönderim teklif kilitlenmeden önce sonuçlanır. Sonuç işi de önce gönderimi, sonra teklifi kilitler.
    onceki = _onceki_gonderim(b, metin(anahtar) or None)
    # Yinelenen istek yeni e-posta ve yeni bağlantı üretmez. Yalnız içeriği önceki gönderimle karşılaştırılır.
    # Aşağıdaki denetimlerden biri düşerse yönlendirici yeni bağlantıyı da geri alır.
    # PDF birkaç saniye sürer. Hiçbir satır kilitlenmeden önce üretilir.
    pdf = _onden_pdf(b, govde) if onceki is None else None
    # Teklif bu satırda kilitlenir ve sürümü yeniden denetlenir. PDF üretilirken değişen teklif gitmez, istek 409 alır.
    hazir = hazirla(b, govde, gidiyor=onceki is None)
    hazir["pdf"] = pdf
    if hazir["tur"] == "kisa":
        yazilar = sablon.yazilar(hazir["girdi"])
        if not yazilar["kisa:konu"]:
            raise alan_hatasi("Konuyu yazın.")
        if not yazilar["kisa:govde"].strip():
            raise alan_hatasi("E-postanın metnini yazın.")
    ayar = ayar_belgesi(b.proje)
    if not hazir_mi(ayar):
        raise hazir_degil()
    api_yolu = ayar.gonderim_yolu == "mailgun-api"
    hesap = None if api_yolu else eposta_hesabi(ayar.eposta_hesabi, b.proje)
    if not api_yolu and not hesap:
        raise hazir_degil()
    onizleme = hazir["onizleme"]
    alicilar = {
        "cc": ", ".join(hazir["cc"]),
        "bcc": ", ".join(hazir["bcc"]),
        "ekler": json.dumps([s.name for s in hazir["dosyalar"]]) if hazir["dosyalar"] else "",
    }
    if onceki:
        yeni = {**{ad: onizleme[ad] for ad in ("alici_adresi", "konu", "duz_metin")}, **alicilar}
        if any((onceki.get(ad) or "") != deger for ad, deger in yeni.items()):
            raise ApiHatasi(
                409,
                "onceki-gonderildi",
                "Bu e-postanın önceki hâli gitti. Yeni hâli gitmedi. Yeni hâli de göndermek için yeniden gönderin.",
            )
        return gonderim_yaniti(onceki)
    if nesne(govde).get("kaynak_izi") not in (None, onizleme["kaynak_izi"]):
        raise ApiHatasi(
            409,
            "onizleme-eski",
            "Önizleme siz bakarken değişti. E-posta gitmedi. Yeni önizlemeye bakın ve yeniden gönderin.",
        )

    d = hazir["d"]
    teklif = hazir["teklif"]
    tablo = TABLOLAR[hazir["kayit_turu"]]
    # Kayıt o sırada silindiyse 404 döner. Silinen kayda gönderim ve ileti satırı yazılmaz.
    ust_kaydi_kilitle(tablo, hazir["kayit"]["_ad"])
    kayit = frappe.get_doc(
        {
            "doctype": GONDERIM_TABLOSU,
            "durum": "kuyrukta",
            "cumle": KUYRUK_CUMLESI,
            "zaman": now_datetime().replace(microsecond=0),
            "kullanici": b.kullanici,
            # Gönderimin projesi oturumdan gelir. Arka plan işi ve teslim bildirimi ayarı bu projeden bulur.
            "proje": b.proje,
            "anahtar": metin(anahtar) or None,
            "tur": hazir["tur"],
            "belge_turu": tablo,
            "belge_adi": hazir["kayit"]["_ad"],
            "teklif": teklif["kod"] if teklif else None,
            "teklif_izi": eposta_sonucu.teklif_izi(teklif),
            "gonderim_yolu": ayar.gonderim_yolu,
            "alici_adresi": onizleme["alici_adresi"],
            **alicilar,
            "gonderen": onizleme["gonderen"],
            "yanit_adresi": onizleme["yanit_adresi"],
            "konu": onizleme["konu"],
            "html": onizleme["html"],
            "duz_metin": onizleme["duz_metin"],
            # Belge gömülü yazı tipini ve logoyu taşır. Arka plan işi PDF'i bu HTML'den üretir.
            "belge_html": onizleme["belge_html"],
        }
    )
    # İç tablo. Hedef kayıt depodan gelir. Depo yalnız kullanıcının görebildiği kayıtları taşır.
    kayit.insert(ignore_permissions=True)
    if teklif:
        belgeyi_esitle(teklif, kayit.belge_html)

    gonderen_adi, gonderen_adresi = frappe.utils.parse_addr(onizleme["gonderen"])
    iletisim = frappe.get_doc(
        {
            "doctype": "Communication",
            "communication_type": "Communication",
            "communication_medium": "Email",
            "sent_or_received": "Sent",
            "subject": onizleme["konu"],
            # Frappe bu alandaki gömülü resmi her e-postada yeni bir dosyaya çevirir. Kayıtta logo yerine marka adı kalır.
            "content": sablon.LOGO_RESMI.sub(r"\1", sablon.eposta_tablosu(hazir["girdi"])),
            "text_content": onizleme["duz_metin"],
            "sender": gonderen_adresi,
            "sender_full_name": gonderen_adi,
            "recipients": onizleme["alici_adresi"],
            "cc": alicilar["cc"],
            "bcc": alicilar["bcc"],
            "reference_doctype": tablo,
            "reference_name": hazir["kayit"]["_ad"],
            "status": "Linked",
            "has_attachment": 1 if onizleme["ekler"] else 0,
        }
    )
    # Frappe CRM e-postayı kaydın zaman akışında bu kayıtla gösterir.
    # Satış kullanıcısının `Communication` tablosunda ekleme izni olmayabilir. Hedef kayıt depodan gelir.
    iletisim.insert(ignore_permissions=True)
    kayit.iletisim_kaydi = iletisim.name

    if api_yolu:
        kayit.save(ignore_permissions=True)
        mailgun_isini_ac(kayit.name)
    else:
        _frappe_kuyruguna_al(kayit, hazir, hesap, iletisim.name)

    # E-posta sıraya girdi. Aynı müşteriye yazılacak yeni e-posta hazır metinle başlar.
    _taslagi_sil(_taslak_kimligi(b, hazir["tur"], tablo, hazir["kayit"]["_ad"], teklif["kod"] if teklif else ""))
    # Adayın durumu, teklifin durumu ve geçmiş e-posta gerçekten gidince değişir: `eposta_sonucu.yan_etkiler`.
    hareket_yaz(d, hazir["kayit_turu"], hazir["kayit"], eposta_sonucu.olay(kayit))
    denetim.denetim_yaz(b, "eposta", f"“{hazir['kayit']['ad']}” kaydına gidecek e-postayı gönderim sırasına aldı.", hazir["kayit"])
    return gonderim_yaniti(kayit)


def _tam_belge(html: str) -> str:
    """Kuyruğa giren HTML belgesi.

    Belgeye Frappe'nin `email_open_check` yorumu konmaz. Frappe o yorumun yerine dışarıdan yüklenen gizli bir resim koyar.
    """
    if "</body>" in html:
        return html
    return (
        '<!doctype html>\n<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" '
        'content="width=device-width, initial-scale=1"></head><body style="font-family:Roboto,Arial,Helvetica,sans-serif;'
        f'font-size:16px;line-height:26px">{html}</body></html>'
    )


def _frappe_kuyruguna_al(
    kayit, hazir: dict, hesap, iletisim_adi: str, mesaj: str | None = None, dosyalar: list[str] | None = None
) -> None:
    """E-postayı Frappe'nin e-posta kuyruğuna koyar. Kuyruk yeniden denemeyi ve durumu yürütür.

    `mesaj` verilirse gövde odur. Destek yanıtı bu yolu kullanır. Verilmezse gövde önizlemenin HTML belgesidir.
    `dosyalar`, e-postaya eklenen `File` kayıtlarının adlarıdır. Frappe dosyayı gönderirken okur.
    """
    from frappe.email.doctype.email_queue.email_queue import QueueBuilder

    class Kurucu(QueueBuilder):
        """Belgeyi olduğu gibi gönderir.

        Frappe gövdeyi kendi kabına koyar ve altına "Sent via ERPNext" yazar.
        Müşteriye giden e-posta önizlemenin aynısı olmalıdır. Bu yüzden kap kullanılmaz.
        """

        def email_html_content(self):
            return _tam_belge(self._message)

    onizleme = hazir["onizleme"]
    ekler = [{"fid": ad} for ad in dosyalar or []]
    if hazir["teklif"]:
        belge_html, pdf = hazir.get("pdf") or (None, b"")
        # Belge bu arada değiştiyse eski PDF gitmez. Örnek: ortak koşullar ayarlardan değişti.
        icerik = pdf if belge_html == onizleme["belge_html"] else pdf_uret(onizleme["belge_html"])
        ekler.append({"fname": onizleme["ekler"][0]["ad"], "fcontent": icerik})
    ekler += [{"fname": ad, "fcontent": icerik} for ad, icerik, _ in eposta_ekleri.icerikler(kayit)]
    kurucu = Kurucu(
        recipients=[onizleme["alici_adresi"]],
        cc=hazir.get("cc"),
        bcc=hazir.get("bcc"),
        # CC varsa her iletinin "To" satırında asıl alıcı yazar. BCC adresi hiçbir iletide yazmaz.
        expose_recipients="header" if hazir.get("cc") or hazir.get("bcc") else None,
        sender=onizleme["gonderen"],
        subject=onizleme["konu"],
        message=mesaj or onizleme["html"],
        text_content=onizleme["duz_metin"],
        reference_doctype=kayit.belge_turu,
        reference_name=kayit.belge_adi,
        attachments=ekler,
        reply_to=onizleme["yanit_adresi"],
        communication=iletisim_adi,
        add_unsubscribe_link=0,
        # Mailgun bu başlıktaki değeri teslim bildirimine geri koyar. Bildirim gönderimi bununla bulur.
        email_headers={"X-Mailgun-Variables": json.dumps({"sp_gonderim": kayit.name})},
    )
    # `frappe.sendmail` hesabı gönderen adresinden seçer. Burada hesap ayardaki adla seçilir.
    # QueueBuilder bunun için açık bir girdi sunmaz. Sürüm yükselirse bu satırı yeniden denetleyin.
    kurucu._email_account = hesap
    istemeyen = eposta_ekleri.abonelikten_cikanlar([onizleme["alici_adresi"]], kayit.belge_turu, kayit.belge_adi)
    # Asıl alıcı abonelikten çıktıysa e-posta CC ve BCC adreslerine de gitmez.
    kuyruk = None if istemeyen else kurucu.process(send_now=False)
    if kuyruk:
        kayit.kuyruk_kaydi = kuyruk.name
        kayit.mesaj_kimligi = kuyruk.message_id
    else:
        # Frappe aboneliğini kapatan alıcıya e-posta göndermez.
        kayit.durum = "hata"
        kayit.neden = "istemiyor"
        kayit.cumle = eposta_ekleri.ISTEMIYOR
    kayit.save(ignore_permissions=True)


def mailgun_ile_gonder(gonderim: str) -> None:
    """Arka plan işi. E-postayı Mailgun'ın HTTP adresine gönderir. İş yeniden çalışırsa ikinci kez göndermez."""
    ayni_anda_yazmaya_izin_ver()
    # Kayıt silindiyse gönderim satırı da silinmiştir. O e-posta gitmez.
    if not frappe.db.get_value(GONDERIM_TABLOSU, gonderim, "name", for_update=True):
        return
    kayit = frappe.get_doc(GONDERIM_TABLOSU, gonderim, for_update=True)
    if kayit.durum != "kuyrukta" or kayit.saglayici_kimligi:
        return
    # Arka plan işinin oturumu yoktur. Ayar gönderimin kendi projesinden okunur.
    ayar = ayar_belgesi(gonderimin_projesi(kayit))
    # Açık anahtar adında `key` geçen değişkende durur. Frappe hata günlüğünde bu adı maskeler.
    api_key = ayar.get_password("api_anahtari", raise_exception=False)
    try:
        if not api_key:
            raise hazir_degil()
        adres = mailgun_adresi(ayar, "/v3/{alan}/messages")
    except ApiHatasi:
        hatayi_yaz(kayit, "ayar", "Mailgun ayarı eksik.")
        return
    # Frappe kuyruğu bu denetimi kendi yapar. Bu yolda denetimi biz yaparız.
    cc, bcc = ([a for a in (kayit.get(ad) or "").split(", ") if a] for ad in ("cc", "bcc"))
    istemeyen = eposta_ekleri.abonelikten_cikanlar([kayit.alici_adresi, *cc, *bcc], kayit.belge_turu, kayit.belge_adi)
    if (kayit.alici_adresi or "").lower() in istemeyen:
        hatayi_yaz(kayit, "istemiyor")
        return
    dosyalar = []
    try:
        ekler = eposta_ekleri.icerikler(kayit)
    except ApiHatasi:
        hatayi_yaz(kayit, "ek")
        return
    if kayit.belge_html:
        dosyalar.append(("attachment", (f"Teklif-{kayit.teklif}.pdf", pdf_uret(kayit.belge_html), "application/pdf")))
    if kayit.tur == "destek":
        from sales_partner_core.crm.destek_ekleri import mailgun_dosyalari

        dosyalar.extend(mailgun_dosyalari(kayit.iletisim_kaydi))
    dosyalar += [("attachment", ek) for ek in ekler]
    html, resimler = resimleri_ayir(kayit.html or "")
    # Mailgun bu dosyayı e-postanın ek parçası yapar. HTML'deki `cid:` adresi dosyanın adıdır.
    dosyalar += [("inline", (ad, veri, f"image/{ad.rsplit('.', 1)[1]}")) for ad, veri in resimler.items()]
    kopyalar = {ad: ", ".join(a for a in liste if a.lower() not in istemeyen) for ad, liste in (("cc", cc), ("bcc", bcc))}
    try:
        yanit = _mailgun_cagir(
            "post",
            adres,
            api_key,
            data={
                "from": kayit.gonderen,
                "to": kayit.alici_adresi,
                **{ad: deger for ad, deger in kopyalar.items() if deger},
                "subject": kayit.konu,
                "html": html,
                "text": kayit.duz_metin,
                "h:Reply-To": kayit.yanit_adresi,
                "v:sp_gonderim": kayit.name,
                # Mailgun açılmayı izlerse e-postaya dışarıdan yüklenen gizli bir resim ekler.
                "o:tracking-opens": "no",
            },
            files=dosyalar or None,
            timeout=MAILGUN_SURESI,
        )
    except requests.RequestException as hata:
        hatayi_yaz(kayit, "baglanti" if _baglanti_kurulmadi(hata) else "belirsiz", type(hata).__name__)
        return
    if yanit.status_code != 200:
        # 5xx yanıtta Mailgun isteği almış olabilir. O e-posta yeniden gönderilmez.
        hatayi_yaz(kayit, "belirsiz" if yanit.status_code >= 500 else "ret", f"HTTP {yanit.status_code}")
        return
    try:
        kimlik = str(yanit.json().get("id") or "").strip("<>")
    except ValueError:
        kimlik = ""
    kayit.saglayici_kimligi = kimlik or "kabul edildi"
    kayit.mesaj_kimligi = kimlik or None
    # Mailgun e-postayı aldı. Müşteriye ulaştığını yalnız teslim bildirimi söyler.
    durumu_yaz(kayit, "gonderildi", eposta_sonucu.CUMLELER["gonderildi"])


def _baglanti_kurulmadi(hata: Exception) -> bool:
    """İstek Mailgun'a hiç ulaşmadı mı? Emin olunmayan durumda `False` döner. E-posta gitmiş olabilir."""
    if isinstance(hata, requests.ConnectTimeout):
        return True
    if isinstance(hata, requests.ReadTimeout) or not isinstance(hata, requests.ConnectionError):
        return False
    return any(iz in str(hata) for iz in ("NewConnectionError", "NameResolutionError", "Failed to establish a new connection"))


# --- Mailgun teslim bildirimi --------------------------------------------------------


def imza_gecerli(imza_key: str | None, zaman, belirtec, imza, simdi: float | None = None) -> bool:
    """Mailgun bildiriminin imzasını doğrular.

    İmza, zaman damgası ile belirtecin art arda yazılmış hâlinin HMAC-SHA256 özetidir.
    Anahtar Mailgun'ın bildirim imza anahtarıdır. Eski bildirim reddedilir.
    """
    if not imza_key or not all(isinstance(x, str) and x for x in (zaman, belirtec, imza)):
        return False
    try:
        yas = abs((time.time() if simdi is None else simdi) - int(zaman))
    except ValueError:
        return False
    if yas > BILDIRIM_OMRU:
        return False
    beklenen = hmac.new(imza_key.encode(), f"{zaman}{belirtec}".encode(), hashlib.sha256).hexdigest()
    return hmac.compare_digest(beklenen, imza)


def gonderimin_projesi(kayit) -> str | None:
    """Gönderimin projesi. Projesi yazılmamış eski gönderimin projesi gönderen kullanıcının projesidir."""
    return kayit.get("proje") or kullanicinin_projesi(kayit.get("kullanici"))


def imzayi_dogrulayan_projeler(imza: dict) -> set[str]:
    """Bildirimin imzasını kendi imza anahtarıyla doğrulayan projeler.

    Her projenin Mailgun alan adı ve imza anahtarı ayrıdır. Bildirimi hangi projenin anahtarı doğrularsa
    bildirim o projenindir. İki proje aynı Mailgun hesabını kullanıyorsa küme iki projeyi de taşır.
    """
    projeler = set()
    # Sistem işi: bildirimi misafir gönderir. İmza anahtarları yalnız doğrulamada kullanılır ve yanıta çıkmaz.
    for proje in frappe.get_all(AYAR_TABLOSU, pluck="name", limit=1000):
        # Açık anahtar adında `key` geçen değişkende durur. Frappe hata günlüğünde bu adı maskeler.
        imza_key = get_decrypted_password(AYAR_TABLOSU, proje, "webhook_anahtari", raise_exception=False)
        if imza_gecerli(imza_key, imza.get("timestamp"), imza.get("token"), imza.get("signature")):
            projeler.add(proje)
    return projeler


def mailgun_olayini_isle(govde) -> tuple[int, dict]:
    """Mailgun bildirimini işler. HTTP durumunu ve yanıt gövdesini döner.

    Bildirim yalnız imzasını doğrulayan projenin gönderimini değiştirir.
    Başka projenin gönderimini gösteren bildirim "kayıt yok" yanıtını alır ve hiçbir şeyi değiştirmez.
    """
    govde = nesne(govde)
    imza = nesne(govde.get("signature"))
    projeler = imzayi_dogrulayan_projeler(imza)
    if not projeler:
        return 401, {"kod": "imza-gecersiz", "mesaj": "Bildirimin imzası geçersiz."}
    # Aynı bildirim ikinci kez işlenmez.
    onbellek_anahtari = f"sp_mailgun_bildirimi:{imza['token']}"
    # Süreli anahtar yerel önbelleğe alınmaz. `expires=True` değeri Redis'ten okutur.
    if frappe.cache.get_value(onbellek_anahtari, expires=True):
        return 200, {"durum": "tekrar"}
    sonuc = _bildirimi_uygula(nesne(govde.get("event-data")), projeler)
    # Anahtar bildirim işlendikten sonra yazılır. İşlem hata verirse anahtar yazılmaz.
    # Böylece Mailgun aynı bildirimi yeniden gönderince bildirim kaybolmaz, yeniden işlenir.
    frappe.cache.set_value(onbellek_anahtari, 1, expires_in_sec=BILDIRIM_OMRU * 2)
    return 200, sonuc


def _bildirimi_uygula(olay: dict, projeler: set) -> dict:
    """Bildirimin gösterdiği gönderimin durumunu yazar. Yanıt gövdesini döner."""
    durum = OLAY_DURUMLARI.get(olay.get("event"))
    # Geçici hatada Mailgun yeniden dener. Gönderimin durumu değişmez.
    if not durum or (olay.get("event") == "failed" and olay.get("severity") == "temporary"):
        return {"durum": "atlandi"}
    kod = nesne(olay.get("user-variables")).get("sp_gonderim")
    mesaj_kimligi = str(nesne(nesne(olay.get("message")).get("headers")).get("message-id") or "").strip("<>")
    ad = None
    if isinstance(kod, str) and frappe.db.exists(GONDERIM_TABLOSU, kod):
        ad = kod
    elif mesaj_kimligi:
        ad = frappe.db.get_value(GONDERIM_TABLOSU, {"mesaj_kimligi": mesaj_kimligi}, "name")
    if not ad:
        return {"durum": "kayit-yok"}
    # Gönderim, imzayı doğrulayan projenin değilse bildirim o gönderimi değiştiremez.
    sahibi = frappe.db.get_value(GONDERIM_TABLOSU, ad, ["proje", "kullanici"], as_dict=True)
    if gonderimin_projesi(sahibi) not in projeler:
        return {"durum": "kayit-yok"}
    kayit = frappe.get_doc(GONDERIM_TABLOSU, ad, for_update=True)
    # Mailgun her alıcı için ayrı olay yollar. CC ya da BCC adresinin sonucu müşterinin sonucu değildir.
    if (kayit.cc or kayit.bcc) and metin(olay.get("recipient")).lower() not in ("", (kayit.alici_adresi or "").lower()):
        return {"durum": "atlandi"}
    # Yeniden gönderilen e-postada önceki denemenin geç gelen bildirimi yeni denemenin sonucu değildir.
    if (kayit.deneme or 1) > 1 and mesaj_kimligi != (kayit.mesaj_kimligi or ""):
        return {"durum": "atlandi"}
    if durum == "teslim":
        durumu_yaz(kayit, "teslim", eposta_sonucu.CUMLELER["teslim"])
    else:
        hatayi_yaz(kayit, "adres", str(olay.get("reason") or olay.get("severity") or ""))
    return {"durum": "tamam"}
