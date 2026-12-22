"""Asistan taslakları: hazırlama, okuma, reddetme ve onay denetimi.

Kurallar ön yüzün örnek API'sindeki `taslaklar.ts` ve `taslakDeposu.ts` dosyalarından aktarıldı.
Taslağı model değil sunucu kuralları hazırlar. Taslak hiçbir kaydı değiştirmez.

Kalıcılık:
- `SP Taslak` taslağın kimliğini, hedefini, son sürümünü ve durumunu tutar.
- `SP Taslak Surumu` her sürümün tam içeriğini tutar. Bu tablo yalnız eklenir.
- Aynı hedefin açık taslağı varsa yeni istek aynı kimliği korur. Sürüm bir artar.
- Taslak yalnız onu hazırlatan kullanıcıya, projesine ve rolüne görünür.
"""

import json
import re
from zoneinfo import ZoneInfo

import frappe
from frappe.utils import get_system_timezone, now_datetime

from sales_partner_core import ornek_veri as v
from sales_partner_core.baglam import ApiHatasi, Baglam, denetim_yaz, kayit_yok, sahip_baglami
from sales_partner_core.bicim import gun_metni, kucuk, kurussuz_tutar_metni, para_metni, sayi_metni, yuzde_metni
from sales_partner_core.kararlar import karar_bul, karar_izi

ANLASILMADI = (
    'İsteği anlayamadık. Alanın adını ve yeni değeri yazın. '
    'Örneğin: "Prim oranını yüzde 10 yapın."'
)

# ---------------------------------------------------------------------------
# Karar taslağı
# ---------------------------------------------------------------------------

KARAR_DURUM_ADI = {"bekliyor": "Bekliyor", "onaylandi": "Onaylandı", "reddedildi": "Reddedildi"}
SECIM_ADI = {"onayla": "Onaylanır", "reddet": "Reddedilir"}


def _istekte_secim(istek: str) -> str | None:
    k = kucuk(istek)
    if re.search(r"\bred(?:d|de)|\bret\b", k, re.ASCII):
        return "reddet"
    if re.search(r"\bonay", k, re.ASCII):
        return "onayla"
    return None


def _kurala_gore_secim(k: dict):
    if k["tur"] == "odeme_talebi":
        return "onayla", {
            "kural": "karar.odeme-talepleri-acik",
            "cumle": "Bu ayın kapanışı bitti ve ödeme talepleri açıldı. Tutarı sunucu hesapladı.",
        }
    if k["tur"] == "kural_seti" and k["etki_tutari"] not in (None, 0):
        if k["etki_tutari"] < 0:
            return "onayla", {
                "kural": "karar.kural-daha-az-odeme",
                "cumle": "Senaryoya göre bu taslakla şirket daha az ödeme yapar.",
            }
        return "reddet", {
            "kural": "karar.kural-daha-fazla-odeme",
            "cumle": "Senaryoya göre bu taslakla şirket daha fazla ödeme yapar.",
        }
    return None


def _karar_taslagi(k: dict, istek: str) -> dict:
    if k["tur"] == "ay_kapanisi":
        raise ApiHatasi(409, "kapanis-ekraninda", "Bu kararı ay kapanışı ekranında verin.")
    if k["durum"] != "bekliyor":
        raise ApiHatasi(409, "karar-verildi", "Bu karar daha önce verildi.")
    gerekce = []
    secim = _istekte_secim(istek)
    if secim:
        gerekce.append(
            {
                "kural": "karar.istekteki-cevap",
                "cumle": "İsteğinizde kararı onaylamak istediniz."
                if secim == "onayla"
                else "İsteğinizde kararı reddetmek istediniz.",
            }
        )
    else:
        kural = _kurala_gore_secim(k)
        if not kural:
            raise ApiHatasi(
                409,
                "kural-yok",
                'Bu karar için hazır kural yok. İsteğinize "onaylayın" ya da "reddedin" yazın.',
            )
        secim, g = kural
        gerekce.append(g)
    if k["son_tarih"]:
        gerekce.append(
            {
                "kural": "karar.son-gun-gecti" if k["gecikti"] else "karar.son-gun",
                "cumle": f"Kararın son günü {gun_metni(k['son_tarih'])} idi. Son gün geçti."
                if k["gecikti"]
                else f"Kararın son günü {gun_metni(k['son_tarih'])}.",
            }
        )
    sonraki = "onaylandi" if secim == "onayla" else "reddedildi"
    return {
        "tur": "karar",
        "hedef": {"kod": k["no"]},
        "istek": istek,
        "baslik": k["baslik"],
        "once": {
            "ozet": k["aciklama"],
            "alanlar": [
                {"alan": "durum", "etiket": "Kararın durumu", "deger": KARAR_DURUM_ADI[k["durum"]]},
                {"alan": "cevap", "etiket": "Cevap", "deger": "Henüz verilmedi"},
            ],
        },
        "sonra": {
            "ozet": "Onaylarsanız karar onaylanır."
            if secim == "onayla"
            else "Onaylarsanız karar reddedilir.",
            "alanlar": [
                {"alan": "durum", "etiket": "Kararın durumu", "deger": KARAR_DURUM_ADI[sonraki]},
                {"alan": "cevap", "etiket": "Cevap", "deger": SECIM_ADI[secim]},
            ],
        },
        "farklar": [
            {
                "alan": "durum",
                "etiket": "Kararın durumu",
                "once": KARAR_DURUM_ADI[k["durum"]],
                "sonra": KARAR_DURUM_ADI[sonraki],
            },
            {"alan": "cevap", "etiket": "Cevap", "once": "Henüz verilmedi", "sonra": SECIM_ADI[secim]},
        ],
        "gerekce": gerekce,
        "kaynaklar": [
            {"tur": "karar", "baslik": k["baslik"], "adres": f"/yonetim/kararlar?karar={k['no']}"},
            {"tur": "inceleme", "baslik": "Kararın inceleme ekranı", "adres": k["adres"]},
        ],
        "etki": k["etki"] if secim == "onayla" else None,
        "onay_turu": "para" if k["tur"] == "odeme_talebi" else "kural",
        "geri_alinabilir": False,
        "uygulama": {"tur": "karar", "no": k["no"], "secim": secim},
        "iz": karar_izi(k),
    }


# ---------------------------------------------------------------------------
# Kural taslağı
# ---------------------------------------------------------------------------

ALANLAR = [
    {"blok": "maas-prim", "ayar": "kota_carpani", "anahtar": r"çarpan", "tur": "sayi", "etiket": "Kota çarpanı"},
    {"blok": "maas-prim", "ayar": "prim_orani", "anahtar": r"prim", "tur": "oran", "etiket": "Prim oranı"},
    {"blok": "takip-suresi", "ayar": "gecerlilik_ay", "anahtar": r"takip", "tur": "ay", "etiket": "Takip süresi"},
    {
        "blok": "taban-oran",
        "ayar": "kapatir",
        "anahtar": r"taban",
        "tur": "oran",
        "etiket": "Satışı kapatanın taban oranı",
    },
    {"blok": "hak-kazanma", "ayar": "olcum_suresi_ay", "anahtar": r"ölçüm", "tur": "ay", "etiket": "Ölçüm süresi"},
    {
        "blok": "hak-kazanma",
        "ayar": "esik",
        "anahtar": r"eşik|hak kazanma",
        "tur": "tutar",
        "etiket": "Hak kazanma eşiği",
    },
]

SAYI = r"(\d{1,3}(?:\.\d{3})+|\d+(?:,\d+)?)"


def _sayi_oku(istek: str):
    yuzdeli = re.search(r"(?:%|yüzde)\s*" + SAYI, istek, re.ASCII) or re.search(
        SAYI + r"\s*%", istek, re.ASCII
    )
    eslesme = yuzdeli or re.search(SAYI, istek, re.ASCII)
    if not eslesme:
        return None
    try:
        deger = float(eslesme.group(1).replace(".", "").replace(",", "."))
    except ValueError:
        return None
    return {"deger": deger, "yuzde": yuzdeli is not None}


def _sayi_mi(x) -> bool:
    return isinstance(x, (int, float)) and not isinstance(x, bool)


def _tam_mi(x) -> bool:
    return _sayi_mi(x) and float(x).is_integer()


def _js_sayi(d: float):
    """JSON'a JavaScript gibi yazılsın diye tam sayı `int` olur."""
    return int(d) if float(d).is_integer() else d


def _deger_metni(tur: str, deger) -> str:
    if not _sayi_mi(deger):
        return "Yok"
    if tur == "oran":
        return f"%{sayi_metni(deger * 100)}"
    if tur == "ay":
        return f"{_js_sayi(deger)} ay"
    if tur == "tutar":
        return kurussuz_tutar_metni(deger)
    return sayi_metni(deger)


def _yeni_deger(alan: dict, okunan: dict):
    d = okunan["deger"]
    t = alan["tur"]
    if t == "oran":
        if d < 0 or d > 100:
            return "Oran yüzde 0 ile yüzde 100 arasında olmalı."
        return round(d * 100) / 10000
    if t == "ay":
        if not float(d).is_integer() or d < 1 or d > 36:
            return "Süre 1 ile 36 ay arasında olmalı."
        return int(d)
    if t == "tutar":
        if d < 0:
            return "Tutar sıfırdan küçük olamaz."
        return _js_sayi(d)
    if d <= 0:
        return "Değer sıfırdan büyük olmalı."
    return _js_sayi(d)


KATKI_SIRASI = ("kapatir", "tanistir")
KATKI_OZNESI = {"kapatir": "satışı kapatan", "tanistir": "tanıştıran"}
KAYDEDILDI = "Bu bloğun ayarları kaydedildi."


def _buyuk_harf(m: str) -> str:
    if not m:
        return m
    ilk = m[0]
    ilk = "İ" if ilk == "i" else ilk.upper()
    return ilk + m[1:]


def _blok_ozeti(tur: str, a, katkilar) -> str:
    """Bloğun işini yalın Türkçe yazar. Taslağın değiştirebildiği bloklar için yazıcı vardır."""
    if not isinstance(a, dict):
        return KAYDEDILDI
    oran_mi = lambda x: _sayi_mi(x) and 0 <= x <= 1  # noqa: E731
    if tur == "takip-suresi":
        g = a.get("gecerlilik_ay")
        if _tam_mi(g) and g >= 1:
            return f"Tanıştırma {_js_sayi(g)} ay içinde satışa dönerse geçerlidir."
        return KAYDEDILDI
    if tur == "taban-oran":
        parcalar = []
        for k in KATKI_SIRASI:
            if k in a and (not katkilar or k in katkilar):
                if not oran_mi(a[k]):
                    return KAYDEDILDI
                parcalar.append(f"{KATKI_OZNESI[k]} {yuzde_metni(a[k])}")
        return f"{_buyuk_harf(', '.join(parcalar))} ile başlar." if parcalar else KAYDEDILDI
    if tur == "hak-kazanma":
        s, e = a.get("olcum_suresi_ay"), a.get("esik")
        if _tam_mi(s) and s >= 1 and _sayi_mi(e) and e >= 0:
            return (
                f"Ortak ilk {_js_sayi(s)} ayında en az bir ay {para_metni(e)} tahsilat yapmazsa "
                "2. yıldan sonra pay almaz."
            )
        return KAYDEDILDI
    if tur == "maas-prim":
        kc, po = a.get("kota_carpani"), a.get("prim_orani")
        if not _sayi_mi(kc) or kc < 0 or not oran_mi(po):
            return KAYDEDILDI
        cumleler = []
        if _sayi_mi(a.get("maas_alt")) and _sayi_mi(a.get("maas_ust")):
            cumleler.append(f"Maaş {para_metni(a['maas_alt'])} ile {para_metni(a['maas_ust'])} arasıdır.")
        cumleler.append(f"Kota maaşın {sayi_metni(kc)} katıdır.")
        cumleler.append(f"Kotayı aşan cironun {yuzde_metni(po)} kısmı prim olur.")
        return " ".join(cumleler)
    return KAYDEDILDI


def _sirali_json(x) -> str:
    if isinstance(x, list):
        return "[" + ",".join(_sirali_json(i) for i in x) + "]"
    if isinstance(x, dict):
        return "{" + ",".join(f"{json.dumps(k, ensure_ascii=False)}:{_sirali_json(x[k])}" for k in sorted(x)) + "}"
    if _sayi_mi(x) and float(x).is_integer():
        return str(int(x))
    return json.dumps(x, ensure_ascii=False)


def kural_izi(kural: dict) -> str:
    return _sirali_json(
        {
            "tarih": kural.get("yururluk_tarihi"),
            "bloklar": [{"tur": b["tur"], "ayarlar": b["ayarlar"]} for b in kural["bloklar"]],
        }
    )


def kural_bul(proje: str, tur: str, surum: int) -> dict | None:
    for k in v.kural_setleri():
        if k["proje"] == proje and k["tur"] == tur and k["surum"] == surum:
            return k
    return None


def _yururlukteki_kural(proje: str, tur: str) -> dict | None:
    for k in v.kural_setleri():
        if k["proje"] == proje and k["tur"] == tur and k["durum"] == "yururlukte":
            return k
    return None


def _tur_adlari() -> dict:
    return {t["kod"]: t["ad"] for t in v.turler()}


def _blok_adi(tur: str) -> str:
    return next((k["ad"] for k in v.kural_bloklari() if k["tur"] == tur), tur)


def _kural_taslagi(proje: str, hedef: dict, istek: str) -> dict:
    if hedef.get("surum") is None:
        raise ApiHatasi(400, "surum-yok", "Kural taslağının sürüm numarasını gönderin.")
    kural = kural_bul(proje, hedef["kod"], hedef["surum"])
    if not kural:
        raise kayit_yok()
    if kural["durum"] != "taslak":
        raise ApiHatasi(409, "onayli-surum", "Onaylı sürüm değişmez. Önce yeni bir taslak açın.")
    k_istek = kucuk(istek)
    alan = next(
        (
            a
            for a in ALANLAR
            if re.search(a["anahtar"], k_istek) and any(b["tur"] == a["blok"] for b in kural["bloklar"])
        ),
        None,
    )
    okunan = _sayi_oku(k_istek)
    if not alan or not okunan:
        raise ApiHatasi(409, "istek-anlasilmadi", ANLASILMADI)
    yeni = _yeni_deger(alan, okunan)
    if isinstance(yeni, str):
        raise ApiHatasi(409, "deger-gecersiz", yeni)
    yer = next(i for i, b in enumerate(kural["bloklar"]) if b["tur"] == alan["blok"])
    eski_blok = kural["bloklar"][yer]
    eski = eski_blok["ayarlar"].get(alan["ayar"])
    if eski == yeni:
        raise ApiHatasi(409, "ayni-deger", "Bu değer taslakta zaten var. Başka bir değer yazın.")
    yeni_ayarlar = {**eski_blok["ayarlar"], alan["ayar"]: yeni}
    bloklar = [
        {"tur": b["tur"], "ayarlar": yeni_ayarlar if i == yer else b["ayarlar"]}
        for i, b in enumerate(kural["bloklar"])
    ]
    katkilar = next((t.get("katkilar") for t in v.turler() if t["kod"] == kural["tur"]), None)
    tur_adi = _tur_adlari().get(kural["tur"], kural["tur"])
    ad = _blok_adi(alan["blok"])
    eski_metin = _deger_metni(alan["tur"], eski)
    yeni_metin = _deger_metni(alan["tur"], yeni)
    eski_ozet = _blok_ozeti(alan["blok"], eski_blok["ayarlar"], katkilar)
    yeni_ozet = _blok_ozeti(alan["blok"], yeni_ayarlar, katkilar)
    deger_alani = f"{alan['blok']}.{alan['ayar']}"
    ozet_alani = f"{alan['blok']}.anlatim"
    ozet_etiketi = f"{ad} bloğunun anlatımı"
    etiket_kucuk = kucuk(alan["etiket"])
    kaynaklar = [
        {
            "tur": "kural-surumu",
            "baslik": f"{tur_adi}, sürüm {kural['surum']} taslağı",
            "adres": f"/yonetim/turler/{kural['tur']}/kurallar/{kural['surum']}",
        }
    ]
    yururlukte = _yururlukteki_kural(proje, kural["tur"])
    if yururlukte:
        kaynaklar.append(
            {
                "tur": "kural-surumu",
                "baslik": f"{tur_adi}, yürürlükteki sürüm {yururlukte['surum']}",
                "adres": f"/yonetim/turler/{kural['tur']}/kurallar/{yururlukte['surum']}",
            }
        )
    farklar = [{"alan": deger_alani, "etiket": alan["etiket"], "once": eski_metin, "sonra": yeni_metin}]
    if eski_ozet != yeni_ozet:
        farklar.append({"alan": ozet_alani, "etiket": ozet_etiketi, "once": eski_ozet, "sonra": yeni_ozet})
    return {
        "tur": "kural",
        "hedef": {"kod": kural["tur"], "surum": kural["surum"]},
        "istek": istek,
        "baslik": f"{tur_adi} için {etiket_kucuk} değişikliği",
        "once": {
            "ozet": f"Taslakta {etiket_kucuk} {eski_metin}.",
            "alanlar": [
                {"alan": deger_alani, "etiket": alan["etiket"], "deger": eski_metin},
                {"alan": ozet_alani, "etiket": ozet_etiketi, "deger": eski_ozet},
            ],
        },
        "sonra": {
            "ozet": f"Onaylarsanız {etiket_kucuk} {yeni_metin} olur.",
            "alanlar": [
                {"alan": deger_alani, "etiket": alan["etiket"], "deger": yeni_metin},
                {"alan": ozet_alani, "etiket": ozet_etiketi, "deger": yeni_ozet},
            ],
        },
        "farklar": farklar,
        "gerekce": [
            {
                "kural": "kural.istekteki-deger",
                "cumle": f"Yeni değeri siz yazdınız: {yeni_metin}. Asistan değer seçmedi.",
            },
            {
                "kural": "kural.tek-alan",
                "cumle": f"Taslak yalnız {ad} bloğundaki bu alanı değiştirir. Diğer bloklar aynı kalır.",
            },
            {
                "kural": "kural.senaryo-gerekir",
                "cumle": "Taslak değişince son senaryo silinir. Yayından önce senaryoyu yeniden çalıştırın.",
            },
        ],
        "kaynaklar": kaynaklar,
        "etki": None,
        "onay_turu": "kural",
        "geri_alinabilir": True,
        "uygulama": {
            "tur": "kural",
            "kural_turu": kural["tur"],
            "surum": kural["surum"],
            "yururluk_tarihi": kural.get("yururluk_tarihi"),
            "bloklar": bloklar,
        },
        "iz": kural_izi(kural),
    }


# ---------------------------------------------------------------------------
# Kalıcılık
# ---------------------------------------------------------------------------


def _zaman_metni() -> str:
    simdi = now_datetime().replace(microsecond=0)
    return simdi.replace(tzinfo=ZoneInfo(get_system_timezone())).isoformat()


def _taslak_kaydi(b: Baglam, kimlik: str, kilitle: bool = False):
    if not isinstance(kimlik, str) or not re.fullmatch(r"T-[0-9]{4}", kimlik):
        return None
    ad = frappe.db.get_value(
        "SP Taslak",
        {"name": kimlik, "proje": b.proje, "kullanici": b.kullanici, "rol": b.rol},
        "name",
        for_update=kilitle,
    )
    return frappe.get_doc("SP Taslak", ad) if ad else None


def _surum_icerigi(kimlik: str, surum: int) -> dict:
    satir = frappe.db.get_value(
        "SP Taslak Surumu", {"taslak": kimlik, "surum": surum}, ["icerik", "iz"], as_dict=True
    )
    icerik = json.loads(satir.icerik)
    icerik["iz"] = satir.iz
    return icerik


def _gorunum(t, icerik: dict) -> dict:
    """Sözleşmedeki `Taslak` gövdesi. İz alanı dışarı çıkmaz."""
    govde = {k: x for k, x in icerik.items() if k != "iz"}
    govde["kimlik"] = t.name
    govde["surum"] = t.son_surum
    govde["durum"] = t.durum
    return govde


def _hedef_izi(b: Baglam, t, icerik: dict) -> str | None:
    if t.tur == "karar":
        k = karar_bul(b.proje, t.hedef_kod, b.rol)
        return karar_izi(k) if k else None
    kural = kural_bul(b.proje, t.hedef_kod, t.hedef_surum) if t.hedef_surum else None
    return kural_izi(kural) if kural else None


def _eskidiyse_isaretle(b: Baglam, t, icerik: dict) -> None:
    """Hedef kayıt taslaktan sonra değiştiyse açık taslak eskir. Durum hemen kaydedilir."""
    if t.durum == "taslak" and _hedef_izi(b, t, icerik) != icerik["iz"]:
        t.db_set("durum", "eskidi", update_modified=True)
        denetim_yaz(b, "taslak.eskidi", "SP Taslak", t.name, "Hedef kayıt değişti. Taslak eskidi.")
        frappe.db.commit()


def _istegi_oku(govde):
    if not isinstance(govde, dict) or not isinstance(govde.get("hedef"), dict):
        return None
    tur, hedef, istek = govde.get("tur"), govde["hedef"], govde.get("istek")
    if tur not in ("karar", "kural"):
        return None
    kod = hedef.get("kod")
    if not isinstance(kod, str) or not kod:
        return None
    surum = hedef.get("surum")
    if surum is not None and not (isinstance(surum, int) and not isinstance(surum, bool) and surum > 0):
        return None
    if not isinstance(istek, str) or len(istek) > 500:
        return None
    temiz = {"kod": kod} if surum is None else {"kod": kod, "surum": surum}
    return tur, temiz, istek.strip()


def taslak_hazirla(govde) -> dict:
    b = sahip_baglami()
    okunan = _istegi_oku(govde)
    if not okunan:
        raise ApiHatasi(400, "gecersiz-govde", "Taslağın türünü, hedefini ve isteğini gönderin.")
    tur, hedef, istek = okunan
    if tur == "karar":
        karar = karar_bul(b.proje, hedef["kod"], b.rol)
        if not karar:
            raise kayit_yok()
        icerik = _karar_taslagi(karar, istek)
    else:
        if not istek:
            raise ApiHatasi(409, "istek-anlasilmadi", ANLASILMADI)
        icerik = _kural_taslagi(b.proje, hedef, istek)

    hedef_surum = icerik["hedef"].get("surum")
    filtre = {
        "proje": b.proje,
        "kullanici": b.kullanici,
        "rol": b.rol,
        "tur": icerik["tur"],
        "hedef_kod": icerik["hedef"]["kod"],
        "durum": "taslak",
    }
    adaylar = frappe.get_all("SP Taslak", filters=filtre, fields=["name", "hedef_surum"], order_by="creation desc")
    acik_ad = next((a.name for a in adaylar if (a.hedef_surum or None) == hedef_surum), None)
    if acik_ad:
        t = frappe.get_doc("SP Taslak", acik_ad)
        t.lock()
        t.reload()
    else:
        t = frappe.get_doc(
            {
                "doctype": "SP Taslak",
                "proje": b.proje,
                "kullanici": b.kullanici,
                "rol": b.rol,
                "tur": icerik["tur"],
                "hedef_kod": icerik["hedef"]["kod"],
                "hedef_surum": hedef_surum,
                "son_surum": 0,
                "durum": "taslak",
            }
        ).insert(ignore_permissions=True)
    surum = (t.son_surum or 0) + 1
    iz = icerik.pop("iz")
    icerik.update({"olusturan": "asistan", "uretim": "kural", "olusturma_zamani": _zaman_metni()})
    frappe.get_doc(
        {
            "doctype": "SP Taslak Surumu",
            "taslak": t.name,
            "surum": surum,
            "tur": icerik["tur"],
            "hedef": json.dumps(icerik["hedef"], ensure_ascii=False),
            "once": json.dumps(icerik["once"], ensure_ascii=False),
            "sonra": json.dumps(icerik["sonra"], ensure_ascii=False),
            "farklar": json.dumps(icerik["farklar"], ensure_ascii=False),
            "icerik": json.dumps(icerik, ensure_ascii=False),
            "iz": iz,
            "kullanici": b.kullanici,
            "zaman": now_datetime(),
        }
    ).insert(ignore_permissions=True)
    t.db_set({"son_surum": surum, "durum": "taslak"}, update_modified=True)
    denetim_yaz(
        b,
        "taslak.hazirla",
        "SP Taslak",
        t.name,
        f"{t.name} taslağının {surum}. sürümü hazırlandı.",
        {"surum": surum, "tur": icerik["tur"], "hedef": icerik["hedef"], "istek": istek},
    )
    return _gorunum(t, icerik)


def taslak_getir(kimlik: str) -> dict:
    b = sahip_baglami()
    t = _taslak_kaydi(b, kimlik)
    if not t:
        raise kayit_yok()
    icerik = _surum_icerigi(t.name, t.son_surum)
    _eskidiyse_isaretle(b, t, icerik)
    return _gorunum(t, icerik)


def taslak_reddet(kimlik: str, govde) -> dict:
    b = sahip_baglami()
    if not isinstance(govde, dict) or not isinstance(govde.get("surum"), int) or isinstance(govde.get("surum"), bool):
        raise ApiHatasi(400, "gecersiz-govde", "İncelediğiniz taslağın sürümünü gönderin.")
    t = _taslak_kaydi(b, kimlik, kilitle=True)
    if not t:
        raise kayit_yok()
    icerik = _surum_icerigi(t.name, t.son_surum)
    _eskidiyse_isaretle(b, t, icerik)
    if t.durum not in ("taslak", "eskidi"):
        raise ApiHatasi(409, "taslak-kapali", "Bu taslak kapandı. Yeni bir taslak hazırlayın.")
    if t.son_surum != govde["surum"]:
        raise ApiHatasi(409, "taslak-degisti", "Taslak değişti. Yeni hâlini inceleyin.")
    t.db_set("durum", "reddedildi", update_modified=True)
    denetim_yaz(b, "taslak.reddet", "SP Taslak", t.name, f"{t.name} taslağı reddedildi.", {"surum": t.son_surum})
    return _gorunum(t, icerik)


# ---------------------------------------------------------------------------
# Onay denetimi
# ---------------------------------------------------------------------------


def taslak_bagini_denetle(b: Baglam, bag, *, tur: str, kod: str, surum, iz: str, ayni_mi) -> dict | None:
    """Gövdedeki taslak bağını denetler. Bağ yoksa `None` döner.

    Sorun varsa 409 verir:
    - taslak yoksa ya da başka hedefe aitse `taslak-yok`,
    - taslak kapandıysa `taslak-kapali`,
    - kullanıcı eski sürümü onaylıyorsa `taslak-degisti`,
    - hedef kayıt taslaktan sonra değiştiyse `taslak-eskidi`,
    - gönderilen değişiklik taslaktakiyle aynı değilse `taslak-farkli`.
    """
    if bag is None:
        return None
    if (
        not isinstance(bag, dict)
        or not isinstance(bag.get("kimlik"), str)
        or not isinstance(bag.get("surum"), int)
        or isinstance(bag.get("surum"), bool)
    ):
        raise ApiHatasi(400, "taslak-bagi-gecersiz", "Taslağın kimliğini ve sürümünü gönderin.")
    t = _taslak_kaydi(b, bag["kimlik"], kilitle=True)
    if not t or t.tur != tur or t.hedef_kod != kod or (t.hedef_surum or None) != surum:
        raise ApiHatasi(409, "taslak-yok", "Bu kayıt için taslak bulunamadı. Taslağı yeniden hazırlayın.")
    if t.durum != "taslak":
        raise ApiHatasi(409, "taslak-kapali", "Bu taslak kapandı. Yeni bir taslak hazırlayın.")
    if t.son_surum != bag["surum"]:
        denetim_yaz(
            b,
            "taslak.onay-reddedildi",
            "SP Taslak",
            t.name,
            "Eski sürüm onaylanmak istendi. İstek 409 ile geri çevrildi.",
            {"gonderilen_surum": bag["surum"], "son_surum": t.son_surum},
        )
        frappe.db.commit()
        raise ApiHatasi(409, "taslak-degisti", "Taslak değişti. Yeni hâlini inceleyin.")
    icerik = _surum_icerigi(t.name, t.son_surum)
    if icerik["iz"] != iz:
        t.db_set("durum", "eskidi", update_modified=True)
        denetim_yaz(b, "taslak.eskidi", "SP Taslak", t.name, "Hedef kayıt değişti. Taslak eskidi.")
        frappe.db.commit()
        raise ApiHatasi(409, "taslak-eskidi", "Kayıt taslaktan sonra değişti. Yeni bir taslak hazırlayın.")
    if not ayni_mi(icerik["uygulama"]):
        raise ApiHatasi(
            409,
            "taslak-farkli",
            "Gönderilen değişiklik taslakla aynı değil. Taslağı yeniden inceleyin.",
        )
    return {"kimlik": t.name, "surum": t.son_surum}


def onaylandi_isaretle(b: Baglam, kimlik: str) -> None:
    t = _taslak_kaydi(b, kimlik, kilitle=True)
    if t:
        t.db_set("durum", "onaylandi", update_modified=True)
        denetim_yaz(b, "taslak.onaylandi", "SP Taslak", t.name, f"{t.name} taslağı onaylandı.", {"surum": t.son_surum})
