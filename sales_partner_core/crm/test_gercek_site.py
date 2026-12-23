"""Örnek veri yüklü olmayan gerçek site: iStoc gibi.

Örnek veri işareti testte kaldırılır. Beklenenler:
- Uydurma karar, tutar ve asistan cevabı görünmez.
- Segika'nın metni ve logosu başka projenin müşterisine gitmez.
- Frappe CRM'in hazır getirmediği kaynak ve izin kurulumla gelir. Eşlemesi olmayan durum ve kaynak doğru okunur.
Her test yazdığını geri alır.
"""

import frappe
from frappe.permissions import setup_custom_perms

from sales_partner_core import kararlar, sinama
from sales_partner_core.crm import kurulum
from sales_partner_core.crm.depo import Depo
from sales_partner_core.crm.test_crm import ORTAK, SAHIP, CrmTesti
from sales_partner_core.crm.yetki import crm_baglami
from sales_partner_core.crm.yollar import ORNEK_VERI_AYARI as CRM_ORNEK
from sales_partner_core.hakedis.yollar import ORNEK_VERI_AYARI as HAKEDIS_ORNEK


class GercekSiteTesti(CrmTesti):
    def setUp(self):
        super().setUp()
        self.onceki = {ad: frappe.db.get_default(ad) for ad in (CRM_ORNEK, HAKEDIS_ORNEK)}
        for ad in self.onceki:
            frappe.db.set_default(ad, None)
        self.addCleanup(self._isaretleri_geri_yaz)

    def _isaretleri_geri_yaz(self):
        for ad, deger in self.onceki.items():
            frappe.db.set_default(ad, deger)

    def istek(self, kullanici, yontem, yol, govde=None, sorgu=None):
        frappe.set_user(kullanici)
        return sinama.cagir(yontem, yol, govde, sorgu)


class TestOrnekVeriSizmaz(GercekSiteTesti):
    def test_uydurma_karar_listede_yoktur_ve_cevaplanamaz(self):
        self.assertEqual(kararlar.dosya_kararlari("istoc"), [])
        durum, yanit, basliklar = self.istek(SAHIP, "GET", "yonetim/kararlar")
        self.assertEqual(durum, 200)
        self.assertFalse([k for k in yanit["kararlar"] if k["tur"] != "ay_kapanisi"])
        self.assertNotIn("X-Ornek-Veri", basliklar)
        durum, _, _ = self.istek(SAHIP, "PATCH", "yonetim/kararlar", {"no": "K-0002", "secim": "onayla"})
        self.assertEqual(durum, 404)

    def test_asistan_uydurma_cevap_vermez(self):
        self.assertEqual(self.istek(SAHIP, "GET", "asistan/oneriler")[1], {"oneriler": []})
        for yol, govde in (
            ("asistan/sor", {"soru": "Bu ay ne ödeyeceğim?"}),
            ("asistan/calismalar", {"soru": "Bu ay ne ödeyeceğim?"}),
            ("taslaklar", {"tur": "karar", "kod": "K-0002"}),
        ):
            durum, yanit, _ = self.istek(SAHIP, "POST", yol, govde)
            self.assertEqual((durum, yanit["kod"]), (409, "asistan-hazir-degil"), yol)


class TestHazirMetinProjeyeAittir(GercekSiteTesti):
    def test_hazir_metni_olmayan_proje_belge_ve_eposta_uretmez(self):
        durum, yanit, _ = self.istek(SAHIP, "GET", "crm/eposta/secenekler")
        self.assertEqual((durum, yanit["kitleler"], yanit["gonderim_hazir"]), (200, [], False))
        self.assertNotIn("Segika", str(yanit))
        for yontem, yol, govde in (
            ("GET", "crm/teklifler/TKL-0001/pdf", None),
            ("POST", "crm/eposta/onizle", {"tur": "tanitim", "kayit_turu": "aday", "kayit_kodu": "ADY-0001"}),
            ("POST", "crm/eposta/gonder", {"tur": "tanitim", "kayit_turu": "aday", "kayit_kodu": "ADY-0001"}),
        ):
            durum, yanit, _ = self.istek(SAHIP, yontem, yol, govde)
            self.assertEqual((durum, yanit["kod"]), (409, "hazir-metin-yok"), yol)

    def test_hazir_metni_olan_proje_etkilenmez(self):
        from sales_partner_core.crm import eposta

        self.assertTrue(eposta.hazir_metin_var("segika"))
        self.assertFalse(eposta.hazir_metin_var("istoc"))

    def test_destek_yanitinin_imzasi_projenin_adini_tasir(self):
        from sales_partner_core.crm import destek, eposta

        frappe.set_user(SAHIP)
        b = crm_baglami()
        ayar = eposta.ayar_belgesi(b.proje)
        ayar.firma_adi = ""
        kurum = eposta.imza_kurumu(b, ayar)
        self.assertEqual(kurum, frappe.db.get_value("SP Proje", b.proje, "ad"))
        govde, duz = destek._yanit_govdesi("Ayşe", "Merhaba", {"ad": "Murat"}, kurum)
        self.assertNotIn("Segika", govde + duz)


class TestKurulum(GercekSiteTesti):
    def test_eksik_kaynagi_acar_ve_ikinci_kez_calisinca_degistirmez(self):
        frappe.set_user("Administrator")
        frappe.db.set_value("CRM Lead", {"source": ("in", ["Web Form", "Other"])}, "source", None)
        for ad in ("Web Form", "Other"):
            frappe.db.delete("CRM Lead Source", {"name": ad})
        kurulum.eslesmeleri_kur()
        kurulum.eslesmeleri_kur()
        self.assertEqual(frappe.db.get_value("CRM Lead Source", "Web Form", "sp_kod"), "web-formu")
        self.assertEqual(frappe.db.get_value("CRM Lead Source", "Other", "sp_kod"), "diger")

    def test_satis_rolleri_urunu_okur_yalniz_yonetici_yazar(self):
        frappe.set_user("Administrator")
        # Frappe CRM 1.83 ve sonrası satış rollerine hazır izin verir. Önce hazır kurallar özel kurala kopyalanır.
        # Sonra satış kuralları silinir. Böylece her sürümde izni olmayan site denenir.
        setup_custom_perms("CRM Product")
        frappe.db.delete("Custom DocPerm", {"parent": "CRM Product", "role": ("like", "Sales%")})
        frappe.clear_cache(doctype="CRM Product")
        kurulum.urun_izinlerini_kur()
        sayi = frappe.db.count("Custom DocPerm", {"parent": "CRM Product"})
        kurulum.urun_izinlerini_kur()
        self.assertEqual(frappe.db.count("Custom DocPerm", {"parent": "CRM Product"}), sayi)
        izin = {p.role: (p.read, p.write, p.create, p.delete) for p in frappe.get_meta("CRM Product").permissions}
        self.assertEqual(izin["Sales Manager"], (1, 1, 1, 0))
        self.assertEqual(izin["Sales User"], (1, 0, 0, 0))
        self.assertIn("System Manager", izin)

    def test_eslesmeyen_durum_ve_kaynak(self):
        frappe.set_user("Administrator")
        ad = frappe.db.get_value("CRM Lead", {"sp_kod": "ADY-0001"})
        kaynak = next(k for k in frappe.get_all("CRM Lead Source", filters={"sp_kod": ("is", "not set")}, pluck="name"))
        frappe.db.set_value("CRM Lead", ad, {"status": "Nurture", "source": kaynak})
        frappe.set_user(SAHIP)
        aday = next(a for a in Depo(crm_baglami()).adaylar if a["kod"] == "ADY-0001")
        self.assertEqual((aday["durum"], aday["kaynak"]), ("gorusuluyor", "diger"))

    def test_her_kaynakla_aday_acilir(self):
        for sira, kod in enumerate(("web-formu", "tavsiye", "fuar", "telefon", "diger")):
            alanlar = {"ad": f"Deneme Kaynak{sira}", "kurum_adi": f"Kaynak Deneme {sira}", "kaynak": kod}
            durum, yanit, _ = self.istek(ORTAK, "POST", "crm/adaylar", {"alanlar": alanlar})
            self.assertEqual((durum, yanit["aday"]["kaynak"]), (201, kod), yanit)
