"""Özel alan tanımları: işletme sahibi aday formuna alan ekler, alanı düzenler, kapatır ve açar.

Kural ön yüzün örnek API'sindeki kuraldır. Kaynak: `crmOzelAlan.ts`.
- Tanımları yalnız işletme sahibi görür ve değiştirir.
- Alanın sabit adını sunucu üretir. Aynı adla ikinci alan açılmaz.
- Seçim alanı en az 2 seçenek ister. Eski seçeneğin kodu değişmez. Böylece kayıtlı değer bozulmaz.
- Alan silinmez, kapatılır. Kapalı alanın değerleri kayıtta kalır.

Tanımlar `SP CRM Ozel Alan` tablosunda durur. Değerler aday kaydının `sp_ozel` alanında JSON olarak durur.
Frappe'nin `Custom Field` kaydı kullanılmaz. O kayıt tablonun yapısını istek içinde değiştirir.
MariaDB yapı değişikliğinde işlemi kendiliğinden kesinleştirir. Böyle bir istek geri alınamaz.
"""

import json
import re
import unicodedata

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok
from sales_partner_core.bicim import gun_metni, kucuk
from sales_partner_core.crm import denetim
from sales_partner_core.crm.kayitlar import nesne, surum_eski
from sales_partner_core.crm.sema import OZEL_ALAN_TUR_ADLARI, form_semasi, semayla_dogrula
from sales_partner_core.crm.yetki import sahip_baglami

TABLO = "SP CRM Ozel Alan"
TUR_ADLARI = OZEL_ALAN_TUR_ADLARI
EN_COK_SECENEK = 20
SECENEK_EN_UZUN = 60
# Aday formunun temel alanları. Özel alan bu adları alamaz.
TEMEL_ALANLAR = {"ad", "kurum_adi", "telefon", "eposta", "kaynak", "ihtiyac", "sahip_kodu"}
TURKCE_HARFLER = str.maketrans("çğıöşü", "cgiosu")
ALANLAR = ["name", "anahtar", "etiket", "tur", "secenekler", "zorunlu", "etkin", "sira", "modified"]


def sabit_ad(ad: str) -> str:
    """Addan sabit ad üretir: küçük harf, Türkçe harfsiz, kelimeler alt çizgiyle ayrılır."""
    metin = unicodedata.normalize("NFD", kucuk(ad).translate(TURKCE_HARFLER))
    metin = "".join(harf for harf in metin if not unicodedata.category(harf).startswith("M"))
    return re.sub(r"^_+|_+$", "", re.sub(r"[^a-z0-9]+", "_", metin))[:40] or "alan"


def _secenekler(deger) -> list[dict]:
    try:
        liste = json.loads(deger) if deger else []
    except ValueError:
        return []
    return [s for s in liste if isinstance(s, dict) and "kod" in s and "ad" in s] if isinstance(liste, list) else []


def tanimlar() -> list[dict]:
    """Bütün özel alan tanımları, eklenme sırasıyla."""
    # Sistem işi: tanım tablosu iç tablodur. Form şeması tanımı her kullanıcıya açık alan olarak verir.
    satirlar = frappe.get_all(TABLO, fields=ALANLAR, order_by="sira asc, creation asc, name asc", limit=500)
    return [
        {
            "anahtar": s.anahtar,
            "etiket": s.etiket,
            "tur": s.tur,
            "secenekler": _secenekler(s.secenekler),
            "zorunlu": bool(s.zorunlu),
            "etkin": bool(s.etkin),
            "surum": str(s.modified),
        }
        for s in satirlar
    ]


def etkin_tanimlar() -> list[dict]:
    """Aday formunda açık olan özel alanlar. Kapalı alan hiçbir yerde görünmez."""
    return [t for t in tanimlar() if t["etkin"]]


def deger_metni(tanim: dict, deger) -> str:
    """Özel alanın ekranda yazan değeri.

    Seçim alanında seçeneğin adı, tarih alanında gün adıyla tarih, evet ya da hayır alanında
    "Evet" ya da "Hayır" yazar.
    """
    if tanim["tur"] == "evet-hayir":
        return "Evet" if deger is True else "Hayır"
    if tanim["tur"] == "secim":
        return next((s["ad"] for s in tanim["secenekler"] if s["kod"] == deger), str(deger))
    if tanim["tur"] == "tarih" and isinstance(deger, str):
        return gun_metni(deger)
    return sayi_yaz(deger)


def sayi_yaz(deger) -> str:
    """Sayıyı ve metni yazar. Tam sayı ondalık kısım olmadan yazılır: 8,0 sayısı "8" olur."""
    if isinstance(deger, float) and deger.is_integer():
        return str(int(deger))
    return str(deger)


def degerleri_oku(ham) -> dict:
    """Aday kaydındaki `sp_ozel` alanını sözlüğe çevirir. Bozuk değer boş sözlük sayılır."""
    try:
        deger = json.loads(ham) if ham else {}
    except ValueError:
        return {}
    return deger if isinstance(deger, dict) else {}


def degerleri_sec(etkin: list[dict], alanlar: dict) -> str | None:
    """Doğrulanmış form değerlerinden özel alan değerlerini seçer. Saklanacak JSON metnini döner."""
    ozel = {
        t["anahtar"]: alanlar[t["anahtar"]]
        for t in etkin
        if isinstance(alanlar.get(t["anahtar"]), str | int | float | bool)
    }
    return json.dumps(ozel, ensure_ascii=False) if ozel else None


def gorunen_degerler(etkin: list[dict], ozel: dict) -> list[dict]:
    """Aday sayfasında yazan özel alanlar. Değeri olmayan alan listeye girmez."""
    return [
        {"anahtar": t["anahtar"], "etiket": t["etiket"], "deger": deger_metni(t, ozel[t["anahtar"]])}
        for t in etkin
        if t["anahtar"] in ozel
    ]


# --- Uçlar -----------------------------------------------------------------------------


def ad_var() -> ApiHatasi:
    return ApiHatasi(409, "ad-var", "Bu adla bir alan zaten var.")


def secenekleri_oku(metin, eskiler: list[dict]) -> list[dict]:
    """Çok satırlı metni seçeneklere çevirir. Boş ve yinelenen satır atılır."""
    adlar: list[str] = []
    for satir in re.split(r"\r?\n", metin) if isinstance(metin, str) else []:
        ad = satir.strip()
        if ad and not any(kucuk(x) == kucuk(ad) for x in adlar):
            adlar.append(ad)
    if len(adlar) < 2:
        raise ApiHatasi(
            400, "secenek-eksik", "Seçim alanı için en az 2 seçenek yazın. Her seçeneği ayrı satıra yazın."
        )
    if len(adlar) > EN_COK_SECENEK or any(len(ad) > SECENEK_EN_UZUN for ad in adlar):
        raise ApiHatasi(
            400,
            "secenek-cok",
            f"En çok {EN_COK_SECENEK} seçenek yazın. Bir seçenek en çok {SECENEK_EN_UZUN} harf olabilir.",
        )
    kodlar: set[str] = set()
    sonuc = []
    for ad in adlar:
        kod = next((s["kod"] for s in eskiler if kucuk(s["ad"]) == kucuk(ad)), None) or sabit_ad(ad)
        ek = 2
        while kod in kodlar:
            kod = f"{sabit_ad(ad)}_{ek}"
            ek += 1
        kodlar.add(kod)
        sonuc.append({"kod": kod, "ad": ad})
    return sonuc


def tanim_satiri(t: dict) -> dict:
    return {
        "anahtar": t["anahtar"],
        "etiket": t["etiket"],
        "tur": t["tur"],
        "tur_adi": TUR_ADLARI[t["tur"]],
        "secenekler": [s["ad"] for s in t["secenekler"]],
        "zorunlu": t["zorunlu"],
        "etkin": t["etkin"],
        "cumle": f"{TUR_ADLARI[t['tur']]} alanı. Doldurmak zorunlu{'' if t['zorunlu'] else ' değil'}.",
        "surum": t["surum"],
    }


def ozel_alan_listesi(b: Baglam) -> dict:
    sahip_baglami(b)
    hepsi = tanimlar()
    acik = len([t for t in hepsi if t["etkin"]])
    return {
        "alanlar": [tanim_satiri(t) for t in hepsi],
        "cumle": "Aday formunda açık özel alan yok." if acik == 0 else f"Aday formunda {acik} özel alan açık.",
    }


def _bul(anahtar: str) -> dict:
    return next(t for t in tanimlar() if t["anahtar"] == anahtar)


def ozel_alan_ekle(b: Baglam, govde) -> dict:
    sahip_baglami(b)
    alanlar, mesaj = semayla_dogrula(form_semasi("ozel-alan", {}), nesne(nesne(govde).get("alanlar")))
    if mesaj:
        raise ApiHatasi(400, "alan-gecersiz", mesaj)
    etiket = alanlar["etiket"]
    tur = alanlar["tur"]
    anahtar = sabit_ad(etiket)
    hepsi = tanimlar()
    if anahtar in TEMEL_ALANLAR or any(t["anahtar"] == anahtar or kucuk(t["etiket"]) == kucuk(etiket) for t in hepsi):
        raise ad_var()
    secenekler = secenekleri_oku(alanlar.get("secenekler"), []) if tur == "secim" else []
    frappe.get_doc(
        {
            "doctype": TABLO,
            "anahtar": anahtar,
            "etiket": etiket,
            "tur": tur,
            "secenekler": json.dumps(secenekler, ensure_ascii=False),
            "zorunlu": 1 if alanlar.get("zorunlu") is True else 0,
            "etkin": 1,
            "sira": len(hepsi) + 1,
        }
        # Sistem işi: tanımı yalnız işletme sahibi ekler. Rolü yukarıdaki `sahip_baglami` denetledi.
    ).insert(ignore_permissions=True)
    denetim.denetim_yaz(b, "ayar", f"“{etiket}” adlı özel alanı ekledi.")
    return tanim_satiri(_bul(anahtar))


def ozel_alan_guncelle(b: Baglam, anahtar: str, govde) -> dict:
    sahip_baglami(b)
    hepsi = tanimlar()
    alan = next((t for t in hepsi if t["anahtar"] == anahtar), None)
    if not alan:
        raise kayit_yok()
    govde = nesne(govde)
    etkin = govde.get("etkin")
    if govde.get("alanlar") is None and not isinstance(etkin, bool):
        raise ApiHatasi(400, "alan-eksik", "Değişecek bilgiyi gönderin.")
    yeni_etiket = yeni_secenekler = yeni_zorunlu = None
    if govde.get("alanlar") is not None:
        alanlar, mesaj = semayla_dogrula(form_semasi("ozel-alan-duzenle", {}), nesne(govde["alanlar"]))
        if mesaj:
            raise ApiHatasi(400, "alan-gecersiz", mesaj)
        yeni_etiket = alanlar["etiket"]
        if any(t is not alan and kucuk(t["etiket"]) == kucuk(yeni_etiket) for t in hepsi):
            raise ad_var()
        if alan["tur"] == "secim":
            yeni_secenekler = secenekleri_oku(alanlar.get("secenekler"), alan["secenekler"])
        yeni_zorunlu = alanlar.get("zorunlu") is True
    # Sistem işi: tanımı yalnız işletme sahibi değiştirir. Rolü yukarıdaki `sahip_baglami` denetledi.
    belge = frappe.get_doc(TABLO, anahtar, for_update=True)
    if govde.get("surum") != str(belge.modified):
        raise surum_eski()
    if yeni_etiket is not None:
        belge.etiket = yeni_etiket
    if yeni_secenekler is not None:
        belge.secenekler = json.dumps(yeni_secenekler, ensure_ascii=False)
    if yeni_zorunlu is not None:
        belge.zorunlu = 1 if yeni_zorunlu else 0
    if isinstance(etkin, bool):
        belge.etkin = 1 if etkin else 0
    belge.save(ignore_permissions=True)
    yapilan = "değiştirdi"
    if govde.get("alanlar") is None:
        yapilan = "açtı" if belge.etkin else "kapattı"
    denetim.denetim_yaz(b, "ayar", f"“{belge.etiket}” adlı özel alanı {yapilan}.")
    return tanim_satiri(_bul(anahtar))
