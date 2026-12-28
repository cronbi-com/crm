"""Telefonun alt menüsü: 2. ve 3. sekmeyi kullanıcı seçer.

- 1. sekme her zaman "Bugün", son sekme her zaman "Daha fazla" olur. Bu iki yer seçilmez.
- Hazır seçim "Adaylar" ve "Fırsatlar" ekranlarıdır. Müşteri desteğinde "Destek talepleri" ve "Görevler" olur. Kaydı olmayan kullanıcı hazır seçimi görür.
- Yalnız kullanıcının açabildiği ekranlar seçilir. Yetkisi kalkan ekranın yerine hazır ekran gelir.
  Kayıt silinmez: yetki geri gelirse kullanıcının seçimi de geri gelir.
- Kullanıcı yalnız kendi seçimini görür ve değiştirir. Kullanıcı ve proje oturumdan gelir.

Seçim `SP CRM Menu Tercihi` tablosunda durur. Tablo iç tablodur, kullanıcıların tabloda izni yoktur.
"""

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.crm import denetim
from sales_partner_core.crm.kayitlar import nesne, surum_eski
from sales_partner_core.crm.kurulum import tablo_var
from sales_partner_core.crm.yetki import satis_toplami_gorur
from sales_partner_core.sales_partner_core.doctype.sp_crm_menu_tercihi.sp_crm_menu_tercihi import kayit_adi

TABLO = "SP CRM Menu Tercihi"
HAZIR = ("crm-adaylar", "crm-firsatlar")
# Seçilebilen ekranlar ve ekranın okuduğu tablolar. Sıra seçim listesindeki sıradır.
# Kimlikler frontend'in adres tablosundaki kimliklerdir. Ayar ekranları günlük iş değildir, listede yer almaz.
EKRANLAR: dict[str, tuple[str, ...]] = {
    "crm-adaylar": ("CRM Lead",),
    "crm-firsatlar": ("CRM Deal",),
    "crm-gorevler": ("CRM Task",),
    "crm-kisiler": ("Contact",),
    "crm-kurumlar": ("CRM Organization",),
    "crm-ara": ("CRM Lead", "CRM Deal", "Contact", "CRM Organization"),
    "crm-bildirimler": (),
    "crm-destek": ("HD Ticket",),
    "crm-raporlar": ("CRM Deal",),
    "dashboard": (),
    "musteriler": (),
    "hakedis-aylar": (),
}
# Bu ekranları yönetim ekibi ve hakediş ortağı görür. Yalnız satış yapan kullanıcı görmez.
HAKEDIS_EKRANLARI = ("musteriler", "hakedis-aylar")
# Satış raporu ekranını satış toplamını gören roller açar.
RAPOR_EKRANI = "crm-raporlar"
# Müşteri desteği seçim yapmadıysa alt menüde bu iki ekran durur.
DESTEK_HAZIR = ("crm-destek", "crm-gorevler")


def _acilir(b: Baglam, ekran: str) -> bool:
    if ekran in HAKEDIS_EKRANLARI and not (b.hakedis_gorur and (b.personel or b.ortak_kodu)):
        return False
    if ekran == RAPOR_EKRANI and not satis_toplami_gorur(b):
        return False
    if ekran == "crm-destek" and b.rol == "destek":
        # Helpdesk talebi yalnız "Agent" rolüne açar. CRM'in talep uçları bu izne bakmaz, kendi kuralını uygular.
        # Frappe izni aranırsa bu rolün asıl ekranı kendi menüsünden düşer.
        return tablo_var("HD Ticket")
    return all(tablo_var(tablo) and frappe.has_permission(tablo, "read") for tablo in EKRANLAR[ekran])


def secenekler(b: Baglam) -> list[str]:
    """Oturumdaki kullanıcının açabildiği ekranlar."""
    return [ekran for ekran in EKRANLAR if _acilir(b, ekran)]


def hazir_sekmeler(b: Baglam) -> tuple[str, str]:
    return DESTEK_HAZIR if b.rol == "destek" else HAZIR


def gecerli_sekmeler(secili: list[str], acik: list[str], hazir: tuple[str, str] = HAZIR) -> list[str]:
    """Ekranda çizilecek iki sekme. Açılamayan seçimin yerine kullanılmayan ilk hazır ekran gelir."""
    sonuc = [ekran if ekran in acik else None for ekran in secili]
    for sira, ekran in enumerate(sonuc):
        if ekran is None:
            sonuc[sira] = next((aday for aday in (*hazir[sira:], *hazir, *acik) if aday in acik and aday not in sonuc), None)
    return [ekran for ekran in sonuc if ekran]


def _belge(b: Baglam, kilitle: bool = False):
    ad = kayit_adi(b.kullanici, b.proje)
    return frappe.get_doc(TABLO, ad, for_update=kilitle) if frappe.db.exists(TABLO, ad) else None


def _yanit(b: Baglam, belge) -> dict:
    acik = secenekler(b)
    hazir = hazir_sekmeler(b)
    secili = [belge.ikinci, belge.ucuncu] if belge else list(hazir)
    return {
        "secenekler": acik,
        "sekmeler": gecerli_sekmeler(secili, acik, hazir),
        "surum": str(belge.modified) if belge else "0",
    }


def menu_getir(b: Baglam) -> dict:
    return _yanit(b, _belge(b))


def menu_yaz(b: Baglam, govde) -> dict:
    """Kullanıcının kendi seçimini kaydeder. Kayıt ilk yazmada açılır.

    Seçim bir CRM kaydı değildir. Bu yüzden `yazma_izni` aranmaz: muhasebe de kendi menüsünü seçer.
    """
    govde = nesne(govde)
    secilen = govde.get("sekmeler")
    if not isinstance(secilen, list) or len(secilen) != 2 or not all(isinstance(e, str) for e in secilen):
        raise ApiHatasi(400, "menu-gecersiz", "Alt menü için iki ekran seçin.")
    if secilen[0] == secilen[1]:
        raise ApiHatasi(400, "menu-gecersiz", "İki yer için ayrı ekranlar seçin.")
    if not set(secilen) <= set(secenekler(b)):
        raise ApiHatasi(400, "menu-gecersiz", "Seçtiğiniz ekran size açık değil. Listeden başka bir ekran seçin.")
    belge = _belge(b, kilitle=True)
    if govde.get("surum") != (str(belge.modified) if belge else "0"):
        raise surum_eski()
    if not belge:
        belge = frappe.new_doc(TABLO)
        belge.update({"kullanici": b.kullanici, "proje": b.proje})
    belge.update({"ikinci": secilen[0], "ucuncu": secilen[1]})
    try:
        # İç tablo. Kullanıcı ve proje oturumdan gelir. Kullanıcı başkasının seçimine yazamaz.
        belge.save(ignore_permissions=True)
    except frappe.DuplicateEntryError:
        # İki sekme ilk seçimi aynı anda kaydetti. İkincisi güncel seçimi okuyup yeniden dener.
        frappe.clear_messages()
        raise surum_eski() from None
    denetim.denetim_yaz(b, "ayar", "kendi telefon alt menüsünü değiştirdi.")
    return _yanit(b, _belge(b))
