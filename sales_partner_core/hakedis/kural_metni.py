"""Kural sürümlerinin metinleri ve denetimleri. Saf Python'dur.

Bu dosya şunları yazar:
- bloğun yalın Türkçe anlatımı,
- taslağın yürürlükteki sürümden farkları,
- kota seviyelerinin tablosu ve kural matrisi,
- koşullu kural şemasının düzenleyici bilgisi,
- yayın engeli cümlesi,
- tür ve taslak isteklerinin denetimi.

Dosya depo okumaz. Gereken listeleri çağıran kod verir.

Kaynak: ön yüz deposundaki örnek API dosyaları `kurallar.ts` ve `turler.ts`.
Kullanıcının gördüğü cümleler o dosyalardan harfi harfine alındı.
"""

from __future__ import annotations

import copy
import datetime
import json
import math
import re
import unicodedata

from . import taksit
from .hata import Hata
from .sayi import kurus, kurussuz_tutar_metni, sayi_metni

KATKILAR = ("tanistir", "kapatir")
ODEME_BICIMLERI = ("nakit", "ucretsiz_kullanim", "bordro")

# ---------------------------------------------------------------------------
# Sayı ve cümle yardımcıları
# ---------------------------------------------------------------------------


def nesne_mi(x) -> bool:
    return isinstance(x, dict)


def sayi_mi(x) -> bool:
    """Sonlu sayı mı? Doğru ve yanlış değerleri sayı değildir."""
    if isinstance(x, bool):
        return False
    if isinstance(x, int):
        return True
    return isinstance(x, float) and math.isfinite(x)


def oran_mi(x) -> bool:
    return sayi_mi(x) and 0 <= x <= 1


def tam_sayi_mi(x, en_az: int = 0) -> bool:
    """`6` ve `6.0` tam sayıdır. JSON ikisini de aynı sayı sayar."""
    return sayi_mi(x) and float(x).is_integer() and x >= en_az


def oran_listesi_mi(x) -> bool:
    return isinstance(x, list) and all(oran_mi(o) for o in x)


def tam(x):
    """Tam sayıyı ondalıksız yazar: `6.0` yerine `6`."""
    return int(x)


def para(x) -> str:
    """Tam tutar kuruşsuz yazılır, örneğin `30.000 ₺`."""
    return kurussuz_tutar_metni(kurus(x))


def yuzde(oran) -> str:
    return f"%{sayi_metni(kurus(oran * 100))}"


def liste(parcalar: list) -> str:
    if len(parcalar) < 2:
        return "".join(parcalar)
    return f"{', '.join(parcalar[:-1])} ve {parcalar[-1]}"


def buyuk_harf(metin: str) -> str:
    """İlk harfi Türkçe kuralla büyütür. `i` harfi `İ` olur."""
    if not metin:
        return metin
    ilk = {"i": "İ", "ı": "I"}.get(metin[0]) or metin[0].upper()
    return ilk + metin[1:]


def kucuk_harf(metin: str) -> str:
    """İlk harfi Türkçe kuralla küçültür. `I` harfi `ı` olur."""
    if not metin:
        return metin
    ilk = {"I": "ı", "İ": "i"}.get(metin[0]) or metin[0].lower()
    return ilk + metin[1:]


def _sayilari_duzle(x):
    if isinstance(x, list):
        return [_sayilari_duzle(i) for i in x]
    if isinstance(x, dict):
        return {k: _sayilari_duzle(v) for k, v in x.items()}
    if sayi_mi(x) and float(x).is_integer():
        return int(x)
    return x


def sirali_metin(x) -> str:
    """Anahtarları sıralı JSON. `6` ile `6.0` aynı metni verir."""
    return json.dumps(_sayilari_duzle(x), sort_keys=True, ensure_ascii=False, separators=(",", ":"))


def esit(a, b) -> bool:
    """Anahtar sırasından bağımsız eşitlik."""
    return sirali_metin(a) == sirali_metin(b)


def ayar_bicimi(blok: dict):
    """Bloğun ayarları. Eski iki taksitli ödeme takvimi yeni biçimde döner. Böylece aynı anlam aynı görünür."""
    if blok["tur"] == taksit.BLOK:
        return taksit.oku(blok["ayarlar"]) or blok["ayarlar"]
    return blok["ayarlar"]


def kural_izi(kural: dict) -> str:
    """Kural taslağının izi: yürürlük tarihi ve bloklar. Blok anlatımı ize girmez.

    `sales_partner_core.taslaklar.kural_izi` ile aynı metni verir.
    """
    return sirali_metin(
        {
            "tarih": kural.get("yururluk_tarihi"),
            "bloklar": [{"tur": b["tur"], "ayarlar": ayar_bicimi(b)} for b in kural["bloklar"]],
        }
    )


# ---------------------------------------------------------------------------
# Koşullu kural şeması
# ---------------------------------------------------------------------------


def tur_adlari(turler) -> dict:
    """Tür kodundan tür adına. Eklenen türleri de kapsar."""
    return {t["kod"]: t["ad"] for t in turler}


def kosul_degiskenleri(adlar: dict) -> list:
    """Koşulda kullanılabilen değişkenler. Tür seçenekleri eklenen türleri de kapsar."""
    return [
        {"ad": "ortak_turu", "etiket": "Ortak türü", "tur": "secim", "secenekler": dict(adlar)},
        {
            "ad": "katki",
            "etiket": "Katkı",
            "tur": "secim",
            "secenekler": {"tanistir": "Tanıştırma", "kapatir": "Satışı kapatma"},
        },
        {
            "ad": "tiklamadan_satisa_gun",
            "etiket": "Bağlantıya tıklamadan satışa geçen gün",
            "tur": "sayi",
            "birim": "gün",
        },
        {"ad": "musteri_yasi_ay", "etiket": "Müşterinin yaşı", "tur": "sayi", "birim": "ay"},
        {"ad": "aylik_tahsilat", "etiket": "Ortağın aylık tahsilatı", "tur": "tutar"},
    ]


SONUC_OZELLIKLERI = {
    "tanistirma_gecerli": {"type": "boolean", "title": "Tanıştırma geçerli olsun"},
    "oran": {
        "type": "number",
        "title": "Uygulanacak oran",
        "description": "0 ile 1 arasında yazın. Örneğin 0,1 yüzde 10 demektir.",
        "minimum": 0,
        "maximum": 1,
    },
    "hakedis_dogmasin": {"type": "boolean", "title": "Hakediş doğmasın"},
}


def kosullu_semayi_zenginlestir(sema: dict, adlar: dict) -> dict:
    """Koşullu kural şemasına düzenleyici bilgisini ekler. Verilen şemayı değiştirmez."""
    yeni = copy.deepcopy(sema)
    ozellikler = yeni["properties"] if nesne_mi(yeni.get("properties")) else {}
    kosul = ozellikler["kosul"] if nesne_mi(ozellikler.get("kosul")) else {}
    sonuc = ozellikler["sonuc"] if nesne_mi(ozellikler.get("sonuc")) else {}
    ozellikler["kosul"] = {**kosul, "x-duzenleyici": "jsonlogic", "x-degiskenler": kosul_degiskenleri(adlar)}
    sonuc_geri = {k: v for k, v in sonuc.items() if k != "additionalProperties"}
    ozellikler["sonuc"] = {
        "title": "Sonuç",
        "description": "Koşul doğruysa uygulanacak değerler.",
        **sonuc_geri,
        "type": "object",
        "properties": copy.deepcopy(SONUC_OZELLIKLERI),
    }
    yeni["properties"] = ozellikler
    return yeni


def blok_semasi(katalog, tur, adlar: dict):
    """Blok türünün ayar şeması. Koşullu kural şeması güncel türlerle gelir. Tür yoksa `None` döner."""
    for tanim in katalog:
        if tanim["tur"] == tur:
            if tur != "kosullu-kural":
                return tanim["ayar_semasi"]
            return kosullu_semayi_zenginlestir(tanim["ayar_semasi"], adlar)
    return None


def blok_katalogu(katalog, adlar: dict) -> list:
    """Blok kataloğu, zenginleştirilmiş şemalarla."""
    return [{**b, "ayar_semasi": blok_semasi(katalog, b["tur"], adlar)} for b in katalog]


def blok_adlari(katalog) -> dict:
    """Blok türünden bloğun adına."""
    return {b["tur"]: b["ad"] for b in katalog}


# ---------------------------------------------------------------------------
# Blok anlatımları
# ---------------------------------------------------------------------------

KAYDEDILDI = "Bu bloğun ayarları kaydedildi."

KATKI_SIRASI = ("kapatir", "tanistir")
KATKI_OZNESI = {"kapatir": "satışı kapatan", "tanistir": "tanıştıran"}
UST_ORTAK = ("Bir üst ortak", "İki üst ortak", "Üç üst ortak", "Dört üst ortak")

PAY_BOLME_CUMLESI = {
    "tanistiran_orani_dusulur": "İki kişi varsa tanıştıranın oranı kapatanın oranından düşülür.",
    "esit_bolunur": "İki kişi varsa pay eşit bölünür.",
}
GERI_ALMA_CUMLESI = {
    "hakedis_dogmaz": "İade edilen ödemeden hakediş doğmaz.",
    "ters_kayit": "Ödenen hakediş ters kayıtla geri alınır.",
}


def katki_anahtarlari(ayarlar: dict, katkilar=None) -> list:
    """Ayarlarda bulunan katkılar. `katkilar` verilirse yalnız o katkılar döner."""
    return [k for k in KATKI_SIRASI if k in ayarlar and (katkilar is None or k in katkilar)]


def _secim_cumlesi(cumleler: dict, deger):
    return cumleler.get(deger) if isinstance(deger, str) else None


def _takip_suresi_ozeti(a, katkilar, adlar):
    if not tam_sayi_mi(a.get("gecerlilik_ay"), 1):
        return None
    return f"Tanıştırma {tam(a['gecerlilik_ay'])} ay içinde satışa dönerse geçerlidir."


def _taban_oran_ozeti(a, katkilar, adlar):
    parcalar = []
    for k in katki_anahtarlari(a, katkilar):
        if not oran_mi(a[k]):
            return None
        parcalar.append(f"{KATKI_OZNESI[k]} {yuzde(a[k])}")
    return f"{buyuk_harf(', '.join(parcalar))} ile başlar." if parcalar else None


def _kota_ozeti(a, katkilar, adlar):
    cumleler = []
    for k in katki_anahtarlari(a, katkilar):
        seviye = a[k]
        if not nesne_mi(seviye) or not isinstance(seviye.get("esikler"), list):
            return None
        if not all(sayi_mi(e) for e in seviye["esikler"]):
            return None
        esikler = [para(e) for e in seviye["esikler"]]
        # Örnek verinin metniyle aynı kalsın diye yalnız kapatanın listesi "ve" ile biter.
        if k == "kapatir":
            cumleler.append(f"Satışı kapatanın eşikleri {liste(esikler)}.")
        else:
            cumleler.append(f"Tanıştıranın eşikleri {', '.join(esikler)}.")
    return " ".join(cumleler) if cumleler else None


def _kidem_ozeti(a, katkilar, adlar):
    cumleler = []
    for k in katki_anahtarlari(a, katkilar):
        oranlar = a[k]
        if not oran_listesi_mi(oranlar):
            return None
        if oranlar:
            cumleler.append(f"{KATKI_OZNESI[k]} {liste([yuzde(o) for o in oranlar])} alır.")
    if not cumleler:
        return None
    return " ".join(f"2. yıldan sonra {c}" if i == 0 else buyuk_harf(c) for i, c in enumerate(cumleler))


def _hak_kazanma_ozeti(a, katkilar, adlar):
    sure, esik = a.get("olcum_suresi_ay"), a.get("esik")
    if not tam_sayi_mi(sure, 1) or not sayi_mi(esik) or esik < 0:
        return None
    return f"Ortak ilk {tam(sure)} ayında en az bir ay {para(esik)} tahsilat yapmazsa 2. yıldan sonra pay almaz."


def _pay_bolme_ozeti(a, katkilar, adlar):
    return _secim_cumlesi(PAY_BOLME_CUMLESI, a.get("yontem"))


def _maas_prim_ozeti(a, katkilar, adlar):
    carpan, oran = a.get("kota_carpani"), a.get("prim_orani")
    if not sayi_mi(carpan) or carpan < 0 or not oran_mi(oran):
        return None
    cumleler = []
    if sayi_mi(a.get("maas_alt")) and sayi_mi(a.get("maas_ust")):
        cumleler.append(f"Maaş {para(a['maas_alt'])} ile {para(a['maas_ust'])} arasıdır.")
    cumleler.append(f"Kota maaşın {sayi_metni(carpan)} katıdır.")
    cumleler.append(f"Kotayı aşan cironun {yuzde(oran)} kısmı prim olur.")
    return " ".join(cumleler)


def _ucretsiz_kullanim_ozeti(a, katkilar, adlar):
    gun, ay, sinir = a.get("kalma_gun"), a.get("tavsiye_eden_ay"), a.get("yillik_sinir")
    if not (tam_sayi_mi(gun) and tam_sayi_mi(ay) and tam_sayi_mi(sinir)):
        return None
    return (
        f"Yeni müşteri {tam(gun)} gün kalırsa tavsiye eden {tam(ay)} ay ücretsiz kullanır. "
        f"Yılda en çok {tam(sinir)} tavsiye ödüllenir."
    )


def _ag_payi_ozeti(a, katkilar, adlar):
    oranlar = a.get("seviye_oranlari")
    if not oran_listesi_mi(oranlar):
        return None
    if not oranlar:
        return "Üst ortaklara pay verilmez."
    return " ".join(
        f"{UST_ORTAK[i] if i < len(UST_ORTAK) else f'{i + 1}. üst ortak'} {yuzde(o)} alır." for i, o in enumerate(oranlar)
    )


def _geri_alma_ozeti(a, katkilar, adlar):
    return _secim_cumlesi(GERI_ALMA_CUMLESI, a.get("iade_edilen_odeme"))


def _odeme_takvimi_ozeti(a, katkilar, adlar):
    takvim = taksit.oku(a)
    return taksit.ozet(takvim) if takvim else None


KARSILASTIRMALAR = {
    "==": lambda e, d: f"{e} {d} ise",
    "!=": lambda e, d: f"{e} {d} değilse",
    "<": lambda e, d: f"{e} {d} değerinden azsa",
    "<=": lambda e, d: f"{e} en çok {d} ise",
    ">": lambda e, d: f"{e} {d} değerinden fazlaysa",
    ">=": lambda e, d: f"{e} en az {d} ise",
}
BAGLACLAR = (("and", " ve "), ("or", " veya "))
BILINEN_SONUCLAR = ("tanistirma_gecerli", "oran", "hakedis_dogmasin")


def _deger_metni(degisken: dict, deger):
    if degisken["tur"] == "secim":
        return degisken.get("secenekler", {}).get(deger) if isinstance(deger, str) else None
    if not sayi_mi(deger):
        return None
    if degisken["tur"] == "tutar":
        return para(deger)
    return f"{sayi_metni(deger)} {degisken['birim']}" if degisken.get("birim") else sayi_metni(deger)


def _karsilastirma_metni(ifade, degiskenler):
    if not nesne_mi(ifade) or len(ifade) != 1:
        return None
    islem, iki = next(iter(ifade.items()))
    yazici = KARSILASTIRMALAR.get(islem)
    if not yazici or not isinstance(iki, list) or len(iki) != 2:
        return None
    sol, sag = iki
    if not nesne_mi(sol) or not isinstance(sol.get("var"), str):
        return None
    degisken = next((d for d in degiskenler if d["ad"] == sol["var"]), None)
    if not degisken:
        return None
    deger = _deger_metni(degisken, sag)
    return None if deger is None else yazici(kucuk_harf(degisken["etiket"]), deger)


def kosul_metni(kosul, degiskenler):
    """Koşulu cümle parçası olarak yazar. Koşul eksikse ya da anlaşılmazsa `None` döner."""
    if nesne_mi(kosul) and len(kosul) == 1:
        for islem, bag in BAGLACLAR:
            if islem not in kosul:
                continue
            parcalar = kosul[islem]
            if not isinstance(parcalar, list) or not parcalar:
                return None
            metinler = [_karsilastirma_metni(p, degiskenler) for p in parcalar]
            if any(m is None for m in metinler):
                return None
            return bag.join(metinler)
    return _karsilastirma_metni(kosul, degiskenler)


def _sonuc_metni(sonuc):
    if not nesne_mi(sonuc) or any(k not in BILINEN_SONUCLAR for k in sonuc):
        return None
    parcalar = []
    if "tanistirma_gecerli" in sonuc:
        if not isinstance(sonuc["tanistirma_gecerli"], bool):
            return None
        parcalar.append("tanıştırma geçerli olsun" if sonuc["tanistirma_gecerli"] else "tanıştırma geçersiz olsun")
    if "oran" in sonuc:
        if not oran_mi(sonuc["oran"]):
            return None
        parcalar.append(f"oran {yuzde(sonuc['oran'])} olsun")
    if "hakedis_dogmasin" in sonuc:
        if not isinstance(sonuc["hakedis_dogmasin"], bool):
            return None
        if sonuc["hakedis_dogmasin"]:
            parcalar.append("hakediş doğmasın")
    return " ve ".join(parcalar) if parcalar else None


def _kosullu_kural_ozeti(a, katkilar, adlar):
    kosul = kosul_metni(a.get("kosul"), kosul_degiskenleri(adlar or {}))
    sonuc = _sonuc_metni(a.get("sonuc"))
    return f"Eğer {kosul} {sonuc}." if kosul and sonuc else None


YAZICILAR = {
    "takip-suresi": _takip_suresi_ozeti,
    "taban-oran": _taban_oran_ozeti,
    "kota": _kota_ozeti,
    "kidem": _kidem_ozeti,
    "hak-kazanma": _hak_kazanma_ozeti,
    "pay-bolme": _pay_bolme_ozeti,
    "maas-prim": _maas_prim_ozeti,
    "ucretsiz-kullanim": _ucretsiz_kullanim_ozeti,
    "ag-payi": _ag_payi_ozeti,
    "geri-alma": _geri_alma_ozeti,
    "odeme-takvimi": _odeme_takvimi_ozeti,
    "kosullu-kural": _kosullu_kural_ozeti,
}


def blok_ozeti_yaz(tur, ayarlar, katkilar=None, adlar=None) -> str:
    """Bloğun bu sürümdeki işini yalın Türkçe yazar.

    `katkilar` türün katkılarıdır. Anlatım yalnız bu katkıları söyler. Verilmezse ikisi de söylenir.
    `adlar` tür kodundan tür adına sözlüktür. Koşullu kural tür adını buradan okur.
    Ayarlar anlaşılmazsa "Bu bloğun ayarları kaydedildi." döner.
    """
    yazici = YAZICILAR.get(tur) if isinstance(tur, str) else None
    if not yazici or not nesne_mi(ayarlar):
        return KAYDEDILDI
    return yazici(ayarlar, katkilar, adlar) or KAYDEDILDI


# ---------------------------------------------------------------------------
# Değişiklik cümleleri
# ---------------------------------------------------------------------------


def anahtarli(bloklar) -> dict:
    """Her bloğa `tur#sıra` anahtarı verir. Aynı türden ikinci blok `tur#2` olur."""
    sayac: dict = {}
    sonuc = {}
    for b in bloklar:
        n = sayac.get(b["tur"], 0) + 1
        sayac[b["tur"]] = n
        sonuc[f"{b['tur']}#{n}"] = b
    return sonuc


def degisiklikleri_yaz(onceki, yeni, adlar: dict) -> list:
    """Taslağı yürürlükteki sürümle karşılaştırır. Yürürlükte sürüm yoksa ilk sürümdür.

    `adlar` blok türünden bloğun adına sözlüktür.
    """
    if onceki is None:
        return ["İlk sürüm."]
    eski = anahtarli(onceki)
    simdi = anahtarli(yeni)

    def ad(blok):
        return adlar.get(blok["tur"], blok["tur"])

    cumleler = [f"{ad(b)} bloğu eklendi." for k, b in simdi.items() if k not in eski]
    cumleler += [f"{ad(b)} bloğu çıkarıldı." for k, b in eski.items() if k not in simdi]
    for k, b in simdi.items():
        if k in eski and not esit(ayar_bicimi(eski[k]), ayar_bicimi(b)):
            cumleler.append(f"{ad(b)} bloğunun ayarları değişti.")
    if [k for k in eski if k in simdi] != [k for k in simdi if k in eski]:
        cumleler.append("Blokların sırası değişti.")
    return cumleler or ["Önceki sürümle aynı."]


# ---------------------------------------------------------------------------
# Kural sürümleri
# ---------------------------------------------------------------------------


def kural_bul(kural_setleri, tur, surum):
    for k in kural_setleri:
        if k["tur"] == tur and k["surum"] == surum:
            return k
    return None


def turun_kurallari(kural_setleri, tur) -> list:
    """Türün kural sürümleri, özet alanlarıyla. Yeni sürüm öncedir."""
    secilen = sorted((k for k in kural_setleri if k["tur"] == tur), key=lambda k: -k["surum"])
    return [{a: k.get(a) for a in ("tur", "surum", "durum", "yururluk_tarihi", "aciklama")} for k in secilen]


def yururlukteki_kural(kural_setleri, tur):
    for k in kural_setleri:
        if k["tur"] == tur and k["durum"] == "yururlukte":
            return k
    return None


def gecerli_kural(kural_setleri, tur):
    """Türün geçerli kuralı: yürürlükteki sürüm, yoksa en yeni sürüm."""
    secilen = sorted((k for k in kural_setleri if k["tur"] == tur), key=lambda k: -k["surum"])
    for k in secilen:
        if k["durum"] == "yururlukte":
            return k
    return secilen[0] if secilen else None


def yayin_engeli(kural: dict, rol: str, bugun: str, senaryolar):
    """Sürüm yayınlanamıyorsa ilk nedeni tek cümleyle söyler. Yayınlanabiliyorsa `None` döner."""
    if rol != "sahip":
        return "Yalnız işletme sahibi yayınlayabilir."
    if kural["durum"] != "taslak":
        return "Bu sürüm zaten yayınlandı."
    if not kural["bloklar"]:
        return "Taslağa en az bir blok ekleyin."
    for b in kural["bloklar"]:
        if b["tur"] == taksit.BLOK and taksit.oku(b["ayarlar"]) is None:
            return "Ödeme takviminin ayarları eksik ya da yanlış. Takvimi düzeltip kaydedin."
    if kural["yururluk_tarihi"] is None:
        return "Önce yürürlük tarihini seçin."
    if kural["yururluk_tarihi"] <= bugun:
        return "Yürürlük tarihi bugünden sonra olmalı."
    if kural.get("son_senaryo_no") is None:
        return "Yayından önce senaryoyu çalıştırın."
    # Senaryo arka planda çalışabilir. Senaryo bitmeden yayın yapılmaz.
    for s in senaryolar:
        if s["no"] == kural["son_senaryo_no"]:
            if s["durum"] != "tamamlandi":
                return "Senaryo henüz bitmedi. Sonucu bekleyin."
            break
    return None


# ---------------------------------------------------------------------------
# Kota seviyeleri ve blok tablosu
# ---------------------------------------------------------------------------

KADEME_BASLIGI = {"kapatir": "Satışı kapatanın seviyeleri", "tanistir": "Tanıştıranın seviyeleri"}
UYGULAMA_CUMLESI = {
    "tum_ciroya": "Ulaşılan oran ayın bütün cirosuna uygulanır.",
    "dilim_bazinda": "Her seviyenin oranı yalnız kendi dilimine uygulanır.",
}


def kademe_tablolari(bloklar, katkilar=None) -> list:
    """Kota bloğunun ayarlarından seviye tablolarını yazar.

    İlk oran eşik altındaki orandır. Bu yüzden ilk seviyenin eşiği sıfırdır.
    Ayarlar şemaya uymuyorsa o katkının tablosu yazılmaz.
    """
    kota = next((b for b in bloklar if b["tur"] == "kota"), None)
    if not kota or not nesne_mi(kota.get("ayarlar")):
        return []
    a = kota["ayarlar"]
    aciklama = _secim_cumlesi(UYGULAMA_CUMLESI, a.get("uygulama")) or UYGULAMA_CUMLESI["tum_ciroya"]
    tablolar = []
    for k in katki_anahtarlari(a, katkilar):
        seviye = a[k]
        if not nesne_mi(seviye):
            continue
        esikler, oranlar = seviye.get("esikler"), seviye.get("oranlar")
        if not isinstance(esikler, list) or not all(sayi_mi(e) for e in esikler) or not oran_listesi_mi(oranlar):
            continue
        if len(oranlar) != len(esikler) + 1:
            continue
        sinirlar = [0, *esikler]
        tablolar.append(
            {
                "katki": k,
                "baslik": KADEME_BASLIGI[k],
                "aciklama": aciklama,
                "satirlar": [{"seviye": i + 1, "esik": sinirlar[i], "oran": oran} for i, oran in enumerate(oranlar)],
            }
        )
    return tablolar


def kural_matrisi(katalog, turler, kural_setleri) -> dict:
    """Bütün türlerin geçerli kurallarında hangi blokların olduğunu yazar.

    `katalog` blok kataloğudur. `kural_setleri` tek projenin kural setleridir.
    """
    satirlar = []
    for tur in turler:
        kural = gecerli_kural(kural_setleri, tur["kod"])
        bloklar = kural["bloklar"] if kural else []
        hucreler = []
        for b in katalog:
            blok = next((x for x in bloklar if x["tur"] == b["tur"]), None)
            hucreler.append(
                {"tur": b["tur"], "uygulanir": blok is not None, "aciklama": blok.get("aciklama") if blok else None}
            )
        satirlar.append(
            {
                "kod": tur["kod"],
                "ad": tur["ad"],
                "surum": kural["surum"] if kural else None,
                "surum_durumu": kural["durum"] if kural else None,
                "bloklar": hucreler,
                "kademeler": kademe_tablolari(bloklar, tur.get("katkilar")),
            }
        )
    return {"bloklar": [{"tur": b["tur"], "ad": b["ad"], "gorev": b["gorev"]} for b in katalog], "turler": satirlar}


# ---------------------------------------------------------------------------
# Taslak isteğinin denetimi
# ---------------------------------------------------------------------------

TARIH_DESENI = re.compile(r"([0-9]{4})-([0-9]{2})-([0-9]{2})")


def tarih_gecerli_mi(x) -> bool:
    """Tarih boş olabilir. Doluysa `2026-11-30` biçiminde gerçek bir gün olmalıdır."""
    if x is None:
        return True
    if not isinstance(x, str):
        return False
    p = TARIH_DESENI.fullmatch(x)
    if not p:
        return False
    yil, ay, gun = (int(d) for d in p.groups())
    # Örnek API 100 yılından önceki yılı geçersiz sayar.
    if yil < 100:
        return False
    try:
        datetime.date(yil, ay, gun)
    except ValueError:
        return False
    return True


def surum_oku(deger) -> int:
    """Adresteki sürüm numarasını okur. Numara 1 ya da daha büyük bir tam sayı olmalıdır."""
    sayi = js_sayisi(deger)
    if sayi is None or not float(sayi).is_integer() or sayi < 1:
        raise Hata(400, "surum-gecersiz", "Sürüm numarası 1 ya da daha büyük bir tam sayı olmalı.")
    return int(sayi)


def js_sayisi(deger):
    """Metni sayıya çevirir. Çevrilemezse `None` döner. Boş metin sıfırdır."""
    if sayi_mi(deger):
        return deger
    if not isinstance(deger, str):
        return None
    metin = deger.strip()
    if metin == "":
        return 0
    # JavaScript `0x10`, `0o7` ve `0b11` yazımlarını da sayı sayar.
    for onek, taban, rakamlar in (
        ("0x", 16, "0-9a-f"),
        ("0o", 8, "0-7"),
        ("0b", 2, "01"),
    ):
        if metin[:2].lower() == onek:
            if not re.fullmatch(f"[{rakamlar}]+", metin[2:].lower()):
                return None
            return int(metin[2:], taban)
    if not re.fullmatch(r"[+-]?([0-9]+\.?[0-9]*|\.[0-9]+)([eE][+-]?[0-9]+)?", metin):
        return None
    sayi = float(metin)
    return sayi if math.isfinite(sayi) else None


def taslak_istegini_denetle(govde, katalog, adlar: dict) -> dict:
    """Taslak kaydetme isteğini denetler. İstek yanlışsa 400 verir.

    Dönen sözlük `yururluk_tarihi` ve `bloklar` alanlarını taşır. Her blok `tur` ve `ayarlar` taşır.
    """
    if not nesne_mi(govde) or not isinstance(govde.get("bloklar"), list):
        raise Hata(400, "govde-gecersiz", "Blokları liste olarak gönderin.")
    if "yururluk_tarihi" not in govde or not tarih_gecerli_mi(govde["yururluk_tarihi"]):
        raise Hata(400, "tarih-gecersiz", "Yürürlük tarihini 2026-11-30 biçiminde yazın.")
    bloklar = []
    for b in govde["bloklar"]:
        if not nesne_mi(b) or not isinstance(b.get("tur"), str) or not any(k["tur"] == b["tur"] for k in katalog):
            raise Hata(400, "blok-gecersiz", "Bilinmeyen bir blok türü gönderildi.")
        ayarlar = b.get("ayarlar")
        if not nesne_mi(ayarlar):
            raise Hata(400, "ayar-gecersiz", "Her bloğun ayarlarını nesne olarak gönderin.")
        if b["tur"] == "kosullu-kural":
            if kosul_metni(ayarlar.get("kosul"), kosul_degiskenleri(adlar)) is None:
                raise Hata(400, "kosul-gecersiz", "Koşullu kuralın koşulu eksik. Her koşula bir değer girin.")
            if not nesne_mi(ayarlar.get("sonuc")):
                raise Hata(400, "kosul-gecersiz", "Koşullu kuralın sonucu eksik. Koşul doğruysa ne olacağını seçin.")
        if b["tur"] == taksit.BLOK:
            if any(x["tur"] == taksit.BLOK for x in bloklar):
                raise Hata(400, "takvim-gecersiz", "Taslakta yalnız bir ödeme takvimi olabilir.")
            # Eski iki taksitli ayar yeni biçimde kaydedilir.
            ayarlar = taksit.denetle(ayarlar)
        bloklar.append({"tur": b["tur"], "ayarlar": copy.deepcopy(ayarlar)})
    return {"yururluk_tarihi": govde["yururluk_tarihi"], "bloklar": bloklar}


def bloklari_kur(bloklar, katalog, katkilar, adlar: dict) -> list:
    """İstekteki blokları kayıttaki bloklara çevirir. Sırayı, adı, anlatımı ve şemayı ekler."""
    blok_adi = blok_adlari(katalog)
    kurulan = []
    for i, b in enumerate(bloklar):
        sema = blok_semasi(katalog, b["tur"], adlar)
        kurulan.append(
            {
                "sira": i + 1,
                "tur": b["tur"],
                "ad": blok_adi.get(b["tur"], b["tur"]),
                "aciklama": blok_ozeti_yaz(b["tur"], b["ayarlar"], katkilar, adlar),
                "ayar_semasi": copy.deepcopy(sema) if sema is not None else {},
                "ayarlar": b["ayarlar"],
            }
        )
    return kurulan


# ---------------------------------------------------------------------------
# Ortak türü isteğinin denetimi
# ---------------------------------------------------------------------------

HARFLER = str.maketrans("çğıİöşüÇĞÖŞÜ", "cgiiosucgosu")
# JavaScript'in `trim` işlevinin sildiği boşluklar.
JS_BOSLUKLARI = (
    "\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006"
    "\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
)


def js_uzunlugu(metin: str) -> int:
    """Metnin JavaScript'teki uzunluğu. Ön yüz karakteri bu sayıyla sayar."""
    return len(metin.encode("utf-16-le")) // 2


def kisa_ad_uret(ad: str) -> str:
    """Türün adından ASCII kısa ad üretir, örneğin "Çözüm ortağı" için `cozum-ortagi`."""
    metin = unicodedata.normalize("NFD", ad.translate(HARFLER))
    metin = "".join(h for h in metin if not "\u0300" <= h <= "\u036f").lower()
    return re.sub(r"[^a-z0-9]+", "-", metin).strip("-")


def gorunurluk_aciklamasi(g: dict) -> str:
    """Görünürlük politikasını örnek verideki gibi anlatır."""
    if g["alt_seviye_sayisi"] == 0:
        return "Ortak yalnız kendi kayıtlarını görür."
    parcalar = (
        (g["ad_gorunur"], "adını"),
        (g["toplam_gorunur"], "toplam hakedişini"),
        (g["musteri_adi_gorunur"], "müşteri adlarını"),
    )
    acik = [metin for gorunur, metin in parcalar if gorunur]
    kapali = [metin for gorunur, metin in parcalar if not gorunur]
    kisiler = f"{g['alt_seviye_sayisi']} seviye altındaki kişilerin"
    cumleler = ["Ortak kendi bütün kayıtlarını görür."]
    if acik:
        cumleler.append(f"{kisiler} {liste(acik)} görür.")
    if kapali:
        metin = liste(kapali)
        cumleler.append(f"{buyuk_harf(metin)} görmez." if acik else f"{kisiler} {metin} görmez.")
    return " ".join(cumleler)


def _gecersiz(mesaj: str) -> Hata:
    return Hata(400, "istek-gecersiz", mesaj)


def tur_istegini_denetle(govde, vergi_profilleri) -> dict:
    """Yeni tür isteğini denetler. İstek yanlışsa 400 verir. Temizlenmiş isteği döner."""
    if not nesne_mi(govde):
        raise _gecersiz("Türün bilgilerini gönderin.")
    ad = govde["ad"].strip(JS_BOSLUKLARI) if isinstance(govde.get("ad"), str) else ""
    if not 2 <= js_uzunlugu(ad) <= 60:
        raise _gecersiz("Türün adı 2 ile 60 karakter arasında olmalı.")
    aciklama = govde.get("aciklama")
    if not isinstance(aciklama, str) or js_uzunlugu(aciklama) > 300:
        raise _gecersiz("Türün açıklaması en çok 300 karakter olmalı.")
    katkilar = govde.get("katkilar")
    if not isinstance(katkilar, list) or not katkilar:
        raise _gecersiz("En az bir katkı seçin.")
    if not all(isinstance(k, str) and k in KATKILAR for k in katkilar):
        raise _gecersiz("Katkı yalnız tanıştırma ya da satışı kapatma olabilir.")
    if len(set(katkilar)) != len(katkilar):
        raise _gecersiz("Her katkıyı bir kez seçin.")
    odeme_bicimi = govde.get("odeme_bicimi")
    if not isinstance(odeme_bicimi, str) or odeme_bicimi not in ODEME_BICIMLERI:
        raise _gecersiz("Ödeme biçimi nakit, ücretsiz kullanım ya da bordro olmalı.")
    vergi_profili = govde.get("vergi_profili")
    if not isinstance(vergi_profili, str) or not any(v["kod"] == vergi_profili for v in vergi_profilleri):
        raise _gecersiz("Seçilen vergi profili bulunamadı.")
    g = govde.get("gorunurluk")
    if not nesne_mi(g):
        raise _gecersiz("Görünürlük ayarlarını gönderin.")
    seviye = g.get("alt_seviye_sayisi")
    if not tam_sayi_mi(seviye) or seviye > 5:
        raise _gecersiz("Görünür alt seviye sayısı 0 ile 5 arasında bir tam sayı olmalı.")
    secimler = [g.get("ad_gorunur"), g.get("toplam_gorunur"), g.get("musteri_adi_gorunur")]
    if not all(isinstance(s, bool) for s in secimler):
        raise _gecersiz("Görünürlük seçimlerini evet ya da hayır olarak gönderin.")
    sema = govde.get("alan_semasi")
    if not nesne_mi(sema) or sema.get("type") != "object" or not nesne_mi(sema.get("properties")):
        raise _gecersiz("Alan şeması bir nesne şeması olmalı.")
    return {
        "ad": ad,
        "aciklama": aciklama,
        "katkilar": list(katkilar),
        "odeme_bicimi": odeme_bicimi,
        "vergi_profili": vergi_profili,
        "gorunurluk": {
            "alt_seviye_sayisi": tam(seviye),
            "ad_gorunur": secimler[0],
            "toplam_gorunur": secimler[1],
            "musteri_adi_gorunur": secimler[2],
        },
        "alan_semasi": copy.deepcopy(sema),
    }
