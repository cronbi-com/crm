"""Süren işler ve kayıt araması uçlarının testleri. Frappe gerekmez.

Çalıştırma: `python3 -m unittest sales_partner_core.hakedis.test_asistan`

Testler ön yüzün örnek API testlerinin karşılığıdır. Kaynak dosyalar:
`asistan.test.ts` ve `src/baglanti/asistan/isler.test.ts`.
"""

from __future__ import annotations

import unittest

from sales_partner_core.hakedis import uclar_asistan as ua
from sales_partner_core.hakedis import uclar_odeme as uo
from sales_partner_core.hakedis.test_uclar import Baglam, Temel

IS_ALANLARI = ["kod", "tur", "baslik", "durum", "durum_cumlesi", "baslangic", "bitis", "adres"]
SONUC_ALANLARI = ["tur", "kimlik", "baslik", "aciklama", "adres"]


class SurenIsler(Temel):
    def isler(self, b) -> list:
        return self.govde(ua.isleri_getir, b)["isler"]

    def test_sahip_dort_isi_sunucudaki_durumlariyla_alir(self):
        isler = self.isler(self.sahip)
        self.assertEqual(
            [i["kod"] for i in isler],
            ["ay-kapanisi-2026-11", "senaryo-S-0001", "aktarim-2026-10", "ay-kapanisi-2026-10"],
        )
        self.assertEqual([i["tur"] for i in isler], ["ay_kapanisi", "senaryo", "aktarim", "ay_kapanisi"])
        # Ekim 2026 kapanışı açık başlar. Bu yüzden kapanış ve aktarım sıradadır.
        self.assertEqual([i["durum"] for i in isler], ["sirada", "tamamlandi", "sirada", "sirada"])
        self.assertTrue(all(sorted(i) == sorted(IS_ALANLARI) for i in isler))

    def test_cumleler_ve_adresler_ornek_api_ile_aynidir(self):
        bu_ay, senaryo, aktarim, onceki = self.isler(self.sahip)
        self.assertEqual(bu_ay["baslik"], "Kasım 2026 ay kapanışı")
        self.assertEqual(bu_ay["durum_cumlesi"], "Kasım 2026 ayı henüz bitmedi. Ay 30 Kasım 2026 Pazartesi günü biter.")
        self.assertEqual(bu_ay["adres"], "/yonetim/ay-kapanisi/2026-11")
        self.assertEqual(senaryo["baslik"], "Senaryo: Kadrolu uzman prim oranı")
        self.assertIn("daha az prim ödenirdi.", senaryo["durum_cumlesi"])
        self.assertEqual(senaryo["adres"], "/yonetim/senaryolar/S-0001")
        self.assertEqual(aktarim["baslik"], "Ekim 2026 ödeme listesinin bankaya aktarımı")
        self.assertEqual(aktarim["durum_cumlesi"], "28 ödeme talebi onay bekliyor. Onaydan sonra aktarım başlar.")
        self.assertEqual(aktarim["adres"], "/yonetim/odemeler?ay=2026-10")
        self.assertEqual(onceki["durum_cumlesi"], "Kapanış henüz başlamadı.")
        self.assertEqual([onceki["baslangic"], onceki["bitis"]], [None, None])

    def test_muhasebe_ve_operasyon_ayni_listeyi_alir(self):
        beklenen = self.isler(self.sahip)
        self.assertEqual(self.isler(self.muhasebe), beklenen)
        self.assertEqual(self.isler(Baglam("operasyon")), beklenen)

    def test_ortak_ve_ag_lideri_icin_liste_bostur(self):
        self.assertEqual(self.isler(self.ortak), [])
        self.assertEqual(self.isler(self.lider), [])

    def test_kapanis_ilerledikce_isin_durumu_degisir(self):
        uo.kapanisi_baslat(self.depo, self.sahip, "2026-10")
        onceki = self.isler(self.sahip)[-1]
        self.assertEqual([onceki["durum"], onceki["durum_cumlesi"]], ["calisiyor", "Ön kapanış sürüyor."])
        self.assertEqual(onceki["baslangic"], "2026-11-18")
        uo.kapanisi_ilerlet(self.depo, self.sahip, "2026-10", {"islem": "kapat"})
        onceki = self.isler(self.sahip)[-1]
        self.assertEqual(
            [onceki["durum"], onceki["durum_cumlesi"]], ["calisiyor", "Kapanış onaylandı. Ödeme talepleri açılıyor."]
        )
        uo.kapanisi_ilerlet(self.depo, self.sahip, "2026-10", {"islem": "odeme_talebi_ac"})
        onceki = self.isler(self.sahip)[-1]
        self.assertEqual(
            [onceki["durum"], onceki["durum_cumlesi"]], ["tamamlandi", "Kapanış bitti. Ödeme talepleri açıldı."]
        )

    def test_aktarim_onaydan_sonra_calisir_ve_odeme_bitince_tamamlanir(self):
        for islem in (None, "kapat", "odeme_talebi_ac"):
            if islem is None:
                uo.kapanisi_baslat(self.depo, self.sahip, "2026-10")
            else:
                uo.kapanisi_ilerlet(self.depo, self.sahip, "2026-10", {"islem": islem})
        talepler = [t for t in self.depo.odeme_talepleri("istoc") if t["ay"] == "2026-10"]
        self.depo.odeme_talebi_yaz({**talepler[0], "durum": "onaylandi"})
        aktarim = self.isler(self.sahip)[2]
        self.assertEqual([aktarim["durum"], aktarim["durum_cumlesi"]], ["calisiyor", "Liste bankaya aktarılıyor."])
        for t in talepler:
            self.depo.odeme_talebi_yaz({**t, "durum": "odendi"})
        aktarim = self.isler(self.sahip)[2]
        self.assertEqual([aktarim["durum"], aktarim["durum_cumlesi"]], ["tamamlandi", "Liste bankaya aktarıldı."])

    def test_baska_projenin_isi_listeye_girmez(self):
        segika = self.isler(Baglam("sahip", proje="segika"))
        self.assertTrue(segika)
        self.assertNotIn("senaryo-S-0001", [i["kod"] for i in segika])
        self.assertEqual(segika[-1]["durum_cumlesi"], "Kapanış henüz başlamadı.")

    def test_bos_projede_hata_vermez(self):
        isler = self.isler(Baglam("sahip", proje="bos-proje"))
        self.assertEqual([i["kod"] for i in isler], ["ay-kapanisi-2026-11"])


class KayitArama(Temel):
    def ara(self, b, q) -> list:
        govde = self.govde(ua.kayit_ara, b, q=q)
        self.assertEqual(list(govde), ["sorgu", "sonuclar"])
        self.assertTrue(all(list(s) == SONUC_ALANLARI for s in govde["sonuclar"]))
        return govde["sonuclar"]

    def test_kisa_ya_da_bos_arama_400_alir(self):
        for q in (None, "", " ", "a", "  a  "):
            h = self.hata(400, "arama-kisa", ua.kayit_ara, self.sahip, q=q)
            self.assertEqual(h.mesaj, "Lütfen en az 2 harf yazın.")

    def test_sorgu_kirpilarak_geri_doner(self):
        self.assertEqual(self.govde(ua.kayit_ara, self.sahip, q="  seda  ")["sorgu"], "seda")

    def test_personel_ortagi_musteriyi_odemeyi_ve_karari_bulur(self):
        sonuclar = self.ara(self.sahip, "seda")
        self.assertEqual(
            sonuclar[0],
            {
                "tur": "ortak",
                "kimlik": "istoc-cozum-05",
                "baslik": "Seda Özdemir",
                "aciklama": "Ortak kodu istoc-cozum-05.",
                "adres": "/yonetim/ortaklar/istoc-cozum-05",
            },
        )
        odeme = next(s for s in sonuclar if s["tur"] == "odeme")
        self.assertEqual(odeme["baslik"], "Seda Özdemir, Ekim 2026 ödemesi")
        self.assertEqual(odeme["adres"], "/yonetim/odemeler?ay=2026-10")
        self.assertEqual(odeme["aciklama"], f"Ödeme talebi {odeme['kimlik']}.")
        musteri = self.ara(self.sahip, "IST-0001")[0]
        self.assertEqual(
            musteri,
            {
                "tur": "musteri",
                "kimlik": "IST-0001",
                "baslik": "Arslan Elektrik",
                "aciklama": "Müşteri kodu IST-0001.",
                "adres": "/musteriler/IST-0001",
            },
        )
        karar = self.ara(self.sahip, "K-0002")
        self.assertEqual(
            karar,
            [
                {
                    "tur": "karar",
                    "kimlik": "K-0002",
                    "baslik": "Kadrolu uzman prim oranını belirleyin",
                    "aciklama": "Karar K-0002.",
                    "adres": "/yonetim/senaryolar/S-0001",
                }
            ],
        )

    def test_arama_buyuk_kucuk_harfe_ve_turkce_isarete_bakmaz(self):
        beklenen = [s["kimlik"] for s in self.ara(self.sahip, "Özdemir") if s["tur"] == "ortak"]
        self.assertIn("istoc-cozum-05", beklenen)
        for q in ("ozdemir", "ÖZDEMİR", "OZDEMIR", "özdemır"):
            self.assertEqual([s["kimlik"] for s in self.ara(self.sahip, q) if s["tur"] == "ortak"], beklenen, q)

    def test_sira_ture_goredir_ve_sonuc_sayisi_sinirlidir(self):
        sonuclar = self.ara(self.sahip, "istoc")
        turler = [s["tur"] for s in sonuclar]
        self.assertEqual(turler, sorted(turler, key=["ortak", "musteri", "odeme", "karar"].index))
        self.assertLessEqual(len(sonuclar), 12)
        for tur in ("ortak", "musteri", "odeme", "karar"):
            self.assertLessEqual(turler.count(tur), 4, tur)
        # Ay adı ödemeyi bulur. Tür başına en çok dört sonuç gelir.
        self.assertEqual([s["tur"] for s in self.ara(self.sahip, "ekim 2026")], ["odeme"] * 4 + ["karar"])

    def test_sonucta_tutar_yoktur(self):
        for b in (self.sahip, self.ortak):
            for q in ("seda", "ekim", "IST", "OT-2026"):
                for s in self.ara(b, q):
                    self.assertNotIn("₺", s["baslik"] + s["aciklama"])
                    self.assertEqual(list(s), SONUC_ALANLARI)

    def test_ortak_yalniz_kendi_musterisini_ve_odemesini_bulur(self):
        kendi = {m["kod"] for m in self.depo.musteriler("istoc") if "istoc-cozum-05" in (m["kapatan_kodu"], m["tanistiran_kodu"])}
        sonuclar = self.ara(self.ortak, "IST")
        self.assertTrue(sonuclar)
        self.assertTrue(all(s["tur"] == "musteri" and s["kimlik"] in kendi for s in sonuclar))
        # Ortak başka ortağı ve kararı arayamaz.
        self.assertEqual(self.ara(self.ortak, "zeynep"), [])
        self.assertEqual(self.ara(self.ortak, "K-0002"), [])
        self.assertEqual(self.ara(self.ortak, "istoc-cozum-01"), [])
        odemeler = self.ara(self.ortak, "ekim 2026")
        self.assertEqual(
            odemeler,
            [
                {
                    "tur": "odeme",
                    "kimlik": "OT-2026-10-0005",
                    "baslik": "Ekim 2026 ödemesi",
                    "aciklama": "Ödeme talebi OT-2026-10-0005.",
                    "adres": "/odemeler",
                }
            ],
        )

    def test_iki_ortak_birbirinin_kaydini_bulamaz(self):
        baska = Baglam("ortak", "istoc-cozum-01")
        # IST-0001 müşterisini istoc-cozum-01 kapattı. Öteki ortak bu müşteriyi bulamaz.
        self.assertEqual([s["kimlik"] for s in self.ara(baska, "Arslan Elektrik")], ["IST-0001"])
        self.assertEqual(self.ara(self.ortak, "Arslan Elektrik"), [])
        self.assertEqual(self.ara(self.ortak, "IST-0001"), [])
        # Ödeme talebi numarası başka ortağa aitse sonuç gelmez.
        self.assertEqual([s["kimlik"] for s in self.ara(baska, "OT-2026-10-0001")], ["OT-2026-10-0001"])
        self.assertEqual(self.ara(self.ortak, "OT-2026-10-0001"), [])
        self.assertEqual(self.ara(baska, "OT-2026-10-0005"), [])
        # Ağ lideri de alt ortağının ödemesini aramayla bulamaz.
        self.assertEqual(self.ara(self.lider, "OT-2026-10-0005"), [])

    def test_baska_projenin_kaydi_bulunmaz(self):
        self.assertEqual(self.ara(self.sahip, "segika"), [])
        segika = Baglam("sahip", proje="segika")
        self.assertTrue(all("segika" in s["kimlik"] for s in self.ara(segika, "segika-cozum") if s["tur"] == "ortak"))
        self.assertEqual(self.ara(segika, "istoc-cozum-05"), [])
        # İki projede aynı numaralı karar vardır. Her proje kendi kararını bulur.
        self.assertEqual([s["adres"] for s in self.ara(segika, "K-0002")], ["/yonetim/senaryolar/S-0002"])
        self.assertEqual([s["adres"] for s in self.ara(self.sahip, "K-0002")], ["/yonetim/senaryolar/S-0001"])

    def test_ortak_kodu_olmayan_ortak_hesabi_403_alir(self):
        kodsuz = Baglam("ortak", "x")
        kodsuz.ortak_kodu = None
        self.hata(403, "yetki-yok", ua.kayit_ara, kodsuz, q="ist")
        self.assertEqual(self.govde(ua.isleri_getir, kodsuz), {"isler": []})


if __name__ == "__main__":
    unittest.main()
