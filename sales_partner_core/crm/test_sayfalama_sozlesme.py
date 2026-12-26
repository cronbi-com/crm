"""Ödemeler listesinin ve altı CRM listesinin sayfalı yanıtlarının sözleşme testi.

Kabul cümlesi: `GET /odemeler` ucunun ve altı CRM listesinin gerçek yanıtları frontend deposundaki OpenAPI
şemalarına uyar: sayfasız yanıt, sayfalı yanıt, aramalı yanıt ve hata yanıtı. Sözleşme kayarsa test kalır.

Şemalar frontend deposundaki `api` klasöründen okunur. Klasörün yeri ve atlama kuralı `test_bugun_sozlesme.py`
dosyasındaki kuraldır: `SP_SOZLESME_KLASORU` ortam değişkeni, yoksa ürün deposundaki `frontend/api` klasörü.
Klasör yoksa ya da sayfa sözleşmesini taşımıyorsa testler atlanır. Atlama nedeni çıktıya `ATLANDI:` satırıyla yazılır.
"""

import pathlib

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm import liste_suzgeci, sayfalama
from sales_partner_core.crm.test_bugun_dashboard import ROLLER, OzetTesti
from sales_partner_core.crm.test_bugun_sozlesme import KLASOR, Sozlesme, atla
from sales_partner_core.crm.test_crm import MUHASEBE, ORTAK, SAHIP
from sales_partner_core.crm.test_liste_sayfalari import LISTELER, ListeYardimcisi
from sales_partner_core.hakedis import odeme_listesi

# Liste -> (sözleşmedeki yol, yanıtın şeması).
LISTE_SEMALARI = {
    "aday": ("/crm/adaylar", "CrmAdayListesi"),
    "firsat": ("/crm/firsatlar", "CrmFirsatPanosu"),
    "kisi": ("/crm/kisiler", "CrmKisiListesi"),
    "kurum": ("/crm/kurumlar", "CrmKurumListesi"),
    "gorev": ("/crm/gorevler", "CrmGorevListesi"),
    "talep": ("/crm/destek/talepler", "CrmTalepListesi"),
}
ODEME_ALANLARI = {"durum_ozeti", "gunler", "toplam", "gorunen", "sayfa", "sayfa_sayisi", "cumle"}


class SayfaSozlesmeTesti(ListeYardimcisi, OzetTesti):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        if not pathlib.Path(KLASOR, "openapi.yaml").is_file():
            atla(f"Sözleşme klasörü yok: {KLASOR}. Frontend deposunun `api` klasörünü `SP_SOZLESME_KLASORU` ile verin.")
        try:
            cls.sozlesme = Sozlesme(KLASOR)
            semalar = cls.sozlesme.belge["components"]["schemas"]
        except ImportError as hata:
            atla(f"Şema doğrulama kütüphanesi yok: {hata}.")
        eksik = [ad for ad in ("CrmSayfalama", "OdemeDurumOzeti", "OdemeGunBasligi") if ad not in semalar]
        if eksik:
            atla(f"Sözleşmede {', '.join(eksik)} şeması yok. Klasör sayfa sözleşmesini taşımıyor: {KLASOR}.")

    def uyar(self, ad: str, govde, etiket: str) -> None:
        self.assertEqual(self.sozlesme.hatalar(ad, govde), [], etiket)

    def islem(self, yol: str) -> dict:
        """Sözleşmedeki `GET` işlemi. Yol başka dosyadaysa başvuru izlenir."""
        tanim = self.sozlesme.belge["paths"][yol]
        cozucu = self.sozlesme.defter.resolver(self.sozlesme.kok)
        while "$ref" in tanim:
            cozulen = cozucu.lookup(tanim["$ref"])
            tanim, cozucu = cozulen.contents, cozulen.resolver
        self._cozucu = cozucu
        return tanim["get"]

    def girdiler(self, yol: str) -> dict[str, dict]:
        """İşlemin sorgu girdileri: ad -> şema."""
        sonuc = {}
        for girdi in self.islem(yol).get("parameters", []):
            cozucu = self._cozucu
            while "$ref" in girdi:
                cozulen = cozucu.lookup(girdi["$ref"])
                girdi, cozucu = cozulen.contents, cozulen.resolver
            sema = girdi.get("schema", {})
            while "$ref" in sema:
                cozulen = cozucu.lookup(sema["$ref"])
                sema, cozucu = cozulen.contents, cozulen.resolver
            sonuc[girdi["name"]] = sema
        return sonuc


class TestSayfaSozlesmesi(SayfaSozlesmeTesti):
    def test_sozlesmedeki_girdiler_ve_sinirlar_backenddeki_degerlerdir(self):
        for liste, (yol, sema) in LISTE_SEMALARI.items():
            girdiler = self.girdiler(yol)
            self.assertLessEqual({"sayfa", "sayfa_boyutu", "ara"}, set(girdiler), liste)
            self.assertEqual([girdiler["sayfa"]["type"], girdiler["sayfa"]["minimum"]], ["integer", 1], liste)
            boyut = girdiler["sayfa_boyutu"]
            self.assertEqual([boyut["minimum"], boyut["maximum"]], [1, sayfalama.EN_BUYUK_SAYFA_BOYUTU], liste)
            self.assertEqual(boyut.get("default", sayfalama.VARSAYILAN_SAYFA_BOYUTU), sayfalama.VARSAYILAN_SAYFA_BOYUTU, liste)
            self.assertEqual(girdiler["ara"]["maxLength"], sayfalama.ARAMA_EN_UZUN, liste)
            self.assertIn("sayfalama", self.sozlesme.sema(sema)["properties"], liste)
            # `sayfalama` alanı isteğe bağlıdır: eski istemciler alanı beklemez.
            self.assertNotIn("sayfalama", self.sozlesme.sema(sema).get("required", []), liste)
        self.assertEqual(self.sozlesme.sema("CrmSayfalama")["properties"]["sayfa_boyutu"]["maximum"], sayfalama.EN_BUYUK_SAYFA_BOYUTU)
        odeme = self.girdiler("/odemeler")
        self.assertEqual([tuple(odeme["durum"]["enum"]), odeme["sayfa"]["minimum"]], [odeme_listesi.LISTELER, 1])
        liste_semasi = self.sozlesme.sema("OdemeTalebiListesi")
        self.assertLessEqual(ODEME_ALANLARI, set(liste_semasi["properties"]))
        self.assertEqual(liste_semasi["required"], ["odeme_talepleri"])
        self.assertEqual(set(self.sozlesme.sema("OdemeDurumOzeti")["required"]), set(odeme_listesi.OZET_ALANLARI))

    def test_odemeler_yanitlari_semaya_uyar(self):
        segika = sinama.ikinci_proje_ekibini_kur()
        # Müşteri desteği ödemeleri göremez.
        durum, govde = self.al(segika.pop("destek"), "odemeler")
        self.assertEqual(durum, 403)
        self.uyar("Hata", govde, "segika-destek")
        sayac = 0
        for etiket, kullanici in {**ROLLER, **{f"segika-{rol}": k for rol, k in segika.items()}}.items():
            for sorgu in ({}, {"durum": "bekleyen"}, {"durum": "bekleyen", "sayfa": "3"}, {"durum": "yapilan"}, {"durum": "yapilan", "sayfa": "2"}, {"durum": "yapilan", "sayfa": "999"}):
                govde = self.govde(kullanici, "odemeler", **sorgu)
                self.uyar("OdemeTalebiListesi", govde, f"{etiket} {sorgu}")
                self.assertEqual("durum" in sorgu, "cumle" in govde, f"{etiket} {sorgu}")
                sayac += 1
        self.assertEqual(sayac, 60)
        for kullanici, sorgu in ((SAHIP, {"durum": "hepsi"}), (ORTAK, {"durum": "bekleyen", "sayfa": "0"}), ("Guest", {"durum": "bekleyen"})):
            durum, govde = self.al(kullanici, "odemeler", **sorgu)
            self.assertIn(durum, (400, 401))
            self.uyar("Hata", govde, f"{kullanici} {sorgu}")

    def test_alti_listenin_yanitlari_semaya_uyar(self):
        segika = sinama.ikinci_proje_ekibini_kur()
        kullanicilar = {**ROLLER, "segika-sahip": segika["sahip"], "segika-ortak": segika["ortak"]}
        sayfali = 0
        for etiket, kullanici in kullanicilar.items():
            for liste, (_, sema) in LISTE_SEMALARI.items():
                for sorgu in ({}, {"sayfa": "1", "sayfa_boyutu": "3"}, {"sayfa": "2", "sayfa_boyutu": "3", "ara": "a"}, {"ara": "an"}, {"sayfa": "99"}):
                    govde = self.govde(kullanici, LISTELER[liste][0], **sorgu)
                    self.uyar(sema, govde, f"{etiket} {liste} {sorgu}")
                    # `sayfalama` yalnız istekte `sayfa` varsa gelir.
                    self.assertEqual("sayfa" in sorgu, "sayfalama" in govde, f"{etiket} {liste} {sorgu}")
                    if "sayfalama" in govde:
                        self.uyar("CrmSayfalama", govde["sayfalama"], f"{etiket} {liste} {sorgu}")
                        sayfali += 1
        self.assertEqual(sayfali, len(kullanicilar) * len(LISTE_SEMALARI) * 3)
        for kullanici, liste, sorgu in ((SAHIP, "aday", {"sayfa": "0"}), (MUHASEBE, "kisi", {"sayfa": "1", "sayfa_boyutu": "201"}), (ORTAK, "gorev", {"sayfa_boyutu": "5"})):
            durum, govde = self.al(kullanici, LISTELER[liste][0], **sorgu)
            self.assertEqual([durum, govde["kod"]], [400, "sayfa-gecersiz"])
            self.uyar("Hata", govde, f"{kullanici} {liste} {sorgu}")

    def test_filtre_ve_siralama_sozlesmesi_backenddeki_kurallardir(self):
        for liste, (yol, sema) in LISTE_SEMALARI.items():
            self.assertLessEqual({"kosul", "sirala"}, set(self.girdiler(yol)), liste)
            for kullanici in (SAHIP, ORTAK):
                alanlar = self.govde(kullanici, "crm/liste-alanlari", liste=liste)
                self.uyar("CrmListeAlanlari", alanlar, f"{kullanici} {liste}")
                ilk = alanlar["alanlar"][0]["alan"]
                kosul = {"bag": "ve", "kurallar": [{"alan": ilk, "islem": "dolu"}, {"bag": "veya", "kurallar": [{"alan": ilk, "islem": "icerir", "deger": "a"}]}]}
                self.uyar("CrmListeKosulu", kosul, liste)
                govde = self.govde(kullanici, LISTELER[liste][0], kosul=frappe.as_json(kosul), sirala=f"-{ilk}", sayfa="1")
                self.uyar(sema, govde, f"{kullanici} {liste}")
                ozet = self.govde(kullanici, "crm/liste-ozeti", liste=liste, kosul=frappe.as_json(kosul))
                self.uyar("CrmListeOzeti", ozet, f"{kullanici} {liste}")
            for sorgu in ({"kosul": "{"}, {"sirala": "olmayan"}):
                durum, govde = self.al(SAHIP, LISTELER[liste][0], **sorgu)
                self.assertEqual([durum, govde["kod"]], [400, "suzgec-gecersiz"], f"{liste} {sorgu}")
                self.uyar("Hata", govde, f"{liste} {sorgu}")
        islemler = {i for grup in liste_suzgeci.ISLEMLER.values() for i in grup}
        self.assertEqual(set(self.sozlesme.sema("CrmListeKurali")["properties"]["islem"]["enum"]), islemler)
        self.assertEqual(set(self.sozlesme.sema("CrmListeAlani")["properties"]["tur"]["enum"]), set(liste_suzgeci.ISLEMLER))
        self.assertEqual(set(self.sozlesme.sema("CrmListeAdi")["enum"]), set(LISTE_SEMALARI))

    def test_sema_kaymayi_yakalar(self):
        """Doğrulayıcının kendisi denenir: eksik alan, yanlış tür, sınır aşımı ve fazladan alan hata verir."""
        govde = self.sayfa(SAHIP, "aday", 1, 3)
        self.assertEqual(self.sozlesme.hatalar("CrmAdayListesi", govde), [])
        bilgi = govde["sayfalama"]
        self.assertTrue(self.sozlesme.hatalar("CrmSayfalama", {k: v for k, v in bilgi.items() if k != "cumle"}))
        self.assertTrue(self.sozlesme.hatalar("CrmSayfalama", {**bilgi, "sayfa_boyutu": 201}))
        self.assertTrue(self.sozlesme.hatalar("CrmSayfalama", {**bilgi, "toplam": "12"}))
        self.assertEqual(self.sozlesme.hatalar("CrmSayfalama", {**bilgi, "ek": 1}), ["CrmSayfalama: şemada olmayan alan `ek`"])
        frappe.set_user(SAHIP)
        odeme = self.govde(SAHIP, "odemeler", durum="bekleyen")
        self.assertEqual(self.sozlesme.hatalar("OdemeTalebiListesi", odeme), [])
        self.assertTrue(self.sozlesme.hatalar("OdemeTalebiListesi", {**odeme, "sayfa": 0}))
        self.assertTrue(self.sozlesme.hatalar("OdemeTalebiListesi", {**odeme, "gunler": [{"odeme_tarihi": "2026-11-30", "sayi": 0, "toplam": 1}]}))
        self.assertTrue(self.sozlesme.hatalar("OdemeTalebiListesi", {**odeme, "durum_ozeti": {**odeme["durum_ozeti"], "cok_ortakli": "evet"}}))
