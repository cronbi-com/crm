"""CRM yönetim uçları: projenin kullanıcıları. Kullanıcıları yalnız işletme sahibi görür ve değiştirir.

Kural ön yüzün örnek API'sindeki kuraldır. Kaynak: `crmYonetim.ts`.
- Yönetim ekibindeki kişi sahip, muhasebe ya da operasyon olur. Ortak yalnız ortak ya da ağ lideri olur.
- Projede en az bir etkin sahip kalır. Son sahibin rolü değişmez ve hesabı kapanmaz.
- Planın kullanıcı sınırı vardır. Etkin ve davet bekleyen kullanıcı sayılır. Kapalı hesap sayılmaz.
- Rol, hesap ve davet değişikliği denetim kaydına yazılır.

Kullanıcı Frappe'nin `User` kaydıdır. Rol ve proje `SP Kullanici Profili` kaydındadır.
Hesabı kapatmak `User.enabled` alanını kapatır. Frappe o kullanıcının oturumlarını da kapatır.
Davet, Frappe'nin kendi karşılama e-postasıdır. Kullanıcı parolasını o e-postadaki bağlantıyla belirler.
Davet edilen kullanıcı ilk kez giriş yapana kadar "davet bekliyor" görünür.

Adres var olan bir Frappe kullanıcısına aitse davet gönderilmez: kullanıcı projeye eklenir.
Canlı sitede kullanıcılar bu uygulamadan önce açılmıştır. Eski kod bu durumda hep 409 dönüyordu.
Eklenebilen hesabın koşulları `var_olan_hesap` işlevindedir. Koşul sağlanmazsa yanıt yine 409 `eposta-var` olur.

Kullanıcı kaydı sistem kimliğiyle okunur ve yazılır. İşletme sahibinin `User` tablosunda izni yoktur.
Kapsamı proje kurar: hedef kullanıcı işletme sahibinin projesindeki bir profildir.
"""

import frappe

from sales_partner_core.baglam import PERSONEL, ApiHatasi, Baglam, kayit_yok
from sales_partner_core.crm import anlik_bildirim, denetim
from sales_partner_core.crm.denetim_degerleri import fark
from sales_partner_core.crm.depo import tr_anahtar
from sales_partner_core.crm.kayitlar import nesne, surum_eski
from sales_partner_core.crm.sabitler import ROL_ADLARI
from sales_partner_core.crm.sema import form_semasi, semayla_dogrula
from sales_partner_core.crm.yetki import sahip_baglami

PROFIL = "SP Kullanici Profili"
ORTAK_ROLLERI = ("ortak", "ag-lideri")
DURUM_ADLARI = {"etkin": "Etkin", "kapali": "Kapalı", "bekliyor": "Davet bekliyor"}
# Davet edilen yönetim ekibi üyesi Frappe CRM'de bütün kayıtları okur. Bu, `Sales Manager` rolünün kuralıdır.
YONETIM_FRAPPE_ROLU = "Sales Manager"
VARSAYILAN_SINIR = 10


def proje_kullanicilari(b: Baglam) -> list[dict]:
    """Projenin kullanıcıları: yönetim ekibi ve projenin ortakları."""
    # Sistem işi: profil ve kullanıcı tablosu iç tablodur. Rolü `sahip_baglami` denetledi.
    profiller = frappe.get_all(
        PROFIL,
        filters={"proje": b.proje},
        fields=["name", "kullanici", "rol", "ortak_kodu", "kod", "davet", "modified"],
        order_by="creation asc, name asc",
        limit=5000,
    )
    hesaplar = {
        u.name: u
        for u in frappe.get_all(
            "User",
            filters={"name": ("in", [p.kullanici for p in profiller] or [""])},
            fields=["name", "full_name", "email", "enabled", "last_login"],
            limit=5000,
        )
    }
    sonuc = []
    for p in profiller:
        hesap = hesaplar.get(p.kullanici)
        if not hesap or not p.kod:
            continue
        durum = "kapali"
        if hesap.enabled:
            durum = "bekliyor" if p.davet and not hesap.last_login else "etkin"
        sonuc.append(
            {
                "_ad": p.name,
                "_kullanici": p.kullanici,
                "kod": p.kod,
                "ad": hesap.full_name or hesap.name,
                "eposta": hesap.email or hesap.name,
                "rol": p.rol,
                "durum": durum,
                "ortak_kodu": p.ortak_kodu or None,
                "surum": str(p.modified),
            }
        )
    return sonuc


def verilebilen_roller(k: dict) -> tuple[str, ...]:
    """Kullanıcıya verilebilen roller. Ortak yönetim rolü alamaz."""
    return ORTAK_ROLLERI if k["ortak_kodu"] else PERSONEL


def kullanici_satiri(b: Baglam, k: dict) -> dict:
    return {
        "kod": k["kod"],
        "ad": k["ad"],
        "eposta": k["eposta"],
        "rol": k["rol"],
        "rol_adi": ROL_ADLARI[k["rol"]],
        "rol_secenekleri": [{"kod": rol, "ad": ROL_ADLARI[rol]} for rol in verilebilen_roller(k)],
        "durum": k["durum"],
        "durum_adi": DURUM_ADLARI[k["durum"]],
        "siz": k["ortak_kodu"] is None and k["_kullanici"] == b.kullanici,
        "surum": k["surum"],
    }


def plan_siniri(proje: str | None) -> int:
    """Projenin planının izin verdiği kullanıcı sayısı. Sınırı projenin kendi aboneliği verir."""
    # Sistem işi: abonelik iç tablodur. Kayıt adıyla okunur. Ad projenin kodudur ve oturumdan gelir.
    sinir = frappe.db.get_value("SP CRM Abonelik", proje, "kullanici_siniri") if proje else None
    return int(sinir or VARSAYILAN_SINIR)


def kullanici_siniri(proje: str | None, kullanicilar: list[dict]) -> dict:
    """Projenin kullanıcı sınırı. Projenin etkin ve davet bekleyen kullanıcıları sayılır. Kapalı hesap sayılmaz."""
    sinir = plan_siniri(proje)
    sayilan = len([k for k in kullanicilar if k["durum"] != "kapali"])
    kalan = max(0, sinir - sayilan)
    return {
        "sinir": sinir,
        "kalan": kalan,
        "cumle": f"Planınız {sinir} kullanıcıya izin verir. Sınır doldu. Yeni kullanıcı davet edemezsiniz."
        if kalan == 0
        else f"Planınız {sinir} kullanıcıya izin verir. {kalan} kullanıcı daha davet edebilirsiniz.",
    }


def sinir_doldu(sinir: int) -> ApiHatasi:
    return ApiHatasi(
        409,
        "plan-siniri",
        f"Planınız {sinir} kullanıcıya izin verir. Sınır doldu. Önce bir hesabı kapatın ya da planınızı büyütün.",
    )


def kullanici_listesi(b: Baglam) -> dict:
    sahip_baglami(b)
    kullanicilar = sorted(proje_kullanicilari(b), key=lambda k: tr_anahtar(k["ad"]))
    kapali = len([k for k in kullanicilar if k["durum"] == "kapali"])
    bekleyen = len([k for k in kullanicilar if k["durum"] == "bekliyor"])
    sinir = kullanici_siniri(b.proje, kullanicilar)
    hesaplar = "Bütün hesaplar etkin."
    if kapali > 0:
        hesaplar = f"{kapali} kullanıcının hesabı kapalı."
    elif bekleyen > 0:
        hesaplar = ""
    cumleler = [
        f"Projede {len(kullanicilar)} kullanıcı var.",
        hesaplar,
        f"{bekleyen} kullanıcı daveti bekliyor." if bekleyen > 0 else "",
    ]
    return {
        "kullanicilar": [kullanici_satiri(b, k) for k in kullanicilar],
        "cumle": " ".join(c for c in cumleler if c),
        "davet_edilebilir": sinir["kalan"] > 0,
        "sinir_cumlesi": sinir["cumle"],
    }


def kullanici_davet_et(b: Baglam, govde) -> dict:
    """Yönetim ekibine yeni kullanıcı davet eder. Ortak hesabı davetle açılmaz."""
    sahip_baglami(b)
    alanlar, mesaj = semayla_dogrula(form_semasi("kullanici-davet", {}), nesne(nesne(govde).get("alanlar")))
    if mesaj:
        raise ApiHatasi(400, "alan-gecersiz", mesaj)
    eposta = alanlar["eposta"].lower()
    # E-posta bütün projelerde tekildir. Bir kişinin iki hesabı olmaz.
    mevcut = frappe.db.exists("User", eposta) or frappe.db.exists("User", {"email": eposta})
    if mevcut and not var_olan_hesap(b, mevcut):
        raise ApiHatasi(409, "eposta-var", "Bu e-posta adresiyle bir kullanıcı zaten var.")
    sinir = kullanici_siniri(b.proje, proje_kullanicilari(b))
    if sinir["kalan"] == 0:
        raise sinir_doldu(sinir["sinir"])
    if mevcut:
        return var_olani_ekle(b, mevcut, alanlar["rol"])
    ad, _, soyad = alanlar["ad"].rpartition(" ")
    hesap = frappe.get_doc(
        {
            "doctype": "User",
            "email": eposta,
            "first_name": ad or soyad,
            "last_name": soyad if ad else None,
            # Davet Frappe'nin karşılama e-postasıdır. Kullanıcı parolasını o e-postadaki bağlantıyla belirler.
            "send_welcome_email": 1,
            "enabled": 1,
            "roles": [{"role": YONETIM_FRAPPE_ROLU}],
        }
    )
    # Sistem işi: hesabı yalnız işletme sahibi açar. Rol listesi sabittir, istekten gelmez.
    hesap.insert(ignore_permissions=True)
    profil = frappe.get_doc(
        {"doctype": PROFIL, "kullanici": hesap.name, "rol": alanlar["rol"], "proje": b.proje, "davet": 1}
    )
    profil.insert(ignore_permissions=True)
    denetim.denetim_yaz(
        b, "kullanici", f"{alanlar['ad']} adlı kullanıcıyı “{ROL_ADLARI[alanlar['rol']]}” rolüyle davet etti."
    )
    yeni = next(k for k in proje_kullanicilari(b) if k["_ad"] == profil.name)
    return kullanici_satiri(b, yeni)


def var_olan_hesap(b: Baglam, kullanici: str) -> bool:
    """Var olan Frappe kullanıcısı bu projeye eklenebilir mi?

    Eklenebilen hesap şu dört koşulu sağlar:
    - Hesap açıktır ve `Administrator` ya da `Guest` değildir.
    - Hesap sistem yöneticisi değildir. İşletme sahibi, kendinden yetkili bir hesabın rolünü belirleyemez.
    - Hesabın hiçbir projede profili yoktur.
    - Profili olmayan kullanıcıların projesi bu projedir: sitenin varsayılan projesi işletme sahibinin projesidir.
      Böylece bir proje, başka projenin profilsiz kullanıcısını kendine çekemez.
    """
    from sales_partner_core.baglam import YONETICI_ROLU, varsayilan_proje

    if kullanici in ("Administrator", "Guest") or not frappe.db.get_value("User", kullanici, "enabled"):
        return False
    if YONETICI_ROLU in frappe.get_roles(kullanici):
        return False
    # Sistem işi: profil tablosu iç eşlemedir. Yanıta profil bilgisi çıkmaz.
    if frappe.db.exists(PROFIL, {"kullanici": kullanici}):
        return False
    return varsayilan_proje() == b.proje


def var_olani_ekle(b: Baglam, kullanici: str, rol: str) -> dict:
    """Var olan Frappe kullanıcısına bu projede profil açar. Davet e-postası gönderilmez ve hesabın adı değişmez."""
    from sales_partner_core.crm.ilk_kurulum import frappe_rolunu_ver

    # Sistem işi: hesabı yalnız işletme sahibi ekler. Koşulları `var_olan_hesap` denetledi.
    profil = frappe.get_doc({"doctype": PROFIL, "kullanici": kullanici, "rol": rol, "proje": b.proje, "davet": 0})
    profil.insert(ignore_permissions=True)
    frappe_rolunu_ver(kullanici, rol)
    ad = frappe.db.get_value("User", kullanici, "full_name") or kullanici
    denetim.denetim_yaz(b, "kullanici", f"{ad} adlı kullanıcıyı “{ROL_ADLARI[rol]}” rolüyle projeye ekledi.")
    yeni = next(k for k in proje_kullanicilari(b) if k["_ad"] == profil.name)
    return kullanici_satiri(b, yeni)


def kullanici_guncelle(b: Baglam, kod: str, govde) -> dict:
    """Kullanıcının rolünü değiştirir, hesabını kapatır ya da açar."""
    sahip_baglami(b)
    kullanicilar = proje_kullanicilari(b)
    k = next((x for x in kullanicilar if x["kod"] == kod), None)
    if not k:
        raise kayit_yok()
    govde = nesne(govde)
    rol, durum = govde.get("rol"), govde.get("durum")
    if rol is None and durum is None:
        raise ApiHatasi(400, "alan-eksik", "Değişecek bilgiyi gönderin.")
    if rol is not None and rol not in verilebilen_roller(k):
        raise ApiHatasi(400, "rol-gecersiz", "Bu kullanıcıya bu rol verilemez.")
    if durum is not None and durum not in ("etkin", "kapali"):
        raise ApiHatasi(400, "durum-gecersiz", "Durum etkin ya da kapali olmalı.")
    # Sistem işi: hedef profil işletme sahibinin projesindedir. Rolü `sahip_baglami` denetledi.
    profil = frappe.get_doc(PROFIL, k["_ad"], for_update=True)
    if govde.get("surum") != str(profil.modified):
        raise surum_eski()
    yeni_rol = rol or k["rol"]
    yeni_durum = durum or k["durum"]
    sahip_kalir = yeni_rol == "sahip" and yeni_durum == "etkin"
    baska_sahip = any(x is not k and x["rol"] == "sahip" and x["durum"] == "etkin" for x in kullanicilar)
    if k["rol"] == "sahip" and k["durum"] == "etkin" and not sahip_kalir and not baska_sahip:
        raise ApiHatasi(
            409, "son-sahip", "Projede en az bir etkin sahip kalmalı. Önce başka bir kullanıcıyı sahip yapın."
        )
    # Kapalı hesap sınırdan sayılmaz. Hesap açılırken sınır yeniden denetlenir.
    sinir = kullanici_siniri(b.proje, kullanicilar)
    if k["durum"] == "kapali" and yeni_durum != "kapali" and sinir["kalan"] == 0:
        raise sinir_doldu(sinir["sinir"])
    if yeni_rol != k["rol"]:
        profil.rol = yeni_rol
        farklar = fark("Rolü", ROL_ADLARI[k["rol"]], ROL_ADLARI[yeni_rol])
        ne = f"{k['ad']} adlı kullanıcının rolünü “{ROL_ADLARI[yeni_rol]}” yaptı."
        denetim.denetim_yaz(b, "kullanici", ne, degisiklikler=farklar)
    if yeni_durum != k["durum"] and (yeni_durum == "kapali") != (k["durum"] == "kapali"):
        hesap = frappe.get_doc("User", k["_kullanici"])
        hesap.enabled = 0 if yeni_durum == "kapali" else 1
        hesap.save(ignore_permissions=True)
        if yeni_durum == "kapali":
            anlik_bildirim.hesap_kapandi(hesap.name)
        yapilan = "kapattı" if yeni_durum == "kapali" else "açtı"
        farklar = fark("Hesabın durumu", DURUM_ADLARI[k["durum"]], DURUM_ADLARI[yeni_durum])
        denetim.denetim_yaz(b, "kullanici", f"{k['ad']} adlı kullanıcının hesabını {yapilan}.", degisiklikler=farklar)
    # Sürüm her yazmada değişir. Böylece ekran eski sürümle ikinci kez yazamaz.
    profil.save(ignore_permissions=True)
    return kullanici_satiri(b, next(x for x in proje_kullanicilari(b) if x["_ad"] == k["_ad"]))

