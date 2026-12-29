"""CRM teklif uçları: teklif hesabı, teklif kaydı ve durumu. Ürün kataloğu `urun.py` dosyasındadır.

İskontoyu, KDV'yi, kur çevrimini ve toplamları sunucu hesaplar. Ön yüz yalnız gösterir.
Hesap kuruş cinsinden tam sayıyla yapılır. Yarım kuruş her zaman yukarı yuvarlanır.
Yetki kuralı fırsatla aynıdır: ortak yalnız kendi fırsatının teklifini görür.

Ürünler Frappe CRM'in `CRM Product` tablosundadır. Fiyatlar Türk lirasıdır ve KDV hariçtir.
Teklif `SP CRM Teklif` tablosundadır. Teklif, hazırlandığı andaki fiyatı, KDV'yi ve kuru saklar.
Kalem ürünün o günkü adını ve özelliklerini de saklar. Ürün sonradan değişirse kayıtlı teklif değişmez.
Teklifin iki sunumu vardır. `toplam` kalemleri toplar. `secenek` her kalemi ayrı paket yapar ve müşteri birini seçer.
Seçenekli teklifte toplam hesaplanmaz. Fırsata yalnız seçilen paketin KDV hariç tutarı gider.
Kurlar `SP CRM Kur` tablosundan okunur. Bu tabloyu yönetici doldurur.
"""

import hashlib
import json
import math
import re

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok
from sales_partner_core.bicim import _tr_bicim, _yuvarla, kucuk
from sales_partner_core.crm import bildirim, denetim, eposta_sonucu, sayfalama, teklif_karari
from sales_partner_core.crm.denetim_degerleri import fark
from sales_partner_core.crm.depo import Depo, gun
from sales_partner_core.crm.kayitlar import acik_mi, gorunen_ad, hareket_yaz, nesne, surum_eski, ust_kaydi_kilitle
from sales_partner_core.crm.sabitler import OKUMA_SINIRI, PARA_BIRIMLERI, TEKLIF_DURUM_ADLARI, TEKLIF_GECISLERI
from sales_partner_core.crm.teklif_baglantisi import _disari, gecerli_baglantilar, kabul_alanlari
from sales_partner_core.crm.urun import _sayi, acik_urunler, ozellik_listesi
from sales_partner_core.crm.yetki import yazma_izni

TARIH = re.compile(r"^\d{4}-\d{2}-\d{2}$")
SUNUMLAR = ("toplam", "secenek")
KAPSAM_EN_UZUN, KAPAK_EN_UZUN, KOSUL_EN_UZUN = 80, 600, 1000
# Kapak yazısı belgede sabit yükseklikli bir alandadır. Bu sınırlar yazının taşmasını önler.
KAPAK_EN_COK_PARAGRAF = 5
DOVIZ_SIMGELERI = {"USD": "$", "EUR": "€"}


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


def fiyat_metni(tutar: float, para_birimi: str, kdv_var: bool) -> str:
    """Paketin KDV hariç fiyatı: "1.500 TL + KDV" gibi. Kuruş yalnız varsa yazılır."""
    if para_birimi == "TRY":
        metin = f"{_tr_bicim(_yuvarla(tutar, 2), 0 if float(tutar).is_integer() else 2, 2)} TL"
    else:
        metin = f"{DOVIZ_SIMGELERI[para_birimi]}{_tr_bicim(_yuvarla(tutar, 2), 2, 2)}"
    return f"{metin} + KDV" if kdv_var else metin


def _yuzde_metni(oran: float) -> str:
    return f"%{on_binde(oran) / 100:g}".replace(".", ",")


def _paket_alanlari(sira: int, s: dict, para_birimi: str) -> dict:
    """Seçenekli teklifin paketine özgü alanlar. Bütün ekranlar ve belgeler bu metinleri aynen yazar."""
    k, haric = s["k"], (s["ara"] - s["iskonto"]) / 100
    return {
        "sira": sira,
        "haric_tutar": haric,
        "fiyat_metni": fiyat_metni(haric, para_birimi, on_binde(k["kdv_orani"]) > 0),
        "notlar": [
            *([k["kapsam"]] if k.get("kapsam") else []),
            *([f"{k['miktar']} adet"] if k["miktar"] > 1 else []),
            *([f"Fiyattan {_yuzde_metni(k['iskonto_orani'])} iskonto düşüldü."] if s["iskonto"] else []),
        ],
    }


def hesapla(kalemler: list[dict], para_birimi: str, kur: float, sunum: str = "toplam") -> dict:
    """Kalemlerin ve teklifin tutarlarını hesaplar. Her tutar kuruşa yuvarlanır.

    Seçenekli teklifin toplamları boştur. Paketler birbirinin seçeneğidir, toplanırsa yanlış tutar çıkar.
    """
    secenekli = sunum == "secenek"
    satirlar = []
    for k in kalemler:
        birim = yuvarla((k["birim_fiyat"] / kur) * 100)
        ara = birim * k["miktar"]
        iskonto = yuvarla((ara * on_binde(k["iskonto_orani"])) / 10_000)
        kdv = yuvarla(((ara - iskonto) * on_binde(k["kdv_orani"])) / 10_000)
        satirlar.append({"k": k, "birim": birim, "ara": ara, "iskonto": iskonto, "kdv": kdv, "toplam": ara - iskonto + kdv})

    def topla(alan: str) -> float | None:
        return None if secenekli else sum(s[alan] for s in satirlar) / 100

    return {
        "sunum": sunum,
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
                **({"kapsam": s["k"]["kapsam"]} if s["k"].get("kapsam") else {}),
                **(_paket_alanlari(sira, s, para_birimi) if secenekli else {}),
            }
            for sira, s in enumerate(satirlar, 1)
        ],
        "ara_toplam": topla("ara"),
        "iskonto_tutari": topla("iskonto"),
        "kdv_tutari": topla("kdv"),
        "genel_toplam": topla("toplam"),
    }


def paketi_dogrula(sunum: str | None, paket_sayisi: int, gelen) -> int:
    """Kabul edilen paketin sırası. Tek toplamlı teklifte seçim yoktur ve 0 döner."""
    if sunum != "secenek":
        return 0
    if isinstance(gelen, bool) or not isinstance(gelen, int) or not 1 <= gelen <= paket_sayisi:
        raise ApiHatasi(400, "paket-secin", "Bir paket seçin.")
    return gelen


def fiyatsiz_paketler(hesap: dict) -> list[str]:
    """KDV hariç tutarı 0 olan paketlerin adları. Müşteri bu paketi "0 TL" diye görürdü.

    Ürünün fiyatı yazılmamış ya da iskonto %100 olabilir. Tek toplamlı teklifte 0 tutarlı kalem serbesttir, liste boş döner.
    """
    if hesap["sunum"] != "secenek":
        return []
    return list(dict.fromkeys(k["urun_adi"] for k in hesap["kalemler"] if k["haric_tutar"] == 0))


def fiyatlari_dogrula(hesap: dict) -> None:
    """Tutarı 0 olan paket müşteriye gitmez. Gönderen ve paylaşan her yol bu kuralı çağırır."""
    adlar = fiyatsiz_paketler(hesap)
    if adlar:
        paketler = ", ".join(f"“{ad}”" for ad in adlar)
        raise ApiHatasi(
            409,
            "fiyat-yok",
            f"Fiyatı 0 TL olan paket var: {paketler}. Önce ürünün fiyatını yazın ya da iskontoyu düşürün. "
            "Sonra teklifi düzenleyin ve yeniden kaydedin. "
            "Fiyatı siz yazamıyorsanız yöneticinize haber verin.",
        )


def suresi_doldu_mu(t: dict, bugun: str) -> bool:
    """Teklifin geçerlilik günü geçti mi? Önizleme, gönderim ve bağlantı aynı kuralı kullanır."""
    return t["gecerlilik_tarihi"] is not None and t["gecerlilik_tarihi"] < bugun


def suresi_doldu(t: dict) -> ApiHatasi:
    yapilacak = "Teklifi düzenleyin ve yeni bir gün yazın." if t["durum"] == "taslak" else "Teklifi kopyalayın ve kopyaya yeni bir gün yazın."
    return ApiHatasi(409, "teklif-suresi-doldu", f"Teklifin geçerlilik günü geçti. {yapilacak}")


# İze giren kalem alanları. Yanıta yeni bir alan eklenince iz değişmesin diye liste açık yazılır.
IZ_KALEMI = ("urun_kodu", "urun_adi", "ozellikler", "miktar", "birim_fiyat", "iskonto_orani", "kdv_orani", "kapsam")


def icerik_izi(t: dict) -> str:
    """Teklifin belgeye yazılan içeriğinin özeti. Web bağlantısı, belgesinin üretildiği teklifin izini taşır.

    İz ile canlı teklif uyuşmazsa müşteri o belgeyi görmez ve onaylayamaz. Alan listesi değişirse eski bağlantılar kapanır.
    """
    degerler = [
        *(t[ad] for ad in ("sunum", "para_birimi", "gecerlilik_tarihi", "kapak_yazisi", "kosullar")),
        [[k.get(ad) for ad in IZ_KALEMI] for k in t["kalemler"]],
    ]
    return hashlib.sha256(json.dumps(degerler, ensure_ascii=False).encode()).hexdigest()


def iz_uyuyor_mu(t: dict, iz: str | None) -> bool:
    """Saklanan belge bu teklifin belgesi mi? İzi olmayan eski bağlantı yalnız tek toplamlı teklifte geçerlidir."""
    return iz == icerik_izi(t) if iz else t["sunum"] != "secenek"


def secim_cumlesi(kalemler: list, sira: int) -> str:
    """Denetim kaydına ve bildirime eklenen cümle. `kalemler` teklif belgesinin satırlarıdır."""
    if not sira:
        return ""
    secilen = kalemler[sira - 1]
    kapsam = f" Kapsamı: {secilen.kapsam.rstrip('.')}." if secilen.kapsam else ""
    return f" Seçilen paket: {secilen.urun_adi}.{kapsam}"


def durum_farklari(kalemler: list, eski: tuple[str, int], yeni: tuple[str, int]) -> list[dict]:
    """Teklifin değişen durumu ve seçilen paketi. `eski` ve `yeni` durumun kodunu ve paketin sırasını taşır."""
    durumlar, paketler = zip(eski, yeni)
    return fark("Teklifin durumu", *(TEKLIF_DURUM_ADLARI[x] for x in durumlar)) + fark(
        "Seçilen paket", *(kalemler[sira - 1].urun_adi if sira else None for sira in paketler)
    )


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
    sunum = a.get("sunum") or "toplam"
    if not isinstance(sunum, str) or sunum not in SUNUMLAR:
        raise hata("Teklifin nasıl sunulacağını listeden seçin.")

    def metin(deger, ad: str, sinir: int) -> str | None:
        if deger is not None and not isinstance(deger, str):
            raise hata(f"{ad} metin olmalı.")
        temiz = "\n".join(x.strip() for x in (deger or "").splitlines() if x.strip())
        if len(temiz) > sinir:
            raise hata(f"{ad} en çok {sinir} karakter olabilir.")
        return temiz or None

    kapak_yazisi = metin(a.get("kapak_yazisi"), "Kapak yazısı", KAPAK_EN_UZUN)
    if len((kapak_yazisi or "").split("\n")) > KAPAK_EN_COK_PARAGRAF:
        raise hata(f"Kapak yazısı en çok {KAPAK_EN_COK_PARAGRAF} paragraf olabilir.")
    kosullar = metin(a.get("kosullar"), "Koşullar", KOSUL_EN_UZUN)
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
                "kapsam": metin(k.get("kapsam"), "Kapsam", KAPSAM_EN_UZUN),
            }
        )
    return {
        "sunum": sunum,
        "para_birimi": para_birimi,
        "gecerlilik": gecerlilik if gecerlilik_var else None,
        "kapak_yazisi": kapak_yazisi,
        "kosullar": kosullar,
        "kalemler": kalemler,
    }


def kalemleri_oku(teklifler: list[str]) -> dict[str, list[dict]]:
    """Tekliflerin kalemleri. `teklif adı -> kalemler` döner. Çağıran, teklifleri görme kuralından geçirmiştir."""
    kalemler: dict[str, list[dict]] = {}
    for k in frappe.get_all(
        "SP CRM Teklif Kalemi",
        filters={"parenttype": "SP CRM Teklif", "parent": ("in", teklifler)},
        fields=["parent", "urun", "urun_adi", "miktar", "birim_fiyat", "iskonto_yuzdesi", "kdv_yuzdesi", "ozellikler", "kapsam"],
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
                "kapsam": k.kapsam or None,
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
        "sunum": s.sunum or "toplam",
        "para_birimi": s.para_birimi,
        "gecerlilik_tarihi": gecerlilik if gecerlilik and gecerlilik >= bugun else None,
        **{ad: s[ad] for ad in ("kapak_yazisi", "kosullar") if s[ad]},
        "kalemler": [
            {
                **({"urun_kodu": k["urun_kodu"]} if k["urun_kodu"] in acik else {}),
                **({"kapsam": k["kapsam"]} if k["kapsam"] else {}),
                "miktar": k["miktar"],
                "iskonto_yuzdesi": _sayi(on_binde(k["iskonto_orani"]) / 100),
            }
            for k in kalemler
        ],
    }


def firsat_onerisi(s, firsat: dict, acik: bool, hesap: dict) -> dict | None:
    """Kabul edilen teklifin fırsata önerdiği tutar. Fırsatı kullanıcı onay verince `teklif_islemleri` değiştirir.

    Fırsatın tutarı KDV hariç liradır. Hakediş de bu tutardan hesaplanır. Bu yüzden teklifin KDV'si eklenmez.
    Seçenekli teklifte yalnız seçilen paketin tutarı önerilir. Seçim yoksa öneri de yoktur.
    """
    if s.durum != "kabul" or not acik:
        return None
    if hesap["sunum"] == "secenek":
        secilen = next((k for k in hesap["kalemler"] if k["sira"] == s.secilen_paket), None)
        if not secilen:
            return None
        haric = secilen["haric_tutar"]
    else:
        haric = hesap["ara_toplam"] - hesap["iskonto_tutari"]
    return {
        "firsat_surumu": firsat["surum"],
        "firsat_tutari": firsat["tutar"],
        "yeni_tutar": yuvarla(haric * float(s.kur or 1) * 100) / 100,
        # Satışçı lira tutarının hangi kurla hesaplandığını görür.
        "doviz": None
        if hesap["para_birimi"] == "TRY"
        else {"para_birimi": hesap["para_birimi"], "tutar": yuvarla(haric * 100) / 100, "kur": float(s.kur or 1)},
    }


def _gorunen_kodlar(firsatlar: dict, kodlar: set[str]) -> set[str]:
    """Verilen teklif kodlarından, kullanıcının görebildiği fırsatlara bağlı olanlar."""
    if not kodlar:
        return set()
    # İç tablo. Süzgeç yalnız kullanıcının görebildiği fırsatları taşır.
    suzgec = {"name": ("in", list(kodlar)), "firsat": ("in", list(firsatlar))}
    return set(frappe.get_all("SP CRM Teklif", filters=suzgec, pluck="name", limit=OKUMA_SINIRI))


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
        fields=[
            "name", "firsat", "durum", "para_birimi", "kur", "olusturma_tarihi", "gecerlilik_tarihi", "kaynak_teklif", "modified",
            "sunum", "secilen_paket", "kapak_yazisi", "kosullar",
        ],
        order_by="olusturma_tarihi desc, name desc",
        limit=OKUMA_SINIRI,
    )
    if not satirlar:
        return []
    kalemler = kalemleri_oku([s.name for s in satirlar])
    baglantilar = gecerli_baglantilar([s.name for s in satirlar], d.b.proje)
    kararlar = teklif_karari.karar_bilgileri(d, satirlar, {ad for ad, f in firsatlar.items() if not acik_mi(d, f)})
    gonderimler = eposta_sonucu.tekliflerin_gonderimleri(list({s.firsat for s in satirlar}), [s.name for s in satirlar])
    gorunen_kaynaklar = _gorunen_kodlar(firsatlar, {s.kaynak_teklif for s in satirlar if s.kaynak_teklif})
    acik_urun_kodlari = {u["kod"] for u in acik_urunler(d.b.proje)}
    sonuc = []
    for s in satirlar:
        firsat = firsatlar[s.firsat]
        firsat_acik = acik_mi(d, firsat)
        satir_kalemleri = kalemler.get(s.name, [])
        hesap = hesapla(satir_kalemleri, s.para_birimi, float(s.kur or 1), s.sunum or "toplam")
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
                # Müşterinin seçtiği paketin sırası. Tek toplamlı teklifte ve karar yokken boştur.
                "secilen_paket": s.secilen_paket or None,
                # Teklife özel metinler. Boşsa belge projenin ortak metinlerini yazar.
                "kapak_yazisi": s.kapak_yazisi or None,
                "kosullar": s.kosullar or None,
                "firsat_acik": firsat_acik,
                # Kaynak başka bir müşterinin teklifi olabilir. Kullanıcı o teklifi göremiyorsa numarası da gelmez.
                "kaynak_teklif": s.kaynak_teklif if s.kaynak_teklif in gorunen_kaynaklar else None,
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


BASLANGIC_SINIRI = 20


def teklif_baslangiclari(b: Baglam, ara: str | None) -> dict:
    """Yeni teklife başlangıç olabilecek son teklifler. Teklifin numarası, müşterisi ve fırsatı aranır.

    Bu uç hafiftir: web bağlantısını, geçmişi, e-posta sonucunu ve şifreli değeri okumaz.
    Yetki teklif listesiyle aynıdır: kullanıcı yalnız görebildiği fırsatların tekliflerini alır.
    """
    d = Depo(b)
    firsatlar = {f["_ad"]: f for f in d.firsatlar}
    bos = {"teklifler": [], "devami_var": False}
    if not firsatlar:
        return bos
    suzgec: dict = {"firsat": ("in", list(firsatlar))}
    aranan = sayfalama.arama_oku(ara)
    kurumlar = {ad: gorunen_ad(d, "kurum", f["kurum_kodu"]) or "" for ad, f in firsatlar.items()}
    if aranan:
        # İç tablo. İki süzgeç de yalnız kullanıcının görebildiği fırsatları taşır.
        bulunan = [ad for ad, f in firsatlar.items() if aranan in kucuk(f"{kurumlar[ad]} {f['ad']}")]
        kodlar = {kod for kod, _ in teklif_kodlari(d) if sayfalama.kod_uyar(aranan, kod)}
        if bulunan:
            kodlar |= set(frappe.get_all("SP CRM Teklif", filters={"firsat": ("in", bulunan)}, pluck="name", limit=OKUMA_SINIRI))
        if not kodlar:
            return bos
        suzgec["name"] = ("in", list(kodlar))
    satirlar = frappe.get_all(
        "SP CRM Teklif",
        filters=suzgec,
        fields=["name", "firsat", "para_birimi", "kur", "olusturma_tarihi", "gecerlilik_tarihi", "sunum", "kapak_yazisi", "kosullar"],
        order_by="olusturma_tarihi desc, name desc",
        limit=BASLANGIC_SINIRI + 1,
    )
    devami_var = len(satirlar) > BASLANGIC_SINIRI
    satirlar = satirlar[:BASLANGIC_SINIRI]
    if not satirlar:
        return bos
    kalemler = kalemleri_oku([s.name for s in satirlar])
    acik = {u["kod"] for u in acik_urunler(b.proje)}
    teklifler = []
    for s in satirlar:
        satir_kalemleri = kalemler.get(s.name, [])
        hesap = hesapla(satir_kalemleri, s.para_birimi, float(s.kur or 1), s.sunum or "toplam")
        teklifler.append(
            {
                "kod": s.name,
                "kurum_adi": kurumlar[s.firsat],
                "olusturma_tarihi": gun(s.olusturma_tarihi),
                "sunum": hesap["sunum"],
                "para_birimi": hesap["para_birimi"],
                "genel_toplam": hesap["genel_toplam"],
                "paket_sayisi": len(satir_kalemleri) if hesap["sunum"] == "secenek" else 0,
                "form_degerleri": form_degerleri(s, satir_kalemleri, acik, d.bugun),
            }
        )
    return {"teklifler": teklifler, "devami_var": devami_var}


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
    return hesapla(sonuc["kalemler"], sonuc["para_birimi"], kur_bul(b.proje, sonuc["para_birimi"]), sonuc["sunum"])


def urunleri_kilitle(kalemler: list[dict]) -> None:
    """Teklife giren ürünleri kilitler. Ürün o sırada silindiyse 404 verir."""
    for kod in sorted({k["urun_kodu"] for k in kalemler}):
        ust_kaydi_kilitle("CRM Product", kod)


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
            "kapsam": k["kapsam"],
        }
        for k in kalemler
    ]


def teklif_alanlari(b: Baglam, sonuc: dict) -> dict:
    """Doğrulanan formun teklife yazılan alanları. Yeni teklif ve düzenleme aynı alanları yazar."""
    return {
        "sunum": sonuc["sunum"],
        "para_birimi": sonuc["para_birimi"],
        "kur": kur_bul(b.proje, sonuc["para_birimi"]),
        "gecerlilik_tarihi": sonuc["gecerlilik"],
        "kapak_yazisi": sonuc["kapak_yazisi"],
        "kosullar": sonuc["kosullar"],
        "kalemler": kalem_satirlari(sonuc["kalemler"]),
    }


def _kaynak_teklif(d: Depo, kod) -> str | None:
    """Başlangıç olarak kullanılan teklifin numarası. Kullanıcı yalnız görebildiği teklifi kullanır.

    Kaynak başka bir müşterinin teklifi olabilir. Öteki projenin ve başka ortağın teklifi "kayıt yok" yanıtı alır.
    """
    if kod is None:
        return None
    kaynak = teklif_bul(d, kod)
    if not kaynak:
        raise kayit_yok()
    return kaynak["kod"]


def teklif_ekle(b: Baglam, govde) -> dict:
    yazma_izni(b, "teklif-ekle")
    govde = nesne(govde)
    d = Depo(b)
    firsat = _acik_firsat(d, govde)
    kaynak = _kaynak_teklif(d, govde.get("kaynak_teklif"))
    sonuc = dogrula(b.proje, govde.get("alanlar"))
    # Teklifi olan fırsat ve teklifte kullanılan ürün silinmez. Kilit, o anda silinmelerini önler.
    ust_kaydi_kilitle("CRM Deal", firsat["_ad"])
    urunleri_kilitle(sonuc["kalemler"])
    belge = frappe.get_doc(
        {
            "doctype": "SP CRM Teklif",
            "firsat": firsat["_ad"],
            "durum": "taslak",
            "olusturma_tarihi": d.bugun,
            "kaynak_teklif": kaynak,
            **teklif_alanlari(b, sonuc),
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
    if govde.get("surum") != str(belge.modified) or onceki["surum"] != str(belge.modified):
        raise surum_eski()
    if durum != belge.durum:
        if durum not in TEKLIF_GECISLERI[belge.durum]:
            raise ApiHatasi(409, "gecis-yok", "Teklif bu duruma geçemez.")
        if durum == "gonderildi":
            fiyatlari_dogrula(onceki)
        if belge.durum == "taslak":
            eposta.gonderim_surerken_durdur(belge.firsat, kod)
        # Paket ile durum aynı kilitte ve aynı yazıda değişir.
        paket = paketi_dogrula(belge.sunum, len(belge.kalemler), govde.get("paket")) if durum == "kabul" else 0
        farklar = durum_farklari(belge.kalemler, (belge.durum, belge.secilen_paket), (durum, paket))
        belge.durum = durum
        belge.secilen_paket = paket
        if durum == "kabul":
            belge.update(kabul_alanlari(b, d, onceki))
        secim = secim_cumlesi(belge.kalemler, paket)
        # İç tablo. Teklifin fırsatı yukarıda `_teklif` içinde yetki denetiminden geçti.
        belge.save(ignore_permissions=True)
        denetim.denetim_yaz(
            b,
            "kayit-degisikligi",
            f"{kod} numaralı teklifin durumunu “{TEKLIF_DURUM_ADLARI[durum]}” yaptı.{secim}",
            {"kod": kod, "ad": f"{kod} numaralı teklif"},
            degisiklikler=farklar,
        )
        if durum in teklif_karari.KARARLAR:
            firsat = d.bul("firsat", onceki["firsat_kodu"])
            # Karar fırsatın geçmişinde ve teklif sayfasında görünür.
            hareket_yaz(d, "firsat", firsat, teklif_karari.olay(kod, durum))
            # Teklifin sonucu fırsatın sorumlusuna bildirilir.
            sonuc = "kabul edildi" if durum == "kabul" else "reddedildi"
            bildirim.bildirim_ekle(
                b, firsat["_sahip"] if firsat else None, "teklif", f"{kod} numaralı teklif {sonuc}.{secim}", "teklif", kod
            )
    return _teklif(Depo(b), kod)
