"""Aylık özetler ve türetilen kayıtlar. Saf Python'dur.

Özetler hakediş satırlarından ve prim satırlarından hesaplanır. Ayrı bir tabloda tutulmaz.
Böylece aynı bilgi iki yerde durmaz.

Kaynak: ön yüz deposundaki `scripts/fixtur-uret.mjs` dosyasının `uret` işlevi.
"""

from __future__ import annotations

from . import motor, sayi
from .sayi import ay_metni, gun_metni, kurus


def projesi(hesap: motor.Hesap, ortak_kodu: str) -> str:
    """Ortağın projesi. Proje ortağın kaydından okunur.

    Eski kod projeyi ortak kodunun ilk parçasından buluyordu: `istoc-cozum-05` kodunda `istoc`.
    Projenin kodu tire taşıyabilir. `great-doers-cozum-01` kodunda ilk parça `great` olur, proje değil.
    Kaydı olmayan ortakta eski kural kalır: kodun ilk parçası.
    """
    ortak = hesap.ortaklar.get(ortak_kodu)
    return (ortak or {}).get("proje") or ortak_kodu.split("-")[0]


# ---------------------------------------------------------------------------
# Ortakların ve projelerin ayları
# ---------------------------------------------------------------------------


def ortak_aylari(hesap: motor.Hesap, satirlar, prim_satirlari) -> list:
    """Her ortağın her ayı: toplam hakediş, satır sayısı, tahsilat, seviye ve sonraki seviye.

    Kadrolu uzmanın ayında toplam hakediş o ayın primidir.
    Geri alma ve düzeltme satırları bu toplama girmez. Onları `ek_toplam` verir.
    """
    kayitlar: dict = {}
    for s in satirlar:
        if s.get("satir_turu", "hakedis") != "hakedis":
            continue
        anahtar = (s["ortak_kodu"], s["ay"])
        k = kayitlar.get(anahtar)
        if k is None:
            k = kayitlar[anahtar] = {
                "ortak_kodu": s["ortak_kodu"],
                "ay": s["ay"],
                "toplam": 0.0,
                "satir_sayisi": 0,
                "tahsilat": s["kisi_aylik_ciro"],
                "katki": s["katki"],
            }
        k["toplam"] += s["hakedis"]
        k["satir_sayisi"] += 1
    for p in prim_satirlari:
        kayitlar[(p["ortak_kodu"], p["ay"])] = {
            "ortak_kodu": p["ortak_kodu"],
            "ay": p["ay"],
            "toplam": p["prim"],
            "satir_sayisi": 0,
            "tahsilat": p["ciro"],
            "katki": None,
        }
    sonuc = []
    for anahtar in sorted(kayitlar):
        k = kayitlar[anahtar]
        seviye = oran = sonraki_kalan = sonraki_oran = None
        if k["katki"]:
            kural = hesap.kural_seti(k["ortak_kodu"], sayi.ayin_son_gunu(k["ay"]))
            kademe = ((motor.blok_ayarlari(kural, "kota") or {}).get(k["katki"])) or {}
            esikler = kademe.get("esikler") or []
            oranlar = kademe.get("oranlar") or []
            if oranlar:
                seviye = motor.seviye_bul(esikler, k["tahsilat"])
                oran = oranlar[seviye]
                if seviye < len(esikler):
                    sonraki_kalan = kurus(esikler[seviye] - k["tahsilat"])
                    sonraki_oran = oranlar[seviye + 1]
        sonuc.append(
            {
                "ortak_kodu": k["ortak_kodu"],
                "ay": k["ay"],
                "toplam_hakedis": kurus(k["toplam"]),
                "satir_sayisi": k["satir_sayisi"],
                "tahsilat": kurus(k["tahsilat"]),
                "katki": k["katki"],
                "kota_seviyesi": seviye,
                "oran": oran,
                "sonraki_seviye_kalan": sonraki_kalan,
                "sonraki_oran": sonraki_oran,
                "odeme_tarihi": sayi.odeme_tarihi(k["ay"]),
            }
        )
    return sonuc


def proje_aylari(hesap: motor.Hesap, satirlar, prim_satirlari) -> list:
    """Her projenin her ayı: tahsilat, nakit hakediş, kadrolu maaş ve prim, şirkete kalan."""
    kayitlar: dict = {}

    def kayit(proje, ay):
        return kayitlar.setdefault(
            (proje, ay),
            {"proje": proje, "ay": ay, "tahsilat": 0.0, "nakit_hakedis": 0.0, "kadrolu_maas": 0.0, "kadrolu_prim": 0.0},
        )

    for p in hesap.odemeler:
        m = hesap.musteriler.get(p["musteri_kodu"])
        if m and not p.get("iade"):
            kayit(m["proje"], p["tarih"][:7])["tahsilat"] += p["tutar"]
    for s in satirlar:
        if s.get("satir_turu", "hakedis") == "hakedis":
            kayit(projesi(hesap, s["ortak_kodu"]), s["ay"])["nakit_hakedis"] += s["hakedis"]
    for p in prim_satirlari:
        k = kayit(projesi(hesap, p["ortak_kodu"]), p["ay"])
        k["kadrolu_maas"] += p["maas"]
        k["kadrolu_prim"] += p["prim"]
    sonuc = []
    for anahtar in sorted(kayitlar):
        k = kayitlar[anahtar]
        odenecek = kurus(k["nakit_hakedis"] + k["kadrolu_prim"])
        sonuc.append(
            {
                "proje": k["proje"],
                "ay": k["ay"],
                "tahsilat": kurus(k["tahsilat"]),
                "nakit_hakedis": kurus(k["nakit_hakedis"]),
                "kadrolu_maas": kurus(k["kadrolu_maas"]),
                "kadrolu_prim": kurus(k["kadrolu_prim"]),
                "ortaklara_odenecek": odenecek,
                "sirkete_kalan": kurus(k["tahsilat"] - odenecek - k["kadrolu_maas"]),
            }
        )
    return sonuc


def ortak_toplamlari(hesap: motor.Hesap, satirlar, prim_satirlari, oduller) -> list:
    """Her ortağın bütün aylardaki toplamı: nakit hakediş, prim ve ücretsiz ay."""
    nakit: dict = {}
    for s in satirlar:
        if s.get("satir_turu", "hakedis") == "hakedis":
            nakit[s["ortak_kodu"]] = nakit.get(s["ortak_kodu"], 0.0) + s["hakedis"]
    prim: dict = {}
    for p in prim_satirlari:
        prim[p["ortak_kodu"]] = prim.get(p["ortak_kodu"], 0.0) + p["prim"]
    ucretsiz: dict = {}
    for x in oduller:
        ucretsiz[x["ortak_kodu"]] = ucretsiz.get(x["ortak_kodu"], 0) + x["tavsiye_eden_ucretsiz_ay"]
    sonuc = []
    for kod, ortak in hesap.ortaklar.items():
        kural = hesap.kural_seti(kod)
        kadrolu = motor.blok_ayarlari(kural, "maas-prim") is not None
        odullu = motor.blok_ayarlari(kural, "ucretsiz-kullanim") is not None
        sonuc.append(
            {
                "ortak_kodu": kod,
                "nakit_hakedis": kurus(round(nakit.get(kod, 0.0), 2)),
                "k1_ilk_12_ay": hesap.hak_kazanma(kod),
                "prim": kurus(round(prim.get(kod, 0.0), 2)) if kadrolu else None,
                "ucretsiz_ay": ucretsiz.get(kod, 0) if odullu else None,
            }
        )
    return sonuc


# ---------------------------------------------------------------------------
# Ödeme talepleri ve ay kapanışları
# ---------------------------------------------------------------------------


def odeme_bicimi(ortak: dict, turler) -> str:
    for t in turler:
        if t["kod"] == ortak.get("tur"):
            return t.get("odeme_bicimi") or "nakit"
    return "nakit"


def odeme_talepleri_uret(ortak_ay_listesi, ortaklar: dict, turler, bu_ay: str, ornek_belge_duzeni: bool = False) -> list:
    """Bu aydan önceki her ay için ortak başına bir ödeme talebi kurar.

    Numara ay içinde verilir: `OT-2026-10-0001`. Sıra ortak koduna göredir.
    Önceki ayın talepleri bekler. Daha eski ayların talepleri ödenmiştir.
    `ornek_belge_duzeni` yalnız örnek veri içindir. Bekleyen her üç talepten birinin belgesi gelmiş sayılır.
    """
    onceki_ay = sayi.ay_ekle(bu_ay, -1)
    talepler = []
    sayac: dict = {}
    for k in sorted(ortak_ay_listesi, key=lambda x: (x["ay"], x["ortak_kodu"])):
        if k["ay"] >= bu_ay or k["toplam_hakedis"] <= 0:
            continue
        ortak = ortaklar[k["ortak_kodu"]]
        no = sayac[k["ay"]] = sayac.get(k["ay"], 0) + 1
        bordro = odeme_bicimi(ortak, turler) == "bordro"
        bekliyor = k["ay"] == onceki_ay
        if bordro:
            belge = "gerekmiyor"
        elif bekliyor and (not ornek_belge_duzeni or no % 3 != 0):
            belge = "bekleniyor"
        else:
            belge = "geldi"
        talepler.append(
            {
                "no": f"OT-{k['ay']}-{no:04d}",
                "ortak_kodu": k["ortak_kodu"],
                "ortak_adi": ortak["ad"],
                "ay": k["ay"],
                "tutar": k["toplam_hakedis"],
                "odeme_bicimi": "bordro" if bordro else "nakit",
                "durum": "bekliyor" if bekliyor else "odendi",
                "odeme_tarihi": k["odeme_tarihi"],
                "belge_durumu": belge,
            }
        )
    return talepler


def ay_engeli(ay: str) -> str:
    return f"{ay_metni(ay)} ayı henüz bitmedi. Ay {gun_metni(sayi.ayin_son_gunu(ay))} günü biter."


def ay_kapanislari_uret(
    proje_ay_listesi,
    ortak_ay_listesi,
    bu_ay: str,
    baslatan: str | None = None,
    ortak_projeleri: dict[str, str] | None = None,
) -> list:
    """Her proje ayı için kapanış kaydı kurar. Bu ay açıktır. Eski aylar ödeme talebi aşamasındadır.

    `ortak_projeleri` ortak kodundan projeye eşlemedir. Verilirse ortağın projesi oradan okunur.
    Verilmezse eski kural kalır: ortak kodunun başı projenin kodudur. Bu kural tire taşıyan proje kodunda yanılır:
    `great-` başı `great-doers` projesinin ortağını da tutar.
    """

    def projede(ortak_kodu: str, proje: str) -> bool:
        if ortak_projeleri is not None and ortak_kodu in ortak_projeleri:
            return ortak_projeleri[ortak_kodu] == proje
        return ortak_kodu.startswith(f"{proje}-")

    kayitlar = []
    for k in proje_ay_listesi:
        ortak_sayisi = sum(
            1
            for o in ortak_ay_listesi
            if o["ay"] == k["ay"] and projede(o["ortak_kodu"], k["proje"]) and o["toplam_hakedis"] > 0
        )
        acik = k["ay"] >= bu_ay
        kayitlar.append(
            {
                "proje": k["proje"],
                "ay": k["ay"],
                "durum": "acik" if acik else "odeme_talebi_acildi",
                "ortak_sayisi": ortak_sayisi,
                "toplam_hakedis": k["ortaklara_odenecek"],
                "duzeltme_toplami": 0,
                "kapatilabilir": False,
                "engeller": [ay_engeli(k["ay"])] if acik else [],
                "baslatan": None if acik else baslatan,
                "baslatma_tarihi": None if acik else f"{sayi.ay_ekle(k['ay'], 1)}-01",
            }
        )
    return kayitlar


# ---------------------------------------------------------------------------
# Bağlantılar ve karlılık
# ---------------------------------------------------------------------------


def baglanti_sayilari(hesap: motor.Hesap, ortak_kodu: str) -> dict:
    """Bağlantının tanıştırma ve satış sayısı. Satış, süresi içinde satışa dönen tanıştırmadır."""
    tanistirdiklari = [m for m in hesap.musteriler.values() if m.get("tanistiran_kodu") == ortak_kodu]
    return {
        "tanistirma_sayisi": len(tanistirdiklari),
        "satis_sayisi": sum(1 for m in tanistirdiklari if hesap.gecerli_tanistirma(m)),
    }


def karlilik_satirlari(hesap: motor.Hesap, turler, satirlar, prim_satirlari, oduller, proje: str) -> list:
    """Projenin türlere göre karlılığı. Müşteri, onu getiren ortağın türüne yazılır.

    Getiren tanıştırandır. Tanıştıran yoksa kapatandır.
    Maliyet nakit hakediş, kadrolu maaş ve prim ile ücretsiz kullanım değerinin toplamıdır.
    """
    sonuc = []
    for tur in turler:
        tur_ortaklari = {k for k, o in hesap.ortaklar.items() if o["proje"] == proje and o["tur"] == tur["kod"]}
        getirdikleri = {
            m["kod"]
            for m in hesap.musteriler.values()
            if m["proje"] == proje and (m.get("tanistiran_kodu") or m.get("kapatan_kodu")) in tur_ortaklari
        }
        ciro = kurus(sum(p["tutar"] for p in hesap.odemeler if p["musteri_kodu"] in getirdikleri and not p.get("iade")))
        nakit = sum(
            s["hakedis"]
            for s in satirlar
            if s["ortak_kodu"] in tur_ortaklari and s.get("satir_turu", "hakedis") == "hakedis"
        )
        kadrolu = sum(p["maas"] + p["prim"] for p in prim_satirlari if p["ortak_kodu"] in tur_ortaklari)
        odul = sum((x.get("deger") or 0) for x in oduller if x["ortak_kodu"] in tur_ortaklari)
        maliyet = kurus(nakit + kadrolu + odul)
        sonuc.append(
            {
                "proje": proje,
                "tur": tur["kod"],
                "tur_adi": tur["ad"],
                "musteri_sayisi": len(getirdikleri),
                "ciro": ciro,
                "ortak_maliyeti": maliyet,
                "sirkete_kalan": kurus(ciro - maliyet),
            }
        )
    return sonuc
