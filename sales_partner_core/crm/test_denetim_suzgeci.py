"""Denetim kaydının tarih süzgeci ve kaydı açan bağlantı testleri. Örnek veri ve hesap anı `test_yonetim.py` ile aynıdır."""

import frappe

from sales_partner_core import sinama
from sales_partner_core.baglam import baglam_al
from sales_partner_core.crm import denetim, mukerrer
from sales_partner_core.crm.denetim_baglantisi import kayit_baglantilari
from sales_partner_core.crm.test_crm import ORTAK, SAHIP, EpostaTesti, yerel_denetim_satirlarini_ayikla
from sales_partner_core.crm.test_proje_yalitimi import YalitimTesti
from sales_partner_core.crm.test_yonetim import YonetimTesti


class SuzgecTesti(EpostaTesti, YonetimTesti):
    def setUp(self):
        super().setUp()
        yerel_denetim_satirlarini_ayikla()
        self.ol(SAHIP)

    def liste(self, ilk=None, son=None, eylem=None) -> dict:
        return denetim.denetim_listesi(self.b, eylem, None, None, ilk, son)

    def satir_ekle(self, kod: str | None, ad: str = "Deneme") -> dict:
        denetim.denetim_yaz(self.b, "kayit-degisikligi", "deneme satırı yazdı.", {"kod": kod, "ad": ad} if kod else None)
        return self.liste()["kayitlar"][0]


class TestTarihSuzgeci(SuzgecTesti):
    def gunler(self, veri: dict) -> set[str]:
        return {k["zaman"][:10] for k in veri["kayitlar"]}

    def test_iki_gun_de_suzgece_dahildir(self):
        hepsi = self.liste()["toplam"]
        son_gun = self.liste()["kayitlar"][0]["zaman"][:10]
        yalniz_son = self.liste(son_gun, son_gun)
        self.assertGreater(yalniz_son["toplam"], 0)
        self.assertEqual(self.gunler(yalniz_son), {son_gun})
        onceki = self.liste(None, "2026-11-16")
        self.assertTrue(all(g <= "2026-11-16" for g in self.gunler(onceki)))
        self.assertEqual(onceki["toplam"] + self.liste("2026-11-17", None)["toplam"], hepsi)

    def test_oteki_suzgeclerle_birlikte_calisir_ve_bos_gun_suzmez(self):
        self.assertEqual(self.liste("", "")["toplam"], self.liste()["toplam"])
        ayar = self.liste(eylem="ayar")["kayitlar"][0]["zaman"][:10]
        self.assertEqual(self.liste(ayar, ayar, "ayar")["toplam"], 1)
        self.assertEqual(self.liste("2030-01-01", None)["cumle"], "Bu süzgece uyan kayıt yok.")
        self.assertEqual(self.liste(None, "9999-12-31")["toplam"], self.liste()["toplam"])

    def test_bozuk_ve_ters_gunler_reddedilir(self):
        for bozuk in ("dun", "2026-02-30", "18.11.2026", "20261118", "2026-11-18T00:00", "0000-01-01"):
            hata = self.hata(400, denetim.denetim_listesi, None, None, None, bozuk, None)
            self.assertEqual([hata.kod, hata.mesaj], ["tarih-gecersiz", "Tarihi takvimden yeniden seçin."], bozuk)
        self.assertEqual(self.hata(400, denetim.denetim_listesi, None, None, None, "2026-11-18", "2026-11-17").kod, "tarih-araligi")

    def test_uc_gunleri_adresten_okur_ve_yetkisiz_kullaniciyi_reddeder(self):
        self.ol(SAHIP)
        durum, govde, _ = sinama.cagir("GET", "crm/denetim-kaydi", None, {"ilk_gun": "2026-11-17", "son_gun": "2026-11-17"})
        self.assertEqual([durum, self.gunler(govde)], [200, {"2026-11-17"}])
        self.ol(ORTAK)
        durum, govde, _ = sinama.cagir("GET", "crm/denetim-kaydi", None, {"ilk_gun": "2026-11-17"})
        self.assertEqual(durum, 403)


class TestKayitBaglantisi(SuzgecTesti):
    def test_her_kayit_turu_kendi_ekranini_acar(self):
        for kod, beklenen in (
            ("ADY-0001", {"tur": "aday", "kod": "ADY-0001"}),
            ("FRS-0001", {"tur": "firsat", "kod": "FRS-0001"}),
            ("KSI-0001", {"tur": "kisi", "kod": "KSI-0001"}),
            ("KRM-0001", {"tur": "kurum", "kod": "KRM-0001"}),
            ("TKL-0001", {"tur": "teklif", "kod": "TKL-0001"}),
        ):
            self.assertEqual(self.satir_ekle(kod)["kayit_baglantisi"], beklenen, kod)

    def test_kaydi_olmayan_silinen_ve_taninmayan_satirda_baglanti_yoktur(self):
        self.assertIsNone(self.satir_ekle(None)["kayit_baglantisi"])
        for kod in ("ADY-9999", "TKL-9999", "TLP-9999", "XYZ-0001", "ADY", "ADY-0001'--"):
            satir = self.satir_ekle(kod)
            self.assertIsNone(satir["kayit_baglantisi"], kod)
            # Satırın kendisi kaybolmaz. Kim ne yaptı bilgisi durur.
            self.assertEqual(satir["kayit_kodu"], kod)

    def test_birlestirilen_kaydin_satiri_kapanir_kalan_kaydin_satiri_acilir(self):
        self.satir_ekle("KRM-0009")
        mukerrer.birlestir(self.b, {"kayit_turu": "kurum", "kaynak_kodu": "KRM-0009", "hedef_kodu": "KRM-0005"})
        baglantilar = {k["kayit_kodu"]: k["kayit_baglantisi"] for k in self.liste()["kayitlar"][:2]}
        self.assertEqual(baglantilar, {"KRM-0009": None, "KRM-0005": {"tur": "kurum", "kod": "KRM-0005"}})

    def test_sayfanin_kayitlari_topluca_okunur(self):
        self.liste()
        sayac = {"n": 0}
        gercek = frappe.db.sql

        def say(*a, **k):
            sayac["n"] += 1
            return gercek(*a, **k)

        for kod in ("ADY-0001", "ADY-0002", "ADY-0003", "ADY-0004", "ADY-0005", "ADY-0006", "ADY-0007", "ADY-0008", "ADY-0009", "ADY-0010"):
            self.satir_ekle(kod)
        def olc(kodlar):
            sayac["n"] = 0
            frappe.db.sql = say
            try:
                kayit_baglantilari(self.b, kodlar)
            finally:
                frappe.db.sql = gercek
            return sayac["n"]

        olc(["ADY-0001"])
        self.assertEqual(olc(["ADY-0001"]), olc([f"ADY-{n:04d}" for n in range(1, 11)]))


class TestOtekiProjeninKaydi(YalitimTesti):
    def test_oteki_projenin_kaydina_baglanti_verilmez(self):
        """Satırın kodu öteki projenin kaydıysa bağlantı boştur. Yanıt olmayan kaydın yanıtıyla aynıdır."""
        frappe.set_user(self.ikinci["sahip"])
        b = baglam_al()
        self.assertEqual(
            kayit_baglantilari(b, ["ADY-0001", "FRS-0001", "KRM-0001", "KSI-0001", "TKL-0001", "TLP-0001", "ADY-9999"]), [None] * 7
        )
        kendi = [self.kodlar["aday"], self.kodlar["firsat"], self.kodlar["talep"]]
        self.assertEqual(kayit_baglantilari(b, kendi), [{"tur": t, "kod": k} for t, k in zip(("aday", "firsat", "talep"), kendi)])
        self.assertEqual(kayit_baglantilari(b, [self.kodlar["teklif"]]), [{"tur": "teklif", "kod": self.kodlar["teklif"]}])
        # Birinci projenin sahibi de ikinci projenin kaydına bağlantı almaz.
        frappe.set_user(SAHIP)
        self.assertEqual(kayit_baglantilari(baglam_al(), [*kendi, self.kodlar["teklif"]]), [None] * 4)
