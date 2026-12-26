"""Müşterinin açık teklif sayfasındaki onayı ve sayfanın ilk açılma bildirimi.

Kabul cümlesi: Müşteri tutarı ve teklifi görür, ikinci bir adımda onaylar. Onay bir kez işlenir.
Sayfanın ilk açılması ve onay fırsatın sorumlusuna bildirilir. GET isteği teklifi onaylamaz.
"""

from unittest.mock import patch

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm import teklif_baglantisi
from sales_partner_core.crm.test_crm import LIDER, ORTAK
from sales_partner_core.crm.test_teklif_baglantisi import GECERSIZ, BaglantiTesti

ROBOT = "facebookexternalhit/1.1"
TARAYICI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1"


class OnayTesti(BaglantiTesti):
    def setUp(self):
        super().setUp()
        self.belirtec = self.olustur("TKL-0001")[1]["belirtec"]

    def misafir(self, yontem: str, yol: str, govde=None, aygit: str = TARAYICI, **ek):
        frappe.set_user("Guest")
        return sinama.cagir(yontem, yol, govde, basliklar={"User-Agent": aygit}, **ek)

    def sayfa(self, adim: str = "", **ek):
        durum, html, basliklar = self.misafir("GET", f"teklif/{self.belirtec}{adim}", **ek)
        return durum, html.decode("utf-8"), basliklar

    def onayla(self, belge_surumu=None):
        if belge_surumu is None:
            belge_surumu = self.misafir("GET", f"teklif-baglantisi/{self.belirtec}")[1]["onay"]["belge_surumu"]
        return self.misafir("POST", f"teklif-baglantisi/{self.belirtec}/onay", {"belge_surumu": belge_surumu})

    def bildirimler(self) -> list[str]:
        return frappe.get_all("SP CRM Bildirim", filters={"alici": ORTAK, "tur": "teklif"}, pluck="cumle", order_by="creation asc, name asc")

    def durumu(self) -> str:
        return frappe.db.get_value("SP CRM Teklif", "TKL-0001", "durum")


class TestOnay(OnayTesti):
    def test_musteri_tutari_gorur_onaylar_ve_sorumluya_bildirilir(self):
        acik = self.misafir("GET", f"teklif-baglantisi/{self.belirtec}")[1]
        self.assertEqual(acik["onay"]["durum"], "bekliyor")
        self.assertRegex(acik["onay"]["toplam_cumlesi"], r"^Teklifin KDV dahil toplamı .+₺\.$")
        durum, yanit, basliklar = self.onayla()
        self.assertEqual(durum, 200, yanit)
        self.assertEqual([yanit["onay"]["durum"], yanit["onay"]["cumle"]], ["onaylandi", "Bu teklifi 18 Kasım 2026 Çarşamba günü onayladınız."])
        self.assertEqual(basliklar["Cache-Control"], "no-store")
        self.assertEqual(self.durumu(), "kabul")
        self.assertEqual(
            self.bildirimler(),
            ["Müşteri TKL-0001 numaralı teklifin sayfasını ilk kez açtı.", "Müşteri TKL-0001 numaralı teklifi web sayfasından onayladı."],
        )
        denetim = frappe.get_all("SP CRM Denetim", filters={"kayit_kodu": "TKL-0001"}, fields=["cumle", "proje", "yapan_adi"], order_by="creation desc, name desc", limit=1)[0]
        self.assertEqual([denetim.cumle, denetim.proje, denetim.yapan_adi], ["Müşteri TKL-0001 numaralı teklifi web sayfasından onayladı.", "istoc", "Müşteri"])
        self.kullanici = ORTAK
        firsat = self.istek("GET", "crm/firsatlar/FRS-0001")[1]
        self.assertEqual(firsat["hareketler"][0]["cumle"], "Müşteri teklifi web sayfasından onayladı.")
        # Fırsat kendiliğinden kazanılmaz. Sorumlu onay verir.
        self.assertEqual(firsat["firsat"]["asama"], "teklif")
        self.assertIsNotNone(self.teklif("TKL-0001")["firsat_onerisi"])

    def test_ikinci_onay_ayni_yaniti_verir_ve_yeni_kayit_yazmaz(self):
        self.onayla()
        kayit = (len(self.bildirimler()), frappe.db.count("SP CRM Denetim"), frappe.db.count("SP CRM Hareket"))
        durum, yanit, _ = self.onayla()
        self.assertEqual([durum, yanit["onay"]["durum"]], [200, "onaylandi"])
        self.assertEqual((len(self.bildirimler()), frappe.db.count("SP CRM Denetim"), frappe.db.count("SP CRM Hareket")), kayit)

    def test_iptal_edilen_suresi_dolan_ve_bilinmeyen_baglanti_onaylanamaz(self):
        surum = self.misafir("GET", f"teklif-baglantisi/{self.belirtec}")[1]["onay"]["belge_surumu"]
        satir = {"belirtec_ozeti": teklif_baglantisi.ozet(self.belirtec)}
        frappe.db.set_value(teklif_baglantisi.TABLO, satir, "bitis_tarihi", "2026-11-17")
        self.assertEqual(self.hata(self.onayla(surum)), GECERSIZ)
        frappe.db.set_value(teklif_baglantisi.TABLO, satir, "bitis_tarihi", "2026-11-30")
        self.kullanici = ORTAK
        self.iptal("TKL-0001")
        self.assertEqual(self.hata(self.onayla(surum)), GECERSIZ)
        self.assertEqual(self.hata(self.misafir("POST", "teklif-baglantisi/" + "a" * 43 + "/onay", {"belge_surumu": surum})), GECERSIZ)
        self.assertEqual(self.durumu(), "gonderildi")

    def test_reddedilen_teklif_onaylanamaz(self):
        surum = self.misafir("GET", f"teklif-baglantisi/{self.belirtec}")[1]["onay"]["belge_surumu"]
        frappe.db.set_value("SP CRM Teklif", "TKL-0001", "durum", "red")
        acik = self.misafir("GET", f"teklif-baglantisi/{self.belirtec}")[1]
        self.assertEqual(acik["onay"]["durum"], "kapali")
        self.assertEqual(self.hata(self.onayla(surum))[:2], [409, "teklif-kapandi"])

    def test_musteri_ekranindaki_belge_eskiyse_onay_yazilmaz(self):
        # Satış temsilcisi paylaştığı taslağı müşteri okurken değiştirdi.
        for govde in ("eski", 7):
            yanit = self.onayla(govde)
            self.assertEqual(self.hata(yanit)[:2], [409, "teklif-degisti"])
        self.assertEqual(self.durumu(), "gonderildi")

    def test_ekipten_biri_musterinin_yerine_onaylayamaz(self):
        self.kullanici = ORTAK
        durum, yanit, _ = self.istek("POST", f"teklif-baglantisi/{self.belirtec}/onay", {"belge_surumu": "x"})
        self.assertEqual([durum, yanit["kod"]], [403, "ekip-onaylayamaz"])
        html = self.istek("GET", f"teklif/{self.belirtec}/onay")[1].decode("utf-8")
        self.assertNotIn("<form", html)
        self.assertIn("Onay düğmesini yalnız müşteriniz görür.", html)
        self.assertEqual(self.durumu(), "gonderildi")

    def test_onay_istegi_istek_sinirina_girer(self):
        durumlar = [self.onayla("eski")[0] for _ in range(teklif_baglantisi.ACIK_UC_SINIRI + 1)]
        self.assertEqual([set(durumlar[:-1]), durumlar[-1]], [{409}, 429])

    def test_onay_teklif_satirini_kilitleyerek_okur(self):
        kilitli = []
        gercek = frappe.db.get_value

        def izle(*a, **k):
            if k.get("for_update"):
                kilitli.append(a[0] if a else k["doctype"])
            return gercek(*a, **k)

        surum = self.misafir("GET", f"teklif-baglantisi/{self.belirtec}")[1]["onay"]["belge_surumu"]
        with patch.object(frappe.db, "get_value", izle):
            self.assertEqual(self.onayla(surum)[0], 200)
        # Düzenleme ve durum değişikliği de önce teklifi kilitler. Aynı sıra kilitlenmeyi önler.
        self.assertEqual(kilitli[:2], ["SP CRM Teklif", teklif_baglantisi.TABLO])


class TestAcilma(OnayTesti):
    def test_ilk_acilma_bir_kez_bildirilir_ve_kisisel_iz_saklanmaz(self):
        self.sayfa()
        self.sayfa()
        self.misafir("GET", f"teklif-baglantisi/{self.belirtec}")
        self.assertEqual(self.bildirimler(), ["Müşteri TKL-0001 numaralı teklifin sayfasını ilk kez açtı."])
        satir = frappe.db.sql("select * from `tabSP CRM Teklif Baglantisi` where teklif = 'TKL-0001'", as_dict=True)[0]
        self.assertNotIn("iPhone", str(satir))
        self.assertNotIn("127.0.0.1", str(satir))
        self.kullanici = ORTAK
        self.assertEqual(self.teklif("TKL-0001")["baglanti"]["acilma_cumlesi"], "Müşteri sayfayı ilk kez 18 Kasım 2026 Çarşamba günü açtı.")

    def test_onizleme_robotu_ve_oturumdaki_ekip_acilma_sayilmaz(self):
        self.assertEqual(self.sayfa(aygit=ROBOT)[0], 200)
        self.kullanici = ORTAK
        self.assertEqual(self.istek("GET", f"teklif/{self.belirtec}")[0], 200)
        self.kullanici = LIDER
        self.assertEqual(self.istek("GET", f"teklif-baglantisi/{self.belirtec}")[0], 200)
        self.assertEqual(self.bildirimler(), [])

    def test_get_istegi_kalici_yazilir_ama_onay_sayilmaz(self):
        self.sayfa("/onay")
        self.assertTrue(sinama.son_istek.bayrak)
        self.assertEqual(self.durumu(), "gonderildi")
        self.assertEqual(self.misafir("GET", f"teklif-baglantisi/{self.belirtec}/onay")[0], 405)


class TestOnaySayfasi(OnayTesti):
    def test_belge_sayfasi_onay_adimina_goturur_onay_sayfasi_form_gonderir(self):
        durum, html, basliklar = self.sayfa()
        self.assertEqual(durum, 200)
        self.assertIn(f'href="?yol=teklif/{self.belirtec}/onay"', html)
        self.assertNotIn("<form", html)
        self.assertIn("sandbox", basliklar["Content-Security-Policy"])
        durum, html, basliklar = self.sayfa("/onay")
        self.assertEqual(durum, 200)
        self.assertIn('content="width=device-width', html)
        self.assertIn("Teklifin KDV dahil toplamı", html)
        self.assertIn('method="post"', html)
        self.assertIn("Teklifi onaylayın", html)
        self.assertIn("form-action 'self'", basliklar["Content-Security-Policy"])
        self.assertEqual(basliklar["X-Robots-Tag"], "noindex")
        self.assertNotIn("FRS-", html)

        surum = self.misafir("GET", f"teklif-baglantisi/{self.belirtec}")[1]["onay"]["belge_surumu"]
        durum, _, basliklar = self.misafir("POST", f"teklif/{self.belirtec}/onay", form={"belge_surumu": surum})
        self.assertEqual([durum, basliklar["Location"]], [303, f"?yol=teklif/{self.belirtec}/onay"])
        self.assertEqual(self.durumu(), "kabul")
        durum, html, _ = self.sayfa("/onay")
        self.assertIn("Bu teklifi 18 Kasım 2026 Çarşamba günü onayladınız.", html)
        self.assertNotIn("<form", html)
        # Onaylanan teklifin belgesinde onay düğmesi yoktur.
        self.assertNotIn("/onay", self.sayfa()[1])

    def test_degisen_teklifte_form_yeniden_ve_uyariyla_acilir(self):
        durum, html, _ = self.misafir("POST", f"teklif/{self.belirtec}/onay", form={"belge_surumu": "eski"})
        html = html.decode("utf-8")
        self.assertEqual(durum, 409)
        self.assertIn('role="alert"', html)
        self.assertIn("<form", html)
        self.assertEqual(self.durumu(), "gonderildi")

    def test_gecersiz_baglantinin_onay_sayfasi_404_verir(self):
        for yontem in ("GET", "POST"):
            durum, html, _ = self.misafir(yontem, "teklif/" + "a" * 43 + "/onay", **({"form": {"belge_surumu": "x"}} if yontem == "POST" else {}))
            self.assertEqual(durum, 404)
            self.assertIn("Bu bağlantı çalışmıyor", html.decode("utf-8"))
