"""Bölge bilgisinin listelerde, formlarda, dosyada ve birleştirmede testleri. Saf kurallar `test_bolge.py` dosyasındadır.

Kabul cümlesi: Satış ekibi il, ilçe ve iş merkezi seçer. İSTOÇ'taki bütün adaylar ve kurumlar tek listede görünür.
"""

import re
from unittest.mock import patch

import frappe

from sales_partner_core.crm import aktarim, liste_sayfalari
from sales_partner_core.crm.depo import Depo
from sales_partner_core.crm.test_birlestirme import BirlestirmeTesti
from sales_partner_core.crm.test_crm import ORTAK, SAHIP
from sales_partner_core.crm.test_liste_alanlari import SuzgecTesti, kosul
from sales_partner_core.crm.test_liste_sayfalari import LISTELER
from sales_partner_core.crm.yetki import crm_baglami

ISTOC = {"sp_sehir": "istanbul", "sp_ilce": "Bağcılar", "sp_is_merkezi": "İSTOÇ"}


class TestBolgeFiltresi(SuzgecTesti):
    def setUp(self):
        super().setUp()
        frappe.set_user("Administrator")
        # Eski kayıtta şehir küçük harfle yazılmış olabilir.
        self.adaylar = self.kodlar(SAHIP, "aday")[:3]
        for kod in self.adaylar[:2]:
            frappe.db.set_value("CRM Lead", {"sp_kod": kod}, ISTOC)
        frappe.db.set_value("CRM Lead", {"sp_kod": self.adaylar[2]}, {"sp_sehir": "Ankara", "sp_ilce": "Yenimahalle", "sp_is_merkezi": "OSTİM"})
        frappe.db.set_value("CRM Organization", {"sp_kod": "KRM-0002"}, ISTOC)

    def test_aday_ve_kurum_bolgeye_gore_suzulur_toplam_ve_sayfa_dogrudur(self):
        k = kosul(("sehir", "biri", ["İstanbul"]), ("ilce", "biri", ["Bağcılar"]), ("is_merkezi", "biri", ["İSTOÇ"]))
        self.assertEqual(set(self.kodlar(SAHIP, "aday", kosul=k)), set(self.adaylar[:2]))
        self.assertEqual(self.kodlar(SAHIP, "kurum", kosul=k), ["KRM-0002"])
        sayfali, govdeler = self.butun_sayfalar(SAHIP, "aday", 1, kosul=k)
        self.assertEqual({a["kod"] for a in sayfali}, set(self.adaylar[:2]))
        self.assertEqual({g["sayfalama"]["toplam"] for g in govdeler}, {2})

    def aday_okumalari(self, cagir=None, **sorgu) -> tuple[dict, list[tuple[str, int]]]:
        """İsteğin aday tablosundan okudukları: `(yanıt, [(sorgu, satır sayısı)])`. `cagir` yoksa istek bir sayfalık aday listesidir."""
        okunan, asil = [], frappe.db.sql

        def say(sorgu_, *girdiler, **ek):
            sonuc = asil(sorgu_, *girdiler, **ek)
            # Yalnız ilk tablo sayılır. Görev sorgusunun iç sorgusu da aday tablosuna bakar.
            tablo = re.search(r"\bfrom `tab([^`]+)`", str(sorgu_), re.I)
            if tablo and tablo[1] == "CRM Lead":
                okunan.append((str(sorgu_), len(sonuc or ())))
            return sonuc

        with patch.object(frappe.db, "sql", say):
            govde = cagir() if cagir else self.sayfa(SAHIP, "aday", 1, 1, **sorgu)
        return govde, okunan

    def test_bolge_suzgeci_yalniz_uyan_adaylarin_gereken_sutunlarini_okur(self):
        """On binlerce adayda süzgeç bekletmez: uymayan aday ve uzun metin sütunları okunmaz."""
        self.assertGreater(len(self.kodlar(SAHIP, "aday")), 3)
        govde, okunan = self.aday_okumalari(kosul=kosul(("is_merkezi", "biri", ["İSTOÇ"])))
        self.assertEqual(govde["sayfalama"]["toplam"], 2)
        self.assertLessEqual(max(adet for _, adet in okunan), 2)
        # Sayım, uyan adaylar, sayfadaki adayın satırı ve "Aramayın" diyenlerin numaraları. Aday başına sorgu yoktur.
        self.assertEqual(len(okunan), 4, [metin for metin, _ in okunan])

    def test_suzgec_ve_arama_uzun_metinleri_yalniz_sayfadaki_aday_icin_okur(self):
        for sorgu in (
            {"kosul": kosul(("is_merkezi", "biri", ["İSTOÇ"]))},
            {"kosul": kosul(("sehir", "dolu"))},
            {"durum": "yeni"},
            {"adim": "arama"},
            {"ara": "a"},
            {"sirala": "ad"},
        ):
            _, okunan = self.aday_okumalari(**sorgu)
            for metin, adet in okunan:
                if "sp_ozel" in metin or "sp_ihtiyac" in metin:
                    self.assertLessEqual(adet, 1, sorgu)

    def test_bolge_penceresinin_sayilari_adaylari_bir_kez_ve_dar_okur(self):
        """Pencere yalnız üç bölge alanını ister. Öteki sütunlar, görevler ve görüşmeler okunmaz."""
        sorgu = {"liste": "aday", "alanlar": "sehir,ilce,is_merkezi", "kosul": kosul(("is_merkezi", "biri", ["İSTOÇ"]))}
        govde, okunan = self.aday_okumalari(lambda: self.govde(SAHIP, "crm/liste-ozeti", **sorgu))
        self.assertEqual([a["alan"] for a in govde["alanlar"]], ["sehir", "ilce", "is_merkezi"])
        self.assertEqual(govde["toplam"], 2)
        self.assertEqual(len(okunan), 1, [metin for metin, _ in okunan])
        for sutun in ("sp_ozel", "sp_ihtiyac", "lead_name", "sp_ilgi", "tabCRM Task", "tabSP CRM Hareket"):
            self.assertNotIn(sutun, okunan[0][0])

    def test_eski_yazimla_saklanan_filtre_calisir(self):
        self.assertEqual(self.kodlar(SAHIP, "kurum", kosul=kosul(("sehir", "biri", ["ISTANBUL"]))), self.kodlar(SAHIP, "kurum", kosul=kosul(("sehir", "biri", ["İstanbul"]))))

    def test_firsat_ve_kisi_kurumunun_bolgesiyle_suzulur(self):
        k = kosul(("is_merkezi", "biri", ["İSTOÇ"]))
        for liste in ("firsat", "kisi"):
            satirlar = self.tam(SAHIP, liste)[LISTELER[liste][1]]
            beklenen = [s["kod"] for s in satirlar if s["kurum_kodu"] == "KRM-0002"]
            self.assertTrue(beklenen, liste)
            self.assertEqual(self.kodlar(SAHIP, liste, kosul=k), beklenen, liste)

    def test_secenekler_dizin_okunmadan_gelir_ve_sehrini_tasir(self):
        with patch.object(liste_sayfalari, "aday_suzgec_dizini", side_effect=AssertionError("dizin okundu")):
            alanlar = self.alanlar(SAHIP, "aday")
        self.assertIn("İstanbul", {s["kod"] for s in alanlar["sehir"]["secenekler"]})
        self.assertNotIn("istanbul", {s["kod"] for s in alanlar["sehir"]["secenekler"]})
        merkezler = {s["kod"]: s["sehirler"] for s in alanlar["is_merkezi"]["secenekler"]}
        self.assertEqual(merkezler, {"İSTOÇ": ["İstanbul"], "OSTİM": ["Ankara"]})
        self.assertEqual({s["kod"] for s in alanlar["ilce"]["secenekler"]}, {"Bağcılar", "Yenimahalle"})

    def test_ortak_gormedigi_kaydin_bolgesini_secenekte_gormez(self):
        frappe.db.set_value("CRM Lead", {"sp_kod": ("in", self.kodlar(ORTAK, "aday"))}, {"sp_sehir": None, "sp_ilce": None, "sp_is_merkezi": None})
        gizli = next(k for k in self.kodlar(SAHIP, "aday") if k not in self.kodlar(ORTAK, "aday"))
        frappe.db.set_value("CRM Lead", {"sp_kod": gizli}, ISTOC)
        self.assertEqual(self.alanlar(ORTAK, "aday")["is_merkezi"]["secenekler"], [])

    def test_kurum_is_merkeziyle_aranir(self):
        self.assertEqual(self.kodlar(SAHIP, "kurum", ara="istoç"), ["KRM-0002"])

    def test_bolge_listesi_yalniz_basvuru_verisidir(self):
        yanit = self.govde(ORTAK, "crm/bolgeler")
        self.assertEqual(set(yanit), {"iller", "is_merkezleri"})
        self.assertEqual(len(yanit["iller"]), 81)
        self.assertEqual(set(yanit["is_merkezleri"][0]), {"ad", "il", "ilce", "tur", "sektor"})

    def test_dosyada_bolge_sutunlari_vardir(self):
        frappe.set_user(SAHIP)
        d = Depo(crm_baglami())
        for tablo, kod in ((aktarim._adaylar, self.adaylar[0]), (aktarim._kurumlar, "KRM-0002")):
            basliklar, satirlar = tablo(d)
            satir = dict(zip(basliklar, next(s for s in satirlar if s[0] == kod)))
            self.assertEqual([satir[b] for b in ("Şehir", "İlçe", "İş merkezi")], ["İstanbul", "Bağcılar", "İSTOÇ"])


class TestBolgeKaydi(BirlestirmeTesti):
    def test_aday_formu_bolgeyi_duzelterek_yazar_ve_siler(self):
        a = self.aday(ad="Bölge Deneme", telefon="+90 555 123 45 67", is_merkezi="istoc")
        self.assertEqual([a["sehir"], a["ilce"], a["is_merkezi"]], ["İstanbul", "Bağcılar", "İSTOÇ"])
        ayrinti = self.al(ORTAK, f"crm/adaylar/{a['kod']}")
        degerler = {k: v for k, v in ayrinti["form_degerleri"].items() if k != "is_merkezi"}
        durum, yanit = self.istek(ORTAK, "PATCH", f"crm/adaylar/{a['kod']}", {"surum": ayrinti["aday"]["surum"], "alanlar": degerler, "mukerrer_onayi": True})
        self.assertEqual(durum, 200, yanit)
        self.assertEqual([yanit["aday"]["ilce"], yanit["aday"]["is_merkezi"]], ["Bağcılar", None])

    def test_celisen_il_ve_ilce_kaydedilmez(self):
        durum, yanit = self.istek(ORTAK, "POST", "crm/adaylar", {"alanlar": {"kaynak": "fuar", "ad": "X Y", "telefon": "+90 555 123 45 68", "sehir": "Ankara", "ilce": "Bağcılar"}})
        self.assertEqual((durum, yanit["kod"]), (400, "alan-gecersiz"))
        self.assertIn("Ankara şehrinde", yanit["mesaj"])

    def test_birlestirme_uc_alani_birlikte_tasir(self):
        frappe.db.set_value("CRM Lead", self.ad(self.eski["kod"]), {"sp_sehir": "Ankara", "sp_ilce": "Yenimahalle", "sp_is_merkezi": "OSTİM"}, update_modified=False)
        frappe.db.set_value("CRM Lead", self.ad(self.yeni["kod"]), ISTOC, update_modified=False)
        alan = self.alan(self.karsilastir(), "sehir")
        self.assertEqual(alan["ad"], "Bölge")
        kalan = self.birlestir(alanlar={"sehir": self.yeni["kod"]})["aday"]
        self.assertEqual([kalan["sehir"], kalan["ilce"], kalan["is_merkezi"]], ["İstanbul", "Bağcılar", "İSTOÇ"])

    def test_birlestirme_secim_yoksa_dolu_bolgeyi_korur(self):
        frappe.db.set_value("CRM Lead", self.ad(self.eski["kod"]), {"sp_sehir": "İstanbul", "sp_ilce": None, "sp_is_merkezi": None}, update_modified=False)
        frappe.db.set_value("CRM Lead", self.ad(self.yeni["kod"]), ISTOC, update_modified=False)
        self.assertEqual(self.alan(self.karsilastir(), "sehir")["onerilen_kod"], self.yeni["kod"])
        kalan = self.birlestir()["aday"]
        self.assertEqual([kalan["sehir"], kalan["ilce"], kalan["is_merkezi"]], ["İstanbul", "Bağcılar", "İSTOÇ"])

    def test_celismeyen_bolgeler_birlikte_kalir(self):
        frappe.db.set_value("CRM Lead", self.ad(self.eski["kod"]), {"sp_sehir": "İstanbul", "sp_ilce": "Bağcılar", "sp_is_merkezi": None}, update_modified=False)
        frappe.db.set_value("CRM Lead", self.ad(self.yeni["kod"]), {"sp_sehir": "İstanbul", "sp_ilce": None, "sp_is_merkezi": "HESKOOP"}, update_modified=False)
        self.assertEqual(self.alan(self.karsilastir(), "sehir")["birlesen"], "İstanbul, Bağcılar, HESKOOP")
        kalan = self.birlestir()["aday"]
        self.assertEqual([kalan["sehir"], kalan["ilce"], kalan["is_merkezi"]], ["İstanbul", "Bağcılar", "HESKOOP"])

    def test_aday_firsata_donusunce_yeni_kurum_bolgeyi_alir(self):
        a = self.aday(ad="Dönüşen Kişi", kurum_adi="Bölge Deneme Kurumu", telefon="+90 555 123 45 69", is_merkezi="PERPA")
        surum = self.al(ORTAK, f"crm/adaylar/{a['kod']}")["aday"]["surum"]
        yanit = self.ekle(ORTAK, f"crm/adaylar/{a['kod']}/donustur", {"surum": surum, "alanlar": {"firsat_adi": "Deneme", "tutar": 100}})
        kurum = self.al(ORTAK, f"crm/kurumlar/{yanit['kurum_kodu']}")["kurum"]
        self.assertEqual([kurum["sehir"], kurum["ilce"], kurum["is_merkezi"]], ["İstanbul", "Şişli", "PERPA"])
