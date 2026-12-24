"""Kurallı uçların Frappe üstündeki testleri.

Yedi uç gerçek yönlendiriciden, gerçek tablolarla ve her rolle çağrılır:
`GET /asistan/isler`, `POST /asistan/geri-bildirim`, `GET /asistan/arama`,
`POST /suzgec/cozumle`, `GET /suzgec/oneriler`, `GET /aciklama/{nesne}/{kimlik}` ve `GET /rapor/{nesne}/{kimlik}`.

Beklenen durum kodları, hata kodları ve cümleler ön yüzün örnek API'sinden alındı.
Uçların ayrıntılı testleri Frappe istemez ve `hakedis/test_asistan.py`, `test_suzgec.py`,
`test_aciklama.py` ile `test_rapor.py` dosyalarındadır.

Çalıştırma: `bench --site <site> run-tests --app sales_partner_core`
Her test yazdığını geri alır.
"""

from __future__ import annotations

import re

import frappe

from sales_partner_core import rest, sinama
from sales_partner_core.asistan import geri_bildirim
from sales_partner_core.baglam import baglam_al
from sales_partner_core.crm.test_crm import SAHIP
from sales_partner_core.hakedis import yollar
from sales_partner_core.hakedis.test_frappe import ROLLER, HakedisTesti
from sales_partner_core.yapay_zeka.cekirdek.sinama import ag_kilidini_kur

ag_kilidini_kur()

BASKA_ORTAK = "zeynep.dogan.istoc@localhost.test"
YONETIM = ("sahip", "muhasebe", "operasyon")
SAHA = ("ag-lideri", "ortak")
KURALLI_UCLAR = (
    ("GET", "asistan/isler"),
    ("POST", "asistan/geri-bildirim"),
    ("GET", "asistan/arama"),
    ("POST", "suzgec/cozumle"),
    ("GET", "suzgec/oneriler"),
    ("GET", "aciklama/hakedis-ayi/2026-11"),
    ("GET", "rapor/hakedis-ayi/2026-11"),
)


class KuralliTest(HakedisTesti):
    def tamam(self, rol: str, yontem: str, yol: str, govde=None, sorgu: dict | None = None, durum: int = 200):
        """Ucu çağırır. Durum kodunu ve örnek veri başlığını denetler. Gövdeyi döner."""
        gelen, yanit, basliklar = self.cagir(rol, yontem, yol, govde, sorgu)
        self.assertEqual(gelen, durum, f"{rol} {yontem} {yol}: {str(yanit)[:300]}")
        self.assertEqual(basliklar.get("X-Ornek-Veri"), "1", f"{rol} {yontem} {yol}")
        return yanit

    def hata(self, rol: str, yontem: str, yol: str, durum: int, kod: str, govde=None, sorgu: dict | None = None):
        yanit = self.tamam(rol, yontem, yol, govde, sorgu, durum)
        self.assertEqual(set(yanit), {"kod", "mesaj"}, f"{rol} {yontem} {yol}")
        self.assertEqual(yanit["kod"], kod, f"{rol} {yontem} {yol}")
        return yanit


class TestYolTablosu(KuralliTest):
    def test_yedi_uc_yonlendiricide_tam_bir_yolla_eslesir(self):
        for yontem, yol in KURALLI_UCLAR:
            eslesen = [is_ for y, desen, is_ in rest.YOLLAR if y == yontem and re.fullmatch(desen, yol)]
            self.assertEqual(len(eslesen), 1, f"{yontem} {yol}")
        kuralli = {id(is_) for _, _, is_ in yollar.KURALLI_YOLLAR}
        self.assertEqual(len(yollar.KURALLI_YOLLAR), 6)
        self.assertEqual(len([y for y in rest.YOLLAR if id(y[2]) in kuralli]), 6)

    def test_oturumu_olmayan_istek_401_alir(self):
        for yontem, yol in KURALLI_UCLAR:
            frappe.set_user("Guest")
            durum, govde, basliklar = sinama.cagir(yontem, yol, {} if yontem == "POST" else None)
            self.assertEqual([durum, govde["kod"]], [401, "oturum-yok"], f"{yontem} {yol}")
            self.assertEqual(basliklar.get("X-Ornek-Veri"), "1", f"{yontem} {yol}")

    def test_yanlis_yontem_405_alir(self):
        for yontem, yol in KURALLI_UCLAR:
            ters = "GET" if yontem == "POST" else "POST"
            durum, govde, _ = self.cagir("sahip", ters, yol, {} if ters == "POST" else None)
            self.assertEqual([durum, govde["kod"]], [405, "yontem-yok"], f"{ters} {yol}")

    def test_ornek_veri_basligi_ornek_veri_yuklu_degilken_de_gelir(self):
        onceki = frappe.db.get_default(yollar.ORNEK_VERI_AYARI)
        frappe.db.set_default(yollar.ORNEK_VERI_AYARI, None)
        try:
            self.tamam("sahip", "GET", "asistan/isler")
            self.tamam("sahip", "GET", "suzgec/oneriler", sorgu={"ekran": "musteriler"})
            # Hakediş uçları başlığı yalnız örnek veri yüklüyken taşır.
            _, _, basliklar = self.cagir("sahip", "GET", "hakedis")
            self.assertIsNone(basliklar.get("X-Ornek-Veri"))
        finally:
            frappe.db.set_default(yollar.ORNEK_VERI_AYARI, onceki)


class TestSurenIsler(KuralliTest):
    def test_yonetim_ekibi_dort_isi_durumlariyla_alir(self):
        for rol in YONETIM:
            isler = self.tamam(rol, "GET", "asistan/isler")["isler"]
            self.assertEqual(
                [i["kod"] for i in isler],
                ["ay-kapanisi-2026-11", "senaryo-S-0001", "aktarim-2026-10", "ay-kapanisi-2026-10"],
                rol,
            )
            self.assertEqual([i["durum"] for i in isler], ["sirada", "tamamlandi", "sirada", "sirada"], rol)
            self.assertEqual(isler[3]["durum_cumlesi"], "Kapanış henüz başlamadı.")
            for i in isler:
                self.assertEqual(
                    sorted(i), ["adres", "baslangic", "baslik", "bitis", "durum", "durum_cumlesi", "kod", "tur"]
                )

    def test_ortak_ve_ag_lideri_icin_liste_bostur(self):
        for rol in SAHA:
            self.assertEqual(self.tamam(rol, "GET", "asistan/isler"), {"isler": []}, rol)

    def test_kapanis_ilerleyince_isin_durumu_degisir(self):
        durum, _, _ = self.cagir("sahip", "POST", "ay-kapanisi/2026-10/baslat", {})
        self.assertEqual(durum, 200)
        son = self.tamam("muhasebe", "GET", "asistan/isler")["isler"][-1]
        self.assertEqual(
            [son["kod"], son["durum"], son["durum_cumlesi"], son["baslangic"]],
            ["ay-kapanisi-2026-10", "calisiyor", "Ön kapanış sürüyor.", "2026-11-18"],
        )


class TestKayitArama(KuralliTest):
    def ara(self, rol: str, q: str) -> list:
        govde = self.tamam(rol, "GET", "asistan/arama", sorgu={"q": q})
        self.assertEqual(govde["sorgu"], q.strip())
        for s in govde["sonuclar"]:
            self.assertEqual(list(s), ["tur", "kimlik", "baslik", "aciklama", "adres"])
            self.assertNotIn("₺", s["baslik"] + s["aciklama"])
        return govde["sonuclar"]

    def test_kisa_arama_her_rolde_400_alir(self):
        for rol in ROLLER:
            for sorgu in (None, {"q": ""}, {"q": "a"}, {"q": " a "}):
                yanit = self.hata(rol, "GET", "asistan/arama", 400, "arama-kisa", sorgu=sorgu)
                self.assertEqual(yanit["mesaj"], "Lütfen en az 2 harf yazın.")

    def test_yonetim_ekibi_ortagi_musteriyi_odemeyi_ve_karari_bulur(self):
        for rol in YONETIM:
            sonuclar = self.ara(rol, "seda")
            self.assertEqual(
                sonuclar[0],
                {
                    "tur": "ortak",
                    "kimlik": "istoc-cozum-05",
                    "baslik": "Seda Özdemir",
                    "aciklama": "Ortak kodu istoc-cozum-05.",
                    "adres": "/yonetim/ortaklar/istoc-cozum-05",
                },
                rol,
            )
            self.assertIn("odeme", [s["tur"] for s in sonuclar], rol)
            self.assertEqual([[s["kimlik"], s["baslik"]] for s in self.ara(rol, "IST-0001")], [["IST-0001", "Arslan Elektrik"]], rol)
            self.assertEqual([s["tur"] for s in self.ara(rol, "K-0004")], ["karar"], rol)
        # Arama büyük küçük harfe ve Türkçe işarete bakmaz.
        ozdemir = [s["kimlik"] for s in self.ara("sahip", "Özdemir") if s["tur"] == "ortak"]
        self.assertIn("istoc-cozum-05", ozdemir)
        self.assertEqual([s["kimlik"] for s in self.ara("sahip", "OZDEMIR") if s["tur"] == "ortak"], ozdemir)

    def test_ortak_ve_ag_lideri_ortak_ve_karar_arayamaz(self):
        for rol in SAHA:
            self.assertEqual(self.ara(rol, "zeynep"), [], rol)
            self.assertEqual(self.ara(rol, "K-0004"), [], rol)
            self.assertEqual(self.ara(rol, "istoc-cozum-01"), [], rol)
            self.assertTrue(all(s["tur"] in ("musteri", "odeme") for s in self.ara(rol, "20")), rol)

    def test_iki_ortak_birbirinin_musterisini_ve_odemesini_bulamaz(self):
        ROLLER["baska-ortak"] = BASKA_ORTAK
        try:
            # IST-0001 müşterisini istoc-cozum-01 kapattı. OT-2026-10-0001 talebi de onundur.
            self.assertEqual([s["kimlik"] for s in self.ara("baska-ortak", "IST-0001")], ["IST-0001"])
            self.assertEqual([s["kimlik"] for s in self.ara("baska-ortak", "OT-2026-10-0001")], ["OT-2026-10-0001"])
            self.assertEqual(self.ara("ortak", "IST-0001"), [])
            self.assertEqual(self.ara("ortak", "Arslan Elektrik"), [])
            self.assertEqual(self.ara("ortak", "OT-2026-10-0001"), [])
            # OT-2026-10-0005 talebi istoc-cozum-05 ortağınındır.
            kendi = self.ara("ortak", "OT-2026-10-0005")
            self.assertEqual([[s["kimlik"], s["baslik"], s["adres"]] for s in kendi], [["OT-2026-10-0005", "Ekim 2026 ödemesi", "/odemeler"]])
            self.assertEqual(self.ara("baska-ortak", "OT-2026-10-0005"), [])
            self.assertEqual(self.ara("ag-lideri", "OT-2026-10-0005"), [])
        finally:
            del ROLLER["baska-ortak"]

    def test_baska_projenin_kaydi_bulunmaz(self):
        for rol in ROLLER:
            self.assertEqual(self.ara(rol, "segika"), [], rol)


class TestGeriBildirim(KuralliTest):
    def bildirim(self, rol: str, mesaj: str) -> dict | None:
        frappe.set_user(ROLLER[rol])
        return geri_bildirim.gecerli_bildirim(baglam_al(), mesaj)

    def test_her_rol_geri_bildirim_gonderir(self):
        for rol in ROLLER:
            govde = self.tamam(rol, "POST", "asistan/geri-bildirim", {"mesaj": f"calisma-{rol}", "deger": "iyi"}, durum=202)
            self.assertEqual(list(govde), ["kod"])
            self.assertRegex(govde["kod"], r"^GB-\d+$")
            self.assertEqual(self.bildirim(rol, f"calisma-{rol}"), {"mesaj": f"calisma-{rol}", "deger": "iyi"})

    def test_eksik_ya_da_yanlis_govde_400_alir(self):
        govdeler = (
            None,
            [],
            {},
            {"mesaj": "calisma-1"},
            {"deger": "iyi"},
            {"mesaj": "   ", "deger": "iyi"},
            {"mesaj": "calisma-1", "deger": "belki"},
            {"mesaj": 12, "deger": "iyi"},
        )
        frappe.set_user("Administrator")
        once = frappe.db.count("SP Denetim Kaydi", {"islem": geri_bildirim.ISLEM})
        for govde in govdeler:
            yanit = self.hata("ortak", "POST", "asistan/geri-bildirim", 400, "geri-bildirim-gecersiz", govde)
            self.assertEqual(yanit["mesaj"], "Geri bildirimde cevap ve değer olmalı.")
        frappe.set_user("Administrator")
        self.assertEqual(frappe.db.count("SP Denetim Kaydi", {"islem": geri_bildirim.ISLEM}), once)

    def test_neden_kirpilir_ve_280_harfte_kesilir(self):
        self.tamam("ortak", "POST", "asistan/geri-bildirim", {"mesaj": " c-1 ", "deger": "kotu", "neden": "  " + "a" * 300}, durum=202)
        self.assertEqual(self.bildirim("ortak", "c-1"), {"mesaj": "c-1", "deger": "kotu", "neden": "a" * 280})
        # Boş neden kayda girmez.
        self.tamam("ortak", "POST", "asistan/geri-bildirim", {"mesaj": "c-2", "deger": "iyi", "neden": "   "}, durum=202)
        self.assertEqual(self.bildirim("ortak", "c-2"), {"mesaj": "c-2", "deger": "iyi"})

    def test_ayni_cevaba_ikinci_bildirim_oncekinin_yerine_gecer(self):
        ilk = self.tamam("sahip", "POST", "asistan/geri-bildirim", {"mesaj": "calisma-9", "deger": "iyi"}, durum=202)
        ikinci = self.tamam(
            "sahip", "POST", "asistan/geri-bildirim", {"mesaj": "calisma-9", "deger": "kotu", "neden": "Tutar yanlış."}, durum=202
        )
        self.assertNotEqual(ilk["kod"], ikinci["kod"])
        self.assertEqual(self.bildirim("sahip", "calisma-9"), {"mesaj": "calisma-9", "deger": "kotu", "neden": "Tutar yanlış."})
        # Önceki satır silinmez. Denetim kaydı yalnız eklenir.
        frappe.set_user("Administrator")
        satirlar = frappe.get_all(
            "SP Denetim Kaydi",
            filters={"islem": geri_bildirim.ISLEM, "belge_adi": "calisma-9", "kullanici": SAHIP},
            fields=["name", "rol", "proje", "ozet"],
            order_by="name asc",
        )
        self.assertEqual(len(satirlar), 2)
        self.assertEqual([satirlar[0].rol, satirlar[0].proje], ["sahip", "istoc"])
        self.assertEqual(ikinci["kod"], "GB-" + satirlar[1].name.split("-", 1)[1])
        belge = frappe.get_doc("SP Denetim Kaydi", satirlar[0].name)
        belge.ozet = "değişti"
        self.assertRaises(frappe.ValidationError, belge.save)
        frappe.clear_messages()

    def test_bir_kullanicinin_bildirimi_baskasinin_bildirimini_degistirmez(self):
        self.tamam("ortak", "POST", "asistan/geri-bildirim", {"mesaj": "calisma-5", "deger": "iyi"}, durum=202)
        self.tamam("ag-lideri", "POST", "asistan/geri-bildirim", {"mesaj": "calisma-5", "deger": "kotu"}, durum=202)
        self.assertEqual(self.bildirim("ortak", "calisma-5")["deger"], "iyi")
        self.assertEqual(self.bildirim("ag-lideri", "calisma-5")["deger"], "kotu")
        self.assertIsNone(self.bildirim("sahip", "calisma-5"))

    def test_cevap_kodu_en_cok_140_harftir(self):
        # Denetim kaydı silinemez. Bu yüzden sınırsız metin kabul edilmez.
        tam = "m-" + "x" * 138
        self.tamam("ortak", "POST", "asistan/geri-bildirim", {"mesaj": tam, "deger": "iyi"}, durum=202)
        self.assertEqual(self.bildirim("ortak", tam), {"mesaj": tam, "deger": "iyi"})
        frappe.set_user("Administrator")
        once = frappe.db.count("SP Denetim Kaydi", {"islem": geri_bildirim.ISLEM})
        for uzun in (tam + "y", "x" * 5000):
            self.hata("ortak", "POST", "asistan/geri-bildirim", 400, "geri-bildirim-gecersiz", {"mesaj": uzun, "deger": "iyi"})
        frappe.set_user("Administrator")
        self.assertEqual(frappe.db.count("SP Denetim Kaydi", {"islem": geri_bildirim.ISLEM}), once)

class TestSuzgec(KuralliTest):
    YONETIM_EKRANLARI = ("yonetim-ortaklar", "yonetim-odemeler", "yonetim-senaryolar")

    def coz(self, rol: str, ekran: str, cumle: str) -> dict:
        govde = self.tamam(rol, "POST", "suzgec/cozumle", {"ekran": ekran, "cumle": cumle})
        self.assertEqual(list(govde), ["ekran", "arama", "parcalar", "aciklama", "anlasilmayan", "uretim"])
        self.assertEqual([govde["ekran"], govde["uretim"]], [ekran, "kural"])
        return govde

    def test_yonetim_ekibi_cumleyi_suzgece_cevirir(self):
        for rol in YONETIM:
            c = self.coz(rol, "yonetim-ortaklar", "Geçen ay pasif olan çözüm ortakları")
            self.assertEqual(c["arama"], {"durum": "pasif", "tur": "cozum-ortagi"}, rol)
            self.assertEqual(c["anlasilmayan"], ["Geçen ay"], rol)
            self.assertEqual(c["aciklama"], "Durumu pasif olan, türü çözüm ortağı olan ortaklar gösteriliyor.", rol)
            c = self.coz(rol, "yonetim-odemeler", "Geçen ay faturası gelmeyen talepler")
            self.assertEqual(c["arama"], {"ay": "2026-10", "belge": "bekleniyor"}, rol)
            self.assertEqual(self.coz(rol, "yonetim-senaryolar", "bugün hava güzel")["arama"], {}, rol)

    def test_yonetim_ekranlari_ortaga_ve_ag_liderine_kapalidir(self):
        for rol in SAHA:
            for ekran in self.YONETIM_EKRANLARI:
                self.hata(rol, "POST", "suzgec/cozumle", 403, "yetki-yok", {"ekran": ekran, "cumle": "pasif"})
                self.hata(rol, "GET", "suzgec/oneriler", 403, "yetki-yok", sorgu={"ekran": ekran})

    def test_musteriler_ekranini_her_rol_kullanir(self):
        for rol in ROLLER:
            c = self.coz(rol, "musteriler", 'Adında "Arslan" geçen ayrılan müşteriler')
            self.assertEqual(c["arama"], {"durum": "ayrildi", "ara": "Arslan"}, rol)
            oneriler = self.tamam(rol, "GET", "suzgec/oneriler", sorgu={"ekran": "musteriler"})
            self.assertEqual(
                oneriler,
                {"ekran": "musteriler", "oneriler": [{"cumle": c} for c in ("Aktif müşteriler", "Ayrılan müşteriler", "İade edilen müşteriler")]},
                rol,
            )

    def test_gecersiz_ekran_ve_cumle_400_alir(self):
        mesaj = 'Ekranın kimliğini yazın. Örneğin "yonetim-ortaklar" yazın.'
        for rol in ("sahip", "ortak"):
            for govde in (None, {}, [], {"ekran": "yok", "cumle": "aktif"}, {"cumle": "aktif"}):
                self.assertEqual(self.hata(rol, "POST", "suzgec/cozumle", 400, "ekran-gecersiz", govde)["mesaj"], mesaj)
            for sorgu in (None, {"ekran": ""}, {"ekran": "yok"}):
                self.assertEqual(self.hata(rol, "GET", "suzgec/oneriler", 400, "ekran-gecersiz", sorgu=sorgu)["mesaj"], mesaj)
            for cumle in (None, "", "  ", "a" * 201, 7):
                yanit = self.hata(rol, "POST", "suzgec/cozumle", 400, "cumle-gecersiz", {"ekran": "musteriler", "cumle": cumle})
                self.assertEqual(yanit["mesaj"], "En fazla 200 harflik bir cümle yazın.")

    def test_oneriler_kural_deposundaki_turlerden_ve_projenin_ortaklarindan_gelir(self):
        oneriler = [o["cumle"] for o in self.tamam("operasyon", "GET", "suzgec/oneriler", sorgu={"ekran": "yonetim-ortaklar"})["oneriler"]]
        self.assertEqual(
            oneriler,
            ["Çözüm ortağı olan pasif ortaklar", "Kadrolu uzman olan etkin ortaklar", 'Adında "Zeynep" geçen ortaklar', "Etkin olmayan ortaklar"],
        )
        # Sunucu kendi önerdiği her cümleyi çözer.
        for cumle in oneriler:
            c = self.coz("operasyon", "yonetim-ortaklar", cumle)
            self.assertTrue(c["arama"], cumle)
            self.assertEqual(c["anlasilmayan"], [], cumle)


ACIKLAMA_ALANLARI = ["nesne", "kimlik", "ozet_cumlesi", "iz", "kaynaklar", "veri_zamani", "uretim"]
RAPOR_ALANLARI = ["nesne", "kimlik", "baslik", "ozet_cumlesi", "grafik", "tablo", "neden_sonuc", "kaynaklar", "uretim", "veri_zamani"]
# Açıklama türü -> örnek kimlik. Yönetim ekibi hepsini açar. `True` olanlar ortağa ve ağ liderine kapalıdır (403).
ACIKLAMALAR = {
    "hakedis-satiri": ("HS-001386", False),
    "hakedis-ayi": ("2026-11", False),
    "seviye": ("istoc-cozum-05-2026-11", False),
    "odeme": ("OT-2026-10-0005", False),
    "odeme-talebi": ("OT-2026-10-0005", True),
    "karlilik-satiri": ("toplam", True),
    "ay-kapanisi": ("2026-10", True),
    "karar": ("K-0004", True),
    "vergi-profili": ("fatura", False),
    "belge-eslesmesi": ("BL-2026-10-0005", False),
    "huni-adimi": ("kayit", False),
    "ag-payi": ("istoc-cozum-05", False),
    "ortak": ("istoc-cozum-05", True),
    "musteri": ("IST-0036", False),
    "senaryo": ("S-0001", True),
}
# Rapor türü -> örnek kimlik. `True` olanlar ortağa ve ağ liderine kapalıdır (403).
RAPORLAR = {
    "hakedis-ayi": ("2026-11", False),
    "hakedis-satiri": ("HS-001386", False),
    "hakedis-aylari": ("son-12-ay", False),
    "seviye": ("istoc-cozum-05-2026-11", False),
    "musteri": ("IST-0036", False),
    "odeme": ("OT-2026-10-0005", False),
    "odeme-talebi": ("OT-2026-10-0005", True),
    "ortak": ("istoc-cozum-05", True),
    "ag-payi": ("istoc-cozum-05", False),
    "ay-kapanisi": ("2026-10", True),
    "karlilik-satiri": ("toplam", True),
    "karar": ("K-0004", True),
    "senaryo": ("S-0001", True),
    "ortak-turu": ("cozum-ortagi", True),
    "kural-surumu": ("cozum-ortagi-1", True),
    "tur-matrisi": ("hepsi", True),
    "vergi-profili": ("fatura", False),
    "belge-eslesmesi": ("BL-2026-10-0005", False),
    "huni-adimi": ("kayit", False),
}
# Ortak rolündeki kullanıcı istoc-cozum-05 kodludur. Bu kayıtlar başka ortaklarındır.
BASKASININ_KAYITLARI = (
    ("hakedis-satiri", "HS-000121"),
    ("odeme", "OT-2026-09-0002"),
    ("odeme", "OT-2026-10-0001"),
    ("musteri", "IST-0001"),
    ("musteri", "IST-0002"),
    ("belge-eslesmesi", "BL-2026-10-0001"),
    ("seviye", "istoc-cozum-01-2026-10"),
    ("ag-payi", "istoc-cozum-01"),
    ("ag-payi", "istoc-cozum-03"),
)


class TestAciklama(KuralliTest):
    def acikla(self, rol: str, nesne: str, kimlik: str, ortak: str | None = None) -> dict:
        govde = self.tamam(rol, "GET", f"aciklama/{nesne}/{kimlik}", sorgu={"ortak": ortak} if ortak else None)
        self.assertEqual(list(govde), ACIKLAMA_ALANLARI, f"{rol} {nesne}")
        self.assertEqual([govde["nesne"], govde["uretim"], govde["veri_zamani"]], [nesne, "kural", "2026-11-18"])
        self.assertTrue(govde["ozet_cumlesi"])
        self.assertEqual([a["sira"] for a in govde["iz"]], list(range(1, len(govde["iz"]) + 1)))
        for adim in govde["iz"]:
            self.assertEqual(list(adim), ["sira", "blok", "kural_surumu", "girdi", "sonuc", "aciklama"])
        for kaynak in govde["kaynaklar"]:
            self.assertEqual(list(kaynak), ["tur", "kimlik", "surum", "baslik", "adres"])
        return govde

    def test_yonetim_ekibi_her_turu_aciklar(self):
        for nesne, (kimlik, _) in ACIKLAMALAR.items():
            for rol in YONETIM:
                self.acikla(rol, nesne, kimlik)

    def test_yonetim_turleri_ortaga_ve_ag_liderine_403_doner(self):
        for nesne, (kimlik, yalniz_yonetim) in ACIKLAMALAR.items():
            if not yalniz_yonetim:
                continue
            for rol in SAHA:
                self.hata(rol, "GET", f"aciklama/{nesne}/{kimlik}", 403, "yetki-yok")
                self.hata(rol, "GET", f"aciklama/{nesne}/yok", 403, "yetki-yok")

    def test_ortak_kendi_kayitlarini_aciklar(self):
        ay = self.acikla("ortak", "hakedis-ayi", "2026-11")
        self.assertEqual(ay["ozet_cumlesi"], "Kasım 2026 ayında 55.171,75 ₺ hakediş kazandınız.")
        self.assertEqual([a["blok"] for a in ay["iz"]], ["olay", "kota", "satirlar", "geri-alma", "sonuc"])
        self.assertEqual([k["adres"] for k in ay["kaynaklar"]], [None, "/hakedis/2026-11"])
        satir = self.acikla("ortak", "hakedis-satiri", "HS-001386")
        self.assertEqual(satir["ozet_cumlesi"], "22.068,69 ₺ × %5 = 1.103,43 ₺ hakediş kazandınız.")
        self.assertEqual(self.acikla("ortak", "seviye", "2026-11")["ozet_cumlesi"], "Kasım 2026 ayında 4. seviyedesiniz. Oranınız %30.")
        odeme = self.acikla("ortak", "odeme", "OT-2026-10-0005")
        self.assertEqual(odeme["iz"][0]["aciklama"], "Ekim 2026 ayında 72.826,70 ₺ hakediş kazandınız.")
        self.assertEqual(odeme["kaynaklar"][0]["adres"], "/odemeler")
        self.assertEqual(self.acikla("ortak", "musteri", "IST-0036")["ozet_cumlesi"], "Müşteri bugüne kadar 308.961,66 ₺ ödedi.")
        for nesne, kimlik in (("vergi-profili", "fatura"), ("belge-eslesmesi", "BL-2026-10-0005"), ("huni-adimi", "kayit"), ("ag-payi", "istoc-cozum-05")):
            self.acikla("ortak", nesne, kimlik)

    def test_ortak_baska_ortagin_kaydini_aciklayamaz(self):
        for nesne, kimlik in BASKASININ_KAYITLARI:
            self.hata("ortak", "GET", f"aciklama/{nesne}/{kimlik}", 404, "kayit-yok")
        # Aynı kayıtları kendi sahibi ya da yönetim ekibi açar. Yani 404 kaydın yokluğundan değildir.
        for nesne, kimlik in BASKASININ_KAYITLARI:
            self.acikla("sahip", nesne, kimlik)
        ROLLER["baska-ortak"] = BASKA_ORTAK
        try:
            self.acikla("baska-ortak", "odeme", "OT-2026-10-0001")
            self.acikla("baska-ortak", "musteri", "IST-0001")
            for nesne, kimlik in (("hakedis-satiri", "HS-001386"), ("odeme", "OT-2026-10-0005"), ("musteri", "IST-0036"), ("belge-eslesmesi", "BL-2026-10-0005")):
                self.hata("baska-ortak", "GET", f"aciklama/{nesne}/{kimlik}", 404, "kayit-yok")
                self.hata("ag-lideri", "GET", f"aciklama/{nesne}/{kimlik}", 404, "kayit-yok")
        finally:
            del ROLLER["baska-ortak"]

    def test_ortagin_ortak_suzgeci_yok_sayilir(self):
        kendi = self.acikla("ortak", "hakedis-ayi", "2026-11")
        self.assertEqual(self.acikla("ortak", "hakedis-ayi", "2026-11", "istoc-cozum-01"), kendi)
        self.assertEqual(self.acikla("ortak", "hakedis-ayi", "istoc-cozum-01-2026-11"), kendi)
        self.hata("ortak", "GET", "aciklama/seviye/2026-10", 404, "kayit-yok", sorgu={"ortak": "istoc-cozum-01"})
        # Yönetim ekibi aynı süzgeçle o ortağın ayını alır.
        suzgecli = self.acikla("muhasebe", "hakedis-ayi", "2026-11", "istoc-cozum-05")
        self.assertEqual(suzgecli["ozet_cumlesi"], "Seda Özdemir Kasım 2026 ayında 55.171,75 ₺ hakediş kazandı.")
        self.assertEqual(suzgecli["kaynaklar"][1]["adres"], "/hakedis/2026-11?ortak=istoc-cozum-05")

    def test_baska_projenin_kaydi_ve_olmayan_tur_404_doner(self):
        for rol in ROLLER:
            for nesne in ("yok", "kapanis-adimi", "profil"):
                self.hata(rol, "GET", f"aciklama/{nesne}/2026-10", 404, "kayit-yok")
        for nesne, kimlik in (("ortak", "segika-cozum-01"), ("ag-payi", "segika-cozum-01"), ("senaryo", "S-0002"), ("hakedis-ayi", "abc"), ("ay-kapanisi", "2023-01")):
            self.hata("sahip", "GET", f"aciklama/{nesne}/{kimlik}", 404, "kayit-yok")

    def test_kapanis_ilerleyince_aciklama_guncel_durumu_soyler(self):
        once = self.acikla("sahip", "ay-kapanisi", "2026-10")
        self.assertIn("Kapanış şu an “Açık” durumunda.", [a["aciklama"] for a in once["iz"]])
        self.hata("sahip", "GET", "aciklama/karar/K-0001", 404, "kayit-yok")
        durum, _, _ = self.cagir("sahip", "POST", "ay-kapanisi/2026-10/baslat", {})
        self.assertEqual(durum, 200)
        sonra = self.acikla("muhasebe", "ay-kapanisi", "2026-10")
        self.assertIn("Kapanış şu an “Ön kapanış” durumunda.", [a["aciklama"] for a in sonra["iz"]])
        odeme = self.acikla("ortak", "odeme", "OT-2026-10-0005")
        self.assertEqual(odeme["iz"][1]["aciklama"], "Ekim 2026 ay kapanışı “Ön kapanış” durumunda.")


class TestRapor(KuralliTest):
    def rapor(self, rol: str, nesne: str, kimlik: str, ortak: str | None = None) -> dict:
        govde = self.tamam(rol, "GET", f"rapor/{nesne}/{kimlik}", sorgu={"ortak": ortak} if ortak else None)
        self.assertEqual(list(govde), RAPOR_ALANLARI, f"{rol} {nesne}")
        self.assertEqual([govde["nesne"], govde["uretim"], govde["veri_zamani"]], [nesne, "kural", "2026-11-18"])
        self.assertTrue(govde["baslik"] and govde["ozet_cumlesi"], f"{rol} {nesne}")
        grafik = govde["grafik"]
        self.assertEqual(list(grafik), ["tur", "ozet", "etiketler", "seriler", "birim"])
        self.assertIn(grafik["tur"], ("cubuk", "cizgi", "halka"))
        self.assertIn(grafik["birim"], ("tl", "adet", "yuzde"))
        for seri in grafik["seriler"]:
            self.assertEqual(len(seri["degerler"]), len(grafik["etiketler"]), f"{rol} {nesne}")
        anahtarlar = [s["anahtar"] for s in govde["tablo"]["sutunlar"]]
        for sutun in govde["tablo"]["sutunlar"]:
            self.assertIn(sutun["tur"], ("metin", "tutar", "yuzde", "tarih", "ay"))
        for satir in govde["tablo"]["satirlar"]:
            self.assertTrue(set(satir) <= set(anahtarlar), f"{rol} {nesne}")
        for cift in govde["neden_sonuc"]:
            self.assertTrue(cift["neden"] and cift["sonuc"], f"{rol} {nesne}")
        for kaynak in govde["kaynaklar"]:
            self.assertEqual(list(kaynak), ["tur", "kimlik", "surum", "baslik", "adres"])
        return govde

    def test_yonetim_ekibi_her_turun_raporunu_alir(self):
        for nesne, (kimlik, _) in RAPORLAR.items():
            for rol in YONETIM:
                self.rapor(rol, nesne, kimlik)

    def test_yonetim_raporlari_ortaga_ve_ag_liderine_403_doner(self):
        for nesne, (kimlik, yalniz_yonetim) in RAPORLAR.items():
            if not yalniz_yonetim:
                continue
            for rol in SAHA:
                self.hata(rol, "GET", f"rapor/{nesne}/{kimlik}", 403, "yetki-yok")

    def test_ortak_kendi_raporlarini_alir(self):
        ay = self.rapor("ortak", "hakedis-ayi", "2026-11")
        self.assertIn("55.171,75 ₺", ay["ozet_cumlesi"])
        self.assertEqual(ay["grafik"]["birim"], "tl")
        for nesne, kimlik in (
            ("hakedis-satiri", "HS-001386"),
            ("hakedis-aylari", "son-12-ay"),
            ("seviye", "2026-11"),
            ("musteri", "IST-0036"),
            ("odeme", "OT-2026-10-0005"),
            ("ag-payi", "istoc-cozum-05"),
            ("profil", "ben"),
            ("vergi-profili", "fatura"),
            ("belge-eslesmesi", "BL-2026-10-0005"),
        ):
            self.rapor("ortak", nesne, kimlik)

    def test_ortak_baska_ortagin_raporunu_alamaz(self):
        for nesne, kimlik in BASKASININ_KAYITLARI:
            self.hata("ortak", "GET", f"rapor/{nesne}/{kimlik}", 404, "kayit-yok")
        for nesne, kimlik in BASKASININ_KAYITLARI:
            self.rapor("sahip", nesne, kimlik)
        ROLLER["baska-ortak"] = BASKA_ORTAK
        try:
            self.rapor("baska-ortak", "odeme", "OT-2026-10-0001")
            for nesne, kimlik in (("hakedis-satiri", "HS-001386"), ("odeme", "OT-2026-10-0005"), ("musteri", "IST-0036"), ("belge-eslesmesi", "BL-2026-10-0005")):
                self.hata("baska-ortak", "GET", f"rapor/{nesne}/{kimlik}", 404, "kayit-yok")
                self.hata("ag-lideri", "GET", f"rapor/{nesne}/{kimlik}", 404, "kayit-yok")
        finally:
            del ROLLER["baska-ortak"]

    def test_ortagin_ortak_suzgeci_yok_sayilir(self):
        kendi = self.rapor("ortak", "hakedis-ayi", "2026-11")
        self.assertEqual(self.rapor("ortak", "hakedis-ayi", "2026-11", "istoc-cozum-01"), kendi)
        suzgecli = self.rapor("sahip", "hakedis-ayi", "2026-11", "istoc-cozum-05")
        self.assertIn("Seda Özdemir", suzgecli["ozet_cumlesi"])
        self.assertNotIn("Seda Özdemir", self.rapor("sahip", "hakedis-ayi", "2026-11")["ozet_cumlesi"])

    def test_raporu_olmayan_tur_ve_baska_projenin_kaydi_404_doner(self):
        for rol in ROLLER:
            for nesne in ("yok", "kapanis-adimi"):
                self.hata(rol, "GET", f"rapor/{nesne}/2026-10", 404, "kayit-yok")
        for nesne, kimlik in (("ortak", "segika-cozum-01"), ("senaryo", "S-0002"), ("hakedis-ayi", "abc"), ("kural-surumu", "x"), ("ortak-turu", "yok")):
            self.hata("sahip", "GET", f"rapor/{nesne}/{kimlik}", 404, "kayit-yok")
