"""CRM dışa aktarma ucu. Kullanıcının görebildiği kayıtları CSV dosyası olarak verir.

Dosya noktalı virgülle ayrılır ve UTF-8 işaretiyle başlar. Böylece Excel Türkçe harfleri doğru açar.
Formül gibi başlayan hücrenin başına kesme işareti konur. Böylece Excel hücreyi çalıştırmaz.
"""

import re

from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.bicim import kucuk
from sales_partner_core.crm.denetim import denetim_yaz
from sales_partner_core.crm.depo import BELIRTILMEDI, Depo
from sales_partner_core.crm.kayitlar import (
    aday_alanlarini_dogrula,
    aday_olustur,
    benzer_kayitlar,
    gorunen_ad,
    nesne,
    temsilciler,
)
from sales_partner_core.crm.sabitler import ADAY_DURUM_ADLARI, ASAMA_ADLARI, KAYNAK_ADLARI
from sales_partner_core.crm.yetki import yazma_izni

EN_COK_SATIR = 500
# CSV başlığı ile aday alanı eşlemesi. Başlık Türkçe kurala göre küçük harfe çevrilip karşılaştırılır.
BASLIKLAR = {
    "ad": "ad",
    "ad ve soyad": "ad",
    "kurum": "kurum_adi",
    "telefon": "telefon",
    "e-posta": "eposta",
    "eposta": "eposta",
}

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
    return csv(
        ["Kod", "Ad", "Kurum", "Aşama", "Tutar", "Beklenen kapanış", "Sorumlu"],
        [
            [
                f["kod"],
                f["ad"],
                gorunen_ad(d, "kurum", f["kurum_kodu"]),
                ASAMA_ADLARI[f["asama"]],
                f["tutar"],
                f["beklenen_kapanis"],
                d.kisi_rehberi.ad(f["_sahip"]),
            ]
            for f in d.firsatlar
        ],
    )


def _kisiler(d: Depo) -> str:
    return csv(
        ["Kod", "Ad", "Unvan", "Kurum", "Telefon", "E-posta"],
        [
            [k["kod"], k["ad"], k["unvan"], gorunen_ad(d, "kurum", k["kurum_kodu"]), k["telefon"], k["eposta"]]
            for k in d.kisiler
        ],
    )


def _kurumlar(d: Depo) -> str:
    return csv(
        ["Kod", "Ad", "Sektör", "Şehir"],
        [[k["kod"], k["ad"], _bilinen(k["sektor"]), _bilinen(k["sehir"])] for k in d.kurumlar],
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


def dosyayi_denetle(d: Depo, govde, onizleme: bool = False) -> list[dict]:
    """Dosyayı okur ve her satırın sonucunu belirler. Önizleme ve içe aktarma aynı sonucu kullanır.

    Satırın durumu `yeni`, `mukerrer` ya da `hatali` olur. Yalnız `yeni` satır `_alanlar` taşır.
    """
    govde = nesne(govde)
    kaynak = govde.get("kaynak")
    if not isinstance(kaynak, str) or kaynak not in KAYNAK_ADLARI:
        raise dosya_hatasi("Adayların nereden geldiğini seçin.")
    # Yönetim ekibi adayları başkası adına ekler. Bu yüzden satış temsilcisini seçer.
    # Önizlemede seçim henüz yoktur. Satırlar ilk temsilciyle denetlenir, kayıt yazılmaz.
    temsilci = None
    if d.b.personel:
        kodlar = [t["kod"] for t in temsilciler(d)]
        secilen = govde.get("sahip_kodu")
        if isinstance(secilen, str) and secilen in kodlar:
            temsilci = secilen
        elif onizleme and kodlar:
            temsilci = kodlar[0]
        if not temsilci:
            raise dosya_hatasi("Satış temsilcisini seçin.")
    ham = govde["csv"].removeprefix("\ufeff") if isinstance(govde.get("csv"), str) else ""
    ilk_satir = re.split(r"\r?\n", ham)[0]
    tablo = csv_oku(ham, ";" if ";" in ilk_satir else ",")
    basliklar = [BASLIKLAR.get(kucuk(h.strip())) for h in (tablo[0] if tablo else [])]
    if "ad" not in basliklar or "kurum_adi" not in basliklar:
        raise dosya_hatasi('Dosyanın ilk satırında "Ad" ve "Kurum" başlıkları olmalı.')
    veri = tablo[1:]
    if not veri:
        raise dosya_hatasi("Dosyada aday satırı yok.")
    if len(veri) > EN_COK_SATIR:
        raise dosya_hatasi(f"Dosya en çok {EN_COK_SATIR} satır olabilir.")
    gorulen = set()
    satirlar = []
    for sira, hucreler in enumerate(veri):
        ham_satir = {
            alan: (hucreler[i] if i < len(hucreler) else "").strip() for i, alan in enumerate(basliklar) if alan
        }
        satir = {
            "sira": sira + 1,
            "ad": ham_satir.get("ad", ""),
            "kurum_adi": ham_satir.get("kurum_adi", ""),
            "eposta": ham_satir.get("eposta") or None,
            "telefon": ham_satir.get("telefon") or None,
            "_alanlar": None,
        }
        alanlar, mesaj = aday_alanlarini_dogrula(
            d, {**ham_satir, "kaynak": kaynak, **({"sahip_kodu": temsilci} if temsilci else {})}
        )
        iz = kucuk(ham_satir.get("eposta") or f"{ham_satir.get('ad', '')}|{ham_satir.get('kurum_adi', '')}")
        if mesaj:
            satir.update(durum="hatali", cumle=mesaj)
        elif iz in gorulen:
            satir.update(durum="mukerrer", cumle="Bu satır dosyada iki kez var.")
        else:
            gorulen.add(iz)
            if benzer_kayitlar(d, alanlar):
                satir.update(durum="mukerrer", cumle="Benzer bir kayıt zaten var.")
            else:
                satir.update(durum="yeni", cumle="Bu aday eklenecek.", _alanlar=alanlar)
        satirlar.append(satir)
    return satirlar


def ice_aktarma_onizle(b: Baglam, govde) -> dict:
    """Dosyayı denetler. Kayıt eklemez."""
    satirlar = dosyayi_denetle(Depo(b), govde, onizleme=True)

    def say(durum: str) -> int:
        return len([s for s in satirlar if s["durum"] == durum])

    yeni = say("yeni")
    return {
        "satirlar": [{ad: deger for ad, deger in s.items() if not ad.startswith("_")} for s in satirlar],
        "yeni_sayisi": yeni,
        "mukerrer_sayisi": say("mukerrer"),
        "hatali_sayisi": say("hatali"),
        "cumle": f"{yeni} aday eklenecek. {len(satirlar) - yeni} satır eklenmeyecek.",
    }


def ice_aktar(b: Baglam, govde) -> dict:
    """Yalnız yeni satırları ekler. Ortağın eklediği adayın sorumlusu kendisidir.

    Yönetim ekibi satış temsilcisini seçer. Eklenen adayların sorumlusu o kişidir.

    BORC(scale): Kayıtlar istek içinde tek tek eklenir. 500 satır isteği uzatabilir.
    Etkisi: büyük dosyada kullanıcı bekler. Sorumlu: proje sahibi.
    Kapanma koşulu: içe aktarma arka plan işine taşınır ve sözleşmeye iş kimliği eklenir.
    """
    yazma_izni(b, "ice-aktar")
    d = Depo(b)
    satirlar = dosyayi_denetle(d, govde)
    eklenen = 0
    for satir in satirlar:
        if satir["_alanlar"]:
            aday_olustur(d, satir["_alanlar"])
            eklenen += 1
    atlanan = len(satirlar) - eklenen
    denetim_yaz(b, "ice-aktarma", f"dosyadan {eklenen} aday ekledi.")
    return {
        "eklenen_sayisi": eklenen,
        "atlanan_sayisi": atlanan,
        "cumle": f"{eklenen} adayı eklediniz. {atlanan} satır eklenmedi.",
    }
