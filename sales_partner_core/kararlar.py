"""Yönetim kararları.

Örnek veri yüklüyken kararların ilk hâli örnek veri dosyasındadır. Örnek veri yüklü değilse dosya okunmaz:
gerçek sitede kullanıcı uydurma karar ve tutar görmez. Verilen her cevap `SP Karar` tablosuna
eklenir. Kararın şimdiki durumu bu tablodaki son cevaptan okunur. Tablo yalnız eklenir.

Ay kapanışı hakediş modülünden okunur: `hakedis.kapanis.kapanis_bul`. Önceki ayın kapanışı
"ödeme talebi açıldı" durumuna gelene kadar o ayın ödeme kararı listede görünmez.
Listeye o ayın kapanış kararı girer. Kapanış bitince kapanış kararı listeden çıkar.
"""

import re

import frappe
from frappe.utils import now_datetime

from sales_partner_core import ornek_veri as v
from sales_partner_core.baglam import ApiHatasi, Baglam, denetim_yaz, kayit_yok, personel_baglami
from sales_partner_core.bicim import ay_ekle, ay_metni, gun_metni


def _hakedis_gorunumu(proje: str):
    """Projenin hakediş görünümü. Ay kapanışı hakediş modülünün tablolarından okunur."""
    from sales_partner_core.hakedis.frappe_depo import FrappeDepo
    from sales_partner_core.hakedis.gorunum import Gorunum

    return Gorunum(FrappeDepo(), proje)


def ornek_veri_mi() -> bool:
    """Örnek hakediş verisi yüklü mü?"""
    from sales_partner_core.hakedis.yollar import ORNEK_VERI_AYARI

    return bool(frappe.db.get_default(ORNEK_VERI_AYARI))


def bugun() -> str:
    """Hakediş modülünün saydığı gün. Örnek veri yüklüyken örnek verinin günüdür."""
    from sales_partner_core.hakedis.frappe_depo import FrappeDepo

    return str(FrappeDepo().bugun())


def bu_ay() -> str:
    """Hakediş modülünün "bu ay" saydığı ay. Örnek veri yüklüyken örnek verinin ayıdır."""
    return bugun()[:7]


def gosterim_ayi() -> str:
    return ay_ekle(bu_ay(), -1)


def ay_kapanisi_bul(proje: str, ay: str) -> dict | None:
    """Ayın kapanışı. Kayıt hakediş modülünden okunur. Böylece karar listesi ve kapanış ekranı aynı durumu görür."""
    from sales_partner_core.hakedis import kapanis

    return kapanis.kapanis_bul(_hakedis_gorunumu(proje), ay)


def _karar_ayi(adres: str) -> str | None:
    m = re.search(r"[?&]ay=(\d{4}-\d{2})", adres)
    return m.group(1) if m else None


def _verilen_cevaplar(proje: str) -> dict:
    """Karar numarasından son cevaba. Cevaplar `SP Karar` tablosundadır."""
    satirlar = frappe.get_all(
        "SP Karar",
        filters={"proje": proje},
        fields=["karar_no", "secim"],
        order_by="creation asc",
    )
    return {s.karar_no: s.secim for s in satirlar}


def _kapanis_karari(proje: str) -> dict | None:
    ay = gosterim_ayi()
    kapanis = ay_kapanisi_bul(proje, ay)
    if not kapanis or kapanis["durum"] == "odeme_talebi_acildi":
        return None
    ad = ay_metni(ay)
    return {
        "proje": proje,
        "no": f"K-AK-{ay}",
        "tur": "ay_kapanisi",
        "baslik": f"{ad} ayını kapatın",
        "aciklama": f"{ad} ayı bitti. Bu ayın hakedişleri kapanış bekliyor.",
        "durum": "bekliyor",
        "olusturma_tarihi": f"{bu_ay()}-01",
        "son_tarih": f"{ay_ekle(ay, 1)}-05",
        "etki_tutari": kapanis["toplam_hakedis"],
        "adres": f"/yonetim/ay-kapanisi/{ay}",
    }


def dosya_kararlari(proje: str) -> list[dict]:
    """Projenin dosyadaki kararları, verilen cevaplarla güncel durumda. Örnek veri yüklü değilse liste boştur."""
    if not ornek_veri_mi():
        return []
    cevaplar = _verilen_cevaplar(proje)
    liste = []
    for k in v.kararlar():
        if k["proje"] != proje:
            continue
        k = dict(k)
        secim = cevaplar.get(k["no"])
        if secim:
            k["durum"] = "onaylandi" if secim == "onayla" else "reddedildi"
        liste.append(k)
    return liste


def proje_kararlari(proje: str) -> list[dict]:
    """Kuyruktaki kararlar. Ödeme kararı, o ayın talepleri açılınca görünür."""
    liste = []
    for k in dosya_kararlari(proje):
        if k["tur"] == "odeme_talebi":
            ay = _karar_ayi(k["adres"])
            if ay is not None:
                kapanis = ay_kapanisi_bul(proje, ay)
                if not kapanis or kapanis["durum"] != "odeme_talebi_acildi":
                    continue
        liste.append(k)
    kapanis = _kapanis_karari(proje)
    if kapanis:
        liste.append(kapanis)

    def anahtar(k):
        return (
            0 if k["durum"] == "bekliyor" else 1,
            0 if k["tur"] == "ay_kapanisi" else 1,
            k["no"],
        )

    return sorted(liste, key=anahtar)


def bekleyen_karar_sayisi(proje: str) -> int:
    return sum(1 for k in proje_kararlari(proje) if k["durum"] == "bekliyor")


def _neden(k: dict) -> str:
    tur = k["tur"]
    if tur == "odeme_talebi":
        if k["son_tarih"]:
            return (
                f"Ödemeler {gun_metni(k['son_tarih'])} günü yapılır. "
                "Onayınız olmadan ödeme başlamaz."
            )
        return "Onayınız olmadan ödeme başlamaz."
    if tur == "kural_seti":
        return "Taslak kural onayınız olmadan yürürlüğe girmez."
    if tur == "politika":
        return "İki belge farklı şey söylüyor. Hangisinin geçerli olduğuna siz karar verin."
    return "Ay kapanmadan ödeme talepleri açılmaz. Kapanışı ay kapanışı ekranında yapın."


def _etki(k: dict) -> dict | None:
    if k["etki_tutari"] is None:
        return None
    if k["tur"] == "odeme_talebi":
        ay = _karar_ayi(k["adres"])
        kapanis = ay_kapanisi_bul(k["proje"], ay) if ay else None
        tutar = kapanis["toplam_hakedis"] if kapanis else k["etki_tutari"]
        return {"tutar": tutar, "cumle": "Ortaklara KDV hariç toplam {{tutar}} ödenecek."}
    if k["tur"] == "ay_kapanisi":
        return {"tutar": k["etki_tutari"], "cumle": "Bu ay ortaklara {{tutar}} hakediş yazıldı."}
    if k["etki_tutari"] < 0:
        return {
            "tutar": abs(k["etki_tutari"]),
            "cumle": "Bu taslakla şirket {{tutar}} daha az ödeme yapardı.",
        }
    return {
        "tutar": k["etki_tutari"],
        "cumle": "Bu taslakla şirket {{tutar}} daha fazla ödeme yapardı.",
    }


def karar_yaniti(k: dict, rol: str) -> dict:
    secebilir = rol == "sahip" and k["durum"] == "bekliyor" and k["tur"] != "ay_kapanisi"
    gecikti = k["durum"] == "bekliyor" and k["son_tarih"] is not None and k["son_tarih"] < bugun()
    return {
        "no": k["no"],
        "tur": k["tur"],
        "baslik": k["baslik"],
        "aciklama": k["aciklama"],
        "durum": k["durum"],
        "olusturma_tarihi": k["olusturma_tarihi"],
        "son_tarih": k["son_tarih"],
        "etki_tutari": k["etki_tutari"],
        "adres": k["adres"],
        "gecikti": gecikti,
        "neden": _neden(k),
        "etki": _etki(k),
        "secenekler": ["onayla", "reddet"] if secebilir else [],
    }


def karar_bul(proje: str, no: str, rol: str) -> dict | None:
    for k in proje_kararlari(proje):
        if k["no"] == no:
            return karar_yaniti(k, rol)
    return None


def karar_izi(k: dict) -> str:
    """Kararın izi. Durum değişirse taslak eskir."""
    return f"{k['no']}|{k['durum']}"


# ---------------------------------------------------------------------------
# Uçlar
# ---------------------------------------------------------------------------


def kararlari_getir() -> dict:
    b = personel_baglami()
    liste = [karar_yaniti(k, b.rol) for k in proje_kararlari(b.proje)]
    return {
        "kararlar": liste,
        "bekleyen_sayisi": sum(1 for k in liste if k["durum"] == "bekliyor"),
    }


def karar_ver(govde) -> dict:
    """Karara cevap verir. Taslaktan gelen onayda taslağın sürümü denetlenir."""
    from sales_partner_core import taslaklar

    b = personel_baglami()
    if b.rol != "sahip":
        raise ApiHatasi(403, "yalniz-sahip", "Bu işi yalnız Sahip rolü yapar.")
    if not isinstance(govde, dict):
        raise ApiHatasi(400, "gecersiz-govde", "İstek eksik ya da yanlış.")
    secim = govde.get("secim")
    no = govde.get("no")
    if not isinstance(no, str) or secim not in ("onayla", "reddet"):
        raise ApiHatasi(400, "gecersiz-govde", "İstek eksik ya da yanlış.")

    # Aynı projede iki karar aynı anda yazılmasın diye proje satırı kilitlenir.
    frappe.db.get_value("SP Proje", b.proje, "name", for_update=True)
    kayit = next((k for k in proje_kararlari(b.proje) if k["no"] == no), None)
    if not kayit:
        raise kayit_yok()
    if kayit["tur"] == "ay_kapanisi":
        raise ApiHatasi(409, "kapanis-ekraninda", "Bu kararı ay kapanışı ekranında verin.")
    if kayit["durum"] != "bekliyor":
        raise ApiHatasi(409, "karar-verildi", "Bu karar daha önce verildi.")

    bag = taslaklar.taslak_bagini_denetle(
        b,
        govde.get("taslak"),
        tur="karar",
        kod=kayit["no"],
        surum=None,
        iz=karar_izi(kayit),
        ayni_mi=lambda u: u.get("tur") == "karar" and u.get("no") == kayit["no"] and u.get("secim") == secim,
    )

    karar = frappe.get_doc(
        {
            "doctype": "SP Karar",
            "proje": b.proje,
            "karar_no": kayit["no"],
            "secim": secim,
            "taslak": bag["kimlik"] if bag else None,
            "taslak_surumu": bag["surum"] if bag else None,
            "kullanici": b.kullanici,
            "rol": b.rol,
            "zaman": now_datetime(),
        }
    ).insert(ignore_permissions=True)
    if bag:
        taslaklar.onaylandi_isaretle(b, bag["kimlik"])
    denetim_yaz(
        b,
        "karar.ver",
        "SP Karar",
        karar.name,
        f"{kayit['no']} kararına '{secim}' cevabı verildi.",
        {"no": kayit["no"], "secim": secim, "taslak": bag},
    )
    kayit = dict(kayit)
    kayit["durum"] = "onaylandi" if secim == "onayla" else "reddedildi"
    return karar_yaniti(kayit, b.rol)
