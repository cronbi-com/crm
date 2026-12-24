"""Frappe'nin kendi asistanına (Flow) verilen araçlar.

Çalıştırma: `bench --site sales-partner.localhost run-tests --module sales_partner_core.yapay_zeka.test_flow_araclari`

Bu sitede Frappe 15 çalışır ve `frappe.flow` yoktur. Test, o modülün yerine küçük bir taklit koyar.
Taklit yalnız kayıt işaretini (`tool`) taklit eder. Araçların içi gerçek iş kurallarıyla çalışır.
Gerçek bir Frappe 16 sitesinde çalıştırılmadı.
"""

from __future__ import annotations

import importlib
import sys
import types
from dataclasses import dataclass
from unittest.mock import patch

import frappe

from sales_partner_core import hooks, sinama
from sales_partner_core.crm.test_crm import ORTAK, SAHIP, CrmTesti
from sales_partner_core.yapay_zeka.cekirdek.sinama import ag_kilidini_kur

ag_kilidini_kur()


@dataclass
class SahteBaglam:
    session_id: str = "oturum-1"
    read_only: bool = False


class SahteArac:
    def __init__(self, islev, secenekler):
        self.islev, self.secenekler, self.name = islev, secenekler, secenekler.get("name") or islev.__name__

    def __call__(self, *girdiler, **adli):
        return self.islev(*girdiler, **adli)


def sahte_tool(islev=None, **secenekler):
    if islev is not None:
        return SahteArac(islev, {})
    return lambda asil: SahteArac(asil, secenekler)


class TestFlowAraclari(CrmTesti):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        modul = types.ModuleType("frappe.flow")
        modul.tool, modul.ToolContext = sahte_tool, SahteBaglam
        cls._yama = patch.dict(sys.modules, {"frappe.flow": modul})
        cls._yama.start()
        sys.modules.pop("sales_partner_core.yapay_zeka.flow_araclari", None)
        cls.araclar = importlib.import_module("sales_partner_core.yapay_zeka.flow_araclari")

    @classmethod
    def tearDownClass(cls):
        sys.modules.pop("sales_partner_core.yapay_zeka.flow_araclari", None)
        cls._yama.stop()
        super().tearDownClass()

    def not_sayisi(self) -> int:
        return frappe.db.count("FCRM Note")

    def test_kancadaki_her_yol_bir_araci_gosterir(self):
        adlar = [yol.rsplit(".", 1)[1] for yol in hooks.flow_tools]
        self.assertEqual(tuple(adlar), self.araclar.ARACLAR)
        for yol in hooks.flow_tools:
            modul_adi, ad = yol.rsplit(".", 1)
            self.assertEqual(modul_adi, "sales_partner_core.yapay_zeka.flow_araclari")
            self.assertIsInstance(getattr(self.araclar, ad), SahteArac)

    def test_yazan_arac_insan_onayi_ister_okuyan_arac_istemez(self):
        for ad in self.araclar.ARACLAR:
            secenekler = getattr(self.araclar, ad).secenekler
            yazan = ad in self.araclar.YAZAN_ARACLAR
            # Flow'un "Auto" kipinde onayı yardımcı model verir. `needs_user` insanı zorunlu kılar.
            self.assertEqual((bool(secenekler.get("requires_confirmation")), bool(secenekler.get("needs_user"))), (yazan, yazan), ad)
            self.assertTrue(getattr(self.araclar, ad).islev.__doc__, ad)

    def test_yazan_arac_kullanici_onayi_olmadan_yazmaz(self):
        self.ol(SAHIP)
        once = self.not_sayisi()
        girdi = {"kayit_turu": "aday", "kayit_kodu": "ADY-0001", "metin": "Asistanın eklediği not."}
        for kip in ("Auto", "Auto-approve", None):
            with patch.object(self.araclar, "oturum_kipi", lambda ctx, kip=kip: kip):
                cevap = self.araclar.crm_not_ekle(**girdi, ctx=SahteBaglam())
            self.assertEqual((cevap["kod"], cevap["hata"]), ("onay-gerekli", self.araclar.ONAY_GEREKLI), kip)
        with patch.object(self.araclar, "oturum_kipi", lambda ctx: "Ask"):
            salt_okunur = self.araclar.crm_not_ekle(**girdi, ctx=SahteBaglam(read_only=True))
        self.assertEqual(salt_okunur["hata"], self.araclar.SALT_OKUNUR)
        self.assertEqual(self.not_sayisi(), once)
        # Kullanıcının kendisi onayladığında not eklenir.
        with patch.object(self.araclar, "oturum_kipi", lambda ctx: "Ask"):
            eklenen = self.araclar.crm_not_ekle(**girdi, ctx=SahteBaglam())
        self.assertNotIn("hata", eklenen)
        self.assertEqual(self.not_sayisi(), once + 1)

    def test_araclar_kullanicinin_projesiyle_ve_izniyle_calisir(self):
        self.ol(SAHIP)
        kendi = self.araclar.crm_ara("ADY-0001", ctx=SahteBaglam())
        self.assertNotIn("hata", kendi)
        self.assertIn("ADY-0001", str(kendi))
        # Öteki projenin kullanıcısı bu projenin kaydını bulamaz ve o kayda not ekleyemez.
        ikinci = sinama.ikinci_proje_kur()
        frappe.set_user(ikinci["sahip"])
        self.assertNotIn("ADY-0001", str(self.araclar.crm_ara("ADY-0001", ctx=SahteBaglam())))
        once = self.not_sayisi()
        with patch.object(self.araclar, "oturum_kipi", lambda ctx: "Ask"):
            cevap = self.araclar.crm_not_ekle("aday", "ADY-0001", "Sızma notu.", ctx=SahteBaglam())
        self.assertIn("hata", cevap)
        self.assertEqual(self.not_sayisi(), once)
        # Oturumu olmayan çağrı reddedilir.
        frappe.set_user("Guest")
        self.assertEqual(self.araclar.crm_ara("ADY", ctx=SahteBaglam())["kod"], "oturum-yok")

    def test_hakedis_araci_kuralli_cevabi_kullanicinin_kapsamiyla_verir(self):
        self.ol(ORTAK)
        cevap = self.araclar.hakedis_sor("Bu ay ne kadar kazandım?", ctx=SahteBaglam())
        self.assertEqual(cevap["uretim"], "kural")
        self.assertTrue(cevap["cevap"])

    def test_bu_sitede_flow_yoktur_ve_uygulama_o_dosyayi_yuklemez(self):
        import pathlib

        kok = pathlib.Path(frappe.get_app_path("sales_partner_core"))
        icerenler = [str(d.relative_to(kok)) for d in kok.rglob("*.py") if "flow_araclari" in d.read_text() and d.name not in ("flow_araclari.py", "test_flow_araclari.py", "hooks.py")]
        self.assertEqual(icerenler, [])
