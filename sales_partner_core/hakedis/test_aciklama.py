"""Açıklama ucunun testleri. Frappe gerekmez.

Çalıştırma: `python3 -m unittest sales_partner_core.hakedis.test_aciklama`

Kabul cümlesi: Sunucu bir tutarı ya da durumu hesap izi, kaynak kayıtlar ve tek bir yalın cümleyle
açıklar. Kullanıcı göremediği kaydın açıklamasını alamaz. Kaydın varlığı da sızmaz.

Beklenen değerler ön yüzün örnek API'sinden alındı. Kaynak dosyalar: `aciklama.ts`,
`aciklamaKayitlari.ts` ve `aciklamaYonetim.ts`.
"""

from __future__ import annotations

import json
import re
import unittest

from sales_partner_core.hakedis import uclar_aciklama as uac
from sales_partner_core.hakedis import uclar_odeme as uo
from sales_partner_core.hakedis.hata import Hata
from sales_partner_core.hakedis.test_uclar import Baglam, Temel

GOVDE_ALANLARI = ["nesne", "kimlik", "ozet_cumlesi", "iz", "kaynaklar", "veri_zamani", "uretim"]
ADIM_ALANLARI = ["sira", "blok", "kural_surumu", "girdi", "sonuc", "aciklama"]
KAYNAK_ALANLARI = ["tur", "kimlik", "surum", "baslik", "adres"]
# Sözleşmedeki `AciklamaKaynagi.tur` değerleri.
KAYNAK_TURLERI = {
    "kural-seti",
    "hakedis-satiri",
    "hakedis-ayi",
    "odeme-talebi",
    "ay-kapanisi",
    "karlilik",
    "vergi-profili",
    "musteri-odemesi",
    "karar",
    "belge",
    "baglanti",
    "ortak",
    "musteri",
}
# Her tür için sahibin açabildiği örnek bir kimlik.
ORNEK_KIMLIKLER = {
    "hakedis-satiri": "HS-001386",
    "hakedis-ayi": "2026-11",
    "seviye": "istoc-cozum-05-2026-11",
    "odeme": "OT-2026-10-0005",
    "odeme-talebi": "OT-2026-10-0005",
    "karlilik-satiri": "toplam",
    "ay-kapanisi": "2026-10",
    "karar": "K-0002",
    "vergi-profili": "fatura",
    "belge-eslesmesi": "BL-2026-10-0005",
    "huni-adimi": "kayit",
    "ag-payi": "istoc-cozum-05",
    "ortak": "istoc-cozum-05",
    "musteri": "IST-0036",
    "senaryo": "S-0001",
}


class AciklamaTesti(Temel):
    def setUp(self):
        super().setUp()
        self.operasyon = Baglam("operasyon")
        self.baska = Baglam("ortak", "istoc-cozum-01")

    def acikla(self, b, nesne: str, kimlik: str, ortak=None) -> dict:
        govde = self.govde(uac.aciklama_getir, b, nesne, kimlik, ortak=ortak)
        self.bicim(govde, nesne)
        return govde

    def bicim(self, govde: dict, nesne: str) -> None:
        """Gövde sözleşmedeki `Aciklama` şemasına uyar."""
        self.assertEqual(list(govde), GOVDE_ALANLARI)
        self.assertEqual([govde["nesne"], govde["uretim"], govde["veri_zamani"]], [nesne, "kural", "2026-11-18"])
        self.assertTrue(govde["ozet_cumlesi"])
        self.assertTrue(govde["iz"])
        self.assertEqual([a["sira"] for a in govde["iz"]], list(range(1, len(govde["iz"]) + 1)))
        for a in govde["iz"]:
            self.assertEqual(list(a), ADIM_ALANLARI)
            self.assertIsInstance(a["girdi"], dict)
            self.assertIsInstance(a["sonuc"], dict)
            self.assertTrue(a["aciklama"])
            self.assertTrue(a["kural_surumu"] is None or isinstance(a["kural_surumu"], int))
        for k in govde["kaynaklar"]:
            self.assertEqual(list(k), KAYNAK_ALANLARI)
            self.assertIn(k["tur"], KAYNAK_TURLERI)
            self.assertTrue(k["adres"] is None or k["adres"].startswith("/"))

    def yok(self, b, nesne: str, kimlik: str, ortak=None) -> None:
        self.hata(404, "kayit-yok", uac.aciklama_getir, b, nesne, kimlik, ortak=ortak)

    def yasak(self, b, nesne: str, kimlik: str) -> None:
        self.hata(403, "yetki-yok", uac.aciklama_getir, b, nesne, kimlik)

    def cumleler(self, govde: dict) -> list:
        return [a["aciklama"] for a in govde["iz"]]

    def bloklar(self, govde: dict) -> list:
        return [a["blok"] for a in govde["iz"]]


class HakedisSatiri(AciklamaTesti):
    def test_ortak_kendi_satirinin_izini_alir(self):
        g = self.acikla(self.ortak, "hakedis-satiri", "HS-001386")
        self.assertEqual(self.bloklar(g), ["olay", "takip-suresi", "kidem", "hak-kazanma", "pay-bolme", "sonuc"])
        self.assertEqual(g["ozet_cumlesi"], "22.068,69 ₺ × %5 = 1.103,43 ₺ hakediş kazandınız.")
        self.assertEqual([a["kural_surumu"] for a in g["iz"]], [None, 1, 1, 1, 1, 1])
        self.assertEqual(g["iz"][-1]["sonuc"], {"hakedis": 1103.43})
        self.assertEqual(
            g["kaynaklar"],
            [
                {"tur": "musteri-odemesi", "kimlik": "IST-0317-19", "surum": None, "baslik": "Öztürk Ayakkabı ödemesi, 15 Kasım 2026 Pazar", "adres": None},
                {"tur": "kural-seti", "kimlik": "cozum-ortagi-1", "surum": 1, "baslik": "Çözüm ortağı kural seti, 1. sürüm", "adres": None},
                {"tur": "hakedis-ayi", "kimlik": "2026-11", "surum": None, "baslik": "Kasım 2026 hakedişi", "adres": "/hakedis/2026-11"},
            ],
        )

    def test_yonetim_ekibi_kaynaklarin_adresini_de_alir(self):
        for b in (self.sahip, self.muhasebe, self.operasyon):
            kaynaklar = self.acikla(b, "hakedis-satiri", "HS-001386")["kaynaklar"]
            self.assertEqual(kaynaklar[1]["adres"], "/yonetim/turler/cozum-ortagi/kurallar/1")
            self.assertEqual(
                [kaynaklar[2]["kimlik"], kaynaklar[2]["adres"]], ["istoc-cozum-05-2026-11", "/hakedis/2026-11?ortak=istoc-cozum-05"]
            )

    def test_baska_ortagin_satiri_ve_olmayan_satir_404_doner(self):
        self.yok(self.baska, "hakedis-satiri", "HS-001386")
        self.yok(self.lider, "hakedis-satiri", "HS-001386")
        self.yok(self.ortak, "hakedis-satiri", "HS-000121")
        self.yok(self.sahip, "hakedis-satiri", "HS-YOK")
        segika = self.depo.hakedis_satirlari("segika")[0]["id"]
        self.yok(self.sahip, "hakedis-satiri", segika)
        self.acikla(Baglam("sahip", proje="segika"), "hakedis-satiri", segika)

    def test_geri_alma_satiri_da_aciklanir(self):
        # Geri alma defterde ayrı bir satırdır. Örnek API bu satırı açıklamaz, sunucu kendi izini verir.
        g = self.acikla(self.ortak, "hakedis-satiri", "HS-001386-GA")
        self.assertEqual(g["ozet_cumlesi"], "Hakedişinizden 1.103,43 ₺ çıkarılır. Eski satır silinmez.")
        self.yok(self.baska, "hakedis-satiri", "HS-001386-GA")


class HakedisAyi(AciklamaTesti):
    def test_ortak_kendi_ayini_alir(self):
        g = self.acikla(self.ortak, "hakedis-ayi", "2026-11")
        self.assertEqual(g["ozet_cumlesi"], "Kasım 2026 ayında 55.171,75 ₺ hakediş kazandınız.")
        self.assertEqual(self.bloklar(g), ["olay", "kota", "satirlar", "geri-alma", "sonuc"])
        self.assertEqual(
            self.cumleler(g),
            [
                "Kasım 2026 ayında toplam 308.961,66 ₺ tahsilat yaptınız.",
                "Bu tahsilatla 4. seviyedesiniz. Oranınız %30 oldu.",
                "Bu ayda 15 hakediş satırı var. Her satırın kendi hesabı vardır.",
                "Geri alınan ödemeler toplamdan 1.103,43 ₺ düşürdü.",
                "Satırların toplamı 55.171,75 ₺ eder. Bu tutar 31 Aralık 2026 Perşembe günü ödenir.",
            ],
        )
        self.assertEqual(g["iz"][1]["girdi"], {"tahsilat": 308961.66})
        self.assertEqual(g["iz"][1]["sonuc"], {"seviye": 3, "oran": 0.3})
        self.assertEqual(g["iz"][3]["sonuc"], {"tutar": -1103.43})
        self.assertEqual([[k["tur"], k["kimlik"], k["adres"]] for k in g["kaynaklar"]], [["kural-seti", "cozum-ortagi-1", None], ["hakedis-ayi", "2026-11", "/hakedis/2026-11"]])

    def test_ortagin_ortak_suzgeci_yok_sayilir(self):
        kendi = self.acikla(self.ortak, "hakedis-ayi", "2026-11")
        self.assertEqual(self.acikla(self.ortak, "hakedis-ayi", "2026-11", "istoc-cozum-01"), kendi)
        self.assertEqual(self.acikla(self.ortak, "hakedis-ayi", "istoc-cozum-01-2026-11"), kendi)
        self.assertNotIn("Zeynep", json.dumps(kendi, ensure_ascii=False))
        baska = self.acikla(self.baska, "hakedis-ayi", "2026-11")
        self.assertNotEqual(baska["ozet_cumlesi"], kendi["ozet_cumlesi"])
        self.assertNotIn("55.171,75", json.dumps(baska, ensure_ascii=False))

    def test_yonetim_ekibi_projenin_ayini_alir(self):
        g = self.acikla(self.sahip, "hakedis-ayi", "2026-11")
        self.assertEqual(self.bloklar(g), ["olay", "nakit", "maas-prim", "geri-alma", "sonuc"])
        self.assertEqual(g["ozet_cumlesi"], "Bu ay ortaklara toplam 529.270,90 ₺ ödenecek.")
        self.assertEqual(g["iz"][0]["aciklama"], "Kasım 2026 ayında müşteriler toplam 3.795.814,68 ₺ ödedi.")
        self.assertEqual(g["iz"][-1]["sonuc"], {"toplam": 529270.9})
        self.assertEqual([k["kimlik"] for k in g["kaynaklar"]], ["genel-1", "2026-11", "istoc-2026-11"])
        self.assertEqual(self.acikla(self.muhasebe, "hakedis-ayi", "2026-11"), g)

    def test_yonetim_ekibi_ortak_suzgeciyle_ortagin_ayini_alir(self):
        g = self.acikla(self.sahip, "hakedis-ayi", "2026-11", "istoc-cozum-05")
        self.assertEqual(g["ozet_cumlesi"], "Seda Özdemir Kasım 2026 ayında 55.171,75 ₺ hakediş kazandı.")
        self.assertEqual(g["iz"][-1]["aciklama"], "Seda Özdemir için satırların toplamı 55.171,75 ₺ eder. Ödeme 31 Aralık 2026 Perşembe günü yapılır.")
        self.assertEqual(g["kaynaklar"][1]["adres"], "/hakedis/2026-11?ortak=istoc-cozum-05")
        # Kimlikteki `ORTAK-AY` biçimi de aynı açıklamayı verir.
        self.assertEqual(self.acikla(self.sahip, "hakedis-ayi", "istoc-cozum-05-2026-11"), g)
        # Başka projenin ortağı süzgeç sayılmaz. Projenin kendi ayı döner.
        proje = self.acikla(self.sahip, "hakedis-ayi", "2026-11")
        self.assertEqual(self.acikla(self.sahip, "hakedis-ayi", "2026-11", "segika-cozum-01"), proje)

    def test_bordro_ve_ucretsiz_kullanim(self):
        g = self.acikla(self.sahip, "hakedis-ayi", "istoc-kadrolu-01-2026-10")
        self.assertEqual(
            self.cumleler(g),
            [
                "Özge Aydın Ekim 2026 ayında 50.000,00 ₺ maaş aldı.",
                "Özge Aydın kotasına göre 30.904,55 ₺ prim kazandı. Prim 31 Ekim 2026 Cumartesi günü ödenir.",
            ],
        )
        self.assertEqual(g["ozet_cumlesi"], "Özge Aydın Ekim 2026 ayında 30.904,55 ₺ prim kazandı.")
        g = self.acikla(Baglam("ortak", "istoc-musteri-03"), "hakedis-ayi", "2026-11")
        self.assertEqual(self.cumleler(g), ["Kasım 2026 ayında 0 ay ücretsiz kullanım kazandınız. Ödül nakit değildir."])
        self.assertEqual(g["ozet_cumlesi"], "Kasım 2026 ayında 0 ay ücretsiz kullanım kazandınız.")

    def test_gecersiz_ay_ve_verisi_olmayan_ay_404_doner(self):
        for b in (self.sahip, self.ortak):
            for kimlik in ("abc", "2026-13", "2026-1"):
                self.yok(b, "hakedis-ayi", kimlik)
        self.yok(self.sahip, "hakedis-ayi", "2027-01")


class Seviye(AciklamaTesti):
    def test_ortak_kendi_seviyesini_alir(self):
        g = self.acikla(self.ortak, "seviye", "2026-11")
        self.assertEqual(g["ozet_cumlesi"], "Kasım 2026 ayında 4. seviyedesiniz. Oranınız %30.")
        self.assertEqual(
            self.cumleler(g),
            [
                "Kasım 2026 ayında toplam 308.961,66 ₺ tahsilat yaptınız.",
                "4. seviyenin eşiği 120.000,00 ₺. Tahsilat bu eşiği geçti.",
                "4. seviyede oranınız %30 olur.",
                "Ulaşılan oran ayın bütün cirosuna uygulanır.",
                "En üst seviyedesiniz.",
            ],
        )
        self.assertEqual(g["iz"][1]["girdi"], {"tahsilat": 308961.66, "esik": 120000})
        # Ortak kendi kodunu kimliğe yazabilir.
        self.assertEqual(self.acikla(self.ortak, "seviye", "istoc-cozum-05-2026-11")["iz"], g["iz"])

    def test_yonetim_ekibi_ortagin_seviyesini_alir(self):
        g = self.acikla(self.sahip, "seviye", "istoc-cozum-01-2026-10")
        self.assertEqual(g["ozet_cumlesi"], "Zeynep Doğan Ekim 2026 ayında 1. seviyede. Oranı %15.")
        self.assertEqual(g["iz"][1]["aciklama"], "1. seviye ilk seviyedir. Bu seviyenin eşiği yoktur.")
        self.assertEqual(g["iz"][-1]["aciklama"], "2. seviyenin eşiği 30.000,00 ₺. Bu eşiğe 7.931,31 ₺ kaldı. O seviyede oran %20 olur.")
        self.assertEqual(g["iz"][-1]["sonuc"], {"kalan": 7931.31, "oran": 0.2})
        self.assertEqual(g["kaynaklar"][1]["adres"], "/hakedis/2026-10?ortak=istoc-cozum-01")
        # Ay kimlikte, ortak sorguda da verilebilir.
        sorgulu = self.acikla(self.sahip, "seviye", "2026-10", "istoc-cozum-01")
        self.assertEqual([sorgulu["kimlik"], sorgulu["iz"]], ["istoc-cozum-01-2026-10", g["iz"]])

    def test_baskasinin_seviyesi_ve_seviyesi_olmayan_kayit_404_doner(self):
        self.yok(self.ortak, "seviye", "istoc-cozum-01-2026-10")
        self.yok(self.ortak, "seviye", "2026-10", "istoc-cozum-01")
        self.yok(self.lider, "seviye", "istoc-cozum-05-2026-11")
        self.yok(self.sahip, "seviye", "segika-cozum-01-2026-11")
        # Yönetim ekibi ortağı söylemezse seviye bulunamaz. Kadrolu uzmanın seviyesi yoktur.
        self.yok(self.sahip, "seviye", "2026-11")
        self.yok(self.sahip, "seviye", "istoc-kadrolu-01-2026-11")
        self.yok(self.sahip, "seviye", "x")


class OdemeTalebi(AciklamaTesti):
    def test_ortak_kendi_odemesini_alir(self):
        g = self.acikla(self.ortak, "odeme", "OT-2026-10-0005")
        self.assertEqual(
            self.cumleler(g),
            [
                "Ekim 2026 ayında 72.826,70 ₺ hakediş kazandınız.",
                "Ekim 2026 ay kapanışı “Açık” durumunda.",
                "Faturanız henüz gelmedi. Fatura gelmeden ödeme onaylanmaz.",
                "Faturaya %20 KDV eklenir. KDV 14.565,34 ₺ olur.",
                "Hesabınıza 87.392,04 ₺ yatar.",
                "Ödeme fatura gelince onaya gider. Ödeme günü 30 Kasım 2026 Pazartesi olarak planlandı.",
            ],
        )
        self.assertEqual(g["iz"][3]["girdi"], {"kdv_haric": 72826.7, "kdv_orani": 0.2})
        self.assertEqual(
            [[k["tur"], k["kimlik"], k["adres"]] for k in g["kaynaklar"]],
            [
                ["odeme-talebi", "OT-2026-10-0005", "/odemeler"],
                ["hakedis-ayi", "2026-10", "/hakedis/2026-10"],
                ["vergi-profili", "fatura", "/profil"],
                ["ay-kapanisi", "istoc-2026-10", None],
            ],
        )

    def test_yonetim_ekibi_iki_nesne_adiyla_da_alir(self):
        g = self.acikla(self.sahip, "odeme-talebi", "OT-2026-10-0005")
        self.assertEqual(g["iz"][0]["aciklama"], "Seda Özdemir Ekim 2026 ayında 72.826,70 ₺ hakediş kazandı.")
        self.assertEqual(g["iz"][2]["aciklama"], "Seda Özdemir henüz faturasını yüklemedi. Fatura gelmeden ödeme onaylanmaz.")
        self.assertEqual(
            [k["adres"] for k in g["kaynaklar"]],
            ["/yonetim/odemeler", "/hakedis/2026-10?ortak=istoc-cozum-05", "/yonetim/vergi", "/yonetim/ay-kapanisi/2026-10"],
        )
        odeme = self.acikla(self.muhasebe, "odeme", "OT-2026-10-0005")
        self.assertEqual([odeme["nesne"], odeme["iz"]], ["odeme", g["iz"]])

    def test_odeme_talebi_adi_ortaga_kapalidir(self):
        for b in (self.ortak, self.lider):
            self.yasak(b, "odeme-talebi", "OT-2026-10-0005")

    def test_baska_ortagin_talebi_404_doner(self):
        self.yok(self.baska, "odeme", "OT-2026-10-0005")
        self.yok(self.lider, "odeme", "OT-2026-10-0005")
        self.yok(self.ortak, "odeme", "OT-2026-10-0001")
        self.yok(self.sahip, "odeme", "OT-YOK")
        segika = self.depo.odeme_talepleri("segika")[-1]["no"]
        self.yok(self.sahip, "odeme-talebi", segika)

    def test_onaylanan_ve_odenen_talep_guncel_durumu_soyler(self):
        talep = next(t for t in self.depo.odeme_talepleri("istoc") if t["no"] == "OT-2026-10-0005")
        self.depo.odeme_talebi_yaz({**talep, "durum": "onaylandi", "belge_durumu": "geldi"})
        g = self.acikla(self.ortak, "odeme", "OT-2026-10-0005")
        self.assertIn("Faturanız geldi.", self.cumleler(g))
        self.assertEqual(g["ozet_cumlesi"], "Muhasebe ekibi ödemeyi onayladı. Ödeme 30 Kasım 2026 Pazartesi günü yapılır.")
        self.depo.odeme_talebi_yaz({**talep, "durum": "odendi", "belge_durumu": "geldi"})
        g = self.acikla(self.sahip, "odeme", "OT-2026-10-0005")
        self.assertEqual(g["ozet_cumlesi"], "Ödeme 30 Kasım 2026 Pazartesi günü yapıldı.")
        self.assertEqual(g["iz"][-1]["sonuc"], {"durum": "odendi"})
        # Bekletme yönetimin iç durumudur. Açıklama talebi onay bekliyor sayar.
        self.depo.odeme_talebi_yaz({**talep, "durum": "bekletildi", "belge_durumu": "geldi"})
        for b in (self.sahip, self.ortak):
            g = self.acikla(b, "odeme", "OT-2026-10-0005")
            self.assertEqual(g["iz"][-1]["sonuc"], {"durum": "bekliyor"})
            self.assertEqual(g["ozet_cumlesi"], "Ödeme muhasebe ekibinin onayını bekliyor. Ödeme günü 30 Kasım 2026 Pazartesi olarak planlandı.")


class YonetimKayitlari(AciklamaTesti):
    def test_karlilik_satiri(self):
        g = self.acikla(self.sahip, "karlilik-satiri", "toplam")
        self.assertEqual(
            self.cumleler(g),
            [
                "Bütün ortaklar 350 müşteri getirdi.",
                "Bu müşteriler toplam 64.065.407,07 ₺ ödedi.",
                "Bu ortaklara toplam 21.181.280,35 ₺ ödendi. Hakediş, maaş, prim ve ücretsiz kullanım bu tutara girer.",
                "Ödenen tutar ciroden çıkınca şirkete 42.884.126,72 ₺ kaldı.",
            ],
        )
        self.assertEqual([k["kimlik"] for k in g["kaynaklar"]], ["istoc-toplam"])
        g = self.acikla(self.muhasebe, "karlilik-satiri", "cozum-ortagi")
        self.assertEqual(g["ozet_cumlesi"], "Ödenen tutar ciroden çıkınca şirkete 12.635.868,65 ₺ kaldı.")
        self.assertTrue(g["iz"][0]["aciklama"].startswith("“Çözüm ortağı” türündeki ortaklar "))
        self.assertEqual([k["kimlik"] for k in g["kaynaklar"]], ["istoc-cozum-ortagi", "cozum-ortagi-1"])
        self.yok(self.sahip, "karlilik-satiri", "yok")

    def test_ay_kapanisi(self):
        g = self.acikla(self.sahip, "ay-kapanisi", "2026-11")
        self.assertEqual(self.bloklar(g), ["nakit", "maas-prim", "durum", "engel", "sonuc"])
        self.assertEqual(g["ozet_cumlesi"], "Kasım 2026 ayı henüz bitmedi. Ay 30 Kasım 2026 Pazartesi günü biter.")
        self.assertEqual(g["iz"][2]["aciklama"], "Kapanış şu an “Açık” durumunda.")
        self.assertEqual(g["iz"][-1]["sonuc"], {"toplam_hakedis": 530374.33, "ortak_sayisi": 24})
        g = self.acikla(self.operasyon, "ay-kapanisi", "2026-10")
        self.assertEqual(self.bloklar(g), ["nakit", "maas-prim", "durum", "sonuc"])
        self.assertEqual(g["ozet_cumlesi"], "Bu ay 28 ortağa toplam 862.976,37 ₺ ödenecek.")
        self.assertEqual([k["kimlik"] for k in g["kaynaklar"]], ["istoc-2026-10", "2026-10", "genel-1"])
        for kimlik in ("abc", "2023-01"):
            self.yok(self.sahip, "ay-kapanisi", kimlik)

    def test_ay_kapanisi_on_kapanistaki_duzeltmeyi_soyler(self):
        uo.kapanisi_baslat(self.depo, self.sahip, "2026-10")
        g = self.acikla(self.sahip, "ay-kapanisi", "2026-10")
        self.assertEqual(self.bloklar(g), ["nakit", "maas-prim", "duzeltme", "durum", "sonuc"])
        self.assertRegex(g["iz"][2]["aciklama"], r"^Ön kapanıştaki düzeltmeler (toplamdan .+ düşürdü|toplama .+ ekledi)\.$")
        self.assertEqual(g["iz"][3]["aciklama"], "Kapanış şu an “Ön kapanış” durumunda.")

    def test_karar(self):
        g = self.acikla(self.sahip, "karar", "K-0002")
        self.assertEqual(self.bloklar(g), ["olay", "kural", "etki", "sonuc"])
        self.assertEqual(g["ozet_cumlesi"], "Taslak kural onayınız olmadan yürürlüğe girmez.")
        self.assertEqual(g["iz"][1]["kural_surumu"], 1)
        self.assertEqual(g["iz"][2]["aciklama"], "Bu taslakla şirket 2.067.162,77 ₺ daha az ödeme yapardı.")
        self.assertEqual(g["iz"][-1]["aciklama"], "Bu kararı siz verirsiniz. Onay iki adımda verilir.")
        self.assertEqual(g["kaynaklar"], [{"tur": "karar", "kimlik": "K-0002", "surum": None, "baslik": "Kadrolu uzman prim oranını belirleyin", "adres": "/yonetim/senaryolar/S-0001"}])
        # Muhasebe kararı görür ama veremez.
        self.assertEqual(self.acikla(self.muhasebe, "karar", "K-0002")["iz"][-1]["aciklama"], "Bu kararı Sahip verir.")

    def test_kapanis_karari_ve_gorunmeyen_odeme_karari(self):
        g = self.acikla(self.sahip, "karar", "K-AK-2026-10")
        self.assertEqual(self.bloklar(g), ["olay", "kural", "etki", "son-gun", "sonuc"])
        self.assertEqual(g["iz"][3]["aciklama"], "Kararın son günü 5 Kasım 2026 Perşembe idi. Bu gün geçti.")
        self.assertEqual(g["iz"][3]["sonuc"], {"son_tarih": "2026-11-05", "gecikti": True})
        self.assertEqual(g["iz"][-1]["aciklama"], "Bu karar ay kapanışı ekranında verilir.")
        # Ödeme kararı, o ayın talepleri açılınca görünür.
        self.yok(self.sahip, "karar", "K-0001")
        uo.kapanisi_baslat(self.depo, self.sahip, "2026-10")
        uo.kapanisi_ilerlet(self.depo, self.sahip, "2026-10", {"islem": "kapat"})
        uo.kapanisi_ilerlet(self.depo, self.sahip, "2026-10", {"islem": "odeme_talebi_ac"})
        g = self.acikla(self.sahip, "karar", "K-0001")
        self.assertIn("Ortaklara KDV hariç toplam ", g["iz"][2]["aciklama"])
        self.yok(self.sahip, "karar", "K-AK-2026-10")
        self.yok(self.sahip, "karar", "K-9999")

    def test_ortak_kaydi(self):
        g = self.acikla(self.sahip, "ortak", "istoc-cozum-05")
        self.assertEqual(g["ozet_cumlesi"], "Seda Özdemir şimdiye kadar toplam 1.354.135,30 ₺ hakediş kazandı.")
        self.assertEqual(g["iz"][0]["aciklama"], "Seda Özdemir “Çözüm ortağı” türünde bir çözüm ortağıdır.")
        self.assertEqual([g["iz"][0]["blok"], g["iz"][0]["kural_surumu"]], ["tur", 1])
        self.assertEqual(set(self.bloklar(g)[1:]), {"performans"})
        self.assertIn("28 müşteriyle çalıştı.", self.cumleler(g))
        self.assertEqual([k["adres"] for k in g["kaynaklar"]], ["/yonetim/ortaklar/istoc-cozum-05", "/yonetim/turler/cozum-ortagi/kurallar/1"])
        self.yok(self.sahip, "ortak", "segika-cozum-01")
        self.yok(self.sahip, "ortak", "yok")

    def test_senaryo(self):
        g = self.acikla(self.sahip, "senaryo", "S-0001")
        self.assertEqual(self.bloklar(g), ["senaryo", "eski-kural", "yeni-kural", "sonuc", "benzetim"])
        self.assertEqual(g["ozet_cumlesi"], "Bu taslakla Mayıs 2024 ile Kasım 2026 arasında kadrolu uzmanlara 2.067.162,77 ₺ daha az prim ödenirdi.")
        self.assertEqual(g["iz"][2]["kural_surumu"], 2)
        self.assertEqual(g["iz"][-1]["aciklama"], "Bu bir benzetimdir. Kimseye ödeme yapılmadı.")
        self.assertEqual([[k["kimlik"], k["surum"]] for k in g["kaynaklar"]], [["kadrolu-uzman-2", 2]])
        # S-0002 öteki projenin senaryosudur.
        self.yok(self.sahip, "senaryo", "S-0002")
        self.acikla(Baglam("sahip", proje="segika"), "senaryo", "S-0002")

    def test_yonetim_turleri_ortaga_ve_ag_liderine_kapalidir(self):
        for nesne in sorted(uac.PERSONEL_NESNELERI):
            for b in (self.ortak, self.lider):
                self.yasak(b, nesne, ORNEK_KIMLIKLER[nesne])
                # Kimlik yanlış olsa da cevap aynıdır. Böylece kaydın varlığı sızmaz.
                self.yasak(b, nesne, "yok")


class OrtaginKayitlari(AciklamaTesti):
    def test_musteri(self):
        g = self.acikla(self.ortak, "musteri", "IST-0036")
        self.assertEqual(
            self.cumleler(g),
            [
                "Koç Oto Yedek 3 Mart 2025 Pazartesi günü müşteri oldu.",
                "Satışı siz kapattınız.",
                "Müşteri bugüne kadar 308.961,66 ₺ ödedi.",
                "Bu müşteriden toplam 77.240,43 ₺ hakediş kazandınız.",
                "Müşteri ayrıldı.",
            ],
        )
        self.assertEqual(g["ozet_cumlesi"], "Müşteri bugüne kadar 308.961,66 ₺ ödedi.")
        self.assertEqual(set(self.bloklar(g)), {"musteri"})
        self.assertEqual(g["kaynaklar"], [{"tur": "musteri", "kimlik": "IST-0036", "surum": None, "baslik": "Koç Oto Yedek kaydı", "adres": "/musteriler/IST-0036"}])
        personel = self.acikla(self.sahip, "musteri", "IST-0036")
        self.assertEqual(personel["iz"][1]["aciklama"], "Satışı Seda Özdemir kapattı.")
        self.assertTrue(personel["iz"][3]["aciklama"].endswith(" hakediş doğdu."))

    def test_baska_ortagin_musterisi_404_doner_ve_adi_sizmaz(self):
        self.yok(self.baska, "musteri", "IST-0036")
        self.yok(self.lider, "musteri", "IST-0036")
        self.yok(self.ortak, "musteri", "IST-0001")
        self.yok(self.sahip, "musteri", "YOK-1")
        self.yok(self.sahip, "musteri", self.depo.musteriler("segika")[0]["kod"])
        # Ortak, tanıştırdığı müşteride satışı kapatan başka ortağın adını görmez.
        tanistirilan = next(m for m in self.depo.musteriler("istoc") if m.get("tanistiran_kodu") == "istoc-elci-01" and m["kapatan_kodu"] != "istoc-elci-01")
        g = self.acikla(Baglam("ortak", "istoc-elci-01"), "musteri", tanistirilan["kod"])
        self.assertIn("Satışı başka bir çözüm ortağı kapattı.", self.cumleler(g))
        self.assertIn("Müşteriyi siz tanıştırdınız.", self.cumleler(g))
        kapatan_adi = next(o["ad"] for o in self.depo.ortaklar("istoc") if o["kod"] == tanistirilan["kapatan_kodu"])
        self.assertNotIn(kapatan_adi, json.dumps(g, ensure_ascii=False))

    def test_vergi_profili(self):
        g = self.acikla(self.ortak, "vergi-profili", "fatura")
        self.assertEqual(
            self.cumleler(g),
            [
                "Bu profil şu yasal biçim içindir: Şirket.",
                "Bu profildeki ortak her ödeme için fatura keser.",
                "Belgeye %20 KDV eklenir.",
                "Bu profilde stopaj kesilmez.",
                "Oranlar örnektir. Mali müşavir oranları onaylamalıdır.",
                "Ortak her ay hakediş için fatura keser.",
            ],
        )
        self.assertEqual(g["kaynaklar"][0]["adres"], "/profil")
        personel = self.acikla(self.sahip, "vergi-profili", "fatura")
        self.assertEqual(self.bloklar(personel)[-2], "ortak-sayisi")
        self.assertRegex(personel["iz"][-2]["aciklama"], r"^Bu projede \d+ ortak bu profili kullanıyor\.$")
        self.assertEqual(personel["kaynaklar"][0]["adres"], "/yonetim/vergi")
        # Ortak yalnız kendi profilini görür.
        baska_profil = next(p["kod"] for p in self.depo.vergi_profilleri() if p["kod"] != "fatura")
        self.yok(self.ortak, "vergi-profili", baska_profil)
        self.acikla(self.sahip, "vergi-profili", baska_profil)
        self.yok(self.sahip, "vergi-profili", "yok")

    def test_belge_eslesmesi(self):
        g = self.acikla(self.ortak, "belge-eslesmesi", "BL-2026-10-0005")
        self.assertEqual(
            self.cumleler(g),
            [
                "Ekim 2026 ayı için 72.826,70 ₺ tutarında ödeme talebiniz var.",
                "Vergi profilinize göre bu ödeme için fatura gerekir.",
                "Belgede KDV hariç tutar 72.826,70 ₺ olmalı. Belgenin toplamı 87.392,04 ₺ olmalı.",
                "Belge henüz yüklenmedi.",
                "Belge gelmeden eşleşme başlamaz. Son gün 30 Kasım 2026 Pazartesi.",
            ],
        )
        self.assertEqual([k["adres"] for k in g["kaynaklar"]], ["/odemeler", "/profil"])
        personel = self.acikla(self.muhasebe, "belge-eslesmesi", "BL-2026-10-0005")
        self.assertEqual(personel["iz"][0]["aciklama"], "Seda Özdemir için Ekim 2026 ayında 72.826,70 ₺ tutarında ödeme talebi var.")
        self.assertEqual([k["adres"] for k in personel["kaynaklar"]], ["/yonetim/odemeler", "/yonetim/vergi"])
        self.yok(self.baska, "belge-eslesmesi", "BL-2026-10-0005")
        self.yok(self.lider, "belge-eslesmesi", "BL-2026-10-0005")
        self.yok(self.ortak, "belge-eslesmesi", "BL-2026-10-0001")
        self.yok(self.sahip, "belge-eslesmesi", "BL-YOK")

    def test_belge_yuklenince_eslesme_baslar(self):
        self.depo.belge_dosyasi_yaz("OT-2026-10-0005", {"ad": "fatura.pdf", "tur": "application/pdf", "boyut": 10, "yuklenme_tarihi": "2026-11-18"})
        g = self.acikla(self.ortak, "belge-eslesmesi", "BL-2026-10-0005")
        self.assertEqual(g["iz"][3]["aciklama"], "“fatura.pdf” dosyası 18 Kasım 2026 Çarşamba günü yüklendi.")
        self.assertEqual(g["ozet_cumlesi"], "Muhasebe ekibi belgeyi ödeme talebiyle karşılaştırıyor.")

    def test_huni_adimi(self):
        g = self.acikla(self.sahip, "huni-adimi", "kayit")
        self.assertEqual(
            self.cumleler(g),
            [
                "Kayıt, bağlantıyla gelip kayıt olan kişidir. Buna tanıştırma da denir.",
                "36 bağlantıdan 103 kişi bu adıma ulaştı.",
                "Önceki adım (tıklama) ölçülmüyor. Bu yüzden kayıp hesaplanmaz.",
                "Bu adımda 103 kişi var.",
            ],
        )
        self.assertEqual(g["kaynaklar"], [{"tur": "baglanti", "kimlik": "huni", "surum": None, "baslik": "Bağlantı hunisi", "adres": "/baglantilar"}])
        # Ortak yalnız kendi bağlantısının hunisini görür.
        kendi = self.acikla(self.ortak, "huni-adimi", "musteri")
        self.assertEqual(kendi["iz"][1]["aciklama"], "1 bağlantıdan 0 kişi bu adıma ulaştı.")
        self.assertEqual(kendi["iz"][2]["aciklama"], "Önceki adımda 0 kişi vardı. Hepsi bu adıma geçti.")
        self.assertEqual(kendi["iz"][2]["sonuc"], {"kayip": 0, "gecis_orani": None})
        # Ölçülmeyen adım ve tanınmayan adım açıklanmaz.
        for b in (self.sahip, self.ortak):
            self.yok(b, "huni-adimi", "tiklama")
            self.yok(b, "huni-adimi", "x")

    def test_ag_payi(self):
        g = self.acikla(self.ortak, "ag-payi", "istoc-cozum-05")
        self.assertEqual(
            self.cumleler(g),
            [
                "Kasım 2026 ayında 56.275,18 ₺ hakediş kazandınız.",
                "Bütün aylarda toplam 1.354.135,30 ₺ kazandınız.",
                "“Çözüm ortağı” kural setinde ağ payı kuralı yok.",
                "Bu yüzden hakedişinizden üst ortaklara pay ayrılmaz.",
            ],
        )
        self.assertEqual(g["ozet_cumlesi"], "“Çözüm ortağı” kural setinde ağ payı kuralı yok. Bu yüzden hakedişinizden üst ortaklara pay ayrılmaz.")
        self.assertEqual([[k["baslik"], k["adres"]] for k in g["kaynaklar"]][1], ["Sizin ağ kaydınız", "/ag"])
        personel = self.acikla(self.sahip, "ag-payi", "istoc-cozum-05")
        self.assertEqual(personel["iz"][-1]["aciklama"], "Bu yüzden bu kişinin hakedişinden üst ortaklara pay ayrılmaz.")
        self.assertEqual([[k["baslik"], k["adres"]] for k in personel["kaynaklar"]][1], ["Seda Özdemir ağ kaydı", "/ag/istoc-cozum-05"])

    def test_ag_payi_yalniz_gorunen_agi_aciklar(self):
        # Ağ lideri alt ağındaki kişiyi açar. Ağında olmayan kişiyi açamaz.
        g = self.acikla(self.lider, "ag-payi", "istoc-elci-01")
        self.assertEqual(g["iz"][0]["aciklama"], "Oğuz Aydın Kasım 2026 ayında 45.792,48 ₺ hakediş kazandı.")
        self.assertEqual(g["iz"][-1]["aciklama"], "Bu yüzden bu kişi size ağ payı kazandırmaz.")
        self.yok(self.lider, "ag-payi", "istoc-cozum-05")
        self.yok(self.ortak, "ag-payi", "istoc-cozum-03")
        self.yok(self.ortak, "ag-payi", "istoc-cozum-01")
        self.yok(self.baska, "ag-payi", "istoc-cozum-05")
        self.yok(self.sahip, "ag-payi", "segika-cozum-01")
        self.yok(self.sahip, "ag-payi", "yok")


class GenelKurallar(AciklamaTesti):
    def test_her_tur_yonetim_ekibinin_uc_rolune_sozlesmeye_uyan_govde_verir(self):
        self.assertEqual(set(ORNEK_KIMLIKLER), set(uac.ACIKLAMA_NESNELERI))
        for nesne, kimlik in ORNEK_KIMLIKLER.items():
            for b in (self.sahip, self.muhasebe, self.operasyon):
                govde = self.acikla(b, nesne, kimlik)
                self.assertEqual(govde["nesne"], nesne)
                json.dumps(govde)

    def test_aciklamasi_olmayan_tur_404_doner(self):
        for nesne in ("yok", "kapanis-adimi", "rapor", "profil", "baglanti", "hakedis-aylari", "", None):
            for b in (self.sahip, self.ortak):
                self.yok(b, nesne, "2026-10")

    def test_ortak_kodu_olmayan_ortak_hesabi_403_alir(self):
        kodsuz = Baglam("ortak", "x")
        kodsuz.ortak_kodu = None
        for nesne, kimlik in ORNEK_KIMLIKLER.items():
            self.yasak(kodsuz, nesne, kimlik)
        self.yok(kodsuz, "yok", "1")

    def test_bozuk_kimlik_hata_firlatmaz_yalniz_404_ya_da_403_doner(self):
        kimlikler = ["", " ", "-", "--", "x", "2026-11", "2026-13", "0000-00", "istoc-cozum-05", "-2026-11", "a-2026-11", "HS-", "OT-", "BL-", "K-", "S-", "%", "ş", "9" * 40, "null", "toplam"]
        for nesne in sorted(uac.ACIKLAMA_NESNELERI):
            for b in (self.sahip, self.muhasebe, self.operasyon, self.lider, self.ortak, self.baska):
                for kimlik in kimlikler:
                    for ortak in (None, "", "yok", "istoc-cozum-01", "segika-cozum-01"):
                        try:
                            durum, govde = uac.aciklama_getir(self.depo, b, nesne, kimlik, ortak=ortak)
                        except Hata as h:
                            self.assertIn(h.durum, (403, 404), f"{b.rol} {nesne} {kimlik!r}")
                            continue
                        self.assertEqual(durum, 200)
                        self.bicim(govde, nesne)

    def test_takvimde_olmayan_yil_hata_firlatmaz(self):
        # 0000 ve 9999 gibi yıllarda gün hesabı yapılamaz. Böyle bir ay geçersiz sayılır, uç 404 döner.
        from sales_partner_core.hakedis import sayi, uclar_hakedis, uclar_rapor

        kimlikler = ["0000-01", "0001-01", "1899-12", "3000-01", "9998-12", "9999-12", "istoc-cozum-05-0000-01", "istoc-kadrolu-01-9999-12", "0000", "9999"]
        for kimlik in kimlikler[:6]:
            self.assertFalse(sayi.ay_gecerli(kimlik), kimlik)
        for kimlik in ("1900-01", "2024-05", "2026-11", "2999-12"):
            self.assertTrue(sayi.ay_gecerli(kimlik), kimlik)
        ortaklar = (self.sahip, self.muhasebe, self.lider, self.ortak, Baglam("ortak", "istoc-kadrolu-01"), Baglam("ortak", "istoc-musteri-03"))
        for is_, nesneler in ((uac.aciklama_getir, uac.ACIKLAMA_NESNELERI), (uclar_rapor.rapor_getir, uclar_rapor.RAPOR_NESNELERI)):
            for nesne in sorted(nesneler):
                for b in ortaklar:
                    for kimlik in kimlikler:
                        for ortak in (None, "istoc-cozum-05", "istoc-kadrolu-01"):
                            try:
                                durum, _ = is_(self.depo, b, nesne, kimlik, ortak=ortak)
                            except Hata as h:
                                self.assertIn(h.durum, (403, 404), f"{b.rol} {nesne} {kimlik}")
                                continue
                            self.assertEqual(durum, 200)
        for kimlik in ("0000-01", "9999-12"):
            self.yok(self.ortak, "hakedis-ayi", kimlik)
            self.yok(self.sahip, "hakedis-ayi", kimlik, "istoc-cozum-05")
            self.hata(404, "kayit-yok", uclar_rapor.rapor_getir, self.ortak, "hakedis-ayi", kimlik)
            self.hata(400, "ay-gecersiz", uclar_hakedis.ay_getir, self.ortak, ay=kimlik)

    def test_ortagin_hicbir_aciklamasinda_baska_ortagin_adi_ya_da_kodu_gecmez(self):
        ortaklar = self.depo.ortaklar("istoc")
        baskalari = [o for o in ortaklar if o["kod"] != "istoc-cozum-05"]
        kimlikler = {
            "hakedis-satiri": [s["id"] for s in self.depo.hakedis_satirlari("istoc", "istoc-cozum-05", "2026-10")][:5],
            "hakedis-ayi": ["2026-11", "2026-10", "istoc-cozum-01-2026-10"],
            "seviye": ["2026-11", "2026-10"],
            "odeme": ["OT-2026-10-0005"],
            "vergi-profili": ["fatura"],
            "belge-eslesmesi": ["BL-2026-10-0005"],
            "huni-adimi": ["kayit", "musteri", "tahsilat"],
            "ag-payi": ["istoc-cozum-05"],
        }
        sayi = 0
        for nesne, liste in kimlikler.items():
            for kimlik in liste:
                # Hakediş ayında ortağın gönderdiği süzgeç yok sayılır. Açıklama yine kendi ayıdır.
                suzgec = "istoc-cozum-01" if nesne == "hakedis-ayi" and len(kimlik) == 7 else None
                metin = json.dumps(self.acikla(self.ortak, nesne, kimlik, suzgec), ensure_ascii=False)
                sayi += 1
                for o in baskalari:
                    self.assertNotIn(o["kod"], metin, f"{nesne}/{kimlik}")
                # Satır izinde müşteriyi tanıştıranın adı geçer. Bu ad satırın kendi kaydındadır.
                if nesne != "hakedis-satiri":
                    for o in baskalari:
                        self.assertNotIn(o["ad"], metin, f"{nesne}/{kimlik}")
        self.assertGreaterEqual(sayi, 15)

    def test_baska_projenin_kaydi_yonetim_ekibine_de_kapalidir(self):
        segika_sahibi = Baglam("sahip", proje="segika")
        talep = self.depo.odeme_talepleri("segika")[-1]
        kayitlar = [
            ("hakedis-satiri", self.depo.hakedis_satirlari("segika")[0]["id"]),
            ("odeme", talep["no"]),
            ("odeme-talebi", talep["no"]),
            ("musteri", self.depo.musteriler("segika")[0]["kod"]),
            ("ortak", "segika-cozum-01"),
            ("ag-payi", "segika-cozum-01"),
            ("senaryo", "S-0002"),
            ("seviye", "segika-cozum-01-2026-10"),
        ]
        for nesne, kimlik in kayitlar:
            self.yok(self.sahip, nesne, kimlik)
            self.yok(self.muhasebe, nesne, kimlik)
        acilan = 0
        for nesne, kimlik in kayitlar:
            try:
                self.acikla(segika_sahibi, nesne, kimlik)
                acilan += 1
            except Hata:
                pass
        self.assertGreaterEqual(acilan, 6)

    def test_bos_projede_hata_vermez(self):
        bos = Baglam("sahip", proje="bos-proje")
        for nesne, kimlik in ORNEK_KIMLIKLER.items():
            try:
                durum, govde = uac.aciklama_getir(self.depo, bos, nesne, kimlik)
            except Hata as h:
                self.assertEqual(h.durum, 404, nesne)
                continue
            self.bicim(govde, nesne)

    def test_uc_veri_degistirmez(self):
        once = json.dumps([self.depo.odeme_talepleri(), self.depo.ay_kapanislari("istoc"), self.depo.senaryolar()], ensure_ascii=False)
        for nesne, kimlik in ORNEK_KIMLIKLER.items():
            self.acikla(self.sahip, nesne, kimlik)
        sonra = json.dumps([self.depo.odeme_talepleri(), self.depo.ay_kapanislari("istoc"), self.depo.senaryolar()], ensure_ascii=False)
        self.assertEqual(once, sonra)

    def test_cumlelerde_eksi_isaretli_tutar_yoktur(self):
        for b, nesne, kimlik in ((self.ortak, "hakedis-ayi", "2026-11"), (self.sahip, "hakedis-ayi", "2026-11")):
            for cumle in self.cumleler(self.acikla(b, nesne, kimlik)):
                self.assertIsNone(re.search(r"-\d", cumle), cumle)


if __name__ == "__main__":
    unittest.main()
