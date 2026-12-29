"""Müşterinin okuduğu belgenin bütünlüğü: içerik izi, sabitlenen belge, süre kuralı ve eski teklif seçimi.

Kabul cümlesi: PDF, e-posta eki ve web sayfası aynı belgeyi gösterir. Belge teklifle uyuşmazsa müşteri onay veremez.
"""

from unittest.mock import patch

import frappe

from sales_partner_core.crm import eposta
from sales_partner_core.crm.test_crm import LIDER, ORTAK, SAHIP, teklif_postasi
from sales_partner_core.crm.test_teklif_degisikligi import TeklifIslemiTesti, secenekli
from sales_partner_core.crm.test_teklif_onayi import OnayTesti

BAGLANTI = "SP CRM Teklif Baglantisi"
SON_GUN = "2026-11-01"


class ButunlukTesti(OnayTesti, TeklifIslemiTesti):
    def setUp(self):
        super().setUp()
        self.kullanici = ORTAK
        # Üst sınıf bu teklife bağlantı açar. Buradaki testler bağlantısız başlar.
        self.iptal("TKL-0001")
        frappe.db.delete(BAGLANTI, {"teklif": "TKL-0001"})

    def ortak_kosul(self, metin: str) -> None:
        proje = frappe.db.get_value("SP Kullanici Profili", {"kullanici": ORTAK}, "proje")
        frappe.db.set_value(eposta.AYAR_TABLOSU, proje, "teklif_kosullari", metin)

    def pdf_belgesi(self, kod: str) -> str:
        """PDF aracına verilen HTML."""
        with patch.object(eposta, "pdf_uret", return_value=b"%PDF-") as uret:
            durum, yanit, _ = self.istek("GET", f"crm/teklifler/{kod}/pdf")
        self.assertEqual(durum, 200, yanit)
        return uret.call_args.args[0]

    def onizle(self, kod: str, beklenen: int = 200) -> dict:
        durum, yanit, _ = self.istek("POST", "crm/eposta/onizle", teklif_postasi(kod))
        self.assertEqual(durum, beklenen, yanit)
        return yanit

    def saklanan(self, kod: str) -> str:
        return frappe.db.get_value(BAGLANTI, {"teklif": kod}, "belge_html")

    def sayfadaki_belge(self, belirtec: str) -> str:
        return self.misafir("GET", f"teklif-baglantisi/{belirtec}")[1]["belge_html"]


class TestGidenPdf(ButunlukTesti):
    def test_pdf_kilitten_once_ve_bir_kez_uretilir(self):
        sira = []
        kod, kilitle = self.secenekli_teklif()["kod"], eposta.teklifi_kilitle
        uret = patch.object(eposta, "pdf_uret", side_effect=lambda html: sira.append("pdf") or b"%PDF-")
        kilit = patch.object(eposta, "teklifi_kilitle", side_effect=lambda t: sira.append("kilit") or kilitle(t))
        with uret, kilit:
            self.assertEqual(self.istek("POST", "crm/eposta/gonder", teklif_postasi(kod))[0], 202)
        self.assertEqual(sira, ["pdf", "kilit"])

    def test_pdf_uretilirken_kosul_degisirse_belge_yeniden_uretilir(self):
        kod, belgeler = self.secenekli_teklif()["kod"], []

        def uret(html):
            belgeler.append(html)
            self.ortak_kosul("Yeni ortak koşul.")
            return b"%PDF-"

        with patch.object(eposta, "pdf_uret", side_effect=uret):
            self.assertEqual(self.istek("POST", "crm/eposta/gonder", teklif_postasi(kod))[0], 202)
        self.assertEqual(["Yeni ortak koşul." in b for b in belgeler], [False, True])


class TestIcerikIzi(ButunlukTesti):
    def onayla(self, belirtec: str, surum: str, paket=None):
        return self.misafir("POST", f"teklif-baglantisi/{belirtec}/onay", {"belge_surumu": surum, "paket": paket})

    def test_belgesi_teklifle_uyusmayan_baglanti_acilmaz_ve_onaylanmaz(self):
        kod = self.secenekli_teklif()["kod"]
        belirtec = self.olustur(kod)[1]["belirtec"]
        surum = self.misafir("GET", f"teklif-baglantisi/{belirtec}")[1]["onay"]["belge_surumu"]
        self.assertTrue(frappe.db.get_value(BAGLANTI, {"teklif": kod}, "teklif_izi"))
        frappe.db.set_value("SP CRM Teklif Kalemi", {"parent": kod, "idx": 1}, "birim_fiyat", 111)
        for yanit in (self.misafir("GET", f"teklif-baglantisi/{belirtec}"), self.onayla(belirtec, surum, 1)):
            self.assertEqual(self.hata(yanit)[:2], [409, "teklif-hazir-degil"])
        self.assertEqual(frappe.db.get_value("SP CRM Teklif", kod, "durum"), "gonderildi")

    def test_izi_olmayan_eski_baglanti_yalniz_tek_toplamli_teklifte_calisir(self):
        paketli = self.secenekli_teklif()["kod"]
        for kod, beklenen in (("TKL-0001", 200), (paketli, 409)):
            self.kullanici = ORTAK
            belirtec = self.olustur(kod)[1]["belirtec"]
            surum = self.misafir("GET", f"teklif-baglantisi/{belirtec}")[1]["onay"]["belge_surumu"]
            frappe.db.set_value(BAGLANTI, {"teklif": kod}, "teklif_izi", None)
            self.assertEqual(self.misafir("GET", f"teklif-baglantisi/{belirtec}")[0], beklenen, kod)
            self.assertEqual(self.onayla(belirtec, surum, 1)[0], beklenen, kod)

    def test_duzenleme_ve_gonderim_izi_de_yeniler(self):
        t = self.secenekli_teklif("taslak")
        belirtec = self.olustur(t["kod"])[1]["belirtec"]
        self.assertEqual(self.duzenle(t, secenekli(kosullar="Yeni koşul."))[0], 200)
        self.assertEqual(self.misafir("GET", f"teklif-baglantisi/{belirtec}")[0], 200)
        frappe.db.set_value(BAGLANTI, {"teklif": t["kod"]}, "teklif_izi", None)
        self.assertEqual(self.istek("POST", "crm/eposta/gonder", teklif_postasi(t["kod"]))[0], 202)
        self.assertEqual(self.misafir("GET", f"teklif-baglantisi/{belirtec}")[0], 200)

    def test_izi_olmayan_eski_gonderim_yeniden_gonderilmez(self):
        kod = self.secenekli_teklif()["kod"]
        durum, yanit, _ = self.istek("POST", "crm/eposta/gonder", teklif_postasi(kod))
        self.assertEqual(durum, 202, yanit)
        guncel = self.saklanan(kod)
        eski = {"durum": "hata", "neden": "baglanti", "teklif_izi": None, "belge_html": "<p>Eski belge</p>"}
        frappe.db.set_value("SP Eposta Gonderimi", yanit["kod"], eski)
        sonuc = self.hata(self.istek("POST", f"crm/eposta/gonderimler/{yanit['kod']}/yeniden-gonder"))
        self.assertEqual(sonuc[:2], [409, "teklif-degisti"])
        self.assertIn("Yeni bir e-posta hazırlayın.", sonuc[2])
        self.assertEqual(self.saklanan(kod), guncel)


class TestAyniBelge(ButunlukTesti):
    def test_baglanti_varken_pdf_web_sayfasinin_belgesidir(self):
        for kod in (self.secenekli_teklif()["kod"], "TKL-0001"):
            self.ortak_kosul("İlk ortak koşul.")
            belirtec = self.olustur(kod)[1]["belirtec"]
            self.ortak_kosul("Sonraki ortak koşul.")
            self.assertEqual(self.pdf_belgesi(kod), self.sayfadaki_belge(belirtec), kod)
            self.assertNotIn("Sonraki ortak koşul.", self.pdf_belgesi(kod))
            # Gönderilen teklifte PDF, kabulde sabitlenecek belgedir. Yeni koşul yeni bağlantıyla ya da e-postayla gider.
            self.iptal(kod)
            self.assertNotIn("Sonraki ortak koşul.", self.pdf_belgesi(kod))
            self.olustur(kod)
            self.assertIn("Sonraki ortak koşul.", self.pdf_belgesi(kod))

    def test_taslagin_pdf_belgesi_kapanan_baglantiyi_izlemez(self):
        self.ortak_kosul("İlk ortak koşul.")
        kod = self.secenekli_teklif("taslak")["kod"]
        self.olustur(kod)
        self.iptal(kod)
        self.ortak_kosul("Sonraki ortak koşul.")
        self.assertIn("Sonraki ortak koşul.", self.pdf_belgesi(kod))

    def test_elle_kabul_edilen_teklifin_belgesi_o_anda_sabitlenir(self):
        self.ortak_kosul("Kabul günündeki koşul.")
        baglantisiz, baglantili = self.secenekli_teklif(), self.secenekli_teklif()
        belirtec = self.olustur(baglantili["kod"])[1]["belirtec"]
        for t in (baglantisiz, baglantili):
            self.durum_yaz(t, "kabul", paket=2)
        self.kabul_et("TKL-0001")
        self.ortak_kosul("Kabulden sonraki koşul.")
        for kod in (baglantisiz["kod"], baglantili["kod"], "TKL-0001"):
            belge = self.pdf_belgesi(kod)
            self.assertIn("Kabul günündeki koşul.", belge, kod)
            self.assertNotIn("Kabulden sonraki koşul.", belge, kod)
            self.assertEqual(self.onizle(kod)["belge_html"], belge, kod)
        self.assertIn("Kabul günündeki koşul.", self.sayfadaki_belge(belirtec))

    def gonderilen(self, kod: str) -> str:
        """Teklifi e-postayla gönderir. Gönderimin sonucu "gitti" olur."""
        durum, yanit, _ = self.istek("POST", "crm/eposta/gonder", teklif_postasi(kod))
        self.assertEqual(durum, 202, yanit)
        frappe.db.set_value("SP Eposta Gonderimi", yanit["kod"], "durum", "gonderildi")
        return yanit["kod"]

    def test_elle_kabul_musterinin_gordugu_belgeyi_sabitler(self):
        yollar = {
            "e-posta gitti, süre geçti": (True, lambda kod: frappe.db.set_value(BAGLANTI, {"teklif": kod}, "bitis_tarihi", SON_GUN)),
            "e-posta gitti, bağlantı iptal": (True, self.iptal),
            "yalnız bağlantı, süre geçti": (False, lambda kod: frappe.db.set_value(BAGLANTI, {"teklif": kod}, "bitis_tarihi", SON_GUN)),
            "yalnız bağlantı, iptal": (False, self.iptal),
        }
        for ad, (eposta_gitti, kapat) in yollar.items():
            with self.subTest(ad):
                self.ortak_kosul("Müşterinin gördüğü koşul.")
                t = self.secenekli_teklif()
                if eposta_gitti:
                    self.gonderilen(t["kod"])
                else:
                    self.olustur(t["kod"])
                self.ortak_kosul("Müşterinin görmediği koşul.")
                kapat(t["kod"])
                self.assertIn("Müşterinin gördüğü koşul.", self.pdf_belgesi(t["kod"]))
                self.durum_yaz(self.teklif(t["kod"]), "kabul", paket=2)
                belge = frappe.db.get_value("SP CRM Teklif", t["kod"], "kabul_belgesi")
                self.assertIn("Müşterinin gördüğü koşul.", belge)
                self.assertNotIn("Müşterinin görmediği koşul.", belge)

    def test_uymayan_ya_da_gitmeyen_belge_sabitlenmez(self):
        self.ortak_kosul("Eski koşul.")
        t = self.secenekli_teklif()
        gonderim = self.gonderilen(t["kod"])
        self.iptal(t["kod"])
        frappe.db.set_value(BAGLANTI, {"teklif": t["kod"]}, "teklif_izi", "başka")
        self.ortak_kosul("Bugünkü koşul.")
        for alan in ({"teklif_izi": None}, {"teklif_izi": "başka"}, {"durum": "hata"}):
            once = frappe.db.get_value("SP Eposta Gonderimi", gonderim, list(alan), as_dict=True)
            frappe.db.set_value("SP Eposta Gonderimi", gonderim, alan)
            self.assertIn("Bugünkü koşul.", self.pdf_belgesi(t["kod"]), alan)
            frappe.db.set_value("SP Eposta Gonderimi", gonderim, once)
        self.assertIn("Eski koşul.", self.pdf_belgesi(t["kod"]))

    def test_onay_sayfasi_eklenmis_belge_yeniden_sabitlenmez(self):
        t = self.durum_yaz(self.secenekli_teklif(), "kabul", paket=1)
        self.gonderilen(t["kod"])
        self.kullanici = SAHIP
        govde = {"gerekce": "Yanlış yazıldı."}
        for durum, ek in (("gonderildi", {}),):
            kod, t, _ = self.istek("POST", f"crm/teklifler/{t['kod']}/karar-duzelt", {**govde, "durum": durum, "surum": t["surum"], **ek})
            self.assertEqual(kod, 200, t)
        self.assertNotIn("Onay <span", self.pdf_belgesi(t["kod"]))

    def test_kabul_belgesi_surum_gecmisine_yazilmaz(self):
        t = self.secenekli_teklif()
        belge = self.pdf_belgesi(t["kod"])
        for degerler in ({"durum": "kabul", "secilen_paket": 1, "kabul_belgesi": belge}, {"durum": "red"}):
            kayit = frappe.get_doc("SP CRM Teklif", t["kod"])
            # Frappe testte sürüm geçmişi yazmaz. Gerçek sitedeki davranış burada açılır.
            kayit.update(degerler).save(ignore_permissions=True, ignore_version=False)
            self.assertEqual(frappe.db.get_value("SP CRM Teklif", t["kod"], "kabul_belgesi"), degerler.get("kabul_belgesi"))
        suzgec = {"ref_doctype": "SP CRM Teklif", "docname": t["kod"]}
        satirlar = frappe.get_all("Version", filters=suzgec, pluck="data", order_by="creation asc, name asc")
        self.assertEqual(len(satirlar), 2)
        for satir in satirlar:
            self.assertLess(len(satir), 5000)
            self.assertNotIn("kabul_belgesi", satir)
        self.assertIn('"kabul"', satirlar[0])
        self.assertIn('"red"', satirlar[1])

    def test_duzeltilen_karar_belgeyi_birakir_ve_yeniden_sabitler(self):
        self.ortak_kosul("Birinci koşul.")
        t = self.durum_yaz(self.secenekli_teklif(), "kabul", paket=1)
        self.ortak_kosul("İkinci koşul.")
        self.kullanici = SAHIP
        for durum, ek in (("red", {}), ("kabul", {"paket": 2})):
            govde = {"durum": durum, "surum": t["surum"], "gerekce": "Yanlış yazıldı.", **ek}
            kod, t, _ = self.istek("POST", f"crm/teklifler/{t['kod']}/karar-duzelt", govde)
            self.assertEqual(kod, 200, t)
            dolu = frappe.db.get_value("SP CRM Teklif", t["kod"], ["kabul_belgesi", "kabul_tarihi"])
            self.assertEqual([bool(x) for x in dolu], [durum == "kabul"] * 2)
        self.ortak_kosul("Üçüncü koşul.")
        self.assertIn("İkinci koşul.", self.pdf_belgesi(t["kod"]))

    def test_onayli_pdf_ve_sayfa_paketi_ve_gunu_ayrica_yazar(self):
        self.ortak_kosul("Ortak koşul.")
        elle, web = self.secenekli_teklif(), self.secenekli_teklif()
        self.durum_yaz(elle, "kabul", paket=2)
        belirtec = self.olustur(web["kod"])[1]["belirtec"]
        onaylanan = self.saklanan(web["kod"])
        surum = self.misafir("GET", f"teklif-baglantisi/{belirtec}")[1]["onay"]["belge_surumu"]
        self.assertEqual(self.misafir("POST", f"teklif-baglantisi/{belirtec}/onay", {"belge_surumu": surum, "paket": 2})[0], 200)
        paket = "Seçilen paket: Mağaza paketi (yıllık). Fiyatı 43.200 TL + KDV."
        for kod, cumle in (
            (elle["kod"], "Bu teklif 18 Kasım 2026 Çarşamba günü kabul edildi."),
            (web["kod"], "Müşteri bu teklifi 18 Kasım 2026 Çarşamba günü web sayfasından onayladı."),
        ):
            belge = self.pdf_belgesi(kod)
            self.assertEqual(belge.count('data-sayfa="onay"'), 1)
            ek = belge[belge.index('data-sayfa="onay"') :]
            self.assertIn(paket, ek)
            self.assertIn(cumle, ek)
        # Saklanan belge değişmez. Ek sayfa yalnız çıktıya eklenir.
        self.assertEqual(self.saklanan(web["kod"]), onaylanan)
        self.assertEqual(self.sayfadaki_belge(belirtec), onaylanan)
        html = self.sayfa_html(belirtec)
        self.assertIn("Bu teklifi 18 Kasım 2026 Çarşamba günü onayladınız.", html)
        self.assertIn(paket, html)

    def sayfa_html(self, belirtec: str) -> str:
        return self.misafir("GET", f"teklif/{belirtec}")[1].decode("utf-8")

    def test_ortak_kosul_degisirse_yeni_onizleme_istenir(self):
        for kod in (self.secenekli_teklif()["kod"], "TKL-0001"):
            self.ortak_kosul("İlk ortak koşul.")
            govde = {**teklif_postasi(kod), "kaynak_izi": self.onizle(kod)["kaynak_izi"]}
            self.ortak_kosul("Sonraki ortak koşul.")
            self.assertEqual(self.hata(self.istek("POST", "crm/eposta/gonder", govde))[:2], [409, "onizleme-eski"], kod)
            govde["kaynak_izi"] = self.onizle(kod)["kaynak_izi"]
            self.assertEqual(self.istek("POST", "crm/eposta/gonder", govde)[0], 202, kod)


class TestSureKurali(ButunlukTesti):
    def test_suresi_gecen_paketli_teklifin_onizlemesi_ne_yapilacagini_soyler(self):
        taslak, giden = self.secenekli_teklif("taslak"), self.secenekli_teklif()
        frappe.db.set_value("SP CRM Teklif", {"name": ("in", [taslak["kod"], giden["kod"]])}, "gecerlilik_tarihi", SON_GUN)
        for kod, yapilacak in (
            (taslak["kod"], "Teklifi düzenleyin ve yeni bir gün yazın."),
            (giden["kod"], "Teklifi kopyalayın ve kopyaya yeni bir gün yazın."),
        ):
            for yol in ("onizle", "gonder"):
                yanit = self.hata(self.istek("POST", f"crm/eposta/{yol}", teklif_postasi(kod)))
                self.assertEqual(yanit, [409, "teklif-suresi-doldu", f"Teklifin geçerlilik günü geçti. {yapilacak}"])

    def test_suresi_gecen_tek_toplamli_teklifin_onizlemesi_baglanti_sozu_vermez(self):
        frappe.db.set_value("SP CRM Teklif", "TKL-0001", "gecerlilik_tarihi", SON_GUN)
        onizleme = self.onizle("TKL-0001")
        self.assertIsNone(onizleme["baglanti_notu"])
        self.assertNotIn("Teklifi tarayıcınızda açın", onizleme["html"])
        self.assertEqual(self.istek("POST", "crm/eposta/gonder", teklif_postasi("TKL-0001"))[0], 202)
        self.assertEqual(frappe.db.count(BAGLANTI, {"teklif": "TKL-0001"}), 0)


class TestEskiTeklifler(ButunlukTesti):
    def ara(self, ara: str | None = None) -> dict:
        frappe.set_user(self.kullanici)
        from sales_partner_core import sinama

        durum, yanit, _ = sinama.cagir("GET", "crm/teklif-baslangiclari", sorgu={"ara": ara} if ara else None)
        self.assertEqual(durum, 200, yanit)
        return yanit

    def test_hafif_liste_baglanti_gecmis_ve_sifreli_deger_okumaz(self):
        kod = self.secenekli_teklif()["kod"]
        self.olustur(kod)
        with (
            patch("sales_partner_core.crm.teklif_baglantisi.get_decrypted_password", side_effect=AssertionError),
            patch("sales_partner_core.crm.teklif_karari.karar_bilgileri", side_effect=AssertionError),
            patch("sales_partner_core.crm.eposta_sonucu.tekliflerin_gonderimleri", side_effect=AssertionError),
        ):
            satir = next(t for t in self.ara()["teklifler"] if t["kod"] == kod)
        self.assertEqual(
            sorted(satir),
            ["form_degerleri", "genel_toplam", "kod", "kurum_adi", "olusturma_tarihi", "paket_sayisi", "para_birimi", "sunum"],
        )
        self.assertEqual([satir["sunum"], satir["paket_sayisi"], satir["genel_toplam"]], ["secenek", 3, None])
        self.assertEqual(satir["form_degerleri"], self.teklif(kod)["form_degerleri"])

    def test_liste_sinirlidir_ve_aranir(self):
        for _ in range(21):
            self.taslak()
        liste = self.ara()
        self.assertEqual([len(liste["teklifler"]), liste["devami_var"]], [20, True])
        bulunan = self.ara("tkl-0001")
        self.assertEqual([[t["kod"] for t in bulunan["teklifler"]], bulunan["devami_var"]], [["TKL-0001"], False])
        kurum = bulunan["teklifler"][0]["kurum_adi"]
        self.assertEqual({t["kurum_adi"] for t in self.ara(kurum[:5].lower())["teklifler"]}, {kurum})
        self.assertEqual(self.ara("%")["teklifler"], [])
        self.assertEqual(self.ara("bulunmayan kurum adı")["teklifler"], [])

    def test_baska_ortagin_teklifi_gelmez(self):
        kod = self.secenekli_teklif()["kod"]
        self.kullanici = LIDER
        self.assertNotIn(kod, [t["kod"] for t in self.ara()["teklifler"]])
        self.assertEqual(self.ara(kod)["teklifler"], [])


class TestKurallar(ButunlukTesti):
    def test_ucretsiz_paket_de_fiyatsiz_sayilir_tek_toplamda_iskonto_serbesttir(self):
        t = self.secenekli_teklif("taslak")
        frappe.db.set_value("SP CRM Teklif Kalemi", {"parent": t["kod"], "idx": 2}, "iskonto_yuzdesi", 100)
        yanit = self.hata(self.olustur(t["kod"]))
        self.assertEqual(yanit[:2], [409, "fiyat-yok"])
        self.assertIn("“Mağaza paketi (yıllık)”", yanit[2])
        self.assertIn("iskontoyu düşürün", yanit[2])
        tek = self.taslak()
        frappe.db.set_value("SP CRM Teklif Kalemi", {"parent": tek["kod"]}, "iskonto_yuzdesi", 100)
        self.assertEqual(self.olustur(tek["kod"])[0], 200)

    def test_paketli_teklif_sunumu_yazmayan_istekle_duzenlenmez(self):
        t = self.secenekli_teklif("taslak")
        eksik = {ad: deger for ad, deger in secenekli().items() if ad != "sunum"}
        self.assertEqual(self.hata(self.duzenle(t, eksik))[:2], [400, "sunum-gerekli"])
        self.assertEqual(frappe.db.get_value("SP CRM Teklif", t["kod"], "sunum"), "secenek")
        # Kullanıcı bilerek tek toplama dönebilir. Tek toplamlı teklifte alan yazılmasa da olur.
        durum, tek, _ = self.duzenle(t, {**eksik, "sunum": "toplam"})
        self.assertEqual(durum, 200, tek)
        self.assertEqual(self.duzenle(tek, eksik)[0], 200)
