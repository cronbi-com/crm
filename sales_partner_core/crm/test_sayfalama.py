"""CRM listelerinin sayfa, arama ve sayaç cümlesi kurallarının saf testleri. Frappe ve veritabanı gerekmez.

Kabul cümlesi: `sayfa` gönderilmezse liste sayfalanmaz. Geçersiz değer 400 `sayfa-gecersiz` verir.
Arama Türkçe harf kuralıyla eşler. Sayaç cümlesini backend yazar ve her listede adın ekini doğru kurar.

Beklenen cümleler frontend deposundaki sözleşme notundan ve örnek API'den alındı.
Kaynak: `src/baglanti/api/mock/crmSayfalama.ts`.
"""

import unittest

from sales_partner_core.crm import sayfalama as s


class TestSayfaOkuma(unittest.TestCase):
    def test_sayfa_gonderilmezse_liste_sayfalanmaz(self):
        self.assertIsNone(s.sayfa_oku(None, None))

    def test_sayfa_ve_boyut_okunur(self):
        self.assertEqual(s.sayfa_oku("1", None), (1, 50))
        self.assertEqual(s.sayfa_oku("7", "200"), (7, 200))
        self.assertEqual(s.sayfa_oku("03", "1"), (3, 1))
        self.assertEqual([s.VARSAYILAN_SAYFA_BOYUTU, s.EN_BUYUK_SAYFA_BOYUTU], [50, 200])

    def hata(self, sayfa, boyut) -> str:
        with self.assertRaises(s.SayfaGecersiz) as yakalanan:
            s.sayfa_oku(sayfa, boyut)
        return str(yakalanan.exception)

    def test_gecersiz_sayfa_cumlesiyle_reddedilir(self):
        for deger in ("0", "-1", "1.5", "iki", "", " 1", "1e1", "٣"):
            self.assertEqual(self.hata(deger, None), "Sayfa 1 ya da daha büyük bir tam sayı olmalı.", deger)

    def test_gecersiz_sayfa_boyutu_cumlesiyle_reddedilir(self):
        for deger in ("0", "201", "-5", "elli", "", "12.5"):
            self.assertEqual(self.hata("1", deger), "Sayfa boyutu 1 ile 200 arasında bir tam sayı olmalı.", deger)

    def test_sayfa_boyutu_tek_basina_gonderilemez(self):
        self.assertEqual(self.hata(None, "50"), "Sayfa boyutunu sayfa numarasıyla birlikte gönderin.")
        self.assertEqual(self.hata(None, "bozuk"), "Sayfa boyutunu sayfa numarasıyla birlikte gönderin.")


class TestArama(unittest.TestCase):
    def test_aranan_metin_kirpilir_kisaltilir_ve_kucultulur(self):
        self.assertEqual(s.arama_oku(None), "")
        self.assertEqual(s.arama_oku("   "), "")
        self.assertEqual(s.arama_oku("  KILIÇ "), "kılıç")
        self.assertEqual(s.arama_oku("İSTOÇ"), "istoç")
        self.assertEqual(len(s.arama_oku("a" * 200)), 80)

    def test_buyuk_ve_kucuk_harf_turkce_kurala_gore_eslenir(self):
        self.assertTrue(s.aramaya_uyar(s.arama_oku("KILIÇ"), "Seda Kılıç", None))
        self.assertFalse(s.aramaya_uyar(s.arama_oku("KİLİÇ"), "Seda Kılıç"))
        self.assertTrue(s.aramaya_uyar(s.arama_oku("ışık"), "IŞIK Elektrik"))
        self.assertFalse(s.aramaya_uyar(s.arama_oku("isik"), "IŞIK Elektrik"))
        self.assertTrue(s.aramaya_uyar(s.arama_oku("İzmir"), "Merkez", "izmir"))

    def test_metin_alanin_icinde_gecerse_kayit_bulunur(self):
        self.assertTrue(s.aramaya_uyar("mobil", "Akın Mobilya"))
        self.assertTrue(s.aramaya_uyar("akın", None, "", "Akın Mobilya"))
        self.assertFalse(s.aramaya_uyar("akın", None, ""))
        # Boş metin arama yok demektir.
        self.assertTrue(s.aramaya_uyar("", None))

    def test_telefon_yazim_farkindan_etkilenmez(self):
        for yazim in ("5321112233", "05321112233", "+90 532 111 22 33", "0 (532) 111-22-33", "0090 532 1112233", "905321112233"):
            self.assertEqual(s.telefon_rakamlari(yazim), "5321112233", yazim)
            self.assertTrue(s.telefon_uyar(yazim, "+90 532 111 22 33"), yazim)
            self.assertTrue(s.telefon_uyar(yazim, "0532 111 22 33"), yazim)
        for parca in ("0532", "+90 532", "111 22", "2233"):
            self.assertTrue(s.telefon_uyar(parca, "+905321112233"), parca)
        # Kısa metin, harfli metin ve yalnız ülke kodu telefonda aranmaz.
        for metin in ("22", "+90", "ali 532", "", "0"):
            self.assertFalse(s.telefon_uyar(metin, "+905321112233"), metin)
        self.assertFalse(s.telefon_uyar("5321112233", None))
        # Yabancı ülke kodu silinmez.
        self.assertEqual(s.telefon_rakamlari("+49 170 1112233"), "491701112233")

    def test_kod_rakam_tasiyan_metinle_bulunur(self):
        for metin in ("ady-0003", "0003", "003", "dy-00"):
            self.assertTrue(s.kod_uyar(metin, "ADY-0003"), metin)
        self.assertTrue(s.kod_uyar(s.arama_oku("KSI-0001"), "KSI-0001"))
        self.assertTrue(s.kod_uyar(s.arama_oku("ksi-0001"), "KSI-0001"))
        for metin in ("ady", "a", "03", ""):
            self.assertFalse(s.kod_uyar(metin, "ADY-0003"), metin)


class TestSayacCumlesi(unittest.TestCase):
    def test_dort_kalip(self):
        self.assertEqual(s.sayfa_cumlesi("aday", 0, 0), "Gösterilecek aday yok.")
        self.assertEqual(s.sayfa_cumlesi("aday", 1, 1), "1 aday görünüyor.")
        self.assertEqual(s.sayfa_cumlesi("aday", 230, 230), "230 adayın hepsi görünüyor.")
        self.assertEqual(s.sayfa_cumlesi("aday", 5100, 50), "5.100 adayın 50 tanesi görünüyor.")
        self.assertEqual(s.sayfa_cumlesi("aday", 5100, 1050), "5.100 adayın 1.050 tanesi görünüyor.")
        self.assertEqual(s.sayfa_cumlesi("aday", 5100, 5100), "5.100 adayın hepsi görünüyor.")

    def test_ad_her_listede_kendi_ekini_alir(self):
        beklenen = {
            "aday": ("Gösterilecek aday yok.", "1 aday görünüyor.", "3 adayın hepsi görünüyor.", "9 adayın 3 tanesi görünüyor."),
            "firsat": ("Gösterilecek fırsat yok.", "1 fırsat görünüyor.", "3 fırsatın hepsi görünüyor.", "9 fırsatın 3 tanesi görünüyor."),
            "kisi": ("Gösterilecek kişi yok.", "1 kişi görünüyor.", "3 kişinin hepsi görünüyor.", "9 kişinin 3 tanesi görünüyor."),
            "kurum": ("Gösterilecek kurum yok.", "1 kurum görünüyor.", "3 kurumun hepsi görünüyor.", "9 kurumun 3 tanesi görünüyor."),
            "gorev": ("Gösterilecek görev yok.", "1 görev görünüyor.", "3 görevin hepsi görünüyor.", "9 görevin 3 tanesi görünüyor."),
            "talep": ("Gösterilecek talep yok.", "1 talep görünüyor.", "3 talebin hepsi görünüyor.", "9 talebin 3 tanesi görünüyor."),
        }
        for liste, cumleler in beklenen.items():
            bulunan = (s.sayfa_cumlesi(liste, 0, 0), s.sayfa_cumlesi(liste, 1, 1), s.sayfa_cumlesi(liste, 3, 3), s.sayfa_cumlesi(liste, 9, 3))
            self.assertEqual(bulunan, cumleler, liste)


class TestGenelSayac(unittest.TestCase):
    """Pano sütunları da aynı dört kalıbı kullanır. Ad çifti dışarıdan verilir: yalın hâl ve ekli hâl."""

    def test_sutun_cumlesi_dort_kalibi_kullanir(self):
        self.assertEqual(s.SUTUN_ADLARI, ("sütun", "sütunun"))
        self.assertEqual(s.sayac_cumlesi(s.SUTUN_ADLARI, 0, 0), "Gösterilecek sütun yok.")
        self.assertEqual(s.sayac_cumlesi(s.SUTUN_ADLARI, 1, 1), "1 sütun görünüyor.")
        self.assertEqual(s.sayac_cumlesi(s.SUTUN_ADLARI, 5, 12), "5 sütunun hepsi görünüyor.")
        self.assertEqual(s.sayac_cumlesi(s.SUTUN_ADLARI, 1154, 12), "1.154 sütunun 12 tanesi görünüyor.")
        self.assertEqual(s.sayac_cumlesi(s.SUTUN_ADLARI, 12500, 1200), "12.500 sütunun 1.200 tanesi görünüyor.")

    def test_liste_cumlesi_genel_cumleyle_aynidir(self):
        for liste, adlar in s.ADLAR.items():
            for toplam, gorunen in ((0, 0), (1, 1), (3, 3), (9, 3), (5100, 50)):
                self.assertEqual(s.sayfa_cumlesi(liste, toplam, gorunen), s.sayac_cumlesi(adlar, toplam, gorunen), liste)
                self.assertEqual(s.sayfa_bilgisi(liste, toplam, (2, 3)), s.sayac_bilgisi(adlar, toplam, (2, 3)), liste)

    def test_sayac_bilgisi_alti_alani_tasir(self):
        self.assertEqual(
            s.sayac_bilgisi(s.SUTUN_ADLARI, 1154, (2, 12)),
            {"sayfa": 2, "sayfa_boyutu": 12, "sayfa_sayisi": 97, "toplam": 1154, "gorunen": 24, "cumle": "1.154 sütunun 24 tanesi görünüyor."},
        )
        # Hiç kayıt yoksa sayfa sayısı 1 olur. Son sayfadan büyük sayfada görünen sayı toplamı geçmez.
        self.assertEqual(s.sayac_bilgisi(s.SUTUN_ADLARI, 0, (1, 12))["sayfa_sayisi"], 1)
        self.assertEqual(s.sayac_bilgisi(s.SUTUN_ADLARI, 5, (9, 12))["gorunen"], 5)

    def test_sayi_oku_yalniz_araliktaki_tam_sayiyi_kabul_eder(self):
        self.assertEqual([s.sayi_oku("1"), s.sayi_oku("03"), s.sayi_oku("200", en_cok=200), s.sayi_oku(7)], [1, 3, 200, 7])
        for deger in ("0", "-1", "1.5", "iki", "", " 1", "1e1", "٣", None, "1234567890"):
            self.assertIsNone(s.sayi_oku(deger), deger)
        self.assertIsNone(s.sayi_oku("201", en_cok=200))
        self.assertEqual(s.sayi_oku("0", en_az=0), 0)


class TestSayfalama(unittest.TestCase):
    KAYITLAR = [f"K-{no:03d}" for no in range(1, 231)]

    def test_istek_yoksa_butun_kayitlar_gelir_ve_sayfa_bilgisi_gelmez(self):
        self.assertEqual(s.sayfala("aday", self.KAYITLAR, None), (self.KAYITLAR, None))

    def test_ilk_sayfa_ara_sayfa_ve_son_sayfa(self):
        ilk, bilgi = s.sayfala("aday", self.KAYITLAR, (1, 50))
        self.assertEqual([ilk[0], ilk[-1], len(ilk)], ["K-001", "K-050", 50])
        self.assertEqual(
            bilgi, {"sayfa": 1, "sayfa_boyutu": 50, "sayfa_sayisi": 5, "toplam": 230, "gorunen": 50, "cumle": "230 adayın 50 tanesi görünüyor."}
        )
        ikinci, bilgi = s.sayfala("aday", self.KAYITLAR, (2, 50))
        self.assertEqual([ikinci[0], bilgi["gorunen"], bilgi["cumle"]], ["K-051", 100, "230 adayın 100 tanesi görünüyor."])
        son, bilgi = s.sayfala("aday", self.KAYITLAR, (5, 50))
        self.assertEqual([len(son), son[-1], bilgi["gorunen"], bilgi["cumle"]], [30, "K-230", 230, "230 adayın hepsi görünüyor."])

    def test_sayfalar_art_arda_eklenince_liste_cikar_kayit_yinelenmez(self):
        for boyut in (1, 7, 50, 200):
            toplanan, sayfa = [], 1
            while True:
                kayitlar, bilgi = s.sayfala("kisi", self.KAYITLAR, (sayfa, boyut))
                toplanan += kayitlar
                if sayfa >= bilgi["sayfa_sayisi"]:
                    break
                sayfa += 1
            self.assertEqual(toplanan, self.KAYITLAR, boyut)

    def test_son_sayfadan_buyuk_sayfa_bos_liste_ve_dogru_toplam_doner(self):
        kayitlar, bilgi = s.sayfala("gorev", self.KAYITLAR, (9, 50))
        self.assertEqual(kayitlar, [])
        self.assertEqual([bilgi["sayfa"], bilgi["sayfa_sayisi"], bilgi["toplam"], bilgi["gorunen"]], [9, 5, 230, 230])
        self.assertEqual(bilgi["cumle"], "230 görevin hepsi görünüyor.")

    def test_bos_ve_tek_kayitli_liste(self):
        kayitlar, bilgi = s.sayfala("talep", [], (1, 50))
        self.assertEqual([kayitlar, bilgi["sayfa_sayisi"], bilgi["toplam"], bilgi["gorunen"], bilgi["cumle"]], [[], 1, 0, 0, "Gösterilecek talep yok."])
        kayitlar, bilgi = s.sayfala("kurum", ["K-001"], (1, 50))
        self.assertEqual([kayitlar, bilgi["sayfa_sayisi"], bilgi["cumle"]], [["K-001"], 1, "1 kurum görünüyor."])


if __name__ == "__main__":
    unittest.main()
