"""Tür ve kural raporları: senaryo, ortak türü, kural sürümü, tür matrisi ve iki türün karşılaştırması.

Sayılar depodaki kayıtlardan ve var olan özetlerden gelir. Burada tutar uydurulmaz.
Kayıt yoksa ya da rapor kurulamıyorsa işlev boş döner. Uç bu durumda 404 verir.

Kaynak: ön yüzün örnek API'sindeki `raporKurallar.ts`.
"""

from __future__ import annotations

from . import kural_metni as km
from . import senaryo as sn
from . import uclar_hakedis as uh
from .gorunum import Gorunum
from .rapor_ortak import aralik, hesap_surumu, karlilik_satirlari, kural_kaynagi, rapor, sutun, tam, topla
from .sayi import ay_metni, gun_metni, kurus, tutar_metni

# ---------------------------------------------------------------------------
# Senaryo
# ---------------------------------------------------------------------------


def _yon(fark: float) -> str:
    return "daha az" if fark < 0 else "daha fazla"


def _senaryo_kaydi(g: Gorunum, no: str):
    """Senaryonun eksiksiz kaydı. Başka projenin senaryosu için boş döner. Eksik alanlar aynı hesapla tamamlanır."""
    for s in g.depo.senaryolar(g.proje):
        if s["no"] == no:
            return sn.zenginlestir(g, s) if sn.eksik_mi(s) else s
    return None


def senaryo_raporu(g: Gorunum, b, nesne: str, kimlik: str, no: str):
    s = _senaryo_kaydi(g, no)
    if not s or s.get("durum") != "tamamlandi" or not s.get("aylar"):
        return None
    aylar = s["aylar"][-12:]
    ciftler = []
    toplam_farki = (s.get("toplam") or {}).get("fark") or 0
    if toplam_farki != 0:
        ciftler.append(
            {
                "neden": s["yeni_kural"],
                "sonuc": f"Bu dönemde toplam {tutar_metni(abs(toplam_farki))} {_yon(toplam_farki)} ödenirdi.",
            }
        )
    for d in (s.get("en_buyuk_degisiklikler") or [])[:3]:
        if d["fark"] == 0:
            continue
        ciftler.append(
            {
                "neden": f"Taslak kural {d['etiket']} için de geçerli olurdu.",
                "sonuc": f"{d['etiket']} {tutar_metni(abs(d['fark']))} {_yon(d['fark'])} alırdı.",
            }
        )
    tur = g.tur(s["tur"])
    surum = s.get("kural_surumu")
    return rapor(
        g,
        nesne,
        kimlik,
        {
            "baslik": f"Son {len(aylar)} ayda iki kuralın tutarı",
            "ozet_cumlesi": s["ozet_cumlesi"],
            "grafik": {
                "tur": "cizgi",
                "ozet": f"Grafik son {len(aylar)} ayda şimdiki kuralla ve taslak kuralla ödenecek tutarı gösterir.",
                "etiketler": [ay_metni(a["ay"]) for a in aylar],
                "seriler": [
                    {"ad": "Şimdiki kural", "degerler": [a["eski_tutar"] for a in aylar]},
                    {"ad": "Taslak kural", "degerler": [a["yeni_tutar"] for a in aylar]},
                ],
                "birim": "tl",
            },
            "tablo": {
                "sutunlar": [
                    sutun("ay", "Ay", "ay"),
                    sutun("eski", "Şimdiki kural", "tutar"),
                    sutun("yeni", "Taslak kural", "tutar"),
                    sutun("fark", "Fark", "tutar"),
                ],
                "satirlar": [{"ay": a["ay"], "eski": a["eski_tutar"], "yeni": a["yeni_tutar"], "fark": a["fark"]} for a in aylar],
            },
            "neden_sonuc": ciftler,
            "kaynaklar": [
                {
                    "tur": "kural-seti",
                    "kimlik": f"{s['tur']}-{surum if surum is not None else hesap_surumu(g, s['tur'])}",
                    "surum": surum,
                    "baslik": f"{tur['ad']} kural seti" if tur else "Kural seti",
                    "adres": None if surum is None else f"/yonetim/turler/{s['tur']}/kurallar/{surum}",
                }
            ],
        },
    )


# ---------------------------------------------------------------------------
# Türün ayları: tür, kural sürümü ve karar raporlarının ortak gövdesi
# ---------------------------------------------------------------------------


def _turun_ortaklari(g: Gorunum, tur_kodu: str) -> list:
    return [o for o in g.ortak_listesi if o["tur"] == tur_kodu]


def _kazanc_adi(bicim: str) -> str:
    """Ödeme biçimine göre kazancın adı. Ücretsiz kullanımda kazanç ay sayısıdır."""
    if bicim == "bordro":
        return "Prim"
    if bicim == "ucretsiz_kullanim":
        return "Ücretsiz ay"
    return "Hakediş"


def _kazanc_metni(bicim: str, deger) -> str:
    """Kazancı yazar: tutar ya da ücretsiz kullanım ayı."""
    if bicim == "ucretsiz_kullanim":
        return f"{tam(deger)} ay ücretsiz kullanım"
    return f"{tutar_metni(deger)} {'prim' if bicim == 'bordro' else 'hakediş'}"


def ortaklarin_aylari(g: Gorunum, kodlar: list, aylar: list, ucretsiz: bool) -> list:
    """Verilen ortakların aylık toplam kazancı. Kazanan ortak, o ay kazancı sıfır olmayan ortaktır.

    Her satır `ay`, `kazanan`, `toplam` ve o ay kazanan ortakların kodlarını (`kodlar`) taşır.
    """
    satirlar = []
    for ay in aylar:
        toplam = 0
        kazananlar = []
        for kod in kodlar:
            o = uh.ortak_ayi_ozeti(g, kod, ay)
            deger = (o["ucretsiz_ay"] or 0) if ucretsiz else o["toplam_hakedis"]
            if deger == 0:
                continue
            kazananlar.append(kod)
            toplam += deger
        satirlar.append({"ay": ay, "kazanan": len(kazananlar), "kodlar": kazananlar, "toplam": toplam if ucretsiz else kurus(toplam)})
    return satirlar


def _tur_aylari(g: Gorunum, tur: dict, aylar: list) -> dict:
    """Bir türdeki ortakların aylık toplam kazancı. Her ortağın ayı hakediş ayı özetinden gelir."""
    kodlar = [o["kod"] for o in _turun_ortaklari(g, tur["kod"])]
    bicim = tur["odeme_bicimi"]
    ucretsiz = bicim == "ucretsiz_kullanim"
    satirlar = ortaklarin_aylari(g, kodlar, aylar, ucretsiz)
    toplam = topla(s["toplam"] for s in satirlar)
    ad = _kazanc_adi(bicim)
    return {
        "bicim": bicim,
        "toplam": toplam if ucretsiz else kurus(toplam),
        "kazanan": len({kod for s in satirlar for kod in s["kodlar"]}),
        "grafik": {
            "tur": "cubuk",
            "ozet": f"Grafik “{tur['ad']}” türündeki ortakların son {len(aylar)} aydaki toplam kazancını gösterir.",
            "etiketler": [ay_metni(ay) for ay in aylar],
            "seriler": [{"ad": ad, "degerler": [s["toplam"] for s in satirlar]}],
            "birim": "adet" if ucretsiz else "tl",
        },
        "tablo": {
            "sutunlar": [
                sutun("ay", "Ay", "ay"),
                sutun("ortak", "Kazanan ortak", "metin"),
                sutun("toplam", ad, "metin" if ucretsiz else "tutar"),
            ],
            "satirlar": [
                {"ay": s["ay"], "ortak": f"{s['kazanan']} ortak", "toplam": f"{tam(s['toplam'])} ay" if ucretsiz else s["toplam"]}
                for s in satirlar
            ],
        },
    }


def _tur_kaynagi(g: Gorunum, b, tur_kodu: str) -> dict:
    """Türün yürürlükteki kural setinin kaynağı. Yürürlükte sürüm yoksa hesabın sürümü kullanılır."""
    kural = km.yururlukteki_kural(g.kural_setleri, tur_kodu)
    return kural_kaynagi(g, b, tur_kodu, kural["surum"] if kural else None)


def _karlilik_satiri(g: Gorunum, tur_kodu: str):
    return next((x for x in karlilik_satirlari(g) if x["tur"] == tur_kodu), None)


# ---------------------------------------------------------------------------
# Ortak türü
# ---------------------------------------------------------------------------


def ortak_turu_raporu(g: Gorunum, b, nesne: str, kimlik: str, tur_kodu: str, ozet=None):
    """Türün raporu: son 12 ayda türdeki ortakların kazancı, ortak sayısı ve kârlılık.

    Karar raporu da bunu kullanır. O zaman özet kararın cümlesidir.
    """
    tur = g.tur(tur_kodu)
    if not tur:
        return None
    aylar = aralik(g.bu_ay, 12)
    govde = _tur_aylari(g, tur, aylar)
    hepsi = _turun_ortaklari(g, tur["kod"])
    etkin = sum(1 for o in hepsi if o["durum"] == "etkin")
    kural = km.yururlukteki_kural(g.kural_setleri, tur["kod"])
    k = _karlilik_satiri(g, tur["kod"])
    kazanc = _kazanc_metni(govde["bicim"], govde["toplam"])
    if hepsi:
        ciftler = [{"neden": f"“{tur['ad']}” türünde {len(hepsi)} ortak var.", "sonuc": f"Bu ortaklardan {etkin} ortak şu an etkin."}]
    else:
        ciftler = [{"neden": f"“{tur['ad']}” türünde henüz ortak yok.", "sonuc": "Bu tür için kazanç doğmadı."}]
    if kural and hepsi:
        ciftler.append(
            {
                "neden": f"Kazanç “{tur['ad']}” kural setinin {kural['surum']}. sürümüyle hesaplanır.",
                "sonuc": f"Son 12 ayda bu türdeki {govde['kazanan']} ortak toplam {kazanc} kazandı.",
                "kaynak": _tur_kaynagi(g, b, tur["kod"]),
            }
        )
    if k:
        ciftler.append(
            {
                "neden": f"Bu türdeki ortaklar {tam(k['musteri_sayisi'])} müşteri getirdi.",
                "sonuc": f"Bu müşteriler toplam {tutar_metni(k['ciro'])} ödedi.",
            }
        )
        ciftler.append(
            {
                "neden": f"Bu ortaklara toplam {tutar_metni(k['ortak_maliyeti'])} ödendi.",
                "sonuc": f"Ciroden şirkete {tutar_metni(k['sirkete_kalan'])} kaldı.",
            }
        )
    kaynaklar = [_tur_kaynagi(g, b, tur["kod"])]
    if k:
        kaynaklar.append(
            {
                "tur": "karlilik",
                "kimlik": f"{b.proje}-{tur['kod']}",
                "surum": None,
                "baslik": "Kârlılık raporu",
                "adres": "/yonetim/karlilik",
            }
        )
    return rapor(
        g,
        nesne,
        kimlik,
        {
            "baslik": f"“{tur['ad']}” türünün son 12 ayı",
            "ozet_cumlesi": ozet if ozet is not None else f"“{tur['ad']}” türündeki ortaklar son 12 ayda toplam {kazanc} kazandı.",
            "grafik": govde["grafik"],
            "tablo": govde["tablo"],
            "neden_sonuc": ciftler,
            "kaynaklar": kaynaklar,
        },
    )


# ---------------------------------------------------------------------------
# Kural sürümü
# ---------------------------------------------------------------------------

SURUM_DURUMU = {
    "taslak": ("Bu sürüm henüz bir taslak.", "Taslak yayınlanana kadar tutarlar değişmez."),
    "onayli": ("Bu sürüm onaylandı ama henüz yürürlükte değil.", "Yürürlük günü gelince yeni hakedişler bu sürümle hesaplanır."),
    "yururlukte": ("Bu sürüm şu an yürürlükte.", "Yeni hakedişler bu sürümle hesaplanır."),
    "eski": ("Bu sürüm artık yürürlükte değil.", "Yeni hakedişler bu sürümle hesaplanmaz."),
}


def _tek_hesap_surumu(g: Gorunum, kural: dict) -> bool:
    """Türün bütün ayları bu sürümle mi hesaplandı? Yürürlükteki sürümden önce başka sürüm geçerli olmadıysa doğrudur."""
    if kural["durum"] != "yururlukte" or kural["surum"] != hesap_surumu(g, kural["tur"]):
        return False
    return not any(k["tur"] == kural["tur"] and k["durum"] == "eski" for k in g.kural_setleri)


def kural_surumu_raporu(g: Gorunum, b, nesne: str, kimlik: str, tur_kodu: str, surum: int, ozet=None):
    """Kural sürümünün raporu. Kimlik `TÜR-SÜRÜM` biçimindedir, örneğin `cozum-ortagi-2`.

    Taslakla bir senaryo çalıştıysa rapor senaryonun tutarlarını gösterir.
    Senaryo yoksa rapor türün şimdiki tutarlarını gösterir. Taslağın tutarı uydurulmaz.
    """
    kural = km.kural_bul(g.kural_setleri, tur_kodu, surum)
    tur = g.tur(tur_kodu)
    if not kural or not tur:
        return None
    if kural.get("son_senaryo_no"):
        senaryo = senaryo_raporu(g, b, nesne, kimlik, kural["son_senaryo_no"])
        if senaryo:
            return {**senaryo, "ozet_cumlesi": ozet} if ozet else senaryo
    aylar = aralik(g.bu_ay, 12)
    govde = _tur_aylari(g, tur, aylar)
    neden, sonuc = SURUM_DURUMU.get(kural["durum"], SURUM_DURUMU["eski"])
    kazanc = _kazanc_metni(govde["bicim"], govde["toplam"])
    ciftler = [
        {
            "neden": f"Bu sürüm {gun_metni(kural['yururluk_tarihi'])} günü yürürlüğe girdi."
            if kural["durum"] == "yururlukte" and kural.get("yururluk_tarihi")
            else neden,
            "sonuc": sonuc,
            "kaynak": kural_kaynagi(g, b, tur_kodu, surum),
        }
    ]
    for degisiklik in (kural.get("degisiklikler") or [])[:3]:
        if degisiklik == "İlk sürüm.":
            continue
        ciftler.append(
            {
                "neden": degisiklik,
                "sonuc": "Bu değişiklik taslak yayınlanınca geçerli olur."
                if kural["durum"] == "taslak"
                else "Bu değişiklik bu sürümle geçerli oldu.",
            }
        )
    # Tutar yalnız bütün ayları hesaplayan sürüm için söylenir.
    if _tek_hesap_surumu(g, kural) and govde["kazanan"] > 0:
        ciftler.append(
            {
                "neden": f"Son 12 ayda bu türde {govde['kazanan']} ortak kazanç aldı.",
                "sonuc": f"Bu sürümle toplam {kazanc} hesaplandı.",
            }
        )
    if kural["durum"] == "taslak":
        ciftler.append({"neden": "Bu taslakla henüz senaryo çalışmadı.", "sonuc": "Taslağın tutara etkisi henüz bilinmiyor."})
    yururlukteki = km.yururlukteki_kural(g.kural_setleri, tur_kodu)
    kaynaklar = [kural_kaynagi(g, b, tur_kodu, surum)]
    if yururlukteki and yururlukteki["surum"] != surum:
        kaynaklar.append(kural_kaynagi(g, b, tur_kodu, yururlukteki["surum"]))
    if ozet is None:
        ozet = (
            f"“{tur['ad']}” kural setinin {surum}. sürümü henüz taslak."
            if kural["durum"] == "taslak"
            else f"“{tur['ad']}” türündeki ortaklar son 12 ayda toplam {kazanc} kazandı."
        )
    return rapor(
        g,
        nesne,
        kimlik,
        {
            "baslik": f"“{tur['ad']}” türünün son 12 ayı",
            "ozet_cumlesi": ozet,
            "grafik": govde["grafik"],
            "tablo": govde["tablo"],
            "neden_sonuc": ciftler,
            "kaynaklar": kaynaklar,
        },
    )


# ---------------------------------------------------------------------------
# Tür matrisi ve iki türün karşılaştırması
# ---------------------------------------------------------------------------


def tur_matrisi_raporu(g: Gorunum, b, kimlik: str):
    """Bütün türlerin yürürlükteki kural bloklarının sayısı. Rapor sayıya dayanır, tutar içermez."""
    satirlar = []
    for t in g.turler:
        kural = km.yururlukteki_kural(g.kural_setleri, t["kod"])
        if not kural:
            continue
        satirlar.append({"tur": t, "surum": kural["surum"], "blok": len(kural.get("bloklar") or []), "ortak": len(_turun_ortaklari(g, t["kod"]))})
    if not satirlar:
        return None
    en_cok = sorted(satirlar, key=lambda s: -s["blok"])[0]
    return rapor(
        g,
        "tur-matrisi",
        kimlik,
        {
            "baslik": "Türlere göre kural bloğu sayısı",
            "ozet_cumlesi": f"{len(satirlar)} ortak türünden en çok kural bloğu “{en_cok['tur']['ad']}” türünde.",
            "grafik": {
                "tur": "cubuk",
                "ozet": "Grafik her türün yürürlükteki kural setinde kaç blok olduğunu gösterir.",
                "etiketler": [s["tur"]["ad"] for s in satirlar],
                "seriler": [{"ad": "Kural bloğu", "degerler": [s["blok"] for s in satirlar]}],
                "birim": "adet",
            },
            "tablo": {
                "sutunlar": [
                    sutun("tur", "Ortak türü", "metin"),
                    sutun("blok", "Kural bloğu", "metin"),
                    sutun("ortak", "Ortak sayısı", "metin"),
                    sutun("surum", "Yürürlükteki sürüm", "metin"),
                ],
                "satirlar": [
                    {
                        "tur": s["tur"]["ad"],
                        "blok": f"{s['blok']} blok",
                        "ortak": f"{s['ortak']} ortak",
                        "surum": f"{s['surum']}. sürüm",
                    }
                    for s in satirlar
                ],
            },
            "neden_sonuc": [
                {
                    "neden": f"“{s['tur']['ad']}” kural setinde {s['blok']} blok var.",
                    "sonuc": f"Bu türdeki {s['ortak']} ortağın kazancı bu bloklarla hesaplanır.",
                    "kaynak": kural_kaynagi(g, b, s["tur"]["kod"], s["surum"]),
                }
                for s in satirlar[:4]
            ],
            "kaynaklar": [kural_kaynagi(g, b, s["tur"]["kod"], s["surum"]) for s in satirlar[:4]],
        },
    )


def tur_karsilastirmasi_raporu(g: Gorunum, b, kimlik: str):
    """İki türün kârlılığı yan yana. Kimlik `SOL--SAĞ` biçimindedir."""
    parcalar = kimlik.split("--")
    sol = g.tur(parcalar[0]) if parcalar[0] else None
    sag = g.tur(parcalar[1]) if len(parcalar) > 1 and parcalar[1] else None
    if not sol or not sag:
        return None
    turlar = []
    for t in (sol, sag):
        k = _karlilik_satiri(g, t["kod"]) or {}
        turlar.append(
            {
                "tur": t,
                "ortak": len(_turun_ortaklari(g, t["kod"])),
                "musteri": k.get("musteri_sayisi", 0),
                "ciro": k.get("ciro", 0),
                "maliyet": k.get("ortak_maliyeti", 0),
                "kalan": k.get("sirkete_kalan", 0),
            }
        )
    ciftler = []
    for x in turlar:
        ciftler.append(
            {
                "neden": f"“{x['tur']['ad']}” türündeki ortaklar {tam(x['musteri'])} müşteri getirdi.",
                "sonuc": f"Bu müşteriler toplam {tutar_metni(x['ciro'])} ödedi.",
            }
        )
        ciftler.append(
            {
                "neden": f"“{x['tur']['ad']}” türündeki ortaklara {tutar_metni(x['maliyet'])} ödendi.",
                "sonuc": f"Bu türden şirkete {tutar_metni(x['kalan'])} kaldı.",
            }
        )
    return rapor(
        g,
        "tur-karsilastirmasi",
        kimlik,
        {
            "baslik": f"“{sol['ad']}” ve “{sag['ad']}” türlerinin kârlılığı",
            "ozet_cumlesi": f"“{sol['ad']}” türünden şirkete {tutar_metni(turlar[0]['kalan'])}, "
            f"“{sag['ad']}” türünden {tutar_metni(turlar[1]['kalan'])} kaldı.",
            "grafik": {
                "tur": "cubuk",
                "ozet": "Grafik iki türde ortaklara ödenen tutarı ve şirkete kalan tutarı gösterir.",
                "etiketler": [x["tur"]["ad"] for x in turlar],
                "seriler": [
                    {"ad": "Ortaklara ödenen", "degerler": [x["maliyet"] for x in turlar]},
                    {"ad": "Şirkete kalan", "degerler": [x["kalan"] for x in turlar]},
                ],
                "birim": "tl",
            },
            "tablo": {
                "sutunlar": [
                    sutun("tur", "Ortak türü", "metin"),
                    sutun("ortak", "Ortak sayısı", "metin"),
                    sutun("musteri", "Müşteri", "metin"),
                    sutun("ciro", "Ciro", "tutar"),
                    sutun("maliyet", "Ortaklara ödenen", "tutar"),
                    sutun("kalan", "Şirkete kalan", "tutar"),
                ],
                "satirlar": [
                    {
                        "tur": x["tur"]["ad"],
                        "ortak": f"{x['ortak']} ortak",
                        "musteri": f"{tam(x['musteri'])} müşteri",
                        "ciro": x["ciro"],
                        "maliyet": x["maliyet"],
                        "kalan": x["kalan"],
                    }
                    for x in turlar
                ],
            },
            "neden_sonuc": ciftler,
            "kaynaklar": [
                _tur_kaynagi(g, b, sol["kod"]),
                _tur_kaynagi(g, b, sag["kod"]),
                {
                    "tur": "karlilik",
                    "kimlik": f"{b.proje}-{sol['kod']}--{sag['kod']}",
                    "surum": None,
                    "baslik": "Kârlılık raporu",
                    "adres": "/yonetim/karlilik",
                },
            ],
        },
    )
