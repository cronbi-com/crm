"""Satış temsilcisi değişikliği: fırsat, kişi, kurum ve görev. Adayın devri `kayitlar.aday_guncelle` işlevindedir.

Kural bütün kayıtlarda aynıdır:
- Temsilciyi yalnız `sorumlu_atayabilir` izni olan rol değiştirir.
- Yeni temsilci, kullanıcının görebildiği proje kişilerinden biridir.
- Sürüm eskiyse kayıt değişmez.
- Değişiklik geçmişe ve denetim kaydına yazılır. Yeni temsilci bildirim alır.

Aday kişinin adını ve telefonunu kendi taşır. Fırsat taşımaz: kişi ve kurum ayrı kayıtlardır.
Kişi ve kurum eski temsilcide kalsaydı yeni temsilci müşteriyi arayamazdı. Bu yüzden kurum ve bütün kişiler fırsatla geçer.
Eski temsilcinin başka açık fırsatı aynı kişiyi ya da kurumu kullanıyorsa o kayıt yerinde kalır.
"""

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok
from sales_partner_core.crm import baglanti
from sales_partner_core.crm.denetim import denetim_yaz
from sales_partner_core.crm.denetim_degerleri import fark
from sales_partner_core.crm.depo import Depo
from sales_partner_core.crm.sabitler import TABLOLAR
from sales_partner_core.crm.yetki import izin_gerekli

SAHIP_ALANI = {"firsat": "deal_owner", "kisi": "sp_sahip", "kurum": "sp_sahip"}
# Kaydın adı cümlede bu hâlleriyle geçer: “…” adlı fırsatı.
BELIRTME = {"aday": "adayı", "firsat": "fırsatı", "kisi": "kişiyi", "kurum": "kurumu", "gorev": "görevi"}


def yeni_sorumlu(d: Depo, kod) -> str:
    """İstekteki temsilcinin kullanıcısı. İzin yoksa 403, kişi listede değilse 400 verir."""
    izin_gerekli(d.b, "sorumlu_atayabilir")
    # Ekrandaki liste ile kural aynıdır. Hesabı kapalı temsilciye kayıt verilmez.
    listede = isinstance(kod, str) and any(s["kod"] == kod for s in d.kisi_rehberi.atanabilenler())
    kullanici = d.kisi_rehberi.kullanici(kod) if listede else None
    if not kullanici:
        raise ApiHatasi(400, "sorumlu-gecersiz", "Sorumlu listedeki kişilerden biri olmalı.")
    return kullanici


def sorumlu_farki(d: Depo, eski: str | None, yeni: str) -> list[dict]:
    """Denetim satırındaki değişiklik. Sorumlusu olmayan kaydın eski değeri boştur."""
    return fark("Satış temsilcisi", d.kisi_rehberi.ad(eski) if eski else None, d.kisi_rehberi.ad(yeni))


def _sahibi_yaz(d: Depo, tur: str, kayit: dict, belge, yeni: str) -> None:
    from sales_partner_core.crm.kayitlar import hareket_yaz

    belge.set(SAHIP_ALANI[tur], yeni)
    # Devir satış değildir. Kazanılmış fırsatın devri hakediş için yeni müşteri kaydı açmaz.
    belge.flags.sp_devir = True
    belge.save()
    if tur != "firsat":
        # Fırsatın kancası bu işi kendisi yapar: açık görevler yeni temsilcinin takvimine geçer.
        baglanti.sahip_degisti(belge)
    ad = d.kisi_rehberi.ad(yeni)
    hareket_yaz(d, tur, kayit, {"tur": "atama", "ek": ad})
    ne = f"“{kayit['ad']}” adlı {BELIRTME[tur]} {ad} adlı sorumluya atadı."
    denetim_yaz(d.b, "kayit-degisikligi", ne, kayit, degisiklikler=sorumlu_farki(d, kayit["_sahip"], yeni))


def _baglilari_devret(d: Depo, f: dict, yeni: str) -> None:
    """Fırsatın bütün kişilerini ve kurumunu da yeni temsilciye geçirir."""
    from sales_partner_core.crm.kayit_kisileri import bagli_adlar
    from sales_partner_core.crm.kayitlar import acik_mi

    # Eski temsilcinin öteki açık fırsatları. Onların kişileri ve kurumları yerinde kalır.
    otekiler = [x for x in d.firsatlar if x["kod"] != f["kod"] and x["_sahip"] == f["_sahip"] and acik_mi(d, x)]
    kosul = {"parenttype": TABLOLAR["firsat"], "parent": ("in", [x["_ad"] for x in otekiler])}
    kalan = set(frappe.get_all("CRM Contacts", filters=kosul, pluck="contact", limit=0)) if otekiler else set()
    adlar = set(bagli_adlar("firsat", f["_ad"])) - kalan
    baglilar = [("kisi", k) for k in d.kisiler if k["_ad"] in adlar]
    kurum = d.bul("kurum", f["kurum_kodu"]) if f["kurum_kodu"] else None
    if kurum and not any(x["kurum_kodu"] == f["kurum_kodu"] for x in otekiler):
        baglilar.append(("kurum", kurum))
    for tur, kayit in baglilar:
        if kayit["_sahip"] != f["_sahip"]:
            continue
        belge = frappe.get_doc(TABLOLAR[tur], kayit["_ad"], for_update=True)
        belge.check_permission("write")
        _sahibi_yaz(d, tur, kayit, belge, yeni)


def devret(b: Baglam, tur: str, kod: str, govde: dict) -> None:
    """Fırsatı, kişiyi ya da kurumu başka temsilciye geçirir. Kayıt zaten ondaysa hiçbir şey yazılmaz."""
    from sales_partner_core.crm import bildirim
    from sales_partner_core.crm.kayitlar import bul_ya_da_404, kilitli_belge

    d = Depo(b)
    kayit = bul_ya_da_404(d, tur, kod)
    yeni = yeni_sorumlu(d, govde["sahip_kodu"])
    if any(deger is not None for ad, deger in govde.items() if ad not in ("sahip_kodu", "surum")):
        raise ApiHatasi(400, "istek-gecersiz", "Bir istekte tek değişiklik gönderin.")
    belge = kilitli_belge(TABLOLAR[tur], kayit["_ad"], govde.get("surum"), d.kisi_rehberi.ekip_kaydi(kayit["_sahip"]))
    if kayit["_sahip"] == yeni:
        return
    _sahibi_yaz(d, tur, kayit, belge, yeni)
    if tur == "firsat":
        _baglilari_devret(d, kayit, yeni)
    bildirim.bildirim_ekle(b, yeni, "atama", f"{b.ad} “{kayit['ad']}” adlı {BELIRTME[tur]} size atadı.", tur, kayit["kod"])


def gorevi_devret(b: Baglam, kod: str, govde: dict, tasinan: dict) -> None:
    """Görevin bağlı olduğu kaydı yeni temsilciye geçirir. Görevin sorumlusu o kaydın temsilcisidir.

    Seçilen iki görev aynı kayda bağlı olabilir. Kayıt bir kez geçer: geçen kayıtlar `tasinan` sözlüğündedir.
    """
    from sales_partner_core.crm.kayitlar import aday_guncelle, kilitli_belge

    d = Depo(b)
    yeni = yeni_sorumlu(d, govde["sahip_kodu"])
    g = next((x for x in d.gorevler if x["kod"] == kod), None)
    kayit = d.bul(g["kayit_turu"], g["kayit_kodu"]) if g else None
    if not kayit:
        raise kayit_yok()
    kilitli_belge("CRM Task", g["_ad"], govde.get("surum"), d.kisi_rehberi.ekip_kaydi(kayit["_sahip"]))
    tur, anahtar = g["kayit_turu"], (g["kayit_turu"], g["kayit_kodu"])
    if anahtar in tasinan:
        return
    if kayit["_sahip"] == yeni:
        raise ApiHatasi(409, "degismedi", "Görev zaten bu temsilcide.")
    # Kullanıcı görevi seçti, bağlı kaydın sürümünü görmedi. Kayıt o anki hâliyle geçer.
    istek = {"sahip_kodu": govde["sahip_kodu"], "surum": kayit["surum"]}
    if tur == "aday":
        aday_guncelle(b, kayit["kod"], istek)
    else:
        devret(b, tur, kayit["kod"], istek)
    tasinan[anahtar] = kayit["ad"]
