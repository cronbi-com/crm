"""Dosyadaki Türkiye numaralarının tamamlanmasının testleri.

Kabul cümlesi: Kullanıcı numaraları "0532 ..." ya da "532 ..." diye yazılmış listeyi aktarır. Numara "+90" ile
kaydolur ve benzer kayıt bu numarayla aranır. Belirsiz numara tahmin edilmez, satır nedeniyle birlikte ayrılır.
"""

import frappe

from sales_partner_core.crm.telefon import numara_anahtari, turkiye_numarasi
from sales_partner_core.crm.test_ice_aktarim_isi import IsTesti
from sales_partner_core.crm.test_ice_aktarim_liste import AktarimTesti

TAM = "+90 532 123 45 67"
# Dosyada görülen yazımlar. Son ikisi Excel'in sayı olarak verdiği numaradır.
YAZIMLAR = (
    "0532 123 45 67",
    "532 123 45 67",
    "(0532) 123-45-67",
    "0532.123.45.67",
    "90 532 123 45 67",
    "0090 532 123 45 67",
    "5321234567",
    "5321234567.0",
)
# Sekiz haneli, 1 ile başlayan, yabancı kodlu, iki numaralı ve notlu yazımlar.
BELIRSIZ = ("123 45 67", "1321234567", "0049 30 901820", "0532 123 45 6", "0532 123 45 67 / 0533 123 45 67", "0532 123 45 67 dahili 4", "5,32E+09")


class TestTurkiyeNumarasi(AktarimTesti):
    def test_ulke_kodu_eksik_numara_tamamlanir(self):
        for yazim in YAZIMLAR:
            self.assertEqual(turkiye_numarasi(yazim), TAM, yazim)
        self.assertEqual(turkiye_numarasi("0212 555 00 00"), "+90 212 555 00 00")

    def test_belirsiz_ve_ulke_kodlu_numara_degismez(self):
        for yazim in (*BELIRSIZ, "", None, TAM, "+49 30 901820", "+905321234567"):
            self.assertIsNone(turkiye_numarasi(yazim), yazim)

    def test_ayni_numaranin_yazimlari_ayni_anahtari_verir(self):
        self.assertEqual({numara_anahtari(y) for y in (*YAZIMLAR, TAM, "+905321234567")}, {"+905321234567"})
        self.assertEqual(numara_anahtari(None), "")


class TestDosyadakiTelefon(AktarimTesti):
    def denetle(self, liste, numaralar, **ek):
        satirlar = [["Ad", "Telefon"], *([f"Telefonlu Kişi {i}", no] for i, no in enumerate(numaralar))]
        durum, veri = self.onizle(liste=liste, satirlar=satirlar, **ek)
        self.assertEqual(durum, 200, veri)
        return veri

    def test_aday_ve_kiside_numara_tamamlanir_ve_sayisi_soylenir(self):
        for liste, ek in (("aday", {"kaynak": "fuar"}), ("kisi", {})):
            veri = self.denetle(liste, ["0532 123 45 67", "5331234567.0", "+90 534 123 45 67", ""][: 3 if liste == "aday" else 4], **ek)
            self.assertEqual([s["durum"] for s in veri["satirlar"]][:3], ["yeni"] * 3, veri)
            self.assertEqual([s["telefon"] for s in veri["satirlar"]][:3], [TAM, "+90 533 123 45 67", "+90 534 123 45 67"])
            self.assertEqual(veri["tamamlanan_telefon_sayisi"], 2)

    def test_belirsiz_numara_nedeniyle_ayrilir(self):
        for liste, ek in (("aday", {"kaynak": "fuar"}), ("kisi", {})):
            veri = self.denetle(liste, BELIRSIZ, **ek)
            self.assertEqual({(s["durum"], s["cumle"]) for s in veri["satirlar"]}, {("hatali", "Telefon alanını düzeltin.")}, liste)
            self.assertEqual(veri["tamamlanan_telefon_sayisi"], 0)
            # Satır kullanıcının yazdığı numarayla görünür.
            self.assertEqual(veri["satirlar"][0]["telefon"], BELIRSIZ[0])

    def test_telefonu_olmayan_kurum_dosyasinda_sayi_sifirdir(self):
        durum, veri = self.onizle(liste="kurum", satirlar=[["Ad", "Sektör", "Şehir"], ["Yeni Ticaret", "Ticaret", "Adana"]])
        self.assertEqual([durum, veri["tamamlanan_telefon_sayisi"]], [200, 0])

    def test_mukerrer_denetimi_tamamlanan_numarayla_yapilir(self):
        durum, _ = self.aktar(liste="aday", kaynak="fuar", satirlar=[["Ad", "Telefon"], ["İlk Kişi", "0532 123 45 67"]])
        self.assertEqual(durum, 201)
        self.assertEqual(frappe.db.count("CRM Lead", {"mobile_no": TAM}), 1)
        veri = self.denetle("aday", ["5321234567", "0533 123 45 67", "90 533 123 45 67"], kaynak="fuar")
        self.assertEqual(
            [s["cumle"] for s in veri["satirlar"]],
            ["Benzer bir kayıt zaten var.", "Bu aday eklenecek.", "Bu satır dosyada iki kez var."],
        )

    def test_kisi_tamamlanan_numarayla_eklenir(self):
        durum, sonuc = self.aktar(liste="kisi", satirlar=[["Ad", "Telefon"], ["Telefonlu Kişi", "0532 123 45 67"], ["Yanlış Kişi", "123 45 67"]])
        self.assertEqual([durum, sonuc.get("eklenen_sayisi"), sonuc.get("atlanan_sayisi")], [201, 1, 1], sonuc)
        self.assertEqual(next(k for k in self.kisiler() if k["ad"] == "Telefonlu Kişi")["telefon"], TAM)


class TestBuyukDosyadakiTelefon(IsTesti):
    def test_arka_plan_isi_ayni_kurali_uygular(self):
        _, is_ = self.baslat([["Bir", "", "0532 123 45 67", "", ""], ["İki", "", "5321234567", "", ""], ["Üç", "", "123 45 67", "", ""]])
        self.calistir()
        _, bitti = self.oku(is_["kod"])
        self.assertEqual([bitti[a] for a in ("eklenen_sayisi", "mukerrer_sayisi", "hatali_sayisi")], [1, 1, 1])
        self.assertEqual(frappe.db.count("CRM Lead", {"mobile_no": TAM}), 1)
