"""Bölge kurallarının testleri: il, ilçe ve iş merkezi. Veritabanı gerekmez."""

import unittest

from sales_partner_core.crm import bolge


class BirlestirmeTesti(unittest.TestCase):
    def birlesen(self, bir: tuple, iki: tuple) -> tuple | None:
        yerler = [dict(zip(bolge.ALANLAR, yer, strict=True)) for yer in (bir, iki)]
        sonuclar = [bolge.birlestir(*yerler), bolge.birlestir(*reversed(yerler))]
        self.assertEqual(sonuclar[0], sonuclar[1])
        return sonuclar[0] and tuple(sonuclar[0].values())

    def test_celismeyen_bolgeler_birlesir(self):
        self.assertEqual(self.birlesen(("İstanbul", "Bağcılar", None), ("İstanbul", None, "HESKOOP")), ("İstanbul", "Bağcılar", "HESKOOP"))
        self.assertEqual(self.birlesen(("İstanbul", None, None), ("İstanbul", "Bağcılar", "İSTOÇ")), ("İstanbul", "Bağcılar", "İSTOÇ"))
        # Aynı ad iki ayrı alanda yazıyorsa ikisi de kalır.
        self.assertEqual(self.birlesen(("İstanbul", "Bağcılar", None), ("İstanbul", None, "Bağcılar")), ("İstanbul", "Bağcılar", "Bağcılar"))

    def test_celisen_ya_da_sehri_bilinmeyen_bolge_birlesmez(self):
        self.assertIsNone(self.birlesen(("İstanbul", "Bağcılar", None), ("Ankara", None, "OSTİM")))
        self.assertIsNone(self.birlesen(("İstanbul", "Bağcılar", None), ("İstanbul", "Şişli", None)))
        # Şehri yazılmamış çarşı başka bir şehirde olabilir.
        self.assertIsNone(self.birlesen(("İstanbul", "Bağcılar", None), (None, None, "Küçük Çarşı")))
        # PERPA Şişli'dedir.
        self.assertIsNone(self.birlesen(("İstanbul", "Bağcılar", None), ("İstanbul", None, "PERPA")))

    def test_ayni_ya_da_bos_bolgede_birlesecek_bilgi_yoktur(self):
        self.assertIsNone(self.birlesen(("İstanbul", "Bağcılar", None), ("İstanbul", "Bağcılar", None)))
        self.assertIsNone(self.birlesen(("İstanbul", "Bağcılar", None), (None, None, None)))


class BasvuruVerisiTesti(unittest.TestCase):
    def test_il_ve_ilce_sayisi_tamdir(self):
        iller = bolge.iller()
        self.assertEqual(len(iller), 81)
        self.assertEqual(sum(len(x) for x in iller.values()), 973)
        # Büyükşehir olmayan 51 ilin merkez ilçesi vardır.
        self.assertEqual(sum("Merkez" in x for x in iller.values()), 51)
        for il, ilceler in iller.items():
            self.assertEqual(len({bolge.sade(x) for x in ilceler}), len(ilceler), il)

    def test_is_merkezi_kendi_ilinde_ve_o_ilin_ilcesindedir(self):
        merkezler = bolge.merkezler()
        self.assertEqual(len({bolge.sade(m["ad"]) for m in merkezler}), len(merkezler))
        for m in merkezler:
            self.assertIn(m["il"], bolge.iller(), m["ad"])
            if m["ilce"]:
                self.assertIn(m["ilce"], bolge.iller()[m["il"]], m["ad"])
                self.assertTrue(m["ilce_kaynagi"], m["ad"])
            self.assertTrue(m["tur"] and m["sektor"], m["ad"])

    def test_ayni_yazim_ayni_ilde_iki_merkeze_gitmez(self):
        gorulen = {}
        for m in bolge.merkezler():
            for yazim in {bolge.sade(x) for x in (m["ad"], *m["yazimlar"])}:
                self.assertEqual(gorulen.setdefault((m["il"], yazim), m["ad"]), m["ad"])


class AdlarTesti(unittest.TestCase):
    def test_il_farkli_yazimlardan_bulunur(self):
        for yazim in ("İstanbul", "istanbul", "ISTANBUL", "İSTANBUL", " İstanbul ", "I\u0307stanbul"):
            self.assertEqual(bolge.il_adi(yazim), "İstanbul", yazim)
        self.assertEqual(bolge.il_adi("Afyon"), "Afyonkarahisar")
        self.assertEqual(bolge.il_adi("Urfa"), "Şanlıurfa")
        self.assertIsNone(bolge.il_adi("Berlin"))
        self.assertIsNone(bolge.il_adi(None))

    def test_taninmayan_sehir_oldugu_gibi_kalir(self):
        self.assertEqual(bolge.sehir_yaz("Berlin"), "Berlin")
        self.assertEqual(bolge.sehir_yaz("izmir"), "İzmir")
        self.assertIsNone(bolge.sehir_yaz(""))
        self.assertIsNone(bolge.sehir_yaz(None))

    def test_merkez_farkli_yazimlardan_bulunur(self):
        for yazim in ("istoc", "İSTOÇ", "İstoç", "İstanbul Toptancılar Çarşısı"):
            self.assertEqual(bolge.merkez_bul(yazim, None)["ad"], "İSTOÇ", yazim)

    def test_ortak_ad_ile_gore_ayrilir(self):
        self.assertEqual(bolge.merkez_bul("Toptancılar Sitesi", "Konya")["ad"], "Konya Toptancılar Sitesi")
        self.assertIsNone(bolge.merkez_bul("Toptancılar Sitesi", None))
        self.assertIsNone(bolge.merkez_bul("Toptancılar Sitesi", "İstanbul"))


class AlanKoduTesti(unittest.TestCase):
    def test_sabit_hat_ili_soyler(self):
        for telefon, il in (("0212 549 12 34", "İstanbul"), ("+90-2165491234", "İstanbul"), ("90 312 555 12 34", "Ankara"), ("0090 (232) 555 12 34", "İzmir")):
            self.assertEqual(bolge.telefon_ili(telefon), il, telefon)

    def test_oteki_numaralar_il_soylemez(self):
        # Ülke kodu ya da baştaki sıfır yoksa numara yabancı olabilir. Örneğin 212 New York'un da kodudur.
        numaralar = ("0555 123 45 67", "0850 123 45 67", "0800 123 45 67", "444 1 234", "+1 212 555 1234", "2125551234", "0392 123 45 67", "549 12 34", "0212 549 12 34 105", "", None)
        for telefon in numaralar:
            self.assertIsNone(bolge.telefon_ili(telefon), telefon)

    def test_her_ilin_kodu_vardir(self):
        self.assertEqual(set(bolge.alan_kodlari().values()), set(bolge.iller()))


class DuzeltTesti(unittest.TestCase):
    def duzelt(self, sehir=None, ilce=None, merkez=None):
        return bolge.duzelt(sehir, ilce, merkez)

    def test_yazim_duzelir(self):
        degerler, mesaj = self.duzelt("istanbul", "bagcilar", "istoc")
        self.assertIsNone(mesaj)
        self.assertEqual(degerler, {"sehir": "İstanbul", "ilce": "Bağcılar", "is_merkezi": "İSTOÇ"})

    def test_bilinen_merkez_bos_ili_ve_ilceyi_doldurur(self):
        degerler, mesaj = self.duzelt(merkez="ostim")
        self.assertIsNone(mesaj)
        self.assertEqual(degerler, {"sehir": "Ankara", "ilce": "Yenimahalle", "is_merkezi": "OSTİM"})

    def test_yaygin_ad_sehri_tahmin_etmez(self):
        for ad in ("3. Sanayi Sitesi", "Gıda Çarşısı", "Siteler"):
            self.assertEqual(self.duzelt(merkez=ad), ({"sehir": None, "ilce": None, "is_merkezi": ad}, None), ad)
        self.assertEqual(self.duzelt("Ankara", merkez="siteler")[0]["ilce"], "Altındağ")

    def test_ilcesi_bilinmeyen_merkez_ilceyi_bos_birakir(self):
        degerler, _ = self.duzelt(merkez="heskoop")
        self.assertEqual(degerler, {"sehir": "İstanbul", "ilce": None, "is_merkezi": "HESKOOP"})

    def test_tek_ilde_olan_ilce_ili_doldurur(self):
        self.assertEqual(self.duzelt(ilce="Kadıköy")[0]["sehir"], "İstanbul")

    def test_iki_ilde_olan_ilce_il_ister(self):
        degerler, mesaj = self.duzelt(ilce="Edremit")
        self.assertIsNone(degerler)
        self.assertEqual(mesaj, "“Edremit” adlı ilçe birden çok şehirde var. Şehri de yazın.")

    def test_ilce_baska_ildeyse_hata_verir(self):
        degerler, mesaj = self.duzelt("Ankara", "Bağcılar")
        self.assertIsNone(degerler)
        self.assertEqual(mesaj, "Ankara şehrinde “Bağcılar” adlı ilçe yok. Şehri ya da ilçeyi düzeltin.")

    def test_merkez_baska_ildeyse_hata_verir(self):
        degerler, mesaj = self.duzelt("Ankara", None, "İSTOÇ")
        self.assertIsNone(degerler)
        self.assertEqual(mesaj, "İSTOÇ, İstanbul şehrindedir. Şehri ya da iş merkezini düzeltin.")

    def test_listede_olmayan_merkez_ve_yabanci_sehir_yazilabilir(self):
        self.assertEqual(self.duzelt("Rize", None, "Yeni Çarşı")[0], {"sehir": "Rize", "ilce": None, "is_merkezi": "Yeni Çarşı"})
        self.assertEqual(self.duzelt("Berlin", "Mitte")[0], {"sehir": "Berlin", "ilce": "Mitte", "is_merkezi": None})

    def test_ili_yazilmayan_ve_taninmayan_ilce_sehir_ister(self):
        degerler, mesaj = self.duzelt(ilce="Olmayan")
        self.assertIsNone(degerler)
        self.assertEqual(mesaj, "“Olmayan” adlı ilçeyi bulamadık. Şehri de yazın.")

    def test_hepsi_bossa_bos_kalir(self):
        self.assertEqual(self.duzelt()[0], {"sehir": None, "ilce": None, "is_merkezi": None})


class SemaTesti(unittest.TestCase):
    def test_eski_ozel_alan_formdaki_bolge_alaninin_yerine_gecmez(self):
        from sales_partner_core.crm.sema import form_semasi

        eski = {"anahtar": "ilce", "etiket": "İlçe", "tur": "secim", "zorunlu": True, "secenekler": [{"kod": "a", "ad": "A"}]}
        for form, hedef in (("kurum-duzenle", "kurum"), ("aday-duzenle", "aday")):
            sema = form_semasi(form, {}, {hedef: [eski]})
            self.assertEqual(sema["properties"]["ilce"]["x-oneri"], "ilce")
            self.assertNotIn("ilce", sema["required"])

    def test_form_bolgeyi_duzeltir_ve_yanlisi_soyler(self):
        from sales_partner_core.crm.sema import form_semasi, semayla_dogrula

        sema = form_semasi("kurum-duzenle", {})
        temel = {"ad": "Örnek", "sektor": "Gıda", "sehir": "istanbul"}
        alanlar, mesaj = semayla_dogrula(sema, {**temel, "is_merkezi": "istoc"})
        self.assertIsNone(mesaj)
        self.assertEqual((alanlar["sehir"], alanlar["ilce"], alanlar["is_merkezi"]), ("İstanbul", "Bağcılar", "İSTOÇ"))
        # Boş alanın anahtarı yoktur. Formun öteki alanları da böyledir.
        self.assertNotIn("ilce", semayla_dogrula(sema, temel)[0])
        self.assertIn("Ankara şehrinde", semayla_dogrula(sema, {**temel, "sehir": "Ankara", "ilce": "Bağcılar"})[1])
