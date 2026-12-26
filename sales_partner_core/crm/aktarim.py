"""CRM dışa ve içe aktarma uçları.

Dışa aktarma kullanıcının görebildiği kayıtları CSV ya da Excel dosyası olarak verir.
İki dosya aynı tablodan üretilir: aynı başlıklar, aynı satırlar, aynı sıra.
İçe aktarma aday, kişi ve kurum ekler. Dosya CSV metni ya da Excel'den çevrilmiş satır listesidir.
Başlığı şirketin açık bir özel alanının adı olan sütun o alana okunur. Değeri form doğrular.
İçe aktarma, dışa aktarmanın koyduğu kesme işaretini geri alır. Böylece dışa aktarılan dosya geri içe aktarılır.
Her kayıt türünün kendi başlık kuralı ve kendi benzer kayıt denetimi vardır: `LISTE_KURALLARI`.
Kural ön yüzün örnek API'sindeki kuraldır. Kaynak: `crmAktarim.ts`.

CSV dosyası noktalı virgülle ayrılır ve UTF-8 işaretiyle başlar. Böylece Excel Türkçe harfleri doğru açar.
Excel dosyası tek sayfalı bir `.xlsx` dosyasıdır. Dosyayı `openpyxl` yazar. Bu kütüphane Frappe ile gelir.
CSV dosyasında düz sayı yazan değer Excel dosyasında sayı hücresidir. Öteki bütün değerler metin hücresidir.
Tarih de metin hücresidir. Böylece Excel tarihi kendi biçimine çevirmez ve dosya yeniden içe aktarılabilir.
Formül gibi başlayan hücrenin başına iki dosyada da kesme işareti konur. Böylece Excel hücreyi çalıştırmaz.
"""

import io
import re

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.bicim import kucuk
from sales_partner_core.crm import durum_gruplari, ozel_alan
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
from sales_partner_core.crm.sabitler import ASAMA_ADLARI, KAYNAK_ADLARI
from sales_partner_core.crm.yetki import yazma_izni

# Dosyanın sınırları. Sınırlar CSV metninde de Excel'den gelen satır listesinde de aynıdır.
EN_COK_SATIR = 500
EN_COK_SUTUN = 50
HUCRE_EN_UZUN = 500

FORMUL = re.compile(r"^[=+\-@\t\r]")
TIRNAK_GEREKEN = re.compile(r'[";\r\n]')


XLSX_TURU = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
CSV_TURU = "text/csv; charset=utf-8"
BICIMLER = ("csv", "xlsx")


def _sayi_mi(deger) -> bool:
    return isinstance(deger, int | float) and not isinstance(deger, bool)


def _duz_sayi(deger):
    """Tam sayı olan tutar ondalıksız yazılır: 96000.0 değil 96000."""
    return int(deger) if float(deger).is_integer() else deger


def guvenli_metin(deger) -> str:
    """Değerin dosyaya yazılan metni. Formül gibi başlayan metnin başına kesme işareti konur."""
    deger = str(deger)
    return f"'{deger}" if FORMUL.match(deger) else deger


def hucre(deger) -> str:
    if deger is None:
        return ""
    if _sayi_mi(deger):
        return str(_duz_sayi(deger))
    guvenli = guvenli_metin(deger)
    if TIRNAK_GEREKEN.search(guvenli) or guvenli != str(deger):
        return '"' + guvenli.replace('"', '""') + '"'
    return guvenli


def csv(basliklar: list[str], satirlar: list[list]) -> str:
    govde = "\r\n".join(";".join(hucre(h) for h in satir) for satir in [basliklar, *satirlar])
    return f"\ufeff{govde}\r\n"


def excel_hucresi(deger):
    """Değerin Excel hücresindeki karşılığı: sayı, metin ya da boş.

    CSV dosyasında düz sayı yazan değer sayıdır. Öteki bütün değerler CSV hücresindeki metnin aynısıdır.
    """
    if deger is None or deger == "":
        return None
    return _duz_sayi(deger) if _sayi_mi(deger) else guvenli_metin(deger)


def xlsx(sayfa_adi: str, basliklar: list[str], satirlar: list[list]) -> bytes:
    """Tabloyu tek sayfalı bir Excel dosyasına yazar. Dosyanın baytlarını döner.

    Metin hücresi açıkça metin olarak yazılır. `openpyxl` eşittir işaretiyle başlayan metni kendiliğinden
    formül hücresi yapar. Açık tür bunu önler. Dosyada hiç formül hücresi olmaz.
    """
    from openpyxl import Workbook

    kitap = Workbook()
    sayfa = kitap.active
    sayfa.title = sayfa_adi
    for satir_no, satir in enumerate([basliklar, *satirlar], start=1):
        for sutun_no, deger in enumerate(satir, start=1):
            yazilan = excel_hucresi(deger)
            if yazilan is None:
                continue
            h = sayfa.cell(row=satir_no, column=sutun_no, value=yazilan)
            if isinstance(yazilan, str):
                # Tür değerden sonra yazılır. Değer atanırken `openpyxl` türü kendisi tahmin eder.
                h.data_type = "s"
    cikti = io.BytesIO()
    kitap.save(cikti)
    return cikti.getvalue()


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


def _adaylar(d: Depo) -> tuple[list[str], list[list]]:
    # Şirketin açık özel alanları da sütun olur.
    ozel = d.ozel_alanlar
    return (
        ["Kod", "Ad", "Kurum", "Telefon", "E-posta", "Durum", "Sorumlu", "Kayıt günü", *(t["etiket"] for t in ozel)],
        [
            [
                a["kod"],
                a["ad"],
                a["kurum_adi"],
                a["telefon"],
                a["eposta"],
                durum_gruplari.etiket(a),
                d.kisi_rehberi.ad(a["_sahip"]),
                a["kayit_tarihi"],
                *(_ozel_hucre(t, a["ozel"]) for t in ozel),
            ]
            for a in d.adaylar
        ],
    )


def _firsatlar(d: Depo) -> tuple[list[str], list[list]]:
    # Kayıt türünün açık özel alanları son sütunlar olur. Başlık alanın adıdır.
    ozel = d.ozel_gruplari["firsat"]
    return (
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


def _kisiler(d: Depo) -> tuple[list[str], list[list]]:
    ozel = d.ozel_gruplari["kisi"]
    return (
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


def _kurumlar(d: Depo) -> tuple[list[str], list[list]]:
    ozel = d.ozel_gruplari["kurum"]
    return (
        ["Kod", "Ad", "Sektör", "Şehir", *(t["etiket"] for t in ozel)],
        [
            [k["kod"], k["ad"], _bilinen(k["sektor"]), _bilinen(k["sehir"]), *(_ozel_hucre(t, k["_ozel"]) for t in ozel)]
            for k in d.kurumlar
        ],
    )


# Liste -> (dosya adı, Excel sayfasının adı, denetim cümlesindeki ad, tabloyu üreten işlev).
LISTELER = {
    "aday": ("adaylar", "Adaylar", "aday", _adaylar),
    "firsat": ("firsatlar", "Fırsatlar", "fırsat", _firsatlar),
    "kisi": ("kisiler", "Kişiler", "kişi", _kisiler),
    "kurum": ("kurumlar", "Kurumlar", "kurum", _kurumlar),
}


def liste_kodlari(b: Baglam, tur: str, durum, ara, kosul, sirala, adim=None) -> list[str] | None:
    """Ekrandaki listenin kayıt kodları, ekrandaki sırayla. Hiçbir süzgeç yoksa `None` döner."""
    from sales_partner_core.crm import liste_sayfalari as ls

    if not any((durum, ara, kosul, sirala, adim)):
        return None
    ek = {"ara": ara, "kosul": kosul, "sirala": sirala}
    if tur == "aday":
        satirlar = ls.aday_listesi(b, durum or None, adim=adim or None, **ek)["adaylar"]
    elif tur == "firsat":
        satirlar = ls.firsat_panosu(b, **ek)["firsatlar"]
    elif tur == "kisi":
        satirlar = ls.kisi_listesi(b, **ek)["kisiler"]
    else:
        satirlar = ls.kurum_listesi(b, **ek)["kurumlar"]
    return [satir["kod"] for satir in satirlar]


def disa_aktar(b: Baglam, tur: str | None, bicim: str | None = None, durum=None, ara=None, kosul=None, sirala=None, adim=None) -> tuple[str, str | bytes]:
    """Dosyanın adını ve içeriğini döner. CSV içeriği metin, Excel içeriği bayttır.

    `bicim` verilmezse dosya CSV olur. İki biçim aynı izinle, aynı kapsamla ve aynı tablodan üretilir.
    İkisi de denetim kaydına aynı cümleyi yazar.
    `durum`, `ara`, `kosul`, `sirala` ve `adim` ekrandaki listenin süzgeçleridir. Dosyaya yalnız ekrandaki kayıtlar yazılır.
    """
    if tur not in LISTELER:
        raise ApiHatasi(400, "liste-gecersiz", "Dışa aktarılacak listeyi seçin.")
    # Yalnız hiç verilmeyen biçim CSV sayılır. Boş değer de tanınmayan değerdir.
    bicim = "csv" if bicim is None else bicim
    if bicim not in BICIMLER:
        raise ApiHatasi(400, "bicim-gecersiz", "Dosya biçimini listeden seçin.")
    dosya, sayfa_adi, ad, uret = LISTELER[tur]
    basliklar, satirlar = uret(Depo(b))
    kodlar = liste_kodlari(b, tur, durum, ara, kosul, sirala, adim)
    if kodlar is not None:
        # Her satırın ilk hücresi kaydın kodudur.
        kodla = {satir[0]: satir for satir in satirlar}
        satirlar = [kodla[kod] for kod in kodlar if kod in kodla]
    denetim_yaz(b, "disa-aktarma", f"{ad} listesini dışa aktardı.")
    if bicim == "xlsx":
        return f"{dosya}.xlsx", xlsx(sayfa_adi, basliklar, satirlar)
    return f"{dosya}.csv", csv(basliklar, satirlar)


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


# Dışa aktarma formül gibi başlayan hücrenin başına kesme işareti koyar. Örnek: `'+90 555 000 01 02`.
# İçe aktarma bu işareti geri alır. Yalnız işaretten sonra formül harfi gelen hücre değişir.
KORUMA = re.compile(r"^'(?=[=+\-@\t\r])")
OZEL_SAYI = re.compile(r"^-?\d+(?:[.,]\d+)?$")
EVET_YAZIMLARI = frozenset(("evet", "true"))
HAYIR_YAZIMLARI = frozenset(("hayır", "hayir", "false"))


def hucre_oku(deger) -> str:
    """Dosyadaki hücrenin değeri: baştaki ve sondaki boşluk atılır, sonra koruma işareti atılır."""
    return KORUMA.sub("", (deger or "").strip())


def ozel_deger_oku(tanim: dict, metin: str):
    """Özel alan hücresinin metnini alanın türüne çevirir. Formun beklediği değeri üretir.

    Çevrilemeyen metin olduğu gibi döner. Formun doğrulaması o değeri kendi cümlesiyle reddeder.
    - Sayı: `12`, `12.5` ya da `12,5`. Binlik ayracı yazılmaz.
    - Seçim: seçeneğin adı ya da kodu. Adda büyük küçük harf Türkçe kurala göre yok sayılır.
    - Evet ya da hayır: `Evet`, `Hayır`, `hayir`, `true` ya da `false`.
    - Metin ve tarih: olduğu gibi. Tarih `2026-11-13` biçimindedir. Biçimi form denetler.
    """
    tur = tanim["tur"]
    if tur == "sayi":
        if not OZEL_SAYI.match(metin):
            return metin
        return float(metin.replace(",", ".")) if ("." in metin or "," in metin) else int(metin)
    if tur == "secim":
        aranan = kucuk(metin.strip())
        return next((sec["kod"] for sec in tanim["secenekler"] if kucuk(sec["ad"].strip()) == aranan), metin)
    if tur == "evet-hayir":
        aranan = kucuk(metin.strip())
        if aranan in EVET_YAZIMLARI:
            return True
        return False if aranan in HAYIR_YAZIMLARI else metin
    return metin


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
# Kural satırın temel alanlarını (`ham`) ve özel alan sütunlarından okunan değerleri (`ozel`) alır.
# Form ikisini birlikte doğrular. Böylece zorunlu özel alan ve geçersiz değer formdaki cümleyle reddedilir.
# `durum` "hatali", "mukerrer" ya da "yeni" olur. `iz` aynı kaydı dosyada ikinci kez yakalar.
# `sonuc` hatalı satırda hata cümlesi, yeni satırda eklenecek alanlardır.


def _aday_denetle(d: Depo, ham: dict, baglam: dict, ozel: dict) -> tuple[str, list[str], object]:
    temsilci = {"sahip_kodu": baglam["temsilci"]} if baglam["temsilci"] else {}
    alanlar, mesaj = aday_alanlarini_dogrula(d, {**ham, "kaynak": baglam["kaynak"], **temsilci, **ozel})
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


def _kisi_denetle(d: Depo, ham: dict, baglam: dict, ozel: dict) -> tuple[str, list[str], object]:
    kurum_adi = ham.get("kurum_adi", "")
    temel = {a: v for a, v in ham.items() if a != "kurum_adi"}
    alanlar, mesaj = kayit_alanlarini_dogrula(d, "kisi-duzenle", {**temel, **ozel})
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
    kisi_ac(d, alanlar, baglam["sahip"])
    return True


def kisi_ac(d: Depo, alanlar: dict, sahip: str):
    """Doğrulanmış alanlardan kişi kaydı açar ve geçmişe yazar. `_kurum` kurum kaydının adıdır ya da boştur."""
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
            "sp_sahip": sahip,
            "sp_ozel": ozel_alan.degerleri_sec(d.ozel_gruplari["kisi"], alanlar),
        }
    )
    belge.insert()
    hareket_yaz(d, "kisi", {"_ad": belge.name}, {"tur": "kayit"})
    return belge


def _kurum_denetle(d: Depo, ham: dict, baglam: dict, ozel: dict) -> tuple[str, list[str], object]:
    alanlar, mesaj = kayit_alanlarini_dogrula(d, "kurum-duzenle", {**ham, **ozel})
    if mesaj:
        return "hatali", [], mesaj
    ad = sade_ad(ham.get("ad"))
    adlar = _kurum_adlari(d, ham.get("ad"), baglam)
    benzer = any(sade_ad(k["ad"]) in adlar for k in d.kurumlar)
    return ("mukerrer" if benzer else "yeni"), [ad], alanlar


def _kurum_ekle(d: Depo, alanlar: dict, baglam: dict) -> bool:
    return kurum_ac(d, alanlar, baglam["sahip"]) is not None


def kurum_ac(d: Depo, alanlar: dict, sahip: str):
    """Yeni kurumu açar. Var olan kurumu hiçbir zaman değiştirmez. Ad doluysa `None` döner."""
    # Frappe CRM'de kurum adı tekildir. Ad başka sorumlunun kurumunda varsa ada sorumlunun kodu eklenir.
    ad = alanlar["ad"]
    if frappe.db.exists("CRM Organization", ad):
        ad = sorumlu_ekli_ad(ad, d.kisi_rehberi.kod(sahip))
    if frappe.db.exists("CRM Organization", ad):
        # Veritabanı adı büyük harf ve aksan ayırmadan karşılaştırır. Bu ad sorumlunun kendi kurumundadır.
        return None
    if not frappe.db.exists("CRM Industry", alanlar["sektor"]):
        # Sistem işi: kullanıcının sektör tablosunda ekleme izni olmayabilir. Ad şemadan geçti.
        frappe.get_doc({"doctype": "CRM Industry", "industry": alanlar["sektor"]}).insert(ignore_permissions=True)
    belge = frappe.get_doc(
        {
            "doctype": "CRM Organization",
            "organization_name": ad,
            "industry": alanlar["sektor"],
            "sp_sehir": alanlar["sehir"],
            "sp_sahip": sahip,
            "sp_ozel": ozel_alan.degerleri_sec(d.ozel_gruplari["kurum"], alanlar),
        }
    )
    belge.insert()
    hareket_yaz(d, "kurum", {"_ad": belge.name}, {"tur": "kayit"})
    return belge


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
    ilk_satir = tablo[0] if tablo else []
    basliklar = [kural["basliklar"].get(kucuk(h.strip())) for h in ilk_satir]
    if any(alan not in basliklar for alan in kural["zorunlu"]):
        raise dosya_hatasi(kural["baslik_cumlesi"])
    # Temel başlık değilse sütun, bu kayıt türünün açık özel alanlarında adıyla aranır.
    # Liste yalnız çağıranın projesinin açık alanlarını taşır. Kapalı alan, başka kayıt türünün alanı
    # ve başka projenin alanı burada yoktur. O sütun tanınmayan sütun gibi atlanır.
    ozel_tanimlar = d.ozel_gruplari[liste]
    ada_gore = {kucuk(t["etiket"].strip()): t for t in ozel_tanimlar}
    ozel_sutunlar = [None if basliklar[i] else ada_gore.get(kucuk(h.strip())) for i, h in enumerate(ilk_satir)]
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
                ham[alan] = hucre_oku(hucreler[i] if i < len(hucreler) else "")
        # Boş hücre değer yazmaz. Aynı alan iki sütunda varsa son sütun geçerlidir.
        ozel = {}
        for i, tanim in enumerate(ozel_sutunlar):
            if not tanim:
                continue
            metin_ = hucre_oku(hucreler[i] if i < len(hucreler) else "")
            if metin_ == "":
                ozel.pop(tanim["anahtar"], None)
            else:
                ozel[tanim["anahtar"]] = ozel_deger_oku(tanim, metin_)
        satir = {
            "sira": sira + 1,
            "ozet": ", ".join(ham[alan] for alan in kural["ozet"] if ham.get(alan)),
            "ad": ham.get("ad", ""),
            "kurum_adi": ham.get("kurum_adi", ""),
            "eposta": ham.get("eposta") or None,
            "telefon": ham.get("telefon") or None,
            # Yalnız eklenecek satırda dolar: satırdan okunan özel alan değerleri, kayıt sayfasındaki yazımla.
            "ozel_alanlar": [],
            "_alanlar": None,
        }
        durum, iz, sonuc = kural["denetle"](d, ham, baglam, ozel)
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
                okunan = ozel_alan.gorunen_degerler(ozel_tanimlar, sonuc)
                satir.update(durum="yeni", cumle=f"Bu {kural['ad']} eklenecek.", ozel_alanlar=okunan, _alanlar=sonuc)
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
