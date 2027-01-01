""" "Rapor oluşturun" ucu: `GET /rapor/{nesne}/{kimlik}`.

Rapor bir grafik, aynı verinin tablosu ve neden ile sonuç çiftleridir. Raporu kural üretir.
Burada yeni tutar uydurulmaz. Her tutar depodaki bir kayıttan ya da var olan bir özetten gelir.
Kullanıcının göremediği kayıt için ve raporu olmayan tür için 404 döner. Böylece kaydın varlığı sızmaz.

Kaynak: ön yüzün örnek API'sindeki `rapor.ts`. Kayıt raporları `rapor_kayitlar.py` dosyasındadır.
Tür ve kural raporları `rapor_kurallar.py` dosyasındadır.
"""

from __future__ import annotations

import re

from . import kapanis, odeme_plani, sayi, vergi
from . import kural_metni as km
from . import rapor_kayitlar as rk
from . import rapor_kurallar as rkr
from . import uclar_hakedis as uh
from . import uclar_kisiler as uk
from .gorunum import Gorunum
from .hata import kayit_yok, yetki_yok
from .rapor_ortak import (
    KAPANIS_DURUM_SOZU,
    TALEP_DURUM_SOZU,
    aralik,
    ay_kaynagi,
    degisim_cifti,
    etkin_kod,
    kapanis_kaynagi,
    karlilik_satirlari,
    kural_kaynagi,
    oran_hesapla,
    rapor,
    sutun,
    talepler,
    tam,
    topla,
    ortak_vergi_profili,
    vergi_dokumu,
    yuzde_metni,
)
from .sayi import ay_ekle, ay_metni, gun_metni, kurus, tutar_metni
from .yetki import etkin_ortak_kodu, gorebilir

ORTAK_AY_DESENI = re.compile(r"^(.+)-([0-9]{4}-[0-9]{2})$")
KURAL_SURUMU_DESENI = re.compile(r"^(.+)-([0-9]+)$")

# ---------------------------------------------------------------------------
# Ortak yardımcılar
# ---------------------------------------------------------------------------


def _baslangictan_sonra(g: Gorunum, aylar: list, ortak_kodu: str) -> list:
    """Ortağın başladığı aydan önceki aylar atılır. Son ay her zaman kalır."""
    ortak = g.ortaklar.get(ortak_kodu)
    ilk = ortak["baslangic_tarihi"][:7] if ortak and ortak.get("baslangic_tarihi") else None
    kalan = [ay for ay in aylar if ay >= ilk] if ilk else aylar
    return kalan if kalan else aylar[-1:]


def _seviye_metni(seviye):
    """Sunucu ilk seviyeyi 0 olarak tutar. Okur ilk seviyeyi "1. seviye" diye bilir."""
    return None if seviye is None else f"{seviye + 1}. seviye"


def _ad(g: Gorunum, ortak_kodu: str) -> str:
    return (g.ortaklar.get(ortak_kodu) or {}).get("ad", ortak_kodu)


def _tur_kodu(g: Gorunum, ortak_kodu: str):
    return (g.ortaklar.get(ortak_kodu) or {}).get("tur")


def _tur_adi(g: Gorunum, ortak: dict) -> str:
    """Ortağın türünün adı. Kayıtta ad yoksa tür kaydından okunur."""
    return ortak.get("tur_adi") or (g.tur(ortak.get("tur")) or {}).get("ad") or ortak.get("tur") or ""


def _prim_kaydi(g: Gorunum, ortak_kodu: str, ay: str):
    for k in g.prim_satirlari:
        if k["ortak_kodu"] == ortak_kodu and k["ay"] == ay:
            return k
    return None


def _kazanilan_oduller(g: Gorunum, ortak_kodu: str, ay: str) -> list:
    return [o for o in g.oduller if o["ortak_kodu"] == ortak_kodu and o["tarih"].startswith(ay) and o["durum"] == "kazandi"]


def _normal_satirlar(g: Gorunum, ortak_kodu: str) -> list:
    return [s for s in g.satirlar if s["ortak_kodu"] == ortak_kodu]


# ---------------------------------------------------------------------------
# Ortağın ayları: hakediş ayı, ortak ve seviye raporlarının ortak gövdesi
# ---------------------------------------------------------------------------


def _ortak_aylari(g: Gorunum, ortak_kodu: str, aylar: list) -> dict:
    """Grafik, tablo, başlık, toplam kazanç ve ödeme biçimi. Ücretsiz kullanımda toplam ay sayısıdır."""
    bicim = g.odeme_bicimi(ortak_kodu)
    ozetler_ = [uh.ortak_ayi_ozeti(g, ortak_kodu, ay) for ay in aylar]
    etiketler = [ay_metni(ay) for ay in aylar]
    adet = len(aylar)
    donem = f"{ay_metni(aylar[0] if aylar else g.bu_ay)} ile {ay_metni(aylar[-1] if aylar else g.bu_ay)} arasındaki"

    if bicim == "bordro":
        kayitlar = [_prim_kaydi(g, ortak_kodu, ay) for ay in aylar]
        primler = [o["toplam_hakedis"] for o in ozetler_]
        return {
            "bicim": bicim,
            "baslik": f"Son {adet} ayın primi",
            "toplam": kurus(topla(primler)),
            "grafik": {
                "tur": "cubuk",
                "ozet": f"Grafik {donem} aylık primi gösterir.",
                "etiketler": etiketler,
                "seriler": [{"ad": "Prim", "degerler": primler}],
                "birim": "tl",
            },
            "tablo": {
                "sutunlar": [
                    sutun("ay", "Ay", "ay"),
                    sutun("ciro", "Ciro", "tutar"),
                    sutun("kota", "Kota", "tutar"),
                    sutun("maas", "Maaş", "tutar"),
                    sutun("prim", "Prim", "tutar"),
                ],
                "satirlar": [
                    {
                        "ay": ay,
                        "ciro": kayitlar[i]["ciro"] if kayitlar[i] else None,
                        "kota": kayitlar[i]["kota"] if kayitlar[i] else None,
                        "maas": ozetler_[i]["maas"],
                        "prim": primler[i],
                    }
                    for i, ay in enumerate(aylar)
                ],
            },
        }

    if bicim == "ucretsiz_kullanim":
        sayilar = [o["ucretsiz_ay"] or 0 for o in ozetler_]
        return {
            "bicim": bicim,
            "baslik": f"Son {adet} ayın ücretsiz kullanım ödülü",
            "toplam": topla(sayilar),
            "grafik": {
                "tur": "cubuk",
                "ozet": f"Grafik {donem} kazanılan ücretsiz kullanım ayını gösterir.",
                "etiketler": etiketler,
                "seriler": [{"ad": "Ücretsiz ay", "degerler": sayilar}],
                "birim": "adet",
            },
            "tablo": {
                "sutunlar": [sutun("ay", "Ay", "ay"), sutun("odul", "Ücretsiz kullanım", "metin")],
                "satirlar": [{"ay": ay, "odul": f"{tam(sayilar[i])} ay"} for i, ay in enumerate(aylar)],
            },
        }

    hakedisler = [o["toplam_hakedis"] for o in ozetler_]
    return {
        "bicim": bicim,
        "baslik": f"Son {adet} ayın hakedişi",
        "toplam": kurus(topla(hakedisler)),
        "grafik": {
            "tur": "cubuk",
            "ozet": f"Grafik {donem} aylık hakedişi gösterir.",
            "etiketler": etiketler,
            "seriler": [{"ad": "Hakediş", "degerler": hakedisler}],
            "birim": "tl",
        },
        "tablo": {
            "sutunlar": [
                sutun("ay", "Ay", "ay"),
                sutun("tahsilat", "Tahsilat", "tutar"),
                sutun("seviye", "Seviye", "metin"),
                sutun("oran", "Oran", "yuzde"),
                sutun("hakedis", "Hakediş", "tutar"),
            ],
            "satirlar": [
                {
                    "ay": o["ay"],
                    "tahsilat": o["tahsilat"],
                    "seviye": _seviye_metni(o["kota_seviyesi"]),
                    "oran": o["oran"],
                    "hakedis": o["toplam_hakedis"],
                }
                for o in ozetler_
            ],
        },
    }


def _nakit_ciftleri(g: Gorunum, b, ortak_kodu: str, ay: str, siz: bool, yalniz_seviye: bool = False) -> list:
    """Nakit ortağın bir ayının neden ve sonuç çiftleri.

    `yalniz_seviye` doğruysa yalnız tahsilat, seviye ve oran çiftleri yazılır.
    """
    ad = _ad(g, ortak_kodu)
    tur_kodu = _tur_kodu(g, ortak_kodu)
    o = uh.ortak_ayi_ozeti(g, ortak_kodu, ay)
    kayit = g.ortak_ayi(ortak_kodu, ay)
    ay_adi = ay_metni(ay)
    ciftler = []
    if o["tahsilat"] is None or o["kota_seviyesi"] is None or o["oran"] is None:
        ciftler.append(
            {
                "neden": f"{ay_adi} ayında tahsilat yapmadınız." if siz else f"{ad} {ay_adi} ayında tahsilat yapmadı.",
                "sonuc": "Bu ay hakediş doğmadı.",
            }
        )
    else:
        sira = o["kota_seviyesi"] + 1
        tahsilat = tutar_metni(o["tahsilat"])
        ciftler.append(
            {
                "neden": f"{ay_adi} ayında toplam {tahsilat} tahsilat yaptınız."
                if siz
                else f"{ad} {ay_adi} ayında toplam {tahsilat} tahsilat yaptı.",
                "sonuc": f"Bu tahsilatla {sira}. seviyedesiniz." if siz else f"Bu tahsilatla {ad} {sira}. seviyede.",
                "kaynak": kural_kaynagi(g, b, tur_kodu),
            }
        )
        ciftler.append(
            {
                "neden": f"{sira}. seviyedesiniz." if siz else f"{ad} {sira}. seviyede.",
                "sonuc": f"Oranınız {yuzde_metni(o['oran'])} oldu." if siz else f"Oranı {yuzde_metni(o['oran'])} oldu.",
                "kaynak": kural_kaynagi(g, b, tur_kodu),
            }
        )
    ek = 0 if yalniz_seviye else g.ek_toplam(ortak_kodu, ay)
    if ek != 0:
        ciftler.append(
            {
                "neden": "Bu ay bazı ödemeler geri alındı." if ek < 0 else "Bu ay düzeltme satırları eklendi.",
                "sonuc": f"Toplam hakediş {tutar_metni(-ek)} azaldı." if ek < 0 else f"Toplam hakediş {tutar_metni(ek)} arttı.",
            }
        )
    onceki_ay = ay_ekle(ay, -1)
    onceki = uh.ortak_ayi_ozeti(g, ortak_kodu, onceki_ay)
    degisim = degisim_cifti(
        {"ay": onceki_ay, "neden": onceki["tahsilat"] or 0, "sonuc": onceki["toplam_hakedis"]},
        {"neden": o["tahsilat"] or 0, "sonuc": o["toplam_hakedis"]},
        {"neden": "Tahsilat", "sonuc": "Hakediş"},
    )
    if degisim and not yalniz_seviye:
        ciftler.append(degisim)
    if kayit and kayit.get("sonraki_seviye_kalan") and kayit.get("sonraki_oran") is not None:
        kalan = tutar_metni(kayit["sonraki_seviye_kalan"])
        oran = yuzde_metni(kayit["sonraki_oran"])
        ciftler.append(
            {
                "neden": f"Sonraki seviyeye {kalan} tahsilat kaldı." if siz else f"{ad} için sonraki seviyeye {kalan} tahsilat kaldı.",
                "sonuc": f"Bu tutarı geçerseniz oranınız {oran} olur." if siz else f"Bu tutar geçilirse oran {oran} olur.",
                "kaynak": kural_kaynagi(g, b, tur_kodu),
            }
        )
    return ciftler


def _bordro_ciftleri(g: Gorunum, ortak_kodu: str, ay: str, siz: bool) -> list:
    """Kadrolu uzmanın bir ayının çiftleri. Ciro, kota ve prim prim satırından gelir."""
    ad = _ad(g, ortak_kodu)
    k = _prim_kaydi(g, ortak_kodu, ay)
    ay_adi = ay_metni(ay)
    if not k:
        return [
            {
                "neden": f"{ay_adi} ayında kaydınız yok." if siz else f"{ad} için {ay_adi} ayında kayıt yok.",
                "sonuc": "Bu ay prim doğmadı.",
            }
        ]
    ciro = tutar_metni(k["ciro"])
    kota = tutar_metni(k["kota"])
    prim = tutar_metni(k["prim"])
    # "cironiz" yazımı örnek API'deki cümleyle aynıdır.
    return [
        {
            "neden": f"{ay_adi} ayında cironiz {ciro} oldu." if siz else f"{ad} {ay_adi} ayında {ciro} ciro yaptı.",
            "sonuc": f"Bu ciro {kota} kotayı geçti." if k["kota_tamam"] else f"Bu ciro {kota} kotanın altında kaldı.",
        },
        {"neden": "Kota aşıldı.", "sonuc": f"{prim} prim kazandınız." if siz else f"{ad} {prim} prim kazandı."}
        if k["kota_tamam"] and k["prim"] > 0
        else {"neden": "Kota aşılmadı.", "sonuc": "Bu ay prim doğmadı."},
    ]


def _odul_ciftleri(g: Gorunum, ortak_kodu: str, ay: str, siz: bool) -> list:
    """Ücretsiz kullanım ödülünün çiftleri. Her kazanılan tavsiye bir çifttir."""
    ad = _ad(g, ortak_kodu)
    kazanilan = _kazanilan_oduller(g, ortak_kodu, ay)
    if not kazanilan:
        return [
            {
                "neden": f"{ay_metni(ay)} ayında tavsiyeyle yeni müşteri gelmedi.",
                "sonuc": "Bu ay ücretsiz kullanım ödülü doğmadı.",
            }
        ]
    return [
        {
            "neden": f"{o['musteri_adi']} sizin tavsiyenizle müşteri oldu."
            if siz
            else f"{o['musteri_adi']} {ad} tavsiyesiyle müşteri oldu.",
            "sonuc": f"{tam(o['tavsiye_eden_ucretsiz_ay'])} ay ücretsiz kullanım kazandınız."
            if siz
            else f"{ad} {tam(o['tavsiye_eden_ucretsiz_ay'])} ay ücretsiz kullanım kazandı.",
        }
        for o in kazanilan
    ]


def _ortak_ay_ciftleri(g: Gorunum, b, ortak_kodu: str, ay: str, siz: bool) -> list:
    bicim = g.odeme_bicimi(ortak_kodu)
    if bicim == "bordro":
        return _bordro_ciftleri(g, ortak_kodu, ay, siz)
    if bicim == "ucretsiz_kullanim":
        return _odul_ciftleri(g, ortak_kodu, ay, siz)
    return _nakit_ciftleri(g, b, ortak_kodu, ay, siz)


def _ortak_ay_cumlesi(g: Gorunum, ortak_kodu: str, ay: str, siz: bool) -> str:
    """Ortağın bir ayını tek cümleyle söyler."""
    o = uh.ortak_ayi_ozeti(g, ortak_kodu, ay)
    ad = _ad(g, ortak_kodu)
    ay_adi = ay_metni(ay)
    if o["odeme_bicimi"] == "ucretsiz_kullanim":
        adet = tam(o["ucretsiz_ay"] or 0)
        if siz:
            return f"{ay_adi} ayında {adet} ay ücretsiz kullanım kazandınız."
        return f"{ad} {ay_adi} ayında {adet} ay ücretsiz kullanım kazandı."
    tur = "prim" if o["odeme_bicimi"] == "bordro" else "hakediş"
    if siz:
        return f"{ay_adi} ayında {tutar_metni(o['toplam_hakedis'])} {tur} kazandınız."
    return f"{ad} {ay_adi} ayında {tutar_metni(o['toplam_hakedis'])} {tur} kazandı."


# ---------------------------------------------------------------------------
# Hakediş ayı
# ---------------------------------------------------------------------------


def _ortak_ay_raporu(g: Gorunum, b, kimlik: str, ortak_kodu: str, ay: str, siz: bool) -> dict:
    aylar = _baslangictan_sonra(g, aralik(ay, 6), ortak_kodu)
    govde = _ortak_aylari(g, ortak_kodu, aylar)
    return rapor(
        g,
        "hakedis-ayi",
        kimlik,
        {
            "baslik": govde["baslik"],
            "ozet_cumlesi": _ortak_ay_cumlesi(g, ortak_kodu, ay, siz),
            "grafik": govde["grafik"],
            "tablo": govde["tablo"],
            "neden_sonuc": _ortak_ay_ciftleri(g, b, ortak_kodu, ay, siz),
            "kaynaklar": [
                ay_kaynagi(b, ay, ortak_kodu if b.personel else None),
                kural_kaynagi(g, b, _tur_kodu(g, ortak_kodu)),
                *([kapanis_kaynagi(b, ay)] if b.personel else []),
            ],
        },
    )


def _kota_asan_sayisi(g: Gorunum, ay: str) -> int:
    return sum(1 for x in g.prim_satirlari if x["ay"] == ay and x["kota_tamam"])


def _proje_ay_raporu(g: Gorunum, b, ay: str, nesne: str = "hakedis-ayi", kimlik=None, adet: int = 6):
    """Projenin ayı: müşteri tahsilatı ve ortaklara ödenecek toplam.

    Hakediş ayı altı ayı, son 12 ayın grafiği on iki ayı gösterir.
    """
    k = g.proje_ayi(ay)
    if not k:
        return None
    aylar = [a for a in aralik(ay, adet) if g.proje_ayi(a)]
    satirlar = []
    for a in aylar:
        p = g.proje_ayi(a) or {}
        ek = g.proje_ek_toplami(a)
        satirlar.append(
            {
                "ay": a,
                "tahsilat": p.get("tahsilat", 0),
                "nakit": p.get("nakit_hakedis", 0),
                "prim": p.get("kadrolu_prim", 0),
                "duzeltme": ek,
                "odenecek": kurus(p.get("ortaklara_odenecek", 0) + ek),
            }
        )
    bu = satirlar[-1] if satirlar else None
    ay_adi = ay_metni(ay)
    ciftler = [
        {
            "neden": f"{ay_adi} ayında müşteriler toplam {tutar_metni(k['tahsilat'])} ödedi.",
            "sonuc": f"Ortaklar bu ödemelerden {tutar_metni(k['nakit_hakedis'])} nakit hakediş kazandı.",
            "kaynak": kural_kaynagi(g, b),
        }
    ]
    kota_asan = _kota_asan_sayisi(g, ay)
    if kota_asan > 0:
        ciftler.append(
            {
                "neden": f"{kota_asan} kadrolu uzman kotasını aştı.",
                "sonuc": f"Kadrolu uzmanlar toplam {tutar_metni(k['kadrolu_prim'])} prim kazandı.",
            }
        )
    if bu and bu["duzeltme"] != 0:
        d = bu["duzeltme"]
        ciftler.append(
            {
                "neden": "Bu ay bazı ödemeler geri alındı." if d < 0 else "Bu ay düzeltme satırları eklendi.",
                "sonuc": f"Ortaklara ödenecek toplam {tutar_metni(-d)} azaldı."
                if d < 0
                else f"Ortaklara ödenecek toplam {tutar_metni(d)} arttı.",
            }
        )
    onceki = satirlar[-2] if len(satirlar) > 1 else None
    if onceki and bu:
        degisim = degisim_cifti(
            {"ay": onceki["ay"], "neden": onceki["tahsilat"], "sonuc": onceki["odenecek"]},
            {"neden": bu["tahsilat"], "sonuc": bu["odenecek"]},
            {"neden": "Müşteri tahsilatı", "sonuc": "Ortaklara ödenecek toplam"},
        )
        if degisim:
            ciftler.append(degisim)
    return rapor(
        g,
        nesne,
        kimlik if kimlik is not None else ay,
        {
            "baslik": f"Son {len(aylar)} ayın tahsilatı ve ödemesi",
            "ozet_cumlesi": f"{ay_adi} ayında ortaklara toplam {tutar_metni(bu['odenecek'] if bu else 0)} ödenecek.",
            "grafik": {
                "tur": "cubuk",
                "ozet": f"Grafik {ay_metni(aylar[0] if aylar else ay)} ile {ay_adi} arasında "
                "tahsilatı ve ortaklara ödenecek tutarı gösterir.",
                "etiketler": [ay_metni(a) for a in aylar],
                "seriler": [
                    {"ad": "Müşteri tahsilatı", "degerler": [s["tahsilat"] for s in satirlar]},
                    {"ad": "Ortaklara ödenecek", "degerler": [s["odenecek"] for s in satirlar]},
                ],
                "birim": "tl",
            },
            "tablo": {
                "sutunlar": [
                    sutun("ay", "Ay", "ay"),
                    sutun("tahsilat", "Müşteri tahsilatı", "tutar"),
                    sutun("nakit", "Nakit hakediş", "tutar"),
                    sutun("prim", "Kadrolu prim", "tutar"),
                    sutun("duzeltme", "Düzeltme", "tutar"),
                    sutun("odenecek", "Ortaklara ödenecek", "tutar"),
                ],
                "satirlar": satirlar,
            },
            "neden_sonuc": ciftler,
            "kaynaklar": [ay_kaynagi(b, ay, None), kapanis_kaynagi(b, ay), kural_kaynagi(g, b)],
        },
    )


def _hakedis_ayi_raporu(g: Gorunum, b, kimlik: str, ortak_suzgeci):
    # Kabuk katmanı ortak süzgecini kimlikte de taşır: `ORTAK-AY`.
    eslesme = ORTAK_AY_DESENI.match(kimlik)
    ay = eslesme.group(2) if eslesme else kimlik
    suzgec = ortak_suzgeci if ortak_suzgeci is not None else (eslesme.group(1) if eslesme else None)
    if not sayi.ay_gecerli(ay):
        return None
    kendi = etkin_kod(b)
    if kendi:
        return _ortak_ay_raporu(g, b, kimlik, kendi, ay, True)
    if suzgec:
        if suzgec not in g.ortaklar:
            return None
        return _ortak_ay_raporu(g, b, kimlik, suzgec, ay, False)
    return _proje_ay_raporu(g, b, ay)


# ---------------------------------------------------------------------------
# Seviye
# ---------------------------------------------------------------------------


def _seviye_raporu(g: Gorunum, b, kimlik: str, ortak_suzgeci):
    eslesme = ORTAK_AY_DESENI.match(kimlik)
    ay = eslesme.group(2) if eslesme else kimlik
    ortak_kodu = eslesme.group(1) if eslesme else (ortak_suzgeci if ortak_suzgeci is not None else etkin_kod(b))
    if not sayi.ay_gecerli(ay) or not ortak_kodu or not gorebilir(g, b, ortak_kodu):
        return None
    kayit = g.ortak_ayi(ortak_kodu, ay)
    ortak = g.ortaklar.get(ortak_kodu)
    if not kayit or not ortak or kayit.get("kota_seviyesi") is None or kayit.get("oran") is None:
        return None
    siz = not b.personel
    aylar = _baslangictan_sonra(g, aralik(ay, 6), ortak_kodu)
    kayitlar = [g.ortak_ayi(ortak_kodu, a) or {} for a in aylar]
    tahsilatlar = [k.get("tahsilat") or 0 for k in kayitlar]
    ay_adi = ay_metni(ay)
    oran = yuzde_metni(kayit["oran"])
    return rapor(
        g,
        "seviye",
        kimlik,
        {
            "baslik": f"Son {len(aylar)} ayın tahsilatı ve seviyesi",
            "ozet_cumlesi": f"{ay_adi} ayında oranınız {oran} oldu." if siz else f"{ortak['ad']} için {ay_adi} ayında oran {oran} oldu.",
            "grafik": {
                "tur": "cubuk",
                "ozet": f"Grafik {ay_metni(aylar[0] if aylar else ay)} ile {ay_adi} arasındaki aylık tahsilatı gösterir.",
                "etiketler": [ay_metni(a) for a in aylar],
                "seriler": [{"ad": "Tahsilat", "degerler": tahsilatlar}],
                "birim": "tl",
            },
            "tablo": {
                "sutunlar": [
                    sutun("ay", "Ay", "ay"),
                    sutun("tahsilat", "Tahsilat", "tutar"),
                    sutun("seviye", "Seviye", "metin"),
                    sutun("oran", "Oran", "yuzde"),
                ],
                "satirlar": [
                    {
                        "ay": a,
                        "tahsilat": tahsilatlar[i],
                        "seviye": _seviye_metni(kayitlar[i].get("kota_seviyesi")),
                        "oran": kayitlar[i].get("oran"),
                    }
                    for i, a in enumerate(aylar)
                ],
            },
            "neden_sonuc": _nakit_ciftleri(g, b, ortak_kodu, ay, siz, True),
            "kaynaklar": [kural_kaynagi(g, b, ortak["tur"]), ay_kaynagi(b, ay, ortak_kodu if b.personel else None)],
        },
    )


# ---------------------------------------------------------------------------
# Hakediş satırı
# ---------------------------------------------------------------------------


def _gorunen_musteri(g: Gorunum, b, kod):
    """Kullanıcının görebildiği müşteri kaydı. Göremiyorsa boş döner."""
    m = g.musteriler.get(kod) if kod else None
    return m if m and uk.musteri_gorebilir(b, m) else None


def _hakedis_satiri_raporu(g: Gorunum, b, kimlik: str):
    kayit = g.satir_haritasi.get(kimlik)
    kod = etkin_kod(b)
    if not kayit or not (kayit["ortak_kodu"] == kod if kod else gorebilir(g, b, kayit["ortak_kodu"])):
        return None
    # Geri alma satırı eski satırın ters kaydıdır. Kendi ayında eksi tutarla yer alır.
    geri_alma = kayit if kayit.get("satir_turu") == "geri_alma" else None
    siz = not b.personel
    ortak = g.ortaklar.get(kayit["ortak_kodu"]) or {}
    ad = ortak.get("ad", kayit["ortak_kodu"])
    musteri = _gorunen_musteri(g, b, kayit.get("musteri_kodu"))
    musteri_adi = musteri["ad"] if musteri else "Müşteri"
    # Bu müşterinin bu ortağa doğurduğu satırlar, aylara göre toplanır.
    aylik: dict = {}
    for s in _normal_satirlar(g, kayit["ortak_kodu"]):
        if s["musteri_kodu"] != kayit.get("musteri_kodu") or s["tarih"] > kayit["tarih"]:
            continue
        onceki = aylik.get(s["ay"]) or {"odeme": 0, "hakedis": 0, "oran": s["oran"]}
        aylik[s["ay"]] = {
            "odeme": kurus(onceki["odeme"] + s["odeme_tutari"]),
            "hakedis": kurus(onceki["hakedis"] + s["hakedis"]),
            "oran": s["oran"],
        }
    if kayit.get("satir_turu", "hakedis") != "hakedis":
        onceki = aylik.get(kayit["ay"]) or {"odeme": 0, "hakedis": 0, "oran": kayit["oran"]}
        aylik[kayit["ay"]] = {
            "odeme": kurus(onceki["odeme"] + kayit["odeme_tutari"]),
            "hakedis": kurus(onceki["hakedis"] + kayit["hakedis"]),
            "oran": onceki["oran"],
        }
    aylar = sorted(aylik)[-12:]
    ay_adi = ay_metni(kayit["ay"])
    gunu = gun_metni(kayit["tarih"])
    tur_kodu = ortak.get("tur")
    hakedis = kayit["hakedis"]
    if kayit.get("katki") == "kapatir":
        ilk_neden = "Bu satışı siz kapattınız." if siz else f"Bu satışı {ad} kapattı."
    else:
        ilk_neden = "Bu müşteriyi siz tanıştırdınız." if siz else f"Bu müşteriyi {ad} tanıştırdı."
    ciro = tutar_metni(kayit["kisi_aylik_ciro"])
    oran = yuzde_metni(kayit["oran"])
    if geri_alma:
        son_cift = {
            "neden": f"{musteri_adi} {gunu} günü {tutar_metni(-kayit['odeme_tutari'])} ödemesini geri aldı.",
            "sonuc": f"Bu satır hakedişten {tutar_metni(-hakedis)} düştü.",
        }
    else:
        son_cift = {
            "neden": f"{musteri_adi} {gunu} günü {tutar_metni(kayit['odeme_tutari'])} ödedi.",
            "sonuc": f"Bu satır hakedişten {tutar_metni(-hakedis)} düştü."
            if hakedis < 0
            else f"Bu ödemeden {oran} oranla {tutar_metni(hakedis)} hakediş doğdu.",
        }
    ciftler = [
        {
            "neden": ilk_neden,
            "sonuc": f"{musteri_adi} ödemelerinden pay alırsınız." if siz else f"{ad} {musteri_adi} ödemelerinden pay alır.",
            "kaynak": kural_kaynagi(g, b, tur_kodu),
        },
        {
            "neden": f"{ay_adi} ayında toplam {ciro} tahsilat yaptınız." if siz else f"{ad} {ay_adi} ayında toplam {ciro} tahsilat yaptı.",
            "sonuc": f"Oranınız {oran} oldu." if siz else f"Oranı {oran} oldu.",
            "kaynak": kural_kaynagi(g, b, tur_kodu),
        },
        son_cift,
    ]
    if hakedis < 0:
        ozet = (
            f"Bu satırla hakedişiniz {tutar_metni(-hakedis)} azaldı."
            if siz
            else f"Bu satırla {ad} için hakediş {tutar_metni(-hakedis)} azaldı."
        )
    else:
        ozet = (
            f"Bu satırdan {tutar_metni(hakedis)} hakediş kazandınız."
            if siz
            else f"{ad} bu satırdan {tutar_metni(hakedis)} hakediş kazandı."
        )
    musteri_kaynagi = (
        [
            {
                "tur": "musteri",
                "kimlik": kayit["musteri_kodu"],
                "surum": None,
                "baslik": f"{musteri_adi} kaydı",
                "adres": f"/musteriler/{kayit['musteri_kodu']}",
            }
        ]
        if musteri
        else []
    )
    return rapor(
        g,
        "hakedis-satiri",
        kimlik,
        {
            "baslik": f"{musteri_adi} ödemelerinden doğan hakediş",
            "ozet_cumlesi": ozet,
            "grafik": {
                "tur": "cubuk",
                "ozet": f"Grafik {musteri_adi} ödemelerinden her ay doğan hakedişi gösterir.",
                "etiketler": [ay_metni(a) for a in aylar],
                "seriler": [{"ad": "Hakediş", "degerler": [aylik[a]["hakedis"] for a in aylar]}],
                "birim": "tl",
            },
            "tablo": {
                "sutunlar": [
                    sutun("ay", "Ay", "ay"),
                    sutun("odeme", "Müşteri ödemesi", "tutar"),
                    sutun("oran", "Oran", "yuzde"),
                    sutun("hakedis", "Hakediş", "tutar"),
                ],
                "satirlar": [
                    {"ay": a, "odeme": aylik[a]["odeme"], "oran": aylik[a]["oran"], "hakedis": aylik[a]["hakedis"]} for a in aylar
                ],
            },
            "neden_sonuc": ciftler,
            "kaynaklar": [
                *musteri_kaynagi,
                kural_kaynagi(g, b, tur_kodu),
                ay_kaynagi(b, kayit["ay"], kayit["ortak_kodu"] if b.personel else None),
            ],
        },
    )


# ---------------------------------------------------------------------------
# Ortak
# ---------------------------------------------------------------------------


def _ortak_raporu(g: Gorunum, b, kod: str):
    ortak = g.ortaklar.get(kod)
    if not ortak:
        return None
    ad = ortak["ad"]
    aylar = _baslangictan_sonra(g, aralik(g.bu_ay, 12), kod)
    govde = _ortak_aylari(g, kod, aylar)
    ciftler = []
    if govde["bicim"] == "bordro":
        kota_aylari = [k for k in g.prim_satirlari if k["ortak_kodu"] == kod and k["kota_tamam"]]
        prim = kurus(topla(k["prim"] for k in kota_aylari))
        if kota_aylari:
            ciftler.append(
                {
                    "neden": f"{ad} {len(kota_aylari)} ayda kotasını aştı.",
                    "sonuc": f"{ad} bu aylarda toplam {tutar_metni(prim)} prim kazandı.",
                }
            )
        else:
            ciftler.append({"neden": f"{ad} kotasını hiç aşmadı.", "sonuc": f"{ad} henüz prim kazanmadı."})
    else:
        satirlar = _normal_satirlar(g, kod)
        musteri_sayisi = len({s["musteri_kodu"] for s in satirlar})
        if musteri_sayisi > 0:
            toplam = tutar_metni(kurus(topla(s["hakedis"] for s in satirlar)))
            ciftler.append(
                {
                    "neden": f"{ad} {musteri_sayisi} müşteriden pay aldı.",
                    "sonuc": f"Bu müşterilerden bugüne kadar toplam {toplam} hakediş doğdu.",
                }
            )
    if ortak.get("k1_ilk_12_ay") is not None:
        if ortak["k1_ilk_12_ay"]:
            ciftler.append(
                {
                    "neden": f"{ad} ilk 12 ayında tahsilat eşiğini geçti.",
                    "sonuc": f"{ad} 2. yıldan sonra da pay alır.",
                    "kaynak": kural_kaynagi(g, b, ortak["tur"]),
                }
            )
        else:
            ciftler.append(
                {
                    "neden": f"{ad} ilk 12 ayında tahsilat eşiğini geçmedi.",
                    "sonuc": f"{ad} 2. yıldan sonra pay almaz.",
                    "kaynak": kural_kaynagi(g, b, ortak["tur"]),
                }
            )
    son = aylar[-1] if aylar else g.bu_ay
    ciftler.extend(_ortak_ay_ciftleri(g, b, kod, son, False)[:2])
    return rapor(
        g,
        "ortak",
        kod,
        {
            "baslik": govde["baslik"],
            "ozet_cumlesi": f"{ad} son {len(aylar)} ayda toplam {_kazanc_metni(govde)} kazandı.",
            "grafik": govde["grafik"],
            "tablo": govde["tablo"],
            "neden_sonuc": ciftler,
            "kaynaklar": [
                {"tur": "ortak", "kimlik": kod, "surum": None, "baslik": f"{ad} kaydı", "adres": f"/yonetim/ortaklar/{kod}"},
                kural_kaynagi(g, b, ortak["tur"]),
            ],
        },
    )


# ---------------------------------------------------------------------------
# Müşteri
# ---------------------------------------------------------------------------


def _musteri_raporu(g: Gorunum, b, kod: str):
    m = _gorunen_musteri(g, b, kod)
    if not m:
        return None
    aylik: dict = {}
    odeme_toplami = 0
    for o in g.net_odemeler:
        if o["musteri_kodu"] != kod or o.get("iade"):
            continue
        odeme_toplami += o["tutar"]
        ay = o["tarih"][:7]
        onceki = aylik.get(ay) or {"odeme": 0, "hakedis": 0}
        aylik[ay] = {**onceki, "odeme": kurus(onceki["odeme"] + o["tutar"])}
    hakedis_toplami = 0
    for h in g.satirlar:
        if h["musteri_kodu"] != kod:
            continue
        if not (b.personel or h["ortak_kodu"] == b.ortak_kodu):
            continue
        hakedis_toplami += h["hakedis"]
        onceki = aylik.get(h["ay"]) or {"odeme": 0, "hakedis": 0}
        aylik[h["ay"]] = {**onceki, "hakedis": kurus(onceki["hakedis"] + h["hakedis"])}
    odeme_toplami = kurus(odeme_toplami)
    hakedis_toplami = kurus(hakedis_toplami)
    aylar = sorted(aylik)[-12:]

    def siz(ortak_kodu):
        return not b.personel and b.ortak_kodu == ortak_kodu

    def katki_cifti(ortak_kodu, kapatir: bool):
        if siz(ortak_kodu):
            return {
                "neden": "Satışı siz kapattınız." if kapatir else "Müşteriyi siz tanıştırdınız.",
                "sonuc": "Bu müşterinin ödemelerinden pay alırsınız.",
            }
        # Ortak başka ortağın adını görmez.
        ad = (g.ortaklar.get(ortak_kodu) or {}).get("ad") if b.personel else None
        if not ad:
            return None
        return {
            "neden": f"Satışı {ad} kapattı." if kapatir else f"Müşteriyi {ad} tanıştırdı.",
            "sonuc": f"{ad} bu müşterinin ödemelerinden pay alır.",
        }

    ciftler = []
    kapatan = katki_cifti(m.get("kapatan_kodu"), True)
    if kapatan:
        ciftler.append(kapatan)
    if m.get("tanistiran_kodu"):
        tanistiran = katki_cifti(m["tanistiran_kodu"], False)
        if tanistiran:
            ciftler.append(tanistiran)
    ciftler.append(
        {
            "neden": f"{m['ad']} bugüne kadar {tutar_metni(odeme_toplami)} ödedi.",
            "sonuc": f"Bu ödemelerden toplam {tutar_metni(hakedis_toplami)} hakediş doğdu."
            if b.personel
            else f"Bu ödemelerden toplam {tutar_metni(hakedis_toplami)} hakediş kazandınız.",
        }
    )
    if m.get("durum") == "ayrildi":
        ciftler.append({"neden": "Müşteri ayrıldı.", "sonuc": "Bu müşteriden yeni hakediş doğmaz."})
    elif m.get("durum") == "iade":
        ciftler.append({"neden": "Müşteri ödemesini iade aldı.", "sonuc": "İade edilen ödemenin hakedişi geri alınır."})
    return rapor(
        g,
        "musteri",
        kod,
        {
            "baslik": f"{m['ad']} ödemeleri ve hakedişi",
            "ozet_cumlesi": f"{m['ad']} bugüne kadar {tutar_metni(odeme_toplami)} ödedi.",
            "grafik": {
                "tur": "cubuk",
                "ozet": f"Grafik {m['ad']} müşterisinin aylık ödemesini ve doğan hakedişi gösterir.",
                "etiketler": [ay_metni(a) for a in aylar],
                "seriler": [
                    {"ad": "Müşteri ödemesi", "degerler": [aylik[a]["odeme"] for a in aylar]},
                    {"ad": "Hakediş", "degerler": [aylik[a]["hakedis"] for a in aylar]},
                ],
                "birim": "tl",
            },
            "tablo": {
                "sutunlar": [
                    sutun("ay", "Ay", "ay"),
                    sutun("odeme", "Müşteri ödemesi", "tutar"),
                    sutun("hakedis", "Hakediş", "tutar"),
                ],
                "satirlar": [{"ay": a, "odeme": aylik[a]["odeme"], "hakedis": aylik[a]["hakedis"]} for a in aylar],
            },
            "neden_sonuc": ciftler,
            "kaynaklar": [
                {"tur": "musteri", "kimlik": m["kod"], "surum": None, "baslik": f"{m['ad']} kaydı", "adres": f"/musteriler/{m['kod']}"}
            ],
        },
    )


# ---------------------------------------------------------------------------
# Ay kapanışı
# ---------------------------------------------------------------------------


def _kapanis_raporu(g: Gorunum, b, nesne: str, kimlik: str, ay: str):
    if not sayi.ay_gecerli(ay):
        return None
    kayit = kapanis.kapanis_bul(g, ay)
    if not kayit:
        return None
    aylar = [a for a in aralik(ay, 6) if kapanis.kapanis_bul(g, a)]
    kapanislar = [kapanis.kapanis_bul(g, a) for a in aylar]
    ay_adi = ay_metni(ay)
    k = g.proje_ayi(ay)
    ciftler = []
    if k:
        ciftler.append(
            {
                "neden": f"{ay_adi} ayında müşteriler toplam {tutar_metni(k['tahsilat'])} ödedi.",
                "sonuc": f"Ortaklar bu ödemelerden {tutar_metni(k['nakit_hakedis'])} nakit hakediş kazandı.",
                "kaynak": kural_kaynagi(g, b),
            }
        )
        kota_asan = _kota_asan_sayisi(g, ay)
        if kota_asan > 0:
            ciftler.append(
                {
                    "neden": f"{kota_asan} kadrolu uzman kotasını aştı.",
                    "sonuc": f"Kadrolu uzmanlara toplam {tutar_metni(k['kadrolu_prim'])} prim ödenecek.",
                }
            )
    duzeltme = kayit.get("duzeltme_toplami") or 0
    if duzeltme != 0:
        ciftler.append(
            {
                "neden": "Ön kapanışta düzeltmeler yapıldı.",
                "sonuc": f"Ödenecek toplam {tutar_metni(-duzeltme)} azaldı."
                if duzeltme < 0
                else f"Ödenecek toplam {tutar_metni(duzeltme)} arttı.",
            }
        )
    engeller = kayit.get("engeller") or []
    for engel in engeller:
        ciftler.append({"neden": engel, "sonuc": "Bu engel kalkmadan ay kapanmaz."})
    if kayit.get("kapatilabilir"):
        ciftler.append({"neden": "Kapanışı engelleyen bir durum yok.", "sonuc": "Ay kapanabilir."})
    ozet = (
        engeller[0]
        if engeller
        else f"{ay_adi} kapanışında {tam(kayit['ortak_sayisi'])} ortağın toplam hakedişi {tutar_metni(kayit['toplam_hakedis'])}."
    )
    return rapor(
        g,
        nesne,
        kimlik,
        {
            "baslik": f"Son {len(aylar)} ayın kapanışı",
            "ozet_cumlesi": ozet,
            "grafik": {
                "tur": "cubuk",
                "ozet": f"Grafik {ay_metni(aylar[0] if aylar else ay)} ile {ay_adi} arasında her ay ödenecek toplamı gösterir.",
                "etiketler": [ay_metni(a) for a in aylar],
                "seriler": [{"ad": "Ödenecek toplam", "degerler": [x["toplam_hakedis"] for x in kapanislar]}],
                "birim": "tl",
            },
            "tablo": {
                "sutunlar": [
                    sutun("ay", "Ay", "ay"),
                    sutun("durum", "Durum", "metin"),
                    sutun("ortak", "Ortak sayısı", "metin"),
                    sutun("duzeltme", "Düzeltme", "tutar"),
                    sutun("toplam", "Ödenecek toplam", "tutar"),
                ],
                "satirlar": [
                    {
                        "ay": a,
                        "durum": KAPANIS_DURUM_SOZU.get(x["durum"]),
                        "ortak": f"{tam(x['ortak_sayisi'])} ortak",
                        "duzeltme": x.get("duzeltme_toplami") or 0,
                        "toplam": x["toplam_hakedis"],
                    }
                    for a, x in zip(aylar, kapanislar)
                ],
            },
            "neden_sonuc": ciftler,
            "kaynaklar": [kapanis_kaynagi(b, ay), ay_kaynagi(b, ay, None), kural_kaynagi(g, b)],
        },
    )


# ---------------------------------------------------------------------------
# Kârlılık satırı
# ---------------------------------------------------------------------------


def _karlilik_raporu(g: Gorunum, b, tur: str):
    satirlar = karlilik_satirlari(g)
    toplam_mi = tur == "toplam"
    if toplam_mi:
        secilen = {
            "tur_adi": "Bütün türler",
            "musteri_sayisi": topla(s["musteri_sayisi"] for s in satirlar),
            "ciro": kurus(topla(s["ciro"] for s in satirlar)),
            "ortak_maliyeti": kurus(topla(s["ortak_maliyeti"] for s in satirlar)),
            "sirkete_kalan": kurus(topla(s["sirkete_kalan"] for s in satirlar)),
        }
    else:
        secilen = next((s for s in satirlar if s["tur"] == tur), None)
    if not secilen or not satirlar:
        return None
    kim = "Bütün ortaklar" if toplam_mi else f"“{secilen['tur_adi']}” türündeki ortaklar"
    kalan = tutar_metni(secilen["sirkete_kalan"])
    return rapor(
        g,
        "karlilik-satiri",
        tur,
        {
            "baslik": "Türlere göre ciro, ortak maliyeti ve şirkete kalan",
            # "ciroden" yazımı örnek API'deki cümleyle aynıdır.
            "ozet_cumlesi": f"Bütün türlerde ciroden şirkete {kalan} kaldı."
            if toplam_mi
            else f"“{secilen['tur_adi']}” türünde ciroden şirkete {kalan} kaldı.",
            "grafik": {
                "tur": "cubuk",
                "ozet": "Grafik her türde ortaklara ödenen tutarı ve şirkete kalan tutarı gösterir.",
                "etiketler": [s["tur_adi"] for s in satirlar],
                "seriler": [
                    {"ad": "Ortaklara ödenen", "degerler": [s["ortak_maliyeti"] for s in satirlar]},
                    {"ad": "Şirkete kalan", "degerler": [s["sirkete_kalan"] for s in satirlar]},
                ],
                "birim": "tl",
            },
            "tablo": {
                "sutunlar": [
                    sutun("tur", "Ortak türü", "metin"),
                    sutun("musteri", "Müşteri", "metin"),
                    sutun("ciro", "Ciro", "tutar"),
                    sutun("maliyet", "Ortaklara ödenen", "tutar"),
                    sutun("kalan", "Şirkete kalan", "tutar"),
                    sutun("pay", "Şirketin payı", "yuzde"),
                ],
                "satirlar": [
                    {
                        "tur": s["tur_adi"],
                        "musteri": f"{tam(s['musteri_sayisi'])} müşteri",
                        "ciro": s["ciro"],
                        "maliyet": s["ortak_maliyeti"],
                        "kalan": s["sirkete_kalan"],
                        "pay": oran_hesapla(s["sirkete_kalan"], s["ciro"]),
                    }
                    for s in satirlar
                ],
            },
            "neden_sonuc": [
                {
                    "neden": f"{kim} {tam(secilen['musteri_sayisi'])} müşteri getirdi.",
                    "sonuc": f"Bu müşteriler toplam {tutar_metni(secilen['ciro'])} ödedi.",
                },
                {
                    "neden": f"Bu ortaklara toplam {tutar_metni(secilen['ortak_maliyeti'])} ödendi.",
                    "sonuc": f"Ciroden şirkete {kalan} kaldı.",
                    "kaynak": None if toplam_mi else kural_kaynagi(g, b, tur),
                },
            ],
            "kaynaklar": [
                {
                    "tur": "karlilik",
                    "kimlik": f"{b.proje}-{tur}",
                    "surum": None,
                    "baslik": "Kârlılık raporu",
                    "adres": "/yonetim/karlilik",
                },
                *([] if toplam_mi else [kural_kaynagi(g, b, tur)]),
            ],
        },
    )


# ---------------------------------------------------------------------------
# Ödeme talebi
# ---------------------------------------------------------------------------


def _odeme_raporu(g: Gorunum, b, nesne: str, no: str):
    gorunen = talepler(g, b)
    talep = next((t for t in gorunen if t["no"] == no), None)
    if not talep:
        return None
    siz = not b.personel
    ad = talep["ortak_adi"]
    sira = sorted((t for t in gorunen if t["ortak_kodu"] == talep["ortak_kodu"] and t["ay"] <= talep["ay"]), key=lambda t: t["ay"])[-6:]
    tarih = gun_metni(talep["odeme_tarihi"])
    tutar = tutar_metni(talep["tutar"])
    ciftler = []
    if talep["belge_durumu"] == "bekleniyor":
        ciftler.append(
            {
                "neden": "Faturanız henüz gelmedi." if siz else f"{ad} henüz faturasını yüklemedi.",
                "sonuc": "Fatura gelmeden ödeme onaylanmaz.",
            }
        )
    elif talep["belge_durumu"] == "geldi" and talep["durum"] == "bekliyor":
        ciftler.append(
            {
                "neden": "Faturanız geldi." if siz else f"{ad} faturasını yükledi.",
                "sonuc": "Ödeme muhasebe ekibinin onayını bekliyor.",
            }
        )
    dokum = vergi_dokumu(g, talep)
    if dokum:
        if dokum["kdv"] is not None and dokum["kdv_orani"] is not None:
            ciftler.append(
                {
                    "neden": f"Faturaya {yuzde_metni(dokum['kdv_orani'])} KDV eklenir.",
                    "sonuc": f"KDV {tutar_metni(dokum['kdv'])} olur.",
                }
            )
        if dokum["stopaj"] is not None and dokum["stopaj_orani"] is not None and dokum["stopaj"] > 0:
            ciftler.append(
                {
                    "neden": f"{yuzde_metni(dokum['stopaj_orani'])} stopaj kesilir.",
                    "sonuc": f"Stopaj {tutar_metni(dokum['stopaj'])} olur.",
                }
            )
        if dokum["odenecek"] is not None:
            kdv_var = (dokum["kdv"] or 0) > 0
            stopaj_var = (dokum["stopaj"] or 0) > 0
            if kdv_var and stopaj_var:
                neden = "Hakedişe KDV eklenir ve stopaj düşülür."
            elif kdv_var:
                neden = "Hakedişe KDV eklenir. Stopaj kesilmez."
            elif stopaj_var:
                neden = "Hakedişten stopaj düşülür."
            else:
                neden = "Bu ödemede KDV ve stopaj yok."
            odenecek = tutar_metni(dokum["odenecek"])
            ciftler.append({"neden": neden, "sonuc": f"Hesabınıza {odenecek} yatar." if siz else f"{ad} hesabına {odenecek} yatar."})
        else:
            ciftler.append(
                {
                    "neden": vergi.eksik_neden(ortak_vergi_profili(g, talep)),
                    "sonuc": "Hesaba yatacak tutar henüz belli değil.",
                }
            )
    if talep["durum"] == "odendi":
        ozet = f"{tutar} ödeme {tarih} günü yapıldı."
    elif talep["durum"] == "onaylandi":
        ozet = f"{tutar} ödeme {tarih} günü yapılacak."
    elif odeme_plani.onaya_hazir_mi(talep, g.bugun):
        ozet = f"{tutar} ödeme onay bekliyor."
    else:
        ozet = f"{tutar} ödemenin günü {tarih}. Onay o gün verilir."
    kaynaklar = [
        {
            "tur": "odeme-talebi",
            "kimlik": talep["no"],
            "surum": None,
            "baslik": f"{talep['no']} numaralı ödeme talebi",
            "adres": "/yonetim/odemeler" if b.personel else "/odemeler",
        },
        ay_kaynagi(b, talep["ay"], talep["ortak_kodu"] if b.personel else None),
    ]
    profil = ortak_vergi_profili(g, talep)
    if dokum and profil:
        kaynaklar.append(
            {
                "tur": "vergi-profili",
                "kimlik": profil["kod"],
                "surum": None,
                "baslik": "Vergi profili",
                "adres": "/yonetim/vergi" if b.personel else "/profil",
            }
        )
    return rapor(
        g,
        nesne,
        no,
        {
            "baslik": f"Son {len(sira)} ödeme talebi",
            "ozet_cumlesi": ozet,
            "grafik": {
                "tur": "cubuk",
                "ozet": f"Grafik son {len(sira)} ödeme talebinizin tutarını gösterir."
                if siz
                else f"Grafik {ad} için son {len(sira)} ödeme talebinin tutarını gösterir.",
                "etiketler": [ay_metni(t["ay"]) for t in sira],
                "seriler": [{"ad": "Talep tutarı", "degerler": [t["tutar"] for t in sira]}],
                "birim": "tl",
            },
            "tablo": {
                "sutunlar": [
                    sutun("ay", "Ay", "ay"),
                    sutun("tutar", "Talep tutarı", "tutar"),
                    sutun("durum", "Durum", "metin"),
                    sutun("tarih", "Ödeme günü", "tarih"),
                ],
                "satirlar": [
                    {"ay": t["ay"], "tutar": t["tutar"], "durum": TALEP_DURUM_SOZU.get(t["durum"]), "tarih": t["odeme_tarihi"]}
                    for t in sira
                ],
            },
            "neden_sonuc": ciftler,
            "kaynaklar": kaynaklar,
        },
    )


# ---------------------------------------------------------------------------
# Karar
# ---------------------------------------------------------------------------


def _karar_raporu(g: Gorunum, b, no: str):
    """Kararın raporu kararın konusundan kurulur.

    Ödeme kararı o ayın taleplerini, kapanış kararı ay kapanışını raporlar.
    Kural kararı senaryoyu ya da kural sürümünü, politika kararı ortak türünü raporlar.
    """
    karar = next((k for k in kapanis.proje_kararlari(g) if k["no"] == no), None)
    if not karar:
        return None
    adres = karar.get("adres") or ""
    karar_kaynagi = {"tur": "karar", "kimlik": no, "surum": None, "baslik": karar["baslik"], "adres": "/yonetim/kararlar"}
    odeme_ayi = re.search(r"[?&]ay=([0-9]{4}-[0-9]{2})", adres)
    if karar["tur"] == "odeme_talebi" and odeme_ayi:
        ay = odeme_ayi.group(1)
        return rk.talep_ayi_raporu(
            g,
            b,
            "karar",
            no,
            ay,
            ozet=karar["aciklama"],
            kaynaklar=[{**karar_kaynagi, "baslik": f"{ay_metni(ay)} ödeme kararı"}],
        )
    kapanis_ayi = re.search(r"/ay-kapanisi/([0-9]{4}-[0-9]{2})", adres)
    if karar["tur"] == "ay_kapanisi" and kapanis_ayi:
        return _kapanis_raporu(g, b, "karar", no, kapanis_ayi.group(1))
    senaryo_no = re.search(r"/senaryolar/(S-[0-9]+)", adres)
    if senaryo_no:
        return rkr.senaryo_raporu(g, b, "karar", no, senaryo_no.group(1))
    kural_adresi = re.search(r"/turler/([^/?]+)/kurallar/([0-9]+)", adres)
    if kural_adresi:
        sonuc = rkr.kural_surumu_raporu(g, b, "karar", no, kural_adresi.group(1), int(kural_adresi.group(2)), karar["aciklama"])
    else:
        tur = re.search(r"/turler/([^/?]+)$", adres)
        sonuc = rkr.ortak_turu_raporu(g, b, "karar", no, tur.group(1), karar["aciklama"]) if tur else None
    if not sonuc:
        return None
    # Kararın kendisi ilk kaynaktır. Kararın nedeni ilk çift olur.
    secebilir = b.rol == "sahip" and karar["durum"] == "bekliyor" and karar["tur"] != "ay_kapanisi"
    return {
        **sonuc,
        "neden_sonuc": [
            {"neden": kapanis.karar_nedeni(karar), "sonuc": "Bu kararı siz verirsiniz." if secebilir else "Bu kararı Sahip verir."},
            *sonuc["neden_sonuc"],
        ],
        "kaynaklar": [karar_kaynagi, *sonuc["kaynaklar"]],
    }


# ---------------------------------------------------------------------------
# Ağ kişisi, profil ve son 12 ayın grafiği
# ---------------------------------------------------------------------------


def _kazanc_cifti(g: Gorunum, ortak_kodu: str, ay: str, ad) -> dict:
    """Bir ayın kazancını tek çiftle anlatır. Müşteri adı yazılmaz.

    Ağ kuralı müşteri adlarını gizleyebilir. Bu yüzden çift yalnız ortağın kendi sayılarını söyler.
    `ad` boşsa cümle okura "siz" diye seslenir.
    """
    o = uh.ortak_ayi_ozeti(g, ortak_kodu, ay)
    ay_adi = ay_metni(ay)
    siz = ad is None
    if o["odeme_bicimi"] == "bordro":
        k = _prim_kaydi(g, ortak_kodu, ay)
        if not k:
            return {
                "neden": f"{ay_adi} ayında kaydınız yok." if siz else f"{ad} için {ay_adi} ayında kayıt yok.",
                "sonuc": "Bu ay prim doğmadı.",
            }
        ciro = tutar_metni(k["ciro"])
        return {
            "neden": f"{ay_adi} ayında cironuz {ciro} oldu." if siz else f"{ad} {ay_adi} ayında {ciro} ciro yaptı.",
            "sonuc": f"Ciro kotayı geçti ve {tutar_metni(k['prim'])} prim doğdu."
            if k["kota_tamam"] and k["prim"] > 0
            else "Ciro kotanın altında kaldı ve prim doğmadı.",
        }
    if o["odeme_bicimi"] == "ucretsiz_kullanim":
        adet = len(_kazanilan_oduller(g, ortak_kodu, ay))
        ucretsiz = tam(o["ucretsiz_ay"] or 0)
        return {
            "neden": f"{ay_adi} ayında {adet} tavsiyeniz ödül kazandı." if siz else f"{ad} {ay_adi} ayında {adet} tavsiyeyle ödül kazandı.",
            "sonuc": f"{ucretsiz} ay ücretsiz kullanım kazandınız." if siz else f"{ad} {ucretsiz} ay ücretsiz kullanım kazandı.",
        }
    if not o["tahsilat"]:
        return {
            "neden": f"{ay_adi} ayında tahsilat yapmadınız." if siz else f"{ad} {ay_adi} ayında tahsilat yapmadı.",
            "sonuc": "Bu ay hakediş doğmadı.",
        }
    tahsilat = tutar_metni(o["tahsilat"])
    return {
        "neden": f"{ay_adi} ayında toplam {tahsilat} tahsilat yaptınız." if siz else f"{ad} {ay_adi} ayında toplam {tahsilat} tahsilat yaptı.",
        "sonuc": f"Bu tahsilattan {tutar_metni(o['toplam_hakedis'])} hakediş doğdu.",
    }


def _kazanc_metni(govde: dict) -> str:
    """Kazancı yazar: tutar ya da ücretsiz kullanım ayı."""
    if govde["bicim"] == "ucretsiz_kullanim":
        return f"{tam(govde['toplam'])} ay ücretsiz kullanım"
    return f"{tutar_metni(govde['toplam'])} {'prim' if govde['bicim'] == 'bordro' else 'hakediş'}"


def _ag_payi_raporu(g: Gorunum, b, kod: str):
    """Ağdaki bir kişinin raporu. Kimlik ortağın kodudur.

    Kişi ağ kuralına göre görülür. Tutarı gizli kişinin raporu yoktur.
    Adı gizli kişi "Bu kişi" diye yazılır. Müşteri adları yazılmaz.
    """
    ortak = g.ortaklar.get(kod)
    if not ortak:
        return None
    politika = uk.politika_al(g, b)
    kendisi = False
    if not b.personel:
        if not b.ortak_kodu:
            return None
        seviye = uk.gorunenler(g, b.ortak_kodu, politika["alt_seviye_sayisi"]).get(kod)
        if seviye is None:
            return None
        kendisi = seviye == 0
    if not kendisi and not politika["toplam_gorunur"]:
        return None
    ad = None if kendisi else (ortak["ad"] if politika["ad_gorunur"] else "Bu kişi")
    aylar = _baslangictan_sonra(g, aralik(g.bu_ay, 12), kod)
    govde = _ortak_aylari(g, kod, aylar)
    kural_seti = km.yururlukteki_kural(g.kural_setleri, ortak["tur"]) or {}
    blok = next((x for x in kural_seti.get("bloklar") or [] if x.get("tur") == "ag-payi"), None)
    ham = ((blok or {}).get("ayarlar") or {}).get("seviye_oranlari")
    oranlar = [o for o in ham if isinstance(o, (int, float)) and not isinstance(o, bool)] if isinstance(ham, list) else []
    ciftler = [_kazanc_cifti(g, kod, g.bu_ay, ad)]
    tur_adi = _tur_adi(g, ortak)
    if oranlar and oranlar[0] > 0:
        ciftler.append(
            {
                "neden": f"“{tur_adi}” kural setinde ağ payı kuralı var.",
                "sonuc": f"İlk üst ortağınız hakedişinizden {yuzde_metni(oranlar[0])} pay alır."
                if kendisi
                else f"İlk üst ortak bu kişinin hakedişinden {yuzde_metni(oranlar[0])} pay alır.",
                "kaynak": kural_kaynagi(g, b, ortak["tur"]),
            }
        )
    else:
        ciftler.append(
            {
                "neden": f"“{tur_adi}” kural setinde ağ payı kuralı yok.",
                "sonuc": "Hakedişinizden üst ortaklara pay ayrılmaz." if kendisi else "Bu kişinin hakedişinden üst ortaklara pay ayrılmaz.",
                "kaynak": kural_kaynagi(g, b, ortak["tur"]),
            }
        )
    kazanc = _kazanc_metni(govde)
    return rapor(
        g,
        "ag-payi",
        kod,
        {
            "baslik": govde["baslik"],
            "ozet_cumlesi": f"Son {len(aylar)} ayda toplam {kazanc} kazandınız."
            if kendisi
            else f"{ad} son {len(aylar)} ayda toplam {kazanc} kazandı.",
            "grafik": govde["grafik"],
            "tablo": govde["tablo"],
            "neden_sonuc": ciftler,
            "kaynaklar": [
                {
                    "tur": "ortak",
                    "kimlik": kod,
                    "surum": None,
                    "baslik": "Sizin ağ kaydınız" if kendisi else f"{ad} ağ kaydı",
                    "adres": "/ag" if kendisi else f"/ag/{kod}",
                },
                kural_kaynagi(g, b, ortak["tur"]),
            ],
        },
    )


BELGE_SOZU = {
    "fatura": "Her ödeme için fatura kesersiniz.",
    "serbest_meslek_makbuzu": "Her ödeme için serbest meslek makbuzu kesersiniz.",
    "gider_pusulasi": "Gider pusulasını şirket sizin adınıza düzenler.",
    "bordro": "Priminiz bordronuza eklenir ve belge kesmezsiniz.",
    "yok": "Ödülünüz ücretsiz kullanımdır ve belge kesmezsiniz.",
}


def _profil_raporu(g: Gorunum, b):
    """Kişinin kendi profili. Kimlik `ben` olur. Profili yalnız ortak ve ağ lideri açar."""
    kod = etkin_kod(b)
    ortak = g.ortaklar.get(kod) if kod else None
    if not kod or not ortak:
        return None
    aylar = _baslangictan_sonra(g, aralik(g.bu_ay, 12), kod)
    govde = _ortak_aylari(g, kod, aylar)
    profil = next((v for v in g.vergi_profilleri if v["kod"] == ortak.get("vergi_profili_kodu")), None)
    tur_adi = _tur_adi(g, ortak)
    ciftler = [
        {
            "neden": f"Ortak türünüz “{tur_adi}”.",
            "sonuc": f"Kazancınız “{tur_adi}” kural setiyle hesaplanır.",
            "kaynak": kural_kaynagi(g, b, ortak["tur"]),
        }
    ]
    if profil:
        ciftler.append({"neden": f"Vergi profiliniz “{profil['ad']}”.", "sonuc": BELGE_SOZU.get(profil["belge_turu"], BELGE_SOZU["fatura"])})
    ciftler.append(_kazanc_cifti(g, kod, g.bu_ay, None))
    if len(aylar) < 12 and ortak.get("baslangic_tarihi"):
        ciftler.append(
            {
                "neden": f"Ortaklığınız {gun_metni(ortak['baslangic_tarihi'])} günü başladı.",
                "sonuc": f"Bu yüzden raporda {len(aylar)} ay var.",
            }
        )
    return rapor(
        g,
        "profil",
        "ben",
        {
            "baslik": govde["baslik"],
            "ozet_cumlesi": f"Son {len(aylar)} ayda toplam {_kazanc_metni(govde)} kazandınız.",
            "grafik": govde["grafik"],
            "tablo": govde["tablo"],
            "neden_sonuc": ciftler,
            "kaynaklar": [
                {"tur": "ortak", "kimlik": kod, "surum": None, "baslik": "Profiliniz", "adres": "/profil"},
                kural_kaynagi(g, b, ortak["tur"]),
            ],
        },
    )


def _hakedis_aylari_raporu(g: Gorunum, b, kimlik: str):
    """Hakediş ekranındaki son 12 ayın grafiği. Kimlik `son-12-ay` olur.

    Ortak kendi aylarını görür. Yönetim ekibi projenin aylarını görür.
    """
    kod = etkin_kod(b)
    if not kod:
        return _proje_ay_raporu(g, b, g.bu_ay, "hakedis-aylari", kimlik, 12) if b.personel else None
    aylar = _baslangictan_sonra(g, aralik(g.bu_ay, 12), kod)
    govde = _ortak_aylari(g, kod, aylar)
    ciftler = [_kazanc_cifti(g, kod, g.bu_ay, None)]
    onceki = uh.ortak_ayi_ozeti(g, kod, g.onceki_ay)
    simdiki = uh.ortak_ayi_ozeti(g, kod, g.bu_ay)
    if govde["bicim"] == "nakit":
        degisim = degisim_cifti(
            {"ay": onceki["ay"], "neden": onceki["tahsilat"] or 0, "sonuc": onceki["toplam_hakedis"]},
            {"neden": simdiki["tahsilat"] or 0, "sonuc": simdiki["toplam_hakedis"]},
            {"neden": "Tahsilat", "sonuc": "Hakediş"},
        )
        if degisim:
            ciftler.append(degisim)
    ek = g.ek_toplam(kod, g.bu_ay)
    if ek < 0:
        ciftler.append({"neden": "Bu ay bazı ödemeler geri alındı.", "sonuc": f"Toplam hakediş {tutar_metni(-ek)} azaldı."})
    return rapor(
        g,
        "hakedis-aylari",
        kimlik,
        {
            "baslik": govde["baslik"],
            "ozet_cumlesi": f"Son {len(aylar)} ayda toplam {_kazanc_metni(govde)} kazandınız.",
            "grafik": govde["grafik"],
            "tablo": govde["tablo"],
            "neden_sonuc": ciftler,
            "kaynaklar": [ay_kaynagi(b, g.bu_ay, None), kural_kaynagi(g, b, _tur_kodu(g, kod))],
        },
    )


# ---------------------------------------------------------------------------
# Uç
# ---------------------------------------------------------------------------

# Yalnız yönetim ekibinin açtığı rapor türleri.
PERSONEL_NESNELERI = frozenset(
    {
        "ortak",
        "karar",
        "ay-kapanisi",
        "karlilik-satiri",
        "senaryo",
        "odeme-talebi",
        "ortak-turu",
        "kural-surumu",
        "tur-matrisi",
        "tur-karsilastirmasi",
        *(nesne for nesne, yalniz_personel in rk.KAYIT_RAPORLARI.items() if yalniz_personel),
    }
)

# Raporu olan bütün türler. Diğer türler 404 döner.
RAPOR_NESNELERI = frozenset(
    {
        *PERSONEL_NESNELERI,
        *rk.KAYIT_RAPORLARI,
        "hakedis-ayi",
        "hakedis-satiri",
        "hakedis-aylari",
        "musteri",
        "odeme",
        "seviye",
        "ag-payi",
        "profil",
    }
)


def _rapor_kur(g: Gorunum, b, nesne: str, kimlik: str, ortak):
    if nesne == "hakedis-ayi":
        return _hakedis_ayi_raporu(g, b, kimlik, ortak if b.personel else None)
    if nesne == "hakedis-satiri":
        return _hakedis_satiri_raporu(g, b, kimlik)
    if nesne == "hakedis-aylari":
        return _hakedis_aylari_raporu(g, b, kimlik)
    if nesne == "seviye":
        return _seviye_raporu(g, b, kimlik, ortak if b.personel else None)
    if nesne == "musteri":
        return _musteri_raporu(g, b, kimlik)
    if nesne in ("odeme", "odeme-talebi"):
        return _odeme_raporu(g, b, nesne, kimlik)
    if nesne == "ortak":
        return _ortak_raporu(g, b, kimlik)
    if nesne == "ag-payi":
        return _ag_payi_raporu(g, b, kimlik)
    if nesne == "profil":
        return _profil_raporu(g, b) if kimlik == "ben" else None
    if nesne == "karar":
        return _karar_raporu(g, b, kimlik)
    if nesne == "ay-kapanisi":
        return _kapanis_raporu(g, b, "ay-kapanisi", kimlik, kimlik)
    if nesne == "karlilik-satiri":
        return _karlilik_raporu(g, b, kimlik)
    if nesne == "senaryo":
        return rkr.senaryo_raporu(g, b, "senaryo", kimlik, kimlik)
    if nesne == "ortak-turu":
        return rkr.ortak_turu_raporu(g, b, "ortak-turu", kimlik, kimlik)
    if nesne == "kural-surumu":
        eslesme = KURAL_SURUMU_DESENI.match(kimlik)
        if not eslesme:
            return None
        return rkr.kural_surumu_raporu(g, b, "kural-surumu", kimlik, eslesme.group(1), int(eslesme.group(2)))
    if nesne == "tur-matrisi":
        return rkr.tur_matrisi_raporu(g, b, kimlik)
    if nesne == "tur-karsilastirmasi":
        return rkr.tur_karsilastirmasi_raporu(g, b, kimlik)
    return rk.kayit_raporu(g, b, nesne, kimlik)


def rapor_getir(depo, b, nesne, kimlik, ortak=None):
    """`GET /rapor/{nesne}/{kimlik}`. Görülemeyen kayıt ve raporu olmayan tür için 404 döner.

    `ortak` yönetim ekibinin ortak süzgecidir. Ortak rolünde yok sayılır.
    """
    nesne = nesne if isinstance(nesne, str) else ""
    kimlik = kimlik if isinstance(kimlik, str) else ""
    if nesne not in RAPOR_NESNELERI:
        raise kayit_yok()
    if nesne in PERSONEL_NESNELERI and not b.personel:
        raise yetki_yok()
    # Ortak kodu olmayan ortak hesabı 403 alır. Böyle bir hesap projenin verisini göremez.
    etkin_ortak_kodu(b)
    g = Gorunum(depo, b.proje)
    sonuc = _rapor_kur(g, b, nesne, kimlik, ortak)
    if not sonuc:
        raise kayit_yok()
    return 200, sonuc
