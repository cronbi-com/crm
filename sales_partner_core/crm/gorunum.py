"""CRM görünüm uçları: huni, özet tablo (pivot), takvim, rapor ve zaman çizelgesi.

Bütün sayıları, toplamları ve oranları sunucu hesaplar. Ön yüz yalnız gösterir.
Yetki kuralı CRM'in diğer uçlarıyla aynıdır: ortak yalnız kendi kayıtlarını görür.
"""

import datetime
import math
import re

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.bicim import ay_ekle, ay_metni, kurus
from sales_partner_core.crm import durum_gruplari, temsilci_raporu
from sales_partner_core.crm.depo import Depo, tr_anahtar
from sales_partner_core.crm.kayitlar import acik_mi, gorev_grubu, gorev_sirasi
from sales_partner_core.crm.sabitler import (
    KAYIP_NEDENLERI,
    KAYNAK_ADLARI,
    OKUMA_SINIRI,
    TABLOLAR,
    TALEP_KATEGORI_ADLARI,
    TALEP_ONCELIK_ADLARI,
)
from sales_partner_core.crm.yetki import satis_raporu_izni

BELIRSIZ = "belirsiz"
KURUMSUZ = "kurumsuz"
TAKVIM_TURLERI = (*TABLOLAR, "talep")
# Görev panosunun sütunları. Açık görev gününe göre, tamamlanan görev ayrı sütunda durur.
GOREV_GRUP_ADLARI = {"gecikti": "Gecikmiş", "bugun": "Bugün", "sonra": "Sonra", "tamamlandi": "Tamamlandı"}
# Aday hunisinin adımları. Kayıp aday adım değildir.
ADAY_HUNI_ADIMLARI = ("aday", "gorusuldu", "ilgileniyor", "tanisma", "ucretli")
AY_DESENI = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")
TARIH_DESENI = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def tarih_oku(iso: str) -> datetime.date | None:
    try:
        return datetime.date.fromisoformat(iso)
    except ValueError:
        return None


def gun_ekle(iso: str, gun: int) -> str:
    return (datetime.date.fromisoformat(iso) + datetime.timedelta(days=gun)).isoformat()


def hafta_gunu(iso: str) -> int:
    """Haftanın günü. 1 Pazartesi, 7 Pazar demektir."""
    return datetime.date.fromisoformat(iso).isoweekday()


def hafta_basi(iso: str) -> str:
    return gun_ekle(iso, 1 - hafta_gunu(iso))


def oran(pay: int, payda: int) -> float | None:
    """Oranı dört basamağa yuvarlar. Payda sıfırsa oran yoktur."""
    return math.floor(pay / payda * 10000 + 0.5) / 10000 if payda > 0 else None


def toplam(firsatlar: list[dict]) -> float:
    return kurus(sum(f["tutar"] for f in firsatlar))


def huni(b: Baglam) -> dict:
    satis_raporu_izni(b)
    d = Depo(b)
    firsatlar = d.firsatlar
    sira = {a["kod"]: a["sira"] for a in d.asamalar}
    adimlar = []
    onceki = None
    # Huni adımları: süren aşamalar ve kazanılan aşama. Kaybedilen aşama huninin adımı değildir.
    for adim in (a for a in d.asamalar if a["kod"] != "kaybedildi"):
        # Kaybedilen fırsatın hangi aşamada kaybedildiği bilinmez. Bu yüzden yalnız ilk adımda sayılır.
        ulasan = [
            f
            for f in firsatlar
            if (adim["sira"] == 1 if f["asama"] == "kaybedildi" else sira[f["asama"]] >= adim["sira"])
        ]
        adimlar.append(
            {
                "kod": adim["kod"],
                "ad": adim["ad"],
                "ulasan_sayisi": len(ulasan),
                "ulasan_tutar": toplam(ulasan),
                "gecis_orani": None if onceki is None else oran(len(ulasan), onceki),
            }
        )
        onceki = len(ulasan)
    return {
        "adimlar": adimlar,
        "kaybedilen_sayisi": len([f for f in firsatlar if f["asama"] == "kaybedildi"]),
        "kazanma_orani": oran(len([f for f in firsatlar if f["asama"] == "kazanildi"]), len(firsatlar)),
    }


def hucreler(d: Depo, firsatlar: list[dict]) -> list[dict]:
    sonuc = []
    for asama in d.asamalar:
        icindekiler = [f for f in firsatlar if f["asama"] == asama["kod"]]
        sonuc.append({"sutun": asama["kod"], "firsat_sayisi": len(icindekiler), "toplam_tutar": toplam(icindekiler)})
    return sonuc


def pivot(b: Baglam, boyut: str | None) -> dict:
    satis_raporu_izni(b)
    boyut = boyut or "kurum"
    if boyut not in ("kurum", "ay"):
        raise ApiHatasi(400, "satir-gecersiz", "Satır boyutu kurum ya da ay olmalı.")
    d = Depo(b)
    gruplar: dict[str, list[dict]] = {}
    for f in d.firsatlar:
        anahtar = f["kurum_kodu"] if boyut == "kurum" else (f["beklenen_kapanis"] or "")[:7] or BELIRSIZ
        gruplar.setdefault(anahtar, []).append(f)
    kurum_adi = {k["kod"]: k["ad"] for k in d.kurumlar}
    satirlar = []
    for kod, grup in gruplar.items():
        if boyut == "kurum":
            ad = kurum_adi.get(kod, kod)
        else:
            ad = "Günü belirsiz" if kod == BELIRSIZ else ay_metni(kod)
        satirlar.append(
            {
                "kod": kod,
                "ad": ad,
                "hucreler": hucreler(d, grup),
                "firsat_sayisi": len(grup),
                "toplam_tutar": toplam(grup),
            }
        )
    if boyut == "kurum":
        satirlar.sort(key=lambda s: tr_anahtar(s["ad"]))
    else:
        # Günü belirsiz fırsatlar en sonda durur.
        satirlar.sort(key=lambda s: (s["kod"] == BELIRSIZ, s["kod"]))
    return {
        "satir_boyutu": boyut,
        "sutunlar": [{"kod": a["kod"], "ad": a["ad"]} for a in d.asamalar],
        "satirlar": satirlar,
        "sutun_toplamlari": hucreler(d, d.firsatlar),
        "firsat_sayisi": len(d.firsatlar),
        "toplam_tutar": toplam(d.firsatlar),
    }


def ilgili_ad(d: Depo, hedef: str, tur: str, kod: str) -> str | None:
    """Bağlı takvimde olayın ait olduğu kurum ya da kişi. Olay bu takvime girmiyorsa `None` döner.

    Kurumun işi; kendi kaydına, kişilerine ve fırsatlarına bağlı iştir.
    Kişinin işi; kendi kaydına ve görüşülen kişi olduğu fırsatlara bağlı iştir.
    """
    firsat = d.bul("firsat", kod) if tur == "firsat" else None
    if hedef == "kisi":
        kisi = d.bul("kisi", kod if tur == "kisi" else (firsat["kisi_kodu"] if firsat else None))
        return kisi["ad"] if kisi else None
    kurum_kodu = firsat["kurum_kodu"] if firsat else None
    if tur == "kurum":
        kurum_kodu = kod
    if tur == "kisi":
        kisi = d.bul("kisi", kod)
        kurum_kodu = kisi["kurum_kodu"] if kisi else None
    kurum = d.bul("kurum", kurum_kodu)
    return kurum["ad"] if kurum else None


def takvim(
    b: Baglam, ay: str | None, kayit_turu: str | None = None, kapsam: str | None = None, olay: str | None = None
) -> dict:
    """Ayın takvimi. `kayit_turu` verilirse yalnız o kayıt türünün olayları döner.

    `olay=gorev` yalnız açık görevleri verir. `kapsam=bagli` kurumun ya da kişinin bağlı kayıtlarının işlerini de verir.
    """
    d = Depo(b)
    ay = ay or d.bugun[:7]
    if not AY_DESENI.match(ay):
        raise ApiHatasi(400, "ay-gecersiz", "Ayı 2026-11 biçiminde yazın.")
    if kayit_turu is not None and kayit_turu not in TAKVIM_TURLERI:
        raise ApiHatasi(400, "tur-gecersiz", "Kayıt türü aday, firsat, kisi, kurum ya da talep olmalı.")
    if (kapsam is not None and kapsam != "bagli") or (olay is not None and olay != "gorev"):
        raise ApiHatasi(400, "sorgu-gecersiz", "Kapsam bagli, olay gorev olmalı.")
    hedef = kayit_turu if kapsam == "bagli" and kayit_turu in ("kurum", "kisi") else None
    olaylar: dict[str, list[dict]] = {}
    # Talep takvimi yalnız çözüm süresinin bittiği günleri gösterir. Talebin görevi yoktur.
    if kayit_turu == "talep":
        from sales_partner_core.crm import destek

        for tarih, olay in destek.takvim_olaylari(d, ay):
            olaylar.setdefault(tarih, []).append(olay)
    for g in d.gorevler:
        if g["durum"] != "acik" or not g["bitis_tarihi"].startswith(ay):
            continue
        ilgili = ilgili_ad(d, hedef, g["kayit_turu"], g["kayit_kodu"]) if hedef else None
        if (ilgili is None) if hedef else (kayit_turu is not None and g["kayit_turu"] != kayit_turu):
            continue
        kayit = d.bul(g["kayit_turu"], g["kayit_kodu"])
        olaylar.setdefault(g["bitis_tarihi"], []).append(
            {
                "kimlik": g["kod"],
                "tur": "gorev",
                "baslik": g["baslik"],
                "kayit_turu": g["kayit_turu"],
                "kayit_kodu": g["kayit_kodu"],
                "kayit_adi": kayit["ad"] if kayit else "",
                **({"ilgili_adi": ilgili} if ilgili is not None else {}),
            }
        )
    # Kapanış günü fırsat takviminde, ortak takvimde ve kurumun bağlı takviminde görünür.
    kapanis_var = olay != "gorev" and (kayit_turu in (None, "firsat") or hedef == "kurum")
    for f in d.firsatlar if kapanis_var else []:
        if not acik_mi(d, f) or not (f["beklenen_kapanis"] or "").startswith(ay):
            continue
        ilgili = ilgili_ad(d, hedef, "firsat", f["kod"]) if hedef else None
        if hedef and ilgili is None:
            continue
        olaylar.setdefault(f["beklenen_kapanis"], []).append(
            {
                "kimlik": f"KPN-{f['kod']}",
                "tur": "kapanis",
                "baslik": "Fırsatın beklenen kapanış günü.",
                "kayit_turu": "firsat",
                "kayit_kodu": f["kod"],
                "kayit_adi": f["ad"],
                **({"ilgili_adi": ilgili} if ilgili is not None else {}),
            }
        )
    gunler = []
    tarih = f"{ay}-01"
    while tarih.startswith(ay):
        gunler.append(
            {
                "tarih": tarih,
                "hafta_gunu": hafta_gunu(tarih),
                "bugun": tarih == d.bugun,
                "olaylar": sorted(olaylar.get(tarih, []), key=lambda o: o["kimlik"]),
            }
        )
        tarih = gun_ekle(tarih, 1)
    return {
        "ay": ay,
        "onceki_ay": ay_ekle(ay, -1),
        "sonraki_ay": ay_ekle(ay, 1),
        "gunler": gunler,
        "olay_sayisi": sum(len(g["olaylar"]) for g in gunler),
    }


def hafta_baslangici(d: Depo, hafta: str | None) -> str:
    """Haftanın Pazartesi günü. Hafta verilmezse bu hafta kullanılır."""
    baslangic = hafta or hafta_basi(d.bugun)
    if not TARIH_DESENI.match(baslangic) or not tarih_oku(baslangic) or hafta_gunu(baslangic) != 1:
        raise ApiHatasi(400, "hafta-gecersiz", "Hafta bir Pazartesi günü olmalı.")
    return baslangic


def zaman_cizelgesi(b: Baglam, hafta: str | None, kayit_turu: str | None = None) -> dict:
    """Haftanın zaman çizelgesi. `kayit_turu` verilirse yalnız o türdeki kayıtlara harcanan süre döner."""
    d = Depo(b)
    baslangic = hafta_baslangici(d, hafta)
    if kayit_turu is not None and kayit_turu not in ("aday", "firsat"):
        raise ApiHatasi(400, "tur-gecersiz", "Kayıt türü aday ya da firsat olmalı.")
    tarihler = [gun_ekle(baslangic, sira) for sira in range(7)]
    # `SP CRM Zaman Kaydi` iç tablodur. Kullanıcıların bu tabloda izni yoktur.
    # Yetki, sürenin bağlı olduğu kayıttan gelir. Aşağıda yalnız depodaki kayıtların süresi sayılır.
    kayitlar = frappe.get_all(
        "SP CRM Zaman Kaydi",
        filters={"tarih": ("between", [tarihler[0], tarihler[-1]])},
        fields=["kayit_turu", "belge_turu", "belge_adi", "tarih", "dakika"],
        order_by="tarih asc, creation asc",
        limit=OKUMA_SINIRI,
    )
    addan = {(TABLOLAR[tur], k["_ad"]): (tur, k) for tur in TABLOLAR for k in d.liste(tur)}
    satirlar: dict[tuple[str, str], dict] = {}
    for z in kayitlar:
        bulunan = addan.get((z.belge_turu, z.belge_adi))
        if not bulunan:
            continue
        tur, kayit = bulunan
        if kayit_turu is not None and tur != kayit_turu:
            continue
        satir = satirlar.setdefault(
            (tur, kayit["kod"]),
            {
                "kayit_turu": tur,
                "kayit_kodu": kayit["kod"],
                "kayit_adi": kayit["ad"],
                "hucreler": [{"tarih": tarih, "dakika": 0} for tarih in tarihler],
                "toplam_dakika": 0,
            },
        )
        satir["hucreler"][tarihler.index(str(z.tarih))]["dakika"] += int(z.dakika or 0)
        satir["toplam_dakika"] += int(z.dakika or 0)
    liste = sorted(satirlar.values(), key=lambda s: (-s["toplam_dakika"], s["kayit_kodu"]))
    return {
        "hafta_baslangici": baslangic,
        "onceki_hafta": gun_ekle(baslangic, -7),
        "sonraki_hafta": gun_ekle(baslangic, 7),
        "gunler": [
            {
                "tarih": tarih,
                "hafta_gunu": sira + 1,
                "bugun": tarih == d.bugun,
                "toplam_dakika": sum(s["hucreler"][sira]["dakika"] for s in liste),
            }
            for sira, tarih in enumerate(tarihler)
        ],
        "satirlar": liste,
        "toplam_dakika": sum(s["toplam_dakika"] for s in liste),
    }


def beklenen(d: Depo, firsatlar: list[dict]) -> float:
    """Fırsatların beklenen değeri: tutar çarpı aşamanın kazanma olasılığı."""
    return kurus(sum(f["tutar"] * d.asama_haritasi[f["asama"]]["olasilik"] for f in firsatlar))


def performans(d: Depo, firsatlar: list[dict]) -> dict:
    acik = [f for f in firsatlar if acik_mi(d, f)]
    kazanilan = [f for f in firsatlar if f["asama"] == "kazanildi"]
    kaybedilen = [f for f in firsatlar if f["asama"] == "kaybedildi"]
    return {
        "acik_sayisi": len(acik),
        "acik_tutar": toplam(acik),
        "kazanilan_sayisi": len(kazanilan),
        "kazanilan_tutar": toplam(kazanilan),
        "kaybedilen_sayisi": len(kaybedilen),
        # Kazanma oranı kapanan fırsatlar içindir: kazanılan bölü kazanılan ve kaybedilen.
        "kazanma_orani": oran(len(kazanilan), len(kazanilan) + len(kaybedilen)),
    }


def rapor(b: Baglam, donem=None, baslangic=None, bitis=None, sorumlu=None) -> dict:
    """Satış raporu. Tarih aralığı kapanan fırsatları ve aday konularını süzer.

    Açık fırsatlar ve tahmin bugünkü durumdur. Aralık bu ikisini değiştirmez.
    Fırsat, "Kazanıldı" ya da "Kaybedildi" aşamasına geçtiği gün kapanır. O gün yazılmamışsa beklenen
    kapanış günü, o da yoksa kayıt günü kullanılır. Kural “Genel özet” ile aynıdır.
    """
    satis_raporu_izni(b)
    d = Depo(b)
    aralik = temsilci_raporu.aralik_oku(donem, baslangic, bitis, d.bugun)
    secili = temsilci_raporu.sorumlu_kullanicisi(d, sorumlu)
    # Sorumlunun sayısına basınca açılan liste de aynı işlevden çıkar.
    firsatlar = [f for f, _ in temsilci_raporu.rapor_firsatlari(d, aralik, secili)]
    adaylar = [a for a in d.adaylar if secili is None or a["_sahip"] == secili]
    if aralik:
        adaylar = [a for a in adaylar if temsilci_raporu.aralikta(a["kayit_tarihi"], aralik)]
    acik = [f for f in firsatlar if acik_mi(d, f)]
    aylar: dict[str, list[dict]] = {}
    for f in acik:
        aylar.setdefault((f["beklenen_kapanis"] or "")[:7] or BELIRSIZ, []).append(f)
    sahipler: dict[str, list[dict]] = {}
    for f in firsatlar:
        sahipler.setdefault(f["sahip_kodu"], []).append(f)
    kaybedilen = [f for f in firsatlar if f["asama"] == "kaybedildi"]
    sorumlular = [
        {"kod": kod, "ad": d.kisi_rehberi.ad(grup[0]["_sahip"]), **performans(d, grup)}
        for kod, grup in sahipler.items()
    ]
    nedenler = []
    for neden in KAYIP_NEDENLERI:
        grup = [f for f in kaybedilen if f["kayip_nedeni"] == neden["kod"]]
        if grup:
            nedenler.append(
                {"kod": neden["kod"], "ad": neden["ad"], "firsat_sayisi": len(grup), "toplam_tutar": toplam(grup)}
            )
    return {
        "donem": temsilci_raporu.aralik_yaniti(aralik),
        "hat": {**performans(d, firsatlar), "beklenen_tutar": beklenen(d, acik)},
        "tahmin": [
            {
                "kod": kod,
                "ad": "Günü belirsiz" if kod == BELIRSIZ else ay_metni(kod),
                "firsat_sayisi": len(grup),
                "toplam_tutar": toplam(grup),
                "beklenen_tutar": beklenen(d, grup),
            }
            for kod, grup in sorted(aylar.items(), key=lambda kv: (kv[0] == BELIRSIZ, kv[0]))
        ],
        "sorumlular": sorted(sorumlular, key=lambda s: (-s["kazanilan_tutar"], tr_anahtar(s["ad"]))),
        "kayip_nedenleri": sorted(nedenler, key=lambda s: (-s["firsat_sayisi"], -s["toplam_tutar"])),
        "aday_konulari": aday_konulari(b, adaylar),
    }


# --- Liste görünümleri -----------------------------------------------------------------


def liste_gecersiz() -> ApiHatasi:
    return ApiHatasi(400, "liste-gecersiz", "Liste listedeki değerlerden biri olmalı.")


def _grup(kod: str, ad: str, kodlar: list[str]) -> dict:
    # Kayıtlar kod sırasıyla verilir. Depo kayıtları açılış gününe göre sıralar.
    return {"kod": kod, "ad": ad, "sayi": len(kodlar), "kayit_kodlari": sorted(kodlar)}


def gruplar(b: Baglam, liste: str | None) -> dict:
    """Panonun sütunları. Adaylar duruma, kişiler kuruma, kurumlar şehre göre gruplanır."""
    d = Depo(b)
    if liste == "aday":
        sonuc = [
            _grup(adim, ad, [a["kod"] for a in d.adaylar if a["adim"] == adim])
            for adim, ad in durum_gruplari.adlar(b.proje, "adim").items()
        ]
    elif liste == "kisi":
        kisi_kurumlari = {k["kurum_kodu"] for k in d.kisiler}
        kurumlar = sorted((k for k in d.kurumlar if k["kod"] in kisi_kurumlari), key=lambda k: tr_anahtar(k["ad"]))
        kurumlular = {k["kod"] for k in kurumlar}
        sonuc = [
            _grup(kurum["kod"], kurum["ad"], [k["kod"] for k in d.kisiler if k["kurum_kodu"] == kurum["kod"]])
            for kurum in kurumlar
        ]
        # Kurumu olmayan ya da kurumu görülemeyen kişiler son gruptadır.
        kurumsuzlar = [k["kod"] for k in d.kisiler if not k["kurum_kodu"] or k["kurum_kodu"] not in kurumlular]
        if kurumsuzlar:
            sonuc.append(_grup(KURUMSUZ, "Kurumu olmayanlar", kurumsuzlar))
    elif liste == "kurum":
        sehirler = sorted({k["sehir"] for k in d.kurumlar}, key=lambda x: (tr_anahtar(x), x))
        sonuc = [_grup(sehir, sehir, [k["kod"] for k in d.kurumlar if k["sehir"] == sehir]) for sehir in sehirler]
    elif liste == "gorev":
        gorevler = sorted(d.gorevler, key=gorev_sirasi)
        sonuc = [
            {"kod": kod, "ad": ad, "sayi": len(kodlar), "kayit_kodlari": kodlar}
            for kod, ad in GOREV_GRUP_ADLARI.items()
            # Görevler güne, sonra koda göre sıralıdır. Sıra korunur.
            for kodlar in [[g["kod"] for g in gorevler if gorev_grubu(d, g) == kod]]
        ]
    else:
        raise liste_gecersiz()
    return {"gruplar": sonuc, "toplam": sum(g["sayi"] for g in sonuc)}


def aday_hunisi(b: Baglam) -> dict:
    """Aday hunisi: müşterinin yolu. Bir adıma ulaşan aday, o adımda ya da sonraki adımda olan adaydır.

    Kapanan aday kapanmadan önce ulaştığı adımlarda sayılır. Kaydında yazmayan adım sayılmaz.
    """
    adaylar = Depo(b).adaylar
    sira = {kod: no for no, kod in enumerate(ADAY_HUNI_ADIMLARI)}
    ulasilan = [sira[durum_gruplari.huni_adimi(b.proje, a["durum"], a)] for a in adaylar]
    bitis = next(x["ad"] for x in durum_gruplari.grup(b.proje, "tanisma")["durumlar"] if x["bitirir"])
    adlar = {
        "aday": "Aday",
        "gorusuldu": "Görüşüldü",
        "ilgileniyor": "İlgileniyor",
        "tanisma": "Demo yapıldı" if durum_gruplari.kol(b.proje) == "segika" else bitis,
        "ucretli": "Ücretli",
    }
    adimlar = []
    onceki = None
    for no, kod in enumerate(ADAY_HUNI_ADIMLARI):
        ulasan = len([u for u in ulasilan if u >= no])
        adimlar.append(
            {
                "kod": kod,
                "ad": adlar[kod],
                "ulasan_sayisi": ulasan,
                "gecis_orani": None if onceki is None else oran(ulasan, onceki),
            }
        )
        onceki = ulasan
    return {
        "adimlar": adimlar,
        "kayip_sayisi": len([a for a in adaylar if a["adim"] == durum_gruplari.KAPALI]),
        "donusum_orani": oran(len([a for a in adaylar if a["durum"] == "donustu"]), len(adaylar)),
    }


def aday_konulari(b: Baglam, adaylar: list[dict]) -> list[dict]:
    """Müşterinin ilgisini çeken konular: hangi konu daha çok randevu getiriyor?"""
    sonuc = []
    for kod, ad in durum_gruplari.adlar(b.proje, "konu").items():
        grup = [a for a in adaylar if a["konu"] == kod]
        if grup:
            sonuc.append(
                {
                    "kod": kod,
                    "ad": ad,
                    "aday_sayisi": len(grup),
                    "randevu_sayisi": len([a for a in grup if durum_gruplari.randevu_var_mi(a)]),
                    "ucretli_sayisi": len([a for a in grup if a["abonelik"] == "ucretli"]),
                }
            )
    return sorted(sonuc, key=lambda s: (-s["randevu_sayisi"], -s["aday_sayisi"], tr_anahtar(s["ad"])))


def _sayim(kayitlar: list[dict], basliklar: tuple[str, str], satirlar: list[dict], sutunlar: list[dict], alanlar) -> dict:
    """İki boyutlu sayım tablosu kurar. Satırı ve sütunu kaydın iki alanı belirler."""
    satir_alani, sutun_alani = alanlar

    def say(satir: str | None, sutun: str | None) -> int:
        return len(
            [
                k
                for k in kayitlar
                if (satir is None or k[satir_alani] == satir) and (sutun is None or k[sutun_alani] == sutun)
            ]
        )

    return {
        "satir_basligi": basliklar[0],
        "sutun_basligi": basliklar[1],
        "sutunlar": [dict(s) for s in sutunlar],
        "satirlar": [
            {
                "kod": satir["kod"],
                "ad": satir["ad"],
                "hucreler": [{"sutun": sutun["kod"], "sayi": say(satir["kod"], sutun["kod"])} for sutun in sutunlar],
                "toplam": say(satir["kod"], None),
            }
            for satir in satirlar
        ],
        "sutun_toplamlari": [{"sutun": sutun["kod"], "sayi": say(None, sutun["kod"])} for sutun in sutunlar],
        "toplam": len(kayitlar),
    }


# --- Liste hunisi: kişi, kurum ve görev listesinin hunisi ----------------------------------------
# Kural ön yüzün örnek API'sindeki kuraldır. Kaynak: `crmListeHunisi.ts`.
# Teklif adımına ulaşan aşamalar. Kaybedilen fırsat bu adıma ulaşmış sayılmaz.
TEKLIF_VE_SONRASI = ("teklif", "pazarlik", "kazanildi")
# Kişi ve kurum hunisinin dile bağlı parçaları: (ilk adımın adı, yalın ad, -in hâli, -le hâli).
ILISKI_METINLERI = {"kisi": ("Kişi", "kişi", "kişinin", "kişiyle"), "kurum": ("Kurum", "kurum", "kurumun", "kurumla")}


def _huni_adimlari(adimlar: list[tuple[str, str, int, str]]) -> list[dict]:
    """Adımları kurar. Her adımın oranı ilk adıma göredir. İlk adımda kayıt yoksa oran yoktur."""
    ilk = adimlar[0][2] if adimlar else 0
    return [
        {"kod": kod, "ad": ad, "ulasan_sayisi": sayi, "ilk_adima_orani": oran(sayi, ilk), "cumle": cumle}
        for kod, ad, sayi, cumle in adimlar
    ]


def _iliski_hunisi(liste: str, kayitlar: list[dict], firsatlar: list[dict], alan: str) -> dict:
    """Kişi ve kurum hunisi. Kayıt, görünen fırsatlarından en ileri olanın adımına kadar sayılır."""
    ilk_ad, yalin, tamlayan, birlikte = ILISKI_METINLERI[liste]
    firsatli = teklifli = kazanilan = 0
    for kayit in kayitlar:
        asamalar = [f["asama"] for f in firsatlar if f[alan] == kayit["kod"]]
        if not asamalar:
            continue
        firsatli += 1
        teklifli += any(a in TEKLIF_VE_SONRASI for a in asamalar)
        kazanilan += "kazanildi" in asamalar
    toplam_sayi = len(kayitlar)
    ozet = f"{toplam_sayi} {tamlayan} {kazanilan} tanesiyle satış kazanıldı."
    if toplam_sayi == 0:
        ozet = f"Henüz {yalin} yok."
    elif kazanilan == 0:
        ozet = f"{toplam_sayi} {birlikte} henüz satış kazanılmadı."
    return {
        "liste": liste,
        "adimlar": _huni_adimlari(
            [
                (liste, ilk_ad, toplam_sayi, f"Listenizde {yalin} yok." if toplam_sayi == 0 else f"Listenizde {toplam_sayi} {yalin} var."),
                ("firsat", "Fırsatı olan", firsatli, f"Fırsatı olan {yalin} yok." if firsatli == 0 else f"{firsatli} {tamlayan} fırsatı var."),
                ("teklif", "Teklif alan", teklifli, f"Teklif alan {yalin} yok." if teklifli == 0 else f"{teklifli} {yalin} teklif aldı."),
                ("kazanildi", "Kazanılan", kazanilan, f"Satış kazanılan {yalin} yok." if kazanilan == 0 else f"{kazanilan} {birlikte} satış kazanıldı."),
            ]
        ),
        "cumle": ozet,
    }


def _gorev_hunisi(d: Depo) -> dict:
    """Görev hunisi. Günü gelen görev, günü bugün ya da daha önce olan görevdir.

    Tamamlanan ve zamanında tamamlanan adımları yalnız günü gelen görevleri sayar.
    Günü gelmeyen görev erken tamamlansa da yalnız ilk adımda sayılır. Böylece her adım bir öncekinin içinde kalır.
    """
    gorevler = d.gorevler
    gunu_gelen = [g for g in gorevler if g["bitis_tarihi"] <= d.bugun]
    tamamlanan = [g for g in gunu_gelen if g["durum"] == "tamamlandi"]
    zamaninda = [g for g in tamamlanan if g["_tamamlanma"] and g["_tamamlanma"] <= g["bitis_tarihi"]]
    acilan, gelen, biten, vaktinde = len(gorevler), len(gunu_gelen), len(tamamlanan), len(zamaninda)
    ozet = f"Günü gelen {gelen} görevin {biten} tanesi tamamlandı."
    if acilan == 0:
        ozet = "Henüz görev yok."
    elif gelen == 0:
        ozet = "Günü gelen görev yok."
    elif biten == 0:
        ozet = f"Günü gelen {gelen} görevin hiçbiri tamamlanmadı."
    return {
        "liste": "gorev",
        "adimlar": _huni_adimlari(
            [
                ("acilan", "Açılan görev", acilan, "Henüz görev açılmadı." if acilan == 0 else f"{acilan} görev açıldı."),
                ("gunu-gelen", "Günü gelen", gelen, "Günü gelen görev yok." if gelen == 0 else f"{gelen} görevin günü geldi."),
                (
                    "tamamlanan",
                    "Tamamlanan",
                    biten,
                    "Günü gelen görevlerden tamamlanan yok." if biten == 0 else f"Günü gelen görevlerin {biten} tanesi tamamlandı.",
                ),
                (
                    "zamaninda",
                    "Zamanında tamamlanan",
                    vaktinde,
                    "Gününde tamamlanan görev yok." if vaktinde == 0 else f"{vaktinde} görev gününde ya da daha önce tamamlandı.",
                ),
            ]
        ),
        "cumle": ozet,
    }


def liste_hunisi(b: Baglam, liste: str | None) -> dict:
    """`GET /crm/liste-hunisi`. Kişi, kurum ya da görev listesinin hunisi. Yalnız görünen kayıtlar sayılır."""
    if liste in ("kisi", "kurum"):
        # Bu iki huni satışa dönüşme oranını gösterir. Görev hunisi satış bilgisi taşımaz.
        satis_raporu_izni(b)
    d = Depo(b)
    if liste == "kisi":
        return _iliski_hunisi("kisi", d.kisiler, d.firsatlar, "kisi_kodu")
    if liste == "kurum":
        return _iliski_hunisi("kurum", d.kurumlar, d.firsatlar, "kurum_kodu")
    if liste == "gorev":
        return _gorev_hunisi(d)
    raise liste_gecersiz()


def _kisi_sayimi(d: Depo) -> dict:
    """Kişileri kurumunun şehrine ve sektörüne göre sayar.

    Kurumu olmayan kişi "Kurumu yok" satırında ve sütununda sayılır. Kullanıcının göremediği kurum da kurumu yok sayılır.
    Böylece başkasının kurumu sızmaz. "Kurumu yok" satırı ve sütunu sonda durur. Kurumsuz kişi yoksa ikisi de dönmez.
    """
    kisiler = []
    for k in d.kisiler:
        kurum = d.bul("kurum", k["kurum_kodu"]) if k["kurum_kodu"] else None
        kisiler.append({"sehir": kurum["sehir"] if kurum else KURUMSUZ, "sektor": kurum["sektor"] if kurum else KURUMSUZ})

    def boyut(alan: str) -> list[dict]:
        degerler = [k[alan] for k in kisiler]
        adlar = sorted({ad for ad in degerler if ad != KURUMSUZ}, key=lambda x: (tr_anahtar(x), x))
        son = [{"kod": KURUMSUZ, "ad": "Kurumu yok"}] if KURUMSUZ in degerler else []
        return [*({"kod": ad, "ad": ad} for ad in adlar), *son]

    return _sayim(kisiler, ("Şehir", "Sektör"), boyut("sehir"), boyut("sektor"), ("sehir", "sektor"))


def sayim(b: Baglam, liste: str | None) -> dict:
    """Adayları kaynak ve duruma, kurumları sektör ve şehre, kişileri kurumunun şehrine ve sektörüne göre sayar."""
    d = Depo(b)
    if liste == "kisi":
        return _kisi_sayimi(d)
    if liste == "aday":
        return _sayim(
            d.adaylar,
            ("Kaynak", "Durum"),
            [{"kod": kod, "ad": ad} for kod, ad in KAYNAK_ADLARI.items()],
            [{"kod": kod, "ad": ad} for kod, ad in durum_gruplari.adlar(b.proje, "adim").items()],
            ("kaynak", "adim"),
        )
    if liste == "kurum":

        def benzersiz(alan: str) -> list[dict]:
            return [{"kod": ad, "ad": ad} for ad in sorted({k[alan] for k in d.kurumlar}, key=lambda x: (tr_anahtar(x), x))]

        return _sayim(d.kurumlar, ("Sektör", "Şehir"), benzersiz("sektor"), benzersiz("sehir"), ("sektor", "sehir"))
    if liste == "gorev":
        # Satır sorumlu, sütun görevin durumudur. Sorumlu, kaydın satış temsilcisidir.
        rehber = d.kisi_rehberi
        gorevler = []
        for g in d.gorevler:
            kayit = d.bul(g["kayit_turu"], g["kayit_kodu"])
            gorevler.append({"grup": gorev_grubu(d, g), "sorumlu": kayit["_sahip"] if kayit else ""})
        sorumlular = sorted(
            ({"kod": rehber.kod(k), "ad": rehber.ad(k)} for k in {g["sorumlu"] for g in gorevler}),
            key=lambda s: tr_anahtar(s["ad"]),
        )
        for g in gorevler:
            g["sorumlu"] = rehber.kod(g["sorumlu"])
        sutunlar = [{"kod": kod, "ad": ad} for kod, ad in GOREV_GRUP_ADLARI.items()]
        return _sayim(gorevler, ("Sorumlu", "Durum"), sorumlular, sutunlar, ("sorumlu", "grup"))
    if liste == "talep":
        from sales_partner_core.crm import destek

        # Satır talebin konusu, sütun önceliğidir. Helpdesk kurulu değilse tablo boştur.
        talepler = destek.talep_deposu(d).satirlar if destek.kurulu() else []
        return _sayim(
            talepler,
            ("Konu", "Öncelik"),
            [{"kod": kod, "ad": ad} for kod, ad in TALEP_KATEGORI_ADLARI.items()],
            [{"kod": kod, "ad": ad} for kod, ad in TALEP_ONCELIK_ADLARI.items()],
            ("kategori", "oncelik"),
        )
    raise liste_gecersiz()
