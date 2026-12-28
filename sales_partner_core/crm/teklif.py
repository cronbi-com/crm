"""CRM teklif uçları: teklif hesabı, teklif kaydı ve durumu. Ürün kataloğu `urun.py` dosyasındadır.

İskontoyu, KDV'yi, kur çevrimini ve toplamları sunucu hesaplar. Ön yüz yalnız gösterir.
Hesap kuruş cinsinden tam sayıyla yapılır. Yarım kuruş her zaman yukarı yuvarlanır.
Yetki kuralı fırsatla aynıdır: ortak yalnız kendi fırsatının teklifini görür.

Ürünler Frappe CRM'in `CRM Product` tablosundadır. Fiyatlar Türk lirasıdır ve KDV hariçtir.
Teklif `SP CRM Teklif` tablosundadır. Teklif, hazırlandığı andaki fiyatı, KDV'yi ve kuru saklar.
Kalem ürünün o günkü adını ve özelliklerini de saklar. Ürün sonradan değişirse kayıtlı teklif değişmez.
Kurlar `SP CRM Kur` tablosundan okunur. Bu tabloyu yönetici doldurur.
"""

import math
import re

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok
from sales_partner_core.crm import bildirim, denetim, eposta_sonucu, teklif_karari
from sales_partner_core.crm.depo import Depo, gun
from sales_partner_core.crm.kayitlar import acik_mi, gorunen_ad, hareket_yaz, nesne, surum_eski
from sales_partner_core.crm.sabitler import OKUMA_SINIRI, PARA_BIRIMLERI, TEKLIF_DURUM_ADLARI, TEKLIF_GECISLERI
from sales_partner_core.crm.teklif_baglantisi import _disari, gecerli_baglantilar
from sales_partner_core.crm.urun import _sayi, acik_urunler, ozellik_listesi
from sales_partner_core.crm.yetki import yazma_izni

TARIH = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def firsat_kapali() -> ApiHatasi:
    return ApiHatasi(409, "firsat-kapali", "Bu fırsat kapandı. Kapalı fırsata teklif hazırlanmaz.")


def yuvarla(deger: float) -> int:
    """En yakın tam sayıya yuvarlar. Yarım değer yukarı yuvarlanır."""
    return math.floor(deger + 0.5)


def on_binde(oran: float) -> int:
    """Oranı on binde bire çevirir. Böylece hesap tam sayıyla yapılır."""
    return yuvarla(oran * 10_000)


def kur_bul(proje: str | None, para_birimi: str) -> float:
    """Bir birimin Türk lirası karşılığı. Kur projeye aittir: her proje kendi kurunu kullanır."""
    if para_birimi == "TRY":
        return 1.0
    # `SP CRM Kur` iç tablodur. Yanıta yalnız hesabın sonucu çıkar. Süzgeç çağıranın projesidir.
    kur = frappe.db.get_value("SP CRM Kur", {"proje": proje, "para_birimi": para_birimi}, "kur") if proje else None
    if not kur or kur <= 0:
        raise ApiHatasi(409, "kur-yok", "Bu para biriminin kuru kayıtlı değil. Yöneticinize haber verin.")
    return float(kur)


def hesapla(kalemler: list[dict], para_birimi: str, kur: float) -> dict:
    """Kalemlerin ve teklifin tutarlarını hesaplar. Her tutar kuruşa yuvarlanır."""
    satirlar = []
    for k in kalemler:
        birim = yuvarla((k["birim_fiyat"] / kur) * 100)
        ara = birim * k["miktar"]
        iskonto = yuvarla((ara * on_binde(k["iskonto_orani"])) / 10_000)
        kdv = yuvarla(((ara - iskonto) * on_binde(k["kdv_orani"])) / 10_000)
        satirlar.append({"k": k, "birim": birim, "ara": ara, "iskonto": iskonto, "kdv": kdv, "toplam": ara - iskonto + kdv})

    def topla(alan: str) -> float:
        return sum(s[alan] for s in satirlar) / 100

    return {
        "para_birimi": para_birimi,
        "kalemler": [
            {
                "urun_kodu": s["k"]["urun_kodu"],
                "urun_adi": s["k"]["urun_adi"],
                "ozellikler": list(s["k"].get("ozellikler") or []),
                "miktar": s["k"]["miktar"],
                "birim_fiyat": s["birim"] / 100,
                "iskonto_orani": s["k"]["iskonto_orani"],
                "ara_toplam": s["ara"] / 100,
                "iskonto_tutari": s["iskonto"] / 100,
                "kdv_orani": s["k"]["kdv_orani"],
                "kdv_tutari": s["kdv"] / 100,
                "toplam": s["toplam"] / 100,
            }
            for s in satirlar
        ],
        "ara_toplam": topla("ara"),
        "iskonto_tutari": topla("iskonto"),
        "kdv_tutari": topla("kdv"),
        "genel_toplam": topla("toplam"),
    }


def dogrula(proje: str | None, alanlar) -> dict:
    """Teklif formunun değerlerini doğrular. Kalem listesi iç içe olduğu için ayrı doğrulanır.

    Kalemin ürünü çağıranın projesinin kataloğunda aranır. Başka projenin ürün kodu bilinmeyen kod sayılır.
    """

    def hata(mesaj: str) -> ApiHatasi:
        return ApiHatasi(400, "alan-gecersiz", mesaj)

    a = nesne(alanlar)
    para_birimi = a.get("para_birimi")
    if para_birimi not in PARA_BIRIMLERI:
        raise hata("Para birimini seçin.")
    gecerlilik = a.get("gecerlilik_tarihi")
    gecerlilik_var = gecerlilik not in (None, "")
    if gecerlilik_var and (not isinstance(gecerlilik, str) or not TARIH.match(gecerlilik)):
        raise hata("Geçerlilik gününü düzeltin.")
    if not isinstance(a.get("kalemler"), list) or not a["kalemler"]:
        raise hata("En az bir kalem ekleyin.")
    # Kapalı ürün yeni teklifte seçilemez.
    katalog = {u["kod"]: u for u in acik_urunler(proje)}
    kalemler = []
    for ham in a["kalemler"]:
        k = nesne(ham)
        urun = katalog.get(k.get("urun_kodu")) if isinstance(k.get("urun_kodu"), str) else None
        if not urun:
            raise hata("Her kalemde ürünü listeden seçin.")
        miktar = k.get("miktar")
        if isinstance(miktar, bool) or not isinstance(miktar, int | float) or miktar != int(miktar) or miktar < 1:
            raise hata("Miktar en az 1 olmalı.")
        iskonto = k.get("iskonto_yuzdesi", 0)
        iskonto = 0 if iskonto is None else iskonto
        if (
            isinstance(iskonto, bool)
            or not isinstance(iskonto, int | float)
            or not math.isfinite(iskonto)
            or iskonto < 0
            or iskonto > 100
        ):
            raise hata("İskonto yüzdesi 0 ile 100 arasında olmalı.")
        kalemler.append(
            {
                "urun_kodu": urun["kod"],
                "urun_adi": urun["ad"],
                "miktar": int(miktar),
                "birim_fiyat": urun["birim_fiyat"],
                "iskonto_yuzdesi": iskonto,
                "iskonto_orani": iskonto / 100,
                "kdv_orani": urun["kdv_orani"],
                "ozellikler": list(urun["ozellikler"]),
            }
        )
    return {"para_birimi": para_birimi, "gecerlilik": gecerlilik if gecerlilik_var else None, "kalemler": kalemler}


def kalemleri_oku(teklifler: list[str]) -> dict[str, list[dict]]:
    """Tekliflerin kalemleri. `teklif adı -> kalemler` döner. Çağıran, teklifleri görme kuralından geçirmiştir."""
    kalemler: dict[str, list[dict]] = {}
    for k in frappe.get_all(
        "SP CRM Teklif Kalemi",
        filters={"parenttype": "SP CRM Teklif", "parent": ("in", teklifler)},
        fields=["parent", "urun", "urun_adi", "miktar", "birim_fiyat", "iskonto_yuzdesi", "kdv_yuzdesi", "ozellikler"],
        order_by="parent asc, idx asc",
        limit=OKUMA_SINIRI * 5,
    ):
        kalemler.setdefault(k.parent, []).append(
            {
                "urun_kodu": k.urun,
                "urun_adi": k.urun_adi,
                "miktar": int(k.miktar or 0),
                "birim_fiyat": float(k.birim_fiyat or 0),
                "iskonto_orani": float(k.iskonto_yuzdesi or 0) / 100,
                "kdv_orani": float(k.kdv_yuzdesi or 0) / 100,
                "ozellikler": ozellik_listesi(k.ozellikler),
            }
        )
    return kalemler


def form_degerleri(s, kalemler: list[dict], acik: set[str], bugun: str) -> dict:
    """Teklifi düzenleme ve kopyalama formunun ilk değerleri.

    Kapanan ürün yeni teklifte seçilemez. O kalemin ürünü boş gelir, miktarı ve iskontosu kalır.
    Geçmiş bir geçerlilik günü de boş gelir.
    """
    gecerlilik = gun(s.gecerlilik_tarihi)
    return {
        "para_birimi": s.para_birimi,
        "gecerlilik_tarihi": gecerlilik if gecerlilik and gecerlilik >= bugun else None,
        "kalemler": [
            {
                **({"urun_kodu": k["urun_kodu"]} if k["urun_kodu"] in acik else {}),
                "miktar": k["miktar"],
                "iskonto_yuzdesi": _sayi(on_binde(k["iskonto_orani"]) / 100),
            }
            for k in kalemler
        ],
    }


def firsat_onerisi(s, firsat: dict, acik: bool, hesap: dict) -> dict | None:
    """Kabul edilen teklifin fırsata önerdiği tutar. Fırsatı kullanıcı onay verince `teklif_islemleri` değiştirir.

    Fırsatın tutarı KDV hariç liradır. Hakediş de bu tutardan hesaplanır. Bu yüzden teklifin KDV'si eklenmez.
    """
    if s.durum != "kabul" or not acik:
        return None
    haric = hesap["ara_toplam"] - hesap["iskonto_tutari"]
    return {
        "firsat_surumu": firsat["surum"],
        "firsat_tutari": firsat["tutar"],
        "yeni_tutar": yuvarla(haric * float(s.kur or 1) * 100) / 100,
    }


def _teklifler(d: Depo, suzgec: dict | None = None) -> list[dict]:
    """Görülebilen fırsatların teklifleri."""
    firsatlar = {f["_ad"]: f for f in d.firsatlar}
    if not firsatlar:
        return []
    # `SP CRM Teklif` iç tablodur. Kullanıcıların bu tabloda izni yoktur.
    # Yetki teklifin fırsatından gelir. Süzgeç yalnız kullanıcının görebildiği fırsatları taşır.
    satirlar = frappe.get_all(
        "SP CRM Teklif",
        filters={"firsat": ("in", list(firsatlar)), **(suzgec or {})},
        fields=["name", "firsat", "durum", "para_birimi", "kur", "olusturma_tarihi", "gecerlilik_tarihi", "kaynak_teklif", "modified"],
        order_by="olusturma_tarihi desc, name desc",
        limit=OKUMA_SINIRI,
    )
    if not satirlar:
        return []
    kalemler = kalemleri_oku([s.name for s in satirlar])
    baglantilar = gecerli_baglantilar([s.name for s in satirlar], d.b.proje)
    kararlar = teklif_karari.karar_bilgileri(d, satirlar, {ad for ad, f in firsatlar.items() if not acik_mi(d, f)})
    gonderimler = eposta_sonucu.tekliflerin_gonderimleri(list({s.firsat for s in satirlar}), [s.name for s in satirlar])
    acik_urun_kodlari = {u["kod"] for u in acik_urunler(d.b.proje)}
    sonuc = []
    for s in satirlar:
        firsat = firsatlar[s.firsat]
        firsat_acik = acik_mi(d, firsat)
        satir_kalemleri = kalemler.get(s.name, [])
        hesap = hesapla(satir_kalemleri, s.para_birimi, float(s.kur or 1))
        baglanti = baglantilar.get(s.name)
        sonuc.append(
            {
                "kod": s.name,
                "firsat_kodu": firsat["kod"],
                "firsat_adi": firsat["ad"],
                "kurum_adi": gorunen_ad(d, "kurum", firsat["kurum_kodu"]) or "",
                "durum": s.durum,
                "durum_adi": TEKLIF_DURUM_ADLARI[s.durum],
                "sonraki_durumlar": list(TEKLIF_GECISLERI[s.durum]),
                "olusturma_tarihi": gun(s.olusturma_tarihi),
                "gecerlilik_tarihi": gun(s.gecerlilik_tarihi),
                **hesap,
                "firsat_acik": firsat_acik,
                "kaynak_teklif": s.kaynak_teklif or None,
                "form_degerleri": form_degerleri(s, satir_kalemleri, acik_urun_kodlari, d.bugun),
                "firsat_onerisi": firsat_onerisi(s, firsat, firsat_acik, hesap),
                # Teklifin geçerli web bağlantısı. İptal edilen ve süresi dolan bağlantıda boştur.
                "baglanti": _disari(baglanti) if baglanti else None,
                # Teklifin son e-postasının gerçek sonucu. E-posta hiç hazırlanmadıysa boştur.
                "eposta_gonderimi": gonderimler.get(s.name),
                # Yanlış kararın kim tarafından, hangi koşulda düzeltileceği ve kararların geçmişi.
                **kararlar[s.name],
                "surum": str(s.modified),
            }
        )
    return sonuc


def teklif_kodlari(d: Depo) -> list[tuple[str, dict]]:
    """Görülebilen tekliflerin kodu ve fırsatı. Arama bu listeyi kullanır."""
    firsatlar = {f["_ad"]: f for f in d.firsatlar}
    if not firsatlar:
        return []
    # İç tablo. Süzgeç yalnız kullanıcının görebildiği fırsatları taşır.
    satirlar = frappe.get_all(
        "SP CRM Teklif",
        filters={"firsat": ("in", list(firsatlar))},
        fields=["name", "firsat"],
        order_by="name asc",
        limit=OKUMA_SINIRI,
    )
    return [(s.name, firsatlar[s.firsat]) for s in satirlar]


def teklif_listesi(b: Baglam, firsat_kodu: str | None) -> dict:
    d = Depo(b)
    teklifler = _teklifler(d)
    if firsat_kodu is not None:
        teklifler = [t for t in teklifler if t["firsat_kodu"] == firsat_kodu]
    return {"teklifler": teklifler}


def _teklif(d: Depo, kod: str) -> dict:
    bulunan = _teklifler(d, {"name": kod})
    if not bulunan:
        raise kayit_yok()
    return bulunan[0]


def teklif_bul(d: Depo, kod) -> dict | None:
    """Görülebilen teklif. Teklif yoksa ya da fırsatı görülemiyorsa `None` döner."""
    bulunan = _teklifler(d, {"name": kod}) if isinstance(kod, str) and kod else []
    return bulunan[0] if bulunan else None


def teklif_getir(b: Baglam, kod: str) -> dict:
    from sales_partner_core.crm import eposta

    d = Depo(b)
    teklif = _teklif(d, kod)
    if eposta.bekleyenleri_isle("firsat", d.bul("firsat", teklif["firsat_kodu"])["_ad"]):
        # Frappe `GET` isteğinin yazdıklarını bu bayrak olmadan geri alır.
        frappe.local.flags.commit = True
        teklif = _teklif(Depo(b), kod)
    return teklif


def _acik_firsat(d: Depo, govde: dict) -> dict:
    firsat = d.bul("firsat", govde.get("firsat_kodu"))
    if not firsat:
        raise kayit_yok()
    if not acik_mi(d, firsat):
        raise firsat_kapali()
    return firsat


def teklif_onizle(b: Baglam, govde) -> dict:
    govde = nesne(govde)
    d = Depo(b)
    _acik_firsat(d, govde)
    sonuc = dogrula(b.proje, govde.get("alanlar"))
    return hesapla(sonuc["kalemler"], sonuc["para_birimi"], kur_bul(b.proje, sonuc["para_birimi"]))


def kalem_satirlari(kalemler: list[dict]) -> list[dict]:
    """Doğrulanan kalemlerin `SP CRM Teklif Kalemi` satırları. Ürünün o günkü adı, fiyatı ve özellikleri yazılır."""
    return [
        {
            "urun": k["urun_kodu"],
            "urun_adi": k["urun_adi"],
            "miktar": k["miktar"],
            "birim_fiyat": k["birim_fiyat"],
            "iskonto_yuzdesi": k["iskonto_yuzdesi"],
            "kdv_yuzdesi": k["kdv_orani"] * 100,
            "ozellikler": "\n".join(k["ozellikler"]) or None,
        }
        for k in kalemler
    ]


def _kaynak_teklif(d: Depo, firsat: dict, kod) -> str | None:
    """Kopyalanan teklifin numarası. Kaynak görülebilen ve aynı fırsata bağlı bir teklif olmalıdır."""
    if kod is None:
        return None
    kaynak = teklif_bul(d, kod)
    if not kaynak or kaynak["firsat_kodu"] != firsat["kod"]:
        raise kayit_yok()
    return kaynak["kod"]


def teklif_ekle(b: Baglam, govde) -> dict:
    yazma_izni(b, "teklif-ekle")
    govde = nesne(govde)
    d = Depo(b)
    firsat = _acik_firsat(d, govde)
    kaynak = _kaynak_teklif(d, firsat, govde.get("kaynak_teklif"))
    sonuc = dogrula(b.proje, govde.get("alanlar"))
    belge = frappe.get_doc(
        {
            "doctype": "SP CRM Teklif",
            "firsat": firsat["_ad"],
            "durum": "taslak",
            "para_birimi": sonuc["para_birimi"],
            "kur": kur_bul(b.proje, sonuc["para_birimi"]),
            "olusturma_tarihi": d.bugun,
            "gecerlilik_tarihi": sonuc["gecerlilik"],
            "kaynak_teklif": kaynak,
            "kalemler": kalem_satirlari(sonuc["kalemler"]),
        }
    )
    # `SP CRM Teklif` iç tablodur. Kullanıcıların bu tabloda izni yoktur.
    # Hedef fırsat depodan gelir. Depo yalnız kullanıcının görebildiği fırsatları taşır.
    belge.insert(ignore_permissions=True)
    hareket_yaz(d, "firsat", firsat, {"tur": "teklif"})
    denetim.denetim_yaz(
        b,
        "kayit-ekleme",
        f"{belge.name} numaralı teklifi {kaynak} numaralı tekliften hazırladı."
        if kaynak
        else f"{belge.name} numaralı teklifi hazırladı.",
        {"kod": belge.name, "ad": f"{belge.name} numaralı teklif"},
    )
    return _teklif(Depo(b), belge.name)


def teklif_guncelle(b: Baglam, kod: str, govde) -> dict:
    from sales_partner_core.crm import eposta

    # Teklifin durumunu muhasebe de değiştirir. Bu iş hiçbir role yasak değildir.
    yazma_izni(b, "teklif-durumu")
    govde = nesne(govde)
    d = Depo(b)
    # Teklifin fırsatı görülemiyorsa bu satır 404 verir.
    onceki = _teklif(d, kod)
    durum = govde.get("durum")
    if not isinstance(durum, str) or durum not in TEKLIF_DURUM_ADLARI:
        raise ApiHatasi(400, "durum-gecersiz", "Durum listedeki durumlardan biri olmalı.")
    belge = frappe.get_doc("SP CRM Teklif", kod, for_update=True)
    if govde.get("surum") != str(belge.modified):
        raise surum_eski()
    if durum != belge.durum:
        if durum not in TEKLIF_GECISLERI[belge.durum]:
            raise ApiHatasi(409, "gecis-yok", "Teklif bu duruma geçemez.")
        if belge.durum == "taslak":
            eposta.gonderim_surerken_durdur(belge.firsat, kod)
        belge.durum = durum
        # İç tablo. Teklifin fırsatı yukarıda `_teklif` içinde yetki denetiminden geçti.
        belge.save(ignore_permissions=True)
        denetim.denetim_yaz(
            b,
            "kayit-degisikligi",
            f"{kod} numaralı teklifin durumunu “{TEKLIF_DURUM_ADLARI[durum]}” yaptı.",
            {"kod": kod, "ad": f"{kod} numaralı teklif"},
        )
        if durum in teklif_karari.KARARLAR:
            firsat = d.bul("firsat", onceki["firsat_kodu"])
            # Karar fırsatın geçmişinde ve teklif sayfasında görünür.
            hareket_yaz(d, "firsat", firsat, teklif_karari.olay(kod, durum))
            # Teklifin sonucu fırsatın sorumlusuna bildirilir.
            sonuc = "kabul edildi" if durum == "kabul" else "reddedildi"
            bildirim.bildirim_ekle(
                b, firsat["_sahip"] if firsat else None, "teklif", f"{kod} numaralı teklif {sonuc}.", "teklif", kod
            )
    return _teklif(Depo(b), kod)
