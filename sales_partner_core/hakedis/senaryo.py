"""Senaryo hesabı. Taslak kuralı geçmiş veriyle dener. Saf Python'dur.

Eski tutar kayıtlı tutardır: nakit hakediş, kadrolu primi ya da ücretsiz kullanım değeri.
Yeni tutar yalnız maaş ve prim bloğu için yeniden hesaplanır.
Öteki bloklar için hesap notlarla durumu söyler.

Hesap veriyi projenin görünümünden okur. Görünüm `gorunum.Gorunum` nesnesidir.

Kaynak: ön yüz deposundaki örnek API dosyaları `kurallar.ts` ve `senaryolar.ts`.
"""

from __future__ import annotations

import copy

from sales_partner_core.bicim import kucuk

from . import kural_metni, taksit
from .sayi import ay_ekle, ay_metni, kurus, tam_sayi_yaz

MOTOR_YOK_NOTLARI = (
    "Örnek veride hesap motoru yoktur.",
    "Örnek sunucu yalnız maaş ve prim ayarlarının etkisini hesaplar.",
    "Bu taslağın öteki ayarları tutarı değiştirmez.",
)
ODEME_TAKVIMI_NOTU = "Ödeme takvimi yalnız ödeme gününü değiştirir. Toplam tutar değişmez."

# Hesabın senaryoya eklediği alanlar. Örnek dosyadaki senaryoda bu alanlar yoktur.
HESAP_ALANLARI = ("kural_surumu", "turler", "sirket_toplami", "aylar", "en_buyuk_degisiklikler", "notlar")

# ---------------------------------------------------------------------------
# Ay tutarları
# ---------------------------------------------------------------------------


def _topla(sayilar) -> float:
    """Sayıları sırayla toplar. Sıra örnek API ile aynıdır. Böylece kuruşlar aynı çıkar."""
    toplam = 0
    for s in sayilar:
        toplam += s
    return toplam


def _aylara_grupla(liste, ay, tutar) -> dict:
    """Ortak kodundan ay tutarlarına. Ay tutarları aydan tutara sözlüktür."""
    dizin: dict = {}
    for x in liste:
        aylar = dizin.setdefault(x["ortak_kodu"], {})
        aylar[ay(x)] = aylar.get(ay(x), 0) + tutar(x)
    return dizin


def _kayitli_tutarlar(g) -> dict:
    """Ödeme biçiminden kayıtlı tutarlara. Her biçimin tutarı ortak kodundan ay tutarlarına sözlüktür."""
    return {
        "nakit": _aylara_grupla(g.ortak_aylari, lambda a: a["ay"], lambda a: a["toplam_hakedis"]),
        # Değeri bilinmeyen ödül toplama eklenmez.
        "ucretsiz_kullanim": _aylara_grupla(g.oduller, lambda o: o["tarih"][:7], lambda o: o.get("deger") or 0),
        "bordro": _aylara_grupla(g.prim_satirlari, lambda k: k["ay"], lambda k: k["prim"]),
    }


def _yeni_prim_aylari(g, ortak_kodu: str, ayar: dict) -> dict:
    """Kadrolu primini yeni ayarla hesaplar. Yuvarlama örnek veriyle aynıdır."""
    aylar: dict = {}
    for k in g.prim_satirlari:
        if k["ortak_kodu"] != ortak_kodu:
            continue
        prim = kurus(max(0, k["ciro"] - k["maas"] * ayar["kota_carpani"]) * ayar["prim_orani"])
        aylar[k["ay"]] = aylar.get(k["ay"], 0) + prim
    return aylar


def satir(etiket: str, eski, yeni, kod=None) -> dict:
    """Senaryo satırı. Eski ve yeni tutar kuruşa yuvarlanır."""
    e = kurus(eski)
    y = kurus(yeni)
    s = {} if kod is None else {"kod": kod}
    s.update(
        {"etiket": etiket, "eski_tutar": tam_sayi_yaz(e), "yeni_tutar": tam_sayi_yaz(y), "fark": tam_sayi_yaz(kurus(y - e))}
    )
    return s


def _toplam_satiri(etiket: str, satirlar) -> dict:
    return satir(etiket, _topla(s["eski_tutar"] for s in satirlar), _topla(s["yeni_tutar"] for s in satirlar))


def en_buyukler(satirlar) -> list:
    """Farkı en büyük beş satır. Farkı sıfır olan satır listeye girmez."""
    return sorted((s for s in satirlar if s["fark"] != 0), key=lambda s: -abs(s["fark"]))[:5]


def ilk_veri_ayi(g) -> str:
    """Projenin ilk veri ayı. Senaryo dönemi bu aydan bu aya kadardır."""
    aylar = sorted(p["ay"] for p in g.proje_aylari if p["proje"] == g.proje)
    return aylar[0] if aylar else g.bu_ay


def _ay_araligi(ilk: str, son: str) -> list:
    aylar = []
    ay = ilk
    while ay <= son:
        aylar.append(ay)
        ay = ay_ekle(ay, 1)
    return aylar


# ---------------------------------------------------------------------------
# Hesap
# ---------------------------------------------------------------------------


def prim_ayari(kural):
    """Kuralın maaş ve prim ayarı. Blok yoksa ya da ayar yanlışsa `None` döner."""
    if not kural:
        return None
    ayarlar = next((b.get("ayarlar") for b in kural["bloklar"] if b["tur"] == "maas-prim"), None)
    if not kural_metni.nesne_mi(ayarlar):
        return None
    carpan, oran = ayarlar.get("kota_carpani"), ayarlar.get("prim_orani")
    if not kural_metni.sayi_mi(carpan) or carpan < 0 or not kural_metni.oran_mi(oran):
        return None
    return {"kota_carpani": carpan, "prim_orani": oran}


def _tur_hesapla(g, kayitli_tutarlar: dict, tur: dict, prim) -> dict:
    """Türün ortaklarını satır satır hesaplar. Ayların toplamını da verir."""
    # Ödeme biçimi bilinmiyorsa tür nakit sayılır.
    kayitli = kayitli_tutarlar.get(tur.get("odeme_bicimi"), kayitli_tutarlar["nakit"])
    eski_toplam: dict = {}
    yeni_toplam: dict = {}
    satirlar = []
    for o in g.ortak_listesi:
        if o["tur"] != tur["kod"]:
            continue
        eski = kayitli.get(o["kod"], {})
        yeni = _yeni_prim_aylari(g, o["kod"], prim) if prim is not None else eski
        for ay, t in eski.items():
            eski_toplam[ay] = eski_toplam.get(ay, 0) + t
        for ay, t in yeni.items():
            yeni_toplam[ay] = yeni_toplam.get(ay, 0) + t
        satirlar.append(satir(o["ad"], _topla(eski.values()), _topla(yeni.values()), o["kod"]))
    return {"satirlar": satirlar, "eski_aylar": eski_toplam, "yeni_aylar": yeni_toplam}


def hesapla(g, tur_kodu: str, surum) -> dict:
    """Türün `surum` numaralı kuralını projenin geçmiş verisiyle dener.

    `surum` boşsa yeni tutar eski tutarla aynıdır.
    """
    tur = next((t for t in g.turler if t["kod"] == tur_kodu), None)
    if tur is None:
        raise ValueError(f"Bilinmeyen ortak türü: {tur_kodu}")
    kural = None if surum is None else kural_metni.kural_bul(g.kural_setleri, tur_kodu, surum)
    # Bu hesap yalnız kadrolu primini yeniden hesaplar.
    prim = prim_ayari(kural) if tur.get("odeme_bicimi") == "bordro" else None
    kayitli = _kayitli_tutarlar(g)

    denenen = _tur_hesapla(g, kayitli, tur, prim)
    toplam = _toplam_satiri("Toplam", denenen["satirlar"])
    tur_satirlari = []
    for t in g.turler:
        if t["kod"] == tur_kodu:
            tur_satirlari.append({**toplam, "kod": t["kod"], "etiket": t["ad"]})
            continue
        eski = _toplam_satiri(t["ad"], _tur_hesapla(g, kayitli, t, None)["satirlar"])["eski_tutar"]
        tur_satirlari.append(satir(t["ad"], eski, eski, t["kod"]))
    ilk = ilk_veri_ayi(g)
    aylar = []
    for ay in _ay_araligi(ilk, g.bu_ay):
        s = satir(ay, denenen["eski_aylar"].get(ay, 0), denenen["yeni_aylar"].get(ay, 0))
        aylar.append({"ay": ay, "eski_tutar": s["eski_tutar"], "yeni_tutar": s["yeni_tutar"], "fark": s["fark"]})
    notlar = [] if prim is not None else list(MOTOR_YOK_NOTLARI)
    if kural and any(b["tur"] == taksit.BLOK for b in kural["bloklar"]):
        notlar.append(ODEME_TAKVIMI_NOTU)
    return {
        "satirlar": denenen["satirlar"],
        "toplam": toplam,
        "turler": tur_satirlari,
        "sirket_toplami": _toplam_satiri("Bütün türler", tur_satirlari),
        "aylar": aylar,
        "en_buyuk_degisiklikler": en_buyukler(denenen["satirlar"]),
        "notlar": notlar,
        "donem_baslangic": ilk,
        "donem_bitis": g.bu_ay,
    }


# ---------------------------------------------------------------------------
# Senaryo kaydı
# ---------------------------------------------------------------------------


def numarasi(no) -> float:
    """`S-0003` numarasındaki sayı. Numara okunamazsa sıfır döner."""
    metin = no[2:] if isinstance(no, str) and no.startswith("S-") else no
    return kural_metni.js_sayisi(metin) or 0


def sonraki_no(senaryolar) -> str:
    """Bütün projelerdeki en büyük numaradan sonraki numara."""
    son = max([0, *(numarasi(s["no"]) for s in senaryolar)])
    return f"S-{str(tam_sayi_yaz(float(son + 1))).rjust(4, '0')}"


def ozet_cumlesi(tur_adi: str, ilk: str, son: str, fark) -> str:
    """Senaryonun sonucunu tek cümleyle anlatır."""
    donem = f"{ay_metni(ilk)} ile {ay_metni(son)} arasında"
    if fark == 0:
        return f"Bu taslak {donem} ödenen toplamı değiştirmezdi."
    yon = "daha az" if fark < 0 else "daha fazla"
    return f"Bu taslakla {donem} {kucuk(tur_adi)} ortaklarına {kural_metni.para(abs(fark))} {yon} ödenirdi."


def yeni_senaryo(g, no: str, tur: dict, kural: dict) -> dict:
    """Taslağı dener ve senaryo kaydını kurar. Sonuç hemen hazırdır."""
    hesap = hesapla(g, tur["kod"], kural["surum"])
    yururlukte = kural_metni.yururlukteki_kural(g.kural_setleri, tur["kod"])
    return {
        "no": no,
        "baslik": f"{tur['ad']} sürüm {kural['surum']} taslağı",
        "aciklama": (
            f"Bu senaryo sürüm {kural['surum']} taslağını geçmiş veriyle dener. "
            "Sonucu yürürlükteki kuralla karşılaştırır."
        ),
        "durum": "tamamlandi",
        "proje": g.proje,
        "tur": tur["kod"],
        "eski_kural": f"Sürüm {yururlukte['surum']}: {yururlukte['aciklama']}" if yururlukte else "Yürürlükte sürüm yok.",
        "yeni_kural": f"Sürüm {kural['surum']} taslağı: {kural['aciklama']}",
        "kural_surumu": kural["surum"],
        **hesap,
        "ozet_cumlesi": ozet_cumlesi(tur["ad"], hesap["donem_baslangic"], hesap["donem_bitis"], hesap["toplam"]["fark"]),
    }


def eksik_mi(senaryo: dict) -> bool:
    """Senaryoda hesabın eklediği alanlardan biri yok mu? Örnek dosyadaki senaryo böyledir."""
    return any(a not in senaryo for a in HESAP_ALANLARI)


def calistigi_surum(kural_setleri, senaryo: dict):
    """Senaryonun çalıştığı kural sürümü. `kural_setleri` senaryonun projesinin kural setleridir.

    Önce son senaryosu bu senaryo olan sürüme bakılır. Yoksa türün taslağı seçilir.
    """
    if "kural_surumu" in senaryo:
        return senaryo["kural_surumu"]
    turun = [k for k in kural_setleri if k["tur"] == senaryo["tur"]]
    for k in turun:
        if k.get("son_senaryo_no") == senaryo["no"]:
            return k["surum"]
    for k in turun:
        if k["durum"] == "taslak":
            return k["surum"]
    return None


def zenginlestir(g, senaryo: dict) -> dict:
    """Eksik alanları aynı hesapla tamamlar. Kayıttaki satırlar, toplam ve cümle korunur.

    `g` senaryonun projesinin görünümüdür. Verilen kayıt değişmez, kopyası döner.
    """
    surum = calistigi_surum(g.kural_setleri, senaryo)
    hesap = hesapla(g, senaryo["tur"], surum)
    kodlar: dict = {}
    for h in hesap["satirlar"]:
        kodlar.setdefault(h["etiket"], h["kod"])
    yeni = copy.deepcopy(senaryo)
    yeni["satirlar"] = [{"kod": kodlar[r["etiket"]], **r} if r["etiket"] in kodlar else r for r in yeni["satirlar"]]
    ekler = {
        "kural_surumu": surum,
        "turler": hesap["turler"],
        "sirket_toplami": hesap["sirket_toplami"],
        "aylar": hesap["aylar"],
        "en_buyuk_degisiklikler": en_buyukler(yeni["satirlar"]),
        "notlar": hesap["notlar"],
    }
    for alan, deger in ekler.items():
        yeni.setdefault(alan, deger)
    return yeni
