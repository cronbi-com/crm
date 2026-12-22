"""Oturum bağlamı, hata türü ve denetim kaydı.

Yetkiyi sunucu denetler. Kullanıcının rolü, projesi ve ortak kodu
`SP Kullanici Profili` kaydından okunur. İstek gövdesindeki değerler yalnız ipucudur.
"""

import json
from dataclasses import dataclass

import frappe
from frappe.utils import now_datetime

PERSONEL = ("sahip", "muhasebe", "operasyon")


class ApiHatasi(Exception):
    """OpenAPI `Hata` gövdesiyle dönen hata."""

    def __init__(self, durum: int, kod: str, mesaj: str):
        super().__init__(mesaj)
        self.durum = durum
        self.kod = kod
        self.mesaj = mesaj


def oturum_yok():
    return ApiHatasi(401, "oturum-yok", "Oturumunuz kapalı. Lütfen giriş yapın.")


def yetki_yok():
    return ApiHatasi(403, "yetki-yok", "Bu bilgiyi görme izniniz yok.")


def kayit_yok():
    return ApiHatasi(404, "kayit-yok", "Aradığınız kayıt bulunamadı.")


@dataclass
class Baglam:
    kullanici: str
    ad: str
    rol: str
    proje: str
    ortak_kodu: str | None

    @property
    def personel(self) -> bool:
        return self.rol in PERSONEL


def baglam_al() -> Baglam:
    """Oturum yoksa 401, profil yoksa 403 hatası verir."""
    kullanici = frappe.session.user
    if not kullanici or kullanici == "Guest":
        raise oturum_yok()
    profil = frappe.db.get_value(
        "SP Kullanici Profili",
        {"kullanici": kullanici},
        ["rol", "proje", "ortak_kodu"],
        as_dict=True,
    )
    if not profil:
        raise ApiHatasi(403, "profil-yok", "Bu hesabın Sales Partner profili yok.")
    ad = frappe.db.get_value("User", kullanici, "full_name") or kullanici
    return Baglam(
        kullanici=kullanici,
        ad=ad,
        rol=profil.rol,
        proje=profil.proje,
        ortak_kodu=profil.ortak_kodu or None,
    )


def personel_baglami() -> Baglam:
    """Yalnız yönetim ekibi için. Ortak ve ağ lideri 403 alır."""
    b = baglam_al()
    if not b.personel:
        raise yetki_yok()
    return b


def sahip_baglami() -> Baglam:
    b = baglam_al()
    if b.rol != "sahip":
        raise ApiHatasi(403, "yetki-yok", "Bu işlemi yalnız işletme sahibi yapabilir.")
    return b


def denetim_yaz(
    b: Baglam | None,
    islem: str,
    belge_turu: str | None = None,
    belge_adi: str | None = None,
    ozet: str | None = None,
    veri=None,
    kullanici: str | None = None,
):
    """Denetim kaydına bir satır ekler ve satırı döner. Satır değiştirilemez ve silinemez."""
    return frappe.get_doc(
        {
            "doctype": "SP Denetim Kaydi",
            "zaman": now_datetime(),
            "kullanici": kullanici or (b.kullanici if b else frappe.session.user),
            "rol": b.rol if b else None,
            "proje": b.proje if b else None,
            "islem": islem,
            "belge_turu": belge_turu,
            "belge_adi": belge_adi,
            "ozet": ozet,
            "veri": json.dumps(veri, ensure_ascii=False) if veri is not None else None,
        }
    ).insert(ignore_permissions=True)
