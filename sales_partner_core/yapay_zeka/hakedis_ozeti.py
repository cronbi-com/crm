"""Hakediş kayıtlarının özeti: kurallı açıklamanın üstüne modelin yazdığı kısa özet.

Açıklamanın kendisi değişmez: `GET /aciklama/{nesne}/{kimlik}` bugünkü gibi yalnız kurallarla çalışır.
Bu uç aynı açıklamayı aynı izinlerle kurar. Sonra model yalnız o izi görür ve özet yazar.
Model veride olmayan sayı yazarsa cevabı atılır ve özet kuralların cümlelerinden kurulur.
"""

from __future__ import annotations

from sales_partner_core.baglam import ApiHatasi, Baglam, hakedis_kapisi
from sales_partner_core.hakedis import uclar_aciklama
from sales_partner_core.hakedis.frappe_depo import FrappeDepo
from sales_partner_core.hakedis.hata import Hata
from sales_partner_core.yapay_zeka import aciklama
from sales_partner_core.yapay_zeka.cekirdek.dogrulama import kisisel_maskele


def _maskeli(deger):
    if isinstance(deger, dict):
        return {ad: _maskeli(alt) for ad, alt in deger.items()}
    if isinstance(deger, list):
        return [_maskeli(alt) for alt in deger]
    return kisisel_maskele(deger)


def ozetle(b: Baglam, nesne: str, kimlik: str, ortak: str | None = None) -> dict:
    """`GET /yapay-zeka/ozet/{nesne}/{kimlik}`. Görülemeyen kayıt ve açıklaması olmayan tür 404 döner."""
    hakedis_kapisi(b)
    try:
        _, govde = uclar_aciklama.aciklama_getir(FrappeDepo(), b, nesne, kimlik, ortak=ortak or None)
    except Hata as hata:
        raise ApiHatasi(hata.durum, hata.kod, hata.mesaj) from hata
    kuralli = {**govde, "ozet": " ".join(a["aciklama"] for a in govde["iz"]), "dayanak": [a["sira"] for a in govde["iz"]]}
    # Modele maskeli iz gider. Kullanıcıya dönen iz kuralların izidir ve değişmez.
    maskeli = {**kuralli, "iz": _maskeli(govde["iz"])}
    zengin = aciklama.zenginlestir(b, maskeli, {}, "ozet")
    return {**zengin, "iz": govde["iz"]}
