"""CRM aramasının ve son bakılan kayıtların testleri.

Kabul cümlesi: Kullanıcı adı, telefonu, e-postayı ya da kayıt kodunu yazar ve kaydı bulur. Tam eşleşme en üsttedir.
Sonuçlar türe göre ayrılır ve 30 kayıttan sonrası da gelir. Son bakılan kayıtlar yalnız kullanıcının ve projenindir.
"""

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm import arama, sayfalama
from sales_partner_core.crm.test_ayar_yalitimi import AyarYalitimTesti
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, ORTAK, SAHIP

LISTELER = {"aday": ("crm/adaylar", "adaylar"), "firsat": ("crm/firsatlar", "firsatlar"), "kisi": ("crm/kisiler", "kisiler"), "kurum": ("crm/kurumlar", "kurumlar")}


class AramaTesti(AyarYalitimTesti):
    def ara(self, kullanici: str, q: str, **sorgu) -> dict:
        return self.al(kullanici, "crm/ara", {"q": q, **sorgu})

    def kodlar(self, kullanici: str, q: str, **sorgu) -> list:
        return [s["kod"] for s in self.ara(kullanici, q, **sorgu)["sonuclar"]]

    def liste(self, kullanici: str, tur: str, **sorgu) -> list[dict]:
        yol, alan = LISTELER[tur]
        return self.al(kullanici, yol, sorgu)[alan]


class TestArama(AramaTesti):
    def test_listede_bulunan_kayit_aramada_da_bulunur(self):
        for kullanici in (SAHIP, MUHASEBE, LIDER, ORTAK):
            for q in ("akın", "KILIÇ", "ornek.test", "0003", "istanbul"):
                sonuc = self.ara(kullanici, q)
                sayilar = {t["tur"]: t["sayi"] for t in sonuc["turler"]}
                self.assertEqual(list(sayilar), list(arama.TURLER))
                self.assertEqual(sonuc["toplam"], sum(sayilar.values()))
                for tur in LISTELER:
                    beklenen = sorted(k["kod"] for k in self.liste(kullanici, tur, ara=q))
                    self.assertEqual(sorted(self.kodlar(kullanici, q, tur=tur)), beklenen, f"{kullanici} {tur} {q}")
                    self.assertEqual(sayilar[tur], len(beklenen))

    def test_telefon_bosluktan_ve_ulke_kodundan_etkilenmez(self):
        aday = next(a for a in self.liste(ORTAK, "aday") if a["telefon"])
        r = sayfalama.telefon_rakamlari(aday["telefon"])
        for q in (r, f"0{r}", f"+90 ({r[:3]}) {r[3:6]}-{r[6:]}", f"0090 {r}", f"{r[:3]} {r[3:6]}"):
            self.assertIn(aday["kod"], self.kodlar(ORTAK, q), q)
        self.assertEqual(self.kodlar(ORTAK, f"0 {r[:3]} {r[3:6]} {r[6:]}")[0], aday["kod"])

    def test_tam_eslesme_en_ustte_gelir(self):
        """Kurum türü sırada sondadır. Adı tam yazılan kurum yine ilk satırdır."""
        kurum = next(k for k in self.liste(SAHIP, "kurum") if len(self.kodlar(SAHIP, k["ad"])) > 1)
        self.assertEqual(self.kodlar(SAHIP, kurum["ad"].lower().replace("i̇", "i"))[0], kurum["kod"])
        kisi = next(k for k in self.liste(SAHIP, "kisi") if k["eposta"])
        self.assertEqual(self.kodlar(SAHIP, kisi["eposta"])[0:1], [self.ilk_tam(kisi["eposta"])])
        self.assertEqual(self.kodlar(SAHIP, "KSI-0001"), ["KSI-0001"])
        self.assertEqual(self.kodlar(SAHIP, "ksi-0001"), ["KSI-0001"])

    def ilk_tam(self, eposta: str) -> str:
        """Aynı adres adayda da olabilir. Tür sırasında önce gelen beklenir."""
        for tur in ("aday", "kisi"):
            kod = next((k["kod"] for k in self.liste(SAHIP, tur) if k["eposta"] == eposta), None)
            if kod:
                return kod
        raise AssertionError(eposta)

    def test_otuzdan_sonraki_sonuclar_da_gelir(self):
        ilk = frappe.get_doc("CRM Lead", {"sp_kod": self.liste(ORTAK, "aday")[0]["kod"]})
        frappe.set_user("Administrator")
        for no in range(65):
            kopya = frappe.copy_doc(ilk)
            kopya.update({"sp_kod": f"ADY-9{no:03d}", "first_name": "Zeynepsu", "lead_name": f"Zeynepsu {no:03d}", "email": None, "mobile_no": None})
            kopya.name = f"ARAMA-DENEME-{no:03d}"
            kopya.db_insert()
        sayfalar = [self.ara(ORTAK, "zeynepsu", **({"sayfa": str(no)} if no else {})) for no in (None, 2, 3, 4)]
        self.assertEqual([len(s["sonuclar"]) for s in sayfalar], [30, 30, 5, 0])
        self.assertEqual({s["toplam"] for s in sayfalar}, {65})
        self.assertEqual(len({k["kod"] for s in sayfalar for k in s["sonuclar"]}), 65)
        self.assertEqual(self.ara(ORTAK, "zeynepsu", tur="kisi")["toplam"], 0)
        self.assertEqual(self.ara(ORTAK, "zeynepsu", tur="kisi")["turler"][0], {"tur": "aday", "sayi": 65})

    def test_otuz_bes_akin_adayi_varken_akin_mobilya_kurumu_bulunur_ve_ayni_adlilarin_sorumlusu_yazar(self):
        ilk = frappe.get_doc("CRM Lead", {"sp_kod": self.liste(ORTAK, "aday")[0]["kod"]})
        frappe.set_user("Administrator")
        for no in range(35):
            kopya = frappe.copy_doc(ilk)
            kopya.update({"sp_kod": f"ADY-8{no:03d}", "first_name": "Selin Akın", "lead_name": "Selin Akın", "organization": f"Dükkân {no}", "email": None, "mobile_no": None})
            kopya.name = f"AKIN-DENEME-{no:03d}"
            kopya.db_insert()
        self.assertEqual(self.ara(ORTAK, "akın mobilya")["sonuclar"][0]["kod"], "KRM-0001")
        # Kısa aramada kurum ilk sayfada değildir. Kendi sekmesinde ve sonraki sayfada bulunur.
        self.assertIn("KRM-0001", self.kodlar(ORTAK, "akın", tur="kurum"))
        self.assertIn("KRM-0001", self.kodlar(ORTAK, "akın", sayfa="2"))
        satirlar = self.ara(ORTAK, "akın", tur="aday")["sonuclar"]
        self.assertEqual(len({s["aciklama"] for s in satirlar}), len(satirlar))
        sorumlu = self.al(ORTAK, f"crm/adaylar/{satirlar[0]['kod']}")["aday"]["sahip_adi"]
        for satir in satirlar:
            self.assertIn("Dükkân", satir["aciklama"])
            self.assertTrue(satir["aciklama"].endswith(f"sorumlusu {sorumlu}"), satir["aciklama"])
        # Adı tek olan kayıtta sorumlu yazmaz.
        self.assertNotIn("sorumlusu", self.ara(ORTAK, "KRM-0001")["sonuclar"][0]["aciklama"])

    def test_gecersiz_istek_ve_oturumsuz_kullanici(self):
        for sorgu, kod in (({"q": "a"}, "arama-kisa"), ({"q": "akın", "tur": "gorev"}, "tur-gecersiz"), ({"q": "akın", "sayfa": "0"}, "sayfa-gecersiz")):
            durum, govde = self.istek(ORTAK, "GET", "crm/ara", sorgu=sorgu)
            self.assertEqual([durum, govde["kod"]], [400, kod])
        self.assertEqual(self.istek("Guest", "GET", "crm/ara", sorgu={"q": "akın"})[0], 401)
        self.assertEqual(self.istek("Guest", "GET", "crm/son-bakilanlar")[0], 401)

    def test_sorgu_sayisi_kayit_sayisina_bagli_degildir(self):
        def say(q):
            sayac = []
            asil = frappe.db.sql
            frappe.db.sql = lambda *a, **k: (sayac.append(1), asil(*a, **k))[1]
            try:
                self.ara(SAHIP, q)
            finally:
                frappe.db.sql = asil
            return len(sayac)

        say("akın")
        self.assertLessEqual(say("ornek.test"), say("KSI-0001") + 12)


class TestSonBakilanlar(AramaTesti):
    def bak(self, kullanici: str, tur: str, kod: str):
        return self.istek(kullanici, "POST", "crm/son-bakilanlar", {"kayit_turu": tur, "kayit_kodu": kod})

    def son(self, kullanici: str) -> list:
        return [k["kod"] for k in self.al(kullanici, "crm/son-bakilanlar")["kayitlar"]]

    def setUp(self):
        super().setUp()
        frappe.db.delete(arama.SON_BAKILAN)

    def test_son_acilan_en_usttedir_ve_ayni_kayit_bir_kez_yazar(self):
        self.assertEqual(self.son(ORTAK), [])
        for tur, kod in (("aday", "ADY-0001"), ("firsat", "FRS-0001"), ("teklif", "TKL-0001"), ("kisi", "KSI-0001"), ("kurum", "KRM-0001"), ("aday", "ADY-0001")):
            self.assertEqual(self.bak(ORTAK, tur, kod)[0], 200, kod)
        self.assertEqual(self.son(ORTAK), ["ADY-0001", "KRM-0001", "KSI-0001", "TKL-0001", "FRS-0001"])
        satir = self.al(ORTAK, "crm/son-bakilanlar")["kayitlar"][0]
        self.assertEqual(satir, next(s for s in self.ara(ORTAK, "ADY-0001")["sonuclar"] if s["kod"] == "ADY-0001"))
        # Muhasebe kayıt değiştiremez ama kendi listesi vardır.
        self.assertEqual(self.bak(MUHASEBE, "aday", "ADY-0002")[0], 200)
        self.assertEqual([self.son(MUHASEBE), self.son(SAHIP)], [["ADY-0002"], []])

    def test_gorunmeyen_ve_silinen_kayit_listede_yoktur(self):
        self.bak(SAHIP, "aday", "ADY-0008")
        self.bak(SAHIP, "aday", "ADY-0001")
        self.assertEqual(self.bak(ORTAK, "aday", "ADY-0008")[0], 404)
        self.assertEqual(self.bak(ORTAK, "aday", "ADY-0999")[0], 404)
        self.bak(ORTAK, "aday", "ADY-0001")
        self.assertEqual(self.son(ORTAK), ["ADY-0001"])
        # Kayıt başka temsilciye geçince eski temsilcinin listesinden çıkar.
        frappe.db.set_value("CRM Lead", {"sp_kod": "ADY-0001"}, "lead_owner", SAHIP)
        self.assertEqual(self.son(ORTAK), [])
        frappe.db.delete("CRM Lead", {"sp_kod": "ADY-0008"})
        self.assertEqual(self.son(SAHIP), ["ADY-0001"])

    def test_liste_projenindir(self):
        kod = self.ekle(self.ortak2, "crm/adaylar", {"alanlar": {"ad": "Segikagizli Kişi", "kurum_adi": "Segikagizli", "telefon": "+90 555 777 88 99", "kaynak": "fuar"}})["aday"]["kod"]
        self.assertEqual(self.bak(self.sahip2, "aday", kod)[0], 200)
        self.assertEqual(self.bak(SAHIP, "aday", kod)[0], 404)
        self.assertEqual(self.bak(self.sahip2, "aday", "ADY-0001")[0], 404)
        self.assertEqual([self.son(self.sahip2), self.son(SAHIP)], [[kod], []])
        satirlar = frappe.get_all(arama.SON_BAKILAN, fields=["kullanici", "proje"])
        self.assertEqual([(s.kullanici, s.proje) for s in satirlar], [(self.sahip2, "segika")])

    def test_gecersiz_girdi_400_alir_ve_liste_sinirli_kalir(self):
        for govde in (None, {}, {"kayit_turu": "gorev", "kayit_kodu": "GRV-0001"}, {"kayit_turu": "aday", "kayit_kodu": ["ADY-0001"]}):
            self.assertEqual(self.istek(ORTAK, "POST", "crm/son-bakilanlar", govde)[0], 400)
        for k in self.liste(SAHIP, "aday"):
            self.bak(SAHIP, "aday", k["kod"])
        self.assertEqual(len(self.son(SAHIP)), arama.SON_BAKILAN_SAYISI)

    def test_satiri_yazan_istek_kalicidir(self):
        self.bak(ORTAK, "aday", "ADY-0001")
        self.assertEqual(sinama.son_istek.kesinlestirme, 0)
        self.assertTrue(frappe.db.exists(arama.SON_BAKILAN, {"kullanici": ORTAK, "kayit_kodu": "ADY-0001"}))
