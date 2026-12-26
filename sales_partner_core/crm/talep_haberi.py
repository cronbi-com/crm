"""Sorumlusu olmayan yeni destek talebinin haberi. Haberi projenin müşteri desteği ekibi alır.

Talep dört yoldan açılır: CRM ekranı, gelen e-posta, Helpdesk ekranı ve sohbet. Hepsi aynı kancadan geçer.
Bu yüzden haber uçta değil `HD Ticket` kancasında yazılır.

- Talebi açan kişi kendi işinin haberini almaz.
- Talep açılırken sorumlusu belli olduysa haber yazılmaz.
- Talebin projesi kesin değilse haber yazılmaz. Müşterinin konusu öteki projenin ekibine gitmemelidir.
- Haber yazılamazsa talep yine açılır. Hata günlüğe yazılır.
"""

import frappe

from sales_partner_core.crm import bildirim
from sales_partner_core.crm.kural_kaynaklari import kapali_hesaplar

DESTEK_ROLU = "destek"
YAZMA_NOKTASI = "sp_talep_haberi"


def destek_ekibi(proje: str) -> list[str]:
    """Projenin açık hesaplı müşteri desteği kullanıcıları."""
    # Sistem işi: profil tablosu iç eşlemedir. Yanıta kullanıcı adı çıkmaz.
    kisiler = frappe.get_all(
        "SP Kullanici Profili", filters={"proje": proje, "rol": DESTEK_ROLU}, pluck="kullanici", order_by="kullanici", limit=0
    )
    kapali = kapali_hesaplar(kisiler) if kisiler else set()
    return [k for k in kisiler if k not in kapali]


def talep_haberi_ver(doc, method=None) -> None:
    if frappe.flags.in_migrate or frappe.flags.in_install or not doc.get("sp_kod") or doc.flags.sp_sorumlu_gelecek:
        return
    frappe.db.savepoint(YAZMA_NOKTASI)
    try:
        _haber_ver(doc)
    except frappe.QueryDeadlockError:
        # Kilitlenmede veritabanı talebi de geri alır. Hata yutulursa kullanıcı talebi kaydedilmiş sanır.
        raise
    except Exception:  # noqa: BLE001 - kanca her talepte çalışır, bildirim hatası talebi durdurmamalıdır
        frappe.db.rollback(save_point=YAZMA_NOKTASI)
        frappe.log_error(title="Yeni talebin haberi yazılamadı")


def _haber_ver(doc) -> None:
    from sales_partner_core.sohbet.gonderici import _projesi

    proje = _projesi(doc)
    if not proje or frappe.parse_json(doc.get("_assign") or "[]"):
        return
    acan = doc.flags.sp_acan or frappe.session.user
    for alici in destek_ekibi(proje):
        if alici != acan:
            cumle = f"Yeni destek talebi geldi: “{doc.subject}”. Talebin sorumlusu yok."
            bildirim.bildirim_yaz(alici, "talep", cumle, "talep", doc.sp_kod, kaynak=f"talep-yeni:{doc.sp_kod}:{alici}")
