"""Önceki ve sıradaki fırsat: `GET /crm/firsatlar/<kod>/komsular`.

Uç fırsat listesinin arama, filtre ve sıralama değerlerini alır. Kullanıcı sıralama seçmediyse ekran
fırsatları aşama sırasıyla dizer. Bu uç da aynı sırayı kullanır. Panodan açılan kartta `asama` gelir ve
geçiş o sütunda kalır.

Fırsat listeden çıkmış olabilir. Örneğin temsilci aşamasını değiştirdi. O zaman `sira` boştur ve
sıradaki fırsat listenin ilk fırsatıdır.
"""

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.crm import kayitlar, liste_sayfalari
from sales_partner_core.crm.sabitler import ASAMALAR

ASAMA_SIRASI = {a["kod"]: a["sira"] for a in ASAMALAR}


def _firsat(f: dict | None) -> dict | None:
    return {"kod": f["kod"], "ad": f["ad"]} if f else None


def komsular(b: Baglam, kod: str, ara=None, kosul=None, sirala=None, asama=None) -> dict:
    if asama is not None and asama not in ASAMA_SIRASI:
        raise ApiHatasi(400, "asama-gecersiz", "Aşama listedeki aşamalardan biri olmalı.")
    d, s = liste_sayfalari._sorgular(b, "CRM Deal")
    t, olcut = s.kapsam.kayit("CRM Deal")
    # Kapsam, kullanıcının göremediği fırsatı bulmaz.
    if not frappe.qb.from_(t).select(t.name).where(olcut & (t.sp_kod == kod)).limit(1).run():
        raise kayitlar.kayit_yok()
    if ara or kosul or sirala:
        satirlar = liste_sayfalari.firsat_panosu(b, ara=ara, kosul=kosul, sirala=sirala)["firsatlar"]
    else:
        # Süzgeç yoksa yalnız dizin okunur. Satırların öteki alanları hesaplanmaz.
        satirlar = sorted(liste_sayfalari.firsat_dizini(d, s), key=liste_sayfalari._is_sirasi)
    if not sirala:
        satirlar = sorted(satirlar, key=lambda f: ASAMA_SIRASI[f["asama"]])
    bulunan = [f for f in satirlar if asama is None or f["asama"] == asama]
    sira = next((i for i, f in enumerate(bulunan) if f["kod"] == kod), None)
    if sira is None:
        return {"onceki": None, "sonraki": _firsat(bulunan[0] if bulunan else None), "sira": None, "toplam": len(bulunan)}
    return {
        "onceki": _firsat(bulunan[sira - 1] if sira else None),
        "sonraki": _firsat(bulunan[sira + 1] if sira + 1 < len(bulunan) else None),
        "sira": sira + 1,
        "toplam": len(bulunan),
    }
