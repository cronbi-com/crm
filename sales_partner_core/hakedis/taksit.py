"""Ödeme takvimi: ayarın okunması ve denetimi, hakedişin taksitlere bölünmesi ve vade. Saf Python'dur.

Kural üç parçadır:
- `olay`: gün sayımını başlatan iş. `musteri_odemesi` ödemenin günüdür. `ay_kapanisi` ayın son günüdür.
- `kosul`: `iade_yoksa`. Müşteri ödemesini geri alırsa taksit azalır ya da iptal olur.
- `taksitler`: `[{"oran": 0.7, "gun": 14}, {"oran": 0.3, "gun": 60}]`. Oranların toplamı 1 olur.

Eski ayar iki taksitlidir: `ilk_odeme_orani`, `ilk_odeme_gunu` ve `kalan_odeme_gunu`. Bu ayar da okunur.
Taksitlerin ödeme taleplerine dağılımı `odeme_plani.py` dosyasındadır.
"""

from __future__ import annotations

import math
from decimal import ROUND_HALF_UP, Decimal

from . import sayi
from .hata import Hata

BLOK = "odeme-takvimi"
OLAYLAR = ("musteri_odemesi", "ay_kapanisi")
KOSULLAR = ("iade_yoksa",)
EN_COK_TAKSIT = 6
EN_COK_GUN = 365
KURUS = Decimal("0.01")
ESKI_ALANLAR = ("ilk_odeme_orani", "ilk_odeme_gunu", "kalan_odeme_gunu")
ALANLAR = ("olay", "kosul", "taksitler", "asgari_tutar")


def _sayi_mi(x) -> bool:
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


def _gun_mu(x) -> bool:
    return _sayi_mi(x) and float(x).is_integer() and x >= 1


def _hata(mesaj: str) -> Hata:
    return Hata(400, "takvim-gecersiz", mesaj)


def _yeni_bicim(a: dict) -> dict:
    """Eski iki taksitli ayarı yeni biçime çevirir. Yeni biçimdeki ayarda eksik olay ve koşulu doldurur."""
    if "taksitler" in a:
        taksitler = a["taksitler"]
    else:
        ilk = a.get("ilk_odeme_orani")
        ilk = 1 if ilk is None else ilk
        kalan_gun = a.get("kalan_odeme_gunu")
        if not _sayi_mi(ilk) or ilk == 1 or kalan_gun is None:
            # Eski ayarda kalan gün yoksa tutarın tamamı ilk günde ödenirdi.
            taksitler = [{"oran": 1 if _sayi_mi(ilk) and 0 < ilk <= 1 else ilk, "gun": a.get("ilk_odeme_gunu")}]
        else:
            kalan = sayi.tam_sayi_yaz(float(1 - Decimal(str(ilk))))
            taksitler = [{"oran": ilk, "gun": a.get("ilk_odeme_gunu")}, {"oran": kalan, "gun": kalan_gun}]
    return {
        "olay": a.get("olay", OLAYLAR[0]),
        "kosul": a.get("kosul", KOSULLAR[0]),
        "taksitler": taksitler,
        "asgari_tutar": a.get("asgari_tutar"),
    }


def denetle(ayarlar) -> dict:
    """Ödeme takvimi ayarını denetler ve yeni biçimde döner. Ayar yanlışsa 400 verir."""
    if not isinstance(ayarlar, dict):
        raise _hata("Ödeme takviminin ayarlarını gönderin.")
    bilinmeyen = [a for a in ayarlar if a not in ALANLAR and a not in ESKI_ALANLAR]
    if bilinmeyen:
        raise _hata("Ödeme takviminde bilinmeyen bir ayar var. Sayfayı yenileyin.")
    a = _yeni_bicim(ayarlar)
    if a["olay"] not in OLAYLAR:
        raise _hata("Gün sayımını başlatan olayı seçin. Müşterinin ödemesini ya da ay kapanışını seçebilirsiniz.")
    if a["kosul"] not in KOSULLAR:
        raise _hata("Ödeme koşulu “iade yoksa” olmalı.")
    taksitler = a["taksitler"]
    if not isinstance(taksitler, list) or not taksitler:
        raise _hata("En az bir taksit ekleyin.")
    if len(taksitler) > EN_COK_TAKSIT:
        raise _hata(f"En çok {EN_COK_TAKSIT} taksit ekleyebilirsiniz.")
    temiz = []
    onceki_gun = 0
    for i, t in enumerate(taksitler, start=1):
        if not isinstance(t, dict):
            raise _hata(f"{i}. taksitin oranını ve gününü yazın.")
        oran, gun = t.get("oran"), t.get("gun")
        if not _sayi_mi(oran) or not 0 < oran <= 1:
            raise _hata(f"{i}. taksitin oranı %0’dan büyük olmalı. Oran en çok %100 olabilir.")
        if Decimal(str(oran)) != Decimal(str(oran)).quantize(Decimal("0.0001")):
            raise _hata(f"{i}. taksitin oranında virgülden sonra en çok iki basamak yazın. Örnek: %33,33.")
        if not _gun_mu(gun):
            raise _hata(f"{i}. taksitin günü 1 ya da daha büyük bir tam sayı olmalı.")
        if gun > EN_COK_GUN:
            raise _hata(f"{i}. taksitin günü en çok {EN_COK_GUN} olabilir.")
        if gun <= onceki_gun:
            raise _hata(f"{i}. taksitin günü önceki taksitin gününden sonra olmalı.")
        onceki_gun = gun
        temiz.append({"oran": sayi.tam_sayi_yaz(oran), "gun": int(gun)})
    toplam = sum(Decimal(str(t["oran"])) for t in temiz)
    if toplam != 1:
        yuzde = sayi.sayi_metni(float(toplam * 100))
        raise _hata(f"Taksitlerin toplamı %100 olmalı. Şimdi toplam %{yuzde}.")
    asgari = a["asgari_tutar"]
    if asgari is not None and (not _sayi_mi(asgari) or asgari < 0):
        raise _hata("Asgari ödeme tutarı 0 ya da daha büyük bir sayı olmalı. Sınır yoksa alanı boş bırakın.")
    return {"olay": a["olay"], "kosul": a["kosul"], "taksitler": temiz, "asgari_tutar": asgari}


def oku(ayarlar):
    """Kayıttaki ayarı yeni biçimde okur. Ayar anlaşılmazsa `None` döner."""
    try:
        return denetle(ayarlar)
    except Hata:
        return None


def kuralin_takvimi(kural_seti):
    """Kural sürümünün ödeme takvimi. Blok yoksa `None` döner. O zaman ay sonu ödemesi sürer."""
    for blok in (kural_seti or {}).get("bloklar") or []:
        if blok.get("tur") == BLOK:
            return oku(blok.get("ayarlar"))
    return None


def bol(tutar: float, oranlar) -> list:
    """Tutarı oranlara böler. Her taksit kuruşa yuvarlanır. Kuruş farkı son taksittedir."""
    toplam = Decimal(str(tutar)).quantize(KURUS, ROUND_HALF_UP)
    kalan = toplam
    paylar = []
    for oran in list(oranlar)[:-1]:
        pay = min((toplam * Decimal(str(oran))).quantize(KURUS, ROUND_HALF_UP), kalan)
        paylar.append(float(pay))
        kalan -= pay
    return [*paylar, float(kalan)]


def vade(takvim: dict, olay_gunu: str, ay: str, gun: int) -> str:
    """Taksitin vadesi. Sayım müşterinin ödeme gününden ya da ayın son gününden başlar."""
    baslangic = olay_gunu if takvim["olay"] == "musteri_odemesi" else sayi.ayin_son_gunu(ay)
    return sayi.gun_ekle(baslangic, gun)


def ozet(takvim: dict) -> str:
    """Takvimin yalın Türkçe anlatımı. Örnek API aynı cümleleri yazar."""
    baslangic = "Müşterinin ödemesinden" if takvim["olay"] == "musteri_odemesi" else "Ayın son gününden"
    taksitler = takvim["taksitler"]
    if len(taksitler) == 1:
        cumleler = [f"{baslangic} sonraki {taksitler[0]['gun']}. gün hakedişin tamamı ödenir."]
    else:
        ilk = taksitler[0]
        cumleler = [f"{baslangic} sonraki {ilk['gun']}. gün hakedişin {sayi.yuzde_metni(ilk['oran'])} kısmı ödenir."]
        cumleler += [f"{t['gun']}. gün {sayi.yuzde_metni(t['oran'])} kısmı ödenir." for t in taksitler[1:]]
    cumleler.append("Tutar ay kapanınca kesinleşir. Vade erken gelirse taksit, tutar kesinleşince ödenir.")
    cumleler.append("İade olursa taksit azalır ya da iptal olur.")
    if takvim["asgari_tutar"]:
        cumleler.append(f"{sayi.kurussuz_tutar_metni(takvim['asgari_tutar'])} altındaki ödeme sonraki ödemeye eklenir.")
    return " ".join(cumleler)
