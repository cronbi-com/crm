"""Filtre penceresinin verisi: her seçenekte kaç kayıt var, filtreye kaç kayıt uyuyor. `GET /crm/liste-ozeti`.

Bir alanın sayıları öteki alanların filtresine uyar, kendi filtresine uymaz.
Örnek: "Teklif" seçiliyken "Görüşme" yanında, onu da seçince gelecek kayıtların sayısı yazar.

Sayılar yalnız kullanıcının görebildiği satırlardan çıkar.
Bu dosya saftır: Frappe ve veritabanı istemez.
"""

from bisect import bisect_left, bisect_right

from sales_partner_core.bicim import kucuk, tr_anahtar
from sales_partner_core.crm.liste_suzgeci import DONEMLER, METIN_EN_UZUN, _bos_mu, _sayi_mi, donem_araligi, uyar

# Bundan az farklı sayı varsa aralık yerine sayıların kendisi yazar.
EN_COK_TEK_SAYI = 5
EN_COK_SINIR = 4
EN_COK_METIN = 6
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
    return uyanlar, takilanlar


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


def _sik_metinler(degerler: list[str]) -> list[str]:
    """Birden çok kayıtta geçen metinler. En sık geçen önce gelir. Kural olamayacak metin önerilmez."""
    degerler = [x for x in degerler if x == x.strip() and len(x) <= METIN_EN_UZUN]
    sayilar: dict[str, int] = {}
    yazimlar: dict[str, str] = {}
    for x in degerler:
        sayilar[kucuk(x)] = sayilar.get(kucuk(x), 0) + 1
        yazimlar.setdefault(kucuk(x), x)
    sik = sorted((k for k, n in sayilar.items() if n > 1), key=lambda k: (-sayilar[k], tr_anahtar(k), k))
    return [yazimlar[k] for k in sik[:EN_COK_METIN]]


def _aralikta(sirali: list, bas, bit) -> int:
    """Sıralı listede `bas` ile `bit` arasındaki değerlerin sayısı. İki uç da sayılır."""
    ilk = 0 if bas is None else bisect_left(sirali, bas)
    son = len(sirali) if bit is None else bisect_right(sirali, bit)
    return max(0, son - ilk)


def _say(degerler: list) -> dict:
    sayilar: dict = {}
    for x in degerler:
        sayilar[x] = sayilar.get(x, 0) + 1
    return sayilar


def alan_ozeti(alan: dict, satirlar: list[dict], butun: list[dict], bugun: str) -> dict:
    """Bir alanın seçenekleri ve kayıt sayıları.

    `satirlar` öteki alanların filtresine uyan satırlardır. Sayılar bu satırlardan çıkar.
    `butun` listenin bütün satırlarıdır. Aralıklar ve sık metinler buradan çıkar: seçim yaparken yer değiştirmezler.
    """
    ad, tur = alan["alan"], alan["tur"]
    dolular = [s[ad] for s in satirlar if not _bos_mu(s.get(ad))]
    degerler: list[tuple[str, int]] = []
    dilimler: list[dict] = []
    if tur == "secim":
        sayilar = _say(dolular)
        degerler = [(s["kod"], sayilar.get(s["kod"], 0)) for s in alan["secenekler"]]
    elif tur == "evet-hayir":
        degerler = [("evet", sum(x is True for x in dolular)), ("hayir", sum(x is False for x in dolular))]
    elif tur == "metin":
        sayilar = _say([kucuk(str(x)) for x in dolular])
        degerler = [(x, sayilar.get(kucuk(x), 0)) for x in _sik_metinler([str(s[ad]) for s in butun if not _bos_mu(s.get(ad))])]
    elif tur == "tarih":
        gunler = sorted(str(x)[:10] for x in dolular)
        degerler = [(donem, _aralikta(gunler, *donem_araligi(donem, bugun))) for donem in DONEMLER]
    else:
        sayilar_ = sorted(x for x in dolular if _sayi_mi(x))
        for bas, bit in sayi_dilimleri([s[ad] for s in butun if _sayi_mi(s.get(ad))]):
            dilimler.append({"en_az": bas, "en_cok": bit, "sayi": _aralikta(sayilar_, bas, bit)})
    return {
        "alan": ad,
        "kayit": len(satirlar),
        "degerler": [{"kod": kod, "sayi": sayi} for kod, sayi in degerler],
        "dilimler": dilimler,
        "bos": len(satirlar) - len(dolular),
    }


def ozetle(alanlar: dict[str, dict], satirlar: list[dict], kosul: dict | None, bugun: str) -> dict:
    """Filtrenin özeti. `alanlar` seçenekleri dolmuş tanımlardır, `kosul` `kosul_oku` işlevinden gelir."""
    uyanlar, takilanlar = _paylastir(kosul, satirlar, bugun)
    return {
        "toplam": len(uyanlar),
        "alanlar": [alan_ozeti(alan, uyanlar + takilanlar.get(ad, []), satirlar, bugun) for ad, alan in alanlar.items()],
    }
