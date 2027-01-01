"""Dashboard sayfası: çerçeve, ana rakamlar, grafikler ve hakediş bölümü.

Sayfa "İş nasıl gidiyor?" sorusuna cevap verir. Bütün rakamları ve cümleleri backend yazar.
Cümleler ve dönem tanımları `bugun_cumleleri.py` dosyasındadır. Sorgular `ozet_sorgulari.py` dosyasındadır.

Dönem bugünde biter. Önceki dönem bir önceki haftanın, ayın ya da çeyreğin aynı gün sayısıdır.
Bilinmeyen dönem 400 `donem-gecersiz` döner. Rolün görmediği grafik ve bölüm 404 döner.

Rol ve proje oturumdan gelir.
- Ortak ve ağ lideri yalnız kendi kayıtlarından hesaplanan rakamları görür.
- Sahip ve operasyon projenin rakamlarını görür. Muhasebe yalnız para rakamlarını görür.
- Para rakamları hakediş modülünden okunur ve `GET /ozet` ucundaki rakamlarla aynıdır.
  Hakediş uçlarının kapalı olduğu hesap para rakamı almaz. Kural `bugun.hakedis_baglami` işlevindedir.

Zaman `bugun.simdi` işlevinden okunur. Bu uçlar yalnız okur ve hiçbir satır yazmaz.
"""

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam, hakedis_kapisi, kayit_yok, profil_yok
from sales_partner_core.bicim import ay_metni, tutar_metni
from sales_partner_core.crm import bugun_cumleleri as c
from sales_partner_core.crm import ozet_talepleri
from sales_partner_core.crm.bugun import DESTEK_ROLU, SATIS_ROLLERI, Gun, bag
from sales_partner_core.crm.depo import tr_anahtar
from sales_partner_core.crm.sabitler import ASAMALAR, KAYIP_NEDENLERI, TALEP_DURUM_ADLARI
from sales_partner_core.hakedis import uclar_hakedis
from sales_partner_core.hakedis.sayi import kurus

# Başkalarının satışını görebilen roller.
EKIP_GOREN_ROLLER = ("sahip", "operasyon")
PARA_GOREN_PERSONEL = ("sahip", "muhasebe")


def donem_oku(gun: Gun, donem: str | None) -> dict:
    """Dönemi okur. Parametre verilmezse `bu-ay` kullanılır. Bilinmeyen dönem 400 verir."""
    d = c.donem_bilgisi(donem, gun.gun)
    if not d:
        raise ApiHatasi(400, "donem-gecersiz", c.DONEM_GECERSIZ)
    return d


def rolun_grafikleri(b: Baglam) -> list[str]:
    if b.rol == DESTEK_ROLU:
        # Öteki grafikler satış tutarı ve satış sayısı taşır.
        return ["talepler"]
    if b.rol not in SATIS_ROLLERI:
        return []
    return [g for g in c.GRAFIK_KIMLIKLERI if g != "temsilciler" or b.rol in EKIP_GOREN_ROLLER]


def hakedis_gorur(gun: Gun) -> bool:
    """Rol "Hakediş" bölümünü görür mü? Operasyon görmez. Para bilgisi alamayan hesap da görmez."""
    return bool(gun.hb) and (not gun.b.personel or gun.b.rol in PARA_GOREN_PERSONEL)


def para_izni(gun: Gun) -> None:
    """Muhasebe yalnız para rakamlarını görür. Para bilgisi alamayan muhasebe hesabı hakediş uçlarındaki yanıtı alır."""
    if gun.b.rol == "muhasebe" and not gun.hb:
        raise profil_yok()


def icinde(gunu, bas: str, bit: str) -> bool:
    return bas <= str(gunu)[:10] <= bit


def _guvenli(ad: str, is_, yedek):
    """Bir kaynağı okur. Beklenmeyen hatada `yedek` döner: öteki kaynakların rakamları etkilenmez.

    İzin ve sözleşme hataları olduğu gibi çıkar. O hatalar isteğin tamamı içindir.
    """
    try:
        return is_()
    except (ApiHatasi, frappe.PermissionError, frappe.ValidationError):
        raise
    except Exception:  # noqa: BLE001 - bir kaynağın hatası öteki rakamları durdurmaz
        frappe.logger("sales_partner_core").exception("Dashboard: %s okunamadı.", ad)
        return yedek


# --- Veri okuma ------------------------------------------------------------------------


def kapananlar(gun: Gun, bas: str, bit: str) -> list[dict]:
    """Kapandığı gün aralıkta olan fırsat grupları, sözleşmedeki aşama koduyla."""
    return [
        {
            "gun": str(s.gun)[:10],
            "asama": gun.s.asama_kodu(s.status),
            "sahip": s.deal_owner,
            "neden": s.lost_reason,
            "adet": int(s.adet),
            "tutar": float(s.tutar or 0),
        }
        for s in gun.s.kapanan_firsatlar(bas, bit)
    ]


def ozetle(gruplar: list[dict], asama: str, bas: str, bit: str) -> tuple[int, float]:
    """Aşaması ve günü uyan grupların adedi ve tutar toplamı."""
    secilen = [g for g in gruplar if g["asama"] == asama and icinde(g["gun"], bas, bit)]
    return sum(g["adet"] for g in secilen), kurus(sum(g["tutar"] for g in secilen))


def acik_firsatlar(gun: Gun) -> list[dict]:
    """Görünen fırsat grupları: aşama kodu, sorumlu, adet, tutar ve aşamanın açık olup olmadığı."""
    acik = {a["kod"] for a in gun.s.d.asamalar if a["acik"]}
    return [
        {"asama": kod, "acik": kod in acik, "sahip": s.deal_owner, "adet": int(s.adet), "tutar": float(s.tutar or 0)}
        for s in gun.s.firsat_dagilimi()
        for kod in [gun.s.asama_kodu(s.status)]
    ]


def tahsilat(gun: Gun, bas: str, bit: str) -> float:
    """Projenin aralıktaki tahsilatı: müşteri ödemelerinin toplamı. İade sayılmaz. Kural `GET /ozet` ile aynıdır."""
    musteriler = gun.g.musteriler
    return kurus(
        sum(p["tutar"] for p in gun.g.net_odemeler if not p.get("iade") and p["musteri_kodu"] in musteriler and icinde(p["tarih"], bas, bit))
    )


def ilk_yanit_dakikasi(talepler: list[dict], bas: str, bit: str) -> int | None:
    """Aralıkta açılan taleplerin ortalama ilk yanıt süresi, dakika. Yanıtlanan talep yoksa `None` döner."""
    sureler = [
        max((t["ilk_yanit"] - t["acilis"]).total_seconds(), 0) / 60
        for t in talepler
        if t["ilk_yanit"] and icinde(t["acilis"].date().isoformat(), bas, bit)
    ]
    return int(sum(sureler) / len(sureler) + 0.5) if sureler else None


# --- Ana rakamlar ------------------------------------------------------------------------


def gosterge(anahtar: str, baslik: str, deger_metni: str, cumle: str, degisim: dict | None, baglanti: dict | None) -> dict:
    return {"anahtar": anahtar, "baslik": baslik, "deger_metni": deger_metni, "cumle": cumle, "degisim": degisim, "baglanti": baglanti}


def satis_gostergeleri(gun: Gun, d: dict) -> list[dict]:
    """Satış rakamları: yeni aday, dönüşüm, açık fırsat değeri, kazanılan satış ve gönderilen teklif."""
    ad, once = d["ad"], d["onceki_ad"]
    simdi, onceki = (d["bas"], d["bit"]), (d["onceki_bas"], d["onceki_bit"])
    adaylar = gun.s.aday_gunleri(d["onceki_bas"], d["bit"])
    yeni = sum(n for g, n in adaylar.items() if icinde(g, *simdi))
    yeni_once = sum(n for g, n in adaylar.items() if icinde(g, *onceki))

    gruplar = kapananlar(gun, d["onceki_bas"], d["bit"])
    kazanilan, kazanilan_tutar = ozetle(gruplar, "kazanildi", *simdi)
    kapanan = kazanilan + ozetle(gruplar, "kaybedildi", *simdi)[0]
    kazanilan_once, kazanilan_tutar_once = ozetle(gruplar, "kazanildi", *onceki)
    oran = c.yuzde(kazanilan, kapanan)
    oran_once = c.yuzde(kazanilan_once, kazanilan_once + ozetle(gruplar, "kaybedildi", *onceki)[0])

    acik = [f for f in acik_firsatlar(gun) if f["acik"]]
    acik_adet, acik_tutar = sum(f["adet"] for f in acik), kurus(sum(f["tutar"] for f in acik))

    teklifler = gun.s.teklifler(d["onceki_bas"], d["bit"])
    teklif = sum(int(t.adet) for t in teklifler if icinde(t.gun, *simdi))
    kabul = sum(int(t.adet) for t in teklifler if icinde(t.gun, *simdi) and t.durum == "kabul")
    teklif_once = sum(int(t.adet) for t in teklifler if icinde(t.gun, *onceki))

    kazanilan_once_cumlesi = c.onceki_kazanilan_cumlesi(once, kazanilan_once, kazanilan_tutar_once)
    satis_raporu = bag("Satış raporunu açın", "crm-raporlar")
    firsatlar = bag("Fırsatları açın", "crm-firsatlar")
    return [
        gosterge(
            "yeni-aday", "Yeni aday", str(yeni), c.yeni_aday_cumlesi(ad, yeni),
            c.degisim(yeni, yeni_once, "adet", "artti", c.onceki_aday_cumlesi(once, yeni_once)), bag("Adayları açın", "crm-adaylar"),
        ),  # fmt: skip
        gosterge(
            "donusum", "Kapanan fırsatları kazanma oranı", c.VERI_YOK if oran is None else f"%{oran}", c.donusum_cumlesi(ad, kapanan, kazanilan),
            c.degisim(oran, oran_once, "puan", "artti", c.onceki_oran_cumlesi(once, oran_once)), satis_raporu,
        ),  # fmt: skip
        gosterge("acik-hat", "Açık fırsat değeri", tutar_metni(acik_tutar), c.acik_hat_cumlesi(acik_adet, acik_tutar), None, firsatlar),
        gosterge(
            "kazanilan", "Kazanılan satış", tutar_metni(kazanilan_tutar), c.kazanilan_cumlesi(ad, kazanilan),
            c.degisim(kazanilan_tutar, kazanilan_tutar_once, "tutar", "artti", kazanilan_once_cumlesi), satis_raporu,
        ),  # fmt: skip
        gosterge(
            "teklif", "Gönderilen teklif", str(teklif), c.teklif_cumlesi(ad, teklif, kabul),
            c.degisim(teklif, teklif_once, "adet", "artti", c.onceki_teklif_cumlesi(once, teklif_once)), firsatlar,
        ),  # fmt: skip
    ]


def destek_gostergeleri(gun: Gun, d: dict) -> list[dict]:
    """Destek rakamları: açık talep ve ilk yanıt süresi.

    Süreye uyum, süresi geçmemiş açık talep bölü bütün açık taleplerdir. Süre kuralı olmayan talep süresinde sayılır.
    """
    talepler = ozet_talepleri.gorunen_talepler(gun.s, gun.an, d["onceki_bas"])
    acik = [t for t in talepler if t["acik"]]
    suresinde = sum(1 for t in acik if t["bitis"] is None or t["bitis"] >= gun.an)
    yanit = ilk_yanit_dakikasi(talepler, d["bas"], d["bit"])
    yanit_once = ilk_yanit_dakikasi(talepler, d["onceki_bas"], d["onceki_bit"])
    return [
        gosterge(
            "acik-talep", "Açık destek talebi", str(len(acik)), c.acik_talep_cumlesi(len(acik), suresinde), None,
            bag("Destek taleplerini açın", "crm-destek"),
        ),  # fmt: skip
        gosterge(
            "ilk-yanit", "İlk yanıt süresi", c.VERI_YOK if yanit is None else c.ayrintili_sure(yanit), c.ilk_yanit_cumlesi(d["ad"], yanit),
            c.degisim(yanit, yanit_once, "sure", "azaldi", c.onceki_yanit_cumlesi(d["onceki_ad"], yanit_once)),
            bag("Destek raporunu açın", "crm-destek-rapor"),
        ),  # fmt: skip
    ]


def kendi_is_gostergeleri(gun: Gun) -> list[dict]:
    """Müşteri desteğinin kendi işleri: üzerindeki açık talepler ve günü gelen görevleri."""
    acik = [t for t in ozet_talepleri.gorunen_talepler(gun.s, gun.an) if t["acik"]]
    kendi = sum(1 for t in acik if t["sorumlu"] == gun.b.kullanici)
    geciken, bugunku = (gun.s.gorevler(zaman, 1, kendi=True)[1] for zaman in ("gecikti", "bugun"))
    return [
        gosterge(
            "kendi-talep", "Üzerinizdeki talepler", str(kendi), c.kendi_talep_cumlesi(kendi, sum(1 for t in acik if not t["sorumlu"])), None,
            bag("Taleplerinizi açın", "crm-destek", {}, {"kapsam": "benim"}),
        ),  # fmt: skip
        gosterge(
            "kendi-gorev", "Günü gelen görevleriniz", str(geciken + bugunku), c.kendi_gorev_cumlesi(geciken, bugunku), None,
            bag("Görevleri açın", "crm-gorevler"),
        ),  # fmt: skip
    ]


def para_gostergeleri(gun: Gun, d: dict) -> list[dict]:
    """Para rakamları. Hakediş ay ay hesaplanır. Bu yüzden rakam dönemin bittiği ayı gösterir ve karşılaştırması yoktur."""
    if not gun.hb:
        return []
    b, bu_ay, liste = gun.b, gun.g.bu_ay, []
    if b.rol in PARA_GOREN_PERSONEL:
        simdi, once = tahsilat(gun, d["bas"], d["bit"]), tahsilat(gun, d["onceki_bas"], d["onceki_bit"])
        odenecek = uclar_hakedis.yonetim_ozeti(gun.g)["ortaklara_odenecek"]
        liste += [
            gosterge(
                "tahsilat", "Tahsilat", tutar_metni(simdi), c.tahsilat_cumlesi(d["ad"], simdi),
                c.degisim(simdi, once, "tutar", "artti", c.onceki_tahsilat_cumlesi(d["onceki_ad"], once)),
                bag("Karlılığı açın", "yonetim-karlilik"),
            ),  # fmt: skip
            gosterge(
                "hakedis", "Ortaklara ödenecek", tutar_metni(odenecek), c.odenecek_cumlesi(bu_ay, odenecek), None,
                bag("Ay kapanışını açın", "yonetim-ay-kapanisi", {"ay": bu_ay}),
            ),  # fmt: skip
        ]
    if b.rol == "muhasebe":
        bekleyen = [t for t in gun.odeme_talepleri if t["durum"] != "odendi"]
        tutar = kurus(sum(t["tutar"] for t in bekleyen))
        # Rakam bütün ayların ödenmemiş taleplerini sayar. Bu yüzden bağlantı ay süzgeci taşımaz.
        liste.append(
            gosterge(
                "bekleyen-odeme", "Bekleyen ödeme", tutar_metni(tutar), c.bekleyen_talep_cumlesi(len(bekleyen)), None,
                bag("Ödeme taleplerini açın", "yonetim-odemeler"),
            )  # fmt: skip
        )
    if not b.personel:
        ozet = uclar_hakedis.ortak_ozeti(gun.g, gun.hb.ortak_kodu)
        liste.append(
            gosterge(
                "kazanc", "Kazancınız", c.kazanc_degeri(ozet), c.kazanc_cumlesi(ozet)[0], None,
                bag("Ayın hakedişini açın", "hakedis-ay", {"ay": bu_ay}),
            )  # fmt: skip
        )
    return liste


# --- Grafikler ---------------------------------------------------------------------------


def grafik(
    kimlik: str, tur: str, ozet: str, kategoriler: list, seriler: list, sutunlar: list, satirlar: list, baglanti: dict | None,
    baslik: str | None = None,
) -> dict:  # fmt: skip
    return {
        "kimlik": kimlik,
        "baslik": baslik or c.GRAFIK_BASLIKLARI[kimlik],
        "ozet": ozet,
        "tur": tur,
        "kategoriler": kategoriler,
        "seriler": seriler,
        "tablo": {"sutunlar": sutunlar, "satirlar": satirlar},
        "bos_cumle": None,
        "baglanti": baglanti,
    }


def bos_grafik(kimlik: str, tur: str, cumle: str, sutunlar: list, baglanti: dict | None, satirlar: list | None = None) -> dict:
    """Çizilecek veri yoksa grafik boş gelir. Tablonun satırı varsa ekran tabloyu yine gösterir."""
    return {**grafik(kimlik, tur, cumle, [], [], sutunlar, satirlar or [], baglanti), "bos_cumle": cumle}


def huni_grafigi(gun: Gun) -> dict:
    sutunlar = ["Aşama", "Fırsat sayısı", "Toplam tutar"]
    baglanti = bag("Fırsatları açın", "crm-firsatlar")
    acik = [f for f in acik_firsatlar(gun) if f["acik"]]
    adet = sum(f["adet"] for f in acik)
    if adet == 0:
        return bos_grafik("huni", "huni", c.ACIK_FIRSAT_YOK, sutunlar, baglanti)
    acik_kodlar = {a["kod"] for a in gun.s.d.asamalar if a["acik"]}
    asamalar = [
        {
            "kod": a["kod"],
            "ad": a["ad"],
            "adet": sum(f["adet"] for f in acik if f["asama"] == a["kod"]),
            "tutar": kurus(sum(f["tutar"] for f in acik if f["asama"] == a["kod"])),
        }
        for a in ASAMALAR
        if a["kod"] in acik_kodlar
    ]
    en_cok = max(asamalar, key=lambda a: a["adet"])
    return grafik(
        "huni", "huni", c.huni_ozeti(adet, kurus(sum(f["tutar"] for f in acik)), en_cok["ad"]),
        [a["ad"] for a in asamalar], [{"ad": "Fırsat sayısı", "degerler": [a["adet"] for a in asamalar]}],
        sutunlar, [{"anahtar": a["kod"], "hucreler": [a["ad"], str(a["adet"]), tutar_metni(a["tutar"])]} for a in asamalar], baglanti,
    )  # fmt: skip


def zaman_grafigi(gun: Gun, d: dict) -> dict:
    sutunlar = ["Dönem", "Yeni aday", "Kazanılan fırsat"]
    baglanti = bag("Adayları açın", "crm-adaylar")
    adaylar = gun.s.aday_gunleri(d["bas"], d["bit"])
    gruplar = kapananlar(gun, d["bas"], d["bit"])
    parcalar = [
        {
            "ad": p["ad"],
            "aday": sum(n for g, n in adaylar.items() if icinde(g, p["bas"], p["bit"])),
            "kazanilan": ozetle(gruplar, "kazanildi", p["bas"], p["bit"])[0],
        }
        for p in c.zaman_parcalari(d)
    ]
    aday, kazanilan = sum(p["aday"] for p in parcalar), sum(p["kazanilan"] for p in parcalar)
    if aday + kazanilan == 0:
        return bos_grafik("zaman", "cizgi", c.donem_cumlesi(d["ad"], 0, 0), sutunlar, baglanti)
    return grafik(
        "zaman", "cizgi", c.donem_cumlesi(d["ad"], aday, kazanilan), [p["ad"] for p in parcalar],
        [
            {"ad": "Yeni aday", "degerler": [p["aday"] for p in parcalar]},
            {"ad": "Kazanılan fırsat", "degerler": [p["kazanilan"] for p in parcalar]},
        ],
        sutunlar, [{"anahtar": p["ad"], "hucreler": [p["ad"], str(p["aday"]), str(p["kazanilan"])]} for p in parcalar], baglanti,
    )  # fmt: skip


def temsilci_grafigi(gun: Gun, d: dict) -> dict:
    sutunlar = ["Temsilci", "Kazanılan fırsat", "Kazanılan tutar", "Açık fırsat"]
    baglanti = bag("Satış raporunu açın", "crm-raporlar")
    hepsi = acik_firsatlar(gun)
    kazanilan = [g for g in kapananlar(gun, d["bas"], d["bit"]) if g["asama"] == "kazanildi"]
    sahipler = list(dict.fromkeys(f["sahip"] or None for f in hepsi))
    gun.rehber.adlari_yukle({s for s in sahipler if s})
    satirlar = sorted(
        (
            {
                "kod": gun.rehber.kod(sahip) or "sorumlusuz",
                "ad": gun.rehber.ad(sahip),
                "adet": sum(g["adet"] for g in kazanilan if (g["sahip"] or None) == sahip),
                "tutar": kurus(sum(g["tutar"] for g in kazanilan if (g["sahip"] or None) == sahip)),
                "acik": sum(f["adet"] for f in hepsi if (f["sahip"] or None) == sahip and f["acik"]),
            }
            for sahip in sahipler
        ),
        key=lambda s: (-s["tutar"], tr_anahtar(s["ad"])),
    )
    if not satirlar:
        return bos_grafik("temsilciler", "cubuk", c.TEMSILCI_YOK, sutunlar, baglanti)
    tablo = [{"anahtar": s["kod"], "hucreler": [s["ad"], str(s["adet"]), tutar_metni(s["tutar"]), str(s["acik"])]} for s in satirlar]
    if satirlar[0]["tutar"] == 0:
        # Kazanılan satış yoksa çubuk çizilmez. Tablo açık fırsat sayılarını yine gösterir.
        return bos_grafik("temsilciler", "cubuk", c.kazanilan_cumlesi(d["ad"], 0), sutunlar, baglanti, tablo)
    return grafik(
        "temsilciler", "cubuk", c.temsilci_ozeti(d["ad"], satirlar[0]["ad"], satirlar[0]["tutar"]), [s["ad"] for s in satirlar],
        [{"ad": "Kazanılan tutar", "degerler": [s["tutar"] for s in satirlar]}], sutunlar, tablo, baglanti,
    )  # fmt: skip


def talep_grafigi(gun: Gun, d: dict) -> dict:
    sutunlar = ["Durum", "Talep sayısı"]
    baglanti = bag("Destek taleplerini açın", "crm-destek")
    talepler = ozet_talepleri.gorunen_talepler(gun.s, gun.an, d["bas"])
    acilan = [t for t in talepler if icinde(t["acilis"].date().isoformat(), d["bas"], d["bit"])]
    if not acilan:
        return bos_grafik("talepler", "halka", c.ACILAN_TALEP_YOK, sutunlar, baglanti)
    durumlar = [(kod, ad, sum(1 for t in acilan if t["durum"] == kod)) for kod, ad in TALEP_DURUM_ADLARI.items()]
    durumlar = [x for x in durumlar if x[2] > 0]
    return grafik(
        "talepler", "halka", c.talep_ozeti(d["ad"], len(acilan), sum(1 for t in acilan if t["acik"])), [ad for _, ad, _ in durumlar],
        [{"ad": "Talep sayısı", "degerler": [n for _, _, n in durumlar]}], sutunlar,
        [{"anahtar": kod, "hucreler": [ad, str(n)]} for kod, ad, n in durumlar], baglanti,
    )  # fmt: skip


def kayip_grafigi(gun: Gun, d: dict) -> dict:
    sutunlar = ["Neden", "Fırsat sayısı", "Tutar"]
    baglanti = bag("Satış raporunu açın", "crm-raporlar")
    kaybedilen = [g for g in kapananlar(gun, d["bas"], d["bit"]) if g["asama"] == "kaybedildi"]
    if not kaybedilen:
        return bos_grafik("kayip-nedenleri", "cubuk", c.KAYBEDILEN_YOK, sutunlar, baglanti)
    kodlar = {k.name: k.sp_kod for k in gun.s.d.kayip_nedeni_kayitlari if k.sp_kod}
    for g in kaybedilen:
        # Eşlemesi olmayan neden "Başka neden" sayılır. Kural `depo.Depo` ile aynıdır. Nedeni yazılmayan kayıp ayrı sayılır.
        g["kod"] = (kodlar.get(g["neden"]) or "diger") if g["neden"] else "yok"
    nedenler = [
        {
            "kod": n["kod"],
            "ad": n["ad"],
            "adet": sum(g["adet"] for g in kaybedilen if g["kod"] == n["kod"]),
            "tutar": kurus(sum(g["tutar"] for g in kaybedilen if g["kod"] == n["kod"])),
        }
        for n in [*KAYIP_NEDENLERI, {"kod": "yok", "ad": c.NEDEN_YAZILMADI}]
    ]
    nedenler = sorted((n for n in nedenler if n["adet"] > 0), key=lambda n: (-n["adet"], -n["tutar"]))
    return grafik(
        "kayip-nedenleri", "cubuk", c.kayip_ozeti(d["ad"], sum(n["adet"] for n in nedenler), nedenler[0]["ad"]),
        [n["ad"] for n in nedenler], [{"ad": "Fırsat sayısı", "degerler": [n["adet"] for n in nedenler]}], sutunlar,
        [{"anahtar": n["kod"], "hucreler": [n["ad"], str(n["adet"]), tutar_metni(n["tutar"])]} for n in nedenler], baglanti,
    )  # fmt: skip


# --- Hakediş bölümü ------------------------------------------------------------------------


def rakam(anahtar: str, baslik: str, tutar: float, cumle: str, baglanti: dict | None) -> dict:
    return gosterge(anahtar, baslik, tutar_metni(tutar), cumle, None, baglanti)


def ortak_hakedisi(gun: Gun) -> dict:
    """Ortağın kendi ayı. Mevcut müşteri para almaz: ödülü ücretsiz kullanım ayıdır ve tutar gösterilmez."""
    bu_ay = gun.g.bu_ay
    ozet = uclar_hakedis.ortak_ozeti(gun.g, gun.hb.ortak_kodu)
    ay_baglantisi = bag("Ayın hakedişini açın", "hakedis-ay", {"ay": bu_ay})
    ucretsiz = ozet["odeme_bicimi"] == "ucretsiz_kullanim"
    if ucretsiz:
        cumle = f"{ay_metni(bu_ay)} için kazandığınız ücretsiz kullanım."
        rakamlar = [gosterge("kazanc", "Kazancınız", c.kazanc_degeri(ozet), cumle, None, ay_baglantisi)]
    else:
        rakamlar = [
            rakam("kazanc", "Kazancınız", ozet["bu_ay_hakedis"], f"{ay_metni(bu_ay)} için yazılan hakedişiniz.", ay_baglantisi),
            rakam(
                "tahsilat", "Müşteri ödemeleri", ozet["tahsilat"], c.musteri_odemesi_cumlesi(ozet["tahsilat"]),
                bag("Müşterileri açın", "musteriler"),
            ),  # fmt: skip
        ]
    return {
        "baslik": "Hakediş",
        "ay": bu_ay,
        "cumle": c.ortak_hakedis_cumlesi(ozet),
        "kayit": None if ucretsiz else gun.kayit(("hakedis-ayi", bu_ay)),
        "rakamlar": rakamlar,
        "dagilim": None,
        "kapanis": None,
        "kararlar": None,
    }


def yonetim_hakedisi(gun: Gun) -> dict:
    """Şirketin ayı: ödenecek tutar, şirkete kalan, tahsilat, türlere göre dağılım, ay kapanışı ve bekleyen kararlar."""
    b, bu_ay = gun.b, gun.g.bu_ay
    ozet = uclar_hakedis.yonetim_ozeti(gun.g)
    ay = ay_metni(bu_ay)
    kapanis_baglantisi = bag("Ay kapanışını açın", "yonetim-ay-kapanisi", {"ay": bu_ay})
    karlilik = bag("Karlılığı açın", "yonetim-karlilik")
    odenecek = ozet["ortaklara_odenecek"]
    rakamlar = [rakam("odenecek", "Ortaklara ödenecek", odenecek, f"{ay} için ortaklara yazılan hakediş.", kapanis_baglantisi)]
    if b.rol == "sahip":
        kalan_cumlesi = "Tahsilattan hakediş ve maaş düşülünce kalan tutar."
        rakamlar.append(rakam("sirkete-kalan", "Şirkete kalan", ozet["sirkete_kalan"], kalan_cumlesi, karlilik))
    rakamlar.append(rakam("tahsilat", "Tahsilat", ozet["tahsilat"], f"{ay} içinde müşterilerden gelen ödeme.", karlilik))
    turler = ozet["ortak_odemesi_turleri"]
    dagilim = None
    if turler:
        dagilim = grafik(
            "dagilim", "halka", c.dagilim_ozeti(turler[0]["tur_adi"]), [t["tur_adi"] for t in turler],
            [{"ad": "Ödenecek tutar", "degerler": [t["tutar"] for t in turler]}], ["Ortak türü", "Ödenecek tutar"],
            [{"anahtar": t["tur"], "hucreler": [t["tur_adi"], tutar_metni(t["tutar"])]} for t in turler],
            bag("Ortakları açın", "yonetim-ortaklar"), baslik="Türlere göre dağılım",
        )  # fmt: skip
    durum = ozet["ay_kapanisi_durumu"]
    durum_adi, durum_cumlesi = c.kapanis_durumu(durum, bu_ay)
    kararlar = None
    if b.rol == "sahip":
        # Geciken karar öncedir. Sayı `GET /yonetim/kararlar` ucundaki bekleyen karar sayısıyla aynıdır.
        satirlar = [*gun.karar_satirlari(True), *gun.karar_satirlari(False)]
        kararlar = {
            "cumle": c.kararlar_cumlesi(len(satirlar)),
            "toplam": len(satirlar),
            "satirlar": [gun.disari(s) for s in satirlar[: c.KARAR_SINIRI]],
            "fazlasi_cumlesi": c.fazlasi_cumlesi(len(satirlar), c.KARAR_SINIRI, "karar"),
            "tumu": bag("Bütün kararları açın", "yonetim-kararlar"),
        }
    return {
        "baslik": "Hakediş",
        "ay": bu_ay,
        "cumle": c.odenecek_cumlesi(bu_ay, ozet["ortaklara_odenecek"]),
        "kayit": gun.kayit(("ay-kapanisi", bu_ay)),
        "rakamlar": rakamlar,
        "dagilim": dagilim,
        "kapanis": {"durum": durum, "durum_adi": durum_adi, "cumle": durum_cumlesi, "baglanti": kapanis_baglantisi},
        "kararlar": kararlar,
    }


# --- Uçlar -------------------------------------------------------------------------------


def dashboard_getir(b: Baglam, donem: str | None) -> dict:
    """`GET /dashboard`. Dönemi, dönemin özet cümlesini ve rolün gördüğü parçaları döner."""
    gun = Gun(b)
    d = donem_oku(gun, donem)
    para_izni(gun)
    if gun.destek:
        gun.satis_izni()
        talepler = ozet_talepleri.gorunen_talepler(gun.s, gun.an, d["bas"])
        acilan = [t for t in talepler if icinde(t["acilis"].date().isoformat(), d["bas"], d["bit"])]
        ozet_cumlesi = (
            c.talep_ozeti(d["ad"], len(acilan), sum(1 for t in acilan if t["acik"])) if acilan else f"{d['ad']} açılan destek talebi yok."
        )
    elif gun.satis:
        gun.satis_izni()
        yeni = sum(gun.s.aday_gunleri(d["bas"], d["bit"]).values())
        kazanilan = ozetle(kapananlar(gun, d["bas"], d["bit"]), "kazanildi", d["bas"], d["bit"])[0]
        ozet_cumlesi = c.donem_cumlesi(d["ad"], yeni, kazanilan)
    else:
        ozet_cumlesi = c.tahsilat_cumlesi(d["ad"], tahsilat(gun, d["bas"], d["bit"]))
    return {
        "donem": d["kod"],
        "donem_adi": d["ad"],
        "aralik_cumlesi": c.aralik_cumlesi(d),
        "onceki_donem_adi": d["onceki_ad"],
        "karsilastirma_cumlesi": c.karsilastirma_cumlesi(d),
        "donemler": [dict(x) for x in c.DONEMLER],
        "ozet_cumlesi": ozet_cumlesi,
        "grafikler": [{"kimlik": k, "baslik": c.GRAFIK_BASLIKLARI[k]} for k in rolun_grafikleri(b)],
        "hakedis_var": hakedis_gorur(gun),
    }


def gostergeleri_getir(b: Baglam, donem: str | None) -> dict:
    """`GET /dashboard/gostergeler`. Rol yalnız kendi rakamlarını alır. Sıra ekrandaki sıradır."""
    gun = Gun(b)
    d = donem_oku(gun, donem)
    para_izni(gun)
    liste = []
    if gun.satis:
        gun.satis_izni()
        if not gun.destek:
            liste += _guvenli("satış rakamları", lambda: satis_gostergeleri(gun, d), [])
        liste += _guvenli("destek rakamları", lambda: destek_gostergeleri(gun, d), [])
    if gun.destek:
        liste += _guvenli("kendi işleri", lambda: kendi_is_gostergeleri(gun), [])
    liste += _guvenli("para rakamları", lambda: para_gostergeleri(gun, d), [])
    return {"donem": d["kod"], "gostergeler": liste}


def grafigi_getir(b: Baglam, grafik: str, donem: str | None) -> dict:
    """`GET /dashboard/grafikler/{grafik}`. Rolün görmediği ve bilinmeyen grafik 404 döner."""
    gun = Gun(b)
    d = donem_oku(gun, donem)
    if grafik not in rolun_grafikleri(b):
        raise kayit_yok()
    gun.satis_izni()
    if grafik == "huni":
        return huni_grafigi(gun)
    if grafik == "zaman":
        return zaman_grafigi(gun, d)
    if grafik == "temsilciler":
        return temsilci_grafigi(gun, d)
    if grafik == "talepler":
        return talep_grafigi(gun, d)
    return kayip_grafigi(gun, d)


def hakedisi_getir(b: Baglam, donem: str | None) -> dict:
    """`GET /dashboard/hakedis`. Dönemin bittiği ayın hakediş özetini döner. Bölümü görmeyen rol 404 alır.

    Hakediş bilgisi kapalı olan rol bütün hakediş uçlarındaki gibi 403 alır.
    """
    hakedis_kapisi(b)
    gun = Gun(b)
    donem_oku(gun, donem)
    if not hakedis_gorur(gun):
        raise kayit_yok()
    return ortak_hakedisi(gun) if not b.personel else yonetim_hakedisi(gun)
