"""Kişi ve kurum içe aktarmanın ve satır listesiyle (Excel) içe aktarmanın testleri.

Kabul cümlesi: Kullanıcı aday, kişi ve kurum listesini CSV ya da Excel dosyasından içe aktarır.
Sunucu başlığı tanır, satırı doğrular, benzer kaydı ayırır ve sınırları uygular.

Beklenen değerler ön yüzün örnek API testlerinden alındı. Kaynak: sales-partner-web deposundaki
`src/baglanti/api/mock/crmAktarimListe.test.ts` dosyası. İstekler gerçek yönlendiriciden geçer.
Örnek API'de ortağın 6 kişisi vardır, sunucunun örnek verisinde 5 kişisi vardır. Testler sayının değişimine bakar.
"""

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, OPERASYON, ORTAK, SAHIP, CrmTesti

ADAY_SATIRLARI = [
    ["Ad", "Kurum", "Telefon", "E-posta"],
    ["Deniz Aktaş", "Aktaş Züccaciye", "", "deniz@aktas.test"],
    ["Ayşe Korkmaz", "Korkmaz Züccaciye", "", "aday01@ornek.test"],
    ["", "", "", ""],
]
KURUM_SATIRLARI = [
    ["Ad", "Sektör", "Şehir"],
    ["Aktaş Züccaciye", "Züccaciye", "İstanbul"],
    ["akın mobilya", "Mobilya", "Bursa"],
    ["Eksik Kurum", "", "Ankara"],
    ["AKTAŞ ZÜCCACİYE", "Züccaciye", "İzmir"],
]
KISI_SATIRLARI = [
    ["Ad", "Kurum", "Görevi", "Telefon", "E-posta"],
    ["Deniz Aktaş", "Akın Mobilya", "Satın alma uzmanı", "+90 555 111 22 33", "deniz@akin.test"],
    ["Kurumsuz Kişi", "", "", "", "kurumsuz@ornek.test"],
    ["Selin Akın", "Akın Mobilya", "", "", ""],
    ["Başka Biri", "", "", "", "KISI01@ornek.test"],
    ["Yabancı Kurumlu", "Olmayan Kurum", "", "", ""],
    ["", "Akın Mobilya", "", "", ""],
    ["Bozuk Posta", "", "", "", "adres-degil"],
    ["Deniz Aktaş 2", "", "", "", "deniz@akin.test"],
]
YENI_KURUM = [["Ad", "Sektör", "Şehir"], ["Yeni Ticaret", "Ticaret", "Adana"]]
YENI_KISI = [["Ad", "Kurum"], ["Yeni Kişi", "Akın Mobilya"]]


class AktarimTesti(CrmTesti):
    def setUp(self):
        super().setUp()
        self.kullanici = ORTAK

    def istek(self, yontem: str, yol: str, govde=None, sorgu=None):
        frappe.set_user(self.kullanici)
        durum, yanit, _ = sinama.cagir(yontem, yol, govde, sorgu)
        return durum, yanit

    def onizle(self, **govde):
        return self.istek("POST", "crm/ice-aktar/onizle", govde)

    def aktar(self, **govde):
        return self.istek("POST", "crm/ice-aktar", govde)

    def dosya_hatasi(self, **govde) -> list:
        durum, yanit = self.onizle(**govde)
        return [durum, yanit["kod"], yanit["mesaj"]]

    def kisiler(self) -> list[dict]:
        return self.istek("GET", "crm/kisiler")[1]["kisiler"]

    def kurumlar(self) -> list[dict]:
        return self.istek("GET", "crm/kurumlar")[1]["kurumlar"]


class TestSatirListesi(AktarimTesti):
    def test_satir_listesi_csv_ile_ayni_sonucu_verir(self):
        csv = "\r\n".join(";".join(s) for s in ADAY_SATIRLARI)
        durum, liste = self.onizle(satirlar=ADAY_SATIRLARI, kaynak="fuar")
        _, metin = self.onizle(csv=csv, kaynak="fuar")
        self.assertEqual(durum, 200, liste)
        self.assertEqual(liste, metin)
        self.assertEqual(
            [[s["sira"], s["ozet"], s["durum"]] for s in liste["satirlar"]],
            [[1, "Deniz Aktaş, Aktaş Züccaciye", "yeni"], [2, "Ayşe Korkmaz, Korkmaz Züccaciye", "mukerrer"]],
        )
        self.assertEqual(liste["cumle"], "1 aday eklenecek. 1 satır eklenmeyecek.")
        # `ozel_alanlar` satırdan okunan özel alan değerleridir. Özel alan sütunu olmayan dosyada boş listedir.
        self.assertEqual(
            sorted(liste["satirlar"][0]), ["ad", "cumle", "durum", "eposta", "kurum_adi", "ozel_alanlar", "ozet", "sira", "telefon"]
        )
        self.assertTrue(all(s["ozel_alanlar"] == [] for s in liste["satirlar"]))
        # İkisi de gelirse sunucu satır listesini kullanır.
        _, ikisi = self.onizle(satirlar=ADAY_SATIRLARI, csv="Ad;Kurum\r\nBaşka;Kurum", kaynak="fuar")
        self.assertEqual(ikisi, liste)

    def test_satir_listesiyle_aday_ekler_liste_verilmezse_aday_sayilir(self):
        once = len(self.istek("GET", "crm/adaylar")[1]["adaylar"])
        durum, sonuc = self.aktar(satirlar=ADAY_SATIRLARI, kaynak="fuar")
        self.assertEqual([durum, sonuc["cumle"]], [201, "1 adayı eklediniz. 1 satır eklenmedi."])
        self.assertEqual(len(self.istek("GET", "crm/adaylar")[1]["adaylar"]), once + 1)
        self.assertEqual(once + 1, 8)

    def test_dosyasiz_bozuk_ve_cok_uzun_istegi_reddeder(self):
        gecersiz = [400, "dosya-gecersiz"]
        self.assertEqual(self.dosya_hatasi(kaynak="fuar"), [*gecersiz, "Dosyanın satırlarını gönderin."])
        self.assertEqual(self.dosya_hatasi(satirlar=[["Ad", 5]], kaynak="fuar"), [*gecersiz, "Dosyanın her hücresi metin olmalı."])
        self.assertEqual(self.dosya_hatasi(satirlar=["Ad", "Kurum"], kaynak="fuar"), [*gecersiz, "Dosyanın her hücresi metin olmalı."])
        self.assertEqual(self.dosya_hatasi(satirlar="Ad;Kurum", kaynak="fuar"), [*gecersiz, "Dosyanın her hücresi metin olmalı."])
        uzun_hucre = [["Ad", "Kurum"], ["A", "x" * 501]]
        self.assertEqual(self.dosya_hatasi(satirlar=uzun_hucre, kaynak="fuar"), [*gecersiz, "Bir hücre en çok 500 harf olabilir."])
        self.assertEqual(self.dosya_hatasi(satirlar=[["Ad"] * 51], kaynak="fuar"), [*gecersiz, "Dosya en çok 50 sütun olabilir."])
        uzun = [["Ad", "Kurum"], *([f"Kişi {i}", "K"] for i in range(501))]
        self.assertEqual(self.dosya_hatasi(satirlar=uzun, kaynak="fuar"), [*gecersiz, "Dosya en çok 500 satır olabilir."])
        self.assertEqual(
            self.dosya_hatasi(satirlar=ADAY_SATIRLARI, kaynak="fuar", liste="firsat"),
            [400, "liste-gecersiz", "Liste aday, kisi ya da kurum olmalı."],
        )
        self.assertEqual(self.dosya_hatasi(satirlar=ADAY_SATIRLARI), [*gecersiz, "Adayların nereden geldiğini seçin."])

    def test_sinirlar_csv_metninde_de_uygulanir(self):
        gecersiz = [400, "dosya-gecersiz"]
        self.assertEqual(self.dosya_hatasi(csv="Ad;Kurum\r\nA;" + "x" * 501, kaynak="fuar"), [*gecersiz, "Bir hücre en çok 500 harf olabilir."])
        self.assertEqual(self.dosya_hatasi(csv=";".join(["Ad"] * 51), kaynak="fuar"), [*gecersiz, "Dosya en çok 50 sütun olabilir."])
        uzun = "Ad;Kurum\r\n" + "\r\n".join(f"Kişi {i};K" for i in range(501))
        self.assertEqual(self.dosya_hatasi(csv=uzun, kaynak="fuar"), [*gecersiz, "Dosya en çok 500 satır olabilir."])
        # 500 satır kabul edilir. Başlık satırı ve boş satır sayılmaz.
        tam = [["Ad", "Kurum"], *([f"Kişi {i}", "K"] for i in range(500)), ["", ""]]
        self.assertEqual(self.onizle(satirlar=tam, kaynak="fuar")[0], 200)

    def test_disa_aktarmada_formul_gibi_baslayan_hucre_etkisiz_kalir(self):
        self.aktar(liste="kurum", satirlar=[["Ad", "Sektör", "Şehir"], ["=SUM(A1)", "Ticaret", "Adana"]])
        durum, yanit = self.istek("GET", "crm/disa-aktar", sorgu={"tur": "kurum"})
        self.assertIn('"\'=SUM(A1)"', yanit.decode("utf-8"))


class TestKurumlar(AktarimTesti):
    def test_kurum_dosyasini_denetler_yeni_benzeri_olan_ve_hatali_satiri_ayirir(self):
        once = len(self.kurumlar())
        durum, veri = self.onizle(liste="kurum", satirlar=KURUM_SATIRLARI)
        self.assertEqual(durum, 200, veri)
        self.assertEqual(
            [[s["sira"], s["ozet"], s["durum"], s["cumle"]] for s in veri["satirlar"]],
            [
                [1, "Aktaş Züccaciye, Züccaciye, İstanbul", "yeni", "Bu kurum eklenecek."],
                [2, "akın mobilya, Mobilya, Bursa", "mukerrer", "Benzer bir kayıt zaten var."],
                [3, "Eksik Kurum, Ankara", "hatali", "Sektör alanını doldurun."],
                [4, "AKTAŞ ZÜCCACİYE, Züccaciye, İzmir", "mukerrer", "Bu satır dosyada iki kez var."],
            ],
        )
        self.assertEqual([veri["yeni_sayisi"], veri["mukerrer_sayisi"], veri["hatali_sayisi"]], [1, 2, 1])
        self.assertEqual(veri["cumle"], "1 kurum eklenecek. 3 satır eklenmeyecek.")
        # Kurum listesinde kurum adı boş metindir, e-posta ve telefon boştur.
        self.assertEqual([veri["satirlar"][0][a] for a in ("ad", "kurum_adi", "eposta", "telefon")], ["Aktaş Züccaciye", "", None, None])
        self.assertEqual([len(self.kurumlar()), once], [4, 4])

    def test_yeni_kurumu_ekler_ekleyen_ortak_satis_temsilcisi_olur(self):
        durum, sonuc = self.aktar(liste="kurum", satirlar=KURUM_SATIRLARI)
        self.assertEqual(durum, 201, sonuc)
        self.assertEqual(sonuc, {"eklenen_sayisi": 1, "atlanan_sayisi": 3, "cumle": "1 kurumu eklediniz. 3 satır eklenmedi."})
        liste = self.kurumlar()
        self.assertEqual(len(liste), 5)
        yeni = next(k for k in liste if k["ad"] == "Aktaş Züccaciye")
        self.assertEqual([yeni["sektor"], yeni["sehir"], yeni["kisi_sayisi"]], ["Züccaciye", "İstanbul", 0])
        # Eklenen kurumun geçmişine kayıt olayı yazılır.
        durum, ayrinti = self.istek("GET", f"crm/kurumlar/{yeni['kod']}")
        self.assertEqual([h["tur"] for h in ayrinti["hareketler"]], ["kayit"])
        # Başka ortak yeni kurumu görmez.
        self.kullanici = LIDER
        self.assertFalse(any(k["ad"] == "Aktaş Züccaciye" for k in self.kurumlar()))

    def test_baska_sorumluda_olan_adla_kurum_iki_kez_eklenmez(self):
        # "Bozkurt Yapı" başka ortağın kurumudur. Ortak bu kurumu göremez, bu yüzden satır yenidir.
        satirlar = [["Ad", "Sektör", "Şehir"], ["Bozkurt Yapı", "Yapı", "Ankara"]]
        self.assertEqual(self.aktar(liste="kurum", satirlar=satirlar)[1]["eklenen_sayisi"], 1)
        yeni = next(k for k in self.kurumlar() if k["ad"].startswith("Bozkurt Yapı"))
        self.assertEqual([yeni["ad"], yeni["sehir"]], ["Bozkurt Yapı (istoc-cozum-05)", "Ankara"])
        # İkinci içe aktarma aynı kurumu benzer kayıt sayar. Kurumun bilgisi değişmez.
        durum, sonuc = self.aktar(liste="kurum", satirlar=[["Ad", "Sektör", "Şehir"], ["Bozkurt Yapı", "Yapı", "Konya"]])
        self.assertEqual([sonuc["eklenen_sayisi"], sonuc["atlanan_sayisi"]], [0, 1])
        self.assertEqual(next(k for k in self.kurumlar() if k["kod"] == yeni["kod"])["sehir"], "Ankara")
        # Kişi dosyası kurumu yalın adıyla bulur.
        durum, veri = self.onizle(liste="kisi", satirlar=[["Ad", "Kurum"], ["Yeni Kişi", "Bozkurt Yapı"]])
        self.assertEqual(veri["satirlar"][0]["durum"], "yeni")

    def test_kurum_dosyasi_csv_olarak_da_okunur_kaynak_istemez(self):
        durum, veri = self.onizle(liste="kurum", csv="Kurum;Sektor;Sehir\r\nYeni Ticaret;Ticaret;Adana\r\n")
        self.assertEqual([durum, veri["yeni_sayisi"]], [200, 1])

    def test_basligi_eksik_ve_bos_kurum_dosyasini_reddeder(self):
        self.assertEqual(
            self.dosya_hatasi(liste="kurum", satirlar=[["Ad", "Şehir"], ["A", "B"]]),
            [400, "dosya-gecersiz", 'Dosyanın ilk satırında "Ad", "Sektör" ve "Şehir" başlıkları olmalı.'],
        )
        self.assertEqual(
            self.dosya_hatasi(liste="kurum", satirlar=[["Ad", "Sektör", "Şehir"]]), [400, "dosya-gecersiz", "Dosyada kurum satırı yok."]
        )


class TestKisiler(AktarimTesti):
    def test_kisi_dosyasini_denetler_her_satirin_sonucunu_cumleyle_soyler(self):
        once = len(self.kisiler())
        durum, veri = self.onizle(liste="kisi", satirlar=KISI_SATIRLARI)
        self.assertEqual(durum, 200, veri)
        self.assertEqual(
            [[s["sira"], s["ozet"], s["durum"], s["cumle"]] for s in veri["satirlar"]],
            [
                [1, "Deniz Aktaş, Akın Mobilya", "yeni", "Bu kişi eklenecek."],
                [2, "Kurumsuz Kişi", "yeni", "Bu kişi eklenecek."],
                [3, "Selin Akın, Akın Mobilya", "mukerrer", "Benzer bir kayıt zaten var."],
                # Adres büyük harfle yazılmıştır. Karşılaştırma Türkçe kurala göre yapılmaz, bu yüzden eşleşir.
                [4, "Başka Biri", "mukerrer", "Benzer bir kayıt zaten var."],
                [5, "Yabancı Kurumlu, Olmayan Kurum", "hatali", "“Olmayan Kurum” adlı kurum kayıtlı değil. Önce kurumu ekleyin."],
                [6, "Akın Mobilya", "hatali", "Ad ve soyad alanını doldurun."],
                [7, "Bozuk Posta", "hatali", "E-posta alanını düzeltin."],
                [8, "Deniz Aktaş 2", "mukerrer", "Bu satır dosyada iki kez var."],
            ],
        )
        self.assertEqual([veri["yeni_sayisi"], veri["mukerrer_sayisi"], veri["hatali_sayisi"]], [2, 3, 3])
        self.assertEqual(veri["cumle"], "2 kişi eklenecek. 6 satır eklenmeyecek.")
        ilk = veri["satirlar"][0]
        self.assertEqual(
            [ilk[a] for a in ("ad", "kurum_adi", "telefon", "eposta")], ["Deniz Aktaş", "Akın Mobilya", "+90 555 111 22 33", "deniz@akin.test"]
        )
        self.assertEqual(len(self.kisiler()), once)

    def test_yeni_kisileri_ekler_ve_kurumuna_baglar(self):
        once = len(self.kisiler())
        durum, sonuc = self.aktar(liste="kisi", satirlar=KISI_SATIRLARI)
        self.assertEqual(durum, 201, sonuc)
        self.assertEqual(sonuc, {"eklenen_sayisi": 2, "atlanan_sayisi": 6, "cumle": "2 kişiyi eklediniz. 6 satır eklenmedi."})
        liste = self.kisiler()
        self.assertEqual(len(liste), once + 2)
        deniz = next(k for k in liste if k["ad"] == "Deniz Aktaş")
        self.assertEqual(
            [deniz[a] for a in ("kurum_kodu", "kurum_adi", "unvan", "telefon", "eposta")],
            ["KRM-0001", "Akın Mobilya", "Satın alma uzmanı", "+90 555 111 22 33", "deniz@akin.test"],
        )
        self.assertIsNone(next(k for k in liste if k["ad"] == "Kurumsuz Kişi")["kurum_kodu"])
        durum, kurum = self.istek("GET", "crm/kurumlar/KRM-0001")
        self.assertTrue(any(k["ad"] == "Deniz Aktaş" for k in kurum["kisiler"]))
        durum, ayrinti = self.istek("GET", f"crm/kisiler/{deniz['kod']}")
        self.assertEqual([h["tur"] for h in ayrinti["hareketler"]], ["kayit"])

    def test_basligi_eksik_ve_bos_kisi_dosyasini_reddeder(self):
        self.assertEqual(
            self.dosya_hatasi(liste="kisi", csv="İsim;Şirket\r\nA;B"), [400, "dosya-gecersiz", 'Dosyanın ilk satırında "Ad" başlığı olmalı.']
        )
        self.assertEqual(self.dosya_hatasi(liste="kisi", csv="Ad;Kurum\r\n"), [400, "dosya-gecersiz", "Dosyada kişi satırı yok."])


class TestSatisTemsilcisiVeIzin(AktarimTesti):
    def test_personel_onizlemeyi_temsilci_secmeden_gorur_eklemek_icin_temsilci_secer(self):
        self.kullanici = OPERASYON
        for liste, satirlar in (("kurum", YENI_KURUM), ("kisi", YENI_KISI)):
            self.assertEqual(self.onizle(liste=liste, satirlar=satirlar)[0], 200)
            durum, yanit = self.aktar(liste=liste, satirlar=satirlar)
            self.assertEqual([durum, yanit["kod"], yanit["mesaj"]], [400, "dosya-gecersiz", "Satış temsilcisini seçin."])
        self.assertEqual(self.aktar(liste="kurum", satirlar=YENI_KURUM, sahip_kodu="istoc-cozum-05")[0], 201)
        self.assertEqual(self.aktar(liste="kisi", satirlar=YENI_KISI, sahip_kodu="istoc-cozum-05")[0], 201)
        self.kullanici = ORTAK
        self.assertTrue(any(k["ad"] == "Yeni Ticaret" for k in self.kurumlar()))
        self.assertEqual(next(k for k in self.kisiler() if k["ad"] == "Yeni Kişi")["kurum_kodu"], "KRM-0001")

    def test_kisinin_kurumu_secilen_temsilcinin_kurumlarinda_aranir(self):
        self.kullanici = SAHIP
        # Akın Mobilya başka ortağın kurumudur. Bu temsilci için kayıtlı değildir.
        durum, veri = self.onizle(liste="kisi", satirlar=YENI_KISI, sahip_kodu="istoc-cozum-03")
        self.assertEqual(
            [veri["satirlar"][0]["durum"], veri["satirlar"][0]["cumle"]],
            ["hatali", "“Akın Mobilya” adlı kurum kayıtlı değil. Önce kurumu ekleyin."],
        )

    def test_muhasebe_kisi_ve_kurum_ekleyemez(self):
        self.kullanici = MUHASEBE
        durum, yanit = self.aktar(liste="kurum", satirlar=YENI_KURUM)
        self.assertEqual([durum, yanit["kod"]], [403, "salt-okur"])
        self.assertEqual(self.onizle(liste="kurum", satirlar=YENI_KURUM)[0], 200)

    def test_ice_aktarma_denetim_kaydina_yazilir(self):
        self.aktar(liste="kurum", satirlar=YENI_KURUM)
        self.aktar(liste="kisi", satirlar=YENI_KISI)
        self.kullanici = SAHIP
        durum, veri = self.istek("GET", "crm/denetim-kaydi", sorgu={"eylem": "ice-aktarma"})
        cumleler = [k["cumle"] for k in veri["kayitlar"]]
        self.assertIn("Seda Özdemir dosyadan 1 kurum ekledi.", cumleler)
        self.assertIn("Seda Özdemir dosyadan 1 kişi ekledi.", cumleler)

    def test_form_semasi_personelde_temsilci_sorar_ortakta_bostur(self):
        durum, yanit = self.istek("GET", "crm/sema/ice-aktar-kayit")
        self.assertEqual(yanit["sema"], {"type": "object", "required": [], "properties": {}})
        self.kullanici = OPERASYON
        sema = self.istek("GET", "crm/sema/ice-aktar-kayit")[1]["sema"]
        self.assertEqual([sema["required"], list(sema["properties"])], [["sahip_kodu"], ["sahip_kodu"]])
        alan = sema["properties"]["sahip_kodu"]
        self.assertEqual(
            [alan["title"], alan["x-arama"], alan["x-yardim"]],
            ["Satış temsilcisi", True, "Bu kayıtların satış temsilcisini seçin. Kayıtları bu kişi görür."],
        )


class TestProjeYalitimi(AktarimTesti):
    """İçe aktarma ve özel alan değerleri çağıranın projesinde kalır."""

    def setUp(self):
        super().setUp()
        self.ikinci = sinama.ikinci_proje_kur()

    def test_personel_baska_projenin_temsilcisini_secemez(self):
        self.kullanici = OPERASYON
        for liste, satirlar in (("kurum", YENI_KURUM), ("kisi", [["Ad"], ["Yeni Kişi"]])):
            durum, yanit = self.aktar(liste=liste, satirlar=satirlar, sahip_kodu="segika-cozum-01")
            self.assertEqual([durum, yanit["mesaj"]], [400, "Satış temsilcisini seçin."], liste)
            durum, yanit = self.aktar(liste=liste, satirlar=satirlar, sahip_kodu=self.ikinci["ortak"])
            self.assertEqual(durum, 400, liste)
        durum, yanit = self.aktar(satirlar=ADAY_SATIRLARI, kaynak="fuar", sahip_kodu="segika-cozum-01")
        self.assertEqual(durum, 400)

    def test_iki_projenin_ayni_adli_kayitlari_birbirini_etkilemez(self):
        # İkinci projenin ortağı birinci projedeki kurumla aynı adı taşıyan kurumu ve aynı adresli kişiyi ekler.
        self.kullanici = self.ikinci["ortak"]
        durum, veri = self.onizle(liste="kurum", satirlar=[["Ad", "Sektör", "Şehir"], ["Akın Mobilya", "Mobilya", "Bursa"]])
        # Öteki projenin kurumu benzer kayıt sayılmaz. Yanıt öteki projenin kaydını ele vermez.
        self.assertEqual([veri["satirlar"][0]["durum"], veri["satirlar"][0]["cumle"]], ["yeni", "Bu kurum eklenecek."])
        durum, veri = self.onizle(liste="kisi", satirlar=[["Ad", "Kurum", "E-posta"], ["Selin Akın", "", "kisi01@ornek.test"]])
        self.assertEqual(veri["satirlar"][0]["durum"], "yeni")
        # Öteki projenin kurumuna kişi bağlanamaz.
        durum, veri = self.onizle(liste="kisi", satirlar=YENI_KISI)
        self.assertEqual(veri["satirlar"][0]["cumle"], "“Akın Mobilya” adlı kurum kayıtlı değil. Önce kurumu ekleyin.")
        self.assertEqual(self.aktar(liste="kurum", satirlar=[["Ad", "Sektör", "Şehir"], ["Akın Mobilya", "Mobilya", "Bursa"]])[0], 201)
        self.assertEqual(self.aktar(liste="kisi", satirlar=[["Ad", "E-posta"], ["Segika Kişisi", "segika.kisi@ornek.test"]])[0], 201)
        # Birinci projenin kullanıcıları yeni kayıtları görmez. Kendi kurumları değişmez.
        for kullanici in (SAHIP, ORTAK):
            self.kullanici = kullanici
            self.assertFalse(any(k["ad"] == "Segika Kişisi" for k in self.kisiler()))
            self.assertEqual(len([k for k in self.kurumlar() if k["ad"].startswith("Akın Mobilya")]), 1)
        self.kullanici = ORTAK
        self.assertEqual(self.istek("GET", "crm/kurumlar/KRM-0001")[1]["kurum"]["sehir"], "Bursa")

    def test_ozel_alan_degeri_ve_duzenleme_oteki_projeye_kapalidir(self):
        self.kullanici = SAHIP
        self.istek("POST", "crm/ozel-alanlar", {"alanlar": {"etiket": "Vergi dairesi", "tur": "metin", "hedef": "kurum"}})
        self.kullanici = ORTAK
        kurum = self.istek("GET", "crm/kurumlar/KRM-0001")[1]["kurum"]
        govde = {"alanlar": {**kurum["form_degerleri"], "vergi_dairesi": "Gizli Daire"}, "surum": kurum["surum"]}
        self.assertEqual(self.istek("PATCH", "crm/kurumlar/KRM-0001", govde)[0], 200)
        kisi = self.istek("GET", "crm/kisiler/KSI-0001")[1]["kisi"]
        for kullanici in self.ikinci.values():
            self.kullanici = kullanici
            # Öteki projenin kullanıcısı kaydı okuyamaz ve değiştiremez.
            self.assertEqual(self.istek("GET", "crm/kurumlar/KRM-0001")[0], 404)
            self.assertEqual(self.istek("PATCH", "crm/kurumlar/KRM-0001", govde)[0], 404)
            self.assertEqual(self.istek("PATCH", "crm/kisiler/KSI-0001", {"alanlar": {"ad": "Sızma"}, "surum": kisi["surum"]})[0], 404)
            for tur in ("kurum", "kisi", "firsat"):
                durum, dosya = self.istek("GET", "crm/disa-aktar", sorgu={"tur": tur})
                self.assertNotIn("Gizli Daire", dosya.decode("utf-8"))
                self.assertNotIn("Akın Mobilya", dosya.decode("utf-8"))
        self.assertEqual(frappe.db.get_value("Contact", {"sp_kod": "KSI-0001"}, "first_name"), "Selin")


class TestSegmentAktarimi(AktarimTesti):
    def test_kaynak_etiketi_ve_unvan_ayri_yazilir(self):
        durum, sonuc = self.aktar(
            kaynak="fuar",
            liste="aday",
            satirlar=[
                ["Ad", "E-posta", "Unvan", "Etiket"],
                ["Örnek Kayıt", "segment@example.test", "Genel Müdür", "Alıcı Kırtasiye"],
            ],
        )
        self.assertEqual(durum, 201, sonuc)
        aday = next(a for a in self.istek("GET", "crm/adaylar")[1]["adaylar"] if a["eposta"] == "segment@example.test")
        self.assertEqual((aday["unvan"], aday["taraf"], aday["sektor"]), ("Genel Müdür", "Alıcı", "Kırtasiye"))
