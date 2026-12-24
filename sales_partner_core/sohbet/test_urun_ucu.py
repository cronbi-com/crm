"""`POST /sohbet/urunler` ucunun Frappe üstündeki testleri.

Kabul cümlesi: Ucu yalnız ortak anahtarı bilen sohbet sitesi çağırabilir. Bir imza yalnız bir kez ve
yalnız ürün araması için geçerlidir.
"""

import json
import time
import unittest
import uuid
from unittest.mock import patch

try:
    import frappe
except ImportError as hata:
    raise unittest.SkipTest("Bu testler Frappe ister. Bench ile çalıştırın.") from hata

from frappe.tests.utils import FrappeTestCase

from sales_partner_core import sinama
from sales_partner_core.sohbet import imza, urun_ucu, urunler

SIR = "yalniz-test-icin-imza-anahtari"
KAYNAK = "crm-deneme"
URUN = {"kind": "item", "code": "K-1", "title": "Kalem", "price": "", "stock": "", "image": "", "link": "https://a.test/k"}


class TestUrunUcu(FrappeTestCase):
    def setUp(self):
        frappe.set_user("Administrator")
        frappe.db.savepoint("urun_ucu_testi")
        self.addCleanup(self.geri_al)
        self.ayarla()
        frappe.set_user("Guest")

    def geri_al(self):
        frappe.set_user("Administrator")
        frappe.db.rollback(save_point="urun_ucu_testi")
        frappe.clear_document_cache("SP Sohbet Ayarlari", "SP Sohbet Ayarlari")

    def ayarla(self, **degisen):
        ayar = frappe.get_doc("SP Sohbet Ayarlari")
        ayar.update(
            {
                "sohbet_adresi": "https://chat.ornek.test",
                "sohbet_ic_adresi": "",
                "sohbet_kaynagi": KAYNAK,
                "sohbet_panel_adresi": "https://panel.ornek.test",
                "sohbet_imza_anahtari": SIR,
                **degisen,
            }
        )
        ayar.save(ignore_permissions=True)

    def govde(self, **degisen):
        return {"purpose": "products.search", "request_id": str(uuid.uuid4()), "query": "kalem", "limit": 5, **degisen}

    def basliklar(self, govde, sir=SIR, kaynak=KAYNAK, kimlik=None, simdi=None):
        kimlik = kimlik or str(govde.get("request_id"))
        return imza.istek_basliklari(kaynak, sir, kimlik, json.dumps(govde).encode(), simdi)

    def iste(self, govde=None, basliklar=None):
        govde = self.govde() if govde is None else govde
        with patch.object(urunler, "ara", return_value=[URUN]) as arama:
            sonuc = sinama.cagir("POST", "sohbet/urunler", govde, basliklar=basliklar or self.basliklar(govde))
        return sonuc, arama

    def reddet(self, durum, *girdiler, **adli):
        (gelen, govde, basliklar), arama = self.iste(*girdiler, **adli)
        self.assertEqual(gelen, durum)
        self.assertFalse(govde)
        self.assertEqual(basliklar["Cache-Control"], "no-store")
        arama.assert_not_called()

    def test_imzali_istek_urunleri_alir(self):
        (durum, govde, basliklar), arama = self.iste(self.govde(project="istoc"))
        self.assertEqual([durum, govde], [200, {"products": [URUN]}])
        self.assertEqual(basliklar["Cache-Control"], "no-store")
        arama.assert_called_once_with("kalem", "istoc", 5)

    def test_metin_ve_proje_bos_olabilir(self):
        _, arama = self.iste({"purpose": "products.search", "request_id": "ornek-istek-1" + uuid.uuid4().hex})
        arama.assert_called_once_with("", None, urunler.EN_COK_URUN)

    def test_yanlis_imza_kaynak_ve_zaman_reddedilir(self):
        govde = self.govde()
        self.reddet(401, govde, self.basliklar(govde, sir="baska-anahtar"))
        self.reddet(401, govde, self.basliklar(govde, kaynak="baska-kaynak"))
        self.reddet(401, govde, self.basliklar(govde, simdi=time.time() - 301))
        self.reddet(401, govde, self.basliklar(govde, simdi=time.time() + 301))
        self.reddet(401, govde, {"X-Ornek": "1"})
        self.reddet(401, govde, {**self.basliklar(govde), "X-Cronbi-Signature": "v1=\xe7"})
        self.reddet(401, govde, {**self.basliklar(govde), "X-Cronbi-Timestamp": "dun"})

    def test_degisen_govde_reddedilir(self):
        govde = self.govde()
        self.reddet(401, {**govde, "query": "defter"}, self.basliklar(govde))

    def test_ayni_istek_ikinci_kez_kabul_edilmez(self):
        govde = self.govde()
        basliklar = self.basliklar(govde)
        self.assertEqual(self.iste(govde, basliklar)[0][0], 200)
        self.reddet(401, govde, basliklar)

    def test_baska_is_icin_atilan_imza_gecmez(self):
        self.reddet(400, self.govde(purpose="sso.issue"))
        olay = {"event_id": "olay-1", "type": "ticket.created"}
        self.reddet(400, olay, self.basliklar(olay, kimlik="olay-1"))
        govde = self.govde()
        self.reddet(400, govde, self.basliklar(govde, kimlik="baska-kimlik"))

    def test_gecersiz_girdi_reddedilir(self):
        bozuklar = [{"query": 5}, {"query": "a" * 201}, {"project": []}, {"project": "p" * 141}, {"request_id": "a b"}]
        bozuklar += [{"limit": sinir} for sinir in (0, 11, True, "5")]
        for bozuk in bozuklar:
            self.reddet(400, self.govde(**bozuk))
        self.reddet(400, [1], self.basliklar({"request_id": "liste-1"}) | imza.istek_basliklari(KAYNAK, SIR, "liste-1", b"[1]"))

    def test_buyuk_govde_okunmaz(self):
        self.reddet(413, self.govde(ek="a" * 4096))

    def test_ayar_bossa_uc_yok_gibi_davranir(self):
        frappe.set_user("Administrator")
        self.ayarla(sohbet_kaynagi="")
        frappe.set_user("Guest")
        self.reddet(404)

    def test_uzun_suren_sorgu_503_doner(self):
        govde = self.govde()
        hata = frappe.db.OperationalError(1969, "Query execution was interrupted (max_statement_time exceeded)")
        with patch.object(urunler, "ara", side_effect=hata):
            durum, yanit, _ = sinama.cagir("POST", "sohbet/urunler", govde, basliklar=self.basliklar(govde))
        self.assertEqual(durum, 503)
        self.assertFalse(yanit)
