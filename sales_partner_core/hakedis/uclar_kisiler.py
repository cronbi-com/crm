"""Müşteri, ortak, ağ, profil ve bağlantı uçları.

Kaynak: örnek API'deki `musteriler.ts`, `ortaklar.ts`, `ag.ts`, `profil.ts` ve `baglantilar.ts`.
"""

from __future__ import annotations

from . import motor, ozetler, sayi, vergi
from .eylem import izinli, izinsiz
from .gorunum import Gorunum
from .hata import Hata, kayit_yok, yetki_yok
from .sayi import ay_metni, gun_metni, kurus, kurussuz_tutar_metni, yuvarla
from .uclar_odeme import gorunen_talepler
from .yetki import etkin_ortak_kodu, gorebilir, personel_sart

VARSAYILAN_K1_ESIGI = 30000
MUSTERI_DURUMLARI = ("aktif", "ayrildi", "iade")
TR_HARFLER = "aâbcçdefgğhıiîjklmnoöprsştuüûvyz"


def tr_sira(metin: str):
    """Türkçe alfabe sırası. Örnek API `localeCompare(…, 'tr')` kullanır."""
    return [(TR_HARFLER.index(h), 0) if h in TR_HARFLER else (len(TR_HARFLER), ord(h)) for h in sayi_kucuk(metin)]


def sayi_kucuk(metin: str) -> str:
    return metin.replace("I", "ı").replace("İ", "i").lower()


# ---------------------------------------------------------------------------
# Müşteriler
# ---------------------------------------------------------------------------


def musteri_gorebilir(b, m: dict) -> bool:
    """Ortak kendi kapattığı ya da tanıştırdığı müşteriyi görür. Yönetim ekibi projenin müşterilerini görür."""
    if b.personel:
        return m["proje"] == b.proje
    return b.ortak_kodu in (m.get("kapatan_kodu"), m.get("tanistiran_kodu"))


def _hakedis_toplamlari(g: Gorunum, b) -> dict:
    toplam: dict = {}
    for s in g.satirlar:
        if b.personel or s["ortak_kodu"] == b.ortak_kodu:
            toplam[s["musteri_kodu"]] = toplam.get(s["musteri_kodu"], 0) + s["hakedis"]
    return toplam


def _odeme_toplamlari(g: Gorunum) -> dict:
    toplam: dict = {}
    for o in g.net_odemeler:
        if not o.get("iade"):
            toplam[o["musteri_kodu"]] = toplam.get(o["musteri_kodu"], 0) + o["tutar"]
    return toplam


def _tanistirma_bitisi(g: Gorunum, m: dict):
    """Tanıştırmanın takip süresinin son günü. Süre tanıştıranın türünden gelir."""
    if not m.get("tanistiran_kodu") or not m.get("tanistirma_tarihi"):
        return None
    return sayi.sure_ekle(m["tanistirma_tarihi"], g.takip_suresi(m["tanistiran_kodu"]))


def musteri_satiri(g: Gorunum, m: dict, hakedis: dict, odeme: dict) -> dict:
    return {
        **m,
        "toplam_hakedis": yuvarla(hakedis.get(m["kod"], 0)),
        "toplam_odeme": yuvarla(odeme.get(m["kod"], 0)),
        "tanistirma_bitis_tarihi": _tanistirma_bitisi(g, m),
    }


def _musteri_ortagi(g: Gorunum, b, kod: str) -> dict:
    """Yönetim ekibi ortağın adını görür. Ortak yalnız kendi adını görür."""
    ortak = g.ortaklar.get(kod) or {}
    siz = not b.personel and b.ortak_kodu == kod
    gorur = b.personel or siz
    return {"kod": kod, "ad": ortak.get("ad") if gorur else None, "tur_adi": ortak.get("tur_adi") if gorur else None, "siz": siz}


def _musteri_bul(g: Gorunum, b, kod: str) -> dict:
    if not b.personel:
        etkin_ortak_kodu(b)
    m = g.musteriler.get(kod)
    if not m or not musteri_gorebilir(b, m):
        raise kayit_yok()
    return m


def musterileri_getir(depo, b, durum=None):
    """`GET /musteriler`."""
    if durum is not None and durum not in MUSTERI_DURUMLARI:
        raise Hata(400, "durum-gecersiz", "Durum aktif, ayrildi ya da iade olmalı.")
    if not b.personel:
        etkin_ortak_kodu(b)
    g = Gorunum(depo, b.proje)
    hakedis, odeme = _hakedis_toplamlari(g, b), _odeme_toplamlari(g)
    liste = [
        musteri_satiri(g, m, hakedis, odeme)
        for m in g.musteri_listesi
        if musteri_gorebilir(b, m) and (durum is None or m["durum"] == durum)
    ]
    return 200, {"musteriler": liste}


def musteri_getir(depo, b, kod):
    """`GET /musteriler/{kod}`. Görülemeyen müşteri için 404 döner."""
    g = Gorunum(depo, b.proje)
    m = _musteri_bul(g, b, kod)
    return 200, {
        "musteri": musteri_satiri(g, m, _hakedis_toplamlari(g, b), _odeme_toplamlari(g)),
        "kapatan": _musteri_ortagi(g, b, m["kapatan_kodu"]),
        "tanistiran": _musteri_ortagi(g, b, m["tanistiran_kodu"]) if m.get("tanistiran_kodu") else None,
    }


def musteri_odemelerini_getir(depo, b, kod):
    """`GET /musteriler/{kod}/odemeler`."""
    g = Gorunum(depo, b.proje)
    m = _musteri_bul(g, b, kod)
    odemeler = [{**o, "ay": o["tarih"][:7]} for o in g.odemeler if o["musteri_kodu"] == m["kod"]]
    return 200, {"odemeler": sorted(odemeler, key=lambda o: o["tarih"])}


# ---------------------------------------------------------------------------
# Ortaklar
# ---------------------------------------------------------------------------


def ortak_musteri_satirlari(g: Gorunum, kod: str) -> list:
    """Ortağın müşterileri. Kapatış ve tanıştırma ikisi de varsa katkı kapatıştır."""
    hakedis: dict = {}
    for s in g.satirlar:
        if s["ortak_kodu"] == kod:
            hakedis[s["musteri_kodu"]] = hakedis.get(s["musteri_kodu"], 0) + s["hakedis"]
    satirlar = [
        {
            "kod": m["kod"],
            "ad": m["ad"],
            "katki": "kapatir" if m.get("kapatan_kodu") == kod else "tanistir",
            "satis_tarihi": m["satis_tarihi"],
            "durum": m["durum"],
            "toplam_hakedis": kurus(hakedis.get(m["kod"], 0)),
        }
        for m in g.musteri_listesi
        if kod in (m.get("tanistiran_kodu"), m.get("kapatan_kodu"))
    ]
    return sorted(satirlar, key=lambda m: (-m["toplam_hakedis"], tr_sira(m["ad"]), m["kod"]))


def _k1_esigi(g: Gorunum, ortak: dict):
    esik = (motor.blok_ayarlari(g.hesap.kural_seti(ortak["kod"]), "hak-kazanma") or {}).get("esik")
    return esik if isinstance(esik, (int, float)) and not isinstance(esik, bool) else VARSAYILAN_K1_ESIGI


def _en_iyi_ay(g: Gorunum, kod: str):
    """Hakedişi en yüksek ay. Eşitlikte eski ay seçilir."""
    en = None
    for a in g.ortak_ay_haritasi.get(kod, []):
        if a["toplam_hakedis"] <= 0:
            continue
        if en is None or a["toplam_hakedis"] > en["toplam_hakedis"]:
            en = a
    return en


def performans_cumleleri(g: Gorunum, ortak: dict, toplam: float, bu_ay: float, musteriler: list) -> list:
    """Sunucunun yazdığı yalın performans cümleleri. Sıra ve metin sabittir."""
    kadrolu = g.odeme_bicimi(ortak["kod"]) == "bordro"
    kazanc = "prim" if kadrolu else "hakediş"
    para = kurussuz_tutar_metni
    cumleler = [f"{ortak['ad']} {gun_metni(ortak['baslangic_tarihi'])} günü başladı."]
    cumleler.append(
        f"Şimdiye kadar toplam {para(toplam)} {kazanc} kazandı." if toplam > 0 else f"Şimdiye kadar {kazanc} kazanmadı."
    )
    cumleler.append(f"Bu ay {para(bu_ay)} {kazanc} kazandı." if bu_ay > 0 else f"Bu ay henüz {kazanc} kazanmadı.")
    en_iyi = _en_iyi_ay(g, ortak["kod"])
    if en_iyi:
        cumleler.append(f"En iyi ayı {ay_metni(en_iyi['ay'])} oldu.")
        cumleler.append(f"O ay {para(en_iyi['toplam_hakedis'])} kazandı.")
    if not musteriler:
        cumleler.append("Henüz müşterisi yok.")
    else:
        aktif = sum(1 for m in musteriler if m["durum"] == "aktif")
        cumleler.append(f"{len(musteriler)} müşteriyle çalıştı.")
        cumleler.append(
            f"Bu müşterilerden {aktif} tanesi hâlâ aktif." if aktif > 0 else "Bu müşterilerin hiçbiri şu anda aktif değil."
        )
    if ortak.get("k1_ilk_12_ay") is not None:
        esik = para(_k1_esigi(g, ortak))
        if ortak["k1_ilk_12_ay"]:
            cumleler.append(f"İlk 12 ayında en az bir ay {esik} tahsilat eşiğini geçti.")
        else:
            cumleler.append(f"İlk 12 ayında {esik} tahsilat eşiğini geçmedi.")
            cumleler.append("Bu yüzden 2. yıldan sonra pay almaz.")
    if kadrolu:
        ay = sum(1 for k in g.prim_satirlari if k["ortak_kodu"] == ortak["kod"] and k["kota_tamam"])
        cumleler.append(f"Kotasını {ay} ayda aştı." if ay > 0 else "Kotasını hiç aşmadı.")
    if g.odeme_bicimi(ortak["kod"]) == "ucretsiz_kullanim":
        ay = sum(
            x["tavsiye_eden_ucretsiz_ay"] for x in g.oduller if x["ortak_kodu"] == ortak["kod"] and x["durum"] == "kazandi"
        )
        cumleler.append(
            f"Tavsiyeleriyle {ay} ay ücretsiz kullanım kazandı." if ay > 0 else "Henüz ücretsiz kullanım kazanmadı."
        )
    if ortak.get("durum") == "pasif":
        cumleler.append("Ortak şu anda pasif.")
    return cumleler


def _bu_ay_hakedis(g: Gorunum, kod: str):
    return (g.ortak_ayi(kod, g.bu_ay) or {}).get("toplam_hakedis", 0)


def ortaklari_getir(depo, b, tur=None, durum=None):
    """`GET /ortaklar`. Yalnız yönetim ekibi görür."""
    personel_sart(b)
    g = Gorunum(depo, b.proje)
    liste = [
        {**o, "toplam_hakedis": g.toplam_hakedis(o["kod"]), "bu_ay_hakedis": _bu_ay_hakedis(g, o["kod"])}
        for o in g.ortak_listesi
        if (tur is None or o["tur"] == tur) and (durum is None or o["durum"] == durum)
    ]
    return 200, {"ortaklar": liste}


def ortak_getir(depo, b, kod):
    """`GET /ortaklar/{kod}`. Başka projenin ortağı için 404 döner."""
    personel_sart(b)
    g = Gorunum(depo, b.proje)
    ortak = g.ortaklar.get(kod)
    if not ortak:
        raise kayit_yok()
    toplam = g.toplam_hakedis(kod)
    # Kadrolu uzmanın aylık kaydında toplam hakediş o ayın primidir.
    bu_ay = _bu_ay_hakedis(g, kod)
    musteriler = ortak_musteri_satirlari(g, kod)
    aylar = [{"ay": a["ay"], "hakedis": a["toplam_hakedis"]} for a in g.ortak_ay_haritasi.get(kod, [])]
    return 200, {
        "ortak": ortak,
        "toplam_hakedis": toplam,
        "bu_ay_hakedis": bu_ay,
        "performans": performans_cumleleri(g, ortak, toplam, bu_ay, musteriler),
        "musteriler": musteriler,
        "aylar": sorted(aylar, key=lambda a: a["ay"], reverse=True),
    }


def ortak_odemelerini_getir(depo, b, kod):
    """`GET /ortaklar/{kod}/odemeler`."""
    personel_sart(b)
    g = Gorunum(depo, b.proje)
    if kod not in g.ortaklar:
        raise kayit_yok()
    profil = vergi.profil_bul(g.vergi_profilleri, g.ortaklar[kod].get("vergi_profili_kodu"))
    talepler = [{**t, "dokum": vergi.vergi_dokumu(t, profil)} for t in gorunen_talepler(g, b) if t["ortak_kodu"] == kod]
    return 200, {"odeme_talepleri": talepler, "devreden_bakiye": g.odeme_plani.devreden(kod)}


# ---------------------------------------------------------------------------
# Ağ
# ---------------------------------------------------------------------------

PERSONEL_POLITIKASI = {
    "alt_seviye_sayisi": 99,
    "ad_gorunur": True,
    "toplam_gorunur": True,
    "musteri_adi_gorunur": True,
    "aciklama": "Yönetim ekibi bütün ağı görür.",
}
YALNIZ_KENDI = {
    "alt_seviye_sayisi": 0,
    "ad_gorunur": False,
    "toplam_gorunur": False,
    "musteri_adi_gorunur": False,
    "aciklama": "Ortak yalnız kendi kayıtlarını görür.",
}
GIZLI_TUTAR = "Ağ kuralı bu kişinin tutarlarını size göstermez."


def politika_al(g: Gorunum, b) -> dict:
    """Rolün ağ politikası. Ortak ve ağ lideri kendi türünün politikasını alır."""
    if b.personel:
        return PERSONEL_POLITIKASI
    ortak = g.ortaklar.get(b.ortak_kodu) if b.ortak_kodu else None
    tur = g.tur(ortak["tur"]) if ortak else None
    return (tur or {}).get("gorunurluk_politikasi") or YALNIZ_KENDI


def _ag_musterileri(g: Gorunum, kod: str) -> list:
    return [
        m
        for m in g.musteri_listesi
        if m.get("kapatan_kodu") == kod or (m.get("tanistiran_kodu") == kod and m.get("tanistirma_gecerli"))
    ]


def _toplam_ham(g: Gorunum, kod: str):
    o = g.ortak_toplamlari.get(kod)
    return o["nakit_hakedis"] + (o["prim"] or 0) if o else 0


def _dugum(g: Gorunum, kod: str, seviye: int, politika: dict, kalan: int) -> dict:
    ortak = g.ortaklar.get(kod) or {}
    kendisi = seviye == 0
    toplam_gorunur = kendisi or politika["toplam_gorunur"]
    return {
        "ortak_kodu": kod,
        "ad": ortak.get("ad", kod) if (kendisi or politika["ad_gorunur"]) else "Gizli ortak",
        "tur": ortak.get("tur", ""),
        "tur_adi": ortak.get("tur_adi", ""),
        "seviye": seviye,
        "bu_ay_hakedis": _bu_ay_hakedis(g, kod) if toplam_gorunur else None,
        "toplam_hakedis": _toplam_ham(g, kod) if toplam_gorunur else None,
        "musteri_sayisi": len(_ag_musterileri(g, kod)) if (kendisi or politika["musteri_adi_gorunur"]) else None,
        # Tutarı gizli kişide ağ payı açıklanmaz ve raporlanmaz.
        "eylemler": [
            izinli("acikla") if toplam_gorunur else izinsiz("acikla", GIZLI_TUTAR),
            izinli("sor"),
            izinli("rapor") if toplam_gorunur else izinsiz("rapor", GIZLI_TUTAR),
        ],
        "alt_ortaklar": [_dugum(g, o["kod"], seviye + 1, politika, kalan - 1) for o in g.alt_ortaklar(kod)] if kalan > 0 else [],
    }


def gorunenler(g: Gorunum, kok: str, derinlik: int) -> dict:
    """Bakan kişinin görebildiği alt ortakların kodları ve seviyeleri."""
    sonuc = {kok: 0}
    sira = [(kok, 0)]
    while sira:
        kod, seviye = sira.pop(0)
        if seviye >= derinlik:
            continue
        for alt in g.alt_ortaklar(kod):
            if alt["kod"] not in sonuc:
                sonuc[alt["kod"]] = seviye + 1
                sira.append((alt["kod"], seviye + 1))
    return sonuc


def agi_getir(depo, b):
    """`GET /ag`. Ortak yalnız kendi alt ağını, politikanın izin verdiği kadar görür."""
    g = Gorunum(depo, b.proje)
    politika = politika_al(g, b)
    if b.personel:
        dugumler = [
            _dugum(g, o["kod"], 0, politika, politika["alt_seviye_sayisi"])
            for o in g.ortak_listesi
            if o.get("ust_ortak_kodu") is None
        ]
    else:
        dugumler = [_dugum(g, etkin_ortak_kodu(b), 0, politika, politika["alt_seviye_sayisi"])]
    return 200, {"dugumler": dugumler, "politika": politika}


def ag_ortagini_getir(depo, b, ortak_kodu):
    """`GET /ag/{ortak_kodu}`. Ağında olmayan ortak için 403 döner."""
    g = Gorunum(depo, b.proje)
    ortak = g.ortaklar.get(ortak_kodu)
    if not ortak:
        raise kayit_yok()
    politika = politika_al(g, b)
    seviye = 0
    if not b.personel:
        if not b.ortak_kodu:
            raise yetki_yok()
        seviye = gorunenler(g, b.ortak_kodu, politika["alt_seviye_sayisi"]).get(ortak_kodu)
        if seviye is None:
            raise yetki_yok()
    kendisi = seviye == 0
    toplam_gorunur = kendisi or politika["toplam_gorunur"]
    # Üst zincir: ortağın üstünden yukarı çıkılır. Bakan ortağa ya da en üste gelince durulur.
    zincir = []
    if b.personel or not kendisi:
        ust = ortak.get("ust_ortak_kodu")
        gorulen = set()
        while ust and ust not in gorulen:
            gorulen.add(ust)
            ust_kendisi = not b.personel and ust == b.ortak_kodu
            ad = (g.ortaklar.get(ust) or {}).get("ad", ust) if (ust_kendisi or politika["ad_gorunur"]) else "Gizli ortak"
            zincir.insert(0, {"ortak_kodu": ust, "ad": ad, "kendisi": ust_kendisi})
            if ust_kendisi:
                break
            ust = (g.ortaklar.get(ust) or {}).get("ust_ortak_kodu")
    aylar = [{"ay": a["ay"], "hakedis": a["toplam_hakedis"]} for a in g.ortak_ay_haritasi.get(ortak_kodu, [])]
    musteri_gorunur = kendisi or politika["musteri_adi_gorunur"]
    return 200, {
        "dugum": _dugum(g, ortak_kodu, seviye, politika, 0),
        "aylar": sorted(aylar, key=lambda a: a["ay"], reverse=True) if toplam_gorunur else [],
        "musteriler": [m["ad"] for m in _ag_musterileri(g, ortak_kodu)] if musteri_gorunur else None,
        "ust_zincir": zincir,
    }


# ---------------------------------------------------------------------------
# Profil
# ---------------------------------------------------------------------------


def _ortak_profili(g: Gorunum, kod: str):
    ortak = g.ortaklar.get(kod)
    tur = g.tur(ortak["tur"]) if ortak else None
    profil = vergi.profil_bul(g.vergi_profilleri, ortak.get("vergi_profili_kodu")) if ortak else None
    if not ortak or not tur or not profil:
        return None
    return {
        "ortak_kodu": kod,
        "tur": ortak["tur"],
        "tur_adi": ortak["tur_adi"],
        "alanlar": dict(ortak.get("alanlar") or {}),
        "alan_semasi": tur["alan_semasi"],
        "vergi_profili": vergi.temel_profil(profil),
    }


def _profil(g: Gorunum, b, eposta=None) -> dict:
    return {
        "kullanici": {"ad": b.ad, "eposta": eposta or b.kullanici},
        "roller": [b.rol],
        "ortak": _ortak_profili(g, b.ortak_kodu) if b.ortak_kodu else None,
    }


def profili_getir(depo, b, eposta=None):
    """`GET /profil`."""
    return 200, _profil(Gorunum(depo, b.proje), b, eposta)


def profili_guncelle(depo, b, govde=None, eposta=None):
    """`PUT /profil`. Ortak kendi tür alanlarını değiştirir. Zorunlu alan boş bırakılamaz."""
    if not b.ortak_kodu:
        raise yetki_yok()
    g = Gorunum(depo, b.proje)
    mevcut = _ortak_profili(g, b.ortak_kodu)
    if not mevcut:
        raise kayit_yok()
    alanlar = govde.get("alanlar") if isinstance(govde, dict) else None
    if not isinstance(alanlar, dict):
        raise Hata(400, "alanlar-eksik", "Değiştirilecek alanları gönderin.")
    yeni = {**mevcut["alanlar"], **alanlar}
    sema = mevcut["alan_semasi"] or {}
    for ad in sema.get("required") or []:
        if yeni.get(ad) is None or yeni.get(ad) == "":
            baslik = ((sema.get("properties") or {}).get(ad) or {}).get("title") or ad
            raise Hata(400, "alan-zorunlu", f"{baslik} alanını doldurun.")
    depo.ortak_alanlari_yaz(b.ortak_kodu, yeni)
    depo.denetim_yaz(b, "profil-guncelle", "SP HK Ortak", b.ortak_kodu, "Ortak profil alanlarını değiştirdi.", sorted(alanlar))
    return 200, _profil(Gorunum(depo, b.proje), b, eposta)


# ---------------------------------------------------------------------------
# Bağlantılar
# ---------------------------------------------------------------------------

BAGLANTI_EYLEMLERI = [
    izinsiz("acikla", "Bağlantının hesap izi yok. Sayıları huni bölümü açıklar."),
    izinli("sor"),
    izinli("rapor"),
]
OLCULMUYOR = "Bu adım ölçülmüyor. Bu yüzden {} yok."


def _gorunen_baglantilar(g: Gorunum, b) -> list:
    if not b.personel:
        etkin_ortak_kodu(b)
    return [x for x in g.depo.baglantilar(g.proje) if gorebilir(g, b, x["ortak_kodu"])]


def baglantilari_getir(depo, b):
    """`GET /baglantilar`. Tanıştırma ve satış sayısını sunucu müşteri kayıtlarından sayar."""
    g = Gorunum(depo, b.proje)
    liste = [
        {
            **x,
            **ozetler.baglanti_sayilari(g.hesap, x["ortak_kodu"]),
            "takip_suresi": g.takip_suresi(x["ortak_kodu"]),
            "eylemler": BAGLANTI_EYLEMLERI,
        }
        for x in _gorunen_baglantilar(g, b)
    ]
    return 200, {"baglantilar": liste}


def huni_adimlari(g: Gorunum, baglantilar: list) -> list:
    """Huni: tıklama, kayıt, müşteri ve tahsilat. Tıklama ölçülmüyorsa adım boş döner."""
    kodlar = {x["ortak_kodu"] for x in baglantilar}
    tiklamalar = [x.get("tiklama_sayisi") for x in baglantilar]
    tiklama = sum(t or 0 for t in tiklamalar) if any(t is not None for t in tiklamalar) else None
    sayilar = [ozetler.baglanti_sayilari(g.hesap, x["ortak_kodu"]) for x in baglantilar]
    odeyenler = {o["musteri_kodu"] for o in g.odemeler if not o.get("iade")}
    tahsilat = sum(
        1
        for m in g.musteri_listesi
        if m.get("tanistiran_kodu") in kodlar and m.get("tanistirma_gecerli") and m["kod"] in odeyenler
    )
    adimlar = [
        ("tiklama", tiklama),
        ("kayit", sum(s["tanistirma_sayisi"] for s in sayilar)),
        ("musteri", sum(s["satis_sayisi"] for s in sayilar)),
        ("tahsilat", tahsilat),
    ]
    sonuc = []
    for i, (adim, adet) in enumerate(adimlar):
        onceki = adimlar[i - 1][1] if i > 0 else None
        olculdu = onceki is not None and adet is not None
        sonuc.append(
            {
                "adim": adim,
                "sayi": adet,
                "kayip": max(onceki - adet, 0) if olculdu else None,
                "gecis_orani": int(adet / onceki * 1000 + 0.5) / 1000 if olculdu and onceki > 0 else None,
                "eylemler": [
                    izinsiz("acikla", OLCULMUYOR.format("açıklama")) if adet is None else izinli("acikla"),
                    izinli("sor"),
                    izinsiz("rapor", OLCULMUYOR.format("rapor")) if adet is None else izinli("rapor"),
                ],
            }
        )
    return sonuc


def huniyi_getir(depo, b):
    """`GET /baglantilar/huni`."""
    g = Gorunum(depo, b.proje)
    liste = _gorunen_baglantilar(g, b)
    return 200, {"baglanti_sayisi": len(liste), "adimlar": huni_adimlari(g, liste)}
