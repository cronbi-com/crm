"""Hakediş, özet ve son olay uçları.

Her iş depoyu ve oturum bağlamını alır. `(durum, gövde)` döner. Hata için `Hata` fırlatır.
Tutarları ve cümleleri sunucu üretir. Ekran tutar hesaplamaz.

Kaynak: ön yüzün örnek API'sindeki `hakedis.ts`, `ozet.ts` ve `hareketler.ts`.
"""

from __future__ import annotations

from . import kapanis, sayi
from .gorunum import Gorunum
from .hata import Hata, ay_gecersiz, kayit_yok, yetki_yok
from .sayi import ay_metni, ayin_son_gunu, odeme_tarihi, tutar_metni, yuvarla
from .yetki import etkin_ortak_kodu, gorebilir, izin_var

VARSAYILAN_SINIR = 8
EN_COK = 20


# ---------------------------------------------------------------------------
# Ay durumu
# ---------------------------------------------------------------------------


def ay_taksitli_mi(g: Gorunum, ay: str, ortak_kodu=None) -> bool:
    return bool(g.odeme_plani.ay_odeme_gunleri(ay, ortak_kodu))


def ay_odeme_tarihi(g: Gorunum, ay: str, ortak_kodu=None) -> str:
    """Ayın sıradaki ödeme günü. Taksitli ayda gelecek ilk taksitin günüdür. Yoksa sonraki ayın son günüdür."""
    gunler = g.odeme_plani.ay_odeme_gunleri(ay, ortak_kodu)
    if not gunler:
        return odeme_tarihi(ay)
    return next((x for x in gunler if x >= g.bugun), gunler[-1])


def hakedis_ay_durumu(g: Gorunum, ay: str, ortak_kodu=None) -> str:
    """Ödeme günü geçtiyse ay ödendi sayılır. Yoksa ay kapanışının durumu kullanılır.

    Taksitli ayda bütün talepler onaylanıp son ödeme günü geçince ay ödendi sayılır.
    """
    if ay_taksitli_mi(g, ay, ortak_kodu):
        k = kapanis.kapanis_bul(g, ay) or {"durum": "acik"}
        if k["durum"] in ("acik", "on_kapanis"):
            return k["durum"]
        return "odendi" if k["durum"] == "odeme_talebi_acildi" and g.odeme_plani.ay_bitti_mi(ay, ortak_kodu) else "onayli"
    if odeme_tarihi(ay) < g.bugun:
        return "odendi"
    k = kapanis.kapanis_bul(g, ay)
    if not k:
        return "acik" if ay >= g.bu_ay else "odendi"
    return {"acik": "acik", "on_kapanis": "on_kapanis"}.get(k["durum"], "onayli")


def bordro_ay_durumu(g: Gorunum, ay: str) -> str:
    """Bordro ayın son günü ödenir."""
    return "odendi" if ayin_son_gunu(ay) < g.bugun else "acik"


# ---------------------------------------------------------------------------
# Satırlar
# ---------------------------------------------------------------------------


def _sira(s: dict):
    return (s["tarih"], s["id"])


def ortak_ay_kayitlari(g: Gorunum, ortak_kodu: str, ay: str) -> list:
    """Ortağın bir aydaki bütün kayıtları, tarih sırasıyla. Sıra numarası ortak ve ay içinde verilir."""
    return sorted((s for s in g.butun_satirlar if s["ortak_kodu"] == ortak_kodu and s["ay"] == ay), key=_sira)


def satir_numarasi(g: Gorunum, kayit: dict) -> int:
    for i, s in enumerate(ortak_ay_kayitlari(g, kayit["ortak_kodu"], kayit["ay"]), start=1):
        if s["id"] == kayit["id"]:
            return i
    return 1


def satir_kur(g: Gorunum, kayit: dict, no: int) -> dict:
    """Kaydı sözleşmedeki `HakedisSatiri` gövdesine çevirir."""
    ortak = g.ortaklar.get(kayit["ortak_kodu"]) or {}
    musteri = g.musteriler.get(kayit["musteri_kodu"]) or {}
    surum = kayit.get("kural_surumu")
    if surum is None:
        kural = g.hesap.kural_seti(kayit["ortak_kodu"], kayit["tarih"])
        surum = kural["surum"] if kural else None
    ilgili = g.satir_haritasi.get(kayit.get("ilgili_id")) if kayit.get("ilgili_id") else None
    satir = {a: d for a, d in kayit.items() if a not in ("ilgili_id", "satir_turu", "iz", "kural_surumu", "odeme_takvimi", "olay_tarihi")}
    satir.update(
        {
            "ortak_adi": ortak.get("ad", kayit["ortak_kodu"]),
            "proje": ortak.get("proje", g.proje),
            "musteri_adi": musteri.get("ad", kayit["musteri_kodu"]),
            "kural_surumu": surum,
            "iz": [
                {
                    "sira": i,
                    "blok": adim["blok"],
                    "kural_surumu": None if adim["blok"] == "olay" else surum,
                    "girdi": adim["girdi"],
                    "sonuc": adim["sonuc"],
                    "aciklama": adim["aciklama"],
                }
                for i, adim in enumerate(kayit.get("iz") or [], start=1)
            ],
            "no": no,
            "odeme_plani": g.odeme_plani.satir_plani(kayit),
            "satir_turu": kayit.get("satir_turu", "hakedis"),
            "ilgili_satir": {"id": ilgili["id"], "ay": ilgili["ay"], "no": satir_numarasi(g, ilgili)} if ilgili else None,
        }
    )
    return satir


def ortak_ay_satirlari(g: Gorunum, ortak_kodu: str, ay: str) -> list:
    return [satir_kur(g, s, i) for i, s in enumerate(ortak_ay_kayitlari(g, ortak_kodu, ay), start=1)]


def proje_ay_satirlari(g: Gorunum, ay: str) -> list:
    """Projenin bir aydaki satırları. Her satır kendi ortağının numarasını taşır."""
    kodlar = []
    for s in g.butun_satirlar:
        if s["ay"] == ay and s["ortak_kodu"] not in kodlar:
            kodlar.append(s["ortak_kodu"])
    satirlar = [s for kod in kodlar for s in ortak_ay_satirlari(g, kod, ay)]
    return sorted(satirlar, key=_sira)


def son_hareketler(g: Gorunum, ortak_kodu: str, adet: int) -> list:
    """Ortağın en yeni kayıtları. Bugün ekranı son üç hareketi buradan alır."""
    hepsi = sorted((s for s in g.butun_satirlar if s["ortak_kodu"] == ortak_kodu), key=_sira, reverse=True)
    return [
        {
            "id": s["id"],
            "ay": s["ay"],
            "no": satir_numarasi(g, s),
            "satir_turu": s.get("satir_turu", "hakedis"),
            "tarih": s["tarih"],
            "musteri_adi": (g.musteriler.get(s["musteri_kodu"]) or {}).get("ad"),
            "katki": s["katki"],
            "hakedis": s["hakedis"],
        }
        for s in hepsi[:adet]
    ]


# ---------------------------------------------------------------------------
# Ay özetleri
# ---------------------------------------------------------------------------

_BOS_AY = {"tahsilat": None, "kota_seviyesi": None, "oran": None, "maas": None, "ucretsiz_ay": None}


def personel_ayi(g: Gorunum, ay: str) -> dict:
    kayit = g.proje_ayi(ay) or {}
    satir_sayisi = sum(1 for s in g.butun_satirlar if s["ay"] == ay)
    return {
        "ay": ay,
        "toplam_hakedis": yuvarla(kayit.get("ortaklara_odenecek", 0) + g.proje_ek_toplami(ay)),
        "satir_sayisi": satir_sayisi,
        "odeme_tarihi": ay_odeme_tarihi(g, ay),
        "durum": hakedis_ay_durumu(g, ay),
        "odeme_bicimi": "nakit",
        **_BOS_AY,
    }


def ortak_ayi_ozeti(g: Gorunum, ortak_kodu: str, ay: str) -> dict:
    """Bir ortağın bir ayı. Ödeme biçimine göre alanlar dolar."""
    bicim = g.odeme_bicimi(ortak_kodu)
    if bicim == "bordro":
        k = next((x for x in g.prim_satirlari if x["ortak_kodu"] == ortak_kodu and x["ay"] == ay), None)
        return {
            "ay": ay,
            "toplam_hakedis": k["prim"] if k else 0,
            "satir_sayisi": 0,
            "odeme_tarihi": ayin_son_gunu(ay),
            "durum": bordro_ay_durumu(g, ay),
            "odeme_bicimi": bicim,
            **_BOS_AY,
            "maas": k["maas"] if k else None,
        }
    if bicim == "ucretsiz_kullanim":
        aydaki = [o for o in g.oduller if o["ortak_kodu"] == ortak_kodu and o["tarih"].startswith(ay)]
        return {
            "ay": ay,
            "toplam_hakedis": 0,
            "satir_sayisi": 0,
            "odeme_tarihi": odeme_tarihi(ay),
            "durum": hakedis_ay_durumu(g, ay),
            "odeme_bicimi": bicim,
            **_BOS_AY,
            "ucretsiz_ay": sum(o["tavsiye_eden_ucretsiz_ay"] for o in aydaki if o["durum"] == "kazandi"),
        }
    kayit = g.ortak_ayi(ortak_kodu, ay) or {}
    return {
        "ay": ay,
        "toplam_hakedis": yuvarla(kayit.get("toplam_hakedis", 0) + g.ek_toplam(ortak_kodu, ay)),
        "satir_sayisi": len(ortak_ay_kayitlari(g, ortak_kodu, ay)),
        "odeme_tarihi": ay_odeme_tarihi(g, ay, ortak_kodu),
        "durum": hakedis_ay_durumu(g, ay, ortak_kodu),
        "odeme_bicimi": bicim,
        **_BOS_AY,
        "tahsilat": kayit.get("tahsilat"),
        "kota_seviyesi": kayit.get("kota_seviyesi"),
        "oran": kayit.get("oran"),
    }


def ortak_ay_kodlari(g: Gorunum, ortak_kodu: str) -> list:
    bicim = g.odeme_bicimi(ortak_kodu)
    if bicim == "bordro":
        return [k["ay"] for k in g.prim_satirlari if k["ortak_kodu"] == ortak_kodu]
    if bicim == "ucretsiz_kullanim":
        aylar = []
        for o in g.oduller:
            if o["ortak_kodu"] == ortak_kodu and o["tarih"][:7] not in aylar:
                aylar.append(o["tarih"][:7])
        return aylar
    return [a["ay"] for a in g.ortak_ay_haritasi.get(ortak_kodu, [])]


# ---------------------------------------------------------------------------
# Uçlar: hakediş
# ---------------------------------------------------------------------------


def aylari_getir(depo, b):
    """`GET /hakedis/aylar`. Ortak kendi aylarını, yönetim ekibi projenin aylarını alır."""
    g = Gorunum(depo, b.proje)
    kod = etkin_ortak_kodu(b)
    if kod:
        aylar = [ortak_ayi_ozeti(g, kod, ay) for ay in ortak_ay_kodlari(g, kod)]
    else:
        aylar = [personel_ayi(g, p["ay"]) for p in g.proje_aylari]
    aylar.sort(key=lambda a: a["ay"], reverse=True)
    return 200, {"aylar": aylar}


def ay_getir(depo, b, ay=None, ortak=None):
    """`GET /hakedis`. Ay verilmezse bu ay döner. Ortağın `ortak` süzgeci yok sayılır."""
    g = Gorunum(depo, b.proje)
    ay = ay if ay is not None else g.bu_ay
    if not sayi.ay_gecerli(ay):
        raise ay_gecersiz()
    kod = etkin_ortak_kodu(b)
    if not kod and ortak and ortak in g.ortaklar:
        kod = ortak
    if kod:
        return 200, {
            "ay": ortak_ayi_ozeti(g, kod, ay),
            "ortak": {"kod": kod, "ad": (g.ortaklar.get(kod) or {}).get("ad", kod)},
            "satirlar": ortak_ay_satirlari(g, kod, ay),
        }
    return 200, {"ay": personel_ayi(g, ay), "ortak": None, "satirlar": proje_ay_satirlari(g, ay)}


def primleri_getir(depo, b, ay=None):
    """`GET /hakedis/prim`. Kadrolu uzmanların maaş, kota ve prim satırları."""
    g = Gorunum(depo, b.proje)
    kod = etkin_ortak_kodu(b)
    satirlar = [
        k for k in g.prim_satirlari if (k["ortak_kodu"] == kod if kod else True) and (ay is None or k["ay"] == ay)
    ]
    return 200, {"satirlar": satirlar}


def odulleri_getir(depo, b):
    """`GET /hakedis/oduller`. Ortak ödülün nakit karşılığını görmez. Bu alanı yalnız yönetim ekibi alır."""
    g = Gorunum(depo, b.proje)
    kod = etkin_ortak_kodu(b)
    if kod:
        return 200, {"oduller": [{**x, "deger": None} for x in g.oduller if x["ortak_kodu"] == kod]}
    return 200, {"oduller": list(g.oduller)}


def aciklama_getir(depo, b, id):
    """`GET /hakedis/{id}/aciklama`. Başkasının satırı için 404 döner."""
    g = Gorunum(depo, b.proje)
    kod = etkin_ortak_kodu(b)
    kayit = g.satir_haritasi.get(id)
    if not kayit or not (kayit["ortak_kodu"] == kod if kod else gorebilir(g, b, kayit["ortak_kodu"])):
        raise kayit_yok()
    satir = satir_kur(g, kayit, satir_numarasi(g, kayit))
    return 200, {
        "satir": satir,
        "ozet_cumlesi": satir["iz"][-1]["aciklama"] if satir["iz"] else "",
        "iz": satir["iz"],
    }


# ---------------------------------------------------------------------------
# Uçlar: özet
# ---------------------------------------------------------------------------

PROFIL_ISI = {"metin": "Profil bilgilerinizi kontrol edin.", "adres": "/profil"}


def _numarala(liste: list) -> list:
    return [{"no": i, **y} for i, y in enumerate(liste, start=1)]


def ortak_odemesi_turleri(g: Gorunum) -> list:
    """Bu ay ortaklara ödenecek tutarın türlere dağılımı. Toplam, ortaklara ödenecek tutara eşittir."""
    turler: dict = {}
    for o in g.ortak_listesi:
        for tutar in ((g.ortak_ayi(o["kod"], g.bu_ay) or {}).get("toplam_hakedis", 0), g.ek_toplam(o["kod"], g.bu_ay)):
            if tutar == 0:
                continue
            kayit = turler.setdefault(o["tur"], {"tur": o["tur"], "tur_adi": o["tur_adi"], "tutar": 0})
            kayit["tutar"] += tutar
    liste = [{**t, "tutar": yuvarla(t["tutar"])} for t in turler.values()]
    return sorted((t for t in liste if t["tutar"] != 0), key=lambda t: -t["tutar"])


def yonetim_isleri(g: Gorunum) -> list:
    """Yönetim ekibinin bu ayki işleri: bekleyen kararlar ve kapanmamış önceki ay."""
    isler = []
    karar_sayisi = kapanis.bekleyen_karar_sayisi(g)
    ilk = kapanis.ilk_bekleyen_karar_no(g)
    if karar_sayisi > 0:
        isler.append(
            {
                "metin": f"Bekleyen {karar_sayisi} kararı inceleyin.",
                "adres": "/yonetim/kararlar",
                "kayit": {"nesne": "karar", "kimlik": ilk} if ilk else None,
            }
        )
    onceki = (kapanis.kapanis_bul(g, g.onceki_ay) or {}).get("durum")
    if onceki in ("acik", "on_kapanis"):
        isler.append(
            {
                "metin": f"{ay_metni(g.onceki_ay)} ayının kapanışını bitirin.",
                "adres": f"/yonetim/ay-kapanisi/{g.onceki_ay}",
                "kayit": {"nesne": "ay-kapanisi", "kimlik": g.onceki_ay},
            }
        )
    return _numarala(isler)


def yonetim_ozeti(g: Gorunum) -> dict:
    ay = g.proje_ayi(g.bu_ay) or {}
    ek = g.proje_ek_toplami(g.bu_ay)
    return {
        "tur": "yonetim",
        "ay": g.bu_ay,
        "ortaklara_odenecek": yuvarla(ay.get("ortaklara_odenecek", 0) + ek),
        "sirkete_kalan": yuvarla(ay.get("sirkete_kalan", 0) - ek),
        "tahsilat": ay.get("tahsilat", 0),
        "bekleyen_karar_sayisi": kapanis.bekleyen_karar_sayisi(g),
        "ay_kapanisi_durumu": (kapanis.kapanis_bul(g, g.bu_ay) or {}).get("durum", "acik"),
        "ortak_odemesi_turleri": ortak_odemesi_turleri(g),
        "odeme_gunleri": [{"ay": a, "tarih": ay_odeme_tarihi(g, a)} for a in (g.onceki_ay, g.bu_ay)],
        "yapilacaklar": yonetim_isleri(g),
    }


# Alan, verilen anahtarlardan biri rolde açıksa gönderilir.
_YONETIM_ALANLARI = (
    ("ortaklara_odenecek", ("bugun.cevap.sirket.odenecek", "bugun.rakamlar.sirket.ortak-odemesi")),
    ("sirkete_kalan", ("bugun.cevap.sirket.katki-payi", "bugun.rakamlar.sirket.katki-payi")),
    ("tahsilat", ("bugun.rakamlar.sirket.tahsilat",)),
    ("bekleyen_karar_sayisi", ("bugun.cevap.sirket.kararlar", "bugun.rakamlar.sirket.kararlar")),
    ("ay_kapanisi_durumu", ("bugun.cevap.sirket.kapanis", "bugun.kapanis.durum")),
    ("ortak_odemesi_turleri", ("bugun.rakamlar.odeme-dagilimi",)),
    ("odeme_gunleri", ("bugun.rakamlar.odeme-gunleri",)),
    ("yapilacaklar", ("bugun.yapilacaklar.liste",)),
)


def rol_icin_yonetim_ozeti(ozet: dict, izinler) -> dict:
    """Sunucu yalnız rolün görebileceği alanları gönderir. Örneğin operasyon rolü tutarları almaz."""
    sonuc = {"tur": ozet["tur"], "ay": ozet["ay"]}
    for alan, anahtarlar in _YONETIM_ALANLARI:
        if any(izin_var(izinler, a) for a in anahtarlar):
            sonuc[alan] = ozet[alan]
    return sonuc


def _guncel_belge_durumu(g: Gorunum, talep: dict) -> str:
    yuklendi = talep["no"] in g.depo.belge_dosyalari() and talep["belge_durumu"] == "bekleniyor"
    return "geldi" if yuklendi else talep["belge_durumu"]


def _bordro_ozeti(g: Gorunum, kod: str) -> dict:
    """Kadrolu uzman: maaş, kota ve prim. Prim bordroya eklenir."""
    aylar = sorted(
        (k for k in g.prim_satirlari if k["ortak_kodu"] == kod and k["ay"] <= g.bu_ay), key=lambda k: k["ay"], reverse=True
    )
    bu_ay = next((k for k in aylar if k["ay"] == g.bu_ay), None)
    kalan = yuvarla(bu_ay["kota"] - bu_ay["ciro"]) if bu_ay and not bu_ay["kota_tamam"] else None
    isler = []
    if kalan is not None:
        isler.append(
            {
                "metin": f"Kotanın dolmasına {tutar_metni(kalan)} satış kaldı. Müşterilerinizle görüşün.",
                "adres": "/musteriler",
            }
        )
    isler.append(PROFIL_ISI)
    return {
        **_ortak_ozeti_bos(g),
        "bu_ay_hakedis": bu_ay["prim"] if bu_ay else 0,
        "odeme_tarihi": ayin_son_gunu(g.bu_ay),
        "tahsilat": bu_ay["ciro"] if bu_ay else 0,
        "yapilacaklar": _numarala(isler),
        "odeme_bicimi": "bordro",
        "bordro": (
            {
                "maas": bu_ay["maas"],
                "kota": bu_ay["kota"],
                "ciro": bu_ay["ciro"],
                "kota_tamam": bu_ay["kota_tamam"],
                "prim": bu_ay["prim"],
                "kotaya_kalan": kalan,
                "son_aylar": aylar[:3],
            }
            if bu_ay
            else None
        ),
    }


def _ucretsiz_ozeti(g: Gorunum, kod: str) -> dict:
    """Mevcut müşteri: ödül nakit değildir, ücretsiz kullanım ayıdır."""
    kendi = sorted((o for o in g.oduller if o["ortak_kodu"] == kod), key=lambda o: o["tarih"], reverse=True)
    kazanilan = [o for o in kendi if o["durum"] == "kazandi"]
    isler = [{"metin": "Tanıdığınız bir firmaya bizi tavsiye edin.", "adres": "/baglantilar"}, PROFIL_ISI]
    return {
        **_ortak_ozeti_bos(g),
        "yapilacaklar": _numarala(isler),
        "odeme_bicimi": "ucretsiz_kullanim",
        "ucretsiz_kullanim": {
            "bu_ay_ucretsiz_ay": sum(o["tavsiye_eden_ucretsiz_ay"] for o in kazanilan if o["tarih"].startswith(g.bu_ay)),
            "toplam_ucretsiz_ay": sum(o["tavsiye_eden_ucretsiz_ay"] for o in kazanilan),
            "bekleyen_tavsiye": sum(1 for o in kendi if o["durum"] == "bekliyor"),
            "son_oduller": [{**o, "deger": None} for o in kendi[:3]],
        },
    }


def _ortak_ozeti_bos(g: Gorunum) -> dict:
    return {
        "tur": "ortak",
        "ay": g.bu_ay,
        "bu_ay_hakedis": 0,
        "odeme_tarihi": odeme_tarihi(g.bu_ay),
        "tahsilat": 0,
        "oran": None,
        "kota_seviyesi": None,
        "sonraki_seviye_kalan": None,
        "sonraki_oran": None,
        "yapilacaklar": [],
        "son_hareketler": [],
        "odeme_bicimi": "nakit",
        "bordro": None,
        "ucretsiz_kullanim": None,
    }


def ortak_ozeti(g: Gorunum, kod: str) -> dict:
    bicim = g.odeme_bicimi(kod)
    if bicim == "bordro":
        return _bordro_ozeti(g, kod)
    if bicim == "ucretsiz_kullanim":
        return _ucretsiz_ozeti(g, kod)
    ay = g.ortak_ayi(kod, g.bu_ay) or {}
    isler = []
    talep = next(
        (
            t
            for t in g.odeme_talepleri
            if t["ortak_kodu"] == kod and t["ay"] == g.onceki_ay and _guncel_belge_durumu(g, t) == "bekleniyor"
        ),
        None,
    )
    if talep:
        isler.append(
            {
                "metin": f"{ay_metni(g.onceki_ay)} belgenizi kesin.",
                "adres": "/belgeler",
                "kayit": {"nesne": "odeme", "kimlik": talep["no"]},
            }
        )
    if ay.get("sonraki_seviye_kalan") is not None:
        isler.append(
            {
                "metin": f"Sonraki seviyeye {tutar_metni(ay['sonraki_seviye_kalan'])} kaldı. Bağlantınızı paylaşın.",
                "adres": "/baglantilar",
                "kayit": {"nesne": "seviye", "kimlik": g.bu_ay},
            }
        )
    isler.append(PROFIL_ISI)
    return {
        **_ortak_ozeti_bos(g),
        "odeme_tarihi": ay_odeme_tarihi(g, g.bu_ay, kod),
        "bu_ay_hakedis": yuvarla(ay.get("toplam_hakedis", 0) + g.ek_toplam(kod, g.bu_ay)),
        "tahsilat": ay.get("tahsilat", 0),
        "oran": ay.get("oran"),
        "kota_seviyesi": ay.get("kota_seviyesi"),
        "sonraki_seviye_kalan": ay.get("sonraki_seviye_kalan"),
        "sonraki_oran": ay.get("sonraki_oran"),
        "yapilacaklar": _numarala(isler),
        "son_hareketler": son_hareketler(g, kod, 3),
        "odeme_bicimi": bicim,
    }


def ozet_getir(depo, b, izinler=()):
    """`GET /ozet`. `izinler` rolün "Bugün" ekranındaki izin anahtarlarıdır."""
    g = Gorunum(depo, b.proje)
    kod = etkin_ortak_kodu(b)
    if not kod:
        return 200, rol_icin_yonetim_ozeti(yonetim_ozeti(g), izinler)
    return 200, ortak_ozeti(g, kod)


# ---------------------------------------------------------------------------
# Uçlar: son olaylar
# ---------------------------------------------------------------------------


def _musteri_ortagi(b, m: dict):
    """Müşteri olayının ortağı. Görünmüyorsa `None` döner."""
    if b.personel:
        return m.get("kapatan_kodu") or m.get("tanistiran_kodu")
    if b.ortak_kodu in (m.get("kapatan_kodu"), m.get("tanistiran_kodu")):
        return b.ortak_kodu
    return None


def olaylar(g: Gorunum, b, sinir: int) -> list:
    """Kullanıcının son olayları. Bugünden sonraki olay dönmez. Yeni olay öncedir."""

    def ortak_adi(kod):
        # Ortağın adı yalnız yönetim ekibine gider.
        return (g.ortaklar.get(kod) or {}).get("ad") if (b.personel and kod) else None

    liste = []
    for m in g.musteri_listesi:
        ortak = _musteri_ortagi(b, m)
        if ortak is None:
            continue
        tarih = m["satis_tarihi"] if m.get("kapatan_kodu") == ortak else m.get("tanistirma_tarihi")
        if not tarih:
            continue
        liste.append(
            {
                "kimlik": f"yeni-musteri-{m['kod']}",
                "tur": "yeni_musteri",
                "tarih": tarih,
                "ortak_adi": ortak_adi(ortak),
                "musteri_adi": m["ad"],
                "kayit": {"nesne": "musteri", "kimlik": m["kod"]},
            }
        )
    for o in g.net_odemeler:
        if o.get("iade"):
            continue
        m = g.musteriler.get(o["musteri_kodu"])
        ortak = _musteri_ortagi(b, m) if m else None
        if ortak is None:
            continue
        liste.append(
            {
                "kimlik": f"tahsilat-{o['id']}",
                "tur": "tahsilat",
                "tarih": o["tarih"],
                "ortak_adi": ortak_adi(ortak),
                "musteri_adi": m["ad"],
                "tutar": o["tutar"],
                "kayit": {"nesne": "musteri", "kimlik": m["kod"]},
            }
        )
    # Seviye bir önceki kayda göre yükseldiyse olay olur. Tarih ayın son günüdür.
    onceki: dict = {}
    for k in sorted((k for k in g.ortak_aylari if gorebilir(g, b, k["ortak_kodu"]) and k["kota_seviyesi"] is not None), key=lambda k: k["ay"]):
        eski = onceki.get(k["ortak_kodu"])
        onceki[k["ortak_kodu"]] = k["kota_seviyesi"]
        if eski is None or k["kota_seviyesi"] <= eski:
            continue
        liste.append(
            {
                "kimlik": f"seviye-{k['ortak_kodu']}-{k['ay']}",
                "tur": "seviye",
                "tarih": ayin_son_gunu(k["ay"]),
                "ortak_adi": ortak_adi(k["ortak_kodu"]),
                "ay": k["ay"],
                "seviye": k["kota_seviyesi"],
                "oran": k["oran"],
                "kayit": {"nesne": "seviye", "kimlik": f"{k['ortak_kodu']}-{k['ay']}"},
            }
        )
    for t in g.odeme_talepleri:
        if t["durum"] == "odendi" and gorebilir(g, b, t["ortak_kodu"]):
            liste.append(
                {
                    "kimlik": f"odeme-{t['no']}",
                    "tur": "odeme",
                    "tarih": t["odeme_tarihi"],
                    "ortak_adi": ortak_adi(t["ortak_kodu"]),
                    "ay": t["ay"],
                    "tutar": t["tutar"],
                    "kayit": {"nesne": "odeme", "kimlik": t["no"]},
                }
            )
    liste = [h for h in liste if h["tarih"] <= g.bugun]
    # Aynı gündeki olaylar kimliğe göre sıralanır. Böylece sıra her seferinde aynıdır.
    liste.sort(key=lambda h: h["kimlik"])
    liste.sort(key=lambda h: h["tarih"], reverse=True)
    return liste[:sinir]


def hareketleri_getir(depo, b, sinir=None, izinler=()):
    """`GET /hareketler`. Son olayları görme izni olmayan rol veriyi hiç almaz."""
    if not izin_var(izinler, "bugun.olaylar.liste"):
        raise yetki_yok()
    try:
        adet = VARSAYILAN_SINIR if sinir is None else int(str(sinir))
    except ValueError:
        adet = 0
    if str(adet) != str(sinir if sinir is not None else adet).strip() or not 1 <= adet <= EN_COK:
        raise Hata(400, "sinir-gecersiz", "Sınır 1 ile 20 arasında bir tam sayı olmalı.")
    g = Gorunum(depo, b.proje)
    if not b.personel:
        etkin_ortak_kodu(b)
    return 200, {"hareketler": olaylar(g, b, adet)}
