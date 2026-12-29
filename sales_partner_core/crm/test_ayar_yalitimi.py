"""Ayarların proje yalıtımı testleri.

Kabul cümlesi: Sitede birden çok işletme çalışır. Bir projenin kullanıcısı öteki projenin ayarını okuyamaz,
listeleyemez, arayamaz, formda seçemez, dışa aktaramaz, değiştiremez ve silemez.

Denenen ayarlar şunlardır: ürün kataloğu, e-posta ayarları, hazır yanıtlar, çözüm süresi kuralları,
abonelik, ödeme bildirimleri ve kur.

Sitede iki proje vardır: `istoc` ve `segika`. Örnek veri iki projeye de ayrı katalog, ayrı e-posta ayarı,
ayrı kur ve ayrı abonelik yükler. Birinci projenin beş rolü denenir: işletme sahibi, muhasebe, operasyon,
ağ lideri ve ortak. İkinci projenin iki rolü denenir: işletme sahibi ve ortak.

Her istek gerçek yönlendiriciden geçer. Her olumsuz beklentinin yanında olumlu bir satır vardır:
kaydı kendi projesi görür, öteki proje göremez. Testler `sp_varsayilan_proje` ayarı olmadan çalışır.
"""

import hashlib
import hmac
import json
import re
import time
from unittest.mock import MagicMock, patch

import frappe
from frappe.utils.password import get_decrypted_password, set_encrypted_password

from sales_partner_core import sinama
from sales_partner_core.crm import destek, eposta
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, OPERASYON, ORTAK, SAHIP, CrmTesti

GIZLI = "Segikagizli"
BIRINCI = "istoc"
IKINCI = "segika"
BIRINCI_PROJE = (SAHIP, MUHASEBE, OPERASYON, LIDER, ORTAK)
# Örnek kataloglar. Kaynak: `crm/tohum.py`.
BIRINCI_URUNLER = [f"URN-000{no}" for no in range(1, 6)]
IKINCI_URUNLER = ["URN-0006", "URN-0007", "URN-0008"]
DISA_AKTARMALAR = ("aday", "firsat", "kisi", "kurum")
URUN_YOK = [400, "alan-gecersiz", "Her kalemde ürünü listeden seçin."]


def metin(govde) -> str:
    """Yanıt gövdesini aranabilir metne çevirir. JSON gövde Türkçe harfleri korur."""
    if isinstance(govde, bytes | bytearray):
        return bytes(govde).decode("utf-8", errors="replace")
    return json.dumps(govde, ensure_ascii=False)


class AyarYalitimTesti(CrmTesti):
    """İkinci projenin kullanıcılarını hazırlar. İstekleri gerçek yönlendiriciden geçirir."""

    def setUp(self):
        super().setUp()
        self.ikinci = sinama.ikinci_proje_kur()
        self.sahip2 = self.ikinci["sahip"]
        self.ortak2 = self.ikinci["ortak"]
        self.ikinci_proje = (self.sahip2, self.ortak2)

    def istek(self, kullanici: str, yontem: str, yol: str, govde=None, sorgu=None, basliklar=None):
        frappe.set_user(kullanici)
        durum, yanit, _ = sinama.cagir(yontem, yol, govde, sorgu, basliklar)
        return durum, yanit

    def al(self, kullanici: str, yol: str, sorgu=None):
        durum, yanit = self.istek(kullanici, "GET", yol, sorgu=sorgu)
        self.assertEqual(durum, 200, f"{kullanici} {yol}: {metin(yanit)[:200]}")
        return yanit

    def ekle(self, kullanici: str, yol: str, govde=None) -> dict:
        durum, yanit = self.istek(kullanici, "POST", yol, govde)
        self.assertEqual(durum, 201, f"{kullanici} {yol}: {metin(yanit)[:300]}")
        return yanit

    def hata(self, yanit: tuple) -> list:
        durum, govde = yanit
        return [durum, govde.get("kod"), govde.get("mesaj")]

    def izsiz(self, kullanicilar, izler, yollar=()) -> None:
        """Verilen kullanıcıların listeleri, araması ve dışa aktarması bu izleri taşımaz."""
        okumalar = [
            ("crm/urunler", None),
            ("crm/sema/teklif", None),
            ("crm/eposta/secenekler", None),
            ("crm/ara", {"q": GIZLI}),
            ("crm/son-bakilanlar", None),
            ("crm/toplu-islemler", None),
            ("crm/kayitli-gorunumler", {"liste": "aday"}),
            *[("crm/disa-aktar", {"tur": tur}) for tur in DISA_AKTARMALAR],
            *yollar,
        ]
        for kullanici in kullanicilar:
            for yol, sorgu in okumalar:
                durum, yanit = self.istek(kullanici, "GET", yol, sorgu=sorgu)
                self.assertIn(durum, (200, 403), f"{kullanici} {yol}: {durum}")
                govde = metin({k: v for k, v in yanit.items() if k != "sorgu"} if isinstance(yanit, dict) else yanit)
                for iz in izler:
                    self.assertNotIn(iz, govde, f"{kullanici} {yol} {sorgu}: {iz}")

    def firsat_ac(self, ortak: str, ad: str) -> str:
        """Ortak bir aday ekler ve fırsata dönüştürür. Fırsatın kodunu döner."""
        eposta_adresi = f"{frappe.generate_hash(length=8)}@ornek.test"
        aday = self.ekle(
            ortak,
            "crm/adaylar",
            {"alanlar": {"ad": f"{ad} Aday", "kurum_adi": f"{ad} Kurum", "kaynak": "fuar", "eposta": eposta_adresi}},
        )["aday"]
        donusum = self.ekle(
            ortak,
            f"crm/adaylar/{aday['kod']}/donustur",
            {"surum": aday["surum"], "alanlar": {"firsat_adi": f"{ad} Fırsat", "tutar": 50000}},
        )
        return donusum["firsat_kodu"]

    def aday_ac(self, ortak: str, ad: str) -> str:
        eposta_adresi = f"{frappe.generate_hash(length=8)}@ornek.test"
        govde = {"alanlar": {"ad": f"{ad} Aday", "kurum_adi": f"{ad} Kurum", "kaynak": "fuar", "eposta": eposta_adresi}}
        return self.ekle(ortak, "crm/adaylar", govde)["aday"]["kod"]


# --- 1. Ürün kataloğu ---------------------------------------------------------------------


class TestUrunKataloguYalitimi(AyarYalitimTesti):
    def kodlar(self, kullanici: str) -> list[str]:
        return [u["kod"] for u in self.al(kullanici, "crm/urunler")["urunler"]]

    def secenekler(self, kullanici: str) -> list[str]:
        sema = self.al(kullanici, "crm/sema/teklif")["sema"]
        return sema["properties"]["kalemler"]["items"]["properties"]["urun_kodu"]["enum"]

    def gizli_urun_ekle(self) -> dict:
        alanlar = {"ad": f"{GIZLI} paket", "birim_fiyat": 12345, "kdv_yuzdesi": 20, "ozellikler": f"{GIZLI} özellik"}
        return self.ekle(self.sahip2, "crm/urunler", {"alanlar": alanlar})

    def test_her_proje_yalniz_kendi_katalogunu_listeler_ve_formda_secer(self):
        for kullanici in BIRINCI_PROJE:
            self.assertEqual(self.kodlar(kullanici), BIRINCI_URUNLER, kullanici)
            self.assertEqual(self.secenekler(kullanici), BIRINCI_URUNLER, kullanici)
        for kullanici in self.ikinci_proje:
            self.assertEqual(self.kodlar(kullanici), IKINCI_URUNLER, kullanici)
            self.assertEqual(self.secenekler(kullanici), IKINCI_URUNLER, kullanici)
        # Beklenen cümleler ön yüzün örnek API'sindeki cümlelerdir.
        self.assertEqual(self.al(SAHIP, "crm/urunler")["cumle"], "Katalogda 5 ürün açık.")
        self.assertEqual(self.al(self.sahip2, "crm/urunler")["cumle"], "Katalogda 3 ürün açık.")

    def test_birinci_projenin_ilk_yeni_urunu_ornek_api_deki_kodu_alir(self):
        yeni = self.ekle(SAHIP, "crm/urunler", {"alanlar": {"ad": "Birinci proje ürünü", "birim_fiyat": 10, "kdv_yuzdesi": 20}})
        self.assertEqual(yeni["kod"], "URN-0009")

    def test_ikinci_projenin_yeni_urunu_birinci_projede_gorunmez_aranmaz_ve_disa_aktarilmaz(self):
        urun = self.gizli_urun_ekle()
        self.assertEqual(urun["kod"], "URN-0009")
        # Olumlu satır: ürünü kendi projesinin iki rolü de görür ve formda seçer.
        for kullanici in self.ikinci_proje:
            self.assertIn(urun["kod"], self.kodlar(kullanici), kullanici)
            self.assertIn(urun["kod"], self.secenekler(kullanici), kullanici)
        self.izsiz(BIRINCI_PROJE, (GIZLI, '"URN-0006"', '"URN-0007"', '"URN-0008"', '"URN-0009"'))
        # Ürün kodu sitede tektir. Birinci projenin sıradaki kodu, ikinci projenin aldığı kodları atlar.
        yeni = self.ekle(SAHIP, "crm/urunler", {"alanlar": {"ad": "Birinci proje ürünü", "birim_fiyat": 10, "kdv_yuzdesi": 20}})
        self.assertEqual(yeni["kod"], "URN-0010")
        self.izsiz(self.ikinci_proje, ("Birinci proje ürünü", '"URN-0010"', "Başlangıç paketi"))

    def test_ad_denetimi_projenin_icindedir_oteki_projenin_adini_ele_vermez(self):
        self.gizli_urun_ekle()
        ayni_ad = {"alanlar": {"ad": f"{GIZLI} paket", "birim_fiyat": 1, "kdv_yuzdesi": 20}}
        # Birinci proje aynı adla ürün açar. Yanıt "bu ad var" demez.
        self.assertEqual(self.ekle(SAHIP, "crm/urunler", ayni_ad)["ad"], f"{GIZLI} paket")
        # Olumlu satır: aynı projede aynı ad ikinci kez açılmaz.
        self.assertEqual(self.hata(self.istek(SAHIP, "POST", "crm/urunler", ayni_ad))[:2], [409, "ad-var"])
        self.assertEqual(self.hata(self.istek(self.sahip2, "POST", "crm/urunler", ayni_ad))[:2], [409, "ad-var"])
        # İkinci proje birinci projenin ürün adını kullanır.
        govde = {"alanlar": {"ad": "Başlangıç paketi (yıllık)", "birim_fiyat": 1, "kdv_yuzdesi": 20}}
        self.assertEqual(self.ekle(self.sahip2, "crm/urunler", govde)["ad"], "Başlangıç paketi (yıllık)")

    def test_birinci_proje_ikinci_projenin_urununu_degistiremez_kapatamaz_ve_silemez(self):
        urun = self.gizli_urun_ekle()
        once = frappe.db.get_value("CRM Product", urun["kod"], ["product_name", "standard_rate", "disabled", "modified"])
        degisiklik = {"alanlar": {"ad": "Sızma", "birim_fiyat": 1, "kdv_yuzdesi": 1}, "surum": urun["surum"]}
        kapatma = {"etkin": False, "surum": urun["surum"]}
        beklenen = {SAHIP: [404, "kayit-yok"], OPERASYON: [404, "kayit-yok"]}
        for kullanici in BIRINCI_PROJE:
            for govde in (degisiklik, kapatma):
                sonuc = self.hata(self.istek(kullanici, "PATCH", f"crm/urunler/{urun['kod']}", govde))
                self.assertEqual(sonuc[:2], beklenen.get(kullanici, [403, "urun-yonetemez"]), kullanici)
                self.assertNotIn(GIZLI, sonuc[2], kullanici)
            sonuc = self.hata(self.istek(kullanici, "DELETE", f"crm/urunler/{urun['kod']}", sorgu={"surum": urun["surum"]}))
            self.assertEqual(sonuc[0], 403 if kullanici == MUHASEBE else 404, kullanici)
            self.assertNotIn(GIZLI, sonuc[2], kullanici)
        simdi = frappe.db.get_value("CRM Product", urun["kod"], ["product_name", "standard_rate", "disabled", "modified"])
        self.assertEqual(simdi, once)
        # Olumlu satır: ürünü kendi projesinin sahibi kapatır.
        durum, kapali = self.istek(self.sahip2, "PATCH", f"crm/urunler/{urun['kod']}", kapatma)
        self.assertEqual([durum, kapali["etkin"]], [200, False])
        # İkinci projenin ortağı ürün yönetemez. İkinci projenin sahibi birinci projenin ürününü bulamaz.
        ortak_sonucu = self.hata(self.istek(self.ortak2, "PATCH", "crm/urunler/URN-0001", {"etkin": False, "surum": "1"}))
        self.assertEqual(ortak_sonucu[:2], [403, "urun-yonetemez"])
        sahip_sonucu = self.hata(self.istek(self.sahip2, "PATCH", "crm/urunler/URN-0001", {"etkin": False, "surum": "1"}))
        self.assertEqual(sahip_sonucu[:2], [404, "kayit-yok"])
        self.assertEqual(frappe.db.get_value("CRM Product", "URN-0001", "disabled"), 0)

    def test_teklif_oteki_projenin_urun_kodunu_bilinmeyen_urun_gibi_reddeder(self):
        firsat2 = self.firsat_ac(self.ortak2, GIZLI)

        def govde(firsat: str, urun: str) -> dict:
            return {"firsat_kodu": firsat, "alanlar": {"para_birimi": "TRY", "kalemler": [{"urun_kodu": urun, "miktar": 1}]}}

        for yol in ("crm/teklifler/onizle", "crm/teklifler"):
            # Birinci projenin ortağı ikinci projenin ürün kodunu yazar. Yanıt bilinmeyen kodun yanıtıdır.
            yabanci = self.hata(self.istek(ORTAK, "POST", yol, govde("FRS-0001", "URN-0006")))
            bilinmeyen = self.hata(self.istek(ORTAK, "POST", yol, govde("FRS-0001", "URN-9999")))
            self.assertEqual(yabanci, URUN_YOK, yol)
            self.assertEqual(yabanci, bilinmeyen, yol)
            # Tersi: ikinci projenin ortağı birinci projenin ürün kodunu yazar.
            ters = self.hata(self.istek(self.ortak2, "POST", yol, govde(firsat2, "URN-0002")))
            self.assertEqual(ters, URUN_YOK, yol)
        self.assertEqual(frappe.db.count("SP CRM Teklif", {"firsat": ("is", "set")}), 2)
        # Olumlu satır: her proje kendi ürünüyle teklif hazırlar.
        birinci = self.ekle(ORTAK, "crm/teklifler", govde("FRS-0001", "URN-0002"))
        ikinci = self.ekle(self.ortak2, "crm/teklifler", govde(firsat2, "URN-0006"))
        self.assertEqual(birinci["kalemler"][0]["urun_adi"], "Mağaza paketi (yıllık)")
        self.assertEqual(ikinci["kalemler"][0]["urun_adi"], "Teşvik")
        self.assertEqual(ikinci["kalemler"][0]["ozellikler"], ["SGK teşvik hesaplama"])

    def test_frappe_nin_kendi_liste_ve_kayit_yollari_da_projeye_bakar(self):
        # Satış rolleri `CRM Product` tablosunu Frappe'nin kendi adreslerinden de okur. Örnek: `/api/resource/CRM Product`.
        # O adres `frappe.get_list` işlevini ve kayıt iznini kullanır. İkisi de proje kancasından geçer.
        for kullanici, kendi, yabanci in (
            (self.sahip2, IKINCI_URUNLER, "URN-0001"),
            (self.ortak2, IKINCI_URUNLER, "URN-0001"),
            (SAHIP, BIRINCI_URUNLER, "URN-0006"),
            (ORTAK, BIRINCI_URUNLER, "URN-0006"),
        ):
            frappe.set_user(kullanici)
            self.assertEqual(frappe.get_list("CRM Product", pluck="name", order_by="name asc", limit=100), kendi, kullanici)
            self.assertEqual(frappe.get_list("CRM Product", filters={"name": yabanci}, pluck="name"), [], kullanici)
            for izin in ("read", "write", "delete"):
                self.assertFalse(frappe.has_permission("CRM Product", izin, doc=yabanci), f"{kullanici} {izin}")
            # Olumlu satır: kendi ürününü okur.
            self.assertTrue(frappe.has_permission("CRM Product", "read", doc=kendi[0]), kullanici)
            with self.assertRaises(frappe.PermissionError):
                frappe.get_doc("CRM Product", yabanci).check_permission("read")
            with self.assertRaises(frappe.PermissionError):
                frappe.delete_doc("CRM Product", yabanci)
        frappe.set_user("Administrator")
        self.assertEqual(len(frappe.get_list("CRM Product", pluck="name", limit=100)), 8)
        self.assertTrue(frappe.db.exists("CRM Product", "URN-0001"))

    def test_frappe_crm_ekranindan_eklenen_projesiz_urun_varsayilan_projenindir(self):
        frappe.set_user("Administrator")
        frappe.get_doc({"doctype": "CRM Product", "product_code": "URN-0900", "product_name": "Projesiz ürün"}).insert()
        onceki = frappe.conf.get("sp_varsayilan_proje")
        try:
            # Varsayılan proje belirsizken projesiz ürünü hiçbir proje görmez.
            frappe.conf.sp_varsayilan_proje = None
            self.assertNotIn("URN-0900", self.kodlar(SAHIP))
            self.assertNotIn("URN-0900", self.kodlar(self.sahip2))
            frappe.conf.sp_varsayilan_proje = IKINCI
            self.assertIn("URN-0900", self.kodlar(self.sahip2))
            self.assertNotIn("URN-0900", self.kodlar(SAHIP))
        finally:
            frappe.conf.sp_varsayilan_proje = onceki


# --- 6. Kur -------------------------------------------------------------------------------


class TestKurYalitimi(AyarYalitimTesti):
    def onizle(self, kullanici: str, firsat: str, urun: str, birim: str):
        alanlar = {"para_birimi": birim, "kalemler": [{"urun_kodu": urun, "miktar": 1}]}
        return self.istek(kullanici, "POST", "crm/teklifler/onizle", {"firsat_kodu": firsat, "alanlar": alanlar})

    def test_her_proje_teklifini_kendi_kuruyla_hesaplar(self):
        firsat2 = self.firsat_ac(self.ortak2, GIZLI)
        # Birinci projenin kuru 40, ikinci projenin kuru 42 liradır. 48.000 / 40 = 1.200. 30.000 / 42 = 714,29.
        durum, birinci = self.onizle(ORTAK, "FRS-0001", "URN-0002", "USD")
        self.assertEqual([durum, birinci["kalemler"][0]["birim_fiyat"]], [200, 1200])
        durum, ikinci = self.onizle(self.ortak2, firsat2, "URN-0006", "USD")
        self.assertEqual([durum, ikinci["kalemler"][0]["birim_fiyat"]], [200, 714.29])
        # İkinci projenin kuru değişir. Birinci projenin hesabı değişmez.
        frappe.set_user("Administrator")
        frappe.db.set_value("SP CRM Kur", "segika-USD", "kur", 50)
        self.assertEqual(self.onizle(self.ortak2, firsat2, "URN-0006", "USD")[1]["kalemler"][0]["birim_fiyat"], 600)
        self.assertEqual(self.onizle(ORTAK, "FRS-0001", "URN-0002", "USD")[1]["kalemler"][0]["birim_fiyat"], 1200)
        # Kayıtlı teklif kendi projesinin kurunu saklar.
        alanlar = {"para_birimi": "USD", "kalemler": [{"urun_kodu": "URN-0006", "miktar": 1}]}
        teklif = self.ekle(self.ortak2, "crm/teklifler", {"firsat_kodu": firsat2, "alanlar": alanlar})
        self.assertEqual(frappe.db.get_value("SP CRM Teklif", teklif["kod"], "kur"), 50)

    def test_kuru_olmayan_proje_oteki_projenin_kurunu_kullanmaz(self):
        firsat2 = self.firsat_ac(self.ortak2, GIZLI)
        frappe.set_user("Administrator")
        frappe.delete_doc("SP CRM Kur", "segika-EUR", force=True)
        self.assertEqual(self.hata(self.onizle(self.ortak2, firsat2, "URN-0006", "EUR"))[:2], [409, "kur-yok"])
        # Olumlu satır: birinci projenin kuru yerindedir.
        self.assertEqual(self.onizle(ORTAK, "FRS-0001", "URN-0002", "EUR")[0], 200)


# --- 2. E-posta ayarları ------------------------------------------------------------------


def imzali_bildirim(anahtar: str, olay: dict) -> dict:
    zaman = str(int(time.time()))
    belirtec = frappe.generate_hash(length=20)
    imza = hmac.new(anahtar.encode(), f"{zaman}{belirtec}".encode(), hashlib.sha256).hexdigest()
    return {"signature": {"timestamp": zaman, "token": belirtec, "signature": imza}, "event-data": olay}


def bildirim_gonder(govde) -> tuple[int, dict]:
    """Mailgun bildirimini gerçek uçtan geçirir. Bildirimi misafir gönderir."""
    from werkzeug.test import EnvironBuilder
    from werkzeug.wrappers import Request

    from sales_partner_core import eposta as bildirim_ucu

    onceki_kullanici = frappe.session.user
    onceki_istek = getattr(frappe.local, "request", None)
    kurucu = EnvironBuilder(
        method="POST", path=eposta.BILDIRIM_ADRESI, data=json.dumps(govde), content_type="application/json"
    )
    frappe.set_user("Guest")
    frappe.local.request = Request(kurucu.get_environ())
    frappe.local.request_ip = "127.0.0.1"
    try:
        yanit = bildirim_ucu.mailgun_olayi()
    finally:
        frappe.local.request = onceki_istek
        frappe.set_user(onceki_kullanici)
    return yanit.status_code, json.loads(yanit.get_data())


class EpostaYalitimTesti(AyarYalitimTesti):
    BIRINCI_ANAHTAR = "deneme-imza-birinci-proje"
    IKINCI_ANAHTAR = "deneme-imza-ikinci-proje"

    def ayar(self, kullanici: str) -> dict:
        return self.al(kullanici, "crm/eposta/ayarlar")

    def ayar_yaz(self, kullanici: str, **degisen) -> dict:
        ayar = self.ayar(kullanici)
        govde = {"alanlar": {**ayar["alanlar"], **degisen}, "surum": ayar["surum"]}
        durum, yanit = self.istek(kullanici, "PUT", "crm/eposta/ayarlar", govde)
        self.assertEqual(durum, 200, metin(yanit)[:300])
        return yanit

    def tanitim(self, kod: str) -> dict:
        return {"tur": "tanitim", "kayit_turu": "aday", "kayit_kodu": kod, "alanlar": {"kitle": "mali-musavir"}}

    def gonder(self, kullanici: str, kod: str) -> dict:
        durum, yanit = self.istek(kullanici, "POST", "crm/eposta/gonder", self.tanitim(kod))
        self.assertEqual(durum, 202, metin(yanit)[:300])
        return yanit

    def kuyruk(self, aday_kodu: str) -> dict:
        frappe.set_user("Administrator")
        ad = frappe.db.get_value("CRM Lead", {"sp_kod": aday_kodu}, "name")
        satirlar = frappe.get_all(
            "Email Queue", filters={"reference_doctype": "CRM Lead", "reference_name": ad}, fields=["sender", "email_account"]
        )
        self.assertEqual(len(satirlar), 1, aday_kodu)
        return satirlar[0]


class TestEpostaAyarlariYalitimi(EpostaYalitimTesti):
    def test_her_isletme_sahibi_yalniz_kendi_ayarini_gorur(self):
        birinci, ikinci = self.ayar(SAHIP), self.ayar(self.sahip2)
        self.assertEqual(
            [birinci["alanlar"][a] for a in ("gonderen_adresi", "alan_adi", "eposta_hesabi", "firma_adi")],
            ["satis@ornek.test", "mg.ornek.test", "Mailgun", "Örnek Yazılım A.Ş."],
        )
        self.assertEqual(
            [ikinci["alanlar"][a] for a in ("gonderen_adresi", "alan_adi", "eposta_hesabi", "firma_adi")],
            ["satis@segika.ornek.test", "mg.segika.ornek.test", "Segika Mailgun", "Segika Örnek A.Ş."],
        )
        self.assertIn(
            "https://api.eu.mailgun.net/v3/mg.segika.ornek.test/messages", [u["adres"] for u in ikinci["uc_noktalari"]]
        )
        for iz in ("segika.ornek.test", "Segika Mailgun", "Segika Örnek", "(0212) 000 05 00"):
            self.assertNotIn(iz, metin(birinci), iz)
        for iz in ("satis@ornek.test", "mg.ornek.test", '"Mailgun"', "Örnek Yazılım", "(0212) 000 00 00"):
            self.assertNotIn(iz, metin(ikinci), iz)
        # Ayarı yalnız işletme sahibi görür. Öteki roller ne kendi ne öteki projenin ayarını okur.
        for kullanici in (MUHASEBE, OPERASYON, LIDER, ORTAK, self.ortak2):
            for yontem, yol, govde in (
                ("GET", "crm/eposta/ayarlar", None),
                ("PUT", "crm/eposta/ayarlar", {"alanlar": {}, "surum": "1"}),
                ("POST", "crm/eposta/ayarlar/sina", None),
            ):
                sonuc = self.hata(self.istek(kullanici, yontem, yol, govde))
                self.assertEqual(sonuc[:2], [403, "yetki-yok"], f"{kullanici} {yontem}")

    def test_bir_projenin_yazdigi_ayar_ve_gizli_anahtar_otekine_gecmez(self):
        ikinci_once = self.ayar(self.sahip2)
        yeni = self.ayar_yaz(SAHIP, gonderen_adi="Birinci Yeni Ad", api_anahtari="deneme-api-birinci", webhook_anahtari=self.BIRINCI_ANAHTAR)
        self.assertEqual([yeni["alanlar"]["gonderen_adi"], yeni["api_anahtari_var"], yeni["webhook_anahtari_var"]], ["Birinci Yeni Ad", True, True])
        # İkinci projenin ayarı, sürümü ve anahtar durumu değişmedi.
        ikinci = self.ayar(self.sahip2)
        self.assertEqual(ikinci, ikinci_once)
        self.assertEqual([ikinci["api_anahtari_var"], ikinci["webhook_anahtari_var"]], [False, False])
        # Tersi: ikinci proje yazar, birinci projenin ayarı değişmez.
        birinci_once = self.ayar(SAHIP)
        self.ayar_yaz(self.sahip2, gonderen_adi="İkinci Yeni Ad", api_anahtari="deneme-api-ikinci")
        self.assertEqual(self.ayar(SAHIP), birinci_once)
        self.assertEqual(self.ayar(self.sahip2)["alanlar"]["gonderen_adi"], "İkinci Yeni Ad")
        # Anahtarlar şifreli alanda, projenin kendi kaydında durur.
        frappe.set_user("Administrator")
        self.assertEqual(get_decrypted_password("SP Eposta Ayarlari", BIRINCI, "api_anahtari"), "deneme-api-birinci")
        self.assertEqual(get_decrypted_password("SP Eposta Ayarlari", IKINCI, "api_anahtari"), "deneme-api-ikinci")
        for proje in (BIRINCI, IKINCI):
            satir = frappe.db.get_value("SP Eposta Ayarlari", proje, "*", as_dict=True)
            self.assertNotIn("deneme-api", json.dumps(satir, default=str))
        # Ayarı olmayan üçüncü bir proje boş ayarla başlar ve ilk yazmada kendi kaydını açar.
        self.assertEqual(frappe.db.count("SP Eposta Ayarlari"), 2)

    def test_bir_proje_oteki_projenin_gonderim_hesabini_kullanamaz(self):
        # İkinci projenin sahibi ayarına birinci projenin hesabının adını yazar.
        self.ayar_yaz(self.sahip2, eposta_hesabi="Mailgun")
        durum, yabanci = self.istek(self.sahip2, "POST", "crm/eposta/ayarlar/sina")
        self.ayar_yaz(self.sahip2, eposta_hesabi="Olmayan Hesap")
        _, olmayan = self.istek(self.sahip2, "POST", "crm/eposta/ayarlar/sina")
        self.assertEqual(durum, 200)
        self.assertEqual([yabanci["basarili"], yabanci["adimlar"][1]["durum"]], [False, "kaldi"])
        # Yanıt, olmayan hesabın yanıtıyla aynı cümleyi kurar. Hesabın var olduğu anlaşılmaz.
        self.assertEqual(yabanci["adimlar"][1]["cumle"], '"Mailgun" adlı kayıtlı e-posta hesabı yok.')
        self.assertEqual(olmayan["adimlar"][1]["cumle"], '"Olmayan Hesap" adlı kayıtlı e-posta hesabı yok.')
        # Gönderim de durur. E-posta birinci projenin hesabından çıkmaz.
        self.ayar_yaz(self.sahip2, eposta_hesabi="Mailgun")
        aday = self.aday_ac(self.ortak2, GIZLI)
        sonuc = self.hata(self.istek(self.ortak2, "POST", "crm/eposta/gonder", self.tanitim(aday)))
        self.assertEqual(sonuc[:2], [409, "eposta-hazir-degil"])
        self.assertEqual(frappe.db.count("Email Queue", {"email_account": "Mailgun", "sender": ("like", "%segika%")}), 0)
        # Olumlu satır: proje kendi hesabıyla sınamayı geçer ve gönderir.
        self.ayar_yaz(self.sahip2, eposta_hesabi="Segika Mailgun")
        self.assertTrue(self.istek(self.sahip2, "POST", "crm/eposta/ayarlar/sina")[1]["basarili"])
        self.gonder(self.ortak2, aday)
        self.assertEqual(self.kuyruk(aday).email_account, "Segika Mailgun")


class TestEpostaGonderimiYalitimi(EpostaYalitimTesti):
    def test_onizleme_imza_ve_teklif_belgesi_cagiranin_projesinin_ayarini_kullanir(self):
        aday2 = self.aday_ac(self.ortak2, GIZLI)
        durum, ikinci = self.istek(self.ortak2, "POST", "crm/eposta/onizle", self.tanitim(aday2))
        self.assertEqual(durum, 200, metin(ikinci)[:200])
        # Kullanıcının alan adı gönderen alan adından farklıdır. E-posta projenin sabit adresinden gider, yanıt kullanıcıya döner.
        self.assertEqual([ikinci["gonderen"], ikinci["yanit_adresi"]], ["Segika <satis@segika.ornek.test>", self.ortak2])
        durum, birinci = self.istek(ORTAK, "POST", "crm/eposta/onizle", self.tanitim("ADY-0001"))
        self.assertEqual(durum, 200)
        self.assertEqual([birinci["gonderen"], birinci["yanit_adresi"]], ["Segika <satis@ornek.test>", ORTAK])
        self.assertNotIn("segika.ornek.test", metin(birinci))
        self.assertNotIn("satis@ornek.test", metin(ikinci))
        # İmzanın ortak unvanı ve telefonu projenin ayarından gelir.
        self.assertEqual(
            [self.al(self.ortak2, "crm/eposta/imza")[a] for a in ("unvan", "telefon")], ["Segika danışmanı", "(0555) 000 05 00"]
        )
        self.assertEqual(
            [self.al(ORTAK, "crm/eposta/imza")[a] for a in ("unvan", "telefon")], ["Satış danışmanı", "(0555) 000 00 00"]
        )
        # Teklif belgesinin firma bilgisi ve koşulları projenin ayarından gelir.
        firsat2 = self.firsat_ac(self.ortak2, f"{GIZLI} Teklif")
        alanlar = {"para_birimi": "TRY", "kalemler": [{"urun_kodu": "URN-0006", "miktar": 1}]}
        teklif2 = self.ekle(self.ortak2, "crm/teklifler", {"firsat_kodu": firsat2, "alanlar": alanlar})
        govde = {"tur": "teklif", "kayit_turu": "firsat", "kayit_kodu": firsat2, "teklif_kodu": teklif2["kod"], "alanlar": {}}
        durum, belge2 = self.istek(self.ortak2, "POST", "crm/eposta/onizle", govde)
        self.assertEqual(durum, 200, metin(belge2)[:200])
        for iz in ("Segika Örnek A.Ş.", "Kurulum ve eğitim ücretsizdir.", "Örnek Ticaret Merkezi Kat 4"):
            self.assertIn(iz, belge2["belge_html"], iz)
        for iz in ("Örnek Yazılım A.Ş.", "Teknik destek ücretsizdir.", "Örnek Sokak No 1"):
            self.assertNotIn(iz, belge2["belge_html"], iz)
        govde = {"tur": "teklif", "kayit_turu": "firsat", "kayit_kodu": "FRS-0001", "teklif_kodu": "TKL-0001", "alanlar": {}}
        belge1 = self.istek(ORTAK, "POST", "crm/eposta/onizle", govde)[1]["belge_html"]
        self.assertIn("Örnek Yazılım A.Ş.", belge1)
        self.assertNotIn("Segika Örnek A.Ş.", belge1)

    def test_kuyruga_giren_eposta_cagiranin_projesinin_gondereniyle_ve_hesabiyla_gider(self):
        aday2 = self.aday_ac(self.ortak2, GIZLI)
        ikinci = self.gonder(self.ortak2, aday2)
        birinci = self.gonder(ORTAK, "ADY-0001")
        k2, k1 = self.kuyruk(aday2), self.kuyruk("ADY-0001")
        self.assertEqual([k2.sender, k2.email_account], ["Segika <satis@segika.ornek.test>", "Segika Mailgun"])
        self.assertEqual([k1.sender, k1.email_account], ["Segika <satis@ornek.test>", "Mailgun"])
        # Gönderim kaydı projesini taşır.
        self.assertEqual(frappe.db.get_value("SP Eposta Gonderimi", ikinci["kod"], ["proje", "gonderen"]), (IKINCI, k2.sender))
        self.assertEqual(frappe.db.get_value("SP Eposta Gonderimi", birinci["kod"], ["proje", "gonderen"]), (BIRINCI, k1.sender))

    def test_mailgun_istegi_cagiranin_projesinin_alan_adina_ve_anahtarina_gider(self):
        self.ayar_yaz(SAHIP, gonderim_yolu="mailgun-api", api_anahtari="deneme-api-birinci")
        self.ayar_yaz(self.sahip2, gonderim_yolu="mailgun-api", api_anahtari="deneme-api-ikinci")
        aday2 = self.aday_ac(self.ortak2, GIZLI)
        ikinci = self.gonder(self.ortak2, aday2)
        birinci = self.gonder(ORTAK, "ADY-0001")
        frappe.set_user("Administrator")
        yanit = MagicMock(status_code=200)
        yanit.json.return_value = {"id": "<deneme@ornek.test>", "message": "Queued."}
        cagrilar = {}
        for proje, kod in ((IKINCI, ikinci["kod"]), (BIRINCI, birinci["kod"])):
            # Arka plan işinin oturumu yoktur. Ayar gönderimin kendi projesinden okunur.
            with patch("sales_partner_core.crm.eposta.requests.post", return_value=yanit) as istek:
                eposta.mailgun_ile_gonder(kod)
            self.assertEqual(istek.call_count, 1, proje)
            cagrilar[proje] = istek.call_args
        self.assertEqual(cagrilar[IKINCI].args[0], "https://api.eu.mailgun.net/v3/mg.segika.ornek.test/messages")
        self.assertEqual(cagrilar[IKINCI].kwargs["auth"], ("api", "deneme-api-ikinci"))
        self.assertEqual(cagrilar[IKINCI].kwargs["data"]["from"], "Segika <satis@segika.ornek.test>")
        self.assertEqual(cagrilar[IKINCI].kwargs["data"]["h:Reply-To"], self.ortak2)
        self.assertEqual(cagrilar[BIRINCI].args[0], "https://api.mailgun.net/v3/mg.ornek.test/messages")
        self.assertEqual(cagrilar[BIRINCI].kwargs["auth"], ("api", "deneme-api-birinci"))
        self.assertEqual(cagrilar[BIRINCI].kwargs["data"]["from"], "Segika <satis@ornek.test>")

    def test_destek_yaniti_cagiranin_projesinin_ayariyla_gider(self):
        aday2 = self.aday_ac(self.ortak2, GIZLI)
        govde = {"alanlar": {"konu": f"{GIZLI} talep", "aciklama": "Mesaj.", "kategori": "satis-sonrasi", "aday_kodu": aday2}}
        talep = self.ekle(self.ortak2, "crm/destek/talepler", govde)["talep"]
        self.ekle(self.ortak2, f"crm/destek/talepler/{talep['kod']}/yanitlar", {"tur": "yanit", "metin": "Yanıt metni."})
        frappe.set_user("Administrator")
        kayit = frappe.get_all(
            "SP Eposta Gonderimi", filters={"tur": "destek", "kullanici": self.ortak2}, fields=["proje", "gonderen", "kuyruk_kaydi"]
        )
        self.assertEqual([(k.proje, k.gonderen) for k in kayit], [(IKINCI, "Segika <satis@segika.ornek.test>")])
        self.assertEqual(frappe.db.get_value("Email Queue", kayit[0].kuyruk_kaydi, "email_account"), "Segika Mailgun")


class TestMailgunBildirimiYalitimi(EpostaYalitimTesti):
    def setUp(self):
        super().setUp()
        self.ayar_yaz(SAHIP, webhook_anahtari=self.BIRINCI_ANAHTAR)
        self.ayar_yaz(self.sahip2, webhook_anahtari=self.IKINCI_ANAHTAR)
        self.aday2 = self.aday_ac(self.ortak2, GIZLI)
        self.gonderim2 = self.gonder(self.ortak2, self.aday2)["kod"]
        self.gonderim1 = self.gonder(ORTAK, "ADY-0001")["kod"]

    def durum(self, kod: str) -> str:
        return frappe.db.get_value("SP Eposta Gonderimi", kod, "durum")

    def test_bir_projenin_bildirimi_oteki_projenin_gonderimini_degistiremez(self):
        teslim = {"event": "delivered"}
        # Birinci projenin anahtarıyla imzalı bildirim ikinci projenin gönderimini gösterir.
        yabanci = imzali_bildirim(self.BIRINCI_ANAHTAR, {**teslim, "user-variables": {"sp_gonderim": self.gonderim2}})
        self.assertEqual(bildirim_gonder(yabanci), (200, {"durum": "kayit-yok"}))
        self.assertEqual(self.durum(self.gonderim2), "kuyrukta")
        # Tersi: ikinci projenin anahtarı birinci projenin gönderimini değiştiremez.
        ters = imzali_bildirim(self.IKINCI_ANAHTAR, {**teslim, "user-variables": {"sp_gonderim": self.gonderim1}})
        self.assertEqual(bildirim_gonder(ters), (200, {"durum": "kayit-yok"}))
        self.assertEqual(self.durum(self.gonderim1), "kuyrukta")
        # Yanıt, hiç olmayan gönderimin yanıtıyla aynıdır.
        olmayan = imzali_bildirim(self.BIRINCI_ANAHTAR, {**teslim, "user-variables": {"sp_gonderim": "EPG-9999"}})
        self.assertEqual(bildirim_gonder(olmayan), (200, {"durum": "kayit-yok"}))
        # Olumlu satır: her projenin kendi bildirimi kendi gönderimini değiştirir.
        kendi = imzali_bildirim(self.IKINCI_ANAHTAR, {**teslim, "user-variables": {"sp_gonderim": self.gonderim2}})
        self.assertEqual(bildirim_gonder(kendi), (200, {"durum": "tamam"}))
        self.assertEqual([self.durum(self.gonderim2), self.durum(self.gonderim1)], ["teslim", "kuyrukta"])
        kendi = imzali_bildirim(self.BIRINCI_ANAHTAR, {**teslim, "user-variables": {"sp_gonderim": self.gonderim1}})
        self.assertEqual(bildirim_gonder(kendi), (200, {"durum": "tamam"}))
        self.assertEqual(self.durum(self.gonderim1), "teslim")

    def test_mesaj_kimligiyle_gelen_bildirim_de_projeye_bakar(self):
        kimlik = frappe.db.get_value("SP Eposta Gonderimi", self.gonderim2, "mesaj_kimligi")
        self.assertTrue(kimlik)
        olay = {"event": "failed", "severity": "permanent", "reason": "bounce", "message": {"headers": {"message-id": kimlik}}}
        self.assertEqual(bildirim_gonder(imzali_bildirim(self.BIRINCI_ANAHTAR, olay)), (200, {"durum": "kayit-yok"}))
        self.assertEqual(self.durum(self.gonderim2), "kuyrukta")
        self.assertEqual(bildirim_gonder(imzali_bildirim(self.IKINCI_ANAHTAR, olay)), (200, {"durum": "tamam"}))
        self.assertEqual(frappe.db.get_value("SP Eposta Gonderimi", self.gonderim2, ["durum", "hata"]), ("hata", "bounce"))

    def test_imzasiz_ve_yabanci_anahtarli_bildirim_reddedilir(self):
        olay = {"event": "delivered", "user-variables": {"sp_gonderim": self.gonderim2}}
        self.assertEqual(bildirim_gonder({"event-data": olay})[0], 401)
        yabanci = imzali_bildirim("hicbir-projenin-anahtari-degil", olay)
        self.assertEqual(bildirim_gonder(yabanci), (401, {"kod": "imza-gecersiz", "mesaj": "Bildirimin imzası geçersiz."}))
        self.assertEqual(self.durum(self.gonderim2), "kuyrukta")

    def test_islenirken_hata_veren_bildirim_kaybolmaz_yeniden_gelince_islenir(self):
        """Eski kod tekrar anahtarını işlemden önce yazıyordu. Hata olunca Mailgun'un yeniden gönderdiği bildirim atlanıyordu."""
        govde = imzali_bildirim(self.IKINCI_ANAHTAR, {"event": "delivered", "user-variables": {"sp_gonderim": self.gonderim2}})
        with patch.object(eposta, "durumu_yaz", side_effect=RuntimeError("deneme hatası")):
            with self.assertRaises(RuntimeError):
                eposta.mailgun_olayini_isle(govde)
        self.assertEqual(self.durum(self.gonderim2), "kuyrukta")
        # Mailgun aynı bildirimi yeniden gönderir. Bildirim bu kez işlenir.
        self.assertEqual(bildirim_gonder(govde), (200, {"durum": "tamam"}))
        self.assertEqual(self.durum(self.gonderim2), "teslim")
        # Olumlu satır: işlenmiş bildirim üçüncü kez gelirse yeniden işlenmez.
        self.assertEqual(bildirim_gonder(govde), (200, {"durum": "tekrar"}))

    def test_iki_proje_ayni_mailgun_hesabini_kullaniyorsa_bildirim_ikisinde_de_gecerlidir(self):
        self.ayar_yaz(self.sahip2, webhook_anahtari=self.BIRINCI_ANAHTAR)
        olay = {"event": "delivered", "user-variables": {"sp_gonderim": self.gonderim2}}
        self.assertEqual(bildirim_gonder(imzali_bildirim(self.BIRINCI_ANAHTAR, olay)), (200, {"durum": "tamam"}))
        self.assertEqual(self.durum(self.gonderim2), "teslim")


class TestBaglantiAyariYalitimi(EpostaYalitimTesti):
    """Posta kutusu ve takvim bağlantısı çağıranın projesinin `Connected App` kaydından kurulur."""

    def uygulama_kur(self, proje: str, tur: str) -> str:
        from sales_partner_core.crm import baglanti

        frappe.set_user("Administrator")
        kayit = frappe.get_doc(
            {
                "doctype": "Connected App",
                "provider_name": f"{proje} {tur}",
                "client_id": f"istemci-{proje}-{tur}",
                "client_secret": frappe.generate_hash(length=24),
                "authorization_uri": f"https://saglayici.ornek.test/yetki/{proje}",
                "token_uri": "https://saglayici.ornek.test/belirtec",
                "scopes": [{"scope": "ornek.okuma"}],
            }
        ).insert()
        frappe.db.set_value("SP Eposta Ayarlari", proje, baglanti.TURLER[tur]["alan"], kayit.name)
        return kayit.name

    def durum(self, kullanici: str, tur: str) -> str:
        return next(s["durum"] for s in self.al(kullanici, "crm/baglantilar")["baglantilar"] if s["tur"] == tur)

    def test_bir_projenin_kurdugu_baglanti_oteki_projede_kurulmamis_gorunur(self):
        self.uygulama_kur(BIRINCI, "gmail")
        for kullanici in BIRINCI_PROJE:
            self.assertEqual(self.durum(kullanici, "gmail"), "bagli-degil", kullanici)
        for kullanici in self.ikinci_proje:
            self.assertEqual(self.durum(kullanici, "gmail"), "kurulmadi", kullanici)
            sonuc = self.hata(self.istek(kullanici, "POST", "crm/baglantilar/gmail/baslat", {}))
            self.assertEqual(sonuc[:2], [409, "baglanti-kurulmadi"], kullanici)
        kurulum = {k["tur"]: k["kuruldu"] for k in self.al(SAHIP, "crm/baglantilar")["kurulum"]}
        kurulum2 = {k["tur"]: k["kuruldu"] for k in self.al(self.sahip2, "crm/baglantilar")["kurulum"]}
        self.assertEqual([kurulum["gmail"], kurulum2["gmail"]], [True, False])
        # İkinci proje kendi istemcisini kurar. Her proje kendi sağlayıcı adresine gider.
        self.uygulama_kur(IKINCI, "gmail")
        durum, ikinci = self.istek(self.ortak2, "POST", "crm/baglantilar/gmail/baslat", {})
        self.assertEqual(durum, 200, metin(ikinci))
        _, birinci = self.istek(ORTAK, "POST", "crm/baglantilar/gmail/baslat", {})
        self.assertIn("/yetki/segika", ikinci["adres"])
        self.assertIn("/yetki/istoc", birinci["adres"])
        self.assertIn("istemci-segika-gmail", ikinci["adres"])
        # Dönüş adresi projenin değil sitenin alan adını taşıyabilir. O parça karşılaştırılmaz.
        self.assertNotIn("istoc", re.sub(r"redirect_uri=[^&]*", "", ikinci["adres"]))
        self.assertNotIn("segika", re.sub(r"redirect_uri=[^&]*", "", birinci["adres"]))


# --- 3. Hazır yanıtlar --------------------------------------------------------------------


class TestHazirYanitYalitimi(AyarYalitimTesti):
    YOL = "crm/destek/hazir-yanitlar"
    ALANLAR = {"baslik": f"{GIZLI} teşekkür", "icerik": f"{GIZLI} metin. Sayın {{musteri_adi}}."}

    def basliklar(self, kullanici: str) -> list[str]:
        return [y["baslik"] for y in self.al(kullanici, self.YOL)["hazir_yanitlar"]]

    def depoyu_dene(self) -> None:
        yanit = self.ekle(self.sahip2, self.YOL, {"alanlar": self.ALANLAR})
        self.assertRegex(yanit["kod"], r"^HZY-\d{4}$")
        # Olumlu satır: yanıtı kendi projesi listeler ve talebe doldurur.
        for kullanici in self.ikinci_proje:
            self.assertEqual(self.basliklar(kullanici), [self.ALANLAR["baslik"]], kullanici)
        aday2 = self.aday_ac(self.ortak2, GIZLI)
        talep_govdesi = {"alanlar": {"konu": "Soru", "aciklama": "Mesaj.", "kategori": "satis-oncesi", "aday_kodu": aday2}}
        talep2 = self.ekle(self.ortak2, "crm/destek/talepler", talep_govdesi)["talep"]["kod"]
        dolu = self.al(self.ortak2, f"{self.YOL}/{yanit['kod']}/doldur", {"talep": talep2})
        self.assertIn(f"{GIZLI} metin. Sayın {GIZLI} Aday.", dolu["metin"])

        degisiklik = {"alanlar": {"baslik": "Sızma", "icerik": "Sızma."}, "surum": yanit["surum"]}
        yazabilen = (SAHIP, OPERASYON)
        for kullanici in BIRINCI_PROJE:
            # Muhasebe hazır yanıt listesini hiç göremez. Öteki roller boş liste görür.
            durum, liste = self.istek(kullanici, "GET", self.YOL)
            self.assertEqual(durum, 403 if kullanici == MUHASEBE else 200, kullanici)
            self.assertNotIn(GIZLI, metin(liste), kullanici)
            self.assertNotIn(yanit["kod"], metin(liste), kullanici)
            beklenen = 404 if kullanici in yazabilen else 403
            for yontem, yol, govde, sorgu in (
                ("PATCH", f"{self.YOL}/{yanit['kod']}", degisiklik, None),
                ("DELETE", f"{self.YOL}/{yanit['kod']}", None, None),
            ):
                durum, sonuc = self.istek(kullanici, yontem, yol, govde, sorgu)
                self.assertEqual(durum, beklenen, f"{kullanici} {yontem}: {metin(sonuc)[:200]}")
                self.assertNotIn(GIZLI, metin(sonuc), kullanici)
            durum, sonuc = self.istek(kullanici, "GET", f"{self.YOL}/{yanit['kod']}/doldur", sorgu={"talep": "TLP-0001"})
            self.assertEqual(durum, 403 if kullanici == MUHASEBE else 404, kullanici)
            self.assertNotIn(GIZLI, metin(sonuc), kullanici)
        self.izsiz(BIRINCI_PROJE, (GIZLI, yanit["kod"]))
        self.assertEqual(self.basliklar(self.sahip2), [self.ALANLAR["baslik"]])

        # Birinci proje aynı başlıkla yanıt açar. Yanıt "bu başlık var" demez ve başlık değişmeden döner.
        ayni = self.ekle(SAHIP, self.YOL, {"alanlar": {"baslik": self.ALANLAR["baslik"], "icerik": "Birinci projenin metni."}})
        self.assertEqual(ayni["baslik"], self.ALANLAR["baslik"])
        self.assertNotEqual(ayni["kod"], yanit["kod"])
        self.assertEqual(self.basliklar(SAHIP), [self.ALANLAR["baslik"]])
        self.assertEqual(self.basliklar(self.sahip2), [self.ALANLAR["baslik"]])
        # Olumlu satır: aynı projede aynı başlık ikinci kez açılmaz.
        self.assertEqual(self.hata(self.istek(SAHIP, "POST", self.YOL, {"alanlar": self.ALANLAR}))[:2], [400, "baslik-var"])
        # Tersi: ikinci proje birinci projenin yanıtını değiştiremez, silemez ve dolduramaz.
        ters = {"alanlar": {"baslik": "Sızma", "icerik": "Sızma."}, "surum": ayni["surum"]}
        self.assertEqual(self.istek(self.sahip2, "PATCH", f"{self.YOL}/{ayni['kod']}", ters)[0], 404)
        self.assertEqual(self.istek(self.sahip2, "DELETE", f"{self.YOL}/{ayni['kod']}")[0], 404)
        self.assertEqual(self.istek(self.ortak2, "PATCH", f"{self.YOL}/{ayni['kod']}", ters)[0], 403)
        self.assertEqual(self.istek(self.ortak2, "GET", f"{self.YOL}/{ayni['kod']}/doldur", sorgu={"talep": talep2})[0], 404)
        # İkinci proje kendi yanıtını yeniden adlandırır ve siler. Birinci projenin yanıtı yerinde kalır.
        yeni_baslik = {"alanlar": {"baslik": "Yeni başlık", "icerik": "Yeni metin."}, "surum": yanit["surum"]}
        durum, degisen = self.istek(self.sahip2, "PATCH", f"{self.YOL}/{yanit['kod']}", yeni_baslik)
        self.assertEqual([durum, degisen["baslik"]], [200, "Yeni başlık"])
        self.assertEqual(self.istek(self.sahip2, "DELETE", f"{self.YOL}/{yanit['kod']}")[0], 204)
        self.assertEqual(self.basliklar(self.sahip2), [])
        self.assertEqual(self.basliklar(SAHIP), [self.ALANLAR["baslik"]])

    def test_helpdesk_tablosunda_hazir_yanit_projeye_aittir(self):
        with patch.object(destek, "tablo_var", return_value=False):
            self.depoyu_dene()
            # İki tabloda da kaydın adı sitede tektir. İkinci kayıt projenin kodunu alır. Kullanıcı bu adı görmez.
            adlar = frappe.get_all("HD Saved Reply", fields=["name", "sp_proje", "sp_baslik"], order_by="creation asc")
            self.assertEqual([(a.name, a.sp_proje, a.sp_baslik) for a in adlar], [(f"{GIZLI} teşekkür (istoc)", BIRINCI, f"{GIZLI} teşekkür")])

    def test_tradehub_tablosunda_hazir_yanit_projeye_aittir(self):
        if not frappe.db.exists("DocType", "Helpdesk Canned Response"):
            self.skipTest("tradehub_core kurulu değil.")
        self.depoyu_dene()
        adlar = frappe.get_all("Helpdesk Canned Response", fields=["name", "sp_proje", "sp_baslik"], order_by="creation asc")
        self.assertEqual([(a.name, a.sp_proje, a.sp_baslik) for a in adlar], [(f"{GIZLI} teşekkür (istoc)", BIRINCI, f"{GIZLI} teşekkür")])


# --- 4. Çözüm süresi kuralları ------------------------------------------------------------


class TestCozumSuresiYalitimi(AyarYalitimTesti):
    """Çözüm süresi kuralının yazma ucu yoktur. Kuralı yönetici Frappe ekranından yazar. Burada okuma denenir."""

    SIMDI = "2026-11-18 10:00:00"

    def setUp(self):
        super().setUp()
        self.onceki_simdi = frappe.conf.get("sp_simdi")
        frappe.conf.sp_simdi = self.SIMDI

    def tearDown(self):
        frappe.conf.sp_simdi = self.onceki_simdi
        super().tearDown()

    def kural_yaz(self, proje: str, dakika: int, etkin: int = 1) -> None:
        """Projenin orta öncelik kuralını yazar. Kural varsa değiştirir."""
        frappe.set_user("Administrator")
        if frappe.db.exists("SP Destek SLA", f"{proje}-orta"):
            kural = frappe.get_doc("SP Destek SLA", f"{proje}-orta")
            kural.update({"etkin": etkin, "cozum_dakika": dakika})
            kural.save()
            return
        frappe.get_doc({"doctype": "SP Destek SLA", "proje": proje, "oncelik": "orta", "etkin": etkin, "cozum_dakika": dakika}).insert()

    def talep_ac(self, kullanici: str, aday: str) -> str:
        govde = {"alanlar": {"konu": "Süre denemesi", "aciklama": "Mesaj.", "kategori": "satis-oncesi", "oncelik": "orta", "aday_kodu": aday}}
        kod = self.ekle(kullanici, "crm/destek/talepler", govde)["talep"]["kod"]
        # Helpdesk açılış zamanını gerçek saatten yazar. Test saati sabittir. Açılış o ana taşınır.
        frappe.db.set_value("HD Ticket", {"sp_kod": kod}, {"creation": self.SIMDI, "opening_date": self.SIMDI[:10]}, update_modified=False)
        return kod

    def sla(self, kullanici: str, kod: str) -> str:
        return self.al(kullanici, f"crm/destek/talepler/{kod}")["talep"]["sla_cumlesi"]

    def test_bir_projenin_sure_kurali_oteki_projenin_talebini_etkilemez(self):
        talep2 = self.talep_ac(self.ortak2, self.aday_ac(self.ortak2, GIZLI))
        talep1 = self.talep_ac(ORTAK, "ADY-0001")
        # Talepler 18 Kasım 2026 Çarşamba günü saat 10:00'da açıldı. Birinci proje hazır süreyi kullanır: 1.440 dakika.
        # İkinci projenin örnek kuralı 720 dakikadır. Süre aynı gün saat 22:00'de dolar.
        hazir = "Çözüm süresi 19 Kasım 2026 Perşembe günü saat 10:00’da doluyor."
        self.assertEqual(self.sla(ORTAK, talep1), hazir)
        self.assertIn("18 Kasım 2026 Çarşamba günü saat 22:00", self.sla(self.ortak2, talep2))
        self.assertEqual([destek.sla_dakikalari(BIRINCI)["orta"], destek.sla_dakikalari(IKINCI)["orta"]], [1440, 720])
        self.assertEqual(destek.sla_dakikalari(IKINCI), {"acil": 120, "yuksek": 240, "orta": 720, "dusuk": 2880})
        # İkinci proje orta önceliği 60 dakika yapar.
        self.kural_yaz(IKINCI, 60)
        self.assertEqual(self.sla(self.ortak2, talep2), "Çözüm süresi 18 Kasım 2026 Çarşamba günü saat 11:00’de doluyor.")
        self.assertEqual(self.sla(self.sahip2, talep2), "Çözüm süresi 18 Kasım 2026 Çarşamba günü saat 11:00’de doluyor.")
        for kullanici in (SAHIP, OPERASYON, ORTAK):
            self.assertEqual(self.sla(kullanici, talep1), hazir, kullanici)
        self.assertEqual([destek.sla_dakikalari(BIRINCI)["orta"], destek.sla_dakikalari(IKINCI)["orta"]], [1440, 60])
        # Birinci proje kuralını kapatır. İkinci projenin süresi değişmez.
        self.kural_yaz(BIRINCI, 30, etkin=0)
        self.assertEqual(self.sla(ORTAK, talep1), "Bu talep için çözüm süresi tanımlı değil.")
        self.assertEqual(self.sla(self.ortak2, talep2), "Çözüm süresi 18 Kasım 2026 Çarşamba günü saat 11:00’de doluyor.")

    def test_projenin_kurali_platformun_ortak_kuralini_ezer(self):
        if not frappe.db.exists("DocType", "Helpdesk SLA Policy"):
            self.skipTest("tradehub_core kurulu değil.")
        frappe.set_user("Administrator")
        frappe.get_doc(
            {"doctype": "Helpdesk SLA Policy", "priority": "Medium", "is_active": 1, "first_response_minutes": 30, "resolution_minutes": 120}
        ).insert()
        # Platformun kuralı başlangıç değeridir. Kendi kuralı olmayan proje bu değeri kullanır.
        # İkinci projenin kendi kuralı vardır. O kural platformun kuralını ezer.
        self.assertEqual([destek.sla_dakikalari(BIRINCI)["orta"], destek.sla_dakikalari(IKINCI)["orta"]], [120, 720])
        self.kural_yaz(IKINCI, 60)
        self.assertEqual([destek.sla_dakikalari(BIRINCI)["orta"], destek.sla_dakikalari(IKINCI)["orta"]], [120, 60])

    def test_sure_kuralinin_ucu_yoktur(self):
        for kullanici in (SAHIP, self.sahip2):
            for yontem in ("GET", "POST", "PATCH", "DELETE"):
                for yol in ("crm/destek/sla", "crm/destek/sure-kurallari", "crm/destek/sla/segika-orta"):
                    self.assertEqual(self.istek(kullanici, yontem, yol, {})[0], 404, f"{kullanici} {yontem} {yol}")


# --- 5. Abonelik ve ödeme bildirimleri ----------------------------------------------------


class TestAbonelikYalitimi(AyarYalitimTesti):
    ODEME = {"odeme_tarihi": "2026-11-17", "tutar": 8000, "dekont_no": f"{GIZLI}-DEKONT-1"}

    def abonelik(self, kullanici: str) -> dict:
        return self.al(kullanici, "crm/abonelik")

    def test_her_proje_kendi_planini_ve_odeme_gecmisini_gorur(self):
        birinci, ikinci = self.abonelik(SAHIP), self.abonelik(self.sahip2)
        alanlar = ("plan_adi", "kullanici_siniri", "donem", "donem_tutari", "durum", "bitis_tarihi")
        self.assertEqual([birinci[a] for a in alanlar], ["Ekip", 10, "aylik", 4500, "etkin", "2026-11-30"])
        self.assertEqual([ikinci[a] for a in alanlar], ["Başlangıç", 6, "aylik", 8000, "etkin", "2026-12-15"])
        self.assertEqual([o["kod"] for o in birinci["odemeler"]], ["ODM-0001"])
        self.assertEqual([o["kod"] for o in ikinci["odemeler"]], ["ODM-5001"])
        self.assertEqual(ikinci["cumleler"][:2], ["Planınız Başlangıç planıdır. Bu plan en çok 6 kullanıcıya izin verir.", "Şu an 2 etkin kullanıcınız var."])
        self.assertNotIn("ODM-5001", metin(birinci))
        self.assertEqual(birinci["cumleler"][0], "Planınız Ekip planıdır. Bu plan en çok 10 kullanıcıya izin verir.")
        for iz in ("ODM-0001", "2026-10-0042", "Ekip", "Murat"):
            self.assertNotIn(iz, metin(ikinci), iz)
        self.assertEqual(self.abonelik(MUHASEBE)["plan_adi"], "Ekip")
        # Ekranı yalnız işletme sahibi ve muhasebe görür.
        for kullanici in (OPERASYON, LIDER, ORTAK, self.ortak2):
            self.assertEqual(self.istek(kullanici, "GET", "crm/abonelik")[0], 403, kullanici)

    def test_bir_projenin_odeme_bildirimi_oteki_projeye_gorunmez_ve_karara_baglanamaz(self):
        sonuc = self.ekle(self.sahip2, "crm/abonelik/odemeler", {"alanlar": self.ODEME})
        odeme = sonuc["odemeler"][0]
        self.assertEqual([odeme["durum"], odeme["dekont_no"]], ["onay-bekliyor", self.ODEME["dekont_no"]])
        self.assertEqual(sonuc["cumleler"][-1], "1 ödeme bildirimi onay bekliyor.")
        # Birinci projenin sahibi ve muhasebesi bildirimi görmez. "Onay bekliyor" cümlesi de yoktur.
        for kullanici in (SAHIP, MUHASEBE):
            veri = self.abonelik(kullanici)
            self.assertEqual([o["kod"] for o in veri["odemeler"]], ["ODM-0001"], kullanici)
            for iz in (GIZLI, odeme["kod"], "onay bekliyor"):
                self.assertNotIn(iz, metin(veri), f"{kullanici} {iz}")
        self.izsiz(BIRINCI_PROJE, (GIZLI, odeme["kod"]))
        # Birinci projenin hiçbir rolü bildirimi karara bağlayamaz.
        for kullanici in BIRINCI_PROJE:
            for karar in ("onayla", "reddet"):
                durum, yanit = self.istek(kullanici, "PATCH", f"crm/abonelik/odemeler/{odeme['kod']}", {"karar": karar, "surum": odeme["surum"]})
                self.assertEqual(durum, 404 if kullanici in (SAHIP, MUHASEBE) else 403, f"{kullanici} {karar}: {metin(yanit)}")
                self.assertNotIn(GIZLI, metin(yanit))
        self.assertEqual(frappe.db.get_value("SP CRM Odeme Bildirimi", odeme["kod"], ["durum", "proje"]), ("onay-bekliyor", IKINCI))
        # Tersi: ikinci projenin sahibi birinci projenin bildirimini karara bağlayamaz.
        durum, _ = self.istek(self.sahip2, "PATCH", "crm/abonelik/odemeler/ODM-0001", {"karar": "reddet", "surum": "1"})
        self.assertEqual(durum, 404)
        self.assertEqual(frappe.db.get_value("SP CRM Odeme Bildirimi", "ODM-0001", "durum"), "onaylandi")
        # Olumlu satır: kendi projesinin sahibi onaylar. Yalnız kendi aboneliği uzar.
        durum, onay = self.istek(self.sahip2, "PATCH", f"crm/abonelik/odemeler/{odeme['kod']}", {"karar": "onayla", "surum": odeme["surum"]})
        self.assertEqual([durum, onay["durum"], onay["bitis_tarihi"]], [200, "etkin", "2027-01-15"])
        self.assertEqual([self.abonelik(SAHIP)[a] for a in ("durum", "bitis_tarihi")], ["etkin", "2026-11-30"])

    def test_plani_olmayan_projede_ekrandaki_sinir_uygulanan_sinirla_aynidir(self):
        """Eski kod abonelik ekranında 0 kullanıcı yazıyor, kullanıcı davetinde 10 kullanıcıya izin veriyordu."""
        frappe.db.delete("SP CRM Abonelik", {"name": IKINCI})
        frappe.db.delete("SP CRM Odeme Bildirimi", {"proje": IKINCI})
        veri = self.abonelik(self.sahip2)
        self.assertEqual([veri["plan_adi"], veri["kullanici_siniri"], veri["durum"]], ["", 10, "deneme"])
        self.assertEqual(veri["cumleler"][0], "Henüz bir plan seçilmedi. Hesabınız en çok 10 kullanıcıya izin verir.")
        self.assertEqual(self.al(self.sahip2, "crm/kullanicilar")["sinir_cumlesi"], "Planınız 10 kullanıcıya izin verir. 8 kullanıcı daha davet edebilirsiniz.")
        # Olumlu satır: planı olan projede hiçbir şey değişmez.
        self.assertEqual(self.abonelik(SAHIP)["cumleler"][0], "Planınız Ekip planıdır. Bu plan en çok 10 kullanıcıya izin verir.")

    def test_ilk_onaylanan_odeme_plan_kaydini_ekrandaki_degerlerle_acar(self):
        """Eski kod ilk onayda sınırı ve dönemi boş bir plan kaydı açıyordu."""
        frappe.db.delete("SP CRM Abonelik", {"name": IKINCI})
        frappe.db.delete("SP CRM Odeme Bildirimi", {"proje": IKINCI})
        once = self.abonelik(self.sahip2)
        odeme = self.ekle(self.sahip2, "crm/abonelik/odemeler", {"alanlar": self.ODEME})["odemeler"][0]
        durum, onay = self.istek(self.sahip2, "PATCH", f"crm/abonelik/odemeler/{odeme['kod']}", {"karar": "onayla", "surum": odeme["surum"]})
        self.assertEqual([durum, onay["durum"], onay["kullanici_siniri"], onay["donem"]], [200, "etkin", once["kullanici_siniri"], once["donem"]])
        kayit = frappe.db.get_value("SP CRM Abonelik", IKINCI, ["proje", "kullanici_siniri", "donem", "durum"])
        self.assertEqual(kayit, (IKINCI, 10, "aylik", "etkin"))
        # Bitiş günü bugünden bir dönem sonradır. Örnek verinin bugünü 18 Kasım 2026 günüdür.
        self.assertEqual(onay["bitis_tarihi"], "2026-12-18")
        # Olumlu satır: var olan planın sınırı ve dönemi onayla değişmez.
        ikinci_odeme = self.ekle(SAHIP, "crm/abonelik/odemeler", {"alanlar": {**self.ODEME, "tutar": 4500}})["odemeler"][0]
        self.istek(SAHIP, "PATCH", f"crm/abonelik/odemeler/{ikinci_odeme['kod']}", {"karar": "onayla", "surum": ikinci_odeme["surum"]})
        self.assertEqual(frappe.db.get_value("SP CRM Abonelik", BIRINCI, ["plan_adi", "kullanici_siniri", "donem"]), ("Ekip", 10, "aylik"))

    def test_dekont_denetimi_projenin_icindedir(self):
        # Birinci projenin dekont numarası ikinci projede kullanılabilir. Yanıt numaranın var olduğunu söylemez.
        ayni = {**self.ODEME, "dekont_no": "2026-10-0042"}
        self.ekle(self.sahip2, "crm/abonelik/odemeler", {"alanlar": ayni})
        # Olumlu satır: aynı projede aynı dekont ikinci kez bildirilemez.
        self.assertEqual(self.hata(self.istek(SAHIP, "POST", "crm/abonelik/odemeler", {"alanlar": {**ayni, "tutar": 4500}}))[:2], [409, "dekont-var"])
        self.assertEqual(self.hata(self.istek(self.sahip2, "POST", "crm/abonelik/odemeler", {"alanlar": ayni}))[:2], [409, "dekont-var"])

    def test_kullanici_siniri_cagiranin_projesinin_planindan_ve_kullanicilarindan_sayilir(self):
        once = self.al(SAHIP, "crm/kullanicilar")["sinir_cumlesi"]
        ikinci_once = self.al(self.sahip2, "crm/kullanicilar")
        self.assertEqual(ikinci_once["sinir_cumlesi"], "Planınız 6 kullanıcıya izin verir. 4 kullanıcı daha davet edebilirsiniz.")
        self.assertEqual(once, "Planınız 10 kullanıcıya izin verir. 3 kullanıcı daha davet edebilirsiniz.")
        # İkinci proje sınırına kadar davet eder. Birinci projenin sayısı değişmez.
        for no in range(1, 5):
            self.ekle(self.sahip2, "crm/kullanicilar", {"alanlar": {"ad": f"Davetli {no}", "eposta": f"davetli{no}.segika@ornek.test", "rol": "operasyon"}})
        dolu = self.hata(self.istek(self.sahip2, "POST", "crm/kullanicilar", {"alanlar": {"ad": "Fazla Kişi", "eposta": "fazla.segika@ornek.test", "rol": "operasyon"}}))
        self.assertEqual(dolu, [409, "plan-siniri", "Planınız 6 kullanıcıya izin verir. Sınır doldu. Önce bir hesabı kapatın ya da planınızı büyütün."])
        self.assertEqual(self.al(SAHIP, "crm/kullanicilar")["sinir_cumlesi"], once)
        # Olumlu satır: birinci proje davet etmeye devam eder.
        self.ekle(SAHIP, "crm/kullanicilar", {"alanlar": {"ad": "Yeni Kişi", "eposta": "yeni.istoc@ornek.test", "rol": "operasyon"}})


class TestGizliAnahtarHataGunlugu(EpostaYalitimTesti):
    """Gizli anahtar hata günlüğüne yazılmaz.

    Frappe geliştirici kipinde hatanın izine yerel değişkenleri de yazar. Kaynak: `frappe.utils.get_traceback`.
    Adında `key`, `secret`, `token` ya da `password` geçen değişkeni maskeler. Türkçe adı maskelemez.
    Eski kod açık anahtarı `anahtar` adlı değişkende tutuyordu. O ad maskelenmiyordu.
    """

    API_ANAHTARI = "deneme-gizli-api-anahtari-7f3c"

    def hata_gunlugu(self, islev) -> str:
        """İşlevi çalıştırır, beklenen hatayı Frappe'nin hata günlüğüne yazdırır ve yazılan izi döner."""
        onceki = frappe.conf.get("developer_mode")
        frappe.conf.developer_mode = 1
        kayit = None
        try:
            try:
                islev()
            except Exception:  # noqa: BLE001 - test hatanın günlüğe nasıl yazıldığına bakar
                iz = frappe.get_traceback(with_context=True)
                kayit = frappe.log_error(title="Gizli anahtar testi")
            else:
                self.fail("İşlev hata vermedi. Test bir şey kanıtlamıyor.")
        finally:
            frappe.conf.developer_mode = onceki
        # Hata günlüğü tablosu işlem geri alınınca silinmez. Test kendi kaydını siler.
        yazilan = (kayit.error if kayit else "") or ""
        if kayit and kayit.name:
            frappe.db.delete("Error Log", {"name": kayit.name})
        # İz yerel değişkenleri gerçekten taşır. Taşımasaydı test hiçbir şey kanıtlamazdı.
        self.assertIn("kayit =", iz + yazilan)
        return iz + "\n" + yazilan

    def kutuphane_hatasi(self, adres, auth=None, **girdi):
        """`requests` kütüphanesinin yerine geçer. Kütüphane çerçevesi anahtarı `auth` değişkeninde tutar."""
        raise RuntimeError("kütüphane içinde beklenmeyen hata")

    def test_gonderim_isi_hata_verirse_api_anahtari_gunluge_yazilmaz(self):
        self.ayar_yaz(SAHIP, gonderim_yolu="mailgun-api", api_anahtari=self.API_ANAHTARI)
        gonderim = self.gonder(ORTAK, "ADY-0001")["kod"]
        frappe.set_user("Administrator")
        # Kütüphanenin içinde beklenmeyen bir hata.
        with patch("sales_partner_core.crm.eposta.requests.post", side_effect=self.kutuphane_hatasi):
            iz = self.hata_gunlugu(lambda: eposta.mailgun_ile_gonder(gonderim))
        self.assertIn("mailgun_ile_gonder", iz)
        self.assertNotIn(self.API_ANAHTARI, iz)
        # Anahtar okunduktan sonra aynı çerçevede başka bir hata.
        with patch.object(eposta, "mailgun_adresi", side_effect=RuntimeError("deneme hatası")):
            iz = self.hata_gunlugu(lambda: eposta.mailgun_ile_gonder(gonderim))
        self.assertIn("mailgun_ile_gonder", iz)
        self.assertNotIn(self.API_ANAHTARI, iz)
        # Olumlu satır: bağlantı hatası eskisi gibi gönderimin durumuna yazılır ve iş hata vermez.
        import requests

        with patch("sales_partner_core.crm.eposta.requests.post", side_effect=requests.ConnectionError("bağlantı yok")):
            eposta.mailgun_ile_gonder(gonderim)
        self.assertEqual(frappe.db.get_value("SP Eposta Gonderimi", gonderim, ["durum", "hata"]), ("hata", "ConnectionError"))

    def test_baglanti_sinamasi_hata_verirse_api_anahtari_gunluge_yazilmaz(self):
        self.ayar_yaz(SAHIP, gonderim_yolu="mailgun-api", api_anahtari=self.API_ANAHTARI)
        self.ol(SAHIP)
        with patch("sales_partner_core.crm.eposta.requests.get", side_effect=self.kutuphane_hatasi):
            iz = self.hata_gunlugu(lambda: eposta.sina(self.b))
        self.assertIn("_mailgun_alanini_dene", iz)
        self.assertNotIn(self.API_ANAHTARI, iz)

    def test_bildirim_imzasi_denetlenirken_hata_olursa_imza_anahtari_gunluge_yazilmaz(self):
        self.ayar_yaz(SAHIP, webhook_anahtari=self.BIRINCI_ANAHTAR)
        self.ayar_yaz(self.sahip2, webhook_anahtari=self.IKINCI_ANAHTAR)
        govde = imzali_bildirim(self.BIRINCI_ANAHTAR, {"event": "delivered"})
        # Hata imza karşılaştırılırken çıkar. O anda iki çerçeve de açık anahtarı taşır.
        with patch.object(eposta.hmac, "compare_digest", side_effect=RuntimeError("deneme hatası")):
            iz = self.hata_gunlugu(lambda: eposta.mailgun_olayini_isle(govde))
        self.assertIn("imzayi_dogrulayan_projeler", iz)
        self.assertIn("imza_gecerli", iz)
        for anahtar in (self.BIRINCI_ANAHTAR, self.IKINCI_ANAHTAR):
            self.assertNotIn(anahtar, iz)


# --- Hakediş: ortak türleri ---------------------------------------------------------------


class TestOrtakTuruYalitimi(AyarYalitimTesti):
    """Bir projenin eklediği ortak türü öteki projede görünmez. Kurulumla gelen hazır türler ortaktır."""

    HAZIR = ["cozum-ortagi", "kadrolu-uzman", "marka-elcisi", "mevcut-musteri"]
    TUR = {
        "ad": f"{GIZLI} Bayi",
        "aciklama": f"{GIZLI} açıklama.",
        "katkilar": ["kapatir", "tanistir"],
        "odeme_bicimi": "nakit",
        "vergi_profili": "fatura",
        "gorunurluk": {"alt_seviye_sayisi": 1, "ad_gorunur": True, "toplam_gorunur": False, "musteri_adi_gorunur": False},
        "alan_semasi": {"type": "object", "properties": {"bolge": {"type": "string", "title": "Bölge"}}},
    }

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        from sales_partner_core.hakedis import tohum as hakedis_tohumu
        from sales_partner_core.hakedis import yollar as hakedis_yollari

        frappe.set_user("Administrator")
        # Geri alınan bir test işareti önbellekte boş bırakabilir. İşaret veritabanından okunur.
        frappe.cache_manager.clear_defaults_cache()
        if not frappe.db.get_default(hakedis_yollari.ORNEK_VERI_AYARI):
            hakedis_tohumu.calistir()

    def kodlar(self, kullanici: str) -> list[str]:
        return sorted(t["kod"] for t in self.al(kullanici, "turler")["turler"])

    def test_bir_projenin_ekledigi_tur_oteki_projede_gorunmez_ve_degistirilemez(self):
        once = frappe.db.count("SP HK Kural Seti", {"proje": BIRINCI})
        tur = self.ekle(self.sahip2, "turler", self.TUR)["tur"]
        kod = tur["kod"]
        # Olumlu satır: türü ve ilk taslağını kendi projesi görür.
        self.assertEqual(self.kodlar(self.sahip2), sorted([*self.HAZIR, kod]))
        self.assertEqual(self.al(self.sahip2, f"turler/{kod}/kurallar/1")["durum"], "taslak")
        # Birinci projenin yönetim ekibi türü listede, ayrıntıda, kuralda, şemada ve matriste göremez.
        for kullanici in (SAHIP, MUHASEBE, OPERASYON):
            self.assertEqual(self.kodlar(kullanici), self.HAZIR, kullanici)
            for yol in (f"turler/{kod}", f"turler/{kod}/kurallar/1", f"sema/ortak-turu/{kod}"):
                durum, yanit = self.istek(kullanici, "GET", yol)
                self.assertEqual(durum, 404, f"{kullanici} {yol}: {metin(yanit)[:200]}")
            self.assertNotIn(GIZLI, metin(self.al(kullanici, "kural-matrisi")), kullanici)
        for kullanici in (LIDER, ORTAK):
            self.assertEqual(self.istek(kullanici, "GET", "turler")[0], 403, kullanici)
        # Birinci projenin sahibi türün taslağını değiştiremez, yeni taslak açamaz ve yayınlayamaz.
        govde = {"yururluk_tarihi": "2026-12-01", "bloklar": []}
        for yontem in ("PUT", "POST", "PATCH"):
            durum, yanit = self.istek(SAHIP, yontem, f"turler/{kod}/kurallar/1", govde)
            self.assertEqual(durum, 404, f"{yontem}: {metin(yanit)[:200]}")
        self.assertIn(GIZLI, metin(self.al(self.sahip2, "kural-matrisi")))
        # Öteki projeye taslak yazılmadı.
        self.assertEqual(frappe.db.count("SP HK Kural Seti", {"proje": BIRINCI}), once)
        self.assertEqual(frappe.db.count("SP HK Kural Seti", {"proje": IKINCI, "tur": kod}), 1)
        # Birinci proje aynı adla kendi türünü ekler. İkinci projenin türü değişmez.
        kendi = self.ekle(SAHIP, "turler", {**self.TUR, "aciklama": "Birinci projenin açıklaması."})["tur"]
        self.assertEqual(kendi["kod"], kod)
        self.assertEqual(self.al(self.sahip2, f"turler/{kod}")["tur"]["aciklama"], f"{GIZLI} açıklama.")
        self.assertEqual(self.al(SAHIP, f"turler/{kod}")["tur"]["aciklama"], "Birinci projenin açıklaması.")
        self.assertEqual(self.hata(self.istek(SAHIP, "POST", "turler", self.TUR))[:2], [409, "tur-var"])


# --- Ön yüz adresi ------------------------------------------------------------------------


class TestOnYuzAdresiYalitimi(AyarYalitimTesti):
    def setUp(self):
        super().setUp()
        self.onceki_adres = frappe.conf.get("sp_on_yuz_adresi")

    def tearDown(self):
        frappe.conf.sp_on_yuz_adresi = self.onceki_adres
        super().tearDown()

    def test_teklif_baglantisi_cagiranin_projesinin_adresini_tasir(self):
        uc = "/api/method/sales_partner_core.rest.yonlendir?yol=teklif/"
        frappe.conf.sp_on_yuz_adresi = {BIRINCI: "https://istoc.ornek.test/", IKINCI: "https://segika.ornek.test"}
        firsat2 = self.firsat_ac(self.ortak2, GIZLI)
        alanlar = {"para_birimi": "TRY", "gecerlilik_tarihi": "2026-12-15", "kalemler": [{"urun_kodu": "URN-0006", "miktar": 1}]}
        teklif2 = self.ekle(self.ortak2, "crm/teklifler", {"firsat_kodu": firsat2, "alanlar": alanlar})["kod"]
        durum, ikinci = self.istek(self.ortak2, "POST", f"crm/teklifler/{teklif2}/baglanti")
        self.assertEqual(durum, 200, metin(ikinci))
        durum, birinci = self.istek(ORTAK, "POST", "crm/teklifler/TKL-0001/baglanti")
        self.assertEqual(durum, 200, metin(birinci))
        self.assertTrue(ikinci["adres"].startswith(f"https://segika.ornek.test{uc}"), ikinci["adres"])
        self.assertTrue(birinci["adres"].startswith(f"https://istoc.ornek.test{uc}"), birinci["adres"])
        # Teklif kaydı da aynı adresi gösterir.
        self.assertEqual(self.al(self.ortak2, f"crm/teklifler/{teklif2}")["baglanti"]["adres"], ikinci["adres"])
        self.assertEqual(self.al(ORTAK, "crm/teklifler/TKL-0001")["baglanti"]["adres"], birinci["adres"])
        # Tek adres yazılmışsa bütün projeler o adresi kullanır. Eski kurulum böyle çalışmaya devam eder.
        frappe.conf.sp_on_yuz_adresi = "https://ortak.ornek.test"
        self.assertTrue(self.al(ORTAK, "crm/teklifler/TKL-0001")["baglanti"]["adres"].startswith(f"https://ortak.ornek.test{uc}"))


# --- Taşıma yaması ------------------------------------------------------------------------


class TestAyarlariProjeyeTasima(AyarYalitimTesti):
    """`ayarlari_projeye_tasi` yaması eski ortak kayıtları varsayılan projeye taşır."""

    ESKI_ANAHTAR = "deneme-eski-api-anahtari"

    def setUp(self):
        super().setUp()
        self.onceki = frappe.conf.get("sp_varsayilan_proje")
        frappe.set_user("Administrator")
        # Eski kurulumun hâli: tek kayıtlı ayar, projesi olmayan ürün, kur, bildirim ve hesap.
        frappe.db.delete("SP Eposta Ayarlari", {"name": BIRINCI})
        frappe.db.delete("SP CRM Abonelik", {"name": BIRINCI})
        for alan, deger in (("gonderen_adresi", "eski@ornek.test"), ("alan_adi", "mg.eski.test"), ("eposta_hesabi", "Mailgun"), ("api_anahtari", "*" * 10)):
            frappe.db.sql("insert into `tabSingles` (doctype, field, value) values (%s, %s, %s)", ("SP Eposta Ayarlari", alan, deger))
        for alan, deger in (("plan_adi", "Eski plan"), ("kullanici_siniri", "7"), ("bitis_tarihi", "2026-12-01")):
            frappe.db.sql("insert into `tabSingles` (doctype, field, value) values (%s, %s, %s)", ("SP CRM Abonelik", alan, deger))
        set_encrypted_password("SP Eposta Ayarlari", "SP Eposta Ayarlari", self.ESKI_ANAHTAR, "api_anahtari")
        frappe.db.sql("update `tabSP CRM Kur` set name = 'USD', proje = null where name = 'istoc-USD'")
        frappe.db.set_value("CRM Product", "URN-0001", "sp_proje", None, update_modified=False)
        frappe.db.set_value("SP CRM Odeme Bildirimi", "ODM-0001", "proje", None, update_modified=False)
        frappe.db.set_value("Email Account", "Mailgun", "sp_proje", None, update_modified=False)
        # Eski kurulumda uçtan eklenmiş bir ortak türü. Projesi yazılmamıştır.
        frappe.get_doc(
            {"doctype": "SP HK Ortak Turu", "anahtar": "eski-ozel-tur", "ad": "Eski Özel Tür", "odeme_bicimi": "nakit", "veri": "{}"}
        ).insert()

    def tearDown(self):
        frappe.conf.sp_varsayilan_proje = self.onceki
        super().tearDown()

    def calistir(self) -> None:
        from sales_partner_core.patches import ayarlari_projeye_tasi

        frappe.set_user("Administrator")
        ayarlari_projeye_tasi.execute()

    def test_varsayilan_proje_belirsizse_yama_durur_ve_hicbir_seyi_tasimaz(self):
        frappe.conf.sp_varsayilan_proje = None
        with self.assertRaises(frappe.ValidationError) as yakalanan:
            self.calistir()
        self.assertIn("sp_varsayilan_proje", str(yakalanan.exception))
        self.assertFalse(frappe.db.exists("SP Eposta Ayarlari", BIRINCI))
        self.assertEqual(frappe.db.count("Singles", {"doctype": "SP Eposta Ayarlari"}), 4)
        self.assertIsNone(frappe.db.get_value("CRM Product", "URN-0001", "sp_proje"))

    def test_eski_kayitlar_varsayilan_projeye_tasinir_ve_yama_yinelenebilir(self):
        frappe.conf.sp_varsayilan_proje = BIRINCI
        self.calistir()
        ayar = frappe.get_doc("SP Eposta Ayarlari", BIRINCI)
        self.assertEqual([ayar.proje, ayar.gonderen_adresi, ayar.alan_adi], [BIRINCI, "eski@ornek.test", "mg.eski.test"])
        # Gizli anahtar yeni kayda şifreli taşındı. Eski kaydın anahtarı silindi.
        self.assertEqual(ayar.get_password("api_anahtari"), self.ESKI_ANAHTAR)
        eski = get_decrypted_password("SP Eposta Ayarlari", "SP Eposta Ayarlari", "api_anahtari", raise_exception=False)
        self.assertIsNone(eski)
        plan = frappe.db.get_value("SP CRM Abonelik", BIRINCI, ["plan_adi", "kullanici_siniri"])
        self.assertEqual(plan, ("Eski plan", 7))
        self.assertEqual(frappe.db.count("Singles", {"doctype": ("in", ["SP Eposta Ayarlari", "SP CRM Abonelik"])}), 0)
        self.assertEqual(frappe.db.get_value("SP CRM Kur", "istoc-USD", ["proje", "kur"]), (BIRINCI, 40))
        self.assertFalse(frappe.db.exists("SP CRM Kur", "USD"))
        self.assertEqual(frappe.db.get_value("CRM Product", "URN-0001", "sp_proje"), BIRINCI)
        self.assertEqual(frappe.db.get_value("SP CRM Odeme Bildirimi", "ODM-0001", "proje"), BIRINCI)
        self.assertEqual(frappe.db.get_value("Email Account", "Mailgun", "sp_proje"), BIRINCI)
        # Sonradan eklenen tür varsayılan projeye geçer. Kurulumla gelen hazır tür ortak kalır.
        self.assertEqual(frappe.db.get_value("SP HK Ortak Turu", "eski-ozel-tur", "proje"), BIRINCI)
        self.assertIsNone(frappe.db.get_value("SP HK Ortak Turu", "cozum-ortagi", "proje"))
        # İkinci projenin kayıtlarına dokunulmadı.
        self.assertEqual(frappe.db.get_value("SP Eposta Ayarlari", IKINCI, "gonderen_adresi"), "satis@segika.ornek.test")
        self.assertEqual(frappe.db.get_value("CRM Product", "URN-0006", "sp_proje"), IKINCI)
        # Yama yeniden çalışınca hiçbir şey değişmez. Taşınacak kayıt kalmadığı için proje de aranmaz.
        once = frappe.db.get_value("SP Eposta Ayarlari", BIRINCI, "modified")
        frappe.conf.sp_varsayilan_proje = None
        self.calistir()
        self.assertEqual(frappe.db.get_value("SP Eposta Ayarlari", BIRINCI, "modified"), once)
        self.assertEqual(frappe.db.count("SP Eposta Ayarlari"), 2)

    def test_hic_projesi_olmayan_sitede_yama_hicbir_sey_yapmaz(self):
        """Yalnız pazaryeri olan sitede `SP Proje` kaydı yoktur. Eski kod ilk projesiz üründe duruyordu."""
        frappe.conf.sp_varsayilan_proje = None
        frappe.db.delete("SP Kullanici Profili")
        frappe.db.delete("SP Proje")
        self.calistir()
        self.assertEqual(frappe.db.count("Singles", {"doctype": "SP Eposta Ayarlari"}), 4)
        self.assertIsNone(frappe.db.get_value("CRM Product", "URN-0001", "sp_proje"))
        self.assertTrue(frappe.db.exists("SP CRM Kur", "USD"))
        self.assertIsNone(frappe.db.get_value("SP HK Ortak Turu", "eski-ozel-tur", "proje"))

    def test_yeni_tabloda_alani_olmayan_eski_deger_yerinde_kalir(self):
        """Eski kod yeni tabloda karşılığı olmayan eski değeri sessizce siliyordu."""
        import contextlib
        import io

        frappe.conf.sp_varsayilan_proje = BIRINCI
        for alan, deger in (("kaldirilan_alan", "eski değer"), ("baska_eski_alan", "7")):
            frappe.db.sql("insert into `tabSingles` (doctype, field, value) values (%s, %s, %s)", ("SP Eposta Ayarlari", alan, deger))
        cikti = io.StringIO()
        with contextlib.redirect_stdout(cikti):
            self.calistir()
        # Taşınan değerler taşındı. Karşılığı olmayan iki değer eski yerinde durur.
        self.assertEqual(frappe.db.get_value("SP Eposta Ayarlari", BIRINCI, "gonderen_adresi"), "eski@ornek.test")
        kalan = dict(frappe.db.sql("select field, value from `tabSingles` where doctype = 'SP Eposta Ayarlari'"))
        self.assertEqual(kalan, {"kaldirilan_alan": "eski değer", "baska_eski_alan": "7"})
        self.assertIn("SP Eposta Ayarlari: 2 eski değer", cikti.getvalue())
        self.assertNotIn("eski değer\n", cikti.getvalue().replace("2 eski değer", ""))
        # Yama yeniden çalışınca durmaz. Kalan iki değer çakışma sayılmaz.
        cikti = io.StringIO()
        with contextlib.redirect_stdout(cikti):
            self.calistir()
        self.assertEqual(frappe.db.count("Singles", {"doctype": "SP Eposta Ayarlari"}), 2)
        self.assertEqual(frappe.db.count("SP Eposta Ayarlari"), 2)

    def test_projenin_kaydi_varken_eski_tek_kayit_doluysa_yama_durur_ve_hicbir_seyi_silmez(self):
        """Eski kod bu durumda eski tek kaydı ve gizli anahtarını sessizce siliyordu."""
        frappe.conf.sp_varsayilan_proje = BIRINCI
        frappe.get_doc({"doctype": "SP Eposta Ayarlari", "proje": BIRINCI, "gonderen_adresi": "yeni@ornek.test"}).insert()
        with self.assertRaises(frappe.ValidationError) as yakalanan:
            self.calistir()
        ileti = str(yakalanan.exception)
        for parca in ("SP Eposta Ayarlari", "tabSingles", BIRINCI, "hiçbir kaydı silmedi"):
            self.assertIn(parca, ileti)
        self.assertNotIn(self.ESKI_ANAHTAR, ileti)
        # Yama durduğunda Frappe hatanın izini yerel değişkenlerle günlüğe yazar. Eski anahtar o ize girmez.
        onceki = frappe.conf.get("developer_mode")
        frappe.conf.developer_mode = 1
        try:
            try:
                self.calistir()
            except frappe.ValidationError:
                iz = frappe.get_traceback(with_context=True)
        finally:
            frappe.conf.developer_mode = onceki
        self.assertIn("_tek_kaydi_tasi", iz)
        self.assertIn("degerler =", iz)
        self.assertNotIn(self.ESKI_ANAHTAR, iz)
        # Eski kayıt, gizli anahtarı ve yeni kayıt olduğu gibi durur.
        self.assertEqual(frappe.db.count("Singles", {"doctype": "SP Eposta Ayarlari"}), 4)
        eski = get_decrypted_password("SP Eposta Ayarlari", "SP Eposta Ayarlari", "api_anahtari", raise_exception=False)
        self.assertEqual(eski, self.ESKI_ANAHTAR)
        self.assertEqual(frappe.db.get_value("SP Eposta Ayarlari", BIRINCI, "gonderen_adresi"), "yeni@ornek.test")
        # Olumlu satır: yönetici eski kaydı silince yama tamamlanır.
        frappe.db.delete("Singles", {"doctype": "SP Eposta Ayarlari"})
        frappe.db.delete("__Auth", {"doctype": "SP Eposta Ayarlari", "name": "SP Eposta Ayarlari"})
        self.calistir()
        self.assertEqual(frappe.db.get_value("SP CRM Abonelik", BIRINCI, "plan_adi"), "Eski plan")

    def test_yalniz_gizli_anahtar_kalmis_eski_tek_kayit_da_yamayi_durdurur(self):
        frappe.conf.sp_varsayilan_proje = BIRINCI
        frappe.db.delete("Singles", {"doctype": "SP Eposta Ayarlari"})
        frappe.get_doc({"doctype": "SP Eposta Ayarlari", "proje": BIRINCI, "gonderen_adresi": "yeni@ornek.test"}).insert()
        with self.assertRaises(frappe.ValidationError):
            self.calistir()
        eski = get_decrypted_password("SP Eposta Ayarlari", "SP Eposta Ayarlari", "api_anahtari", raise_exception=False)
        self.assertEqual(eski, self.ESKI_ANAHTAR)

    def test_projenin_satiri_varken_eski_kur_ve_sure_satiri_yamayi_durdurur(self):
        """Eski kod yeni adı dolu olan eski satırı sessizce siliyordu."""
        frappe.conf.sp_varsayilan_proje = BIRINCI
        frappe.get_doc({"doctype": "SP CRM Kur", "proje": BIRINCI, "para_birimi": "USD", "kur": 99}).insert()
        self.assertTrue(frappe.db.exists("SP CRM Kur", "istoc-USD"))
        with self.assertRaises(frappe.ValidationError) as yakalanan:
            self.calistir()
        for parca in ("SP CRM Kur", "USD", "istoc-USD", "hiçbir kaydı silmedi"):
            self.assertIn(parca, str(yakalanan.exception))
        self.assertEqual(frappe.db.get_value("SP CRM Kur", "USD", "kur"), 40)
        self.assertEqual(frappe.db.get_value("SP CRM Kur", "istoc-USD", "kur"), 99)
        # Aynı kural çözüm süresi satırında da geçerlidir.
        frappe.db.delete("SP CRM Kur", {"name": "USD"})
        frappe.db.delete("SP Destek SLA", {"proje": BIRINCI})
        frappe.get_doc({"doctype": "SP Destek SLA", "proje": BIRINCI, "oncelik": "yuksek", "cozum_dakika": 90, "etkin": 1}).insert()
        frappe.db.sql("update `tabSP Destek SLA` set name = 'yuksek', proje = null where name = 'istoc-yuksek'")
        frappe.get_doc({"doctype": "SP Destek SLA", "proje": BIRINCI, "oncelik": "yuksek", "cozum_dakika": 45, "etkin": 1}).insert()
        with self.assertRaises(frappe.ValidationError) as yakalanan:
            self.calistir()
        self.assertIn("istoc-yuksek", str(yakalanan.exception))
        self.assertEqual(frappe.db.get_value("SP Destek SLA", "yuksek", "cozum_dakika"), 90)
        self.assertEqual(frappe.db.get_value("SP Destek SLA", "istoc-yuksek", "cozum_dakika"), 45)

    def test_iki_proje_ayni_onceligi_ve_ayni_para_birimini_tasir(self):
        # Eski tabloda öncelik ve para birimi tekil alandı. Yeni tabloda tekil olan projeyle birlikte addır.
        for tablo in ("SP Destek SLA", "SP CRM Kur"):
            dizinler = frappe.db.sql(f"show index from `tab{tablo}`", as_dict=True)
            tekiller = sorted({d["Key_name"] for d in dizinler if not d["Non_unique"]})
            self.assertEqual(tekiller, ["PRIMARY"], tablo)
        frappe.db.delete("SP Destek SLA", {"oncelik": "yuksek"})
        for proje, dakika in ((BIRINCI, 60), (IKINCI, 120)):
            frappe.get_doc({"doctype": "SP Destek SLA", "proje": proje, "oncelik": "yuksek", "cozum_dakika": dakika, "etkin": 1}).insert()
        self.assertEqual(sorted(frappe.get_all("SP Destek SLA", filters={"oncelik": "yuksek"}, pluck="name")), ["istoc-yuksek", "segika-yuksek"])
        kurlar = dict(frappe.get_all("SP CRM Kur", filters={"para_birimi": "EUR"}, fields=["proje", "kur"], as_list=True))
        if BIRINCI not in kurlar:
            frappe.get_doc({"doctype": "SP CRM Kur", "proje": BIRINCI, "para_birimi": "EUR", "kur": 44}).insert()
        if IKINCI not in kurlar:
            frappe.get_doc({"doctype": "SP CRM Kur", "proje": IKINCI, "para_birimi": "EUR", "kur": 48}).insert()
        self.assertEqual(sorted(frappe.get_all("SP CRM Kur", filters={"para_birimi": "EUR"}, pluck="name")), ["istoc-EUR", "segika-EUR"])
        # Olumlu satır: aynı projede aynı para birimi ikinci kez eklenemez.
        with self.assertRaises(frappe.DuplicateEntryError):
            frappe.get_doc({"doctype": "SP CRM Kur", "proje": IKINCI, "para_birimi": "EUR", "kur": 50}).insert()


class TestProjeDisiPaylasimTemizligi(AyarYalitimTesti):
    """`proje_disi_paylasimlari_sil` yaması proje kuralından önce açılmış paylaşımları siler."""

    def setUp(self):
        super().setUp()
        # Olağan durum: yönetici varsayılan projeyi yazmıştır. Belirsiz durumun testi ayarı kendisi siler.
        self.onceki = frappe.conf.get("sp_varsayilan_proje")
        frappe.conf.sp_varsayilan_proje = BIRINCI

    def tearDown(self):
        frappe.conf.sp_varsayilan_proje = self.onceki
        super().tearDown()

    def paylas(self, tablo: str, ad: str, kullanici: str | None = None, herkes: int = 0) -> str:
        # Eski paylaşım doğrudan yazılır. Bugünkü kanca bu paylaşımı proje kullanıcısına açtırmaz.
        belge = frappe.get_doc(
            {"doctype": "DocShare", "share_doctype": tablo, "share_name": ad, "user": kullanici, "everyone": herkes, "read": 1}
        )
        belge.db_insert()
        return belge.name

    def calistir(self, islev: str = "execute") -> tuple[dict, str]:
        import contextlib
        import io

        from sales_partner_core.crm import proje_izni
        from sales_partner_core.patches import proje_disi_paylasimlari_sil

        frappe.set_user("Administrator")
        proje_izni.onbellegi_temizle()
        cikti = io.StringIO()
        with contextlib.redirect_stdout(cikti):
            sayilar = getattr(proje_disi_paylasimlari_sil, islev)()
        return sayilar, cikti.getvalue()

    def toplam(self, sayilar: dict) -> dict:
        return {a: sayilar[a] for a in ("herkese_acik", "proje_disi", "karar_verilemeyen")}

    def kur(self) -> dict:
        frappe.set_user("Administrator")
        aday1 = frappe.db.get_value("CRM Lead", {"sp_kod": "ADY-0001"}, "name")
        firsat1 = frappe.db.get_value("CRM Deal", {"sp_kod": "FRS-0001"}, "name")
        firsat2 = frappe.db.get_value("CRM Deal", {"sp_kod": "FRS-5001"}, "name")
        kurum2 = frappe.db.get_value("CRM Organization", {"sp_kod": "KRM-5001"}, "name")
        gorev1 = frappe.db.get_value("CRM Task", {"sp_kod": "GRV-0001"}, "name")
        # Test yalnız kendi paylaşımlarını sayar. Sitedeki öteki paylaşımlar test süresince silinir.
        frappe.db.delete("DocShare")

        def dosya(ad_: str, tablo: str | None = None, kayit: str | None = None) -> str:
            return frappe.get_doc(
                {"doctype": "File", "file_name": ad_, "content": b"x", "is_private": 1, "attached_to_doctype": tablo, "attached_to_name": kayit}
            ).insert().name

        def yorum(tablo: str, kayit: str) -> str:
            return frappe.get_doc(
                {"doctype": "Comment", "comment_type": "Comment", "reference_doctype": tablo, "reference_name": kayit, "content": "x"}
            ).insert().name

        aday_dosyasi, bagsiz_dosya = dosya("aday1.txt", "CRM Lead", aday1), dosya("bagsiz.txt")
        return {
            "sil": [
                self.paylas("CRM Lead", aday1, self.sahip2),
                self.paylas("CRM Deal", firsat1, self.ortak2),
                self.paylas("CRM Deal", firsat2, SAHIP),
                self.paylas("CRM Organization", kurum2, herkes=1),
                self.paylas("CRM Lead", aday1, herkes=1),
                # Genel tablolar: CRM kaydına bağlı dosya ve yorum da kaydın projesindedir.
                self.paylas("File", aday_dosyasi, self.sahip2),
                self.paylas("File", aday_dosyasi, herkes=1),
                # İki kademe bağ: yorum göreve, görev adaya bağlıdır.
                self.paylas("Comment", yorum("CRM Task", gorev1), self.ortak2),
            ],
            "kalsin": [
                # Aynı projenin kullanıcısına açık paylaşım.
                self.paylas("CRM Deal", firsat2, self.ortak2),
                self.paylas("CRM Lead", aday1, SAHIP),
                self.paylas("File", aday_dosyasi, ORTAK),
                # Proje kullanıcısı olmayan birine açık paylaşım.
                self.paylas("CRM Lead", aday1, "Administrator"),
                # Proje kuralının dışındaki tablo.
                self.paylas("User", SAHIP, herkes=1),
                self.paylas("User", SAHIP, self.sahip2),
                # CRM kaydına bağlı olmayan genel satır pazaryerinindir. Herkese açık olsa da kalır.
                self.paylas("File", bagsiz_dosya, herkes=1),
                self.paylas("File", bagsiz_dosya, self.sahip2),
                self.paylas("Comment", yorum("User", SAHIP), self.sahip2),
            ],
        }

    def test_cok_projeli_sitede_proje_disi_ve_herkese_acik_paylasim_silinir(self):
        adlar = self.kur()
        sayilar, cikti = self.calistir()
        self.assertEqual(self.toplam(sayilar), {"herkese_acik": 3, "proje_disi": 5, "karar_verilemeyen": 0})
        for ad in adlar["sil"]:
            self.assertFalse(frappe.db.exists("DocShare", ad), ad)
        for ad in adlar["kalsin"]:
            self.assertTrue(frappe.db.exists("DocShare", ad), ad)
        # Çıktı sayıları tabloya göre yazar. Kayıt adı ve kullanıcı adı yazmaz.
        self.assertEqual(sayilar["tablolar"]["CRM Lead"], {"herkese_acik": 1, "proje_disi": 1, "karar_verilemeyen": 0})
        self.assertEqual(sayilar["tablolar"]["File"], {"herkese_acik": 1, "proje_disi": 1, "karar_verilemeyen": 0})
        self.assertEqual(sayilar["tablolar"]["Comment"], {"herkese_acik": 0, "proje_disi": 1, "karar_verilemeyen": 0})
        for satir in ("CRM Lead: herkese açık 1, başka projeye açık 1", "CRM Deal: herkese açık 0, başka projeye açık 2", "File: herkese açık 1, başka projeye açık 1"):
            self.assertIn(satir, cikti)
        self.assertIn("silindi", cikti)
        for iz in (self.sahip2, self.ortak2, SAHIP, "CRM-LEAD", "CRM-DEAL"):
            self.assertNotIn(iz, cikti)
        # Yama yeniden çalışınca hiçbir şey silmez.
        self.assertEqual(self.toplam(self.calistir()[0]), {"herkese_acik": 0, "proje_disi": 0, "karar_verilemeyen": 0})
        self.assertEqual(len([ad for ad in adlar["kalsin"] if frappe.db.exists("DocShare", ad)]), len(adlar["kalsin"]))

    def test_sayim_islevi_hicbir_seyi_silmez(self):
        adlar = self.kur()
        sayilar, cikti = self.calistir("say")
        self.assertEqual(self.toplam(sayilar), {"herkese_acik": 3, "proje_disi": 5, "karar_verilemeyen": 0})
        self.assertIn("CRM Lead: herkese açık 1, başka projeye açık 1", cikti)
        self.assertIn("Hiçbir paylaşım silinmedi", cikti)
        for ad in adlar["sil"] + adlar["kalsin"]:
            self.assertTrue(frappe.db.exists("DocShare", ad), ad)
        # Olumlu satır: sayımdan sonra silen işlev aynı sayıları siler.
        self.assertEqual(self.toplam(self.calistir()[0]), self.toplam(sayilar))

    def test_varsayilan_proje_belirsizse_yama_durur_ve_hicbir_seyi_silmez(self):
        """Eski kod bu durumda profili olmayan kullanıcının kayıtlarındaki bütün paylaşımları siliyordu."""
        adlar = self.kur()
        frappe.conf.sp_varsayilan_proje = None
        # Sahibi profili olmayan bir kullanıcı olan aday. Varsayılan proje yazılınca bu aday o projeye geçer.
        profilsiz = frappe.get_doc({"doctype": "User", "email": "profilsiz.sahip@ornek.test", "first_name": "Profilsiz", "send_welcome_email": 0}).insert()
        profilsiz.add_roles("Sales User")
        frappe.clear_cache(user=profilsiz.name)
        aday = frappe.get_doc({"doctype": "CRM Lead", "first_name": "Profilsiz Sahibin Adayı", "lead_owner": SAHIP}).insert()
        frappe.db.set_value("CRM Lead", aday.name, "lead_owner", profilsiz.name, update_modified=False)
        frappe.db.delete("DocShare", {"share_doctype": "CRM Lead", "share_name": aday.name})
        belirsiz = [self.paylas("CRM Lead", aday.name, SAHIP), self.paylas("CRM Deal", frappe.db.get_value("CRM Deal", {"sp_kod": "FRS-0001"}, "name"), profilsiz.name)]
        with self.assertRaises(frappe.ValidationError) as yakalanan:
            self.calistir()
        ileti = str(yakalanan.exception)
        self.assertIn("sp_varsayilan_proje", ileti)
        self.assertIn("2 paylaşım", ileti)
        # Hiçbir paylaşım silinmedi. Karar verilebilen paylaşımlar da yerinde durur.
        for ad in adlar["sil"] + adlar["kalsin"] + belirsiz:
            self.assertTrue(frappe.db.exists("DocShare", ad), ad)
        # Sayım işlevi durmaz. Belirsiz paylaşımı sayar ve ne yapılacağını söyler.
        sayilar, cikti = self.calistir("say")
        self.assertEqual(self.toplam(sayilar), {"herkese_acik": 3, "proje_disi": 5, "karar_verilemeyen": 2})
        self.assertIn("sp_varsayilan_proje", cikti)
        # Olumlu satır: yönetici ayarı yazınca yama tamamlanır. Aday varsayılan projeye geçer ve paylaşımı kalır.
        frappe.conf.sp_varsayilan_proje = BIRINCI
        sayilar, _ = self.calistir()
        self.assertEqual(self.toplam(sayilar), {"herkese_acik": 3, "proje_disi": 5, "karar_verilemeyen": 0})
        self.assertTrue(all(frappe.db.exists("DocShare", ad) for ad in belirsiz))
        # Olumlu satır: belirsiz paylaşım yoksa yama ayar olmadan da çalışır.
        frappe.db.delete("DocShare", {"name": ("in", belirsiz)})
        frappe.conf.sp_varsayilan_proje = None
        yeni = self.paylas("CRM Lead", frappe.db.get_value("CRM Lead", {"sp_kod": "ADY-0001"}, "name"), self.sahip2)
        self.assertEqual(self.toplam(self.calistir()[0]), {"herkese_acik": 0, "proje_disi": 1, "karar_verilemeyen": 0})
        self.assertFalse(frappe.db.exists("DocShare", yeni))

    def test_tek_projeli_sitede_hicbir_paylasim_silinmez(self):
        adlar = self.kur()
        frappe.db.delete("SP Proje", {"name": ("!=", BIRINCI)})
        sayilar, cikti = self.calistir()
        self.assertEqual([self.toplam(sayilar), cikti], [{"herkese_acik": 0, "proje_disi": 0, "karar_verilemeyen": 0}, ""])
        for ad in adlar["sil"] + adlar["kalsin"]:
            self.assertTrue(frappe.db.exists("DocShare", ad), ad)

    def test_ikinci_proje_eklenince_ayni_temizlik_calisir(self):
        """Site sonradan çok projeli olur. Tek projeli günlerden kalan paylaşım yeni projenin kullanıcısına açık kalmamalıdır."""
        adlar = self.kur()
        # Tek projeli site: ikinci projenin kendisi ve profilleri yoktur. Bütün kayıtlar tek projenindir.
        frappe.db.delete("SP Kullanici Profili", {"proje": ("!=", BIRINCI)})
        frappe.db.delete("SP Proje", {"name": ("!=", BIRINCI)})
        self.assertEqual(self.toplam(self.calistir()[0]), {"herkese_acik": 0, "proje_disi": 0, "karar_verilemeyen": 0})
        herkese_acik = frappe.get_all("DocShare", filters={"name": ("in", adlar["sil"]), "everyone": 1}, pluck="name")
        self.assertEqual(len(herkese_acik), 3)
        frappe.get_doc({"doctype": "SP Proje", "kod": "yeni-proje", "ad": "Yeni Proje"}).insert()
        self.assertEqual(frappe.db.count("SP Proje"), 2)
        # CRM kaydının herkese açık paylaşımı silindi. Yeni projenin kullanıcısı o kaydı paylaşımdan göremez.
        for ad in herkese_acik:
            self.assertFalse(frappe.db.exists("DocShare", ad), ad)
        # Olumlu satır: aynı projenin kullanıcısına açık paylaşım ve pazaryerinin paylaşımı kalır.
        kalan = set(frappe.get_all("DocShare", pluck="name"))
        self.assertTrue(set(adlar["kalsin"]) <= kalan)
        self.assertEqual(kalan, (set(adlar["sil"]) | set(adlar["kalsin"])) - set(herkese_acik))
        # Üçüncü proje eklenince temizlik yeniden çalışmaz. Yeni paylaşımı zaten `paylasim_denetle` kancası durdurur.
        sonradan = self.paylas("CRM Lead", frappe.db.get_value("CRM Lead", {"sp_kod": "ADY-0001"}, "name"), herkes=1)
        frappe.get_doc({"doctype": "SP Proje", "kod": "ucuncu-proje", "ad": "Üçüncü Proje"}).insert()
        self.assertTrue(frappe.db.exists("DocShare", sonradan))

    def test_ikinci_proje_belirsiz_paylasim_varken_eklenemez(self):
        self.kur()
        frappe.db.delete("SP Kullanici Profili", {"proje": ("!=", BIRINCI)})
        frappe.db.delete("SP Proje", {"name": ("!=", BIRINCI)})
        frappe.conf.sp_varsayilan_proje = None
        profilsiz = frappe.get_doc({"doctype": "User", "email": "profilsiz.sahip@ornek.test", "first_name": "Profilsiz", "send_welcome_email": 0}).insert()
        profilsiz.add_roles("Sales User")
        frappe.clear_cache(user=profilsiz.name)
        belirsiz = self.paylas("CRM Deal", frappe.db.get_value("CRM Deal", {"sp_kod": "FRS-0001"}, "name"), profilsiz.name)
        with self.assertRaises(frappe.ValidationError) as yakalanan:
            frappe.get_doc({"doctype": "SP Proje", "kod": "yeni-proje", "ad": "Yeni Proje"}).insert()
        self.assertIn("sp_varsayilan_proje", str(yakalanan.exception))
        self.assertTrue(frappe.db.exists("DocShare", belirsiz))
        # Olumlu satır: ayar yazılınca proje eklenir.
        frappe.conf.sp_varsayilan_proje = BIRINCI
        frappe.db.delete("SP Proje", {"name": "yeni-proje"})
        frappe.get_doc({"doctype": "SP Proje", "kod": "yeni-proje", "ad": "Yeni Proje"}).insert()
        self.assertEqual(frappe.db.count("SP Proje"), 2)
