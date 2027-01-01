"""CRM listelerinin koşullu filtresi ve sütun sıralaması. Altı kayıt listesi aynı kuralı kullanır.

Koşul bir JSON metnidir: `{"bag": "ve", "kurallar": [{"alan": "tutar", "islem": "buyuk", "deger": 1000}]}`.
- `bag` "ve" ise bütün kurallar tutmalıdır. `bag` "veya" ise bir kuralın tutması yeter.
- Bir kural yerine grup yazılabilir. Grubun kendi `bag` ve `kurallar` alanı vardır. Grubun içinde grup olmaz.
Sıralama virgülle ayrılmış alan adlarıdır: `-tutar,ad`. Baştaki eksi işareti büyükten küçüğe demektir.

Koşul hiçbir sorguya yazılmaz. Kullanıcının zaten görebildiği satırlara bellekte uygulanır.
Alan adları listenin alan tanımından gelir. Tanımda olmayan alan reddedilir.

Olumsuz işlemler (`icermez`, `esit-degil`, `hicbiri`) değeri boş olan kaydı da getirir.
Bu dosya saftır: Frappe ve veritabanı istemez. Alan tanımları `liste_alanlari.py` dosyasındadır.
"""

import datetime
import json
import math
import re

from sales_partner_core.bicim import kucuk, tr_anahtar
from sales_partner_core.crm import bolge, sayfalama
from sales_partner_core.crm.segment import COKLU, eposta_turu

EN_COK_KURAL = 20
EN_COK_SIRA = 3
EN_COK_SECENEK = 100
METIN_EN_UZUN = 140
KOSUL_EN_UZUN = 8000
GUN_EN_COK = 3650
BOSLUK_ISLEMLERI = ("bos", "dolu")
DONEMLER = ("bugun", "dun", "yarin", "bu-hafta", "gecen-hafta", "gelecek-hafta", "bu-ay", "gecen-ay", "gelecek-ay")
_SAYI_ISLEMLERI = ("esit", "esit-degil", "buyuk", "en-az", "kucuk", "en-cok", "arasinda", *BOSLUK_ISLEMLERI)
# Alan türü -> o türde kullanılabilen işlemler.
ISLEMLER = {
    "metin": ("icerir", "icermez", "esit", "esit-degil", "baslar", "biter", *BOSLUK_ISLEMLERI),
    "sayi": _SAYI_ISLEMLERI,
    "tutar": _SAYI_ISLEMLERI,
    "tarih": ("donem", "gunu", "once", "sonra", "arasinda", "son-gun", "gelecek-gun", *BOSLUK_ISLEMLERI),
    "secim": ("biri", "hicbiri", *BOSLUK_ISLEMLERI),
    "evet-hayir": ("esit", *BOSLUK_ISLEMLERI),
}
OKUNAMADI = "Filtre okunamadı. Filtreyi temizleyip yeniden kurun."
_GUN = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")


class SuzgecGecersiz(ValueError):
    """Koşul ya da sıralama geçersiz. Uç bu hatayı 400 `suzgec-gecersiz` yanıtına çevirir. Hatanın metni yanıtın cümlesidir."""


# --- Okuma ---------------------------------------------------------------------------------


def _sayi_mi(deger) -> bool:
    if not isinstance(deger, int | float) or isinstance(deger, bool):
        return False
    try:
        return math.isfinite(deger)
    except OverflowError:
        # JSON yüzlerce haneli tam sayı taşıyabilir. Böyle sayı kayan noktaya sığmaz.
        return False


def _gun_mu(deger) -> bool:
    if not isinstance(deger, str) or not _GUN.fullmatch(deger):
        return False
    try:
        datetime.date.fromisoformat(deger)
    except ValueError:
        return False
    return True


def _aralik_mi(deger, uygun) -> bool:
    return isinstance(deger, list) and len(deger) == 2 and all(uygun(x) for x in deger) and deger[0] <= deger[1]


def _deger_uygun(tur: str, islem: str, deger) -> bool:
    if tur == "metin":
        return isinstance(deger, str) and 0 < len(deger.strip()) and len(deger) <= METIN_EN_UZUN
    if tur in ("sayi", "tutar"):
        return _aralik_mi(deger, _sayi_mi) if islem == "arasinda" else _sayi_mi(deger)
    if tur == "tarih":
        if islem == "donem":
            return deger in DONEMLER if isinstance(deger, str) else False
        if islem in ("son-gun", "gelecek-gun"):
            return isinstance(deger, int) and not isinstance(deger, bool) and 1 <= deger <= GUN_EN_COK
        return _aralik_mi(deger, _gun_mu) if islem == "arasinda" else _gun_mu(deger)
    if tur == "secim":
        return isinstance(deger, list) and 0 < len(deger) <= EN_COK_SECENEK and all(isinstance(x, str) and len(x) <= METIN_EN_UZUN for x in deger)
    return isinstance(deger, bool)


def _kural_oku(kural: dict, alanlar: dict[str, dict]) -> dict:
    alan = alanlar.get(kural.get("alan")) if isinstance(kural.get("alan"), str) else None
    if alan is None:
        raise SuzgecGecersiz("Filtredeki alan bu listede yok.")
    islem = kural.get("islem")
    if not isinstance(islem, str) or islem not in ISLEMLER[alan["tur"]]:
        raise SuzgecGecersiz(f"“{alan['ad']}” alanı için bu koşul kullanılamaz.")
    sonuc = {"alan": alan["alan"], "tur": alan["tur"], "islem": islem, "deger": None}
    if islem in BOSLUK_ISLEMLERI:
        return sonuc
    deger = kural.get("deger")
    if not _deger_uygun(alan["tur"], islem, deger):
        raise SuzgecGecersiz(f"“{alan['ad']}” alanının filtre değerini düzeltin.")
    if alan["alan"] == "telefon" and islem in ("icerir", "icermez"):
        sonuc["telefon_aranan"] = sayfalama.telefon_aramasi(deger.strip())
    if alan["alan"] == "eposta_turu":
        deger = [eposta_turu(x) for x in deger]
    if alan["alan"] == "sehir":
        # Eski kayıtlı görünümde şehir başka yazımla durabilir. Örnek: "istanbul".
        deger = [bolge.sehir_yaz(x) for x in deger]
    return {**sonuc, "deger": kucuk(deger.strip()) if alan["tur"] == "metin" else deger}


def _grup_oku(grup, alanlar: dict[str, dict], ust: bool) -> dict:
    if not isinstance(grup, dict) or grup.get("bag") not in ("ve", "veya") or not isinstance(grup.get("kurallar"), list):
        raise SuzgecGecersiz(OKUNAMADI)
    if not grup["kurallar"] and not ust:
        raise SuzgecGecersiz(OKUNAMADI)
    kurallar = []
    for kural in grup["kurallar"]:
        if not isinstance(kural, dict) or ("kurallar" in kural and not ust):
            raise SuzgecGecersiz(OKUNAMADI)
        kurallar.append(_grup_oku(kural, alanlar, False) if "kurallar" in kural else _kural_oku(kural, alanlar))
    return {"bag": grup["bag"], "kurallar": kurallar}


def kosul_oku(metin, alanlar: dict[str, dict]) -> dict | None:
    """Koşulu okur ve denetler. Koşul yoksa `None` döner. Koşul geçersizse `SuzgecGecersiz` verir."""
    if metin is None or metin == "":
        return None
    if not isinstance(metin, str) or len(metin) > KOSUL_EN_UZUN:
        raise SuzgecGecersiz(OKUNAMADI)
    try:
        ham = json.loads(metin)
    except (ValueError, RecursionError) as hata:
        raise SuzgecGecersiz(OKUNAMADI) from hata
    kosul = _grup_oku(ham, alanlar, True)
    if sum(len(k["kurallar"]) if "kurallar" in k else 1 for k in kosul["kurallar"]) > EN_COK_KURAL:
        raise SuzgecGecersiz(f"Bir filtrede en çok {EN_COK_KURAL} koşul olabilir.")
    return kosul if kosul["kurallar"] else None


def sirala_oku(metin, alanlar: dict[str, dict]) -> list[tuple[str, bool]]:
    """Sıralamayı okur: `(alan, büyükten küçüğe mi)` listesi. Sıralama yoksa liste boştur."""
    if metin is None or metin == "":
        return []
    parcalar = str(metin).split(",")
    sonuc = [(p.removeprefix("-"), p.startswith("-")) for p in parcalar]
    adlar = [alan for alan, _ in sonuc]
    if len(sonuc) > EN_COK_SIRA or len(set(adlar)) != len(adlar) or any(alan not in alanlar for alan in adlar):
        raise SuzgecGecersiz("Sıralama okunamadı. Sıralamayı kaldırıp yeniden seçin.")
    return sonuc


# --- Uygulama ------------------------------------------------------------------------------


def donem_araligi(donem: str, bugun: str) -> tuple[str, str]:
    """Dönemin ilk ve son günü. Hafta pazartesi başlar."""
    g = datetime.date.fromisoformat(bugun)
    gun = datetime.timedelta(days=1)
    if donem in ("bugun", "dun", "yarin"):
        g += {"bugun": 0, "dun": -1, "yarin": 1}[donem] * gun
        return g.isoformat(), g.isoformat()
    yon = {"bu": 0, "gecen": -1, "gelecek": 1}[donem.split("-")[0]]
    if donem.endswith("hafta"):
        bas = g - g.weekday() * gun + 7 * yon * gun
        return bas.isoformat(), (bas + 6 * gun).isoformat()

    def ay_basi(fark: int) -> datetime.date:
        ay = g.year * 12 + g.month - 1 + fark
        return datetime.date(ay // 12, ay % 12 + 1, 1)

    return ay_basi(yon).isoformat(), (ay_basi(yon + 1) - gun).isoformat()


def _bos_mu(deger) -> bool:
    return deger is None or deger == ""


def _metne_uyar(islem: str, deger: str, aranan: str) -> bool:
    if islem in ("esit", "esit-degil"):
        return (deger == aranan) == (islem == "esit")
    if islem in ("icerir", "icermez"):
        return (aranan in deger) == (islem == "icerir")
    return deger.startswith(aranan) if islem == "baslar" else deger.endswith(aranan)


def _sayiya_uyar(islem: str, deger: float, aranan) -> bool:
    if islem == "arasinda":
        return aranan[0] <= deger <= aranan[1]
    return {
        "esit": deger == aranan,
        "esit-degil": deger != aranan,
        "buyuk": deger > aranan,
        "en-az": deger >= aranan,
        "kucuk": deger < aranan,
        "en-cok": deger <= aranan,
    }[islem]


def _tarihe_uyar(islem: str, deger: str, aranan, bugun: str) -> bool:
    if islem in ("once", "sonra", "gunu"):
        return {"once": deger < aranan, "sonra": deger > aranan, "gunu": deger == aranan}[islem] if isinstance(aranan, str) else False
    if islem == "arasinda":
        bas, bit = aranan
    elif islem == "donem":
        bas, bit = donem_araligi(aranan, bugun)
    else:
        # Bugün de sayılır: son 7 gün, bugün ve önceki 6 gündür.
        fark = datetime.timedelta(days=aranan - 1)
        g = datetime.date.fromisoformat(bugun)
        bas, bit = ((g - fark).isoformat(), bugun) if islem == "son-gun" else (bugun, (g + fark).isoformat())
    return bas <= deger <= bit


def _kurala_uyar(kural: dict, satir: dict, bugun: str) -> bool:
    deger, islem, aranan = satir.get(kural["alan"]), kural["islem"], kural["deger"]
    bos = _bos_mu(deger)
    if islem in BOSLUK_ISLEMLERI:
        return bos == (islem == "bos")
    if bos:
        return islem in ("icermez", "esit-degil", "hicbiri")
    if kural["tur"] == "metin":
        if kural["alan"] == "telefon" and islem in ("icerir", "icermez"):
            rakamlar = kural["telefon_aranan"] if "telefon_aranan" in kural else sayfalama.telefon_aramasi(aranan)
            return bool(rakamlar and rakamlar in sayfalama.telefon_rakamlari(deger)) == (islem == "icerir")
        if kural["alan"] == "telefon" and islem in ("esit", "esit-degil"):
            ayni = sayfalama.telefon_anahtari(str(deger)) == sayfalama.telefon_anahtari(aranan)
            return ayni == (islem == "esit")
        return _metne_uyar(islem, kucuk(str(deger)), aranan)
    if kural["tur"] in ("sayi", "tutar"):
        return _sayi_mi(deger) and _sayiya_uyar(islem, deger, aranan)
    if kural["tur"] == "tarih":
        return _tarihe_uyar(islem, str(deger)[:10], aranan, bugun)
    if kural["tur"] == "secim":
        if kural["alan"] in COKLU:
            return any(x in aranan for x in deger.split("|")) == (islem == "biri")
        return (deger in aranan) == (islem == "biri")
    return deger is aranan


def uyar(kosul: dict | None, satir: dict, bugun: str) -> bool:
    """Satır koşula uyuyor mu? `kosul`, `kosul_oku` işlevinden gelir. `bugun` sitenin günüdür: `2026-12-25`."""
    if kosul is None:
        return True
    sonuclar = (uyar(k, satir, bugun) if "kurallar" in k else _kurala_uyar(k, satir, bugun) for k in kosul["kurallar"])
    return all(sonuclar) if kosul["bag"] == "ve" else any(sonuclar)


def _anahtar(alan: dict):
    if alan["tur"] == "metin":
        return lambda deger: tr_anahtar(str(deger))
    if alan["tur"] == "secim":
        # Seçenekler listedeki sırayla dizilir. Örneğin fırsat aşamaları iş sırasıyla gelir.
        siralar = {s["kod"]: sira for sira, s in enumerate(alan.get("secenekler") or [])}
        return lambda deger: (siralar.get(deger, len(siralar)), str(deger))
    return lambda deger: deger


def sirala(satirlar: list[dict], siralar: list[tuple[str, bool]], alanlar: dict[str, dict]) -> list[dict]:
    """Satırları sıralar. Boş değer iki yönde de sondadır. Eşit satırlar geldikleri sırada kalır."""
    sonuc = list(satirlar)
    # Son sütundan ilk sütuna sıralanır. Python sıralaması eşit satırların yerini korur.
    for ad, ters in reversed(siralar):
        anahtar = _anahtar(alanlar[ad])
        dolular = sorted((x for x in sonuc if not _bos_mu(x.get(ad))), key=lambda x: anahtar(x[ad]), reverse=ters)
        sonuc = dolular + [x for x in sonuc if _bos_mu(x.get(ad))]
    return sonuc
