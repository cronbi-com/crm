"""Müşterinin açık teklif sayfasındaki onayı ve sayfanın ilk açılma bildirimi.

Kabul cümlesi: Müşteri tutarı ve teklifi görür, ikinci bir adımda onaylar. Onay bir kez işlenir.
Sayfanın ilk açılması ve onay fırsatın sorumlusuna bildirilir. GET isteği teklifi onaylamaz.
"""

from unittest.mock import patch

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm import eposta, teklif_baglantisi
from sales_partner_core.crm.test_crm import LIDER, ORTAK, teklif_postasi
from sales_partner_core.crm.test_teklif_baglantisi import GECERSIZ, BaglantiTesti
from sales_partner_core.crm.test_teklif_degisikligi import TeklifIslemiTesti

ROBOT = "facebookexternalhit/1.1"
TARAYICI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1"


class OnayTesti(BaglantiTesti):
    def setUp(self):
        super().setUp()
        self.belirtec = self.olustur("TKL-0001")[1]["belirtec"]

    def misafir(self, yontem: str, yol: str, govde=None, aygit: str = TARAYICI, **ek):
        frappe.set_user("Guest")
        return sinama.cagir(yontem, yol, govde, basliklar={"User-Agent": aygit}, **ek)

    def sayfa(self, adim: str = "", **ek):
        durum, html, basliklar = self.misafir("GET", f"teklif/{self.belirtec}{adim}", **ek)
        return durum, html.decode("utf-8"), basliklar

    def onayla(self, belge_surumu=None):
        if belge_surumu is None:
            belge_surumu = self.misafir("GET", f"teklif-baglantisi/{self.belirtec}")[1]["onay"]["belge_surumu"]
        return self.misafir("POST", f"teklif-baglantisi/{self.belirtec}/onay", {"belge_surumu": belge_surumu})

    def bildirimler(self) -> list[str]:
        return frappe.get_all("SP CRM Bildirim", filters={"alici": ORTAK, "tur": "teklif"}, pluck="cumle", order_by="creation asc, name asc")

    def durumu(self) -> str:
        return frappe.db.get_value("SP CRM Teklif", "TKL-0001", "durum")


class TestOnay(OnayTesti):
    def test_musteri_tutari_gorur_onaylar_ve_sorumluya_bildirilir(self):
        acik = self.misafir("GET", f"teklif-baglantisi/{self.belirtec}")[1]
        self.assertEqual(acik["onay"]["durum"], "bekliyor")
        self.assertRegex(acik["onay"]["toplam_cumlesi"], r"^Teklifin KDV dahil toplamı .+₺\.$")
        durum, yanit, basliklar = self.onayla()
        self.assertEqual(durum, 200, yanit)
        self.assertEqual([yanit["onay"]["durum"], yanit["onay"]["cumle"]], ["onaylandi", "Bu teklifi 18 Kasım 2026 Çarşamba günü onayladınız."])
        self.assertEqual(basliklar["Cache-Control"], "no-store")
        self.assertEqual(self.durumu(), "kabul")
        self.assertEqual(
            self.bildirimler(),
            ["Müşteri TKL-0001 numaralı teklifin sayfasını ilk kez açtı.", "Müşteri TKL-0001 numaralı teklifi web sayfasından onayladı."],
        )
        denetim = frappe.get_all("SP CRM Denetim", filters={"kayit_kodu": "TKL-0001"}, fields=["cumle", "proje", "yapan_adi"], order_by="creation desc, name desc", limit=1)[0]
        self.assertEqual([denetim.cumle, denetim.proje, denetim.yapan_adi], ["Müşteri TKL-0001 numaralı teklifi web sayfasından onayladı.", "istoc", "Müşteri"])
        self.kullanici = ORTAK
        firsat = self.istek("GET", "crm/firsatlar/FRS-0001")[1]
        self.assertEqual(firsat["hareketler"][0]["cumle"], "Müşteri teklifi web sayfasından onayladı.")
        # Fırsat kendiliğinden kazanılmaz. Sorumlu onay verir.
        self.assertEqual(firsat["firsat"]["asama"], "teklif")
        self.assertIsNotNone(self.teklif("TKL-0001")["firsat_onerisi"])

    def test_ikinci_onay_ayni_yaniti_verir_ve_yeni_kayit_yazmaz(self):
        self.onayla()
        kayit = (len(self.bildirimler()), frappe.db.count("SP CRM Denetim"), frappe.db.count("SP CRM Hareket"))
        durum, yanit, _ = self.onayla()
        self.assertEqual([durum, yanit["onay"]["durum"]], [200, "onaylandi"])
        self.assertEqual((len(self.bildirimler()), frappe.db.count("SP CRM Denetim"), frappe.db.count("SP CRM Hareket")), kayit)

    def test_iptal_edilen_suresi_dolan_ve_bilinmeyen_baglanti_onaylanamaz(self):
        surum = self.misafir("GET", f"teklif-baglantisi/{self.belirtec}")[1]["onay"]["belge_surumu"]
        satir = {"belirtec_ozeti": teklif_baglantisi.ozet(self.belirtec)}
        frappe.db.set_value(teklif_baglantisi.TABLO, satir, "bitis_tarihi", "2026-11-17")
        self.assertEqual(self.hata(self.onayla(surum)), GECERSIZ)
        frappe.db.set_value(teklif_baglantisi.TABLO, satir, "bitis_tarihi", "2026-11-30")
        self.kullanici = ORTAK
        self.iptal("TKL-0001")
        self.assertEqual(self.hata(self.onayla(surum)), GECERSIZ)
        self.assertEqual(self.hata(self.misafir("POST", "teklif-baglantisi/" + "a" * 43 + "/onay", {"belge_surumu": surum})), GECERSIZ)
        self.assertEqual(self.durumu(), "gonderildi")

    def test_reddedilen_teklif_onaylanamaz(self):
        surum = self.misafir("GET", f"teklif-baglantisi/{self.belirtec}")[1]["onay"]["belge_surumu"]
        frappe.db.set_value("SP CRM Teklif", "TKL-0001", "durum", "red")
        acik = self.misafir("GET", f"teklif-baglantisi/{self.belirtec}")[1]
        self.assertEqual(acik["onay"]["durum"], "kapali")
        self.assertEqual(self.hata(self.onayla(surum))[:2], [409, "teklif-kapandi"])

    def test_musteri_ekranindaki_belge_eskiyse_onay_yazilmaz(self):
        # Satış temsilcisi paylaştığı taslağı müşteri okurken değiştirdi.
        for govde in ("eski", 7):
            yanit = self.onayla(govde)
            self.assertEqual(self.hata(yanit)[:2], [409, "teklif-degisti"])
        self.assertEqual(self.durumu(), "gonderildi")

    def test_ekipten_biri_musterinin_yerine_onaylayamaz(self):
        self.kullanici = ORTAK
        durum, yanit, _ = self.istek("POST", f"teklif-baglantisi/{self.belirtec}/onay", {"belge_surumu": "x"})
        self.assertEqual([durum, yanit["kod"]], [403, "ekip-onaylayamaz"])
        html = self.istek("GET", f"teklif/{self.belirtec}/onay")[1].decode("utf-8")
        self.assertNotIn("<form", html)
        self.assertIn("Onay düğmesini yalnız müşteriniz görür.", html)
        self.assertEqual(self.durumu(), "gonderildi")

    def test_onay_istegi_istek_sinirina_girer(self):
        durumlar = [self.onayla("eski")[0] for _ in range(teklif_baglantisi.ACIK_UC_SINIRI + 1)]
        self.assertEqual([set(durumlar[:-1]), durumlar[-1]], [{409}, 429])

    def test_onay_teklif_satirini_kilitleyerek_okur(self):
        kilitli = []
        gercek = frappe.db.get_value

        def izle(*a, **k):
            if k.get("for_update"):
                kilitli.append(a[0] if a else k["doctype"])
            return gercek(*a, **k)

        surum = self.misafir("GET", f"teklif-baglantisi/{self.belirtec}")[1]["onay"]["belge_surumu"]
        with patch.object(frappe.db, "get_value", izle):
            self.assertEqual(self.onayla(surum)[0], 200)
        # Düzenleme ve durum değişikliği de önce teklifi kilitler. Aynı sıra kilitlenmeyi önler.
        self.assertEqual(kilitli[:2], ["SP CRM Teklif", teklif_baglantisi.TABLO])


class TestAcilma(OnayTesti):
    def test_ilk_acilma_bir_kez_bildirilir_ve_kisisel_iz_saklanmaz(self):
        self.sayfa()
        self.sayfa()
        self.misafir("GET", f"teklif-baglantisi/{self.belirtec}")
        self.assertEqual(self.bildirimler(), ["Müşteri TKL-0001 numaralı teklifin sayfasını ilk kez açtı."])
        satir = frappe.db.sql("select * from `tabSP CRM Teklif Baglantisi` where teklif = 'TKL-0001'", as_dict=True)[0]
        self.assertNotIn("iPhone", str(satir))
        self.assertNotIn("127.0.0.1", str(satir))
        self.kullanici = ORTAK
        self.assertEqual(self.teklif("TKL-0001")["baglanti"]["acilma_cumlesi"], "Müşteri sayfayı ilk kez 18 Kasım 2026 Çarşamba günü açtı.")

    def test_onizleme_robotu_ve_oturumdaki_ekip_acilma_sayilmaz(self):
        self.assertEqual(self.sayfa(aygit=ROBOT)[0], 200)
        self.kullanici = ORTAK
        self.assertEqual(self.istek("GET", f"teklif/{self.belirtec}")[0], 200)
        self.kullanici = LIDER
        self.assertEqual(self.istek("GET", f"teklif-baglantisi/{self.belirtec}")[0], 200)
        self.assertEqual(self.bildirimler(), [])

    def test_get_istegi_kalici_yazilir_ama_onay_sayilmaz(self):
        self.sayfa("/onay")
        self.assertTrue(sinama.son_istek.bayrak)
        self.assertEqual(self.durumu(), "gonderildi")
        self.assertEqual(self.misafir("GET", f"teklif-baglantisi/{self.belirtec}/onay")[0], 405)


class TestOnaySayfasi(OnayTesti):
    def test_belge_sayfasi_onay_adimina_goturur_onay_sayfasi_form_gonderir(self):
        durum, html, basliklar = self.sayfa()
        self.assertEqual(durum, 200)
        self.assertIn(f'href="?yol=teklif/{self.belirtec}/onay"', html)
        self.assertNotIn("<form", html)
        self.assertIn("sandbox", basliklar["Content-Security-Policy"])
        durum, html, basliklar = self.sayfa("/onay")
        self.assertEqual(durum, 200)
        self.assertIn('content="width=device-width', html)
        self.assertIn("Teklifin KDV dahil toplamı", html)
        self.assertIn('method="post"', html)
        self.assertIn("Teklifi onaylayın", html)
        self.assertIn("form-action 'self'", basliklar["Content-Security-Policy"])
        self.assertEqual(basliklar["X-Robots-Tag"], "noindex")
        self.assertNotIn("FRS-", html)

        surum = self.misafir("GET", f"teklif-baglantisi/{self.belirtec}")[1]["onay"]["belge_surumu"]
        durum, _, basliklar = self.misafir("POST", f"teklif/{self.belirtec}/onay", form={"belge_surumu": surum})
        self.assertEqual([durum, basliklar["Location"]], [303, f"?yol=teklif/{self.belirtec}/onay"])
        self.assertEqual(self.durumu(), "kabul")
        durum, html, _ = self.sayfa("/onay")
        self.assertIn("Bu teklifi 18 Kasım 2026 Çarşamba günü onayladınız.", html)
        self.assertNotIn("<form", html)
        # Onaylanan teklifin belgesinde onay düğmesi yoktur.
        self.assertNotIn("/onay", self.sayfa()[1])

    def test_degisen_teklifte_form_yeniden_ve_uyariyla_acilir(self):
        durum, html, _ = self.misafir("POST", f"teklif/{self.belirtec}/onay", form={"belge_surumu": "eski"})
        html = html.decode("utf-8")
        self.assertEqual(durum, 409)
        self.assertIn('role="alert"', html)
        self.assertIn("<form", html)
        self.assertEqual(self.durumu(), "gonderildi")

    def test_gecersiz_baglantinin_onay_sayfasi_404_verir(self):
        for yontem in ("GET", "POST"):
            durum, html, _ = self.misafir(yontem, "teklif/" + "a" * 43 + "/onay", **({"form": {"belge_surumu": "x"}} if yontem == "POST" else {}))
            self.assertEqual(durum, 404)
            self.assertIn("Bu bağlantı çalışmıyor", html.decode("utf-8"))


class TestPaketSecimi(OnayTesti, TeklifIslemiTesti):
    """Kabul cümlesi: Müşteri tek paket seçmeden onaylayamaz. Tekrarlanan onay seçimi değiştirmez."""

    def setUp(self):
        super().setUp()
        self.kullanici = ORTAK
        self.kod = self.secenekli_teklif()["kod"]
        self.belirtec = self.olustur(self.kod)[1]["belirtec"]

    def acik(self) -> dict:
        return self.misafir("GET", f"teklif-baglantisi/{self.belirtec}")[1]["onay"]

    def paketle(self, *paket, surum=None):
        govde = {"belge_surumu": surum or self.acik()["belge_surumu"], **({"paket": paket[0]} if paket else {})}
        return self.misafir("POST", f"teklif-baglantisi/{self.belirtec}/onay", govde)

    def form(self, **alanlar):
        durum, html, basliklar = self.misafir(
            "POST", f"teklif/{self.belirtec}/onay", form={"belge_surumu": self.acik()["belge_surumu"], **alanlar}
        )
        return durum, html.decode("utf-8") if isinstance(html, bytes) else html, basliklar

    def kayit(self):
        return frappe.db.get_value("SP CRM Teklif", self.kod, ["durum", "secilen_paket"])

    def test_acik_yanit_paketleri_verir_toplam_yazmaz(self):
        onay = self.acik()
        self.assertEqual(onay["toplam_cumlesi"], "Bu teklifte 3 paket var. Birini seçin.")
        self.assertIsNone(onay["secilen_paket"])
        self.assertEqual(
            onay["paketler"][0],
            {"sira": 1, "ad": "Başlangıç paketi (yıllık)", "fiyat_metni": "24.000 TL + KDV", "notlar": ["Aylık, 100 kullanıcı"], "ozellikler": []},
        )
        self.belirtec = self.olustur("TKL-0001")[1]["belirtec"]
        self.assertEqual(self.acik()["paketler"], [])

    def test_secimsiz_ve_gecersiz_secimli_onay_yazilmaz(self):
        for paket in ((), (0,), (4,), ("1",), (True,), (None,)):
            self.assertEqual(self.hata(self.paketle(*paket))[:2], [400, "paket-secin"], paket)
        self.assertEqual(self.kayit(), ("gonderildi", 0))

    def test_secim_onayla_birlikte_yazilir_tekrar_secimi_degistirmez(self):
        durum, yanit, _ = self.paketle(2)
        self.assertEqual([durum, yanit["onay"]["durum"], yanit["onay"]["secilen_paket"]], [200, "onaylandi", 2])
        self.assertEqual(yanit["onay"]["toplam_cumlesi"], "Seçilen paket: Mağaza paketi (yıllık). Fiyatı 43.200 TL + KDV.")
        self.assertEqual(self.kayit(), ("kabul", 2))
        self.assertIn(
            f"Müşteri {self.kod} numaralı teklifi web sayfasından onayladı. Seçilen paket: Mağaza paketi (yıllık).", self.bildirimler()
        )
        durum, yanit, _ = self.paketle(3)
        self.assertEqual([durum, yanit["onay"]["secilen_paket"]], [200, 2])
        self.assertEqual(self.kayit(), ("kabul", 2))
        self.kullanici = ORTAK
        self.assertEqual(self.teklif(self.kod)["firsat_onerisi"]["yeni_tutar"], 43200)

    def test_bildirim_ve_denetim_kaydi_paketin_kapsamini_da_yazar(self):
        self.paketle(1)
        cumle = f"Müşteri {self.kod} numaralı teklifi web sayfasından onayladı. Seçilen paket: Başlangıç paketi (yıllık). Kapsamı: Aylık, 100 kullanıcı."
        self.assertIn(cumle, self.bildirimler())
        self.assertEqual(frappe.db.count("SP CRM Denetim", {"kayit_kodu": self.kod, "cumle": cumle}), 1)

    def test_onaylanan_sayfa_kosullari_da_gosterir(self):
        self.assertEqual(self.form(paket="1")[0], 303)
        html = self.sayfa("/onay")[1]
        self.assertIn("Teklif onaylandı</h1>", html)
        self.assertIn("Koşullar</h2>", html)
        self.assertIn("<li>Teklif 15 Aralık 2026 Salı gününe kadar geçerlidir.</li>", html)

    def test_yalniz_secilebilen_paket_dugme_gibi_davranir(self):
        for html in (self.sayfa("/onay")[1], self.secim(paket="1")):
            stil = html[html.index(".paketler{") : html.index("</style>", html.index(".paketler{"))]
            self.assertIn("label.paket{cursor:pointer}", stil)
            self.assertIn("label.paket:hover b{text-decoration:underline}", stil)
            self.assertEqual([stil.count("cursor:pointer"), stil.count(":hover")], [1, 1])

    def gonder(self) -> dict:
        durum, yanit, _ = self.istek("POST", "crm/eposta/gonder", teklif_postasi(self.kod))
        self.assertEqual(durum, 202, yanit)
        return frappe.get_doc("SP Eposta Gonderimi", yanit["kod"])

    def ortak_kosul(self, metin: str) -> None:
        frappe.db.set_value(eposta.AYAR_TABLOSU, self.proje(), "teklif_kosullari", metin)

    def proje(self) -> str:
        return frappe.db.get_value("SP Kullanici Profili", {"kullanici": ORTAK}, "proje")

    def saklanan(self) -> str:
        return frappe.db.get_value("SP CRM Teklif Baglantisi", {"teklif": self.kod}, "belge_html")

    def test_gonderim_web_sayfasini_ekteki_belgeyle_esitler(self):
        self.ortak_kosul("Yeni ortak koşul.")
        self.assertNotIn("Yeni ortak koşul.", self.acik()["kosullar"])
        kayit = self.gonder()
        self.assertEqual(self.saklanan(), kayit.belge_html)
        self.assertIn("Yeni ortak koşul.", self.acik()["kosullar"])
        # Yeniden gönderilen e-posta eski eki taşır. Web sayfası da o ekle aynı olur.
        self.ortak_kosul("Sonraki ortak koşul.")
        self.gonder()
        self.assertIn("Sonraki ortak koşul.", self.acik()["kosullar"])
        frappe.db.set_value("SP Eposta Gonderimi", kayit.name, {"durum": "hata", "neden": "baglanti"})
        durum, yanit, _ = self.istek("POST", f"crm/eposta/gonderimler/{kayit.name}/yeniden-gonder")
        self.assertEqual(durum, 200, yanit)
        self.assertEqual(self.saklanan(), kayit.belge_html)

    def test_onaylanan_teklifin_belgesi_hicbir_yoldan_degismez(self):
        onaylanan = self.saklanan()
        self.assertEqual(self.paketle(2)[0], 200)
        self.ortak_kosul("Onaydan sonraki koşul.")
        kayit = self.gonder()
        self.assertEqual(self.saklanan(), onaylanan)
        # Ekte önce onaylanan belge, sonra onay bilgisi sayfası vardır.
        sayfalar, _, onay_sayfasi = kayit.belge_html.partition('<div class="a son" data-sayfa="onay"')
        self.assertEqual(sayfalar, onaylanan.rpartition("</body>")[0])
        self.assertIn("Seçilen paket: Mağaza paketi (yıllık).", onay_sayfasi)
        with patch.object(eposta, "pdf_uret", return_value=b"%PDF-") as uret:
            self.assertEqual(self.istek("GET", f"crm/teklifler/{self.kod}/pdf")[0], 200)
        uret.assert_called_once_with(kayit.belge_html)

    def test_epostadaki_baglanti_paket_secimini_acar(self):
        kayit = self.gonder()
        yol = f"yol=teklif/{self.belirtec}/onay"
        self.assertEqual(kayit.html.count(f'{yol}"'), 2)
        self.assertEqual(kayit.duz_metin.count("Paketinizi seçin: "), 2)
        self.assertTrue(kayit.html.index(yol) < kayit.html.index("Başlangıç paketi"))
        self.assertIn("Paketinizi web sayfasında seçin.", kayit.duz_metin)
        html = self.sayfa("/onay")[1]
        self.assertIn("Hangi paketi istiyorsunuz?", html)
        self.assertIn("Teklif belgesini açın</a>", html)
        # Karar verilince seçilecek paket kalmaz. E-posta belgeyi açar.
        self.assertEqual(self.paketle(2)[0], 200)
        kayit = self.gonder()
        self.assertNotIn("Paketinizi", kayit.duz_metin)
        self.assertNotIn(f"{self.belirtec}/onay", kayit.html)

    def test_eski_belgeyle_gelen_secim_yazilmaz(self):
        self.assertEqual(self.hata(self.paketle(2, surum="eski"))[:2], [409, "teklif-degisti"])
        self.assertEqual(self.kayit(), ("gonderildi", 0))

    def secim(self, **alanlar) -> str:
        """Birinci adımın formu. Tarayıcı bu alanları adrese yazar, betik gerekmez."""
        durum, html, _ = self.misafir("GET", f"teklif/{self.belirtec}/onay", sorgu={"adim": "onay", "surum": self.acik()["belge_surumu"], **alanlar})
        self.assertEqual(durum, 200)
        return html.decode("utf-8")

    def test_musteri_once_secer_sonra_adini_ve_fiyatini_gorup_onaylar(self):
        html = self.sayfa()[1]
        self.assertIn("Paketinizi seçin</a>", html)
        self.assertNotIn("Genel toplam", html)
        html = self.sayfa("/onay")[1]
        self.assertEqual(html.count('type="radio" name="paket"'), 3)
        self.assertNotIn(" checked", html)
        self.assertIn('<form method="get"', html)
        self.assertNotIn('method="post"', html)
        self.assertIn(f'name="yol" value="teklif/{self.belirtec}/onay"', html)
        self.assertNotIn("KDV dahil toplam", html)
        self.assertNotIn("<script", html)
        # İkinci adım kaydetmez. Seçilen paketi adı ve fiyatıyla sorar.
        html = self.secim(paket="3")
        self.assertIn("“Kurumsal paket (yıllık)” paketini onaylıyor musunuz? Fiyatı 96.000 TL + KDV.", html)
        self.assertIn('type="hidden" name="paket" value="3"', html)
        self.assertNotIn('type="radio"', html)
        self.assertIn("Evet, bu paketi onaylıyorum", html)
        self.assertIn("Başka paket seçin</a>", html)
        self.assertEqual(self.kayit(), ("gonderildi", 0))
        # Geri dönen müşterinin seçimi durur.
        html = self.misafir("GET", f"teklif/{self.belirtec}/onay", sorgu={"paket": "3"})[1].decode("utf-8")
        self.assertIn('value="3" checked', html)
        self.assertEqual(self.form(paket="3")[0], 303)
        self.assertEqual(self.kayit(), ("kabul", 3))
        html = self.sayfa("/onay")[1]
        self.assertIn("Seçilen paket: Kurumsal paket (yıllık).", html)
        self.assertNotIn('type="radio"', html)

    def test_secim_yoksa_uyari_radyo_grubuna_baglanir(self):
        durum, gonderilen, _ = self.form()
        self.assertEqual(durum, 400)
        for html in (self.secim(), self.secim(paket="9"), gonderilen):
            self.assertEqual(html.count('type="radio" name="paket"'), 3)
            self.assertIn('aria-describedby="paket-uyarisi"', html)
            uyari = html.index('id="paket-uyarisi" class="uyari" role="alert">Bir paket seçin.')
            self.assertTrue(html.index("<fieldset") < uyari < html.index('type="radio"'))
        self.assertEqual(self.kayit(), ("gonderildi", 0))

    def test_secim_sirasinda_degisen_teklif_yeniden_secilir(self):
        html = self.secim(paket="2", surum="eski")
        self.assertIn("Teklif değişti.", html)
        self.assertEqual(html.count('type="radio" name="paket"'), 3)
        self.assertNotIn(" checked", html)

    def test_kosullar_ve_son_gun_onay_dugmesinden_once_yazar(self):
        self.kod = self.secenekli_teklif(kosullar="Kurulum <ücretsizdir>.\nDestek & eğitim dahildir.")["kod"]
        self.belirtec = self.olustur(self.kod)[1]["belirtec"]
        son_gun = "Teklif 15 Aralık 2026 Salı gününe kadar geçerlidir."
        self.assertEqual(self.acik()["kosullar"], [son_gun, "Kurulum <ücretsizdir>.", "Destek & eğitim dahildir."])
        for html in (self.sayfa("/onay")[1], self.secim(paket="1")):
            self.assertTrue(html.index("Koşullar</h2>") < html.index(son_gun) < html.index('type="submit"'))
            self.assertIn("<li>Kurulum &lt;ücretsizdir&gt;.</li>", html)
        # Tek toplamlı teklif de koşulları düğmeden önce yazar.
        self.belirtec = self.olustur("TKL-0001")[1]["belirtec"]
        html = self.sayfa("/onay")[1]
        self.assertTrue(html.index("Koşullar</h2>") < html.index("gününe kadar geçerlidir.") < html.index('type="submit"'))

    def test_fiyati_yazilmayan_paket_musteriye_acilmaz(self):
        frappe.db.set_value("SP CRM Teklif Kalemi", {"parent": self.kod, "idx": 2}, "birim_fiyat", 0)
        surum = "x"
        for yanit in (self.misafir("GET", f"teklif-baglantisi/{self.belirtec}"), self.paketle(1, surum=surum)):
            self.assertEqual(self.hata(yanit)[:2], [409, "teklif-hazir-degil"])
        durum, html, _ = self.misafir("GET", f"teklif/{self.belirtec}/onay")
        self.assertEqual(durum, 409)
        self.assertIn("Bu teklif henüz hazır değil.", html.decode("utf-8"))
        self.assertEqual(self.kayit(), ("gonderildi", 0))
