"""Örnek veri dosyaları. Dosyalar ön yüzün örnek API verisinin kopyasıdır.

Bazı dosyalar `sales_partner_core/ornek_veri` klasöründedir. Bu paket o dosyaları kopyalamaz, oradan okur.
Orada olmayan dosyalar bu paketin `veri` klasöründedir.

Dosyalar salt okunurdur. Okuyan kod dosyadaki kaydı değiştirmez, kopyasını değiştirir.
"""

from __future__ import annotations

import json
import os
from functools import lru_cache

_BURASI = os.path.dirname(__file__)
KLASORLER = (os.path.join(_BURASI, "veri"), os.path.join(os.path.dirname(_BURASI), "ornek_veri"))


@lru_cache(maxsize=None)
def dosya(ad: str):
    for klasor in KLASORLER:
        yol = os.path.join(klasor, f"{ad}.json")
        if os.path.exists(yol):
            with open(yol, encoding="utf-8") as f:
                return json.load(f)
    raise FileNotFoundError(f"Örnek veri dosyası yok: {ad}.json")


def meta() -> dict:
    return dosya("meta")
