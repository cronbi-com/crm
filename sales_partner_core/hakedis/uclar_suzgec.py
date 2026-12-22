"""Süzgeç uçları: düz cümleyi liste süzgecine çevirir. Saf Python'dur.

Kullanıcı düz bir cümle yazar. Örneğin "Geçen ay pasif olan çözüm ortakları" yazar.
Sunucu cümleyi sabit kurallarla ekranın adres süzgecine çevirir. Model kullanılmaz.
Aynı cümle her zaman aynı süzgeci verir. Bu uçlar veri okumaz ve veri değiştirmez.

Kurallar kelime köklerine bakar. Örneğin "ayrıl" kökü "ayrılan" ve "ayrıldı" kelimelerini tutar.
Kurala uymayan anlamlı kelimeler "anlaşılmayan" listesine girer. Sunucu tahmin yürütmez.
Tür adları kural deposundaki türlerden gelir.

Kaynak: ön yüzün örnek API'sindeki `suzgec.ts`.
"""

from __future__ import annotations

import re
import unicodedata

from .gorunum import Gorunum
from .hata import Hata
from .sayi import ay_ekle, ay_metni
from .yetki import personel_sart

EKRANLAR = ("yonetim-ortaklar", "musteriler", "yonetim-odemeler", "yonetim-senaryolar")
CUMLE_EN_UZUN = 200
# Cevabı gerçek sunucunun sabit kuralları üretir. Sözleşmede bu değer `kural` olur. Örnek API `ornek-kural` yazar.
URETIM = "kural"
EKRAN_HATASI = 'Ekranın kimliğini yazın. Örneğin "yonetim-ortaklar" yazın.'
CUMLE_HATASI = "En fazla 200 harflik bir cümle yazın."
ANLASILMADI = "Bu cümleden bir süzgeç çıkaramadık. Önerilen cümlelerden birini deneyin."

# Her ekranda anlamı olmayan bağlaç ve istek kelimeleri. Tam eşleşme ister.
DOLGU = frozenset(
    "olan olanlar olanları olanların ve ile için bana tüm bütün hepsi hangi hangileri sadece yalnız yalnızca "
    "durumu durumdaki durumda türü türündeki türünde türdeki edilen edilmiş veren şu bu listesi "
    "ayı ayında ayındaki ayki".split()
)
# Ad aramasını anlatan kelimeler. Yalnız cümlede tırnaklı bir ad varsa dolgu sayılır.
AD_KELIMELERI = frozenset(("adında", "adı", "isminde", "ismi", "geçen"))
# Dolgu sayılan kelime kökleri. Örneğin "göster" kökü "gösterin" kelimesini tutar.
DOLGU_KOKLERI = ("göster", "listele", "getir", "bulun", "açın")
AY_KOKLERI = ("ocak", "şubat", "mart", "nisan", "mayıs", "haziran", "temmuz", "ağustos", "eylül", "ekim", "kasım", "aralık")
TIRNAK = re.compile(r'["“”]([^"“”]+)["“”]')
SON_SIRA = 10**9


def kucuk(metin: str) -> str:
    """Türkçe küçük harf. "I" harfi "ı", "İ" harfi "i" olur."""
    return metin.replace("I", "ı").replace("İ", "i").lower()


def buyuk_basla(metin: str) -> str:
    if not metin:
        return metin
    ilk = {"i": "İ", "ı": "I"}.get(metin[0], metin[0].upper())
    return ilk + metin[1:]


def kok(kelime: str) -> str:
    """Kelimenin kökü: en az 4 harf, uzun kelimede son iki harf atılır. "Ortağı" → "orta"."""
    k = kucuk(kelime)
    return k if len(k) <= 4 else k[: max(4, len(k) - 2)]


# ---------------------------------------------------------------------------
# Kalıplar. Bir kalıp: kelime kökleri sırayla eşleşirse anahtar bu değeri alır.
# ---------------------------------------------------------------------------


def _kalip(kokler, anahtar: str, deger: str, deger_adi: str, ifade: str) -> dict:
    """`deger_adi` etiketteki yazıdır, örneğin "Pasif". `ifade` açıklama cümlesindeki parçadır."""
    return {"kokler": list(kokler), "anahtar": anahtar, "deger": deger, "deger_adi": deger_adi, "ifade": ifade}


def _durum(kokler, deger: str, deger_adi: str, ifade: str | None = None) -> dict:
    return _kalip(kokler, "durum", deger, deger_adi, ifade or f"durumu {kucuk(deger_adi)} olan")


def _tur_kaliplari(turler: list) -> list:
    """Kural deposundaki türlerden tür kalıpları. "Çözüm ortağı" → ["çözü", "orta"]."""
    return [_kalip([kok(k) for k in t["ad"].split()], "tur", t["kod"], t["ad"], f"türü {kucuk(t['ad'])} olan") for t in turler]


def _ay(kokler, ay: str) -> dict:
    return _kalip(kokler, "ay", ay, ay_metni(ay), f"{ay_metni(ay)} ayına ait")


def _ay_kaliplari(bu_ay: str) -> list:
    """Ay kalıpları: "bu ay", "geçen ay" ve ay adları.

    Yılsız ay adı içinde bulunulan aydan geriye doğru en yakın aydır.
    Örneğin bu ay Kasım 2026 ise "ekim" Ekim 2026 olur, "aralık" Aralık 2025 olur.
    """
    onceki = ay_ekle(bu_ay, -1)
    bu_yil = int(bu_ay[:4])
    kaliplar = [_ay(["bu", "ay"], bu_ay), _ay(["geçen", "ay"], onceki), _ay(["önceki", "ay"], onceki), _ay(["geçtiğimiz", "ay"], onceki)]
    for sira, ad in enumerate(AY_KOKLERI, start=1):
        for yil in (bu_yil - 1, bu_yil):
            kaliplar.append(_ay([ad, str(yil)], f"{yil}-{sira:02d}"))
        ay = f"{bu_yil}-{sira:02d}"
        if ay > bu_ay:
            ay = ay_ekle(ay, -12)
        kaliplar.append(_ay([ad], ay))
    return kaliplar


def _belge_kaliplari() -> list:
    kaliplar = []
    for ad in ("fatura", "belge"):
        for k in ("gelmey", "gelmem", "eksik", "beklen"):
            kaliplar.append(_kalip([ad, k], "belge", "bekleniyor", "Fatura bekleniyor", "faturası beklenen"))
        for k in ("gelen", "gelmiş", "geldi"):
            kaliplar.append(_kalip([ad, k], "belge", "geldi", "Fatura geldi", "faturası gelen"))
        for k in ("gerekmey", "gerekmiy", "istenmey"):
            kaliplar.append(_kalip([ad, k], "belge", "gerekmiyor", "Fatura gerekmiyor", "fatura gerekmeyen"))
    kaliplar.append(_kalip(["faturasız"], "belge", "bekleniyor", "Fatura bekleniyor", "faturası beklenen"))
    return kaliplar


def ekran_kurali(ekran: str, turler: list, bu_ay: str) -> dict:
    """Ekranın kuralı.

    `isim` açıklama cümlesindeki liste adıdır. `anahtar_adlari` anahtarların etiketteki adıdır.
    `ara_var` ad aramasının bu ekranda olup olmadığını söyler.
    `isim_kokleri` ekranın kendi listesini anlatan köklerdir. Bu kelimeler anlaşılmayan sayılmaz.
    """
    if ekran == "yonetim-ortaklar":
        return {
            "isim": "ortaklar",
            "anahtar_adlari": {"tur": "Tür", "durum": "Durum", "ara": "Ad"},
            "ara_var": True,
            "isim_kokleri": ("ortak", "ortağ"),
            "kaliplar": [
                _durum(["etkin", "olmay"], "pasif", "Pasif"),
                _durum(["pasif"], "pasif", "Pasif"),
                _durum(["çalışmay"], "pasif", "Pasif"),
                _durum(["durgun"], "pasif", "Pasif"),
                _durum(["etkin"], "etkin", "Etkin"),
                _durum(["aktif"], "etkin", "Etkin"),
                _durum(["çalışan"], "etkin", "Etkin"),
                *_tur_kaliplari(turler),
            ],
        }
    if ekran == "musteriler":
        return {
            "isim": "müşteriler",
            "anahtar_adlari": {"durum": "Durum", "ara": "Ad"},
            "ara_var": True,
            "isim_kokleri": ("müşteri",),
            "kaliplar": [
                _durum(["devam", "eden"], "aktif", "Aktif"),
                _durum(["aktif"], "aktif", "Aktif"),
                _durum(["etkin"], "aktif", "Aktif"),
                _durum(["ayrıl"], "ayrildi", "Ayrıldı", "ayrılmış"),
                _durum(["giden"], "ayrildi", "Ayrıldı", "ayrılmış"),
                _durum(["bırakan"], "ayrildi", "Ayrıldı", "ayrılmış"),
                _durum(["iade"], "iade", "İade", "iade edilmiş"),
            ],
        }
    if ekran == "yonetim-odemeler":
        return {
            "isim": "ödeme talepleri",
            "anahtar_adlari": {"ay": "Ay", "durum": "Durum", "belge": "Belge"},
            "ara_var": False,
            "isim_kokleri": ("ödeme", "talep"),
            "kaliplar": [
                *_ay_kaliplari(bu_ay),
                *_belge_kaliplari(),
                _durum(["onay", "bekley"], "bekliyor", "Onay bekliyor", "onay bekleyen"),
                _durum(["bekletil"], "bekletildi", "Bekletildi", "bekletilmiş"),
                _durum(["bekley"], "bekliyor", "Onay bekliyor", "onay bekleyen"),
                _durum(["bekliyor"], "bekliyor", "Onay bekliyor", "onay bekleyen"),
                _durum(["onaylan"], "onaylandi", "Onaylandı", "onaylanmış"),
                _durum(["ödenen"], "odendi", "Ödendi", "ödenmiş"),
                _durum(["ödendi"], "odendi", "Ödendi", "ödenmiş"),
                _durum(["ödenmiş"], "odendi", "Ödendi", "ödenmiş"),
            ],
        }
    return {
        "isim": "senaryolar",
        "anahtar_adlari": {"tur": "Tür", "durum": "Durum"},
        "ara_var": False,
        "isim_kokleri": ("senaryo",),
        "kaliplar": [
            _durum(["sırada"], "sirada", "Sırada", "sırada bekleyen"),
            _durum(["bekley"], "sirada", "Sırada", "sırada bekleyen"),
            _durum(["devam", "eden"], "calisiyor", "Çalışıyor", "hâlâ çalışan"),
            _durum(["çalış"], "calisiyor", "Çalışıyor", "hâlâ çalışan"),
            _durum(["süren"], "calisiyor", "Çalışıyor", "hâlâ çalışan"),
            _durum(["tamamlan"], "tamamlandi", "Tamamlandı", "tamamlanmış"),
            _durum(["biten"], "tamamlandi", "Tamamlandı", "tamamlanmış"),
            _durum(["bitmiş"], "tamamlandi", "Tamamlandı", "tamamlanmış"),
            _durum(["sonuçlan"], "tamamlandi", "Tamamlandı", "tamamlanmış"),
            _durum(["hata"], "hata", "Hata verdi", "hata vermiş"),
            _durum(["başarısız"], "hata", "Hata verdi", "hata vermiş"),
            *_tur_kaliplari(turler),
        ],
    }


# ---------------------------------------------------------------------------
# Çözüm
# ---------------------------------------------------------------------------


def _tirnaklari_ayir(cumle: str):
    """Tırnak içindeki metni ayırır. Tırnak "..." ya da “...” olabilir."""
    tirnaklar = []

    def ayir(eslesme) -> str:
        temiz = eslesme.group(1).strip()
        if temiz:
            tirnaklar.append(temiz)
        return " "

    return tirnaklar, TIRNAK.sub(ayir, cumle)


def _harf_mi(h: str) -> bool:
    return unicodedata.category(h)[0] in ("L", "N")


def _kelimeler(metin: str) -> list:
    """Metni kelimelere böler. Kesme işareti atılır. Harf ve rakam dışındaki her şey ayırıcıdır."""
    temiz = "".join(h if _harf_mi(h) else " " for h in metin.replace("'", "").replace("’", ""))
    return [{"metin": m, "kucuk": kucuk(m), "kullanildi": False} for m in temiz.split()]


def _eslesir(liste: list, bas: int, kokler: list) -> bool:
    if bas + len(kokler) > len(liste):
        return False
    return all(not liste[bas + i]["kullanildi"] and liste[bas + i]["kucuk"].startswith(k) for i, k in enumerate(kokler))


def _dolgu_mu(kelime: dict, kural: dict) -> bool:
    k = kelime["kucuk"]
    return k in DOLGU or k.startswith(DOLGU_KOKLERI) or k.startswith(kural["isim_kokleri"])


def _anlasilmayanlar(liste: list, kural: dict) -> list:
    """Kullanılmayan anlamlı kelimeleri döner. Yan yana duran kelimeler tek parça olur."""
    sonuc, parca = [], []
    for kelime in liste:
        if not kelime["kullanildi"] and not _dolgu_mu(kelime, kural):
            parca.append(kelime["metin"])
            continue
        if parca:
            sonuc.append(" ".join(parca))
        parca = []
    if parca:
        sonuc.append(" ".join(parca))
    return sonuc


def _etiket(kural: dict, anahtar: str, deger_adi: str) -> str:
    return f"{kural['anahtar_adlari'].get(anahtar, anahtar)}: {deger_adi}"


def cumleyi_coz(ekran: str, cumle: str, turler: list, bu_ay: str) -> dict:
    """Cümleyi süzgece çevirir. Aynı cümle her zaman aynı sonucu verir."""
    kural = ekran_kurali(ekran, turler, bu_ay)
    tirnaklar, kalan = _tirnaklari_ayir(cumle)
    liste = _kelimeler(kalan)
    bulunan: list = []  # (sıra, ifade, parça)
    anlasilmayan: list = []
    dolu: set = set()

    # Uzun kalıp önce denenir. Böylece "etkin olmayan" kalıbı "etkin" kalıbından önce gelir.
    for kalip in sorted(kural["kaliplar"], key=lambda k: -len(k["kokler"])):
        for i in range(len(liste)):
            if not _eslesir(liste, i, kalip["kokler"]):
                continue
            parcalar = liste[i : i + len(kalip["kokler"])]
            for k in parcalar:
                k["kullanildi"] = True
            if kalip["anahtar"] in dolu:
                # Aynı anahtara ikinci değer verilmez. İkinci parça anlaşılmayan sayılır.
                anlasilmayan.append(" ".join(k["metin"] for k in parcalar))
                continue
            dolu.add(kalip["anahtar"])
            parca = {"anahtar": kalip["anahtar"], "deger": kalip["deger"], "etiket": _etiket(kural, kalip["anahtar"], kalip["deger_adi"])}
            bulunan.append((i, kalip["ifade"], parca))
    bulunan.sort(key=lambda b: b[0])

    if kural["ara_var"] and tirnaklar:
        ilk = tirnaklar[0]
        # "Adında "Ali" geçen" kalıbındaki kelimeler ad aramasının parçasıdır. "Geçen ay" değildir.
        for i, k in enumerate(liste):
            sonraki = liste[i + 1]["kucuk"] if i + 1 < len(liste) else ""
            if k["kucuk"] in AD_KELIMELERI and not (k["kucuk"] == "geçen" and sonraki.startswith("ay")):
                k["kullanildi"] = True
        bulunan.append((SON_SIRA, f"adında “{ilk}” geçen", {"anahtar": "ara", "deger": ilk, "etiket": _etiket(kural, "ara", ilk)}))
        anlasilmayan += [f"“{t}”" for t in tirnaklar[1:]]
    else:
        anlasilmayan += [f"“{t}”" for t in tirnaklar]
    anlasilmayan = [*_anlasilmayanlar(liste, kural), *anlasilmayan]

    parcalar = [b[2] for b in bulunan]
    if parcalar:
        aciklama = f"{buyuk_basla(', '.join(b[1] for b in bulunan))} {kural['isim']} gösteriliyor."
    else:
        aciklama = ANLASILMADI
    return {
        "ekran": ekran,
        "arama": {p["anahtar"]: p["deger"] for p in parcalar},
        "parcalar": parcalar,
        "aciklama": aciklama,
        "anlasilmayan": anlasilmayan,
        "uretim": URETIM,
    }


def ornek_cumleler(ekran: str, turler: list, ortaklar: list) -> list:
    """Ekranın örnek cümleleri. Her cümle `cumleyi_coz` ile çözülür."""
    adlar = [t["ad"] for t in turler]
    ilk_tur = kucuk(adlar[0] if adlar else "çözüm ortağı")
    ikinci_tur = kucuk(adlar[1] if len(adlar) > 1 else (adlar[0] if adlar else "çözüm ortağı"))
    if ekran == "yonetim-ortaklar":
        ad = ortaklar[0]["ad"].split()[0] if ortaklar and ortaklar[0]["ad"].split() else None
        return [
            f"{buyuk_basla(ilk_tur)} olan pasif ortaklar",
            f"{buyuk_basla(ikinci_tur)} olan etkin ortaklar",
            *([f'Adında "{ad}" geçen ortaklar'] if ad else []),
            "Etkin olmayan ortaklar",
        ]
    if ekran == "musteriler":
        return ["Aktif müşteriler", "Ayrılan müşteriler", "İade edilen müşteriler"]
    if ekran == "yonetim-odemeler":
        return ["Onay bekleyen ödeme talepleri", "Geçen ay faturası gelmeyen talepler", "Bu ay ödenen talepler"]
    return ["Tamamlanan senaryolar", "Hata veren senaryolar", f"{buyuk_basla(ilk_tur)} türündeki senaryolar"]


# ---------------------------------------------------------------------------
# Uçlar
# ---------------------------------------------------------------------------


def _ekran_sart(b, ekran) -> str:
    """Ekranı denetler. Yönetim ekranlarını yalnız yönetim ekibi kullanır. Müşteriler ekranını ortak da kullanır."""
    if not isinstance(ekran, str) or ekran not in EKRANLAR:
        raise Hata(400, "ekran-gecersiz", EKRAN_HATASI)
    if ekran != "musteriler":
        personel_sart(b)
    return ekran


def cumleyi_cozumle(depo, b, govde=None):
    """`POST /suzgec/cozumle`. Gövde: `{ekran, cumle}`. Cümle en çok 200 harftir."""
    ekran = _ekran_sart(b, govde.get("ekran") if isinstance(govde, dict) else None)
    cumle = govde.get("cumle")
    cumle = cumle.strip() if isinstance(cumle, str) else ""
    if not cumle or len(cumle) > CUMLE_EN_UZUN:
        raise Hata(400, "cumle-gecersiz", CUMLE_HATASI)
    g = Gorunum(depo, b.proje)
    return 200, cumleyi_coz(ekran, cumle, g.turler, g.bu_ay)


def onerileri_getir(depo, b, ekran=None):
    """`GET /suzgec/oneriler`. Ekrana göre yazılabilecek örnek cümleleri döner."""
    ekran = _ekran_sart(b, ekran)
    g = Gorunum(depo, b.proje)
    ortaklar = g.ortak_listesi if ekran == "yonetim-ortaklar" else []
    return 200, {"ekran": ekran, "oneriler": [{"cumle": c} for c in ornek_cumleler(ekran, g.turler, ortaklar)]}
