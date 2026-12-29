"""Müşterinin e-posta yanıtı: kaydın geçmişine olay yazar ve satış temsilcisine haber verir.

Gelen e-posta Frappe'nin `Communication` kaydıdır. Kaydı Frappe'nin e-posta hesabı ("Email Account") açar.
Bu modül `Communication` kaydının `after_insert` kancasıdır. Kanca, kayıt eklenince Frappe'nin çağırdığı koddur.

E-postanın kaydı iki adımda bulunur:
1. Frappe'nin kendi bağı: `reference_doctype` ve `reference_name`. Frappe bu alanları yanıtlanan e-postadan doldurur.
2. Gönderenin adresi: adayın ya da kişinin e-posta adresi. Bu adım proje kapsamında yapılır.

Proje kapsamı e-postanın alıcılarından gelir. Alıcı bir kullanıcıysa onun projesi kapsamdır.
E-posta hesabına bağlı kullanıcı da alıcı sayılır. Alıcı bilinmiyorsa adres tek projede kayıtlı olmalıdır.
Adres iki projede kayıtlıysa hiçbir şey yazılmaz. Böylece bir projenin e-postası öteki projeye haber olmaz.

Bağlı posta kutusu (`baglanti.py`): e-posta kullanıcının bağladığı Gmail ya da Outlook kutusundan düştüyse
olaya e-postanın yönü, kutusu, göndereni ve kısa alıntısı da yazılır. Sözleşmedeki `CrmHareket.eposta` alanı budur.
Kutunun sahibinin gönderdiği e-posta da geçmişe yazılır. Bunun için kutunun gönderilenler klasörü okunmalıdır.
Alıntı düz metindir ve en çok 200 harftir. İletinin tam metni bu uygulamanın tablosuna yazılmaz.

Şirket posta kutusu (`posta_kutusu.py`) da bağlı kutudur. Kişisel kutunun kapsamı sahibinin gördüğü kayıtlardır.
Ortak kutunun kapsamı projenin kayıtlarıdır.

Gizlilik: bağlı kutudan okunan e-postanın bir kaydı yoksa e-posta hiç saklanmaz. Denetim `before_insert` kancasındadır.
Kaydı olan e-posta o kayda bağlanır. Böylece Frappe'nin okuma izni de kaydın iznini izler.

Yazılanlar:
- `SP CRM Hareket`: kaydın geçmişinde "eposta" olayı. `ek` alanı `yanit:<Communication adı>` olur.
- `SP CRM Bildirim`: kaydın satış temsilcisine `musteri-yaniti` bildirimi. Cümle: "… adlı müşteri e-postanızı yanıtladı."
- Destek talebinde bildirim talebin sorumlusuna yazılır. Cümle ön yüzün örnek API'sindeki cümledir:
  "Müşteri “<konu>” talebine yanıt yazdı." Talep yeniden açılır.

Her e-posta bir kez işlenir. Tekrarı olayın `ek` alanı ve bildirimin `kaynak` alanı önler.
Kanca e-posta alımını hiçbir zaman durdurmaz. Hata olursa yazdığını geri alır ve hata kaydı açar.
"""

import contextlib
import json

import frappe
from frappe.email.receive import SentEmailInInboxError
from rq.timeouts import JobTimeoutException

from sales_partner_core.baglam import PERSONEL, ApiHatasi
from sales_partner_core.crm import aday_durumu, baglanti, bildirim, eposta
from sales_partner_core.crm.depo import bugun
from sales_partner_core.crm.kayitlar import kaydi_kilitle
from sales_partner_core.crm.sabitler import KAYIT_TURLERI, OKUMA_SINIRI, SIRKET_KUTULARI
from sales_partner_core.crm.yetki import varsayilan_proje

BILDIRIM_TURU = "musteri-yaniti"
# Olayın `ek` alanındaki önek. `kayitlar.hareket_cumlesi` cümleyi bu önekle seçer.
YANIT_EKI = "yanit"
# Bağlı kutudan gönderilen e-postanın olayı bu önekle yazılır.
GIDEN_EKI = "giden"
ALINTI_EN_UZUN = 200
TALEP = "HD Ticket"
GERI_ALMA_NOKTASI = "sp_gelen_eposta"
OZET_EN_UZUN = 140
# Bu hatalar e-postanın kusuru değildir. E-posta hiçbir kutuda atlanmaz, sonraki çekmede yeniden okunur.
GECICI_HATALAR = (frappe.QueryDeadlockError, frappe.QueryTimeoutError)
# Talep açıldıktan sonraki bu kadar saniye içinde gelen e-posta, talebi açan ilk e-posta sayılır.
ILK_EPOSTA_SURESI = 60
# Kaydın satış temsilcisini ve müşterinin adını taşıyan alanlar.
SAHIP_ALANLARI = {"CRM Lead": ("lead_owner",), "CRM Deal": ("deal_owner",), "Contact": ("sp_sahip", "owner")}
AD_ALANLARI = {"CRM Lead": ("lead_name",), "CRM Deal": (), "Contact": ("full_name",)}


def iletisim_eklenecek(doc, method=None) -> None:
    """`Communication` kancası (`before_insert`). Bağlı kutudan okunan ilgisiz e-postayı saklatmaz.

    Frappe yalnız kutudan okurken `in_receive` bayrağını kaldırır. Elle eklenen kayıtta kanca iş yapmaz.
    `SentEmailInInboxError` Frappe'nin "bu e-postayı atla" hatasıdır. Frappe o e-postayı geri alır, sıradakine geçer
    ve içeriği hiçbir kayda yazmaz. Frappe 15 ve 16 aynı davranır.
    """
    if not doc.flags.in_receive or not _gelen_eposta(doc):
        return
    try:
        kutu = bagli_kutu(doc)
    except JobTimeoutException:
        raise
    except Exception as hata:
        if gecici_mi(hata):
            _yeniden_okut(doc)
            raise
        # Kutunun bağlı olup olmadığı bilinmiyor. Bu hesap başka bir hesap olabilir, bu yüzden e-postası engellenmez.
        _hatayi_kaydet("Gelen e-postanın kutusu bulunamadı", doc, hata)
        return
    if not kutu:
        return
    try:
        cozum = cozumle(doc, kutu)
    except Exception as hata:
        if kutu["tur"] in SIRKET_KUTULARI:
            # Bu kutuyu `posta_kutusu.py` okur. Hatayı o karşılar ve e-postayı gerekirse yeniden dener.
            raise
        if gecici_mi(hata):
            _yeniden_okut(doc)
            raise
        # Hata Frappe'ye çıkarsa Frappe e-postanın tamamını hata tablosuna yazar. Bu yüzden e-posta atlanır.
        _hatayi_kaydet("Gelen e-postanın kaydı bulunamadı", doc, hata)
        raise SentEmailInInboxError from None
    if not saklanmali(doc, cozum):
        raise SentEmailInInboxError
    if not doc.get("reference_doctype") and cozum["hedefler"]:
        # Kayda bağlanan e-postayı yalnız o kaydı görebilen kişi okur. Bağsız e-postayı daha geniş roller okuyabilir.
        ilk = cozum["hedefler"][0]
        doc.reference_doctype, doc.reference_name = ilk["tablo"], ilk["ad"]
    # Aynı adres birden çok kayıtta olabilir. Bağ tek kayıt taşır, bu yüzden bütün hedefler `after_insert` kancasına aktarılır.
    doc.flags.sp_cozum = cozum


def _hatayi_kaydet(baslik: str, doc, hata: Exception) -> None:
    """Hata kaydına e-postanın içeriği ve adresi yazılmaz. Kayıt yazılamazsa da kanca hata vermez."""
    with contextlib.suppress(Exception):
        frappe.log_error(title=baslik, message=f"Hesap: {doc.email_account}\nHata türü: {type(hata).__name__}")


def gecici_mi(hata: BaseException | None) -> bool:
    """Hata ya da hatanın çıktığı ilk hata geçici mi? Araya giren kod kilitlenmeyi başka hataya çevirebilir."""
    while hata is not None:
        if isinstance(hata, GECICI_HATALAR):
            return True
        hata = hata.__context__
    return False


def iletisim_eklendi(doc, method=None) -> None:
    """`Communication` kancası (`after_insert`). Müşterinin gelen e-postasını işler.

    E-posta alımı bu modülün hatası yüzünden durmamalıdır. Bu yüzden iki hata dışında kanca hata vermez.
    Geçici veritabanı hatası her kutuda yükselir. Kilitlenmede veritabanı e-postanın kaydını da geri almıştır.
    Hata yutulsaydı e-posta kaybolurdu. Şirket kutusunu `posta_kutusu.py` yeniden okur, ötekini `_yeniden_okut` okutur.
    İşin süre sınırı yalnız şirket kutusunda yükselir.
    """
    if not _musteri_epostasi(doc):
        return
    frappe.db.savepoint(GERI_ALMA_NOKTASI)
    try:
        yaniti_isle(doc)
    except Exception as hata:
        kutu = (doc.flags.get("sp_cozum") or {}).get("kutu")
        sirket_kutusu = bool(kutu) and kutu["tur"] in SIRKET_KUTULARI
        if gecici_mi(hata):
            if not sirket_kutusu:
                _yeniden_okut(doc)
            raise
        if sirket_kutusu and isinstance(hata, JobTimeoutException):
            raise
        # Bilerek geniş yakalama: kanca Frappe'nin e-posta alımının içinde çalışır.
        # Buradaki hata e-postanın kaydını da geri alırdı. Yarım yazı geri alınır, ayrıntı hata kaydına yazılır.
        # Hata kaydına e-postanın içeriği ve adresi yazılmaz. Yalnız kaydın adı yazılır.
        iz = frappe.get_traceback()
        try:
            frappe.db.rollback(save_point=GERI_ALMA_NOKTASI)
            frappe.log_error(title="Gelen e-posta işlenemedi", message=f"Communication: {doc.name}\n\n{iz}")
        except Exception:
            # Geri alma noktası kilitlenme sonrası silinmiş olabilir. Hata kaydı da başka uygulamaların kancasından geçer.
            # İkisi de hata verirse ayrıntı sunucunun günlük dosyasına yazılır. Kanca yine hata vermez.
            frappe.logger("sales_partner_core").exception("Gelen e-posta işlenemedi. Communication: %s", doc.name)


def _yeniden_okut(doc) -> None:
    """Frappe e-postayı işlemeden önce sunucuda "okundu" yapar ve bir daha okumaz. Arka plan işi bu işareti kaldırır.

    İş hemen sıraya girer. Hata yükselince işlem geri alınır, kesinleşmeyi bekleyen iş hiç çalışmazdı.
    """
    if doc.flags.in_receive and doc.get("uid"):
        frappe.enqueue("sales_partner_core.crm.gelen_eposta.yeniden_okut", hesap=doc.email_account, numara=str(doc.uid))


def yeniden_okut(hesap: str, numara: str) -> None:
    """Arka plan işi. E-postayı sunucuda "okunmadı" yapar. Frappe'nin sıradaki çekmesi e-postayı yeniden okur.

    Yalnız "okunmamışları oku" kuralıyla çalışan tek klasörlü hesapta iş yapar. `baglanti.py` kutuyu böyle kurar.
    """
    belge = frappe.get_doc("Email Account", hesap)
    if not (belge.enable_incoming and belge.use_imap and belge.email_sync_option == "UNSEEN" and len(belge.imap_folder) == 1):
        return
    sunucu = belge.get_incoming_server(in_receive=True)
    if not sunucu or not getattr(sunucu, "imap", None):
        return
    try:
        sunucu.imap.select(f'"{belge.imap_folder[0].folder_name}"')
        durum, _ = sunucu.imap.uid("STORE", numara, "-FLAGS", "(\\SEEN)")
    finally:
        sunucu.imap.logout()
    if durum == "OK":
        # Frappe hata veren e-postanın ham hâlini saklar. E-posta yeniden okunacağı için o kopya gerekmez.
        frappe.db.delete("Unhandled Email", {"email_account": hesap, "uid": numara})


def _gelen_eposta(doc) -> bool:
    return (
        doc.get("communication_type") == "Communication"
        and doc.get("communication_medium") == "Email"
        and doc.get("sent_or_received") == "Received"
    )


def _musteri_epostasi(doc) -> bool:
    return _gelen_eposta(doc) and bool(doc.get("sender"))


def _adres(deger) -> str | None:
    """`Ad Soyad <adres>` biçimindeki değerden adresi çıkarır."""
    adres = frappe.utils.parse_addr(deger or "")[1]
    return adres.strip().lower() if adres else None


def yaniti_isle(doc) -> int:
    """E-postanın kaydını bulur, geçmişe yazar ve bildirim üretir. Yazılan kayıt sayısını döner."""
    cozum = doc.flags.get("sp_cozum") or cozumle(doc, bagli_kutu(doc))
    kutu = cozum["kutu"]
    if cozum["yon"] == "giden":
        return gideni_isle(doc, kutu, cozum["hedefler"])
    for hedef in cozum["hedefler"]:
        _yaz(doc, hedef, kutu, cozum["adres"])
    return len(cozum["hedefler"])


def cozumle(doc, kutu: dict | None) -> dict:
    """E-postanın yönü, göndereni ve yazılacağı kayıtlar. Hiçbir şey yazmaz."""
    adres = _adres(doc.sender)
    sonuc = {"kutu": kutu, "yon": "gelen", "adres": adres, "hedefler": []}
    if not adres:
        return sonuc
    if kutu and adres == kutu["adres"]:
        # E-postayı kutunun sahibi göndermiş. Bu, bağlı kutunun "gönderilenler" klasöründen düşen giden e-postadır.
        return {**sonuc, "yon": "giden", "hedefler": _giden_hedefleri(doc, kutu)}
    # Kendi kullanıcımızın e-postası müşteri yanıtı sayılmaz. Örneğin temsilcinin ilettiği e-posta.
    if frappe.db.exists("SP Kullanici Profili", {"kullanici": adres}):
        return sonuc
    ortak_proje = kutu["proje"] if kutu and kutu["tur"] == "ortak" else None
    hedefler = _baglidan(doc)
    if hedefler is None:
        hedefler = _gonderenden(doc, adres, ortak_proje)
    if kutu:
        # E-posta yalnız kutunun kapsamındaki kayda yazılır: kişisel kutuda sahibinin, ortak kutuda projenin kayıtları.
        # Gönderen ve bilgi satırı dışarıdan gelir. Bu satırlar başka temsilcinin kaydını hedef yapamaz.
        profil = _kutu_profili(kutu)
        hedefler = [h for h in hedefler if _kutunun_kapsaminda(h, kutu, profil)]
    return {**sonuc, "hedefler": hedefler}


def saklanmali(doc, cozum: dict) -> bool:
    """Bağlı kutudan okunan e-posta saklanmalı mı? Yalnız kutunun kapsamındaki bir kaydın e-postası saklanır."""
    if cozum["hedefler"]:
        return True
    # Yeni açılan destek talebinin ilk yanıtı bildirim üretmez, ama talebin yazışmasında görünmelidir.
    if doc.get("reference_doctype") != TALEP or cozum["yon"] != "gelen":
        return False
    kutu = cozum["kutu"]
    return _kutunun_kapsaminda({"tablo": TALEP, "ad": doc.reference_name}, kutu, _kutu_profili(kutu))


def _kutu_profili(kutu: dict):
    if not kutu["kullanici"]:
        return None
    # Sistem işi: profil tablosu iç eşlemedir. Yalnız rol ve proje okunur.
    return frappe.db.get_value("SP Kullanici Profili", {"kullanici": kutu["kullanici"]}, ["rol", "proje"], as_dict=True)


def _kayit_projesi(hedef: dict) -> str | None:
    """Kaydın projesi. Destek talebinde talebin projesi, öteki kayıtlarda temsilcinin projesidir."""
    if hedef["tablo"] == TALEP:
        proje = frappe.db.get_value(TALEP, hedef["ad"], "sp_proje")
    else:
        proje = frappe.db.get_value("SP Kullanici Profili", {"kullanici": hedef.get("sahip")}, "proje")
    return proje or varsayilan_proje()


def _kutunun_kapsaminda(hedef: dict, kutu: dict, profil) -> bool:
    """Hedef, kutunun kapsamında mı? Ortak kutunun kapsamı projedir. Destek talebinde talebin projesine bakılır."""
    if kutu["tur"] == "ortak":
        return bool(kutu["proje"]) and _kayit_projesi(hedef) == kutu["proje"]
    if hedef["tablo"] != TALEP:
        return _kapsamda(hedef, kutu["kullanici"], profil)
    # Talebi, kutunun sahibi "Destek talepleri" ekranında görüyorsa e-posta talebe yazılır.
    return _talebi_gorur(str(hedef["ad"]), kutu["kullanici"])


@contextlib.contextmanager
def _kullanici_olarak(kullanici: str):
    """İçindeki okumayı bu kullanıcının izniyle yapar. `frappe.set_user` oturum verisini sildiği için kullanılmaz."""
    onceki = frappe.session.user, frappe.local.user_perms
    frappe.local.session.user, frappe.local.user_perms = kullanici, None
    try:
        yield
    finally:
        frappe.local.session.user, frappe.local.user_perms = onceki


def _talebi_gorur(talep_adi: str, kullanici: str | None) -> bool:
    """Kullanıcı destek talebini görebiliyor mu? Kural `destek.py` içindeki görme kuralının kendisidir."""
    from sales_partner_core.crm import destek
    from sales_partner_core.crm.depo import Depo
    from sales_partner_core.crm.yetki import crm_baglami

    if not kullanici:
        return False
    with _kullanici_olarak(kullanici):
        try:
            b = crm_baglami()
        except ApiHatasi:
            return False
        return bool(destek.Talepler(Depo(b), [talep_adi]).satirlar)


def _helpdesk_hesabi(hesap: str, append_to: str | None) -> bool:
    """Hesap, gelen e-postadan destek talebi açıyor mu? Bağ hesapta ya da hesabın bir IMAP klasöründe durur."""
    klasor = {"parent": hesap, "parenttype": "Email Account", "append_to": TALEP}
    return append_to == TALEP or bool(frappe.db.exists("IMAP Folder", klasor))


def bagli_kutu(doc) -> dict | None:
    """E-postanın düştüğü posta kutusu bağlı bir kutuysa türünü, sahibini, projesini ve adresini döner.

    Bağlı kutu ya `baglanti.py` dosyasının kurduğu Gmail ve Outlook kutusudur ya da `posta_kutusu.py` dosyasının
    kurduğu şirket kutusudur. Ortak kutunun sahibi yoktur, o kutu projeye aittir.

    Helpdesk'in destek hesabı da aynı `Connected App` kaydını kullanabilir. O hesap bağlı kutu sayılmaz.
    Sayılsaydı yeni müşterinin e-postası elenir ve e-postadan açılan talep de geri alınırdı.
    """
    hesap = doc.get("email_account")
    # `migrate` bitmeden ya da CRM kurulu değilken sütun yoktur. O sitede bağlı kutu da yoktur.
    if not hesap or not frappe.db.has_column("Email Account", "sp_kutu"):
        return None
    alanlar = ["connected_app", "connected_user", "email_id", "sp_kutu", "sp_proje", "append_to"]
    s = frappe.db.get_value("Email Account", hesap, alanlar, as_dict=True)
    if not s:
        return None
    kutu = {"kullanici": s.connected_user, "proje": s.sp_proje, "adres": (s.email_id or "").strip().lower()}
    if s.sp_kutu in SIRKET_KUTULARI:
        return {"tur": s.sp_kutu, **kutu}
    if not s.connected_app or not s.connected_user or _helpdesk_hesabi(hesap, s.append_to):
        return None
    if not s.sp_proje and doc.get("reference_doctype") == TALEP:
        # CRM kurduğu kutuya projesini yazar. Bu hesabı CRM kurmadı, talep e-postası elenmez.
        return None
    tur = baglanti._uygulamanin_turu(s.connected_app, s.connected_user)
    if not tur or baglanti.TURLER[tur]["is"] != "posta":
        return None
    return {"tur": tur, **kutu}


def alinti(doc) -> str:
    """İletinin başından kısa alıntı: düz metin, en çok 200 harf. HTML etiketleri atılır."""
    from sales_partner_core.crm.destek import html_duz_metin

    # Düz metin sürümü de etiket taşıyabilir. İki kaynak da aynı temizlikten geçer. Betik ve stil blokları atılır.
    return " ".join(html_duz_metin(doc.get("text_content") or doc.get("content") or "").split())[:ALINTI_EN_UZUN]


def _giden_hedefleri(doc, kutu: dict) -> list[dict]:
    """Bağlı kutudan gönderilen e-postanın kayıtları: önce Frappe'nin bağı, sonra alıcıların adresleri.

    Yalnız kutunun sahibinin kapsamındaki kayıt seçilir: sahip ortaksa kendi kayıtları, yönetim ekibindense
    kendi projesinin kayıtları. Ortak kutunun sahibi yoktur, o kutuda giden e-posta geçmişe yazılmaz.
    """
    sahip = kutu["kullanici"]
    if not sahip:
        return []
    hedefler = _baglidan(doc)
    if hedefler is None:
        hedefler = []
        for parca in (doc.get("recipients") or "").replace(";", ",").split(","):
            alici = _adres(parca)
            if alici:
                hedefler.extend(_adresin_kayitlari(alici, frappe._dict()))
    profil = _kutu_profili(kutu)
    return [h for h in hedefler if h["tablo"] != TALEP and _kapsamda(h, sahip, profil)]


def gideni_isle(doc, kutu: dict, hedefler: list[dict]) -> int:
    """Bağlı kutudan gönderilen e-postayı alıcının kaydının geçmişine yazar. Bildirim yazılmaz."""
    sahip = kutu["kullanici"]
    for hedef in hedefler:
        ad = frappe.db.get_value("User", sahip, "full_name") or sahip
        _gecmise_yaz(doc, {**hedef, "sahip": sahip}, kutu, "giden", f"{ad} ({kutu['adres']})")
    return len(hedefler)


def _kapsamda(hedef: dict, kullanici: str, profil) -> bool:
    """Kayıt kutunun sahibinin kapsamında mı?"""
    if hedef.get("sahip") == kullanici:
        return True
    if not profil or profil.rol not in PERSONEL:
        return False
    return _kayit_projesi(hedef) == profil.proje


# --- 1. adım: Frappe'nin kendi bağı ---------------------------------------------------


def _baglidan(doc) -> list[dict] | None:
    """Frappe'nin bağladığı kayıttan hedefi kurar. Bağ bu uygulamanın kaydı değilse `None` döner."""
    tablo, ad = doc.get("reference_doctype"), doc.get("reference_name")
    if not tablo or not ad:
        return None
    if tablo == TALEP:
        return _talep_hedefi(doc, str(ad))
    if tablo not in SAHIP_ALANLARI:
        return None
    hedef = _kayit_hedefi(tablo, str(ad), doc)
    return [hedef] if hedef else []


def _kayit_hedefi(tablo: str, ad: str, doc) -> dict | None:
    """Adayın, fırsatın ya da kişinin hedefi. Kodu olmayan kayıt bu uygulamanın kaydı değildir."""
    alanlar = ["name", "sp_kod", *SAHIP_ALANLARI[tablo], *AD_ALANLARI[tablo]]
    # Sistem işi: kanca e-posta alımında çalışır, oturumda kullanıcı yoktur. Hedefi Frappe'nin bağı verir.
    s = frappe.db.get_value(tablo, ad, alanlar, as_dict=True)
    if not s or not s.sp_kod:
        return None
    sahip = next((s.get(alan) for alan in SAHIP_ALANLARI[tablo] if s.get(alan)), None)
    return {
        "tablo": tablo,
        "ad": s.name,
        "tur": KAYIT_TURLERI[tablo],
        "kod": s.sp_kod,
        "sahip": sahip,
        "musteri": next((s.get(alan) for alan in AD_ALANLARI[tablo] if s.get(alan)), None) or _gonderen_adi(doc),
        "alicilar": [sahip] if sahip else [],
        "gecmise_yaz": True,
    }


def _gonderen_adi(doc) -> str:
    """Müşterinin adı kayıtta yoksa e-postadaki ad, o da yoksa adres kullanılır."""
    ad, adres = frappe.utils.parse_addr(doc.get("sender") or "")
    return (doc.get("sender_full_name") or ad or adres or "").strip() or "Müşteri"


def _talep_hedefi(doc, ad: str) -> list[dict]:
    """Destek talebinin hedefi. Talebin mesajı zaten `Communication` kaydıdır, geçmişe ayrıca yazılmaz.

    Kural ön yüzün örnek API'sindeki kuraldır. Kaynak: `crmDestek.ts` içindeki `musteriMesajiEkle`.
    Müşteri yazınca talep yeniden açılır ve talebin sorumlusu bildirim alır.
    Talebi açan ilk e-posta yanıt sayılmaz. O e-postada bildirim yazılmaz.
    """
    if not frappe.db.exists("DocType", TALEP):
        return []
    s = frappe.db.get_value(TALEP, ad, ["name", "sp_kod", "subject", "_assign", "creation"], as_dict=True)
    if not s or not s.sp_kod:
        return []
    # Talebi açan e-posta talep ile aynı anda yazılır. Yanıt, talep açıldıktan sonra gelen e-postadır.
    # Helpdesk talebi açarken ilk mesajı kendisi de yazabilir. Bu yüzden mesaj sayısına değil zamana bakılır.
    gecen = frappe.utils.time_diff_in_seconds(doc.get("creation") or frappe.utils.now_datetime(), s.creation)
    if gecen < ILK_EPOSTA_SURESI:
        return []
    return [
        {
            "tablo": TALEP,
            "ad": str(s.name),
            "tur": "talep",
            "kod": s.sp_kod,
            "sahip": None,
            "cumle": f"Müşteri “{s.subject or ''}” talebine yanıt yazdı.",
            "alicilar": _atananlar(s.get("_assign")),
            "gecmise_yaz": False,
            "talebi_ac": True,
        }
    ]


def _atananlar(deger) -> list[str]:
    try:
        liste = json.loads(deger) if deger else []
    except ValueError:
        return []
    return [k for k in liste if isinstance(k, str) and k] if isinstance(liste, list) else []


# --- 2. adım: gönderenin adresi --------------------------------------------------------


def _alici_kullanicilari(doc) -> set[str]:
    """E-postanın gittiği kullanıcılar: alıcı adresleri ve e-posta hesabına bağlı kullanıcılar."""
    adresler = set()
    for alan in ("recipients", "cc"):
        for parca in (doc.get(alan) or "").replace(";", ",").split(","):
            adres = _adres(parca)
            if adres:
                adresler.add(adres)
    kullanicilar: set[str] = set()
    if adresler:
        # Sistem işi: yalnız kullanıcının adı okunur. Yanıta ya da kayda kullanıcı listesi çıkmaz.
        kullanicilar.update(frappe.get_all("User", filters={"email": ("in", list(adresler))}, pluck="name", limit=50))
    hesap = doc.get("email_account")
    if hesap:
        # Frappe kullanıcıyı e-posta hesabına iki yolla bağlar: OAuth hesabının sahibi ve "User Email" satırı.
        bagli = frappe.db.get_value("Email Account", hesap, "connected_user")
        if bagli:
            kullanicilar.add(bagli)
        kullanicilar.update(
            frappe.get_all("User Email", filters={"email_account": hesap, "parenttype": "User"}, pluck="parent", limit=50)
        )
    return kullanicilar


def _adresin_kayitlari(adres: str, doc) -> list[dict]:
    """E-posta adresi bu adres olan adaylar ve kişiler. Dönüşen aday sayılmaz, onun kişisi sayılır."""
    hedefler = []
    adaylar = frappe.get_all(
        "CRM Lead", filters={"email": adres, "sp_kod": ("is", "set"), "converted": 0}, pluck="name", limit=OKUMA_SINIRI
    )
    kisiler = set(frappe.get_all("Contact", filters={"email_id": adres, "sp_kod": ("is", "set")}, pluck="name", limit=OKUMA_SINIRI))
    kisiler.update(
        frappe.get_all(
            "Contact Email", filters={"email_id": adres, "parenttype": "Contact"}, pluck="parent", limit=OKUMA_SINIRI
        )
    )
    for tablo, adlar in (("CRM Lead", adaylar), ("Contact", sorted(kisiler))):
        for ad in adlar:
            hedef = _kayit_hedefi(tablo, ad, doc)
            if hedef and hedef["sahip"]:
                hedefler.append(hedef)
    return hedefler


def _gonderenden(doc, adres: str, ortak_proje: str | None = None) -> list[dict]:
    """Gönderenin adresinden hedefleri bulur. Yalnız e-postanın projesindeki kayıtlar seçilir.

    `ortak_proje` ortak kutunun projesidir. Verilirse proje alıcılardan değil, kutudan gelir.
    """
    adaylar = _adresin_kayitlari(adres, doc)
    if ortak_proje:
        adaylar = [h for h in adaylar if _kayit_projesi(h) == ortak_proje]
    if not adaylar:
        return []
    alicilar = _alici_kullanicilari(doc)
    # E-posta bir temsilciye geldiyse yalnız onun kayıtları seçilir.
    # Aynı adres başka temsilcide de kayıtlı olabilir. O temsilci bu e-postadan haber almaz.
    dogrudan = [h for h in adaylar if h["sahip"] in alicilar]
    if dogrudan or ortak_proje:
        return dogrudan or adaylar
    sahipler = {h["sahip"] for h in adaylar} | alicilar
    # Sistem işi: profil tablosu iç eşlemedir. Yalnız proje okunur.
    profiller = dict(
        frappe.get_all(
            "SP Kullanici Profili", filters={"kullanici": ("in", list(sahipler))}, fields=["kullanici", "proje"], as_list=True
        )
    )
    yedek = varsayilan_proje()
    for h in adaylar:
        # Profili olmayan temsilcinin kaydı Frappe CRM'den gelmiştir. Projesi sitenin varsayılan projesidir.
        h["proje"] = profiller.get(h["sahip"]) or yedek
    kapsam = {profiller[k] for k in alicilar if k in profiller}
    if not kapsam:
        # Alıcı bilinmiyor. Adres tek projede kayıtlıysa o proje kapsamdır.
        kapsam = {h["proje"] for h in adaylar}
        if len(kapsam) != 1:
            return []
    return [h for h in adaylar if h["proje"] in kapsam]


# --- Yazma -------------------------------------------------------------------------


def _yaz(doc, hedef: dict, kutu: dict | None = None, adres: str | None = None) -> None:
    if hedef["tur"] == "aday":
        # Müşteri yanıt verdiyse e-posta gitmiştir. Bekleyen gönderimin sonucu yanıttan önce işlenir.
        # Gönderen iş de önce gönderimi, sonra adayı kilitler. Aday önce kilitlenseydi iki iş birbirini kilitlerdi.
        eposta.bekleyenleri_isle("aday", hedef["ad"])
    if not kaydi_kilitle(hedef["tablo"], hedef["ad"]):
        # Kayıt az önce silindi. Silinen kayda olay ve bildirim yazılmaz.
        return
    if hedef["gecmise_yaz"]:
        gonderen = f"{hedef['musteri']} ({adres})" if adres else hedef["musteri"]
        _gecmise_yaz(doc, hedef, kutu, "gelen", gonderen)
    if hedef["tur"] == "aday":
        # Yanıt tanıtım e-postasınadır. Tanıtım e-postası gitmemiş adayın durumu değişmez.
        aday_durumu.eposta_durumunu_yaz(hedef["ad"], "yanit-geldi", yalniz=("gonderildi", "ulasmadi"))
    if hedef.get("talebi_ac"):
        _talebi_ac(hedef["ad"])
    cumle = hedef.get("cumle") or f"{hedef['musteri']} adlı müşteri e-postanızı yanıtladı."
    for alici in hedef["alicilar"]:
        if not frappe.db.exists("User", {"name": alici, "enabled": 1}):
            continue
        # Her alıcı aynı e-postadan bir bildirim alır. Tekrarı `kaynak` alanı önler.
        bildirim.bildirim_yaz(alici, BILDIRIM_TURU, cumle, hedef["tur"], hedef["kod"], kaynak=f"eposta:{doc.name}:{alici}")


def _talebi_ac(talep_adi: str) -> None:
    """Müşteri yazınca talep yeniden açılır. Sıra ekibe geçer."""
    from sales_partner_core.crm import destek
    from sales_partner_core.crm.sabitler import HELPDESK_DURUMLARI

    acik = HELPDESK_DURUMLARI["acik"]
    if frappe.db.get_value(TALEP, talep_adi, "status") == acik or not frappe.db.exists("HD Ticket Status", acik):
        return
    # Helpdesk talebi yalnız destek ekibine yazdırır. Kanca e-posta alımında çalışır, oturumda kullanıcı yoktur.
    with destek.sistem_kimligi():
        destek.durumu_yaz(talep_adi, acik)


def _gecmise_yaz(doc, hedef: dict, kutu: dict | None = None, yon: str = "gelen", gonderen: str = "") -> None:
    """Olayı kaydın geçmişine yazar. E-posta bağlı bir kutudan düştüyse yönü, kutusu, göndereni ve alıntısı da yazılır."""
    ek = f"{YANIT_EKI if yon == 'gelen' else GIDEN_EKI}:{doc.name}"
    if frappe.db.exists("SP CRM Hareket", {"belge_turu": hedef["tablo"], "belge_adi": hedef["ad"], "ek": ek}):
        return
    belge = frappe.get_doc(
        {
            "doctype": "SP CRM Hareket",
            "kayit_turu": hedef["tur"],
            "belge_turu": hedef["tablo"],
            "belge_adi": hedef["ad"],
            "tur": "eposta",
            "ek": ek,
            "ozet": (doc.get("subject") or "")[:OZET_EN_UZUN] or None,
            # Olayı müşteri yapar. Alan kullanıcı ister. Kaydın satış temsilcisi yazılır, cümle onu "siz" sayar.
            "yapan": hedef["sahip"] or "Administrator",
            "tarih": bugun(),
            **(
                {
                    "posta_yonu": yon,
                    "posta_kutusu": kutu["tur"],
                    "posta_gonderen": gonderen[:255],
                    "posta_alintisi": alinti(doc),
                }
                if kutu
                else {}
            ),
        }
    )
    # `SP CRM Hareket` iç tablodur. Hedefi Frappe'nin bağı ya da proje kapsamındaki adres eşleşmesi verir.
    belge.insert(ignore_permissions=True)
