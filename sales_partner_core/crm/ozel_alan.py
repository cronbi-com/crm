"""Özel alan tanımları: işletme sahibi bir kayıt formuna alan ekler, alanı düzenler, kapatır ve açar.

Alan aday, fırsat, kurum ya da kişi formuna eklenir. Alanın formu ve türü sonradan değişmez.

Kural ön yüzün örnek API'sindeki kuraldır. Kaynak: `crmOzelAlan.ts`.
- Tanımları yalnız işletme sahibi görür ve değiştirir.
- Alanın sabit adını sunucu üretir. Aynı formda aynı adla ikinci alan açılmaz.
- Sabit ad bütün formlarda tektir. Ad başka formda kullanılıyorsa sabit ada formun kodu eklenir.
- Seçim alanı en az 2 seçenek ister. Eski seçeneğin kodu değişmez. Böylece kayıtlı değer bozulmaz.
- Kullanılmayan alan kapatılır. Kapalı alanın değerleri kayıtta kalır.
- Kapalı ve hiçbir kayıtta dolu olmayan alan silinebilir: `silme.py`. Silinen alanın sabit adı yeniden kullanılmaz.

Tanımlar `SP CRM Ozel Alan` tablosunda durur. Değerler kaydın `sp_ozel` alanında JSON olarak durur.
Bu alan aday, fırsat, kurum ve kişi kaydında vardır.
Frappe'nin `Custom Field` kaydı kullanılmaz. O kayıt tablonun yapısını istek içinde değiştirir.
MariaDB yapı değişikliğinde işlemi kendiliğinden kesinleştirir. Böyle bir istek geri alınamaz.
"""

import json
import re
import unicodedata

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok
from sales_partner_core.bicim import gun_metni, kucuk, json_kaydi
from sales_partner_core.crm import denetim, silme_deposu
from sales_partner_core.crm.kayitlar import nesne, surum_eski
from sales_partner_core.crm.sabitler import TABLOLAR
from sales_partner_core.crm.sema import OZEL_ALAN_HEDEF_ADLARI, OZEL_ALAN_TUR_ADLARI, form_semasi, semayla_dogrula
from sales_partner_core.crm.yetki import sahip_baglami, varsayilan_proje

TABLO = "SP CRM Ozel Alan"
TUR_ADLARI = OZEL_ALAN_TUR_ADLARI
EN_COK_SECENEK = 20
SECENEK_EN_UZUN = 60
# Alanın eklenebildiği formlar ve adları. Sıra sözleşmedeki sıradır. Tek kaynak `sema.py` dosyasıdır.
HEDEF_ADLARI = OZEL_ALAN_HEDEF_ADLARI
# Formların temel alanları. Özel alan kendi formunda bu adları alamaz.
TEMEL_ALANLAR = {
    "aday": {"ad", "kurum_adi", "telefon", "eposta", "kaynak", "ihtiyac", "sahip_kodu", "unvan", "sehir", "ilce", "is_merkezi"},
    "firsat": {"ad", "kurum_kodu", "kisi_kodu", "tutar", "beklenen_kapanis", "ihtiyac", "sahip_kodu"},
    "kurum": {"ad", "sektor", "sehir", "ilce", "is_merkezi", "ust_kurum_kodu"},
    "kisi": {"ad", "unvan", "telefon", "eposta", "kurum_kodu"},
}
TURKCE_HARFLER = str.maketrans("çğıöşü", "cgiosu")
ALANLAR = ["name", "anahtar", "proje", "hedef", "etiket", "tur", "secenekler", "zorunlu", "etkin", "sira", "modified"]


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


def butun_anahtarlar() -> set[str]:
    """Sitedeki bütün sabit adlar. Sabit ad kaydın adıdır ve bütün projelerde tektir."""
    # Sistem işi: yalnız sabit ad okunur. Yanıta başka projenin alanı çıkmaz.
    # Silinen alan geri alınabilir. Sabit adı dolu sayılır.
    silinenler = [s.kod for s in silme_deposu.silinenleri_oku({"tur": "ozel-alanlar"}, ["kod"])]
    return {*frappe.get_all(TABLO, pluck="name", limit=5000), *silinenler}


def tanimlar(proje: str | None) -> list[dict]:
    """Projenin bütün özel alan tanımları, eklenme sırasıyla. Her proje yalnız kendi alanlarını görür.

    Projesi yazılmamış eski tanım sitenin varsayılan projesine aittir. Varsayılan proje belirsizse o tanım görünmez.
    """
    if not proje:
        return []
    eski_de = varsayilan_proje() == proje
    # Sistem işi: tanım tablosu iç tablodur. Form şeması tanımı projenin her kullanıcısına açık alan olarak verir.
    satirlar = frappe.get_all(TABLO, fields=ALANLAR, order_by="sira asc, creation asc, name asc", limit=5000)
    satirlar = [s for s in satirlar if s.proje == proje or (not s.proje and eski_de)]
    return [
        {
            "anahtar": s.anahtar,
            # Eski kayıtta hedef boştur. O alanlar aday formunun alanlarıdır.
            "hedef": s.hedef if s.hedef in HEDEF_ADLARI else "aday",
            "etiket": s.etiket,
            "tur": s.tur,
            "secenekler": _secenekler(s.secenekler),
            "zorunlu": bool(s.zorunlu),
            "etkin": bool(s.etkin),
            "surum": str(s.modified),
        }
        for s in satirlar
    ]


def etkin_tanimlar(proje: str | None) -> list[dict]:
    """Projenin açık özel alanları, bütün formlar için. Kapalı alan hiçbir yerde görünmez."""
    return [t for t in tanimlar(proje) if t["etkin"]]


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
    return json_kaydi(ozel) if ozel else None


def degerleri_birlestir(etkin: list[dict], alanlar: dict, eski: dict) -> str | None:
    """Düzenleme formundan gelen özel değerleri eski değerlerle birleştirir. Saklanacak JSON metnini döner.

    Form bütün alanlarıyla gelir. Açık alanın gelmeyen değeri boşalır.
    Kapalı alanın eski değeri kayıtta kalır. Alan yeniden açılınca değer yeniden görünür.
    """
    acik = {t["anahtar"] for t in etkin}
    yeni = {anahtar: deger for anahtar, deger in eski.items() if anahtar not in acik}
    for t in etkin:
        deger = alanlar.get(t["anahtar"])
        if isinstance(deger, str | int | float | bool):
            yeni[t["anahtar"]] = deger
    return json_kaydi(yeni) if yeni else None


def ham_degerler(etkin: list[dict], ozel: dict) -> dict:
    """Açık özel alanların ham değerleri. Düzenleme formu bu değerlerle açılır."""
    return {t["anahtar"]: ozel[t["anahtar"]] for t in etkin if t["anahtar"] in ozel}


def gorunen_degerler(etkin: list[dict], ozel: dict) -> list[dict]:
    """Kayıt sayfasında yazan özel alanlar. Değeri olmayan alan listeye girmez."""
    return [
        {"anahtar": t["anahtar"], "etiket": t["etiket"], "deger": deger_metni(t, ozel[t["anahtar"]])}
        for t in etkin
        if t["anahtar"] in ozel
    ]


# --- Uçlar -----------------------------------------------------------------------------


def ad_var() -> ApiHatasi:
    return ApiHatasi(409, "ad-var", "Bu formda bu adla bir alan zaten var.")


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


def silme_engelleri(liste: list[dict]) -> dict[str, str]:
    """Kapalı ve dolu alanların neden silinemediği. Anahtar alanın sabit adıdır. Boş ve açık alan sözlükte yoktur.

    Tablo form başına bir kez okunur, alan başına okunmaz. Bir formda kapalı alan yoksa tablosu hiç okunmaz.
    Cümle silme ucunun `alan-dolu` cümlesiyle aynıdır: `silme.py`.
    """
    engeller = {}
    for hedef in HEDEF_ADLARI:
        kapali = [t["anahtar"] for t in liste if t["hedef"] == hedef and not t["etkin"]]
        if not kapali:
            continue
        # Sistem işi: yalnız dolu kayıtların sayısı okunur. Sabit ad harf, rakam ve alt çizgiden oluşur.
        # Bozuk JSON `null` verir ve sayılmaz.
        sayimlar = ", ".join(["sum(json_contains_path(sp_ozel, 'one', %s))"] * len(kapali))
        sayilar = frappe.db.sql(
            f"select {sayimlar} from `tab{TABLOLAR[hedef]}` where sp_ozel is not null and sp_ozel != ''",
            tuple(f'$."{anahtar}"' for anahtar in kapali),
        )[0]
        for anahtar, sayi in zip(kapali, sayilar, strict=True):
            if sayi:
                engeller[anahtar] = f"Bu alan {int(sayi)} kayıtta dolu. Alan silinirse bilgi kaybolur. Alanı kapalı bırakın."
    return engeller


def tanim_satiri(t: dict, engeller: dict[str, str]) -> dict:
    return {
        "hedef": t["hedef"],
        "hedef_adi": HEDEF_ADLARI[t["hedef"]],
        "anahtar": t["anahtar"],
        "etiket": t["etiket"],
        "tur": t["tur"],
        "tur_adi": TUR_ADLARI[t["tur"]],
        "secenekler": [s["ad"] for s in t["secenekler"]],
        "zorunlu": t["zorunlu"],
        "etkin": t["etkin"],
        "cumle": f"{TUR_ADLARI[t['tur']]} alanı. Doldurmak zorunlu{'' if t['zorunlu'] else ' değil'}.",
        "silme_engeli": engeller.get(t["anahtar"]),
        "surum": t["surum"],
    }


def ozel_alan_listesi(b: Baglam) -> dict:
    sahip_baglami(b)
    hepsi = tanimlar(b.proje)
    engeller = silme_engelleri(hepsi)
    # Alanlar kayıt türüne göre gruplanır. Alanı olmayan grup da listededir.
    gruplar = []
    for hedef, ad in HEDEF_ADLARI.items():
        grup = [t for t in hepsi if t["hedef"] == hedef]
        acik = len([t for t in grup if t["etkin"]])
        gruplar.append(
            {
                "hedef": hedef,
                "hedef_adi": ad,
                "cumle": f"{ad} formunda açık özel alan yok." if acik == 0 else f"{ad} formunda {acik} özel alan açık.",
                "alanlar": [tanim_satiri(t, engeller) for t in grup],
            }
        )
    acik = len([t for t in hepsi if t["etkin"]])
    return {
        "gruplar": gruplar,
        "alanlar": [satir for g in gruplar for satir in g["alanlar"]],
        "cumle": "Hiçbir formda açık özel alan yok." if acik == 0 else f"Bütün formlarda {acik} özel alan açık.",
    }


def _satir(b: Baglam, anahtar: str) -> dict:
    t = next(t for t in tanimlar(b.proje) if t["anahtar"] == anahtar)
    return tanim_satiri(t, silme_engelleri([t]))


def ozel_alan_ekle(b: Baglam, govde) -> dict:
    sahip_baglami(b)
    alanlar, mesaj = semayla_dogrula(form_semasi("ozel-alan", {}), nesne(nesne(govde).get("alanlar")))
    if mesaj:
        raise ApiHatasi(400, "alan-gecersiz", mesaj)
    etiket = alanlar["etiket"]
    tur = alanlar["tur"]
    # Hedef verilmezse alan aday formuna eklenir. Eski istemci böyle çalışmaya devam eder.
    hedef = alanlar.get("hedef") or "aday"
    temel_ad = sabit_ad(etiket)
    hepsi = tanimlar(b.proje)
    ayni_formda = any(t["hedef"] == hedef and kucuk(t["etiket"]) == kucuk(etiket) for t in hepsi)
    if temel_ad in TEMEL_ALANLAR[hedef] or ayni_formda:
        raise ad_var()
    # Sabit ad bütün formlarda tektir. Ad başka formda varsa sabit ada formun kodu eklenir.
    # Sabit ad kaydın adıdır. Bu yüzden başka projenin kullandığı ad da dolu sayılır.
    dolu = butun_anahtarlar()
    anahtar = f"{temel_ad}_{hedef}" if temel_ad in dolu else temel_ad
    ek = 2
    while anahtar in dolu:
        anahtar = f"{temel_ad}_{hedef}_{ek}"
        ek += 1
    secenekler = secenekleri_oku(alanlar.get("secenekler"), []) if tur == "secim" else []
    frappe.get_doc(
        {
            "doctype": TABLO,
            "anahtar": anahtar,
            "proje": b.proje,
            "hedef": hedef,
            "etiket": etiket,
            "tur": tur,
            "secenekler": json_kaydi(secenekler),
            "zorunlu": 1 if alanlar.get("zorunlu") is True else 0,
            "etkin": 1,
            "sira": len(hepsi) + 1,
        }
        # Sistem işi: tanımı yalnız işletme sahibi ekler. Rolü yukarıdaki `sahip_baglami` denetledi.
    ).insert(ignore_permissions=True)
    denetim.denetim_yaz(b, "ayar", f"“{etiket}” adlı özel alanı ekledi.")
    return _satir(b, anahtar)


def ozel_alan_guncelle(b: Baglam, anahtar: str, govde) -> dict:
    sahip_baglami(b)
    # Liste yalnız çağıranın projesinin alanlarını taşır. Başka projenin alanı bulunamaz.
    hepsi = tanimlar(b.proje)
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
        # Ad denetimi yalnız alanın kendi formunda yapılır. Hedef değişmez.
        ayni_ad = any(
            t is not alan and t["hedef"] == alan["hedef"] and kucuk(t["etiket"]) == kucuk(yeni_etiket) for t in hepsi
        )
        if ayni_ad:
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
        belge.secenekler = json_kaydi(yeni_secenekler)
    if yeni_zorunlu is not None:
        belge.zorunlu = 1 if yeni_zorunlu else 0
    if isinstance(etkin, bool):
        belge.etkin = 1 if etkin else 0
    belge.save(ignore_permissions=True)
    yapilan = "değiştirdi"
    if govde.get("alanlar") is None:
        yapilan = "açtı" if belge.etkin else "kapattı"
    denetim.denetim_yaz(b, "ayar", f"“{belge.etiket}” adlı özel alanı {yapilan}.")
    return _satir(b, anahtar)
