"""Canlı siteye ilk kurulum: proje, kurulumun durumu ve var olan kullanıcılara profil.

Frappe Press ile kurulan sitede kabuk yoktur. Bu yüzden ilk kurulumun üç yolu vardır. Üçü de aynı işi yapar:
- Site ayarı: `sp_ilk_proje`. Örnek değer: `{"kod": "istoc", "ad": "İSTOÇ"}`. Kurulum ve her göç bu ayarı okur.
  Sitede hiç proje yoksa proje açılır. Proje varsa ayar hiçbir şey yapmaz: proje yeniden adlandırılmaz ve çoğalmaz.
- Masaüstü formu: sistem yöneticisi “SP Proje” listesine bir kayıt ekler.
- İşlev: `sales_partner_core.crm.ilk_kurulum.ilk_kurulum`. Sistem yöneticisi POST ile çağırır.
  Kabuk varsa: `bench --site <site> execute sales_partner_core.crm.ilk_kurulum.calistir --kwargs '{"kod": "istoc", "ad": "İSTOÇ"}'`

Projenin başka zorunlu ayar kaydı yoktur. Abonelik, e-posta ayarı ve destek süreleri kayıt yokken varsayılanla çalışır.
Döviz kuru varsayılanla çalışmaz: USD ya da EUR teklif için sistem yöneticisi “SP CRM Kur” kaydı ekler.
Bu dosya o kayıtları uydurmaz. Eksikleri `durum` işlevi cümleyle söyler.

Bütün işlevler yeniden çalışınca zarar vermez. Yapılan iş ve uyarılar düz cümlelerle döner.
"""

import json

import frappe

from sales_partner_core.baglam import VARSAYILAN_PROJE_AYARI, YONETICI_ROLU, ApiHatasi, varsayilan_proje
from sales_partner_core.crm import kurulum
from sales_partner_core.crm.sabitler import (
    ADAY_DURUM_ADLARI,
    ASAMA_ADLARI,
    KAYIP_NEDENI_ADLARI,
    KAYNAK_ADLARI,
    ROL_ADLARI,
)
from sales_partner_core.sales_partner_core.doctype.sp_proje.sp_proje import KOD_CUMLESI, kod_gecerli

ILK_PROJE_AYARI = "sp_ilk_proje"
PROFIL = "SP Kullanici Profili"
# Profil verilen kullanıcının Frappe CRM rolü. Yönetim ekibi bütün kayıtları, ortak kendi kaydını okur.
YONETIM_FRAPPE_ROLU = "Sales Manager"
ORTAK_FRAPPE_ROLU = "Sales User"
ORTAK_ROLLERI = ("ortak", "ag-lideri")
# Kodsuz kayıt uyarısında tablonun adı.
TABLO_ADLARI = {
    "CRM Lead": "aday",
    "CRM Deal": "fırsat",
    "CRM Organization": "kurum",
    "Contact": "kişi",
    "CRM Task": "görev",
    "FCRM Note": "not",
    "HD Ticket": "destek talebi",
    "Helpdesk Canned Response": "hazır yanıt",
    "HD Saved Reply": "hazır yanıt",
}
# Eşleme tablosu, sözleşme kodlarının adları ve uyarıdaki sözcük.
ESLEMELER = (
    ("CRM Deal Status", ASAMA_ADLARI, "aşaması", "aşama"),
    ("CRM Lead Status", ADAY_DURUM_ADLARI, "durumu", "durum"),
    ("CRM Lead Source", KAYNAK_ADLARI, "kaynağı", "kaynak"),
    ("CRM Lost Reason", KAYIP_NEDENI_ADLARI, "kayıp nedeni", "neden"),
)


def _gecersiz(mesaj: str) -> ApiHatasi:
    return ApiHatasi(400, "alan-gecersiz", mesaj)


def yonetici_gerekli() -> None:
    """Çağıran sistem yöneticisi değilse izin hatası verir. `frappe.only_for` testte denetim yapmaz, bu yüzden kullanılmaz."""
    if frappe.session.user != "Administrator" and YONETICI_ROLU not in frappe.get_roles(frappe.session.user):
        raise frappe.PermissionError("Bu işi yalnız sistem yöneticisi yapar.")


# --- Proje -----------------------------------------------------------------------------


def proje_kur(kod, ad) -> dict:
    """Projeyi açar. Proje varsa hiçbir şeyi değiştirmez. Yapılan işi ve uyarıları cümlelerle döner.

    Kod küçük harf, rakam ve tire içerir. Örnek: `great-doers`. Kod sonradan değişmez: kayıtların ve profillerin bağıdır.
    Desen sözleşmedeki `Proje` şemasının desenidir: `^[a-z0-9-]+$`. Kural `sp_proje.py` dosyasındadır.
    """
    if not kod_gecerli(kod):
        raise _gecersiz(KOD_CUMLESI)
    if not isinstance(ad, str) or not ad.strip():
        raise _gecersiz("Projenin adını yazın.")
    ad = ad.strip()[:140]
    yapilanlar, uyarilar = [], []
    kayitli_ad = frappe.db.get_value("SP Proje", kod, "ad")
    if kayitli_ad is not None:
        yapilanlar.append(f"{kod} projesi zaten var. Proje değiştirilmedi.")
        if kayitli_ad != ad:
            uyarilar.append(f"Projenin kayıtlı adı “{kayitli_ad}”. Gönderilen ad “{ad}” yazılmadı.")
    else:
        # Sistem işi: projeyi yalnız sistem yöneticisi ya da site ayarı açar. Çağıran bunu denetledi.
        frappe.get_doc({"doctype": "SP Proje", "kod": kod, "ad": ad}).insert(ignore_permissions=True)
        yapilanlar.append(f"“{ad}” projesi açıldı. Projenin kodu {kod} oldu.")
    if kurulum.crm_kurulu():
        # Alanlar, kod eşlemeleri ve eski kayıtların kodları. İş yoksa hiçbir şey yazılmaz.
        kurulum.calistir()
        yapilanlar.append("Frappe CRM tablolarındaki Sales Partner alanları ve kayıt kodları denetlendi.")
    else:
        uyarilar.append("Bu sitede Frappe CRM kurulu değil. CRM ekranları Frappe CRM kurulunca çalışır.")
    ozet = durum()
    if ozet["varsayilan_proje"]:
        yapilanlar.append(f"Profili olmayan kullanıcılar {ozet['varsayilan_proje']} projesini kullanır.")
    return {"proje": kod, "yapilanlar": yapilanlar, "uyarilar": [*uyarilar, *ozet["uyarilar"]]}


def _ayari_coz(ayar) -> tuple[str, str] | None:
    """`sp_ilk_proje` ayarını okur. İki yazım geçerlidir: `{"kod": ..., "ad": ...}` nesnesi ve `"kod:Ad"` metni."""
    if isinstance(ayar, dict):
        kod, ad = ayar.get("kod"), ayar.get("ad")
    elif isinstance(ayar, str) and ":" in ayar:
        kod, _, ad = ayar.partition(":")
    else:
        return None
    if not isinstance(kod, str) or not isinstance(ad, str) or not kod_gecerli(kod.strip()) or not ad.strip():
        return None
    return kod.strip(), ad.strip()


def ayardan_kur() -> dict | None:
    """`sp_ilk_proje` site ayarındaki projeyi açar. Ayar yoksa ya da sitede bir proje varsa `None` döner.

    Proje bir kez açılır. Sitede herhangi bir proje varsa ayar okunmaz. Böylece ayar sonradan değişse de
    proje yeniden adlandırılmaz ve ikinci proje açılmaz. Bozuk ayar proje açmaz, uyarı döner.
    """
    ayar = frappe.conf.get(ILK_PROJE_AYARI)
    if not ayar or not frappe.db.exists("DocType", "SP Proje"):
        return None
    # Sistem işi: yalnız projenin var olup olmadığına bakılır.
    if frappe.get_all("SP Proje", pluck="name", limit=1):
        return None
    cozulen = _ayari_coz(ayar)
    if not cozulen:
        ornek = '{"kod": "istoc", "ad": "İSTOÇ"}'
        return {
            "proje": None,
            "yapilanlar": [],
            "uyarilar": [
                f"`{ILK_PROJE_AYARI}` site ayarı okunamadı. Proje açılmadı. Doğru yazım: {ornek}. {KOD_CUMLESI}."
            ],
        }
    return proje_kur(*cozulen)


# --- Durum -----------------------------------------------------------------------------


def _eslesmeyenler() -> list[str]:
    """Hiçbir Frappe CRM kaydına bağlı olmayan sözleşme kodları için uyarı cümleleri."""
    uyarilar = []
    for tablo, adlar, sozcuk, kisa in ESLEMELER:
        if not kurulum.tablo_var(tablo) or not frappe.get_meta(tablo).has_field("sp_kod"):
            continue
        bagli = set(frappe.get_all(tablo, filters={"sp_kod": ("in", list(adlar))}, pluck="sp_kod", limit=100))
        for kod, ad in adlar.items():
            if kod not in bagli:
                uyarilar.append(f"“{ad}” {sozcuk} hiçbir Frappe CRM kaydına bağlı değil. Bu {kisa} seçilemez.")
    return uyarilar


def profil_adaylari(sinir: int = 500) -> list[dict]:
    """Profili olmayan, hesabı açık ve Frappe CRM rolü olan kullanıcılar. Önerilen rol, profilsizken aldıkları roldür."""
    from sales_partner_core.crm.yetki import ROL_ESLEMESI

    crm_rolleri = [rol for roller, _ in ROL_ESLEMESI for rol in roller]
    # Sistem işi: listeyi yalnız sistem yöneticisi görür. Çağıran bunu denetledi.
    satirlar = frappe.get_all(
        "Has Role",
        filters={"parenttype": "User", "role": ("in", crm_rolleri), "parent": ("not in", ["Administrator", "Guest"])},
        fields=["parent", "role"],
        limit=sinir * 20,
    )
    roller: dict[str, set] = {}
    for s in satirlar:
        roller.setdefault(s.parent, set()).add(s.role)
    profilli = set(frappe.get_all(PROFIL, pluck="kullanici", limit=sinir * 20))
    hesaplar = frappe.get_all(
        "User",
        filters={"name": ("in", [k for k in roller if k not in profilli] or [""]), "enabled": 1},
        fields=["name", "full_name"],
        order_by="creation asc, name asc",
        limit=sinir,
    )
    sonuc = []
    for h in hesaplar:
        onerilen = next((rol for frappe_rolleri, rol in ROL_ESLEMESI if roller[h.name].intersection(frappe_rolleri)), None)
        sonuc.append({"kullanici": h.name, "ad": h.full_name or h.name, "roller": sorted(roller[h.name]), "onerilen_rol": onerilen})
    return sonuc


def durum() -> dict:
    """Kurulumun durumu: projeler, varsayılan proje, kodsuz kayıtlar, profil adayları ve uyarılar."""
    projeler = frappe.get_all("SP Proje", pluck="name", order_by="creation asc, name asc", limit=500)
    varsayilan = varsayilan_proje()
    uyarilar = []
    if not projeler:
        uyarilar.append(
            f"Sitede proje yok. Projeyi açın: “SP Proje” listesine kayıt ekleyin ya da `{ILK_PROJE_AYARI}` site ayarını yazın."
        )
    elif not varsayilan:
        uyarilar.append(
            f"Sitede {len(projeler)} proje var ve varsayılan proje belli değil. "
            f"`{VARSAYILAN_PROJE_AYARI}` site ayarına bir projenin kodunu yazın. "
            "Yoksa profili olmayan kullanıcı giremez ve sorumlusu profilsiz olan kayıt görünmez."
        )
    for kod in projeler:
        if not kod_gecerli(kod):
            # Desen denetimi eklenmeden önce açılmış proje. Kod kayıt adıdır, kendiliğinden değişmez.
            uyarilar.append(
                f"{kod} projesinin kodu kurala uymuyor. Frontend bu projede oturumu kabul etmez. "
                "Kodda yalnız küçük harf, rakam ve tire olmalı."
            )
    kodsuz = {}
    if kurulum.crm_kurulu():
        kodsuz = {tablo: kurulum.kodsuz_sayisi(tablo) for tablo in kurulum.kodlanan_tablolar()}
        if "CRM Lead" not in kodsuz:
            uyarilar.append("Frappe CRM tablolarında Sales Partner alanları yok. Siteyi göç ettirin: `bench migrate`.")
        for tablo, adet in kodsuz.items():
            if adet:
                uyarilar.append(f"{adet} {TABLO_ADLARI.get(tablo, tablo)} kaydının kodu yok. Kod bir sonraki göçte verilir.")
        uyarilar.extend(_eslesmeyenler())
    adaylar = profil_adaylari()
    cumleler = [
        f"Sitede {len(projeler)} proje var: {', '.join(projeler)}." if projeler else "Sitede proje yok.",
        f"Varsayılan proje {varsayilan}." if varsayilan else "Varsayılan proje belli değil.",
        f"Profili olmayan {len(adaylar)} CRM kullanıcısı var." if adaylar else "Profili olmayan CRM kullanıcısı yok.",
    ]
    return {
        "projeler": projeler,
        "varsayilan_proje": varsayilan,
        "kodsuz_kayitlar": kodsuz,
        "profil_adaylari": adaylar,
        "cumleler": cumleler,
        "uyarilar": uyarilar,
    }


# --- Var olan kullanıcılara profil -----------------------------------------------------


def frappe_rolunu_ver(kullanici: str, rol: str) -> None:
    """Profilin rolüne uyan Frappe CRM rolünü hesaba ekler. Hesabın öteki rolleri yerinde kalır."""
    frappe_rolu = ORTAK_FRAPPE_ROLU if rol in ORTAK_ROLLERI else YONETIM_FRAPPE_ROLU
    if not frappe.db.exists("Role", frappe_rolu) or frappe_rolu in frappe.get_roles(kullanici):
        return
    hesap = frappe.get_doc("User", kullanici)
    # Sistem işi: rol listesi sabittir, istekten gelmez. Çağıran yetkiyi denetledi.
    hesap.flags.ignore_permissions = True
    hesap.add_roles(frappe_rolu)


def profil_ver(proje, satirlar) -> dict:
    """Var olan Frappe kullanıcılarına toplu profil verir. Her satır: `{"kullanici", "rol", "ortak_kodu"}`.

    Var olan profil değişmez. Olmayan ya da kapalı hesaba profil açılmaz. Hatalı satır işi durdurmaz: uyarı olur.
    Davet e-postası gönderilmez: hesap zaten vardır.
    """
    if not isinstance(proje, str) or not frappe.db.exists("SP Proje", proje):
        raise _gecersiz("Projenin kodunu yazın. Proje sitede kayıtlı olmalı.")
    if not isinstance(satirlar, list):
        raise _gecersiz("Kullanıcıları liste olarak gönderin.")
    yapilanlar, uyarilar, eksik_kodlar = [], [], []
    for satir in satirlar[:1000]:
        if not isinstance(satir, dict) or not isinstance(satir.get("kullanici"), str) or not satir["kullanici"].strip():
            uyarilar.append("Bir satır okunamadı. Satırda kullanıcının adresi ve rolü olmalı. Profil açılmadı.")
            continue
        adres, rol = satir["kullanici"].strip(), satir.get("rol")
        if rol not in ROL_ADLARI:
            uyarilar.append(f"{adres} için yazılan rol tanınmıyor. Roller: {', '.join(ROL_ADLARI)}. Profil açılmadı.")
            continue
        # Sistem işi: hesabı yalnız sistem yöneticisi arar. Çağıran bunu denetledi.
        hesap = frappe.db.get_value("User", {"name": adres}, ["name", "enabled"], as_dict=True) or frappe.db.get_value(
            "User", {"email": adres.lower()}, ["name", "enabled"], as_dict=True
        )
        if not hesap or hesap.name in ("Administrator", "Guest"):
            uyarilar.append(f"{adres} adresiyle bir kullanıcı yok. Profil açılmadı.")
            continue
        if not hesap.enabled:
            uyarilar.append(f"{adres} hesabı kapalı. Profil açılmadı.")
            continue
        if frappe.db.exists(PROFIL, {"kullanici": hesap.name}):
            uyarilar.append(f"{adres} hesabının zaten bir profili var. Profil değiştirilmedi.")
            continue
        ortak_kodu = satir.get("ortak_kodu") if rol in ORTAK_ROLLERI and isinstance(satir.get("ortak_kodu"), str) else None
        frappe.get_doc(
            {"doctype": PROFIL, "kullanici": hesap.name, "rol": rol, "proje": proje, "ortak_kodu": (ortak_kodu or "").strip() or None}
        ).insert(ignore_permissions=True)
        frappe_rolunu_ver(hesap.name, rol)
        yapilanlar.append(f"{adres} hesabına “{ROL_ADLARI[rol]}” rolüyle {proje} projesinde profil açıldı.")
        if rol in ORTAK_ROLLERI and not ortak_kodu:
            # Yönetim ekibi kaydı ortak koduyla atar. Kodu olmayan ortak "satış temsilcisi" listesinde görünmez.
            eksik_kodlar.append(f"{adres} profilinde ortak kodu yok. Yönetim ekibi bu kişiye kayıt atayamaz. Kodu profile yazın.")
    return {"proje": proje, "eklenen": len(yapilanlar), "yapilanlar": yapilanlar, "uyarilar": [*uyarilar, *eksik_kodlar]}


# --- Uçlar -----------------------------------------------------------------------------


def _hatayi_cevir(is_):
    """`ApiHatasi` Frappe'nin kendi uçlarında 500 olurdu. Doğrulama hatasına çevrilir: yanıt 417 ve cümle olur."""
    try:
        return is_()
    except ApiHatasi as h:
        frappe.throw(h.mesaj, frappe.ValidationError)


@frappe.whitelist(methods=["POST"])
def ilk_kurulum(kod=None, ad=None) -> dict:
    """Projeyi açar. Yalnız sistem yöneticisi çağırır. Adres: `/api/method/sales_partner_core.crm.ilk_kurulum.ilk_kurulum`."""
    yonetici_gerekli()
    return _hatayi_cevir(lambda: proje_kur(kod, ad))


@frappe.whitelist(methods=["GET"])
def kurulum_durumu() -> dict:
    """Kurulumun durumunu döner. Hiçbir şey yazmaz. Yalnız sistem yöneticisi çağırır."""
    yonetici_gerekli()
    return durum()


@frappe.whitelist(methods=["POST"])
def profilleri_ver(proje=None, satirlar=None) -> dict:
    """Var olan kullanıcılara toplu profil verir. Yalnız sistem yöneticisi çağırır. `satirlar` JSON listesidir."""
    yonetici_gerekli()
    if isinstance(satirlar, str):
        try:
            satirlar = json.loads(satirlar)
        except ValueError:
            satirlar = None
    return _hatayi_cevir(lambda: profil_ver(proje, satirlar))


def calistir(kod: str, ad: str) -> None:
    """Kabuktan ilk kurulum. Sonucu cümlelerle yazdırır ve kesinleştirir."""
    sonuc = proje_kur(kod, ad)
    frappe.db.commit()
    for cumle in sonuc["yapilanlar"]:
        print(cumle)
    for cumle in sonuc["uyarilar"]:
        print("Uyarı:", cumle)
