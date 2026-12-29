"""Kayıt silme, silme önizlemesi, silinenler listesi ve geri alma.

Kural sözleşmedeki kuraldır:
- İşletme sahibi ve operasyon, görebildiği her kaydı siler ve geri alır.
- Ortak ve ağ lideri yalnız kendi yazdığı notu ve görüşmeyi, kendisinin açtığı görevi siler. Kendi sildiğini geri alır.
- Muhasebe ve müşteri desteği silemez.
- Kaydın notu, görevi, görüşmesi ve dosyası onunla silinir ve onunla geri gelir.
- Satış geçmişini bozan kayıt silinmez. Nedenleri `silme_engeli` işlevindedir.
- Başka projenin ve görülemeyen kaydın yanıtı 404 olur.

Silinen satırlar `silme_deposu.py` dosyasında saklanır ve geri yazılır.

Silme ve geri alma tek işlemdir. Hata olursa hiçbir satır değişmez.
İş önce kaydı kilitler, sonra bağlı satırları okur. Bağlı satır ekleyen uçlar da üst kaydı kilitler.
Böylece aynı anda eklenen not ya da dosya silinen kayıttan geriye kalmaz. İki silme isteğinden biri 409 alır.
"""

import dataclasses
from functools import wraps

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok
from sales_partner_core.bicim import kucuk
from sales_partner_core.crm import baglanti, eposta_sonucu, erpnext_randevu, ozel_alan, randevu, rehber, teklif, urun
from sales_partner_core.crm import silme_deposu as sd
from sales_partner_core.crm.denetim import denetim_yaz, zaman_metni
from sales_partner_core.crm.depo import Depo, sade, simdi
from sales_partner_core.crm.kayitlar import elle_yazildi_mi, hareket_cumlesi, hareket_ozeti, sorumlu_ekli_ad, surum_eski
from sales_partner_core.crm.sabitler import KAYIT_TURLERI, TABLOLAR
from sales_partner_core.crm.yetki import izin_gerekli, izinler, sahip_baglami, yazma_izni

SAYFA_BOYUTU = 20
AD_EN_UZUN = 60
# Yoldaki tür -> kaydın iç türü. İlk dört tür aynı yoldan geçer.
ANA_TURLER = {"adaylar": "aday", "firsatlar": "firsat", "kisiler": "kisi", "kurumlar": "kurum"}
TUR_ADLARI = {
    "adaylar": "Aday",
    "firsatlar": "Fırsat",
    "kisiler": "Kişi",
    "kurumlar": "Kurum",
    "gorevler": "Görev",
    "teklifler": "Teklif",
    "urunler": "Ürün",
    "destek/talepler": "Destek talebi",
    "notlar": "Not",
    "hareketler": "Görüşme",
    "ozel-alanlar": "Özel alan",
}
# Kişinin kendi yazdığını silebildiği türler.
KENDI_TURLERI = ("gorevler", "notlar", "hareketler")
YONETIM_SILER = "Bu kaydı siz silemezsiniz. Silinmesini yönetim ekibinden isteyin."
GOREV_BASKASININ = "Bu görevi siz açmadınız. Silinmesini yönetim ekibinden isteyin."
BASKASININ = "Bu yazıyı siz yazmadınız. Yalnız kendi yazdığınızı değiştirebilirsiniz."
GONDERILDI = "Bu teklif müşteriye gönderildi. Gönderilen teklif kanıttır ve silinmez."
ACILDI = "Müşteri bu teklifi web bağlantısından açtı. Müşterinin gördüğü teklif silinmez."
KARARLI = "Bu teklif için karar yazıldı. Karara bağlanan teklif kanıttır ve silinmez."
BAGLANTI_ACIK = "Bu teklifin web bağlantısı açık. Önce bağlantıyı iptal edin."
HAKEDISTE = "Bu kayıt bir hakedişe bağlı. Hakedişe bağlı kayıt silinmez."
MAGAZADA = "Bu kayıt bir mağaza hesabına bağlı. Mağaza hesabına bağlı kayıt silinmez."
BASKA_EKRANDA = "Bu kayıt sitenin başka bir ekranında kullanılıyor. Silinmesi için yöneticinize haber verin."
ZATEN_GERI_ALINDI = "Bu kayıt zaten geri alındı."
KANIT_TEKLIFI = "Bu {} gönderilmiş ya da karara bağlanmış {} teklifi var. Teklif kanıttır, bu kayıt silinmez. Yanlış bilgi varsa kaydı düzeltin."
RANDEVU_ACILMADI = " {} randevunun saati geçti ya da doldu. O randevu açılmadı. Müşteriye yeni bir saat verin."
HAKEDIS_TABLOLARI = {"Field Commission", "SP HK Musteri", "SP HK Gelir Olayi"}


@dataclasses.dataclass
class Hedef:
    """Silinecek kayıt. Kayıt kullanıcının görme kuralından geçmiştir."""

    tur: str
    kod: str
    ad: str
    tablo: str
    belge: object
    surum: str
    # Kaydı açan ya da yazan kullanıcı. Yalnız görevde, notta ve görüşmede doludur.
    yapan: str | None = None
    # Notun, görevin ve görüşmenin bağlı olduğu kayıt.
    ust: dict | None = None
    kayit: dict = dataclasses.field(default_factory=dict)
    # "Silinen kayıtlar" satırındaki ad. Boşsa `ad` yazılır. Satırı başkası da okur: "siz" cümlesi oraya yazılmaz.
    listedeki_ad: str | None = None


def _hazirsa(uc):
    """Silinen kayıt tablosu kurulmadıysa uç 409 verir. Tabloyu `bench migrate` kurar."""

    @wraps(uc)
    def is_(*girdiler, **adli):
        sd.hazir_olmali()
        return uc(*girdiler, **adli)

    return is_


def kisalt(metin: str) -> str:
    return metin if len(metin) <= AD_EN_UZUN else f"{metin[: AD_EN_UZUN - 1].strip()}…"


def hedef_bul(d: Depo, tur: str, kod: str) -> Hedef:
    """Kaydı bulur. Kayıt yoksa, başka projedeyse ya da görülemiyorsa 404 verir."""
    h = _hedef(d, tur, kod)
    if not h:
        raise kayit_yok()
    return h


def _hedef(d: Depo, tur: str, kod: str) -> Hedef | None:
    if tur in ANA_TURLER:
        k = d.bul(ANA_TURLER[tur], kod)
        return Hedef(tur, kod, k["ad"], TABLOLAR[ANA_TURLER[tur]], k["_ad"], k["surum"], kayit=k) if k else None
    if tur in KENDI_TURLERI:
        k = d.yazi_bul(tur, kod)
        ust = d.bul(k["kayit_turu"], k["kayit_kodu"]) if k else None
        if not ust:
            return None
        if tur == "gorevler":
            return Hedef(tur, kod, k["baslik"], "CRM Task", k["_ad"], k["surum"], k["_acan"], ust, k)
        if tur == "notlar":
            return Hedef(tur, kod, kisalt(k["metin"]), "FCRM Note", k["_ad"], k["surum"], k["yazan"], ust, k)
        # Ad, silme penceresindeki yazıdır. Kaydın adı yazmaz: o zaman kayıt silinmiş sanılır.
        ad, listedeki_ad = (kisalt(hareket_ozeti(k) or hareket_cumlesi(d, k, adiyla)) for adiyla in (False, True))
        return Hedef(tur, kod, ad, "SP CRM Hareket", k["kod"], k["surum"], k["yapan"], ust, k, listedeki_ad)
    if tur == "teklifler":
        k = teklif.teklif_bul(d, kod)
        return Hedef(tur, kod, f"{k['firsat_adi']} ({kod})", sd.TEKLIF, kod, k["surum"], kayit=k) if k else None
    if tur == "urunler":
        k = next((u for u in urun.urunler(d.b.proje) if u["kod"] == kod), None)
        return Hedef(tur, kod, k["ad"], sd.URUN, kod, k["surum"], kayit=k) if k else None
    if tur == "destek/talepler":
        from sales_partner_core.crm import destek

        destek.kurulu_olmali()
        k = destek.talep_deposu(d).bul(kod)
        return Hedef(tur, kod, k["konu"], destek.TALEP, k["_ad"], k["surum"], kayit=k) if k else None
    if tur == "ozel-alanlar":
        k = next((t for t in ozel_alan.tanimlar(d.b.proje) if t["anahtar"] == kod), None)
        return Hedef(tur, kod, k["etiket"], ozel_alan.TABLO, kod, k["surum"], kayit=k) if k else None
    raise ValueError(f"Tanınmayan tür: {tur}")


def yetki_engeli(b: Baglam, h: Hedef) -> str | None:
    """Kullanıcının bu kaydı silmesine engel olan yetki cümlesi. Yetkisi varsa `None` döner."""
    izin = izinler(b)
    if izin["kayit_silebilir"]:
        return None
    if h.tur not in KENDI_TURLERI or not izin["kendi_kaydini_silebilir"]:
        return YONETIM_SILER
    if h.yapan == b.kullanici:
        return None
    return GOREV_BASKASININ if h.tur == "gorevler" else BASKASININ


# --- Engeller --------------------------------------------------------------------------


def silme_engeli(d: Depo, h: Hedef) -> str | None:
    """Kaydın neden silinemediği. Silinebiliyorsa `None` döner."""
    if h.tur in KENDI_TURLERI:
        return None
    kural = {
        "adaylar": _aday_engeli,
        "firsatlar": _firsat_engeli,
        "kisiler": _kisi_engeli,
        "kurumlar": _kurum_engeli,
        "teklifler": _teklif_engeli,
        "urunler": _urun_engeli,
    }.get(h.tur)
    return (kural(d, h) if kural else None) or _hakedis_engeli(h) or _dis_engel(h)


def _aday_engeli(d: Depo, h: Hedef) -> str | None:
    # Sistem işi: adayın fırsatı başka kişide olabilir. Yanıta fırsatın bilgisi girmez.
    firsati_var = frappe.db.exists("CRM Deal", {"lead": h.belge})
    if h.kayit["durum"] == "donustu" and not firsati_var:
        return "Bu aday fırsata dönüştü ve o fırsat silindi. Fırsat geri alınırsa bu adaya bağlanır. Aday bu yüzden silinmez."
    if firsati_var:
        return "Bu aday fırsata dönüştü. Aday, fırsatın geçmişidir ve silinmez."
    return None


def _firsat_engeli(d: Depo, h: Hedef) -> str | None:
    if h.kayit["asama"] == "kazanildi":
        return "Bu fırsat kazanıldı. Kazanılan fırsat silinmez."
    # Sistem işi: teklif, görülen fırsatın kendi satırıdır.
    kodlar = frappe.get_all(sd.TEKLIF, filters={"firsat": h.belge}, pluck="name", order_by="name asc", limit=0)
    for kod in kodlar:
        t = _hedef(d, "teklifler", kod)
        engel = silme_engeli(d, t) if t else None
        if engel and engel != BAGLANTI_ACIK:
            # Bu teklif hiç silinemez. “Önce teklifi silin” demek kullanıcıyı çıkmaza götürürdü.
            soz = {GONDERILDI: "gönderilmiş", ACILDI: "müşterinin açtığı", KARARLI: "karara bağlanmış"}.get(engel, "silinemeyen")
            yol = "" if h.kayit["asama"] == "kaybedildi" else " Satış olmadıysa fırsatı “Kaybedildi” yapın."
            return f"Bu fırsatın {soz} teklifi var. Bu fırsat silinmez.{yol}"
    return f"Bu fırsatın {len(kodlar)} teklifi var. Önce teklifi silin." if kodlar else None


def _bagli_firsat_engeli(d: Depo, adlar: set[str], ne: str) -> str | None:
    """Kişiye ya da kuruma bağlı fırsatlar. Kaybedilen ve teklifi müşteriye gitmemiş fırsat silmeyi durdurmaz.

    Kalıcı engel önce söylenir. Yoksa kullanıcı fırsatı kapatır ve sonra yine silemez.
    """
    if not adlar:
        return None
    turler = {k.name: k.type for k in d.asama_kayitlari}
    # Sistem işi: fırsat başka satış temsilcisinde de olsa sayılır. Yanıta yalnız sayı çıkar.
    asamalar = frappe.get_all("CRM Deal", filters={"name": ("in", sorted(adlar))}, pluck="status", limit=0)
    kazanilan = sum(1 for a in asamalar if turler.get(a) == "Won")
    acik = sum(1 for a in asamalar if turler.get(a) not in ("Won", "Lost"))
    if kazanilan:
        return f"Bu {ne} {kazanilan} kazanılan fırsatı var. Satış geçmişi olan kayıt silinmez."
    if kanit := _kanit_teklifleri(adlar):
        return KANIT_TEKLIFI.format(ne, len(kanit))
    if acik:
        return f"Bu {ne} {acik} açık fırsatı var. Önce fırsatı kapatın ya da silin."
    return None


def _kanit_teklifleri(firsatlar: set[str]) -> set[str]:
    """Bu fırsatların müşteriye giden, müşterinin açtığı ya da karara bağlanan teklifleri. Kural `_teklif_engeli` ile aynıdır."""
    satirlar = frappe.get_all(sd.TEKLIF, filters={"firsat": ("in", sorted(firsatlar))}, fields=["name", "durum"], limit=0)
    taslaklar = [s.name for s in satirlar if s.durum == "taslak"] or [""]
    giden = frappe.get_all(eposta_sonucu.TABLO, filters={"teklif": ("in", taslaklar), "durum": ("!=", "hata")}, pluck="teklif", limit=0)
    acilan = frappe.get_all(
        "SP CRM Teklif Baglantisi", filters={"teklif": ("in", taslaklar), "ilk_acilma": ("is", "set")}, pluck="teklif", limit=0
    )
    return {s.name for s in satirlar if s.durum != "taslak"} | set(giden) | set(acilan)


def _acik_adaylar(d: Depo, suzgec: dict) -> list:
    kapali = [ad for ad, kod in d._aday_durum_kodu.items() if kod in ("kayip", "donustu")]
    return frappe.get_all(
        "CRM Lead", filters={**suzgec, "converted": 0, "status": ("not in", kapali or [""])}, pluck="name", limit=0
    )


def _aday_cumlesi(ne: str, sayi: int) -> str | None:
    return f"Bu {ne} {sayi} açık adayı var. Önce adayı kapatın ya da silin." if sayi else None


def _kurum_engeli(d: Depo, h: Hedef) -> str | None:
    firsatlar = set(frappe.get_all("CRM Deal", filters={"organization": h.belge}, pluck="name", limit=0))
    engel = _bagli_firsat_engeli(d, firsatlar, "kurumun")
    if engel:
        return engel
    # Adayın kurumu serbest metindir. Yalnız bu projenin adayları sayılır. Veritabanı benzer adları seçer, son kararı `sade` verir.
    aranan = {sade(h.ad), sade(h.belge)} - {""}
    bulunan = {a["kod"]: a for ad in aranan for a in d._adaylari_oku({"organization": ("like", _benzer_ad(ad))})}
    acik = [a for a in bulunan.values() if a["durum"] not in ("kayip", "donustu") and sade(a["kurum_adi"]) in aranan]
    return _aday_cumlesi("kurumun", len(acik))


def _benzer_ad(sade_ad: str) -> str:
    """Sadeleşince bu metni veren her adı bulan süzgeç. Aradaki boşluk, noktalama ve şirket eki serbesttir.

    Veritabanı Türkçe harfleri `sade` gibi eşlemez. Bu yüzden Türkçe harfin ve “i” harfinin yerine her harf geçer.
    """
    return "%" + "%".join(harf if harf.isascii() and harf.isalnum() and harf != "i" else "_" for harf in sade_ad) + "%"


def _kisi_engeli(d: Depo, h: Hedef) -> str | None:
    firsatlar = set(frappe.get_all("CRM Contacts", filters={"parenttype": "CRM Deal", "contact": h.belge}, pluck="parent", limit=0))
    firsatlar |= set(frappe.get_all("CRM Deal", filters={"contact": h.belge}, pluck="name", limit=0))
    engel = _bagli_firsat_engeli(d, firsatlar, "kişinin")
    if engel:
        return engel
    adaylar = frappe.get_all(
        "Dynamic Link", filters={"parenttype": "Contact", "parent": h.belge, "link_doctype": "CRM Lead"}, pluck="link_name", limit=0
    )
    if adaylar:
        engel = _aday_cumlesi("kişinin", len(_acik_adaylar(d, {"name": ("in", adaylar)})))
    if not engel and frappe.db.get_value("Contact", h.belge, "user"):
        return MAGAZADA
    return engel


def _teklif_engeli(d: Depo, h: Hedef) -> str | None:
    if h.kayit["durum"] in ("kabul", "red"):
        return KARARLI
    if h.kayit["durum"] != "taslak" or frappe.db.exists("SP Eposta Gonderimi", {"teklif": h.kod, "durum": ("!=", "hata")}):
        return GONDERILDI
    if frappe.db.exists("SP CRM Teklif Baglantisi", {"teklif": h.kod, "ilk_acilma": ("is", "set")}):
        return ACILDI
    if h.kayit["baglanti"]:
        return BAGLANTI_ACIK
    return None


def _urun_engeli(d: Depo, h: Hedef) -> str | None:
    teklifler = set(frappe.get_all("SP CRM Teklif Kalemi", filters={"urun": h.belge}, pluck="parent", limit=0))
    if teklifler:
        return f"Bu ürün {len(teklifler)} teklifte kullanılıyor. Ürünü silmek yerine satıştan kaldırın."
    if frappe.db.exists("CRM Products", {"product_code": h.belge}):
        return "Bu ürün bir satış kaydında kullanılıyor. Ürünü silmek yerine satıştan kaldırın."
    return None


def _hakedis_engeli(h: Hedef) -> str | None:
    """Hakediş tabloları kaydı bağ alanıyla değil, düz metinle gösterir. Bu yüzden ayrıca bakılır."""
    if h.tablo == sd.FIRSAT and frappe.db.exists("SP HK Musteri", {"firsat": h.belge}):
        return HAKEDISTE
    if frappe.db.exists("SP HK Gelir Olayi", {"kaynak_turu": h.tablo, "kaynak_adi": str(h.belge)}):
        return HAKEDISTE
    return None


def _dis_engel(h: Hedef) -> str | None:
    tablo = sd.dis_bag(h.tablo, h.belge)
    if not tablo:
        return None
    if tablo in HAKEDIS_TABLOLARI:
        return HAKEDISTE
    return MAGAZADA if "Seller" in tablo or "Store" in tablo else BASKA_EKRANDA


# --- Önizleme ve silme -----------------------------------------------------------------


def _parcalar(h: Hedef, satirlar: list[dict]) -> list[dict]:
    """Kayıtla birlikte silinecek, kullanıcının ekranda gördüğü satırların sayısı."""
    kok = str(h.belge)

    def say(tablo: str, uyar=lambda d: True, alan: str = "reference_docname") -> int:
        return sum(1 for s in satirlar if s["tablo"] == tablo and str(s["d"].get(alan)) == kok and uyar(s["d"]))

    if h.tur in ANA_TURLER:
        sayilar = {
            "not": say("FCRM Note", lambda d: d.get("sp_kod")),
            "görev": say("CRM Task", lambda d: d.get("sp_kod") and d.get("status") != "Canceled"),
            "görüşme": say("SP CRM Hareket", _elle_yazilan_satir, "belge_adi"),
            "dosya": say("SP CRM Ek", alan="belge_adi"),
        }
    elif h.tur == "destek/talepler":
        sayilar = {
            "mesaj": say("Communication", lambda d: d.get("communication_type") == "Communication", "reference_name")
            + say("HD Ticket Comment", alan="reference_ticket"),
            "dosya": say("SP CRM Ek", alan="belge_adi"),
        }
    else:
        sayilar = {}
    sayilar["randevu"] = len(_acik_randevular(satirlar))
    return [{"ad": ad, "sayi": sayi} for ad, sayi in sayilar.items() if sayi]


def _acik_randevular(satirlar: list[dict]) -> list[dict]:
    """Kayıtla birlikte kapanacak müşteri randevularının görevleri. Randevu ekranda görev olarak da görünür."""
    return [s["d"] for s in satirlar if s["tablo"] == "CRM Task" and erpnext_randevu.acik_mi(s["d"])]


def _randevu_cumlesi(satirlar: list[dict]) -> str:
    """Randevu silinmez, kapanır. Aday dışındaki kayda taşınmış randevu geri almada yeniden açılmaz."""
    acik = _acik_randevular(satirlar)
    if not acik:
        return ""
    doner = all(erpnext_randevu.randevu_mu(g) for g in acik)
    return f" Müşteriyle verilen {len(acik)} randevu kapanacak. Kaydı geri alırsanız randevu yeniden {'açılır. Saat geçtiyse ya da dolduysa açılmaz' if doner else 'açılmaz'}."


def _bekleyen_eposta_cumlesi(satirlar: list[dict]) -> str:
    sayi = sum(1 for s in satirlar if s["tablo"] == eposta_sonucu.TABLO and s["d"]["durum"] == "kuyrukta")
    return f" Sırada bekleyen {sayi} e-posta gitmeyecek." if sayi else ""


def _elle_yazilan_satir(s: dict) -> bool:
    """Ham hareket satırı elle yazılmış bir görüşme mi? Kural `kayitlar.elle_yazildi_mi` ile aynıdır."""
    return elle_yazildi_mi({**s, "posta": s.get("posta_yonu")})


def _sirala(parcalar: list[dict]) -> str:
    """Örnek: “2 not, 1 görev ve 1 dosya”."""
    *ilkler, son = [f"{p['sayi']} {p['ad']}" for p in parcalar]
    return f"{', '.join(ilkler)} ve {son}" if ilkler else son


@_hazirsa
def onizle(b: Baglam, tur: str, kod: str) -> dict:
    """`GET crm/{tur}/{kod}/silme-onizleme`. Hiçbir şey yazmaz."""
    yazma_izni(b, "kayit")
    d = Depo(b)
    h = hedef_bul(d, tur, kod)
    engel = yetki_engeli(b, h) or silme_engeli(d, h)
    satirlar = sd.topla(h.tablo, h.belge) if tur in ANA_TURLER or tur in ("destek/talepler", "gorevler") else []
    parcalar = _parcalar(h, satirlar)
    silinecek = [p for p in parcalar if p["ad"] != "randevu"]
    ek = _randevu_cumlesi(satirlar) + _bekleyen_eposta_cumlesi(satirlar)
    if engel:
        cumle = f"“{h.ad}” silinemez."
    elif silinecek:
        cumle = f"“{h.ad}” ve ona bağlı {_sirala(silinecek)} silinecek.{ek}"
    else:
        cumle = f"“{h.ad}” silinecek.{ek}"
    return {"silinebilir": engel is None, "engel": engel, "birlikte_silinecekler": parcalar, "cumle": cumle}


@_hazirsa
def sil(b: Baglam, tur: str, kod: str, surum: str | None) -> dict:
    """`DELETE crm/{tur}/{kod}?surum=`. Kaydı ve ona bağlı her şeyi siler."""
    yazma_izni(b, "kendi-sil" if tur in KENDI_TURLERI else "sil")
    h = hedef_bul(Depo(b), tur, kod)
    yetki = yetki_engeli(b, h)
    if yetki:
        raise ApiHatasi(403, "silemez", yetki)
    return _kilitle_ve_sil(b, h, surum)


def not_sil(b: Baglam, kod: str, surum: str | None) -> dict | None:
    """`DELETE crm/notlar/{kod}`. Hızlı kayıt ekranı sürüm göndermez, o ekran yalnız az önce yazdığı notu geri alır.

    Silinen kayıt tablosu kurulmadıysa hızlı kayıt eskisi gibi çalışır. O not saklanmaz ve yanıtın gövdesi yoktur.
    """
    if surum is None and not sd.hazir():
        return _bugunku_notu_geri_al(b, kod)
    sd.hazir_olmali()
    yazma_izni(b, "kendi-sil")
    h = hedef_bul(Depo(b), "notlar", kod)
    if yetki_engeli(b, h):
        raise ApiHatasi(403, "silemez", BASKASININ)
    return _kilitle_ve_sil(b, h, h.surum if surum is None else surum)


def _bugunku_notu_geri_al(b: Baglam, kod: str) -> None:
    """Kişi yalnız kendi yazdığı bugünkü notu geri alır."""
    yazma_izni(b, "kayit")
    d = Depo(b)
    h = hedef_bul(d, "notlar", kod)
    if h.yapan != b.kullanici:
        raise ApiHatasi(403, "not-baskasinin", "Yalnız kendi yazdığınız notu geri alabilirsiniz.")
    if h.kayit["tarih"] not in (frappe.utils.nowdate(), d.bugun):
        raise ApiHatasi(409, "not-eski", "Bu not bugün yazılmadı. Yalnız bugünkü notu geri alabilirsiniz.")
    # Notu kişinin kendisi yazdı ve yazma izni yukarıda denetlendi. Frappe satış rolüne not silme izni vermez.
    frappe.delete_doc("FCRM Note", h.belge, ignore_permissions=True)
    denetim_yaz(b, "silme", f"“{h.ust['ad']}” kaydındaki kendi notunu geri aldı.", h.ust, eski_eylem="kayit-degisikligi")


@_hazirsa
def gorusme_sil(b: Baglam, kod: str, surum: str | None) -> dict:
    yazma_izni(b, "kendi-sil")
    h = hedef_bul(Depo(b), "hareketler", kod)
    if not elle_yazildi_mi(h.kayit):
        raise sistem_olayi()
    if yetki_engeli(b, h):
        raise ApiHatasi(403, "silemez", BASKASININ)
    return _kilitle_ve_sil(b, h, surum)


def sistem_olayi() -> ApiHatasi:
    return ApiHatasi(409, "sistem-olayi", "Bu satırı sistem yazdı. Sistemin yazdığı satır değişmez ve silinmez.")


@_hazirsa
def ozel_alan_sil(b: Baglam, anahtar: str) -> dict:
    """`DELETE crm/ozel-alanlar/{anahtar}`. Yalnız kapalı ve hiçbir kayıtta dolu olmayan alan silinir."""
    sahip_baglami(b)
    h = hedef_bul(Depo(b), "ozel-alanlar", anahtar)
    return _kilitle_ve_sil(b, h, h.surum)


def _ozel_alan_engeli(h: Hedef, satir: dict) -> None:
    if satir["etkin"]:
        raise ApiHatasi(409, "alan-acik", "Bu alan açık. Önce alanı kapatın.")
    # Sistem işi: yalnız dolu kayıtların sayısı okunur. Sabit ad harf, rakam ve alt çizgiden oluşur.
    dolu = 0
    for ham in frappe.db.sql_list(
        f"select sp_ozel from `tab{TABLOLAR[h.kayit['hedef']]}` where sp_ozel like %s", (f'%"{h.kod}"%',)
    ):
        dolu += h.kod in ozel_alan.degerleri_oku(ham)
    if dolu:
        raise ApiHatasi(409, "alan-dolu", f"Bu alan {dolu} kayıtta dolu. Alan silinirse bilgi kaybolur. Alanı kapalı bırakın.")


def _kilitle_ve_sil(b: Baglam, h: Hedef, surum: str | None) -> dict:
    satir = sd.kilitle(h.tablo, h.belge)
    # Kayıt, ilk okumadan sonra silindiyse ya da değiştiyse istek eski kaydı görmüştür.
    degisti = not satir or str(satir["modified"]) != h.surum
    if not degisti:
        if h.tur == "ozel-alanlar":
            _ozel_alan_engeli(h, satir)
        # Kayıt kilitlidir. Kural, kilitten sonra okunan kayda göre işler.
        d = Depo(b)
        engel = silme_engeli(d, hedef_bul(d, h.tur, h.kod))
        if engel:
            raise ApiHatasi(409, "silinemez", engel)
    if degisti or surum != h.surum:
        raise surum_eski()
    _gonderim_surerken_durdur(h)
    sd.islemi_baslat()
    silinen_kod = sd.sakla(
        {
            "tur": h.tur,
            "kod": h.kod,
            "ad": (h.listedeki_ad or h.ad)[:255],
            "proje": b.proje,
            "tablo": h.tablo,
            "belge_adi": str(h.belge),
            "silen": b.kullanici,
            "silen_adi": b.ad,
            "zaman": simdi(),
        }
    )
    sd.sil(silinen_kod, sd.tazele(sd.topla(h.tablo, h.belge)))
    _denetle(b, h.tur, h.ad, h.kod, h.ust, "sildi")
    sd.islemi_dogrula()
    return {"silinen_kod": silinen_kod, "tur": h.tur, "ad": h.ad, "cumle": f"“{h.ad}” silindi."}


def _gonderim_surerken_durdur(h: Hedef) -> None:
    """E-postayı şu anda gönderen iş gönderim satırını kilitli tutar. O iş beklenmez, kullanıcı yeniden dener."""
    suren = {"belge_turu": h.tablo, "belge_adi": str(h.belge), "durum": "kuyrukta"}
    try:
        frappe.db.get_values(eposta_sonucu.TABLO, suren, "name", for_update=True, wait=False)
    except (frappe.QueryTimeoutError, frappe.QueryDeadlockError) as hata:
        raise ApiHatasi(409, "gonderim-suruyor", "Bu kaydın e-postası şu anda gidiyor. Biraz sonra yeniden deneyin.") from hata


def _denetle(b: Baglam, tur: str, ad: str, kod: str, ust: dict | None, yapilan: str) -> None:
    if tur in ("notlar", "hareketler"):
        # Silme satırı yazının metnini taşımaz. Metin yalnız yazı düzeltilirken yazılır: `yazi_duzeltme.py`.
        ne = "notu" if tur == "notlar" else "görüşmeyi"
        ust = ust or {"kod": kod, "ad": ""}
        denetim_yaz(b, "silme", f"“{ust['ad']}” kaydındaki {ne} {yapilan}.", ust, eski_eylem="kayit-degisikligi")
        return
    eski_eylem = "ayar" if tur in ("urunler", "ozel-alanlar") else "kayit-degisikligi"
    tur_adi = kucuk(TUR_ADLARI[tur])
    denetim_yaz(b, "silme", f"“{ad}” adlı {tur_adi} kaydını {yapilan}.", {"kod": kod, "ad": ad}, eski_eylem=eski_eylem)


# --- Silinenler ve geri alma -----------------------------------------------------------


def _gorunen_turler(b: Baglam) -> list[str]:
    """Özel alan bir ayardır. Ayarları yalnız işletme sahibi görür."""
    return [t for t in TUR_ADLARI if t != "ozel-alanlar" or izinler(b)["ayar_yonetebilir"]]


@_hazirsa
def silinenler(b: Baglam, tur: str | None = None, sayfa: str | None = None) -> dict:
    """`GET crm/silinenler`. Projenin geri alınmamış kayıtları, yeniden eskiye."""
    izin_gerekli(b, "silinenleri_gorebilir")
    if tur is not None and tur not in TUR_ADLARI:
        raise ApiHatasi(400, "tur-gecersiz", "Listeden bir tür seçin.")
    gorunen = _gorunen_turler(b)
    # Sistem işi: tablo iç tablodur. Kapsamı oturumun projesi ve yukarıdaki izin kurar.
    # Verisi boş satır geri alınamaz. Kullanıcının yapabileceği bir iş yoktur, bu yüzden listeye girmez.
    suzgec = {"geri_alindi": 0, "veri": ("is", "set"), "proje": b.proje or "", "tur": ("in", [t for t in gorunen if tur in (None, t)] or [""])}
    no = int(sayfa) if isinstance(sayfa, str) and sayfa.isascii() and sayfa.isdigit() and 0 < int(sayfa) < 1_000_000 else 1
    satirlar = frappe.get_all(
        sd.TABLO,
        filters=suzgec,
        fields=["name", "tur", "kod", "ad", "silen_adi", "zaman", "tablo", "belge_adi", "veri"],
        order_by="zaman desc, creation desc, name desc",
        limit_start=(no - 1) * SAYFA_BOYUTU,
        limit_page_length=SAYFA_BOYUTU,
    )
    sonuc = []
    # Bütün satırlar aynı depoyu kullanır. Kurumlar bir kez okunur.
    d = Depo(b)
    for s in satirlar:
        engel = _geri_engeli(d, s, sd.veriyi_oku(s.veri))[0]
        sonuc.append(
            {
                "silinen_kod": s.name,
                "tur": s.tur,
                "tur_adi": TUR_ADLARI[s.tur],
                "ad": s.ad,
                "silen_adi": s.silen_adi,
                "silinme_zamani": zaman_metni(s.zaman),
                "geri_alinabilir": engel is None,
                "engel": engel,
            }
        )
    return {"satirlar": sonuc, "toplam": frappe.db.count(sd.TABLO, suzgec)}


def _geri_engeli(d: Depo, s, veri: dict) -> tuple[str | None, list[dict]]:
    """Kaydın neden geri gelemediği ve artık bulunmayan bağları. Kaydın yeni adı veriye yazılır."""
    if not veri:
        return ZATEN_GERI_ALINDI, []
    kayiplar = sd.kayip_baglar(veri)
    for k in kayiplar:
        if not k["zorunlu"]:
            continue
        copte = frappe.db.exists(sd.TABLO, {"tablo": k["tablo"], "geri_alindi": 0, **({"kod": k["kod"]} if k["kod"] else {"belge_adi": k["ad"]})})
        if copte:
            return f"Bağlı olduğu “{k['gorunen']}” kaydı da silindi. Önce o kaydı geri alın.", kayiplar
        return f"Bağlı olduğu “{k['gorunen']}” kaydı artık yok. Bu kayıt geri alınamaz.", kayiplar
    return _ad_engeli(d, s, veri), kayiplar


def _ad_engeli(d: Depo, s, veri: dict) -> str | None:
    """Kayıt silindikten sonra aynı adla yeni kayıt açıldıysa eskisi geri gelemez."""
    kok = veri["satirlar"][0]["d"]
    # Aynı adlı kurum görülemiyorsa varlığı söylenmez. Eski kurum kodlu adla döner: `geri_al`.
    if s.tur == "kurumlar" and d.adindan(sd.KURUM, kok["name"]):
        return "Bu adla yeni bir kurum açıldı. Önce yeni kurumun adını değiştirin ya da yeni kurumu silin."
    if s.tur == "urunler" and any(kucuk(u["ad"]) == kucuk(s.ad) for u in urun.urunler(d.b.proje)):
        return "Bu adla yeni bir ürün açıldı. Önce yeni ürünün adını değiştirin."
    if s.tur == "ozel-alanlar" and any(
        t["hedef"] == (kok.get("hedef") or "aday") and kucuk(t["etiket"]) == kucuk(s.ad) for t in ozel_alan.tanimlar(d.b.proje)
    ):
        return "Bu adla yeni bir alan açıldı. Önce yeni alanın adını değiştirin."
    if kok.get("sp_kod") and frappe.db.exists(s.tablo, {"sp_kod": kok["sp_kod"]}):
        return ZATEN_GERI_ALINDI
    return None


def _silinen_bul(b: Baglam, silinen_kod: str):
    """Silinen kaydı bulur. Kullanıcının göremediği satır 404 verir. Yanıt satırın varlığını söylemez."""
    alanlar = ["name", "tur", "silen", "proje", "veri", "geri_alindi"]
    s = frappe.db.get_value(sd.TABLO, {"name": silinen_kod}, alanlar, as_dict=True)
    if not s or s.name != silinen_kod or (s.proje or "") != (b.proje or ""):
        raise kayit_yok()
    if izinler(b)["silinenleri_gorebilir"]:
        if s.tur not in _gorunen_turler(b):
            raise kayit_yok()
        return s
    # Ortak yalnız kendi sildiğini geri alır. Kayıt bu arada başkasına geçtiyse artık göremez.
    if s.silen != b.kullanici or s.tur not in KENDI_TURLERI or not _ustu_gorunur(b, s):
        raise kayit_yok()
    return s


def _ustu_gorunur(b: Baglam, s) -> bool:
    ust = _ust_bag(sd.veriyi_oku(s.veri))
    # Geri alınmış satırın verisi boştur. Kişi kendi işinin sonucunu 409 yanıtıyla öğrenir.
    return s.geri_alindi == 1 or bool(ust and Depo(b).adindan(*ust))


def _ust_bag(veri: dict) -> tuple[str, str] | None:
    """Notun, görevin ya da görüşmenin bağlı olduğu kayıt. Adı değişen kayıt kodundan bulunur."""
    if not veri:
        return None
    d = veri["satirlar"][0]["d"]
    tablo, ad = (d.get("reference_doctype") or d.get("belge_turu")), (d.get("reference_docname") or d.get("belge_adi"))
    if tablo not in KAYIT_TURLERI or not ad:
        return None
    kod = veri["dis"].get(tablo, {}).get(str(ad), {}).get("kod")
    bugunku = sd.bugunku_ad(tablo, ad, kod)
    return (tablo, bugunku) if bugunku else None


@_hazirsa
def geri_al(b: Baglam, silinen_kod: str) -> dict:
    """`POST crm/silinenler/{silinen_kod}/geri-al`. Kaydı ve onunla silinenleri aynı kodla geri getirir."""
    yazma_izni(b, "kendi-sil")
    _silinen_bul(b, silinen_kod)
    kilitli = sd.kilitle(sd.TABLO, silinen_kod)
    if not kilitli:
        raise kayit_yok()
    s = frappe._dict(kilitli)
    if s.geri_alindi:
        raise ApiHatasi(409, "geri-alinamaz", ZATEN_GERI_ALINDI)
    veri = sd.veriyi_oku(s.veri)
    sd.dislari_kilitle(veri)
    engel, kayiplar = _geri_engeli(Depo(b), s, veri)
    if engel:
        raise ApiHatasi(409, "geri-alinamaz", engel)
    kok = veri["satirlar"][0]["d"]
    eski_ad = None
    if s.tur == "kisiler" and frappe.db.exists(sd.KISI, kok["name"]):
        # Kişinin Frappe adı yazdığı addan gelir. Aynı adla yeni kişi açıldıysa eski kişi kodlu adla döner.
        sd.adi_degistir(veri, sd.KISI, kok["name"], f"{kok['name']}-{s.kod}")
    if s.tur == "kurumlar" and frappe.db.exists(sd.KURUM, kok["name"]):
        # Aynı ad, kullanıcının göremediği bir kurumdadır. Kurum adı sitede tektir, eski kurum kodlu adla döner.
        eski_ad, yeni_ad = kok["name"], sorumlu_ekli_ad(kok["name"], s.kod)
        sd.adi_degistir(veri, sd.KURUM, eski_ad, yeni_ad)
        kok["organization_name"] = yeni_ad
    ust = _ust_bag(veri)
    acilmayan = _acilmayan_randevular(veri)
    sd.islemi_baslat()
    try:
        yazilan = sd.geri_yaz(veri, kayiplar)
    except Exception as hata:
        if not frappe.db.is_duplicate_entry(hata):
            raise
        # İşlem bütünüyle geri alınır. Kayıt silinenler listesinde kalır.
        raise ApiHatasi(409, "geri-alinamaz", "Bu kaydın yerine yeni bir kayıt açılmış. Yöneticinize haber verin.") from hata
    if eski_ad:
        sd.kisileri_tasi(veri, eski_ad, kok["name"])
    _kancalari_calistir(veri)
    # Arşivdeki kopya boşalmadan önce kaydın ve bütün satırlarının tabloda durduğu denetlenir.
    sd.geleni_dogrula(yazilan)
    # Sistem işi: satır iç tablodadır. Silinen kişisel veri kaydına döndü, ikinci kopyası durmaz.
    # `ad` kişinin adını ya da notun başını taşır. O da boşalır.
    frappe.db.set_value(
        sd.TABLO,
        silinen_kod,
        {"geri_alindi": 1, "geri_alan": b.kullanici, "geri_alma_zamani": simdi(), "veri": None, "dosyalar": None, "ad": None},
        update_modified=False,
    )
    _denetle(b, s.tur, s.ad, s.kod, _ust_kaydi(ust), "geri aldı")
    sd.islemi_dogrula()
    cumle = f"“{s.ad}” geri alındı." + (RANDEVU_ACILMADI.format(acilmayan) if acilmayan else "")
    return {"tur": s.tur, "kod": s.kod, "cumle": cumle}


def _acilmayan_randevular(veri: dict) -> int:
    """Saati geçen ya da bu arada dolan randevuların görevini iptal eder. İptal edilen görevin sayısını döner.

    Görev açık dönseydi temsilcinin aynı saatte iki müşterisi olurdu.
    """
    kok, sayi = veri["satirlar"][0], 0
    for s in veri["satirlar"]:
        g = s["d"]
        if s["tablo"] != "CRM Task" or g.get("status") in ("Done", "Canceled") or not erpnext_randevu.randevu_mu(g):
            continue
        an = frappe.utils.get_datetime(g["due_date"])
        # Aday bu kayıtla geliyorsa sorumlusu da oradadır. Yalnız görev geliyorsa aday yerindedir.
        aday = g["reference_docname"]
        sahip = kok["d"]["lead_owner"] if kok["tablo"] == sd.ADAY else frappe.db.get_value(sd.ADAY, aday, "lead_owner")
        if an < simdi() or (sahip and randevu.saat_dolu_mu(sahip, an)):
            g["status"] = "Canceled"
            sayi += 1
    return sayi


def _ust_kaydi(ust: tuple[str, str] | None) -> dict | None:
    if not ust:
        return None
    kod, ad = sd.kod_ve_ad(*ust)
    return {"kod": kod, "ad": ad}


def _kancalari_calistir(veri: dict) -> None:
    """Geri gelen görev takvime, kişi rehbere yeniden yazılır. Hakediş, bildirim ve sohbet yeniden çalışmaz."""
    for s in veri["satirlar"]:
        if s["tablo"] == "CRM Task":
            gorev = frappe.get_doc("CRM Task", s["d"]["name"])
            baglanti.gorev_degisti(gorev)
            erpnext_randevu.randevuyu_yaz(gorev)
        elif s["tablo"] == sd.KISI:
            rehber.kisi_degisti(frappe.get_doc(sd.KISI, s["d"]["name"]))
        elif s["tablo"] == sd.KURUM:
            # tradehub_core kurumun yetki bağını bu kancayla kurar. Kurumun kendi `after_insert` işi çalışmaz:
            # o iş kurumun web sitesinden bilgi toplar ve geri gelen kaydı değiştirirdi.
            kurum = frappe.get_doc(sd.KURUM, s["d"]["name"])
            for kanca in frappe.get_doc_hooks().get(sd.KURUM, {}).get("after_insert", []):
                frappe.get_attr(kanca)(kurum, "after_insert")
