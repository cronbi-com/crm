"""Teklifin web bağlantısı: oluşturma, iptal ve oturumsuz okuma.

Kural ön yüzün örnek API'sindeki kuraldır. Kaynak: `crmTeklifBaglantisi.ts`.
- Bağlantıyı kayda yazabilen ve teklifin fırsatını görebilen kullanıcı oluşturur ve iptal eder.
- Belirteç rastgeledir ve tahmin edilemez. Adreste kişi, kurum ya da teklif bilgisi yoktur.
- Açık uç oturum istemez. Yalnız belgeyi, geçerlilik cümlesini ve onay bilgisini döner. Onayı `teklif_onayi.py` işler.
- Bilinmeyen, süresi dolan ve iptal edilen bağlantı aynı 404 yanıtını alır.
- Belge, bağlantı oluşturulurken hazırlanır ve saklanır. Belgeyi hazırlayan kişi bağlantıyı oluşturan kullanıcıdır.
  Taslak teklif düzenlenince belge yenilenir. Gönderilen teklif düzenlenmez, belgesi de değişmez.

Güvenlik:
- Belirteç `secrets` modülünden gelen 32 rastgele bayttır (256 bit). Adrese güvenli harflerle yazılır.
- Açık uç bağlantıyı belirtecin SHA-256 özetiyle bulur. Özet `belirtec_ozeti` alanındadır.
- Belirtecin kendisi düz metin olarak saklanmaz. Frappe'nin şifreli `Password` alanında durur.
  Sözleşme bağlantının teklif kaydında yeniden gösterilmesini ister. Yalnız özet saklansaydı bağlantı yeniden gösterilemezdi.
- Açık uç Frappe'nin kendi istek sınırlayıcısıyla korunur: `frappe.rate_limiter.rate_limit`.
- Açık yanıt başka kaydın kodunu taşımaz.
"""

import datetime
import hashlib
import hmac
import re
import secrets

import frappe
from frappe.rate_limiter import rate_limit
from frappe.utils.password import get_decrypted_password

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok
from sales_partner_core.bicim import gun_metni
from sales_partner_core.crm import denetim
from sales_partner_core.crm.adres import acik_sayfa_adresi
from sales_partner_core.crm.depo import Depo, bugun, gun
from sales_partner_core.crm.sabitler import OKUMA_SINIRI
from sales_partner_core.crm.yetki import yazma_izni

TABLO = "SP CRM Teklif Baglantisi"
# Geçerlilik günü olmayan teklifin bağlantısı bu kadar gün çalışır.
VARSAYILAN_GUN = 30
BELIRTEC_BAYTI = 32
BELIRTEC_DESENI = re.compile(r"^[A-Za-z0-9_-]{22,128}$")
# Açık uca bir adresten bir dakikada en çok bu kadar istek gelir. Fazlası 429 alır.
ACIK_UC_SINIRI = 30
ACIK_UC_SURESI = 60
SAYAC_ADI = "sales_partner_core.teklif_baglantisi"


def gecersiz() -> ApiHatasi:
    return ApiHatasi(404, "baglanti-gecersiz", "Bu bağlantı çalışmıyor. Teklifi gönderen kişiden yeni bağlantı isteyin.")


def cok_istek() -> ApiHatasi:
    return ApiHatasi(429, "cok-istek", "Çok fazla istek geldi. Biraz sonra yeniden deneyin.")


def gun_ekle(iso: str, gun_sayisi: int) -> str:
    return (datetime.date.fromisoformat(iso) + datetime.timedelta(days=gun_sayisi)).isoformat()


def baglanti_yolu(belirtec: str) -> str:
    """Açık sayfanın ön yüzdeki yolu. Adreste yalnız belirteç vardır."""
    return f"/teklif/{belirtec}"


def baglanti_cumlesi(bitis: str) -> str:
    return f"Bu bağlantı {gun_metni(bitis)} gününe kadar çalışır. O gün de çalışır."


def ozet(belirtec: str) -> str:
    return hashlib.sha256(belirtec.encode("utf-8")).hexdigest()


def acilma_cumlesi(ilk_acilma) -> str | None:
    """Ekibin teklif sayfasında okuduğu cümle. Müşteri sayfayı açmadıysa `None` döner."""
    return f"Müşteri sayfayı ilk kez {gun_metni(gun(ilk_acilma))} günü açtı." if ilk_acilma else None


def baglanti_satiri(belirtec: str, bitis: str, proje: str | None = None, ilk_acilma=None) -> dict:
    yol = baglanti_yolu(belirtec)
    return {
        "belirtec": belirtec,
        "adres": acik_sayfa_adresi(f"teklif/{belirtec}", proje),
        "yol": yol,
        "bitis_tarihi": bitis,
        "cumle": baglanti_cumlesi(bitis),
        "acilma_cumlesi": acilma_cumlesi(ilk_acilma),
    }


def gecerli_baglantilar(teklifler: list[str], proje: str | None = None) -> dict[str, dict]:
    """Tekliflerin geçerli bağlantıları. `teklif adı -> bağlantı satırı` döner. Adres çağıranın projesinin adresidir.

    İptal edilen ve süresi dolan bağlantı geçerli değildir. Çağıran, teklifleri görme kuralından geçirmiştir.
    """
    if not teklifler:
        return {}
    # İç tablo. Süzgeç yalnız kullanıcının görebildiği teklifleri taşır.
    satirlar = frappe.get_all(
        TABLO,
        filters={"teklif": ("in", teklifler), "iptal": 0, "bitis_tarihi": (">=", bugun())},
        fields=["name", "teklif", "bitis_tarihi", "ilk_acilma"],
        order_by="creation asc, name asc",
        limit=OKUMA_SINIRI,
    )
    sonuc = {}
    for s in satirlar:
        if s.teklif in sonuc:
            continue
        belirtec = get_decrypted_password(TABLO, s.name, "belirtec", raise_exception=False)
        if belirtec:
            sonuc[s.teklif] = {"_ad": s.name, **baglanti_satiri(belirtec, gun(s.bitis_tarihi), proje, s.ilk_acilma)}
    return sonuc


def _disari(satir: dict) -> dict:
    return {a: d for a, d in satir.items() if not a.startswith("_")}


def _gorunen_teklif(d: Depo, kod: str) -> dict:
    from sales_partner_core.crm.teklif import teklif_bul

    teklif = teklif_bul(d, kod)
    if not teklif:
        raise kayit_yok()
    return teklif


def _denetim_kaydi(kod: str) -> dict:
    return {"kod": kod, "ad": f"{kod} numaralı teklif"}


def bitis_gunu(teklif: dict, bugun_: str) -> str:
    """Bağlantının çalıştığı son gün. Teklifin geçerlilik günü yoksa bağlantı otuz gün çalışır."""
    return teklif["gecerlilik_tarihi"] or gun_ekle(bugun_, VARSAYILAN_GUN)


def belgeyi_yenile(b: Baglam, d: Depo, kod: str) -> None:
    """Düzenlenen taslağın geçerli bağlantısındaki belgeyi ve son günü yeniler. Belirteç aynı kalır."""
    from sales_partner_core.crm import eposta

    # İç tablo. Teklifin fırsatını çağıran görme kuralından geçirmiştir.
    adlar = frappe.get_all(TABLO, filters={"teklif": kod, "iptal": 0, "bitis_tarihi": (">=", bugun())}, pluck="name", limit=OKUMA_SINIRI)
    if not adlar:
        return
    teklif = _gorunen_teklif(d, kod)
    yeni = {"belge_html": eposta.teklif_belgesi_html(b, d, teklif), "bitis_tarihi": bitis_gunu(teklif, d.bugun)}
    for ad in adlar:
        frappe.db.set_value(TABLO, ad, yeni)


def baglanti_olustur(b: Baglam, kod: str) -> dict:
    """Teklif için web bağlantısı oluşturur. Geçerli bağlantı varsa aynı bağlantıyı döner."""
    from sales_partner_core.crm import eposta

    yazma_izni(b, "teklif-ekle")
    d = Depo(b)
    teklif = _gorunen_teklif(d, kod)
    if teklif["baglanti"]:
        return teklif["baglanti"]
    son_gun = teklif["gecerlilik_tarihi"]
    if son_gun is not None and son_gun < d.bugun:
        raise ApiHatasi(409, "teklif-suresi-doldu", "Teklifin geçerlilik günü geçti. Bu teklif için bağlantı oluşturulamaz.")
    belirtec = secrets.token_urlsafe(BELIRTEC_BAYTI)
    bitis = bitis_gunu(teklif, d.bugun)
    belge = frappe.get_doc(
        {
            "doctype": TABLO,
            "teklif": teklif["kod"],
            "belirtec_ozeti": ozet(belirtec),
            "belirtec": belirtec,
            "olusturma_tarihi": d.bugun,
            "bitis_tarihi": bitis,
            "iptal": 0,
            "olusturan": b.kullanici,
            "belge_html": eposta.teklif_belgesi_html(b, d, teklif),
        }
    )
    # `SP CRM Teklif Baglantisi` iç tablodur. Teklifin fırsatı yukarıda görme kuralından geçti.
    belge.insert(ignore_permissions=True)
    denetim.denetim_yaz(b, "kayit-degisikligi", f"{kod} numaralı teklif için web bağlantısı oluşturdu.", _denetim_kaydi(kod))
    return baglanti_satiri(belirtec, bitis, b.proje)


def baglanti_iptal(b: Baglam, kod: str) -> None:
    """Teklifin geçerli bağlantısını iptal eder. Geçerli bağlantı yoksa 404 verir."""
    yazma_izni(b, "teklif-ekle")
    teklif = _gorunen_teklif(Depo(b), kod)
    if not teklif["baglanti"]:
        raise kayit_yok()
    # İç tablo. Teklifin fırsatı yukarıda görme kuralından geçti. Teklifin bütün geçerli bağlantıları kapanır.
    for ad in frappe.get_all(TABLO, filters={"teklif": kod, "iptal": 0}, pluck="name", limit=OKUMA_SINIRI):
        frappe.db.set_value(TABLO, ad, "iptal", 1)
    denetim.denetim_yaz(b, "kayit-degisikligi", f"{kod} numaralı teklifin web bağlantısını iptal etti.", _denetim_kaydi(kod))


SATIR_ALANLARI = ["name", "teklif", "belirtec_ozeti", "iptal", "bitis_tarihi", "belge_html", "olusturan", "ilk_acilma", "onay_zamani"]


def satir_oku(belirtec: str, kilitle: bool = False):
    """Geçerli bağlantıyı belirtecin özetiyle bulur. Bağlantı geçerli değilse 404 verir."""
    if not isinstance(belirtec, str) or not BELIRTEC_DESENI.match(belirtec):
        raise gecersiz()
    aranan = ozet(belirtec)
    # Açık uç: oturum yoktur. Tek kayıt, belirtecin özetiyle okunur.
    s = frappe.db.get_value(TABLO, {"belirtec_ozeti": aranan}, SATIR_ALANLARI, as_dict=True, for_update=kilitle)
    # Karşılaştırma sabit sürede yapılır.
    bulundu = bool(s) and hmac.compare_digest(str(s.belirtec_ozeti), aranan)
    if not bulundu or s.iptal or gun(s.bitis_tarihi) < bugun():
        raise gecersiz()
    return s


@rate_limit(limit=ACIK_UC_SINIRI, seconds=ACIK_UC_SURESI)
def _sinirli(is_):
    """İstek sayısını Frappe'nin sınırlayıcısı sayar."""
    return is_()


def sayacla(is_):
    """Açık ucun işini istek sınırıyla yapar. Sınırı aşan istek 429 alır. Okuma ve onay aynı sayacı kullanır."""
    # Frappe sayacın anahtarını `cmd` değerinden ve isteğin adresinden kurar.
    # `cmd` burada sabitlenir. Böylece istemci sorguya başka bir `cmd` yazarak yeni sayaç açamaz.
    onceki = frappe.local.form_dict.get("cmd")
    frappe.local.form_dict["cmd"] = SAYAC_ADI
    try:
        return _sinirli(is_)
    except frappe.RateLimitExceededError as hata:
        frappe.clear_messages()
        raise cok_istek() from hata
    finally:
        frappe.local.form_dict["cmd"] = onceki
