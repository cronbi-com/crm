"""Şirket posta kutusu: kullanıcı kutusunu adresi ve parolasıyla bağlar. CRM kutuya düşen müşteri yanıtını okur.

İki kutu vardır:
- `kisisel`: kullanıcının kendi kutusu. E-posta yalnız kullanıcının görebildiği kaydın geçmişine yazılır.
- `ortak`: projenin ortak kutusu. Örneğin destek@ornek.com. Kutuyu işletme sahibi bağlar.

Kutu Frappe'nin `Email Account` kaydıdır. `sp_kutu` alanı doluysa kayıt bu modülündür.
Sunucunun adı kullanıcıdan gelmez. Ad, adresin alan adından ve yöneticinin listesinden gelir: `posta_sunucusu.py`.

Parola kuralları:
- Uç, parolayla giriş yapmadan hiçbir şey yazmaz.
- Parola yalnız Frappe'nin şifreli `Password` alanında durur. Yanıta, günlüğe, hata ve denetim kaydına girmez.
- Parolayı taşıyan değişkenin adı `password` olur. Frappe hata kaydında bu adı maskeler.

Çekme: Frappe'nin var olan `email_account.pull` işi kutuyu sıraya koyar ve `Email Account.receive` işlevini çağırır.
`cekmeyi_bagla` o işlevi sarar. `sp_kutu` dolu kayıtta bu modülün `cek` işlevi çalışır, öteki kayıtlarda Frappe'nin işlevi.
Frappe'nin kendi okuması bu iş için uygun değildir:
- "UNSEEN" yolu e-postayı okundu yapar. Kullanıcı telefonunda yeni e-postayı okunmuş görür.
- "ALL" yolu ilk okumada kutudaki eski 100 e-postayı da indirir.
- İki yol da işleyemediği e-postanın tamamını hata tablosuna yazar.
Sınıf `override_doctype_class` ile değiştirilmez. Helpdesk aynı kancayı kullanır ve Frappe 15 yalnız son kancayı seçer.
"""

import email
import functools
import hashlib

import frappe
from frappe.email.receive import InboundMail, SentEmailInInboxError
from frappe.model.base_document import get_controller
from rq.timeouts import JobTimeoutException

from sales_partner_core.baglam import ApiHatasi, Baglam, ayni_anda_yazmaya_izin_ver
from sales_partner_core.crm import baglanti, denetim, gelen_eposta, posta_sunucusu
from sales_partner_core.crm.depo import simdi
from sales_partner_core.crm.destek import sistem_kimligi
from sales_partner_core.crm.eposta import ayar_belgesi, metin, nesne
from sales_partner_core.crm.posta_sunucusu import GirisReddedildi, SunucuyaUlasilamadi
from sales_partner_core.crm.sabitler import SIRKET_KUTULARI
from sales_partner_core.crm.yetki import izin_gerekli, izinler

TABLO = "Email Account"
TEMIZLIK_NOKTASI = "sp_kutu_temizligi"
KLASOR_TABLOSU = "IMAP Folder"
CEKME_ISI = "frappe.email.doctype.email_account.email_account.pull_from_email_account"
CEKME_KANCASI = "sales_partner_core.crm.posta_kutusu.cekmeyi_bagla"
SAKLAMA_KANCASI = "sales_partner_core.crm.gelen_eposta.iletisim_eklenecek"
SARILDI = "_sp_posta_kutusu"
GERI_ALMA_NOKTASI = "sp_posta_kutusu"
# Bir çekmede okunan en çok e-posta. Kalan e-posta sonraki çekmede okunur.
CEKME_SINIRI = 50
KILIT_SURESI = 600
DENEME_SINIRI = 5
# Bir adrese herkesin yapabildiği toplam deneme. Kişi sınırından büyüktür: tek kişi başkasının adresini kilitleyemez.
ADRES_DENEME_SINIRI = 10
DENEME_SURESI = 600
PAROLA_EN_UZUN = 256

HATA_CUMLELERI = {
    "parola": "Posta kutusu parolayı kabul etmiyor. Yeni parolanızı yazın ve kutuyu yeniden bağlayın.",
    "sunucu": "Yöneticiniz posta sunucusunu değiştirdi. Parolanızı yazın ve kutuyu yeniden bağlayın.",
}
KURULMADI = "Yöneticiniz şirket e-postasını henüz kurmadı."
YONETICI_KURMADI = "Önce posta sunucunuzu “E-posta ayarları” ekranında yazın."
KANCA_EKSIK = "Posta kutusu bu sunucuda henüz kurulmadı. Sistem yöneticinize haber verin."


# --- Durum ---------------------------------------------------------------------------


def _hazir() -> bool:
    """Alanlar ve kancalar bu sitede kurulu mu? Biri eksikse kutu yanlış okunur, bu yüzden bağlantı açılmaz."""
    return (
        frappe.get_meta(TABLO).has_field("sp_kutu")
        and CEKME_KANCASI in frappe.get_hooks("before_job")
        and SAKLAMA_KANCASI in frappe.get_hooks("doc_events").get("Communication", {}).get("before_insert", [])
    )


def izinli_sunucular(proje: str | None) -> dict[str, str]:
    """Projenin izin verdiği posta sunucuları: `alan adı -> sunucu`. Hatalı satır listeye girmez."""
    if not _hazir():
        return {}
    return posta_sunucusu.listeyi_coz(ayar_belgesi(proje).get("posta_sunuculari"))[0]


def _suzgec(b: Baglam, tur: str) -> dict:
    """Kutunun sahibi oturumdan gelir. İstekten kullanıcı ya da proje okunmaz."""
    return {"sp_kutu": tur, **({"sp_proje": b.proje} if tur == "ortak" else {"connected_user": b.kullanici})}


def _kayit(b: Baglam, tur: str):
    """Bağlı ya da hata durumundaki kutu. Kaldırılmış kutu dönmez."""
    # Sistem işi: kullanıcının `Email Account` tablosunda izni yoktur. Süzgeç oturumdaki kullanıcıyı ya da projeyi taşır.
    satirlar = frappe.get_all(
        TABLO,
        filters=_suzgec(b, tur),
        fields=["name", "email_id", "enable_incoming", "sp_hata", "sp_son_esitleme"],
        order_by="modified desc",
    )
    return next((s for s in satirlar if s.enable_incoming or s.sp_hata), None)


def _satir(b: Baglam, tur: str, sunucular: dict[str, str]) -> dict:
    kayit = _kayit(b, tur) if _hazir() else None
    if kayit and kayit.sp_hata:
        durum, cumle = "hata", HATA_CUMLELERI.get(kayit.sp_hata, HATA_CUMLELERI["parola"])
    elif kayit:
        durum, cumle = "bagli", "Müşteri yanıtları kaydın geçmişine yazılır."
    elif not sunucular:
        durum, cumle = "kurulmadi", KURULMADI
        if izinler(b)["ayar_yonetebilir"]:
            cumle = YONETICI_KURMADI if _hazir() else KANCA_EKSIK
    else:
        durum, cumle = "bagli-degil", "Bağlı posta kutusu yok."
    oneri = None
    if tur == "kisisel":
        eposta = (frappe.db.get_value("User", b.kullanici, "email") or "").strip().lower()
        oneri = eposta if posta_sunucusu.adresin_alani(eposta) in sunucular else None
    return {
        "tur": tur,
        "durum": durum,
        "cumle": cumle,
        "adres": kayit.email_id if kayit else None,
        "onerilen_adres": oneri,
        "son_esitleme": baglanti.zaman_metni(kayit.sp_son_esitleme) if kayit else None,
        "esitleme_cumlesi": baglanti.esitleme_cumlesi(kayit.sp_son_esitleme) if kayit else None,
    }


def durumlar(b: Baglam) -> dict:
    """Kullanıcının kutusu. Ayarları yönetebilen kullanıcı projenin ortak kutusunu da görür."""
    sunucular = izinli_sunucular(b.proje)
    turler = ["kisisel", *(["ortak"] if izinler(b)["ayar_yonetebilir"] else [])]
    return {"kutular": [_satir(b, tur, sunucular) for tur in turler], "alan_adlari": sorted(sunucular)}


def _izin(b: Baglam, tur: str) -> None:
    if tur == "ortak":
        izin_gerekli(b, "ayar_yonetebilir")


# --- Bağlama -------------------------------------------------------------------------


def _hatali(mesaj: str) -> ApiHatasi:
    return ApiHatasi(400, "alan-gecersiz", mesaj)


def _parolayi_al(govde: dict) -> str:
    """Parolayı istekten çıkarır. Böylece sonraki bir hatanın kaydı istek gövdesinde parolayı bulamaz."""
    password = govde.pop("parola", None)
    for kap in (frappe.local.form_dict, (frappe.local.form_dict or {}).get("govde")):
        if isinstance(kap, dict):
            kap.pop("parola", None)
    if not isinstance(password, str) or not password:
        raise _hatali("Parolanızı yazın.")
    if len(password) > PAROLA_EN_UZUN or not password.isprintable():
        raise _hatali("Parolayı yeniden yazın. Parolada geçersiz bir karakter var.")
    return password


def _denemeyi_say(kullanici: str, adres: str) -> None:
    """Parola denemesini kişiye ve adrese göre sınırlar. Başarılı deneme de sayılır, sayaç yalnız süreyle sıfırlanır.

    Adres sayacı, birkaç kişinin aynı adresin parolasını sırayla denemesini durdurur. Adres sayacın adına açık yazılmaz.
    """
    onbellek = frappe.cache
    adres_ozeti = hashlib.sha256(adres.encode()).hexdigest()
    for ad, sinir in ((kullanici, DENEME_SINIRI), (f"adres:{adres_ozeti}", ADRES_DENEME_SINIRI)):
        anahtar = onbellek.make_key(f"sp_posta_kutusu:deneme:{ad}")
        onbellek.set(anahtar, 0, ex=DENEME_SURESI, nx=True)
        if onbellek.incrby(anahtar, 1) > sinir:
            raise ApiHatasi(429, "cok-deneme", "Çok fazla deneme yaptınız. 10 dakika sonra yeniden deneyin.")


def _adresin_kaydi(b: Baglam, tur: str, adres: str) -> str | None:
    """Bu adres için yeniden kullanılacak kayıt. Adres başka bir hesaptaysa 409 döner ve o hesaba dokunulmaz."""
    bulunan = None
    tek = frappe.get_meta(TABLO).get_field("email_id").unique
    alanlar = ["name", "sp_kutu", "sp_proje", "connected_user", "enable_incoming", "sp_hata"]
    for s in frappe.get_all(TABLO, filters={"email_id": adres}, fields=alanlar):
        if s.sp_kutu:
            kendi = all(s.get(ad) == deger for ad, deger in _suzgec(b, tur).items())
            kapali = not s.enable_incoming and not s.sp_hata
            if kendi or (kapali and s.sp_proje == b.proje):
                bulunan = s.name
                continue
        elif not tek and not s.enable_incoming:
            # Frappe 16 aynı adresi gönderim ve okuma için iki ayrı kayıtta tutabilir. Frappe 15 tutamaz.
            continue
        raise ApiHatasi(409, "adres-kullaniliyor", "Bu adres başka bir e-posta hesabında kayıtlı. Yöneticinize haber verin.")
    return bulunan


def bagla(b: Baglam, tur: str, govde=None) -> dict:
    """Kutuya parolayla giriş yapar. Giriş başarılıysa kutuyu kaydeder. Giriş başarısızsa hiçbir şey yazmaz."""
    govde = nesne(govde)
    password = _parolayi_al(govde)
    _izin(b, tur)
    adres = metin(govde.get("adres")).lower()
    alan = posta_sunucusu.adresin_alani(adres)
    if not alan:
        raise _hatali("Geçerli bir e-posta adresi yazın.")
    sunucular = izinli_sunucular(b.proje)
    if not sunucular:
        raise ApiHatasi(409, "baglanti-kurulmadi", KURULMADI)
    if alan not in sunucular:
        raise _hatali(f"“{alan}” adresleri bağlanamaz. Yöneticiniz bu alan adına izin vermedi.")
    kayit = _adresin_kaydi(b, tur, adres)
    _denemeyi_say(b.kullanici, adres)
    try:
        with posta_sunucusu.kutu(sunucular[alan], adres, password) as kutu:
            gecerlilik, siradaki = kutu.gecerlilik, kutu.siradaki
    except GirisReddedildi:
        raise ApiHatasi(400, "giris-reddedildi", "Adres ya da parola yanlış. İkisini denetleyin ve yeniden deneyin.") from None
    except SunucuyaUlasilamadi:
        raise ApiHatasi(409, "sunucuya-ulasilamadi", "Posta sunucusuna ulaşılamadı. Biraz sonra yeniden deneyin.") from None
    eski = _kayit(b, tur)
    if eski and eski.name != kayit:
        _kapat(eski.name)
    try:
        _kaydet(b, tur, kayit, adres, sunucular[alan], password, gecerlilik, siradaki)
    except Exception as hata:
        # Bilerek geniş yakalama: Frappe'nin genel hata kaydı yerel değişkenleri de yazar. Ayrıntı burada durur.
        frappe.db.rollback()
        frappe.log_error(title="Posta kutusu kaydedilemedi", message=f"Tür: {tur}\nHata türü: {type(hata).__name__}")
        # Uç hata dönünce işlem geri alınır. Hata kaydı bu yüzden burada kesinleşir.
        frappe.db.commit()
        raise ApiHatasi(409, "kutu-kaydedilemedi", "Posta kutusu kaydedilemedi. Biraz sonra yeniden deneyin.") from None
    denetim.denetim_yaz(b, "ayar", _denetim_cumlesi(tur, adres, "bağladı"))
    return _satir(b, tur, sunucular)


def _denetim_cumlesi(tur: str, adres: str, is_: str) -> str:
    return f"“{adres}” ortak posta kutusunu {is_}." if tur == "ortak" else f"şirket posta kutusunu {is_}."


def _kaydet(b: Baglam, tur: str, kayit: str | None, adres: str, sunucu: str, password: str, gecerlilik: int, siradaki: int) -> None:
    belge = frappe.get_doc(TABLO, kayit) if kayit else frappe.new_doc(TABLO)
    if not kayit:
        belge.email_account_name = f"{SIRKET_KUTULARI[tur]} {adres}"
    elif belge.sp_hata and belge.imap_folder and str(belge.imap_folder[0].uidvalidity) == str(gecerlilik):
        # Parola değiştiği için duran kutu kaldığı yerden sürer. Arada gelen yanıt kaybolmaz.
        siradaki = min(int(belge.imap_folder[0].uidnext or siradaki), siradaki)
    belge.update(
        {
            "email_id": adres,
            "auth_method": "Basic",
            "password": password,
            "awaiting_password": 0,
            "service": "",
            "domain": None,
            "login_id_is_different": 0,
            "connected_app": None,
            "connected_user": b.kullanici if tur == "kisisel" else None,
            "enable_incoming": 1,
            "default_incoming": 0,
            "enable_outgoing": 0,
            "use_imap": 1,
            "use_ssl": 1,
            "use_starttls": 0,
            "validate_ssl_certificate": 1,
            "email_server": sunucu,
            "incoming_port": posta_sunucusu.KAPI,
            # Kutuyu bu modül okur. Frappe'nin kendi okuması bir gün devreye girse bile "ALL" yolu kutuyu salt okunur açar.
            # "UNSEEN" yolu e-postaları okundu yapar. O yüzden seçilmez.
            "email_sync_option": "ALL",
            "append_to": None,
            # Müşteri kaydını CRM uçları açar. Gelen e-posta kendiliğinden kişi ya da aday açmaz.
            "create_contact": 0,
            "enable_auto_reply": 0,
            "notify_if_unreplied": 0,
            "sp_kutu": tur,
            "sp_hata": None,
            "sp_son_esitleme": simdi(),
            "sp_proje": b.proje,
        }
    )
    belge.set("imap_folder", [{"folder_name": posta_sunucusu.KLASOR, "uidvalidity": str(gecerlilik), "uidnext": str(siradaki)}])
    # Frappe kaydederken sunucuya kendisi de bağlanır. O bağlantı adresi denetlemez. Giriş yukarıda denendi, bu yüzden atlanır.
    belge.flags.ignore_validate = True
    # Kullanıcının bu tabloda izni yoktur. Yetkiyi bu uç verir: kutu kullanıcının ya da projesinindir ve giriş denenmiştir.
    with sistem_kimligi():
        belge.save(ignore_permissions=True)
    frappe.clear_messages()


# --- Kaldırma ve şimdi denetleme -------------------------------------------------------


def _parolayi_sil(kayit: str) -> None:
    from frappe.utils.password import remove_encrypted_password

    remove_encrypted_password(TABLO, kayit, "password")
    frappe.db.set_value(TABLO, kayit, {"enable_incoming": 0, "password": None, "sp_hata": None, "sp_son_esitleme": None})


def _kapat(kayit: str) -> None:
    """Kutuyu kapatır ve parolayı siler. Kayda yazılmış eski e-postalar yerinde kalır."""
    from frappe.email.doctype.email_account.email_account import remove_user_email_inbox

    _parolayi_sil(kayit)
    # Kapalı kutunun e-postaları Frappe ekranındaki posta kutusunda da listelenmez.
    with sistem_kimligi():
        remove_user_email_inbox(kayit)


def _kapali_hesaplari_temizle(kullanici: str | None) -> None:
    # Sistem işi: süzgeç kişisel kutulardır. Projenin ortak kutusu hiçbir zaman seçilmez.
    suzgec = {"sp_kutu": "kisisel", "connected_user": kullanici or ("is", "set")}
    for k in frappe.get_all(TABLO, filters=suzgec, fields=["name", "connected_user", "enable_incoming", "password"]):
        if not (k.enable_incoming or k.password):
            continue
        if not kullanici and frappe.db.get_value("User", k.connected_user, "enabled"):
            continue
        _parolayi_sil(k.name)
        # `_kapat` burada kullanılmaz: o yol `User` kaydını yeniden kaydeder. Şu anda kaydedilen kayıt eskimiş olurdu.
        frappe.db.delete("User Email", {"email_account": k.name})


def kapali_hesaplari_temizle(kullanici: str | None = None) -> None:
    """Hesabı kapanan ya da silinen kullanıcının kendi kutusunu kapatır ve parolasını siler.

    `kullanici` verilirse yalnız onun kutusuna bakılır. Hesabın kapandığını çağıran bilir.
    Verilmezse bütün kişisel kutulara bakılır. Göç bu yolu kullanır ve önceden kalan parolaları siler.
    Hata çağıran işi durdurmaz: temizlik geri alınır ve hata kaydı yazılır. Kalan parolayı sonraki göç siler.
    """
    if not frappe.db.has_column(TABLO, "sp_kutu"):
        return
    frappe.db.savepoint(TEMIZLIK_NOKTASI)
    try:
        _kapali_hesaplari_temizle(kullanici)
    except JobTimeoutException:
        raise
    except Exception:  # noqa: BLE001 - kullanıcı kaydı ve göç durmamalıdır
        # Veritabanı kilitlenip bütün işlemi geri aldıysa bu satır hata verir. O durumda çağıran da durmalıdır.
        frappe.db.rollback(save_point=TEMIZLIK_NOKTASI)
        frappe.log_error(title="Kapalı hesabın posta kutusu temizlenemedi")


def kullanici_degisti(doc, method=None) -> None:
    """`User` kaydının `on_update` ve `on_trash` kancası. Hesap kapanınca ve silinince kişisel kutuyu kapatır.

    Hesap ekrandan da Frappe masaüstünden de kapansa kanca çalışır. Projenin ortak kutusu açık kalır.
    Hesap yeniden açılırsa kullanıcı kutusunu parolasıyla yeniden bağlar.
    """
    if method == "on_trash" or not doc.enabled:
        kapali_hesaplari_temizle(doc.name)


def kaldir(b: Baglam, tur: str) -> dict:
    """Bağlantıyı kaldırır. Kutu zaten bağlı değilse uç yine başarılı döner."""
    _izin(b, tur)
    kayit = _kayit(b, tur) if _hazir() else None
    if kayit:
        _kapat(kayit.name)
        denetim.denetim_yaz(b, "ayar", _denetim_cumlesi(tur, kayit.email_id, "kaldırdı"))
    return _satir(b, tur, izinli_sunucular(b.proje))


def esitle(b: Baglam, tur: str) -> dict:
    """Kutuyu şimdi denetler. İş arka planda çalışır. İşi Frappe'nin kendi çekme işlevi yapar."""
    _izin(b, tur)
    satir = _satir(b, tur, izinli_sunucular(b.proje))
    if satir["durum"] == "hata":
        raise ApiHatasi(409, "baglanti-hatali", satir["cumle"])
    if satir["durum"] != "bagli":
        raise ApiHatasi(409, "baglanti-yok", "Bağlı posta kutusu yok. Önce kutunuzu bağlayın.")
    ad = _kayit(b, tur).name
    # Aynı kimlikli iş sıradaysa ikinci iş eklenmez. Frappe'nin zamanlayıcısı ise sıradaki işi `job_name` ile arar.
    kimlik = f"pull_from_email_account|{ad}"
    frappe.enqueue(
        CEKME_ISI,
        queue="short",
        job_name=kimlik,
        job_id=kimlik,
        deduplicate=True,
        enqueue_after_commit=True,
        email_account=ad,
    )
    return satir


# --- Çekme ---------------------------------------------------------------------------


def cekmeyi_bagla(**_) -> None:
    """`before_job` ve `before_request` kancası. `Email Account` işlevlerini bir kez sarar. Kanca hata vermez.

    `receive` şirket kutusunu bu modüle okutur. `get_inbound_mails` bağlı Gmail ve Outlook kutusunda göndereni düzeltir.
    """
    try:
        sinif = get_controller(TABLO)
        frappe_oku, frappe_getir = sinif.receive, sinif.get_inbound_mails
        if getattr(frappe_oku, SARILDI, False):
            return

        @functools.wraps(frappe_oku)
        def receive(self, *girdiler, **adli):
            return cek(self) if self.get("sp_kutu") else frappe_oku(self, *girdiler, **adli)

        @functools.wraps(frappe_getir)
        def get_inbound_mails(self, *girdiler, **adli):
            return _gonderenleri_duzelt(self, frappe_getir(self, *girdiler, **adli))

        setattr(receive, SARILDI, True)
        sinif.receive, sinif.get_inbound_mails = receive, get_inbound_mails
    except Exception:  # noqa: BLE001 - kanca her işte çalışır, işi durdurmamalıdır
        frappe.logger("sales_partner_core").exception("Posta kutusu okuma işlevi bağlanamadı.")


def _gonderen_from_satirindan(posta) -> None:
    """Göndereni yalnız `From` satırından yazar.

    Frappe `Reply-To` ve `X-Original-From` satırlarını öne alır. O satırları gönderen istediği gibi doldurur.
    Aksi hâlde bir yabancı, müşterinin adresini `Reply-To` satırına yazıp kaydın geçmişine yanıt düşürürdü.
    """
    gonderen = posta.decode_email(posta.mail["From"]) or ""
    ad, adres = frappe.utils.parse_addr(gonderen)
    posta.from_email, posta.from_real_name = (adres or "").lower() or None, ad


def _gonderenleri_duzelt(hesap, postalar: list) -> list:
    """Bağlı Gmail ve Outlook kutusunu Frappe okur. Gönderen, e-posta kayda dönüşmeden önce düzeltilir. Hata vermez."""
    try:
        if postalar and gelen_eposta.bagli_kutu(frappe._dict(email_account=hesap.name)):
            for posta in postalar:
                _gonderen_from_satirindan(posta)
    except JobTimeoutException:
        raise
    except Exception:  # noqa: BLE001 - bu adım başka hesabın e-postasını engellememelidir
        frappe.logger("sales_partner_core").exception("E-postaların göndereni düzeltilemedi. Hesap: %s", hesap.name)
    return postalar


def _hala_bagli(kayit: str, klasor: str, kilitle: bool = False) -> bool:
    """Kutu, okumanın başladığı bağlantıyla hâlâ açık mı?

    `_kaydet` her bağlamada yeni klasör satırı yazar. Satır yoksa kullanıcı kutuyu yeniden bağlamıştır.
    `kilitle` hesabın satırını kilitler. Sonuç yazılırken kullanılır: aynı anda süren bağlama ile yarış olmaz.
    """
    # Yeni işlem başlar. Aksi hâlde veritabanı, okumanın başındaki eski değerleri gösterirdi.
    frappe.db.commit()
    s = frappe.db.get_value(TABLO, kayit, ["enable_incoming", "sp_hata"], as_dict=True, for_update=kilitle)
    return bool(s and s.enable_incoming and not s.sp_hata and frappe.db.exists(KLASOR_TABLOSU, klasor))


def _sonucu_yaz(kayit: str, klasor: str, degerler: dict) -> None:
    """Okumanın sonucunu yazar. Kutu kaldırıldıysa ya da yeniden bağlandıysa eski okuma hiçbir şey yazmaz."""
    if _hala_bagli(kayit, klasor, kilitle=True):
        frappe.db.set_value(TABLO, kayit, degerler, update_modified="sp_hata" in degerler)
    frappe.db.commit()


def _hata_durumu(kayit: str, klasor: str, neden: str) -> None:
    """Kutuyu hata durumuna alır. Kullanıcı yeniden bağlayana kadar yeni giriş denenmez, hesap kilitlenmez."""
    _sonucu_yaz(kayit, klasor, {"sp_hata": neden, "enable_incoming": 0})


def cek(hesap) -> None:
    """Kutuya bağlandıktan sonra gelen e-postaları okur. `Email Account.receive` yerine çalışır.

    Tek hatası işin süre sınırıdır. Yarım kalan e-posta geri alınır ve sonraki çekmede yeniden okunur.
    """
    ayni_anda_yazmaya_izin_ver()
    kilit = frappe.cache.make_key(f"sp_posta_kutusu:cekme:{hesap.name}")
    if not frappe.cache.set(kilit, 1, ex=KILIT_SURESI, nx=True):
        return
    sure_doldu = False
    try:
        # "Şimdi denetleyin" işi düğmeye basan kullanıcıyla çalışır. O kullanıcı e-postayı ve ekini Frappe'de kaydedemez.
        # Zamanlayıcının işi zaten sistem kimliğiyle çalışır. E-postanın hangi kayda yazılacağını kutunun sahibi belirler.
        with sistem_kimligi():
            _cek(hesap)
    except JobTimeoutException:
        sure_doldu = True
    finally:
        frappe.cache.delete(kilit)
    if sure_doldu:
        # Hata burada yeniden kurulur. İlk hatanın izi e-postanın içeriğini taşıyan değişkenlere uzanır.
        raise JobTimeoutException("Posta kutusunun okunması süre sınırına takıldı.")


def _cek(hesap) -> None:
    # Kilidi bırakan işin yazdıkları görünsün diye veritabanı yeniden okunur.
    frappe.db.commit()
    alanlar = ["enable_incoming", "sp_hata", "email_id", "email_server", "sp_proje", "sp_kutu", "connected_user"]
    s = frappe.db.get_value(TABLO, hesap.name, alanlar, as_dict=True)
    if not s:
        return
    if s.connected_user and not frappe.db.get_value("User", s.connected_user, "enabled"):
        # Hesap kanca çalışmadan kapandıysa parola burada silinir.
        if s.sp_kutu == "kisisel":
            kapali_hesaplari_temizle(s.connected_user)
            frappe.db.commit()
        return
    if not s.enable_incoming or s.sp_hata:
        return
    klasor = frappe.db.get_value(KLASOR_TABLOSU, {"parent": hesap.name, "parenttype": TABLO}, ["name", "uidvalidity", "uidnext"], as_dict=True)
    if not klasor:
        return
    sunucu = izinli_sunucular(s.sp_proje).get(posta_sunucusu.adresin_alani(s.email_id))
    if not sunucu or sunucu != s.email_server:
        # Yönetici satırı sildi ya da değiştirdi. Saklı parola yeni sunucuya kendiliğinden gönderilmez.
        return _hata_durumu(hesap.name, klasor.name, "sunucu")
    password = hesap.get_password("password", raise_exception=False)
    if not password:
        return _hata_durumu(hesap.name, klasor.name, "parola")
    try:
        with posta_sunucusu.kutu(sunucu, s.email_id, password) as kutu:
            _yenileri_isle(hesap, kutu, klasor)
    except GirisReddedildi:
        return _hata_durumu(hesap.name, klasor.name, "parola")
    except SunucuyaUlasilamadi:
        # Kesinti geçicidir. Sonraki çekme kaldığı yerden sürer. Ekrandaki son eşitleme zamanı eski kalır.
        frappe.logger("sales_partner_core").warning("Posta sunucusuna ulaşılamadı. Hesap: %s", hesap.name)
        return
    _sonucu_yaz(hesap.name, klasor.name, {"sp_son_esitleme": simdi()})


def _yenileri_isle(hesap, kutu, klasor) -> None:
    def yeri_yaz(siradaki: int) -> None:
        degerler = {"uidvalidity": str(kutu.gecerlilik), "uidnext": str(siradaki)}
        frappe.db.set_value(KLASOR_TABLOSU, klasor.name, degerler, update_modified=False)
        frappe.db.commit()

    if str(klasor.uidvalidity) != str(kutu.gecerlilik) or not (klasor.uidnext or "").isdigit():
        # Sunucu e-postaları yeniden numaralandırdı. Eski numaralar geçersizdir. Eski e-postalar okunmaz, buradan sürülür.
        return yeri_yaz(kutu.siradaki)
    for numara in kutu.yeniler(int(klasor.uidnext), CEKME_SINIRI):
        # Kullanıcı kutuyu okuma sürerken kaldırabilir. Kaldırılan kutudan bir e-posta daha okunmaz.
        if not _hala_bagli(hesap.name, klasor.name) or not _birini_isle(hesap, kutu, numara):
            return
        yeri_yaz(numara + 1)


def _birini_isle(hesap, kutu, numara: int) -> bool:
    """Bir e-postayı işler. Önce yalnız başlığı okur. E-postanın bir kaydı yoksa içeriği hiç indirmez.

    `False` dönerse çekme durur ve e-posta sonraki çekmede yeniden okunur.
    """
    frappe.db.savepoint(GERI_ALMA_NOKTASI)
    try:
        baslik = kutu.baslik(numara)
        if baslik and _ilgili(hesap, baslik, numara):
            ham = kutu.ileti(numara)
            if ham:
                posta = _posta(ham, hesap, numara)
                if len(ham) >= posta_sunucusu.ILETI_SINIRI:
                    # E-postanın sonu okunmadı. Yarım ek saklanmaz.
                    posta.attachments = []
                posta.process()
    except SunucuyaUlasilamadi:
        _geri_al()
        raise
    except SentEmailInInboxError:
        _geri_al()
    except JobTimeoutException:
        # E-posta bozuk değildir, işin süresi doldu. Numara ilerlemez.
        frappe.db.rollback()
        raise
    except Exception as hata:  # noqa: BLE001 - bozuk bir e-posta kutuyu durdurmamalıdır
        if gelen_eposta.gecici_mi(hata):
            frappe.db.rollback()
            return False
        _geri_al()
        # E-postanın içeriği, göndereni ve hatanın izi yazılmaz.
        ayrinti = f"Hesap: {hesap.name}\nE-posta numarası: {numara}\nHata türü: {type(hata).__name__}"
        frappe.log_error(title="Posta kutusundaki bir e-posta okunamadı", message=ayrinti)
    return True


def _geri_al() -> None:
    try:
        frappe.db.rollback(save_point=GERI_ALMA_NOKTASI)
    except Exception:  # noqa: BLE001 - nokta silinmiş olabilir
        frappe.db.rollback()


def _makine_epostasi(ileti) -> bool:
    """Teslim edilemedi bildirimi ve otomatik liste e-postası müşteri yanıtı değildir. Tatil yanıtı bu kurala girmez."""
    otomatik = str(ileti.get("Auto-Submitted") or "no").split(";")[0].strip().lower()
    return str(ileti.get("Return-Path") or "").strip() == "<>" or otomatik not in ("no", "auto-replied")


def _posta(ham: bytes, hesap, numara: int) -> InboundMail:
    posta = InboundMail(ham, hesap, str(numara))
    _gonderen_from_satirindan(posta)
    return posta


def _ilgili(hesap, baslik: bytes, numara: int) -> bool:
    """E-posta kutunun kapsamındaki bir kaydın mı? Kural `Communication` kancasındaki kuralla aynı işlevdir."""
    ileti = email.message_from_bytes(baslik)
    # Frappe göndereni okuyamazsa e-postanın tamamını hata kaydına yazar. Frappe üç satıra da bakar.
    satirlar = [str(ileti.get("From") or ""), *(str(ileti.get(ad) or "@") for ad in ("X-Original-From", "Reply-To"))]
    if any("@" not in satir for satir in satirlar) or _makine_epostasi(ileti):
        return False
    posta = _posta(baslik, hesap, numara)
    kayit = posta.reference_document()
    belge = frappe.get_doc(
        {
            **posta.as_dict(),
            "doctype": "Communication",
            "communication_type": "Communication",
            "reference_doctype": kayit.doctype if kayit else None,
            "reference_name": kayit.name if kayit else None,
        }
    )
    return gelen_eposta.saklanmali(belge, gelen_eposta.cozumle(belge, gelen_eposta.bagli_kutu(belge)))
