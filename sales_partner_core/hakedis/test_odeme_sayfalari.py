"""Ödemeler listesinin Frappe üstündeki testleri: `GET /odemeler` ucunun `durum` ve `sayfa` değerleri.

Kabul cümlesi: Yönetim ekibi yalnız kendi projesinin bütün ortaklarının ödemelerini görür. Ortak yalnız kendi ödemelerini görür.
Bir projenin kullanıcısı öteki projenin ödemesini, sayısını ve toplamını hiçbir yanıtta görmez.

Saf testler `test_odeme_listesi.py` dosyasındadır. Bu dosya aynı ucu gerçek yönlendiriciden, gerçek tablolarla,
her rolle ve iki projeyle çağırır. Örnek veri `hakedis/tohum.py` ile yüklenir. Her test yazdığını geri alır.
"""

from __future__ import annotations

import json
import unittest

try:
    import frappe
except ImportError as hata:
    # Öteki hakediş testleri Frappe istemez. Bu dosya Frappe yoksa atlanır.
    raise unittest.SkipTest("Bu testler Frappe ister. Bench ile çalıştırın.") from hata

from sales_partner_core import sinama
from sales_partner_core.hakedis.test_frappe import ROLLER, HakedisTesti

YONETIM = ("sahip", "muhasebe", "operasyon")
YENI_ALANLAR = ("gunler", "toplam", "gorunen", "sayfa", "sayfa_sayisi", "cumle")


class OdemeSayfaTesti(HakedisTesti):
    def al(self, kullanici: str, /, **sorgu):
        frappe.set_user(kullanici)
        durum, govde, basliklar = sinama.cagir("GET", "odemeler", sorgu=sorgu or None)
        return durum, govde, basliklar

    def liste(self, kullanici: str, /, **sorgu) -> dict:
        durum, govde, _ = self.al(kullanici, **sorgu)
        self.assertEqual(durum, 200, f"{kullanici} {sorgu}: {govde}")
        return govde

    def butun_sayfalar(self, kullanici: str, durum: str) -> list[dict]:
        ilk = self.liste(kullanici, durum=durum, sayfa="1")
        return [ilk, *(self.liste(kullanici, durum=durum, sayfa=str(s)) for s in range(2, ilk["sayfa_sayisi"] + 1))]

    def satirlar(self, kullanici: str, durum: str) -> list[dict]:
        return [t for s in self.butun_sayfalar(kullanici, durum) for t in s["odeme_talepleri"]]


class TestOdemeSayfalari(OdemeSayfaTesti):
    def test_yonetim_ekibi_projenin_butun_ortaklarinin_odemelerini_sayfa_sayfa_alir(self):
        for rol in YONETIM:
            ilk = self.liste(ROLLER[rol], durum="bekleyen")
            self.assertEqual(
                [rol, len(ilk["odeme_talepleri"]), ilk["toplam"], ilk["gorunen"], ilk["sayfa"], ilk["sayfa_sayisi"], ilk["cumle"]],
                [rol, 12, 28, 12, 1, 3, "28 ödemenin 12 tanesi görünüyor."],
            )
            ozet = ilk["durum_ozeti"]
            self.assertEqual([ozet["bekleyen_sayisi"], ozet["yapilan_sayisi"], ozet["cok_ortakli"], ozet["belge_bekleyen_ay"]], [28, 305, True, None])
            self.assertEqual(ilk["gunler"], [{"odeme_tarihi": "2026-11-30", "sayi": 28, "toplam": 862976.37}])
            son = self.liste(ROLLER[rol], durum="bekleyen", sayfa="3")
            self.assertEqual([len(son["odeme_talepleri"]), son["gorunen"], son["cumle"]], [4, 28, "28 ödemenin hepsi görünüyor."])
            yapilan = self.liste(ROLLER[rol], durum="yapilan")
            self.assertEqual([yapilan["toplam"], yapilan["sayfa_sayisi"], yapilan["cumle"]], [305, 26, "305 ödemenin 12 tanesi görünüyor."])
            self.assertEqual(yapilan["durum_ozeti"], ozet)
        # Sayfalar art arda eklenince bütün ödemeler bir kez gelir. Toplam, satırların toplamıdır.
        bekleyen = self.satirlar(ROLLER["muhasebe"], "bekleyen")
        self.assertEqual([len(bekleyen), len({t["no"] for t in bekleyen})], [28, 28])
        self.assertAlmostEqual(sum(t["tutar"] for t in bekleyen), 862976.37, 2)
        yapilan = self.satirlar(ROLLER["muhasebe"], "yapilan")
        self.assertEqual([len(yapilan), len({t["no"] for t in yapilan})], [305, 305])
        self.assertGreater(len({t["ortak_kodu"] for t in [*bekleyen, *yapilan]}), 20)
        self.assertTrue(all(t["ortak_kodu"].startswith("istoc-") for t in [*bekleyen, *yapilan]))

    def test_ortak_ve_ag_lideri_yalniz_kendi_odemelerini_alir(self):
        for rol, kod, yapilan_sayisi in (("ortak", "istoc-cozum-05", 19), ("ag-lideri", "istoc-cozum-03", None)):
            bekleyen = self.liste(ROLLER[rol], durum="bekleyen")
            yapilan = self.satirlar(ROLLER[rol], "yapilan")
            self.assertEqual({t["ortak_kodu"] for t in [*bekleyen["odeme_talepleri"], *yapilan]}, {kod})
            ozet = bekleyen["durum_ozeti"]
            self.assertEqual([ozet["cok_ortakli"], ozet["bekleyen_sayisi"], ozet["yapilan_sayisi"]], [False, len(bekleyen["odeme_talepleri"]), len(yapilan)])
            if yapilan_sayisi:
                self.assertEqual(len(yapilan), yapilan_sayisi)
        ortak = self.liste(ROLLER["ortak"], durum="bekleyen")
        self.assertEqual([ortak["cumle"], ortak["toplam"], ortak["sayfa_sayisi"]], ["1 ödeme görünüyor.", 1, 1])
        self.assertEqual(ortak["durum_ozeti"]["belge_bekleyen_ay"], "2026-10")
        self.assertEqual(ortak["durum_ozeti"]["siradaki"]["dokum"]["odenecek"], 87392.04)
        ikinci = self.liste(ROLLER["ortak"], durum="yapilan", sayfa="2")
        self.assertEqual([len(ikinci["odeme_talepleri"]), ikinci["cumle"]], [7, "19 ödemenin hepsi görünüyor."])

    def test_liste_istenmezse_eski_cevap_gelir(self):
        for rol in ("ortak", "muhasebe"):
            govde = self.liste(ROLLER[rol])
            self.assertEqual(sorted(govde), ["devreden_bakiye", "durum_ozeti", "odeme_talepleri", "ozet"])
            for alan in YENI_ALANLAR:
                self.assertNotIn(alan, govde)
            aylar = [t["ay"] for t in govde["odeme_talepleri"]]
            self.assertEqual(aylar, sorted(aylar, reverse=True))
            self.assertEqual(len(govde["odeme_talepleri"]), govde["durum_ozeti"]["bekleyen_sayisi"] + govde["durum_ozeti"]["yapilan_sayisi"])
        self.assertEqual(len(self.liste(ROLLER["ortak"])["odeme_talepleri"]), 20)

    def test_gecersiz_liste_ve_sayfa_sozlesmenin_hatasini_alir(self):
        beklenen = {
            ("hepsi", None): (400, {"kod": "durum-gecersiz", "mesaj": "Liste bekleyen ya da yapilan olmalı."}),
            ("", None): (400, {"kod": "durum-gecersiz", "mesaj": "Liste bekleyen ya da yapilan olmalı."}),
            ("bekleyen", "0"): (400, {"kod": "sayfa-gecersiz", "mesaj": "Sayfa 1 ya da daha büyük bir tam sayı olmalı."}),
            ("bekleyen", "iki"): (400, {"kod": "sayfa-gecersiz", "mesaj": "Sayfa 1 ya da daha büyük bir tam sayı olmalı."}),
            ("yapilan", "-1"): (400, {"kod": "sayfa-gecersiz", "mesaj": "Sayfa 1 ya da daha büyük bir tam sayı olmalı."}),
        }
        for (durum, sayfa), (kod, govde) in beklenen.items():
            for rol in ("sahip", "ortak"):
                sorgu = {"durum": durum, **({"sayfa": sayfa} if sayfa is not None else {})}
                self.assertEqual(self.al(ROLLER[rol], **sorgu)[:2], (kod, govde), f"{rol} {sorgu}")
        frappe.set_user("Guest")
        durum, govde, _ = sinama.cagir("GET", "odemeler", sorgu={"durum": "bekleyen"})
        self.assertEqual([durum, govde["kod"]], [401, "oturum-yok"])
        # Son sayfadan sonraki sayfa hata değildir.
        bos = self.liste(ROLLER["sahip"], durum="bekleyen", sayfa="9")
        self.assertEqual([bos["odeme_talepleri"], bos["gunler"], bos["toplam"], bos["gorunen"], bos["sayfa"], bos["sayfa_sayisi"]], [[], [], 28, 28, 9, 3])

    def test_uc_talep_basina_sorgu_calistirmaz(self):
        """Eski kod yüklenen belgeleri talep başına yeniden okuyordu: 333 talep için 333 sorgu. Sorgu sayısı artık sabittir."""
        asil = frappe.db.sql
        sayac = {"n": 0}

        def sayan(*girdiler, **adli):
            sayac["n"] += 1
            return asil(*girdiler, **adli)

        frappe.db.sql = sayan
        try:
            sayilar = {}
            for sorgu in ({}, {"durum": "bekleyen"}, {"durum": "yapilan", "sayfa": "13"}):
                sayac["n"] = 0
                self.liste(ROLLER["muhasebe"], **sorgu)
                sayilar[json.dumps(sorgu)] = sayac["n"]
        finally:
            frappe.db.sql = asil
        self.assertLess(max(sayilar.values()), 30, sayilar)
        self.assertEqual(len(set(sayilar.values())), 1, sayilar)


class TestOdemeYalitimi(OdemeSayfaTesti):
    """Proje yalıtımı: iki yönde, bütün rollerde. Yanıtın bütün metninde öteki projenin ortak kodları ve adları aranır."""

    def setUp(self):
        super().setUp()
        try:
            self.segika = sinama.ikinci_proje_ekibini_kur()
        except BaseException:
            self.tearDown()
            raise

    def metin(self, kullanici: str) -> str:
        govdeler = [self.liste(kullanici), *self.butun_sayfalar(kullanici, "bekleyen"), *self.butun_sayfalar(kullanici, "yapilan")]
        return json.dumps(govdeler, ensure_ascii=False)

    def ortak_adlari(self, proje: str) -> set[str]:
        frappe.set_user("Administrator")
        satirlar = frappe.get_all("SP HK Ortak", filters={"proje": proje}, fields=["veri"], limit=0)
        return {json.loads(s.veri)["ad"] for s in satirlar}

    def test_iki_proje_birbirinin_odemesini_sayisini_ve_toplamini_gormez(self):
        istoc_adlari, segika_adlari = self.ortak_adlari("istoc"), self.ortak_adlari("segika")
        # Aynı ad iki projede de olabilir. Yalnız tek projede geçen adlar aranır.
        yalniz_istoc, yalniz_segika = istoc_adlari - segika_adlari, segika_adlari - istoc_adlari
        self.assertTrue(yalniz_istoc and yalniz_segika)
        istoc_ozeti = self.liste(ROLLER["sahip"], durum="bekleyen")["durum_ozeti"]
        segika_ozeti = self.liste(self.segika["sahip"], durum="bekleyen")["durum_ozeti"]
        self.assertNotEqual(istoc_ozeti["bekleyen_toplam"], segika_ozeti["bekleyen_toplam"])
        for rol in YONETIM:
            istoc, segika = self.metin(ROLLER[rol]), self.metin(self.segika[rol])
            self.assertNotIn("segika-", istoc, rol)
            self.assertNotIn("istoc-", segika, rol)
            for ad in yalniz_segika:
                self.assertNotIn(f'"{ad}"', istoc, f"{rol}: {ad}")
            for ad in yalniz_istoc:
                self.assertNotIn(f'"{ad}"', segika, f"{rol}: {ad}")
            self.assertNotIn(str(segika_ozeti["bekleyen_toplam"]), istoc, rol)
            self.assertNotIn(str(istoc_ozeti["bekleyen_toplam"]), segika, rol)
            # Her projenin yönetim ekibi aynı sayıları görür.
            self.assertEqual(self.liste(self.segika[rol], durum="yapilan")["durum_ozeti"], segika_ozeti, rol)
            satirlar = self.satirlar(self.segika[rol], "bekleyen")
            self.assertEqual(len(satirlar), segika_ozeti["bekleyen_sayisi"])
            self.assertTrue(satirlar and all(t["ortak_kodu"].startswith("segika-") for t in satirlar))

    def test_ortaklar_birbirinin_ve_oteki_projenin_odemesini_gormez(self):
        kodlar = {ROLLER["ortak"]: "istoc-cozum-05", ROLLER["ag-lideri"]: "istoc-cozum-03", self.segika["ortak"]: "segika-cozum-01", self.segika["ag-lideri"]: "segika-cozum-03"}
        for kullanici, kod in kodlar.items():
            yanit = self.metin(kullanici)
            self.assertIn(kod, yanit)
            for baskasi in set(kodlar.values()) - {kod}:
                self.assertNotIn(baskasi, yanit, f"{kullanici}: {baskasi}")
            ozet = self.liste(kullanici, durum="bekleyen")["durum_ozeti"]
            self.assertFalse(ozet["cok_ortakli"])
            hepsi = self.liste(kullanici)["odeme_talepleri"]
            self.assertEqual(ozet["bekleyen_sayisi"] + ozet["yapilan_sayisi"], len(hepsi))
            self.assertEqual({t["ortak_kodu"] for t in hepsi}, {kod})

    def test_rol_ve_proje_istekten_okunmaz(self):
        asil = self.liste(ROLLER["ortak"], durum="yapilan")
        sahte = self.liste(ROLLER["ortak"], durum="yapilan", proje="segika", rol="sahip", ortak="segika-cozum-01", ortak_kodu="istoc-cozum-03")
        self.assertEqual(sahte, asil)

    def test_ortak_kodu_olmayan_ortak_hesabi_ve_profilsiz_hesap_eski_kurali_alir(self):
        frappe.set_user("Administrator")
        profil = frappe.db.get_value("SP Kullanici Profili", {"kullanici": ROLLER["ortak"]}, "name")
        frappe.db.set_value("SP Kullanici Profili", profil, "ortak_kodu", None)
        self.assertEqual(self.al(ROLLER["ortak"], durum="bekleyen")[:2], (403, {"kod": "yetki-yok", "mesaj": "Bu bilgiyi görme izniniz yok."}))
        frappe.db.delete("SP Kullanici Profili", {"name": profil})
        durum, govde, _ = self.al(ROLLER["ortak"], durum="bekleyen")
        self.assertEqual([durum, govde["kod"]], [403, "profil-yok"])
