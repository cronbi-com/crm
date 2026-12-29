"""Yapay zekâ isteklerinin denetim kaydı.

Çalıştırma: `bench --site sales-partner.localhost run-tests --skip-before-tests --module sales_partner_core.yapay_zeka.test_yz_denetimi`

Kabul cümleleri:
- Her yapay zekâ isteği CRM denetim kaydına bir satır yazar: kim, ne zaman, hangi özellik, hangi kayıt ve hangi proje.
- Satır cevabı kimin verdiğini söyler: `kural` ya da `model`. Kural yedekse nedeninin kodunu yazar.
- Satır belirteç sayılarını taşır. Sağlayıcının ve modelin adı saklanır ama yalnız görme izni olan okura döner.
- Satır istemin metnini, modelin cevabını, kaydın alan değerlerini ve anahtarı taşımaz.
- `GET` isteğinin yazdığı satır istek bitince kaybolmaz.
- Denetim kaydı yazılamazsa cevap yine döner ve hata kayda geçer.
- Satırı yalnız işletme sahibi okur. Başka projenin satırı listeye ve toplama girmez.

Hiçbir test gerçek sağlayıcıya gitmez. İstekler gerçek yönlendiriciden geçer: `sinama.cagir`.
"""

from __future__ import annotations

import json
from unittest.mock import patch

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm import denetim as crm_denetim
from sales_partner_core.crm.test_bugun_dashboard import ROLLER
from sales_partner_core.crm.test_crm import MUHASEBE, ORTAK, SAHIP
from sales_partner_core.crm.test_proje_yalitimi import GIZLI, YalitimTesti
from sales_partner_core.yapay_zeka import belge_isi, cagri, ozellik
from sales_partner_core.yapay_zeka import denetim as yz_denetim
from sales_partner_core.yapay_zeka import yollar as yapay_zeka_yollari
from sales_partner_core.yapay_zeka.cekirdek import uretim
from sales_partner_core.yapay_zeka.cekirdek.sinama import SahteTasiyici, ag_kilidini_kur, yanit
from sales_partner_core.yapay_zeka.cekirdek.test_belge import KOTA, SahteSaglayici
from sales_partner_core.yapay_zeka.test_belge_isi import BelgeIsiTesti, pdf_uret
from sales_partner_core.yapay_zeka.test_frappe_tarafi import KEY_1, KEY_2, KEY_3, YONETICI, sahte_saglayici
from sales_partner_core.yapay_zeka.test_ozellikler import GIZLI_EPOSTA, GIZLI_TELEFON, OzellikTesti, model_yaniti

ag_kilidini_kur()

TABLO = "SP CRM Denetim"
EYLEM = "yapay-zeka"
SAKLANAN_ALANLAR = ["kullanici", "yapan_adi", "proje", "eylem", "cumle", "kayit_turu", "kayit_kodu", "kayit_adi", "yz_ozellik", "yz_kaynak", "yz_neden", "yz_saglayici", "yz_model", "yz_girdi_belirtec", "yz_cikti_belirtec"]
ACIKLAMA_CEVABI = {"neden": "Aday yeni açıldı ve henüz aranmadı.", "ozet": "Aday fuarda tanışıldı. Depo yazılımı arıyor.", "dayanak": [1, 2]}
LISTE_CEVABI = {"neden": "Kayıtlar listelendi.", "ozet": "Özet hazır.", "dayanak": [1]}
ADIM_CEVABI = {"oneriler": [{"metin": "Depo yazılımı için tanıtım toplantısı önerin.", "neden": "Notta depo yazılımı aradığı yazıyor.", "alanlar": ["notlar"]}]}
ANLATI_CEVABI = {"anlati": "Satış hattı açık fırsatlarla ilerliyor.", "maddeler": ["Açık fırsatları izleyin."], "dayanak": [1]}
ALAN_CEVABI = {"oneri_var": True, "deger": "Depo yazılımı arıyor.", "neden": "Notta depo yazılımı aradığı yazıyor."}
FORM_CEVABI = {"ihtiyac": {"oneri_var": True, "deger": "Depo yazılımı arıyor.", "neden": "Notta yazıyor."}, "calisan_sayisi": {"oneri_var": False, "deger": 0, "neden": ""}, "ilgilendigi_paket": {"oneri_var": False, "deger": "", "neden": ""}}
TASLAK_CEVABI = {"konu": "Depo yazılımı görüşmemiz", "metin": "Merhaba Deniz Hanım,\n\nFuardaki görüşmemiz için teşekkür ederim.\n\nİyi çalışmalar."}
SUZGEC_CEVABI = {"parcalar": [{"anahtar": "oncelik", "deger": "acil"}, {"anahtar": "kapsam", "deger": "benim"}]}
SUZGEC_CUMLESI = "bana atanmış yangın gibi işler"
# Satırda bulunmaması gereken metinler: kaydın alan değerleri, istemin metni, modelin cevabı ve anahtar.
YASAK_METINLER = (
    "Deniz", "Aktaş", "Züccaciye", GIZLI_TELEFON, "532 000", GIZLI_EPOSTA, "deniz.gizli",
    "Depo yazılımı", "fuarda", "tanıtım toplantısı", "Satış hattı", "görüşmemiz", "yangın",
    KEY_1, KEY_1[-4:], "sk-ant", "TEST-GIZLI",
)  # fmt: skip


def satirlar(**suzgec) -> list:
    """Yapay zekâ denetim satırları, yazılış sırasıyla. Sistem işi: testin okuması."""
    onceki = frappe.session.user
    frappe.set_user("Administrator")
    try:
        return frappe.get_all(TABLO, filters={"eylem": EYLEM, **suzgec}, fields=["name", "zaman", *SAKLANAN_ALANLAR], order_by="creation asc, name asc")
    finally:
        frappe.set_user(onceki)


def icerik(satir) -> str:
    """Satırın saklanan alanları tek metin olarak. Zaman ve kod alınmaz: rakamları rastgele eşleşebilir."""
    return json.dumps({alan: satir[alan] for alan in SAKLANAN_ALANLAR}, ensure_ascii=False, default=str)


class DenetimYardimcisi:
    def hata_kayitlari(self) -> set:
        """Denetim yazılamayınca düşülen hata kayıtlarının adları."""
        onceki = frappe.session.user
        frappe.set_user("Administrator")
        try:
            return set(frappe.get_all("Error Log", filters={"method": yz_denetim.HATA_BASLIGI}, pluck="name"))
        finally:
            frappe.set_user(onceki)

    def hata_kayitlarini_izle(self) -> set:
        """Testten önceki hata kayıtlarını döner. Test bitince yalnız testin yazdığı kayıtlar adıyla silinir.

        `Error Log` tablosu işlemsizdir (MyISAM): testin geri alması bu tabloya işlemez ve yazılan kayıt sitede kalır.
        Bu yüzden test tabloyu boşaltmaz ve başkasının kaydına dokunmaz. Yalnız kendi yazdığı kayıtları siler.
        """
        onceki = self.hata_kayitlari()

        def temizle() -> None:
            for ad in sorted(self.hata_kayitlari() - onceki):
                frappe.db.delete("Error Log", {"name": ad})

        self.addCleanup(temizle)
        return onceki

    def yeni_satirlar(self, is_) -> list:
        """İşi çalıştırır. İşin yazdığı yeni satırları döner."""
        onceki = {s.name for s in satirlar()}
        is_()
        return [s for s in satirlar() if s.name not in onceki]

    def denetim_listesi(self, kullanici: str, **sorgu):
        frappe.set_user(kullanici)
        durum, govde, _ = sinama.cagir("GET", "crm/denetim-kaydi", None, {"eylem": EYLEM, **sorgu})
        return durum, govde


class TestYzDenetimi(DenetimYardimcisi, OzellikTesti):
    def istekler(self, kod: str) -> list:
        """(özellik, yöntem, yol, gövde, modelin cevabı, kayıt türü, kayıt kodu)."""
        aday = {"kayit_turu": "aday", "kayit_kodu": kod}
        return [
            ("aciklama", "GET", f"aciklama/crm-aday/{kod}", None, ACIKLAMA_CEVABI, "aday", kod),
            ("aciklama", "GET", "aciklama/crm-aday-listesi/tum", None, LISTE_CEVABI, "crm-aday-listesi", "tum"),
            ("ozet", "GET", f"yapay-zeka/ozet/crm-aday/{kod}", None, ACIKLAMA_CEVABI, "aday", kod),
            ("siradaki-adim", "GET", f"yapay-zeka/siradaki-adim/aday/{kod}", None, ADIM_CEVABI, "aday", kod),
            ("rapor-anlatisi", "GET", "yapay-zeka/rapor-anlatisi/satis", None, ANLATI_CEVABI, "rapor", "satis"),
            ("alan-onerisi", "POST", "yapay-zeka/alan-onerisi", {**aday, "alan": "ihtiyac"}, ALAN_CEVABI, "aday", kod),
            ("form-onerisi", "POST", "yapay-zeka/form-onerisi", aday, FORM_CEVABI, "aday", kod),
            ("taslak", "POST", "yapay-zeka/taslak", {**aday, "tur": "eposta-yaniti"}, TASLAK_CEVABI, "aday", kod),
            ("akilli-suzgec", "POST", "yapay-zeka/suzgec", {"ekran": "crm-destek", "cumle": SUZGEC_CUMLESI}, SUZGEC_CEVABI, "liste", "crm-destek"),
        ]

    def test_her_istek_bir_satir_yazar_ve_satir_modelin_cevabini_sayilariyla_soyler(self):
        aday = self.aday_ac()
        self.anahtar_kur()
        for ozellik_adi, yontem, yol, govde, cevap, tur, kod in self.istekler(aday["kod"]):
            with sahte_saglayici(model_yaniti(cevap)) as tasiyici:
                yeni = self.yeni_satirlar(lambda: self.assertEqual(self.istek(SAHIP, yontem, yol, govde)[0], 200, yol))
            self.assertEqual(len(tasiyici.cagrilar), 1, yol)
            self.assertEqual(len(yeni), 1, yol)
            (satir,) = yeni
            self.assertEqual(
                [satir.kullanici, satir.yapan_adi, satir.proje, satir.eylem, satir.yz_ozellik, satir.kayit_turu, satir.kayit_kodu, satir.kayit_adi],
                [SAHIP, "Murat Bey", "istoc", EYLEM, ozellik_adi, tur, kod, None],
                yol,
            )
            self.assertEqual([satir.yz_kaynak, satir.yz_neden, satir.yz_saglayici, satir.yz_girdi_belirtec, satir.yz_cikti_belirtec], ["model", None, "anthropic", 200, 40], yol)
            self.assertTrue(satir.yz_model, yol)
            self.assertTrue(satir.zaman, yol)
            self.assertEqual(satir.cumle, f"Murat Bey yapay zekâdan {yz_denetim.OZELLIK_ADLARI[ozellik_adi]} istedi. Cevabı model yazdı.", yol)

    def test_satir_istemi_cevabi_alan_degerini_ve_anahtari_tasimaz(self):
        aday = self.aday_ac()
        self.anahtar_kur()

        def hepsi():
            for _, yontem, yol, govde, cevap, *_ in self.istekler(aday["kod"]):
                with sahte_saglayici(model_yaniti(cevap)):
                    self.assertEqual(self.istek(SAHIP, yontem, yol, govde)[0], 200, yol)

        yeni = self.yeni_satirlar(hepsi)
        self.assertEqual(len(yeni), 9)
        metin = "\n".join(icerik(s) for s in yeni)
        for yasak in YASAK_METINLER:
            self.assertNotIn(yasak, metin)
        # Okuma ucunun gövdesi de bu metinleri taşımaz.
        durum, govde = self.denetim_listesi(SAHIP)
        self.assertEqual(durum, 200, govde)
        okunan = json.dumps([k for k in govde["kayitlar"] if k["kod"] in {s.name for s in yeni}], ensure_ascii=False)
        for yasak in YASAK_METINLER:
            self.assertNotIn(yasak, okunan)

    def test_kural_cevabi_nedeninin_koduyla_yazilir(self):
        aday = self.aday_ac()
        yol = f"aciklama/crm-aday/{aday['kod']}"
        # Anahtar yok: cevap kurallıdır. Sağlayıcıya gidilmedi, belirteç harcanmadı.
        (satir,) = self.yeni_satirlar(lambda: self.istek(SAHIP, "GET", yol))
        self.assertEqual([satir.yz_kaynak, satir.yz_neden, satir.yz_saglayici, satir.yz_model, satir.yz_girdi_belirtec, satir.yz_cikti_belirtec], ["kural", "anahtar-yok", None, None, 0, 0])
        self.assertEqual(satir.cumle, f"Murat Bey yapay zekâdan açıklama istedi. {uretim.NEDEN_CUMLELERI['anahtar-yok']}")
        # Model yazdı ama cevabı denetimden geçmedi: cevap kurallıdır. Belirteç harcandı ve sayısı yazılır.
        self.anahtar_kur()
        with sahte_saglayici(model_yaniti({"neden": "Aday 45 gündür aranmadı.", "ozet": "Özet.", "dayanak": [1]})):
            (satir,) = self.yeni_satirlar(lambda: self.istek(SAHIP, "GET", yol))
        self.assertEqual([satir.yz_kaynak, satir.yz_neden, satir.yz_saglayici, satir.yz_girdi_belirtec, satir.yz_cikti_belirtec], ["kural", "dogrulama", "anthropic", 200, 40])
        # Katman kapalı.
        frappe.set_user("Administrator")
        self.assertEqual(self.cagir("PATCH", "ayarlar", {"etkin": False})[0], 200)
        (satir,) = self.yeni_satirlar(lambda: self.istek(SAHIP, "GET", yol))
        self.assertEqual([satir.yz_kaynak, satir.yz_neden], ["kural", "kapali"])

    def test_kural_yedek_degilse_neden_bos_kalir(self):
        """Kurallar cümleyi tam anlarsa modele gidilmez. Satır yine yazılır: kaynak kuraldır ve neden boştur."""
        self.anahtar_kur()
        with sahte_saglayici() as tasiyici:
            (satir,) = self.yeni_satirlar(lambda: self.istek(SAHIP, "POST", "yapay-zeka/suzgec", {"ekran": "crm-gorevler", "cumle": "tamamlanan görevler"}))
        self.assertEqual(tasiyici.cagrilar, [])
        self.assertEqual([satir.yz_ozellik, satir.kayit_turu, satir.kayit_kodu, satir.yz_kaynak, satir.yz_neden, satir.yz_girdi_belirtec], ["akilli-suzgec", "liste", "crm-gorevler", "kural", None, 0])
        self.assertEqual(satir.cumle, "Murat Bey yapay zekâdan akıllı süzgeç istedi. Cevabı kurallar hazırladı.")

    def test_adresteki_serbest_metin_satira_yazilmaz(self):
        """Liste ve rapor açıklaması adresteki kimliğe bakmaz. Kullanıcı o değerle satıra metin yazamaz."""
        serbest = "Deniz Aktaş 0532 gizli not"
        for yol, tur in (("aciklama/crm-aday-listesi", "crm-aday-listesi"), ("aciklama/crm-satis-raporu", "crm-satis-raporu"), ("yapay-zeka/ozet/crm-gorev-listesi", "crm-gorev-listesi")):
            (satir,) = self.yeni_satirlar(lambda: self.assertEqual(self.istek(SAHIP, "GET", f"{yol}/{serbest}")[0], 200, yol))
            self.assertEqual([satir.kayit_turu, satir.kayit_kodu], [tur, "tum"], yol)
            self.assertNotIn("Deniz", icerik(satir))
        # Sayı açıklamasında kod sayının kodudur. Tanınmayan sayı reddedilir ve satır yazmaz.
        (satir,) = self.yeni_satirlar(lambda: self.assertEqual(self.istek(SAHIP, "GET", "aciklama/crm-sayi/gorev.geciken")[0], 200))
        self.assertEqual([satir.kayit_turu, satir.kayit_kodu], ["crm-sayi", "gorev.geciken"])
        self.assertEqual(self.yeni_satirlar(lambda: self.assertEqual(self.istek(SAHIP, "GET", f"aciklama/crm-sayi/{serbest}")[0], 404)), [])
        # Hakediş kimliği kod biçiminde değilse satıra yazılmaz.
        self.assertEqual(yz_denetim.kayit_kimligi("hakedis-ayi", "2026-10"), ("hakedis-ayi", "2026-10"))
        self.assertEqual(yz_denetim.kayit_kimligi("odeme", serbest), ("odeme", None))
        self.assertEqual(yz_denetim.kayit_kimligi("crm-aday", "ADY-0001"), ("aday", "ADY-0001"))

    def test_saklanan_cevap_yeni_satir_yazar_ve_belirtec_harcamaz(self):
        aday = self.aday_ac()
        self.anahtar_kur()
        yol = f"aciklama/crm-aday/{aday['kod']}"
        with sahte_saglayici(model_yaniti(ACIKLAMA_CEVABI)) as tasiyici:
            ilk, ikinci = self.yeni_satirlar(lambda: [self.istek(SAHIP, "GET", yol), self.istek(SAHIP, "GET", yol)])
        self.assertEqual(len(tasiyici.cagrilar), 1)
        self.assertEqual([ilk.yz_kaynak, ilk.yz_girdi_belirtec, ilk.yz_cikti_belirtec], ["model", 200, 40])
        # İkinci istekte saklanan cevap döndü. Sağlayıcıya gidilmedi.
        self.assertEqual([ikinci.yz_kaynak, ikinci.yz_saglayici, ikinci.yz_girdi_belirtec, ikinci.yz_cikti_belirtec], ["model", "anthropic", 0, 0])

    def test_get_isteginin_satiri_istek_bitince_kalir(self):
        """Frappe `GET` isteğinin yazdıklarını geri alır. Uç Frappe'ye yazıyı kesinleştirmesini söyler: `frappe.local.flags.commit`."""
        aday = self.aday_ac()
        for yol in (f"aciklama/crm-aday/{aday['kod']}", f"yapay-zeka/siradaki-adim/aday/{aday['kod']}", "yapay-zeka/rapor-anlatisi/satis", f"yapay-zeka/ozet/crm-aday/{aday['kod']}"):
            yeni = self.yeni_satirlar(lambda: self.assertEqual(self.istek(SAHIP, "GET", yol)[0], 200, yol))
            self.assertTrue(sinama.son_istek.bayrak, yol)
            # Test yardımcısı Frappe'nin kuralını uygular. Bayrak kalkmasa satır istek bitince kaybolurdu.
            self.assertEqual(len(yeni), 1, yol)
        # Olumsuz satırlar: reddedilen istek ve yapay zekâ isteği olmayan okuma hiçbir şey yazmaz.
        for yol, beklenen in (("aciklama/crm-aday/ADY-YOK", 404), ("yapay-zeka/siradaki-adim/aday/ADY-YOK", 404), ("yapay-zeka/rapor-anlatisi/olmayan", 404), ("yapay-zeka/aciklama-turleri", 200), ("yapay-zeka/durum", 200), ("yapay-zeka/suzgec/ekranlar", 200)):
            yeni = self.yeni_satirlar(lambda: self.assertEqual(self.istek(SAHIP, "GET", yol)[0], beklenen, yol))
            self.assertEqual([yeni, sinama.son_istek.bayrak], [[], False], yol)
        # Reddedilen yazma isteği de satır yazmaz.
        yeni = self.yeni_satirlar(lambda: self.assertEqual(self.istek(SAHIP, "POST", "yapay-zeka/taslak", {"tur": "olmayan"})[0], 400))
        self.assertEqual(yeni, [])

    def test_her_rol_kendi_adiyla_yazilir(self):
        for rol, kullanici in ROLLER.items():
            (satir,) = self.yeni_satirlar(lambda: self.assertEqual(self.istek(kullanici, "GET", "aciklama/crm-aday-listesi/tum")[0], 200, rol))
            frappe.set_user(kullanici)
            self.assertEqual([satir.kullanici, satir.proje, satir.yz_ozellik, satir.kayit_turu], [kullanici, "istoc", "aciklama", "crm-aday-listesi"], rol)
        # Hakediş kaydının özeti de yazılır. Hakediş uçlarının oturumu kullanılır.
        (satir,) = self.yeni_satirlar(lambda: self.assertEqual(self.istek(ORTAK, "GET", "yapay-zeka/ozet/hakedis-ayi/2026-10")[0], 200))
        self.assertEqual([satir.kullanici, satir.yz_ozellik, satir.kayit_turu, satir.kayit_kodu, satir.yz_kaynak, satir.yz_neden], [ORTAK, "ozet", "hakedis-ayi", "2026-10", "kural", "anahtar-yok"])

    def test_satiri_yalniz_isletme_sahibi_okur_ve_adlari_gorme_izni_olan_gorur(self):
        aday = self.aday_ac()
        self.anahtar_kur()
        with sahte_saglayici(model_yaniti(ACIKLAMA_CEVABI)):
            (satir,) = self.yeni_satirlar(lambda: self.istek(SAHIP, "GET", f"aciklama/crm-aday/{aday['kod']}"))
        for rol, kullanici in ROLLER.items():
            durum, govde = self.denetim_listesi(kullanici)
            self.assertEqual(durum, 200 if rol == "sahip" else 403, rol)
        durum, govde = self.denetim_listesi(SAHIP)
        okunan = next(k for k in govde["kayitlar"] if k["kod"] == satir.name)
        self.assertEqual(sorted(okunan), ["cumle", "degisiklikler", "eylem", "eylem_adi", "kayit_adi", "kayit_baglantisi", "kayit_kodu", "kod", "yapan_adi", "yapay_zeka", "zaman"])
        self.assertEqual([okunan["eylem"], okunan["eylem_adi"], okunan["kayit_kodu"], okunan["kayit_adi"]], [EYLEM, "Yapay zekâ isteği", aday["kod"], None])
        # İşletme sahibi sistem yöneticisi değildir ve ayar kapalıdır: sağlayıcının ve modelin adı dönmez.
        self.assertEqual(
            okunan["yapay_zeka"],
            {"ozellik": "aciklama", "ozellik_adi": "Açıklama", "kayit_turu": "aday", "kaynak": "model", "neden_kodu": None, "girdi_belirtec": 200, "cikti_belirtec": 40},
        )
        self.assertIn({"kod": EYLEM, "ad": "Yapay zekâ isteği"}, govde["eylemler"])
        # Ad saklanmıştır. Sistem yöneticisi ayarı açınca aynı satır adlarla döner.
        self.assertEqual([satir.yz_saglayici, bool(satir.yz_model)], ["anthropic", True])
        frappe.set_user("Administrator")
        self.assertEqual(self.cagir("PATCH", "ayarlar", {"saglayici_adini_goster": True})[0], 200)
        okunan = next(k for k in self.denetim_listesi(SAHIP)[1]["kayitlar"] if k["kod"] == satir.name)
        self.assertEqual([okunan["yapay_zeka"]["saglayici"], okunan["yapay_zeka"]["model"]], ["anthropic", satir.yz_model])
        # Satır sözleşme parçasındaki şemadan geçer: adlarla ve adsız.
        self.assertEqual(self.sema_hatalari(okunan["yapay_zeka"]), [])
        self.assertEqual(self.sema_hatalari({k: v for k, v in okunan["yapay_zeka"].items() if k not in ("saglayici", "model")}), [])
        self.assertTrue(self.sema_hatalari({**okunan["yapay_zeka"], "istem": "sızan metin"}))
        # Yapay zekâ satırı olmayan satırda alan boştur.
        frappe.set_user(SAHIP)
        durum, hepsi, _ = sinama.cagir("GET", "crm/denetim-kaydi", None, {"eylem": "kayit-ekleme"})
        self.assertEqual([durum, {k["yapay_zeka"] for k in hepsi["kayitlar"]}], [200, {None}])

    def sema_hatalari(self, govde) -> list:
        """Gövdenin `docs/yapay-zeka/openapi-yapay-zeka.yaml` dosyasındaki `YzDenetimBilgisi` şemasına göre hataları."""
        import pathlib

        import yaml
        from jsonschema import Draft202012Validator

        dosya = pathlib.Path(frappe.get_app_path("sales_partner_core")).parent / "docs" / "yapay-zeka" / "openapi-yapay-zeka.yaml"
        belge = yaml.safe_load(dosya.read_text(encoding="utf-8"))
        sema = belge["components"]["schemas"]["YzDenetimBilgisi"]
        # Şemadaki özellik listesi backenddeki listeyle aynıdır.
        self.assertEqual(sorted(sema["properties"]["ozellik"]["enum"]), sorted(yz_denetim.OZELLIKLER))
        self.assertEqual(sorted(n for n in sema["properties"]["neden_kodu"]["enum"] if n), sorted(uretim.NEDENLER))
        return [h.message for h in Draft202012Validator(sema).iter_errors(govde)]

    def test_denetim_yazilamazsa_cevap_yine_doner_ve_hata_kayda_gecer(self):
        aday = self.aday_ac()
        self.anahtar_kur()
        onceki_hatalar = self.hata_kayitlarini_izle()

        def patlayan(*girdiler, **adli):
            raise RuntimeError("denetim tablosu yazılamadı")

        def istek():
            with sahte_saglayici(model_yaniti(ACIKLAMA_CEVABI)), patch.object(crm_denetim, "denetim_yaz", patlayan):
                durum, cevap = self.istek(SAHIP, "GET", f"aciklama/crm-aday/{aday['kod']}")
            self.assertEqual((durum, cevap["uretim"], cevap["ozet"]), (200, "model", ACIKLAMA_CEVABI["ozet"]), cevap)

        self.assertEqual(self.yeni_satirlar(istek), [])
        (yeni_hata,) = self.hata_kayitlari() - onceki_hatalar
        frappe.set_user("Administrator")
        hata = frappe.db.get_value("Error Log", yeni_hata, ["method", "error"], as_dict=True)
        self.assertEqual(hata.method, "Yapay zekâ denetim kaydı yazılamadı")
        self.assertIn("RuntimeError", hata.error)
        # Hata kaydı da içerik taşımaz.
        for yasak in YASAK_METINLER:
            self.assertNotIn(yasak, hata.error)
        # Hata kaydı `GET` isteğinde de kalır: bayrak kalkmıştır.
        self.assertTrue(sinama.son_istek.bayrak)
        # Yazma isteğinde de cevap döner.
        with sahte_saglayici(model_yaniti(ALAN_CEVABI)), patch.object(crm_denetim, "denetim_yaz", patlayan):
            durum, cevap = self.istek(SAHIP, "POST", "yapay-zeka/alan-onerisi", {"kayit_turu": "aday", "kayit_kodu": aday["kod"], "alan": "ihtiyac"})
        self.assertEqual((durum, cevap["uretim"]), (200, "model"), cevap)
        self.assertEqual(len(self.hata_kayitlari() - onceki_hatalar), 2)
        # Kaydın türü ve kodu cevaptan okunamazsa da cevap döner ve hata kayda geçer.
        ozellik.onbellegi_temizle()
        with sahte_saglayici(model_yaniti(ALAN_CEVABI)), patch.object(yapay_zeka_yollari, "_govdedeki_kayit", patlayan):
            durum, cevap = self.istek(SAHIP, "POST", "yapay-zeka/alan-onerisi", {"kayit_turu": "aday", "kayit_kodu": aday["kod"], "alan": "ihtiyac"})
        self.assertEqual((durum, cevap["uretim"]), (200, "model"), cevap)
        self.assertEqual(len(self.hata_kayitlari() - onceki_hatalar), 3)


class TestBelgeDenetimi(DenetimYardimcisi, BelgeIsiTesti):
    def test_belge_cozumlemesi_calisma_bitince_bir_satir_yazar(self):
        dosya = self.dosya("sozlesme.pdf", pdf_uret(12))
        # Plan sağlayıcıya gitmez: satır yazmaz.
        plan = {}
        self.assertEqual(self.yeni_satirlar(lambda: plan.update(self.planla(dosya))), [])
        kod = plan["kod"]
        # Başlatma isteği işi sıraya alır. Satırı çalışma yazar: belirteç sayısı ancak o zaman bellidir.
        self.assertEqual(self.yeni_satirlar(lambda: self.assertEqual(self.baslat(kod)[0], 202)), [])
        (satir,) = self.yeni_satirlar(lambda: self.calistir(kod, SahteSaglayici()))
        frappe.set_user("Administrator")
        is_ = frappe.db.get_value(belge_isi.ISI, kod, ["durum", "kullanilan_belirtec"], as_dict=True)
        self.assertEqual(is_.durum, "tamam")
        self.assertEqual(
            [satir.kullanici, satir.yapan_adi, satir.proje, satir.yz_ozellik, satir.kayit_turu, satir.kayit_kodu, satir.kayit_adi, satir.yz_kaynak, satir.yz_neden],
            [SAHIP, "Murat Bey", "istoc", "belge-cozumleme", "belge-isi", kod, None, "model", None],
        )
        self.assertGreater(satir.yz_girdi_belirtec, 0)
        self.assertGreater(satir.yz_cikti_belirtec, 0)
        self.assertEqual(satir.yz_girdi_belirtec + satir.yz_cikti_belirtec, is_.kullanilan_belirtec)
        self.assertEqual(satir.cumle, "Murat Bey yapay zekâdan belge çözümlemesi istedi. Cevabı model yazdı.")
        # Satır dosyanın adını, görevi ve belgenin metnini taşımaz.
        for yasak in ("sozlesme", "Sayfa", "koşul", KEY_1):
            self.assertNotIn(yasak, icerik(satir))
        # Biten iş yeniden başlatılınca çalışma olmaz: yeni satır da olmaz.
        self.assertEqual(self.yeni_satirlar(lambda: self.baslat(kod)), [])

    def test_ikinci_projenin_belge_isi_kendi_projesine_yazilir(self):
        """İki yön: ikinci projenin çalışması ikinci projeye yazılır. Birinci projenin sahibi o satırı göremez."""
        ikinci = sinama.ikinci_proje_kur()
        sahip2 = ikinci["sahip"]
        frappe.set_user(SAHIP)
        kod1 = self.planla(self.dosya("birinci.pdf", pdf_uret(6)))["kod"]
        self.assertEqual(self.baslat(kod1)[0], 202)
        (satir1,) = self.yeni_satirlar(lambda: self.calistir(kod1, SahteSaglayici()))
        frappe.set_user(sahip2)
        kod2 = self.planla(self.dosya("ikinci.pdf", pdf_uret(6)))["kod"]
        self.assertEqual(self.baslat(kod2)[0], 202)
        (satir2,) = self.yeni_satirlar(lambda: self.calistir(kod2, SahteSaglayici()))
        self.assertEqual([satir1.kullanici, satir1.proje, satir1.kayit_kodu], [SAHIP, "istoc", kod1])
        self.assertEqual([satir2.kullanici, satir2.proje, satir2.kayit_kodu], [sahip2, "segika", kod2])
        kodlar1 = {k["kod"] for k in self.denetim_listesi(SAHIP)[1]["kayitlar"]}
        kodlar2 = {k["kod"] for k in self.denetim_listesi(sahip2)[1]["kayitlar"]}
        self.assertEqual([satir1.name in kodlar1, satir2.name in kodlar1], [True, False])
        self.assertEqual([satir1.name in kodlar2, satir2.name in kodlar2], [False, True])

    def test_surdurulen_isin_satiri_yalniz_o_calismanin_belirtecini_tasir(self):
        """İlk çalışma yarıda durur, ikinci çalışma kalanı bitirir. İki satırın toplamı işin toplam harcamasıdır."""
        kod = self.planla(self.dosya("uzun.pdf", pdf_uret(240)))["kod"]
        self.assertEqual(self.baslat(kod)[0], 202)
        # Üç anahtar da iki parçadan sonra kota hatası verir: iş duraklar.
        yarim = SahteSaglayici({KEY_1: (2, KOTA), KEY_2: (2, KOTA), KEY_3: (2, yanit(429, {"error": {"code": "credit_balance_exhausted"}}))})
        (ilk,) = self.yeni_satirlar(lambda: self.calistir(kod, yarim))
        frappe.set_user("Administrator")
        ara_toplam = frappe.db.get_value(belge_isi.ISI, kod, ["durum", "kullanilan_belirtec"], as_dict=True)
        self.assertEqual(ara_toplam.durum, "duraklatildi")
        self.assertGreater(ilk.yz_girdi_belirtec, 0)
        self.assertEqual(ilk.yz_girdi_belirtec + ilk.yz_cikti_belirtec, ara_toplam.kullanilan_belirtec)
        # Yönetici anahtarları yeniden açar ve kullanıcı işi sürdürür.
        for kimlik in frappe.get_all("SP YZ Anahtar", pluck="name"):
            sinama.cagir("PATCH", f"yapay-zeka/anahtarlar/{kimlik}", {"yeniden_ac": True})
        frappe.set_user(SAHIP)
        self.assertEqual(self.baslat(kod, "surdur")[0], 202)
        (ikinci,) = self.yeni_satirlar(lambda: self.calistir(kod, SahteSaglayici()))
        frappe.set_user("Administrator")
        son = frappe.db.get_value(belge_isi.ISI, kod, ["durum", "kullanilan_belirtec"], as_dict=True)
        self.assertEqual(son.durum, "tamam")
        self.assertGreater(ikinci.yz_girdi_belirtec, 0)
        # İkinci satır yalnız ikinci çalışmanın harcadığını taşır.
        self.assertEqual(ikinci.yz_girdi_belirtec + ikinci.yz_cikti_belirtec, son.kullanilan_belirtec - ara_toplam.kullanilan_belirtec)

    def test_denetim_yazilamazsa_is_yine_biter(self):
        dosya = self.dosya("sozlesme.pdf", pdf_uret(6))
        kod = self.planla(dosya)["kod"]
        self.assertEqual(self.baslat(kod)[0], 202)
        onceki_hatalar = self.hata_kayitlarini_izle()

        def patlayan(*girdiler, **adli):
            raise RuntimeError("denetim tablosu yazılamadı")

        with patch.object(crm_denetim, "denetim_yaz", patlayan):
            self.assertEqual(self.yeni_satirlar(lambda: self.calistir(kod, SahteSaglayici())), [])
        frappe.set_user("Administrator")
        self.assertEqual(frappe.db.get_value(belge_isi.ISI, kod, "durum"), "tamam")
        self.assertEqual(len(self.hata_kayitlari() - onceki_hatalar), 1)


class TestDenetimYalitimi(DenetimYardimcisi, YalitimTesti):
    """İki proje, iki yön: bir projenin satırı öteki projenin sahibine dönmez ve toplamına girmez."""

    def setUp(self):
        super().setUp()
        ozellik.onbellegi_temizle()
        # Birinci güvenlik ağı: sahte sağlayıcı kurulmadan yapılan istek ağa çıkmaz. İkinci ağ ağ kilididir.
        yama = patch.object(cagri, "tasiyici", lambda: SahteTasiyici())
        yama.start()
        self.addCleanup(yama.stop)
        frappe.set_user("Administrator")
        for tablo in ("SP YZ Anahtar", "SP YZ Saglayici", "SP YZ Kullanim", "SP YZ Gecis"):
            frappe.db.delete(tablo)

    def test_bir_projenin_satiri_oteki_projenin_listesine_ve_toplamina_girmez(self):
        sahip2, ortak2 = self.ikinci["sahip"], self.ikinci["ortak"]
        once1 = self.denetim_listesi(SAHIP)[1]["toplam"]
        once2 = self.denetim_listesi(sahip2)[1]["toplam"]
        # Birinci projede iki istek, ikinci projede üç istek.
        birinci = self.yeni_satirlar(lambda: [self.istek(k, "GET", "aciklama/crm-aday-listesi/tum") for k in (SAHIP, ORTAK)])
        ikinci = self.yeni_satirlar(
            lambda: [
                self.istek(ortak2, "GET", f"aciklama/crm-aday/{self.kodlar['aday']}"),
                self.istek(sahip2, "GET", "yapay-zeka/rapor-anlatisi/satis"),
                self.istek(sahip2, "POST", "yapay-zeka/suzgec", {"ekran": "crm-gorevler", "cumle": "tamamlanan görevler"}),
            ]
        )
        self.assertEqual([[s.proje for s in birinci], [s.proje for s in ikinci]], [["istoc", "istoc"], ["segika", "segika", "segika"]])
        self.assertEqual([s.kullanici for s in ikinci], [ortak2, sahip2, sahip2])
        durum1, liste1 = self.denetim_listesi(SAHIP)
        durum2, liste2 = self.denetim_listesi(sahip2)
        self.assertEqual([durum1, durum2], [200, 200])
        self.assertEqual([liste1["toplam"] - once1, liste2["toplam"] - once2], [2, 3])
        kodlar1, kodlar2 = {k["kod"] for k in liste1["kayitlar"]}, {k["kod"] for k in liste2["kayitlar"]}
        self.assertTrue({s.name for s in birinci} <= kodlar1)
        self.assertTrue({s.name for s in ikinci} <= kodlar2)
        self.assertFalse({s.name for s in ikinci} & kodlar1)
        self.assertFalse({s.name for s in birinci} & kodlar2)
        # Süzgeç seçeneklerinde de öteki projenin kullanıcısı yoktur.
        adlar1 = json.dumps(liste1, ensure_ascii=False)
        self.assertNotIn(GIZLI, adlar1)
        self.assertNotIn("Segika", json.dumps(liste1["kullanicilar"], ensure_ascii=False))
        self.assertNotIn(self.kodlar["aday"], adlar1)
        # İkinci projenin ortağı ve birinci projenin muhasebesi denetim kaydını okuyamaz.
        self.assertEqual([self.denetim_listesi(ortak2)[0], self.denetim_listesi(MUHASEBE)[0]], [403, 403])
        # Sistem yöneticisi proje sahibi değildir: bu uçtan hiçbir projenin satırını okuyamaz.
        self.assertIn(self.denetim_listesi(YONETICI)[0], (401, 403))
