"""Otomatik kural ayarlarının testleri.

Kabul cümlesi: İşletme sahibi ve operasyon kuralı açar, kapatır ve gün sayısını değiştirir.
Projeler birbirinin ayarını ve çalışma kaydını görmez. Ekran son çalışmayı gerçek kayıttan yazar.
"""

import frappe

from sales_partner_core.crm import kural_ayari
from sales_partner_core.crm.otomatik_kurallar import KURALLAR
from sales_partner_core.crm.test_crm import BUGUN, LIDER, MUHASEBE, OPERASYON, ORTAK, SAHIP
from sales_partner_core.crm.test_proje_yalitimi import YalitimTesti

YOL = "crm/otomatik-kurallar"


class TestKuralAyari(YalitimTesti):
    def setUp(self):
        super().setUp()
        frappe.set_user("Administrator")
        frappe.db.delete(kural_ayari.TABLO)
        frappe.db.delete(kural_ayari.CALISMA)

    def oku(self, kullanici: str = SAHIP) -> dict:
        durum, yanit = self.istek(kullanici, "GET", YOL)[:2]
        self.assertEqual(durum, 200, yanit)
        return yanit

    def kural(self, kod: str, kullanici: str = SAHIP) -> dict:
        return next(k for k in self.oku(kullanici)["kurallar"] if k["kod"] == kod)

    def yaz(self, *kurallar, kullanici: str = SAHIP, surum=None):
        surum = surum if surum is not None else self.oku(kullanici)["surum"]
        return self.istek(kullanici, "PUT", YOL, {"surum": surum, "kurallar": list(kurallar)})[:2]

    def test_hazir_ayar_kayit_defterinden_gelir_ve_okuma_kayit_acmaz(self):
        for kullanici in (SAHIP, OPERASYON, self.ikinci["sahip"]):
            yanit = self.oku(kullanici)
            self.assertEqual([(k["kod"], k["acik"], k["gun"]) for k in yanit["kurallar"]], [(k.kod, k.acik, k.gun) for k in KURALLAR])
            self.assertEqual([yanit["gun_en_az"], yanit["gun_en_cok"], yanit["surum"]], [1, 30, "0"])
        self.assertEqual(frappe.db.count(kural_ayari.TABLO), 0)

    def test_degisiklik_kaydedilir_ve_denetime_yazilir(self):
        durum, yanit = self.yaz({"kod": "gorev-gecikti", "acik": True, "gun": 5}, {"kod": "sorumlu-yok", "acik": False, "gun": None})
        self.assertEqual(durum, 200, yanit)
        self.assertEqual(self.oku(OPERASYON), yanit)
        self.assertEqual([self.kural("gorev-gecikti")["gun"], self.kural("sorumlu-yok")["acik"]], [5, False])
        # İstekte olmayan kural değişmez ve ona kayıt açılmaz.
        self.assertEqual(frappe.db.count(kural_ayari.TABLO), 2)
        frappe.set_user("Administrator")
        cumleler = frappe.get_all("SP CRM Denetim", filters={"kullanici": SAHIP}, pluck="cumle", limit=0)
        self.assertTrue(any("gün sayısını 3 iken 5 yaptı" in c for c in cumleler), cumleler)
        self.assertTrue(any("bir otomatik kuralı kapattı" in c for c in cumleler), cumleler)
        # Aynı değer yeniden gelirse kayıt ve denetim satırı yazılmaz.
        once = frappe.db.count("SP CRM Denetim")
        surum = self.oku()["surum"]
        self.assertEqual(self.yaz({"kod": "gorev-gecikti", "acik": True, "gun": 5})[1]["surum"], surum)
        self.assertEqual(frappe.db.count("SP CRM Denetim"), once)

    def test_acilan_ve_gunu_degisen_kural_bugun_baslar(self):
        kural_ayari.eksikleri_ac("istoc")
        frappe.db.set_value(kural_ayari.TABLO, {"proje": "istoc"}, "baslangic", "2026-10-01")

        def baslangic(kod: str) -> str:
            return str(frappe.db.get_value(kural_ayari.TABLO, {"proje": "istoc", "kural": kod}, "baslangic"))

        # Kapatmak başlangıcı değiştirmez, yeniden açmak değiştirir.
        self.yaz({"kod": "sorumlu-yok", "acik": False, "gun": None}, {"kod": "aday-aranmadi", "acik": True, "gun": 2})
        self.assertEqual([baslangic("sorumlu-yok"), baslangic("aday-aranmadi"), baslangic("teklif-karari")], ["2026-10-01", BUGUN, "2026-10-01"])
        self.yaz({"kod": "sorumlu-yok", "acik": True, "gun": None})
        self.assertEqual(baslangic("sorumlu-yok"), BUGUN)

    def test_yetkisi_olmayan_goremez_ve_degistiremez(self):
        for kullanici in (MUHASEBE, LIDER, ORTAK, self.ikinci["ortak"]):
            self.assertEqual(self.istek(kullanici, "GET", YOL)[0], 403, kullanici)
            durum, yanit = self.yaz({"kod": "sorumlu-yok", "acik": False, "gun": None}, kullanici=kullanici, surum="0")
            self.assertEqual([durum, yanit["kod"]], [403, "yetki-yok"], kullanici)
        self.assertEqual(self.istek("Guest", "GET", YOL)[0], 401)
        self.assertEqual(frappe.db.count(kural_ayari.TABLO), 0)

    def test_projeler_birbirinin_ayarini_gormez(self):
        ikinci = self.ikinci["sahip"]
        # Gövdedeki proje dikkate alınmaz. Proje oturumdan gelir.
        self.istek(ikinci, "PUT", YOL, {"surum": "0", "proje": "istoc", "kurallar": [{"kod": "gorev-gecikti", "acik": False, "gun": 9}]})
        self.assertEqual([self.kural("gorev-gecikti", ikinci)["gun"], self.kural("gorev-gecikti")["gun"]], [9, 3])
        self.assertEqual([kural_ayari.acik("segika", "gorev-gecikti"), kural_ayari.acik("istoc", "gorev-gecikti")], [False, True])
        self.assertEqual(self.oku()["surum"], "0")

    def test_yanlis_istek_reddedilir(self):
        dogru = {"kod": "gorev-gecikti", "acik": True, "gun": 3}
        for satirlar, kod in (
            ([], "kural-gecersiz"),
            ([{**dogru, "kod": "bilinmeyen"}], "kural-gecersiz"),
            ([{**dogru, "kod": ["x"]}], "kural-gecersiz"),
            ([{**dogru, "acik": 1}], "kural-gecersiz"),
            ([dogru, dogru], "kural-gecersiz"),
            ([{"kod": "sorumlu-yok", "acik": True, "gun": 2}], "kural-gecersiz"),
            ([{**dogru, "gun": 0}], "gun-gecersiz"),
            ([{**dogru, "gun": 31}], "gun-gecersiz"),
            ([{**dogru, "gun": True}], "gun-gecersiz"),
            ([{**dogru, "gun": "3"}], "gun-gecersiz"),
            ([{**dogru, "gun": None}], "gun-gecersiz"),
        ):
            durum, yanit = self.yaz(*satirlar)
            self.assertEqual([durum, yanit["kod"]], [400, kod], satirlar)
        self.assertEqual(frappe.db.count(kural_ayari.TABLO), 0)

    def test_eski_surum_reddedilir(self):
        self.assertEqual(self.yaz({"kod": "gorev-gecikti", "acik": True, "gun": 4})[0], 200)
        durum, yanit = self.yaz({"kod": "gorev-gecikti", "acik": True, "gun": 6}, kullanici=OPERASYON, surum="0")
        self.assertEqual([durum, yanit["kod"], self.kural("gorev-gecikti")["gun"]], [409, "surum-eski", 4])

    def calisma(self, **ek):
        frappe.set_user("Administrator")
        frappe.get_doc({"doctype": kural_ayari.CALISMA, "proje": "istoc", "basladi": "2026-11-18 09:02:00", "bitti": "2026-11-18 09:03:00", "bildirim": 0, "gorev": 0, "hata": 0, **ek}).insert(ignore_permissions=True)
        return self.oku()["son_calisma"]

    def test_son_calisma_gercek_kayittan_yazilir(self):
        self.assertEqual([self.oku()["son_calisma"]["calisti"], self.oku()["son_calisma"]["sorunlu"]], [False, False])
        self.assertTrue(self.oku()["son_calisma"]["cumle"].startswith("Kurallar henüz hiç çalışmadı."))
        self.assertIn("18 Kasım 2026 Çarşamba günü saat 09.02 sularında çalıştı. 7 bildirim yazdı. 2 görev açtı.", self.calisma(bildirim=7, gorev=2)["cumle"])
        self.assertTrue(self.calisma(basladi="2026-11-19 09:01:00")["cumle"].endswith("Yeni bildirim yoktu."))
        sorunlu = self.calisma(basladi="2026-11-20 09:01:00", hata=1)
        self.assertEqual([sorunlu["sorunlu"], sorunlu["cumle"].endswith("Yöneticinize haber verin.")], [True, True])
        yarim = self.calisma(basladi="2026-11-21 09:01:00", bitti=None)
        self.assertEqual([yarim["sorunlu"], yarim["cumle"].endswith("Çalışma yarıda kaldı.")], [True, True])
        suren = self.calisma(basladi=frappe.utils.add_to_date(None, years=1), bitti=None)
        self.assertTrue(suren["cumle"].endswith("Çalışma sürüyor."))
        # Öteki proje bu çalışmayı görmez.
        self.assertFalse(self.oku(self.ikinci["sahip"])["son_calisma"]["calisti"])

    def test_ic_tablolar_kullanicilara_kapalidir(self):
        for tablo in (kural_ayari.TABLO, kural_ayari.CALISMA):
            for kullanici in (SAHIP, OPERASYON, ORTAK, self.ikinci["sahip"]):
                self.assertFalse(frappe.has_permission(tablo, "read", user=kullanici), f"{tablo} {kullanici}")
