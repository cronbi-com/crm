"""Kural sürümünün değişiklik izi: kim, ne zaman, hangi değeri hangi değerden değiştirdi. Saf Python'dur.

İz sürümün `gecmis` listesinde durur ve sürüm yanıtında görünür. Aynı değişiklikler denetim kaydına da yazılır.
`eski` ve `yeni` alanları okunur cümledir. `eski_deger` ve `yeni_deger` alanları değerin kendisidir.
"""

from __future__ import annotations

import copy

from . import kural_metni as km
from .sayi import gun_metni

ISLEMLER = ("taslak_acildi", "kaydedildi", "yayinlandi")
DURUM_ADLARI = {"taslak": "Taslak", "onayli": "Onaylı"}


def _degisiklik(alan: str, ad: str, eski, yeni, eski_deger, yeni_deger) -> dict:
    return {"alan": alan, "ad": ad, "eski": eski, "yeni": yeni, "eski_deger": eski_deger, "yeni_deger": yeni_deger}


def farklar(onceki: dict, yeni: dict) -> list:
    """İki kaydın arasındaki değişiklikler: yürürlük tarihi, durum, bloklar ve blok sırası."""
    liste = []
    t1, t2 = onceki.get("yururluk_tarihi"), yeni.get("yururluk_tarihi")
    if t1 != t2:
        metinler = [gun_metni(t) if t else None for t in (t1, t2)]
        liste.append(_degisiklik("yururluk_tarihi", "Yürürlük tarihi", *metinler, t1, t2))
    d1, d2 = onceki["durum"], yeni["durum"]
    if d1 != d2:
        liste.append(_degisiklik("durum", "Durum", DURUM_ADLARI.get(d1, d1), DURUM_ADLARI.get(d2, d2), d1, d2))
    eski_bloklar, yeni_bloklar = km.anahtarli(onceki["bloklar"]), km.anahtarli(yeni["bloklar"])
    for anahtar in [*eski_bloklar, *(a for a in yeni_bloklar if a not in eski_bloklar)]:
        e, y = eski_bloklar.get(anahtar), yeni_bloklar.get(anahtar)
        if e and y and km.esit(km.ayar_bicimi(e), km.ayar_bicimi(y)):
            continue
        degerler = [copy.deepcopy(b["ayarlar"]) if b else None for b in (e, y)]
        metinler = [b.get("aciklama") if b else None for b in (e, y)]
        alan = anahtar.removesuffix("#1")
        liste.append(_degisiklik(alan, (y or e).get("ad", alan), *metinler, *degerler))
    ortak = [a for a in eski_bloklar if a in yeni_bloklar], [a for a in yeni_bloklar if a in eski_bloklar]
    if ortak[0] != ortak[1]:
        adlar = [", ".join(kaynak[a].get("ad", a) for a in sira) for kaynak, sira in zip((eski_bloklar, yeni_bloklar), ortak)]
        liste.append(_degisiklik("blok_sirasi", "Blokların sırası", *adlar, *ortak))
    return liste


def ekle(kayit: dict, b, zaman: str, islem: str, degisiklikler: list) -> None:
    """Kayda bir iz satırı ekler. En yeni satır sondadır."""
    kayit["gecmis"] = [
        *(kayit.get("gecmis") or []),
        {
            "zaman": zaman,
            "kisi": getattr(b, "ad", None) or getattr(b, "kullanici", None),
            "islem": islem,
            "degisiklikler": degisiklikler,
        },
    ]
