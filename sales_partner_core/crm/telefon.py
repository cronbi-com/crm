"""Ülke kodu yazılmamış Türkiye numarasını tamamlar.

Türkiye'deki listelerin çoğu numarayı "0532 ..." ya da "532 ..." diye yazar. Frappe ülke kodu olmayan
numarayı kabul etmez. İçe aktarma bu numaraları "+90" ile tamamlar.

Yalnız kesin yazımlar tamamlanır: 10 hane, "0" ile 11 hane, "90" ile 12 hane ve "0090" ile 14 hane.
Türkiye'de alan kodu 2, 3, 4, 5 ya da 8 ile başlar. Öteki yazımlar tahmin edilmez.
"""

import re

_YAZIM = re.compile(r"(?:0090|90|0)?([2-58][0-9]{9})")
_AYRAC = re.compile(r"[\s()./-]+")
# Excel sayı hücresini "5321234567.0" diye verebilir.
_EXCEL_SAYISI = re.compile(r"([0-9]{10}|[0-9]{12})[.,]0+")


def turkiye_numarasi(metin) -> str | None:
    """Tamamlanan numara: "+90 532 123 45 67". Numara tamamlanmadıysa `None` döner."""
    metin = str(metin or "").strip()
    sayi = _EXCEL_SAYISI.fullmatch(metin)
    bulunan = _YAZIM.fullmatch(sayi[1] if sayi else _AYRAC.sub("", metin))
    if not bulunan:
        return None
    no = bulunan[1]
    return f"+90 {no[:3]} {no[3:6]} {no[6:8]} {no[8:]}"


def numara_anahtari(metin) -> str:
    """Karşılaştırma anahtarı. Aynı numaranın bütün yazımları aynı anahtarı verir."""
    metin = str(metin or "")
    return re.sub(r"[^0-9+]", "", turkiye_numarasi(metin) or metin)
