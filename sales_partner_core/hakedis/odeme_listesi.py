"""Ödemeler listesi: bekleyen ve yapılan ödemelerin sayfaları, özeti, gün başlıkları ve sayaç cümlesi. Saf Python'dur.

`GET /odemeler` ucu bu dosyayı kullanır. Uç `uclar_odeme.odemeleri_getir` işlevidir.
- `durum` verilmezse yanıt eskisi gibidir: bütün talepler gelir ve yeni ay öncedir. Yanıta yalnız `durum_ozeti` eklenir.
- `durum` verilirse yalnız o listenin istenen sayfası gelir. Sıralamayı, sayfayı ve sayıları backend verir.
- Bekleyen listede durumu "ödendi" olmayan talepler vardır. Yapılan listede durumu "ödendi" olan talepler vardır.
- Son sayfadan sonraki sayfa boş liste döner. Hata dönmez.

Bu dosya talepleri süzmez. Talepler çağırana göre süzülmüş gelir: ortak kendi taleplerini, yönetim ekibi projenin
taleplerini alır. Süzme `uclar_odeme.gorunen_talepler` işlevindedir. Özet ve sayılar yalnız o talepleri sayar.

Kaynak: frontend deposundaki `src/baglanti/api/mock/odemeler.ts` dosyası.
"""

from __future__ import annotations

import re

from .hata import Hata
from .sayi import yuvarla

# Bir sayfadaki ödeme sayısı. Değer frontend'in örnek API'sindeki değerdir.
SAYFA_BOYU = 12
LISTELER = ("bekleyen", "yapilan")
OZET_ALANLARI = (
    "bekleyen_sayisi", "bekleyen_toplam", "siradaki_odeme_tarihi", "siradaki", "belge_bekleyen_ay", "yapilan_sayisi", "cok_ortakli",
)  # fmt: skip
_TAM_SAYI = re.compile(r"[0-9]{1,9}")


def tr_sira(metin: str):
    """Türkçe alfabe sırası. Kural `uclar_kisiler.tr_sira` kuralıdır. O dosya bu dosyayı dolaylı içe aktarır."""
    from .uclar_kisiler import tr_sira as sira

    return sira(metin)


def durum_gecersiz() -> Hata:
    return Hata(400, "durum-gecersiz", "Liste bekleyen ya da yapilan olmalı.")


def sayfa_gecersiz() -> Hata:
    return Hata(400, "sayfa-gecersiz", "Sayfa 1 ya da daha büyük bir tam sayı olmalı.")


def sayfa_oku(deger) -> int:
    """İstenen sayfa. Verilmezse 1 sayılır. Değer 1 ya da daha büyük bir tam sayı değilse 400 verir."""
    if deger is None:
        return 1
    metin = str(deger)
    if not _TAM_SAYI.fullmatch(metin) or int(metin) < 1:
        raise sayfa_gecersiz()
    return int(metin)


def sayi_metni(sayi: int) -> str:
    """Tam sayıyı Türkçe biçimle yazar: `5.100`."""
    return f"{sayi:,}".replace(",", ".")


def sayac_cumlesi(toplam: int, gorunen: int) -> str:
    """Kaç ödemenin göründüğünü söyler. Frontend cümleyi değiştirmeden yazar."""
    if toplam <= 0:
        return "Gösterilecek ödeme yok."
    if toplam == 1:
        return "1 ödeme görünüyor."
    if gorunen >= toplam:
        return f"{sayi_metni(toplam)} ödemenin hepsi görünüyor."
    return f"{sayi_metni(toplam)} ödemenin {sayi_metni(gorunen)} tanesi görünüyor."


def bekleyen_sirasi(t: dict):
    """Bekleyen liste: ödeme günü yakın olan önce gelir. Sonra eski ay, sonra ad sırası, sonra talep numarası."""
    return (t["odeme_tarihi"], t["ay"], tr_sira(t["ortak_adi"]), t["no"])


def sirala(talepler: list, liste: str) -> list:
    """İstenen listenin talepleri, sırasıyla. Yapılan listede yeni ödeme günü ve yeni ay önce gelir."""
    if liste == "bekleyen":
        return sorted((t for t in talepler if t["durum"] != "odendi"), key=bekleyen_sirasi)
    # Önce ad ve numara, sonra gün ve ay tersine sıralanır. Sıralama kararlıdır: ad sırası günün içinde korunur.
    ada_gore = sorted((t for t in talepler if t["durum"] == "odendi"), key=lambda t: (tr_sira(t["ortak_adi"]), t["no"]))
    return sorted(ada_gore, key=lambda t: (t["odeme_tarihi"], t["ay"]), reverse=True)


def hakedis_toplami(talepler: list) -> float:
    """Taleplerin hakediş toplamı. KDV ve stopaj dahil değildir."""
    return yuvarla(sum(t["tutar"] for t in talepler))


def durum_ozeti(b, talepler: list, dokumlu) -> dict:
    """Bekleyen ve yapılan ödemelerin özeti. Özet listeye ve sayfaya bağlı değildir.

    `dokumlu` talebe vergi dökümünü ekleyen işlevdir. Cevapta birden çok ortak varsa belgesi beklenen ay yazılmaz.
    """
    bekleyenler = sirala(talepler, "bekleyen")
    cok_ortakli = bool(b.personel) or len({t["ortak_kodu"] for t in talepler}) > 1
    ilk = bekleyenler[0] if bekleyenler else None
    belge_bekleyen = next((t for t in bekleyenler if t["belge_durumu"] == "bekleniyor"), None)
    return {
        "bekleyen_sayisi": len(bekleyenler),
        "bekleyen_toplam": hakedis_toplami(bekleyenler),
        "siradaki_odeme_tarihi": ilk["odeme_tarihi"] if ilk else None,
        "siradaki": dokumlu(ilk) if ilk else None,
        "belge_bekleyen_ay": belge_bekleyen["ay"] if belge_bekleyen and not cok_ortakli else None,
        "yapilan_sayisi": len(talepler) - len(bekleyenler),
        "cok_ortakli": cok_ortakli,
    }


def liste_sayfasi(talepler: list, liste: str, sayfa: int, dokumlu) -> dict:
    """İstenen listenin bir sayfası. Gün başlıkları sayfadaki satırların günleridir.

    Günün sayısı ve toplamı o günün listedeki bütün ödemelerini kapsar. Yalnız gelen sayfayı kapsamaz.
    """
    hepsi = sirala(talepler, liste)
    toplam = len(hepsi)
    satirlar = hepsi[(sayfa - 1) * SAYFA_BOYU : sayfa * SAYFA_BOYU]
    gorunen = min(toplam, sayfa * SAYFA_BOYU)
    gunler = []
    for gun in dict.fromkeys(t["odeme_tarihi"] for t in satirlar):
        gunun_odemeleri = [t for t in hepsi if t["odeme_tarihi"] == gun]
        gunler.append({"odeme_tarihi": gun, "sayi": len(gunun_odemeleri), "toplam": hakedis_toplami(gunun_odemeleri)})
    return {
        "odeme_talepleri": [dokumlu(t) for t in satirlar],
        "gunler": gunler,
        "toplam": toplam,
        "gorunen": gorunen,
        "sayfa": sayfa,
        "sayfa_sayisi": max(1, -(-toplam // SAYFA_BOYU)),
        "cumle": sayac_cumlesi(toplam, gorunen),
    }


def yanit(b, talepler: list, ozet: dict, durum, sayfa, dokumlu) -> dict:
    """`GET /odemeler` gövdesi. `talepler` çağıranın görebildiği taleplerdir. Yeni ay öncedir."""
    if durum is not None and durum not in LISTELER:
        raise durum_gecersiz()
    sayfa_no = sayfa_oku(sayfa)
    ortak = {"ozet": ozet, "durum_ozeti": durum_ozeti(b, talepler, dokumlu)}
    if durum is None:
        return {**ortak, "odeme_talepleri": [dokumlu(t) for t in talepler]}
    return {**ortak, **liste_sayfasi(talepler, durum, sayfa_no, dokumlu)}
