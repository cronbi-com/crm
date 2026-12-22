"""Satış ortaklığı simülasyonu, 2. sürüm. iStoc ve Segika birlikte.

Kaynak: github.com/karacaismail/19ekim, origin/main (17 Kasım 2026). Ayrıntı: KURAL_INCELEMESI.md.

Kullanıcı kararları (18 Kasım 2026 Çarşamba):
  1. Kotayı belirleyen aylık ciro, ortağın o ayki bütün tahsilatıdır.
  2. Mevcut müşteri nakit almaz. Ücretsiz kullanım alır (3 Kasım kuralı).
  3. Kadrolu uzman kotayı aşarsa aşan cironun %15'ini prim alır.
  4. Segika çözüm ortağı yeni ortak plana göre kazanır.

Motorun yorumları (depoda kesin yazmayanlar):
  - Müşterinin ilk 12 ayı satış ayı dahil 0.-11. aydır. Sonraki dönemler 12.-23., 24.-35. aydır.
  - İlk 12 ayda ödemeye, ortağın o ayki seviye oranı uygulanır. Sonraki yıllarda azalan oran uygulanır.
  - K1 kuralı: ortak işe başladığı ilk 12 ayın herhangi birinde K1 eşiğini geçmelidir.
  - Tanıştırma ile satış arası 6 ayı geçerse tanıştırma geçersizdir.
  - Mevcut müşterinin getirdiği müşteri yıllık paket alır. Yeni müşteri 1 ay ücretsiz kullanır.
    Müşteri 60 gün kalırsa tavsiye eden 2 ay ücretsiz kullanım kazanır. Yılda en çok 3 tavsiye ödüllenir.
  - Hakediş ödeme zamanı (eski %70 ve %30 kuralı) hesaba katılmadı. Bu konu kararsızdır.
"""
from __future__ import annotations

import csv
import json
import math
import random
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

TOHUM = 19_2026_2
BUGUN = date(2026, 11, 18)
BASLANGIC_AY = (2024, 5)
AY_SAYISI = 31
KUR = 55.31

PLAN_ORTAK = {
    "kapatir": {"esik": [30_000, 70_000, 120_000], "taban": 0.15, "artis": [0.05, 0.05, 0.05], "gecmis": [0.10, 0.07, 0.05, 0.0]},
}
TANISTIR_ESIK = {"istoc": [30_000, 60_000, 100_000], "segika": [30_000, 70_000, 100_000]}
TANISTIR = {"taban": 0.0, "artis": [0.07, 0.03, 0.05], "gecmis": [0.05, 0.025, 0.0, 0.0]}
GECERLILIK_AY = 6
KADROLU_KOTA_CARPAN = 2.5
KADROLU_PRIM = 0.15
TAVSIYE = {"kredi_ay": 2, "yeni_kredi_ay": 1, "yillik_sinir": 3, "kalma_gun": 60}

ROLLER = {"cozum": "Çözüm ortağı", "kadrolu": "Kadrolu uzman", "musteri": "Mevcut müşteri", "elci": "Marka elçisi"}
PERFORMANS = ["yildiz"] * 2 + ["iyi"] * 3 + ["orta"] * 4 + ["zayif"] * 2 + ["pasif"]
HIZ = {
    "cozum": {"yildiz": 2.4, "iyi": 1.3, "orta": 0.6, "zayif": 0.25, "pasif": 0.03},
    "kadrolu": {"yildiz": 2.0, "iyi": 1.5, "orta": 1.0, "zayif": 0.55, "pasif": 0.25},
    "elci": {"yildiz": 1.6, "iyi": 0.8, "orta": 0.4, "zayif": 0.15, "pasif": 0.02},
    "musteri": {"yildiz": 0.45, "iyi": 0.28, "orta": 0.14, "zayif": 0.06, "pasif": 0.0},
}
PROJE_HIZ = {"istoc": 0.8, "segika": 1.0}
AYLIK_KAYIP = {"yildiz": 0.025, "iyi": 0.03, "orta": 0.04, "zayif": 0.06, "pasif": 0.06}
YILLIK_YENILEMEME = 0.25
IADE_ORANI = 0.03
COZUM_KAPATIR_ORANI = 0.15
TANISTIRMA_GECIKME = [0, 0, 0, 1, 1, 1, 2, 2, 3, 4, 5, 7, 8]  # ay

SEGIKA_PAKET = {"ikisi": 2_600, "tesvik": 1_850, "otomasyon": 1_600}
SEGIKA_KADEME = [(500, 0.0), (2_000, 0.2), (10_000, 0.35), (math.inf, 0.5)]
SEGIKA_CALISAN = [25, 25, 50, 50, 75, 100, 100, 150, 200, 300, 400, 600, 900, 1500]

ADLAR = ["Ahmet", "Mehmet", "Ayşe", "Fatma", "Mustafa", "Zeynep", "Emre", "Elif", "Burak", "Selin", "Can", "Deniz",
         "Hakan", "Merve", "Oğuz", "Ebru", "Serkan", "Gizem", "Tolgahan", "Büşra", "Kerem", "Esra", "Murat", "Derya",
         "Onur", "Pınar", "Volkan", "Sibel", "Barış", "Gamze", "Cem", "Özge", "Sinan", "İrem", "Kaan", "Nazlı",
         "Uğur", "Ceren", "Erkan", "Tuğba", "Levent", "Aslı", "Okan", "Melis", "Taner", "Seda", "Yiğit", "Hande"]
SOYADLAR = ["Yılmaz", "Kaya", "Demir", "Şahin", "Çelik", "Yıldız", "Aydın", "Öztürk", "Arslan", "Doğan", "Kılıç", "Aslan",
            "Çetin", "Koç", "Kurt", "Özdemir", "Polat", "Erdoğan", "Güneş", "Aksoy", "Bulut", "Keskin", "Ünal", "Tekin"]
FIRMA = {"istoc": ["Tekstil", "Ayakkabı", "Hırdavat", "Elektrik", "Mobilya", "Gıda", "Ambalaj", "Kozmetik", "Oto Yedek", "Züccaciye"],
         "segika": ["Lojistik", "İnşaat", "Plastik", "Metal", "Tekstil San.", "Gıda San.", "Otomotiv", "Kimya", "Enerji", "Hizmet"]}
ASCII = str.maketrans("çğıöşüÇĞİÖŞÜ", "cgiosuCGIOSU")


def ay_ekle(y, m, n):
    t = y * 12 + (m - 1) + n
    return t // 12, t % 12 + 1


def ay_str(i):
    y, m = ay_ekle(*BASLANGIC_AY, i)
    return f"{y:04d}-{m:02d}"


def gun(i, rnd):
    y, m = ay_ekle(*BASLANGIC_AY, i)
    ust = BUGUN.day - 1 if (y, m) == (BUGUN.year, BUGUN.month) else 28
    return date(y, m, rnd.randint(1, ust)).isoformat()


def poisson(rnd, lam):
    if lam <= 0:
        return 0
    l, k, p = math.exp(-lam), 0, 1.0
    while True:
        p *= rnd.random()
        if p <= l:
            return k
        k += 1


def segika_aylik(paket, calisan):
    kisi = max(25, math.ceil(calisan / 25) * 25)
    kisi_basi = SEGIKA_PAKET[paket] / 25
    alt, top = 0, 0.0
    for ust, ind in SEGIKA_KADEME:
        bu = max(0, min(kisi, ust) - alt)
        top += bu * kisi_basi * (1 - ind)
        alt = ust
        if alt >= kisi:
            break
    return round(top, 2)


def kademe(esik, artis, taban, ciro):
    r, k = taban, 0
    for i, e in enumerate(esik):
        if ciro < e:
            break
        k, r = i + 1, r + artis[i]
    return round(r, 4), k


def uret_proje(proje, rnd, isim_havuzu):
    ortaklar = []
    for ri, rol in enumerate(ROLLER):
        perf = PERFORMANS[:]
        rnd.shuffle(perf)
        for j in range(12):
            bas = 0 if j == 0 else 30 if j == 11 else min(29, max(1, round(j * 30 / 11) + ri - 1))
            ad, soyad = isim_havuzu.pop()
            oid = f"{proje}-{rol}-{j + 1:02d}"
            ortaklar.append({"id": oid, "proje": proje, "rol": rol, "rol_adi": ROLLER[rol], "ad": f"{ad} {soyad}",
                             "eposta": f"{(ad + '.' + soyad).translate(ASCII).lower()}.{proje}@localhost.test",
                             "baslangic_i": bas, "baslangic_ay": ay_str(bas), "baslangic_tarihi": gun(bas, rnd), "performans": perf[j],
                             "maas": (60_000 if perf[j] in ("yildiz", "iyi") else 50_000) if rol == "kadrolu" else None})
    kadrolular = [o for o in ortaklar if o["rol"] == "kadrolu"]
    cozumler = [o for o in ortaklar if o["rol"] == "cozum"]
    on = "IST" if proje == "istoc" else "SEG"
    musteriler, odemeler, iadeler = [], [], []
    no = 0
    for o in ortaklar:
        for i in range(o["baslangic_i"], AY_SAYISI):
            lam = HIZ[o["rol"]][o["performans"]] * PROJE_HIZ[proje] * (0.5 if i - o["baslangic_i"] < 2 else 1.0)
            for _ in range(poisson(rnd, lam)):
                tanistiran, satis_i, gecikme = None, i, 0
                if o["rol"] in ("cozum", "kadrolu"):
                    kapatan = o["id"]
                else:
                    tanistiran = o["id"]
                    gecikme = rnd.choice(TANISTIRMA_GECIKME)
                    satis_i = i + gecikme
                    if satis_i >= AY_SAYISI:
                        continue  # Henüz satışa dönmedi
                    havuz = cozumler if rnd.random() < COZUM_KAPATIR_ORANI else kadrolular
                    adaylar = [k for k in havuz if k["baslangic_i"] <= satis_i] or [k for k in kadrolular if k["baslangic_i"] <= satis_i]
                    if not adaylar:
                        continue
                    kapatan = rnd.choice(adaylar)["id"]
                no += 1
                yillik = o["rol"] == "musteri"
                if proje == "istoc":
                    aylik = round(399 * KUR, 2)
                    paket, calisan = "iStoc", None
                else:
                    paket = rnd.choices(list(SEGIKA_PAKET), weights=[5, 3, 2])[0]
                    calisan = rnd.choice(SEGIKA_CALISAN)
                    aylik = segika_aylik(paket, calisan)
                tanistirma_tarihi = gun(i, rnd) if tanistiran else None
                satis_tarihi = gun(satis_i, rnd)
                if tanistirma_tarihi and satis_tarihi < tanistirma_tarihi:
                    satis_tarihi = tanistirma_tarihi
                m = {"id": f"{on}-{no:04d}", "proje": proje, "ad": f"{rnd.choice(SOYADLAR)} {rnd.choice(FIRMA[proje])}",
                     "paket": paket, "calisan": calisan, "aylik_fiyat": aylik, "odeme_tipi": "yillik" if yillik else "aylik",
                     "tanistiran": tanistiran, "tanistirma_tarihi": tanistirma_tarihi, "tanistirma_gecikme_ay": gecikme,
                     "tanistirma_gecerli": bool(tanistiran) and gecikme <= GECERLILIK_AY,
                     "kapatan": kapatan, "satis_i": satis_i, "satis_ay": ay_str(satis_i), "satis_tarihi": satis_tarihi,
                     "iade": False, "ayrilma_tarihi": None}
                sd = date.fromisoformat(satis_tarihi)
                if yillik:
                    # Yeni müşteri 1 ay ücretsiz kullanır. Yıllık paket iStoc'ta 10 ay, Segika'da 12 ay bedelidir.
                    tutar = round(aylik * (10 if proje == "istoc" else 12), 2)
                    n = 0
                    while True:
                        ai = satis_i + 1 + 12 * n  # 1 ay ücretsiz
                        if ai >= AY_SAYISI:
                            break
                        y, mm = ay_ekle(*BASLANGIC_AY, ai)
                        d = date(y, mm, min(28, sd.day))
                        if d >= BUGUN:
                            break
                        pid = f"{m['id']}-Y{n}"
                        odemeler.append({"id": pid, "musteri": m["id"], "proje": proje, "tarih": d.isoformat(), "ay": ay_str(ai),
                                         "ay_i": ai, "yil": n, "tutar": tutar})
                        if n == 0 and rnd.random() < IADE_ORANI:
                            m["iade"] = True
                            iadeler.append({"id": f"IADE-{pid}", "odeme": pid, "musteri": m["id"], "proje": proje,
                                            "tarih": min(d + timedelta(days=20), BUGUN - timedelta(days=1)).isoformat(), "tutar": tutar})
                            m["ayrilma_tarihi"] = (d + timedelta(days=20)).isoformat()
                            break
                        if rnd.random() < YILLIK_YENILEMEME:
                            m["ayrilma_tarihi"] = date(*ay_ekle(*BASLANGIC_AY, ai + 12), 1).isoformat()
                            break
                        n += 1
                else:
                    for k in range(AY_SAYISI - satis_i):
                        ai = satis_i + k
                        y, mm = ay_ekle(*BASLANGIC_AY, ai)
                        d = date(y, mm, min(28, sd.day))
                        if d >= BUGUN:
                            break
                        pid = f"{m['id']}-{k:02d}"
                        odemeler.append({"id": pid, "musteri": m["id"], "proje": proje, "tarih": d.isoformat(), "ay": ay_str(ai),
                                         "ay_i": ai, "yil": k // 12, "tutar": aylik})
                        if k == 0 and rnd.random() < IADE_ORANI:
                            m["iade"] = True
                            iadeler.append({"id": f"IADE-{pid}", "odeme": pid, "musteri": m["id"], "proje": proje,
                                            "tarih": min(d + timedelta(days=5), BUGUN - timedelta(days=1)).isoformat(), "tutar": aylik})
                            m["ayrilma_tarihi"] = (d + timedelta(days=5)).isoformat()
                            break
                        if k >= 1 and rnd.random() < AYLIK_KAYIP[o["performans"]]:
                            m["ayrilma_tarihi"] = d.isoformat()
                            break
                musteriler.append(m)
    return ortaklar, musteriler, odemeler, iadeler


def hesapla(proje, ortaklar, musteriler, odemeler, iadeler):
    ort = {o["id"]: o for o in ortaklar}
    mus = {m["id"]: m for m in musteriler}
    iadeli = {i["odeme"] for i in iadeler}
    tes = TANISTIR_ESIK[proje]

    def nakit_katki(kisi, m):
        rol = ort[kisi]["rol"]
        if rol in ("kadrolu", "musteri"):
            return None
        if kisi == m["tanistiran"]:
            return "tanistir" if m["tanistirma_gecerli"] else None
        return "kapatir"

    # Aylık ciro: kişinin o ay tahsil edilen bütün ödemeleri (karar 1). Kadrolu için de aynı tanım.
    ciro = defaultdict(float)
    for p in odemeler:
        if p["id"] in iadeli:
            continue
        m = mus[p["musteri"]]
        if m["kapatan"]:
            ciro[(m["kapatan"], p["ay_i"])] += p["tutar"]
        if m["tanistiran"] and m["tanistirma_gecerli"]:
            ciro[(m["tanistiran"], p["ay_i"])] += p["tutar"]

    def oran(tur, kisi, ai):
        c = ciro[(kisi, ai)]
        if tur == "kapatir":
            p = PLAN_ORTAK["kapatir"]
            return kademe(p["esik"], p["artis"], p["taban"], c)
        return kademe(tes, TANISTIR["artis"], TANISTIR["taban"], c)

    k1 = {}
    for o in ortaklar:
        if o["rol"] not in ("cozum", "elci"):
            continue
        tur = "kapatir" if o["rol"] == "cozum" else "tanistir"
        e1 = PLAN_ORTAK["kapatir"]["esik"][0] if tur == "kapatir" else tes[0]
        k1[o["id"]] = any(ciro[(o["id"], i)] >= e1 for i in range(o["baslangic_i"], min(AY_SAYISI, o["baslangic_i"] + 12)))

    hakedis = []
    for p in odemeler:
        if p["id"] in iadeli:
            continue
        m = mus[p["musteri"]]
        tan = m["tanistiran"] if (m["tanistiran"] and m["tanistirma_gecerli"] and ort[m["tanistiran"]]["rol"] == "elci") else None
        for kisi in (m["tanistiran"], m["kapatan"]):
            if not kisi:
                continue
            tur = nakit_katki(kisi, m)
            if not tur:
                continue
            y = p["yil"]
            if y == 0:
                r, kota = oran(tur, kisi, p["ay_i"])
                if tur == "kapatir" and tan:
                    r = max(0.0, round(r - oran("tanistir", tan, p["ay_i"])[0], 4))
                donem = "ilk_12_ay"
            else:
                g = PLAN_ORTAK["kapatir"]["gecmis"] if tur == "kapatir" else TANISTIR["gecmis"]
                r, kota = g[min(3, y - 1)], None
                if tur == "kapatir" and tan:
                    r = max(0.0, round(r - TANISTIR["gecmis"][min(3, y - 1)], 4))
                if not k1[kisi]:
                    r = 0.0
                donem = f"{y + 1}_yil"
            if r <= 0:
                continue
            hakedis.append({"proje": proje, "ortak": kisi, "rol": ort[kisi]["rol"], "ay": p["ay"], "tarih": p["tarih"], "odeme": p["id"],
                            "musteri": m["id"], "katki": tur, "donem": donem, "kota": "" if kota is None else kota,
                            "kisi_aylik_ciro": round(ciro[(kisi, p["ay_i"])], 2), "odeme_tutari": p["tutar"], "oran": r,
                            "hakedis": round(p["tutar"] * r, 2)})

    # Kadrolu uzman: maaş, kota ve kota üstü %15 prim (karar 3)
    kadrolu = []
    for o in ortaklar:
        if o["rol"] != "kadrolu":
            continue
        kota = o["maas"] * KADROLU_KOTA_CARPAN
        for i in range(o["baslangic_i"], AY_SAYISI):
            c = ciro[(o["id"], i)]
            kadrolu.append({"proje": proje, "ortak": o["id"], "ay": ay_str(i), "maas": o["maas"], "kota": kota, "ciro": round(c, 2),
                            "kota_tamam": c >= kota, "prim": round(max(0.0, c - kota) * KADROLU_PRIM, 2)})

    # Mevcut müşteri: ücretsiz kullanım (karar 2)
    odul = []
    yil_sayac = defaultdict(int)
    for m in sorted(musteriler, key=lambda x: x["satis_tarihi"]):
        t = m["tanistiran"]
        if not t or ort[t]["rol"] != "musteri" or not m["tanistirma_gecerli"]:
            continue
        ilk = next((p for p in odemeler if p["musteri"] == m["id"]), None)
        if not ilk or m["iade"]:
            durum = "kosul_yok"
        else:
            bitis = date.fromisoformat(ilk["tarih"]) + timedelta(days=TAVSIYE["kalma_gun"])
            ayrildi = m["ayrilma_tarihi"] and date.fromisoformat(m["ayrilma_tarihi"]) < bitis
            if bitis >= BUGUN:
                durum = "bekliyor"
            elif ayrildi:
                durum = "kosul_yok"
            elif yil_sayac[(t, bitis.year)] >= TAVSIYE["yillik_sinir"]:
                durum = "sinir_doldu"
            else:
                yil_sayac[(t, bitis.year)] += 1
                durum = "kazandi"
        odul.append({"proje": proje, "ortak": t, "musteri": m["id"], "tarih": m["satis_tarihi"], "durum": durum,
                     "tavsiye_eden_ucretsiz_ay": TAVSIYE["kredi_ay"] if durum == "kazandi" else 0,
                     "yeni_musteri_ucretsiz_ay": TAVSIYE["yeni_kredi_ay"],
                     "deger_tl": round(TAVSIYE["kredi_ay"] * m["aylik_fiyat"], 2) if durum == "kazandi" else 0.0})
    return hakedis, kadrolu, odul, k1


def main():
    rnd = random.Random(TOHUM)
    havuz = rnd.sample([(a, s) for a in ADLAR for s in SOYADLAR], 96)
    veri = {"kaynak": "19ekim origin/main 17 Kasım 2026", "bugun": BUGUN.isoformat(), "ortaklar": [], "musteriler": [], "odemeler": [],
            "iadeler": [], "kadrolu": [], "odul": []}
    hak = []
    k1_hepsi = {}
    for proje in ("istoc", "segika"):
        o, m, p, i = uret_proje(proje, rnd, havuz)
        h, k, od, k1 = hesapla(proje, o, m, p, i)
        for a, b in (("ortaklar", o), ("musteriler", m), ("odemeler", p), ("iadeler", i), ("kadrolu", k), ("odul", od)):
            veri[a] += b
        hak += h
        k1_hepsi.update(k1)
    kl = Path(__file__).parent
    with open(kl / "plan2_hakedis.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(hak[0]))
        w.writeheader()
        w.writerows(hak)
    (kl / "veri2.json").write_text(json.dumps(veri, ensure_ascii=False, indent=1), encoding="utf-8")

    iadeli = {i["odeme"] for i in veri["iadeler"]}
    ozet = {"proje": {}, "ortak": {}}
    for proje in ("istoc", "segika"):
        ps = [p for p in veri["odemeler"] if p["proje"] == proje and p["id"] not in iadeli]
        kd = [k for k in veri["kadrolu"] if k["proje"] == proje]
        od = [x for x in veri["odul"] if x["proje"] == proje]
        rol = {}
        for r in ROLLER:
            hs = [h for h in hak if h["proje"] == proje and h["rol"] == r]
            rol[ROLLER[r]] = round(sum(h["hakedis"] for h in hs), 2)
        rol["Kadrolu uzman"] = {"maas": sum(k["maas"] for k in kd), "prim": round(sum(k["prim"] for k in kd), 2),
                                "kota_tamam_ay": sum(k["kota_tamam"] for k in kd), "ay": len(kd)}
        rol["Mevcut müşteri"] = {"nakit": 0, "kazanilan_tavsiye": sum(x["durum"] == "kazandi" for x in od),
                                 "ucretsiz_ay": sum(x["tavsiye_eden_ucretsiz_ay"] for x in od),
                                 "ucretsiz_kullanim_degeri": round(sum(x["deger_tl"] for x in od), 2),
                                 "durumlar": {d: sum(x["durum"] == d for x in od) for d in ("kazandi", "kosul_yok", "sinir_doldu", "bekliyor")}}
        ms = [m for m in veri["musteriler"] if m["proje"] == proje]
        ozet["proje"][proje] = {"musteri": len(ms), "odeme": len(ps), "iade": sum(1 for i in veri["iadeler"] if i["proje"] == proje),
                                "ciro": round(sum(p["tutar"] for p in ps), 2),
                                "gecersiz_tanistirma": sum(1 for m in ms if m["tanistiran"] and not m["tanistirma_gecerli"]),
                                "rol": rol, "nakit_hakedis": round(sum(h["hakedis"] for h in hak if h["proje"] == proje), 2)}
    for o in veri["ortaklar"]:
        h = sum(x["hakedis"] for x in hak if x["ortak"] == o["id"])
        ozet["ortak"][o["id"]] = {"ad": o["ad"], "rol": o["rol_adi"], "baslangic": o["baslangic_ay"], "performans": o["performans"],
                                  "nakit_hakedis": round(h, 2), "k1_ilk12": k1_hepsi.get(o["id"]),
                                  "prim": round(sum(k["prim"] for k in veri["kadrolu"] if k["ortak"] == o["id"]), 2) if o["rol"] == "kadrolu" else None,
                                  "ucretsiz_ay": sum(x["tavsiye_eden_ucretsiz_ay"] for x in veri["odul"] if x["ortak"] == o["id"]) if o["rol"] == "musteri" else None}
    (kl / "ozet2.json").write_text(json.dumps(ozet, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(ozet["proje"], ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
