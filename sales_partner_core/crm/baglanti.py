"""Posta kutusu, takvim ve kişi bağlantıları: Gmail, Outlook, Google Takvim, Microsoft Takvim, Google Kişiler, Microsoft Kişiler.

Her bağlantı kullanıcıya özeldir. Kullanıcı kendi hesabını bağlar ve kendi bağlantısını kaldırır.
Bu modül bağlantıyı Frappe'nin hazır özellikleriyle kurar. Kendi OAuth akışını yazmaz.

Hazır özellikler:
- OAuth: `Connected App` ve `Token Cache`. OAuth, parolayı vermeden hesaba izin verme yoludur.
  Yönetici her bağlantı için bir `Connected App` kaydı açar. İstemci gizli anahtarı o kaydın `Password` alanındadır.
  Yetki adresini Frappe kurar: `initiate_web_application_flow`. Dönüşü Frappe karşılar: `connected_app.callback`.
- Posta kutusu: `Email Account`. Hesap `OAuth` yöntemiyle ve `connected_user` alanıyla kullanıcıya bağlanır.
  Gelen e-postayı Frappe okur ve `Communication` kaydı açar. Kaydı ilgili adaya `gelen_eposta.py` bağlar.
- Google Takvim: `Google Calendar` ve `Event`. Her CRM görevi için bir `Event` kaydı tutulur.
  Frappe `Event` kaydını Google'a kendisi yazar. Google'daki değişikliği de Frappe'nin kendi eşitlemesi getirir.
- Microsoft Takvim: Frappe'de hazır bağ yoktur. Bu modül Microsoft Graph adresini çağırır.
  Erişim belirteci yine `Connected App` kaydından gelir. Bu yol 26 Aralık 2026 günü gerçek bir hesapla denendi.
  Microsoft değişen etkinliği backend'e kendisi haber verir: `takvim_bildirimi.py`.

Hangi `Connected App` kaydının hangi bağlantıya ait olduğu projenin `SP Eposta Ayarlari` kaydında yazar.
Her projenin kendi kaydı vardır. Kullanıcının bağlantısı kendi projesinin kaydından kurulur.
Yönetici kaydı seçmediyse bağlantı "kurulmadı" sayılır. Kullanıcı bağlantıyı başlatamaz.

Bağlantılar için zamanlanmış iş eklenmez.
Gelen e-postayı ve Google'daki takvim değişikliğini Frappe'nin kendi zamanlayıcısı çeker.
Zamanlayıcı çalışmıyorsa veri `esitle` işlevi çağrılınca gelir.

Takvimde silinen randevu CRM'de iptal edilir ve satış temsilcisi haber alır. Saati olmayan görev yerinde kalır.

Dış istek hiçbir zaman kayıt işleminin içinde yapılmaz. Görev kaydı kesinleşince arka plan işi çalışır.
İş `frappe.enqueue` ile bir kez sıraya girer. Bu zamanlanmış iş değildir.
"""

import datetime
import hashlib
import json
import re
from contextlib import contextmanager
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

import frappe
import requests
from frappe.utils.password import remove_encrypted_password
from rq.timeouts import JobTimeoutException

from sales_partner_core.baglam import ApiHatasi, Baglam, ayni_anda_yazmaya_izin_ver
from sales_partner_core.bicim import gun_metni
from sales_partner_core.crm.adres import backend_adresi, on_yuz_adresi
from sales_partner_core.crm.bildirim import (
    SAHIP_ALANLARI,
    bildirim_yaz,
    gorev_hatirlatmasini_kapat,
)
from sales_partner_core.crm.denetim import denetim_yaz
from sales_partner_core.crm.depo import bugun, simdi
from sales_partner_core.crm.sabitler import OKUMA_SINIRI, SAATLI_GOREV_DAKIKASI
from sales_partner_core.crm.yetki import izinler, kullanicinin_projesi

AYAR_TABLOSU = "SP Eposta Ayarlari"
GOREV = "CRM Task"
GRAPH = "https://graph.microsoft.com/v1.0"
DIS_ISTEK_SURESI = 20
KURULUM_NOKTASI = "sp_baglanti_kurulum"
ESITLEME_NOKTASI = "sp_baglanti_esitleme"
# Bu modülün kendi yazdığı kayıt yeniden bu modüle dönmesin diye kullanılan bayrak.
BAYRAK = "sp_takvim_esitleniyor"
# Bağlantı türleri. `alan`, `SP Eposta Ayarlari` kaydında `Connected App` kaydını gösteren alandır.
TURLER = {
    "gmail": {"ad": "Gmail", "is": "posta", "alan": "gmail_uygulamasi", "servis": "GMail", "sunucu": "imap.gmail.com"},
    "outlook": {
        "ad": "Outlook",
        "is": "posta",
        "alan": "outlook_uygulamasi",
        "servis": "Outlook.com",
        "sunucu": "outlook.office365.com",
    },
    "google-takvim": {"ad": "Google Takvim", "is": "takvim", "alan": "google_takvim_uygulamasi"},
    "microsoft-takvim": {"ad": "Microsoft Takvim", "is": "takvim", "alan": "microsoft_takvim_uygulamasi"},
    # Kişi eşitlemesinin kuralı `rehber.py` dosyasındadır.
    "google-kisiler": {"ad": "Google Kişiler", "is": "kisi", "alan": "google_kisiler_uygulamasi"},
    "microsoft-kisiler": {"ad": "Microsoft Kişiler", "is": "kisi", "alan": "microsoft_kisiler_uygulamasi"},
}
# Kişi bağlantısı takvim bağlantısının istemcisini kullanır. Sağlayıcıda ikinci bir uygulama açılmaz.
KISI_KAYNAGI = {"google-kisiler": "google-takvim", "microsoft-kisiler": "microsoft-takvim"}
KISI_IZINLERI = {
    "google-kisiler": ("openid", "https://www.googleapis.com/auth/userinfo.email", "https://www.googleapis.com/auth/contacts"),
    "microsoft-kisiler": ("offline_access", "User.Read", "Contacts.ReadWrite"),
}
KURULMADI = "Yöneticiniz bu bağlantıyı henüz kurmadı."
# Sağlayıcıdan dönüşte kullanıcının gönderileceği yol. Tek eğik çizgiyle başlar ve ters eğik çizgi taşımaz.
DONUS_DESENI = re.compile(r"^/(?![/\\])[^\\]*$")
DONUS_EN_UZUN = 200
# Frappe'nin dönüş ucu. Adresin sonuna `Connected App` kaydının adı eklenir.
DONUS_UCU = "/api/method/frappe.integrations.doctype.connected_app.connected_app.callback/"
# Frappe dönüş yolunu bu uzunlukta bir alanda tutar.
DONUS_ALANI_EN_UZUN = 140
# Kullanıcının bağlantı durumu Frappe'nin `Token Cache` kaydındaki üç ek alanda durur.
# Kayıt bağlantı kaldırılınca silinir. Böylece durum için ayrı tablo gerekmez.
ADRES_ALANI = "sp_adres"
ESITLEME_ALANI = "sp_son_esitleme"
HATA_ALANI = "sp_hata"
# Bağlanan Microsoft hesabının kimliği. Hesap bağlandıktan sonra Microsoft'tan okunur: `ms_hesabi`.
HESAP_ALANI = "sp_hesap"
# Kullanıcı izni yeniden verince silinen alanlar. Yeni izin başka bir hesaba ait olabilir.
HESABA_BAGLI_ALANLAR = (ADRES_ALANI, ESITLEME_ALANI, HESAP_ALANI, "sp_haber", "sp_haber_ozeti", "sp_haber_bitisi")
# Bu modülün görev için açtığı `Event` kaydını gösteren alan. İşaretsiz etkinliğe dokunulmaz.
ETKINLIK_ISARETI = "sp_gorev_etkinligi"
# Sözleşmedeki zaman İstanbul saatiyle yazılır. Örnek: 2026-11-18T09:30:00+03:00.
SAAT_FARKI = "+03:00"
# İlk eşitlemede takvime yazılacak açık görevlerin üst sınırı.
ILK_GOREV_SINIRI = 500
# Randevunun başlığındaki saat. Örnek: “Kurulum görüşmesini yapın. Saat 14:30.”
BASLIKTAKI_SAAT = re.compile(r"\s*Saat \d{2}:\d{2}\.$")
# Sağlayıcının belirteci geri çevirdiğini gösteren hata sınıfları.
YETKI_HATALARI = ("BelirtecYok", "RefreshError", "AuthenticationError", "InvalidGrantError", "TokenExpiredError")


# Sağlayıcı bu yanıtlarda kullanıcının iznini geri çevirmiştir. Öteki hatalar geçicidir ya da yöneticinin ayarıyla ilgilidir.
IZIN_YANITLARI = ("invalid_grant", "access_denied", "consent_required", "interaction_required", "login_required")


class BelirtecYok(Exception):
    """Sağlayıcı yeni belirteç vermedi. Kullanıcı hesabını yeniden bağlamalıdır."""


class BelirtecYenilenemedi(Exception):
    """Belirteç şimdi yenilenemedi. Kullanıcının izni duruyor. Sonraki iş yeniden dener."""


def tur_gecersiz() -> ApiHatasi:
    return ApiHatasi(404, "kayit-yok", "Aradığınız kayıt bulunamadı.")


def kurulmadi() -> ApiHatasi:
    return ApiHatasi(409, "baglanti-kurulmadi", KURULMADI)


def _tanim(tur) -> dict:
    if not isinstance(tur, str) or tur not in TURLER:
        raise tur_gecersiz()
    return TURLER[tur]


# --- Yöneticinin kurduğu OAuth istemcisi -------------------------------------------------


def uygulama_adi(tur: str, proje: str | None) -> str | None:
    """Projenin bu bağlantı için seçtiği `Connected App` kaydının adı. Proje seçmediyse `None` döner."""
    if not proje:
        return None
    # Sistem işi: ayar kaydını her kullanıcı dolaylı okur. Kayıt adıyla okunur. Ad projenin kodudur.
    return frappe.db.get_value(AYAR_TABLOSU, proje, TURLER[tur]["alan"])


def uygulama(tur: str, kullanici: str | None):
    """Kullanıcının projesindeki bağlantının `Connected App` kaydı. Proje `SP Kullanici Profili` kaydından gelir."""
    return proje_uygulamasi(tur, kullanicinin_projesi(kullanici))


def proje_uygulamasi(tur: str, proje: str | None):
    """Projenin bağlantısının `Connected App` kaydı. Yönetici kaydı kurmadıysa `None` döner.

    Kayıt eksikse de `None` döner: istemci kimliği, gizli anahtar, yetki adresi ya da belirteç adresi yoksa.
    Google Takvim için Frappe'nin `Google Settings` kaydı da açık olmalıdır. Hazır eşitleme o kaydı kullanır.
    """
    _tanim(tur)
    ad = uygulama_adi(tur, proje)
    if not ad or not frappe.db.exists("Connected App", ad):
        return None
    kayit = frappe.get_doc("Connected App", ad)
    tam = kayit.client_id and kayit.authorization_uri and kayit.token_uri and kayit.get_password("client_secret", False)
    if not tam:
        return None
    if tur == "google-takvim" and not _google_ayari_tam(kayit):
        return None
    return kayit


def _google_ayari_tam(kayit) -> bool:
    """Hazır Google eşitlemesi belirteci `Google Settings` kaydındaki istemciyle yeniler. İki kayıt aynı istemciyi taşımalı."""
    ayar = frappe.get_single("Google Settings")
    return bool(ayar.enable and ayar.client_id and ayar.client_id == kayit.client_id)


def belirtec(tur: str, kullanici: str):
    """Kullanıcının geçerli erişim belirteci (`Token Cache`). Bağlantı yoksa `None` döner.

    Süresi dolan belirteç burada yenilenir. Frappe'nin `get_active_token` işlevi her hatada `None` döner.
    Ağ hatası da izin hatası gibi görünür ve kullanıcı boşuna yeniden bağlanır.
    """
    kayit = uygulama(tur, kullanici)
    if not kayit:
        return None
    onbellek = kayit.get_token_cache(kullanici)
    if not onbellek or not onbellek.get_password("access_token", False):
        return None
    if not onbellek.is_expired():
        return onbellek
    try:
        if not onbellek.get_password("refresh_token", False):
            raise BelirtecYok("Yenileme belirteci yok.")
        yeni = kayit.get_oauth2_session(kullanici).refresh_token(
            token_url=kayit.token_uri, body=f"redirect_uri={kayit.redirect_uri}", timeout=DIS_ISTEK_SURESI
        )
    except Exception as hata:
        # Bilerek geniş yakalama: ağ, sağlayıcı ve ayar hataları ayrı türlerdedir. Yalnız izin hatası bağlantıyı bozar.
        if isinstance(hata, BelirtecYok) or getattr(hata, "error", None) in IZIN_YANITLARI:
            hatali_yap(tur, kullanici)
            return None
        if isinstance(hata, JobTimeoutException):
            raise
        raise BelirtecYenilenemedi(f"{TURLER[tur]['ad']} belirteci yenilenemedi: {type(hata).__name__}") from hata
    return onbellek.update_data(yeni)


def hatali_yap(tur: str, kullanici: str) -> None:
    """Bağlantıyı `hata` durumuna alır. Kullanıcı hesabını yeniden bağlayınca durum düzelir."""
    _durumu_yaz(tur, kullanici, {HATA_ALANI: 1})


def _is_suresi(tur: str) -> dict:
    """Eşitleme işinin kuyruğu ve süresi. İlk eşitlemede binlerce kişi yazılabilir. Bu iş uzun kuyrukta çalışır."""
    return {"queue": "long", "timeout": 1500} if TURLER[tur]["is"] == "kisi" else {"queue": "short", "timeout": 300}


def _onbellek_adi(tur: str, kullanici: str) -> str | None:
    """Kullanıcının `Token Cache` kaydının adı. Frappe adı uygulamadan ve kullanıcıdan kurar."""
    ad = uygulama_adi(tur, kullanicinin_projesi(kullanici))
    return f"{ad}-{kullanici}" if ad else None


def kayit_durumu(tur: str, kullanici: str) -> dict:
    """Kullanıcının bağlantı kaydı: durum, adres ve son eşitleme zamanı.

    Durum sırası örnek API'dekiyle aynıdır. Yönetici bağlantıyı kurmadıysa durum `kurulmadi` olur, kullanıcının
    kaydına bakılmaz. Belirteç yoksa `bagli-degil`, sağlayıcı belirteci geri çevirdiyse `hata`, yoksa `bagli` olur.
    """
    bos = {"durum": "bagli-degil", "adres": None, "son_esitleme": None}
    kayit = uygulama(tur, kullanici)
    if not kayit:
        return {**bos, "durum": "kurulmadi"}
    onbellek = kayit.get_token_cache(kullanici)
    if not onbellek or not onbellek.get_password("access_token", False):
        return bos
    return {
        "durum": "hata" if onbellek.get(HATA_ALANI) else "bagli",
        "adres": onbellek.get(ADRES_ALANI) or None,
        "son_esitleme": onbellek.get(ESITLEME_ALANI) or None,
    }


def bagli_mi(tur: str, kullanici: str) -> bool:
    """Bağlantı çalışıyor mu? Hata durumundaki bağlantı bağlı sayılmaz."""
    return kayit_durumu(tur, kullanici)["durum"] == "bagli"


def bagli_takvimler(kullanici: str | None) -> list[str]:
    """Kullanıcının bağlı takvimlerinin adları. Örnek: `["Google Takvim"]`."""
    if not kullanici:
        return []
    return [t["ad"] for tur, t in TURLER.items() if t["is"] == "takvim" and bagli_mi(tur, kullanici)]


def takvim_baglilari(proje: str | None) -> dict[str, list[str]]:
    """Kullanıcı -> bağlı takvimlerinin adları. Liste yanıtı projenin bütün sorumluları için bunu bir kez okur.

    Bağlı takvim, belirteci olan ve `hata` durumunda olmayan bağlantıdır. Kural `kayit_durumu` ile aynıdır.
    Bağlantı çağıranın projesinin ayarından okunur. Başka projenin bağlantısı sonuca girmez.
    """
    sonuc: dict[str, list[str]] = {}
    for tur, tanim in TURLER.items():
        if tanim["is"] != "takvim":
            continue
        kayit = proje_uygulamasi(tur, proje)
        if not kayit:
            continue
        # Sistem işi: belirteç tablosu iç tablodur. Yanıta yalnız görevin takvimde olup olmadığı çıkar.
        satirlar = frappe.get_all(
            "Token Cache", filters={"connected_app": kayit.name, HATA_ALANI: 0}, fields=["name", "user"], limit=5000
        )
        if not satirlar:
            continue
        gizli = frappe.qb.Table("__Auth")
        belirtecli = set(
            frappe.qb.from_(gizli)
            .select(gizli.name)
            .where(gizli.doctype == "Token Cache")
            .where(gizli.fieldname == "access_token")
            .where(gizli.name.isin([s.name for s in satirlar]))
            .run(pluck=True)
        )
        for s in satirlar:
            if s.name in belirtecli and s.user:
                sonuc.setdefault(s.user, []).append(tanim["ad"])
    return sonuc


def googlea_yazilan_gorevler() -> set[str]:
    """Google'da gerçekten kaydı olan görevlerin adları. Google kaydın kimliğini verince görev yazılmış sayılır."""
    suzgec = {"reference_doctype": GOREV, ETKINLIK_ISARETI: 1, "google_calendar_event_id": ("is", "set")}
    # Sistem işi: yalnız görevin takvimde olup olmadığı okunur.
    return set(frappe.get_all("Event", filters=suzgec, pluck="reference_docname", limit=0))


def _durumu_yaz(tur: str, kullanici: str, alanlar: dict) -> None:
    """Bağlantının durum alanlarını yazar. Yalnız ek alanlar yazılır, Frappe'nin kancaları çalışmaz."""
    ad = _onbellek_adi(tur, kullanici)
    if ad and frappe.db.exists("Token Cache", ad):
        frappe.db.set_value("Token Cache", ad, alanlar, update_modified=False)


# --- Durum, başlatma ve kaldırma ------------------------------------------------------


def zaman_metni(zaman) -> str | None:
    """Zamanı saat dilimiyle yazar: 2026-11-18T09:30:00+03:00."""
    return frappe.utils.get_datetime(zaman).strftime("%Y-%m-%dT%H:%M:%S") + SAAT_FARKI if zaman else None


def esitleme_cumlesi(zaman) -> str | None:
    if not zaman:
        return None
    an = frappe.utils.get_datetime(zaman)
    return f"Son eşitleme {gun_metni(an.date().isoformat())} günü saat {an:%H.%M} idi."


def calismiyor(ad: str) -> str:
    return f"{ad} bağlantısı çalışmıyor. Hesabınızı yeniden bağlayın."


def bagli_degil(ad: str) -> str:
    return f"{ad} hesabınız bağlı değil."


def durum_satiri(tur: str, kullanici: str) -> dict:
    """Sözleşmedeki `CrmBaglanti` satırı. Yanıt parola, istemci anahtarı ya da belirteç taşımaz."""
    tanim = TURLER[tur]
    kayit = kayit_durumu(tur, kullanici)
    cumleler = {
        "kurulmadi": KURULMADI,
        "bagli-degil": bagli_degil(tanim["ad"]),
        "bagli": f"{tanim['ad']} hesabınız bağlı.",
        "hata": calismiyor(tanim["ad"]),
    }
    return {
        "tur": tur,
        "ad": tanim["ad"],
        "is": tanim["is"],
        "durum": kayit["durum"],
        "cumle": cumleler[kayit["durum"]],
        "adres": kayit["adres"],
        "son_esitleme": zaman_metni(kayit["son_esitleme"]),
        "esitleme_cumlesi": esitleme_cumlesi(kayit["son_esitleme"]),
    }


def durumlar(b: Baglam) -> dict:
    """Oturumdaki kullanıcının bağlantıları. Başka kullanıcının bağlantısı görünmez.

    Kurulum durumunu yalnız ayarları yönetebilen kullanıcı görür. Öteki kullanıcıda liste boştur.
    """
    baglantilar = [durum_satiri(tur, b.kullanici) for tur in TURLER]
    bagli = len([s for s in baglantilar if s["durum"] == "bagli"])
    kurulum = []
    if izinler(b)["ayar_yonetebilir"]:
        kurabilir = sistem_yoneticisi_mi(b.kullanici)
        for tur, tanim in TURLER.items():
            kayit = proje_uygulamasi(tur, b.proje)
            kaynak = KISI_KAYNAGI.get(tur)
            takvimle_kurulur = bool(kaynak and not kayit and kurabilir and proje_uygulamasi(kaynak, b.proje))
            if kayit:
                cumle = f"{tanim['ad']} bağlantısı kuruldu. Kullanıcılar hesabını bağlayabilir."
            elif takvimle_kurulur:
                cumle = f"{tanim['ad']} bağlantısı kurulmadı. Takvimin ayarıyla tek düğmeyle kurabilirsiniz."
            else:
                cumle = f"{tanim['ad']} bağlantısı kurulmadı. Kurulumu sunucunun ayar sayfasında yapın."
            kurulum.append(
                {
                    "tur": tur,
                    "ad": tanim["ad"],
                    "kuruldu": bool(kayit),
                    "cumle": cumle,
                    "takvimle_kurulur": takvimle_kurulur,
                    # Sağlayıcı izin verdikten sonra yalnız kayıtlı adrese döner. Adres gizli değildir.
                    "donus_adresi": donus_adresi(kayit.name, b.proje) if kayit and kurabilir else None,
                }
            )
    return {
        "baglantilar": baglantilar,
        "cumle": "Henüz bağlı hesabınız yok." if bagli == 0 else f"{bagli} hesabınız bağlı.",
        "kurulum": kurulum,
    }


def sistem_yoneticisi_mi(kullanici: str) -> bool:
    return kullanici == "Administrator" or "System Manager" in frappe.get_roles(kullanici)


def donus_adresi(uygulama_kaydi: str, proje: str | None) -> str:
    """Sağlayıcının izin sayfasından döneceği adres. Yönetici bu adresi Google ya da Microsoft'a kaydeder."""
    return f"{backend_adresi(proje)}{DONUS_UCU}{uygulama_kaydi}"


def kisi_baglantisini_kur(b: Baglam, tur: str) -> dict:
    """Kişi bağlantısını takvim bağlantısının istemcisiyle kurar. Bağlantı zaten kuruluysa hiçbir şey değişmez.

    Gizli anahtar sunucunun içinde bir kayıttan ötekine geçer. Yanıta, denetim kaydına ve günlüğe yazılmaz.
    `Connected App` kaydını Frappe'de yalnız sistem yöneticisi açabilir. Kural burada da aynıdır.
    """
    tanim = _tanim(tur)
    if tur not in KISI_KAYNAGI:
        raise tur_gecersiz()
    if not izinler(b)["ayar_yonetebilir"] or not sistem_yoneticisi_mi(b.kullanici):
        raise ApiHatasi(403, "yetki-yok", "Bu kurulumu yalnız sistem yöneticisi yapabilir.")
    if proje_uygulamasi(tur, b.proje):
        return durumlar(b)
    kaynak = proje_uygulamasi(KISI_KAYNAGI[tur], b.proje)
    if not kaynak:
        ad = TURLER[KISI_KAYNAGI[tur]]["ad"]
        raise ApiHatasi(409, "baglanti-kurulmadi", f"Önce {ad} bağlantısını kurun.")
    # Ad sabittir. Böylece sağlayıcıya kaydedilecek dönüş adresi önceden bilinir.
    kayit_adi = f"crm-{tur}-{b.proje}"
    kayit = frappe.get_doc("Connected App", kayit_adi) if frappe.db.exists("Connected App", kayit_adi) else frappe.new_doc("Connected App")
    kayit.update(
        {
            "provider_name": f"{tanim['ad']} ({b.proje})",
            "client_id": kaynak.client_id,
            "client_secret": kaynak.get_password("client_secret"),
            "openid_configuration": kaynak.openid_configuration,
            "authorization_uri": kaynak.authorization_uri,
            "token_uri": kaynak.token_uri,
            "userinfo_uri": kaynak.userinfo_uri,
            "scopes": [{"scope": izin} for izin in KISI_IZINLERI[tur]],
            "query_parameters": [{"key": p.key, "value": p.value} for p in kaynak.query_parameters],
        }
    )
    if kayit.is_new():
        kayit.insert(set_name=kayit_adi)
    else:
        kayit.save()
    ayar = frappe.get_doc(AYAR_TABLOSU, b.proje)
    ayar.set(tanim["alan"], kayit.name)
    ayar.save(ignore_permissions=True)
    denetim_yaz(b, "ayar", f"{tanim['ad']} bağlantısını kurdu.")
    return durumlar(b)


def donus_yolunu_denetle(donus_yolu) -> str | None:
    """Dönüş yolu bu sitenin içinde olmalıdır. Tam adres ve `//` ile başlayan adres reddedilir.

    Sağlayıcıdan dönüşte Frappe kullanıcıyı bu yola gönderir. Denetim olmasa uç başka siteye yönlendirirdi.
    """
    if donus_yolu is None:
        return None
    gecerli = isinstance(donus_yolu, str) and len(donus_yolu) <= DONUS_EN_UZUN and DONUS_DESENI.match(donus_yolu)
    # Satır sonu ve denetim karakteri taşıyan yol da reddedilir. Böyle bir değer başlığa satır ekleyebilir.
    if not gecerli or any(ord(harf) < 32 for harf in donus_yolu):
        raise ApiHatasi(400, "donus-gecersiz", "Dönüş yolu bu sitenin içinde olmalı.")
    return donus_yolu


def baslat(b: Baglam, tur: str, govde=None) -> dict:
    """Bağlantıyı başlatır. Sağlayıcının yetki adresini döner. Adresi Frappe kurar.

    Kullanıcı bu adreste izin verir. Sağlayıcı kullanıcıyı Frappe'nin dönüş adresine yollar.
    Frappe belirteci `Token Cache` kaydına yazar ve kullanıcıyı gövdedeki `donus_yolu` adresine gönderir.
    Hesap zaten bağlıysa uç yine adres döner. Kullanıcı hesabını yeniden bağlayabilir.
    """
    _tanim(tur)
    kayit = proje_uygulamasi(tur, b.proje)
    if not kayit:
        raise kurulmadi()
    donus_yolu = donus_yolunu_denetle(govde.get("donus_yolu") if isinstance(govde, dict) else None)
    donus_adresini_yaz(kayit, b.proje)
    donus_yolu = _donus_hedefi(donus_yolu, b.proje)
    # Hedef kullanıcı oturumdaki kullanıcıdır. Frappe durum değerini `Token Cache` kaydına yazar.
    adres = kayit.initiate_web_application_flow(user=b.kullanici, success_uri=donus_yolu)
    # Frappe dönüş yolunu yalnız web isteğinde kaydeder ve kendi denetiminden geçirir. Yol burada yukarıdaki
    # denetimden geçti. Aynı değer kayda yazılır. Yol yoksa eski dönüş yolu da silinir.
    frappe.db.set_value("Token Cache", f"{kayit.name}-{b.kullanici}", "success_uri", donus_yolu, update_modified=False)
    return {"tur": tur, "adres": adres}


def donus_adresini_yaz(kayit, proje: str | None) -> None:
    """Sağlayıcının döneceği adresi projenin alan adıyla yazar: `Connected App` kaydının `redirect_uri` alanı.

    Frappe bu adresi sitenin iç adıyla kurar. Örneğin istoc.com isteği backend'e başka bir adla ulaşır.
    Kullanıcının oturumu o adda açık değildir. Dönüş giriş sayfasına düşer ve hesap bağlanmaz.
    """
    adres = f"{backend_adresi(proje)}{DONUS_UCU}{kayit.name}"
    if kayit.redirect_uri != adres:
        # Yalnız adres yazılır. Kayıt yeniden kaydedilirse Frappe kendi adresini geri koyar.
        kayit.db_set("redirect_uri", adres, update_modified=False)


def donus_adreslerini_yaz(ayar, method=None) -> None:
    """Projenin ayarı kaydedilince seçilen bütün `Connected App` kayıtlarının dönüş adresini yazar.

    Yönetici sağlayıcıya kaydedeceği adresi böylece `Connected App` ekranında doğru görür.
    """
    for tanim in TURLER.values():
        ad = ayar.get(tanim["alan"])
        if ad and frappe.db.exists("Connected App", ad):
            donus_adresini_yaz(frappe.get_doc("Connected App", ad), ayar.name)


def _donus_hedefi(donus_yolu: str | None, proje: str | None) -> str | None:
    """Hesap bağlanınca açılacak ekran. Ekranlar başka bir alan adındaysa adres tam yazılır.

    Alan adı site ayarından gelir. İstemci yalnız yolu verir: `donus_yolunu_denetle`.
    """
    if donus_yolu is None:
        return None
    parca = urlsplit(on_yuz_adresi(proje))
    ekranlar = f"{parca.scheme}://{parca.netloc}"
    if ekranlar == backend_adresi(proje):
        return donus_yolu
    tam = ekranlar + donus_yolu
    return tam if len(tam) <= DONUS_ALANI_EN_UZUN else ekranlar


def kaldir(b: Baglam, tur: str) -> dict:
    """Kullanıcının bağlantısını kaldırır ve bağlantının yeni durumunu döner.

    Belirteç silinir. Posta kutusu ve takvim eşitlemesi durur. Bağlantı yoksa uç yine başarılı döner.
    Eski e-postalar kayıtların geçmişinde kalır.
    """
    tanim = _tanim(tur)
    ad = uygulama_adi(tur, b.proje)
    onbellek = f"{ad}-{b.kullanici}" if ad else None
    if onbellek and frappe.db.exists("Token Cache", onbellek):
        # Hedef, oturumdaki kullanıcının kendi belirtecidir. Kayıt adı uygulamadan ve kullanıcıdan kurulur.
        frappe.delete_doc("Token Cache", onbellek, ignore_permissions=True, force=True)
    if tanim["is"] == "posta" and ad:
        suzgec = {"connected_app": ad, "connected_user": b.kullanici}
        for hesap in frappe.get_all("Email Account", filters=suzgec, pluck="name"):
            # Hesap silinmez. Eski e-postalar hesabın adını taşır. Yalnız okuma kapanır.
            frappe.db.set_value("Email Account", hesap, {"enable_incoming": 0, "default_incoming": 0})
    elif tur == "google-takvim":
        for takvim in frappe.get_all("Google Calendar", filters={"user": b.kullanici}, pluck="name"):
            # Takvim kaydı yenileme belirtecinin kopyasını taşır. Bağlantı kalkınca kopya da silinir.
            remove_encrypted_password("Google Calendar", takvim, "refresh_token")
            frappe.db.set_value("Google Calendar", takvim, {"enable": 0, "refresh_token": None})
    return durum_satiri(tur, b.kullanici)


# --- Bağlantı tamamlanınca: `Token Cache` kancası ---------------------------------------


def belirtec_degisti(doc, method=None) -> None:
    """`Token Cache` kancası (`on_update`). Belirteç gelince posta kutusunu ya da takvimi kurar.

    Frappe belirteci sağlayıcıdan dönüşte yazar. Kanca Frappe'nin dönüş ucunu hiçbir zaman durdurmaz.
    """
    tur = _uygulamanin_turu(doc.get("connected_app"), doc.get("user"))
    if not tur or not doc.get("user") or not doc.get_password("access_token", False):
        return
    if doc.get("state"):
        # Kullanıcı hesabı yeniden bağlıyor ve henüz sağlayıcının sayfasındadır.
        return
    onceki = doc.get_doc_before_save()
    # Kullanıcı izni yeni verdiyse ya da bağlantı hatadan dönüyorsa hesap yeniden kurulur. Hesap başka olabilir.
    yeni_izin = bool(onceki and onceki.get("state")) or bool(doc.get(HATA_ALANI))
    if doc.get(HATA_ALANI):
        # Yeni belirteç geldi. Bağlantı yeniden çalışıyor sayılır.
        frappe.db.set_value("Token Cache", doc.name, HATA_ALANI, 0, update_modified=False)
        doc.set(HATA_ALANI, 0)
    if yeni_izin:
        frappe.db.set_value("Token Cache", doc.name, dict.fromkeys(HESABA_BAGLI_ALANLAR), update_modified=False)
        doc.update(dict.fromkeys(HESABA_BAGLI_ALANLAR))
    if _kurulu(tur, doc) and doc.get(ADRES_ALANI) and not yeni_izin:
        # Frappe belirteci her yenilediğinde bu kanca yeniden çalışır. Kurulum bir kez yapılır.
        return
    # Kurulum dış servise gider: adres sağlayıcıdan okunur, Frappe posta kutusuna bağlanmayı dener.
    # Bu yüzden kurulum belirteç kaydı kesinleşince arka plan işinde yapılır. Kanca dönüş ucunu bekletmez.
    frappe.enqueue(
        "sales_partner_core.crm.baglanti.baglantiyi_kur",
        queue="short",
        timeout=300,
        enqueue_after_commit=True,
        tur=tur,
        kullanici=doc.user,
    )


def baglantiyi_kur(tur: str, kullanici: str) -> None:
    """Arka plan işi: bağlanan hesabın adresini okur, posta kutusunu ya da takvimi kurar, ilk eşitlemeyi başlatır.

    İş bir kez çalışır, zamanlanmış iş değildir. Kurulum yarıda kalırsa yazılanlar geri alınır ve hata kaydı açılır.
    Sağlayıcı izni geri çevirirse bağlantı `hata` durumuna alınır.
    """
    ayni_anda_yazmaya_izin_ver()
    kayit = uygulama(tur, kullanici)
    onbellek = kayit.get_token_cache(kullanici) if kayit else None
    if not onbellek or not onbellek.get_password("access_token", False):
        return
    frappe.db.savepoint(KURULUM_NOKTASI)
    try:
        if TURLER[tur]["is"] == "kisi":
            from sales_partner_core.crm import rehber

            # Kişi eşleri hesabın adresiyle ayrılır. Adres okunamazsa eşitleme başlamaz.
            adres = rehber.hesabi_tani(tur, kullanici)
        else:
            adres = hesap_adresi(kayit, onbellek)
        _durumu_yaz(tur, kullanici, {ADRES_ALANI: adres})
        if TURLER[tur]["is"] == "posta":
            posta_hesabini_kur(tur, onbellek, adres)
        elif tur == "google-takvim":
            google_takvimini_kur(onbellek)
    except Exception as hata:
        # Bilerek geniş yakalama: iş arka planda çalışır. Yarım yazı geri alınır, ayrıntı hata kaydına yazılır.
        yetki = yetki_hatasi_mi(hata)
        hatayi_kaydet(KURULUM_NOKTASI, "Bağlantı kurulamadı", f"Tür: {tur}")
        if yetki:
            hatali_yap(tur, kullanici)
        return
    # İlk eşitleme: posta kutusu okunur, açık görevler takvime yazılır.
    frappe.enqueue(
        "sales_partner_core.crm.baglanti.baglantiyi_esitle",
        **_is_suresi(tur),
        enqueue_after_commit=True,
        tur=tur,
        kullanici=kullanici,
    )


def _kurulu(tur: str, onbellek) -> bool:
    """Kullanıcının posta kutusu ya da takvim kaydı kurulu ve açık mı?"""
    if TURLER[tur]["is"] == "posta":
        suzgec = {"connected_app": onbellek.connected_app, "connected_user": onbellek.user, "enable_incoming": 1}
        return bool(frappe.db.exists("Email Account", suzgec))
    if tur == "google-takvim":
        return bool(frappe.db.exists("Google Calendar", {"user": onbellek.user, "enable": 1}))
    return True


def hatayi_kaydet(nokta: str, baslik: str, ayrinti: str) -> bool:
    """Yarım yazıyı geri alır ve hata kaydı açar. Bu işlev hata vermez.

    Yalnız yarım yazı geri alındıysa `True` döner. Geri alma noktası kilitlenmeyle ya da araya giren bir
    kesinleştirmeyle silinmiş olabilir. O durumda işlemin tamamı geri alınır ve `False` döner.
    Çağıranın daha önce yazdığı satırlar varsa çağıran `False` yanıtında işi durdurur ve hatayı yeniden verir.
    Hata kaydı da yazılamazsa ayrıntı sunucunun günlük dosyasına yazılır.
    """
    iz, yerinde = frappe.get_traceback(), True
    try:
        try:
            frappe.db.rollback(save_point=nokta)
        except Exception:
            yerinde = False
            frappe.db.rollback()
        frappe.clear_messages()
        frappe.log_error(title=baslik, message=f"{ayrinti}\n\n{iz}")
    except Exception:
        # Hata kaydı yazılırken kilitlenme çıkmış olabilir. O durumda işlemin tamamı gitmiştir.
        yerinde = False
        frappe.logger("sales_partner_core").exception("%s. %s", baslik, ayrinti)
    return yerinde


def _uygulamanin_turu(ad, kullanici: str | None) -> str | None:
    """`Connected App` kaydı kullanıcının projesinde hangi bağlantıdır? Projenin seçmediği kayıt `None` döner."""
    if not ad:
        return None
    proje = kullanicinin_projesi(kullanici)
    return next((tur for tur in TURLER if uygulama_adi(tur, proje) == ad), None)


def hesap_adresi(kayit, onbellek) -> str:
    """Bağlanan hesabın e-posta adresi. `Connected App` kaydında kullanıcı bilgisi adresi varsa oradan okunur.

    Adres okunamazsa kullanıcının Frappe'deki e-posta adresi kullanılır.
    """
    kullanici_adresi = frappe.db.get_value("User", onbellek.user, "email") or onbellek.user
    if not kayit.userinfo_uri:
        return kullanici_adresi
    try:
        # Adres yöneticinin `Connected App` kaydına yazdığı sağlayıcı adresidir. İstek süre sınırı taşır.
        yanit = requests.get(kayit.userinfo_uri, headers=onbellek.get_auth_header(), timeout=DIS_ISTEK_SURESI)
        veri = yanit.json() if yanit.ok else {}
    except (requests.RequestException, ValueError):
        return kullanici_adresi
    return veri.get("email") or veri.get("mail") or veri.get("userPrincipalName") or kullanici_adresi


@contextmanager
def _yonetici_olarak():
    """İçindeki işi yönetici hesabıyla yapar, sonra eski kullanıcıya döner. Yalnız arka plan işinde kullanılır."""
    onceki = frappe.session.user
    frappe.set_user("Administrator")
    try:
        yield
    finally:
        frappe.set_user(onceki)


def posta_hesabini_kur(tur: str, onbellek, adres: str | None = None) -> str:
    """Kullanıcının posta kutusunu Frappe'nin `Email Account` kaydı olarak kurar. Kaydın adını döner.

    Hesap yalnız e-posta okur. Gönderim `SP Eposta Ayarlari` kaydındaki yoldan yapılır.
    """
    tanim = TURLER[tur]
    kayit = frappe.get_doc("Connected App", onbellek.connected_app)
    adres = adres or hesap_adresi(kayit, onbellek)
    mevcut = frappe.db.get_value("Email Account", {"connected_app": kayit.name, "connected_user": onbellek.user}, "name")
    if not mevcut and frappe.db.exists("Email Account", {"email_id": adres}):
        # Bu adres başka bir hesapta kayıtlıdır. Örneğin sitenin gönderim hesabı ya da başka kullanıcının kutusu.
        # O hesaba dokunulmaz. Kurulum durur, ayrıntı hata kaydına yazılır.
        frappe.throw("Bu e-posta adresi başka bir e-posta hesabında kayıtlı.")
    belge = frappe.get_doc("Email Account", mevcut) if mevcut else frappe.new_doc("Email Account")
    if not mevcut:
        belge.email_account_name = f"{tanim['ad']} {adres}"
        belge.append("imap_folder", {"folder_name": "INBOX"})
    belge.update(
        {
            "email_id": adres,
            "service": tanim["servis"],
            "auth_method": "OAuth",
            "connected_app": kayit.name,
            "connected_user": onbellek.user,
            "enable_incoming": 1,
            "use_imap": 1,
            "use_ssl": 1,
            "email_server": tanim["sunucu"],
            "incoming_port": 993,
            "email_sync_option": "UNSEEN",
            "enable_outgoing": 0,
            # Kutu, sahibinin projesine aittir.
            "sp_proje": kullanicinin_projesi(onbellek.user),
            "default_incoming": 0,
            # Müşteri kaydını CRM uçları açar. Gelen e-posta kendiliğinden kişi ya da aday açmaz.
            "create_contact": 0,
            "notify_if_unreplied": 0,
        }
    )
    # Sistem işi: kullanıcının `Email Account` tablosunda izni yoktur. Hesap kullanıcının kendi belirteciyle kurulur.
    # Frappe v16 kaydı doğrularken oturumdaki kullanıcının iznine ayrıca bakar. `ignore_permissions` orada geçmez.
    with _yonetici_olarak():
        belge.save(ignore_permissions=True)
    return belge.name


def google_takvimini_kur(onbellek) -> str:
    """Kullanıcının `Google Calendar` kaydını kurar. Frappe'nin hazır eşitlemesi bu kaydı kullanır."""
    ad = frappe.db.get_value("Google Calendar", {"user": onbellek.user}, "name")
    belge = frappe.get_doc("Google Calendar", ad) if ad else frappe.new_doc("Google Calendar")
    if not ad:
        # Bu ad kişinin Google takvim listesinde görünür. Ad sitede tek olmalıdır, bu yüzden hesabı da taşır.
        belge.calendar_name = f"{_proje_adi(onbellek.user)} CRM ({onbellek.user})"
        belge.user = onbellek.user
    belge.update({"enable": 1, "pull_from_google_calendar": 1, "push_to_google_calendar": 1})
    # Açık belirteç adında `token` geçen değişkende durur. Frappe hata günlüğünde bu adı maskeler.
    yenileme_token = onbellek.get_password("refresh_token", False)
    if yenileme_token:
        # Hazır eşitleme yenileme belirtecini kendi `Password` alanından okur.
        belge.refresh_token = yenileme_token
    # Sistem işi: takvim kaydı kullanıcının kendi belirteciyle kurulur.
    belge.save(ignore_permissions=True)
    if belge.google_calendar_id and not _google_takvimine_ulasiyor(belge.name):
        # Kullanıcı başka bir Google hesabı bağladı. Eski hesabın takvimi yeni hesapta yoktur.
        # Frappe yeni takvimi ilk eşitlemede açar. Görevler o takvime yeniden yazılır.
        belge.db_set({"google_calendar_id": None, "next_sync_token": None}, update_modified=False)
        suzgec = {"google_calendar": belge.name, ETKINLIK_ISARETI: 1}
        frappe.db.set_value("Event", suzgec, {"google_calendar_event_id": None, "google_calendar_id": None}, update_modified=False)
    return belge.name


def _proje_adi(kullanici: str) -> str:
    proje = kullanicinin_projesi(kullanici)
    return (frappe.db.get_value("SP Proje", proje, "ad") if proje else None) or "Sales Partner"


def _google_takvimini_ac(takvim: str) -> str | None:
    """Google'daki takvimin kimliğini döner. Takvim yoksa Frappe'ye bir kez açtırır.

    Bağlantıdan hemen sonra ilk eşitleme ile yeni görevin işi aynı anda çalışabilir.
    Satır kilidi olmasa iki iş iki ayrı takvim açardı ya da görev kimliksiz takvime yazılamazdı.
    """
    from frappe.integrations.doctype.google_calendar import google_calendar

    kimlik = frappe.db.get_value("Google Calendar", takvim, "google_calendar_id", for_update=True)
    if kimlik:
        return kimlik
    google_calendar.get_google_calendar_object(takvim)
    return frappe.db.get_value("Google Calendar", takvim, "google_calendar_id")


def _google_takvimine_ulasiyor(takvim: str) -> bool:
    """Bağlı hesap, kayıttaki Google takvimini açabiliyor mu? Google yanıt vermezse takvim yerinde sayılır."""
    from frappe.integrations.doctype.google_calendar.google_calendar import (
        get_google_calendar_object,
    )

    try:
        get_google_calendar_object(takvim)
    except Exception as hata:
        # Bilerek geniş yakalama: Google istemcisi çok sayıda hata türü verir. Yalnız "yok" yanıtı geçerlidir.
        # Google "izin yok" yanıtını istek sınırı dolunca da verir. O yanıt takvimi değiştirmez.
        frappe.clear_messages()
        yanit = getattr(hata, "resp", None) or getattr(hata.__context__, "resp", None)
        return str(getattr(yanit, "status", "")) != "404"
    return True


# --- Görevden takvime ---------------------------------------------------------------


def gorevin_kullanicisi(doc) -> str | None:
    """Görevin takvimine yazılacağı kullanıcı: görevin bağlı olduğu kaydın satış temsilcisi."""
    alanlar = SAHIP_ALANLARI.get(doc.get("reference_doctype"))
    if not alanlar or not doc.get("reference_docname"):
        return doc.get("assigned_to") or None
    # Sistem işi: yalnız kaydın sorumlusu okunur.
    s = frappe.db.get_value(doc.reference_doctype, doc.reference_docname, list(alanlar), as_dict=True) or {}
    return next((s.get(alan) for alan in alanlar if s.get(alan)), None) or doc.get("assigned_to") or None


def gorevlerin_kullanicilari(gorevler: list) -> dict[str, str | None]:
    """`görevin adı -> kullanıcı`. Kural `gorevin_kullanicisi` ile aynıdır. Her tablo bir kez okunur."""
    sahipler: dict[tuple, str | None] = {}
    for tablo, alanlar in SAHIP_ALANLARI.items():
        adlar = sorted({g.reference_docname for g in gorevler if g.reference_doctype == tablo and g.reference_docname})
        # Sistem işi: yalnız kayıtların sorumlusu okunur.
        for s in frappe.get_all(tablo, filters={"name": ("in", adlar)}, fields=["name", *alanlar], limit=len(adlar)) if adlar else []:
            sahipler[(tablo, s.name)] = next((s.get(alan) for alan in alanlar if s.get(alan)), None)
    return {g.name: sahipler.get((g.reference_doctype, g.reference_docname)) or g.assigned_to or None for g in gorevler}


def sahip_degisti(doc, method=None) -> None:
    """Aday ve fırsat kancası (`on_update`). Kayıt başka temsilciye geçince açık görevler onun takvimine taşınır."""
    alanlar = SAHIP_ALANLARI.get(doc.doctype) or ()
    if frappe.flags.get(BAYRAK) or doc.flags.in_insert or not any(doc.has_value_changed(alan) for alan in alanlar):
        return
    suzgec = {
        "reference_doctype": doc.doctype,
        "reference_docname": doc.name,
        "status": ("not in", ("Done", "Canceled")),
        "due_date": ("is", "set"),
    }
    # Projede takvim bağlantısı kurulu değilse iş açılmaz. Kimin bağlı olduğuna arka plan işi bakar.
    proje = kullanicinin_projesi(next((doc.get(alan) for alan in alanlar if doc.get(alan)), None)) or doc.get("sp_proje")
    if not any(uygulama_adi(tur, proje) for tur, tanim in TURLER.items() if tanim["is"] == "takvim"):
        return
    # Sistem işi: yalnız görevin adı okunur.
    for ad in frappe.get_all(GOREV, filters=suzgec, pluck="name", limit=ILK_GOREV_SINIRI):
        _esitlemeyi_siraya_koy(ad)


def takvimi_var(kullanici: str | None) -> bool:
    return bool(bagli_takvimler(kullanici))


def gorev_degisti(doc, method=None) -> None:
    """`CRM Task` kancası (`on_update`). Görevi bağlı takvimlere yazacak işi sıraya koyar.

    Takvim dış servistir. Dış istek görevin kaydı kesinleşince arka plan işinde yapılır.
    Böylece takvimin hatası görevi kaydetmeyi durdurmaz ve yarım kayıt dışarı yazılmaz.
    """
    if frappe.flags.get(BAYRAK) or not takvimi_var(gorevin_kullanicisi(doc)):
        return
    _esitlemeyi_siraya_koy(doc.name)


def _esitlemeyi_siraya_koy(gorev: str, haric: str | None = None) -> None:
    frappe.enqueue(
        "sales_partner_core.crm.baglanti.gorevi_esitle",
        queue="short",
        timeout=120,
        enqueue_after_commit=True,
        gorev=gorev,
        **({"haric": haric} if haric else {}),
    )


def gorev_silindi(doc, method=None) -> None:
    """`CRM Task` kancası (`on_trash`). Görevin takvim kaydını kaldıracak işi sıraya koyar."""
    etkinlikler = frappe.get_all("Event", filters=_etkinlik_suzgeci(doc.name), pluck="name")
    for ad in etkinlikler:
        # Frappe bu kancadan sonra bağlı kayıt arar. Etkinlik görevi gösterirse görev silinemez.
        frappe.db.set_value("Event", ad, "reference_docname", None, update_modified=False)
    if frappe.flags.get(BAYRAK) or not (etkinlikler or doc.get("sp_ms_etkinlik")):
        return
    frappe.enqueue(
        "sales_partner_core.crm.baglanti.gorevi_takvimden_sil",
        queue="short",
        timeout=120,
        enqueue_after_commit=True,
        gorev=doc.name,
        ms_etkinlik=doc.get("sp_ms_etkinlik"),
        hesap=doc.get("sp_ms_hesabi"),
        etkinlikler=etkinlikler,
    )


def gorevi_esitle(gorev: str, haric: str | None = None) -> None:
    """Arka plan işi. Görevi yeniden okur ve satış temsilcisinin bağlı takvimlerine yazar.

    Değişiklik bir takvimden geldiyse `haric` o takvimdir. O takvime yeniden yazılmaz.
    """
    ayni_anda_yazmaya_izin_ver()
    if not frappe.db.exists(GOREV, gorev):
        return
    doc = frappe.get_doc(GOREV, gorev)
    _guvenli(lambda: _gorevi_takvime_yaz(doc, haric=haric), f"CRM Task: {gorev}")


def gorevi_takvimden_sil(
    gorev: str, ms_etkinlik: str | None = None, hesap: str | None = None, etkinlikler: list[str] | None = None
) -> None:
    """Arka plan işi. Silinen görevin takvim kayıtlarını kaldırır. Bağı kesilen etkinlikler adıyla gelir."""
    ayni_anda_yazmaya_izin_ver()
    _guvenli(lambda: _takvimden_sil(gorev, ms_etkinlik, hesap, etkinlikler), f"CRM Task: {gorev}")


def _guvenli(is_, ayrinti: str) -> None:
    """Takvim işini çalıştırır. Hata olursa yazdığını geri alır ve hata kaydı açar."""
    frappe.db.savepoint(ESITLEME_NOKTASI)
    onceki = frappe.flags.get(BAYRAK)
    frappe.flags[BAYRAK] = True
    try:
        is_()
    except Exception as hata:
        # Bilerek geniş yakalama: takvim dış servistir. Hata kaydı açılır, iş yeniden denenmez.
        yerinde = hatayi_kaydet(ESITLEME_NOKTASI, "Görev takvime yazılamadı", ayrinti)
        graph_iznini_denetle(hata)
        if not yerinde:
            raise
    finally:
        frappe.flags[BAYRAK] = onceki


def _gorevin_zamani(doc) -> tuple[datetime.datetime, datetime.datetime, bool]:
    """Görevin takvimdeki başlangıcı, bitişi ve bütün gün sürüp sürmediği. Gece yarısı, saati olmayan görevdir."""
    an = frappe.utils.get_datetime(doc.due_date)
    if (an.hour, an.minute) == (0, 0):
        return an, an + datetime.timedelta(days=1), True
    return an, an + datetime.timedelta(minutes=SAATLI_GOREV_DAKIKASI), False


def _takvim_basligi(doc) -> str:
    """Takvimdeki başlık. Saati takvim kendisi gösterir, bu yüzden başlıkta saat yazmaz."""
    return BASLIKTAKI_SAAT.sub("", doc.title or "") or "Görev"


def _takvimde_olmali(doc) -> bool:
    """Günü olan ve iptal edilmemiş görev takvimde durur. Saatinden önce biten iş takvimden çıkar ve saati boşaltır."""
    if not doc.get("due_date") or doc.get("status") == "Canceled":
        return False
    an, _, tam_gun = _gorevin_zamani(doc)
    return tam_gun or doc.get("status") != "Done" or an <= simdi()


def _gorevi_takvime_yaz(doc, yalniz: str | None = None, haric: str | None = None) -> None:
    """Görevi satış temsilcisinin takvimlerine yazar. `yalniz` tek takvimi seçer, `haric` bir takvimi atlar."""
    kullanici = gorevin_kullanicisi(doc)
    if _takvimde_olmali(doc):
        _eski_google_takviminden_sil(doc, kullanici)
        _takvim_isi("microsoft-takvim", kullanici, doc.name, lambda: _eski_microsoft_takviminden_sil(doc, kullanici))
    # Eski takvimden okunan saat görevi değiştirmiş olabilir. Bu yüzden koşula yeniden bakılır.
    if not _takvimde_olmali(doc):
        return _takvimden_sil(doc.name, doc.get("sp_ms_etkinlik"), doc.get("sp_ms_hesabi"))
    if not kullanici:
        return
    # Her takvim ayrı yazılır. Birinin hatası ötekine yazılan kaydın bağını silmez.
    for tur, yaz in (("google-takvim", google_etkinligini_yaz), ("microsoft-takvim", microsoft_etkinligini_yaz)):
        if yalniz not in (None, tur) or tur == haric or not bagli_mi(tur, kullanici):
            continue
        _takvim_isi(tur, kullanici, doc.name, lambda yaz=yaz: yaz(doc, kullanici))


def _takvim_isi(tur: str, kullanici: str | None, gorev: str, is_) -> bool:
    """Tek bir takvimin işini çalıştırır. Hata yalnız bu işin yazdığını geri alır. İş biterse `True` döner."""
    # İşler iç içe çalışabilir. Aynı adlı geri alma noktası dıştakini silerdi.
    nokta = f"sp_takvim_{frappe.generate_hash(length=8)}"
    frappe.db.savepoint(nokta)
    try:
        is_()
        return True
    except Exception as hata:
        # Bilerek geniş yakalama: takvim dış servistir. Hata kaydı açılır, öteki takvimin işi sürer.
        yerinde = hatayi_kaydet(nokta, "Görev takvime yazılamadı", f"CRM Task: {gorev}. Tür: {tur}")
        if kullanici and yetki_hatasi_mi(hata):
            hatali_yap(tur, kullanici)
        if not yerinde:
            # Önceki yazılar da geri alınmıştır. İş sürerse CRM'deki eski saat takvime yazılırdı.
            raise
        return False


def _etkinlik_suzgeci(gorev: str) -> dict:
    """Bu modülün görev için açtığı `Event` kaydı. Kişinin göreve elle bağladığı etkinlik bu süzgece girmez."""
    return {"reference_doctype": GOREV, "reference_docname": gorev, ETKINLIK_ISARETI: 1}


def _eski_google_takviminden_sil(doc, kullanici: str | None) -> None:
    """Kayıt başka temsilciye geçtiyse etkinliği eski temsilcinin takviminden siler."""
    for e in frappe.get_all("Event", filters=_etkinlik_suzgeci(doc.name), fields=["name", "google_calendar"]):
        if _takvimin_sahibi(e.google_calendar) != kullanici:
            _google_etkinligini_sil(doc.name, e.name, e.google_calendar)


def _eski_microsoft_takviminden_sil(doc, kullanici: str | None) -> None:
    """Kayıt başka temsilciye ya da başka hesaba geçtiyse etkinliği eski hesaptan siler."""
    eski_hesap = doc.get("sp_ms_hesabi")
    if not doc.get("sp_ms_etkinlik") or not eski_hesap:
        return
    eski = _hesabin_kullanicisi(eski_hesap)
    if eski == kullanici and ms_hesabi(eski) in (None, eski_hesap):
        # Hesap aynıdır ya da şimdi okunamıyor. Okunamayan hesapta bağ korunur, sonraki eşitlemede denetlenir.
        return
    if bagli_mi("microsoft-takvim", eski):
        # Eski temsilci saati takviminde değiştirmiş olabilir. O değişiklik silmeden önce okunur.
        # Etkinlik yoksa randevu iptal edilmez: onu yarıda kalan başka bir devir işi silmiş olabilir.
        _takvim_isi("microsoft-takvim", eski, doc.name, lambda: microsoft_etkinligini_isle(eski, doc, kapatabilir=False))
        doc.reload()
    _ms_etkinligini_sil(doc.name, doc.sp_ms_etkinlik, eski_hesap)
    doc.sp_ms_etkinlik = doc.sp_ms_hesabi = None


def _takvimin_sahibi(takvim: str | None) -> str | None:
    return frappe.db.get_value("Google Calendar", takvim, "user") if takvim else None


def _google_etkinligini_sil(gorev: str, etkinlik: str, takvim: str | None) -> None:
    """`Event` kaydını siler. Frappe'nin kancası Google'daki kaydı da iptal eder.

    Temsilci hesabını kaldırdıysa Google'a ulaşılamaz. O zaman yalnız sitedeki kayıt silinir.
    """

    def sil():
        frappe.delete_doc("Event", etkinlik, ignore_permissions=True, force=True)

    acik = bool(takvim and frappe.db.get_value("Google Calendar", takvim, "enable"))
    if acik and _takvim_isi("google-takvim", _takvimin_sahibi(takvim), gorev, sil):
        return
    # Takvimi olmayan etkinlikte Frappe Google'a istek göndermez.
    frappe.db.set_value("Event", etkinlik, {"google_calendar": None, "sync_with_google_calendar": 0}, update_modified=False)
    sil()


def _hesabin_kullanicisi(hesap: str) -> str:
    return hesap.rsplit(":", 1)[0]


def ms_hesabi(kullanici: str) -> str | None:
    """Kullanıcının bağladığı Microsoft hesabı. Etkinliğin kimliği yalnız bu hesabın takviminde geçerlidir.

    Hesabı takvimin kendi kimliği belirler. Bağlantının takvim izni bu okumaya yeter.
    Kimlik bir kez okunur ve özeti `Token Cache` kaydında durur. Kullanıcı izni yeniden verince silinir.
    Hesap bağlı değilse ya da okunamazsa `None` döner. O zaman takvime yazılmaz ve randevu iptal edilmez.
    """
    if not bagli_mi("microsoft-takvim", kullanici):
        return None
    kimlik = frappe.db.get_value("Token Cache", _onbellek_adi("microsoft-takvim", kullanici), HESAP_ALANI)
    if not kimlik:
        takvim = graph_istegi(kullanici, "GET", "/me/calendar?$select=id,owner") or {}
        if not takvim.get("id"):
            return None
        kimlik = hashlib.sha256(str(takvim["id"]).encode("utf-8")).hexdigest()[:40]
        adres = (takvim.get("owner") or {}).get("address")
        _durumu_yaz("microsoft-takvim", kullanici, {HESAP_ALANI: kimlik, **({ADRES_ALANI: adres} if adres else {})})
    return f"{kullanici}:{kimlik}"


def _ms_etkinligini_sil(gorev: str, etkinlik: str, hesap: str | None) -> None:
    """Etkinliği açıldığı hesaptan siler. O hesap artık bağlı değilse yalnız görevdeki bağ kalkar."""
    kullanici = _hesabin_kullanicisi(hesap) if hesap else None

    def sil():
        if ms_hesabi(kullanici) == hesap:
            graph_istegi(kullanici, "DELETE", f"/me/events/{etkinlik}")

    if kullanici:
        _takvim_isi("microsoft-takvim", kullanici, gorev, sil)
    if frappe.db.exists(GOREV, gorev):
        frappe.db.set_value(GOREV, gorev, {"sp_ms_etkinlik": None, "sp_ms_hesabi": None}, update_modified=False)


def _takvimden_sil(gorev: str, ms_etkinlik: str | None, hesap: str | None, etkinlikler: list[str] | None = None) -> None:
    suzgec = {"name": ("in", etkinlikler)} if etkinlikler else _etkinlik_suzgeci(gorev)
    for e in frappe.get_all("Event", filters=suzgec, fields=["name", "google_calendar"]):
        _google_etkinligini_sil(gorev, e.name, e.google_calendar)
    if ms_etkinlik:
        _ms_etkinligini_sil(gorev, ms_etkinlik, hesap)


GOOGLE_ALANLARI = ["name", "google_calendar", "google_calendar_event_id", "subject", "starts_on", "ends_on", "all_day", "status"]


def google_etkinligini_yaz(doc, kullanici: str) -> str | None:
    """Görevin `Event` kaydını açar ya da günceller. Google'a yazmayı Frappe'nin `Event` kancası yapar.

    Görevde takvimi ilgilendiren bir değişiklik yoksa hiçbir şey yazılmaz. Kişi saati Google'da yeni değiştirmiş
    olabilir ve CRM bunu henüz okumamıştır. Gereksiz bir yazma o saati geri alırdı.
    """
    mevcut = _google_etkinligi(doc.name)
    takvim = _kisinin_google_takvimi(kullanici, mevcut)
    if not takvim or not _google_takvimini_ac(takvim):
        return None
    if mevcut and mevcut.google_calendar_event_id:
        if _google_farklari(doc, mevcut) == set():
            return mevcut.name
        if "zaman" not in _google_farklari(doc, mevcut) and _googledan_oku(takvim):
            # Yalnız başlık ya da durum değişti. Google'daki yeni saat önce CRM'e alındı.
            doc.reload()
            mevcut = _google_etkinligi(doc.name) or mevcut
    belge = frappe.get_doc("Event", mevcut.name) if mevcut else frappe.new_doc("Event")
    bas, bitis, tam_gun = _gorevin_zamani(doc)
    if mevcut and mevcut.ends_on and not mevcut.all_day and not tam_gun:
        # Kişi görüşmenin süresini takviminde uzatmış olabilir. Süre korunur.
        bitis = bas + (mevcut.ends_on - mevcut.starts_on)
    belge.update(
        {
            "subject": _takvim_basligi(doc),
            "starts_on": str(bas),
            "ends_on": None if tam_gun else str(bitis),
            "all_day": int(tam_gun),
            "event_type": "Private",
            "status": _etkinlik_durumu(doc),
            "reference_doctype": GOREV,
            "reference_docname": doc.name,
            ETKINLIK_ISARETI: 1,
            "sync_with_google_calendar": 1,
            "google_calendar": takvim,
            "google_calendar_id": frappe.db.get_value("Google Calendar", takvim, "google_calendar_id"),
        }
    )
    # Sistem işi: etkinlik görevin satış temsilcisinin takvimine yazılır. Temsilci etkinliğin sahibidir.
    belge.owner = kullanici
    belge.save(ignore_permissions=True)
    belge.db_set("owner", kullanici, update_modified=False)
    return belge.name


def _google_etkinligi(gorev: str):
    return frappe.db.get_value("Event", _etkinlik_suzgeci(gorev), GOOGLE_ALANLARI, as_dict=True)


def _kisinin_google_takvimi(kullanici: str, mevcut) -> str | None:
    """Kişinin iki takvim kaydı varsa etkinlik açıldığı takvimde kalır. Google kimliği yalnız orada geçerlidir."""
    suzgec = {"user": kullanici, "enable": 1}
    eski = frappe.db.get_value("Google Calendar", {**suzgec, "name": mevcut.google_calendar}, "name") if mevcut and mevcut.google_calendar else None
    return eski or frappe.db.get_value("Google Calendar", suzgec, "name")


def _etkinlik_durumu(doc) -> str:
    return "Completed" if doc.status == "Done" else "Open"


def _google_farklari(doc, etkinlik) -> set[str]:
    """Görev ile sitedeki `Event` kaydı arasındaki farklar: `zaman`, `baslik`, `durum`."""
    bas, _, tam_gun = _gorevin_zamani(doc)
    farklar = {
        "zaman": (frappe.utils.get_datetime(etkinlik.starts_on), bool(etkinlik.all_day)) != (bas, tam_gun),
        "baslik": (etkinlik.subject or "") != _takvim_basligi(doc),
        "durum": etkinlik.status != _etkinlik_durumu(doc),
    }
    return {ad for ad, var in farklar.items() if var}


def _googledan_oku(takvim: str) -> bool:
    """Google'daki değişiklikleri şimdi CRM'e alır. Okunamazsa `False` döner, görev yine yazılır."""
    from frappe.integrations.doctype.google_calendar.google_calendar import sync_events_from_google_calendar

    onceki = frappe.flags.get(BAYRAK)
    # Bayrak açıkken `etkinlik_degisti` çalışmaz ve okunan saat göreve geçmezdi.
    frappe.flags[BAYRAK] = False
    try:
        sync_events_from_google_calendar(takvim)
    except Exception as hata:
        # Bilerek geniş yakalama: okuma ek bir önlemdir. Yetki hatası dışında görevin yazılmasını durdurmaz.
        if yetki_hatasi_mi(hata):
            raise
        frappe.clear_messages()
        return False
    finally:
        frappe.flags[BAYRAK] = onceki
    return True


# --- Microsoft Graph --------------------------------------------------------------------


def graph_istegi(kullanici: str, yontem: str, yol: str, govde: dict | None = None) -> dict | None:
    """Microsoft Graph adresini kullanıcının belirteciyle çağırır. Yanıtın JSON gövdesini döner.

    Hedef her zaman `graph.microsoft.com` adresidir. İstek süre sınırı taşır. 404 yanıtı `None` döner.
    Yol, 25 ve 26 Aralık 2026 günlerinde gerçek bir hesapla denendi. Testlerde HTTP isteği taklit edilir.
    """
    onbellek = belirtec("microsoft-takvim", kullanici)
    if not onbellek:
        # `None` "etkinlik yok" demektir. Belirteç yokken etkinliğin durumu bilinmez.
        hata = BelirtecYok("Microsoft Takvim belirteci yok.")
        hata.sp_kullanici = kullanici
        raise hata
    yanit = requests.request(
        yontem,
        f"{GRAPH}{yol}",
        headers={**onbellek.get_auth_header(), "Content-Type": "application/json"},
        data=json.dumps(govde) if govde is not None else None,
        timeout=DIS_ISTEK_SURESI,
    )
    if yanit.status_code == 404:
        return None
    try:
        yanit.raise_for_status()
    except requests.HTTPError as hata:
        hata.sp_kullanici = kullanici
        raise
    return yanit.json() if yanit.content else {}


def graph_iznini_denetle(hata: Exception) -> None:
    """Microsoft izni geri çevirdiyse bağlantıyı `hata` durumuna alır. Yarım yazı geri alındıktan sonra çağrılır."""
    kullanici = getattr(hata, "sp_kullanici", None)
    if kullanici and yetki_hatasi_mi(hata):
        hatali_yap("microsoft-takvim", kullanici)


def microsoft_govdesi(doc) -> dict:
    """Görevin Microsoft Takvim kaydı. Saati olmayan görev bütün gün sürer."""
    bas, bitis, tam_gun = _gorevin_zamani(doc)
    saat_dilimi = frappe.utils.get_system_timezone()
    return {
        "subject": _takvim_basligi(doc),
        "isAllDay": tam_gun,
        "start": {"dateTime": bas.isoformat(), "timeZone": saat_dilimi},
        "end": {"dateTime": bitis.isoformat(), "timeZone": saat_dilimi},
        "showAs": "free" if tam_gun else "busy",
    }


def microsoft_etkinligini_yaz(doc, kullanici: str) -> str | None:
    hesap = ms_hesabi(kullanici)
    if not hesap:
        raise frappe.ValidationError("Bağlanan Microsoft hesabı okunamadı.")
    kimlik = doc.get("sp_ms_etkinlik")
    govde = microsoft_govdesi(doc)
    yanit = graph_istegi(kullanici, "PATCH", f"/me/events/{kimlik}", govde) if kimlik else None
    if yanit is None:
        # Etkinlik yoksa ya da takvimden silinmişse yeniden açılır.
        yanit = graph_istegi(kullanici, "POST", "/me/events", govde)
    yeni = (yanit or {}).get("id")
    if yeni and (yeni != kimlik or doc.get("sp_ms_hesabi") != hesap):
        # Yalnız takvim kimliği ve hesabı yazılır. Görevin sürümü değişmez.
        frappe.db.set_value(GOREV, doc.name, {"sp_ms_etkinlik": yeni, "sp_ms_hesabi": hesap}, update_modified=False)
    return yeni or kimlik


# --- Takvimden göreve ---------------------------------------------------------------


def etkinlik_degisti(doc, method=None) -> None:
    """`Event` kancası (`on_update`). Takvimde değişen etkinliğin görevini günceller.

    Google'daki değişikliği Frappe'nin hazır eşitlemesi `Event` kaydına yazar. Bu kanca değişikliği göreve taşır.
    """
    if frappe.flags.get(BAYRAK) or doc.get("reference_doctype") != GOREV or not doc.get("reference_docname"):
        return
    baslik_degisti, zaman_degisti = _etkinlikte_degisen(doc)
    if not (baslik_degisti or zaman_degisti) or not _gorevin_etkinligi(doc):
        return
    # Yalnız değişen bilgi göreve geçer. Google'daki eski başlık, CRM'de yeni yazılan başlığı ezmez.
    baslik = doc.subject if baslik_degisti else None
    zaman = doc.starts_on if zaman_degisti else None
    _guvenli(lambda: goreve_yaz(doc.reference_docname, baslik, zaman, bool(doc.all_day), kaynak="google-takvim"), f"Event: {doc.name}")


def _etkinlikte_degisen(doc) -> tuple[bool, bool]:
    """Google'dan gelen kayıtta başlık ve zaman gerçekten değişti mi?

    Google, CRM'in kendi yazdığı etkinliği de geri gönderir. O kayıt görevde sonradan değişen saati ezmemelidir.
    """
    onceki = doc.get_doc_before_save()
    if not onceki:
        return True, True
    zaman = frappe.utils.get_datetime
    return onceki.subject != doc.subject, (zaman(onceki.starts_on), bool(onceki.all_day)) != (zaman(doc.starts_on), bool(doc.all_day))


def _gorevin_etkinligi(doc) -> bool:
    """Etkinlik bu modülün görev için açtığı etkinlik mi?

    `Event` kaydını her masa kullanıcısı açabilir. Başkasının açtığı etkinlik görevi değiştiremez.
    Etkinlik, görevin satış temsilcisinin kendi Google takvimine bağlı olmalıdır. Sahibi de o temsilci olmalıdır.
    """
    if not doc.get(ETKINLIK_ISARETI) or not doc.get("sync_with_google_calendar") or not doc.get("google_calendar"):
        return False
    if not frappe.db.exists(GOREV, doc.reference_docname):
        return False
    kullanici = gorevin_kullanicisi(frappe.get_doc(GOREV, doc.reference_docname))
    takvim_sahibi = frappe.db.get_value("Google Calendar", doc.google_calendar, "user")
    # Sahip alanı veritabanından okunur. İstekle gelen değere güvenilmez.
    sahip = frappe.db.get_value("Event", doc.name, "owner")
    return bool(kullanici) and takvim_sahibi == kullanici and sahip == kullanici


def goreve_yaz(
    gorev_adi: str, baslik: str | None, zaman, tam_gun: bool = True, takvimden: bool = True, kaynak: str | None = None
) -> bool:
    """Takvimdeki başlığı, günü ve saati göreve yazar. Görev değiştiyse `True` döner.

    Randevunun CRM'deki başlığı saati de söyler. Saat takvimde değişince başlıktaki saat de değişir.
    `takvimden` yanlışsa değişiklik ERPNext ekranından gelmiştir. O zaman görev takvime de yazılır.
    `kaynak` değişikliğin geldiği takvimdir. Kişinin öteki takvimi varsa görev yalnız ona yazılır.
    Kaydı oturumdaki kişinin izni korur.
    """
    if not frappe.db.exists(GOREV, gorev_adi):
        return False
    gorev = frappe.get_doc(GOREV, gorev_adi)
    degisti = False
    an = frappe.utils.get_datetime(zaman) if zaman else None
    if an and tam_gun:
        an = an.replace(hour=0, minute=0, second=0, microsecond=0)
    baslik = baslik or gorev.title
    if an and baslik and (BASLIKTAKI_SAAT.search(gorev.title or "") or BASLIKTAKI_SAAT.search(baslik)):
        baslik = BASLIKTAKI_SAAT.sub("", baslik) + ("" if tam_gun else f" Saat {an:%H:%M}.")
    if baslik and baslik != gorev.title:
        gorev.title, degisti = baslik, True
    if an and an != (frappe.utils.get_datetime(gorev.due_date) if gorev.due_date else None):
        gorev.due_date, degisti = str(an), True
    if not takvimden and gorev.status in ("Done", "Canceled"):
        # Kapanan randevu ERPNext'te yeniden açıldı.
        gorev.update({"status": "Todo", "sp_tamamlanma": None})
        degisti = True
    if degisti:
        onceki = frappe.flags.get(BAYRAK)
        # Takvimden gelen değişiklik yeniden takvime yazılmaz.
        frappe.flags[BAYRAK] = takvimden
        try:
            # Sistem işi: değişikliği görevin sahibi kendi takviminde yaptı. Hedef, etkinliğin bağlı olduğu görevdir.
            gorev.save(ignore_permissions=takvimden)
        finally:
            frappe.flags[BAYRAK] = onceki
        if takvimden and len(bagli_takvimler(gorevin_kullanicisi(gorev))) > 1:
            _esitlemeyi_siraya_koy(gorev.name, haric=kaynak)
    return degisti


def randevuyu_kapat(gorev_adi: str, izinli: bool = True) -> bool:
    """Takvimde ya da ERPNext'te silinen randevunun görevini kapatır ve satış temsilcisine haber verir.

    Saati geçmiş randevu yapılmış sayılır. Saati olmayan göreve dokunulmaz: kişi takvimini temizlemiş olabilir.
    Adayın durumu değişmez. Durumu satış temsilcisi seçer.
    `izinli` yanlışsa kaydı oturumdaki kişinin izni korur.
    """
    if not frappe.db.exists(GOREV, gorev_adi):
        return False
    gorev = frappe.get_doc(GOREV, gorev_adi)
    an = frappe.utils.get_datetime(gorev.due_date) if gorev.due_date else None
    if gorev.status in ("Done", "Canceled") or not an or (an.hour, an.minute) == (0, 0):
        return False
    yapildi = an <= simdi()
    gorev.status = "Done" if yapildi else "Canceled"
    gorev.sp_tamamlanma = bugun() if yapildi else None
    # Görev iptal edilince öteki takvimlerdeki kaydı da silinir: `gorev_degisti`.
    gorev.save(ignore_permissions=izinli)
    gorev_hatirlatmasini_kapat(gorev.sp_kod)
    if yapildi:
        return True
    tablolar = {"CRM Lead": ("aday", "lead_name"), "CRM Deal": ("firsat", "organization")}
    tur, alan = tablolar.get(gorev.reference_doctype, (None, None))
    if tur:
        # Sistem işi: haber, kaydın kendi satış temsilcisine gider.
        kayit = frappe.db.get_value(gorev.reference_doctype, gorev.reference_docname, ["sp_kod", alan], as_dict=True) or {}
        cumle = f"“{kayit.get(alan) or kayit.get('sp_kod')}” adlı müşterinin {gun_metni(an.date().isoformat())} günü saat {an:%H:%M} randevusu iptal edildi. Kaydın durumunu değiştirin."
        bildirim_yaz(gorevin_kullanicisi(gorev), "atama", cumle, tur, kayit.get("sp_kod"))
    return True


def yorum_eklendi(doc, method=None) -> None:
    """`Comment` kancası (`after_insert`). Google Takvim'den silinen randevuyu CRM'de iptal eder.

    Frappe silinen etkinliği kancasız kapatır ve etkinliğe bir yorum ekler. Silindiği yalnız bu yorumdan anlaşılır.
    """
    if doc.get("reference_doctype") != "Event" or doc.get("comment_type") != "Info" or frappe.flags.get(BAYRAK):
        return
    etkinlik = frappe.db.exists("Event", doc.reference_name) and frappe.get_doc("Event", doc.reference_name)
    if not etkinlik or etkinlik.status != "Closed" or etkinlik.reference_doctype != GOREV or not _gorevin_etkinligi(etkinlik):
        return
    _takvimden_kapat(etkinlik.reference_docname)


def _takvimden_kapat(gorev: str) -> bool:
    """Takvimde silinen randevuyu kapatır. Hata takvim eşitlemesini durdurmaz.

    Kilitlenme bunun dışındadır. Orada Frappe'nin aynı eşitlemede yazdığı satırlar da geri alınmıştır.
    Hata yükselir, eşitleme yarım kalır ve sonraki eşitleme aynı değişikliği yeniden okur.
    """
    frappe.db.savepoint(ESITLEME_NOKTASI)
    try:
        return randevuyu_kapat(gorev)
    except Exception:
        # Bilerek geniş yakalama: iş Frappe'nin kendi eşitleme döngüsünün içinde de çalışır.
        if not hatayi_kaydet(ESITLEME_NOKTASI, "Takvimde silinen randevu kapatılamadı", f"CRM Task: {gorev}"):
            raise
        return False


def microsoft_etkinligini_isle(kullanici: str, gorev, kapatabilir: bool = True) -> bool:
    """Bir Microsoft etkinliğini okur ve görevine yazar. Görev değiştiyse `True` döner.

    `kapatabilir` yanlışsa silinmiş etkinlik randevuyu iptal etmez.
    """
    if gorev.status in ("Done", "Canceled") or not belirtec("microsoft-takvim", kullanici):
        return False
    if not gorev.sp_ms_etkinlik or not gorev.sp_ms_hesabi or gorev.sp_ms_hesabi != ms_hesabi(kullanici):
        # Etkinlik başka bir hesabın takvimindedir. Bu hesapta bulunmaması silindiği anlamına gelmez.
        return False
    alanlar = "subject,start,isAllDay,isCancelled,lastModifiedDateTime"
    etkinlik = graph_istegi(kullanici, "GET", f"/me/events/{gorev.sp_ms_etkinlik}?$select={alanlar}")
    if etkinlik is None or etkinlik.get("isCancelled"):
        return kapatabilir and _takvimden_kapat(gorev.name)
    degisme = _graph_zamani({"dateTime": etkinlik.get("lastModifiedDateTime"), "timeZone": "UTC"}, False)
    if degisme and gorev.modified and degisme < frappe.utils.get_datetime(gorev.modified).replace(microsecond=0):
        # Görev takvimden sonra CRM'de değişti. Eski takvim saati yeni saati ezmez.
        return False
    tam_gun = etkinlik.get("isAllDay") is not False
    return goreve_yaz(gorev.name, etkinlik.get("subject"), _graph_zamani(etkinlik.get("start"), tam_gun), tam_gun, kaynak="microsoft-takvim")


MICROSOFT_GOREV_ALANLARI = ["name", "modified", "status", "sp_ms_etkinlik", "sp_ms_hesabi", "reference_doctype", "reference_docname", "assigned_to"]


def microsoft_takviminden_cek(kullanici: str) -> int:
    """Microsoft Takvim'deki değişiklikleri görevlere yazar. Değişen görev sayısını döner."""
    degisen = 0
    # Biten görev bir daha okunmaz. Yoksa her eşitlemede bütün eski görevler için istek gider.
    suzgec = {"sp_ms_etkinlik": ("is", "set"), "status": ("not in", ("Done", "Canceled"))}
    gorevler = frappe.get_all(GOREV, filters=suzgec, fields=MICROSOFT_GOREV_ALANLARI, order_by="due_date desc, name asc", limit=OKUMA_SINIRI)
    kullanicilar = gorevlerin_kullanicilari(gorevler)
    for g in [g for g in gorevler if kullanicilar[g.name] == kullanici][:ILK_GOREV_SINIRI]:
        nokta = "sp_ms_etkinlik_okuma"
        frappe.db.savepoint(nokta)
        try:
            degisen += 1 if microsoft_etkinligini_isle(kullanici, g) else 0
        except Exception as hata:
            if yetki_hatasi_mi(hata) or isinstance(hata, (BelirtecYenilenemedi, JobTimeoutException)):
                raise
            # Bilerek geniş yakalama: bir etkinliğin hatası öteki görevlerin eşitlemesini durdurmaz.
            if not hatayi_kaydet(nokta, "Microsoft Takvim okunamadı", f"CRM Task: {g.name}"):
                raise
    return degisen


def _graph_zamani(baslangic: dict | None, tam_gun: bool) -> datetime.datetime | None:
    """Graph'ın verdiği başlangıcı sitenin saatine çevirir. Bütün gün süren etkinlikte yalnız gün geçerlidir."""
    metin = str((baslangic or {}).get("dateTime") or "")[:19]
    if not metin:
        return None
    an = datetime.datetime.fromisoformat(metin)
    if tam_gun or baslangic.get("timeZone") != "UTC":
        return an
    return an.replace(tzinfo=datetime.timezone.utc).astimezone(ZoneInfo(frappe.utils.get_system_timezone())).replace(tzinfo=None)


def esitle(b: Baglam, tur: str) -> dict:
    """Bağlantının eşitlemesini şimdi başlatır. Zamanlayıcı beklenmez. İş arka planda çalışır.

    Posta kutusunda Frappe'nin `Email Account.receive` işlevi çağrılır.
    Google Takvim'de Frappe'nin hazır eşitlemesi çağrılır. Microsoft Takvim'de Graph okunur.
    Frappe'nin bu işlevleri işlemi kendileri kesinleştirir. Bu yüzden iş isteğin içinde çalışmaz.
    Kurulmamış ve bağlı olmayan bağlantı 409 `baglanti-yok`, hata durumundaki bağlantı 409 `baglanti-hatali` alır.
    """
    tanim = _tanim(tur)
    durum = kayit_durumu(tur, b.kullanici)["durum"]
    if durum == "hata":
        raise ApiHatasi(409, "baglanti-hatali", calismiyor(tanim["ad"]))
    if durum != "bagli":
        raise ApiHatasi(409, "baglanti-yok", bagli_degil(tanim["ad"]))
    frappe.enqueue(
        "sales_partner_core.crm.baglanti.baglantiyi_esitle",
        **_is_suresi(tur),
        enqueue_after_commit=True,
        tur=tur,
        kullanici=b.kullanici,
    )
    return durum_satiri(tur, b.kullanici)


def yetki_hatasi_mi(hata: Exception) -> bool:
    """Hata, sağlayıcının belirteci geri çevirdiğini mi gösteriyor?"""
    durum = getattr(getattr(hata, "response", None), "status_code", None) or getattr(getattr(hata, "resp", None), "status", None)
    return type(hata).__name__ in YETKI_HATALARI or str(durum) == "401"


def baglantiyi_esitle(tur: str, kullanici: str) -> None:
    """Arka plan işi. Kullanıcının posta kutusunu ya da takvimini şimdi çeker ve son eşitleme zamanını yazar.

    Sağlayıcı belirteci geri çevirirse bağlantı `hata` durumuna alınır. Başka hata yalnız hata kaydına yazılır.
    """
    ayni_anda_yazmaya_izin_ver()
    tanim = _tanim(tur)
    if not bagli_mi(tur, kullanici):
        return
    frappe.db.savepoint(ESITLEME_NOKTASI)
    try:
        if tanim["is"] == "posta":
            ad = uygulama_adi(tur, kullanicinin_projesi(kullanici))
            suzgec = {"connected_app": ad, "connected_user": kullanici, "enable_incoming": 1}
            for hesap in frappe.get_all("Email Account", filters=suzgec, pluck="name"):
                frappe.get_doc("Email Account", hesap).receive()
        elif tanim["is"] == "kisi":
            from sales_partner_core.crm import rehber

            if not rehber.esitle(tur, kullanici):
                # Aynı rehberi başka bir iş eşitliyor ya da kullanıcının CRM izni yok. Eşitleme bitmiş sayılmaz.
                return
        else:
            # Önce takvim okunur. Yoksa CRM'deki eski saat, takvimde değişen saati ezer.
            if tur == "google-takvim":
                from frappe.integrations.doctype.google_calendar.google_calendar import (
                    sync_events_from_google_calendar,
                )

                for takvim in frappe.get_all("Google Calendar", filters={"user": kullanici, "enable": 1}, pluck="name"):
                    _google_takvimini_ac(takvim)
                    sync_events_from_google_calendar(takvim)
            else:
                # Belirteç bir kez, işin başında yenilenir. Yoksa her görev aynı ağ hatasını ayrıca bekler.
                if not belirtec(tur, kullanici):
                    return
                microsoft_takviminden_cek(kullanici)
                # Takvimden okunan saat yazmadan önce kesinleşir. Yazarken çıkan kilitlenme onu geri alamaz.
                frappe.db.commit()
                frappe.db.savepoint(ESITLEME_NOKTASI)
            acik_gorevleri_takvime_yaz(kullanici, tur)
        if not bagli_mi(tur, kullanici):
            # Sağlayıcı izni yazarken geri çevirdi. Eşitleme bitmiş sayılmaz.
            return
    except Exception as hata:
        # Bilerek geniş yakalama: iş dış servise bağlıdır. İş yeniden denenmez, ayrıntı hata kaydına yazılır.
        yetki_hatasi = yetki_hatasi_mi(hata)
        hatayi_kaydet(ESITLEME_NOKTASI, "Bağlantı eşitlenemedi", f"Tür: {tur}")
        if yetki_hatasi:
            hatali_yap(tur, kullanici)
        return
    _durumu_yaz(tur, kullanici, {ESITLEME_ALANI: simdi()})
    if tur == "microsoft-takvim":
        from sales_partner_core.crm.takvim_bildirimi import aboneligi_sagla

        aboneligi_sagla(kullanici)


def acik_gorevleri_takvime_yaz(kullanici: str, tur: str) -> int:
    """Kullanıcının günü olan açık görevlerini `tur` takvimine yazar. Yazılan görev sayısını döner.

    Öteki takvime dokunulmaz. O takvimde CRM'in henüz okumadığı bir değişiklik durabilir.

    Takvim bağlanmadan önce açılan görevler ilk eşitlemede takvime bu işlevle girer.
    """
    # Sistem işi: yalnız görevin bağlı kaydı ve günü okunur. Aşağıda yalnız bu kullanıcının görevleri seçilir.
    gorevler = frappe.get_all(
        GOREV,
        filters={"status": ("not in", ("Done", "Canceled")), "due_date": ("is", "set"), "reference_doctype": ("in", list(SAHIP_ALANLARI))},
        fields=["name", "reference_doctype", "reference_docname", "assigned_to"],
        order_by="due_date asc, name asc",
        limit=OKUMA_SINIRI,
    )
    yazilan = 0
    for g in gorevler:
        if yazilan >= ILK_GOREV_SINIRI:
            break
        if gorevin_kullanicisi(g) != kullanici:
            continue
        _guvenli(lambda ad=g.name: _gorevi_takvime_yaz(frappe.get_doc(GOREV, ad), yalniz=tur), f"CRM Task: {g.name}")
        yazilan += 1
    return yazilan
