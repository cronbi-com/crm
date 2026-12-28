"""Karttaki arama düğmesinin numarası.

Ekran numarayı kendisi seçmez. Kuralı bu dosya uygular ve satıra `arama_telefonu` yazar.
- Adayda adayın, kişide kişinin numarası verilir. Fırsatta ilgili kişinin numarası verilir.
- Görevde görevin bağlı olduğu kaydın numarası verilir.
- Kurumun ve destek talebinin tek numarası yoktur. Bu kayıtlarda numara boştur.
- Müşteri "Aramayın" dediyse numara boştur. Aynı numarayı ya da o adayın fırsatını taşıyan kartta da boştur.

Bir istekte en çok dört sorgu çalışır. Kart başına sorgu yoktur.
"""

import frappe

from sales_partner_core.crm.depo import Depo
from sales_partner_core.crm.ozet_sorgulari import Kapsam

ARAMAYIN = "aramayin"


def _yalin(numara) -> str:
    """Numaranın son on rakamı. "+90 532 ..." ile "0532 ..." aynı numaradır."""
    return "".join(harf for harf in str(numara or "") if harf.isdigit())[-10:]


def _aranmayanlar(d: Depo) -> dict[str, set]:
    """Projede "Aramayın" diyen müşterilerin numaraları, fırsatları ve kişileri."""
    if "_aranmayanlar" in d.__dict__:
        return d.__dict__["_aranmayanlar"]
    sonuc = {"numaralar": set(), "firsatlar": set(), "kisiler": set()}
    # Kural ekip dışındaki temsilcinin adayı için de geçerlidir. Bu yüzden projenin bütün adaylarına bakılır.
    adaylar = frappe.get_all(
        "CRM Lead",
        filters={"sp_arama": ARAMAYIN, "sp_kod": ("is", "set")},
        fields=["name", "mobile_no", "phone", "lead_owner"],
        limit=0,
    )
    adaylar = [a for a in adaylar if d.kisi_rehberi.projesi(a.lead_owner) == d.b.proje]
    if adaylar:
        sonuc["numaralar"] = {_yalin(no) for a in adaylar for no in (a.mobile_no, a.phone)} - {""}
        firsatlar = frappe.get_all("CRM Deal", filters={"lead": ("in", [a.name for a in adaylar])}, pluck="name", limit=0)
        sonuc["firsatlar"] = set(firsatlar)
        if firsatlar:
            sonuc["kisiler"] = set(
                frappe.get_all(
                    "CRM Contacts",
                    filters={"parenttype": "CRM Deal", "parent": ("in", firsatlar)},
                    pluck="contact",
                    limit=0,
                )
            )
    d.__dict__["_aranmayanlar"] = sonuc
    return sonuc


def _kisi_numaralari(d: Depo) -> dict[str, str]:
    """Okunan fırsatların görünen kişilerinin numarası. Anahtar kişinin kayıt adıdır."""
    if "_firsat_numaralari" not in d.__dict__:
        adlar = sorted({f["_kisi"] for f in d.firsatlar if f["_kisi"]})
        numaralar = {}
        if adlar:
            t, gorunen = Kapsam(d).kayit("Contact")
            satirlar = frappe.qb.from_(t).select(t.name, t.mobile_no, t.phone).where(gorunen & t.name.isin(adlar)).run()
            numaralar = {ad: cep or sabit for ad, cep, sabit in satirlar if cep or sabit}
        d.__dict__["_firsat_numaralari"] = numaralar
    return d.__dict__["_firsat_numaralari"]


def aranmaz(d: Depo, numara: str, firsat: str | None = None, kisi: str | None = None) -> bool:
    """Müşteri "Aramayın" dedi mi? Numaraya, fırsatın kayıt adına ve kişinin kayıt adına bakar."""
    kapali = _aranmayanlar(d)
    return _yalin(numara) in kapali["numaralar"] or firsat in kapali["firsatlar"] or kisi in kapali["kisiler"]


def arama_telefonu(d: Depo, tur: str, kayit: dict | None) -> str | None:
    """Kaydın kartında aranacak numara. Numara yoksa ya da müşteri aranmak istemiyorsa `None` döner."""
    if not kayit or tur not in ("aday", "kisi", "firsat"):
        return None
    kisi = {"firsat": kayit.get("_kisi"), "kisi": kayit["_ad"]}.get(tur)
    numara = _kisi_numaralari(d).get(kisi) if tur == "firsat" else kayit["telefon"]
    if not numara or (tur == "aday" and kayit["arama"] == ARAMAYIN):
        return None
    return None if aranmaz(d, numara, kayit["_ad"] if tur == "firsat" else None, kisi) else numara
