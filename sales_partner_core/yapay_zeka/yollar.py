"""Yapay zekâ uçlarının yol tablosu. `rest.py` bu tabloyu kendi tablosuna ekler.

Ayar uçlarını yalnız sistem yöneticisi açar. Denetim iş kuralının başındadır: `ayarlar.py` ve `yetki.py`.
`yapay-zeka/durum` ucunu oturumu açık her kullanıcı okur. Bu uç yalnız "kullanılabilir mi" bilgisini verir.

Anahtar gövdede `api_key` alanıyla gelir. Gövdeyi tutan değişkenin adı `secret_` ile başlar.
Frappe hata kaydında bu adlardaki alanı ve değişkeni gizler.
"""

import json

import frappe
from werkzeug.wrappers import Response

from sales_partner_core.baglam import baglam_al
from sales_partner_core.crm.yetki import crm_baglami
from sales_partner_core.yapay_zeka import (
    aciklama,
    akilli_suzgec,
    alan_asistani,
    ayarlar,
    belge_isi,
    cagri,
    hakedis_ozeti,
    kartvizit,
    uretken,
)
from sales_partner_core.yapay_zeka import denetim as yz_denetim
from sales_partner_core.yapay_zeka.cekirdek import belge

KOD = r"(?P<kod>[a-z0-9][a-z0-9_-]{0,63})"
# Frappe modelinin adı boşluk ve başka harfler taşıyabilir. Kimlik eğik çizgi dışında her harfi kabul eder.
KIMLIK = r"(?P<kimlik>[^/]{1,140})"


def _json(govde, durum: int = 200) -> Response:
    yanit = Response(json.dumps(govde, ensure_ascii=False), status=durum, content_type="application/json; charset=utf-8")
    yanit.headers["Cache-Control"] = "no-store"
    return yanit


def _bos() -> Response:
    yanit = Response(status=204)
    yanit.headers["Cache-Control"] = "no-store"
    return yanit


def _secret_govde():
    try:
        secret_ham = frappe.request.get_data(as_text=True)
        return json.loads(secret_ham) if secret_ham else None
    except (ValueError, TypeError):
        return None


def durum_getir() -> Response:
    """Yapay zekâ kullanılabilir mi? Oturumu açık her rol okur. Sağlayıcı, model ve anahtar bilgisi dönmez."""
    crm_baglami()
    durum = cagri.kullanilabilirlik()
    return _json({"kullanilabilir": durum.kullanilabilir, "kod": durum.kod, "cumle": durum.cumle})


def ayarlari_getir() -> Response:
    return _json(ayarlar.ayar_gorunumu())


def ayarlari_degistir() -> Response:
    return _json(ayarlar.ayar_degistir(_secret_govde()))


def saglayici_ekle() -> Response:
    return _json(ayarlar.saglayici_ekle(_secret_govde()), 201)


def saglayici_degistir(kod: str) -> Response:
    return _json(ayarlar.saglayici_degistir(kod, _secret_govde()))


def saglayici_sil(kod: str) -> Response:
    ayarlar.saglayici_sil(kod)
    return _bos()


def sira_degistir() -> Response:
    return _json(ayarlar.sira_degistir(_secret_govde()))


def anahtar_ekle(kod: str) -> Response:
    return _json(ayarlar.anahtar_ekle(kod, _secret_govde()), 201)


def anahtar_degistir(kimlik: str) -> Response:
    return _json(ayarlar.anahtar_degistir(kimlik, _secret_govde()))


def anahtar_sil(kimlik: str) -> Response:
    ayarlar.anahtar_sil(kimlik)
    return _bos()


def anahtar_dene(kimlik: str) -> Response:
    return _json(ayarlar.anahtar_dene(kimlik, tasiyici=cagri.tasiyici()))


def kullanim_getir() -> Response:
    return _json(ayarlar.kullanim_ozeti(frappe.request.args.get("gun_sayisi")))


def raporu_getir() -> Response:
    return _json(ayarlar.kullanim_raporu(frappe.request.args.get("gun_sayisi"), frappe.request.args.get("grup") or "ozellik"))


def gecisleri_getir() -> Response:
    return _json(ayarlar.gecis_listesi(frappe.request.args.get("sayfa")))


# --- Büyük belge çözümlemesi. Oturumu açık her kullanıcı kendi dosyası için kullanır. ---


def belge_planla() -> Response:
    return _json(belge_isi.planla(crm_baglami(), _secret_govde()), 201)


def belge_durum(isi: str) -> Response:
    return _json(belge_isi.durum(crm_baglami(), isi))


def belge_baslat(isi: str) -> Response:
    return _json(belge_isi.baslat(crm_baglami(), isi), 202)


def belge_duraklat(isi: str) -> Response:
    return _json(belge_isi.istek_yaz(crm_baglami(), isi, belge.KONTROL_DURAKLAT))


def belge_iptal(isi: str) -> Response:
    return _json(belge_isi.istek_yaz(crm_baglami(), isi, belge.KONTROL_IPTAL))


def belge_sonuc(isi: str) -> Response:
    return _json(belge_isi.sonuc(crm_baglami(), isi))


def _denetimli(b, ozellik_adi: str, is_, kayit) -> dict:
    """Özelliği çalıştırır ve isteği denetim kaydına yazar. Reddedilen istek satır yazmaz: iş hata verir.

    `kayit` cevabın gövdesinden kaydın türünü ve kodunu çıkarır. Satır `yapay_zeka/denetim.py` dosyasında yazılır.
    `GET` isteğinde de satır kalır: yazan işlev Frappe'ye yazıyı kesinleştirmesini söyler.
    """
    with yz_denetim.izle() as iz:
        govde = is_()
    yz_denetim.istegi_yaz(b, ozellik_adi, kayit, govde, iz)
    return govde


def _govdedeki_kayit(govde: dict) -> tuple:
    return govde.get("kayit_turu"), govde.get("kayit_kodu")


def _aciklanan_kayit(govde: dict) -> tuple:
    return yz_denetim.kayit_kimligi(govde["nesne"], govde["kimlik"])


def alan_onerisi() -> Response:
    """Tek alan için öneri. Kayda yazmaz: öneriyi kullanıcı formun kendi kaydetme ucuyla kaydeder."""
    b = crm_baglami()
    return _json(_denetimli(b, "alan-onerisi", lambda: alan_asistani.alan_onerisi(b, _secret_govde()), _govdedeki_kayit))


def form_onerisi() -> Response:
    b = crm_baglami()
    return _json(_denetimli(b, "form-onerisi", lambda: alan_asistani.form_onerisi(b, _secret_govde()), _govdedeki_kayit))


def crm_aciklamasi(tur: str, kimlik: str) -> Response:
    """CRM kaydının, listesinin, raporunun ya da sayısının açıklaması. Hakediş türleri bu uca düşmez."""
    b = crm_baglami()
    return _json(_denetimli(b, "aciklama", lambda: aciklama.acikla(b, f"crm-{tur}", kimlik, frappe.request.args.get("donem")), _aciklanan_kayit))


def aciklama_turleri() -> Response:
    return _json(aciklama.turler(crm_baglami()))


def ozet_getir(nesne: str, kimlik: str) -> Response:
    """Kaydın özeti. CRM türünde açıklamayla aynı gövdedir. Hakediş türünde kurallı açıklamanın üstüne özet eklenir."""
    if nesne.startswith("crm-"):
        b = crm_baglami()

        def crm_ozeti() -> dict:
            govde, veri = aciklama.kural_aciklamasi(b, nesne, kimlik)
            return aciklama.zenginlestir(b, govde, veri, "ozet")

        return _json(_denetimli(b, "ozet", crm_ozeti, _aciklanan_kayit))
    # Hakediş türünde oturum hakediş uçlarındaki gibi okunur: CRM izni aranmaz.
    b = baglam_al()
    return _json(_denetimli(b, "ozet", lambda: hakedis_ozeti.ozetle(b, nesne, kimlik, frappe.request.args.get("ortak")), lambda govde: yz_denetim.kayit_kimligi(nesne, kimlik)))


def taslak_yaz() -> Response:
    """Taslak metni. Hiçbir şey gönderilmez ve kayda yazılmaz."""
    b = crm_baglami()
    return _json(_denetimli(b, "taslak", lambda: uretken.taslak(b, _secret_govde()), _govdedeki_kayit))


def siradaki_adim(tur: str, kimlik: str) -> Response:
    b = crm_baglami()
    return _json(_denetimli(b, "siradaki-adim", lambda: uretken.siradaki_adim(b, tur, kimlik), _govdedeki_kayit))


def rapor_anlatisi(tur: str) -> Response:
    b = crm_baglami()
    return _json(_denetimli(b, "rapor-anlatisi", lambda: uretken.rapor_anlatisi(b, tur), lambda govde: (yz_denetim.TUR_RAPOR, govde["rapor"])))


def suzgec_coz() -> Response:
    """Düz cümleden denetlenmiş süzgeç nesnesi. SQL dönmez."""
    b = crm_baglami()
    return _json(_denetimli(b, "akilli-suzgec", lambda: akilli_suzgec.coz(b, _secret_govde()), lambda govde: (yz_denetim.TUR_LISTE, govde["ekran"])))


def kartvizit_oku() -> Response:
    """Kartvizitin fotoğrafını okur. Kayıt açmaz. Denetim satırı karttaki hiçbir değeri taşımaz."""
    b = crm_baglami()
    return _json(_denetimli(b, "kartvizit", lambda: kartvizit.oku(b, _secret_govde()), lambda govde: (yz_denetim.TUR_KARTVIZIT, None)))


def suzgec_ekranlari() -> Response:
    return _json(akilli_suzgec.ekranlar(crm_baglami()))


IS = r"(?P<isi>[A-Za-z0-9_-]+)"
# Tür adı düz yazılır: küçük harf ve tire. Kimlik eğik çizgi dışında her harfi kabul eder.
TUR = r"(?P<tur>[a-z][a-z-]{0,39})"
NESNE = r"(?P<nesne>[a-z][a-z-]{0,39})"

# Ayar uçları: yalnız sistem yöneticisi açar. Bu tabloya eklenen her ucun yetki testi olmalıdır.
AYAR_YOLLARI = [
    ("GET", r"yapay-zeka/ayarlar", ayarlari_getir),
    ("PATCH", r"yapay-zeka/ayarlar", ayarlari_degistir),
    ("POST", r"yapay-zeka/saglayicilar", saglayici_ekle),
    ("PUT", r"yapay-zeka/saglayicilar/sira", sira_degistir),
    ("PATCH", rf"yapay-zeka/saglayicilar/{KOD}", saglayici_degistir),
    ("DELETE", rf"yapay-zeka/saglayicilar/{KOD}", saglayici_sil),
    ("POST", rf"yapay-zeka/saglayicilar/{KOD}/anahtarlar", anahtar_ekle),
    ("PATCH", rf"yapay-zeka/anahtarlar/{KIMLIK}", anahtar_degistir),
    ("DELETE", rf"yapay-zeka/anahtarlar/{KIMLIK}", anahtar_sil),
    ("POST", rf"yapay-zeka/anahtarlar/{KIMLIK}/dene", anahtar_dene),
    ("GET", r"yapay-zeka/kullanim", kullanim_getir),
    ("GET", r"yapay-zeka/gecisler", gecisleri_getir),
    ("GET", r"yapay-zeka/rapor", raporu_getir),
]

# Özellik uçları: oturumu açık kullanıcı kendi izniyle kullanır. İzni iş kuralı denetler.
OZELLIK_YOLLARI = [
    ("GET", r"yapay-zeka/durum", durum_getir),
    ("POST", r"yapay-zeka/belge/plan", belge_planla),
    ("GET", rf"yapay-zeka/belge/{IS}", belge_durum),
    ("POST", rf"yapay-zeka/belge/{IS}/baslat", belge_baslat),
    # Sürdürme, başlatmayla aynı iştir: duraklayan iş kaldığı yerden devam eder.
    ("POST", rf"yapay-zeka/belge/{IS}/surdur", belge_baslat),
    ("POST", rf"yapay-zeka/belge/{IS}/duraklat", belge_duraklat),
    ("POST", rf"yapay-zeka/belge/{IS}/iptal", belge_iptal),
    ("GET", rf"yapay-zeka/belge/{IS}/sonuc", belge_sonuc),
    ("POST", r"yapay-zeka/alan-onerisi", alan_onerisi),
    ("POST", r"yapay-zeka/form-onerisi", form_onerisi),
    ("GET", r"yapay-zeka/aciklama-turleri", aciklama_turleri),
    ("POST", r"yapay-zeka/taslak", taslak_yaz),
    ("GET", rf"yapay-zeka/siradaki-adim/{TUR}/{KIMLIK}", siradaki_adim),
    ("GET", rf"yapay-zeka/rapor-anlatisi/{TUR}", rapor_anlatisi),
    ("POST", r"yapay-zeka/suzgec", suzgec_coz),
    ("POST", r"yapay-zeka/kartvizit", kartvizit_oku),
    ("GET", r"yapay-zeka/suzgec/ekranlar", suzgec_ekranlari),
    ("GET", rf"yapay-zeka/ozet/{NESNE}/{KIMLIK}", ozet_getir),
    # Bu yol hakediş açıklama yolundan önce denenir ve yalnız `crm-` ile başlayan türü alır.
    ("GET", rf"aciklama/crm-{TUR}/{KIMLIK}", crm_aciklamasi),
]

YOLLAR = [*AYAR_YOLLARI, *OZELLIK_YOLLARI]
