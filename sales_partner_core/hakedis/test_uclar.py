"""Uçların testleri. Frappe gerekmez. Depo bellektedir, bağlam sahtedir.

Çalıştırma: `python3 -m unittest sales_partner_core.hakedis.test_uclar`

Testler ön yüzün örnek API testlerinin karşılığıdır. Kaynak dosyalar:
`hakedis.test.ts`, `ag.test.ts`, `musteriler.test.ts`, `ortaklar.test.ts`, `odemeBelge.test.ts`,
`yonetim.test.ts`, `baglantilar.test.ts` ve `karlilik.test.ts`.
"""

from __future__ import annotations

import os
import unittest

from sales_partner_core.hakedis import ornek, uclar_hakedis as uh, uclar_kisiler as uk, uclar_odeme as uo
from sales_partner_core.hakedis.bellek import BellekDepo
from sales_partner_core.hakedis.hata import Hata

EKIM = "2026-10"


def rol_izinleri() -> dict:
    """Uygulamanın gerçek izin tablosu. Tablo `yetkiler.py` dosyasındadır. O dosya Frappe ister.

    Test dosyanın yalnız tablo bölümünü çalıştırır. Böylece tablo kopyalanmadan okunur.
    """
    yol = os.path.join(os.path.dirname(os.path.dirname(__file__)), "yetkiler.py")
    with open(yol, encoding="utf-8") as f:
        tablo_bolumu = f.read().split("\nEKRANLAR")[0]
    satirlar = [s for s in tablo_bolumu.splitlines() if not s.startswith("from sales_partner_core.baglam")]
    alan: dict = {}
    exec(compile("\n".join(satirlar), yol, "exec"), alan)  # noqa: S102  (depodaki kendi dosyamız)
    return alan["BUGUN_IZINLERI"]


IZINLER = rol_izinleri()
ORNEK_ORTAK = {"ortak": "cozum-05", "ag-lideri": "cozum-03"}


class Baglam:
    """Sahte oturum bağlamı. Alanlar `sales_partner_core.baglam.Baglam` ile aynıdır."""

    def __init__(self, rol="sahip", ortak_kodu=None, proje="istoc", ad="Murat Bey"):
        self.rol = rol
        self.proje = proje
        self.ad = ad
        self.kullanici = f"{rol}@ornek.test"
        self.personel = rol in ("sahip", "muhasebe", "operasyon")
        self.ortak_kodu = ortak_kodu
        if not self.personel and ortak_kodu is None:
            self.ortak_kodu = f"{proje}-{ORNEK_ORTAK[rol]}"


class Temel(unittest.TestCase):
    def setUp(self):
        self.depo = BellekDepo.ornekten()
        self.sahip = Baglam("sahip")
        self.muhasebe = Baglam("muhasebe")
        self.ortak = Baglam("ortak")
        self.lider = Baglam("ag-lideri")

    def hata(self, beklenen_durum, beklenen_kod, is_, *girdi, **adli):
        with self.assertRaises(Hata) as yakalanan:
            is_(self.depo, *girdi, **adli)
        self.assertEqual(yakalanan.exception.durum, beklenen_durum)
        self.assertEqual(yakalanan.exception.kod, beklenen_kod)
        return yakalanan.exception

    def govde(self, is_, *girdi, **adli):
        durum, govde = is_(self.depo, *girdi, **adli)
        self.assertEqual(durum, 200)
        return govde


# ---------------------------------------------------------------------------
# Hakediş
# ---------------------------------------------------------------------------


class Hakedis(Temel):
    def test_ay_listesi_durumu_ve_odeme_bicimini_verir(self):
        aylar = self.govde(uh.aylari_getir, self.ortak)["aylar"]
        self.assertEqual((aylar[0]["ay"], aylar[0]["durum"]), ("2026-11", "acik"))
        # Ekim 2026 durumu ay kapanışından gelir. Kapanış açık başlar.
        self.assertEqual(next(a for a in aylar if a["ay"] == EKIM)["durum"], "acik")
        self.assertEqual(next(a for a in aylar if a["ay"] == "2026-09")["durum"], "odendi")
        self.assertTrue(all(a["odeme_bicimi"] == "nakit" for a in aylar))

    def test_satirlar_ayin_icinde_birden_baslayan_numara_tasir(self):
        satirlar = self.govde(uh.ay_getir, self.ortak, ay=EKIM)["satirlar"]
        self.assertTrue(satirlar)
        self.assertEqual([s["no"] for s in satirlar], list(range(1, len(satirlar) + 1)))
        self.assertTrue(all(s["satir_turu"] == "hakedis" and s["ilgili_satir"] is None for s in satirlar))

    def test_satir_sozlesmedeki_alanlari_tasir(self):
        satir = self.govde(uh.ay_getir, self.ortak, ay=EKIM)["satirlar"][0]
        self.assertEqual((satir["ortak_adi"], satir["proje"], satir["kural_surumu"]), ("Seda Özdemir", "istoc", 1))
        self.assertNotIn("ilgili_id", satir)
        self.assertEqual([a["sira"] for a in satir["iz"]], list(range(1, len(satir["iz"]) + 1)))
        self.assertIsNone(satir["iz"][0]["kural_surumu"])
        self.assertEqual(satir["iz"][1]["kural_surumu"], 1)

    def test_geri_alma_ayri_bir_ters_kayittir_ve_eski_satiri_gosterir(self):
        govde = self.govde(uh.ay_getir, self.ortak, ay="2026-11")
        satirlar = govde["satirlar"]
        geri = next(s for s in satirlar if s["satir_turu"] == "geri_alma")
        eski = next(s for s in satirlar if s["id"] == geri["ilgili_satir"]["id"])
        self.assertEqual(eski["no"], geri["ilgili_satir"]["no"])
        self.assertEqual(geri["hakedis"], -eski["hakedis"])
        self.assertEqual(govde["ay"]["satir_sayisi"], len(satirlar))

    def test_geri_alma_satirinin_aciklamasi_iz_adimlariyla_gelir(self):
        satirlar = self.govde(uh.ay_getir, self.ortak, ay="2026-11")["satirlar"]
        geri = next(s for s in satirlar if s["satir_turu"] == "geri_alma")
        govde = self.govde(uh.aciklama_getir, self.ortak, geri["id"])
        self.assertEqual(govde["satir"]["no"], geri["no"])
        self.assertEqual([a["blok"] for a in govde["iz"]], ["olay", "geri-alma", "sonuc"])
        self.assertEqual(govde["ozet_cumlesi"], govde["iz"][-1]["aciklama"])

    def test_kadrolu_uzmanin_aylari_prim_ve_maas_tasir(self):
        aylar = self.govde(uh.aylari_getir, Baglam("ortak", "istoc-kadrolu-01"))["aylar"]
        kasim = next(a for a in aylar if a["ay"] == "2026-11")
        self.assertEqual((kasim["odeme_bicimi"], kasim["maas"], kasim["toplam_hakedis"]), ("bordro", 50000, 20973.64))

    def test_mevcut_musterinin_aylari_ucretsiz_ay_tasir(self):
        aylar = self.govde(uh.aylari_getir, Baglam("ortak", "istoc-musteri-03"))["aylar"]
        self.assertTrue(aylar)
        self.assertTrue(all(a["odeme_bicimi"] == "ucretsiz_kullanim" and a["toplam_hakedis"] == 0 for a in aylar))
        self.assertEqual(next(a for a in aylar if a["ay"] == "2026-05")["ucretsiz_ay"], 6)

    def test_sahip_bir_ortagin_satirlarini_ortak_suzgeciyle_alir(self):
        govde = self.govde(uh.ay_getir, self.sahip, ay="2026-11", ortak="istoc-cozum-05")
        self.assertEqual({s["ortak_kodu"] for s in govde["satirlar"]}, {"istoc-cozum-05"})
        self.assertEqual([s["no"] for s in govde["satirlar"]], list(range(1, len(govde["satirlar"]) + 1)))
        self.assertEqual(govde["ortak"]["kod"], "istoc-cozum-05")

    def test_uygulanan_ortak_suzgeci_geri_bildirilir(self):
        self.assertIsNone(self.govde(uh.ay_getir, self.sahip, ay="2026-11")["ortak"])
        self.assertIsNone(self.govde(uh.ay_getir, self.sahip, ay="2026-11", ortak="yok-boyle-biri")["ortak"])
        # Başka projenin ortağı süzgeç olmaz.
        self.assertIsNone(self.govde(uh.ay_getir, self.sahip, ay="2026-11", ortak="segika-cozum-05")["ortak"])
        # Ortağın süzgeci yok sayılır. Ortak yalnız kendi satırlarını alır.
        govde = self.govde(uh.ay_getir, self.ortak, ay="2026-11", ortak="istoc-cozum-01")
        self.assertEqual(govde["ortak"]["kod"], "istoc-cozum-05")
        self.assertEqual({s["ortak_kodu"] for s in govde["satirlar"]}, {"istoc-cozum-05"})

    def test_yonetim_ekibi_projenin_ayini_alir(self):
        govde = self.govde(uh.ay_getir, self.sahip, ay="2026-11")
        self.assertTrue(all(s["proje"] == "istoc" for s in govde["satirlar"]))
        self.assertEqual(govde["ay"]["satir_sayisi"], len(govde["satirlar"]))
        tarihler = [(s["tarih"], s["id"]) for s in govde["satirlar"]]
        self.assertEqual(tarihler, sorted(tarihler))
        aylar = self.govde(uh.aylari_getir, self.sahip)["aylar"]
        self.assertEqual(len(aylar), 31)
        self.assertEqual(aylar[0], govde["ay"])

    def test_ay_bicimi_yanlissa_400_doner(self):
        self.hata(400, "ay-gecersiz", uh.ay_getir, self.ortak, ay="2026-13")

    def test_baskasinin_satiri_404_doner(self):
        baskasi = next(s for s in ornek.dosya("hakedis-satirlari") if s["ortak_kodu"] == "istoc-cozum-01")
        self.hata(404, "kayit-yok", uh.aciklama_getir, self.ortak, baskasi["id"])
        segika = next(s for s in ornek.dosya("hakedis-satirlari") if s["ortak_kodu"].startswith("segika-"))
        self.hata(404, "kayit-yok", uh.aciklama_getir, self.sahip, segika["id"])
        self.assertEqual(self.govde(uh.aciklama_getir, self.sahip, baskasi["id"])["satir"]["id"], baskasi["id"])

    def test_ortak_kodu_olmayan_ortak_veri_alamaz(self):
        kodsuz = Baglam("ortak")
        kodsuz.ortak_kodu = None
        self.hata(403, "yetki-yok", uh.aylari_getir, kodsuz)
        self.hata(403, "yetki-yok", uk.musterileri_getir, kodsuz)

    def test_mevcut_musteri_odulun_nakit_karsiligini_almaz(self):
        musteri = Baglam("ortak", "istoc-musteri-03")
        oduller = self.govde(uh.odulleri_getir, musteri)["oduller"]
        self.assertTrue(oduller)
        self.assertTrue(all(o["deger"] is None and o["ortak_kodu"] == "istoc-musteri-03" for o in oduller))
        ozet = self.govde(uh.ozet_getir, musteri, izinler=IZINLER["ortak"])
        self.assertTrue(all(o["deger"] is None for o in ozet["ucretsiz_kullanim"]["son_oduller"]))

    def test_sahip_odulun_nakit_karsiligini_gorur(self):
        oduller = self.govde(uh.odulleri_getir, self.sahip)["oduller"]
        self.assertTrue(any(isinstance(o["deger"], (int, float)) and o["deger"] > 0 for o in oduller))
        self.assertTrue(all(o["ortak_kodu"].startswith("istoc-") for o in oduller))

    def test_prim_satirlari_role_gore_suzulur(self):
        kendi = self.govde(uh.primleri_getir, Baglam("ortak", "istoc-kadrolu-01"), ay="2026-11")["satirlar"]
        self.assertEqual([(k["ortak_kodu"], k["prim"]) for k in kendi], [("istoc-kadrolu-01", 20973.64)])
        hepsi = self.govde(uh.primleri_getir, self.sahip, ay="2026-11")["satirlar"]
        self.assertEqual(len(hepsi), 12)
        self.assertTrue(all(k["ortak_kodu"].startswith("istoc-") for k in hepsi))


class Ozet(Temel):
    def test_nakit_ortak_son_hareketleri_numarayla_alir(self):
        ozet = self.govde(uh.ozet_getir, self.ortak, izinler=IZINLER["ortak"])
        self.assertEqual((ozet["tur"], ozet["odeme_bicimi"]), ("ortak", "nakit"))
        self.assertEqual(ozet["son_hareketler"][0]["satir_turu"], "geri_alma")
        self.assertTrue(all(h["no"] >= 1 and len(h["ay"]) == 7 for h in ozet["son_hareketler"]))
        self.assertLessEqual(len(ozet["son_hareketler"]), 3)
        self.assertIsNone(ozet["bordro"])
        self.assertIsNone(ozet["ucretsiz_kullanim"])
        self.assertEqual(ozet["yapilacaklar"][0]["metin"], "Ekim 2026 belgenizi kesin.")

    def test_kadrolu_uzman_maas_kota_ve_prim_alir(self):
        ozet = self.govde(uh.ozet_getir, Baglam("ortak", "istoc-kadrolu-03"), izinler=IZINLER["ortak"])
        self.assertEqual(ozet["odeme_bicimi"], "bordro")
        self.assertEqual((ozet["bordro"]["kota_tamam"], ozet["bordro"]["prim"]), (False, 0))
        self.assertGreater(ozet["bordro"]["kotaya_kalan"], 0)
        self.assertEqual(len(ozet["bordro"]["son_aylar"]), 3)

    def test_mevcut_musteri_ucretsiz_ay_alir(self):
        ozet = self.govde(uh.ozet_getir, Baglam("ortak", "istoc-musteri-03"), izinler=IZINLER["ortak"])
        self.assertEqual((ozet["odeme_bicimi"], ozet["bu_ay_hakedis"], ozet["son_hareketler"]), ("ucretsiz_kullanim", 0, []))
        self.assertGreater(ozet["ucretsiz_kullanim"]["toplam_ucretsiz_ay"], 0)
        self.assertLessEqual(len(ozet["ucretsiz_kullanim"]["son_oduller"]), 3)

    def test_yonetim_ozeti_toplamlari_ve_isleri_verir(self):
        ozet = self.govde(uh.ozet_getir, self.sahip, izinler=IZINLER["sahip"])
        self.assertEqual((ozet["tur"], ozet["ay"], ozet["ay_kapanisi_durumu"]), ("yonetim", "2026-11", "acik"))
        ay = next(a for a in ornek.dosya("aylik-ozetler")["projeler"] if a["proje"] == "istoc" and a["ay"] == "2026-11")
        self.assertEqual(ozet["tahsilat"], ay["tahsilat"])
        self.assertLess(ozet["ortaklara_odenecek"], ay["ortaklara_odenecek"])
        self.assertAlmostEqual(sum(t["tutar"] for t in ozet["ortak_odemesi_turleri"]), ozet["ortaklara_odenecek"], 2)
        # Dosyada dört karar var. Ekim ödeme kararı gizlidir. Kapanış kararı kuyruğa girer.
        self.assertEqual(ozet["bekleyen_karar_sayisi"], 4)
        self.assertEqual(
            [y["metin"] for y in ozet["yapilacaklar"]],
            ["Bekleyen 4 kararı inceleyin.", "Ekim 2026 ayının kapanışını bitirin."],
        )
        self.assertEqual(ozet["yapilacaklar"][0]["kayit"], {"nesne": "karar", "kimlik": "K-AK-2026-10"})
        self.assertEqual(ozet["odeme_gunleri"][0], {"ay": EKIM, "tarih": "2026-11-30"})

    def test_operasyon_rolu_tutarlari_almaz(self):
        ozet = self.govde(uh.ozet_getir, Baglam("operasyon"), izinler=IZINLER["operasyon"])
        for alan in ("ortaklara_odenecek", "sirkete_kalan", "tahsilat", "ortak_odemesi_turleri"):
            self.assertNotIn(alan, ozet)
        self.assertIn("bekleyen_karar_sayisi", ozet)
        self.assertIn("yapilacaklar", ozet)
        muhasebe = self.govde(uh.ozet_getir, self.muhasebe, izinler=IZINLER["muhasebe"])
        self.assertIn("tahsilat", muhasebe)
        self.assertNotIn("bekleyen_karar_sayisi", muhasebe)


class Hareketler(Temel):
    def test_son_olaylar_yeni_olay_once_gelir(self):
        liste = self.govde(uh.hareketleri_getir, self.ortak, izinler=IZINLER["ortak"])["hareketler"]
        self.assertEqual(len(liste), 8)
        self.assertEqual([h["tarih"] for h in liste], sorted((h["tarih"] for h in liste), reverse=True))
        self.assertTrue(all(h["tarih"] <= "2026-11-18" and h["ortak_adi"] is None for h in liste))
        sahip = self.govde(uh.hareketleri_getir, self.sahip, sinir="20", izinler=IZINLER["sahip"])["hareketler"]
        self.assertEqual(len(sahip), 20)
        self.assertTrue(any(h["ortak_adi"] for h in sahip))

    def test_izin_yoksa_403_ve_sinir_yanlissa_400_doner(self):
        self.hata(403, "yetki-yok", uh.hareketleri_getir, self.muhasebe, izinler=IZINLER["muhasebe"])
        for sinir in ("0", "21", "abc", "2.5"):
            self.hata(400, "sinir-gecersiz", uh.hareketleri_getir, self.ortak, sinir=sinir, izinler=IZINLER["ortak"])


# ---------------------------------------------------------------------------
# Ağ, müşteriler, ortaklar, profil, bağlantılar
# ---------------------------------------------------------------------------


class Ag(Temel):
    def test_ortak_kendi_turunun_politikasini_ve_kendi_alt_agini_alir(self):
        govde = self.govde(uk.agi_getir, self.ortak)
        self.assertEqual([d["ortak_kodu"] for d in govde["dugumler"]], ["istoc-cozum-05"])
        self.assertEqual(govde["politika"]["alt_seviye_sayisi"], 2)
        self.assertEqual(govde["dugumler"][0]["tur_adi"], "Çözüm ortağı")
        self.assertIsNotNone(govde["dugumler"][0]["bu_ay_hakedis"])

    def test_ortak_baskasinin_ag_ayrintisini_goremez(self):
        self.hata(403, "yetki-yok", uk.ag_ortagini_getir, self.ortak, "istoc-elci-01")

    def test_ag_lideri_ikinci_seviyeyi_gorur_ama_musteri_adlarini_gormez(self):
        govde = self.govde(uk.ag_ortagini_getir, self.lider, "istoc-elci-03")
        self.assertEqual(govde["dugum"]["seviye"], 2)
        self.assertIsNone(govde["dugum"]["musteri_sayisi"])
        self.assertIsNone(govde["musteriler"])
        self.assertIsNotNone(govde["dugum"]["toplam_hakedis"])
        self.assertEqual([(z["ortak_kodu"], z["kendisi"]) for z in govde["ust_zincir"]], [("istoc-cozum-03", True), ("istoc-elci-01", False)])

    def test_ag_lideri_agacini_iki_seviye_gorur(self):
        kok = self.govde(uk.agi_getir, self.lider)["dugumler"][0]
        self.assertEqual({d["ortak_kodu"] for d in kok["alt_ortaklar"]}, {"istoc-elci-01", "istoc-elci-02", "istoc-musteri-01"})
        elci = next(d for d in kok["alt_ortaklar"] if d["ortak_kodu"] == "istoc-elci-01")
        self.assertEqual([d["ortak_kodu"] for d in elci["alt_ortaklar"]], ["istoc-elci-03"])
        self.assertEqual(elci["alt_ortaklar"][0]["alt_ortaklar"], [])

    def test_bilinmeyen_kod_ve_baska_proje_404_doner(self):
        self.hata(404, "kayit-yok", uk.ag_ortagini_getir, self.sahip, "istoc-yok-99")
        self.hata(404, "kayit-yok", uk.ag_ortagini_getir, self.sahip, "segika-cozum-03")

    def test_yonetim_ekibi_butun_agi_gorur(self):
        govde = self.govde(uk.agi_getir, self.sahip)
        self.assertEqual(govde["politika"]["aciklama"], "Yönetim ekibi bütün ağı görür.")
        self.assertEqual(len(govde["dugumler"]), 42)


class Musteriler(Temel):
    def test_her_musteri_odenen_toplami_ve_tanistirma_bitis_gununu_tasir(self):
        liste = self.govde(uk.musterileri_getir, self.lider)["musteriler"]
        self.assertTrue(liste)
        for m in liste:
            self.assertGreaterEqual(m["toplam_odeme"], 0)
            if m["tanistirma_tarihi"] is None:
                self.assertIsNone(m["tanistirma_bitis_tarihi"])
            else:
                self.assertGreater(m["tanistirma_bitis_tarihi"], m["tanistirma_tarihi"])

    def test_durum_suzgeci_uygulanir(self):
        liste = self.govde(uk.musterileri_getir, self.ortak, durum="ayrildi")["musteriler"]
        self.assertTrue(liste)
        self.assertTrue(all(m["durum"] == "ayrildi" for m in liste))
        self.hata(400, "durum-gecersiz", uk.musterileri_getir, self.ortak, durum="yok")

    def test_marka_elcisinin_tanistirmalari_alti_ay_sonra_biter(self):
        liste = self.govde(uk.musterileri_getir, self.sahip)["musteriler"]
        self.assertEqual(len(liste), 350)
        m = next(x for x in liste if x["tanistiran_kodu"] == "istoc-elci-01")
        ay = int(m["tanistirma_tarihi"][5:7])
        self.assertEqual(int(m["tanistirma_bitis_tarihi"][5:7]), (ay - 1 + 6) % 12 + 1)

    def test_ortak_yalniz_kendi_musterisini_gorur(self):
        liste = self.govde(uk.musterileri_getir, self.ortak)["musteriler"]
        self.assertTrue(all("istoc-cozum-05" in (m["kapatan_kodu"], m["tanistiran_kodu"]) for m in liste))
        kendi = liste[0]["kod"]
        govde = self.govde(uk.musteri_getir, self.ortak, kendi)
        self.assertTrue(govde["kapatan"]["siz"] or (govde["tanistiran"] or {}).get("siz"))
        self.hata(404, "kayit-yok", uk.musteri_getir, self.ortak, "IST-0001")
        self.hata(404, "kayit-yok", uk.musteri_odemelerini_getir, self.ortak, "IST-0001")
        self.hata(404, "kayit-yok", uk.musteri_getir, self.sahip, "SEG-0001")

    def test_musteri_ayrintisi_ve_odemeleri(self):
        govde = self.govde(uk.musteri_getir, self.sahip, "IST-0001")
        self.assertEqual(govde["musteri"]["toplam_odeme"], 44137.38)
        self.assertEqual(govde["musteri"]["toplam_hakedis"], 6620.6)
        self.assertEqual(govde["kapatan"], {"kod": "istoc-cozum-01", "ad": "Zeynep Doğan", "tur_adi": "Çözüm ortağı", "siz": False})
        self.assertIsNone(govde["tanistiran"])
        odemeler = self.govde(uk.musteri_odemelerini_getir, self.sahip, "IST-0001")["odemeler"]
        self.assertEqual([(o["id"], o["ay"]) for o in odemeler], [("IST-0001-00", "2026-10"), ("IST-0001-01", "2026-11")])


class Ortaklar(Temel):
    def test_yonetim_ekibi_ayrintiyi_alir_ortak_403_alir(self):
        for b in (self.sahip, self.muhasebe):
            govde = self.govde(uk.ortak_getir, b, "istoc-cozum-01")
            self.assertEqual(govde["ortak"]["kod"], "istoc-cozum-01")
        for b in (self.ortak, self.lider):
            self.hata(403, "yetki-yok", uk.ortak_getir, b, "istoc-cozum-01")
            self.hata(403, "yetki-yok", uk.ortaklari_getir, b)

    def test_baska_projenin_ortagi_404_doner(self):
        self.hata(404, "kayit-yok", uk.ortak_getir, self.sahip, "segika-cozum-01")
        segika = Baglam("sahip", proje="segika")
        govde = self.govde(uk.ortak_getir, segika, "segika-cozum-01")
        self.assertEqual(govde["ortak"]["proje"], "segika")
        self.assertGreater(len(govde["performans"]), 3)
        self.hata(404, "kayit-yok", uk.ortak_getir, segika, "istoc-cozum-01")

    def test_bilinen_ortagin_performans_cumleleri_aynen_yazilir(self):
        govde = self.govde(uk.ortak_getir, self.sahip, "istoc-cozum-01")
        self.assertEqual((govde["bu_ay_hakedis"], govde["toplam_hakedis"]), (3310.3, 72826.67))
        self.assertEqual(
            govde["performans"],
            [
                "Zeynep Doğan 8 Mayıs 2024 Çarşamba günü başladı.",
                "Şimdiye kadar toplam 72.826,67 ₺ hakediş kazandı.",
                "Bu ay 3.310,30 ₺ hakediş kazandı.",
                "En iyi ayı Haziran 2025 oldu.",
                "O ay 66.206,07 ₺ kazandı.",
                "2 müşteriyle çalıştı.",
                "Bu müşterilerden 2 tanesi hâlâ aktif.",
                "İlk 12 ayında 30.000 ₺ tahsilat eşiğini geçmedi.",
                "Bu yüzden 2. yıldan sonra pay almaz.",
                "Ortak şu anda pasif.",
            ],
        )

    def test_musteriler_kazanca_gore_siralanir(self):
        govde = self.govde(uk.ortak_getir, self.sahip, "istoc-cozum-01")
        self.assertEqual(
            [(m["kod"], m["ad"], m["katki"], m["durum"], m["toplam_hakedis"]) for m in govde["musteriler"]],
            [("IST-0248", "Bulut Ayakkabı", "kapatir", "aktif", 66206.07), ("IST-0001", "Arslan Elektrik", "kapatir", "aktif", 6620.6)],
        )
        liste = self.govde(uk.ortak_getir, self.sahip, "istoc-cozum-02")["musteriler"]
        self.assertGreater(len(liste), 2)
        for once, sonra in zip(liste, liste[1:]):
            self.assertGreaterEqual(once["toplam_hakedis"], sonra["toplam_hakedis"])
            if once["toplam_hakedis"] == sonra["toplam_hakedis"]:
                self.assertLessEqual(uk.tr_sira(once["ad"]), uk.tr_sira(sonra["ad"]))

    def test_cumleler_kisa_kalir_ve_noktayla_biter(self):
        for kod in ("istoc-cozum-02", "istoc-kadrolu-01", "istoc-musteri-03", "istoc-elci-06"):
            cumleler = self.govde(uk.ortak_getir, self.sahip, kod)["performans"]
            self.assertGreater(len(cumleler), 3)
            for cumle in cumleler:
                self.assertLessEqual(len(cumle.split(" ")), 15)
                self.assertTrue(cumle.endswith("."))
                self.assertNotRegex(cumle, "[;—–]")

    def test_ture_gore_cumleler(self):
        cozum = self.govde(uk.ortak_getir, self.sahip, "istoc-cozum-02")["performans"]
        self.assertIn("İlk 12 ayında en az bir ay 30.000 ₺ tahsilat eşiğini geçti.", cozum)
        self.assertNotIn("Ortak şu anda pasif.", cozum)
        kadrolu = self.govde(uk.ortak_getir, self.sahip, "istoc-kadrolu-01")["performans"]
        self.assertIn("Kotasını 20 ayda aştı.", kadrolu)
        self.assertIn("Şimdiye kadar toplam 641.263,17 ₺ prim kazandı.", kadrolu)
        self.assertFalse(any("İlk 12 ayında" in c for c in kadrolu))
        musteri = self.govde(uk.ortak_getir, self.sahip, "istoc-musteri-03")["performans"]
        self.assertTrue(any(c.endswith("ay ücretsiz kullanım kazandı.") for c in musteri))

    def test_liste_tur_ve_durum_suzgecini_uygular(self):
        hepsi = self.govde(uk.ortaklari_getir, self.sahip)["ortaklar"]
        self.assertEqual(len(hepsi), 48)
        self.assertEqual(hepsi[0]["toplam_hakedis"], 72826.67)
        elciler = self.govde(uk.ortaklari_getir, self.sahip, tur="marka-elcisi", durum="etkin")["ortaklar"]
        self.assertTrue(elciler)
        self.assertTrue(all(o["tur"] == "marka-elcisi" and o["durum"] == "etkin" for o in elciler))

    def test_ortagin_odeme_talepleri_dokumle_gelir(self):
        talepler = self.govde(uk.ortak_odemelerini_getir, self.sahip, "istoc-cozum-05")["odeme_talepleri"]
        self.assertTrue(talepler)
        self.assertEqual({t["ortak_kodu"] for t in talepler}, {"istoc-cozum-05"})
        self.assertEqual(talepler[0]["dokum"]["odenecek"], 87392.04)
        self.hata(404, "kayit-yok", uk.ortak_odemelerini_getir, self.sahip, "segika-cozum-05")


class Profil(Temel):
    def test_ortak_profilini_ve_vergi_profilini_alir(self):
        govde = self.govde(uk.profili_getir, self.ortak, eposta="seda@ornek.test")
        self.assertEqual(govde["kullanici"], {"ad": "Murat Bey", "eposta": "seda@ornek.test"})
        self.assertEqual(govde["roller"], ["ortak"])
        self.assertEqual(govde["ortak"]["ortak_kodu"], "istoc-cozum-05")
        self.assertEqual(sorted(govde["ortak"]["vergi_profili"]), ["aciklama", "ad", "belge_turu", "kod", "stopaj_orani"])
        self.assertIsNone(self.govde(uk.profili_getir, self.sahip)["ortak"])

    def test_ortak_alanlarini_degistirir_zorunlu_alan_bos_kalamaz(self):
        govde = self.govde(uk.profili_guncelle, self.ortak, govde={"alanlar": {"uzmanlik_alani": "Mobilya"}})
        self.assertEqual(govde["ortak"]["alanlar"]["uzmanlik_alani"], "Mobilya")
        self.assertEqual(self.govde(uk.profili_getir, self.ortak)["ortak"]["alanlar"]["uzmanlik_alani"], "Mobilya")
        self.assertEqual(self.depo.denetim[-1]["islem"], "profil-guncelle")
        h = self.hata(400, "alan-zorunlu", uk.profili_guncelle, self.ortak, govde={"alanlar": {"uzmanlik_alani": ""}})
        self.assertEqual(h.mesaj, "Uzmanlık alanı alanını doldurun.")
        self.hata(400, "alanlar-eksik", uk.profili_guncelle, self.ortak, govde={})
        self.hata(400, "alanlar-eksik", uk.profili_guncelle, self.ortak, govde=None)
        self.hata(403, "yetki-yok", uk.profili_guncelle, self.sahip, govde={"alanlar": {}})


class Baglantilar(Temel):
    def test_ortak_yalniz_kendi_baglantisini_ve_takip_suresini_alir(self):
        liste = self.govde(uk.baglantilari_getir, self.ortak)["baglantilar"]
        self.assertEqual([x["ortak_kodu"] for x in liste], ["istoc-cozum-05"])
        self.assertEqual(liste[0]["takip_suresi"], {"deger": 6, "birim": "ay"})

    def test_sahip_projenin_baglantilarini_ornek_verideki_sayilarla_alir(self):
        liste = self.govde(uk.baglantilari_getir, self.sahip)["baglantilar"]
        beklenen = [b for b in ornek.dosya("baglantilar") if b["ortak_kodu"].startswith("istoc-")]
        self.assertEqual(len(liste), 36)
        for uretilen, b in zip(liste, beklenen):
            self.assertEqual({a: uretilen[a] for a in b}, b)

    def test_huni_adimlari(self):
        govde = self.govde(uk.huniyi_getir, self.sahip)
        self.assertEqual(govde["baglanti_sayisi"], 36)
        adimlar = {a["adim"]: a for a in govde["adimlar"]}
        self.assertIsNone(adimlar["tiklama"]["sayi"])
        self.assertIsNone(adimlar["kayit"]["kayip"])
        self.assertEqual(adimlar["musteri"]["kayip"], adimlar["kayit"]["sayi"] - adimlar["musteri"]["sayi"])
        self.assertLessEqual(adimlar["tahsilat"]["sayi"], adimlar["musteri"]["sayi"])
        self.assertFalse(adimlar["tiklama"]["eylemler"][0]["izinli"])


# ---------------------------------------------------------------------------
# Ödemeler ve belgeler
# ---------------------------------------------------------------------------


class Odemeler(Temel):
    def test_ortak_vergi_dokumuyle_kendi_odemelerini_alir(self):
        govde = self.govde(uo.odemeleri_getir, self.ortak)
        talepler = govde["odeme_talepleri"]
        self.assertEqual({t["ortak_kodu"] for t in talepler}, {"istoc-cozum-05"})
        ekim = next(t for t in talepler if t["ay"] == EKIM)
        self.assertEqual((ekim["durum"], ekim["odeme_tarihi"]), ("bekliyor", "2026-11-30"))
        self.assertEqual(
            ekim["dokum"],
            {"kdv_haric": 72826.7, "kdv_orani": 0.2, "kdv": 14565.34, "stopaj_orani": 0, "stopaj": 0, "odenecek": 87392.04},
        )
        self.assertEqual(govde["ozet"]["yil"], 2026)
        self.assertEqual([t["ay"] for t in talepler], sorted((t["ay"] for t in talepler), reverse=True))

    def test_yonetim_ekibi_projenin_odemelerini_gorur_bordroda_dokum_bostur(self):
        talepler = self.govde(uo.odemeleri_getir, self.muhasebe)["odeme_talepleri"]
        self.assertGreater(len({t["ortak_kodu"] for t in talepler}), 5)
        self.assertTrue(all(t["ortak_kodu"].startswith("istoc-") for t in talepler))
        self.assertIsNone(next(t for t in talepler if t["odeme_bicimi"] == "bordro")["dokum"])


class Belgeler(Temel):
    PDF = {"ad": "ekim-faturasi.pdf", "tur": "application/pdf", "boyut": 8}

    def test_ortaga_kesmesi_gereken_fatura_adimlar_ve_tutarlarla_gelir(self):
        govde = self.govde(uo.belgeleri_getir, self.ortak)
        self.assertEqual(govde["ortak_belge_turu"], "fatura")
        belge = next(x for x in govde["belgeler"] if x["durum"] == "kesilmeli")
        self.assertEqual((belge["no"], belge["tur"], belge["dosya"]), ("BL-2026-10-0005", "fatura", None))
        self.assertEqual((belge["fatura"]["kdv_haric"], belge["fatura"]["kdv"], belge["fatura"]["toplam"]), (72826.7, 14565.34, 87392.04))
        self.assertEqual(belge["aciklama"], "Ekim 2026 için 87.392,04 ₺ tutarında fatura kesin.")
        self.assertEqual(
            belge["adimlar"],
            [
                "Fatura programınızda yeni bir fatura açın.",
                "Alıcı olarak iStoc Örnek Teknoloji Anonim Şirketi yazın.",
                "Hizmet adına “Ekim 2026 satış ortaklığı hakedişi” yazın.",
                "KDV hariç tutara 72.826,70 ₺ yazın.",
                "KDV oranını %20 seçin.",
                "Belgeyi kesin ve dosyasını kaydedin.",
                "Dosyayı bu sayfaya yükleyin.",
            ],
        )
        self.assertIsNone(self.govde(uo.belgeleri_getir, self.sahip)["ortak_belge_turu"])

    def test_ortak_belgeyi_yukler_ve_odemenin_belgesi_gelir(self):
        belge = self.govde(uo.belge_yukle, self.ortak, belge_no="BL-2026-10-0005", dosya=self.PDF)
        self.assertEqual(belge["durum"], "yuklendi")
        self.assertEqual(
            belge["dosya"], {"ad": "ekim-faturasi.pdf", "tur": "application/pdf", "boyut": 8, "yuklenme_tarihi": "2026-11-18"}
        )
        ekim = next(t for t in self.govde(uo.odemeleri_getir, self.ortak)["odeme_talepleri"] if t["no"] == "OT-2026-10-0005")
        self.assertEqual(ekim["belge_durumu"], "geldi")
        ozet = self.govde(uh.ozet_getir, self.ortak, izinler=IZINLER["ortak"])
        self.assertNotIn("Ekim 2026 belgenizi kesin.", [y["metin"] for y in ozet["yapilacaklar"]])

    def test_yanlis_dosyalar_turkce_mesajla_reddedilir(self):
        no = "BL-2026-10-0005"
        h = self.hata(400, "dosya-turu", uo.belge_yukle, self.ortak, belge_no=no, dosya={"ad": "not.txt", "tur": "text/plain", "boyut": 7})
        self.assertEqual(h.mesaj, "Dosya PDF, XML, JPG ya da PNG olmalı.")
        buyuk = {"ad": "buyuk.pdf", "tur": "application/pdf", "boyut": 5 * 1024 * 1024 + 1}
        self.assertEqual(self.hata(400, "dosya-buyuk", uo.belge_yukle, self.ortak, belge_no=no, dosya=buyuk).mesaj, "Dosya en çok 5 MB olmalı.")
        self.assertEqual(self.hata(400, "dosya-yok", uo.belge_yukle, self.ortak, belge_no=no, dosya=None).mesaj, "Yüklemek için bir dosya seçin.")
        self.hata(400, "belge-no-eksik", uo.belge_yukle, self.ortak, belge_no="", dosya=self.PDF)

    def test_eslesmis_belgeye_ve_baskasinin_belgesine_yuklenemez(self):
        self.hata(409, "belge-onayli", uo.belge_yukle, self.ortak, belge_no="BL-2026-09-0004", dosya=self.PDF)
        self.hata(403, "yetki-yok", uo.belge_yukle, self.sahip, belge_no="BL-2026-10-0005", dosya=self.PDF)
        self.hata(404, "kayit-yok", uo.belge_yukle, self.ortak, belge_no="BL-2026-10-0001", dosya=self.PDF)


# ---------------------------------------------------------------------------
# Ay kapanışı ve yönetimin ödeme talepleri
# ---------------------------------------------------------------------------


class Kapanis(Temel):
    def baslat(self, b=None, ay=EKIM):
        return self.govde(uo.kapanisi_baslat, b or self.sahip, ay)

    def ilerlet(self, islem, b=None, ay=EKIM):
        return self.govde(uo.kapanisi_ilerlet, b or self.sahip, ay, govde={"islem": islem})

    def test_ekim_acik_ve_kapatilabilir_baslar(self):
        k = self.govde(uo.kapanisi_getir, self.sahip, EKIM)
        beklenen = {"ay": EKIM, "durum": "acik", "kapatilabilir": True, "engeller": [], "farklar": [], "sonraki_islem": "on_kapanis", "islem_yapabilir": True}
        self.assertEqual({a: k[a] for a in beklenen}, beklenen)
        self.assertEqual([a["durum"] for a in k["gecmis"]], ["acik"])
        self.assertNotIn("proje", k)

    def test_kasim_bitmedigi_icin_kapatilamaz(self):
        k = self.govde(uo.kapanisi_getir, self.sahip, "2026-11")
        self.assertEqual((k["kapatilabilir"], k["sonraki_islem"]), (False, None))
        self.assertEqual(k["engeller"], ["Kasım 2026 ayı henüz bitmedi. Ay 30 Kasım 2026 Pazartesi günü biter."])
        h = self.hata(409, "ay-kapatilamaz", uo.kapanisi_baslat, self.sahip, "2026-11")
        self.assertEqual(h.mesaj, k["engeller"][0])

    def test_on_kapanis_farklari_toplami_duzeltir(self):
        once = self.govde(uo.kapanisi_getir, self.sahip, EKIM)
        k = self.baslat()
        self.assertEqual((k["durum"], k["sonraki_islem"], k["baslatan"], k["baslatma_tarihi"]), ("on_kapanis", "kapat", "Murat Bey", "2026-11-18"))
        self.assertEqual(len(k["farklar"]), 2)
        iade, gec = k["farklar"]
        self.assertLess(iade["fark"], 0)
        self.assertGreater(gec["fark"], 0)
        self.assertEqual(iade["aciklama"], "Bir müşteri bir faturayı iade etti. Bu faturanın hakedişi geri alındı.")
        self.assertEqual(gec["aciklama"], "Bir müşterinin ödemesi Ekim 2026 ayının son günü geldi. İlk hesapta bu ödeme yoktu.")
        self.assertAlmostEqual(iade["yeni_tutar"], iade["onceki_tutar"] + iade["fark"], 2)
        self.assertAlmostEqual(k["duzeltme_toplami"], iade["fark"] + gec["fark"], 2)
        self.assertAlmostEqual(k["toplam_hakedis"], once["toplam_hakedis"] + k["duzeltme_toplami"], 2)
        self.assertEqual([a["durum"] for a in k["gecmis"]], ["acik", "on_kapanis"])
        self.assertEqual(self.depo.denetim[-1]["islem"], "ay-kapanisi-baslat")

    def test_dort_durum_sirayla_izlenir(self):
        self.baslat()
        self.assertEqual(self.ilerlet("kapat")["durum"], "onayli")
        k = self.ilerlet("odeme_talebi_ac")
        self.assertEqual((k["durum"], k["sonraki_islem"]), ("odeme_talebi_acildi", None))
        self.assertEqual([a["durum"] for a in k["gecmis"]], ["acik", "on_kapanis", "onayli", "odeme_talebi_acildi"])
        self.assertEqual(self.govde(uo.kapanisi_getir, self.sahip, EKIM)["durum"], "odeme_talebi_acildi")
        aylar = self.govde(uh.aylari_getir, self.ortak)["aylar"]
        self.assertEqual(next(a for a in aylar if a["ay"] == EKIM)["durum"], "onayli")

    def test_sira_disi_adim_409_doner(self):
        self.hata(409, "sira-disi", uo.kapanisi_ilerlet, self.sahip, EKIM, govde={"islem": "kapat"})
        self.baslat()
        self.hata(409, "ay-acik-degil", uo.kapanisi_baslat, self.sahip, EKIM)
        self.hata(409, "sira-disi", uo.kapanisi_ilerlet, self.sahip, EKIM, govde={"islem": "odeme_talebi_ac"})

    def test_yalniz_sahip_baslatir_ve_kapatir_muhasebe_talepleri_acar(self):
        self.assertFalse(self.govde(uo.kapanisi_getir, self.muhasebe, EKIM)["islem_yapabilir"])
        self.hata(403, "yalniz-sahip", uo.kapanisi_baslat, self.muhasebe, EKIM)
        self.baslat()
        self.hata(403, "islem-yetkisi-yok", uo.kapanisi_ilerlet, self.muhasebe, EKIM, govde={"islem": "kapat"})
        self.ilerlet("kapat")
        self.assertTrue(self.govde(uo.kapanisi_getir, self.muhasebe, EKIM)["islem_yapabilir"])
        self.assertEqual(self.ilerlet("odeme_talebi_ac", self.muhasebe)["durum"], "odeme_talebi_acildi")

    def test_ortak_ve_ag_lideri_kapanisi_goremez(self):
        for b in (self.ortak, self.lider):
            self.hata(403, "yetki-yok", uo.kapanisi_getir, b, EKIM)
            self.hata(403, "yalniz-sahip", uo.kapanisi_baslat, b, EKIM)
            self.hata(403, "yetki-yok", uo.kapanisi_ilerlet, b, EKIM, govde={"islem": "kapat"})

    def test_yanlis_govde_ve_yanlis_ay_400_bilinmeyen_ay_404_doner(self):
        self.hata(400, "gecersiz-govde", uo.kapanisi_ilerlet, self.sahip, EKIM, govde={"islem": "on_kapanis"})
        self.hata(400, "gecersiz-govde", uo.kapanisi_ilerlet, self.sahip, EKIM, govde=None)
        self.hata(400, "ay-gecersiz", uo.kapanisi_getir, self.sahip, "2026-1")
        self.hata(404, "kayit-yok", uo.kapanisi_getir, self.sahip, "2020-01")

    def test_takvim_kapanis_ve_odeme_olaylarini_verir(self):
        govde = self.govde(uo.takvimi_getir, self.sahip)
        self.assertEqual((govde["ay"], govde["bugun"]), ("2026-11", "2026-11-18"))
        turler = {o["tur"] for o in govde["olaylar"]}
        self.assertTrue({"odeme_gunu", "kapanis_bekliyor", "ay_sonu"} <= turler)
        odeme = next(o for o in govde["olaylar"] if o["tur"] == "odeme_gunu")
        self.assertEqual((odeme["kimlik"], odeme["tarih"], odeme["zaman"], odeme["ilgili_ay"]), ("odeme-2026-10", "2026-11-30", "gelecek", EKIM))
        self.assertEqual([o["tarih"] for o in govde["olaylar"]], sorted(o["tarih"] for o in govde["olaylar"]))
        self.baslat()
        adimlar = [o for o in self.govde(uo.takvimi_getir, self.sahip)["olaylar"] if o["tur"] == "kapanis_adimi"]
        self.assertEqual([(o["kapanis_durumu"], o["kisi"], o["zaman"]) for o in adimlar], [("on_kapanis", "Murat Bey", "bugun")])
        self.hata(403, "yetki-yok", uo.takvimi_getir, self.ortak)
        self.hata(400, "ay-gecersiz", uo.takvimi_getir, self.sahip, ay="kasim")


class YonetimOdemeleri(Temel):
    def talepleri_ac(self):
        uo.kapanisi_baslat(self.depo, self.sahip, EKIM)
        uo.kapanisi_ilerlet(self.depo, self.sahip, EKIM, govde={"islem": "kapat"})
        uo.kapanisi_ilerlet(self.depo, self.sahip, EKIM, govde={"islem": "odeme_talebi_ac"})

    def test_ay_verilmezse_ekim_doner_talepler_acilmadiysa_liste_bostur(self):
        govde = self.govde(uo.yonetim_odemelerini_getir, self.sahip)
        beklenen = {"ay": EKIM, "ay_kapanisi_durumu": "acik", "talepler_acik": False, "odeme_talepleri": [], "toplu_onay_yapabilir": False}
        self.assertEqual({a: govde[a] for a in beklenen}, beklenen)

    def test_eski_aylarin_talepleri_kdv_ve_stopaj_ayrintisiyla_gelir(self):
        govde = self.govde(uo.yonetim_odemelerini_getir, self.sahip, ay="2026-09")
        self.assertTrue(govde["talepler_acik"])
        fatura = next(t for t in govde["odeme_talepleri"] if t["belge_turu"] == "fatura")
        self.assertEqual((fatura["kdv_orani"], fatura["stopaj_tutari"]), (0.2, 0))
        self.assertAlmostEqual(fatura["kdv_tutari"], fatura["kdv_haric_tutar"] * 0.2, 2)
        self.assertAlmostEqual(fatura["odenecek_tutar"], fatura["kdv_haric_tutar"] + fatura["kdv_tutari"], 2)
        self.assertTrue(fatura["vergi_cumlesi"].startswith("KDV hariç tutar "))
        self.assertIn("Yüzde 20 KDV olarak", fatura["vergi_cumlesi"])
        self.assertIn("Stopaj yok.", fatura["vergi_cumlesi"])
        bordro = next(t for t in govde["odeme_talepleri"] if t["odeme_bicimi"] == "bordro")
        self.assertEqual((bordro["belge_turu"], bordro["kdv_tutari"]), ("bordro", 0))
        serbest = next(t for t in govde["odeme_talepleri"] if t["belge_turu"] == "serbest_meslek_makbuzu")
        self.assertIn("Stopaj oranını muhasebe belirleyecek.", serbest["vergi_cumlesi"])

    def test_on_kapanis_farki_talebin_tutarina_yansir(self):
        fark = self.govde(uo.kapanisi_baslat, self.sahip, EKIM)["farklar"][0]
        uo.kapanisi_ilerlet(self.depo, self.sahip, EKIM, govde={"islem": "kapat"})
        uo.kapanisi_ilerlet(self.depo, self.sahip, EKIM, govde={"islem": "odeme_talebi_ac"})
        govde = self.govde(uo.yonetim_odemelerini_getir, self.sahip)
        talep = next(t for t in govde["odeme_talepleri"] if t["ortak_kodu"] == fark["ortak_kodu"])
        self.assertEqual(talep["kdv_haric_tutar"], fark["yeni_tutar"])
        self.assertTrue(govde["toplu_onay_yapabilir"])

    def test_suzgecler_sunucuda_uygulanir(self):
        self.talepleri_ac()
        govde = self.govde(uo.yonetim_odemelerini_getir, self.sahip, belge="geldi", durum="bekliyor")
        self.assertGreater(govde["talep_sayisi"], 0)
        self.assertTrue(all(t["belge_durumu"] == "geldi" and t["durum"] == "bekliyor" for t in govde["odeme_talepleri"]))
        self.hata(400, "durum-gecersiz", uo.yonetim_odemelerini_getir, self.sahip, durum="yok")
        self.hata(400, "belge-gecersiz", uo.yonetim_odemelerini_getir, self.sahip, belge="yok")

    def test_sahip_bekleyenleri_toplu_onaylar_ikinci_onay_409_doner(self):
        self.talepleri_ac()
        liste = self.govde(uo.yonetim_odemelerini_getir, self.sahip)
        nolar = [t["no"] for t in liste["odeme_talepleri"] if t["durum"] == "bekliyor"]
        self.assertEqual(len(nolar), 28)
        sonuc = self.govde(uo.odemeleri_toplu_onayla, self.sahip, govde={"nolar": nolar})
        self.assertEqual(sonuc["onaylanan_sayisi"], len(nolar))
        self.assertAlmostEqual(sonuc["onaylanan_toplam"], liste["bekleyen_toplam"], 2)
        sonra = self.govde(uo.yonetim_odemelerini_getir, self.sahip)
        self.assertEqual((sonra["bekleyen_sayisi"], sonra["toplu_onay_yapabilir"]), (0, False))
        self.assertTrue(all(t["durum"] == "onaylandi" and t["secenekler"] == [] for t in sonra["odeme_talepleri"]))
        self.hata(409, "talep-beklemiyor", uo.odemeleri_toplu_onayla, self.sahip, govde={"nolar": nolar})

    def test_tek_talep_bekletilir_sonra_onaylanir(self):
        self.talepleri_ac()
        no = self.govde(uo.yonetim_odemelerini_getir, self.sahip)["odeme_talepleri"][0]["no"]
        bekletilen = self.govde(uo.odemeyi_isle, self.sahip, no, govde={"islem": "beklet"})
        self.assertEqual((bekletilen["durum"], bekletilen["secenekler"]), ("bekletildi", ["onayla"]))
        self.hata(409, "islem-yapilamaz", uo.odemeyi_isle, self.sahip, no, govde={"islem": "beklet"})
        ortak = Baglam("ortak", bekletilen["ortak_kodu"])
        kendi = next(t for t in self.govde(uo.odemeleri_getir, ortak)["odeme_talepleri"] if t["no"] == no)
        self.assertEqual(kendi["durum"], "bekliyor")
        onaylanan = self.govde(uo.odemeyi_isle, self.sahip, no, govde={"islem": "onayla"})
        self.assertEqual((onaylanan["durum"], onaylanan["secenekler"]), ("onaylandi", []))
        self.hata(400, "gecersiz-govde", uo.odemeyi_isle, self.sahip, no, govde={"islem": "sil"})

    def test_muhasebe_onaylayamaz_ortak_goremez_kapali_ayin_talebi_404_doner(self):
        no = "OT-2026-10-0001"
        self.hata(404, "kayit-yok", uo.odemeyi_isle, self.sahip, no, govde={"islem": "onayla"})
        self.talepleri_ac()
        govde = self.govde(uo.yonetim_odemelerini_getir, self.muhasebe)
        self.assertFalse(govde["toplu_onay_yapabilir"])
        self.assertTrue(all(t["secenekler"] == [] for t in govde["odeme_talepleri"]))
        self.hata(403, "yalniz-sahip", uo.odemeleri_toplu_onayla, self.muhasebe, govde={"nolar": [no]})
        self.hata(403, "yalniz-sahip", uo.odemeyi_isle, self.muhasebe, no, govde={"islem": "onayla"})
        self.hata(403, "yetki-yok", uo.yonetim_odemelerini_getir, self.ortak)
        self.hata(400, "gecersiz-govde", uo.odemeleri_toplu_onayla, self.sahip, govde={"nolar": []})
        segika = next(t["no"] for t in ornek.dosya("odeme-talepleri") if t["ay"] == "2026-09" and t["ortak_kodu"].startswith("segika-"))
        self.hata(404, "kayit-yok", uo.odemeyi_isle, self.sahip, segika, govde={"islem": "onayla"})


class Vergi(Temel):
    def test_yasal_bicim_kdv_stopaj_ve_belge_turu_sunucudan_gelir(self):
        profiller = {p["kod"]: p for p in self.govde(uo.vergi_profillerini_getir, self.sahip)["profiller"]}
        fatura = profiller["fatura"]
        self.assertEqual(
            (fatura["hukuki_bicim"], fatura["kdv_orani"], fatura["stopaj_orani"], fatura["belge_turu"]), ("Şirket", 0.2, 0, "fatura")
        )
        self.assertGreater(fatura["ortak_sayisi"], 0)
        self.assertIsNone(profiller["serbest-meslek"]["stopaj_orani"])
        self.assertEqual(sum(p["ortak_sayisi"] for p in profiller.values()), 48)
        self.assertTrue(fatura["eylemler"][3]["izinli"])
        operasyon = self.govde(uo.vergi_profillerini_getir, Baglam("operasyon"))["profiller"][0]
        self.assertFalse(operasyon["eylemler"][3]["izinli"])

    def test_ortak_vergi_profillerini_goremez(self):
        self.hata(403, "yetki-yok", uo.vergi_profillerini_getir, self.ortak)


class Karlilik(Temel):
    def test_yonetim_karliligi_alir_ortak_403_alir(self):
        for b in (self.sahip, self.muhasebe):
            govde = self.govde(uo.karliligi_getir, b)
            self.assertEqual((govde["proje"], govde["proje_adi"], len(govde["satirlar"]), govde["toplam"]["tur"]), ("istoc", "iStoc", 4, "toplam"))
        for b in (self.ortak, self.lider):
            self.hata(403, "yetki-yok", uo.karliligi_getir, b)

    def test_satirlar_ornek_veriyle_ayni_ve_mutabik(self):
        for proje in ("istoc", "segika"):
            govde = self.govde(uo.karliligi_getir, Baglam("sahip", proje=proje))
            beklenen = [{a: d for a, d in k.items() if a != "proje"} for k in ornek.dosya("karlilik") if k["proje"] == proje]
            self.assertEqual(govde["satirlar"], beklenen)
            kalanlar = [o["sirkete_kalan"] for o in govde["ortaklar"]]
            self.assertEqual(kalanlar, sorted(kalanlar, reverse=True))
            for s in beklenen:
                turunkiler = [o for o in govde["ortaklar"] if o["tur"] == s["tur"]]
                self.assertAlmostEqual(sum(o["ciro"] for o in turunkiler), s["ciro"], 1)
                self.assertAlmostEqual(sum(o["ortak_maliyeti"] for o in turunkiler), s["ortak_maliyeti"], 1)
                self.assertEqual(sum(o["musteri_sayisi"] for o in turunkiler), s["musteri_sayisi"])
            aylar = [a["ay"] for a in govde["aylar"]]
            self.assertEqual((aylar[0], aylar[-1]), (govde["donem_baslangic"], "2026-11"))
            self.assertEqual(aylar, sorted(set(aylar)))
            toplam = next(p for p in ornek.dosya("aylik-ozetler")["proje_toplamlari"] if p["proje"] == proje)
            self.assertLessEqual(abs(sum(a["ciro"] for a in govde["aylar"]) - toplam["ciro"]), 1)
            aylik = sum(a["ortak_maliyeti"] for a in govde["aylar"])
            self.assertLessEqual(abs(aylik - sum(o["ortak_maliyeti"] for o in govde["ortaklar"])), 1)


if __name__ == "__main__":
    unittest.main()
