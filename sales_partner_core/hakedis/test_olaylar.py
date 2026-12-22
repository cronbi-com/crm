"""Olay işlemenin testleri: satış, müşteri ödemesi, iade ve ağ. Frappe gerekmez.

Çalıştırma: `python3 -m unittest sales_partner_core.hakedis.test_olaylar`
"""

from __future__ import annotations

import unittest

from sales_partner_core.hakedis import olaylar, ornek, uclar_hakedis as uh, uclar_odeme as uo
from sales_partner_core.hakedis.bellek import BellekDepo
from sales_partner_core.hakedis.gorunum import Gorunum
from sales_partner_core.hakedis.test_uclar import Baglam

YENI_MUSTERI = {
    "kod": "IST-9001",
    "ad": "Deneme Hırdavat",
    "proje": "istoc",
    "paket": "iStoc",
    "aylik_fiyat": 20000.0,
    "kapatan_kodu": "istoc-cozum-01",
    "satis_tarihi": "2026-11-10",
}


class OdemeOlayi(unittest.TestCase):
    def setUp(self):
        self.depo = BellekDepo.ornekten()

    def satirlar(self, ortak="istoc-cozum-01", ay="2026-11"):
        return [s for s in self.depo.hakedis_satirlari("istoc", ortak, ay) if s.get("satir_turu", "hakedis") == "hakedis"]

    def test_kazanilan_satis_tek_basina_hakedis_dogurmaz(self):
        once = len(self.depo.hakedis_satirlari("istoc"))
        kayit = olaylar.satis_isle(self.depo, YENI_MUSTERI)
        self.assertEqual((kayit["durum"], kayit["tanistirma_gecerli"], kayit["odeme_tipi"]), ("aktif", False, "aylik"))
        self.assertEqual(len(self.depo.hakedis_satirlari("istoc")), once)
        self.assertEqual(len([m for m in self.depo.musteriler("istoc") if m["kod"] == "IST-9001"]), 1)
        olaylar.satis_isle(self.depo, YENI_MUSTERI)
        self.assertEqual(len([m for m in self.depo.musteriler("istoc") if m["kod"] == "IST-9001"]), 1)

    def test_odeme_hakedis_dogurur_ve_ayin_orani_butun_satirlara_uygulanir(self):
        # Ortağın Kasım cirosu 22.068,69 ₺. Oranı %15. Yeni ödemeyle ciro 42.068,69 ₺ olur ve oran %20'ye çıkar.
        eski = self.satirlar()
        self.assertEqual([(s["id"], s["oran"], s["hakedis"]) for s in eski], [("HS-000002", 0.15, 3310.3)])
        olaylar.satis_isle(self.depo, YENI_MUSTERI)
        sonuc = olaylar.odeme_isle(self.depo, {"id": "IST-9001-00", "musteri_kodu": "IST-9001", "tarih": "2026-11-10", "tutar": 20000.0})
        self.assertTrue(sonuc["eklendi"])
        self.assertEqual([(s["oran"], s["hakedis"], s["kisi_aylik_ciro"]) for s in sonuc["satirlar"]], [(0.2, 4000.0, 42068.69)])
        yeni = {s["odeme_kimligi"]: s for s in self.satirlar()}
        self.assertEqual(len(yeni), 2)
        # Eski satır kimliğini korur. Oranı ayın yeni cirosuna göre değişir.
        self.assertEqual((yeni["IST-0001-01"]["id"], yeni["IST-0001-01"]["oran"], yeni["IST-0001-01"]["hakedis"]), ("HS-000002", 0.2, 4413.74))
        self.assertEqual(yeni["IST-9001-00"]["id"], "HS-003163")
        self.assertEqual(
            yeni["IST-9001-00"]["iz"][-1]["aciklama"], "20.000 ₺ × %20 = 4.000 ₺ hakediş kazandınız."
        )
        ay = uh.ay_getir(self.depo, Baglam("ortak", "istoc-cozum-01"), ay="2026-11")[1]
        self.assertEqual((ay["ay"]["toplam_hakedis"], ay["ay"]["tahsilat"], ay["ay"]["kota_seviyesi"]), (8413.74, 42068.69, 1))

    def test_ayni_odeme_ikinci_kez_islenmez(self):
        olaylar.satis_isle(self.depo, YENI_MUSTERI)
        odeme = {"id": "IST-9001-00", "musteri_kodu": "IST-9001", "tarih": "2026-11-10", "tutar": 20000.0}
        olaylar.odeme_isle(self.depo, odeme)
        adet = len(self.depo.hakedis_satirlari("istoc"))
        self.assertEqual(olaylar.odeme_isle(self.depo, odeme), {"eklendi": False, "satirlar": []})
        self.assertEqual(len(self.depo.hakedis_satirlari("istoc")), adet)
        self.assertEqual(len([p for p in self.depo.odemeler("istoc") if p["id"] == "IST-9001-00"]), 1)

    def test_diger_aylar_ve_diger_proje_degismez(self):
        once = [s for s in self.depo.hakedis_satirlari() if not (s["ay"] == "2026-11" and s["ortak_kodu"].startswith("istoc-"))]
        olaylar.satis_isle(self.depo, YENI_MUSTERI)
        olaylar.odeme_isle(self.depo, {"id": "IST-9001-00", "musteri_kodu": "IST-9001", "tarih": "2026-11-10", "tutar": 20000.0})
        sonra = [s for s in self.depo.hakedis_satirlari() if not (s["ay"] == "2026-11" and s["ortak_kodu"].startswith("istoc-"))]
        self.assertEqual(once, sonra)
        # Örnek geri alma satırı yeniden hesapta silinmez.
        self.assertTrue(any(s["id"].endswith("-GA") for s in self.depo.hakedis_satirlari("istoc", ay="2026-11")))

    def test_acik_ayda_iade_satiri_kaldirir(self):
        self.assertEqual(olaylar.iade_isle(self.depo, "IST-0001-01"), [])
        self.assertEqual(self.satirlar(), [])
        self.assertTrue(next(p for p in self.depo.odemeler("istoc") if p["id"] == "IST-0001-01")["iade"])

    def test_kapanan_ayda_iade_ters_kayit_yazar(self):
        sahip = Baglam("sahip")
        uo.kapanisi_baslat(self.depo, sahip, "2026-10")
        ters = olaylar.iade_isle(self.depo, "IST-0001-00")
        self.assertEqual([(t["id"], t["ay"], t["hakedis"], t["satir_turu"]) for t in ters], [("HS-000001-GA", "2026-11", -3310.3, "geri_alma")])
        # Ekim satırı yerinde durur. Ters kayıt bu aya yazılır.
        self.assertEqual([s["id"] for s in self.satirlar(ay="2026-10")], ["HS-000001"])
        ay = uh.ay_getir(self.depo, Baglam("ortak", "istoc-cozum-01"), ay="2026-11")[1]
        self.assertEqual(ay["ay"]["toplam_hakedis"], 0)
        self.assertEqual(ay["satirlar"][-1]["ilgili_satir"], {"id": "HS-000001", "ay": "2026-10", "no": 1})
        # İkinci iade yeni satır eklemez.
        olaylar.iade_isle(self.depo, "IST-0001-00")
        self.assertEqual(len([s for s in self.depo.hakedis_satirlari("istoc") if s["id"] == "HS-000001-GA"]), 1)

    def test_kapanan_aya_gec_gelen_odeme_duzeltme_satiri_olur(self):
        uo.kapanisi_baslat(self.depo, Baglam("sahip"), "2026-10")
        olaylar.satis_isle(self.depo, {**YENI_MUSTERI, "satis_tarihi": "2026-10-20"})
        sonuc = olaylar.odeme_isle(self.depo, {"id": "IST-9001-00", "musteri_kodu": "IST-9001", "tarih": "2026-10-20", "tutar": 20000.0})
        self.assertEqual([(s["satir_turu"], s["ay"], s["tarih"]) for s in sonuc["satirlar"]], [("duzeltme", "2026-11", "2026-11-18")])
        self.assertEqual([s["id"] for s in self.satirlar(ay="2026-10")], ["HS-000001"])

    def test_yeniden_hesap_ornek_ayi_degistirmez(self):
        once = sorted(self.depo.hakedis_satirlari("segika", ay="2026-11"), key=lambda s: s["id"])
        olaylar.ayi_yeniden_hesapla(self.depo, "segika", "2026-11")
        sonra = sorted(self.depo.hakedis_satirlari("segika", ay="2026-11"), key=lambda s: s["id"])
        self.assertEqual([{a: s[a] for a in o} for s, o in zip(sonra, once)], once)
        self.assertEqual(self.depo.prim_satirlari("segika"), [k for k in ornek.dosya("kadrolu") if k["ortak_kodu"].startswith("segika-")])

    def test_talepler_yoksa_kapanis_bu_ayin_toplamlarindan_kurar(self):
        # Gün Aralık'a geçer. Kasım kapanır. Kasım'ın talebi yoktur, kapanış talepleri kurar.
        self.depo._bugun = "2026-12-03"
        sahip = Baglam("sahip")
        uo.kapanisi_baslat(self.depo, sahip, "2026-11")
        uo.kapanisi_ilerlet(self.depo, sahip, "2026-11", govde={"islem": "kapat"})
        uo.kapanisi_ilerlet(self.depo, sahip, "2026-11", govde={"islem": "odeme_talebi_ac"})
        talepler = [t for t in self.depo.odeme_talepleri("istoc") if t["ay"] == "2026-11"]
        self.assertTrue(talepler)
        self.assertEqual(len({t["no"] for t in talepler}), len(talepler))
        self.assertTrue(all(t["durum"] == "bekliyor" and t["odeme_tarihi"] == "2026-12-31" for t in talepler))
        cozum = next(t for t in talepler if t["ortak_kodu"] == "istoc-cozum-05")
        g = Gorunum(self.depo, "istoc")
        # Talebin tutarı ters kaydı da içerir.
        self.assertEqual(cozum["tutar"], round(g.ortak_ayi("istoc-cozum-05", "2026-11")["toplam_hakedis"] + g.ek_toplam("istoc-cozum-05", "2026-11"), 2))
        self.assertEqual((cozum["odeme_bicimi"], cozum["belge_durumu"]), ("nakit", "bekleniyor"))
        kadrolu = next(t for t in talepler if t["odeme_bicimi"] == "bordro")
        self.assertEqual(kadrolu["belge_durumu"], "gerekmiyor")
        liste = uo.yonetim_odemelerini_getir(self.depo, sahip, ay="2026-11")[1]
        self.assertEqual(liste["talep_sayisi"], len(talepler))


class Ag(unittest.TestCase):
    def test_satis_ekibi_agin_bir_seviyesini_kurar(self):
        depo = BellekDepo.ornekten()
        ekipler = [{"lider": "istoc-cozum-05", "uyeler": ["istoc-elci-06", "istoc-elci-07", "istoc-cozum-05", "yok-99"]}]
        self.assertEqual(olaylar.agi_esitle(depo, "istoc", ekipler), 2)
        ortaklar = {o["kod"]: o for o in depo.ortaklar("istoc")}
        self.assertEqual(ortaklar["istoc-elci-06"]["ust_ortak_kodu"], "istoc-cozum-05")
        self.assertIsNone(ortaklar["istoc-cozum-05"]["ust_ortak_kodu"])
        self.assertEqual(olaylar.agi_esitle(depo, "istoc", ekipler), 0)


if __name__ == "__main__":
    unittest.main()
