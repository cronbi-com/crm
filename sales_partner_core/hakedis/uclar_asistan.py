"""Asistanın süren işler ve kayıt araması uçları. Saf Python'dur.

İki uç da sabit kurallarla çalışır. Yapay zekâ kullanılmaz.

- `GET /asistan/isler`: ay kapanışını, senaryoları ve ödeme listesinin aktarımını durumlarıyla verir.
- `GET /asistan/arama`: kullanıcının görebildiği ortakları, müşterileri, ödemeleri ve kararları arar.

Kaynak: ön yüzün örnek API'sindeki `asistan.ts` ve `asistanOnerileri.ts`.
"""

from __future__ import annotations

import unicodedata

from . import kapanis, odeme_plani
from .gorunum import Gorunum
from .hata import Hata
from .sayi import ay_metni
from .uclar_kisiler import musteri_gorebilir
from .uclar_odeme import gorunen_talepler
from .yetki import etkin_ortak_kodu

ARAMA_EN_AZ = 2
EN_COK_SONUC = 12
TUR_BASINA = 4

# ---------------------------------------------------------------------------
# Süren işler
# ---------------------------------------------------------------------------

KAPANIS_ISI = {
    "on_kapanis": ("calisiyor", "Ön kapanış sürüyor."),
    "onayli": ("calisiyor", "Kapanış onaylandı. Ödeme talepleri açılıyor."),
    "odeme_talebi_acildi": ("tamamlandi", "Kapanış bitti. Ödeme talepleri açıldı."),
}


def _is(kod: str, tur: str, baslik: str, durum: str, cumle: str, adres: str, baslangic=None) -> dict:
    """Sözleşmedeki `CalismaIsi` gövdesi. Alan sırası örnek API'deki kapanış ve aktarım işiyle aynıdır."""
    return {
        "kod": kod,
        "tur": tur,
        "baslik": baslik,
        "baslangic": baslangic,
        "bitis": None,
        "adres": adres,
        "durum": durum,
        "durum_cumlesi": cumle,
    }


def _ay_kapanisi_isi(g: Gorunum, ay: str):
    k = kapanis.kapanis_bul(g, ay)
    if not k:
        return None
    if k["durum"] == "acik":
        durum, cumle = "sirada", (k.get("engeller") or ["Kapanış henüz başlamadı."])[0]
    else:
        durum, cumle = KAPANIS_ISI[k["durum"]]
    return _is(
        f"ay-kapanisi-{ay}",
        "ay_kapanisi",
        f"{ay_metni(ay)} ay kapanışı",
        durum,
        cumle,
        f"/yonetim/ay-kapanisi/{ay}",
        k.get("baslatma_tarihi"),
    )


def _aktarim_isi(g: Gorunum, ay: str):
    talepler = [t for t in g.odeme_talepleri if t["ay"] == ay]
    if not talepler:
        return None
    if all(t["durum"] == "odendi" for t in talepler):
        durum, cumle = "tamamlandi", "Liste bankaya aktarıldı."
    elif any(t["durum"] == "onaylandi" for t in talepler):
        durum, cumle = "calisiyor", "Liste bankaya aktarılıyor."
    else:
        # Ödenen talep ve günü gelmeyen taksit onay beklemez. Sayı yalnız onay bekleyen talepleri sayar.
        bekleyen = sum(1 for t in talepler if t["durum"] != "odendi" and odeme_plani.onaya_hazir_mi(t, g.bugun))
        durum, cumle = "sirada", f"{bekleyen} ödeme talebi onay bekliyor. Onaydan sonra aktarım başlar."
    return _is(
        f"aktarim-{ay}",
        "aktarim",
        f"{ay_metni(ay)} ödeme listesinin bankaya aktarımı",
        durum,
        cumle,
        f"/yonetim/odemeler?ay={ay}",
    )


def _senaryo_isleri(g: Gorunum) -> list:
    return [
        {
            "kod": f"senaryo-{s['no']}",
            "tur": "senaryo",
            "baslik": f"Senaryo: {s['baslik']}",
            "durum": s["durum"],
            "durum_cumlesi": s["ozet_cumlesi"] if s["durum"] == "tamamlandi" else "Senaryo hesaplanıyor.",
            "baslangic": None,
            "bitis": None,
            "adres": f"/yonetim/senaryolar/{s['no']}",
        }
        for s in g.depo.senaryolar(g.proje)
    ]


def isler(g: Gorunum, b) -> list:
    """Yönetim ekibinin süren işleri. Ortak ve ağ lideri için liste boştur."""
    if not b.personel:
        return []
    liste = [
        _ay_kapanisi_isi(g, g.bu_ay),
        *_senaryo_isleri(g),
        _aktarim_isi(g, g.onceki_ay),
        _ay_kapanisi_isi(g, g.onceki_ay),
    ]
    return [i for i in liste if i is not None]


def isleri_getir(depo, b):
    """`GET /asistan/isler`. Durumu sunucu verir. Ortak rolü boş liste alır."""
    return 200, {"isler": isler(Gorunum(depo, b.proje), b)}


# ---------------------------------------------------------------------------
# Kayıt araması
# ---------------------------------------------------------------------------


def sadelestir(metin: str) -> str:
    """Metni aramaya hazırlar: küçük harf yapar ve harflerin işaretlerini atar. "Özdemir" → "ozdemir"."""
    kucuk = metin.replace("I", "ı").replace("İ", "i").lower().replace("ı", "i")
    ayrik = unicodedata.normalize("NFD", kucuk)
    return "".join(h for h in ayrik if not unicodedata.category(h).startswith("M")).strip()


def _uyar(aranan: str, *alanlar) -> bool:
    return any(a and aranan in sadelestir(a) for a in alanlar)


def _sonuc(tur: str, kimlik: str, baslik: str, aciklama: str, adres: str) -> dict:
    return {"tur": tur, "kimlik": kimlik, "baslik": baslik, "aciklama": aciklama, "adres": adres}


def kayit_bul(g: Gorunum, b, sorgu: str) -> list:
    """Rolün görebildiği kayıtları arar. Sıra türe göredir: ortak, müşteri, ödeme, karar.

    Ortak yalnız kendi müşterilerini ve ödemelerini bulur. Ortak ve karar araması yönetim ekibine açıktır.
    Sonuçta tutar yoktur.
    """
    aranan = sadelestir(sorgu)
    if len(aranan) < ARAMA_EN_AZ:
        return []
    sonuclar: list = []
    if b.personel:
        ortaklar = [o for o in g.ortak_listesi if _uyar(aranan, o["ad"], o["kod"])]
        sonuclar += [
            _sonuc("ortak", o["kod"], o["ad"], f"Ortak kodu {o['kod']}.", f"/yonetim/ortaklar/{o['kod']}")
            for o in ortaklar[:TUR_BASINA]
        ]
    musteriler = [m for m in g.musteri_listesi if musteri_gorebilir(b, m) and _uyar(aranan, m["ad"], m["kod"])]
    sonuclar += [
        _sonuc("musteri", m["kod"], m["ad"], f"Müşteri kodu {m['kod']}.", f"/musteriler/{m['kod']}")
        for m in musteriler[:TUR_BASINA]
    ]
    talepler = [t for t in gorunen_talepler(g, b) if _uyar(aranan, t["no"], t["ortak_adi"], ay_metni(t["ay"]))]
    for t in talepler[:TUR_BASINA]:
        ay = ay_metni(t["ay"])
        baslik = f"{t['ortak_adi']}, {ay} ödemesi" if b.personel else f"{ay} ödemesi"
        adres = f"/yonetim/odemeler?ay={t['ay']}" if b.personel else "/odemeler"
        sonuclar.append(_sonuc("odeme", t["no"], baslik, f"Ödeme talebi {t['no']}.", adres))
    if b.personel:
        kararlar = [k for k in g.depo.kararlar(g.proje) if _uyar(aranan, k["baslik"], k["no"])]
        sonuclar += [_sonuc("karar", k["no"], k["baslik"], f"Karar {k['no']}.", k["adres"]) for k in kararlar[:TUR_BASINA]]
    return sonuclar[:EN_COK_SONUC]


def kayit_ara(depo, b, q=None):
    """`GET /asistan/arama`. Aranan metin en az 2 harftir. Ortak kodu olmayan ortak hesabı 403 alır."""
    sorgu = (q or "").strip()
    if len(sorgu) < ARAMA_EN_AZ:
        raise Hata(400, "arama-kisa", "Lütfen en az 2 harf yazın.")
    etkin_ortak_kodu(b)
    return 200, {"sorgu": sorgu, "sonuclar": kayit_bul(Gorunum(depo, b.proje), b, sorgu)}
