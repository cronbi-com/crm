"""Hesap motorunun testleri. Frappe gerekmez.

Çalıştırma: `python3 -m unittest sales_partner_core.hakedis.test_motor`

Testler motorun örnek verideki sayıları ve cümleleri birebir ürettiğini doğrular.
Girdi ortaklar, müşteriler, ödemeler ve kural setleridir. Beklenen çıktı örnek veri dosyalarıdır.
"""

from __future__ import annotations

import copy
import unittest

from sales_partner_core.hakedis import motor, ornek, ozetler, sayi


def hesap_kur(kural_setleri=None, odemeler=None, musteriler=None, ortaklar=None) -> motor.Hesap:
    return motor.Hesap(
        ortaklar or ornek.dosya("ortaklar"),
        musteriler or ornek.dosya("musteriler"),
        odemeler or ornek.dosya("odemeler"),
        kural_setleri or ornek.dosya("kural-setleri"),
        ornek.meta()["bugun"],
    )


class OrnekVeri(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.hesap = hesap_kur()
        cls.satirlar = cls.hesap.butun_satirlar()
        cls.prim = cls.hesap.prim_satirlari()
        cls.oduller = cls.hesap.oduller()
        cls.ortak_aylari = ozetler.ortak_aylari(cls.hesap, cls.satirlar, cls.prim)
        cls.proje_aylari = ozetler.proje_aylari(cls.hesap, cls.satirlar, cls.prim)

    def test_butun_hakedis_satirlari_ornek_veriyle_ayni(self):
        beklenen = ornek.dosya("hakedis-satirlari")
        self.assertEqual(len(self.satirlar), 3162)
        self.assertEqual(len(self.satirlar), len(beklenen))
        for uretilen, b in zip(self.satirlar, beklenen):
            self.assertEqual({a: uretilen[a] for a in b}, b, b["id"])

    def test_ilk_satirin_tutari_ve_cumleleri(self):
        s = self.satirlar[0]
        self.assertEqual((s["id"], s["oran"], s["hakedis"], s["kota_seviyesi"]), ("HS-000001", 0.15, 3310.3, 0))
        self.assertEqual(
            [a["aciklama"] for a in s["iz"]],
            [
                "Arslan Elektrik 14 Ekim 2026 Çarşamba günü 22.068,69 ₺ ödedi.",
                "Bu satışı siz kapattınız.",
                "Ekim 2026 ayında toplam 22.068,69 ₺ tahsilat yaptınız. Bu yüzden oranınız %15 oldu.",
                "22.068,69 ₺ × %15 = 3.310,30 ₺ hakediş kazandınız.",
            ],
        )

    def test_pay_bolme_tanistiranin_oranini_kapatandan_duser(self):
        s = next(x for x in self.satirlar if x["id"] == "HS-000900")
        adim = next(a for a in s["iz"] if a["blok"] == "pay-bolme")
        self.assertEqual(adim["girdi"], {"tanistiran_kodu": "istoc-elci-01", "taban_oran": 0.15, "tanistiran_orani": 0.1})
        self.assertEqual(s["oran"], 0.05)
        self.assertEqual(
            adim["aciklama"], "Bu müşteriyi Oğuz Aydın tanıştırdı. Bu yüzden oranınızdan %10 düşüldü. Oranınız %5 oldu."
        )

    def test_ikinci_yil_kidem_orani_ve_hak_kazanma_adimi(self):
        s = next(x for x in self.satirlar if x["id"] == "HS-000015")
        self.assertEqual((s["donem"], s["kota_seviyesi"], s["oran"]), ("2_yil", None, 0.1))
        self.assertEqual([a["blok"] for a in s["iz"]], ["olay", "takip-suresi", "kidem", "hak-kazanma", "sonuc"])

    def test_iade_edilen_odemeden_satir_dogmaz(self):
        iadeli = {p["id"] for p in ornek.dosya("odemeler") if p["iade"]}
        self.assertEqual(len(iadeli), 20)
        self.assertFalse(iadeli & {s["odeme_kimligi"] for s in self.satirlar})

    def test_ayni_odeme_iki_kez_sayilmaz(self):
        anahtarlar = [(s["odeme_kimligi"], s["ortak_kodu"]) for s in self.satirlar]
        self.assertEqual(len(anahtarlar), len(set(anahtarlar)))

    def test_tanistirma_gecerliligi_ve_hak_kazanma_kayitlarla_ayni(self):
        for m in ornek.dosya("musteriler"):
            self.assertEqual(self.hesap.gecerli_tanistirma(m), m["tanistirma_gecerli"], m["kod"])
        for o in ornek.dosya("ortaklar"):
            self.assertEqual(self.hesap.hak_kazanma(o["kod"]), o["k1_ilk_12_ay"], o["kod"])

    def test_kadrolu_prim_satirlari(self):
        self.assertEqual(self.prim, ornek.dosya("kadrolu"))
        kasim = next(p for p in self.prim if p["ortak_kodu"] == "istoc-kadrolu-01" and p["ay"] == "2026-11")
        self.assertEqual((kasim["maas"], kasim["kota"], kasim["prim"]), (50000, 125000, 20973.64))

    def test_ucretsiz_kullanim_odulleri(self):
        self.assertEqual(self.oduller, ornek.dosya("oduller"))
        self.assertEqual({o["durum"] for o in self.oduller}, {"kazandi", "kosul_yok", "sinir_doldu", "bekliyor"})

    def test_aylik_ozetler(self):
        beklenen = ornek.dosya("aylik-ozetler")
        self.assertEqual(self.ortak_aylari, beklenen["ortaklar"])
        self.assertEqual(self.proje_aylari, beklenen["projeler"])
        toplamlar = ozetler.ortak_toplamlari(self.hesap, self.satirlar, self.prim, self.oduller)
        self.assertEqual(toplamlar, beklenen["ortak_toplamlari"])

    def test_odeme_talepleri_ve_ay_kapanislari(self):
        talepler = ozetler.odeme_talepleri_uret(
            self.ortak_aylari, self.hesap.ortaklar, ornek.dosya("turler"), "2026-11", ornek_belge_duzeni=True
        )
        self.assertEqual(talepler, ornek.dosya("odeme-talepleri"))
        kapanislar = ozetler.ay_kapanislari_uret(self.proje_aylari, self.ortak_aylari, "2026-11", "Murat Bey")
        self.assertEqual(kapanislar, ornek.dosya("ay-kapanislari"))

    def test_karlilik_ve_baglanti_sayilari(self):
        satirlar = []
        for proje in ("istoc", "segika"):
            satirlar += ozetler.karlilik_satirlari(
                self.hesap, ornek.dosya("turler"), self.satirlar, self.prim, self.oduller, proje
            )
        self.assertEqual(satirlar, ornek.dosya("karlilik"))
        for b in ornek.dosya("baglantilar"):
            sayilar = ozetler.baglanti_sayilari(self.hesap, b["ortak_kodu"])
            self.assertEqual(sayilar, {a: b[a] for a in ("tanistirma_sayisi", "satis_sayisi")}, b["kod"])


class KuralDegisince(unittest.TestCase):
    """Kurallar kural setinden okunur. Ayar değişince sonuç da değişir."""

    def _setler(self, proje, tur, blok, degisiklik):
        setler = copy.deepcopy(ornek.dosya("kural-setleri"))
        for k in setler:
            if k["proje"] == proje and k["tur"] == tur and k["durum"] == "yururlukte":
                for b in k["bloklar"]:
                    if b["tur"] == blok:
                        degisiklik(b["ayarlar"])
        return setler

    def test_kota_oranlari_degisince_hakedis_degisir(self):
        setler = self._setler("istoc", "cozum-ortagi", "kota", lambda a: a["kapatir"].update(oranlar=[0.1, 0.2, 0.25, 0.3]))
        s = hesap_kur(setler).butun_satirlar()[0]
        self.assertEqual((s["oran"], s["hakedis"]), (0.1, 2206.87))
        self.assertIn("oranınız %10 oldu", s["iz"][2]["aciklama"])

    def test_prim_orani_degisince_prim_degisir(self):
        setler = self._setler("istoc", "kadrolu-uzman", "maas-prim", lambda a: a.update(prim_orani=0.05))
        prim = hesap_kur(setler).prim_satirlari()
        kasim = next(p for p in prim if p["ortak_kodu"] == "istoc-kadrolu-01" and p["ay"] == "2026-11")
        self.assertEqual(kasim["prim"], 6991.21)

    def test_takip_suresi_kisalinca_tanistirma_gecersiz_olur(self):
        setler = self._setler("istoc", "marka-elcisi", "takip-suresi", lambda a: a.update(gecerlilik_ay=0, gecerlilik_gun=1))
        h = hesap_kur(setler)
        gecen = [m for m in ornek.dosya("musteriler") if m["tanistiran_kodu"] == "istoc-elci-01" and m["tanistirma_gecerli"]]
        gec_satan = [m for m in gecen if m["satis_tarihi"] > sayi.gun_ekle(m["tanistirma_tarihi"], 1)]
        self.assertTrue(gec_satan)
        self.assertFalse(any(h.gecerli_tanistirma(m) for m in gec_satan))

    def test_yururluk_gunune_gore_surum_secilir(self):
        setler = copy.deepcopy(ornek.dosya("kural-setleri"))
        yeni = copy.deepcopy(next(k for k in setler if k["proje"] == "istoc" and k["tur"] == "cozum-ortagi" and k["surum"] == 1))
        yeni.update({"surum": 3, "durum": "yururlukte", "yururluk_tarihi": "2026-10-01"})
        for b in yeni["bloklar"]:
            if b["tur"] == "kota":
                b["ayarlar"]["kapatir"]["oranlar"] = [0.2, 0.2, 0.25, 0.3]
        next(k for k in setler if k["proje"] == "istoc" and k["tur"] == "cozum-ortagi" and k["surum"] == 1)["durum"] = "eski"
        setler.append(yeni)
        satirlar = hesap_kur(setler).butun_satirlar()
        ekim = next(s for s in satirlar if s["odeme_kimligi"] == "IST-0001-00")
        self.assertEqual((ekim["oran"], ekim["kural_surumu"]), (0.2, 3))
        eski = next(s for s in satirlar if s["ortak_kodu"] == "istoc-cozum-01" and s["ay"] == "2025-06")
        self.assertEqual((eski["oran"], eski["kural_surumu"]), (0.3, 1))


class GeriAlma(unittest.TestCase):
    def test_ters_kayit_eski_satirin_eksisidir(self):
        satir = ornek.dosya("hakedis-satirlari")[0]
        ters = motor.geri_alma_satiri(satir, "Arslan Elektrik", "2026-11-18")
        self.assertEqual((ters["id"], ters["ilgili_id"], ters["satir_turu"]), ("HS-000001-GA", "HS-000001", "geri_alma"))
        self.assertEqual((ters["hakedis"], ters["odeme_tutari"], ters["ay"]), (-3310.3, -22068.69, "2026-11"))
        self.assertEqual([a["blok"] for a in ters["iz"]], ["olay", "geri-alma", "sonuc"])
        self.assertEqual(
            ters["iz"][0]["aciklama"], "Arslan Elektrik 18 Kasım 2026 Çarşamba günü 22.068,69 ₺ ödemesini geri aldı."
        )


class Sinirlar(unittest.TestCase):
    """Örnek veride hiçbir ciro eşiğe tam eşit değildir. Sınırlar burada ayrıca denenir."""

    def test_esige_tam_ulasan_ciro_seviyeyi_gecer(self):
        esikler = [30000, 70000, 120000]
        self.assertEqual(motor.seviye_bul(esikler, 29999.99), 0)
        self.assertEqual(motor.seviye_bul(esikler, 30000), 1)
        self.assertEqual(motor.seviye_bul(esikler, 120000), 3)
        self.assertEqual(motor.seviye_bul([], 5), 0)

    def test_kidem_listesi_bitince_oran_sifirdir(self):
        kural = next(k for k in ornek.dosya("kural-setleri") if k["tur"] == "cozum-ortagi" and k["surum"] == 1)
        oranlar = [motor.Hesap.kidem_orani(kural, "kapatir", yil) for yil in (1, 2, 3, 4, 9)]
        self.assertEqual(oranlar, [0.1, 0.07, 0.05, 0.0, 0.0])
        self.assertEqual(motor.Hesap.kidem_orani(kural, "tanistir", 3), 0.0)

    def test_takip_suresi_ay_ve_gun_siniri(self):
        musteri = {"tanistiran_kodu": "x", "tanistirma_tarihi": "2026-01-31", "satis_tarihi": "2026-07-01"}
        self.assertTrue(motor.tanistirma_gecerli_mi(musteri, {"deger": 6, "birim": "ay"}))
        self.assertFalse(motor.tanistirma_gecerli_mi({**musteri, "satis_tarihi": "2026-08-01"}, {"deger": 6, "birim": "ay"}))
        self.assertTrue(motor.tanistirma_gecerli_mi({**musteri, "satis_tarihi": "2026-02-10"}, {"deger": 10, "birim": "gun"}))
        self.assertFalse(motor.tanistirma_gecerli_mi({**musteri, "satis_tarihi": "2026-02-11"}, {"deger": 10, "birim": "gun"}))
        self.assertFalse(motor.tanistirma_gecerli_mi({**musteri, "tanistiran_kodu": None}, {"deger": 6, "birim": "ay"}))

    def test_takip_suresi_kuraldan_okunur(self):
        self.assertEqual(motor.takip_suresi(None), {"deger": 6, "birim": "ay"})
        kural = {"bloklar": [{"tur": "takip-suresi", "ayarlar": {"gecerlilik_gun": 120}}]}
        self.assertEqual(motor.takip_suresi(kural), {"deger": 120, "birim": "gun"})


class Sayilar(unittest.TestCase):
    def test_kurus_ve_sure(self):
        self.assertEqual(sayi.kurus(1.005), 1.01)
        self.assertEqual(sayi.yuvarla(2.675), 2.68)
        self.assertEqual(sayi.sure_ekle("2026-08-31", {"deger": 6, "birim": "ay"}), "2027-02-28")
        self.assertEqual(sayi.sure_ekle("2026-01-10", {"deger": 120, "birim": "gun"}), "2026-05-10")
        self.assertEqual(sayi.ay_farki("2024-05-31", "2024-11-01"), 6)
        self.assertTrue(sayi.ay_gecerli("2026-11"))
        self.assertFalse(sayi.ay_gecerli("2026-13"))


if __name__ == "__main__":
    unittest.main()


class ProjeKoduTireli(unittest.TestCase):
    """Projenin kodu tire taşıyabilir. Örnek: `great-doers`. Proje ortağın kaydından okunur, kodunun başından değil.

    Eski kod projeyi ortak kodunun ilk parçasından buluyordu. `great-doers-cozum-01` kodunda proje `great` çıkardı.
    """

    def test_proje_aylari_projeyi_ortak_kaydindan_okur(self):
        esas = ozetler.proje_aylari(*self._hesapla(hesap_kur()))
        istoc = [k for k in esas if k["proje"] == "istoc"]
        self.assertGreater(sum(k["nakit_hakedis"] for k in istoc), 0)

        def tasi(kayitlar):
            return [{**k, "proje": "great-doers"} if k.get("proje") == "istoc" else k for k in kayitlar]

        # Ortak kodları aynı kalır (`istoc-cozum-01`). Yalnız kayıtlardaki proje değişir.
        tasinan = hesap_kur(
            ortaklar=tasi(ornek.dosya("ortaklar")),
            musteriler=tasi(ornek.dosya("musteriler")),
            kural_setleri=tasi(ornek.dosya("kural-setleri")),
        )
        sonuc = ozetler.proje_aylari(*self._hesapla(tasinan))
        self.assertEqual([k for k in sonuc if k["proje"] == "istoc"], [])
        self.assertEqual([{**k, "proje": "istoc"} for k in sonuc if k["proje"] == "great-doers"], istoc)

    def test_ay_kapanisi_ortagi_kaydindaki_projeyle_sayar(self):
        """Bir projenin kodu başka projenin kodunun başı olabilir: `great` ve `great-doers`."""
        proje_aylari = [
            {"proje": "great", "ay": "2026-10", "ortaklara_odenecek": 0},
            {"proje": "great-doers", "ay": "2026-10", "ortaklara_odenecek": 100},
        ]
        ortak_aylari = [
            {"ortak_kodu": "great-doers-cozum-01", "ay": "2026-10", "toplam_hakedis": 100},
            {"ortak_kodu": "eski-kodlu-ortak", "ay": "2026-10", "toplam_hakedis": 50},
        ]
        projeler = {"great-doers-cozum-01": "great-doers", "eski-kodlu-ortak": "great-doers"}
        kapanislar = ozetler.ay_kapanislari_uret(proje_aylari, ortak_aylari, "2026-11", "Deneme", projeler)
        self.assertEqual({k["proje"]: k["ortak_sayisi"] for k in kapanislar}, {"great": 0, "great-doers": 2})
        # Proje eşlemesi verilmezse eski kural kalır: ortak kodunun başı projedir.
        eski = ozetler.ay_kapanislari_uret(proje_aylari[1:], ortak_aylari, "2026-11", "Deneme")
        self.assertEqual(eski[0]["ortak_sayisi"], 1)

    def test_ay_kapanisi_kurulurken_ortaklarin_projesi_kayitlardan_verilir(self):
        from unittest.mock import patch

        from sales_partner_core.hakedis import kapanis
        from sales_partner_core.hakedis.bellek import BellekDepo
        from sales_partner_core.hakedis.gorunum import Gorunum

        depo = BellekDepo.ornekten()
        depo._kapanislar = []
        g = Gorunum(depo, "istoc")
        with patch.object(ozetler, "ay_kapanislari_uret", wraps=ozetler.ay_kapanislari_uret) as casus:
            kurulan = kapanis.kapanis_bul(g, g.bu_ay)
        self.assertEqual(kurulan["proje"], "istoc")
        verilen = casus.call_args.kwargs["ortak_projeleri"]
        self.assertEqual(verilen, {kod: o["proje"] for kod, o in g.hesap.ortaklar.items()})
        self.assertGreater(len(verilen), 0)

    @staticmethod
    def _hesapla(hesap):
        return hesap, hesap.butun_satirlar(), hesap.prim_satirlari()
