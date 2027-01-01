"""CRM uçlarının yol tablosu. `rest.py` bu tabloyu kendi tablosuna ekler.

Her uç önce oturumu ve rolü denetler. İş kuralı ilgili modüldedir.
Frappe'nin izin ve doğrulama hataları burada sözleşmenin `{kod, mesaj}` gövdesine çevrilir.
Eksik sütun ve eksik tablo hatası 409 `kurulum-eksik` olur. Uç bu durumda 500 dönmez.
"""

import json
import re

import frappe
from werkzeug.wrappers import Response

from sales_partner_core.baglam import ApiHatasi
from sales_partner_core.crm import (
    abonelik,
    aday_durumu,
    aday_sirasi,
    aktarim,
    aktarim_esleme,
    aktarim_isi,
    anlik_bildirim,
    arama,
    baglanti,
    benzer_birlestirme,
    bildirim,
    bildirim_tercihi,
    bolge,
    denetim,
    destek,
    ekler,
    eposta,
    eposta_sonucu,
    firsat_sirasi,
    gorunum,
    gorusme_sonucu,
    hizli_kayit,
    is_cizelgesi,
    istek_tekrari,
    kayit_ekleme,
    kayit_kisileri,
    kayitlar,
    kayitli_gorunum,
    kural_ayari,
    liste_sayfalari,
    menu_tercihi,
    mukerrer,
    musteri_eslesme,
    ozel_alan,
    pano_gruplari,
    posta_kutusu,
    randevu,
    rehber,
    silme,
    takvim_aboneligi,
    takvim_bildirimi,
    teklif,
    teklif_baglantisi,
    teklif_islemleri,
    teklif_karari,
    teklif_onayi,
    temsilci_raporu,
    toplu_islem,
    urun,
    yazi_duzeltme,
    yonetim,
)
from sales_partner_core.crm.yetki import IZIN_YOK, crm_baglami, ekran_izinleri

ORNEK_VERI_AYARI = "sp_crm_ornek_veri"
KURULUM_EKSIK = "Sunucu kurulumu eksik. Yöneticinize haber verin."
KOD = r"(?P<kod>[A-Za-z0-9._@+-]+)"
# Silinebilen kayıt türleri. Not, görüşme ve özel alanın kendi uçları vardır.
SILINEN_TUR = r"(?P<tur>adaylar|firsatlar|kisiler|kurumlar|gorevler|teklifler|urunler|destek/talepler)"


def ornek_veri_mi() -> bool:
    """Örnek CRM verisi yüklü mü? Yüklüyse yanıtlar `X-Ornek-Veri: 1` başlığını taşır."""
    return bool(frappe.db.get_default(ORNEK_VERI_AYARI))


def _json(govde, durum: int = 200) -> Response:
    yanit = Response(
        json.dumps(govde, ensure_ascii=False), status=durum, content_type="application/json; charset=utf-8"
    )
    yanit.headers["Cache-Control"] = "no-store"
    return yanit


def _govde():
    try:
        ham = frappe.request.get_data(as_text=True)
        return json.loads(ham) if ham else None
    except (ValueError, TypeError):
        return None


def _sorgu(ad: str):
    return frappe.request.args.get(ad)


def frappe_hatasini_cevir(hata: Exception) -> ApiHatasi:
    """Frappe'nin izin ve doğrulama hatasını sözleşmenin hata gövdesine çevirir."""
    # Frappe hatayı ayrıca ileti kutusuna yazar. Yanıt bu uygulamanın gövdesidir, kutu boşaltılır.
    frappe.clear_messages()
    if isinstance(hata, frappe.PermissionError):
        return ApiHatasi(403, "yetki-yok", IZIN_YOK)
    if isinstance(hata, frappe.InvalidPhoneNumberError):
        return ApiHatasi(400, "alan-gecersiz", "Telefon alanını düzeltin.")
    if isinstance(hata, frappe.InvalidEmailAddressError):
        return ApiHatasi(400, "alan-gecersiz", "E-posta alanını düzeltin.")
    if isinstance(hata, frappe.TimestampMismatchError):
        return kayitlar.surum_eski()
    return ApiHatasi(400, "alan-gecersiz", "Kayıt bu hâliyle kaydedilemedi. Bilgileri denetleyin.")


# Bu yollar gizli belirteç taşır. Belirteç hata kaydına yazılmaz.
BELIRTECLI_YOL = re.compile(r"^/?(takvim-aboneligi|teklif-baglantisi|teklif|randevu)/.*", re.DOTALL)


def sema_hatasi_mi(hata: Exception) -> bool:
    """Hata eksik sütun ya da eksik tablo hatası mı? MariaDB'de kodlar 1054 ve 1146'dır."""
    return bool(frappe.db.is_missing_column(hata) or frappe.db.is_table_missing(hata))


def kurulum_eksik(hata: Exception) -> ApiHatasi:
    """Veritabanı şeması eksikken 409 hatasını hazırlar. Yazıları geri alır ve ayrıntıyı hata kaydına yazar.

    Ölçülen durum: tradehub_core'un `before_insert` kancası `User.tradehub_tenant` sütununu okur.
    Sütunu bir yama ekler. Yama çalışmadıysa CRM yazması MariaDB 1054 hatası verir.
    Hata kaydına istek gövdesi, sorgu değeri ve gizli bilgi yazılmaz.
    """
    frappe.db.rollback()
    frappe.clear_messages()
    istek = getattr(frappe.local, "request", None)
    adres = BELIRTECLI_YOL.sub(r"\1/***", str(istek.args.get("yol") or "")) if istek else ""
    yol = f"{istek.method} {adres[:140]}" if istek else "istek yok"
    ayrinti = f"Uç: {yol}\nHata: {type(hata).__name__} {hata}\n\n{frappe.get_traceback()}"
    try:
        frappe.log_error(title="CRM ucu: veritabanı şeması eksik", message=ayrinti)
        # Yazılar yukarıda geri alındı. Burada yalnız hata kaydı kesinleşir.
        # Kesinleşmezse yönlendiricinin geri alması hata kaydını da siler.
        frappe.db.commit()
    except Exception:
        # Hata kaydı da başka uygulamaların kancalarından geçer. Kayıt yazılamazsa yanıt yine 409 olur.
        # Ayrıntı bu durumda sunucunun günlük dosyasına yazılır.
        frappe.db.rollback()
        frappe.logger("sales_partner_core").exception("CRM ucu: veritabanı şeması eksik. %s", yol)
    return ApiHatasi(409, "kurulum-eksik", KURULUM_EKSIK)


def _calistir(is_):
    """İşi çalıştırır ve Frappe hatalarını sözleşmenin hatasına çevirir."""
    try:
        return is_()
    except (frappe.PermissionError, frappe.ValidationError) as hata:
        # Yönlendirici `ApiHatasi` görünce yazıları geri alır.
        raise frappe_hatasini_cevir(hata) from hata
    except (frappe.db.OperationalError, frappe.db.ProgrammingError) as hata:
        # Yalnız şema hatası ele alınır. Kilit ve bağlantı hatası gibi diğer hatalar olduğu gibi çıkar.
        if not sema_hatasi_mi(hata):
            raise
        raise kurulum_eksik(hata) from hata


def uc(is_, durum: int = 200, govdeli: bool = False, sorgu: tuple[str, ...] = (), anahtarli: bool = False):
    """İşi uç işlevine çevirir. İş `(b, [yol değişkeni], [sorgu değerleri], [istek anahtarı], [gövde])` alır.

    `anahtarli` uç `Idempotency-Key` başlığını da okur. Aynı anahtar ikinci kaydı açmaz: `istek_tekrari.py`.
    """

    def calis(**yol) -> Response:
        b = crm_baglami()
        girdiler = [*yol.values(), *(_sorgu(ad) for ad in sorgu)]
        if anahtarli:
            girdiler.append(frappe.get_request_header(istek_tekrari.BASLIK))
        if govdeli:
            girdiler.append(_govde())
        return _calistir(lambda: _json(is_(b, *girdiler), durum))

    return calis


def not_sil(kod: str) -> Response:
    """Notu siler. Silinen kayıt tablosu daha kurulmadıysa yanıtın gövdesi yoktur: `silme.not_sil`."""
    b = crm_baglami()
    sonuc = _calistir(lambda: silme.not_sil(b, kod, _sorgu("surum")))
    if sonuc is not None:
        return _json(sonuc)
    yanit = Response(status=204)
    yanit.headers["Cache-Control"] = "no-store"
    return yanit


def disa_aktar(**_) -> Response:
    """CSV ya da Excel dosyası döner. Gövde JSON değildir. `bicim` sorgusu dosyanın türünü seçer."""
    b = crm_baglami()
    dosya, icerik = _calistir(lambda: aktarim.disa_aktar(b, *(_sorgu(ad) for ad in ("tur", "bicim", "durum", "ara", "kosul", "sirala", "adim"))))
    # Dışa aktarma denetim kaydına bir satır yazar. Frappe `GET` isteğinin yazdıklarını geri alır.
    # Bu bayrak Frappe'ye bu isteğin yazısını kesinleştirmesini söyler. Bayrak yalnız dosya hazırlandıysa kalkar.
    frappe.local.flags.commit = True
    return _tablo_dosyasi(dosya, icerik)


def ice_aktarma_sablonu(**_) -> Response:
    """İçe aktarmanın örnek dosyası. `bicim` sorgusu dosyanın türünü seçer."""
    b = crm_baglami()
    return _tablo_dosyasi(*_calistir(lambda: aktarim_esleme.sablon(b, _sorgu("liste"), _sorgu("bicim"))))


def _tablo_dosyasi(dosya: str, icerik: str | bytes) -> Response:
    """CSV ya da Excel dosyasının yanıtı. Excel içeriği bayttır."""
    if isinstance(icerik, bytes):
        yanit = Response(icerik, status=200, content_type=aktarim.XLSX_TURU)
    else:
        yanit = Response(icerik.encode("utf-8"), status=200, content_type=aktarim.CSV_TURU)
    yanit.headers["Content-Disposition"] = f'attachment; filename="{dosya}"'
    yanit.headers["Cache-Control"] = "no-store"
    return yanit


def teklif_pdf(kod: str) -> Response:
    """Teklifin PDF dosyasını döner."""
    b = crm_baglami()
    dosya, icerik = _calistir(lambda: eposta.teklif_pdf(b, kod))
    yanit = Response(icerik, status=200, content_type="application/pdf")
    yanit.headers["Content-Disposition"] = f'inline; filename="{dosya}"'
    yanit.headers["Cache-Control"] = "no-store"
    return yanit


def eposta_gonder(**_) -> Response:
    """E-postayı kuyruğa alır. Aynı `Idempotency-Key` ikinci e-postayı göndermez."""
    b = crm_baglami()
    anahtar = frappe.get_request_header("Idempotency-Key")
    return _json(_calistir(lambda: eposta.gonder(b, _govde(), anahtar)), 202)


def _yuklenen_dosya() -> tuple[str | None, bytes | None]:
    """Çok parçalı gövdedeki `dosya` alanını okur. Dosya yoksa `(None, None)` döner."""
    dosya = frappe.request.files.get("dosya")
    if dosya is None:
        return None, None
    # Sınırdan büyük dosyanın tamamı belleğe alınmaz. Bir bayt fazlası okunur, sınır aşımı bununla anlaşılır.
    return dosya.filename, dosya.stream.read(ekler.EN_BUYUK + 1)


def ek_ekle(**_) -> Response:
    """Kayda dosya ekler. Gövde çok parçalıdır: `kayit_turu`, `kayit_kodu` ve `dosya`.

    Kartvizit fotoğrafında `kartvizit`, `kart_kimligi`, `kart_yuzu` ve `kart_kisisi` alanları da gelir.
    """
    b = crm_baglami()
    form = frappe.request.form
    ad, icerik = _yuklenen_dosya()
    anahtar = frappe.get_request_header(istek_tekrari.BASLIK)
    kayit = (form.get("kayit_turu"), form.get("kayit_kodu"))
    kart = None
    if form.get("kartvizit") == "true":
        kart = {"kimlik": form.get("kart_kimligi"), "yuz": form.get("kart_yuzu"), "kisi": form.get("kart_kisisi")}
    sonuc = _calistir(lambda: hizli_kayit.ek_ekle(b, anahtar, *kayit, ad, icerik, kart))
    return _json(sonuc, 201)


def ek_indir(kod: str) -> Response:
    """Dosyayı indirir. Tarayıcı dosyayı açmaz ve içerik türünü kendisi tahmin etmez."""
    b = crm_baglami()
    ad, icerik = _calistir(lambda: ekler.ek_indir(b, kod))
    yanit = Response(icerik, status=200, content_type="application/octet-stream")
    yanit.headers["Content-Disposition"] = ekler.indirme_basligi(ad)
    yanit.headers["X-Content-Type-Options"] = "nosniff"
    yanit.headers["Cache-Control"] = "no-store"
    return yanit


def ek_sil(kod: str) -> Response:
    """Dosyayı siler. Yanıtın gövdesi yoktur."""
    b = crm_baglami()
    _calistir(lambda: ekler.ek_sil(b, kod))
    yanit = Response(status=204)
    yanit.headers["Cache-Control"] = "no-store"
    return yanit


def teklif_baglantisi_iptal(kod: str) -> Response:
    """Teklifin web bağlantısını iptal eder. Yanıtın gövdesi yoktur."""
    b = crm_baglami()
    _calistir(lambda: teklif_baglantisi.baglanti_iptal(b, kod))
    yanit = Response(status=204)
    yanit.headers["Cache-Control"] = "no-store"
    return yanit


def _acik_json(is_) -> Response:
    """Müşterinin açık ucunun JSON yanıtı. Yanıt önbelleğe alınmaz ve adresi başka siteye sızdırmaz."""
    try:
        yanit = _json(_calistir(is_))
    except ApiHatasi as hata:
        # Hata yanıtı da aynı başlıkları taşır. Yönlendiricinin genel hata yanıtı bu başlıkları yazmaz.
        frappe.db.rollback()
        yanit = _json({"kod": hata.kod, "mesaj": hata.mesaj}, hata.durum)
    acik_basliklari_ekle(yanit)
    return yanit


def acik_teklif(belirtec: str) -> Response:
    """Web bağlantısıyla teklif belgesini döner. Bu uç oturum istemez."""
    return _acik_json(lambda: teklif_onayi.acik_teklif(belirtec))


def acik_teklif_onayi(belirtec: str) -> Response:
    """Müşterinin onayını yazar. Bu uç oturum istemez."""
    def is_():
        govde = kayitlar.nesne(_govde())
        return teklif_onayi.onayla(belirtec, govde.get("belge_surumu"), govde.get("paket"))

    return _acik_json(is_)


def acik_takvim(belirtec: str) -> Response:
    """Kullanıcının görevlerini takvim dosyası olarak döner. Takvim uygulaması oturum açamaz, uç belirteçle korunur."""
    try:
        yanit = Response(_calistir(lambda: takvim_aboneligi.acik_takvim(belirtec)).encode("utf-8"), status=200, content_type="text/calendar; charset=utf-8")
        yanit.headers["Content-Disposition"] = 'inline; filename="crm-gorevleri.ics"'
        yanit.headers["X-Content-Type-Options"] = "nosniff"
    except ApiHatasi as hata:
        frappe.db.rollback()
        yanit = _json({"kod": hata.kod, "mesaj": hata.mesaj}, hata.durum)
    acik_basliklari_ekle(yanit)
    return yanit


def randevu_baglantisi_iptal(kod: str) -> Response:
    """Adayın randevu bağlantısını iptal eder. Yanıtın gövdesi yoktur."""
    b = crm_baglami()
    _calistir(lambda: randevu.baglanti_iptal(b, kod))
    yanit = Response(status=204)
    yanit.headers["Cache-Control"] = "no-store"
    return yanit


# Randevu sayfası betik çalıştırmaz, dışarıdan dosya almaz ve başka sitenin içine gömülemez.
RANDEVU_SAYFASI_IZNI = "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"


def _html(govde: str, durum: int = 200, izin: str = RANDEVU_SAYFASI_IZNI) -> Response:
    yanit = Response(govde, status=durum, content_type="text/html; charset=utf-8")
    yanit.headers["Content-Security-Policy"] = izin
    yanit.headers["X-Content-Type-Options"] = "nosniff"
    acik_basliklari_ekle(yanit)
    return yanit


# Teklif belgesi yazı tipini ve logoyu kendi içinde taşır. Belge bu sitenin çerezlerine ve sayfalarına ulaşamaz.
TEKLIF_SAYFASI_IZNI = "sandbox allow-popups; default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; frame-ancestors 'none'"


def acik_teklif_sayfasi(belirtec: str) -> Response:
    """Teklif belgesini müşteriye sayfa olarak gösterir. Oturum istemez."""
    try:
        return _html(_calistir(lambda: teklif_onayi.belge_sayfasi(belirtec)), izin=TEKLIF_SAYFASI_IZNI)
    except ApiHatasi as hata:
        frappe.db.rollback()
        return _html(randevu.hata_sayfasi(hata), hata.durum)


def _paket_sirasi(deger: str | None) -> int | None:
    """Form ve adres değeri metindir. Sıra yalnız rakamsa sayıya çevrilir."""
    deger = deger or ""
    return int(deger) if deger.isascii() and deger.isdigit() and len(deger) < 5 else None


def teklif_onay_sayfasi(belirtec: str) -> Response:
    """Müşterinin onay adımı. Oturum istemez. Sayfayı açmak teklifi onaylamaz."""
    csrf = _csrf()
    try:
        ikinci_adim, surum = _sorgu("adim") == "onay", _sorgu("surum")
        return _html(
            _calistir(
                lambda: teklif_onayi.onay_sayfasi(
                    belirtec, csrf=csrf, paket=_paket_sirasi(_sorgu("paket")), ikinci_adim=ikinci_adim, surum=surum
                )
            )
        )
    except ApiHatasi as hata:
        frappe.db.rollback()
        return _html(randevu.hata_sayfasi(hata), hata.durum)


def teklif_onayla(belirtec: str) -> Response:
    """Müşterinin onayını yazar ve sayfaya geri döndürür. Sayfayı yenilemek formu yeniden göndermez."""
    csrf, surum, paket = _csrf(), frappe.request.form.get("belge_surumu"), _paket_sirasi(frappe.request.form.get("paket"))
    try:
        try:
            _calistir(lambda: teklif_onayi.onayla(belirtec, surum, paket))
        except ApiHatasi as hata:
            # Paket seçilmediyse de sayfa uyarıyla yeniden açılır.
            if hata.durum != 409 and hata.kod != "paket-secin":
                raise
            frappe.db.rollback()
            uyari, kod = hata.mesaj, hata.durum
            return _html(_calistir(lambda: teklif_onayi.onay_sayfasi(belirtec, uyari=uyari, csrf=csrf)), kod)
    except ApiHatasi as hata:
        frappe.db.rollback()
        return _html(randevu.hata_sayfasi(hata), hata.durum)
    yanit = Response(status=303)
    yanit.headers["Location"] = f"?yol=teklif/{belirtec}/onay"
    acik_basliklari_ekle(yanit)
    return yanit


def _csrf() -> str | None:
    return frappe.sessions.get_csrf_token() if frappe.session.user != "Guest" else None


def acik_randevu(belirtec: str) -> Response:
    """Müşterinin randevu sayfası. Oturum istemez."""
    csrf = _csrf()
    try:
        return _html(_calistir(lambda: randevu.sayfa(belirtec, _sorgu("gun"), _sorgu("degistir") == "1", csrf=csrf)))
    except ApiHatasi as hata:
        frappe.db.rollback()
        return _html(randevu.hata_sayfasi(hata), hata.durum)


def randevu_sec(belirtec: str) -> Response:
    """Müşterinin seçtiği saati yazar ve sayfaya geri döndürür. Sayfayı yenilemek formu yeniden göndermez."""
    csrf, secim = _csrf(), frappe.request.form.get("an")
    try:
        try:
            _calistir(lambda: randevu.sec(belirtec, secim))
        except ApiHatasi as hata:
            if hata.durum != 409:
                raise
            # Saat o arada dolduysa müşteri aynı günün kalan saatlerini görür.
            frappe.db.rollback()
            return _html(_calistir(lambda: randevu.sayfa(belirtec, str(secim or "")[:10], uyari=randevu.dolu().mesaj, csrf=csrf)), 409)
    except ApiHatasi as hata:
        frappe.db.rollback()
        return _html(randevu.hata_sayfasi(hata), hata.durum)
    yanit = Response(status=303)
    yanit.headers["Location"] = f"?yol=randevu/{belirtec}"
    acik_basliklari_ekle(yanit)
    return yanit


def acik_randevu_takvimi(belirtec: str) -> Response:
    """Randevunun takvim dosyası."""
    try:
        dosya = _calistir(lambda: randevu.takvim_dosyasi(belirtec))
    except ApiHatasi as hata:
        frappe.db.rollback()
        return _html(randevu.hata_sayfasi(hata), hata.durum)
    yanit = Response(dosya.encode("utf-8"), status=200, content_type="text/calendar; charset=utf-8")
    yanit.headers["Content-Disposition"] = 'inline; filename="randevu.ics"'
    yanit.headers["X-Content-Type-Options"] = "nosniff"
    acik_basliklari_ekle(yanit)
    return yanit


def microsoft_bildirimi() -> Response:
    """Microsoft Takvim'in değişiklik haberi. Uç oturum istemez. Yanıt haberin tanınıp tanınmadığını söylemez."""
    dogrulama = _sorgu("validationToken")
    if dogrulama is not None:
        metin = takvim_bildirimi.dogrulama_yaniti(dogrulama)
        yanit = Response(metin or "", status=200 if metin else 400, content_type="text/plain; charset=utf-8")
        yanit.headers["X-Content-Type-Options"] = "nosniff"
    else:
        _calistir(lambda: takvim_bildirimi.sayacla(lambda: takvim_bildirimi.haberleri_al(_govde())))
        yanit = Response(status=202)
    acik_basliklari_ekle(yanit)
    return yanit


def acik_basliklari_ekle(yanit: Response) -> None:
    yanit.headers["Cache-Control"] = "no-store"
    yanit.headers["Referrer-Policy"] = "no-referrer"
    yanit.headers["X-Robots-Tag"] = "noindex"
    if ornek_veri_mi():
        yanit.headers["X-Ornek-Veri"] = "1"


def hazir_yanit_sil(kod: str) -> Response:
    """Hazır yanıtı siler. Yanıtın gövdesi yoktur."""
    b = crm_baglami()
    _calistir(lambda: destek.hazir_yanit_sil(b, kod))
    yanit = Response(status=204)
    yanit.headers["Cache-Control"] = "no-store"
    return yanit


YOLLAR = [
    ("GET", r"crm/sema/(?P<form>[a-z-]+)", uc(kayitlar.sema_getir)),
    ("GET", r"crm/sorumlular", uc(kayitlar.sorumlu_listesi)),
    # Altı liste `sayfa`, `sayfa_boyutu` ve `ara` değerlerini alır. Değerler yoksa yanıt eskisiyle aynıdır.
    # Filtre penceresinin ve sütun seçiminin alanları: `liste_alanlari.py`.
    # İl, ilçe ve iş merkezi listesi. Form önerileri buradan gelir. Kayıt bilgisi taşımaz.
    ("GET", r"crm/bolgeler", uc(lambda b: bolge.bolgeler())),
    ("GET", r"crm/liste-alanlari", uc(liste_sayfalari.liste_alanlari_getir, sorgu=("liste",))),
    (
        "GET",
        r"crm/liste-ozeti",
        uc(
            liste_sayfalari.liste_ozeti_getir,
            sorgu=("liste", "kosul", "durum", "ara", "kapsam", "oncelik", "adim", "metin_alani", "alanlar", "metin_baslangici"),
        ),
    ),
    ("GET", r"crm/adaylar", uc(liste_sayfalari.aday_listesi, sorgu=("durum", "sayfa", "sayfa_boyutu", "ara", "kosul", "sirala", "adim"))),
    ("POST", r"crm/adaylar", uc(hizli_kayit.aday_ekle, 201, govdeli=True, anahtarli=True)),
    ("GET", rf"crm/adaylar/{KOD}", uc(kayitlar.aday_getir)),
    ("PATCH", rf"crm/adaylar/{KOD}", uc(kayitlar.aday_guncelle, govdeli=True)),
    # Durum grupları: arama, e-posta, ilgi, demo ya da kurulum, abonelik. Kurallar `durum_gruplari.py` dosyasındadır.
    ("GET", r"crm/durum-gruplari", uc(aday_durumu.katalog)),
    ("POST", rf"crm/adaylar/{KOD}/durum", uc(randevu.durum_sec, govdeli=True)),
    ("GET", rf"crm/adaylar/{KOD}/komsular", uc(aday_sirasi.komsular, sorgu=("durum", "ara", "kosul", "sirala", "adim"))),
    ("POST", rf"crm/adaylar/{KOD}/gorusme-sonucu", uc(gorusme_sonucu.kaydet, govdeli=True)),
    ("GET", rf"crm/adaylar/{KOD}/randevu", uc(randevu.bilgi)),
    ("POST", rf"crm/adaylar/{KOD}/randevu", uc(hizli_kayit.randevu_ver, 201, govdeli=True, anahtarli=True)),
    ("POST", rf"crm/adaylar/{KOD}/ana-kisi", uc(kayit_kisileri.ana_kisi_yap, govdeli=True, anahtarli=True)),
    ("POST", r"crm/kayit-kisileri", uc(kayit_kisileri.kisi_ekle, 201, govdeli=True, anahtarli=True)),
    ("GET", rf"crm/adaylar/{KOD}/bos-saatler", uc(randevu.gunun_bos_saatleri, sorgu=("tarih",))),
    # Müşterinin randevu bağlantısı. Açık uçlar oturum istemez.
    ("POST", rf"crm/adaylar/{KOD}/randevu-baglantisi", uc(randevu.baglanti_olustur)),
    ("DELETE", rf"crm/adaylar/{KOD}/randevu-baglantisi", randevu_baglantisi_iptal),
    ("GET", r"randevu/(?P<belirtec>[^/.]+)\.ics", acik_randevu_takvimi),
    ("GET", r"randevu/(?P<belirtec>[^/.]+)", acik_randevu),
    ("POST", r"randevu/(?P<belirtec>[^/.]+)", randevu_sec),
    # Microsoft Takvim değişikliği bu uca haber verir. Uç oturum istemez, haberin sırrını denetler.
    ("POST", takvim_bildirimi.YOL, microsoft_bildirimi),
    ("POST", rf"crm/adaylar/{KOD}/donustur", uc(kayitlar.aday_donustur, 201, govdeli=True)),
    ("GET", r"crm/firsatlar", uc(liste_sayfalari.firsat_panosu, sorgu=("sayfa", "sayfa_boyutu", "ara", "kosul", "sirala"))),
    ("POST", r"crm/firsatlar", uc(kayitlar.firsat_ekle, 201, govdeli=True)),
    ("GET", rf"crm/firsatlar/{KOD}", uc(kayitlar.firsat_getir)),
    ("GET", rf"crm/firsatlar/{KOD}/komsular", uc(firsat_sirasi.komsular, sorgu=("ara", "kosul", "sirala", "asama"))),
    ("PATCH", rf"crm/firsatlar/{KOD}", uc(kayitlar.firsat_guncelle, govdeli=True)),
    ("GET", r"crm/kisiler", uc(liste_sayfalari.kisi_listesi, sorgu=("sayfa", "sayfa_boyutu", "ara", "kosul", "sirala"))),
    ("POST", r"crm/kisiler", uc(kayit_ekleme.kisi_ekle, 201, govdeli=True)),
    ("GET", rf"crm/kisiler/{KOD}", uc(kayitlar.kisi_getir)),
    ("PATCH", rf"crm/kisiler/{KOD}", uc(kayitlar.kisi_guncelle, govdeli=True)),
    ("GET", rf"crm/kisiler/{KOD}/kart", uc(rehber.kisi_karti)),
    ("GET", r"crm/kurumlar", uc(liste_sayfalari.kurum_listesi, sorgu=("sayfa", "sayfa_boyutu", "ara", "kosul", "sirala"))),
    ("POST", r"crm/kurumlar", uc(kayit_ekleme.kurum_ekle, 201, govdeli=True)),
    ("GET", rf"crm/kurumlar/{KOD}", uc(kayitlar.kurum_getir)),
    ("PATCH", rf"crm/kurumlar/{KOD}", uc(kayitlar.kurum_guncelle, govdeli=True)),
    ("GET", r"crm/gorevler", uc(liste_sayfalari.gorev_listesi, sorgu=("durum", "sayfa", "sayfa_boyutu", "ara", "kosul", "sirala"))),
    ("POST", r"crm/gorevler", uc(kayitlar.gorev_ekle, 201, govdeli=True)),
    ("PATCH", rf"crm/gorevler/{KOD}", uc(kayitlar.gorev_guncelle, govdeli=True)),
    ("POST", r"crm/hareketler", uc(kayitlar.gorusme_ekle, 201, govdeli=True)),
    ("POST", r"crm/notlar", uc(hizli_kayit.not_ekle, 201, govdeli=True, anahtarli=True)),
    ("PATCH", rf"crm/notlar/{KOD}", uc(yazi_duzeltme.not_guncelle, govdeli=True)),
    ("DELETE", rf"crm/notlar/{KOD}", not_sil),
    ("PATCH", rf"crm/hareketler/{KOD}", uc(yazi_duzeltme.gorusme_guncelle, govdeli=True)),
    ("DELETE", rf"crm/hareketler/{KOD}", uc(silme.gorusme_sil, sorgu=("surum",))),
    # Silme ve geri alma. Kuralların hepsi `silme.py` dosyasındadır.
    ("GET", rf"crm/{SILINEN_TUR}/{KOD}/silme-onizleme", uc(silme.onizle)),
    ("DELETE", rf"crm/{SILINEN_TUR}/{KOD}", uc(silme.sil, sorgu=("surum",))),
    ("GET", r"crm/silinenler", uc(silme.silinenler, sorgu=("tur", "sayfa"))),
    ("POST", rf"crm/silinenler/{KOD}/geri-al", uc(silme.geri_al)),
    ("GET", r"crm/hizli-kayit", uc(hizli_kayit.secenekler)),
    ("GET", r"crm/huni", uc(gorunum.huni)),
    ("GET", r"crm/pivot", uc(gorunum.pivot, sorgu=("satir",))),
    ("GET", r"crm/takvim", uc(gorunum.takvim, sorgu=("ay", "kayit_turu", "kapsam", "olay"))),
    # Yeni sorgu değeri yoksa yanıt eskisiyle aynıdır. Varsa pano sınırlı gelir: `pano_gruplari.py`.
    ("GET", r"crm/gruplar", uc(pano_gruplari.gruplar, sorgu=("liste", "kart_boyutu", "kart_sayfasi", "grup", "sutun_sayfasi", "sutun_boyutu", "ara", "kosul"))),
    ("GET", r"crm/aday-hunisi", uc(gorunum.aday_hunisi)),
    ("GET", r"crm/sayim", uc(gorunum.sayim, sorgu=("liste",))),
    ("GET", r"crm/liste-hunisi", uc(gorunum.liste_hunisi, sorgu=("liste",))),
    ("GET", r"crm/rapor", uc(gorunum.rapor, sorgu=("donem", "baslangic", "bitis", "sorumlu"))),
    ("GET", r"crm/rapor/temsilciler", uc(temsilci_raporu.temsilciler, sorgu=("donem", "baslangic", "bitis", "sorumlu"))),
    (
        "GET",
        r"crm/rapor/temsilci-kayitlari",
        uc(temsilci_raporu.temsilci_kayitlari, sorgu=("olcut", "sorumlu", "donem", "baslangic", "bitis")),
    ),
    # Müşteri ile kurumun eşleşmesi. Bağ iki yönde de okunur.
    ("GET", rf"crm/kurumlar/{KOD}/musteriler", uc(musteri_eslesme.kurumun_musterileri)),
    ("GET", rf"musteriler/{KOD}/kurum", uc(musteri_eslesme.musterinin_kurumu)),
    ("GET", r"crm/zaman-cizelgesi", uc(gorunum.zaman_cizelgesi, sorgu=("hafta", "kayit_turu"))),
    ("GET", r"crm/is-cizelgesi", uc(is_cizelgesi.is_cizelgesi, sorgu=("liste", "hafta"))),
    ("POST", r"crm/mukerrer-denetimi", uc(kayit_ekleme.mukerrer_denetimi, govdeli=True)),
    ("GET", r"crm/mukerrerler", uc(mukerrer.mukerrer_listesi, sorgu=("tur", "sayfa", "sayfa_boyutu"))),
    ("GET", r"crm/mukerrerler/karsilastir", uc(mukerrer.karsilastir, sorgu=("kayit_turu", "bir", "iki"))),
    ("POST", r"crm/birlestir", uc(mukerrer.birlestir, govdeli=True)),
    # Benzer kayıt uyarısından birleştirme. Formdaki bilgi var olan kayda geçer.
    ("POST", r"crm/benzer/karsilastir", uc(benzer_birlestirme.karsilastir, govdeli=True)),
    ("POST", r"crm/benzer/birlestir", uc(benzer_birlestirme.birlestir, govdeli=True)),
    # Ürün kataloğu. Herkes okur. Yalnız işletme sahibi ve operasyon değiştirir.
    ("GET", r"crm/urunler", uc(urun.urun_listesi)),
    ("POST", r"crm/urunler", uc(urun.urun_ekle, 201, govdeli=True)),
    ("PATCH", rf"crm/urunler/{KOD}", uc(urun.urun_guncelle, govdeli=True)),
    ("GET", r"crm/teklifler", uc(teklif.teklif_listesi, sorgu=("firsat",))),
    ("GET", r"crm/teklif-baslangiclari", uc(teklif.teklif_baslangiclari, sorgu=("ara",))),
    ("POST", r"crm/teklifler/onizle", uc(teklif.teklif_onizle, govdeli=True)),
    ("POST", r"crm/teklifler", uc(teklif.teklif_ekle, 201, govdeli=True)),
    ("GET", rf"crm/teklifler/{KOD}", uc(teklif.teklif_getir)),
    ("PATCH", rf"crm/teklifler/{KOD}", uc(teklif.teklif_guncelle, govdeli=True)),
    ("PUT", rf"crm/teklifler/{KOD}", uc(teklif_islemleri.teklif_duzenle, govdeli=True)),
    ("POST", rf"crm/teklifler/{KOD}/firsata-isle", uc(teklif_islemleri.firsata_isle, govdeli=True)),
    ("POST", rf"crm/teklifler/{KOD}/karar-duzelt", uc(teklif_karari.karari_duzelt, govdeli=True)),
    ("GET", rf"crm/teklifler/{KOD}/pdf", teklif_pdf),
    # Teklifin web bağlantısı. Açık uç oturum istemez. Müşteri bağlantıyı tarayıcısında açar.
    ("POST", rf"crm/teklifler/{KOD}/baglanti", uc(teklif_baglantisi.baglanti_olustur)),
    ("DELETE", rf"crm/teklifler/{KOD}/baglanti", teklif_baglantisi_iptal),
    ("GET", r"teklif-baglantisi/(?P<belirtec>[^/]+)", acik_teklif),
    ("POST", r"teklif-baglantisi/(?P<belirtec>[^/]+)/onay", acik_teklif_onayi),
    ("GET", r"teklif/(?P<belirtec>[^/]+)", acik_teklif_sayfasi),
    ("GET", r"crm/ara", uc(arama.ara, sorgu=("q", "tur", "sayfa"))),
    # Kullanıcının kendi listesi. Kayıt sayfası açılınca ekran yazar.
    ("GET", r"crm/son-bakilanlar", uc(arama.son_bakilanlar)),
    ("POST", r"crm/son-bakilanlar", uc(arama.son_bakilan_yaz, govdeli=True)),
    # Çoklu seçim ve kayıtlı görünümler. Satırları yalnız sahibi okur. Ekibe açık görünümü proje okur.
    ("GET", r"crm/toplu-islemler", uc(toplu_islem.liste)),
    ("POST", r"crm/toplu-islemler", uc(toplu_islem.baslat, 201, govdeli=True)),
    ("GET", rf"crm/toplu-islemler/{KOD}", uc(toplu_islem.ayrinti)),
    ("POST", rf"crm/toplu-islemler/{KOD}/kapat", uc(toplu_islem.kapat)),
    ("GET", r"crm/kayitli-gorunumler", uc(kayitli_gorunum.liste, sorgu=("liste",))),
    ("POST", r"crm/kayitli-gorunumler", uc(kayitli_gorunum.ekle, 201, govdeli=True)),
    ("PATCH", rf"crm/kayitli-gorunumler/{KOD}", uc(kayitli_gorunum.guncelle, govdeli=True)),
    ("DELETE", rf"crm/kayitli-gorunumler/{KOD}", uc(kayitli_gorunum.sil)),
    ("GET", r"teklif/(?P<belirtec>[^/]+)/onay", teklif_onay_sayfasi),
    ("POST", r"teklif/(?P<belirtec>[^/]+)/onay", teklif_onayla),
    ("GET", r"crm/disa-aktar", disa_aktar),
    ("POST", r"crm/ice-aktar/onizle", uc(aktarim.ice_aktarma_onizle, govdeli=True)),
    ("POST", r"crm/ice-aktar", uc(aktarim.ice_aktar, 201, govdeli=True)),
    ("GET", r"crm/ice-aktar/sablon", ice_aktarma_sablonu),
    ("POST", r"crm/ice-aktar/sutunlar", uc(aktarim_esleme.sutunlar, govdeli=True)),
    ("GET", r"crm/ice-aktar/isler", uc(aktarim_isi.isler, sorgu=("liste",))),
    ("POST", r"crm/ice-aktar/isler", uc(aktarim_isi.baslat, 202, govdeli=True)),
    ("GET", rf"crm/ice-aktar/isler/{KOD}", uc(aktarim_isi.is_durumu)),
    ("POST", rf"crm/ice-aktar/isler/{KOD}/devam", uc(aktarim_isi.devam, 202)),
    ("POST", rf"crm/ice-aktar/isler/{KOD}/birak", uc(aktarim_isi.birak)),
    ("GET", r"crm/eposta/secenekler", uc(eposta.secenekler)),
    ("POST", r"crm/eposta/onizle", uc(eposta.onizle, govdeli=True)),
    ("POST", r"crm/eposta/gonder", eposta_gonder),
    # Gönderimin gerçek sonucu ve gitmeyen e-postayı yeniden gönderme.
    ("GET", rf"crm/eposta/gonderimler/{KOD}", uc(eposta_sonucu.gonderim_getir)),
    ("POST", rf"crm/eposta/gonderimler/{KOD}/yeniden-gonder", uc(eposta_sonucu.yeniden_gonder)),
    # Taslak kullanıcıya ve kayda özeldir. Ekran her değişiklikten sonra kaydeder.
    ("GET", r"crm/eposta/taslak", uc(eposta.taslak_getir, sorgu=("tur", "kayit_turu", "kayit_kodu", "teklif_kodu"))),
    ("PUT", r"crm/eposta/taslak", uc(eposta.taslak_yaz, govdeli=True)),
    # Kullanıcı yalnız kendi imzasını okur ve değiştirir.
    ("GET", r"crm/eposta/imza", uc(eposta.imza_getir)),
    ("PUT", r"crm/eposta/imza", uc(eposta.imza_yaz, govdeli=True)),
    # Telefonun alt menüsü. Kullanıcı yalnız kendi seçimini okur ve değiştirir.
    ("GET", r"crm/menu-tercihi", uc(menu_tercihi.menu_getir)),
    ("PUT", r"crm/menu-tercihi", uc(menu_tercihi.menu_yaz, govdeli=True)),
    ("GET", r"crm/eposta/ayarlar", uc(eposta.ayarlari_getir)),
    ("PUT", r"crm/eposta/ayarlar", uc(eposta.ayarlari_yaz, govdeli=True)),
    ("POST", r"crm/eposta/ayarlar/sina", uc(eposta.sina)),
    # Destek talepleri. Veri resmî Frappe Helpdesk kayıtlarında durur.
    ("GET", r"crm/destek/talepler", uc(liste_sayfalari.talep_listesi, sorgu=("durum", "kapsam", "oncelik", "ara", "sayfa", "sayfa_boyutu", "kosul", "sirala"))),
    ("POST", r"crm/destek/talepler", uc(destek.talep_ekle, 201, govdeli=True)),
    ("GET", rf"crm/destek/talepler/{KOD}", uc(destek.talep_getir)),
    ("PATCH", rf"crm/destek/talepler/{KOD}", uc(destek.talep_guncelle, govdeli=True)),
    ("POST", rf"crm/destek/talepler/{KOD}/yanitlar", uc(destek.talep_yanitla, 201, govdeli=True)),
    ("POST", rf"crm/destek/talepler/{KOD}/ustlen", uc(destek.talep_ustlen)),
    ("GET", r"crm/destek/hazir-yanitlar", uc(destek.hazir_yanit_listesi)),
    ("POST", r"crm/destek/hazir-yanitlar", uc(destek.hazir_yanit_ekle, 201, govdeli=True)),
    ("PATCH", rf"crm/destek/hazir-yanitlar/{KOD}", uc(destek.hazir_yanit_guncelle, govdeli=True)),
    ("DELETE", rf"crm/destek/hazir-yanitlar/{KOD}", hazir_yanit_sil),
    ("GET", rf"crm/destek/hazir-yanitlar/{KOD}/doldur", uc(destek.hazir_yanit_doldur, sorgu=("talep",))),
    ("GET", r"crm/destek/rapor", uc(destek.rapor)),
    ("GET", r"crm/destek/huni", uc(destek.huni)),
    # Bildirimler. Kullanıcı yalnız kendi bildirimini görür.
    ("GET", r"crm/bildirimler/sayi", uc(bildirim.bildirim_sayisi)),
    ("GET", r"crm/bildirimler", uc(bildirim.bildirim_listesi)),
    # Kullanıcının kendi bildirim tercihleri. Yol, bildirim kodunun yolundan önce durur.
    ("GET", r"crm/bildirimler/tercihler", uc(bildirim_tercihi.tercihleri_getir)),
    ("PUT", r"crm/bildirimler/tercihler", uc(bildirim_tercihi.tercihleri_yaz, govdeli=True)),
    ("POST", r"crm/bildirimler/okundu", uc(bildirim.hepsini_okundu_yap)),
    # Anlık bildirim. Kullanıcı yalnız kendi cihazlarını görür, açar ve kapatır.
    ("GET", r"crm/anlik-bildirim", uc(anlik_bildirim.durum)),
    ("POST", r"crm/anlik-bildirim/cihazlar", uc(anlik_bildirim.cihaz_ac, govdeli=True)),
    ("DELETE", r"crm/anlik-bildirim/cihazlar/(?P<kod>[0-9a-f]{64})", uc(anlik_bildirim.cihaz_kapat)),
    ("POST", r"crm/anlik-bildirim/cihazlar/(?P<kod>[0-9a-f]{64})/dene", uc(anlik_bildirim.dene)),
    ("PATCH", rf"crm/bildirimler/{KOD}", uc(bildirim.bildirim_guncelle, govdeli=True)),
    # Hesap bağlantıları: Gmail, Outlook, Google Takvim ve Microsoft Takvim. Kullanıcı yalnız kendi bağlantısını görür.
    ("GET", r"crm/telefon-takvimi", uc(takvim_aboneligi.durum)),
    ("POST", r"crm/telefon-takvimi", uc(takvim_aboneligi.ac)),
    ("POST", r"crm/telefon-takvimi/yenile", uc(takvim_aboneligi.yenile)),
    ("DELETE", r"crm/telefon-takvimi", uc(takvim_aboneligi.kapat)),
    ("GET", r"takvim-aboneligi/(?P<belirtec>[^/]+)\.ics", acik_takvim),
    ("GET", r"crm/baglantilar", uc(baglanti.durumlar)),
    ("POST", rf"crm/baglantilar/{KOD.replace('kod', 'tur')}/baslat", uc(baglanti.baslat, govdeli=True)),
    ("POST", rf"crm/baglantilar/{KOD.replace('kod', 'tur')}/esitle", uc(baglanti.esitle, 202)),
    ("POST", rf"crm/baglantilar/{KOD.replace('kod', 'tur')}/kur", uc(baglanti.kisi_baglantisini_kur, 201)),
    ("DELETE", rf"crm/baglantilar/{KOD.replace('kod', 'tur')}", uc(baglanti.kaldir)),
    # Şirket posta kutusu: kullanıcının kendi kutusu ve projenin ortak kutusu.
    ("GET", r"crm/posta-kutusu", uc(posta_kutusu.durumlar)),
    ("POST", r"crm/posta-kutusu/(?P<tur>kisisel|ortak)", uc(posta_kutusu.bagla, govdeli=True)),
    ("POST", r"crm/posta-kutusu/(?P<tur>kisisel|ortak)/esitle", uc(posta_kutusu.esitle, 202)),
    ("DELETE", r"crm/posta-kutusu/(?P<tur>kisisel|ortak)", uc(posta_kutusu.kaldir)),
    # Kişi rehberi. Rehberdeki yeni kişi CRM'e yalnız kullanıcı seçince girer.
    ("GET", r"crm/rehber/kart", uc(rehber.kisi_kartlari)),
    ("GET", rf"crm/rehber/{KOD.replace('kod', 'tur')}", uc(rehber.yeni_kisiler)),
    ("POST", rf"crm/rehber/{KOD.replace('kod', 'tur')}", uc(rehber.kisileri_al, govdeli=True)),
    # Dosya ekleri. Dosya çok parçalı gövdeyle yüklenir ve ikili gövdeyle indirilir.
    ("GET", r"crm/ekler", uc(ekler.ek_listesi, sorgu=("kayit_turu", "kayit_kodu"))),
    ("POST", r"crm/ekler", ek_ekle),
    ("GET", rf"crm/ekler/{KOD}", ek_indir),
    ("DELETE", rf"crm/ekler/{KOD}", ek_sil),
    # Ayar ekranları. Yalnız işletme sahibi görür ve değiştirir.
    ("GET", r"crm/ozel-alanlar", uc(ozel_alan.ozel_alan_listesi)),
    ("POST", r"crm/ozel-alanlar", uc(ozel_alan.ozel_alan_ekle, 201, govdeli=True)),
    ("PATCH", r"crm/ozel-alanlar/(?P<anahtar>[a-z0-9_]+)", uc(ozel_alan.ozel_alan_guncelle, govdeli=True)),
    ("DELETE", r"crm/ozel-alanlar/(?P<anahtar>[a-z0-9_]+)", uc(silme.ozel_alan_sil)),
    ("GET", r"crm/kullanicilar", uc(yonetim.kullanici_listesi)),
    ("POST", r"crm/kullanicilar", uc(yonetim.kullanici_davet_et, 201, govdeli=True)),
    ("PATCH", rf"crm/kullanicilar/{KOD}", uc(yonetim.kullanici_guncelle, govdeli=True)),
    ("GET", r"crm/denetim-kaydi", uc(denetim.denetim_listesi, sorgu=("eylem", "kullanici", "sayfa", "ilk_gun", "son_gun"))),
    # Otomatik kurallar. Ekranı işletme sahibi ve operasyon görür ve değiştirir.
    ("GET", r"crm/otomatik-kurallar", uc(kural_ayari.kurallari_getir)),
    ("PUT", r"crm/otomatik-kurallar", uc(kural_ayari.kurallari_yaz, govdeli=True)),
    # Abonelik. Ekranı işletme sahibi ve muhasebe görür.
    ("GET", r"crm/abonelik", uc(abonelik.abonelik_getir)),
    ("POST", r"crm/abonelik/odemeler", uc(abonelik.odeme_bildir, 201, govdeli=True)),
    ("PATCH", rf"crm/abonelik/odemeler/{KOD}", uc(abonelik.odeme_karari, govdeli=True)),
    # Oturumdaki kullanıcının izinleri. Ekran düğmeyi bu yanıta göre gösterir.
    ("GET", r"crm/izinler", uc(lambda b: ekran_izinleri(b))),
]
