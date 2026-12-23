"""Ay kapanışı durum makinesi ve karar kuyruğunun sayımı. Saf Python'dur.

Kapanışın dört durumu vardır: açık, ön kapanış, onaylı ve ödeme talebi açıldı.
Ön kapanışı ve kapatmayı yalnız Sahip yapar. Ödeme taleplerini Sahip ve muhasebe açar.

Kaynak: ön yüzün örnek API'sindeki `yonetim.ts`.
"""

from __future__ import annotations

import copy
import re

from . import ozetler, sayi
from .hata import Hata, ay_gecersiz, gecersiz_govde, kayit_yok
from .sayi import ay_metni, yuvarla

ISLEM_ROLLERI = {
    "on_kapanis": ("sahip",),
    "kapat": ("sahip",),
    "odeme_talebi_ac": ("sahip", "muhasebe"),
}

FARK_ACIKLAMALARI = {
    "iade": lambda ay: "Bir müşteri bir faturayı iade etti. Bu faturanın hakedişi geri alındı.",
    "gec_tahsilat": lambda ay: f"Bir müşterinin ödemesi {ay_metni(ay)} ayının son günü geldi. İlk hesapta bu ödeme yoktu.",
}


# ---------------------------------------------------------------------------
# Kayıt
# ---------------------------------------------------------------------------


def _guncel(k: dict, bu_ay: str) -> dict:
    """Açık ayın kapatılabilirliği güne göre hesaplanır. Ay bittiyse kapatılabilir."""
    if k["durum"] != "acik":
        return k
    k = dict(k)
    k["kapatilabilir"] = k["ay"] < bu_ay
    k["engeller"] = [] if k["kapatilabilir"] else [ozetler.ay_engeli(k["ay"])]
    return k


def kapanislar(g) -> dict:
    """Projenin kapanış kayıtları, aydan kayda. Görünümde bir kez okunur."""
    if not hasattr(g, "_kapanislar"):
        g._kapanislar = {k["ay"]: _guncel(k, g.bu_ay) for k in g.depo.ay_kapanislari(g.proje)}
    return g._kapanislar


def kapanis_bul(g, ay: str):
    """Projenin ayının kapanışı. Kayıt yoksa ve ayın hareketi varsa açık bir kayıt kurulur."""
    kayit = kapanislar(g).get(ay)
    if kayit:
        return kayit
    proje_ayi = g.proje_ayi(ay)
    if not proje_ayi and ay != g.bu_ay:
        return None
    kurulan = ozetler.ay_kapanislari_uret(
        [proje_ayi or {"proje": g.proje, "ay": ay, "ortaklara_odenecek": 0}],
        g.ortak_aylari,
        sayi.ay_ekle(ay, 1),
        # Ortağın projesi kaydından okunur, kodunun başından değil. Projenin kodu tire taşıyabilir.
        ortak_projeleri={kod: o.get("proje") for kod, o in g.hesap.ortaklar.items()},
    )[0]
    kurulan.update(
        {
            "durum": "acik",
            "toplam_hakedis": yuvarla(kurulan["toplam_hakedis"] + g.proje_ek_toplami(ay)),
            "baslatan": None,
            "baslatma_tarihi": None,
            "farklar": [],
            "gecmis": [{"durum": "acik", "tarih": f"{ay}-01", "kisi": None}],
        }
    )
    return _guncel(kurulan, g.bu_ay)


def sonraki_islem(k: dict):
    if k["durum"] == "acik":
        return "on_kapanis" if k["kapatilabilir"] else None
    return {"on_kapanis": "kapat", "onayli": "odeme_talebi_ac"}.get(k["durum"])


def yanit(k: dict, rol: str) -> dict:
    """Sözleşmedeki `AyKapanisi` gövdesi. `proje` alanı gövdede yoktur."""
    govde = {a: d for a, d in k.items() if a != "proje"}
    islem = sonraki_islem(k)
    govde["sonraki_islem"] = islem
    govde["islem_yapabilir"] = islem is not None and rol in ISLEM_ROLLERI[islem]
    return govde


def talepleri_acik_mi(g, ay: str) -> bool:
    k = kapanis_bul(g, ay)
    return bool(k) and k["durum"] == "odeme_talebi_acildi"


def ay_talepleri(g, ay: str) -> list:
    return sorted((t for t in g.odeme_talepleri if t["ay"] == ay), key=lambda t: t["no"])


# ---------------------------------------------------------------------------
# Adımlar
# ---------------------------------------------------------------------------


def farklari_kur(g, ay: str, duzeltmeler: list) -> list:
    """Bekleyen düzeltmelerden ön kapanış farklarını kurar. Önceki tutar ortağın o ayki tutarıdır."""
    talepler = {t["ortak_kodu"]: t for t in ay_talepleri(g, ay)}
    farklar = []
    for d in duzeltmeler:
        kod = d["ortak_kodu"]
        talep = talepler.get(kod)
        onceki = talep["tutar"] if talep else (g.ortak_ayi(kod, ay) or {}).get("toplam_hakedis", 0)
        ortak = g.ortaklar.get(kod) or {}
        aciklama = FARK_ACIKLAMALARI.get(d.get("neden"), FARK_ACIKLAMALARI["iade"])(ay)
        farklar.append(
            {
                "ortak_kodu": kod,
                "ortak_adi": (talep or {}).get("ortak_adi") or ortak.get("ad", kod),
                "onceki_tutar": onceki,
                "yeni_tutar": yuvarla(onceki + d["fark"]),
                "fark": d["fark"],
                "aciklama": d.get("aciklama") or aciklama,
            }
        )
    return farklar


def baslat(depo, g, b, ay: str) -> dict:
    """Ön kapanışı başlatır. Sunucu farkları hesaplar ve toplamı düzeltir. Yalnız Sahip yapar."""
    if b.rol != "sahip":
        raise Hata(403, "yalniz-sahip", "Ay kapanışını yalnız Sahip rolü başlatabilir.")
    if not sayi.ay_gecerli(ay):
        raise ay_gecersiz()
    k = kapanis_bul(g, ay)
    if not k:
        raise kayit_yok()
    if k["durum"] != "acik":
        raise Hata(409, "ay-acik-degil", "Bu ayın kapanışı daha önce başladı.")
    if not k["kapatilabilir"]:
        raise Hata(409, "ay-kapatilamaz", (k["engeller"] or ["Bu ay şimdi kapatılamaz."])[0])
    farklar = farklari_kur(g, ay, depo.kapanis_duzeltmeleri(g.proje, ay))
    duzeltme = yuvarla(sum(f["fark"] for f in farklar))
    yeni = copy.deepcopy(k)
    yeni.update(
        {
            "durum": "on_kapanis",
            "kapatilabilir": True,
            "baslatan": b.ad,
            "baslatma_tarihi": g.bugun,
            "farklar": farklar,
            "duzeltme_toplami": duzeltme,
            "toplam_hakedis": yuvarla(k["toplam_hakedis"] + duzeltme),
            "gecmis": [*k["gecmis"], {"durum": "on_kapanis", "tarih": g.bugun, "kisi": b.ad}],
        }
    )
    _yaz(depo, g, b, yeni, "ay-kapanisi-baslat")
    return yeni


def ilerlet(depo, g, b, ay: str, islem) -> dict:
    """Kapanışı bir adım ilerletir: `kapat` ya da `odeme_talebi_ac`."""
    if islem not in ("kapat", "odeme_talebi_ac"):
        raise gecersiz_govde()
    if b.rol not in ISLEM_ROLLERI[islem]:
        raise Hata(403, "islem-yetkisi-yok", "Bu adımı yapma izniniz yok.")
    k = kapanis_bul(g, ay)
    if not k:
        raise kayit_yok()
    if sonraki_islem(k) != islem:
        raise Hata(409, "sira-disi", "Kapanış bu adıma hazır değil. Sayfayı yenileyin.")
    yeni_durum = "onayli" if islem == "kapat" else "odeme_talebi_acildi"
    yeni = copy.deepcopy(k)
    yeni.update(
        {
            "durum": yeni_durum,
            "kapatilabilir": False,
            "gecmis": [*k["gecmis"], {"durum": yeni_durum, "tarih": g.bugun, "kisi": b.ad}],
        }
    )
    if islem == "odeme_talebi_ac":
        _talepleri_kur(depo, g, ay)
    _yaz(depo, g, b, yeni, f"ay-kapanisi-{islem}")
    return yeni


def _yaz(depo, g, b, kayit: dict, islem: str) -> None:
    depo.ay_kapanisi_yaz(kayit)
    kapanislar(g)[kayit["ay"]] = kayit
    depo.denetim_yaz(
        b, islem, "SP HK Ay Kapanisi", f"{g.proje}|{kayit['ay']}", f"{ay_metni(kayit['ay'])} kapanışı: {kayit['durum']}"
    )


def _talepleri_kur(depo, g, ay: str) -> None:
    """Ayın ödeme talepleri yoksa ortakların ay toplamlarından kurar. Talep varsa dokunmaz."""
    if ay_talepleri(g, ay):
        return
    # Talebin tutarı normal satırlarla geri alma ve düzeltme satırlarının toplamıdır.
    ayin_ozetleri = [
        {**a, "toplam_hakedis": yuvarla(a["toplam_hakedis"] + g.ek_toplam(a["ortak_kodu"], ay))}
        for a in g.ortak_aylari
        if a["ay"] == ay
    ]
    yeni = ozetler.odeme_talepleri_uret(ayin_ozetleri, g.ortaklar, g.turler, sayi.ay_ekle(ay, 1))
    # Numara ay içinde bütün projeler için tektir. Sayım var olan en büyük numaradan sürer.
    onek = f"OT-{ay}-"
    en_buyuk = max((int(t["no"][len(onek) :]) for t in depo.odeme_talepleri(None) if t["no"].startswith(onek)), default=0)
    for i, t in enumerate(yeni, start=1):
        t["no"] = f"{onek}{en_buyuk + i:04d}"
        depo.odeme_talebi_yaz(t)
    g.__dict__.pop("odeme_talepleri", None)


# ---------------------------------------------------------------------------
# Karar kuyruğu (yalnız sayım). Kararların uçları `sales_partner_core.kararlar` dosyasındadır.
# ---------------------------------------------------------------------------


def _karar_ayi(adres: str):
    m = re.search(r"[?&]ay=(\d{4}-\d{2})", adres or "")
    return m.group(1) if m else None


def kapanis_karari(g):
    """Önceki ay kapanmadıysa kapanış kararı kuyruğa girer."""
    ay = g.onceki_ay
    k = kapanis_bul(g, ay)
    if not k or k["durum"] == "odeme_talebi_acildi":
        return None
    ad = ay_metni(ay)
    return {
        "proje": g.proje,
        "no": f"K-AK-{ay}",
        "tur": "ay_kapanisi",
        "baslik": f"{ad} ayını kapatın",
        "aciklama": f"{ad} ayı bitti. Bu ayın hakedişleri kapanış bekliyor.",
        "durum": "bekliyor",
        "olusturma_tarihi": f"{g.bu_ay}-01",
        "son_tarih": f"{sayi.ay_ekle(ay, 1)}-05",
        "etki_tutari": k["toplam_hakedis"],
        "adres": f"/yonetim/ay-kapanisi/{ay}",
    }


def proje_kararlari(g) -> list:
    """Projenin kuyruktaki kararları. Ödeme kararı, o ayın talepleri açılınca görünür."""
    liste = []
    for k in g.depo.kararlar(g.proje):
        if k["tur"] == "odeme_talebi":
            ay = _karar_ayi(k.get("adres"))
            if ay is not None and not talepleri_acik_mi(g, ay):
                continue
        liste.append(k)
    kapanis = kapanis_karari(g)
    if kapanis:
        liste.append(kapanis)
    return sorted(liste, key=lambda k: (0 if k["durum"] == "bekliyor" else 1, 0 if k["tur"] == "ay_kapanisi" else 1, k["no"]))


def bekleyen_karar_sayisi(g) -> int:
    return sum(1 for k in proje_kararlari(g) if k["durum"] == "bekliyor")


def ilk_bekleyen_karar_no(g):
    for k in proje_kararlari(g):
        if k["durum"] == "bekliyor":
            return k["no"]
    return None


# ---------------------------------------------------------------------------
# Kararın rolün göreceği hâli. Açıklama ve rapor uçları okur. Cümleler `sales_partner_core.kararlar` ile aynıdır.
# ---------------------------------------------------------------------------


def karar_nedeni(k: dict) -> str:
    """Kararın neden gerektiğini anlatan cümle."""
    if k["tur"] == "odeme_talebi":
        if k.get("son_tarih"):
            return f"Ödemeler {sayi.gun_metni(k['son_tarih'])} günü yapılır. Onayınız olmadan ödeme başlamaz."
        return "Onayınız olmadan ödeme başlamaz."
    if k["tur"] == "kural_seti":
        return "Taslak kural onayınız olmadan yürürlüğe girmez."
    if k["tur"] == "politika":
        return "İki belge farklı şey söylüyor. Hangisinin geçerli olduğuna siz karar verin."
    return "Ay kapanmadan ödeme talepleri açılmaz. Kapanışı ay kapanışı ekranında yapın."


def karar_etkisi(g, k: dict):
    """Kararın tutarı ve cümlesi. Ödeme kararının tutarı güncel kapanış kaydından okunur."""
    if k.get("etki_tutari") is None:
        return None
    if k["tur"] == "odeme_talebi":
        ay = _karar_ayi(k.get("adres"))
        kayit = kapanis_bul(g, ay) if ay else None
        tutar = kayit["toplam_hakedis"] if kayit else k["etki_tutari"]
        return {"tutar": tutar, "cumle": "Ortaklara KDV hariç toplam {{tutar}} ödenecek."}
    if k["tur"] == "ay_kapanisi":
        return {"tutar": k["etki_tutari"], "cumle": "Bu ay ortaklara {{tutar}} hakediş yazıldı."}
    if k["etki_tutari"] < 0:
        return {"tutar": abs(k["etki_tutari"]), "cumle": "Bu taslakla şirket {{tutar}} daha az ödeme yapardı."}
    return {"tutar": k["etki_tutari"], "cumle": "Bu taslakla şirket {{tutar}} daha fazla ödeme yapardı."}


def karar_bul(g, no: str, rol: str):
    """Projenin kuyruktaki bir kararı, rolün göreceği alanlarla. Karar yoksa `None` döner."""
    k = next((x for x in proje_kararlari(g) if x["no"] == no), None)
    if not k:
        return None
    secebilir = rol == "sahip" and k["durum"] == "bekliyor" and k["tur"] != "ay_kapanisi"
    return {
        **{a: d for a, d in k.items() if a != "proje"},
        "gecikti": k["durum"] == "bekliyor" and k.get("son_tarih") is not None and k["son_tarih"] < g.bugun,
        "neden": karar_nedeni(k),
        "etki": karar_etkisi(g, k),
        "secenekler": ["onayla", "reddet"] if secebilir else [],
    }
