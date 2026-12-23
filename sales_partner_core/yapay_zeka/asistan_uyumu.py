"""Asistan uçlarının üretim etiketindeki uyumluluk kuralı.

Asistan uçları 1. sürümde model cevabına `yapay_zeka` diyordu. Aynı anlam artık her uçta `model` adını taşır.
Kural şudur: istemci `X-Uretim-Surumu: 1` başlığını gönderirse model cevabı eski adıyla döner.
Başlık yoksa yeni ad döner. Saklanan eski olay kayıtları da okunurken aynı kuraldan geçer.
"""

from __future__ import annotations

import frappe

from sales_partner_core.yapay_zeka.cekirdek import uretim


def istek_surumu() -> str | None:
    """İsteğin uyumluluk başlığı. İstek dışında (arka plan işi, test) boş döner."""
    istek = getattr(frappe.local, "request", None)
    return istek.headers.get(uretim.SURUM_BASLIGI) if istek is not None else None


def uretim_gorunumu(deger: str | None) -> str:
    """Değeri isteğin sürümüne göre yazar: `kural`, `model` ya da eski istemci için `yapay_zeka`."""
    return uretim.eski_ad(deger, istek_surumu())


def olay_gorunumu(olay: dict, surum: str | None) -> dict:
    """Çalışma olayını döner. `bitti` olayındaki etiket istemcinin sürümüne göre yazılır. Öteki olay aynen döner."""
    bitti = olay.get("bitti")
    if not isinstance(bitti, dict) or "uretim" not in bitti:
        return olay
    return {**olay, "bitti": {**bitti, "uretim": uretim.eski_ad(bitti["uretim"], surum)}}
