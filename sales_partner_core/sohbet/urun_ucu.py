"""`POST /sohbet/urunler` ucu: sohbet sitesi, mesaja eklenecek ürünü bu uçta arar.

- Ucu kişi değil sohbet sitesi çağırır. İstek, giriş kodundaki ortak anahtarla imzalanır.
- İmzalanan gövde `purpose: "products.search"` taşır. Başka iş için atılan imza burada geçmez.
- İstek kimliği bir kez kullanılır. Yakalanan istek ikinci kez kabul edilmez.
- Uç yalnız okur. Hangi ürünlerin ve alanların döndüğü `urunler.py` dosyasındadır.
- Ret yanıtlarının gövdesi yoktur. Neden yalnız durum kodundan okunur.
"""

from __future__ import annotations

import json
import re

import frappe
from werkzeug.wrappers import Response

from sales_partner_core.sohbet import ayarlar, imza, urunler

AMAC = "products.search"
GOVDE_SINIRI = 4096
METIN_SINIRI = 200
PROJE_SINIRI = 140
KIMLIK_DESENI = re.compile(r"[A-Za-z0-9._-]{8,64}")


def _yanit(durum: int, govde: dict | None = None) -> Response:
    yanit = Response(json.dumps(govde, ensure_ascii=False) if govde else None, status=durum)
    if govde:
        yanit.headers["Content-Type"] = "application/json; charset=utf-8"
    yanit.headers["Cache-Control"] = "no-store"
    return yanit


def _ilk_kez_mi(istek_kimligi: str) -> bool:
    """İstek kimliğini ayırır. Kayıt, imzanın geçerli olabileceği en uzun süreden uzun yaşar."""
    ad = frappe.cache.make_key(f"sp-sohbet-urun-istegi:{istek_kimligi}")
    return bool(frappe.cache.set(ad, 1, ex=2 * imza.ZAMAN_PAYI + 60, nx=True))


def _girdi(ham: bytes, olay_kimligi: str) -> tuple[str, str | None, int] | None:
    """İmzası doğrulanmış gövdeyi okur. Gövde sözleşmeye uymuyorsa `None` döner."""
    try:
        govde = json.loads(ham)
    except ValueError:
        return None
    if not isinstance(govde, dict) or govde.get("purpose") != AMAC or govde.get("request_id") != olay_kimligi:
        return None
    metin, proje, sinir = govde.get("query", ""), govde.get("project"), govde.get("limit", urunler.EN_COK_URUN)
    if not isinstance(metin, str) or len(metin) > METIN_SINIRI or not KIMLIK_DESENI.fullmatch(olay_kimligi):
        return None
    if proje is not None and (not isinstance(proje, str) or len(proje) > PROJE_SINIRI):
        return None
    if type(sinir) is not int or not 1 <= sinir <= urunler.EN_COK_URUN:
        return None
    return metin, proje or None, sinir


def urunleri_ver() -> Response:
    ayar = ayarlar.oku()
    if not ayar:
        return _yanit(404)
    istek = frappe.request
    if (istek.content_length or 0) > GOVDE_SINIRI:
        return _yanit(413)
    ham = istek.get_data()
    if len(ham) > GOVDE_SINIRI:
        return _yanit(413)
    if not imza.dogrula(istek.headers, ayar["sohbet_kaynagi"], ayar["imza_key"], ham):
        return _yanit(401)
    olay_kimligi = istek.headers[imza.BASLIK_OLAY]
    girdi = _girdi(ham, olay_kimligi)
    if not girdi:
        return _yanit(400)
    if not _ilk_kez_mi(olay_kimligi):
        return _yanit(401)
    try:
        return _yanit(200, {"products": urunler.ara(*girdi)})
    except frappe.db.OperationalError as hata:
        if not frappe.db.is_statement_timeout(hata):
            raise
        frappe.logger("sp_sohbet").warning("Ürün araması süre sınırını aştı.")
        return _yanit(503)
