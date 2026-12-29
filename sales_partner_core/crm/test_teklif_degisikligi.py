"""Teklifi düzenleme, kopyalama ve kabul edilen teklifi fırsata işleme testleri.

Kabul cümlesi: Taslak teklif düzenlenir. Her teklif yeni bir taslağa kopyalanır ve kaynağı bilinir.
Kabul edilen teklif, kullanıcı onay verince fırsatın tutarını ve aşamasını tek istekte değiştirir.
İstekler gerçek yönlendiriciden geçer.
"""

import json

import frappe

from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, ORTAK, SAHIP, teklif_postasi
from sales_partner_core.crm.test_teklif_baglantisi import BaglantiTesti


def alanlar(miktar: int = 3, **ek) -> dict:
    return {
        "para_birimi": "TRY",
        "gecerlilik_tarihi": "2026-12-15",
        "kalemler": [{"urun_kodu": "URN-0002", "miktar": miktar, "iskonto_yuzdesi": 7}],
        **ek,
    }


# Üç örnek paket. Müşteri yalnız birini alır. Kapsam metni ve fiyatlar kurgudur.
PAKETLER = [
    {"urun_kodu": "URN-0001", "miktar": 1, "kapsam": "Aylık, 100 kullanıcı"},
    {"urun_kodu": "URN-0002", "miktar": 1, "iskonto_yuzdesi": 10},
    {"urun_kodu": "URN-0003", "miktar": 1},
]


def secenekli(**ek) -> dict:
    return {"sunum": "secenek", "para_birimi": "TRY", "gecerlilik_tarihi": "2026-12-15", "kalemler": PAKETLER, **ek}


class TeklifIslemiTesti(BaglantiTesti):
    def secenekli_teklif(self, durum: str = "gonderildi", **ek) -> dict:
        """Üç paketli örnek teklif. Durumu istenen duruma getirilir."""
        kod, t, _ = self.istek("POST", "crm/teklifler", {"firsat_kodu": "FRS-0001", "alanlar": secenekli(**ek)})
        self.assertEqual(kod, 201, t)
        if durum != "taslak":
            t = self.durum_yaz(t, "gonderildi")
        return t

    def durum_yaz(self, t: dict, durum: str, beklenen: int = 200, **ek) -> dict:
        kod, yanit, _ = self.istek("PATCH", f"crm/teklifler/{t['kod']}", {"durum": durum, "surum": t["surum"], **ek})
        self.assertEqual(kod, beklenen, yanit)
        return yanit

    def son_degisiklikler(self, kod: str) -> list:
        ham = frappe.get_all("SP CRM Denetim", filters={"kayit_kodu": kod}, pluck="degisiklikler", order_by="creation desc, name desc", limit=1)
        return json.loads(ham[0])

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
                "sunum": "toplam",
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

    def test_gorulemeyen_teklif_kaynak_olmaz(self):
        govde = {"firsat_kodu": "FRS-0001", "alanlar": alanlar(), "kaynak_teklif": "TKL-0002"}
        self.assertEqual(self.hata(self.istek("POST", "crm/teklifler", govde))[:2], [404, "kayit-yok"])
        self.assertNotIn("TKL-0002", str(self.istek("GET", "crm/teklifler")[1]))
        for kaynak in (5, "", "TKL-9999", ["TKL-0001"]):
            govde["kaynak_teklif"] = kaynak
            self.assertEqual(self.istek("POST", "crm/teklifler", govde)[0], 404, kaynak)

    def test_gorulen_eski_teklif_baska_musteriye_baslangic_olur(self):
        eski = self.secenekli_teklif(kapak_yazisi="Örnek kapak.", kosullar="Örnek koşul.")
        frappe.db.set_value("SP CRM Teklif Kalemi", {"parent": eski["kod"], "idx": 1}, "birim_fiyat", 1)
        form = self.teklif(eski["kod"])["form_degerleri"]
        govde = {"firsat_kodu": "FRS-0002", "alanlar": {**form, "gecerlilik_tarihi": None}, "kaynak_teklif": eski["kod"]}
        durum, yeni, _ = self.istek("POST", "crm/teklifler", govde)
        self.assertEqual(durum, 201, yeni)
        self.assertEqual([yeni["firsat_kodu"], yeni["durum"], yeni["kaynak_teklif"]], ["FRS-0002", "taslak", eski["kod"]])
        self.assertEqual([yeni["kapak_yazisi"], yeni["kosullar"]], ["Örnek kapak.", "Örnek koşul."])
        self.assertEqual([yeni["baglanti"], yeni["secilen_paket"], yeni["gecerlilik_tarihi"]], [None, None, None])
        self.assertEqual(yeni["kalemler"][0]["kapsam"], "Aylık, 100 kullanıcı")
        # Fiyat eski tekliften değil, ürünün bugünkü fiyatından gelir.
        self.assertEqual(yeni["kalemler"][0]["birim_fiyat"], 24000)
        # Fırsatı sonradan devralan kullanıcı, göremediği eski teklifin numarasını okumaz.
        frappe.db.set_value("CRM Deal", {"sp_kod": "FRS-0001"}, "deal_owner", SAHIP)
        self.assertIsNone(self.teklif(yeni["kod"])["kaynak_teklif"])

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
            t["firsat_onerisi"],
            {"firsat_surumu": firsat["surum"], "firsat_tutari": 80000, "yeni_tutar": kdv_haric, "doviz": None},
        )
        durum, sonra, _ = self.isle(t)
        self.assertEqual(durum, 200, sonra)
        self.assertIsNone(sonra["firsat_onerisi"])
        self.assertFalse(sonra["firsat_acik"])
        firsat = self.firsat()
        # Fırsatın tutarı KDV hariçtir. Hakediş bu tutardan hesaplanır.
        self.assertEqual([firsat["tutar"], firsat["asama"]], [kdv_haric, "kazanildi"])
        asama, tutar = self.son_degisiklikler("FRS-0001")
        self.assertEqual([asama["alan"], tutar["alan"], tutar["eski"]], ["Aşama", "Tutar (₺)", "80.000 ₺"])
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
        haric = round(t["ara_toplam"] - t["iskonto_tutari"], 2)
        self.assertEqual(t["firsat_onerisi"]["doviz"], {"para_birimi": "USD", "tutar": haric, "kur": kur})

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


class TestSecenekliTeklif(TeklifIslemiTesti):
    """Kabul cümlesi: Seçenekli teklifte paketler toplanmaz. Fırsata yalnız seçilen paketin KDV hariç tutarı yazılır."""

    def firsat(self) -> dict:
        return self.istek("GET", "crm/firsatlar/FRS-0001")[1]["firsat"]

    def test_paketler_toplanmaz_her_paket_kdv_haric_fiyatini_yazar(self):
        for t in (
            self.istek("POST", "crm/teklifler/onizle", {"firsat_kodu": "FRS-0001", "alanlar": secenekli()})[1],
            self.secenekli_teklif("taslak"),
        ):
            self.assertEqual(t["sunum"], "secenek")
            self.assertEqual([t[ad] for ad in ("ara_toplam", "iskonto_tutari", "kdv_tutari", "genel_toplam")], [None] * 4)
            self.assertEqual(
                [(k["sira"], k["haric_tutar"], k["fiyat_metni"], k["notlar"]) for k in t["kalemler"]],
                [
                    (1, 24000, "24.000 TL + KDV", ["Aylık, 100 kullanıcı"]),
                    (2, 43200, "43.200 TL + KDV", ["Fiyattan %10 iskonto düşüldü."]),
                    (3, 96000, "96.000 TL + KDV", []),
                ],
            )
        self.assertIsNone(t["secilen_paket"])

    def test_toplam_teklifin_yaniti_eskisiyle_aynidir(self):
        t = self.teklif("TKL-0001")
        self.assertEqual([t["sunum"], t["secilen_paket"], t["genel_toplam"]], ["toplam", None, 115200])
        self.assertFalse({"sira", "haric_tutar", "fiyat_metni", "notlar", "kapsam"} & set(t["kalemler"][0]))
        # Göçten önce yazılan teklifte alan boştur. Boş değer tek toplam sayılır.
        frappe.db.sql("update `tabSP CRM Teklif` set sunum = null, secilen_paket = 0 where name = 'TKL-0001'")
        self.assertEqual(self.teklif("TKL-0001"), t)

    def test_dovizli_paketin_fiyati_kendi_simgesiyle_yazilir(self):
        t = self.secenekli_teklif("taslak", para_birimi="USD")
        self.assertEqual(t["kalemler"][0]["fiyat_metni"], "$600,00 + KDV")

    def test_kapsam_kapak_yazisi_ve_kosullar_teklife_ozeldir(self):
        ozel = {"kapak_yazisi": "Merhaba.\nPaketler aşağıdadır.", "kosullar": "Destek ücretsizdir.\nFiyatlar yıl sonuna kadar geçerlidir."}
        t = self.secenekli_teklif("taslak", **ozel)
        self.assertEqual([t["kapak_yazisi"], t["kosullar"]], list(ozel.values()))
        self.assertEqual({ad: t["form_degerleri"][ad] for ad in ozel}, ozel)
        self.assertEqual([t["form_degerleri"]["sunum"], t["form_degerleri"]["kalemler"][0]["kapsam"]], ["secenek", "Aylık, 100 kullanıcı"])
        # Alan boşaltılınca ortak metne dönülür.
        durum, yeni, _ = self.duzenle(t, secenekli(kapak_yazisi="  ", kosullar=None))
        self.assertEqual([durum, yeni["kapak_yazisi"], yeni["kosullar"]], [200, None, None])

    def test_hatali_secenek_alanlari_reddedilir(self):
        for ek in (
            {"sunum": "olmayan"},
            {"sunum": ["secenek"]},
            {"kapak_yazisi": "a" * 601},
            {"kapak_yazisi": "\n".join("abcdefg")},
            {"kosullar": 5},
            {"kosullar": "a" * 1001},
            {"kalemler": [{**PAKETLER[0], "kapsam": "a" * 81}]},
            {"kalemler": [{**PAKETLER[0], "kapsam": 5}]},
        ):
            yanit = self.istek("POST", "crm/teklifler", {"firsat_kodu": "FRS-0001", "alanlar": secenekli(**ek)})
            self.assertEqual(self.hata(yanit)[:2], [400, "alan-gecersiz"], ek)

    def test_temsilci_kabul_yazarken_paketi_secer(self):
        t = self.secenekli_teklif()
        for paket in (None, 0, 4, "2", True, 1.5):
            ek = {} if paket is None else {"paket": paket}
            self.assertEqual(self.durum_yaz(t, "kabul", 400, **ek)["kod"], "paket-secin", paket)
        self.assertEqual(self.teklif(t["kod"])["durum"], "gonderildi")
        t = self.durum_yaz(t, "kabul", paket=2)
        self.assertEqual([t["durum"], t["secilen_paket"]], ["kabul", 2])
        cumle = frappe.get_all("SP CRM Denetim", filters={"kayit_kodu": t["kod"]}, pluck="cumle", order_by="creation desc, name desc", limit=1)[0]
        self.assertIn("Seçilen paket: Mağaza paketi (yıllık).", cumle)
        self.assertEqual(
            self.son_degisiklikler(t["kod"]),
            [
                {"alan": "Teklifin durumu", "eski": "Gönderildi", "yeni": "Kabul edildi"},
                {"alan": "Seçilen paket", "eski": None, "yeni": "Mağaza paketi (yıllık)"},
            ],
        )

    def test_ret_paket_istemez_ve_toplam_teklif_paketi_yok_sayar(self):
        t = self.durum_yaz(self.secenekli_teklif(), "red", paket=2)
        self.assertIsNone(t["secilen_paket"])
        self.assertIsNone(self.durum_yaz(self.teklif("TKL-0001"), "kabul", paket=1)["secilen_paket"])

    def test_firsata_yalniz_secilen_paketin_kdv_haric_tutari_yazilir(self):
        t = self.durum_yaz(self.secenekli_teklif(), "kabul", paket=2)
        self.assertEqual(t["firsat_onerisi"]["yeni_tutar"], 43200)
        self.assertEqual(self.isle(t)[0], 200)
        self.assertEqual([self.firsat()["tutar"], self.firsat()["asama"]], [43200, "kazanildi"])

    def test_dovizli_secimde_firsat_lirayla_yazilir(self):
        t = self.durum_yaz(self.secenekli_teklif(para_birimi="USD"), "kabul", paket=1)
        self.assertEqual(t["firsat_onerisi"]["yeni_tutar"], 24000)

    def test_satisci_tutari_degistirmez_ya_da_dogrusunu_yazar(self):
        acik = frappe.db.get_value("CRM Deal", {"sp_kod": "FRS-0001"}, "status")
        for tutar, beklenen in ((80000, 80000), (288000.505, 288000.51), (None, 24000)):
            with self.subTest(tutar):
                frappe.db.set_value("CRM Deal", {"sp_kod": "FRS-0001"}, {"deal_value": 80000, "status": acik})
                t = self.durum_yaz(self.secenekli_teklif(), "kabul", paket=1)
                durum, yanit, _ = self.isle(t, **({} if tutar is None else {"tutar": tutar}))
                self.assertEqual(durum, 200, yanit)
                firsat = self.firsat()
                self.assertEqual([firsat["tutar"], firsat["asama"]], [beklenen, "kazanildi"])
                cumle = frappe.get_all("SP CRM Denetim", filters={"kayit_kodu": "FRS-0001"}, pluck="cumle", order_by="creation desc, name desc", limit=1)[0]
                self.assertIn("Fırsatın tutarını değiştirmedi." if tutar == 80000 else "ve tutarını güncelledi.", cumle)

    def test_gecersiz_tutar_firsata_yazilmaz(self):
        t = self.durum_yaz(self.secenekli_teklif(), "kabul", paket=1)
        once = self.firsat()
        for tutar in (0, -5, 0.001, "24000", True, None, [1], 10**13, float("nan")):
            sonuc = self.hata(self.isle(t, tutar=tutar))
            self.assertEqual(sonuc, [400, "tutar-gecersiz", "Tutarı rakamla yazın. Tutar 0’dan büyük olmalı."], tutar)
        self.assertEqual(self.firsat(), once)

    def test_secimi_olmayan_kabul_firsata_islenmez(self):
        # Ekranlar bu duruma izin vermez. Veri elle bozulursa toplam yazılmaz.
        t = self.secenekli_teklif()
        frappe.db.set_value("SP CRM Teklif", t["kod"], "durum", "kabul")
        t, once = self.teklif(t["kod"]), self.firsat()
        self.assertIsNone(t["firsat_onerisi"])
        self.assertEqual(self.hata(self.isle({**t, "firsat_onerisi": {"firsat_surumu": once["surum"]}}))[:2], [409, "paket-secilmedi"])
        self.assertEqual(self.firsat(), once)

    def test_kayit_secimsiz_kabulu_hicbir_yoldan_almaz(self):
        belge = frappe.get_doc("SP CRM Teklif", self.secenekli_teklif()["kod"])
        belge.durum = "kabul"
        self.assertRaises(frappe.ValidationError, belge.save, ignore_permissions=True)

    def test_fiyati_yazilmayan_paket_gonderilemez_ve_paylasilamaz(self):
        t = self.secenekli_teklif("taslak")
        satir = {"parent": t["kod"], "idx": 2}
        frappe.db.set_value("SP CRM Teklif Kalemi", satir, "birim_fiyat", 0)
        istekler = (
            ("PATCH", f"crm/teklifler/{t['kod']}", {"durum": "gonderildi", "surum": t["surum"]}),
            ("POST", f"crm/teklifler/{t['kod']}/baglanti", None),
            ("POST", "crm/eposta/onizle", teklif_postasi(t["kod"])),
            ("POST", "crm/eposta/gonder", teklif_postasi(t["kod"])),
            ("GET", f"crm/teklifler/{t['kod']}/pdf", None),
        )
        for istek in istekler:
            durum, kod, mesaj = self.hata(self.istek(*istek))
            self.assertEqual([durum, kod], [409, "fiyat-yok"], istek)
            self.assertIn("“Mağaza paketi (yıllık)”", mesaj)
            self.assertIn("Sonra teklifi düzenleyin ve yeniden kaydedin.", mesaj)
        # Fiyatı yazılan paket ve 0 tutarlı tek toplamlı teklif gider.
        frappe.db.set_value("SP CRM Teklif Kalemi", satir, "birim_fiyat", 100)
        self.assertEqual(self.olustur(t["kod"])[0], 200)
        tek = self.taslak()
        frappe.db.set_value("SP CRM Teklif Kalemi", {"parent": tek["kod"]}, "birim_fiyat", 0)
        self.assertEqual(self.olustur(tek["kod"])[0], 200)
        self.assertEqual(self.istek("GET", f"crm/teklifler/{tek['kod']}/pdf")[0], 200)
        self.durum_yaz(tek, "gonderildi")

    def test_kapak_yazisinin_siniri_paragraf_diye_soylenir(self):
        govde = {"firsat_kodu": "FRS-0001", "alanlar": secenekli(kapak_yazisi="a\nb\nc\nd\ne\nf")}
        self.assertEqual(self.hata(self.istek("POST", "crm/teklifler", govde))[2], "Kapak yazısı en çok 5 paragraf olabilir.")
        durum, form, _ = self.istek("GET", "crm/sema/teklif")
        self.assertEqual(durum, 200)
        self.assertIn("En çok 5 paragraf ve 600 karakter yazın.", str(form))
