"""CRM uçlarının testleri.

Kabul cümlesi: Ortak yalnız kendi adaylarını, fırsatlarını, kişilerini, kurumlarını ve
görevlerini görür. Sayıları ve toplamları sunucu verir. Eski sürümle yazma reddedilir.

Beklenen sayılar ön yüzün örnek API testlerinden alındı. Kaynak: sales-partner-web deposundaki
`src/baglanti/api/mock/crm.test.ts` dosyası. Örnek veri `crm/tohum.py` ile yüklenir.

Çalıştırma: `bench --site <site> run-tests --app sales_partner_core`
Testler işlevleri oturumdaki kullanıcıyla çağırır. Böylece Frappe'nin izin denetimi de çalışır.
Her test kendi yazdığını geri alır.
"""

import email
import hashlib
import hmac
import io
import json
import os
import re
import time
from email import policy
from unittest.mock import MagicMock, patch

import frappe
from frappe.tests.utils import FrappeTestCase

from sales_partner_core.baglam import ApiHatasi
from sales_partner_core.crm import (
    aktarim,
    arama,
    bildirim,
    denetim,
    eposta,
    eposta_sablonu,
    eposta_sonucu,
    gorunum,
    kayitlar,
    kayit_ekleme,
    mukerrer,
    proje_izni,
    teklif,
    teklif_baglantisi,
    teklif_belgesi,
    tohum,
    urun,
    yetki,
    yollar,
)
from sales_partner_core.crm.test_eposta_resimleri import resimleri_denetle
from sales_partner_core.crm.yetki import Kisiler, crm_baglami, satis_ekibi_var
from sales_partner_core.yapay_zeka.cekirdek.sinama import ag_kilidini_kur

# Ağ kilidi: bu dosyayı yükleyen hiçbir test gerçek yapay zekâ sağlayıcısına gidemez. Kural `cekirdek/sinama.py` dosyasındadır.
ag_kilidini_kur()

ORTAK = "seda.ozdemir.istoc@localhost.test"
LIDER = "sibel.sahin.istoc@localhost.test"
SAHIP = "murat@ornek.test"
MUHASEBE = "muhasebe@ornek.test"
OPERASYON = "operasyon@ornek.test"
BUGUN = "2026-11-18"
KALEMLER = [
    {"urun_kodu": "URN-0002", "miktar": 2, "iskonto_yuzdesi": 10},
    {"urun_kodu": "URN-0005", "miktar": 1},
]


# Örnek veri denetim kaydına 30 satır yazar. Sonraki satırları yerel siteyi kullanan kişi bırakır.
SON_ORNEK_DENETIM = "DNT-0030"


def yerel_denetim_satirlarini_ayikla() -> None:
    """Yerel sitede kalan denetim satırlarını test süresince siler. Test bitince satırlar geri gelir."""
    frappe.set_user("Administrator")
    frappe.db.delete(denetim.TABLO, {"name": (">", SON_ORNEK_DENETIM)})


class CrmTesti(FrappeTestCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        frappe.set_user("Administrator")
        tohum.calistir()
        cls._onceki_bugun = frappe.conf.get("sp_bugun")
        frappe.conf.sp_bugun = BUGUN
        # Sitenin varsayılan proje ayarı testin sonucunu değiştirmesin. Ayarı isteyen test kendisi kurar.
        cls._onceki_proje = frappe.conf.get("sp_varsayilan_proje")
        frappe.conf.sp_varsayilan_proje = None

    @classmethod
    def tearDownClass(cls):
        frappe.conf.sp_bugun = cls._onceki_bugun
        frappe.conf.sp_varsayilan_proje = cls._onceki_proje
        frappe.set_user("Administrator")
        super().tearDownClass()

    def setUp(self):
        frappe.db.savepoint("sp_crm_testi")
        # Kullanıcının projesi istek boyunca önbellekte durur. Test, isteklerin arasında önbelleği boşaltır.
        proje_izni.onbellegi_temizle()
        self.hatirlatmalari_sifirla()
        self.ol(ORTAK)

    def hatirlatmalari_sifirla(self) -> None:
        """Sitede birikmiş görev hatırlatmalarını test süresince siler. Değişiklik test bitince geri alınır.

        Hatırlatma bildirimler okunurken üretilir ve sitede kalır. Yerel siteyi kullanan kişi bir hatırlatmayı
        okundu yapmış olabilir. Testler örnek verinin ilk hâlinden başlar: hiç hatırlatma yoktur.
        Kod sayacı da kalan bildirimlere göre geri alınır. Böylece yeni bildirimin kodu her çalışmada aynıdır.
        """
        frappe.db.delete("SP CRM Bildirim", {"tur": "hatirlatma"})
        kalan = frappe.db.sql("select coalesce(max(cast(substring(name, 5) as unsigned)), 0) from `tabSP CRM Bildirim`")[0][0]
        frappe.db.sql("update `tabSeries` set current = %s where name = 'BLD-'", (kalan,))

    def tearDown(self):
        frappe.set_user("Administrator")
        frappe.db.rollback(save_point="sp_crm_testi")
        proje_izni.onbellegi_temizle()

    def ol(self, kullanici: str):
        frappe.set_user(kullanici)
        self.b = crm_baglami()

    def hata(self, durum: int, is_, *girdiler) -> ApiHatasi:
        with self.assertRaises(ApiHatasi) as yakalanan:
            is_(self.b, *girdiler)
        self.assertEqual(yakalanan.exception.durum, durum, yakalanan.exception.mesaj)
        return yakalanan.exception


class TestAdaylar(CrmTesti):
    def test_ortak_yalniz_kendi_adaylarini_ve_sayilarini_alir(self):
        veri = kayitlar.aday_listesi(self.b, None)
        self.assertEqual(len(veri["adaylar"]), 7)
        self.assertTrue(all(a["sahip_kodu"] == "istoc-cozum-05" for a in veri["adaylar"]))
        self.assertEqual(veri["ozet"], {"toplam": 6, "bugun_is": 2, "gecikmis_is": 1})

    def test_personel_projenin_butun_adaylarini_alir(self):
        self.ol(SAHIP)
        self.assertEqual(len(kayitlar.aday_listesi(self.b, None)["adaylar"]), 12)

    def test_durum_suzgeci_ve_taninmayan_durum(self):
        veri = kayitlar.aday_listesi(self.b, "yeni")
        self.assertEqual(sorted(a["kod"] for a in veri["adaylar"]), ["ADY-0001", "ADY-0005"])
        self.assertEqual(self.hata(400, kayitlar.aday_listesi, "olmayan").kod, "durum-gecersiz")

    def test_siradaki_is_en_yakin_acik_gorevden_kurulur(self):
        adaylar = kayitlar.aday_listesi(self.b, None)["adaylar"]
        geciken = next(a for a in adaylar if a["kod"] == "ADY-0002")
        self.assertEqual(geciken["siradaki_is"], "Fiyat listesini gönderin.")
        self.assertEqual(geciken["siradaki_is_tarihi"], "2026-11-16")
        self.assertEqual(geciken["siradaki_is_zamani"], "gecikti")
        self.assertEqual(geciken["siradaki_is_gecikme_gunu"], 2)
        issiz = next(a for a in adaylar if a["kod"] == "ADY-0007")
        self.assertIsNone(issiz["siradaki_is"])
        self.assertIsNone(issiz["siradaki_is_zamani"])
        self.assertIsNone(issiz["siradaki_is_gecikme_gunu"])
        self.assertEqual(adaylar[0]["kod"], "ADY-0002")

    def test_baska_ortagin_adayi_404_ile_gizlenir(self):
        self.assertEqual(self.hata(404, kayitlar.aday_getir, "ADY-0008").kod, "kayit-yok")
        self.hata(404, kayitlar.aday_guncelle, "ADY-0008", {"durum": "kayip", "surum": "1"})

    def test_adayin_gorevleri_notlari_gecmisi_ve_onerileri(self):
        veri = kayitlar.aday_getir(self.b, "ADY-0002")
        self.assertEqual([g["kod"] for g in veri["gorevler"]], ["GRV-0002", "GRV-0006"])
        self.assertEqual([n["kod"] for n in veri["notlar"]], ["NOT-0001", "NOT-0002"])
        self.assertTrue(all(n["siz"] for n in veri["notlar"]))
        self.assertGreater(len(veri["hareketler"]), 0)
        self.assertEqual(veri["aday"]["son_temas_tarihi"], "2026-11-12")
        self.assertEqual(
            veri["oneriler"][0],
            {
                "kimlik": "geciken-gorev",
                "metin": "Geciken görevi bugün tamamlayın.",
                "neden": "Bu kayıtta 1 görev gecikti.",
            },
        )

    def test_durum_degisir_surum_degisir_ve_gecmise_yazilir(self):
        once = kayitlar.aday_getir(self.b, "ADY-0001")
        veri = kayitlar.aday_guncelle(self.b, "ADY-0001", {"durum": "gorusuluyor", "surum": once["aday"]["surum"]})
        self.assertEqual(veri["aday"]["durum"], "gorusuluyor")
        self.assertNotEqual(veri["aday"]["surum"], once["aday"]["surum"])
        self.assertEqual(veri["hareketler"][0]["cumle"], "Durumu “Görüşülüyor” yaptınız.")

    def test_eski_surum_409_ile_reddedilir_ve_kayit_degismez(self):
        self.assertEqual(
            self.hata(409, kayitlar.aday_guncelle, "ADY-0001", {"durum": "kayip", "surum": "eski"}).kod, "surum-eski"
        )
        self.assertEqual(kayitlar.aday_getir(self.b, "ADY-0001")["aday"]["durum"], "yeni")

    def test_form_semasi_sirketin_kendi_alanlarini_tasir(self):
        sema = kayitlar.sema_getir(self.b, "aday")["sema"]
        self.assertEqual(sema["required"], ["ad", "kaynak"])
        for alan in ("ad", "eposta", "ihtiyac", "calisan_sayisi", "ilgilendigi_paket"):
            self.assertIn(alan, sema["properties"])
        # Ekran bu biçimi görünce ülke kodu listesini çizer.
        self.assertEqual(sema["properties"]["telefon"]["format"], "telefon")
        self.assertEqual(self.hata(404, kayitlar.sema_getir, "olmayan").kod, "kayit-yok")

    def test_yeni_aday_semayla_dogrulanir_eklenir_ve_ozel_alani_gorunur(self):
        self.assertEqual(self.hata(400, kayitlar.aday_ekle, {"alanlar": {"ad": "Eksik Kayıt"}}).kod, "alan-gecersiz")
        yeni = {"ad": "Deniz Aktaş", "kurum_adi": "Aktaş Züccaciye", "kaynak": "fuar", "eposta": "deniz@aktas.test", "calisan_sayisi": 8}
        veri = kayitlar.aday_ekle(self.b, {"alanlar": yeni})
        self.assertEqual(veri["aday"]["durum"], "yeni")
        self.assertEqual(veri["aday"]["ad"], "Deniz Aktaş")
        self.assertEqual(veri["aday"]["sahip_kodu"], "istoc-cozum-05")
        self.assertEqual(veri["aday"]["kayit_tarihi"][:4], frappe.utils.today()[:4])
        self.assertEqual(
            veri["aday"]["ozel_alanlar"], [{"anahtar": "calisan_sayisi", "etiket": "Çalışan sayısı", "deger": "8"}]
        )
        self.assertEqual(veri["hareketler"][0]["cumle"], "Bu kaydı siz açtınız.")
        self.assertEqual(len(kayitlar.aday_listesi(self.b, None)["adaylar"]), 8)

    def test_benzer_kayit_yakalanir_ve_onaysiz_ekleme_409_alir(self):
        benzer = {"ad": "Deniz Aktaş", "kurum_adi": "Aktaş Züccaciye", "kaynak": "fuar", "eposta": "aday02@ornek.test"}
        denetim = kayit_ekleme.mukerrer_denetimi(self.b, {"alanlar": benzer})
        self.assertEqual([e["kayit_kodu"] for e in denetim["eslesmeler"]], ["ADY-0002"])
        self.assertEqual(self.hata(409, kayitlar.aday_ekle, {"alanlar": benzer}).kod, "mukerrer")
        veri = kayitlar.aday_ekle(self.b, {"alanlar": benzer, "mukerrer_onayi": True})
        self.assertEqual(veri["aday"]["eposta"], "aday02@ornek.test")

    def test_sorumluyu_yalniz_yonetim_ekibi_degistirir(self):
        self.hata(403, kayitlar.sorumlu_listesi)
        surum = kayitlar.aday_getir(self.b, "ADY-0001")["aday"]["surum"]
        self.hata(403, kayitlar.aday_guncelle, "ADY-0001", {"sahip_kodu": "istoc-cozum-03", "surum": surum})
        self.ol(SAHIP)
        kodlar = [s["kod"] for s in kayitlar.sorumlu_listesi(self.b)["sorumlular"]]
        self.assertIn("istoc-cozum-03", kodlar)
        self.hata(400, kayitlar.aday_guncelle, "ADY-0001", {"sahip_kodu": "olmayan-kod", "surum": surum})
        veri = kayitlar.aday_guncelle(self.b, "ADY-0001", {"sahip_kodu": "istoc-cozum-03", "surum": surum})
        self.assertEqual(veri["aday"]["sahip_kodu"], "istoc-cozum-03")
        self.assertEqual(veri["hareketler"][0]["tur"], "atama")
        # Kayıt artık eski sorumlusuna görünmez.
        self.ol(ORTAK)
        self.hata(404, kayitlar.aday_getir, "ADY-0001")

    def test_aday_firsata_donusur(self):
        surum = kayitlar.aday_getir(self.b, "ADY-0003")["aday"]["surum"]
        govde = {"surum": surum, "alanlar": {"firsat_adi": "Şahin Ev Tekstili mağaza paketi", "tutar": 75000}}
        self.hata(409, kayitlar.aday_donustur, "ADY-0003", {**govde, "surum": "eski"})
        self.hata(400, kayitlar.aday_donustur, "ADY-0003", {"surum": surum, "alanlar": {"tutar": 1}})
        sonuc = kayitlar.aday_donustur(self.b, "ADY-0003", govde)
        firsat = kayitlar.firsat_getir(self.b, sonuc["firsat_kodu"])["firsat"]
        self.assertEqual(firsat["asama"], "gorusme")
        self.assertEqual(firsat["ad"], "Şahin Ev Tekstili mağaza paketi")
        self.assertEqual(firsat["tutar"], 75000)
        self.assertEqual(firsat["kurum_adi"], "Şahin Ev Tekstili")
        self.assertEqual(firsat["kisi_adi"], "Fatma Şahin")
        self.assertEqual(firsat["ihtiyac"], "İki mağazasını tek yerden yönetmek istiyor.")
        self.assertEqual(firsat["sahip_kodu"], "istoc-cozum-05")
        self.assertTrue(sonuc["firsat_kodu"].startswith("FRS-"))
        self.assertTrue(sonuc["kisi_kodu"].startswith("KSI-"))
        self.assertTrue(sonuc["kurum_kodu"].startswith("KRM-"))
        sonra = kayitlar.aday_getir(self.b, "ADY-0003")
        self.assertEqual(sonra["aday"]["durum"], "donustu")
        self.assertEqual(sonra["hareketler"][0]["cumle"], "Adayı fırsata dönüştürdünüz.")
        # Dönüşen aday ikinci kez dönüştürülmez.
        ikinci = {"surum": sonra["aday"]["surum"], "alanlar": {"firsat_adi": "İkinci", "tutar": 1}}
        self.assertEqual(self.hata(409, kayitlar.aday_donustur, "ADY-0003", ikinci).kod, "durum-uygun-degil")


class TestAdayKurumuBag(CrmTesti):
    """Adayın kurum alanı sitede bağa çevrilmişse aday kurum kaydıyla açılır."""

    def setUp(self):
        super().setUp()
        alan = frappe.get_meta("CRM Lead").get_field("organization")
        eski = (alan.fieldtype, alan.options)
        alan.fieldtype, alan.options = "Link", "CRM Organization"

        def geri_al():
            alan.fieldtype, alan.options = eski
            # Frappe 16.68 bağ alanlarının listesini meta nesnesinde saklar. Saklanan liste sonraki testi bozmasın.
            frappe.clear_cache(doctype="CRM Lead")

        self.addCleanup(geri_al)

    def ekle(self, ad: str, kurum: str) -> str:
        alanlar = {"ad": ad, "kurum_adi": kurum, "kaynak": "web-formu", "eposta": "bag@ornek.test"}
        return kayitlar.aday_ekle(self.b, {"alanlar": alanlar, "mukerrer_onayi": True})["aday"]["kod"]

    def test_kurum_bir_kez_acilir_ve_firsat_ayni_kurumu_kullanir(self):
        ilk = self.ekle("Bağ Deneme", "Bağ Deneme Firması")
        ikinci = self.ekle("Bağ Deneme İki", "Bağ Deneme Firması")
        self.assertEqual(frappe.db.count("CRM Organization", {"organization_name": ("like", "Bağ Deneme Firması%")}), 1)
        aday = kayitlar.aday_getir(self.b, ikinci)["aday"]
        self.assertEqual(aday["kurum_adi"], "Bağ Deneme Firması")
        surum = kayitlar.aday_getir(self.b, ilk)["aday"]["surum"]
        govde = {"surum": surum, "alanlar": {"firsat_adi": "Bağ fırsatı", "tutar": 10}}
        sonuc = kayitlar.aday_donustur(self.b, ilk, govde)
        self.assertEqual(kayitlar.firsat_getir(self.b, sonuc["firsat_kodu"])["firsat"]["kurum_adi"], "Bağ Deneme Firması")
        self.assertEqual(frappe.db.count("CRM Organization", {"organization_name": ("like", "Bağ Deneme Firması%")}), 1)

    def test_kod_ekli_ad_baskasininsa_aday_onun_kurumuna_baglanmaz(self):
        def kurum(ad: str, sahip: str) -> str:
            # Proje kuralı proje dışındaki sorumluya kayıt açtırmaz. Kaydı bu yüzden sistem açar.
            belge = frappe.get_doc({"doctype": "CRM Organization", "organization_name": ad, "sp_sahip": sahip})
            return belge.insert(ignore_permissions=True).name

        baska = "Administrator"
        kod = kayitlar.Depo(self.b).kisi_rehberi.kod(self.b.kullanici)
        ilk = kurum("Bağ Çakışma", baska)
        ekli = kurum(kayitlar.sorumlu_ekli_ad("Bağ Çakışma", kod), baska)
        with self.assertRaises(ApiHatasi) as yakalanan:
            kayitlar.yeni_kurum("Bağ Çakışma", self.b.kullanici, kod)
        self.assertEqual([yakalanan.exception.durum, yakalanan.exception.kod], [409, "kurum-adi-dolu"])
        self.assertFalse(frappe.db.exists("CRM Lead", {"organization": ("in", [ilk, ekli])}))
        # Kod ekli ad sorumlunun kendisininse aynı kurum kullanılır.
        frappe.db.set_value("CRM Organization", ekli, "sp_sahip", self.b.kullanici)
        self.assertEqual(kayitlar.yeni_kurum("Bağ Çakışma", self.b.kullanici, kod), ekli)


class TestFirsatlar(CrmTesti):
    def test_asama_toplamlarini_ve_ozeti_sunucu_hesaplar(self):
        veri = kayitlar.firsat_panosu(self.b)
        self.assertEqual(len(veri["firsatlar"]), 6)
        self.assertEqual(
            [[a["kod"], a["firsat_sayisi"], a["toplam_tutar"]] for a in veri["asamalar"]],
            [
                ["gorusme", 2, 106000],
                ["teklif", 1, 96000],
                ["pazarlik", 1, 128500],
                ["kazanildi", 1, 18750.5],
                ["kaybedildi", 1, 31000],
            ],
        )
        self.assertEqual(
            veri["ozet"],
            {"acik_sayisi": 4, "acik_tutar": 330500, "kazanilan_sayisi": 1, "kazanilan_tutar": 18750.5},
        )

    def test_firsat_baska_asamaya_tasinir_ve_toplamlar_degisir(self):
        once = kayitlar.firsat_getir(self.b, "FRS-0002")
        veri = kayitlar.firsat_guncelle(self.b, "FRS-0002", {"asama": "teklif", "surum": once["firsat"]["surum"]})
        self.assertEqual(veri["firsat"]["asama"], "teklif")
        self.assertEqual(veri["firsat"]["asama_adi"], "Teklif")
        self.assertEqual(veri["hareketler"][0]["cumle"], "Fırsatı “Teklif” aşamasına taşıdınız.")
        asamalar = {a["kod"]: a for a in kayitlar.firsat_panosu(self.b)["asamalar"]}
        self.assertEqual(asamalar["teklif"]["toplam_tutar"], 138000)
        self.assertEqual(asamalar["gorusme"]["toplam_tutar"], 64000)

    def test_eski_surum_baska_ortak_ve_taninmayan_asama_reddedilir(self):
        self.assertEqual(
            self.hata(409, kayitlar.firsat_guncelle, "FRS-0002", {"asama": "teklif", "surum": "eski"}).kod,
            "surum-eski",
        )
        self.hata(400, kayitlar.firsat_guncelle, "FRS-0002", {"asama": "olmayan", "surum": "1"})
        self.hata(400, kayitlar.firsat_guncelle, "FRS-0002", {"surum": "1"})
        self.assertEqual(self.hata(404, kayitlar.firsat_getir, "FRS-0007").kod, "kayit-yok")
        self.hata(404, kayitlar.firsat_guncelle, "FRS-0007", {"asama": "teklif", "surum": "1"})

    def test_acik_firsatin_temel_bilgileri(self):
        veri = kayitlar.firsat_getir(self.b, "FRS-0003")
        f = veri["firsat"]
        self.assertEqual(f["ihtiyac"], "Mağaza ve depo için tek sistem istiyor.")
        self.assertEqual(f["sahip_adi"], "Seda Özdemir")
        self.assertEqual(f["olasilik"], 0.8)
        self.assertEqual(f["beklenen_tutar"], 102800)
        self.assertEqual(f["son_gorusme"], "Toplantı yaptınız.")
        self.assertEqual(f["son_gorusme_tarihi"], "2026-11-15")
        self.assertEqual(f["eksikler"], [])
        self.assertEqual(veri["sonraki_asama"], {"kod": "kazanildi", "ad": "Kazanıldı"})
        self.assertIn("fiyat", [n["kod"] for n in veri["kayip_nedenleri"]])
        self.assertEqual(veri["oneriler"][0]["kimlik"], "sozlesme")

    def test_ilgili_kisinin_telefonu_gelir_ve_aramayin_diyen_musteri_isaretlenir(self):
        veri = kayitlar.firsat_getir(self.b, "FRS-0001")
        kisi = kayitlar.kisi_getir(self.b, veri["firsat"]["kisi_kodu"])["kisi"]
        self.assertEqual(
            veri["ilgili_kisi"], {"kod": kisi["kod"], "ad": kisi["ad"], "telefon": kisi["telefon"], "aranmasin": False}
        )
        self.assertTrue(kisi["telefon"])
        aday = frappe.db.get_value("CRM Lead", {"sp_kod": "ADY-0001"})
        frappe.db.set_value("CRM Deal", {"sp_kod": "FRS-0001"}, "lead", aday)
        frappe.db.set_value("CRM Lead", aday, "sp_arama", "aramayin")
        self.assertTrue(kayitlar.firsat_getir(self.b, "FRS-0001")["ilgili_kisi"]["aranmasin"])

    def test_eksik_temel_bilgiyi_sunucu_soyler(self):
        self.assertEqual(kayitlar.firsat_getir(self.b, "FRS-0002")["firsat"]["eksikler"], ["ihtiyac", "son-gorusme"])
        kapali = kayitlar.firsat_getir(self.b, "FRS-0005")
        self.assertEqual(kapali["firsat"]["eksikler"], [])
        self.assertEqual(kapali["firsat"]["kayip_nedeni"], "fiyat")
        self.assertEqual(kapali["firsat"]["kayip_nedeni_adi"], "Fiyat yüksek geldi")
        self.assertIsNone(kapali["sonraki_asama"])

    def test_kayip_nedeni_olmadan_firsat_kaybedildi_olmaz(self):
        surum = kayitlar.firsat_getir(self.b, "FRS-0002")["firsat"]["surum"]
        hata = self.hata(400, kayitlar.firsat_guncelle, "FRS-0002", {"asama": "kaybedildi", "surum": surum})
        self.assertEqual(hata.kod, "kayip-nedeni-gerekli")
        veri = kayitlar.firsat_guncelle(
            self.b, "FRS-0002", {"asama": "kaybedildi", "kayip_nedeni": "rakip", "surum": surum}
        )
        self.assertEqual(veri["firsat"]["asama"], "kaybedildi")
        self.assertEqual(veri["firsat"]["kayip_nedeni_adi"], "Rakibi seçti")
        self.assertEqual(veri["firsat"]["olasilik"], 0)
        self.assertFalse(veri["firsat"]["acik"])

    def test_tutar_kapanis_ve_ihtiyac_semayla_dogrulanip_degisir(self):
        surum = kayitlar.firsat_getir(self.b, "FRS-0002")["firsat"]["surum"]
        self.hata(400, kayitlar.firsat_guncelle, "FRS-0002", {"surum": surum, "alanlar": {"tutar": -5}})
        alanlar = {"tutar": 50000, "beklenen_kapanis": "2026-12-01", "ihtiyac": "Depo takibi istiyor."}
        veri = kayitlar.firsat_guncelle(self.b, "FRS-0002", {"surum": surum, "alanlar": alanlar})
        self.assertEqual(veri["firsat"]["tutar"], 50000)
        self.assertEqual(veri["firsat"]["beklenen_tutar"], 10000)
        self.assertEqual(veri["firsat"]["beklenen_kapanis"], "2026-12-01")
        self.assertEqual(veri["firsat"]["ihtiyac"], "Depo takibi istiyor.")
        self.assertEqual(veri["firsat"]["eksikler"], ["son-gorusme"])

    def test_yeni_firsat_ilk_asamada_acilir_ve_gorulemeyen_kurum_reddedilir(self):
        alanlar = {"ad": "Akın Mobilya yeni şube", "kurum_kodu": "KRM-0001", "tutar": 20000}
        veri = kayitlar.firsat_ekle(self.b, {"alanlar": alanlar})
        self.assertEqual(veri["firsat"]["asama"], "gorusme")
        self.assertEqual(veri["firsat"]["ad"], "Akın Mobilya yeni şube")
        self.assertEqual(veri["firsat"]["kurum_adi"], "Akın Mobilya")
        self.assertEqual(veri["firsat"]["sahip_kodu"], "istoc-cozum-05")
        self.assertEqual(veri["hareketler"][0]["tur"], "kayit")
        self.hata(400, kayitlar.firsat_ekle, {"alanlar": {"ad": "Deneme", "kurum_kodu": "KRM-0005", "tutar": 1}})


class TestKisilerKurumlarGorevler(CrmTesti):
    def test_kisiler_ada_gore_siralanir_ve_acik_firsat_sayisi_gelir(self):
        kisiler = kayitlar.kisi_listesi(self.b)["kisiler"]
        self.assertEqual(
            [k["ad"] for k in kisiler],
            ["Burak Poyraz", "Elif Yıldız", "Kerem Demirtaş", "Selin Akın", "Tuna Aksoy", "Zeynep Kara"],
        )
        self.assertEqual(next(k for k in kisiler if k["kod"] == "KSI-0004")["acik_firsat_sayisi"], 1)
        kisi = next(k for k in kisiler if k["kod"] == "KSI-0001")
        self.assertEqual(kisi["kurum_kodu"], "KRM-0001")
        self.assertEqual(kisi["kurum_adi"], "Akın Mobilya")
        self.assertEqual(kisi["eposta"], "kisi01@ornek.test")
        self.assertEqual(kisi["unvan"], "Satın alma müdürü")

    def test_kurumun_kisileri_firsatlari_ve_acik_tutari(self):
        veri = kayitlar.kurum_getir(self.b, "KRM-0001")
        self.assertEqual(veri["kurum"]["kisi_sayisi"], 2)
        self.assertEqual(veri["kurum"]["acik_firsat_sayisi"], 1)
        self.assertEqual(veri["kurum"]["acik_firsat_tutari"], 96000)
        self.assertEqual(veri["kurum"]["sektor"], "Mobilya")
        self.assertEqual(veri["kurum"]["sehir"], "Bursa")
        self.assertEqual(sorted(k["kod"] for k in veri["kisiler"]), ["KSI-0001", "KSI-0005"])
        self.assertEqual(sorted(f["kod"] for f in veri["firsatlar"]), ["FRS-0001", "FRS-0005"])

    def test_kurum_ust_kuruma_baglanir_ve_dongu_reddedilir(self):
        # Kaynak: sales-partner-web deposundaki crmAktarim.test.ts dosyasının üst kurum testi.
        ilk = kayitlar.kurum_getir(self.b, "KRM-0002")
        self.assertIsNone(ilk["kurum"]["ust_kurum_kodu"])
        self.assertEqual(ilk["alt_kurumlar"], [])
        surum = ilk["kurum"]["surum"]
        self.hata(400, kayitlar.kurum_guncelle, "KRM-0002", {"ust_kurum_kodu": "KRM-0002", "surum": surum})
        self.hata(400, kayitlar.kurum_guncelle, "KRM-0002", {"ust_kurum_kodu": "KRM-0005", "surum": surum})
        self.hata(409, kayitlar.kurum_guncelle, "KRM-0002", {"ust_kurum_kodu": "KRM-0001", "surum": "eski"})
        veri = kayitlar.kurum_guncelle(self.b, "KRM-0002", {"ust_kurum_kodu": "KRM-0001", "surum": surum})
        self.assertEqual(veri["kurum"]["ust_kurum_kodu"], "KRM-0001")
        self.assertEqual(veri["kurum"]["ust_kurum_adi"], "Akın Mobilya")
        self.assertNotEqual(veri["kurum"]["surum"], surum)
        ust = kayitlar.kurum_getir(self.b, "KRM-0001")
        self.assertIn("KRM-0002", [k["kod"] for k in ust["alt_kurumlar"]])
        dongu = {"ust_kurum_kodu": "KRM-0002", "surum": ust["kurum"]["surum"]}
        self.assertEqual(self.hata(409, kayitlar.kurum_guncelle, "KRM-0001", dongu).kod, "dongu")
        ayrilan = kayitlar.kurum_guncelle(
            self.b, "KRM-0002", {"ust_kurum_kodu": None, "surum": veri["kurum"]["surum"]}
        )
        self.assertIsNone(ayrilan["kurum"]["ust_kurum_kodu"])
        self.hata(404, kayitlar.kurum_guncelle, "KRM-0005", {"ust_kurum_kodu": None, "surum": "1"})

    def test_baska_ortagin_kurumu_ve_kisisi_404_ile_gizlenir(self):
        self.hata(404, kayitlar.kurum_getir, "KRM-0005")
        self.hata(404, kayitlar.kisi_getir, "KSI-0006")
        self.assertEqual(len(kayitlar.kurum_listesi(self.b)["kurumlar"]), 4)

    def test_kisi_ve_kurum_sayfasi_bagli_kayitlarin_gecmisini_tek_akista_verir(self):
        hareketler = kayitlar.kurum_getir(self.b, "KRM-0001")["hareketler"]
        kayit_kodlari = {h["kayit_kodu"] for h in hareketler}
        for kod in ("FRS-0001", "KSI-0001", "KRM-0001"):
            self.assertIn(kod, kayit_kodlari)
        gunler = [h["tarih"] for h in hareketler]
        self.assertEqual(gunler, sorted(gunler, reverse=True))
        self.assertTrue(any(h["tur"] == "not" and h["ozet"] is not None for h in hareketler))
        kisi = kayitlar.kisi_getir(self.b, "KSI-0001")
        self.assertEqual([f["kod"] for f in kisi["firsatlar"]], ["FRS-0001"])
        self.assertEqual([n["kod"] for n in kisi["notlar"]], ["NOT-0007"])

    def test_gorevler_gune_gore_siralanir_ve_sayilir(self):
        veri = kayitlar.gorev_listesi(self.b, "acik")
        self.assertEqual(veri["ozet"], {"gecikti": 2, "bugun": 3, "sonra": 4})
        gunler = [g["bitis_tarihi"] for g in veri["gorevler"]]
        self.assertEqual(gunler, sorted(gunler))
        self.assertEqual(veri["gorevler"][0]["zaman"], "gecikti")
        self.assertEqual(self.hata(400, kayitlar.gorev_listesi, "olmayan").kod, "durum-gecersiz")

    def test_gorev_tamamlaninca_adayin_siradaki_isi_degisir(self):
        gorev = next(g for g in kayitlar.gorev_listesi(self.b, None)["gorevler"] if g["kod"] == "GRV-0002")
        self.hata(409, kayitlar.gorev_guncelle, "GRV-0002", {"durum": "tamamlandi", "surum": "eski"})
        self.hata(400, kayitlar.gorev_guncelle, "GRV-0002", {"durum": "olmayan", "surum": gorev["surum"]})
        veri = kayitlar.gorev_guncelle(self.b, "GRV-0002", {"durum": "tamamlandi", "surum": gorev["surum"]})
        self.assertEqual(veri["durum"], "tamamlandi")
        self.assertIsNone(kayitlar.aday_getir(self.b, "ADY-0002")["aday"]["siradaki_is"])
        self.assertEqual(kayitlar.gorev_listesi(self.b, None)["ozet"]["gecikti"], 1)
        # Başka ortağın görevi görünmez.
        self.hata(404, kayitlar.gorev_guncelle, "GRV-0011", {"durum": "tamamlandi", "surum": "1"})

    def test_gorev_eklenir_ve_adayin_siradaki_isi_olur(self):
        alanlar = {"baslik": "Kataloğu gönderin.", "bitis_tarihi": "2026-11-19", "hatirlatma": True}
        veri = kayitlar.gorev_ekle(self.b, {"kayit_turu": "aday", "kayit_kodu": "ADY-0007", "alanlar": alanlar})
        self.assertTrue(veri["hatirlatma"])
        self.assertEqual(veri["zaman"], "sonra")
        self.assertEqual(veri["kayit_adi"], "Nur Güneş")
        self.assertEqual(kayitlar.aday_getir(self.b, "ADY-0007")["aday"]["siradaki_is"], "Kataloğu gönderin.")
        self.hata(400, kayitlar.gorev_ekle, {"kayit_turu": "aday", "kayit_kodu": "ADY-0007", "alanlar": {}})
        self.hata(400, kayitlar.gorev_ekle, {"kayit_turu": "olmayan", "kayit_kodu": "ADY-0007", "alanlar": alanlar})
        self.hata(404, kayitlar.gorev_ekle, {"kayit_turu": "aday", "kayit_kodu": "ADY-0008", "alanlar": alanlar})

    def test_not_kayda_eklenir_ve_yazani_gosterir(self):
        govde = {"kayit_turu": "aday", "kayit_kodu": "ADY-0001", "metin": "  Yarın sabah aranacak. <b>Önemli</b> & acil.  "}
        veri = kayitlar.not_ekle(self.b, govde)
        self.assertEqual(veri["metin"], "Yarın sabah aranacak. <b>Önemli</b> & acil.")
        self.assertTrue(veri["siz"])
        self.assertEqual(veri["yazan_adi"], "Seda Özdemir")
        self.assertEqual(kayitlar.aday_getir(self.b, "ADY-0001")["notlar"][-1]["kod"], veri["kod"])

    def test_not_yazanin_resmini_ve_saatini_gosterir(self):
        govde = {"kayit_turu": "aday", "kayit_kodu": "ADY-0001", "metin": "Dükkân sahibi cuma günü müsait."}
        # Resmi olmayan kişide alan boştur. Ekran o zaman adın baş harflerini çizer.
        frappe.db.set_value("User", ORTAK, "user_image", None, update_modified=False)
        ilk = kayitlar.not_ekle(self.b, govde)
        self.assertIsNone(ilk["yazan_resmi"])
        # Saat dilimi yazar. Ekran notun saatini bu alandan okur.
        self.assertRegex(ilk["zaman"], r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+\d{2}:\d{2}$")
        self.assertEqual(ilk["zaman"][:10], ilk["tarih"])
        frappe.db.set_value("User", ORTAK, "user_image", "/files/seda.jpg", update_modified=False)
        self.assertEqual(kayitlar.not_ekle(self.b, govde)["yazan_resmi"], "/files/seda.jpg")

    def test_not_yalniz_sitenin_acik_resmini_verir(self):
        """Başka sitedeki resim okuyanı o siteye bildirir. Gizli dosyayı da başka kişi açamaz."""
        govde = {"kayit_turu": "aday", "kayit_kodu": "ADY-0001", "metin": "Deneme notu."}
        for adres in ("https://baska.ornek.test/a.jpg", "//baska.ornek.test/a.jpg", "/private/files/a.jpg", "javascript:alert(1)",
                      "/files/../api/method/x", "/files/%2e%2E/api/method/x", "/files/..\\api"):
            frappe.db.set_value("User", ORTAK, "user_image", adres, update_modified=False)
            self.ol(ORTAK)
            self.assertIsNone(kayitlar.not_ekle(self.b, govde)["yazan_resmi"], adres)

    def test_bos_not_uzun_not_ve_gorulemeyen_kaydin_notu_reddedilir(self):
        self.assertEqual(
            self.hata(400, kayitlar.not_ekle, {"kayit_turu": "aday", "kayit_kodu": "ADY-0001", "metin": "   "}).kod,
            "not-bos",
        )
        uzun = {"kayit_turu": "aday", "kayit_kodu": "ADY-0001", "metin": "a" * 1001}
        self.assertEqual(self.hata(400, kayitlar.not_ekle, uzun).kod, "not-uzun")
        self.hata(404, kayitlar.not_ekle, {"kayit_turu": "aday", "kayit_kodu": "ADY-0008", "metin": "Deneme notu."})

    def test_gorusme_gecmise_yazilir_ve_adayin_son_gorusme_gunu_degisir(self):
        govde = {
            "kayit_turu": "aday",
            "kayit_kodu": "ADY-0001",
            "alanlar": {"tur": "arama", "ozet": "Fiyat sordu. Cuma günü yeniden arayacağım."},
        }
        veri = kayitlar.gorusme_ekle(self.b, govde)
        self.assertEqual(veri["cumle"], "Telefonla görüştünüz.")
        self.assertEqual(veri["ozet"], "Fiyat sordu. Cuma günü yeniden arayacağım.")
        aday = kayitlar.aday_getir(self.b, "ADY-0001")
        self.assertEqual(aday["aday"]["son_temas_tarihi"], BUGUN)
        self.assertEqual(aday["hareketler"][0]["tur"], "arama")
        self.hata(400, kayitlar.gorusme_ekle, {**govde, "alanlar": {"tur": "arama", "ozet": ""}})
        self.hata(404, kayitlar.gorusme_ekle, {**govde, "kayit_kodu": "ADY-0008"})

    def test_oturum_yoksa_401_doner(self):
        frappe.set_user("Guest")
        with self.assertRaises(ApiHatasi) as yakalanan:
            crm_baglami()
        self.assertEqual(yakalanan.exception.durum, 401)


class TestGorunumler(CrmTesti):
    def test_huni_her_asamaya_ulasan_firsati_ve_gecis_oranini_verir(self):
        veri = gorunum.huni(self.b)
        self.assertEqual(
            [[a["kod"], a["ulasan_sayisi"], a["ulasan_tutar"], a["gecis_orani"]] for a in veri["adimlar"]],
            [
                ["gorusme", 6, 380250.5, None],
                ["teklif", 3, 243250.5, 0.5],
                ["pazarlik", 2, 147250.5, 0.6667],
                ["kazanildi", 1, 18750.5, 0.5],
            ],
        )
        self.assertEqual(veri["kaybedilen_sayisi"], 1)
        self.assertEqual(veri["kazanma_orani"], 0.1667)

    def test_pivot_kuruma_gore_satir_sutun_ve_genel_toplami_verir(self):
        veri = gorunum.pivot(self.b, None)
        self.assertEqual(veri["satir_boyutu"], "kurum")
        self.assertEqual(
            [s["kod"] for s in veri["sutunlar"]], ["gorusme", "teklif", "pazarlik", "kazanildi", "kaybedildi"]
        )
        self.assertEqual(
            [[s["ad"], s["firsat_sayisi"], s["toplam_tutar"]] for s in veri["satirlar"]],
            [
                ["Akın Mobilya", 2, 127000],
                ["Demirtaş Lojistik", 1, 42000],
                ["Poyraz Gıda", 2, 82750.5],
                ["Yıldız Tekstil", 1, 128500],
            ],
        )
        akin = veri["satirlar"][0]
        self.assertEqual(len(akin["hucreler"]), 5)
        self.assertEqual(
            next(h for h in akin["hucreler"] if h["sutun"] == "teklif"),
            {"sutun": "teklif", "firsat_sayisi": 1, "toplam_tutar": 96000},
        )
        self.assertEqual([h["toplam_tutar"] for h in veri["sutun_toplamlari"]], [106000, 96000, 128500, 18750.5, 31000])
        self.assertEqual(veri["firsat_sayisi"], 6)
        self.assertEqual(veri["toplam_tutar"], 380250.5)

    def test_pivot_aya_gore_toplar_ve_taninmayan_boyutu_reddeder(self):
        veri = gorunum.pivot(self.b, "ay")
        self.assertEqual(
            [[s["kod"], s["ad"], s["firsat_sayisi"], s["toplam_tutar"]] for s in veri["satirlar"]],
            [["2026-11", "Kasım 2026", 4, 274250.5], ["2026-12", "Aralık 2026", 2, 106000]],
        )
        self.assertEqual(self.hata(400, gorunum.pivot, "olmayan").kod, "satir-gecersiz")
        self.ol(SAHIP)
        self.assertEqual(gorunum.pivot(self.b, "ay")["satirlar"][-1]["kod"], "belirsiz")

    def test_takvim_ayin_her_gununu_bugunu_ve_olaylari_verir(self):
        veri = gorunum.takvim(self.b, "2026-11")
        self.assertEqual(len(veri["gunler"]), 30)
        ilk = veri["gunler"][0]
        self.assertEqual([ilk["tarih"], ilk["hafta_gunu"], ilk["bugun"]], ["2026-11-01", 7, False])
        bugun = next(g for g in veri["gunler"] if g["bugun"])
        self.assertEqual(bugun["tarih"], BUGUN)
        self.assertEqual(bugun["hafta_gunu"], 3)
        self.assertEqual([o["kimlik"] for o in bugun["olaylar"]], ["GRV-0001", "GRV-0004", "GRV-0008"])
        kapanis = next(g for g in veri["gunler"] if g["tarih"] == "2026-11-25")["olaylar"][0]
        self.assertEqual(kapanis["tur"], "kapanis")
        self.assertEqual(kapanis["kayit_kodu"], "FRS-0003")
        self.assertEqual(kapanis["baslik"], "Fırsatın beklenen kapanış günü.")
        self.assertEqual(veri["olay_sayisi"], 11)
        self.assertEqual(veri["onceki_ay"], "2026-10")
        self.assertEqual(veri["sonraki_ay"], "2026-12")

    def test_takvim_ay_verilmeyince_bu_ayi_kullanir_ve_yanlis_ayi_reddeder(self):
        self.assertEqual(gorunum.takvim(self.b, None)["ay"], "2026-11")
        self.assertEqual(self.hata(400, gorunum.takvim, "2026-13").kod, "ay-gecersiz")

    def test_rapor_hat_degerini_tahmini_performansi_ve_kayip_nedenlerini_verir(self):
        veri = gorunum.rapor(self.b)
        self.assertEqual(
            veri["hat"],
            {
                "acik_sayisi": 4,
                "acik_tutar": 330500,
                "beklenen_tutar": 172000,
                "kazanilan_sayisi": 1,
                "kazanilan_tutar": 18750.5,
                "kaybedilen_sayisi": 1,
                "kazanma_orani": 0.5,
            },
        )
        self.assertEqual(
            veri["tahmin"],
            [
                {"kod": "2026-11", "ad": "Kasım 2026", "firsat_sayisi": 2, "toplam_tutar": 224500, "beklenen_tutar": 150800},
                {"kod": "2026-12", "ad": "Aralık 2026", "firsat_sayisi": 2, "toplam_tutar": 106000, "beklenen_tutar": 21200},
            ],
        )
        self.assertEqual(len(veri["sorumlular"]), 1)
        sorumlu = veri["sorumlular"][0]
        self.assertEqual(
            [sorumlu["kod"], sorumlu["acik_sayisi"], sorumlu["kazanilan_sayisi"], sorumlu["kazanma_orani"]],
            ["istoc-cozum-05", 4, 1, 0.5],
        )
        self.assertEqual(
            veri["kayip_nedenleri"],
            [{"kod": "fiyat", "ad": "Fiyat yüksek geldi", "firsat_sayisi": 1, "toplam_tutar": 31000}],
        )

    def test_rapor_yonetim_ekibine_butun_sorumlulari_verir(self):
        self.ol(SAHIP)
        veri = gorunum.rapor(self.b)
        self.assertEqual(
            sorted(s["kod"] for s in veri["sorumlular"]), ["istoc-cozum-01", "istoc-cozum-03", "istoc-cozum-05"]
        )
        self.assertEqual(veri["hat"]["acik_sayisi"], 7)
        self.assertEqual(veri["tahmin"][-1]["kod"], "belirsiz")


class TestMukerrerler(CrmTesti):
    def test_ayni_epostali_kisiler_ve_ayni_adli_kurumlar_gruplanir(self):
        self.ol(LIDER)
        gruplar = mukerrer.mukerrer_listesi(self.b)["gruplar"]
        self.assertEqual(
            [[g["kayit_turu"], [k["kayit_kodu"] for k in g["kayitlar"]]] for g in gruplar],
            [["kisi", ["KSI-0006", "KSI-0011"]], ["kurum", ["KRM-0005", "KRM-0009"]]],
        )
        self.assertEqual(gruplar[0]["kimlik"], "kisi-KSI-0006-KSI-0011")
        self.ol(ORTAK)
        self.assertEqual(mukerrer.mukerrer_listesi(self.b)["gruplar"], [])

    def test_iki_kurum_birlesir_kisiler_ve_firsatlar_hedefe_tasinir(self):
        self.ol(LIDER)
        govde = {"kayit_turu": "kurum", "kaynak_kodu": "KRM-0009", "hedef_kodu": "KRM-0005"}
        self.assertEqual(mukerrer.birlestir(self.b, govde), {"kayit_turu": "kurum", "kayit_kodu": "KRM-0005"})
        self.hata(404, kayitlar.kurum_getir, "KRM-0009")
        hedef = kayitlar.kurum_getir(self.b, "KRM-0005")
        self.assertEqual(sorted(k["kod"] for k in hedef["kisiler"]), ["KSI-0006", "KSI-0011"])
        self.assertEqual([g["kayit_turu"] for g in mukerrer.mukerrer_listesi(self.b)["gruplar"]], ["kisi"])

    def test_iki_kisi_birlesir_firsat_ve_not_hedefe_tasinir(self):
        self.ol(LIDER)
        kayitlar.not_ekle(self.b, {"kayit_turu": "kisi", "kayit_kodu": "KSI-0006", "metin": "Kaynak kişinin notu."})
        govde = {"kayit_turu": "kisi", "kaynak_kodu": "KSI-0006", "hedef_kodu": "KSI-0011"}
        self.assertEqual(mukerrer.birlestir(self.b, govde), {"kayit_turu": "kisi", "kayit_kodu": "KSI-0011"})
        self.hata(404, kayitlar.kisi_getir, "KSI-0006")
        hedef = kayitlar.kisi_getir(self.b, "KSI-0011")
        self.assertEqual([f["kod"] for f in hedef["firsatlar"]], ["FRS-0007"])
        self.assertEqual([n["metin"] for n in hedef["notlar"]], ["Kaynak kişinin notu."])
        self.assertEqual(kayitlar.firsat_getir(self.b, "FRS-0007")["firsat"]["kisi_kodu"], "KSI-0011")

    def test_baska_ortagin_kaydi_ve_ayni_kayit_birlestirilmez(self):
        govde = {"kayit_turu": "kurum", "kaynak_kodu": "KRM-0009", "hedef_kodu": "KRM-0005"}
        self.hata(404, mukerrer.birlestir, govde)
        # Kişi birleştirmesi Frappe'nin silme iznini atlar. Sorumlusu olmayan kişi yine birleştiremez.
        kisiler = {"kayit_turu": "kisi", "kaynak_kodu": "KSI-0006", "hedef_kodu": "KSI-0011"}
        self.hata(404, mukerrer.birlestir, kisiler)
        self.hata(404, mukerrer.birlestir, {**kisiler, "hedef_kodu": "KSI-0001"})
        self.assertTrue(frappe.db.exists("Contact", {"sp_kod": "KSI-0006"}))
        self.assertEqual(
            self.hata(400, mukerrer.birlestir, {**govde, "kaynak_kodu": "KRM-0005"}).kod, "birlestirme-gecersiz"
        )


class TestTeklifler(CrmTesti):
    def test_urun_katalogu_ve_teklif_formunun_semasi(self):
        urunler = {u["kod"]: u for u in urun.urun_listesi(self.b)["urunler"]}
        self.assertEqual(urunler["URN-0002"]["birim_fiyat"], 48000)
        self.assertEqual(urunler["URN-0002"]["kdv_orani"], 0.2)
        sema = kayitlar.sema_getir(self.b, "teklif")["sema"]
        self.assertEqual(sema["properties"]["kalemler"]["type"], "array")
        self.assertEqual(sema["properties"]["kalemler"]["minItems"], 1)
        self.assertIn("URN-0002", sema["properties"]["kalemler"]["items"]["properties"]["urun_kodu"]["enum"])

    def test_kaydetmeden_once_iskonto_kdv_ve_genel_toplam_hesaplanir(self):
        govde = {"firsat_kodu": "FRS-0001", "alanlar": {"para_birimi": "TRY", "kalemler": KALEMLER}}
        veri = teklif.teklif_onizle(self.b, govde)
        self.assertEqual(
            veri["kalemler"][0],
            {
                "urun_kodu": "URN-0002",
                "urun_adi": "Mağaza paketi (yıllık)",
                "ozellikler": [],
                "miktar": 2,
                "birim_fiyat": 48000,
                "iskonto_orani": 0.1,
                "ara_toplam": 96000,
                "iskonto_tutari": 9600,
                "kdv_orani": 0.2,
                "kdv_tutari": 17280,
                "toplam": 103680,
            },
        )
        self.assertEqual(veri["ara_toplam"], 103500)
        self.assertEqual(veri["iskonto_tutari"], 9600)
        self.assertEqual(veri["kdv_tutari"], 18780)
        self.assertEqual(veri["genel_toplam"], 112680)
        # Önizleme kayıt açmaz.
        self.assertEqual(len(teklif.teklif_listesi(self.b, "FRS-0001")["teklifler"]), 1)

    def test_baska_para_biriminde_birim_fiyat_kurla_cevrilir(self):
        alanlar = {"para_birimi": "USD", "kalemler": [{"urun_kodu": "URN-0001", "miktar": 1}]}
        veri = teklif.teklif_onizle(self.b, {"firsat_kodu": "FRS-0001", "alanlar": alanlar})
        self.assertEqual(veri["para_birimi"], "USD")
        self.assertEqual(veri["kalemler"][0]["birim_fiyat"], 600)
        self.assertEqual(veri["genel_toplam"], 720)

    def test_yarim_kurus_yukari_yuvarlanir(self):
        alanlar = {"para_birimi": "EUR", "kalemler": [{"urun_kodu": "URN-0004", "miktar": 1, "iskonto_yuzdesi": 25}]}
        veri = teklif.teklif_onizle(self.b, {"firsat_kodu": "FRS-0001", "alanlar": alanlar})
        # 3.600 lira 44 kurla 81,82 avro eder. Yüzde 25 iskonto 20,455 avrodur ve 20,46 olur.
        kalem = veri["kalemler"][0]
        self.assertEqual(
            [kalem["birim_fiyat"], kalem["iskonto_tutari"], kalem["kdv_tutari"], kalem["toplam"]],
            [81.82, 20.46, 12.27, 73.63],
        )
        self.assertEqual(veri["genel_toplam"], 73.63)

    def test_teklif_taslak_kaydedilir_gecmise_yazilir_ve_durumu_degisir(self):
        alanlar = {"para_birimi": "TRY", "gecerlilik_tarihi": "2026-12-15", "kalemler": KALEMLER}
        veri = teklif.teklif_ekle(self.b, {"firsat_kodu": "FRS-0001", "alanlar": alanlar})
        self.assertEqual(veri["durum"], "taslak")
        self.assertEqual(veri["kurum_adi"], "Akın Mobilya")
        self.assertEqual(veri["genel_toplam"], 112680)
        self.assertEqual(veri["olusturma_tarihi"], BUGUN)
        self.assertEqual(veri["gecerlilik_tarihi"], "2026-12-15")
        self.assertEqual(veri["sonraki_durumlar"], ["gonderildi"])
        ilk = kayitlar.firsat_getir(self.b, "FRS-0001")["hareketler"][0]
        self.assertEqual([ilk["tur"], ilk["cumle"]], ["teklif", "Teklif hazırladınız."])
        guncel = teklif.teklif_guncelle(self.b, veri["kod"], {"durum": "gonderildi", "surum": veri["surum"]})
        self.assertEqual(guncel["durum_adi"], "Gönderildi")
        # Eski sürümle ikinci değişiklik reddedilir.
        self.hata(409, teklif.teklif_guncelle, veri["kod"], {"durum": "kabul", "surum": veri["surum"]})

    def test_bos_kalem_taninmayan_urun_ve_gorulemeyen_firsat_reddedilir(self):
        def gonder(durum, firsat, alanlar):
            return self.hata(durum, teklif.teklif_ekle, {"firsat_kodu": firsat, "alanlar": alanlar})

        gonder(400, "FRS-0001", {"para_birimi": "TRY", "kalemler": []})
        gonder(400, "FRS-0001", {"para_birimi": "TRY", "kalemler": [{"urun_kodu": "YOK", "miktar": 1}]})
        gonder(
            400,
            "FRS-0001",
            {"para_birimi": "TRY", "kalemler": [{"urun_kodu": "URN-0001", "miktar": 1, "iskonto_yuzdesi": 150}]},
        )
        gonder(400, "FRS-0001", {"para_birimi": "XXX", "kalemler": KALEMLER})
        gonder(404, "FRS-0007", {"para_birimi": "TRY", "kalemler": KALEMLER})
        self.hata(404, teklif.teklif_getir, "TKL-0002")

    def test_teklifin_durum_sirasi_korunur_ve_sonraki_durumlar_soylenir(self):
        veri = teklif.teklif_getir(self.b, "TKL-0001")
        self.assertEqual(veri["durum"], "gonderildi")
        self.assertEqual(veri["sonraki_durumlar"], ["kabul", "red"])
        self.assertEqual(veri["genel_toplam"], 115200)
        self.assertEqual(
            self.hata(409, teklif.teklif_guncelle, "TKL-0001", {"durum": "taslak", "surum": veri["surum"]}).kod,
            "gecis-yok",
        )
        self.hata(400, teklif.teklif_guncelle, "TKL-0001", {"durum": "toString", "surum": veri["surum"]})
        kabul = teklif.teklif_guncelle(self.b, "TKL-0001", {"durum": "kabul", "surum": veri["surum"]})
        self.assertEqual(kabul["sonraki_durumlar"], [])

    def test_kapali_firsata_teklif_hazirlanmaz(self):
        govde = {"firsat_kodu": "FRS-0004", "alanlar": {"para_birimi": "TRY", "kalemler": KALEMLER}}
        self.assertEqual(self.hata(409, teklif.teklif_ekle, govde).kod, "firsat-kapali")
        self.assertEqual(self.hata(409, teklif.teklif_onizle, govde).kod, "firsat-kapali")

    def test_ortak_baska_ortagin_teklifini_listede_degisiklikte_ve_hesapta_gormez(self):
        self.assertEqual([t["kod"] for t in teklif.teklif_listesi(self.b, None)["teklifler"]], ["TKL-0001"])
        self.hata(404, teklif.teklif_guncelle, "TKL-0002", {"durum": "gonderildi", "surum": "1"})
        govde = {"firsat_kodu": "FRS-0007", "alanlar": {"para_birimi": "TRY", "kalemler": KALEMLER}}
        self.hata(404, teklif.teklif_onizle, govde)
        self.ol(SAHIP)
        self.assertEqual(
            [t["kod"] for t in teklif.teklif_listesi(self.b, None)["teklifler"]], ["TKL-0002", "TKL-0001"]
        )


class TestZamanCizelgesi(CrmTesti):
    def test_haftanin_gunleri_satirlari_ve_toplamlari(self):
        veri = gorunum.zaman_cizelgesi(self.b, None)
        self.assertEqual(veri["hafta_baslangici"], "2026-11-16")
        self.assertEqual(veri["onceki_hafta"], "2026-11-09")
        self.assertEqual(veri["sonraki_hafta"], "2026-11-23")
        self.assertEqual(
            [[g["hafta_gunu"], g["toplam_dakika"]] for g in veri["gunler"]],
            [[1, 125], [2, 120], [3, 60], [4, 0], [5, 0], [6, 0], [7, 0]],
        )
        self.assertTrue(veri["gunler"][2]["bugun"])
        self.assertEqual(
            [[s["kayit_kodu"], s["toplam_dakika"]] for s in veri["satirlar"]],
            [["FRS-0003", 195], ["FRS-0001", 75], ["ADY-0002", 20], ["ADY-0004", 15]],
        )
        self.assertEqual([h["dakika"] for h in veri["satirlar"][0]["hucreler"]], [60, 90, 45, 0, 0, 0, 0])
        self.assertEqual(veri["toplam_dakika"], 305)

    def test_baska_hafta_ve_pazartesi_olmayan_gun(self):
        self.assertEqual(gorunum.zaman_cizelgesi(self.b, "2026-11-09")["toplam_dakika"], 180)
        self.assertEqual(self.hata(400, gorunum.zaman_cizelgesi, "2026-11-17").kod, "hafta-gecersiz")
        self.hata(400, gorunum.zaman_cizelgesi, "2026-13-45")


class TestRoller(CrmTesti):
    def test_yonetim_ekibi_sales_manager_rolu_olmadan_kayitlari_okuyamaz(self):
        # Frappe CRM bütün kayıtları yalnız `Sales Manager` rolüne gösterir. Rol kalkınca okuma reddedilir.
        # Kullanıcı kaydı değiştirilmez. Rol listesi yalnız bu test boyunca daraltılır.
        import frappe.permissions

        gercek = frappe.permissions.get_roles

        # tradehub_core kuruluysa `CRM Owner` rolü de bütün kayıtları okutur. Örnek kullanıcıda bu rol de olabilir.
        okutan_roller = ("Sales Manager", "CRM Owner", "CRM Operations", "CRM Accountant")

        def rolsuz(kullanici=None, with_standard=True):
            return [rol for rol in gercek(kullanici, with_standard) if rol not in okutan_roller]

        self.ol(SAHIP)
        self.assertEqual(len(kayitlar.aday_listesi(self.b, None)["adaylar"]), 12)
        # Frappe rol izinlerini istek boyunca saklar. Saklanan izin silinmezse yeni rol listesi okunmaz.
        frappe.local.role_permissions = {}
        try:
            with patch("frappe.permissions.get_roles", side_effect=rolsuz):
                with self.assertRaises(frappe.PermissionError):
                    kayitlar.aday_listesi(self.b, None)
        finally:
            frappe.local.role_permissions = {}


class TestArama(CrmTesti):
    def test_ayni_adi_tasiyan_kurum_kisi_firsat_ve_teklif_birlikte_bulunur(self):
        sonuc = arama.ara(self.b, "akın")
        self.assertEqual(
            [[s["tur"], s["kod"]] for s in sonuc["sonuclar"]],
            [["firsat", "FRS-0005"], ["firsat", "FRS-0001"], ["kisi", "KSI-0001"], ["kisi", "KSI-0005"], ["kurum", "KRM-0001"]],
        )
        self.assertEqual(sonuc["toplam"], 5)
        teklif_sonucu = arama.ara(self.b, "TKL-0001")["sonuclar"][0]
        self.assertEqual([teklif_sonucu["tur"], teklif_sonucu["kod"]], ["teklif", "TKL-0001"])
        aday = arama.ara(self.b, "aday01@")["sonuclar"][0]
        self.assertEqual([aday["tur"], aday["kod"], aday["aciklama"]], ["aday", "ADY-0001", "Korkmaz Züccaciye, Arama: Aranacak"])

    def test_turkce_harf_kurali_ve_baska_ortagin_kaydi(self):
        self.assertEqual(arama.ara(self.b, "İPEK")["toplam"], 0)
        self.assertEqual(arama.ara(self.b, "TKL-0002")["toplam"], 0)
        self.ol(SAHIP)
        self.assertIn("ADY-0009", [s["kod"] for s in arama.ara(self.b, "İPEK")["sonuclar"]])

    def test_iki_harften_kisa_arama_reddedilir(self):
        self.assertEqual(self.hata(400, arama.ara, "a").kod, "arama-kisa")
        self.hata(400, arama.ara, None)


DOSYA = "\r\n".join(
    [
        "Ad;Kurum;Telefon;E-posta",
        "Deniz Aktaş;Aktaş Züccaciye;+90 555 111 22 33;deniz@aktas.test",
        '"Kaya, Murat";Kaya Hırdavat;;murat@kaya.test',
        "Ayşe Korkmaz;Korkmaz Züccaciye;;aday01@ornek.test",
        ";Adsız Kurum;;",
        "Bozuk Adres;Bozuk A.Ş.;;adres-degil",
        "Deniz Aktaş;Aktaş Züccaciye;;deniz@aktas.test",
    ]
)
ICE_AKTARMA = {"csv": "\ufeff" + DOSYA, "kaynak": "fuar"}


class TestAktarim(CrmTesti):
    def test_ortaga_yalniz_kendi_adaylari_baslik_satiriyla_verilir(self):
        dosya, metin = aktarim.disa_aktar(self.b, "aday")
        self.assertEqual(dosya, "adaylar.csv")
        self.assertEqual(metin.encode("utf-8")[:3], b"\xef\xbb\xbf")
        self.assertTrue(metin.endswith("\r\n"))
        satirlar = metin.removeprefix("\ufeff").strip().split("\r\n")
        self.assertEqual(
            satirlar[0], "Kod;Ad;Kurum;Telefon;E-posta;Durum;Sorumlu;Kayıt günü;"
            "Şehir;İlçe;İş merkezi;Çalışan sayısı;İlgilendiği paket"
        )
        self.assertEqual(len(satirlar), 8)
        self.assertFalse(any(s.startswith("ADY-0008;") for s in satirlar))
        self.assertIn(
            # Telefon "+" ile başlar. Formül kuralı bu hücreyi de etkisiz yapar.
            "ADY-0001;Ayşe Korkmaz;Korkmaz Züccaciye;\"'+90 555 000 01 01\";aday01@ornek.test;Arama: Aranacak;Seda Özdemir;2026-11-16;;;;;",
            satirlar,
        )

    def test_personele_butun_kayitlar_verilir(self):
        self.ol(SAHIP)
        self.assertEqual(len(aktarim.disa_aktar(self.b, "aday")[1].strip().split("\r\n")), 13)
        dosya, firsatlar = aktarim.disa_aktar(self.b, "firsat")
        self.assertEqual(dosya, "firsatlar.csv")
        self.assertIn("Kod;Ad;Kurum;Aşama;Tutar;Beklenen kapanış;Sorumlu", firsatlar)
        self.assertIn("FRS-0001;Akın Mobilya yıllık paket;Akın Mobilya;Teklif;96000;", firsatlar)
        self.assertIn("FRS-0004;Poyraz Gıda ek kullanıcı;Poyraz Gıda;Kazanıldı;18750.5;", firsatlar)
        self.assertIn("Kod;Ad;Unvan;Kurum;Telefon;E-posta", aktarim.disa_aktar(self.b, "kisi")[1])
        self.assertIn("Kod;Ad;Sektör;Şehir", aktarim.disa_aktar(self.b, "kurum")[1])
        self.assertIn("KRM-0001;Akın Mobilya;Mobilya;Bursa", aktarim.disa_aktar(self.b, "kurum")[1])

    def test_formul_gibi_baslayan_hucre_etkisiz_yapilir(self):
        self.assertEqual(aktarim.hucre("=TOPLA(A1;A2)"), "\"'=TOPLA(A1;A2)\"")
        self.assertEqual(aktarim.hucre('Korkmaz; "Züccaciye"'), '"Korkmaz; ""Züccaciye"""')
        for bas in ("+", "-", "@", "\t", "\r"):
            self.assertEqual(aktarim.hucre(f"{bas}1"), f"\"'{bas}1\"")
        self.assertEqual(aktarim.hucre("Düz metin"), "Düz metin")
        self.assertEqual(aktarim.hucre(None), "")
        self.assertEqual(aktarim.hucre(96000.0), "96000")
        # Kayıttaki formül de dosyada etkisiz çıkar.
        frappe.set_user("Administrator")
        ad = frappe.db.get_value("CRM Lead", {"sp_kod": "ADY-0001"}, "name")
        belge = frappe.get_doc("CRM Lead", ad)
        belge.first_name = "=TOPLA(A1;A2)"
        belge.last_name = None
        belge.organization = 'Korkmaz; "Züccaciye"'
        belge.save()
        self.ol(ORTAK)
        self.assertIn('ADY-0001;"\'=TOPLA(A1;A2)";"Korkmaz; ""Züccaciye""";', aktarim.disa_aktar(self.b, "aday")[1])

    def test_taninmayan_liste_reddedilir(self):
        self.assertEqual(self.hata(400, aktarim.disa_aktar, "gorev").kod, "liste-gecersiz")

    def test_dosya_denetlenir_yeni_benzeri_olan_ve_hatali_satir_ayrilir(self):
        veri = aktarim.ice_aktarma_onizle(self.b, ICE_AKTARMA)
        self.assertEqual(
            [[s["sira"], s["durum"]] for s in veri["satirlar"]],
            [[1, "yeni"], [2, "yeni"], [3, "mukerrer"], [4, "hatali"], [5, "hatali"], [6, "mukerrer"]],
        )
        self.assertEqual(veri["satirlar"][1]["ad"], "Kaya, Murat")
        self.assertEqual(veri["satirlar"][2]["cumle"], "Benzer bir kayıt zaten var.")
        self.assertEqual(veri["satirlar"][3]["cumle"], "Ad ve soyad alanını doldurun.")
        self.assertEqual(veri["satirlar"][4]["cumle"], "E-posta alanını düzeltin.")
        self.assertEqual(veri["satirlar"][5]["cumle"], "Bu satır dosyada iki kez var.")
        self.assertEqual([veri["yeni_sayisi"], veri["mukerrer_sayisi"], veri["hatali_sayisi"]], [2, 2, 2])
        self.assertEqual(veri["cumle"], "2 aday eklenecek. 4 satır eklenmeyecek.")
        self.assertEqual(
            set(veri["satirlar"][0]), {"sira", "ozet", "ad", "kurum_adi", "eposta", "telefon", "durum", "cumle", "ozel_alanlar"}
        )
        # Önizleme kayıt eklemez.
        self.assertEqual(len(kayitlar.aday_listesi(self.b, None)["adaylar"]), 7)

    def test_yalniz_yeni_satirlar_eklenir_ve_ekleyen_sorumlu_olur(self):
        sonuc = aktarim.ice_aktar(self.b, ICE_AKTARMA)
        self.assertEqual(
            sonuc, {"eklenen_sayisi": 2, "atlanan_sayisi": 4, "cumle": "2 adayı eklediniz. 4 satır eklenmedi."}
        )
        adaylar = kayitlar.aday_listesi(self.b, None)["adaylar"]
        self.assertEqual(len(adaylar), 9)
        yeni = next(a for a in adaylar if a["ad"] == "Kaya, Murat")
        self.assertEqual([yeni["kaynak"], yeni["sahip_kodu"], yeni["durum"]], ["fuar", "istoc-cozum-05", "yeni"])
        self.assertEqual(yeni["eposta"], "murat@kaya.test")
        gecmis = kayitlar.aday_getir(self.b, yeni["kod"])["hareketler"]
        self.assertEqual([h["cumle"] for h in gecmis], ["Bu kaydı siz açtınız."])
        # Aynı dosya ikinci kez aktarılınca hiçbir satır eklenmez.
        self.assertEqual(aktarim.ice_aktar(self.b, ICE_AKTARMA)["eklenen_sayisi"], 0)

    def test_basligi_eksik_dosya_bos_dosya_ve_taninmayan_kaynak_reddedilir(self):
        def kod(govde):
            return self.hata(400, aktarim.ice_aktarma_onizle, govde).mesaj

        self.assertEqual(
            kod({"csv": "İsim;Şirket\r\nA;B", "kaynak": "fuar"}),
            'Dosyanın ilk satırında "Ad" başlığı olmalı.',
        )
        self.hata(400, aktarim.ice_aktarma_onizle, {"csv": "", "kaynak": "fuar"})
        self.assertEqual(kod({"csv": "Ad;Kurum\r\n", "kaynak": "fuar"}), "Dosyada aday satırı yok.")
        self.assertEqual(kod({"csv": DOSYA, "kaynak": "baska"}), "Adayların nereden geldiğini seçin.")
        cok = "Ad;Kurum\r\n" + "\r\n".join(f"Kişi {i};Kurum {i}" for i in range(501))
        self.assertEqual(kod({"csv": cok, "kaynak": "fuar"}), "Dosya en çok 500 satır olabilir.")
        self.assertEqual(self.hata(400, aktarim.ice_aktar, {"csv": "", "kaynak": "fuar"}).kod, "dosya-gecersiz")

    def test_virgullu_dosya_ve_turkce_baslik_okunur(self):
        veri = aktarim.ice_aktarma_onizle(
            self.b, {"csv": 'AD VE SOYAD,KURUM,E-POSTA\n"Yeni, Kişi","Yeni ""Özel"" Kurum",yeni@kisi.test\n', "kaynak": "telefon"}
        )
        satir = veri["satirlar"][0]
        self.assertEqual(
            [satir["ad"], satir["kurum_adi"], satir["eposta"], satir["durum"]],
            ["Yeni, Kişi", 'Yeni "Özel" Kurum', "yeni@kisi.test", "yeni"],
        )


class TestSatisTemsilcisi(CrmTesti):
    """Kaydı giren kişi ile satışı getiren kişi farklı olabilir. Hakediş satış temsilcisine yazılır.

    Kaynak: `crm.test.ts` içindeki "satış temsilcisi" ve `crmAktarim.test.ts` içindeki
    "içe aktarma: satış temsilcisi" testleri.
    """

    ALANLAR = {"ad": "Kartvizit Müşterisi", "kurum_adi": "Kartvizit Ltd", "kaynak": "fuar", "eposta": "kartvizit@ornek.test"}
    CSV = "Ad;Kurum;Telefon;E-posta\nKartvizit Bir;Bir Ltd;;bir@ornek.test\n"

    def sema(self, form: str) -> dict:
        return kayitlar.sema_getir(self.b, form)["sema"]

    def test_personel_aday_formunda_satis_temsilcisini_arayarak_secer_ve_alan_zorunludur(self):
        for kullanici in (SAHIP, MUHASEBE, OPERASYON):
            self.ol(kullanici)
            sema = self.sema("aday")
            alan = sema["properties"]["sahip_kodu"]
            self.assertEqual(alan["title"], "Satış temsilcisi")
            self.assertIs(alan["x-arama"], True)
            self.assertEqual(alan["x-sira"], 6)
            self.assertEqual(
                alan["x-yardim"], "Adayı getiren kişiyi seçin. Müşteri satın alırsa hakediş bu kişiye yazılır."
            )
            self.assertIn("istoc-cozum-05", alan["enum"])
            self.assertEqual(alan["x-etiketler"]["istoc-cozum-05"], "Seda Özdemir")
            self.assertEqual(set(alan["enum"]), set(alan["x-etiketler"]))
            self.assertEqual(sema["required"], ["ad", "kaynak", "sahip_kodu"])
            self.assertEqual(sema["properties"]["ihtiyac"]["x-sira"], 7)
            # Alan formda kaynaktan sonra, ihtiyaçtan önce gelir.
            adlar = list(sema["properties"])
            self.assertEqual(adlar[adlar.index("kaynak") : adlar.index("ihtiyac") + 1], ["kaynak", "sahip_kodu", "ihtiyac"])

    def test_ortak_kendi_adina_kaydeder_formda_satis_temsilcisi_alani_yoktur(self):
        for kullanici in (ORTAK, LIDER):
            self.ol(kullanici)
            for form in ("aday", "firsat", "ice-aktar"):
                self.assertNotIn("sahip_kodu", self.sema(form)["properties"])
                self.assertNotIn("sahip_kodu", self.sema(form)["required"])
            self.assertEqual(self.sema("aday")["properties"]["ihtiyac"]["x-sira"], 7)
        self.ol(ORTAK)
        # Ortak başkasının kodunu gönderse de kayıt kendi adına açılır.
        veri = kayitlar.aday_ekle(self.b, {"alanlar": {**self.ALANLAR, "sahip_kodu": "istoc-cozum-03"}})
        self.assertEqual(veri["aday"]["sahip_kodu"], "istoc-cozum-05")
        self.assertEqual(bildirim.bildirim_listesi(self.b)["okunmamis"][0]["tur"], "hatirlatma")

    def test_personelin_sectigi_kisi_adayin_satis_temsilcisi_olur_ve_bildirim_alir(self):
        self.ol(SAHIP)
        veri = kayitlar.aday_ekle(self.b, {"alanlar": {**self.ALANLAR, "sahip_kodu": "istoc-cozum-05"}})
        self.assertEqual([veri["aday"]["sahip_kodu"], veri["aday"]["sahip_adi"]], ["istoc-cozum-05", "Seda Özdemir"])
        self.assertEqual(veri["hareketler"][0]["cumle"], "Bu kaydı siz açtınız.")
        kod = veri["aday"]["kod"]
        # Yönetim ekibinin kendi bildirimi yoktur.
        self.assertEqual(bildirim.bildirim_listesi(self.b)["cumle"], "Okunmamış bildiriminiz yok.")
        self.ol(ORTAK)
        ilk = bildirim.bildirim_listesi(self.b)["okunmamis"][0]
        self.assertEqual(
            {ad: ilk[ad] for ad in ("tur", "cumle", "kayit_turu", "kayit_kodu", "kayit_adi", "tarih", "okundu")},
            {
                "tur": "atama",
                "cumle": "Murat Bey “Kartvizit Müşterisi” adlı adayı sizin adınıza kaydetti.",
                "kayit_turu": "aday",
                "kayit_kodu": kod,
                "kayit_adi": "Kartvizit Müşterisi",
                "tarih": BUGUN,
                "okundu": False,
            },
        )
        # Kayıt satış temsilcisinindir. Temsilci kaydı görür, başka ortak göremez.
        self.assertEqual(kayitlar.aday_getir(self.b, kod)["hareketler"][0]["cumle"], "Murat Bey bu kaydı açtı.")
        self.ol(LIDER)
        self.hata(404, kayitlar.aday_getir, kod)

    def test_personel_satis_temsilcisi_secmeden_ya_da_listede_olmayan_kisiyle_kaydedemez(self):
        self.ol(SAHIP)
        once = len(kayitlar.aday_listesi(self.b, None)["adaylar"])
        secmeden = self.hata(400, kayitlar.aday_ekle, {"alanlar": self.ALANLAR})
        self.assertEqual([secmeden.kod, secmeden.mesaj], ["alan-gecersiz", "Satış temsilcisi alanını doldurun."])
        for kod in ("yok-01", MUHASEBE, "Administrator"):
            yanlis = self.hata(400, kayitlar.aday_ekle, {"alanlar": {**self.ALANLAR, "sahip_kodu": kod}})
            self.assertEqual([yanlis.kod, yanlis.mesaj], ["alan-gecersiz", "Satış temsilcisi alanını düzeltin."])
        self.assertEqual(len(kayitlar.aday_listesi(self.b, None)["adaylar"]), once)

    def test_satis_temsilcisi_sonradan_degisir_ve_donusumde_korunur(self):
        self.ol(OPERASYON)
        veri = kayitlar.aday_ekle(self.b, {"alanlar": {**self.ALANLAR, "sahip_kodu": "istoc-cozum-05"}})
        kod = veri["aday"]["kod"]
        # `PATCH sahip_kodu` aynı alanı değiştirir.
        atanan = kayitlar.aday_guncelle(self.b, kod, {"sahip_kodu": "istoc-cozum-03", "surum": veri["aday"]["surum"]})
        self.assertEqual(atanan["aday"]["sahip_kodu"], "istoc-cozum-03")
        donusum = {"surum": atanan["aday"]["surum"], "alanlar": {"firsat_adi": "Kartvizit paketi", "tutar": 1000}}
        sonuc = kayitlar.aday_donustur(self.b, kod, donusum)
        self.assertEqual(kayitlar.firsat_getir(self.b, sonuc["firsat_kodu"])["firsat"]["sahip_kodu"], "istoc-cozum-03")
        self.ol(LIDER)
        cumleler = [x["cumle"] for x in bildirim.bildirim_listesi(self.b)["okunmamis"]]
        self.assertIn("Kerem Polat “Kartvizit Müşterisi” adlı adayı size atadı.", cumleler)

    def test_firsat_formunda_satis_temsilcisi_istege_baglidir(self):
        self.ol(SAHIP)
        sema = self.sema("firsat")
        alan = sema["properties"]["sahip_kodu"]
        self.assertEqual([alan["title"], alan["x-sira"], alan["x-arama"]], ["Satış temsilcisi", 7, True])
        self.assertEqual(
            alan["x-yardim"],
            "Satış kapanırsa hakediş bu kişiye yazılır. Seçmezseniz kurumun satış temsilcisi yazılır.",
        )
        self.assertEqual(sema["required"], ["ad", "kurum_kodu", "tutar"])
        self.assertEqual(list(sema["properties"])[-1], "sahip_kodu")
        alanlar = {"ad": "Akın Mobilya yeni şube", "kurum_kodu": "KRM-0001", "tutar": 20000}
        # Seçim yoksa sorumlu kurumun satış temsilcisidir.
        self.assertEqual(kayitlar.firsat_ekle(self.b, {"alanlar": alanlar})["firsat"]["sahip_kodu"], "istoc-cozum-05")
        secili = kayitlar.firsat_ekle(self.b, {"alanlar": {**alanlar, "sahip_kodu": "istoc-cozum-03"}})
        self.assertEqual(secili["firsat"]["sahip_kodu"], "istoc-cozum-03")
        yanlis = self.hata(400, kayitlar.firsat_ekle, {"alanlar": {**alanlar, "sahip_kodu": "yok-01"}})
        self.assertEqual(yanlis.mesaj, "Satış temsilcisi alanını düzeltin.")
        self.ol(ORTAK)
        kendi = kayitlar.firsat_ekle(self.b, {"alanlar": {**alanlar, "sahip_kodu": "istoc-cozum-03"}})
        self.assertEqual(kendi["firsat"]["sahip_kodu"], "istoc-cozum-05")

    def test_personel_onizlemeyi_temsilci_secmeden_gorur_ice_aktarmak_icin_temsilci_secer(self):
        self.ol(SAHIP)
        sema = self.sema("ice-aktar")
        self.assertEqual(sema["required"], ["kaynak", "sahip_kodu"])
        self.assertEqual(sema["properties"]["sahip_kodu"]["x-sira"], 2)
        self.assertEqual(
            sema["properties"]["sahip_kodu"]["x-yardim"],
            "Bu adayları getiren kişiyi seçin. Müşteri satın alırsa hakediş bu kişiye yazılır.",
        )
        govde = {"csv": self.CSV, "kaynak": "fuar"}
        self.assertEqual(aktarim.ice_aktarma_onizle(self.b, govde)["yeni_sayisi"], 1)
        for eksik in (govde, {**govde, "sahip_kodu": "yok-01"}):
            hata = self.hata(400, aktarim.ice_aktar, eksik)
            self.assertEqual([hata.kod, hata.mesaj], ["dosya-gecersiz", "Satış temsilcisini seçin."])
        sonuc = aktarim.ice_aktar(self.b, {**govde, "sahip_kodu": "istoc-cozum-05"})
        self.assertEqual(sonuc["eklenen_sayisi"], 1)
        eklenen = next(a for a in kayitlar.aday_listesi(self.b, None)["adaylar"] if a["ad"] == "Kartvizit Bir")
        self.assertEqual(eklenen["sahip_kodu"], "istoc-cozum-05")
        self.ol(ORTAK)
        self.assertEqual(
            bildirim.bildirim_listesi(self.b)["okunmamis"][0]["cumle"],
            "Murat Bey “Kartvizit Bir” adlı adayı sizin adınıza kaydetti.",
        )

    def test_ortak_dosyayi_kendi_adina_ice_aktarir(self):
        sonuc = aktarim.ice_aktar(self.b, {"csv": self.CSV, "kaynak": "fuar", "sahip_kodu": "istoc-cozum-03"})
        self.assertEqual(sonuc["eklenen_sayisi"], 1)
        eklenen = next(a for a in kayitlar.aday_listesi(self.b, None)["adaylar"] if a["ad"] == "Kartvizit Bir")
        self.assertEqual(eklenen["sahip_kodu"], "istoc-cozum-05")


def tanitim(kayit_kodu: str, **alanlar) -> dict:
    return {"tur": "tanitim", "kayit_turu": "aday", "kayit_kodu": kayit_kodu, "alanlar": {"kitle": "mali-musavir", **alanlar}}


def teklif_postasi(teklif_kodu: str, kayit_kodu: str = "FRS-0001") -> dict:
    return {"tur": "teklif", "kayit_turu": "firsat", "kayit_kodu": kayit_kodu, "teklif_kodu": teklif_kodu, "alanlar": {}}


def pdf_bilgisi(icerik: bytes) -> dict:
    """PDF'in sayfa sayısı, sayfa boyutu ve yazı tipleri. `gomulu` listesi dosyası PDF'e gömülmüş yazı tipleridir."""
    from pypdf import PdfReader

    okuyucu = PdfReader(io.BytesIO(icerik))
    adlar, gomulu = set(), set()
    for sayfa in okuyucu.pages:
        yazi_tipleri = sayfa["/Resources"].get("/Font") or {}
        for anahtar in yazi_tipleri:
            yazi_tipi = yazi_tipleri[anahtar].get_object()
            ad = str(yazi_tipi.get("/BaseFont"))
            adlar.add(ad)
            alt = yazi_tipi.get("/DescendantFonts")
            tanim = (alt[0].get_object() if alt else yazi_tipi).get("/FontDescriptor")
            if tanim and any(dosya in tanim.get_object() for dosya in ("/FontFile", "/FontFile2", "/FontFile3")):
                gomulu.add(ad)
    kutu = okuyucu.pages[0].mediabox
    return {
        "sayfa": len(okuyucu.pages),
        "boyut": [round(float(kutu.width)), round(float(kutu.height))],
        "yazi_tipleri": adlar,
        "gomulu": gomulu,
    }


class EpostaTesti(CrmTesti):
    def ayar_yaz(self, **degisen) -> dict:
        """Ayarları işletme sahibi olarak değiştirir ve önceki kullanıcıya döner."""
        onceki = frappe.session.user
        self.ol(SAHIP)
        ayar = eposta.ayarlari_getir(self.b)
        sonuc = eposta.ayarlari_yaz(self.b, {"alanlar": {**ayar["alanlar"], **degisen}, "surum": ayar["surum"]})
        self.ol(onceki)
        return sonuc


class TestEpostaOnizleme(EpostaTesti):
    def test_kitleler_kartlar_urunler_ve_form_semasi(self):
        veri = eposta.secenekler(self.b)
        self.assertEqual(
            [k["kod"] for k in veri["kitleler"]], ["mali-musavir", "ik-yonetici", "ik-calisan", "muhasebe-muduru"]
        )
        self.assertEqual([len(veri["kartlar"]), len(veri["urunler"]), veri["en_cok_kart"]], [10, 7, 3])
        self.assertTrue(veri["gonderim_hazir"])
        self.assertEqual(set(veri["kartlar"][0]), {"kod", "baslik", "metin"})
        alanlar = kayitlar.sema_getir(self.b, "eposta")["sema"]["properties"]
        # Metin formda değildir. Kullanıcı metni şablonun üstünde değiştirir.
        self.assertFalse({"konu", "giris", "kapanis"} & set(alanlar))
        self.assertEqual([alanlar["kartlar"]["type"], alanlar["kartlar"]["maxItems"]], ["array", 3])
        for form in ("eposta-teklif", "eposta-ayarlari", "ice-aktar", "kurum-ust"):
            self.assertEqual(kayitlar.sema_getir(self.b, form)["tur"], form)

    def test_tanitim_epostasi_adayin_adiyla_ve_kurumuyla_hazirlanir(self):
        veri = eposta.onizle(self.b, tanitim("ADY-0001"))
        self.assertEqual(veri["konu"], "Müşterilerinizin SGK teşvikleri tek panelde")
        self.assertEqual([veri["alici_adi"], veri["alici_adresi"]], ["Ayşe Korkmaz", "aday01@ornek.test"])
        self.assertEqual([veri["ekler"], veri["belge_html"]], [[], None])
        self.assertIn("Sayın Ayşe Korkmaz,", veri["html"])
        self.assertIn("Bu notu Korkmaz Züccaciye için hazırladık.", veri["html"])
        self.assertIn("Sayın Ayşe Korkmaz,", veri["duz_metin"])
        self.assertNotRegex(veri["html"], r"<script|<style|class=")
        self.assertEqual(veri["html"].count("<table"), 1)
        self.assertTrue(veri["html"].startswith("<!doctype html>"))
        self.assertIn("Ücretsiz deneyin", veri["html"])
        self.assertTrue(veri["duz_metin"].endswith("Bu e-postaları almak istemiyorsanız bize yazın: sgk@turksab.com\n"))

    def test_kullanicinin_metni_kacislanir_ve_en_cok_uc_kart_konur(self):
        veri = eposta.onizle(
            self.b,
            tanitim(
                "ADY-0001",
                konu="Kısa not",
                giris="<b>Merhaba</b>\nİkinci satır",
                kartlar=["tesvik", "vizite", "iskur"],
                talep=True,
            ),
        )
        self.assertEqual(veri["konu"], "Kısa not")
        self.assertIn("&lt;b&gt;Merhaba&lt;/b&gt;", veri["html"])
        self.assertNotIn("<b>Merhaba</b>", veri["html"])
        self.assertIn("Segika hakkında bilgi istediğiniz için teşekkür ederiz.", veri["html"])
        self.assertEqual(veri["html"].count('data-bolum="kart"'), 3)
        dort = tanitim("ADY-0001", kartlar=["tesvik", "vizite", "iskur", "kimlik"])
        self.assertEqual(self.hata(400, eposta.onizle, dort).mesaj, "En çok 3 kart seçin.")
        self.hata(400, eposta.onizle, tanitim("ADY-0001", kartlar=["olmayan"]))
        self.hata(400, eposta.onizle, tanitim("ADY-0001", kitle="olmayan"))

    def test_teklif_epostasina_ozet_ve_pdf_eki_konur(self):
        veri = eposta.onizle(self.b, teklif_postasi("TKL-0001"))
        self.assertEqual([veri["alici_adi"], veri["alici_adresi"]], ["Selin Akın", "kisi01@ornek.test"])
        self.assertEqual(veri["konu"], "Fiyat teklifiniz (TKL-0001)")
        self.assertEqual(
            veri["ekler"],
            [{"ad": "Teklif-TKL-0001.pdf", "tur": "application/pdf", "aciklama": "Teklif belgesi PDF olarak eklenir."}],
        )
        self.assertIn("115.200 ₺", veri["html"])
        self.assertIn("Mağaza paketi (yıllık), 2 adet: 115.200 ₺", veri["html"])
        self.assertIn("Teklif 30 Kasım 2026 Pazartesi gününe kadar geçerlidir.", veri["html"])
        self.assertNotIn("Ücretsiz deneyin", veri["html"])
        for parca in (
            "Akın Mobilya için hazırlandı.",
            "Genel toplam",
            "Sayın Selin Akın,",
            "10 Kasım 2026 Salı günü",
            "%20",
            "Örnek Yazılım A.Ş.",
            "Fiyatlara KDV dahildir.",
            "Teklif numarası: TKL-0001",
        ):
            self.assertIn(parca, veri["belge_html"])

    def test_teklif_belgesi_dort_bolumdur_ve_gecerlilik_suresini_yazar(self):
        belge = eposta.onizle(self.b, teklif_postasi("TKL-0001"))["belge_html"]
        self.assertEqual(re.findall(r'data-sayfa="([a-z]+)"', belge), ["kapak", "ozet", "ozellikler", "hesap"])
        self.assertIn('<td class="e">Geçerlilik süresi</td><td><div class="d">20 gün</div></td>', belge)
        self.assertIn(
            '<td class="e">Son geçerlilik günü</td><td><div class="d">30 Kasım 2026 Pazartesi günü</div></td>', belge
        )
        # Belge kendi kendine yeter: yazı tipi ve logo gömülüdür, dış adresten dosya istenmez.
        self.assertEqual(belge.count("@font-face{"), 4)
        self.assertEqual(belge.count('src="data:image/png;base64,'), 4)
        self.assertNotRegex(belge, r'(src|href)="(?!data:)')
        self.assertNotRegex(belge, r"url\((?!data:font/woff;base64,)")
        self.assertNotRegex(belge, r"<script|<link|@import")

    def test_gecerlilik_gunu_olmayan_teklifin_suresi_belirtilmedi_yazilir(self):
        alanlar = {"para_birimi": "TRY", "kalemler": [{"urun_kodu": "URN-0001", "miktar": 1}]}
        yeni = teklif.teklif_ekle(self.b, {"firsat_kodu": "FRS-0001", "alanlar": alanlar})
        self.assertIsNone(yeni["gecerlilik_tarihi"])
        belge = eposta.onizle(self.b, teklif_postasi(yeni["kod"]))["belge_html"]
        self.assertIn('<td class="e">Geçerlilik süresi</td><td><div class="d">Belirtilmedi</div></td>', belge)
        self.assertIn('<td class="e">Son geçerlilik günü</td><td><div class="d">Belirtilmedi</div></td>', belge)
        self.assertIn("Geçerlilik günü belirtilmedi.", belge)

    def test_gun_farki_tam_gun_sayar(self):
        self.assertEqual(eposta.gun_farki("2026-11-10", "2026-11-30"), "20 gün")
        self.assertEqual(eposta.gun_farki("2026-11-10", "2026-11-10"), "0 gün")
        self.assertEqual(eposta.gun_farki("2026-12-31", "2027-01-01"), "1 gün")
        # Son gün yoksa, geçmişteyse ya da tarih bozuksa süre yazılmaz.
        self.assertIsNone(eposta.gun_farki("2026-11-10", None))
        self.assertIsNone(eposta.gun_farki("2026-11-10", "2026-11-09"))
        self.assertIsNone(eposta.gun_farki("2026-11-10", "bozuk"))

    def test_gorulemeyen_kayit_eksik_teklif_ve_adresi_olmayan_aday_reddedilir(self):
        self.hata(404, eposta.onizle, tanitim("ADY-0008"))
        self.hata(404, eposta.onizle, teklif_postasi("TKL-0002"))
        self.hata(404, eposta.onizle, teklif_postasi("TKL-0001", "FRS-0002"))
        eksik = {"tur": "teklif", "kayit_turu": "firsat", "kayit_kodu": "FRS-0001", "alanlar": {}}
        self.hata(400, eposta.onizle, eksik)
        self.hata(400, eposta.onizle, {**tanitim("ADY-0001"), "tur": "olmayan"})
        self.hata(400, eposta.onizle, {**tanitim("KSI-0001"), "kayit_turu": "kisi"})
        frappe.set_user("Administrator")
        belge = frappe.get_doc("CRM Lead", frappe.db.get_value("CRM Lead", {"sp_kod": "ADY-0001"}, "name"))
        belge.email = None
        belge.save()
        self.ol(ORTAK)
        self.assertEqual(self.hata(409, eposta.onizle, tanitim("ADY-0001")).kod, "eposta-yok")

    def test_sablon_cikti_ornek_api_ile_birebir_aynidir(self):
        # Beklenen çıktıyı ön yüzün örnek API şablonları üretti: crmEpostaSablonu.ts ve crmTeklifBelgesi.ts.
        # Dosya: veri/sablon_eslik.json. Dosyayı `veri/eslik_uret.mjs` betiği yeniden üretir.
        with open(os.path.join(eposta_sablonu.KLASOR, "sablon_eslik.json"), encoding="utf-8") as dosya:
            eslik = json.load(dosya)
        girdi, beklenen, ozetler = eslik["girdi"], eslik["beklenen"], eslik["ozetler"]

        def ozet(metin: str) -> str:
            return hashlib.sha256(metin.encode("utf-8")).hexdigest()

        self.assertEqual(eslik["epostalar"], ["tanitim", "sade", "teklif", "teklif2", "duzenlenen", "duzenleme", "kisa", "randevulu", "kisa_randevulu", "teklif_secenekli", "teklif_onizleme", "teklif_giden"])
        for ad in eslik["epostalar"]:
            self.assertEqual(eposta_sablonu.eposta_html(girdi[ad]), beklenen[f"{ad}.html"], ad)
            self.assertEqual(eposta_sablonu.eposta_metni(girdi[ad]), beklenen[f"{ad}.metin"], ad)
        # Gömülü yazı tipi ve logo örnek API'dekiyle bayt bayt aynıdır.
        self.assertEqual(ozet(teklif_belgesi.yazi_tipi_css()), ozetler["yazi_tipi_css"])
        self.assertEqual(ozet(teklif_belgesi.logo_verisi()), ozetler["logo_verisi"])
        self.assertEqual(
            eslik["belgeler"],
            [
                "belge", "belge_gunsuz", "belge_ozellikli", "belge_kacis", "belge_sablonlu", "belge_iskontosuz", "belge_thoptan",
                "belge_secenekli", "belge_kapsamli", "belge_cok_paketli", "belge_genel_hitapli", "belge_bitisik_hitapli",
                "belge_ozel_hitapli", "belge_baska_hitapli", "belge_yalniz_hitapli",
            ],
        )
        isaretler = eslik["isaretler"]
        for ad in eslik["belgeler"]:
            belge = teklif_belgesi.teklif_belgesi(girdi[ad])
            # Eşlik dosyasında gömülü veri yerine işaret vardır. Karşılaştırma önce okunur metinle yapılır.
            kisa = belge.replace(teklif_belgesi.yazi_tipi_css(), isaretler["yazi_tipi_css"]).replace(
                teklif_belgesi.logo_verisi(), isaretler["logo_verisi"]
            )
            self.assertEqual(kisa, beklenen[ad], ad)
            # Tam çıktının özeti de aynıdır. Böylece belge örnek API'nin belgesiyle bayt bayt aynıdır.
            self.assertEqual(ozet(belge), ozetler[ad], ad)
        # Özet sayfasında tek hitap vardır. Kişi biliniyorsa hitap onun adıdır.
        for ad, hitaplar in (
            ("genel", ["Sayın Selin Akın,"]),
            ("bitisik", ["Sayın Yetkili,", "Sayın Yetkili</div>"]),
            ("ozel", ["Sayın Örnek Kişi,"]),
            # İkinci satır hitap değildir. Satışçının yazısıdır ve kalır.
            ("baska", ["Sayın müşterimiz,", "Sayın Selin Akın,"]),
            ("yalniz", ["Sayın Yetkili,", "Sayın Yetkili</div>"]),
        ):
            sayfa = teklif_belgesi.teklif_belgesi(girdi[f"belge_{ad}_hitapli"]).split('data-sayfa="ozet"')[1].split("data-sayfa=")[0]
            self.assertEqual(re.findall(r"Sayın [^<,]+(?:,|</div>)", sayfa), hitaplar, ad)
        # Kabul edilen teklifin çıktısı saklanan belgeyi bozmaz, sonuna bir sayfa ekler.
        self.assertEqual(eslik["onaylar"], ["onay_paketli", "onay_gunlu"])
        for ad in eslik["onaylar"]:
            belge = teklif_belgesi.teklif_belgesi(girdi[girdi[ad]["belge"]])
            ekli = teklif_belgesi.onay_ekli(belge, girdi[ad]["onay"])
            self.assertTrue(ekli.startswith(belge.rpartition("</body>")[0]))
            self.assertEqual(ozet(ekli), ozetler[ad], ad)
        self.assertEqual(teklif_belgesi.onay_ekli(belge, None), belge)
        # Eşlik girdisi Thoptan'ın güncel metnidir. Metin değişince eşlik dosyası yeniden üretilir.
        thoptan = {ad: teklif_belgesi.sablon("thoptan")[ad] for ad in girdi["belge_thoptan"]["sablon"]}
        self.assertEqual(girdi["belge_thoptan"]["sablon"], thoptan)
        gunsuz = teklif_belgesi.teklif_belgesi(girdi["belge_gunsuz"])
        self.assertEqual(gunsuz.count('<div class="d">Belirtilmedi</div>'), 3)
        ozellikli = teklif_belgesi.teklif_belgesi(girdi["belge_ozellikli"])
        self.assertIn("<br>✓ SGK teşvik hesaplama<br>✓ Toplu işlem", ozellikli)
        kacis = teklif_belgesi.teklif_belgesi(girdi["belge_kacis"])
        self.assertIn("Paket &lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt;", kacis)
        self.assertNotIn("<script", kacis)
        # İskonto yoksa belgede iskonto sütunu ve satırı olmaz. Alan verilmezse iskonto var sayılır.
        self.assertIs(girdi["belge_iskontosuz"]["iskonto_var"], False)
        iskontosuz = teklif_belgesi.teklif_belgesi(girdi["belge_iskontosuz"])
        self.assertNotIn("İskonto", iskontosuz)
        self.assertEqual(iskontosuz.count('<th scope="col"'), 5)
        self.assertNotIn("iskonto_var", girdi["belge"])
        self.assertEqual(teklif_belgesi.teklif_belgesi(girdi["belge"]).count('<th scope="col"'), 6)

    def test_secenekli_teklifin_belgesi_ve_epostasi_toplam_yazmaz(self):
        alanlar = {
            "sunum": "secenek",
            "para_birimi": "TRY",
            "kapak_yazisi": "Size özel kapak yazısı.\nİkinci paragraf.",
            "kosullar": "Bu teklife özel koşul.",
            "kalemler": [
                {"urun_kodu": "URN-0001", "miktar": 1, "kapsam": "Aylık, 100 kullanıcı"},
                {"urun_kodu": "URN-0002", "miktar": 2},
            ],
        }
        frappe.db.set_value("CRM Product", "URN-0001", "sp_ozellikler", "Örnek özellik")
        yeni = teklif.teklif_ekle(self.b, {"firsat_kodu": "FRS-0001", "alanlar": alanlar})
        veri = eposta.onizle(self.b, teklif_postasi(yeni["kod"]))
        for ad in ("html", "duz_metin", "belge_html"):
            self.assertIn("24.000 TL + KDV", veri[ad], ad)
            self.assertIn("96.000 TL + KDV", veri[ad], ad)
            self.assertIn("Aylık, 100 kullanıcı", veri[ad], ad)
            self.assertIn("Örnek özellik", veri[ad], ad)
            self.assertIn("2 adet", veri[ad], ad)
            for yasak in ("Genel toplam", "Ara toplam", "144.000", "120.000", "KDV dahil"):
                self.assertNotIn(yasak, veri[ad], f"{ad}: {yasak}")
        self.assertIn("Size özel kapak yazısı.<br><br>İkinci paragraf.", veri["belge_html"])
        self.assertIn("<li>Bu teklife özel koşul.</li>", veri["belge_html"])
        # Teklifin izi de bu metinleri taşır. Metin değişirse eski belge yeniden gönderilmez.
        t = teklif.teklif_getir(self.b, yeni["kod"])
        iz = eposta_sonucu.teklif_izi(t)
        for ek in ({"kosullar": "x"}, {"kapak_yazisi": "x"}, {"sunum": "toplam"}):
            self.assertNotEqual(eposta_sonucu.teklif_izi({**t, **ek}), iz)
        # Tek toplamlı teklifin izi eski hesapla aynıdır. Kayıtlı gönderimler geçerli kalır.
        t = teklif.teklif_getir(self.b, "TKL-0001")
        eski = [t[ad] for ad in ("para_birimi", "gecerlilik_tarihi", "genel_toplam", "kalemler")]
        beklenen = hashlib.sha256(json.dumps(eski, ensure_ascii=False, sort_keys=True, default=str).encode()).hexdigest()
        self.assertEqual(eposta_sonucu.teklif_izi(t), beklenen)
        dosya = eposta.teklif_pdf(self.b, yeni["kod"])[1]
        self.assertEqual(dosya[:5], b"%PDF-")

    def test_iskonto_yoksa_belgede_iskonto_sutunu_ve_satiri_olmaz(self):
        # Kaynak: `crmEposta.test.ts` içindeki aynı adlı test.
        iskontosuz = eposta.onizle(self.b, teklif_postasi("TKL-0001"))["belge_html"]
        self.assertIn("Birim fiyat", iskontosuz)
        self.assertNotIn("İskonto", iskontosuz)
        self.assertEqual(
            re.findall(r'<th scope="col"[^>]*>([^<]+)</th>', iskontosuz), ["Ürün", "Miktar", "Birim fiyat", "KDV", "Toplam"]
        )
        self.assertIn(
            '<td>2</td><td>48.000 ₺</td><td>%20</td><td class="k">115.200 ₺</td></tr>', iskontosuz
        )
        alanlar = {"para_birimi": "TRY", "kalemler": [{"urun_kodu": "URN-0002", "miktar": 2, "iskonto_yuzdesi": 10}]}
        yeni = teklif.teklif_ekle(self.b, {"firsat_kodu": "FRS-0001", "alanlar": alanlar})
        iskontolu = eposta.onizle(self.b, teklif_postasi(yeni["kod"]))["belge_html"]
        self.assertIn(">İskonto</th>", iskontolu)
        self.assertIn("%10", iskontolu)
        self.assertIn(">İskonto</td>", iskontolu)
        self.assertEqual(
            re.findall(r'<th scope="col"[^>]*>([^<]+)</th>', iskontolu),
            ["Ürün", "Miktar", "Birim fiyat", "İskonto", "KDV", "Toplam"],
        )
        # Kalemlerden biri iskontoluysa sütun bütün kalemlerde çizilir.
        karisik = {
            "para_birimi": "TRY",
            "kalemler": [{"urun_kodu": "URN-0001", "miktar": 1}, {"urun_kodu": "URN-0002", "miktar": 1, "iskonto_yuzdesi": 5}],
        }
        ikili = teklif.teklif_ekle(self.b, {"firsat_kodu": "FRS-0001", "alanlar": karisik})
        belge = eposta.onizle(self.b, teklif_postasi(ikili["kod"]))["belge_html"]
        self.assertIn("<td>%0</td>", belge)
        self.assertIn("<td>%5</td>", belge)

    def test_para_ve_yuzde_yazimi(self):
        self.assertEqual(eposta.para(115200, "TRY"), "115.200 ₺")
        self.assertEqual(eposta.para(600, "USD"), "$600,00")
        self.assertEqual(eposta.para(1081.82, "EUR"), "€1.081,82")
        self.assertEqual([eposta.yuzde(0.2), eposta.yuzde(0.125), eposta.yuzde(0)], ["%20", "%12,5", "%0"])


class TestEpostaGonderimi(EpostaTesti):
    def test_tanitim_kuyruga_alinir_gecmise_yazilir_ve_ayni_anahtarla_iki_kez_gitmez(self):
        ilk = eposta.gonder(self.b, tanitim("ADY-0001"), "deneme-1")
        self.assertTrue(ilk["kod"].startswith("EPG-"))
        self.assertEqual([ilk["durum"], ilk["cumle"]], ["kuyrukta", "E-posta gönderim sırasında bekliyor."])
        self.assertRegex(ilk["zaman"], r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$")
        ikinci = eposta.gonder(self.b, tanitim("ADY-0001"), "deneme-1")
        self.assertEqual(ikinci["kod"], ilk["kod"])
        aday = kayitlar.aday_getir(self.b, "ADY-0001")
        epostalar = [h for h in aday["hareketler"] if h["tur"] == "eposta"]
        self.assertEqual([h["cumle"] for h in epostalar], ["E-postanız gönderim sırasında bekliyor."])
        self.assertEqual(epostalar[0]["ozet"], "Müşterilerinizin SGK teşvikleri tek panelde")
        # E-posta Frappe'nin kuyruğundadır. Gerçek e-posta gönderilmez.
        frappe.set_user("Administrator")
        aday_adi = frappe.db.get_value("CRM Lead", {"sp_kod": "ADY-0001"}, "name")
        kayit = frappe.get_doc("SP Eposta Gonderimi", ilk["kod"])
        kuyruklar = frappe.get_all(
            "Email Queue",
            filters={"reference_doctype": "CRM Lead", "reference_name": aday_adi},
            fields=["name", "sender", "status", "email_account", "communication", "message", "message_id"],
        )
        self.assertEqual(len(kuyruklar), 1)
        kuyruk = kuyruklar[0]
        self.assertEqual([kuyruk.name, kuyruk.status, kuyruk.email_account], [kayit.kuyruk_kaydi, "Not Sent", "Mailgun"])
        self.assertEqual(kuyruk.sender, "Segika <satis@ornek.test>")
        self.assertEqual(kuyruk.message_id, kayit.mesaj_kimligi)
        self.assertIn("Reply-To: seda.ozdemir.istoc@localhost.test", kuyruk.message)
        self.assertIn("X-Mailgun-Variables", kuyruk.message)
        ileti = email.message_from_string(kuyruk.message, policy=policy.default)
        resimleri_denetle(self, ileti.get_body(("html",)).get_content(), ileti=ileti)
        alicilar = frappe.get_all("Email Queue Recipient", filters={"parent": kuyruk.name}, pluck="recipient")
        self.assertEqual(alicilar, ["aday01@ornek.test"])
        iletisim = frappe.get_doc("Communication", kuyruk.communication)
        self.assertEqual(
            [iletisim.reference_doctype, iletisim.reference_name, iletisim.sent_or_received, iletisim.recipients],
            ["CRM Lead", aday_adi, "Sent", "aday01@ornek.test"],
        )
        self.assertEqual(kayit.iletisim_kaydi, iletisim.name)
        self.assertIn("Sayın Ayşe Korkmaz,", iletisim.content)
        # Yazışma kaydında logo resmi yerine marka adı durur. Resim kalsaydı Frappe her e-postada yeni bir dosya açardı.
        self.assertNotRegex(iletisim.content, "<img|<!--")
        self.assertFalse(frappe.db.exists("File", {"attached_to_doctype": "Communication", "attached_to_name": iletisim.name}))

    def test_teklif_epostasina_pdf_eklenir_ve_teklif_gidince_gonderildi_olur(self):
        alanlar = {"para_birimi": "TRY", "kalemler": [{"urun_kodu": "URN-0001", "miktar": 1}]}
        yeni = teklif.teklif_ekle(self.b, {"firsat_kodu": "FRS-0001", "alanlar": alanlar})
        self.assertEqual(yeni["durum"], "taslak")
        sonuc = eposta.gonder(self.b, teklif_postasi(yeni["kod"]))
        self.assertEqual(sonuc["durum"], "kuyrukta")
        self.assertEqual(teklif.teklif_getir(self.b, yeni["kod"])["durum"], "taslak")
        frappe.set_user("Administrator")
        kayit = frappe.get_doc("SP Eposta Gonderimi", sonuc["kod"])
        frappe.db.set_value("Email Queue", kayit.kuyruk_kaydi, "status", "Sent")
        self.ol(ORTAK)
        self.assertEqual(teklif.teklif_getir(self.b, yeni["kod"])["durum"], "gonderildi")
        frappe.set_user("Administrator")
        # Frappe eki e-postanın MIME gövdesine koyar. PDF base64 olarak yazılır ve "JVBERi0" ile başlar.
        mesaj = frappe.db.get_value("Email Queue", kayit.kuyruk_kaydi, "message")
        self.assertIn(f'filename="Teklif-{yeni["kod"]}.pdf"', mesaj)
        self.assertIn("Content-Type: application/pdf", mesaj)
        self.assertIn("JVBERi0", mesaj)
        self.assertEqual(kayit.teklif, yeni["kod"])
        self.assertEqual(frappe.db.get_value("Communication", kayit.iletisim_kaydi, "has_attachment"), 1)

    def test_teklif_giderken_onay_baglantisi_olusur_onizleme_olusturmaz(self):
        paketli = {"sunum": "secenek", "para_birimi": "TRY", "kalemler": [{"urun_kodu": "URN-0001", "miktar": 1}, {"urun_kodu": "URN-0002", "miktar": 1}]}
        for alanlar, yazi, adim in ((paketli, "Paketinizi seçin", "/onay"), ({**paketli, "sunum": "toplam"}, "Teklifi tarayıcınızda açın", "")):
            self.ol(ORTAK)
            yeni = teklif.teklif_ekle(self.b, {"firsat_kodu": "FRS-0001", "alanlar": alanlar})
            onizleme = eposta.onizle(self.b, teklif_postasi(yeni["kod"]))
            self.assertEqual(frappe.db.count("SP CRM Teklif Baglantisi", {"teklif": yeni["kod"]}), 0)
            self.assertIn(yazi, onizleme["html"])
            self.assertEqual(onizleme["baglanti_notu"], "Müşterinin açacağı bağlantı e-posta giderken oluşur.")
            istek = {**teklif_postasi(yeni["kod"]), "kaynak_izi": onizleme["kaynak_izi"]}
            sonuc = eposta.gonder(self.b, istek, "anahtar-" + yeni["kod"])
            adres = teklif.teklif_getir(self.b, yeni["kod"])["baglanti"]["adres"] + adim
            kayit = frappe.get_doc("SP Eposta Gonderimi", sonuc["kod"])
            self.assertIn(f'href="{adres.replace("&", "&amp;")}"', kayit.html)
            self.assertRegex(kayit.html, rf"{yazi}</a>")
            self.assertIn(f"{yazi}: {adres}", kayit.duz_metin)
            # Aynı istek yeniden gelirse ikinci bağlantı ve ikinci e-posta oluşmaz.
            self.assertEqual(eposta.gonder(self.b, istek, "anahtar-" + yeni["kod"])["kod"], sonuc["kod"])
            self.assertEqual(frappe.db.count("SP CRM Teklif Baglantisi", {"teklif": yeni["kod"]}), 1)
            self.assertIsNone(eposta.onizle(self.b, teklif_postasi(yeni["kod"]))["baglanti_notu"])
            # Fiyatı silinen paketli teklifin e-postası yeniden gönderilmez.
            if adim:
                satir = {"parent": yeni["kod"], "idx": 1}
                fiyat = frappe.db.get_value("SP CRM Teklif Kalemi", satir, "birim_fiyat")
                frappe.db.set_value("SP CRM Teklif Kalemi", satir, "birim_fiyat", 0)
                # İzi olmayan eski gönderim de yeni e-posta ister.
                for ek in ({}, {"teklif_izi": None}):
                    frappe.db.set_value("SP Eposta Gonderimi", kayit.name, {"durum": "hata", "neden": "baglanti", **ek})
                    self.assertEqual(self.hata(409, eposta_sonucu.yeniden_gonder, kayit.name).kod, "teklif-degisti")
                frappe.db.set_value("SP Eposta Gonderimi", kayit.name, "teklif_izi", kayit.teklif_izi)
                frappe.db.set_value("SP CRM Teklif Kalemi", satir, "birim_fiyat", fiyat)
            # Bağlantı iptal edildiyse eski e-posta yeniden gönderilmez.
            teklif_baglantisi.baglanti_iptal(self.b, yeni["kod"])
            frappe.db.set_value("SP Eposta Gonderimi", kayit.name, {"durum": "hata", "neden": "baglanti"})
            self.assertEqual(self.hata(409, eposta_sonucu.yeniden_gonder, kayit.name).kod, "teklif-degisti")

    def test_suresi_gecen_paketli_teklif_baglantisiz_gitmez(self):
        alanlar = {"sunum": "secenek", "para_birimi": "TRY", "kalemler": [{"urun_kodu": "URN-0001", "miktar": 1}]}
        yeni = teklif.teklif_ekle(self.b, {"firsat_kodu": "FRS-0001", "alanlar": {**alanlar, "gecerlilik_tarihi": "2026-11-01"}})
        self.assertEqual(self.hata(409, eposta.gonder, teklif_postasi(yeni["kod"])).kod, "teklif-suresi-doldu")
        self.assertEqual(frappe.db.count("SP Eposta Gonderimi", {"teklif": yeni["kod"]}), 0)

    def test_ayarlar_eksikse_gonderilmez_ve_bu_seceneklerde_soylenir(self):
        self.ayar_yaz(gonderim_yolu="mailgun-api")
        self.assertFalse(eposta.secenekler(self.b)["gonderim_hazir"])
        self.assertEqual(self.hata(409, eposta.gonder, tanitim("ADY-0001")).kod, "eposta-hazir-degil")
        # Adı yazılan e-posta hesabı Frappe'de yoksa da gönderilmez.
        self.ayar_yaz(gonderim_yolu="frappe-hesabi", eposta_hesabi="Olmayan Hesap")
        self.assertEqual(self.hata(409, eposta.gonder, tanitim("ADY-0001")).kod, "eposta-hazir-degil")
        self.assertEqual(frappe.db.count("SP Eposta Gonderimi"), 0)

    def test_teklif_pdf_dosyasi_ve_baska_ortagin_teklifi(self):
        dosya, icerik = eposta.teklif_pdf(self.b, "TKL-0001")
        self.assertEqual(dosya, "Teklif-TKL-0001.pdf")
        self.assertEqual(icerik[:5], b"%PDF-")
        self.assertGreater(len(icerik), 5000)
        # Belge dört sayfadır: kapak, özet, özellikler ve hesap. Sayfa dikey A4'tür (595 x 842 punto).
        bilgi = pdf_bilgisi(icerik)
        self.assertEqual([bilgi["sayfa"], bilgi["boyut"]], [4, [595, 842]])
        # Roboto PDF'e gömülüdür. PDF'i açan bilgisayarda Roboto kurulu olmasa da yazı aynı görünür.
        self.assertLessEqual({"/Roboto-Regular", "/Roboto-Bold"}, bilgi["gomulu"])
        self.assertEqual(bilgi["yazi_tipleri"], bilgi["gomulu"])
        # İskontolu teklifin belgesinde iskonto sütunu vardır. Belge yine dört sayfadır.
        alanlar = {"para_birimi": "TRY", "kalemler": [{"urun_kodu": "URN-0002", "miktar": 2, "iskonto_yuzdesi": 10}]}
        iskontolu = teklif.teklif_ekle(self.b, {"firsat_kodu": "FRS-0001", "alanlar": alanlar})
        bilgi = pdf_bilgisi(eposta.teklif_pdf(self.b, iskontolu["kod"])[1])
        self.assertEqual([bilgi["sayfa"], bilgi["boyut"]], [4, [595, 842]])

    def test_paketli_pdfin_her_sayfasi_logolu_ve_tam_zeminlidir(self):
        """Paketler ve koşullar yeni sayfaya geçince o sayfa da logoyla ve üst boşlukla başlar."""
        frappe.db.set_value("CRM Product", "URN-0002", "sp_ozellikler", "\n".join(f"Örnek uzun özellik adı ve açıklaması {i}" for i in range(10)))
        for sayi in (1, 3, 5, 9):
            kalem = [{"urun_kodu": "URN-0002", "miktar": 1, "kapsam": "Aylık, 100 kullanıcı"}]
            kosullar = "\n".join(["Örnek koşul cümlesi bir satırdan uzun olabilir ve ikinci satıra geçebilir, bu yüzden uzun yazıldı."] * 5)
            alanlar = {"sunum": "secenek", "para_birimi": "TRY", "kosullar": kosullar, "kalemler": kalem * sayi}
            yeni = teklif.teklif_ekle(self.b, {"firsat_kodu": "FRS-0001", "alanlar": alanlar})
            belge = eposta.onizle(self.b, teklif_postasi(yeni["kod"]))["belge_html"]
            sayfalar = belge.count("data-sayfa=")
            self.assertEqual(belge.count('class="logo"'), sayfalar)
            self.assertEqual(belge.count("data-paket="), sayi)
            self.assertEqual(belge.count("Koşullar</p>"), 1)
            # Tarayıcı motoru kendiliğinden ek sayfa açmadıysa her sayfanın logosu ve zemini vardır.
            self.assertEqual(pdf_bilgisi(eposta.teklif_pdf(self.b, yeni["kod"])[1])["sayfa"], sayfalar, sayi)

    def test_pdf_secenekleri_kenar_boslugu_birakmaz_ve_kucultmez(self):
        s = eposta.PDF_SECENEKLERI
        self.assertEqual([s["page-size"], s["orientation"], s["encoding"]], ["A4", "Portrait", "UTF-8"])
        self.assertEqual([s[f"margin-{yon}"] for yon in ("top", "right", "bottom", "left")], ["0"] * 4)
        for anahtar in ("disable-smart-shrinking", "print-media-type", "disable-javascript", "disable-local-file-access"):
            self.assertIn(anahtar, s)
        # Belge betik çalıştırmaz. Betik etiketi metin olarak kalır, PDF yine dört sayfadır.
        belge = eposta.onizle(self.b, teklif_postasi("TKL-0001"))["belge_html"]
        bilgi = pdf_bilgisi(eposta.pdf_uret(belge.replace("</body>", "<script>document.body.innerHTML=''</script></body>")))
        self.assertEqual(bilgi["sayfa"], 4)
        self.hata(404, eposta.teklif_pdf, "TKL-0002")
        self.hata(404, eposta.teklif_pdf, "TKL-9999")

    def test_mailgun_api_yolu_http_istegi_taklit_edilerek(self):
        self.ayar_yaz(gonderim_yolu="mailgun-api", api_anahtari="key-deneme-anahtari")
        sonuc = eposta.gonder(self.b, teklif_postasi("TKL-0001"), "api-1")
        self.assertEqual(sonuc["durum"], "kuyrukta")
        onizlenen = eposta.onizle(self.b, teklif_postasi("TKL-0001"))["belge_html"]
        frappe.set_user("Administrator")
        # Belge gömülü yazı tipiyle birlikte kayda eksiksiz yazılır. Arka plan işi PDF'i bu kayıttan üretir.
        saklanan = frappe.db.get_value("SP Eposta Gonderimi", sonuc["kod"], "belge_html")
        self.assertEqual(saklanan, onizlenen)
        self.assertGreater(len(saklanan), 100_000)
        yanit = MagicMock(status_code=200)
        yanit.json.return_value = {"id": "<20261118.1@mg.ornek.test>", "message": "Queued. Thank you."}
        with patch("sales_partner_core.crm.eposta.requests.post", return_value=yanit) as istek:
            eposta.mailgun_ile_gonder(sonuc["kod"])
            # İş yeniden çalışınca ikinci istek gitmez.
            eposta.mailgun_ile_gonder(sonuc["kod"])
        self.assertEqual(istek.call_count, 1)
        cagri = istek.call_args
        self.assertEqual(cagri.args[0], "https://api.mailgun.net/v3/mg.ornek.test/messages")
        self.assertEqual(cagri.kwargs["auth"], ("api", "key-deneme-anahtari"))
        self.assertEqual(cagri.kwargs["timeout"], 20)
        veri = cagri.kwargs["data"]
        self.assertEqual([veri["to"], veri["from"]], ["kisi01@ornek.test", "Segika <satis@ornek.test>"])
        self.assertEqual(veri["h:Reply-To"], "seda.ozdemir.istoc@localhost.test")
        self.assertEqual(veri["v:sp_gonderim"], sonuc["kod"])
        self.assertTrue(veri["html"].startswith("<!doctype html>"))
        # Logo Mailgun'a ayrı dosya olarak gider. HTML'deki adres dosyanın adıdır.
        self.assertNotIn("data:image", veri["html"])
        (tur, (ad, icerik, icerik_turu)) = cagri.kwargs["files"][-1]
        self.assertEqual([tur, icerik[:4], icerik_turu], ["inline", b"\x89PNG", "image/png"])
        self.assertEqual(re.findall(r'src="([^"]+)"', veri["html"]), [f"cid:{ad}"])
        ek_adi, ek_icerigi, ek_turu = cagri.kwargs["files"][0][1]
        self.assertEqual([ek_adi, ek_icerigi[:5], ek_turu], ["Teklif-TKL-0001.pdf", b"%PDF-", "application/pdf"])
        ek = pdf_bilgisi(ek_icerigi)
        self.assertEqual(ek["sayfa"], 4)
        self.assertIn("/Roboto-Regular", ek["gomulu"])
        kayit = frappe.get_doc("SP Eposta Gonderimi", sonuc["kod"])
        self.assertEqual([kayit.durum, kayit.saglayici_kimligi], ["gonderildi", "20261118.1@mg.ornek.test"])
        self.assertEqual(frappe.db.count("Email Queue", {"reference_name": kayit.belge_adi}), 0)

    def test_mailgun_istegi_reddedilirse_gonderim_hata_olur(self):
        self.ayar_yaz(gonderim_yolu="mailgun-api", api_anahtari="key-deneme-anahtari")
        sonuc = eposta.gonder(self.b, tanitim("ADY-0001"))
        frappe.set_user("Administrator")
        with patch("sales_partner_core.crm.eposta.requests.post", return_value=MagicMock(status_code=401)):
            eposta.mailgun_ile_gonder(sonuc["kod"])
        kayit = frappe.get_doc("SP Eposta Gonderimi", sonuc["kod"])
        self.assertEqual([kayit.durum, kayit.hata], ["hata", "HTTP 401"])
        self.assertNotIn("key-deneme-anahtari", json.dumps(kayit.as_dict(), default=str))


class TestGonderenAdresi(EpostaTesti):
    def test_kullanicinin_adresi_gonderen_alan_adindaysa_kullanici_adina_gider(self):
        self.ayar_yaz(gonderen_adresi="satis@localhost.test")
        veri = eposta.onizle(self.b, tanitim("ADY-0001"))
        self.assertEqual(veri["gonderen"], f"Seda Özdemir <{ORTAK}>")
        self.assertEqual(veri["yanit_adresi"], ORTAK)

    def test_alan_adi_farkliysa_sabit_adresten_gider_ve_yanit_kullaniciya_doner(self):
        self.ayar_yaz(gonderen_adresi="satis@baska-alan.test")
        veri = eposta.onizle(self.b, tanitim("ADY-0001"))
        self.assertEqual([veri["gonderen"], veri["yanit_adresi"]], ["Segika <satis@baska-alan.test>", ORTAK])

    def test_ayar_sabit_adres_diyorsa_her_zaman_sabit_adresten_gider(self):
        self.ayar_yaz(gonderen_kisi="sabit")
        veri = eposta.onizle(self.b, tanitim("ADY-0001"))
        self.assertEqual([veri["gonderen"], veri["yanit_adresi"]], ["Segika <satis@ornek.test>", "satis@ornek.test"])


class TestKullaniciImzasi(EpostaTesti):
    """İmza oturumdaki kullanıcınındır. Örnek API'deki "kullanıcının imzası" testlerinin karşılığıdır."""

    def test_teklif_belgesine_oturumdaki_kullanicinin_adi_unvani_epostasi_ve_telefonu_yazilir(self):
        imza = eposta.imza_getir(self.b)
        self.assertEqual([imza["ad"], imza["eposta"]], ["Seda Özdemir", ORTAK])
        yeni = eposta.imza_yaz(
            self.b, {"alanlar": {"unvan": "Kıdemli satış danışmanı", "telefon": "0 (532) 000 00 00"}}
        )
        self.assertEqual(
            yeni,
            {"ad": "Seda Özdemir", "unvan": "Kıdemli satış danışmanı", "telefon": "0 (532) 000 00 00", "eposta": ORTAK},
        )
        self.assertEqual(eposta.imza_getir(self.b), yeni)
        veri = eposta.onizle(self.b, teklif_postasi("TKL-0001"))
        for parca in ("Seda Özdemir", "Kıdemli satış danışmanı", ORTAK, "0 (532) 000 00 00"):
            self.assertIn(parca, veri["belge_html"])
        self.assertIn("Kıdemli satış danışmanı<br>" + ORTAK + "<br>0 (532) 000 00 00", veri["belge_html"])
        # Belgedeki e-posta kullanıcının kendi adresidir. Ayardaki yanıt adresi belgeye yazılmaz.
        self.assertNotIn("satis@ornek.test", veri["belge_html"])
        self.assertIn("Kıdemli satış danışmanı", veri["html"])
        self.assertIn("Seda Özdemir\nKıdemli satış danışmanı\n0 (532) 000 00 00\n" + ORTAK + "\nSegika", veri["duz_metin"])
        # Tanıtım e-postası ve PDF ucu da aynı imzayı kullanır.
        self.assertIn("Kıdemli satış danışmanı", eposta.onizle(self.b, tanitim("ADY-0001"))["html"])

    def test_bir_kullanicinin_imzasi_baska_kullanicinin_belgesine_yazilmaz(self):
        eposta.imza_yaz(self.b, {"alanlar": {"unvan": "Ortak unvanı", "telefon": "0 500 000 00 01"}})
        self.ol(SAHIP)
        veri = eposta.onizle(self.b, teklif_postasi("TKL-0001"))
        self.assertNotIn("Ortak unvanı", veri["belge_html"])
        self.assertNotIn("0 500 000 00 01", veri["belge_html"])
        self.assertNotIn(ORTAK, veri["belge_html"])
        self.assertIn(SAHIP, veri["belge_html"])
        imza = eposta.imza_getir(self.b)
        self.assertEqual([imza["eposta"], imza["unvan"]], [SAHIP, "Satış danışmanı"])

    def test_cok_uzun_unvan_ve_telefon_reddedilir(self):
        hata = self.hata(400, eposta.imza_yaz, {"alanlar": {"unvan": "x" * 200}})
        self.assertEqual([hata.kod, hata.mesaj], ["alan-gecersiz", "Unvanınız alanını düzeltin."])
        self.assertEqual(self.hata(400, eposta.imza_yaz, {"alanlar": {"telefon": "5" * 41}}).kod, "alan-gecersiz")
        self.hata(400, eposta.imza_yaz, {"alanlar": {"unvan": 5}})
        self.assertEqual(len(eposta.imza_yaz(self.b, {"alanlar": {"unvan": "x" * 80}})["unvan"]), 80)

    def test_yazilmayan_alan_ayarlardaki_ortak_degerden_gelir(self):
        # Kullanıcı imzasını hiç yazmadı. Unvan ve telefon ayarlardan gelir.
        ilk = eposta.imza_getir(self.b)
        self.assertEqual([ilk["unvan"], ilk["telefon"]], ["Satış danışmanı", "(0555) 000 00 00"])
        # Kullanıcı yalnız unvanını yazdı. Telefon yine ayarlardan gelir.
        yalniz_unvan = eposta.imza_yaz(self.b, {"alanlar": {"unvan": "  Bölge sorumlusu  "}})
        self.assertEqual([yalniz_unvan["unvan"], yalniz_unvan["telefon"]], ["Bölge sorumlusu", "(0555) 000 00 00"])
        # Ayar değişince yalnız kullanıcının yazmadığı alan değişir.
        self.ayar_yaz(imza_unvani="Danışman", imza_telefonu="(0212) 111 11 11")
        simdi = eposta.imza_getir(self.b)
        self.assertEqual([simdi["unvan"], simdi["telefon"]], ["Bölge sorumlusu", "(0212) 111 11 11"])
        # Kullanıcı alanı boşaltınca ortak değere döner.
        bos = eposta.imza_yaz(self.b, {"alanlar": {"unvan": "", "telefon": ""}})
        self.assertEqual([bos["unvan"], bos["telefon"]], ["Danışman", "(0212) 111 11 11"])
        # İstekte olmayan alan değişmez.
        eposta.imza_yaz(self.b, {"alanlar": {"unvan": "Kalıcı", "telefon": "0 500"}})
        for govde in ({"alanlar": {"telefon": ""}}, {"alanlar": {}}, {}, None):
            self.assertEqual(eposta.imza_yaz(self.b, govde)["unvan"], "Kalıcı")

    def test_kullanici_imzadaki_adini_ve_epostasini_degistirir_yanit_adresi_hesapta_kalir(self):
        eposta.imza_yaz(self.b, {"alanlar": {"ad": "Seda Yeni", "eposta": "seda@ornek.test"}})
        # Yeni bir istekte de son kaydedilen bilgi kullanılır.
        self.ol(ORTAK)
        veri = eposta.onizle(self.b, tanitim("ADY-0001"))
        self.assertIn(">Seda Yeni</span>", veri["html"])
        self.assertIn('href="mailto:seda@ornek.test"', veri["html"])
        self.assertNotIn("Seda Özdemir", veri["html"] + veri["duz_metin"])
        self.assertEqual(veri["yanit_adresi"], ORTAK)
        # Boş gönderilen ad ve e-posta hesaptaki değere döner.
        bos = eposta.imza_yaz(self.b, {"alanlar": {"ad": "", "eposta": ""}})
        self.assertEqual([bos["ad"], bos["eposta"]], ["Seda Özdemir", ORTAK])

    def test_gonderen_satirindaki_ad_imzadan_gelir_ve_satiri_bozamaz(self):
        self.ayar_yaz(gonderen_adresi="satis@" + ORTAK.split("@")[1])
        eposta.imza_yaz(self.b, {"alanlar": {"ad": 'Seda",\r\nBcc: z@y.test'}})
        gonderen = eposta.onizle(self.b, tanitim("ADY-0001"))["gonderen"]
        self.assertEqual(gonderen, f"Seda Bcc z y.test <{ORTAK}>")
        self.assertEqual(frappe.utils.parse_addr(gonderen)[1], ORTAK)

    def test_gecersiz_eposta_ve_cok_uzun_ad_reddedilir(self):
        for alanlar in ({"eposta": "adres-degil"}, {"eposta": f"{'x' * 120}@ornek.test"}, {"ad": "x" * 81}):
            self.assertEqual(self.hata(400, eposta.imza_yaz, {"alanlar": alanlar}).kod, "alan-gecersiz")

    def test_imza_kullaniciya_ozel_tek_kayitta_durur_ve_formda_olmayan_alan_atilir(self):
        eposta.imza_yaz(self.b, {"alanlar": {"unvan": "Bir"}})
        sonuc = eposta.imza_yaz(self.b, {"alanlar": {"unvan": "İki", "kullanici": SAHIP}})
        # İstek imzanın sahibini değiştiremez.
        self.assertEqual([sonuc["eposta"], sonuc["unvan"]], [ORTAK, "İki"])
        frappe.set_user("Administrator")
        # Başka kullanıcının imzası sitede durabilir. Test yalnız bu kullanıcının kaydına bakar.
        kayitlar_ = frappe.get_all(
            "SP Kullanici Imzasi", filters={"kullanici": ORTAK}, fields=["name", "kullanici", "unvan", "telefon"]
        )
        self.assertEqual([dict(k) for k in kayitlar_], [{"name": ORTAK, "kullanici": ORTAK, "unvan": "İki", "telefon": None}])
        # İmza profil kaydına yazılmaz. Kullanıcının rolü ve projesi değişmez.
        self.assertFalse(frappe.get_meta("SP Kullanici Profili").has_field("imza_unvani"))

    def test_her_rol_kendi_imzasini_yazar_muhasebe_de(self):
        # İmza bir CRM kaydı değildir. Muhasebe CRM kaydına yazamaz ama kendi imzasını yazar.
        for kullanici in (MUHASEBE, OPERASYON, LIDER, SAHIP):
            self.ol(kullanici)
            sonuc = eposta.imza_yaz(self.b, {"alanlar": {"unvan": f"Unvan {self.b.rol}"}})
            self.assertEqual([sonuc["eposta"], sonuc["unvan"]], [kullanici, f"Unvan {self.b.rol}"])
        self.ol(MUHASEBE)
        self.assertEqual(eposta.imza_getir(self.b)["unvan"], "Unvan muhasebe")
        self.assertIn("Unvan muhasebe", eposta.onizle(self.b, teklif_postasi("TKL-0001"))["belge_html"])

    def test_imza_formunun_semasi(self):
        veri = kayitlar.sema_getir(self.b, "eposta-imza")
        self.assertEqual([veri["tur"], veri["sema"]["required"]], ["eposta-imza", []])
        alanlar = veri["sema"]["properties"]
        self.assertEqual(list(alanlar), ["ad", "unvan", "telefon", "eposta"])
        self.assertEqual([alanlar["unvan"]["maxLength"], alanlar["telefon"]["maxLength"]], [80, 40])
        self.assertEqual([alanlar["unvan"]["title"], alanlar["telefon"]["title"]], ["Unvanınız", "Telefonunuz"])

    def test_imza_uclari_yol_tablosundadir(self):
        uclar = {(yontem, yol) for yontem, yol, _ in yollar.YOLLAR}
        self.assertLessEqual({("GET", "crm/eposta/imza"), ("PUT", "crm/eposta/imza")}, uclar)


class TestEpostaMetniVeTaslagi(EpostaTesti):
    """Kullanıcı metni şablonun üstünde değiştirir. Değişiklik kullanıcıya ve kayda özel taslakta durur."""

    HEDEF = {"tur": "tanitim", "kayit_turu": "aday", "kayit_kodu": "ADY-0001"}

    def taslak(self, **degisen) -> dict:
        h = {**self.HEDEF, **degisen}
        return eposta.taslak_getir(self.b, h["tur"], h["kayit_turu"], h["kayit_kodu"], h.get("teklif_kodu"))

    def test_degisen_metin_epostaya_yazilir_ve_kacislanir(self):
        metinler = {
            "kitle:mali-musavir:konu": "Yeni konu",
            "selam": "Merhaba <b>Ayşe</b>,",
            "kitle:mali-musavir:giris": "Birinci\nİkinci",
            "firma-cumlesi": "  ",
        }
        veri = eposta.onizle(self.b, {**tanitim("ADY-0001"), "metinler": metinler})
        self.assertEqual([veri["konu"], veri["konu_anahtari"]], ["Yeni konu", "kitle:mali-musavir:konu"])
        self.assertIn("Merhaba &lt;b&gt;Ayşe&lt;/b&gt;,", veri["html"])
        self.assertEqual(veri["duzenleme_html"].count('data-metin="kitle:mali-musavir:giris"'), 2)
        # Müşteriye giden e-postada iç işaret bulunmaz. İşaret müşterinin hangi kitlede olduğunu söyler.
        self.assertNotIn("data-metin", veri["html"])
        self.assertIn("Birinci\n\nİkinci", veri["duz_metin"])
        # Boş bırakılan metnin yerine hazır metin yazılır.
        self.assertIn("Bu notu Korkmaz Züccaciye için hazırladık.", veri["html"])
        # Başka kitlenin metni bu kitlenin e-postasına yazılmaz.
        diger = {**tanitim("ADY-0001", kitle="ik-calisan"), "metinler": metinler}
        self.assertNotEqual(eposta.onizle(self.b, diger)["konu"], "Yeni konu")

    def test_teklifin_tutari_ve_alicisi_degistirilemez(self):
        metinler = {"teklif:giris": "Teklifiniz hazır.", "toplam": "0 ₺", "imza:ad": "Başkası"}
        veri = eposta.onizle(self.b, {**teklif_postasi("TKL-0001"), "metinler": metinler})
        self.assertIn("Teklifiniz hazır.", veri["html"])
        self.assertIn("Genel toplam: 115.200 ₺", veri["html"])
        self.assertNotIn("Başkası", veri["html"])

    def test_bozuk_ve_cok_uzun_metin_reddedilir(self):
        for metinler in ([], "x", {"selam": 5}, {"Büyük Harf": "x"}, {f"k{i}": "x" for i in range(201)}):
            self.hata(400, eposta.onizle, {**tanitim("ADY-0001"), "metinler": metinler})
            self.hata(400, eposta.taslak_yaz, {**self.HEDEF, "metinler": metinler})
        uzun = self.hata(400, eposta.onizle, {**tanitim("ADY-0001"), "metinler": {"selam": "x" * 401}})
        self.assertIn("en çok 400 karakter", uzun.mesaj)
        self.hata(400, eposta.onizle, {**tanitim("ADY-0001"), "metinler": {"kitle:mali-musavir:konu": "x" * 121}})
        # Eski ekranın form alanları da aynı sınırı taşır.
        self.hata(400, eposta.onizle, tanitim("ADY-0001", konu="x" * 121))

    def test_onizlemede_logo_gorunur_disaridan_resim_istenmez(self):
        html = eposta.onizle(self.b, tanitim("ADY-0001"))["html"]
        resimleri_denetle(self, html)

    def test_imzanin_bos_satiri_yalniz_duzenleme_ekraninda_gorunur(self):
        self.ayar_yaz(imza_telefonu="")
        veri = eposta.onizle(self.b, tanitim("ADY-0001"))
        self.assertNotIn("Telefonunuzu yazın", veri["html"])
        self.assertIn('data-metin="imza:telefon" data-ipucu="Telefonunuzu yazın"></span>', veri["duzenleme_html"])

    def test_taslak_kaydedilir_okunur_ve_bosaltilinca_silinir(self):
        self.assertEqual(self.taslak(), {"alanlar": {}, "metinler": {}})
        icerik = {"alanlar": {"kitle": "ik-calisan", "kartlar": ["iskur"]}, "metinler": {"selam": "Merhaba,"}}
        self.assertEqual(eposta.taslak_yaz(self.b, {**self.HEDEF, **icerik}), icerik)
        self.assertEqual(self.taslak(), icerik)
        ikinci = {**icerik, "metinler": {"selam": "Yeniden merhaba,"}}
        eposta.taslak_yaz(self.b, {**self.HEDEF, **ikinci})
        self.assertEqual(self.taslak(), ikinci)
        self.assertEqual(frappe.db.count("SP Eposta Taslagi", {"kullanici": ORTAK}), 1)
        eposta.taslak_yaz(self.b, {**self.HEDEF, "alanlar": {}, "metinler": {}})
        self.assertEqual(frappe.db.count("SP Eposta Taslagi", {"kullanici": ORTAK}), 0)

    def test_taslak_kullaniciya_ve_kayda_ozeldir(self):
        eposta.taslak_yaz(self.b, {**self.HEDEF, "metinler": {"selam": "Gizli not"}})
        self.assertEqual(self.taslak(kayit_kodu="ADY-0002")["metinler"], {})
        self.ol(SAHIP)
        self.assertEqual(self.taslak()["metinler"], {})

    def test_gorulmeyen_kaydin_taslagi_404_verir(self):
        for kod in ("ADY-0008", "ADY-9999", None, 5):
            self.hata(404, eposta.taslak_yaz, {**self.HEDEF, "kayit_kodu": kod, "metinler": {"selam": "x"}})
            self.assertEqual(self.hata(404, lambda b, _k=kod: eposta.taslak_getir(b, "tanitim", "aday", _k)).kod, "kayit-yok")
        # Başka fırsatın teklifiyle de taslak açılmaz.
        yanlis = {"tur": "teklif", "kayit_turu": "firsat", "kayit_kodu": "FRS-0001", "teklif_kodu": "TKL-9999"}
        self.hata(404, eposta.taslak_yaz, {**yanlis, "metinler": {"teklif:giris": "x"}})

    def test_kayda_yazamayan_kullanici_taslak_yazamaz(self):
        self.ol(MUHASEBE)
        self.hata(403, eposta.taslak_yaz, {**self.HEDEF, "metinler": {"selam": "x"}})

    def test_listeden_kalkan_secim_taslagi_kilitlemez(self):
        eposta.taslak_yaz(self.b, {**self.HEDEF, "alanlar": {"kitle": "ik-calisan"}, "metinler": {"selam": "x"}})
        frappe.db.sql("update `tabSP Eposta Taslagi` set icerik=replace(icerik, 'ik-calisan', 'kalkmis-kitle')")
        self.assertEqual(self.taslak(), {"alanlar": {}, "metinler": {"selam": "x"}})

    def test_ayni_anahtarla_degisen_metin_gonderilmis_sayilmaz(self):
        govde = tanitim("ADY-0001")
        ilk = eposta.gonder(self.b, govde, "yanit-kayboldu-1")
        # Yanıt yolda kaybolursa aynı istek yeniden gelir. Aynı e-posta ikinci kez gitmez.
        self.assertEqual(eposta.gonder(self.b, govde, "yanit-kayboldu-1")["kod"], ilk["kod"])
        degisen = {**govde, "metinler": {"selam": "Merhaba,"}}
        red = self.hata(409, lambda b, g: eposta.gonder(b, g, "yanit-kayboldu-1"), degisen)
        self.assertEqual(red.kod, "onceki-gonderildi")
        self.assertEqual(frappe.db.count("SP Eposta Gonderimi"), 1)

    def test_kullanicinin_gormedigi_alici_ve_fiyatla_gonderilmez(self):
        govde = tanitim("ADY-0001")
        govde["kaynak_izi"] = eposta.onizle(self.b, govde)["kaynak_izi"]
        # Kullanıcının kendi yazdığı metin izi değiştirmez.
        metinli = {**govde, "metinler": {"selam": "Merhaba,"}}
        self.assertEqual(eposta.onizle(self.b, metinli)["kaynak_izi"], govde["kaynak_izi"])
        self.assertEqual(self.hata(409, eposta.gonder, {**govde, "kaynak_izi": "eski"}).kod, "onizleme-eski")
        teklif_govdesi = teklif_postasi("TKL-0001")
        teklif_izi = eposta.onizle(self.b, teklif_govdesi)["kaynak_izi"]
        frappe.db.sql("update `tabSP CRM Teklif` set modified=now(6) where name='TKL-0001'")
        self.assertEqual(self.hata(409, eposta.gonder, {**teklif_govdesi, "kaynak_izi": teklif_izi}).kod, "onizleme-eski")
        self.assertEqual(frappe.db.count("SP Eposta Gonderimi"), 0)
        self.assertEqual(eposta.gonder(self.b, govde)["durum"], "kuyrukta")

    def test_ayni_anda_acilan_taslakta_son_yazilan_kalir(self):
        eposta.taslak_yaz(self.b, {**self.HEDEF, "metinler": {"selam": "Bir"}})
        # Öteki sekmenin satırı bu işlemde görünmez. Ekleme "kayıt var" hatası verir.
        with patch.object(eposta, "_taslagi_guncelle", return_value=False):
            eposta.taslak_yaz(self.b, {**self.HEDEF, "metinler": {"selam": "İki"}})
        self.assertEqual(self.taslak()["metinler"], {"selam": "İki"})

    def test_eposta_gidince_taslak_silinir(self):
        metinler = {"selam": "Merhaba Ayşe,"}
        eposta.taslak_yaz(self.b, {**self.HEDEF, "metinler": metinler})
        sonuc = eposta.gonder(self.b, {**tanitim("ADY-0001"), "metinler": metinler})
        self.assertEqual(self.taslak()["metinler"], {})
        frappe.set_user("Administrator")
        self.assertIn("Merhaba Ayşe,", frappe.db.get_value("SP Eposta Gonderimi", sonuc["kod"], "html"))


class TestEpostaAyarlari(EpostaTesti):
    def test_ayarlar_yalniz_isletme_sahibine_verilir(self):
        for kullanici in (ORTAK, "muhasebe@ornek.test"):
            self.ol(kullanici)
            self.hata(403, eposta.ayarlari_getir)
            self.hata(403, eposta.sina)
            self.hata(403, eposta.ayarlari_yaz, {"alanlar": {}, "surum": "1"})

    def test_uc_noktalari_ayarlardan_turer_ve_gizli_anahtar_yanitta_olmaz(self):
        self.ol(SAHIP)
        veri = eposta.ayarlari_getir(self.b)
        self.assertEqual([veri["api_anahtari_var"], veri["webhook_anahtari_var"], veri["hazir"]], [False, False, True])
        self.assertNotIn("api_anahtari", veri["alanlar"])
        self.assertIn(
            ["POST", "https://api.mailgun.net/v3/mg.ornek.test/messages"],
            [[u["yontem"], u["adres"]] for u in veri["uc_noktalari"]],
        )
        self.assertIn(
            ["POST", "/api/method/sales_partner_core.eposta.mailgun_olayi"],
            [[u["yontem"], u["adres"]] for u in veri["uc_noktalari"]],
        )
        degisen = {"api_tabani": "https://api.eu.mailgun.net", "alan_adi": "mg.segika.test", "api_anahtari": "key-cok-gizli"}
        yeni = eposta.ayarlari_yaz(self.b, {"alanlar": {**veri["alanlar"], **degisen}, "surum": veri["surum"]})
        self.assertTrue(yeni["api_anahtari_var"])
        self.assertNotIn("key-cok-gizli", json.dumps(yeni, ensure_ascii=False))
        self.assertIn("https://api.eu.mailgun.net/v3/mg.segika.test/messages", [u["adres"] for u in yeni["uc_noktalari"]])
        self.assertNotEqual(yeni["surum"], veri["surum"])
        # Anahtar veritabanında şifreli durur. Düz hâli ayar tablosunda yoktur.
        satir = frappe.db.get_value("SP Eposta Ayarlari", "istoc", "*", as_dict=True)
        self.assertNotIn("key-cok-gizli", json.dumps(satir, default=str))
        # Boş gelen anahtar kayıtlı anahtarı silmez.
        sonra = eposta.ayarlari_yaz(self.b, {"alanlar": dict(yeni["alanlar"]), "surum": yeni["surum"]})
        self.assertTrue(sonra["api_anahtari_var"])
        self.assertEqual(
            self.hata(409, eposta.ayarlari_yaz, {"alanlar": dict(veri["alanlar"]), "surum": veri["surum"]}).kod,
            "surum-eski",
        )
        bozuk = {"alanlar": {**veri["alanlar"], "gonderen_adresi": "adres-degil"}, "surum": sonra["surum"]}
        self.assertEqual(self.hata(400, eposta.ayarlari_yaz, bozuk).mesaj, "Gönderen e-posta adresi alanını düzeltin.")
        baska = {"alanlar": {**veri["alanlar"], "api_tabani": "https://kotu.ornek.test"}, "surum": sonra["surum"]}
        self.hata(400, eposta.ayarlari_yaz, baska)

    def test_baglanti_sinanir_ve_anahtar_yoksa_mailgun_adimi_atlanir(self):
        self.ol(SAHIP)
        veri = eposta.sina(self.b)
        self.assertTrue(veri["basarili"])
        self.assertEqual(
            [[a["kod"], a["durum"]] for a in veri["adimlar"]],
            [["gonderen", "gecti"], ["hesap", "gecti"], ["mailgun-api", "atlandi"]],
        )
        self.ayar_yaz(eposta_hesabi="Olmayan Hesap")
        kalan = eposta.sina(self.b)
        self.assertFalse(kalan["basarili"])
        self.assertEqual(kalan["adimlar"][1]["durum"], "kaldi")
        self.assertEqual(kalan["cumle"], "Bağlantı sınaması kaldı. Kalan adımı düzeltin.")

    def test_anahtar_varsa_mailgun_alan_adi_taklit_istekle_denenir(self):
        self.ol(SAHIP)
        self.ayar_yaz(gonderim_yolu="mailgun-api", api_anahtari="key-deneme-anahtari")
        with patch("sales_partner_core.crm.eposta.requests.get", return_value=MagicMock(status_code=200)) as istek:
            veri = eposta.sina(self.b)
        self.assertEqual(istek.call_args.args[0], "https://api.mailgun.net/v4/domains/mg.ornek.test")
        self.assertEqual(veri["adimlar"][2]["durum"], "gecti")
        with patch("sales_partner_core.crm.eposta.requests.get", return_value=MagicMock(status_code=401)):
            self.assertEqual(eposta.sina(self.b)["adimlar"][2]["durum"], "kaldi")


IMZA_ANAHTARI = "deneme-imza-anahtari"


def imzali_bildirim(olay: dict, belirtec: str, zaman: int | None = None) -> dict:
    zaman_metni = str(int(time.time()) if zaman is None else zaman)
    imza = hmac.new(IMZA_ANAHTARI.encode(), f"{zaman_metni}{belirtec}".encode(), hashlib.sha256).hexdigest()
    return {"signature": {"timestamp": zaman_metni, "token": belirtec, "signature": imza}, "event-data": olay}


class TestMailgunBildirimi(EpostaTesti):
    def test_imza_sabit_anahtarla_dogrulanir(self):
        # Beklenen özet bu dosyanın dışında, Python'ın hmac modülüyle ayrıca hesaplandı.
        imza = "2da9531d529749f2ee009b2bb3999759119db146adf3387a40a81c19c9407cba"
        simdi = 1700000000 + 60
        self.assertTrue(eposta.imza_gecerli(IMZA_ANAHTARI, "1700000000", "belirtec-1", imza, simdi))
        self.assertFalse(eposta.imza_gecerli(IMZA_ANAHTARI, "1700000000", "belirtec-2", imza, simdi))
        self.assertFalse(eposta.imza_gecerli("baska-anahtar", "1700000000", "belirtec-1", imza, simdi))
        self.assertFalse(eposta.imza_gecerli(IMZA_ANAHTARI, "1700000000", "belirtec-1", imza[:-1] + "0", simdi))
        # 15 dakikadan eski bildirim reddedilir.
        self.assertFalse(eposta.imza_gecerli(IMZA_ANAHTARI, "1700000000", "belirtec-1", imza, simdi + 16 * 60))
        self.assertFalse(eposta.imza_gecerli(None, "1700000000", "belirtec-1", imza, simdi))
        self.assertFalse(eposta.imza_gecerli(IMZA_ANAHTARI, "sayi-degil", "belirtec-1", imza, simdi))
        self.assertFalse(eposta.imza_gecerli(IMZA_ANAHTARI, None, None, None, simdi))

    def test_imzali_bildirim_gonderimin_durumunu_degistirir(self):
        self.ayar_yaz(webhook_anahtari=IMZA_ANAHTARI)
        ilk = eposta.gonder(self.b, tanitim("ADY-0001"))
        ikinci = eposta.gonder(self.b, tanitim("ADY-0002"))
        frappe.set_user("Guest")
        belirtec = frappe.generate_hash(length=20)
        teslim = imzali_bildirim({"event": "delivered", "user-variables": {"sp_gonderim": ilk["kod"]}}, belirtec)
        self.assertEqual(eposta.mailgun_olayini_isle(teslim), (200, {"durum": "tamam"}))
        # Aynı bildirim ikinci kez işlenmez.
        self.assertEqual(eposta.mailgun_olayini_isle(teslim), (200, {"durum": "tekrar"}))
        kimlik = frappe.db.get_value("SP Eposta Gonderimi", ikinci["kod"], "mesaj_kimligi")
        hata_olayi = {
            "event": "failed",
            "severity": "permanent",
            "reason": "bounce",
            "message": {"headers": {"message-id": kimlik}},
        }
        gecici = imzali_bildirim({**hata_olayi, "severity": "temporary"}, frappe.generate_hash(length=20))
        self.assertEqual(eposta.mailgun_olayini_isle(gecici), (200, {"durum": "atlandi"}))
        self.assertEqual(frappe.db.get_value("SP Eposta Gonderimi", ikinci["kod"], "durum"), "kuyrukta")
        kalici = imzali_bildirim(hata_olayi, frappe.generate_hash(length=20))
        self.assertEqual(eposta.mailgun_olayini_isle(kalici), (200, {"durum": "tamam"}))
        frappe.set_user("Administrator")
        self.assertEqual(frappe.db.get_value("SP Eposta Gonderimi", ilk["kod"], "durum"), "teslim")
        self.assertEqual(
            frappe.db.get_value("SP Eposta Gonderimi", ikinci["kod"], ["durum", "hata"]), ("hata", "bounce")
        )

    def test_imzasiz_yanlis_imzali_ve_eski_bildirim_reddedilir(self):
        self.ayar_yaz(webhook_anahtari=IMZA_ANAHTARI)
        ilk = eposta.gonder(self.b, tanitim("ADY-0001"))
        frappe.set_user("Guest")
        olay = {"event": "delivered", "user-variables": {"sp_gonderim": ilk["kod"]}}
        self.assertEqual(eposta.mailgun_olayini_isle({"event-data": olay})[0], 401)
        self.assertEqual(eposta.mailgun_olayini_isle(None)[0], 401)
        bozuk = imzali_bildirim(olay, "belirtec-a")
        bozuk["signature"]["signature"] = "0" * 64
        self.assertEqual(eposta.mailgun_olayini_isle(bozuk)[0], 401)
        eski = imzali_bildirim(olay, "belirtec-b", int(time.time()) - 3600)
        self.assertEqual(eposta.mailgun_olayini_isle(eski)[0], 401)
        frappe.set_user("Administrator")
        self.assertEqual(frappe.db.get_value("SP Eposta Gonderimi", ilk["kod"], "durum"), "kuyrukta")

    def test_imza_anahtari_yoksa_hicbir_bildirim_kabul_edilmez(self):
        frappe.set_user("Guest")
        bildirim = imzali_bildirim({"event": "delivered"}, "belirtec-c")
        self.assertEqual(eposta.mailgun_olayini_isle(bildirim)[0], 401)



def tek_proje_birak() -> None:
    """Sitede yalnız `istoc` projesini bırakır. Değişiklik test bitince geri alınır.

    Örnek hakediş verisi ikinci bir proje açar. Profili olmayan kullanıcının projesi ise
    yalnız tek proje varken kendiliğinden bulunur. Bu testler o durumu dener.
    """
    kullanici = frappe.session.user
    frappe.set_user("Administrator")
    frappe.db.delete("SP Proje", {"name": ("!=", "istoc")})
    frappe.set_user(kullanici)


class TestRolEslemesi(CrmTesti):
    """Profili olmayan kullanıcının rolü Frappe rollerinden bulunur."""

    def setUp(self):
        super().setUp()
        tek_proje_birak()

    def rol(self, *frappe_rolleri: str) -> str:
        from sales_partner_core.crm import yetki

        profil_yok = ApiHatasi(403, "profil-yok", "Bu hesabın Sales Partner profili yok.")
        with (
            patch.object(yetki, "baglam_al", side_effect=profil_yok),
            patch("frappe.get_roles", return_value=["All", "Guest", *frappe_rolleri]),
        ):
            return yetki.crm_baglami().rol

    def test_crm_modul_rolleri_ve_eski_takma_adlar(self):
        self.assertEqual(self.rol("CRM Owner"), "sahip")
        self.assertEqual(self.rol("CRM Operations"), "operasyon")
        self.assertEqual(self.rol("CRM Accountant"), "muhasebe")
        self.assertEqual(self.rol("CRM Network Leader"), "ag-lideri")
        self.assertEqual(self.rol("CRM Partner"), "ortak")
        self.assertEqual(self.rol("Saha Ekip Lideri"), "ag-lideri")
        self.assertEqual(self.rol("Saha Pazarlama"), "ortak")
        self.assertEqual(self.rol("Sales User"), "ortak")
        self.assertEqual(self.rol("Sales Manager"), "sahip")
        self.assertEqual(self.rol("Marketplace Admin"), "sahip")
        self.assertEqual(self.rol("System Manager", "CRM Partner"), "sahip")

    def test_crm_modul_rolu_eski_takma_addan_once_gelir(self):
        # "Sales User" tek başına ortak demektir. CRM modül rolü varsa o rol geçerlidir.
        self.assertEqual(self.rol("Sales User", "CRM Accountant"), "muhasebe")
        self.assertEqual(self.rol("Sales Manager", "CRM Partner"), "ortak")
        self.assertEqual(self.rol("Saha Pazarlama", "CRM Network Leader"), "ag-lideri")
        self.assertEqual(self.rol("CRM Partner", "CRM Operations"), "operasyon")

    def test_rolu_olmayan_kullanici_403_alir(self):
        with self.assertRaises(ApiHatasi) as yakalanan:
            self.rol("Buyer")
        self.assertEqual([yakalanan.exception.durum, yakalanan.exception.kod], [403, "profil-yok"])


class EkipTesti(CrmTesti):
    """Ağ liderinin ekibini kurar. Ekipte tek üye vardır: örnek ortak."""

    def setUp(self):
        super().setUp()
        if not satis_ekibi_var():
            self.skipTest("tradehub_core kurulu değil. Satış ekibi tablosu yok.")
        frappe.set_user("Administrator")
        ekip = frappe.get_doc(
            {"doctype": "Sales Team", "team_name": "Deneme Ekibi", "leader": LIDER, "is_active": 1, "members": [{"agent": ORTAK}]}
        )
        # Ekip kaydı testin kurulumudur. Kendi kuralları (rol atama) bu testin konusu değildir.
        ekip.flags.ignore_validate = True
        ekip.insert(ignore_permissions=True)
        self.ol(LIDER)


class TestAgLideriEkibi(EkipTesti):
    """Ağ lideri kendi kayıtlarını ve liderliğini yaptığı ekibin üyelerinin kayıtlarını görür."""

    def test_lider_ekibinin_kayitlarini_gorur_baska_ekibi_gormez(self):
        adaylar = kayitlar.aday_listesi(self.b, None)["adaylar"]
        self.assertEqual(sorted({a["sahip_kodu"] for a in adaylar}), ["istoc-cozum-03", "istoc-cozum-05"])
        self.assertEqual(len(adaylar), 10)
        self.assertEqual(len(kayitlar.firsat_panosu(self.b)["firsatlar"]), 8)
        self.assertEqual(kayitlar.aday_getir(self.b, "ADY-0002")["gorevler"][0]["kod"], "GRV-0002")
        # Ekibinde olmayan ortağın (istoc-cozum-01) kaydı gizlidir.
        self.hata(404, kayitlar.aday_getir, "ADY-0011")
        self.hata(404, kayitlar.firsat_getir, "FRS-0009")

    def test_oteki_projenin_ekip_uyesi_lidere_acilmaz(self):
        """Satış ekibi üyelerin projesini denetlemez. Kapsamı bu uygulama kurar."""
        self.assertEqual(kayitlar.aday_getir(self.b, "ADY-0002")["aday"]["kod"], "ADY-0002")
        profil = frappe.db.get_value("SP Kullanici Profili", {"kullanici": ORTAK})
        onceki = frappe.db.get_value("SP Kullanici Profili", profil, "proje")
        frappe.db.set_value("SP Kullanici Profili", profil, "proje", "segika")
        try:
            b = crm_baglami()
            self.assertNotIn(ORTAK, Kisiler(b).ekip)
            with self.assertRaises(ApiHatasi) as hata:
                kayitlar.aday_getir(b, "ADY-0002")
            self.assertEqual(hata.exception.durum, 404)
            self.assertNotIn("ADY-0002", [a["kod"] for a in kayitlar.aday_listesi(b, None)["adaylar"]])
        finally:
            frappe.db.set_value("SP Kullanici Profili", profil, "proje", onceki)

    def test_lider_ekip_uyesinin_kaydina_yazar(self):
        once = kayitlar.aday_getir(self.b, "ADY-0001")
        veri = kayitlar.aday_guncelle(self.b, "ADY-0001", {"durum": "gorusuluyor", "surum": once["aday"]["surum"]})
        self.assertEqual(veri["aday"]["durum"], "gorusuluyor")
        self.assertEqual(veri["aday"]["sahip_kodu"], "istoc-cozum-05")
        not_ = kayitlar.not_ekle(self.b, {"kayit_turu": "aday", "kayit_kodu": "ADY-0001", "metin": "Liderin notu."})
        self.assertTrue(not_["siz"])
        self.hata(404, kayitlar.aday_guncelle, "ADY-0011", {"durum": "kayip", "surum": "1"})

    def test_ekip_uyesi_liderin_ve_baska_ortagin_kaydini_gormez(self):
        self.ol(ORTAK)
        self.assertEqual(len(kayitlar.aday_listesi(self.b, None)["adaylar"]), 7)
        self.hata(404, kayitlar.aday_getir, "ADY-0008")
        self.hata(404, kayitlar.aday_getir, "ADY-0011")


class TestHakedisKancasi(CrmTesti):
    def test_firsat_kazanilinca_tradehub_hakedis_kancasi_calisir(self):
        if "tradehub_core" not in frappe.get_installed_apps():
            self.skipTest("tradehub_core kurulu değil.")
        surum = kayitlar.firsat_getir(self.b, "FRS-0002")["firsat"]["surum"]
        yol = "tradehub_core.tradehub_core.utils.field_commission.generate_on_deal_won"
        with patch(yol) as kanca:
            veri = kayitlar.firsat_guncelle(self.b, "FRS-0002", {"asama": "kazanildi", "surum": surum})
        self.assertEqual(veri["firsat"]["asama"], "kazanildi")
        self.assertTrue(kanca.called)
        self.assertEqual(kanca.call_args.args[0].doctype, "CRM Deal")
        self.assertEqual(kanca.call_args.args[0].sp_kod, "FRS-0002")

    def test_paket_alani_olmadigi_icin_hakedis_kaydi_uretilmez(self):
        if "tradehub_core" not in frappe.get_installed_apps():
            self.skipTest("tradehub_core kurulu değil.")
        # tradehub kancası `CRM Deal.custom_subscription_plan` alanını okur. Bu alan hiçbir yerde açılmıyor.
        self.assertFalse(frappe.get_meta("CRM Deal").has_field("custom_subscription_plan"))
        once = frappe.db.count("Field Commission")
        surum = kayitlar.firsat_getir(self.b, "FRS-0002")["firsat"]["surum"]
        kayitlar.firsat_guncelle(self.b, "FRS-0002", {"asama": "kazanildi", "surum": surum})
        self.assertEqual(frappe.db.count("Field Commission"), once)


class TestAgLideriEkipYazmasi(EkipTesti):
    """Ağ lideri ekibindeki üyenin kişisine, kurumuna, adayına ve fırsatına da yazar."""

    def test_lider_ekip_uyesinin_kurumunu_degistirir(self):
        ilk = kayitlar.kurum_getir(self.b, "KRM-0002")
        govde = {"ust_kurum_kodu": "KRM-0001", "surum": ilk["kurum"]["surum"]}
        veri = kayitlar.kurum_guncelle(self.b, "KRM-0002", govde)
        self.assertEqual(veri["kurum"]["ust_kurum_kodu"], "KRM-0001")
        # Ekibinde olmayan ortağın (istoc-cozum-01) kurumu gizlidir.
        self.hata(404, kayitlar.kurum_guncelle, "KRM-0007", {"ust_kurum_kodu": None, "surum": "1"})

    def test_lider_donusturunce_ayni_adresli_baska_kisi_baglanmaz(self):
        ilk = kayitlar.aday_getir(self.b, "ADY-0003")["aday"]
        yabanci = frappe.get_doc({"doctype": "Contact", "first_name": "Yabancı", "sp_sahip": SAHIP})
        yabanci.append("email_ids", {"email_id": ilk["eposta"], "is_primary": 1})
        yabanci.insert(ignore_permissions=True)
        govde = {"surum": ilk["surum"], "alanlar": {"firsat_adi": "Üyenin fırsatı", "tutar": 75000}}
        sonuc = kayitlar.aday_donustur(self.b, "ADY-0003", govde)
        kisi = frappe.db.get_value("Contact", {"sp_kod": sonuc["kisi_kodu"]}, ["full_name", "sp_sahip"])
        self.assertEqual(kisi, ("Fatma Şahin", ORTAK))
        self.assertEqual(kayitlar.aday_getir(self.b, "ADY-0003")["aday"]["ad"], "Fatma Şahin")

    def test_lider_ekip_uyesinin_adayini_firsata_donusturur(self):
        surum = kayitlar.aday_getir(self.b, "ADY-0003")["aday"]["surum"]
        govde = {"surum": surum, "alanlar": {"firsat_adi": "Şahin Ev Tekstili mağaza paketi", "tutar": 75000}}
        self.hata(409, kayitlar.aday_donustur, "ADY-0003", {**govde, "surum": "eski"})
        sonuc = kayitlar.aday_donustur(self.b, "ADY-0003", govde)
        firsat = kayitlar.firsat_getir(self.b, sonuc["firsat_kodu"])["firsat"]
        # Fırsatın sorumlusu adayın sorumlusudur, lider değildir.
        self.assertEqual([firsat["sahip_kodu"], firsat["tutar"]], ["istoc-cozum-05", 75000])
        self.assertEqual(firsat["kisi_adi"], "Fatma Şahin")
        self.assertEqual(kayitlar.aday_getir(self.b, "ADY-0003")["aday"]["durum"], "donustu")
        # Üye de dönüşen kaydı ve yeni fırsatı görür.
        self.ol(ORTAK)
        self.assertEqual(kayitlar.firsat_getir(self.b, sonuc["firsat_kodu"])["firsat"]["kurum_adi"], "Şahin Ev Tekstili")
        self.assertEqual(kayitlar.kisi_getir(self.b, sonuc["kisi_kodu"])["kisi"]["ad"], "Fatma Şahin")
        # Ekibinde olmayan ortağın adayı lidere gizlidir.
        self.ol(LIDER)
        self.hata(404, kayitlar.aday_donustur, "ADY-0011", govde)

    def test_lider_ekip_uyesinin_kurumuna_firsat_acar(self):
        alanlar = {"ad": "Akın Mobilya yeni şube", "kurum_kodu": "KRM-0001", "tutar": 20000}
        veri = kayitlar.firsat_ekle(self.b, {"alanlar": alanlar})
        self.assertEqual([veri["firsat"]["asama"], veri["firsat"]["kurum_adi"]], ["gorusme", "Akın Mobilya"])
        self.assertEqual(veri["hareketler"][0]["tur"], "kayit")
        # Ekibinde olmayan ortağın kurumu seçilemez.
        self.hata(400, kayitlar.firsat_ekle, {"alanlar": {**alanlar, "kurum_kodu": "KRM-0007"}})

    def test_lider_ekip_uyesinin_firsatina_gorevine_ve_gorusmesine_yazar(self):
        surum = kayitlar.firsat_getir(self.b, "FRS-0002")["firsat"]["surum"]
        veri = kayitlar.firsat_guncelle(self.b, "FRS-0002", {"asama": "teklif", "surum": surum})
        self.assertEqual(veri["firsat"]["asama"], "teklif")
        gorev = next(g for g in kayitlar.gorev_listesi(self.b, None)["gorevler"] if g["kod"] == "GRV-0002")
        biten = kayitlar.gorev_guncelle(self.b, "GRV-0002", {"durum": "tamamlandi", "surum": gorev["surum"]})
        self.assertEqual(biten["durum"], "tamamlandi")
        gorusme = {"kayit_turu": "firsat", "kayit_kodu": "FRS-0002", "alanlar": {"tur": "arama", "ozet": "Lider aradı."}}
        self.assertEqual(kayitlar.gorusme_ekle(self.b, gorusme)["ozet"], "Lider aradı.")
        self.hata(404, kayitlar.firsat_guncelle, "FRS-0009", {"asama": "teklif", "surum": "1"})

    def test_lider_ekip_uyesinin_kisilerini_ve_kurumlarini_birlestirir(self):
        kisiler = {"kayit_turu": "kisi", "kaynak_kodu": "KSI-0005", "hedef_kodu": "KSI-0001"}
        self.assertEqual(mukerrer.birlestir(self.b, kisiler), {"kayit_turu": "kisi", "kayit_kodu": "KSI-0001"})
        self.hata(404, kayitlar.kisi_getir, "KSI-0005")
        kurumlar = {"kayit_turu": "kurum", "kaynak_kodu": "KRM-0002", "hedef_kodu": "KRM-0001"}
        self.assertEqual(mukerrer.birlestir(self.b, kurumlar), {"kayit_turu": "kurum", "kayit_kodu": "KRM-0001"})
        self.hata(404, kayitlar.kurum_getir, "KRM-0002")
        # Üye birleşen kaydı görmeye devam eder.
        self.ol(ORTAK)
        self.assertEqual(kayitlar.kurum_getir(self.b, "KRM-0001")["kurum"]["ad"], "Akın Mobilya")
        # Ekibinde olmayan ortağın kaydı birleştirilemez.
        self.ol(LIDER)
        self.hata(404, mukerrer.birlestir, {**kurumlar, "kaynak_kodu": "KRM-0007"})
        self.hata(404, mukerrer.birlestir, {**kisiler, "kaynak_kodu": "KSI-0008"})

    def test_lider_sorumluyu_degistiremez(self):
        surum = kayitlar.aday_getir(self.b, "ADY-0001")["aday"]["surum"]
        self.hata(403, kayitlar.aday_guncelle, "ADY-0001", {"sahip_kodu": "istoc-cozum-03", "surum": surum})

    def test_frappe_crm_izin_vermese_de_lider_ekip_adayini_donusturur(self):
        if "tradehub_core" not in frappe.get_installed_apps():
            self.skipTest("tradehub_core kurulu değil.")
        aday = kayitlar.aday_getir(self.b, "ADY-0003")["aday"]
        ad = frappe.db.get_value("CRM Lead", {"sp_kod": "ADY-0003"}, "name")
        govde = {"surum": aday["surum"], "alanlar": {"firsat_adi": "Şahin Ev Tekstili mağaza paketi", "tutar": 75000}}
        # tradehub_core'un izin kancası susturulur. Böylece kararı Frappe CRM'in kendi kancası verir.
        # Frappe CRM satış kullanıcısına yalnız kendi adayında yazma izni verir.
        with patch("tradehub_core.permissions._crm_has_permission_for_doc", return_value=None):
            with self.assertRaises(frappe.PermissionError):
                kayitlar.kilitli_belge("CRM Lead", ad, aday["surum"])
            sonuc = kayitlar.aday_donustur(self.b, "ADY-0003", govde)
            self.assertEqual(kayitlar.aday_getir(self.b, "ADY-0003")["aday"]["durum"], "donustu")
            self.assertEqual(kayitlar.firsat_getir(self.b, sonuc["firsat_kodu"])["firsat"]["sahip_kodu"], "istoc-cozum-05")

    def test_modul_rolundeki_lider_ekip_kurumlarini_birlestirir(self):
        # `CRM Network Leader` rolünün kurumda silme izni yoktur. Birleştirme kaynağı siler.
        # Kullanıcı kaydı değiştirilmez. Rol listesi yalnız bu test boyunca değiştirilir.
        import frappe.permissions

        if not frappe.db.exists("Role", "CRM Network Leader"):
            self.skipTest("CRM modül rolleri kurulu değil.")
        gercek = frappe.permissions.get_roles

        def modul_rolleri(kullanici=None, with_standard=True):
            return ["CRM Network Leader" if rol == "Sales User" else rol for rol in gercek(kullanici, with_standard)]

        kurumlar = {"kayit_turu": "kurum", "kaynak_kodu": "KRM-0002", "hedef_kodu": "KRM-0001"}
        frappe.local.role_permissions = {}
        try:
            with patch("frappe.permissions.get_roles", side_effect=modul_rolleri):
                self.assertFalse(frappe.has_permission("CRM Organization", "delete"))
                self.assertEqual(mukerrer.birlestir(self.b, kurumlar), {"kayit_turu": "kurum", "kayit_kodu": "KRM-0001"})
                self.hata(404, kayitlar.kurum_getir, "KRM-0002")
        finally:
            frappe.local.role_permissions = {}


class TestRolMatrisi(CrmTesti):
    """Yazma izni role göre değişir. Kural `yetki.yazma_izni` işlevindedir.

    Muhasebe kayıtları okur, yalnız teklifin durumunu değiştirir. Operasyon yazar ama birleştiremez.
    İşletme sahibi her işi yapar.
    """

    GORUSME = {"kayit_turu": "aday", "kayit_kodu": "ADY-0001", "alanlar": {"tur": "arama", "ozet": "Deneme görüşmesi."}}
    GOREV = {
        "kayit_turu": "aday",
        "kayit_kodu": "ADY-0007",
        "alanlar": {"baslik": "Kataloğu gönderin.", "bitis_tarihi": "2026-11-19"},
    }
    NOT = {"kayit_turu": "aday", "kayit_kodu": "ADY-0001", "metin": "Deneme notu."}
    YENI_ADAY = {"alanlar": {"ad": "Deniz Aktaş", "kurum_adi": "Aktaş Züccaciye", "kaynak": "fuar"}}
    YENI_FIRSAT = {"alanlar": {"ad": "Akın Mobilya yeni şube", "kurum_kodu": "KRM-0001", "tutar": 20000}}
    YENI_TEKLIF = {"firsat_kodu": "FRS-0001", "alanlar": {"para_birimi": "TRY", "kalemler": KALEMLER}}
    KISILER = {"kayit_turu": "kisi", "kaynak_kodu": "KSI-0006", "hedef_kodu": "KSI-0011"}
    KURUMLAR = {"kayit_turu": "kurum", "kaynak_kodu": "KRM-0009", "hedef_kodu": "KRM-0005"}

    SALT_OKUR = "Muhasebe rolü bu kaydı değiştiremez. Kaydı yalnız okuyabilir."
    SILEMEZ = "Operasyon rolü kayıt birleştiremez."

    def reddedilir(self, is_, *girdiler, kod: str = "yetki-yok") -> ApiHatasi:
        hata = self.hata(403, is_, *girdiler)
        self.assertEqual(hata.kod, kod)
        return hata

    def salt_okur(self, is_, *girdiler) -> None:
        """Muhasebe CRM kaydını yalnız okur. Yazma isteği 403 `salt-okur` alır."""
        hata = self.reddedilir(is_, *girdiler, kod="salt-okur")
        self.assertEqual(hata.mesaj, self.SALT_OKUR)

    def surum(self, tur: str, kod: str) -> str:
        okuyucu = {"aday": kayitlar.aday_getir, "firsat": kayitlar.firsat_getir, "kurum": kayitlar.kurum_getir}[tur]
        return okuyucu(self.b, kod)[tur]["surum"]

    # --- Muhasebe ---

    def test_muhasebe_kayitlari_okur_arar_onizler_ve_disa_aktarir(self):
        self.ol(MUHASEBE)
        self.assertEqual(len(kayitlar.aday_listesi(self.b, None)["adaylar"]), 12)
        self.assertEqual(len(kayitlar.firsat_panosu(self.b)["firsatlar"]), 10)
        self.assertEqual(len(kayitlar.kurum_listesi(self.b)["kurumlar"]), 9)
        self.assertEqual(kayitlar.kisi_getir(self.b, "KSI-0001")["kisi"]["ad"], "Selin Akın")
        self.assertGreaterEqual(len(kayitlar.gorev_listesi(self.b, None)["gorevler"]), 14)
        self.assertEqual([g["kayit_turu"] for g in mukerrer.mukerrer_listesi(self.b)["gruplar"]], ["kisi", "kurum"])
        self.assertEqual(len(kayit_ekleme.mukerrer_denetimi(self.b, {"alanlar": {"eposta": "aday02@ornek.test"}})["eslesmeler"]), 1)
        self.assertIn("ADY-0009", [s["kod"] for s in arama.ara(self.b, "İPEK")["sonuclar"]])
        dosya, icerik = aktarim.disa_aktar(self.b, "aday")
        self.assertEqual([dosya, len(icerik.strip().split("\r\n"))], ["adaylar.csv", 13])
        self.assertEqual(aktarim.ice_aktarma_onizle(self.b, ICE_AKTARMA)["yeni_sayisi"], 2)
        self.assertEqual(teklif.teklif_onizle(self.b, self.YENI_TEKLIF)["genel_toplam"], 112680)
        self.assertEqual(eposta.onizle(self.b, tanitim("ADY-0001"))["alici_adresi"], "aday01@ornek.test")

    def test_muhasebe_adayi_firsati_ve_kurumu_degistiremez(self):
        self.ol(MUHASEBE)
        aday = {"durum": "gorusuluyor", "surum": self.surum("aday", "ADY-0001")}
        self.salt_okur(kayitlar.aday_guncelle, "ADY-0001", aday)
        self.salt_okur(kayitlar.aday_ekle, self.YENI_ADAY)
        donusum = {"surum": self.surum("aday", "ADY-0003"), "alanlar": {"firsat_adi": "Deneme", "tutar": 1}}
        self.salt_okur(kayitlar.aday_donustur, "ADY-0003", donusum)
        self.salt_okur(kayitlar.firsat_ekle, self.YENI_FIRSAT)
        firsat = {"asama": "teklif", "surum": self.surum("firsat", "FRS-0002")}
        self.salt_okur(kayitlar.firsat_guncelle, "FRS-0002", firsat)
        kurum = {"ust_kurum_kodu": "KRM-0001", "surum": self.surum("kurum", "KRM-0002")}
        self.salt_okur(kayitlar.kurum_guncelle, "KRM-0002", kurum)
        # Hiçbir kayıt değişmedi.
        self.assertEqual(kayitlar.aday_getir(self.b, "ADY-0001")["aday"]["durum"], "yeni")
        self.assertEqual(kayitlar.aday_getir(self.b, "ADY-0003")["aday"]["durum"], "uygun")
        self.assertEqual(kayitlar.firsat_getir(self.b, "FRS-0002")["firsat"]["surum"], firsat["surum"])
        self.assertIsNone(kayitlar.kurum_getir(self.b, "KRM-0002")["kurum"]["ust_kurum_kodu"])
        self.assertEqual(len(kayitlar.aday_listesi(self.b, None)["adaylar"]), 12)

    def test_muhasebe_gorev_not_ve_gorusme_yazamaz(self):
        self.ol(MUHASEBE)
        once = kayitlar.aday_getir(self.b, "ADY-0001")
        self.salt_okur(kayitlar.gorev_ekle, self.GOREV)
        gorev = next(g for g in kayitlar.gorev_listesi(self.b, None)["gorevler"] if g["kod"] == "GRV-0002")
        self.salt_okur(kayitlar.gorev_guncelle, "GRV-0002", {"durum": "tamamlandi", "surum": gorev["surum"]})
        self.salt_okur(kayitlar.not_ekle, self.NOT)
        self.salt_okur(kayitlar.gorusme_ekle, self.GORUSME)
        sonra = kayitlar.aday_getir(self.b, "ADY-0001")
        self.assertEqual([len(sonra["notlar"]), len(sonra["hareketler"])], [len(once["notlar"]), len(once["hareketler"])])
        self.assertEqual(kayitlar.aday_getir(self.b, "ADY-0002")["gorevler"][0]["durum"], "acik")

    def test_muhasebe_birlestiremez_ve_dosya_ice_aktaramaz(self):
        self.ol(MUHASEBE)
        self.salt_okur(mukerrer.birlestir, self.KISILER)
        self.salt_okur(mukerrer.birlestir, self.KURUMLAR)
        self.assertEqual(kayitlar.kurum_getir(self.b, "KRM-0009")["kurum"]["ad"], "Ege Ambalaj A.Ş.")
        self.salt_okur(aktarim.ice_aktar, ICE_AKTARMA)
        self.assertEqual(len(kayitlar.aday_listesi(self.b, None)["adaylar"]), 12)

    def test_muhasebe_teklifin_durumunu_degistirir_ama_teklif_hazirlayamaz(self):
        self.ol(MUHASEBE)
        veri = teklif.teklif_getir(self.b, "TKL-0001")
        kabul = teklif.teklif_guncelle(self.b, "TKL-0001", {"durum": "kabul", "surum": veri["surum"]})
        self.assertEqual([kabul["durum"], kabul["sonraki_durumlar"]], ["kabul", []])
        self.salt_okur(teklif.teklif_ekle, self.YENI_TEKLIF)
        self.assertEqual(len(teklif.teklif_listesi(self.b, "FRS-0001")["teklifler"]), 1)

    def test_muhasebe_eposta_gonderemez(self):
        self.ol(MUHASEBE)
        self.reddedilir(eposta.gonder, tanitim("ADY-0001"), "muhasebe-1")
        self.reddedilir(eposta.gonder, teklif_postasi("TKL-0001"))
        frappe.set_user("Administrator")
        self.assertFalse(frappe.db.exists("SP Eposta Gonderimi", {"kullanici": MUHASEBE}))

    # --- Operasyon ---

    def test_operasyon_butun_kayit_ailelerine_yazar(self):
        self.ol(OPERASYON)
        aday = kayitlar.aday_guncelle(
            self.b, "ADY-0001", {"durum": "gorusuluyor", "surum": self.surum("aday", "ADY-0001")}
        )
        self.assertEqual(aday["aday"]["durum"], "gorusuluyor")
        firsat = kayitlar.firsat_guncelle(
            self.b, "FRS-0002", {"asama": "teklif", "surum": self.surum("firsat", "FRS-0002")}
        )
        self.assertEqual(firsat["firsat"]["asama"], "teklif")
        kurum = kayitlar.kurum_guncelle(
            self.b, "KRM-0002", {"ust_kurum_kodu": "KRM-0001", "surum": self.surum("kurum", "KRM-0002")}
        )
        self.assertEqual(kurum["kurum"]["ust_kurum_kodu"], "KRM-0001")
        self.assertEqual(kayitlar.gorev_ekle(self.b, self.GOREV)["kayit_adi"], "Nur Güneş")
        self.assertTrue(kayitlar.not_ekle(self.b, self.NOT)["siz"])
        self.assertEqual(kayitlar.gorusme_ekle(self.b, self.GORUSME)["ozet"], "Deneme görüşmesi.")
        self.assertEqual(teklif.teklif_ekle(self.b, self.YENI_TEKLIF)["durum"], "taslak")
        temsilcili = {**ICE_AKTARMA, "sahip_kodu": "istoc-cozum-05"}
        self.assertEqual(aktarim.ice_aktar(self.b, temsilcili)["eklenen_sayisi"], 2)
        self.assertEqual(eposta.gonder(self.b, tanitim("ADY-0002"), "operasyon-1")["durum"], "kuyrukta")

    def test_operasyon_birlestiremez(self):
        self.ol(OPERASYON)
        self.assertEqual(self.reddedilir(mukerrer.birlestir, self.KISILER, kod="silemez").mesaj, self.SILEMEZ)
        self.assertEqual(self.reddedilir(mukerrer.birlestir, self.KURUMLAR, kod="silemez").mesaj, self.SILEMEZ)
        self.assertEqual(kayitlar.kisi_getir(self.b, "KSI-0006")["kisi"]["ad"], "Onur Ege")
        self.assertEqual([g["kayit_turu"] for g in mukerrer.mukerrer_listesi(self.b)["gruplar"]], ["kisi", "kurum"])

    # --- İşletme sahibi ---

    def test_sahip_yazar_ve_birlestirir(self):
        self.ol(SAHIP)
        aday = kayitlar.aday_guncelle(
            self.b, "ADY-0001", {"durum": "gorusuluyor", "surum": self.surum("aday", "ADY-0001")}
        )
        self.assertEqual(aday["aday"]["durum"], "gorusuluyor")
        self.assertEqual(mukerrer.birlestir(self.b, self.KISILER), {"kayit_turu": "kisi", "kayit_kodu": "KSI-0011"})
        self.assertEqual(mukerrer.birlestir(self.b, self.KURUMLAR), {"kayit_turu": "kurum", "kayit_kodu": "KRM-0005"})
        self.hata(404, kayitlar.kurum_getir, "KRM-0009")
        self.assertEqual(mukerrer.mukerrer_listesi(self.b)["gruplar"], [])
        self.assertEqual(teklif.teklif_ekle(self.b, self.YENI_TEKLIF)["durum"], "taslak")

    # --- Kuralın kendisi ---

    def test_kural_tek_yerdedir_ve_taninmayan_is_hata_verir(self):
        for rol in ("sahip", "operasyon", "ag-lideri", "ortak"):
            self.b.rol = rol
            yetki.yazma_izni(self.b, "kayit")
        for rol in ("sahip", "ag-lideri", "ortak"):
            self.b.rol = rol
            yetki.yazma_izni(self.b, "birlestir")
        self.b.rol = "muhasebe"
        yetki.yazma_izni(self.b, "teklif-durumu")
        yetki.yazma_izni(self.b, "odeme-karari")
        for is_ in ("kayit", "sil", "kendi-sil", "birlestir", "ice-aktar", "ek", "ek-sil", "destek", "teklif-ekle"):
            self.salt_okur(yetki.yazma_izni, is_)
        self.assertEqual(self.reddedilir(yetki.yazma_izni, "eposta").mesaj, "Muhasebe rolü e-posta gönderemez.")
        self.b.rol = "operasyon"
        # Operasyon siler ve geri alır. Birleştirme geri alınamadığı için yasak kalır.
        for is_ in ("ek", "ek-sil", "sil", "kendi-sil"):
            yetki.yazma_izni(self.b, is_)
        self.assertEqual(self.reddedilir(yetki.yazma_izni, "birlestir", kod="silemez").mesaj, self.SILEMEZ)
        for rol in ("sahip", "ag-lideri", "ortak"):
            self.b.rol = rol
            yetki.yazma_izni(self.b, "ek-sil")

    # --- Örnek API'nin rol tablosu testleri (`crmYonetim.test.ts`) ---

    def test_muhasebe_kayitlari_yalniz_okur_ama_teklifin_durumunu_degistirir(self):
        self.ol(MUHASEBE)
        self.assertEqual(kayitlar.aday_getir(self.b, "ADY-0001")["aday"]["kod"], "ADY-0001")
        yazmalar = [
            (kayitlar.aday_ekle, {"alanlar": {"ad": "Zeki Demir", "kurum_adi": "Demir Nalbur", "kaynak": "fuar"}}),
            (kayitlar.aday_guncelle, "ADY-0001", {"durum": "uygun", "surum": "1"}),
            (kayitlar.firsat_guncelle, "FRS-0002", {"asama": "teklif", "surum": "1"}),
            (kayitlar.kurum_guncelle, "KRM-0002", {"ust_kurum_kodu": "KRM-0001", "surum": "1"}),
            (
                kayitlar.gorev_ekle,
                {
                    "kayit_turu": "aday",
                    "kayit_kodu": "ADY-0001",
                    "alanlar": {"baslik": "Arayın.", "bitis_tarihi": "2026-11-20"},
                },
            ),
            (kayitlar.gorev_guncelle, "GRV-0001", {"durum": "tamamlandi", "surum": "1"}),
            (kayitlar.not_ekle, {"kayit_turu": "kisi", "kayit_kodu": "KSI-0001", "metin": "Not."}),
            (kayitlar.gorusme_ekle, self.GORUSME),
            (aktarim.ice_aktar, {"csv": "Ad;Kurum\r\nA;B\r\n", "kaynak": "fuar"}),
        ]
        for is_, *girdiler in yazmalar:
            hata = self.hata(403, is_, *girdiler)
            self.assertEqual([hata.kod, hata.mesaj], ["salt-okur", self.SALT_OKUR])
        surum = teklif.teklif_getir(self.b, "TKL-0001")["surum"]
        self.assertEqual(teklif.teklif_guncelle(self.b, "TKL-0001", {"durum": "kabul", "surum": surum})["durum"], "kabul")

    def test_operasyon_kayit_degistirir_ama_birlestiremez(self):
        self.ol(OPERASYON)
        degisiklik = kayitlar.aday_guncelle(
            self.b, "ADY-0001", {"durum": "uygun", "surum": self.surum("aday", "ADY-0001")}
        )
        self.assertEqual(degisiklik["aday"]["durum"], "uygun")
        hata = self.hata(403, mukerrer.birlestir, self.KURUMLAR)
        self.assertEqual([hata.kod, hata.mesaj], ["silemez", self.SILEMEZ])
        with self.assertRaises(ValueError):
            yetki.yazma_izni(self.b, "olmayan-is")


class TestProfilsizKullanici(CrmTesti):
    """Profili olmayan kullanıcının projesi site ayarından ya da tek proje kaydından gelir.

    `GET /oturum` gövdesi sözleşmedeki `Oturum` şemasına uymalıdır. Şema `proje` alanını zorunlu tutar.
    Kaynak: sales-partner-web deposundaki `api/schemas/oturum.yaml` ve `api/schemas/ortak.yaml`.
    """

    def setUp(self):
        super().setUp()
        self._onceki_ayar = frappe.conf.get(yetki.VARSAYILAN_PROJE_AYARI)
        frappe.conf[yetki.VARSAYILAN_PROJE_AYARI] = None
        tek_proje_birak()

    def tearDown(self):
        frappe.conf[yetki.VARSAYILAN_PROJE_AYARI] = self._onceki_ayar
        super().tearDown()

    def baglam(self, *frappe_rolleri: str):
        profil_yok = ApiHatasi(403, "profil-yok", "Bu hesabın Sales Partner profili yok.")
        with (
            patch.object(yetki, "baglam_al", side_effect=profil_yok),
            patch("frappe.get_roles", return_value=["All", "Guest", *frappe_rolleri]),
        ):
            return yetki.crm_baglami()

    def ikinci_proje(self):
        frappe.set_user("Administrator")
        if not frappe.db.exists("SP Proje", "segika"):
            frappe.get_doc({"doctype": "SP Proje", "kod": "segika", "ad": "Segika"}).insert()
        frappe.set_user(ORTAK)

    def test_tek_proje_varsa_o_proje_kullanilir(self):
        frappe.set_user("Administrator")
        self.assertEqual(frappe.get_all("SP Proje", pluck="name"), ["istoc"])
        frappe.set_user(ORTAK)
        b = self.baglam("CRM Accountant")
        self.assertEqual([b.rol, b.proje, b.ortak_kodu], ["muhasebe", "istoc", None])

    def test_site_ayari_projeyi_secer(self):
        self.ikinci_proje()
        frappe.conf[yetki.VARSAYILAN_PROJE_AYARI] = "segika"
        self.assertEqual(self.baglam("CRM Owner").proje, "segika")
        frappe.conf[yetki.VARSAYILAN_PROJE_AYARI] = "istoc"
        self.assertEqual(self.baglam("CRM Partner").proje, "istoc")

    def test_proje_belirlenemiyorsa_403_doner(self):
        # Ayardaki proje kayıtlı değil.
        frappe.conf[yetki.VARSAYILAN_PROJE_AYARI] = "olmayan"
        with self.assertRaises(ApiHatasi) as yakalanan:
            self.baglam("CRM Owner")
        self.assertEqual([yakalanan.exception.durum, yakalanan.exception.kod], [403, "profil-yok"])
        self.assertEqual(
            yakalanan.exception.mesaj,
            "`sp_varsayilan_proje` site ayarındaki proje bu sitede kayıtlı değil. Sistem yöneticisi ayara kayıtlı bir projenin kodunu yazmalı.",
        )
        # Ayar yok ve iki proje var. Sunucu hangisini seçeceğini bilemez.
        frappe.conf[yetki.VARSAYILAN_PROJE_AYARI] = None
        self.ikinci_proje()
        with self.assertRaises(ApiHatasi) as yakalanan:
            self.baglam("CRM Operations")
        self.assertEqual([yakalanan.exception.durum, yakalanan.exception.kod], [403, "profil-yok"])

    def test_oturum_govdesi_semaya_uyar(self):
        from sales_partner_core import rest

        govde = rest.oturum_govdesi(self.baglam("CRM Network Leader"), "deneme-belirteci")
        for zorunlu in ("kullanici", "roller", "aktif_rol", "ortak_kodu", "proje"):
            self.assertIn(zorunlu, govde)
        self.assertEqual([govde["roller"], govde["aktif_rol"]], [["ag-lideri"], "ag-lideri"])
        self.assertIn(govde["proje"], ("istoc", "segika"))
        self.assertEqual(govde["proje_adi"], frappe.db.get_value("SP Proje", govde["proje"], "ad"))
        self.assertIsNone(govde["ortak_kodu"])
        self.assertEqual(set(govde["kullanici"]), {"ad", "eposta", "resim"})
        self.assertIsNone(govde["kullanici"]["resim"])
        self.assertEqual(govde["kullanici"]["eposta"], ORTAK)
        self.assertEqual(govde["csrf_belirteci"], "deneme-belirteci")
        # Not yazarken kişi kendi resmini görür. Başka sitedeki resim yayımlanmaz.
        for adres, beklenen in (("/files/seda.jpg", "/files/seda.jpg"), ("https://baska.ornek.test/a.jpg", None)):
            frappe.db.set_value("User", ORTAK, "user_image", adres, update_modified=False)
            govde = rest.oturum_govdesi(self.baglam("CRM Network Leader"), "deneme-belirteci")
            self.assertEqual(govde["kullanici"]["resim"], beklenen)


class TestKurulumEksigi(CrmTesti):
    """Başka uygulamanın kancası veritabanı şeması hatası verirse yanıt 409 olur, 500 olmaz.

    Ölçülen durum: tradehub_core'un `before_insert` kancası `User.tradehub_tenant` sütununu okur.
    Sütun yoksa MariaDB 1054 hatası verir. Testler yönlendirici sarmalını doğrudan çağırır.
    """

    GOVDE = {"kayit_turu": "aday", "kayit_kodu": "ADY-0001", "alanlar": {"tur": "arama", "ozet": "Deneme görüşmesi."}}

    def cagir(self, hata: Exception):
        """Görüşme ekleme ucunu çağırır. Geçmişe yazan işlev verilen hatayı verir.

        Geri alma ve kesinleştirme taklit edilir. Gerçekleri testin kendi geri alma noktasını bozar.
        """
        uc = yollar.uc(kayitlar.gorusme_ekle, 201, govdeli=True)
        sira = MagicMock()
        with (
            patch.object(yollar, "_govde", return_value=self.GOVDE),
            patch.object(kayitlar, "hareket_yaz", side_effect=hata),
            patch.object(frappe.db, "rollback") as geri_al,
            patch.object(frappe.db, "commit") as kesinlestir,
            patch("frappe.log_error") as hata_kaydi,
        ):
            sira.attach_mock(geri_al, "geri_al")
            sira.attach_mock(hata_kaydi, "hata_kaydi")
            sira.attach_mock(kesinlestir, "kesinlestir")
            try:
                return uc(), sira
            except Exception as yakalanan:
                return yakalanan, sira

    def test_olmayan_sutun_409_kurulum_eksik_doner(self):
        sonuc, sira = self.cagir(frappe.db.OperationalError(1054, "Unknown column 'x' in 'SELECT'"))
        self.assertIsInstance(sonuc, ApiHatasi)
        self.assertEqual([sonuc.durum, sonuc.kod], [409, "kurulum-eksik"])
        self.assertEqual(sonuc.mesaj, "Sunucu kurulumu eksik. Yöneticinize haber verin.")
        # Önce yazılar geri alınır. Sonra teknik ayrıntı hata kaydına yazılır ve yalnız o kayıt kesinleşir.
        self.assertEqual([cagri[0] for cagri in sira.mock_calls], ["geri_al", "hata_kaydi", "kesinlestir"])
        kayit = sira.hata_kaydi.call_args.kwargs
        self.assertIn("1054", kayit["message"])
        self.assertIn("Unknown column 'x'", kayit["message"])
        # Kullanıcının yazdığı metin hata kaydına girmez.
        self.assertNotIn("Deneme görüşmesi.", kayit["message"])

    def test_olmayan_tablo_409_kurulum_eksik_doner(self):
        sonuc, _ = self.cagir(frappe.db.ProgrammingError(1146, "Table 'x.tabYok' doesn't exist"))
        self.assertIsInstance(sonuc, ApiHatasi)
        self.assertEqual([sonuc.durum, sonuc.kod], [409, "kurulum-eksik"])

    def test_baska_veritabani_hatasi_gizlenmez(self):
        sonuc, sira = self.cagir(frappe.db.OperationalError(1205, "Lock wait timeout exceeded"))
        self.assertIsInstance(sonuc, frappe.db.OperationalError)
        self.assertEqual(sonuc.args[0], 1205)
        self.assertEqual(sira.mock_calls, [])

    def test_hata_kaydi_yazilamazsa_yanit_yine_409_olur(self):
        uc = yollar.uc(kayitlar.gorusme_ekle, 201, govdeli=True)
        with (
            patch.object(yollar, "_govde", return_value=self.GOVDE),
            patch.object(kayitlar, "hareket_yaz", side_effect=frappe.db.OperationalError(1054, "Unknown column 'x'")),
            patch.object(frappe.db, "rollback") as geri_al,
            patch.object(frappe.db, "commit"),
            patch("frappe.log_error", side_effect=frappe.db.OperationalError(1054, "Unknown column 'y'")),
        ):
            with self.assertRaises(ApiHatasi) as yakalanan:
                uc()
        self.assertEqual([yakalanan.exception.durum, yakalanan.exception.kod], [409, "kurulum-eksik"])
        self.assertEqual(geri_al.call_count, 2)

    def test_izin_ve_dogrulama_hatasi_eskisi_gibi_cevrilir(self):
        uc = yollar.uc(kayitlar.gorusme_ekle, 201, govdeli=True)
        with (
            patch.object(yollar, "_govde", return_value=self.GOVDE),
            patch.object(kayitlar, "hareket_yaz", side_effect=frappe.PermissionError("izin yok")),
        ):
            with self.assertRaises(ApiHatasi) as yakalanan:
                uc()
        self.assertEqual([yakalanan.exception.durum, yakalanan.exception.kod], [403, "yetki-yok"])
