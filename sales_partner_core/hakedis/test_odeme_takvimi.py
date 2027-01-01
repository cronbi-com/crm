"""Ödeme takviminin testleri: denetim, bölme, yürürlük, plan, iade, devir, iz ve kurulum. Frappe gerekmez.

Çalıştırma: `python3 -m unittest sales_partner_core.hakedis.test_odeme_takvimi`
"""

from __future__ import annotations

import copy
import random
import unittest
from decimal import Decimal

from sales_partner_core.hakedis import kapanis, kurulum, motor, odeme_plani, olaylar, taksit, vergi
from sales_partner_core.hakedis import uclar_hakedis as uh
from sales_partner_core.hakedis import uclar_kurallar as uc
from sales_partner_core.hakedis import uclar_odeme as uo
from sales_partner_core.hakedis.bellek import BellekDepo
from sales_partner_core.hakedis.gorunum import Gorunum
from sales_partner_core.hakedis.hata import Hata
from sales_partner_core.hakedis.test_uclar import Baglam

YETMIS_OTUZ = {"taksitler": [{"oran": 0.7, "gun": 14}, {"oran": 0.3, "gun": 60}]}
ESKI = {"ilk_odeme_orani": 0.7, "ilk_odeme_gunu": 14, "kalan_odeme_gunu": 60, "asgari_tutar": None}
SAHIP = Baglam("sahip")


def takvim(*taksitler, **alanlar) -> dict:
    return {"taksitler": [{"oran": o, "gun": g} for o, g in taksitler], **alanlar}


def kural(surum: int, tarih, durum="yururlukte", oran=0.1, ayarlar=YETMIS_OTUZ, **alanlar) -> dict:
    bloklar = [{"tur": "taban-oran", "ayarlar": {"kapatir": oran}}, {"tur": "kidem", "ayarlar": {"kapatir": [oran]}}]
    if ayarlar is not None:
        bloklar.append({"tur": "odeme-takvimi", "ayarlar": ayarlar})
    return {
        "proje": "istoc", "tur": "cozum-ortagi", "surum": surum, "durum": durum, "yururluk_tarihi": tarih,
        "aciklama": "", "degisiklikler": [], "son_senaryo_no": None, "bloklar": bloklar, **alanlar,
    }  # fmt: skip


def depo_kur(*kurallar, bugun="2026-11-10") -> BellekDepo:
    """Tek ortaklı ve tek müşterili küçük depo. Hakediş ödemenin %10 kısmıdır."""
    d = BellekDepo(bugun)
    ornek = BellekDepo.ornekten()
    d._turler, d._kural_bloklari = copy.deepcopy(ornek._turler), ornek._kural_bloklari
    d._vergi_profilleri = ornek._vergi_profilleri
    sablon = next(o for o in ornek._ortaklar if o["kod"] == "istoc-cozum-01")
    d._ortaklar = [{**copy.deepcopy(sablon), "kod": "O1", "ad": "Ortak Bir", "baslangic_tarihi": "2026-01-01"}]
    d._kural_setleri = [copy.deepcopy(k) for k in (kurallar or (kural(1, "2026-01-01"),))]
    d._dizinle()
    olaylar.satis_isle(d, {
        "kod": "M1", "ad": "Müşteri Bir", "proje": "istoc", "paket": "x", "aylik_fiyat": 1, "kapatan_kodu": "O1",
        "satis_tarihi": "2026-01-05",
    })  # fmt: skip
    return d


def ode(d, kimlik="P1", tarih="2026-11-05", tutar=10000.0):
    return olaylar.odeme_isle(d, {"id": kimlik, "musteri_kodu": "M1", "tarih": tarih, "tutar": tutar})


def ay_ac(d, ay="2026-11", gun=None):
    """Ayı kapatır ve ödeme taleplerini açar."""
    d._bugun = gun or d._bugun
    uo.kapanisi_baslat(d, SAHIP, ay)
    uo.kapanisi_ilerlet(d, SAHIP, ay, {"islem": "kapat"})
    uo.kapanisi_ilerlet(d, SAHIP, ay, {"islem": "odeme_talebi_ac"})


def talepler(d) -> list:
    return [(t["ay"], t["odeme_tarihi"], t["tutar"], t["durum"]) for t in sorted(d.odeme_talepleri(), key=lambda t: (t["odeme_tarihi"], t["no"])) if t["tutar"] > 0]


def onayla(d, tarih):
    no = next(t["no"] for t in d.odeme_talepleri() if t["odeme_tarihi"] == tarih and t["tutar"] > 0 and t["durum"] == "bekliyor")
    return uo.odemeyi_isle(d, SAHIP, no, {"islem": "onayla"})[1]


def taksitler(d, kimlik=None) -> list:
    g = Gorunum(d, "istoc")
    s = next(s for s in g.butun_satirlar if s.get("satir_turu") != "geri_alma" and (kimlik is None or s["odeme_kimligi"] == kimlik))
    return g.odeme_plani.satir_plani(s)["taksitler"]


class Denetim(unittest.TestCase):
    def ret(self, ayarlar, parca):
        with self.assertRaises(Hata) as h:
            taksit.denetle(ayarlar)
        self.assertEqual((h.exception.durum, h.exception.kod), (400, "takvim-gecersiz"))
        self.assertIn(parca, h.exception.mesaj)

    def test_yetmis_otuz_kabul_edilir_ve_varsayilanlar_dolar(self):
        self.assertEqual(
            taksit.denetle(YETMIS_OTUZ), {"olay": "musteri_odemesi", "kosul": "iade_yoksa", **YETMIS_OTUZ, "asgari_tutar": None}
        )

    def test_eski_iki_taksitli_ayar_okunur(self):
        self.assertEqual(taksit.denetle(ESKI), taksit.denetle(YETMIS_OTUZ))
        self.assertEqual(taksit.denetle({"ilk_odeme_orani": 1, "ilk_odeme_gunu": 10})["taksitler"], [{"oran": 1, "gun": 10}])

    def test_toplam_yuzde_yuz_degilse_reddedilir(self):
        self.ret(takvim((0.7, 14), (0.2, 60)), "Taksitlerin toplamı %100 olmalı. Şimdi toplam %90.")
        self.ret(takvim((0.7, 14), (0.4, 60)), "%110")
        self.ret(takvim((0.3333, 1), (0.3333, 2), (0.3333, 3)), "%99,99")

    def test_oran_gun_ve_sayi_sinirlari(self):
        for oran in (0, -0.1, 1.1, "0.7", True, None, float("nan")):
            self.ret(takvim((oran, 14), (0.3, 60)), "1. taksitin oranı")
        self.ret(takvim((0.33333, 14), (0.66667, 60)), "en çok iki basamak")
        for gun in (0, -1, 1.5, "14", None, True):
            self.ret(takvim((1, gun)), "1. taksitin günü")
        self.ret(takvim((0.5, 14), (0.5, 14)), "önceki taksitin gününden sonra")
        self.ret(takvim((1, 366)), "en çok 365")
        self.ret({"taksitler": []}, "En az bir taksit")
        self.ret(takvim(*[(0.1, i) for i in range(1, 8)]), "En çok 6 taksit")
        self.ret({**YETMIS_OTUZ, "olay": "dolunay"}, "olayı seçin")
        self.ret({**YETMIS_OTUZ, "kosul": "yok"}, "iade yoksa")
        self.ret({**YETMIS_OTUZ, "asgari_tutar": -1}, "Asgari")
        self.ret({**YETMIS_OTUZ, "baska": 1}, "bilinmeyen")
        self.ret({}, "1. taksitin günü")


class Bolme(unittest.TestCase):
    def test_bolunme_ve_kurus_farki_son_taksitte(self):
        self.assertEqual(taksit.bol(1000, [0.7, 0.3]), [700.0, 300.0])
        self.assertEqual(taksit.bol(100.01, [0.7, 0.3]), [70.01, 30.0])
        self.assertEqual(taksit.bol(100, [0.3333, 0.3333, 0.3334]), [33.33, 33.33, 33.34])
        self.assertEqual(taksit.bol(0.03, [0.1667] * 5 + [0.1665]), [0.01, 0.01, 0.01, 0.0, 0.0, 0.0])
        self.assertEqual(taksit.bol(12.34, [1]), [12.34])

    def test_toplam_her_zaman_korunur(self):
        for kurus in range(0, 3000, 7):
            paylar = taksit.bol(kurus / 100, [0.15, 0.35, 0.5])
            self.assertEqual(sum(Decimal(str(p)) for p in paylar), Decimal(kurus) / 100)
            self.assertTrue(all(p >= 0 for p in paylar))

    def test_vade_olaydan_sayilir(self):
        t = taksit.denetle(YETMIS_OTUZ)
        self.assertEqual(taksit.vade(t, "2026-11-05", "2026-11", 14), "2026-11-19")
        self.assertEqual(taksit.vade({**t, "olay": "ay_kapanisi"}, "2026-11-05", "2026-11", 14), "2026-12-14")


class Yururluk(unittest.TestCase):
    def test_onayli_surum_gunu_gelince_gecerli_olur(self):
        kurallar = [kural(1, "2026-01-01", ayarlar=None), kural(2, "2026-11-15", "onayli", oran=0.2, yayin_zamani="2026-11-01T09:00:00")]
        once = [k["durum"] for k in motor.guncel_durumlar(kurallar, "2026-11-14")]
        sonra = [k["durum"] for k in motor.guncel_durumlar(kurallar, "2026-11-15")]
        self.assertEqual((once, sonra), (["yururlukte", "onayli"], ["eski", "yururlukte"]))
        self.assertEqual([k["durum"] for k in kurallar], ["yururlukte", "onayli"])

    def test_iki_onayli_surumden_yenisi_gecerli_olur_ve_gelecek_surum_bekler(self):
        kurallar = [kural(1, "2026-01-01"), kural(2, "2026-02-01", "onayli"), kural(3, "2026-03-01", "onayli"), kural(4, "2027-01-01", "onayli")]
        self.assertEqual([k["durum"] for k in motor.guncel_durumlar(kurallar, "2026-03-01")], ["eski", "eski", "yururlukte", "onayli"])

    def test_ay_ortasinda_degisen_kural_yalniz_yeni_odemeye_uygulanir(self):
        d = depo_kur(kural(1, "2026-01-01", ayarlar=None), kural(2, "2026-11-15", "onayli", oran=0.2, yayin_zamani="x"), bugun="2026-11-20")
        ode(d, "P1", "2026-11-14")
        ode(d, "P2", "2026-11-15")
        satirlar = {s["odeme_kimligi"]: s for s in d.hakedis_satirlari()}
        self.assertEqual([(satirlar[k]["kural_surumu"], satirlar[k]["hakedis"]) for k in ("P1", "P2")], [(1, 1000.0), (2, 2000.0)])
        self.assertNotIn("odeme_takvimi", satirlar["P1"])
        self.assertEqual(satirlar["P2"]["odeme_takvimi"], taksit.denetle(YETMIS_OTUZ))

    def test_panelden_yayinlanan_ilk_surum_gecmise_uygulanmaz(self):
        d = depo_kur(kural(1, "2026-11-15", "onayli", yayin_zamani="x"), bugun="2026-11-20")
        self.assertEqual(ode(d, "P1", "2026-11-14")["satirlar"], [])
        self.assertEqual(len(ode(d, "P2", "2026-11-15")["satirlar"]), 1)

    def test_uclar_gunu_gelen_surumu_yururlukte_gosterir(self):
        d = depo_kur(kural(1, "2026-01-01"), kural(2, "2026-11-15", "onayli"), bugun="2026-11-15")
        tur = uc.tur_getir(d, SAHIP, "cozum-ortagi")[1]
        self.assertEqual(tur["tur"]["gecerli_kural_seti"]["surum"], 2)
        self.assertEqual([k["durum"] for k in tur["kural_setleri"]], ["yururlukte", "eski"])
        self.assertEqual(uc.kural_seti_getir(d, SAHIP, "cozum-ortagi", "2")[1]["durum"], "yururlukte")

    def test_surum_degisince_kesinlesen_satir_degismez(self):
        d = depo_kur(kural(1, "2026-01-01"), kural(2, "2026-12-01", "onayli", oran=0.5, ayarlar=takvim((1, 5)), yayin_zamani="x"))
        ode(d)
        ay_ac(d, gun="2026-12-02")
        satir = copy.deepcopy(d.hakedis_satirlari()[0])
        self.assertEqual((satir["kural_surumu"], satir["hakedis"]), (1, 1000.0))
        ode(d, "P2", "2026-12-02")
        self.assertEqual(d.hakedis_satirlari()[0], satir)
        self.assertEqual([t["tutar"] for t in taksitler(d, "P1")], [700.0, 300.0])
        self.assertEqual([t["tutar"] for t in taksitler(d, "P2")], [5000.0])


class Plan(unittest.TestCase):
    def test_tutar_kesinlesmeden_taksit_odenebilir_olmaz(self):
        d = depo_kur(bugun="2026-11-30")
        ode(d)
        # İlk vade 19 Kasım'dır ve geçti. Ay kapanmadığı için ödeme önerilmez.
        self.assertEqual([(t["vade"], t["durum"], t["odeme_tarihi"]) for t in taksitler(d)], [("2026-11-19", "tutar_bekliyor", None), ("2027-01-04", "tutar_bekliyor", None)])
        self.assertIn("Tutar kesinleşince ödenir.", taksitler(d)[0]["aciklama"])
        self.assertEqual(d.odeme_talepleri(), [])
        d._bugun = "2026-12-02"
        uo.kapanisi_baslat(d, SAHIP, "2026-11")
        self.assertEqual({t["durum"] for t in taksitler(d)}, {"talep_bekliyor"})
        self.assertEqual(d.odeme_talepleri(), [])

    def test_talepler_vadeye_gore_acilir_ve_erken_vade_acilis_gunune_kayar(self):
        d = depo_kur()
        ode(d)
        ay_ac(d, gun="2026-12-02")
        self.assertEqual(talepler(d), [("2026-11", "2026-12-02", 700.0, "bekliyor"), ("2026-11", "2027-01-04", 300.0, "bekliyor")])
        self.assertEqual([t["durum"] for t in taksitler(d)], ["odenebilir", "vade_bekliyor"])
        govde = uo.yonetim_odemelerini_getir(d, SAHIP, "2026-11")[1]
        self.assertEqual([t["tutar"] for t in govde["odeme_talepleri"]], [700.0])
        self.assertEqual((govde["bekleyen_sayisi"], govde["planlanan_toplam"]), (1, 300.0))
        self.assertEqual([(t["vadesi_geldi"], t["secenekler"]) for t in govde["planlanan_talepler"]], [(False, [])])
        self.assertEqual(govde["odeme_talepleri"][0]["taksitler"], [{"satir_id": "HS-000001", "sira": 1, "tutar": 700.0}])

    def test_vadesi_gelmeyen_talep_onaylanamaz_ve_gunu_gelince_onaylanir(self):
        d = depo_kur()
        ode(d)
        ay_ac(d, gun="2026-12-02")
        ileri = next(t["no"] for t in d.odeme_talepleri() if t["odeme_tarihi"] == "2027-01-04")
        for is_ in (lambda: uo.odemeyi_isle(d, SAHIP, ileri, {"islem": "onayla"}), lambda: uo.odemeleri_toplu_onayla(d, SAHIP, {"nolar": [ileri]})):
            with self.assertRaises(Hata) as h:
                is_()
            self.assertEqual((h.exception.durum, h.exception.kod), (409, "vade-gelmedi"))
        d._bugun = "2027-01-04"
        self.assertEqual(uo.yonetim_odemelerini_getir(d, SAHIP, "2026-12")[1]["diger_aylar"], [{"ay": "2026-11", "talep_sayisi": 2, "toplam": 1000.0}])
        self.assertEqual(uo.odemeyi_isle(d, SAHIP, ileri, {"islem": "onayla"})[1]["durum"], "onaylandi")

    def test_onayi_yalniz_sahip_verir(self):
        d = depo_kur()
        ode(d)
        ay_ac(d, gun="2026-12-02")
        no = d.odeme_talepleri()[0]["no"]
        for rol in ("muhasebe", "operasyon"):
            with self.assertRaises(Hata) as h:
                uo.odemeyi_isle(d, Baglam(rol), no, {"islem": "onayla"})
            self.assertEqual(h.exception.durum, 403)
        with self.assertRaises(Hata) as h:
            uo.yonetim_odemelerini_getir(d, Baglam("ortak", "O1"), "2026-11")
        self.assertEqual(h.exception.durum, 403)

    def test_takvim_yoksa_ay_sonu_odemesi_surer(self):
        d = depo_kur(kural(1, "2026-01-01", ayarlar=None))
        ode(d)
        ay_ac(d, gun="2026-12-02")
        self.assertEqual(talepler(d), [("2026-11", "2026-12-31", 1000.0, "bekliyor")])
        ay = uh.ay_getir(d, Baglam("ortak", "O1"), ay="2026-11")[1]
        self.assertIsNone(ay["satirlar"][0]["odeme_plani"])
        self.assertEqual(ay["ay"]["odeme_tarihi"], "2026-12-31")
        # Ay sonu talebi eskisi gibi ödeme gününden önce onaylanır.
        self.assertEqual(onayla(d, "2026-12-31")["durum"], "onaylandi")

    def test_tek_ve_uc_taksit_ve_ay_kapanisi_olayi(self):
        d = depo_kur(kural(1, "2026-01-01", ayarlar=takvim((1, 30))))
        ode(d)
        ay_ac(d, gun="2026-12-02")
        self.assertEqual(talepler(d), [("2026-11", "2026-12-05", 1000.0, "bekliyor")])
        d = depo_kur(kural(1, "2026-01-01", ayarlar=takvim((0.3333, 10), (0.3333, 20), (0.3334, 40), olay="ay_kapanisi")))
        ode(d, tutar=1000.1)
        ay_ac(d, gun="2026-12-02")
        self.assertEqual([t[1:3] for t in talepler(d)], [("2026-12-10", 33.33), ("2026-12-20", 33.33), ("2027-01-09", 33.35)])

    def test_ayni_gunun_taksitleri_tek_talepte_toplanir_ve_iki_kez_calisma_degistirmez(self):
        d = depo_kur()
        ode(d, "P1", "2026-11-03")
        ode(d, "P2", "2026-11-05", 5000.0)
        ay_ac(d, gun="2026-12-02")
        self.assertEqual([t[1:3] for t in talepler(d)], [("2026-12-02", 1050.0), ("2027-01-02", 300.0), ("2027-01-04", 150.0)])
        once = copy.deepcopy(d.odeme_talepleri())
        self.assertEqual(odeme_plani.esitle(d, Gorunum(d, "istoc")), [])
        self.assertEqual(d.odeme_talepleri(), once)

    def test_asgari_tutarin_alti_sonraki_odemeye_eklenir(self):
        d = depo_kur(kural(1, "2026-01-01", ayarlar={**YETMIS_OTUZ, "asgari_tutar": 500}))
        ode(d)
        ay_ac(d, gun="2026-12-02")
        self.assertEqual(talepler(d), [("2026-11", "2026-12-02", 700.0, "bekliyor")])
        self.assertEqual([t["durum"] for t in taksitler(d)], ["odenebilir", "sonraya_kaldi"])
        ode(d, "P2", "2026-12-02")
        ay_ac(d, "2026-12", "2027-01-05")
        self.assertEqual([t[2] for t in talepler(d)], [700.0, 1000.0])

    def test_ortak_ayi_taksitin_gununu_ve_durumunu_gosterir(self):
        d = depo_kur()
        ode(d)
        ay_ac(d, gun="2026-12-02")
        onayla(d, "2026-12-02")
        ortak = Baglam("ortak", "O1")
        d._bugun = "2027-01-02"
        ay = uh.ay_getir(d, ortak, ay="2026-11")[1]
        self.assertEqual((ay["ay"]["odeme_tarihi"], ay["ay"]["durum"]), ("2027-01-04", "onayli"))
        plan = ay["satirlar"][0]["odeme_plani"]
        self.assertEqual((plan["olay"], plan["kosul"], plan["kural_surumu"]), ("musteri_odemesi", "iade_yoksa", 1))
        self.assertNotIn("odeme_takvimi", ay["satirlar"][0])
        govde = uo.odemeleri_getir(d, ortak)[1]
        self.assertEqual((len(govde["odeme_talepleri"]), govde["devreden_bakiye"]), (2, 0))
        self.assertEqual(govde["odeme_talepleri"][0]["plan_turu"], "taksit")


class Iade(unittest.TestCase):
    def hazir(self, *kurallar):
        d = depo_kur(*kurallar)
        ode(d)
        ay_ac(d, gun="2026-12-02")
        return d

    def bakiye(self, d):
        return uo.yonetim_odemelerini_getir(d, SAHIP, "2026-11")[1]["devreden_bakiyeler"]

    def test_acik_ayda_kismi_iade_hakedisi_azaltir(self):
        d = depo_kur()
        ode(d)
        olaylar.iade_isle(d, "P1", 4000, "I1")
        self.assertEqual([(s["odeme_tutari"], s["hakedis"]) for s in d.hakedis_satirlari()], [(6000.0, 600.0)])

    def test_ilk_taksitten_once_tam_iade_butun_taksitleri_iptal_eder(self):
        d = self.hazir()
        olaylar.iade_isle(d, "P1")
        self.assertEqual(talepler(d), [])
        self.assertEqual([t["durum"] for t in taksitler(d)], ["iptal", "iptal"])
        self.assertEqual(self.bakiye(d), [])
        self.assertEqual(uo.odemeleri_getir(d, Baglam("ortak", "O1"))[1]["odeme_talepleri"], [])

    def test_ilk_taksitten_once_kismi_iade_taksitleri_azaltir(self):
        d = self.hazir()
        olaylar.iade_isle(d, "P1", 5000, "I1")
        self.assertEqual([t[2] for t in talepler(d)], [350.0, 150.0])

    def test_ilk_taksitten_sonra_tam_iade_eksi_kayit_yazar_ve_devreder(self):
        d = self.hazir()
        onayla(d, "2026-12-02")
        olaylar.iade_isle(d, "P1")
        self.assertEqual([t[2] for t in talepler(d)], [700.0])
        self.assertEqual([(t["durum"], t["tutar"], t["geri_alinan"]) for t in taksitler(d)], [("onaylandi", 700.0, 700.0), ("iptal", 0.0, 0.0)])
        self.assertEqual(self.bakiye(d), [{"ortak_kodu": "O1", "ortak_adi": "Ortak Bir", "tutar": 700.0}])
        self.assertEqual(uo.odemeleri_getir(d, Baglam("ortak", "O1"))[1]["devreden_bakiye"], 700.0)
        # Aralık hakedişi 500 ₺ olur. Eksi bakiyenin 200 ₺ kısmı bir ay daha devreder.
        ode(d, "P2", "2026-12-10", 5000.0)
        ay_ac(d, "2026-12", "2027-01-05")
        self.assertEqual([t[2] for t in talepler(d)], [700.0])
        self.assertEqual([t["durum"] for t in taksitler(d, "P2")], ["mahsup", "mahsup"])
        self.assertEqual(self.bakiye(d)[0]["tutar"], 200.0)
        ode(d, "P3", "2027-01-05", 10000.0)
        ay_ac(d, "2027-01", "2027-02-02")
        # Kazanç 1.500 ₺, eksi bakiye 700 ₺. Bakiye en yakın ödemelerden düşülür. Kalan 800 ₺ önerilir.
        self.assertEqual([t[1:3] for t in talepler(d)][1:], [("2027-02-02", 350.0), ("2027-02-08", 150.0), ("2027-03-06", 300.0)])
        self.assertEqual(self.bakiye(d), [])

    def test_ilk_taksitten_sonra_kismi_iade(self):
        d = self.hazir()
        onayla(d, "2026-12-02")
        olaylar.iade_isle(d, "P1", 5000, "I1")
        # Net hakediş 500 ₺ oldu. Ortak 700 ₺ aldı. İkinci taksit eksi bakiyeye sayıldı.
        self.assertEqual([t[2] for t in talepler(d)], [700.0])
        self.assertEqual([(t["durum"], t["geri_alinan"]) for t in taksitler(d)], [("onaylandi", 350.0), ("mahsup", 0.0)])
        self.assertEqual(self.bakiye(d)[0]["tutar"], 200.0)

    def test_kismi_iadeler_toplaninca_tam_iade_olur_ve_kurus_kalmaz(self):
        d = depo_kur()
        ode(d, tutar=100.1)
        ay_ac(d, gun="2026-12-02")
        for i in range(3):
            olaylar.iade_isle(d, "P1", 33.36 if i < 2 else 33.38, f"I{i}")
        self.assertEqual(round(sum(s["hakedis"] for s in d.hakedis_satirlari()), 2), 0)
        self.assertTrue(d.odemeler()[0]["iade"])
        self.assertEqual(len({s["id"] for s in d.hakedis_satirlari()}), len(d.hakedis_satirlari()))

    def test_ayni_iade_iki_kez_islenmez_ve_yanlis_iade_reddedilir(self):
        d = self.hazir()
        olaylar.iade_isle(d, "P1", 5000, "I1")
        once = (copy.deepcopy(d.hakedis_satirlari()), copy.deepcopy(d.odeme_talepleri()))
        self.assertEqual(olaylar.iade_isle(d, "P1", 5000, "I1"), [])
        self.assertEqual((d.hakedis_satirlari(), d.odeme_talepleri()), once)
        for tutar, kimlik in ((5001, "I2"), (0, "I2"), (10, None)):
            with self.assertRaises(ValueError):
                olaylar.iade_isle(d, "P1", tutar, kimlik)

    def test_takvimsiz_ayda_eksi_toplam_devreder(self):
        d = self.hazir(kural(1, "2026-01-01", ayarlar=None))
        onayla(d, "2026-12-31")
        olaylar.iade_isle(d, "P1")
        ode(d, "P2", "2026-12-10", 4000.0)
        ay_ac(d, "2026-12", "2027-01-05")
        self.assertEqual([t[2] for t in talepler(d)], [1000.0])
        ode(d, "P3", "2027-01-05", 10000.0)
        ay_ac(d, "2027-01", "2027-02-02")
        self.assertEqual([t[2] for t in talepler(d)], [1000.0, 400.0])

    def test_takvimsiz_ayda_iade_bekleyen_talebi_azaltir(self):
        d = self.hazir(kural(1, "2026-01-01", ayarlar=None))
        olaylar.iade_isle(d, "P1", 2500, "I1")
        self.assertEqual([t[2] for t in talepler(d)], [750.0])

    def test_gec_gelen_odemenin_vadesi_gercek_gunden_sayilir_ve_iadesi_geri_alinir(self):
        d = self.hazir()
        ode(d, "P2", "2026-11-28", 1000.0)
        ay_ac(d, "2026-12", "2027-01-05")
        self.assertEqual([t["vade"] for t in taksitler(d, "P2")], ["2026-12-12", "2027-01-27"])
        olaylar.iade_isle(d, "P2")
        self.assertEqual([t["durum"] for t in taksitler(d, "P2")], ["iptal", "iptal"])

    def test_rastgele_olaylarda_kazanilandan_fazlasi_onerilmez(self):
        for tohum in range(40):
            r = random.Random(tohum)
            ayar = r.choice([YETMIS_OTUZ, None, takvim((0.3333, 5), (0.3333, 20), (0.3334, 90)), {**YETMIS_OTUZ, "asgari_tutar": 300}])
            d = depo_kur(kural(1, "2026-01-01", ayarlar=ayar), bugun="2026-06-20")
            kimlikler = []
            for i, ay in enumerate(["2026-06", "2026-07", "2026-08", "2026-09"]):
                for j in range(r.randint(0, 3)):
                    kimlikler.append(f"P{i}{j}")
                    ode(d, kimlikler[-1], f"{ay}-{r.randint(1, 20):02d}", r.randint(1, 900000) / 100)
                self.iadeler(d, r, kimlikler)
                sonraki = f"2026-{7 + i:02d}-0{r.randint(1, 9)}"
                d._bugun = sonraki
                if kapanis.kapanis_bul(Gorunum(d, "istoc"), ay):
                    ay_ac(d, ay)
                self.iadeler(d, r, kimlikler)
                for t in list(d.odeme_talepleri()):
                    if t["durum"] == "bekliyor" and t["tutar"] > 0 and r.random() < 0.6 and odeme_plani.onaya_hazir_mi(t, d.bugun()):
                        uo.odemeyi_isle(d, SAHIP, t["no"], {"islem": r.choice(["onayla", "beklet"])})
                self.denetle(d, tohum, not (ayar or {}).get("asgari_tutar"))

    def iadeler(self, d, r, kimlikler):
        for k in kimlikler:
            p = next(p for p in d.odemeler() if p["id"] == k)
            if p["iade"] or r.random() > 0.35:
                continue
            kalan = round(p["tutar"] - (p.get("iade_tutari") or 0), 2)
            tutar = None if r.random() < 0.5 else max(0.01, round(kalan * r.random(), 2))
            olaylar.iade_isle(d, k, tutar, f"{k}-{r.random()}")

    def denetle(self, d, tohum, asgarisiz):
        g = Gorunum(d, "istoc")
        kazanc = round(sum(s["hakedis"] for s in g.butun_satirlar), 2)
        kilitli = round(sum(t["tutar"] for t in g.butun_talepler if t["durum"] in odeme_plani.KILITLI), 2)
        onerilen = round(sum(t["tutar"] for t in g.odeme_talepleri), 2)
        self.assertTrue(all(t["tutar"] >= 0 for t in g.butun_talepler))
        # Bekleyen ödeme varsa toplam kazancı aşmaz. Kazanç, ödenen tutarın altına düştüyse yeni ödeme önerilmez.
        self.assertLessEqual(onerilen, max(kazanc, kilitli) + 0.001, tohum)
        if asgarisiz:
            # Eksik ödeme de olmaz: önerilen tutar eksi devreden bakiye, kazancın tam kendisidir.
            self.assertEqual(round(onerilen - g.odeme_plani.devreden("O1"), 2), kazanc, tohum)
        self.assertEqual(odeme_plani.esitle(d, Gorunum(d, "istoc"), eski_talepler=True), [], tohum)


class Inceleme(unittest.TestCase):
    """Bağımsız incelemede bulunan hataların testleri."""

    def test_yeni_surum_acik_ayin_hak_kazanma_sartini_degistirmez(self):
        eski, yeni = kural(1, "2026-01-01"), kural(2, "2026-12-01", "onayli")
        eski["bloklar"].append({"tur": "hak-kazanma", "ayarlar": {"esik": 1000, "olcum_suresi_ay": 12}})
        yeni["bloklar"].append({"tur": "hak-kazanma", "ayarlar": {"esik": 10**9, "olcum_suresi_ay": 12}})
        d = depo_kur(eski, yeni, bugun="2026-12-02")
        d._musteriler[0]["satis_tarihi"] = "2025-01-05"
        self.assertEqual(len(ode(d)["satirlar"]), 1)

    def test_prim_ayin_kendi_surumuyle_hesaplanir(self):
        kurallar = [kural(1, "2026-01-01", ayarlar=None), kural(2, "2026-12-01", "onayli", ayarlar=None)]
        for k, oran in zip(kurallar, (0.05, 0.10)):
            k["bloklar"] = [{"tur": "maas-prim", "ayarlar": {"kota_carpani": 0, "prim_orani": oran}}]
        d = depo_kur(*kurallar, bugun="2026-12-02")
        d._ortaklar[0]["alanlar"] = {"maas": 1}
        ode(d, tutar=100000.0)
        self.assertEqual([p["prim"] for p in d.prim_satirlari() if p["ay"] == "2026-11"], [5000.0])

    def test_prim_ile_taksitli_satir_ayni_ayda_birbirini_silmez(self):
        k = kural(1, "2026-01-01")
        k["bloklar"].append({"tur": "maas-prim", "ayarlar": {"kota_carpani": 10, "prim_orani": 0.1}})
        d = depo_kur(k)
        d._ortaklar[0]["alanlar"] = {"maas": 50000}
        ode(d)
        ay_ac(d, gun="2026-12-01")
        self.assertEqual([t[2] for t in talepler(d)], [700.0, 300.0])

    def duzeltme(self, d, kimlik, ay, tutar, ilgili=None):
        d.hakedis_satiri_ekle({
            "id": kimlik, "ortak_kodu": "O1", "ay": ay, "tarih": f"{ay}-02", "musteri_kodu": "M1", "odeme_kimligi": kimlik,
            "katki": "kapatir", "donem": "ilk_12_ay", "kota_seviyesi": None, "kisi_aylik_ciro": 0, "odeme_tutari": 0, "oran": 0,
            "hakedis": tutar, "kural_surumu": None, "satir_turu": "duzeltme", "ilgili_id": ilgili, "iz": [],
        })  # fmt: skip

    def test_eski_sistemde_odenen_tutar_bekleyen_talepten_hemen_duser(self):
        d = depo_kur(bugun="2026-12-01")
        self.duzeltme(d, "HS-FC-1", "2026-11", 1000.0)
        ay_ac(d, gun="2026-12-01")
        self.assertEqual([t[2] for t in talepler(d)], [1000.0])
        self.duzeltme(d, "HS-FC-1-OD", "2026-12", -1000.0, "HS-FC-1")
        odeme_plani.esitle(d, Gorunum(d, "istoc"), {"O1"}, eski_talepler=True)
        self.assertEqual(talepler(d), [])
        ay_ac(d, "2026-12", "2027-01-02")
        self.assertEqual((talepler(d), Gorunum(d, "istoc").odeme_plani.devreden("O1")), ([], 0))

    def test_baska_aya_yazilan_eksi_duzeltme_yalniz_bir_kez_duser(self):
        # Kasım: 1.000 aktarılan satır ve 800 kazanç. Aktarılan satır eski sistemde ödendi. Aralık: 1.500 kazanç.
        # Doğru toplam 800 + 1.500 = 2.300 olur. Kasım talebinin onaylı olması sonucu değiştirmez.
        for onayli in (False, True):
            with self.subTest(onayli=onayli):
                d = depo_kur(kural(1, "2026-01-01", ayarlar=None), bugun="2026-12-01")
                self.duzeltme(d, "HS-FC-1", "2026-11", 1000.0)
                self.duzeltme(d, "HS-K", "2026-11", 800.0)
                ay_ac(d, gun="2026-12-01")
                self.duzeltme(d, "HS-FC-1-OD", "2026-12", -1000.0, "HS-FC-1")
                odeme_plani.esitle(d, Gorunum(d, "istoc"), {"O1"}, eski_talepler=True)
                self.assertEqual([t[2] for t in talepler(d)], [800.0])
                if onayli:
                    onayla(d, "2026-12-31")
                self.duzeltme(d, "HS-A", "2026-12", 1500.0)
                ay_ac(d, "2026-12", "2027-01-02")
                self.assertEqual([t[2] for t in talepler(d)], [800.0, 1500.0])
                self.assertEqual(Gorunum(d, "istoc").odeme_plani.devreden("O1"), 0)

    def test_eski_talepten_dusulen_duzeltme_yeni_ayda_yeniden_dusmez(self):
        d = depo_kur(kural(1, "2026-01-01", ayarlar=None), bugun="2026-12-01")
        self.duzeltme(d, "HS-FC-1", "2026-11", 1000.0)
        self.duzeltme(d, "HS-K", "2026-11", 800.0)
        ay_ac(d, gun="2026-12-01")
        # Bu plandan önce açılan ayın kaydında plan alanları yoktur.
        for k in d._kapanislar:
            k.pop("odeme_plani", None)
        for t in d.odeme_talepleri():
            d.odeme_talebi_yaz({a: v for a, v in t.items() if a not in ("plan_turu", "taksitler", "dusulen")})
        self.duzeltme(d, "HS-FC-1-OD", "2026-12", -1000.0, "HS-FC-1")
        odeme_plani.esitle(d, Gorunum(d, "istoc"), {"O1"}, eski_talepler=True)
        self.duzeltme(d, "HS-A", "2026-12", 1500.0)
        ay_ac(d, "2026-12", "2027-01-02")
        self.assertEqual([t[2] for t in talepler(d)], [800.0, 1500.0])

    def test_vergi_profili_yoksa_odeme_onaylanmaz_ve_vergi_uydurulmaz(self):
        d = depo_kur(kural(1, "2026-01-01", ayarlar=None))
        ode(d)
        ay_ac(d, gun="2026-12-01")
        no = next(t["no"] for t in d.odeme_talepleri() if t["tutar"] > 0)
        for profil in (None, "olmayan-profil"):
            with self.subTest(profil=profil):
                d._ortaklar[0]["vergi_profili_kodu"] = profil
                d._dizinle()
                talep = uo.yonetim_odemelerini_getir(d, SAHIP, "2026-11")[1]["odeme_talepleri"][0]
                self.assertEqual((talep["kdv_orani"], talep["stopaj_orani"], talep["secenekler"]), (None, None, ["beklet"]))
                self.assertIn("vergi profili", talep["vergi_cumlesi"])
                for is_ in (lambda: uo.odemeyi_isle(d, SAHIP, no, {"islem": "onayla"}), lambda: uo.odemeleri_toplu_onayla(d, SAHIP, {"nolar": [no]})):
                    with self.assertRaises(Hata) as h:
                        is_()
                    self.assertEqual((h.exception.durum, h.exception.kod), (409, "vergi-profili-yok"))
                dokum = vergi.vergi_dokumu({"odeme_bicimi": "nakit", "tutar": 700}, None)
                self.assertEqual((dokum["kdv"], dokum["stopaj"], dokum["odenecek"]), (None, None, None))
        d._ortaklar[0]["vergi_profili_kodu"] = "fatura"
        d._dizinle()
        self.assertEqual(uo.odemeyi_isle(d, SAHIP, no, {"islem": "onayla"})[1]["durum"], "onaylandi")

    def test_acilmayan_ayin_iadesi_eski_ayin_odemesini_geciktirmez(self):
        d = depo_kur(kural(1, "2026-01-01", ayarlar=None), bugun="2026-10-20")
        ode(d, "P0", "2026-10-05", 5000.0)
        ay_ac(d, "2026-10", "2026-11-01")
        ode(d, "P1", "2026-11-05", 10000.0)
        ode(d, "P2", "2026-11-06", 2000.0)
        # Ay kapandı ama ödeme talepleri henüz açılmadı.
        d._bugun = "2026-12-01"
        uo.kapanisi_baslat(d, SAHIP, "2026-11")
        uo.kapanisi_ilerlet(d, SAHIP, "2026-11", {"islem": "kapat"})
        olaylar.iade_isle(d, "P1")
        self.assertEqual([t[2] for t in talepler(d)], [500.0])
        self.assertEqual(Gorunum(d, "istoc").odeme_plani.devreden("O1"), 0)
        uo.kapanisi_ilerlet(d, SAHIP, "2026-11", {"islem": "odeme_talebi_ac"})
        self.assertEqual(sum(t[2] for t in talepler(d)), 700.0)
        self.assertEqual(Gorunum(d, "istoc").odeme_plani.devreden("O1"), 0)

    def test_vergi_profili_yokken_belge_istenmez_ve_neden_dogru_yazilir(self):
        d = depo_kur(kural(1, "2026-01-01", ayarlar=None))
        ode(d)
        ay_ac(d, gun="2026-12-01")
        no = next(t["no"] for t in d.odeme_talepleri() if t["tutar"] > 0)
        self.assertEqual(len(uo.belgeler(Gorunum(d, "istoc"), SAHIP)), 1)
        d._ortaklar[0]["vergi_profili_kodu"] = None
        d._dizinle()
        g = Gorunum(d, "istoc")
        self.assertEqual(uo.belgeler(g, SAHIP), [])
        self.assertEqual(vergi.eksik_neden(None), "Ortağın vergi profili henüz seçilmedi.")
        self.assertEqual(vergi.eksik_neden({"kod": "gider-pusulasi"}), "Stopaj oranını muhasebe ekibi henüz belirlemedi.")
        self.assertTrue(no)

    def test_toplu_onay_yinelenen_numarayi_bir_kez_sayar(self):
        d = depo_kur(kural(1, "2026-01-01", ayarlar=None))
        ode(d)
        ay_ac(d, gun="2026-12-01")
        no = next(t["no"] for t in d.odeme_talepleri() if t["tutar"] > 0)
        self.assertEqual(uo.odemeleri_toplu_onayla(d, SAHIP, {"nolar": [no, no]})[1]["onaylanan_sayisi"], 1)

    def test_atlanan_ayin_iadesi_sonraki_ayin_kazancindan_dusulmez(self):
        d = depo_kur(kural(1, "2026-01-01", ayarlar=None), bugun="2026-11-20")
        ode(d, "P1", "2026-11-05", 10000.0)
        # Kasım kapandı ama talepleri açılmadı.
        d._bugun = "2026-12-01"
        uo.kapanisi_baslat(d, SAHIP, "2026-11")
        uo.kapanisi_ilerlet(d, SAHIP, "2026-11", {"islem": "kapat"})
        d._bugun = "2026-12-20"
        ode(d, "P2", "2026-12-05", 8000.0)
        olaylar.iade_isle(d, "P1")
        ay_ac(d, "2026-12", "2027-01-02")
        self.assertEqual([(t[1], t[2]) for t in talepler(d)], [("2027-01-31", 800.0)])
        self.assertEqual(Gorunum(d, "istoc").odeme_plani.devreden("O1"), 0)

    def test_profilsiz_talep_belge_istemez_ve_toplu_onay_sayisina_girmez(self):
        d = depo_kur(kural(1, "2026-01-01", ayarlar=None))
        ode(d)
        ay_ac(d, gun="2026-12-20")
        self.assertEqual(uo.yonetim_odemelerini_getir(d, SAHIP, "2026-11")[1]["bekleyen_sayisi"], 1)
        d._ortaklar[0]["vergi_profili_kodu"] = None
        d._dizinle()
        govde = uo.yonetim_odemelerini_getir(d, SAHIP, "2026-11")[1]
        self.assertEqual(len(govde["odeme_talepleri"]), 1)
        self.assertEqual((govde["bekleyen_sayisi"], govde["bekleyen_toplam"], govde["toplu_onay_yapabilir"]), (0, 0, False))
        self.assertEqual({t["belge_durumu"] for t in uo.gorunen_talepler(Gorunum(d, "istoc"), SAHIP)}, {"gerekmiyor"})

    def test_eski_kodla_yayinlanan_surum_gecmise_uygulanmaz(self):
        d = depo_kur(kural(1, "2026-11-08", "onayli"))
        self.assertEqual(ode(d)["satirlar"], [])
        self.assertEqual(len(ode(d, "P2", "2026-11-09")["satirlar"]), 1)

    def test_asgari_altinda_bekleyen_taksit_varken_ay_odendi_gorunmez(self):
        d = depo_kur(kural(1, "2026-01-01", ayarlar={**YETMIS_OTUZ, "asgari_tutar": 5000}))
        ode(d)
        ay_ac(d, gun="2026-12-01")
        d._bugun = "2027-03-01"
        self.assertEqual(uh.hakedis_ay_durumu(Gorunum(d, "istoc"), "2026-11"), "onayli")

    def test_tutar_degisince_eski_belge_gecersiz_olur(self):
        d = depo_kur()
        ode(d)
        ay_ac(d, gun="2026-12-01")
        no = next(t["no"] for t in d.odeme_talepleri() if t["tutar"] == 700)
        d.belge_dosyasi_yaz(no, {"ad": "fatura.pdf", "tur": "application/pdf", "boyut": 10})
        self.assertIn(no, d.belge_dosyalari())
        olaylar.iade_isle(d, "P1", 5000, "I1")
        self.assertNotIn(no, d.belge_dosyalari())
        d.belge_dosyasi_yaz(no, {"ad": "yeni.pdf", "tur": "application/pdf", "boyut": 10})
        self.assertIn(no, d.belge_dosyalari())

    def test_yazan_isler_once_projeyi_kilitler(self):
        d, sira = depo_kur(), []
        d.kilitle = sira.append
        ode(d)
        ay_ac(d, gun="2026-12-01")
        onayla(d, "2026-12-01")
        olaylar.iade_isle(d, "P1")
        self.assertEqual(sira, ["istoc"] * 6)

    def test_kismi_iade_toplamlardan_duser(self):
        d = depo_kur()
        ode(d)
        olaylar.iade_isle(d, "P1", 4000, "I1")
        self.assertEqual([o["tutar"] for o in Gorunum(d, "istoc").net_odemeler], [6000.0])


class Iz(unittest.TestCase):
    def setUp(self):
        self.depo = BellekDepo.ornekten()

    def govde(self, ayarlar, tarih="2027-02-01"):
        k = uc.kural_seti_getir(self.depo, SAHIP, "cozum-ortagi", "2")[1]
        bloklar = [{"tur": b["tur"], "ayarlar": ayarlar if b["tur"] == "odeme-takvimi" else b["ayarlar"]} for b in k["bloklar"]]
        return {"yururluk_tarihi": tarih, "bloklar": bloklar}

    def test_kayit_ve_yayin_kisi_zaman_eski_ve_yeni_degeri_yazar(self):
        yeni = takvim((0.5, 10), (0.5, 40))
        kural_ = uc.kural_taslagi_kaydet(self.depo, SAHIP, "cozum-ortagi", "2", self.govde(yeni))[1]
        iz = kural_["gecmis"][0]
        self.assertEqual((iz["kisi"], iz["zaman"], iz["islem"]), ("Murat Bey", "2026-11-18T09:00:00", "kaydedildi"))
        self.assertEqual([x["alan"] for x in iz["degisiklikler"]], ["yururluk_tarihi", "odeme-takvimi"])
        blok = iz["degisiklikler"][1]
        self.assertEqual(taksit.denetle(blok["eski_deger"]), taksit.denetle(YETMIS_OTUZ))
        self.assertEqual(blok["yeni_deger"]["taksitler"], yeni["taksitler"])
        self.assertIn("%50", blok["yeni"])
        self.assertEqual(self.depo.denetim[-1]["veri"]["degisiklikler"], iz["degisiklikler"])
        # Aynı içerik yeniden kaydedilirse yeni iz yazılmaz.
        self.assertEqual(len(uc.kural_taslagi_kaydet(self.depo, SAHIP, "cozum-ortagi", "2", self.govde(yeni))[1]["gecmis"]), 1)
        uc.senaryo_baslat(self.depo, SAHIP, {"tur": "cozum-ortagi", "surum": 2})
        son = uc.kural_surumunu_yayinla(self.depo, SAHIP, "cozum-ortagi", "2", {"durum": "onayli"})[1]
        self.assertEqual([x["islem"] for x in son["gecmis"]], ["yayinlandi", "kaydedildi"])
        self.assertEqual(son["gecmis"][0]["degisiklikler"][0]["yeni"], "Onaylı")

    def test_yayinlanan_takvim_yururluk_gununden_sonra_gercekten_calisir(self):
        uc.kural_taslagi_kaydet(self.depo, SAHIP, "cozum-ortagi", "2", self.govde(YETMIS_OTUZ, "2026-11-20"))
        uc.senaryo_baslat(self.depo, SAHIP, {"tur": "cozum-ortagi", "surum": 2})
        uc.kural_surumunu_yayinla(self.depo, SAHIP, "cozum-ortagi", "2", {"durum": "onayli"})
        self.depo._bugun = "2026-11-25"
        for gun in ("2026-11-19", "2026-11-20"):
            olaylar.odeme_isle(self.depo, {"id": gun, "musteri_kodu": "IST-0001", "tarih": gun, "tutar": 1000.0})
        satirlar = {s["odeme_kimligi"]: s for s in self.depo.hakedis_satirlari("istoc", "istoc-cozum-01", "2026-11")}
        self.assertEqual([satirlar[g]["kural_surumu"] for g in ("2026-11-19", "2026-11-20")], [1, 2])
        self.assertEqual("odeme_takvimi" in satirlar["2026-11-20"], True)

    def test_yanlis_takvim_kaydedilmez(self):
        once = copy.deepcopy(self.depo.kural_setleri())
        with self.assertRaises(Hata) as h:
            uc.kural_taslagi_kaydet(self.depo, SAHIP, "cozum-ortagi", "2", self.govde(takvim((0.7, 14), (0.2, 60))))
        self.assertEqual(h.exception.durum, 400)
        self.assertEqual(self.depo.kural_setleri(), once)

    def test_yetkisiz_rol_degistiremez(self):
        for rol in ("muhasebe", "operasyon", "ortak", "ag-lideri"):
            with self.assertRaises(Hata) as h:
                uc.kural_taslagi_kaydet(self.depo, Baglam(rol), "cozum-ortagi", "2", self.govde(YETMIS_OTUZ))
            self.assertEqual(h.exception.durum, 403)


class Kurulum(unittest.TestCase):
    def test_bos_depoda_taslak_kurar_ve_ikinci_kez_dokunmaz(self):
        d = BellekDepo("2026-12-01")
        d._kural_bloklari = BellekDepo.ornekten()._kural_bloklari
        self.assertEqual(kurulum.kur(d, "istoc"), {"turler": ["cozum-ortagi", "marka-elcisi"], "taslaklar": ["cozum-ortagi", "marka-elcisi"]})
        for k in d.kural_setleri("istoc"):
            self.assertEqual((k["durum"], k["yururluk_tarihi"], k["surum"]), ("taslak", None, 1))
            self.assertEqual(taksit.kuralin_takvimi(k), taksit.denetle(YETMIS_OTUZ))
        self.assertEqual({t["vergi_profili"] for t in d.turler("istoc")}, {None})
        once = copy.deepcopy((d.turler(), d.kural_setleri()))
        self.assertEqual(kurulum.kur(d, "istoc"), {"turler": [], "taslaklar": []})
        self.assertEqual((d.turler(), d.kural_setleri()), once)
        self.assertEqual(kurulum.kur(d, "baska"), {"turler": [], "taslaklar": ["cozum-ortagi", "marka-elcisi"]})
        self.assertEqual([b["tur"] for b in d.kural_setleri("baska")[0]["bloklar"]], ["odeme-takvimi"])
        self.assertEqual(uc.tur_getir(d, SAHIP, "cozum-ortagi")[1]["tur"]["gecerli_kural_seti"]["durum"], "taslak")


if __name__ == "__main__":
    unittest.main()
