"""Teklif kararının geçmişi ve gerekçeli düzeltmesi.

Kural:
- Kabul ve ret kararını teklifi gören her rol yazar. Kararı yalnız yönetim düzeltir: sahip, operasyon ve muhasebe.
  "Aramayın" diyen müşterinin kaydını da yalnız yönetim yeniden açar. Aynı rol sınırı kullanılır.
- Düzeltmede gerekçe zorunludur. Eski karar ve gerekçe fırsatın geçmişinde ve denetim kaydında kalır.
- Müşterinin web sayfasından verdiği onay düzeltilmez. Koşul değişirse teklif kopyalanır.
- Seçenekli teklif kabule dönerken paket yeniden seçilir. Kabulden dönen teklifin seçimi silinir.
- Fırsatı kapanan teklifin kararı düzeltilmez. Teklif fırsata işlendiyse hakediş o tutardan hesaplanır.
  Kullanıcı önce fırsatı açar. Fırsatın tutarı ve aşaması kendiliğinden değişmez.
"""

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.crm import bildirim, denetim
from sales_partner_core.crm.depo import Depo, gun
from sales_partner_core.crm.sabitler import OKUMA_SINIRI, TEKLIF_DURUM_ADLARI
from sales_partner_core.crm.yetki import YAZMA_YASAKLARI, yazma_izni

IS = "teklif-karari-duzelt"
OLAY = "teklif-karari"
DUZELTME = "duzeltme"
KARARLAR = ("kabul", "red")
# Verilen karar -> düzeltmede seçilebilen durumlar.
SECENEKLER = {"kabul": ("gonderildi", "red"), "red": ("gonderildi", "kabul")}
GEREKCE_EN_KISA, GEREKCE_EN_UZUN = 5, 500
DUZELTILIR = "Karar yanlışsa gerekçe yazın ve kararı düzeltin. Fırsatın tutarı ve aşaması kendiliğinden değişmez."
MUSTERI_ONAYLADI = (
    "Müşteri bu teklifi web sayfasından kendisi onayladı. Bu karar düzeltilmez. Koşullar değiştiyse teklifi kopyalayın."
)
FIRSAT_KAPALI = "Bu teklifin fırsatı kapandı. Önce fırsatı açık bir aşamaya taşıyın. Sonra kararı düzeltin."


def karar_cumlesi(ek: str, siz: bool, ad: str) -> str:
    """Fırsatın geçmişindeki cümle. `ek` teklifin kodunu ve kararı taşır."""
    kod, _, kalan = ek.partition(":")
    duzeltme = kalan.startswith(DUZELTME)
    durum = TEKLIF_DURUM_ADLARI.get(kalan.rpartition(":")[2], "")
    if duzeltme:
        return f"{kod} numaralı teklifin kararını {'düzelttiniz' if siz else f'{ad} düzeltti'}. Yeni durum “{durum}”."
    if siz:
        return f"{kod} numaralı teklifi “{durum}” yaptınız."
    return f"{ad} {kod} numaralı teklifi “{durum}” yaptı."


def olay(kod: str, durum: str, gerekce: str | None = None) -> dict:
    return {"tur": OLAY, "ek": f"{kod}:{f'{DUZELTME}:' if gerekce else ''}{durum}", "ozet": gerekce}


def karar_bilgileri(d: Depo, satirlar: list[dict], kapali: set[str]) -> dict[str, dict]:
    """Karara bağlanan ya da kararı düzeltilen tekliflerin düzeltme bilgisi ve geçmişi.

    `satirlar` teklif satırlarıdır: `name`, `firsat`, `durum`. Çağıran, teklifleri görme kuralından geçirmiştir.
    `kapali` kapalı fırsatların adlarıdır.
    """
    adlar = [s.name for s in satirlar]
    onaylilar = set(
        # İç tablo. Süzgeç yalnız görülen teklifleri taşır.
        frappe.get_all(
            "SP CRM Teklif Baglantisi",
            filters={"teklif": ("in", adlar), "onay_zamani": ("is", "set")},
            pluck="teklif",
            limit=OKUMA_SINIRI,
        )
    )
    gecmis: dict[str, list[dict]] = {}
    for h in frappe.get_all(
        "SP CRM Hareket",
        filters={"belge_turu": "CRM Deal", "belge_adi": ("in", list({s.firsat for s in satirlar})), "tur": OLAY},
        fields=["name", "ek", "ozet", "yapan", "tarih"],
        order_by="creation desc, name desc",
        limit=OKUMA_SINIRI,
    ):
        gecmis.setdefault(h.ek.partition(":")[0], []).append(
            {
                "kod": h.name,
                "cumle": karar_cumlesi(h.ek, h.yapan == d.b.kullanici, d.kisi_rehberi.ad(h.yapan)),
                "gerekce": h.ozet or None,
                "tarih": gun(h.tarih),
            }
        )
    return {
        s.name: {
            "karar_duzeltme": _duzeltme(d.b, s.durum, s.name in onaylilar, s.firsat in kapali),
            "karar_gecmisi": gecmis.get(s.name, []),
        }
        for s in satirlar
    }


def _duzeltme(b: Baglam, durum: str, musteri_onayladi: bool, firsat_kapali: bool) -> dict | None:
    if durum not in KARARLAR:
        return None
    yasak = YAZMA_YASAKLARI.get(b.rol, {}).get(IS)
    if musteri_onayladi:
        engel = MUSTERI_ONAYLADI
    elif yasak:
        engel = yasak[1]
    else:
        engel = FIRSAT_KAPALI if firsat_kapali else None
    return {
        "acik": engel is None,
        "cumle": engel or DUZELTILIR,
        "secenekler": [] if engel else [{"durum": x, "ad": TEKLIF_DURUM_ADLARI[x]} for x in SECENEKLER[durum]],
    }


def karari_duzelt(b: Baglam, kod: str, govde) -> dict:
    """Yanlış yazılan kabul ya da ret kararını gerekçeyle değiştirir."""
    from sales_partner_core.crm.kayitlar import hareket_yaz, nesne, surum_eski
    from sales_partner_core.crm.teklif import _teklif, durum_farklari, paketi_dogrula, secim_cumlesi
    from sales_partner_core.crm.teklif_baglantisi import kabul_alanlari
    from sales_partner_core.crm.teklif_islemleri import _kilitli_teklif

    yazma_izni(b, IS)
    govde = nesne(govde)
    d = Depo(b)
    # Teklifin fırsatı görülemiyorsa bu satır 404 verir.
    _teklif(d, kod)
    gerekce = govde["gerekce"].strip() if isinstance(govde.get("gerekce"), str) else ""
    if len(gerekce) < GEREKCE_EN_KISA:
        raise ApiHatasi(400, "gerekce-gerekli", "Kararı neden düzelttiğinizi yazın.")
    if len(gerekce) > GEREKCE_EN_UZUN:
        raise ApiHatasi(400, "gerekce-uzun", f"Gerekçe en çok {GEREKCE_EN_UZUN} karakter olabilir.")
    belge = _kilitli_teklif(kod, govde.get("surum"))
    # Kilit alındıktan sonra yeniden okunur. Müşteri bu arada teklifi onaylamış olabilir.
    teklif = _teklif(Depo(b), kod)
    if teklif["surum"] != str(belge.modified):
        raise surum_eski()
    duzeltme = teklif["karar_duzeltme"]
    if not duzeltme:
        raise ApiHatasi(409, "karar-yok", "Bu teklifte düzeltilecek bir karar yok.")
    if not duzeltme["acik"]:
        raise ApiHatasi(409, "karar-duzeltilemez", duzeltme["cumle"])
    durum = govde.get("durum")
    if durum not in [s["durum"] for s in duzeltme["secenekler"]]:
        raise ApiHatasi(400, "durum-gecersiz", "Durum listedeki durumlardan biri olmalı.")
    onceki = belge.durum
    paket = paketi_dogrula(belge.sunum, len(belge.kalemler), govde.get("paket")) if durum == "kabul" else 0
    farklar = durum_farklari(belge.kalemler, (onceki, belge.secilen_paket), (durum, paket))
    belge.durum = durum
    belge.secilen_paket = paket
    if durum == "kabul":
        belge.update(kabul_alanlari(b, d, teklif))
    secim = secim_cumlesi(belge.kalemler, paket)
    # İç tablo. Teklifin fırsatı yukarıda `_teklif` içinde yetki denetiminden geçti.
    belge.save(ignore_permissions=True)
    firsat = d.bul("firsat", teklif["firsat_kodu"])
    hareket_yaz(d, "firsat", firsat, olay(kod, durum, gerekce))
    denetim.denetim_yaz(
        b,
        "kayit-degisikligi",
        f"{kod} numaralı teklifin kararını “{TEKLIF_DURUM_ADLARI[onceki]}” iken “{TEKLIF_DURUM_ADLARI[durum]}” yaptı.{secim} Gerekçe: {gerekce}",
        {"kod": kod, "ad": f"{kod} numaralı teklif"},
        degisiklikler=farklar,
    )
    cumle = f"{kod} numaralı teklifin kararı düzeltildi. Yeni durum “{TEKLIF_DURUM_ADLARI[durum]}”.{secim}"
    bildirim.bildirim_ekle(b, firsat["_sahip"], "teklif", cumle, "teklif", kod)
    return _teklif(Depo(b), kod)
