"""Rapor ucunun testleri: `GET /rapor/{nesne}/{kimlik}`. Frappe gerekmez. Depo bellektedir, bağlam sahtedir.

Çalıştırma: `python3 -m unittest sales_partner_core.hakedis.test_rapor`

Beklenen cümleler ve sayılar ön yüzün örnek API'sinden alındı. Kaynak dosyalar:
`rapor.ts`, `raporKayitlari.ts`, `raporKurallar.ts` ve `raporOrtak.ts`.
"""

from __future__ import annotations

import json
import re

from sales_partner_core.hakedis import uclar_odeme as uo
from sales_partner_core.hakedis.bellek import BellekDepo
from sales_partner_core.hakedis.hata import Hata
from sales_partner_core.hakedis.test_uclar import Baglam, Temel
from sales_partner_core.hakedis.uclar_rapor import PERSONEL_NESNELERI, RAPOR_NESNELERI, rapor_getir

EKIM = "2026-10"
KASIM = "2026-11"
SEDA = "istoc-cozum-05"  # Örnek ortak
SIBEL = "istoc-cozum-03"  # Örnek ağ lideri
RAPOR_ALANLARI = ["nesne", "kimlik", "baslik", "ozet_cumlesi", "grafik", "tablo", "neden_sonuc", "kaynaklar", "uretim", "veri_zamani"]
KAYNAK_TURLERI = {
    "kural-seti",
    "hakedis-satiri",
    "hakedis-ayi",
    "odeme-talebi",
    "ay-kapanisi",
    "karlilik",
    "vergi-profili",
    "musteri-odemesi",
    "karar",
    "belge",
    "baglanti",
    "ortak",
    "musteri",
}
# Raporu olan her tür için sahibin açabildiği bir kimlik.
SAHIP_ORNEKLERI = {
    "hakedis-ayi": EKIM,
    "hakedis-satiri": "HS-001386",
    "hakedis-aylari": "son-12-ay",
    "seviye": f"{SEDA}-{KASIM}",
    "musteri": "IST-0036",
    "odeme": "OT-2026-09-0004",
    "odeme-talebi": "OT-2026-09-0004",
    "ortak": SEDA,
    "ag-payi": SEDA,
    "karar": "K-0003",
    "ay-kapanisi": EKIM,
    "karlilik-satiri": "toplam",
    "senaryo": "S-0001",
    "ortak-turu": "cozum-ortagi",
    "kural-surumu": "cozum-ortagi-1",
    "tur-matrisi": "hepsi",
    "tur-karsilastirmasi": "cozum-ortagi--marka-elcisi",
    "baglanti": "huni",
    "huni-adimi": "kayit",
    "belge-eslesmesi": "BL-2026-09-0004",
    "belge": "BL-2026-09-0004",
    "vergi-profili": "fatura",
    "musteri-ozeti": "proje",
    "odeme-yili": "2026",
    "odeme-ozeti": EKIM,
    "aktarim": EKIM,
    "karlilik-ayi": EKIM,
}
# Ortağın (Seda Özdemir) açabildiği kimlikler. Yönetim türleri burada yoktur.
ORTAK_ORNEKLERI = {
    "hakedis-ayi": KASIM,
    "hakedis-satiri": "HS-001386-GA",
    "hakedis-aylari": "son-12-ay",
    "seviye": KASIM,
    "musteri": "IST-0036",
    "odeme": "OT-2026-10-0005",
    "ag-payi": SEDA,
    "profil": "ben",
    "baglanti": f"B-{SEDA}",
    "huni-adimi": "kayit",
    "belge-eslesmesi": "BL-2026-10-0005",
    "belge": "BL-2026-10-0005",
    "vergi-profili": "fatura",
    "musteri-ozeti": "ortak",
    "odeme-yili": "2026",
}


class RaporTemeli(Temel):
    def setUp(self):
        super().setUp()
        self.operasyon = Baglam("operasyon")

    def rapor(self, b, nesne, kimlik, ortak=None) -> dict:
        durum, govde = rapor_getir(self.depo, b, nesne, kimlik, ortak)
        self.assertEqual(durum, 200)
        self.sozlesmeye_uyar(govde, nesne)
        return govde

    def yok(self, b, nesne, kimlik, ortak=None):
        """Görülemeyen kayıt ve raporu olmayan tür 404 alır. Kaydın varlığı sızmaz."""
        with self.assertRaises(Hata) as yakalanan:
            rapor_getir(self.depo, b, nesne, kimlik, ortak)
        self.assertEqual((yakalanan.exception.durum, yakalanan.exception.kod), (404, "kayit-yok"), f"{nesne}/{kimlik}")

    def yasak(self, b, nesne, kimlik):
        with self.assertRaises(Hata) as yakalanan:
            rapor_getir(self.depo, b, nesne, kimlik)
        self.assertEqual((yakalanan.exception.durum, yakalanan.exception.kod), (403, "yetki-yok"), f"{nesne}/{kimlik}")

    def sozlesmeye_uyar(self, r: dict, nesne: str) -> None:
        """Gövde sözleşmedeki `Rapor` şemasına uyar."""
        self.assertEqual(list(r), RAPOR_ALANLARI)
        self.assertEqual((r["nesne"], r["uretim"], r["veri_zamani"]), (nesne, "kural", "2026-11-18"))
        self.assertIsInstance(r["kimlik"], str)
        for alan in ("baslik", "ozet_cumlesi"):
            self.assertIsInstance(r[alan], str)
            self.assertTrue(r[alan])
        g = r["grafik"]
        self.assertEqual(list(g), ["tur", "ozet", "etiketler", "seriler", "birim"])
        self.assertIn(g["tur"], ("cubuk", "cizgi", "halka"))
        self.assertIn(g["birim"], ("tl", "adet", "yuzde"))
        self.assertTrue(g["seriler"])
        for seri in g["seriler"]:
            self.assertEqual(len(seri["degerler"]), len(g["etiketler"]))
            self.assertTrue(all(isinstance(d, (int, float)) and not isinstance(d, bool) for d in seri["degerler"]))
        anahtarlar = [s["anahtar"] for s in r["tablo"]["sutunlar"]]
        for s in r["tablo"]["sutunlar"]:
            self.assertIn(s["tur"], ("metin", "tutar", "yuzde", "tarih", "ay"))
        for satir in r["tablo"]["satirlar"]:
            self.assertEqual(list(satir), anahtarlar)
            self.assertTrue(all(d is None or isinstance(d, (str, int, float)) for d in satir.values()))
        for cift in r["neden_sonuc"]:
            self.assertTrue(cift["neden"].endswith(".") and cift["sonuc"].endswith("."), cift)
            if cift.get("kaynak") is not None:
                self.kaynak_uyar(cift["kaynak"])
        for kaynak in r["kaynaklar"]:
            self.kaynak_uyar(kaynak)
        json.dumps(r)

    def kaynak_uyar(self, k: dict) -> None:
        self.assertEqual(list(k), ["tur", "kimlik", "surum", "baslik", "adres"])
        self.assertIn(k["tur"], KAYNAK_TURLERI)
        self.assertTrue(k["surum"] is None or isinstance(k["surum"], int))
        self.assertTrue(k["adres"] is None or k["adres"].startswith("/"))


# ---------------------------------------------------------------------------
# Tür listesi, yetki ve hata
# ---------------------------------------------------------------------------


class Yetki(RaporTemeli):
    def test_her_rapor_turu_sahip_icin_sozlesmeye_uyan_govde_doner(self):
        self.assertEqual(set(SAHIP_ORNEKLERI) | {"profil"}, set(RAPOR_NESNELERI))
        for nesne, kimlik in SAHIP_ORNEKLERI.items():
            for b in (self.sahip, self.muhasebe, self.operasyon):
                self.assertEqual(self.rapor(b, nesne, kimlik)["kimlik"], "kayit" if nesne == "huni-adimi" else kimlik)

    def test_ortak_ve_ag_lideri_yonetim_turlerinde_403_alir(self):
        self.assertEqual(
            sorted(PERSONEL_NESNELERI),
            sorted(
                [
                    "aktarim",
                    "ay-kapanisi",
                    "karar",
                    "karlilik-ayi",
                    "karlilik-satiri",
                    "kural-surumu",
                    "odeme-ozeti",
                    "odeme-talebi",
                    "ortak",
                    "ortak-turu",
                    "senaryo",
                    "tur-karsilastirmasi",
                    "tur-matrisi",
                ]
            ),
        )
        for nesne in PERSONEL_NESNELERI:
            for b in (self.ortak, self.lider):
                self.yasak(b, nesne, SAHIP_ORNEKLERI[nesne])

    def test_ortak_kendi_kayitlarinin_raporunu_alir(self):
        for nesne, kimlik in ORTAK_ORNEKLERI.items():
            self.rapor(self.ortak, nesne, kimlik)

    def test_raporu_olmayan_tur_404_alir(self):
        for b in (self.sahip, self.muhasebe, self.operasyon, self.lider, self.ortak):
            for nesne in ("yok", "kapanis-adimi", "", "Ortak", None):
                self.yok(b, nesne, "1")

    def test_bozuk_kimlik_her_turde_ve_her_rolde_hata_govdesi_doner(self):
        kimlikler = ["", " ", "yok", "2026-13", "abc-2026-11", "9999", "x--y", "--", "-1", "%", "ben", "huni", None, "a" * 300]
        for nesne in sorted(RAPOR_NESNELERI):
            for b in (self.sahip, self.muhasebe, self.operasyon, self.lider, self.ortak):
                for kimlik in kimlikler:
                    for ortak in (None, "", "yok", SEDA):
                        try:
                            durum, govde = rapor_getir(self.depo, b, nesne, kimlik, ortak)
                        except Hata as h:
                            self.assertIn((h.durum, h.kod), ((404, "kayit-yok"), (403, "yetki-yok")), f"{nesne}/{kimlik}")
                            continue
                        self.assertEqual(durum, 200)
                        self.sozlesmeye_uyar(govde, nesne)


class Kapsam(RaporTemeli):
    """Ortak başka ortağın kaydını, yönetim ekibi başka projenin kaydını göremez."""

    def test_ortak_baska_ortagin_kayitlari_icin_404_alir(self):
        baskasi = [
            ("hakedis-satiri", "HS-000121"),
            ("hakedis-satiri", "HS-001426"),
            ("musteri", "IST-0002"),
            ("odeme", "OT-2026-09-0002"),
            ("belge", "BL-2026-09-0002"),
            ("belge-eslesmesi", "BL-2026-09-0002"),
            ("baglanti", f"B-{SIBEL}"),
            ("seviye", f"{SIBEL}-{EKIM}"),
            ("ag-payi", SIBEL),
            ("ag-payi", "istoc-cozum-01"),
            ("vergi-profili", "bordro"),
            ("vergi-profili", "serbest-meslek"),
            ("musteri-ozeti", "proje"),
        ]
        for nesne, kimlik in baskasi:
            # Kayıt vardır. Sahip aynı kaydı açar.
            if nesne != "musteri-ozeti":
                self.rapor(self.sahip, nesne, kimlik)
            self.yok(self.ortak, nesne, kimlik)

    def test_ortagin_raporunda_baska_ortagin_adi_ve_kodu_gecmez(self):
        for nesne, kimlik in ORTAK_ORNEKLERI.items():
            metin = json.dumps(self.rapor(self.ortak, nesne, kimlik), ensure_ascii=False)
            kodlar = set(re.findall(r"istoc-[a-z]+-[0-9]+", metin))
            self.assertLessEqual(kodlar, {SEDA}, f"{nesne}/{kimlik}")
            for o in self.depo.ortaklar("istoc"):
                if o["kod"] != SEDA:
                    self.assertNotIn(o["ad"], metin, f"{nesne}/{kimlik}")

    def test_ortak_suzgeci_ortak_rolunde_yok_sayilir(self):
        kendi = self.rapor(self.ortak, "hakedis-ayi", KASIM)
        suzgecli = self.rapor(self.ortak, "hakedis-ayi", KASIM, ortak=SIBEL)
        self.assertEqual(suzgecli, kendi)
        # Kimlikteki ortak kodu da yok sayılır. Yalnız kimlik alanı istenen kimliktir.
        kimlikli = self.rapor(self.ortak, "hakedis-ayi", f"{SIBEL}-{KASIM}")
        self.assertEqual({**kimlikli, "kimlik": KASIM}, kendi)
        self.assertEqual(self.rapor(self.ortak, "seviye", KASIM, ortak=SIBEL), self.rapor(self.ortak, "seviye", KASIM))

    def test_yonetim_ekibi_baska_projenin_kayitlarini_goremez(self):
        segika_satiri = self.depo.hakedis_satirlari("segika")[0]["id"]
        segika_musterisi = self.depo.musteriler("segika")[0]["kod"]
        segika_talebi = [t["no"] for t in self.depo.odeme_talepleri("segika") if t["odeme_bicimi"] == "nakit"][-1]
        segika = [
            ("hakedis-satiri", segika_satiri, None),
            ("musteri", segika_musterisi, None),
            ("odeme", segika_talebi, None),
            ("odeme-talebi", segika_talebi, None),
            ("belge", "BL-" + segika_talebi[3:], None),
            ("ortak", "segika-cozum-01", None),
            ("ag-payi", "segika-cozum-01", None),
            ("baglanti", "B-segika-cozum-01", None),
            ("seviye", f"segika-cozum-01-{KASIM}", None),
            ("seviye", KASIM, "segika-cozum-01"),
            ("hakedis-ayi", KASIM, "segika-cozum-01"),
            ("hakedis-ayi", f"segika-cozum-01-{KASIM}", None),
            ("senaryo", "S-0002", None),
        ]
        segika_sahibi = Baglam("sahip", proje="segika")
        for nesne, kimlik, ortak in segika:
            for b in (self.sahip, self.muhasebe, self.operasyon):
                self.yok(b, nesne, kimlik, ortak)
            # Aynı kaydı kendi projesinin sahibi açar.
            self.rapor(segika_sahibi, nesne, kimlik, ortak)
        self.yok(segika_sahibi, "ortak", SEDA)
        self.yok(segika_sahibi, "senaryo", "S-0001")

    def test_iki_projenin_ozetleri_karismaz(self):
        segika_sahibi = Baglam("sahip", proje="segika")
        istoc = self.rapor(self.sahip, "musteri-ozeti", "proje")
        segika = self.rapor(segika_sahibi, "musteri-ozeti", "proje")
        self.assertEqual(istoc["ozet_cumlesi"], "Projedeki 350 müşteriden 263 müşteri şu an aktif.")
        self.assertNotEqual(segika["ozet_cumlesi"], istoc["ozet_cumlesi"])
        self.assertNotIn("istoc", json.dumps(self.rapor(segika_sahibi, "karlilik-satiri", "toplam")))


# ---------------------------------------------------------------------------
# Hakediş raporları
# ---------------------------------------------------------------------------


class HakedisRaporlari(RaporTemeli):
    def test_ortagin_ayi_son_alti_ayin_hakedisini_verir(self):
        r = self.rapor(self.ortak, "hakedis-ayi", KASIM)
        self.assertEqual(r["baslik"], "Son 6 ayın hakedişi")
        self.assertEqual(r["ozet_cumlesi"], "Kasım 2026 ayında 55.171,75 ₺ hakediş kazandınız.")
        self.assertEqual(r["grafik"]["etiketler"][-1], "Kasım 2026")
        self.assertEqual(r["grafik"]["seriler"][0]["degerler"][-2:], [72826.7, 55171.75])
        self.assertEqual([s["anahtar"] for s in r["tablo"]["sutunlar"]], ["ay", "tahsilat", "seviye", "oran", "hakedis"])
        self.assertEqual(r["neden_sonuc"][0]["sonuc"], "Bu tahsilatla 4. seviyedesiniz.")
        # Ortak kural setini ve ay kapanışını açamaz.
        self.assertEqual([(k["tur"], k["adres"]) for k in r["kaynaklar"]], [("hakedis-ayi", "/hakedis/2026-11"), ("kural-seti", None)])

    def test_yonetim_ekibi_projenin_ayini_ve_ortagin_ayini_ayri_gorur(self):
        proje = self.rapor(self.sahip, "hakedis-ayi", EKIM)
        self.assertEqual(proje["baslik"], "Son 6 ayın tahsilatı ve ödemesi")
        self.assertEqual(proje["ozet_cumlesi"], "Ekim 2026 ayında ortaklara toplam 862.976,37 ₺ ödenecek.")
        self.assertEqual([s["ad"] for s in proje["grafik"]["seriler"]], ["Müşteri tahsilatı", "Ortaklara ödenecek"])
        self.assertEqual([k["kimlik"] for k in proje["kaynaklar"]], [EKIM, f"istoc-{EKIM}", "genel-1"])
        suzgecli = self.rapor(self.sahip, "hakedis-ayi", KASIM, ortak=SEDA)
        self.assertEqual(suzgecli["ozet_cumlesi"], "Seda Özdemir Kasım 2026 ayında 55.171,75 ₺ hakediş kazandı.")
        self.assertEqual(suzgecli["kaynaklar"][0]["adres"], f"/hakedis/2026-11?ortak={SEDA}")
        self.assertEqual(suzgecli["kaynaklar"][1]["adres"], "/yonetim/turler/cozum-ortagi/kurallar/1")
        self.assertEqual(suzgecli["kaynaklar"][2]["tur"], "ay-kapanisi")
        # Kimlik `ORTAK-AY` biçiminde de gelebilir.
        kimlikli = self.rapor(self.sahip, "hakedis-ayi", f"{SEDA}-{KASIM}")
        self.assertEqual({**kimlikli, "kimlik": KASIM}, suzgecli)
        self.yok(self.sahip, "hakedis-ayi", KASIM, ortak="yok")
        self.yok(self.sahip, "hakedis-ayi", "2023-01")
        self.yok(self.sahip, "hakedis-ayi", "2026-13")

    def test_kadrolu_uzman_ve_mevcut_musteri_kendi_odeme_bicimiyle_raporlanir(self):
        kadrolu = self.rapor(self.sahip, "hakedis-ayi", EKIM, ortak="istoc-kadrolu-01")
        self.assertEqual(kadrolu["baslik"], "Son 6 ayın primi")
        self.assertEqual([s["anahtar"] for s in kadrolu["tablo"]["sutunlar"]], ["ay", "ciro", "kota", "maas", "prim"])
        self.assertIn("prim kazandı.", kadrolu["ozet_cumlesi"])
        musteri = self.rapor(self.sahip, "hakedis-ayi", EKIM, ortak="istoc-musteri-03")
        self.assertEqual((musteri["baslik"], musteri["grafik"]["birim"]), ("Son 6 ayın ücretsiz kullanım ödülü", "adet"))
        self.assertRegex(musteri["tablo"]["satirlar"][0]["odul"], r"^[0-9]+ ay$")
        kendi = self.rapor(Baglam("ortak", "istoc-kadrolu-01"), "profil", "ben")
        self.assertEqual(kendi["ozet_cumlesi"], "Son 12 ayda toplam 490.025,56 ₺ prim kazandınız.")
        self.assertEqual(kendi["neden_sonuc"][1]["sonuc"], "Priminiz bordronuza eklenir ve belge kesmezsiniz.")

    def test_seviye_raporu_orani_ve_tahsilati_verir(self):
        r = self.rapor(self.ortak, "seviye", KASIM)
        self.assertEqual(r["ozet_cumlesi"], "Kasım 2026 ayında oranınız %30 oldu.")
        self.assertEqual(r["grafik"]["seriler"][0]["degerler"][-2:], [375167.73, 308961.66])
        yonetim = self.rapor(self.sahip, "seviye", f"{SEDA}-{KASIM}")
        self.assertEqual(yonetim["ozet_cumlesi"], "Seda Özdemir için Kasım 2026 ayında oran %30 oldu.")
        self.assertEqual(self.rapor(self.sahip, "seviye", KASIM, ortak=SEDA)["ozet_cumlesi"], yonetim["ozet_cumlesi"])
        # Kadrolu uzmanın seviyesi yoktur. Yönetim ekibi ortak seçmeden seviye soramaz.
        self.yok(self.sahip, "seviye", f"istoc-kadrolu-01-{KASIM}")
        self.yok(self.sahip, "seviye", KASIM)

    def test_hakedis_satiri_musterinin_aylarini_ve_geri_almayi_anlatir(self):
        r = self.rapor(self.ortak, "hakedis-satiri", "HS-001386")
        self.assertEqual(r["baslik"], "Öztürk Ayakkabı ödemelerinden doğan hakediş")
        self.assertRegex(r["ozet_cumlesi"], r"^Bu satırdan .* ₺ hakediş kazandınız\.$")
        self.assertEqual([k["tur"] for k in r["kaynaklar"]], ["musteri", "kural-seti", "hakedis-ayi"])
        geri = self.rapor(self.ortak, "hakedis-satiri", "HS-001386-GA")
        self.assertEqual(geri["ozet_cumlesi"], "Bu satırla hakedişiniz 1.103,43 ₺ azaldı.")
        self.assertEqual(
            geri["neden_sonuc"][2],
            {
                "neden": "Öztürk Ayakkabı 18 Kasım 2026 Çarşamba günü 22.068,69 ₺ ödemesini geri aldı.",
                "sonuc": "Bu satır hakedişten 1.103,43 ₺ düştü.",
            },
        )
        # Geri alma kendi ayında eksi tutarla yer alır.
        self.assertLess(geri["tablo"]["satirlar"][-1]["hakedis"], r["tablo"]["satirlar"][-1]["hakedis"])
        yonetim = self.rapor(self.muhasebe, "hakedis-satiri", "HS-001386-GA")
        self.assertEqual(yonetim["ozet_cumlesi"], "Bu satırla Seda Özdemir için hakediş 1.103,43 ₺ azaldı.")
        self.yok(self.sahip, "hakedis-satiri", "HS-YOK")

    def test_son_12_ay_ortaga_kendi_aylarini_yonetime_projenin_aylarini_verir(self):
        ortak = self.rapor(self.ortak, "hakedis-aylari", "son-12-ay")
        self.assertEqual(ortak["ozet_cumlesi"], "Son 12 ayda toplam 989.781,14 ₺ hakediş kazandınız.")
        self.assertEqual(len(ortak["grafik"]["etiketler"]), 12)
        self.assertIn({"neden": "Bu ay bazı ödemeler geri alındı.", "sonuc": "Toplam hakediş 1.103,43 ₺ azaldı."}, ortak["neden_sonuc"])
        proje = self.rapor(self.operasyon, "hakedis-aylari", "son-12-ay")
        self.assertEqual((proje["baslik"], proje["kimlik"]), ("Son 12 ayın tahsilatı ve ödemesi", "son-12-ay"))


# ---------------------------------------------------------------------------
# Kişi raporları
# ---------------------------------------------------------------------------


class KisiRaporlari(RaporTemeli):
    def test_ortak_raporu_son_12_ayi_ve_musteri_sayisini_verir(self):
        r = self.rapor(self.sahip, "ortak", SEDA)
        self.assertEqual(r["ozet_cumlesi"], "Seda Özdemir son 12 ayda toplam 989.781,14 ₺ hakediş kazandı.")
        kaynak = {"tur": "ortak", "kimlik": SEDA, "surum": None, "baslik": "Seda Özdemir kaydı", "adres": f"/yonetim/ortaklar/{SEDA}"}
        self.assertEqual(r["kaynaklar"][0], kaynak)
        self.assertRegex(r["neden_sonuc"][0]["neden"], r"^Seda Özdemir [0-9]+ müşteriden pay aldı\.$")
        kadrolu = self.rapor(self.sahip, "ortak", "istoc-kadrolu-01")
        self.assertRegex(kadrolu["neden_sonuc"][0]["neden"], r"kotasını")
        self.yok(self.sahip, "ortak", "yok")

    def test_musteri_raporu_odemeyi_ve_hakedisi_verir(self):
        ortak = self.rapor(self.ortak, "musteri", "IST-0036")
        yonetim = self.rapor(self.sahip, "musteri", "IST-0036")
        self.assertEqual(ortak["ozet_cumlesi"], yonetim["ozet_cumlesi"])
        self.assertRegex(ortak["ozet_cumlesi"], r" bugüne kadar .* ₺ ödedi\.$")
        self.assertIn("hakediş kazandınız.", ortak["neden_sonuc"][-1]["sonuc"] + ortak["neden_sonuc"][-2]["sonuc"])
        self.assertEqual(yonetim["kaynaklar"][0]["adres"], "/musteriler/IST-0036")
        self.yok(self.sahip, "musteri", "YOK-1")

    def test_ag_raporu_ag_kuralina_uyar(self):
        # Ağ lideri alt ortağını görür.
        alt = self.rapor(self.lider, "ag-payi", "istoc-elci-03")
        self.assertEqual(alt["ozet_cumlesi"], "Serkan Koç son 12 ayda toplam 90.922,95 ₺ hakediş kazandı.")
        self.assertEqual(alt["kaynaklar"][0]["adres"], "/ag/istoc-elci-03")
        kendi = self.rapor(self.lider, "ag-payi", SIBEL)
        self.assertEqual((kendi["kaynaklar"][0]["baslik"], kendi["kaynaklar"][0]["adres"]), ("Sizin ağ kaydınız", "/ag"))
        self.assertRegex(kendi["ozet_cumlesi"], r"^Son 12 ayda toplam .* kazandınız\.$")
        # Ağında olmayan ortak görülmez.
        self.yok(self.lider, "ag-payi", SEDA)
        self.yok(self.ortak, "ag-payi", SIBEL)
        self.assertIn("Seda Özdemir", self.rapor(self.sahip, "ag-payi", SEDA)["ozet_cumlesi"])

    def test_profil_raporunu_yalniz_ortak_ve_ag_lideri_acar(self):
        r = self.rapor(self.ortak, "profil", "ben")
        self.assertEqual(r["ozet_cumlesi"], "Son 12 ayda toplam 989.781,14 ₺ hakediş kazandınız.")
        self.assertEqual(r["neden_sonuc"][0]["neden"], "Ortak türünüz “Çözüm ortağı”.")
        self.assertEqual(r["kaynaklar"][0], {"tur": "ortak", "kimlik": SEDA, "surum": None, "baslik": "Profiliniz", "adres": "/profil"})
        self.rapor(self.lider, "profil", "ben")
        for b in (self.sahip, self.muhasebe, self.operasyon):
            self.yok(b, "profil", "ben")
        self.yok(self.ortak, "profil", SEDA)

    def test_musteri_ozeti_role_gore_ayrilir(self):
        ortak = self.rapor(self.ortak, "musteri-ozeti", "ortak")
        self.assertEqual(ortak["ozet_cumlesi"], "28 müşterinizden 20 müşteri şu an aktif.")
        self.assertEqual(ortak["grafik"]["seriler"][0]["degerler"][-2:], [0, 5])
        proje = self.rapor(self.sahip, "musteri-ozeti", "proje")
        self.assertEqual(proje["grafik"]["seriler"][0]["degerler"][-2:], [19, 28])
        self.yok(self.sahip, "musteri-ozeti", "ortak")
        self.yok(self.ortak, "musteri-ozeti", "x")


# ---------------------------------------------------------------------------
# Ödeme, belge ve vergi raporları
# ---------------------------------------------------------------------------


class OdemeRaporlari(RaporTemeli):
    def test_odeme_raporu_son_talepleri_ve_vergiyi_anlatir(self):
        r = self.rapor(self.ortak, "odeme", "OT-2026-10-0005")
        self.assertRegex(r["baslik"], r"^Son [1-6] ödeme talebi$")
        self.assertRegex(r["ozet_cumlesi"], r" ₺ ödeme onay bekliyor\.$")
        self.assertEqual([s["anahtar"] for s in r["tablo"]["sutunlar"]], ["ay", "tutar", "durum", "tarih"])
        self.assertEqual(r["tablo"]["satirlar"][-1]["durum"], "Onay bekliyor")
        self.assertEqual([k["adres"] for k in r["kaynaklar"]], ["/odemeler", "/hakedis/2026-10", "/profil"])
        yonetim = self.rapor(self.muhasebe, "odeme-talebi", "OT-2026-10-0005")
        self.assertEqual(yonetim["nesne"], "odeme-talebi")
        self.assertEqual([k["adres"] for k in yonetim["kaynaklar"]], ["/yonetim/odemeler", f"/hakedis/2026-10?ortak={SEDA}", "/yonetim/vergi"])
        eski = self.rapor(self.ortak, "odeme", "OT-2026-09-0004")
        self.assertRegex(eski["ozet_cumlesi"], r" günü yapıldı\.$")
        self.yok(self.sahip, "odeme", "OT-YOK")

    def test_belge_raporu_iki_adla_ayni_govdeyi_verir(self):
        belge = self.rapor(self.ortak, "belge", "BL-2026-10-0005")
        eslesme = self.rapor(self.ortak, "belge-eslesmesi", "BL-2026-10-0005")
        self.assertEqual({**eslesme, "nesne": "belge"}, belge)
        self.assertRegex(belge["baslik"], r"^Son [1-6] belgeniz$")
        self.assertEqual([k["tur"] for k in belge["kaynaklar"]], ["odeme-talebi", "belge", "vergi-profili"])
        yonetim = self.rapor(self.sahip, "belge", "BL-2026-10-0005")
        self.assertRegex(yonetim["baslik"], r"^Seda Özdemir için son [1-6] belge$")
        self.yok(self.sahip, "belge", "BL-YOK")

    def test_vergi_profili_ortaga_yalniz_kendi_profilini_gosterir(self):
        kendi = self.rapor(self.ortak, "vergi-profili", "fatura")
        self.assertEqual(kendi["ozet_cumlesi"], "Vergi profiliniz “Şirket faturası”.")
        self.assertEqual(kendi["kaynaklar"][0]["adres"], "/profil")
        bordro = self.rapor(self.sahip, "vergi-profili", "bordro")
        self.assertEqual(bordro["ozet_cumlesi"], "Bu projede 12 ortak “Bordro” profilini kullanıyor.")
        self.assertEqual(bordro["grafik"]["seriler"][0]["degerler"][-2:], [310597.02, 165358.22])
        ucretsiz = self.rapor(self.sahip, "vergi-profili", "ucretsiz-kullanim")
        self.assertEqual(ucretsiz["grafik"]["birim"], "adet")
        self.yok(self.sahip, "vergi-profili", "yok")

    def test_odeme_yili_ve_ay_ozeti_taleplerden_toplanir(self):
        yil = self.rapor(self.ortak, "odeme-yili", "2026")
        self.assertEqual(yil["ozet_cumlesi"], "2026 yılında size toplam 861.782,69 ₺ ödendi.")
        self.assertEqual(yil["grafik"]["seriler"][0]["degerler"][-2:], [99309.14, 72826.7])
        self.yok(self.ortak, "odeme-yili", "2023")
        ozet = self.rapor(self.sahip, "odeme-ozeti", EKIM)
        self.assertEqual(ozet["ozet_cumlesi"], "Ekim 2026 ayındaki 28 ödeme talebinin toplamı 862.976,37 ₺.")
        self.assertEqual((ozet["grafik"]["tur"], ozet["grafik"]["etiketler"]), ("halka", ["Onay bekliyor"]))
        self.assertEqual(ozet["tablo"]["satirlar"], [{"durum": "Onay bekliyor", "sayi": "28 talep", "tutar": 862976.37}])
        self.yok(self.sahip, "odeme-ozeti", KASIM)

    def test_aktarim_durumu_talep_durumlarindan_cikar(self):
        eylul = self.rapor(self.sahip, "aktarim", "2026-09")
        self.assertEqual(eylul["ozet_cumlesi"], "Eylül 2026 ödeme listesi bankaya aktarıldı.")
        self.assertEqual(eylul["neden_sonuc"][-1]["sonuc"], "Liste bankaya aktarıldı.")
        ekim = self.rapor(self.sahip, "aktarim", EKIM)
        self.assertEqual(ekim["ozet_cumlesi"], "Ekim 2026 ödeme listesi onay bekliyor.")
        self.assertEqual(ekim["neden_sonuc"][-1], {"neden": "28 talep onay bekliyor.", "sonuc": "Onaydan sonra aktarım başlar."})
        # Bir talep onaylanınca liste aktarılıyor sayılır. Bekletilen talep onay bekliyor sayılır.
        talepler = [t for t in self.depo.odeme_talepleri("istoc") if t["ay"] == EKIM]
        self.depo.odeme_talebi_yaz({**talepler[0], "durum": "onaylandi"})
        self.depo.odeme_talebi_yaz({**talepler[1], "durum": "bekletildi"})
        sonra = self.rapor(self.sahip, "aktarim", EKIM)
        self.assertEqual(sonra["ozet_cumlesi"], "Ekim 2026 ödeme listesi bankaya aktarılıyor.")
        self.assertEqual(sonra["grafik"]["etiketler"], ["Onay bekliyor", "Onaylandı"])
        self.assertEqual([s["sayi"] for s in sonra["tablo"]["satirlar"]], ["27 talep", "1 talep"])
        bekletilen = self.rapor(self.sahip, "odeme-talebi", talepler[1]["no"])
        self.assertEqual(bekletilen["tablo"]["satirlar"][-1]["durum"], "Onay bekliyor")
        onaylanan = self.rapor(self.sahip, "odeme-talebi", talepler[0]["no"])
        self.assertRegex(onaylanan["ozet_cumlesi"], r" günü yapılacak\.$")


# ---------------------------------------------------------------------------
# Yönetim raporları
# ---------------------------------------------------------------------------


class YonetimRaporlari(RaporTemeli):
    def test_ay_kapanisi_raporu_engeli_ve_kapanabilirligi_soyler(self):
        ekim = self.rapor(self.sahip, "ay-kapanisi", EKIM)
        self.assertEqual(ekim["baslik"], "Son 6 ayın kapanışı")
        self.assertEqual(ekim["ozet_cumlesi"], "Ekim 2026 kapanışında 28 ortağın toplam hakedişi 862.976,37 ₺.")
        self.assertEqual(ekim["neden_sonuc"][-1], {"neden": "Kapanışı engelleyen bir durum yok.", "sonuc": "Ay kapanabilir."})
        self.assertEqual(ekim["tablo"]["satirlar"][-1]["durum"], "Açık")
        kasim = self.rapor(self.sahip, "ay-kapanisi", KASIM)
        self.assertEqual(kasim["ozet_cumlesi"], "Kasım 2026 ayı henüz bitmedi. Ay 30 Kasım 2026 Pazartesi günü biter.")
        self.assertEqual(kasim["neden_sonuc"][-1]["sonuc"], "Bu engel kalkmadan ay kapanmaz.")
        self.yok(self.sahip, "ay-kapanisi", "2023-01")

    def test_on_kapanis_duzeltmeyi_ve_acilan_talepleri_rapora_yazar(self):
        uo.kapanisi_baslat(self.depo, self.sahip, EKIM)
        on = self.rapor(self.sahip, "ay-kapanisi", EKIM)
        self.assertIn({"neden": "Ön kapanışta düzeltmeler yapıldı.", "sonuc": "Ödenecek toplam 1.097,92 ₺ arttı."}, on["neden_sonuc"])
        self.assertEqual(on["tablo"]["satirlar"][-1]["durum"], "Ön kapanış")
        # Talepler açılmadan ödeme kararı kuyrukta yoktur.
        self.yok(self.sahip, "karar", "K-0001")
        uo.kapanisi_ilerlet(self.depo, self.sahip, EKIM, {"islem": "kapat"})
        uo.kapanisi_ilerlet(self.depo, self.muhasebe, EKIM, {"islem": "odeme_talebi_ac"})
        karar = self.rapor(self.sahip, "karar", "K-0001")
        self.assertEqual(karar["baslik"], "Ekim 2026 ödeme talepleri")
        self.assertEqual(karar["neden_sonuc"][0]["neden"], "Ekim 2026 ay kapanışı tamamlandı.")
        self.assertEqual(karar["neden_sonuc"][0]["sonuc"], "28 ödeme talebi açıldı.")
        self.assertEqual([(k["tur"], k["baslik"]) for k in karar["kaynaklar"]][0], ("karar", "Ekim 2026 ödeme kararı"))
        # Kapanış bitince kapanış kararı kuyruktan çıkar.
        self.yok(self.sahip, "karar", "K-AK-2026-10")

    def test_karar_raporu_kararin_konusundan_kurulur(self):
        kapanis = self.rapor(self.sahip, "karar", "K-AK-2026-10")
        self.assertEqual({**kapanis, "nesne": "ay-kapanisi", "kimlik": EKIM}, self.rapor(self.sahip, "ay-kapanisi", EKIM))
        senaryo = self.rapor(self.sahip, "karar", "K-0002")
        self.assertEqual({**senaryo, "nesne": "senaryo", "kimlik": "S-0001"}, self.rapor(self.sahip, "senaryo", "S-0001"))
        kural = self.rapor(self.sahip, "karar", "K-0003")
        self.assertEqual(
            kural["ozet_cumlesi"], "Taslak hakedişin %70 kısmını 14. gün, kalanını 60. gün öder. Asgari tutar henüz belirlenmedi."
        )
        self.assertEqual(
            kural["neden_sonuc"][0], {"neden": "Taslak kural onayınız olmadan yürürlüğe girmez.", "sonuc": "Bu kararı siz verirsiniz."}
        )
        self.assertEqual([k["kimlik"] for k in kural["kaynaklar"]], ["K-0003", "cozum-ortagi-2", "cozum-ortagi-1"])
        politika = self.rapor(self.muhasebe, "karar", "K-0004")
        self.assertEqual(
            politika["neden_sonuc"][0],
            {"neden": "İki belge farklı şey söylüyor. Hangisinin geçerli olduğuna siz karar verin.", "sonuc": "Bu kararı Sahip verir."},
        )
        self.assertEqual([k["kimlik"] for k in politika["kaynaklar"]], ["K-0004", "mevcut-musteri-1", "istoc-mevcut-musteri"])
        self.yok(self.sahip, "karar", "K-9999")

    def test_karlilik_raporlari_turleri_ve_ayi_verir(self):
        toplam = self.rapor(self.sahip, "karlilik-satiri", "toplam")
        self.assertEqual(toplam["ozet_cumlesi"], "Bütün türlerde ciroden şirkete 42.884.126,72 ₺ kaldı.")
        self.assertEqual(len(toplam["tablo"]["satirlar"]), 4)
        self.assertIsNone(toplam["neden_sonuc"][1]["kaynak"])
        tur = self.rapor(self.sahip, "karlilik-satiri", "cozum-ortagi")
        self.assertIn("“Çözüm ortağı” türünde ciroden şirkete 12.635.868,65 ₺ kaldı.", tur["ozet_cumlesi"])
        self.assertEqual([k["kimlik"] for k in tur["kaynaklar"]], ["istoc-cozum-ortagi", "cozum-ortagi-1"])
        self.yok(self.sahip, "karlilik-satiri", "yok")
        ay = self.rapor(self.sahip, "karlilik-ayi", EKIM)
        self.assertEqual(ay["ozet_cumlesi"], "Ekim 2026 ayında ciroden şirkete 3.975.921,37 ₺ kaldı.")
        self.assertEqual(ay["grafik"]["seriler"][0]["degerler"][-2:], [1416111.58, 1452976.37])
        self.yok(self.sahip, "karlilik-ayi", "2024-01")

    def test_senaryo_raporu_iki_kuralin_tutarini_verir(self):
        r = self.rapor(self.sahip, "senaryo", "S-0001")
        self.assertEqual(
            r["ozet_cumlesi"], "Bu taslakla Mayıs 2024 ile Kasım 2026 arasında kadrolu uzmanlara 2.067.162,77 ₺ daha az prim ödenirdi."
        )
        self.assertEqual((r["grafik"]["tur"], [s["ad"] for s in r["grafik"]["seriler"]]), ("cizgi", ["Şimdiki kural", "Taslak kural"]))
        self.assertEqual(r["grafik"]["seriler"][0]["degerler"][-2:], [310597.02, 165358.22])
        self.assertEqual(r["neden_sonuc"][0]["sonuc"], "Bu dönemde toplam 2.067.162,77 ₺ daha az ödenirdi.")
        self.assertEqual(r["kaynaklar"][0]["kimlik"], "kadrolu-uzman-2")
        self.yok(self.sahip, "senaryo", "S-9999")

    def test_tur_ve_kural_surumu_raporlari(self):
        tur = self.rapor(self.sahip, "ortak-turu", "mevcut-musteri")
        self.assertEqual(tur["ozet_cumlesi"], "“Mevcut müşteri” türündeki ortaklar son 12 ayda toplam 18 ay ücretsiz kullanım kazandı.")
        self.assertEqual(tur["grafik"]["birim"], "adet")
        self.yok(self.sahip, "ortak-turu", "yok")
        yururlukte = self.rapor(self.sahip, "kural-surumu", "cozum-ortagi-1")
        self.assertEqual(
            yururlukte["ozet_cumlesi"], "“Çözüm ortağı” türündeki ortaklar son 12 ayda toplam 4.267.423,61 ₺ hakediş kazandı."
        )
        self.assertEqual(yururlukte["neden_sonuc"][0]["neden"], "Bu sürüm 1 Mayıs 2024 Çarşamba günü yürürlüğe girdi.")
        self.assertRegex(yururlukte["neden_sonuc"][-1]["sonuc"], r"^Bu sürümle toplam 4\.267\.423,61 ₺ hakediş hesaplandı\.$")
        taslak = self.rapor(self.sahip, "kural-surumu", "cozum-ortagi-2")
        self.assertEqual(taslak["ozet_cumlesi"], "“Çözüm ortağı” kural setinin 2. sürümü henüz taslak.")
        self.assertEqual(taslak["neden_sonuc"][-1]["neden"], "Bu taslakla henüz senaryo çalışmadı.")
        self.assertEqual([k["kimlik"] for k in taslak["kaynaklar"]], ["cozum-ortagi-2", "cozum-ortagi-1"])
        for kimlik in ("cozum-ortagi-9", "yok-1", "x"):
            self.yok(self.sahip, "kural-surumu", kimlik)

    def test_tur_matrisi_ve_karsilastirma(self):
        matris = self.rapor(self.sahip, "tur-matrisi", "hepsi")
        self.assertEqual(matris["ozet_cumlesi"], "4 ortak türünden en çok kural bloğu “Çözüm ortağı” türünde.")
        self.assertEqual(matris["grafik"]["seriler"][0]["degerler"], [7, 1, 2, 6])
        self.assertEqual(matris["tablo"]["satirlar"][0], {"tur": "Çözüm ortağı", "blok": "7 blok", "ortak": "12 ortak", "surum": "1. sürüm"})
        iki = self.rapor(self.sahip, "tur-karsilastirmasi", "cozum-ortagi--marka-elcisi")
        self.assertEqual(
            iki["ozet_cumlesi"], "“Çözüm ortağı” türünden şirkete 12.635.868,65 ₺, “Marka elçisi” türünden 13.754.202,16 ₺ kaldı."
        )
        self.assertEqual(iki["kaynaklar"][-1]["kimlik"], "istoc-cozum-ortagi--marka-elcisi")
        for kimlik in ("cozum-ortagi--yok", "x", "--"):
            self.yok(self.sahip, "tur-karsilastirmasi", kimlik)


# ---------------------------------------------------------------------------
# Bağlantı ve huni
# ---------------------------------------------------------------------------


class BaglantiRaporlari(RaporTemeli):
    def test_huni_raporu_gorunen_baglantilari_sayar(self):
        r = self.rapor(self.sahip, "baglanti", "huni")
        self.assertEqual(r["ozet_cumlesi"], "36 bağlantıyla 103 kişi kayıt oldu.")
        self.assertEqual((r["grafik"]["etiketler"], r["grafik"]["seriler"][0]["degerler"]), (["Kayıt", "Müşteri", "Tahsilat"], [103, 89, 86]))
        self.assertEqual(r["neden_sonuc"][-1], {"neden": "Tıklama sayısı henüz ölçülmüyor.", "sonuc": "Huni kayıt adımıyla başlar."})
        ortak = self.rapor(self.ortak, "baglanti", "huni")
        self.assertEqual(ortak["ozet_cumlesi"], "1 bağlantıyla henüz kimse kayıt olmadı.")

    def test_huni_adimi_olculmeyen_adimda_rapor_vermez(self):
        r = self.rapor(self.ortak, "huni-adimi", "kayit")
        self.assertEqual((r["baslik"], r["ozet_cumlesi"]), ("Hunide “Kayıt” adımı", "Bu adımda 0 kişi var."))
        musteri = self.rapor(self.sahip, "huni-adimi", "musteri")
        self.assertEqual(musteri["ozet_cumlesi"], "Bu adımda 89 kişi var.")
        self.assertEqual(musteri["neden_sonuc"][0]["neden"], "103 kişi bağlantıyla kayıt oldu.")
        for b in (self.sahip, self.ortak):
            self.yok(b, "huni-adimi", "tiklama")
            self.yok(b, "huni-adimi", "x")

    def test_baglanti_raporu_sahibine_siz_diye_seslenir(self):
        kendi = self.rapor(self.ortak, "baglanti", f"B-{SEDA}")
        self.assertEqual((kendi["baslik"], kendi["kaynaklar"][0]["baslik"]), ("Bağlantınızın adımları", "Bağlantınız"))
        self.assertEqual(kendi["ozet_cumlesi"], "Bu bağlantıyla henüz müşteri tanıştırmadınız.")
        yonetim = self.rapor(self.sahip, "baglanti", "B-istoc-elci-01")
        self.assertRegex(yonetim["baslik"], r" bağlantısının adımları$")
        self.assertRegex(yonetim["ozet_cumlesi"], r"^Bu bağlantıyla [0-9]+ müşteri tanıştırıldı\.$")
        self.assertIn("geçerlidir.", json.dumps(yonetim["neden_sonuc"], ensure_ascii=False))
        self.yok(self.sahip, "baglanti", "B-yok")


class Dayaniklilik(RaporTemeli):
    def test_ortak_kodu_olmayan_ortak_hesabi_403_alir(self):
        # Böyle bir hesap projenin verisini göremez. Örnek API bu hesaba projenin verisini verirdi.
        kodsuz = Baglam("ortak")
        kodsuz.ortak_kodu = None
        for nesne in sorted(RAPOR_NESNELERI):
            for kimlik in (KASIM, f"{SEDA}-{KASIM}", "son-12-ay", "ben", "huni", "HS-001386", "IST-0036", "2026", "ortak", "fatura"):
                with self.assertRaises(Hata) as yakalanan:
                    rapor_getir(self.depo, kodsuz, nesne, kimlik)
                self.assertEqual((yakalanan.exception.durum, yakalanan.exception.kod), (403, "yetki-yok"), f"{nesne}/{kimlik}")
        self.yok(kodsuz, "yok", "1")

    def test_uc_depoyu_degistirmez(self):
        once = json.dumps([self.depo.odeme_talepleri("istoc"), self.depo.ay_kapanislari("istoc"), self.depo.kural_setleri("istoc")], sort_keys=True)
        for nesne, kimlik in SAHIP_ORNEKLERI.items():
            self.rapor(self.sahip, nesne, kimlik)
        sonra = json.dumps([self.depo.odeme_talepleri("istoc"), self.depo.ay_kapanislari("istoc"), self.depo.kural_setleri("istoc")], sort_keys=True)
        self.assertEqual(once, sonra)

    def test_bos_projede_her_tur_404_ya_da_gecerli_govde_doner(self):
        bos = BellekDepo("2026-11-18")
        for nesne in sorted(RAPOR_NESNELERI):
            for b in (self.sahip, self.ortak):
                kimlik = (SAHIP_ORNEKLERI if b.personel else {**SAHIP_ORNEKLERI, **ORTAK_ORNEKLERI}).get(nesne, "ben")
                try:
                    durum, govde = rapor_getir(bos, b, nesne, kimlik)
                except Hata as h:
                    self.assertIn(h.durum, (403, 404), f"{nesne}/{kimlik}")
                    continue
                self.assertEqual(durum, 200)
                self.sozlesmeye_uyar(govde, nesne)
