"""Örnek veri deposu.

Dosyalar ön yüzün örnek API verisinin kopyasıdır. Kaynak: sales-partner-web
deposundaki `src/baglanti/api/mock/veri/` klasörü. Bu veri salt okunurdur.
Değişen durum (kararlar, taslaklar, çalışmalar) Frappe tablolarında tutulur.
"""

import json
import os
from functools import lru_cache

KLASOR = os.path.dirname(__file__)


@lru_cache(maxsize=None)
def dosya(ad: str):
    with open(os.path.join(KLASOR, f"{ad}.json"), encoding="utf-8") as f:
        return json.load(f)


def meta() -> dict:
    return dosya("meta")


def kararlar() -> list:
    return dosya("kararlar")


def aylik_ozetler() -> dict:
    return dosya("aylik-ozetler")


def senaryolar() -> list:
    return dosya("senaryolar")


def turler() -> list:
    return dosya("turler")


def kural_setleri() -> list:
    return dosya("kural-setleri")


def kural_bloklari() -> list:
    return dosya("kural-bloklari")


def ortaklar() -> list:
    return dosya("ortaklar")


def hakedis_satirlari() -> list:
    return dosya("hakedis-satirlari")


def ay_kapanislari() -> list:
    return dosya("ay-kapanislari")


@lru_cache(maxsize=None)
def ortak_haritasi() -> dict:
    return {o["kod"]: o for o in ortaklar()}


def projesi(ortak_kodu: str) -> str:
    """Ortak kodunun ilk parçası projedir, örneğin `istoc-cozum-05`."""
    return "segika" if ortak_kodu.startswith("segika-") else "istoc"


@lru_cache(maxsize=None)
def ortak_satirlari() -> dict:
    harita: dict = {}
    for h in hakedis_satirlari():
        harita.setdefault(h["ortak_kodu"], []).append(h)
    return harita


@lru_cache(maxsize=None)
def proje_ay_satirlari() -> dict:
    harita: dict = {}
    for h in hakedis_satirlari():
        harita.setdefault(f"{projesi(h['ortak_kodu'])}|{h['ay']}", []).append(h)
    return harita


def ortak_ayi(ortak_kodu: str, ay: str):
    for a in aylik_ozetler()["ortaklar"]:
        if a["ortak_kodu"] == ortak_kodu and a["ay"] == ay:
            return a
    return None


def bu_ay() -> str:
    return meta()["bu_ay"]


def bugun() -> str:
    return meta()["bugun"]
