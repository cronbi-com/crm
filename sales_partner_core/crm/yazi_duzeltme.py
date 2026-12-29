"""Yazılmış notu ve görüşmeyi düzeltme.

- Notu ve görüşmeyi yazan kişi düzeltir. İşletme sahibi ve operasyon herkesinkini düzeltir.
- Sistemin yazdığı olay düzeltilmez. Örnek: durum değişikliği ve gönderilen e-posta.
- Yazan kişi ve yazının günü değişmez. Düzelten kişi, eski metin ve yeni metin denetim kaydına yazılır.
"""

import html

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.crm import silme
from sales_partner_core.crm.denetim import denetim_yaz
from sales_partner_core.crm.denetim_degerleri import fark, form_farklari
from sales_partner_core.crm.depo import Depo
from sales_partner_core.crm.kayitlar import (
    elle_yazildi_mi,
    formu_dogrula,
    hareket_satiri,
    nesne,
    not_metnini_oku,
    not_satiri,
    surum_eski,
    ust_kaydi_kilitle,
    yazi_izinleri,
)
from sales_partner_core.crm.sema import form_semasi
from sales_partner_core.crm.yetki import yazma_izni


def _yaz(h: silme.Hedef, surum, degerler: dict) -> None:
    """Satırı kilitler, sürümü denetler ve yazar."""
    # Sistem işi: ortağın not değiştirme izni Frappe'de yoktur. Yetkiyi çağıran uç denetledi.
    ust_kaydi_kilitle(h.tablo, h.belge)
    belge = frappe.get_doc(h.tablo, h.belge, for_update=True)
    if surum != str(belge.modified):
        raise surum_eski()
    belge.update(degerler)
    belge.save(ignore_permissions=True)


def not_guncelle(b: Baglam, kod: str, govde) -> dict:
    yazma_izni(b, "kayit")
    d = Depo(b)
    h = silme.hedef_bul(d, "notlar", kod)
    if not yazi_izinleri(b, h.yapan)["duzenlenebilir"]:
        raise ApiHatasi(403, "not-baskasinin", silme.BASKASININ)
    govde = nesne(govde)
    metin = not_metnini_oku(govde.get("metin"))
    # Not alanı HTML saklar. Düz metin kaçışlanarak yazılır.
    _yaz(h, govde.get("surum"), {"title": metin[:60], "content": html.escape(metin)})
    denetim_yaz(b, "kayit-degisikligi", f"“{h.ust['ad']}” kaydındaki notu düzeltti.", h.ust, degisiklikler=fark("Not", h.kayit["metin"], metin))
    d = Depo(b)
    return not_satiri(d, d.yazi_bul("notlar", kod))


def gorusme_guncelle(b: Baglam, kod: str, govde) -> dict:
    yazma_izni(b, "kayit")
    d = Depo(b)
    h = silme.hedef_bul(d, "hareketler", kod)
    if not elle_yazildi_mi(h.kayit):
        raise silme.sistem_olayi()
    if not yazi_izinleri(b, h.yapan)["duzenlenebilir"]:
        raise ApiHatasi(403, "gorusme-baskasinin", silme.BASKASININ)
    govde = nesne(govde)
    alanlar = formu_dogrula(d, "gorusme", govde.get("alanlar"))
    _yaz(h, govde.get("surum"), {"tur": alanlar["tur"], "ozet": alanlar["ozet"]})
    farklar = form_farklari(form_semasi("gorusme", {})["properties"], h.kayit, alanlar)
    denetim_yaz(b, "kayit-degisikligi", f"“{h.ust['ad']}” kaydındaki görüşmeyi düzeltti.", h.ust, degisiklikler=farklar)
    d = Depo(b)
    return hareket_satiri(d, d.yazi_bul("hareketler", kod))
