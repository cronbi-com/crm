"""Müşteri ile CRM kurumunun eşleşme testleri.

Kabul cümlesi: Müşteri ve kurum yalnız gerçekten eşleşiyorsa birbirine bağlanır. Kullanıcı görmediği kaydı yanıtta da görmez.
"""

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, ORTAK, SAHIP
from sales_partner_core.hakedis.test_frappe import HakedisTesti

MUSTERI = "SP HK Musteri"


class MusteriEslesmeTesti(HakedisTesti):
    def oku(self, kullanici: str, yol: str):
        frappe.set_user(kullanici)
        durum, govde, _ = sinama.cagir("GET", yol, None, None)
        return durum, govde

    def musteri(self, kod: str, ad: str, kapatan: str = "istoc-cozum-05", proje: str = "istoc", firsat: str | None = None) -> str:
        """Teste özel müşteri. Test bitince geri alınır."""
        frappe.set_user("Administrator")
        frappe.get_doc(
            {
                "doctype": MUSTERI, "anahtar": kod, "proje": proje, "ad": ad, "kapatan_kodu": kapatan,
                "satis_tarihi": "2026-11-01", "durum": "aktif", "firsat": firsat, "veri": "{}",
            }
        ).insert(ignore_permissions=True)  # fmt: skip
        return kod

    def kurum(self, kod: str):
        return frappe.db.get_value("CRM Organization", {"sp_kod": kod}, ["name", "organization_name"], as_dict=True)

    def firsat(self, kod: str) -> str:
        return frappe.db.get_value("CRM Deal", {"sp_kod": kod}, "name")


class TestKurumdanMusteriye(MusteriEslesmeTesti):
    def test_adi_ayni_olan_musteri_kuruma_baglanir(self):
        # Harf büyüklüğü ve şirket eki eşleşmeyi bozmaz.
        self.musteri("TST-1", "AKIN MOBİLYA A.Ş.")
        self.musteri("TST-2", "Hiçbir kuruma benzemeyen müşteri")
        durum, govde = self.oku(ORTAK, "crm/kurumlar/KRM-0001/musteriler")
        self.assertEqual(durum, 200)
        self.assertEqual(govde, {"musteriler": [{"kod": "TST-1", "ad": "AKIN MOBİLYA A.Ş.", "durum": "aktif"}]})

    def test_firsatin_kurumu_addan_once_gelir(self):
        ad = self.kurum("KRM-0001").organization_name
        # Müşterinin adı birinci kurumla aynıdır ama satışı ikinci kurumun fırsatından gelmiştir.
        self.musteri("TST-1", ad, firsat=self.firsat("FRS-0002"))
        kurum = frappe.db.get_value("CRM Deal", self.firsat("FRS-0002"), "organization")
        kod = frappe.db.get_value("CRM Organization", kurum, "sp_kod")
        self.assertNotEqual(kod, "KRM-0001")
        self.assertEqual(self.oku(SAHIP, "crm/kurumlar/KRM-0001/musteriler")[1], {"musteriler": []})
        self.assertEqual([m["kod"] for m in self.oku(SAHIP, f"crm/kurumlar/{kod}/musteriler")[1]["musteriler"]], ["TST-1"])

    def test_ortak_gormedigi_musteriyi_almaz(self):
        self.musteri("TST-1", self.kurum("KRM-0001").organization_name, kapatan="istoc-cozum-01")
        self.assertEqual(self.oku(ORTAK, "crm/kurumlar/KRM-0001/musteriler"), (200, {"musteriler": []}))
        for kullanici in (SAHIP, MUHASEBE):
            self.assertEqual(len(self.oku(kullanici, "crm/kurumlar/KRM-0001/musteriler")[1]["musteriler"]), 1, kullanici)

    def test_gorulmeyen_ve_olmayan_kurum_404_doner(self):
        for kullanici, kod in ((ORTAK, "KRM-0005"), (LIDER, "KRM-0001"), (SAHIP, "KRM-9999")):
            durum, govde = self.oku(kullanici, f"crm/kurumlar/{kod}/musteriler")
            self.assertEqual((durum, govde["kod"]), (404, "kayit-yok"), f"{kullanici} {kod}")

    def test_oteki_projenin_musterisi_baglanmaz(self):
        self.musteri("TST-1", self.kurum("KRM-0001").organization_name, proje="segika", kapatan="segika-cozum-01")
        self.assertEqual(self.oku(SAHIP, "crm/kurumlar/KRM-0001/musteriler"), (200, {"musteriler": []}))


class TestMusteridenKuruma(MusteriEslesmeTesti):
    def test_musteri_kurumunu_verir(self):
        k = self.kurum("KRM-0001")
        self.musteri("TST-1", k.organization_name)
        for kullanici in (ORTAK, SAHIP):
            self.assertEqual(
                self.oku(kullanici, "musteriler/TST-1/kurum"), (200, {"kurum": {"kod": "KRM-0001", "ad": k.organization_name}})
            )

    def test_eslesme_yoksa_baglanti_uydurulmaz(self):
        self.musteri("TST-1", "Hiçbir kuruma benzemeyen müşteri")
        # Adında yalnız şirket eki olan müşteri de hiçbir kuruma benzemez.
        self.musteri("TST-2", "A.Ş.")
        for kod in ("TST-1", "TST-2"):
            self.assertEqual(self.oku(SAHIP, f"musteriler/{kod}/kurum"), (200, {"kurum": None}), kod)

    def test_ayni_adli_iki_kurum_varsa_secim_yapilmaz(self):
        k = self.kurum("KRM-0001")
        self.musteri("TST-1", k.organization_name)
        frappe.db.set_value("CRM Organization", self.kurum("KRM-0002").name, "organization_name", f"{k.organization_name} Ltd. Şti.")
        self.assertEqual(self.oku(SAHIP, "musteriler/TST-1/kurum"), (200, {"kurum": None}))

    def test_kullanici_gormedigi_kurumu_almaz(self):
        # Müşteriyi bu ortak kapattı. Kurum başka bir satışçınındır.
        self.musteri("TST-1", self.kurum("KRM-0006").organization_name)
        self.assertEqual(self.oku(ORTAK, "musteriler/TST-1/kurum"), (200, {"kurum": None}))
        self.assertEqual(self.oku(SAHIP, "musteriler/TST-1/kurum")[1]["kurum"]["kod"], "KRM-0006")

    def test_gorulmeyen_oteki_projedeki_ve_olmayan_musteri_404_doner(self):
        self.musteri("TST-1", "Başkasının müşterisi", kapatan="istoc-cozum-01")
        self.musteri("TST-2", "Öteki projenin müşterisi", kapatan="segika-cozum-01", proje="segika")
        for kullanici, kod in ((ORTAK, "TST-1"), (ORTAK, "TST-2"), (SAHIP, "TST-2"), (SAHIP, "TST-9")):
            durum, govde = self.oku(kullanici, f"musteriler/{kod}/kurum")
            self.assertEqual((durum, govde["kod"]), (404, "kayit-yok"), f"{kullanici} {kod}")

    def test_oturumu_olmayan_istek_401_alir(self):
        self.assertEqual(self.oku("Guest", "musteriler/TST-1/kurum")[0], 401)
        self.assertEqual(self.oku("Guest", "crm/kurumlar/KRM-0001/musteriler")[0], 401)
