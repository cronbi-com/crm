"""Frappe 15 ve 16 için gerçek kayıtlarla segment ve plan denemeleri."""

import csv
import io
import tempfile
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import frappe

from sales_partner_core.crm import kayitlar, proje_izni, segment
from sales_partner_core.crm import segment_doldurma as arac
from sales_partner_core.crm.depo import Depo
from sales_partner_core.crm.test_crm import ORTAK, SAHIP, CrmTesti
from sales_partner_core.crm.yetki import crm_baglami


class TestSegmentSite(CrmTesti):
    def setUp(self):
        """Gerçek tabloları kullanır. Üretimdeki parti sonlarını test işleminin içinde tutar."""
        super().setUp()
        frappe.set_user("Administrator")
        self.proje = "istoc"
        onceki = frappe.conf.get("sp_varsayilan_proje")
        self.addCleanup(frappe.conf.update, {"sp_varsayilan_proje": onceki})
        frappe.conf.sp_varsayilan_proje = self.proje
        proje_izni.onbellegi_temizle()
        klasor = tempfile.TemporaryDirectory()
        self.addCleanup(klasor.cleanup)
        for yama in (patch.object(frappe.db, "commit"), patch.object(arac, "_yol", side_effect=lambda ad: Path(klasor.name) / ad)):
            yama.start()
            self.addCleanup(yama.stop)

    def aday(self, posta, gorev="EDT"):
        """Örnek proje adına kodlu aday ekler."""
        belge = frappe.get_doc(
            {
                "doctype": "CRM Lead",
                "first_name": "Örnek",
                "last_name": uuid4().hex[:8],
                "lead_owner": SAHIP,
                "email": posta,
                "job_title": gorev,
                "status": frappe.db.get_value("CRM Lead Status", {"sp_kod": "yeni"}),
            }
        )
        return belge.insert()

    def dosya(self, *satirlar):
        """Özel File kaydına aracın kendi CSV başlığını yazar."""
        icerik = io.StringIO()
        yazici = csv.DictWriter(icerik, fieldnames=segment.PLAN_BASLIK, delimiter=";")
        yazici.writeheader()
        for satir in satirlar:
            yazici.writerow({"ad": "Örnek Firma", "incele": "0", "etiket": "Örnek etiket", **satir})
        belge = frappe.get_doc(
            {"doctype": "File", "file_name": uuid4().hex + ".csv", "is_private": 1, "content": icerik.getvalue().encode()}
        )
        belge.insert()
        self.addCleanup(Path(belge.get_full_path()).unlink, missing_ok=True)
        return belge.name

    def test_kural(self):
        """Ekleme ve düzenleme kuralları elle yazılanı korur."""
        aday = self.aday("ekle@example.test", "Alıcı Kırtasiye")
        self.assertEqual((aday.sp_taraf, aday.sp_sektor), ("Alıcı", "Kırtasiye"))
        aday.job_title = "Tedarikçi Oyuncak"
        aday.save()
        aday.reload()
        self.assertEqual((aday.sp_taraf, aday.sp_sektor), ("Satıcı", "Oyuncak"))
        aday.sp_sektor = "Elle"
        aday.job_title = "EDT"
        aday.save()
        aday.reload()
        self.assertEqual((aday.sp_sektor, aday.sp_etiket), ("Elle", "EDT"))

    def test_doldur(self):
        """Sayma, yazma, tekrarlama ve geri alma aynı kayıt üstünde çalışır."""
        aday = self.aday("doldur@example.test", "Alıcı")
        frappe.db.set_value("CRM Lead", aday.name, "sp_taraf", None)
        self.assertIsNone(arac.doldur(self.proje)["dosya"])
        aday.reload()
        self.assertFalse(aday.sp_taraf)
        dosya = arac.doldur(self.proje, 1)["dosya"]
        aday.reload()
        self.assertEqual(aday.sp_taraf, "Alıcı")
        self.assertEqual(arac.doldur(self.proje, 1)["sayilar"]["yazilan"], 0)
        self.assertGreater(arac.geri_al(self.proje, dosya)["uygun"], 0)
        arac.geri_al(self.proje, dosya, 1)
        aday.reload()
        self.assertFalse(aday.sp_taraf)

    def test_plan_tek_ve_coklu(self):
        """Tek adayın konumu korunur. Ortak telefonda üç alan dışında yazılmaz."""
        tek = self.aday("tek@example.test")
        frappe.db.set_value("CRM Lead", tek.name, {"sp_sehir": "Ankara", "sp_taraf": "Satıcı"})
        ortaklar = [self.aday(f"ortak{no}@example.test") for no in (1, 2)]
        for aday in ortaklar:
            frappe.db.set_value("CRM Lead", aday.name, {"phone": "+905550000876", "sp_tel2": None})
        dosya = self.dosya(
            {"eposta": tek.email, "sehir": "İstanbul", "ilce": "Bağcılar", "taraf": "Alıcı", "sektor": "Cam"},
            {"telefon": "'+905550000876", "taraf": "Alıcı", "sektor": "Cam", "isletme_turu": "AVM", "sehir": "İzmir", "unvan": "ORTAK"},
        )
        self.assertEqual(arac.plan_uygula(self.proje, dosya)["sayilar"]["yazilan"], 0)
        tek.reload()
        self.assertFalse(tek.sp_sektor)
        sonuc = arac.plan_uygula(self.proje, dosya, 1)
        self.assertEqual(sonuc["sayilar"]["yazilan"], 3)
        tek.reload()
        self.assertEqual((tek.sp_sehir, tek.sp_taraf, tek.sp_sektor), ("Ankara", "Satıcı", "Cam"))
        self.assertFalse(tek.sp_ilce)
        for aday in ortaklar:
            aday.reload()
            self.assertEqual((aday.sp_taraf, aday.sp_sektor, aday.sp_isletme_turu), ("Alıcı", "Cam", "AVM"))
            self.assertFalse(aday.sp_sehir or aday.sp_unvan)
        tekrar = arac.plan_uygula(self.proje, dosya, 1)
        self.assertEqual(tekrar["sayilar"]["yazilan"], 0)
        self.assertIsNone(tekrar["dosya"])
        arac.geri_al(self.proje, sonuc["dosya"], 1)
        tek.reload()
        self.assertFalse(tek.sp_sektor)

    def test_plan_yeni_incele_silinen_ve_geri_al(self):
        """Sorumlusuz yeni adayı geri alır. Sonradan değişene, silinene ve incelemeye dokunmaz."""
        ilk, ikinci, incele, silinen = [f"plan{no}@example.test" for no in range(4)]
        aday = self.aday(silinen)
        arac._arsivle(aday.name, self.proje)
        self.assertFalse(frappe.db.exists("CRM Lead", {"email": silinen}))
        dosya = self.dosya({"eposta": ilk, "sektor": "Cam"}, {"eposta": ikinci}, {"eposta": incele, "incele": "1"}, {"eposta": silinen})
        with patch("frappe.sendmail") as posta, patch("sales_partner_core.crm.bildirim.bildirim_ekle") as bildir:
            sonuc = arac.plan_uygula(self.proje, dosya, 1)
            posta.assert_not_called()
            bildir.assert_not_called()
        self.assertEqual(sonuc["sayilar"]["yazilan"], 2)
        belge = frappe.get_doc("CRM Lead", {"email": ilk})
        self.assertTrue(belge.sp_kod and belge.source and belge.sp_plan_adayi)
        self.assertFalse(belge.lead_owner)
        self.assertEqual(belge.sp_sektor, "Cam")
        self.assertFalse(frappe.db.exists("CRM Lead", {"email": ("in", [silinen, incele])}))
        tekrar = arac.plan_uygula(self.proje, dosya, 1)
        self.assertEqual(tekrar["sayilar"]["yazilan"], 0)
        self.assertIsNone(tekrar["dosya"])
        frappe.db.set_value("CRM Lead", belge.name, "organization", "Sonradan değişti", update_modified=False)
        arac.geri_al(self.proje, sonuc["dosya"], 1)
        self.assertTrue(frappe.db.exists("CRM Lead", belge.name))
        self.assertFalse(frappe.db.exists("CRM Lead", {"email": ikinci}))
        tekrar = arac.plan_uygula(self.proje, dosya, 1)
        self.assertEqual(tekrar["sayilar"]["yazilan"], 1)
        self.assertTrue(frappe.db.exists("CRM Lead", {"email": ikinci}))
        self.assertFalse(frappe.db.exists("CRM Lead", {"email": silinen}))

    def test_gizli_aday(self):
        """Görünmeyen adayın bilgisi kişi satırına geçmez."""
        posta = "gizli-segment@example.test"
        self.aday(posta, "Satıcı Cam")
        kisi = frappe.db.get_value("Contact", {"sp_sahip": ORTAK, "user": ("is", "not set")})
        frappe.db.set_value("Contact", kisi, {"company_name": None, "email_id": posta, "sp_sektor": None, "sp_etiket": None})
        self.ol(ORTAK)
        depo = Depo(crm_baglami())
        satir = kayitlar.kisi_satiri(depo, next(k for k in depo.kisiler if k["_ad"] == kisi))
        self.assertNotEqual(satir["sektor"], "Cam")
        self.assertNotEqual(satir["etiket"], "Satıcı Cam")

    def test_izin_ve_dosya(self):
        """Site yolu ve özel olmayan dosya reddedilir. Her uç yönetici ister."""
        with self.assertRaises(frappe.ValidationError):
            arac.plan_uygula(self.proje, "../plan.csv")
        dosya = self.dosya({"eposta": "dosya@example.test"})
        frappe.db.set_value("File", dosya, "is_private", 0)
        with self.assertRaises(frappe.ValidationError):
            arac.plan_uygula(self.proje, dosya)
        frappe.set_user(ORTAK)
        for islev, args in [
            (arac.doldur, (self.proje,)),
            (arac.plan_uygula, (self.proje, dosya)),
            (arac.baslat, (self.proje,)),
            (arac.plan_baslat, (self.proje, dosya)),
            (arac.durum, ("kimlik",)),
            (arac.geri_al, (self.proje, "dosya")),
            (arac.geri_al_baslat, (self.proje, "dosya")),
        ]:
            with self.assertRaises(frappe.PermissionError):
                islev(*args)

    def test_is_durumu(self):
        """İkinci iş reddedilir. Hata mesajı kayıttan veri taşımaz."""
        with patch.object(frappe, "enqueue") as kuyruk:
            self.addCleanup(frappe.cache().delete_value, arac.BEKLEYEN)
            kimlik = arac.baslat(self.proje)["is"]
            self.assertEqual(arac.durum(kimlik)["durum"], "sürüyor")
            with self.assertRaises(frappe.ValidationError):
                arac.baslat(self.proje)
            with patch.object(arac, "_doldur", side_effect=ValueError("gizli@example.test")), patch.object(frappe.db, "rollback"):
                arac._calistir(**{ad: kuyruk.call_args.kwargs[ad] for ad in ("kimlik", "proje", "yaz", "dosya")})
            frappe.cache().delete_value("sp-segment-" + kimlik)
            sonuc = arac.durum(kimlik)
            self.assertEqual(sonuc["durum"], "hata")
            self.assertNotIn("gizli", str(sonuc))
            dosya = self.dosya({"eposta": "kuyruk@example.test"})
            kimlik = arac.plan_baslat(self.proje, dosya)["is"]
            arac._calistir(**{ad: kuyruk.call_args.kwargs[ad] for ad in ("kimlik", "proje", "yaz", "dosya")})
            frappe.cache().delete_value("sp-segment-" + kimlik)
            sonuc = arac.durum(kimlik)
            self.assertEqual((sonuc["durum"], sonuc["okunan"], sonuc["yazilan"]), ("bitti", 1, 0))

    def test_satir_hatasi_ve_ek_iletisim(self):
        """Bozuk değerleri atlar. Başarısız eklemeden sonra kalan kayıtları yazar."""
        tek = self.aday("tekil@example.test")
        dosya = self.dosya(
            {"eposta": "a..b@example.test|tekil@example.test|ek@example.test", "telefon": "x|+905550001234|+905550001235|+905550001236"},
            {"eposta": "bozuk@example.test"},
            {"eposta": "son@example.test"},
        )
        yeni = arac._yeni

        def ekle(depo, satir, alanlar):
            if satir["eposta"] == "bozuk@example.test":
                raise ValueError("gizli")
            return yeni(depo, satir, alanlar)

        with patch.object(arac, "_yeni", ekle), patch.object(frappe, "log_error") as hata:
            sonuc = arac.plan_uygula(self.proje, dosya, 1)
            self.assertNotIn("gizli", str(hata.call_args))
            self.assertIn("ValueError", str(hata.call_args))
        self.assertEqual(sonuc["hatali_satirlar"], [3])
        self.assertEqual(sonuc["sayilar"]["hatali"], 1)
        self.assertEqual(sonuc["sayilar"]["gecersiz_telefon"], 1)
        self.assertEqual(sonuc["sayilar"]["gecersiz_eposta"], 1)
        tek.reload()
        self.assertEqual(tek.phone, "+905550001235")
        self.assertTrue(frappe.db.exists("CRM Lead", {"email": "son@example.test"}))
        filtre = {"reference_docname": tek.name, "title": arac.EK_BASLIK}
        icerik = frappe.db.get_value("FCRM Note", filtre, "content")
        self.assertIn("Diğer telefonlar: +905550001236", icerik)
        self.assertIn("Diğer e-postalar: ek@example.test", icerik)
        ikinci = arac.plan_uygula(self.proje, dosya, 1)
        self.assertEqual(frappe.db.count("FCRM Note", filtre), 1)
        arac.geri_al(self.proje, [sonuc["dosya"], ikinci["dosya"]], 1)
        self.assertFalse(frappe.db.exists("FCRM Note", filtre))
        tek.reload()
        self.assertFalse(tek.phone)

    def test_kisi_var(self):
        """Aynı projenin kişisini ikinci kez aday yapmaz."""
        kisi = frappe.db.get_value("Contact", {"sp_sahip": ORTAK, "user": ("is", "not set")})
        posta = "yalniz-kisi@example.test"
        frappe.db.set_value("Contact", kisi, "email_id", posta)
        sonuc = arac.plan_uygula(self.proje, self.dosya({"eposta": posta}), 1)
        self.assertEqual(sonuc["sayilar"]["kisi_var"], 1)
        self.assertFalse(frappe.db.exists("CRM Lead", {"email": posta}))

    def test_parca_ve_surdurme(self):
        """İlk parça kapanınca aynı dosya yarım kalan satırdan sürer."""
        dosya = self.dosya(*({"eposta": f"parti{i}@example.test"} for i in range(26)))
        with patch.object(arac, "_sure_doldu", return_value=True):
            ilk = arac.plan_uygula(self.proje, dosya, 1)
        self.assertEqual((ilk["durum"], ilk["sayilar"]["yazilan"]), ("sürdürülebilir", 25))
        son = arac.plan_uygula(self.proje, dosya, 1)
        self.assertEqual((son["sayilar"]["okunan"], son["sayilar"]["yazilan"]), (1, 1))
        self.assertEqual(arac.geri_al(self.proje, [ilk["dosya"], son["dosya"]], 1)["uygun"], 26)

    def test_goc_oncesi(self):
        """Eksik alanlar sorguya ve filtre listesine girmez."""
        from . import liste_sayfalari, segment_sutunlari

        with patch.object(segment_sutunlari, "mevcut", return_value=()):
            for liste in ("aday", "kisi"):
                govde = liste_sayfalari.liste_alanlari_getir(crm_baglami(), liste)
                self.assertNotIn("taraf", [a["alan"] for a in govde["alanlar"]])
                liste_sayfalari.liste_ozeti_getir(crm_baglami(), liste)

    def test_gorunen_aday_kurumuyla_arama(self):
        """Kişi satırındaki aday kurumu arama dizininde de görünür."""
        from . import liste_sayfalari

        posta = "dizin@example.test"
        aday = self.aday(posta)
        frappe.db.set_value("CRM Lead", aday.name, "organization", "Dizinörneği")
        kisi = frappe.db.get_value("Contact", {"sp_sahip": ORTAK, "user": ("is", "not set")})
        frappe.db.set_value("Contact", kisi, {"company_name": None, "email_id": posta})
        bulunan = liste_sayfalari.kisi_listesi(crm_baglami(), "1", "20", "Dizinörneği")
        self.assertIn(posta, [k["eposta"] for k in bulunan["kisiler"]])

    def test_alt_satir_sonradan_degisti(self):
        """Alt satırdaki değişiklik ana kaydın zamanından bağımsızdır."""
        posta = "alt-satir@example.test"
        sonuc = arac.plan_uygula(self.proje, self.dosya({"eposta": posta}), 1)
        ad = frappe.db.get_value("CRM Lead", {"email": posta})
        alt = frappe.db.get_value("CRM Status Change Log", {"parent": ad})
        self.assertTrue(alt)
        frappe.db.set_value("CRM Status Change Log", alt, "idx", 99, update_modified=False)
        self.assertEqual(arac.geri_al(self.proje, sonuc["dosya"], 1)["atlanan"], 1)

    def test_birlesmede_segment_ve_kisi_bolgesi(self):
        """Birleşme, alanları seçilen belgeden alır."""
        from . import birlestirme_alanlari as ba

        depo = Depo(crm_baglami())
        for tur, tablo, liste in (("aday", "CRM Lead", depo.adaylar), ("kisi", "Contact", depo.kisiler)):
            iki = [ba.Kayit(k, frappe.get_doc(tablo, k["_ad"])) for k in liste[:2]]
            kaynak, hedef = iki
            kaynak.belge.update(
                {
                    "sp_etiket": "Örnek",
                    "sp_sektor": "Cam",
                    "sp_unvan": "Müdür",
                    "sp_sehir": "İstanbul",
                    "sp_ilce": "Bağcılar",
                    "sp_is_merkezi": "İSTOÇ",
                }
            )
            kaynak.satir.update({"sehir": "İstanbul", "ilce": "Bağcılar", "is_merkezi": "İSTOÇ", "unvan": "Müdür"})
            for alan in ba.alanlar(depo, tur, iki):
                if alan.kod in ("sp-etiket", "sp-sektor", "job-title", "unvan", "sehir"):
                    alan.yaz(hedef.belge, kaynak)
            self.assertEqual(
                [hedef.belge.get(a) for a in ("sp_etiket", "sp_sektor", "sp_unvan", "sp_ilce")], ["Örnek", "Cam", "Müdür", "Bağcılar"]
            )

    def test_geri_alma_isi_ve_not_korumasi(self):
        """İç sütunlar geri almayı engellemez. Elle değişen not korunur."""
        posta = "geri-is@example.test"
        dosya = self.dosya({"eposta": posta + "|ek-is@example.test"})
        sonuc = arac.plan_uygula(self.proje, dosya, 1)
        ad = frappe.db.get_value("CRM Lead", {"email": posta})
        self.assertEqual(arac.plan_uygula(self.proje, dosya, 1)["sayilar"]["yazilan"], 0)
        if frappe.db.has_column("CRM Lead", "_seen"):
            frappe.db.set_value("CRM Lead", ad, "_seen", "[]", update_modified=False)
        with patch.object(frappe, "enqueue") as kuyruk:
            self.addCleanup(frappe.cache().delete_value, arac.BEKLEYEN)
            kimlik = arac.geri_al_baslat(self.proje, [sonuc["dosya"]])["is"]
            arac._calistir(**{ad: kuyruk.call_args.kwargs[ad] for ad in ("kimlik", "proje", "yaz", "dosya", "geri")})
            self.assertEqual(arac.durum(kimlik)["sayilar"]["uygun"], 1)
        ad_not = frappe.db.get_value("FCRM Note", {"reference_docname": ad, "title": arac.EK_BASLIK})
        frappe.db.set_value("FCRM Note", ad_not, "content", "Yeni not", update_modified=False)
        self.assertEqual(arac.geri_al(self.proje, sonuc["dosya"], 1)["atlanan"], 1)
        self.assertTrue(frappe.db.exists("CRM Lead", ad))

    def test_gorev_donusumde_kalir(self):
        """Doldurma öncesinde adayın gerçek görevi kişi kartına geçer."""
        aday = self.aday("eski-gorev@example.test", "Satış müdürü")
        frappe.db.set_value("CRM Lead", aday.name, "sp_unvan", None)
        aday.reload()
        depo = Depo(crm_baglami())
        satir = next(a for a in depo.adaylar if a["_ad"] == aday.name)
        self.assertEqual(satir["unvan"], "Satış müdürü")
        with patch.object(aday, "contact_exists", return_value=True):
            kisi = kayitlar.donusum_kisisi(depo, satir, aday, None)
        self.assertEqual(frappe.db.get_value("Contact", kisi, "designation"), "Satış müdürü")

    def test_taraf_gocu_ve_unvan_degisimleri(self):
        """Eski rol ve kural izi birlikte taşınır. Yeni görev özgün yazımıyla döner."""
        from . import kurulum

        aday = self.aday("taraf-gocu@example.test", "Müdür")
        frappe.db.set_value(
            "CRM Lead", aday.name, {"sp_taraf": "Alıcı ve satıcı", "sp_segment_iz": '{"taraf":{"deger":"Alıcı ve satıcı"}}'}
        )
        kurulum.taraflari_guncelle()
        kurulum.taraflari_guncelle()
        aday.reload()
        self.assertEqual(aday.sp_taraf, "Alıcı|Satıcı")
        self.assertIn("Alıcı|Satıcı", aday.sp_segment_iz)
        aday.job_title = "Satış, Pazarlama"
        aday.save()
        self.assertEqual(aday.sp_unvan, "SATIŞ, PAZARLAMA")
        satir = next(a for a in Depo(crm_baglami()).adaylar if a["_ad"] == aday.name)
        self.assertEqual(satir["unvan"], aday.job_title)
