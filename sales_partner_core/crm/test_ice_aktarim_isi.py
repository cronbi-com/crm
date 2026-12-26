"""Sütun eşlemesinin, örnek dosyanın ve büyük dosya aktarımının testleri.

Kabul cümlesi: Kullanıcı başlıkları farklı yazılmış büyük dosyayı aktarır. Sunucu tanımadığı sütunu söyler.
İş arka planda sürer. Yarıda kalan iş yeniden başlayınca çift kayıt açılmaz.
"""

import io
from unittest.mock import patch

import frappe
from openpyxl import load_workbook

from sales_partner_core import sinama
from sales_partner_core.crm import aktarim, aktarim_isi
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, ORTAK, SAHIP
from sales_partner_core.crm.test_ice_aktarim_liste import AktarimTesti

BASLIKLAR = ["Müşteri Adı", "FİRMA", "Cep Tel", "Mail", "Not"]
ESLEME = ["ad", "kurum_adi", "telefon", "eposta", None]
NOKTA = "sp_is_testi"


def satir(i: int) -> list[str]:
    return [f"Aktarılan Kişi {i}", f"Aktarılan Kurum {i}", "", f"aktarilan{i}@ornek.test", "atlanır"]


class IsTesti(AktarimTesti):
    def setUp(self):
        super().setUp()
        self.sira: list[dict] = []
        # Gerçek kuyruk kullanılmaz. İş, test isteyince aynı süreçte çalışır.
        for hedef, ad, yerine in (
            (frappe, "enqueue", lambda yol, **k: self.sira.append({"yol": yol, **k})),
            (aktarim_isi, "_isci_var", lambda s: self.isci_var),
        ):
            yama = patch.object(hedef, ad, yerine)
            yama.start()
            self.addCleanup(yama.stop)
        self.isci_var = True

    def baslat(self, satirlar, **ek):
        govde = {"liste": "aday", "kaynak": "fuar", "satirlar": [BASLIKLAR, *satirlar], "esleme": ESLEME, "dosya_adi": "liste.xlsx", **ek}
        return self.istek("POST", "crm/ice-aktar/isler", govde)

    def calistir(self, is_=None):
        """Sıradaki işi çalıştırır. Kesinleştirme testin geri alma noktasını bozmaz."""
        is_ = is_ or self.sira.pop(0)
        geri_al = frappe.db.rollback
        frappe.db.savepoint(NOKTA)
        with (
            patch.object(frappe.db, "commit", lambda: frappe.db.savepoint(NOKTA)),
            patch.object(frappe.db, "rollback", lambda *, save_point=None, **_: geri_al(save_point=save_point or NOKTA)),
        ):
            aktarim_isi.calistir(is_["kod"], is_["deneme"])

    def oku(self, kod):
        return self.istek("GET", f"crm/ice-aktar/isler/{kod}")

    def sayi(self) -> int:
        return frappe.db.count("CRM Lead", {"email": ("like", "aktarilan%@ornek.test")})


class TestSutunlar(AktarimTesti):
    def sutunlar(self, basliklar, **ek):
        return self.istek("POST", "crm/ice-aktar/sutunlar", {"liste": "aday", "satirlar": [basliklar, satir(1)], **ek})

    def test_yaygin_basliklar_onerilir_ve_taninmayan_sutun_soylenir(self):
        durum, yanit = self.sutunlar(BASLIKLAR)
        self.assertEqual(durum, 200, yanit)
        self.assertEqual([s["alan"] for s in yanit["sutunlar"]], ESLEME)
        self.assertEqual({s["durum"] for s in yanit["sutunlar"][:4]}, {"onerilen"})
        self.assertEqual(yanit["sutunlar"][4], {"sira": 5, "baslik": "Not", "ornek": "atlanır", "alan": None, "durum": "taninmayan"})
        self.assertEqual(yanit["cumle"], "Dosyada 5 sütun var. Şu sütunları tanımadık: Not.")
        self.assertEqual(
            [(a["kod"], a["zorunlu"]) for a in yanit["alanlar"][:4]],
            [("ad", True), ("kurum_adi", False), ("telefon", False), ("eposta", False)],
        )

    def test_listenin_kendi_basligi_oneriden_once_gelir(self):
        _, yanit = self.sutunlar(["Cep Tel", "Ad", "Telefon"])
        self.assertEqual([(s["alan"], s["durum"]) for s in yanit["sutunlar"]], [(None, "taninmayan"), ("ad", "taninan"), ("telefon", "taninan")])

    def test_kisi_ve_kurum_listesi_kendi_alanlarini_onerir(self):
        _, kisi = self.sutunlar(["İsim", "Şirket", "Ünvan"], liste="kisi")
        self.assertEqual([s["alan"] for s in kisi["sutunlar"]], ["ad", "kurum_adi", "unvan"])
        _, kurum = self.sutunlar(["Firma Adı", "Faaliyet Alanı", "İl"], liste="kurum")
        self.assertEqual([s["alan"] for s in kurum["sutunlar"]], ["ad", "sektor", "sehir"])

    def test_secilen_esleme_onizlemede_ve_aktarimda_kullanilir(self):
        govde = {"kaynak": "fuar", "satirlar": [BASLIKLAR, satir(1)], "esleme": ESLEME}
        durum, yanit = self.onizle(**govde)
        self.assertEqual(durum, 200, yanit)
        self.assertEqual([yanit["satirlar"][0][a] for a in ("ad", "eposta", "durum")], ["Aktarılan Kişi 1", "aktarilan1@ornek.test", "yeni"])
        durum, yanit = self.aktar(**govde)
        self.assertEqual((durum, yanit["eklenen_sayisi"]), (201, 1))

    def test_yanlis_esleme_reddedilir(self):
        def hata(esleme):
            durum, yanit = self.onizle(kaynak="fuar", satirlar=[BASLIKLAR, satir(1)], esleme=esleme)
            self.assertEqual((durum, yanit["kod"]), (400, "esleme-gecersiz"))
            return yanit["mesaj"]

        self.assertEqual(hata(["ad", "ad"]), "“Ad” alanını iki sütun için seçtiniz. Birini değiştirin.")
        self.assertEqual(hata([None, "kurum_adi"]), "“Ad” alanı için bir sütun seçin.")
        self.assertIn("bu listede yok", hata(["ad", "sahip_kodu"]))
        self.assertIn("yeniden seçin", hata("ad"))
        self.assertIn("yeniden seçin", hata([1]))

    def test_yetkisiz_kullanici_ve_yanlis_liste(self):
        self.assertEqual(self.sutunlar(BASLIKLAR, liste="firsat")[0], 400)
        self.assertEqual(self.sutunlar(BASLIKLAR, satirlar=[])[0], 400)
        self.kullanici = MUHASEBE
        self.assertEqual(self.sutunlar(BASLIKLAR)[0], 403)
        self.assertEqual(self.istek("GET", "crm/ice-aktar/sablon")[0], 403)
        self.kullanici = "Guest"
        self.assertEqual(self.sutunlar(BASLIKLAR)[0], 401)


class TestSablon(AktarimTesti):
    def dosya(self, liste, bicim):
        frappe.set_user(self.kullanici)
        return sinama.cagir("GET", "crm/ice-aktar/sablon", sorgu={"liste": liste, "bicim": bicim})

    def test_ornek_dosya_butun_sutunlari_tanitir_ve_ornek_satir_eklenmez(self):
        for liste in ("aday", "kisi", "kurum"):
            durum, baytlar, basliklar = self.dosya(liste, "xlsx")
            self.assertEqual(durum, 200)
            self.assertIn("ornek-", basliklar["Content-Disposition"])
            excel = [["" if h is None else str(h) for h in s] for s in load_workbook(io.BytesIO(baytlar)).active.iter_rows(values_only=True)]
            _, csv, _ = self.dosya(liste, "csv")
            _, sutunlar = self.istek("POST", "crm/ice-aktar/sutunlar", {"liste": liste, "satirlar": excel})
            self.assertEqual({s["durum"] for s in sutunlar["sutunlar"]}, {"taninan"}, liste)
            for govde in ({"satirlar": excel}, {"csv": csv.decode()}):
                durum, yanit = self.onizle(liste=liste, kaynak="fuar", **govde)
                self.assertEqual(durum, 200, yanit)
                self.assertEqual([s["cumle"] for s in yanit["satirlar"]], ["Bu satır şablondaki örnek satırdır. Eklenmeyecek."])

    def test_yanlis_bicim_ve_liste(self):
        self.assertEqual(self.dosya("aday", "pdf")[0], 400)
        self.assertEqual(self.dosya("firsat", "csv")[0], 400)


class TestArkaPlanIsi(IsTesti):
    def test_is_sirada_baslar_biter_ve_satirlari_siler(self):
        satirlar = [*(satir(i) for i in range(120)), satir(5), ["", "Adsız Kurum", "", "x@ornek.test", ""]]
        durum, yanit = self.baslat(satirlar)
        self.assertEqual(durum, 202, yanit)
        self.assertEqual([yanit["durum"], yanit["toplam"], yanit["yuzde"], yanit["dosya_adi"]], ["bekliyor", 122, 0, "liste.xlsx"])
        self.assertEqual(self.sayi(), 0)
        self.assertEqual(self.sira[0]["queue"], "long")
        self.assertTrue(self.sira[0]["enqueue_after_commit"])
        # Atlanan sütunun verisi sunucuda saklanmaz.
        self.assertEqual(len(aktarim_isi._ac(frappe.db.get_value(aktarim_isi.TABLO, yanit["kod"], "veri"))[0]), 4)

        self.calistir()
        _, bitti = self.oku(yanit["kod"])
        self.assertEqual(
            [bitti[a] for a in ("durum", "yuzde", "eklenen_sayisi", "mukerrer_sayisi", "hatali_sayisi")], ["bitti", 100, 120, 1, 1]
        )
        self.assertEqual(bitti["cumle"], "120 adayı eklediniz. 2 satır eklenmedi.")
        self.assertEqual([(s["sira"], s["durum"]) for s in bitti["sorunlar"]], [(121, "mukerrer"), (122, "hatali")])
        self.assertEqual(self.sayi(), 120)
        self.assertIsNone(frappe.db.get_value(aktarim_isi.TABLO, yanit["kod"], "veri"))
        self.assertEqual([i["kod"] for i in self.istek("GET", "crm/ice-aktar/isler", sorgu={"liste": "aday"})[1]["isler"]], [yanit["kod"]])
        self.assertEqual(self.istek("GET", "crm/ice-aktar/isler", sorgu={"liste": "kurum"})[1]["isler"], [])

    def test_yarida_kalan_is_surer_ve_cift_kayit_acmaz(self):
        _, yanit = self.baslat([satir(i) for i in range(130)])
        gercek = aktarim.LISTE_KURALLARI["aday"]["ekle"]
        sayac = {"n": 0}

        def bozulan(*a):
            sayac["n"] += 1
            if sayac["n"] == 75:
                raise frappe.QueryDeadlockError
            return gercek(*a)

        with patch.dict(aktarim.LISTE_KURALLARI["aday"], {"ekle": bozulan}):
            self.calistir()
        _, durdu = self.oku(yanit["kod"])
        # İkinci parça bütünüyle geri alınır. İlerleme ve kayıt sayısı aynıdır.
        self.assertEqual([durdu["durum"], durdu["islenen"], self.sayi()], ["durdu", 50, 50])
        self.assertIn("yeniden eklenmez", durdu["cumle"])
        # Aynı dosya yeniden yollanınca yeni iş açılmaz.
        self.assertEqual(self.baslat([satir(i) for i in range(130)])[1]["kod"], yanit["kod"])
        self.assertEqual(self.sira, [])

        durum, _ = self.istek("POST", f"crm/ice-aktar/isler/{yanit['kod']}/devam")
        self.assertEqual(durum, 202)
        yeni_is = self.sira.pop(0)
        # Kuyrukta kalan eski deneme çalışırsa hiçbir iş yapmaz.
        self.calistir({"kod": yanit["kod"], "deneme": 1})
        self.assertEqual(self.sayi(), 50)
        self.calistir(yeni_is)
        _, bitti = self.oku(yanit["kod"])
        self.assertEqual([bitti["durum"], bitti["eklenen_sayisi"], bitti["mukerrer_sayisi"], self.sayi()], ["bitti", 130, 0, 130])
        # Biten iş yeniden başlamaz.
        self.istek("POST", f"crm/ice-aktar/isler/{yanit['kod']}/devam")
        self.assertEqual(self.sira, [])

    def test_iscisi_olen_is_durdu_gorunur_ve_calisan_is_ikinci_dosyayi_bekletir(self):
        _, yanit = self.baslat([satir(1)])
        durum, ikinci = self.baslat([satir(2)])
        self.assertEqual((durum, ikinci["kod"]), (409, "aktarim-suruyor"))
        self.isci_var = False
        self.assertEqual(self.oku(yanit["kod"])[1]["durum"], "durdu")
        self.assertEqual(self.baslat([satir(2)])[0], 202)

    def birak(self, kod):
        return self.istek("POST", f"crm/ice-aktar/isler/{kod}/birak")

    def test_birakilan_isin_satirlari_hemen_silinir_eklenen_kayitlar_kalir(self):
        satirlar = [["", "Gizli Kurum", "", "gizli@ornek.test", ""], *(satir(i) for i in range(60))]
        _, yanit = self.baslat(satirlar)
        gercek = aktarim.LISTE_KURALLARI["aday"]["ekle"]

        def bozulan(d, alanlar, baglam):
            if alanlar["ad"].endswith(" 30"):
                raise frappe.QueryDeadlockError
            return gercek(d, alanlar, baglam)

        with patch.dict(aktarim.LISTE_KURALLARI["aday"], {"ekle": bozulan}):
            self.calistir()
        self.assertEqual(self.oku(yanit["kod"])[1]["durum"], "durdu")
        self.assertTrue(frappe.db.get_value(aktarim_isi.TABLO, yanit["kod"], "veri"))

        durum, birakilan = self.birak(yanit["kod"])
        self.assertEqual([durum, birakilan["durum"], birakilan["eklenen_sayisi"], self.sayi()], [200, "birakildi", 24, 24])
        self.assertEqual(birakilan["cumle"], "Aktarımı bıraktınız. Eklediğiniz 24 aday duruyor. Dosyanın satırları silindi.")
        kayit = frappe.db.get_value(aktarim_isi.TABLO, yanit["kod"], ["veri", "tekil_anahtar", "sorunlar"], as_dict=True)
        # Eklenmeyen satırların adları da dosyanın kişisel bilgisidir.
        self.assertEqual([kayit.veri, kayit.tekil_anahtar, kayit.sorunlar], [None, None, None])
        self.assertTrue(frappe.db.exists("SP CRM Denetim", {"cumle": ("like", "%aktarımını bıraktı%")}))
        # Bırakılan iş sürmez. İkinci basış aynı sonucu verir. Kullanıcı aynı dosyayı yeniden yollayabilir.
        self.assertEqual(self.istek("POST", f"crm/ice-aktar/isler/{yanit['kod']}/devam")[1]["durum"], "birakildi")
        self.assertEqual(self.sira, [])
        self.assertEqual(self.birak(yanit["kod"])[1], birakilan)
        self.assertNotEqual(self.baslat(satirlar)[1]["kod"], yanit["kod"])

    def test_sirada_bekleyen_is_birakilir_ve_isci_kayit_eklemez(self):
        _, yanit = self.baslat([satir(1)])
        self.assertEqual(self.birak(yanit["kod"])[1]["cumle"], "Aktarımı bıraktınız. Hiç kayıt eklenmedi. Dosyanın satırları silindi.")
        self.calistir()
        self.assertEqual([self.oku(yanit["kod"])[1]["durum"], self.sayi()], ["birakildi", 0])

    def test_calisan_is_birakilinca_isci_siradaki_parcada_durur(self):
        _, yanit = self.baslat([satir(i) for i in range(60)])
        geri_al, kesinlesen = frappe.db.rollback, []

        def kesinlestir():
            kesinlesen.append(1)
            if len(kesinlesen) == 2:  # İlk parça bitti. Kullanıcı bu anda bırakır.
                self.assertEqual(self.birak(yanit["kod"])[0], 200)
            frappe.db.savepoint(NOKTA)

        is_ = self.sira.pop(0)
        frappe.db.savepoint(NOKTA)
        with (
            patch.object(frappe.db, "commit", kesinlestir),
            patch.object(frappe.db, "rollback", lambda *, save_point=None, **_: geri_al(save_point=save_point or NOKTA)),
        ):
            aktarim_isi.calistir(is_["kod"], is_["deneme"])
        _, birakilan = self.oku(yanit["kod"])
        self.assertEqual([birakilan["durum"], birakilan["eklenen_sayisi"], self.sayi()], ["birakildi", 25, 25])
        self.assertIsNone(frappe.db.get_value(aktarim_isi.TABLO, yanit["kod"], "veri"))

    def test_biten_is_birakilmaz_ve_isi_baskasi_birakamaz(self):
        _, yanit = self.baslat([satir(1)])
        for kullanici, beklenen in ((LIDER, 404), (SAHIP, 404), (MUHASEBE, 403)):
            self.kullanici = kullanici
            self.assertEqual(self.birak(yanit["kod"])[0], beklenen, kullanici)
        self.kullanici = ORTAK
        self.assertEqual(self.birak("olmayan")[0], 404)
        self.calistir()
        durum, hata = self.birak(yanit["kod"])
        self.assertEqual([durum, hata["kod"]], [409, "aktarim-bitti"])
        self.assertEqual(self.oku(yanit["kod"])[1]["durum"], "bitti")

    def test_reddedilen_satir_isi_durdurmaz(self):
        _, yanit = self.baslat([satir(1), satir(2), satir(3)])
        gercek = aktarim.LISTE_KURALLARI["aday"]["ekle"]

        def reddeden(d, alanlar, baglam):
            if alanlar["ad"].endswith("2"):
                raise frappe.ValidationError("gizli ayrıntı")
            return gercek(d, alanlar, baglam)

        with patch.dict(aktarim.LISTE_KURALLARI["aday"], {"ekle": reddeden}):
            self.calistir()
        _, bitti = self.oku(yanit["kod"])
        self.assertEqual([bitti["eklenen_sayisi"], bitti["hatali_sayisi"]], [2, 1])
        self.assertEqual(bitti["sorunlar"][0]["cumle"], "Bu satır eklenemedi. Bilgileri kontrol edin.")

    def test_kisi_ve_kurum_dosyasi_arka_planda_eklenir(self):
        _, kurum = self.baslat([["Yeni Bir Ticaret", "Ticaret", "Adana"]], liste="kurum", esleme=["ad", "sektor", "sehir"])
        self.calistir()
        self.assertEqual(self.oku(kurum["kod"])[1]["cumle"], "1 kurumu eklediniz. 0 satır eklenmedi.")
        _, kisi = self.baslat([["Yeni Bir Kişi", "Yeni Bir Ticaret", "yenibir@ornek.test"]], liste="kisi", esleme=["ad", "kurum_adi", "eposta"])
        self.calistir()
        self.assertEqual(self.oku(kisi["kod"])[1]["eklenen_sayisi"], 1)

    def test_yonetim_temsilciyi_secer_ve_temsilciye_tek_bildirim_gider(self):
        self.kullanici = SAHIP
        self.assertEqual(self.baslat([satir(1)])[0], 400)
        _, yanit = self.baslat([satir(1), satir(2)], sahip_kodu="istoc-cozum-05")
        self.calistir()
        self.assertEqual(self.oku(yanit["kod"])[1]["eklenen_sayisi"], 2)
        self.assertEqual(set(frappe.get_all("CRM Lead", {"email": ("like", "aktarilan%")}, pluck="lead_owner")), {ORTAK})
        cumleler = frappe.get_all("SP CRM Bildirim", {"alici": ORTAK, "cumle": ("like", "%sizin adınıza 2 aday kaydetti.")}, pluck="name")
        self.assertEqual(len(cumleler), 1)

    def test_isi_yalniz_baslatan_kullanici_gorur(self):
        _, yanit = self.baslat([satir(1)])
        for kullanici in (LIDER, SAHIP):
            self.kullanici = kullanici
            self.assertEqual(self.oku(yanit["kod"])[0], 404)
            self.assertEqual(self.istek("POST", f"crm/ice-aktar/isler/{yanit['kod']}/devam")[0], 404)
        self.kullanici = MUHASEBE
        for yontem, yol in (("GET", "isler"), ("POST", "isler"), ("GET", f"isler/{yanit['kod']}")):
            self.assertEqual(self.istek(yontem, f"crm/ice-aktar/{yol}", {} if yontem == "POST" else None)[0], 403)

    def test_projesi_degisen_kullanici_eski_isi_gormez_ve_is_eklemez(self):
        _, yanit = self.baslat([satir(1)])
        # Kullanıcı başka projeye geçti. İş eski projede kalır.
        frappe.set_user("Administrator")
        if not frappe.db.exists("SP Proje", "segika"):
            frappe.get_doc({"doctype": "SP Proje", "kod": "segika", "ad": "Segika"}).insert()
        frappe.db.set_value("SP Kullanici Profili", {"kullanici": ORTAK}, "proje", "segika")
        self.assertEqual(self.oku(yanit["kod"])[0], 404)
        self.calistir()
        self.assertEqual([frappe.db.get_value(aktarim_isi.TABLO, yanit["kod"], "durum"), self.sayi()], ["durdu", 0])

    def test_sinirlar(self):
        self.assertEqual(self.baslat([])[1]["mesaj"], "Dosyada aday satırı yok.")
        with patch.object(aktarim_isi, "EN_COK_IS_SATIRI", 2):
            self.assertEqual(self.baslat([satir(i) for i in range(3)])[1]["mesaj"], "Dosya en çok 2 satır olabilir. Dosyayı bölün.")
        with patch.object(aktarim_isi, "EN_COK_HARF", 10):
            self.assertEqual(self.baslat([satir(1)])[1]["mesaj"], "Dosya çok büyük. Dosyayı bölün.")
        self.assertEqual(self.baslat([satir(1)], esleme=["ad", "ad"])[1]["kod"], "esleme-gecersiz")
