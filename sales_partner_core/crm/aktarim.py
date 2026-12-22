"""CRM dışa ve içe aktarma uçları.

Dışa aktarma kullanıcının görebildiği kayıtları CSV dosyası olarak verir.
İçe aktarma aday, kişi ve kurum ekler. Dosya CSV metni ya da Excel'den çevrilmiş satır listesidir.
Her kayıt türünün kendi başlık kuralı ve kendi benzer kayıt denetimi vardır: `LISTE_KURALLARI`.
Kural ön yüzün örnek API'sindeki kuraldır. Kaynak: `crmAktarim.ts`.

Dosya noktalı virgülle ayrılır ve UTF-8 işaretiyle başlar. Böylece Excel Türkçe harfleri doğru açar.
Formül gibi başlayan hücrenin başına kesme işareti konur. Böylece Excel hücreyi çalıştırmaz.
"""

import re

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.bicim import kucuk
from sales_partner_core.crm import ozel_alan
from sales_partner_core.crm.denetim import denetim_yaz
from sales_partner_core.crm.depo import BELIRTILMEDI, Depo
from sales_partner_core.crm.kayitlar import (
    ad_bol,
    aday_alanlarini_dogrula,
    aday_olustur,
    benzer_kayitlar,
    eposta_anahtari,
    gorunen_ad,
    hareket_yaz,
    kayit_alanlarini_dogrula,
    nesne,
    sorumlu_ekli_ad,
    temsilciler,
)
from sales_partner_core.crm.sabitler import ADAY_DURUM_ADLARI, ASAMA_ADLARI, KAYNAK_ADLARI
from sales_partner_core.crm.yetki import yazma_izni

# Dosyanın sınırları. Sınırlar CSV metninde de Excel'den gelen satır listesinde de aynıdır.
EN_COK_SATIR = 500
EN_COK_SUTUN = 50
HUCRE_EN_UZUN = 500

FORMUL = re.compile(r"^[=+\-@\t\r]")
TIRNAK_GEREKEN = re.compile(r'[";\r\n]')


def hucre(deger) -> str:
    if deger is None:
        return ""
    if isinstance(deger, int | float) and not isinstance(deger, bool):
        # Tam sayı olan tutar ondalıksız yazılır: 96000.0 değil 96000.
        return str(int(deger)) if float(deger).is_integer() else str(deger)
    deger = str(deger)
    guvenli = f"'{deger}" if FORMUL.match(deger) else deger
    if TIRNAK_GEREKEN.search(guvenli) or guvenli != deger:
        return '"' + guvenli.replace('"', '""') + '"'
    return guvenli


def csv(basliklar: list[str], satirlar: list[list]) -> str:
    govde = "\r\n".join(";".join(hucre(h) for h in satir) for satir in [basliklar, *satirlar])
    return f"\ufeff{govde}\r\n"


def _bilinen(deger: str) -> str | None:
    return None if deger == BELIRTILMEDI else deger


def _ozel_hucre(tanim: dict, ozel: dict):
    """Özel alanın dosyadaki değeri. Sayı sayı olarak, tarih yıl-ay-gün olarak yazılır."""
    from sales_partner_core.crm.ozel_alan import deger_metni

    if tanim["anahtar"] not in ozel:
        return None
    deger = ozel[tanim["anahtar"]]
    if isinstance(deger, int | float) and not isinstance(deger, bool):
        return deger
    return str(deger) if tanim["tur"] == "tarih" else deger_metni(tanim, deger)


def _adaylar(d: Depo) -> str:
    # Şirketin açık özel alanları da sütun olur.
    ozel = d.ozel_alanlar
    return csv(
        ["Kod", "Ad", "Kurum", "Telefon", "E-posta", "Durum", "Sorumlu", "Kayıt günü", *(t["etiket"] for t in ozel)],
        [
            [
                a["kod"],
                a["ad"],
                a["kurum_adi"],
                a["telefon"],
                a["eposta"],
                ADAY_DURUM_ADLARI[a["durum"]],
                d.kisi_rehberi.ad(a["_sahip"]),
                a["kayit_tarihi"],
                *(_ozel_hucre(t, a["ozel"]) for t in ozel),
            ]
            for a in d.adaylar
        ],
    )


def _firsatlar(d: Depo) -> str:
    # Kayıt türünün açık özel alanları son sütunlar olur. Başlık alanın adıdır.
    ozel = d.ozel_gruplari["firsat"]
    return csv(
        ["Kod", "Ad", "Kurum", "Aşama", "Tutar", "Beklenen kapanış", "Sorumlu", *(t["etiket"] for t in ozel)],
        [
            [
                f["kod"],
                f["ad"],
                gorunen_ad(d, "kurum", f["kurum_kodu"]),
                ASAMA_ADLARI[f["asama"]],
                f["tutar"],
                f["beklenen_kapanis"],
                d.kisi_rehberi.ad(f["_sahip"]),
                *(_ozel_hucre(t, f["_ozel"]) for t in ozel),
            ]
            for f in d.firsatlar
        ],
    )


def _kisiler(d: Depo) -> str:
    ozel = d.ozel_gruplari["kisi"]
    return csv(
        ["Kod", "Ad", "Unvan", "Kurum", "Telefon", "E-posta", *(t["etiket"] for t in ozel)],
        [
            [
                k["kod"],
                k["ad"],
                k["unvan"],
                gorunen_ad(d, "kurum", k["kurum_kodu"]),
                k["telefon"],
                k["eposta"],
                *(_ozel_hucre(t, k["_ozel"]) for t in ozel),
            ]
            for k in d.kisiler
        ],
    )


def _kurumlar(d: Depo) -> str:
    ozel = d.ozel_gruplari["kurum"]
    return csv(
        ["Kod", "Ad", "Sektör", "Şehir", *(t["etiket"] for t in ozel)],
        [
            [k["kod"], k["ad"], _bilinen(k["sektor"]), _bilinen(k["sehir"]), *(_ozel_hucre(t, k["_ozel"]) for t in ozel)]
            for k in d.kurumlar
        ],
    )


# Liste -> (dosya adı, denetim cümlesindeki ad, dosyayı üreten işlev).
LISTELER = {
    "aday": ("adaylar.csv", "aday", _adaylar),
    "firsat": ("firsatlar.csv", "fırsat", _firsatlar),
    "kisi": ("kisiler.csv", "kişi", _kisiler),
    "kurum": ("kurumlar.csv", "kurum", _kurumlar),
}


def disa_aktar(b: Baglam, tur: str | None) -> tuple[str, str]:
    """Dosyanın adını ve içeriğini döner."""
    if tur not in LISTELER:
        raise ApiHatasi(400, "liste-gecersiz", "Dışa aktarılacak listeyi seçin.")
    dosya, ad, uret = LISTELER[tur]
    denetim_yaz(b, "disa-aktarma", f"{ad} listesini dışa aktardı.")
    return dosya, uret(Depo(b))


# --- İçe aktarma -----------------------------------------------------------------


def csv_oku(metin: str, ayirici: str) -> list[list[str]]:
    """CSV metnini satırlara ve hücrelere böler. Tırnaklı hücreyi ve çift tırnağı tanır."""
    satirlar: list[list[str]] = []
    satir: list[str] = []
    hucre_metni = ""
    tirnakta = False
    i = 0
    while i < len(metin):
        harf = metin[i]
        sonraki = metin[i + 1] if i + 1 < len(metin) else ""
        if tirnakta:
            if harf == '"' and sonraki == '"':
                hucre_metni += '"'
                i += 1
            elif harf == '"':
                tirnakta = False
            else:
                hucre_metni += harf
        elif harf == '"':
            tirnakta = True
        elif harf == ayirici:
            satir.append(hucre_metni)
            hucre_metni = ""
        elif harf in "\n\r":
            if harf == "\r" and sonraki == "\n":
                i += 1
            satir.append(hucre_metni)
            satirlar.append(satir)
            satir = []
            hucre_metni = ""
        else:
            hucre_metni += harf
        i += 1
    if hucre_metni != "" or satir:
        satir.append(hucre_metni)
        satirlar.append(satir)
    return [s for s in satirlar if any(h.strip() for h in s)]


def dosya_hatasi(mesaj: str) -> ApiHatasi:
    return ApiHatasi(400, "dosya-gecersiz", mesaj)


def sade_ad(metin) -> str:
    """Karşılaştırma için sadeleştirir: Türkçe küçük harf, baştaki ve sondaki boşluk yok, tek boşluk."""
    return " ".join(kucuk(metin or "").split())


def tabloyu_oku(govde: dict) -> list[list[str]]:
    """İstekteki dosyayı tabloya çevirir. Bütünüyle boş satır atılır.

    Excel dosyası satır listesi olarak (`satirlar`), CSV dosyası metin olarak (`csv`) gelir.
    İkisi de gelirse satır listesi kullanılır. Sütun ve hücre sınırı iki yolda da uygulanır.
    """
    if govde.get("satirlar") is not None:
        gelen = govde["satirlar"]
        if not isinstance(gelen, list) or not all(isinstance(satir, list) for satir in gelen):
            raise dosya_hatasi("Dosyanın her hücresi metin olmalı.")
        if not all(isinstance(h, str) for satir in gelen for h in satir):
            raise dosya_hatasi("Dosyanın her hücresi metin olmalı.")
        tablo = gelen
    elif isinstance(govde.get("csv"), str):
        ham = govde["csv"].removeprefix("\ufeff")
        ilk_satir = re.split(r"\r?\n", ham)[0]
        tablo = csv_oku(ham, ";" if ";" in ilk_satir else ",")
    else:
        raise dosya_hatasi("Dosyanın satırlarını gönderin.")
    if any(len(satir) > EN_COK_SUTUN for satir in tablo):
        raise dosya_hatasi(f"Dosya en çok {EN_COK_SUTUN} sütun olabilir.")
    if any(len(h) > HUCRE_EN_UZUN for satir in tablo for h in satir):
        raise dosya_hatasi(f"Bir hücre en çok {HUCRE_EN_UZUN} harf olabilir.")
    return [satir for satir in tablo if any(h.strip() for h in satir)]


# --- Liste kuralları: aday, kişi ve kurum ---------------------------------------------
# Her kural satırı denetler ve üç değer döner: `(durum, iz, sonuc)`.
# `durum` "hatali", "mukerrer" ya da "yeni" olur. `iz` aynı kaydı dosyada ikinci kez yakalar.
# `sonuc` hatalı satırda hata cümlesi, yeni satırda eklenecek alanlardır.


def _aday_denetle(d: Depo, ham: dict, baglam: dict) -> tuple[str, list[str], object]:
    alanlar, mesaj = aday_alanlarini_dogrula(
        d, {**ham, "kaynak": baglam["kaynak"], **({"sahip_kodu": baglam["temsilci"]} if baglam["temsilci"] else {})}
    )
    if mesaj:
        return "hatali", [], mesaj
    # Dosya içi tekrar e-postaya, e-posta yoksa ad ve kuruma bakar.
    iz = [eposta_anahtari(ham["eposta"]) if ham.get("eposta") else sade_ad(f"{ham.get('ad', '')}|{ham.get('kurum_adi', '')}")]
    return ("mukerrer" if benzer_kayitlar(d, alanlar) else "yeni"), iz, alanlar


def _aday_ekle(d: Depo, alanlar: dict, baglam: dict) -> bool:
    aday_olustur(d, alanlar)
    return True


def _kurum_adlari(d: Depo, ad, baglam: dict) -> set[str]:
    """Dosyadaki kurum adının kayıtta alabileceği iki hâl: yalın ad ve sorumlu kodu eklenmiş ad.

    Frappe CRM'de kurum adı tekildir. Ad başka sorumluda varsa kurum, sorumlunun kodu eklenmiş adla açılır.
    """
    return {sade_ad(ad), sade_ad(sorumlu_ekli_ad(ad or "", d.kisi_rehberi.kod(baglam["sahip"])))}


def _kisi_denetle(d: Depo, ham: dict, baglam: dict) -> tuple[str, list[str], object]:
    kurum_adi = ham.get("kurum_adi", "")
    alanlar, mesaj = kayit_alanlarini_dogrula(d, "kisi-duzenle", {a: v for a, v in ham.items() if a != "kurum_adi"})
    if mesaj:
        return "hatali", [], mesaj
    # Kurum, kişinin satış temsilcisinin kurumlarında adıyla aranır.
    adlar = _kurum_adlari(d, kurum_adi, baglam)
    kurum = next((k for k in d.kurumlar if k["_sahip"] == baglam["sahip"] and sade_ad(k["ad"]) in adlar), None)
    if kurum_adi and not kurum:
        return "hatali", [], f"“{kurum_adi}” adlı kurum kayıtlı değil. Önce kurumu ekleyin."
    # E-posta adresi Türkçe kurala göre küçültülmez. Türkçe kural "I" harfini "ı" yapar ve adres eşleşmez.
    eposta = eposta_anahtari(ham.get("eposta"))
    ad_ve_kurum = f"{sade_ad(ham.get('ad'))}|{kurum['kod'] if kurum else ''}"
    benzer = any(
        (eposta and eposta_anahtari(k["eposta"]) == eposta) or f"{sade_ad(k['ad'])}|{k['kurum_kodu'] or ''}" == ad_ve_kurum
        for k in d.kisiler
    )
    iz = [*([f"e:{eposta}"] if eposta else []), f"a:{ad_ve_kurum}"]
    return ("mukerrer" if benzer else "yeni"), iz, {**alanlar, "_kurum": kurum["_ad"] if kurum else None}


def _kisi_ekle(d: Depo, alanlar: dict, baglam: dict) -> bool:
    ilk_ad, soyad = ad_bol(alanlar["ad"])
    belge = frappe.get_doc(
        {
            "doctype": "Contact",
            "first_name": ilk_ad,
            "last_name": soyad,
            "designation": alanlar.get("unvan"),
            "company_name": alanlar["_kurum"],
            "email_ids": [{"email_id": alanlar["eposta"], "is_primary": 1}] if alanlar.get("eposta") else [],
            "phone_nos": [{"phone": alanlar["telefon"], "is_primary_mobile_no": 1}] if alanlar.get("telefon") else [],
            "sp_sahip": baglam["sahip"],
            "sp_ozel": ozel_alan.degerleri_sec(d.ozel_gruplari["kisi"], alanlar),
        }
    )
    belge.insert()
    hareket_yaz(d, "kisi", {"_ad": belge.name}, {"tur": "kayit"})
    return True


def _kurum_denetle(d: Depo, ham: dict, baglam: dict) -> tuple[str, list[str], object]:
    alanlar, mesaj = kayit_alanlarini_dogrula(d, "kurum-duzenle", ham)
    if mesaj:
        return "hatali", [], mesaj
    ad = sade_ad(ham.get("ad"))
    adlar = _kurum_adlari(d, ham.get("ad"), baglam)
    benzer = any(sade_ad(k["ad"]) in adlar for k in d.kurumlar)
    return ("mukerrer" if benzer else "yeni"), [ad], alanlar


def _kurum_ekle(d: Depo, alanlar: dict, baglam: dict) -> bool:
    """Yeni kurumu açar. Var olan kurumu hiçbir zaman değiştirmez. Kurum açıldıysa `True` döner."""
    # Frappe CRM'de kurum adı tekildir. Ad başka sorumlunun kurumunda varsa ada sorumlunun kodu eklenir.
    ad = alanlar["ad"]
    if frappe.db.exists("CRM Organization", ad):
        ad = sorumlu_ekli_ad(ad, d.kisi_rehberi.kod(baglam["sahip"]))
    if frappe.db.exists("CRM Organization", ad):
        # Veritabanı adı büyük harf ve aksan ayırmadan karşılaştırır. Bu ad sorumlunun kendi kurumundadır.
        return False
    if not frappe.db.exists("CRM Industry", alanlar["sektor"]):
        # Sistem işi: kullanıcının sektör tablosunda ekleme izni olmayabilir. Ad şemadan geçti.
        frappe.get_doc({"doctype": "CRM Industry", "industry": alanlar["sektor"]}).insert(ignore_permissions=True)
    belge = frappe.get_doc(
        {
            "doctype": "CRM Organization",
            "organization_name": ad,
            "industry": alanlar["sektor"],
            "sp_sehir": alanlar["sehir"],
            "sp_sahip": baglam["sahip"],
            "sp_ozel": ozel_alan.degerleri_sec(d.ozel_gruplari["kurum"], alanlar),
        }
    )
    belge.insert()
    hareket_yaz(d, "kurum", {"_ad": belge.name}, {"tur": "kayit"})
    return True


KISI_BASLIKLARI = {
    "ad": "ad",
    "ad ve soyad": "ad",
    "kurum": "kurum_adi",
    "telefon": "telefon",
    "e-posta": "eposta",
    "eposta": "eposta",
}
# Liste -> kural. `ad` kayıt türünün yalın, `adi` belirtme hâlidir. `ozet` satırın kime ait olduğunu söyleyen alanlardır.
LISTE_KURALLARI = {
    "aday": {
        "ad": "aday",
        "adi": "adayı",
        "basliklar": KISI_BASLIKLARI,
        "zorunlu": ("ad", "kurum_adi"),
        "baslik_cumlesi": 'Dosyanın ilk satırında "Ad" ve "Kurum" başlıkları olmalı.',
        "ozet": ("ad", "kurum_adi"),
        "denetle": _aday_denetle,
        "ekle": _aday_ekle,
    },
    "kisi": {
        "ad": "kişi",
        "adi": "kişiyi",
        "basliklar": {**KISI_BASLIKLARI, "unvan": "unvan", "görevi": "unvan", "görev": "unvan"},
        "zorunlu": ("ad",),
        "baslik_cumlesi": 'Dosyanın ilk satırında "Ad" başlığı olmalı.',
        "ozet": ("ad", "kurum_adi"),
        "denetle": _kisi_denetle,
        "ekle": _kisi_ekle,
    },
    "kurum": {
        "ad": "kurum",
        "adi": "kurumu",
        "basliklar": {
            "ad": "ad",
            "kurum": "ad",
            "kurum adı": "ad",
            "sektör": "sektor",
            "sektor": "sektor",
            "şehir": "sehir",
            "sehir": "sehir",
        },
        "zorunlu": ("ad", "sektor", "sehir"),
        "baslik_cumlesi": 'Dosyanın ilk satırında "Ad", "Sektör" ve "Şehir" başlıkları olmalı.',
        "ozet": ("ad", "sektor", "sehir"),
        "denetle": _kurum_denetle,
        "ekle": _kurum_ekle,
    },
}


def dosyayi_denetle(d: Depo, govde, onizleme: bool = False) -> tuple[str, dict, list[dict]]:
    """Dosyayı okur ve her satırın sonucunu belirler. Önizleme ve içe aktarma aynı sonucu kullanır.

    `(liste, istek bağlamı, satırlar)` döner. Satırın durumu `yeni`, `mukerrer` ya da `hatali` olur.
    Yalnız `yeni` satır `_alanlar` taşır. Liste verilmezse `aday` sayılır.
    """
    govde = nesne(govde)
    liste = govde.get("liste", "aday")
    kural = LISTE_KURALLARI.get(liste) if isinstance(liste, str) else None
    if not kural:
        raise ApiHatasi(400, "liste-gecersiz", "Liste aday, kisi ya da kurum olmalı.")
    kaynak = govde.get("kaynak")
    if liste == "aday" and (not isinstance(kaynak, str) or kaynak not in KAYNAK_ADLARI):
        raise dosya_hatasi("Adayların nereden geldiğini seçin.")
    # Yönetim ekibi kayıtları başkası adına ekler. Bu yüzden üç listede de satış temsilcisini seçer.
    # Önizlemede seçim henüz yoktur. Satırlar ilk temsilciyle denetlenir, kayıt yazılmaz.
    temsilci = None
    if d.b.personel:
        # Liste yalnız kullanıcının projesindeki temsilcileri taşır. Başka projenin temsilcisi seçilemez.
        kodlar = [t["kod"] for t in temsilciler(d)]
        secilen = govde.get("sahip_kodu")
        if isinstance(secilen, str) and secilen in kodlar:
            temsilci = secilen
        elif onizleme and kodlar:
            temsilci = kodlar[0]
        if not temsilci:
            raise dosya_hatasi("Satış temsilcisini seçin.")
    tablo = tabloyu_oku(govde)
    basliklar = [kural["basliklar"].get(kucuk(h.strip())) for h in (tablo[0] if tablo else [])]
    if any(alan not in basliklar for alan in kural["zorunlu"]):
        raise dosya_hatasi(kural["baslik_cumlesi"])
    veri = tablo[1:]
    if not veri:
        raise dosya_hatasi(f"Dosyada {kural['ad']} satırı yok.")
    if len(veri) > EN_COK_SATIR:
        raise dosya_hatasi(f"Dosya en çok {EN_COK_SATIR} satır olabilir.")
    baglam = {
        "kaynak": kaynak if isinstance(kaynak, str) else None,
        "temsilci": temsilci,
        # Kayıtların sahibi: ortağın kendisi ya da seçilen temsilci.
        "sahip": d.kisi_rehberi.kullanici(temsilci) if temsilci else d.b.kullanici,
    }
    gorulen: set[str] = set()
    satirlar = []
    for sira, hucreler in enumerate(veri):
        ham = {}
        for i, alan in enumerate(basliklar):
            if alan:
                ham[alan] = (hucreler[i] if i < len(hucreler) else "").strip()
        satir = {
            "sira": sira + 1,
            "ozet": ", ".join(ham[alan] for alan in kural["ozet"] if ham.get(alan)),
            "ad": ham.get("ad", ""),
            "kurum_adi": ham.get("kurum_adi", ""),
            "eposta": ham.get("eposta") or None,
            "telefon": ham.get("telefon") or None,
            "_alanlar": None,
        }
        durum, iz, sonuc = kural["denetle"](d, ham, baglam)
        if durum == "hatali":
            satir.update(durum="hatali", cumle=sonuc)
        elif any(x in gorulen for x in iz):
            # Önce dosyanın kendi içindeki tekrar aranır, sonra kayıtlı benzer kayıt.
            satir.update(durum="mukerrer", cumle="Bu satır dosyada iki kez var.")
        else:
            gorulen.update(iz)
            if durum == "mukerrer":
                satir.update(durum="mukerrer", cumle="Benzer bir kayıt zaten var.")
            else:
                satir.update(durum="yeni", cumle=f"Bu {kural['ad']} eklenecek.", _alanlar=sonuc)
        satirlar.append(satir)
    return liste, baglam, satirlar


def ice_aktarma_onizle(b: Baglam, govde) -> dict:
    """Dosyayı denetler. Kayıt eklemez."""
    liste, _, satirlar = dosyayi_denetle(Depo(b), govde, onizleme=True)

    def say(durum: str) -> int:
        return len([s for s in satirlar if s["durum"] == durum])

    yeni = say("yeni")
    return {
        "satirlar": [{ad: deger for ad, deger in s.items() if not ad.startswith("_")} for s in satirlar],
        "yeni_sayisi": yeni,
        "mukerrer_sayisi": say("mukerrer"),
        "hatali_sayisi": say("hatali"),
        "cumle": f"{yeni} {LISTE_KURALLARI[liste]['ad']} eklenecek. {len(satirlar) - yeni} satır eklenmeyecek.",
    }


def ice_aktar(b: Baglam, govde) -> dict:
    """Yalnız yeni satırları ekler. Ortağın eklediği kaydın sorumlusu kendisidir.

    Yönetim ekibi satış temsilcisini seçer. Eklenen kayıtların sorumlusu o kişidir.

    BORC(scale): Kayıtlar istek içinde tek tek eklenir. 500 satır isteği uzatabilir.
    Etkisi: büyük dosyada kullanıcı bekler. Sorumlu: proje sahibi.
    Kapanma koşulu: içe aktarma arka plan işine taşınır ve sözleşmeye iş kimliği eklenir.
    """
    yazma_izni(b, "ice-aktar")
    d = Depo(b)
    liste, baglam, satirlar = dosyayi_denetle(d, govde)
    kural = LISTE_KURALLARI[liste]
    eklenen = 0
    for satir in satirlar:
        if satir["_alanlar"] and kural["ekle"](d, satir["_alanlar"], baglam):
            eklenen += 1
    atlanan = len(satirlar) - eklenen
    denetim_yaz(b, "ice-aktarma", f"dosyadan {eklenen} {kural['ad']} ekledi.")
    return {
        "eklenen_sayisi": eklenen,
        "atlanan_sayisi": atlanan,
        "cumle": f"{eklenen} {kural['adi']} eklediniz. {atlanan} satır eklenmedi.",
    }
