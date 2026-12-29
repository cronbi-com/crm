"""Ödemeler listesinin testleri: liste, sayfa, sıra, özet, gün başlığı ve sayaç cümlesi. Frappe gerekmez.

Çalıştırma: `python3 -m unittest sales_partner_core.hakedis.test_odeme_listesi`

Kabul cümlesi: Backend bekleyen ve yapılan ödemeleri ayrı listeler olarak sayfalar.
Özet sayılarını, ödeme günlerini ve sayaç cümlesini backend verir. Frontend hesap yapmaz.
Ortak yalnız kendi ödemelerini görür. Yönetim ekibi yalnız kendi projesinin ödemelerini görür.

Testler frontend deposundaki örnek API testlerinin karşılığıdır. Kaynak: `odemeListesi.test.ts`.
"""

from __future__ import annotations

import unittest

from sales_partner_core.hakedis import odeme_listesi as ol
from sales_partner_core.hakedis import uclar_odeme as uo
from sales_partner_core.hakedis.test_uclar import Baglam, Temel


class TestSayacCumlesi(unittest.TestCase):
    def test_cumle_bos_tek_tam_ve_kismi_listeyi_ayri_soyler(self):
        self.assertEqual(ol.sayac_cumlesi(0, 0), "Gösterilecek ödeme yok.")
        self.assertEqual(ol.sayac_cumlesi(1, 1), "1 ödeme görünüyor.")
        self.assertEqual(ol.sayac_cumlesi(28, 28), "28 ödemenin hepsi görünüyor.")
        self.assertEqual(ol.sayac_cumlesi(2, 2), "2 ödemenin hepsi görünüyor.")
        self.assertEqual(ol.sayac_cumlesi(305, 12), "305 ödemenin 12 tanesi görünüyor.")
        self.assertEqual(ol.sayac_cumlesi(28, 24), "28 ödemenin 24 tanesi görünüyor.")
        # Sayılar Türkçe biçimle yazılır.
        self.assertEqual(ol.sayac_cumlesi(5100, 1200), "5.100 ödemenin 1.200 tanesi görünüyor.")
        self.assertEqual(ol.sayac_cumlesi(5100, 5100), "5.100 ödemenin hepsi görünüyor.")

    def test_sayfa_okunur_ve_gecersiz_deger_400_verir(self):
        self.assertEqual([ol.sayfa_oku(None), ol.sayfa_oku("1"), ol.sayfa_oku("26"), ol.sayfa_oku(3)], [1, 1, 26, 3])
        for deger in ("0", "-1", "iki", "1.5", "", " ", "1e2", "٣"):
            with self.assertRaises(ol.Hata) as yakalanan:
                ol.sayfa_oku(deger)
            self.assertEqual(
                [yakalanan.exception.durum, yakalanan.exception.kod, yakalanan.exception.mesaj],
                [400, "sayfa-gecersiz", "Sayfa 1 ya da daha büyük bir tam sayı olmalı."],
                deger,
            )


class OdemeListesi(Temel):
    def liste(self, b, durum=None, sayfa=None) -> dict:
        return self.govde(uo.odemeleri_getir, b, durum=durum, sayfa=sayfa)

    def butun_sayfalar(self, b, durum: str) -> list[dict]:
        ilk = self.liste(b, durum, "1")
        return [ilk, *(self.liste(b, durum, str(s)) for s in range(2, ilk["sayfa_sayisi"] + 1))]

    def test_yonetim_ekibi_bekleyen_listenin_ilk_sayfasini_ve_sayac_cumlesini_alir(self):
        for b in (self.sahip, self.muhasebe, Baglam("operasyon")):
            liste = self.liste(b, "bekleyen")
            self.assertEqual(len(liste["odeme_talepleri"]), 12)
            self.assertTrue(all(t["durum"] != "odendi" for t in liste["odeme_talepleri"]))
            self.assertEqual(
                [liste["toplam"], liste["gorunen"], liste["sayfa"], liste["sayfa_sayisi"], liste["cumle"]],
                [28, 12, 1, 3, "28 ödemenin 12 tanesi görünüyor."],
            )
            gunler = [t["odeme_tarihi"] for t in liste["odeme_talepleri"]]
            self.assertEqual(sorted(gunler), gunler)
            self.assertTrue(all("dokum" in t for t in liste["odeme_talepleri"]))

    def test_son_sayfa_kalan_satirlari_verir_ve_hepsinin_gorundugunu_soyler(self):
        liste = self.liste(self.sahip, "bekleyen", "3")
        self.assertEqual(len(liste["odeme_talepleri"]), 4)
        self.assertEqual([liste["gorunen"], liste["sayfa"], liste["cumle"]], [28, 3, "28 ödemenin hepsi görünüyor."])

    def test_son_sayfadan_sonraki_sayfa_bos_liste_verir_hata_vermez(self):
        liste = self.liste(self.sahip, "bekleyen", "9")
        self.assertEqual([liste["odeme_talepleri"], liste["gunler"]], [[], []])
        self.assertEqual([liste["toplam"], liste["gorunen"], liste["sayfa"], liste["sayfa_sayisi"]], [28, 28, 9, 3])
        self.assertEqual(liste["cumle"], "28 ödemenin hepsi görünüyor.")

    def test_ozet_listeye_ve_sayfaya_bagli_degildir(self):
        bekleyen = self.liste(self.sahip, "bekleyen")
        yapilan = self.liste(self.sahip, "yapilan", "2")
        eski = self.liste(self.sahip)
        self.assertEqual(bekleyen["durum_ozeti"], yapilan["durum_ozeti"])
        self.assertEqual(bekleyen["durum_ozeti"], eski["durum_ozeti"])
        ozet = bekleyen["durum_ozeti"]
        self.assertEqual(
            [ozet["bekleyen_sayisi"], ozet["yapilan_sayisi"], ozet["cok_ortakli"], ozet["belge_bekleyen_ay"]],
            [28, 305, True, None],
        )
        ilk = bekleyen["odeme_talepleri"][0]
        self.assertEqual([ozet["siradaki_odeme_tarihi"], ozet["siradaki"]["no"]], [ilk["odeme_tarihi"], ilk["no"]])
        self.assertEqual(ozet["siradaki"], ilk)
        self.assertEqual([yapilan["ozet"], eski["ozet"]], [bekleyen["ozet"], bekleyen["ozet"]])
        self.assertEqual(sorted(ozet), sorted(ol.OZET_ALANLARI))

    def test_bekleyen_toplam_butun_bekleyen_odemelerin_hakedis_toplamidir(self):
        sayfalar = self.butun_sayfalar(self.sahip, "bekleyen")
        satirlar = [t for s in sayfalar for t in s["odeme_talepleri"]]
        self.assertEqual([len(satirlar), len({t["no"] for t in satirlar})], [28, 28])
        self.assertAlmostEqual(sayfalar[0]["durum_ozeti"]["bekleyen_toplam"], sum(t["tutar"] for t in satirlar), 2)
        self.assertEqual(sayfalar[0]["durum_ozeti"]["bekleyen_toplam"], 862976.37)
        # Sayfalar art arda eklenince sıra bozulmaz: ödeme günü yakın olan önce, sonra eski ay, sonra ad, sonra numara.
        anahtarlar = [(t["odeme_tarihi"], t["ay"], ol.tr_sira(t["ortak_adi"]), t["no"]) for t in satirlar]
        self.assertEqual(anahtarlar, sorted(anahtarlar))

    def test_yapilan_listede_yeni_odeme_once_gelir_ayni_gunde_ad_sirasi_kullanilir(self):
        liste = self.liste(self.sahip, "yapilan")
        self.assertEqual(len(liste["odeme_talepleri"]), 12)
        self.assertTrue(all(t["durum"] == "odendi" for t in liste["odeme_talepleri"]))
        self.assertEqual([liste["toplam"], liste["sayfa_sayisi"], liste["cumle"]], [305, 26, "305 ödemenin 12 tanesi görünüyor."])
        gunler = [t["odeme_tarihi"] for t in liste["odeme_talepleri"]]
        self.assertEqual(sorted(gunler, reverse=True), gunler)
        ilk_gun = [t for t in liste["odeme_talepleri"] if t["odeme_tarihi"] == gunler[0]]
        adlar = [t["ortak_adi"] for t in ilk_gun]
        self.assertEqual(sorted(adlar, key=ol.tr_sira), adlar)
        # Bütün sayfalar: kayıt yinelenmez, sıra sabittir. Aynı günde yeni ay önce gelir.
        satirlar = [t for s in self.butun_sayfalar(self.sahip, "yapilan") for t in s["odeme_talepleri"]]
        self.assertEqual([len(satirlar), len({t["no"] for t in satirlar})], [305, 305])
        for once, sonra in zip(satirlar, satirlar[1:], strict=False):
            self.assertGreaterEqual((once["odeme_tarihi"], once["ay"]), (sonra["odeme_tarihi"], sonra["ay"]))
            if (once["odeme_tarihi"], once["ay"]) == (sonra["odeme_tarihi"], sonra["ay"]):
                self.assertLess((ol.tr_sira(once["ortak_adi"]), once["no"]), (ol.tr_sira(sonra["ortak_adi"]), sonra["no"]))

    def test_gun_basliklari_sayfadaki_gunlerdir_ve_gunun_butun_odemelerini_sayar(self):
        sayfalar = self.butun_sayfalar(self.sahip, "yapilan")
        satirlar = [t for s in sayfalar for t in s["odeme_talepleri"]]
        bolunen_gun = 0
        for sayfa in sayfalar:
            beklenen = list(dict.fromkeys(t["odeme_tarihi"] for t in sayfa["odeme_talepleri"]))
            self.assertEqual([g["odeme_tarihi"] for g in sayfa["gunler"]], beklenen)
            for gun in sayfa["gunler"]:
                gunun_satirlari = [t for t in satirlar if t["odeme_tarihi"] == gun["odeme_tarihi"]]
                self.assertEqual(gun["sayi"], len(gunun_satirlari))
                self.assertAlmostEqual(gun["toplam"], sum(t["tutar"] for t in gunun_satirlari), 2)
                bolunen_gun += gun["sayi"] > len([t for t in sayfa["odeme_talepleri"] if t["odeme_tarihi"] == gun["odeme_tarihi"]])
        # Bir gün iki sayfaya bölünür. O zaman aynı gün başlığı iki sayfada da gelir.
        self.assertGreater(bolunen_gun, 0)
        # Bekleyen listenin ilk sayfasında 12 satır vardır. Günün sayısı yine 28 olur.
        ilk = self.liste(self.sahip, "bekleyen")
        self.assertEqual(ilk["gunler"], [{"odeme_tarihi": "2026-11-30", "sayi": 28, "toplam": 862976.37}])

    def test_ortak_kendi_siradaki_odemesini_ve_belgesi_beklenen_ayi_alir(self):
        liste = self.liste(self.ortak, "bekleyen")
        self.assertEqual(len(liste["odeme_talepleri"]), 1)
        ozet = liste["durum_ozeti"]
        self.assertEqual(
            {a: ozet[a] for a in ("bekleyen_sayisi", "bekleyen_toplam", "siradaki_odeme_tarihi", "belge_bekleyen_ay", "yapilan_sayisi", "cok_ortakli")},
            {"bekleyen_sayisi": 1, "bekleyen_toplam": 72826.7, "siradaki_odeme_tarihi": "2026-11-30", "belge_bekleyen_ay": "2026-10", "yapilan_sayisi": 19, "cok_ortakli": False},
        )
        self.assertEqual(ozet["siradaki"]["dokum"]["odenecek"], 87392.04)
        self.assertEqual(liste["gunler"], [{"odeme_tarihi": "2026-11-30", "sayi": 1, "toplam": 72826.7}])
        self.assertEqual(liste["cumle"], "1 ödeme görünüyor.")
        self.assertEqual({t["ortak_kodu"] for t in liste["odeme_talepleri"]}, {"istoc-cozum-05"})

    def test_ortagin_yapilan_listesi_iki_sayfadir(self):
        ilk, ikinci = self.liste(self.ortak, "yapilan"), self.liste(self.ortak, "yapilan", "2")
        self.assertEqual([len(ilk["odeme_talepleri"]), len(ikinci["odeme_talepleri"])], [12, 7])
        self.assertEqual([ilk["cumle"], ikinci["cumle"]], ["19 ödemenin 12 tanesi görünüyor.", "19 ödemenin hepsi görünüyor."])
        self.assertTrue(all("dokum" in t for t in ilk["odeme_talepleri"]))
        self.assertEqual({t["ortak_kodu"] for t in [*ilk["odeme_talepleri"], *ikinci["odeme_talepleri"]]}, {"istoc-cozum-05"})

    def test_ag_lideri_yalniz_kendi_odemelerini_gorur(self):
        for durum in ("bekleyen", "yapilan"):
            liste = self.liste(self.lider, durum)
            self.assertFalse(liste["durum_ozeti"]["cok_ortakli"])
            self.assertEqual({t["ortak_kodu"] for t in liste["odeme_talepleri"]}, {"istoc-cozum-03"})

    def test_liste_istenmezse_eski_cevap_gelir_ve_durum_ozeti_eklenir(self):
        liste = self.liste(self.ortak)
        self.assertEqual(len(liste["odeme_talepleri"]), 20)
        self.assertEqual(sorted(liste), ["devreden_bakiye", "durum_ozeti", "odeme_talepleri", "ozet"])
        self.assertEqual(liste["durum_ozeti"]["bekleyen_sayisi"], 1)
        # Eski sıra korunur: yeni ay öncedir.
        aylar = [t["ay"] for t in liste["odeme_talepleri"]]
        self.assertEqual(aylar, sorted(aylar, reverse=True))
        # `durum` verilmeden gelen `sayfa` yanıtı değiştirmez.
        self.assertEqual(self.liste(self.ortak, None, "3"), liste)

    def test_gecersiz_liste_ve_sayfa_400_verir(self):
        durum = self.hata(400, "durum-gecersiz", uo.odemeleri_getir, self.sahip, durum="hepsi")
        self.assertEqual(durum.mesaj, "Liste bekleyen ya da yapilan olmalı.")
        self.hata(400, "durum-gecersiz", uo.odemeleri_getir, self.sahip, durum="")
        self.hata(400, "durum-gecersiz", uo.odemeleri_getir, self.sahip, durum="bekliyor")
        for sayfa in ("0", "iki", "-3", "1.5"):
            hata = self.hata(400, "sayfa-gecersiz", uo.odemeleri_getir, self.sahip, durum="bekleyen", sayfa=sayfa)
            self.assertEqual(hata.mesaj, "Sayfa 1 ya da daha büyük bir tam sayı olmalı.")
        self.hata(400, "sayfa-gecersiz", uo.odemeleri_getir, self.sahip, sayfa="0")

    def test_proje_yalitimi_iki_yonde_gecerlidir(self):
        """Her proje yalnız kendi ödemelerini sayar ve listeler. Ortak başka ortağın ödemesini görmez."""
        istoc = self.liste(self.sahip, "bekleyen")
        for rol in ("sahip", "muhasebe", "operasyon"):
            segika = self.liste(Baglam(rol, proje="segika"), "bekleyen")
            kodlar = {t["ortak_kodu"] for s in self.butun_sayfalar(Baglam(rol, proje="segika"), "bekleyen") for t in s["odeme_talepleri"]}
            self.assertTrue(kodlar and all(k.startswith("segika-") for k in kodlar), rol)
            self.assertNotEqual(segika["durum_ozeti"]["bekleyen_toplam"], istoc["durum_ozeti"]["bekleyen_toplam"])
            self.assertTrue(segika["durum_ozeti"]["siradaki"]["ortak_kodu"].startswith("segika-"))
        for durum in ("bekleyen", "yapilan"):
            satirlar = [t for s in self.butun_sayfalar(self.sahip, durum) for t in s["odeme_talepleri"]]
            self.assertTrue(all(t["ortak_kodu"].startswith("istoc-") for t in satirlar), durum)
        # İki projenin ortakları birbirinin ödemesini görmez. Sayılar yalnız kendi ödemeleridir.
        segika_ortagi = Baglam("ortak", "segika-cozum-01", proje="segika")
        for b, kod in ((self.ortak, "istoc-cozum-05"), (segika_ortagi, "segika-cozum-01")):
            hepsi = self.liste(b)
            self.assertEqual({t["ortak_kodu"] for t in hepsi["odeme_talepleri"]}, {kod})
            ozet = hepsi["durum_ozeti"]
            self.assertEqual(ozet["bekleyen_sayisi"] + ozet["yapilan_sayisi"], len(hepsi["odeme_talepleri"]))
            self.assertEqual(ozet["siradaki"]["ortak_kodu"], kod)
        # Başka projenin ortak koduyla gelen ortak hiçbir ödeme görmez.
        yabanci = self.liste(Baglam("ortak", "segika-cozum-01", proje="istoc"), "bekleyen")
        self.assertEqual([yabanci["toplam"], yabanci["odeme_talepleri"], yabanci["cumle"]], [0, [], "Gösterilecek ödeme yok."])
        self.assertEqual([yabanci["durum_ozeti"]["siradaki"], yabanci["durum_ozeti"]["bekleyen_toplam"], yabanci["sayfa_sayisi"]], [None, 0, 1])

    def test_ortak_kodu_olmayan_ortak_hesabi_eski_kurali_alir(self):
        b = Baglam("ortak")
        b.ortak_kodu = None
        self.hata(403, "yetki-yok", uo.odemeleri_getir, b, durum="bekleyen")


if __name__ == "__main__":
    unittest.main()
