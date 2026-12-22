"""Sayı, ay ve tarih yardımcıları.

Yuvarlama ön yüzün örnek API'siyle aynı sonucu verir. Örnek API JavaScript ile yazıldı.
JavaScript ve Python aynı ondalık sayı türünü kullanır. Bu yüzden sonuçlar birebir tutar.

Cümle yardımcıları `sales_partner_core.bicim` dosyasındadır. O dosya da Frappe istemez.
"""

from __future__ import annotations

import datetime
import math
import re
import sys

from sales_partner_core.bicim import (  # noqa: F401  (dışarıya da verilir)
    ay_ekle,
    ay_metni,
    ayin_son_gunu,
    gun_metni,
    kurussuz_tutar_metni,
    odeme_tarihi,
    sayi_metni,
    tutar_metni,
    yuzde_metni,
)

# Yıl 1900 ile 2999 arasındadır. Bu aralığın dışında gün hesabı yapılamaz. Örneğin 0000 yılının günü yoktur.
AY_DESENI = re.compile(r"^(19|2[0-9])[0-9]{2}-(0[1-9]|1[0-2])$")
_EPSILON = sys.float_info.epsilon


def kurus(sayi: float) -> float:
    """Tutarı kuruşa yuvarlar. Örnek API'deki `kurus` ile aynıdır."""
    return math.floor((sayi + _EPSILON) * 100 + 0.5) / 100


def yuvarla(sayi: float) -> float:
    """Tutarı kuruşa yuvarlar. Örnek API'deki `yuvarla` ile aynıdır."""
    return math.floor(sayi * 100 + 0.5) / 100


def ay_gecerli(ay) -> bool:
    return isinstance(ay, str) and bool(AY_DESENI.match(ay))


def ay_sirasi(ay: str) -> int:
    """`2026-11` ayını sıra numarasına çevirir. Ay farkı bu numaralarla bulunur."""
    return int(ay[:4]) * 12 + int(ay[5:7]) - 1


def ay_farki(ilk_gun: str, son_gun: str) -> int:
    """İki günün ayları arasındaki fark. Günün kendisi hesaba girmez."""
    return ay_sirasi(son_gun[:7]) - ay_sirasi(ilk_gun[:7])


def gun_ekle(gun: str, n: int) -> str:
    return (datetime.date.fromisoformat(gun) + datetime.timedelta(days=n)).isoformat()


def sure_ekle(gun: str, sure: dict) -> str:
    """Güne süre ekler. Süre `{deger, birim}` biçimindedir. Ay sonu taşarsa ayın son günü seçilir."""
    if sure["birim"] == "gun":
        return gun_ekle(gun, sure["deger"])
    hedef = ay_ekle(gun[:7], sure["deger"])
    son = int(ayin_son_gunu(hedef)[8:10])
    return f"{hedef}-{min(int(gun[8:10]), son):02d}"


def tam_sayi_yaz(sayi):
    """Tam sayıyı ondalıksız yazar. JSON çıktısı örnek API ile aynı kalır: `50000`, `50000.0` değil."""
    if isinstance(sayi, float) and sayi == int(sayi) and abs(sayi) < 1e15:
        return int(sayi)
    return sayi
