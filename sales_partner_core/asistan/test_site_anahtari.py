"""Site ayarındaki OpenAI anahtarıyla yazılan cevabın testleri (`yapay_zeka.py`).

OpenAI burada gerçekten çağrılmaz. İstekler taklit edilen bir servise gider.
Her test yazdığını geri alır.
"""

import copy
import json
from types import SimpleNamespace
from unittest.mock import patch

import frappe

from sales_partner_core.asistan import calisma, gercek, yapay_zeka
from sales_partner_core.asistan import gercek_araclar as araclar
from sales_partner_core.baglam import baglam_al
from sales_partner_core.crm.test_crm import OPERASYON, ORTAK, SAHIP
from sales_partner_core.crm.test_gercek_site import GercekSiteTesti
from sales_partner_core.yapay_zeka.cekirdek import hatalar
from sales_partner_core.yapay_zeka.cekirdek.havuz import Kullanilabilirlik
from sales_partner_core.yapay_zeka.cekirdek.sinama import ag_kilidini_kur
from sales_partner_core.yapay_zeka.depo import FrappeDeposu

# Ağ kilidi: bu dosyadaki hiçbir test gerçek yapay zekâ sağlayıcısına gidemez.
ag_kilidini_kur()

YEDI_ARAC = {"aday_ara", "firsat_ara", "gorev_listele", "kayit_oku", "satis_raporu", "hakedis_ozeti", "karar_listele"}
ANAHTAR = "sk-test-anahtari"
# Servisin beklenmeyen biçimdeki yanıtları.
BOZUK = ([], {}, {"output": None}, {"output": ["x"]}, {"output": [{"type": "message"}]}, {"output": [{"type": "function_call"}]})


def yazi(metin: str) -> dict:
    return {"output": [{"type": "message", "content": [{"type": "output_text", "text": metin}]}]}


def arac(ad: str, **girdi) -> dict:
    return {"output": [{"type": "function_call", "id": "fc_1", "call_id": "c1", "name": ad, "arguments": json.dumps(girdi)}]}


class SahteServis:
    """OpenAI yerine geçer. Yanıtları sırayla verir ve gelen istekleri saklar. Sayı verilirse o HTTP kodu döner."""

    def __init__(self, *yanitlar):
        self.yanitlar, self.istekler = list(yanitlar), []

    def __call__(self, adres, json, headers, timeout):
        self.istekler.append(copy.deepcopy(json))
        self.basliklar = headers
        yanit = self.yanitlar.pop(0) if len(self.yanitlar) > 1 else self.yanitlar[0]
        if isinstance(yanit, Exception):
            raise yanit
        kod = yanit if isinstance(yanit, int) else 200
        return SimpleNamespace(status_code=kod, text=f"hata {ANAHTAR}", json=lambda: yanit)


class AsistanTesti(GercekSiteTesti):
    def setUp(self):
        super().setUp()
        # Asistan her olayı kalıcı yazar. Testte yazılanlar geri alınabilsin diye kalıcı yazma ve geri alma durur.
        # Ayar ekranında sağlayıcı yokmuş gibi davranır. Yerel sitedeki gerçek anahtar testin sonucunu değiştirmez.
        yama = patch.object(FrappeDeposu, "saglayicilar", lambda _: [])
        yama.start()
        self.addCleanup(yama.stop)
        for hedef, ad in ((frappe.db, "commit"), (frappe.db, "rollback"), (frappe, "enqueue"), (yapay_zeka.time, "sleep")):
            yama = patch.object(hedef, ad)
            yama.start()
            self.addCleanup(yama.stop)

    def calistir(self, kullanici, soru, servis=None, **ek):
        """Soruyu çalışma ucundan sorar ve işi hemen yürütür. Servis yoksa sitede anahtar da yoktur."""
        frappe.set_user(kullanici)
        kod = calisma.baslat({"soru": soru, **ek}, None)["kod"]
        ayar = {"openai_api_key": ANAHTAR if servis else None}
        with patch.dict(frappe.local.conf, ayar), patch.object(yapay_zeka.requests, "post", servis):
            calisma.yurut(kod)
        frappe.set_user(kullanici)
        return kod, calisma.olaylar(kod, 0)[0]

    @staticmethod
    def metin(olaylar) -> str:
        return "".join(o["parca"] for o in olaylar if o["tur"] == "metin")

    @staticmethod
    def adimlar(olaylar) -> list:
        return [(o["adim"]["adim_no"], o["adim"]["arac"], o["adim"]["durum"]) for o in olaylar if o["tur"] == "adim"]


class TestSiteAnahtari(AsistanTesti):
    def test_adim_metin_ve_kaynak_olay_olur(self):
        servis = SahteServis(arac("aday_ara", adet=2, bilinmeyen="x"), yazi("**Adaylar** var.\n* [Ada](https://disarisi.test)"))
        _, olaylar = self.calistir(SAHIP, "Adaylar?", servis)
        self.assertEqual(self.adimlar(olaylar), [(1, "aday_ara", "basladi"), (1, "aday_ara", "tamamlandi")])
        self.assertEqual(self.metin(olaylar), "Adaylar var.\n- Ada")
        self.assertEqual([o["kaynak"]["adres"] for o in olaylar if o["tur"] == "kaynak"], ["/crm/adaylar"])
        self.assertEqual((olaylar[-1]["bitti"]["sonuc"], olaylar[-1]["bitti"]["uretim"]), ("tamam", "model"))
        ilk, ikinci = servis.istekler
        self.assertEqual({a["name"] for a in ilk["tools"]}, YEDI_ARAC)
        self.assertIs(ilk["store"], False)
        self.assertEqual([g.get("type") for g in ikinci["input"]], [None, "function_call", "function_call_output"])
        self.assertEqual(servis.basliklar["Authorization"], f"Bearer {ANAHTAR}")

    def test_arac_soran_kullanicinin_izniyle_calisir(self):
        sayilar = []
        for kullanici in (SAHIP, ORTAK):
            servis = SahteServis(arac("firsat_ara", yalniz_acik=False), yazi("Tamam."))
            self.calistir(kullanici, "Fırsatlar?", servis)
            sayilar.append(json.loads(servis.istekler[1]["input"][-1]["output"])["veri"]["sayi"])
        self.assertLess(sayilar[1], sayilar[0])

    def test_telefon_ve_eposta_modele_gitmez(self):
        ilk, _ = self.calistir(SAHIP, "ali@ornek.test kim?", SahteServis(yazi("Telefonu 0532 123 45 67.")))
        servis = SahteServis(arac("kayit_oku", tur="aday", kod="x"), yazi("Tamam."))
        sahte = {"ozet": "Ara: 0532 123 45 67", "veri": {"not": "ali@ornek.test"}, "kaynaklar": []}
        with patch.object(araclar, "kayit_oku", return_value=sahte):
            self.calistir(SAHIP, "0532 123 45 67 kimin?", servis, onceki_calisma=ilk)
        self.assertNotRegex(json.dumps(servis.istekler, ensure_ascii=False), r"532|ali@")

    def test_servis_cevap_vermezse_kuralli_cevap_gelir(self):
        for yanit in (401, 503, yapay_zeka.requests.ConnectionError(ANAHTAR), yazi("  "), arac("kayit_sil", kod="x"), arac("satis_raporu"), *BOZUK):
            _, olaylar = self.calistir(SAHIP, "Fırsat listesi", SahteServis(yanit))
            self.assertTrue(self.metin(olaylar).startswith(calisma.CEVAP_VERMEDI), yanit)
            self.assertEqual((olaylar[-1]["bitti"]["sonuc"], olaylar[-1]["bitti"]["uretim"]), ("tamam", "kural"))
            self.assertNotIn(ANAHTAR, json.dumps(olaylar))
        self.assertFalse(frappe.get_all("Error Log", {"error": ("like", f"%{ANAHTAR}%")}))

    def test_gecici_hatada_yeniden_dener_yetki_hatasinda_denemez(self):
        servis = SahteServis(503, 429, yazi("Tamam."))
        _, olaylar = self.calistir(SAHIP, "Adaylar?", servis)
        self.assertEqual((len(servis.istekler), olaylar[-1]["bitti"]["uretim"]), (3, "model"))
        servis = SahteServis(401)
        self.calistir(SAHIP, "Adaylar?", servis)
        self.assertEqual(len(servis.istekler), 1)

    def test_yarida_kalan_adimdan_sonra_numara_surer(self):
        _, olaylar = self.calistir(SAHIP, "Fırsat listesi", SahteServis(arac("kayit_oku", tur="aday"), 401))
        self.assertEqual(
            self.adimlar(olaylar),
            [(1, "kayit_oku", "basladi"), (1, "kayit_oku", "hata"), (2, "firsat_ara", "basladi"), (2, "firsat_ara", "tamamlandi")],
        )

    def test_durdurulan_soru_servise_gitmez_ve_metin_yazilmaz(self):
        servis = SahteServis(yazi("Tamam."))
        with patch.object(calisma, "_suruyor_mu", return_value=False):
            _, olaylar = self.calistir(SAHIP, "Adaylar?", servis)
        self.assertEqual((servis.istekler, self.metin(olaylar)), ([], ""))

    def test_konusma_yalniz_ayni_kullanicinin_gecmisiyle_surer(self):
        ilk, _ = self.calistir(SAHIP, "Adaylar?", SahteServis(yazi("Beş aday var.")))
        servis = SahteServis(yazi("İki."))
        self.calistir(SAHIP, "Kaçı yeni?", servis, onceki_calisma=ilk)
        self.assertEqual([g["content"] for g in servis.istekler[0]["input"]], ["Adaylar?", "Beş aday var.", "Kaçı yeni?"])
        for kullanici, onceki in ((OPERASYON, ilk), (SAHIP, "calisma-yok"), (SAHIP, {"a": 1})):
            servis = SahteServis(yazi("İki."))
            self.calistir(kullanici, "Kaçı yeni?", servis, onceki_calisma=onceki)
            self.assertEqual(len(servis.istekler[0]["input"]), 1)

    def test_baska_ortaga_baglanan_kullanici_eski_konusmayi_tasimaz(self):
        ilk, _ = self.calistir(ORTAK, "Adaylar?", SahteServis(yazi("Beş aday var.")))
        frappe.db.set_value("SP Asistan Calismasi", ilk, "ortak_kodu", "baska-ortak")
        servis = SahteServis(yazi("İki."))
        self.calistir(ORTAK, "Kaçı yeni?", servis, onceki_calisma=ilk)
        self.assertEqual(len(servis.istekler[0]["input"]), 1)

    def test_arac_girdisindeki_telefon_kayda_yazilmaz(self):
        servis = SahteServis(arac("aday_ara", ara="0532 123 45 67"), yazi("Yok."))
        kod, olaylar = self.calistir(SAHIP, "Bul", servis)
        kayit = frappe.get_all("SP Arac Cagrisi", {"calisma": kod}, pluck="girdi")
        self.assertNotIn("532", json.dumps([olaylar, kayit, servis.istekler]))

    def test_bos_zorunlu_girdi_araci_calistirmaz(self):
        _, olaylar = self.calistir(SAHIP, "Oku", SahteServis(arac("kayit_oku", tur="aday", kod=""), yazi("Kod yok.")))
        self.assertEqual(self.adimlar(olaylar)[-1], (1, "kayit_oku", "hata"))
        self.assertEqual(olaylar[-1]["bitti"]["uretim"], "model")

    def test_is_bitince_iscinin_kullanicisi_geri_gelir(self):
        frappe.set_user(SAHIP)
        kod = calisma.baslat({"soru": "Fırsat listesi"}, None)["kod"]
        frappe.set_user("Administrator")
        calisma.yurut(kod)
        self.assertEqual(frappe.session.user, "Administrator")

    def test_yazma_kipi_yapay_zekaya_gitmez(self):
        servis = SahteServis(yazi("Yaptım."))
        _, olaylar = self.calistir(SAHIP, "Fırsatı sil", servis, kip="islem")
        self.assertEqual((servis.istekler, self.metin(olaylar)), ([], gercek.REDDEDILEN_EMIR))

    def test_anahtar_yoksa_kuralli_cevap_not_dusmeden_gelir(self):
        _, olaylar = self.calistir(SAHIP, "Fırsat listesi")
        self.assertNotIn(calisma.CEVAP_VERMEDI, self.metin(olaylar))
        self.assertEqual(olaylar[-1]["bitti"]["uretim"], "kural")

    def test_yonetici_yapay_zekayi_kapattiysa_site_anahtari_da_kullanilmaz(self):
        servis = SahteServis(yazi("Tamam."))
        with patch.object(FrappeDeposu, "acik_mi", lambda _: False):
            _, olaylar = self.calistir(SAHIP, "Fırsat listesi", servis)
        self.assertEqual((servis.istekler, olaylar[-1]["bitti"]["uretim"]), ([], "kural"))

    def test_ekranda_saglayici_varken_site_anahtari_kullanilmaz(self):
        dolu = Kullanilabilirlik(False, hatalar.KOD_HEPSI_KULLANILAMAZ, "Sınır doldu.")
        with patch.object(calisma.cagri, "kullanilabilirlik", return_value=dolu), patch.dict(frappe.local.conf, {"openai_api_key": ANAHTAR}):
            self.assertFalse(calisma.site_anahtari_kullanilir())
