"""Pano sütunlarının sınırlı cevabı: `GET /crm/gruplar`.

Altı yeni sorgu değeri vardır. Hepsi isteğe bağlıdır:
`kart_boyutu`, `kart_sayfasi`, `grup`, `sutun_sayfasi`, `sutun_boyutu` ve `ara`.
- Hiçbiri gönderilmezse yanıt eskisiyle bayt bayt aynıdır. İş `gorunum.gruplar` işlevine gider.
- Biri gönderilirse cevap sınırlıdır: en çok `sutun_boyutu` sütun ve her sütunda en çok `kart_boyutu` kart gelir.
  Sütunun `sayi` alanı sütundaki bütün kartları sayar. `toplam` bütün sütunlardaki kartları sayar.
- `grup` gönderilirse yalnız o sütun gelir. `kart_sayfasi` o sütunun sonraki kartlarını getirir.
Sayaç cümlelerini backend yazar. Kalıp liste sayfalarının kalıbıdır: `sayfalama.py`.
Üç cümle vardır: sütunun kartları (`gruplar[].kartlar.cumle`), sütunlar (`sutunlar.cumle`) ve pano (`cumle`).
Tek sütun isteğinde `sutunlar` ve `cumle` boştur.

Sınırlı cevap liste uçlarının deposunu kullanmaz. O depo bütün kayıtları bütün alanlarıyla okur.
Sınırlı cevap liste sayfalarının dizin sorgusunu kullanır: `liste_sayfalari.py`.
Dizin sorgusu görünen kayıtların yalnız kod, sütun, sıra ve arama alanlarını okur.
Görme ölçütü sorgunun içindedir: `ozet_sorgulari.Kapsam`. Öteki projenin ve başka ortağın kaydı dizine hiç girmez.
Bu yüzden o kayıt hiçbir sütuna, hiçbir sayıya ve aramaya giremez.

Gruplama, arama ve sıralama dizinde, bellekte yapılır. Türkçe alfabe sırası veritabanının sırasıyla aynı değildir.
Arama metni ve `grup` değeri hiçbir sorguya yazılmaz. Sorgu sayısı sınırlara ve kayıt sayısına bağlı değildir.

Sıra sabittir. Sütunların sırası eski cevaptaki sıradır. Kartlar koda göre dizilir.
Görev kartları güne, günler eşitse koda göre dizilir. Kişi sütunları kurumun adına, adlar eşitse koduna göre dizilir.

Bütün işlevler yalnız okur.
"""

from dataclasses import dataclass
from typing import Callable

from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.crm import gorunum, liste_sayfalari, sayfalama
from sales_partner_core.crm.depo import Depo, tr_anahtar
from sales_partner_core.crm.kayitlar import zaman
from sales_partner_core.crm.ozet_sorgulari import GOREV, Sorgular, okuma_izni
from sales_partner_core.crm.sabitler import ADAY_DURUM_ADLARI

VARSAYILAN_KART_BOYUTU = 10
VARSAYILAN_SUTUN_BOYUTU = 12
EN_BUYUK_KART_BOYUTU = 200
EN_BUYUK_SUTUN_BOYUTU = 200
GRUP_EN_UZUN = 140
KURUMSUZ_ADI = "Kurumu olmayanlar"
# Liste -> (okuma izni sorulan tablo, aranan alanlar). Aranan alanlar liste ucunun aradığı alanlardır.
LISTELER = {
    "aday": ("CRM Lead", ("ad", "kurum_adi")),
    "kisi": ("Contact", ("ad", "kurum_adi")),
    "kurum": ("CRM Organization", ("ad", "sehir")),
    "gorev": (GOREV, ("baslik", "kayit_adi")),
}


@dataclass(frozen=True)
class Istek:
    """Okunmuş sorgu değerleri. `grup` doluysa yalnız o sütun istenmiştir ve `sutun` boştur."""

    kart_boyutu: int
    kart_sayfasi: int
    grup: str | None
    sutun: tuple[int, int] | None
    aranan: str


@dataclass(frozen=True)
class Pano:
    """Bir listenin panosu: sütunlar ve kartların sütunu ile sırası."""

    # Sütunlar, panodaki sırayla: `(kod, ad)`.
    sutunlar: list
    # Kartın sütun kodu.
    grup: Callable[[dict], str]
    # Kartın sütun içindeki sırası. Son parça kayıt kodudur: sıra hep sabittir.
    sira: Callable[[dict], tuple]


def _hata(kod: str, mesaj: str) -> ApiHatasi:
    return ApiHatasi(400, kod, mesaj)


def istek_oku(kart_boyutu, kart_sayfasi, grup, sutun_sayfasi, sutun_boyutu, ara) -> Istek:
    """Sorgu değerlerini okur. Geçersiz değer 400 verir. Hatanın metni yanıtın cümlesidir."""
    boyut = VARSAYILAN_KART_BOYUTU if kart_boyutu is None else sayfalama.sayi_oku(kart_boyutu, 1, EN_BUYUK_KART_BOYUTU)
    if boyut is None:
        raise _hata("kart-gecersiz", f"Kart sayısı 1 ile {EN_BUYUK_KART_BOYUTU} arasında bir tam sayı olmalı.")
    if grup is not None and (not isinstance(grup, str) or not grup or len(grup) > GRUP_EN_UZUN):
        raise _hata("grup-gecersiz", f"Sütunun kodu boş olamaz ve en çok {GRUP_EN_UZUN} harf olabilir.")
    if kart_sayfasi is not None and grup is None:
        raise _hata("kart-gecersiz", "Kart sayfasını sütunun koduyla birlikte gönderin.")
    sayfa = 1 if kart_sayfasi is None else sayfalama.sayi_oku(kart_sayfasi)
    if sayfa is None:
        raise _hata("kart-gecersiz", "Kart sayfası 1 ya da daha büyük bir tam sayı olmalı.")
    if grup is not None:
        if sutun_sayfasi is not None or sutun_boyutu is not None:
            raise _hata("sutun-gecersiz", "Tek sütun isteğinde sütun sayfası ve sütun sayısı gönderilmez.")
        return Istek(boyut, sayfa, grup, None, sayfalama.arama_oku(ara))
    sutun_no = 1 if sutun_sayfasi is None else sayfalama.sayi_oku(sutun_sayfasi)
    if sutun_no is None:
        raise _hata("sutun-gecersiz", "Sütun sayfası 1 ya da daha büyük bir tam sayı olmalı.")
    sutun_adedi = VARSAYILAN_SUTUN_BOYUTU if sutun_boyutu is None else sayfalama.sayi_oku(sutun_boyutu, 1, EN_BUYUK_SUTUN_BOYUTU)
    if sutun_adedi is None:
        raise _hata("sutun-gecersiz", f"Sütun sayısı 1 ile {EN_BUYUK_SUTUN_BOYUTU} arasında bir tam sayı olmalı.")
    return Istek(boyut, 1, None, (sutun_no, sutun_adedi), sayfalama.arama_oku(ara))


def _kod_sirasi(k: dict) -> tuple:
    return (k["kod"],)


def _dizin(b: Baglam, liste: str) -> tuple[Depo, list[dict]]:
    """Görünen kayıtların dizini. Görme ölçütü sorgunun içindedir. Tablonun okuma izni önce sorulur."""
    okuma_izni(LISTELER[liste][0])
    d = Depo(b)
    s = Sorgular(d, d.bugun)
    if liste == "aday":
        return d, liste_sayfalari.aday_dizini(d, s, is_gunu=False)
    if liste == "kisi":
        return d, liste_sayfalari.kisi_dizini(s)
    if liste == "kurum":
        return d, liste_sayfalari.kurum_dizini(s)
    return d, liste_sayfalari.gorev_dizini(s)


def _pano(liste: str, d: Depo, kartlar: list[dict]) -> Pano:
    """Listenin sütunlarını ve kart sırasını kurar. Kurallar `gorunum.gruplar` işlevindeki kurallardır."""
    if liste == "aday":
        return Pano(list(ADAY_DURUM_ADLARI.items()), lambda a: a["durum"], _kod_sirasi)
    if liste == "kisi":
        # Kurumu olmayan ya da kurumu görülemeyen kişiler son sütundadır.
        kurumlar = {k["kurum_kodu"]: k["kurum_adi"] for k in kartlar if k["kurum_kodu"]}
        sutunlar = sorted(kurumlar.items(), key=lambda kurum: (tr_anahtar(kurum[1]), kurum[0]))
        if any(not k["kurum_kodu"] for k in kartlar):
            sutunlar.append((gorunum.KURUMSUZ, KURUMSUZ_ADI))
        return Pano(sutunlar, lambda k: k["kurum_kodu"] or gorunum.KURUMSUZ, _kod_sirasi)
    if liste == "kurum":
        sehirler = sorted({k["sehir"] for k in kartlar}, key=lambda sehir: (tr_anahtar(sehir), sehir))
        return Pano([(sehir, sehir) for sehir in sehirler], lambda k: k["sehir"], _kod_sirasi)
    # Tamamlanan görev ayrı sütundadır. Açık görev gününe göre dizilir. Kural `kayitlar.gorev_grubu` ile aynıdır.
    return Pano(
        list(gorunum.GOREV_GRUP_ADLARI.items()),
        lambda g: "tamamlandi" if g["durum"] == "tamamlandi" else zaman(d, g["gun"]),
        lambda g: (g["gun"], g["kod"]),
    )


def _sinirli(b: Baglam, liste: str, istek: Istek, kodlar: set[str] | None) -> dict:
    d, dizin = _dizin(b, liste)
    if kodlar is not None:
        dizin = [k for k in dizin if k["kod"] in kodlar]
    alanlar = LISTELER[liste][1]
    kartlar = [k for k in dizin if sayfalama.aramaya_uyar(istek.aranan, *(k[alan] for alan in alanlar))]
    pano = _pano(liste, d, kartlar)
    kovalar: dict[str, list[dict]] = {kod: [] for kod, _ in pano.sutunlar}
    for kart in kartlar:
        kova = kovalar.get(pano.grup(kart))
        # Sütunu olmayan kart panoda yer almaz ve sayılmaz. Örnek: durumu beş durumdan biri olmayan aday.
        # Eski cevap da o adayı hiçbir sütuna koymaz ve toplamda saymaz.
        if kova is not None:
            kova.append(kart)
    toplam = sum(len(kova) for kova in kovalar.values())
    if istek.grup is not None:
        secilen = [sutun for sutun in pano.sutunlar if sutun[0] == istek.grup]
        if not secilen:
            # Başka projenin sütunu da bu yanıtı alır: sütunun varlığı söylenmez.
            raise ApiHatasi(404, "grup-yok", "Bu sütun bulunamadı.")
        sutun_bilgisi, pano_cumlesi = None, None
    else:
        secilen = sayfalama.dilim(pano.sutunlar, istek.sutun)
        sutun_bilgisi = sayfalama.sayac_bilgisi(sayfalama.SUTUN_ADLARI, len(pano.sutunlar), istek.sutun)
        # Panonun cümlesi: ilk sütun sayfasından bu sayfanın sonuna kadar olan sütunlarda görünen kartlar sayılır.
        # Her sütunda ilk `kart_boyutu` kart görünür. Kural liste sayfalarındaki `gorunen` kuralıyla aynıdır.
        yuklenen = pano.sutunlar[: istek.sutun[0] * istek.sutun[1]]
        gorunen = sum(min(len(kovalar[kod]), istek.kart_boyutu) for kod, _ in yuklenen)
        pano_cumlesi = sayfalama.sayfa_cumlesi(liste, toplam, gorunen)
    kart_istegi = (istek.kart_sayfasi, istek.kart_boyutu)
    gruplar = []
    for kod, ad in secilen:
        sirali = sorted(kovalar[kod], key=pano.sira)
        gruplar.append(
            {
                "kod": kod,
                "ad": ad,
                "sayi": len(sirali),
                "kayit_kodlari": [k["kod"] for k in sayfalama.dilim(sirali, kart_istegi)],
                "kartlar": sayfalama.sayfa_bilgisi(liste, len(sirali), kart_istegi),
            }
        )
    return {
        "gruplar": gruplar,
        "toplam": toplam,
        # Tek sütun isteğinde sütun bilgisi ve pano cümlesi boştur. O cevabın cümlesi sütunun kendi cümlesidir.
        "sutunlar": sutun_bilgisi,
        "cumle": pano_cumlesi,
    }


def _suz(liste: str, govde: dict, kodlar: set[str] | None) -> dict:
    """Sınırsız cevabı filtreye uyan kayıtlara indirir. Kurum ve şehir sütunu boş kalırsa cevaptan çıkar."""
    if kodlar is None:
        return govde
    sonuc = []
    for grup in govde["gruplar"]:
        kalan = [kod for kod in grup["kayit_kodlari"] if kod in kodlar]
        if kalan or liste in ("aday", "gorev"):
            sonuc.append({**grup, "sayi": len(kalan), "kayit_kodlari": kalan})
    return {**govde, "gruplar": sonuc, "toplam": sum(g["sayi"] for g in sonuc)}


def gruplar(b: Baglam, liste: str | None, kart_boyutu=None, kart_sayfasi=None, grup=None, sutun_sayfasi=None, sutun_boyutu=None, ara=None, kosul=None) -> dict:
    """`GET /crm/gruplar`. Yeni sorgu değeri yoksa yanıt eskisiyle aynıdır. Varsa cevap sınırlıdır.

    `kosul` listenin koşullu filtresidir. Kartlar, sayılar ve toplam yalnız filtreye uyan kayıtları kapsar.
    """
    if liste not in LISTELER:
        raise gorunum.liste_gecersiz()
    bulunan = liste_sayfalari.suzulen_kodlar(b, liste, kosul)
    kodlar = None if bulunan is None else set(bulunan)
    yeni = (kart_boyutu, kart_sayfasi, grup, sutun_sayfasi, sutun_boyutu, ara)
    if all(deger is None for deger in yeni):
        return _suz(liste, gorunum.gruplar(b, liste), kodlar)
    return _sinirli(b, liste, istek_oku(*yeni), kodlar)
