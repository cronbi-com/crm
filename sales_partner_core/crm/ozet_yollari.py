"""Bugün ve Dashboard uçlarının yol tablosu. `rest.py` bu tabloyu kendi tablosuna ekler.

Altı uç da yalnız okur. Rol ve proje oturumdan gelir. Bağlam CRM uçlarındaki bağlamdır: `crm_baglami`.
Böylece profili olmayan kullanıcı CRM uçlarında aldığı yanıtın aynısını alır.
Para bilgisinde hakediş uçlarının kuralı geçerlidir. Kural `bugun.hakedis_baglami` işlevindedir.

Frappe'nin izin ve doğrulama hataları CRM uçlarındaki gibi sözleşmenin `{kod, mesaj}` gövdesine çevrilir.
Örnek veri yüklüyse yanıt `X-Ornek-Veri: 1` başlığını taşır.
"""

import frappe
from werkzeug.wrappers import Response

from sales_partner_core.baglam import ApiHatasi
from sales_partner_core.crm import bugun, dashboard
from sales_partner_core.crm import yollar as crm_yollari
from sales_partner_core.crm.yetki import crm_baglami
from sales_partner_core.hakedis.frappe_depo import ORNEK_VERI_AYARI as HAKEDIS_ORNEK_VERI_AYARI
from sales_partner_core.hakedis.hata import Hata

ORNEK_VERI_BASLIGI = "X-Ornek-Veri"


def ornek_veri_mi() -> bool:
    """Örnek CRM verisi ya da örnek hakediş verisi yüklü mü?"""
    return crm_yollari.ornek_veri_mi() or bool(frappe.db.get_default(HAKEDIS_ORNEK_VERI_AYARI))


def uc(is_, sorgu: tuple[str, ...] = ()):
    """İşi uç işlevine çevirir. İş `(b, [yol değişkeni], [sorgu değerleri])` alır ve yanıtın gövdesini döner."""

    def calis(**yol) -> Response:
        b = crm_baglami()
        girdiler = [*yol.values(), *(frappe.request.args.get(ad) for ad in sorgu)]

        def is_yap():
            try:
                return crm_yollari._json(is_(b, *girdiler))
            except Hata as hata:
                # Hakediş modülünün hatası sözleşmenin hata gövdesine çevrilir.
                raise ApiHatasi(hata.durum, hata.kod, hata.mesaj) from hata

        yanit = crm_yollari._calistir(is_yap)
        if ornek_veri_mi():
            yanit.headers[ORNEK_VERI_BASLIGI] = "1"
        return yanit

    return calis


YOLLAR = [
    ("GET", r"bugun", uc(bugun.bugun_getir)),
    ("GET", r"bugun/bolumler/(?P<bolum>[^/]+)", uc(bugun.bolum_getir)),
    ("GET", r"dashboard", uc(dashboard.dashboard_getir, sorgu=("donem",))),
    ("GET", r"dashboard/gostergeler", uc(dashboard.gostergeleri_getir, sorgu=("donem",))),
    ("GET", r"dashboard/grafikler/(?P<grafik>[^/]+)", uc(dashboard.grafigi_getir, sorgu=("donem",))),
    ("GET", r"dashboard/hakedis", uc(dashboard.hakedisi_getir, sorgu=("donem",))),
]
