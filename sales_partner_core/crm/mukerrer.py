"""Mükerrer kayıtlar: benzer kayıt denetimi, mükerrer grupları ve birleştirme.

Birleştirmeyi Frappe'nin kendi kayıt birleştirmesi yapar (`rename_doc(..., merge=True)`).
Bu işlev kaynağa bağlı bütün kayıtları hedefe taşır ve kaynağı siler.

Muhasebe ve operasyon rolü kayıt birleştiremez. Kural `yetki.yazma_izni` işlevindedir.
"""

import frappe
from frappe.model.rename_doc import rename_doc

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok
from sales_partner_core.crm import aday_duzenle, denetim
from sales_partner_core.crm.depo import Depo, sade
from sales_partner_core.crm.kayitlar import benzer_kayitlar, bul_ya_da_404, gorunen_ad, nesne
from sales_partner_core.crm.sabitler import TABLOLAR
from sales_partner_core.crm.yetki import yazma_izni


def mukerrer_denetimi(b: Baglam, govde) -> dict:
    """Forma benzeyen kayıtlar. `aday_kodu` düzenlenen adaydır. O zaman yalnız değişen telefon ve e-posta aranır."""
    govde = nesne(govde)
    d, alanlar = Depo(b), nesne(govde.get("alanlar"))
    if govde.get("aday_kodu") is not None:
        return {"eslesmeler": aday_duzenle.benzerler(d, bul_ya_da_404(d, "aday", govde["aday_kodu"]), alanlar)}
    return {"eslesmeler": benzer_kayitlar(d, alanlar)}


def ayni_olanlar(kayitlar: list[dict], anahtar) -> list[list[dict]]:
    """Aynı anahtarı taşıyan kayıtları gruplar. Tek kayıtlı grup atılır."""
    harita: dict[str, list[dict]] = {}
    for kayit in kayitlar:
        deger = anahtar(kayit)
        if deger:
            harita.setdefault(deger, []).append(kayit)
    return [sorted(grup, key=lambda k: k["kod"]) for grup in harita.values() if len(grup) > 1]


def mukerrer_listesi(b: Baglam) -> dict:
    """Aynı kişi ya da aynı kurum olabilecek kayıt grupları."""
    d = Depo(b)
    kisiler = [
        {
            "kimlik": "kisi-" + "-".join(k["kod"] for k in ayni),
            "kayit_turu": "kisi",
            "neden": "Bu kişilerin e-postası ya da telefonu aynı.",
            "kayitlar": [
                {
                    "kayit_turu": "kisi",
                    "kayit_kodu": k["kod"],
                    "ad": k["ad"],
                    "aciklama": gorunen_ad(d, "kurum", k["kurum_kodu"]) or "Kurumu kayıtlı değil.",
                }
                for k in ayni
            ],
        }
        for ayni in ayni_olanlar(d.kisiler, lambda k: sade(k["eposta"]) or sade(k["telefon"]))
    ]
    kurumlar = [
        {
            "kimlik": "kurum-" + "-".join(k["kod"] for k in ayni),
            "kayit_turu": "kurum",
            "neden": "Bu kurumların adı aynı.",
            "kayitlar": [
                {
                    "kayit_turu": "kurum",
                    "kayit_kodu": k["kod"],
                    "ad": k["ad"],
                    "aciklama": f"{k['sehir']}, {k['sektor']}",
                }
                for k in ayni
            ],
        }
        for ayni in ayni_olanlar(d.kurumlar, lambda k: sade(k["ad"]))
    ]
    return {"gruplar": [*kisiler, *kurumlar]}


def _bos_alanlari_doldur(hedef, kaynak, alanlar: list[str]) -> bool:
    """Hedefte boş olan alan kaynaktan doldurulur. Dolu alan değişmez."""
    degisti = False
    for alan in alanlar:
        if not hedef.get(alan) and kaynak.get(alan):
            hedef.set(alan, kaynak.get(alan))
            degisti = True
    return degisti


def _kisiyi_hazirla(kaynak, hedef) -> None:
    degisti = _bos_alanlari_doldur(hedef, kaynak, ["designation", "company_name", "sp_sahip"])
    if not hedef.email_ids and kaynak.email_ids:
        hedef.append("email_ids", {"email_id": kaynak.email_ids[0].email_id, "is_primary": 1})
        degisti = True
    if not hedef.phone_nos and kaynak.phone_nos:
        for satir in kaynak.phone_nos:
            hedef.append(
                "phone_nos",
                {
                    "phone": satir.phone,
                    "is_primary_phone": satir.is_primary_phone,
                    "is_primary_mobile_no": satir.is_primary_mobile_no,
                },
            )
        degisti = True
    if degisti:
        hedef.save()


def _kurumu_hazirla(kaynak, hedef, ekip_kaydi) -> None:
    degisti = _bos_alanlari_doldur(hedef, kaynak, ["industry", "sp_sehir", "sp_sahip", "website", "sp_ust_kurum"])
    # Hedef kaynağa bağlıysa birleşince kendisine bağlanırdı. Bu bağ kaldırılır.
    if hedef.get("sp_ust_kurum") in (kaynak.name, hedef.name):
        hedef.sp_ust_kurum = None
        degisti = True
    if degisti:
        hedef.save()
    # Kişinin kurumu bağlantı alanı değildir, düz metindir. Bu yüzden kişiler ayrıca taşınır.
    kisiler = frappe.get_list("Contact", filters={"company_name": kaynak.name}, pluck="name", limit=5000)
    for ad in kisiler:
        kisi = frappe.get_doc("Contact", ad)
        kisi.company_name = hedef.name
        # Ağ lideri ekibindeki üyenin kişisini de taşır. Gerekçe `kilitli_belge` açıklamasındadır.
        kisi.flags.ignore_permissions = ekip_kaydi(kisi.get("sp_sahip") or kisi.owner)
        kisi.save()


def birlestir(b: Baglam, govde) -> dict:
    yazma_izni(b, "birlestir")
    govde = nesne(govde)
    tur = govde.get("kayit_turu")
    kaynak_kodu = govde.get("kaynak_kodu")
    hedef_kodu = govde.get("hedef_kodu")
    if (
        tur not in ("kisi", "kurum")
        or not isinstance(kaynak_kodu, str)
        or not isinstance(hedef_kodu, str)
        or kaynak_kodu == hedef_kodu
    ):
        raise ApiHatasi(400, "birlestirme-gecersiz", "Birleştirilecek iki ayrı kaydı gönderin.")
    d = Depo(b)
    kaynak_kaydi = d.bul(tur, kaynak_kodu)
    hedef_kaydi = d.bul(tur, hedef_kodu)
    if not kaynak_kaydi or not hedef_kaydi:
        raise kayit_yok()
    tablo = TABLOLAR[tur]
    kaynak = frappe.get_doc(tablo, kaynak_kaydi["_ad"], for_update=True)
    hedef = frappe.get_doc(tablo, hedef_kaydi["_ad"], for_update=True)
    ekip_kaydi = d.kisi_rehberi.ekip_kaydi
    for belge, kayit in ((kaynak, kaynak_kaydi), (hedef, hedef_kaydi)):
        if ekip_kaydi(kayit["_sahip"]):
            # Ağ lideri ekibindeki üyenin kaydını birleştirebilir. Gerekçe `kilitli_belge` açıklamasındadır.
            belge.flags.ignore_permissions = True
        else:
            belge.check_permission("write")
    ekipten = ekip_kaydi(kaynak_kaydi["_sahip"]) or ekip_kaydi(hedef_kaydi["_sahip"])
    if tur == "kisi":
        _kisiyi_hazirla(kaynak, hedef)
    else:
        _kurumu_hazirla(kaynak, hedef, ekip_kaydi)
    # Frappe bağlantı alanlarını ve dinamik bağlantıları hedefe çevirir, sonra kaynağı siler.
    # Notlar, görevler, fırsatlar, olaylar ve süre kayıtları böyle taşınır.
    #
    # Frappe `Contact` tablosunda satış kullanıcısına silme izni vermez. Birleştirme kaynağı siler.
    # Sözleşme, sorumlusu olduğu iki kişiyi birleştirme hakkını ortağa verir.
    # Bu yüzden yalnız kişi birleştirmesinde Frappe'nin silme izni denetimi atlanır.
    # İki kayıt da depodan gelir, yani kullanıcı ikisinin de sorumlusudur.
    # İki kayıtta yazma izni de yukarıda denetlendi. Olağan kurum birleştirmesinde izin atlanmaz.
    #
    # Kayıtlardan biri ağ liderinin ekibindeki üyenin kaydıysa izin kurumda da atlanır.
    # Frappe CRM lidere üyenin kaydında yazma ve silme izni vermeyebilir. Sözleşme verir.
    # Kapsamı depo kurar. Gerekçe `kilitli_belge` açıklamasındadır.
    rename_doc(
        doctype=tablo,
        old=kaynak.name,
        new=hedef.name,
        merge=True,
        show_alert=False,
        ignore_permissions=tablo == "Contact" or ekipten,
    )
    denetim.denetim_yaz(
        b,
        "birlestirme",
        f"iki {'kişi' if tur == 'kisi' else 'kurum'} kaydını “{hedef_kaydi['ad']}” adlı kayıtta birleştirdi.",
        {"kod": hedef_kodu, "ad": hedef_kaydi["ad"]},
    )
    return {"kayit_turu": tur, "kayit_kodu": hedef_kodu}

