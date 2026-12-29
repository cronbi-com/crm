"""Müşterinin randevu alması: bağlantı, boş saatler ve saat seçimi.

Satış temsilcisi adaya özel bir bağlantı alır ve müşteriye gönderir. Müşteri boş bir saat seçer.
- Randevu, adayın durumunu “Planlandı” yapar. Görevi, geçmişi ve haberleri `aday_durumu.durum_yaz` yazar.
- Görev temsilcinin bağlı takvimine de gider: `baglanti.py` ve `takvim_aboneligi.py`.
- Müşteri randevuyu kendi takvimine ekler: iPhone, Mac, Windows, Android, Google ve Outlook.
- Sayfayı bu dosya çizer. Sayfa Frappe'nin yöntem adresinde açılır. Bu yüzden hiçbir site ek sunucu ayarı istemez.
- Sayfa betik çalıştırmaz. Eski telefonda da çalışır.

Güvenlik:
- Belirteç 32 rastgele bayttır. Uç belirteci SHA-256 özetiyle arar. Belirtecin kendisi şifreli alanda durur.
- Bilinmeyen, süresi dolan ve iptal edilen bağlantı aynı 404 sayfasını alır. İstek sayısı sınırlıdır.
- Sayfa müşterinin adını, telefonunu ve kaydın kodunu taşımaz. Bağlantı başkasının eline geçebilir.
- Seçim, adayın temsilcisinin o günkü yetkisiyle yazılır. Hesabı kapanan temsilcinin bağlantısı çalışmaz.
"""

import datetime
import hashlib
import hmac
import secrets
from urllib.parse import quote, urlencode
from zoneinfo import ZoneInfo

import frappe
from frappe.rate_limiter import rate_limit
from frappe.utils import escape_html
from frappe.utils.password import get_decrypted_password

from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.bicim import gun_metni
from sales_partner_core.crm import aday_durumu, bildirim, denetim, durum_gruplari, eposta_sablonu, erpnext_randevu, kayitlar
from sales_partner_core.crm.adres import acik_sayfa_adresi
from sales_partner_core.crm.baglanti import gorevlerin_kullanicilari
from sales_partner_core.crm.depo import Depo, bugun, gun, simdi
from sales_partner_core.crm.sabitler import OKUMA_SINIRI, SAATLI_GOREV_DAKIKASI
from sales_partner_core.crm.takvim_aboneligi import _kacir, _katla, _sahibi_olarak, _utc
from sales_partner_core.crm.teklif_baglantisi import (
    ACIK_UC_SINIRI,
    ACIK_UC_SURESI,
    BELIRTEC_BAYTI,
    BELIRTEC_DESENI,
    baglanti_cumlesi,
    cok_istek,
    gun_ekle,
    ozet,
)
from sales_partner_core.crm.yetki import crm_baglami, izinler, yazma_izni

TABLO = "SP CRM Randevu Baglantisi"
GOREV = "CRM Task"
SAYAC_ADI = "sales_partner_core.randevu"
# Bağlantı bu kadar gün çalışır.
GECERLILIK_GUNU = 30
# Müşteri bugünden başlayarak bu kadar günün iş günlerini görür.
PENCERE_GUNU = 14
MESAI = (datetime.time(9), datetime.time(18))
# Temsilci telefonda konuştuğu müşteriye bu saatlerin arasında randevu verir. Son randevu 20:00'de başlar.
TEMSILCI_SAATLERI = (datetime.time(8), datetime.time(20, 30))
# Temsilci hazırlanabilsin diye randevu en erken bu kadar saat sonra başlar.
EN_ERKEN_SAAT = 2
SURE = datetime.timedelta(minutes=SAATLI_GOREV_DAKIKASI)
KILIT_BEKLEME_SANIYESI = 5
# Müşteri aynı bağlantıdan bir günde en çok bu kadar kez saat seçer. Her seçim ekibe haber gönderir.
GUNLUK_SECIM_SINIRI = 10
# Kurulum görüşmesi bu durumlarda yapılmıştır. Yeni randevu adayı geriye götürürdü.
GORUSMEDEN_SONRAKILER = ("liste-bekleniyor", "urun-yukleniyor")


def gecersiz() -> ApiHatasi:
    return ApiHatasi(404, "randevu-gecersiz", "Bu bağlantı çalışmıyor. Size bağlantıyı gönderen kişiden yeni bağlantı isteyin.")


def dolu() -> ApiHatasi:
    return ApiHatasi(409, "saat-dolu", "Bu saat doldu. Başka bir saat seçin.")


# --- Temsilcinin bağlantısı ---------------------------------------------------------------


def sayfa_adresi(belirtec: str, proje: str | None) -> str:
    return acik_sayfa_adresi(f"randevu/{belirtec}", proje)


def _gecerli_satir(aday_kodu: str):
    # İç tablo. Çağıran, adayı görme kuralından geçirmiştir.
    return frappe.db.get_value(
        TABLO, {"aday_kodu": aday_kodu, "iptal": 0, "bitis_tarihi": (">=", bugun())}, ["name", "bitis_tarihi"], as_dict=True
    )


def _randevu_verilebilir(a: dict) -> bool:
    """Kapanan, fırsata dönüşen ve demosu ya da kurulumu biten adayın randevusu olmaz."""
    return (
        a["durum"] not in ("kayip", "donustu")
        and a["adim"] not in ("kapali", "firsat", "abonelik")
        and a["tanisma"] not in GORUSMEDEN_SONRAKILER
    )


def baglanti_olustur(b: Baglam, kod: str) -> dict:
    """Aday için randevu bağlantısı verir. Geçerli bağlantı varsa aynı bağlantıyı döner."""
    yazma_izni(b, "kayit")
    a = kayitlar.bul_ya_da_404(Depo(b), "aday", kod)
    if not _randevu_verilebilir(a):
        raise ApiHatasi(409, "randevu-verilemez", "Bu aday için randevu alınamaz. Önce adayın durumunu değiştirin.")
    satir = _gecerli_satir(kod)
    belirtec = get_decrypted_password(TABLO, satir.name, "belirtec", raise_exception=False) if satir else None
    bitis = gun(satir.bitis_tarihi) if belirtec else gun_ekle(bugun(), GECERLILIK_GUNU)
    if not belirtec:
        belirtec = secrets.token_urlsafe(BELIRTEC_BAYTI)
        # İç tablo. Aday yukarıda görme ve yazma kuralından geçti.
        frappe.get_doc(
            {
                "doctype": TABLO,
                "aday_kodu": kod,
                "belirtec_ozeti": ozet(belirtec),
                "belirtec": belirtec,
                "olusturma_tarihi": bugun(),
                "bitis_tarihi": bitis,
                "iptal": 0,
                "olusturan": b.kullanici,
            }
        ).insert(ignore_permissions=True)
        denetim.denetim_yaz(b, "kayit-degisikligi", f"“{a['ad']}” adlı aday için randevu bağlantısı oluşturdu.", a)
    return _baglanti_yaniti(b, belirtec, bitis)


def bilgi(b: Baglam, kod: str) -> dict:
    """Adayın çalışan bağlantısı ve bekleyen randevusu. Aday sayfası açılınca okunur.

    Bağlantıyı yalnız kayda yazabilen kullanıcı alır. Bağlantıyı bilen kişi randevuyu değiştirebilir.
    """
    a = kayitlar.bul_ya_da_404(Depo(b), "aday", kod)
    verilebilir = _randevu_verilebilir(a)
    an = _randevu_ani(a) if verilebilir else None
    return {
        "verilebilir": verilebilir,
        "baglanti": calisan_baglanti(b, a),
        "randevu": {
            "tarih": an.date().isoformat(),
            "saat": f"{an:%H:%M}",
            "cumle": f"Randevu {_an_metni(an)} için alındı.",
        }
        if an
        else None,
    }


def calisan_baglanti(b: Baglam, a: dict) -> dict | None:
    """Adayın çalışan bağlantısı. Yeni bağlantı oluşturmaz. Kayda yazamayan kullanıcı bağlantıyı almaz.

    Aday sayfası ve adaya giden e-posta aynı bağlantıyı buradan alır. Çağıran, adayı görme kuralından geçirmiştir.
    """
    satir = _gecerli_satir(a["kod"]) if _randevu_verilebilir(a) and izinler(b)["kayit_yazabilir"] else None
    belirtec = get_decrypted_password(TABLO, satir.name, "belirtec", raise_exception=False) if satir else None
    return _baglanti_yaniti(b, belirtec, gun(satir.bitis_tarihi)) if belirtec else None


def _baglanti_yaniti(b: Baglam, belirtec: str, bitis: str) -> dict:
    return {"adres": sayfa_adresi(belirtec, b.proje), "bitis_tarihi": bitis, "cumle": baglanti_cumlesi(bitis)}


def baglanti_iptal(b: Baglam, kod: str) -> None:
    """Adayın randevu bağlantısını kapatır. Alınmış randevu yerinde kalır."""
    yazma_izni(b, "kayit")
    a = kayitlar.bul_ya_da_404(Depo(b), "aday", kod)
    adlar = frappe.get_all(TABLO, filters={"aday_kodu": kod, "iptal": 0}, pluck="name", limit=OKUMA_SINIRI)
    for ad in adlar:
        frappe.db.set_value(TABLO, ad, "iptal", 1)
    if adlar:
        denetim.denetim_yaz(b, "kayit-degisikligi", f"“{a['ad']}” adlı adayın randevu bağlantısını iptal etti.", a)


# --- Boş saatler --------------------------------------------------------------------------


def _dolu_araliklar(kullanici: str, aday_adi: str, bas: datetime.datetime, son: datetime.datetime) -> list[tuple]:
    """Temsilcinin dolu saatleri. Saati olmayan görev ve bütün gün süren etkinlik saati kapatmaz.

    Adayın kendi randevusu sayılmaz: müşteri randevusunu yakın bir saate taşıyabilir.
    """
    # Sistem işi: sayfaya yalnız boş saatler çıkar. Görevin ve etkinliğin içeriği çıkmaz.
    araliklar = []
    gorevler = frappe.get_all(
        GOREV,
        filters={"status": ("not in", ("Done", "Canceled")), "due_date": ("between", (bas - SURE, son))},
        fields=["name", "due_date", "reference_doctype", "reference_docname", "assigned_to", "sp_durum_grubu"],
        limit=OKUMA_SINIRI,
    )
    kullanicilar = gorevlerin_kullanicilari(gorevler)
    for g in gorevler:
        an = frappe.utils.get_datetime(g.due_date)
        kendi = g.sp_durum_grubu == "tanisma" and g.reference_docname == aday_adi
        if (an.hour, an.minute) != (0, 0) and not kendi and kullanicilar[g.name] == kullanici:
            araliklar.append((an, an + SURE))
    # Görevin takvimdeki eşi yukarıda sayıldı. Google'dan gelen öteki etkinlikler burada okunur.
    from frappe.desk.doctype.event.event import get_events

    etkinlikler = [e for e in get_events(bas.date(), son.date(), user=kullanici) if e.owner == kullanici and not e.all_day]
    gorevli = set(
        frappe.get_all("Event", filters={"name": ("in", [e.name for e in etkinlikler]), "reference_doctype": GOREV}, pluck="name")
        if etkinlikler
        else []
    )
    for e in etkinlikler:
        if e.name not in gorevli:
            ilk = frappe.utils.get_datetime(e.starts_on)
            araliklar.append((ilk, frappe.utils.get_datetime(e.ends_on) if e.ends_on else ilk + SURE))
    return araliklar


def bos_saatler(kullanici: str, aday_adi: str) -> dict[str, list[str]]:
    """`gün -> boş saatler`. Hiç boş saati olmayan gün listede yoktur.

    Çalışma saatleri ve tatiller ERPNext'in randevu ayarından gelir. O ayar kapalıysa hafta içi 09:00 ile 18:00 geçerlidir.
    """
    calisma_saatleri = erpnext_randevu.calisma_saatleri() or (lambda gunu: [MESAI] if gunu.weekday() < 5 else [])
    en_erken = simdi() + datetime.timedelta(hours=EN_ERKEN_SAAT)
    ilk_gun = simdi().date()
    son = datetime.datetime.combine(ilk_gun + datetime.timedelta(days=PENCERE_GUNU), datetime.time())
    araliklar = _dolu_araliklar(kullanici, aday_adi, simdi(), son)
    sonuc: dict[str, list[str]] = {}
    for sira in range(PENCERE_GUNU):
        gunu = ilk_gun + datetime.timedelta(days=sira)
        saatler = _gunun_bos_saatleri(gunu, calisma_saatleri(gunu), araliklar, en_erken)
        if saatler:
            sonuc[gunu.isoformat()] = saatler
    return sonuc


def _gunun_bos_saatleri(gunu: datetime.date, calisma: list[tuple], dolular: list[tuple], en_erken: datetime.datetime) -> list[str]:
    saatler: list[str] = []
    for aralik in calisma:
        an, bitis = (datetime.datetime.combine(gunu, saat) for saat in aralik)
        while an + SURE <= bitis:
            saat = f"{an:%H:%M}"
            if an >= en_erken and saat not in saatler and not _cakisir(an, dolular):
                saatler.append(saat)
            an += SURE
    return saatler


def _cakisir(an: datetime.datetime, dolular: list[tuple]) -> bool:
    return any(bas < an + SURE and an < son for bas, son in dolular)


# --- Temsilcinin verdiği randevu ----------------------------------------------------------


def _sorumlunun_dolu_saatleri(a: dict, gunu: datetime.date) -> list[tuple]:
    """Adayın sorumlusunun o günkü dolu saatleri. Takvim, sahibinin yetkisiyle okunur.

    Frappe başkasının takvimini yalnız sistem yöneticisine okutur. Dışarıya yalnız saat çıkar, işin adı çıkmaz.
    """
    bas = datetime.datetime.combine(gunu, datetime.time())
    with _sahibi_olarak(a["_sahip"]):
        return _dolu_araliklar(a["_sahip"], a["_ad"], bas, bas + datetime.timedelta(days=1))


def saat_dolu_mu(sahip: str, an: datetime.datetime) -> bool:
    """Temsilcinin bu saatte başka işi var mı? Bütün adayların randevusu sayılır."""
    return _cakisir(an, _sorumlunun_dolu_saatleri({"_sahip": sahip, "_ad": ""}, an.date()))


def gunun_bos_saatleri(b: Baglam, kod: str, tarih: str | None) -> dict:
    """Temsilcinin “Planlandı” seçerken gördüğü saatler. Adayın sorumlusunun takvimine bakılır."""
    yazma_izni(b, "kayit")
    d = Depo(b)
    a = kayitlar.bul_ya_da_404(d, "aday", kod)
    if not aday_durumu.gun_gecerli_mi(str(tarih or "")):
        raise aday_durumu.alan_hatasi("Gün takvimde yok. Günü düzeltin.")
    if tarih < d.bugun:
        raise aday_durumu.alan_hatasi("Gün bugünden önce olamaz.")
    gunu = datetime.date.fromisoformat(tarih)
    saatler = _gunun_bos_saatleri(gunu, [TEMSILCI_SAATLERI], _sorumlunun_dolu_saatleri(a, gunu), simdi())
    if not saatler:
        cumle = "Bu günde boş saat yok. Başka bir gün seçin."
    elif a["_sahip"] == b.kullanici:
        cumle = "Bu saatlerde takviminiz boş."
    else:
        cumle = f"Bu saatlerde {d.kisi_rehberi.ad(a['_sahip'])} adlı satış temsilcisi boş."
    return {"tarih": tarih, "saatler": saatler, "cumle": cumle}


def randevuyu_koru(b: Baglam, kod: str, govde, is_):
    """`is_` saatli bir randevu yazıyorsa önce saati denetler. Randevu yoksa `is_` olduğu gibi çalışır.

    Aynı temsilcinin iki randevusu sırayla işlenir. Kilitten sonra takvim yeniden okunur.
    Eksik ve hatalı bilgiyi `is_` kendi cümlesiyle reddeder.
    """
    govde = kayitlar.nesne(govde)
    cevap = kayitlar.nesne(govde.get("cevaplar"))
    tarih, saat = str(cevap.get("tarih") or "").strip(), str(cevap.get("saat") or "").strip()
    planlaniyor = (govde.get("grup"), govde.get("durum")) == ("tanisma", "planlandi")
    if not planlaniyor or not aday_durumu.gun_gecerli_mi(tarih) or not aday_durumu.SAAT.fullmatch(saat):
        return is_()
    yazma_izni(b, "kayit")
    return saati_koru(b, kod, datetime.datetime.fromisoformat(f"{tarih} {saat}"), is_)


def saati_koru(b: Baglam, kod: str, an: datetime.datetime, is_, onceki=None):
    """Adayın sorumlusunun saatini kilitler. Saat boşsa `is_` işini çalıştırır, doluysa 409 verir.

    `onceki` aynı istek daha önce tamamlandıysa eski sonucu döner. Kilit beklenirken ilk istek tamamlanmış olabilir.
    """
    sahip = kayitlar.bul_ya_da_404(Depo(b), "aday", kod)["_sahip"]
    if an < simdi():
        raise aday_durumu.alan_hatasi("Bu saat geçti. Daha sonraki bir saati seçin.")
    temsilciyi_kilitle(sahip)
    try:
        eski = onceki() if onceki else None
        if eski is not None:
            return eski
        # Kilit beklenirken aday başka temsilciye geçmiş olabilir. Aday bu yüzden yeniden okunur.
        a = kayitlar.bul_ya_da_404(Depo(b), "aday", kod)
        if a["_sahip"] == sahip:
            if _cakisir(an, _sorumlunun_dolu_saatleri(a, an.date())):
                raise dolu()
            sonuc = is_()
            # Kilit, kayıt kesinleştikten sonra açılır. Sıradaki kişi bu randevuyu görür.
            frappe.db.commit()
            return sonuc
    finally:
        temsilciyi_birak(sahip)
    # Yeni temsilcinin saati kendi kilidiyle korunur.
    return saati_koru(b, kod, an, is_, onceki)


def durum_sec(b: Baglam, kod: str, govde) -> dict:
    """`POST /crm/adaylar/<kod>/durum`. Saatli randevuda önce takvime bakar."""
    return randevuyu_koru(b, kod, govde, lambda: aday_durumu.durum_yaz(b, kod, govde))


# --- Açık sayfa ---------------------------------------------------------------------------


def _satir_oku(belirtec: str):
    if not isinstance(belirtec, str) or not BELIRTEC_DESENI.match(belirtec):
        raise gecersiz()
    aranan = ozet(belirtec)
    # Açık uç: oturum yoktur. Tek satır, belirtecin özetiyle okunur.
    s = frappe.db.get_value(TABLO, {"belirtec_ozeti": aranan}, ["name", "belirtec_ozeti", "aday_kodu", "iptal", "bitis_tarihi", "olusturan"], as_dict=True)
    bulundu = bool(s) and hmac.compare_digest(str(s.belirtec_ozeti), aranan)
    if not bulundu or s.iptal or gun(s.bitis_tarihi) < bugun():
        raise gecersiz()
    return s


def _temsilci(s) -> str:
    """Görüşmeyi yapacak kişi: adayın bugünkü satış temsilcisi."""
    kullanici = frappe.db.get_value("CRM Lead", {"sp_kod": s.aday_kodu}, "lead_owner") or s.olusturan
    if not frappe.db.get_value("User", kullanici, "enabled"):
        raise gecersiz()
    return kullanici


def _aday(b: Baglam, s) -> dict:
    a = Depo(b).bul("aday", s.aday_kodu)
    if not a or not _randevu_verilebilir(a):
        raise gecersiz()
    return a


def _randevu_ani(a: dict) -> datetime.datetime | None:
    """Adayın bekleyen randevusu. Temsilcinin telefonda verdiği randevu da burada görünür."""
    if a["tanisma"] != "planlandi":
        return None
    # Aday yukarıda temsilcinin görme kuralından geçti.
    gun_ = frappe.db.get_value(
        GOREV,
        {"reference_doctype": "CRM Lead", "reference_docname": a["_ad"], "sp_durum_grubu": "tanisma", "status": ("not in", ("Done", "Canceled")), "due_date": (">=", simdi())},
        "due_date",
        order_by="creation desc",
    )
    an = frappe.utils.get_datetime(gun_) if gun_ else None
    return an if an and (an.hour, an.minute) != (0, 0) else None


def _gorusme_adi(b: Baglam) -> str:
    return "Demo görüşmesi" if durum_gruplari.kol(b.proje) == "segika" else "Kurulum görüşmesi"


def _an_metni(an: datetime.datetime) -> str:
    return f"{gun_metni(an.date().isoformat())} günü saat {an:%H:%M}"


def _temsilci_olarak(belirtec: str, is_):
    """İşi adayın temsilcisinin o günkü yetkisiyle yapar. Projeden çıkarılan kişinin bağlantısı da çalışmaz."""
    s = _satir_oku(belirtec)
    with _sahibi_olarak(_temsilci(s)):
        try:
            b = crm_baglami()
            yazma_izni(b, "kayit")
            return is_(b, _aday(b, s))
        except (ApiHatasi, frappe.PermissionError) as hata:
            if isinstance(hata, ApiHatasi) and hata.durum not in (401, 403):
                raise
            # Temsilcinin yetki sorunu müşteriye söylenmez.
            frappe.clear_messages()
            raise gecersiz() from hata


@rate_limit(limit=ACIK_UC_SINIRI, seconds=ACIK_UC_SURESI)
def _sinirli(is_):
    return is_()


def _sayacla(is_):
    # Sayacın adı sabittir. İstemci sorguya başka bir `cmd` yazarak yeni sayaç açamaz.
    onceki = frappe.local.form_dict.get("cmd")
    frappe.local.form_dict["cmd"] = SAYAC_ADI
    try:
        return _sinirli(is_)
    except frappe.RateLimitExceededError as hata:
        frappe.clear_messages()
        raise cok_istek() from hata
    finally:
        frappe.local.form_dict["cmd"] = onceki


def sayfa(belirtec: str, gun_: str | None = None, degistir: bool = False, uyari: str | None = None, csrf: str | None = None) -> str:
    """Müşterinin sayfası. Randevu varsa randevuyu, yoksa boş saatleri gösterir.

    `csrf` yalnız oturumu açık kişide doludur. Kendi bağlantısını deneyen temsilciden Frappe formda bu değeri ister.
    """

    def oku(b: Baglam, a: dict) -> str:
        an = _randevu_ani(a)
        if an and not degistir and not uyari:
            return _randevu_sayfasi(b, belirtec, an)
        return _secim_sayfasi(b, belirtec, bos_saatler(b.kullanici, a["_ad"]), gun_, an, uyari, csrf)

    return _sayacla(lambda: _temsilci_olarak(belirtec, oku))


def takvim_dosyasi(belirtec: str) -> str:
    """Randevunun takvim dosyası. iPhone, Mac, Windows ve Android takvimleri bu dosyayı açar."""

    def oku(b: Baglam, a: dict) -> str:
        an = _randevu_ani(a)
        if not an:
            raise gecersiz()
        dilim = ZoneInfo(frappe.utils.get_system_timezone())
        satirlar = [
            "BEGIN:VCALENDAR",
            "VERSION:2.0",
            "PRODID:-//Sales Partner Core//Randevu//TR",
            "CALSCALE:GREGORIAN",
            "METHOD:PUBLISH",
            "BEGIN:VEVENT",
            f"UID:randevu-{ozet(belirtec)[:32]}@{frappe.local.site}",
            # Müşteri saati değiştirip dosyayı yeniden açarsa takvim eski kaydı günceller.
            f"SEQUENCE:{int(datetime.datetime.now(datetime.timezone.utc).timestamp())}",
            f"DTSTAMP:{datetime.datetime.now(datetime.timezone.utc):%Y%m%dT%H%M%SZ}",
            f"DTSTART:{_utc(an, dilim)}",
            f"DTEND:{_utc(an + SURE, dilim)}",
            f"SUMMARY:{_kacir(_takvim_basligi(b))}",
            f"DESCRIPTION:{_kacir(_takvim_aciklamasi(b, belirtec))}",
            "BEGIN:VALARM",
            "ACTION:DISPLAY",
            f"DESCRIPTION:{_kacir(_takvim_basligi(b))}",
            "TRIGGER:-PT1H",
            "END:VALARM",
            "END:VEVENT",
            "END:VCALENDAR",
        ]
        return "".join(_katla(s) + "\r\n" for s in satirlar)

    return _sayacla(lambda: _temsilci_olarak(belirtec, oku))


def _kilit_adi(kullanici: str) -> str:
    return "sp-randevu-" + hashlib.sha256(f"{frappe.local.site}:{kullanici}".encode()).hexdigest()[:40]


def temsilciyi_kilitle(kullanici: str) -> None:
    """Aynı temsilcinin iki müşterisi sırayla işlenir. Kilitten sonra güncel kayıtlar okunur."""
    if not frappe.db.sql("select get_lock(%s, %s)", (_kilit_adi(kullanici), KILIT_BEKLEME_SANIYESI))[0][0]:
        # Saat boş olabilir. 503 geçicidir: telefon aynı isteği kendisi yeniden gönderir.
        raise ApiHatasi(503, "takvim-mesgul", "Takvim şu an meşgul. Biraz sonra yeniden deneyin.")
    # Veritabanı bir işlemde hep ilk okumadaki görüntüyü verir. Geri alma yeni görüntüyü açar. Henüz hiçbir şey yazılmadı.
    frappe.db.rollback()


def temsilciyi_birak(kullanici: str) -> None:
    frappe.db.sql("select release_lock(%s)", (_kilit_adi(kullanici),))


def _gunluk_siniri_denetle(aday_kodu: str) -> None:
    anahtar = f"sp_randevu_secimi:{aday_kodu}:{bugun()}"
    sayi = (frappe.cache().get_value(anahtar, expires=True) or 0) + 1
    if sayi > GUNLUK_SECIM_SINIRI:
        raise ApiHatasi(429, "cok-istek", "Bugün saati çok kez değiştirdiniz. Size bağlantıyı gönderen kişiyi arayın.")
    frappe.cache().set_value(anahtar, sayi, expires_in_sec=86400)


def sec(belirtec: str, secim: str | None) -> None:
    """Müşterinin seçtiği saati yazar. Saat o anda boş değilse 409 verir."""

    def yaz(b: Baglam, a: dict) -> None:
        tarih, _, saat = str(secim or "").partition(" ")
        if saat not in bos_saatler(b.kullanici, a["_ad"]).get(tarih, []):
            raise dolu()
        an = datetime.datetime.fromisoformat(f"{tarih} {saat}")
        if an == _randevu_ani(a):
            # Müşteri aynı saati yeniden seçti. Yeni görev açılmaz ve kimseye haber gitmez.
            return
        _gunluk_siniri_denetle(a["kod"])
        govde = {"grup": "tanisma", "durum": "planlandi", "cevaplar": {"tarih": tarih, "saat": saat}, "surum": a["surum"]}
        aday_durumu.durum_yaz(b, a["kod"], govde, musteri_randevusu=_an_metni(an))
        # Olayı müşteri yaptı. Bu yüzden temsilci de haber alır.
        bildirim.bildirim_yaz(b.kullanici, "atama", f"“{a['ad']}” adlı aday {_an_metni(an)} için randevu aldı.", "aday", a["kod"])

    def is_() -> None:
        kullanici = _temsilci(_satir_oku(belirtec))
        temsilciyi_kilitle(kullanici)
        try:
            _temsilci_olarak(belirtec, yaz)
            # Kilit, kayıt kesinleştikten sonra açılır. Sıradaki müşteri bu randevuyu görür.
            frappe.db.commit()
        finally:
            temsilciyi_birak(kullanici)

    _sayacla(is_)


# --- Sayfanın çizimi ----------------------------------------------------------------------

STIL = """
*{box-sizing:border-box}
body{margin:0;background:var(--zemin);color:var(--murekkep);font:400 1rem/1.5 Roboto,system-ui,-apple-system,"Segoe UI",Arial,sans-serif}
main{max-width:34rem;margin:0 auto;padding:1.5rem max(1rem,env(safe-area-inset-right)) 2rem max(1rem,env(safe-area-inset-left))}
.marka{margin:0 0 1.5rem;font-weight:700;color:var(--ana)}
h1{margin:0 0 .5rem;font-size:1.5rem;line-height:1.25}
h2{margin:1.75rem 0 .75rem;font-size:1.125rem;scroll-margin-top:1rem}
p{margin:0 0 .75rem}
.soluk{color:var(--soluk)}
.uyari{padding:.75rem 1rem;border-radius:.5rem;background:#fdecea;color:#7a1c14;font-weight:500}
.gunler,.saatler{display:grid;gap:.5rem;margin:0;padding:0;border:0;list-style:none}
.gunler{grid-template-columns:repeat(auto-fill,minmax(8.25rem,1fr))}
.saatler{grid-template-columns:repeat(auto-fill,minmax(5rem,1fr))}
.gunler a,.saatler label,.dugme{border:1px solid var(--sinir)}
.gunler a,.saatler label{display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:3rem;padding:.375rem .5rem;border-radius:.5rem;background:var(--yuzey);color:inherit;text-align:center;text-decoration:none;cursor:pointer}
.gunler span{font-size:.875rem;color:var(--soluk)}
.gunler a[aria-current],.gunler a[aria-current] span,.saatler input:checked+label{background:var(--ana);border-color:var(--ana);color:#fff}
.saatler div{position:relative}
.saatler input{position:absolute;inset:0;width:100%;height:100%;margin:0;font:inherit;opacity:0;cursor:pointer}
.dugme{display:flex;align-items:center;justify-content:center;width:100%;min-height:3rem;margin-top:.75rem;padding:.5rem 1rem;border-radius:.5rem;background:var(--yuzey);color:var(--ana);font:inherit;font-weight:700;text-align:center;text-decoration:none;cursor:pointer}
.dugme.birincil{background:var(--ana);border-color:var(--ana);color:#fff}
.alt{position:sticky;bottom:0;padding:.25rem 0 max(.75rem,env(safe-area-inset-bottom));background:var(--zemin)}
.buyuk{font-size:1.25rem;font-weight:700;line-height:1.35}
a:hover,.dugme:hover,.saatler div:hover label{text-decoration:underline}
:focus{outline:0}
a:focus-visible,.dugme:focus-visible,.saatler input:focus-visible+label{text-decoration:underline;text-decoration-thickness:3px;text-underline-offset:4px}
@media (forced-colors:active){a:focus-visible,.dugme:focus-visible,.saatler input:focus-visible+label{outline:2px solid CanvasText}.gunler a[aria-current],.saatler input:checked+label{background:Highlight;color:HighlightText;forced-color-adjust:none}}
"""


def _belge(kol: str | None, baslik: str, govde: str) -> str:
    r = eposta_sablonu.renkler({"proje": kol})
    renkler = f":root{{--zemin:{r['zemin']};--yuzey:{r['yuzey']};--murekkep:{r['murekkep']};--soluk:{r['soluk']};--ana:{r['yesil']};--sinir:#7d899c}}"
    return (
        '<!doctype html><html lang="tr"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex">'
        f"<title>{escape_html(baslik)}</title><style>{renkler}{STIL}</style></head><body><main>{govde}</main></body></html>"
    )


def _marka(b: Baglam) -> str:
    from sales_partner_core.rest import proje_adi

    return proje_adi(b.proje) or eposta_sablonu.marka(durum_gruplari.kol(b.proje))


def _bag(belirtec: str, **sorgu) -> str:
    return escape_html("?" + urlencode({"yol": f"randevu/{belirtec}", **sorgu}, safe="/"))


def _secim_sayfasi(
    b: Baglam, belirtec: str, gunler: dict, gun_: str | None, an: datetime.datetime | None, uyari: str | None, csrf: str | None
) -> str:
    baslik = f"{_gorusme_adi(b)} için saat seçin"
    parcalar = [
        f'<p class="marka">{escape_html(_marka(b))}</p><h1>{baslik}</h1>',
        f'<p class="soluk">Görüşmeyi {escape_html(b.ad)} yapacak. Görüşme yaklaşık {SAATLI_GOREV_DAKIKASI} dakika sürer.</p>',
    ]
    if uyari:
        parcalar.append(f'<p class="uyari" role="alert">{escape_html(uyari)}</p>')
    if an:
        parcalar.append(f"<p>Şimdiki randevunuz {_an_metni(an)}. Yeni saat seçerseniz eski randevu silinir.</p>")
    if not gunler:
        parcalar.append("<p>Önümüzdeki iki haftada boş saat yok. Size bağlantıyı gönderen kişiyi arayın.</p>")
        return _belge(durum_gruplari.kol(b.proje), baslik, "".join(parcalar))
    secili = gun_ if gun_ in gunler else next(iter(gunler))
    ek = {"degistir": "1"} if an else {}
    parcalar.append('<h2 id="gun">1. Günü seçin</h2><ul class="gunler" aria-labelledby="gun">')
    for tarih in gunler:
        sayi, ay, _, ad = gun_metni(tarih).split(" ")
        simdiki = ' aria-current="date"' if tarih == secili else ""
        parcalar.append(f'<li><a href="{_bag(belirtec, gun=tarih, **ek)}#saat"{simdiki}>{sayi} {ay}<span>{ad}</span></a></li>')
    parcalar.append("</ul>")
    gizli = f'<input type="hidden" name="csrf_token" value="{escape_html(csrf)}">' if csrf else ""
    parcalar.append(
        f'<form method="post" action="{_bag(belirtec)}">{gizli}<h2 id="saat">2. Saati seçin</h2>'
        f'<p class="soluk">{gun_metni(secili)}</p><div class="saatler" role="radiogroup" aria-labelledby="saat">'
    )
    for sira, saat in enumerate(gunler[secili]):
        parcalar.append(
            f'<div><input type="radio" name="an" id="s{sira}" value="{secili} {saat}" required><label for="s{sira}">{saat}</label></div>'
        )
    parcalar.append('</div><div class="alt"><button class="dugme birincil" type="submit">Randevuyu alın</button></div></form>')
    return _belge(durum_gruplari.kol(b.proje), baslik, "".join(parcalar))


def _takvim_basligi(b: Baglam) -> str:
    return f"{_marka(b)}: {_gorusme_adi(b)}"


def _takvim_aciklamasi(b: Baglam, belirtec: str) -> str:
    return f"Görüşmeyi {b.ad} yapacak. Saati değiştirmek için bu sayfayı açın: {sayfa_adresi(belirtec, b.proje)}"


def _randevu_sayfasi(b: Baglam, belirtec: str, an: datetime.datetime) -> str:
    dilim = ZoneInfo(frappe.utils.get_system_timezone())
    bas, bitis = _utc(an, dilim), _utc(an + SURE, dilim)
    ad, aciklama = _takvim_basligi(b), _takvim_aciklamasi(b, belirtec)
    google = "https://calendar.google.com/calendar/render?" + urlencode(
        {"action": "TEMPLATE", "text": ad, "dates": f"{bas}/{bitis}", "details": aciklama}, quote_via=quote
    )
    uzun = [f"{z:%Y-%m-%dT%H:%M:%SZ}" for z in (datetime.datetime.strptime(x, "%Y%m%dT%H%M%SZ") for x in (bas, bitis))]
    outlook = "https://outlook.live.com/calendar/0/deeplink/compose?" + urlencode(
        {"path": "/calendar/action/compose", "rru": "addevent", "subject": ad, "startdt": uzun[0], "enddt": uzun[1], "body": aciklama}, quote_via=quote
    )
    dis = 'target="_blank" rel="noopener noreferrer"'
    govde = (
        f'<p class="marka">{escape_html(_marka(b))}</p><h1>Randevunuz hazır</h1>'
        f'<p class="buyuk">{_an_metni(an)}</p>'
        f'<p class="soluk">{_gorusme_adi(b)}. Görüşmeyi {escape_html(b.ad)} yapacak. Görüşme yaklaşık {SAATLI_GOREV_DAKIKASI} dakika sürer.</p>'
        "<h2>Takviminize ekleyin</h2>"
        f'<a class="dugme birincil" href="{_bag(belirtec + ".ics")}">iPhone, Mac ya da Windows takvimi</a>'
        f'<a class="dugme" href="{escape_html(google)}" {dis}>Google ya da Android takvimi</a>'
        f'<a class="dugme" href="{escape_html(outlook)}" {dis}>Outlook.com takvimi</a>'
        "<h2>Bu saat size uymuyor mu?</h2>"
        f'<a class="dugme" href="{_bag(belirtec, degistir="1")}">Başka saat seçin</a>'
    )
    return _belge(durum_gruplari.kol(b.proje), "Randevunuz hazır", govde)


def hata_sayfasi(hata: ApiHatasi) -> str:
    """Hangi projenin bağlantısı olduğu bilinmez. Bu yüzden sayfa marka taşımaz."""
    baslik = "Çok fazla istek geldi" if hata.durum == 429 else "Bağlantı çalışmıyor"
    return _belge(None, baslik, f"<h1>{baslik}</h1><p>{escape_html(hata.mesaj)}</p>")
