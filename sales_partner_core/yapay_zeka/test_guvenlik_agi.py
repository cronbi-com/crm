"""Ağ kilidinin Frappe tarafındaki testleri: hiçbir test gerçek sağlayıcıya gidemez.

Çalıştırma: `bench --site sales-partner.localhost run-tests --skip-before-tests --module sales_partner_core.yapay_zeka.test_guvenlik_agi`

Birinci güvenlik ağı test sınıfının kurduğu sahte taşıyıcıdır: `YzTesti.setUp`.
İkinci ağ ağ kilididir: gerçek taşıyıcının `gonder` işlevi testlerde hata verir. Kilit `cekirdek/sinama.py` dosyasındadır.
Bu dosya ikinci ağı dener. Test birinci ağı bilerek kaldırır ve isteğin ağa çıkmadan durduğunu gösterir.

Hiçbir test gerçek istek göndermez. Kilit bozulsa bile istek çıkmaz: testler `requests` kitaplığının yerine sahte modül koyar.
Saf testler `cekirdek/test_ag_kilidi.py` dosyasındadır.
"""

from __future__ import annotations

import ast
import subprocess
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

import frappe

import sales_partner_core
from sales_partner_core.crm.test_crm import SAHIP
from sales_partner_core.yapay_zeka import belge_isi, cagri
from sales_partner_core.yapay_zeka.cekirdek import sinama as ag
from sales_partner_core.yapay_zeka.cekirdek.test_ag_kilidi import sayan_kitaplik
from sales_partner_core.yapay_zeka.test_belge_isi import BelgeIsiTesti, pdf_uret
from sales_partner_core.yapay_zeka.test_frappe_tarafi import ANTHROPIC_TAMAM, SORU, kesinlestirmesiz, sahte_saglayici
from sales_partner_core.yapay_zeka.test_ozellikler import OzellikTesti, model_yaniti

ag.ag_kilidini_kur()

UYGULAMA = Path(sales_partner_core.__file__).resolve().parent
YAPAY_ZEKA = UYGULAMA / "yapay_zeka"
# Çalışan sunucuya gerçek HTTP isteği atan test dosyası. Sunucu ayrı bir süreçtir: ağ kilidi oraya uzanmaz.
HTTP_DOSYALARI = ("test_yz_http.py",)
KILIT_ISLEVI = "ag_kilidini_kur"
# Kilidi kuran dosyalar. Hepsi test yardımcısıdır ya da yalnız test çalıştırıcısının okuduğu kancadır.
KILIDI_KURAN_DOSYALAR = {
    "yapay_zeka/cekirdek/sinama.py",
    "yapay_zeka/cekirdek/__init__.py",
    "sinama.py",
    "hooks.py",
}
KANCA = "sales_partner_core.yapay_zeka.cekirdek.sinama.ag_kilidini_kur"


def uygulama_dosyalari() -> list:
    """Uygulamanın test olmayan Python dosyaları."""
    return [d for d in sorted(UYGULAMA.rglob("*.py")) if not d.name.startswith("test_") and "__pycache__" not in d.parts]


class TestAgKilidi(OzellikTesti):
    def test_kilit_her_yapay_zeka_testinde_kuruludur(self):
        self.assertTrue(ag.ag_kilidi_kurulu())

    def test_sahte_tasiyici_unutulursa_istek_aga_cikmadan_hata_verir(self):
        """Test birinci ağı kaldırır: taşıyıcı işlevi uygulamadaki gibi `None` döner. Katman gerçek taşıyıcıyı seçer."""
        aday = self.aday_ac()
        self.anahtar_kur()
        kimlik = frappe.get_all("SP YZ Anahtar", pluck="name")[0]
        gorulen: list = []
        istekler = [
            (SAHIP, "GET", f"aciklama/crm-aday/{aday['kod']}", None),
            (SAHIP, "GET", f"yapay-zeka/siradaki-adim/aday/{aday['kod']}", None),
            (SAHIP, "POST", "yapay-zeka/alan-onerisi", {"kayit_turu": "aday", "kayit_kodu": aday["kod"], "alan": "ihtiyac"}),
            (SAHIP, "POST", "asistan/sor", {"soru": SORU}),
            ("Administrator", "POST", f"yapay-zeka/anahtarlar/{kimlik}/dene", None),
        ]
        with patch.object(cagri, "tasiyici", lambda: None), patch.dict(sys.modules, {"requests": sayan_kitaplik(gorulen)}):
            for kullanici, yontem, yol, govde in istekler:
                with self.assertRaises(ag.GercekSaglayiciYasak, msg=yol) as yakalanan:
                    self.istek(kullanici, yontem, yol, govde)
                self.assertIn("gerçek sağlayıcıya", str(yakalanan.exception))
        # Kitaplığa hiç gidilmedi: hata bağlantı açılmadan önce verildi.
        self.assertEqual(gorulen, [])

    def test_sahte_tasiyici_calismaya_devam_eder(self):
        aday = self.aday_ac()
        self.anahtar_kur()
        model = {"neden": "Aday yeni açıldı ve henüz aranmadı.", "ozet": "Aday fuarda tanışıldı. Depo yazılımı arıyor.", "dayanak": [1]}
        with sahte_saglayici(model_yaniti(model)) as tasiyici:
            durum, cevap = self.istek(SAHIP, "GET", f"aciklama/crm-aday/{aday['kod']}")
        self.assertEqual((durum, cevap["uretim"], len(tasiyici.cagrilar)), (200, "model", 1), cevap)
        with sahte_saglayici(ag.yanit(200, ANTHROPIC_TAMAM)):
            durum, cevap = self.istek(SAHIP, "POST", "asistan/sor", {"soru": SORU})
        self.assertEqual((durum, cevap["uretim"]), (200, "model"), cevap)


class TestBelgeAgKilidi(BelgeIsiTesti):
    def test_belge_isi_sahte_tasiyici_unutulursa_istek_aga_cikmadan_hata_verir(self):
        """Belge parçaları iş parçacıklarında gönderilir. Kilidin hatası parça hatası gibi yutulmaz."""
        kod = self.planla(self.dosya("sozlesme.pdf", pdf_uret(6)))["kod"]
        self.assertEqual(self.baslat(kod)[0], 202)
        gorulen: list = []
        with kesinlestirmesiz(), patch.object(cagri, "tasiyici", lambda: None), patch.dict(sys.modules, {"requests": sayan_kitaplik(gorulen)}):
            with self.assertRaises(ag.GercekSaglayiciYasak):
                belge_isi.calistir(kod)
        self.assertEqual(gorulen, [])
        # İş "tamam" görünmez: kilit sessizce yutulmadı.
        frappe.set_user("Administrator")
        self.assertNotEqual(frappe.db.get_value(belge_isi.ISI, kod, "durum"), "tamam")


class TestKilidiAtlayanDosya(unittest.TestCase):
    """Yapay zekâ paketlerindeki bir test dosyası kilidi atlarsa bu testler kalır."""

    def test_yapay_zeka_test_dosyalari_kilidi_atlamaz(self):
        self.assertEqual(ag.ag_kilidi_ihlalleri(YAPAY_ZEKA, http_dosyalari=HTTP_DOSYALARI), [])
        self.assertEqual(ag.ag_kilidi_ihlalleri(YAPAY_ZEKA / "cekirdek"), [])
        self.assertEqual(ag.ag_kilidi_ihlalleri(UYGULAMA / "asistan"), [])
        # Denetim gerçekten dosya buldu mu? Klasör boşsa denetim hiçbir şey kanıtlamaz.
        self.assertGreaterEqual(len(list(YAPAY_ZEKA.glob("test_*.py"))), 8)
        self.assertGreaterEqual(len(list((YAPAY_ZEKA / "cekirdek").glob("test_*.py"))), 11)

    def test_ortak_test_yardimcilari_kilidi_kurar(self):
        """Yönlendirici yardımcısı ve CRM testlerinin ortak sınıfı yüklenince kilit kurulur. Öteki paketlerin testleri de korunur."""
        for yol in ("sinama.py", "crm/test_crm.py"):
            agac = ast.parse((UYGULAMA / yol).read_text(encoding="utf-8"))
            cagrilar = [d.value.func for d in agac.body if isinstance(d, ast.Expr) and isinstance(d.value, ast.Call)]
            adlar = {getattr(c, "id", None) or getattr(c, "attr", None) for c in cagrilar}
            self.assertIn(KILIT_ISLEVI, adlar, yol)

    def test_test_calistiricisinin_kancasi_kilidi_kurar(self):
        self.assertIn(KANCA, frappe.get_hooks("before_tests", app_name="sales_partner_core"))
        self.assertIs(frappe.get_attr(KANCA), ag.ag_kilidini_kur)


class TestUygulamaKodu(unittest.TestCase):
    """Kilit yalnız testlerde vardır. Uygulama kodu kilidi kurmaz ve test yardımcısını yüklemez."""

    def test_uygulama_dosyalari_kilidi_kurmaz(self):
        kuranlar = {str(d.relative_to(UYGULAMA)) for d in uygulama_dosyalari() if KILIT_ISLEVI in d.read_text(encoding="utf-8")}
        self.assertEqual(kuranlar, KILIDI_KURAN_DOSYALAR)

    def test_uygulama_dosyalari_yonlendirici_yardimcisini_yuklemez(self):
        yukleyenler = []
        for dosya in uygulama_dosyalari():
            for dugum in ast.walk(ast.parse(dosya.read_text(encoding="utf-8"))):
                if isinstance(dugum, ast.ImportFrom) and dugum.module == "sales_partner_core" and "sinama" in [a.name for a in dugum.names]:
                    yukleyenler.append(dosya.name)
                if isinstance(dugum, ast.ImportFrom) and dugum.module == "sales_partner_core.sinama":
                    yukleyenler.append(dosya.name)
                if isinstance(dugum, ast.Import) and "sales_partner_core.sinama" in [a.name for a in dugum.names]:
                    yukleyenler.append(dosya.name)
        self.assertEqual(yukleyenler, [])

    def test_kilit_uygulama_surecinde_kurulu_degildir(self):
        """Yeni bir süreç siteyi açar ve yönlendiriciyi yükler: web isteğinin yüklediği dosyalar yüklenir.

        O süreçte gerçek taşıyıcının `gonder` işlevi asıl işlevdir. Taşıyıcı seçimi de uygulamadaki gibidir: `None`.
        """
        kod = (
            "import sys\n"
            "import frappe\n"
            f"frappe.init(site={frappe.local.site!r}, sites_path={frappe.local.sites_path!r})\n"
            "import sales_partner_core.rest\n"
            "from sales_partner_core.yapay_zeka import cagri\n"
            "from sales_partner_core.yapay_zeka.cekirdek import tasima\n"
            "islev = tasima.IstekTasiyici.__dict__['gonder']\n"
            "assert islev.__module__ == tasima.__name__, islev.__module__\n"
            "assert islev.__qualname__ == 'IstekTasiyici.' + islev.__name__, islev.__qualname__\n"
            "assert cagri.tasiyici() is None\n"
            "yuklu = [ad for ad in sys.modules if ad.endswith('.sinama') or '.test_' in ad]\n"
            "assert not yuklu, yuklu\n"
            "print('kilit yok')\n"
        )
        sonuc = subprocess.run([sys.executable, "-c", kod], capture_output=True, text=True, timeout=120)
        self.assertEqual((sonuc.returncode, sonuc.stdout.strip().splitlines()[-1:]), (0, ["kilit yok"]), sonuc.stderr[-1200:])
