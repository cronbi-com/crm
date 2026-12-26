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

Yazılanlar:
- `SP CRM Hareket`: kaydın geçmişinde "eposta" olayı. `ek` alanı `yanit:<Communication adı>` olur.
- `SP CRM Bildirim`: kaydın satış temsilcisine `musteri-yaniti` bildirimi. Cümle: "… adlı müşteri e-postanızı yanıtladı."
- Destek talebinde bildirim talebin sorumlusuna yazılır. Cümle ön yüzün örnek API'sindeki cümledir:
  "Müşteri “<konu>” talebine yanıt yazdı." Talep yeniden açılır.

Her e-posta bir kez işlenir. Tekrarı olayın `ek` alanı ve bildirimin `kaynak` alanı önler.
Kanca e-posta alımını hiçbir zaman durdurmaz. Hata olursa yazdığını geri alır ve hata kaydı açar.
"""

import json

import frappe

from sales_partner_core.baglam import PERSONEL
from sales_partner_core.crm import aday_durumu, baglanti, bildirim, eposta
from sales_partner_core.crm.depo import bugun
from sales_partner_core.crm.sabitler import KAYIT_TURLERI, OKUMA_SINIRI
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
# Talep açıldıktan sonraki bu kadar saniye içinde gelen e-posta, talebi açan ilk e-posta sayılır.
ILK_EPOSTA_SURESI = 60
# Kaydın satış temsilcisini ve müşterinin adını taşıyan alanlar.
SAHIP_ALANLARI = {"CRM Lead": ("lead_owner",), "CRM Deal": ("deal_owner",), "Contact": ("sp_sahip", "owner")}
AD_ALANLARI = {"CRM Lead": ("lead_name",), "CRM Deal": (), "Contact": ("full_name",)}


def iletisim_eklendi(doc, method=None) -> None:
    """`Communication` kancası (`after_insert`). Müşterinin gelen e-postasını işler.

    Kanca hata vermez. E-posta alımı bu modülün hatası yüzünden durmamalıdır.
    """
    if not _musteri_epostasi(doc):
        return
    frappe.db.savepoint(GERI_ALMA_NOKTASI)
    try:
        yaniti_isle(doc)
    except Exception:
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


def _musteri_epostasi(doc) -> bool:
    return (
        doc.get("communication_type") == "Communication"
        and doc.get("communication_medium") == "Email"
        and doc.get("sent_or_received") == "Received"
        and bool(doc.get("sender"))
    )


def _adres(deger) -> str | None:
    """`Ad Soyad <adres>` biçimindeki değerden adresi çıkarır."""
    adres = frappe.utils.parse_addr(deger or "")[1]
    return adres.strip().lower() if adres else None


def yaniti_isle(doc) -> int:
    """E-postanın kaydını bulur, geçmişe yazar ve bildirim üretir. Yazılan kayıt sayısını döner."""
    adres = _adres(doc.sender)
    if not adres:
        return 0
    kutu = bagli_kutu(doc)
    if kutu and adres == kutu["adres"]:
        # E-postayı kutunun sahibi göndermiş. Bu, bağlı kutunun "gönderilenler" klasöründen düşen giden e-postadır.
        return gideni_isle(doc, kutu)
    # Kendi kullanıcımızın e-postası müşteri yanıtı sayılmaz. Örneğin temsilcinin ilettiği e-posta.
    if frappe.db.exists("SP Kullanici Profili", {"kullanici": adres}):
        return 0
    hedefler = _baglidan(doc)
    if hedefler is None:
        hedefler = _gonderenden(doc, adres)
    if kutu:
        # Bağlı kutu kişiseldir. E-posta yalnız kutunun sahibinin kapsamındaki kayda yazılır.
        # Gönderen ve bilgi satırı dışarıdan gelir. Bu satırlar başka temsilcinin kaydını hedef yapamaz.
        profil = _kutu_profili(kutu)
        hedefler = [h for h in hedefler if _kutunun_kapsaminda(h, kutu["kullanici"], profil)]
    for hedef in hedefler:
        _yaz(doc, hedef, kutu, adres)
    return len(hedefler)


def _kutu_profili(kutu: dict):
    # Sistem işi: profil tablosu iç eşlemedir. Yalnız rol ve proje okunur.
    return frappe.db.get_value("SP Kullanici Profili", {"kullanici": kutu["kullanici"]}, ["rol", "proje"], as_dict=True)


def _kutunun_kapsaminda(hedef: dict, kullanici: str, profil) -> bool:
    """Hedef, kutunun sahibinin kapsamında mı? Destek talebinde talebin projesine bakılır."""
    if hedef["tablo"] != TALEP:
        return _kapsamda(hedef, kullanici, profil)
    proje = frappe.db.get_value(TALEP, hedef["ad"], "sp_proje")
    return bool(profil) and (proje or varsayilan_proje()) == profil.proje


def bagli_kutu(doc) -> dict | None:
    """E-postanın düştüğü posta kutusu kullanıcının bağladığı kutuysa türünü, sahibini ve adresini döner.

    Bağlı kutu, `baglanti.py` dosyasının kurduğu `Email Account` kaydıdır: Gmail ya da Outlook.
    """
    hesap = doc.get("email_account")
    if not hesap:
        return None
    s = frappe.db.get_value("Email Account", hesap, ["connected_app", "connected_user", "email_id"], as_dict=True)
    if not s or not s.connected_app or not s.connected_user:
        return None
    tur = baglanti._uygulamanin_turu(s.connected_app, s.connected_user)
    if not tur or baglanti.TURLER[tur]["is"] != "posta":
        return None
    return {"tur": tur, "kullanici": s.connected_user, "adres": (s.email_id or "").strip().lower()}


def alinti(doc) -> str:
    """İletinin başından kısa alıntı: düz metin, en çok 200 harf. HTML etiketleri atılır."""
    from sales_partner_core.crm.destek import html_duz_metin

    # Düz metin sürümü de etiket taşıyabilir. İki kaynak da aynı temizlikten geçer. Betik ve stil blokları atılır.
    return " ".join(html_duz_metin(doc.get("text_content") or doc.get("content") or "").split())[:ALINTI_EN_UZUN]


def gideni_isle(doc, kutu: dict) -> int:
    """Bağlı kutudan gönderilen e-postayı alıcının kaydının geçmişine yazar. Bildirim yazılmaz.

    Kayıt önce Frappe'nin bağından, sonra alıcının adresinden bulunur. Yalnız kutunun sahibinin kapsamındaki
    kayıt seçilir: sahip ortaksa kendi kayıtları, yönetim ekibindense kendi projesinin kayıtları.
    """
    sahip = kutu["kullanici"]
    hedefler = _baglidan(doc)
    if hedefler is None:
        hedefler = []
        for parca in (doc.get("recipients") or "").replace(";", ",").split(","):
            alici = _adres(parca)
            if alici:
                hedefler.extend(_adresin_kayitlari(alici, frappe._dict()))
    profil = _kutu_profili(kutu)
    yazilan = 0
    for hedef in hedefler:
        if hedef["tablo"] == TALEP or not _kapsamda(hedef, sahip, profil):
            continue
        ad = frappe.db.get_value("User", sahip, "full_name") or sahip
        _gecmise_yaz(doc, {**hedef, "sahip": sahip}, kutu, "giden", f"{ad} ({kutu['adres']})")
        yazilan += 1
    return yazilan


def _kapsamda(hedef: dict, kullanici: str, profil) -> bool:
    """Kayıt kutunun sahibinin kapsamında mı?"""
    if hedef.get("sahip") == kullanici:
        return True
    if not profil or profil.rol not in PERSONEL:
        return False
    kayit_projesi = frappe.db.get_value("SP Kullanici Profili", {"kullanici": hedef.get("sahip")}, "proje")
    return (kayit_projesi or varsayilan_proje()) == profil.proje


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


def _gonderenden(doc, adres: str) -> list[dict]:
    """Gönderenin adresinden hedefleri bulur. Yalnız e-postanın projesindeki kayıtlar seçilir."""
    adaylar = _adresin_kayitlari(adres, doc)
    if not adaylar:
        return []
    alicilar = _alici_kullanicilari(doc)
    # E-posta bir temsilciye geldiyse yalnız onun kayıtları seçilir.
    # Aynı adres başka temsilcide de kayıtlı olabilir. O temsilci bu e-postadan haber almaz.
    dogrudan = [h for h in adaylar if h["sahip"] in alicilar]
    if dogrudan:
        return dogrudan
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
    if hedef["gecmise_yaz"]:
        gonderen = f"{hedef['musteri']} ({adres})" if adres else hedef["musteri"]
        _gecmise_yaz(doc, hedef, kutu, "gelen", gonderen)
    if hedef["tur"] == "aday":
        # Müşteri yanıt verdiyse e-posta gitmiştir. Bekleyen gönderimin sonucu yanıttan önce işlenir.
        eposta.bekleyenleri_isle("aday", hedef["ad"])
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
