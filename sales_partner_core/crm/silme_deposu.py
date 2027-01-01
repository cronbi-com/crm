"""Silinen kaydın saklanması ve geri yazılması.

Kayıt tablolardan gerçekten silinir. Bütün satırları `SP CRM Silinen Kayit` tablosunda JSON olarak durur.
Böylece hiçbir listeye "silinmiş" süzgeci gerekmez ve silinen bilgi hiçbir ekrana, aramaya ve rapora sızmaz.
Geri almada satırlar aynı ad, aynı kod, aynı tarih ve aynı sahiple geri yazılır.

Frappe'nin `delete_doc` işlevi kullanılmaz. O işlev dosyayı diskten siler ve silinen satırları geri yazacak bilgiyi saklamaz.
Kayda bağlı tablolar bu dosyada sayılır. Sayılmayan bir tablo kayda bağlıysa kayıt silinmez: `dis_bag`.

Dosyanın `File` satırı silinmez. Satır, silinen kaydın saklandığı satıra bağlanır.
O tabloyu yalnız sistem yöneticisi okur. Dosyanın sahibi de değişir: Frappe dosyayı yükleyen kişiye hep açar.
Bu yüzden dosya Frappe'nin kendi adresinden de açılmaz.

Kancalar ERPNext'in ve öteki uygulamaların kodunu da çalıştırır. O kod veritabanı hatasını yutabilir ya da işlemi bitirebilir.
Bu yüzden silme ve geri alma, son adımdan önce satırların yerinde durduğunu denetler: `islemi_baslat`, `islemi_dogrula`.

Bu dosya yetki ve iş kuralı denetlemez. Onları `silme.py` denetler. İki iş de çağıranın işleminde yapılır.
"""

import datetime
import json
from decimal import Decimal

import frappe
from frappe.model.dynamic_links import get_dynamic_link_map
from frappe.model.rename_doc import get_link_fields

from sales_partner_core.baglam import ApiHatasi
from sales_partner_core.crm.sabitler import TABLOLAR

TABLO = "SP CRM Silinen Kayit"
TALEP = "HD Ticket"
ADAY, FIRSAT, KISI, KURUM = (TABLOLAR[tur] for tur in ("aday", "firsat", "kisi", "kurum"))
TEKLIF, URUN = "SP CRM Teklif", "CRM Product"

# Kaydı (tablo alanı, ad alanı) çiftiyle gösteren tablolar. Satırları kayıtla birlikte silinir.
CIFTLE_BAGLI = (
    ("FCRM Note", "reference_doctype", "reference_docname"),
    ("CRM Task", "reference_doctype", "reference_docname"),
    ("SP CRM Hareket", "belge_turu", "belge_adi"),
    ("SP CRM Ek", "belge_turu", "belge_adi"),
    ("SP CRM Zaman Kaydi", "belge_turu", "belge_adi"),
    ("SP Eposta Gonderimi", "belge_turu", "belge_adi"),
    ("SP Eposta Taslagi", "belge_turu", "belge_adi"),
    ("Communication", "reference_doctype", "reference_name"),
    ("Comment", "reference_doctype", "reference_name"),
    ("CRM Call Log", "reference_doctype", "reference_docname"),
    ("CRM Notification", "reference_doctype", "reference_name"),
    ("CRM Notification", "notification_type_doctype", "notification_type_doc"),
    ("ToDo", "reference_type", "reference_name"),
    ("Version", "ref_doctype", "docname"),
    ("DocShare", "share_doctype", "share_name"),
    ("Tag Link", "document_type", "document_name"),
    ("View Log", "reference_doctype", "reference_name"),
    ("Document Follow", "ref_doctype", "ref_docname"),
    ("Notification Log", "document_type", "document_name"),
    # Başka belgelerin alt satırları. Belgenin kendisi kalır, yalnız bu kaydı gösteren satırı silinir.
    ("Dynamic Link", "link_doctype", "link_name"),
    ("Communication Link", "link_doctype", "link_name"),
    ("Event Participants", "reference_doctype", "reference_docname"),
)
# Kaydı tek alanla gösteren tablolar. Satırları kayıtla birlikte silinir.
ADLA_BAGLI = {
    TEKLIF: (("SP CRM Teklif Baglantisi", "teklif"), ("SP Eposta Gonderimi", "teklif"), ("SP Eposta Taslagi", "teklif")),
    KISI: (("CRM Contacts", "contact"), ("HD Customer Member", "contact_name")),
    TALEP: (
        ("HD Ticket Comment", "reference_ticket"),
        ("HD Ticket Activity", "ticket"),
        ("HD Notification", "reference_ticket"),
        ("HD Email Feedback", "ticket"),
        ("Helpdesk Ticket Tag Link", "ticket"),
    ),
    "HD Ticket Comment": (("HD Notification", "reference_comment"),),
}
# Kaydın adını değil kodunu taşıyan tablolar.
KODLA_BAGLI = {
    ADAY: (("SP CRM Randevu Baglantisi", "aday_kodu", ""),),
    # Kullanıcının rehberinden bilerek çıkardığı kişi, geri gelince rehbere yeniden yazılmaz.
    KISI: (("SP Rehber Kaydi", "kisi_kodu", " and birakildi = 1"),),
}
KODLU_BILDIRIMLER = ("SP CRM Bildirim", "SP CRM Son Bakilan")
# Bu tabloların satırlarına başka satır bağlanmaz. Tarama burada durur.
YAPRAKLAR = {
    "Version", "DocShare", "Tag Link", "View Log", "Document Follow", "Notification Log", "CRM Notification", "HD Notification",
    "SP CRM Bildirim", "SP CRM Son Bakilan", "SP CRM Zaman Kaydi", "SP Eposta Taslagi", "SP CRM Randevu Baglantisi", "SP Rehber Kaydi",
}  # fmt: skip
# Kalan kaydın silinen kaydı gösteren alanı. Alan boşalır, kayıt geri gelince yeniden dolar.
# Üçüncü değer doluysa alan, tablonun adını taşıyan bir alanla birlikte okunur.
KOPAN = {
    KURUM: ((FIRSAT, "organization"), (KURUM, "sp_ust_kurum"), (KURUM, "tradehub_parent_org"), (TALEP, "sp_kurum")),
    KISI: ((FIRSAT, "contact"), (TALEP, "contact"), (TALEP, "sp_kisi"), ("SP CRM Ek", "kart_kisi"), ("HD Customer", "primary_contact"), ("Issue", "contact")),
    ADAY: ((TALEP, "sp_aday"),),
    FIRSAT: ((TALEP, "sp_firsat"),),
    TEKLIF: ((TEKLIF, "kaynak_teklif"),),
    TALEP: ((TALEP, "merged_with"), (TALEP, "ticket_split_from")),
    "FCRM Note": (("CRM Call Log", "note"),),
    "CRM Task": (("CRM Call Log", "task"),),
}
# Saklanan satırın başka bir kaydı gösteren alanları. Geri almada o kaydın hâlâ durduğu denetlenir.
# Zorunlu alanın kaydı yoksa silinen kayıt geri gelmez. Zorunlu olmayan alan boşalır.
DIS_ALANLAR = {
    FIRSAT: (("organization", KURUM, True), ("contact", KISI, False), ("lead", ADAY, False)),
    KURUM: (("sp_ust_kurum", KURUM, False), ("tradehub_parent_org", KURUM, False)),
    TALEP: (
        ("contact", KISI, False),
        ("sp_kisi", KISI, False),
        ("sp_kurum", KURUM, False),
        ("sp_firsat", FIRSAT, False),
        ("sp_aday", ADAY, False),
        ("merged_with", TALEP, False),
        ("ticket_split_from", TALEP, False),
    ),
    TEKLIF: (("firsat", FIRSAT, True), ("kaynak_teklif", TEKLIF, False)),
    "SP CRM Teklif Kalemi": (("urun", URUN, True),),
    "CRM Products": (("product_code", URUN, True),),
    "CRM Contacts": (("contact", KISI, False),),
    "SP CRM Ek": (("kart_kisi", KISI, False),),
}
_CIFTLER = {}
for _tablo, _tur_alani, _ad_alani in CIFTLE_BAGLI:
    _CIFTLER.setdefault(_tablo, []).append((_tur_alani, _ad_alani))
# Başka belgenin alt satırı olan tablolar. Belge kalmadıysa satır geri yazılmaz.
ALT_SATIRLAR = {"Dynamic Link", "Communication Link", "Event Participants", "CRM Contacts", "HD Customer Member"}
# Frappe'nin kendi tabloları. Adları `tab` ile başlamaz.
ARAMA_DIZINI = "__global_search"
OZEL_TABLOLAR = {"__Auth", ARAMA_DIZINI}
# Kurumun adını düz metin olarak taşıyan alanlar. Alan bağ olmadığı için kurumun adı değişince elle taşınır.
# Adayın kurumu yazıldığı gibi kalan bir metindir ve kuruma bağlanmaz. Site alanı bağa çevirdiyse aday da taşınır.
KURUM_METNI = {KISI: "company_name", ADAY: "organization"}
ISLEM_NOKTASI = "sp_silme_islemi"


# --- İşlemin bütünlüğü -----------------------------------------------------------------


def _yarim_kaldi() -> ApiHatasi:
    """Kanca işlemi geri aldı ya da yarıda kesinleştirdi. Çağıran işlemi bırakır, kullanıcı yeniden dener."""
    from sales_partner_core.rest import KAYIT_MESGUL

    frappe.logger("sales_partner_core").error("Silme ya da geri alma durdu: kanca işlemi bitirdi.")
    return ApiHatasi(409, "kayit-mesgul", KAYIT_MESGUL)


def islemi_baslat() -> None:
    frappe.db.savepoint(ISLEM_NOKTASI)


def islemi_dogrula() -> None:
    """`islemi_baslat` işleminin hâlâ sürdüğünü denetler. Nokta, işlem geri alınınca ya da kesinleşince silinir."""
    try:
        frappe.db.release_savepoint(ISLEM_NOKTASI)
    except frappe.db.OperationalError as hata:
        raise _yarim_kaldi() from hata


def _arsivi_dogrula(silinen_kod: str) -> None:
    dolu = frappe.db.sql(f"select 1 from `tab{TABLO}` where name = %s and ifnull(veri, '') != ''", (silinen_kod,))
    if not dolu:
        raise _yarim_kaldi()


def geleni_dogrula(satirlar: list[dict]) -> None:
    """Geri yazılan her satırın tabloda durduğunu denetler. Arşivdeki kopya ancak bundan sonra boşalır."""
    for tablo, adlar in _adlar(satirlar).items():
        if frappe.db.sql(f"select count(*) from `tab{tablo}` where name in %s", (tuple(sorted(adlar)),))[0][0] != len(adlar):
            raise _yarim_kaldi()


# --- Okuma -----------------------------------------------------------------------------


def _var(tablo: str) -> bool:
    if tablo in OZEL_TABLOLAR:
        # `table_exists` adın başına `tab` ekler. Bu tabloları Frappe her sitede kurar.
        return tablo in frappe.db.get_tables()
    return bool(frappe.db.table_exists(tablo))


def hazir() -> bool:
    """Silinen kayıt tablosu kurulu mu? Tabloyu `bench migrate` kurar. Tablo yokken silme kapalıdır, öteki işler sürer."""
    return _var(TABLO)


def hazir_olmali() -> None:
    if not hazir():
        raise ApiHatasi(409, "silme-hazir-degil", "Silme bu sitede henüz açılmadı. Yöneticinize haber verin.")


def silinenleri_oku(suzgec: dict, alanlar: list[str]) -> list:
    """Geri alınmamış silinen kayıtlar. Tablo yoksa liste boştur.

    Ürün, özel alan ve dosya işleri bu listeye bakar. Tablonun eksik olması o işleri durdurmaz.
    """
    if not hazir():
        return []
    # Sistem işi: tablo iç tablodur. Çağıran yalnız kod, proje ve dosya adı okur.
    return frappe.get_all(TABLO, filters={**suzgec, "geri_alindi": 0}, fields=alanlar, order_by="creation asc, name asc", limit=0)


def _sutunu_var(tablo: str, alan: str) -> bool:
    return _var(tablo) and alan in frappe.db.get_table_columns(tablo)


def _sql_adi(tablo: str) -> str:
    return f"`{tablo}`" if tablo in OZEL_TABLOLAR else f"`tab{tablo}`"


def _oku(tablo: str, kosul: str, degerler) -> list[dict]:
    # Tablo ve alan adları bu dosyadaki sabitlerden ve Frappe'nin tablo tanımından gelir. Değerler ayrı gider.
    return [dict(s) for s in frappe.db.sql(f"select * from {_sql_adi(tablo)} where {kosul}", degerler, as_dict=True)]


def kilitle(tablo: str, ad) -> dict | None:
    """Kaydı kilitler ve en yeni hâlini okur. Kayıt yoksa `None` döner.

    Önceki okumalar bırakılır. Kilitten sonraki okumalar böylece kilit anındaki veriyi görür.
    Çağıran o ana kadar hiçbir şey yazmamış olmalıdır.
    """
    frappe.db.rollback()
    satirlar = frappe.db.sql(f"select * from {_sql_adi(tablo)} where name = %s for update", (ad,), as_dict=True)
    return dict(satirlar[0]) if satirlar else None


def topla(tablo: str, ad) -> list[dict]:
    """Kaydın ve ona bağlı bütün satırların listesi. İlk satır kaydın kendisidir.

    Her öğe `{"tablo": ..., "d": {sütun: değer}}` biçimindedir. Bağlı satıra bağlı olan satırlar da gelir.
    Örnek: görevin yorumu ve e-postanın alıcı satırları.
    """
    sonuc: list[dict] = []
    gorulen: set[tuple[str, str]] = set()

    def ekle(tablo_: str, satirlar: list[dict]) -> list[dict]:
        yeni = []
        for s in satirlar:
            anahtar = (tablo_, str(s["name"]) if tablo_ not in OZEL_TABLOLAR else f"{s['doctype']}:{s['name']}:{s.get('fieldname')}")
            if anahtar not in gorulen:
                gorulen.add(anahtar)
                sonuc.append({"tablo": tablo_, "d": s})
                yeni.append(s)
        return yeni

    kat = {tablo: ekle(tablo, _oku(tablo, "name = %s", (ad,)))}
    while kat:
        sonraki: dict[str, list[dict]] = {}
        for ust, satirlar in kat.items():
            if not satirlar:
                continue
            adlar = [str(s["name"]) for s in satirlar]
            for bagli, kosul, degerler in _bagli_sorgular(ust, adlar, satirlar):
                yeni = ekle(bagli, _oku(bagli, kosul, degerler))
                if yeni and bagli not in YAPRAKLAR and bagli not in OZEL_TABLOLAR and bagli not in ALT_SATIRLAR:
                    sonraki.setdefault(bagli, []).extend(yeni)
        kat = sonraki
    return sonuc


def tazele(satirlar: list[dict]) -> list[dict]:
    """Toplanan satırları kilitler ve en yeni hâlini okur. O anda silinen satır listeden çıkar.

    Aynı anda düzeltilen notun eski metni saklanmaz. Kök satırı `kilitle` zaten kilitledi.
    """
    yeni: dict[tuple[str, str], dict] = {}
    for tablo, adlar in sorted(_adlar(satirlar).items()):
        for s in frappe.db.sql(f"select * from `tab{tablo}` where name in %s order by name for update", (tuple(sorted(adlar)),), as_dict=True):
            yeni[tablo, str(s["name"])] = dict(s)
    sonuc = []
    for s in satirlar:
        if s["tablo"] in OZEL_TABLOLAR:
            sonuc.append(s)
        elif (s["tablo"], str(s["d"]["name"])) in yeni:
            sonuc.append({"tablo": s["tablo"], "d": yeni[s["tablo"], str(s["d"]["name"])]})
    return sonuc


def dislari_kilitle(veri: dict) -> None:
    """Geri gelecek kaydın bağlı olduğu kayıtları kilitler. Üst kayıt o sırada silinirse yetim satır kalırdı."""
    for tablo in sorted(veri.get("dis", {})):
        if _var(tablo):
            adlar = {bugunku_ad(tablo, ad, bilgi.get("kod")) for ad, bilgi in veri["dis"][tablo].items()} - {None}
            if adlar:
                frappe.db.sql(f"select name from `tab{tablo}` where name in %s order by name for update", (tuple(sorted(adlar)),))


def bugunku_ad(tablo: str, ad, kod: str | None) -> str | None:
    """Saklanan bağın gösterdiği kaydın bugünkü adı. Kayıt artık yoksa `None` döner.

    Kod biliniyorsa yalnız koda bakılır. Aynı ad bu arada başka bir kayda, hatta başka projenin kaydına geçmiş olabilir.
    """
    if not _var(tablo):
        return None
    if kod and _sutunu_var(tablo, "sp_kod"):
        bulunan = frappe.db.get_value(tablo, {"sp_kod": kod}, "name")
    else:
        bulunan = frappe.db.get_value(tablo, {"name": ad}, "name")
    return str(bulunan) if bulunan else None


def _bagli_sorgular(ust: str, adlar: list[str], satirlar: list[dict]):
    """Bu tablodaki kayıtlara bağlı satırların sorguları: (tablo, koşul, değerler)."""
    adlar = tuple(adlar)
    if not frappe.get_meta(ust).istable:
        for alan in frappe.get_meta(ust).get_table_fields():
            if _var(alan.options):
                yield alan.options, "parenttype = %s and parent in %s", (ust, adlar)
    for tablo, tur_alani, ad_alani in CIFTLE_BAGLI:
        if _sutunu_var(tablo, ad_alani):
            yield tablo, f"`{tur_alani}` = %s and `{ad_alani}` in %s", (ust, adlar)
    for tablo, alan in ADLA_BAGLI.get(ust, ()):
        if _sutunu_var(tablo, alan):
            yield tablo, f"`{alan}` in %s", (adlar,)
    kodlar = tuple(s.get("sp_kod") for s in satirlar if s.get("sp_kod")) or (adlar if ust == TEKLIF else ())
    if kodlar:
        for tablo, alan, ek in KODLA_BAGLI.get(ust, ()):
            if _var(tablo):
                yield tablo, f"`{alan}` in %s{ek}", (kodlar,)
        # Kodun öneki türü de belirler. Örnek: ADY-0001 yalnız adaydır.
        for tablo in KODLU_BILDIRIMLER:
            yield tablo, "kayit_kodu in %s", (kodlar,)
        if ust == "CRM Task":
            for kod in kodlar:
                yield "SP CRM Bildirim", "kaynak = %s or kaynak like %s", (f"gorev:{kod}", f"gorev:{kod}:%")
    for tablo in OZEL_TABLOLAR:
        yield tablo, "doctype = %s and name in %s", (ust, adlar)


def kopanlari_bul(satirlar: list[dict]) -> list[dict]:
    """Kalan kayıtların silinen satırları gösteren alanları: `{"tablo", "ad", "kod", "alan", "eski", "hedef"}`."""
    silinen = _adlar(satirlar)
    sonuc = []
    for tablo, adlar in silinen.items():
        hedefler = [(t, a, "") for t, a in KOPAN.get(tablo, ())]
        # Takvim etkinliği kullanıcınındır. Kayıt silinse de etkinlik kalır.
        hedefler.append(("Event", "reference_docname", "reference_doctype"))
        # ERPNext randevusunu görevin kancası kapatır. Randevunun kaydı ERPNext'te kalır.
        hedefler.append(("Appointment", "party", "appointment_with"))
        for kalan, alan, tur_alani in hedefler:
            if not _sutunu_var(kalan, alan):
                continue
            ek, degerler = (f" and `{tur_alani}` = %s", (tuple(adlar), tablo)) if tur_alani else ("", (tuple(adlar),))
            for s in frappe.db.sql(f"select name, `{alan}` as eski from `tab{kalan}` where `{alan}` in %s{ek}", degerler, as_dict=True):
                if str(s.name) not in silinen.get(kalan, ()):
                    kod = kod_ve_ad(kalan, s.name)[0]
                    sonuc.append({"tablo": kalan, "ad": s.name, "kod": kod, "alan": alan, "eski": s.eski, "hedef": tablo})
    return sonuc


def _adlar(satirlar: list[dict]) -> dict[str, set[str]]:
    adlar: dict[str, set[str]] = {}
    for s in satirlar:
        if s["tablo"] not in OZEL_TABLOLAR:
            adlar.setdefault(s["tablo"], set()).add(str(s["d"]["name"]))
    return adlar


def dis_bag(tablo: str, ad) -> str | None:
    """Kaydı gösteren ama bu dosyanın tanımadığı tablo. Yoksa `None` döner.

    Tanınmayan bağ silmeyi durdurur. Yoksa başka bir uygulamanın kaydı boş bir adı gösterirdi.
    """
    taninan = {t for t, *_ in CIFTLE_BAGLI} | set(frappe.get_hooks("ignore_links_on_delete")) | {TABLO}
    alanlar = {(t, a) for t, a in (*ADLA_BAGLI.get(tablo, ()), *KOPAN.get(tablo, ()))}
    kendi_alt_tablolari = {a.options for a in frappe.get_meta(tablo).get_table_fields()}
    for bag in get_link_fields(tablo):
        if bag.parent in taninan or (bag.parent, bag.fieldname) in alanlar or bag.parent in kendi_alt_tablolari:
            continue
        if bag.issingle:
            if str(frappe.db.get_single_value(bag.parent, bag.fieldname) or "") == str(ad):
                return bag.parent
        elif _sutunu_var(bag.parent, bag.fieldname) and _gosteriyor(tablo, ad, bag.parent, f"`{bag.fieldname}` = %s", (str(ad),)):
            return bag.parent
    for bag in get_dynamic_link_map().get(tablo, []):
        if bag.parent in taninan or bag.parent in ("Event", "Appointment") or not _sutunu_var(bag.parent, bag.fieldname):
            continue
        if _gosteriyor(tablo, ad, bag.parent, f"`{bag.options}` = %s and `{bag.fieldname}` = %s", (tablo, str(ad))):
            return bag.parent
    return None


def _gosteriyor(tablo: str, ad, kaynak: str, kosul: str, degerler: tuple) -> bool:
    """Bu tabloda kaydı gösteren satır var mı? Kaydın kendisini göstermesi sayılmaz."""
    if kaynak == tablo:
        kosul, degerler = f"({kosul}) and name != %s", (*degerler, ad)
    return bool(frappe.db.sql(f"select 1 from `tab{kaynak}` where {kosul} limit 1", degerler))


# --- Saklama ---------------------------------------------------------------------------


def _sade_deger(deger):
    """Sütun değerini JSON'a yazılabilir hâle getirir. Aynı sütuna geri yazılınca aynı değeri verir."""
    if isinstance(deger, datetime.timedelta):
        saniye = int(deger.total_seconds())
        return f"{saniye // 3600:02d}:{saniye % 3600 // 60:02d}:{saniye % 60:02d}.{deger.microseconds:06d}"
    if isinstance(deger, datetime.date | datetime.datetime | Decimal):
        return str(deger)
    if isinstance(deger, bytes):
        return deger.decode("utf-8")
    return deger


def _dis_kayitlar(satirlar: list[dict]) -> dict[str, dict[str, dict]]:
    """Satırların gösterdiği, silinmeyen kayıtlar: tablo -> ad -> kod ve ekrandaki ad.

    Kaydın Frappe adı sonradan değişebilir. Geri almada kayıt kodundan yeniden bulunur.
    """
    silinen = _adlar(satirlar)
    sonuc: dict[str, dict[str, dict]] = {}
    for hedef, ad, *_ in _dis_baglar(satirlar):
        if str(ad) not in silinen.get(hedef, ()) and str(ad) not in sonuc.get(hedef, {}):
            kod, gorunen = kod_ve_ad(hedef, ad)
            sonuc.setdefault(hedef, {})[str(ad)] = {"kod": kod, "ad": gorunen}
    return sonuc


def _dis_baglar(satirlar: list[dict]):
    """Satırların başka kayıtları gösteren alanları: (tablo, ad, satır, alan, zorunlu)."""
    kok = satirlar[0]
    for s in satirlar:
        d = s["d"]
        for alan, hedef, zorunlu in DIS_ALANLAR.get(s["tablo"], ()):
            if d.get(alan):
                yield hedef, d[alan], s, alan, zorunlu
        for tur_alani, ad_alani in _CIFTLER.get(s["tablo"], ()):
            if d.get(tur_alani) in (*TABLOLAR.values(), TALEP) and d.get(ad_alani):
                # Kökün bağlı olduğu kayıt zorunludur. Örnek: notun adayı.
                yield d[tur_alani], d[ad_alani], s, ad_alani, s is kok
        # Başka belgenin alt satırı. Belgenin kendisi yerinde durmalıdır.
        if s["tablo"] in ALT_SATIRLAR and d.get("parenttype") and d.get("parent"):
            yield d["parenttype"], d["parent"], s, "parent", False


AD_ALANLARI = {ADAY: "lead_name", FIRSAT: "sp_ad", KISI: "full_name", KURUM: "organization_name", URUN: "product_name", TALEP: "subject"}


def kod_ve_ad(tablo: str, ad) -> tuple[str | None, str]:
    """Kaydın değişmeyen kodu ve ekranda yazan adı."""
    alanlar = ["name"]
    if tablo in AD_ALANLARI:
        alanlar.append(AD_ALANLARI[tablo])
    if _sutunu_var(tablo, "sp_kod"):
        alanlar.append("sp_kod")
    s = frappe.db.get_value(tablo, ad, alanlar, as_dict=True) or {}
    return s.get("sp_kod") or None, s.get(AD_ALANLARI.get(tablo)) or str(ad)


def sakla(satir: dict) -> str:
    """Silinen kaydın boş satırını açar ve kodunu döner. Veriyi `sil` yazar."""
    belge = frappe.get_doc({"doctype": TABLO, **satir})
    # Sistem işi: tablo iç tablodur. Yetkiyi `silme.py` denetledi.
    belge.insert(ignore_permissions=True)
    return belge.name


def sil(silinen_kod: str, satirlar: list[dict], *, plan_geri_alma: bool = False) -> None:
    """Satırları saklar ve tablolardan siler. Kancalar silmeden hemen önce çalışır."""
    _bekleyen_epostalari_durdur(satirlar)
    dosyalar = _dosyalari_bul(satirlar)
    satirlar = satirlar + _paylasimlar(dosyalar)
    veri = {
        "surum": 1,
        "satirlar": [{"tablo": s["tablo"], "d": {alan: _sade_deger(deger) for alan, deger in s["d"].items()}} for s in satirlar],
        "dis": _dis_kayitlar(satirlar),
        "dosyalar": dosyalar,
    }
    if plan_geri_alma:
        veri["plan_geri_alma"] = True
    # ERPNext kişi silinirken `Issue.contact` alanını kendi kancasında boşaltır. Bağ kancadan önce okunur.
    sorunlar = [k for k in kopanlari_bul(satirlar) if k["tablo"] == "Issue"]
    for s in satirlar:
        # Takvim, randevu, rehber ve sohbet kancaları. Kayıt bu sırada tablodadır.
        if s is satirlar[0] or s["tablo"] in ("CRM Task", KISI):
            frappe.get_doc(s["tablo"], s["d"]["name"]).run_method("on_trash")
    kopanlar = sorunlar + [k for k in kopanlari_bul(satirlar) if k["tablo"] != "Issue"]
    veri["kopanlar"] = [{**k, "ad": _sade_deger(k["ad"])} for k in kopanlar]
    veri["kurum_kisileri"] = _kurumun_kisileri(satirlar[0])
    veri["kurum_adlari"] = _kurum_adlari(satirlar)
    for k in kopanlar:
        frappe.db.sql(f"update `tab{k['tablo']}` set `{k['alan']}` = null where name = %s", (k["ad"],))
        frappe.clear_document_cache(k["tablo"], k["ad"])
    gereken = {d["ad"] for d in dosyalar} | {s["d"]["dosya"] for s in satirlar if s["tablo"] == "SP CRM Ek" and s["d"].get("dosya")}
    frappe.db.set_value(
        TABLO,
        silinen_kod,
        {"veri": _json(veri), "dosyalar": "\n".join(sorted(gereken)) or None},
        update_modified=False,
    )
    # Son satır silinmeden önce arşiv denetlenir. Arşiv yoksa hiçbir satır silinmez.
    _arsivi_dogrula(silinen_kod)
    _satirlari_sil(satirlar)
    for d in dosyalar:
        kalan = _kalan_sahibi(d["ad"])
        if kalan:
            _dosyayi_bagla(d["ad"], *kalan)
        else:
            _dosyayi_kapat(d["ad"], silinen_kod)


def _bekleyen_epostalari_durdur(satirlar: list[dict]) -> None:
    """Silinen kaydın sırada bekleyen e-postaları gitmez. Kayıt geri gelince gönderim “gitmedi” görünür.

    Satırların saklanacak hâli değişir. Mailgun işi, gönderim satırı silindiği için e-postayı göndermez.
    Mailgun işi e-postayı verip sonucu yazmadan ölmüş olabilir ve bu bilinemez. O gönderimin nedeni `belirsiz` olur.
    Belirsiz gönderim yeniden gönderilemez. Böylece müşteri aynı e-postayı iki kez almaz.
    """
    kok = satirlar[0]
    iletiler = tuple(str(s["d"]["name"]) for s in satirlar if s["tablo"] == "Communication")
    # Yazışma yoksa koşul sorguya girmez. Boş değer, yazışması olmayan bütün kuyruk satırlarını seçerdi.
    ek, degerler = (" or communication in %s", (iletiler,)) if iletiler else ("", ())
    duran = {
        s.name
        for s in frappe.db.sql(
            "select name from `tabEmail Queue` where status in ('Not Sent', 'Partially Sent')"
            f" and ((reference_doctype = %s and reference_name = %s){ek}) for update",
            (kok["tablo"], str(kok["d"]["name"]), *degerler),
            as_dict=True,
        )
    }
    if duran:
        # Frappe yalnız bekleyen satırı gönderir. "Error" satırı yeniden denenmez.
        frappe.db.sql("update `tabEmail Queue` set status = 'Error', error = 'Kayıt silindi.' where name in %s", (tuple(duran),))
    from sales_partner_core.crm import eposta_sonucu

    for s in satirlar:
        d = s["d"]
        if s["tablo"] != eposta_sonucu.TABLO or d["durum"] != "kuyrukta" or (d["kuyruk_kaydi"] and d["kuyruk_kaydi"] not in duran):
            continue
        neden = "belirsiz" if d.get("gonderim_yolu") == "mailgun-api" and not d["kuyruk_kaydi"] else "silindi"
        d.update({"durum": "hata", "neden": neden, "cumle": eposta_sonucu.hata_cumlesi(neden)})
        for x in satirlar:
            if x["tablo"] == eposta_sonucu.HAREKET and x["d"].get("ek") == f"{eposta_sonucu.EK}{d['name']}":
                x["d"]["tur"] = eposta_sonucu.OLAY_TURLERI["hata"]
            if x["tablo"] == "Communication" and x["d"]["name"] == d["iletisim_kaydi"]:
                x["d"]["delivery_status"] = "Error"


def _satirlari_sil(satirlar: list[dict]) -> None:
    gruplar: dict[str, list] = {}
    for s in satirlar:
        if s["tablo"] not in OZEL_TABLOLAR:
            gruplar.setdefault(s["tablo"], []).append(s["d"]["name"])
    for tablo, adlar in gruplar.items():
        frappe.db.sql(f"delete from `tab{tablo}` where name in %s", (tuple(adlar),))
        for ad in adlar:
            frappe.clear_document_cache(tablo, ad)
    for s in satirlar:
        if s["tablo"] not in OZEL_TABLOLAR:
            continue
        sorgu, degerler = f"delete from `{s['tablo']}` where doctype = %s and name = %s", (s["d"]["doctype"], s["d"]["name"])
        if s["tablo"] == ARAMA_DIZINI:
            _kesinlesince_dizine_yaz(sorgu, degerler)
        else:
            frappe.db.sql(sorgu, degerler)


def _kesinlesince_dizine_yaz(sorgu: str, degerler: tuple) -> None:
    """Arama dizini MyISAM tablosudur, yazısı geri alınamaz. Bu yüzden ancak işlem kesinleşince yazılır."""
    frappe.db.after_commit.add(lambda: _dizine_yaz(sorgu, degerler))


def _dizine_yaz(sorgu: str, degerler: tuple) -> None:
    """İşlem kesinleşmiştir. Dizin hatası isteği düşürmez, günlüğe yazılır."""
    try:
        frappe.db.sql(sorgu, degerler)
        frappe.db.commit()
    except Exception:
        frappe.logger("sales_partner_core").exception("Arama dizini yazılamadı.")


# --- Kurumun adını taşıyan kişiler -------------------------------------------------------


def _kurum_metni(tablo: str) -> str | None:
    alan = KURUM_METNI.get(tablo)
    if tablo == ADAY and frappe.get_meta(ADAY).get_field(alan).fieldtype != "Link":
        return None
    return alan


def _kurumun_kisileri(kok: dict) -> list[dict]:
    """Silinen kurumun kişileri: `{"ad", "kod"}`. Kişiler kalır ve kurumun adını taşımayı sürdürür."""
    if kok["tablo"] != KURUM:
        return []
    from sales_partner_core.crm.proje_izni import _sahibin_projesi

    def projesi(d: dict) -> str | None:
        return _sahibin_projesi(d.get("sp_sahip") or d.get("owner"))

    # Sistem işi: başka sorumlunun kişisi de aynı kuruma bağlı olabilir. Öteki projenin kişisi yalnız aynı adı taşır.
    alanlar = ["name", "sp_kod", "owner", *(["sp_sahip"] if _sutunu_var(KISI, "sp_sahip") else [])]
    satirlar = frappe.get_all(KISI, filters={KURUM_METNI[KISI]: kok["d"]["name"]}, fields=alanlar, order_by=None, limit=0)
    proje = projesi(kok["d"])
    return [{"ad": s.name, "kod": s.sp_kod} for s in satirlar if projesi(s) == proje]


def _kurum_adlari(satirlar: list[dict]) -> dict[str, str]:
    """Silinen kişinin kurumu: ad -> kod. Kurumun adı bu arada değişirse kişi kurumunu kodundan bulur."""
    adlar = {s["d"].get(alan) for s in satirlar if (alan := _kurum_metni(s["tablo"]))} - {None, ""}
    return {ad: kod for ad in adlar if (kod := frappe.db.get_value(KURUM, {"name": ad}, "sp_kod"))}


def _kurum_adini_tazele(veri: dict, bekleyen: "_Bekleyenler") -> None:
    """Geri gelecek kişiye kurumunun bugünkü adını yazar. Kurum da silinmişse kişi kurumun arşivine eklenir."""
    for ad, kod in veri.get("kurum_adlari", {}).items():
        bugunku = bugunku_ad(KURUM, ad, kod)
        for s in veri["satirlar"]:
            alan = _kurum_metni(s["tablo"])
            if not alan or s["d"].get(alan) != ad:
                continue
            if bugunku:
                s["d"][alan] = bugunku
            elif s["tablo"] == KISI:
                bekleyen.kisiyi_devret(ad, kod, {"ad": s["d"]["name"], "kod": s["d"].get("sp_kod")})


def kisileri_tasi(veri: dict, eski: str, yeni: str) -> None:
    """Kurum yeni adla dönünce kişilerini yeni ada taşır. Bu arada kurumu değişen kişiye dokunulmaz.

    Taşınmasaydı kişi, aynı adı alan başka bir kurumun kişisi görünürdü. O kurum başka projenin olabilir.
    """
    alan, bekleyen = KURUM_METNI[KISI], _Bekleyenler()
    for k in veri.get("kurum_kisileri", ()):
        ad = bugunku_ad(KISI, k["ad"], k["kod"])
        if not ad:
            bekleyen.kurumu_tasi(k, eski, yeni)
        elif frappe.db.get_value(KISI, ad, alan, for_update=True) == eski:
            frappe.db.set_value(KISI, ad, alan, yeni, update_modified=False)
    bekleyen.yaz()


# --- Dosyalar --------------------------------------------------------------------------


def _dosyalari_bul(satirlar: list[dict]) -> list[dict]:
    """Silinen satırlara bağlı `File` kayıtları ve eski bağları."""
    sonuc = []
    for tablo, adlar in _adlar(satirlar).items():
        for s in frappe.get_all(
            "File",
            filters={"attached_to_doctype": tablo, "attached_to_name": ("in", sorted(adlar))},
            fields=["name", "attached_to_doctype", "attached_to_name", "owner"],
            limit=0,
        ):
            sonuc.append({"ad": s.name, "tablo": s.attached_to_doctype, "belge": s.attached_to_name, "sahip": s.owner})
    return sonuc


def _paylasimlar(dosyalar: list[dict]) -> list[dict]:
    """Çöpe giden dosyaların paylaşım satırları. Satır kalırsa dosya paylaşılan kişiye açılırdı."""
    adlar = tuple(d["ad"] for d in dosyalar if not _kalan_sahibi(d["ad"], bagli_olmayan=d["belge"]))
    if not adlar:
        return []
    return [{"tablo": "DocShare", "d": s} for s in _oku("DocShare", "share_doctype = 'File' and share_name in %s", (adlar,))]


def _dosyayi_bagla(dosya: str, tablo: str, belge) -> None:
    frappe.db.set_value("File", dosya, {"attached_to_doctype": tablo, "attached_to_name": belge}, update_modified=False)


def _dosyayi_kapat(dosya: str, silinen_kod: str) -> None:
    """Dosyayı silinen kaydın satırına bağlar. Frappe dosyayı sahibine hep açar, bu yüzden sahibi de değişir."""
    deger = {"attached_to_doctype": TABLO, "attached_to_name": silinen_kod, "owner": "Administrator"}
    frappe.db.set_value("File", dosya, deger, update_modified=False)


def _kalan_sahibi(dosya: str, bagli_olmayan: str | None = None) -> tuple[str, str] | None:
    """Dosyayı gösteren başka bir kayıt varsa dosya o kaydındır. Kartvizit birden çok kayda bağlı olabilir."""
    suzgec = {"dosya": dosya, **({"belge_adi": ("!=", bagli_olmayan)} if bagli_olmayan else {})}
    s = frappe.get_all("SP CRM Ek", filters=suzgec, fields=["belge_turu", "belge_adi"], order_by="creation asc, name asc", limit=1)
    return (s[0].belge_turu, s[0].belge_adi) if s else None


def silinen_kaydin_dosyasi(dosya: str) -> str | None:
    """Dosyaya ihtiyacı olan silinmiş kayıt. Kayıt geri alınabildiği sürece dosyası silinmez."""
    adaylar = silinenleri_oku({"dosyalar": ("like", f"%{dosya}%")}, ["name", "dosyalar"])
    return next((s.name for s in adaylar if dosya in (s.dosyalar or "").split("\n")), None)


def dosyayi_cope_bagla(dosya: str, silinen_kod: str) -> None:
    """Kalan son kayıttan da silinen dosyayı, onu geri isteyebilecek silinmiş kayda bağlar.

    Dosyanın eski sahibi ve o kayıttaki yeri saklanan veriye yazılır. Kayıt geri gelince dosya yerine döner.
    """
    ham = frappe.db.sql(f"select veri from `tab{TABLO}` where name = %s for update", (silinen_kod,))
    veri = veriyi_oku(ham[0][0]) if ham else {}
    yer = next((s["d"] for s in veri.get("satirlar", ()) if s["tablo"] == "SP CRM Ek" and s["d"].get("dosya") == dosya), None)
    if yer:
        veri["dosyalar"] = [f for f in veri["dosyalar"] if f["ad"] != dosya]
        sahip = frappe.db.get_value("File", dosya, "owner")
        veri["dosyalar"].append({"ad": dosya, "tablo": yer["belge_turu"], "belge": yer["belge_adi"], "sahip": sahip})
        frappe.db.set_value(TABLO, silinen_kod, "veri", _json(veri), update_modified=False)
    _dosyayi_kapat(dosya, silinen_kod)


# --- Geri yazma ------------------------------------------------------------------------


def veriyi_oku(ham: str | None) -> dict:
    return json.loads(ham) if ham else {}


def _json(veri: dict) -> str:
    return json.dumps(veri, ensure_ascii=False, separators=(",", ":"))


def adi_degistir(veri: dict, tablo: str, eski, yeni) -> None:
    """Saklanan satırlarda bir kaydın adını değiştirir. Kaydın adı, kayıt silindikten sonra değişmiş olabilir."""
    eski = str(eski)
    for s in veri["satirlar"]:
        d = s["d"]
        if s["tablo"] == tablo and str(d["name"]) == eski:
            d["name"] = yeni
        if s["tablo"] in OZEL_TABLOLAR and d["doctype"] == tablo and str(d["name"]) == eski:
            d["name"] = yeni
        if d.get("parenttype") == tablo and str(d.get("parent")) == eski:
            d["parent"] = yeni
        for alan, hedef, _ in DIS_ALANLAR.get(s["tablo"], ()):
            if hedef == tablo and str(d.get(alan)) == eski:
                d[alan] = yeni
        for tur_alani, ad_alani in _CIFTLER.get(s["tablo"], ()):
            if d.get(tur_alani) == tablo and str(d.get(ad_alani)) == eski:
                d[ad_alani] = yeni
        for bagli, alan in ADLA_BAGLI.get(tablo, ()):
            if s["tablo"] == bagli and str(d.get(alan)) == eski:
                d[alan] = yeni
    for k in veri["kopanlar"]:
        if k["hedef"] == tablo and str(k["eski"]) == eski:
            k["eski"] = yeni
    for f in veri["dosyalar"]:
        if f["tablo"] == tablo and str(f["belge"]) == eski:
            f["belge"] = yeni


def kayip_baglar(veri: dict) -> list[dict]:
    """Saklanan satırların gösterdiği ama artık bulunmayan kayıtlar. Adı değişen kaydın yeni adı veriye yazılır.

    Kayıt önce kodundan bulunur: `bugunku_ad`. Aynı adı taşıyan başka bir kayda bağ kurulmaz.
    Dönen öğe: `{"tablo", "ad", "kod", "gorunen", "zorunlu"}`.
    """
    silinen = _adlar(veri["satirlar"])
    kayip: dict[tuple[str, str], dict] = {}
    bulunan: dict[tuple[str, str], str | None] = {}
    # Ad değişimi satırları değiştirir. Bu yüzden liste önce çıkarılır.
    for hedef, ad, _, alan, zorunlu in list(_dis_baglar(veri["satirlar"])):
        anahtar = (hedef, str(ad))
        if str(ad) in silinen.get(hedef, ()):
            continue
        bilgi = veri["dis"].get(hedef, {}).get(str(ad), {})
        if anahtar not in bulunan:
            bulunan[anahtar] = bugunku_ad(hedef, ad, bilgi.get("kod"))
        if not bulunan[anahtar]:
            bos = {"tablo": hedef, "ad": str(ad), "kod": bilgi.get("kod"), "gorunen": bilgi.get("ad") or str(ad), "zorunlu": False}
            k = kayip.setdefault(anahtar, bos)
            # Alt satırın belgesi yoksa yalnız o satır atlanır.
            k["zorunlu"] = k["zorunlu"] or (zorunlu and alan != "parent")
    degisen = [(hedef, ad, yeni) for (hedef, ad), yeni in bulunan.items() if yeni and yeni != ad]
    # Bir kaydın yeni adı, öteki kaydın eski adı olabilir. Adlar bu yüzden önce geçici ada çevrilir.
    for sira, (hedef, ad, _) in enumerate(degisen):
        adi_degistir(veri, hedef, ad, f"\0{sira}")
    for sira, (hedef, _, yeni) in enumerate(degisen):
        adi_degistir(veri, hedef, f"\0{sira}", yeni)
    return list(kayip.values())


def geri_yaz(veri: dict, kayiplar: list[dict]) -> list[dict]:
    """Satırları tablolara yeniden yazar, boşalan alanları doldurur ve dosyaları eski yerine bağlar.

    Yazılan satırları döner. Belgesi kalmayan alt satır yazılmaz.
    """
    yok = {(k["tablo"], k["ad"]): k["kod"] for k in kayiplar}
    atlanan, yazilan = set(), []
    bekleyen = _Bekleyenler()
    _kurum_adini_tazele(veri, bekleyen)
    for hedef, ad, s, alan, _ in list(_dis_baglar(veri["satirlar"])):
        if (hedef, str(ad)) in yok:
            kod = yok[hedef, str(ad)]
            if alan == "parent" or s["tablo"] in ALT_SATIRLAR:
                if id(s) not in atlanan:
                    bekleyen.satiri_devret(hedef, ad, kod, s)
                atlanan.add(id(s))
            else:
                kopan = {"tablo": s["tablo"], "ad": s["d"]["name"], "kod": s["d"].get("sp_kod"), "alan": alan, "eski": s["d"][alan]}
                bekleyen.alani_devret(hedef, ad, kod, {**kopan, "hedef": hedef})
                s["d"][alan] = None
    for s in veri["satirlar"]:
        if s["tablo"] == "CRM Task":
            # Silinen görevin etkinliği dış takvimden kalktı. Eski kimlik olmayan etkinliği gösterirdi.
            s["d"].update({alan: None for alan in ("sp_ms_etkinlik", "sp_ms_hesabi") if alan in s["d"]})
        if id(s) not in atlanan and _var(s["tablo"]):
            _satiri_yaz(s["tablo"], s["d"])
            yazilan.append(s)
    for k in veri["kopanlar"]:
        ad = bugunku_ad(k["tablo"], k["ad"], k.get("kod"))
        if not ad:
            bekleyen.degeri_devret(k)
        elif _sutunu_var(k["tablo"], k["alan"]):
            # Kullanıcı bu arada alana başka kayıt seçtiyse onun seçimi kalır.
            frappe.db.sql(
                f"update `tab{k['tablo']}` set `{k['alan']}` = %s where name = %s and ifnull(`{k['alan']}`, '') = ''", (k["eski"], ad)
            )
            frappe.clear_document_cache(k["tablo"], ad)
    for f in veri["dosyalar"]:
        if frappe.db.exists("File", f["ad"]):
            _dosyayi_bagla(f["ad"], f["tablo"], f["belge"])
            if f.get("sahip"):
                frappe.db.set_value("File", f["ad"], "owner", f["sahip"], update_modified=False)
    bekleyen.yaz()
    return yazilan


class _Bekleyenler:
    """Geri gelen kaydın, hâlâ silinmiş duran kayıtlarla bağları.

    Örnek: Kurum silindi, sonra fırsatı silindi. Kurum önce geri gelince fırsat daha yoktur.
    Bağ, fırsatın saklanan verisine yazılır. Fırsat geri gelince bağ da döner.
    """

    def __init__(self):
        self.veriler: dict[str, dict] = {}
        self.degisen: set[str] = set()

    def _bul(self, tablo: str, ad, sp_kod: str | None) -> tuple[str, dict, dict] | None:
        """Bu satırı saklayan silinen kayıt: (kod, veri, satır). Satırın kodu biliniyorsa adına bakılmaz."""
        # Saklanan veri JSON metnidir. Addaki tırnak ve ters eğik çizgi orada kaçışlı durur.
        aranan = json.dumps(sp_kod or str(ad), ensure_ascii=False)[1:-1]
        adlar = frappe.db.sql_list(f"select name from `tab{TABLO}` where geri_alindi = 0 and locate(%s, veri) > 0 order by name", (aranan,))
        for kod in adlar:
            if kod not in self.veriler:
                ham = frappe.db.sql(f"select veri from `tab{TABLO}` where name = %s for update", (kod,))
                self.veriler[kod] = veriyi_oku(ham[0][0]) if ham else {}
            for s in self.veriler[kod].get("satirlar", ()):
                d = s["d"]
                if s["tablo"] == tablo and (d.get("sp_kod") == sp_kod if sp_kod else str(d.get("name")) == str(ad)):
                    return kod, self.veriler[kod], s
        return None

    def satiri_devret(self, tablo: str, ad, kod: str | None, satir: dict) -> None:
        if bulunan := self._bul(tablo, ad, kod):
            bulunan[1]["satirlar"].append({"tablo": satir["tablo"], "d": dict(satir["d"])})
            self.degisen.add(bulunan[0])

    def alani_devret(self, tablo: str, ad, kod: str | None, kopan: dict) -> None:
        if bulunan := self._bul(tablo, ad, kod):
            bulunan[1]["kopanlar"].append(kopan)
            self.degisen.add(bulunan[0])

    def kisiyi_devret(self, kurum: str, kod: str, kisi: dict) -> None:
        if bulunan := self._bul(KURUM, kurum, kod):
            bulunan[1].setdefault("kurum_kisileri", []).append(kisi)
            self.degisen.add(bulunan[0])

    def kurumu_tasi(self, kisi: dict, eski: str, yeni: str) -> None:
        alan = KURUM_METNI[KISI]
        bulunan = self._bul(KISI, kisi["ad"], kisi["kod"])
        if bulunan and bulunan[2]["d"].get(alan) == eski:
            bulunan[2]["d"][alan] = yeni
            self.degisen.add(bulunan[0])

    def degeri_devret(self, kopan: dict) -> None:
        bulunan = self._bul(kopan["tablo"], kopan["ad"], kopan.get("kod"))
        if bulunan and not bulunan[2]["d"].get(kopan["alan"]):
            bulunan[2]["d"][kopan["alan"]] = kopan["eski"]
            self.degisen.add(bulunan[0])

    def yaz(self) -> None:
        for kod in sorted(self.degisen):
            veri = self.veriler[kod]
            # Devredilen bağın öbür ucu yeni geldi. Adı ve kodu verinin kayıt listesine girer.
            for tablo, adlar in _dis_kayitlar(veri["satirlar"]).items():
                for ad, bilgi in adlar.items():
                    veri["dis"].setdefault(tablo, {}).setdefault(ad, bilgi)
            frappe.db.set_value(TABLO, kod, "veri", _json(veri), update_modified=False)


def _satiri_yaz(tablo: str, d: dict) -> None:
    # Uygulama güncellenince bir sütun kalkmış olabilir. O sütunun değeri atlanır.
    if tablo in OZEL_TABLOLAR:
        sutunlar = list(d)
    else:
        var = set(frappe.db.get_table_columns(tablo))
        sutunlar = [alan for alan in d if alan in var]
    adlar = ", ".join(f"`{alan}`" for alan in sutunlar)
    yerler = ", ".join(["%s"] * len(sutunlar))
    degerler = tuple(d[alan] for alan in sutunlar)
    if tablo == ARAMA_DIZINI:
        # Frappe'nin bekleyen dizin işi satırı önce yazmış olabilir. O satırın yerine geçilir.
        _kesinlesince_dizine_yaz(f"replace into `{tablo}` ({adlar}) values ({yerler})", degerler)
        return
    frappe.db.sql(f"insert into {_sql_adi(tablo)} ({adlar}) values ({yerler})", degerler)
    if tablo not in OZEL_TABLOLAR:
        frappe.clear_document_cache(tablo, d["name"])
