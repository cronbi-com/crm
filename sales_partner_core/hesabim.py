"""“Hesabım” sayfasının uçları. Her rol kendi hesabını okur, adını, telefonunu ve parolasını değiştirir.

- Kişi her zaman oturumdan okunur. İstekteki kullanıcı adı, rol ve e-posta okunmaz.
- Yazılan alanlar bellidir: ad, soyad ve telefon. Rolü işletme sahibi, e-postayı sistem yöneticisi değiştirir.
- Parola hiçbir yanıta, denetim kaydına ve hata kaydına girmez.
"""

import frappe
from frappe.auth import MAX_PASSWORD_SIZE, get_login_attempt_tracker
from frappe.core.doctype.activity_log.activity_log import add_authentication_log
# Modül alınır, işlev alınmaz. Dışarıya açık bir işlev bu dosyanın adına alınırsa burada da bir adres açar.
from frappe.core.doctype.user import user as kullanici_belgesi
from frappe.sessions import clear_sessions
from frappe.utils import cstr, today, validate_phone_number
from frappe.utils.password import check_password, update_password

from sales_partner_core.baglam import ApiHatasi, Baglam, denetim_yaz
from sales_partner_core.cikis import BELIRTEC_TABLOSU, istek_belirteci
from sales_partner_core.crm import anlik_bildirim
from sales_partner_core.crm.telefon import turkiye_numarasi
from sales_partner_core.crm.yetki import acik_resim

EN_UZUN_AD = 60
EN_KISA_PAROLA = 8
DENEME_SINIRI = 5
DENEME_SURESI = 600


def _bosluksuz(deger) -> str:
    return " ".join(deger.split()) if isinstance(deger, str) else ""


def parola_var(kullanici: str) -> bool:
    return bool(frappe.db.exists("__Auth", {"doctype": "User", "name": kullanici, "fieldname": "password", "encrypted": 0}))


def hesap(b: Baglam, proje_adi: str | None) -> dict:
    # Sistem işi: yalnız oturumdaki kişinin kendi satırı okunur.
    k = frappe.db.get_value(
        "User", b.kullanici, ["first_name", "middle_name", "last_name", "email", "mobile_no", "user_image"], as_dict=True
    )
    return {
        "ad": " ".join(p for p in (k.first_name, k.middle_name) if p),
        "soyad": k.last_name or "",
        "eposta": k.email or b.kullanici,
        "telefon": k.mobile_no or "",
        "resim": acik_resim(k.user_image),
        "rol": b.rol,
        "proje": b.proje,
        "proje_adi": proje_adi or b.proje,
        "ortak_kodu": b.ortak_kodu,
        "parola_var": parola_var(b.kullanici),
    }


def _telefon(deger) -> str:
    metin = _bosluksuz(deger)
    if not metin:
        return ""
    metin = turkiye_numarasi(metin) or metin
    if len(metin) > 30 or not validate_phone_number(metin):
        raise ApiHatasi(400, "telefon-gecersiz", "Telefon numarası doğru yazılmamış. Numarayı kontrol edin.")
    return metin


def _ad(deger, alan: str) -> str:
    metin = _bosluksuz(deger)
    if len(metin) > EN_UZUN_AD:
        raise ApiHatasi(400, "ad-uzun", f"{alan} en çok {EN_UZUN_AD} harf olabilir.")
    if any(h in metin for h in "<>") or not metin.isprintable():
        raise ApiHatasi(400, "ad-gecersiz", f"{alan} alanında yalnız harf kullanın.")
    return metin


def guncelle(b: Baglam, govde) -> None:
    """Kişinin kendi adını, soyadını ve telefonunu yazar. Gövdedeki öteki alanlar okunmaz."""
    if not isinstance(govde, dict):
        raise ApiHatasi(400, "alan-eksik", "Değişecek bilgiyi gönderin.")
    ad, soyad = _ad(govde.get("ad"), "Ad"), _ad(govde.get("soyad"), "Soyad")
    if not ad:
        raise ApiHatasi(400, "ad-gerekli", "Adınızı yazın.")
    telefon = _telefon(govde.get("telefon"))
    kayit = frappe.db.get_value("User", b.kullanici, ["first_name", "middle_name", "last_name", "mobile_no"], as_dict=True)
    # Orta ad ekranda adla birlikte durur. Kaydedince ad alanına geçer.
    yeni = {"first_name": ad, "middle_name": "", "last_name": soyad, "mobile_no": telefon or None}
    degisen = [alan for alan, deger in yeni.items() if cstr(kayit.get(alan)) != cstr(deger)]
    if not degisen:
        return
    if telefon and frappe.db.exists("User", {"mobile_no": telefon, "name": ("!=", b.kullanici)}):
        raise _telefon_dolu()
    try:
        _yaz(b.kullanici, {**yeni, "full_name": " ".join(p for p in (ad, soyad) if p)})
    except (frappe.UniqueValidationError, frappe.DuplicateEntryError):
        frappe.clear_messages()
        raise _telefon_dolu() from None
    except frappe.TimestampMismatchError:
        frappe.clear_messages()
        raise ApiHatasi(409, "kayit-degisti", "Bilgileriniz başka bir yerde değişti. Sayfayı yenileyin. Sonra yeniden deneyin.") from None
    except frappe.ValidationError:
        # Frappe'nin iletisi iç bilgi taşıyabilir. Kişiye yalnız ne yapacağı yazılır.
        frappe.clear_messages()
        raise ApiHatasi(400, "bilgi-gecersiz", "Bilgileriniz kaydedilemedi. Adınızı ve telefonunuzu kontrol edin.") from None
    denetim_yaz(b, "hesap-guncelle", "User", b.kullanici, "Kendi ad ve telefon bilgisini değiştirdi.", degisen)


def _yaz(kullanici: str, alanlar: dict) -> None:
    """Yalnız bu alanları yazar.

    Kaydın tamamı kaydedilmez. ERPNext o sırada çalışan kaydı olmayan kişinin “Employee” rolünü siler.
    Rol profili olan kişinin rolleri de baştan yazılır. Kişi adını düzeltince rolleri değişmemelidir.
    """
    try:
        frappe.db.set_value("User", kullanici, alanlar)
    except Exception as hata:
        # Telefon alanı veritabanında tekildir. İki kişi aynı anda aynı numarayı yazabilir.
        if frappe.db.is_unique_key_violation(hata) or frappe.db.is_duplicate_entry(hata):
            raise frappe.DuplicateEntryError from None
        raise
    frappe.clear_cache(user=kullanici)
    frappe.cache.delete_key("users_for_mentions")
    # Kişinin rehberdeki kaydı da yeni adı ve telefonu taşır. Frappe bu işi kendi kaydında da böyle yapar.
    frappe.enqueue(
        "frappe.core.doctype.user.user.create_contact",
        user=frappe.get_doc("User", kullanici),
        ignore_mandatory=True,
        enqueue_after_commit=True,
    )


def _telefon_dolu() -> ApiHatasi:
    return ApiHatasi(409, "telefon-kullaniliyor", "Bu telefon başka bir hesapta kayıtlı. Başka bir numara yazın.")


def sayac_adi(kullanici: str) -> bytes:
    return frappe.cache.make_key(f"sp-parola-degistir:{kullanici}")


def _cok_deneme() -> ApiHatasi:
    return ApiHatasi(429, "cok-deneme", "Çok sayıda deneme yaptınız. On dakika bekleyin. Sonra yeniden deneyin.")


def _mevcut_parolayi_denetle(kullanici: str, password_old: str) -> None:
    """Deneme sayısı iki yerde sınırlıdır: bu ekranın sayacı ve Frappe'nin giriş kilidi."""
    sayac = sayac_adi(kullanici)
    # Üç adım birlikte çalışır. Süre arada dolarsa sayaç süresiz kalmaz.
    adim = frappe.cache.pipeline(transaction=True)
    adim.set(sayac, 0, ex=DENEME_SURESI, nx=True)
    adim.incrby(sayac, 1)
    adim.ttl(sayac)
    _, deneme, kalan = adim.execute()
    if kalan < 0:
        frappe.cache.expire(sayac, DENEME_SURESI)
    if deneme > DENEME_SINIRI:
        raise _cok_deneme()
    try:
        kilit = get_login_attempt_tracker(kullanici)
    except frappe.SecurityException:
        frappe.clear_messages()
        raise _cok_deneme() from None
    try:
        check_password(kullanici, password_old)
    except frappe.AuthenticationError:
        kilit.add_failure_attempt()
        # Yanlış deneme güvenlik kaydında görünür. Kayda parola yazılmaz. Hata yanıtı işlemi geri alır, bu yüzden kayıt şimdi kesinleşir.
        add_authentication_log("Incorrect password", kullanici, status="Failed")
        frappe.db.commit()
        raise ApiHatasi(400, "parola-yanlis", "Şu anki parolanız yanlış. Kontrol edip yeniden yazın.") from None
    # Parola doğru. Yeni parola uygun olmasa da bu bir tahmin değildir, sayaç hemen silinir.
    frappe.cache.delete(sayac)
    kilit.add_success_attempt()


def parola_degistir(b: Baglam, govde) -> bool:
    """Şu anki parolayı sorar, yenisini yazar ve öteki cihazlardaki oturumları kapatır.

    Parola değişip oturumlar kapanmazsa `False` döner. Kişi oturumları “Diğer cihazlardan çıkın” düğmesiyle kapatır.
    """
    # Frappe hata kaydına istek girdisini ve değişkenleri yazabilir. Girdi silinir, değişken adları da gizlenen adlardır.
    for alan in ("mevcut", "yeni"):
        frappe.local.form_dict.pop(alan, None)
    try:
        _parola_degistir(b, govde)
        # Parola burada kesinleşir. Sonraki adımın hatası yeni parolayı geri almaz.
        frappe.db.commit()
    except ApiHatasi:
        raise
    except Exception as hata:
        frappe.clear_messages()
        # Hatanın metni parolayı taşıyabilir. Yalnız türü yazılır.
        frappe.logger("sales_partner_core").error(f"Parola değiştirilemedi: {type(hata).__name__}")
        raise ApiHatasi(500, "sunucu-hatasi", "Parola değiştirilemedi. Biraz sonra yeniden deneyin.") from None
    try:
        digerlerini_kapat(b.kullanici)
        frappe.db.commit()
    except Exception as hata:
        frappe.db.rollback()
        frappe.clear_messages()
        frappe.logger("sales_partner_core").error(f"Parola değişti ama öteki oturumlar kapanmadı: {type(hata).__name__}")
        return False
    return True


def _parola_degistir(b: Baglam, govde) -> None:
    alanlar = govde if isinstance(govde, dict) else {}
    password_old, password_new = alanlar.get("mevcut"), alanlar.get("yeni")
    if not parola_var(b.kullanici):
        raise ApiHatasi(409, "parola-yok", "Bu hesabın parolası yok. Bu yüzden değiştirilecek parola da yok.")
    if not (isinstance(password_old, str) and password_old and isinstance(password_new, str) and password_new):
        raise ApiHatasi(400, "parola-gerekli", "Şu anki parolanızı ve yeni parolanızı yazın.")
    if len(password_new) < EN_KISA_PAROLA:
        raise ApiHatasi(400, "parola-kisa", f"Yeni parola en az {EN_KISA_PAROLA} karakter olmalı.")
    if max(len(password_new), len(password_old)) > MAX_PASSWORD_SIZE:
        raise ApiHatasi(400, "parola-uzun", f"Parola en çok {MAX_PASSWORD_SIZE} karakter olabilir.")
    _mevcut_parolayi_denetle(b.kullanici, password_old)
    if password_new == password_old:
        raise ApiHatasi(400, "parola-ayni", "Yeni parola eskisiyle aynı. Başka bir parola yazın.")
    # Kural açıksa Frappe'nin sistem ayarındaki en düşük puan geçerlidir. Kural kapalıysa yanıt boştur.
    sonuc = (kullanici_belgesi.test_password_strength(password_new) or {}).get("feedback")
    if sonuc and not sonuc.get("password_policy_validation_passed"):
        raise ApiHatasi(400, "parola-zayif", "Yeni parola kolay tahmin edilir. Daha uzun ve farklı bir parola yazın.")
    update_password(b.kullanici, password_new)
    frappe.db.set_value("User", b.kullanici, {"last_password_reset_date": today(), "reset_password_key": ""})
    denetim_yaz(b, "parola-degistir", "User", b.kullanici, "Kendi parolasını değiştirdi.")


def digerlerini_kapat(kullanici: str) -> None:
    """Bu ekran dışındaki bütün oturumları kapatır: tarayıcı oturumları, belirteçler ve anlık bildirim cihazları.

    Belirteçle gelen istek hangi tarayıcı oturumunun kendisine ait olduğunu bilmez. O yüzden hepsi kapanır.
    Bu ekran belirteciyle açık kalır.
    """
    # Tarayıcıya dönmüş ama daha kullanılmamış giriş kodu da geçersiz olur.
    frappe.db.set_value("OAuth Authorization Code", {"user": kullanici, "validity": "Valid"}, "validity", "Invalid")
    suzgec = {"user": kullanici, "status": "Active", "name": ("!=", istek_belirteci() or "")}
    frappe.db.set_value(BELIRTEC_TABLOSU, suzgec, "status", "Revoked")
    anlik_bildirim.hesap_kapandi(kullanici)
    clear_sessions(user=kullanici, keep_current=True, force=True)
