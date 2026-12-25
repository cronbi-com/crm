"""Telefon takvimi: kullanıcının görevlerini kendi takvim uygulamasına veren gizli adres.

iPhone Takvimi, Google Takvim ve Outlook internetteki bir takvim adresini okuyabilir. Bu dosya o adresi verir.
- Her kullanıcı kendi adresini kendisi açar, yeniler ve kapatır. Yöneticinin kurulum yapması gerekmez.
- Adres yalnız adresin sahibinin açık görevlerini verir. Görevin sahibi, bağlı kaydın satış temsilcisidir.
- Bilgi tek yönde gider: görev telefona gelir. Telefonda yapılan değişiklik CRM'e dönmez.
- Zamanlanmış iş yoktur. Takvim uygulaması adresi kendi aralığıyla yeniden okur.

Güvenlik:
- Takvim uygulaması oturum açamaz. Bu yüzden okuma ucu oturumsuzdur ve adresteki belirteçle korunur.
- Belirteç 32 rastgele bayttır. Uç belirteci SHA-256 özetiyle arar. Belirtecin kendisi şifreli alanda durur.
- Görevler her okumada sahibin o günkü yetkisiyle okunur. Hesabı kapatılan kişinin adresi 404 verir.
- Yenilenen ve kapatılan adres hemen 404 verir. İstek sayısı sınırlıdır.
"""

import datetime
import hashlib
import hmac
import ipaddress
import re
import secrets
from contextlib import contextmanager
from urllib.parse import quote, urlsplit
from zoneinfo import ZoneInfo

import frappe
from frappe.rate_limiter import rate_limit
from frappe.utils.password import get_decrypted_password

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok
from sales_partner_core.bicim import gun_metni
from sales_partner_core.crm import denetim
from sales_partner_core.crm.depo import Depo, bugun
from sales_partner_core.crm.sabitler import SAATLI_GOREV_DAKIKASI
from sales_partner_core.crm.teklif_baglantisi import on_yuz_adresi
from sales_partner_core.crm.yetki import crm_baglami

TABLO = "SP CRM Takvim Aboneligi"
GOREV = "CRM Task"
BELIRTEC_BAYTI = 32
BELIRTEC_DESENI = re.compile(r"^[A-Za-z0-9_-]{22,128}$")
# Google ve Outlook bütün kullanıcıların takvimini az sayıda adresten okur. Bu yüzden sınır teklif ucundan yüksektir.
ACIK_UC_SINIRI = 120
ACIK_UC_SURESI = 60
SAYAC_ADI = "sales_partner_core.takvim_aboneligi"
# Frappe'nin kendi yöntem adresi. Bu yol sunucuda ek yönlendirme kuralı istemez.
UC_YOLU = "/api/method/sales_partner_core.rest.yonlendir?yol=takvim-aboneligi/{belirtec}.ics"
TAKVIM_ADI = "CRM görevleri"
SATIR_BAYTI = 75
# Okuyan uygulamanın kimlik satırında geçen parça -> ekranda yazan ad. Sıra önemlidir.
OKUYANLAR = (
    ("google", "Google Takvim"),
    ("ios/", "iPhone Takvimi"),
    ("iphone", "iPhone Takvimi"),
    ("macos", "Mac Takvimi"),
    ("mac os", "Mac Takvimi"),
    ("outlook", "Outlook"),
    ("microsoft", "Outlook"),
)


def gecersiz() -> ApiHatasi:
    return ApiHatasi(404, "takvim-gecersiz", "Bu takvim adresi çalışmıyor. CRM'de Hesap bağlantıları ekranından yeni adres alın.")


def ozet(belirtec: str) -> str:
    return hashlib.sha256(belirtec.encode("utf-8")).hexdigest()


# --- Kullanıcının adresi ------------------------------------------------------------------


def takvim_adresi(belirtec: str) -> str:
    return str(frappe.utils.get_url()).rstrip("/") + UC_YOLU.format(belirtec=belirtec)


def internetten_ulasilir(adres: str) -> bool:
    """Telefon bu adrese ulaşabilir mi? Bilgisayarın kendi adresi ve iç ağ adresi dışarıdan açılmaz."""
    parca = urlsplit(adres)
    ev_sahibi = (parca.hostname or "").lower()
    if parca.scheme != "https" or "." not in ev_sahibi or ev_sahibi.endswith((".localhost", ".test", ".local", ".internal")):
        return False
    try:
        return ipaddress.ip_address(ev_sahibi).is_global
    except ValueError:
        return True


def _kayit(kullanici: str):
    # İç tablo. Süzgeç yalnız oturumdaki kullanıcının kendi satırını okur.
    return frappe.db.get_value(TABLO, {"kullanici": kullanici}, ["name", "son_okuma", "son_okuyan"], as_dict=True)


def okuma_cumlesi(zaman, okuyan: str | None) -> str | None:
    if not zaman:
        return None
    an = frappe.utils.get_datetime(zaman)
    return f"{okuyan or 'Takvim uygulaması'} görevlerinizi en son {gun_metni(an.date().isoformat())} günü saat {an:%H.%M} okudu."


def durum(b: Baglam) -> dict:
    """Oturumdaki kullanıcının telefon takvimi. Başka kullanıcının adresi hiçbir uçtan dönmez."""
    kayit = _kayit(b.kullanici)
    belirtec = get_decrypted_password(TABLO, kayit.name, "belirtec", raise_exception=False) if kayit else None
    if not belirtec:
        return {
            "acik": False,
            "adres": None,
            "telefon_adresi": None,
            "google_adresi": None,
            "outlook_adresi": None,
            "internetten_ulasilir": internetten_ulasilir(takvim_adresi("")),
            "cumle": "Telefon takviminiz henüz açık değil.",
            "son_okuma_cumlesi": None,
        }
    adres = takvim_adresi(belirtec)
    telefon = "webcal://" + adres.split("://", 1)[1]
    son_okuma = okuma_cumlesi(kayit.son_okuma, kayit.son_okuyan)
    return {
        "acik": True,
        "adres": adres,
        "telefon_adresi": telefon,
        "google_adresi": "https://calendar.google.com/calendar/r?cid=" + quote(telefon, safe=""),
        "outlook_adresi": f"https://outlook.live.com/calendar/0/addfromweb?url={quote(adres, safe='')}&name={quote(TAKVIM_ADI)}",
        "internetten_ulasilir": internetten_ulasilir(adres),
        "cumle": "Telefon takviminiz açık." if son_okuma else "Takvim adresiniz hazır. Henüz hiçbir takvim bu adresi okumadı.",
        "son_okuma_cumlesi": son_okuma,
    }


def _yaz(b: Baglam, kayit) -> None:
    belirtec = secrets.token_urlsafe(BELIRTEC_BAYTI)
    belge = frappe.get_doc(TABLO, kayit.name) if kayit else frappe.new_doc(TABLO)
    belge.update(
        {
            "kullanici": b.kullanici,
            "belirtec_ozeti": ozet(belirtec),
            "belirtec": belirtec,
            "olusturma_tarihi": bugun(),
            "son_okuma": None,
            "son_okuyan": None,
        }
    )
    # İç tablo. Kullanıcı yalnız kendi satırını yazar: kullanıcı adı istekten değil oturumdan gelir.
    belge.save(ignore_permissions=True)


def ac(b: Baglam) -> dict:
    """Telefon takvimini açar. Takvim zaten açıksa aynı adresi döner."""
    if not _kayit(b.kullanici):
        try:
            _yaz(b, None)
        except frappe.UniqueValidationError:
            # Aynı anda gelen iki istekten biri satırı yazdı. Yazılan satır döner.
            # Veritabanı bu isteğe eski görüntüyü gösterir. Geri alma yeni görüntüyü açar.
            frappe.db.rollback()
            frappe.clear_messages()
        else:
            denetim.denetim_yaz(b, "ayar", "Telefon takvimini açtı.")
    return durum(b)


def yenile(b: Baglam) -> dict:
    """Yeni adres verir. Eski adres hemen çalışmaz olur."""
    kayit = _kayit(b.kullanici)
    if not kayit:
        raise kayit_yok()
    _yaz(b, kayit)
    denetim.denetim_yaz(b, "ayar", "Telefon takviminin adresini yeniledi.")
    return durum(b)


def kapat(b: Baglam) -> dict:
    """Telefon takvimini kapatır. Takvim zaten kapalıysa yanıt aynıdır."""
    kayit = _kayit(b.kullanici)
    if kayit:
        frappe.delete_doc(TABLO, kayit.name, ignore_permissions=True, force=True)
        denetim.denetim_yaz(b, "ayar", "Telefon takvimini kapattı.")
    return durum(b)


# --- Takvim dosyası -----------------------------------------------------------------------


def _kacir(metin: str) -> str:
    """Metni takvim dosyasına güvenle yazar. Satır sonu yeni bir alan açamaz (RFC 5545, 3.3.11)."""
    metin = re.sub(r"[\x00-\x09\x0b\x0c\x0e-\x1f\x7f]", " ", metin.replace("\r\n", "\n").replace("\r", "\n"))
    return metin.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


def _katla(satir: str) -> str:
    """Uzun satırı 75 baytta böler. Türkçe harf ortadan bölünmez (RFC 5545, 3.1)."""
    parcalar, parca, boy = [], "", 0
    for harf in satir:
        bayt = len(harf.encode("utf-8"))
        if boy + bayt > SATIR_BAYTI:
            parcalar.append(parca)
            # Devam satırı bir boşlukla başlar. Boşluk da sayılır.
            parca, boy = " ", 1
        parca, boy = parca + harf, boy + bayt
    return "\r\n".join([*parcalar, parca])


def _utc(an: datetime.datetime, dilim: ZoneInfo) -> str:
    return an.replace(tzinfo=dilim).astimezone(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")


def _zaman_satirlari(gorev: dict, an: datetime.datetime | None, dilim: ZoneInfo) -> list[str]:
    """Saati olan görev o saatte durur. Saati olmayan görev bütün gün görünür."""
    if an and (an.hour, an.minute) != (0, 0):
        bitis = an + datetime.timedelta(minutes=SAATLI_GOREV_DAKIKASI)
        return [f"DTSTART:{_utc(an, dilim)}", f"DTEND:{_utc(bitis, dilim)}"]
    gunu = datetime.date.fromisoformat(gorev["bitis_tarihi"])
    ertesi = gunu + datetime.timedelta(days=1)
    return [f"DTSTART;VALUE=DATE:{gunu:%Y%m%d}", f"DTEND;VALUE=DATE:{ertesi:%Y%m%d}", "TRANSP:TRANSPARENT"]


def takvim_dosyasi(b: Baglam) -> str:
    """Kullanıcının kendi açık görevlerinin takvim dosyası. Görev bitince ya da silinince takvimden çıkar."""
    d = Depo(b)
    gorevler = []
    acik = [g for g in d.gorevler if g["durum"] == "acik"]
    kayitlari = {(tur, k["kod"]): k for tur in {g["kayit_turu"] for g in acik} for k in d.liste(tur) if k["_sahip"] == b.kullanici}
    for g in acik:
        kayit = kayitlari.get((g["kayit_turu"], g["kayit_kodu"]))
        if kayit:
            gorevler.append((g, kayit))
    gorevler.sort(key=lambda s: (s[0]["bitis_tarihi"], s[0]["kod"]))
    # Görevlerin görme kuralı yukarıda uygulandı. Burada yalnız o görevlerin saati okunur.
    adlar = [g["_ad"] for g, _ in gorevler]
    saatler = dict(frappe.get_all(GOREV, filters={"name": ("in", adlar)}, fields=["name", "due_date"], as_list=True, limit=0)) if adlar else {}
    dilim = ZoneInfo(frappe.utils.get_system_timezone())
    adres = f"{on_yuz_adresi(b.proje)}/crm/gorevler"
    satirlar = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Sales Partner Core//CRM Gorevleri//TR",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        f"X-WR-CALNAME:{_kacir(TAKVIM_ADI)}",
        f"X-WR-TIMEZONE:{dilim.key}",
        "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
        "X-PUBLISHED-TTL:PT1H",
    ]
    for g, kayit in gorevler:
        an = saatler.get(g["_ad"])
        satirlar += [
            "BEGIN:VEVENT",
            f"UID:{g['_ad']}@{frappe.local.site}",
            f"DTSTAMP:{_utc(frappe.utils.get_datetime(g['surum']), dilim)}",
            *_zaman_satirlari(g, frappe.utils.get_datetime(an) if an else None, dilim),
            f"SUMMARY:{_kacir(g['baslik'] or 'Görev')}",
            f"DESCRIPTION:{_kacir('Kayıt: ' + kayit['ad'])}",
            f"URL:{adres}",
            "END:VEVENT",
        ]
    satirlar.append("END:VCALENDAR")
    return "".join(_katla(s) + "\r\n" for s in satirlar)


# --- Oturumsuz okuma ----------------------------------------------------------------------


@contextmanager
def _sahibi_olarak(kullanici: str):
    """İçindeki işi adresin sahibinin yetkisiyle yapar, sonra ilk kullanıcıya döner."""
    oturum = frappe.local.session
    onceki, kimlik, veri, form = oturum.user, oturum.sid, oturum.data, frappe.local.form_dict
    frappe.set_user(kullanici)
    try:
        yield
    finally:
        frappe.set_user(onceki)
        # `set_user` isteğin girdilerini, oturumun kimliğini ve oturum verisini siler. Hepsi geri konur.
        # Oturumlu kişi adresi tarayıcıda açabilir. Verisi geri konmazsa CSRF belirteci kaybolur.
        frappe.local.form_dict = form
        frappe.local.session.sid, frappe.local.session.data = kimlik, veri


def okuyan_adi(kimlik: str | None) -> str | None:
    """Adresi okuyan takvim uygulamasının adı. Adres tarayıcıda açıldıysa `None` döner."""
    aranan = (kimlik or "").lower()
    if aranan.startswith("mozilla/"):
        return None
    return next((ad for parca, ad in OKUYANLAR if parca in aranan), "Takvim uygulaması")


@rate_limit(limit=ACIK_UC_SINIRI, seconds=ACIK_UC_SURESI)
def _sinirli_oku(belirtec: str) -> str:
    if not isinstance(belirtec, str) or not BELIRTEC_DESENI.match(belirtec):
        raise gecersiz()
    aranan = ozet(belirtec)
    # Açık uç: oturum yoktur. Tek satır, belirtecin özetiyle okunur.
    s = frappe.db.get_value(TABLO, {"belirtec_ozeti": aranan}, ["name", "belirtec_ozeti", "kullanici"], as_dict=True)
    bulundu = bool(s) and hmac.compare_digest(str(s.belirtec_ozeti), aranan)
    if not bulundu or not frappe.db.get_value("User", s.kullanici, "enabled"):
        raise gecersiz()
    with _sahibi_olarak(s.kullanici):
        try:
            dosya = takvim_dosyasi(crm_baglami())
        except (ApiHatasi, frappe.PermissionError) as hata:
            # Projeden ya da CRM'den çıkarılan kişinin adresi de çalışmaz. Neden dışarıya söylenmez.
            frappe.clear_messages()
            raise gecersiz() from hata
    okuyan = okuyan_adi(frappe.get_request_header("User-Agent"))
    if okuyan:
        frappe.db.set_value(TABLO, s.name, {"son_okuma": frappe.utils.now_datetime(), "son_okuyan": okuyan}, update_modified=False)
        # Frappe `GET` isteğinin yazdığını geri alır. Bu bayrak okuma zamanının kalmasını sağlar.
        frappe.local.flags.commit = True
    return dosya


def acik_takvim(belirtec: str) -> str:
    """Takvim dosyasını verir. Oturum istemez. Bilinmeyen, yenilenen ve kapatılan adres aynı 404 yanıtını alır."""
    # Sayacın adı sabittir. İstemci sorguya başka bir `cmd` yazarak yeni sayaç açamaz.
    onceki = frappe.local.form_dict.get("cmd")
    frappe.local.form_dict["cmd"] = SAYAC_ADI
    try:
        return _sinirli_oku(belirtec)
    except frappe.RateLimitExceededError as hata:
        frappe.clear_messages()
        raise ApiHatasi(429, "cok-istek", "Çok fazla istek geldi. Biraz sonra yeniden deneyin.") from hata
    finally:
        frappe.local.form_dict["cmd"] = onceki
