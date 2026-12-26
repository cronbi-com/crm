"""Teklifi düzenleme, kopyalama ve kabul edilen teklifi fırsata işleme testleri.

Kabul cümlesi: Taslak teklif düzenlenir. Her teklif yeni bir taslağa kopyalanır ve kaynağı bilinir.
Kabul edilen teklif, kullanıcı onay verince fırsatın tutarını ve aşamasını tek istekte değiştirir.
İstekler gerçek yönlendiriciden geçer.
"""

import frappe

from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, ORTAK
from sales_partner_core.crm.test_teklif_baglantisi import BaglantiTesti


def alanlar(miktar: int = 3, **ek) -> dict:
    return {
        "para_birimi": "TRY",
        "gecerlilik_tarihi": "2026-12-15",
        "kalemler": [{"urun_kodu": "URN-0002", "miktar": miktar, "iskonto_yuzdesi": 7}],
        **ek,
    }


class TeklifIslemiTesti(BaglantiTesti):
    def taslak(self, firsat: str = "FRS-0001", **ek) -> dict:
        durum, yanit, _ = self.istek("POST", "crm/teklifler", {"firsat_kodu": firsat, "alanlar": alanlar(**ek)})
        self.assertEqual(durum, 201, yanit)
        return yanit

    def duzenle(self, teklif: dict, yeni: dict, surum: str | None = None):
        return self.istek("PUT", f"crm/teklifler/{teklif['kod']}", {"alanlar": yeni, "surum": surum or teklif["surum"]})

    def kabul_et(self, kod: str = "TKL-0001") -> dict:
        t = self.teklif(kod)
        durum, yanit, _ = self.istek("PATCH", f"crm/teklifler/{kod}", {"durum": "kabul", "surum": t["surum"]})
        self.assertEqual(durum, 200, yanit)
        return yanit

    def isle(self, teklif: dict, **ek):
        oneri = teklif["firsat_onerisi"] or {"firsat_surumu": "1"}
        govde = {"surum": teklif["surum"], "firsat_surumu": oneri["firsat_surumu"], **ek}
        return self.istek("POST", f"crm/teklifler/{teklif['kod']}/firsata-isle", govde)


class TestDuzenleme(TeklifIslemiTesti):
    def test_taslak_teklif_duzenlenir_ve_hesap_yenilenir(self):
        t = self.taslak()
        self.assertEqual(
            t["form_degerleri"],
            {
                "para_birimi": "TRY",
                "gecerlilik_tarihi": "2026-12-15",
                "kalemler": [{"urun_kodu": "URN-0002", "miktar": 3, "iskonto_yuzdesi": 7}],
            },
        )
        durum, yeni, _ = self.duzenle(t, alanlar(miktar=5, gecerlilik_tarihi=None))
        self.assertEqual(durum, 200, yeni)
        self.assertEqual([yeni["kod"], yeni["durum"], yeni["kalemler"][0]["miktar"]], [t["kod"], "taslak", 5])
        self.assertIsNone(yeni["gecerlilik_tarihi"])
        self.assertGreater(yeni["genel_toplam"], t["genel_toplam"])
        self.assertNotEqual(yeni["surum"], t["surum"])
        cumle = frappe.get_all("SP CRM Denetim", filters={"kayit_kodu": t["kod"]}, pluck="cumle", order_by="creation desc, name desc", limit=1)
        self.assertEqual(cumle, [f"Seda Özdemir {t['kod']} numaralı teklifi düzenledi."])

    def test_eski_surum_gonderilmis_teklif_ve_hatali_form_reddedilir(self):
        t = self.taslak()
        self.assertEqual(self.hata(self.duzenle(t, alanlar(), surum="eski"))[0], 409)
        self.assertEqual(self.hata(self.duzenle(t, alanlar(kalemler=[])))[:2], [400, "alan-gecersiz"])
        self.assertEqual(
            self.hata(self.duzenle(self.teklif("TKL-0001"), alanlar())),
            [409, "teklif-taslak-degil", "Yalnız taslak teklif düzenlenir. Bu teklifi kopyalayın ve kopyayı değiştirin."],
        )

    def test_muhasebe_duzenleyemez_baska_ortak_teklifi_bulamaz(self):
        t = self.taslak()
        self.kullanici = MUHASEBE
        self.assertEqual(self.duzenle(t, alanlar())[0], 403)
        self.kullanici = LIDER
        self.assertEqual(self.duzenle(t, alanlar())[0], 404)

    def test_paylasilan_taslak_duzenlenince_musteri_yeni_belgeyi_gorur(self):
        t = self.taslak()
        belirtec = self.olustur(t["kod"])[1]["belirtec"]
        once = self.ac(belirtec)[1]
        durum, yeni, _ = self.duzenle(self.teklif(t["kod"]), alanlar(miktar=9, gecerlilik_tarihi="2026-12-20"))
        self.assertEqual(durum, 200, yeni)
        sonra = self.ac(belirtec)[1]
        self.assertNotEqual(sonra["belge_html"], once["belge_html"])
        self.assertIn("20 Aralık 2026", sonra["cumle"])
        self.assertEqual(yeni["baglanti"]["bitis_tarihi"], "2026-12-20")

    def test_kapanan_urun_form_degerlerinde_bos_gelir(self):
        t = self.taslak()
        frappe.db.set_value("CRM Product", "URN-0002", "disabled", 1)
        self.assertEqual(self.teklif(t["kod"])["form_degerleri"]["kalemler"], [{"miktar": 3, "iskonto_yuzdesi": 7}])


class TestKopyalama(TeklifIslemiTesti):
    def test_kopya_yeni_taslaktir_ve_kaynagini_bilir(self):
        once = self.teklif("TKL-0001")
        self.assertEqual([once["kaynak_teklif"], once["firsat_acik"]], [None, True])
        govde = {"firsat_kodu": "FRS-0001", "alanlar": alanlar(miktar=1), "kaynak_teklif": "TKL-0001"}
        durum, kopya, _ = self.istek("POST", "crm/teklifler", govde)
        self.assertEqual(durum, 201, kopya)
        self.assertEqual([kopya["durum"], kopya["kaynak_teklif"]], ["taslak", "TKL-0001"])
        # Kaynak teklif değişmez.
        self.assertEqual(self.teklif("TKL-0001"), once)
        cumle = frappe.get_all("SP CRM Denetim", filters={"kayit_kodu": kopya["kod"]}, pluck="cumle", limit=1)
        self.assertEqual(cumle, [f"Seda Özdemir {kopya['kod']} numaralı teklifi TKL-0001 numaralı tekliften hazırladı."])

    def test_gorulemeyen_ve_baska_firsatin_teklifi_kaynak_olmaz(self):
        govde = {"firsat_kodu": "FRS-0001", "alanlar": alanlar(), "kaynak_teklif": "TKL-0002"}
        self.assertEqual(self.hata(self.istek("POST", "crm/teklifler", govde))[:2], [404, "kayit-yok"])
        govde["kaynak_teklif"] = 5
        self.assertEqual(self.istek("POST", "crm/teklifler", govde)[0], 404)
        # Kaynak teklif aynı fırsatın teklifi olmalıdır.
        govde = {"firsat_kodu": "FRS-0002", "alanlar": alanlar(), "kaynak_teklif": "TKL-0001"}
        self.assertEqual(self.istek("POST", "crm/teklifler", govde)[0], 404)

    def test_suresi_gecen_gun_kopya_formuna_gelmez(self):
        frappe.db.set_value("SP CRM Teklif", "TKL-0001", "gecerlilik_tarihi", "2026-11-10")
        self.assertIsNone(self.teklif("TKL-0001")["form_degerleri"]["gecerlilik_tarihi"])


class TestFirsataIsleme(TeklifIslemiTesti):
    def firsat(self) -> dict:
        return self.istek("GET", "crm/firsatlar/FRS-0001")[1]["firsat"]

    def test_kabul_firsati_kendiliginden_degistirmez_onay_tek_istekte_ikisini_yazar(self):
        self.assertIsNone(self.teklif("TKL-0001")["firsat_onerisi"])
        frappe.db.set_value("CRM Deal", {"sp_kod": "FRS-0001"}, "deal_value", 80000)
        t = self.kabul_et()
        firsat = self.firsat()
        self.assertEqual([firsat["tutar"], firsat["asama"]], [80000, "teklif"])
        kdv_haric = t["ara_toplam"] - t["iskonto_tutari"]
        self.assertEqual(
            t["firsat_onerisi"], {"firsat_surumu": firsat["surum"], "firsat_tutari": 80000, "yeni_tutar": kdv_haric}
        )
        durum, sonra, _ = self.isle(t)
        self.assertEqual(durum, 200, sonra)
        self.assertIsNone(sonra["firsat_onerisi"])
        self.assertFalse(sonra["firsat_acik"])
        firsat = self.firsat()
        # Fırsatın tutarı KDV hariçtir. Hakediş bu tutardan hesaplanır.
        self.assertEqual([firsat["tutar"], firsat["asama"]], [kdv_haric, "kazanildi"])
        # Aynı istek ikinci kez gelirse fırsat yeniden değişmez.
        self.assertEqual(self.hata(self.isle(t))[:2], [409, "firsat-kapali"])

    def test_dovizli_teklif_lirayla_yazilir(self):
        t = self.taslak(para_birimi="USD")
        for yeni in ("gonderildi", "kabul"):
            durum, t, _ = self.istek("PATCH", f"crm/teklifler/{t['kod']}", {"durum": yeni, "surum": t["surum"]})
            self.assertEqual(durum, 200, t)
        kur = frappe.db.get_value("SP CRM Teklif", t["kod"], "kur")
        self.assertGreater(kur, 1)
        self.assertAlmostEqual(t["firsat_onerisi"]["yeni_tutar"], (t["ara_toplam"] - t["iskonto_tutari"]) * kur, places=1)

    def test_kabul_edilmeyen_teklif_eski_surum_ve_yetkisiz_kullanici_reddedilir(self):
        t = self.teklif("TKL-0001")
        self.assertEqual(self.hata(self.isle(t))[:2], [409, "teklif-kabul-degil"])
        t = self.kabul_et()
        once = self.firsat()
        self.assertEqual(self.isle(t, surum="eski")[0], 409)
        self.assertEqual(self.isle(t, firsat_surumu="eski")[0], 409)
        self.kullanici = MUHASEBE
        self.assertEqual(self.isle(t)[0], 403)
        self.kullanici = LIDER
        self.assertEqual(self.isle(t)[0], 404)
        self.kullanici = ORTAK
        self.assertEqual(self.firsat(), once)
