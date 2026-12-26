"""Kullanıcının bildirim tercihleri: hangi bildirim hangi yoldan da gelsin?

- Her bildirim uygulamadaki "Bildirimler" sayfasında görünür. Bu kapatılamaz.
- İki ek yol vardır: `eposta` ve `anlik`. Her bildirim türünde iki yol ayrı ayrı açılır ve kapanır.
- Bütün yollar kapalı başlar. Kaydı olmayan kullanıcıya hiçbir şey gönderilmez.
- Kullanıcı yalnız kendi tercihini görür ve değiştirir. Kullanıcı ve proje oturumdan gelir.
- Tercih projeye aittir. Kullanıcı başka projeye geçerse o projede bütün yollar yeniden kapalı başlar.

Tercih `SP CRM Bildirim Tercihi` tablosunda durur. Tablo iç tablodur, kullanıcıların tabloda izni yoktur.
"""

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.crm import denetim, eposta
from sales_partner_core.crm.kayitlar import nesne, surum_eski
from sales_partner_core.crm.yetki import kullanicinin_projesi
from sales_partner_core.sales_partner_core.doctype.sp_crm_bildirim_tercihi.sp_crm_bildirim_tercihi import kayit_adi

TABLO = "SP CRM Bildirim Tercihi"
TURLER = ("hatirlatma", "atama", "teklif", "dosya", "talep", "musteri-yaniti", "eposta-hatasi")
KANALLAR = ("eposta", "anlik")


def _alan(tur: str, kanal: str) -> str:
    return f"{tur.replace('-', '_')}_{kanal}"


def kanal_acik(kullanici: str, tur: str, kanal: str) -> bool:
    """Kullanıcı bu tür bildirimi bu yoldan da istiyor mu? Tercihi okuyan tek işlev budur."""
    if tur not in TURLER or kanal not in KANALLAR:
        return False
    proje = kullanicinin_projesi(kullanici)
    # Sistem işi: yalnız alıcının kendi tercihi okunur. Yanıta çıkmaz.
    return bool(proje and frappe.db.get_value(TABLO, kayit_adi(kullanici, proje), _alan(tur, kanal)))


def _yanit(b: Baglam, belge) -> dict:
    ayar = eposta.ayar_belgesi(b.proje)
    hazir = eposta.gonderim_hesabi_hazir(ayar, b.proje)
    adres = eposta.kullanici_adresi(b)
    return {
        "turler": [
            {"tur": tur, **{kanal: bool(belge and belge.get(_alan(tur, kanal))) for kanal in KANALLAR}} for tur in TURLER
        ],
        "eposta_hazir": hazir,
        "eposta_cumlesi": f"E-postalar {adres} adresine gider."
        if hazir
        else "Şu an e-posta gitmez. İşletme sahibi önce e-posta ayarlarını tamamlamalı.",
        "surum": str(belge.modified) if belge else "0",
    }


def _belge(b: Baglam, kilitle: bool = False):
    ad = kayit_adi(b.kullanici, b.proje)
    return frappe.get_doc(TABLO, ad, for_update=kilitle) if frappe.db.exists(TABLO, ad) else None


def tercihleri_getir(b: Baglam) -> dict:
    return _yanit(b, _belge(b))


def _gelen_turler(govde: dict) -> dict[str, bool]:
    """İstekteki tercihler: `alan -> açık mı`. İstekte olmayan tür değişmez."""
    turler = govde.get("turler")
    gecersiz = ApiHatasi(400, "tercih-gecersiz", "Bildirim tercihlerini eksiksiz gönderin.")
    if not isinstance(turler, list) or not turler:
        raise gecersiz
    sonuc: dict[str, bool] = {}
    for satir in turler:
        tur = nesne(satir).get("tur")
        if not isinstance(tur, str) or tur not in TURLER or _alan(tur, "eposta") in sonuc:
            raise gecersiz
        for kanal in KANALLAR:
            if not isinstance(satir.get(kanal), bool):
                raise gecersiz
            sonuc[_alan(tur, kanal)] = satir[kanal]
    return sonuc


def tercihleri_yaz(b: Baglam, govde) -> dict:
    """Kullanıcının kendi tercihini kaydeder. Kayıt ilk yazmada açılır.

    Tercih bir CRM kaydı değildir. Bu yüzden `yazma_izni` aranmaz: muhasebe de kendi tercihini yazar.
    """
    govde = nesne(govde)
    gelen = _gelen_turler(govde)
    belge = _belge(b, kilitle=True)
    if govde.get("surum") != (str(belge.modified) if belge else "0"):
        raise surum_eski()
    if not belge:
        belge = frappe.new_doc(TABLO)
        belge.update({"kullanici": b.kullanici, "proje": b.proje})
    belge.update({alan: int(acik) for alan, acik in gelen.items()})
    try:
        # İç tablo. Kullanıcı ve proje oturumdan gelir. Kullanıcı başkasının tercihine yazamaz.
        belge.save(ignore_permissions=True)
    except frappe.DuplicateEntryError:
        # İki sekme ilk tercihi aynı anda kaydetti. İkincisi güncel tercihi okuyup yeniden dener.
        frappe.clear_messages()
        raise surum_eski() from None
    denetim.denetim_yaz(b, "ayar", "kendi bildirim tercihlerini değiştirdi.")
    return _yanit(b, _belge(b))
