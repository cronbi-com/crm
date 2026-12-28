"""Satış raporunun tarih aralığı, temsilci seçimi ve temsilci sayılarının testleri.

Kabul cümlesi: Yönetim ekibi her temsilcinin ne yaptığını seçtiği tarihlerde görür. Ortak yalnız kendini görür.
Sayı ile sayının arkasındaki liste aynıdır.
"""

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm import gorunum, temsilci_raporu
from sales_partner_core.crm.depo import Depo
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, OPERASYON, ORTAK, SAHIP, CrmTesti

SEDA = "istoc-cozum-05"
ALANLAR = temsilci_raporu.OLCUTLER


class TemsilciRaporuTesti(CrmTesti):
    def oku(self, kullanici: str, yol: str, **sorgu):
        frappe.set_user(kullanici)
        durum, govde, _ = sinama.cagir("GET", f"crm/rapor{yol}", None, sorgu or None)
        return durum, govde

    def satir(self, kullanici: str, kod: str, **sorgu) -> dict:
        durum, govde = self.oku(kullanici, "/temsilciler", **sorgu)
        self.assertEqual(durum, 200, govde)
        return next(s for s in govde["temsilciler"] if s["kod"] == kod)

    def hareket(self, tur: str, tarih: str, aday: str = "ADY-0001", yapan: str = ORTAK, **ek) -> None:
        frappe.set_user("Administrator")
        ad = frappe.db.get_value("CRM Lead", {"sp_kod": aday}, "name")
        frappe.get_doc(
            {
                "doctype": "SP CRM Hareket", "kayit_turu": "aday", "belge_turu": "CRM Lead", "belge_adi": ad,
                "tur": tur, "tarih": tarih, "yapan": yapan, "ozet": "Deneme olayı", **ek,
            }
        ).insert(ignore_permissions=True)  # fmt: skip


class TestTemsilciSayilari(TemsilciRaporuTesti):
    def test_sayilar_kayitlarin_kendisiyle_aynidir(self):
        """Beklenen sayı, kullanıcının gördüğü kayıtlar tek tek sayılarak bulunur."""
        self.ol(SAHIP)
        d = Depo(self.b)
        kullanici = d.kisi_rehberi.kullanici(SEDA)
        kendi = {(tur, k["kod"]) for tur in ("aday", "firsat", "kisi", "kurum") for k in d.liste(tur) if k["_sahip"] == kullanici}
        yapilan = [h for h in d.hareketler if h["yapan"] == kullanici and not (h["posta"] and h["posta"]["yon"] == "gelen")]
        gorevler = [g for g in d.gorevler if (g["kayit_turu"], g["kayit_kodu"]) in kendi]
        aranan = {h["kayit_kodu"] for h in d.hareketler if h["tur"] == "arama" and h["kayit_turu"] == "aday"}
        satir = self.satir(SAHIP, SEDA)
        self.assertEqual(satir["arama_sayisi"], len([h for h in yapilan if h["tur"] == "arama"]))
        self.assertEqual(satir["eposta_sayisi"], len([h for h in yapilan if h["tur"] == "eposta"]))
        self.assertEqual(
            satir["gorusme_sayisi"],
            len([h for h in yapilan if h["tur"] in ("toplanti", "ziyaret")]) + len([n for n in d.notlar if n["yazan"] == kullanici]),
        )
        self.assertEqual(satir["biten_gorev_sayisi"], len([g for g in gorevler if g["durum"] == "tamamlandi"]))
        self.assertEqual(satir["geciken_gorev_sayisi"], len([g for g in gorevler if g["durum"] == "acik" and g["bitis_tarihi"] < d.bugun]))
        beklenen = [
            a for a in d.adaylar
            if a["_sahip"] == kullanici and a["durum"] == "yeni" and a["arama"] == "aranacak" and a["kod"] not in aranan
        ]  # fmt: skip
        self.assertEqual(satir["aranmamis_aday_sayisi"], len(beklenen))
        # Örnek veri boş değildir. Böylece test sıfırları karşılaştırmaz.
        self.assertGreater(satir["arama_sayisi"], 0)
        self.assertGreater(satir["geciken_gorev_sayisi"] + satir["biten_gorev_sayisi"], 0)

    def test_tarih_araligi_yalniz_o_gunlerin_isini_sayar(self):
        for tarih in ("2026-10-31", "2026-11-01", "2026-11-30", "2026-12-01"):
            self.hareket("arama", tarih)
        once = self.satir(SAHIP, SEDA, baslangic="2026-10-31", bitis="2026-12-01")["arama_sayisi"]
        kasim = self.satir(SAHIP, SEDA, baslangic="2026-11-01", bitis="2026-11-30")["arama_sayisi"]
        self.assertEqual(once - kasim, 2)
        # Bugün 18 Kasım 2026 günüdür. Hazır dönem aynı günleri verir.
        durum, govde = self.oku(SAHIP, "/temsilciler", donem="bu-ay")
        self.assertEqual((durum, govde["donem"]), (200, {"baslangic": "2026-11-01", "bitis": "2026-11-30"}))
        self.assertEqual(self.satir(SAHIP, SEDA, donem="bu-ay")["arama_sayisi"], kasim)

    def test_gelen_eposta_temsilcinin_isi_sayilmaz(self):
        once = self.satir(SAHIP, SEDA)["eposta_sayisi"]
        self.hareket("eposta", "2026-11-10", posta_yonu="gelen")
        self.assertEqual(self.satir(SAHIP, SEDA)["eposta_sayisi"], once)
        self.hareket("eposta", "2026-11-10", posta_yonu="giden")
        self.assertEqual(self.satir(SAHIP, SEDA)["eposta_sayisi"], once + 1)

    def test_aranan_aday_hic_aranmamis_sayilmaz(self):
        once = self.satir(ORTAK, SEDA)["aranmamis_aday_sayisi"]
        self.assertGreater(once, 0)
        _, liste = self.oku(ORTAK, "/temsilci-kayitlari", olcut="aranmamis-aday", sorumlu=SEDA)
        self.hareket("arama", "2026-11-18", aday=liste["kayitlar"][0]["kayit_kodu"])
        self.assertEqual(self.satir(ORTAK, SEDA)["aranmamis_aday_sayisi"], once - 1)

    def test_sayi_ile_arkasindaki_liste_aynidir(self):
        for tarih in ("2026-11-02", "2026-11-03"):
            self.hareket("ziyaret", tarih)
        for sorgu in ({}, {"donem": "bu-ay"}):
            satir = self.satir(SAHIP, SEDA, **sorgu)
            for olcut, alan in ALANLAR.items():
                durum, govde = self.oku(SAHIP, "/temsilci-kayitlari", olcut=olcut, sorumlu=SEDA, **sorgu)
                self.assertEqual(durum, 200, govde)
                self.assertEqual((govde["toplam"], len(govde["kayitlar"])), (satir[alan], satir[alan]), f"{olcut} {sorgu}")
                self.assertTrue(all(k["kayit_kodu"] and k["kayit_adi"] for k in govde["kayitlar"]), olcut)


    def test_sorumlunun_firsat_sayisi_ilgili_firsatlari_acar(self):
        alanlar = {"acik-firsat": "acik_sayisi", "kazanilan-firsat": "kazanilan_sayisi", "kaybedilen-firsat": "kaybedilen_sayisi"}
        toplamlar = dict.fromkeys(alanlar, 0)
        for sorgu in ({}, {"donem": "bu-ay"}, {"baslangic": "2020-01-01", "bitis": "2020-12-31"}):
            durum, rapor = self.oku(SAHIP, "", **sorgu)
            self.assertEqual(durum, 200, rapor)
            for satir in rapor["sorumlular"]:
                for olcut, alan in alanlar.items():
                    durum, govde = self.oku(SAHIP, "/temsilci-kayitlari", olcut=olcut, sorumlu=satir["kod"], **sorgu)
                    self.assertEqual(durum, 200, govde)
                    self.assertEqual((govde["toplam"], len(govde["kayitlar"])), (satir[alan], satir[alan]), f"{satir['kod']} {olcut} {sorgu}")
                    self.assertTrue(all(k["kayit_turu"] == "firsat" and k["kayit_adi"] for k in govde["kayitlar"]))
                    toplamlar[olcut] += satir[alan]
        # Örnek veri boş değildir. Böylece test sıfırları karşılaştırmaz.
        self.assertTrue(all(toplamlar.values()), toplamlar)


class TestTemsilciYetkisi(TemsilciRaporuTesti):
    def test_ortak_yalniz_kendini_gorur(self):
        durum, govde = self.oku(ORTAK, "/temsilciler")
        self.assertEqual(durum, 200)
        self.assertEqual([s["kod"] for s in govde["temsilciler"]], [SEDA])
        self.assertEqual([s["kod"] for s in govde["secenekler"]], [SEDA])

    def test_yonetim_ekibi_projenin_butun_temsilcilerini_gorur(self):
        for kullanici in (SAHIP, MUHASEBE, OPERASYON):
            durum, govde = self.oku(kullanici, "/temsilciler")
            self.assertEqual(durum, 200, kullanici)
            kodlar = {s["kod"] for s in govde["temsilciler"]}
            self.assertTrue({"istoc-cozum-01", "istoc-cozum-03", SEDA} <= kodlar, kullanici)
            self.assertFalse([k for k in kodlar if k.startswith("segika")], kullanici)

    def test_lider_ekibinde_olmayan_temsilciyi_secemez(self):
        self.ol(LIDER)
        ekip = {self.b.kullanici, *Depo(self.b).kisi_rehberi.ekip}
        durum, govde = self.oku(LIDER, "/temsilciler")
        self.assertEqual((durum, len(govde["temsilciler"])), (200, len(ekip)))
        if frappe.db.get_value("SP Kullanici Profili", {"ortak_kodu": SEDA}, "kullanici") not in ekip:
            self.assertEqual(self.oku(LIDER, "/temsilciler", sorumlu=SEDA)[0], 404)

    def test_gorulmeyen_ve_oteki_projedeki_temsilci_404_doner(self):
        for kullanici, kod in ((ORTAK, "istoc-cozum-01"), (SAHIP, "segika-cozum-01"), (SAHIP, "yok")):
            for yol, ek in (
                ("", {}), ("/temsilciler", {}), ("/temsilci-kayitlari", {"olcut": "arama"}), ("/temsilci-kayitlari", {"olcut": "acik-firsat"}),
            ):  # fmt: skip
                durum, govde = self.oku(kullanici, yol, sorumlu=kod, **ek)
                self.assertEqual((durum, govde["kod"]), (404, "kayit-yok"), f"{kullanici} {yol} {kod}")

    def test_oturumu_olmayan_istek_401_alir(self):
        for yol in ("/temsilciler", "/temsilci-kayitlari"):
            self.assertEqual(self.oku("Guest", yol)[0], 401)

    def test_hatali_girdi_400_doner(self):
        for sorgu in (
            {"donem": "gelecek-ay"},
            {"donem": "bu-ay", "baslangic": "2026-11-01"},
            {"baslangic": "2026-11-01"},
            {"baslangic": "2026-02-30", "bitis": "2026-03-01"},
            {"baslangic": "2026-11-02", "bitis": "2026-11-01"},
        ):
            for yol in ("", "/temsilciler"):
                durum, govde = self.oku(SAHIP, yol, **sorgu)
                self.assertEqual((durum, govde["kod"]), (400, "aralik-gecersiz"), f"{yol} {sorgu}")
        for sorgu, kod in (({}, "olcut-gecersiz"), ({"olcut": "olmayan"}, "olcut-gecersiz"), ({"olcut": "arama"}, "sorumlu-gerekli")):
            durum, govde = self.oku(SAHIP, "/temsilci-kayitlari", **sorgu)
            self.assertEqual((durum, govde["kod"]), (400, kod), sorgu)


class TestRaporSuzgeci(TemsilciRaporuTesti):
    def test_temsilci_secimi_butun_bolumleri_suzer(self):
        self.ol(ORTAK)
        kendi = gorunum.rapor(self.b)
        self.ol(SAHIP)
        secili = gorunum.rapor(self.b, sorumlu=SEDA)
        self.assertEqual({k: secili[k] for k in ("hat", "tahmin", "sorumlular", "aday_konulari")}, {k: kendi[k] for k in ("hat", "tahmin", "sorumlular", "aday_konulari")})

    def test_aralik_kapanan_firsati_suzer_acik_firsati_suzmez(self):
        butun = gorunum.rapor(self.b)["hat"]
        self.assertEqual((butun["kazanilan_sayisi"], butun["kaybedilen_sayisi"]), (1, 1))
        eski = gorunum.rapor(self.b, baslangic="2020-01-01", bitis="2020-12-31")
        self.assertEqual((eski["hat"]["kazanilan_sayisi"], eski["hat"]["kaybedilen_sayisi"], eski["hat"]["kazanma_orani"]), (0, 0, None))
        self.assertEqual(eski["hat"]["acik_sayisi"], butun["acik_sayisi"])
        self.assertEqual((eski["kayip_nedenleri"], eski["aday_konulari"]), ([], []))
        genis = gorunum.rapor(self.b, baslangic="2026-01-01", bitis="2026-12-31")
        self.assertEqual(genis["hat"], butun)
        self.assertEqual(genis["donem"], {"baslangic": "2026-01-01", "bitis": "2026-12-31"})
