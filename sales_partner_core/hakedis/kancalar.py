"""Olayları hesap motoruna bağlayan kancalar. Kanca, bir kayıt değişince Frappe'nin çağırdığı koddur.

`firsat_degisti` kancası `hooks.py` dosyasına bağlıdır ve bench testleriyle denendi.
`abonelik_odemesi` kancası bağlı değildir. `Subscription Payment` kaydında müşteriyi gösteren alan yoktur.
Alan açılana kadar bu işlev iş yapmaz. Alanı açma kararı proje sahibindedir.
`ekipleri_esitle` gerçek `Sales Team` kayıtlarıyla denenmedi.

Kurallar:
- Hakediş müşterinin ödemesinden doğar. Kazanılan fırsat yalnız müşteriyi kaydeder.
- Bu dosya `tradehub_core` kayıtlarını yalnız okur. `Field Commission` tablosuna yazmaz.
- Eski `Field Commission` kayıtlarını `aktar.py` bu uygulamanın kayıtlarına aktarır.
- `tradehub_core` kurulu olmayabilir. Her bağ çalışmadan önce tablonun varlığına bakar.
- Her iş yeniden çalışınca aynı sonucu verir. Aynı ödeme ikinci kez hakediş doğurmaz.
"""

from __future__ import annotations

import frappe
from frappe.utils import today

from sales_partner_core.crm.yetki import satis_ekibi_var

from . import olaylar
from .frappe_depo import MUSTERI, ORTAK, FrappeDepo

PARA_BIRIMI = "TRY"


def _tablo_var(ad: str) -> bool:
    return bool(frappe.db.exists("DocType", ad))


def _ortak_kodu(kullanici) -> str | None:
    """Kullanıcının ortak kodu. Kullanıcı ortak değilse `None` döner.

    Önce `SP HK Ortak` kaydının `kullanici` alanına bakılır. Alan boşsa kullanıcının
    `SP Kullanici Profili` kaydındaki ortak kodu kullanılır. Bu kod CRM'deki `sahip_kodu` değeridir.
    Böylece hakediş, kaydı giren kişiye değil kaydın satış temsilcisine yazılır.
    """
    if not kullanici:
        return None
    kod = frappe.db.get_value(ORTAK, {"kullanici": kullanici}, "name")
    if kod:
        return kod
    profil_kodu = frappe.db.get_value("SP Kullanici Profili", {"kullanici": kullanici}, "ortak_kodu")
    return profil_kodu if profil_kodu and frappe.db.exists(ORTAK, profil_kodu) else None


def _gun(deger) -> str | None:
    return str(deger)[:10] if deger else None


# ---------------------------------------------------------------------------
# Ödeme: hakedişi doğuran olay
# ---------------------------------------------------------------------------


def odeme_kaydet(kimlik: str, musteri_kodu: str, tarih: str, tutar: float) -> dict:
    """Müşterinin ödemesini kaydeder ve hakedişi hesaplar. Tutar Türk lirasıdır.

    `kimlik` ödemenin tekil kimliğidir. Aynı kimlik ikinci kez gelirse yeni satır doğmaz.
    Elle girişte ve dış sistem bağlarında bu işlev çağrılır.
    """
    return olaylar.odeme_isle(FrappeDepo(), {"id": kimlik, "musteri_kodu": musteri_kodu, "tarih": tarih, "tutar": tutar})


def odeme_iade_et(kimlik: str, tutar: float | None = None, iade_kimligi: str | None = None) -> list:
    """Ödemenin iadesini işler. Açık ayda satır kalkar ya da azalır. Kapanan ayda ters kayıt yazılır.

    `tutar` verilmezse ödemenin kalanı iade edilir. Kısmi iadede `tutar` ve `iade_kimligi` gerekir.
    """
    return olaylar.iade_isle(FrappeDepo(), kimlik, tutar, iade_kimligi)


def abonelik_odemesi(doc, method=None) -> None:
    """`Subscription Payment` kancası (`on_update`). Onaylanan ödemeyi motora verir.

    `tradehub_core` kaydında ödemeyi müşteriye bağlayan alan yoktur.
    Bu yüzden kanca `sp_musteri_kodu` alanını okur. Alan yoksa ya da boşsa kanca iş yapmaz.
    Lira dışındaki ödeme işlenmez. Kur kararı proje sahibindedir.
    """
    musteri_kodu = doc.get("sp_musteri_kodu")
    if doc.get("status") != "confirmed" or not musteri_kodu:
        return
    if not frappe.db.exists(MUSTERI, musteri_kodu):
        return
    if (doc.get("currency") or PARA_BIRIMI) != PARA_BIRIMI:
        frappe.logger("hakedis").warning(f"Lira dışı ödeme işlenmedi: {doc.name}")
        return
    odeme_kaydet(doc.name, musteri_kodu, _gun(doc.get("confirmed_at")) or today(), float(doc.get("amount") or 0))


# ---------------------------------------------------------------------------
# Kazanılan fırsat: müşteri kaydı
# ---------------------------------------------------------------------------


def _kazanildi_mi(doc) -> bool:
    durum = doc.get("status")
    if not durum or not _tablo_var("CRM Deal Status"):
        return False
    return frappe.db.get_value("CRM Deal Status", durum, "type") == "Won"


def firsat_degisti(doc, method=None) -> None:
    """`CRM Deal` kancası (`on_update`). Kazanılan fırsatı müşteri olarak kaydeder. Hakediş satırı açmaz.

    Satışı kapatan ortak fırsatın sahibidir. Sahibi ortak değilse kanca iş yapmaz.
    `sp_` ile başlayan alanlar yoksa boş sayılır. Aylık fiyat fırsatın `deal_value` alanından okunur.
    """
    if doc.flags.sp_devir or not _kazanildi_mi(doc):
        # Fırsat yalnız başka temsilciye geçti. Yeni temsilci bu satışı kapatmadı: `crm/devir.py`.
        return
    kapatan = _ortak_kodu(doc.get("deal_owner"))
    if not kapatan:
        return
    kod = doc.get("sp_kod") or doc.name
    if frappe.db.exists(MUSTERI, kod):
        # Müşteri daha önce kaydedildi. Fırsat yeniden kaydedilince müşteri değişmez.
        return
    olaylar.satis_isle(FrappeDepo(), musteri_kaydi(doc, kapatan))


def musteri_kaydi(doc, kapatan: str) -> dict:
    """Fırsattan müşteri kaydını kurar. Kanca ve eski hakediş aktarımı aynı kaydı kullanır.

    `sp_` ile başlayan alanlar yoksa boş sayılır. Aylık fiyat fırsatın `deal_value` alanından okunur.
    """
    kod = doc.get("sp_kod") or doc.name
    tanistiran = _ortak_kodu(doc.get("sp_tanistiran"))
    return {
        "kod": kod,
        "ad": doc.get("organization") or doc.get("lead_name") or kod,
        "proje": frappe.db.get_value(ORTAK, kapatan, "proje"),
        "paket": doc.get("sp_paket") or "",
        "aylik_fiyat": float(doc.get("deal_value") or 0),
        "odeme_tipi": doc.get("sp_odeme_tipi") or "aylik",
        "tanistiran_kodu": tanistiran,
        "tanistirma_tarihi": _gun(doc.get("sp_tanistirma_tarihi")) if tanistiran else None,
        "kapatan_kodu": kapatan,
        "satis_tarihi": _gun(doc.get("closed_date")) or today(),
        "firsat": doc.name,
    }


# ---------------------------------------------------------------------------
# Satış ekipleri: ağın bir seviyesi
# ---------------------------------------------------------------------------


def ekipleri_esitle() -> int:
    """`tradehub_core` satış ekiplerinden ağı kurar. Lider, üyelerin üst ortağı olur.

    `Sales Team` tablosu yoksa iş yapmaz ve 0 döner. Değişen ortak sayısını döner.
    Çalıştırma: `bench --site <site> execute sales_partner_core.hakedis.kancalar.ekipleri_esitle`
    """
    if not satis_ekibi_var():
        return 0
    projeler: dict = {}
    for ekip in frappe.get_all("Sales Team", filters={"is_active": 1}, fields=["name", "leader"]):
        lider = _ortak_kodu(ekip.leader)
        if not lider:
            continue
        uyeler = frappe.get_all("Sales Team Member", filters={"parent": ekip.name, "parenttype": "Sales Team"}, pluck="agent")
        proje = frappe.db.get_value(ORTAK, lider, "proje")
        projeler.setdefault(proje, []).append({"lider": lider, "uyeler": [k for k in map(_ortak_kodu, uyeler) if k]})
    depo = FrappeDepo()
    degisen = sum(olaylar.agi_esitle(depo, proje, ekipler) for proje, ekipler in projeler.items())
    frappe.db.commit()
    return degisen
