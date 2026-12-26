"""Adayı düzenleme ve kurumsuz aday testleri.

Kabul cümlesi: Kullanıcı adayın bilgilerini kayıttan sonra da değiştirir. Kurum yazmak zorunda değildir.
Telefon ya da e-posta yeter. Fırsat kurum ister. Kurum o anda sorulur.
"""

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm import aktarim, denetim
from sales_partner_core.crm.test_crm import MUHASEBE, ORTAK, SAHIP, CrmTesti

ADAY = "ADY-0001"
SEGIKA_ORTAK = sinama.IKINCI_PROJE_KULLANICILARI["ortak"][0]
TELEFON = "+90 555 111 22 33"


class AdayTesti(CrmTesti):
    def istek(self, kullanici, yontem, yol, govde=None, **sorgu):
        frappe.set_user(kullanici)
        try:
            return sinama.cagir(yontem, yol, govde, sorgu=sorgu or None)[:2]
        finally:
            frappe.set_user("Administrator")

    def aday(self, kod=ADAY, kullanici=SAHIP):
        durum, govde = self.istek(kullanici, "GET", f"crm/adaylar/{kod}")
        self.assertEqual(durum, 200, govde)
        return govde

    def duzenle(self, kod=ADAY, kullanici=ORTAK, beklenen=200, surum=None, onay=None, **alanlar):
        ayrinti = self.aday(kod)
        govde = {"surum": surum or ayrinti["aday"]["surum"], "alanlar": {**ayrinti["form_degerleri"], **alanlar}}
        if onay is not None:
            govde["mukerrer_onayi"] = onay
        durum, yanit = self.istek(kullanici, "PATCH", f"crm/adaylar/{kod}", govde)
        self.assertEqual(durum, beklenen, yanit)
        return yanit

    def ekle(self, beklenen=201, kullanici=ORTAK, **alanlar):
        govde = {"alanlar": {"ad": "Kurumsuz Aday", "kaynak": "fuar", **alanlar}}
        durum, yanit = self.istek(kullanici, "POST", "crm/adaylar", govde)
        self.assertEqual(durum, beklenen, yanit)
        return yanit


class TestDuzenleme(AdayTesti):
    def test_bilgiler_degisir_surum_ilerler_ve_denetim_kaydi_yazilir(self):
        once = self.aday()
        self.assertEqual(once["duzenleme"], {"acik": True, "cumle": None})
        self.assertEqual(once["form_degerleri"]["ad"], once["aday"]["ad"])
        yanit = self.duzenle(ad="Ayşe Nur Demir", kurum_adi="Demir Nalbur", telefon=TELEFON, eposta="ayse@demir.test", kaynak="tavsiye", ihtiyac="Stok takibi istiyor.")
        aday = yanit["aday"]
        self.assertEqual(
            [aday[a] for a in ("ad", "kurum_adi", "telefon", "eposta", "kaynak", "ihtiyac")],
            ["Ayşe Nur Demir", "Demir Nalbur", TELEFON, "ayse@demir.test", "tavsiye", "Stok takibi istiyor."],
        )
        self.assertNotEqual(aday["surum"], once["aday"]["surum"])
        self.assertEqual((aday["durum"], aday["sahip_kodu"]), (once["aday"]["durum"], once["aday"]["sahip_kodu"]))
        son = frappe.get_all(denetim.TABLO, fields=["cumle"], order_by="creation desc, name desc", limit=1)[0].cumle
        self.assertIn("“Ayşe Nur Demir” adlı adayın bilgilerini değiştirdi.", son)
        self.assertIn("telefon", son)
        self.assertNotIn(TELEFON, son)

    def test_ayni_degerler_kaydi_degistirmez(self):
        once = self.aday()["aday"]["surum"]
        self.assertEqual(self.duzenle()["aday"]["surum"], once)

    def test_gonderilmeyen_istege_bagli_alan_bosalir(self):
        surum = self.aday()["aday"]["surum"]
        alanlar = {"ad": "Yalın Aday", "kaynak": "fuar", "telefon": TELEFON}
        durum, yanit = self.istek(ORTAK, "PATCH", f"crm/adaylar/{ADAY}", {"surum": surum, "alanlar": alanlar})
        self.assertEqual(durum, 200, yanit)
        self.assertEqual([yanit["aday"][a] for a in ("kurum_adi", "eposta", "ihtiyac")], ["", None, None])

    def test_eski_surum_409_alir_ve_kayit_degismez(self):
        self.assertEqual(self.duzenle(ad="Eski Sürüm", surum="2020-01-01 00:00:00", beklenen=409)["kod"], "surum-eski")
        self.assertNotEqual(self.aday()["aday"]["ad"], "Eski Sürüm")

    def test_yazamayan_goremeyen_ve_hatali_istek_reddedilir(self):
        self.duzenle(kullanici=MUHASEBE, ad="Olmaz", beklenen=403)
        self.duzenle(kullanici=SEGIKA_ORTAK, ad="Olmaz", beklenen=404)
        self.assertEqual(self.duzenle(ad="", beklenen=400)["mesaj"], "Ad ve soyad alanını doldurun.")
        self.assertEqual(self.duzenle(telefon="12", beklenen=400)["kod"], "alan-gecersiz")
        self.assertEqual(self.duzenle(telefon="", eposta="", beklenen=400)["mesaj"], "Telefon ya da e-posta yazın. Biri yeterli.")
        surum = self.aday()["aday"]["surum"]
        ikisi = {"surum": surum, "alanlar": {"ad": "A", "kaynak": "fuar"}, "durum": "uygun"}
        self.assertEqual(self.istek(ORTAK, "PATCH", f"crm/adaylar/{ADAY}", ikisi)[0], 400)

    def test_degisen_telefon_baska_kayitta_varsa_onay_ister(self):
        self.duzenle(telefon=TELEFON)
        yanit = self.duzenle("ADY-0002", telefon=TELEFON, beklenen=409)
        self.assertEqual(yanit["kod"], "mukerrer")
        durum, benzer = self.istek(ORTAK, "POST", "crm/mukerrer-denetimi", {"aday_kodu": "ADY-0002", "alanlar": {"ad": "x", "telefon": TELEFON}})
        self.assertEqual((durum, [e["kayit_kodu"] for e in benzer["eslesmeler"]]), (200, [ADAY]))
        self.assertEqual(self.duzenle("ADY-0002", telefon=TELEFON, onay=True)["aday"]["telefon"], TELEFON)
        # Telefon artık değişmiyor. Yalnız ad değişince uyarı yeniden gelmez.
        self.assertEqual(self.duzenle("ADY-0002", ad="Yeni Ad Soyad")["aday"]["ad"], "Yeni Ad Soyad")

    def test_mukerrer_denetimi_gorulemeyen_adayi_404_doner(self):
        govde = {"aday_kodu": ADAY, "alanlar": {"telefon": TELEFON}}
        self.assertEqual(self.istek(SEGIKA_ORTAK, "POST", "crm/mukerrer-denetimi", govde)[0], 404)

    def test_aramayin_diyen_adayi_yalniz_yonetim_duzenler(self):
        surum = self.aday()["aday"]["surum"]
        self.istek(ORTAK, "POST", f"crm/adaylar/{ADAY}/durum", {"grup": "arama", "durum": "aramayin", "surum": surum})
        ortagin = self.aday(kullanici=ORTAK)["duzenleme"]
        self.assertFalse(ortagin["acik"])
        self.assertIn("yalnız yönetim", ortagin["cumle"])
        self.assertEqual(self.duzenle(ad="Olmaz Olmaz", beklenen=403)["kod"], "aramayin")
        self.assertEqual(self.duzenle(kullanici=SAHIP, ad="Doğru Ad")["aday"]["ad"], "Doğru Ad")

    def test_firsata_donusen_aday_duzenlenmez(self):
        ayrinti = self.aday()
        govde = {"surum": ayrinti["aday"]["surum"], "alanlar": {"firsat_adi": "Deneme", "tutar": 10}}
        self.assertEqual(self.istek(ORTAK, "POST", f"crm/adaylar/{ADAY}/donustur", govde)[0], 201)
        self.assertFalse(self.aday()["duzenleme"]["acik"])
        self.assertEqual(self.duzenle(ad="Olmaz Olmaz", beklenen=409)["kod"], "durum-uygun-degil")

    def test_ozel_alan_formda_gelir_ve_kapali_alanin_degeri_kalir(self):
        frappe.db.set_value("CRM Lead", {"sp_kod": ADAY}, "sp_ozel", '{"calisan_sayisi": 5, "kapali_alan": "kalsın"}', update_modified=False)
        self.assertEqual(self.aday()["form_degerleri"]["calisan_sayisi"], 5)
        self.duzenle(calisan_sayisi=12)
        self.assertEqual(frappe.parse_json(frappe.db.get_value("CRM Lead", {"sp_kod": ADAY}, "sp_ozel")), {"kapali_alan": "kalsın", "calisan_sayisi": 12})


class TestKurumsuzAday(AdayTesti):
    def test_telefon_ya_da_eposta_yeter(self):
        self.assertEqual(self.ekle(beklenen=400)["mesaj"], "Telefon ya da e-posta yazın. Biri yeterli.")
        self.assertEqual(self.ekle(beklenen=400, kurum_adi="Kurum Yetmez")["kod"], "alan-gecersiz")
        aday = self.ekle(telefon=TELEFON)["aday"]
        self.assertEqual((aday["kurum_adi"], aday["eposta"]), ("", None))
        self.assertEqual(self.ekle(ad="Öteki Aday", eposta="oteki@ornek.test")["aday"]["telefon"], None)

    def test_kurumsuz_ayni_ad_tek_basina_benzer_sayilmaz(self):
        self.ekle(telefon=TELEFON)
        self.ekle(telefon="+90 555 111 22 44")
        yanit = self.istek(ORTAK, "POST", "crm/mukerrer-denetimi", {"alanlar": {"ad": "x", "telefon": TELEFON}})[1]
        self.assertEqual([e["aciklama"] for e in yanit["eslesmeler"]], ["Kurumu yazılmamış bir aday."])

    def test_liste_arama_ve_disa_aktarma_kurumsuz_adayi_tasir(self):
        kod = self.ekle(ad="Zümrüt Kurumsuz", telefon=TELEFON)["aday"]["kod"]
        liste = self.istek(ORTAK, "GET", "crm/adaylar", ara="Zümrüt", sayfa="1")[1]
        self.assertEqual([(a["kod"], a["kurum_adi"]) for a in liste["adaylar"]], [(kod, "")])
        bulunan = self.istek(ORTAK, "GET", "crm/ara", q="Zümrüt")[1]["sonuclar"]
        self.assertEqual([s["kod"] for s in bulunan], [kod])
        self.assertFalse(bulunan[0]["aciklama"].startswith(","))
        self.ol(ORTAK)
        self.assertIn(f"{kod};Zümrüt Kurumsuz;;", aktarim.disa_aktar(self.b, "aday")[1])

    def test_donusturme_kurumu_o_anda_sorar(self):
        aday = self.ekle(telefon=TELEFON)["aday"]
        yol = f"crm/adaylar/{aday['kod']}/donustur"
        govde = {"surum": aday["surum"], "alanlar": {"firsat_adi": "Kurumsuz fırsat", "tutar": 10}}
        durum, yanit = self.istek(ORTAK, "POST", yol, govde)
        self.assertEqual((durum, yanit["mesaj"]), (400, "Kurum alanını doldurun."))
        self.assertEqual(self.istek(ORTAK, "GET", "crm/sema/donusum-kurumsuz")[1]["sema"]["required"], ["firsat_adi", "kurum_adi", "tutar"])
        govde["alanlar"]["kurum_adi"] = "Sonradan Yazılan Kurum"
        durum, yanit = self.istek(ORTAK, "POST", yol, govde)
        self.assertEqual(durum, 201, yanit)
        firsat = self.istek(ORTAK, "GET", f"crm/firsatlar/{yanit['firsat_kodu']}")[1]["firsat"]
        self.assertEqual(firsat["kurum_adi"], "Sonradan Yazılan Kurum")
        self.assertEqual(self.aday(aday["kod"])["aday"]["kurum_adi"], "Sonradan Yazılan Kurum")
