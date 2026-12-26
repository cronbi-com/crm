"""Müşteri ile CRM kurumunun eşleşmesi.

"Müşteriler" ekranı satın almış ve hakediş doğuran müşteriyi gösterir. Kaydı `SP HK Musteri` tablosundadır.
"Kurumlar" ekranı CRM'deki şirketi gösterir. Şirket henüz satın almamış olabilir.
Aynı şirket iki ekranda da olabilir. Bu modül iki kaydı birbirine bağlar. Hiçbir şey yazmaz.

Kural:
1. Müşteri bir fırsattan doğduysa kurumu o fırsatın kurumudur. Ad farklı olsa da bağ kesindir.
2. Fırsatın kurumu yoksa sadeleşmiş adlar karşılaştırılır. Şirket eki, noktalama ve harf büyüklüğü sayılmaz.
   Aynı adda birden çok kurum varsa seçim yapılmaz. Eşleşme uydurulmaz.

Yetki iki uçta da denetlenir. Kullanıcı kurumu CRM kuralıyla, müşteriyi hakediş kuralıyla görür.
Görmediği kaydın varlığı yanıttan anlaşılmaz.
"""

import frappe

from sales_partner_core.baglam import Baglam, hakedis_kapisi, kayit_yok
from sales_partner_core.crm.depo import Depo, sade
from sales_partner_core.crm.sabitler import KAYIT_SINIRI
from sales_partner_core.hakedis.uclar_kisiler import musteri_gorebilir

MUSTERI = "SP HK Musteri"
ALANLAR = ["anahtar as kod", "ad", "proje", "durum", "firsat", "kapatan_kodu", "tanistiran_kodu"]


def _musteriler(b: Baglam, **olcut) -> list[dict]:
    """Kullanıcının görebildiği müşteriler. Ortak kaydı olmayan satışçının müşterisi yoktur.

    Müşteri desteği hakediş müşterisini görmez. Kurum sayfasında bu bölüm onun için boştur.
    """
    if not b.hakedis_gorur or (not b.personel and not b.ortak_kodu):
        return []
    # `SP HK Musteri` iç tablodur. Kullanıcıların tabloda izni yoktur. Kapsamı aşağıdaki kural kurar.
    satirlar = frappe.get_all(MUSTERI, filters={"proje": b.proje, **olcut}, fields=ALANLAR, order_by="anahtar", limit=KAYIT_SINIRI)
    return [m for m in satirlar if musteri_gorebilir(b, m)]


def _kurumlari(d: Depo, musteriler: list[dict]) -> dict[str, dict]:
    """Müşteri kodu -> görülebilen kurum. Eşleşmesi olmayan müşteri sözlükte yoktur."""
    firsatlar = {m["firsat"] for m in musteriler if m["firsat"]}
    firsat_kurumu = (
        dict(frappe.get_all("CRM Deal", filters={"name": ("in", sorted(firsatlar))}, fields=["name", "organization"], as_list=True))
        if firsatlar
        else {}
    )
    addan = {k["_ad"]: k for k in d.kurumlar}
    sadeden: dict[str, list[dict]] = {}
    for k in d.kurumlar:
        sadeden.setdefault(sade(k["ad"]), []).append(k)
    sonuc = {}
    for m in musteriler:
        kurum_adi = firsat_kurumu.get(m["firsat"])
        if kurum_adi:
            kurum = addan.get(kurum_adi)
        else:
            benzer = sadeden.get(sade(m["ad"]), []) if sade(m["ad"]) else []
            kurum = benzer[0] if len(benzer) == 1 else None
        if kurum:
            sonuc[m["kod"]] = kurum
    return sonuc


def kurumun_musterileri(b: Baglam, kod: str) -> dict:
    """`GET /crm/kurumlar/{kod}/musteriler`. Kuruma karşılık gelen müşteri kayıtları. Görülemeyen kurum 404 döner."""
    d = Depo(b)
    kurum = d.bul("kurum", kod)
    if not kurum:
        raise kayit_yok()
    musteriler = _musteriler(b)
    kurumlar = _kurumlari(d, musteriler)
    return {
        "musteriler": [
            {"kod": m["kod"], "ad": m["ad"], "durum": m["durum"]}
            for m in musteriler
            if (kurumlar.get(m["kod"]) or {}).get("kod") == kurum["kod"]
        ]
    }


def musterinin_kurumu(b: Baglam, kod: str) -> dict:
    """`GET /musteriler/{kod}/kurum`. Müşterinin CRM'deki kurumu. Eşleşme yoksa `null` döner."""
    hakedis_kapisi(b)
    musteriler = [m for m in _musteriler(b, anahtar=kod) if m["kod"] == kod]
    if not musteriler:
        raise kayit_yok()
    kurum = _kurumlari(Depo(b), musteriler).get(kod)
    return {"kurum": {"kod": kurum["kod"], "ad": kurum["ad"]} if kurum else None}
