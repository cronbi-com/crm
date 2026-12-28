"""Eski kayıtların bölge alanlarını dolduran aracın testleri.

Kabul cümlesi: Araç yalnız boş alanı doldurur, önce sayar, eski değeri saklar ve yeniden çalışınca bir şey değiştirmez.
"""

import json
import os
import shutil
import tempfile
from unittest.mock import patch

import frappe

from sales_partner_core.crm import bolge_ayiklama, bolge_doldurma
from sales_partner_core.crm.test_liste_alanlari import SuzgecTesti

PROJE = "istoc"
BOS = {"sp_sehir": None, "sp_ilce": None, "sp_is_merkezi": None}


class TestBolgeDoldurma(SuzgecTesti):
    def setUp(self):
        super().setUp()
        frappe.set_user("Administrator")
        self.klasor = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.klasor, ignore_errors=True)
        self.kurum = frappe.db.get_value("CRM Organization", {"sp_kod": "KRM-0002"})
        self.aday = frappe.db.get_value("CRM Lead", {"organization": ("is", "set")}, order_by="name")
        frappe.db.set_value("CRM Organization", self.kurum, {**BOS, "sp_sehir": "İstanbul"})
        frappe.db.set_value("CRM Lead", self.aday, {**BOS, "sp_ozel": json.dumps({"acik_adres": "İstoç 5. Ada Tel 0555 123 45 67"})})

    def oku(self, ad: str):
        with open(os.path.join(self.klasor, ad), encoding="utf-8") as dosya:
            return json.load(dosya)

    def yaz(self, ad: str, veri) -> None:
        with open(os.path.join(self.klasor, ad), "w", encoding="utf-8") as dosya:
            json.dump(veri, dosya)

    def bolge(self, tablo: str, ad: str) -> list:
        return list(frappe.db.get_value(tablo, ad, list(BOS)))

    def hazirla(self) -> None:
        """Dışa aktarır ve iki kaydın sonucunu yazar. Öteki kayıtlar boş kalır."""
        bolge_doldurma.cikar(self.klasor, PROJE)
        sira = {k["ad"]: k["no"] for k in self.oku("anahtar.json")["kayitlar"]}
        bulunan = {
            sira[self.kurum]: {"sehir": "İstanbul", "ilce": "Şişli", "is_merkezi": "PERPA"},
            sira[self.aday]: {"sehir": "İstanbul", "ilce": "Bağcılar", "is_merkezi": "İSTOÇ"},
        }
        girdi = self.oku("girdi.json")
        sonuclar = [{"no": g["no"], "degerler": bulunan.get(g["no"], {}), "belirsiz": []} for g in girdi]
        self.yaz("sonuc.json", {"girdi_ozeti": bolge_ayiklama.girdi_ozeti(girdi), "sonuclar": sonuclar})

    def test_disa_aktarma_yalniz_gereken_alanlari_yazar(self):
        sayilar = bolge_doldurma.cikar(self.klasor, PROJE)
        girdi = self.oku("girdi.json")
        self.assertEqual(len(girdi), sayilar["cikan"])
        self.assertEqual({ad for g in girdi for ad in g}, set(bolge_ayiklama.GIRDI_ALANLARI))
        sira = {k["ad"]: k["no"] for k in self.oku("anahtar.json")["kayitlar"]}
        adres = next(g["adres"] for g in girdi if g["no"] == sira[self.aday])
        self.assertEqual(adres, "İstoç 5. Ada Tel")
        kisi = frappe.db.get_value("CRM Lead", self.aday, "lead_name")
        self.assertNotIn(kisi, json.dumps(girdi, ensure_ascii=False))
        self.assertEqual(os.stat(os.path.join(self.klasor, "girdi.json")).st_mode & 0o777, 0o600)

    def test_form_metninden_yalniz_adres_ve_firma_satiri_okunur(self):
        metin = "Kaynak: Form\nFirma: Deniz Zücaciye\nFirma / Ad: Gizli Kişi\nAdres: Mahmutbey Mah. No: 5 Tel 0555 123 45 67\nİl / İlçe: İstanbul Bağcılar\nGerekçe: gizli not"
        frappe.db.set_value("CRM Lead", self.aday, {"organization": None, "sp_ozel": None, "sp_ihtiyac": metin})
        sayilar = bolge_doldurma.cikar(self.klasor, PROJE, metin_alani="sp_ihtiyac")
        sira = {k["ad"]: k["no"] for k in self.oku("anahtar.json")["kayitlar"]}
        girdi = self.oku("girdi.json")
        satir = next(g for g in girdi if g["no"] == sira[self.aday])
        self.assertEqual((satir["kurum_adi"], satir["adres"]), ("Deniz Zücaciye", "Mahmutbey Mah. No: 5 Tel , İstanbul Bağcılar"))
        self.assertGreaterEqual(sayilar["adresi_olan"], 1)
        for gizli in ("Gizli Kişi", "gizli not"):
            self.assertNotIn(gizli, json.dumps(girdi, ensure_ascii=False))

    def test_olmayan_metin_alani_reddedilir(self):
        with self.assertRaises(frappe.ValidationError):
            bolge_doldurma.cikar(self.klasor, PROJE, metin_alani="olmayan_alan")

    def test_bolge_kaydindaki_il_yalniz_sehir_bossa_okunur(self):
        frappe.db.set_value("CRM Organization", self.kurum, {**BOS, "territory": "ANKARA"})
        frappe.db.set_value("CRM Lead", self.aday, {**BOS, "territory": "Marmara Ekibi"})
        bolge_doldurma.cikar(self.klasor, PROJE)
        sira = {k["ad"]: k["no"] for k in self.oku("anahtar.json")["kayitlar"]}
        sehir = {g["no"]: g["sehir"] for g in self.oku("girdi.json")}
        self.assertEqual((sehir[sira[self.kurum]], sehir[sira[self.aday]]), ("Ankara", ""))
        frappe.db.set_value("CRM Organization", self.kurum, "sp_sehir", "İstanbul")
        bolge_doldurma.cikar(self.klasor, PROJE)
        self.assertIn("İstanbul", {g["sehir"] for g in self.oku("girdi.json") if g["no"] == sira[self.kurum]})

    def test_deneme_yazmaz_yazma_yalniz_bos_alani_doldurur_ve_yinelenmez(self):
        self.hazirla()
        deneme = bolge_doldurma.uygula(self.klasor, PROJE)
        self.assertEqual((deneme["yazildi"], deneme["degisecek"], deneme["sehir"], deneme["ilce"], deneme["is_merkezi"]), (False, 2, 1, 2, 2))
        self.assertEqual(self.bolge("CRM Lead", self.aday), [None, None, None])
        self.assertFalse([d for d in os.listdir(self.klasor) if d.startswith("geri-al")])

        sonuc = bolge_doldurma.uygula(self.klasor, PROJE, yaz=1)
        self.assertEqual((sonuc["yazildi"], sonuc["degisecek"]), (True, 2))
        self.assertEqual(self.bolge("CRM Organization", self.kurum), ["İstanbul", "Şişli", "PERPA"])
        self.assertEqual(self.bolge("CRM Lead", self.aday), ["İstanbul", "Bağcılar", "İSTOÇ"])
        self.assertEqual(bolge_doldurma.uygula(self.klasor, PROJE, yaz=1)["degisecek"], 0)

    def test_dolu_ve_celisen_kayit_degismez(self):
        self.hazirla()
        frappe.db.set_value("CRM Organization", self.kurum, {"sp_sehir": "Ankara"})
        frappe.db.set_value("CRM Lead", self.aday, {"sp_ilce": "Fatih", "sp_sehir": "İstanbul"})
        sonuc = bolge_doldurma.uygula(self.klasor, PROJE, yaz=1)
        self.assertEqual((sonuc["celisen"], sonuc["degisecek"]), (2, 0))
        self.assertEqual(self.bolge("CRM Organization", self.kurum), ["Ankara", None, None])
        self.assertEqual(self.bolge("CRM Lead", self.aday), ["İstanbul", "Fatih", None])

    def test_eski_sonuc_yeni_disa_aktarmayla_kullanilmaz(self):
        self.hazirla()
        # Kurumun alanları dolunca sıra numaraları kayar.
        frappe.db.set_value("CRM Organization", self.kurum, {"sp_sehir": "İstanbul", "sp_ilce": "Şişli", "sp_is_merkezi": "PERPA"})
        bolge_doldurma.cikar(self.klasor, PROJE)
        with self.assertRaises(frappe.ValidationError):
            bolge_doldurma.uygula(self.klasor, PROJE, yaz=1)

    def test_geri_alma_baska_projeye_gecen_kayda_dokunmaz(self):
        self.hazirla()
        dosya = bolge_doldurma.uygula(self.klasor, PROJE, yaz=1)["geri_alma_dosyasi"]
        with patch.object(bolge_doldurma, "_projenin_kayitlari", return_value=set()):
            sonuc = bolge_doldurma.geri_al(dosya, PROJE, yaz=1)
        self.assertEqual((sonuc["degisecek"], sonuc["bulunamayan"]), (0, 2))
        self.assertEqual(self.bolge("CRM Lead", self.aday), ["İstanbul", "Bağcılar", "İSTOÇ"])

    def test_geri_alma_sonradan_degisen_alana_dokunmaz(self):
        self.hazirla()
        dosya = bolge_doldurma.uygula(self.klasor, PROJE, yaz=1)["geri_alma_dosyasi"]
        frappe.db.set_value("CRM Lead", self.aday, "sp_ilce", "Fatih")
        self.assertEqual(bolge_doldurma.geri_al(dosya, PROJE)["degisecek"], 2)
        self.assertEqual(self.bolge("CRM Organization", self.kurum), ["İstanbul", "Şişli", "PERPA"])
        bolge_doldurma.geri_al(dosya, PROJE, yaz=1)
        self.assertEqual(self.bolge("CRM Organization", self.kurum), ["İstanbul", None, None])
        self.assertEqual(self.bolge("CRM Lead", self.aday), [None, "Fatih", None])

    def test_oteki_projenin_dosyasi_ve_bilinmeyen_proje_reddedilir(self):
        self.hazirla()
        for proje in ("olmayan", ""):
            with self.assertRaises(frappe.ValidationError):
                bolge_doldurma.uygula(self.klasor, proje, yaz=1)
        with self.assertRaises(frappe.ValidationError):
            bolge_doldurma.uygula(self.klasor, "segika", yaz=1)
        self.assertEqual(self.bolge("CRM Lead", self.aday), [None, None, None])

    def test_baska_projenin_kaydi_disa_cikmaz(self):
        # Segika projesinin tek örnek kurumu vardır. İstoç'un kayıtları dosyada olmamalıdır.
        bolge_doldurma.cikar(self.klasor, "segika")
        kayitlar = {(k["tablo"], k["ad"]) for k in self.oku("anahtar.json")["kayitlar"]}
        kodlar = {frappe.db.get_value(tablo, ad, "sp_kod") for tablo, ad in kayitlar}
        self.assertEqual(kodlar, {"KRM-5001"})

    def telefonla_hazirla(self, telefon: str, **alanlar) -> None:
        frappe.db.set_value("CRM Lead", self.aday, {**BOS, "phone": telefon, "mobile_no": "0555 123 45 67", **alanlar})

    def test_alan_kodu_yalniz_ayri_komutla_ve_yalniz_bos_kayda_yazilir(self):
        self.telefonla_hazirla("0312 555 12 34")
        self.hazirla()
        self.assertNotIn("Ankara", {g["sehir"] for g in self.oku("girdi.json") if g["adres"]})
        deneme = bolge_doldurma.alan_kodundan(self.klasor, PROJE)
        self.assertEqual((deneme["yazildi"], deneme["degisecek"], self.bolge("CRM Lead", self.aday)), (False, 1, [None, None, None]))

        sonuc = bolge_doldurma.alan_kodundan(self.klasor, PROJE, yaz=1)
        self.assertEqual(self.bolge("CRM Lead", self.aday), ["Ankara", None, None])
        with open(sonuc["geri_alma_dosyasi"], encoding="utf-8") as dosya:
            self.assertNotIn("555", dosya.read())
        self.assertEqual(bolge_doldurma.alan_kodundan(self.klasor, PROJE, yaz=1)["degisecek"], 0)
        bolge_doldurma.geri_al(sonuc["geri_alma_dosyasi"], PROJE, yaz=1)
        self.assertEqual(self.bolge("CRM Lead", self.aday), [None, None, None])

    def test_alan_kodu_dolu_kaydi_degistirmez_ama_uyusmayi_sayar(self):
        for sehir, beklenen in (("Ankara", (1, 0)), ("İzmir", (0, 1))):
            self.telefonla_hazirla("+90-3125551234", sp_sehir=sehir)
            sonuc = bolge_doldurma.alan_kodundan(self.klasor, PROJE, yaz=1)
            self.assertEqual((sonuc["uyusan"], sonuc["uyusmayan"], sonuc["degisecek"]), (*beklenen, 0))
            self.assertEqual(self.bolge("CRM Lead", self.aday)[0], sehir)
        # İlçesi ya da iş merkezi dolu kayıtta şehri kişi tamamlar.
        self.telefonla_hazirla("+90-3125551234", sp_ilce="Fatih")
        self.assertEqual(bolge_doldurma.alan_kodundan(self.klasor, PROJE, yaz=1)["degisecek"], 0)
