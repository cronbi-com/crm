"""Plan üreten betiğin testleri. Betik bu depoda kalır, panel sunucusuna aktarılmaz."""

import unittest


class PlanBetigiTesti(unittest.TestCase):
    def test_dosya(self):
        from deploy.crm_segment import birlestir

        rows = [
            {"ad": "Örnek", "telefon": ["05550000000"], "eposta": []},
            {"ad": "Örnek", "telefon": [], "eposta": ["a@example.test"]},
            {"ad": "Örnek", "telefon": ["+905550000000"], "eposta": ["a@example.test"]},
        ]
        self.assertEqual(len(birlestir(rows)), 1)

    def test_diger_numara(self):
        from deploy.crm_segment import birlestir

        rows = [{"telefon": ["05550000000 ::: 05550000001"], "eposta": []}, {"telefon": ["05550000001"], "eposta": []}]
        self.assertEqual(len(birlestir(rows)), 1)

    def test_alan_kodu(self):
        from deploy.crm_segment import yerel

        self.assertEqual(yerel("Ankara", "3120000"), "3123120000")
        self.assertEqual(yerel("İstanbul", "3120000"), "3120000")

    def test_ayri_listeler(self):
        from deploy.crm_segment import ayir

        a = {"telefon": ["+905550000000"], "eposta": []}
        b = {"telefon": [], "eposta": ["b@example.test"]}
        self.assertEqual(ayir([a, b], [a]), [b])

    def test_cok_fazla_anahtari_isaretler(self):
        from deploy.crm_segment import inceleme_gerekir

        self.assertTrue(inceleme_gerekir({"telefon": [], "eposta": [f"ornek{i}@example.test" for i in range(11)]}))
        self.assertFalse(inceleme_gerekir({"telefon": [], "eposta": ["a@example.test"] * 11}))

    def test_dosya_adi_ve_kodlar(self):
        from deploy.crm_segment import satir
        from sales_partner_core.crm.segment import hesapla

        for boy, bas in [(14, 6), (40, 34)]:
            sat = [""] * boy
            veri = satir("istoc-buyer-AVM_KIRTASIYE.csv", sat)
            self.assertEqual(veri["etiket"], "Alıcı")
            sat[bas : bas + 3] = ["ELEKTRONIK&HIRDAVAT", "KIRTASIYE & OYUNCAK", "AVM & UCUZLUK PAZARI"]
            veri = satir("istoc-seller-AVM.csv", sat)
            sonuc = hesapla({"sp_segment_kaynak": veri["etiket"]})[0]
            self.assertIn("Satıcı", veri["etiket"])
            self.assertEqual(set(sonuc["isletme_turu"].split("|")), {"AVM", "Ucuzluk Pazarı"})
            self.assertEqual(set(sonuc["sektor"].split("|")), {"Elektronik", "Hırdavat", "Kırtasiye", "Oyuncak"})
        sat = [""] * 17
        sat[4], sat[12] = "Bakkal", "Toptancı"
        etiket = satir("Outlet.csv", sat)["etiket"]
        self.assertIn("Bakkal", etiket)
        self.assertIn("Toptancı", etiket)

    def test_tek_plan_ve_olcum(self):
        import csv
        import json
        import tempfile
        from pathlib import Path

        from deploy.crm_segment import calistir

        with tempfile.TemporaryDirectory() as klasor:
            ham = Path(klasor)
            cikti = ham / "cikti"
            ad = "istoc-buyer-AVM.csv"
            (ham / "dosyalar.json").write_text(json.dumps([[0, 0, ad]]))
            (ham / ad).write_text("Ad,Email,GSM\nÖrnek Market,a@example.org,05550000000\n")
            calistir(ham, cikti)
            self.assertEqual(len(list(cikti.glob("*.csv"))), 2)
            with (cikti / "istoc-thoptan-eksik-alan-plani.csv").open(encoding="utf-8-sig") as dosya:
                satir = next(csv.DictReader(dosya, delimiter=";"))
            self.assertEqual(satir["etiket"], "Alıcı")
            self.assertEqual(satir["isletme_turu"], "Bakkal/Market")
            self.assertIn("%100", (cikti / "ozet.md").read_text())

    def test_noktali_i_ile_posta(self):
        """Türkçe büyük İ küçük harfe inince anahtarda ikinci bir nokta kalmaz."""
        from deploy.crm_segment import birlestir
        from sales_partner_core.crm.segment import fark

        sonuc = birlestir([{"telefon": [], "eposta": [adres]} for adres in ["İS@example.test", "is@example.test"]])
        self.assertEqual(len(sonuc), 1)
        self.assertEqual(fark({"email": "İS@example.test"})["sp_eposta_anahtari"], "is@example.test")

    def test_merkez_icin_adres_gerekir(self):
        """Liste adı satıcıyı belirler. Merkezi satırın adresi belirler."""
        from deploy.crm_segment import satir

        ad = "istoctaki_firmalar_listesi.csv"
        self.assertFalse(satir(ad, ["", "Örnek", "", "", ""])["is_merkezi"])
        self.assertEqual(satir(ad, ["", "Örnek", "", "", "İSTOÇ 5. Ada"])["is_merkezi"], "İSTOÇ")

    def test_satici_dosyasinda_sektor_uydurulmaz(self):
        """Ticaret listesinde yazmayan sektör dosya adından alınmaz."""
        from deploy.crm_segment import satir
        from sales_partner_core.crm.segment import hesapla

        veri = satir("istoc-seller-Zuccaciye_GENEL.csv", ["", "Örnek", "", "", "", "Toptancı", "", ""])
        sonuc = hesapla({"sp_segment_kaynak": veri["etiket"]})[0]
        self.assertEqual(sonuc["taraf"], "Satıcı")
        self.assertNotIn("sektor", sonuc)

    def test_uretimde_bozuk_posta(self):
        """Bozuk posta eşleşmeye veya plana girmez."""
        from deploy.crm_segment import birlestir

        for adres in ("a..b@example.test", "a@-ornek.test", "a@x..test", "a.@example.test", "ç@example.test"):
            self.assertFalse(birlestir([{"telefon": [], "eposta": [adres]}])[0]["eposta"])

    def test_plan_kaynak_unvanini_korur(self):
        """Yeni adayda kaynak yazımı, filtre anahtarında Türkçe büyük harf kullanılır."""
        import tempfile
        from pathlib import Path

        from deploy.crm_segment import calistir
        from sales_partner_core.crm import segment

        with tempfile.TemporaryDirectory() as klasor:
            ham = Path(klasor)
            (ham / "dosyalar.json").write_text('[[0, 0, "tedarik.csv"]]')
            (ham / "tedarik.csv").write_text("Firma,Ad,Görev,Telefon,Posta,Adres,Etiket,İl\nÖrnek,Örnek,Müdür,05550000001,,,,\n")
            calistir(ham, ham / "cikti")
            veri = (ham / "cikti" / "istoc-thoptan-eksik-alan-plani.csv").read_bytes()
            satir, _ = next(segment.plan_oku(veri))
            self.assertEqual(satir["unvan"], "Müdür")
            self.assertEqual(segment.plan_farki({}, satir)["sp_unvan"], "MÜDÜR")
