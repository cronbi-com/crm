"""Özel alanların fırsat, kurum ve kişi formlarına yayılmasının testleri.

Kabul cümlesi: İşletme sahibi özel alanı aday, fırsat, kurum ya da kişi formuna ekler. Alan yalnız kendi formunda görünür.
Fırsat, kurum ve kişi düzenleme formuyla değişir. Özel alanın değeri sayfada ve dışa aktarmada görünür.

Beklenen değerler ön yüzün örnek API testlerinden alındı. Kaynak: sales-partner-web deposundaki
`src/baglanti/api/mock/crmOzelAlanHedef.test.ts` dosyası. İstekler gerçek yönlendiriciden geçer.
Örnek API sürümü 1, 2, 3 diye sayar. Sunucuda sürüm kaydın değişme zamanıdır. Testler sürümün değiştiğine bakar.
"""

from unittest.mock import patch

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm.test_crm import MUHASEBE, ORTAK, SAHIP, CrmTesti
from sales_partner_core.crm.yetki import satis_ekibi_var

KURUM = {"ad": "Akın Mobilya", "sektor": "Mobilya", "sehir": "Bursa"}
KISI = {"ad": "Selin Akın", "unvan": "Satın alma müdürü", "telefon": "+90 555 000 02 01", "eposta": "kisi01@ornek.test", "kurum_kodu": "KRM-0001"}
AD_VAR = [409, "ad-var", "Bu formda bu adla bir alan zaten var."]


class HedefTesti(CrmTesti):
    def istek(self, kullanici: str, yontem: str, yol: str, govde=None, sorgu=None):
        frappe.set_user(kullanici)
        durum, yanit, _ = sinama.cagir(yontem, yol, govde, sorgu)
        return durum, yanit

    def ekle(self, **alanlar):
        """İşletme sahibi özel alan ekler."""
        return self.istek(SAHIP, "POST", "crm/ozel-alanlar", {"alanlar": alanlar})

    def liste(self) -> dict:
        return self.istek(SAHIP, "GET", "crm/ozel-alanlar")[1]

    def sema(self, form: str, kullanici: str = ORTAK) -> dict:
        durum, yanit = self.istek(kullanici, "GET", f"crm/sema/{form}")
        self.assertEqual(durum, 200, yanit)
        return yanit["sema"]

    def kayit(self, yol: str, anahtar: str, kullanici: str = ORTAK) -> dict:
        durum, yanit = self.istek(kullanici, "GET", yol)
        self.assertEqual(durum, 200, yanit)
        return yanit[anahtar]

    def yaz(self, yol: str, alanlar: dict, surum: str, kullanici: str = ORTAK):
        return self.istek(kullanici, "PATCH", yol, {"alanlar": alanlar, "surum": surum})

    def csv(self, tur: str, kullanici: str = ORTAK) -> list[str]:
        durum, yanit = self.istek(kullanici, "GET", "crm/disa-aktar", sorgu={"tur": tur})
        self.assertEqual(durum, 200)
        return yanit.decode("utf-8").lstrip("\ufeff").strip().splitlines()

    def hata(self, yanit: tuple) -> list:
        return [yanit[0], yanit[1]["kod"], yanit[1]["mesaj"]]


class TestOzelAlaninHedefi(HedefTesti):
    def test_alanlari_kayit_turune_gore_gruplar_eski_alanlar_aday_formundadir(self):
        veri = self.liste()
        self.assertEqual(veri["cumle"], "Bütün formlarda 2 özel alan açık.")
        self.assertEqual(
            [[g["hedef"], g["hedef_adi"], g["cumle"], len(g["alanlar"])] for g in veri["gruplar"]],
            [
                ["aday", "Aday", "Aday formunda 2 özel alan açık.", 2],
                ["firsat", "Fırsat", "Fırsat formunda açık özel alan yok.", 0],
                ["kurum", "Kurum", "Kurum formunda açık özel alan yok.", 0],
                ["kisi", "Kişi", "Kişi formunda açık özel alan yok.", 0],
            ],
        )
        self.assertTrue(all(a["hedef"] == "aday" and a["hedef_adi"] == "Aday" for a in veri["alanlar"]))

    def test_ekleme_formu_hedefi_sorar_duzenleme_formu_sormaz(self):
        hedef = self.sema("ozel-alan", SAHIP)["properties"]["hedef"]
        self.assertEqual(
            [hedef["title"], hedef["enum"], hedef["default"], hedef["x-etiketler"]],
            [
                "Alan hangi formda görünsün?",
                ["aday", "firsat", "kurum", "kisi"],
                "aday",
                {"aday": "Aday formu", "firsat": "Fırsat formu", "kurum": "Kurum formu", "kisi": "Kişi formu"},
            ],
        )
        self.assertEqual(self.sema("ozel-alan", SAHIP)["properties"]["etiket"]["x-yardim"], "Bu ad formda yazar. Örneğin: Çalışan sayısı.")
        self.assertNotIn("hedef", self.sema("ozel-alan-duzenle", SAHIP)["properties"])

    def test_hedef_verilmezse_alan_aday_formuna_eklenir_bilinmeyen_hedef_reddedilir(self):
        durum, eski = self.ekle(etiket="Bölge", tur="metin")
        self.assertEqual([durum, eski["hedef"], eski["hedef_adi"]], [201, "aday", "Aday"])
        self.assertEqual(
            self.hata(self.ekle(etiket="Bölge 2", tur="metin", hedef="teklif")),
            [400, "alan-gecersiz", "Alan hangi formda görünsün? alanını düzeltin."],
        )

    def test_ayni_ad_baska_formda_kullanilabilir_sabit_ad_yine_tektir(self):
        durum, kurum_alani = self.ekle(etiket="Çalışan sayısı", tur="sayi", hedef="kurum")
        self.assertEqual(
            [durum, kurum_alani["hedef"], kurum_alani["hedef_adi"], kurum_alani["anahtar"]],
            [201, "kurum", "Kurum", "calisan_sayisi_kurum"],
        )
        self.assertEqual(self.hata(self.ekle(etiket="çalışan sayısı", tur="sayi", hedef="kurum")), AD_VAR)
        self.assertEqual(self.hata(self.ekle(etiket="Şehir", tur="metin", hedef="kurum"))[:2], AD_VAR[:2])
        # Temel alan adı yalnız kendi formunda yasaktır.
        self.assertEqual(self.ekle(etiket="Şehir", tur="metin", hedef="kisi")[0], 201)
        veri = self.liste()
        self.assertEqual(veri["cumle"], "Bütün formlarda 4 özel alan açık.")
        self.assertEqual(veri["gruplar"][2]["cumle"], "Kurum formunda 1 özel alan açık.")
        self.assertEqual([a["hedef"] for a in veri["alanlar"]], ["aday", "aday", "kurum", "kisi"])
        # Sabit ad üçüncü formda da doluysa sonuna sayı eklenir.
        self.ekle(etiket="Çalışan sayısı", tur="sayi", hedef="kisi")
        frappe.db.set_value("SP CRM Ozel Alan", "calisan_sayisi_kurum", "hedef", "firsat")
        self.assertEqual(self.ekle(etiket="Çalışan sayısı", tur="sayi", hedef="kurum")[1]["anahtar"], "calisan_sayisi_kurum_2")

    def test_duzenlemede_ad_denetimi_yalniz_alanin_kendi_formunda_yapilir(self):
        _, kurum_alani = self.ekle(etiket="Bölge", tur="metin", hedef="kurum")
        _, kisi_alani = self.ekle(etiket="Semt", tur="metin", hedef="kisi")
        # Kişi alanı kurum alanının adını alabilir.
        durum, yanit = self.istek(SAHIP, "PATCH", f"crm/ozel-alanlar/{kisi_alani['anahtar']}", {"alanlar": {"etiket": "Bölge"}, "surum": kisi_alani["surum"]})
        self.assertEqual([durum, yanit["etiket"], yanit["hedef"]], [200, "Bölge", "kisi"])
        self.ekle(etiket="Mahalle", tur="metin", hedef="kurum")
        yanit = self.istek(SAHIP, "PATCH", f"crm/ozel-alanlar/{kurum_alani['anahtar']}", {"alanlar": {"etiket": "mahalle"}, "surum": kurum_alani["surum"]})
        self.assertEqual(self.hata(yanit), AD_VAR)

    def test_bir_formun_alani_oteki_formlarda_gorunmez(self):
        self.ekle(etiket="Vergi dairesi", tur="metin", hedef="kurum")
        alan = self.sema("kurum-duzenle")["properties"]["vergi_dairesi"]
        self.assertEqual([alan["type"], alan["title"]], ["string", "Vergi dairesi"])
        for form in ("aday", "firsat", "firsat-duzenle", "kisi-duzenle"):
            self.assertNotIn("vergi_dairesi", self.sema(form)["properties"], form)
        # Aday alanları öteki formlara sızmaz.
        self.assertNotIn("calisan_sayisi", self.sema("firsat")["properties"])
        self.assertIn("calisan_sayisi", self.sema("aday")["properties"])


class TestFirsatinOzelAlanlari(HedefTesti):
    def firsat_yaz(self, kod: str, alanlar: dict, surum: str):
        return self.yaz(f"crm/firsatlar/{kod}", alanlar, surum)

    def test_firsat_ozel_alanla_eklenir_sayfada_ve_disa_aktarmada_gorunur(self):
        self.ekle(etiket="Karar günü", tur="tarih", hedef="firsat")
        self.ekle(etiket="Rakip", tur="secim", secenekler="Yok\nA firması", hedef="firsat")
        self.assertLessEqual({"karar_gunu", "rakip"}, set(self.sema("firsat")["properties"]))
        alanlar = {"ad": "Deneme fırsatı", "kurum_kodu": "KRM-0001", "tutar": 1000, "karar_gunu": "2026-12-01", "rakip": "a_firmasi"}
        durum, yeni = self.istek(ORTAK, "POST", "crm/firsatlar", {"alanlar": alanlar})
        self.assertEqual(durum, 201, yeni)
        self.assertEqual(
            yeni["firsat"]["ozel_alanlar"],
            [
                {"anahtar": "karar_gunu", "etiket": "Karar günü", "deger": "1 Aralık 2026 Salı"},
                {"anahtar": "rakip", "etiket": "Rakip", "deger": "A firması"},
            ],
        )
        self.assertEqual(yeni["firsat"]["form_degerleri"], alanlar)
        self.assertNotIn("ozel", yeni["firsat"])
        satirlar = self.csv("firsat")
        self.assertEqual(satirlar[0], "Kod;Ad;Kurum;Aşama;Tutar;Beklenen kapanış;Sorumlu;Karar günü;Rakip")
        self.assertRegex(satirlar[-1], r";2026-12-01;A firması$")
        self.assertRegex(satirlar[1], r";;$")
        # Liste satırı da iki alanı taşır.
        durum, pano = self.istek(ORTAK, "GET", "crm/firsatlar")
        self.assertTrue(all("ozel_alanlar" in f and "form_degerleri" in f for f in pano["firsatlar"]))

    def test_duzenleme_formu_ozel_alani_degistirir_ve_bosaltir(self):
        self.ekle(etiket="Karar günü", tur="tarih", hedef="firsat")
        ilk = self.kayit("crm/firsatlar/FRS-0001", "firsat")
        self.assertEqual(ilk["ozel_alanlar"], [])
        self.assertEqual(
            ilk["form_degerleri"],
            {
                "ad": "Akın Mobilya yıllık paket",
                "kurum_kodu": "KRM-0001",
                "kisi_kodu": "KSI-0001",
                "tutar": 96000,
                "beklenen_kapanis": "2026-11-30",
                "ihtiyac": "Üç mağaza için yıllık paket istiyor.",
            },
        )
        durum, yazildi = self.firsat_yaz("FRS-0001", {**ilk["form_degerleri"], "karar_gunu": "2026-12-10"}, ilk["surum"])
        self.assertEqual(durum, 200, yazildi)
        self.assertEqual(
            yazildi["firsat"]["ozel_alanlar"], [{"anahtar": "karar_gunu", "etiket": "Karar günü", "deger": "10 Aralık 2026 Perşembe"}]
        )
        self.assertNotEqual(yazildi["firsat"]["surum"], ilk["surum"])
        durum, bosaltildi = self.firsat_yaz("FRS-0001", {"tutar": 96000}, yazildi["firsat"]["surum"])
        # Ad göndermeyen eski ekran adı, kurumu ve kişiyi değiştirmez.
        kalan = {"ad": "Akın Mobilya yıllık paket", "kurum_kodu": "KRM-0001", "kisi_kodu": "KSI-0001", "tutar": 96000}
        self.assertEqual([bosaltildi["firsat"]["ozel_alanlar"], bosaltildi["firsat"]["form_degerleri"]], [[], kalan])

    def test_zorunlu_ozel_alan_firsat_formunda_zorunlu_olur(self):
        self.ekle(etiket="Bütçe onayı", tur="evet-hayir", zorunlu=True, hedef="firsat")
        self.assertIn("butce_onayi", self.sema("firsat")["required"])
        self.assertIn("butce_onayi", self.sema("firsat-duzenle")["required"])
        yanit = self.istek(ORTAK, "POST", "crm/firsatlar", {"alanlar": {"ad": "Deneme", "kurum_kodu": "KRM-0001", "tutar": 1}})
        self.assertEqual(self.hata(yanit), [400, "alan-gecersiz", "Bütçe onayı alanını doldurun."])


class TestKurumunDuzenlemeFormu(HedefTesti):
    def kurum_yaz(self, kod: str, alanlar: dict, surum: str, kullanici: str = ORTAK):
        return self.yaz(f"crm/kurumlar/{kod}", alanlar, surum, kullanici)

    def test_kurum_formu_temel_alanlari_ve_kurumun_ozel_alanlarini_tasir(self):
        self.ekle(etiket="Vergi dairesi", tur="metin", hedef="kurum")
        s = self.sema("kurum-duzenle")
        self.assertEqual(s["required"], ["ad", "sektor", "sehir"])
        self.assertEqual(list(s["properties"]), ["ad", "sektor", "sehir", "ilce", "is_merkezi", "vergi_dairesi"])
        self.assertEqual([s["properties"]["ad"]["title"], s["properties"]["ad"]["maxLength"]], ["Kurumun adı", 120])
        self.assertEqual([s["properties"][a]["title"] for a in ("sektor", "sehir")], ["Sektör", "Şehir"])
        self.assertEqual(self.kayit("crm/kurumlar/KRM-0001", "kurum")["form_degerleri"], KURUM)

    def test_kurumun_bilgisi_ve_ozel_alani_degisir_disa_aktarmada_gorunur(self):
        self.ekle(etiket="Vergi dairesi", tur="metin", hedef="kurum")
        ilk = self.kayit("crm/kurumlar/KRM-0001", "kurum")
        durum, yanit = self.kurum_yaz("KRM-0001", {**KURUM, "sehir": "İzmir", "vergi_dairesi": "Nilüfer"}, ilk["surum"])
        self.assertEqual(durum, 200, yanit)
        kurum = yanit["kurum"]
        self.assertEqual(kurum["sehir"], "İzmir")
        self.assertEqual(kurum["ozel_alanlar"], [{"anahtar": "vergi_dairesi", "etiket": "Vergi dairesi", "deger": "Nilüfer"}])
        self.assertEqual(kurum["form_degerleri"], {**KURUM, "sehir": "İzmir", "vergi_dairesi": "Nilüfer"})
        self.assertNotEqual(kurum["surum"], ilk["surum"])
        satirlar = self.csv("kurum")
        self.assertEqual(satirlar[0], "Kod;Ad;Sektör;Şehir;İlçe;İş merkezi;Vergi dairesi")
        self.assertEqual(next(s for s in satirlar if s.startswith("KRM-0001;")), "KRM-0001;Akın Mobilya;Mobilya;İzmir;;;Nilüfer")
        # Yeni sektör adı da yazılır. Ad ve sektör değişir.
        kisi_sayisi = kurum["kisi_sayisi"]
        self.assertGreater(kisi_sayisi, 0)
        durum, yanit = self.kurum_yaz("KRM-0001", {"ad": "Akın Mobilya Sanayi", "sektor": "Ağaç işleri", "sehir": "İzmir"}, kurum["surum"])
        self.assertEqual([durum, yanit["kurum"]["ad"], yanit["kurum"]["sektor"], yanit["kurum"]["ozel_alanlar"]], [200, "Akın Mobilya Sanayi", "Ağaç işleri", []])
        # Ad değişince kurumun kişileri ve fırsatları kurumda kalır.
        self.assertEqual(yanit["kurum"]["kisi_sayisi"], kisi_sayisi)
        kisi = self.kayit("crm/kisiler/KSI-0001", "kisi")
        self.assertEqual([kisi["kurum_kodu"], kisi["kurum_adi"]], ["KRM-0001", "Akın Mobilya Sanayi"])
        self.assertEqual(self.kayit("crm/firsatlar/FRS-0001", "firsat")["kurum_kodu"], "KRM-0001")
        # Yalnız büyük ve küçük harf değişirse ada sorumlunun kodu eklenmez.
        durum, harf = self.kurum_yaz("KRM-0001", {"ad": "AKIN MOBİLYA SANAYİ", "sektor": "Ağaç işleri", "sehir": "İzmir"}, yanit["kurum"]["surum"])
        self.assertEqual([durum, harf["kurum"]["ad"]], [200, "AKIN MOBİLYA SANAYİ"])
        denetim = frappe.get_all("SP CRM Denetim", filters={"kayit_kodu": "KRM-0001"}, fields=["eylem", "cumle"], limit=10)
        self.assertIn(("kayit-degisikligi", "Seda Özdemir “Akın Mobilya” adlı kurumun bilgilerini değiştirdi."), [(s.eylem, s.cumle) for s in denetim])

    def test_baska_sorumlunun_kurum_adi_alinirsa_ada_sorumlunun_kodu_eklenir(self):
        # Frappe CRM'de kurum adı site genelinde tekildir. "Bozkurt Yapı" başka ortağın kurumudur.
        ilk = self.kayit("crm/kurumlar/KRM-0001", "kurum")
        durum, yanit = self.kurum_yaz("KRM-0001", {**KURUM, "ad": "Bozkurt Yapı"}, ilk["surum"])
        self.assertEqual([durum, yanit["kurum"]["ad"]], [200, "Bozkurt Yapı (istoc-cozum-05)"])
        # Başka ortağın kurumu değişmedi. Bağlı fırsat yeni ada taşındı.
        self.assertEqual(frappe.db.get_value("CRM Organization", "Bozkurt Yapı", "sp_kod"), "KRM-0007")
        self.assertEqual(self.kayit("crm/firsatlar/FRS-0001", "firsat")["kurum_adi"], "Bozkurt Yapı (istoc-cozum-05)")
        # Aynı ad yeniden yazılırsa kayıt değişmez.
        durum, yine = self.kurum_yaz("KRM-0001", {**KURUM, "ad": "Bozkurt Yapı"}, yanit["kurum"]["surum"])
        self.assertEqual([durum, yine["kurum"]["ad"]], [200, "Bozkurt Yapı (istoc-cozum-05)"])

    def test_eksik_alan_eski_surum_ve_bos_istek_reddedilir(self):
        ilk = self.kayit("crm/kurumlar/KRM-0001", "kurum")
        self.assertEqual(
            self.hata(self.kurum_yaz("KRM-0001", {"ad": "Akın", "sektor": "Mobilya"}, "1")), [400, "alan-gecersiz", "Şehir alanını doldurun."]
        )
        self.assertEqual(self.hata(self.kurum_yaz("KRM-0001", KURUM, "eski"))[:2], [409, "surum-eski"])
        bos = self.istek(ORTAK, "PATCH", "crm/kurumlar/KRM-0001", {"surum": ilk["surum"]})
        self.assertEqual(self.hata(bos), [400, "alan-eksik", "Değişecek bilgiyi gönderin."])

    def test_ust_kurum_secimi_eskisi_gibi_calisir(self):
        ilk = self.kayit("crm/kurumlar/KRM-0002", "kurum")
        durum, yanit = self.istek(ORTAK, "PATCH", "crm/kurumlar/KRM-0002", {"ust_kurum_kodu": "KRM-0001", "surum": ilk["surum"]})
        self.assertEqual([durum, yanit["kurum"]["ust_kurum_kodu"]], [200, "KRM-0001"])
        # İkisi birlikte de gönderilebilir.
        govde = {"ust_kurum_kodu": None, "alanlar": {**{"ad": "Demirtaş Lojistik", "sektor": "Lojistik", "sehir": "Kocaeli"}}, "surum": yanit["kurum"]["surum"]}
        durum, yanit = self.istek(ORTAK, "PATCH", "crm/kurumlar/KRM-0002", govde)
        self.assertEqual([durum, yanit["kurum"]["ust_kurum_kodu"], yanit["kurum"]["sehir"]], [200, None, "Kocaeli"])

    def test_ag_lideri_ekibindeki_uyenin_kurumunun_adini_degistirir(self):
        from sales_partner_core.crm.test_crm import LIDER

        if not satis_ekibi_var():
            self.skipTest("tradehub_core kurulu değil. Satış ekibi tablosu yok.")
        frappe.set_user("Administrator")
        ekip = frappe.get_doc(
            {"doctype": "Sales Team", "team_name": "Deneme Ekibi", "leader": LIDER, "is_active": 1, "members": [{"agent": ORTAK}]}
        )
        # Ekip kaydı testin kurulumudur. Kendi kuralları (rol atama) bu testin konusu değildir.
        ekip.flags.ignore_validate = True
        ekip.insert(ignore_permissions=True)
        ilk = self.kayit("crm/kurumlar/KRM-0001", "kurum", LIDER)
        durum, yanit = self.kurum_yaz("KRM-0001", {**KURUM, "ad": "Akın Mobilya Yeni"}, ilk["surum"], LIDER)
        self.assertEqual([durum, yanit.get("kurum", {}).get("ad")], [200, "Akın Mobilya Yeni"], yanit)
        self.assertEqual(self.kayit("crm/kisiler/KSI-0001", "kisi")["kurum_kodu"], "KRM-0001")

    def test_muhasebe_kurumu_degistiremez_baska_ortagin_kurumu_bulunamaz(self):
        self.assertEqual(self.hata(self.kurum_yaz("KRM-0001", KURUM, "1", MUHASEBE))[:2], [403, "salt-okur"])
        self.assertEqual(self.kurum_yaz("KRM-0007", KURUM, "1")[0], 404)


class TestKisininDuzenlemeFormu(HedefTesti):
    def kisi_yaz(self, kod: str, alanlar: dict, surum: str, kullanici: str = ORTAK):
        return self.yaz(f"crm/kisiler/{kod}", alanlar, surum, kullanici)

    def kisi(self, kod: str = "KSI-0001") -> dict:
        return self.kayit(f"crm/kisiler/{kod}", "kisi")

    def test_kisi_formu_temel_alanlari_ve_kisinin_ozel_alanlarini_tasir(self):
        self.ekle(etiket="Doğum günü", tur="tarih", hedef="kisi")
        s = self.sema("kisi-duzenle")
        self.assertEqual(s["required"], ["ad"])
        self.assertEqual(list(s["properties"]), ["ad", "unvan", "telefon", "eposta", "kurum_kodu", "dogum_gunu"])
        self.assertEqual(
            [s["properties"][a]["title"] for a in ("ad", "unvan", "telefon", "eposta")], ["Ad ve soyad", "Kurumdaki görevi", "Telefon", "E-posta"]
        )
        k = self.kisi()
        self.assertEqual([k["form_degerleri"], k["ozel_alanlar"]], [KISI, []])
        self.assertTrue(k["surum"])
        # Liste satırı da sürümü ve iki alanı taşır.
        durum, liste = self.istek(ORTAK, "GET", "crm/kisiler")
        self.assertTrue(all(x["surum"] and "ozel_alanlar" in x and "form_degerleri" in x for x in liste["kisiler"]))

    def test_kisinin_bilgisi_ve_ozel_alani_degisir_disa_aktarmada_gorunur(self):
        self.ekle(etiket="Doğum günü", tur="tarih", hedef="kisi")
        ilk = self.kisi()
        durum, yanit = self.kisi_yaz("KSI-0001", {"ad": "Selin Akın Yılmaz", "unvan": "Genel müdür", "dogum_gunu": "1990-05-08"}, ilk["surum"])
        self.assertEqual(durum, 200, yanit)
        kisi = yanit["kisi"]
        self.assertEqual([kisi[a] for a in ("ad", "unvan", "telefon", "eposta")], ["Selin Akın Yılmaz", "Genel müdür", None, None])
        self.assertNotEqual(kisi["surum"], ilk["surum"])
        self.assertEqual(kisi["ozel_alanlar"], [{"anahtar": "dogum_gunu", "etiket": "Doğum günü", "deger": "8 Mayıs 1990 Salı"}])
        self.assertEqual(kisi["form_degerleri"], {"ad": "Selin Akın Yılmaz", "unvan": "Genel müdür", "kurum_kodu": "KRM-0001", "dogum_gunu": "1990-05-08"})
        # Kişinin kurumu bu uçla değişmez.
        self.assertEqual(kisi["kurum_kodu"], "KRM-0001")
        satirlar = self.csv("kisi")
        self.assertEqual(satirlar[0], "Kod;Ad;Unvan;Kurum;Telefon;E-posta;Doğum günü")
        self.assertEqual(
            next(s for s in satirlar if s.startswith("KSI-0001;")), "KSI-0001;Selin Akın Yılmaz;Genel müdür;Akın Mobilya;;;1990-05-08"
        )
        denetim = frappe.get_all("SP CRM Denetim", filters={"kayit_kodu": "KSI-0001"}, fields=["eylem", "cumle"], order_by="creation desc, name desc", limit=1)
        self.assertEqual(
            [(s.eylem, s.cumle) for s in denetim], [("kayit-degisikligi", "Seda Özdemir “Selin Akın Yılmaz” adlı kişinin bilgilerini değiştirdi.")]
        )
        # E-posta ve telefon yeniden yazılabilir.
        durum, yanit = self.kisi_yaz("KSI-0001", KISI, kisi["surum"])
        self.assertEqual([yanit["kisi"]["telefon"], yanit["kisi"]["eposta"]], [KISI["telefon"], KISI["eposta"]])

    def test_hatali_alan_eski_surum_ve_izinsiz_istek_reddedilir(self):
        self.assertEqual(
            self.hata(self.kisi_yaz("KSI-0001", {**KISI, "eposta": "yanlis"}, "1")), [400, "alan-gecersiz", "E-posta alanını düzeltin."]
        )
        self.assertEqual(self.kisi_yaz("KSI-0001", {"unvan": "Müdür"}, "1")[1]["mesaj"], "Ad ve soyad alanını doldurun.")
        self.assertEqual(self.kisi_yaz("KSI-0001", KISI, "9")[1]["kod"], "surum-eski")
        self.assertEqual(self.kisi_yaz("KSI-0008", KISI, "1")[0], 404)
        self.assertEqual(self.kisi_yaz("KSI-0001", KISI, "1", MUHASEBE)[1]["kod"], "salt-okur")
        bos = self.istek(ORTAK, "PATCH", "crm/kisiler/KSI-0001", {"surum": "1"})
        self.assertEqual(self.hata(bos), [400, "alan-eksik", "Değişecek bilgiyi gönderin."])

    def test_kapali_alan_gorunmez_degeri_silinmez(self):
        _, alan = self.ekle(etiket="Doğum günü", tur="tarih", hedef="kisi")
        self.kisi_yaz("KSI-0001", {**KISI, "dogum_gunu": "1990-05-08"}, self.kisi()["surum"])
        self.istek(SAHIP, "PATCH", "crm/ozel-alanlar/dogum_gunu", {"etkin": False, "surum": alan["surum"]})
        kapali = self.kisi()
        self.assertEqual([kapali["ozel_alanlar"], kapali["form_degerleri"]], [[], KISI])
        # Kapalıyken yapılan düzenleme değeri silmez.
        self.kisi_yaz("KSI-0001", KISI, kapali["surum"])
        tanim = next(a for a in self.liste()["alanlar"] if a["anahtar"] == "dogum_gunu")
        self.istek(SAHIP, "PATCH", "crm/ozel-alanlar/dogum_gunu", {"etkin": True, "surum": tanim["surum"]})
        self.assertEqual(len(self.kisi()["ozel_alanlar"]), 1)


class TestSilmeEngeli(HedefTesti):
    """Liste, kapalı ve dolu alanın neden silinemediğini söyler. Ekran bu alanda silme düğmesi göstermez."""

    def alan(self, etiket: str, hedef: str) -> str:
        return self.ekle(etiket=etiket, tur="metin", hedef=hedef)[1]["anahtar"]

    def ac_kapat(self, anahtar: str, etkin: bool) -> dict:
        durum, yanit = self.istek(SAHIP, "PATCH", f"crm/ozel-alanlar/{anahtar}", {"etkin": etkin, "surum": self.satir(anahtar)["surum"]})
        self.assertEqual(durum, 200, yanit)
        return yanit

    def satir(self, anahtar: str) -> dict:
        return next(a for a in self.liste()["alanlar"] if a["anahtar"] == anahtar)

    def doldur(self, tablo: str, kodlar: list, ham: str):
        for kod in kodlar:
            frappe.db.set_value(tablo, {"sp_kod": kod}, "sp_ozel", ham, update_modified=False)

    def test_yalniz_kapali_ve_dolu_alanin_engeli_vardir(self):
        dolu, bos = self.alan("Bayi numarası", "kisi"), self.alan("Bayi", "kisi")
        self.doldur("Contact", ["KSI-0001", "KSI-0002"], f'{{"{dolu}": "42"}}')
        self.assertIsNone(self.satir(dolu)["silme_engeli"])
        cumle = "Bu alan 2 kayıtta dolu. Alan silinirse bilgi kaybolur. Alanı kapalı bırakın."
        # Kapatma yanıtı ile liste aynı bilgiyi verir. Silme ucu da aynı cümleyi söyler.
        self.assertEqual(self.ac_kapat(dolu, False)["silme_engeli"], cumle)
        self.assertIsNone(self.ac_kapat(bos, False)["silme_engeli"])
        self.assertEqual([self.satir(a)["silme_engeli"] for a in (dolu, bos)], [cumle, None])
        yanit = self.istek(SAHIP, "DELETE", f"crm/ozel-alanlar/{dolu}")
        self.assertEqual(self.hata(yanit), [409, "alan-dolu", cumle])
        self.assertIsNone(self.ac_kapat(dolu, True)["silme_engeli"])

    def test_deger_metni_ve_bozuk_json_alani_dolu_saydirmaz(self):
        anahtar = self.alan("Bayi numarası", "kisi")
        self.doldur("Contact", ["KSI-0001"], f'{{"baska": "{anahtar}"}}')
        self.doldur("Contact", ["KSI-0002"], f'{{"{anahtar}": ')
        self.assertIsNone(self.ac_kapat(anahtar, False)["silme_engeli"])

    def test_her_form_icin_en_cok_bir_sorgu_calisir(self):
        def sorgular() -> list[str]:
            gercek, yazilan = frappe.db.sql, []
            with patch.object(frappe.local.db, "sql", lambda sorgu, *g, **a: (yazilan.append(str(sorgu)), gercek(sorgu, *g, **a))[1]):
                self.liste()
            return [s for s in yazilan if "sp_ozel" in s]

        alanlar = [self.alan(f"Deneme {sira}", hedef) for hedef in ("aday", "kisi") for sira in ("bir", "iki", "üç")]
        # Açık alanın engeli yoktur. Kapalı alan yoksa hiçbir tablo okunmaz.
        self.assertEqual(sorgular(), [])
        for anahtar in alanlar:
            self.ac_kapat(anahtar, False)
        self.assertEqual(len(sorgular()), 2)


class TestOzelAlanProjeYalitimi(HedefTesti):
    """Özel alan tanımı projeye aittir. Bir projenin sahibi öteki projenin alanını göremez ve değiştiremez."""

    def setUp(self):
        super().setUp()
        self.ikinci = sinama.ikinci_proje_kur()

    def test_oteki_projenin_sahibi_alanlari_goremez_ve_degistiremez(self):
        _, alan = self.ekle(etiket="Vergi dairesi", tur="metin", hedef="kurum", zorunlu=False)
        oteki = self.ikinci["sahip"]
        durum, liste = self.istek(oteki, "GET", "crm/ozel-alanlar")
        self.assertEqual([durum, liste["alanlar"], liste["cumle"]], [200, [], "Hiçbir formda açık özel alan yok."])
        for anahtar, surum in (("vergi_dairesi", alan["surum"]), ("calisan_sayisi", self.liste()["alanlar"][0]["surum"])):
            for govde in ({"etkin": False, "surum": surum}, {"alanlar": {"etiket": "Sızma", "zorunlu": True}, "surum": surum}):
                durum, yanit = self.istek(oteki, "PATCH", f"crm/ozel-alanlar/{anahtar}", govde)
                self.assertEqual([durum, yanit["kod"]], [404, "kayit-yok"], anahtar)
        # Birinci projenin alanları değişmedi.
        veri = self.liste()
        self.assertEqual([[a["anahtar"], a["etkin"], a["zorunlu"]] for a in veri["alanlar"] if a["hedef"] == "kurum"], [["vergi_dairesi", True, False]])
        self.assertEqual(veri["cumle"], "Bütün formlarda 3 özel alan açık.")
        # Öteki projenin formlarında ve dışa aktarmasında birinci projenin alanı yoktur.
        for kullanici in self.ikinci.values():
            for form in ("aday", "kurum-duzenle"):
                ozellikler = self.sema(form, kullanici)["properties"]
                self.assertFalse({"vergi_dairesi", "calisan_sayisi", "ilgilendigi_paket"} & set(ozellikler), form)
            self.assertEqual(self.csv("kurum", kullanici)[0], "Kod;Ad;Sektör;Şehir;İlçe;İş merkezi")
            self.assertNotIn("Çalışan sayısı", self.csv("aday", kullanici)[0])

    def test_iki_proje_ayni_adla_alan_acabilir(self):
        oteki = self.ikinci["sahip"]
        durum, yeni = self.istek(oteki, "POST", "crm/ozel-alanlar", {"alanlar": {"etiket": "Çalışan sayısı", "tur": "sayi"}})
        self.assertEqual([durum, yeni["etiket"], yeni["hedef"]], [201, "Çalışan sayısı", "aday"])
        # Sabit ad kaydın adıdır ve sitede tektir. Öteki projedeki alan başka bir sabit ad alır.
        self.assertNotEqual(yeni["anahtar"], "calisan_sayisi")
        durum, liste = self.istek(oteki, "GET", "crm/ozel-alanlar")
        self.assertEqual([[a["anahtar"], a["etiket"]] for a in liste["alanlar"]], [[yeni["anahtar"], "Çalışan sayısı"]])
        self.assertEqual(self.liste()["cumle"], "Bütün formlarda 2 özel alan açık.")
        # Öteki projenin alanı birinci projenin aday formuna girmez.
        self.assertNotIn(yeni["anahtar"], self.sema("aday")["properties"])
        self.assertIn(yeni["anahtar"], self.sema("aday", self.ikinci["ortak"])["properties"])

    def test_projesi_yazilmamis_eski_alan_varsayilan_projeye_aittir(self):
        frappe.db.set_value("SP CRM Ozel Alan", "calisan_sayisi", "proje", None)
        # Varsayılan proje belirsizken eski alan hiçbir projede görünmez.
        self.assertEqual([a["anahtar"] for a in self.liste()["alanlar"]], ["ilgilendigi_paket"])
        onceki = frappe.conf.get("sp_varsayilan_proje")
        try:
            frappe.conf.sp_varsayilan_proje = "istoc"
            self.assertEqual(len(self.liste()["alanlar"]), 2)
            self.assertEqual(self.istek(self.ikinci["sahip"], "GET", "crm/ozel-alanlar")[1]["alanlar"], [])
        finally:
            frappe.conf.sp_varsayilan_proje = onceki
