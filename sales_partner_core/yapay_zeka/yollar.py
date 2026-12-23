"""Yapay zekâ uçlarının yol tablosu. `rest.py` bu tabloyu kendi tablosuna ekler.

Ayar uçlarını yalnız sistem yöneticisi açar. Denetim iş kuralının başındadır: `ayarlar.py` ve `yetki.py`.
`yapay-zeka/durum` ucunu oturumu açık her kullanıcı okur. Bu uç yalnız "kullanılabilir mi" bilgisini verir.

Anahtar gövdede `api_key` alanıyla gelir. Gövdeyi tutan değişkenin adı `secret_` ile başlar.
Frappe hata kaydında bu adlardaki alanı ve değişkeni gizler.
"""

import json

import frappe
from werkzeug.wrappers import Response

from sales_partner_core.crm.yetki import crm_baglami
from sales_partner_core.yapay_zeka import ayarlar, cagri

KOD = r"(?P<kod>[a-z0-9][a-z0-9_-]{0,63})"
KIMLIK = r"(?P<kimlik>[A-Za-z0-9:_-]{1,140})"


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


def gecisleri_getir() -> Response:
    return _json(ayarlar.gecis_listesi(frappe.request.args.get("sayfa")))


YOLLAR = [
    ("GET", r"yapay-zeka/durum", durum_getir),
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
]
