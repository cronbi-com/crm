"""Yerel örnek kurulum: proje ve her rol için bir kullanıcı.

Çalıştırma: `bench --site <site> execute sales_partner_core.tohum.calistir`
Parola `SP_ORNEK_PAROLA` ortam değişkeninden okunur. Değişken yoksa kullanıcı parolası değişmez.
Kişiler ön yüzün örnek kişileridir. E-posta adresleri `.test` ile biter.
"""

import os

import frappe
from frappe.utils.password import update_password

from sales_partner_core import ornek_veri as v

PROJE = {"kod": "istoc", "ad": "İSTOÇ"}
ORTAK_KODU = "istoc-cozum-05"
DESTEK = {"eposta": "destek@ornek.test", "ad": "Derya", "soyad": "Acar", "rol": "destek"}


def _kisiler() -> list[dict]:
    ortak = v.ortak_haritasi()[ORTAK_KODU]
    ad, _, soyad = ortak["ad"].partition(" ")
    return [
        {"eposta": "murat@ornek.test", "ad": "Murat", "soyad": "Bey", "rol": "sahip"},
        {"eposta": "muhasebe@ornek.test", "ad": "Elif", "soyad": "Aksoy", "rol": "muhasebe"},
        {"eposta": "operasyon@ornek.test", "ad": "Kerem", "soyad": "Polat", "rol": "operasyon"},
        DESTEK,
        {"eposta": ortak["eposta"], "ad": ad, "soyad": soyad, "rol": "ortak", "ortak_kodu": ORTAK_KODU},
    ]


def kisiyi_ekle(k: dict) -> None:
    """Örnek kullanıcıyı ve profilini açar. Var olan kayıt değişmez."""
    if not frappe.db.exists("User", k["eposta"]):
        frappe.get_doc(
            {
                "doctype": "User",
                "email": k["eposta"],
                "first_name": k["ad"],
                "last_name": k["soyad"],
                "user_type": "Website User",
                "send_welcome_email": 0,
                "enabled": 1,
            }
        ).insert(ignore_permissions=True)
    if not frappe.db.exists("SP Kullanici Profili", k["eposta"]):
        frappe.get_doc(
            {
                "doctype": "SP Kullanici Profili",
                "kullanici": k["eposta"],
                "rol": k["rol"],
                "proje": PROJE["kod"],
                "ortak_kodu": k.get("ortak_kodu"),
            }
        ).insert(ignore_permissions=True)


def calistir() -> None:
    if not frappe.db.exists("SP Proje", PROJE["kod"]):
        frappe.get_doc({"doctype": "SP Proje", **PROJE}).insert(ignore_permissions=True)
    parola = os.environ.get("SP_ORNEK_PAROLA")
    for k in _kisiler():
        kisiyi_ekle(k)
        if parola:
            update_password(k["eposta"], parola)
    frappe.db.commit()
    print("Örnek proje ve kullanıcılar hazır:", ", ".join(k["eposta"] for k in _kisiler()))
