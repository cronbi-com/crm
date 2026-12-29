"""Müşteri randevusunun ERPNext'teki kaydı: `Appointment`.

Demo, kurulum, ziyaret ve saatli arama randevusu ERPNext'in `Appointment` tablosunda durur. CRM ekranı aynı randevuyu görev olarak gösterir.
- Randevuyu temsilci CRM'de ya da müşteri kendi bağlantısında verir. `CRM Task` kancası `Appointment` kaydını yazar.
- ERPNext'te saati değişen randevunun CRM görevi de değişir. Kapanan randevunun görevi de kapanır.
- Google ya da Microsoft takviminde değişen saat önce göreve, oradan `Appointment` kaydına geçer.

ERPNext kurulu değilse bu dosya iş yapmaz. Randevu yine çalışır ve yalnız CRM görevinde durur.
ERPNext sonradan kurulursa açık randevuların kaydı `bench migrate` sırasında açılır: `eksikleri_ac`.
"""

import frappe

from sales_partner_core.crm.depo import simdi
from sales_partner_core.crm.sabitler import OKUMA_SINIRI

TABLO = "Appointment"
AYAR = "Appointment Booking Settings"
ADAY = "CRM Lead"
GOREV = "CRM Task"
# Görevin `Appointment` kaydının adı bu alandadır.
ALAN = "sp_randevu"
# Bu dosyanın kendi yazdığı kayıt yeniden bu dosyaya dönmesin diye kullanılan bayrak.
BAYRAK = "sp_randevu_esitleniyor"
NOKTA = "sp_randevu_kaydi"
# ERPNext kaydın adını müşterinin adından kurar. Uzun ad ve özel harf kayıt adına giremez.
AD_EN_UZUN = 100
GUNLER = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")


def kurulu() -> bool:
    return "erpnext" in frappe.get_installed_apps() and bool(frappe.db.exists("DocType", TABLO))


def saatli(zaman) -> bool:
    """Gece yarısı, saati olmayan görevdir."""
    an = frappe.utils.get_datetime(zaman) if zaman else None
    return bool(an) and (an.hour, an.minute) != (0, 0)


def randevu_mu(gorev) -> bool:
    """Görev müşteriyle yapılacak saatli bir randevu mu?

    Hızlı kayıtta verilen randevunun türü görevdedir. Demo ve kurulum türsüz de randevudur.
    """
    tanisma = gorev.get("sp_durum_gorevi") and gorev.get("sp_durum_grubu") == "tanisma"
    return bool(
        (tanisma or gorev.get("sp_randevu_turu"))
        and gorev.get("reference_doctype") == ADAY
        and gorev.get("reference_docname")
        and saatli(gorev.get("due_date"))
    )


def acik_mi(gorev) -> bool:
    """Görev silinirse kapanacak bir randevu var mı? ERPNext yoksa randevu yalnız görevdedir."""
    if gorev.get("status") in ("Done", "Canceled"):
        return False
    if randevu_mu(gorev):
        return True
    ad = gorev.get(ALAN)
    return bool(ad) and kurulu() and frappe.db.get_value(TABLO, ad, "status") not in (None, "Closed")


# --- Görevden randevuya -------------------------------------------------------------------


def randevuyu_yaz(doc, method=None) -> None:
    """`CRM Task` kancası (`on_update`). Randevunun `Appointment` kaydını açar ya da günceller."""
    if frappe.flags.get(BAYRAK) or not (randevu_mu(doc) or doc.get(ALAN)) or not kurulu():
        return
    _guvenli(lambda: _kaydi_yaz(doc), doc.name)


def randevuyu_birak(doc, method=None) -> None:
    """`CRM Task` kancası (`on_trash`). Silinen görevin randevusu kapanır. Kayıt ERPNext'te kalır."""
    if frappe.flags.get(BAYRAK) or not doc.get(ALAN) or not kurulu():
        return
    _guvenli(lambda: _kapat(doc.get(ALAN)), doc.name)


def _guvenli(is_, gorev: str) -> None:
    """ERPNext'in hatası CRM kaydını durdurmaz. Yarım yazı geri alınır ve hata kaydı açılır.

    Veritabanı kilitlenmesi bunun dışındadır. Kilitlenmede veritabanı bütün işlemi geri alır.
    Hata yutulsaydı silme ve geri alma bunu bilmeden sürer, kayıt kaybolurdu.
    """
    from sales_partner_core.crm.baglanti import hatayi_kaydet

    onceki = frappe.flags.get(BAYRAK)
    frappe.flags[BAYRAK] = True
    frappe.db.savepoint(NOKTA)
    try:
        is_()
    except (frappe.QueryDeadlockError, frappe.QueryTimeoutError):
        raise
    except Exception:
        # Bilerek geniş yakalama: ERPNext'in ve öteki uygulamaların kancaları da bu kayıtta çalışır.
        if not hatayi_kaydet(NOKTA, "Randevu ERPNext'e yazılamadı", f"CRM Task: {gorev}"):
            # Görevin kendisi de geri alınmıştır.
            raise
    finally:
        frappe.flags[BAYRAK] = onceki


def _kapat(ad: str) -> None:
    if frappe.db.get_value(TABLO, ad, "status") not in (None, "Closed"):
        belge = frappe.get_doc(TABLO, ad)
        belge.status = "Closed"
        belge.save(ignore_permissions=True)


def _kaydi_yaz(doc) -> None:
    ad = doc.get(ALAN) if doc.get(ALAN) and frappe.db.exists(TABLO, doc.get(ALAN)) else None
    if not randevu_mu(doc):
        # Randevunun saati kalkmıştır. Görev artık bütün gün süren bir iştir.
        return _kapat(ad) if ad else None
    kapali = doc.status in ("Done", "Canceled")
    if not ad and kapali:
        return None
    # Sistem işi: adayı gören ve yazan kişi görevi zaten kaydetti. Hedef, görevin kendi randevusudur.
    aday = frappe.db.get_value(ADAY, doc.reference_docname, ["lead_name", "first_name", "email", "mobile_no"], as_dict=True) or {}
    belge = frappe.get_doc(TABLO, ad) if ad else frappe.new_doc(TABLO)
    if not ad:
        belge.customer_name = _temiz_ad(aday.get("lead_name") or aday.get("first_name"))
        belge.customer_details = doc.title
    belge.update(
        {
            "customer_email": aday.get("email"),
            "customer_phone_number": aday.get("mobile_no"),
            "scheduled_time": doc.due_date,
            "status": "Closed" if kapali else "Open",
            "appointment_with": ADAY,
            "party": doc.reference_docname,
            "created_through_portal": 0,
        }
    )
    # Adayın e-postası olmayabilir. ERPNext bu alanı zorunlu tutar.
    belge.flags.ignore_mandatory = True
    belge.save(ignore_permissions=True)
    if not ad:
        doc.db_set(ALAN, belge.name, update_modified=False)
    return None


def _temiz_ad(ad: str | None) -> str:
    return "".join(harf for harf in str(ad or "") if harf not in "<>").strip()[:AD_EN_UZUN] or "Aday"


# --- Randevudan göreve --------------------------------------------------------------------


def _gorevi(randevu) -> str | None:
    return frappe.db.get_value(GOREV, {ALAN: randevu.name}, "name")


def randevu_degisti(randevu) -> None:
    """ERPNext ekranında değişen randevunun görevini günceller.

    Görev, oturumdaki kişinin kendi izniyle yazılır. Adayı değiştiremeyen kişi randevusunu da değiştiremez.
    """
    if frappe.flags.get(BAYRAK):
        return
    gorev = _gorevi(randevu)
    if not gorev:
        return
    from sales_partner_core.crm import baglanti

    onceki = frappe.flags.get(BAYRAK)
    frappe.flags[BAYRAK] = True
    try:
        if randevu.status == "Closed":
            baglanti.randevuyu_kapat(gorev, izinli=False)
        else:
            baglanti.goreve_yaz(gorev, None, randevu.scheduled_time, tam_gun=False, takvimden=False)
    finally:
        frappe.flags[BAYRAK] = onceki


def randevu_silindi(randevu) -> None:
    """ERPNext'te silinen randevunun görevi de kapanır."""
    if frappe.flags.get(BAYRAK):
        return
    gorev = _gorevi(randevu)
    if not gorev:
        return
    from sales_partner_core.crm import baglanti

    onceki = frappe.flags.get(BAYRAK)
    frappe.flags[BAYRAK] = True
    try:
        baglanti.randevuyu_kapat(gorev, izinli=False)
        frappe.db.set_value(GOREV, gorev, ALAN, None, update_modified=False)
    finally:
        frappe.flags[BAYRAK] = onceki


# --- ERPNext'in randevu ayarı -------------------------------------------------------------


def calisma_saatleri():
    """ERPNext'te yazılı çalışma saatleri. Ayar kapalıysa `None` döner.

    Dönen işlev bir gün alır ve o günün saat aralıklarını verir. Tatil gününde aralık yoktur.
    Randevunun süresi bu ayardan okunmaz: takvimler ve ekranlar tek süre kullanır.
    """
    if not kurulu():
        return None
    ayar = frappe.get_cached_doc(AYAR)
    if not ayar.enable_scheduling or not ayar.availability_of_slots:
        return None
    # Sistem işi: tatil günleri iç ayardır. Sayfaya yalnız boş saatler çıkar.
    tatiller = {
        frappe.utils.getdate(t)
        for t in frappe.get_all("Holiday", filters={"parent": ayar.holiday_list}, pluck="holiday_date", limit=OKUMA_SINIRI)
    } if ayar.holiday_list else set()  # fmt: skip

    def araliklar(gunu) -> list[tuple]:
        if gunu in tatiller:
            return []
        ad = GUNLER[gunu.weekday()]
        satirlar = [s for s in ayar.availability_of_slots if s.day_of_week == ad]
        return sorted((frappe.utils.get_time(s.from_time), frappe.utils.get_time(s.to_time)) for s in satirlar)

    return araliklar


# --- ERPNext sonradan kurulursa -----------------------------------------------------------


def eksikleri_ac() -> int:
    """Saati gelmemiş randevuların eksik `Appointment` kayıtlarını açar. Açılan kayıt sayısını döner."""
    if not kurulu():
        return 0
    adlar = frappe.get_all(
        GOREV,
        filters={
            "status": ("not in", ("Done", "Canceled")),
            "due_date": (">=", simdi()),
            ALAN: ("is", "not set"),
        },
        or_filters={"sp_durum_grubu": "tanisma", "sp_randevu_turu": ("is", "set")},
        pluck="name",
        limit=OKUMA_SINIRI,
    )
    for ad in adlar:
        randevuyu_yaz(frappe.get_doc(GOREV, ad))
    return len(adlar)
