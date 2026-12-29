"""Örnek veri yüklü olmayan gerçek site: iStoc gibi.

Örnek veri işareti testte kaldırılır. Beklenenler:
- Uydurma karar, tutar ve asistan cevabı görünmez.
- Segika'nın metni ve logosu başka projenin müşterisine gitmez.
- Frappe CRM'in hazır getirmediği kaynak ve izin kurulumla gelir. Eşlemesi olmayan durum ve kaynak doğru okunur.
Her test yazdığını geri alır.
"""

import email
import re
from email import policy
from unittest.mock import patch

import frappe
from frappe.permissions import setup_custom_perms

from sales_partner_core import kararlar, sinama
from sales_partner_core.crm import eposta, eposta_sablonu, kurulum, sema, teklif_belgesi
from sales_partner_core.crm.depo import Depo
from sales_partner_core.crm.teklif import teklif_bul
from sales_partner_core.crm.test_crm import ORTAK, SAHIP, CrmTesti
from sales_partner_core.crm.test_eposta_resimleri import resimleri_denetle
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

    def test_karar_taslagi_gercek_sitede_kapalidir(self):
        durum, yanit, _ = self.istek(SAHIP, "POST", "taslaklar", {"tur": "karar", "kod": "K-0002"})
        self.assertEqual((durum, yanit["kod"]), (409, "asistan-hazir-degil"))


class TestHazirMetinProjeyeAittir(GercekSiteTesti):
    @patch("sales_partner_core.crm.eposta.HAZIR_METIN_PROJELERI", ("segika",))
    def test_hazir_metni_olmayan_proje_belge_ve_eposta_uretmez(self):
        durum, yanit, _ = self.istek(SAHIP, "GET", "crm/eposta/secenekler")
        self.assertEqual((durum, yanit["kitleler"], yanit["gonderim_hazir"]), (200, [], False))
        self.assertNotIn("Segika", str(yanit))
        for yontem, yol, govde in (
            ("GET", "crm/sema/eposta", None),
            ("GET", "crm/teklifler/TKL-0001/pdf", None),
            ("POST", "crm/eposta/onizle", {"tur": "tanitim", "kayit_turu": "aday", "kayit_kodu": "ADY-0001"}),
            ("POST", "crm/eposta/gonder", {"tur": "tanitim", "kayit_turu": "aday", "kayit_kodu": "ADY-0001"}),
        ):
            durum, yanit, _ = self.istek(SAHIP, yontem, yol, govde)
            self.assertEqual((durum, yanit["kod"]), (409, "hazir-metin-yok"), yol)

    def test_istocun_epostasi_ve_belgesi_kendi_adini_tasir(self):
        durum, secenek, _ = self.istek(SAHIP, "GET", "crm/eposta/secenekler")
        self.assertEqual((durum, [k["kod"] for k in secenek["kitleler"]]), (200, ["satici", "alici"]))
        durum, form, _ = self.istek(SAHIP, "GET", "crm/sema/eposta")
        self.assertEqual((durum, form["sema"]["properties"]["kitle"]["default"]), (200, "satici"))
        for kitle in secenek["kitleler"]:
            govde = {"tur": "tanitim", "kayit_turu": "aday", "kayit_kodu": "ADY-0001", "alanlar": {"kitle": kitle["kod"]}}
            durum, yanit, _ = self.istek(SAHIP, "POST", "crm/eposta/onizle", govde)
            self.assertEqual(durum, 200, yanit)
            for metin in (yanit["html"], yanit["duz_metin"]):
                self.assertNotIn("segika", metin.lower())
                self.assertIn("iStoc Private Company Limited", metin)
                self.assertIn("support@istoc.com", metin)
                self.assertNotIn("info@istoc.com", metin)
        frappe.set_user(SAHIP)
        b = crm_baglami()
        d = Depo(b)
        teklif = next(t for k in frappe.get_all("SP CRM Teklif", pluck="name") if (t := teklif_bul(d, k)))
        html = eposta.teklif_belgesi_html(b, d, teklif)
        self.assertIn("Neden iStoc?", html)
        # Örnek ürün adı Segika'dan söz edebilir. Marka, logo ve hazır metin edemez.
        self.assertNotIn(teklif_belgesi.logo_verisi("segika"), html)
        self.assertNotIn("SGK Teşvik ve", html)

    def test_her_projenin_metni_tamdir(self):
        """Kitlenin kartı ve ürünü projenin listesinde olmalı. Eksik kod e-postada sessizce kaybolur."""
        for proje in eposta.HAZIR_METIN_PROJELERI:
            veri = eposta_sablonu.veri(proje)
            kartlar, urunler = {k["kod"] for k in veri["kartlar"]}, {u["kod"] for u in veri["urunler"]}
            for kitle in veri["kitleler"]:
                self.assertLessEqual(set(kitle["kartlar"]), kartlar, (proje, kitle["kod"]))
                self.assertLessEqual(len(kitle["kartlar"]), veri["en_cok_kart"])
                self.assertLessEqual(set(kitle["urunler"]), urunler, (proje, kitle["kod"]))
            belge = teklif_belgesi.sablon(proje)
            self.assertEqual((len(belge["istatistikler"]), len(belge["adimlar"])), (4, 4))
            self.assertTrue(teklif_belgesi.logo_verisi(proje).startswith("data:image/png;base64,"))

    def test_hazir_metni_olan_proje_etkilenmez(self):
        self.assertTrue(eposta.hazir_metin_var("segika"))
        self.assertTrue(eposta.hazir_metin_var("istoc"))
        self.assertFalse(eposta.hazir_metin_var("baska"))

    def test_destek_yanitinin_imzasi_projenin_adini_tasir(self):
        from sales_partner_core.crm import destek

        frappe.set_user(SAHIP)
        b = crm_baglami()
        ayar = eposta.ayar_belgesi(b.proje)
        ayar.firma_adi = ""
        with patch("sales_partner_core.crm.eposta.HAZIR_METIN_PROJELERI", ("segika",)):
            self.assertEqual(eposta.imza_kurumu(b, ayar), frappe.db.get_value("SP Proje", b.proje, "ad"))
        kurum = eposta.imza_kurumu(b, ayar)
        self.assertEqual(kurum, "iStoc")
        govde, duz = destek._yanit_govdesi("Ayşe", "Merhaba", {"ad": "Murat"}, kurum)
        self.assertNotIn("Segika", govde + duz)


class TestIstocTanitimTasarimi(GercekSiteTesti):
    """iStoc ve Thoptan'ın tanıtım e-postası, onaylı e-posta hazırlama sayfasının tasarımıdır."""

    def onizle(self, **alanlar):
        govde = {"tur": "tanitim", "kayit_turu": "aday", "kayit_kodu": "ADY-0001", "alanlar": {"kitle": "satici", **alanlar}}
        return self.istek(SAHIP, "POST", "crm/eposta/onizle", govde)[:2]

    def test_tanitim_onayli_tasarimin_parcalarini_tasir(self):
        durum, yanit = self.onizle()
        self.assertEqual((durum, yanit["konu"]), (200, "Thoptan sizi istoc.com ağına bağlar"))
        html, metin = yanit["html"], yanit["duz_metin"]
        # Sıra: logo, slogan, giriş, kartlar, iki platform, kapanış, düğme, ikinci bağlantı, imza.
        sira = [
            '<img src="data:image/png;base64,',
            ">connect to istoc.com</a>",
            "Size iki platformumuzu kısaca tanıtmak istiyoruz.",
            "Toptan alıcıyla doğrudan buluşun.",
            "Kataloğunuzu bir bağlantıyla paylaşın.",
            "Satışınızdan komisyon alınmaz.",
            "İki platformumuz",
            "Küresel platformumuzdur.",
            "İki siteye aşağıdaki bağlantılardan bakabilirsiniz.",
            ">thoptan.com adresini açın</a>",
            ">istoc.com adresini açın</span></a>",
            "Bu e-postaları almak istemiyorsanız",
        ]
        yerler = [html.find(p) for p in sira]
        self.assertNotIn(-1, yerler, dict(zip(sira, yerler, strict=True)))
        self.assertEqual(yerler, sorted(yerler))
        # Renkler: lacivert düğme, sarı çizgi, açık mavi kart. Yazı tipi Outfit ile başlar.
        for parca in ("background-color:#23488d", "border-bottom:4px solid #fcde00", 'bgcolor="#e9eff8"', "font-family:Outfit"):
            self.assertIn(parca, html)
        for parca in ("font-family:Roboto", "border-radius", "#126a36", "#0f2326"):
            self.assertNotIn(parca, html)
        self.assertTrue(metin.startswith("connect to istoc.com\n"))
        self.assertIn("thoptan.com adresini açın\nhttps://thoptan.com/", metin)
        self.assertIn("istoc.com adresini açın\nhttps://istoc.com/", metin)

    def test_randevu_yazilirsa_epostada_gorunur(self):
        durum, form, _ = self.istek(SAHIP, "GET", "crm/sema/eposta")
        alanlar = form["sema"]["properties"]
        self.assertEqual(durum, 200)
        self.assertLessEqual({"randevu_tarihi", "randevu_saati", "gorusme_turu", "gorusme_baglantisi"}, set(alanlar))
        self.assertEqual(alanlar["urunler"]["title"], "Platform tanıtımı")
        durum, yanit = self.onizle(
            randevu_tarihi="2026-12-23",
            randevu_saati="14:30",
            gorusme_turu="cevrim-ici",
            gorusme_baglantisi="https://ornek.test/gorusme?a=1&b=2",
        )
        self.assertEqual(durum, 200, yanit)
        for parca in (
            "Görüşme zamanı",
            "23 Aralık 2026 Çarşamba günü, saat 14:30",
            "Çevrim içi görüşme",
            'href="https://ornek.test/gorusme?a=1&amp;b=2"',
            'bgcolor="#fff4bf"',
        ):
            self.assertIn(parca, yanit["html"])
        self.assertIn("23 Aralık 2026 Çarşamba günü, saat 14:30", yanit["duz_metin"])
        self.assertNotIn("Görüşme zamanı", self.onizle()[1]["html"])

    def test_eksik_ya_da_bozuk_randevu_sessizce_kaybolmaz(self):
        for alanlar, cumle in (
            ({"randevu_saati": "14:30"}, "Randevu gününü seçin."),
            ({"randevu_tarihi": "2026-02-31"}, "Randevu günü takvimde yok. Günü düzeltin."),
            ({"randevu_tarihi": "2026-12-23", "randevu_saati": "25:00"}, "Randevu saati alanını düzeltin."),
            (
                {"randevu_tarihi": "2026-12-23", "gorusme_baglantisi": "javascript:alert(1)"},
                "Görüşme bağlantısı https:// ile başlamalı.",
            ),
        ):
            durum, yanit = self.onizle(**alanlar)
            self.assertEqual((durum, yanit["mesaj"]), (400, cumle), alanlar)

    def test_kullanicinin_metni_kacislanir(self):
        durum, yanit = self.onizle(giris="<script>alert(1)</script>")
        self.assertEqual(durum, 200)
        self.assertNotIn("<script>", yanit["html"])

    def test_giden_eposta_onizlemenin_aynisidir_ve_reklam_yazisi_tasimaz(self):
        """Frappe kendi kabını ve "Sent via ERPNext" yazısını eklerdi. Müşteriye yalnız önizlenen e-posta gider."""
        govde = {"tur": "tanitim", "kayit_turu": "aday", "kayit_kodu": "ADY-0001", "alanlar": {"kitle": "satici"}}
        _, onizleme = self.onizle()
        durum, yanit, _ = self.istek(SAHIP, "POST", "crm/eposta/gonder", govde)
        self.assertEqual(durum, 202, yanit)
        frappe.set_user("Administrator")
        kuyruk = frappe.db.get_value("SP Eposta Gonderimi", yanit["kod"], "kuyruk_kaydi")
        ileti = email.message_from_string(frappe.db.get_value("Email Queue", kuyruk, "message"), policy=policy.default)
        # E-posta standardı satırı CRLF ile bitirir. Karşılaştırma satır sonuna bakmaz.
        html = ileti.get_body(("html",)).get_content().replace("\r\n", "\n")
        # Tek fark logonun adresidir. Önizleme resmi HTML'in içinde, e-posta ek parçada taşır.
        resimleri_denetle(self, html, ileti=ileti)
        gelen, gorulen = (re.sub(r'src="(cid:|data:image/)[^"]+"', "", yazi.strip()) for yazi in (html, onizleme["html"]))
        self.assertEqual(gelen, gorulen)
        self.assertNotIn("Sent via", ileti.as_string())

    def test_musteri_ic_kodu_gormez(self):
        """Kurum adı başka sorumluda da varsa kayıt adına kod eklenir. Kod teklife ve e-postaya çıkmaz."""
        b = crm_baglami()
        d = Depo(b)
        teklif = next(t for k in frappe.get_all("SP CRM Teklif", pluck="name") if (t := teklif_bul(d, k)))
        kurum = d.bul("kurum", d.bul("firsat", teklif["firsat_kodu"])["kurum_kodu"])
        sade = kurum["ad"]
        for ek, beklenen in (
            (d.kisi_rehberi.kod(b.kullanici), sade),
            (SAHIP, sade),
            ("İstanbul", f"{sade} (İstanbul)"),
        ):
            kurum["ad"] = f"{sade} ({ek})"
            _, alici = eposta.alici_bul(d, "firsat", teklif["firsat_kodu"])
            self.assertEqual(alici["firma"], beklenen)
            self.assertIn(f"{beklenen} için hazırlandı.", eposta.teklif_belgesi_html(b, d, teklif))

    def test_segikanin_formunda_randevu_yoktur(self):
        self.assertNotIn("randevu_tarihi", sema.form_semasi("eposta", {"metin_projesi": "segika"})["properties"])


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
            alanlar = {"ad": f"Deneme Kaynak{sira}", "kurum_adi": f"Kaynak Deneme {sira}", "kaynak": kod, "eposta": f"kaynak{sira}@ornek.test"}
            durum, yanit, _ = self.istek(ORTAK, "POST", "crm/adaylar", {"alanlar": alanlar})
            self.assertEqual((durum, yanit["aday"]["kaynak"]), (201, kod), yanit)
