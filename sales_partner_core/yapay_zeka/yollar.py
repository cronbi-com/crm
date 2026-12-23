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
    uretken,
)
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


def alan_onerisi() -> Response:
    """Tek alan için öneri. Kayda yazmaz: öneriyi kullanıcı formun kendi kaydetme ucuyla kaydeder."""
    return _json(alan_asistani.alan_onerisi(crm_baglami(), _secret_govde()))


def form_onerisi() -> Response:
    return _json(alan_asistani.form_onerisi(crm_baglami(), _secret_govde()))


def crm_aciklamasi(tur: str, kimlik: str) -> Response:
    """CRM kaydının, listesinin, raporunun ya da sayısının açıklaması. Hakediş türleri bu uca düşmez."""
    return _json(aciklama.acikla(crm_baglami(), f"crm-{tur}", kimlik, frappe.request.args.get("donem")))


def aciklama_turleri() -> Response:
    return _json(aciklama.turler(crm_baglami()))


def ozet_getir(nesne: str, kimlik: str) -> Response:
    """Kaydın özeti. CRM türünde açıklamayla aynı gövdedir. Hakediş türünde kurallı açıklamanın üstüne özet eklenir."""
    if nesne.startswith("crm-"):
        b = crm_baglami()
        govde, veri = aciklama.kural_aciklamasi(b, nesne, kimlik)
        return _json(aciklama.zenginlestir(b, govde, veri, "ozet"))
    # Hakediş türünde oturum hakediş uçlarındaki gibi okunur: CRM izni aranmaz.
    return _json(hakedis_ozeti.ozetle(baglam_al(), nesne, kimlik, frappe.request.args.get("ortak")))


def taslak_yaz() -> Response:
    """Taslak metni. Hiçbir şey gönderilmez ve kayda yazılmaz."""
    return _json(uretken.taslak(crm_baglami(), _secret_govde()))


def siradaki_adim(tur: str, kimlik: str) -> Response:
    return _json(uretken.siradaki_adim(crm_baglami(), tur, kimlik))


def rapor_anlatisi(tur: str) -> Response:
    return _json(uretken.rapor_anlatisi(crm_baglami(), tur))


def suzgec_coz() -> Response:
    """Düz cümleden denetlenmiş süzgeç nesnesi. SQL dönmez."""
    return _json(akilli_suzgec.coz(crm_baglami(), _secret_govde()))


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
    ("GET", r"yapay-zeka/suzgec/ekranlar", suzgec_ekranlari),
    ("GET", rf"yapay-zeka/ozet/{NESNE}/{KIMLIK}", ozet_getir),
    # Bu yol hakediş açıklama yolundan önce denenir ve yalnız `crm-` ile başlayan türü alır.
    ("GET", rf"aciklama/crm-{TUR}/{KIMLIK}", crm_aciklamasi),
]

YOLLAR = [*AYAR_YOLLARI, *OZELLIK_YOLLARI]
