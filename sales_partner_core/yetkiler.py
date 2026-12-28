"""Ekran yetkileri. Tablo ön yüzün `yetkiler.ts` dosyasıyla ve 0009 kararıyla aynıdır."""

from sales_partner_core.baglam import ApiHatasi, Baglam

CEVAP = ["bugun.cevap"]
KENDI_CEVABI = [*CEVAP, "bugun.cevap.kendi"]
SIRKET_CEVABI = [*CEVAP, "bugun.cevap.sirket"]
RAKAMLAR = ["bugun.rakamlar"]
KENDI_RAKAMLARI = [*RAKAMLAR, "bugun.rakamlar.kendi"]
SIRKET_RAKAMLARI = [*RAKAMLAR, "bugun.rakamlar.sirket"]
SEVIYE = ["bugun.seviye", "bugun.seviye.durum"]
YAPILACAKLAR = ["bugun.yapilacaklar", "bugun.yapilacaklar.liste"]
KARARLAR = ["bugun.kararlar", "bugun.kararlar.liste", "bugun.kararlar.liste.eylem"]
KAPANIS = ["bugun.kapanis", "bugun.kapanis.durum"]
HAREKETLER = ["bugun.hareketler", "bugun.hareketler.liste"]
OLAYLAR = ["bugun.olaylar", "bugun.olaylar.liste"]
AG = ["bugun.ag", "bugun.ag.kendi"]
YONETIM_BAGLANTILARI = ["bugun.baglantilar", "bugun.baglantilar.yonetim"]

ORTAK_IZINLERI = [
    *KENDI_CEVABI, *KENDI_RAKAMLARI, *SEVIYE, *YAPILACAKLAR, *HAREKETLER, *OLAYLAR,
]

MUHASEBE_IZINLERI = [
    *SIRKET_CEVABI,
    "bugun.cevap.sirket.odenecek",
    "bugun.cevap.sirket.katki-payi",
    "bugun.cevap.sirket.kapanis",
    *SIRKET_RAKAMLARI,
    "bugun.rakamlar.sirket.tahsilat",
    "bugun.rakamlar.sirket.ortak-odemesi",
    "bugun.rakamlar.sirket.katki-payi",
    "bugun.rakamlar.odeme-dagilimi",
    "bugun.rakamlar.odeme-gunleri",
    *KAPANIS,
    *YONETIM_BAGLANTILARI,
    "bugun.baglantilar.yonetim.odemeler",
    "bugun.baglantilar.yonetim.vergi",
]

OPERASYON_IZINLERI = [
    *SIRKET_CEVABI,
    "bugun.cevap.sirket.kararlar",
    "bugun.cevap.sirket.kapanis",
    *SIRKET_RAKAMLARI,
    "bugun.rakamlar.sirket.kararlar",
    *YAPILACAKLAR,
    *KARARLAR,
    *KAPANIS,
    *OLAYLAR,
    *YONETIM_BAGLANTILARI,
    "bugun.baglantilar.yonetim.ortaklar",
]


def _tekil(liste):
    goruldu, sonuc = set(), []
    for x in liste:
        if x not in goruldu:
            goruldu.add(x)
            sonuc.append(x)
    return sonuc


SAHIP_IZINLERI = _tekil(
    [
        *ORTAK_IZINLERI,
        *MUHASEBE_IZINLERI,
        *OPERASYON_IZINLERI,
        "bugun.cevap.sirket.kararlar",
        "bugun.rakamlar.sirket.kararlar",
        *AG,
        "bugun.baglantilar.yonetim.ortaklar",
    ]
)

BUGUN_IZINLERI = {
    "sahip": SAHIP_IZINLERI,
    "muhasebe": MUHASEBE_IZINLERI,
    "operasyon": OPERASYON_IZINLERI,
    "ag-lideri": [*ORTAK_IZINLERI, *AG],
    "ortak": ORTAK_IZINLERI,
    # Bu izinler hakediş ve ödeme bölümlerinindir. Müşteri desteği hiçbirini görmez.
    "destek": [],
}

EKRANLAR = ("bugun",)


def ekran_yetkileri(b: Baglam, ekran: str | None) -> dict:
    if ekran not in EKRANLAR:
        raise ApiHatasi(400, "ekran-gecersiz", 'Ekranın kimliğini yazın. Örneğin "bugun" yazın.')
    return {"ekran": ekran, "izinler": list(BUGUN_IZINLERI[b.rol])}
