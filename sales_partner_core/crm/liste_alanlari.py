"""Altı CRM listesinin alanları: hangi sütun var, türü ne, seçenekleri neler. `GET /crm/liste-alanlari`.

Filtre, sıralama ve sütun seçimi aynı alan listesini kullanır. Koşulun kuralları `liste_suzgeci.py` dosyasındadır.
Alanın adı, liste satırındaki alanın adıdır. Şirketin açık özel alanları `ozel.` önekiyle listeye eklenir.

Seçenekler iki yoldan gelir:
- Durum gibi sabit listeler `sabitler.py` dosyasından gelir. Sıra iş sırasıdır.
- Sorumlu ve şehir gibi değişen listeler kullanıcının gördüğü kayıtlardan toplanır. Sıra alfabe sırasıdır.
  Böylece kullanıcı göremediği kaydın sorumlusunu ve şehrini seçeneklerde de görmez.
"""

from dataclasses import dataclass

from sales_partner_core.baglam import ApiHatasi
from sales_partner_core.bicim import tr_anahtar
from sales_partner_core.crm import (
    durum_gruplari,
    liste_suzgeci,
    segment,
    segment_sutunlari,
)
from sales_partner_core.crm.depo import BELIRTILMEDI, Depo
from sales_partner_core.crm.sabitler import (
    ADAY_DURUM_ADLARI,
    ASAMA_ADLARI,
    KAYIP_NEDENI_ADLARI,
    KAYNAK_ADLARI,
    TALEP_DURUM_ADLARI,
    TALEP_KATEGORI_ADLARI,
    TALEP_ONCELIK_ADLARI,
)

OZEL = "ozel."
# Seçenekleri kullanıcının gördüğü satırlardan toplanan alan.
SATIRDAN = "satirdan"
# Bu alanların seçeneği, görüldüğü şehirleri de taşır. Ekran seçilen ilin ilçelerini ve iş merkezlerini böyle ayırır.
SEHRE_BAGLI = ("ilce", "is_merkezi")
ZAMAN_ADLARI = {"gecikti": "Gecikti", "bugun": "Bugün", "sonra": "Sonra"}
KAYIT_TURU_ADLARI = {"aday": "Aday", "firsat": "Fırsat", "kisi": "Kişi", "kurum": "Kurum"}
SLA_ADLARI = {"gecti": "Süresi geçti", "yaklasiyor": "Süresi yaklaşıyor", "zamaninda": "Süresi var", "yok": "Süre sayılmıyor"}
BEKLEYEN_ADLARI = {"biz": "Sıra bizde", "musteri": "Sıra müşteride", "yok": "Bekleyen iş yok"}

# Seçenekleri projenin durum listesinden gelen alan. "Demo" ve "Kurulum" gibi adlar projeye göre değişir.
GRUPTAN = "gruptan"

# Liste -> alanlar: (alan, ad, tür, seçenekler, ilk açılışta görünür mü).
SEGMENTLER = (
    ("taraf", segment.ALANLAR["taraf"], "secim", {"Alıcı": "Alıcı", "Satıcı": "Satıcı"}, False),
    ("sektor", "Sektör", "secim", SATIRDAN, False),
    ("isletme_turu", "İşletme türü", "secim", SATIRDAN, False),
    ("telefon_turu", "Telefon türü", "secim", SATIRDAN, False),
    ("etiket", "Kaynak etiketi", "metin", None, False),
    ("eposta_turu", "E-posta türü", "secim", SATIRDAN, False),
)
ALANLAR = {
    "aday": (
        ("ad", "Aday", "metin", None, True),
        *SEGMENTLER,
        ("unvan", "Unvan", "metin", None, False),
        ("kurum_adi", "Kurum", "metin", None, True),
        ("adim", "Durum", "secim", GRUPTAN, True),
        ("siradaki_is_tarihi", "Sıradaki iş", "tarih", None, True),
        ("sahip_adi", "Sorumlu", "secim", SATIRDAN, True),
        ("arama", "Arama", "secim", GRUPTAN, False),
        ("eposta_durumu", "Tanıtım e-postası", "secim", GRUPTAN, False),
        ("ilgi", "İlgi", "secim", GRUPTAN, False),
        ("tanisma", "Kurulum", "secim", GRUPTAN, False),
        ("abonelik", "Abonelik", "secim", GRUPTAN, False),
        ("konu", "İlgi konusu", "secim", GRUPTAN, False),
        ("neden", "Kapanma nedeni", "secim", GRUPTAN, False),
        ("durum", "Genel durum", "secim", ADAY_DURUM_ADLARI, False),
        ("kaynak", "Kaynak", "secim", KAYNAK_ADLARI, False),
        ("sehir", "Şehir", "secim", SATIRDAN, False),
        ("ilce", "İlçe", "secim", SATIRDAN, False),
        ("is_merkezi", "İş merkezi", "secim", SATIRDAN, False),
        ("telefon", "Telefon", "metin", None, False),
        ("eposta", "E-posta", "metin", None, False),
        ("kayit_tarihi", "Kayıt günü", "tarih", None, False),
        ("son_temas_tarihi", "Son görüşme günü", "tarih", None, False),
        ("ihtiyac", "İhtiyaç", "metin", None, False),
    ),
    "firsat": (
        ("ad", "Fırsat", "metin", None, True),
        ("kurum_adi", "Kurum", "metin", None, True),
        ("asama", "Aşama", "secim", ASAMA_ADLARI, True),
        ("tutar", "Tutar", "tutar", None, True),
        ("beklenen_kapanis", "Beklenen kapanış", "tarih", None, True),
        ("siradaki_is_tarihi", "Sıradaki iş", "tarih", None, True),
        ("sahip_adi", "Sorumlu", "secim", SATIRDAN, False),
        ("kisi_adi", "Kişi", "metin", None, False),
        ("sehir", "Şehir", "secim", SATIRDAN, False),
        ("ilce", "İlçe", "secim", SATIRDAN, False),
        ("is_merkezi", "İş merkezi", "secim", SATIRDAN, False),
        ("beklenen_tutar", "Beklenen tutar", "tutar", None, False),
        ("kayit_tarihi", "Kayıt günü", "tarih", None, False),
        ("son_gorusme_tarihi", "Son görüşme günü", "tarih", None, False),
        ("ihtiyac", "İhtiyaç", "metin", None, False),
        ("kayip_nedeni", "Kayıp nedeni", "secim", KAYIP_NEDENI_ADLARI, False),
    ),
    "kisi": (
        ("ad", "Kişi", "metin", None, True),
        *SEGMENTLER,
        ("durum", "Durum", "secim", SATIRDAN, False),
        ("unvan", "Unvan", "metin", None, True),
        ("kurum_adi", "Kurum", "metin", None, True),
        ("telefon", "Telefon", "metin", None, True),
        ("eposta", "E-posta", "metin", None, True),
        ("acik_firsat_sayisi", "Açık fırsat sayısı", "sayi", None, True),
        ("sahip_adi", "Sorumlu", "secim", SATIRDAN, False),
        ("sehir", "Şehir", "secim", SATIRDAN, False),
        ("ilce", "İlçe", "secim", SATIRDAN, False),
        ("is_merkezi", "İş merkezi", "secim", SATIRDAN, False),
    ),
    "kurum": (
        ("ad", "Kurum", "metin", None, True),
        ("sektor", "Sektör", "secim", SATIRDAN, True),
        ("sehir", "Şehir", "secim", SATIRDAN, True),
        ("ilce", "İlçe", "secim", SATIRDAN, False),
        ("is_merkezi", "İş merkezi", "secim", SATIRDAN, False),
        ("kisi_sayisi", "Kişi sayısı", "sayi", None, True),
        ("acik_firsat_sayisi", "Açık fırsat sayısı", "sayi", None, True),
        ("acik_firsat_tutari", "Açık fırsat tutarı", "tutar", None, True),
        ("ust_kurum_adi", "Üst kurum", "metin", None, False),
        ("sahip_adi", "Sorumlu", "secim", SATIRDAN, False),
    ),
    "gorev": (
        ("baslik", "Görev", "metin", None, True),
        ("kayit_adi", "Bağlı kayıt", "metin", None, True),
        ("bitis_tarihi", "Görevin günü", "tarih", None, True),
        ("zaman", "Zaman", "secim", ZAMAN_ADLARI, True),
        ("sorumlu_adi", "Sorumlu", "secim", SATIRDAN, True),
        ("kayit_turu", "Kaydın türü", "secim", KAYIT_TURU_ADLARI, False),
        ("takvimde", "Takvimde mi?", "evet-hayir", None, False),
    ),
    "talep": (
        ("konu", "Talep", "metin", None, True),
        ("musteri_adi", "Müşteri", "metin", None, True),
        ("durum", "Durum", "secim", TALEP_DURUM_ADLARI, True),
        ("oncelik", "Öncelik", "secim", TALEP_ONCELIK_ADLARI, True),
        ("sorumlu_adi", "Sorumlu", "secim", SATIRDAN, True),
        ("sla_durumu", "Çözüm süresi", "secim", SLA_ADLARI, True),
        ("acilis_zamani", "Açıldığı gün", "tarih", None, True),
        ("kurum_adi", "Kurum", "metin", None, False),
        ("kategori", "Konu türü", "secim", TALEP_KATEGORI_ADLARI, False),
        ("bekleyen", "Sıra kimde", "secim", BEKLEYEN_ADLARI, False),
        ("son_hareket_zamani", "Son yazışma günü", "tarih", None, False),
        ("kod", "Talep kodu", "metin", None, False),
    ),
}


def liste_gecersiz() -> ApiHatasi:
    return ApiHatasi(400, "liste-gecersiz", "Liste bulunamadı.")


def tanimlar(d: Depo, liste: str) -> dict[str, dict]:
    """Listenin alanları: alan adı -> tanım. Satırdan toplanan seçenekler burada boştur."""

    def secenek_adlari(alan: str, secenekler) -> dict:
        if secenekler == GRUPTAN:
            return durum_gruplari.adlar(d.b.proje, alan)
        return secenekler if isinstance(secenekler, dict) else {}

    sonuc = {
        alan: {
            "alan": alan,
            # Bu sütunun adı projeye göre değişir: Segika'da "Demo", iStoc'ta "Kurulum".
            "ad": durum_gruplari.grup(d.b.proje, "tanisma")["ad"] if alan == "tanisma" else ad,
            "tur": tur,
            "secenekler": [{"kod": k, "ad": a} for k, a in secenek_adlari(alan, secenekler).items()],
            "varsayilan": varsayilan,
            "ozel": False,
            "_satirdan": secenekler == SATIRDAN,
        }
        for alan, ad, tur, secenekler, varsayilan in ALANLAR[liste]
    }
    if liste in ("aday", "kisi"):
        tablo = "CRM Lead" if liste == "aday" else "Contact"
        ek = set(segment.ALANLAR)
        if liste == "kisi":
            ek.remove("unvan")
            ek.update(("sehir", "ilce", "is_merkezi"))
        olan = segment_sutunlari.mevcut(tablo, ["sp_" + ad for ad in ek])
        for ad in ek:
            if "sp_" + ad not in olan:
                sonuc.pop(ad, None)
    for t in d.ozel_gruplari.get(liste, []):
        if t["tur"] not in liste_suzgeci.ISLEMLER:
            continue
        sonuc[OZEL + t["anahtar"]] = {
            "alan": OZEL + t["anahtar"],
            "ad": t["etiket"],
            "tur": t["tur"],
            "secenekler": [{"kod": s["kod"], "ad": s["ad"]} for s in t["secenekler"]] if t["tur"] == "secim" else [],
            "varsayilan": False,
            "ozel": True,
            "_satirdan": False,
        }
    return sonuc


def istenenler(alanlar: dict[str, dict], adlar: str) -> dict[str, dict]:
    """Virgülle ayrılan adların tanımları, listenin sırasıyla. Listede olmayan ad 400 verir."""
    if not isinstance(adlar, str) or len(adlar) > 2000:
        raise ApiHatasi(400, "suzgec-gecersiz", "Alan adlarını kontrol edin.")
    istenen = set(adlar.split(","))
    if not istenen <= set(alanlar):
        raise ApiHatasi(400, "suzgec-gecersiz", "İstenen alan bu listede yok.")
    return {ad: alan for ad, alan in alanlar.items() if ad in istenen}


def suzulen_degerler(satir: dict) -> dict:
    """Satırın süzülen değerleri. "Belirtilmedi" yazan alan boş sayılır. Tamamlanan görevin zamanı yoktur."""
    ozel = satir.get("_ozel") or satir.get("form_degerleri") or {}
    degerler = {**{ad: None if deger == BELIRTILMEDI else deger for ad, deger in satir.items()}, **{OZEL + ad: deger for ad, deger in ozel.items()}}
    if "zaman" in satir and satir.get("durum") == "tamamlandi":
        degerler["zaman"] = None
    degerler["_satir"] = satir
    return degerler


def secenekleri_doldur(alanlar: dict[str, dict], satirlar: list[dict]) -> dict[str, dict]:
    """Değişen seçenekleri satırlardan toplar. Örnek: sorumlular ve şehirler."""
    sonuc = {}
    for ad, alan in alanlar.items():
        if alan["_satirdan"]:
            gorulen = {s.get(ad) for s in satirlar} - {None, "", BELIRTILMEDI}
            if ad in segment.COKLU:
                gorulen = {parca for x in gorulen for parca in x.split("|") if parca}
            secenekler = [{"kod": x, "ad": x} for x in sorted(gorulen, key=lambda x: (tr_anahtar(x), x))]
            if ad in SEHRE_BAGLI:
                sehirler: dict[str, set] = {}
                for s in satirlar:
                    if s.get(ad) and s.get("sehir") not in (None, "", BELIRTILMEDI):
                        sehirler.setdefault(s[ad], set()).add(s["sehir"])
                secenekler = [{**x, "sehirler": sorted(sehirler.get(x["kod"], ()), key=tr_anahtar)} for x in secenekler]
            alan = {**alan, "secenekler": secenekler}
        sonuc[ad] = alan
    return sonuc


@dataclass(frozen=True)
class ListeSuzgeci:
    """Bir isteğin okunmuş filtresi ve sıralaması."""

    alanlar: dict
    kosul: dict | None
    siralar: list
    bugun: str

    def kullanilan_alanlar(self) -> set[str]:
        """Filtrenin ve sıralamanın baktığı alanlar."""
        kurallar = self.kosul["kurallar"] if self.kosul else []
        return {ad for ad, _ in self.siralar} | {k["alan"] for x in kurallar for k in x.get("kurallar", [x])}

    def uygula(self, satirlar: list[dict]) -> list[dict]:
        """Satırları süzer ve sıralar. Sıralama seçilmediyse satırlar geldikleri sırada kalır."""
        degerler = [x for x in map(suzulen_degerler, satirlar) if liste_suzgeci.uyar(self.kosul, x, self.bugun)]
        if self.siralar:
            degerler = liste_suzgeci.sirala(degerler, self.siralar, secenekleri_doldur(self.alanlar, degerler))
        return [x["_satir"] for x in degerler]


def suzgec_oku(d: Depo, liste: str, kosul, sirala) -> ListeSuzgeci | None:
    """Sorgudaki `kosul` ve `sirala` değerlerini okur. İkisi de yoksa `None` döner. Geçersiz değer 400 verir."""
    if not kosul and not sirala:
        return None
    alanlar = tanimlar(d, liste)
    try:
        okunan, siralar = liste_suzgeci.kosul_oku(kosul, alanlar), liste_suzgeci.sirala_oku(sirala, alanlar)
    except liste_suzgeci.SuzgecGecersiz as hata:
        raise ApiHatasi(400, "suzgec-gecersiz", str(hata)) from hata
    return ListeSuzgeci(alanlar, okunan, siralar, d.bugun) if okunan or siralar else None
