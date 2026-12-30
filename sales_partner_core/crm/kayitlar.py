"""Adaylar, fırsatlar, kişiler, kurumlar, görevler, notlar ve görüşmeler.

Sunucunun kuralları şunlardır:
- Ortak yalnız kendi kayıtlarını alır. Yönetim ekibi projenin bütün kayıtlarını alır.
- Görülemeyen kayıt 404 döner. Böylece kaydın varlığı sızmaz.
- Sayılar, toplamlar ve bağlı kayıt adları yalnız görülebilen kayıtlardan kurulur.
- Sıradaki işi, eksik bilgiyi, sonraki aşamayı ve "gecikti" bilgisini sunucu hesaplar.
- Gelen değerler form şemasıyla doğrulanır.
- Yazma isteği okunan sürümü geri gönderir. Sürüm kaydın `modified` değeridir. Sürüm eskiyse 409 döner.
- Her yazma işlevi önce rolün yazma iznine bakar. Kural `yetki.yazma_izni` işlevindedir.

İşlevler işlemi kesinleştirmez. İsteği Frappe kesinleştirir. Hata olursa yönlendirici geri alır.
"""

import datetime
import html
import re

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok, yetki_yok
from sales_partner_core.bicim import kurus
from sales_partner_core.crm import (
    baglanti,
    bolge,
    durum_gruplari,
    eposta_sonucu,
    gorev_islemleri,
    segment,
    segment_sutunlari,
    silme_deposu,
    teklif_karari,
)
from sales_partner_core.crm.arama_numarasi import arama_telefonu
from sales_partner_core.crm.denetim import denetim_yaz
from sales_partner_core.crm.denetim_degerleri import fark, form_farklari
from sales_partner_core.crm.depo import Depo, sade, tr_anahtar
from sales_partner_core.crm.sabitler import (
    ADAY_DURUM_ADLARI,
    GORUSME_TURLERI,
    KAYIP_NEDENI_ADLARI,
    KAYIP_NEDENLERI,
    NOT_EN_UZUN,
    SIRKET_KUTULARI,
    TABLOLAR,
)
from sales_partner_core.crm.sema import form_semasi, semayla_dogrula
from sales_partner_core.crm.telefon import numara_anahtari
from sales_partner_core.crm.yetki import izinler, satis_toplami_gorur, yazma_izni

GOREV_DURUMLARI = ("acik", "tamamlandi")
# Müşteri bu kadar ayrı gün telefonu açmazsa CRM başka bir yol önerir.
ACILMAYAN_GUN_SINIRI = 3
# Destek talebinin olayı kaydın geçmişine "destek" türüyle yazılır. Cümleyi `ek` alanı belirler.
# İlk cümle "siz" ile, ikincisi kişinin adıyla kurulur. Ek "cozuldu" değilse talep açılmıştır.
DESTEK_CUMLELERI = {
    "acildi": ("Destek talebi açtınız.", "destek talebi açtı."),
    "cozuldu": ("Destek talebini çözdünüz.", "destek talebini çözdü."),
}


def surum_eski() -> ApiHatasi:
    return ApiHatasi(409, "surum-eski", "Bu kayıt siz bakarken değişti. Yeni hâline bakın ve yeniden deneyin.")


def mukerrer_var() -> ApiHatasi:
    return ApiHatasi(409, "mukerrer", "Benzer bir kayıt var. Önce o kaydı inceleyin.")


def eslesme_yok() -> ApiHatasi:
    return ApiHatasi(409, "eslesme-yok", "Bu seçenek henüz kurulmamış. Yöneticinize haber verin.")


def nesne(deger) -> dict:
    return deger if isinstance(deger, dict) else {}


def metin(deger) -> str | None:
    return deger.strip() if isinstance(deger, str) and deger.strip() else None


def zaman(d: Depo, tarih: str) -> str:
    if tarih < d.bugun:
        return "gecikti"
    return "bugun" if tarih == d.bugun else "sonra"


def gecikme_gunu(d: Depo, tarih: str) -> int | None:
    """İşin günü kaç gün önce geçti? Gecikmeyen işte `None` döner."""
    gun_sayisi = (datetime.date.fromisoformat(d.bugun) - datetime.date.fromisoformat(tarih)).days
    return gun_sayisi if gun_sayisi > 0 else None


# --- Okuma: satırlar -----------------------------------------------------------


def acik_gorevler(d: Depo, tur: str, kod: str) -> list[dict]:
    secilen = [g for g in d.gorevler if g["kayit_turu"] == tur and g["kayit_kodu"] == kod and g["durum"] == "acik"]
    return sorted(secilen, key=lambda g: (g["bitis_tarihi"], g["kod"]))


def siradaki_is(d: Depo, tur: str, kod: str) -> dict:
    """Sıradaki iş, kaydın günü en yakın açık görevidir."""
    acik = acik_gorevler(d, tur, kod)
    ilk = acik[0] if acik else None
    return {
        "siradaki_is": ilk["baslik"] if ilk else None,
        "siradaki_is_tarihi": ilk["bitis_tarihi"] if ilk else None,
        "siradaki_is_zamani": zaman(d, ilk["bitis_tarihi"]) if ilk else None,
        "siradaki_is_gecikme_gunu": gecikme_gunu(d, ilk["bitis_tarihi"]) if ilk else None,
    }


def acik_alanlar(kayit: dict) -> dict:
    """Kayıttan iç alanları atar. İç alanların adı alt çizgiyle başlar."""
    return {ad: deger for ad, deger in kayit.items() if not ad.startswith("_")}


def ozel_alanlar(d: Depo, ozel: dict, hedef: str = "aday") -> list[dict]:
    """Şirket alanının ekranda yazan değeri. Kapalı alan listeye girmez."""
    from sales_partner_core.crm.ozel_alan import gorunen_degerler

    return gorunen_degerler(d.ozel_gruplari[hedef], ozel)


def dolu_alanlar(alanlar: dict) -> dict:
    """Değeri olan temel alanlar. Düzenleme formunun ilk değerleri için kullanılır."""
    return {ad: deger for ad, deger in alanlar.items() if deger not in (None, "")}


def ozel_bolum(d: Depo, hedef: str, kayit: dict, temel: dict) -> dict:
    """Fırsatın, kurumun ve kişinin iki ortak alanı: `ozel_alanlar` ve `form_degerleri`.

    `form_degerleri` düzenleme formunun ilk değerleridir. Değeri olmayan alanın anahtarı yoktur.
    Açık özel alanların ham değerleri de içindedir.
    """
    from sales_partner_core.crm.ozel_alan import ham_degerler

    return {
        "ozel_alanlar": ozel_alanlar(d, kayit["_ozel"], hedef),
        "form_degerleri": {**dolu_alanlar(temel), **ham_degerler(d.ozel_gruplari[hedef], kayit["_ozel"])},
    }


def aday_satiri(d: Depo, a: dict) -> dict:
    alanlar = acik_alanlar(a)
    ozel = alanlar.pop("ozel")
    gorusme = d.son_gorusme_gunu("aday", a["kod"])
    son_temas = max(g for g in (a["son_temas_tarihi"], gorusme) if g) if (a["son_temas_tarihi"] or gorusme) else None
    return {
        **alanlar,
        "son_temas_tarihi": son_temas,
        "sahip_adi": d.kisi_rehberi.ad(a["_sahip"]),
        "arama_telefonu": arama_telefonu(d, "aday", a),
        "ozel_alanlar": ozel_alanlar(d, ozel),
        **siradaki_is(d, "aday", a["kod"]),
        "kartvizitler": d.kartvizitler("CRM Lead", a["_ad"], a["ad"]),
    }


def acik_mi(d: Depo, f: dict) -> bool:
    return d.asama_haritasi[f["asama"]]["acik"]


# Müşterinin yaptığı durum olayının işareti. İşaretten sonra randevunun günü ve saati yazar.
MUSTERI_EKI = "musteri:"
# Hızlı kayıtta verilen ziyaret ve arama randevusunun eki: `hizli_kayit.py`.
RANDEVU_EKI = "randevu:"
# Müşterinin açık teklif sayfasında verdiği onayın işareti. Olayı `teklif_onayi.py` yazar.
MUSTERI_TEKLIF_ONAYI = "musteri-onayi"


GORUSME_CUMLELERI = {
    "arama": ("Telefonla görüştünüz.", "telefonla görüştü"),
    "eposta": ("E-posta gönderdiniz.", "e-posta gönderdi"),
    "toplanti": ("Toplantı yaptınız.", "toplantı yaptı"),
    "ziyaret": ("Müşteriyi ziyaret ettiniz.", "müşteriyi ziyaret etti"),
}


def hareket_ozeti(h: dict) -> str | None:
    """Olayın altındaki yazı. Olay not taşıyorsa not en sonda durur."""
    not_ = f"Not: {h['not_metni']}" if h.get("not_metni") else None
    return " ".join(p for p in (h["ozet"], not_) if p) or None


def hareket_cumlesi(d: Depo, h: dict, adiyla: bool = False) -> str:
    """Olayın cümlesi. Olayı oturumdaki kişi yaptıysa cümle "siz" ile kurulur.

    `adiyla` doğruysa cümlede her zaman kişinin adı yazar. Başkasının da okuyacağı metin böyle kurulur.
    """
    siz = h["yapan"] == d.b.kullanici and not adiyla
    ad = d.kisi_rehberi.ad(h["yapan"])
    ek = h["ek"]
    tur = h["tur"]
    if tur in GORUSME_TURLERI and h.get("grup"):
        # Görüşme ve durum tek alandan kaydedildi: `gorusme_sonucu.py`.
        gorusme = GORUSME_CUMLELERI[tur]
        return f"{gorusme[0]} Durumu “{ek}” yaptınız." if siz else f"{ad} {gorusme[1]} ve durumu “{ek}” yaptı."
    if tur == "atama":
        return f"Sorumlu {ek} oldu."
    if tur == "eposta" and ek.startswith("yanit"):
        # Müşterinin gelen e-postası. Olayı `gelen_eposta.py` yazar. `yapan` kaydın satış temsilcisidir.
        return "Müşteri e-postanızı yanıtladı." if siz else "Müşteri e-postayı yanıtladı."
    if tur == "eposta" and ek.startswith("giden"):
        # Bağlı posta kutusundan gönderilen e-posta. `yapan` kutunun sahibidir.
        return "Posta kutunuzdan e-posta gönderdiniz." if siz else f"{ad} posta kutusundan e-posta gönderdi."
    if tur.startswith("eposta"):
        return eposta_sonucu.olay_cumlesi(d, h, siz, ad)
    if tur == "destek":
        cumle = DESTEK_CUMLELERI["cozuldu" if ek == "cozuldu" else "acildi"]
        return cumle[0] if siz else f"{ad} {cumle[1]}"
    if tur == teklif_karari.OLAY:
        return teklif_karari.karar_cumlesi(ek, siz, ad)
    if tur == "teklif" and ek == MUSTERI_TEKLIF_ONAYI:
        return "Müşteri teklifi web sayfasından onayladı."
    if tur == "durum" and ek.startswith(MUSTERI_EKI):
        # Müşterinin kendi bağlantısından aldığı randevu. Olayı `randevu.py` yazar. `yapan` kaydın satış temsilcisidir.
        return f"Müşteri {ek[len(MUSTERI_EKI):]} için randevu aldı."
    if tur == "durum" and ek.startswith(RANDEVU_EKI):
        return f"{ek[len(RANDEVU_EKI):]} planladınız." if siz else f"{ad} {ek[len(RANDEVU_EKI):]} planladı."
    if tur == "durum":
        if h["asama"]:
            return f"Fırsatı “{ek}” aşamasına taşıdınız." if siz else f"{ad} fırsatı “{ek}” aşamasına taşıdı."
        return f"Durumu “{ek}” yaptınız." if siz else f"{ad} durumu “{ek}” yaptı."
    cumleler = {
        "kayit": ("Bu kaydı siz açtınız.", f"{ad} bu kaydı açtı."),
        **{t: (cumle[0], f"{ad} {cumle[1]}.") for t, cumle in GORUSME_CUMLELERI.items()},
        "not": ("Not yazdınız.", f"{ad} not yazdı."),
        "donusum": ("Adayı fırsata dönüştürdünüz.", f"{ad} adayı fırsata dönüştürdü."),
        "teklif": ("Teklif hazırladınız.", f"{ad} teklif hazırladı."),
        "dosya": ("Dosya eklediniz.", f"{ad} dosya ekledi."),
    }
    return cumleler[tur][0 if siz else 1]


def hareket_sirasi(h: dict):
    """Yeni olay önce gelir. Aynı günde sonra yazılan olay öndedir."""
    return (h["tarih"], h["_sira"])


def son_gorusme(d: Depo, tur: str, kod: str) -> dict:
    """Kaydın son görüşmesi: arama, e-posta, toplantı ya da ziyaret."""
    gorusmeler = [
        h for h in d.hareketler if h["kayit_turu"] == tur and h["kayit_kodu"] == kod and h["tur"] in GORUSME_TURLERI
    ]
    son = max(gorusmeler, key=hareket_sirasi) if gorusmeler else None
    return {
        "son_gorusme": (hareket_ozeti(son) or hareket_cumlesi(d, son)) if son else None,
        "son_gorusme_tarihi": son["tarih"] if son else None,
    }


def gorunen_ad(d: Depo, tur: str, kod) -> str | None:
    """Bağlı kaydın adı yalnız kullanıcı o kaydı görebiliyorsa verilir."""
    kayit = d.bul(tur, kod) if kod else None
    return kayit["ad"] if kayit else None


GORULMEYEN_KURUM = "Görme izniniz olmayan bir kurum"


def denetimdeki_kurum(d: Depo, frappe_adi: str | None) -> str | None:
    """Kurumun denetim satırındaki adı. Satırı projenin işletme sahibi okur.

    Kullanıcının göremediği kurum aynı projedeyse adı yazılır. Başka projenin kurumunun adı yazılmaz.
    """
    if not frappe_adi:
        return None
    if gorunen := next((k for k in d.kurumlar if k["_ad"] == frappe_adi), None):
        return gorunen["ad"]
    # Sistem işi: yalnız kurumun projesi denetlenir. Kişinin kurumu düz metindir, kurum kaydı olmayabilir.
    s = frappe.db.get_value("CRM Organization", frappe_adi, ["organization_name", "sp_sahip", "owner"], as_dict=True)
    if s and d.kisi_rehberi.projesi(s.sp_sahip or s.owner) != d.b.proje:
        return GORULMEYEN_KURUM
    return (s and s.organization_name) or frappe_adi


def eski_form(form: str, kayit: dict, ozel: dict, **bagli) -> dict:
    """Kaydın düzenlemeden önceki form değerleri. `bagli` ham değeri başka adla duran alanlardır.

    Eski bir özel alanın sabit adı temel bir alanın adıyla aynı olabilir. O zaman temel alanın değeri kalır.
    """
    return {**ozel, **{ad: kayit.get(ad) for ad in form_semasi(form, {})["properties"]}, **bagli}


def kurum_bilgisi(d: Depo, kod) -> dict:
    """Bağlı kurumun adı ve bölgesi. Kullanıcı kurumu göremiyorsa hepsi boştur."""
    kurum = d.bul("kurum", kod) if kod else None
    if not kurum:
        return {"kurum_adi": None, **dict.fromkeys(bolge.ALANLAR)}
    return {"kurum_adi": kurum["ad"], "sehir": kurum["_sehir"], "ilce": kurum["ilce"], "is_merkezi": kurum["is_merkezi"]}


def musteriye_kurum_adi(d: Depo, kod) -> str:
    """Kurumun müşteriye yazılan adı. E-posta ve teklif belgesi bu adı kullanır.

    Aynı ad başka sorumluda da varsa kayıt adına sorumlunun kodu eklenir: `sorumlu_ekli_ad`.
    Kod iç bilgidir, müşteriye yazılmaz. Parantez içi bir sorumlunun kodu değilse ada dokunulmaz.
    """
    ad = gorunen_ad(d, "kurum", kod) or ""
    eslesme = re.fullmatch(r"(.+) \(([^()]+)\)", ad)
    return eslesme[1] if eslesme and d.kisi_rehberi.kodu_var(eslesme[2]) else ad


def _firsat_bag_kodlari(d: Depo, f: dict) -> dict[str, tuple]:
    """Fırsatın kurumu ve kişisi: kayıttaki kod ve kullanıcının gördüğü kod. Göremediği kaydın ikinci kodu boştur."""
    return {
        alan: (f[alan], f[alan] if f[alan] and d.bul(tur, f[alan]) else None) for tur, alan in (("kurum", "kurum_kodu"), ("kisi", "kisi_kodu"))
    }


def firsat_satiri(d: Depo, f: dict) -> dict:
    asama = d.asama_haritasi[f["asama"]]
    kurum = kurum_bilgisi(d, f["kurum_kodu"])
    acik = asama["acik"]
    is_ = siradaki_is(d, "firsat", f["kod"])
    gorusme = son_gorusme(d, "firsat", f["kod"])
    eksikler = []
    if acik:
        if f["kisi_kodu"] is None:
            eksikler.append("kisi")
        if f["ihtiyac"] is None:
            eksikler.append("ihtiyac")
        if gorusme["son_gorusme"] is None:
            eksikler.append("son-gorusme")
        if is_["siradaki_is"] is None:
            eksikler.append("siradaki-is")
        if f["beklenen_kapanis"] is None:
            eksikler.append("kapanis")
    temel = {
        "ad": f["ad"],
        **{alan: gorunen for alan, (_, gorunen) in _firsat_bag_kodlari(d, f).items()},
        "tutar": f["tutar"],
        "beklenen_kapanis": f["beklenen_kapanis"],
        "ihtiyac": f["ihtiyac"],
    }
    return {
        "kartvizitler": d.kartvizitler("CRM Deal", f["_ad"]),
        **acik_alanlar(f),
        **ozel_bolum(d, "firsat", f, temel),
        **kurum,
        "kurum_adi": kurum["kurum_adi"] or "",
        "kisi_adi": gorunen_ad(d, "kisi", f["kisi_kodu"]),
        "arama_telefonu": arama_telefonu(d, "firsat", f),
        "asama_adi": asama["ad"],
        "acik": acik,
        "sahip_adi": d.kisi_rehberi.ad(f["_sahip"]),
        "olasilik": asama["olasilik"],
        "beklenen_tutar": kurus(f["tutar"] * asama["olasilik"]),
        "kayip_nedeni_adi": KAYIP_NEDENI_ADLARI.get(f["kayip_nedeni"]) if f["kayip_nedeni"] else None,
        **gorusme,
        "eksikler": eksikler,
        **is_,
    }


def kisi_satiri(d: Depo, k: dict) -> dict:
    kurum = d.bul("kurum", k["kurum_kodu"]) if k["kurum_kodu"] else None
    kaynak = kurum_bilgisi(d, k["kurum_kodu"])
    if kurum:
        kaynak.update(kurum["_segment"])
        kaynak["sektor"] = kaynak["sektor"] or kurum["_sektor"]
    filtreler = segment.tamamla(k, kaynak, d.kisi_adaylari.get(k["_ad"], []))
    temel = {"ad": k["ad"], "unvan": k["unvan"], "telefon": k["telefon"], "eposta": k["eposta"], "kurum_kodu": k["kurum_kodu"]}
    return {
        **acik_alanlar(k),
        **ozel_bolum(d, "kisi", k, temel),
        "kartvizitler": d.kartvizitler("Contact", k["_ad"]),
        **filtreler,
        "sahip_adi": d.kisi_rehberi.ad(k["_sahip"]),
        "arama_telefonu": arama_telefonu(d, "kisi", k),
        "acik_firsat_sayisi": len([f for f in d.firsatlar if f["kisi_kodu"] == k["kod"] and acik_mi(d, f)]),
    }


def ust_kurum(d: Depo, k: dict) -> dict:
    """Üst kurumun kodu ve adı. Kullanıcı üst kurumu göremiyorsa ikisi de boştur."""
    ust = next((x for x in d.kurumlar if x["_ad"] == k["_ust"]), None) if k["_ust"] else None
    return {"ust_kurum_kodu": ust["kod"] if ust else None, "ust_kurum_adi": ust["ad"] if ust else None}


def ust_zincirinde_mi(d: Depo, baslangic: str, aranan: str) -> bool:
    """Kurumun üst zincirinde aranan kurum var mı? Zinciri yukarı doğru izler."""
    gorulen = set()
    simdiki = baslangic
    while simdiki and simdiki not in gorulen:
        if simdiki == aranan:
            return True
        gorulen.add(simdiki)
        simdiki = d.ust_kurumlar.get(simdiki)
    return False


def kurum_satiri(d: Depo, k: dict) -> dict:
    acik = [f for f in d.firsatlar if f["kurum_kodu"] == k["kod"] and acik_mi(d, f)]
    # Boş sektör ve şehir listede "Belirtilmedi" yazar. Düzenleme formu bu alanları boş açar.
    temel = {"ad": k["ad"], "sektor": k["_sektor"], "sehir": k["_sehir"], "ilce": k["ilce"], "is_merkezi": k["is_merkezi"]}
    return {
        **acik_alanlar(k),
        **ozel_bolum(d, "kurum", k, temel),
        "kartvizitler": d.kartvizitler("CRM Organization", k["_ad"]),
        **ust_kurum(d, k),
        "sahip_adi": d.kisi_rehberi.ad(k["_sahip"]),
        "kisi_sayisi": len([kisi for kisi in d.kisiler if kisi["kurum_kodu"] == k["kod"]]),
        "acik_firsat_sayisi": len(acik),
        "acik_firsat_tutari": kurus(sum(f["tutar"] for f in acik)),
    }


def kayit_adi(d: Depo, tur: str, kod: str) -> str:
    kayit = d.bul(tur, kod)
    return kayit["ad"] if kayit else ""


def gorev_grubu(d: Depo, g: dict) -> str:
    """Görevin pano sütunu: tamamlanan görev ayrı sütundadır, açık görev gününe göre dizilir."""
    return "tamamlandi" if g["durum"] == "tamamlandi" else zaman(d, g["bitis_tarihi"])


def gorev_satiri(d: Depo, g: dict) -> dict:
    kayit = d.bul(g["kayit_turu"], g["kayit_kodu"])
    takvimde, takvim = takvim_durumu(d, g, kayit["_sahip"] if kayit else None)
    return {
        **acik_alanlar(g),
        "zaman": zaman(d, g["bitis_tarihi"]),
        "kayit_adi": kayit["ad"] if kayit else "",
        "arama_telefonu": arama_telefonu(d, g["kayit_turu"], kayit),
        # Görevin sorumlusu, bağlı olduğu kaydın satış temsilcisidir.
        "sorumlu_adi": d.kisi_rehberi.ad(kayit["_sahip"]) if kayit else "",
        "takvimde": takvimde,
        "takvim_cumlesi": takvim,
    }


def takvim_durumu(d: Depo, g: dict, sorumlu: str | None) -> tuple[bool, str | None]:
    """Görev takvime yazıldı mı ve ekrandaki cümlesi nedir? Bağlı takvim yoksa cümle `None` olur.

    Sorumlu, görevin bağlı olduğu kaydın satış temsilcisidir. Posta kutusu bağlantısı görevi takvime yazmaz.
    Cümle yalnız sağlayıcının kabul ettiği kaydı "yazıldı" sayar.
    """
    if not sorumlu:
        return False, None
    # Bir istekte bütün sorumluların bağlı takvimleri ve yazılan görevler bir kez okunur.
    if "_bagli_takvimler" not in d.__dict__:
        d.__dict__["_bagli_takvimler"] = baglanti.takvim_baglilari(d.b.proje)
    takvimler = d.__dict__["_bagli_takvimler"].get(sorumlu)
    if not takvimler:
        return False, None
    google = baglanti.TURLER["google-takvim"]["ad"]
    if google in takvimler and "_googledaki_gorevler" not in d.__dict__:
        d.__dict__["_googledaki_gorevler"] = baglanti.googlea_yazilan_gorevler()
    yazilan = [ad for ad in takvimler if (str(g["_ad"]) in d.__dict__["_googledaki_gorevler"] if ad == google else g["_ms_takvimde"])]
    # Biten görev takvime sonradan yazılmaz. Onun için "yazılmadı" denmez.
    bekleyen = [ad for ad in takvimler if ad not in yazilan] if g["durum"] == "acik" else []
    if sorumlu != d.b.kullanici:
        if bekleyen:
            return bool(yazilan), "Bu görev henüz sorumlusunun takvimine yazılmadı."
        return bool(yazilan), "Bu görev sorumlusunun takvimine yazıldı." if yazilan else None
    cumleler = []
    if yazilan:
        cumleler.append(f"Bu görev {' ve '.join(yazilan)} hesabınıza yazıldı.")
    if bekleyen:
        cumleler.append(f"Bu görev henüz {' ve '.join(bekleyen)} hesabınıza yazılmadı.")
    return bool(yazilan), " ".join(cumleler) or None


def gorev_sirasi(g: dict):
    return (g["bitis_tarihi"], g["kod"])


def kayit_gorevleri(d: Depo, tur: str, kod: str) -> list[dict]:
    secilen = [g for g in d.gorevler if g["kayit_turu"] == tur and g["kayit_kodu"] == kod]
    return [gorev_satiri(d, g) for g in sorted(secilen, key=lambda g: (g["durum"], *gorev_sirasi(g)))]


def elle_yazildi_mi(h: dict) -> bool:
    """Olay kişinin yazdığı bir görüşme mi? Sistemin yazdığı olay düzeltilmez ve silinmez.

    Durum seçimi `grup`, gelen e-posta `posta`, gönderilen e-posta `ek`, aşama değişikliği `asama` alanını doldurur.
    """
    return h["tur"] in GORUSME_TURLERI and not (h.get("grup") or h.get("posta") or h.get("ek") or h.get("asama"))


def yazi_izinleri(b: Baglam, yazan: str | None) -> dict[str, bool]:
    """Kullanıcı bu notu ya da görüşmeyi düzeltebilir mi, silebilir mi? Yönetim herkesin yazısına dokunur."""
    izin = izinler(b)
    kendisi = yazan == b.kullanici
    return {
        "duzenlenebilir": izin["kayit_yazabilir"] and (izin["kayit_silebilir"] or kendisi),
        "silinebilir": silme_deposu.hazir() and (izin["kayit_silebilir"] or (izin["kendi_kaydini_silebilir"] and kendisi)),
    }


SISTEM_YAZISI = {"duzenlenebilir": False, "silinebilir": False}


def not_satiri(d: Depo, n: dict) -> dict:
    # Olayın içindeki not ayrı bir kayıt değildir. O satır not uçlarından değişmez.
    kendi_kaydi = "not_metni" not in n
    return {
        "kod": n["kod"],
        "metin": n["metin"],
        "yazan_adi": d.kisi_rehberi.ad(n["yazan"]),
        "yazan_resmi": d.kisi_rehberi.resim(n["yazan"]),
        "siz": n["yazan"] == d.b.kullanici,
        "tarih": n["tarih"],
        "zaman": n["zaman"],
        **({**yazi_izinleri(d.b, n["yazan"]), "surum": n["surum"]} if kendi_kaydi else SISTEM_YAZISI),
    }


def kayit_notlari(d: Depo, tur: str, kod: str) -> list[dict]:
    secilen = [n for n in d.notlar if n["kayit_turu"] == tur and n["kayit_kodu"] == kod]
    sirali = sorted(secilen, key=lambda n: (n["tarih"], n["_sira"]))
    # Görüşme sonucuyla yazılan not olayın içindedir. Liste onu da gösterir, ikinci kayıt açılmaz.
    olay_notlari = [
        {**h, "metin": h["not_metni"], "yazan": h["yapan"]}
        for h in d.hareketler
        if h["not_metni"] and h["kayit_turu"] == tur and h["kayit_kodu"] == kod
    ]
    if olay_notlari:
        sirali = sorted([*sirali, *olay_notlari], key=lambda n: (n["tarih"], n["zaman"]))
    return [not_satiri(d, n) for n in sirali]


# Kayıttaki iç tür -> sözleşmedeki tür. İç tür sayesinde raporlar gitmeyen e-postayı saymaz.
GORUNEN_TURLER = {"eposta-sirada": "eposta", "eposta-gitmedi": "eposta", "teklif-karari": "teklif"}


def hareket_satiri(d: Depo, h: dict) -> dict:
    # Akıştaki not kendi ucundan değişir. Bu satır görüşme sayılmaz.
    izin = {**yazi_izinleri(d.b, h["yapan"]), "surum": h["surum"]} if elle_yazildi_mi(h) else SISTEM_YAZISI
    return {
        "kod": h["kod"],
        "tur": GORUNEN_TURLER.get(h["tur"], h["tur"]),
        "cumle": hareket_cumlesi(d, h),
        "ozet": hareket_ozeti(h),
        "tarih": h["tarih"],
        "kayit_turu": h["kayit_turu"],
        "kayit_kodu": h["kayit_kodu"],
        "kayit_adi": kayit_adi(d, h["kayit_turu"], h["kayit_kodu"]),
        "eposta": posta_alani(h),
        # CRM'den gönderilen e-postanın gerçek sonucu. Ekran hatada nedeni ve sonraki adımı gösterir.
        "gonderim": eposta_sonucu.olayin_gonderimi(d, h),
        **izin,
    }


POSTA_ETIKETLERI = {"gelen": "Gelen e-posta", "giden": "Giden e-posta"}


def posta_alani(h: dict) -> dict | None:
    """Sözleşmedeki `CrmHareketEpostasi`. Olay bağlı bir posta kutusundan düşmediyse `None` döner."""
    posta = h.get("posta")
    if not posta:
        return None
    return {
        "yon": posta["yon"],
        "etiket": POSTA_ETIKETLERI[posta["yon"]],
        "kutu_adi": SIRKET_KUTULARI.get(posta["kutu"]) or baglanti.TURLER.get(posta["kutu"], {}).get("ad", ""),
        "gonderen": posta["gonderen"],
        "konu": h["ozet"] or "",
        "alinti": posta["alinti"],
    }


def kayit_hareketleri(d: Depo, tur: str, kod: str) -> list[dict]:
    secilen = [h for h in d.hareketler if h["kayit_turu"] == tur and h["kayit_kodu"] == kod]
    return [hareket_satiri(d, h) for h in sorted(secilen, key=hareket_sirasi, reverse=True)]


def ortak_akis(d: Depo, kayitlar: list[tuple[str, str]]) -> list[dict]:
    """Birden çok kaydın ortak geçmişi. Kişi ve kurum sayfası müşterinin bütün geçmişini bununla görür.

    Notlar da akışa "not" olayı olarak girer. Yeni olay önce gelir.
    """
    anahtarlar = set(kayitlar)
    olaylar = [h for h in d.hareketler if (h["kayit_turu"], h["kayit_kodu"]) in anahtarlar]
    notlar = [
        {
            "_sira": len(d.hareketler) + n["_sira"],
            "kod": f"HRK-{n['kod']}",
            "kayit_turu": n["kayit_turu"],
            "kayit_kodu": n["kayit_kodu"],
            "tur": "not",
            "ozet": n["metin"],
            "ek": "",
            "asama": False,
            "yapan": n["yazan"],
            "tarih": n["tarih"],
        }
        for n in d.notlar
        if (n["kayit_turu"], n["kayit_kodu"]) in anahtarlar
    ]
    return [hareket_satiri(d, h) for h in sorted([*olaylar, *notlar], key=hareket_sirasi, reverse=True)]


def geciken_onerisi(d: Depo, tur: str, kod: str) -> list[dict]:
    """Geciken görev önerisi her kayıt türünde aynıdır."""
    geciken = len([g for g in acik_gorevler(d, tur, kod) if zaman(d, g["bitis_tarihi"]) == "gecikti"])
    if geciken == 0:
        return []
    return [
        {
            "kimlik": "geciken-gorev",
            "metin": "Geciken görevi bugün tamamlayın.",
            "neden": f"Bu kayıtta {geciken} görev gecikti.",
        }
    ]


IS_YOK_ONERISI = {
    "kimlik": "is-yok",
    "metin": "Sıradaki işi görev olarak ekleyin.",
    "neden": "Bu kayıtta açık görev yok.",
}


def acilmayan_gun_sayisi(d: Depo, kod: str) -> int:
    """Müşterinin telefonu açmadığı ayrı gün sayısı. Görüşme olunca sayı sıfırdan başlar."""
    gunler: set[str] = set()
    for h in d.hareketler:
        if h["kayit_turu"] != "aday" or h["kayit_kodu"] != kod or h["grup"] is None:
            continue
        if (h["grup"], h["sonuc"]) == ("arama", "acmadi"):
            gunler.add(h["tarih"])
        elif h["grup"] != "arama" or h["sonuc"] == "gorusuldu":
            gunler.clear()
    return len(gunler)


def durum_onerileri(d: Depo, a: dict) -> list[dict]:
    """Durum gruplarının önerdiği sıradaki adım."""
    if a["eposta_durumu"] == "yanit-geldi" and a["adim"] == "arama":
        return [{"kimlik": "yanit-geldi", "metin": "Müşteriyi arayın.", "neden": "Müşteri tanıtım e-postanızı yanıtladı."}]
    if a["ilgi"] == "bilgi-istedi" and a["eposta_durumu"] == "gonderilmedi":
        return [{"kimlik": "tanitim-epostasi", "metin": "Tanıtım e-postası gönderin.", "neden": "Müşteri bilgi istedi."}]
    if a["arama"] == "acmadi" and acilmayan_gun_sayisi(d, a["kod"]) >= ACILMAYAN_GUN_SINIRI:
        neden = f"Müşteri {ACILMAYAN_GUN_SINIRI} ayrı gün telefonu açmadı."
        if a["eposta_durumu"] == "gonderilmedi" and a["eposta"]:
            return [{"kimlik": "tanitim-epostasi", "metin": "Tanıtım e-postası gönderin.", "neden": neden}]
        return [{"kimlik": "ulasilamadi", "metin": "Durumu “Ulaşılamadı” yapabilirsiniz.", "neden": neden}]
    return []


def aday_onerileri(d: Depo, a: dict, satir: dict) -> list[dict]:
    """Öneriyi kural üretir. Yapay zekâ kullanılmaz."""
    from sales_partner_core.crm import aday_durumu

    if a["durum"] in ("kayip", "donustu"):
        return []
    oneriler = [*geciken_onerisi(d, "aday", a["kod"]), *durum_onerileri(d, a)]
    if a["durum"] == "yeni" and satir["son_temas_tarihi"] is None:
        oneriler.append(
            {"kimlik": "ilk-arama", "metin": aday_durumu.ilk_arama_metni(d, a), "neden": "Bu adayla henüz görüşmediniz."}
        )
    if a["durum"] == "uygun":
        oneriler.append(
            {
                "kimlik": "firsata-donustur",
                "metin": "Adayı fırsata dönüştürün.",
                "neden": "Aday satışa uygun bulundu.",
            }
        )
    if not acik_gorevler(d, "aday", a["kod"]):
        oneriler.append(dict(IS_YOK_ONERISI))
    return oneriler


def firsat_onerileri(d: Depo, f: dict) -> list[dict]:
    if not acik_mi(d, f):
        return []
    oneriler = geciken_onerisi(d, "firsat", f["kod"])
    if f["asama"] == "pazarlik":
        oneriler.append(
            {"kimlik": "sozlesme", "metin": "Sözleşme taslağını hazırlayın.", "neden": "Fırsat pazarlık aşamasında."}
        )
    if not acik_gorevler(d, "firsat", f["kod"]):
        oneriler.append(dict(IS_YOK_ONERISI))
    return oneriler


def destek_alani(d: Depo, tur: str, kayit: dict) -> dict:
    """Kayda bağlı destek talepleri. Destek kurulu değilse alan yanıta girmez."""
    from sales_partner_core.crm import destek

    return {"destek_talepleri": destek.bagli_talepler(d, tur, kayit)} if destek.kurulu() else {}


FIRSAT_GORULMEZ = "Bu fırsatı görme izniniz yok. Fırsatın satış temsilcisine sorun."
FIRSAT_YOK = "Fırsat kaydı bulunamadı. Kayıt silinmiş olabilir."


def donusen_firsat(d: Depo, a: dict) -> dict | None:
    """Fırsata dönüşen adayın fırsatı. Kullanıcı fırsatı göremiyorsa kod ve ad gelmez, nedeni yazar."""
    if a["durum"] != "donustu":
        return None
    # Sistem işi: aday görme kuralından geçti. Fırsatın kodu yalnız `bul` kaydı bulursa yanıta girer.
    kodlar = frappe.get_all(
        "CRM Deal", filters={"lead": a["_ad"], "sp_kod": ("is", "set")}, pluck="sp_kod", order_by="creation desc"
    )
    f = next(filter(None, (d.bul("firsat", kod) for kod in kodlar)), None)
    if f:
        return {"kod": f["kod"], "ad": f["ad"], "cumle": None}
    return {"kod": None, "ad": None, "cumle": FIRSAT_GORULMEZ if kodlar else FIRSAT_YOK}


def aday_ayrintisi(d: Depo, a: dict) -> dict:
    from sales_partner_core.crm import aday_durumu, aday_duzenle, kayit_kisileri

    satir = aday_satiri(d, a)
    return {
        "aday": satir,
        "form_degerleri": aday_duzenle.form_degerleri(d, a),
        "duzenleme": aday_duzenle.duzenleme(d, a),
        "gorevler": kayit_gorevleri(d, "aday", a["kod"]),
        "notlar": kayit_notlari(d, "aday", a["kod"]),
        "hareketler": kayit_hareketleri(d, "aday", a["kod"]),
        "oneriler": aday_onerileri(d, a, satir),
        "takip_onerileri": aday_durumu.takip_onerileri(d, a),
        "donusen_firsat": donusen_firsat(d, a),
        "kisiler": kayit_kisileri.kisiler(d, "aday", a),
        **destek_alani(d, "aday", a),
    }


def tutar_toplami(d: Depo, firsatlar: list[dict]) -> float | None:
    """Fırsatların toplam tutarı. Satış toplamını göremeyen rolde boştur. Örnek: müşteri desteği."""
    return kurus(sum(f["tutar"] for f in firsatlar)) if satis_toplami_gorur(d.b) else None


def asama_ozeti(d: Depo, firsatlar: list[dict]) -> list[dict]:
    sonuc = []
    for a in d.asamalar:
        icindekiler = [f for f in firsatlar if f["asama"] == a["kod"]]
        sonuc.append(
            {
                **acik_alanlar(a),
                "firsat_sayisi": len(icindekiler),
                "toplam_tutar": tutar_toplami(d, icindekiler),
            }
        )
    return sonuc


def sonraki_asama(d: Depo, f: dict) -> dict | None:
    """Fırsatın taşınabileceği sıradaki aşama. Kapalı fırsatta yoktur."""
    simdiki = d.asama_haritasi[f["asama"]]
    if not simdiki["acik"]:
        return None
    sonraki = next((a for a in d.asamalar if a["sira"] > simdiki["sira"]), None)
    return {"kod": sonraki["kod"], "ad": sonraki["ad"]} if sonraki else None


def ilgili_kisi(d: Depo, f: dict) -> dict | None:
    """Fırsatın ilgili kişisi ve telefonu. Müşteri "Aramayın" dediyse ekran arama düğmesini çizmez."""
    from sales_partner_core.crm.aday_durumu import tanitim_kapali_mi

    kisi = d.bul("kisi", f["kisi_kodu"])
    if not kisi:
        return None
    return {
        "kod": kisi["kod"],
        "ad": kisi["ad"],
        "telefon": kisi["telefon"],
        "aranmasin": tanitim_kapali_mi("firsat", f),
    }


def firsat_ayrintisi(d: Depo, f: dict) -> dict:
    from sales_partner_core.crm import kayit_kisileri

    return {
        "firsat": firsat_satiri(d, f),
        "kisiler": kayit_kisileri.kisiler(d, "firsat", f),
        "ilgili_kisi": ilgili_kisi(d, f),
        "asamalar": asama_ozeti(d, d.firsatlar),
        "sonraki_asama": sonraki_asama(d, f),
        "gorevler": kayit_gorevleri(d, "firsat", f["kod"]),
        "notlar": kayit_notlari(d, "firsat", f["kod"]),
        "hareketler": kayit_hareketleri(d, "firsat", f["kod"]),
        "oneriler": firsat_onerileri(d, f),
        "kayip_nedenleri": [dict(n) for n in KAYIP_NEDENLERI],
        **destek_alani(d, "firsat", f),
    }


def is_sirasi(satir: dict):
    """İşi olan kayıt önce gelir. Günü en yakın iş en üsttedir."""
    tarih = satir["siradaki_is_tarihi"]
    return (tarih is None, tarih or "", satir["kod"])


def temsilciler(d: Depo) -> list[dict]:
    """Kaydın satış temsilcisi olabilecek kişiler. Yalnız yönetim ekibi için doludur.

    Yönetim ekibi kaydı başkası adına girer. Ortak ve ağ lideri yalnız kendi adına girer.
    """
    if not d.b.personel:
        return []
    return sorted(d.kisi_rehberi.atanabilenler(), key=lambda s: tr_anahtar(s["ad"]))


def secenekler(d: Depo) -> dict:
    """Şemalardaki seçim listeleri: kullanıcının görebildiği kurumlar, kişiler ve satış temsilcileri."""
    return {
        "kurumlar": [{"kod": k["kod"], "ad": k["ad"]} for k in d.kurumlar],
        "kisiler": [{"kod": k["kod"], "ad": k["ad"]} for k in d.kisiler],
        "temsilciler": temsilciler(d),
    }


def secilen_temsilci(d: Depo, alanlar: dict) -> str | None:
    """Yönetim ekibinin formda seçtiği satış temsilcisinin kullanıcısı. Seçim yoksa `None` döner.

    Şema yalnız listedeki kişinin seçilmesine izin verir. Ortağın formunda alan yoktur.
    """
    if not d.b.personel:
        return None
    return d.kisi_rehberi.kullanici(alanlar.get("sahip_kodu"))


def formu_dogrula(d: Depo, form: str, alanlar) -> dict:
    """Formun şemasını kurar ve gelen alanları doğrular. Hata varsa 400 verir."""
    sema = form_semasi(form, secenekler(d), d.ozel_gruplari)
    sonuc, mesaj = semayla_dogrula(sema, nesne(alanlar))
    if mesaj:
        raise ApiHatasi(400, "alan-gecersiz", mesaj)
    return sonuc


def duzenleme_formu(sema: dict, gelen: dict, baglar: dict[str, tuple], tam: bool = True) -> dict:
    """Bağ alanı taşıyan düzenleme formunu doğrular. Yanıtta bağlardan yalnız değişenler olur.

    Form bütün alanlarıyla gelir. Ekran boş alanı göndermez: gelmeyen bağ kaldırılır ve `None` olur.
    `baglar` her alanın kayıttaki kodunu ve kullanıcının gördüğü kodu taşır. Kullanıcı kaydı göremiyorsa
    görülen kod boştur. İkisinden biri gelirse bağ değişmemiştir. Böylece görülmeyen bağ yerinde kalır.
    `tam` yanlışsa istek eski ekrandan gelmiştir. Gelmeyen bağ o zaman değişmez.
    """
    degisen = [ad for ad, kodlar in baglar.items() if (tam or ad in gelen) and (gelen.get(ad) or None) not in [k or None for k in kodlar]]
    gelen = {ad: deger for ad, deger in gelen.items() if ad not in baglar or ad in degisen}
    alanlar, mesaj = semayla_dogrula(sema, gelen)
    if mesaj:
        raise ApiHatasi(400, "alan-gecersiz", mesaj)
    return {**dict.fromkeys(degisen), **alanlar}


def bag_gorunmuyor() -> ApiHatasi:
    return ApiHatasi(409, "bag-gorunmuyor", "Bu alanda görme izniniz olmayan bir kayıt var, değişikliği yöneticinizden isteyin.")


def bul_ya_da_404(d: Depo, tur: str, kod) -> dict:
    kayit = d.bul(tur, kod)
    if not kayit:
        raise kayit_yok()
    return kayit


def istek_kaydi(d: Depo, govde: dict, mesaj: str = "İşlemin yapılacağı kaydı gönderin.") -> tuple[str, dict]:
    """İstekteki kaydı bulur ve yetkiyi denetler."""
    tur = govde.get("kayit_turu")
    kod = govde.get("kayit_kodu")
    if not isinstance(tur, str) or tur not in TABLOLAR or not isinstance(kod, str):
        raise ApiHatasi(400, "kayit-gecersiz", mesaj)
    return tur, bul_ya_da_404(d, tur, kod)


# --- Okuma: uçlar ----------------------------------------------------------------


def aday_listesi(b: Baglam, durum: str | None) -> dict:
    if durum is not None and durum not in ADAY_DURUM_ADLARI:
        raise ApiHatasi(400, "durum-gecersiz", "Durum listedeki durumlardan biri olmalı.")
    d = Depo(b)
    gorunen = [aday_satiri(d, a) for a in d.adaylar]
    acik = [a for a in gorunen if a["durum"] not in ("kayip", "donustu")]
    return {
        "adaylar": sorted((a for a in gorunen if durum is None or a["durum"] == durum), key=is_sirasi),
        "ozet": {
            "toplam": len(acik),
            "bugun_is": len([a for a in acik if a["siradaki_is_zamani"] == "bugun"]),
            "gecikmis_is": len([a for a in acik if a["siradaki_is_zamani"] == "gecikti"]),
        },
    }


def _guncel_kayit(b: Baglam, tur: str, kod: str) -> tuple[Depo, dict]:
    """Kaydı okur. Kaydın bekleyen e-postası varsa önce onun sonucunu işler."""
    from sales_partner_core.crm import eposta

    d = Depo(b)
    kayit = bul_ya_da_404(d, tur, kod)
    if eposta.bekleyenleri_isle(tur, kayit["_ad"]):
        # Frappe `GET` isteğinin yazdıklarını bu bayrak olmadan geri alır.
        frappe.local.flags.commit = True
        d = Depo(b)
        kayit = bul_ya_da_404(d, tur, kod)
    return d, kayit


def aday_getir(b: Baglam, kod: str) -> dict:
    return aday_ayrintisi(*_guncel_kayit(b, "aday", kod))


def firsat_panosu(b: Baglam) -> dict:
    d = Depo(b)
    acik = [f for f in d.firsatlar if acik_mi(d, f)]
    kazanilan = [f for f in d.firsatlar if f["asama"] == "kazanildi"]
    return {
        "asamalar": asama_ozeti(d, d.firsatlar),
        "firsatlar": sorted((firsat_satiri(d, f) for f in d.firsatlar), key=is_sirasi),
        "ozet": {
            "acik_sayisi": len(acik),
            "acik_tutar": tutar_toplami(d, acik),
            "kazanilan_sayisi": len(kazanilan),
            "kazanilan_tutar": tutar_toplami(d, kazanilan),
        },
    }


def firsat_getir(b: Baglam, kod: str) -> dict:
    return firsat_ayrintisi(*_guncel_kayit(b, "firsat", kod))


def kisi_listesi(b: Baglam) -> dict:
    d = Depo(b)
    # Adlar eşitse kodu küçük olan önce gelir. Böylece sıra her istekte aynıdır ve sayfalar çakışmaz.
    return {"kisiler": sorted((kisi_satiri(d, k) for k in d.kisiler), key=lambda k: (tr_anahtar(k["ad"]), k["kod"]))}


def kisi_getir(b: Baglam, kod: str) -> dict:
    d = Depo(b)
    k = bul_ya_da_404(d, "kisi", kod)
    firsatlar = [f for f in d.firsatlar if f["kisi_kodu"] == k["kod"]]
    return {
        "kisi": kisi_satiri(d, k),
        "firsatlar": [firsat_satiri(d, f) for f in firsatlar],
        "notlar": kayit_notlari(d, "kisi", k["kod"]),
        "hareketler": ortak_akis(d, [("kisi", k["kod"]), *(("firsat", f["kod"]) for f in firsatlar)]),
        **destek_alani(d, "kisi", k),
    }


def kurum_listesi(b: Baglam) -> dict:
    d = Depo(b)
    # Adlar eşitse kodu küçük olan önce gelir. Böylece sıra her istekte aynıdır ve sayfalar çakışmaz.
    return {"kurumlar": sorted((kurum_satiri(d, k) for k in d.kurumlar), key=lambda k: (tr_anahtar(k["ad"]), k["kod"]))}


def kurum_getir(b: Baglam, kod: str) -> dict:
    d = Depo(b)
    return kurum_ayrintisi(d, bul_ya_da_404(d, "kurum", kod))


def kurum_ayrintisi(d: Depo, k: dict) -> dict:
    kisiler = [kisi for kisi in d.kisiler if kisi["kurum_kodu"] == k["kod"]]
    firsatlar = [f for f in d.firsatlar if f["kurum_kodu"] == k["kod"]]
    alt_kurumlar = [{"kod": alt["kod"], "ad": alt["ad"]} for alt in d.kurumlar if alt["_ust"] == k["_ad"]]
    return {
        "kurum": kurum_satiri(d, k),
        "alt_kurumlar": sorted(alt_kurumlar, key=lambda s: tr_anahtar(s["ad"])),
        "kisiler": sorted((kisi_satiri(d, kisi) for kisi in kisiler), key=lambda s: tr_anahtar(s["ad"])),
        "firsatlar": [firsat_satiri(d, f) for f in firsatlar],
        "notlar": kayit_notlari(d, "kurum", k["kod"]),
        "hareketler": ortak_akis(
            d,
            [
                ("kurum", k["kod"]),
                *(("kisi", kisi["kod"]) for kisi in kisiler),
                *(("firsat", f["kod"]) for f in firsatlar),
            ],
        ),
        **destek_alani(d, "kurum", k),
    }


def gorev_listesi(b: Baglam, durum: str | None) -> dict:
    if durum is not None and durum not in GOREV_DURUMLARI:
        raise ApiHatasi(400, "durum-gecersiz", "Durum acik ya da tamamlandi olmalı.")
    d = Depo(b)
    acik = [zaman(d, g["bitis_tarihi"]) for g in d.gorevler if g["durum"] == "acik"]
    secilen = [g for g in d.gorevler if durum is None or g["durum"] == durum]
    return {
        "gorevler": [gorev_satiri(d, g) for g in sorted(secilen, key=gorev_sirasi)],
        "ozet": {
            "gecikti": acik.count("gecikti"),
            "bugun": acik.count("bugun"),
            "sonra": acik.count("sonra"),
        },
    }


def sema_getir(b: Baglam, form: str) -> dict:
    from sales_partner_core.crm import destek
    from sales_partner_core.crm.urun import urun_secenekleri

    d = Depo(b)
    # Fırsat ve aday listesi yalnız destek talebi formunda okunur.
    ek = destek.secenekler(d) if form in ("destek-talep", "destek-talep-duzenle") else {}
    if form == "eposta":
        from sales_partner_core.crm import eposta

        # Kitleler, kartlar ve ürün tanıtımları projenin kendi metninden gelir.
        if not eposta.hazir_metin_var(b.proje):
            raise eposta.metin_yok()
        ek = {"metin_projesi": eposta.metin_projesi(b.proje)}
    sema = form_semasi(form, {**secenekler(d), "urunler": urun_secenekleri(b.proje), **ek}, d.ozel_gruplari)
    if not sema:
        raise kayit_yok()
    return {"tur": form, "sema": sema}


def sorumlu_listesi(b: Baglam) -> dict:
    if not b.personel:
        raise yetki_yok()
    d = Depo(b)
    return {"sorumlular": sorted(d.kisi_rehberi.atanabilenler(), key=lambda s: tr_anahtar(s["ad"]))}


# --- Yazma ---------------------------------------------------------------------


def hareket_yaz(d: Depo, tur: str, kayit: dict, olay: dict) -> str:
    """Kaydın geçmişine bir olay ekler. Olayın kodunu döner. Kayıt o sırada silindiyse 404 verir."""
    ust_kaydi_kilitle(TABLOLAR[tur], kayit["_ad"])
    belge = frappe.get_doc(
        {
            "doctype": "SP CRM Hareket",
            "kayit_turu": tur,
            "belge_turu": TABLOLAR[tur],
            "belge_adi": kayit["_ad"],
            "yapan": d.b.kullanici,
            "tarih": d.bugun,
            **olay,
        }
    )
    # `SP CRM Hareket` iç tablodur. Kullanıcıların bu tabloda izni yoktur.
    # Hedef kayıt depodan gelir. Depo yalnız kullanıcının görebildiği kayıtları taşır.
    belge.insert(ignore_permissions=True)
    return belge.name


def kaydi_kilitle(tablo: str, ad) -> bool:
    """Kaydı kilitler. Kayıt yoksa `False` döner."""
    return bool(frappe.db.sql(f"select name from `tab{tablo}` where name = %s for update", (ad,)))


def ust_kaydi_kilitle(tablo: str, ad) -> None:
    """Kayda bağlı satır eklemeden önce kaydı kilitler. Kayıt o sırada silindiyse 404 verir.

    Silme de aynı kaydı kilitler. Böylece silinen kaydın notu, görevi, teklifi ya da dosyası geride kalmaz.
    """
    if not kaydi_kilitle(tablo, ad):
        raise kayit_yok()


def kilitli_belge(tablo: str, ad: str, surum, ekip_kaydi: bool = False):
    """Kaydı kilitleyerek okur, yazma iznini ve sürümü denetler.

    `ekip_kaydi` doğruysa kayıt, ağ liderinin ekibindeki bir üyenin kaydıdır. Frappe CRM bu kayıtta
    lidere yazma izni vermez. Sözleşme verir. Kapsamı depo kurar: kayıt `Sales Team` üyesinindir.
    Bu durumda Frappe'nin izin denetimi atlanır. Hedefi kullanıcı seçmez, depo görünür kayıtlardan verir.
    Aynı kural adayda, fırsatta, kurumda, görevde, notta, dönüştürmede ve birleştirmede geçerlidir.
    """
    belge = frappe.get_doc(tablo, ad, for_update=True)
    if ekip_kaydi:
        belge.flags.ignore_permissions = True
    else:
        belge.check_permission("write")
    if surum != str(belge.modified):
        raise surum_eski()
    return belge


def ad_bol(ad: str) -> tuple[str, str | None]:
    """Adı ve soyadı ayırır. Son kelime soyaddır."""
    parcalar = ad.split()
    if len(parcalar) < 2:
        return ad, None
    return " ".join(parcalar[:-1]), parcalar[-1]


def eposta_anahtari(adres) -> str:
    """E-posta adresinin karşılaştırma anahtarı. Adres Türkçe kurala göre küçültülmez.

    Türkçe kural "I" harfini "ı" yapar. O zaman `INFO@ornek.test` ile `info@ornek.test` eşleşmez.
    """
    return (adres or "").strip().lower() if isinstance(adres, str) else ""


def kayit_alanlarini_dogrula(d: Depo, form: str, alanlar: dict, sema: dict | None = None) -> tuple[dict | None, str | None]:
    """Kişi ve kurum formunun değerlerini şemayla doğrular. İçe aktarma düzenleme formunun kuralını kullanır.

    `sema` verilirse form yeniden kurulmaz. Binlerce satırlık dosya aynı şemayla doğrulanır.
    """
    return semayla_dogrula(sema or form_semasi(form, secenekler(d), d.ozel_gruplari), nesne(alanlar))


def benzer_kayitlar(d: Depo, alanlar: dict, haric: str | None = None) -> list[dict]:
    """Yeni adaya benzeyen aday ve kişiler. Yalnız kullanıcının görebildiği kayıtlar döner.

    Ad, yalnız kurumla birlikte eşleşir. Kurumu yazılmamış iki adaşın aynı kişi olduğu bilinmez.
    `haric` düzenlenen adayın kodudur. Aday kendisine benzemez.
    """
    eposta = eposta_anahtari(metin(alanlar.get("eposta")))
    telefon = numara_anahtari(metin(alanlar.get("telefon")))
    kurum = sade(metin(alanlar.get("kurum_adi")))
    ad_ve_kurum = f"{sade(metin(alanlar.get('ad')))}|{kurum}" if kurum else None
    if not (eposta or telefon or ad_ve_kurum):
        return []

    def uyar(k: dict) -> bool:
        return bool((eposta and eposta_anahtari(k["eposta"]) == eposta) or (telefon and numara_anahtari(k["telefon"]) == telefon))

    adaylar = [
        {
            "kayit_turu": "aday",
            "kayit_kodu": a["kod"],
            "ad": a["ad"],
            "aciklama": f"{a['kurum_adi']} adlı kurumdan bir aday." if a["kurum_adi"] else "Kurumu yazılmamış bir aday.",
        }
        for a in d.adaylar
        if a["kod"] != haric and (uyar(a) or (ad_ve_kurum and f"{sade(a['ad'])}|{sade(a['kurum_adi'])}" == ad_ve_kurum))
    ]
    kisiler = [
        {"kayit_turu": "kisi", "kayit_kodu": k["kod"], "ad": k["ad"], "aciklama": "Kişiler listesinde kayıtlı."}
        for k in d.kisiler
        if uyar(k)
    ]
    return [*adaylar, *kisiler]


def telefonu_dogrula(telefon: str | None) -> None:
    """Frappe'nin telefon denetimi. Frappe ülke kodu olmayan numarayı kabul etmez."""
    if not telefon:
        return
    try:
        frappe.utils.validate_phone_number_with_country_code(telefon, "mobile_no")
    except frappe.ValidationError:
        # Frappe hatayı ileti kutusuna da yazar. Yanıt bu uygulamanın cümlesidir.
        frappe.clear_messages()
        raise ApiHatasi(400, "alan-gecersiz", "Telefon alanını düzeltin.") from None


def aday_alanlarini_dogrula(d: Depo, gelen, sema: dict | None = None) -> tuple[dict | None, str | None]:
    """Aday formunun değerlerini doğrular. `(alanlar, None)` ya da `(None, hata cümlesi)` döner.

    Aday ekleme ve dosyadan içe aktarma aynı doğrulamayı kullanır.
    Telefonu ayrıca Frappe'nin telefon denetimi inceler. Frappe ülke kodu olmayan numarayı kabul etmez.
    """
    alanlar, mesaj = semayla_dogrula(sema or form_semasi("aday", secenekler(d), d.ozel_gruplari), nesne(gelen))
    if mesaj:
        return None, mesaj
    try:
        telefonu_dogrula(alanlar.get("telefon"))
    except ApiHatasi as hata:
        return None, hata.mesaj
    return alanlar, None


def aday_kurumu_bag_mi() -> bool:
    """Sitede adayın kurumu `CRM Organization` kaydına bağ mı?

    Frappe CRM'de alan düz metindir. Site yöneticisi `Property Setter` ile alanı bağa çevirebilir.
    """
    alan = frappe.get_meta("CRM Lead").get_field("organization")
    return bool(alan) and alan.fieldtype == "Link"


def aday_kurumu(d: Depo, ad: str | None, sahip: str, yer: dict | None = None) -> str | None:
    """Adayın kurum alanına yazılacak değer. Kurum yazılmadıysa alan boş kalır.

    Alan düz metinse ad olduğu gibi yazılır. Alan bağsa kurum kaydı gerekir:
    önce sorumlunun kurumu, sonra kullanıcının görebildiği aynı adlı kurum aranır. İkisi de yoksa kurum açılır.
    """
    if not ad or not aday_kurumu_bag_mi():
        return ad or None
    ayni = [k for k in d.kurumlar if sade(k["ad"]) == sade(ad)]
    ayni.sort(key=lambda k: k["_sahip"] != sahip)
    return ayni[0]["_ad"] if ayni else yeni_kurum(ad, sahip, d.kisi_rehberi.kod(sahip), yer)


def aday_olustur(d: Depo, alanlar: dict, bildir: bool = True, *, sorumlusuz: bool = False):
    """Doğrulanmış alanlardan aday kaydı açar ve geçmişe yazar.

    Ortak kendi adına kaydeder. Yönetim ekibi formda satış temsilcisini seçer. Sorumlu o kişidir.
    Kaydı başkası girdiyse satış temsilcisine bildirim yazılır. Büyük dosya aktarımı `bildir` değerini kapatır
    ve aktarım bitince tek bildirim yazar.
    """
    from sales_partner_core.crm import bildirim, ozel_alan

    sahip = None if sorumlusuz else secilen_temsilci(d, alanlar) or d.b.kullanici
    kaynak = d.frappe_adi(d.kaynak_kayitlari, alanlar["kaynak"])
    durum = d.frappe_adi(d.aday_durum_kayitlari, "yeni")
    if not kaynak or not durum:
        raise eslesme_yok()
    ilk_ad, soyad = ad_bol(alanlar["ad"])
    belge = frappe.get_doc(
        {
            "doctype": "CRM Lead",
            "first_name": ilk_ad,
            "last_name": soyad,
            "organization": aday_kurumu(d, alanlar.get("kurum_adi"), sahip, alanlar),
            "mobile_no": alanlar.get("telefon"),
            "email": alanlar.get("eposta"),
            "source": kaynak,
            "status": durum,
            # Sorumlu satış temsilcisidir. `PATCH sahip_kodu` aynı alanı değiştirir.
            "lead_owner": sahip,
            "sp_ihtiyac": alanlar.get("ihtiyac"),
            "job_title": alanlar.get("unvan"),
            "sp_segment_kaynak": alanlar.get("segment_kaynak"),
            **bolge.frappe_alanlari(alanlar),
            "sp_ozel": ozel_alan.degerleri_sec(d.ozel_alanlar, alanlar),
        }
    )
    if sorumlusuz:
        # Yalnız yönetici planının iç çağrısı. Form alanları bu işareti veremez.
        belge.sp_plan_adayi = 1
        belge.phone = alanlar.get("ikinci_telefon")
        belge.flags.sp_sorumlusuz = True
        belge.flags.mute_email = True
        belge.flags.ignore_notifications = True
        belge.update({alan: alanlar[alan] for alan in segment.SUTUNLAR if alanlar.get(alan)})
    belge.insert()
    hareket_yaz(d, "aday", {"_ad": belge.name}, {"tur": "kayit"})
    if bildir and not sorumlusuz:
        bildirim.bildirim_ekle(
            d.b, sahip, "atama", f"{d.b.ad} “{alanlar['ad']}” adlı adayı sizin adınıza kaydetti.", "aday", belge.sp_kod
        )
    return belge


def aday_ekle(b: Baglam, govde) -> dict:
    yazma_izni(b, "kayit")
    govde = nesne(govde)
    d = Depo(b)
    alanlar, mesaj = aday_alanlarini_dogrula(d, govde.get("alanlar"))
    if mesaj:
        raise ApiHatasi(400, "alan-gecersiz", mesaj)
    if govde.get("mukerrer_onayi") is not True and benzer_kayitlar(d, alanlar):
        raise mukerrer_var()
    belge = aday_olustur(d, alanlar)
    denetim_yaz(
        b, "kayit-ekleme", f"“{alanlar['ad']}” adlı aday kaydını ekledi.", {"kod": belge.sp_kod, "ad": alanlar["ad"]}
    )
    d = Depo(b)
    return aday_ayrintisi(d, bul_ya_da_404(d, "aday", belge.sp_kod))


def genel_durumu_yaz(d: Depo, belge, durum: str, not_: str) -> None:
    """Adayın Frappe CRM masasındaki durumunu yazar. Kayıp adayda Frappe CRM neden ister, `not_` nedenin notudur."""
    belge.status = d.frappe_adi(d.aday_durum_kayitlari, durum)
    if not belge.status:
        raise eslesme_yok()
    belge.lost_reason = belge.lost_notes = None
    if durum == "kayip":
        belge.lost_reason = d.frappe_adi(d.kayip_nedeni_kayitlari, "diger")
        if not belge.lost_reason:
            raise eslesme_yok()
        belge.lost_notes = not_


def aday_guncelle(b: Baglam, kod: str, govde) -> dict:
    yazma_izni(b, "kayit")
    govde = nesne(govde)
    from sales_partner_core.crm import aday_durumu, aday_duzenle, devir

    if govde.get("alanlar") is not None:
        return aday_duzenle.duzenle(b, kod, govde)
    d = Depo(b)

    a = bul_ya_da_404(d, "aday", kod)
    durum = govde.get("durum")
    sahip_kodu = govde.get("sahip_kodu")
    if durum is None and sahip_kodu is None:
        raise ApiHatasi(400, "alan-eksik", "Değişecek bilgiyi gönderin.")
    # Dönüşen aday yalnız dönüştürme ucuyla oluşur. Bu uçtan seçilemez.
    if durum is not None and (not isinstance(durum, str) or durum not in ADAY_DURUM_ADLARI or durum == "donustu"):
        raise ApiHatasi(400, "durum-gecersiz", "Durum yeni, gorusuluyor, uygun ya da kayip olmalı.")
    yeni_sahip = None
    if sahip_kodu is not None:
        yeni_sahip = devir.yeni_sorumlu(d, sahip_kodu)
    if durum is not None and durum != a["durum"] and a["arama"] == "aramayin":
        raise ApiHatasi(409, "aramayin", "Bu müşteri aranmak istemiyor. Önce Arama durumunu değiştirin.")
    belge = kilitli_belge("CRM Lead", a["_ad"], govde.get("surum"), d.kisi_rehberi.ekip_kaydi(a["_sahip"]))
    olaylar = []
    denetimler: list[tuple[str, list[dict]]] = []
    if isinstance(durum, str) and durum != a["durum"]:
        if a["durum"] == "donustu":
            raise ApiHatasi(409, "durum-uygun-degil", "Fırsata dönüşen adayın durumu değişmez.")
        genel_durumu_yaz(d, belge, durum, KAYIP_NEDENI_ADLARI["diger"])
        # Durum grupları genel duruma uyar. Eski grup değerleri kayıtta kalmaz.
        gruplar = {**dict.fromkeys(durum_gruplari.ELLE_SECILENLER), **durum_gruplari.ESKI_DURUMDAN[durum], "neden": None}
        for ad, deger in gruplar.items():
            belge.set(f"sp_{ad}", deger)
        belge.flags.sp_durum_yazilir = True
        aday_durumu.eski_gorevleri_kapat(d, a, kapandi=durum == "kayip")
        olaylar.append({"tur": "durum", "ek": ADAY_DURUM_ADLARI[durum]})
        farklar = fark("Adayın durumu", ADAY_DURUM_ADLARI[a["durum"]], ADAY_DURUM_ADLARI[durum])
        # Kayıtta yazmayan grubun değeri hesaplanır: `durum_gruplari.coz`.
        farklar += aday_durumu.durum_farklari(b.proje, a, durum_gruplari.coz(b.proje, durum, {**gruplar, "konu": a["konu"]}))
        denetimler.append((f"“{a['ad']}” adlı adayın durumunu “{ADAY_DURUM_ADLARI[durum]}” yaptı.", farklar))
    if yeni_sahip and yeni_sahip != a["_sahip"]:
        belge.lead_owner = yeni_sahip
        olaylar.append({"tur": "atama", "ek": d.kisi_rehberi.ad(yeni_sahip)})
        ne = f"“{a['ad']}” adlı adayı {d.kisi_rehberi.ad(yeni_sahip)} adlı sorumluya atadı."
        denetimler.append((ne, devir.sorumlu_farki(d, a["_sahip"], yeni_sahip)))
    if olaylar:
        belge.save()
        for olay in olaylar:
            hareket_yaz(d, "aday", a, olay)
        for cumle, farklar in denetimler:
            denetim_yaz(b, "kayit-degisikligi", cumle, a, degisiklikler=farklar)
    if yeni_sahip and yeni_sahip != a["_sahip"]:
        from sales_partner_core.crm import bildirim, kayit_kisileri

        kayit_kisileri.sorumluyu_degistir(a, yeni_sahip)
        bildirim.bildirim_ekle(b, yeni_sahip, "atama", f"{b.ad} “{a['ad']}” adlı adayı size atadı.", "aday", a["kod"])
    if frappe.flags.sp_toplu_islem:
        # Toplu işlem ayrıntıyı kullanmaz. Okuma atlanır.
        return {}
    d = Depo(b)
    return aday_ayrintisi(d, bul_ya_da_404(d, "aday", kod))


def aday_donustur(b: Baglam, kod: str, govde) -> dict:
    """Adayı fırsata dönüştürür. İşi Frappe CRM'in kendi dönüştürme işlevi yapar.

    Fırsat bir kuruma bağlıdır. Adayın kurumu yoksa form kurumu sorar ve kurum adaya da yazılır.
    """
    from crm.fcrm.doctype.crm_lead.crm_lead import convert_to_deal

    yazma_izni(b, "firsat")
    govde = nesne(govde)
    d = Depo(b)
    a = bul_ya_da_404(d, "aday", kod)
    if a["durum"] in ("donustu", "kayip") or a["arama"] == "aramayin":
        raise ApiHatasi(409, "durum-uygun-degil", "Bu aday fırsata dönüştürülemez.")
    alanlar = formu_dogrula(d, "donusum" if a["kurum_adi"] else "donusum-kurumsuz", govde.get("alanlar"))
    belge = kilitli_belge("CRM Lead", a["_ad"], govde.get("surum"), d.kisi_rehberi.ekip_kaydi(a["_sahip"]))
    if not a["kurum_adi"]:
        a = {**a, "kurum_adi": aday_kurumu(d, alanlar["kurum_adi"], a["_sahip"], a)}
        belge.organization = a["kurum_adi"]
        belge.save()
    ilk_asama = d.asama_haritasi["gorusme"]["_ad"]
    if not ilk_asama:
        raise eslesme_yok()

    # Aynı adlı kurum varsa o kurum kullanılır. Yoksa yeni kurum açılır.
    kurum_adi = None
    if a["kurum_adi"] and aday_kurumu_bag_mi():
        # Aday zaten bir kurum kaydına bağlıdır. Fırsat aynı kurumu kullanır.
        kurum_adi = a["kurum_adi"]
    elif a["kurum_adi"]:
        ayni = next(
            (k for k in d.kurumlar if k["_sahip"] == a["_sahip"] and sade(k["ad"]) == sade(a["kurum_adi"])), None
        )
        kurum_adi = ayni["_ad"] if ayni else yeni_kurum(a["kurum_adi"], a["_sahip"], d.kisi_rehberi.kod(a["_sahip"]), a)
    firsat_adi = convert_to_deal(
        lead=a["_ad"],
        # Frappe CRM dönüştürmeden önce adaydaki yazma iznine kendisi de bakar.
        # Ağ lideri ekibindeki üyenin adayını dönüştürebilir. Bu durumda belge izin bayrağını taşır
        # ve Frappe CRM kendi denetimini atlar. Gerekçe `kilitli_belge` açıklamasındadır.
        # Olağan kayıtta bayrak yoktur. Frappe CRM izni yine denetler.
        doc=belge,
        existing_contact=donusum_kisisi(d, a, belge, kurum_adi),
        existing_organization=kurum_adi,
        deal={
            # Adayın kodu fırsata kopyalanmaz. Fırsat kendi kodunu alır.
            "sp_kod": None,
            "sp_ad": alanlar["firsat_adi"],
            "sp_ihtiyac": a["ihtiyac"],
            "deal_value": alanlar["tutar"],
            "expected_closure_date": alanlar.get("beklenen_kapanis"),
            "deal_owner": a["_sahip"],
            "status": ilk_asama,
        },
    )
    # Frappe CRM 1.83 adayın eski atamalarını da fırsata taşır ve son atananı fırsatın sahibi yapar.
    # Aday sonradan başka temsilciye verildiyse fırsat eski temsilciye geçer ve hakediş yanlış kişiye yazılır.
    # Bu yüzden sahip dönüştürmeden sonra yeniden yazılır.
    if frappe.db.get_value("CRM Deal", firsat_adi, "deal_owner") != a["_sahip"]:
        frappe.db.set_value("CRM Deal", firsat_adi, "deal_owner", a["_sahip"], update_modified=False)
    firsat = frappe.get_doc("CRM Deal", firsat_adi)
    kisi_adi = firsat.contacts[0].contact if firsat.contacts else None
    if kisi_adi:
        sorumlu_yaz("Contact", kisi_adi, a["_sahip"])
    from sales_partner_core.crm import ekler, kayit_kisileri

    kayit_kisileri.firsata_tasi(a, firsat, firsat.organization)
    # Kartvizitin fotoğrafı adayla kalır ve yeni kayıtlarda da açılır.
    ekler.kartlari_bagla(a, firsat_adi, kisi_adi, firsat.organization)
    d = Depo(b)
    hareket_yaz(d, "aday", bul_ya_da_404(d, "aday", kod), {"tur": "donusum"})
    farklar = fark("Adayın durumu", ADAY_DURUM_ADLARI[a["durum"]], ADAY_DURUM_ADLARI["donustu"])
    denetim_yaz(b, "kayit-degisikligi", f"“{a['ad']}” adlı adayı fırsata dönüştürdü.", a, degisiklikler=farklar)
    hareket_yaz(d, "firsat", bul_ya_da_404(d, "firsat", firsat.sp_kod), {"tur": "kayit"})
    return {
        "firsat_kodu": firsat.sp_kod,
        "kisi_kodu": frappe.db.get_value("Contact", kisi_adi, "sp_kod") if kisi_adi else None,
        "kurum_kodu": frappe.db.get_value("CRM Organization", firsat.organization, "sp_kod")
        if firsat.organization
        else None,
    }


def donusum_kisisi(d: Depo, a: dict, aday, kurum_adi: str | None) -> str | None:
    """Fırsata bağlanacak kişinin kayıt adını döner. Kişiyi Frappe CRM açacaksa `None` döner.

    Frappe CRM aynı e-postayı ya da telefonu bütün sitede arar. Bulduğu kişiyi bağlar ve bilgilerini adaya
    kopyalar. O kişi başka projenin ya da başka sorumlunun olabilir. Bu yüzden yalnız aynı sorumlunun kişisi
    kullanılır. Kurum da aynı kuralla seçilir. Adres başkasında kayıtlıysa sorumluya kendi kişisi açılır.
    """
    # Açık fırsatı olan kurum ve kişi silinmez. Kilit, fırsat açılırken silinmelerini önler.
    if kurum_adi:
        ust_kaydi_kilitle("CRM Organization", kurum_adi)
    eposta = eposta_anahtari(a["eposta"])
    telefonlar = {sade(t) for t in (aday.mobile_no, aday.phone) if t}
    kisiler = [k for k in d.kisiler if k["_sahip"] == a["_sahip"]]
    kendi = next((k for k in kisiler if eposta and eposta_anahtari(k["eposta"]) == eposta), None) or next(
        (k for k in kisiler if k["telefon"] and sade(k["telefon"]) in telefonlar), None
    )
    if kendi:
        ust_kaydi_kilitle("Contact", kendi["_ad"])
        return kendi["_ad"]
    if not aday.contact_exists(throw=False):
        return None
    kisi = frappe.new_doc("Contact")
    kisi.update(
        {
            "first_name": aday.first_name or aday.lead_name,
            "last_name": aday.last_name,
            "salutation": aday.salutation,
            "gender": aday.gender,
            "designation": segment.gorunen_unvan(aday),
            **{a: aday.get(a) for a in segment_sutunlari.mevcut("Contact", (*segment.SUTUNLAR, *bolge.ALANLAR.values()))},
            "company_name": kurum_adi or aday.organization,
            "image": aday.image or "",
            "sp_sahip": a["_sahip"],
        }
    )
    if aday.email:
        kisi.append("email_ids", {"email_id": aday.email, "is_primary": 1})
    if aday.phone:
        kisi.append("phone_nos", {"phone": aday.phone, "is_primary_phone": 1})
    if aday.mobile_no:
        kisi.append("phone_nos", {"phone": aday.mobile_no, "is_primary_mobile_no": 1})
    # Adayı dönüştürme izni yukarıda denetlendi. Frappe CRM de kişiyi aynı biçimde ekler.
    kisi.insert(ignore_permissions=True)
    return kisi.name


def sorumlu_ekli_ad(ad: str, sahip_kodu: str) -> str:
    """Kurum adının sorumlu kodu eklenmiş hâli. Ad başka bir sorumlunun kurumunda varsa bu hâl kullanılır."""
    return f"{ad} ({sahip_kodu})"


def tekil_kurum_adi(ad: str, simdiki: str, sahip_kodu: str) -> str | None:
    """Kurumun yeni kayıt adını döner. Ad değişmiyorsa `None` döner.

    Frappe CRM'de kurum adı kaydın adıdır ve site genelinde tekildir.
    Ad başka bir kurumda varsa ada sorumlunun kodu eklenir. Yeni kurum da aynı kuralla açılır.
    O ad da doluysa değişiklik yapılmaz.
    """
    for aday in (ad, sorumlu_ekli_ad(ad, sahip_kodu)):
        if aday == simdiki:
            return None
        # Veritabanı adı büyük harf ve aksan ayırmadan karşılaştırır. Bulunan kayıt bu kurumun kendisi olabilir.
        if frappe.db.exists("CRM Organization", aday) in (None, simdiki):
            return aday
    raise ApiHatasi(400, "alan-gecersiz", "Bu adla bir kurumunuz zaten var. Başka bir ad yazın.")


def yeni_kurum(ad: str, sahip: str, sahip_kodu: str, yer: dict | None = None) -> str:
    """Sorumlunun yeni kurumunu açar. Frappe CRM'de kurum adı tekildir.

    `yer` adayın bölgesidir ve yalnız yeni açılan kuruma yazılır. Var olan kurumun bölgesi değişmez.

    Aynı ad başka bir sorumlunun kurumunda varsa yeni kurumun adına sorumlunun kodu eklenir.
    """
    if frappe.db.exists("CRM Organization", ad):
        ad = sorumlu_ekli_ad(ad, sahip_kodu)
    var = frappe.db.get_value("CRM Organization", ad, ["sp_sahip", "owner"], as_dict=True)
    if var:
        # Kod eklenmiş ad da başka bir sorumlunun olabilir. Kayıt onun kurumuna bağlanmaz.
        if (var.sp_sahip or var.owner) != sahip:
            raise ApiHatasi(409, "kurum-adi-dolu", "Bu kurum adı kullanılıyor. Kurum adını değiştirin.")
        return ad
    belge = frappe.get_doc({"doctype": "CRM Organization", "organization_name": ad, "sp_sahip": sahip, **bolge.frappe_alanlari(yer or {})})
    belge.insert()
    return belge.name


def sorumlu_yaz(tablo: str, ad: str, sahip: str) -> None:
    """Sorumlusu boş olan kişiye sorumlu yazar. Dolu sorumluyu değiştirmez."""
    belge = frappe.get_doc(tablo, ad)
    if not belge.get("sp_sahip"):
        belge.sp_sahip = sahip
        belge.save()


def kurum_guncelle(b: Baglam, kod: str, govde) -> dict:
    """Kurumun üst kurumunu ya da bilgilerini değiştirir. Gövde `ust_kurum_kodu`, `alanlar` ya da ikisini taşır.

    Boş `ust_kurum_kodu` bağı kaldırır. `alanlar` "kurum-duzenle" şemasına uyar ve özel alanları da taşır.
    `sahip_kodu` kurumu başka temsilciye geçirir ve tek başına gelir.
    """
    from sales_partner_core.crm import devir, ozel_alan

    yazma_izni(b, "kayit")
    govde = nesne(govde)
    if govde.get("sahip_kodu") is not None:
        devir.devret(b, "kurum", kod, govde)
        # Toplu işlem ayrıntıyı kullanmaz. Okuma atlanır.
        return {} if frappe.flags.sp_toplu_islem else kurum_getir(b, kod)
    d = Depo(b)
    k = bul_ya_da_404(d, "kurum", kod)
    ust_var = "ust_kurum_kodu" in govde
    if not ust_var and govde.get("alanlar") is None:
        raise ApiHatasi(400, "alan-eksik", "Değişecek bilgiyi gönderin.")
    ust_kodu = govde.get("ust_kurum_kodu")
    ust = None
    if ust_var:
        secim_hatasi = ApiHatasi(400, "alan-gecersiz", "Üst kurumu listeden seçin.")
        if ust_kodu is not None and not isinstance(ust_kodu, str):
            raise secim_hatasi
        if ust_kodu == k["kod"]:
            raise ApiHatasi(400, "alan-gecersiz", "Kurum kendisine bağlanamaz.")
        ust = d.bul("kurum", ust_kodu) if ust_kodu is not None else None
        if ust_kodu is not None and not ust:
            raise secim_hatasi
    alanlar = formu_dogrula(d, "kurum-duzenle", govde["alanlar"]) if govde.get("alanlar") is not None else None
    belge = kilitli_belge("CRM Organization", k["_ad"], govde.get("surum"), d.kisi_rehberi.ekip_kaydi(k["_sahip"]))
    # Üst kurum bu kurumun altındaysa bağ döngü kurar.
    if ust and ust_zincirinde_mi(d, ust["_ad"], k["_ad"]):
        raise ApiHatasi(409, "dongu", "Bu seçim kurumları döngüye sokar. Başka bir üst kurum seçin.")
    degisti = False
    if ust_var:
        yeni_ust = ust["_ad"] if ust else None
        if (belge.get("sp_ust_kurum") or None) != yeni_ust:
            belge.sp_ust_kurum = yeni_ust
            degisti = True
    if alanlar:
        sektoru_ac(alanlar["sektor"])
        yeni_ad = tekil_kurum_adi(alanlar["ad"], belge.name, d.kisi_rehberi.kod(k["_sahip"]))
        belge.industry = alanlar["sektor"]
        belge.update(bolge.frappe_alanlari(alanlar))
        belge.sp_ozel = ozel_alan.degerleri_birlestir(d.ozel_gruplari["kurum"], alanlar, k["_ozel"])
        degisti = True
    if degisti:
        belge.save()
    if alanlar and yeni_ad:
        from frappe.model.rename_doc import rename_doc

        # Kurumun adı Frappe'de kaydın adıdır. Ad, Frappe'nin yeniden adlandırma işleviyle değişir.
        # İşlev kuruma bağlı fırsatları, kişileri ve geçmişi de yeni ada taşır. Yazma izni yukarıda denetlendi.
        # Ağ lideri ekibindeki üyenin kurumunu değiştirir. İzin kuralı `kilitli_belge` ile aynıdır.
        ekip = bool(belge.flags.ignore_permissions)
        eski_ad = belge.name
        rename_doc(
            "CRM Organization", eski_ad, yeni_ad, show_alert=False, ignore_permissions=ekip, rebuild_search=False
        )
        # Kişinin kurumu `Contact.company_name` alanındadır. Alan bağ değil düz metindir, Frappe onu taşımaz.
        # Sistem işi: kurumun bütün kişileri taşınır. Başka sorumlunun kişisi de aynı kuruma bağlı olabilir.
        frappe.db.set_value("Contact", {"company_name": eski_ad}, "company_name", yeni_ad, update_modified=False)
    if ust_var:
        baslik = form_semasi("kurum-ust", {})["properties"]["ust_kurum_kodu"]["title"]
        farklar = fark(baslik, denetimdeki_kurum(d, k["_ust"]), ust["ad"] if ust else None)
        denetim_yaz(b, "kayit-degisikligi", f"“{k['ad']}” adlı kurumun üst kurumunu değiştirdi.", k, degisiklikler=farklar)
    if alanlar:
        yeni = {"kod": k["kod"], "ad": alanlar["ad"]}
        eski = eski_form("kurum-duzenle", k, k["_ozel"], sektor=k["_sektor"], sehir=k["_sehir"])
        farklar = form_farklari(form_semasi("kurum-duzenle", {}, d.ozel_gruplari)["properties"], eski, alanlar)
        denetim_yaz(b, "kayit-degisikligi", f"“{alanlar['ad']}” adlı kurumun bilgilerini değiştirdi.", yeni, degisiklikler=farklar)
    d = Depo(b)
    return kurum_ayrintisi(d, bul_ya_da_404(d, "kurum", kod))


def kisi_guncelle(b: Baglam, kod: str, govde) -> dict:
    """Kişinin bilgilerini değiştirir. `alanlar` "kisi-duzenle" şemasına uyar ve özel alanları da taşır.

    Form bütün alanlarıyla gelir. Gönderilmeyen unvan, telefon ve e-posta boşalır.
    Kurum yalnız `kurum_kodu` gönderilirse değişir. Boş değer kurumu kaldırır. Böylece kurumu sormayan
    eski ekran kişinin kurumunu silmez. `sahip_kodu` kişiyi başka temsilciye geçirir ve tek başına gelir.
    """
    from sales_partner_core.crm import devir, ozel_alan

    yazma_izni(b, "kayit")
    govde = nesne(govde)
    if govde.get("sahip_kodu") is not None:
        devir.devret(b, "kisi", kod, govde)
        # Toplu işlem ayrıntıyı kullanmaz. Okuma atlanır.
        return {} if frappe.flags.sp_toplu_islem else kisi_getir(b, kod)
    d = Depo(b)
    k = bul_ya_da_404(d, "kisi", kod)
    if govde.get("alanlar") is None:
        raise ApiHatasi(400, "alan-eksik", "Değişecek bilgiyi gönderin.")
    alanlar = formu_dogrula(d, "kisi-duzenle", govde["alanlar"])
    belge = kilitli_belge("Contact", k["_ad"], govde.get("surum"), d.kisi_rehberi.ekip_kaydi(k["_sahip"]))
    kisi_bilgilerini_yaz(belge, {alan: alanlar.get(alan) for alan in ("ad", "unvan", "eposta", "telefon")})
    kurum_kodu = alanlar.get("kurum_kodu")
    eski_kurum = yeni_kurum = None
    if "kurum_kodu" in nesne(govde["alanlar"]) and kurum_kodu != (k["kurum_kodu"] or None):
        kurum = d.bul("kurum", kurum_kodu) if kurum_kodu else None
        eski_kurum, yeni_kurum = denetimdeki_kurum(d, belge.company_name), kurum and kurum["ad"]
        belge.company_name = kurum and kurum["_ad"]
    belge.sp_ozel = ozel_alan.degerleri_birlestir(d.ozel_gruplari["kisi"], alanlar, k["_ozel"])
    belge.save()
    yeni = {"kod": k["kod"], "ad": alanlar["ad"]}
    farklar = form_farklari(
        form_semasi("kisi-duzenle", {}, d.ozel_gruplari)["properties"],
        eski_form("kisi-duzenle", k, k["_ozel"], kurum_kodu=eski_kurum),
        {**alanlar, "kurum_kodu": yeni_kurum},
    )
    denetim_yaz(b, "kayit-degisikligi", f"“{alanlar['ad']}” adlı kişinin bilgilerini değiştirdi.", yeni, degisiklikler=farklar)
    return kisi_getir(b, kod)


def kisi_bilgilerini_yaz(belge, alanlar: dict) -> None:
    """Verilen bilgileri `Contact` kaydına yazar. Sözlükte olmayan bilgi değişmez."""
    if "ad" in alanlar:
        belge.first_name, belge.last_name = ad_bol(alanlar["ad"])
        # Ekrandaki ad ilk adı ve soyadı gösterir. İkinci ad kalırsa ad iki kez yazılır.
        belge.middle_name = None
    if "unvan" in alanlar:
        belge.designation = alanlar["unvan"]
    if "eposta" in alanlar:
        # Frappe kişinin e-postasını ve telefonunu alt tabloda tutar. Birincil satır değişir, öteki satırlar kalır.
        _birincil_satiri_yaz(belge, "email_ids", "email_id", ("is_primary",), alanlar["eposta"])
    if "telefon" in alanlar:
        # Ekranda cep telefonu, o yoksa sabit telefon yazar. Yalnız ekranda yazan satır değişir.
        cep_var = any(satir.get("is_primary_mobile_no") for satir in belge.get("phone_nos"))
        sabit_var = any(satir.get("is_primary_phone") for satir in belge.get("phone_nos"))
        isaret = "is_primary_phone" if sabit_var and not cep_var else "is_primary_mobile_no"
        _birincil_satiri_yaz(belge, "phone_nos", "phone", (isaret,), alanlar["telefon"])


def _birincil_satiri_yaz(belge, tablo: str, alan: str, isaretler: tuple[str, ...], deger: str | None) -> None:
    """Kişinin birincil e-posta ya da telefon satırını değiştirir. Değer boşsa birincil satır silinir."""
    kalan = [satir for satir in belge.get(tablo) if not any(satir.get(isaret) for isaret in isaretler)]
    belge.set(tablo, kalan)
    if deger:
        belge.append(tablo, {alan: deger, isaretler[0]: 1})


def sektoru_ac(ad: str) -> None:
    """Sektör tabloda yoksa açar."""
    if not frappe.db.exists("CRM Industry", ad):
        # Sistem işi: kullanıcının sektör tablosunda ekleme izni olmayabilir. Ad şemadan geçti.
        frappe.get_doc({"doctype": "CRM Industry", "industry": ad}).insert(ignore_permissions=True)


def firsat_ekle(b: Baglam, govde) -> dict:
    from sales_partner_core.crm import ozel_alan

    yazma_izni(b, "firsat")
    govde = nesne(govde)
    d = Depo(b)
    alanlar = formu_dogrula(d, "firsat", govde.get("alanlar"))
    kurum = d.bul("kurum", alanlar["kurum_kodu"])
    if not kurum:
        raise ApiHatasi(400, "kurum-gecersiz", "Kurumu listeden seçin.")
    kisi = d.bul("kisi", alanlar.get("kisi_kodu"))
    ilk_asama = d.asama_haritasi["gorusme"]["_ad"]
    if not ilk_asama:
        raise eslesme_yok()
    # Açık fırsatı olan kurum ve kişi silinmez. Kilit, fırsat açılırken silinmelerini önler.
    ust_kaydi_kilitle(TABLOLAR["kurum"], kurum["_ad"])
    if kisi:
        ust_kaydi_kilitle(TABLOLAR["kisi"], kisi["_ad"])
    belge = frappe.get_doc(
        {
            "doctype": "CRM Deal",
            "organization": kurum["_ad"],
            "contacts": [{"contact": kisi["_ad"], "is_primary": 1}] if kisi else [],
            "deal_value": alanlar["tutar"],
            "expected_closure_date": alanlar.get("beklenen_kapanis"),
            # Yönetim ekibi satış temsilcisini seçebilir. Seçmezse sorumlu kurumun sorumlusudur.
            "deal_owner": (secilen_temsilci(d, alanlar) or kurum["_sahip"]) if b.personel else b.kullanici,
            "status": ilk_asama,
            "sp_ad": alanlar["ad"],
            "sp_ihtiyac": alanlar.get("ihtiyac"),
            "sp_ozel": ozel_alan.degerleri_sec(d.ozel_gruplari["firsat"], alanlar),
        }
    )
    belge.insert()
    d = Depo(b)
    hareket_yaz(d, "firsat", bul_ya_da_404(d, "firsat", belge.sp_kod), {"tur": "kayit"})
    denetim_yaz(
        b, "kayit-ekleme", f"“{alanlar['ad']}” adlı fırsat kaydını ekledi.", {"kod": belge.sp_kod, "ad": alanlar["ad"]}
    )
    d = Depo(b)
    return firsat_ayrintisi(d, bul_ya_da_404(d, "firsat", belge.sp_kod))


def _firsatin_kurum_engeli(f: dict) -> str | None:
    """Fırsatın kurumunun neden değişmediği. Değişebiliyorsa `None` döner."""
    if f["asama"] == "kazanildi" or frappe.db.exists("SP HK Musteri", {"firsat": f["_ad"]}):
        return "Kazanılan satışın hakedişi bu kuruma yazıldığı için fırsatın kurumu değişmez."
    if _teklif_gitti(frappe.get_all("SP CRM Teklif", filters={"firsat": f["_ad"]}, fields=["name", "durum"], limit=0)):
        return TEKLIF_GITTI
    return None


TEKLIF_GITTI = "Müşteriye giden teklifte bu kurumun adı yazdığı için fırsatın kurumu değişmez."


def _teklif_gitti(teklifler: list, kilitle: bool = False) -> bool:
    """Müşteri bu tekliflerden birini gördü mü? Kilitli okuma başka isteğin az önce yazdığını da görür.

    Satırı başka iş tutuyorsa beklenmez, istek 409 `kayit-mesgul` alır. O iş e-postayı şu anda gönderiyor olabilir.
    """
    # Sistem işi: teklif belgesi kurumun adını fırsattan okur. Müşterinin gördüğü belge sonradan değişmemelidir.
    adlar = [t.name for t in teklifler]
    if any(t.durum != "taslak" for t in teklifler):
        return True
    return bool(adlar) and any(
        frappe.db.get_values(tablo, {"teklif": ("in", adlar), **ek}, "name", for_update=kilitle, wait=not kilitle, order_by=None)
        for tablo, ek in (("SP CRM Teklif Baglantisi", {}), ("SP Eposta Gonderimi", {"durum": ("!=", "hata")}))
    )


def _teklifleri_yenile(f: dict) -> None:
    """Fırsatın taslaklarını kilitler ve sürümlerini değiştirir.

    Teklif belgesi kurumun ve kişinin adını fırsattan okur. O sırada belge hazırlayan istek eski adı yazmasın diye
    sürüm değişir: `teklif_baglantisi.teklifi_kilitle` o isteğe 409 verir.
    """
    teklifler = frappe.db.get_values("SP CRM Teklif", {"firsat": f["_ad"]}, ["name", "durum"], as_dict=True, for_update=True, order_by=None)
    if _teklif_gitti(teklifler, kilitle=True):
        raise ApiHatasi(409, "kurum-degismez", TEKLIF_GITTI)
    for t in teklifler:
        frappe.db.set_value("SP CRM Teklif", t.name, "firsat", f["_ad"])


def _firsat_baglari(d: Depo, f: dict, alanlar: dict) -> dict[str, dict | None]:
    """Fırsatın değişen kurumu ve kişisi. Değişemeyen alanın nedenini 409 ile söyler."""
    yeni: dict[str, dict | None] = {}
    for tur, alan, eski in (("kurum", "kurum_kodu", f["_kurum"]), ("kisi", "kisi_kodu", f["_kisi"])):
        if alan not in alanlar:
            continue
        if eski and not d.bul(tur, f[alan]):
            raise bag_gorunmuyor()
        yeni[tur] = d.bul(tur, alanlar[alan]) if alanlar[alan] else None
    if "kurum" in yeni:
        if not yeni["kurum"]:
            raise ApiHatasi(400, "alan-gecersiz", "Kurum alanını doldurun.")
        if engel := _firsatin_kurum_engeli(f):
            raise ApiHatasi(409, "kurum-degismez", engel)
    return yeni


def _gorusulen_kisiyi_yaz(belge, eski: str | None, yeni: str | None) -> str | None:
    """Fırsatın birincil kişisini değiştirir ve yeni birincil kişiyi döner. Fırsattaki öteki kişiler kalır.

    Kişi kaldırılırsa sıradaki kişi görüşülen kişi olur.

    Yeni kişi fırsatta zaten varsa yalnız birincil kişi değişir ve kimse çıkmaz.
    """
    satirlar = belge.get("contacts")
    if yeni not in {s.contact for s in satirlar}:
        belge.set("contacts", [s for s in satirlar if s.contact != eski])
        if yeni:
            belge.append("contacts", {"contact": yeni})
    ana = yeni or next((s.contact for s in belge.get("contacts")), None)
    for s in belge.get("contacts"):
        s.is_primary = int(s.contact == ana)
    if belge.get("contact") and belge.contact == eski:
        belge.contact = ana
    return ana


def firsat_guncelle(b: Baglam, kod: str, govde) -> dict:
    """Fırsatın aşamasını, bilgilerini ya da satış temsilcisini değiştirir.

    `alanlar` "firsat-duzenle" şemasına uyar ve bütün alanlarıyla gelir. Gelmeyen kişi kaldırılır.
    Ad gelmediyse istek eski ekrandandır. O ekran adı, kurumu ve kişiyi bilmez: bu üç bilgi değişmez.
    """
    from sales_partner_core.crm import devir

    yazma_izni(b, "firsat")
    govde = nesne(govde)
    if govde.get("sahip_kodu") is not None:
        devir.devret(b, "firsat", kod, govde)
        # Toplu işlem ayrıntıyı kullanmaz. Okuma atlanır.
        return {} if frappe.flags.sp_toplu_islem else firsat_getir(b, kod)
    d = Depo(b)
    f = bul_ya_da_404(d, "firsat", kod)
    asama = None
    if govde.get("asama") is not None:
        asama = d.asama_haritasi.get(govde["asama"]) if isinstance(govde["asama"], str) else None
        if not asama:
            raise ApiHatasi(400, "asama-gecersiz", "Aşama listedeki aşamalardan biri olmalı.")
    neden = govde.get("kayip_nedeni")
    if asama and asama["kod"] == "kaybedildi" and (not isinstance(neden, str) or neden not in KAYIP_NEDENI_ADLARI):
        raise ApiHatasi(400, "kayip-nedeni-gerekli", "Kayıp nedenini seçin.")
    alanlar = None
    if govde.get("alanlar") is not None:
        sema = form_semasi("firsat-duzenle", secenekler(d), d.ozel_gruplari)
        gelen = nesne(govde["alanlar"])
        tam = "ad" in gelen
        if not tam:
            sema["required"].remove("ad")
        alanlar = duzenleme_formu(sema, gelen, _firsat_bag_kodlari(d, f), tam)
    if asama is None and alanlar is None:
        raise ApiHatasi(400, "alan-eksik", "Değişecek bilgiyi gönderin.")
    baglar = _firsat_baglari(d, f, alanlar or {})
    belge = kilitli_belge("CRM Deal", f["_ad"], govde.get("surum"), d.kisi_rehberi.ekip_kaydi(f["_sahip"]))
    degisti = False
    yeniler: list[str] = []
    # Bağlı kurumun ve kişinin değişen adları. Değişmeyen bağ burada yoktur.
    bag_adlari: dict[str, tuple] = {}
    asama_degisti = bool(asama and asama["kod"] != f["asama"])
    if asama_degisti:
        if not asama["_ad"]:
            raise eslesme_yok()
        belge.status = asama["_ad"]
        if asama["kod"] == "kaybedildi":
            belge.lost_reason = d.frappe_adi(d.kayip_nedeni_kayitlari, neden)
            if not belge.lost_reason:
                raise eslesme_yok()
            # Frappe CRM "Other" nedeninde açıklama ister.
            belge.lost_notes = KAYIP_NEDENI_ADLARI[neden]
        else:
            belge.lost_reason = None
            belge.lost_notes = None
        degisti = True
    if alanlar:
        from sales_partner_core.crm import ozel_alan

        if alanlar.get("ad", f["ad"]) != f["ad"]:
            belge.sp_ad = alanlar["ad"]
            yeniler.append(f"adı “{alanlar['ad']}”")
        if "kurum" in baglar:
            _teklifleri_yenile(f)
        # Bağlanan kayıt bu sırada silinemez. Kilit sırası her yerde aynıdır: fırsat, kurum, kişi.
        for tur, bagli in baglar.items():
            if bagli:
                ust_kaydi_kilitle(TABLOLAR[tur], bagli["_ad"])
        if "kurum" in baglar:
            belge.organization = baglar["kurum"]["_ad"]
            yeniler.append(f"kurumu “{baglar['kurum']['ad']}”")
            bag_adlari["kurum_kodu"] = (gorunen_ad(d, "kurum", f["kurum_kodu"]), baglar["kurum"]["ad"])
        if "kisi" in baglar:
            ana = _gorusulen_kisiyi_yaz(belge, f["_kisi"], baglar["kisi"]["_ad"] if baglar["kisi"] else None)
            ana_adi = frappe.db.get_value("Contact", ana, "full_name") if ana else None
            yeniler.append(f"görüşülen kişisi “{ana_adi or ana}”" if ana else "görüşülen kişisi boş")
            bag_adlari["kisi_kodu"] = (gorunen_ad(d, "kisi", f["kisi_kodu"]), ana_adi or ana)
        belge.deal_value = alanlar["tutar"]
        belge.expected_closure_date = alanlar.get("beklenen_kapanis")
        belge.sp_ihtiyac = alanlar.get("ihtiyac")
        belge.sp_ozel = ozel_alan.degerleri_birlestir(d.ozel_gruplari["firsat"], alanlar, f["_ozel"])
        degisti = True
    if degisti:
        belge.save()
    if asama_degisti:
        hareket_yaz(d, "firsat", f, {"tur": "durum", "ek": asama["ad"], "asama": 1})
        farklar = fark("Aşama", d.asama_haritasi[f["asama"]]["ad"], asama["ad"])
        yeni_neden = neden if asama["kod"] == "kaybedildi" else None
        farklar += form_farklari(form_semasi("kayip", {})["properties"], f, {"kayip_nedeni": yeni_neden})
        denetim_yaz(b, "kayit-degisikligi", f"“{f['ad']}” adlı fırsatı “{asama['ad']}” aşamasına taşıdı.", f, degisiklikler=farklar)
    if alanlar:
        ek = f" Fırsatın yeni bilgileri: {', '.join(yeniler)}." if yeniler else ""
        eskiler, yeni = ({alan: adlar[i] for alan, adlar in bag_adlari.items()} for i in (0, 1))
        farklar = form_farklari(
            form_semasi("firsat-duzenle", {}, d.ozel_gruplari)["properties"],
            eski_form("firsat-duzenle", f, f["_ozel"], **{"kurum_kodu": None, "kisi_kodu": None, **eskiler}),
            {"ad": f["ad"], **alanlar, "kurum_kodu": None, "kisi_kodu": None, **yeni},
        )
        denetim_yaz(b, "kayit-degisikligi", f"“{f['ad']}” adlı fırsatın bilgilerini değiştirdi.{ek}", f, degisiklikler=farklar)
    if frappe.flags.sp_toplu_islem:
        # Toplu işlem ayrıntıyı kullanmaz. Okuma atlanır.
        return {}
    d = Depo(b)
    return firsat_ayrintisi(d, bul_ya_da_404(d, "firsat", kod))


def gorev_ekle(b: Baglam, govde) -> dict:
    yazma_izni(b, "kayit")
    govde = nesne(govde)
    d = Depo(b)
    tur, kayit = istek_kaydi(d, govde)
    alanlar = formu_dogrula(d, "gorev", govde.get("alanlar"))
    ust_kaydi_kilitle(TABLOLAR[tur], kayit["_ad"])
    belge = frappe.get_doc(
        {
            "doctype": "CRM Task",
            "title": alanlar["baslik"],
            "due_date": f"{alanlar['bitis_tarihi']} 00:00:00",
            "status": "Todo",
            "reference_doctype": TABLOLAR[tur],
            "reference_docname": kayit["_ad"],
            "sp_hatirlatma": 0 if alanlar.get("hatirlatma") is False else 1,
        }
    )
    # Ağ lideri ekibindeki üyenin kaydına görev ekleyebilir. Gerekçe `kilitli_belge` açıklamasındadır.
    belge.insert(ignore_permissions=d.kisi_rehberi.ekip_kaydi(kayit["_sahip"]))
    denetim_yaz(b, "kayit-degisikligi", f"“{kayit['ad']}” kaydına görev ekledi.", kayit)
    d = Depo(b)
    return gorev_satiri(d, next(g for g in d.gorevler if g["kod"] == belge.sp_kod))


def gorev_guncelle(b: Baglam, kod: str, govde) -> dict:
    yazma_izni(b, "kayit")
    govde = nesne(govde)
    d = Depo(b)
    g = next((x for x in d.gorevler if x["kod"] == kod), None)
    if not g:
        raise kayit_yok()
    istek = gorev_islemleri.istegi_oku(d, g, govde, gorev_grubu(d, g))
    bagli = d.bul(g["kayit_turu"], g["kayit_kodu"])
    belge = kilitli_belge(
        "CRM Task", g["_ad"], govde.get("surum"), d.kisi_rehberi.ekip_kaydi(bagli["_sahip"] if bagli else None)
    )
    yapilanlar = gorev_islemleri.uygula(d, g, belge, istek)
    for yapilan, farklar in yapilanlar:
        denetim_yaz(
            b,
            "kayit-degisikligi",
            f"“{g['baslik']}” {yapilan}",
            {"kod": g["kayit_kodu"], "ad": bagli["ad"] if bagli else ""},
            degisiklikler=farklar,
        )
    if frappe.flags.sp_toplu_islem:
        # Toplu işlem ayrıntıyı kullanmaz. Değişmeyen görevin nedenini ise yazar.
        if not yapilanlar:
            raise ApiHatasi(409, "degismedi", "Görev zaten tamamlanmış." if istek.gun is None else "Görevin günü zaten bu.")
        return {}
    d = Depo(b)
    yeni = next(x for x in d.gorevler if x["kod"] == kod)
    return {
        **gorev_satiri(d, yeni),
        "siradaki_onerilir": yeni["durum"] == "tamamlandi"
        and gorev_islemleri.siradaki_onerilir(d, yeni["kayit_turu"], yeni["kayit_kodu"]),
    }


def gorusme_ekle(b: Baglam, govde) -> dict:
    yazma_izni(b, "kayit")
    govde = nesne(govde)
    d = Depo(b)
    tur, kayit = istek_kaydi(d, govde)
    alanlar = formu_dogrula(d, "gorusme", govde.get("alanlar"))
    ust_kaydi_kilitle(TABLOLAR[tur], kayit["_ad"])
    kod = hareket_yaz(d, tur, kayit, {"tur": alanlar["tur"], "ozet": alanlar["ozet"]})
    denetim_yaz(b, "kayit-degisikligi", f"“{kayit['ad']}” kaydına görüşme yazdı.", kayit)
    d = Depo(b)
    return hareket_satiri(d, next(h for h in d.hareketler if h["kod"] == kod))


def not_metnini_oku(deger) -> str:
    """Notun düz metni. Metin boşsa ya da uzunsa 400 verir."""
    not_metni = deger.strip() if isinstance(deger, str) else ""
    if not not_metni:
        raise ApiHatasi(400, "not-bos", "Notu yazın.")
    if len(not_metni) > NOT_EN_UZUN:
        raise ApiHatasi(400, "not-uzun", "Not en çok 1000 karakter olabilir.")
    return not_metni


def not_ekle(b: Baglam, govde) -> dict:
    yazma_izni(b, "kayit")
    govde = nesne(govde)
    tur = govde.get("kayit_turu")
    kod = govde.get("kayit_kodu")
    if not isinstance(tur, str) or tur not in TABLOLAR or not isinstance(kod, str):
        raise ApiHatasi(400, "kayit-gecersiz", "Notun ekleneceği kaydı gönderin.")
    not_metni = not_metnini_oku(govde.get("metin"))
    d = Depo(b)
    kayit = bul_ya_da_404(d, tur, kod)
    ust_kaydi_kilitle(TABLOLAR[tur], kayit["_ad"])
    belge = frappe.get_doc(
        {
            "doctype": "FCRM Note",
            "title": not_metni[:60],
            # Not alanı HTML saklar. Düz metin kaçışlanarak yazılır.
            "content": html.escape(not_metni),
            "reference_doctype": TABLOLAR[tur],
            "reference_docname": kayit["_ad"],
        }
    )
    # Ağ lideri ekibindeki üyenin kaydına not ekleyebilir. Gerekçe `kilitli_belge` açıklamasındadır.
    belge.insert(ignore_permissions=d.kisi_rehberi.ekip_kaydi(kayit["_sahip"]))
    denetim_yaz(b, "kayit-degisikligi", f"“{kayit['ad']}” kaydına not yazdı.", kayit)
    d = Depo(b)
    return not_satiri(d, next(n for n in d.notlar if n["kod"] == belge.sp_kod))
