"""Oturum bağlamı, hata türü ve denetim kaydı.

Yetkiyi sunucu denetler. Kullanıcının rolü, projesi ve ortak kodu
`SP Kullanici Profili` kaydından okunur. İstek gövdesindeki değerler yalnız ipucudur.

Profili olmayan kullanıcı için kural bütün uçlarda aynıdır:
- Sistem yöneticisi (`System Manager` rolü ve `Administrator` hesabı) varsayılan projenin yönetim görünümünü alır.
  Rolü "sahip" olur. Bu kullanıcı Frappe'de zaten her kaydı okur.
- Öteki kullanıcı hakediş, asistan, taslak ve karar uçlarında 403 `profil-yok` alır. Yanıt ne yapacağını söyler.
- CRM uçları ayrıca Frappe CRM rollerine bakar. Kural `crm/yetki.py` dosyasındaki `crm_baglami` işlevindedir.
Varsayılan proje belirlenemiyorsa sistem yöneticisi de 403 alır. Yanıt eksik ayarın adını söyler.
"""

from dataclasses import dataclass

import frappe
from sales_partner_core.bicim import json_kaydi
from frappe.utils import now_datetime

# Yönetim ekibinin rolleri. Bu roller kendi projesinin bütün CRM kayıtlarını görür.
PERSONEL = ("sahip", "muhasebe", "operasyon", "destek")
# Hakediş ve ödeme bilgisini gören roller. Listede olmayan rol hakediş uçlarında 403 alır.
# Yeni rol eklenince kapı kapalı kalır. Kapı `hakedis_kapisi` işlevidir.
HAKEDIS_ROLLERI = ("sahip", "muhasebe", "operasyon", "ag-lideri", "ortak")
# Profili olmayan kullanıcının projesini veren site ayarı.
VARSAYILAN_PROJE_AYARI = "sp_varsayilan_proje"
# Profili olmasa da yönetim görünümünü alan Frappe rolü. `Administrator` hesabı bu rolü taşır.
YONETICI_ROLU = "System Manager"
PROFIL_YOK = "Bu hesabın Sales Partner profili yok. Yöneticinizden “Kullanıcılar” ekranında size profil açmasını isteyin."
PROJE_YOK = "Bu sitede henüz proje yok. Sistem yöneticisi önce projeyi açmalı: masaüstünde “SP Proje” listesine bir kayıt ekleyin."
PROJE_BELIRSIZ = (
    "Bu sitede birden çok proje var ve bu hesabın profili yok. "
    f"Sistem yöneticisi `{VARSAYILAN_PROJE_AYARI}` site ayarını yazmalı ya da bu hesaba profil açmalı."
)
PROJE_AYARI_YANLIS = (
    f"`{VARSAYILAN_PROJE_AYARI}` site ayarındaki proje bu sitede kayıtlı değil. "
    "Sistem yöneticisi ayara kayıtlı bir projenin kodunu yazmalı."
)


class ApiHatasi(Exception):
    """OpenAPI `Hata` gövdesiyle dönen hata."""

    def __init__(self, durum: int, kod: str, mesaj: str):
        super().__init__(mesaj)
        self.durum = durum
        self.kod = kod
        self.mesaj = mesaj


class ProjeBelirsiz(ApiHatasi):
    """Profili olmayan kullanıcının projesi belirlenemedi. Yanıt 403 `profil-yok` olur ve eksik ayarı söyler."""


def oturum_yok():
    return ApiHatasi(401, "oturum-yok", "Oturumunuz kapalı. Lütfen giriş yapın.")


def yetki_yok():
    return ApiHatasi(403, "yetki-yok", "Bu bilgiyi görme izniniz yok.")


def kayit_yok():
    return ApiHatasi(404, "kayit-yok", "Aradığınız kayıt bulunamadı.")


def ayni_anda_yazmaya_izin_ver() -> None:
    """Bu bağlantıda, başka bir isteğin az önce değiştirdiği satır yeniden okunur ve istek sürer.

    MariaDB 11.6 ve sonrası bu durumda isteği 1020 hatasıyla keser ve bütün yazdıklarını geri alır.
    Frappe 16 o sürümü kullanır. Örnek: iki sekme aynı anda bildirim sayısını okur ve biri hata alır.
    Takvim işinde etkinlik dışarıda açılmış ama kimliği kaydedilmemiş olurdu. Eski sürümlerin kuralı budur:
    istek satırın kilidini bekler ve son hâlini okur. Kaydın ezilmesini `surum` alanı önler.

    Ayar yalnız bu bağlantı içindir. Bağlantı istek ya da iş bitince kapanır. Eski MariaDB'de ayar yoktur.
    """
    if frappe.db.db_type == "mariadb" and frappe.db.sql("show variables like 'innodb_snapshot_isolation'"):
        frappe.db.sql("set session innodb_snapshot_isolation = OFF")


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

    @property
    def hakedis_gorur(self) -> bool:
        return self.rol in HAKEDIS_ROLLERI


def varsayilan_proje() -> str | None:
    """Profili olmayan kullanıcının projesi. Proje belirlenemiyorsa `None` döner.

    Önce `sp_varsayilan_proje` site ayarına bakılır. Ayar yoksa ve tek proje kaydı varsa o proje kullanılır.
    """
    ayar = frappe.conf.get(VARSAYILAN_PROJE_AYARI)
    if ayar:
        # Yalnız projenin varlığına bakılır. Kayıtlı olmayan proje kullanılmaz.
        return frappe.db.exists("SP Proje", str(ayar)) or None
    # Sistem işi: `SP Proje` tablosunu yalnız yönetici okur. Yanıta yalnız projenin kodu çıkar.
    projeler = frappe.get_all("SP Proje", pluck="name", limit=2)
    return projeler[0] if len(projeler) == 1 else None


def proje_belirsiz() -> ProjeBelirsiz:
    """Varsayılan proje belirlenemedi. Yanıt nedenini ve yapılacak işi söyler.

    Üç neden vardır: sitede hiç proje yoktur, ayardaki proje kayıtlı değildir ya da birden çok proje vardır ve ayar yoktur.
    """
    # Sistem işi: yalnız projenin var olup olmadığına bakılır. Yanıta proje bilgisi çıkmaz.
    if not frappe.get_all("SP Proje", pluck="name", limit=1):
        return ProjeBelirsiz(403, "profil-yok", PROJE_YOK)
    if frappe.conf.get(VARSAYILAN_PROJE_AYARI):
        return ProjeBelirsiz(403, "profil-yok", PROJE_AYARI_YANLIS)
    return ProjeBelirsiz(403, "profil-yok", PROJE_BELIRSIZ)


def profil_yok() -> ApiHatasi:
    return ApiHatasi(403, "profil-yok", PROFIL_YOK)


def yonetici_baglami(kullanici: str) -> Baglam | None:
    """Profili olmayan sistem yöneticisinin bağlamı: varsayılan projenin sahibi. Başka kullanıcıda `None` döner.

    Sistem yöneticisi Frappe'de her kaydı zaten okur ve değiştirir. Bu yüzden yönetim görünümü yeni bir yetki vermez.
    Varsayılan proje belirlenemiyorsa işlev 403 verir. Yanıt eksik ayarın adını söyler.
    """
    if kullanici != "Administrator" and YONETICI_ROLU not in frappe.get_roles(kullanici):
        return None
    proje = varsayilan_proje()
    if not proje:
        raise proje_belirsiz()
    ad = frappe.db.get_value("User", kullanici, "full_name") or kullanici
    return Baglam(kullanici=kullanici, ad=ad, rol="sahip", proje=proje, ortak_kodu=None)


def baglam_al() -> Baglam:
    """Oturum yoksa 401, profil yoksa 403 hatası verir.

    Profili olmayan sistem yöneticisi varsayılan projenin yönetim görünümünü alır. Kural dosyanın başındadır.
    """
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
        yonetici = yonetici_baglami(kullanici)
        if yonetici:
            return yonetici
        raise profil_yok()
    ad = frappe.db.get_value("User", kullanici, "full_name") or kullanici
    return Baglam(
        kullanici=kullanici,
        ad=ad,
        rol=profil.rol,
        proje=profil.proje,
        ortak_kodu=profil.ortak_kodu or None,
    )


def hakedis_kapisi(b: Baglam) -> Baglam:
    """Hakediş ve ödeme bilgisinin tek kapısı. Bu bilgiyi göremeyen rol 403 alır. Örnek: müşteri desteği."""
    if not b.hakedis_gorur:
        raise yetki_yok()
    return b


def personel_baglami() -> Baglam:
    """Hakediş kararlarını veren yönetim ekibi için. Ortak, ağ lideri ve müşteri desteği 403 alır."""
    b = hakedis_kapisi(baglam_al())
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
            "veri": json_kaydi(veri) if veri is not None else None,
        }
    ).insert(ignore_permissions=True)
