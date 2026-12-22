"""Testler için yardımcı: bir isteği gerçek yönlendiriciden geçirir.

Yardımcı HTTP sunucusu istemez. İsteği bellekte kurar ve `rest.yonlendir` işlevini çağırır.
Böylece yol tablosu, oturum denetimi, hata çevirisi ve yanıt gövdesi birlikte denenir.

Yönlendirici hata olunca bütün işlemi geri alır, bazı uçlar da işlemi kesinleştirir.
Testte ikisi de testin geri alma noktasını bozar. Bu yüzden çağrı süresince:
- geri alma yalnız bu çağrının geri alma noktasına döner,
- kesinleştirme iş yapmaz.

Bu dosya yalnız testlerde kullanılır. Uygulama kodu bu dosyayı içe aktarmaz.
"""

import io
import json
from unittest.mock import patch

import frappe
from werkzeug.test import EnvironBuilder
from werkzeug.wrappers import Request

ISTEK_NOKTASI = "sp_istek_noktasi"


def cagir(
    yontem: str,
    yol: str,
    govde=None,
    sorgu: dict | None = None,
    basliklar: dict | None = None,
    form: dict | None = None,
) -> tuple[int, object, dict]:
    """İsteği yönlendiriciden geçirir. `(durum kodu, gövde, başlıklar)` döner.

    `yol` baştaki eğik çizgi olmadan yazılır. Örnek: `crm/adaylar`.
    `form` çok parçalı gövdedir. Dosya `(ad, bayt)` ikilisi olarak verilir.
    JSON yanıtın gövdesi çözülmüş döner. Öteki yanıtın gövdesi bayt olarak döner.
    """
    from sales_partner_core import rest

    girdiler: dict = {
        "method": yontem,
        "path": "/api/method/sales_partner_core.rest.yonlendir",
        "query_string": {"yol": yol, **(sorgu or {})},
        "headers": basliklar or {},
    }
    if form is not None:
        girdiler["data"] = {
            ad: (io.BytesIO(deger[1]), deger[0]) if isinstance(deger, tuple) else deger for ad, deger in form.items()
        }
        girdiler["content_type"] = "multipart/form-data"
    elif govde is not None:
        girdiler["data"] = json.dumps(govde)
        girdiler["content_type"] = "application/json"
    onceki_istek = getattr(frappe.local, "request", None)
    onceki_form = frappe.local.form_dict
    frappe.local.request = Request(EnvironBuilder(**girdiler).get_environ())
    frappe.local.form_dict = frappe._dict({"yol": yol, **(sorgu or {})})
    frappe.db.savepoint(ISTEK_NOKTASI)
    geri_al = frappe.db.rollback

    def noktaya_don(*, save_point: str | None = None, **_):
        geri_al(save_point=save_point or ISTEK_NOKTASI)

    try:
        with patch.object(frappe.db, "rollback", noktaya_don), patch.object(frappe.db, "commit", lambda: None):
            yanit = rest.yonlendir()
    finally:
        frappe.local.request = onceki_istek
        frappe.local.form_dict = onceki_form
    ham = yanit.get_data()
    tur = yanit.headers.get("Content-Type", "")
    cozulen = json.loads(ham) if ham and "json" in tur else ham
    return yanit.status_code, cozulen, dict(yanit.headers)
