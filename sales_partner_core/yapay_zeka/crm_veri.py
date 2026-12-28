"""CRM kayıtlarını yapay zekâ özellikleri için okur ve sadeleştirir.

Kaydı her zaman uygulamanın kendi okuma işlevi okur. O işlev oturumdaki kullanıcının projesini ve iznini uygular.
Kullanıcının göremediği kayıt burada da görünmez ve 404 döner. Bağlı kayıtlar da aynı işlevden gelir.
Başka projenin kaydı bu yüzden hiçbir isteme giremez.

Sağlayıcıya yalnız `ALANLAR` tablosundaki alanlar gider. Telefon ve e-posta adresi hiçbir özellikte gitmez.
Serbest metindeki (not, talep açıklaması, talep yazışması) e-posta adresi ve uzun numara maskelenir.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok
from sales_partner_core.crm import destek, kayitlar, teklif
from sales_partner_core.crm.depo import Depo
from sales_partner_core.crm.yetki import yazma_izni
from sales_partner_core.yapay_zeka.cekirdek.dogrulama import kisisel_maskele

KAYIT_TURLERI = ("aday", "firsat", "kisi", "kurum", "gorev", "teklif", "destek")
# Kaydı değiştiren rol işi. Değiştiremeyen kullanıcıya alan önerisi yapılmaz.
YAZMA_ISI = {"aday": "kayit", "firsat": "firsat", "kisi": "kayit", "kurum": "kayit", "gorev": "kayit", "teklif": "teklif-ekle", "destek": "destek"}
# Kaydın düzenleme formu ve varsa yeni kayıt formu. Form şemasını `crm/sema.py` kurar.
DUZENLEME_FORMU = {"aday": "aday", "firsat": "firsat-duzenle", "kisi": "kisi-duzenle", "kurum": "kurum-duzenle", "gorev": "gorev", "teklif": "teklif", "destek": "destek-talep"}
YENI_KAYIT_FORMU = {"aday": "aday", "firsat": "firsat", "gorev": "gorev", "teklif": "teklif", "destek": "destek-talep"}

# Sağlayıcıya giden alanlar. Bu listede olmayan alan isteme girmez. Telefon ve e-posta hiçbir listede yoktur.
ALANLAR = {
    "aday": ("ad", "kurum_adi", "kaynak", "durum", "sahip_adi", "kayit_tarihi", "son_temas_tarihi", "ihtiyac", "siradaki_is", "siradaki_is_tarihi"),
    "firsat": (
        "ad", "kurum_adi", "kisi_adi", "tutar", "asama_adi", "acik", "olasilik", "beklenen_tutar", "beklenen_kapanis", "sahip_adi",
        "kayit_tarihi", "ihtiyac", "kayip_nedeni_adi", "son_gorusme_tarihi", "eksikler", "siradaki_is", "siradaki_is_tarihi",
    ),
    "kisi": ("ad", "unvan", "kurum_adi", "acik_firsat_sayisi"),
    "kurum": ("ad", "sektor", "sehir", "ust_kurum_adi", "kisi_sayisi", "acik_firsat_sayisi", "acik_firsat_tutari"),
    "gorev": ("baslik", "bitis_tarihi", "durum", "zaman", "kayit_turu", "kayit_adi", "sorumlu_adi", "hatirlatma"),
    "teklif": (
        "firsat_adi", "kurum_adi", "durum_adi", "olusturma_tarihi", "gecerlilik_tarihi", "para_birimi",
        "ara_toplam", "iskonto_tutari", "kdv_tutari", "genel_toplam", "sunum", "secilen_paket",
    ),
    "destek": (
        "konu", "durum_adi", "oncelik_adi", "kategori_adi", "tur_adi", "musteri_adi", "kurum_adi", "sorumlu_adi",
        "acilis_zamani", "son_hareket_zamani", "bekleyen", "sla_durumu", "sla_cumlesi", "cozum_bitis_zamani", "acik",
    ),
}
BAGLI_FIRSAT_ALANLARI = ("kod", "ad", "asama_adi", "tutar", "beklenen_kapanis")
KALEM_ALANLARI = ("urun_adi", "miktar", "birim_fiyat", "iskonto_orani", "toplam", "sira", "fiyat_metni", "kapsam")
NOT_EN_COK = 3
NOT_HARF = 500
ACIKLAMA_HARF = 1500
YAZISMA_EN_COK = 5
YAZISMA_HARF = 600
BAGLI_EN_COK = 5
KALEM_EN_COK = 10


@dataclass
class Kayit:
    """Okunan kayıt. `ana` uygulamanın döndüğü satırdır ve sağlayıcıya gitmez. `gorunum` sağlayıcıya gidebilen sade halidir."""

    tur: str
    kod: str
    baslik: str
    ana: dict
    gorunum: dict
    ham_degerler: dict = field(default_factory=dict)
    oneriler: list = field(default_factory=list)
    ayrinti: dict = field(default_factory=dict)

    @property
    def nesne(self) -> str:
        return f"crm-{self.tur}"


def tur_gecersiz() -> ApiHatasi:
    return ApiHatasi(400, "kayit-turu-gecersiz", "Kayıt türü aday, firsat, kisi, kurum, gorev, teklif ya da destek olmalı.")


def _kisalt(metin, harf: int):
    metin = kisisel_maskele(metin)
    if isinstance(metin, str) and len(metin) > harf:
        return metin[:harf] + "…"
    return metin


def _sec(satir: dict, alanlar) -> dict:
    return {ad: satir[ad] for ad in alanlar if satir.get(ad) not in (None, "", [])}


def _notlar(ayrinti: dict) -> list:
    notlar = [n for n in ayrinti.get("notlar") or [] if isinstance(n.get("metin"), str)]
    return [{"tarih": n.get("tarih"), "metin": _kisalt(n["metin"], NOT_HARF)} for n in notlar[-NOT_EN_COK:]]


def _ozel(satir: dict) -> dict:
    return {o["etiket"]: o["deger"] for o in satir.get("ozel_alanlar") or []}


def _ekle(gorunum: dict, ad: str, deger) -> None:
    if deger not in (None, "", [], {}):
        gorunum[ad] = deger


def _kayitli(tur: str, kod: str, ayrinti: dict, anahtar: str, baslik_alani: str = "ad") -> Kayit:
    ana = ayrinti[anahtar]
    gorunum = _sec(ana, ALANLAR[tur])
    _ekle(gorunum, "ozel_alanlar", _ozel(ana))
    _ekle(gorunum, "notlar", _notlar(ayrinti))
    return Kayit(tur=tur, kod=kod, baslik=str(ana.get(baslik_alani) or kod), ana=ana, gorunum=gorunum, ham_degerler=dict(ana.get("form_degerleri") or {}), oneriler=list(ayrinti.get("oneriler") or []), ayrinti=ayrinti)


def _aday(b: Baglam, kod: str) -> Kayit:
    from sales_partner_core.crm.ozel_alan import ham_degerler

    kayit = _kayitli("aday", kod, kayitlar.aday_getir(b, kod), "aday")
    d = Depo(b)
    ham = d.bul("aday", kod)
    temel = {ad: deger for ad, deger in kayit.ana.items() if deger not in (None, "") and not isinstance(deger, (list, dict))}
    kayit.ham_degerler = {**temel, **(ham_degerler(d.ozel_gruplari["aday"], ham.get("ozel") or {}) if ham else {})}
    return kayit


def _firsat(b: Baglam, kod: str) -> Kayit:
    ayrinti = kayitlar.firsat_getir(b, kod)
    kayit = _kayitli("firsat", kod, ayrinti, "firsat")
    sonraki = ayrinti.get("sonraki_asama")
    _ekle(kayit.gorunum, "sonraki_asama", sonraki.get("ad") if isinstance(sonraki, dict) else sonraki)
    return kayit


def _bagli_firsatlar(ayrinti: dict) -> list:
    return [_sec(f, BAGLI_FIRSAT_ALANLARI) for f in (ayrinti.get("firsatlar") or [])[:BAGLI_EN_COK]]


def _kisi(b: Baglam, kod: str) -> Kayit:
    ayrinti = kayitlar.kisi_getir(b, kod)
    kayit = _kayitli("kisi", kod, ayrinti, "kisi")
    _ekle(kayit.gorunum, "firsatlar", _bagli_firsatlar(ayrinti))
    return kayit


def _kurum(b: Baglam, kod: str) -> Kayit:
    ayrinti = kayitlar.kurum_getir(b, kod)
    kayit = _kayitli("kurum", kod, ayrinti, "kurum")
    _ekle(kayit.gorunum, "firsatlar", _bagli_firsatlar(ayrinti))
    _ekle(kayit.gorunum, "alt_kurum_sayisi", len(ayrinti.get("alt_kurumlar") or []))
    return kayit


def _gorev(b: Baglam, kod: str) -> Kayit:
    d = Depo(b)
    ham = next((g for g in d.gorevler if g["kod"] == kod), None)
    if not ham:
        raise kayit_yok()
    satir = kayitlar.gorev_satiri(d, ham)
    degerler = {ad: satir[ad] for ad in ("baslik", "bitis_tarihi", "hatirlatma") if satir.get(ad) not in (None, "")}
    return Kayit(tur="gorev", kod=kod, baslik=str(satir["baslik"]), ana=satir, gorunum=_sec(satir, ALANLAR["gorev"]), ham_degerler=degerler)


def _teklif(b: Baglam, kod: str) -> Kayit:
    ana = teklif.teklif_getir(b, kod)
    gorunum = _sec(ana, ALANLAR["teklif"])
    # Seçenekli teklifte paketin tek fiyatı KDV hariç fiyattır. KDV dahil toplam modele verilmez.
    kalem_alanlari = [ad for ad in KALEM_ALANLARI if ad != "toplam" or ana["sunum"] == "toplam"]
    _ekle(gorunum, "kalemler", [_sec(k, kalem_alanlari) for k in (ana.get("kalemler") or [])[:KALEM_EN_COK]])
    degerler = {ad: ana[ad] for ad in ("sunum", "para_birimi", "gecerlilik_tarihi", "kapak_yazisi", "kosullar") if ana.get(ad)}
    return Kayit(tur="teklif", kod=kod, baslik=f"{ana.get('firsat_adi') or kod} teklifi", ana=ana, gorunum=gorunum, ham_degerler=degerler)


def _destek(b: Baglam, kod: str) -> Kayit:
    ayrinti = destek.talep_getir(b, kod)
    ana = ayrinti["talep"]
    gorunum = _sec(ana, ALANLAR["destek"])
    _ekle(gorunum, "aciklama", _kisalt(ayrinti.get("aciklama"), ACIKLAMA_HARF))
    yazisma = [
        {"zaman": a.get("zaman"), "yazan": "ekip" if a.get("siz") else a.get("tur"), "metin": _kisalt(a.get("metin"), YAZISMA_HARF)}
        for a in (ayrinti.get("akis") or [])[-YAZISMA_EN_COK:]
        if isinstance(a.get("metin"), str) and a.get("metin")
    ]
    _ekle(gorunum, "yazisma", yazisma)
    degerler = {ad: ana[ad] for ad in ("konu", "kategori", "oncelik", "kisi_kodu", "kurum_kodu", "firsat_kodu", "aday_kodu") if ana.get(ad)}
    _ekle(degerler, "aciklama", ayrinti.get("aciklama"))
    return Kayit(tur="destek", kod=kod, baslik=str(ana.get("konu") or kod), ana=ana, gorunum=gorunum, ham_degerler=degerler, ayrinti=ayrinti)


_OKUYUCULAR = {"aday": _aday, "firsat": _firsat, "kisi": _kisi, "kurum": _kurum, "gorev": _gorev, "teklif": _teklif, "destek": _destek}


def oku(b: Baglam, tur, kod) -> Kayit:
    """Kaydı kullanıcının izniyle okur. Tür tanınmıyorsa 400, kayıt görülemiyorsa 404 verir."""
    if not isinstance(tur, str) or tur not in _OKUYUCULAR:
        raise tur_gecersiz()
    if not isinstance(kod, str) or not kod.strip():
        raise kayit_yok()
    return _OKUYUCULAR[tur](b, kod.strip())


def yazabilir_olmali(b: Baglam, tur: str) -> None:
    """Rol bu tür kaydı değiştiremiyorsa 403 verir. Kaydın kendi kilidini kaydetme ucu denetler."""
    yazma_izni(b, YAZMA_ISI[tur])


def kaynak(kayit: Kayit, alanlar=None) -> dict:
    """Cevabın dayandığı kayıt. `alanlar` cevabın bu kayıttan kullandığı alan adlarıdır."""
    return {"tur": kayit.nesne, "kimlik": kayit.kod, "surum": None, "baslik": kayit.baslik, "adres": None, "alanlar": list(alanlar if alanlar is not None else kayit.gorunum)}


def ornek_kayitlar(b: Baglam) -> dict:
    """Kullanıcının görebildiği her türden bir kaydın kodu. Kayıt yoksa tür listede olmaz. Testler ve keşif için."""
    d = Depo(b)
    kodlar = {tur: d.liste(tur)[0]["kod"] for tur in ("aday", "firsat", "kisi", "kurum") if d.liste(tur)}
    if d.gorevler:
        kodlar["gorev"] = d.gorevler[0]["kod"]
    teklifler = teklif.teklif_listesi(b, None).get("teklifler") or []
    if teklifler:
        kodlar["teklif"] = teklifler[0]["kod"]
    try:
        talepler = destek.talep_listesi(b, None, None, None, None).get("talepler") or []
    except ApiHatasi:
        talepler = []
    if talepler:
        kodlar["destek"] = talepler[0]["kod"]
    return kodlar
