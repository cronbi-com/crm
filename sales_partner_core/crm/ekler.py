"""CRM dosya ekleri: aday, fırsat, kişi, kurum ve destek talebi kaydına bağlı dosyalar.

Kural ön yüzün örnek API'sindeki kuraldır. Kaynak: `crmEkler.ts`.
- Dosya en çok 10 MB olur. Yalnız izinli uzantılar kabul edilir.
- İçerik türünü sunucu uzantıdan belirler. Tarayıcının söylediği türe güvenilmez.
- Dosya adı temizlenir: klasör yolu, denetim karakteri ve yasak işaret atılır.
- Dosya eklenince kaydın geçmişine yazılır. Talebin kayıt geçmişi yoktur, talepte geçmişe yazılmaz.
- Kullanıcı kaydı göremiyorsa dosya da bulunamadı sayılır.
- Dosyayı kaydın sorumlusu ya da yönetim ekibi siler. Muhasebe ve müşteri desteği dosya silemez.
- Silinmiş bir kaydın hâlâ ihtiyacı olan dosya diskten kalkmaz: `silme_deposu.py`.

Dosyanın baytları Frappe'nin `File` kaydında durur. Dosya gizlidir ve bağlı kayda eklenir.
Böylece dosya Frappe CRM ekranında da kaydın ekleri arasında görünür.
Sözleşmedeki kod, ad, tür ve ekleyen kişi `SP CRM Ek` tablosundadır.

Dosya sistem kimliğiyle okunur ve yazılır. Kapsamı bağlı kayıt kurar: kayıt depodan gelir.
Depo yalnız kullanıcının görebildiği kayıtları taşır. Dosyayı indirme adresi de bu uçtur.
Frappe'nin kendi dosya adresi kullanıcıya verilmez.

Kartvizit fotoğrafı `kartvizit` alanıyla işaretlenir. Dosyanın adına bakılmaz.
- Bir kayıtta birden çok kişinin kartı olabilir. Her kartın bir ön, bir de arka yüzü olur.
  Aynı kartın iki yüzü aynı `kart_kimligi` değerini taşır.
- Kartın kime ait olduğunu iki alan söyler. `kart_ana` adayın kendi kartıdır, `kart_kisi` öteki kişinin kaydıdır.
  İkisi de boşsa kart daha okunmamıştır ve kişisi bilinmez. Kişinin kartı o kişinin kaydında da durur.
- Aday fırsata dönüşünce kartların hepsi fırsata ve kuruma bağlanır. Her kişiye yalnız kendi kartı bağlanır.
  Dosya kopyalanmaz: satırlar aynı `File` kaydını gösterir.
- Fırsata ya da kişiye eklenen yeni kart, kurumda da görünür. Karta eklenen yüz, kartın olduğu her kayda bağlanır.
- Dolu yüze gelen fotoğraf eskisinin yerine geçer. Silinen fotoğraf hiçbir kayıtta kalmaz.
"""

import io
import re
import unicodedata
import warnings
from decimal import ROUND_HALF_UP, Decimal
from urllib.parse import quote

import frappe
from PIL import Image

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok, yetki_yok
from sales_partner_core.bicim import _tr_bicim
from sales_partner_core.crm import bildirim, denetim, silme_deposu
from sales_partner_core.crm.depo import Depo, gun
from sales_partner_core.crm.kayitlar import hareket_yaz, ust_kaydi_kilitle
from sales_partner_core.crm.sabitler import OKUMA_SINIRI, TABLOLAR
from sales_partner_core.crm.yetki import izinler, yazma_izni

TABLO = "SP CRM Ek"
EN_BUYUK = 10 * 1024 * 1024
AD_EN_UZUN = 100
EK_TURLERI = (*TABLOLAR, "talep")
# İzinli uzantılar ve sunucunun o uzantıya verdiği içerik türü.
TURLER = {
    "pdf": "application/pdf",
    "png": "image/png",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "webp": "image/webp",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "csv": "text/csv",
    "txt": "text/plain",
}
KURAL = "Dosya en çok 10 MB olabilir. PDF, PNG, JPG, WEBP, DOCX, XLSX, CSV ve TXT dosyası ekleyebilirsiniz."
TUR_HATASI = "Bu dosya türü eklenemez. PDF, PNG, JPG, WEBP, DOCX, XLSX, CSV ya da TXT dosyası seçin."
YASAK_ISARETLER = '<>:"|?*'
KART_ALANLARI = ("kartvizit", "kart_kimligi", "kart_yuzu", "kart_ana", "kart_kisi")
KART_YUZLERI = ("on", "arka")
KART_KIMLIGI = re.compile(r"[A-Za-z0-9-]{8,64}")
ALANLAR = ["name", "kayit_turu", "ad", "tur", "boyut", "dosya", "ekleyen", "tarih", "creation", *KART_ALANLARI]
KART_TURLERI = ("JPEG", "PNG", "WEBP")
KART_BILGISI = "Kartın bilgisi hatalı. Sayfayı yenileyin ve yeniden deneyin."
KART_GECERSIZ = "Bu fotoğraf açılamadı. JPG, PNG ya da WEBP fotoğrafı seçin."


def _ondalik(sayi: float) -> str:
    """Sayıyı en çok bir ondalıkla, Türkçe biçimde yazar: 1,5 ve 1.023,9."""
    return _tr_bicim(Decimal(sayi).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP), 0, 1)


def boyut_cumlesi(bayt: int) -> str:
    if bayt < 1024:
        return f"Dosya {bayt} bayt boyutunda."
    if bayt < 1024 * 1024:
        return f"Dosya {_ondalik(bayt / 1024)} KB boyutunda."
    return f"Dosya {_ondalik(bayt / (1024 * 1024))} MB boyutunda."


def temiz_dosya_adi(ham: str) -> tuple[str, str]:
    """Dosya adını temizler. `(ad, uzantı)` döner.

    Klasör yolunu, denetim karakterlerini ve dosya sisteminin yasak işaretlerini atar.
    Uzantı küçük harfe çevrilir. Ad çok uzunsa uzantı korunarak kısaltılır.
    """
    son = re.split(r"[\\/]", ham or "")[-1]
    temiz = "".join(
        harf
        for harf in unicodedata.normalize("NFC", son)
        if unicodedata.category(harf) != "Cc" and harf not in YASAK_ISARETLER
    )
    temiz = re.sub(r"^\.+", "", re.sub(r"\s+", " ", temiz).strip())
    nokta = temiz.rfind(".")
    uzanti = temiz[nokta + 1 :].lower() if nokta > 0 else ""
    govde = (temiz[:nokta] if nokta > 0 else temiz).strip() or "dosya"
    kisa = govde[: AD_EN_UZUN - len(uzanti) - 1].strip()
    return (f"{kisa}.{uzanti}" if uzanti else kisa), uzanti


def pdf_denetle(icerik: bytes) -> None:
    """PDF dosyasını Frappe'nin betik denetiminden geçirir. Okunamayan ve betik taşıyan PDF reddedilir.

    Frappe, PDF'i kaydederken aynı denetimi yapar. Okunamayan dosyada o denetim hata verir ve uç 500 döner.
    Bu yüzden denetim burada önce yapılır ve kullanıcıya yalın bir cümle döner.
    Örnek API bu denetimi yapmaz. Sunucu daha sıkıdır.
    """
    from frappe.utils.pdf import pdf_contains_js

    try:
        betikli = pdf_contains_js(icerik)
    except Exception as hata:
        # PDF okuyucusu bozuk dosyada birçok ayrı hata türü verir. Hepsi aynı anlama gelir: dosya okunamadı.
        raise ApiHatasi(400, "dosya-bozuk", "Bu PDF dosyası okunamadı. Başka bir dosya seçin.") from hata
    if betikli:
        raise ApiHatasi(400, "dosya-guvensiz", "Bu PDF dosyası betik içeriyor. Başka bir dosya seçin.")


def kart_denetle(icerik: bytes) -> None:
    """Kartvizit gerçek bir fotoğraf olmalıdır. Ekran fotoğrafı kendi içinde açar. Uzantıya güvenilmez."""
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(icerik), formats=KART_TURLERI) as resim:
                resim.verify()
    except (Image.DecompressionBombError, OSError, ValueError, SyntaxError) as hata:
        raise ApiHatasi(400, "kart-gecersiz", KART_GECERSIZ) from hata


def gorunen_kayit(d: Depo, tur, kod) -> dict | None:
    """Dosyanın bağlanacağı kaydı bulur. Kullanıcı kaydı göremiyorsa `None` döner.

    Talebin görünürlüğünü destek uçları bilir. Talebin sahibi sorumlusudur, sorumlu boş olabilir.
    """
    if not isinstance(tur, str) or tur not in EK_TURLERI or not isinstance(kod, str):
        return None
    if tur == "talep":
        from sales_partner_core.crm import destek

        if not destek.kurulu():
            return None
        talep = destek.talep_deposu(d).bul(kod)
        if not talep:
            return None
        atananlar = talep["_atananlar"]
        return {
            "tur": tur,
            "kod": kod,
            "ad": talep["konu"],
            "sahip": atananlar[0] if atananlar else None,
            "_tablo": destek.TALEP,
            "_ad": talep["_ad"],
        }
    kayit = d.bul(tur, kod)
    if not kayit:
        return None
    return {"tur": tur, "kod": kod, "ad": kayit["ad"], "sahip": kayit["_sahip"], "_tablo": TABLOLAR[tur], "_ad": kayit["_ad"]}


def silebilir(b: Baglam, sahip: str | None) -> bool:
    """Dosyayı kaydın sorumlusu ya da yönetim ekibi siler. Rolün silme izni de gerekir.

    Kayıt zaten görünen kayıttır. Bu yüzden yönetim ekibi için ek kapsam denetimi gerekmez.
    """
    if not izinler(b)["kendi_kaydini_silebilir"]:
        return False
    return b.personel or b.kullanici == sahip


def kayita_yonelik(kayit: dict) -> str:
    """Cümlede kaydın nasıl anıldığı. Örnek: “Fatura ekranı açılmıyor” talebine."""
    return f"“{kayit['ad']}” {'talebine' if kayit['tur'] == 'talep' else 'kaydına'}"


def ek_satiri(d: Depo, s, sahip: str | None) -> dict:
    return {
        "kod": s.name,
        "ad": s.ad,
        "boyut": int(s.boyut or 0),
        "boyut_cumlesi": boyut_cumlesi(int(s.boyut or 0)),
        "tur": s.tur,
        "ekleyen_adi": d.kisi_rehberi.ad(s.ekleyen),
        "siz": s.ekleyen == d.b.kullanici,
        "tarih": gun(s.tarih),
        "silinebilir": silebilir(d.b, sahip),
        "kart": {"kimlik": s.kart_kimligi, "yuz": s.kart_yuzu} if s.kartvizit else None,
    }


def _ekler(kayit: dict) -> list:
    # Sistem işi: `SP CRM Ek` iç tablodur. Kapsamı bağlı kayıt kurar. Kayıt görme kuralından geçti.
    return frappe.get_all(
        TABLO,
        filters={"belge_turu": kayit["_tablo"], "belge_adi": kayit["_ad"]},
        fields=ALANLAR,
        order_by="tarih desc, creation desc, name desc",
        limit=OKUMA_SINIRI,
    )


def gorunen_ek(d: Depo, kod: str) -> tuple:
    """Dosyayı ve bağlı kaydını bulur. Kullanıcı kaydı göremiyorsa 404 verir."""
    # Sistem işi: önce dosyanın bağlı kaydı bulunur. Kaydı kullanıcı göremiyorsa dosya da bulunamadı sayılır.
    satirlar = frappe.get_all(TABLO, filters={"name": kod}, fields=[*ALANLAR, "belge_turu", "belge_adi"], limit=1)
    if not satirlar:
        raise kayit_yok()
    s = satirlar[0]
    if s.kayit_turu == "talep":
        kayit_kodu = frappe.db.get_value(s.belge_turu, s.belge_adi, "sp_kod")
    else:
        bagli = d.adindan(s.belge_turu, s.belge_adi)
        kayit_kodu = bagli["kod"] if bagli else None
    kayit = gorunen_kayit(d, s.kayit_turu, kayit_kodu)
    if not kayit:
        raise kayit_yok()
    return s, kayit


# --- Kartvizitler -----------------------------------------------------------------------

BAG = ("kayit_turu", "belge_turu", "belge_adi")


def _satir_ac(**degerler) -> str:
    belge = frappe.get_doc({"doctype": TABLO, **degerler})
    # Sistem işi: satırın kaydı depodan gelir. Rolü çağıran uç denetledi.
    belge.insert(ignore_permissions=True)
    return belge.name


def _bagla(s, hedefler, kisi: str | None = None) -> None:
    """Fotoğrafı öteki kayıtlara da yazar. Fotoğraf zaten bağlıysa ikinci satır açılmaz.

    `kart_ana` yalnız adayda anlamlıdır. Öteki kayıtlarda kartın kişisi hep `Contact` kaydıdır.
    """
    for tur, tablo, ad in hedefler:
        if ad and not frappe.db.exists(TABLO, {"dosya": s.dosya, "belge_turu": tablo, "belge_adi": ad}):
            ortak = {alan: s.get(alan) for alan in ("ad", "tur", "boyut", "dosya", "ekleyen", "tarih", *KART_ALANLARI)}
            if tablo != TABLOLAR["aday"]:
                ortak.update(kart_ana=0, kart_kisi=kisi or s.kart_kisi)
            _satir_ac(kayit_turu=tur, belge_turu=tablo, belge_adi=ad, **ortak)


def _kart_satirlari(**kosul) -> list:
    # Sistem işi: `SP CRM Ek` iç tablodur. Kayıt, çağıran uçta görme kuralından geçti.
    return frappe.get_all(
        TABLO, filters={"kartvizit": 1, **kosul}, fields=[*ALANLAR, *BAG[1:]], order_by="creation asc, name asc", limit=OKUMA_SINIRI
    )


def _kisi_hedefi(kisi: str | None) -> list[tuple]:
    return [("kisi", TABLOLAR["kisi"], kisi)] if kisi else []


def kartlari_bagla(aday: dict, firsat: str, kisi: str | None, kurum: str | None) -> None:
    """Dönüşen adayın kartlarını yeni kayıtlara bağlar. `kisi` ana kişinin yeni `Contact` kaydıdır."""
    for s in _kart_satirlari(belge_turu=TABLOLAR["aday"], belge_adi=aday["_ad"]):
        sahip = (kisi if s.kart_ana else s.kart_kisi) or None
        hedefler = [("firsat", TABLOLAR["firsat"], firsat), ("kurum", TABLOLAR["kurum"], kurum), *_kisi_hedefi(sahip)]
        _bagla(s, hedefler, sahip)


def _sahibi_yaz(satirlar: list, ana: bool, kisi: str) -> None:
    """Kartın bütün satırlarına kişiyi yazar. Kart eski kişinin kaydından kalkar, yeni kişinin kaydına eklenir."""
    for s in satirlar:
        if s.belge_turu == TABLOLAR["kisi"] and s.belge_adi != kisi:
            frappe.delete_doc(TABLO, s.name, ignore_permissions=True)
            continue
        adayda = ana and s.belge_turu == TABLOLAR["aday"]
        frappe.db.set_value(TABLO, s.name, {"kart_ana": int(adayda), "kart_kisi": None if adayda else kisi or None})
    for s in {s.dosya: s for s in satirlar}.values():
        _bagla(s, _kisi_hedefi(kisi), kisi)


def _kaydin_karti(tablo: str, ad: str, kimlik: str) -> list:
    """Kart bu kayıttaysa kartın bütün satırları. Başka kaydın kartında boş liste döner."""
    satirlar = _kart_satirlari(kart_kimligi=kimlik)
    return satirlar if any((s.belge_turu, s.belge_adi) == (tablo, ad) for s in satirlar) else []


def kartin_kisisini_yaz(tur: str, kayit: dict, kimlik: str, kisi: str) -> None:
    """Kartı kişiye verir. `kisi` boşsa kart adayın ana kişisinindir. Fotoğraf gelmediyse bir şey yapmaz."""
    _sahibi_yaz(_kaydin_karti(TABLOLAR[tur], kayit["_ad"], kimlik), not kisi, kisi)


def kartin_kisisi(aday: dict, kimlik: str) -> str | None:
    """Karttaki kişinin `Contact` adı. Ana kişide boş metin, kişisi bilinmeyen kartta `None` döner."""
    satir = next((s for s in _kaydin_karti(TABLOLAR["aday"], aday["_ad"], kimlik) if s.belge_turu == TABLOLAR["aday"]), None)
    if not satir:
        return None
    return "" if satir.kart_ana else satir.kart_kisi or None


def ana_karti_degistir(aday: dict, eski: str, yeni: str) -> None:
    """Ana kişi değişince kartlar da kişileriyle gider. `eski` eski ana kişinin `Contact` kaydıdır."""
    satirlar = _kart_satirlari(belge_turu=TABLOLAR["aday"], belge_adi=aday["_ad"])
    anaya = {s.kart_kimligi for s in satirlar if s.kart_kisi == yeni}
    eskiye = {s.kart_kimligi for s in satirlar if s.kart_ana}
    for kimlik in anaya:
        # Yeni ana kişinin kişi kaydı durur. Kartı o kayıtta da kalır.
        for s in _kart_satirlari(kart_kimligi=kimlik, belge_turu=TABLOLAR["aday"]):
            frappe.db.set_value(TABLO, s.name, {"kart_ana": 1, "kart_kisi": None})
    for kimlik in eskiye:
        _sahibi_yaz(_kart_satirlari(kart_kimligi=kimlik), False, eski)


def _kart_sahibi(d: Depo, kayit: dict, secim: str) -> tuple[bool, str]:
    """Ekranın gönderdiği kişi: `ana`, kişi kodu ya da boş. `(ana mı, Contact adı)` döner."""
    from sales_partner_core.crm import kayit_kisileri

    if kayit["tur"] == "kisi":
        return False, kayit["_ad"]
    if not secim:
        return False, ""
    if secim == "ana" and kayit["tur"] == "aday":
        return True, ""
    baglilar = kayit_kisileri.bagli_adlar(kayit["tur"], kayit["_ad"])
    if secim == "ana" and kayit["tur"] == "firsat" and baglilar:
        return False, baglilar[0]
    kisi = next((k["_ad"] for k in d.kisiler if k["kod"] == secim and k["_ad"] in baglilar), None)
    if not kisi:
        raise ApiHatasi(400, "kart-bilgisi", KART_BILGISI)
    return False, kisi


def _kart_hazirla(d: Depo, kayit: dict, kart: dict, icerik: bytes) -> tuple[dict, list[tuple], list]:
    """Gelen kartı denetler. `(satırın kart alanları, öteki kayıtlar, yeri değişen satırlar)` döner."""
    if kayit["tur"] == "talep":
        raise ApiHatasi(400, "kart-kaydi", "Destek talebine kartvizit eklenmez. Fotoğrafı dosya olarak ekleyin.")
    yuz = kart.get("yuz") or "on"
    kimlik = kart.get("kimlik") or frappe.generate_hash(length=20)
    if yuz not in KART_YUZLERI or not KART_KIMLIGI.fullmatch(kimlik):
        raise ApiHatasi(400, "kart-bilgisi", KART_BILGISI)
    kart_denetle(icerik)
    ana, kisi = _kart_sahibi(d, kayit, kart.get("kisi") or "")
    kendi = (kayit["tur"], kayit["_tablo"], kayit["_ad"])
    satirlar = _kart_satirlari(kart_kimligi=kimlik)
    if any((s.belge_turu, s.belge_adi) == kendi[1:] for s in satirlar):
        eski = [s for s in satirlar if s.kart_yuzu == yuz]
        if eski and not silebilir(d.b, kayit["sahip"]):
            raise ApiHatasi(403, "kart-degistirilemez", "Bu fotoğrafı yalnız kaydın sorumlusu değiştirebilir.")
        if not (ana or kisi):
            ana = any(s.kart_ana for s in satirlar)
            kisi = next((s.kart_kisi for s in satirlar if s.kart_kisi), "")
        # Kullanıcının görmediği kayda yeni fotoğraf yazılmaz.
        hedefler = sorted({tuple(s[a] for a in BAG) for s in satirlar if _gorulen(d, s)} - {kendi})
    elif satirlar:
        # Kimliği cihaz verir. Başka bir kaydın kartı bu yolla değişmez.
        raise ApiHatasi(409, "kart-baska-kayitta", "Bu kart başka bir kayda ait. Yeni bir kart ekleyin.")
    else:
        eski = []
        kurum = None
        if kayit["tur"] in ("firsat", "kisi"):
            kurum_kodu = d.bul(kayit["tur"], kayit["kod"])["kurum_kodu"]
            kurum = d.bul("kurum", kurum_kodu) if kurum_kodu else None
        hedefler = [("kurum", TABLOLAR["kurum"], kurum["_ad"])] if kurum else []
    if kayit["tur"] != "kisi":
        hedefler = [*hedefler, *(h for h in _kisi_hedefi(kisi) if h not in hedefler)]
    adayda = ana and kayit["tur"] == "aday"
    alanlar = {"kart_kimligi": kimlik, "kart_yuzu": yuz, "kart_ana": int(adayda), "kart_kisi": None if adayda else kisi or None}
    return {"kartvizit": 1, **alanlar}, hedefler, eski


def _gorulen(d: Depo, s) -> dict | None:
    """Satırın bağlı olduğu kayıt. Kullanıcı kaydı göremiyorsa `None` döner."""
    if s.kayit_turu not in TABLOLAR:
        return None
    return next((k for k in d.liste(s.kayit_turu) if k["_ad"] == s.belge_adi), None)


def _dosyayi_sil(d: Depo, dosya: str, kayit: dict) -> None:
    """Dosyayı kayıttan siler. Kartvizit birden çok kayda bağlı olabilir.

    Kullanıcının yetkili olduğu öteki kayıtlardan da silinir. Yetkisi olmayan kayıtta fotoğraf kalır.
    `File` kaydı son satırla birlikte silinir.
    """
    kalan = None
    for s in frappe.get_all(TABLO, filters={"dosya": dosya}, fields=["name", *BAG], order_by="creation asc, name asc", limit=0):
        if (s.belge_turu, s.belge_adi) != (kayit["_tablo"], kayit["_ad"]):
            oteki = _gorulen(d, s)
            if not oteki or not silebilir(d.b, oteki["_sahip"]):
                kalan = kalan or s
                continue
        # Sistem işi: silme yetkisini çağıran uç ve yukarıdaki satır denetledi.
        frappe.delete_doc(TABLO, s.name, ignore_permissions=True)
    if kalan:
        # Frappe, bağlı kayıt silinince dosyayı da siler. Bu yüzden dosya kalan kayda bağlanır.
        frappe.db.set_value("File", dosya, {"attached_to_doctype": kalan.belge_turu, "attached_to_name": kalan.belge_adi})
    elif silinen := silme_deposu.silinen_kaydin_dosyasi(dosya):
        # Silinmiş bir kayıt geri alınınca bu dosyayı yine gösterecek.
        silme_deposu.dosyayi_cope_bagla(dosya, silinen)
    elif frappe.db.exists("File", dosya):
        frappe.delete_doc("File", dosya, ignore_permissions=True)


# --- Uçlar -----------------------------------------------------------------------------


def ek_listesi(b: Baglam, kayit_turu: str | None, kayit_kodu: str | None) -> dict:
    d = Depo(b)
    kayit = gorunen_kayit(d, kayit_turu, kayit_kodu)
    if not kayit:
        raise kayit_yok()
    return {
        "ekler": [ek_satiri(d, s, kayit["sahip"]) for s in _ekler(kayit)],
        "kural_cumlesi": KURAL,
        "izinli_uzantilar": [f".{uzanti}" for uzanti in TURLER],
    }


def ek_ekle(b: Baglam, kayit_turu, kayit_kodu, dosya_adi: str | None, icerik: bytes | None, kart: dict | None = None) -> dict:
    """Kayda dosya ekler. `icerik` yüklenen dosyanın baytlarıdır. Dosya yoksa `None` gelir.

    `kart` verilirse dosya kartvizit fotoğrafıdır. Anahtarları `kimlik`, `yuz` ve `kisi` alanlarıdır.
    """
    yazma_izni(b, "ek")
    d = Depo(b)
    kayit = gorunen_kayit(d, kayit_turu, kayit_kodu)
    if not kayit:
        raise kayit_yok()
    if icerik is None:
        raise ApiHatasi(400, "dosya-yok", "Bir dosya seçin.")
    if len(icerik) == 0:
        raise ApiHatasi(400, "dosya-bos", "Dosya boş. Başka bir dosya seçin.")
    if len(icerik) > EN_BUYUK:
        raise ApiHatasi(400, "dosya-buyuk", "Dosya en çok 10 MB olabilir.")
    ad, uzanti = temiz_dosya_adi(dosya_adi or "")
    tur = TURLER.get(uzanti)
    if not tur:
        raise ApiHatasi(400, "dosya-turu", TUR_HATASI)
    if uzanti == "pdf":
        pdf_denetle(icerik)
    kart_alanlari, hedefler, eskiler = _kart_hazirla(d, kayit, kart, icerik) if kart is not None else ({}, [], [])
    ust_kaydi_kilitle(kayit["_tablo"], kayit["_ad"])
    dosya = frappe.get_doc(
        {
            "doctype": "File",
            "file_name": ad,
            "content": icerik,
            "is_private": 1,
            "attached_to_doctype": kayit["_tablo"],
            "attached_to_name": kayit["_ad"],
        }
    )
    # Sistem işi: hedef kayıt depodan gelir, kullanıcı o kaydı görür. Rolü `yazma_izni` denetledi.
    dosya.insert(ignore_permissions=True)
    satir = _satir_ac(
        kayit_turu=kayit["tur"],
        belge_turu=kayit["_tablo"],
        belge_adi=kayit["_ad"],
        ad=ad,
        tur=tur,
        boyut=len(icerik),
        dosya=dosya.name,
        ekleyen=b.kullanici,
        tarih=d.bugun,
        **kart_alanlari,
    )
    s = frappe.get_all(TABLO, filters={"name": satir}, fields=ALANLAR)[0]
    _bagla(s, hedefler)
    for dosya_adi in {e.dosya for e in eskiler}:
        _dosyayi_sil(d, dosya_adi, kayit)
    # Talebin kayıt geçmişi yoktur. Talebin kendi yazışma akışı vardır.
    if kayit["tur"] != "talep" and kayit["sahip"]:
        hareket_yaz(d, kayit["tur"], kayit, {"tur": "dosya", "ozet": ad})
    denetim.denetim_yaz(b, "dosya", f"{kayita_yonelik(kayit)} “{ad}” dosyasını ekledi.", kayit)
    cumle = (
        f"{b.ad} {kayita_yonelik(kayit)} “{ad}” dosyasını ekledi."
        if kayit["tur"] == "talep"
        else f"{b.ad} “{kayit['ad']}” kaydınıza “{ad}” dosyasını ekledi."
    )
    bildirim.bildirim_ekle(b, kayit["sahip"], "dosya", cumle, kayit["tur"], kayit["kod"])
    return ek_satiri(d, s, kayit["sahip"])


def ek_indir(b: Baglam, kod: str) -> tuple[str, bytes]:
    """Dosyanın adını ve baytlarını döner."""
    s, _ = gorunen_ek(Depo(b), kod)
    # Sistem işi: dosya gizlidir. Kullanıcı bağlı kaydı görür, dosyayı bu uçtan indirir.
    icerik = frappe.get_doc("File", s.dosya).get_content()
    return s.ad, icerik if isinstance(icerik, bytes) else icerik.encode("utf-8")


def indirme_basligi(ad: str) -> str:
    """`Content-Disposition` başlığı. Tarayıcı dosyayı açmaz, indirir."""
    return "attachment; filename*=UTF-8''" + quote(ad, safe="-_.!~*'()")


def ek_sil(b: Baglam, kod: str) -> None:
    yazma_izni(b, "ek-sil")
    d = Depo(b)
    s, kayit = gorunen_ek(d, kod)
    if not silebilir(b, kayit["sahip"]):
        raise yetki_yok()
    # Sistem işi: silme iznini yukarıdaki rol ve sorumlu denetimi verdi.
    _dosyayi_sil(d, s.dosya, kayit)
    yer = "talebinden" if kayit["tur"] == "talep" else "kaydından"
    denetim.denetim_yaz(b, "dosya", f"“{kayit['ad']}” {yer} “{s.ad}” dosyasını sildi.", kayit)

