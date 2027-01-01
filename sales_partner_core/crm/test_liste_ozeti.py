"""Kabul cümlesi: Filtre penceresi her seçeneğin yanında, o seçilince gelecek kayıt sayısını yazar."""

import unittest

from sales_partner_core.crm.liste_ozeti import ozetle, sayi_dilimleri
from sales_partner_core.crm.liste_suzgeci import DONEMLER, kosul_oku, uyar

BUGUN = "2026-12-25"
ALANLAR = {
    a["alan"]: a
    for a in (
        {"alan": "kurum", "ad": "Kurum", "tur": "metin", "secenekler": []},
        {"alan": "asama", "ad": "Aşama", "tur": "secim", "secenekler": [{"kod": k, "ad": k} for k in ("yeni", "teklif", "kayip")]},
        {"alan": "tutar", "ad": "Tutar", "tur": "tutar", "secenekler": []},
        {"alan": "gun", "ad": "Gün", "tur": "tarih", "secenekler": []},
        {"alan": "acik", "ad": "Açık mı?", "tur": "evet-hayir", "secenekler": []},
    )
}


def satir(kurum, asama, tutar, gun, acik) -> dict:
    return {"kurum": kurum, "asama": asama, "tutar": tutar, "gun": gun, "acik": acik}


SATIRLAR = [
    satir("Akın", "yeni", 1000, "2026-12-25", True),
    satir("AKIN", "teklif", 30000, "2026-12-21", False),
    satir("Ege", "teklif", 60000, "2026-11-30", True),
    satir(None, "yeni", None, None, None),
]


def ozet(kurallar=(), bag="ve") -> dict:
    import json

    kosul = kosul_oku(json.dumps({"bag": bag, "kurallar": list(kurallar)}), ALANLAR) if kurallar else None
    sonuc = ozetle(ALANLAR, SATIRLAR, kosul, BUGUN)
    return {"toplam": sonuc["toplam"], **{a["alan"]: a for a in sonuc["alanlar"]}}


def sayilar(alan: dict) -> dict:
    return {d["kod"]: d["sayi"] for d in alan["degerler"]}


class ListeOzetiTesti(unittest.TestCase):
    def test_metin_once_alti_sonra_iki_yuz_ve_arama(self):
        alanlar = {ad: {"alan": ad, "tur": "metin"} for ad in ("kurum_adi", "unvan")}
        satirlar = [dict.fromkeys(alanlar, ad) for ad in ["Zeta", "ZETA", *(f"Firma {i:03}" for i in range(210))]]
        ilk = ozetle(alanlar, satirlar, None, BUGUN)["alanlar"][0]
        self.assertEqual(ilk["degerler"][0], {"kod": "Zeta", "sayi": 2})
        self.assertEqual((len(ilk["degerler"]), ilk["gizli"]), (6, 205))
        tum, diger = ozetle(alanlar, satirlar, None, BUGUN, "kurum_adi")["alanlar"]
        self.assertEqual((len(tum["degerler"]), tum["gizli"]), (200, 11))
        self.assertEqual(diger["gizli"], 205)
        kosul = kosul_oku('{"bag":"ve","kurallar":[{"alan":"kurum_adi","islem":"icerir","deger":"209"}]}', alanlar)
        bulunan = ozetle(alanlar, satirlar, kosul, BUGUN, "kurum_adi")["alanlar"][0]
        self.assertEqual(sayilar(bulunan), {"Firma 209": 1})
        self.assertEqual(bulunan["gizli"], 0)
        secim = kosul_oku('{"bag":"ve","kurallar":[{"alan":"kurum_adi","islem":"esit","deger":"Firma 209"}]}', alanlar)
        acilis = ozetle(alanlar, satirlar, secim, BUGUN)["alanlar"][0]
        self.assertEqual(len(acilis["degerler"]), 6)
        self.assertIn("Firma 209", sayilar(acilis))

    def test_telefon_yazimlari_tek_secenektir_ve_filtre_ayni_sayiyi_getirir(self):
        alanlar = {"telefon": {"alan": "telefon", "tur": "metin"}}
        yazimlar = ("+90 (555) 000 01 02", "05550000102", "5550000102", "0555/000 01 02", "yok", "gizli")
        satirlar = [{"telefon": x} for x in yazimlar]
        sonuc = ozetle(alanlar, satirlar, None, BUGUN)
        self.assertEqual(sayilar(sonuc["alanlar"][0]), {"+90 (555) 000 01 02": 4, "yok": 1, "gizli": 1})
        for islem, adet in (("esit", 4), ("esit-degil", 2)):
            kosul = kosul_oku('{"bag":"ve","kurallar":[{"alan":"telefon","islem":"' + islem + '","deger":"05550000102"}]}', alanlar)
            self.assertEqual(ozetle(alanlar, satirlar, kosul, BUGUN)["toplam"], adet)

    def test_ulke_kodunu_korur_ve_yalniz_ayni_telefonun_kodlarini_secer(self):
        import json

        alanlar = {"telefon": {"alan": "telefon", "tur": "metin"}}
        norvec = ["+47 22 12 34 56", "0047 22 12 34 56"]
        turkiye = ["+90 472 212 34 56", "0090 4722123456", "04722123456", "4722123456"]
        satirlar = [{"kod": i, "telefon": no} for i, no in enumerate(norvec + turkiye)]
        ozet = ozetle(alanlar, satirlar, None, BUGUN)["alanlar"][0]
        self.assertEqual(sayilar(ozet), {norvec[0]: 2, turkiye[0]: 4})
        for no in norvec + turkiye:
            for islem in ("esit", "esit-degil"):
                kural = {"alan": "telefon", "islem": islem, "deger": no}
                kosul = kosul_oku(json.dumps({"bag": "ve", "kurallar": [kural]}), alanlar)
                beklenen = [0, 1] if (no in norvec) == (islem == "esit") else [2, 3, 4, 5]
                self.assertEqual([s["kod"] for s in satirlar if uyar(kosul, s, BUGUN)], beklenen)
                self.assertEqual(ozetle(alanlar, satirlar, kosul, BUGUN)["toplam"], len(beklenen))

    def test_telefon_dis_bosluklari_ozet_ve_filtrede_ayni_islenir(self):
        alanlar = {"telefon": {"alan": "telefon", "tur": "metin"}}
        satirlar = [{"telefon": " 05550000102 "}, {"telefon": "05550000102"}]
        kosul = kosul_oku('{"bag":"ve","kurallar":[{"alan":"telefon","islem":"esit","deger":"05550000102"}]}', alanlar)
        sonuc = ozetle(alanlar, satirlar, kosul, BUGUN)
        self.assertEqual(sayilar(sonuc["alanlar"][0]), {"05550000102": 2})
        self.assertEqual(sonuc["toplam"], 2)

    def test_sonraki_metin_sayfasi_ilk_iki_yuzden_sonra_baslar(self):
        alanlar = {"ad": {"alan": "ad", "tur": "metin"}}
        satirlar = [{"ad": f"Firma {i}"} for i in range(205)]
        sonuc = ozetle(alanlar, satirlar, None, BUGUN, "ad", 200)
        self.assertEqual(sonuc["toplam"], 205)
        self.assertEqual(sayilar(sonuc["alanlar"][0]), {f"Firma {i}": 1 for i in range(200, 205)})
        self.assertEqual(sonuc["alanlar"][0]["gizli"], 0)

    def test_filtresiz_butun_kayitlari_sayar(self):
        o = ozet()
        self.assertEqual(o["toplam"], 4)
        self.assertEqual(sayilar(o["asama"]), {"yeni": 2, "teklif": 2, "kayip": 0})
        self.assertEqual(sayilar(o["acik"]), {"evet": 2, "hayir": 1})
        self.assertEqual({ad: o[ad]["bos"] for ad in ALANLAR}, {"kurum": 1, "asama": 0, "tutar": 1, "gun": 1, "acik": 1})

    def test_alan_kendi_filtresini_saymaz_oteki_alanlar_sayar(self):
        o = ozet([{"alan": "asama", "islem": "biri", "deger": ["teklif"]}])
        self.assertEqual(o["toplam"], 2)
        self.assertEqual(sayilar(o["asama"]), {"yeni": 2, "teklif": 2, "kayip": 0})
        self.assertEqual(sayilar(o["acik"]), {"evet": 1, "hayir": 1})
        self.assertEqual((o["asama"]["kayit"], o["acik"]["kayit"]), (4, 2))

    def test_kural_olamayan_metin_onerilmez(self):
        uzun = "x" * 141
        satirlar = [satir(ad, "yeni", 1, None, None) for ad in (uzun, uzun, " Ege", " Ege", "Can", "Can")]
        alan = ozetle(ALANLAR, satirlar, None, BUGUN)["alanlar"][0]
        self.assertEqual(sayilar(alan), {"Can": 2})

    def test_iki_alana_takilan_satir_hicbir_sayiya_girmez(self):
        o = ozet([{"alan": "asama", "islem": "biri", "deger": ["teklif"]}, {"alan": "tutar", "islem": "en-az", "deger": 50000}])
        self.assertEqual(o["toplam"], 1)
        self.assertEqual(sayilar(o["asama"]), {"yeni": 0, "teklif": 1, "kayip": 0})

    def test_ayni_metnin_iki_yazimi_tek_secenektir(self):
        self.assertEqual(o_kurum := sayilar(ozet()["kurum"]), {"Akın": 2, "Ege": 1}, o_kurum)

    def test_donem_sayisi_donemi_secince_gelen_kayit_sayisidir(self):
        gelen = sayilar(ozet()["gun"])
        self.assertEqual(list(gelen), list(DONEMLER))
        for donem, sayi in gelen.items():
            kosul = {"bag": "ve", "kurallar": [{"alan": "gun", "tur": "tarih", "islem": "donem", "deger": donem}]}
            self.assertEqual(sayi, len([s for s in SATIRLAR if uyar(kosul, s, BUGUN)]), donem)
        self.assertEqual((gelen["bugun"], gelen["bu-hafta"], gelen["gecen-ay"]), (1, 2, 1))

    def test_veya_ile_bagli_filtrede_toplam_dogrudur(self):
        o = ozet([{"alan": "asama", "islem": "biri", "deger": ["yeni"]}, {"alan": "tutar", "islem": "en-az", "deger": 50000}], "veya")
        self.assertEqual(o["toplam"], 3)

    def test_grup_icindeki_kural_butun_alanlara_uygulanir(self):
        grup = {"bag": "veya", "kurallar": [{"alan": "tutar", "islem": "en-az", "deger": 50000}, {"alan": "kurum", "islem": "bos"}]}
        o = ozet([grup])
        self.assertEqual(o["toplam"], 2)
        self.assertEqual(sayilar(o["asama"]), {"yeni": 1, "teklif": 1, "kayip": 0})


class SayiDilimleriTesti(unittest.TestCase):
    def test_az_sayida_deger_kendisi_yazar(self):
        self.assertEqual(sayi_dilimleri([0, 2, 0, 1]), [(0, 0), (1, 1), (2, 2)])
        self.assertEqual(sayi_dilimleri([]), [])

    def test_sinirlar_yuvarlaktir_ve_butun_sayilari_kapsar(self):
        degerler = [900, 1500, 4200, 9000, 12000, 31000, 64000, 88000, 128500, 9500000]
        dilimler = sayi_dilimleri(degerler)
        self.assertLessEqual(len(dilimler), 5)
        self.assertGreaterEqual(len(dilimler), 3)
        self.assertEqual((dilimler[0][0], dilimler[-1][1]), (None, None))
        for (_, bit), (bas, _) in zip(dilimler, dilimler[1:], strict=False):
            self.assertEqual(bit, bas)
            self.assertIn(str(bit)[0], "125")
        self.assertTrue(all(any((a is None or a <= x) and (b is None or x <= b) for a, b in dilimler) for x in degerler))

    def test_tek_uc_deger_oteki_kayitlari_tek_dilime_toplamaz(self):
        dilimler = sayi_dilimleri([*range(1000, 100000, 7000), 50_000_000])
        self.assertLess(dilimler[0][1], 50_000)

    def test_araya_yuvarlak_sayi_girmezse_dilim_yoktur(self):
        self.assertEqual(sayi_dilimleri([61, 62, 63, 64, 65, 66]), [])


if __name__ == "__main__":
    unittest.main()
