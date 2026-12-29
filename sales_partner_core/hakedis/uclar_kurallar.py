"""Ortak türü, kural sürümü, şema ve senaryo uçları.

Her uç depo ve bağlam alır. Uç `(durum, gövde)` çifti döner. Hata için `Hata` fırlatır.
Yönetim ekibi okur. Yalnız Sahip yazar. Şemaları oturumu olan herkes okur.

Uçlar depodan okur ve depoya yazar. Okunan kaydı değiştirmez, kopyasını yazar.
Başarılı her yazma denetim kaydına bir satır ekler.

Kaynak: ön yüz deposundaki örnek API dosyaları `kurallar.ts`, `turler.ts`, `sema.ts` ve `senaryolar.ts`.
"""

from __future__ import annotations

import copy

from . import kural_gecmisi, motor, taksit
from . import kural_metni as km
from . import senaryo as sn
from .gorunum import Gorunum
from .hata import Hata, kayit_yok
from .yetki import personel_sart, sahip_sart

# Denetim kaydındaki belge türleri.
TUR_BELGESI = "SP HK Ortak Turu"
KURAL_BELGESI = "SP HK Kural Seti"
SENARYO_BELGESI = "SP HK Senaryo"

# ---------------------------------------------------------------------------
# Ortak yardımcılar
# ---------------------------------------------------------------------------


def _kural_setleri(depo, b) -> list:
    """Projenin kural setleri, bugünkü durumlarıyla. Günü gelen onaylı sürüm yürürlükte görünür."""
    return motor.guncel_durumlar(depo.kural_setleri(b.proje), depo.bugun())


def _tur_bul(turler, kod):
    for t in turler:
        if t["kod"] == kod:
            return t
    return None


def _kural_al(depo, b, tur, surum) -> dict:
    """Projenin kural sürümünü bulur. Sürüm yoksa ya da tür projenin göremediği bir türse 404 verir."""
    kural = km.kural_bul(_kural_setleri(depo, b), tur, km.surum_oku(surum))
    if not kural or not _tur_bul(depo.turler(b.proje), kural["tur"]):
        raise kayit_yok()
    return kural


def _kural_belgesi(b, kural: dict) -> str:
    return f"{b.proje}/{kural['tur']}/{kural['surum']}"


def _kural_gorunumu(depo, b, kural: dict) -> dict:
    """Sözleşmedeki kural sürümü. Rol, düzenleme iznini ve yayın engelini belirler."""
    turler = depo.turler(b.proje)
    adlar = km.tur_adlari(turler)
    katalog = depo.kural_bloklari()
    tur = _tur_bul(turler, kural["tur"])
    bloklar = copy.deepcopy(kural["bloklar"])
    for blok in bloklar:
        sema = km.blok_semasi(katalog, blok["tur"], adlar)
        if sema is not None:
            blok["ayar_semasi"] = copy.deepcopy(sema)
        blok["ayarlar"] = copy.deepcopy(km.ayar_bicimi(blok))
    return {
        "tur": kural["tur"],
        "surum": kural["surum"],
        "durum": kural["durum"],
        "yururluk_tarihi": kural["yururluk_tarihi"],
        "aciklama": kural["aciklama"],
        "degisiklikler": list(kural["degisiklikler"]),
        "bloklar": bloklar,
        "son_senaryo_no": kural.get("son_senaryo_no"),
        "kademeler": km.kademe_tablolari(bloklar, tur.get("katkilar") if tur else None),
        "duzenleyebilir": b.rol == "sahip" and kural["durum"] == "taslak",
        "yayin_engeli": km.yayin_engeli(kural, b.rol, depo.bugun(), depo.senaryolar(b.proje)),
        "odeme_takvimi": copy.deepcopy(taksit.kuralin_takvimi(kural)),
        # Yeni iz önce gelir. Bu alan eklenmeden önce kaydedilen sürümün izi boştur.
        "gecmis": list(reversed(copy.deepcopy(kural.get("gecmis") or []))),
    }


def _tohumlari_sakla(depo, proje=None) -> None:
    """Eksik alanlı senaryoları hesaplar ve saklar. Uçlar bunu ilk yazmadan önce çağırır.

    Örnek dosyadaki senaryoda hesap alanları yoktur. Okuma uçları bu alanları okurken hesaplar.
    Kural ya da tür değişirse aynı hesap başka sonuç verir. Bu yüzden sonuç değişiklikten önce saklanır.
    `proje` verilirse yalnız o projenin senaryoları saklanır.
    """
    gorunumler: dict = {}
    for s in list(depo.senaryolar(proje)):
        if not sn.eksik_mi(s):
            continue
        g = gorunumler.get(s["proje"])
        if g is None:
            g = gorunumler[s["proje"]] = Gorunum(depo, s["proje"])
        depo.senaryo_yaz(sn.zenginlestir(g, s))


# ---------------------------------------------------------------------------
# Ortak türleri
# ---------------------------------------------------------------------------


def _tur_tamamla(tur: dict, kural_setleri, ortaklar) -> dict:
    surumler = km.turun_kurallari(kural_setleri, tur["kod"])
    # Yürürlükte sürüm yoksa en yeni sürüm gösterilir.
    gecerli = next((k for k in surumler if k["durum"] == "yururlukte"), surumler[0] if surumler else None)
    yeni = copy.deepcopy(tur)
    yeni["gecerli_kural_seti"] = gecerli or tur.get("gecerli_kural_seti")
    yeni["ortak_sayisi"] = len([o for o in ortaklar if o["tur"] == tur["kod"]])
    return yeni


def _tur_ayrintisi(depo, b, tur: dict) -> dict:
    kural_setleri = _kural_setleri(depo, b)
    return {
        "duzenleyebilir": b.rol == "sahip",
        "tur": _tur_tamamla(tur, kural_setleri, depo.ortaklar(b.proje)),
        "kural_setleri": km.turun_kurallari(kural_setleri, tur["kod"]),
    }


def turleri_getir(depo, b, govde=None):
    personel_sart(b)
    kural_setleri = _kural_setleri(depo, b)
    ortaklar = depo.ortaklar(b.proje)
    return 200, {
        "duzenleyebilir": b.rol == "sahip",
        "turler": [_tur_tamamla(t, kural_setleri, ortaklar) for t in depo.turler(b.proje)],
    }


def tur_ekle(depo, b, govde=None):
    sahip_sart(b)
    istek = km.tur_istegini_denetle(govde, depo.vergi_profilleri())
    kod = km.kisa_ad_uret(istek["ad"])
    if not kod:
        raise Hata(400, "istek-gecersiz", "Türün adında en az bir harf ya da rakam olmalı.")
    if _tur_bul(depo.turler(b.proje), kod):
        raise Hata(409, "tur-var", "Bu adla bir tür zaten var. Başka bir ad yazın.")
    _tohumlari_sakla(depo)
    ilk_surum = {
        "tur": kod,
        "surum": 1,
        "durum": "taslak",
        "yururluk_tarihi": None,
        "aciklama": "Yeni türün ilk taslağı.",
    }
    tur = {
        "kod": kod,
        "ad": istek["ad"],
        "aciklama": istek["aciklama"],
        "katkilar": istek["katkilar"],
        "odeme_bicimi": istek["odeme_bicimi"],
        "alan_semasi": istek["alan_semasi"],
        "gecerli_kural_seti": ilk_surum,
        "vergi_profili": istek["vergi_profili"],
        "gorunurluk_politikasi": {**istek["gorunurluk"], "aciklama": km.gorunurluk_aciklamasi(istek["gorunurluk"])},
    }
    # Tür onu ekleyen projeye aittir. Öteki proje türü görmez ve türün taslağını almaz.
    # Bu, ön yüzün örnek API'sinden bilerek ayrılan bir karardır. Örnek API türü bütün projelere ekler.
    depo.tur_ekle(tur, b.proje)
    ilk_kayit = {**ilk_surum, "proje": b.proje, "degisiklikler": ["İlk sürüm."], "bloklar": [], "son_senaryo_no": None}
    kural_gecmisi.ekle(ilk_kayit, b, depo.simdi(), "taslak_acildi", [])
    depo.kural_seti_yaz(ilk_kayit)
    depo.denetim_yaz(b, "tur.ekle", TUR_BELGESI, kod, f"{istek['ad']} türü eklendi.", {"kod": kod})
    return 201, _tur_ayrintisi(depo, b, tur)


def tur_getir(depo, b, tur, govde=None):
    personel_sart(b)
    kayit = _tur_bul(depo.turler(b.proje), tur)
    if not kayit:
        raise kayit_yok()
    return 200, _tur_ayrintisi(depo, b, kayit)


# ---------------------------------------------------------------------------
# Kural sürümleri
# ---------------------------------------------------------------------------


def kural_seti_getir(depo, b, tur, surum, govde=None):
    personel_sart(b)
    return 200, _kural_gorunumu(depo, b, _kural_al(depo, b, tur, surum))


def kural_taslagi_kaydet(depo, b, tur, surum, govde=None, taslak_denetle=None):
    """Taslağı kaydeder. Sunucu blok anlatımlarını ve değişiklik cümlelerini yeniden yazar.

    Kayıt bir asistan taslağından gelebilir. O zaman gövdede `taslak` bağı vardır.
    Bağı `taslak_denetle` denetler. Çağrısı şöyledir:
    `taslak_denetle(b, bag, tur="kural", kod=..., surum=..., iz=..., ayni_mi=...)`.
    Sorun varsa `Hata` fırlatır. Sorun yoksa `None` ya da kayıttan sonra çağrılacak bir işlev döner.
    `taslak_denetle` verilmezse bağ denetlenmez.
    """
    sahip_sart(b)
    kural = _kural_al(depo, b, tur, surum)
    if kural["durum"] != "taslak":
        raise Hata(409, "onayli-surum", "Onaylı sürüm değişmez. Yeni taslak açın.")
    turler = depo.turler(b.proje)
    adlar = km.tur_adlari(turler)
    katalog = depo.kural_bloklari()
    istek = km.taslak_istegini_denetle(govde, katalog, adlar)
    onayla = None
    if taslak_denetle is not None and "taslak" in govde:
        istek_izi = km.kural_izi(istek)
        onayla = taslak_denetle(
            b,
            govde["taslak"],
            tur="kural",
            kod=kural["tur"],
            surum=kural["surum"],
            iz=km.kural_izi(kural),
            ayni_mi=lambda u: (
                km.nesne_mi(u)
                and u.get("tur") == "kural"
                and isinstance(u.get("bloklar"), list)
                and km.kural_izi(u) == istek_izi
            ),
        )
    _tohumlari_sakla(depo, b.proje)
    yururlukte = km.yururlukteki_kural(_kural_setleri(depo, b), kural["tur"])
    tur_kaydi = _tur_bul(turler, kural["tur"])
    yeni = copy.deepcopy(kural)
    yeni["yururluk_tarihi"] = istek["yururluk_tarihi"]
    yeni["bloklar"] = km.bloklari_kur(istek["bloklar"], katalog, tur_kaydi.get("katkilar") if tur_kaydi else None, adlar)
    yeni["son_senaryo_no"] = None
    yeni["degisiklikler"] = km.degisiklikleri_yaz(
        yururlukte["bloklar"] if yururlukte else None, istek["bloklar"], km.blok_adlari(katalog)
    )
    degisenler = kural_gecmisi.farklar(kural, yeni)
    if degisenler:
        kural_gecmisi.ekle(yeni, b, depo.simdi(), "kaydedildi", degisenler)
    depo.kural_seti_yaz(yeni)
    depo.denetim_yaz(
        b,
        "kural.kaydet",
        KURAL_BELGESI,
        _kural_belgesi(b, yeni),
        f"{yeni['tur']} türünün sürüm {yeni['surum']} taslağı kaydedildi.",
        {"yururluk_tarihi": yeni["yururluk_tarihi"], "bloklar": [blok["tur"] for blok in yeni["bloklar"]], "degisiklikler": degisenler},
    )
    if callable(onayla):
        onayla()
    return 200, _kural_gorunumu(depo, b, yeni)


def kural_taslagi_ac(depo, b, tur, surum, govde=None):
    """Sürümün kopyasından yeni taslak açar. Türün açık taslağı varsa 409 verir."""
    sahip_sart(b)
    kaynak = _kural_al(depo, b, tur, surum)
    turun = [k for k in _kural_setleri(depo, b) if k["tur"] == kaynak["tur"]]
    if any(k["durum"] == "taslak" for k in turun):
        raise Hata(409, "taslak-var", "Bu türün açık bir taslağı var. Önce o taslağı bitirin.")
    _tohumlari_sakla(depo, b.proje)
    yeni = {
        "proje": b.proje,
        "tur": kaynak["tur"],
        "surum": max(k["surum"] for k in turun) + 1,
        "durum": "taslak",
        "yururluk_tarihi": None,
        "aciklama": f"Sürüm {kaynak['surum']} kopyasından açılan taslak.",
        "degisiklikler": ["Henüz değişiklik yok."],
        "bloklar": copy.deepcopy(kaynak["bloklar"]),
        "son_senaryo_no": None,
    }
    kural_gecmisi.ekle(yeni, b, depo.simdi(), "taslak_acildi", [])
    depo.kural_seti_yaz(yeni)
    depo.denetim_yaz(
        b,
        "kural.taslak-ac",
        KURAL_BELGESI,
        _kural_belgesi(b, yeni),
        f"{yeni['tur']} türünde sürüm {yeni['surum']} taslağı açıldı.",
        {"kaynak_surum": kaynak["surum"]},
    )
    return 201, _kural_gorunumu(depo, b, yeni)


def kural_surumunu_yayinla(depo, b, tur, surum, govde=None):
    """Taslağı yayınlar. Engel varsa 409 verir ve engeli tek cümleyle söyler."""
    sahip_sart(b)
    kural = _kural_al(depo, b, tur, surum)
    if not km.nesne_mi(govde) or govde.get("durum") != "onayli":
        raise Hata(400, "durum-gecersiz", 'Yayın için durumu "onayli" olarak gönderin.')
    engel = km.yayin_engeli(kural, b.rol, depo.bugun(), depo.senaryolar(b.proje))
    if engel is not None:
        raise Hata(409, "yayin-engeli", engel)
    _tohumlari_sakla(depo, b.proje)
    # Yürürlük tarihi her zaman bugünden sonradır. Sürüm o güne kadar onaylı kalır.
    # Yürürlük günü gelince durum okurken "yururlukte" hesaplanır: `motor.guncel_durumlar`.
    zaman = depo.simdi()
    yeni = {**copy.deepcopy(kural), "durum": "onayli", "yayin_zamani": zaman}
    degisenler = kural_gecmisi.farklar(kural, yeni)
    kural_gecmisi.ekle(yeni, b, zaman, "yayinlandi", degisenler)
    depo.kural_seti_yaz(yeni)
    depo.denetim_yaz(
        b,
        "kural.yayinla",
        KURAL_BELGESI,
        _kural_belgesi(b, yeni),
        f"{yeni['tur']} türünün sürüm {yeni['surum']} taslağı yayınlandı.",
        {"yururluk_tarihi": yeni["yururluk_tarihi"], "son_senaryo_no": yeni.get("son_senaryo_no"), "degisiklikler": degisenler},
    )
    return 200, _kural_gorunumu(depo, b, yeni)


def kural_matrisi_getir(depo, b, govde=None):
    personel_sart(b)
    katalog = km.blok_katalogu(depo.kural_bloklari(), km.tur_adlari(depo.turler(b.proje)))
    return 200, copy.deepcopy(km.kural_matrisi(katalog, depo.turler(b.proje), _kural_setleri(depo, b)))


def kural_bloklari_getir(depo, b, govde=None):
    personel_sart(b)
    katalog = km.blok_katalogu(depo.kural_bloklari(), km.tur_adlari(depo.turler(b.proje)))
    return 200, {"bloklar": copy.deepcopy(katalog)}


# ---------------------------------------------------------------------------
# Şemalar
# ---------------------------------------------------------------------------


def ortak_turu_semasi_getir(depo, b, tur, govde=None):
    """Şemalar gizli değildir. Oturumu olan her kullanıcı okur."""
    kayit = _tur_bul(depo.turler(b.proje), tur)
    if not kayit:
        raise kayit_yok()
    return 200, {"tur": kayit["kod"], "sema": copy.deepcopy(kayit["alan_semasi"])}


def kural_blogu_semasi_getir(depo, b, tur, govde=None):
    sema = km.blok_semasi(depo.kural_bloklari(), tur, km.tur_adlari(depo.turler(b.proje)))
    if sema is None:
        raise kayit_yok()
    return 200, {"tur": tur, "sema": copy.deepcopy(sema)}


# ---------------------------------------------------------------------------
# Senaryolar
# ---------------------------------------------------------------------------


def senaryo_kaydi(depo, proje, no):
    """Senaryonun eksiksiz kaydı. Başka projenin senaryosu için `None` döner."""
    for s in depo.senaryolar(proje):
        if s["no"] == no:
            return sn.zenginlestir(Gorunum(depo, proje), s) if sn.eksik_mi(s) else copy.deepcopy(s)
    return None


def senaryolari_getir(depo, b, govde=None):
    personel_sart(b)
    kural_setleri = _kural_setleri(depo, b)
    senaryolar = sorted(depo.senaryolar(b.proje), key=lambda s: -sn.numarasi(s["no"]))
    return 200, {
        "senaryolar": [
            {
                "no": s["no"],
                "baslik": s["baslik"],
                "durum": s["durum"],
                "tur": s["tur"],
                "ozet_cumlesi": s["ozet_cumlesi"],
                "kural_surumu": sn.calistigi_surum(kural_setleri, s),
            }
            for s in senaryolar
        ]
    }


def senaryo_getir(depo, b, no, govde=None):
    personel_sart(b)
    senaryo = senaryo_kaydi(depo, b.proje, no)
    if not senaryo:
        raise kayit_yok()
    return 200, senaryo


def senaryo_baslat(depo, b, govde=None):
    """Taslağı geçmiş veriyle dener. Sonuç hemen hazırdır."""
    sahip_sart(b)
    if not km.nesne_mi(govde) or not isinstance(govde.get("tur"), str) or not km.tam_sayi_mi(govde.get("surum"), 1):
        raise Hata(400, "istek-gecersiz", "Türü ve sürüm numarasını gönderin.")
    tur = _tur_bul(depo.turler(b.proje), govde["tur"])
    kural = km.kural_bul(_kural_setleri(depo, b), govde["tur"], govde["surum"])
    if not tur or not kural:
        raise kayit_yok()
    if kural["durum"] != "taslak":
        raise Hata(409, "taslak-degil", "Senaryo yalnız taslakla çalışır.")
    _tohumlari_sakla(depo, b.proje)
    senaryo = sn.yeni_senaryo(Gorunum(depo, b.proje), sn.sonraki_no(depo.senaryolar()), tur, kural)
    depo.senaryo_yaz(senaryo)
    depo.kural_seti_yaz({**copy.deepcopy(kural), "son_senaryo_no": senaryo["no"]})
    depo.denetim_yaz(
        b,
        "senaryo.baslat",
        SENARYO_BELGESI,
        senaryo["no"],
        f"{senaryo['baslik']} senaryosu çalıştı.",
        {"tur": tur["kod"], "surum": kural["surum"], "fark": senaryo["toplam"]["fark"]},
    )
    return 202, copy.deepcopy(senaryo)


# ---------------------------------------------------------------------------
# Yol tablosu
# ---------------------------------------------------------------------------

_TUR = r"(?P<tur>[^/]+)"
# Sürüm deseni geniştir. Yanlış sürüm için uç 400 `surum-gecersiz` verir.
_KURAL = rf"turler/{_TUR}/kurallar/(?P<surum>[^/]+)"

YOLLAR = [
    ("GET", r"turler", turleri_getir),
    ("POST", r"turler", tur_ekle),
    ("GET", rf"turler/{_TUR}", tur_getir),
    ("GET", _KURAL, kural_seti_getir),
    ("PUT", _KURAL, kural_taslagi_kaydet),
    ("POST", _KURAL, kural_taslagi_ac),
    ("PATCH", _KURAL, kural_surumunu_yayinla),
    ("GET", r"kural-bloklari", kural_bloklari_getir),
    ("GET", r"kural-matrisi", kural_matrisi_getir),
    ("GET", rf"sema/ortak-turu/{_TUR}", ortak_turu_semasi_getir),
    ("GET", rf"sema/kural-blogu/{_TUR}", kural_blogu_semasi_getir),
    ("GET", r"senaryolar", senaryolari_getir),
    ("POST", r"senaryolar", senaryo_baslat),
    ("GET", r"senaryolar/(?P<no>[^/]+)", senaryo_getir),
]
