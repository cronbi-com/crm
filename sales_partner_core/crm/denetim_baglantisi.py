"""Denetim satırından kaydı açan bağlantı.

Satır kaydın o günkü kodunu ve adını taşır. Kayıt sonradan silinmiş ya da birleştirilmiş olabilir.
Bağlantı yalnız kayıt bugün duruyorsa ve okuyan kişi kaydı görebiliyorsa verilir. Öteki satırda bağlantı boştur.
Görme kuralı kayıt ekranlarının kuralıdır: `Depo` ve `Talepler`. Burada ikinci bir kural yazılmaz.
Bir sayfanın kayıtları topluca okunur. Satır başına sorgu yoktur.

Bağlantıyı kaydın türü ve kodu kurar. Ekranın adresini frontend bilir.
Teklifi görme izni teklifin fırsatından gelir.
"""

import frappe

from sales_partner_core.baglam import Baglam
from sales_partner_core.crm.depo import Depo
from sales_partner_core.crm.sabitler import KOD_ONEKLERI, TABLOLAR

TEKLIF_TABLOSU = "SP CRM Teklif"
TEKLIF_ONEKI = "TKL"
TALEP_ONEKI = KOD_ONEKLERI["HD Ticket"]


def _onekli(kodlar: set[str], onek: str) -> list[str]:
    return sorted(kod for kod in kodlar if kod.startswith(f"{onek}-"))


def _gorunen_kodlar(b: Baglam, adlar: dict[str, set]) -> dict[str, str]:
    """Verilen kayıtlardan okuyanın görebildikleri: kod -> tür."""
    from sales_partner_core.crm.liste_sayfalari import SayfaDeposu

    if not any(adlar.values()):
        return {}
    d = SayfaDeposu(b)
    d.sec(adlar)
    return {k["kod"]: tur for tur, tablo in TABLOLAR.items() if adlar.get(tablo) for k in d.liste(tur)}


def _gorunen_talepler(b: Baglam, kodlar: list[str]) -> set[str]:
    from sales_partner_core.crm import destek

    if not kodlar or not destek.tablo_var(destek.TALEP):
        return set()
    # Sistem işi: yalnız talebin adı okunur. Görme kuralını `Talepler` uygular.
    adlar = frappe.get_all(destek.TALEP, filters={"sp_kod": ("in", kodlar)}, pluck="name", limit=len(kodlar))
    return {t["kod"] for t in destek.Talepler(Depo(b), adlar).satirlar}


def kayit_baglantilari(b: Baglam, kodlar: list[str | None]) -> list[dict | None]:
    """Kodların açtığı kayıtlar, verilen sırayla: `{"tur": ..., "kod": ...}`. Açılamayan kodda `None` döner."""
    dolu = {kod for kod in kodlar if kod}
    adlar: dict[str, set] = {}
    for tablo in TABLOLAR.values():
        aranan = _onekli(dolu, KOD_ONEKLERI[tablo])
        # Sistem işi: yalnız kaydın adı okunur. Görme kuralını depo uygular.
        adlar[tablo] = (
            set(frappe.get_all(tablo, filters={"sp_kod": ("in", aranan)}, pluck="name", limit=len(aranan))) if aranan else set()
        )
    teklifler = _onekli(dolu, TEKLIF_ONEKI)
    # İç tablo. Teklifin yetkisi fırsatından gelir. Fırsat aşağıda aynı kuraldan geçer.
    teklif_firsati = (
        {
            s.name: s.firsat
            for s in frappe.get_all(
                TEKLIF_TABLOSU, filters={"name": ("in", teklifler)}, fields=["name", "firsat"], limit=len(teklifler)
            )
            if s.firsat
        }
        if teklifler
        else {}
    )
    adlar[TABLOLAR["firsat"]] |= set(teklif_firsati.values())
    turler = _gorunen_kodlar(b, adlar)
    hedefler = {kod: {"tur": tur, "kod": kod} for kod, tur in turler.items() if kod in dolu}
    if teklif_firsati:
        kodu = dict(
            frappe.get_all(
                TABLOLAR["firsat"], filters={"name": ("in", list(teklif_firsati.values()))}, fields=["name", "sp_kod"], as_list=True
            )
        )
        for teklif, firsat in teklif_firsati.items():
            if kodu.get(firsat) in turler:
                hedefler[teklif] = {"tur": "teklif", "kod": teklif}
    for kod in _gorunen_talepler(b, _onekli(dolu, TALEP_ONEKI)):
        hedefler[kod] = {"tur": "talep", "kod": kod}
    return [hedefler.get(kod) for kod in kodlar]
