"""Filtre penceresinin verisi: her seçenekte kaç kayıt var, filtreye kaç kayıt uyuyor. `GET /crm/liste-ozeti`.

Bir alanın sayıları öteki alanların filtresine uyar, kendi filtresine uymaz.
Örnek: "Teklif" seçiliyken "Görüşme" yanında, onu da seçince gelecek kayıtların sayısı yazar.

Sayılar yalnız kullanıcının görebildiği satırlardan çıkar.
Bu dosya saftır: Frappe ve veritabanı istemez.
"""

from bisect import bisect_left, bisect_right
from collections import Counter

from sales_partner_core.bicim import kucuk
from sales_partner_core.crm.sayfalama import telefon_anahtari
from sales_partner_core.crm.liste_suzgeci import (
    DONEMLER,
    METIN_EN_UZUN,
    _bos_mu,
    _sayi_mi,
    donem_araligi,
    uyar,
)
from sales_partner_core.crm.segment import COKLU

# Bundan az farklı sayı varsa aralık yerine sayıların kendisi yazar.
EN_COK_TEK_SAYI = 5
EN_COK_SINIR = 4
EN_COK_METIN = 6
EN_COK_GENIS_METIN = 200
_YUVARLAK = [m * 10**us for us in range(10) for m in (1, 2, 5)]


def _paylastir(kosul: dict | None, satirlar: list[dict], bugun: str) -> tuple[list[dict], dict[str, list[dict]]]:
    """`(filtreye uyan satırlar, alan -> yalnız o alanın kuralına takılan satırlar)` döner."""
    if kosul is None:
        return satirlar, {}
    if kosul["bag"] == "veya" and len(kosul["kurallar"]) > 1:
        return [s for s in satirlar if uyar(kosul, s, bugun)], {}
    uyanlar, takilanlar = [], {}
    tekler = [(oge.get("alan"), {"bag": "ve", "kurallar": [oge]}) for oge in kosul["kurallar"]]
    for satir in satirlar:
        takilan = {alan for alan, tek in tekler if not uyar(tek, satir, bugun)}
        if not takilan:
            uyanlar.append(satir)
        elif len(takilan) == 1:
            takilanlar.setdefault(takilan.pop(), []).append(satir)
    return (satirlar if len(uyanlar) == len(satirlar) else uyanlar), takilanlar


def sayi_dilimleri(sayilar: list[float]) -> list[tuple[float | None, float | None]]:
    """Sayıların okunaklı aralıkları: `(en az, en çok)`. `None` o yanda sınır olmadığını söyler. İki uç da aralığa girer.

    Sınırlar yuvarlaktır: 1, 2, 5, 10, 20, 50 gibi. Kayıtları birbirine yakın kümelere böler.
    """
    sirali = sorted(sayilar)
    tekiller = sorted(set(sirali))
    if len(tekiller) <= EN_COK_TEK_SAYI:
        return [(x, x) for x in tekiller]
    adaylar = [y for y in _YUVARLAK if tekiller[0] < y < tekiller[-1]]
    if len(adaylar) > EN_COK_SINIR:
        dilim = EN_COK_SINIR + 1
        ortalar = [sirali[len(sirali) * i // dilim] for i in range(1, dilim)]
        adaylar = sorted({min(adaylar, key=lambda y, x=x: (abs(y - x), y)) for x in ortalar})
    if not adaylar:
        return []
    return [(None, adaylar[0]), *zip(adaylar, adaylar[1:], strict=False), (adaylar[-1], None)]


def _aralikta(sirali: list, bas, bit) -> int:
    """Sıralı listede `bas` ile `bit` arasındaki değerlerin sayısı. İki uç da sayılır."""
    ilk = 0 if bas is None else bisect_left(sirali, bas)
    son = len(sirali) if bit is None else bisect_right(sirali, bit)
    return max(0, son - ilk)


def alan_ozeti(
    alan: dict, satirlar: list[dict], butun: list[dict], bugun: str, sinir: int = EN_COK_METIN,
    secili: str | None = None, baslangic: int = 0,
) -> dict:
    """Bir alanın seçenekleri ve kayıt sayıları.

    `satirlar` öteki alanların filtresine uyan satırlardır. Sayılar bu satırlardan çıkar.
    `butun` sayı aralıkları için listenin tümünü, metin önerileri için aramaya uyan kayıtları taşır.
    """
    ad, tur = alan["alan"], alan["tur"]
    dolular = [v for s in satirlar if (v := s.get(ad)) is not None and v != ""]
    degerler: list[tuple[str, int]] = []
    dilimler: list[dict] = []
    if tur == "secim":
        sayilar = Counter(dolular)
        if ad in COKLU:
            tekler = Counter()
            for kod, adet in sayilar.items():
                for parca in set(kod.split("|")):
                    tekler[parca] += adet
            sayilar = tekler
        degerler = [(s["kod"], sayilar.get(s["kod"], 0)) for s in alan["secenekler"]]
    elif tur == "evet-hayir":
        degerler = [("evet", sum(x is True for x in dolular)), ("hayir", sum(x is False for x in dolular))]
    elif tur == "metin":
        tumu = dolular if satirlar is butun else [s[ad] for s in butun if not _bos_mu(s.get(ad))]
        anahtar = telefon_anahtari if ad == "telefon" else kucuk
        yazimlar = {}
        sayilar = Counter()
        for x, adet in Counter(tumu).items():
            x = str(x).strip() if ad == "telefon" else str(x)
            if x and x == x.strip() and len(x) <= METIN_EN_UZUN:
                kod = anahtar(x)
                yazimlar.setdefault(kod, x)
                sayilar[kod] += adet
        # Eşit sayıda ilk görülen önce gelir. Sonraki sayfalar aynı sırayı izler.
        gizli = max(0, len(sayilar) - baslangic - sinir)
        sirali = [k for k, _ in sayilar.most_common(min(len(sayilar), baslangic + sinir))]
        if secili:
            kod = anahtar(secili)
            # Seçili metin ilk altıda kalır. Geniş listede aynı sıra sürer.
            if kod in yazimlar and kod not in sirali[:EN_COK_METIN]:
                if kod in sirali:
                    sirali.remove(kod)
                sirali.insert(EN_COK_METIN - 1, kod)
        ilk = sirali[baslangic : baslangic + sinir]
        degerler = [(yazimlar[k], sayilar[k]) for k in ilk]
    elif tur == "tarih":
        gunler = sorted(str(x)[:10] for x in dolular)
        degerler = [(donem, _aralikta(gunler, *donem_araligi(donem, bugun))) for donem in DONEMLER]
    else:
        sayilar_ = sorted(x for x in dolular if _sayi_mi(x))
        for bas, bit in sayi_dilimleri([s[ad] for s in butun if _sayi_mi(s.get(ad))]):
            dilimler.append({"en_az": bas, "en_cok": bit, "sayi": _aralikta(sayilar_, bas, bit)})
    return {
        "alan": ad,
        **({"gizli": gizli} if tur == "metin" else {}),
        "kayit": len(satirlar),
        "degerler": [{"kod": kod, "sayi": sayi} for kod, sayi in degerler],
        "dilimler": dilimler,
        "bos": len(satirlar) - len(dolular),
    }


def ozetle(
    alanlar: dict[str, dict], satirlar: list[dict], kosul: dict | None, bugun: str,
    metin_alani: str | None = None, metin_baslangici: int = 0,
) -> dict:
    """Filtrenin özeti. `alanlar` seçenekleri dolmuş tanımlardır, `kosul` `kosul_oku` işlevinden gelir."""
    uyanlar, takilanlar = _paylastir(kosul, satirlar, bugun)
    # Yazılan metni bütün listede ara. İlk 200 dışındaki bir değer de önerilebilsin.
    kurallar = {}
    if kosul and (kosul["bag"] == "ve" or len(kosul["kurallar"]) == 1):
        kurallar = {k["alan"]: k for k in kosul["kurallar"] if k.get("tur") == "metin"}

    def ozet(ad, alan):
        uygun = uyanlar + takilanlar[ad] if ad in takilanlar else uyanlar
        sinir = EN_COK_GENIS_METIN if ad == metin_alani else EN_COK_METIN
        kural = kurallar.get(ad, {})
        secili = kural.get("deger") if kural.get("islem") == "esit" else None
        kaynak = satirlar
        if alan["tur"] == "metin":
            kaynak = uyanlar if kural.get("islem") == "icerir" else uygun
        return alan_ozeti(alan, uygun, kaynak, bugun, sinir, secili, metin_baslangici if ad == metin_alani else 0)

    return {
        "toplam": len(uyanlar),
        "alanlar": [ozet(ad, alan) for ad, alan in alanlar.items()],
    }
