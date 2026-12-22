"""Kayıt başına yapay zekâ eylem listesi.

Liste yalnız ekranın ne göstereceğini söyler. Sunucu yetkiyi her istekte yeniden denetler.
"""

from __future__ import annotations


def izinli(kimlik: str, onay: bool = False) -> dict:
    """İzinli eylem. Sonucu bir insanın onayını bekliyorsa `onay` doğrudur."""
    return {"kimlik": kimlik, "izinli": True, "onay_gerekli": onay, "neden_yok": None}


def izinsiz(kimlik: str, neden: str) -> dict:
    """İzinsiz eylem. Neden yalın bir cümledir ve ekranda görünür."""
    return {"kimlik": kimlik, "izinli": False, "onay_gerekli": False, "neden_yok": neden}
