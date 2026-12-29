"""Microsoft Takvim'in değişiklik haberi.

Microsoft, takvimi değişen kullanıcıyı backend'e kendisi haber verir. Böylece CRM takvimi sürekli izler.
Bu dosya zamanlanmış iş kurmaz.
- Kullanıcı takvimini bağlayınca backend Microsoft'tan haber ister: `aboneligi_sagla`.
- Microsoft haberi `microsoft_bildirimi` ucuna gönderir. Uç yalnız haberi alır, takvimi arka plan işi okur.
- Haber isteği en çok yedi gün geçerlidir. Süre bitmeden Microsoft yenileme ister. Backend isteği o anda yeniler.

Güvenlik:
- Uç oturum istemez. Her haber, isteğin sırrını taşımalıdır. Kayıtta yalnız sırrın özeti durur.
- Haberin içeriğine güvenilmez. Haber yalnız "takvimi yeniden oku" demektir. Veri Microsoft'tan okunur.

Bu yol 26 Aralık 2026 günü gerçek bir hesapla denendi. Kaynak: Microsoft Graph "change notifications" belgesi.
"""

import datetime
import hashlib
import hmac
import secrets

import frappe
from frappe.rate_limiter import rate_limit

from sales_partner_core.baglam import ApiHatasi, ayni_anda_yazmaya_izin_ver
from sales_partner_core.crm import baglanti
from sales_partner_core.crm.adres import acik_sayfa_adresi
from sales_partner_core.crm.takvim_aboneligi import internetten_ulasilir
from sales_partner_core.crm.yetki import kullanicinin_projesi

TUR = "microsoft-takvim"
TABLO = "Token Cache"
YOL = "takvim/microsoft-bildirimi"
KIMLIK, OZET, BITIS = "sp_haber", "sp_haber_ozeti", "sp_haber_bitisi"
# Microsoft en çok 10.080 dakika kabul eder.
OMUR = datetime.timedelta(days=6)
# Süre bu kadar kalınca ilk fırsatta uzatılır.
YENILEME_PAYI = datetime.timedelta(days=2)
# Bir istekte bu kadar haber işlenir. Dış istek sınırsız iş açamaz.
HABER_SINIRI = 100
DOGRULAMA_EN_UZUN = 2048
# Bir adresten bir dakikada en çok bu kadar istek gelir. Microsoft bütün kullanıcıların haberini az sayıda adresten yollar.
UC_SINIRI = 600
UC_SURESI = 60
SAYAC_ADI = "sales_partner_core.takvim_haberi"
NOKTA = "sp_takvim_haberi"


def _ozet(sir: str) -> str:
    return hashlib.sha256(sir.encode("utf-8")).hexdigest()


def _kayit(kullanici: str):
    ad = baglanti._onbellek_adi(TUR, kullanici)
    return frappe.db.get_value(TABLO, ad, ["name", KIMLIK, BITIS], as_dict=True) if ad else None


def _bitis_metni(an: datetime.datetime) -> str:
    return an.astimezone(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def aboneligi_sagla(kullanici: str, zorla: bool = False) -> None:
    """Arka plan işi. Kullanıcının takvimi için Microsoft'tan haber ister ya da eski isteğin süresini uzatır.

    Hata bağlantıyı bozmaz. O zaman takvim yalnız kullanıcı eşitleyince okunur.
    """
    frappe.db.savepoint(NOKTA)
    try:
        _sagla(kullanici, zorla)
    except Exception as hata:
        # Bilerek geniş yakalama: iş dış servise bağlıdır. Ayrıntı hata kaydına yazılır.
        baglanti.hatayi_kaydet(NOKTA, "Microsoft Takvim'den haber istenemedi", "Tür: microsoft-takvim")
        baglanti.graph_iznini_denetle(hata)


def _sagla(kullanici: str, zorla: bool) -> None:
    kayit = _kayit(kullanici)
    adres = acik_sayfa_adresi(YOL, kullanicinin_projesi(kullanici))
    if not kayit or not internetten_ulasilir(adres) or not baglanti.belirtec(TUR, kullanici):
        return
    simdi = frappe.utils.now_datetime()
    if kayit[KIMLIK] and kayit[BITIS] and kayit[BITIS] - simdi > YENILEME_PAYI and not zorla:
        return
    yeni_bitis = datetime.datetime.now(datetime.timezone.utc) + OMUR
    govde = {"expirationDateTime": _bitis_metni(yeni_bitis)}
    if kayit[KIMLIK] and baglanti.graph_istegi(kullanici, "PATCH", f"/subscriptions/{kayit[KIMLIK]}", govde) is not None:
        frappe.db.set_value(TABLO, kayit.name, BITIS, simdi + OMUR, update_modified=False)
        return
    # İstek yoktur ya da Microsoft onu silmiştir. Yeni istek açılır.
    sir = secrets.token_urlsafe(32)
    yanit = baglanti.graph_istegi(
        kullanici,
        "POST",
        "/subscriptions",
        {
            **govde,
            "changeType": "updated,deleted",
            "resource": "/me/events",
            "notificationUrl": adres,
            "lifecycleNotificationUrl": adres,
            "clientState": sir,
        },
    )
    if (yanit or {}).get("id"):
        alanlar = {KIMLIK: yanit["id"], OZET: _ozet(sir), BITIS: simdi + OMUR}
        frappe.db.set_value(TABLO, kayit.name, alanlar, update_modified=False)


# --- Microsoft'tan gelen istek ------------------------------------------------------------


def dogrulama_yaniti(deger) -> str | None:
    """Microsoft adresi ilk kez denerken bir değer yollar. Uç aynı değeri düz yazı olarak geri verir."""
    return deger if isinstance(deger, str) and 0 < len(deger) <= DOGRULAMA_EN_UZUN else None


@rate_limit(limit=UC_SINIRI, seconds=UC_SURESI)
def _sinirli(is_):
    return is_()


def sayacla(is_):
    """Ucun işini istek sınırıyla yapar. Sınırı aşan istek 429 alır. Microsoft bu haberi sonra yeniden yollar."""
    # Frappe sayacı `cmd` değerine göre tutar. Değer sabitlenir: istemci başka bir `cmd` yazıp yeni sayaç açamaz.
    onceki = frappe.local.form_dict.get("cmd")
    frappe.local.form_dict["cmd"] = SAYAC_ADI
    try:
        return _sinirli(is_)
    except frappe.RateLimitExceededError as hata:
        frappe.clear_messages()
        raise ApiHatasi(429, "cok-istek", "Çok fazla istek geldi. Biraz sonra yeniden deneyin.") from hata
    finally:
        frappe.local.form_dict["cmd"] = onceki


def haberleri_al(govde) -> int:
    """Gelen haberleri denetler ve işleri sıraya koyar. Sıraya giren iş sayısını döner.

    Tanınmayan haber sessizce atlanır. Yanıt her durumda aynıdır: dışarıdaki kişi hangi kaydın var olduğunu öğrenemez.
    """
    satirlar = govde.get("value") if isinstance(govde, dict) else None
    isler: dict[tuple, dict] = {}
    for haber in (satirlar if isinstance(satirlar, list) else [])[:HABER_SINIRI]:
        kullanici = _haberin_kullanicisi(haber)
        if not kullanici:
            continue
        olay = haber.get("lifecycleEvent")
        if olay in ("reauthorizationRequired", "subscriptionRemoved"):
            isler[("aboneligi_sagla", kullanici)] = {"kullanici": kullanici, "zorla": True}
        elif olay == "missed":
            isler[("hepsini_oku", kullanici)] = {"kullanici": kullanici}
        elif not olay:
            kaynak = haber.get("resourceData")
            etkinlik = kaynak.get("id") if isinstance(kaynak, dict) else None
            # Kullanıcının kendi özel etkinlikleri de haber üretir. Yalnız CRM görevinin etkinliği okunur.
            if isinstance(etkinlik, str) and frappe.db.exists(baglanti.GOREV, {"sp_ms_etkinlik": etkinlik}):
                isler[("etkinligi_oku", kullanici, etkinlik)] = {"kullanici": kullanici, "etkinlik": etkinlik}
    for anahtar, girdiler in isler.items():
        frappe.enqueue(
            f"sales_partner_core.crm.takvim_bildirimi.{anahtar[0]}",
            queue="short",
            timeout=300 if anahtar[0] == "hepsini_oku" else 120,
            enqueue_after_commit=True,
            **girdiler,
        )
    return len(isler)


def _haberin_kullanicisi(haber) -> str | None:
    """Haberin sahibi. Sır yanlışsa `None` döner."""
    if not isinstance(haber, dict):
        return None
    kimlik, sir = haber.get("subscriptionId"), haber.get("clientState")
    if not isinstance(kimlik, str) or not isinstance(sir, str) or not kimlik:
        return None
    # Sistem işi: uç oturum istemez. Yalnız haberin kendi kaydı okunur.
    kayit = frappe.db.get_value(TABLO, {KIMLIK: kimlik}, ["user", OZET], as_dict=True)
    return kayit.user if kayit and hmac.compare_digest(str(kayit[OZET] or ""), _ozet(sir)) else None


def etkinligi_oku(kullanici: str, etkinlik: str) -> None:
    """Arka plan işi. Değişen etkinliği okur ve görevine yazar. Silinen randevuyu iptal eder."""
    ayni_anda_yazmaya_izin_ver()
    gorev = frappe.db.get_value(baglanti.GOREV, {"sp_ms_etkinlik": etkinlik}, baglanti.MICROSOFT_GOREV_ALANLARI, as_dict=True)
    if gorev and baglanti.gorevin_kullanicisi(gorev) == kullanici and baglanti.bagli_mi(TUR, kullanici):
        frappe.db.savepoint(NOKTA)
        try:
            baglanti.microsoft_etkinligini_isle(kullanici, gorev)
        except Exception as hata:
            # Bilerek geniş yakalama: iş dış servise bağlıdır. Ayrıntı hata kaydına yazılır.
            baglanti.hatayi_kaydet(NOKTA, "Microsoft Takvim okunamadı", f"CRM Task: {gorev.name}")
            baglanti.graph_iznini_denetle(hata)
            return
        baglanti._durumu_yaz(TUR, kullanici, {baglanti.ESITLEME_ALANI: baglanti.simdi()})
    # Okunan saat, dış servise yeniden gidilmeden önce kesinleşir. Sonraki hata onu geri alamaz.
    frappe.db.commit()
    # Süre azaldıysa istek burada da uzatılır.
    aboneligi_sagla(kullanici)


def hepsini_oku(kullanici: str) -> None:
    """Arka plan işi. Microsoft bazı haberleri iletemediyse bütün görevler yeniden okunur."""
    baglanti.baglantiyi_esitle(TUR, kullanici)
