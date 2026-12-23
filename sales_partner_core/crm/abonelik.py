"""CRM aboneliği: plan, bitiş günü ve elle alınan ödemeler.

Kural ön yüzün örnek API'sindeki kuraldır. Kaynak: `crmAbonelik.ts`.
- Ekranı işletme sahibi ve muhasebe görür. Ödemeyi yalnız işletme sahibi bildirir.
- Bildirim "onay bekliyor" durumunda açılır. Sahip ya da muhasebe onaylar ya da reddeder.
- Onay bitiş gününü bir dönem uzatır ve aboneliği etkin yapar. Süre dolmuşsa dönem bugünden başlar.
- Karar verilmiş bildirim değişmez. Aynı dekont numarası ikinci kez bildirilemez.
- Ödeme sağlayıcısı yoktur. Kart bilgisi istenmez ve tutulmaz.

Abonelik projeye aittir. `SP CRM Abonelik` tablosunda her projenin bir kaydı vardır. Kaydın adı projenin kodudur.
Bildirimler `SP CRM Odeme Bildirimi` tablosundadır. Her bildirim projesini `proje` alanında taşır.
İki tablo da iç tablodur. Uçlar kaydı sistem kimliğiyle okur ve yazar. Kapsamı rol ve proje kurar.
- Proje oturumdan gelir. Her proje yalnız kendi planını, bitiş gününü ve ödeme geçmişini görür.
- Bildirimi yalnız aynı projenin sahibi ve muhasebesi görür ve karara bağlar.
- Başka projenin bildirimi 404 döner. Dekont numarası denetimi de projenin içinde yapılır.

Onaylanan ödeme hakediş doğurmaz. Bu ödeme şirketin kendi CRM aboneliğidir, müşteri ödemesi değildir.
"""

import calendar
import datetime

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok, yetki_yok
from sales_partner_core.bicim import gun_metni, kucuk, kurussuz_tutar_metni
from sales_partner_core.crm import denetim
from sales_partner_core.crm.depo import bugun, gun
from sales_partner_core.crm.kayitlar import nesne, surum_eski
from sales_partner_core.crm.sema import form_semasi, semayla_dogrula
from sales_partner_core.crm.yetki import izin_gerekli, yazma_izni

PLAN = "SP CRM Abonelik"
ODEME = "SP CRM Odeme Bildirimi"
DONEM_ADLARI = {"aylik": "Aylık", "yillik": "Yıllık"}
DONEM_AYLARI = {"aylik": 1, "yillik": 12}
DURUM_ADLARI = {"deneme": "Deneme", "etkin": "Etkin", "odeme-bekliyor": "Ödeme bekliyor", "askida": "Askıda"}
ODEME_DURUM_ADLARI = {"onay-bekliyor": "Onay bekliyor", "onaylandi": "Onaylandı", "reddedildi": "Reddedildi"}
GOREN_ROLLER = ("sahip", "muhasebe")
ODEME_ALANLARI = [
    "name", "odeme_tarihi", "tutar", "dekont_no", "aciklama", "durum", "bildiren_adi", "karar_veren_adi",
    "karar_tarihi", "modified", "creation",
]


def abonelik_baglami(b: Baglam) -> Baglam:
    """Ekranı işletme sahibi ve muhasebe görür. Öteki roller 403 alır."""
    if b.rol not in GOREN_ROLLER:
        raise yetki_yok()
    return b


def ay_ekle(tarih: str, ay: int) -> str:
    """Tarihe ay ekler. Hedef ayda o gün yoksa ayın son günü alınır."""
    t = datetime.date.fromisoformat(tarih)
    sira = t.year * 12 + (t.month - 1) + ay
    yil, ay_no = sira // 12, sira % 12 + 1
    return datetime.date(yil, ay_no, min(t.day, calendar.monthrange(yil, ay_no)[1])).isoformat()


def plan_belgesi(proje: str | None, kilitle: bool = False):
    """Projenin abonelik kaydı. Projenin kaydı yoksa boş ve kaydedilmemiş bir kayıt döner.

    Kayıt adıyla okunur. Ad projenin kodudur ve oturumdan gelir. Başka projenin kaydı okunamaz.
    """
    if proje and frappe.db.exists(PLAN, proje):
        return frappe.get_doc(PLAN, proje, for_update=kilitle)
    belge = frappe.new_doc(PLAN)
    belge.proje = proje
    return belge


def _plan(proje: str | None) -> dict:
    from sales_partner_core.crm.yonetim import plan_siniri

    # Sistem işi: plan iç veridir. Rolü `abonelik_baglami` denetledi. Proje oturumdan gelir.
    belge = plan_belgesi(proje)
    return {
        "plan_adi": belge.plan_adi or "",
        # Ekranda yazan sınır, kullanıcı davetinde uygulanan sınırın aynısıdır. Planı olmayan projede ikisi de olağan sınırdır.
        "kullanici_siniri": plan_siniri(proje),
        "donem": belge.donem or "aylik",
        "donem_tutari": float(belge.donem_tutari or 0),
        "durum": belge.durum or "deneme",
        "bitis_tarihi": gun(belge.bitis_tarihi) or bugun(),
    }


def durum_cumlesi(a: dict) -> str:
    gunu = gun_metni(a["bitis_tarihi"])
    if a["durum"] == "deneme":
        return f"Deneme süreniz {gunu} günü biter."
    if a["durum"] == "etkin":
        return f"Aboneliğiniz etkin. Abonelik {gunu} günü biter."
    if a["durum"] == "odeme-bekliyor":
        return f"Aboneliğinizin süresi {gunu} günü doldu. Ödemenizi bekliyoruz."
    return "Aboneliğiniz askıda. Ödeme onaylanınca abonelik yeniden açılır."


def odeme_satiri(o) -> dict:
    tutar = kurussuz_tutar_metni(float(o.tutar or 0))
    karar = "onayladı" if o.durum == "onaylandi" else "reddetti"
    odeme_gunu = gun(o.odeme_tarihi)
    return {
        "kod": o.name,
        "odeme_tarihi": odeme_gunu,
        "tutar": float(o.tutar or 0),
        "dekont_no": o.dekont_no,
        "aciklama": o.aciklama or None,
        "durum": o.durum,
        "durum_adi": ODEME_DURUM_ADLARI[o.durum],
        "cumle": f"{o.bildiren_adi} {gun_metni(odeme_gunu)} günü {tutar} ödediğini bildirdi. "
        f"Dekont numarası {o.dekont_no}.",
        "karar_cumlesi": f"{o.karar_veren_adi} ödemeyi {gun_metni(gun(o.karar_tarihi))} günü {karar}."
        if o.karar_veren_adi and o.karar_tarihi
        else None,
        # Bu ekranı gören iki rol de karar verebilir. Karar verilmiş bildirim değişmez.
        "karar_verilebilir": o.durum == "onay-bekliyor",
        "surum": str(o.modified),
    }


def _odemeler(proje: str | None) -> list:
    """Projenin ödeme bildirimleri. Başka projenin bildirimi listede yoktur."""
    if not proje:
        return []
    # Sistem işi: bildirim tablosu iç tablodur. Rolü `abonelik_baglami` denetledi. Süzgeç çağıranın projesidir.
    return frappe.get_all(
        ODEME, filters={"proje": proje}, fields=ODEME_ALANLARI, order_by="creation desc, name desc", limit=500
    )


def plan_cumlesi(a: dict) -> str:
    """Planı anlatan cümle. Projenin plan kaydı yoksa plan adı da yoktur."""
    if not a["plan_adi"]:
        return f"Henüz bir plan seçilmedi. Hesabınız en çok {a['kullanici_siniri']} kullanıcıya izin verir."
    return f"Planınız {a['plan_adi']} planıdır. Bu plan en çok {a['kullanici_siniri']} kullanıcıya izin verir."


def _yanit(b: Baglam) -> dict:
    from sales_partner_core.crm.yonetim import proje_kullanicilari

    a = _plan(b.proje)
    odemeler = _odemeler(b.proje)
    etkin = len([k for k in proje_kullanicilari(b) if k["durum"] == "etkin"])
    bekleyen = len([o for o in odemeler if o.durum == "onay-bekliyor"])
    donem_adi = DONEM_ADLARI[a["donem"]]
    return {
        **a,
        "donem_adi": donem_adi,
        "durum_adi": DURUM_ADLARI[a["durum"]],
        "cumleler": [
            plan_cumlesi(a),
            f"Şu an {etkin} etkin kullanıcınız var.",
            durum_cumlesi(a),
            f"Ödeme {kucuk(donem_adi)} yapılır. Bir dönemin tutarı {kurussuz_tutar_metni(a['donem_tutari'])} olur.",
            *([f"{bekleyen} ödeme bildirimi onay bekliyor."] if bekleyen > 0 else []),
        ],
        "odemeler": [odeme_satiri(o) for o in odemeler],
        "bildirebilir": b.rol == "sahip",
    }


def abonelik_getir(b: Baglam) -> dict:
    return _yanit(abonelik_baglami(b))


def odeme_bildir(b: Baglam, govde) -> dict:
    """İşletme sahibi yaptığı ödemeyi bildirir. Bildirim onay bekler."""
    abonelik_baglami(b)
    if b.rol != "sahip":
        raise yetki_yok()
    alanlar, mesaj = semayla_dogrula(form_semasi("odeme-bildirimi", {}), nesne(nesne(govde).get("alanlar")))
    if mesaj:
        raise ApiHatasi(400, "alan-gecersiz", mesaj)
    if alanlar["odeme_tarihi"] > bugun():
        raise ApiHatasi(400, "tarih-ileride", "Ödeme günü bugünden sonra olamaz.")
    dekont = alanlar["dekont_no"]
    # Dekont denetimi projenin içinde yapılır. Başka projenin dekont numarası yanıtı değiştirmez.
    if frappe.db.exists(ODEME, {"proje": b.proje, "dekont_no": dekont, "durum": ("!=", "reddedildi")}):
        raise ApiHatasi(409, "dekont-var", "Bu dekont numarasıyla bir bildirim zaten var.")
    frappe.get_doc(
        {
            "doctype": ODEME,
            # Proje oturumdan gelir. İstek gövdesindeki proje değeri okunmaz.
            "proje": b.proje,
            "odeme_tarihi": alanlar["odeme_tarihi"],
            "tutar": alanlar["tutar"],
            "dekont_no": dekont,
            "aciklama": alanlar.get("aciklama"),
            "durum": "onay-bekliyor",
            "bildiren": b.kullanici,
            "bildiren_adi": b.ad,
        }
        # Sistem işi: bildirimi yalnız işletme sahibi yazar. Rol yukarıda denetlendi.
    ).insert(ignore_permissions=True)
    denetim.denetim_yaz(b, "odeme", f"{kurussuz_tutar_metni(alanlar['tutar'])} tutarında ödeme bildirdi.")
    return _yanit(b)


def odeme_karari(b: Baglam, kod: str, govde) -> dict:
    """Ödemeyi onaylar ya da reddeder. Onay bitiş gününü bir dönem uzatır."""
    izin_gerekli(b, "odeme_onaylayabilir")
    yazma_izni(b, "odeme-karari")
    # Bildirim çağıranın projesinde aranır. Başka projenin bildirimi 404 döner.
    if not b.proje or not frappe.db.exists(ODEME, {"name": kod, "proje": b.proje}):
        raise kayit_yok()
    govde = nesne(govde)
    karar = govde.get("karar")
    if karar not in ("onayla", "reddet"):
        raise ApiHatasi(400, "karar-gecersiz", "Karar onayla ya da reddet olmalı.")
    # Sistem işi: kararı işletme sahibi ya da muhasebe verir. İzin yukarıda denetlendi.
    odeme = frappe.get_doc(ODEME, kod, for_update=True)
    if govde.get("surum") != str(odeme.modified):
        raise surum_eski()
    if odeme.durum != "onay-bekliyor":
        raise ApiHatasi(409, "karar-verildi", "Bu ödeme için daha önce karar verildi.")
    odeme.durum = "onaylandi" if karar == "onayla" else "reddedildi"
    odeme.karar_veren = b.kullanici
    odeme.karar_veren_adi = b.ad
    odeme.karar_tarihi = bugun()
    odeme.save(ignore_permissions=True)
    if karar == "onayla":
        # Süre dolmuşsa yeni dönem bugünden başlar. Dolmamışsa bitiş gününe eklenir.
        plan = plan_belgesi(b.proje, kilitle=True)
        if plan.is_new():
            # Projenin ilk onaylanan ödemesi plan kaydını açar. Kayıt ekranda yazan değerleri taşır:
            # olağan kullanıcı sınırı ve olağan dönem. Plan adını ve dönem tutarını platform yöneticisi yazar.
            from sales_partner_core.crm.yonetim import plan_siniri

            plan.kullanici_siniri = plan_siniri(b.proje)
            plan.donem = plan.donem or "aylik"
        bitis = gun(plan.bitis_tarihi) or bugun()
        baslangic = bugun() if bitis < bugun() else bitis
        plan.bitis_tarihi = ay_ekle(baslangic, DONEM_AYLARI[plan.donem or "aylik"])
        plan.durum = "etkin"
        plan.save(ignore_permissions=True)
    yapilan = "onayladı" if karar == "onayla" else "reddetti"
    denetim.denetim_yaz(b, "odeme", f"{odeme.name} numaralı ödemeyi {yapilan}.")
    return _yanit(b)
