"""Sohbette “/” ile seçilen ürünleri arar. Yalnız okur.

İki kaynak vardır ve ikisi de zorunlu değildir:
- `Listing`: tradehub_core'un vitrin ilanları. Yalnız vitrinde yayında olan ilan döner.
- `Item`: ERPNext'in stok ürünleri. Yalnız satışa açık ürün döner.

Maliyet, değerleme, tedarikçi ve satıcı bilgisi hiçbir sorguda okunmaz. Alan listeleri aşağıdadır.
Alan adları İngilizcedir, çünkü sohbet sitesinin sözleşmesi öyledir. Sözleşme sohbet deposundaki
`docs/URUN-SECIMI.md` belgesindedir.
"""

from __future__ import annotations

import unicodedata
from urllib.parse import quote, urlparse

import frappe
from frappe.query_builder import CustomFunction, Order
from frappe.query_builder.functions import Sum
from frappe.utils import flt, get_url, get_url_to_form, nowdate

from sales_partner_core.bicim import para_metni, sayi_metni
from sales_partner_core.sohbet import oturum

EN_COK_URUN = 10
EN_UZUN_METIN = 80
EN_COK_KELIME = 6
# Bir sorgu en çok bu kadar saniye sürer. Büyük katalogda uzun arama siteyi yavaşlatmaz.
SORGU_SURESI = 2
# Vitrinin adresi. Tek adres ya da proje kodundan adrese sözlük olabilir. Boşsa tradehub_core'un adresi okunur.
VITRIN_AYARI = "sp_vitrin_adresi"
KAPALI_MAGAZA = ("Suspended", "Blocked")
# ERPNext'in İngilizce gelen iki adet birimi.
ADET_BIRIMLERI = ("Nos", "Unit")

_ILAN_ZORUNLU = ("title", "listing_code", "slug", "status")
_ILAN_ARANAN = ("title", "listing_code", "brand_name", "manufacturer_part_number")
_ILAN_ALANLARI = (
    *_ILAN_ZORUNLU, "listing_type", "selling_price", "currency", "tax_mode", "tax_behavior", "vat_rate",
    "track_inventory", "available_qty", "stock_uom", "primary_image",
)  # fmt: skip
_URUN_ZORUNLU = ("item_code", "item_name", "disabled", "is_sales_item")
_URUN_ARANAN = ("item_name", "item_code", "brand")

_birlestir = CustomFunction("CONCAT_WS", ["ayirac", "a", "b", "c", "d"])
_degistir = CustomFunction("REPLACE", ["metin", "eski", "yeni"])


def ara(metin: str, proje: str | None, sinir: int) -> list[dict]:
    """Metne uyan ürünler. Metin boşsa en son değişen ürünler döner."""
    sinir = max(1, min(sinir, EN_COK_URUN))
    metin = unicodedata.normalize("NFC", metin or "").strip()[:EN_UZUN_METIN]
    onceki = frappe.db.get_execution_timeout()
    frappe.db.set_execution_timeout(SORGU_SURESI)
    try:
        ilanlar = _ilanlar(metin, proje, sinir)
        urunler = _stok_urunleri(metin, sinir)
    finally:
        frappe.db.set_execution_timeout(onceki)
    # İki tür de çoksa liste paylaşılır. Fazla olan sıra ilanlarındır.
    ilan_sayisi = max(sinir - len(urunler), sinir - sinir // 2)
    ilanlar = ilanlar[:ilan_sayisi]
    return ilanlar + urunler[: sinir - len(ilanlar)]


def vitrin_adresi(proje: str | None = None) -> str:
    """Müşterinin ürün sayfasını gördüğü sitenin adresi. Adres bilinmiyorsa boş döner."""
    ayar = frappe.conf.get(VITRIN_AYARI)
    if isinstance(ayar, dict):
        ayar = ayar.get(proje) if proje else None
    if not ayar:
        ayar = _tradehub("tradehub_core.seo.site_url.storefront_url")
    try:
        return oturum.site_adresi(str(ayar or ""))
    except ValueError:
        return ""


# --- Vitrin ilanları ----------------------------------------------------------------------


def _ilanlar(metin: str, proje: str | None, sinir: int) -> list[dict]:
    if not _tablo_var("Listing", _ILAN_ZORUNLU):
        return []
    vitrin = vitrin_adresi(proje)
    if not vitrin:
        frappe.logger("sp_sohbet").warning("Ürün araması: vitrin adresi bilinmiyor, ilanlar gösterilmedi.")
        return []
    alanlar = frappe.get_meta("Listing")
    suzgec = {"status": "Active", "slug": ["is", "set"]}
    suzgec.update({ad: 1 for ad in ("storefront_visible", "is_visible", "is_searchable") if alanlar.has_field(ad)})
    # Başka siteden kopyalanan ilanın süresi dolmuş olabilir. Kural tradehub_core'dadır.
    suzgec = _tradehub("tradehub_core.shared_sync.visibility.public_filters", suzgec) or suzgec
    tablo = frappe.qb.DocType("Listing")
    sorgu = frappe.qb.get_query(
        "Listing", fields=["name", *(ad for ad in _ILAN_ALANLARI if alanlar.has_field(ad))], filters=suzgec
    )
    if alanlar.has_field("seller_profile") and _tablo_var("Admin Seller Profile", ("status",)):
        magaza = frappe.qb.DocType("Admin Seller Profile")
        kapali = frappe.qb.from_(magaza).select(magaza.name).where(magaza.status.isin(KAPALI_MAGAZA))
        sorgu = sorgu.where(tablo.seller_profile.isnull() | tablo.seller_profile.notin(kapali))
    aranan = [ad for ad in _ILAN_ARANAN if alanlar.has_field(ad)]
    satirlar = _sirala(sorgu, tablo, tablo.listing_code, aranan, metin).limit(sinir).run(as_dict=True)
    return [
        {
            "kind": "listing",
            "code": s.listing_code or s.name,
            "title": s.title,
            "price": _ilan_fiyati(s),
            "stock": _stok_metni(s.available_qty, s.stock_uom) if s.track_inventory else "",
            "image": _resim(s.primary_image),
            "link": f"{vitrin}/urun/{quote(s.slug.strip('/'), safe='')}",
        }
        for s in satirlar
    ]


def _ilan_fiyati(s) -> str:
    if (s.listing_type or "Fixed Price") != "Fixed Price":
        return "Fiyat teklifle belirlenir"
    fiyat = _para(s.selling_price, s.currency)
    if not fiyat or s.tax_mode == "Tax Free":
        return fiyat
    if s.tax_mode == "Rule Set":
        return f"{fiyat}, vergi dahil" if s.tax_behavior == "Inclusive" else f"{fiyat} + vergi"
    return f"{fiyat} + KDV" if flt(s.vat_rate) else fiyat


# --- Stok ürünleri ------------------------------------------------------------------------


def _stok_urunleri(metin: str, sinir: int) -> list[dict]:
    if not _tablo_var("Item", _URUN_ZORUNLU):
        return []
    tablo = frappe.qb.DocType("Item")
    sorgu = (
        frappe.qb.from_(tablo)
        .select(tablo.name, tablo.item_code, tablo.item_name, tablo.stock_uom, tablo.is_stock_item, tablo.image)
        .where((tablo.disabled == 0) & (tablo.is_sales_item == 1) & (tablo.has_variants == 0))
        .where(tablo.end_of_life.isnull() | (tablo.end_of_life >= nowdate()))
    )
    satirlar = _sirala(sorgu, tablo, tablo.item_code, _URUN_ARANAN, metin).limit(sinir).run(as_dict=True)
    if not satirlar:
        return []
    adlar = [s.name for s in satirlar]
    fiyatlar, stoklar, sayfalar = _fiyatlar(satirlar), _stoklar(adlar), _acik_sayfalar(adlar)
    return [
        {
            "kind": "item",
            "code": s.item_code,
            "title": s.item_name or s.item_code,
            "price": fiyatlar.get(s.name, ""),
            "stock": _stok_metni(stoklar.get(s.name), s.stock_uom) if s.is_stock_item else "",
            "image": _resim(s.image),
            # Ürünün herkese açık sayfası yoksa bu sitedeki ürün kaydı açılır. O sayfa giriş ister.
            "link": sayfalar.get(s.name) or get_url_to_form("Item", s.name),
        }
        for s in satirlar
    ]


def _fiyatlar(satirlar: list) -> dict[str, str]:
    """Genel satış listesindeki geçerli fiyat. Müşteriye özel fiyat okunmaz."""
    liste = frappe.db.get_single_value("Selling Settings", "selling_price_list")
    if not liste:
        return {}
    tablo, bugun = frappe.qb.DocType("Item Price"), nowdate()
    birimler = {s.name: s.stock_uom for s in satirlar}
    bulunan = (
        frappe.qb.from_(tablo)
        .select(tablo.item_code, tablo.price_list_rate, tablo.currency, tablo.uom)
        .where((tablo.price_list == liste) & (tablo.selling == 1) & tablo.item_code.isin(list(birimler)))
        .where(tablo.customer.isnull() | (tablo.customer == ""))
        .where(tablo.valid_from.isnull() | (tablo.valid_from <= bugun))
        .where(tablo.valid_upto.isnull() | (tablo.valid_upto >= bugun))
        .orderby(tablo.valid_from, order=Order.desc)
        .orderby(tablo.modified, order=Order.desc)
        .run(as_dict=True)
    )
    sonuc: dict[str, str] = {}
    for f in bulunan:
        if not f.uom or f.uom == birimler[f.item_code]:
            sonuc.setdefault(f.item_code, _para(f.price_list_rate, f.currency))
    return sonuc


def _stoklar(adlar: list[str]) -> dict[str, float]:
    """Bütün depolardaki kullanılabilir miktar: eldeki eksi ayrılan."""
    tablo = frappe.qb.DocType("Bin")
    satirlar = (
        frappe.qb.from_(tablo)
        .select(tablo.item_code, Sum(tablo.actual_qty - tablo.reserved_qty))
        .where(tablo.item_code.isin(adlar))
        .groupby(tablo.item_code)
        .run()
    )
    return dict(satirlar)


def _acik_sayfalar(adlar: list[str]) -> dict[str, str]:
    """ERPNext'in web mağazası kuruluysa ürünün herkese açık sayfası."""
    if not _tablo_var("Website Item", ("item_code", "published", "route")):
        return {}
    # Sistem işi: yalnız yayındaki sayfanın adresi okunur.
    satirlar = frappe.get_all(
        "Website Item", filters={"item_code": ["in", adlar], "published": 1, "route": ["is", "set"]}, fields=["item_code", "route"]
    )
    return {s.item_code: get_url("/" + quote(s.route.strip("/"))) for s in satirlar}


# --- Ortak --------------------------------------------------------------------------------


def _tablo_var(ad: str, alanlar: tuple[str, ...]) -> bool:
    """Tablo bu sitede var mı ve beklenen alanları taşıyor mu? Başka uygulamanın aynı adlı tablosu okunmaz."""
    if not frappe.db.exists("DocType", ad):
        return False
    meta = frappe.get_meta(ad)
    return all(meta.has_field(alan) for alan in alanlar)


def _tradehub(yol: str, *girdiler):
    """tradehub_core'un kendi kuralını çağırır. Uygulama kurulu değilse ya da işlev yoksa `None` döner."""
    if "tradehub_core" not in frappe.get_installed_apps():
        return None
    try:
        islev = frappe.get_attr(yol)
    except (ImportError, AttributeError, frappe.AppNotInstalledError):
        return None
    return islev(*girdiler)


def _sade(metin: str) -> str:
    """Dört “i” harfini birleştirir. Öteki Türkçe harfleri veritabanının sıralaması zaten eşler."""
    for harf in "ıIİ":
        metin = metin.replace(harf, "i")
    return metin


def _sirala(sorgu, tablo, kod, aranan, metin: str):
    """Arama koşulunu ve sırayı ekler. Her kelime aranan alanlardan birinde geçmelidir."""
    if metin:
        alanlar = [tablo[ad] for ad in aranan]
        alanlar += [""] * (4 - len(alanlar))
        yazi = _degistir(_birlestir(" ", *alanlar), "ı", "i")
        for kelime in _sade(metin).split()[:EN_COK_KELIME]:
            kelime = kelime.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            sorgu = sorgu.where(yazi.like(f"%{kelime}%"))
        # Kodu tam yazılan ürün başta gelir.
        sorgu = sorgu.orderby(kod == metin, order=Order.desc)
    return sorgu.orderby(tablo.modified, order=Order.desc)


def _para(tutar, birim: str | None) -> str:
    if not flt(tutar):
        return ""
    metin = para_metni(flt(tutar))
    return metin if birim in (None, "", "TRY") else metin.replace("₺", birim)


def _stok_metni(miktar, birim: str | None) -> str:
    if flt(miktar) <= 0:
        return "Stokta yok"
    birim = "adet" if birim in ADET_BIRIMLERI else birim or ""
    return f"Stokta {sayi_metni(flt(miktar))} {birim}".strip()


def _resim(adres: str | None) -> str:
    """Yalnız herkese açık resmin adresi döner."""
    adres = (adres or "").strip()
    if adres.startswith("/files/"):
        return get_url(quote(adres, safe="/%"))
    return adres if urlparse(adres).scheme == "https" else ""
