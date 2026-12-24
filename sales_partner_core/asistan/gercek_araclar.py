"""Asistanın araçları. Araçlar gerçek kayıtları yalnız okur.

Aynı araçları iki yer kullanır:
- `gercek.py`: sabit kurallarla cevap verir. Yapay zekâ kullanmaz.
- `yapay_zeka.py`: OpenAI modeline araç olarak verir.

Yetki kuralı ekranlarla aynıdır. Kayıtlar CRM ve hakediş depolarından oturumdaki kullanıcıyla okunur.
Ortak yalnız kendi kayıtlarını görür. Yazan, silen, gönderen ya da onaylayan araç yoktur.

Her araç aynı biçimde döner: `ozet` tek cümledir, `veri` ayrıntıdır, `kaynaklar` cevabın dayandığı ekranlardır.
Satırlara telefon ve e-posta alanı konmaz. Serbest metindeki telefon ve e-posta da `gizle` ile kapatılır.
"""

import re

from sales_partner_core import kararlar
from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.bicim import ay_metni, gun_metni, tutar_metni
from sales_partner_core.crm import gorunum, kayitlar
from sales_partner_core.crm.sabitler import ADAY_DURUM_ADLARI, KAYNAK_ADLARI
from sales_partner_core.hakedis.uclar_asistan import sadelestir

EN_COK_SATIR = 20
VARSAYILAN_SATIR = 10
ZAMANLAR = ("gecikti", "bugun", "sonra")
ZAMAN_ADLARI = {"gecikti": "günü geçen", "bugun": "bugünkü", "sonra": "sonraki"}
KAYIT_YOLLARI = {"aday": "/crm/adaylar", "firsat": "/crm/firsatlar", "kurum": "/crm/kurumlar", "kisi": "/crm/kisiler"}
KAPALI_DURUMLAR = ("kayip", "donustu")

_EPOSTA = re.compile(r"[^\s@<>()\[\],;:\"']+@[^\s@<>()\[\],;:\"']+")
# Tarih ile başlayan sayı dizisi telefon değildir: "2026-12-23 14:30", "23.12.2026 14:30".
_NUMARA = re.compile(r"(?<!\d)(?!\d{4}-\d\d-\d\d(?!\d)|\d\d\.\d\d\.\d{4}(?!\d))\+?\(?\d[\d\s().\-/]{7,}\d")


def gizle(deger):
    """Metindeki e-posta adresini, telefonu ve en az 10 haneli numarayı kapatır. Liste ve sözlüğün içine de bakar."""
    if isinstance(deger, str):
        metin = _EPOSTA.sub("[e-posta gizli]", deger)
        return _NUMARA.sub(lambda e: "[numara gizli]" if sum(h.isdigit() for h in e.group()) >= 10 else e.group(), metin)
    if isinstance(deger, dict):
        return {ad: gizle(d) for ad, d in deger.items()}
    if isinstance(deger, list | tuple):
        return [gizle(d) for d in deger]
    return deger


def _adet(adet) -> int:
    try:
        return max(1, min(int(adet), EN_COK_SATIR))
    except (TypeError, ValueError):
        return VARSAYILAN_SATIR


def _sonuc(ozet: str, veri: dict, kaynaklar: list) -> dict:
    return {"ozet": ozet, "veri": veri, "kaynaklar": kaynaklar}


def kaynak(tur: str, baslik: str, adres: str) -> dict:
    return {"tur": tur, "baslik": baslik, "adres": adres}


def _kayit_kaynaklari(tur: str, satirlar: list) -> list:
    return [kaynak(tur, s["ad"], f"{KAYIT_YOLLARI[tur]}/{s['kod']}") for s in satirlar[:5]]


def _uyar(aranan: str, *alanlar) -> bool:
    return not aranan or any(a and aranan in sadelestir(str(a)) for a in alanlar)


def _is_alanlari(s: dict) -> dict:
    return {"siradaki_is": s["siradaki_is"], "siradaki_is_tarihi": s["siradaki_is_tarihi"], "siradaki_is_zamani": s["siradaki_is_zamani"]}


def _aday(a: dict) -> dict:
    return {
        "kod": a["kod"],
        "ad": a["ad"],
        "kurum": a["kurum_adi"],
        "durum": ADAY_DURUM_ADLARI.get(a["durum"], a["durum"]),
        "kaynak": KAYNAK_ADLARI.get(a["kaynak"], a["kaynak"]),
        "ihtiyac": a["ihtiyac"],
        "kayit_tarihi": a["kayit_tarihi"],
        "son_temas_tarihi": a["son_temas_tarihi"],
        "sorumlu": a["sahip_adi"],
        **_is_alanlari(a),
    }


def _firsat(f: dict) -> dict:
    return {
        "kod": f["kod"],
        "ad": f["ad"],
        "kurum": f["kurum_adi"],
        "asama": f["asama_adi"],
        "acik": f["acik"],
        "tutar": tutar_metni(f["tutar"]),
        "beklenen_kapanis": f["beklenen_kapanis"],
        "ihtiyac": f["ihtiyac"],
        "son_gorusme_tarihi": f["son_gorusme_tarihi"],
        "kayip_nedeni": f["kayip_nedeni_adi"],
        "sorumlu": f["sahip_adi"],
        **_is_alanlari(f),
    }


def _gorev(g: dict) -> dict:
    return {
        "baslik": g["baslik"],
        "bitis_tarihi": g["bitis_tarihi"],
        "zaman": g["zaman"],
        "kayit": g["kayit_adi"],
        "sorumlu": g["sorumlu_adi"],
    }


def aday_ara(b: Baglam, ara=None, durum=None, gorusulmemis=False, adet=VARSAYILAN_SATIR) -> dict:
    """Adayları ada, kuruma, ihtiyaca ya da sorumluya göre arar. Sayı bütün eşleşmelerin sayısıdır."""
    durum = durum if durum in ADAY_DURUM_ADLARI else None
    yanit = kayitlar.aday_listesi(b, durum)
    aranan = sadelestir(ara or "")
    bulunan = [
        a
        for a in yanit["adaylar"]
        if (durum or aranan or a["durum"] not in KAPALI_DURUMLAR)
        and not (gorusulmemis and a["son_temas_tarihi"])
        and _uyar(aranan, a["ad"], a["kurum_adi"], a["ihtiyac"], a["sahip_adi"], a["kod"])
    ]
    durumlar: dict[str, int] = {}
    for a in bulunan:
        ad = ADAY_DURUM_ADLARI.get(a["durum"], a["durum"])
        durumlar[ad] = durumlar.get(ad, 0) + 1
    satirlar = [_aday(a) for a in bulunan[: _adet(adet)]]
    # Arama ve durum yokken kapanmış adaylar sayılmaz. Özet bunu söyler.
    tanim = "aday" if durum or aranan else "açık aday"
    ozet = f"{len(bulunan)} {tanim} bulundu." if bulunan else "Bu ölçülere uyan aday yok."
    return _sonuc(
        ozet,
        {"sayi": len(bulunan), "durum_dagilimi": durumlar, "adaylar": satirlar},
        [kaynak("liste", "Adaylar", "/crm/adaylar"), *(_kayit_kaynaklari("aday", satirlar) if aranan else [])],
    )


def firsat_ara(b: Baglam, ara=None, yalniz_acik=True, adet=VARSAYILAN_SATIR) -> dict:
    """Fırsatları ada, kuruma, aşamaya ya da sorumluya göre arar. Toplam tutar bütün eşleşmelerin toplamıdır."""
    pano = kayitlar.firsat_panosu(b)
    aranan = sadelestir(ara or "")
    bulunan = [
        f
        for f in pano["firsatlar"]
        if (f["acik"] or not yalniz_acik)
        and _uyar(aranan, f["ad"], f["kurum_adi"], f["kisi_adi"], f["asama_adi"], f["ihtiyac"], f["sahip_adi"], f["kod"])
    ]
    asamalar: dict[str, int] = {}
    for f in bulunan:
        asamalar[f["asama_adi"]] = asamalar.get(f["asama_adi"], 0) + 1
    toplam = tutar_metni(gorunum.toplam(bulunan))
    satirlar = [_firsat(f) for f in bulunan[: _adet(adet)]]
    sifat = "açık fırsat" if yalniz_acik else "fırsat"
    return _sonuc(
        f"{len(bulunan)} {sifat} bulundu. Toplam tutar {toplam}." if bulunan else f"Bu ölçülere uyan {sifat} yok.",
        {"sayi": len(bulunan), "toplam_tutar": toplam, "asama_dagilimi": asamalar, "firsatlar": satirlar},
        [kaynak("liste", "Fırsatlar", "/crm/firsatlar"), *_kayit_kaynaklari("firsat", satirlar)],
    )


def gorev_listele(b: Baglam, zaman=None, adet=VARSAYILAN_SATIR) -> dict:
    """Açık görevler. `zaman` verilirse yalnız günü geçen, bugünkü ya da sonraki görevler gelir."""
    yanit = kayitlar.gorev_listesi(b, "acik")
    zaman = zaman if zaman in ZAMANLAR else None
    bulunan = [g for g in yanit["gorevler"] if zaman is None or g["zaman"] == zaman]
    o = yanit["ozet"]
    if zaman:
        ozet = f"{len(bulunan)} {ZAMAN_ADLARI[zaman]} görev var." if bulunan else f"{ZAMAN_ADLARI[zaman].capitalize()} görev yok."
    elif bulunan:
        ozet = f"{len(bulunan)} açık görev var. {o['gecikti']} görevin günü geçti, {o['bugun']} görev bugün."
    else:
        ozet = "Açık görev yok."
    return _sonuc(
        ozet,
        {"sayi": len(bulunan), "dagilim": dict(o), "gorevler": [_gorev(g) for g in bulunan[: _adet(adet)]]},
        [kaynak("liste", "Görevler", "/crm/gorevler")],
    )


def kayit_oku(b: Baglam, tur: str, kod: str) -> dict:
    """Bir adayın ya da fırsatın bilgisi, açık görevleri, son notları, son hareketleri ve önerilen işleri."""
    if tur not in ("aday", "firsat"):
        raise ApiHatasi(400, "tur-gecersiz", "Kayıt türü aday ya da firsat olmalı.")
    if tur == "aday":
        ayrinti = kayitlar.aday_getir(b, kod)
        kayit = _aday(ayrinti["aday"])
        ozet = f"{kayit['ad']} adayının durumu: {kayit['durum']}."
    else:
        ayrinti = kayitlar.firsat_getir(b, kod)
        kayit = _firsat(ayrinti["firsat"])
        ozet = f"{kayit['ad']} fırsatı {kayit['asama']} aşamasında. Tutarı {kayit['tutar']}."
    veri = {
        "kayit": kayit,
        "acik_gorevler": [
            {"baslik": g["baslik"], "bitis_tarihi": g["bitis_tarihi"]} for g in ayrinti["gorevler"] if g["durum"] == "acik"
        ][:5],
        "son_notlar": [{"tarih": n.get("tarih"), "metin": str(n.get("metin") or "")[:500]} for n in ayrinti["notlar"][:5]],
        "son_hareketler": [
            {"tarih": h.get("tarih"), "cumle": str(h.get("cumle") or "")[:200]} for h in ayrinti["hareketler"][:8]
        ],
        "oneriler": [{"is": o["metin"], "neden": o["neden"]} for o in ayrinti["oneriler"]],
    }
    return _sonuc(ozet, veri, [kaynak(tur, kayit["ad"], f"{KAYIT_YOLLARI[tur]}/{kayit['kod']}")])


def satis_raporu(b: Baglam) -> dict:
    """Satış özeti: açık ve kazanılan fırsatlar, aylık tahmin, sorumlular ve kayıp nedenleri."""
    r = gorunum.rapor(b)
    hat = r["hat"]

    def paralar(satir: dict) -> dict:
        return {
            ad: tutar_metni(d) if ad.endswith("_tutar") else d
            for ad, d in satir.items()
            if ad != "kod" and not isinstance(d, dict | list)
        }

    ozet = (
        f"{hat['acik_sayisi']} açık fırsatın toplamı {tutar_metni(hat['acik_tutar'])}. "
        f"{hat['kazanilan_sayisi']} fırsat kazanıldı, {hat['kaybedilen_sayisi']} fırsat kaybedildi."
    )
    veri = {
        "hat": paralar(hat),
        "aylik_tahmin": [paralar(s) for s in r["tahmin"][:12]],
        "sorumlular": [paralar(s) for s in r["sorumlular"][:EN_COK_SATIR]],
        "kayip_nedenleri": [paralar(s) for s in r["kayip_nedenleri"]],
    }
    return _sonuc(ozet, veri, [kaynak("rapor", "Raporlar", "/crm/raporlar")])


def hakedis_ozeti(b: Baglam) -> dict:
    """Bu ayın hakediş özeti. Rolün "Bugün" ekranında gördüğü tutarlar okunur."""
    from sales_partner_core.hakedis.frappe_depo import FrappeDepo
    from sales_partner_core.hakedis.uclar_hakedis import ozet_getir
    from sales_partner_core.yetkiler import BUGUN_IZINLERI

    if not b.personel and not b.ortak_kodu:
        return _sonuc("Bu hesaba bağlı ortak kaydı yok. Bu yüzden hakediş bilgisi yok.", {}, [])
    _, o = ozet_getir(FrappeDepo(), b, BUGUN_IZINLERI.get(b.rol, []))
    ay = kararlar.bu_ay()
    parcalar: list[str] = []
    veri: dict = {"ay": ay_metni(ay)}
    if b.personel:
        for ad, etiket in (("tahsilat", "Tahsilat"), ("ortaklara_odenecek", "Ortaklara ödenecek"), ("sirkete_kalan", "Şirkete kalan")):
            if o.get(ad) is not None:
                veri[ad] = tutar_metni(o[ad])
                parcalar.append(f"{etiket} {veri[ad]}")
        kaynaklar = [kaynak("ay", f"{ay_metni(ay)} ay kapanışı", f"/yonetim/ay-kapanisi/{ay}")]
    else:
        for ad, etiket in (("bu_ay_hakedis", "Hakedişiniz"), ("tahsilat", "Tahsilat"), ("sonraki_seviye_kalan", "Sonraki seviyeye kalan")):
            if o.get(ad) is not None:
                veri[ad] = tutar_metni(o[ad])
                parcalar.append(f"{etiket} {veri[ad]}")
        kaynaklar = [kaynak("ay", f"{ay_metni(ay)} hakedişi", f"/hakedis/{ay}")]
    ozet = f"{ay_metni(ay)}: {', '.join(parcalar)}." if parcalar else f"{ay_metni(ay)} için hakediş bilgisi yok."
    return _sonuc(ozet, veri, kaynaklar)


def karar_listele(b: Baglam) -> dict:
    """Onay bekleyen kararlar. Yalnız yönetim ekibi görür."""
    if not b.personel:
        return _sonuc("Karar listesini yalnız yönetim ekibi görür.", {}, [])
    bekleyen = [k for k in kararlar.proje_kararlari(b.proje) if k["durum"] == "bekliyor"]
    satirlar = [
        {"baslik": k["baslik"], "aciklama": k["aciklama"], "son_tarih": gun_metni(k["son_tarih"]) if k.get("son_tarih") else None}
        for k in bekleyen[:EN_COK_SATIR]
    ]
    return _sonuc(
        f"{len(bekleyen)} karar onay bekliyor." if bekleyen else "Onay bekleyen karar yok.",
        {"sayi": len(bekleyen), "kararlar": satirlar},
        [kaynak("karar", k["baslik"], k["adres"]) for k in bekleyen[:5]] or [kaynak("karar", "Kararlar", "/yonetim/kararlar")],
    )


def hesap_acikla(b: Baglam, tur: str, kod: str) -> dict:
    """Hakediş yarısındaki bir kaydın hesap açıklaması. Ekrandaki "Açıklayın" panelinin cümleleri okunur."""
    from sales_partner_core.hakedis.frappe_depo import FrappeDepo
    from sales_partner_core.hakedis.hata import Hata
    from sales_partner_core.hakedis.uclar_aciklama import aciklama_getir

    # Yetkiyi açıklama ucu denetler. Görülemeyen ve bilinmeyen kayıtta onun iletisi döner.
    try:
        _, a = aciklama_getir(FrappeDepo(), b, tur, kod)
    except Hata as h:
        raise ApiHatasi(h.durum, h.kod, h.mesaj) from h
    adimlar = [adim["aciklama"] for adim in a["iz"][:EN_COK_SATIR]]
    return _sonuc(
        a["ozet_cumlesi"], {"sayi": len(a["iz"]), "adimlar": adimlar}, [kaynak(k["tur"], k["baslik"], k["adres"]) for k in a["kaynaklar"] if k["adres"]]
    )


def karar_listele(b: Baglam) -> dict:
    """Onay bekleyen kararlar. Yalnız yönetim ekibi görür."""
    if not b.personel:
        return _sonuc("Karar listesini yalnız yönetim ekibi görür.", {}, [])
    bekleyen = [k for k in kararlar.proje_kararlari(b.proje) if k["durum"] == "bekliyor"]
    satirlar = [
        {"baslik": k["baslik"], "aciklama": k["aciklama"], "son_tarih": gun_metni(k["son_tarih"]) if k.get("son_tarih") else None}
        for k in bekleyen[:EN_COK_SATIR]
    ]
    return _sonuc(
        f"{len(bekleyen)} karar onay bekliyor." if bekleyen else "Onay bekleyen karar yok.",
        {"sayi": len(bekleyen), "kararlar": satirlar},
        [kaynak("karar", k["baslik"], k["adres"]) for k in bekleyen[:5]] or [kaynak("karar", "Kararlar", "/yonetim/kararlar")],
    )
