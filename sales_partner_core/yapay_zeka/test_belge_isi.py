"""Büyük belge çözümleme işinin Frappe tarafı: dosya izni, plan, başlatma, duraklama, sürdürme, iptal ve sonuç.

Çalıştırma: `bench --site sales-partner.localhost run-tests --module sales_partner_core.yapay_zeka.test_belge_isi`

Hiçbir test gerçek sağlayıcıya gitmez. İstekler gerçek yönlendiriciden geçer. Arka plan işi test içinde doğrudan çalıştırılır.
Test, yüzlerce sayfalık gerçek bir PDF üretir ve özel dosya olarak kaydeder. Dosya test bitince diskten silinir.
"""

from __future__ import annotations

import io
import os
import zipfile
from unittest.mock import patch

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm.test_crm import ORTAK, SAHIP
from sales_partner_core.yapay_zeka import belge_isi, belge_okuyucu, cagri
from sales_partner_core.yapay_zeka.cekirdek import belge
from sales_partner_core.yapay_zeka.cekirdek.sinama import ag_kilidini_kur, yanit
from sales_partner_core.yapay_zeka.cekirdek.test_belge import KOTA, SahteSaglayici
from sales_partner_core.yapay_zeka.depo import ANAHTAR, KULLANIM
from sales_partner_core.yapay_zeka.test_frappe_tarafi import (
    KEY_1,
    KEY_2,
    KEY_3,
    YzTesti,
    kesinlestirmesiz,
)

ag_kilidini_kur()

GOREV = "Belgedeki ödeme koşullarını özetleyin."
ISI, PARCA = belge_isi.ISI, belge_isi.PARCA


def pdf_uret(sayfa_sayisi: int, metinsiz=()) -> bytes:
    """Her sayfası metin taşıyan küçük ve geçerli bir PDF üretir. `metinsiz` sayfalar boş içerikle yazılır."""
    govdeler, cocuklar, no = {}, [], 4
    for s in range(1, sayfa_sayisi + 1):
        metin = "" if s in metinsiz else f"Sayfa {s} odeme kosulu: fatura otuz gun icinde odenir. " * 3
        icerik = f"BT /F1 12 Tf 72 720 Td ({metin}) Tj ET".encode() if metin else b""
        cocuklar.append(f"{no} 0 R")
        govdeler[no] = f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents {no + 1} 0 R >>".encode()
        govdeler[no + 1] = b"<< /Length %d >>\nstream\n" % len(icerik) + icerik + b"\nendstream"
        no += 2
    govdeler[1] = b"<< /Type /Catalog /Pages 2 0 R >>"
    govdeler[2] = f"<< /Type /Pages /Kids [{' '.join(cocuklar)}] /Count {sayfa_sayisi} >>".encode()
    govdeler[3] = b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"
    cikti, konumlar = bytearray(b"%PDF-1.4\n"), {}
    for n in sorted(govdeler):
        konumlar[n] = len(cikti)
        cikti += f"{n} 0 obj\n".encode() + govdeler[n] + b"\nendobj\n"
    xref, toplam = len(cikti), max(govdeler) + 1
    cikti += f"xref\n0 {toplam}\n".encode() + b"0000000000 65535 f \n" + b"".join(f"{konumlar[n]:010d} 00000 n \n".encode() for n in range(1, toplam))
    cikti += f"trailer\n<< /Size {toplam} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    return bytes(cikti)


class BelgeIsiTesti(YzTesti):
    def setUp(self):
        super().setUp()
        self.yollar: list = []
        frappe.db.delete(ISI)
        frappe.db.delete(PARCA)
        self.anahtar_ekle("anthropic", "A1", KEY_1)
        self.anahtar_ekle("anthropic", "A2", KEY_2)
        self.anahtar_ekle("openai", "O1", KEY_3)
        frappe.set_user(SAHIP)
        # Test PDF'inin sayfaları kısadır. Parça küçük tutulur: böylece belge onlarca parçaya bölünür.
        self._parca_yamasi = patch.object(belge_isi, "PARCA_BELIRTEC", 300)
        self._parca_yamasi.start()

    def tearDown(self):
        self._parca_yamasi.stop()
        for yol in self.yollar:
            if os.path.exists(yol):
                os.remove(yol)
        super().tearDown()

    def dosya(self, ad: str, icerik: bytes, ozel: int = 1) -> str:
        kayit = frappe.get_doc({"doctype": "File", "file_name": ad, "is_private": ozel, "content": icerik}).insert()
        self.yollar.append(kayit.get_full_path())
        return kayit.name

    def uc(self, yontem: str, yol: str, govde=None):
        durum, cevap, _ = sinama.cagir(yontem, f"yapay-zeka/belge/{yol}", govde)
        return durum, cevap

    def planla(self, dosya: str, gorev: str = GOREV) -> dict:
        durum, cevap = self.uc("POST", "plan", {"dosya": dosya, "gorev": gorev})
        self.assertEqual(durum, 201, cevap)
        return cevap

    def calistir(self, kod: str, saglayici) -> None:
        with kesinlestirmesiz(), patch.object(cagri, "tasiyici", lambda: saglayici):
            belge_isi.calistir(kod)

    def baslat(self, kod: str, yol: str = "baslat", isci: bool = True):
        with patch.object(frappe, "enqueue") as kuyruk, patch.object(belge_isi, "isci_var", lambda kod_: isci):
            durum, cevap = self.uc("POST", f"{kod}/{yol}")
        return durum, cevap, kuyruk


class TestBelgeIsi(BelgeIsiTesti):
    def test_yuzlerce_sayfalik_pdf_planlanir_dagitilir_ve_sayfa_araliklariyla_biter(self):
        dosya = self.dosya("sozlesme.pdf", pdf_uret(260, metinsiz={100}))
        saglayici = SahteSaglayici()
        with patch.object(cagri, "tasiyici", lambda: saglayici):
            plan = self.planla(dosya)
        # Plan harcama yapmaz.
        self.assertEqual((saglayici.cagrilar, plan["durum"], plan["plan"]["sayfa_sayisi"]), ([], "planlandi", 260))
        self.assertEqual(plan["plan"]["taranmis_sayfa_sayisi"], 1)
        self.assertIn("Para tutarı hesaplanmaz", plan["plan"]["cumle"])
        self.assertEqual(plan["ilerleme"]["tamam_parca"], 0)
        kod = plan["kod"]
        durum, sirada, kuyruk = self.baslat(kod)
        self.assertEqual((durum, sirada["durum"], kuyruk.call_count), (202, "kuyrukta", 1))
        self.assertEqual((kuyruk.call_args.kwargs["kod"], kuyruk.call_args.kwargs["job_id"], kuyruk.call_args.kwargs["deduplicate"]), (kod, f"sp-yz-belge::{kod}", True))
        # Çalışan iş ikinci kez başlamaz.
        _, yine, ikinci_kuyruk = self.baslat(kod)
        self.assertEqual((yine["durum"], ikinci_kuyruk.call_count), ("kuyrukta", 0))
        self.assertEqual(self.uc("GET", f"{kod}/sonuc")[1]["kod"], "sonuc-yok")
        self.calistir(kod, saglayici)
        _, bitti = self.uc("GET", kod)
        toplam = plan["plan"]["parca_sayisi"]
        self.assertEqual((bitti["durum"], bitti["ilerleme"]), ("tamam", {"toplam_parca": toplam, "tamam_parca": toplam, "okunamayan_parca": 0, "kalan_parca": 0}))
        durum, sonuc = self.uc("GET", f"{kod}/sonuc")
        self.assertEqual((durum, sonuc["uretim"], sonuc["okunan_araliklar"], sonuc["okunamayan_araliklar"]), (200, "model", [[1, 260]], []))
        self.assertGreater(sonuc["kullanilan_belirtec"], 0)
        # Parçalar üç anahtara dağıldı. Taranmış sayfa ek olarak gitti.
        self.assertEqual(len(saglayici.sayac), 3)
        self.assertTrue(any("application/pdf" in c["govde"] for c in saglayici.cagrilar))
        # Kayıtlarda anahtar yoktur. Parça kayıtları projeyi taşır. Kullanım özelliğe ve projeye yazılır.
        frappe.set_user("Administrator")
        self.gizli_yok(sonuc, bitti, frappe.get_all(PARCA, fields=["*"]), frappe.get_all(ISI, fields=["*"]))
        self.assertEqual(set(frappe.get_all(PARCA, pluck="proje")), {"istoc"})
        self.assertEqual(set(frappe.get_all(KULLANIM, fields=["proje", "kullanici", "ozellik"], as_list=True)), {("istoc", SAHIP, "belge-cozumleme")})
        # Aynı dosya ve görevle yeni plan istenirse yeni iş açılmaz.
        frappe.set_user(SAHIP)
        self.assertEqual(self.planla(dosya)["kod"], kod)

    def test_baskasinin_dosyasi_ve_isi_gorunmez(self):
        dosya = self.dosya("gizli.pdf", pdf_uret(4))
        kod = self.planla(dosya)["kod"]
        sinama.ikinci_proje_kur()
        for kullanici in (ORTAK, "sahip.segika@ornek.test"):
            frappe.set_user(kullanici)
            self.assertEqual(self.uc("POST", "plan", {"dosya": dosya, "gorev": GOREV})[1]["kod"], "dosya-yok", kullanici)
            for yontem, yol in (("GET", kod), ("POST", f"{kod}/baslat"), ("POST", f"{kod}/iptal"), ("GET", f"{kod}/sonuc")):
                durum, cevap = self.uc(yontem, yol)
                self.assertEqual((durum, cevap["kod"]), (404, "is-yok"), (kullanici, yol))
        frappe.set_user("Guest")
        self.assertEqual(self.uc("GET", kod)[0], 401)

    def test_hatali_girdiler(self):
        acik = self.dosya("acik.pdf", pdf_uret(2), ozel=0)
        tur = self.dosya("arsiv.zip", b"PK\\x03\\x04")
        iyi = self.dosya("iyi.pdf", pdf_uret(2))
        durumlar = [
            ({"dosya": "yok-boyle-dosya", "gorev": GOREV}, 404, "dosya-yok"),
            ({"dosya": acik, "gorev": GOREV}, 400, "dosya-gecersiz"),
            ({"dosya": tur, "gorev": GOREV}, 400, "tur-desteklenmiyor"),
            ({"dosya": iyi, "gorev": ""}, 400, "gorev-gecersiz"),
            ({"dosya": iyi, "gorev": "a" * 2001}, 400, "gorev-gecersiz"),
        ]
        for govde, beklenen_durum, beklenen_kod in durumlar:
            durum, cevap = self.uc("POST", "plan", govde)
            self.assertEqual((durum, cevap["kod"]), (beklenen_durum, beklenen_kod))
        self.assertEqual(self.uc("GET", "belge-yokboyleis")[1]["kod"], "is-yok")

    def test_anahtarlar_bitince_is_duraklar_ve_surdurulunce_yalniz_kalan_parcalar_odenir(self):
        dosya = self.dosya("uzun.pdf", pdf_uret(240))
        plan = self.planla(dosya)
        kod, toplam = plan["kod"], plan["plan"]["parca_sayisi"]
        self.baslat(kod)
        ilk = SahteSaglayici({KEY_1: (2, KOTA), KEY_2: (2, KOTA), KEY_3: (2, yanit(429, {"error": {"code": "credit_balance_exhausted"}}))})
        self.calistir(kod, ilk)
        _, durdu = self.uc("GET", kod)
        self.assertEqual((durdu["durum"], durdu["neden"], durdu["ilerleme"]["tamam_parca"]), ("duraklatildi", "anahtar-yok", 6))
        self.assertEqual(durdu["cumle"], "Hazır anahtar kalmadı. İş durdu. Anahtarlar açılınca işi sürdürün.")
        # Anahtar yokken iş sürdürülemez.
        durum, cevap, kuyruk = self.baslat(kod, "surdur")
        self.assertEqual((durum, cevap["kod"], kuyruk.call_count), (409, "yapay-zeka-yok", 0))
        # Yönetici anahtarları yeniden açtı ve kullanıcı işi sürdürdü.
        frappe.set_user("Administrator")
        for kimlik in frappe.get_all(ANAHTAR, pluck="name"):
            sinama.cagir("PATCH", f"yapay-zeka/anahtarlar/{kimlik}", {"yeniden_ac": True})
        frappe.set_user(SAHIP)
        durum, sirada, kuyruk = self.baslat(kod, "surdur")
        self.assertEqual((durum, sirada["durum"], kuyruk.call_count), (202, "kuyrukta", 1))
        ikinci = SahteSaglayici()
        self.calistir(kod, ikinci)
        self.assertEqual(self.uc("GET", kod)[1]["durum"], "tamam")
        self.assertEqual(sum(1 for c in ikinci.cagrilar if "belge-parcasi" in c["govde"]), toplam - 6)

    def test_duraklatma_ve_iptal_istegi(self):
        dosya = self.dosya("orta.pdf", pdf_uret(120))
        kod = self.planla(dosya)["kod"]
        self.baslat(kod)
        with patch.object(belge_isi, "isci_var", lambda kod_: True):
            self.assertEqual(self.uc("POST", f"{kod}/duraklat")[0], 200)
        saglayici = SahteSaglayici()
        self.calistir(kod, saglayici)
        _, durdu = self.uc("GET", kod)
        self.assertEqual((durdu["durum"], durdu["neden"], saglayici.cagrilar), ("duraklatildi", "kullanici", []))
        self.assertEqual(self.uc("POST", f"{kod}/iptal")[1]["durum"], "iptal")
        durum, cevap, kuyruk = self.baslat(kod)
        self.assertEqual((durum, cevap["kod"], kuyruk.call_count), (409, "is-iptal", 0))

    def test_kalici_olarak_okunamayan_parca_sonucta_sayfalariyla_yazilir(self):
        dosya = self.dosya("engelli.pdf", pdf_uret(60))
        kod = self.planla(dosya)["kod"]
        self.baslat(kod)
        self.calistir(kod, SahteSaglayici(engelli_sayfa=5))
        _, sonuc = self.uc("GET", f"{kod}/sonuc")
        self.assertEqual(len(sonuc["basarisiz_parcalar"]), 1)
        (aralik,) = sonuc["okunamayan_araliklar"]
        self.assertTrue(aralik[0] <= 5 <= aralik[1])
        self.assertTrue(sonuc["okuma_cumlesi"].startswith("Okunamayan sayfalar var: "))

    def test_tavani_asan_plan_baslamaz(self):
        frappe.set_user("Administrator")
        sinama.cagir("PATCH", "yapay-zeka/ayarlar", {"belge_belirtec_tavani": 1000})
        frappe.set_user(SAHIP)
        plan = self.planla(self.dosya("pahali.pdf", pdf_uret(80)))
        self.assertTrue(plan["plan"]["tavani_asiyor"])
        durum, cevap, kuyruk = self.baslat(plan["kod"])
        self.assertEqual((durum, cevap["kod"], kuyruk.call_count), (409, "tavan-asiliyor", 0))


class TestOkuyucular(BelgeIsiTesti):
    def test_pdf_sayfa_sayfa_okunur_ve_metinsiz_sayfa_ek_olur(self):
        kayit = frappe.get_doc("File", self.dosya("iki.pdf", pdf_uret(3, metinsiz={2})))
        kaynak = belge_okuyucu.kaynak_ac(kayit.get_full_path(), kayit)
        self.assertEqual(kaynak.sayfa_sayisi(), 3)
        self.assertIn("Sayfa 1 odeme kosulu", kaynak.sayfa(1).metin)
        taranmis = kaynak.sayfa(2)
        self.assertEqual((taranmis.metin, taranmis.ek.tur, taranmis.ek.mime), ("", "pdf", "application/pdf"))
        self.assertTrue(taranmis.ek.veri.startswith(b"%PDF"))
        # Özet dosyanın SHA-256 özeti ile okuyucunun adıdır.
        self.assertRegex(kaynak.ozet, r"^[0-9a-f]{64}:pdf$")
        kaynak.kapat()

    def test_metin_html_docx_ve_xlsx_okunur(self):
        from openpyxl import Workbook

        metin = frappe.get_doc("File", self.dosya("not.txt", ("Satır ödeme. " * 3000).encode()))
        kaynak = belge_okuyucu.kaynak_ac(metin.get_full_path())
        self.assertEqual(kaynak.sayfa_sayisi(), 3)
        self.assertIn("Satır ödeme.", kaynak.sayfa(2).metin)
        # Bu sitede HTML dosyası yüklenemez. Okuyucu geçici bir dosyayla denenir.
        import tempfile

        with tempfile.NamedTemporaryFile(suffix=".html", delete=False) as gecici:
            gecici.write(b"<html><body><p>Odeme <b>otuz</b> gun.</p></body></html>")
        self.yollar.append(gecici.name)
        self.assertEqual(" ".join(belge_okuyucu.kaynak_ac(gecici.name).sayfa(1).metin.split()), "Odeme otuz gun.")
        tampon = io.BytesIO()
        with zipfile.ZipFile(tampon, "w") as arsiv:
            govde = "".join(f"<w:p><w:r><w:t>Paragraf {i} odeme kosulu.</w:t></w:r></w:p>" for i in range(400))
            arsiv.writestr("word/document.xml", f'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>{govde}</w:body></w:document>')
        docx = frappe.get_doc("File", self.dosya("belge.docx", tampon.getvalue()))
        kaynak = belge_okuyucu.kaynak_ac(docx.get_full_path())
        self.assertGreater(kaynak.sayfa_sayisi(), 2)
        self.assertIn("Paragraf 0 odeme kosulu.", kaynak.sayfa(1).metin)
        kitap, tampon = Workbook(), io.BytesIO()
        kitap.active.append(["Musteri", "Tutar"])
        kitap.active.append(["Ornek Ltd", 1200])
        kitap.save(tampon)
        xlsx = frappe.get_doc("File", self.dosya("tablo.xlsx", tampon.getvalue()))
        self.assertIn("Ornek Ltd | 1200", belge_okuyucu.kaynak_ac(xlsx.get_full_path()).sayfa(1).metin)

    def test_frappe_16_metin_cikaricisi_varsa_docx_icin_o_kullanilir(self):
        import sys
        import types

        modul = types.ModuleType("frappe.flow.knowledge.extract")
        modul.extract_file = lambda dosya_kaydi, max_ocr_pages=None: "Frappe cikaricisinin metni. " * 300
        sahte = {"frappe.flow": types.ModuleType("frappe.flow"), "frappe.flow.knowledge": types.ModuleType("frappe.flow.knowledge"), "frappe.flow.knowledge.extract": modul}
        tampon = io.BytesIO()
        with zipfile.ZipFile(tampon, "w") as arsiv:
            arsiv.writestr("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"/>')
        docx = frappe.get_doc("File", self.dosya("flow.docx", tampon.getvalue()))
        with patch.dict(sys.modules, sahte):
            self.assertIn("Frappe cikaricisinin metni.", belge_okuyucu.kaynak_ac(docx.get_full_path(), docx).sayfa(1).metin)
        # Frappe 15'te o modül yoktur. Kendi okuyucumuz çalışır ve hata vermez.
        self.assertIsNone(belge_okuyucu.flow_metni(docx))


class TestIncelemeBulgulariBelge(BelgeIsiTesti):
    """Bağımsız incelemenin bulduğu durumlar."""

    def test_iscisi_olen_is_takili_kalmaz(self):
        kod = self.planla(self.dosya("takili.pdf", pdf_uret(40)))["kod"]
        self.baslat(kod)
        frappe.db.set_value(ISI, kod, "durum", "calisiyor")
        # İşçi öldü: kayıt "çalışıyor" diyor ama kuyrukta iş yok. Kullanıcı işi yeniden başlatabilir.
        durum, cevap, kuyruk = self.baslat(kod, "surdur", isci=False)
        self.assertEqual((durum, cevap["durum"], kuyruk.call_count), (202, "kuyrukta", 1))
        frappe.db.set_value(ISI, kod, "durum", "calisiyor")
        with patch.object(belge_isi, "isci_var", lambda kod_: False):
            self.assertEqual(self.uc("POST", f"{kod}/iptal")[1]["durum"], "iptal")
        # İşçisi olan çalışan iş ikinci kez başlamaz.
        kod2 = self.planla(self.dosya("calisan.pdf", pdf_uret(41)))["kod"]
        self.baslat(kod2)
        frappe.db.set_value(ISI, kod2, "durum", "calisiyor")
        self.assertEqual(self.baslat(kod2, isci=True)[2].call_count, 0)
        # Arka plan işi yalnız sıradaki işi alır: çalışan iş ikinci işçide başlamaz.
        saglayici = SahteSaglayici()
        self.calistir(kod2, saglayici)
        self.assertEqual(saglayici.cagrilar, [])

    def test_baska_kullanicinin_parca_sonucu_kullanilmaz(self):
        icerik = pdf_uret(24)
        kod = self.planla(self.dosya("ortak.pdf", icerik))["kod"]
        self.baslat(kod)
        ilk = SahteSaglayici()
        self.calistir(kod, ilk)
        # Aynı projenin başka kullanıcısı aynı içeriği kendi dosyası olarak yükledi. Sonuç ona hazır gelmez.
        frappe.set_user(ORTAK)
        kod2 = self.planla(self.dosya("ortak-kopya.pdf", icerik))["kod"]
        self.baslat(kod2)
        ikinci = SahteSaglayici()
        self.calistir(kod2, ikinci)
        self.assertEqual(len([c for c in ikinci.cagrilar if "belge-parcasi" in c["govde"]]), len([c for c in ilk.cagrilar if "belge-parcasi" in c["govde"]]))
        self.assertEqual(self.uc("GET", kod)[1]["kod"], "is-yok")

    def test_beklenmeyen_hata_kaydina_belgenin_metni_girmez(self):
        from sales_partner_core.yapay_zeka.cekirdek import belge as cekirdek_belge

        kod = self.planla(self.dosya("hata.pdf", pdf_uret(12)))["kod"]
        self.baslat(kod)
        onceki = frappe.db.count("Error Log")

        def patla(*girdiler, **adli):
            sayfalar = "Sayfa 1 odeme kosulu"
            raise RuntimeError(len(sayfalar))

        with patch.object(cekirdek_belge, "_birlestir", patla):
            self.calistir(kod, SahteSaglayici())
        _, durum = self.uc("GET", kod)
        self.assertEqual((durum["durum"], durum["cumle"]), ("hata", "İş beklenmeyen bir hata verdi. Biten parçalar saklandı. İşi sürdürebilirsiniz."))
        frappe.set_user("Administrator")
        self.assertEqual(frappe.db.count("Error Log"), onceki + 1)
        kayit = frappe.get_last_doc("Error Log").error or ""
        self.assertIn("patla", kayit)
        self.assertNotIn("odeme kosulu", kayit)
        self.gizli_yok(kayit)
        # Hata veren iş sürdürülebilir. Biten parçalar yeniden ödenmez.
        frappe.set_user(SAHIP)
        self.assertEqual(self.baslat(kod, "surdur", isci=False)[1]["durum"], "kuyrukta")
        yeni = SahteSaglayici()
        self.calistir(kod, yeni)
        self.assertEqual(self.uc("GET", kod)[1]["durum"], "tamam")
        self.assertEqual([c for c in yeni.cagrilar if "belge-parcasi" in c["govde"]], [])

    def test_bozuk_dosya_acik_bir_cumle_alir(self):
        # Frappe bozuk PDF'i yüklemede reddeder. Dosya yüklendikten sonra diskte bozulmuş olsun.
        dosya = self.dosya("bozuk.pdf", pdf_uret(3))
        with open(frappe.get_doc("File", dosya).get_full_path(), "wb") as bozuk:
            bozuk.write(b"%PDF-1.4 bu bir pdf degil")
        durum, cevap = self.uc("POST", "plan", {"dosya": dosya, "gorev": GOREV})
        self.assertEqual((durum, cevap["kod"], cevap["mesaj"]), (400, "dosya-okunamadi", "Dosya okunamadı. Dosya bozuk ya da şifreli olabilir."))


class TestPlanKilidiVeArkaPlan(BelgeIsiTesti):
    """Aynı dosya için iki plan açılmaz. Büyük dosyanın sayfaları web isteğinde sayılmaz."""

    def is_sayisi(self) -> int:
        return frappe.db.count(ISI)

    def test_iki_istek_ayni_anda_gelse_de_tek_is_acilir(self):
        dosya = self.dosya("yaris.pdf", pdf_uret(12))
        ilk = self.planla(dosya)
        # Yarış: ikinci istek ilk işi göremeden kayıt açmayı dener. Veritabanının tekil kilidi ikinci kaydı reddeder.
        # İki arama da kör edilir: ikinci kaydı yalnız veritabanının tekil dizini durdurabilir.
        with patch.object(belge_isi, "_onceki_is", lambda anahtar: None), patch.object(belge_isi, "_anahtarsiz_eski_is", lambda b, ozet, gorev: None):
            ikinci = self.planla(dosya)
        self.assertEqual(ikinci["kod"], ilk["kod"])
        self.assertEqual(self.is_sayisi(), 1)
        self.assertEqual(len(frappe.db.get_value(ISI, ilk["kod"], "tekil_anahtar")), 64)
        # Başka görev başka iştir.
        ucuncu = self.planla(dosya, "Belgedeki tarihleri listeleyin.")
        self.assertNotEqual(ucuncu["kod"], ilk["kod"])
        self.assertEqual(self.is_sayisi(), 2)

    def test_iptal_edilen_isin_dosyasi_yeniden_planlanabilir(self):
        dosya = self.dosya("iptal.pdf", pdf_uret(12))
        ilk = self.planla(dosya)
        durum, cevap = self.uc("POST", f"{ilk['kod']}/iptal")
        self.assertEqual((durum, cevap["durum"]), (200, "iptal"), cevap)
        yeni = self.planla(dosya)
        self.assertNotEqual(yeni["kod"], ilk["kod"])
        self.assertEqual(yeni["durum"], "planlandi")

    def buyuk_plan(self, dosya: str):
        with patch.object(belge_isi, "BUYUK_DOSYA_BAYT", 0), patch.object(frappe, "enqueue") as kuyruk:
            plan = self.planla(dosya)
        return plan, kuyruk

    def plani_hazirla(self, kod: str, adim: int = 50) -> list:
        yazilan: list = []
        asil = belge_isi._ilerleme_yaz

        def izle(kod_, okunan, toplam):
            yazilan.append((okunan, toplam))
            asil(kod_, okunan, toplam)

        with kesinlestirmesiz(), patch.object(belge_isi, "PLAN_ILERLEME_ADIMI", adim), patch.object(belge_isi, "_ilerleme_yaz", izle):
            belge_isi.plani_hazirla(kod)
        return yazilan

    def test_buyuk_dosyanin_sayfalari_arka_planda_sayilir_ve_ilerleme_gercektir(self):
        dosya = self.dosya("buyuk.pdf", pdf_uret(260))
        with patch.object(belge.Plan, "__init__", side_effect=AssertionError("Plan web isteğinde kurulmamalı.")):
            plan, kuyruk = self.buyuk_plan(dosya)
        kod = plan["kod"]
        self.assertEqual((plan["durum"], plan["plan"]), ("planlaniyor", None))
        self.assertEqual(plan["plan_ilerleme"], {"okunan_sayfa": 0, "sayfa_sayisi": None})
        self.assertEqual(plan["cumle"], belge_isi.DURUM_CUMLELERI["planlaniyor"])
        self.assertEqual(kuyruk.call_count, 1)
        self.assertEqual(kuyruk.call_args.args[0], "sales_partner_core.yapay_zeka.belge_isi.plani_hazirla")
        self.assertEqual((kuyruk.call_args.kwargs["kod"], kuyruk.call_args.kwargs["job_id"], kuyruk.call_args.kwargs["deduplicate"]), (kod, f"sp-yz-belge-plan::{kod}", True))
        # Plan hazır olmadan iş başlamaz.
        durum, cevap, baslatma = self.baslat(kod)
        self.assertEqual((durum, cevap["kod"], baslatma.call_count), (409, "plan-hazir-degil", 0))
        # Aynı dosya için ikinci istek aynı işi döner. Kuyruğa ikinci plan işi girmez.
        ikinci, ikinci_kuyruk = self.buyuk_plan(dosya)
        self.assertEqual((ikinci["kod"], ikinci_kuyruk.call_count, self.is_sayisi()), (kod, 0, 1))
        yazilan = self.plani_hazirla(kod)
        # İlerleme gerçek sayfa sayısıdır: 50 sayfada bir yazılır ve son yazı toplamdır.
        self.assertEqual(yazilan, [(50, 260), (100, 260), (150, 260), (200, 260), (250, 260), (260, 260)])
        frappe.set_user(SAHIP)
        durum, hazir = self.uc("GET", kod)
        self.assertEqual((durum, hazir["durum"], hazir["plan"]["sayfa_sayisi"]), (200, "planlandi", 260))
        self.assertEqual(hazir["plan_ilerleme"], {"okunan_sayfa": 260, "sayfa_sayisi": 260})
        durum, sirada, baslatma = self.baslat(kod)
        self.assertEqual((durum, sirada["durum"], baslatma.call_count), (202, "kuyrukta", 1))

    def test_plan_surerken_iptal_edilir(self):
        dosya = self.dosya("iptal-plan.pdf", pdf_uret(120))
        plan, _ = self.buyuk_plan(dosya)
        kod = plan["kod"]
        asil = belge_isi._ilerleme_yaz

        def ilk_yazida_iptal(kod_, okunan, toplam):
            asil(kod_, okunan, toplam)
            frappe.db.set_value(ISI, kod_, "istek", belge.KONTROL_IPTAL)

        with kesinlestirmesiz(), patch.object(belge_isi, "PLAN_ILERLEME_ADIMI", 20), patch.object(belge_isi, "_ilerleme_yaz", ilk_yazida_iptal):
            belge_isi.plani_hazirla(kod)
        frappe.set_user(SAHIP)
        durum, cevap = self.uc("GET", kod)
        self.assertEqual((durum, cevap["durum"], cevap["plan"]), (200, "iptal", None))
        self.assertLess(cevap["plan_ilerleme"]["okunan_sayfa"], 120)

    def test_arka_planda_okunamayan_dosya_acik_bir_cumle_alir(self):
        dosya = self.dosya("bozuk-buyuk.pdf", pdf_uret(3))
        plan, _ = self.buyuk_plan(dosya)
        with open(frappe.get_doc("File", dosya).get_full_path(), "wb") as bozuk:
            bozuk.write(b"%PDF-1.4 bu bir pdf degil")
        self.plani_hazirla(plan["kod"])
        frappe.set_user(SAHIP)
        durum, cevap = self.uc("GET", plan["kod"])
        self.assertEqual((durum, cevap["durum"], cevap["neden"]), (200, "hata", "dosya-okunamadi"))
        self.assertEqual(cevap["cumle"], belge_isi.PLAN_HATA_CUMLESI)
        # Hatalı plan kilidi bırakır: kullanıcı dosyayı düzeltip yeniden planlayabilir.
        self.assertIsNone(frappe.db.get_value(ISI, plan["kod"], "tekil_anahtar"))
