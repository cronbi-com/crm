"""Olay işleme: satış, müşteri ödemesi ve iade. Saf Python'dur.

Hakediş müşterinin ödemesinden doğar. Kazanılan fırsat tek başına hakediş satırı açmaz.
Fırsat yalnız müşteriyi ve satışı kapatan ortağı kaydeder.

Her iş yeniden çalışınca aynı sonucu verir:
- Aynı kimlikli ödeme ikinci kez eklenmez.
- Açık ayın satırları ödemelerden yeniden hesaplanır. Satır kimlikleri değişmez.
- Kapanan ayın satırları değişmez. Sonradan gelen iade bu aya ters kayıt olarak yazılır.
- İade bekleyen ödeme taleplerini de günceller: `odeme_plani.py`.

Açık ay neden yeniden hesaplanır? Kota oranı ayın bütün cirosuna uygulanır.
Ay içinde yeni bir ödeme gelince ortağın o ayki oranı ve önceki satırları değişebilir.
"""

from __future__ import annotations

from . import kapanis, motor, odeme_plani, sayi
from .gorunum import Gorunum

DEGISMEZ_DURUMLAR = ("on_kapanis", "onayli", "odeme_talebi_acildi")


def ay_acik_mi(g: Gorunum, ay: str) -> bool:
    k = kapanis.kapanis_bul(g, ay)
    return not k or k["durum"] not in DEGISMEZ_DURUMLAR


def satis_isle(depo, musteri: dict) -> dict:
    """Kazanılan satışı müşteri olarak kaydeder. Tanıştırmanın geçerliliğini sunucu hesaplar.

    `musteri` sözleşmedeki `Musteri` alanlarını taşır. Aynı kod yeniden gelirse kayıt güncellenir.
    """
    g = Gorunum(depo, musteri["proje"])
    kayit = {
        "calisan_sayisi": None,
        "odeme_tipi": "aylik",
        "tanistiran_kodu": None,
        "tanistirma_tarihi": None,
        "durum": "aktif",
        "ayrilma_tarihi": None,
        **musteri,
    }
    tanistiran = kayit.get("tanistiran_kodu")
    sure = motor.takip_suresi(g.hesap.kural_seti(tanistiran, kayit["satis_tarihi"])) if tanistiran else None
    kayit["tanistirma_gecerli"] = bool(sure) and motor.tanistirma_gecerli_mi(kayit, sure)
    depo.musteri_yaz(kayit)
    return kayit


def ayi_yeniden_hesapla(depo, proje: str, ay: str) -> list:
    """Açık ayın satırlarını, prim satırlarını ve ödülleri ödemelerden yeniden hesaplar."""
    g = Gorunum(depo, proje)
    satirlar = g.hesap.butun_satirlar(ay=ay)
    depo.hakedis_satirlarini_yenile(proje, ay, satirlar)
    depo.prim_satirlarini_yaz([p for p in g.hesap.prim_satirlari(g.bu_ay) if p["ay"] == ay])
    depo.odulleri_yaz(g.hesap.oduller())
    # Hak kazanma şartı ortağın ilk aylarındaki ciroya bağlıdır. Ciro değişince sonuç da değişebilir.
    for ortak in g.ortak_listesi:
        k1 = g.hesap.hak_kazanma(ortak["kod"])
        if ortak.get("k1_ilk_12_ay") != k1:
            depo.ortak_yaz({**ortak, "k1_ilk_12_ay": k1})
    return satirlar


def odeme_isle(depo, odeme: dict) -> dict:
    """Müşterinin ödemesini kaydeder ve hakedişi hesaplar.

    `odeme` alanları: `id`, `musteri_kodu`, `tarih` ve `tutar`. Tutar Türk lirasıdır.
    Sonuç `{"eklendi": bool, "satirlar": [...]}` biçimindedir. Aynı ödeme ikinci kez gelirse eklenmez.
    """
    musteri = next((m for m in depo.musteriler() if m["kod"] == odeme["musteri_kodu"]), None)
    if not musteri:
        raise ValueError(f"Müşteri yok: {odeme['musteri_kodu']}")
    depo.kilitle(musteri["proje"])
    kayit = {"id": odeme["id"], "musteri_kodu": odeme["musteri_kodu"], "tarih": odeme["tarih"], "tutar": odeme["tutar"], "iade": False}
    if not depo.odeme_ekle(kayit):
        return {"eklendi": False, "satirlar": []}
    proje, ay = musteri["proje"], kayit["tarih"][:7]
    g = Gorunum(depo, proje)
    if ay_acik_mi(g, ay):
        satirlar = ayi_yeniden_hesapla(depo, proje, ay)
        return {"eklendi": True, "satirlar": [s for s in satirlar if s["odeme_kimligi"] == kayit["id"]]}
    # Ay kapandı. Geç gelen ödemenin hakedişi bu aya düzeltme satırı olarak yazılır. Eski satırlar değişmez.
    eklenen = []
    for satir in g.hesap.odeme_satirlari(kayit):
        duzeltme = {
            **satir,
            "id": f"HS-D-{kayit['id']}-{satir['ortak_kodu']}",
            "ay": g.bu_ay,
            "tarih": g.bugun,
            # Taksitin vadesi müşterinin gerçek ödeme gününden sayılır.
            "olay_tarihi": kayit["tarih"],
            "satir_turu": "duzeltme",
            "ilgili_id": None,
        }
        depo.hakedis_satiri_ekle(duzeltme)
        eklenen.append(duzeltme)
    return {"eklendi": True, "satirlar": eklenen}


def _iade_alanlari(odeme: dict, tutar, iade_kimligi, gun: str):
    """İadeden sonra ödemenin iade alanları. İade daha önce işlendiyse `None` döner."""
    if odeme.get("iade"):
        return None
    iadeler = list(odeme.get("iadeler") or [])
    onceki = odeme.get("iade_tutari") or 0
    kalan = sayi.yuvarla(odeme["tutar"] - onceki)
    if tutar is None:
        tutar = kalan
    elif not iade_kimligi:
        # Kimliksiz kısmi iade iki kez gelirse ayırt edilemez.
        raise ValueError("Kısmi iadenin kimliğini gönderin.")
    if iade_kimligi and any(x["kimlik"] == iade_kimligi for x in iadeler):
        return None
    if tutar <= 0 or tutar > kalan:
        raise ValueError(f"İade tutarı 0'dan büyük olmalı ve kalan ödemeyi aşmamalı. Kalan: {kalan}")
    toplam = sayi.yuvarla(onceki + tutar)
    iadeler.append({"kimlik": iade_kimligi or f"{odeme['id']}-IADE", "tutar": tutar, "tarih": gun})
    return {"iade": toplam >= odeme["tutar"], "iade_tutari": toplam, "iadeler": iadeler}


def iade_isle(depo, odeme_kimligi: str, tutar=None, iade_kimligi=None) -> list:
    """Ödemenin iadesini işler. Açık ayda satır yeniden hesaplanır. Kapanan ayda ters kayıt yazılır.

    `tutar` verilmezse ödemenin kalanı iade edilir. Kısmi iadede `tutar` ve `iade_kimligi` gerekir.
    Aynı kimlikli iade ikinci kez işlenmez.
    """
    odeme = next((p for p in depo.odemeler() if p["id"] == odeme_kimligi), None)
    if not odeme:
        raise ValueError(f"Ödeme yok: {odeme_kimligi}")
    musteri = next(m for m in depo.musteriler() if m["kod"] == odeme["musteri_kodu"])
    proje, ay = musteri["proje"], odeme["tarih"][:7]
    depo.kilitle(proje)
    g = Gorunum(depo, proje)
    alanlar = _iade_alanlari(odeme, tutar, iade_kimligi, g.bugun)
    if alanlar is None:
        return []
    acik = ay_acik_mi(g, ay)
    eski_satirlar = [
        s for s in g.butun_satirlar if s["odeme_kimligi"] == odeme_kimligi and s.get("satir_turu") != "geri_alma"
    ]
    depo.odeme_iade_yaz(odeme_kimligi, alanlar)
    if acik:
        ayi_yeniden_hesapla(depo, proje, ay)
        return []
    iade = alanlar["iadeler"][-1]["tutar"]
    kalan_odeme = 0 if alanlar["iade"] else odeme["tutar"] - alanlar["iade_tutari"]
    ters_kayitlar = []
    for satir in eski_satirlar:
        onceki = [s for s in g.butun_satirlar if s.get("satir_turu") == "geri_alma" and s.get("ilgili_id") == satir["id"]]
        # Satırda kalması gereken hakediş kalan ödemeyle orantılıdır. Kuruş farkı son iadede kapanır.
        kalan = sayi.yuvarla(satir["hakedis"] * kalan_odeme / satir["odeme_tutari"])
        simdiki = sayi.yuvarla(satir["hakedis"] + sum(s["hakedis"] for s in onceki))
        geri = sayi.yuvarla(simdiki - kalan)
        if geri <= 0:
            continue
        ters = motor.geri_alma_satiri(satir, musteri["ad"], g.bugun, iade, geri, len(onceki) + 1)
        depo.hakedis_satiri_ekle(ters)
        ters_kayitlar.append(ters)
    odeme_plani.esitle(depo, Gorunum(depo, proje), {s["ortak_kodu"] for s in eski_satirlar}, eski_talepler=True)
    return ters_kayitlar


def agi_esitle(depo, proje: str, ekipler: list) -> int:
    """Satış ekiplerinden ağın bir seviyesini kurar. Lider, üyelerin üst ortağı olur.

    `ekipler` biçimi: `[{"lider": ortak_kodu, "uyeler": [ortak_kodu, ...]}]`. Değişen ortak sayısı döner.
    """
    ortaklar = {o["kod"]: o for o in depo.ortaklar(proje)}
    degisen = 0
    for ekip in ekipler:
        lider = ekip.get("lider")
        if lider not in ortaklar:
            continue
        for uye in ekip.get("uyeler") or []:
            ortak = ortaklar.get(uye)
            if ortak and uye != lider and ortak.get("ust_ortak_kodu") != lider:
                depo.ortak_yaz({**ortak, "ust_ortak_kodu": lider})
                degisen += 1
    return degisen
