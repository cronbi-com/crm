"""Ödemeler listesinin ve altı CRM listesinin sayfalarının gerçek HTTP testleri.

Kabul cümlesi: Sayfa, arama ve liste değerleri gerçek oturumla ve gerçek adres sorgusuyla doğru çalışır.
İşletme sahibi, muhasebe ve ortak kendi sayfasını ve toplamını alır. Öteki projenin kaydı hiçbir yanıtta yoktur.

Bu testler çalışan sunucuya gerçek istek atar. Kurallar `test_frappe_yollari_http.py` dosyasındaki kurallardır:
- Sunucu örnek veriyi taşımalı ve güncel kodla çalışmalıdır. Kod değişince önce `backend` servisi yeniden başlatılır.
- Parola `SP_ORNEK_PAROLA` ortam değişkeninden okunur. Değişken ya da sunucu yoksa testler atlanır.

Testler hiçbir kayıt yazmaz. Sayılar sitenin o anki kayıtlarından okunur: sayfalar sayfasız listeyle karşılaştırılır.
"""

import json

import frappe
import requests

from sales_partner_core.crm.test_frappe_yollari_http import ADRES, KENDI_UCU, ORTAK, ORTAK2, SAHIP, SAHIP2, SURE, HttpTesti, Oturum
from sales_partner_core.crm.test_liste_sayfalari import BOYUT_TEK_BASINA, GECERSIZ_BOYUT, GECERSIZ_SAYFA, LISTELER

MUHASEBE = "muhasebe@ornek.test"
KULLANICILAR = (SAHIP, MUHASEBE, ORTAK, SAHIP2, ORTAK2)
SAYILAN_TABLOLAR = ("SP CRM Bildirim", "SP CRM Denetim", "SP CRM Hareket", "CRM Task", "CRM Lead", "CRM Deal", "SP HK Odeme Talebi")


class SayfaHttpTesti(HttpTesti):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.oturumlar[MUHASEBE] = Oturum(MUHASEBE, cls.parola)

    def uc(self, kullanici: str, yol: str, /, **sorgu) -> requests.Response:
        return self.oturumlar[kullanici].al(KENDI_UCU, yol=yol, **sorgu)

    def govde(self, kullanici: str, yol: str, /, **sorgu) -> dict:
        yanit = self.uc(kullanici, yol, **sorgu)
        self.assertEqual(yanit.status_code, 200, f"{kullanici} {yol} {sorgu}: {yanit.text[:200]}")
        return yanit.json()

    def butun_sayfalar(self, kullanici: str, yol: str, alan: str, bilgi_alani, /, **sorgu) -> tuple[list, list]:
        ilk = self.govde(kullanici, yol, sayfa="1", **sorgu)
        sayfa_sayisi = bilgi_alani(ilk)["sayfa_sayisi"]
        govdeler = [ilk, *(self.govde(kullanici, yol, sayfa=str(s), **sorgu) for s in range(2, sayfa_sayisi + 1))]
        return [k for g in govdeler for k in g[alan]], govdeler


class TestOdemelerHttp(SayfaHttpTesti):
    def test_odemeler_listesi_gercek_oturumla_sayfa_sayfa_gelir(self):
        for kullanici in KULLANICILAR:
            yanit = self.uc(kullanici, "odemeler", durum="bekleyen")
            self.assertEqual(yanit.status_code, 200, f"{kullanici}: {yanit.text[:200]}")
            self.assertEqual([yanit.headers["Content-Type"], yanit.headers["Cache-Control"]], ["application/json; charset=utf-8", "no-store"])
            eski = self.govde(kullanici, "odemeler")
            self.assertEqual(sorted(eski), ["durum_ozeti", "odeme_talepleri", "ozet"])
            for durum, bekleyen_mi in (("bekleyen", True), ("yapilan", False)):
                satirlar, govdeler = self.butun_sayfalar(kullanici, "odemeler", "odeme_talepleri", lambda g: g, durum=durum)
                beklenen = [t for t in eski["odeme_talepleri"] if (t["durum"] != "odendi") == bekleyen_mi]
                self.assertEqual(sorted(t["no"] for t in satirlar), sorted(t["no"] for t in beklenen), f"{kullanici} {durum}")
                self.assertEqual([len(g["odeme_talepleri"]) <= 12 for g in govdeler], [True] * len(govdeler))
                self.assertEqual(govdeler[0]["toplam"], len(beklenen))
                self.assertTrue(all(g["durum_ozeti"] == eski["durum_ozeti"] and g["ozet"] == eski["ozet"] for g in govdeler))
                for govde in govdeler:
                    self.assertEqual([g["odeme_tarihi"] for g in govde["gunler"]], list(dict.fromkeys(t["odeme_tarihi"] for t in govde["odeme_talepleri"])))
        sahip = self.govde(SAHIP, "odemeler", durum="bekleyen")
        self.assertEqual([sahip["toplam"], sahip["sayfa_sayisi"], sahip["cumle"]], [28, 3, "28 ödemenin 12 tanesi görünüyor."])
        self.assertEqual(self.govde(SAHIP, "odemeler", durum="bekleyen", sayfa="3")["cumle"], "28 ödemenin hepsi görünüyor.")
        self.assertEqual(self.govde(MUHASEBE, "odemeler", durum="yapilan")["cumle"], "305 ödemenin 12 tanesi görünüyor.")
        ortak = self.govde(ORTAK, "odemeler", durum="bekleyen")
        self.assertEqual([ortak["cumle"], ortak["durum_ozeti"]["cok_ortakli"], ortak["durum_ozeti"]["belge_bekleyen_ay"]], ["1 ödeme görünüyor.", False, "2026-10"])

    def test_odemelerde_iki_proje_ve_iki_ortak_birbirini_gormez(self):
        yanitlar = {}
        for kullanici in KULLANICILAR:
            satirlar = self.govde(kullanici, "odemeler")["odeme_talepleri"]
            for durum in ("bekleyen", "yapilan"):
                satirlar += self.butun_sayfalar(kullanici, "odemeler", "odeme_talepleri", lambda g: g, durum=durum)[0]
            yanitlar[kullanici] = {t["ortak_kodu"] for t in satirlar}
        for kullanici in (SAHIP, MUHASEBE):
            self.assertTrue(yanitlar[kullanici] and all(k.startswith("istoc-") for k in yanitlar[kullanici]), kullanici)
        self.assertTrue(yanitlar[SAHIP2] and all(k.startswith("segika-") for k in yanitlar[SAHIP2]))
        self.assertEqual([yanitlar[ORTAK], yanitlar[ORTAK2]], [{"istoc-cozum-05"}, {"segika-cozum-01"}])
        # İstekteki proje ve ortak değeri okunmaz.
        asil = self.govde(ORTAK, "odemeler", durum="yapilan")
        self.assertEqual(self.govde(ORTAK, "odemeler", durum="yapilan", proje="segika", ortak="segika-cozum-01", rol="sahip"), asil)

    def test_odemelerde_gecersiz_deger_ve_oturumsuz_istek(self):
        for sorgu, kod in (({"durum": "hepsi"}, "durum-gecersiz"), ({"durum": "bekleyen", "sayfa": "0"}, "sayfa-gecersiz"), ({"durum": "bekleyen", "sayfa": "iki"}, "sayfa-gecersiz")):
            yanit = self.uc(SAHIP, "odemeler", **sorgu)
            self.assertEqual([yanit.status_code, yanit.json()["kod"]], [400, kod], sorgu)
        bos = self.govde(SAHIP, "odemeler", durum="bekleyen", sayfa="99")
        self.assertEqual([bos["odeme_talepleri"], bos["gunler"], bos["gorunen"]], [[], [], bos["toplam"]])
        oturumsuz = requests.get(f"{ADRES}{KENDI_UCU}", params={"yol": "odemeler", "durum": "bekleyen"}, headers={"Host": frappe.local.site}, timeout=SURE)
        self.assertEqual([oturumsuz.status_code, oturumsuz.json()["kod"]], [401, "oturum-yok"])


class TestListelerHttp(SayfaHttpTesti):
    def test_alti_liste_gercek_oturumla_sayfa_sayfa_gelir(self):
        for kullanici in KULLANICILAR:
            for liste, (yol, alan, *_rest) in LISTELER.items():
                tam = self.govde(kullanici, yol)
                self.assertNotIn("sayfalama", tam)
                sayfali, govdeler = self.butun_sayfalar(kullanici, yol, alan, lambda g: g["sayfalama"], sayfa_boyutu="5")
                self.assertEqual(sayfali, tam[alan], f"{kullanici} {liste}")
                bilgi = govdeler[0]["sayfalama"]
                self.assertEqual([bilgi["toplam"], bilgi["sayfa_boyutu"], bilgi["gorunen"]], [len(tam[alan]), 5, min(5, len(tam[alan]))])
                # Boyut verilmezse 50 kullanılır.
                self.assertEqual(self.govde(kullanici, yol, sayfa="1")["sayfalama"]["sayfa_boyutu"], 50)
        self.assertEqual(self.govde(SAHIP, "crm/adaylar", sayfa="1", sayfa_boyutu="5")["sayfalama"]["cumle"], "12 adayın 5 tanesi görünüyor.")
        self.assertEqual(self.govde(SAHIP2, "crm/firsatlar", sayfa="1")["sayfalama"]["cumle"], "1 fırsat görünüyor.")
        self.assertEqual(self.govde(SAHIP2, "crm/adaylar", sayfa="1")["sayfalama"]["cumle"], "Gösterilecek aday yok.")

    def test_arama_turkce_harfle_adres_sorgusundan_gelir(self):
        # Adres sorgusunda Türkçe harf yüzde kodlamasıyla gider. Backend büyük ve küçük harfi Türkçe kurala göre eşler.
        bulunan = self.govde(SAHIP, "crm/adaylar", sayfa="1", ara="KILIÇ")
        self.assertEqual([[a["ad"] for a in bulunan["adaylar"]], bulunan["sayfalama"]["cumle"]], [["Seda Kılıç"], "1 aday görünüyor."])
        self.assertEqual(self.govde(SAHIP, "crm/adaylar", sayfa="1", ara="KİLİÇ")["sayfalama"]["toplam"], 0)
        self.assertEqual([a["ad"] for a in self.govde(SAHIP, "crm/adaylar", ara="  kılıç ")["adaylar"]], ["Seda Kılıç"])
        # Ortak başka ortağın adayını arayınca bulamaz. Sayı da sıfırdır.
        self.assertEqual(self.govde(ORTAK, "crm/adaylar", sayfa="1", ara="KILIÇ")["sayfalama"]["cumle"], "Gösterilecek aday yok.")
        # Süzgeç, arama ve sayfa birlikte gelir.
        govde = self.govde(SAHIP, "crm/adaylar", durum="yeni", ara="a", sayfa="1", sayfa_boyutu="2")
        yeni = [a for a in self.govde(SAHIP, "crm/adaylar", durum="yeni")["adaylar"] if "a" in (a["ad"] + a["kurum_adi"]).lower()]
        self.assertEqual([govde["adaylar"], govde["sayfalama"]["toplam"]], [yeni[:2], len(yeni)])

    def test_filtre_ve_siralama_adres_sorgusundan_gelir(self):
        # Koşul adreste JSON metnidir. Türkçe harf, tırnak ve ayraç yüzde kodlamasıyla gider.
        kosul = json.dumps({"bag": "ve", "kurallar": [{"alan": "ad", "islem": "icerir", "deger": "KILIÇ"}]}, ensure_ascii=False)
        govde = self.govde(SAHIP, "crm/adaylar", kosul=kosul, sayfa="1")
        self.assertEqual([[a["ad"] for a in govde["adaylar"]], govde["sayfalama"]["toplam"]], [["Seda Kılıç"], 1])
        self.assertEqual(self.govde(ORTAK, "crm/adaylar", kosul=kosul, sayfa="1")["sayfalama"]["toplam"], 0)
        for liste, (yol, alan, *_rest) in LISTELER.items():
            ilk = self.govde(SAHIP, "crm/liste-alanlari", liste=liste)["alanlar"][0]["alan"]
            tam = self.govde(SAHIP, yol, sirala=f"-{ilk}")
            sayfali, _ = self.butun_sayfalar(SAHIP, yol, alan, lambda g: g["sayfalama"], sayfa_boyutu="5", sirala=f"-{ilk}")
            self.assertEqual(sayfali, tam[alan], liste)

    def test_iki_proje_birbirinin_kaydini_sayfada_toplamda_ve_aramada_gormez(self):
        for liste, (yol, alan, yalin, *_rest) in LISTELER.items():
            for kullanici in (SAHIP, MUHASEBE, ORTAK):
                for metin in ("Marmara", "segika", "FRS-5001"):
                    govde = self.govde(kullanici, yol, sayfa="1", sayfa_boyutu="200", ara=metin)
                    self.assertEqual([govde[alan], govde["sayfalama"]["toplam"]], [[], 0], f"{kullanici} {liste} {metin}")
                self.assertNotIn("Marmara", self.uc(kullanici, yol, sayfa="1", sayfa_boyutu="200").text)
            for kullanici in (SAHIP2, ORTAK2):
                for metin in ("Akın", "Mehmet", "Stok", "arayın"):
                    govde = self.govde(kullanici, yol, sayfa="1", sayfa_boyutu="200", ara=metin)
                    self.assertEqual([govde[alan], govde["sayfalama"]["cumle"]], [[], f"Gösterilecek {yalin} yok."], f"{kullanici} {liste} {metin}")
                metin = self.uc(kullanici, yol, sayfa="1", sayfa_boyutu="200").text
                for iz in ("Akın Mobilya", "Mehmet Öztürk", "Stok ekranı", "istoc-cozum"):
                    self.assertNotIn(iz, metin, f"{kullanici} {liste}: {iz}")

    def test_gecersiz_sayfa_oturumsuz_istek_ve_yazmama(self):
        frappe.db.rollback()
        frappe.set_user("Administrator")
        once = {t: frappe.db.count(t) for t in SAYILAN_TABLOLAR}
        for liste, (yol, *_rest) in LISTELER.items():
            self.assertEqual([self.uc(SAHIP, yol, sayfa="0").status_code, self.uc(SAHIP, yol, sayfa="0").json()], [400, GECERSIZ_SAYFA], liste)
            self.assertEqual(self.uc(ORTAK, yol, sayfa="1", sayfa_boyutu="201").json(), GECERSIZ_BOYUT, liste)
            self.assertEqual(self.uc(MUHASEBE, yol, sayfa_boyutu="10").json(), BOYUT_TEK_BASINA, liste)
            self.assertEqual(self.uc(SAHIP, yol, sayfa="99").status_code, 200, liste)
            oturumsuz = requests.get(f"{ADRES}{KENDI_UCU}", params={"yol": yol, "sayfa": "1"}, headers={"Host": frappe.local.site}, timeout=SURE)
            self.assertEqual([oturumsuz.status_code, oturumsuz.json()["kod"]], [401, "oturum-yok"], liste)
        frappe.db.rollback()
        self.assertEqual({t: frappe.db.count(t) for t in SAYILAN_TABLOLAR}, once)


class TestPanoHttp(SayfaHttpTesti):
    """`GET /crm/gruplar` ucunun sınırlı cevabı, gerçek oturumla ve gerçek adres sorgusuyla."""

    PANOLAR = ("aday", "kisi", "kurum", "gorev")

    def ozet(self, govde: dict) -> list:
        return [[g["kod"], g["ad"], g["sayi"], g["kayit_kodlari"]] for g in govde["gruplar"]]

    def test_pano_sutunlari_gercek_oturumla_sinirli_ve_sayfa_sayfa_gelir(self):
        for kullanici in KULLANICILAR:
            for liste in self.PANOLAR:
                yanit = self.uc(kullanici, "crm/gruplar", liste=liste)
                self.assertEqual([yanit.status_code, yanit.headers["Content-Type"], yanit.headers["Cache-Control"]], [200, "application/json; charset=utf-8", "no-store"], f"{kullanici} {liste}")
                eski = yanit.json()
                # Yeni sorgu değeri yoksa yanıt eski biçimdedir.
                self.assertEqual(sorted(eski), ["gruplar", "toplam"], f"{kullanici} {liste}")
                self.assertEqual({tuple(sorted(g)) for g in eski["gruplar"]} - {("ad", "kayit_kodlari", "kod", "sayi")}, set())
                buyuk = self.govde(kullanici, "crm/gruplar", liste=liste, kart_boyutu="200", sutun_boyutu="200")
                self.assertEqual([self.ozet(buyuk), buyuk["toplam"]], [self.ozet(eski), eski["toplam"]], f"{kullanici} {liste}")
                # Sütunlar ikişer ikişer, kartlar birer birer gelir. Art arda eklenince eski cevap çıkar.
                sutunlar, sayfa = [], 1
                while True:
                    govde = self.govde(kullanici, "crm/gruplar", liste=liste, sutun_sayfasi=str(sayfa), sutun_boyutu="2", kart_boyutu="1")
                    self.assertEqual([len(g["kayit_kodlari"]) <= 1 for g in govde["gruplar"]], [True] * len(govde["gruplar"]))
                    sutunlar += govde["gruplar"]
                    if sayfa >= govde["sutunlar"]["sayfa_sayisi"]:
                        break
                    sayfa += 1
                self.assertEqual([[g["kod"], g["sayi"]] for g in sutunlar], [[g["kod"], g["sayi"]] for g in eski["gruplar"]], f"{kullanici} {liste}")
                for sutun in eski["gruplar"][:3]:
                    kartlar, sayfa = [], 1
                    while True:
                        govde = self.govde(kullanici, "crm/gruplar", liste=liste, grup=sutun["kod"], kart_boyutu="2", kart_sayfasi=str(sayfa))
                        kartlar += govde["gruplar"][0]["kayit_kodlari"]
                        if sayfa >= govde["gruplar"][0]["kartlar"]["sayfa_sayisi"]:
                            break
                        sayfa += 1
                    self.assertEqual(kartlar, sutun["kayit_kodlari"], f"{kullanici} {liste} {sutun['kod']}")
        # Örnek veride işletme sahibinin 12 adayı vardır. Cümleyi backend yazar.
        govde = self.govde(SAHIP, "crm/gruplar", liste="aday", kart_boyutu="1")
        self.assertEqual([govde["toplam"], govde["sutunlar"]["cumle"]], [12, "5 sütunun hepsi görünüyor."])
        gorunen = sum(g["kartlar"]["gorunen"] for g in govde["gruplar"])
        self.assertEqual(govde["cumle"], f"12 adayın {gorunen} tanesi görünüyor.")
        self.assertEqual(self.govde(SAHIP2, "crm/gruplar", liste="aday", kart_boyutu="1")["cumle"], "Gösterilecek aday yok.")

    def test_pano_aramasi_turkce_harfle_adres_sorgusundan_gelir(self):
        bulunan = self.govde(SAHIP, "crm/gruplar", liste="aday", ara="KILIÇ")
        self.assertEqual([bulunan["toplam"], bulunan["cumle"]], [1, "1 aday görünüyor."])
        self.assertEqual(self.govde(SAHIP, "crm/gruplar", liste="aday", ara="KİLİÇ")["toplam"], 0)
        # Ortak başka ortağın adayını arayınca bulamaz. Sayı da sıfırdır.
        self.assertEqual(self.govde(ORTAK, "crm/gruplar", liste="aday", ara="KILIÇ")["cumle"], "Gösterilecek aday yok.")

    def test_iki_proje_birbirinin_kaydini_sutunda_sayida_ve_aramada_gormez(self):
        kodlar = {}
        for kullanici in (SAHIP, SAHIP2):
            kodlar[kullanici] = {liste: self.govde(kullanici, "crm/gruplar", liste=liste, kart_boyutu="200", sutun_boyutu="200") for liste in self.PANOLAR}
        for liste in self.PANOLAR:
            birinci = {kod for g in kodlar[SAHIP][liste]["gruplar"] for kod in g["kayit_kodlari"]}
            ikinci = {kod for g in kodlar[SAHIP2][liste]["gruplar"] for kod in g["kayit_kodlari"]}
            self.assertFalse(birinci & ikinci, liste)
            for kullanici in (SAHIP, MUHASEBE, ORTAK):
                for metin in ("Marmara", "segika"):
                    govde = self.govde(kullanici, "crm/gruplar", liste=liste, ara=metin)
                    self.assertEqual([govde["toplam"], sum(g["sayi"] for g in govde["gruplar"])], [0, 0], f"{kullanici} {liste} {metin}")
                self.assertNotIn("Marmara", self.uc(kullanici, "crm/gruplar", liste=liste, kart_boyutu="200", sutun_boyutu="200").text)
            for kullanici in (SAHIP2, ORTAK2):
                for metin in ("Akın", "Mehmet", "Stok"):
                    govde = self.govde(kullanici, "crm/gruplar", liste=liste, ara=metin)
                    self.assertEqual(govde["toplam"], 0, f"{kullanici} {liste} {metin}")
                self.assertNotIn("Akın Mobilya", self.uc(kullanici, "crm/gruplar", liste=liste, kart_boyutu="200", sutun_boyutu="200").text)
        # Öteki projenin kurum sütunu istenince 404 gelir.
        birinci_kurum = next(g["kod"] for g in kodlar[SAHIP]["kisi"]["gruplar"] if g["kod"].startswith("KRM-"))
        for kullanici in (SAHIP2, ORTAK2):
            yanit = self.uc(kullanici, "crm/gruplar", liste="kisi", grup=birinci_kurum)
            self.assertEqual([yanit.status_code, yanit.json()], [404, {"kod": "grup-yok", "mesaj": "Bu sütun bulunamadı."}], kullanici)
        self.assertEqual(self.uc(SAHIP, "crm/gruplar", liste="kisi", grup=birinci_kurum).status_code, 200)

    def test_pano_gecersiz_deger_oturumsuz_istek_ve_yazmama(self):
        frappe.db.rollback()
        frappe.set_user("Administrator")
        once = {t: frappe.db.count(t) for t in SAYILAN_TABLOLAR}
        for sorgu, kod in (
            ({"kart_boyutu": "0"}, "kart-gecersiz"), ({"kart_boyutu": "201"}, "kart-gecersiz"), ({"kart_sayfasi": "2"}, "kart-gecersiz"),
            ({"sutun_sayfasi": "0"}, "sutun-gecersiz"), ({"sutun_boyutu": "bozuk"}, "sutun-gecersiz"), ({"grup": "yeni", "sutun_sayfasi": "1"}, "sutun-gecersiz"),
            ({"grup": ""}, "grup-gecersiz"),
        ):  # fmt: skip
            yanit = self.uc(SAHIP, "crm/gruplar", liste="aday", **sorgu)
            self.assertEqual([yanit.status_code, yanit.json()["kod"], sorted(yanit.json())], [400, kod, ["kod", "mesaj"]], sorgu)
        self.assertEqual(self.uc(SAHIP, "crm/gruplar", liste="firsat", kart_boyutu="5").json()["kod"], "liste-gecersiz")
        oturumsuz = requests.get(f"{ADRES}{KENDI_UCU}", params={"yol": "crm/gruplar", "liste": "aday", "kart_boyutu": "5"}, headers={"Host": frappe.local.site}, timeout=SURE)
        self.assertEqual([oturumsuz.status_code, oturumsuz.json()["kod"]], [401, "oturum-yok"])
        frappe.db.rollback()
        self.assertEqual({t: frappe.db.count(t) for t in SAYILAN_TABLOLAR}, once)

