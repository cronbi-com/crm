"""Görevi değiştiren isteğin kuralları: durum, gün, ad ve hatırlatma.

`PATCH /crm/gorevler/{kod}` beş istekten birini alır:
- `durum`: görev biter ya da yeniden açılır.
- `grup`: pano kartı bir sütuna bırakılmıştır. Sütun görevin gününü ya da durumunu değiştirir.
- `ertele`: görev yarına ya da haftaya alınır. Günü backend hesaplar.
- `bitis_tarihi`: görevin yalnız günü değişir. Toplu işlem bunu kullanır.
- `alanlar`: görev formundaki bilgiler değişir.

Pano, erteleme düğmesi ve form aynı gün kuralını kullanır. Görevin saati gün değişince korunur.
Müşteriyle verilen randevunun günü buradan değişmez. O gün müşteriyle kararlaştırılmıştır, aday sayfasından değişir.
"""

import datetime
from dataclasses import dataclass

import frappe

from sales_partner_core.baglam import ApiHatasi
from sales_partner_core.bicim import gun_metni
from sales_partner_core.crm.denetim_degerleri import fark, form_farklari
from sales_partner_core.crm.depo import Depo
from sales_partner_core.crm.erpnext_randevu import randevu_mu
from sales_partner_core.crm.sema import form_semasi

ERTELEMELER = {"yarin": 1, "haftaya": 7}
DURUM_ADLARI = {"acik": "Açık", "tamamlandi": "Tamamlandı"}
GOREV_GRUPLARI = ("gecikti", "bugun", "sonra", "tamamlandi")
ISTEK_ALANLARI = ("durum", "grup", "ertele", "bitis_tarihi", "alanlar")
KAPALI_ADAY_DURUMLARI = ("donustu", "kayip")


@dataclass
class Degisim:
    """Görevde olması istenen değerler. `None` olan değer değişmez."""

    durum: str
    gun: str | None = None
    baslik: str | None = None
    hatirlatma: bool | None = None


def gun_ekle(gun: str, adet: int) -> str:
    return (datetime.date.fromisoformat(gun) + datetime.timedelta(days=adet)).isoformat()


def _gorev_tamamlandi() -> ApiHatasi:
    return ApiHatasi(409, "gorev-tamamlandi", "Bu görev tamamlandı. Önce görevi yeniden açın.")


def _grup_istegi(d: Depo, g: dict, grup, simdiki_grup: str) -> Degisim:
    """Pano kartının bırakıldığı sütunun istediği değişiklik."""
    if not isinstance(grup, str) or grup not in GOREV_GRUPLARI:
        raise ApiHatasi(400, "grup-gecersiz", "Sütun gecikti, bugun, sonra ya da tamamlandi olmalı.")
    if grup == "tamamlandi":
        return Degisim("tamamlandi")
    kapali = g["durum"] == "tamamlandi"
    if grup == "bugun":
        return Degisim("acik", gun=d.bugun)
    if grup == "sonra":
        # Günü zaten ileride olan görevin günü değişmez.
        return Degisim("acik", gun=None if g["bitis_tarihi"] > d.bugun else gun_ekle(d.bugun, 1))
    if kapali or simdiki_grup == "gecikti":
        # Geciken görev yanlışlıkla tamamlandıysa eski gününe döner.
        return Degisim("acik")
    raise ApiHatasi(409, "gun-gecmis", "Görev geçmiş bir güne taşınamaz. Kartı “Bugün” ya da “Sonra” sütununa bırakın.")


def gun_oku(d: Depo, gun) -> str:
    """Görevin yeni günü. Bugün ya da ileri bir gün olmalıdır."""
    try:
        okunan = datetime.date.fromisoformat(gun).isoformat() if isinstance(gun, str) else ""
    except ValueError:
        okunan = ""
    if not okunan:
        raise ApiHatasi(400, "gun-gecersiz", "Görevin gününü seçin.")
    if okunan < d.bugun:
        raise ApiHatasi(400, "gun-gecmis", "Bugünü ya da ileri bir günü seçin.")
    return okunan


def istegi_oku(d: Depo, g: dict, govde: dict, simdiki_grup: str) -> Degisim:
    """İstekteki değişikliği okur ve denetler. Bir istekte tek tür değişiklik olur."""
    from sales_partner_core.crm.kayitlar import GOREV_DURUMLARI, formu_dogrula

    gelen = [alan for alan in ISTEK_ALANLARI if govde.get(alan) is not None]
    if len(gelen) > 1:
        raise ApiHatasi(400, "istek-gecersiz", "Bir istekte tek değişiklik gönderin.")
    if gelen == ["grup"]:
        return _grup_istegi(d, g, govde["grup"], simdiki_grup)
    if gelen == ["ertele"]:
        ertele = govde["ertele"]
        if not isinstance(ertele, str) or ertele not in ERTELEMELER:
            raise ApiHatasi(400, "erteleme-gecersiz", "Erteleme yarin ya da haftaya olmalı.")
        return Degisim(g["durum"], gun=gun_ekle(d.bugun, ERTELEMELER[ertele]))
    if gelen == ["bitis_tarihi"]:
        return Degisim(g["durum"], gun=gun_oku(d, govde["bitis_tarihi"]))
    if gelen == ["alanlar"]:
        alanlar = formu_dogrula(d, "gorev", govde["alanlar"])
        return Degisim(
            g["durum"], gun=alanlar["bitis_tarihi"], baslik=alanlar["baslik"], hatirlatma=alanlar.get("hatirlatma") is not False
        )
    durum = govde.get("durum")
    if not isinstance(durum, str) or durum not in GOREV_DURUMLARI:
        raise ApiHatasi(400, "durum-gecersiz", "Durum acik ya da tamamlandi olmalı.")
    return Degisim(durum)


def uygula(d: Depo, g: dict, belge, istek: Degisim) -> list[tuple[str, list[dict]]]:
    """Kilitli göreve değişikliği yazar. Değişen yoksa liste boştur.

    Denetim kaydının satırlarını döner: cümle parçası ve değişen alanların eski ve yeni değeri.
    """
    from sales_partner_core.crm import bildirim

    yapilan: list[tuple[str, list[dict]]] = []
    form = form_semasi("gorev", {})["properties"]
    gun_degisti = istek.gun is not None and istek.gun != g["bitis_tarihi"]
    bilgi_degisti = (istek.baslik is not None and istek.baslik != g["baslik"]) or (
        istek.hatirlatma is not None and istek.hatirlatma != g["hatirlatma"]
    )
    if (gun_degisti or bilgi_degisti) and istek.durum == "tamamlandi":
        raise _gorev_tamamlandi()
    if gun_degisti and randevu_mu(belge):
        raise ApiHatasi(
            409, "randevu-gunu", "Bu görev müşteriyle verilen randevudur. Randevunun gününü aday sayfasından değiştirin."
        )
    if istek.durum != g["durum"]:
        belge.status = "Done" if istek.durum == "tamamlandi" else "Todo"
        # Sunucu tamamlanma gününü saklar. Yeniden açılan görevde gün silinir.
        belge.sp_tamamlanma = d.bugun if istek.durum == "tamamlandi" else None
        ne = "görevini tamamladı." if istek.durum == "tamamlandi" else "görevini yeniden açtı."
        yapilan.append((ne, fark("Görevin durumu", DURUM_ADLARI[g["durum"]], DURUM_ADLARI[istek.durum])))
    if gun_degisti:
        an = frappe.utils.get_datetime(belge.due_date) if belge.due_date else None
        belge.due_date = f"{istek.gun} {an:%H:%M:%S}" if an else f"{istek.gun} 00:00:00"
        gunu = {"bitis_tarihi": form["bitis_tarihi"]}
        yapilan.append((f"görevinin gününü {gun_metni(istek.gun)} yaptı.", form_farklari(gunu, g, {"bitis_tarihi": istek.gun})))
    if bilgi_degisti:
        belge.title = istek.baslik
        belge.sp_hatirlatma = 1 if istek.hatirlatma else 0
        bilgiler = {ad: form[ad] for ad in ("baslik", "hatirlatma")}
        yeni = {"baslik": istek.baslik, "hatirlatma": istek.hatirlatma}
        yapilan.append(("görevinin bilgilerini değiştirdi.", form_farklari(bilgiler, g, yeni)))
    if yapilan:
        belge.save()
    if istek.durum == "tamamlandi" and g["durum"] != "tamamlandi":
        # Tamamlanan görevin hatırlatması okundu olur.
        bildirim.gorev_hatirlatmasini_kapat(g["kod"])
    if gun_degisti:
        bildirim.gorev_hatirlatmasini_yenile(g["kod"])
    return yapilan


def siradaki_onerilir(d: Depo, tur: str, kod: str) -> bool:
    """Görev bitti. Kayıtta başka açık görev kalmadıysa ve kayıt açıksa yeni takip görevi önerilir."""
    if any(g["durum"] == "acik" and g["kayit_turu"] == tur and g["kayit_kodu"] == kod for g in d.gorevler):
        return False
    kayit = d.bul(tur, kod)
    if not kayit:
        return False
    if tur == "aday":
        return kayit["durum"] not in KAPALI_ADAY_DURUMLARI
    if tur == "firsat":
        return bool(d.asama_haritasi[kayit["asama"]]["acik"])
    return True
