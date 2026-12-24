"""Ürün aramasının Frappe üstündeki testleri: gösterilen ürünler, arama ve bağlantılar.

Kabul cümlesi: Sohbette yalnız satıştaki ürünler çıkar. Maliyet, satıcı ve tedarikçi bilgisi hiçbir yanıtta yoktur.

`Listing` tradehub_core ile, `Item` ERPNext ile gelir. Tablo yoksa ilgili testler atlanır.
"""

import json
import unittest
from unittest.mock import patch

try:
    import frappe
except ImportError as hata:
    raise unittest.SkipTest("Bu testler Frappe ister. Bench ile çalıştırın.") from hata

from frappe.tests.utils import FrappeTestCase

from sales_partner_core.sohbet import urunler

VITRIN = "https://vitrin.ornek.test"
ALANLAR = {"kind", "code", "title", "price", "stock", "image", "link"}


class UrunTesti(FrappeTestCase):
    TABLO = ""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        if not frappe.db.exists("DocType", cls.TABLO):
            raise unittest.SkipTest(f"{cls.TABLO} tablosu bu sitede yok.")

    def setUp(self):
        frappe.set_user("Administrator")
        frappe.db.savepoint("urun_testi")
        self.addCleanup(lambda: frappe.db.rollback(save_point="urun_testi"))
        onceki = frappe.conf.get("sp_vitrin_adresi")
        frappe.conf.sp_vitrin_adresi = VITRIN
        self.addCleanup(lambda: frappe.conf.update({"sp_vitrin_adresi": onceki}))

    def ara(self, metin="", sinir=10, proje=None):
        return [u for u in urunler.ara(metin, proje, sinir) if u["kind"] == self.TUR]

    def kodlar(self, metin="", sinir=10):
        return [u["code"] for u in self.ara(metin, sinir)]


class TestIlan(UrunTesti):
    TABLO, TUR = "Listing", "listing"

    def ekle(self, kod, baslik, **degisen):
        # Kayıt doğrudan yazılır: tradehub_core'un içerik kuralları bu testin konusu değildir.
        ilan = frappe.new_doc("Listing")
        ilan.update(
            {
                "name": kod,
                "listing_code": kod,
                "title": baslik,
                "slug": kod.lower(),
                "status": "Active",
                "is_visible": 1,
                "is_searchable": 1,
                "storefront_visible": 1,
                "listing_type": "Fixed Price",
                "currency": "TRY",
                "base_price": 90,
                "selling_price": 1250.5,
                "tax_mode": "Legacy VAT",
                "vat_rate": 20,
                "track_inventory": 1,
                "available_qty": 25,
                "stock_uom": "Adet",
                "primary_image": "/files/kalem.png",
                "supplier_display_name": "Gizli Tedarikçi",
                **degisen,
            }
        )
        ilan.db_insert()
        return kod

    def test_yayindaki_ilan_yedi_alanla_doner(self):
        self.ekle("ZZT-1", "Zzkırmızı Tükenmez Kalem")
        (urun,) = self.ara("zzkırmızı")
        self.assertEqual(set(urun), ALANLAR)
        self.assertEqual([urun["kind"], urun["code"], urun["title"]], ["listing", "ZZT-1", "Zzkırmızı Tükenmez Kalem"])
        self.assertEqual([urun["price"], urun["stock"]], ["1.250,50 ₺ + KDV", "Stokta 25 Adet"])
        self.assertEqual(urun["link"], f"{VITRIN}/urun/zzt-1")
        self.assertTrue(urun["image"].endswith("/files/kalem.png"))
        self.assertNotIn("Gizli", json.dumps(urun, ensure_ascii=False))

    def test_yayinda_olmayan_ilan_cikmaz(self):
        gizli = [
            {"status": "Draft"},
            {"status": "Pending"},
            {"status": "Archived"},
            {"status": "Out of Stock"},
            {"storefront_visible": 0},
            {"is_visible": 0},
            {"is_searchable": 0},
            {"slug": None},
        ]
        for sira, alanlar in enumerate(gizli):
            self.ekle(f"ZZG-{sira}", "Zzgizli Defter", **alanlar)
        self.assertEqual(self.kodlar("zzgizli"), [])

    def test_askidaki_magazanin_ilani_cikmaz(self):
        self.ekle("ZZM-1", "Zzmağaza Defteri", seller_profile="ZZ-MAGAZA")
        self.assertEqual(self.kodlar("zzmağaza"), ["ZZM-1"])
        magaza = frappe.new_doc("Admin Seller Profile")
        magaza.update({"name": "ZZ-MAGAZA", "status": "Suspended"})
        magaza.db_insert()
        self.assertEqual(self.kodlar("zzmağaza"), [])

    def test_turkce_harfler_buyuk_kucuk_ve_noktasiz_eslesir(self):
        self.ekle("ZZH-1", "ZZIŞIKLI İPEK ÇANTA")
        for metin in ("zzışıklı", "ZZIŞIKLI", "zzisikli", "ipek", "İPEK", "ıpek", "ZZIŞIKLI çanta", "canta zzisikli"):
            self.assertIn("ZZH-1", self.kodlar(metin), metin)
        # Bazı klavyeler harfi iki işaret olarak gönderir.
        self.assertIn("ZZH-1", self.kodlar("zzis\u0327ikli"))

    def test_joker_isaretleri_duz_metindir(self):
        self.ekle("ZZJ-1", "Zzyüzde 50% indirim")
        self.assertEqual(self.kodlar("zzyüzde 50%"), ["ZZJ-1"])
        self.assertEqual(self.kodlar("zzy%de"), [])
        self.assertEqual(self.kodlar("zzy_zde"), [])
        self.assertEqual(self.kodlar("zz' OR 1=1 -- "), [])

    def test_kodu_yazilan_urun_basta_gelir(self):
        self.ekle("ZZK-7", "Eski ürün", modified="2020-01-01 00:00:00")
        self.ekle("ZZK-8", "ZZK-7 ile uyumlu kapak")
        self.assertEqual(self.kodlar("zzk-7"), ["ZZK-7", "ZZK-8"])

    def test_bos_aramada_en_yeni_urunler_gelir(self):
        self.ekle("ZZY-1", "Eski", modified="2099-01-01 00:00:00")
        self.ekle("ZZY-2", "Yeni", modified="2099-01-02 00:00:00")
        self.assertEqual(self.kodlar("", 2)[0], "ZZY-2")

    def test_fiyat_ve_stok_yazisi(self):
        ornekler = [
            ({"vat_rate": 0}, "1.250,50 ₺", "Stokta 25 Adet"),
            ({"tax_mode": "Tax Free"}, "1.250,50 ₺", "Stokta 25 Adet"),
            ({"tax_mode": "Rule Set", "tax_behavior": "Inclusive"}, "1.250,50 ₺, vergi dahil", "Stokta 25 Adet"),
            ({"tax_mode": "Rule Set", "tax_behavior": "Exclusive"}, "1.250,50 ₺ + vergi", "Stokta 25 Adet"),
            ({"listing_type": "RFQ Only"}, "Fiyat teklifle belirlenir", "Stokta 25 Adet"),
            ({"selling_price": 0}, "", "Stokta 25 Adet"),
            ({"currency": "USD", "selling_price": 40}, "40 USD + KDV", "Stokta 25 Adet"),
            ({"stock_uom": "Nos"}, "1.250,50 ₺ + KDV", "Stokta 25 adet"),
            ({"available_qty": 0}, "1.250,50 ₺ + KDV", "Stokta yok"),
            ({"track_inventory": 0}, "1.250,50 ₺ + KDV", ""),
        ]
        for sira, (alanlar, fiyat, stok) in enumerate(ornekler):
            self.ekle(f"ZZF-{sira}", f"Zzfiyat{sira}", **alanlar)
            (urun,) = self.ara(f"zzfiyat{sira}")
            self.assertEqual([urun["price"], urun["stock"]], [fiyat, stok], alanlar)

    def test_ozel_resim_adresi_donmez(self):
        for sira, resim in enumerate(("/private/files/x.png", "javascript:alert(1)", "", None)):
            self.ekle(f"ZZR-{sira}", f"Zzresim{sira}", primary_image=resim)
            self.assertEqual(self.ara(f"zzresim{sira}")[0]["image"], "", repr(resim))

    def test_projenin_kendi_vitrin_adresi_kullanilir(self):
        self.ekle("ZZP-1", "Zzproje Kalemi")
        frappe.conf.sp_vitrin_adresi = {"a-projesi": "https://a.ornek.test/", "b-projesi": "https://b.ornek.test"}
        self.assertEqual(self.ara("zzproje", proje="a-projesi")[0]["link"], "https://a.ornek.test/urun/zzp-1")
        self.assertEqual(self.ara("zzproje", proje="b-projesi")[0]["link"], "https://b.ornek.test/urun/zzp-1")

    def test_vitrin_adresi_bilinmiyorsa_ilan_cikmaz(self):
        self.ekle("ZZV-1", "Zzvitrin Kalemi")
        with patch.object(urunler, "vitrin_adresi", return_value=""):
            self.assertEqual(self.kodlar("zzvitrin"), [])


class TestStokUrunu(UrunTesti):
    TABLO, TUR = "Item", "item"

    def ekle(self, kod, ad, **degisen):
        urun = frappe.new_doc("Item")
        urun.update(
            {
                "name": kod,
                "item_code": kod,
                "item_name": ad,
                "stock_uom": "Adet",
                "disabled": 0,
                "is_sales_item": 1,
                "is_stock_item": 1,
                "has_variants": 0,
                "valuation_rate": 77.77,
                "last_purchase_rate": 66.66,
                **degisen,
            }
        )
        urun.db_insert()
        return kod

    def fiyat_yaz(self, kod, tutar, **degisen):
        liste = frappe.db.get_single_value("Selling Settings", "selling_price_list")
        if not liste:
            liste = "ZZ Satış"
            if not frappe.db.exists("Price List", liste):
                kayit = frappe.new_doc("Price List")
                kayit.update({"name": liste, "price_list_name": liste, "selling": 1, "enabled": 1, "currency": "TRY"})
                kayit.db_insert()
            frappe.db.set_single_value("Selling Settings", "selling_price_list", liste)
        fiyat = frappe.new_doc("Item Price")
        fiyat.update(
            {
                "name": frappe.generate_hash(length=10),
                "item_code": kod,
                "price_list": liste,
                "selling": 1,
                "currency": "TRY",
                "price_list_rate": tutar,
                "uom": "Adet",
                **degisen,
            }
        )
        fiyat.db_insert()

    def stok_yaz(self, kod, eldeki, ayrilan=0, depo="ZZ Depo"):
        kutu = frappe.new_doc("Bin")
        kutu.update(
            {
                "name": frappe.generate_hash(length=10),
                "item_code": kod,
                "warehouse": depo,
                "actual_qty": eldeki,
                "reserved_qty": ayrilan,
                "valuation_rate": 77.77,
            }
        )
        kutu.db_insert()

    def test_satistaki_urun_doner_ve_maliyet_yazilmaz(self):
        self.ekle("ZZS-1", "Zzstok Kalemi")
        self.fiyat_yaz("ZZS-1", 45)
        self.stok_yaz("ZZS-1", 10, 4)
        self.stok_yaz("ZZS-1", 5, 0, "ZZ Depo 2")
        (urun,) = self.ara("zzstok")
        self.assertEqual(set(urun), ALANLAR)
        self.assertEqual([urun["code"], urun["price"], urun["stock"]], ["ZZS-1", "45 ₺", "Stokta 11 Adet"])
        self.assertTrue(urun["link"].startswith(frappe.utils.get_url()))
        self.assertTrue(urun["link"].endswith("/item/ZZS-1"))
        metin = json.dumps(urun, ensure_ascii=False)
        self.assertNotIn("77", metin)
        self.assertNotIn("66", metin)

    def test_satista_olmayan_urun_cikmaz(self):
        for sira, alanlar in enumerate(
            ({"disabled": 1}, {"is_sales_item": 0}, {"has_variants": 1}, {"end_of_life": "2020-01-01"})
        ):
            self.ekle(f"ZZN-{sira}", "Zzsatışta değil", **alanlar)
        self.ekle("ZZN-9", "Zzsatışta", end_of_life="2099-12-31")
        self.assertEqual(self.kodlar("zzsatışta"), ["ZZN-9"])

    def test_musteriye_ozel_ve_suresi_gecmis_fiyat_yazilmaz(self):
        self.ekle("ZZO-1", "Zzözel fiyat")
        self.fiyat_yaz("ZZO-1", 11, customer="Bir Müşteri")
        self.fiyat_yaz("ZZO-1", 12, valid_upto="2020-01-01")
        self.fiyat_yaz("ZZO-1", 13, valid_from="2099-01-01")
        self.assertEqual(self.ara("zzözel")[0]["price"], "")

    def test_stoksuz_ve_stok_tutulmayan_urun(self):
        self.ekle("ZZE-1", "Zzstoksuz")
        self.ekle("ZZE-2", "Zzhizmet", is_stock_item=0)
        self.assertEqual(self.ara("zzstoksuz")[0]["stock"], "Stokta yok")
        self.assertEqual(self.ara("zzhizmet")[0]["stock"], "")

    def test_kodla_ve_turkce_harfle_bulunur(self):
        self.ekle("ZZ/İ 1", "ZZISITICI")
        self.assertEqual(self.kodlar("zzısıtıcı"), ["ZZ/İ 1"])
        (urun,) = self.ara("zz/i")
        self.assertNotIn(" ", urun["link"])


class TestOrtak(FrappeTestCase):
    def test_tablolar_yoksa_liste_bostur(self):
        with patch.object(urunler, "_tablo_var", return_value=False):
            self.assertEqual(urunler.ara("kalem", None, 5), [])

    def test_iki_tur_sinira_birlikte_sigar(self):
        def uret(tur):
            return lambda *_: [{"kind": tur, "code": f"{tur}{n}"} for n in range(8)]

        with patch.object(urunler, "_ilanlar", uret("listing")), patch.object(urunler, "_stok_urunleri", uret("item")):
            self.assertEqual([u["kind"] for u in urunler.ara("x", None, 5)], ["listing"] * 3 + ["item"] * 2)
        with patch.object(urunler, "_ilanlar", uret("listing")), patch.object(urunler, "_stok_urunleri", lambda *_: []):
            self.assertEqual(len(urunler.ara("x", None, 5)), 5)
        with patch.object(urunler, "_ilanlar", lambda *_: []), patch.object(urunler, "_stok_urunleri", uret("item")):
            self.assertEqual(len(urunler.ara("x", None, 5)), 5)

    def test_sorgunun_suresi_sinirlidir_ve_sonra_geri_konur(self):
        onceki = frappe.db.get_execution_timeout()
        gorulen = []
        with patch.object(urunler, "_ilanlar", lambda *_: gorulen.append(frappe.db.get_execution_timeout()) or []):
            urunler.ara("x", None, 5)
        self.assertEqual([float(sure) for sure in gorulen], [urunler.SORGU_SURESI])
        self.assertEqual(frappe.db.get_execution_timeout(), onceki)
