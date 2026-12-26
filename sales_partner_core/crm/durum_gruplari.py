"""Adayın durum grupları: hangi gruplar var, hangi durum neyi sorar, sıra hangi gruptadır.

Beş grup vardır: arama, e-posta, ilgi, tanışma (Segika'da demo, iStoc'ta kurulum) ve abonelik.
Grupların içeriği `veri/durum_gruplari.json` dosyasındadır. Bu dosyada yalnız saf kurallar vardır, veritabanı yoktur.

Kurallar:
- CRM'in bildiği şey kişiye sorulmaz. E-posta grubunu CRM kendisi değiştirir.
- Eski beş durum (`yeni`, `gorusuluyor`, `uygun`, `kayip`, `donustu`) silinmez. Gruplardan hesaplanır: `genel_durum`.
- Grubu yazılmamış eski kaydın grupları genel durumundan bulunur: `coz`. Böylece eski kayıt kaybolmaz.
- Genel durumu Frappe CRM masasından değişen kayıtta masadaki durum geçerlidir.
- "Aramayın" diyen müşterinin kaydı bu kuralın dışındadır. Durum başka yerden değişse de kayıt kapalı kalır.
"""

import datetime
import json
import os
from functools import cache, lru_cache

DOSYA = os.path.join(os.path.dirname(__file__), "veri", "durum_gruplari.json")
ELLE_SECILENLER = ("arama", "ilgi", "tanisma", "abonelik")
SAKLANANLAR = ("arama", "eposta_durumu", "ilgi", "tanisma", "abonelik", "konu", "neden")
VARSAYILANLAR = {"arama": "aranacak", "eposta_durumu": "gonderilmedi", "ilgi": "anlatilmadi"}
# Grubu yazılmamış eski kaydın grupları. İlgisi bilinmeyen kayda ilgi uydurulmaz.
ESKI_DURUMDAN = {
    "yeni": {"arama": "aranacak", "ilgi": "anlatilmadi"},
    "gorusuluyor": {"arama": "gorusuldu", "ilgi": "anlatilmadi"},
    "uygun": {"arama": "gorusuldu", "ilgi": "ilgileniyor"},
    "kayip": {"arama": "gorusuldu", "ilgi": "istemiyor"},
    "donustu": {"arama": "gorusuldu", "ilgi": "ilgileniyor"},
}
KAPALI = "kapali"
FIRSAT = "firsat"
SECILMEDI = "Seçilmedi"


def ham(satir) -> dict:
    """Aday kaydındaki `sp_` alanları: grup -> kayıtta yazan kod."""
    return {ad: satir.get(f"sp_{ad}") or None for ad in SAKLANANLAR}


def kol(proje: str | None) -> str:
    """Projenin durum listesi. Segika'nın kendi listesi vardır. Öteki projeler iStoc listesini kullanır."""
    return "segika" if proje == "segika" else "istoc"


@cache
def _dosya() -> dict:
    with open(DOSYA, encoding="utf-8") as dosya:
        return json.load(dosya)


@cache
def katalog(kol_: str) -> dict:
    """Bir listenin grupları, konuları ve nedenleri. Projeye göre değişen metinler çözülmüştür."""

    def metin(deger):
        return deger[kol_] if isinstance(deger, dict) else deger

    gruplar = [
        {
            "kod": g["kod"],
            "ad": metin(g["ad"]),
            "soru": metin(g["soru"]),
            "otomatik": g["otomatik"],
            "durumlar": [
                {
                    "kod": x["kod"],
                    "ad": x["ad"],
                    "aciklama": metin(x["aciklama"]),
                    "sorular": [{"alan": alan, "zorunlu": zorunlu} for alan, zorunlu in x.get("sorular", {}).items()],
                    "kapatir": x.get("kapatir", False),
                    "bitirir": x.get("bitirir", False),
                }
                for x in g["durumlar"]
                if kol_ in x.get("projeler", (kol_,))
            ],
        }
        for g in _dosya()["gruplar"]
    ]
    return {"gruplar": gruplar, "konular": _dosya()["konular"][kol_], "nedenler": _dosya()["nedenler"][kol_]}


def grup(proje: str | None, kod) -> dict | None:
    return next((g for g in katalog(kol(proje))["gruplar"] if g["kod"] == kod), None)


def durum(proje: str | None, grup_kodu: str, kod) -> dict | None:
    g = grup(proje, grup_kodu)
    return next((x for x in g["durumlar"] if x["kod"] == kod), None) if g else None


def konu(proje: str | None, kod) -> dict | None:
    return next((k for k in katalog(kol(proje))["konular"] if k["kod"] == kod), None)


def neden(proje: str | None, kod) -> dict | None:
    return next((n for n in katalog(kol(proje))["nedenler"] if n["kod"] == kod), None)


def adlar(proje: str | None, alan: str) -> dict[str, str]:
    """Filtrenin seçenekleri: kod -> ad."""
    k = katalog(kol(proje))
    if alan == "konu":
        liste = k["konular"]
    elif alan == "neden":
        liste = k["nedenler"]
    elif alan == "adim":
        return {
            **{g["kod"]: g["ad"] for g in k["gruplar"] if not g["otomatik"]},
            FIRSAT: "Fırsat",
            KAPALI: "Kapalı",
        }
    else:
        liste = grup(proje, alan)["durumlar"]
    return {x["kod"]: x["ad"] for x in liste}


def kapatan(proje: str | None, g: dict) -> tuple[str, dict] | None:
    """Kaydı kapatan grup ve durum. Kayıt açıksa `None` döner."""
    for grup_kodu in ("arama", "abonelik", "ilgi"):
        x = durum(proje, grup_kodu, g.get(grup_kodu))
        if x and x["kapatir"]:
            return grup_kodu, x
    return None


def genel_durum(proje: str | None, g: dict) -> str:
    """Grupların karşılığı olan eski durum. Raporlar ve Frappe CRM masası bu durumu kullanır."""
    if kapatan(proje, g):
        return "kayip"
    if g.get("abonelik") or g["ilgi"] == "ilgileniyor":
        return "uygun"
    return "gorusuluyor" if g["arama"] == "gorusuldu" or g["ilgi"] != "anlatilmadi" else "yeni"


def coz(proje: str | None, eski_durum: str, ham: dict) -> dict:
    """Kaydın grupları. `ham` kayıtta yazan değerlerdir. Tanınmayan değer yazılmamış sayılır."""
    g = {ad: ham.get(ad) if durum(proje, ad, ham.get(ad)) else None for ad in (*ELLE_SECILENLER, "eposta_durumu")}
    yazili = any(g[ad] for ad in ELLE_SECILENLER)
    g = {
        **{ad: g[ad] or VARSAYILANLAR.get(ad) for ad in g},
        "konu": ham.get("konu") if konu(proje, ham.get("konu")) else None,
        "neden": ham.get("neden") if neden(proje, ham.get("neden")) else None,
    }
    if g["arama"] != "aramayin" and not (
        yazili and (eski_durum == "donustu" or genel_durum(proje, g) == eski_durum)
    ):
        # Grup hiç yazılmamış ya da durum başka yerden değişmiş. O zaman genel durum geçerlidir.
        g.update(ESKI_DURUMDAN[eski_durum], tanisma=None, abonelik=None, neden=None)
    if g["ilgi"] == "ilgileniyor" and not g["tanisma"]:
        g["tanisma"] = "planlanacak"
    return g


def adim(proje: str | None, eski_durum: str, g: dict) -> tuple[str, str, str]:
    """Sıranın hangi grupta olduğu: `(adımın kodu, grubun adı, durumun adı)`."""
    if eski_durum == "donustu" and g["arama"] != "aramayin":
        x = durum(proje, "abonelik", g["abonelik"])
        return ("abonelik", "Abonelik", x["ad"]) if x else (FIRSAT, "Fırsat", "Fırsata dönüştü")
    kapanis = kapatan(proje, g)
    if kapanis:
        return KAPALI, "Kapalı", kapanis[1]["ad"]
    if g["arama"] != "gorusuldu":
        kod = "arama"
    elif g["ilgi"] != "ilgileniyor":
        kod = "ilgi"
    elif not g["abonelik"] and not durum(proje, "tanisma", g["tanisma"])["bitirir"]:
        kod = "tanisma"
    else:
        kod = "abonelik"
    x = durum(proje, kod, g[kod])
    return kod, grup(proje, kod)["ad"], x["ad"] if x else SECILMEDI


def etiket(satir: dict) -> str:
    """Kaydın durumu tek yazıda. Örnek: "Arama: Açmadı". Grup adı olmadan "Planlandı" anlaşılmaz."""
    return satir["durum_adi"] if satir["adim"] == FIRSAT else f"{satir['grup_adi']}: {satir['durum_adi']}"


def huni_adimi(proje: str | None, eski_durum: str, g: dict) -> str:
    """Kaydın hunide ulaştığı son adım."""
    if g["abonelik"] in ("ucretli", "odeme-gecikti"):
        return "ucretli"
    bitis = durum(proje, "tanisma", g["tanisma"])
    if g["abonelik"] or (bitis and bitis["bitirir"]):
        return "tanisma"
    if g["ilgi"] == "ilgileniyor":
        return "ilgileniyor"
    return "gorusuldu" if g["arama"] == "gorusuldu" else "aday"


def randevu_var_mi(g: dict) -> bool:
    """Müşteri demo ya da kurulum günü verdi mi? Yalnız "Planlanacak" yazan kayıtta gün yoktur."""
    return bool(g["abonelik"]) or g["tanisma"] not in (None, "planlanacak")


def degistir(proje: str | None, g: dict, grup_kodu: str, kod: str, konu=None, neden=None, telefon=None) -> dict:
    """Seçilen durumdan sonra kaydın bütün grupları.

    Müşterinin yolu sıralıdır. İleri bir grup seçilince önceki gruplar geçilmiş sayılır.
    Geri dönülünce sonraki gruplar boşalır. Kapalı kayıtta açık bir durum seçilince kayıt yeniden açılır.
    """
    yeni = {**g, "konu": konu or g["konu"], "neden": None, grup_kodu: kod}
    if grup_kodu == "arama" and kod == "numara-yanlis" and telefon:
        # Yeni numara geldi. Kayıt arama listesine döner.
        yeni["arama"] = "aranacak"
    if grup_kodu != "arama":
        yeni["arama"] = "gorusuldu"
    if grup_kodu in ("tanisma", "abonelik"):
        yeni["ilgi"] = "ilgileniyor"
    if grup_kodu == "ilgi" and kod != "ilgileniyor":
        yeni.update(tanisma=None, abonelik=None)
    if grup_kodu == "tanisma" and not durum(proje, "tanisma", kod)["bitirir"]:
        yeni["abonelik"] = None
    if durum(proje, grup_kodu, kod)["kapatir"]:
        return {**yeni, "neden": neden}
    if grup_kodu == "arama":
        # Kaydı kapatan eski ilgi ve abonelik durumu kalkar. Açık olanlar yerinde durur.
        for ad, ilk in (("ilgi", "anlatilmadi"), ("abonelik", None)):
            if yeni[ad] and durum(proje, ad, yeni[ad])["kapatir"]:
                yeni[ad] = ilk
    elif grup_kodu in ("ilgi", "tanisma") and yeni["abonelik"] and durum(proje, "abonelik", yeni["abonelik"])["kapatir"]:
        yeni["abonelik"] = None
    if yeni["ilgi"] == "ilgileniyor" and not yeni["tanisma"]:
        yeni["tanisma"] = "planlanacak"
    return yeni


def sonraki_is_gunu(tarih: str) -> str:
    """Verilen günden sonraki ilk iş günü. Cumartesi ve pazar atlanır."""
    gun = datetime.date.fromisoformat(tarih) + datetime.timedelta(days=1)
    while gun.weekday() >= 5:
        gun += datetime.timedelta(days=1)
    return gun.isoformat()


def ilk_is_gunu(tarih: str) -> str:
    """Verilen gün iş günüyse aynı gün, değilse sonraki ilk iş günü."""
    return tarih if datetime.date.fromisoformat(tarih).weekday() < 5 else sonraki_is_gunu(tarih)


def satir(proje: str | None, eski_durum: str, ham: dict) -> dict:
    """Sözleşmedeki `CrmAdayDurumGruplari`."""
    return dict(_satir(proje, eski_durum, tuple(ham.items())))


@lru_cache(maxsize=2048)
def _satir(proje: str | None, eski_durum: str, ham: tuple) -> dict:
    """Aynı durumun hesabı bir kez yapılır. On binlerce adayın listesi bu yüzden beklemez."""
    g = coz(proje, eski_durum, dict(ham))
    kod, grup_adi, ad = adim(proje, eski_durum, g)
    return {**g, "adim": kod, "grup_adi": grup_adi, "durum_adi": ad}
