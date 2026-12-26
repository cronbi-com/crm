"""Aynı isteğin ikinci kayıt açmasını önler.

Sahada internet kesilir. Telefon isteği gönderir ama yanıtı alamaz. Sonra aynı isteği yeniden gönderir.
İki istek aynı `Idempotency-Key` başlığını taşır. İkinci istek yeni kayıt açmaz, ilk kaydı döner.

- Anahtar kişiye, projeye ve işleme özeldir.
- Anahtar, açılan kayıtla aynı veritabanı işleminde yazılır. İstek hata verirse anahtar da geri alınır.
- Aynı anda gelen iki istekten birini veritabanı bekletir. Bekleyen istek ilkinin kaydını döner.
- Başlığı olmayan istek eskisi gibi çalışır.
- Tablo iç tablodur, kullanıcıların tabloda izni yoktur. Müşterinin bilgisi tabloya yazılmaz.
"""

import re

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.crm.kurulum import tablo_var
from sales_partner_core.sales_partner_core.doctype.sp_crm_istek_anahtari.sp_crm_istek_anahtari import kayit_adi

TABLO = "SP CRM Istek Anahtari"
BASLIK = "Idempotency-Key"
BICIM = re.compile(r"[A-Za-z0-9-]{8,80}")
# Telefon bekleyen kaydı bu kadar gün sonra bile aynı anahtarla gönderebilir. Daha eski satır silinir.
SAKLAMA_GUNU = 30


def oku(ham) -> str | None:
    """Başlığın değeri. Boş başlık yok sayılır."""
    if not ham:
        return None
    if not BICIM.fullmatch(ham):
        raise ApiHatasi(400, "anahtar-gecersiz", "İstek anahtarı geçersiz. Sayfayı yenileyin.")
    return ham


def onceki(b: Baglam, islem: str, anahtar: str | None) -> str | None:
    """Aynı istek daha önce tamamlandıysa açılan kaydın kodu."""
    if not anahtar or not tablo_var(TABLO):
        return None
    return frappe.db.get_value(TABLO, kayit_adi(b.proje or "", b.kullanici, islem, anahtar), "sonuc_kodu")


def bir_kez(b: Baglam, islem: str, anahtar: str | None, yap, oku_):
    """`yap` işini bir kez çalıştırır. `yap` `(kod, sonuç)`, `oku_(kod)` aynı sonucu kayıttan döner."""
    if not anahtar or not tablo_var(TABLO):
        return yap()[1]
    kod = onceki(b, islem, anahtar)
    if kod:
        return oku_(kod)
    ad = kayit_adi(b.proje or "", b.kullanici, islem, anahtar)
    try:
        _satir_ac(b, islem, ad)
    except frappe.DuplicateEntryError:
        # Aynı istek az önce tamamlandı. Geri alma yeni görüntüyü açar, ilk kayıt o zaman görünür.
        frappe.clear_messages()
        frappe.db.rollback()
        kod = onceki(b, islem, anahtar)
        if kod:
            return oku_(kod)
        raise ApiHatasi(409, "istek-suruyor", "Bu kayıt sürüyor. Biraz sonra yeniden deneyin.") from None
    kod, sonuc = yap()
    # Satır yukarıda açıldı. Hedef kullanıcının kendi satırıdır.
    frappe.db.set_value(TABLO, ad, "sonuc_kodu", kod, update_modified=False)
    return sonuc


def _satir_ac(b: Baglam, islem: str, ad: str) -> None:
    eski = frappe.utils.add_days(frappe.utils.now_datetime(), -SAKLAMA_GUNU)
    frappe.db.delete(TABLO, {"kullanici": b.kullanici, "creation": ("<", eski)})
    satir = frappe.get_doc({"doctype": TABLO, "kullanici": b.kullanici, "proje": b.proje, "islem": islem})
    satir.name = ad
    satir.flags.name_set = True
    satir.insert(ignore_permissions=True, set_name=ad)
