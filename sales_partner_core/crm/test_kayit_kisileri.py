"""Bir kayıttaki kişilerin testleri: kişi ekleme, ana kişi, dönüşüm ve birleştirme.

Kabul cümlesi: Bir firmadan üç kart gelince bir aday ve üç kişi olur. Aynı istek iki kez gelirse kopya oluşmaz.
"""

import frappe

from sales_partner_core.crm.test_crm import MUHASEBE, ORTAK, SAHIP
from sales_partner_core.crm.test_hizli_kayit import SEGIKA_ORTAK, YENI
from sales_partner_core.crm.test_kartvizit_fotografi import KartTesti, fotograf

ELA = {"ad": "Ela Kartlı", "unvan": "Müdür", "telefon": "+90 555 010 77 01", "eposta": "ela@ornek.test"}


class TestKayitKisileri(KartTesti):
    def ekle(self, alanlar=ELA, kod=None, tur="aday", kullanici=ORTAK, beklenen=201, anahtar=None, **govde):
        govde = {"kayit_turu": tur, "kayit_kodu": kod or self.kod, "alanlar": alanlar, **govde}
        return self.gonder("crm/kayit-kisileri", govde, kullanici=kullanici, anahtar=anahtar or self.anahtar(), beklenen=beklenen)

    def ana_yap(self, beklenen=200, kullanici=ORTAK, kod=None, **govde):
        yol = f"crm/adaylar/{kod or self.kod}/ana-kisi"
        return self.gonder(yol, govde, kullanici=kullanici, anahtar=self.anahtar(), beklenen=beklenen)

    def ayrinti(self, liste="adaylar", kod=None):
        return self.oku(f"crm/{liste}/{kod or self.kod}")

    def adlar(self, liste="adaylar", kod=None):
        return [(k["ad"], k["ana"]) for k in self.ayrinti(liste, kod)["kisiler"]]

    def test_uc_kart_bir_aday_ve_uc_kisi_acar(self):
        adaylar = frappe.db.count("CRM Lead")
        self.kart(kart_kimligi="kart-ana-01", kart_kisisi="ana")
        self.kart(kart_kimligi="kart-ela-01")
        self.kart(kart_kimligi="kart-ela-01", kart_yuzu="arka")
        self.kart(kart_kimligi="kart-efe-01")
        ela = self.ekle(kart_kimligi="kart-ela-01")
        self.assertTrue(ela["yeni"])
        self.assertEqual({a: ela["kisi"][a] for a in ELA}, ELA)
        self.ekle({"ad": "Efe Kartlı"}, kart_kimligi="kart-efe-01")
        self.assertEqual(self.adlar(), [(YENI["ad"], True), ("Ela Kartlı", False), ("Efe Kartlı", False)])
        kartlar = [(k["kisi"]["ad"], len(k["yuzler"])) for k in self.kartlar()]
        self.assertEqual(kartlar, [(YENI["ad"], 1), ("Ela Kartlı", 2), ("Efe Kartlı", 1)])
        self.assertEqual(frappe.db.count("CRM Lead"), adaylar)
        # Kişinin sorumlusu kaydın sorumlusudur. Kartı kendi kaydında da durur.
        self.assertEqual(frappe.db.get_value("Contact", {"sp_kod": ela["kisi"]["kod"]}, "sp_sahip"), ORTAK)
        self.assertEqual(len(self.kartlar("kisiler", "kisi", ela["kisi"]["kod"])[0]["yuzler"]), 2)

    def test_iki_kez_gelen_istek_kopya_acmaz(self):
        sayi = frappe.db.count("Contact")
        ilk = self.ekle(anahtar="kisi-anahtari-1")
        iki = self.ekle(anahtar="kisi-anahtari-1")
        self.assertEqual(ilk["kisi"], iki["kisi"])
        # Anahtar başka olsa da aynı kişi ikinci kez açılmaz.
        uc = self.ekle()
        self.assertEqual((uc["kisi"]["kod"], uc["yeni"]), (ilk["kisi"]["kod"], False))
        self.assertEqual((frappe.db.count("Contact"), len(self.adlar())), (sayi + 1, 2))

    def test_ortak_firma_numarasi_iki_kisiyi_birlestirmez(self):
        santral = "+90 212 555 01 02"
        bir = self.ekle({"ad": "Ela Kartlı", "telefon": santral, "eposta": "bilgi@ornek.test"})
        iki = self.ekle({"ad": "Efe Kartlı", "telefon": santral, "eposta": "bilgi@ornek.test"})
        self.assertNotEqual(bir["kisi"]["kod"], iki["kisi"]["kod"])
        self.assertEqual(self.ekle({"ad": "ela kartlı", "telefon": santral})["kisi"]["kod"], bir["kisi"]["kod"])

    def test_adayin_kendi_kartinda_ikinci_kisi_acilmaz(self):
        self.kart(kart_kimligi="kart-ana-01")
        sonuc = self.ekle({"ad": "Yanlış Okunan", "telefon": YENI["telefon"]}, kart_kimligi="kart-ana-01")
        self.assertTrue(sonuc["kisi"]["ana"])
        self.assertEqual(len(self.adlar()), 1)
        self.assertTrue(self.kartlar()[0]["kisi"]["ana"])

    def test_yetki_ve_hatali_girdi(self):
        self.ekle(kullanici=MUHASEBE, beklenen=403)
        self.ekle(kullanici=SEGIKA_ORTAK, beklenen=404)
        self.ekle({"unvan": "Müdür"}, beklenen=400)
        self.ekle({"ad": "Ela", "eposta": "hatalı"}, beklenen=400)
        self.ekle(tur="talep", beklenen=400)
        kod = self.ekle(kullanici=SAHIP)["kisi"]["kod"]
        self.ana_yap(kisi_kodu=kod, kullanici=MUHASEBE, beklenen=403)
        self.ana_yap(kisi_kodu=kod, kullanici=SEGIKA_ORTAK, beklenen=404)
        self.assertEqual(self.ana_yap(kisi_kodu="KIS-9999", beklenen=400)["kod"], "kisi-gecersiz")
        # Başka kaydın kişisi bu adayın ana kişisi olamaz.
        self.ana_yap(kisi_kodu=kod, kod=self.yeni_aday(), beklenen=400)

    def test_baska_kaydin_karti_kisiye_verilmez(self):
        self.kart(kart_kimligi="kart-ela-01")
        self.ekle(kod=self.yeni_aday(), kart_kimligi="kart-ela-01")
        self.assertIsNone(self.kartlar()[0]["kisi"])

    def test_ana_kisi_kartlariyla_birlikte_degisir(self):
        self.kart(kart_kimligi="kart-ana-01", kart_kisisi="ana")
        self.kart(kart_kimligi="kart-ela-01")
        self.ekle(kart_kimligi="kart-ela-01")
        self.gonder("crm/notlar", {"kayit_turu": "aday", "kayit_kodu": self.kod, "metin": "Fiyat sordu."}, anahtar=self.anahtar())
        kisiler = self.ana_yap(kart_kimligi="kart-ela-01")["kisiler"]
        self.assertEqual([(k["ad"], k["ana"]) for k in kisiler], [("Ela Kartlı", True), (YENI["ad"], False)])
        aday = self.ayrinti()
        self.assertEqual({a: aday["aday"][a] for a in ELA}, ELA)
        degisen = {x["alan"]: (x["eski"], x["yeni"]) for x in self.oku("crm/denetim-kaydi", kullanici=SAHIP)["kayitlar"][0]["degisiklikler"]}
        self.assertEqual(degisen["Ad ve soyad"], (YENI["ad"], ELA["ad"]))
        self.assertIn(ELA["telefon"], [yeni for _, yeni in degisen.values()])
        self.assertEqual([n["metin"] for n in aday["notlar"]], ["Fiyat sordu."])
        self.assertEqual([k["kisi"]["ad"] for k in self.kartlar()], [YENI["ad"], "Ela Kartlı"])
        # Aynı istek yeniden gelirse kişiler geri dönmez.
        self.assertEqual(self.ana_yap(kart_kimligi="kart-ela-01")["kisiler"][0]["ad"], "Ela Kartlı")
        # Geri değiştirince kopya kişi açılmaz.
        sayi = frappe.db.count("Contact")
        self.ana_yap(kisi_kodu=kisiler[1]["kod"])
        self.assertEqual(self.adlar(), [(YENI["ad"], True), ("Ela Kartlı", False)])
        self.assertEqual(frappe.db.count("Contact"), sayi)

    def test_ana_kisinin_telefonu_ya_da_epostasi_olmali(self):
        kod = self.ekle({"ad": "Efe Kartlı"})["kisi"]["kod"]
        self.assertEqual(self.ana_yap(kisi_kodu=kod, beklenen=400)["kod"], "iletisim-eksik")
        self.assertEqual(self.ana_yap(kisi_kodu=kod, telefon="+90 555 010 77 02")["kisiler"][0]["ad"], "Efe Kartlı")

    def test_donusumde_butun_kisiler_firsata_gecer(self):
        self.kart(kart_kimligi="kart-ela-01")
        ela = self.ekle(kart_kimligi="kart-ela-01")["kisi"]["kod"]
        firsat, kisi, kurum = self.donusmus()
        self.assertEqual(self.adlar("firsatlar", firsat[2]), [(YENI["ad"], True), ("Ela Kartlı", False)])
        self.assertEqual({k["kod"] for k in self.ayrinti("kurumlar", kurum[2])["kisiler"]}, {kisi[2], ela})
        self.assertEqual([k["kisi"]["kod"] for k in self.kartlar(*firsat)], [ela])
        self.assertEqual(self.ana_yap(kisi_kodu=ela, beklenen=409)["kod"], "durum-uygun-degil")
        # Fırsata ve kuruma sonradan da kişi eklenir.
        self.ekle({"ad": "Efe Kartlı"}, kod=firsat[2], tur="firsat")
        self.ekle({"ad": "Ege Kartlı"}, kod=kurum[2], tur="kurum")
        self.assertEqual(len(self.adlar("firsatlar", firsat[2])), 3)
        self.assertEqual(len(self.ayrinti("kurumlar", kurum[2])["kisiler"]), 4)

    def test_baska_kurumdaki_kisi_eklendi_denmez(self):
        kurum = self.donusmus()[2][2]
        kod = self.ekle(tur="kurum", kod=kurum)["kisi"]["kod"]
        baska = frappe.get_doc({"doctype": "CRM Organization", "organization_name": "Öteki Kurum", "sp_sahip": ORTAK}).insert(ignore_permissions=True)
        satir = frappe.db.count("SP CRM Denetim")
        yanit = self.ekle(tur="kurum", kod=baska.sp_kod, beklenen=409)
        self.assertEqual(yanit["kod"], "kisi-baska-kurumda")
        self.assertEqual(frappe.db.count("SP CRM Denetim"), satir)
        self.assertEqual([k["kod"] for k in self.ayrinti("kurumlar", kurum)["kisiler"] if k["ad"] == ELA["ad"]], [kod])

    def test_birlesen_adayin_kisileri_ve_kartlari_kalan_kayda_gecer(self):
        self.kart(fotograf("black"), kart_kimligi="kart-ela-01")
        self.ekle(kart_kimligi="kart-ela-01")
        kalan = self.yeni_aday()
        self.ekle(kod=kalan)
        self.gonder("crm/birlestir", {"kayit_turu": "aday", "kaynak_kodu": self.kod, "hedef_kodu": kalan}, anahtar=None, beklenen=200)
        self.assertEqual([ad for ad, _ in self.adlar(kod=kalan)], [YENI["ad"], "Ela Kartlı"])
        self.assertEqual([k["kisi"]["ad"] for k in self.kartlar(kod=kalan)], ["Ela Kartlı"])

    def test_aday_devredilince_kisileri_de_gecer(self):
        kod = self.ekle()["kisi"]["kod"]
        from sales_partner_core.crm import kayit_kisileri

        ad = frappe.db.get_value("CRM Lead", {"sp_kod": self.kod}, "name")
        kayit_kisileri.sorumluyu_degistir({"_ad": ad, "_sahip": ORTAK}, SAHIP)
        self.assertEqual(frappe.db.get_value("Contact", {"sp_kod": kod}, "sp_sahip"), SAHIP)
