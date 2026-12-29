"""Modelin bulduğu bölge bilgisinin denetimi. Veritabanı ve model gerekmez."""

import unittest

from sales_partner_core.crm import bolge_ayiklama as a


def girdi(no=1, kurum_adi="", adres="", sehir=""):
    return {"no": no, "kurum_adi": kurum_adi, "adres": adres, "sehir": sehir}


def model(no=1, il=None, ilce=None, is_merkezi=None):
    return {"no": no, "il": il, "ilce": ilce, "is_merkezi": is_merkezi}


def bul(g: dict, m: dict) -> dict:
    return a.denetle([g], [m])[0]


class BicimTesti(unittest.TestCase):
    def test_eksik_fazla_ve_yinelenen_sira_numarasi_reddedilir(self):
        for cikti in ([], [model(2)], [model(1), model(1)], {}, [{"no": 1}], [{**model(1), "not": "x"}], [model(1, il=5)]):
            with self.assertRaises(a.CiktiGecersiz):
                a.denetle([girdi(1)], cikti)

    def test_sira_numarasi_metin_ya_da_dogru_yanlis_olamaz(self):
        for no in ("1", True):
            with self.assertRaises(a.CiktiGecersiz):
                a.denetle([girdi(1)], [model(no)])

    def test_istem_yalniz_dort_alani_tasir(self):
        istem = a.istem_yaz([{**girdi(1, "Örnek Ltd", "Bağcılar", "İstanbul"), "telefon": "0555"}])
        self.assertIn("Örnek Ltd", istem)
        self.assertNotIn("0555", istem)

    def test_adresteki_telefon_ve_eposta_modele_gitmez(self):
        temiz = a.kisisel_sil("İstoç 5. Ada No:12 Bağcılar Tel: 0 (555) 123 45 67 +905551234567 ali@ornek.com")
        self.assertEqual(temiz, "İstoç 5. Ada No:12 Bağcılar Tel:")
        for numara in ("0212/549 12 34", "Tel02125491234", "Tel: 549 12 34", "GSM 555-12-34", "Faks:5491234"):
            self.assertNotRegex(a.kisisel_sil(f"No 12 {numara}"), r"\d{3}", numara)
        self.assertEqual(a.kisisel_sil("İstoç 24. Ada No 101-103 34218 Bağcılar"), "İstoç 24. Ada No 101-103 34218 Bağcılar")


class DayanakTesti(unittest.TestCase):
    def test_metinde_yazan_bolge_bulunur(self):
        s = bul(girdi(adres="Mahmutbey Mah. İstoç 5. Ada No 12 Bağcılar/İstanbul"), model(il="İstanbul", ilce="Bağcılar", is_merkezi="istoc"))
        self.assertEqual(s["degerler"], {"sehir": "İstanbul", "ilce": "Bağcılar", "is_merkezi": "İSTOÇ"})
        self.assertEqual(s["belirsiz"], [])

    def test_ayirt_edici_ad_kurum_adindan_da_bulunur(self):
        s = bul(girdi(kurum_adi="Örnek Perpa Elektrik"), model(is_merkezi="PERPA"))
        self.assertEqual(s["degerler"], {"sehir": "İstanbul", "ilce": "Şişli", "is_merkezi": "PERPA"})

    def test_metinde_olmayan_deger_bos_kalir_ve_ayri_yazilir(self):
        s = bul(girdi(kurum_adi="Örnek Ltd", sehir="İstanbul"), model(il="İstanbul", ilce="Şişli", is_merkezi="PERPA"))
        self.assertEqual(s["degerler"], {"sehir": "İstanbul"})
        self.assertEqual({b["alan"] for b in s["belirsiz"]}, {"ilce", "is_merkezi"})

    def test_sokak_ve_mahalle_adi_dayanak_sayilmaz(self):
        s = bul(girdi(adres="Fatih Cad. No 3 Ankara Bulvarı", sehir="İzmir"), model(il="Ankara", ilce="Fatih"))
        self.assertEqual(s["degerler"], {})
        self.assertEqual({b["alan"] for b in s["belirsiz"]}, {"sehir", "ilce"})

    def test_yaygin_ad_yalniz_adresten_ve_kendi_ilinde_bulunur(self):
        self.assertEqual(bul(girdi(kurum_adi="Laleli Halı", sehir="İstanbul"), model(il="İstanbul", is_merkezi="Laleli"))["degerler"], {"sehir": "İstanbul"})
        self.assertEqual(bul(girdi(adres="Laleli", sehir="Edirne"), model(il="Edirne", is_merkezi="Laleli"))["degerler"], {"sehir": "Edirne"})
        self.assertEqual(
            bul(girdi(adres="Laleli, İstanbul"), model(il="İstanbul", is_merkezi="Laleli"))["degerler"],
            {"sehir": "İstanbul", "ilce": "Fatih", "is_merkezi": "Laleli"},
        )

    def test_kurum_adindaki_sehir_ve_kisi_adi_dayanak_sayilmaz(self):
        s = bul(girdi(kurum_adi="Fatih Bursa Tekstil"), model(il="Bursa", ilce="Fatih"))
        self.assertEqual(s["degerler"], {})

    def test_celisen_sehir_ve_merkez_yazilmaz(self):
        s = bul(girdi(kurum_adi="OSTİM Rulman", sehir="İstanbul"), model(il="İstanbul", is_merkezi="OSTİM"))
        self.assertEqual(s["degerler"], {"sehir": "İstanbul"})
        self.assertEqual([b["alan"] for b in s["belirsiz"]], ["is_merkezi"])

    def test_adreste_baska_il_yaziyorsa_hicbir_deger_yazilmaz(self):
        for il in (None, "Ankara"):
            s = bul(girdi(kurum_adi="Ostim Rulman", adres="Karatay Konya"), model(il=il, is_merkezi="OSTİM"))
            self.assertEqual(s["degerler"], {}, il)
            self.assertTrue(s["belirsiz"])

    def test_metinde_iki_il_varsa_hicbir_deger_yazilmaz(self):
        s = bul(girdi(adres="Merkez İstanbul, Şube Ankara"), model(il="İstanbul"))
        self.assertEqual(s["degerler"], {})
        self.assertIn("birden çok il", s["belirsiz"][0]["neden"])

    def test_modelin_ili_ilceden_cikan_ille_celisirse_yazilmaz(self):
        s = bul(girdi(adres="Şehitkamil No 5"), model(il="Samsun", ilce="Şehitkamil"))
        self.assertEqual(s["degerler"], {})

    def test_merkezin_ilcesi_adresteki_ilceyle_celisirse_merkez_yazilmaz(self):
        s = bul(girdi(kurum_adi="Perpa Elektrik", adres="Kadıköy/İstanbul"), model(il="İstanbul", ilce="Kadıköy", is_merkezi="PERPA"))
        self.assertEqual(s["degerler"], {"sehir": "İstanbul", "ilce": "Kadıköy"})
        self.assertEqual([b["alan"] for b in s["belirsiz"]], ["is_merkezi"])

    def test_asfalt_han_ve_pasaj_adi_dayanak_sayilmaz(self):
        for adres in ("Ankara Asfaltı No 5", "Ankara Han", "Ankara Pasajı", "Ankara Karayolu"):
            self.assertEqual(bul(girdi(adres=adres), model(il="Ankara"))["degerler"], {}, adres)

    def test_metinde_iki_merkez_varsa_merkez_ayri_yazilir(self):
        s = bul(girdi(adres="Merkez: İSTOÇ, Şube: PERPA, İstanbul"), model(il="İstanbul", is_merkezi="İSTOÇ"))
        self.assertEqual(s["degerler"], {"sehir": "İstanbul"})
        self.assertIn("birden çok", s["belirsiz"][0]["neden"])

    def test_listede_olmayan_merkez_ayri_yazilir(self):
        s = bul(girdi(adres="Hayal Çarşısı, Bursa"), model(il="Bursa", is_merkezi="Hayal Çarşısı"))
        self.assertEqual(s["degerler"], {"sehir": "Bursa"})
        self.assertEqual(s["belirsiz"][0]["deger"], "Hayal Çarşısı")

    def test_tek_ilde_olan_ilce_ili_doldurur(self):
        self.assertEqual(bul(girdi(adres="Şehitkamil"), model(il="Gaziantep", ilce="Şehitkamil"))["degerler"], {"sehir": "Gaziantep", "ilce": "Şehitkamil"})


class PlanTesti(unittest.TestCase):
    def test_yalniz_bos_alan_dolar(self):
        yeni, neden = a.planla({"sehir": "istanbul", "ilce": None, "is_merkezi": ""}, {"sehir": "İstanbul", "ilce": "Bağcılar", "is_merkezi": "İSTOÇ"})
        self.assertEqual((yeni, neden), ({"ilce": "Bağcılar", "is_merkezi": "İSTOÇ"}, None))

    def test_dolu_alanla_celisen_kayit_degismez(self):
        yeni, neden = a.planla({"sehir": "Ankara", "ilce": None, "is_merkezi": None}, {"sehir": "İstanbul", "ilce": "Bağcılar"})
        self.assertEqual(yeni, {})
        self.assertTrue(neden)

    def test_dolu_ilceyle_celisen_merkez_yazilmaz(self):
        yeni, neden = a.planla({"sehir": "İstanbul", "ilce": "Fatih", "is_merkezi": None}, {"sehir": "İstanbul", "ilce": "Bağcılar", "is_merkezi": "İSTOÇ"})
        self.assertEqual(yeni, {})
        self.assertIn("Fatih", neden)

    def test_ikinci_kez_calisinca_is_kalmaz(self):
        dolu = {"sehir": "İstanbul", "ilce": "Bağcılar", "is_merkezi": "İSTOÇ"}
        self.assertEqual(a.planla(dolu, dolu), ({}, None))
