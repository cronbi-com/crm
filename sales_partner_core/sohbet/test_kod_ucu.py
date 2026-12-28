"""`POST /sohbet/kod` ucunun Frappe üstündeki testleri. Hiçbir test sohbet sitesine gerçek istek atmaz.

Kabul cümlesi: Giriş yapmış kişi yalnız kendisi için kod alır. Kod dışında hiçbir ayrıntı yanıta çıkmaz.
"""

import json
import unittest
from unittest.mock import patch

try:
    import frappe
except ImportError as hata:
    raise unittest.SkipTest("Bu testler Frappe ister. Bench ile çalıştırın.") from hata

import requests
from frappe.tests.utils import FrappeTestCase

from sales_partner_core import sinama
from sales_partner_core.sohbet import ayarlar, gonderici, imza, kod_ucu

KISI = "murat@ornek.test"
OTEKI = "seda.ozdemir.istoc@localhost.test"
PANEL = "https://panel.ornek.test"
SIR = "yalniz-test-icin-imza-anahtari"
KOD = "k" * 43


class SahteYanit:
    def __init__(self, durum=200, govde=None):
        self.status_code = durum
        self._govde = govde if govde is not None else {"message": {"code": KOD}}

    def json(self):
        if isinstance(self._govde, Exception):
            raise self._govde
        return self._govde


class TestKodUcu(FrappeTestCase):
    def setUp(self):
        frappe.set_user("Administrator")
        # Her test yazdığını geri alır. Kapatılan kullanıcı sonraki teste kapalı kalmaz.
        frappe.db.savepoint("sohbet_testi")
        self.ayarla()
        for kisi in (KISI, OTEKI):
            frappe.cache.delete(kod_ucu.sayac_adi(kisi))
        frappe.set_user(KISI)

    def tearDown(self):
        frappe.set_user("Administrator")
        frappe.db.rollback(save_point="sohbet_testi")
        frappe.clear_document_cache("SP Sohbet Ayarlari", "SP Sohbet Ayarlari")
        for kisi in (KISI, OTEKI):
            frappe.cache.delete(kod_ucu.sayac_adi(kisi))

    def ayarla(self, **degisen):
        ayar = frappe.get_doc("SP Sohbet Ayarlari")
        ayar.update(
            {
                "sohbet_adresi": "https://chat.ornek.test",
                "sohbet_ic_adresi": "",
                "sohbet_kaynagi": "crm-deneme",
                "sohbet_panel_adresi": PANEL,
                "sohbet_imza_anahtari": SIR,
                **degisen,
            }
        )
        ayar.save(ignore_permissions=True)

    def iste(self, yanit=None, govde=None, sorgu=None, basliklar=None):
        gonder = patch.object(kod_ucu.requests, "post", side_effect=[yanit if yanit is not None else SahteYanit()])
        with gonder as cagri:
            sonuc = sinama.cagir("POST", "sohbet/kod", govde=govde, sorgu=sorgu, basliklar=basliklar)
        return sonuc, cagri

    def test_kod_yalniz_govdede_doner_ve_onbellege_alinmaz(self):
        (durum, govde, basliklar), cagri = self.iste(basliklar={"Origin": PANEL})
        self.assertEqual([durum, govde], [200, {"kod": KOD, "adres": "https://chat.ornek.test"}])
        self.assertEqual(basliklar["Cache-Control"], "no-store")
        self.assertNotIn("X-Ornek-Veri", basliklar)
        self.assertEqual(cagri.call_args.args[0], "https://chat.ornek.test/api/method/cronbi_chat.sso.exchange.issue_code")
        self.assertEqual([cagri.call_args.kwargs["timeout"], cagri.call_args.kwargs["allow_redirects"]], [10, False])

    def test_ic_adres_yalniz_istekte_kullanilir_tarayiciya_donmez(self):
        frappe.set_user("Administrator")
        self.ayarla(sohbet_ic_adresi="http://host.docker.internal:8520/")
        frappe.set_user(KISI)
        (durum, govde, _), cagri = self.iste()
        self.assertEqual([durum, govde], [200, {"kod": KOD, "adres": "https://chat.ornek.test"}])
        self.assertEqual(cagri.call_args.args[0], "http://host.docker.internal:8520" + kod_ucu.KOD_YOLU)

    def test_yabanci_sifresiz_ic_adres_kaydedilmez(self):
        frappe.set_user("Administrator")
        with self.assertRaises(frappe.ValidationError):
            self.ayarla(sohbet_ic_adresi="http://chat.ornek.test")

    def test_istek_imzalidir_ve_kisi_oturumdan_gelir(self):
        _, cagri = self.iste(govde={"email": OTEKI, "kullanici": OTEKI}, sorgu={"email": OTEKI})
        ham, basliklar = cagri.call_args.kwargs["data"], cagri.call_args.kwargs["headers"]
        gonderilen = json.loads(ham)
        self.assertEqual([gonderilen["email"], gonderilen["origin"], gonderilen["purpose"]], [KISI, PANEL, "sso.issue"])
        self.assertNotIn(OTEKI, ham.decode())
        self.assertEqual(gonderilen["request_id"], basliklar[imza.BASLIK_OLAY])
        self.assertEqual(
            basliklar[imza.BASLIK_IMZA],
            imza.imzala(SIR, "crm-deneme", basliklar[imza.BASLIK_ZAMAN], basliklar[imza.BASLIK_OLAY], ham),
        )

    def test_her_panel_kendi_adresi_icin_kod_alir(self):
        frappe.set_user("Administrator")
        self.ayarla(sohbet_panel_adresi=f"{PANEL}/\n\n  https://IKINCI.ornek.test\n{PANEL}")
        self.assertEqual(frappe.db.get_single_value("SP Sohbet Ayarlari", "sohbet_panel_adresi"), f"{PANEL}\nhttps://ikinci.ornek.test")
        frappe.set_user(KISI)
        for kaynak, beklenen in ((None, PANEL), (PANEL, PANEL), ("https://ikinci.ornek.test", "https://ikinci.ornek.test")):
            (durum, _, _), cagri = self.iste(basliklar={"Origin": kaynak} if kaynak else None)
            self.assertEqual([durum, json.loads(cagri.call_args.kwargs["data"])["origin"]], [200, beklenen])
        (durum, _, _), cagri = self.iste(basliklar={"Origin": "https://ucuncu.ornek.test"})
        self.assertEqual([durum, cagri.call_count], [404, 0])

    def test_adreslerden_biri_bozuksa_ayar_kaydedilmez(self):
        frappe.set_user("Administrator")
        for bozuk in ("http://ikinci.ornek.test", "https://ikinci.ornek.test/yol", "ikinci"):
            with self.assertRaises(frappe.ValidationError):
                self.ayarla(sohbet_panel_adresi=f"{PANEL}\n{bozuk}")

    def test_her_istegin_kimligi_yenidir(self):
        kimlikler = {self.iste()[1].call_args.kwargs["headers"][imza.BASLIK_OLAY] for _ in range(3)}
        self.assertEqual(len(kimlikler), 3)

    def test_misafir_401_alir_ve_istek_gitmez(self):
        frappe.set_user("Guest")
        (durum, govde, _), cagri = self.iste()
        self.assertEqual([durum, govde["kod"], cagri.call_count], [401, "oturum-yok", 0])

    def test_site_yoneticisi_nedeni_ogrenir_ve_istek_gitmez(self):
        frappe.set_user("Administrator")
        (durum, govde, basliklar), cagri = self.iste()
        self.assertEqual(
            [durum, govde, cagri.call_count],
            [403, {"kod": "site-yoneticisi", "mesaj": "Bu hesapla sohbete girilmez. Kendi hesabınızla girin."}, 0],
        )
        self.assertEqual(basliklar["Cache-Control"], "no-store")

    def test_ayar_eksikse_yalniz_sistem_yoneticisi_nedeni_okur(self):
        self.addCleanup(frappe.clear_cache, user=OTEKI)
        frappe.set_user("Administrator")
        self.ayarla(sohbet_adresi="")
        frappe.get_doc("User", OTEKI).add_roles("System Manager")
        for yonetici in ("Administrator", OTEKI):
            frappe.set_user(yonetici)
            (durum, govde, _), cagri = self.iste()
            self.assertEqual([yonetici, durum, govde["kod"], cagri.call_count], [yonetici, 403, "ayar-eksik", 0])
        frappe.set_user(KISI)
        (durum, govde, _), _ = self.iste()
        self.assertEqual([durum, govde], [404, b""])

    def test_kapali_kullanici_kod_alamaz(self):
        frappe.db.set_value("User", KISI, "enabled", 0)
        (durum, _, _), cagri = self.iste()
        self.assertEqual([durum, cagri.call_count], [401, 0])

    def test_eksik_ayarda_govdesiz_404_doner_ve_istek_gitmez(self):
        for alan in ("sohbet_adresi", "sohbet_kaynagi", "sohbet_panel_adresi"):
            frappe.set_user("Administrator")
            self.ayarla(**{alan: ""})
            frappe.set_user(KISI)
            (durum, govde, _), cagri = self.iste()
            self.assertEqual([alan, durum, govde, cagri.call_count], [alan, 404, b"", 0])

    def test_anahtar_yoksa_govdesiz_404_doner(self):
        with patch.object(ayarlar, "get_decrypted_password", return_value=None):
            (durum, govde, _), cagri = self.iste()
        self.assertEqual([durum, govde, cagri.call_count], [404, b"", 0])

    def test_baska_kaynaktan_gelen_istek_reddedilir(self):
        for kaynak in ("https://kotu.ornek.test", "null"):
            (durum, govde, _), cagri = self.iste(basliklar={"Origin": kaynak})
            self.assertEqual([durum, govde, cagri.call_count], [404, b"", 0])

    def test_sohbet_sitesi_reddederse_govdesiz_404_doner(self):
        for durum_kodu in (302, 400, 401, 403, 404, 417):
            (durum, govde, basliklar), _ = self.iste(SahteYanit(durum_kodu, {"message": "gizli neden"}))
            self.assertEqual([durum_kodu, durum, govde, basliklar["Cache-Control"]], [durum_kodu, 404, b"", "no-store"])

    def test_sohbet_sitesine_ulasilamazsa_govdesiz_503_doner(self):
        """Panel 404'ü “izin yok” sayar ve sohbeti kapatır. Geçici arızada kişinin yarım yazısı silinmemeli."""
        gecici = [
            *(SahteYanit(durum, {"message": f"gizli neden {PANEL}"}) for durum in (408, 429, 500, 502, 503, 504)),
            requests.ConnectionError(f"https://chat.ornek.test bağlantı yok {SIR}"),
            requests.Timeout("https://chat.ornek.test süre doldu"),
            SahteYanit(200, {"message": {}}),
            SahteYanit(200, {"message": {"code": 7}}),
            SahteYanit(200, {"message": {"code": "kısa"}}),
            SahteYanit(200, ["liste"]),
            SahteYanit(200, ValueError("json değil")),
        ]
        for yanit in gecici:
            (durum, govde, basliklar), _ = self.iste(yanit)
            self.assertEqual([durum, govde, basliklar["Cache-Control"]], [503, b"", "no-store"], repr(yanit))
            self.assertNotIn("chat.ornek.test", str(basliklar))

    def test_gecici_arizada_bekleyen_bildirim_gonderilmez(self):
        with patch.object(gonderici, "bekleyen_varsa_gonder") as gonder:
            self.iste(requests.Timeout("süre doldu"))
        gonder.assert_not_called()

    def test_siniri_asan_kisi_bekler_oteki_kisi_beklemez(self):
        for _ in range(kod_ucu.ISTEK_SINIRI):
            self.assertEqual(self.iste()[0][0], 200)
        (durum, govde, _), cagri = self.iste()
        self.assertEqual([durum, govde["kod"], cagri.call_count], [429, "cok-istek", 0])
        self.assertLessEqual(frappe.cache.ttl(kod_ucu.sayac_adi(KISI)), 600)
        self.assertGreater(frappe.cache.ttl(kod_ucu.sayac_adi(KISI)), 0)
        frappe.set_user(OTEKI)
        self.assertEqual(self.iste()[0][0], 200)

    def test_get_istegi_kabul_edilmez(self):
        self.assertEqual(sinama.cagir("GET", "sohbet/kod")[0], 405)

    def test_ayari_yalniz_sistem_yoneticisi_acar_ve_anahtar_okunamaz(self):
        self.assertFalse(frappe.has_permission("SP Sohbet Ayarlari", "read", user=KISI))
        frappe.set_user("Administrator")
        ayar = frappe.get_doc("SP Sohbet Ayarlari")
        self.assertNotIn(SIR, frappe.as_json(ayar.as_dict()))
        with self.assertRaises(frappe.PermissionError):
            ayar.get_password("sohbet_imza_anahtari")

    def test_bozuk_adres_kaydedilmez(self):
        frappe.set_user("Administrator")
        for adres in ("chat.ornek.test", "https://chat.ornek.test/yol", "ftp://chat.ornek.test", "http://chat.ornek.test", "https://a:b@chat.ornek.test"):
            with self.assertRaises(frappe.ValidationError, msg=adres):
                self.ayarla(sohbet_adresi=adres)
        self.ayarla(sohbet_adresi="http://chat.localhost:8520/")
        self.assertEqual(frappe.db.get_single_value("SP Sohbet Ayarlari", "sohbet_adresi"), "http://chat.localhost:8520")

    def test_kod_verilince_bekleyen_bildirimler_gonderilir(self):
        for yanit, beklenen in ((SahteYanit(), 1), (SahteYanit(401, {}), 0)):
            with self.subTest(durum=yanit.status_code), patch.object(gonderici, "bekleyen_varsa_gonder") as gonder:
                self.iste(yanit)
                self.assertEqual(gonder.call_count, beklenen)
