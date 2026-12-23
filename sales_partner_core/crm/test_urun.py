"""Ürün kataloğunun testleri.

Kabul cümlesi: İşletme sahibi ve operasyon ekibi ürün kataloğunu yönetir. Ürünün özellikleri
teklifin kalemine ve teklif belgesine taşınır. Ürün sonradan değişirse kayıtlı teklif değişmez.

Beklenen değerler ön yüzün örnek API testlerinden alındı. Kaynak: sales-partner-web deposundaki
`src/baglanti/api/mock/crmUrun.test.ts` dosyası. İstekler gerçek yönlendiriciden geçer.
Katalog projeye aittir. Üç Segika paketi ikinci projededir. Bu yüzden testler ikinci projenin kullanıcılarıyla çalışır.
İkinci projenin örnek fırsatı `FRS-5001` kodludur. Örnek API'de proje alan adından gelir. Sunucuda oturumdan gelir.
Örnek API sürümü 1, 2, 3 diye sayar. Sunucuda sürüm kaydın değişme zamanıdır. Testler sürümün değiştiğine bakar.
"""

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, OPERASYON, ORTAK, SAHIP, CrmTesti

OTOMASYON = [
    "SGK araçları",
    "SGK sağlık raporu otomatik onaylama",
    "SGK iş kazası takibi",
    "İŞKUR işgücü çizelgesi otomatik bildirimi",
    "MYK takip ve analizi",
    "Entegrasyon",
    "İK araçları",
    "Otomatik Emniyet ve Jandarma kimlik bildirimi",
    "Toplu işlem",
]
FIRSAT = "FRS-5001"
YONETEMEZ = [403, "urun-yonetemez", "Ürünleri yalnız işletme sahibi ve operasyon ekibi değiştirebilir."]


class UrunTesti(CrmTesti):
    def setUp(self):
        super().setUp()
        # İkinci projenin beş rolü. Örnek veride yalnız sahip ve ortak vardır. Öteki roller test süresince açılır.
        self.ekip = sinama.ikinci_proje_ekibini_kur()
        self.kullanici = self.ekip["sahip"]

    def istek(self, yontem: str, yol: str, govde=None):
        frappe.set_user(self.kullanici)
        durum, yanit, _ = sinama.cagir(yontem, yol, govde)
        return durum, yanit

    def liste(self) -> dict:
        durum, yanit = self.istek("GET", "crm/urunler")
        self.assertEqual(durum, 200)
        return yanit

    def ekle(self, alanlar: dict):
        return self.istek("POST", "crm/urunler", {"alanlar": alanlar})

    def guncelle(self, kod: str, govde: dict):
        return self.istek("PATCH", f"crm/urunler/{kod}", govde)

    def urun(self, kod: str) -> dict:
        return next(u for u in self.liste()["urunler"] if u["kod"] == kod)

    def hata(self, yanit: tuple) -> list:
        durum, govde = yanit
        return [durum, govde["kod"], govde["mesaj"]]


class TestUrunKatalogu(UrunTesti):
    def test_uc_segika_paketini_ozellikleriyle_verir(self):
        self.kullanici = self.ekip["ortak"]
        veri = self.liste()
        self.assertEqual(veri["cumle"], "Katalogda 3 ürün açık.")
        paketler = [u for u in veri["urunler"] if u["ozellikler"]]
        self.assertEqual(
            [[u["ad"], len(u["ozellikler"])] for u in paketler],
            [["Teşvik", 1], ["Otomasyon", 9], ["Teşvik + Otomasyon", 10]],
        )
        self.assertEqual(paketler[0]["ozellikler"], ["SGK teşvik hesaplama"])
        self.assertEqual(paketler[1]["ozellikler"], OTOMASYON)
        self.assertEqual(paketler[2]["ozellikler"], ["SGK teşvik hesaplama", *OTOMASYON])
        self.assertEqual(paketler[0]["etkin"], True)
        self.assertEqual(paketler[0]["cumle"], "Birim fiyatı 30.000 ₺. Fiyata yüzde 20 KDV eklenir.")
        self.assertEqual(
            paketler[0]["form_degerleri"],
            {"ad": "Teşvik", "birim_fiyat": 30000, "kdv_yuzdesi": 20, "ozellikler": "SGK teşvik hesaplama"},
        )
        self.assertEqual(
            sorted(paketler[0]), ["ad", "birim_fiyat", "cumle", "etkin", "form_degerleri", "kdv_orani", "kod", "ozellikler", "surum"]
        )
        # Özelliği olmayan ürünün formunda `ozellikler` anahtarı yoktur. Bu ürün birinci projenin kataloğundadır.
        self.kullanici = ORTAK
        veri = self.liste()
        self.assertEqual(veri["cumle"], "Katalogda 5 ürün açık.")
        ilk = veri["urunler"][0]
        self.assertEqual([ilk["kod"], ilk["ozellikler"]], ["URN-0001", []])
        self.assertEqual(ilk["form_degerleri"], {"ad": "Başlangıç paketi (yıllık)", "birim_fiyat": 24000, "kdv_yuzdesi": 20})

    def test_urun_formunun_semasini_verir(self):
        durum, yanit = self.istek("GET", "crm/sema/urun")
        self.assertEqual(durum, 200)
        sema = yanit["sema"]
        self.assertEqual(sema["required"], ["ad", "birim_fiyat", "kdv_yuzdesi"])
        self.assertEqual(list(sema["properties"]), ["ad", "birim_fiyat", "kdv_yuzdesi", "ozellikler"])
        self.assertEqual(sema["properties"]["birim_fiyat"]["title"], "Birim fiyat (₺)")
        self.assertEqual(
            [sema["properties"]["kdv_yuzdesi"][a] for a in ("minimum", "maximum", "default")], [0, 100, 20]
        )
        self.assertEqual(sema["properties"]["ozellikler"]["maxLength"], 4000)

    def test_sahip_ve_operasyon_urun_ekler_baska_rol_ekleyemez(self):
        for kullanici, ad in ((self.ekip["sahip"], "Deneme sahip"), (self.ekip["operasyon"], "Deneme operasyon")):
            self.kullanici = kullanici
            durum, yanit = self.ekle(
                {
                    "ad": ad,
                    "birim_fiyat": 1200,
                    "kdv_yuzdesi": 10,
                    "ozellikler": "Birinci özellik\n\nİkinci özellik\nbirinci özellik",
                }
            )
            self.assertEqual(durum, 201, yanit)
            self.assertEqual(
                [yanit[a] for a in ("ad", "birim_fiyat", "kdv_orani", "ozellikler", "etkin")],
                [ad, 1200, 0.1, ["Birinci özellik", "İkinci özellik"], True],
            )
            self.assertRegex(yanit["kod"], r"^URN-\d{4}$")
        self.assertEqual(self.liste()["cumle"], "Katalogda 5 ürün açık.")
        # Örnek API ikinci projeye 5001'den kod verir. Sunucu projenin en büyük numarasından sürer.
        self.assertEqual(sorted(u["kod"] for u in self.liste()["urunler"])[-2:], ["URN-0009", "URN-0010"])
        for kullanici in (self.ekip["muhasebe"], self.ekip["ag-lideri"], self.ekip["ortak"]):
            self.kullanici = kullanici
            self.assertEqual(self.hata(self.ekle({"ad": "Yasak", "birim_fiyat": 1, "kdv_yuzdesi": 20})), YONETEMEZ)
            self.assertEqual(self.hata(self.guncelle("URN-0006", {"etkin": False, "surum": "1"})), YONETEMEZ)
        self.assertEqual(self.liste()["cumle"], "Katalogda 5 ürün açık.")

    def test_eksik_alani_ayni_adi_ve_cok_uzun_ozellik_listesini_reddeder(self):
        durum, yanit = self.ekle({"ad": "Fiyatsız"})
        self.assertEqual([durum, yanit["kod"], yanit["mesaj"]], [400, "alan-gecersiz", "Birim fiyat (₺) alanını doldurun."])
        durum, yanit = self.ekle({"ad": "Yanlış KDV", "birim_fiyat": 10, "kdv_yuzdesi": 150})
        self.assertEqual([durum, yanit["mesaj"]], [400, "KDV yüzdesi alanını düzeltin."])
        self.assertEqual(
            self.hata(self.ekle({"ad": "teşvik", "birim_fiyat": 10, "kdv_yuzdesi": 20})),
            [409, "ad-var", "Bu adla bir ürün zaten var."],
        )
        cok = "\n".join(f"Özellik {i + 1}" for i in range(31))
        beklenen = [400, "ozellik-cok", "En çok 30 özellik yazın. Bir özellik en çok 120 harf olabilir."]
        self.assertEqual(
            self.hata(self.ekle({"ad": "Çok özellikli", "birim_fiyat": 10, "kdv_yuzdesi": 20, "ozellikler": cok})), beklenen
        )
        uzun = {"ad": "Uzun özellikli", "birim_fiyat": 10, "kdv_yuzdesi": 20, "ozellikler": "a" * 121}
        self.assertEqual(self.hata(self.ekle(uzun)), beklenen)
        self.assertEqual(self.liste()["cumle"], "Katalogda 3 ürün açık.")

    def test_urunu_duzenler_kapatir_ve_acar(self):
        ilk = self.urun("URN-0006")["surum"]
        durum, duzenlenen = self.guncelle(
            "URN-0006",
            {"alanlar": {"ad": "Teşvik paketi", "birim_fiyat": 32000, "kdv_yuzdesi": 20, "ozellikler": "A\nB"}, "surum": ilk},
        )
        self.assertEqual(durum, 200, duzenlenen)
        self.assertEqual(
            [duzenlenen[a] for a in ("ad", "birim_fiyat", "ozellikler")], ["Teşvik paketi", 32000, ["A", "B"]]
        )
        ikinci = duzenlenen["surum"]
        self.assertNotEqual(ikinci, ilk)
        durum, yanit = self.guncelle("URN-0006", {"etkin": False, "surum": ilk})
        self.assertEqual([durum, yanit["kod"]], [409, "surum-eski"])
        self.assertEqual(
            self.hata(self.guncelle("URN-0006", {"surum": ikinci})), [400, "alan-eksik", "Değişecek bilgiyi gönderin."]
        )
        durum, yanit = self.guncelle("URN-9999", {"etkin": False, "surum": "1"})
        self.assertEqual([durum, yanit["kod"]], [404, "kayit-yok"])
        # Aynı ad başka üründe varsa düzenleme reddedilir. Ürünün kendi adı çakışma sayılmaz.
        ayni = {"ad": "OTOMASYON", "birim_fiyat": 1, "kdv_yuzdesi": 20}
        self.assertEqual(self.hata(self.guncelle("URN-0006", {"alanlar": ayni, "surum": ikinci}))[:2], [409, "ad-var"])

        durum, kapali = self.guncelle("URN-0006", {"etkin": False, "surum": ikinci})
        self.assertEqual([durum, kapali["etkin"]], [200, False])
        self.assertNotEqual(kapali["surum"], ikinci)
        self.assertEqual(self.liste()["cumle"], "Katalogda 2 ürün açık.")
        # Kapalı ürün de listededir.
        self.assertEqual(self.urun("URN-0006")["etkin"], False)
        durum, acik = self.guncelle("URN-0006", {"etkin": True, "surum": kapali["surum"]})
        self.assertEqual([durum, acik["etkin"]], [200, True])

    def test_urun_degisikligi_denetim_kaydina_ayar_olarak_yazilir(self):
        self.ekle({"ad": "Denetim ürünü", "birim_fiyat": 10, "kdv_yuzdesi": 20})
        urun = self.urun("URN-0006")
        self.guncelle("URN-0006", {"etkin": False, "surum": urun["surum"]})
        durum, kayit = self.istek("GET", "crm/denetim-kaydi")
        self.assertEqual(
            [(s["eylem"], s["cumle"]) for s in kayit["kayitlar"][:2]],
            [("ayar", "Sahip Segika “Teşvik” adlı ürünü kapattı."), ("ayar", "Sahip Segika “Denetim ürünü” adlı ürünü kataloğa ekledi.")],
        )

    def test_izin_tablosu_urun_iznini_tasir(self):
        beklenen = {SAHIP: True, OPERASYON: True, MUHASEBE: False, LIDER: False, ORTAK: False}
        for kullanici, izin in beklenen.items():
            self.kullanici = kullanici
            durum, yanit = self.istek("GET", "crm/izinler")
            self.assertEqual([durum, yanit["urun_yonetebilir"]], [200, izin], kullanici)


class TestUrunVeTeklif(UrunTesti):
    def test_kapali_urun_teklif_formunda_yoktur_ve_yeni_teklifte_secilemez(self):
        self.guncelle("URN-0007", {"etkin": False, "surum": self.urun("URN-0007")["surum"]})
        durum, yanit = self.istek("GET", "crm/sema/teklif")
        kodlar = yanit["sema"]["properties"]["kalemler"]["items"]["properties"]["urun_kodu"]["enum"]
        self.assertNotIn("URN-0007", kodlar)
        self.assertIn("URN-0008", kodlar)
        govde = {"firsat_kodu": FIRSAT, "alanlar": {"para_birimi": "TRY", "kalemler": [{"urun_kodu": "URN-0007", "miktar": 1}]}}
        for yol in ("crm/teklifler/onizle", "crm/teklifler"):
            durum, yanit = self.istek("POST", yol, govde)
            self.assertEqual([durum, yanit["mesaj"]], [400, "Her kalemde ürünü listeden seçin."], yol)

    def test_teklif_kalemi_ozellikleri_tasir_ve_urun_degisince_kayitli_teklif_degismez(self):
        govde = {"firsat_kodu": FIRSAT, "alanlar": {"para_birimi": "TRY", "kalemler": [{"urun_kodu": "URN-0008", "miktar": 1}]}}
        durum, teklif = self.istek("POST", "crm/teklifler", govde)
        self.assertEqual(durum, 201, teklif)
        kalem = teklif["kalemler"][0]
        self.assertEqual(
            [kalem["urun_adi"], kalem["birim_fiyat"], kalem["ozellikler"]],
            ["Teşvik + Otomasyon", 80000, ["SGK teşvik hesaplama", *OTOMASYON]],
        )
        yeni = {"ad": "Tam paket", "birim_fiyat": 99000, "kdv_yuzdesi": 20, "ozellikler": "Tek özellik"}
        durum, _ = self.guncelle("URN-0008", {"alanlar": yeni, "surum": self.urun("URN-0008")["surum"]})
        self.assertEqual(durum, 200)
        durum, sonra = self.istek("GET", f"crm/teklifler/{teklif['kod']}")
        self.assertEqual([sonra["kalemler"][0]["urun_adi"], sonra["kalemler"][0]["birim_fiyat"]], ["Teşvik + Otomasyon", 80000])
        self.assertEqual(len(sonra["kalemler"][0]["ozellikler"]), 10)
        self.assertEqual(sonra["genel_toplam"], 96000)
        # Önizleme güncel ürünü kullanır.
        durum, onizleme = self.istek("POST", "crm/teklifler/onizle", govde)
        self.assertEqual(
            [onizleme["kalemler"][0]["urun_adi"], onizleme["kalemler"][0]["ozellikler"], onizleme["genel_toplam"]],
            ["Tam paket", ["Tek özellik"], 118800],
        )

    def test_ozelligi_olmayan_urunun_kaleminde_bos_liste_vardir(self):
        # Örnek teklif birinci projededir.
        self.kullanici = SAHIP
        durum, yanit = self.istek("GET", "crm/teklifler/TKL-0001")
        self.assertEqual(durum, 200)
        self.assertTrue(all(k["ozellikler"] == [] for k in yanit["kalemler"]))

    def test_teklif_epostasinin_belgesi_ozellikleri_urun_adinin_altinda_yazar(self):
        govde = {"firsat_kodu": FIRSAT, "alanlar": {"para_birimi": "TRY", "kalemler": [{"urun_kodu": "URN-0007", "miktar": 1}]}}
        durum, teklif = self.istek("POST", "crm/teklifler", govde)
        durum, yanit = self.istek(
            "POST",
            "crm/eposta/onizle",
            {"tur": "teklif", "kayit_turu": "firsat", "kayit_kodu": FIRSAT, "teklif_kodu": teklif["kod"], "alanlar": {}},
        )
        self.assertEqual(durum, 200, yanit)
        belge = yanit["belge_html"]
        self.assertIn('<span class="k">Otomasyon</span>', belge)
        for ozellik in OTOMASYON:
            self.assertIn(f"✓ {ozellik}", belge)
