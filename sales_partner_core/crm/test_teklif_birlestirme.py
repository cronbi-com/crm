"""Kayıtlar birleşince tekliflerin, müşteri bağlantılarının ve onaylanan belgenin korunduğunu denetler.

Kabul cümlesi: İki aday, iki kişi ya da iki kurum birleşir. Hiçbir teklif kaybolmaz ve hiçbir teklif değişmez.
Müşteri elindeki bağlantıyla aynı belgeyi açar ve teklifi onaylar. Kabul edilen teklif fırsata yine işlenir.
"""

from unittest.mock import patch

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm import eposta
from sales_partner_core.crm.test_birlestirme import BIRLESTIR, BirlestirmeTesti
from sales_partner_core.crm.test_crm import ORTAK, SAHIP, teklif_postasi
from sales_partner_core.crm.test_teklif_baglantisi import BaglantiTesti
from sales_partner_core.crm.test_teklif_degisikligi import secenekli

TARAYICI = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1"
# Birleşince değişmesi beklenen tek alan kurumun adıdır.
DEGISEN = ("kurum_adi",)


class TestTeklifliBirlestirme(BirlestirmeTesti):
    def setUp(self):
        super().setUp()
        # Açık uçların istek sayacı önbellektedir. Her test temiz sayaçla başlar.
        BaglantiTesti.sayaci_sifirla(self)
        self.kalan_firsat = self.firsat_ac(ORTAK, "Kalan")
        self.silinen_firsat = self.firsat_ac(ORTAK, "Silinen")
        self.acik = self.teklif_ac(self.kalan_firsat)
        self.onayli = self.teklif_ac(self.silinen_firsat)
        self.bekleyen = self.teklif_ac(self.silinen_firsat)
        self.belirtecler = {t: self.baglanti_ac(t) for t in (self.acik, self.onayli, self.bekleyen)}
        self.assertEqual(self.onayla(self.onayli, 2)[0], 200)

    def teklif_ac(self, firsat: str) -> str:
        t = self.ekle(ORTAK, "crm/teklifler", {"firsat_kodu": firsat, "alanlar": secenekli(kapak_yazisi="Özel kapak.", kosullar="Özel koşul.")})
        durum, yanit = self.istek(ORTAK, "PATCH", f"crm/teklifler/{t['kod']}", {"durum": "gonderildi", "surum": t["surum"]})
        self.assertEqual(durum, 200, yanit)
        return t["kod"]

    def baglanti_ac(self, kod: str) -> str:
        durum, yanit = self.istek(ORTAK, "POST", f"crm/teklifler/{kod}/baglanti")
        self.assertEqual(durum, 200, yanit)
        return yanit["belirtec"]

    def musteri(self, yontem: str, kod: str, adim: str = "", govde=None):
        frappe.set_user("Guest")
        yol = f"teklif-baglantisi/{self.belirtecler[kod]}{adim}"
        return sinama.cagir(yontem, yol, govde, basliklar={"User-Agent": TARAYICI})[:2]

    def onayla(self, kod: str, paket: int):
        belge_surumu = self.musteri("GET", kod)[1]["onay"]["belge_surumu"]
        return self.musteri("POST", kod, "/onay", {"belge_surumu": belge_surumu, "paket": paket})

    def bagli(self, firsat: str, alan: str) -> str:
        """Fırsatın bağlı olduğu kaydın kodu."""
        tablo = {"lead": "CRM Lead", "organization": "CRM Organization"}[alan]
        return frappe.db.get_value(tablo, frappe.db.get_value("CRM Deal", {"sp_kod": firsat}, alan), "sp_kod")

    def goruntu(self) -> dict:
        """Tekliflerin ekranda, müşteride ve tabloda duran hâli."""
        # Müşterinin ilk açışı teklife yazılır. Bu yüzden müşterinin sayfası önce okunur.
        musteri = {kod: self.musteri("GET", kod) for kod in self.belirtecler}
        teklifler = {}
        for kod in self.belirtecler:
            t = self.al(ORTAK, f"crm/teklifler/{kod}")
            teklifler[kod] = {ad: deger for ad, deger in t.items() if ad not in DEGISEN}
            # Kişi birleşince Frappe fırsatı da yeniden yazar. Fırsatın sürümü bu yüzden değişebilir.
            if t["firsat_onerisi"]:
                teklifler[kod]["firsat_onerisi"] = {**t["firsat_onerisi"], "firsat_surumu": None}
        return {
            "teklifler": teklifler,
            "musteri": musteri,
            "belge": frappe.db.get_value("SP CRM Teklif", self.onayli, ["kabul_belgesi", "kabul_tarihi", "secilen_paket"]),
            "sayilar": [frappe.db.count(t) for t in ("SP CRM Teklif", "SP CRM Teklif Baglantisi", "SP CRM Teklif Kalemi")],
        }

    def birlestir_ve_denetle(self, tur: str, kaynak: str, hedef: str, **ek) -> None:
        once = self.goruntu()
        self.assertTrue(once["belge"][0])
        self.assertEqual({k: d for k, (d, _y) in once["musteri"].items()}, dict.fromkeys(self.belirtecler, 200))
        self.assertIsNotNone(once["teklifler"][self.onayli]["firsat_onerisi"])
        durum, yanit = self.istek(SAHIP, "POST", BIRLESTIR, {"kayit_turu": tur, "kaynak_kodu": kaynak, "hedef_kodu": hedef, **ek})
        self.assertEqual(durum, 200, yanit)
        self.assertEqual(yanit["kayit_kodu"], hedef)
        self.assertEqual(self.goruntu(), once)

    def sonraki_adimlar(self) -> None:
        """Müşteri bekleyen teklifi onaylar. Satışçı onaylı teklifi fırsata işler."""
        self.assertEqual(self.onayla(self.bekleyen, 1)[0], 200)
        self.assertEqual(frappe.db.get_value("SP CRM Teklif", self.bekleyen, "durum"), "kabul")
        t = self.al(ORTAK, f"crm/teklifler/{self.onayli}")
        govde = {"surum": t["surum"], "firsat_surumu": t["firsat_onerisi"]["firsat_surumu"]}
        durum, yanit = self.istek(ORTAK, "POST", f"crm/teklifler/{self.onayli}/firsata-isle", govde)
        self.assertEqual(durum, 200, yanit)
        self.assertEqual(self.al(ORTAK, f"crm/firsatlar/{self.silinen_firsat}")["firsat"]["tutar"], t["firsat_onerisi"]["yeni_tutar"])

    def test_kurum_silinen_kurumun_adini_alinca_teklifler_kalir(self):
        kaynak, hedef = self.bagli(self.silinen_firsat, "organization"), self.bagli(self.kalan_firsat, "organization")
        self.birlestir_ve_denetle("kurum", kaynak, hedef, alanlar={"ad": kaynak})
        self.assertEqual([self.bagli(f, "organization") for f in (self.kalan_firsat, self.silinen_firsat)], [hedef, hedef])
        # İki kurumun teklifleri artık tek müşterinin adını taşır.
        self.assertEqual({self.al(ORTAK, f"crm/teklifler/{t}")["kurum_adi"] for t in self.belirtecler}, {"Silinen Kurum"})
        self.sonraki_adimlar()

    def test_firsata_donusen_aday_kalinca_teklifler_kalir(self):
        donusen = self.bagli(self.silinen_firsat, "lead")
        self.birlestir_ve_denetle("aday", self.yeni["kod"], donusen)
        self.assertEqual(self.bagli(self.silinen_firsat, "lead"), donusen)
        self.sonraki_adimlar()

    def test_kisi_birlesince_teklifler_kalir(self):
        kisiler = [self.firsatin_kisisi(f) for f in (self.silinen_firsat, self.kalan_firsat)]
        self.birlestir_ve_denetle("kisi", *kisiler)
        self.assertEqual([self.firsatin_kisisi(f) for f in (self.silinen_firsat, self.kalan_firsat)], [kisiler[1]] * 2)
        self.sonraki_adimlar()

    def firsatin_kisisi(self, firsat: str) -> str:
        ad = frappe.db.get_value("CRM Deal", {"sp_kod": firsat}, "name")
        return frappe.db.get_value("Contact", frappe.db.get_value("CRM Contacts", {"parenttype": "CRM Deal", "parent": ad}, "contact"), "sp_kod")

    def pdf_belgesi(self, kod: str) -> str:
        """PDF aracına verilen HTML."""
        with patch.object(eposta, "pdf_uret", return_value=b"%PDF-") as uret:
            durum, yanit = self.istek(ORTAK, "GET", f"crm/teklifler/{kod}/pdf")
        self.assertEqual(durum, 200, yanit)
        return uret.call_args.args[0]

    def test_onayli_pdf_ayni_kalir_ve_teklif_postasi_birlesen_kurumda_da_gider(self):
        kaynak, hedef = self.bagli(self.silinen_firsat, "organization"), self.bagli(self.kalan_firsat, "organization")
        once = self.pdf_belgesi(self.onayli)
        self.birlestir_ve_denetle("kurum", kaynak, hedef)
        self.assertEqual(self.pdf_belgesi(self.onayli), once)
        durum, yanit = self.istek(ORTAK, "POST", "crm/eposta/gonder", teklif_postasi(self.bekleyen, self.silinen_firsat))
        self.assertEqual(durum, 202, yanit)
