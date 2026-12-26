"""İş satırlarındaki kayıtların telefonu. Satırdaki arama düğmesi bu numarayı arar.

Numara yalnız kullanıcının görebildiği kayıttan okunur. Görme kuralı `ozet_sorgulari.Kapsam` içindedir.
- Adayda adayın, kişide kişinin numarası okunur.
- Fırsatta ve destek talebinde bağlı kişinin numarası okunur. Talep bir adaya bağlıysa adayın numarası okunur.
- Kurumun numarası yoktur. Hangi kişinin aranacağına kullanıcı karar verir.
- Müşteri "Aramayın" dediyse numara boştur. Bu kural `arama_numarasi.aranmaz` işlevindedir.

Kayıtların hepsi için tür başına en çok iki sorgu çalışır. Döngüde sorgu yoktur.
"""

import frappe
from pypika import Order

from sales_partner_core.crm.arama_numarasi import aranmaz
from sales_partner_core.crm.depo import Depo
from sales_partner_core.crm.ozet_sorgulari import Kapsam

Kayit = tuple[str, str]


def _numaralar(kapsam: Kapsam, tablo: str, alan: str, degerler: set[str]) -> dict[str, tuple[str, str]]:
    """Görünen adayın ya da kişinin numarası ve kayıt adı. Anahtar `alan` sütununun değeridir."""
    if not degerler:
        return {}
    t, gorunen = kapsam.kayit(tablo)
    telefonlar = [t.mobile_no] if tablo == "CRM Lead" else [t.mobile_no, t.phone]
    satirlar = frappe.qb.from_(t).select(t[alan], t.name, *telefonlar).where(gorunen & t[alan].isin(sorted(degerler))).run()
    return {s[0]: (numara, s[1]) for s in satirlar if (numara := next((x for x in s[2:] if x), None))}


def _firsat_kisileri(kapsam: Kapsam, kodlar: set[str]) -> dict[str, tuple[str, str]]:
    """Fırsatın kodu -> fırsatın kayıt adı ve ilk kişisinin kayıt adı."""
    if not kodlar:
        return {}
    t, gorunen = kapsam.kayit("CRM Deal")
    bag = frappe.qb.DocType("CRM Contacts")
    satirlar = (
        frappe.qb.from_(t)
        .join(bag)
        .on((bag.parent == t.name) & (bag.parenttype == "CRM Deal"))
        .select(t.sp_kod, t.name, bag.contact)
        .where(gorunen & t.sp_kod.isin(sorted(kodlar)))
        .orderby(bag.is_primary, order=Order.desc)
        .orderby(bag.idx)
        .run()
    )
    sonuc: dict[str, tuple[str, str]] = {}
    for kod, firsat, kisi in satirlar:
        if kisi:
            sonuc.setdefault(kod, (firsat, kisi))
    return sonuc


def telefonlar(d: Depo, kayitlar: list[Kayit]) -> dict[Kayit, str]:
    """`(kayıt türü, kod) -> telefon`. Numarası olmayan ve aranmak istemeyen kayıt sözlükte yoktur."""
    kapsam = Kapsam(d)
    kodlar = {tur: {kod for t, kod in kayitlar if t == tur} for tur in ("aday", "kisi", "firsat", "talep")}
    talepler = []
    if kodlar["talep"]:
        # Talepler bu isteğin gördüğü satırlardan gelir. Kişinin ve adayın görünürlüğü aşağıda yeniden denetlenir.
        talepler = frappe.get_all(
            "HD Ticket",
            filters={"sp_kod": ("in", sorted(kodlar["talep"]))},
            fields=["sp_kod", "sp_kisi", "sp_aday"],
            limit=len(kodlar["talep"]),
        )
    firsat_kisisi = _firsat_kisileri(kapsam, kodlar["firsat"])
    adaylar = _numaralar(kapsam, "CRM Lead", "sp_kod", kodlar["aday"])
    kisiler = _numaralar(kapsam, "Contact", "sp_kod", kodlar["kisi"])
    kisi_adindan = _numaralar(
        kapsam, "Contact", "name", {*(kisi for _, kisi in firsat_kisisi.values()), *(t.sp_kisi for t in talepler if t.sp_kisi)}
    )
    aday_adindan = _numaralar(kapsam, "CRM Lead", "name", {t.sp_aday for t in talepler if t.sp_aday})
    # Kayıt -> numara, fırsatın kayıt adı ve kişinin kayıt adı. Son ikisi "Aramayın" kuralı içindir.
    bulunan = {
        **{("aday", kod): (no, None, None) for kod, (no, _) in adaylar.items()},
        **{("kisi", kod): (no, None, kisi) for kod, (no, kisi) in kisiler.items()},
        **{
            ("firsat", kod): (kisi_adindan[kisi][0], firsat, kisi)
            for kod, (firsat, kisi) in firsat_kisisi.items()
            if kisi in kisi_adindan
        },
        **{
            ("talep", t.sp_kod): (bulundu[0], None, t.sp_kisi)
            for t in talepler
            if (bulundu := kisi_adindan.get(t.sp_kisi) or aday_adindan.get(t.sp_aday))
        },
    }
    return {kayit: no for kayit, (no, firsat, kisi) in bulunan.items() if not aranmaz(d, no, firsat, kisi)}
