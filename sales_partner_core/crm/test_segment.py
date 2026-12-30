import unittest

from sales_partner_core.crm import liste_ozeti, liste_suzgeci


class SegmentTesti(unittest.TestCase):
    def test_kanit(self):
        from sales_partner_core.crm.segment import hesapla

        for etiket, taraf in [
            ("İstoç Tedarikçi Hırdavat", "Satıcı"),
            ("İstoç Müşteri Avm", "Alıcı"),
            ("Restaurant", "Alıcı"),
            ("Tedarikçi Alıcı", "Alıcı|Satıcı"),
            ("TANIMSIZ", None),
        ]:
            sonuc, iz = hesapla({"job_title": etiket, "lead_name": "İSTOÇ Deneme"})
            self.assertEqual(sonuc.get("taraf"), taraf)
            self.assertEqual(bool(iz.get("taraf")), bool(taraf))
            self.assertFalse(sonuc.get("unvan"))

    def test_not(self):
        from sales_partner_core.crm.segment import hesapla

        s, _ = hesapla(
            {
                "job_title": "GENEL MÜDÜR",
                "sp_is_merkezi": "istoc",
                "notlar": "<p>Sektör: ZUCCACIYE & Züccaciye, BIJOUTERIE, BIJUTERI</p><p>Diğer telefonlar: 444 00 00</p>",
            }
        )
        self.assertEqual(set(s["sektor"].split("|")), {"Bijuteri", "Züccaciye"})
        self.assertEqual((s["unvan"], s["ilce"], s["telefon_turu"]), ("GENEL MÜDÜR", "Bağcılar", "Müşteri hizmetleri"))

    def test_iletisim(self):
        from sales_partner_core.crm.segment import hesapla

        for no, tur in [
            ("+90905550000000", "GSM"),
            ("02120000000", "Sabit"),
            ("08500000000", "Müşteri hizmetleri"),
            ("+908000000000", "Müşteri hizmetleri"),
            ("+441234567890", "Yurt dışı"),
            ("123", "Hatalı"),
            ("", None),
        ]:
            s, _ = hesapla({"phone": no, "email": "a@gmail.com"})
            self.assertEqual(s.get("telefon_turu"), tur)
            self.assertEqual(s["eposta_turu"], "Kişisel (Gmail gibi)")
        s, _ = hesapla({"mobile_no": "02120000000", "phone": "05550000000", "email": "a@example.test"})
        self.assertEqual(set(s["telefon_turu"].split("|")), {"GSM", "Sabit"})
        self.assertEqual(s["eposta_turu"], "Kurumsal")

    def test_eski_eposta_turu_planda_ve_kayitta(self):
        from sales_partner_core.crm.segment import oku, plan_farki

        eski = "Kurumsal|Ücretsiz"
        yeni = "Kurumsal|Kişisel (Gmail gibi)"
        self.assertEqual(oku({"sp_eposta_turu": eski})["eposta_turu"], yeni)
        self.assertEqual(plan_farki({}, {"eposta_turu": eski})["sp_eposta_turu"], yeni)

    def test_koruma(self):
        from sales_partner_core.crm.segment import fark

        x = {"job_title": "Tedarikçi", "sp_sektor": "Elle", "sp_is_merkezi": "İSTOÇ"}
        x.update(fark(x))
        self.assertEqual(fark(x), {})
        self.assertEqual(x["sp_ilce"], "Bağcılar")
        x.update(job_title="Müşteri AVM")
        x.update(fark(x))
        self.assertEqual((x["sp_taraf"], x["sp_sektor"]), ("Alıcı", "Elle"))
        x.update(sp_taraf="Satıcı", job_title="Alıcı")
        self.assertNotIn("sp_taraf", fark(x))

    def test_coklu(self):
        a = {"alan": "sektor", "tur": "secim", "secenekler": [{"kod": "Kitap"}]}
        s = {"sektor": "Kitap|Oyuncak"}
        k = {"alan": "sektor", "tur": "secim", "islem": "biri", "deger": ["Kitap"]}
        self.assertTrue(liste_suzgeci._kurala_uyar(k, s, ""))
        self.assertEqual(liste_ozeti.alan_ozeti(a, [s], [s], "")["degerler"][0]["sayi"], 1)

    def test_tek_aday(self):
        from sales_partner_core.crm.segment import tamamla

        k = {"sehir": "Ankara"}
        a = {"sehir": "Van", "sektor": "Kitap", "unvan": "Müdür"}
        self.assertEqual(tamamla(k, {"sektor": "Giyim"}, [a])["sektor"], "Giyim")
        self.assertEqual(tamamla(k, {}, [a])["sehir"], "Ankara")
        self.assertFalse(tamamla(k, {}, [a, a]).get("unvan"))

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

    def test_anahtarlar(self):
        from sales_partner_core.crm.segment import fark

        x = fark({"mobile_no": "+90 555 000 00 00", "phone": "123", "email": "A@example.test"})
        self.assertEqual(x["sp_tel1"], "905550000000")
        self.assertNotIn("sp_tel2", x)
        self.assertEqual(x["sp_eposta_anahtari"], "a@example.test")

    def test_firma(self):
        from sales_partner_core.crm.segment import fark

        for ayirac in (" - ", "///", " -"):
            self.assertEqual(fark({"lead_name": "Örnek" + ayirac + "Kişi"})["sp_kurum_adi"], "Örnek")

    def test_ayri_listeler(self):
        from deploy.crm_segment import ayir

        a = {"telefon": ["+905550000000"], "eposta": []}
        b = {"telefon": [], "eposta": ["b@example.test"]}
        self.assertEqual(ayir([a, b], [a]), [b])

    def test_ortak_anahtar(self):
        from sales_partner_core.crm.segment import eslesmeler

        k = {"_ad": "K", "_telefonlar": ["05550000000"], "eposta": "a@example.test"}
        a = {"name": "A", "sp_tel1": "905550000000", "sp_eposta_anahtari": "a@example.test", "sp_taraf": "Alıcı"}
        self.assertEqual(eslesmeler([k], [a])["K"][0]["taraf"], "Alıcı")
        self.assertFalse(eslesmeler([k], [a, dict(a, name="B")]))
        self.assertFalse(eslesmeler([k], []))

    def test_kural_bagi(self):
        from sales_partner_core.crm.segment import derle

        k = derle({"ve": [{"a": "test"}, {"veya": [{"b": "bir"}, {"b": "iki"}]}]})
        self.assertFalse(k({"a": "test"}))
        self.assertTrue(k({"a": "test", "b": "iki"}))

    def test_ek_iletisim(self):
        from sales_partner_core.crm.segment import hesapla

        s, _ = hesapla({"notlar": "Diğer telefonlar: 05550000000 ::: 02120000000\nDiğer e-postalar: a@example.test, b@hotmail.com"})
        self.assertEqual(set(s["telefon_turu"].split("|")), {"GSM", "Sabit"})
        self.assertEqual(set(s["eposta_turu"].split("|")), {"Kurumsal", "Kişisel (Gmail gibi)"})

    def test_adres_ve_ilce(self):
        from sales_partner_core.crm.segment import hesapla

        s, _ = hesapla({"notlar": "Adres: İSTOÇ 2. Ada\nİl / İlçe: İstanbul / Bağcılar"})
        self.assertEqual((s["sehir"], s["ilce"], s["is_merkezi"]), ("İstanbul", "Bağcılar", "İSTOÇ"))

    def test_ayni_etiket_yeni_gorev(self):
        from sales_partner_core.crm.segment import fark

        x = {"job_title": "Alıcı Kırtasiye", "sp_unvan": "Bölge koordinatörü"}
        x.update(fark(x))
        self.assertEqual((x["sp_taraf"], x["sp_sektor"], x["sp_unvan"]), ("Alıcı", "Kırtasiye", "Bölge koordinatörü"))

    def test_yalniz_etiket_taraf_sayilmaz(self):
        from sales_partner_core.crm.segment import hesapla

        s, _ = hesapla({"lead_name": "İSTOÇ", "job_title": "Müşteri Hizmetleri Müdürü"})
        self.assertNotIn("taraf", s)

    def test_eski_cari_listesi(self):
        from sales_partner_core.crm.segment import hesapla

        s, _ = hesapla({"job_title": "Züccaciye cari listesi (kaynak adı)"})
        self.assertEqual(s.get("taraf"), "Satıcı")

    def test_gorevden_etiket_cikmaz(self):
        from sales_partner_core.crm.segment import hesapla

        s, _ = hesapla({"job_title": "Kıdemli Satın Alma Uzmanı"})
        self.assertEqual(s.get("unvan"), "KIDEMLİ SATIN ALMA UZMANI")

    def test_html_notu(self):
        from sales_partner_core.crm.segment import hesapla

        s, _ = hesapla({"notlar": "<p><strong>Sektör:</strong> KIRTASIYE &amp; OYUNCAK</p><p><strong>Adres:</strong> İSTOÇ</p>"})
        self.assertEqual(set(s["sektor"].split("|")), {"Kırtasiye", "Oyuncak"})
        self.assertEqual(s["ilce"], "Bağcılar")

    def test_cok_fazla_anahtari_isaretler(self):
        from deploy.crm_segment import inceleme_gerekir

        self.assertTrue(inceleme_gerekir({"telefon": [], "eposta": [f"ornek{i}@example.test" for i in range(11)]}))
        self.assertFalse(inceleme_gerekir({"telefon": [], "eposta": ["a@example.test"] * 11}))


class DenetimTesti(unittest.TestCase):
    def test_bilinen_etiketler(self):
        from sales_partner_core.crm.segment import hesapla

        gruplar = {
            "Bijuteri": "Bujiteri|Bijouterie|BİJUTERİ",
            "İş Makineleri": "İş Makinaları|İş Makineleri",
            "Eğitim": "Eğitim",
            "Bilişim": "Bilişim|BILGISAYAR|Teknoloji",
            "İş Kıyafeti": "İş Kıyafeti|İş Elbiseleri",
            "İş Güvenliği": "İş Güvenliği|Eldiven",
            "Yeme İçme": "Yeme Icme|Ozel Yiyecek|Fast Food",
            "Promosyon": "Promosyon",
            "Sağlık": "Sağlık|Medikal|Medickal|ECZANE|LABORATUVAR",
            "Tarım": "Tarım|ZIRAI",
            "Makine/Metal": "Makine|Metal|MADENI ESYA|RULMAN",
            "Matbaa/Reklam": "Matbaa|Reklam",
            "Mutfak": "Endüstriyel Mutfak|MUTFAK ESYALARI|EV GEREÇLERİ",
            "Ev Aletleri": "Ev Aletleri|Elektrikli Ev Aletleri|DAYANIKLI TUKETIM|Beyaz Eşya",
            "HVAC": "HVAC|ISITMA",
            "Ofis": "Ofis|Büro",
            "E-ticaret": "E-ticaret|INTERNET SATICISI",
            "Tesisat": "SU TESISAT|Musluk",
            "Raf Depolama": "Raf Depolama|RAF",
            "Kozmetik": "ITRİYAT",
            "Kuaför": "Berber|KUAFOR",
            "Giyim": "Moda|CORAP|TUHAFIYE",
            "Pet Shop": "Pet Shop",
            "Çanta": "Saraciye",
            "Kimya": "KIMYEVI|Kimyasal|Oto Kimya",
            "Enerji": "Akaryakıt|Enerji",
            "Lojistik": "NAKLIYE|KARGO|GUMRUKLEME",
            "Parti Malzemeleri": "Parti Malzemeleri",
            "Çiçek": "Çiçek",
            "Kuyumculuk": "Kuyumculuk",
            "Saat/Gözlük": "SAAT|Gözlük",
            "Emlak": "EMLAK",
            "Av Malzemeleri": "Av Malzemeleri|BALIK MALZEMELERI",
            "Güvenlik Malzemeleri": "Güvenlik Malzemeleri",
            "Aydınlatma": "Avize",
            "Ev Tekstili": "MEFRUSAT",
            "Cam": "CAM",
            "Ambalaj/Kağıt": "Ambalaj|KAGIT",
            "Gıda": "KURUYEMIS|BAHARAT",
            "Müzik Aleti": "Müzik Aleti",
            "Nargile/Çakmak": "Nargile|Çakmak",
            "Turizm": "TURIZM|Otel",
            "Finans": "SIGORTA|BANKA|DOVIZ",
            "Danışmanlık": "DANISMANLIK",
            "Dış Ticaret": "ITHALAT-IHRACAT|DIS TICARET",
            "Elektrik": "Elektirik",
            "Otomotiv": "Oto Aksesuar",
            "Tekstil": "Tekstil Aksesuar",
            "Halı": "HALİ",
            "Spor": "SPOR",
        }
        tablo = [(ad, etiket) for ad, yazimlar in gruplar.items() for etiket in yazimlar.split("|")]
        self.assertGreaterEqual(len(tablo), 60)
        for ad, etiket in tablo:
            with self.subTest(etiket=etiket):
                self.assertEqual(hesapla({"job_title": etiket})[0].get("sektor"), ad)

    def test_yanlis_yakalama(self):
        from sales_partner_core.crm.segment import hesapla

        for etiket in (
            "Halil",
            "Transport",
            "Camcı",
            "TANIMSIZ",
            "Bilinmiyor",
            "DİĞER",
            "Alıcı listesi",
            "SMS telefon listesi",
            "Aikido",
            "EDT",
            "Bujinkan",
            "Aksesuar",
            "AVM & UCUZLUK PAZARI",
            "TOPTANCI",
        ):
            with self.subTest(etiket=etiket):
                self.assertNotIn("sektor", hesapla({"job_title": etiket})[0])
        sonuc = hesapla({"job_title": "Sokak Saticilari"})[0]
        self.assertEqual((sonuc["taraf"], sonuc["isletme_turu"]), ("Alıcı", "Sokak satıcısı"))
        self.assertEqual(hesapla({"organization": "Örnek KIRTASİYE"})[0]["sektor"], "Kırtasiye")
        self.assertEqual(hesapla({"lead_name": "Örnek ECZANE - Yetkili"})[0]["sektor"], "Sağlık")
        self.assertEqual(hesapla({"organization": "Örnek MARKET", "job_title": "HIRDAVAT"})[0]["sektor"], "Hırdavat")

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

    def test_merkez(self):
        from sales_partner_core.crm.segment import hesapla

        for ad in ("Mahmutbey", "Merter", "İMÇ", "Laleli", "Osmanbey", "Tahtakale", "Karaköy", "Eminönü", "Siteler"):
            for ek in ("cad.", "cd", "cadde", "sok", "sk", "sokak", "mah", "mh", "bulv", "yolu", "102. Sokak"):
                with self.subTest(ad=ad, ek=ek):
                    self.assertNotIn("is_merkezi", hesapla({"notlar": f"Adres: Örnek Mah. {ad} {ek} 12"})[0])
        for adres, il, ilce, beklenen in [
            ("İSTOÇ Mahmutbey", "İstanbul", "Bağcılar", "İSTOÇ"),
            ("HESKOP", "İstanbul", "", "HESKOOP"),
            ("İSTOÇ", "İstanbul", "Şişli", None),
            ("Siteler", "İstanbul", "", None),
            ("PERPA", "İzmir", "", None),
        ]:
            with self.subTest(adres=adres):
                sonuc = hesapla({"notlar": f"Adres: {adres}", "sp_sehir": il, "sp_ilce": ilce})[0]
                self.assertEqual(sonuc.get("is_merkezi"), beklenen)

    def test_unvan_ve_kaynak(self):
        from sales_partner_core.crm.segment import hesapla

        for unvan in (
            "İHRACAT MÜDÜRÜ",
            "SATIŞ SORUMLUSU",
            "PAZARLAMA MÜDÜRÜ",
            "MALİ İŞLER DİREKTÖRÜ",
            "ORTAK",
            "MUHASEBECİ",
            "BÖLGE MÜDÜR YARDIMCISI",
            "MAĞAZA YÖNETİCİSİ",
            "EKİP ŞEFİ",
            "MÜHENDİS",
        ):
            with self.subTest(unvan=unvan):
                sonuc = hesapla({"job_title": unvan})[0]
                self.assertEqual(sonuc.get("unvan"), unvan)
                self.assertNotIn("sektor", sonuc)
        self.assertEqual(hesapla({"job_title": "ihracat muduru"})[0]["unvan"], "İHRACAT MÜDÜRÜ")
        self.assertEqual(hesapla({"job_title": "EDT"})[0]["etiket"], "EDT")

    def test_plan(self):
        from sales_partner_core.crm.segment import plan_farki

        satir = {"sehir": "İstanbul", "ilce": "Bağcılar", "is_merkezi": "İSTOÇ", "taraf": "Alıcı", "sektor": "Cam", "etiket": "EDT"}
        aday = {"sp_sehir": "Ankara", "sp_taraf": "Satıcı"}
        self.assertEqual(plan_farki(aday, satir, coklu=True), {"sp_sektor": "Cam"})
        fark = plan_farki(aday, satir)
        self.assertEqual(fark, {"sp_sektor": "Cam", "sp_etiket": "EDT"})
        self.assertEqual(plan_farki({**aday, **fark}, satir), {})
        self.assertNotIn("sp_is_merkezi", plan_farki({"sp_ilce": "Şişli"}, satir))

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

    def test_plan_okuma(self):
        """Planı tekrar okuyunca telefonun başındaki tablo koruması kalkar."""
        import csv
        import io

        from sales_partner_core.crm.segment import PLAN_BASLIK, plan_oku

        veri = io.StringIO()
        yazici = csv.DictWriter(veri, fieldnames=PLAN_BASLIK, delimiter=";")
        yazici.writeheader()
        satir = {"ad": "Örnek", "telefon": "'+905550000001|+905550000002", "eposta": "A@example.test", "incele": "0"}
        yazici.writerow(satir)
        kayit, anahtarlar = next(plan_oku(veri.getvalue()))
        self.assertEqual(anahtarlar, {"905550000001", "905550000002", "a@example.test"})
        self.assertEqual(kayit["telefon"], "+905550000001|+905550000002")
        yazici.writerow(satir)
        with self.assertRaises(ValueError):
            list(plan_oku(veri.getvalue()))
        with self.assertRaises(ValueError):
            list(plan_oku("ad;telefon\nÖrnek;123"))

    def test_noktali_i_ile_posta(self):
        """Türkçe büyük İ küçük harfe inince anahtarda ikinci bir nokta kalmaz."""
        from deploy.crm_segment import birlestir
        from sales_partner_core.crm.segment import fark

        sonuc = birlestir([{"telefon": [], "eposta": [adres]} for adres in ["İS@example.test", "is@example.test"]])
        self.assertEqual(len(sonuc), 1)
        self.assertEqual(fark({"email": "İS@example.test"})["sp_eposta_anahtari"], "is@example.test")

    def test_tumu_uyarsa_ozet_ayni_listeyi_kullanir(self):
        """Her kayıt uyuyorsa özet metinleri ikinci kez saymaz."""
        satirlar = [{"sehir": "İstanbul"}]
        kural = {"alan": "sehir", "islem": "biri", "tur": "secim", "deger": ["İstanbul"]}
        uyanlar, _ = liste_ozeti._paylastir({"bag": "ve", "kurallar": [kural]}, satirlar, "")
        self.assertIs(uyanlar, satirlar)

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

    def test_unvan_eklenince_eski_etiket_kalir(self):
        """Gerçek görev yazılınca eski kaynak metni kaybolmaz."""
        from sales_partner_core.crm.segment import fark

        for tablo, alan in (("Contact", "designation"), ("CRM Lead", "job_title")):
            kayit = {"doctype": tablo, alan: "EDT"}
            kayit.update(fark(kayit))
            kayit[alan] = "İhracat Müdürü"
            kayit.update(fark(kayit, "degistir"))
            self.assertEqual(kayit["sp_etiket"], "EDT")
            self.assertEqual(kayit["sp_unvan"], "İHRACAT MÜDÜRÜ")
            self.assertFalse(fark(kayit))

    def test_elle_bosaltma(self):
        """Kuralın yazdığı alan silinince sonraki dolum da boş bırakır."""
        from sales_partner_core.crm.segment import fark, plan_farki

        veri = {"job_title": "Satıcı Cam", "lead_name": "Örnek - Deneme"}
        veri.update(fark(veri))
        veri.update(sp_sektor="", sp_kurum_adi=None)
        veri.update(fark(veri, "degistir"))
        self.assertFalse(veri["sp_sektor"] or veri["sp_kurum_adi"])
        self.assertFalse(fark(veri))
        self.assertNotIn("sp_sektor", plan_farki(veri, {"sektor": "Cam"}))

    def test_uzun_alan_ve_il(self):
        """Nottaki bilinmeyen il ve çok uzun etiket kayda yazılmaz."""
        from sales_partner_core.crm.segment import hesapla

        sonuc, _ = hesapla({"notlar": "İl / İlçe: Yokşehir / Örnek", "job_title": "a" * 141})
        self.assertFalse(sonuc.get("sehir"))
        self.assertFalse(sonuc.get("etiket"))

    def test_ikinci_numara_ve_eski_unvan(self):
        """Dolu numara korunur. Eski görev, doldurmadan da okunur."""
        from sales_partner_core.crm.segment import oku, plan_farki

        fark = plan_farki({"mobile_no": "+905550000001"}, {"telefon": "+905550000001|+905550000002"})
        self.assertEqual(fark["phone"], "+905550000002")
        self.assertEqual(oku({"job_title": "Satış müdürü"})["unvan"], "SATIŞ MÜDÜRÜ")

    def test_korumali_plan(self):
        """Planın bütün metin hücrelerindeki koruma işareti kalkar."""
        from sales_partner_core.crm.segment import PLAN_BASLIK, plan_oku

        veri = {"ad": "'=örnek", "kurum_adi": "'-deneme", "etiket": "'@örnek", "telefon": "'+905550000001", "incele": "0"}
        satir, _ = next(plan_oku(";".join(PLAN_BASLIK) + "\n" + ";".join(veri.get(a, "") for a in PLAN_BASLIK)))
        self.assertEqual([satir[a] for a in ("ad", "kurum_adi", "etiket")], ["=örnek", "-deneme", "@örnek"])

    def test_uretimde_bozuk_posta(self):
        """Bozuk posta eşleşmeye veya plana girmez."""
        from deploy.crm_segment import birlestir

        for adres in ("a..b@example.test", "a@-ornek.test", "a@x..test", "a.@example.test", "ç@example.test"):
            self.assertFalse(birlestir([{"telefon": [], "eposta": [adres]}])[0]["eposta"])

    def test_site_bozuk_degerleri_ayiklar(self):
        """Aynı satırdaki sağlam anahtar kalır. Anahtarsız satır ötekileri engellemez."""
        import csv
        import io
        from collections import Counter

        from sales_partner_core.crm.segment import PLAN_BASLIK, plan_oku

        veri = io.StringIO()
        yazici = csv.DictWriter(veri, fieldnames=PLAN_BASLIK, delimiter=";")
        yazici.writeheader()
        for posta in ("bozuk|saglam@example.test", "yok", "son@example.test"):
            yazici.writerow({"ad": "Örnek", "eposta": posta, "incele": "0"})
        say = Counter()
        satirlar = list(plan_oku(veri.getvalue(), say, lambda alan, deger: True))
        self.assertEqual(say["gecersiz_eposta"], 2)
        self.assertEqual([anahtar for _, anahtar in satirlar], [{"saglam@example.test"}, set(), {"son@example.test"}])
        self.assertEqual(satirlar[0][0]["eposta"], "saglam@example.test")

    def test_uzun_posta_anahtari_yazilmaz(self):
        """Sütuna sığmayan eski e-posta anahtarı doldurmayı durdurmaz."""
        from sales_partner_core.crm.segment import fark

        self.assertFalse(fark({"email": "a" * 141 + "@example.test"}).get("sp_eposta_anahtari"))


class KaynakVeTarafTesti(unittest.TestCase):
    def test_yazim_ve_anahtar_ayri(self):
        """Etiket unvan sayılmaz. Tanınmayan görev aynen görünür."""
        from . import segment

        for alan in ("designation", "job_title"):
            for kaynak in ("Müdür", "Satış, Pazarlama", "Satış müdürü"):
                kayit = {alan: kaynak, "sp_unvan": "MÜDÜR", "sp_etiket": "EDT"}
                self.assertEqual(segment.gorunen_unvan(kayit), kaynak)
                self.assertEqual(segment.gorunen_unvan({alan: kaynak}), kaynak)
            for etiket in ("", "EDT", "Alıcı Kırtasiye", "İstoç Tedarikçi Hırdavat", "AVM", "SMS telefon listesi"):
                self.assertEqual(segment.gorunen_unvan({alan: etiket, "sp_unvan": "ORTAK"}), "ORTAK")

    def test_degisen_kaynagin_anahtari(self):
        """Önceki anahtarın izi olmasa da yeni görevin anahtarı yazılır."""
        from . import segment

        for alan in ("designation", "job_title"):
            kayit = {alan: "Satış müdürü", "sp_unvan": "Eski"}
            kayit.update(segment.fark(kayit, "degistir", unvan_degisti=True))
            self.assertEqual(kayit["sp_unvan"], "SATIŞ MÜDÜRÜ")
            kayit[alan] = "Satış, Pazarlama"
            kayit.update(segment.fark(kayit, "degistir", unvan_degisti=True))
            self.assertEqual(kayit["sp_unvan"], "SATIŞ, PAZARLAMA")
            kayit[alan] = None
            kayit.update(segment.fark(kayit, "degistir", unvan_degisti=True))
            self.assertFalse(kayit["sp_unvan"])

    def test_eslesmede_kaynak_yazimi(self):
        from . import segment

        kisi = {"_ad": "K", "_telefonlar": [], "eposta": "k@example.test"}
        aday = {"name": "A", "sp_eposta_anahtari": kisi["eposta"], "job_title": "Müdür", "sp_unvan": "MÜDÜR"}
        self.assertEqual(segment.eslesmeler([kisi], [aday])["K"][0]["unvan"], "Müdür")

    def test_iki_taraf_ve_eski_plan(self):
        from . import segment

        satir = segment.hesapla({"job_title": "Alıcı Tedarikçi"})[0]
        self.assertEqual(satir["taraf"], "Alıcı|Satıcı")
        self.assertEqual(segment.plan_farki({}, {"taraf": "Alıcı ve satıcı"})["sp_taraf"], satir["taraf"])
        for rol in ("Alıcı", "Satıcı"):
            kosul = {"bag": "ve", "kurallar": [{"alan": "taraf", "tur": "secim", "islem": "biri", "deger": [rol]}]}
            self.assertTrue(liste_suzgeci.uyar(kosul, satir, "2026-12-30"))
        alan = {"alan": "taraf", "tur": "secim", "secenekler": [{"kod": "Alıcı"}, {"kod": "Satıcı"}]}
        sonuc = liste_ozeti.alan_ozeti(alan, [satir], [satir], "2026-12-30")
        self.assertEqual([d["sayi"] for d in sonuc["degerler"]], [1, 1])

    def test_tekil_metin_onerileri_ozgun_yazimla_gelir(self):
        """İletişim alanında tekrar yoksa en çok altı örnek sunulur."""
        from . import segment

        for ad in ("telefon", "eposta", "kurum_adi", "unvan"):
            satirlar = [{ad: f"Örnek {i}"} for i in range(8)]
            ozet = liste_ozeti.alan_ozeti({"alan": ad, "tur": "metin"}, satirlar, satirlar, "2026-12-30")
            self.assertEqual(len(ozet["degerler"]), 6)
            self.assertEqual(ozet["degerler"][0]["kod"], "Örnek 0")
        self.assertEqual(segment.unvan_yaz("Satış, Pazarlama"), "SATIŞ, PAZARLAMA")

    def test_sayisal_etiket_unvan_olmaz(self):
        from . import segment

        self.assertIsNone(segment.unvan_yaz("0"))
        self.assertEqual(segment.gorunen_unvan({"designation": "0", "sp_unvan": "ORTAK"}), "ORTAK")

    def test_plan_kaynak_unvanini_korur(self):
        """Yeni adayda kaynak yazımı, filtre anahtarında Türkçe büyük harf kullanılır."""
        import tempfile
        from pathlib import Path

        from deploy.crm_segment import calistir

        from . import segment

        with tempfile.TemporaryDirectory() as klasor:
            ham = Path(klasor)
            (ham / "dosyalar.json").write_text('[[0, 0, "tedarik.csv"]]')
            (ham / "tedarik.csv").write_text("Firma,Ad,Görev,Telefon,Posta,Adres,Etiket,İl\nÖrnek,Örnek,Müdür,05550000001,,,,\n")
            calistir(ham, ham / "cikti")
            veri = (ham / "cikti" / "istoc-thoptan-eksik-alan-plani.csv").read_bytes()
            satir, _ = next(segment.plan_oku(veri))
            self.assertEqual(satir["unvan"], "Müdür")
            self.assertEqual(segment.plan_farki({}, satir)["sp_unvan"], "MÜDÜR")
