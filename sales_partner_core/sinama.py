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
    from sales_partner_core.crm import proje_izni

    # Gerçek istekte Frappe her şeyi sıfırdan kurar. Kullanıcının projesinin önbelleği de boş başlar.
    proje_izni.onbellegi_temizle()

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
    if not getattr(frappe.local, "request_ip", None):
        # Frappe'nin istek sınırlayıcısı isteğin adresini ister. Gerçek istekte adresi Frappe yazar.
        frappe.local.request_ip = "127.0.0.1"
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


IKINCI_PROJE = "segika"
# İkinci projenin deneme kullanıcıları. Rol -> (e-posta, Frappe CRM rolü, ortak kodu).
IKINCI_PROJE_KULLANICILARI = {
    "sahip": ("sahip.segika@ornek.test", "Sales Manager", None),
    "ortak": ("ortak.segika@ornek.test", "Sales User", "segika-cozum-01"),
}


# İkinci projenin öteki rolleri. Örnek veride yoktur. Test gerektiğinde açar. Rol -> (e-posta, Frappe CRM rolü, ortak kodu).
IKINCI_PROJE_EK_KULLANICILARI = {
    "muhasebe": ("muhasebe.segika@ornek.test", "Sales Manager", None),
    "operasyon": ("operasyon.segika@ornek.test", "Sales Manager", None),
    "ag-lideri": ("lider.segika@ornek.test", "Sales User", "segika-cozum-03"),
}


def ikinci_proje_ekibini_kur() -> dict[str, str]:
    """İkinci projenin beş rolünü de hazırlar: sahip, ortak, muhasebe, operasyon ve ağ lideri. `rol -> kullanıcı` döner.

    İşlev testin geri alma noktası içinde çağrılır. Test bitince eklenen kullanıcılar geri alınır.
    """
    sonuc = ikinci_proje_kur()
    onceki = frappe.session.user
    frappe.set_user("Administrator")
    try:
        for rol, (eposta, frappe_rolu, ortak_kodu) in IKINCI_PROJE_EK_KULLANICILARI.items():
            if not frappe.db.exists("User", eposta):
                kullanici = frappe.get_doc(
                    {"doctype": "User", "email": eposta, "first_name": rol.capitalize(), "last_name": "Segika", "send_welcome_email": 0, "enabled": 1}
                ).insert()
                kullanici.add_roles(frappe_rolu)
            if not frappe.db.exists("SP Kullanici Profili", eposta):
                frappe.get_doc(
                    {"doctype": "SP Kullanici Profili", "kullanici": eposta, "rol": rol, "proje": IKINCI_PROJE, "ortak_kodu": ortak_kodu}
                ).insert()
            sonuc[rol] = eposta
        return sonuc
    finally:
        frappe.set_user(onceki)


def ikinci_proje_kur() -> dict[str, str]:
    """İkinci projeyi ve iki kullanıcısını açar: işletme sahibi ve ortak. `rol -> kullanıcı` döner.

    Örnek CRM verisinde yalnız bir projenin kullanıcıları vardır. Proje yalıtımı testleri bu kullanıcılarla yapılır.
    İşlev testin geri alma noktası içinde çağrılır. Test bitince kullanıcılar da geri alınır.
    Ortağın kodu örnek hakediş verisindeki `segika-cozum-01` ortağının kodudur.
    """
    onceki = frappe.session.user
    frappe.set_user("Administrator")
    try:
        if not frappe.db.exists("SP Proje", IKINCI_PROJE):
            frappe.get_doc({"doctype": "SP Proje", "kod": IKINCI_PROJE, "ad": "Segika"}).insert()
        sonuc = {}
        for rol, (eposta, frappe_rolu, ortak_kodu) in IKINCI_PROJE_KULLANICILARI.items():
            if not frappe.db.exists("User", eposta):
                kullanici = frappe.get_doc(
                    {
                        "doctype": "User",
                        "email": eposta,
                        "first_name": rol.capitalize(),
                        "last_name": "Segika",
                        "send_welcome_email": 0,
                        "enabled": 1,
                    }
                ).insert()
                kullanici.add_roles(frappe_rolu)
            if not frappe.db.exists("SP Kullanici Profili", eposta):
                frappe.get_doc(
                    {
                        "doctype": "SP Kullanici Profili",
                        "kullanici": eposta,
                        "rol": rol,
                        "proje": IKINCI_PROJE,
                        "ortak_kodu": ortak_kodu,
                    }
                ).insert()
            sonuc[rol] = eposta
        return sonuc
    finally:
        frappe.set_user(onceki)
