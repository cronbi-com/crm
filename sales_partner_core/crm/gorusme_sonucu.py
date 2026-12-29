"""Görüşmenin sonucu, notu ve sonraki takip günü: `POST /crm/adaylar/<kod>/gorusme-sonucu`.

Temsilci telefonu kapatınca tek alanı doldurur. Kalan işi CRM yapar:
- Seçilen durumu yazar. Kurallar `aday_durumu.py` dosyasındadır.
- Takip gününe görev açar. Önceki durumun açtığı takip görevini kapatır.
- Geçmişe tek olay yazar. Olay durumu, takip gününü ve notu birlikte taşır.

Yalnız not gelirse not `FCRM Note` kaydına yazılır. O zaman geçmişe ayrıca olay yazılmaz.
"""

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.bicim import gun_metni
from sales_partner_core.crm import aday_durumu, durum_gruplari, kayitlar, randevu
from sales_partner_core.crm.denetim import denetim_yaz
from sales_partner_core.crm.depo import Depo
from sales_partner_core.crm.sabitler import GORUSME_TURLERI, NOT_EN_UZUN
from sales_partner_core.crm.yetki import yazma_izni

TAKIP_BASLIGI = "Müşteriyi yeniden arayın."


def _oku(b: Baglam, govde: dict, bugun: str) -> dict:
    """Gelen bilgiyi okur ve denetler. Hata varsa henüz hiçbir şey yazılmamıştır."""
    alanlar = {ad: govde.get(ad) for ad in ("not", "takip_tarihi", "gorusme_turu", "tamamlanan_gorev")}
    if not all(deger is None or isinstance(deger, str) for deger in alanlar.values()):
        raise aday_durumu.alan_hatasi("Bilgileri metin olarak gönderin.")
    bilgi = {ad: (deger or "").strip() or None for ad, deger in alanlar.items()}
    if not govde.get("durum") and not any(bilgi[ad] for ad in ("not", "takip_tarihi", "gorusme_turu")):
        raise aday_durumu.alan_hatasi("Görüşmenin sonucunu seçin ya da not yazın.")
    if bilgi["not"] and len(bilgi["not"]) > NOT_EN_UZUN:
        raise ApiHatasi(400, "not-uzun", f"Not en çok {NOT_EN_UZUN} karakter olabilir.")
    if bilgi["gorusme_turu"] and bilgi["gorusme_turu"] not in GORUSME_TURLERI:
        raise aday_durumu.alan_hatasi("Görüşme türünü listeden seçin.")
    gunu = bilgi["takip_tarihi"]
    if gunu:
        if not aday_durumu.gun_gecerli_mi(gunu):
            raise aday_durumu.alan_hatasi("Gün takvimde yok. Günü düzeltin.")
        if gunu < bugun:
            raise aday_durumu.alan_hatasi("Takip günü bugünden önce olamaz.")
        durum = durum_gruplari.durum(b.proje, govde.get("grup"), govde.get("durum")) if govde.get("durum") else None
        if durum and any(s["alan"] == "tarih" for s in durum["sorular"]):
            raise aday_durumu.alan_hatasi("Bu durum günü kendi sorar. Takip gününü boş bırakın.")
        if durum and durum["kapatir"]:
            raise aday_durumu.alan_hatasi("Bu durum kaydı kapatır. Takip gününü boş bırakın.")
    return bilgi


def kaydet(b: Baglam, kod: str, govde) -> dict:
    """Yanıt adayın güncel ayrıntısıdır. Saatli randevuda önce sorumlunun takvimine bakılır."""
    return randevu.randevuyu_koru(b, kod, govde, lambda: _kaydet(b, kod, kayitlar.nesne(govde)))


def _kaydet(b: Baglam, kod: str, govde: dict) -> dict:
    yazma_izni(b, "kayit")
    d = Depo(b)
    a = kayitlar.bul_ya_da_404(d, "aday", kod)
    bilgi = _oku(b, govde, d.bugun)
    # Silme de önce adayı, sonra görevlerini kilitler. Silinen adaya görüşme yazılmaz.
    kayitlar.ust_kaydi_kilitle("CRM Lead", a["_ad"])
    if bilgi["tamamlanan_gorev"]:
        _gorevi_tamamla(b, d, kod, bilgi["tamamlanan_gorev"])
    if govde.get("durum"):
        return aday_durumu.durum_yaz(b, kod, govde, ek_bilgi=bilgi)
    if bilgi["takip_tarihi"]:
        if a["durum"] in ("kayip", "donustu") or a["arama"] == "aramayin":
            raise ApiHatasi(409, "aday-kapali", "Kapanan adaya takip günü yazılmaz. Önce adayın durumunu değiştirin.")
        aday_durumu.eski_gorevleri_kapat(d, a, kapandi=False, grup="arama")
        # Hiç aranmamış müşteri "yeniden" aranmaz.
        baslik = aday_durumu.ILK_ARAMA_BASLIGI if a["arama"] == "aranacak" else TAKIP_BASLIGI
        aday_durumu._gorev_ac(a, baslik, bilgi["takip_tarihi"], grup="arama")
    if bilgi["not"] and not bilgi["takip_tarihi"] and not bilgi["gorusme_turu"]:
        kayitlar.not_ekle(b, {"kayit_turu": "aday", "kayit_kodu": kod, "metin": bilgi["not"]})
    else:
        olay = {"tur": bilgi["gorusme_turu"] or "not", "ozet": takip_cumlesi(bilgi), "not_metni": bilgi["not"]}
        kayitlar.hareket_yaz(d, "aday", a, olay)
        denetim_yaz(b, "kayit-degisikligi", f"“{a['ad']}” adlı adaya görüşme sonucu yazdı.", a)
    d = Depo(b)
    return kayitlar.aday_ayrintisi(d, kayitlar.bul_ya_da_404(d, "aday", kod))


def takip_cumlesi(bilgi: dict) -> str | None:
    return f"Sonraki takip günü {gun_metni(bilgi['takip_tarihi'])}." if bilgi["takip_tarihi"] else None


def _gorevi_tamamla(b: Baglam, d: Depo, kod: str, gorev_kodu: str) -> None:
    g = next((x for x in d.gorevler if (x["kod"], x["kayit_turu"], x["kayit_kodu"]) == (gorev_kodu, "aday", kod)), None)
    if not g:
        raise kayitlar.kayit_yok()
    if g["durum"] != "tamamlandi":
        surum = str(frappe.db.get_value("CRM Task", g["_ad"], "modified"))
        kayitlar.gorev_guncelle(b, gorev_kodu, {"durum": "tamamlandi", "surum": surum})
