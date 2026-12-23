"""İş çizelgesi: bir haftanın görevleri, destek talepleri, kurum işleri ya da kişi görüşmeleri.

Kural ön yüzün örnek API'sindeki kuraldır. Kaynak: `crmIsCizelgesi.ts`.
Bütün yerleşimi sunucu hesaplar: hangi satır hangi günde ne gösterir.
Ön yüz yalnız çizer. Hücrenin metni ve satırın cümlesi de buradan gelir.
Yetki kuralı CRM'in diğer uçlarıyla aynıdır: ortak yalnız kendi kayıtlarını görür.
"""

from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.bicim import gun_metni
from sales_partner_core.crm.depo import Depo, tr_anahtar
from sales_partner_core.crm.gorunum import gun_ekle, hafta_baslangici, liste_gecersiz
from sales_partner_core.crm.kayitlar import acik_mi, gorev_sirasi

LISTELER = ("gorev", "talep", "kurum", "kisi")
# Görüşme sayılan hareket türleri. Not, durum değişikliği ve kayıt açma görüşme değildir.
GORUSME_TURLERI = ("arama", "eposta", "toplanti", "ziyaret")
BOS_CUMLE = {
    "gorev": "Bu hafta günü gelen açık görev yok.",
    "talep": "Bu hafta süresi işleyen açık talep yok.",
    "kurum": "Bu hafta kurumlarla iş yok.",
    "kisi": "Bu hafta kişilerle görüşme yapılmadı.",
}
DOLU_CUMLE = {
    "gorev": "Bu hafta {adet} açık görevin günü var.",
    "talep": "Bu hafta {adet} açık talebin süresi işliyor.",
    "kurum": "Bu hafta {adet} kurumla iş var.",
    "kisi": "Bu hafta {adet} kişiyle görüşme yapıldı.",
}


def bos(tarih: str) -> dict:
    return {"tarih": tarih, "isaret": "bos", "metin": ""}


def gorev_satirlari(d: Depo, gunler: list[str]) -> list[dict]:
    """Görevler: her açık görev kendi gününde tek işaret taşır."""
    secilen = [g for g in d.gorevler if g["durum"] == "acik" and g["bitis_tarihi"] in gunler]
    satirlar = []
    for g in sorted(secilen, key=gorev_sirasi):
        kayit = d.bul(g["kayit_turu"], g["kayit_kodu"])
        satirlar.append(
            {
                "anahtar": g["kod"],
                "ad": g["baslik"],
                "kayit_turu": g["kayit_turu"],
                "kayit_kodu": g["kayit_kodu"],
                "cumle": f"Görevin günü {gun_metni(g['bitis_tarihi'])}. Kayıt: {kayit['ad'] if kayit else ''}.",
                "hucreler": [
                    {"tarih": tarih, "isaret": "gun", "metin": "Günü"} if tarih == g["bitis_tarihi"] else bos(tarih)
                    for tarih in gunler
                ],
            }
        )
    return satirlar


def _talep_hucresi(tarih: str, acilis: str, son_gun: str) -> dict:
    if tarih < acilis or tarih > son_gun:
        return bos(tarih)
    if acilis == son_gun:
        return {"tarih": tarih, "isaret": "gun", "metin": "Açıldı, son gün"}
    if tarih == acilis:
        return {"tarih": tarih, "isaret": "baslangic", "metin": "Açıldı"}
    if tarih == son_gun:
        return {"tarih": tarih, "isaret": "bitis", "metin": "Son gün"}
    return {"tarih": tarih, "isaret": "sure", "metin": "Sürüyor"}


def talep_satirlari(d: Depo, gunler: list[str]) -> list[dict]:
    """Destek talepleri: açılış gününden çözüm süresinin son gününe kadar süre çizilir.

    Çözülen ve kapanan talep çizelgede yoktur. Süre kuralı olmayan talep de yoktur.
    """
    from sales_partner_core.crm import destek

    if not destek.kurulu():
        return []
    satirlar = []
    for t in destek.talep_deposu(d).satirlar:
        if not t["acik"] or not t["_bitis"]:
            continue
        acilis, son_gun = t["_acilis"].date().isoformat(), t["_bitis"].date().isoformat()
        if son_gun < gunler[0] or acilis > gunler[-1]:
            continue
        satirlar.append(
            (
                son_gun,
                {
                    "anahtar": t["kod"],
                    "ad": t["konu"],
                    "kayit_turu": "talep",
                    "kayit_kodu": t["kod"],
                    "cumle": f"Talep {gun_metni(acilis)} günü açıldı. Çözüm için son gün {gun_metni(son_gun)}.",
                    "hucreler": [_talep_hucresi(tarih, acilis, son_gun) for tarih in gunler],
                },
            )
        )
    return [satir for _, satir in sorted(satirlar, key=lambda s: (s[0], s[1]["anahtar"]))]


def kurum_satirlari(d: Depo, gunler: list[str]) -> list[dict]:
    """Kurumlar: her gün kurumun kaç işi olduğunu gösterir.

    Kurumun işi; kendi görevleri, kişilerinin ve fırsatlarının görevleri ve açık fırsatlarının
    beklenen kapanış günleridir.
    """
    sayilar: dict[str, dict[str, int]] = {}

    def say(kurum_kodu: str | None, tarih: str | None) -> None:
        if kurum_kodu and tarih in gunler:
            gun_sayilari = sayilar.setdefault(kurum_kodu, {})
            gun_sayilari[tarih] = gun_sayilari.get(tarih, 0) + 1

    for g in d.gorevler:
        if g["durum"] != "acik":
            continue
        kayit = d.bul(g["kayit_turu"], g["kayit_kodu"])
        if g["kayit_turu"] == "kurum":
            say(g["kayit_kodu"], g["bitis_tarihi"])
        elif g["kayit_turu"] in ("kisi", "firsat") and kayit:
            say(kayit["kurum_kodu"], g["bitis_tarihi"])
    for f in d.firsatlar:
        if acik_mi(d, f) and f["beklenen_kapanis"]:
            say(f["kurum_kodu"], f["beklenen_kapanis"])
    satirlar = []
    for k in sorted((k for k in d.kurumlar if k["kod"] in sayilar), key=lambda k: tr_anahtar(k["ad"])):
        gun_sayilari = sayilar[k["kod"]]
        satirlar.append(
            {
                "anahtar": k["kod"],
                "ad": k["ad"],
                "kayit_turu": "kurum",
                "kayit_kodu": k["kod"],
                "cumle": f"Bu hafta bu kurumla {sum(gun_sayilari.values())} iş var.",
                "hucreler": [
                    {"tarih": tarih, "isaret": "is", "metin": f"{gun_sayilari[tarih]} iş"} if tarih in gun_sayilari else bos(tarih)
                    for tarih in gunler
                ],
            }
        )
    return satirlar


def kisi_satirlari(d: Depo, gunler: list[str]) -> list[dict]:
    """Kişiler: her gün kişiyle kaç görüşme yapıldığını gösterir.

    Kişinin kendi kaydına ve görüşülen kişi olduğu görünen fırsatlara yazılan görüşmeler sayılır.
    Bağlı posta kutusundan düşen e-posta hareketi de `eposta` türündedir ve sayılır.
    """
    firsat_kisisi = {f["kod"]: f["kisi_kodu"] for f in d.firsatlar}
    sayilar: dict[str, dict[str, int]] = {}
    for h in d.hareketler:
        if h["tur"] not in GORUSME_TURLERI or h["tarih"] not in gunler:
            continue
        kisi_kodu = None
        if h["kayit_turu"] == "kisi":
            kisi_kodu = h["kayit_kodu"]
        elif h["kayit_turu"] == "firsat":
            kisi_kodu = firsat_kisisi.get(h["kayit_kodu"])
        if not kisi_kodu:
            continue
        gun_sayilari = sayilar.setdefault(kisi_kodu, {})
        gun_sayilari[h["tarih"]] = gun_sayilari.get(h["tarih"], 0) + 1
    satirlar = []
    for k in sorted((k for k in d.kisiler if k["kod"] in sayilar), key=lambda k: (tr_anahtar(k["ad"]), k["kod"])):
        gun_sayilari = sayilar[k["kod"]]
        satirlar.append(
            {
                "anahtar": k["kod"],
                "ad": k["ad"],
                "kayit_turu": "kisi",
                "kayit_kodu": k["kod"],
                "cumle": f"Bu hafta bu kişiyle {sum(gun_sayilari.values())} görüşme yapıldı.",
                "hucreler": [
                    {"tarih": tarih, "isaret": "gorusme", "metin": f"{gun_sayilari[tarih]} görüşme"}
                    if tarih in gun_sayilari
                    else bos(tarih)
                    for tarih in gunler
                ],
            }
        )
    return satirlar


def is_cizelgesi(b: Baglam, liste: str | None, hafta: str | None) -> dict:
    """`GET /crm/is-cizelgesi`. Hafta verilmezse bu hafta döner."""
    if liste not in LISTELER:
        raise liste_gecersiz()
    d = Depo(b)
    baslangic = hafta_baslangici(d, hafta)
    gunler = [gun_ekle(baslangic, sira) for sira in range(7)]
    kurucular = {"gorev": gorev_satirlari, "talep": talep_satirlari, "kurum": kurum_satirlari, "kisi": kisi_satirlari}
    satirlar = kurucular[liste](d, gunler)
    return {
        "liste": liste,
        "hafta_baslangici": baslangic,
        "onceki_hafta": gun_ekle(baslangic, -7),
        "sonraki_hafta": gun_ekle(baslangic, 7),
        "gunler": [{"tarih": tarih, "hafta_gunu": sira + 1, "bugun": tarih == d.bugun} for sira, tarih in enumerate(gunler)],
        "satirlar": satirlar,
        "cumle": BOS_CUMLE[liste] if not satirlar else DOLU_CUMLE[liste].format(adet=len(satirlar)),
    }
