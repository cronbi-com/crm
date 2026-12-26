"""Formla yeni kişi ve yeni kurum ekleme.

Aday `kayitlar.aday_ekle` ile eklenir. Bu modül kişiyi ve kurumu aynı kurallarla ekler:
şema doğrulanır, benzer kayıt sorulur, geçmişe ve denetim kaydına yazılır.
Kaydı açan işlevler dosyadan içe aktarmayla ortaktır.
"""

from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.crm import aday_duzenle
from sales_partner_core.crm.bildirim import bildirim_ekle
from sales_partner_core.crm.denetim import denetim_yaz
from sales_partner_core.crm.depo import Depo, sade
from sales_partner_core.crm.kayitlar import (
    benzer_kayitlar,
    bul_ya_da_404,
    formu_dogrula,
    kisi_getir,
    kurum_getir,
    metin,
    nesne,
    secilen_temsilci,
)
from sales_partner_core.crm.yetki import yazma_izni


def benzer_kisiler(d: Depo, alanlar: dict) -> list[dict]:
    """Aynı e-postalı ya da telefonlu aday ve kişiler. Aynı kurumdaki aynı adlı kişi de benzerdir."""
    bulunan = benzer_kayitlar(d, alanlar)
    kodlar = {k["kayit_kodu"] for k in bulunan}
    ad, kurum = sade(metin(alanlar.get("ad"))), metin(alanlar.get("kurum_kodu"))
    adas = [
        {"kayit_turu": "kisi", "kayit_kodu": k["kod"], "ad": k["ad"], "aciklama": "Kişiler listesinde kayıtlı."}
        for k in d.kisiler
        if ad and k["kod"] not in kodlar and sade(k["ad"]) == ad and (k["kurum_kodu"] or None) == kurum
    ]
    return [*bulunan, *adas]


def benzer_kurumlar(d: Depo, alanlar: dict) -> list[dict]:
    """Aynı adlı kurumlar. Büyük küçük harf ve boşluk farkı yok sayılır."""
    ad = sade(metin(alanlar.get("ad")))
    return [
        {"kayit_turu": "kurum", "kayit_kodu": k["kod"], "ad": k["ad"], "aciklama": f"{k['sehir']}, {k['sektor']}"}
        for k in d.kurumlar
        if ad and sade(k["ad"]) == ad
    ]


BENZERLER = {"aday": benzer_kayitlar, "kisi": benzer_kisiler, "kurum": benzer_kurumlar}


def mukerrer_denetimi(b: Baglam, govde) -> dict:
    """Yeni kayda benzeyen kayıtlar. `kayit_turu` verilmezse adaya benzeyenler aranır.

    `aday_kodu` düzenlenen adaydır. O zaman yalnız değişen telefon ve e-posta aranır.
    """
    govde = nesne(govde)
    tur = govde.get("kayit_turu", "aday")
    if not isinstance(tur, str) or tur not in BENZERLER:
        raise ApiHatasi(400, "tur-gecersiz", "Kayıt türü aday, kisi ya da kurum olmalı.")
    d, alanlar = Depo(b), nesne(govde.get("alanlar"))
    if govde.get("aday_kodu") is not None:
        return {"eslesmeler": aday_duzenle.benzerler(d, bul_ya_da_404(d, "aday", govde["aday_kodu"]), alanlar)}
    return {"eslesmeler": BENZERLER[tur](d, alanlar)}


def _hazirla(b: Baglam, tur: str, govde) -> tuple[Depo, dict, str]:
    """İzni, formu ve benzer kaydı denetler. Kaydın sahibini de döner."""
    yazma_izni(b, "kayit")
    govde = nesne(govde)
    d = Depo(b)
    alanlar = formu_dogrula(d, tur, govde.get("alanlar"))
    if govde.get("mukerrer_onayi") is not True and BENZERLER[tur](d, alanlar):
        raise ApiHatasi(409, "mukerrer", "Benzer bir kayıt var. Önce o kaydı inceleyin.")
    return d, alanlar, secilen_temsilci(d, alanlar) or b.kullanici


def kisi_ekle(b: Baglam, govde) -> dict:
    """Yeni kişi ekler. Alanlar "kisi" formunun şemasına uyar."""
    from sales_partner_core.crm.aktarim import kisi_ac

    d, alanlar, sahip = _hazirla(b, "kisi", govde)
    kurum = d.bul("kurum", alanlar["kurum_kodu"]) if alanlar.get("kurum_kodu") else None
    belge = kisi_ac(d, {**alanlar, "_kurum": kurum["_ad"] if kurum else None}, sahip)
    denetim_yaz(b, "kayit-ekleme", f"“{alanlar['ad']}” adlı kişi kaydını ekledi.", {"kod": belge.sp_kod, "ad": alanlar["ad"]})
    bildirim_ekle(b, sahip, "atama", f"{b.ad} “{alanlar['ad']}” adlı kişiyi sizin adınıza kaydetti.", "kisi", belge.sp_kod)
    return kisi_getir(b, belge.sp_kod)


def kurum_ekle(b: Baglam, govde) -> dict:
    """Yeni kurum ekler. Alanlar "kurum" formunun şemasına uyar."""
    from sales_partner_core.crm.aktarim import kurum_ac

    d, alanlar, sahip = _hazirla(b, "kurum", govde)
    belge = kurum_ac(d, alanlar, sahip)
    if not belge:
        raise ApiHatasi(409, "kurum-adi-dolu", "Bu kurum adı kullanılıyor. Kurum adını değiştirin.")
    denetim_yaz(b, "kayit-ekleme", f"“{alanlar['ad']}” adlı kurum kaydını ekledi.", {"kod": belge.sp_kod, "ad": alanlar["ad"]})
    bildirim_ekle(b, sahip, "atama", f"{b.ad} “{alanlar['ad']}” adlı kurumu sizin adınıza kaydetti.", "kurum", belge.sp_kod)
    return kurum_getir(b, belge.sp_kod)
