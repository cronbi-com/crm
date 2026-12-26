"""Kayda eklenen kartvizit fotoğrafının testleri.

Kabul cümlesi: Fotoğraf müşteri kaydıyla saklanır. Kaydı görebilen kişi fotoğrafı açar.
Bir kayıtta birden çok kişinin kartı, her kartın ön ve arka yüzü durur.
Aday fırsata dönüşünce kartlar fırsatta ve kurumda, her kişinin kendi kartı kişide de açılır.
Kişi ekleme ve ana kişi testleri: `test_kayit_kisileri.py`.
"""

import io
from unittest.mock import patch

import frappe
from PIL import Image

from sales_partner_core import sinama
from sales_partner_core.crm import ekler
from sales_partner_core.crm.test_crm import MUHASEBE, ORTAK, SAHIP
from sales_partner_core.crm.test_hizli_kayit import ANAHTAR, SEGIKA_ORTAK, YENI, HizliKayitTesti


def fotograf(renk="white") -> bytes:
    cikti = io.BytesIO()
    Image.new("RGB", (90, 52), renk).save(cikti, "JPEG")
    return cikti.getvalue()


class KartTesti(HizliKayitTesti):
    def setUp(self):
        super().setUp()
        self.sira = 0
        self.kod = self.yeni_aday()

    def anahtar(self):
        self.sira += 1
        return f"{ANAHTAR}-{self.sira}"

    def yeni_aday(self, **alanlar):
        return self.gonder("crm/adaylar", {"alanlar": {**YENI, **alanlar}, "mukerrer_onayi": True}, anahtar=self.anahtar())["aday"]["kod"]

    def kart(self, icerik=None, kod=None, tur="aday", kullanici=ORTAK, beklenen=201, ad="kartvizit.jpg", **form):
        govde = {"kayit_turu": tur, "kayit_kodu": kod or self.kod, "dosya": (ad, icerik or fotograf()), "kartvizit": "true", **form}
        return self.gonder("crm/ekler", form=govde, kullanici=kullanici, anahtar=self.anahtar(), beklenen=beklenen)

    def oku(self, yol, kullanici=ORTAK, beklenen=200):
        return self.gonder(yol, yontem="GET", kullanici=kullanici, anahtar=None, beklenen=beklenen)

    def ac(self, kod, kullanici=ORTAK):
        """Fotoğrafı indirir. Durum kodunu ve baytları döner."""
        frappe.set_user(kullanici)
        durum, govde, _ = sinama.cagir("GET", f"crm/ekler/{kod}")
        return durum, govde

    def kartlar(self, liste="adaylar", alan="aday", kod=None):
        return self.oku(f"crm/{liste}/{kod or self.kod}")[alan]["kartvizitler"]

    def donustur(self):
        aday = self.oku(f"crm/adaylar/{self.kod}")["aday"]
        govde = {"surum": aday["surum"], "alanlar": {"firsat_adi": "Kart Fırsatı", "tutar": 1000}}
        return self.gonder(f"crm/adaylar/{self.kod}/donustur", govde, anahtar=None)

    def donusmus(self):
        """Adayı dönüştürür. `(liste, alan, kod)` üçlülerini döner: fırsat, kişi, kurum."""
        yeni = self.donustur()
        return [(liste, alan, yeni[f"{alan}_kodu"]) for liste, alan in (("firsatlar", "firsat"), ("kisiler", "kisi"), ("kurumlar", "kurum"))]


class TestKartvizitFotografi(KartTesti):
    def test_isaretli_fotograf_kartvizittir_ayni_adli_dosya_degildir(self):
        dosya = {"kayit_turu": "aday", "kayit_kodu": self.kod, "dosya": ("kartvizit.jpg", fotograf())}
        self.assertIsNone(self.gonder("crm/ekler", form=dosya, anahtar=self.anahtar())["kart"])
        self.assertEqual(self.kartlar(), [])
        ek = self.kart(ad="IMG_1.jpg", kart_kisisi="ana")
        self.assertEqual(ek["kart"]["yuz"], "on")
        ana = {"kod": None, "ad": YENI["ad"], "ana": True}
        beklenen = {"kimlik": ek["kart"]["kimlik"], "kisi": ana, "yuzler": [{"kod": ek["kod"], "yuz": "on"}]}
        self.assertEqual(self.kartlar(), [beklenen])
        self.assertEqual(frappe.db.get_value("File", frappe.db.get_value("SP CRM Ek", ek["kod"], "dosya"), "is_private"), 1)

    def test_bir_kayitta_cok_kart_ve_her_kartin_iki_yuzu(self):
        # Arka yüz ön yüzden önce gidebilir. Sıra yine ön, arka olur. Okunmayan kartın kişisi boştur.
        self.kart(kart_kimligi="kart-ege-01", kart_yuzu="arka", kart_kisisi="ana")
        self.kart(kart_kimligi="kart-ela-01")
        self.kart(kart_kimligi="kart-ege-01")
        ozet = [((k["kisi"] or {}).get("ana"), [y["yuz"] for y in k["yuzler"]]) for k in self.kartlar()]
        self.assertEqual(ozet, [(True, ["on", "arka"]), (None, ["on"])])

    def test_dolu_yuze_gelen_fotograf_eskisinin_yerine_gecer(self):
        eski = self.kart(kart_kimligi="kart-ege-01")["kod"]
        dosya = frappe.db.get_value("SP CRM Ek", eski, "dosya")
        yeni = self.kart(fotograf("black"), kart_kimligi="kart-ege-01")["kod"]
        self.assertEqual([y["kod"] for y in self.kartlar()[0]["yuzler"]], [yeni])
        self.assertFalse(frappe.db.exists("File", dosya))
        self.assertEqual(self.ac(eski)[0], 404)
        with patch.object(ekler, "silebilir", return_value=False):
            self.assertEqual(self.kart(kart_kimligi="kart-ege-01", beklenen=403)["kod"], "kart-degistirilemez")

    def test_gecersiz_kart_reddedilir(self):
        self.assertEqual(self.kart(b"%PDF-1.4 sahte", beklenen=400)["kod"], "kart-gecersiz")
        for hatali in ({"kart_yuzu": "yan"}, {"kart_kimligi": "x' OR 1"}, {"kart_kisisi": "KIS-9999"}):
            self.assertEqual(self.kart(beklenen=400, **hatali)["kod"], "kart-bilgisi", hatali)
        talep = {"tur": "talep", "kod": "TLP-1", "ad": "x", "sahip": None, "_tablo": "HD Ticket", "_ad": "1"}
        with patch.object(ekler, "gorunen_kayit", return_value=talep):
            self.assertEqual(self.kart(tur="talep", beklenen=400)["kod"], "kart-kaydi")

    def test_baska_kaydin_kart_kimligi_kullanilamaz(self):
        self.kart(kart_kimligi="kart-ege-01")
        self.assertEqual(self.kart(kod=self.yeni_aday(), kart_kimligi="kart-ege-01", beklenen=409)["kod"], "kart-baska-kayitta")
        self.assertEqual(len(self.kartlar()[0]["yuzler"]), 1)

    def test_yetkisiz_ve_baska_proje(self):
        kod = self.kart()["kod"]
        self.kart(kullanici=MUHASEBE, beklenen=403)
        self.kart(kullanici=SEGIKA_ORTAK, beklenen=404)
        for kullanici, beklenen in ((ORTAK, 200), (SAHIP, 200), (SEGIKA_ORTAK, 404), ("Guest", 401)):
            self.assertEqual(self.ac(kod, kullanici)[0], beklenen, kullanici)
        self.assertEqual(self.ac(kod)[1], fotograf())
        self.gonder(f"crm/ekler/{kod}", yontem="DELETE", kullanici=SEGIKA_ORTAK, anahtar=None, beklenen=404)
        self.assertNotIn(kod, str(self.oku("crm/adaylar", SEGIKA_ORTAK)))

    def test_yapay_zeka_kapaliyken_de_saklanir(self):
        with patch("sales_partner_core.yapay_zeka.ozellik.uret", side_effect=AssertionError("okuma çağrılmamalı")):
            self.kart()
        self.assertEqual(len(self.kartlar()), 1)

    def test_donusen_adayin_kartlari_yeni_kayitlarda_acilir(self):
        self.kart(kart_kimligi="kart-ela-01")
        self.kart(kart_kimligi="kart-kendi-1", kart_kisisi="ana")
        hedefler = self.donusmus()
        kimlikler = {alan: [k["kimlik"] for k in self.kartlar(liste, alan, kod)] for liste, alan, kod in hedefler}
        ikisi = ["kart-ela-01", "kart-kendi-1"]
        self.assertEqual(kimlikler, {"firsat": ikisi, "kisi": ["kart-kendi-1"], "kurum": ikisi})
        # Fırsatta ve kurumda kartın kişisi, kişi kaydıdır.
        self.assertEqual([k["kisi"] and k["kisi"]["kod"] for k in self.kartlar(*hedefler[2])], [None, hedefler[1][2]])
        # Baytlar her fotoğraf için bir kez saklanır.
        dosyalar = frappe.get_all("SP CRM Ek", filters={"kart_kimligi": ("in", ikisi)}, pluck="dosya")
        self.assertEqual((len(dosyalar), len(set(dosyalar))), (7, 2))
        kisi_karti = self.kartlar(*hedefler[1])[0]["yuzler"][0]["kod"]
        self.assertEqual(self.ac(kisi_karti)[0], 200)
        self.assertEqual(self.ac(kisi_karti, SEGIKA_ORTAK)[0], 404)
        # Fırsatta eklenen arka yüz, kartın olduğu her kayıtta görünür.
        self.kart(fotograf("black"), hedefler[0][2], "firsat", kart_kimligi="kart-kendi-1", kart_yuzu="arka")
        self.assertEqual(len(self.kartlar(*hedefler[1])[0]["yuzler"]), 2)
        self.assertEqual(len(self.kartlar()[1]["yuzler"]), 2)
        # Silinen yüz hiçbir kayıtta kalmaz.
        self.gonder(f"crm/ekler/{kisi_karti}", yontem="DELETE", anahtar=None, beklenen=204)
        for hedef in (hedefler[0], hedefler[2]):
            self.assertEqual([y["yuz"] for y in self.kartlar(*hedef)[1]["yuzler"]], ["arka"], hedef)

    def test_firsata_ve_kisiye_eklenen_kart_kurumda_da_gorunur(self):
        firsat, kisi, kurum = self.donusmus()
        self.kart(kod=firsat[2], tur="firsat")
        self.kart(kod=kisi[2], tur="kisi")
        self.kart(kod=kurum[2], tur="kurum")
        self.assertEqual([len(self.kartlar(*h)) for h in (firsat, kisi, kurum)], [1, 1, 3])
        self.assertEqual(self.kartlar(*kisi)[0]["kisi"]["kod"], kisi[2])
        # Fırsatın ana kişisine eklenen kart, o kişinin kaydında da durur.
        self.kart(kod=firsat[2], tur="firsat", kart_kisisi="ana")
        self.assertEqual(len(self.kartlar(*kisi)), 2)

    def test_gorunmeyen_kurumun_karti_degismez(self):
        firsat, _, kurum = self.donusmus()
        on = self.kart(kod=firsat[2], tur="firsat", kart_kimligi="kart-ortak-01")
        # Kurum başka temsilcide kaldı. Ortak onu artık görmez.
        frappe.db.set_value("CRM Organization", {"sp_kod": kurum[2]}, "sp_sahip", SAHIP)
        frappe.db.set_value("CRM Organization", {"sp_kod": kurum[2]}, "owner", SAHIP)
        self.oku(f"crm/kurumlar/{kurum[2]}", beklenen=404)

        def kurumda():
            return [y["yuz"] for y in self.oku(f"crm/kurumlar/{kurum[2]}", SAHIP)["kurum"]["kartvizitler"][0]["yuzler"]]

        self.assertEqual(kurumda(), ["on"])
        self.kart(fotograf("black"), kod=firsat[2], tur="firsat", kart_kimligi="kart-ortak-01", kart_yuzu="arka")
        self.assertEqual([len(k["yuzler"]) for k in self.kartlar(*firsat)], [2])
        self.assertEqual(kurumda(), ["on"])
        # Ortak kendi kaydından siler. Kurumdaki fotoğraf ve dosyası durur.
        self.gonder(f"crm/ekler/{on['kod']}", yontem="DELETE", anahtar=None, beklenen=204)
        self.assertEqual([[y["yuz"] for y in k["yuzler"]] for k in self.kartlar(*firsat)], [["arka"]])
        self.assertEqual(kurumda(), ["on"])
        kod = self.oku(f"crm/kurumlar/{kurum[2]}", SAHIP)["kurum"]["kartvizitler"][0]["yuzler"][0]["kod"]
        self.assertEqual(self.ac(kod, SAHIP)[0], 200)

    def test_birlesen_adayin_karti_kalan_kayda_gecer(self):
        self.kart()
        kalan = self.yeni_aday()
        self.gonder("crm/birlestir", {"kayit_turu": "aday", "kaynak_kodu": self.kod, "hedef_kodu": kalan}, anahtar=None, beklenen=200)
        kartlar = self.kartlar(kod=kalan)
        self.assertEqual(len(kartlar), 1)
        self.assertEqual(self.ac(kartlar[0]["yuzler"][0]["kod"])[0], 200)

    def test_listede_kartlar_tek_sorguyla_gelir(self):
        kod = self.kart()["kod"]
        asil = frappe.get_all
        sorgular = []

        def say(tablo, *a, **k):
            if tablo == "SP CRM Ek":
                sorgular.append(k)
            return asil(tablo, *a, **k)

        for yol in ("crm/adaylar", "crm/adaylar?sayfa"):
            sorgular.clear()
            sorgu = {"sayfa": "1", "sayfa_boyutu": "50"} if yol.endswith("sayfa") else {}
            with patch.object(frappe, "get_all", say):
                yanit = self.istek(ORTAK, "GET", "crm/adaylar", sorgu=sorgu)[1]
            self.assertEqual({a["kod"]: a["kartvizitler"] for a in yanit["adaylar"]}[self.kod][0]["yuzler"][0]["kod"], kod, yol)
            self.assertEqual(len(sorgular), 1, yol)
