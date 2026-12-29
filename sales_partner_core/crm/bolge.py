"""Bölge bilgisi: il, ilçe ve iş merkezi. Veritabanı yoktur, yalnız saf kurallar vardır.

Başvuru listeleri iki dosyadadır:
- `veri/iller.json`: 81 il ve 973 ilçe. Büyükşehir olmayan ilin merkez ilçesi "Merkez" adını taşır.
- `veri/is_merkezleri.json`: iş merkezleri, illeri, sektörleri ve öteki yazımları. Doğrulanmayan ilçe boştur.

Kayıtta üç ayrı alan vardır: `sp_sehir`, `sp_ilce` ve `sp_is_merkezi`.
Tanınan ad listedeki yazımıyla saklanır. Böylece "istoc" ile "İSTOÇ" filtrede tek seçenek olur.
Tanınmayan şehir ve iş merkezi olduğu gibi kalır. Yurt dışındaki müşteri ve küçük çarşılar da yazılabilir.
"""

import json
import os
import re
import unicodedata
from functools import cache, lru_cache

VERI = os.path.join(os.path.dirname(__file__), "veri")
# Halkın kullandığı kısa adlar. Anahtar `sade` ile sadeleşmiş hâldedir.
IL_KISALTMALARI = {
    "afyon": "Afyonkarahisar",
    "antep": "Gaziantep",
    "icel": "Mersin",
    "maras": "Kahramanmaraş",
    "urfa": "Şanlıurfa",
}
# Kayıttaki anahtar -> Frappe alanı.
ALANLAR = {"sehir": "sp_sehir", "ilce": "sp_ilce", "is_merkezi": "sp_is_merkezi"}


def sade(metin) -> str:
    """Karşılaştırma için sadeleştirir: küçük harf, Türkçe işaret yok, yalnız harf ve rakam."""
    yalin = unicodedata.normalize("NFKD", str(metin or "")).replace("I", "i").lower().replace("ı", "i")
    yalin = "".join(harf for harf in yalin if not unicodedata.combining(harf))
    return " ".join(re.sub(r"[^0-9a-z]+", " ", yalin).split())


def _oku(ad: str):
    with open(os.path.join(VERI, ad), encoding="utf-8") as dosya:
        return json.load(dosya)


@cache
def iller() -> dict[str, list[str]]:
    """İl -> ilçeler."""
    return _oku("iller.json")


@cache
def merkezler() -> list[dict]:
    return _oku("is_merkezleri.json")


@cache
def alan_kodlari() -> dict[str, str]:
    """Sabit hattın alan kodu -> il. Cep, 850, 800 ve 444 numaraları listede yoktur."""
    return _oku("alan_kodlari.json")


@cache
def _il_dizini() -> dict[str, str]:
    return {**IL_KISALTMALARI, **{sade(il): il for il in iller()}}


@cache
def _ilce_dizini() -> dict[str, list[tuple[str, str]]]:
    """Sade ilçe adı -> (il, ilçe) çiftleri. Aynı adlı ilçe birden çok ilde olabilir."""
    dizin: dict[str, list[tuple[str, str]]] = {}
    for il, ilceler in iller().items():
        for ilce in ilceler:
            dizin.setdefault(sade(ilce), []).append((il, ilce))
    return dizin


@cache
def _merkez_dizini() -> dict[str, list[dict]]:
    dizin: dict[str, list[dict]] = {}
    for m in merkezler():
        for yazim in {sade(x) for x in (m["ad"], *m["yazimlar"])}:
            dizin.setdefault(yazim, []).append(m)
    return dizin


@lru_cache(maxsize=4096)
def il_adi(metin) -> str | None:
    """İlin listedeki adı. Tanınmayan metin için `None` döner."""
    return _il_dizini().get(sade(metin))


def telefon_ili(telefon) -> str | None:
    """Sabit hattın ili. Numara 0 ya da 90 ile başlamıyorsa yabancı olabilir, bu yüzden `None` döner."""
    metin = str(telefon or "").strip()
    rakamlar = "".join(k for k in metin if k in "0123456789")
    if rakamlar.startswith("00"):
        metin, rakamlar = "+", rakamlar[2:]
    for on, uzunluk in (("90", 12), ("0", 11)):
        if rakamlar.startswith(on) and len(rakamlar) == uzunluk and not (on == "0" and metin.startswith("+")):
            return alan_kodlari().get(rakamlar[len(on) :][:3])
    return None


def sehir_yaz(metin) -> str | None:
    """Şehrin listedeki yazımı. Tanınmayan şehir olduğu gibi kalır."""
    return il_adi(metin) or metin or None


def ilce_adi(il: str, metin) -> str | None:
    """İlçenin bu ildeki adı. İlçe bu ilde yoksa `None` döner."""
    return next((ilce for i, ilce in _ilce_dizini().get(sade(metin), []) if i == il), None)


def merkez_bul(metin, il: str | None) -> dict | None:
    """Yazımı uyan iş merkezi. İl biliniyorsa önce o ilde aranır. Birden çok merkez uyuyorsa `None` döner."""
    uyanlar = _merkez_dizini().get(sade(metin), [])
    ayni_il = [m for m in uyanlar if m["il"] == il]
    if ayni_il:
        return ayni_il[0]
    return uyanlar[0] if len(uyanlar) == 1 else None


def duzelt(sehir, ilce, merkez) -> tuple[dict | None, str | None]:
    """Üç alanı birlikte denetler ve listedeki yazıma çevirir. `(değerler, None)` ya da `(None, hata cümlesi)` döner.

    Bilinen iş merkezi boş ilçeyi doldurur. Adı kendine özgüyse boş şehri de doldurur. Tek ilde olan ilçe de boş şehri doldurur.
    Dolu alan başka bir değerle değişmez. Çelişki varsa kullanıcı düzeltir.
    """
    il = il_adi(sehir)
    sehir = il or sehir or None
    bilinen = merkez_bul(merkez, il) if merkez else None
    if bilinen and not sehir and bilinen["il_sart"]:
        # "Siteler" gibi yaygın ad şehri göstermez. Şehir yazılana kadar metin olduğu gibi kalır.
        bilinen = None
    if bilinen and sehir and bilinen["il"] != sehir:
        # Aynı ad listedeki ilin dışında da olabilir. Yalnız kendine özgü ad çelişki sayılır.
        if not bilinen["il_sart"]:
            return None, f"{bilinen['ad']}, {bilinen['il']} şehrindedir. Şehri ya da iş merkezini düzeltin."
        bilinen = None
    if bilinen:
        merkez = bilinen["ad"]
        # İlçe başka bir ili gösteriyorsa çelişkiyi aşağıdaki ilçe denetimi söyler.
        sehir = il = bilinen["il"]
        ilce = ilce or bilinen["ilce"]
    if ilce and il:
        bulunan = ilce_adi(il, ilce)
        if not bulunan:
            return None, f"{il} şehrinde “{ilce}” adlı ilçe yok. Şehri ya da ilçeyi düzeltin."
        ilce = bulunan
    elif ilce and not sehir:
        adaylar = _ilce_dizini().get(sade(ilce), [])
        if not adaylar:
            return None, f"“{ilce}” adlı ilçeyi bulamadık. Şehri de yazın."
        if len(adaylar) > 1:
            return None, f"“{adaylar[0][1]}” adlı ilçe birden çok şehirde var. Şehri de yazın."
        sehir, ilce = adaylar[0]
    return {"sehir": sehir, "ilce": ilce or None, "is_merkezi": merkez or None}, None


def birlestir(bir: dict, iki: dict) -> dict | None:
    """Çelişmeyen iki bölgenin birleşimi. Bölgeler çelişiyorsa, aynıysa ya da biri boşsa `None` döner.

    Biri ötekinin bütün bilgisini taşıyorsa dolu olan kalır. Birbirini tamamlayan bölgelerde aynı şehir yazmalıdır.
    Yoksa bir şehrin ilçesi başka şehrin yanına yazılabilirdi.
    """
    dolular = [{ad: yer[ad] for ad in ALANLAR if yer[ad]} for yer in (bir, iki)]
    birlesen = {**dolular[0], **dolular[1]}
    if not all(dolular) or dolular[0] == dolular[1] or any(birlesen[ad] != deger for ad, deger in dolular[0].items()):
        return None
    if birlesen not in dolular:
        if not bir["sehir"] or bir["sehir"] != iki["sehir"]:
            return None
        merkez = merkez_bul(birlesen.get("is_merkezi"), birlesen["sehir"])
        if merkez and merkez["il"] == birlesen["sehir"] and merkez["ilce"] not in (None, birlesen.get("ilce")):
            return None
    return {ad: birlesen.get(ad) for ad in ALANLAR}


def oku(kayit) -> dict:
    """Frappe kaydının bölgesi. Tanınan şehir listedeki yazımıyla döner."""
    return {
        "sehir": sehir_yaz(kayit.get("sp_sehir")),
        "ilce": kayit.get("sp_ilce") or None,
        "is_merkezi": kayit.get("sp_is_merkezi") or None,
    }


def frappe_alanlari(alanlar: dict) -> dict:
    """Formdan geçen değerlerin Frappe alanları."""
    return {alan: alanlar.get(ad) or None for ad, alan in ALANLAR.items()}


def bolgeler() -> dict:
    """`GET /crm/bolgeler`. Formdaki ilçe ve iş merkezi önerileri bu listeden gelir."""
    return {
        "iller": [{"ad": il, "ilceler": ilceler} for il, ilceler in iller().items()],
        "is_merkezleri": [{ad: m[ad] for ad in ("ad", "il", "ilce", "tur", "sektor")} for m in merkezler()],
    }
