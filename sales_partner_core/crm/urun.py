"""Ürün kataloğu: ürünleri listeler, ekler, düzenler, kapatır ve açar.

Kural ön yüzün örnek API'sindeki kuraldır. Kaynak: `crmUrun.ts`.
- Oturumu açık her kullanıcı kataloğu okur. Kapalı ürün de listededir.
- Ürünü yalnız işletme sahibi ve operasyon rolü ekler ve değiştirir. İzin `/crm/izinler` ucundadır.
- Teklifte kullanılan ürün silinmez, kapatılır. Kapalı ürün yeni teklifte seçilemez.
- Hiçbir teklifte kullanılmayan ürünü silme ucu siler: `silme.py`. Silinen ürünün kodu başka ürüne verilmez.
- Kayıtlı teklif ürünün o günkü adını, fiyatını ve özelliklerini saklar. Ürün değişince teklif değişmez.

Ürünler Frappe CRM'in `CRM Product` tablosundadır. Fiyatlar Türk lirasıdır ve KDV hariçtir.
KDV yüzdesi `sp_kdv_yuzdesi`, özellikler `sp_ozellikler` alanındadır. Her satır bir özelliktir.
Sözleşmedeki `etkin`, kaydın `disabled` alanının tersidir. Sözleşmedeki `surum`, kaydın `modified` değeridir.

Katalog projeye aittir. Ürünün projesi `sp_proje` alanındadır. Proje oturumdan gelir, istekten gelmez.
- Her proje yalnız kendi ürünlerini görür, değiştirir ve teklife ekler.
- Başka projenin ürün kodu bilinmeyen kod sayılır: düzenleme 404 döner, teklif kalemi reddedilir.
- Ad denetimi projenin içinde yapılır. İki proje aynı adla ürün açabilir.
- Projesi yazılmamış ürün sitenin varsayılan projesine aittir. Bu ürün Frappe CRM ekranından eklenmiştir.
- Aynı kural Frappe'nin kendi yollarında da geçerlidir: liste sorgusu ve tek kayıt izni projeye bakar.
  Kancalar `crm/proje_izni.py` dosyasındadır. O kancalar yalnız profili olan kullanıcıda çalışır.
"""

import re

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok
from sales_partner_core.bicim import kucuk, kurussuz_tutar_metni
from sales_partner_core.crm import denetim, silme_deposu
from sales_partner_core.crm.denetim_degerleri import fark, form_farklari
from sales_partner_core.crm.kayitlar import nesne, surum_eski
from sales_partner_core.crm.sabitler import OKUMA_SINIRI
from sales_partner_core.crm.sema import form_semasi, semayla_dogrula
from sales_partner_core.crm.yetki import izinler, projesinde

TABLO = "CRM Product"
KOD_ONEKI = "URN"
EN_COK_OZELLIK = 30
OZELLIK_EN_UZUN = 120
_KOD = re.compile(r"^URN-(\d+)$")


def yonetemez() -> ApiHatasi:
    return ApiHatasi(403, "urun-yonetemez", "Ürünleri yalnız işletme sahibi ve operasyon ekibi değiştirebilir.")


def ad_var() -> ApiHatasi:
    return ApiHatasi(409, "ad-var", "Bu adla bir ürün zaten var.")


def yuzde_metni(oran: float) -> str:
    """Oranı yüzde olarak yazar: 0.2 için "20", 0.085 için "8,5"."""
    return f"{round(oran * 10_000) / 100:g}".replace(".", ",")


def ozellik_listesi(metin) -> list[str]:
    """Saklanan çok satırlı metni özellik listesine çevirir."""
    return [satir.strip() for satir in (metin or "").splitlines() if satir.strip()]


def ozellikleri_oku(metin) -> list[str]:
    """Formdaki çok satırlı metni özellik listesine çevirir. Boş ve yinelenen satır atılır."""
    ozellikler: list[str] = []
    for ad in ozellik_listesi(metin if isinstance(metin, str) else ""):
        if all(kucuk(x) != kucuk(ad) for x in ozellikler):
            ozellikler.append(ad)
    if len(ozellikler) > EN_COK_OZELLIK or any(len(ad) > OZELLIK_EN_UZUN for ad in ozellikler):
        raise ApiHatasi(
            400,
            "ozellik-cok",
            f"En çok {EN_COK_OZELLIK} özellik yazın. Bir özellik en çok {OZELLIK_EN_UZUN} harf olabilir.",
        )
    return ozellikler


ALANLAR = [
    "name", "product_name", "standard_rate", "sp_kdv_yuzdesi", "sp_ozellikler", "disabled", "modified", "sp_proje",
]


def urunler(proje: str | None) -> list[dict]:
    """Projenin kataloğundaki bütün ürünler. Kapalı ürün de listededir. Başka projenin ürünü listede yoktur."""
    if not proje:
        return []
    satirlar = frappe.get_list(TABLO, fields=ALANLAR, order_by="name asc", limit=OKUMA_SINIRI)
    return [
        {
            "kod": s.name,
            "ad": s.product_name or s.name,
            "birim_fiyat": float(s.standard_rate or 0),
            "kdv_orani": float(s.sp_kdv_yuzdesi or 0) / 100,
            "ozellikler": ozellik_listesi(s.sp_ozellikler),
            "etkin": not s.disabled,
            "surum": str(s.modified),
        }
        for s in satirlar
        if projesinde(s.sp_proje, proje)
    ]


def acik_urunler(proje: str | None) -> list[dict]:
    """Projenin yeni teklifte seçilebilen ürünleri."""
    return [u for u in urunler(proje) if u["etkin"]]


def urun_secenekleri(proje: str | None) -> list[dict]:
    return [{"kod": u["kod"], "ad": u["ad"]} for u in acik_urunler(proje)]


def _sayi(deger: float) -> float | int:
    """Tam sayıyı ondalıksız verir. Form değeri 30000,0 yerine 30000 olur."""
    return int(deger) if float(deger).is_integer() else deger


def urun_satiri(u: dict) -> dict:
    return {
        **u,
        "cumle": f"Birim fiyatı {kurussuz_tutar_metni(u['birim_fiyat'])}. "
        f"Fiyata yüzde {yuzde_metni(u['kdv_orani'])} KDV eklenir.",
        "form_degerleri": {
            "ad": u["ad"],
            "birim_fiyat": _sayi(u["birim_fiyat"]),
            "kdv_yuzdesi": _sayi(round(u["kdv_orani"] * 10_000) / 100),
            **({"ozellikler": "\n".join(u["ozellikler"])} if u["ozellikler"] else {}),
        },
    }


def urun_listesi(b: Baglam) -> dict:
    liste = urunler(b.proje)
    acik = len([u for u in liste if u["etkin"]])
    return {
        "urunler": [urun_satiri(u) for u in liste],
        "cumle": "Katalogda açık ürün yok." if acik == 0 else f"Katalogda {acik} ürün açık.",
    }


def _yonetici(b: Baglam) -> None:
    """İzin her istekte yeniden denetlenir."""
    if not izinler(b)["urun_yonetebilir"]:
        raise yonetemez()


def _alanlari_oku(alanlar) -> dict:
    """Formu doğrular ve ürünün alanlarını verir."""
    sonuc, mesaj = semayla_dogrula(form_semasi("urun", {}), nesne(alanlar))
    if mesaj:
        raise ApiHatasi(400, "alan-gecersiz", mesaj)
    return {
        "ad": str(sonuc["ad"]),
        "birim_fiyat": float(sonuc["birim_fiyat"]),
        "kdv_yuzdesi": float(sonuc["kdv_yuzdesi"]),
        "ozellikler": ozellikleri_oku(sonuc.get("ozellikler")),
    }


def _ad_bos_olmali(proje: str, ad: str, haric: str | None = None) -> None:
    """Projede aynı adla başka ürün varsa 409 verir. Karşılaştırma Türkçe kurala göre büyük küçük harfe bakmaz.

    Başka projenin ürün adı denetime girmez. Böylece yanıt öteki projenin kataloğunu ele vermez.
    """
    if any(u["kod"] != haric and kucuk(u["ad"]) == kucuk(ad) for u in urunler(proje)):
        raise ad_var()


def _sonraki_kod(proje: str) -> str:
    """Sıradaki ürün kodu. Örnek: URN-0009. Sayım projenin en büyük numarasından sürer.

    Kod kaydın adıdır ve sitede tektir. Sıradaki numarayı başka proje almışsa bir sonraki boş numara verilir.
    """
    # Sistem işi: yalnız kodlar ve projeleri okunur. Kullanıcıya yalnız yeni ürünün kodu döner.
    satirlar = frappe.get_all(TABLO, fields=["name", "sp_proje"], limit=OKUMA_SINIRI)
    # Silinen ürün geri alınabilir. Kodu dolu sayılır.
    silinenler = silme_deposu.silinenleri_oku({"tur": "urunler"}, ["kod", "proje"])
    dolu = {s.name for s in satirlar} | {s.kod for s in silinenler}
    kodlar = [s.name for s in satirlar if projesinde(s.sp_proje, proje)] + [s.kod for s in silinenler if s.proje == proje]
    kendi = [int(e.group(1)) for kod in kodlar if (e := _KOD.match(kod))]
    numara = max(kendi, default=0) + 1
    while f"{KOD_ONEKI}-{numara:04d}" in dolu:
        numara += 1
    return f"{KOD_ONEKI}-{numara:04d}"


def _doldur(belge, alanlar: dict) -> None:
    belge.product_name = alanlar["ad"]
    belge.standard_rate = alanlar["birim_fiyat"]
    belge.sp_kdv_yuzdesi = alanlar["kdv_yuzdesi"]
    belge.sp_ozellikler = "\n".join(alanlar["ozellikler"]) or None


def _satir(b: Baglam, kod: str) -> dict:
    return urun_satiri(next(u for u in urunler(b.proje) if u["kod"] == kod))


def urun_ekle(b: Baglam, govde) -> dict:
    _yonetici(b)
    alanlar = _alanlari_oku(nesne(govde).get("alanlar"))
    _ad_bos_olmali(b.proje, alanlar["ad"])
    belge = frappe.new_doc(TABLO)
    belge.product_code = _sonraki_kod(b.proje)
    # Proje oturumdan gelir. İstek gövdesindeki proje değeri okunmaz.
    belge.sp_proje = b.proje
    _doldur(belge, alanlar)
    # Frappe CRM'in kendi izni de denetlenir. Yönetim ekibinin `Sales Manager` rolü ürün ekleyebilir.
    belge.insert()
    denetim.denetim_yaz(b, "ayar", f"“{alanlar['ad']}” adlı ürünü kataloğa ekledi.")
    return _satir(b, belge.name)


def urun_guncelle(b: Baglam, kod: str, govde) -> dict:
    _yonetici(b)
    # Liste yalnız çağıranın projesinin ürünlerini taşır. Başka projenin ürünü bulunamaz.
    eski = next((u for u in urunler(b.proje) if u["kod"] == kod), None)
    if not eski:
        raise kayit_yok()
    govde = nesne(govde)
    etkin = govde.get("etkin")
    if "alanlar" not in govde and not isinstance(etkin, bool):
        raise ApiHatasi(400, "alan-eksik", "Değişecek bilgiyi gönderin.")
    alanlar = _alanlari_oku(govde["alanlar"]) if "alanlar" in govde else None
    if alanlar:
        _ad_bos_olmali(b.proje, alanlar["ad"], haric=kod)
    belge = frappe.get_doc(TABLO, kod, for_update=True)
    belge.check_permission("write")
    if govde.get("surum") != str(belge.modified):
        raise surum_eski()
    if alanlar:
        _doldur(belge, alanlar)
    if isinstance(etkin, bool):
        belge.disabled = 0 if etkin else 1
    belge.save()
    yapilan = "değiştirdi"
    if not alanlar:
        yapilan = "kapattı" if belge.disabled else "açtı"
    farklar = []
    if alanlar:
        yeni = {**alanlar, "ozellikler": "\n".join(alanlar["ozellikler"])}
        farklar = form_farklari(form_semasi("urun", {})["properties"], urun_satiri(eski)["form_degerleri"], yeni)
    farklar += fark("Ürünün durumu", *("Açık" if acik else "Kapalı" for acik in (eski["etkin"], not belge.disabled)))
    denetim.denetim_yaz(b, "ayar", f"“{belge.product_name}” adlı ürünü {yapilan}.", degisiklikler=farklar)
    return _satir(b, kod)
