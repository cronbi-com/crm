""" "Bu neden böyle?" ucu: `GET /aciklama/{nesne}/{kimlik}`. Saf Python'dur.

Sunucu hesap izini, kaynak kayıtları ve tek bir yalın cümleyi döner. Açıklama kayıtlardan ve
kurallardan üretilir. Yapay zekâ kullanılmaz. Burada yeni tutar uydurulmaz. Her tutar bir kayıttan
ya da var olan bir uç işlevinden gelir.

Kullanıcı nesneyi göremiyorsa sunucu 404 döner. Böylece kaydın varlığı da sızmaz.

Kaynak: ön yüzün örnek API'sindeki `aciklama.ts`, `aciklamaKayitlari.ts` ve `aciklamaYonetim.ts`.
"""

from __future__ import annotations

import math
import re

from . import kapanis, sayi, vergi
from . import kural_metni as km
from . import uclar_hakedis as uh
from . import uclar_kisiler as uk
from . import uclar_odeme as uo
from .gorunum import Gorunum
from .hata import kayit_yok, yetki_yok
from .rapor_ortak import (
    KAPANIS_DURUM_SOZU,
    ay_kaynagi,
    etkin_kod,
    hesap_surumu,
    kapanis_kaynagi,
    karlilik_satirlari,
    kural_kaynagi,
    talepler,
    vergi_dokumu,
)
from .sayi import ay_metni, gun_metni, kurus, sayi_metni, tutar_metni
from .uclar_kurallar import senaryo_kaydi
from .yetki import etkin_ortak_kodu, gorebilir

ORTAK_AY_DESENI = re.compile(r"^(.+)-([0-9]{4}-[0-9]{2})$")
# Yalnız yönetim ekibinin açıklayabildiği türler. Ortak ve ağ lideri 403 alır.
PERSONEL_NESNELERI = frozenset({"odeme-talebi", "karlilik-satiri", "ay-kapanisi", "karar", "ortak", "senaryo"})
# Açıklaması olan bütün türler. Diğer türler 404 döner. Örneğin `kapanis-adimi` henüz açıklanmaz.
ACIKLAMA_NESNELERI = frozenset(
    {
        *PERSONEL_NESNELERI,
        "hakedis-satiri",
        "hakedis-ayi",
        "seviye",
        "odeme",
        "musteri",
        "vergi-profili",
        "belge-eslesmesi",
        "huni-adimi",
        "ag-payi",
    }
)


# ---------------------------------------------------------------------------
# Ortak parçalar
# ---------------------------------------------------------------------------


def _adim(blok: str, aciklama: str, sonuc=None, girdi=None, surum=None) -> dict:
    return {"blok": blok, "kural_surumu": surum, "girdi": girdi or {}, "sonuc": sonuc or {}, "aciklama": aciklama}


def _cevap(g: Gorunum, nesne: str, kimlik: str, adimlar: list, kaynaklar: list, ozet=None) -> dict:
    """Sözleşmedeki `Aciklama` gövdesi. Özet verilmezse son adımın cümlesi özet olur."""
    iz = [{"sira": i, **a} for i, a in enumerate(adimlar, start=1)]
    return {
        "nesne": nesne,
        "kimlik": kimlik,
        "ozet_cumlesi": ozet if ozet is not None else (iz[-1]["aciklama"] if iz else ""),
        "iz": iz,
        "kaynaklar": kaynaklar,
        "veri_zamani": g.bugun,
        "uretim": "kural",
    }


def _kaynak(tur: str, kimlik: str, baslik: str, adres) -> dict:
    return {"tur": tur, "kimlik": kimlik, "surum": None, "baslik": baslik, "adres": adres}


def _yuzde(oran: float) -> str:
    """Oranı tam yüzdeyle yazar: 0,15 için "%15"."""
    return f"%{math.floor(oran * 100 + 0.5)}"


def _kesirli_yuzde(oran: float) -> str:
    """Oranı kesirli yüzdeyle yazar: 0,125 için "%12,5"."""
    return f"%{sayi_metni(oran * 100)}"


def _geri_alma_cumlesi(ek: float) -> str:
    """Eksi tutar sözle anlatılır. Ekranda eksi işareti olmaz."""
    if ek < 0:
        return f"Geri alınan ödemeler toplamdan {tutar_metni(-ek)} düşürdü."
    return f"Düzeltmeler toplama {tutar_metni(ek)} ekledi."


def _tur_kodu(g: Gorunum, ortak_kodu: str):
    return (g.ortaklar.get(ortak_kodu) or {}).get("tur")


# ---------------------------------------------------------------------------
# Hakediş satırı
# ---------------------------------------------------------------------------


def _hakedis_satiri(g: Gorunum, b, kimlik: str):
    kayit = g.satir_haritasi.get(kimlik)
    kod = etkin_kod(b)
    if not kayit or not (kayit["ortak_kodu"] == kod if kod else gorebilir(g, b, kayit["ortak_kodu"])):
        return None
    satir = uh.satir_kur(g, kayit, uh.satir_numarasi(g, kayit))
    adimlar = [_adim(a["blok"], a["aciklama"], a["sonuc"], a["girdi"], a["kural_surumu"]) for a in satir["iz"]]
    odeme = _kaynak("musteri-odemesi", satir["odeme_kimligi"], f"{satir['musteri_adi']} ödemesi, {gun_metni(satir['tarih'])}", None)
    kaynaklar = [
        odeme,
        kural_kaynagi(g, b, _tur_kodu(g, kayit["ortak_kodu"])),
        ay_kaynagi(b, satir["ay"], satir["ortak_kodu"] if b.personel else None),
    ]
    return _cevap(g, "hakedis-satiri", kimlik, adimlar, kaynaklar)


# ---------------------------------------------------------------------------
# Hakediş ayı
# ---------------------------------------------------------------------------


def _ortak_ay_adimlari(g: Gorunum, ortak_kodu: str, ay: str, siz: bool) -> list:
    o = uh.ortak_ayi_ozeti(g, ortak_kodu, ay)
    ad = (g.ortaklar.get(ortak_kodu) or {}).get("ad", ortak_kodu)
    ay_adi = ay_metni(ay)
    odeme = gun_metni(o["odeme_tarihi"])
    surum = hesap_surumu(g, _tur_kodu(g, ortak_kodu))
    toplam = tutar_metni(o["toplam_hakedis"])
    if o["odeme_bicimi"] == "bordro":
        maas = tutar_metni(o["maas"] or 0)
        return [
            _adim(
                "maas-prim",
                f"{ay_adi} ayında maaşınız {maas} oldu." if siz else f"{ad} {ay_adi} ayında {maas} maaş aldı.",
                {"maas": o["maas"], "prim": o["toplam_hakedis"]},
                surum=surum,
            ),
            _adim(
                "sonuc",
                f"Kotanıza göre {toplam} prim kazandınız. Prim {odeme} günü ödenir."
                if siz
                else f"{ad} kotasına göre {toplam} prim kazandı. Prim {odeme} günü ödenir.",
                {"prim": o["toplam_hakedis"]},
            ),
        ]
    if o["odeme_bicimi"] == "ucretsiz_kullanim":
        adet = o["ucretsiz_ay"] or 0
        return [
            _adim(
                "ucretsiz-kullanim",
                f"{ay_adi} ayında {adet} ay ücretsiz kullanım kazandınız. Ödül nakit değildir."
                if siz
                else f"{ad} {ay_adi} ayında {adet} ay ücretsiz kullanım kazandı. Ödül nakit değildir.",
                {"ucretsiz_ay": adet},
                surum=surum,
            )
        ]
    adimlar = []
    if o["tahsilat"] is not None:
        tahsilat = tutar_metni(o["tahsilat"])
        adimlar.append(
            _adim(
                "olay",
                f"{ay_adi} ayında toplam {tahsilat} tahsilat yaptınız." if siz else f"{ad} {ay_adi} ayında toplam {tahsilat} tahsilat yaptı.",
                {"tahsilat": o["tahsilat"]},
            )
        )
    if o["kota_seviyesi"] is not None and o["oran"] is not None:
        # Sunucu ilk seviyeyi 0 olarak tutar. Okur ilk seviyeyi "1. seviye" diye bilir.
        sira = o["kota_seviyesi"] + 1
        adimlar.append(
            _adim(
                "kota",
                f"Bu tahsilatla {sira}. seviyedesiniz. Oranınız {_yuzde(o['oran'])} oldu."
                if siz
                else f"Bu tahsilatla {ad} {sira}. seviyede. Oranı {_yuzde(o['oran'])} oldu.",
                {"seviye": o["kota_seviyesi"], "oran": o["oran"]},
                {"tahsilat": o["tahsilat"]},
                surum,
            )
        )
    adimlar.append(
        _adim(
            "satirlar",
            f"Bu ayda {o['satir_sayisi']} hakediş satırı var. Her satırın kendi hesabı vardır.",
            {"satir_sayisi": o["satir_sayisi"]},
        )
    )
    ek = g.ek_toplam(ortak_kodu, ay)
    if ek != 0:
        adimlar.append(_adim("geri-alma", _geri_alma_cumlesi(ek), {"tutar": ek}))
    adimlar.append(
        _adim(
            "sonuc",
            f"Satırların toplamı {toplam} eder. Bu tutar {odeme} günü ödenir."
            if siz
            else f"{ad} için satırların toplamı {toplam} eder. Ödeme {odeme} günü yapılır.",
            {"toplam_hakedis": o["toplam_hakedis"]},
        )
    )
    return adimlar


def _ortak_ay_cumlesi(g: Gorunum, ortak_kodu: str, ay: str, siz: bool) -> str:
    """Ortağın ayını tek cümleyle söyler. Tutar ortağın ay özetinden gelir."""
    o = uh.ortak_ayi_ozeti(g, ortak_kodu, ay)
    ad = (g.ortaklar.get(ortak_kodu) or {}).get("ad", ortak_kodu)
    ay_adi = ay_metni(ay)
    if o["odeme_bicimi"] == "ucretsiz_kullanim":
        adet = o["ucretsiz_ay"] or 0
        if siz:
            return f"{ay_adi} ayında {adet} ay ücretsiz kullanım kazandınız."
        return f"{ad} {ay_adi} ayında {adet} ay ücretsiz kullanım kazandı."
    tur = "prim" if o["odeme_bicimi"] == "bordro" else "hakediş"
    toplam = tutar_metni(o["toplam_hakedis"])
    return f"{ay_adi} ayında {toplam} {tur} kazandınız." if siz else f"{ad} {ay_adi} ayında {toplam} {tur} kazandı."


def _proje_ay_adimlari(g: Gorunum, ay: str):
    k = g.proje_ayi(ay)
    if not k:
        return None
    ek = g.proje_ek_toplami(ay)
    toplam = kurus(k["ortaklara_odenecek"] + ek)
    surum = hesap_surumu(g)
    adimlar = [
        _adim("olay", f"{ay_metni(ay)} ayında müşteriler toplam {tutar_metni(k['tahsilat'])} ödedi.", {"tahsilat": k["tahsilat"]}),
        _adim(
            "nakit",
            f"Ortaklar bu ödemelerden {tutar_metni(k['nakit_hakedis'])} nakit hakediş kazandı.",
            {"nakit_hakedis": k["nakit_hakedis"]},
            surum=surum,
        ),
        _adim(
            "maas-prim",
            f"Kadrolu uzmanlar {tutar_metni(k['kadrolu_prim'])} prim kazandı. Maaşlar bu toplama girmez.",
            {"kadrolu_prim": k["kadrolu_prim"]},
            surum=surum,
        ),
    ]
    if ek != 0:
        adimlar.append(_adim("geri-alma", _geri_alma_cumlesi(ek), {"tutar": ek}))
    adimlar.append(_adim("sonuc", f"Bu ay ortaklara toplam {tutar_metni(toplam)} ödenecek.", {"toplam": toplam}))
    return adimlar


def _hakedis_ayi(g: Gorunum, b, kimlik: str, ortak):
    # Kabuk katmanı ortak süzgecini kimlikte taşır: `ORTAK-AY`. Kaynak kimliği de bu biçimdedir.
    eslesme = ORTAK_AY_DESENI.match(kimlik)
    ay, suzgec = (eslesme.group(2), eslesme.group(1)) if not ortak and eslesme else (kimlik, ortak)
    if not sayi.ay_gecerli(ay):
        return None
    kendi = etkin_kod(b)
    if kendi:
        kaynaklar = [kural_kaynagi(g, b, _tur_kodu(g, kendi)), ay_kaynagi(b, ay, None)]
        return _cevap(g, "hakedis-ayi", ay, _ortak_ay_adimlari(g, kendi, ay, True), kaynaklar, _ortak_ay_cumlesi(g, kendi, ay, True))
    if suzgec and suzgec in g.ortaklar:
        kaynaklar = [kural_kaynagi(g, b, _tur_kodu(g, suzgec)), ay_kaynagi(b, ay, suzgec), kapanis_kaynagi(b, ay)]
        adimlar = _ortak_ay_adimlari(g, suzgec, ay, False)
        return _cevap(g, "hakedis-ayi", ay, adimlar, kaynaklar, _ortak_ay_cumlesi(g, suzgec, ay, False))
    adimlar = _proje_ay_adimlari(g, ay)
    if not adimlar:
        return None
    return _cevap(g, "hakedis-ayi", ay, adimlar, [kural_kaynagi(g, b), ay_kaynagi(b, ay, None), kapanis_kaynagi(b, ay)])


# ---------------------------------------------------------------------------
# Ödeme talebi
# ---------------------------------------------------------------------------


def _odeme(g: Gorunum, b, nesne: str, no: str):
    talep = next((t for t in talepler(g, b) if t["no"] == no), None)
    if not talep:
        return None
    siz = not b.personel
    ad = talep["ortak_adi"]
    ay_adi = ay_metni(talep["ay"])
    tarih = gun_metni(talep["odeme_tarihi"])
    tutar = tutar_metni(talep["tutar"])
    adimlar = [
        _adim(
            "olay",
            f"{ay_adi} ayında {tutar} hakediş kazandınız." if siz else f"{ad} {ay_adi} ayında {tutar} hakediş kazandı.",
            {"tutar": talep["tutar"]},
        )
    ]
    kapanis_kaydi = kapanis.kapanis_bul(g, talep["ay"])
    if kapanis_kaydi:
        durum = kapanis_kaydi["durum"]
        adimlar.append(_adim("ay-kapanisi", f"{ay_adi} ay kapanışı “{KAPANIS_DURUM_SOZU[durum]}” durumunda.", {"durum": durum}))
    if talep["belge_durumu"] == "bekleniyor":
        cumle = (
            "Faturanız henüz gelmedi. Fatura gelmeden ödeme onaylanmaz."
            if siz
            else f"{ad} henüz faturasını yüklemedi. Fatura gelmeden ödeme onaylanmaz."
        )
        adimlar.append(_adim("belge", cumle, {"belge_durumu": talep["belge_durumu"]}))
    elif talep["belge_durumu"] == "geldi":
        adimlar.append(_adim("belge", "Faturanız geldi." if siz else f"{ad} faturasını yükledi.", {"belge_durumu": talep["belge_durumu"]}))
    dokum = vergi_dokumu(g, talep)
    if dokum:
        if dokum["kdv"] is not None and dokum["kdv_orani"] is not None:
            adimlar.append(
                _adim(
                    "vergi",
                    f"Faturaya {_yuzde(dokum['kdv_orani'])} KDV eklenir. KDV {tutar_metni(dokum['kdv'])} olur.",
                    {"kdv": dokum["kdv"]},
                    {"kdv_haric": dokum["kdv_haric"], "kdv_orani": dokum["kdv_orani"]},
                )
            )
        if dokum["stopaj"] is not None and dokum["stopaj_orani"] is not None and dokum["stopaj"] > 0:
            adimlar.append(
                _adim(
                    "vergi",
                    f"{_yuzde(dokum['stopaj_orani'])} stopaj kesilir. Stopaj {tutar_metni(dokum['stopaj'])} olur.",
                    {"stopaj": dokum["stopaj"]},
                    {"stopaj_orani": dokum["stopaj_orani"]},
                )
            )
        elif dokum["stopaj"] is None:
            adimlar.append(_adim("vergi", "Stopaj oranını muhasebe ekibi henüz belirlemedi."))
        if dokum["odenecek"] is not None:
            yatan = tutar_metni(dokum["odenecek"])
            adimlar.append(_adim("vergi", f"Hesabınıza {yatan} yatar." if siz else f"{ad} hesabına {yatan} yatar.", {"odenecek": dokum["odenecek"]}))
    if talep["durum"] == "odendi":
        durum_cumlesi = f"Ödeme {tarih} günü yapıldı."
    elif talep["durum"] == "onaylandi":
        durum_cumlesi = f"Muhasebe ekibi ödemeyi onayladı. Ödeme {tarih} günü yapılır."
    elif talep["belge_durumu"] == "bekleniyor":
        durum_cumlesi = f"Ödeme fatura gelince onaya gider. Ödeme günü {tarih} olarak planlandı."
    else:
        durum_cumlesi = f"Ödeme muhasebe ekibinin onayını bekliyor. Ödeme günü {tarih} olarak planlandı."
    adimlar.append(_adim("sonuc", durum_cumlesi, {"durum": talep["durum"]}))
    kaynaklar = [
        _kaynak("odeme-talebi", talep["no"], f"{talep['no']} numaralı ödeme talebi", "/yonetim/odemeler" if b.personel else "/odemeler"),
        ay_kaynagi(b, talep["ay"], talep["ortak_kodu"] if b.personel else None),
    ]
    if dokum:
        profil = (g.ortaklar.get(talep["ortak_kodu"]) or {}).get("vergi_profili_kodu") or "fatura"
        kaynaklar.append(_kaynak("vergi-profili", profil, "Vergi profili", "/yonetim/vergi" if b.personel else "/profil"))
    if kapanis_kaydi:
        kaynaklar.append(kapanis_kaynagi(b, talep["ay"]))
    return _cevap(g, nesne, no, adimlar, kaynaklar)


# ---------------------------------------------------------------------------
# Kârlılık satırı
# ---------------------------------------------------------------------------


def _topla(satirlar: list, alan: str):
    toplam = 0
    for s in satirlar:
        toplam += s[alan]
    return toplam


def _karlilik(g: Gorunum, b, tur: str):
    satirlar = karlilik_satirlari(g)
    toplam_mi = tur == "toplam"
    if toplam_mi:
        satir = {
            "tur_adi": "Bütün türler",
            "musteri_sayisi": _topla(satirlar, "musteri_sayisi"),
            "ciro": kurus(_topla(satirlar, "ciro")),
            "ortak_maliyeti": kurus(_topla(satirlar, "ortak_maliyeti")),
            "sirkete_kalan": kurus(_topla(satirlar, "sirkete_kalan")),
        }
    else:
        satir = next((s for s in satirlar if s["tur"] == tur), None)
    if not satir:
        return None
    kim = "Bütün ortaklar" if toplam_mi else f"“{satir['tur_adi']}” türündeki ortaklar"
    adimlar = [
        _adim("musteri", f"{kim} {satir['musteri_sayisi']} müşteri getirdi.", {"musteri_sayisi": satir["musteri_sayisi"]}),
        _adim("ciro", f"Bu müşteriler toplam {tutar_metni(satir['ciro'])} ödedi.", {"ciro": satir["ciro"]}),
        _adim(
            "maliyet",
            f"Bu ortaklara toplam {tutar_metni(satir['ortak_maliyeti'])} ödendi. Hakediş, maaş, prim ve ücretsiz kullanım bu tutara girer.",
            {"ortak_maliyeti": satir["ortak_maliyeti"]},
        ),
        _adim(
            "sonuc",
            f"Ödenen tutar ciroden çıkınca şirkete {tutar_metni(satir['sirkete_kalan'])} kaldı.",
            {"sirkete_kalan": satir["sirkete_kalan"]},
        ),
    ]
    kaynaklar = [_kaynak("karlilik", f"{b.proje}-{tur}", "Kârlılık raporu", "/yonetim/karlilik")]
    if not toplam_mi:
        kaynaklar.append(kural_kaynagi(g, b, tur))
    return _cevap(g, "karlilik-satiri", tur, adimlar, kaynaklar)


# ---------------------------------------------------------------------------
# Ay kapanışı
# ---------------------------------------------------------------------------


def _ay_kapanisi(g: Gorunum, b, ay: str):
    if not sayi.ay_gecerli(ay):
        return None
    k = kapanis.kapanis_bul(g, ay)
    if not k:
        return None
    proje_ayi = g.proje_ayi(ay)
    surum = hesap_surumu(g)
    adimlar = []
    if proje_ayi:
        adimlar += [
            _adim(
                "nakit",
                f"{ay_metni(ay)} ayında ortaklar {tutar_metni(proje_ayi['nakit_hakedis'])} nakit hakediş kazandı.",
                {"nakit_hakedis": proje_ayi["nakit_hakedis"]},
                surum=surum,
            ),
            _adim(
                "maas-prim",
                f"Kadrolu uzmanlar {tutar_metni(proje_ayi['kadrolu_prim'])} prim kazandı. Maaşlar bu toplama girmez.",
                {"kadrolu_prim": proje_ayi["kadrolu_prim"]},
                surum=surum,
            ),
        ]
    duzeltme = k.get("duzeltme_toplami") or 0
    if duzeltme != 0:
        cumle = (
            f"Ön kapanıştaki düzeltmeler toplamdan {tutar_metni(-duzeltme)} düşürdü."
            if duzeltme < 0
            else f"Ön kapanıştaki düzeltmeler toplama {tutar_metni(duzeltme)} ekledi."
        )
        adimlar.append(_adim("duzeltme", cumle, {"duzeltme_toplami": duzeltme}))
    adimlar.append(_adim("durum", f"Kapanış şu an “{KAPANIS_DURUM_SOZU[k['durum']]}” durumunda.", {"durum": k["durum"]}))
    engeller = k.get("engeller") or []
    adimlar += [_adim("engel", engel) for engel in engeller]
    # Sonuç her zaman son adımdır. Ekran son adımı "Sonuç" diye gösterir.
    sonuc = f"Bu ay {k['ortak_sayisi']} ortağa toplam {tutar_metni(k['toplam_hakedis'])} ödenecek."
    adimlar.append(_adim("sonuc", sonuc, {"toplam_hakedis": k["toplam_hakedis"], "ortak_sayisi": k["ortak_sayisi"]}))
    kaynaklar = [kapanis_kaynagi(b, ay), ay_kaynagi(b, ay, None), kural_kaynagi(g, b)]
    return _cevap(g, "ay-kapanisi", ay, adimlar, kaynaklar, engeller[0] if engeller else sonuc)


# ---------------------------------------------------------------------------
# Seviye
# ---------------------------------------------------------------------------


def _seviye(g: Gorunum, b, kimlik: str):
    """Ortağın bir aydaki seviyesi: tahsilat, eşik ve oran.

    Tahsilat, seviye ve oran ortağın ay kaydından gelir. Eşikler yürürlükteki kuralın kota bloğundan gelir.
    Kimlik ay kodudur. Yönetim ekibi kimliği `ORTAK-AY` biçiminde verir.
    Ortak da kendi kodunu kimliğe yazabilir. Başka ortağın seviyesi ortağa açılmaz.
    """
    eslesme = ORTAK_AY_DESENI.match(kimlik)
    ay = eslesme.group(2) if eslesme else kimlik
    ortak_kodu = eslesme.group(1) if eslesme else etkin_kod(b)
    if not sayi.ay_gecerli(ay) or not ortak_kodu or not gorebilir(g, b, ortak_kodu):
        return None
    kayit = g.ortak_ayi(ortak_kodu, ay)
    ortak = g.ortaklar.get(ortak_kodu)
    if not kayit or not ortak or kayit.get("kota_seviyesi") is None or kayit.get("oran") is None:
        return None
    kural = km.yururlukteki_kural(g.kural_setleri, ortak["tur"])
    tablolar = km.kademe_tablolari((kural or {}).get("bloklar") or [], [kayit["katki"]] if kayit.get("katki") else None)
    tablo = tablolar[0] if tablolar else None
    satirlar = tablo["satirlar"] if tablo else []
    seviye = kayit["kota_seviyesi"]
    esik = satirlar[seviye]["esik"] if 0 <= seviye < len(satirlar) else None
    sonraki = satirlar[seviye + 1] if 0 <= seviye + 1 < len(satirlar) else None
    siz = not b.personel
    ad = ortak["ad"]
    ay_adi = ay_metni(ay)
    surum = kural["surum"] if kural else hesap_surumu(g, ortak["tur"])
    # Sunucu ilk seviyeyi 0 olarak tutar. Okur ilk seviyeyi "1. seviye" diye bilir.
    sira = seviye + 1
    tahsilat = tutar_metni(kayit["tahsilat"])
    oran = _yuzde(kayit["oran"])
    adimlar = [
        _adim(
            "olay",
            f"{ay_adi} ayında toplam {tahsilat} tahsilat yaptınız." if siz else f"{ad} {ay_adi} ayında toplam {tahsilat} tahsilat yaptı.",
            {"tahsilat": kayit["tahsilat"]},
        )
    ]
    if esik is not None:
        cumle = (
            f"{sira}. seviyenin eşiği {tutar_metni(esik)}. Tahsilat bu eşiği geçti."
            if esik > 0
            else f"{sira}. seviye ilk seviyedir. Bu seviyenin eşiği yoktur."
        )
        adimlar.append(_adim("kota", cumle, {"seviye": seviye}, {"tahsilat": kayit["tahsilat"], "esik": esik}, surum))
    adimlar.append(
        _adim(
            "oran",
            f"{sira}. seviyede oranınız {oran} olur." if siz else f"{sira}. seviyede {ad} için oran {oran} olur.",
            {"seviye": seviye, "oran": kayit["oran"]},
            surum=surum,
        )
    )
    if tablo and tablo.get("aciklama"):
        adimlar.append(_adim("uygulama", tablo["aciklama"]))
    kalan = kayit.get("sonraki_seviye_kalan")
    if sonraki and kalan is not None:
        adimlar.append(
            _adim(
                "sonraki",
                f"{sira + 1}. seviyenin eşiği {tutar_metni(sonraki['esik'])}. Bu eşiğe {tutar_metni(kalan)} kaldı. "
                f"O seviyede oran {_yuzde(sonraki['oran'])} olur.",
                {"kalan": kalan, "oran": sonraki["oran"]},
                {"esik": sonraki["esik"]},
            )
        )
    else:
        adimlar.append(_adim("sonraki", "En üst seviyedesiniz." if siz else f"{ad} en üst seviyede."))
    ozet = f"{ay_adi} ayında {sira}. seviyedesiniz. Oranınız {oran}." if siz else f"{ad} {ay_adi} ayında {sira}. seviyede. Oranı {oran}."
    kaynaklar = [kural_kaynagi(g, b, ortak["tur"]), ay_kaynagi(b, ay, ortak_kodu if b.personel else None)]
    return _cevap(g, "seviye", kimlik, adimlar, kaynaklar, ozet)


# ---------------------------------------------------------------------------
# Karar
# ---------------------------------------------------------------------------


def _karar(g: Gorunum, b, no: str):
    karar = kapanis.karar_bul(g, no, b.rol)
    if not karar:
        return None
    adimlar = [
        _adim("olay", karar["aciklama"], {"tur": karar["tur"]}),
        _adim("kural", karar["neden"], surum=hesap_surumu(g) if karar["tur"] == "kural_seti" else None),
    ]
    if karar["etki"]:
        tutar = karar["etki"]["tutar"]
        adimlar.append(_adim("etki", karar["etki"]["cumle"].replace("{{tutar}}", tutar_metni(tutar)), {"tutar": tutar}))
    if karar["durum"] == "bekliyor" and karar.get("son_tarih"):
        gun = gun_metni(karar["son_tarih"])
        cumle = f"Kararın son günü {gun} idi. Bu gün geçti." if karar["gecikti"] else f"Kararın son günü {gun}."
        adimlar.append(_adim("son-gun", cumle, {"son_tarih": karar["son_tarih"], "gecikti": karar["gecikti"]}))
    if karar["durum"] == "onaylandi":
        sonuc = "Bu karar onaylandı."
    elif karar["durum"] == "reddedildi":
        sonuc = "Bu karar reddedildi."
    elif karar["tur"] == "ay_kapanisi":
        sonuc = "Bu karar ay kapanışı ekranında verilir."
    elif karar["secenekler"]:
        sonuc = "Bu kararı siz verirsiniz. Onay iki adımda verilir."
    else:
        sonuc = "Bu kararı Sahip verir."
    adimlar.append(_adim("sonuc", sonuc, {"durum": karar["durum"]}))
    return _cevap(g, "karar", no, adimlar, [_kaynak("karar", karar["no"], karar["baslik"], karar["adres"])], karar["neden"])


# ---------------------------------------------------------------------------
# Vergi profili
# ---------------------------------------------------------------------------

BELGE_CUMLESI = {
    "fatura": "Bu profildeki ortak her ödeme için fatura keser.",
    "serbest_meslek_makbuzu": "Bu profildeki ortak her ödeme için serbest meslek makbuzu keser.",
    "gider_pusulasi": "Gider pusulasını şirket ortak adına düzenler. Ortak belgeyi imzalar.",
    "bordro": "Bu profilde belge gerekmez. Prim bordroya eklenir.",
    "yok": "Bu profilde belge gerekmez. Ödül ücretsiz kullanım olarak verilir.",
}


def _vergi_profili(g: Gorunum, b, kod: str):
    kayit = vergi.profil_bul(g.vergi_profilleri, kod) if kod else None
    if not kayit:
        return None
    # Ortak yalnız kendi profilini görür.
    if not b.personel and (g.ortaklar.get(b.ortak_kodu) or {}).get("vergi_profili_kodu") != kod:
        return None
    adet = sum(1 for o in g.ortak_listesi if o.get("vergi_profili_kodu") == kod)
    p = vergi.profil_ayrintisi(kayit, adet)
    adimlar = []
    if p.get("hukuki_bicim"):
        adimlar.append(_adim("yasal-bicim", f"Bu profil şu yasal biçim içindir: {p['hukuki_bicim']}."))
    adimlar.append(_adim("belge", BELGE_CUMLESI.get(p["belge_turu"], BELGE_CUMLESI["fatura"]), {"belge_turu": p["belge_turu"]}))
    kdv, stopaj = p.get("kdv_orani"), p.get("stopaj_orani")
    if kdv is None:
        kdv_cumlesi = "KDV oranını muhasebe ekibi henüz belirlemedi."
    else:
        kdv_cumlesi = "Bu belgede KDV yok." if kdv == 0 else f"Belgeye {_kesirli_yuzde(kdv)} KDV eklenir."
    adimlar.append(_adim("kdv", kdv_cumlesi, {"kdv_orani": kdv}))
    if stopaj is None:
        stopaj_cumlesi = "Stopaj oranını muhasebe ekibi henüz belirlemedi."
    else:
        stopaj_cumlesi = "Bu profilde stopaj kesilmez." if stopaj == 0 else f"Ödemeden {_kesirli_yuzde(stopaj)} stopaj kesilir."
    adimlar.append(_adim("stopaj", stopaj_cumlesi, {"stopaj_orani": stopaj}))
    adimlar.append(_adim("onay", "Oranlar örnektir. Mali müşavir oranları onaylamalıdır."))
    if b.personel:
        adimlar.append(_adim("ortak-sayisi", f"Bu projede {p['ortak_sayisi']} ortak bu profili kullanıyor.", {"ortak_sayisi": p["ortak_sayisi"]}))
    adimlar.append(_adim("sonuc", p["aciklama"]))
    kaynak = _kaynak("vergi-profili", kod, f"{p['ad']} vergi profili", "/yonetim/vergi" if b.personel else "/profil")
    return _cevap(g, "vergi-profili", kod, adimlar, [kaynak])


# ---------------------------------------------------------------------------
# Belge eşleşmesi
# ---------------------------------------------------------------------------


def _belge_eslesmesi(g: Gorunum, b, no: str):
    belge = next((x for x in uo.belgeler(g, b) if x["no"] == no), None)
    if not belge:
        return None
    siz = b.ortak_kodu == belge["ortak_kodu"]
    ad = belge["ortak_adi"]
    ay_adi = ay_metni(belge["ay"])
    belge_adi = uo.BELGE_ADLARI[belge["tur"]]
    tutar = tutar_metni(belge["tutar"])
    fatura = belge["fatura"]
    adimlar = [
        _adim(
            "olay",
            f"{ay_adi} ayı için {tutar} tutarında ödeme talebiniz var." if siz else f"{ad} için {ay_adi} ayında {tutar} tutarında ödeme talebi var.",
            {"tutar": belge["tutar"]},
        ),
        _adim(
            "belge",
            f"Vergi profilinize göre bu ödeme için {belge_adi} gerekir." if siz else f"Vergi profiline göre bu ödeme için {belge_adi} gerekir.",
            {"tur": belge["tur"]},
        ),
        _adim(
            "tutar",
            f"Belgede KDV hariç tutar {tutar_metni(fatura['kdv_haric'])} olmalı. Belgenin toplamı {tutar_metni(fatura['toplam'])} olmalı.",
            {"kdv_haric": fatura["kdv_haric"], "toplam": fatura["toplam"]},
        ),
    ]
    dosya = belge.get("dosya")
    if dosya:
        adimlar.append(_adim("dosya", f"“{dosya['ad']}” dosyası {gun_metni(dosya['yuklenme_tarihi'])} günü yüklendi.", {"dosya": dosya["ad"]}))
    elif belge["durum"] == "kesilmeli":
        adimlar.append(_adim("dosya", "Belge henüz yüklenmedi."))
    else:
        adimlar.append(_adim("dosya", "Belge geldi."))
    if belge["durum"] == "kesilmeli":
        sonuc = f"Belge gelmeden eşleşme başlamaz. Son gün {gun_metni(belge['son_tarih'])}."
    elif belge["durum"] == "yuklendi":
        sonuc = "Muhasebe ekibi belgeyi ödeme talebiyle karşılaştırıyor."
    else:
        sonuc = "Belge ödeme talebiyle eşleşti."
    adimlar.append(_adim("sonuc", sonuc, {"durum": belge["durum"]}))
    talep_no = belge["odeme_talebi_no"]
    kaynaklar = [_kaynak("odeme-talebi", talep_no, f"{talep_no} numaralı ödeme talebi", "/yonetim/odemeler" if b.personel else "/odemeler")]
    profil = (g.ortaklar.get(belge["ortak_kodu"]) or {}).get("vergi_profili_kodu")
    if profil:
        kaynaklar.append(_kaynak("vergi-profili", profil, "Vergi profili", "/yonetim/vergi" if b.personel else "/profil"))
    return _cevap(g, "belge-eslesmesi", no, adimlar, kaynaklar)


# ---------------------------------------------------------------------------
# Huni adımı
# ---------------------------------------------------------------------------

ADIM_TANIMI = {
    "tiklama": "Tıklama, bağlantıya tıklayan kişidir.",
    "kayit": "Kayıt, bağlantıyla gelip kayıt olan kişidir. Buna tanıştırma da denir.",
    "musteri": "Müşteri, tanıştırmadan sonra satın alan kişidir.",
    "tahsilat": "Tahsilat, en az bir ödemesi alınmış müşteridir. İade edilen ödeme sayılmaz.",
}
ADIM_ADI = {"tiklama": "tıklama", "kayit": "kayıt", "musteri": "müşteri", "tahsilat": "tahsilat"}


def _huni_adimi(g: Gorunum, b, adim_kodu: str):
    baglantilar = [x for x in g.depo.baglantilar(g.proje) if gorebilir(g, b, x["ortak_kodu"])]
    liste = uk.huni_adimlari(g, baglantilar)
    sira = next((i for i, a in enumerate(liste) if a["adim"] == adim_kodu), None)
    # Ölçülmeyen adım açıklanmaz. Eylem listesi de bu adımda açıklamayı kapatır.
    if sira is None or liste[sira]["sayi"] is None:
        return None
    adim = liste[sira]
    onceki = liste[sira - 1] if sira > 0 else None
    adimlar = [
        _adim("tanim", ADIM_TANIMI[adim["adim"]]),
        _adim(
            "olay",
            f"{len(baglantilar)} bağlantıdan {adim['sayi']} kişi bu adıma ulaştı.",
            {"sayi": adim["sayi"], "baglanti_sayisi": len(baglantilar)},
        ),
    ]
    if onceki and onceki["sayi"] is not None and adim["kayip"] is not None:
        cumle = (
            f"Önceki adımda {onceki['sayi']} kişi vardı. Hepsi bu adıma geçti."
            if adim["kayip"] == 0
            else f"Önceki adımda {onceki['sayi']} kişi vardı. {adim['kayip']} kişi bu adıma geçmedi."
        )
        adimlar.append(_adim("kayip", cumle, {"kayip": adim["kayip"], "gecis_orani": adim["gecis_orani"]}, {"onceki": onceki["sayi"]}))
        if adim["gecis_orani"] is not None:
            oran = _kesirli_yuzde(adim["gecis_orani"])
            adimlar.append(_adim("oran", f"Önceki adımdan geçenlerin oranı {oran} oldu.", {"gecis_orani": adim["gecis_orani"]}))
    elif onceki:
        adimlar.append(_adim("kayip", f"Önceki adım ({ADIM_ADI[onceki['adim']]}) ölçülmüyor. Bu yüzden kayıp hesaplanmaz."))
    if adim["kayip"] is not None and adim["kayip"] > 0:
        ozet = f"Bu adımda {adim['sayi']} kişi var. Önceki adımdan {adim['kayip']} kişi geçmedi."
    else:
        ozet = f"Bu adımda {adim['sayi']} kişi var."
    adimlar.append(_adim("sonuc", ozet, {"sayi": adim["sayi"]}))
    return _cevap(g, "huni-adimi", adim["adim"], adimlar, [_kaynak("baglanti", "huni", "Bağlantı hunisi", "/baglantilar")], ozet)


# ---------------------------------------------------------------------------
# Ağ payı
# ---------------------------------------------------------------------------


def _ag_payi(g: Gorunum, b, kod: str):
    ortak = g.ortaklar.get(kod)
    if not ortak:
        return None
    politika = uk.politika_al(g, b)
    kendisi = False
    if not b.personel:
        seviye = uk.gorunenler(g, b.ortak_kodu, politika["alt_seviye_sayisi"]).get(kod)
        if seviye is None:
            return None
        kendisi = seviye == 0
    # Tutarı gizli kişi açıklanmaz. Açıklama gizli tutarı gösterirdi.
    if not kendisi and not politika["toplam_gorunur"]:
        return None
    ad = "Siz" if kendisi else (ortak["ad"] if politika["ad_gorunur"] else "Bu kişi")
    bu_ay = (g.ortak_ayi(kod, g.bu_ay) or {}).get("toplam_hakedis", 0)
    toplam = uk._toplam_ham(g, kod)
    ay_adi = ay_metni(g.bu_ay)
    adimlar = [
        _adim(
            "olay",
            f"{ay_adi} ayında {tutar_metni(bu_ay)} hakediş kazandınız." if kendisi else f"{ad} {ay_adi} ayında {tutar_metni(bu_ay)} hakediş kazandı.",
            {"bu_ay_hakedis": bu_ay},
        ),
        _adim(
            "toplam",
            f"Bütün aylarda toplam {tutar_metni(toplam)} kazandınız." if kendisi else f"{ad} bütün aylarda toplam {tutar_metni(toplam)} kazandı.",
            {"toplam_hakedis": toplam},
        ),
    ]
    kural = next((k for k in g.kural_setleri if k["tur"] == ortak["tur"] and k["durum"] == "yururlukte"), None)
    blok = next((x for x in (kural or {}).get("bloklar") or [] if x["tur"] == "ag-payi"), None)
    oranlar = ((blok or {}).get("ayarlar") or {}).get("seviye_oranlari")
    surum = kural["surum"] if kural else None
    tur_adi = ortak.get("tur_adi", "")
    if isinstance(oranlar, list) and oranlar:
        sayilar = [o for o in oranlar if isinstance(o, (int, float)) and not isinstance(o, bool)]
        cumleler = " ".join(f"{i}. üst ortak {_kesirli_yuzde(o)} alır." for i, o in enumerate(sayilar, start=1))
        kural_cumlesi = f"“{tur_adi}” kural setinde ağ payı kuralı var."
        adimlar.append(_adim("ag-payi", f"{kural_cumlesi} {cumleler}", girdi={"seviye_oranlari": oranlar}, surum=surum))
        sonuc = "Ağ payı tutarları hakediş satırlarında görünür."
    else:
        kural_cumlesi = f"“{tur_adi}” kural setinde ağ payı kuralı yok."
        adimlar.append(_adim("ag-payi", kural_cumlesi, surum=surum))
        if kendisi:
            sonuc = "Bu yüzden hakedişinizden üst ortaklara pay ayrılmaz."
        elif b.personel:
            sonuc = "Bu yüzden bu kişinin hakedişinden üst ortaklara pay ayrılmaz."
        else:
            sonuc = "Bu yüzden bu kişi size ağ payı kazandırmaz."
    adimlar.append(_adim("sonuc", sonuc))
    kaynaklar = [
        kural_kaynagi(g, b, ortak["tur"]),
        _kaynak("ortak", kod, "Sizin ağ kaydınız" if kendisi else f"{ad} ağ kaydı", "/ag" if kendisi else f"/ag/{kod}"),
    ]
    # Özet tek başına okunur. Bu yüzden kural cümlesi sonucun önüne gelir.
    return _cevap(g, "ag-payi", kod, adimlar, kaynaklar, f"{kural_cumlesi} {sonuc}")


# ---------------------------------------------------------------------------
# Ortak, müşteri ve senaryo. Bu açıklamalarda adımlar yalnız cümle taşır. Özet ilk adımdan gelir.
# ---------------------------------------------------------------------------

MUSTERI_DURUM_CUMLESI = {
    "aktif": "Müşteri şu anda aktif.",
    "ayrildi": "Müşteri ayrıldı.",
    "iade": "Müşteri ödemesini iade aldı.",
}


def _cumle_cevabi(g: Gorunum, nesne: str, kimlik: str, adimlar: list, kaynaklar: list, ozet=None) -> dict:
    return _cevap(g, nesne, kimlik, adimlar, kaynaklar, ozet if ozet is not None else (adimlar[0]["aciklama"] if adimlar else ""))


def _ortak(g: Gorunum, b, kod: str):
    ortak = g.ortaklar.get(kod)
    if not ortak:
        return None
    bu_ay = (g.ortak_ayi(kod, g.bu_ay) or {}).get("toplam_hakedis", 0)
    cumleler = uk.performans_cumleleri(g, ortak, g.toplam_hakedis(kod), bu_ay, uk.ortak_musteri_satirlari(g, kod))
    surum = hesap_surumu(g, ortak["tur"])
    adimlar = [
        _adim("tur", f"{ortak['ad']} “{ortak.get('tur_adi', '')}” türünde bir çözüm ortağıdır.", surum=surum),
        *[_adim("performans", c) for c in cumleler],
    ]
    toplam = next((c for c in cumleler if c.startswith("Şimdiye kadar")), None)
    ozet = f"{ortak['ad']} {toplam[0].lower()}{toplam[1:]}" if toplam else None
    kaynaklar = [_kaynak("ortak", ortak["kod"], f"{ortak['ad']} kaydı", f"/yonetim/ortaklar/{ortak['kod']}"), kural_kaynagi(g, b, ortak["tur"], surum)]
    return _cumle_cevabi(g, "ortak", kod, adimlar, kaynaklar, ozet)


def musteri_izi(g: Gorunum, b, kod: str):
    """Müşterinin izi. Cümleler müşteri kaydından kurulur. Görülemeyen müşteri için `None` döner."""
    m = g.musteriler.get(kod)
    if not m or not uk.musteri_gorebilir(b, m):
        return None
    satir = uk.musteri_satiri(g, m, uk._hakedis_toplamlari(g, b), uk._odeme_toplamlari(g))
    kapatan = uk._musteri_ortagi(g, b, m["kapatan_kodu"])
    cumleler = [f"{m['ad']} {gun_metni(m['satis_tarihi'])} günü müşteri oldu."]
    if kapatan["siz"]:
        cumleler.append("Satışı siz kapattınız.")
    else:
        cumleler.append(f"Satışı {kapatan['ad']} kapattı." if kapatan["ad"] else "Satışı başka bir çözüm ortağı kapattı.")
    if m.get("tanistiran_kodu"):
        tanistiran = uk._musteri_ortagi(g, b, m["tanistiran_kodu"])
        if tanistiran["siz"]:
            cumleler.append("Müşteriyi siz tanıştırdınız.")
        else:
            cumleler.append(f"Müşteriyi {tanistiran['ad']} tanıştırdı." if tanistiran["ad"] else "Müşteriyi başka bir çözüm ortağı tanıştırdı.")
        if satir["tanistirma_bitis_tarihi"]:
            cumleler.append(f"Tanıştırmanın takip süresi {gun_metni(satir['tanistirma_bitis_tarihi'])} günü biter.")
    cumleler.append(f"Müşteri bugüne kadar {tutar_metni(satir['toplam_odeme'])} ödedi.")
    hakedis = tutar_metni(satir["toplam_hakedis"])
    cumleler.append(f"Bu müşteriden toplam {hakedis} hakediş doğdu." if b.personel else f"Bu müşteriden toplam {hakedis} hakediş kazandınız.")
    durum = MUSTERI_DURUM_CUMLESI.get(m.get("durum"))
    if durum:
        cumleler.append(durum)
    return m, cumleler


def _musteri(g: Gorunum, b, kod: str):
    iz = musteri_izi(g, b, kod)
    if not iz:
        return None
    m, cumleler = iz
    kaynaklar = [_kaynak("musteri", m["kod"], f"{m['ad']} kaydı", f"/musteriler/{m['kod']}")]
    ozet = next((c for c in cumleler if "ödedi" in c), None)
    return _cumle_cevabi(g, "musteri", kod, [_adim("musteri", c) for c in cumleler], kaynaklar, ozet)


def _senaryo(g: Gorunum, b, no: str):
    s = senaryo_kaydi(g.depo, g.proje, no)
    if not s:
        return None
    surum = s.get("kural_surumu")
    adimlar = [
        _adim("senaryo", s["aciklama"]),
        _adim("eski-kural", s["eski_kural"]),
        _adim("yeni-kural", s["yeni_kural"], surum=surum),
    ]
    if s.get("ozet_cumlesi"):
        adimlar.append(_adim("sonuc", s["ozet_cumlesi"]))
    adimlar.append(_adim("benzetim", "Bu bir benzetimdir. Kimseye ödeme yapılmadı."))
    kaynaklar = [] if surum is None else [kural_kaynagi(g, b, s["tur"], surum)]
    return _cumle_cevabi(g, "senaryo", no, adimlar, kaynaklar, s.get("ozet_cumlesi"))


# ---------------------------------------------------------------------------
# Uç
# ---------------------------------------------------------------------------


def _aciklama_kur(g: Gorunum, b, nesne: str, kimlik: str, ortak):
    if nesne == "hakedis-satiri":
        return _hakedis_satiri(g, b, kimlik)
    if nesne == "hakedis-ayi":
        return _hakedis_ayi(g, b, kimlik, ortak)
    if nesne == "seviye":
        return _seviye(g, b, f"{ortak}-{kimlik}" if ortak and sayi.ay_gecerli(kimlik) else kimlik)
    if nesne in ("odeme", "odeme-talebi"):
        return _odeme(g, b, nesne, kimlik)
    if nesne == "karlilik-satiri":
        return _karlilik(g, b, kimlik)
    if nesne == "ay-kapanisi":
        return _ay_kapanisi(g, b, kimlik)
    if nesne == "karar":
        return _karar(g, b, kimlik)
    if nesne == "vergi-profili":
        return _vergi_profili(g, b, kimlik)
    if nesne == "belge-eslesmesi":
        return _belge_eslesmesi(g, b, kimlik)
    if nesne == "huni-adimi":
        return _huni_adimi(g, b, kimlik)
    if nesne == "ag-payi":
        return _ag_payi(g, b, kimlik)
    if nesne == "ortak":
        return _ortak(g, b, kimlik)
    if nesne == "musteri":
        return _musteri(g, b, kimlik)
    return _senaryo(g, b, kimlik)


def aciklama_getir(depo, b, nesne, kimlik, ortak=None):
    """`GET /aciklama/{nesne}/{kimlik}`. Görülemeyen kayıt ve açıklaması olmayan tür için 404 döner.

    `ortak` yönetim ekibinin ortak süzgecidir. Hakediş ayında ve seviyede kullanılır.
    """
    nesne = nesne if isinstance(nesne, str) else ""
    kimlik = kimlik if isinstance(kimlik, str) else ""
    if nesne not in ACIKLAMA_NESNELERI:
        raise kayit_yok()
    if nesne in PERSONEL_NESNELERI and not b.personel:
        raise yetki_yok()
    # Ortak kodu olmayan ortak hesabı 403 alır. Böyle bir hesap projenin verisini göremez.
    etkin_ortak_kodu(b)
    sonuc = _aciklama_kur(Gorunum(depo, b.proje), b, nesne, kimlik, ortak or None)
    if not sonuc:
        raise kayit_yok()
    return 200, sonuc
