"""Anahtar durumunun gerçek veritabanı kilidiyle eş zamanlı güncellenmesi.

Çalıştırma: `bench --site sales-partner.localhost run-tests --module sales_partner_core.yapay_zeka.test_es_zamanli`

Öteki testler tek işlemde çalışır ve kilidi deneyemez. Bu test ayrı bağlantılar açar.
Her iş parçacığı kendi veritabanı bağlantısıyla aynı anahtarın durumunu günceller. Hiçbir yazı kaybolmamalıdır.
Test bir anahtar satırını kesinleştirir ve sonunda siler. Sitede başka kayda dokunmaz.
"""

from __future__ import annotations

import threading
import unittest

import frappe

from sales_partner_core.yapay_zeka.cekirdek import durum as durum_kurallari
from sales_partner_core.yapay_zeka.cekirdek import hatalar as h
from sales_partner_core.yapay_zeka.cekirdek.hatalar import Siniflama
from sales_partner_core.yapay_zeka.cekirdek.sinama import ag_kilidini_kur
from sales_partner_core.yapay_zeka.depo import ANAHTAR, FrappeDeposu

ag_kilidini_kur()

KIMLIK = "yz-es-zamanli-deneme"
IS_SAYISI = 8
TUR_SAYISI = 5


class TestGercekKilit(unittest.TestCase):
    def setUp(self):
        frappe.set_user("Administrator")
        self.temizle()
        frappe.get_doc(
            {"doctype": ANAHTAR, "kimlik": KIMLIK, "saglayici": "es-zamanli-deneme", "etiket": "Deneme", "api_key": "sk-test-ES-ZAMANLI-0000"}
        ).insert()
        frappe.db.commit()

    def tearDown(self):
        frappe.set_user("Administrator")
        self.temizle()

    def temizle(self):
        frappe.db.rollback()
        if frappe.db.exists(ANAHTAR, KIMLIK):
            frappe.delete_doc(ANAHTAR, KIMLIK, force=True)
        frappe.db.commit()

    def test_ayri_baglantilardan_gelen_guncellemelerde_hicbir_yazi_kaybolmaz(self):
        site = frappe.local.site
        bariyer = threading.Barrier(IS_SAYISI, timeout=30)
        sorunlar: list = []

        def is_():
            try:
                frappe.init(site=site)
                frappe.connect()
                bariyer.wait()
                for _ in range(TUR_SAYISI):
                    FrappeDeposu().durum_guncelle(KIMLIK, durum_kurallari.hata(Siniflama(h.SUNUCU_HATASI), 1.0))
            except Exception as hata:  # noqa: BLE001
                sorunlar.append(repr(hata))
            finally:
                frappe.destroy()

        isler = [threading.Thread(target=is_) for _ in range(IS_SAYISI)]
        for i in isler:
            i.start()
        for i in isler:
            i.join(60)
        self.assertEqual(sorunlar, [])
        # Yeni bir işlem başlar: öteki bağlantıların kesinleştirdiği değer okunur.
        frappe.db.rollback()
        self.assertEqual(frappe.db.get_value(ANAHTAR, KIMLIK, "ardisik_hata"), IS_SAYISI * TUR_SAYISI)

    def test_durum_yazisi_cagiranin_islemi_geri_alinsa_da_kalir(self):
        FrappeDeposu().durum_guncelle(KIMLIK, durum_kurallari.hata(Siniflama(h.KOTA_BITTI), 1.0))
        # Çağıran özellik sonradan hata aldı ve işlemini geri aldı.
        frappe.db.rollback()
        self.assertEqual(frappe.db.get_value(ANAHTAR, KIMLIK, "durum"), "tukendi")
