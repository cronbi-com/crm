"""CRM denetim kaydı: kim, ne zaman, ne yaptı ve hangi kayıtta.

Kural ön yüzün örnek API'sindeki kuraldır. Kaynak: `crm.ts` içindeki `denetimYaz` ve `crmYonetim.ts`.
Her yazma ucu işi bitince `denetim_yaz` işlevini çağırır. Satır `SP CRM Denetim` tablosuna eklenir.
Satır değiştirilemez ve silinemez. Denetim kaydını yalnız işletme sahibi görür.

Satır, işle aynı işlemde yazılır. İş geri alınırsa satır da geri alınır.
"""

import math

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.crm.depo import simdi, tr_anahtar
from sales_partner_core.crm.sabitler import DENETIM_EYLEM_ADLARI
from sales_partner_core.crm.yetki import Kisiler, sahip_baglami

TABLO = "SP CRM Denetim"
SAYFA_BOYUTU = 10
# Sözleşmedeki zaman İstanbul saatiyle yazılır. Örnek: 2026-11-18T09:00:00+03:00.
SAAT_FARKI = "+03:00"
# Yapay zekâ isteğinin satırındaki ek alanlar. Öteki satırlarda boştur.
YAPAY_ZEKA_ALANLARI = ("kayit_turu", "yz_ozellik", "yz_kaynak", "yz_neden", "yz_saglayici", "yz_model", "yz_girdi_belirtec", "yz_cikti_belirtec")


def denetim_yaz(b: Baglam, eylem: str, ne: str, kayit: dict | None = None, ek: dict | None = None) -> None:
    """Denetim kaydına bir satır yazar.

    `ne` cümlenin kişiden sonraki kısmıdır. Örnek: `“Ayşe Korkmaz” adlı aday kaydını ekledi.`
    `kayit` bağlı kaydın kodunu ve adını taşır: `{"kod": ..., "ad": ...}`.
    `ek` satırın öteki alanlarıdır. Yapay zekâ isteği bu alanları yazar: `yapay_zeka/denetim.py`.
    """
    if eylem not in DENETIM_EYLEM_ADLARI:
        raise ValueError(f"Tanınmayan denetim eylemi: {eylem}")
    frappe.get_doc(
        {
            "doctype": TABLO,
            "zaman": simdi(),
            "kullanici": b.kullanici,
            "yapan_adi": b.ad,
            "proje": b.proje,
            "eylem": eylem,
            "cumle": f"{b.ad} {ne}",
            "kayit_kodu": kayit["kod"] if kayit else None,
            "kayit_adi": kayit["ad"] if kayit else None,
            **(ek or {}),
        }
        # `SP CRM Denetim` iç tablodur. Satırı sunucu yazar. Kullanıcıların tabloda yazma izni yoktur.
    ).insert(ignore_permissions=True)


def zaman_metni(zaman) -> str:
    return f"{frappe.utils.get_datetime(zaman).replace(microsecond=0).isoformat()}{SAAT_FARKI}"


def denetim_satiri(s, yapay_zeka: dict | None = None) -> dict:
    """Satırın yanıttaki hâli. `yapay_zeka` yalnız yapay zekâ isteğinin satırında doludur."""
    return {
        "kod": s.name,
        "zaman": zaman_metni(s.zaman),
        "yapan_adi": s.yapan_adi,
        "eylem": s.eylem,
        "eylem_adi": DENETIM_EYLEM_ADLARI[s.eylem],
        "cumle": s.cumle,
        "kayit_kodu": s.kayit_kodu or None,
        "kayit_adi": s.kayit_adi or None,
        "yapay_zeka": yapay_zeka,
    }


def denetim_listesi(b: Baglam, eylem: str | None, kullanici: str | None, sayfa: str | None) -> dict:
    """Denetim kaydını süzer ve sayfalar. Yeni satır önce gelir. Yalnız işletme sahibi görür."""
    sahip_baglami(b)
    if eylem is not None and eylem not in DENETIM_EYLEM_ADLARI:
        raise ApiHatasi(400, "eylem-gecersiz", "İşlem türü listedeki türlerden biri olmalı.")
    kisiler = Kisiler(b)
    suzgec: dict = {"proje": b.proje}
    # Sistem işi: `SP CRM Denetim` iç tablodur. Kapsamı proje alanı ve sahip rolü kurar.
    yapanlar = frappe.get_all(
        TABLO, filters=suzgec, fields=["kullanici", "yapan_adi"], group_by="kullanici", order_by="kullanici asc"
    )
    kimlikler = {kisiler.kimlik(s.kullanici): s for s in yapanlar}
    if eylem:
        suzgec["eylem"] = eylem
    if kullanici:
        # Tanınmayan kişi hiçbir satırla eşleşmez.
        suzgec["kullanici"] = kimlikler[kullanici].kullanici if kullanici in kimlikler else ""
    toplam = frappe.db.count(TABLO, suzgec)
    sayfa_sayisi = max(1, math.ceil(toplam / SAYFA_BOYUTU))
    istenen = int(sayfa) if isinstance(sayfa, str) and sayfa.isdigit() and int(sayfa) > 0 else 1
    simdiki = min(sayfa_sayisi, istenen)
    satirlar = frappe.get_all(
        TABLO,
        filters=suzgec,
        fields=["name", "zaman", "yapan_adi", "eylem", "cumle", "kayit_kodu", "kayit_adi", *YAPAY_ZEKA_ALANLARI],
        order_by="zaman desc, creation desc, name desc",
        limit_start=(simdiki - 1) * SAYFA_BOYUTU,
        limit=SAYFA_BOYUTU,
    )
    # Yapay zekâ isteğinin alanlarını o katman kurar. İçe aktarma burada yapılır: o katman bu dosyayı içe aktarır.
    from sales_partner_core.yapay_zeka.denetim import satir_gorunumleri

    return {
        "kayitlar": [denetim_satiri(s, yapay_zeka) for s, yapay_zeka in zip(satirlar, satir_gorunumleri(satirlar, b.kullanici))],
        "toplam": toplam,
        "sayfa": simdiki,
        "sayfa_sayisi": sayfa_sayisi,
        "cumle": "Bu süzgece uyan kayıt yok."
        if toplam == 0
        else f"{toplam} kayıt bulundu. {sayfa_sayisi} sayfanın {simdiki}. sayfasındasınız.",
        "eylemler": [{"kod": kod, "ad": ad} for kod, ad in DENETIM_EYLEM_ADLARI.items()],
        "kullanicilar": sorted(
            ({"kod": kimlik, "ad": s.yapan_adi} for kimlik, s in kimlikler.items()), key=lambda k: tr_anahtar(k["ad"])
        ),
    }
