"""Proje kapsamındaki yazma ve geri alma. Günlük siteye özeldir ve kişi verisi içerir."""

import hashlib
import html
import json
import os
import re
import time
from collections import Counter, defaultdict
from contextlib import ExitStack, contextmanager, nullcontext
from pathlib import Path
from uuid import uuid4

import frappe

from . import bolge, proje_izni, segment, segment_sutunlari, silme_deposu
from .bolge_doldurma import _proje_denetle

PARTI = 500
PLAN_PARTI = 25
EK_BASLIK = "Planın diğer iletişim bilgileri"
KILIT_SURESI = 180
SURE = 7200
BEKLEYEN = "sp-segment-bekleyen"
BASLIK = "Adres ve iletişim (İstoç listesi)"
ANAHTARLAR = ("sp_tel1", "sp_tel2", "sp_eposta_anahtari", "sp_kurum_adi")
GIRDI = {
    "CRM Lead": (
        "lead_name",
        "organization",
        "phone",
        "mobile_no",
        "email",
        "source",
        "industry",
        "job_title",
        "sp_segment_kaynak",
    ),
    "CRM Organization": ("organization_name", "industry", "phone", "email"),
    "Contact": ("company_name", "designation", "mobile_no", "phone", "email_id"),
}


def _yonetici():
    """Test kipi dahil her çağrıda rolü doğrular."""
    if "System Manager" not in frappe.get_roles():
        frappe.throw("Bu işlem için Sistem Yöneticisi yetkisi gerekir.", frappe.PermissionError)


def sutunlar(tablo):
    """Tablonun hesaplanan sütunlarını döndürür."""
    return (*segment.SUTUNLAR, *bolge.ALANLAR.values(), "sp_segment_iz", *(ANAHTARLAR if tablo == "CRM Lead" else ()))


def notlar(adlar):
    """Adayların son adres notunu tek sorguyla alır."""
    if not adlar:
        return {}
    satirlar = frappe.get_all(
        "FCRM Note",
        filters={"title": BASLIK, "reference_doctype": "CRM Lead", "reference_docname": ("in", adlar)},
        fields=["reference_docname", "content"],
        order_by="modified asc, name asc",
        limit=0,
    )
    return {satir.reference_docname: satir.content for satir in satirlar}


def kaydet(doc, method=None):
    """Ekleme veya düzenlemede alanları kayıtla birlikte yazar."""
    if not doc.meta.has_field("sp_segment_iz"):
        return
    if frappe.flags.get("sp_segment_plan") and doc.flags.get("sp_sorumlusuz"):
        doc.lead_owner = None
    eski = doc.get_doc_before_save()
    gorev = doc.get("designation") or doc.get("job_title")
    onceki = eski and (eski.get("designation") or eski.get("job_title"))
    if (
        onceki
        and len(onceki) <= 140
        and not eski.get("sp_etiket")
        and not doc.get("sp_etiket")
        and not segment.unvan_yaz(onceki)
        and segment.unvan_yaz(gorev)
    ):
        doc.sp_etiket = onceki
    kayit = doc.as_dict()
    if doc.doctype == "CRM Lead" and not doc.is_new():
        # İlk sürüm kurum adını iz tutmadan yazıyordu.
        if eski and eski.get("sp_kurum_adi") and not doc.get("sp_kurum_adi"):
            iz = json.loads(kayit.get("sp_segment_iz") or "{}")
            iz.setdefault("kurum_adi", {"deger": eski.get("sp_kurum_adi")})
            kayit["sp_segment_iz"] = json.dumps(iz)
        kayit["notlar"] = notlar([doc.name]).get(doc.name)
    degisti = bool(eski and onceki != gorev)
    doc.update(segment.fark(kayit, "ekle" if doc.is_new() else "degistir", unvan_degisti=degisti))


def _satirlar(tablo, proje, son, yaz, adlar=None):
    """Yazılacak satırları proje sınırında kilitler."""
    kosul = proje_izni._kosul(tablo, proje)
    if not kosul:
        frappe.throw("Proje koşulu bulunamadı.")
    alanlar = ["name", *segment_sutunlari.mevcut(tablo, (*sutunlar(tablo), *GIRDI[tablo]))]
    secim = ", ".join(f"`{a}`" for a in alanlar)
    ek = " and coalesce(`user`, '') = ''" if tablo == "Contact" else ""
    if adlar:
        ek += " and name in %(adlar)s"
    kilit = " for update" if yaz else ""
    return frappe.db.sql(
        f"select {secim} from `tab{tablo}` where ({kosul}) and name > %(son)s {ek} order by name limit {PARTI}{kilit}",
        {"son": son, "adlar": adlar},
        as_dict=True,
    )


def _yol(dosya):
    """Yalnız bu siteye ait günlük adını kabul eder."""
    if not isinstance(dosya, str) or not re.fullmatch(r"segment-[a-f0-9]{32}\.jsonl", dosya):
        frappe.throw("Dosya adı geçersiz.")
    return Path(frappe.get_site_path("private", "backups", dosya))


def _yaz(tablo, ad, degisen):
    """Yalnız değişen sütunları yazar ve belge önbelleğini temizler."""
    frappe.db.set_value(tablo, ad, degisen, update_modified=False)
    frappe.clear_document_cache(tablo, ad)


def _doldur(proje, yaz=0, kimlik=None):
    """Kuralları proje kayıtlarına partiler halinde uygular."""
    _yonetici()
    _proje_denetle(proje)
    yaz = int(yaz) == 1
    for tablo in GIRDI:
        if segment_sutunlari.mevcut(tablo, sutunlar(tablo)) != sutunlar(tablo):
            frappe.throw("Alanları doldurmadan önce siteyi güncelleyin.")
    say = Counter(okunan=0, yazilan=0)
    dosya = "segment-" + uuid4().hex + ".jsonl"
    if yaz:
        _ilerle(kimlik, say, dosya)
        yol = _yol(dosya)
        yol.parent.mkdir(parents=True, exist_ok=True)
    with open(yol, "x", encoding="utf8", opener=lambda konum, kip: os.open(konum, kip, 0o600)) if yaz else nullcontext() as log:
        for tablo in GIRDI:
            son = ""
            while satirlar := _satirlar(tablo, proje, son, yaz):
                _yenile()
                son = satirlar[-1].name
                notlarim = notlar([satir.name for satir in satirlar]) if tablo == "CRM Lead" else {}
                parti = []
                for satir in satirlar:
                    say["okunan"] += 1
                    frappe.flags.sp_plan_satir = say["okunan"]
                    degisen = segment.fark({**satir, "doctype": tablo, "notlar": notlarim.get(satir.name)})
                    if not degisen:
                        continue
                    say[tablo] += 1
                    say.update(degisen.keys())
                    parti.append([satir.name, {alan: satir.get(alan) for alan in degisen}, degisen])
                if yaz and parti:
                    log.write(json.dumps([proje, tablo, parti], ensure_ascii=False) + "\n")
                    log.flush()
                    os.fsync(log.fileno())
                    for ad, _, degisen in parti:
                        _yaz(tablo, ad, degisen)
                if yaz:
                    _kesinlestir()
                    say["yazilan"] += len(parti)
                _ilerle(kimlik, say, dosya if yaz else None)
    return {"sayilar": dict(say), "dosya": dosya if yaz else None}


def _gunlukler(dosya):
    """Birden çok günlüğü son uygulanan ilk geri alınacak biçimde açar."""
    adlar = dosya if isinstance(dosya, list) else [dosya]
    if not adlar:
        frappe.throw("En az bir günlük seçin.")
    return [_yol(ad) for ad in reversed(adlar)]


def _geri_al(proje, dosya, yaz=0, kimlik=None):
    """Yalnız değişmeden kalan kayıtları, ek notlarıyla birlikte geri alır."""
    _yonetici()
    _proje_denetle(proje)
    yaz = int(yaz) == 1
    say = Counter(okunan=0, yazilan=0, uygun=0, atlanan=0)
    for yol in _gunlukler(dosya):
        with yol.open(encoding="utf8") as log:
            for sira, satir in enumerate(log, 1):
                frappe.flags.sp_plan_satir = sira
                kaynak, tablo, parti = json.loads(satir)
                if kaynak != proje or tablo not in GIRDI:
                    frappe.throw("Dosya bu projeye ait değil.")
                adlar = [satir[0] for satir in parti]
                kayitlar = {kayit.name: kayit for kayit in _satirlar(tablo, proje, "", yaz, adlar)}
                for ad, eski, yeni, *ek in reversed(parti):
                    say["okunan"] += 1
                    _yenile()
                    not_izi = ek[0] if ek else None
                    if ad not in kayitlar or (not_izi and not _not_ayni(ad, not_izi, yaz)):
                        say["atlanan"] += 1
                        continue
                    if eski is None and tablo == "CRM Lead":
                        baglar = _yalniz_kayit(ad, yeni, not_izi, yaz)
                        if not baglar:
                            say["atlanan"] += 1
                            continue
                        say["uygun"] += 1
                        if yaz:
                            _arsivle(ad, proje, baglar)
                        continue
                    izinli = set(sutunlar(tablo))
                    if tablo == "CRM Lead":
                        izinli.update(("organization", "email", "mobile_no", "phone"))
                    if eski.keys() != yeni.keys() or not set(eski) <= izinli:
                        frappe.throw("Alan geçersiz.")
                    if any(kayitlar[ad].get(k) != v for k, v in yeni.items()):
                        say["atlanan"] += 1
                        continue
                    say["uygun"] += 1
                    if yaz:
                        if eski:
                            _yaz(tablo, ad, eski)
                            kayitlar[ad].update(eski)
                        if not_izi:
                            frappe.delete_doc("FCRM Note", not_izi["ad"])
                if yaz:
                    _kesinlestir()
                    say["yazilan"] = say["uygun"]
                _ilerle(kimlik, say, yol.name)
    return dict(say)


def _dosya(dosya):
    """Yalnız oturumun okuyabildiği yerel, özel File kaydını kabul eder."""
    if not isinstance(dosya, str) or not re.fullmatch(r"[\w-]{1,140}", dosya):
        frappe.throw("Özel dosyanın kayıt adını yazın.")
    belge = frappe.get_doc("File", dosya)
    belge.check_permission("read")
    if not belge.is_private or belge.is_folder or not (belge.file_url or "").startswith("/private/files/"):
        frappe.throw("Özel bir CSV dosyası seçin.")
    kok = Path(frappe.get_site_path("private", "files")).resolve()
    if not Path(belge.get_full_path()).resolve().is_relative_to(kok):
        frappe.throw("Dosya bu siteye ait değil.")
    return belge


def _anahtarlar(aday):
    """Eski kayıtlar için dizin sütunlarının önceden dolu olması gerekmez."""
    return {
        segment.tel_anahtar(aday.get("phone")),
        segment.tel_anahtar(aday.get("mobile_no")),
        segment.posta_anahtari(aday.get("email")),
    } - {None, ""}


def _dizin(proje):
    """Yalnız bu projenin adaylarını okur. Her anahtar birden çok adaya bağlı olabilir."""
    dizin = defaultdict(set)
    kosul = proje_izni._kosul("CRM Lead", proje)
    if not kosul:
        frappe.throw("Proje koşulu bulunamadı.")
    for aday in frappe.db.sql(f"select name, phone, mobile_no, email from `tabCRM Lead` where ({kosul})", as_dict=True):
        for anahtar in _anahtarlar(aday):
            dizin[anahtar].add(aday.name)
    return dizin


def _silinenler(proje):
    """Silme deposundaki adayları bağlı kayıtlar arasında da bulur."""
    silme_deposu.hazir_olmali()
    anahtarlar = set()
    for arsiv in silme_deposu.silinenleri_oku({"proje": proje}, ["veri"]):
        veri = silme_deposu.veriyi_oku(arsiv.veri)
        if veri.get("plan_geri_alma"):
            continue
        for satir in veri.get("satirlar", []):
            if satir["tablo"] == "CRM Lead":
                anahtarlar.update(_anahtarlar(satir["d"]))
    return anahtarlar


def _kisi_anahtarlari(proje):
    """Projedeki müşteri kartlarının ana ve ek iletişim bilgilerini alır."""
    kosul = proje_izni._kosul("Contact", proje)
    if not kosul:
        frappe.throw("Proje koşulu bulunamadı.")
    kosul = f"({kosul}) and coalesce(`tabContact`.`user`, '') = ''"
    anahtarlar = set()
    for kisi in frappe.db.sql(f"select phone, mobile_no, email_id as email from `tabContact` where {kosul}", as_dict=True):
        anahtarlar.update(_anahtarlar(kisi))
    for tablo, alan, cevir in (("Contact Phone", "phone", segment.tel_anahtar), ("Contact Email", "email_id", segment.posta_anahtari)):
        sorgu = f"""select ek.`{alan}` from `tab{tablo}` ek join `tabContact` on ek.parent = `tabContact`.name
            where ek.parenttype='Contact' and {kosul}"""
        anahtarlar.update(anahtar for (ham,) in frappe.db.sql(sorgu) if (anahtar := cevir(ham)))
    return anahtarlar


def _ozet(veri, alanlar):
    """Günlükteki sütun dizisinden sabit bir değer özeti çıkarır."""
    metin = json.dumps([veri.get(a) for a in alanlar], default=str, ensure_ascii=False)
    return hashlib.sha256(metin.encode()).hexdigest()


def _imza(ad):
    """Adayı ve alt satırları, her tablonun o günkü iş alanlarıyla imzalar."""
    meta = frappe.get_meta("CRM Lead")
    tablolar = {"CRM Lead", *(alan.options for alan in meta.get_table_fields())}
    iz = {}
    for tablo in sorted(tablolar):
        alanlar = sorted(a for a in frappe.db.get_table_columns(tablo) if not a.startswith("_"))
        secim = ", ".join("`" + a.replace("`", "``") + "`" for a in alanlar)
        kosul = "name=%s" if tablo == "CRM Lead" else "parenttype='CRM Lead' and parent=%s"
        satirlar = frappe.db.sql(f"select {secim} from `tab{tablo}` where {kosul}", (ad,), as_dict=True)
        if satirlar:
            iz[tablo] = {"alanlar": alanlar, "satirlar": {s.name: _ozet(s, alanlar) for s in satirlar}}
    return iz


def _yalniz_kayit(ad, iz, not_izi, yaz):
    """Eklenen, silinen veya değişen tek alt satır bile geri almayı durdurur."""
    if not isinstance(iz, dict) or "CRM Lead" not in iz:
        return None
    baglar = silme_deposu.topla("CRM Lead", ad)
    if yaz:
        baglar = silme_deposu.tazele(baglar)
    if not baglar or silme_deposu.dis_bag("CRM Lead", ad) or silme_deposu.kopanlari_bul(baglar):
        return None
    bulunan = defaultdict(dict)
    for satir in baglar:
        tablo, veri = satir["tablo"], satir["d"]
        if tablo in silme_deposu.OZEL_TABLOLAR or tablo in silme_deposu.KODLU_BILDIRIMLER:
            continue
        if tablo == "SP CRM Hareket" and veri.get("tur") == "kayit":
            continue
        if tablo == "FCRM Note" and not_izi and veri["name"] == not_izi["ad"]:
            continue
        if tablo not in iz or not set(iz[tablo]["alanlar"]).issubset(veri):
            return None
        bulunan[tablo][veri["name"]] = _ozet(veri, iz[tablo]["alanlar"])
    if bulunan != {tablo: bilgi["satirlar"] for tablo, bilgi in iz.items()}:
        return None
    if frappe.db.exists("File", {"attached_to_doctype": "CRM Lead", "attached_to_name": ad}):
        return None
    return baglar


NOT_ALANLARI = ("name", "title", "content", "reference_doctype", "reference_docname", "modified")


def _not_ayni(ad, iz, yaz):
    """Başka kayda taşınan, değişen veya görüşmeye bağlanan notu silmez."""
    veri = frappe.db.get_value("FCRM Note", iz["ad"], list(NOT_ALANLARI), as_dict=True, for_update=yaz)
    if not veri or veri.reference_docname != ad or veri.reference_doctype != "CRM Lead" or _ozet(veri, NOT_ALANLARI) != iz["ozet"]:
        return False
    return not silme_deposu.kopanlari_bul([{"tablo": "FCRM Note", "d": veri}])


def _ek_metin(aday, satir):
    """Ana alanlara sığmayan iletişim değerlerini mevcut not biçimine çevirir."""
    var = _anahtarlar(aday)
    telefon = [no for no in satir["telefon"].split("|") if no and segment.tel_anahtar(no) not in var]
    posta = [adres for adres in satir["eposta"].split("|") if adres and adres not in var]
    satirlar = []
    if telefon:
        satirlar.append("Diğer telefonlar: " + ", ".join(telefon))
    if posta:
        satirlar.append("Diğer e-postalar: " + ", ".join(posta))
    return "<br>".join(html.escape(metin) for metin in satirlar)


def _not_ekle(ad, aday, satir, yaz=True):
    """Aynı notu ikinci kez eklemez. Kaydedilen metnin özetini döndürür."""
    metin = _ek_metin(aday, satir)
    if not metin:
        return None
    filtre = {"reference_doctype": "CRM Lead", "reference_docname": ad, "title": EK_BASLIK}
    if any(
        segment.not_oku(s.content) == segment.not_oku(metin)
        for s in frappe.get_all("FCRM Note", filters=filtre, fields=["content"], limit=0)
    ):
        return None
    if not yaz:
        return True
    belge = frappe.get_doc(dict(doctype="FCRM Note", content=metin, **filtre))
    belge.flags.ignore_notifications = True
    belge.flags.mute_email = True
    belge.insert()
    veri = frappe.db.get_value("FCRM Note", belge.name, list(NOT_ALANLARI), as_dict=True)
    return {"ad": belge.name, "ozet": _ozet(veri, NOT_ALANLARI)}


def _arsivle(ad, proje, baglar=None):
    """Açılan adayı geçmişiyle birlikte CRM'in geri alma deposuna taşır."""
    belge = frappe.get_doc("CRM Lead", ad)
    silme_deposu.islemi_baslat()
    kod = silme_deposu.sakla(
        {
            "tur": "adaylar",
            "kod": belge.sp_kod,
            "ad": belge.lead_name or ad,
            "proje": proje,
            "tablo": "CRM Lead",
            "belge_adi": ad,
            "silen": frappe.session.user,
            "silen_adi": frappe.session.user,
            "zaman": frappe.utils.now_datetime(),
        }
    )
    silme_deposu.sil(kod, baglar or silme_deposu.tazele(silme_deposu.topla("CRM Lead", ad)), plan_geri_alma=baglar is not None)
    silme_deposu.islemi_dogrula()


def _yeni(depo, satir, alanlar):
    """Standart kaynak, kod sayacı ve geçmişle sorumlusuz aday açar."""
    from .kayitlar import aday_olustur

    veri = dict(
        ad=satir["ad"],
        kaynak="diger",
        kurum_adi=alanlar.get("organization"),
        telefon=alanlar.get("mobile_no"),
        ikinci_telefon=alanlar.get("phone"),
        eposta=alanlar.get("email"),
        unvan=satir["unvan"],
        segment_kaynak=satir["etiket"],
        **bolge.oku(alanlar),
    )
    veri.update({ad: alanlar[ad] for ad in segment.SUTUNLAR if ad in alanlar})
    onceki = {ad: frappe.flags.get(ad) for ad in ("mute_emails", "in_import", "sp_segment_plan")}
    try:
        frappe.flags.update({"mute_emails": True, "in_import": True, "sp_segment_plan": True})
        aday = aday_olustur(depo, veri, bildir=False, sorumlusuz=True)
        if frappe.db.get_value("CRM Lead", aday.name, "lead_owner"):
            frappe.throw("Plan adayı sorumlusuz açılamadı.")
        not_izi = _not_ekle(aday.name, alanlar, satir)
        return [aday.name, None, _imza(aday.name), not_izi]
    finally:
        frappe.flags.update(onceki)


def _gecerli(alan, deger):
    """Frappe'nin kayıt denetimini yazmadan önce uygular."""
    try:
        if alan == "telefon":
            return bool(frappe.utils.validate_phone_number(deger))
        return bool(frappe.utils.validate_email_address(deger))
    except (ValueError, frappe.ValidationError):
        return False


def _hata(hata, sira):
    """Hataya ait metni, kayıt içeriğini ve yerel değişkenleri günlüğe taşımaz."""
    frappe.log_error(title="CRM plan işlemi", message=f"{type(hata).__name__}, satır {sira}")


def _sure_doldu(baslangic):
    """İşçi kapanmadan son partiyi kesinleştirmek için süre bırakır."""
    return time.monotonic() - baslangic >= 6600


def _ozet_yaz(yol, sonuc):
    """Önce geçici dosyaya yazar. Okuyucu yarım bir sonuç görmez."""
    yol.parent.mkdir(parents=True, exist_ok=True)
    gecici = yol.with_suffix("." + uuid4().hex + ".tmp")
    try:
        with open(gecici, "x", encoding="utf8", opener=lambda ad, kip: os.open(ad, kip, 0o600)) as akis:
            json.dump(sonuc, akis, ensure_ascii=False)
            akis.flush()
            os.fsync(akis.fileno())
        gecici.replace(yol)
    finally:
        gecici.unlink(missing_ok=True)


def _uygula(depo, satir, adaylar, adlar, bag, yaz):
    """Tek bir plan satırını işler. Birden çok adayda yalnız ortak alanları yazar."""
    if not adlar:
        alanlar = segment.plan_farki({}, satir)
        return [_yeni(depo, satir, alanlar)] if yaz else []
    parti = []
    coklu = len(adlar) > 1
    for ad in adlar:
        aday = adaylar[ad]
        fark = segment.plan_farki(aday, satir, coklu)
        if bag:
            fark.pop("organization", None)
        not_izi = None if coklu else _not_ekle(ad, {**aday, **fark}, satir, yaz)
        if fark or not_izi:
            parti.append([ad, {alan: aday.get(alan) for alan in fark}, fark, not_izi])
            if yaz and fark:
                _yaz("CRM Lead", ad, fark)
    for ad, _, fark, _ in parti:
        adaylar[ad].update(fark)
    return parti


def _plan(proje, dosya, yaz=0, kimlik=None):
    """Aynı proje ve aynı dosya içeriğinde son kesinleşen satırdan devam eder."""
    from .depo import Depo
    from .kayitlar import aday_kurumu_bag_mi
    from .yetki import crm_baglami

    gerekli = (*sutunlar("CRM Lead"), "sp_plan_adayi", "sp_segment_kaynak")
    if segment_sutunlari.mevcut("CRM Lead", gerekli) != gerekli:
        frappe.throw("Planı uygulamadan önce siteyi güncelleyin.")
    baslangic = time.monotonic()
    yaz = int(yaz) == 1
    say = Counter(okunan=0, yazilan=0, yeni=0, degisecek=0, hatali=0, kisi_var=0, gecersiz_telefon=0, gecersiz_eposta=0)
    hatali_satirlar = []
    icerik = _dosya(dosya).get_content()
    ham = icerik.encode() if isinstance(icerik, str) else icerik
    anahtar = hashlib.sha256(proje.encode() + b"\0" + ham).hexdigest()
    devam = _yol("segment-" + anahtar[:32] + ".jsonl").with_suffix(".devam")
    konum = json.loads(devam.read_text(encoding="utf8")) if yaz and devam.exists() else {}
    basla = konum.get("son", 0)
    gunlukler = konum.get("gunlukler", [])
    satirlar = list(segment.plan_oku(icerik, say, _gecerli))
    dizin = _dizin(proje)
    kisiler = _kisi_anahtarlari(proje)
    silinen = _silinenler(proje)
    bag = aday_kurumu_bag_mi()
    varsayilan = proje_izni.varsayilan()
    depo = None
    gunluk = None
    durum_adi = "bitti"
    with ExitStack() as dosyalar:
        for bas in range(basla, len(satirlar), PLAN_PARTI):
            _yenile()
            parti = []
            grup = satirlar[bas : bas + PLAN_PARTI]
            hedefler = sorted({ad for _, anahtarlar in grup for anahtar in anahtarlar for ad in dizin.get(anahtar, ())})
            adaylar = {
                aday.name: aday
                for sira in range(0, len(hedefler), PARTI)
                for aday in _satirlar("CRM Lead", proje, "", yaz, hedefler[sira : sira + PARTI])
            }
            for satir, anahtarlar in grup:
                _yenile()
                say["okunan"] += 1
                frappe.flags.sp_plan_satir = satir["sira"]
                if not anahtarlar:
                    say["hatali"] += 1
                    hatali_satirlar.append(satir["sira"])
                    continue
                adlar = sorted(set().union(*(dizin.get(anahtar, ()) for anahtar in anahtarlar)))
                if not adlar:
                    if silinen.intersection(anahtarlar) or satir["incele"] == "1":
                        say["atlanan"] += 1
                        continue
                    if kisiler.intersection(anahtarlar):
                        say["kisi_var"] += 1
                        continue
                    if varsayilan != proje:
                        frappe.throw("Sorumlusuz aday yalnız sitenin varsayılan projesinde açılabilir.")
                    if yaz and depo is None:
                        depo = Depo(crm_baglami())
                        if depo.b.proje != proje:
                            frappe.throw("Yöneticinin projesi planla uyuşmuyor.")
                elif any(ad not in adaylar or not anahtarlar.intersection(_anahtarlar(adaylar[ad])) for ad in adlar):
                    say["atlanan"] += 1
                    continue
                if yaz:
                    frappe.db.savepoint("sp_plan_satiri")
                try:
                    ek = _uygula(depo, satir, adaylar, adlar, bag, yaz)
                except Exception as hata:
                    if yaz:
                        frappe.db.rollback(save_point="sp_plan_satiri")
                    # İşçi belleksiz kaldıysa sonraki satırı güvenle işleyemeyiz.
                    if isinstance(hata, MemoryError):
                        raise
                    say["hatali"] += 1
                    hatali_satirlar.append(satir["sira"])
                    _hata(hata, satir["sira"])
                    continue
                if yaz:
                    frappe.db.release_savepoint("sp_plan_satiri")
                if not adlar:
                    say["yeni"] += 1
                else:
                    say["degisecek"] += len(ek)
                parti.extend(ek)
            son = bas + len(grup)
            if yaz:
                if parti:
                    if not gunluk:
                        gunluk = "segment-" + uuid4().hex + ".jsonl"
                        yol = _yol(gunluk)
                        yol.parent.mkdir(parents=True, exist_ok=True)
                        log = dosyalar.enter_context(open(yol, "x", encoding="utf8", opener=lambda ad, kip: os.open(ad, kip, 0o600)))
                        gunlukler.append(gunluk)
                        _ilerle(kimlik, Counter(okunan=bas - basla, yazilan=0), gunluk, gunlukler=gunlukler)
                    for sira in range(0, len(parti), PARTI):
                        log.write(json.dumps([proje, "CRM Lead", parti[sira : sira + PARTI]], ensure_ascii=False) + "\n")
                    log.flush()
                    os.fsync(log.fileno())
                _kesinlestir()
                say["yazilan"] += len(parti)
                if son < len(satirlar):
                    _ozet_yaz(devam, {"son": son, "gunlukler": gunlukler})
                else:
                    devam.unlink(missing_ok=True)
            _ilerle(kimlik, say, gunluk, gunlukler=gunlukler, hatali_satirlar=hatali_satirlar)
            if yaz and son < len(satirlar) and _sure_doldu(baslangic):
                durum_adi = "sürdürülebilir"
                break
    return {"sayilar": dict(say), "dosya": gunluk, "durum": durum_adi, "gunlukler": gunlukler, "hatali_satirlar": hatali_satirlar}


def _taze(anahtar):
    """Yazma sırasında da yerel kopya tutan sürümlerde yalnız bu anahtarı atar."""
    depo = frappe.cache()
    frappe.local.cache.pop(depo.make_key(anahtar), None)
    return depo.get_value(anahtar, expires=True)


def _bekleyen():
    """Frappe 15'in istek içindeki eski değerini kullanmaz."""
    return _taze(BEKLEYEN)


def _yenile(zorla=False):
    """Yalnız kilidin sahibi süreyi uzatabilir. Sahiplik kaybolursa yazma durur."""
    kilit = frappe.flags.sp_segment_kilit
    if zorla or time.monotonic() >= frappe.flags.sp_segment_yenile:
        kilit.reacquire()
        frappe.flags.sp_segment_yenile = time.monotonic() + KILIT_SURESI / 3
        if kimlik := frappe.flags.sp_segment_is:
            frappe.cache().set_value(BEKLEYEN, kimlik, expires_in_sec=KILIT_SURESI)


def _kesinlestir():
    """Kilit hâlâ bu işçideyse partiyi kalıcı yapar."""
    _yenile(True)
    frappe.db.commit()


@contextmanager
def _kilit(kimlik=None):
    """Kuyruk ve doğrudan çağrılar aynı site kilidini kullanır."""
    kilit = frappe.cache().lock(f"segment:{frappe.local.site}", timeout=KILIT_SURESI)
    if not kilit.acquire(blocking=False):
        frappe.throw("Bir doldurma işi sürüyor.")
    try:
        if _bekleyen() != kimlik:
            frappe.throw("Bir doldurma işi sırada.")
        frappe.flags.sp_segment_kilit = kilit
        frappe.flags.sp_segment_is = kimlik
        frappe.flags.sp_plan_satir = 0
        _yenile(True)
        try:
            yield
        finally:
            if kimlik and kilit.owned() and _bekleyen() == kimlik:
                frappe.cache().delete_value(BEKLEYEN)
    finally:
        if kilit.owned():
            kilit.release()
        frappe.flags.sp_segment_kilit = None
        frappe.flags.sp_segment_is = None


def _sonuc_yolu(kimlik):
    """İş kimliğine ait kişisiz özet günlüklerle aynı dizindedir."""
    return _yol(f"segment-{kimlik}.jsonl").with_suffix(".json")


def _sonuc_oku(kimlik):
    """Önbellek boşsa kalıcı özeti okur."""
    sonuc = _taze("sp-segment-" + kimlik)
    if sonuc:
        return sonuc
    yol = _sonuc_yolu(kimlik)
    return json.loads(yol.read_text(encoding="utf8")) if yol.exists() else None


def _ilerle(kimlik, say, dosya, durum="sürüyor", **ek):
    """Son kesinleşen partinin sayılarını ve günlük adını saklar."""
    if kimlik:
        sonuc = dict(durum=durum, okunan=say.get("okunan", 0), yazilan=say.get("yazilan", 0), dosya=dosya, sayilar=dict(say), **ek)
        _ozet_yaz(_sonuc_yolu(kimlik), sonuc)
        frappe.cache().set_value("sp-segment-" + kimlik, sonuc, expires_in_sec=86400)


def doldur(proje, yaz=0):
    """Kayıtları sayar veya kuralları uygular."""
    _yonetici()
    with _kilit():
        return _doldur(proje, yaz)


def geri_al(proje, dosya, yaz=0):
    """Günlükleri denetler veya değişmeden kalan kayıtları geri alır."""
    _yonetici()
    with _kilit():
        return _geri_al(proje, dosya, yaz)


def plan_uygula(proje, dosya, yaz=0):
    """Özel File kaydındaki planı sayar veya uygular."""
    _yonetici()
    _proje_denetle(proje)
    with _kilit():
        return _plan(proje, dosya, yaz)


def _calistir(kimlik, proje, yaz, dosya=None, geri=False):
    """Hata halinde kişi bilgisi yerine türü ve satır numarasını bildirir."""
    try:
        _yonetici()
        _proje_denetle(proje)
        with _kilit(kimlik):
            if geri:
                say = _geri_al(proje, dosya, yaz, kimlik)
                _ilerle(kimlik, say, None, "bitti", gunlukler=dosya if isinstance(dosya, list) else [dosya])
            elif dosya is None:
                sonuc = _doldur(proje, yaz, kimlik)
                _ilerle(kimlik, sonuc["sayilar"], sonuc["dosya"], "bitti")
            else:
                sonuc = _plan(proje, dosya, yaz, kimlik)
                _ilerle(kimlik, sonuc.pop("sayilar"), **sonuc)
    except Exception as hata:
        frappe.db.rollback()
        if _bekleyen() == kimlik:
            frappe.cache().delete_value(BEKLEYEN)
        sira = frappe.flags.get("sp_plan_satir") or 0
        _hata(hata, sira)
        onceki = _sonuc_oku(kimlik) or {}
        _ilerle(
            kimlik,
            onceki.get("sayilar", {}),
            onceki.get("dosya"),
            "hata",
            hata=f"İş tamamlanamadı. Son satır numarası {sira}.",
            gunlukler=onceki.get("gunlukler", []),
            hatali_satirlar=onceki.get("hatali_satirlar", []),
        )
        if isinstance(hata, MemoryError):
            raise


def _baslat(proje, yaz, dosya=None, geri=False):
    """İşçi devralınca uzun kuyruk rezervasyonu kısa kilide dönüşür."""
    _yonetici()
    _proje_denetle(proje)
    kimlik = uuid4().hex
    with _kilit():
        _ilerle(kimlik, Counter(), None)
        frappe.cache().set_value(BEKLEYEN, kimlik, expires_in_sec=SURE)
    try:
        frappe.enqueue(
            _calistir, queue="long", timeout=SURE, job_id=kimlik, kimlik=kimlik, proje=proje, yaz=int(yaz), dosya=dosya, geri=geri
        )
    except Exception as hata:
        if _bekleyen() == kimlik:
            frappe.cache().delete_value(BEKLEYEN)
        _ilerle(kimlik, Counter(), None, "hata", hata="İş sıraya alınamadı.")
        raise frappe.ValidationError("İş sıraya alınamadı.") from hata
    return {"is": kimlik}


@frappe.whitelist(methods=["POST"])
def baslat(proje: str, yaz: int = 0):
    """Mevcut kayıtların doldurma işini başlatır."""
    return _baslat(proje, yaz)


@frappe.whitelist(methods=["POST"])
def plan_baslat(proje: str, dosya: str, yaz: int = 0):
    """Özel plan dosyasının sayımını veya uygulamasını başlatır."""
    _yonetici()
    _dosya(dosya)
    return _baslat(proje, yaz, dosya)


@frappe.whitelist(methods=["POST"])
def geri_al_baslat(proje: str, dosya: str | list[str], yaz: int = 0):
    """Günlük adlarını uygulama sırasında alır, geri alma işini başlatır."""
    _yonetici()
    _gunlukler(dosya)
    return _baslat(proje, yaz, dosya, geri=True)


@frappe.whitelist(methods=["GET"])
def durum(is_kimligi: str):
    """Önbellekteki veya diskteki son sonucu gösterir."""
    _yonetici()
    if not re.fullmatch("[a-f0-9]{32}", is_kimligi):
        frappe.throw("İş kimliği geçersiz.")
    sonuc = _sonuc_oku(is_kimligi)
    if not sonuc:
        frappe.throw("İş sonucu bulunamadı.")
    if sonuc["durum"] == "sürüyor" and _bekleyen() != is_kimligi:
        return {**sonuc, "durum": "hata", "hata": "İş kesildi. Son kaydedilen sayıları kontrol edin."}
    return sonuc
