"""CRM dosya ekleri: aday, fırsat, kişi, kurum ve destek talebi kaydına bağlı dosyalar.

Kural ön yüzün örnek API'sindeki kuraldır. Kaynak: `crmEkler.ts`.
- Dosya en çok 10 MB olur. Yalnız izinli uzantılar kabul edilir.
- İçerik türünü sunucu uzantıdan belirler. Tarayıcının söylediği türe güvenilmez.
- Dosya adı temizlenir: klasör yolu, denetim karakteri ve yasak işaret atılır.
- Dosya eklenince kaydın geçmişine yazılır. Talebin kayıt geçmişi yoktur, talepte geçmişe yazılmaz.
- Kullanıcı kaydı göremiyorsa dosya da bulunamadı sayılır.
- Dosyayı kaydın sorumlusu ya da yönetim ekibi siler. Muhasebe ve operasyon dosya silemez.

Dosyanın baytları Frappe'nin `File` kaydında durur. Dosya gizlidir ve bağlı kayda eklenir.
Böylece dosya Frappe CRM ekranında da kaydın ekleri arasında görünür.
Sözleşmedeki kod, ad, tür ve ekleyen kişi `SP CRM Ek` tablosundadır.

Dosya sistem kimliğiyle okunur ve yazılır. Kapsamı bağlı kayıt kurar: kayıt depodan gelir.
Depo yalnız kullanıcının görebildiği kayıtları taşır. Dosyayı indirme adresi de bu uçtur.
Frappe'nin kendi dosya adresi kullanıcıya verilmez.
"""

import re
import unicodedata
from decimal import ROUND_HALF_UP, Decimal
from urllib.parse import quote

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok, yetki_yok
from sales_partner_core.bicim import _tr_bicim
from sales_partner_core.crm import bildirim, denetim
from sales_partner_core.crm.depo import Depo, gun
from sales_partner_core.crm.kayitlar import hareket_yaz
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
ALANLAR = ["name", "kayit_turu", "ad", "tur", "boyut", "dosya", "ekleyen", "tarih", "creation"]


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
    if not izinler(b)["kayit_silebilir"]:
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
        bagli = d._addan.get((s.belge_turu, s.belge_adi))
        kayit_kodu = bagli["kod"] if bagli else None
    kayit = gorunen_kayit(d, s.kayit_turu, kayit_kodu)
    if not kayit:
        raise kayit_yok()
    return s, kayit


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


def ek_ekle(b: Baglam, kayit_turu, kayit_kodu, dosya_adi: str | None, icerik: bytes | None) -> dict:
    """Kayda dosya ekler. `icerik` yüklenen dosyanın baytlarıdır. Dosya yoksa `None` gelir."""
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
    belge = frappe.get_doc(
        {
            "doctype": TABLO,
            "kayit_turu": kayit["tur"],
            "belge_turu": kayit["_tablo"],
            "belge_adi": kayit["_ad"],
            "ad": ad,
            "tur": tur,
            "boyut": len(icerik),
            "dosya": dosya.name,
            "ekleyen": b.kullanici,
            "tarih": d.bugun,
        }
    )
    belge.insert(ignore_permissions=True)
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
    s = frappe.get_all(TABLO, filters={"name": belge.name}, fields=ALANLAR)[0]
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
    frappe.delete_doc(TABLO, s.name, ignore_permissions=True)
    if frappe.db.exists("File", s.dosya):
        frappe.delete_doc("File", s.dosya, ignore_permissions=True)
    yer = "talebinden" if kayit["tur"] == "talep" else "kaydından"
    denetim.denetim_yaz(b, "dosya", f"“{kayit['ad']}” {yer} “{s.ad}” dosyasını sildi.", kayit)

