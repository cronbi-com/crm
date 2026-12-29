"""CRM denetim kaydı: kim, ne zaman, ne yaptı ve hangi kayıtta.

Kural ön yüzün örnek API'sindeki kuraldır. Kaynak: `crm.ts` içindeki `denetimYaz` ve `crmYonetim.ts`.
Her yazma ucu işi bitince `denetim_yaz` işlevini çağırır. Satır `SP CRM Denetim` tablosuna eklenir.
Satır değiştirilemez ve silinemez. Denetim kaydını yalnız işletme sahibi görür.

Satır, işle aynı işlemde yazılır. İş geri alınırsa satır da geri alınır.
"""

import datetime
import math
import re

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.bicim import json_kaydi
from sales_partner_core.crm import denetim_degerleri
from sales_partner_core.crm.depo import simdi, tr_anahtar
from sales_partner_core.crm.sabitler import DENETIM_EYLEM_ADLARI
from sales_partner_core.crm.yetki import Kisiler, sahip_baglami

TABLO = "SP CRM Denetim"
SAYFA_BOYUTU = 10
# Sözleşmedeki zaman İstanbul saatiyle yazılır. Örnek: 2026-11-18T09:00:00+03:00.
SAAT_FARKI = "+03:00"
GUN_DESENI = re.compile(r"\d{4}-\d{2}-\d{2}", re.ASCII)
# Yapay zekâ isteğinin satırındaki ek alanlar. Öteki satırlarda boştur.
YAPAY_ZEKA_ALANLARI = ("kayit_turu", "yz_ozellik", "yz_kaynak", "yz_neden", "yz_saglayici", "yz_model", "yz_girdi_belirtec", "yz_cikti_belirtec")


def denetim_yaz(
    b: Baglam,
    eylem: str,
    ne: str,
    kayit: dict | None = None,
    ek: dict | None = None,
    degisiklikler: list[dict] | None = None,
    eski_eylem: str | None = None,
) -> None:
    """Denetim kaydına bir satır yazar.

    `ne` cümlenin kişiden sonraki kısmıdır. Örnek: `“Ayşe Korkmaz” adlı aday kaydını ekledi.`
    `kayit` bağlı kaydın kodunu ve adını taşır: `{"kod": ..., "ad": ...}`.
    `ek` satırın öteki alanlarıdır. Yapay zekâ isteği bu alanları yazar: `yapay_zeka/denetim.py`.
    `degisiklikler` değişen alanların eski ve yeni değeridir. Listeyi `denetim_degerleri.py` işlevleri kurar.
    Ayar değişikliğinde, parolada ve bağlantı anahtarında değer verilmez.
    `eski_eylem` tür sitede henüz yoksa yazılır. Yayından sonra `bench migrate` çalışmadıysa yeni tür satırı durdururdu.
    """
    if eylem not in DENETIM_EYLEM_ADLARI:
        raise ValueError(f"Tanınmayan denetim eylemi: {eylem}")
    if eski_eylem and eylem not in (frappe.get_meta(TABLO).get_options("eylem") or "").split("\n"):
        eylem = eski_eylem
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
            "degisiklikler": json_kaydi(denetim_degerleri.sinirla(degisiklikler)) if degisiklikler else None,
            **(ek or {}),
        }
        # `SP CRM Denetim` iç tablodur. Satırı sunucu yazar. Kullanıcıların tabloda yazma izni yoktur.
    ).insert(ignore_permissions=True)


def zaman_metni(zaman) -> str:
    return f"{frappe.utils.get_datetime(zaman).replace(microsecond=0).isoformat()}{SAAT_FARKI}"


def denetim_satiri(s, yapay_zeka: dict | None = None, baglanti: dict | None = None) -> dict:
    """Satırın yanıttaki hâli. `yapay_zeka` yalnız yapay zekâ isteğinin satırında doludur.

    `kayit_baglantisi` bugün açılabilen kaydı gösterir. Kayıt silindiyse ya da görülemiyorsa boştur.
    """
    return {
        "kod": s.name,
        "zaman": zaman_metni(s.zaman),
        "yapan_adi": s.yapan_adi,
        "eylem": s.eylem,
        # Kod eski sürüme dönerse tabloda tanınmayan tür kalabilir. O satır listeyi durdurmaz, türün kodu yazar.
        "eylem_adi": DENETIM_EYLEM_ADLARI.get(s.eylem, s.eylem),
        "cumle": s.cumle,
        "kayit_kodu": s.kayit_kodu or None,
        "kayit_adi": s.kayit_adi or None,
        "kayit_baglantisi": baglanti,
        "degisiklikler": denetim_degerleri.oku(s.get("degisiklikler")),
        "yapay_zeka": yapay_zeka,
    }


def _gun_oku(deger: str | None) -> datetime.date | None:
    """Süzgecin günü: `2026-11-18`. Boş değer süzgeç yok demektir. Başka biçim 400 verir."""
    if not deger:
        return None
    try:
        gun = datetime.date.fromisoformat(deger) if GUN_DESENI.fullmatch(deger) else None
    except ValueError:
        gun = None
    if gun is None:
        raise ApiHatasi(400, "tarih-gecersiz", "Tarihi takvimden yeniden seçin.")
    return gun


def _gun_suzgeci(ilk_gun: str | None, son_gun: str | None) -> list:
    """Seçilen günlerin zaman koşulları. İki uç da süzgece dahildir. Gün seçilmediyse liste boştur.

    Bitiş, son günün gece yarısıdır. Böylece son günün bütün saatleri gelir ve `zaman` dizini kullanılır.
    """
    ilk, son = _gun_oku(ilk_gun), _gun_oku(son_gun)
    if ilk and son and ilk > son:
        raise ApiHatasi(400, "tarih-araligi", "İlk gün, son günden sonra olamaz. Günleri yeniden seçin.")
    kosullar = []
    if ilk:
        kosullar.append([TABLO, "zaman", ">=", f"{ilk} 00:00:00"])
    if son:
        # 9999 yılının son gününden sonrası yoktur. O durumda bitiş koşulu gerekmez.
        if son < datetime.date.max:
            kosullar.append([TABLO, "zaman", "<", f"{son + datetime.timedelta(days=1)} 00:00:00"])
    return kosullar


def denetim_listesi(
    b: Baglam, eylem: str | None, kullanici: str | None, sayfa: str | None, ilk_gun: str | None = None, son_gun: str | None = None
) -> dict:
    """Denetim kaydını süzer ve sayfalar. Yeni satır önce gelir. Yalnız işletme sahibi görür."""
    sahip_baglami(b)
    if eylem is not None and eylem not in DENETIM_EYLEM_ADLARI:
        raise ApiHatasi(400, "eylem-gecersiz", "İşlem türü listedeki türlerden biri olmalı.")
    gunler = _gun_suzgeci(ilk_gun, son_gun)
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
    # Aynı alana iki koşul gerektiği için süzgeç listeye çevrilir.
    kosullar = [*([TABLO, alan, "=", deger] for alan, deger in suzgec.items()), *gunler]
    toplam = frappe.db.count(TABLO, kosullar)
    sayfa_sayisi = max(1, math.ceil(toplam / SAYFA_BOYUTU))
    istenen = int(sayfa) if isinstance(sayfa, str) and sayfa.isdigit() and int(sayfa) > 0 else 1
    simdiki = min(sayfa_sayisi, istenen)
    # Yayından sonra `bench migrate` çalışmadıysa sütun yoktur. Liste o zaman da açılır.
    deger_alani = ["degisiklikler"] if frappe.get_meta(TABLO).has_field("degisiklikler") else []
    satirlar = frappe.get_all(
        TABLO,
        filters=kosullar,
        fields=["name", "zaman", "yapan_adi", "eylem", "cumle", "kayit_kodu", "kayit_adi", *deger_alani, *YAPAY_ZEKA_ALANLARI],
        order_by="zaman desc, creation desc, name desc",
        limit_start=(simdiki - 1) * SAYFA_BOYUTU,
        limit=SAYFA_BOYUTU,
    )
    # Yapay zekâ isteğinin alanlarını o katman kurar. İçe aktarma burada yapılır: o katman bu dosyayı içe aktarır.
    from sales_partner_core.crm.denetim_baglantisi import kayit_baglantilari
    from sales_partner_core.yapay_zeka.denetim import satir_gorunumleri

    return {
        "kayitlar": [
            denetim_satiri(*parca)
            for parca in zip(
                satirlar, satir_gorunumleri(satirlar, b.kullanici), kayit_baglantilari(b, [s.kayit_kodu for s in satirlar])
            )
        ],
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
