"""Kayıt yazılırken çalışan kurallar. Çoklu değerlerin ayracı dik çizgidir."""

import csv
import html
import io
import json
import re
from functools import cache, lru_cache
from pathlib import Path

from . import bolge

ALANLAR = {
    "taraf": "Alıcı ya da satıcı",
    "sektor": "Sektör",
    "isletme_turu": "İşletme türü",
    "telefon_turu": "Telefon türü",
    "eposta_turu": "E-posta türü",
    "unvan": "Unvan",
    "etiket": "Kaynak etiketi",
}
SUTUNLAR = tuple("sp_" + a for a in ALANLAR)
ESKI_TARAF = "Alıcı ve satıcı"
IKI_TARAF = "Alıcı|Satıcı"
COKLU = {"taraf", "sektor", "telefon_turu", "eposta_turu", "isletme_turu"}
VERI = json.loads(Path(__file__).with_name("veri").joinpath("segment_kurallari.json").read_text(encoding="utf8"))


def derle(kosul):
    """İç içe koşulları bir kez derler."""
    if "ve" in kosul or "veya" in kosul:
        bag = "ve" if "ve" in kosul else "veya"
        birlestir = all if bag == "ve" else any
        alt = [derle(k) for k in kosul[bag]]
        return lambda x: birlestir(f(x) for f in alt)
    ((alan, ifade),) = kosul.items()
    ara = re.compile(r"\b(?:" + ifade + r")\b").search
    return lambda x: ara(x.get(alan, ""))


def kurallar():
    """Sektörleri de öncelik sıralı kurallara ekler."""
    liste = VERI["kurallar"].copy()
    for ad, ifade in VERI["sektor"].items():
        liste.append({"id": "sektor:" + ad, "kosul": {"etiket": ifade}, "sonuc": {"sektor": ad}})
    return [(kural, derle(kural["kosul"])) for kural in sorted(liste, key=lambda kural: -kural.get("oncelik", 0))]


KURALLAR = kurallar()


def numara(ham):
    """Telefonu ülke koduyla eşleştirir. Boş ve bozuk numarayı ayırır."""
    metin = re.sub(r"[\s().-]", "", str(ham or "").strip())
    if not metin:
        return ""
    if metin.startswith("00"):
        metin = "+" + metin[2:]
    if metin.startswith("+") and not metin.startswith("+90"):
        return metin[1:] if re.fullmatch(r"\+[1-9]\d{6,14}", metin) else "hatali"
    eslesme = re.fullmatch(r"(?:\+?90(?:90)?)?0?((?:[2-5]|8(?=50|00))\d{9}|444\d{4})", metin)
    return "90" + eslesme[1] if eslesme else "hatali"


def not_oku(metin):
    """Biçimli notun başlıklarını ve değerlerini ayırır."""
    satirlar = re.sub(r"(?i)<(?:br|/?p|/?div|/?li)\b[^>]*>", "\n", metin or "")
    duz = html.unescape(re.sub(r"<[^>]*>", "", satirlar))
    return {bolge.sade(baslik): deger.strip() for baslik, deger in re.findall(r"(?m)^([^:\n]+):[ \t]*([^\n]+)", duz)}


UNVAN = re.compile(VERI["unvan"])
SOZCUKLER = {bolge.sade(ad): ad for ad in VERI["unvan_sozcukleri"]}
ADRES_EKI = re.compile(VERI["adres_eki"])
SEKTORLER = [(kural, ara) for kural, ara in KURALLAR if "sektor" in kural["sonuc"]]


SEKTOR_ADLARI = [re.compile(ifade) for ifade in VERI["sektor"].values()]
ETIKET = re.compile(VERI["kaynak_etiketi"])
TUR_KURALLARI = [test for kural, test in KURALLAR if "taraf" in kural["sonuc"] or "isletme_turu" in kural["sonuc"]]
BUYUK_HARF = str.maketrans("iı", "İI")


@lru_cache(maxsize=4096)
def unvan_yaz(gorev):
    """Bilinen etiketleri ayırır. Sözlükte olmayan görev de aranabilir."""
    if not gorev or len(gorev) > 140:
        return None
    metin = bolge.sade(gorev)
    if UNVAN.fullmatch(metin):
        return " ".join(SOZCUKLER.get(bolge.sade(sozcuk), sozcuk.translate(BUYUK_HARF).upper()) for sozcuk in gorev.split())
    if not any(harf.isalpha() for harf in metin) or ETIKET.search(metin):
        return None
    veri = {"etiket": metin, "isletme": metin}
    if any(test(veri) for test in TUR_KURALLARI):
        return None
    # Bir sözcüğün sektörle örtüşmesi tek başına tüm görevi etikete çevirmez.
    parcalar = (bolge.sade(parca) for parca in re.split(r"[,;&/]+", gorev))
    if all(any(desen.fullmatch(parca) for desen in SEKTOR_ADLARI) for parca in parcalar):
        return None
    return gorev.translate(BUYUK_HARF).upper()


def gorunen_unvan(kayit):
    """Kaynağın yazımını korur. Boş alan veya etiket için saklanan unvanı kullanır."""
    kaynak = kayit.get("designation") or kayit.get("job_title")
    if kaynak and unvan_yaz(kaynak.strip()):
        return kaynak
    return kayit.get("sp_unvan") or None


@cache
def merkez_adlari():
    """İş merkezlerinin bütün yazımlarını tam sözcük olarak arar."""
    return [
        (merkez, re.compile(r"\b(?:" + "|".join(re.escape(bolge.sade(ad)) for ad in [merkez["ad"], *merkez["yazimlar"]]) + r")\b"))
        for merkez in bolge.merkezler()
    ]


def uyumlu(merkez, il, ilce):
    """Merkezin bilinen ili ve ilçesi kayıtla çelişmemelidir."""
    return (not il or merkez["il"] == bolge.sehir_yaz(il)) and (
        not ilce or not merkez["ilce"] or bolge.sade(merkez["ilce"]) == bolge.sade(ilce)
    )


def adresten_merkez(adres, il, ilce):
    """Sokak adlarını eler. Tek site varsa semtten önce onu seçer."""
    if not adres:
        return None
    metin = bolge.sade(adres)
    siteler, semtler = set(), set()
    for merkez, desen in merkez_adlari():
        if not uyumlu(merkez, il, ilce) or (merkez["il_sart"] and not il):
            continue
        semt = merkez["ad"] in VERI["semtler"]
        for bulunan in desen.finditer(metin):
            if semt and ADRES_EKI.match(metin[bulunan.end() :].strip()):
                continue
            (semtler if semt else siteler).add(merkez["ad"])
    secim = siteler or semtler
    return next(iter(secim)) if len(secim) == 1 else None


def hesapla(kayit, olay="doldur"):
    """Etiketi, firma adını ve notu öncelik sırasıyla değerlendirir."""
    notlar = not_oku(kayit.get("notlar"))
    gorev = (kayit.get("designation") or kayit.get("job_title") or "").strip()
    unvan = unvan_yaz(gorev)
    kaynak = " ".join(dict.fromkeys(filter(None, (kayit.get("sp_segment_kaynak"), gorev if not unvan else None))))
    etiket = bolge.sade(" ".join(filter(None, (kaynak, kayit.get("industry"), kayit.get("source"), notlar.get("sektor")))))
    firma = (
        kayit.get("organization")
        or kayit.get("organization_name")
        or kayit.get("company_name")
        or re.split(r"\s+-\s*|\s*-\s+|/{2,}", kayit.get("lead_name") or "", maxsplit=1)[0]
    )
    veri = {"etiket": etiket, "isletme": etiket + " " + bolge.sade(firma)}
    sonuc, iz = {}, {}

    def ekle(ad, deger, kural):
        if deger and deger not in sonuc.get(ad, []) and (ad not in sonuc or ad in COKLU):
            sonuc.setdefault(ad, []).append(deger)
            iz.setdefault(ad, []).append(kural)

    if olay in VERI["olaylar"]:
        ekle("unvan", unvan, "unvan")
        ekle("etiket", kaynak, "kaynak")
    for kural, test in KURALLAR:
        if olay in kural.get("olaylar", VERI["olaylar"]) and test(veri):
            for ad, deger in kural["sonuc"].items():
                ekle(ad, deger, kural["id"])
    if "sektor" not in sonuc and firma and olay in VERI["olaylar"]:
        firma_verisi = {"etiket": bolge.sade(firma)}
        for kural, ara in SEKTORLER:
            if ara(firma_verisi):
                ekle("sektor", kural["sonuc"]["sektor"], "firma:" + kural["id"])
    for alanlar, ek, alan, hedef in [
        (("mobile_no", "phone"), "diger telefonlar", "numara", "telefon_turu"),
        (("email", "email_id"), "diger e postalar", "alan_adi", "eposta_turu"),
    ]:
        for ham in [*(kayit.get(a) for a in alanlar), notlar.get(ek)]:
            for parca in re.split(r"[,;:|/\n]+", ham or ""):
                if not parca.strip():
                    continue
                deger = numara(parca) if alan == "numara" else bolge.sade(parca.partition("@")[2])
                for kural, test in KURALLAR:
                    if hedef in kural["sonuc"] and olay in kural.get("olaylar", VERI["olaylar"]) and test({**veri, alan: deger}):
                        ekle(hedef, kural["sonuc"][hedef], kural["id"])
                        break
    if len(sonuc.get("taraf", [])) > 1:
        sonuc["taraf"] = IKI_TARAF.split("|")
    yer = bolge.oku(kayit)
    il, _, ilce = notlar.get("il ilce", "").partition("/")
    il = yer["sehir"] or bolge.il_adi(il)
    ilce = yer["ilce"] or (ilce.strip() if il else None)
    merkez = yer["is_merkezi"] or adresten_merkez(notlar.get("adres"), il, ilce)
    duz, _ = bolge.duzelt(il, ilce, merkez)
    for ad, deger in (duz or {}).items():
        ekle(ad, deger, "bolge.duzelt")
    return {a: metin for a, deger in sonuc.items() if len(metin := "|".join(deger)) <= 140}, iz


def fark(kayit, olay="doldur", *, unvan_degisti=False):
    """Yalnız boş alanları ve daha önce aynı kuralın yazdıklarını değiştirir."""
    once = json.loads(kayit.get("sp_segment_iz") or "{}")
    girdi = dict(kayit)
    for ad, anahtar in once.items():
        if kayit.get("sp_" + ad) == anahtar.get("deger"):
            girdi["sp_" + ad] = None
    sonuc, iz = hesapla(girdi, olay)
    if unvan_degisti or sonuc.get("unvan"):
        girdi["sp_unvan"] = None
    # Eski görev etiketi gerçek unvan girildiğinde de görünür kalır.
    if sonuc.get("unvan") and not sonuc.get("etiket") and kayit.get("sp_etiket"):
        girdi["sp_etiket"] = kayit["sp_etiket"]
    yeni, degisen = {}, {}
    aday = kayit.get("doctype", "CRM Lead") == "CRM Lead"
    if aday:
        parca = re.split(r"\s+-\s*|\s*-\s+|/{2,}", kayit.get("lead_name") or "", maxsplit=1)
        if len(parca) == 2 and parca[1].strip() and len(parca[0].strip()) <= 140:
            sonuc["kurum_adi"] = parca[0].strip()
            iz["kurum_adi"] = ["lead_name"]
    for ad in (*ALANLAR, *bolge.ALANLAR, *(("kurum_adi",) if aday else ())):
        sutun = "sp_" + ad
        if ad != "unvan" and not kayit.get(sutun) and ad in once and (once[ad].get("elle_bos") or olay == "degistir"):
            yeni[ad] = {"elle_bos": True}
            continue
        if girdi.get(sutun):
            continue
        if sonuc.get(ad):
            yeni[ad] = {"deger": sonuc[ad], "kural": iz[ad]}
        if (kayit.get(sutun) or None) != sonuc.get(ad):
            degisen[sutun] = sonuc.get(ad)
    if yeni != once:
        degisen["sp_segment_iz"] = json.dumps(yeni, ensure_ascii=False, sort_keys=True)
    if aday:
        anahtarlar = {
            "sp_tel1": tel_anahtar(kayit.get("mobile_no")),
            "sp_tel2": tel_anahtar(kayit.get("phone")),
            "sp_eposta_anahtari": posta_anahtari(kayit.get("email")) or None,
        }
        degisen.update({anahtar: deger for anahtar, deger in anahtarlar.items() if (kayit.get(anahtar) or None) != deger})
    return degisen


def posta_anahtari(adres):
    """Büyük İ harfini tek karakterli küçük i olarak eşler."""
    deger = (adres or "").strip().lower().replace("i\u0307", "i")
    return deger if len(deger) <= 140 else ""


def tel_anahtar(telefon):
    """Bozuk numarayı eşleşme dışında tutar."""
    numara_degeri = numara(telefon)
    return numara_degeri if numara_degeri and numara_degeri != "hatali" else None


def eposta_turu(deger):
    """Önceki planları, kayıtları ve kayıtlı filtreleri yeni adla oku."""
    if not deger or "Ücretsiz" not in deger:
        return deger
    return "|".join("Kişisel (Gmail gibi)" if ad == "Ücretsiz" else ad for ad in deger.split("|"))


def oku(kayit):
    """Liste için önceden hesaplanan alanları okur."""
    sonuc = {alan: kayit.get("sp_" + alan) or None for alan in ALANLAR}
    if not sonuc["unvan"]:
        sonuc["unvan"] = unvan_yaz(kayit.get("designation") or kayit.get("job_title"))
    sonuc["eposta_turu"] = eposta_turu(sonuc["eposta_turu"])
    if sonuc["taraf"] == ESKI_TARAF:
        sonuc["taraf"] = IKI_TARAF
    return sonuc


def gorunen_alanlar(kayit):
    """Satırlarda ve kişi eşlemesinde filtre anahtarı yerine kaynak yazımını gösterir."""
    return {**oku(kayit), "unvan": gorunen_unvan(kayit)}


def tamamla(kisi, kurum, adaylar):
    """Boş kişi alanlarını önce kurumdan sonra tek görünür adaydan tamamlar."""
    aday = adaylar[0] if len(adaylar) == 1 else {}
    return {alan: kisi.get(alan) or kurum.get(alan) or aday.get(alan) or None for alan in (*ALANLAR, *bolge.ALANLAR, "kurum_adi")}


def eslesmeler(kisiler, adaylar):
    """İki anahtarı da eşleşen adayı yalnız bir kez sayar."""
    dizin = {}
    for aday in adaylar:
        for anahtar in (aday.get("sp_tel1"), aday.get("sp_tel2"), aday.get("sp_eposta_anahtari")):
            if anahtar:
                dizin.setdefault(anahtar, {})[aday["name"]] = aday
    sonuc = {}
    for kisi in kisiler:
        bulunan = {}
        for anahtar in (*[tel_anahtar(telefon) for telefon in kisi["_telefonlar"]], posta_anahtari(kisi["eposta"])):
            bulunan.update(dizin.get(anahtar, {}))
        if len(bulunan) == 1:
            aday = next(iter(bulunan.values()))
            sonuc[kisi["_ad"]] = [
                {**gorunen_alanlar(aday), **bolge.oku(aday), "kurum_adi": aday.get("organization") or aday.get("sp_kurum_adi")}
            ]
    return sonuc


PLAN_BASLIK = ("telefon", "eposta", "ad", "kurum_adi", *bolge.ALANLAR, *ALANLAR, "incele")


def plan_farki(aday, satir, coklu=False):
    """Ortak numarada yalnız üç alanı, tek eşleşmede boş alanları tamamlar."""
    alanlar = ("taraf", "sektor", "isletme_turu") if coklu else ALANLAR
    iz = json.loads(aday.get("sp_segment_iz") or "{}")
    bos = {ad for ad, kayit in iz.items() if kayit.get("elle_bos")}
    sonuc = {"sp_" + ad: satir[ad] for ad in alanlar if ad not in bos and satir.get(ad) and not aday.get("sp_" + ad)}
    if "sp_eposta_turu" in sonuc:
        sonuc["sp_eposta_turu"] = eposta_turu(sonuc["sp_eposta_turu"])
    if sonuc.get("sp_taraf") == ESKI_TARAF:
        sonuc["sp_taraf"] = IKI_TARAF
    if "sp_unvan" in sonuc:
        anahtar = unvan_yaz(sonuc.pop("sp_unvan"))
        if anahtar and not unvan_yaz(aday.get("job_title")):
            sonuc["sp_unvan"] = anahtar
    if coklu:
        return sonuc
    if "kurum_adi" not in bos and satir.get("kurum_adi") and not (aday.get("organization") or aday.get("sp_kurum_adi")):
        sonuc["organization"] = satir["kurum_adi"]
    if not aday.get("email") and satir.get("eposta"):
        sonuc["email"] = satir["eposta"].split("|")[0]
        if not aday.get("sp_eposta_anahtari"):
            sonuc["sp_eposta_anahtari"] = posta_anahtari(sonuc["email"])
    mevcut_no = {tel_anahtar(aday.get(alan)) for alan in ("mobile_no", "phone")}
    kalan = [no for no in satir.get("telefon", "").split("|") if tel_anahtar(no) not in mevcut_no]
    for sutun, anahtar in (("mobile_no", "sp_tel1"), ("phone", "sp_tel2")):
        if kalan and not aday.get(sutun):
            sonuc[sutun] = kalan.pop(0)
            sonuc[anahtar] = tel_anahtar(sonuc[sutun])
    mevcut = bolge.oku(aday)
    if any(mevcut[ad] and satir.get(ad) and bolge.sade(mevcut[ad]) != bolge.sade(satir[ad]) for ad in bolge.ALANLAR):
        return sonuc
    il, ilce, merkez = (mevcut[ad] or satir.get(ad) for ad in bolge.ALANLAR)
    bilinen = bolge.merkez_bul(merkez, bolge.il_adi(il)) if merkez else None
    if bilinen and not uyumlu(bilinen, il, ilce):
        return sonuc
    yer, hata = bolge.duzelt(il, ilce, merkez)
    if not hata:
        sonuc.update({sutun: yer[ad] for ad, sutun in bolge.ALANLAR.items() if ad not in bos and yer[ad] and not mevcut[ad]})
    return sonuc


def gecerli_posta(adres):
    """Üretimde tek adres, geçerli alan adı ve nokta ayrımını arar."""
    yerel, _, alan = adres.partition("@")
    return (
        "undisclosed-recipient" not in adres
        and len(adres) <= 140
        and len(yerel) <= 64
        and re.fullmatch(r"[a-z0-9_+-]+(?:\.[a-z0-9_+-]+)*", yerel)
        and re.fullmatch(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}", alan)
    )


def plan_oku(icerik, say=None, denetle=None):
    """Önce bütün dosyayı denetler. Site, geçersiz değerleri ve sorunlu satırları sayar."""
    if isinstance(icerik, bytes):
        icerik = icerik.decode("utf-8-sig")
    okuyucu = csv.DictReader(io.StringIO(icerik.lstrip("\ufeff"), newline=""), delimiter=";", strict=True)
    if tuple(okuyucu.fieldnames or ()) != PLAN_BASLIK:
        raise ValueError("Planın sütunları geçersiz.")
    gorulen = set()
    for sira, satir in enumerate(okuyucu, 2):
        if None in satir or None in satir.values() or satir["incele"] not in ("0", "1"):
            if say is None:
                raise ValueError("Plan satırı geçersiz.")
            yield {"sira": sira}, set()
            continue
        for alan, metin in satir.items():
            if metin.startswith("'") and metin[1:].startswith(("=", "+", "-", "@", "\t", "\r")):
                metin = metin[1:]
            if alan not in ("telefon", "eposta") and len(metin) > 140:
                if say is not None:
                    say["uzun"] += 1
                metin = ""
            satir[alan] = metin
        satir["eposta_turu"] = eposta_turu(satir["eposta_turu"])
        if satir["taraf"] == ESKI_TARAF:
            satir["taraf"] = IKI_TARAF
        anahtarlar = set()
        for alan in ("telefon", "eposta"):
            liste = []
            for ham in filter(None, satir[alan].split("|")):
                telefon = alan == "telefon"
                anahtar = tel_anahtar(ham) if telefon else posta_anahtari(ham)
                deger = "+" + anahtar if telefon and anahtar else anahtar
                if not anahtar or (not telefon and not gecerli_posta(anahtar)) or (denetle and not denetle(alan, deger)):
                    if say is None:
                        raise ValueError("Planın iletişim bilgisi geçersiz.")
                    say["gecersiz_" + alan] += 1
                    continue
                if anahtar not in anahtarlar:
                    liste.append(deger)
                    anahtarlar.add(anahtar)
            satir[alan] = "|".join(liste)
        if not anahtarlar or gorulen.intersection(anahtarlar) or not satir["ad"].strip():
            if say is None:
                raise ValueError("Plan anahtarı veya adı geçersiz.")
            anahtarlar.clear()
        gorulen.update(anahtarlar)
        if say is not None:
            satir["sira"] = sira
        yield satir, anahtarlar
