"""Cümle, sayı ve tarih yardımcıları.

Ön yüzün örnek API'sindeki `bicim.ts` ile aynı sonucu verir.
"""

import datetime
from decimal import ROUND_HALF_UP, Decimal

AY_ADLARI = [
    "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
    "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık",
]
GUN_ADLARI = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"]


def kucuk(metin: str) -> str:
    """Türkçe küçük harf. `I` harfi `ı`, `İ` harfi `i` olur."""
    return metin.replace("I", "ı").replace("İ", "i").lower()


def _yuvarla(sayi: float, hane: int) -> Decimal:
    return Decimal(repr(sayi)).quantize(Decimal(1).scaleb(-hane), rounding=ROUND_HALF_UP)


def _tr_bicim(d: Decimal, en_az_hane: int, en_cok_hane: int) -> str:
    isaret = "-" if d < 0 else ""
    d = abs(d)
    metin = f"{d:.{en_cok_hane}f}"
    tam, _, kesir = metin.partition(".")
    kesir = kesir.rstrip("0")
    if len(kesir) < en_az_hane:
        kesir = kesir.ljust(en_az_hane, "0")
    gruplar = []
    while len(tam) > 3:
        gruplar.insert(0, tam[-3:])
        tam = tam[:-3]
    gruplar.insert(0, tam)
    sonuc = ".".join(gruplar)
    if kesir:
        sonuc += "," + kesir
    return isaret + sonuc


def tutar_metni(sayi: float) -> str:
    """`862976.37` sayısını `862.976,37 ₺` yazar."""
    return f"{_tr_bicim(_yuvarla(sayi, 2), 2, 2)} ₺"


def sayi_metni(sayi: float, en_cok_hane: int = 2) -> str:
    """En çok iki ondalıkla yazar. `0.05 * 100` için `5` yazar."""
    return _tr_bicim(_yuvarla(sayi, en_cok_hane), 0, en_cok_hane)


def kurus(sayi: float) -> float:
    return float(_yuvarla(sayi, 2))


def kurussuz_tutar_metni(sayi: float) -> str:
    """Tam tutarı kuruşsuz yazar: `30.000 ₺`. Kuruşlu tutarı iki haneyle yazar."""
    k = kurus(sayi)
    if k == int(k):
        return f"{_tr_bicim(Decimal(int(k)), 0, 0)} ₺"
    return tutar_metni(k)


def para_metni(sayi: float) -> str:
    return kurussuz_tutar_metni(sayi)


def yuzde_metni(oran: float) -> str:
    return f"%{sayi_metni(kurus(oran * 100))}"


def ay_metni(ay: str) -> str:
    yil, no = ay.split("-")[:2]
    return f"{AY_ADLARI[int(no) - 1]} {int(yil)}"


def gun_metni(tarih: str) -> str:
    """`2026-11-30` tarihini `30 Kasım 2026 Pazartesi` yazar."""
    yil, ay, gun = (int(x) for x in tarih.split("-"))
    gun_adi = GUN_ADLARI[datetime.date(yil, ay, gun).weekday()]
    return f"{gun} {AY_ADLARI[ay - 1]} {yil} {gun_adi}"


def ay_ekle(ay: str, n: int) -> str:
    yil, no = (int(x) for x in ay.split("-"))
    t = yil * 12 + (no - 1) + n
    return f"{t // 12:04d}-{t % 12 + 1:02d}"


def ayin_son_gunu(ay: str) -> str:
    yil, no = (int(x) for x in ay.split("-"))
    sonraki = datetime.date(yil + (no // 12), no % 12 + 1, 1)
    return (sonraki - datetime.timedelta(days=1)).isoformat()


def odeme_tarihi(ay: str) -> str:
    """Bir ayın hakedişi sonraki ayın son günü ödenir."""
    return ayin_son_gunu(ay_ekle(ay, 1))
