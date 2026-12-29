"""Mükerrer aday taramasının, iki kaydı karşılaştırmanın ve birleştirmenin testleri.

Kabul cümlesi: Kullanıcı aynı kişinin iki aday kaydını yan yana görür. Kalacak kaydı ve kalacak bilgileri seçer.
Silinen kaydın notu, görevi, dosyası, e-postası ve randevusu kalan kayda geçer.
"""

from unittest.mock import patch

import frappe

from sales_partner_core.crm import ekler, kurulum, mukerrer
from sales_partner_core.crm.test_ayar_yalitimi import AyarYalitimTesti
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, OPERASYON, ORTAK, SAHIP
from sales_partner_core.crm.yetki import crm_baglami

LISTE, KARSILASTIR, BIRLESTIR = "crm/mukerrerler", "crm/mukerrerler/karsilastir", "crm/birlestir"
LIDER_KODU = "istoc-cozum-01"
TELEFON = "+90 555 700 10 20"


class BirlestirmeTesti(AyarYalitimTesti):
    def setUp(self):
        super().setUp()
        self.eski = self.aday(ad="Onur Ege", kurum_adi="Ege Kuruyemiş", telefon=TELEFON, eposta="onur@ornek.test", ihtiyac="Vitrin istiyor.")
        self.yeni = self.aday(ad="Onur Ege", kurum_adi="Ege Gıda", telefon="0555 700 1020", eposta="satis@ornek.test")

    def aday(self, kullanici: str = ORTAK, **alanlar) -> dict:
        govde = {"alanlar": {"kaynak": "fuar", **alanlar}, "mukerrer_onayi": True}
        # Formun telefon denetimi ülke kodu ister. Eski kayıtta ve Frappe ekranında kod olmayabilir.
        telefon = alanlar.get("telefon")
        if telefon and not telefon.startswith("+"):
            govde["alanlar"].pop("telefon")
        # Form iletişim bilgisi ister. Bilgisi olmayan eski kayıt, bilgi silinerek kurulur.
        bos = not {"telefon", "eposta"} & set(govde["alanlar"])
        if bos:
            govde["alanlar"]["telefon"] = "+90 555 999 88 77"
        a = self.ekle(kullanici, "crm/adaylar", govde)["aday"]
        if bos:
            frappe.db.set_value("CRM Lead", self.ad(a["kod"]), "mobile_no", None, update_modified=False)
        if telefon and not telefon.startswith("+"):
            frappe.db.set_value("CRM Lead", self.ad(a["kod"]), "mobile_no", telefon, update_modified=False)
        return a

    def hata(self, durum: int, kullanici: str, yontem: str, yol: str, govde=None, sorgu=None) -> str:
        """İsteğin beklenen hatayı verdiğini denetler. Hatanın kodunu döner."""
        gelen, yanit = self.istek(kullanici, yontem, yol, govde, sorgu)
        self.assertEqual(gelen, durum, yanit)
        return yanit["kod"]

    def ad(self, kod: str) -> str:
        return frappe.db.get_value("CRM Lead", {"sp_kod": kod}, "name")

    def karsilastir(self, kullanici: str = ORTAK, bir: str | None = None, iki: str | None = None) -> dict:
        return self.al(kullanici, KARSILASTIR, {"kayit_turu": "aday", "bir": bir or self.eski["kod"], "iki": iki or self.yeni["kod"]})

    def govde(self, kaynak: dict | None = None, hedef: dict | None = None, **ek) -> dict:
        return {"kayit_turu": "aday", "kaynak_kodu": (kaynak or self.yeni)["kod"], "hedef_kodu": (hedef or self.eski)["kod"], **ek}

    def birlestir(self, kullanici: str = ORTAK, **ek) -> dict:
        durum, yanit = self.istek(kullanici, "POST", BIRLESTIR, self.govde(**ek))
        self.assertEqual(durum, 200, yanit)
        return self.al(kullanici, f"crm/adaylar/{yanit['kayit_kodu']}")

    def alan(self, karsilastirma: dict, kod: str) -> dict:
        return next(a for a in karsilastirma["alanlar"] if a["kod"] == kod)


class TestTarama(BirlestirmeTesti):
    def grup(self, kullanici: str = ORTAK, **sorgu) -> dict | None:
        gruplar = self.al(kullanici, LISTE, sorgu or None)["gruplar"]
        return next((g for g in gruplar if self.eski["kod"] in [k["kayit_kodu"] for k in g["kayitlar"]]), None)

    def test_telefonu_ayni_adaylar_farkli_yazilsa_da_gruplanir(self):
        grup = self.grup(tur="aday")
        self.assertEqual([k["kayit_kodu"] for k in grup["kayitlar"]], [self.eski["kod"], self.yeni["kod"]])
        self.assertEqual(grup["kayit_turu"], "aday")
        self.assertEqual(grup["kayit_sayisi"], 2)
        ilk = grup["kayitlar"][0]
        self.assertEqual([ilk[a] for a in ("ad", "telefon", "eposta", "kurum_adi")], ["Onur Ege", TELEFON, "onur@ornek.test", "Ege Kuruyemiş"])
        self.assertTrue(ilk["sorumlu_adi"])

    def test_eposta_ile_ve_ad_kurum_ile_baglanan_uc_aday_tek_gruptadir(self):
        ucuncu = self.aday(ad="O. Ege", kurum_adi="Başka", eposta="SATIS@ornek.test")
        dorduncu = self.aday(ad="onur ege", kurum_adi="EGE KURUYEMİŞ")
        self.assertEqual(
            [k["kayit_kodu"] for k in self.grup()["kayitlar"]], [self.eski["kod"], self.yeni["kod"], ucuncu["kod"], dorduncu["kod"]]
        )

    def test_liste_sayfalanir_ve_ture_gore_suzulur(self):
        yanit = self.al(SAHIP, LISTE, {"sayfa": "1", "sayfa_boyutu": "1"})
        self.assertEqual(len(yanit["gruplar"]), 1)
        self.assertEqual(yanit["sayfalama"]["toplam"], sum(t["sayi"] for t in yanit["turler"]))
        self.assertEqual([t["kod"] for t in yanit["turler"]], ["aday", "kisi", "kurum"])
        self.assertEqual({g["kayit_turu"] for g in self.al(SAHIP, LISTE, {"tur": "kurum"})["gruplar"]}, {"kurum"})
        self.assertEqual(self.hata(400, SAHIP, "GET", LISTE, sorgu={"tur": "firsat"}), "tur-gecersiz")
        self.assertEqual(self.hata(400, SAHIP, "GET", LISTE, sorgu={"sayfa": "0"}), "sayfa-gecersiz")

    def test_baska_ortagin_ve_baska_projenin_adayi_gruba_girmez(self):
        baskasi = self.aday(SAHIP, sahip_kodu=LIDER_KODU, ad="Onur Ege", kurum_adi="Ege Kuruyemiş", eposta="onur@ornek.test")
        self.assertNotIn(baskasi["kod"], [k["kayit_kodu"] for k in self.grup()["kayitlar"]])
        self.assertIn(baskasi["kod"], [k["kayit_kodu"] for k in self.grup(SAHIP)["kayitlar"]])
        self.assertIsNone(self.grup(self.sahip2))

    def test_cok_kayitli_grup_ilk_kayitlari_gosterir_ve_sayiyi_soyler(self):
        for no in range(mukerrer.GRUP_SINIRI):
            self.aday(ad=f"Ortak Hat {no}", kurum_adi=f"Kurum {no}", telefon=TELEFON)
        grup = self.grup()
        self.assertEqual([len(grup["kayitlar"]), grup["kayit_sayisi"]], [mukerrer.GRUP_SINIRI, mukerrer.GRUP_SINIRI + 2])


class TestKarsilastirma(BirlestirmeTesti):
    def test_iki_kayit_yan_yana_kod_iletisim_kurum_ve_sorumlu_tasir(self):
        yanit = self.karsilastir()
        self.assertEqual([k["kayit_kodu"] for k in yanit["kayitlar"]], [self.eski["kod"], self.yeni["kod"]])
        self.assertEqual(self.alan(yanit, "eposta")["degerler"], ["onur@ornek.test", "satis@ornek.test"])
        self.assertEqual(self.alan(yanit, "kurum")["degerler"], ["Ege Kuruyemiş", "Ege Gıda"])
        self.assertEqual(self.alan(yanit, "ihtiyac")["degerler"], ["Vitrin istiyor.", None])
        self.assertLessEqual({"ad", "telefon", "sorumlu", "durum", "kaynak"}, {a["kod"] for a in yanit["alanlar"]})
        self.assertIsNone(yanit["engel"])
        self.assertIsNone(yanit["kalmasi_gereken"])

    def test_bagli_kayitlarin_sayisi_yazar(self):
        self.ekle(ORTAK, "crm/notlar", {"kayit_turu": "aday", "kayit_kodu": self.yeni["kod"], "metin": "Not."})
        baglilar = {x["ad"]: x["sayi"] for x in self.karsilastir()["kayitlar"][1]["baglilar"]}
        self.assertEqual(baglilar["not"], 1)

    def test_helpdesk_kurulu_degilse_karsilastirma_ve_birlestirme_calisir(self):
        """Helpdesk olmayan sitede `HD Ticket` tablosu yoktur. Frappe olmayan tablonun sütununu sorunca hata verir."""
        asil_sutun, asil_tablo = frappe.db.has_column, kurulum.tablo_var

        def sutun_var(tablo, sutun):
            if tablo == "HD Ticket":
                raise frappe.db.TableMissingError("DocType", tablo)
            return asil_sutun(tablo, sutun)

        with (
            patch.object(frappe.db, "has_column", side_effect=sutun_var),
            patch.object(kurulum, "tablo_var", side_effect=lambda tablo: tablo != "HD Ticket" and asil_tablo(tablo)),
        ):
            yanit = self.karsilastir()
            self.assertNotIn("talep", [x["ad"] for k in yanit["kayitlar"] for x in k["baglilar"]])
            self.assertEqual(self.birlestir()["aday"]["kod"], self.eski["kod"])

    def test_yetkisiz_kullanici_yabanci_kayit_ve_gecersiz_istek(self):
        baskasi = self.aday(SAHIP, sahip_kodu=LIDER_KODU, ad="Onur Ege", kurum_adi="Ege Kuruyemiş")
        sorgu = {"kayit_turu": "aday", "bir": self.eski["kod"], "iki": self.yeni["kod"]}
        self.hata(404, ORTAK, "GET", KARSILASTIR, sorgu={**sorgu, "iki": baskasi["kod"]})
        self.hata(404, self.sahip2, "GET", KARSILASTIR, sorgu=sorgu)
        self.assertEqual(self.hata(403, OPERASYON, "GET", KARSILASTIR, sorgu=sorgu), "silemez")
        self.assertEqual(self.hata(400, ORTAK, "GET", KARSILASTIR, sorgu={**sorgu, "iki": self.eski["kod"]}), "birlestirme-gecersiz")
        self.assertEqual(self.hata(400, ORTAK, "GET", KARSILASTIR, sorgu={**sorgu, "kayit_turu": "firsat"}), "birlestirme-gecersiz")


class TestAdayBirlestirme(BirlestirmeTesti):
    def test_secilen_alanlar_kalir_ve_kaynak_silinir(self):
        a = self.birlestir(alanlar={"eposta": self.yeni["kod"], "kurum": self.eski["kod"]})["aday"]
        self.assertEqual([a["kod"], a["eposta"], a["kurum_adi"], a["telefon"]], [self.eski["kod"], "satis@ornek.test", "Ege Kuruyemiş", TELEFON])
        self.assertEqual(a["ihtiyac"], "Vitrin istiyor.")
        # Yalnız kalan kayıtta değişen alan yazılır.
        degisen = self.al(SAHIP, "crm/denetim-kaydi")["kayitlar"][0]["degisiklikler"]
        self.assertEqual(degisen, [{"alan": "E-posta", "eski": self.eski["eposta"] or None, "yeni": "satis@ornek.test"}])
        self.hata(404, ORTAK, "GET", f"crm/adaylar/{self.yeni['kod']}")

    def test_secim_gelmezse_kalan_kaydin_bos_alani_silinenden_dolar(self):
        a = self.birlestir(kaynak=self.eski, hedef=self.yeni)["aday"]
        self.assertEqual([a["kod"], a["eposta"], a["ihtiyac"]], [self.yeni["kod"], "satis@ornek.test", "Vitrin istiyor."])

    def test_ayni_adli_on_ciftte_secilen_hicbir_bilgi_kaybolmaz(self):
        """Her çiftte ad aynıdır, telefon ve kurum farklıdır. Seçilen değer kalır, seçilmeyen değer önce yazar."""
        for no in range(10):
            iki = [
                self.aday(ad="Selin Kaya", kurum_adi=f"Kaya {taraf} {no}", telefon=f"+90 555 81{taraf} 10 {no:02d}", eposta=f"selin{taraf}{no}@ornek.test")
                for taraf in (1, 2)
            ]
            kodlar = [a["kod"] for a in iki]
            yanit = self.karsilastir(bir=kodlar[0], iki=kodlar[1])
            self.assertEqual([k["kayit_kodu"] for k in yanit["kayitlar"]], kodlar)
            # Kalan kayıt ve seçilen taraf her çiftte değişir.
            kalan, silinen = (iki[0], iki[1]) if no % 2 else (iki[1], iki[0])
            secim = {alan: iki[(no + sira) % 2] for sira, alan in enumerate(("telefon", "kurum", "eposta"))}
            for alan, kayit in secim.items():
                self.assertEqual(self.alan(yanit, alan)["degerler"], [a["kurum_adi" if alan == "kurum" else alan] for a in iki])
            sonuc = self.birlestir(kaynak=silinen, hedef=kalan, alanlar={alan: k["kod"] for alan, k in secim.items()})["aday"]
            self.assertEqual(sonuc["kod"], kalan["kod"])
            self.assertEqual(sonuc["ad"], "Selin Kaya")
            self.assertEqual(
                [sonuc["telefon"], sonuc["kurum_adi"], sonuc["eposta"]],
                [secim["telefon"]["telefon"], secim["kurum"]["kurum_adi"], secim["eposta"]["eposta"]],
                f"{no}. çift",
            )
            self.assertEqual(self.istek(ORTAK, "GET", f"crm/adaylar/{silinen['kod']}")[0], 404)

    def test_not_gorev_dosya_eposta_randevu_taslak_ve_bildirim_tasinir(self):
        kod, ad, hedef = self.yeni["kod"], self.ad(self.yeni["kod"]), self.ad(self.eski["kod"])
        bag = {"kayit_turu": "aday", "kayit_kodu": kod}
        self.ekle(ORTAK, "crm/notlar", {**bag, "metin": "Taşınacak not."})
        self.ekle(ORTAK, "crm/gorevler", {**bag, "alanlar": {"baslik": "Taşınacak görev", "bitis_tarihi": "2026-11-20", "hatirlatma": False}})
        ekler.ek_ekle(crm_baglami(), "aday", kod, "teklif.txt", b"deneme")
        frappe.get_doc({"doctype": "SP CRM Randevu Baglantisi", "aday_kodu": kod, "belirtec_ozeti": "deneme", "olusturma_tarihi": "2026-11-18", "bitis_tarihi": "2027-01-01", "olusturan": ORTAK}).insert(ignore_permissions=True)
        gelen = frappe.get_doc({"doctype": "Communication", "communication_type": "Communication", "communication_medium": "Email", "sent_or_received": "Received", "subject": "Yanıt", "content": "x", "reference_doctype": "CRM Lead", "reference_name": ad}).insert(ignore_permissions=True).name
        self.istek(ORTAK, "PUT", "crm/eposta/taslak", {"tur": "tanitim", **bag, "alanlar": {}, "metinler": {"konu": "Taslak konu"}})
        frappe.get_doc({"doctype": "SP CRM Bildirim", "alici": ORTAK, "tur": "atama", "cumle": "x", "kayit_turu": "aday", "kayit_kodu": kod, "tarih": "2026-11-18"}).insert(ignore_permissions=True)
        taslaklar = frappe.db.count("SP Eposta Taslagi", {"belge_adi": ad})
        hareketler = frappe.db.count("SP CRM Hareket", {"belge_adi": ("in", (ad, hedef))})

        ayrinti = self.birlestir()
        self.assertIn("Taşınacak not.", [n["metin"] for n in ayrinti["notlar"]])
        self.assertIn("Taşınacak görev", [g["baslik"] for g in ayrinti["gorevler"]])
        self.assertEqual([e["ad"] for e in self.al(ORTAK, "crm/ekler", {"kayit_turu": "aday", "kayit_kodu": self.eski["kod"]})["ekler"]], ["teklif.txt"])
        self.assertEqual(frappe.db.get_value("SP CRM Randevu Baglantisi", {"belirtec_ozeti": "deneme"}, "aday_kodu"), self.eski["kod"])
        self.assertEqual(frappe.db.get_value("Communication", gelen, "reference_name"), hedef)
        self.assertEqual(frappe.db.count("SP Eposta Taslagi", {"belge_adi": hedef}), taslaklar)
        self.assertGreaterEqual(frappe.db.count("SP CRM Hareket", {"belge_adi": hedef}), hareketler)
        self.assertFalse(frappe.db.exists("SP CRM Bildirim", {"kayit_turu": "aday", "kayit_kodu": kod}))
        self.assertFalse(frappe.db.exists("SP CRM Hareket", {"belge_adi": ad}))

    def test_tasinan_taslak_yeni_kayitta_acilir(self):
        bag = {"tur": "tanitim", "kayit_turu": "aday"}
        durum, yanit = self.istek(ORTAK, "PUT", "crm/eposta/taslak", {**bag, "kayit_kodu": self.yeni["kod"], "alanlar": {}, "metinler": {"konu": "Taslak konu"}})
        self.assertEqual(durum, 200, yanit)
        self.birlestir()
        self.assertEqual(self.al(ORTAK, "crm/eposta/taslak", {**bag, "kayit_kodu": self.eski["kod"]})["metinler"], {"konu": "Taslak konu"})

    def test_secilmeyen_durumun_isi_iptal_edilir_randevu_kalir(self):
        surum = self.yeni["surum"]
        self.ekle_durum(self.yeni["kod"], {"grup": "arama", "durum": "acmadi", "surum": surum})
        acik = {"reference_docname": ("in", [self.ad(self.eski["kod"]), self.ad(self.yeni["kod"])]), "sp_durum_gorevi": 1, "status": ("not in", ("Done", "Canceled"))}
        self.assertEqual(frappe.db.count("CRM Task", acik), 1)
        self.assertTrue(self.karsilastir()["kayitlar"][1]["durum_isleri"])
        self.birlestir(alanlar={"durum": self.eski["kod"]})
        self.assertEqual(frappe.db.count("CRM Task", acik), 0)

    def test_randevulu_kaydin_durumu_onerilir_ve_randevu_tasinir(self):
        a = self.ekle_durum(self.yeni["kod"], {"grup": "tanisma", "durum": "planlandi", "surum": self.yeni["surum"], "cevaplar": {"tarih": "2026-11-25", "saat": "10:30"}})
        self.assertEqual(a["aday"]["tanisma"], "planlandi")
        self.assertEqual(self.alan(self.karsilastir(), "durum")["onerilen_kod"], self.yeni["kod"])
        self.assertEqual(self.birlestir()["aday"]["tanisma"], "planlandi")
        self.assertTrue(frappe.db.exists("CRM Task", {"reference_docname": self.ad(self.eski["kod"]), "sp_durum_grubu": "tanisma", "status": ("not in", ("Done", "Canceled"))}))

    def ekle_durum(self, kod: str, govde: dict) -> dict:
        durum, yanit = self.istek(ORTAK, "POST", f"crm/adaylar/{kod}/durum", govde)
        self.assertIn(durum, (200, 201), yanit)
        return yanit

    def test_aramayin_diyen_musterinin_durumu_korunur(self):
        self.ekle_durum(self.yeni["kod"], {"grup": "arama", "durum": "aramayin", "surum": self.yeni["surum"]})
        alan = self.alan(self.karsilastir(), "durum")
        self.assertEqual(alan["zorunlu_kod"], self.yeni["kod"])
        self.assertTrue(alan["aciklama"])
        self.assertEqual(self.hata(409, ORTAK, "POST", BIRLESTIR, self.govde(alanlar={"durum": self.eski["kod"]})), "secim-olmaz")
        a = self.birlestir()["aday"]
        self.assertEqual([a["arama"], a["durum"]], ["aramayin", "kayip"])

    def donustur(self, a: dict) -> str:
        a = self.al(ORTAK, f"crm/adaylar/{a['kod']}")["aday"]
        durum, yanit = self.istek(ORTAK, "POST", f"crm/adaylar/{a['kod']}/donustur", {"surum": a["surum"], "alanlar": {"firsat_adi": "Fırsat", "tutar": 10}})
        self.assertIn(durum, (200, 201), yanit)
        return yanit["firsat_kodu"]

    def test_donusmus_aday_kalir_ve_firsati_korunur(self):
        firsat = self.donustur(self.yeni)
        yanit = self.karsilastir()
        self.assertEqual(yanit["kalmasi_gereken"], self.yeni["kod"])
        self.assertEqual(self.hata(409, ORTAK, "POST", BIRLESTIR, self.govde()), "donusmus-aday")
        a = self.birlestir(kaynak=self.eski, hedef=self.yeni)["aday"]
        self.assertEqual([a["kod"], a["durum"]], [self.yeni["kod"], "donustu"])
        self.assertEqual(frappe.db.get_value("CRM Deal", {"sp_kod": firsat}, "lead"), self.ad(self.yeni["kod"]))

    def test_ikisi_de_donusmus_adaylar_birlesmez(self):
        self.donustur(self.eski)
        self.donustur(self.yeni)
        self.assertTrue(self.karsilastir()["engel"])
        self.assertEqual(self.hata(409, ORTAK, "POST", BIRLESTIR, self.govde()), "donusmus-aday")

    def test_eski_surum_ve_gecersiz_secim_reddedilir(self):
        self.assertEqual(self.hata(409, ORTAK, "POST", BIRLESTIR, self.govde(kaynak_surum="1", hedef_surum="1")), "surum-eski")
        for alanlar in ({"boy": self.eski["kod"]}, {"eposta": "ADY-0001"}, ["eposta"]):
            self.assertEqual(self.hata(400, ORTAK, "POST", BIRLESTIR, self.govde(alanlar=alanlar)), "alan-gecersiz")
        surumler = [k["surum"] for k in self.karsilastir()["kayitlar"]]
        self.birlestir(hedef_surum=surumler[0], kaynak_surum=surumler[1])

    def test_yetkisiz_ve_oteki_projedeki_kullanici_birlestiremez(self):
        self.assertEqual(self.hata(403, MUHASEBE, "POST", BIRLESTIR, self.govde()), "salt-okur")
        self.assertEqual(self.hata(403, OPERASYON, "POST", BIRLESTIR, self.govde()), "silemez")
        self.hata(404, self.sahip2, "POST", BIRLESTIR, self.govde())
        self.assertTrue(self.ad(self.yeni["kod"]))

    def test_sorumluyu_yalniz_yonetim_secer(self):
        baskasi = self.aday(SAHIP, sahip_kodu=LIDER_KODU, ad="Onur Ege", kurum_adi="Ege Kuruyemiş")
        sahip = frappe.db.get_value("CRM Lead", {"sp_kod": baskasi["kod"]}, "lead_owner")
        self.assertNotEqual(sahip, ORTAK)
        yanit = self.karsilastir(SAHIP, iki=baskasi["kod"])
        self.assertFalse(self.alan(yanit, "sorumlu")["yalniz_kalan"])
        durum, sonuc = self.istek(SAHIP, "POST", BIRLESTIR, self.govde(kaynak=baskasi, alanlar={"sorumlu": baskasi["kod"]}))
        self.assertEqual(durum, 200, sonuc)
        self.assertEqual(frappe.db.get_value("CRM Lead", {"sp_kod": self.eski["kod"]}, "lead_owner"), sahip)

    def test_yonetim_ayni_temsilcinin_iki_adayini_birlestirir(self):
        """Temsilci iki adayı da kendisi eklemiştir. Atama satırları onundur ve yönetim bu satırları silemez."""
        atama = {"reference_type": "CRM Lead", "allocated_to": ORTAK, "status": "Open"}
        adlar = [self.ad(a["kod"]) for a in (self.eski, self.yeni)]
        self.assertEqual([frappe.db.count("ToDo", {**atama, "reference_name": ad}) for ad in adlar], [1, 1])
        self.birlestir(SAHIP)
        self.assertEqual([frappe.db.count("ToDo", {**atama, "reference_name": ad}) for ad in adlar], [1, 0])
        self.assertEqual(frappe.parse_json(frappe.db.get_value("CRM Lead", adlar[0], "_assign")), [ORTAK])

    def test_ortak_sorumluyu_secemez(self):
        self.assertTrue(self.alan(self.karsilastir(), "sorumlu")["yalniz_kalan"])
        self.assertEqual(self.hata(409, ORTAK, "POST", BIRLESTIR, self.govde(alanlar={"sorumlu": self.yeni["kod"]})), "secim-olmaz")

    def test_denetim_kaydi_silinen_kaydin_kodunu_yazar(self):
        self.birlestir()
        satir = self.al(SAHIP, "crm/denetim-kaydi")["kayitlar"][0]
        self.assertEqual([satir["eylem"], satir["kayit_kodu"]], ["birlestirme", self.eski["kod"]])
        self.assertIn(f"Silinen kaydın kodu {self.yeni['kod']}.", satir["cumle"])


class TestKisiVeKurum(AyarYalitimTesti):
    def birlestir(self, govde: dict) -> dict:
        durum, yanit = self.istek(LIDER, "POST", BIRLESTIR, govde)
        self.assertEqual(durum, 200, yanit)
        return yanit

    def test_kisinin_secilen_adi_ve_telefonu_kalir(self):
        kaynak = self.al(LIDER, "crm/kisiler/KSI-0011")["kisi"]
        self.birlestir({"kayit_turu": "kisi", "kaynak_kodu": "KSI-0011", "hedef_kodu": "KSI-0006", "alanlar": {"ad": "KSI-0011", "telefon": "KSI-0011"}})
        kalan = self.al(LIDER, "crm/kisiler/KSI-0006")["kisi"]
        self.assertEqual([kalan["ad"], kalan["telefon"]], [kaynak["ad"], kaynak["telefon"]])

    def test_kurumun_silinen_kayittaki_adi_ve_sehri_secilir(self):
        kaynak = self.al(LIDER, "crm/kurumlar/KRM-0009")["kurum"]
        alanlar = {"ad": "KRM-0009", "sehir": "KRM-0009"}
        self.birlestir({"kayit_turu": "kurum", "kaynak_kodu": "KRM-0009", "hedef_kodu": "KRM-0005", "alanlar": alanlar})
        kalan = self.al(LIDER, "crm/kurumlar/KRM-0005")
        self.assertEqual([kalan["kurum"]["ad"], kalan["kurum"]["sehir"]], [kaynak["ad"], kaynak["sehir"]])
        self.assertEqual(sorted(k["kod"] for k in kalan["kisiler"]), ["KSI-0006", "KSI-0011"])

    def kurum_yaz(self, kod: str, **degerler) -> None:
        frappe.db.set_value("CRM Organization", {"sp_kod": kod}, degerler, update_modified=False)

    def test_secim_gelmezse_kurumlarin_bolgesi_birlesir_ve_denetime_yazilir(self):
        self.kurum_yaz("KRM-0005", sp_sehir="İstanbul", sp_ilce=None, sp_is_merkezi=None)
        self.kurum_yaz("KRM-0009", sp_sehir="İstanbul", sp_ilce="Bağcılar", sp_is_merkezi=None)
        self.birlestir({"kayit_turu": "kurum", "kaynak_kodu": "KRM-0009", "hedef_kodu": "KRM-0005"})
        kalan = self.al(LIDER, "crm/kurumlar/KRM-0005")["kurum"]
        self.assertEqual([kalan["sehir"], kalan["ilce"]], ["İstanbul", "Bağcılar"])
        degisen = self.al(SAHIP, "crm/denetim-kaydi")["kayitlar"][0]["degisiklikler"]
        self.assertIn({"alan": "Bölge", "eski": "İstanbul", "yeni": "İstanbul, Bağcılar"}, degisen)

    def test_ust_kurumuyla_birlesen_kurumun_denetimi_kayittaki_degeri_yazar(self):
        adlar = {kod: frappe.db.get_value("CRM Organization", {"sp_kod": kod}, "name") for kod in ("KRM-0005", "KRM-0009")}
        for alt, beklenen in (("KRM-0005", [{"alan": "Üst kurum", "eski": adlar["KRM-0009"], "yeni": None}]), ("KRM-0009", [])):
            with self.subTest(alt):
                frappe.db.savepoint("deneme")
                self.kurum_yaz("KRM-0005", sp_ust_kurum=None)
                self.kurum_yaz("KRM-0009", sp_ust_kurum=None)
                self.kurum_yaz(alt, sp_ust_kurum=adlar["KRM-0009" if alt == "KRM-0005" else "KRM-0005"])
                self.birlestir({"kayit_turu": "kurum", "kaynak_kodu": "KRM-0009", "hedef_kodu": "KRM-0005"})
                self.assertFalse(frappe.db.get_value("CRM Organization", {"sp_kod": "KRM-0005"}, "sp_ust_kurum"))
                degisen = self.al(SAHIP, "crm/denetim-kaydi")["kayitlar"][0]["degisiklikler"]
                self.assertEqual([x for x in degisen if x["alan"] == "Üst kurum"], beklenen)
                frappe.db.rollback(save_point="deneme")

    def test_gorunmeyen_kisi_de_kalan_kuruma_tasinir_ve_sayisi_soylenmez(self):
        eski, yeni = (frappe.db.get_value("CRM Organization", {"sp_kod": k}, "name") for k in ("KRM-0009", "KRM-0005"))
        gorunen = frappe.db.count("Contact", {"company_name": eski, "sp_kod": ("is", "set")})
        baska = frappe.get_doc({"doctype": "Contact", "first_name": "Görünmeyen Kişi"}).insert(ignore_permissions=True)
        # Kişinin sorumlusunun bu projede profili yoktur.
        frappe.db.set_value("Contact", baska.name, {"company_name": eski, "sp_sahip": "Guest"})
        iki = {"kayit_turu": "kurum", "bir": "KRM-0009", "iki": "KRM-0005"}
        baglilar = {x["ad"]: x["sayi"] for x in self.al(LIDER, KARSILASTIR, iki)["kayitlar"][0]["baglilar"]}
        self.assertEqual(baglilar.get("kisi", 0), gorunen)
        self.birlestir({"kayit_turu": "kurum", "kaynak_kodu": "KRM-0009", "hedef_kodu": "KRM-0005"})
        self.assertEqual(frappe.db.get_value("Contact", baska.name, "company_name"), yeni)
        self.assertFalse(frappe.db.exists("Contact", {"company_name": eski}))

    def test_kurum_silme_izni_olmayan_kullanici_nedeni_secimden_once_okur(self):
        iki = {"kayit_turu": "kurum", "bir": "KRM-0005", "iki": "KRM-0009"}
        self.assertIsNone(self.al(SAHIP, KARSILASTIR, iki)["engel"])
        with patch("frappe.model.document.Document.has_permission", return_value=False):
            self.assertIn("silme izniniz yok", self.al(SAHIP, KARSILASTIR, iki)["engel"])
            durum, yanit = self.istek(SAHIP, "POST", BIRLESTIR, {"kayit_turu": "kurum", "kaynak_kodu": "KRM-0009", "hedef_kodu": "KRM-0005"})
        self.assertIn(durum, (403,), yanit)
