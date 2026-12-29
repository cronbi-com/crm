"""Benzer kayıt uyarısından birleştirmenin testleri.

Kabul cümlesi: Kullanıcı formu yazar ve benzer kayıt uyarısını görür. Tek düğmeyle yazdıkları var olan kayda geçer.
İkinci kayıt açılmaz. Dolu alan sessizce değişmez. Düzenlenen aday ile benzeri tek kayda iner.
"""

from unittest.mock import patch

import frappe

from sales_partner_core.crm import bolge, kayitlar, mukerrer
from sales_partner_core.crm.test_birlestirme import LIDER_KODU, BirlestirmeTesti
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, OPERASYON, ORTAK, SAHIP

KARSILASTIR, BIRLESTIR = "crm/benzer/karsilastir", "crm/benzer/birlestir"
TELEFON = "+90 555 700 10 20"
YENI = "form"
# `LIDER_KODU` kodlu temsilci.
YENI_SORUMLU = "zeynep.dogan.istoc@localhost.test"


BOLGE = {"sehir": "İstanbul", "ilce": "Bağcılar", "is_merkezi": "İSTOÇ"}


class BenzerTesti(BirlestirmeTesti):
    def setUp(self):
        super().setUp()
        self.hedef = self.aday(ad="Derya Tan", telefon="+90 555 701 10 20", kurum_adi="Tan Tekstil")

    def istek_govdesi(self, hedef: dict | None = None, form: str = "aday", tur: str = "aday", **alanlar) -> dict:
        temel = {"ad": "Derya Tan", "telefon": "0555 701 10 20", "kaynak": "fuar"} if form == "aday" else {}
        return {"form": form, "alanlar": {**temel, **alanlar}, "kayit_turu": tur, "kayit_kodu": (hedef or self.hedef)["kod"]}

    def karsilastirma(self, govde: dict, kullanici: str = ORTAK) -> dict:
        durum, yanit = self.istek(kullanici, "POST", KARSILASTIR, govde)
        self.assertEqual(durum, 200, yanit)
        return yanit

    def isle(self, govde: dict, kullanici: str = ORTAK, secimler: dict | None = None, **ek) -> dict:
        """Önce karşılaştırır, sonra ekrandaki sürümle birleştirir. Testin seçmediği çakışmada benzer kaydın değeri kalır."""
        durum, sonuc = self.istek(kullanici, "POST", BIRLESTIR, {**self.hazir(govde, kullanici, secimler), **ek})
        self.assertEqual(durum, 200, sonuc)
        return sonuc

    def hazir(self, govde: dict, kullanici: str = ORTAK, secimler: dict | None = None) -> dict:
        yanit = self.karsilastirma(govde, kullanici)
        hepsi = {**dict.fromkeys(yanit["cakisanlar"], govde["kayit_kodu"]), **(secimler or {})}
        return {**govde, "kayit_surumu": self.surum(yanit, govde["kayit_kodu"]), "secimler": hepsi}

    @staticmethod
    def surum(yanit: dict, kod: str) -> str:
        return next(k["surum"] for k in yanit["kayitlar"] if k["kayit_kodu"] == kod)

    def bolge(self, kod: str, yol: str = "adaylar", tur: str = "aday", kullanici: str = ORTAK) -> list:
        kayit = self.al(kullanici, f"crm/{yol}/{kod}")[tur]
        return [kayit[ad] for ad in BOLGE]

    def sayi(self, tablo: str = "CRM Lead") -> int:
        return frappe.db.count(tablo)


class TestYeniAday(BenzerTesti):
    def test_cakisma_yoksa_bos_alanlar_dolar_ve_ikinci_aday_acilmaz(self):
        once = self.sayi()
        govde = self.istek_govdesi(eposta="derya@ornek.test", ihtiyac="Stok takibi.", unvan="Müdür", sehir="Bursa")
        yanit = self.karsilastirma(govde)
        self.assertEqual(yanit["cakisanlar"], [])
        self.assertIsNone(yanit["engel"])
        self.assertEqual([k["kayit_kodu"] for k in yanit["kayitlar"]], [self.hedef["kod"], YENI])
        self.assertEqual(yanit["kalmasi_gereken"], self.hedef["kod"])
        self.assertEqual(self.alan(yanit, "eposta")["degerler"], [None, "derya@ornek.test"])
        self.assertEqual(self.isle(govde), {"kayit_turu": "aday", "kayit_kodu": self.hedef["kod"]})
        a = self.al(ORTAK, f"crm/adaylar/{self.hedef['kod']}")["aday"]
        self.assertEqual([a[x] for x in ("eposta", "ihtiyac", "unvan", "sehir")], ["derya@ornek.test", "Stok takibi.", "Müdür", "Bursa"])
        # Aynı numaranın başka yazılışı kayıttaki numarayı değiştirmez.
        self.assertEqual([a["telefon"], a["kurum_adi"]], ["+90 555 701 10 20", "Tan Tekstil"])
        self.assertEqual(self.sayi(), once)

    def test_ilce_ve_is_merkezi_de_kayda_gecer(self):
        govde = self.istek_govdesi(**BOLGE)
        yanit = self.karsilastirma(govde)
        self.assertEqual(yanit["cakisanlar"], [])
        self.assertEqual(self.alan(yanit, "sehir")["degerler"], [None, "İstanbul, Bağcılar, İSTOÇ"])
        self.isle(govde)
        self.assertEqual(self.bolge(self.hedef["kod"]), list(BOLGE.values()))

    def test_farkli_bolge_sorulur_ve_uc_alan_birlikte_degisir(self):
        frappe.db.set_value("CRM Lead", self.ad(self.hedef["kod"]), {"sp_sehir": "İzmir", "sp_ilce": "Konak"}, update_modified=False)
        govde = self.istek_govdesi(**BOLGE)
        self.assertEqual(self.karsilastirma(govde)["cakisanlar"], ["sehir"])
        self.isle(govde)
        self.assertEqual(self.bolge(self.hedef["kod"]), ["İzmir", "Konak", None])
        self.isle(govde, secimler={"sehir": YENI})
        self.assertEqual(self.bolge(self.hedef["kod"]), list(BOLGE.values()))

    def test_formdaki_ilce_ayni_sehirde_de_kaybolmaz(self):
        frappe.db.set_value("CRM Lead", self.ad(self.hedef["kod"]), "sp_sehir", "İstanbul", update_modified=False)
        govde = self.istek_govdesi(**BOLGE)
        yanit = self.karsilastirma(govde)
        self.assertEqual([yanit["cakisanlar"], self.alan(yanit, "sehir")["birlesen"]], [[], "İstanbul, Bağcılar, İSTOÇ"])
        self.isle(govde)
        self.assertEqual(self.bolge(self.hedef["kod"]), list(BOLGE.values()))

    def test_birbirini_tamamlayan_ilce_ve_is_merkezi_birlikte_kalir(self):
        frappe.db.set_value("CRM Lead", self.ad(self.hedef["kod"]), {"sp_sehir": "İstanbul", "sp_ilce": "Bağcılar"}, update_modified=False)
        govde = self.istek_govdesi(sehir="İstanbul", is_merkezi="HESKOOP")
        self.assertEqual(self.karsilastirma(govde)["cakisanlar"], [])
        self.isle(govde)
        self.assertEqual(self.bolge(self.hedef["kod"]), ["İstanbul", "Bağcılar", "HESKOOP"])

    def test_kayitta_zaten_olan_bolge_sorulmaz_ve_ilcesi_silinmez(self):
        frappe.db.set_value("CRM Lead", self.ad(self.hedef["kod"]), bolge.frappe_alanlari(BOLGE), update_modified=False)
        govde = self.istek_govdesi(sehir="İstanbul")
        self.assertEqual(self.karsilastirma(govde)["cakisanlar"], [])
        self.isle(govde)
        self.assertEqual(self.bolge(self.hedef["kod"]), list(BOLGE.values()))

    def test_acilan_kurum_kaydi_da_bolgeyi_alir(self):
        """Adayın kurumu bağ olan sitede yazılan kurum yoksa açılır."""
        hedef = self.aday(ad="Kurumsuz Aday", telefon="+90 555 701 10 99")
        govde = self.istek_govdesi(hedef, ad="Kurumsuz Aday", telefon="+90 555 701 10 99", kurum_adi="Bölgeli Deneme Kurumu", **BOLGE)
        with patch.object(kayitlar, "aday_kurumu_bag_mi", return_value=True):
            self.isle(govde)
        alanlar = ["sp_sehir", "sp_ilce", "sp_is_merkezi"]
        self.assertEqual(frappe.db.get_value("CRM Organization", "Bölgeli Deneme Kurumu", alanlar), tuple(BOLGE.values()))

    def test_karsilastirma_hicbir_sey_yazmaz(self):
        once = [self.sayi(t) for t in ("CRM Lead", "CRM Organization", "SP CRM Denetim")]
        self.karsilastirma(self.istek_govdesi(kurum_adi="Hiç Olmayan Kurum", eposta="derya@ornek.test"))
        self.assertEqual([self.sayi(t) for t in ("CRM Lead", "CRM Organization", "SP CRM Denetim")], once)
        self.assertEqual(self.al(ORTAK, f"crm/adaylar/{self.hedef['kod']}")["aday"]["surum"], self.hedef["surum"])

    def test_dolu_alan_yalniz_secilince_degisir(self):
        govde = self.istek_govdesi(kurum_adi="Tan Moda", kaynak="tavsiye")
        self.assertEqual(self.karsilastirma(govde)["cakisanlar"], ["kurum", "kaynak"])
        # Seçim eksikse sunucu hiçbir şey yazmaz.
        for secimler in ({}, {"kurum": YENI}):
            eksik = {**govde, "kayit_surumu": self.hedef["surum"], "secimler": secimler}
            self.assertEqual(self.hata(409, ORTAK, "POST", BIRLESTIR, eksik), "secim-eksik")
        a = self.al(ORTAK, f"crm/adaylar/{self.hedef['kod']}")["aday"]
        self.assertEqual([a["kurum_adi"], a["kaynak"], a["surum"]], ["Tan Tekstil", "fuar", self.hedef["surum"]])
        self.isle(govde, secimler={"kurum": YENI, "kaynak": self.hedef["kod"]})
        a = self.al(ORTAK, f"crm/adaylar/{self.hedef['kod']}")["aday"]
        self.assertEqual([a["kurum_adi"], a["kaynak"]], ["Tan Moda", "fuar"])

    def test_daha_uzun_ad_onerilir(self):
        govde = self.istek_govdesi(ad="Derya Nur Tan")
        yanit = self.karsilastirma(govde)
        self.assertEqual([yanit["cakisanlar"], self.alan(yanit, "ad")["onerilen_kod"]], [["ad"], YENI])
        self.assertIsNone(self.alan(self.karsilastirma(self.istek_govdesi(ad="Başka Kişi")), "ad")["onerilen_kod"])

    def test_ihtiyactaki_kucuk_fark_da_cakismadir(self):
        self.isle(self.istek_govdesi(ihtiyac="1,5 ton raf"))
        yanit = self.karsilastirma(self.istek_govdesi(ihtiyac="15 ton raf"))
        self.assertEqual(yanit["cakisanlar"], ["ihtiyac"])
        self.assertEqual(self.karsilastirma(self.istek_govdesi(ihtiyac=" 1,5  ton raf"))["cakisanlar"], [])

    def test_formda_olmayan_durum_sorulmaz_ve_degismez(self):
        yanit = self.karsilastirma(self.istek_govdesi())
        self.assertNotIn("durum", [a["kod"] for a in yanit["alanlar"]])
        self.istek(ORTAK, "POST", f"crm/adaylar/{self.hedef['kod']}/durum", {"grup": "arama", "durum": "acmadi", "surum": self.hedef["surum"]})
        self.isle(self.istek_govdesi(eposta="derya@ornek.test"))
        self.assertEqual(self.al(ORTAK, f"crm/adaylar/{self.hedef['kod']}")["aday"]["arama"], "acmadi")

    def test_ayni_istek_ikinci_kez_islenmez(self):
        govde = {**self.istek_govdesi(eposta="derya@ornek.test"), "kayit_surumu": self.hedef["surum"]}
        self.assertEqual(self.istek(ORTAK, "POST", BIRLESTIR, govde)[0], 200)
        self.assertEqual(self.hata(409, ORTAK, "POST", BIRLESTIR, govde), "surum-eski")
        self.assertEqual(self.hata(400, ORTAK, "POST", BIRLESTIR, self.istek_govdesi()), "surum-eksik")

    def test_gecersiz_form_ve_secim_reddedilir(self):
        ek = {"kayit_surumu": self.hedef["surum"]}
        self.assertEqual(self.hata(400, ORTAK, "POST", KARSILASTIR, self.istek_govdesi(ad="")), "alan-gecersiz")
        self.assertEqual(self.hata(400, ORTAK, "POST", KARSILASTIR, {**self.istek_govdesi(), "form": "firsat"}), "birlestirme-gecersiz")
        self.assertEqual(self.hata(400, ORTAK, "POST", KARSILASTIR, {**self.istek_govdesi(), "kayit_turu": "firsat"}), "birlestirme-gecersiz")
        for secimler in ({"boy": YENI}, {"ad": "ADY-0001"}, ["ad"]):
            self.assertEqual(self.hata(400, ORTAK, "POST", BIRLESTIR, {**self.istek_govdesi(), **ek, "secimler": secimler}), "alan-gecersiz")

    def test_gorunmeyen_kayit_404_doner_ve_bilgisi_sizmaz(self):
        baskasi = self.aday(SAHIP, sahip_kodu=LIDER_KODU, ad="Gizli Müşteri", telefon="+90 555 701 10 20")
        for yol in (KARSILASTIR, BIRLESTIR):
            govde = {**self.istek_govdesi(baskasi), "kayit_surumu": baskasi["surum"]}
            durum, yanit = self.istek(ORTAK, "POST", yol, govde)
            self.assertEqual(durum, 404)
            self.assertNotIn("Gizli", str(yanit))
            self.assertEqual(self.istek(self.sahip2, "POST", yol, govde)[0], 404)
        self.assertEqual(self.al(SAHIP, f"crm/adaylar/{baskasi['kod']}")["aday"]["surum"], baskasi["surum"])

    def test_birlestiremeyen_rol_reddedilir(self):
        for yol in (KARSILASTIR, BIRLESTIR):
            govde = {**self.istek_govdesi(), "kayit_surumu": self.hedef["surum"]}
            self.assertEqual(self.hata(403, MUHASEBE, "POST", yol, govde), "salt-okur")
            self.assertEqual(self.hata(403, OPERASYON, "POST", yol, govde), "silemez")

    def test_aranmak_istemeyen_ve_donusen_adaya_yazilmaz(self):
        self.istek(ORTAK, "POST", f"crm/adaylar/{self.hedef['kod']}/durum", {"grup": "arama", "durum": "aramayin", "surum": self.hedef["surum"]})
        govde = self.istek_govdesi(eposta="derya@ornek.test")
        yanit = self.karsilastirma(govde)
        self.assertIn("aranmak istemiyor", yanit["engel"])
        self.assertEqual(self.hata(409, ORTAK, "POST", BIRLESTIR, {**govde, "kayit_surumu": self.surum(yanit, self.hedef["kod"])}), "birlesmez")

    def test_yonetim_sorumluyu_secer_ve_yeni_sorumlu_bildirim_alir(self):
        govde = self.istek_govdesi(sahip_kodu=LIDER_KODU)
        self.assertIn("sorumlu", self.karsilastirma(govde, SAHIP)["cakisanlar"])
        self.isle(govde, SAHIP, secimler={"sorumlu": self.hedef["kod"]})
        ad = self.ad(self.hedef["kod"])
        self.assertEqual(frappe.db.get_value("CRM Lead", ad, "lead_owner"), ORTAK)
        self.isle(govde, SAHIP, secimler={"sorumlu": YENI})
        self.assertEqual(frappe.db.get_value("CRM Lead", ad, "lead_owner"), YENI_SORUMLU)
        # Devir olağan yoldan yapılır: adayın geçmişine de yazılır.
        self.assertIn("atama", [h["tur"] for h in self.al(SAHIP, f"crm/adaylar/{self.hedef['kod']}")["hareketler"]])
        self.assertTrue(frappe.db.exists("SP CRM Bildirim", {"alici": YENI_SORUMLU, "tur": "atama", "kayit_kodu": self.hedef["kod"]}))

    def test_denetim_cumlesi_alan_adlarini_degisiklikler_degerleri_yazar(self):
        self.isle(self.istek_govdesi(eposta="derya@ornek.test"))
        satir = self.al(SAHIP, "crm/denetim-kaydi")["kayitlar"][0]
        self.assertEqual([satir["eylem"], satir["kayit_kodu"]], ["birlestirme", self.hedef["kod"]])
        self.assertIn("E-posta", satir["cumle"])
        self.assertNotIn("derya@ornek.test", satir["cumle"])
        self.assertIn("derya@ornek.test", [x["yeni"] for x in satir["degisiklikler"] if x["alan"] == "E-posta"])


class TestTurlerArasi(BenzerTesti):
    def test_yeni_aday_kisiye_islenir_ve_yeri_olmayan_bilgi_nota_yazilir(self):
        kisi = self.al(LIDER, "crm/kisiler/KSI-0006")["kisi"]
        once = [self.sayi(), self.sayi("Contact")]
        govde = self.istek_govdesi(kisi, tur="kisi", ad=kisi["ad"], telefon=kisi["telefon"], ihtiyac="Raf arıyor.")
        yanit = self.karsilastirma(govde, LIDER)
        self.assertEqual([y["ad"] for y in yanit["yeri_olmayanlar"]], ["Aday nereden geldi?", "Adayın ihtiyacı"])
        self.isle(govde, LIDER)
        ayrinti = self.al(LIDER, "crm/kisiler/KSI-0006")
        self.assertTrue(any("Raf arıyor." in n["metin"] for n in ayrinti["notlar"]))
        self.assertEqual([self.sayi(), self.sayi("Contact")], once)

    def test_kisiye_islenen_adayin_ilcesi_ve_is_merkezi_nota_yazilir(self):
        kisi = self.al(ORTAK, "crm/kisiler/KSI-0001")["kisi"]
        yanit = self.karsilastirma(self.istek_govdesi(kisi, tur="kisi", ad=kisi["ad"], telefon=kisi["telefon"], **BOLGE))
        yazilan = {y["ad"]: y["deger"] for y in yanit["yeri_olmayanlar"]}
        self.assertEqual([yazilan.get(ad) for ad in ("Şehir", "İlçe", "İş merkezi")], list(BOLGE.values()))

    def test_yeni_kisi_adaya_islenir(self):
        govde = self.istek_govdesi(form="kisi", ad="Derya Tan", telefon="+90 555 701 10 20", unvan="Müdür", eposta="derya@ornek.test")
        self.assertEqual(self.karsilastirma(govde)["yeri_olmayanlar"], [])
        self.isle(govde)
        a = self.al(ORTAK, f"crm/adaylar/{self.hedef['kod']}")["aday"]
        self.assertEqual([a["unvan"], a["eposta"], a["telefon"]], ["Müdür", "derya@ornek.test", "+90 555 701 10 20"])

    def test_yeni_kisi_kisiye_islenir(self):
        kisi = self.al(LIDER, "crm/kisiler/KSI-0006")["kisi"]
        govde = self.istek_govdesi(kisi, "kisi", "kisi", ad=kisi["ad"], telefon=kisi["telefon"], unvan="Depo sorumlusu")
        self.isle(govde, LIDER, secimler={"unvan": YENI})
        yeni = self.al(LIDER, "crm/kisiler/KSI-0006")["kisi"]
        self.assertEqual([yeni["unvan"], yeni["telefon"], yeni["eposta"]], ["Depo sorumlusu", kisi["telefon"], kisi["eposta"]])

    def test_yeni_kurum_kuruma_islenir(self):
        kurum = self.al(LIDER, "crm/kurumlar/KRM-0005")["kurum"]
        once = self.sayi("CRM Organization")
        govde = self.istek_govdesi(kurum, "kurum", "kurum", ad=kurum["ad"].upper(), sektor="Hiç Yazılmamış Sektör", sehir=kurum["sehir"])
        self.assertEqual(self.karsilastirma(govde, LIDER)["cakisanlar"], ["sektor"])
        self.isle(govde, LIDER, secimler={"sektor": YENI})
        yeni = self.al(LIDER, "crm/kurumlar/KRM-0005")["kurum"]
        self.assertEqual([yeni["ad"], yeni["sektor"]], [kurum["ad"], "Hiç Yazılmamış Sektör"])
        self.assertEqual(self.sayi("CRM Organization"), once)

    def test_yeni_kurumun_adi_secilince_kalan_kurum_o_adi_alir(self):
        kurum = self.al(LIDER, "crm/kurumlar/KRM-0005")["kurum"]
        kisiler = frappe.db.count("Contact", {"company_name": kurum["ad"]})
        govde = self.istek_govdesi(kurum, "kurum", "kurum", ad="Bambaşka Kurum", sektor=kurum["sektor"], sehir=kurum["sehir"])
        self.isle(govde, LIDER, secimler={"ad": YENI})
        self.assertEqual(self.al(LIDER, "crm/kurumlar/KRM-0005")["kurum"]["ad"], "Bambaşka Kurum")
        self.assertEqual(frappe.db.count("Contact", {"company_name": "Bambaşka Kurum"}), kisiler)

    def test_kurumun_ilcesi_ve_is_merkezi_de_gecer(self):
        kurum = self.al(LIDER, "crm/kurumlar/KRM-0005")["kurum"]
        govde = self.istek_govdesi(kurum, "kurum", "kurum", ad=kurum["ad"], sektor=kurum["sektor"], **BOLGE)
        self.isle(govde, LIDER, secimler={"sehir": YENI})
        yeni = self.al(LIDER, "crm/kurumlar/KRM-0005")["kurum"]
        self.assertEqual([yeni[ad] for ad in BOLGE], list(BOLGE.values()))

    def test_yeni_kurumun_ilcesi_ayni_sehirdeki_kuruma_eklenir(self):
        kurum = self.al(LIDER, "crm/kurumlar/KRM-0005")["kurum"]
        yer = {"sp_sehir": "İstanbul", "sp_ilce": None, "sp_is_merkezi": None}
        frappe.db.set_value("CRM Organization", {"sp_kod": "KRM-0005"}, yer, update_modified=False)
        govde = self.istek_govdesi(kurum, "kurum", "kurum", ad=kurum["ad"], sektor=kurum["sektor"], sehir="İstanbul", ilce="Bağcılar")
        self.assertEqual(self.karsilastirma(govde, LIDER)["cakisanlar"], [])
        self.isle(govde, LIDER)
        self.assertEqual(self.bolge("KRM-0005", "kurumlar", "kurum", LIDER), ["İstanbul", "Bağcılar", None])
        degisen = self.al(SAHIP, "crm/denetim-kaydi")["kayitlar"][0]["degisiklikler"]
        self.assertEqual(degisen, [{"alan": "Bölge", "eski": "İstanbul", "yeni": "İstanbul, Bağcılar"}])

    def test_kurum_ile_kisi_birlesmez(self):
        govde = self.istek_govdesi({"kod": "KSI-0006"}, "kurum", "kisi", ad="Kurum", sektor="Gıda", sehir="Bursa")
        self.assertEqual(self.hata(400, LIDER, "POST", KARSILASTIR, govde), "birlestirme-gecersiz")


class TestDuzenleme(BenzerTesti):
    """Düzenlenen aday `self.hedef`, benzeri `self.eski` adayıdır."""

    def duzenleme(self, hedef: dict | None = None, tur: str = "aday", **alanlar) -> dict:
        ayrinti = self.al(ORTAK, f"crm/adaylar/{self.hedef['kod']}")
        return {
            **self.istek_govdesi(hedef or self.eski, tur=tur),
            "alanlar": {**ayrinti["form_degerleri"], "telefon": TELEFON, **alanlar},
            "aday_kodu": self.hedef["kod"],
            "aday_surumu": ayrinti["aday"]["surum"],
        }

    def test_iki_aday_formdaki_degerlerle_tek_kayda_iner(self):
        self.ekle(ORTAK, "crm/notlar", {"kayit_turu": "aday", "kayit_kodu": self.hedef["kod"], "metin": "Taşınacak not."})
        govde = self.duzenleme(ihtiyac="Formda yazılan ihtiyaç.")
        yanit = self.karsilastirma(govde)
        self.assertEqual([yanit["kalmasi_gereken"], yanit["onerilen_kalan"]], [None, self.eski["kod"]])
        self.assertEqual(self.alan(yanit, "ihtiyac")["degerler"], ["Vitrin istiyor.", "Formda yazılan ihtiyaç."])
        # Kullanıcının az önce yazdığı değer önerilir.
        self.assertEqual(self.alan(yanit, "ihtiyac")["onerilen_kod"], self.hedef["kod"])
        self.assertNotIn("telefon", yanit["cakisanlar"])
        baglilar = {x["ad"]: x["sayi"] for x in yanit["kayitlar"][1]["baglilar"]}
        self.assertEqual(baglilar["not"], 1)
        self.assertEqual(self.isle(govde, secimler={"ihtiyac": self.hedef["kod"]})["kayit_kodu"], self.eski["kod"])
        kalan = self.al(ORTAK, f"crm/adaylar/{self.eski['kod']}")
        self.assertEqual(kalan["aday"]["ihtiyac"], "Formda yazılan ihtiyaç.")
        self.assertIn("Taşınacak not.", [n["metin"] for n in kalan["notlar"]])
        self.hata(404, ORTAK, "GET", f"crm/adaylar/{self.hedef['kod']}")

    def test_duzenlenen_aday_da_kalabilir_ve_sehir_kaybolmaz(self):
        frappe.db.set_value("CRM Lead", self.ad(self.eski["kod"]), "sp_sehir", "İzmir", update_modified=False)
        sonuc = self.isle(self.duzenleme(), kalan_kodu=self.hedef["kod"])
        self.assertEqual(sonuc["kayit_kodu"], self.hedef["kod"])
        self.assertEqual(self.al(ORTAK, f"crm/adaylar/{self.hedef['kod']}")["aday"]["sehir"], "İzmir")
        self.hata(404, ORTAK, "GET", f"crm/adaylar/{self.eski['kod']}")

    def test_yalniz_ilcesi_degisen_adayin_bolgesi_onerilir_ve_korunur(self):
        for kod, ilce in ((self.eski["kod"], "Konak"), (self.hedef["kod"], "Buca")):
            frappe.db.set_value("CRM Lead", self.ad(kod), {"sp_sehir": "İzmir", "sp_ilce": ilce}, update_modified=False)
        govde = self.duzenleme(ilce="Bornova")
        alan = self.alan(self.karsilastirma(govde), "sehir")
        self.assertEqual([alan["degerler"], alan["onerilen_kod"]], [["İzmir, Konak", "İzmir, Bornova"], self.hedef["kod"]])
        self.isle(govde, secimler={"sehir": self.hedef["kod"]})
        kalan = self.al(ORTAK, f"crm/adaylar/{self.eski['kod']}")["aday"]
        self.assertEqual([kalan["sehir"], kalan["ilce"]], ["İzmir", "Bornova"])

    def test_duzenlenen_aday_ile_benzer_kaydin_bolgesi_birbirini_tamamlar(self):
        frappe.db.set_value("CRM Lead", self.ad(self.hedef["kod"]), {"sp_sehir": "İstanbul", "sp_ilce": "Bağcılar"}, update_modified=False)
        govde = self.duzenleme(sehir="İstanbul", is_merkezi="HESKOOP")
        yanit = self.karsilastirma(govde)
        self.assertNotIn("sehir", yanit["cakisanlar"])
        kalan = self.isle(govde)["kayit_kodu"]
        self.assertEqual(self.bolge(kalan), ["İstanbul", "Bağcılar", "HESKOOP"])

    def test_silinen_ilce_birlestirince_geri_gelmez(self):
        for kod in (self.eski["kod"], self.hedef["kod"]):
            frappe.db.set_value("CRM Lead", self.ad(kod), {"sp_sehir": "İzmir", "sp_ilce": "Konak"}, update_modified=False)
        govde = self.duzenleme(sehir="İzmir", ilce=None)
        kalan = self.isle(govde, secimler={"sehir": govde["aday_kodu"]})["kayit_kodu"]
        self.assertEqual(self.bolge(kalan), ["İzmir", None, None])

    def test_butunu_silinen_bolge_sorusuz_geri_gelmez(self):
        for kod in (self.eski["kod"], self.hedef["kod"]):
            frappe.db.set_value("CRM Lead", self.ad(kod), {"sp_sehir": "İzmir", "sp_ilce": "Konak"}, update_modified=False)
        govde = self.duzenleme(sehir=None, ilce=None)
        yanit = self.karsilastirma(govde)
        self.assertIn("sehir", yanit["cakisanlar"])
        self.assertEqual(self.alan(yanit, "sehir")["onerilen_kod"], govde["aday_kodu"])
        # Kalan kayıt hangisi olursa olsun kullanıcının seçimi geçerlidir.
        kalan = self.isle(govde, secimler={"sehir": govde["aday_kodu"]}, kalan_kodu=govde["kayit_kodu"])["kayit_kodu"]
        self.assertEqual(self.bolge(kalan), [None, None, None])

    def test_ilcesi_silinen_adayda_silinen_ilce_onerilmez(self):
        for kod in (self.eski["kod"], self.hedef["kod"]):
            frappe.db.set_value("CRM Lead", self.ad(kod), {"sp_sehir": "İzmir", "sp_ilce": "Konak"}, update_modified=False)
        govde = self.duzenleme(sehir="İzmir", ilce=None)
        yanit = self.karsilastirma(govde)
        self.assertIn("sehir", yanit["cakisanlar"])
        self.assertEqual(self.alan(yanit, "sehir")["onerilen_kod"], self.hedef["kod"])

    def test_satis_bolgesi_ile_bolge_ayri_adla_yazilir(self):
        for kod, sehir, satis in ((self.eski["kod"], "İzmir", "Ege Deneme"), (self.hedef["kod"], "Bursa", "Marmara Deneme")):
            if not frappe.db.exists("CRM Territory", satis):
                frappe.get_doc({"doctype": "CRM Territory", "territory_name": satis}).insert(ignore_permissions=True)
            frappe.db.set_value("CRM Lead", self.ad(kod), {"sp_sehir": sehir, "territory": satis}, update_modified=False)
        adlar = [a["ad"] for a in self.karsilastirma(self.duzenleme())["alanlar"]]
        self.assertEqual([ad for ad in adlar if "ölge" in ad], ["Bölge", "Satış bölgesi"])

    def test_karsilastirma_duzenlenen_adayi_degistirmez(self):
        govde = self.duzenleme(ad="Başka Ad", kurum_adi="Hiç Olmayan Kurum")
        yanit = self.karsilastirma(govde)
        self.assertEqual(self.alan(yanit, "ad")["degerler"][1], "Başka Ad")
        self.assertEqual(self.al(ORTAK, f"crm/adaylar/{self.hedef['kod']}")["aday"]["surum"], govde["aday_surumu"])

    def test_birlestirme_hata_verirse_duzenleme_de_yazilmaz(self):
        govde = self.hazir(self.duzenleme(ad="Yarım Kalan"))
        frappe.db.commit = lambda *a, **k: None
        self.addCleanup(lambda: frappe.db.__dict__.pop("commit", None))
        frappe.db.savepoint("once")
        with patch.object(mukerrer, "_secimi_yaz", side_effect=frappe.ValidationError("deneme")), patch.object(
            frappe.db, "rollback", side_effect=lambda *a, **k: frappe.db.sql("rollback to savepoint `once`")
        ):
            self.assertGreaterEqual(self.istek(ORTAK, "POST", BIRLESTIR, govde)[0], 400)
        for a in (self.hedef, self.eski):
            self.assertEqual(self.al(ORTAK, f"crm/adaylar/{a['kod']}")["aday"]["ad"], a["ad"])

    def test_eski_surumler_reddedilir(self):
        govde = self.hazir(self.duzenleme())
        for eski in ({"kayit_surumu": "1"}, {"aday_surumu": "1"}, {"aday_surumu": None}):
            self.assertEqual(self.hata(409, ORTAK, "POST", BIRLESTIR, {**govde, **eski}), "surum-eski")

    def test_aday_bu_arada_degistiyse_karsilastirma_da_durur(self):
        """Form eski değerleri taşır. Başkasının değişikliği sessizce geri alınmaz."""
        govde = {**self.duzenleme(), "aday_surumu": "1"}
        self.assertEqual(self.hata(409, ORTAK, "POST", KARSILASTIR, govde), "surum-eski")

    def test_kisi_ile_aday_birlesmez_ve_nedeni_yazar(self):
        self.ekle(ORTAK, "crm/kisiler", {"alanlar": {"ad": "Onur Ege", "telefon": TELEFON}, "mukerrer_onayi": True})
        kod = frappe.db.get_value("Contact", {"full_name": "Onur Ege"}, "sp_kod")
        govde = self.duzenleme({"kod": kod}, "kisi")
        self.assertIn("ayrı", self.karsilastirma(govde)["engel"])
        self.assertEqual(self.hata(409, ORTAK, "POST", BIRLESTIR, {**govde, "kayit_surumu": "1"}), "birlesmez")

    def test_gorunmeyen_kayitla_birlesmez(self):
        baskasi = self.aday(SAHIP, sahip_kodu=LIDER_KODU, ad="Gizli Müşteri", telefon=TELEFON)
        self.hata(404, ORTAK, "POST", KARSILASTIR, self.duzenleme(baskasi))
        self.hata(404, ORTAK, "POST", BIRLESTIR, {**self.duzenleme(baskasi), "kayit_surumu": baskasi["surum"]})
