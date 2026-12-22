"""Örnek hakediş verisini Frappe tablolarına yükler. Yeniden çalışınca zarar vermez.

BU DOSYA ÇALIŞTIRILARAK DENENMEDİ.

Çalıştırma: `bench --site <site> execute sales_partner_core.hakedis.tohum.calistir`
Silme: `bench --site <site> execute sales_partner_core.hakedis.tohum.temizle`

Kaynak ön yüzün örnek verisidir. Başlangıç durumu örnek API ile aynıdır:
önceki ayın kapanışı açık başlar ve her projede bir örnek geri alma satırı vardır.
Örnek veri yüklüyken yanıtlar `X-Ornek-Veri: 1` başlığını taşır ve gün örnek verinin günüdür.

Yükleme her kaydı anahtarıyla yazar. Var olan kayıt güncellenir, ikinci kez eklenmez.
Örnek veri gerçek verinin üstüne yüklenmez. Tablolarda örnek olmayan kayıt varsa iş durur.
"""

from __future__ import annotations

import frappe

from . import frappe_depo as fd
from . import ornek, vergi
from .bellek import ORNEK_PROJELER, BellekDepo
from .yollar import ORNEK_VERI_AYARI


def calistir() -> None:
    if not frappe.db.get_default(ORNEK_VERI_AYARI) and any(frappe.db.count(t) for t in fd.TABLOLAR):
        frappe.throw("Hakediş tablolarında kayıt var. Örnek veri gerçek verinin üstüne yüklenmez.")
    kaynak = BellekDepo.ornekten()
    depo = fd.FrappeDepo()
    for kod, bilgi in ORNEK_PROJELER.items():
        if not frappe.db.exists("SP Proje", kod):
            frappe.get_doc({"doctype": "SP Proje", "kod": kod, "ad": bilgi["ad"]}).insert(ignore_permissions=True)
    for profil in kaynak.vergi_profilleri():
        # Yasal biçim ve KDV oranı örnek API'de koddadır. Tabloya kayıtla birlikte yazılır.
        ayrinti = vergi.profil_ayrintisi(profil, 0)
        depo.vergi_profili_yaz({**profil, "hukuki_bicim": ayrinti["hukuki_bicim"], "kdv_orani": ayrinti["kdv_orani"]})
    for tur in kaynak.turler():
        depo.tur_ekle(tur)
    for kural in kaynak.kural_setleri():
        depo.kural_seti_yaz(kural)
    for ortak in kaynak.ortaklar():
        depo.ortak_yaz(ortak)
    for musteri in kaynak.musteriler():
        depo.musteri_yaz(musteri)
    for odeme in kaynak.odemeler():
        depo.odeme_ekle(odeme, kaynak_turu="ornek")
    for satir in kaynak.hakedis_satirlari():
        depo.hakedis_satiri_ekle(satir)
    depo.prim_satirlarini_yaz(kaynak.prim_satirlari())
    depo.odulleri_yaz(kaynak.oduller())
    for talep in kaynak.odeme_talepleri():
        depo.odeme_talebi_yaz(talep)
    for baglanti in kaynak.baglantilar():
        depo.baglanti_yaz(baglanti)
    for senaryo in kaynak.senaryolar():
        depo.senaryo_yaz(senaryo)
    for proje in ORNEK_PROJELER:
        for kapanis in kaynak.ay_kapanislari(proje):
            anahtar = f"{proje}|{kapanis['ay']}"
            if frappe.db.exists(fd.KAPANIS, anahtar):
                # Var olan kapanış ilerlemiş olabilir. Yeniden yükleme kapanışı başa döndürmez.
                continue
            depo.ay_kapanisi_yaz(kapanis)
            for duzeltme in kaynak.kapanis_duzeltmeleri(proje, kapanis["ay"]):
                depo.kapanis_duzeltmesi_ekle(proje, kapanis["ay"], duzeltme)
    frappe.db.set_default(ORNEK_VERI_AYARI, 1)
    frappe.db.set_default(fd.BUGUN_AYARI, ornek.meta()["bugun"])
    frappe.db.commit()
    print("Örnek hakediş verisi hazır:", ", ".join(f"{t}={frappe.db.count(t)}" for t in fd.TABLOLAR))


def temizle() -> None:
    """Örnek veriyi siler. Yalnız örnek veri yüklüyken çalışır. Gerçek veriye dokunmaz."""
    if not frappe.db.get_default(ORNEK_VERI_AYARI):
        frappe.throw("Örnek veri yüklü değil. Silinecek kayıt yok.")
    for tablo in fd.TABLOLAR:
        frappe.db.delete(tablo)
    frappe.db.set_default(ORNEK_VERI_AYARI, None)
    frappe.db.set_default(fd.BUGUN_AYARI, None)
    frappe.db.commit()
    print("Örnek hakediş verisi silindi.")
