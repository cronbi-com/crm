"""Yönetim uçlarının testleri: bildirimler, dosya ekleri, özel alanlar, kullanıcılar, denetim kaydı,
abonelik ve izinler.

Beklenen sayılar ve cümleler ön yüzün örnek API testlerinden alındı. Kaynak dosyalar
sales-partner-web deposundadır: `crmBildirim.test.ts`, `crmEkler.test.ts`, `crmOzelAlan.test.ts`,
`crmYonetim.test.ts`, `crmAbonelik.test.ts` ve `crmIzin.test.ts`.

Dosya yükleme ve indirme gerçek yönlendiriciden geçirilir. Öteki testler işlevi doğrudan çağırır.
"""

import os
from unittest.mock import patch

import frappe

from sales_partner_core import sinama
from sales_partner_core.baglam import ApiHatasi
from sales_partner_core.crm import (
    abonelik,
    aktarim,
    bildirim,
    denetim,
    ekler,
    eposta,
    gorunum,
    kayitlar,
    mukerrer,
    ozel_alan,
    silme_deposu,
    teklif,
    yetki,
    yonetim,
)
from sales_partner_core.crm.test_crm import (
    BUGUN,
    LIDER,
    MUHASEBE,
    OPERASYON,
    ORTAK,
    SAHIP,
    CrmTesti,
    EpostaTesti,
    tanitim,
    yerel_denetim_satirlarini_ayikla,
)

SIMDI = "2026-11-18 10:00:00"


def pdf_baytlari(boyut: int = 2048) -> bytes:
    """Verilen boyutta, okunabilir, tek boş sayfalı bir PDF üretir. Boyut bilgi alanındaki dolguyla ayarlanır."""
    import io

    from pypdf import PdfWriter

    def uret(dolgu: int) -> bytes:
        yazici = PdfWriter()
        yazici.add_blank_page(width=72, height=72)
        yazici.add_metadata({"/Dolgu": "x" * dolgu})
        akis = io.BytesIO()
        yazici.write(akis)
        return akis.getvalue()

    dolgu = max(0, boyut - len(uret(0)))
    icerik = uret(dolgu)
    for _ in range(5):
        if len(icerik) == boyut:
            break
        dolgu += boyut - len(icerik)
        icerik = uret(dolgu)
    if len(icerik) != boyut:
        raise ValueError("İstenen boyutta PDF üretilemedi.")
    return icerik


PDF = pdf_baytlari()


class YonetimTesti(CrmTesti):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls._onceki_simdi = frappe.conf.get("sp_simdi")
        frappe.conf.sp_simdi = SIMDI

    @classmethod
    def tearDownClass(cls):
        frappe.conf.sp_simdi = cls._onceki_simdi
        super().tearDownClass()

    def setUp(self):
        super().setUp()
        self._dosyalar: list[str] = []

    def tearDown(self):
        # Geri alma dosya kaydını siler ama diskteki dosyayı silmez. Testin yazdığı dosyalar burada silinir.
        frappe.set_user("Administrator")
        for ad in self._dosyalar:
            yol = frappe.db.get_value("File", ad, "file_url")
            if yol:
                tam = frappe.get_site_path("private", "files", os.path.basename(yol))
                if os.path.exists(tam):
                    os.remove(tam)
        super().tearDown()

    def dosyayi_izle(self, ek_kodu: str) -> None:
        kullanici = frappe.session.user
        frappe.set_user("Administrator")
        self._dosyalar.append(frappe.db.get_value("SP CRM Ek", ek_kodu, "dosya"))
        frappe.set_user(kullanici)

    def ekle(self, tur: str, kod: str, ad: str | None = "a.pdf", icerik: bytes | None = PDF) -> dict:
        sonuc = ekler.ek_ekle(self.b, tur, kod, ad, icerik)
        self.dosyayi_izle(sonuc["kod"])
        return sonuc

    def surum(self, kod: str) -> str:
        return kayitlar.aday_getir(self.b, kod)["aday"]["surum"]

    def secili(self, kayit: dict, *adlar: str) -> dict:
        return {ad: kayit[ad] for ad in adlar}


class TestBildirimler(YonetimTesti):
    def test_ortaga_gunu_gelen_ve_gecen_gorevlerini_hatirlatir_sayiyi_cumleyle_soyler(self):
        veri = bildirim.bildirim_listesi(self.b)
        self.assertEqual(veri["okunmamis_sayisi"], 5)
        self.assertEqual(veri["cumle"], "5 okunmamış bildiriminiz var.")
        self.assertEqual(
            [[x["tur"], x["kayit_kodu"], x["cumle"]] for x in veri["okunmamis"]],
            [
                ["hatirlatma", "FRS-0003", "“Sözleşme taslağını gönderin.” görevinin günü bugün."],
                ["hatirlatma", "ADY-0004", "“Adayı yeniden arayın.” görevinin günü bugün."],
                ["hatirlatma", "ADY-0001", "“Adayı arayın.” görevinin günü bugün."],
                ["hatirlatma", "FRS-0001", "“Teklifin cevabını sorun.” görevinin günü geçti."],
                ["hatirlatma", "ADY-0002", "“Fiyat listesini gönderin.” görevinin günü geçti."],
            ],
        )
        son = veri["okunmamis"][4]
        self.assertEqual(
            [son["kayit_turu"], son["kayit_adi"], son["tarih"], son["okundu"]],
            ["aday", "Mehmet Öztürk", "2026-11-16", False],
        )
        self.assertEqual([[x["tur"], x["kayit_kodu"]] for x in veri["okunmus"]], [["atama", "ADY-0005"]])
        # İkinci istek aynı hatırlatmayı yeniden üretmez.
        self.assertEqual(bildirim.bildirim_listesi(self.b)["okunmamis_sayisi"], 5)
        self.assertEqual(
            bildirim.bildirim_sayisi(self.b), {"okunmamis_sayisi": 5, "cumle": "5 okunmamış bildiriminiz var."}
        )

    def test_bildirimi_tek_tek_ve_toplu_okundu_yapar_baskasinin_bildirimini_bulamaz(self):
        ilk = bildirim.bildirim_listesi(self.b)["okunmamis"][0]
        self.assertTrue(bildirim.bildirim_guncelle(self.b, ilk["kod"], {"okundu": True})["okundu"])
        self.assertEqual(bildirim.bildirim_listesi(self.b)["okunmamis_sayisi"], 4)
        self.assertEqual(self.hata(400, bildirim.bildirim_guncelle, ilk["kod"], {}).kod, "alan-eksik")
        toplu = bildirim.hepsini_okundu_yap(self.b)
        self.assertEqual([toplu["okunmamis"], toplu["cumle"]], [[], "Okunmamış bildiriminiz yok."])
        self.assertEqual(len(toplu["okunmus"]), 6)
        self.ol(LIDER)
        self.assertEqual(self.hata(404, bildirim.bildirim_guncelle, ilk["kod"], {"okundu": False}).kod, "kayit-yok")

    def test_gorev_tamamlaninca_hatirlatmasi_okundu_olur(self):
        bildirim.bildirim_listesi(self.b)
        gorev = next(g for g in kayitlar.gorev_listesi(self.b, None)["gorevler"] if g["kod"] == "GRV-0002")
        kayitlar.gorev_guncelle(self.b, "GRV-0002", {"durum": "tamamlandi", "surum": gorev["surum"]})
        veri = bildirim.bildirim_listesi(self.b)
        self.assertEqual(veri["okunmamis_sayisi"], 4)
        self.assertIn("ADY-0002", [x["kayit_kodu"] for x in veri["okunmus"]])

    def test_aday_atayinca_yeni_sorumluya_bildirir(self):
        self.ol(SAHIP)
        kayitlar.aday_guncelle(self.b, "ADY-0008", {"sahip_kodu": "istoc-cozum-05", "surum": self.surum("ADY-0008")})
        # Yönetim ekibinin kendi bildirimi yoktur.
        self.assertEqual(bildirim.bildirim_listesi(self.b)["cumle"], "Okunmamış bildiriminiz yok.")
        self.ol(ORTAK)
        ilk = bildirim.bildirim_listesi(self.b)["okunmamis"][0]
        self.assertEqual(
            [ilk["tur"], ilk["cumle"], ilk["kayit_turu"], ilk["kayit_kodu"]],
            ["atama", "Murat Bey “Ozan Tekin” adlı adayı size atadı.", "aday", "ADY-0008"],
        )

    def test_teklif_kabul_edilince_ve_baskasi_dosya_ekleyince_kaydin_sorumlusuna_bildirir(self):
        self.ol(SAHIP)
        surum = teklif.teklif_getir(self.b, "TKL-0001")["surum"]
        teklif.teklif_guncelle(self.b, "TKL-0001", {"durum": "kabul", "surum": surum})
        self.ekle("firsat", "FRS-0001", "sozlesme.pdf")
        self.ol(ORTAK)
        yeni = bildirim.bildirim_listesi(self.b)["okunmamis"][:2]
        self.assertEqual(
            [[x["tur"], x["kayit_turu"], x["kayit_kodu"], x["cumle"]] for x in yeni],
            [
                [
                    "dosya",
                    "firsat",
                    "FRS-0001",
                    "Murat Bey “Akın Mobilya yıllık paket” kaydınıza “sozlesme.pdf” dosyasını ekledi.",
                ],
                ["teklif", "teklif", "TKL-0001", "TKL-0001 numaralı teklif kabul edildi."],
            ],
        )
        self.assertEqual(yeni[1]["kayit_adi"], "TKL-0001 numaralı teklif")

    def test_kullanicinin_kendi_isi_kendisine_bildirim_uretmez(self):
        once = bildirim.bildirim_listesi(self.b)["okunmamis_sayisi"]
        surum = teklif.teklif_getir(self.b, "TKL-0001")["surum"]
        teklif.teklif_guncelle(self.b, "TKL-0001", {"durum": "red", "surum": surum})
        self.assertEqual(bildirim.bildirim_listesi(self.b)["okunmamis_sayisi"], once)


class TestDosyaEkleri(YonetimTesti):
    def test_ortak_adayina_dosya_ekler_sunucu_adi_temizler_ve_gecmise_yazar(self):
        once = ekler.ek_listesi(self.b, "aday", "ADY-0002")
        self.assertEqual(once["ekler"], [])
        self.assertEqual(
            once["kural_cumlesi"],
            "Dosya en çok 10 MB olabilir. PDF, PNG, JPG, WEBP, DOCX, XLSX, CSV ve TXT dosyası ekleyebilirsiniz.",
        )
        self.assertEqual(
            once["izinli_uzantilar"], [".pdf", ".png", ".jpg", ".jpeg", ".webp", ".docx", ".xlsx", ".csv", ".txt"]
        )
        yanit = self.ekle("aday", "ADY-0002", "../../Fiyat   listesi?.PDF")
        self.assertEqual(
            self.secili(yanit, "kod", "ad", "boyut", "boyut_cumlesi", "tur", "siz", "tarih", "silinebilir"),
            {
                "kod": "EKL-0003",
                "ad": "Fiyat listesi.pdf",
                "boyut": 2048,
                "boyut_cumlesi": "Dosya 2 KB boyutunda.",
                "tur": "application/pdf",
                "siz": True,
                "tarih": BUGUN,
                "silinebilir": True,
            },
        )
        self.assertEqual(yanit["ekleyen_adi"], "Seda Özdemir")
        self.assertEqual([e["ad"] for e in ekler.ek_listesi(self.b, "aday", "ADY-0002")["ekler"]], ["Fiyat listesi.pdf"])
        olay = kayitlar.aday_getir(self.b, "ADY-0002")["hareketler"][0]
        self.assertEqual([olay["tur"], olay["cumle"], olay["ozet"]], ["dosya", "Dosya eklediniz.", "Fiyat listesi.pdf"])
        # Dosya gizlidir ve Frappe'de adaya eklenmiştir.
        frappe.set_user("Administrator")
        dosya = frappe.get_doc("File", frappe.db.get_value("SP CRM Ek", "EKL-0003", "dosya"))
        self.assertEqual([dosya.is_private, dosya.attached_to_doctype], [1, "CRM Lead"])

    def test_yonetim_ekibi_ortagin_dosyasini_gorur_ve_kimin_ekledigini_okur(self):
        self.ol(SAHIP)
        liste = ekler.ek_listesi(self.b, "firsat", "FRS-0001")["ekler"]
        self.assertEqual(
            [[e["kod"], e["ad"], e["siz"], e["silinebilir"]] for e in liste],
            [["EKL-0001", "Kesif-notlari.txt", False, True]],
        )
        self.assertEqual(liste[0]["ekleyen_adi"], "Seda Özdemir")
        self.assertRegex(liste[0]["boyut_cumlesi"], r"^Dosya \d+ bayt boyutunda\.$")

    def test_buyuk_dosyayi_bos_dosyayi_ve_izinsiz_turu_yalin_cumleyle_reddeder(self):
        def red(ad, icerik) -> ApiHatasi:
            return self.hata(400, ekler.ek_ekle, "aday", "ADY-0002", ad, icerik)

        buyuk = red("buyuk.pdf", b"%" * (10 * 1024 * 1024 + 1))
        self.assertEqual([buyuk.kod, buyuk.mesaj], ["dosya-buyuk", "Dosya en çok 10 MB olabilir."])
        bos = red("bos.pdf", b"")
        self.assertEqual([bos.kod, bos.mesaj], ["dosya-bos", "Dosya boş. Başka bir dosya seçin."])
        yok = red(None, None)
        self.assertEqual([yok.kod, yok.mesaj], ["dosya-yok", "Bir dosya seçin."])
        tur = red("kur.exe", b"MZ")
        self.assertEqual(
            [tur.kod, tur.mesaj],
            ["dosya-turu", "Bu dosya türü eklenemez. PDF, PNG, JPG, WEBP, DOCX, XLSX, CSV ya da TXT dosyası seçin."],
        )
        self.assertEqual(red("uzantisiz", b"x").kod, "dosya-turu")
        # Okunamayan PDF 500 vermez. Örnek API bu denetimi yapmaz, sunucu yapar.
        bozuk = red("bozuk.pdf", b"%PDF")
        self.assertEqual([bozuk.kod, bozuk.mesaj], ["dosya-bozuk", "Bu PDF dosyası okunamadı. Başka bir dosya seçin."])
        self.assertEqual(ekler.ek_listesi(self.b, "aday", "ADY-0002")["ekler"], [])

    def test_dosya_adi_temizlenir_ve_boyut_turkce_yazilir(self):
        self.assertEqual(ekler.temiz_dosya_adi("C:\\Belgeler\\..\\Rapor<1>.Pdf"), ("Rapor1.pdf", "pdf"))
        self.assertEqual(ekler.temiz_dosya_adi("...gizli.txt"), ("gizli.txt", "txt"))
        self.assertEqual(ekler.temiz_dosya_adi(".pdf"), ("pdf", ""))
        self.assertEqual(ekler.temiz_dosya_adi("a\x00b\x07c.CSV"), ("abc.csv", "csv"))
        uzun, uzanti = ekler.temiz_dosya_adi("a" * 300 + ".docx")
        self.assertEqual([len(uzun), uzanti], [100, "docx"])
        self.assertEqual(ekler.boyut_cumlesi(1023), "Dosya 1023 bayt boyutunda.")
        self.assertEqual(ekler.boyut_cumlesi(1536), "Dosya 1,5 KB boyutunda.")
        self.assertEqual(ekler.boyut_cumlesi(1048575), "Dosya 1.024 KB boyutunda.")
        self.assertEqual(ekler.boyut_cumlesi(5 * 1024 * 1024 + 300 * 1024), "Dosya 5,3 MB boyutunda.")

    def test_baska_ortagin_kaydini_ve_dosyasini_bulunamadi_sayar(self):
        self.hata(404, ekler.ek_listesi, "aday", "ADY-0008")
        self.hata(404, ekler.ek_ekle, "aday", "ADY-0008", "a.pdf", PDF)
        self.hata(404, ekler.ek_listesi, "olmayan", "ADY-0001")
        # EKL-0002 başka ortağın kurumuna bağlıdır.
        self.hata(404, ekler.ek_indir, "EKL-0002")
        self.hata(404, ekler.ek_sil, "EKL-0002")
        self.hata(404, ekler.ek_indir, "EKL-9999")

    def test_dosyayi_ayni_baytlarla_indirir_siler_ve_silinen_dosyayi_bulamaz(self):
        # Yükleme ve indirme gerçek yönlendiriciden geçer.
        form = {"kayit_turu": "kurum", "kayit_kodu": "KRM-0001", "dosya": ("sozleşme.txt", b"%" * 300)}
        durum, eklenen, _ = sinama.cagir("POST", "crm/ekler", form=form)
        self.assertEqual(durum, 201, eklenen)
        self.dosyayi_izle(eklenen["kod"])
        durum, baytlar, basliklar = sinama.cagir("GET", f"crm/ekler/{eklenen['kod']}")
        self.assertEqual([durum, baytlar], [200, b"%" * 300])
        self.assertEqual(basliklar["Content-Type"], "application/octet-stream")
        self.assertEqual(basliklar["Content-Disposition"], "attachment; filename*=UTF-8''sozle%C5%9Fme.txt")
        self.assertEqual(basliklar["X-Content-Type-Options"], "nosniff")
        self.assertEqual(basliklar["Cache-Control"], "no-store")
        durum, govde, _ = sinama.cagir("DELETE", f"crm/ekler/{eklenen['kod']}")
        self.assertEqual([durum, govde], [204, b""])
        self.assertEqual(ekler.ek_listesi(self.b, "kurum", "KRM-0001")["ekler"], [])
        durum, govde, _ = sinama.cagir("DELETE", f"crm/ekler/{eklenen['kod']}")
        self.assertEqual([durum, govde["kod"]], [404, "kayit-yok"])
        # Dosyasız istek 400 alır.
        durum, govde, _ = sinama.cagir("POST", "crm/ekler", form={"kayit_turu": "kurum", "kayit_kodu": "KRM-0001"})
        self.assertEqual([durum, govde], [400, {"kod": "dosya-yok", "mesaj": "Bir dosya seçin."}])

    def test_muhasebe_dosya_ekleyemez_operasyon_ve_sorumlu_siler(self):
        self.ol(MUHASEBE)
        liste = ekler.ek_listesi(self.b, "firsat", "FRS-0001")["ekler"]
        self.assertEqual([len(liste), liste[0]["silinebilir"]], [1, False])
        for is_, girdiler in ((ekler.ek_ekle, ("firsat", "FRS-0001", "a.pdf", PDF)), (ekler.ek_sil, ("EKL-0001",))):
            hata = self.hata(403, is_, *girdiler)
            self.assertEqual(
                [hata.kod, hata.mesaj], ["salt-okur", "Muhasebe rolü bu kaydı değiştiremez. Kaydı yalnız okuyabilir."]
            )
        self.ol(OPERASYON)
        self.assertTrue(self.ekle("firsat", "FRS-0001")["siz"])
        self.assertTrue(all(e["silinebilir"] for e in ekler.ek_listesi(self.b, "firsat", "FRS-0001")["ekler"]))
        ekler.ek_sil(self.b, "EKL-0001")
        self.hata(404, ekler.ek_indir, "EKL-0001")
        # Kaydın sorumlusu dosyayı siler.
        self.ol(LIDER)
        self.assertTrue(ekler.ek_listesi(self.b, "kurum", "KRM-0005")["ekler"][0]["silinebilir"])
        ekler.ek_sil(self.b, "EKL-0002")
        self.hata(404, ekler.ek_indir, "EKL-0002")

    def test_birlestirmede_dosya_hedef_kayda_tasinir(self):
        self.ol(SAHIP)
        self.ekle("kurum", "KRM-0009", "eski.pdf")
        mukerrer.birlestir(self.b, {"kayit_turu": "kurum", "kaynak_kodu": "KRM-0009", "hedef_kodu": "KRM-0005"})
        self.assertEqual(
            sorted(e["ad"] for e in ekler.ek_listesi(self.b, "kurum", "KRM-0005")["ekler"]),
            ["Urun-listesi.csv", "eski.pdf"],
        )


class TestOzelAlanlar(YonetimTesti):
    def setUp(self):
        super().setUp()
        self.ol(SAHIP)

    def ekle_alan(self, **alanlar) -> dict:
        return ozel_alan.ozel_alan_ekle(self.b, {"alanlar": alanlar})

    def red(self, durum: int, **alanlar) -> ApiHatasi:
        return self.hata(durum, ozel_alan.ozel_alan_ekle, {"alanlar": alanlar})

    def aday_semasi(self) -> dict:
        return kayitlar.sema_getir(self.b, "aday")["sema"]

    def aday_csv(self) -> list[str]:
        return aktarim.disa_aktar(self.b, "aday")[1].removeprefix("\ufeff").strip().split("\r\n")

    def test_isletme_sahibine_alanlari_turuyle_ve_cumlesiyle_verir_baskasina_vermez(self):
        veri = ozel_alan.ozel_alan_listesi(self.b)
        self.assertEqual(veri["cumle"], "Bütün formlarda 2 özel alan açık.")
        self.assertEqual(veri["gruplar"][0]["cumle"], "Aday formunda 2 özel alan açık.")
        self.assertEqual(
            [[a["anahtar"], a["tur_adi"], a["etkin"]] for a in veri["alanlar"]],
            [["calisan_sayisi", "Sayı", True], ["ilgilendigi_paket", "Seçim", True]],
        )
        self.assertEqual(veri["alanlar"][1]["secenekler"], ["Başlangıç", "Mağaza", "Kurumsal"])
        self.assertEqual(veri["alanlar"][1]["cumle"], "Seçim alanı. Doldurmak zorunlu değil.")
        for kullanici in (MUHASEBE, OPERASYON, ORTAK):
            self.ol(kullanici)
            self.assertEqual(self.hata(403, ozel_alan.ozel_alan_listesi).kod, "yetki-yok")
            self.red(403, etiket="Bölge", tur="metin")
            self.hata(403, ozel_alan.ozel_alan_guncelle, "calisan_sayisi", {"etkin": False, "surum": "1"})

    def test_aday_formu_ozel_alanlari_ornek_api_ile_ayni_sekilde_tasir(self):
        ozellikler = self.aday_semasi()["properties"]
        self.assertEqual(
            ozellikler["calisan_sayisi"], {"type": "number", "minimum": 0, "title": "Çalışan sayısı", "x-sira": 20}
        )
        self.assertEqual(
            ozellikler["ilgilendigi_paket"],
            {
                "type": "string",
                "title": "İlgilendiği paket",
                "enum": ["baslangic", "magaza", "kurumsal"],
                "x-etiketler": {"baslangic": "Başlangıç", "magaza": "Mağaza", "kurumsal": "Kurumsal"},
                "x-sira": 21,
            },
        )
        self.assertEqual(
            kayitlar.aday_getir(self.b, "ADY-0002")["aday"]["ozel_alanlar"],
            [
                {"anahtar": "calisan_sayisi", "etiket": "Çalışan sayısı", "deger": "12"},
                {"anahtar": "ilgilendigi_paket", "etiket": "İlgilendiği paket", "deger": "Mağaza"},
            ],
        )

    def test_yeni_alan_aday_formunda_aday_sayfasinda_ve_disa_aktarmada_gorunur(self):
        yanit = self.ekle_alan(etiket="Karar günü", tur="tarih", zorunlu=False)
        self.assertEqual(
            self.secili(yanit, "anahtar", "tur", "etkin", "cumle"),
            {"anahtar": "karar_gunu", "tur": "tarih", "etkin": True, "cumle": "Tarih alanı. Doldurmak zorunlu değil."},
        )
        self.ekle_alan(etiket="Bayi mi?", tur="evet-hayir")
        ozellikler = self.aday_semasi()["properties"]
        self.assertEqual(
            ozellikler["karar_gunu"], {"type": "string", "format": "date", "title": "Karar günü", "x-sira": 22}
        )
        self.assertEqual(ozellikler["bayi_mi"], {"type": "boolean", "title": "Bayi mi?", "x-sira": 23})
        alanlar = {
            "ad": "Zeki Demir",
            "kurum_adi": "Demir Nalbur",
            "kaynak": "fuar",
            "eposta": "zeki@demir.test",
            "sahip_kodu": "istoc-cozum-05",
            "karar_gunu": "2026-12-01",
            "bayi_mi": True,
        }
        aday = kayitlar.aday_ekle(self.b, {"alanlar": alanlar})["aday"]
        self.assertEqual(
            aday["ozel_alanlar"],
            [
                {"anahtar": "karar_gunu", "etiket": "Karar günü", "deger": "1 Aralık 2026 Salı"},
                {"anahtar": "bayi_mi", "etiket": "Bayi mi?", "deger": "Evet"},
            ],
        )
        satirlar = self.aday_csv()
        self.assertEqual(
            satirlar[0],
            "Kod;Ad;Kurum;Telefon;E-posta;Durum;Sorumlu;Kayıt günü;Şehir;İlçe;İş merkezi;"
            "Çalışan sayısı;İlgilendiği paket;Karar günü;Bayi mi?",
        )
        self.assertRegex(next(s for s in satirlar if s.startswith("ADY-0002;")), r";12;Mağaza;;$")
        self.assertRegex(satirlar[-1], r";;;2026-12-01;Evet$")

    def test_secim_alani_secenek_ister_zorunlu_alan_aday_formunda_zorunlu_olur(self):
        eksik = self.red(400, etiket="Bölge", tur="secim")
        self.assertEqual(
            [eksik.kod, eksik.mesaj],
            ["secenek-eksik", "Seçim alanı için en az 2 seçenek yazın. Her seçeneği ayrı satıra yazın."],
        )
        ayni = self.red(409, etiket="çalışan sayısı", tur="sayi")
        self.assertEqual([ayni.kod, ayni.mesaj], ["ad-var", "Bu formda bu adla bir alan zaten var."])
        for temel in ("Telefon", "Kaynak", "Sahip kodu"):
            self.assertEqual(self.red(409, etiket=temel, tur="metin").kod, "ad-var")
        fazla = self.red(400, etiket="Çok", tur="secim", secenekler="\n".join(f"Seçenek {i}" for i in range(21)))
        self.assertEqual(
            [fazla.kod, fazla.mesaj], ["secenek-cok", "En çok 20 seçenek yazın. Bir seçenek en çok 60 harf olabilir."]
        )
        self.assertEqual(self.red(400, tur="metin").mesaj, "Alanın adı alanını doldurun.")
        self.assertEqual(self.red(400, etiket="Bölge", tur="resim").mesaj, "Alanın türü alanını düzeltin.")
        yanit = self.ekle_alan(etiket="Bölge", tur="secim", secenekler="Marmara\nEge\n\nEge", zorunlu=True)
        self.assertEqual(
            self.secili(yanit, "anahtar", "secenekler", "cumle"),
            {"anahtar": "bolge", "secenekler": ["Marmara", "Ege"], "cumle": "Seçim alanı. Doldurmak zorunlu."},
        )
        sema = self.aday_semasi()
        self.assertIn("bolge", sema["required"])
        self.assertEqual(sema["properties"]["bolge"]["enum"], ["marmara", "ege"])
        self.assertEqual(sema["properties"]["bolge"]["x-etiketler"], {"marmara": "Marmara", "ege": "Ege"})
        alanlar = {"ad": "Zeki Demir", "kurum_adi": "Demir Nalbur", "kaynak": "fuar", "sahip_kodu": "istoc-cozum-05"}
        self.assertEqual(self.hata(400, kayitlar.aday_ekle, {"alanlar": alanlar}).mesaj, "Bölge alanını doldurun.")

    def test_alani_duzenler_kapatir_ve_yeniden_acar_kapali_alan_gorunmez_degeri_silinmez(self):
        guncelle = ozel_alan.ozel_alan_guncelle
        paket = ozel_alan.ozel_alan_listesi(self.b)["alanlar"][1]
        yeni = {"etiket": "Paket", "secenekler": "Başlangıç\nMağaza\nKurumsal\nBayi"}
        duzenleme = guncelle(self.b, "ilgilendigi_paket", {"alanlar": yeni, "surum": paket["surum"]})
        self.assertEqual(
            [duzenleme["etiket"], duzenleme["secenekler"]], ["Paket", ["Başlangıç", "Mağaza", "Kurumsal", "Bayi"]]
        )
        # Eski seçeneklerin kodu değişmez. Böylece kayıtlı değerler bozulmaz.
        self.assertEqual(
            self.aday_semasi()["properties"]["ilgilendigi_paket"]["enum"], ["baslangic", "magaza", "kurumsal", "bayi"]
        )
        eski = self.hata(409, guncelle, "ilgilendigi_paket", {"etkin": False, "surum": paket["surum"]})
        self.assertEqual(eski.kod, "surum-eski")
        self.assertEqual(
            self.hata(400, guncelle, "ilgilendigi_paket", {"surum": duzenleme["surum"]}).kod, "alan-eksik"
        )
        ayni = {"alanlar": {"etiket": "ÇALIŞAN SAYISI", "secenekler": "A\nB"}, "surum": duzenleme["surum"]}
        self.assertEqual(self.hata(409, guncelle, "ilgilendigi_paket", ayni).kod, "ad-var")
        kapatma = guncelle(self.b, "ilgilendigi_paket", {"etkin": False, "surum": duzenleme["surum"]})
        self.assertFalse(kapatma["etkin"])
        self.assertEqual(ozel_alan.ozel_alan_listesi(self.b)["gruplar"][0]["cumle"], "Aday formunda 1 özel alan açık.")
        self.assertNotIn("ilgilendigi_paket", self.aday_semasi()["properties"])
        aday = kayitlar.aday_getir(self.b, "ADY-0002")["aday"]
        self.assertEqual([a["anahtar"] for a in aday["ozel_alanlar"]], ["calisan_sayisi"])
        self.assertNotIn("Paket", "\n".join(self.aday_csv()))
        acma = guncelle(self.b, "ilgilendigi_paket", {"etkin": True, "surum": kapatma["surum"]})
        self.assertTrue(acma["etkin"])
        yeniden = kayitlar.aday_getir(self.b, "ADY-0002")["aday"]["ozel_alanlar"][1]
        self.assertEqual(yeniden, {"anahtar": "ilgilendigi_paket", "etiket": "Paket", "deger": "Mağaza"})
        self.hata(404, guncelle, "boyle_alan_yok", {"etkin": False, "surum": "1"})

    def test_sabit_ad_turkce_harfleri_ve_isaretleri_sadelestirir(self):
        self.assertEqual(ozel_alan.sabit_ad("İlgilendiği Paket!"), "ilgilendigi_paket")
        self.assertEqual(ozel_alan.sabit_ad("  Çok   Şık – Ürün  "), "cok_sik_urun")
        self.assertEqual(ozel_alan.sabit_ad("???"), "alan")
        self.assertEqual(len(ozel_alan.sabit_ad("a" * 80)), 40)


class TestKullanicilar(YonetimTesti):
    def setUp(self):
        super().setUp()
        self.ol(SAHIP)

    def kullanici(self, kod: str) -> dict:
        return next(k for k in yonetim.kullanici_listesi(self.b)["kullanicilar"] if k["kod"] == kod)

    def degistir(self, kod: str, **alanlar) -> dict:
        return yonetim.kullanici_guncelle(self.b, kod, {"surum": self.kullanici(kod)["surum"], **alanlar})

    def davet(self, **alanlar) -> dict:
        return yonetim.kullanici_davet_et(self.b, {"alanlar": alanlar})

    def davet_reddi(self, durum: int, **alanlar) -> ApiHatasi:
        return self.hata(durum, yonetim.kullanici_davet_et, {"alanlar": alanlar})

    def test_isletme_sahibine_kullanicilari_roluyle_ve_durumuyla_verir_baskasina_vermez(self):
        veri = yonetim.kullanici_listesi(self.b)
        self.assertEqual(veri["cumle"], "Projede 8 kullanıcı var. 1 kullanıcının hesabı kapalı.")
        # Bu kullanıcı eski sitelere sonradan eklenir. Kodu sitedeki son sayıya bağlıdır.
        destek_kodu = next(k["kod"] for k in veri["kullanicilar"] if k["eposta"] == "destek@ornek.test")
        self.assertRegex(destek_kodu, r"^KLN-\d{4}$")
        self.assertEqual(
            [[k["kod"], k["ad"], k["rol_adi"], k["durum_adi"], k["siz"]] for k in veri["kullanicilar"]],
            [
                [destek_kodu, "Derya Acar", "Müşteri desteği", "Etkin", False],
                ["KLN-0002", "Elif Aksoy", "Muhasebe", "Etkin", False],
                ["KLN-0003", "Kerem Polat", "Operasyon", "Etkin", False],
                ["KLN-0001", "Murat Bey", "Sahip", "Etkin", True],
                ["KLN-0007", "Seda Özdemir", "Ortak", "Etkin", False],
                ["KLN-0006", "Sibel Şahin", "Ağ lideri", "Etkin", False],
                ["KLN-0005", "Sinan Koç", "Ortak", "Kapalı", False],
                ["KLN-0004", "Zeynep Doğan", "Ortak", "Etkin", False],
            ],
        )
        self.assertEqual(
            [s["kod"] for s in veri["kullanicilar"][1]["rol_secenekleri"]], ["sahip", "muhasebe", "operasyon", "destek"]
        )
        self.assertEqual([s["kod"] for s in veri["kullanicilar"][4]["rol_secenekleri"]], ["ortak", "ag-lideri"])
        self.assertEqual(veri["kullanicilar"][1]["eposta"], MUHASEBE)
        self.assertTrue(veri["davet_edilebilir"])
        self.assertEqual(
            veri["sinir_cumlesi"], "Planınız 10 kullanıcıya izin verir. 3 kullanıcı daha davet edebilirsiniz."
        )
        for kullanici in (MUHASEBE, OPERASYON, ORTAK):
            self.ol(kullanici)
            self.assertEqual(self.hata(403, yonetim.kullanici_listesi).kod, "yetki-yok")
            self.hata(403, yonetim.kullanici_guncelle, "KLN-0002", {"rol": "sahip", "surum": "1"})
            self.davet_reddi(403, ad="A B", eposta="ab@ornek.test", rol="operasyon")

    def test_davet_edilen_kisiye_sifre_belirleme_epostasi_kuyruga_girer(self):
        # Ekran şunu yazar: "Sunucu bu kişiye davet e-postası gönderir. Kişi şifresini o e-postadan belirler."
        # Kaynak: ön yüzün sözleşme notu, 7. paket. Daveti Frappe'nin karşılama e-postası gönderir.
        adres = "davetli.kisi@ornek.test"
        once = frappe.db.count("Email Queue Recipient", {"recipient": adres})
        # Sitede giden posta hesabı yoksa Frappe daveti sessizce atlar. Kapalı posta ayarı kuyruğu hesapsız da yazar.
        # Frappe bulduğu hesabı istek boyunca saklar. Kapalı hesap öteki testlere kalmasın.
        frappe.local.outgoing_email_account = {}
        self.addCleanup(setattr, frappe.local, "outgoing_email_account", {})
        with patch.dict(frappe.conf, {"mute_emails": 1}):
            veri = self.davet(ad="Davetli Kişi", eposta=adres, rol="operasyon")
        self.assertEqual(veri["durum"], "bekliyor")
        frappe.set_user("Administrator")
        self.assertEqual(frappe.db.count("Email Queue Recipient", {"recipient": adres}), once + 1)
        kuyruk = frappe.db.get_value("Email Queue Recipient", {"recipient": adres}, "parent")
        ileti = frappe.db.get_value("Email Queue", kuyruk, "message")
        # E-posta parola sayfasına götürür. Şifreyi Frappe'nin ucu kaydeder, bu uygulama saklamaz.
        # Anahtar `#` işaretinden sonradır (`crm/eposta_kabugu.py`). tradehub_core içindeki kopyada `?` işaretinden sonradır.
        self.assertRegex(ileti.replace("=\r\n", "").replace("=\n", ""), r"update-password(\?proje=\w+)?[?#]key=")
        self.assertTrue(frappe.db.get_value("User", adres, "reset_password_key"))

    def test_rolu_degistirir_hesabi_kapatir_ve_acar_eski_surumu_ve_uygunsuz_rolu_reddeder(self):
        guncelle = yonetim.kullanici_guncelle
        eski = self.kullanici("KLN-0002")["surum"]
        rol = self.degistir("KLN-0002", rol="operasyon")
        self.assertEqual([rol["rol"], rol["rol_adi"]], ["operasyon", "Operasyon"])
        self.assertEqual(self.hata(409, guncelle, "KLN-0002", {"rol": "sahip", "surum": eski}).kod, "surum-eski")
        uygunsuz = self.hata(400, guncelle, "KLN-0007", {"rol": "sahip", "surum": "1"})
        self.assertEqual([uygunsuz.kod, uygunsuz.mesaj], ["rol-gecersiz", "Bu kullanıcıya bu rol verilemez."])
        kapatma = self.degistir("KLN-0007", durum="kapali")
        self.assertEqual([kapatma["durum"], kapatma["durum_adi"]], ["kapali", "Kapalı"])
        frappe.set_user("Administrator")
        self.assertEqual(frappe.db.get_value("User", ORTAK, "enabled"), 0)
        frappe.set_user(SAHIP)
        acma = guncelle(self.b, "KLN-0007", {"durum": "etkin", "surum": kapatma["surum"]})
        self.assertEqual(acma["durum_adi"], "Etkin")
        frappe.set_user("Administrator")
        self.assertEqual(frappe.db.get_value("User", ORTAK, "enabled"), 1)
        frappe.set_user(SAHIP)
        self.hata(404, guncelle, "KLN-9999", {"durum": "kapali", "surum": "1"})
        self.assertEqual(self.hata(400, guncelle, "KLN-0003", {"surum": "1"}).kod, "alan-eksik")
        self.assertEqual(
            self.hata(400, guncelle, "KLN-0003", {"durum": "silindi", "surum": "1"}).kod, "durum-gecersiz"
        )
        # Rolü değişen kullanıcı yeni rolüyle çalışır.
        self.ol(MUHASEBE)
        self.assertEqual(self.b.rol, "operasyon")

    def test_son_sahibin_rolunu_degistirmez_ve_hesabini_kapatmaz(self):
        surum = self.kullanici("KLN-0001")["surum"]
        rol = self.hata(409, yonetim.kullanici_guncelle, "KLN-0001", {"rol": "muhasebe", "surum": surum})
        self.assertEqual(
            [rol.kod, rol.mesaj],
            ["son-sahip", "Projede en az bir etkin sahip kalmalı. Önce başka bir kullanıcıyı sahip yapın."],
        )
        kapatma = self.hata(409, yonetim.kullanici_guncelle, "KLN-0001", {"durum": "kapali", "surum": surum})
        self.assertEqual(kapatma.kod, "son-sahip")
        self.degistir("KLN-0002", rol="sahip")
        self.assertEqual(self.degistir("KLN-0001", rol="muhasebe")["rol_adi"], "Muhasebe")

    def test_davet_formunun_semasini_verir(self):
        sema = kayitlar.sema_getir(self.b, "kullanici-davet")["sema"]
        self.assertEqual(sema["required"], ["ad", "eposta", "rol"])
        self.assertEqual(list(sema["properties"]), ["ad", "eposta", "rol"])
        self.assertEqual(sema["properties"]["rol"]["enum"], ["sahip", "muhasebe", "operasyon", "destek"])
        self.assertEqual(
            sema["properties"]["rol"]["x-etiketler"],
            {"sahip": "Sahip", "muhasebe": "Muhasebe", "operasyon": "Operasyon", "destek": "Müşteri desteği"},
        )
        self.assertEqual(sema["properties"]["eposta"]["x-yardim"], "Davet bu adrese gider.")

    def test_sahip_kullaniciyi_davet_eder_kullanici_bekliyor_durumuyla_acilir_ve_denetime_yazilir(self):
        yanit = self.davet(ad="Deniz Yurt", eposta="Deniz@Ornek.test", rol="operasyon")
        self.assertEqual(
            self.secili(yanit, "ad", "eposta", "rol", "rol_adi", "durum", "durum_adi", "siz"),
            {
                "ad": "Deniz Yurt",
                "eposta": "deniz@ornek.test",
                "rol": "operasyon",
                "rol_adi": "Operasyon",
                "durum": "bekliyor",
                "durum_adi": "Davet bekliyor",
                "siz": False,
            },
        )
        self.assertRegex(yanit["kod"], r"^KLN-\d{4}$")
        veri = yonetim.kullanici_listesi(self.b)
        self.assertEqual(
            veri["cumle"], "Projede 9 kullanıcı var. 1 kullanıcının hesabı kapalı. 1 kullanıcı daveti bekliyor."
        )
        self.assertEqual(
            veri["sinir_cumlesi"], "Planınız 10 kullanıcıya izin verir. 2 kullanıcı daha davet edebilirsiniz."
        )
        self.assertEqual(
            denetim.denetim_listesi(self.b, "kullanici", None, None)["kayitlar"][0]["cumle"],
            "Murat Bey Deniz Yurt adlı kullanıcıyı “Operasyon” rolüyle davet etti.",
        )
        # Davet edilen kişi Frappe kullanıcısıdır ve yalnız yönetim ekibinin Frappe CRM rolünü taşır.
        frappe.set_user("Administrator")
        self.assertEqual(frappe.db.get_value("User", "deniz@ornek.test", "enabled"), 1)
        self.assertIn("Sales Manager", frappe.get_roles("deniz@ornek.test"))
        self.assertNotIn("System Manager", frappe.get_roles("deniz@ornek.test"))
        # İlk girişten sonra kullanıcı etkin görünür.
        frappe.db.set_value("User", "deniz@ornek.test", "last_login", frappe.utils.now())
        frappe.set_user(SAHIP)
        self.assertEqual(self.kullanici(yanit["kod"])["durum"], "etkin")

    def test_eksik_alani_bozuk_epostayi_tanimadigi_rolu_ve_ayni_epostayi_reddeder(self):
        self.assertEqual(
            self.davet_reddi(400, ad="Deniz Yurt", rol="operasyon").mesaj, "E-posta adresi alanını doldurun."
        )
        bozuk = self.davet_reddi(400, ad="Deniz Yurt", eposta="deniz", rol="operasyon")
        self.assertEqual(bozuk.mesaj, "E-posta adresi alanını düzeltin.")
        rol = self.davet_reddi(400, ad="Deniz Yurt", eposta="deniz@ornek.test", rol="ortak")
        self.assertEqual(rol.mesaj, "Rolü alanını düzeltin.")
        ayni = self.davet_reddi(409, ad="Başka Elif", eposta="MUHASEBE@ornek.test", rol="muhasebe")
        self.assertEqual([ayni.kod, ayni.mesaj], ["eposta-var", "Bu e-posta adresiyle bir kullanıcı zaten var."])
        self.assertEqual(len(yonetim.kullanici_listesi(self.b)["kullanicilar"]), 8)

    def test_planin_kullanici_siniri_dolunca_daveti_yalin_cumleyle_reddeder(self):
        for no in range(1, 4):
            self.davet(ad=f"Kullanıcı {no}", eposta=f"yeni{no}@ornek.test", rol="operasyon")
        dolu = yonetim.kullanici_listesi(self.b)
        self.assertFalse(dolu["davet_edilebilir"])
        self.assertEqual(
            dolu["sinir_cumlesi"], "Planınız 10 kullanıcıya izin verir. Sınır doldu. Yeni kullanıcı davet edemezsiniz."
        )
        fazla = self.davet_reddi(409, ad="Fazla Kişi", eposta="fazla@ornek.test", rol="operasyon")
        self.assertEqual(
            [fazla.kod, fazla.mesaj],
            [
                "plan-siniri",
                "Planınız 10 kullanıcıya izin verir. Sınır doldu. Önce bir hesabı kapatın ya da planınızı büyütün.",
            ],
        )
        # Kapalı hesap sınırdan sayılmaz. Hesap açılırken sınır yeniden denetlenir.
        kapali = self.kullanici("KLN-0005")
        acma = self.hata(409, yonetim.kullanici_guncelle, "KLN-0005", {"durum": "etkin", "surum": kapali["surum"]})
        self.assertEqual(acma.kod, "plan-siniri")
        self.degistir("KLN-0004", durum="kapali")
        self.assertTrue(yonetim.kullanici_listesi(self.b)["davet_edilebilir"])


class TestDenetimKaydi(EpostaTesti, YonetimTesti):
    def setUp(self):
        super().setUp()
        yerel_denetim_satirlarini_ayikla()
        self.ol(SAHIP)

    def liste(self, eylem=None, kullanici=None, sayfa=None) -> dict:
        return denetim.denetim_listesi(self.b, eylem, kullanici, sayfa)

    def test_isletme_sahibine_yeni_kaydi_once_verir_ve_kayitlari_sayfalar(self):
        veri = self.liste()
        self.assertEqual([veri["toplam"], veri["sayfa"], veri["sayfa_sayisi"]], [30, 1, 3])
        self.assertEqual(veri["cumle"], "30 kayıt bulundu. 3 sayfanın 1. sayfasındasınız.")
        self.assertEqual(len(veri["kayitlar"]), 10)
        zamanlar = [k["zaman"] for k in veri["kayitlar"]]
        self.assertEqual(sorted(zamanlar, reverse=True), zamanlar)
        self.assertEqual(
            veri["kayitlar"][0],
            {
                "kod": "DNT-0030",
                "zaman": "2026-11-17T16:40:00+03:00",
                "yapan_adi": "Kerem Polat",
                "eylem": "kayit-degisikligi",
                "eylem_adi": "Kayıt değişikliği",
                "cumle": "Kerem Polat “Gül Aydın” adlı adayı Seda Özdemir adlı sorumluya atadı.",
                "kayit_kodu": "ADY-0005",
                "kayit_adi": "Gül Aydın",
                "kayit_baglantisi": {"tur": "aday", "kod": "ADY-0005"},
                # Yalnız yapay zekâ isteğinin satırında doludur.
                "yapay_zeka": None,
                # Örnek satır eski ve yeni değer taşımaz.
                "degisiklikler": [],
            },
        )
        self.assertEqual(
            [e["kod"] for e in veri["eylemler"]],
            [
                "kayit-ekleme", "kayit-degisikligi", "birlestirme", "silme", "ice-aktarma", "disa-aktarma", "eposta",
                "dosya", "ayar", "kullanici", "odeme", "yapay-zeka",
            ],
        )
        self.assertEqual(veri["eylemler"][7], {"kod": "dosya", "ad": "Dosya ekleme ve silme"})
        self.assertEqual(
            veri["kullanicilar"],
            [
                {"kod": "personel:operasyon@ornek.test", "ad": "Kerem Polat"},
                {"kod": "personel:murat@ornek.test", "ad": "Murat Bey"},
                {"kod": "istoc-cozum-05", "ad": "Seda Özdemir"},
                {"kod": "istoc-cozum-03", "ad": "Sibel Şahin"},
                {"kod": "istoc-cozum-01", "ad": "Zeynep Doğan"},
            ],
        )
        son = self.liste(sayfa="3")
        self.assertEqual(len(son["kayitlar"]), 10)
        self.assertEqual(son["cumle"], "30 kayıt bulundu. 3 sayfanın 3. sayfasındasınız.")
        # Olmayan sayfa son sayfayı, bozuk sayfa ilk sayfayı getirir.
        self.assertEqual(self.liste(sayfa="99")["sayfa"], 3)
        self.assertEqual(self.liste(sayfa="bozuk")["sayfa"], 1)
        for kullanici in (MUHASEBE, OPERASYON, ORTAK):
            self.ol(kullanici)
            self.assertEqual(self.hata(403, denetim.denetim_listesi, None, None, None).kod, "yetki-yok")

    def test_islem_turune_ve_kullaniciya_gore_suzer(self):
        ayar = self.liste(eylem="ayar")
        self.assertEqual([k["cumle"] for k in ayar["kayitlar"]], ["Murat Bey e-posta ayarlarını değiştirdi."])
        self.assertEqual(ayar["cumle"], "1 kayıt bulundu. 1 sayfanın 1. sayfasındasınız.")
        sibel = self.liste(kullanici="istoc-cozum-03")
        self.assertEqual(sibel["toplam"], 2)
        self.assertTrue(all(k["yapan_adi"] == "Sibel Şahin" for k in sibel["kayitlar"]))
        self.assertEqual(self.liste(kullanici="personel:murat@ornek.test")["toplam"], 1)
        self.assertEqual(self.liste(kullanici="taninmayan")["toplam"], 0)
        bos = self.liste(eylem="odeme")
        self.assertEqual([bos["toplam"], bos["cumle"], bos["sayfa_sayisi"]], [0, "Bu süzgece uyan kayıt yok.", 1])
        self.assertEqual(self.hata(400, denetim.denetim_listesi, "yok", None, None).kod, "eylem-gecersiz")

    def test_denetim_satiri_degistirilemez_ve_silinemez(self):
        frappe.set_user("Administrator")
        belge = frappe.get_doc("SP CRM Denetim", "DNT-0001")
        belge.cumle = "Değişti."
        self.assertRaises(frappe.ValidationError, belge.save)
        self.assertRaises(frappe.ValidationError, frappe.delete_doc, "SP CRM Denetim", "DNT-0001")
        frappe.clear_messages()

    def test_her_yazma_islemini_kim_yaptiysa_onun_adiyla_kaydeder(self):
        self.ol(ORTAK)
        kayitlar.aday_ekle(self.b, {"alanlar": {"ad": "Zeki Demir", "kurum_adi": "Demir Nalbur", "kaynak": "fuar", "eposta": "zeki@demir.test"}})
        kayitlar.aday_guncelle(self.b, "ADY-0001", {"durum": "gorusuluyor", "surum": self.surum("ADY-0001")})
        firsat = kayitlar.firsat_getir(self.b, "FRS-0002")["firsat"]
        kayitlar.firsat_guncelle(self.b, "FRS-0002", {"asama": "teklif", "surum": firsat["surum"]})
        kurum = kayitlar.kurum_getir(self.b, "KRM-0002")["kurum"]
        kayitlar.kurum_guncelle(self.b, "KRM-0002", {"ust_kurum_kodu": "KRM-0001", "surum": kurum["surum"]})
        surum = teklif.teklif_getir(self.b, "TKL-0001")["surum"]
        teklif.teklif_guncelle(self.b, "TKL-0001", {"durum": "kabul", "surum": surum})
        ek = self.ekle("aday", "ADY-0002", "liste.pdf")
        ekler.ek_sil(self.b, ek["kod"])
        aktarim.disa_aktar(self.b, "kisi")
        aktarim.ice_aktar(self.b, {"csv": "Ad;Kurum;E-posta\r\nDeniz Aktaş;Aktaş Züccaciye;deniz@aktas.test\r\n", "kaynak": "fuar"})
        eposta.gonder(self.b, tanitim("ADY-0001"), "denetim-1")
        self.ol(SAHIP)
        ozel_alan.ozel_alan_ekle(self.b, {"alanlar": {"etiket": "Bölge", "tur": "metin"}})
        kullanicilar = {k["kod"]: k for k in yonetim.kullanici_listesi(self.b)["kullanicilar"]}
        yonetim.kullanici_guncelle(self.b, "KLN-0002", {"rol": "operasyon", "surum": kullanicilar["KLN-0002"]["surum"]})
        yonetim.kullanici_guncelle(self.b, "KLN-0007", {"durum": "kapali", "surum": kullanicilar["KLN-0007"]["surum"]})
        mukerrer.birlestir(self.b, {"kayit_turu": "kurum", "kaynak_kodu": "KRM-0009", "hedef_kodu": "KRM-0005"})
        veri = self.liste()
        self.assertEqual(veri["toplam"], 44)
        ikinci = self.liste(sayfa="2")["kayitlar"]
        yeni = [*reversed(ikinci[:4]), *reversed(veri["kayitlar"])]
        self.assertEqual(
            [[k["eylem"], k["cumle"]] for k in yeni],
            [
                ["kayit-ekleme", "Seda Özdemir “Zeki Demir” adlı aday kaydını ekledi."],
                ["kayit-degisikligi", "Seda Özdemir “Ayşe Korkmaz” adlı adayın durumunu “Görüşülüyor” yaptı."],
                [
                    "kayit-degisikligi",
                    "Seda Özdemir “Demirtaş Lojistik başlangıç paketi” adlı fırsatı “Teklif” aşamasına taşıdı.",
                ],
                ["kayit-degisikligi", "Seda Özdemir “Demirtaş Lojistik” adlı kurumun üst kurumunu değiştirdi."],
                ["kayit-degisikligi", "Seda Özdemir TKL-0001 numaralı teklifin durumunu “Kabul edildi” yaptı."],
                ["dosya", "Seda Özdemir “Mehmet Öztürk” kaydına “liste.pdf” dosyasını ekledi."],
                ["dosya", "Seda Özdemir “Mehmet Öztürk” kaydından “liste.pdf” dosyasını sildi."],
                ["disa-aktarma", "Seda Özdemir kişi listesini dışa aktardı."],
                ["ice-aktarma", "Seda Özdemir dosyadan 1 aday ekledi."],
                ["eposta", "Seda Özdemir “Ayşe Korkmaz” kaydına gidecek e-postayı gönderim sırasına aldı."],
                ["ayar", "Murat Bey “Bölge” adlı özel alanı ekledi."],
                ["kullanici", "Murat Bey Elif Aksoy adlı kullanıcının rolünü “Operasyon” yaptı."],
                ["kullanici", "Murat Bey Seda Özdemir adlı kullanıcının hesabını kapattı."],
                ["birlestirme", "Murat Bey iki kurum kaydını “Ege Ambalaj” adlı kayıtta birleştirdi. Silinen kaydın kodu KRM-0009."],
            ],
        )
        self.assertEqual(veri["kayitlar"][0]["kayit_kodu"], "KRM-0005")
        self.assertEqual(veri["kayitlar"][0]["zaman"], "2026-11-18T10:00:00+03:00")

    def test_gorev_not_gorusme_ve_donusum_de_denetime_yazilir(self):
        self.ol(ORTAK)
        gorev = {
            "kayit_turu": "aday",
            "kayit_kodu": "ADY-0007",
            "alanlar": {"baslik": "Kataloğu gönderin.", "bitis_tarihi": "2026-11-19"},
        }
        yeni = kayitlar.gorev_ekle(self.b, gorev)
        kayitlar.gorev_guncelle(self.b, yeni["kod"], {"durum": "tamamlandi", "surum": yeni["surum"]})
        kayitlar.not_ekle(self.b, {"kayit_turu": "aday", "kayit_kodu": "ADY-0001", "metin": "Deneme notu."})
        gorusme = {"kayit_turu": "aday", "kayit_kodu": "ADY-0001", "alanlar": {"tur": "arama", "ozet": "Aradım."}}
        kayitlar.gorusme_ekle(self.b, gorusme)
        donusum = {"surum": self.surum("ADY-0003"), "alanlar": {"firsat_adi": "Şahin paketi", "tutar": 1000}}
        kayitlar.aday_donustur(self.b, "ADY-0003", donusum)
        alanlar = {"para_birimi": "TRY", "kalemler": [{"urun_kodu": "URN-0001", "miktar": 1}]}
        yeni_teklif = teklif.teklif_ekle(self.b, {"firsat_kodu": "FRS-0001", "alanlar": alanlar})["kod"]
        self.ol(SAHIP)
        son = [[k["eylem"], k["cumle"], k["kayit_kodu"]] for k in self.liste()["kayitlar"][:6]]
        self.assertEqual(
            list(reversed(son)),
            [
                ["kayit-degisikligi", "Seda Özdemir “Nur Güneş” kaydına görev ekledi.", "ADY-0007"],
                ["kayit-degisikligi", "Seda Özdemir “Kataloğu gönderin.” görevini tamamladı.", "ADY-0007"],
                ["kayit-degisikligi", "Seda Özdemir “Ayşe Korkmaz” kaydına not yazdı.", "ADY-0001"],
                ["kayit-degisikligi", "Seda Özdemir “Ayşe Korkmaz” kaydına görüşme yazdı.", "ADY-0001"],
                ["kayit-degisikligi", "Seda Özdemir “Fatma Şahin” adlı adayı fırsata dönüştürdü.", "ADY-0003"],
                ["kayit-ekleme", f"Seda Özdemir {yeni_teklif} numaralı teklifi hazırladı.", yeni_teklif],
            ],
        )

    def test_reddedilen_istek_denetime_yazilmaz(self):
        once = self.liste()["toplam"]
        self.ol(MUHASEBE)
        self.hata(403, kayitlar.not_ekle, {"kayit_turu": "aday", "kayit_kodu": "ADY-0001", "metin": "Not."})
        self.ol(ORTAK)
        self.hata(409, kayitlar.aday_guncelle, "ADY-0001", {"durum": "kayip", "surum": "eski"})
        self.ol(SAHIP)
        self.assertEqual(self.liste()["toplam"], once)


class TestAbonelik(YonetimTesti):
    ODEME = {"odeme_tarihi": "2026-11-17", "tutar": 4500, "dekont_no": "2026-11-0107"}

    def setUp(self):
        super().setUp()
        self.ol(SAHIP)

    def bildir(self, **alanlar) -> dict:
        return abonelik.odeme_bildir(self.b, {"alanlar": {**self.ODEME, **alanlar}})

    def bildirim_reddi(self, durum: int, alanlar: dict) -> ApiHatasi:
        return self.hata(durum, abonelik.odeme_bildir, {"alanlar": alanlar})

    def karar(self, kod: str, karar: str, surum: str | None = None) -> dict:
        if surum is None:
            surum = next(o for o in abonelik.abonelik_getir(self.b)["odemeler"] if o["kod"] == kod)["surum"]
        return abonelik.odeme_karari(self.b, kod, {"karar": karar, "surum": surum})

    def test_plani_durumu_ve_odeme_gecmisini_cumleleriyle_verir(self):
        veri = abonelik.abonelik_getir(self.b)
        beklenen = {
            "plan_adi": "Ekip",
            "kullanici_siniri": 10,
            "donem": "aylik",
            "donem_adi": "Aylık",
            "donem_tutari": 4500,
            "durum": "etkin",
            "durum_adi": "Etkin",
            "bitis_tarihi": "2026-11-30",
            "bildirebilir": True,
        }
        self.assertEqual(self.secili(veri, *beklenen), beklenen)
        self.assertEqual(
            veri["cumleler"],
            [
                "Planınız Ekip planıdır. Bu plan en çok 10 kullanıcıya izin verir.",
                "Şu an 7 etkin kullanıcınız var.",
                "Aboneliğiniz etkin. Abonelik 30 Kasım 2026 Pazartesi günü biter.",
                "Ödeme aylık yapılır. Bir dönemin tutarı 4.500 ₺ olur.",
            ],
        )
        self.assertEqual(len(veri["odemeler"]), 1)
        ilk = veri["odemeler"][0]
        self.assertEqual(
            self.secili(ilk, "kod", "durum", "durum_adi", "cumle", "karar_cumlesi", "karar_verilebilir", "aciklama"),
            {
                "kod": "ODM-0001",
                "durum": "onaylandi",
                "durum_adi": "Onaylandı",
                "cumle": "Murat Bey 28 Ekim 2026 Çarşamba günü 4.500 ₺ ödediğini bildirdi. "
                "Dekont numarası 2026-10-0042.",
                "karar_cumlesi": "Elif Aksoy ödemeyi 29 Ekim 2026 Perşembe günü onayladı.",
                "karar_verilebilir": False,
                "aciklama": None,
            },
        )
        self.assertEqual([ilk["odeme_tarihi"], ilk["tutar"], ilk["dekont_no"]], ["2026-10-28", 4500, "2026-10-0042"])

    def test_muhasebe_gorur_ama_bildiremez_operasyon_ve_ortak_goremez(self):
        self.ol(MUHASEBE)
        self.assertFalse(abonelik.abonelik_getir(self.b)["bildirebilir"])
        self.assertEqual(self.bildirim_reddi(403, self.ODEME).kod, "yetki-yok")
        for kullanici in (OPERASYON, ORTAK, LIDER):
            self.ol(kullanici)
            self.assertEqual(self.hata(403, abonelik.abonelik_getir).kod, "yetki-yok")
            self.bildirim_reddi(403, self.ODEME)
            self.hata(403, abonelik.odeme_karari, "ODM-0001", {"karar": "onayla", "surum": "1"})

    def test_sahip_odemeyi_bildirir_bildirim_onay_bekler_eksik_ve_yanlis_bildirimi_reddeder(self):
        eksik = self.bildirim_reddi(400, {"odeme_tarihi": "2026-11-17", "tutar": 4500})
        self.assertEqual(eksik.mesaj, "Dekont numarası alanını doldurun.")
        ileri = self.bildirim_reddi(400, {**self.ODEME, "odeme_tarihi": "2026-11-19"})
        self.assertEqual([ileri.kod, ileri.mesaj], ["tarih-ileride", "Ödeme günü bugünden sonra olamaz."])
        self.bildirim_reddi(400, {**self.ODEME, "tutar": 0})
        yanit = self.bildir(aciklama="Kasım dönemi.")
        ilk = yanit["odemeler"][0]
        self.assertEqual(
            self.secili(ilk, "kod", "durum", "durum_adi", "aciklama", "cumle", "karar_cumlesi", "karar_verilebilir"),
            {
                "kod": "ODM-0002",
                "durum": "onay-bekliyor",
                "durum_adi": "Onay bekliyor",
                "aciklama": "Kasım dönemi.",
                "cumle": "Murat Bey 17 Kasım 2026 Salı günü 4.500 ₺ ödediğini bildirdi. "
                "Dekont numarası 2026-11-0107.",
                "karar_cumlesi": None,
                "karar_verilebilir": True,
            },
        )
        self.assertEqual(yanit["cumleler"][-1], "1 ödeme bildirimi onay bekliyor.")
        # Bitiş günü bildirimle değişmez. Yalnız onay uzatır.
        self.assertEqual(yanit["bitis_tarihi"], "2026-11-30")
        ayni = self.bildirim_reddi(409, self.ODEME)
        self.assertEqual([ayni.kod, ayni.mesaj], ["dekont-var", "Bu dekont numarasıyla bir bildirim zaten var."])

    def test_muhasebe_onaylayinca_bitis_gunu_bir_donem_uzar_ve_karar_degismez(self):
        self.bildir()
        self.ol(MUHASEBE)
        once = abonelik.abonelik_getir(self.b)["odemeler"][0]
        self.assertTrue(once["karar_verilebilir"])
        karar = abonelik.odeme_karari
        self.assertEqual(self.hata(409, karar, "ODM-0002", {"karar": "onayla", "surum": "eski"}).kod, "surum-eski")
        self.assertEqual(
            self.hata(400, karar, "ODM-0002", {"karar": "belki", "surum": once["surum"]}).kod, "karar-gecersiz"
        )
        onay = self.karar("ODM-0002", "onayla", once["surum"])
        self.assertEqual([onay["durum"], onay["bitis_tarihi"]], ["etkin", "2026-12-30"])
        self.assertEqual(onay["cumleler"][2], "Aboneliğiniz etkin. Abonelik 30 Aralık 2026 Çarşamba günü biter.")
        ilk = onay["odemeler"][0]
        self.assertEqual(
            [ilk["durum"], ilk["karar_cumlesi"], ilk["karar_verilebilir"]],
            ["onaylandi", "Elif Aksoy ödemeyi 18 Kasım 2026 Çarşamba günü onayladı.", False],
        )
        yeniden = self.hata(409, karar, "ODM-0002", {"karar": "reddet", "surum": ilk["surum"]})
        self.assertEqual([yeniden.kod, yeniden.mesaj], ["karar-verildi", "Bu ödeme için daha önce karar verildi."])
        self.hata(404, karar, "ODM-9999", {"karar": "onayla", "surum": "1"})

    def test_sahip_reddedince_bitis_gunu_degismez_ve_islem_denetim_kaydina_yazilir(self):
        self.bildir()
        red = self.karar("ODM-0002", "reddet")
        self.assertEqual(red["bitis_tarihi"], "2026-11-30")
        ilk = red["odemeler"][0]
        self.assertEqual(
            [ilk["durum"], ilk["durum_adi"], ilk["karar_cumlesi"]],
            ["reddedildi", "Reddedildi", "Murat Bey ödemeyi 18 Kasım 2026 Çarşamba günü reddetti."],
        )
        # Reddedilen dekont yeniden bildirilebilir.
        self.assertEqual(self.bildir()["odemeler"][0]["kod"], "ODM-0003")
        kayit = denetim.denetim_listesi(self.b, "odeme", None, None)
        self.assertEqual(
            [k["cumle"] for k in kayit["kayitlar"]],
            [
                "Murat Bey 4.500 ₺ tutarında ödeme bildirdi.",
                "Murat Bey ODM-0002 numaralı ödemeyi reddetti.",
                "Murat Bey 4.500 ₺ tutarında ödeme bildirdi.",
            ],
        )

    def test_suresi_dolan_abonelikte_yeni_donem_bugunden_baslar(self):
        frappe.set_user("Administrator")
        plan = frappe.get_doc("SP CRM Abonelik", "istoc")
        plan.update({"bitis_tarihi": "2026-10-31", "durum": "odeme-bekliyor", "donem": "yillik"})
        plan.save()
        self.ol(SAHIP)
        once = abonelik.abonelik_getir(self.b)
        self.assertEqual(
            once["cumleler"][2], "Aboneliğinizin süresi 31 Ekim 2026 Cumartesi günü doldu. Ödemenizi bekliyoruz."
        )
        self.assertEqual(once["cumleler"][3], "Ödeme yıllık yapılır. Bir dönemin tutarı 4.500 ₺ olur.")
        self.bildir()
        self.assertEqual(self.karar("ODM-0002", "onayla")["bitis_tarihi"], "2027-11-18")
        self.assertEqual(abonelik.ay_ekle("2026-01-31", 1), "2026-02-28")
        self.assertEqual(abonelik.ay_ekle("2026-12-15", 1), "2027-01-15")


class TestIzinler(YonetimTesti):
    HEPSI = {
        "kayit_yazabilir": True,
        "firsat_yazabilir": True,
        "satis_raporu_gorebilir": True,
        "hakedis_gorebilir": True,
        "ice_aktarabilir": True,
        "kayit_silebilir": True,
        "kendi_kaydini_silebilir": True,
        "silinenleri_gorebilir": True,
        "kayit_birlestirebilir": True,
        "teklif_durumu_degistirebilir": True,
        "odeme_onaylayabilir": True,
        "ayar_yonetebilir": True,
        "hazir_yanit_yonetebilir": True,
        "sorumlu_atayabilir": True,
        "urun_yonetebilir": True,
        "kural_yonetebilir": True,
    }
    ORTAK_IZINLERI = {
        **HEPSI,
        "kayit_silebilir": False,
        "silinenleri_gorebilir": False,
        "odeme_onaylayabilir": False,
        "ayar_yonetebilir": False,
        "hazir_yanit_yonetebilir": False,
        "sorumlu_atayabilir": False,
        "urun_yonetebilir": False,
        "kural_yonetebilir": False,
    }
    TABLO = {
        SAHIP: HEPSI,
        MUHASEBE: {
            "kayit_yazabilir": False,
            "firsat_yazabilir": False,
            "satis_raporu_gorebilir": True,
            "hakedis_gorebilir": True,
            "ice_aktarabilir": False,
            "kayit_silebilir": False,
            "kendi_kaydini_silebilir": False,
            "silinenleri_gorebilir": False,
            "kayit_birlestirebilir": False,
            "teklif_durumu_degistirebilir": True,
            "odeme_onaylayabilir": True,
            "ayar_yonetebilir": False,
            "hazir_yanit_yonetebilir": False,
            "sorumlu_atayabilir": False,
            "urun_yonetebilir": False,
            "kural_yonetebilir": False,
        },
        OPERASYON: {
            **HEPSI,
            "kayit_birlestirebilir": False,
            "odeme_onaylayabilir": False,
            "ayar_yonetebilir": False,
        },
        "destek@ornek.test": {
            **dict.fromkeys(HEPSI, False),
            "kayit_yazabilir": True,
            "hazir_yanit_yonetebilir": True,
        },
        LIDER: ORTAK_IZINLERI,
        ORTAK: ORTAK_IZINLERI,
    }

    def test_her_rolun_izinlerini_gercek_yonlendiriciden_verir(self):
        for kullanici, beklenen in self.TABLO.items():
            frappe.set_user(kullanici)
            durum, govde, _ = sinama.cagir("GET", "crm/izinler")
            self.assertEqual([durum, govde], [200, {**beklenen, "silme_kurulu": True}], kullanici)
        frappe.set_user("Guest")
        durum, govde, _ = sinama.cagir("GET", "crm/izinler")
        self.assertEqual([durum, govde["kod"]], [401, "oturum-yok"])

    def test_silme_tablosu_yoksa_ekran_nedenini_bilir(self):
        """Rolü silemeyen kullanıcı ile kurulumu bitmemiş site ekranda ayrılır."""
        silme_izinleri = ("kayit_silebilir", "kendi_kaydini_silebilir", "silinenleri_gorebilir")
        with patch.object(silme_deposu, "hazir", return_value=False):
            for kullanici, beklenen in self.TABLO.items():
                frappe.set_user(kullanici)
                _, govde, _ = sinama.cagir("GET", "crm/izinler")
                self.assertEqual(govde, {**beklenen, **dict.fromkeys(silme_izinleri, False), "silme_kurulu": False}, kullanici)

    def test_izin_yazma_ucunun_karariyla_aynidir(self):
        # Ekranın gösterdiği düğme ile sunucunun kararı birbirini tutar.
        esler = {
            "kayit_yazabilir": ("kayit", "ek", "destek"),
            "firsat_yazabilir": ("teklif-ekle",),
            "ice_aktarabilir": ("ice-aktar",),
            # `kayit_silebilir` kayda göre karar verir. Kapsamı `test_silme.py` dosyasındadır.
            "kendi_kaydini_silebilir": ("kendi-sil", "ek-sil"),
            "kayit_birlestirebilir": ("birlestir",),
            "teklif_durumu_degistirebilir": ("teklif-durumu",),
        }
        for kullanici in self.TABLO:
            self.ol(kullanici)
            for izin, isler in esler.items():
                for is_ in isler:
                    try:
                        yetki.yazma_izni(self.b, is_)
                        serbest = True
                    except ApiHatasi:
                        serbest = False
                    self.assertEqual(serbest, yetki.izinler(self.b)[izin], f"{kullanici} {is_}")

    def test_muhasebe_teklif_hazirlayamaz_ama_teklifin_durumunu_degistirir(self):
        self.ol(MUHASEBE)
        alanlar = {"para_birimi": "TRY", "kalemler": [{"urun_kodu": "URN-0001", "miktar": 1}]}
        govde = {"firsat_kodu": "FRS-0002", "alanlar": alanlar}
        self.assertEqual(self.hata(403, teklif.teklif_ekle, govde).kod, "salt-okur")
        surum = teklif.teklif_getir(self.b, "TKL-0001")["surum"]
        guncel = teklif.teklif_guncelle(self.b, "TKL-0001", {"durum": "kabul", "surum": surum})
        self.assertEqual(guncel["durum"], "kabul")

    def test_operasyon_birlestiremez_ortak_birlestirir(self):
        self.ol(OPERASYON)
        govde = {"kayit_turu": "kisi", "kaynak_kodu": "KSI-0002", "hedef_kodu": "KSI-0001"}
        self.assertEqual(self.hata(403, mukerrer.birlestir, govde).kod, "silemez")
        self.ol(ORTAK)
        self.assertTrue(yetki.izinler(self.b)["kayit_birlestirebilir"])


class TestListeGorunumleri(YonetimTesti):
    """Kaynak: `crmListeGorunumu.test.ts`."""

    def test_adaylari_duruma_kisileri_kuruma_kurumlari_sehre_gore_gruplar(self):
        aday = gorunum.gruplar(self.b, "aday")
        self.assertEqual(aday["toplam"], 7)
        self.assertEqual(
            [[g["kod"], g["ad"], g["sayi"]] for g in aday["gruplar"]],
            [
                ["arama", "Arama", 2],
                ["ilgi", "İlgi", 3],
                ["tanisma", "Kurulum", 1],
                ["abonelik", "Abonelik", 0],
                ["firsat", "Fırsat", 0],
                ["kapali", "Kapalı", 1],
            ],
        )
        self.assertEqual(aday["gruplar"][2]["kayit_kodlari"], ["ADY-0003"])
        self.assertEqual(aday["gruplar"][1]["kayit_kodlari"], ["ADY-0002", "ADY-0004", "ADY-0007"])
        kisi = gorunum.gruplar(self.b, "kisi")
        self.assertEqual(
            [[g["ad"], g["sayi"]] for g in kisi["gruplar"]],
            [["Akın Mobilya", 2], ["Demirtaş Lojistik", 1], ["Poyraz Gıda", 1], ["Yıldız Tekstil", 1], ["Kurumu olmayanlar", 1]],
        )
        self.assertEqual([kisi["gruplar"][0]["kod"], kisi["gruplar"][-1]["kod"]], ["KRM-0001", "kurumsuz"])
        self.assertEqual(kisi["toplam"], 6)
        kurum = gorunum.gruplar(self.b, "kurum")
        self.assertEqual(
            [[g["kod"], g["ad"], g["sayi"]] for g in kurum["gruplar"]],
            [["Bursa", "Bursa", 1], ["Denizli", "Denizli", 1], ["İstanbul", "İstanbul", 1], ["İzmir", "İzmir", 1]],
        )
        self.ol(SAHIP)
        self.assertEqual(gorunum.gruplar(self.b, "aday")["toplam"], 12)
        for liste in ("firsat", None, ""):
            hata = self.hata(400, gorunum.gruplar, liste)
            self.assertEqual([hata.kod, hata.mesaj], ["liste-gecersiz", "Liste listedeki değerlerden biri olmalı."])

    def test_aday_hunisinde_sayilari_ve_gecis_oranlarini_verir(self):
        huni = gorunum.aday_hunisi(self.b)
        self.assertEqual(
            [[a["kod"], a["ad"], a["ulasan_sayisi"], a["gecis_orani"]] for a in huni["adimlar"]],
            [
                ["aday", "Aday", 7, None],
                ["gorusuldu", "Görüşüldü", 5, 0.7143],
                ["ilgileniyor", "İlgileniyor", 1, 0.2],
                ["tanisma", "Yayında", 0, 0],
                ["ucretli", "Ücretli", 0, None],
            ],
        )
        self.assertEqual([huni["kayip_sayisi"], huni["donusum_orani"]], [1, 0])
        govde = {"alanlar": {"firsat_adi": "Şahin paket", "tutar": 1000}, "surum": self.surum("ADY-0003")}
        kayitlar.aday_donustur(self.b, "ADY-0003", govde)
        sonra = gorunum.aday_hunisi(self.b)
        # Fırsata dönüşen aday ilgilenen adaydır. Kurulum ve ödeme ayrı durumlardır.
        self.assertEqual([a["ulasan_sayisi"] for a in sonra["adimlar"]], [7, 5, 1, 0, 0])
        self.assertEqual(sonra["donusum_orani"], 0.1429)

    def test_adaylari_kaynak_ve_duruma_kurumlari_sektor_ve_sehre_gore_sayar(self):
        aday = gorunum.sayim(self.b, "aday")
        self.assertEqual([aday["satir_basligi"], aday["sutun_basligi"], aday["toplam"]], ["Kaynak", "Durum", 7])
        self.assertEqual(
            aday["sutunlar"],
            [
                {"kod": "arama", "ad": "Arama"},
                {"kod": "ilgi", "ad": "İlgi"},
                {"kod": "tanisma", "ad": "Kurulum"},
                {"kod": "abonelik", "ad": "Abonelik"},
                {"kod": "firsat", "ad": "Fırsat"},
                {"kod": "kapali", "ad": "Kapalı"},
            ],
        )
        self.assertEqual(
            [[s["ad"], [h["sayi"] for h in s["hucreler"]], s["toplam"]] for s in aday["satirlar"]],
            [
                ["Web formu", [2, 0, 0, 0, 0, 0], 2],
                ["Tavsiye", [0, 1, 0, 0, 0, 1], 2],
                ["Fuar", [0, 1, 1, 0, 0, 0], 2],
                ["Telefon", [0, 1, 0, 0, 0, 0], 1],
                ["Diğer", [0, 0, 0, 0, 0, 0], 0],
            ],
        )
        self.assertEqual(aday["satirlar"][0]["hucreler"][0], {"sutun": "arama", "sayi": 2})
        self.assertEqual([h["sayi"] for h in aday["sutun_toplamlari"]], [2, 3, 1, 0, 0, 1])
        kurum = gorunum.sayim(self.b, "kurum")
        self.assertEqual([kurum["satir_basligi"], kurum["sutun_basligi"], kurum["toplam"]], ["Sektör", "Şehir", 4])
        self.assertEqual(next(s for s in kurum["satirlar"] if s["ad"] == "Mobilya")["toplam"], 1)
        self.assertEqual([s["ad"] for s in kurum["sutunlar"]], ["Bursa", "Denizli", "İstanbul", "İzmir"])
        # Kişi listesi artık sayılır. Tanınmayan liste 400 döner.
        for liste in ("firsat", None):
            self.assertEqual(self.hata(400, gorunum.sayim, liste).kod, "liste-gecersiz")

    def test_aday_takvimi_yalniz_aday_gorevlerini_gosterir(self):
        hepsi = gorunum.takvim(self.b, "2026-11", None)
        aday = gorunum.takvim(self.b, "2026-11", "aday")
        turler = [o["kayit_turu"] for g in aday["gunler"] for o in g["olaylar"]]
        self.assertEqual([len(turler), set(turler), aday["olay_sayisi"]], [5, {"aday"}, 5])
        self.assertGreater(hepsi["olay_sayisi"], 5)
        # Kapanış günü yalnız fırsat takviminde ve ortak takvimde görünür.
        firsat = gorunum.takvim(self.b, "2026-11", "firsat")
        olay_turleri = {o["tur"] for g in firsat["gunler"] for o in g["olaylar"]}
        self.assertEqual(olay_turleri, {"gorev", "kapanis"})
        self.assertEqual({o["tur"] for g in hepsi["gunler"] for o in g["olaylar"]}, {"gorev", "kapanis"})
        self.assertEqual(gorunum.takvim(self.b, "2026-11", "kisi")["olay_sayisi"], 0)
        hata = self.hata(400, gorunum.takvim, "2026-11", "gorev")
        self.assertEqual(
            [hata.kod, hata.mesaj], ["tur-gecersiz", "Kayıt türü aday, firsat, kisi, kurum ya da talep olmalı."]
        )
        self.assertEqual(self.hata(400, gorunum.takvim, "2026-13", None).kod, "ay-gecersiz")
