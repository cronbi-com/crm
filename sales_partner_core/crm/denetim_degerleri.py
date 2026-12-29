"""Denetim satırındaki eski ve yeni değerler. Bu dosyada yalnız saf kurallar vardır, veritabanı yoktur.

- Alanın adı kullanıcının formda gördüğü addır. Ad form şemasındaki `title` değeridir.
- Değer ekranda okunacak hâldedir: seçimin adı, `29 Aralık 2026`, `42.000 ₺`, `Evet`. Boş değer `None` olur.
- Biçimlenemeyen eski değer olduğu gibi yazılır. Bozuk bir eski değer kullanıcının işini durdurmaz.
- Parola alanı hiçbir zaman yazılmaz.
- Uzun metin kesilir ve kesildiği yazar. Bir satırın toplam boyutu da sınırlıdır.
"""

import json

from sales_partner_core.bicim import gun_metni, para_metni

# Bir değerin ve bir satırdaki bütün değişikliklerin en çok karakteri. Not en çok 1000 karakterdir, hiç kesilmez.
DEGER_EN_UZUN = 1000
TOPLAM_EN_UZUN = 20_000
KESILDI = "… (metin uzun, gerisi yazılmadı)"
# Kesilen iki metnin farkı bu kadar karakter öncesinden başlar.
FARK_ONCESI = 100
SIGMAYAN = "Öteki değişiklikler"


def _dolu(deger):
    return None if deger is None or deger == "" else deger


def deger_metni(tanim: dict, deger) -> str | None:
    """Değerin ekranda yazan hâli. `tanim` alanın form şemasındaki tanımıdır."""
    deger = _dolu(deger)
    if deger is None:
        return None
    if "x-etiketler" in tanim:
        return tanim["x-etiketler"].get(str(deger), str(deger))
    if isinstance(deger, bool):
        return "Evet" if deger else "Hayır"
    try:
        if tanim.get("format") == "date":
            # Gün adı yazılmaz: `29 Aralık 2026`.
            return gun_metni(str(deger)).rsplit(" ", 1)[0]
        if isinstance(deger, int | float):
            if "₺" in tanim.get("title", ""):
                return para_metni(deger)
            return str(int(deger)) if deger == int(deger) else str(deger).replace(".", ",")
    except (ValueError, ArithmeticError):
        pass
    return str(deger)


def fark(alan: str, eski: str | None, yeni: str | None) -> list[dict]:
    """Okunacak hâldeki iki değerin farkı. Değer değişmediyse liste boştur."""
    eski, yeni = _dolu(eski), _dolu(yeni)
    return [] if eski == yeni else [{"alan": alan, "eski": eski, "yeni": yeni}]


def form_farklari(alanlar: dict, eski: dict, yeni: dict) -> list[dict]:
    """Formun değişen alanları, formdaki sırayla. `alanlar` form şemasının `properties` bölümüdür.

    İki sözlük alanların ham değerlerini taşır. Sözlükte olmayan alan boş sayılır.
    """
    return [
        {"alan": tanim["title"], "eski": deger_metni(tanim, eski.get(ad)), "yeni": deger_metni(tanim, yeni.get(ad))}
        for ad, tanim in sorted(alanlar.items(), key=lambda x: x[1].get("x-sira", 0))
        if tanim.get("format") != "password" and _dolu(eski.get(ad)) != _dolu(yeni.get(ad))
    ]


def _kes(metin: str | None, bas: int) -> str | None:
    if metin is None or len(metin) <= DEGER_EN_UZUN:
        return metin
    son = bas + DEGER_EN_UZUN
    return ("… " if bas else "") + metin[bas:son] + (KESILDI if son < len(metin) else "")


def _fark_basi(eski: str | None, yeni: str | None) -> int:
    """Uzun iki metnin başı aynıysa kesit farkın olduğu yerden başlar. Yoksa iki değer aynı görünürdü."""
    if not eski or not yeni or eski[:DEGER_EN_UZUN] != yeni[:DEGER_EN_UZUN]:
        return 0
    ortak = next((i for i, (x, y) in enumerate(zip(eski, yeni)) if x != y), min(len(eski), len(yeni)))
    return max(0, ortak - FARK_ONCESI)


def sinirla(degisiklikler: list[dict]) -> list[dict]:
    """Uzun değerleri keser. Toplam sınırı aşan alanların değeri yazılmaz, sayısı yazılır."""
    sonuc, toplam = [], 0
    for sira, d in enumerate(degisiklikler):
        bas = _fark_basi(d["eski"], d["yeni"])
        satir = {"alan": d["alan"], "eski": _kes(d["eski"], bas), "yeni": _kes(d["yeni"], bas)}
        toplam += sum(len(x or "") for x in satir.values())
        if toplam > TOPLAM_EN_UZUN:
            kalan = len(degisiklikler) - sira
            return [*sonuc, {"alan": SIGMAYAN, "eski": None, "yeni": f"{kalan} alan daha değişti. Değerleri uzun olduğu için yazılmadı."}]
        sonuc.append(satir)
    return sonuc


def oku(ham: str | None) -> list[dict]:
    """Tablodaki JSON metni. Bu özellikten önce yazılan satırda liste boştur."""
    try:
        deger = json.loads(ham) if ham else []
    except ValueError:
        return []
    return deger if isinstance(deger, list) else []
