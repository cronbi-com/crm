"""Ortak türü, kural sürümü, şema ve senaryo uçlarının testleri.

Testler ön yüzün örnek API testleriyle aynı değerleri bekler:
`kurallar.test.ts`, `turler.test.ts` ve `senaryolar.test.ts`.

Her test yeni bir bellek deposuyla çalışır. Frappe gerekmez.
Çalıştırma: `python3 -m unittest sales_partner_core.hakedis.test_kurallar -v`
"""

from __future__ import annotations

import copy
import json
import re
import unittest

from sales_partner_core.hakedis import kural_metni as km
from sales_partner_core.hakedis import ornek
from sales_partner_core.hakedis import senaryo as sn
from sales_partner_core.hakedis import uclar_kurallar as uc
from sales_partner_core.hakedis.bellek import BellekDepo
from sales_partner_core.hakedis.gorunum import Gorunum
from sales_partner_core.hakedis.hata import Hata

PERSONEL = ("sahip", "muhasebe", "operasyon")
SAHIP_MESAJI = "Bu işlemi yalnız işletme sahibi yapabilir."


class Baglam:
    """Testin oturum bağlamı. Uçlar yalnız bu alanları okur."""

    def __init__(self, rol="sahip", proje="istoc", ad="Murat Bey", ortak_kodu=None):
        self.rol = rol
        self.proje = proje
        self.ad = ad
        self.kullanici = f"{rol}@ornek.test"
        self.ortak_kodu = ortak_kodu
        self.personel = rol in PERSONEL


SAHIP = Baglam()
MUHASEBE = Baglam("muhasebe", ad="Zeynep Hanım")
ORTAK = Baglam("ortak", ad="Ortak", ortak_kodu="istoc-cozum-01")

PRIM_BLOGU = {
    "tur": "maas-prim",
    "ayarlar": {"maas_alt": 50000, "maas_ust": 60000, "kota_carpani": 2.5, "prim_orani": 0.05},
}


def yeni_tur(**degisiklik) -> dict:
    tur = {
        "ad": "Bayi Ağı Üyesi",
        "aciklama": "Bölgesinde satış yapar ve müşteri tanıştırır.",
        "katkilar": ["kapatir", "tanistir"],
        "odeme_bicimi": "nakit",
        "vergi_profili": "fatura",
        "gorunurluk": {
            "alt_seviye_sayisi": 1,
            "ad_gorunur": True,
            "toplam_gorunur": False,
            "musteri_adi_gorunur": False,
        },
        "alan_semasi": {"type": "object", "properties": {"bolge": {"type": "string", "title": "Bölge"}}},
    }
    tur.update(degisiklik)
    return tur


class UcTesti(unittest.TestCase):
    def setUp(self):
        self.depo = BellekDepo.ornekten()

    # -- yardımcılar -------------------------------------------------------------

    def hata_al(self, is_, *girdiler, **adli) -> Hata:
        with self.assertRaises(Hata) as yakalanan:
            is_(self.depo, *girdiler, **adli)
        return yakalanan.exception

    def kapsar(self, gercek, beklenen, yol="govde"):
        """Beklenen alanlar gerçek gövdede aynı değerle var mı? Listelerin boyu da aynı olmalı."""
        if isinstance(beklenen, dict):
            self.assertIsInstance(gercek, dict, yol)
            for anahtar, deger in beklenen.items():
                self.assertIn(anahtar, gercek, yol)
                self.kapsar(gercek[anahtar], deger, f"{yol}.{anahtar}")
        elif isinstance(beklenen, list):
            self.assertIsInstance(gercek, list, yol)
            self.assertEqual(len(gercek), len(beklenen), yol)
            for i, deger in enumerate(beklenen):
                self.kapsar(gercek[i], deger, f"{yol}[{i}]")
        else:
            self.assertEqual(gercek, beklenen, yol)

    def kural_al(self, tur, surum, b=SAHIP) -> dict:
        durum, govde = uc.kural_seti_getir(self.depo, b, tur, str(surum))
        self.assertEqual(durum, 200)
        return govde

    def kaydet(self, tur, surum, yururluk_tarihi, bloklar, b=SAHIP) -> dict:
        govde = {"yururluk_tarihi": yururluk_tarihi, "bloklar": bloklar}
        durum, yanit = uc.kural_taslagi_kaydet(self.depo, b, tur, str(surum), govde)
        self.assertEqual(durum, 200)
        return yanit

    def kaydet_hatasi(self, tur, surum, yururluk_tarihi, bloklar, b=SAHIP) -> Hata:
        govde = {"yururluk_tarihi": yururluk_tarihi, "bloklar": bloklar}
        return self.hata_al(uc.kural_taslagi_kaydet, b, tur, str(surum), govde)

    def yayinla(self, tur, surum, b=SAHIP) -> dict:
        durum, yanit = uc.kural_surumunu_yayinla(self.depo, b, tur, str(surum), {"durum": "onayli"})
        self.assertEqual(durum, 200)
        return yanit

    def yayin_hatasi(self, tur, surum, b=SAHIP) -> Hata:
        return self.hata_al(uc.kural_surumunu_yayinla, b, tur, str(surum), {"durum": "onayli"})

    def senaryo_baslat(self, tur, surum, b=SAHIP) -> dict:
        durum, yanit = uc.senaryo_baslat(self.depo, b, {"tur": tur, "surum": surum})
        self.assertEqual(durum, 202)
        return yanit

    def tur_ekle(self, **degisiklik) -> dict:
        durum, yanit = uc.tur_ekle(self.depo, SAHIP, yeni_tur(**degisiklik))
        self.assertEqual(durum, 201)
        return yanit

    def tohum_senaryo(self, no) -> dict:
        return next(s for s in ornek.dosya("senaryolar") if s["no"] == no)


# ---------------------------------------------------------------------------
# kurallar.test.ts
# ---------------------------------------------------------------------------


class BlokAnlatimlari(UcTesti):
    # Bu örnek metinler tek cümleyle yazılamaz. Üretilen metin örnek cümleleri kapsar.
    KAPSAYAN = ("maas-prim",)
    # Koşullu kural "Eğer ... ise ... olsun." biçimiyle yazılır.
    FARKLI = ("kosullu-kural",)

    def test_ornek_blok_ayarlari_ornek_anlatimlari_yeniden_uretir(self):
        turler = self.depo.turler()
        adlar = km.tur_adlari(turler)
        sayac = 0
        for kural in self.depo.kural_setleri():
            katkilar = next((t["katkilar"] for t in turler if t["kod"] == kural["tur"]), None)
            for blok in kural["bloklar"]:
                metin = km.blok_ozeti_yaz(blok["tur"], blok["ayarlar"], katkilar, adlar)
                if blok["tur"] in self.FARKLI:
                    continue
                sayac += 1
                if blok["tur"] in self.KAPSAYAN:
                    for cumle in re.split(r"(?<=\.) ", blok["aciklama"]):
                        self.assertIn(cumle, metin)
                else:
                    self.assertEqual(metin, blok["aciklama"], f"{kural['proje']} {kural['tur']} {blok['tur']}")
        self.assertGreater(sayac, 50)

    def test_kosullu_kurali_yalin_cumleyle_anlatir(self):
        adlar = km.tur_adlari(self.depo.turler())
        self.assertEqual(
            km.blok_ozeti_yaz(
                "kosullu-kural",
                {
                    "kosul": {
                        "and": [
                            {"==": [{"var": "ortak_turu"}, "marka-elcisi"]},
                            {"<=": [{"var": "tiklamadan_satisa_gun"}, 120]},
                        ]
                    },
                    "sonuc": {"tanistirma_gecerli": True},
                },
                adlar=adlar,
            ),
            "Eğer ortak türü Marka elçisi ise ve bağlantıya tıklamadan satışa geçen gün en çok 120 gün ise "
            "tanıştırma geçerli olsun.",
        )
        self.assertEqual(
            km.blok_ozeti_yaz(
                "kosullu-kural",
                {
                    "kosul": {
                        "or": [
                            {">": [{"var": "aylik_tahsilat"}, 100000]},
                            {"!=": [{"var": "katki"}, "kapatir"]},
                        ]
                    },
                    "sonuc": {"oran": 0.1, "hakedis_dogmasin": True},
                },
                adlar=adlar,
            ),
            "Eğer ortağın aylık tahsilatı 100.000 ₺ değerinden fazlaysa veya katkı Satışı kapatma değilse "
            "oran %10 olsun ve hakediş doğmasın.",
        )
        self.assertEqual(
            km.blok_ozeti_yaz("kosullu-kural", {"kosul": {"foo": 1}, "sonuc": {}}, adlar=adlar),
            "Bu bloğun ayarları kaydedildi.",
        )
        self.assertEqual(
            km.blok_ozeti_yaz("takip-suresi", {"gecerlilik_ay": "altı"}), "Bu bloğun ayarları kaydedildi."
        )

    def test_butun_blok_turlerini_anlatir(self):
        self.assertEqual(
            km.blok_ozeti_yaz("ag-payi", {"seviye_oranlari": [0.05, 0.02]}),
            "Bir üst ortak %5 alır. İki üst ortak %2 alır.",
        )
        self.assertEqual(km.blok_ozeti_yaz("pay-bolme", {"yontem": "esit_bolunur"}), "İki kişi varsa pay eşit bölünür.")
        self.assertEqual(
            km.blok_ozeti_yaz("geri-alma", {"iade_edilen_odeme": "ters_kayit"}),
            "Ödenen hakediş ters kayıtla geri alınır.",
        )
        self.assertEqual(
            km.blok_ozeti_yaz("odeme-takvimi", {"ilk_odeme_orani": 1, "ilk_odeme_gunu": 10, "asgari_tutar": 500.5}),
            "Müşterinin ödemesinden sonraki 10. gün hakedişin tamamı ödenir. Tutar ay kapanınca kesinleşir. "
            "Vade erken gelirse taksit, tutar kesinleşince ödenir. İade olursa taksit azalır ya da iptal olur. "
            "500,50 ₺ altındaki ödeme sonraki ödemeye eklenir.",
        )

    def test_tam_sayi_ondaliksiz_yazilir(self):
        # JSON `6` ile `6.0` sayılarını ayırmaz. Cümle ikisinde de aynı çıkar.
        self.assertEqual(
            km.blok_ozeti_yaz("takip-suresi", {"gecerlilik_ay": 6.0}),
            "Tanıştırma 6 ay içinde satışa dönerse geçerlidir.",
        )
        self.assertEqual(km.blok_ozeti_yaz("ag-payi", {"seviye_oranlari": []}), "Üst ortaklara pay verilmez.")
        self.assertEqual(km.blok_ozeti_yaz("yok-boyle", {}), "Bu bloğun ayarları kaydedildi.")
        self.assertEqual(km.blok_ozeti_yaz("takip-suresi", [6]), "Bu bloğun ayarları kaydedildi.")


class KuralSurumleri(UcTesti):
    def test_muhasebe_okur_ama_yazamaz_ortak_403_alir(self):
        veri = self.kural_al("kadrolu-uzman", 2, MUHASEBE)
        self.assertIs(veri["duzenleyebilir"], False)
        self.assertEqual(veri["yayin_engeli"], "Yalnız işletme sahibi yayınlayabilir.")
        for hata in (
            self.kaydet_hatasi("kadrolu-uzman", 2, None, [PRIM_BLOGU], MUHASEBE),
            self.yayin_hatasi("kadrolu-uzman", 2, MUHASEBE),
            self.hata_al(uc.kural_taslagi_ac, MUHASEBE, "kadrolu-uzman", "1"),
        ):
            self.assertEqual(hata.durum, 403)
            self.assertEqual(hata.mesaj, SAHIP_MESAJI)
        self.assertEqual(self.hata_al(uc.kural_seti_getir, ORTAK, "kadrolu-uzman", "2").durum, 403)

    def test_sahip_taslagi_duzenleyebilir_yururlukteki_surumu_duzenleyemez(self):
        self.kapsar(
            self.kural_al("kadrolu-uzman", 2),
            {"duzenleyebilir": True, "son_senaryo_no": "S-0001", "yayin_engeli": "Önce yürürlük tarihini seçin."},
        )
        self.kapsar(
            self.kural_al("kadrolu-uzman", 1),
            {"duzenleyebilir": False, "son_senaryo_no": None, "yayin_engeli": "Bu sürüm zaten yayınlandı."},
        )
        self.assertEqual(self.kural_al("cozum-ortagi", 2)["yayin_engeli"], "Yayından önce senaryoyu çalıştırın.")

    def test_taslagi_kaydeder_anlatimlari_ve_degisiklikleri_yeniden_yazar(self):
        veri = self.kaydet(
            "cozum-ortagi",
            2,
            "2027-02-01",
            [
                {"tur": "geri-alma", "ayarlar": {"iade_edilen_odeme": "ters_kayit"}},
                {"tur": "takip-suresi", "ayarlar": {"gecerlilik_ay": 6}},
                {"tur": "ag-payi", "ayarlar": {"seviye_oranlari": [0.05]}},
            ],
        )
        self.assertEqual(
            [[b["sira"], b["tur"], b["ad"]] for b in veri["bloklar"]],
            [[1, "geri-alma", "Geri alma"], [2, "takip-suresi", "Takip süresi"], [3, "ag-payi", "Ağ payı"]],
        )
        self.assertEqual(veri["bloklar"][0]["aciklama"], "Ödenen hakediş ters kayıtla geri alınır.")
        self.assertIn("seviye_oranlari", veri["bloklar"][2]["ayar_semasi"]["properties"])
        self.assertEqual(veri["yururluk_tarihi"], "2027-02-01")
        self.assertIsNone(veri["son_senaryo_no"])
        self.assertEqual(
            veri["degisiklikler"],
            [
                "Ağ payı bloğu eklendi.",
                "Taban oran bloğu çıkarıldı.",
                "Kota bloğu çıkarıldı.",
                "Kıdem bloğu çıkarıldı.",
                "Pay bölme bloğu çıkarıldı.",
                "Hak kazanma şartı bloğu çıkarıldı.",
                "Geri alma bloğunun ayarları değişti.",
                "Blokların sırası değişti.",
            ],
        )
        # Kayıt depoya yazıldı. Sonraki okuma aynı gövdeyi verir.
        self.assertEqual(self.kural_al("cozum-ortagi", 2), veri)

    def test_ayni_bloklar_kaydedilirse_degisiklik_yoktur_ve_son_senaryo_bosalir(self):
        v1 = self.kural_al("kadrolu-uzman", 1)
        veri = self.kaydet(
            "kadrolu-uzman", 2, None, [{"tur": b["tur"], "ayarlar": b["ayarlar"]} for b in v1["bloklar"]]
        )
        self.assertEqual(veri["degisiklikler"], ["Önceki sürümle aynı."])
        self.assertIsNone(veri["son_senaryo_no"])

    def test_gecersiz_kayit_400_onayli_surum_409_olmayan_surum_404_doner(self):
        self.assertEqual(self.kaydet_hatasi("kadrolu-uzman", 2, "18.11.2026", []).durum, 400)
        self.assertEqual(
            self.kaydet_hatasi("kadrolu-uzman", 2, None, [{"tur": "yok-boyle", "ayarlar": {}}]).durum, 400
        )
        onayli = self.kaydet_hatasi("kadrolu-uzman", 1, None, [PRIM_BLOGU])
        self.assertEqual(onayli.durum, 409)
        self.assertEqual(onayli.kod, "onayli-surum")
        self.assertEqual(onayli.mesaj, "Onaylı sürüm değişmez. Yeni taslak açın.")
        self.assertEqual(self.kaydet_hatasi("kadrolu-uzman", 9, None, []).durum, 404)

    def test_yeni_taslak_acar_acik_taslak_varsa_409_doner(self):
        acik = self.hata_al(uc.kural_taslagi_ac, SAHIP, "kadrolu-uzman", "1")
        self.assertEqual(acik.durum, 409)
        self.assertEqual(acik.kod, "taslak-var")
        self.assertEqual(acik.mesaj, "Bu türün açık bir taslağı var. Önce o taslağı bitirin.")

        tur = self.tur_ekle(
            ad="Deneme Türü",
            aciklama="Deneme.",
            katkilar=["kapatir"],
            gorunurluk={
                "alt_seviye_sayisi": 0,
                "ad_gorunur": False,
                "toplam_gorunur": False,
                "musteri_adi_gorunur": False,
            },
            alan_semasi={"type": "object", "properties": {}},
        )
        kod = tur["tur"]["kod"]
        self.kaydet(kod, 1, "2027-01-01", [PRIM_BLOGU])
        self.senaryo_baslat(kod, 1)
        self.yayinla(kod, 1)
        durum, veri = uc.kural_taslagi_ac(self.depo, SAHIP, kod, "1")
        self.assertEqual(durum, 201)
        self.kapsar(
            veri,
            {
                "surum": 2,
                "durum": "taslak",
                "yururluk_tarihi": None,
                "aciklama": "Sürüm 1 kopyasından açılan taslak.",
                "degisiklikler": ["Henüz değişiklik yok."],
                "son_senaryo_no": None,
            },
        )
        self.assertEqual([b["tur"] for b in veri["bloklar"]], ["maas-prim"])

    def test_yayin_engellerini_sirayla_soyler_engel_kalkinca_yayinlar(self):
        bugun = self.kaydet("kadrolu-uzman", 2, "2026-11-18", [PRIM_BLOGU])
        self.assertEqual(bugun["yayin_engeli"], "Yürürlük tarihi bugünden sonra olmalı.")
        tarihli = self.kaydet("kadrolu-uzman", 2, "2026-12-01", [PRIM_BLOGU])
        self.assertEqual(tarihli["yayin_engeli"], "Yayından önce senaryoyu çalıştırın.")

        engel = self.yayin_hatasi("kadrolu-uzman", 2)
        self.assertEqual(engel.durum, 409)
        self.assertEqual(engel.kod, "yayin-engeli")
        self.assertEqual(engel.mesaj, "Yayından önce senaryoyu çalıştırın.")

        yanlis = self.hata_al(uc.kural_surumunu_yayinla, SAHIP, "kadrolu-uzman", "2", {"durum": "taslak"})
        self.assertEqual(yanlis.durum, 400)

        senaryo = self.senaryo_baslat("kadrolu-uzman", 2)
        hazir = self.kural_al("kadrolu-uzman", 2)
        self.assertEqual(hazir["son_senaryo_no"], senaryo["no"])
        self.assertIsNone(hazir["yayin_engeli"])

        yayinda = self.yayinla("kadrolu-uzman", 2)
        self.kapsar(yayinda, {"durum": "onayli", "duzenleyebilir": False})
        self.assertEqual(yayinda["yayin_engeli"], "Bu sürüm zaten yayınlandı.")
        self.assertEqual(self.kaydet_hatasi("kadrolu-uzman", 2, None, [PRIM_BLOGU]).durum, 409)


class KosulluKuralDenetimiVeSenaryoDurumu(UcTesti):
    GECERLI_KOSUL = {
        "and": [
            {"==": [{"var": "ortak_turu"}, "marka-elcisi"]},
            {"<=": [{"var": "tiklamadan_satisa_gun"}, 120]},
        ]
    }

    def test_gecerli_ornek_kosulu_kaydedilir(self):
        veri = self.kaydet(
            "marka-elcisi",
            2,
            None,
            [{"tur": "kosullu-kural", "ayarlar": {"kosul": self.GECERLI_KOSUL, "sonuc": {"tanistirma_gecerli": True}}}],
        )
        self.assertEqual(veri["bloklar"][0]["tur"], "kosullu-kural")
        self.assertEqual(
            veri["bloklar"][0]["aciklama"],
            "Eğer ortak türü Marka elçisi ise ve bağlantıya tıklamadan satışa geçen gün en çok 120 gün ise "
            "tanıştırma geçerli olsun.",
        )

    def test_eksik_kosul_icin_400_doner(self):
        durumlar = {
            "boş ve listesi": {"kosul": {"and": []}, "sonuc": {"tanistirma_gecerli": True}},
            "boş değer": {"kosul": {"<=": [{"var": "tiklamadan_satisa_gun"}, None]}, "sonuc": {"oran": 0.1}},
            "eksik değer": {"kosul": {"<=": [{"var": "tiklamadan_satisa_gun"}]}, "sonuc": {"oran": 0.1}},
            "bilinmeyen değişken": {"kosul": {"==": [{"var": "yok_boyle"}, 1]}, "sonuc": {"oran": 0.1}},
            "bilinmeyen işlem": {"kosul": {"in": [{"var": "tiklamadan_satisa_gun"}, 3]}, "sonuc": {"oran": 0.1}},
            "eksik sonuç": {"kosul": self.GECERLI_KOSUL},
        }
        for ad, ayarlar in durumlar.items():
            with self.subTest(ad):
                hata = self.kaydet_hatasi("marka-elcisi", 2, None, [{"tur": "kosullu-kural", "ayarlar": ayarlar}])
                self.assertEqual(hata.durum, 400)
                self.assertEqual(hata.kod, "kosul-gecersiz")
                self.assertTrue(hata.mesaj.endswith("."))

    def test_senaryo_bitmediyse_yayin_engeli_bunu_soyler(self):
        self.kaydet("kadrolu-uzman", 2, "2026-12-01", [PRIM_BLOGU])
        senaryo = self.senaryo_baslat("kadrolu-uzman", 2)
        kayit = next(s for s in self.depo.senaryolar() if s["no"] == senaryo["no"])
        self.depo.senaryo_yaz({**copy.deepcopy(kayit), "durum": "calisiyor"})
        self.assertEqual(self.kural_al("kadrolu-uzman", 2)["yayin_engeli"], "Senaryo henüz bitmedi. Sonucu bekleyin.")
        self.assertEqual(self.yayin_hatasi("kadrolu-uzman", 2).mesaj, "Senaryo henüz bitmedi. Sonucu bekleyin.")


# ---------------------------------------------------------------------------
# turler.test.ts
# ---------------------------------------------------------------------------


class OrtakTurleri(UcTesti):
    def test_sahip_turleri_duzenleyebilir_muhasebe_yalniz_okur_ortak_403_alir(self):
        _, sahip = uc.turleri_getir(self.depo, SAHIP)
        self.assertIs(sahip["duzenleyebilir"], True)
        self.assertIn("kadrolu-uzman", [t["kod"] for t in sahip["turler"]])

        _, muhasebe = uc.turleri_getir(self.depo, MUHASEBE)
        self.assertIs(muhasebe["duzenleyebilir"], False)
        _, ayrinti = uc.tur_getir(self.depo, MUHASEBE, "cozum-ortagi")
        self.assertIs(ayrinti["duzenleyebilir"], False)
        yasak = self.hata_al(uc.tur_ekle, MUHASEBE, yeni_tur())
        self.assertEqual(yasak.durum, 403)
        self.assertEqual(yasak.mesaj, SAHIP_MESAJI)

        self.assertEqual(self.hata_al(uc.turleri_getir, ORTAK).durum, 403)
        self.assertEqual(self.hata_al(uc.tur_ekle, ORTAK, yeni_tur()).durum, 403)

    def test_yeni_turu_ekler_kisa_adi_uretir_ve_ilk_taslagi_kurar(self):
        veri = self.tur_ekle()
        self.assertIs(veri["duzenleyebilir"], True)
        self.kapsar(
            veri["tur"],
            {
                "kod": "bayi-agi-uyesi",
                "ad": "Bayi Ağı Üyesi",
                "ortak_sayisi": 0,
                "gecerli_kural_seti": {"surum": 1, "durum": "taslak", "yururluk_tarihi": None},
            },
        )
        self.assertEqual(
            veri["tur"]["gorunurluk_politikasi"]["aciklama"],
            "Ortak kendi bütün kayıtlarını görür. 1 seviye altındaki kişilerin adını görür. "
            "Toplam hakedişini ve müşteri adlarını görmez.",
        )
        self.assertEqual(len(veri["kural_setleri"]), 1)

        _, liste = uc.turleri_getir(self.depo, SAHIP)
        self.assertIn("bayi-agi-uyesi", [t["kod"] for t in liste["turler"]])
        _, ayrinti = uc.tur_getir(self.depo, SAHIP, "bayi-agi-uyesi")
        self.assertEqual(ayrinti["tur"]["ad"], "Bayi Ağı Üyesi")
        _, sema = uc.ortak_turu_semasi_getir(self.depo, SAHIP, "bayi-agi-uyesi")
        self.assertIn("bolge", sema["sema"]["properties"])
        self.kapsar(
            self.kural_al("bayi-agi-uyesi", 1),
            {
                "durum": "taslak",
                "aciklama": "Yeni türün ilk taslağı.",
                "degisiklikler": ["İlk sürüm."],
                "bloklar": [],
                "yayin_engeli": "Taslağa en az bir blok ekleyin.",
            },
        )

    def test_projenin_ekledigi_tur_oteki_projede_gorunmez_ve_taslak_acmaz(self):
        # Veri yalıtımı: tür onu ekleyen projeye aittir. Örnek API türü bütün projelere ekler. Sunucu eklemez.
        oteki = Baglam(proje="segika")
        once = len(self.depo.kural_setleri("segika"))
        self.tur_ekle()
        _, liste = uc.turleri_getir(self.depo, oteki)
        self.assertNotIn("bayi-agi-uyesi", [t["kod"] for t in liste["turler"]])
        self.assertEqual(len(liste["turler"]), 4)
        self.assertEqual(len(self.depo.kural_setleri("segika")), once)
        for is_, girdiler in (
            (uc.tur_getir, ("bayi-agi-uyesi",)),
            (uc.kural_seti_getir, ("bayi-agi-uyesi", "1")),
            (uc.ortak_turu_semasi_getir, ("bayi-agi-uyesi",)),
        ):
            self.assertEqual(self.hata_al(is_, oteki, *girdiler).durum, 404, is_.__name__)
        _, matris = uc.kural_matrisi_getir(self.depo, oteki)
        self.assertNotIn("bayi-agi-uyesi", json.dumps(matris))
        # Öteki proje aynı adla kendi türünü ekler. İki tür birbirinin üstüne yazmaz.
        durum, kendi = uc.tur_ekle(self.depo, oteki, yeni_tur(aciklama="Öteki projenin açıklaması."))
        self.assertEqual([durum, kendi["tur"]["kod"]], [201, "bayi-agi-uyesi"])
        self.assertEqual(kendi["tur"]["aciklama"], "Öteki projenin açıklaması.")
        _, ilk = uc.tur_getir(self.depo, SAHIP, "bayi-agi-uyesi")
        self.assertEqual(ilk["tur"]["aciklama"], "Bölgesinde satış yapar ve müşteri tanıştırır.")
        # Olumlu satır: her proje kendi türünü ve hazır dört türü görür. Aynı projede aynı ad ikinci kez eklenmez.
        for b in (SAHIP, oteki):
            _, liste = uc.turleri_getir(self.depo, b)
            self.assertEqual(len(liste["turler"]), 5, b.proje)
            self.assertEqual(self.hata_al(uc.tur_ekle, b, yeni_tur()).kod, "tur-var", b.proje)
            self.assertEqual(self.kural_al("bayi-agi-uyesi", 1, b)["durum"], "taslak", b.proje)

    def test_turkce_harfleri_ascii_kisa_ada_cevirir(self):
        veri = self.tur_ekle(ad="  Çığ Özel Şube İş Ortağı!! ")
        self.assertEqual(veri["tur"]["kod"], "cig-ozel-sube-is-ortagi")
        self.assertEqual(veri["tur"]["ad"], "Çığ Özel Şube İş Ortağı!!")

    def test_ayni_kisa_ad_varsa_409_doner(self):
        hata = self.hata_al(uc.tur_ekle, SAHIP, yeni_tur(ad="Çözüm Ortağı"))
        self.assertEqual(hata.durum, 409)
        self.assertEqual(hata.kod, "tur-var")

    def test_gecersiz_tur_icin_400_doner(self):
        durumlar = {
            "kısa ad": {"ad": "A"},
            "uzun açıklama": {"aciklama": "x" * 301},
            "boş katkı": {"katkilar": []},
            "tekrarlı katkı": {"katkilar": ["kapatir", "kapatir"]},
            "yanlış ödeme biçimi": {"odeme_bicimi": "havale"},
            "olmayan vergi profili": {"vergi_profili": "yok-boyle"},
            "büyük seviye": {
                "gorunurluk": {
                    "alt_seviye_sayisi": 6,
                    "ad_gorunur": True,
                    "toplam_gorunur": True,
                    "musteri_adi_gorunur": True,
                }
            },
            "nesne olmayan şema": {"alan_semasi": {"type": "string"}},
        }
        for ad, degisiklik in durumlar.items():
            with self.subTest(ad):
                hata = self.hata_al(uc.tur_ekle, SAHIP, yeni_tur(**degisiklik))
                self.assertEqual(hata.durum, 400)
                self.assertEqual(hata.kod, "istek-gecersiz")
                self.assertTrue(hata.mesaj.endswith("."))
        # Gövde yoksa ya da JSON değilse uç `None` alır.
        self.assertEqual(self.hata_al(uc.tur_ekle, SAHIP, None).mesaj, "Türün bilgilerini gönderin.")
        self.assertEqual(
            self.hata_al(uc.tur_ekle, SAHIP, yeni_tur(ad="!!!")).mesaj,
            "Türün adında en az bir harf ya da rakam olmalı.",
        )

    def test_gorunurluk_anlatimi_ornek_cumlelerle_aynidir(self):
        hepsi = self.tur_ekle(
            ad="Ağ Ortağı",
            gorunurluk={
                "alt_seviye_sayisi": 2,
                "ad_gorunur": True,
                "toplam_gorunur": True,
                "musteri_adi_gorunur": False,
            },
        )
        self.assertEqual(
            hepsi["tur"]["gorunurluk_politikasi"]["aciklama"],
            "Ortak kendi bütün kayıtlarını görür. 2 seviye altındaki kişilerin adını ve toplam hakedişini görür. "
            "Müşteri adlarını görmez.",
        )
        kapali = self.tur_ekle(
            ad="Tek Ortak",
            gorunurluk={
                "alt_seviye_sayisi": 0,
                "ad_gorunur": True,
                "toplam_gorunur": True,
                "musteri_adi_gorunur": True,
            },
        )
        self.assertEqual(kapali["tur"]["gorunurluk_politikasi"]["aciklama"], "Ortak yalnız kendi kayıtlarını görür.")
        # Örnek türlerin kayıtlı cümleleri aynı işlevle yeniden üretilir.
        for tur in ornek.dosya("turler"):
            g = tur["gorunurluk_politikasi"]
            self.assertEqual(km.gorunurluk_aciklamasi(g), g["aciklama"], tur["kod"])

    def test_kosullu_kural_semasi_duzenleyiciyi_ve_butun_turleri_tasir(self):
        self.tur_ekle()
        _, katalog = uc.kural_bloklari_getir(self.depo, SAHIP)
        _, sema = uc.kural_blogu_semasi_getir(self.depo, SAHIP, "kosullu-kural")
        kural = self.kural_al("marka-elcisi", 2)
        semalar = [
            next(b for b in katalog["bloklar"] if b["tur"] == "kosullu-kural")["ayar_semasi"],
            sema["sema"],
            next(b for b in kural["bloklar"] if b["tur"] == "kosullu-kural")["ayar_semasi"],
        ]
        for s in semalar:
            self.assertEqual(s["properties"]["kosul"]["x-duzenleyici"], "jsonlogic")
            degiskenler = s["properties"]["kosul"]["x-degiskenler"]
            self.assertEqual(len(degiskenler), 5)
            self.kapsar(
                degiskenler[0],
                {
                    "ad": "ortak_turu",
                    "tur": "secim",
                    "secenekler": {"cozum-ortagi": "Çözüm ortağı", "bayi-agi-uyesi": "Bayi Ağı Üyesi"},
                },
            )
            self.assertEqual(s["properties"]["sonuc"]["properties"]["oran"]["maximum"], 1)
            self.assertEqual(s["properties"]["sonuc"]["title"], "Sonuç")
            self.assertNotIn("additionalProperties", s["properties"]["sonuc"])
        # Zenginleştirme depodaki kataloğu değiştirmez.
        ham = next(b for b in self.depo.kural_bloklari() if b["tur"] == "kosullu-kural")
        self.assertNotIn("x-duzenleyici", ham["ayar_semasi"]["properties"]["kosul"])

    def test_semalari_oturumu_olan_herkes_okur(self):
        durum, sema = uc.ortak_turu_semasi_getir(self.depo, ORTAK, "cozum-ortagi")
        self.assertEqual(durum, 200)
        self.assertEqual(sema["tur"], "cozum-ortagi")
        durum, blok = uc.kural_blogu_semasi_getir(self.depo, ORTAK, "kota")
        self.assertEqual((durum, blok["tur"]), (200, "kota"))
        self.assertEqual(self.hata_al(uc.ortak_turu_semasi_getir, ORTAK, "yok-boyle").durum, 404)
        self.assertEqual(self.hata_al(uc.kural_blogu_semasi_getir, ORTAK, "yok-boyle").durum, 404)
        self.assertEqual(self.hata_al(uc.tur_getir, SAHIP, "yok-boyle").durum, 404)


# ---------------------------------------------------------------------------
# senaryolar.test.ts
# ---------------------------------------------------------------------------


class SenaryoHesabi(UcTesti):
    def test_ornek_satirlari_ve_toplami_kurusu_kurusuna_uretir(self):
        for no, proje in (("S-0001", "istoc"), ("S-0002", "segika")):
            with self.subTest(no):
                tohum = self.tohum_senaryo(no)
                hesap = sn.hesapla(Gorunum(self.depo, proje), "kadrolu-uzman", 2)
                satirlar = [
                    {a: s[a] for a in ("etiket", "eski_tutar", "yeni_tutar", "fark")} for s in hesap["satirlar"]
                ]
                self.assertEqual(satirlar, tohum["satirlar"])
                self.assertEqual(hesap["toplam"], tohum["toplam"])
                self.assertEqual(hesap["notlar"], [])


class Senaryolar(UcTesti):
    def test_ornek_senaryolar_zenginlesmis_gelir(self):
        _, veri = uc.senaryo_getir(self.depo, SAHIP, "S-0001")
        tohum = self.tohum_senaryo("S-0001")
        self.assertEqual(veri["kural_surumu"], 2)
        self.assertEqual(veri["ozet_cumlesi"], tohum["ozet_cumlesi"])
        self.assertEqual(veri["satirlar"][0]["kod"], "istoc-kadrolu-01")
        self.assertEqual(
            [t["kod"] for t in veri["turler"]], ["cozum-ortagi", "kadrolu-uzman", "mevcut-musteri", "marka-elcisi"]
        )
        kadrolu = next(t for t in veri["turler"] if t["kod"] == "kadrolu-uzman")
        self.assertEqual(kadrolu["fark"], tohum["toplam"]["fark"])
        self.assertEqual(len([t for t in veri["turler"] if t["fark"] != 0]), 1)
        self.assertEqual(veri["sirket_toplami"]["fark"], tohum["toplam"]["fark"])
        self.assertEqual(veri["sirket_toplami"]["etiket"], "Bütün türler")
        self.assertEqual(veri["aylar"][0]["ay"], "2024-05")
        self.assertEqual(veri["aylar"][-1]["ay"], "2026-11")
        self.assertEqual(len(veri["aylar"]), 31)
        ay_farki = sum(a["fark"] for a in veri["aylar"])
        self.assertAlmostEqual(ay_farki, tohum["toplam"]["fark"], delta=0.05)
        self.assertEqual(len(veri["en_buyuk_degisiklikler"]), 5)
        self.assertEqual(veri["en_buyuk_degisiklikler"][0]["etiket"], "Ebru Aslan")
        self.assertEqual(veri["notlar"], [])
        # Kayıttaki satırlar, toplam ve cümle korunur.
        self.assertEqual(veri["toplam"], tohum["toplam"])
        self.assertEqual([{k: v for k, v in s.items() if k != "kod"} for s in veri["satirlar"]], tohum["satirlar"])

        _, liste = uc.senaryolari_getir(self.depo, SAHIP)
        self.kapsar(liste["senaryolar"][0], {"no": "S-0001", "kural_surumu": 2})
        # Başka projenin senaryosu görünmez.
        self.assertEqual([s["no"] for s in liste["senaryolar"]], ["S-0001"])
        self.assertEqual(self.hata_al(uc.senaryo_getir, SAHIP, "S-0002").durum, 404)

    def test_muhasebe_senaryolari_okur_ama_baslatamaz_ortak_403_alir(self):
        _, veri = uc.senaryolari_getir(self.depo, MUHASEBE)
        self.assertGreater(len(veri["senaryolar"]), 0)
        yasak = self.hata_al(uc.senaryo_baslat, MUHASEBE, {"tur": "kadrolu-uzman", "surum": 2})
        self.assertEqual(yasak.durum, 403)
        self.assertEqual(yasak.mesaj, SAHIP_MESAJI)
        self.assertEqual(self.hata_al(uc.senaryolari_getir, ORTAK).durum, 403)

    def test_taslak_olmayan_surum_409_olmayan_surum_404_doner(self):
        onayli = self.hata_al(uc.senaryo_baslat, SAHIP, {"tur": "kadrolu-uzman", "surum": 1})
        self.assertEqual(onayli.durum, 409)
        self.assertEqual(onayli.kod, "taslak-degil")
        self.assertEqual(onayli.mesaj, "Senaryo yalnız taslakla çalışır.")
        self.assertEqual(self.hata_al(uc.senaryo_baslat, SAHIP, {"tur": "kadrolu-uzman", "surum": 7}).durum, 404)
        for govde in (None, {"tur": "kadrolu-uzman"}, {"tur": "kadrolu-uzman", "surum": "2"}, {"tur": 1, "surum": 2}):
            hata = self.hata_al(uc.senaryo_baslat, SAHIP, govde)
            self.assertEqual((hata.durum, hata.kod), (400, "istek-gecersiz"))
            self.assertEqual(hata.mesaj, "Türü ve sürüm numarasını gönderin.")

    def test_odeme_takvimi_taslagi_toplami_degistirmez_ve_notlari_yazar(self):
        veri = self.senaryo_baslat("cozum-ortagi", 2)
        self.kapsar(
            veri,
            {
                "no": "S-0003",
                "baslik": "Çözüm ortağı sürüm 2 taslağı",
                "durum": "tamamlandi",
                "tur": "cozum-ortagi",
                "kural_surumu": 2,
                "donem_baslangic": "2024-05",
                "donem_bitis": "2026-11",
                "ozet_cumlesi": "Bu taslak Mayıs 2024 ile Kasım 2026 arasında ödenen toplamı değiştirmezdi.",
            },
        )
        self.assertTrue(veri["eski_kural"].startswith("Sürüm 1: "))
        self.assertTrue(veri["yeni_kural"].startswith("Sürüm 2 taslağı: "))
        self.assertEqual(veri["toplam"]["fark"], 0)
        self.assertGreater(veri["toplam"]["eski_tutar"], 0)
        self.assertEqual(len(veri["satirlar"]), 12)
        self.assertEqual(veri["en_buyuk_degisiklikler"], [])
        self.assertEqual(
            veri["notlar"],
            [
                "Örnek veride hesap motoru yoktur.",
                "Örnek sunucu yalnız maaş ve prim ayarlarının etkisini hesaplar.",
                "Bu taslağın öteki ayarları tutarı değiştirmez.",
                "Ödeme takvimi yalnız ödeme gününü değiştirir. Toplam tutar değişmez.",
            ],
        )
        self.assertEqual(self.kural_al("cozum-ortagi", 2)["son_senaryo_no"], "S-0003")
        _, liste = uc.senaryolari_getir(self.depo, SAHIP)
        self.kapsar(liste["senaryolar"][0], {"no": "S-0003", "kural_surumu": 2})
        _, okunan = uc.senaryo_getir(self.depo, SAHIP, "S-0003")
        self.assertEqual(okunan, veri)

    def test_prim_orani_degisen_kadrolu_taslagi_toplami_degistirir(self):
        self.kaydet(
            "kadrolu-uzman",
            2,
            None,
            [
                {
                    "tur": "maas-prim",
                    "ayarlar": {"maas_alt": 50000, "maas_ust": 60000, "kota_carpani": 2.5, "prim_orani": 0.3},
                }
            ],
        )
        veri = self.senaryo_baslat("kadrolu-uzman", 2)
        tohum = self.tohum_senaryo("S-0001")
        self.assertEqual(veri["toplam"]["eski_tutar"], tohum["toplam"]["eski_tutar"])
        self.assertAlmostEqual(veri["toplam"]["yeni_tutar"], tohum["toplam"]["eski_tutar"] * 2, delta=5)
        self.assertGreater(veri["toplam"]["fark"], 0)
        self.assertRegex(
            veri["ozet_cumlesi"],
            r"^Bu taslakla Mayıs 2024 ile Kasım 2026 arasında kadrolu uzman ortaklarına .+ daha fazla ödenirdi\.$",
        )
        self.assertEqual(veri["notlar"], [])
        self.assertEqual(veri["sirket_toplami"]["fark"], veri["toplam"]["fark"])


# ---------------------------------------------------------------------------
# Depoya ve yol tablosuna özgü testler
# ---------------------------------------------------------------------------


class DepoVeYollar(UcTesti):
    def test_ornek_senaryo_kural_degisince_degismez(self):
        _, once = uc.senaryo_getir(self.depo, SAHIP, "S-0001")
        # Okuma depoya yazmaz. Kayıt hâlâ eksik alanlıdır.
        self.assertTrue(sn.eksik_mi(next(s for s in self.depo.senaryolar() if s["no"] == "S-0001")))
        degisen = copy.deepcopy(PRIM_BLOGU)
        degisen["ayarlar"]["prim_orani"] = 0.3
        self.kaydet("kadrolu-uzman", 2, None, [degisen])
        self.tur_ekle()
        _, sonra = uc.senaryo_getir(self.depo, SAHIP, "S-0001")
        self.assertEqual(sonra, once)
        _, liste = uc.senaryolari_getir(self.depo, SAHIP)
        self.kapsar(liste["senaryolar"][0], {"no": "S-0001", "kural_surumu": 2})
        # Tür bütün projelere eklenir. Öteki projenin senaryosu da değişiklikten önce saklanır.
        _, segika = uc.senaryo_getir(self.depo, Baglam(proje="segika"), "S-0002")
        self.assertEqual(len(segika["turler"]), 4)

    def test_her_yazma_denetim_kaydina_bir_satir_ekler(self):
        self.tur_ekle()
        self.kaydet("kadrolu-uzman", 2, "2026-12-01", [PRIM_BLOGU])
        self.senaryo_baslat("kadrolu-uzman", 2)
        self.yayinla("kadrolu-uzman", 2)
        uc.kural_taslagi_ac(self.depo, SAHIP, "kadrolu-uzman", "2")
        self.assertEqual(
            [d["islem"] for d in self.depo.denetim],
            ["tur.ekle", "kural.kaydet", "senaryo.baslat", "kural.yayinla", "kural.taslak-ac"],
        )
        self.assertEqual(self.depo.denetim[1]["belge_adi"], "istoc/kadrolu-uzman/2")
        self.assertEqual(self.depo.denetim[2]["belge_adi"], "S-0003")
        for d in self.depo.denetim:
            self.assertEqual((d["kullanici"], d["rol"], d["proje"]), (SAHIP.kullanici, "sahip", "istoc"))
            self.assertTrue(d["ozet"].endswith("."))
        # Başarısız yazma kayıt eklemez.
        self.kaydet_hatasi("kadrolu-uzman", 3, "yanlis", [])
        self.hata_al(uc.kural_seti_getir, SAHIP, "kadrolu-uzman", "sifir")
        self.assertEqual(len(self.depo.denetim), 5)

    def test_surum_numarasi_denetlenir(self):
        for surum in ("0", "-1", "1.5", "iki", ""):
            hata = self.hata_al(uc.kural_seti_getir, SAHIP, "kadrolu-uzman", surum)
            self.assertEqual((hata.durum, hata.kod), (400, "surum-gecersiz"))
            self.assertEqual(hata.mesaj, "Sürüm numarası 1 ya da daha büyük bir tam sayı olmalı.")
        self.assertEqual(uc.kural_seti_getir(self.depo, SAHIP, "kadrolu-uzman", 2)[1]["surum"], 2)

    def test_taslak_bagi_verilen_islevle_denetlenir(self):
        govde = {"yururluk_tarihi": "2026-12-01", "bloklar": [PRIM_BLOGU], "taslak": {"kimlik": "T-1", "surum": 3}}
        cagrilar = []

        def denetle(b, bag, **beklenen):
            cagrilar.append((bag, beklenen))
            return lambda: cagrilar.append("onaylandi")

        onceki_iz = km.kural_izi(km.kural_bul(self.depo.kural_setleri("istoc"), "kadrolu-uzman", 2))
        durum, _ = uc.kural_taslagi_kaydet(self.depo, SAHIP, "kadrolu-uzman", "2", govde, taslak_denetle=denetle)
        self.assertEqual(durum, 200)
        bag, beklenen = cagrilar[0]
        self.assertEqual(bag, {"kimlik": "T-1", "surum": 3})
        self.assertEqual((beklenen["tur"], beklenen["kod"], beklenen["surum"]), ("kural", "kadrolu-uzman", 2))
        self.assertEqual(beklenen["iz"], onceki_iz)
        ayni = {"tur": "kural", "yururluk_tarihi": "2026-12-01", "bloklar": [copy.deepcopy(PRIM_BLOGU)]}
        self.assertTrue(beklenen["ayni_mi"](ayni))
        self.assertFalse(beklenen["ayni_mi"]({**ayni, "yururluk_tarihi": None}))
        self.assertFalse(beklenen["ayni_mi"]({**ayni, "tur": "karar"}))
        self.assertEqual(cagrilar[1], "onaylandi")

        # Denetim hata verirse kayıt değişmez.
        def reddet(b, bag, **beklenen):
            raise Hata(409, "taslak-degisti", "Taslak değişti. Yeni hâlini inceleyin.")

        govde["yururluk_tarihi"] = "2027-03-01"
        hata = self.hata_al(uc.kural_taslagi_kaydet, SAHIP, "kadrolu-uzman", "2", govde, taslak_denetle=reddet)
        self.assertEqual(hata.kod, "taslak-degisti")
        self.assertEqual(self.kural_al("kadrolu-uzman", 2)["yururluk_tarihi"], "2026-12-01")
        # İşlev verilmezse bağ denetlenmez.
        self.assertEqual(uc.kural_taslagi_kaydet(self.depo, SAHIP, "kadrolu-uzman", "2", govde)[0], 200)

    def test_kural_izi_anahtar_sirasina_ve_sayi_yazimina_bakmaz(self):
        a = {"yururluk_tarihi": None, "bloklar": [{"tur": "x", "ayarlar": {"b": 1, "a": 2.0}, "aciklama": "y"}]}
        b = {"bloklar": [{"ayarlar": {"a": 2, "b": 1.0}, "tur": "x"}]}
        self.assertEqual(km.kural_izi(a), '{"bloklar":[{"ayarlar":{"a":2,"b":1},"tur":"x"}],"tarih":null}')
        self.assertEqual(km.kural_izi(a), km.kural_izi(b))

    def test_kural_matrisi_turleri_ve_kota_seviyelerini_verir(self):
        durum, matris = uc.kural_matrisi_getir(self.depo, MUHASEBE)
        self.assertEqual(durum, 200)
        self.assertEqual(len(matris["bloklar"]), 12)
        self.assertEqual(sorted(matris["bloklar"][0]), ["ad", "gorev", "tur"])
        cozum = matris["turler"][0]
        self.kapsar(cozum, {"kod": "cozum-ortagi", "ad": "Çözüm ortağı", "surum": 1, "surum_durumu": "yururlukte"})
        self.assertEqual(len(cozum["bloklar"]), 12)
        takip = cozum["bloklar"][0]
        self.assertEqual(
            takip,
            {"tur": "takip-suresi", "uygulanir": True, "aciklama": "Tanıştırma 6 ay içinde satışa dönerse geçerlidir."},
        )
        self.assertEqual(
            next(b for b in cozum["bloklar"] if b["tur"] == "maas-prim"),
            {"tur": "maas-prim", "uygulanir": False, "aciklama": None},
        )
        self.assertEqual([k["katki"] for k in cozum["kademeler"]], ["kapatir", "tanistir"])
        kapatir = cozum["kademeler"][0]
        self.assertEqual(kapatir["baslik"], "Satışı kapatanın seviyeleri")
        self.assertEqual(kapatir["aciklama"], "Ulaşılan oran ayın bütün cirosuna uygulanır.")
        self.assertEqual([s["esik"] for s in kapatir["satirlar"]], [0, 30000, 70000, 120000])
        self.assertEqual([s["seviye"] for s in kapatir["satirlar"]], [1, 2, 3, 4])
        # Marka elçisi yalnız tanıştırır. Tablosu da yalnız tanıştıranı gösterir.
        marka = next(t for t in matris["turler"] if t["kod"] == "marka-elcisi")
        self.assertEqual([k["katki"] for k in marka["kademeler"]], ["tanistir"])
        self.assertEqual(self.kural_al("marka-elcisi", 1)["kademeler"], marka["kademeler"])
        self.assertEqual(self.hata_al(uc.kural_matrisi_getir, ORTAK).durum, 403)
        self.assertEqual(self.hata_al(uc.kural_bloklari_getir, ORTAK).durum, 403)

    def test_yol_tablosu_on_dort_ucu_tasir(self):
        self.assertEqual(len(uc.YOLLAR), 14)
        self.assertEqual(len({(yontem, desen) for yontem, desen, _ in uc.YOLLAR}), 14)

        def bul(yontem, yol):
            for y, desen, is_ in uc.YOLLAR:
                eslesme = re.fullmatch(desen, yol)
                if y == yontem and eslesme:
                    return is_, eslesme.groupdict()
            return None

        self.assertEqual(bul("GET", "turler"), (uc.turleri_getir, {}))
        self.assertEqual(bul("GET", "turler/cozum-ortagi"), (uc.tur_getir, {"tur": "cozum-ortagi"}))
        self.assertEqual(
            bul("PATCH", "turler/cozum-ortagi/kurallar/2"),
            (uc.kural_surumunu_yayinla, {"tur": "cozum-ortagi", "surum": "2"}),
        )
        self.assertEqual(bul("GET", "sema/kural-blogu/kota"), (uc.kural_blogu_semasi_getir, {"tur": "kota"}))
        self.assertEqual(bul("GET", "senaryolar/S-0001"), (uc.senaryo_getir, {"no": "S-0001"}))
        self.assertIsNone(bul("DELETE", "turler"))
        # Her uç yol girdileriyle çağrılır ve JSON'a çevrilebilen gövde döner.
        for yontem, yol in (
            ("GET", "turler"),
            ("GET", "turler/kadrolu-uzman"),
            ("GET", "turler/kadrolu-uzman/kurallar/2"),
            ("GET", "kural-bloklari"),
            ("GET", "kural-matrisi"),
            ("GET", "sema/ortak-turu/kadrolu-uzman"),
            ("GET", "sema/kural-blogu/kosullu-kural"),
            ("GET", "senaryolar"),
            ("GET", "senaryolar/S-0001"),
        ):
            is_, girdiler = bul(yontem, yol)
            durum, govde = is_(self.depo, SAHIP, **girdiler)
            self.assertEqual(durum, 200, yol)
            json.dumps(govde)


if __name__ == "__main__":
    unittest.main()
