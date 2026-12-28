"""Otomatik kuralların proje ayarı: kural açık mı ve kaç gün beklenir?

- Ayarı yalnız işletme sahibi ve operasyon görür ve değiştirir. Kapıyı `kural_yonetebilir` izni tutar.
- Ayar projeye aittir. Proje oturumdan gelir, istekten gelmez. Bir proje öteki projenin ayarını görmez.
- Ayarı yazılmamış kural kayıt defterindeki değerle çalışır.
- Kural açılınca ya da gün sayısı değişince başlangıç günü bugün olur. Eski kayıtlar toplu bildirim üretmez.
- Her değişiklik denetim kaydına yazılır.

Ayarlar `SP CRM Kural Ayari` tablosunda, çalışmalar `SP CRM Kural Calismasi` tablosunda durur.
İki tablo da iç tablodur, kullanıcıların tablolarda izni yoktur.
"""

import datetime

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.bicim import gun_metni
from sales_partner_core.crm import denetim
from sales_partner_core.crm.depo import bugun, gun
from sales_partner_core.crm.kayitlar import nesne, surum_eski
from sales_partner_core.crm.otomatik_kurallar import GUN_EN_AZ, GUN_EN_COK, KURALLAR, Kural, kural
from sales_partner_core.crm.yetki import izin_gerekli
from sales_partner_core.sales_partner_core.doctype.sp_crm_kural_ayari.sp_crm_kural_ayari import kayit_adi

TABLO = "SP CRM Kural Ayari"
CALISMA = "SP CRM Kural Calismasi"
IZIN = "kural_yonetebilir"
# Bu süreden uzun süren çalışma yarıda kalmış sayılır.
YARIM_SAAT_SAYISI = 2


def acik(proje: str | None, kod: str) -> bool:
    """Kural bu projede açık mı?"""
    deger = frappe.db.get_value(TABLO, kayit_adi(proje, kod), "acik") if proje else None
    return kural(kod).acik if deger is None else bool(deger)


def baslangic(proje: str | None, kod: str) -> str | None:
    """Kuralın bu projede başladığı gün. Ayar henüz yazılmadıysa `None` döner."""
    deger = frappe.db.get_value(TABLO, kayit_adi(proje, kod), "baslangic") if proje else None
    return str(deger) if deger else None


def eksikleri_ac(proje: str) -> dict[str, dict]:
    """Projenin kural ayarları: `kural kodu -> ayar`. Ayarı olmayan kurala bugün başlayan bir kayıt açar."""
    ayarlar = _satirlar(proje)
    for k in KURALLAR:
        if k.kod in ayarlar:
            continue
        belge = frappe.new_doc(TABLO)
        belge.update({"proje": proje, "kural": k.kod, "acik": int(k.acik), "gun": k.gun, "baslangic": bugun()})
        # İç tablo. Kurulum ve sabah işi yazar, değerler kayıt defterinden gelir.
        belge.insert(ignore_permissions=True, ignore_if_duplicate=True)
        ayarlar[k.kod] = belge
    return ayarlar


def _satirlar(proje: str, kilitle: bool = False) -> dict:
    t = frappe.qb.DocType(TABLO)
    # İç tablo. Süzgeç projedir, proje oturumdan ya da sabah işinden gelir.
    sorgu = frappe.qb.from_(t).select(t.name, t.kural, t.acik, t.gun, t.baslangic, t.modified).where(t.proje == proje)
    return {s.kural: s for s in (sorgu.for_update() if kilitle else sorgu).run(as_dict=True)}


def _surum(ayarlar: dict) -> str:
    return max((str(s.modified) for s in ayarlar.values()), default="0")


def _gun(k: Kural, ayar) -> int | None:
    if k.gun is None:
        return None
    return int(ayar.gun) if ayar and ayar.gun else k.gun


def _son_calisma(proje: str) -> dict:
    """Son sabah çalışmasının cümlesi. Bilgi gerçek çalışma kaydından gelir."""
    s = next(
        iter(
            frappe.get_all(
                CALISMA,
                filters={"proje": proje},
                fields=["basladi", "bitti", "bildirim", "gorev", "hata"],
                order_by="basladi desc, creation desc",
                limit=1,
            )
        ),
        None,
    )
    if not s:
        return {"calisti": False, "sorunlu": False, "cumle": "Kurallar henüz hiç çalışmadı. İlk çalışma sabah saat 09.00'da başlar."}
    basladi = frappe.utils.get_datetime(s.basladi)
    ne_zaman = f"Kurallar en son {gun_metni(gun(s.basladi))} günü saat {basladi:%H.%M} sularında çalıştı."
    if not s.bitti:
        yarim = frappe.utils.now_datetime() - basladi > datetime.timedelta(hours=YARIM_SAAT_SAYISI)
        return {"calisti": True, "sorunlu": yarim, "cumle": f"{ne_zaman} {'Çalışma yarıda kaldı.' if yarim else 'Çalışma sürüyor.'}"}
    sonuc = f"{s.bildirim} bildirim yazdı." if s.bildirim else "Yeni bildirim yoktu."
    gorev = f" {s.gorev} görev açtı." if s.gorev else ""
    hata = " Bir bölümü tamamlanamadı. Yöneticinize haber verin." if s.hata else ""
    return {"calisti": True, "sorunlu": bool(s.hata), "cumle": f"{ne_zaman} {sonuc}{gorev}{hata}"}


def _yanit(b: Baglam, ayarlar: dict) -> dict:
    return {
        "kurallar": [
            {
                "kod": k.kod,
                "cumle": k.cumle,
                "aciklama": k.aciklama,
                "acik": bool(ayarlar[k.kod].acik) if k.kod in ayarlar else k.acik,
                "gun": _gun(k, ayarlar.get(k.kod)),
            }
            for k in KURALLAR
        ],
        "gun_en_az": GUN_EN_AZ,
        "gun_en_cok": GUN_EN_COK,
        "son_calisma": _son_calisma(b.proje),
        "surum": _surum(ayarlar),
    }


def kurallari_getir(b: Baglam) -> dict:
    izin_gerekli(b, IZIN)
    return _yanit(b, _satirlar(b.proje))


def _gelen(govde: dict) -> dict[str, tuple[bool, int | None]]:
    """İstekteki kurallar: `kod -> (açık mı, gün)`. İstekte olmayan kural değişmez."""
    satirlar = govde.get("kurallar")
    gecersiz = ApiHatasi(400, "kural-gecersiz", "Kuralları eksiksiz gönderin.")
    if not isinstance(satirlar, list) or not satirlar:
        raise gecersiz
    bilinen = {k.kod: k for k in KURALLAR}
    sonuc: dict[str, tuple[bool, int | None]] = {}
    for satir in satirlar:
        kod, acik_mi, gun_sayisi = (nesne(satir).get(ad) for ad in ("kod", "acik", "gun"))
        if not isinstance(kod, str) or kod not in bilinen or kod in sonuc or not isinstance(acik_mi, bool):
            raise gecersiz
        if bilinen[kod].gun is None:
            if gun_sayisi is not None:
                raise gecersiz
        elif type(gun_sayisi) is not int or not GUN_EN_AZ <= gun_sayisi <= GUN_EN_COK:
            raise ApiHatasi(400, "gun-gecersiz", f"Gün sayısı {GUN_EN_AZ} ile {GUN_EN_COK} arasında olmalı.")
        sonuc[kod] = (acik_mi, gun_sayisi)
    return sonuc


def kurallari_yaz(b: Baglam, govde) -> dict:
    izin_gerekli(b, IZIN)
    govde = nesne(govde)
    gelen = _gelen(govde)
    ayarlar = _satirlar(b.proje, kilitle=True)
    if govde.get("surum") != _surum(ayarlar):
        raise surum_eski()
    for kod, (acik_mi, gun_sayisi) in gelen.items():
        k, ayar = kural(kod), ayarlar.get(kod)
        eski_acik, eski_gun = bool(ayar.acik) if ayar else k.acik, _gun(k, ayar)
        if (acik_mi, gun_sayisi) == (eski_acik, eski_gun):
            continue
        belge = frappe.get_doc(TABLO, ayar.name) if ayar else frappe.new_doc(TABLO)
        belge.update({"proje": b.proje, "kural": kod, "acik": int(acik_mi), "gun": gun_sayisi})
        if not ayar or gun_sayisi != eski_gun or (acik_mi and not eski_acik):
            belge.baslangic = bugun()
        try:
            # İç tablo. Proje oturumdan gelir, izin yukarıda denetlendi.
            belge.save(ignore_permissions=True)
        except frappe.DuplicateEntryError:
            # İki kişi ilk ayarı aynı anda kaydetti. İkincisi güncel ayarı okuyup yeniden dener.
            frappe.clear_messages()
            raise surum_eski() from None
        denetim.denetim_yaz(b, "ayar", _degisiklik(k, acik_mi, eski_acik, gun_sayisi, eski_gun))
    return _yanit(b, _satirlar(b.proje))


def _degisiklik(k: Kural, acik_mi: bool, eski_acik: bool, gun_sayisi: int | None, eski_gun: int | None) -> str:
    cumle = k.cumle.replace("{gun}", str(gun_sayisi))
    if acik_mi != eski_acik:
        return f"bir otomatik kuralı {'açtı' if acik_mi else 'kapattı'}. Kural: {cumle}"
    return f"bir otomatik kuralın gün sayısını {eski_gun} iken {gun_sayisi} yaptı. Kural: {cumle}"
