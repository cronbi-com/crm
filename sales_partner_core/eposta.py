"""Mailgun teslim bildirimi. Mailgun e-postanın sonucunu bu adrese bildirir.

Adres: `/api/method/sales_partner_core.eposta.mailgun_olayi`
Bildirimi misafir gönderir, çünkü Mailgun oturum açmaz. Bu, proje sahibinin kararıdır.
Sunucu bildirimin imzasını doğrular. İmzasız, yanlış imzalı ve eski bildirim 401 alır.
İş kuralı `crm/eposta.py` dosyasındadır.
"""

import json

import frappe
from frappe.rate_limiter import rate_limit
from werkzeug.wrappers import Response

from sales_partner_core.crm import eposta as crm_eposta

EN_BUYUK_GOVDE = 64 * 1024


def _yanit(durum: int, govde: dict) -> Response:
    yanit = Response(
        json.dumps(govde, ensure_ascii=False), status=durum, content_type="application/json; charset=utf-8"
    )
    yanit.headers["Cache-Control"] = "no-store"
    return yanit


@frappe.whitelist(allow_guest=True, methods=["POST"])
@rate_limit(limit=300, seconds=60)
def mailgun_olayi(**_) -> Response:
    ham = frappe.request.get_data(as_text=True) or ""
    if len(ham.encode("utf-8")) > EN_BUYUK_GOVDE:
        return _yanit(413, {"kod": "govde-buyuk", "mesaj": "Bildirim çok büyük."})
    try:
        govde = json.loads(ham) if ham else None
    except ValueError:
        govde = None
    durum, sonuc = crm_eposta.mailgun_olayini_isle(govde)
    return _yanit(durum, sonuc)
