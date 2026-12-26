"""Destek talebi uçlarının testleri.

Kabul cümlesi: Ortak yalnız kendisine atanan ve kendi kayıtlarına bağlı talepleri görür.
Sırayı, çözüm süresinin durumunu ve sayıları sunucu verir. Yanıt e-posta kuyruğuna girer, gerçek e-posta gitmez.

Beklenen sayılar `crm/tohum.py` içindeki `TALEPLER` listesinden elle hesaplandı.
Hesap anı 18 Kasım 2026 Çarşamba günü saat 10:00'dır. Testler bu anı `sp_simdi` ayarıyla sabitler.

Çalıştırma: `bench --site <site> run-tests --app sales_partner_core`
Testler işlevleri oturumdaki kullanıcıyla çağırır. Her test kendi yazdığını geri alır.
"""

import datetime
import os
from unittest.mock import patch

import frappe
from frappe.model.naming import NamingSeries

from sales_partner_core.crm import bildirim, denetim, depo, destek, ekler, gorunum, kayitlar, sayfalama, tohum
from sales_partner_core.crm.test_crm import (
    LIDER,
    MUHASEBE,
    OPERASYON,
    ORTAK,
    SAHIP,
    CrmTesti,
    EkipTesti,
    EpostaTesti,
    yerel_denetim_satirlarini_ayikla,
)

DIGER_ORTAK = "zeynep.dogan.istoc@localhost.test"
SIMDI = "2026-11-18 10:00:00"
ORNEK_KODLAR = [f"TLP-{no:04d}" for no in range(1, 10)]
ORTAGIN_TALEPLERI = ORNEK_KODLAR[:7]
# Sözleşmedeki geçiş tablosu. Kaynak: görevin 5. kuralı.
GECISLER = {
    "acik": ["beklemede", "cozuldu"],
    "yanitlandi": ["beklemede", "cozuldu"],
    "beklemede": ["acik", "cozuldu"],
    "cozuldu": ["kapali", "acik"],
    "kapali": ["acik"],
}
# Örnek veride her durumdan bir talep.
DURUM_ORNEKLERI = {
    "acik": "TLP-0001",
    "yanitlandi": "TLP-0002",
    "beklemede": "TLP-0004",
    "cozuldu": "TLP-0005",
    "kapali": "TLP-0006",
}


def an(metin: str) -> datetime.datetime:
    return datetime.datetime.fromisoformat(metin)


def talep_adi(kod: str) -> str:
    return str(frappe.db.get_value("HD Ticket", {"sp_kod": kod}, "name"))


class DestekTesti(CrmTesti):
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
        if not destek.kurulu():
            self.skipTest("Frappe Helpdesk kurulu değil.")
        # Sitede örnek olmayan talepler de olabilir. Örneğin Helpdesk'in karşılama talebi.
        # Sayılar örnek veriden hesaplandı. Diğer talepler bu testte "birleştirilmiş" işaretlenir.
        # Liste birleştirilmiş talebi göstermez. İşaret test bitince geri alınır.
        # Satır silinmez. `HD Ticket` tablosunda tam metin dizini vardır. MariaDB 10.11.19, geri alma
        # noktasına dönülen silme yinelenince çöker (fts0fts.cc içinde doğrulama hatası).
        frappe.set_user("Administrator")
        for ad in frappe.get_all("HD Ticket", filters={"sp_kod": ("not in", ORNEK_KODLAR)}, pluck="name"):
            frappe.db.set_value("HD Ticket", ad, "is_merged", 1, update_modified=False)
        self.ol(ORTAK)

    def kodlar(self, durum=None, kapsam=None, oncelik=None, ara=None) -> list[str]:
        return [t["kod"] for t in destek.talep_listesi(self.b, durum, kapsam, oncelik, ara)["talepler"]]

    def talep(self, kod: str) -> dict:
        return destek.talep_getir(self.b, kod)["talep"]

    def surum(self, kod: str) -> str:
        return self.talep(kod)["surum"]

    def degistir(self, kod: str, **degisen) -> dict:
        return destek.talep_guncelle(self.b, kod, {**degisen, "surum": self.surum(kod)})

    def kuyruk(self, kod: str) -> list:
        """Talebin e-posta kuyruğundaki satırları."""
        return frappe.get_all(
            "Email Queue",
            filters={"reference_doctype": "HD Ticket", "reference_name": talep_adi(kod)},
            fields=["name", "status", "sender", "email_account", "communication", "message"],
        )


class TestTalepGorunurlugu(DestekTesti):
    """1. kural: kim hangi talebi görür."""

    def test_ortak_atanan_ve_kendi_kaydina_bagli_talepleri_gorur(self):
        self.assertEqual(sorted(self.kodlar()), ORTAGIN_TALEPLERI)
        # TLP-0007 talebinin sorumlusu yoktur. Talep ortağın adayına bağlıdır.
        self.assertIsNone(self.talep("TLP-0007")["sorumlu_kodu"])
        self.assertEqual(self.talep("TLP-0007")["aday_kodu"], "ADY-0005")

    def test_gorulemeyen_talep_her_ucta_404_doner(self):
        for kod in ("TLP-0008", "TLP-0009", "TLP-9999"):
            self.assertEqual(self.hata(404, destek.talep_getir, kod).kod, "kayit-yok")
        self.hata(404, destek.talep_guncelle, "TLP-0009", {"durum": "cozuldu", "surum": "1"})
        self.hata(404, destek.talep_yanitla, "TLP-0009", {"tur": "ic-not", "metin": "Deneme."})

    def test_iki_ortak_birbirinin_talebini_goremez(self):
        self.ol(DIGER_ORTAK)
        self.assertEqual(self.kodlar(), ["TLP-0009"])
        self.assertEqual(destek.rapor(self.b)["acik_sayisi"], 1)
        for kod in ORTAGIN_TALEPLERI:
            self.hata(404, destek.talep_getir, kod)
        self.hata(404, destek.talep_yanitla, "TLP-0001", {"tur": "yanit", "metin": "Merhaba."})
        self.hata(404, destek.talep_guncelle, "TLP-0001", {"oncelik": "acil", "surum": "1"})
        self.assertEqual(self.kodlar(ara="stok"), [])
        # Başka ortağın kişisi ve talepleri kişi sayfasından da sızmaz.
        self.hata(404, kayitlar.kisi_getir, "KSI-0001")
        self.ol(ORTAK)
        self.assertEqual(self.kodlar(ara="şantiye"), [])
        self.assertNotIn("TLP-0009", [t["kod"] for t in destek.talep_listesi(self.b, None, "hepsi", None, None)["talepler"]])

    def test_yonetim_ekibi_butun_talepleri_gorur(self):
        for kullanici in (SAHIP, OPERASYON, MUHASEBE):
            self.ol(kullanici)
            self.assertEqual(sorted(self.kodlar()), ORNEK_KODLAR, kullanici)

    def test_muhasebe_okur_ama_hicbir_destek_yazmasini_yapamaz(self):
        self.ol(MUHASEBE)
        ayrinti = destek.talep_getir(self.b, "TLP-0001")
        self.assertEqual([ayrinti["sonraki_durumlar"], ayrinti["yanitlanabilir"], ayrinti["sorumlular"]], [[], False, []])
        yeni = {"alanlar": {"konu": "Deneme", "aciklama": "Deneme.", "kategori": "satis-oncesi", "kisi_kodu": "KSI-0001"}}
        yazmalar = [
            (destek.talep_ekle, yeni),
            (destek.talep_guncelle, "TLP-0001", {"durum": "cozuldu", "surum": ayrinti["talep"]["surum"]}),
            (destek.talep_yanitla, "TLP-0001", {"tur": "yanit", "metin": "Merhaba."}),
            (destek.talep_yanitla, "TLP-0001", {"tur": "ic-not", "metin": "Not."}),
        ]
        for is_, *girdiler in yazmalar:
            hata = self.hata(403, is_, *girdiler)
            self.assertEqual(
                [hata.kod, hata.mesaj], ["salt-okur", "Muhasebe rolü bu kaydı değiştiremez. Kaydı yalnız okuyabilir."]
            )
        self.assertEqual(self.talep("TLP-0001")["durum"], "acik")

    def test_atanan_ortak_talebi_gorur_ama_baskasinin_kisisini_goremez(self):
        self.ol(SAHIP)
        self.degistir("TLP-0009", sorumlu_kodu="istoc-cozum-05")
        self.ol(ORTAK)
        talep = self.talep("TLP-0009")
        self.assertEqual([talep["sorumlu_kodu"], talep["musteri_adi"]], ["istoc-cozum-05", "Hakan Bozkurt"])
        # Kişi ve kurum başka ortağındır. Kodları ve kurumun adı yanıta girmez.
        self.assertEqual([talep["kisi_kodu"], talep["kurum_kodu"], talep["kurum_adi"]], [None, None, None])
        # Talep kendi kişisine bağlı olduğu için diğer ortak talebi görmeye devam eder.
        self.ol(DIGER_ORTAK)
        self.assertEqual(self.kodlar(), ["TLP-0009"])

    def test_musterinin_e_postasi_ortagin_adayiyla_eslesirse_talep_gorunur(self):
        self.ol(SAHIP)
        alanlar = {"konu": "Bahçe paketi", "aciklama": "Bilgi istiyorum.", "kategori": "satis-oncesi", "musteri_eposta": "ADAY07@ornek.test"}
        kod = destek.talep_ekle(self.b, {"alanlar": alanlar})["talep"]["kod"]
        self.ol(ORTAK)
        talep = self.talep(kod)
        self.assertEqual([talep["aday_kodu"], talep["musteri_adi"], talep["sorumlu_kodu"]], ["ADY-0007", "Nur Güneş", None])
        self.assertIn(kod, [t["kod"] for t in kayitlar.aday_getir(self.b, "ADY-0007")["destek_talepleri"]])
        self.ol(DIGER_ORTAK)
        self.hata(404, destek.talep_getir, kod)

    def test_baskasinin_musterisinin_adresiyle_aday_acmak_bagli_talebi_gostermez(self):
        # Diğer ortak, ilk ortağın kişisinin adresiyle bir aday açar. Aday kendisinindir.
        self.ol(DIGER_ORTAK)
        alanlar = {"ad": "Sahte Aday", "kurum_adi": "Sahte Kurum", "kaynak": "fuar", "eposta": "kisi01@ornek.test"}
        kayitlar.aday_ekle(self.b, {"alanlar": alanlar, "mukerrer_onayi": True})
        # TLP-0001 ilk ortağın kişisine bağlıdır. E-posta eşleşmesi bağın önüne geçmez.
        self.assertEqual(self.kodlar(), ["TLP-0009"])
        self.hata(404, destek.talep_getir, "TLP-0001")
        self.hata(404, destek.talep_yanitla, "TLP-0001", {"tur": "ic-not", "metin": "Deneme."})
        self.hata(404, destek.talep_guncelle, "TLP-0001", {"durum": "cozuldu", "surum": "1"})

    def test_ortak_yazdigi_adresin_kime_ait_oldugunu_ogrenemez(self):
        # kisi06@ornek.test ağ liderinin kişisidir. Helpdesk talebi o kişiye kendisi bağlar.
        alanlar = {"konu": "Deneme", "aciklama": "Deneme.", "kategori": "satis-oncesi", "musteri_eposta": "kisi06@ornek.test"}
        talep = destek.talep_ekle(self.b, {"alanlar": alanlar})["talep"]
        self.assertEqual([talep["musteri_adi"], talep["kisi_kodu"], talep["kurum_kodu"]], ["kisi06@ornek.test", None, None])
        self.ol(SAHIP)
        self.assertEqual(self.talep(talep["kod"])["musteri_adi"], "Onur Ege")

    def test_yazma_bitince_oturum_kullanicisi_degismez(self):
        destek.talep_yanitla(self.b, "TLP-0001", {"tur": "ic-not", "metin": "Deneme."})
        self.assertEqual(frappe.session.user, ORTAK)
        self.degistir("TLP-0001", oncelik="acil")
        self.assertEqual(frappe.session.user, ORTAK)
        # Hata sistem kimliği bloğunun içinde çıkar. Oturum yine ortağa döner.
        self.hata(409, destek.talep_guncelle, "TLP-0001", {"durum": "cozuldu", "surum": "eski"})
        self.assertEqual(frappe.session.user, ORTAK)
        destek.talep_yanitla(self.b, "TLP-0001", {"tur": "yanit", "metin": "Merhaba."})
        self.assertEqual(frappe.session.user, ORTAK)
        alanlar = {"konu": "Deneme", "aciklama": "Deneme.", "kategori": "satis-oncesi", "kisi_kodu": "KSI-0005"}
        destek.talep_ekle(self.b, {"alanlar": alanlar})
        self.assertEqual(frappe.session.user, ORTAK)

    def test_buyuk_harfli_adresle_gelen_talep_adayla_eslesir(self):
        aday = next(a for a in destek.Depo(self.b).adaylar if a["eposta"])
        frappe.db.set_value("CRM Lead", aday["_ad"], "email", "info@firma.ornek.test")
        frappe.set_user("Administrator")
        belge = frappe.get_doc(
            {"doctype": "HD Ticket", "subject": "Büyük harfli adres", "description": "<p>Merhaba</p>", "raised_by": "INFO@FIRMA.ORNEK.TEST"}
        ).insert()
        self.ol(ORTAK)
        self.assertEqual(self.talep(belge.sp_kod)["musteri_adi"], aday["ad"])

    def test_helpdesk_ekranindan_acilan_talep_kod_alir_ve_ortaga_gorunmez(self):
        frappe.set_user("Administrator")
        belge = frappe.get_doc(
            {"doctype": "HD Ticket", "subject": "Dışarıdan açılan talep", "description": "<p>Merhaba</p>", "raised_by": "yabanci@ornek.test"}
        ).insert()
        self.assertRegex(belge.sp_kod, r"^TLP-\d{4}$")
        self.ol(SAHIP)
        # Talep hiçbir kayda bağlı değildir. Projesi sitenin varsayılan projesidir.
        # Sitede iki proje varsa ve varsayılan proje yazılmadıysa talebi hiçbir projenin ekibi görmez.
        onceki = frappe.conf.get("sp_varsayilan_proje")
        try:
            frappe.conf.sp_varsayilan_proje = None
            if frappe.db.count("SP Proje") > 1:
                self.hata(404, destek.talep_getir, belge.sp_kod)
            frappe.conf.sp_varsayilan_proje = self.b.proje
            talep = self.talep(belge.sp_kod)
        finally:
            frappe.conf.sp_varsayilan_proje = onceki
        # Kategorisi yazılmamış talep teknik destek sayılır.
        self.assertEqual([talep["kategori"], talep["musteri_adi"], talep["durum"]], ["satis-sonrasi", "yabanci@ornek.test", "acik"])
        self.ol(ORTAK)
        self.hata(404, destek.talep_getir, belge.sp_kod)


class TestAgLideriTalepleri(EkipTesti, DestekTesti):
    """1. kural: ağ lideri ekibindeki üyelerin taleplerini de görür."""

    def test_lider_ekibinin_taleplerini_gorur_baska_ortaginkini_gormez(self):
        self.assertEqual(sorted(self.kodlar()), ORNEK_KODLAR[:8])
        self.hata(404, destek.talep_getir, "TLP-0009")
        self.assertEqual(
            [s["kod"] for s in destek.talep_getir(self.b, "TLP-0001")["sorumlular"]],
            ["istoc-cozum-05", "istoc-cozum-03"],
        )

    def test_lider_ekip_uyesine_talep_atar_ekip_disina_atayamaz(self):
        veri = self.degistir("TLP-0007", sorumlu_kodu="istoc-cozum-05")
        self.assertEqual(veri["talep"]["sorumlu_adi"], "Seda Özdemir")
        self.assertEqual(
            self.hata(400, destek.talep_guncelle, "TLP-0007", {"sorumlu_kodu": "istoc-cozum-01", "surum": veri["talep"]["surum"]}).kod,
            "sorumlu-gecersiz",
        )

    def test_ekibi_olmayan_lider_yalniz_kendi_talebini_gorur(self):
        frappe.set_user("Administrator")
        frappe.db.delete("Sales Team Member", {"agent": ORTAK})
        self.ol(LIDER)
        self.assertEqual(self.kodlar(), ["TLP-0008"])
        self.hata(404, destek.talep_getir, "TLP-0001")
        self.assertEqual(destek.talep_getir(self.b, "TLP-0008")["sorumlular"], [{"kod": "istoc-cozum-03", "ad": "Sibel Şahin"}])


class TestTalepListesi(DestekTesti):
    """2. ve 3. kural: süzgeçler, sıra, sayılar ve sıranın kimde olduğu."""

    def test_sira_bizden_bekleyen_sonra_suresi_gecen_sonra_son_hareket(self):
        # Bizden bekleyenler: 1 (süresi geçti), 3 (yaklaşıyor), 7. Sonra son yazışması yeni olan gelir.
        self.assertEqual(
            self.kodlar(), ["TLP-0001", "TLP-0003", "TLP-0007", "TLP-0002", "TLP-0004", "TLP-0005", "TLP-0006"]
        )

    def test_ozet_ve_durum_sayilari(self):
        veri = destek.talep_listesi(self.b, None, None, None, None)
        self.assertEqual(
            veri["ozet"],
            {"acik_sayisi": 5, "bana_atanan_sayisi": 4, "yanit_bekleyen_sayisi": 3, "sla_gecen_sayisi": 1},
        )
        self.assertEqual(
            [(d["kod"], d["ad"], d["sayi"]) for d in veri["durumlar"]],
            [("acik", "Açık", 3), ("yanitlandi", "Yanıtlandı", 1), ("beklemede", "Beklemede", 1), ("cozuldu", "Çözüldü", 1), ("kapali", "Kapalı", 1)],
        )
        self.ol(SAHIP)
        self.assertEqual(
            destek.talep_listesi(self.b, None, None, None, None)["ozet"],
            {"acik_sayisi": 7, "bana_atanan_sayisi": 0, "yanit_bekleyen_sayisi": 5, "sla_gecen_sayisi": 1},
        )

    def test_durum_suzgeci_durum_sayilarini_ve_ozeti_degistirmez(self):
        veri = destek.talep_listesi(self.b, "acik", None, None, None)
        self.assertEqual([t["kod"] for t in veri["talepler"]], ["TLP-0001", "TLP-0003", "TLP-0007"])
        self.assertEqual([d["sayi"] for d in veri["durumlar"]], [3, 1, 1, 1, 1])
        self.assertEqual(veri["ozet"]["acik_sayisi"], 5)
        self.assertEqual(self.kodlar(durum="kapali"), ["TLP-0006"])

    def test_kapsam_oncelik_ve_arama_suzgecleri(self):
        self.assertEqual(self.kodlar(kapsam="atanmamis"), ["TLP-0007"])
        self.assertEqual(sorted(self.kodlar(kapsam="benim")), [k for k in ORTAGIN_TALEPLERI if k != "TLP-0007"])
        self.assertEqual(sorted(self.kodlar(kapsam="hepsi")), ORTAGIN_TALEPLERI)
        self.assertEqual(self.kodlar(oncelik="yuksek"), ["TLP-0001", "TLP-0006"])
        self.assertEqual(self.kodlar(oncelik="acil"), ["TLP-0003"])
        # Arama konuda, müşteri adında ve kodda yapılır. Büyük harf Türkçe kurala göre eşlenir.
        self.assertEqual(self.kodlar(ara="STOK EKRANI"), ["TLP-0001"])
        self.assertEqual(self.kodlar(ara="DEMİRTAŞ"), ["TLP-0002", "TLP-0006"])
        self.assertEqual(self.kodlar(ara="tlp-0004"), ["TLP-0004"])
        self.assertEqual(self.kodlar(ara="olmayan metin"), [])
        # Müşterinin e-postası ve telefonu da aranır. Telefonun yazımı önemsizdir.
        self.assertEqual(self.kodlar(ara="kisi01@ORNEK"), ["TLP-0001"])
        telefon = frappe.db.get_value("Contact", {"sp_kod": self.talep("TLP-0001")["kisi_kodu"]}, "mobile_no")
        self.assertTrue(telefon)
        rakamlar = sayfalama.telefon_rakamlari(telefon)
        for yazim in (telefon, rakamlar, f"0{rakamlar}", f"90{rakamlar}", f"0 ({rakamlar[:3]}) {rakamlar[3:6]} {rakamlar[6:]}"):
            self.assertIn("TLP-0001", self.kodlar(ara=yazim), yazim)
        self.assertNotIn("telefon", " ".join(destek.talep_listesi(self.b, None, None, None, rakamlar)["talepler"][0]))
        # Durum sayıları diğer süzgeçlerden sonra hesaplanır.
        veri = destek.talep_listesi(self.b, None, "atanmamis", None, None)
        self.assertEqual([d["sayi"] for d in veri["durumlar"]], [1, 0, 0, 0, 0])
        self.ol(SAHIP)
        self.assertEqual(self.kodlar(kapsam="benim"), [])
        self.assertEqual(self.kodlar(ara="ŞANTİYE"), ["TLP-0009"])

    def test_taninmayan_suzgec_400_doner(self):
        self.assertEqual(self.hata(400, destek.talep_listesi, "olmayan", None, None, None).kod, "durum-gecersiz")
        self.assertEqual(self.hata(400, destek.talep_listesi, None, "olmayan", None, None).kod, "kapsam-gecersiz")
        self.assertEqual(self.hata(400, destek.talep_listesi, None, None, "olmayan", None).kod, "oncelik-gecersiz")

    def test_siranin_kimde_oldugu_durumdan_bulunur(self):
        bekleyenler = {t["kod"]: (t["bekleyen"], t["acik"]) for t in destek.talep_listesi(self.b, None, None, None, None)["talepler"]}
        self.assertEqual(bekleyenler["TLP-0001"], ("biz", True))
        self.assertEqual(bekleyenler["TLP-0007"], ("biz", True))
        self.assertEqual(bekleyenler["TLP-0002"], ("musteri", True))
        self.assertEqual(bekleyenler["TLP-0004"], ("musteri", True))
        self.assertEqual(bekleyenler["TLP-0005"], ("yok", False))
        self.assertEqual(bekleyenler["TLP-0006"], ("yok", False))

    def test_yanit_sirayi_musteriye_musterinin_mesaji_bize_verir(self):
        veri = destek.talep_yanitla(self.b, "TLP-0001", {"tur": "yanit", "metin": "İnceliyoruz."})
        self.assertEqual([veri["talep"]["durum"], veri["talep"]["bekleyen"]], ["yanitlandi", "musteri"])
        # Müşteri yeniden yazınca Helpdesk talebi açar. Sıra yeniden bizdedir.
        frappe.set_user("Administrator")
        frappe.get_doc(
            {
                "doctype": "Communication",
                "communication_type": "Communication",
                "communication_medium": "Email",
                "sent_or_received": "Received",
                "sender": "kisi01@ornek.test",
                "sender_full_name": "Selin Akın",
                "subject": "Re: Stok ekranı açılmıyor",
                "content": "<p>Hâlâ açılmıyor.</p><script>kotu()</script><img src=x onerror=kotu()>",
                "reference_doctype": "HD Ticket",
                "reference_name": talep_adi("TLP-0001"),
                "status": "Linked",
            }
        ).insert()
        self.ol(ORTAK)
        ayrinti = destek.talep_getir(self.b, "TLP-0001")
        self.assertEqual([ayrinti["talep"]["durum"], ayrinti["talep"]["bekleyen"]], ["acik", "biz"])
        son = ayrinti["akis"][-1]
        # Müşterinin HTML mesajı düz metne çevrilir. Betik ve etiket yanıta girmez.
        self.assertEqual([son["tur"], son["yazan_adi"], son["siz"], son["metin"]], ["musteri", "Selin Akın", False, "Hâlâ açılmıyor."])


class TestCozumSuresi(DestekTesti):
    """4. kural: çözüm süresinin durumu ve cümlesi."""

    def test_sure_sinirlari(self):
        hesap = destek.sla_hesapla
        # Süre tam dolduğu anda geçmiş sayılmaz. Bir saniye sonra geçmiştir.
        self.assertEqual(hesap("acik", an("2026-11-18 06:00:00"), 240, an("2026-11-18 10:00:00"))[0], "yaklasiyor")
        self.assertEqual(hesap("acik", an("2026-11-18 06:00:00"), 240, an("2026-11-18 10:00:01"))[:2], ("gecti", "Çözüm süresi geçti."))
        # 8 saatlik sürede sınır 2 saattir. Tam 2 saat kaldıysa süre yaklaşmış sayılmaz.
        self.assertEqual(hesap("acik", an("2026-11-18 08:00:00"), 480, an("2026-11-18 14:00:00"))[0], "zamaninda")
        self.assertEqual(hesap("acik", an("2026-11-18 08:00:00"), 480, an("2026-11-18 14:00:01"))[0], "yaklasiyor")
        # 72 saatlik sürede sınır sürenin beşte biridir: 864 dakika.
        self.assertEqual(hesap("beklemede", an("2026-11-16 00:24:00"), 4320, an("2026-11-18 10:00:00"))[0], "zamaninda")
        self.assertEqual(hesap("beklemede", an("2026-11-16 00:24:00"), 4320, an("2026-11-18 10:01:00"))[0], "yaklasiyor")

    def test_cozulen_kapanan_ve_kuralsiz_talepte_sure_yoktur(self):
        acilis, simdi = an("2026-11-10 09:00:00"), an("2026-11-18 10:00:00")
        self.assertEqual(destek.sla_hesapla("cozuldu", acilis, 480, simdi)[:2], ("yok", "Bu talep çözüldü."))
        self.assertEqual(destek.sla_hesapla("kapali", acilis, 480, simdi)[:2], ("yok", "Bu talep kapandı."))
        self.assertEqual(
            destek.sla_hesapla("acik", acilis, None, simdi), ("yok", "Bu talep için çözüm süresi tanımlı değil.", None)
        )

    def test_cumle_gunu_saati_ve_eki_yazar(self):
        cumle = destek.sla_hesapla("acik", an("2026-11-18 14:00:00"), 1440, an("2026-11-18 15:00:00"))[1]
        self.assertEqual(cumle, "Çözüm süresi 19 Kasım 2026 Perşembe günü saat 14:00’te doluyor.")
        ekler = {"09:30": "da", "08:00": "de", "10:00": "da", "16:40": "ta", "23:06": "da", "00:00": "da", "13:00": "te", "07:15": "te"}
        for saat, ek in ekler.items():
            self.assertEqual(destek.saat_eki(an(f"2026-11-18 {saat}:00")), ek, saat)

    def test_ornek_taleplerin_sure_durumu(self):
        self.ol(SAHIP)
        talepler = {t["kod"]: t for t in destek.talep_listesi(self.b, None, None, None, None)["talepler"]}
        self.assertEqual(
            {kod: t["sla_durumu"] for kod, t in talepler.items()},
            {
                "TLP-0001": "gecti",
                "TLP-0002": "zamaninda",
                "TLP-0003": "yaklasiyor",
                "TLP-0004": "zamaninda",
                "TLP-0005": "yok",
                "TLP-0006": "yok",
                "TLP-0007": "zamaninda",
                "TLP-0008": "yaklasiyor",
                "TLP-0009": "zamaninda",
            },
        )
        self.assertEqual(talepler["TLP-0003"]["sla_cumlesi"], "Çözüm süresi 18 Kasım 2026 Çarşamba günü saat 11:30’da doluyor.")
        self.assertEqual(talepler["TLP-0002"]["sla_cumlesi"], "Çözüm süresi 19 Kasım 2026 Perşembe günü saat 08:00’de doluyor.")
        self.assertEqual(talepler["TLP-0005"]["sla_cumlesi"], "Bu talep çözüldü.")

    def sure_kurali_yaz(self, tradehub: bool, etkin: int) -> None:
        frappe.set_user("Administrator")
        if tradehub:
            frappe.get_doc(
                {"doctype": "Helpdesk SLA Policy", "priority": "Medium", "is_active": etkin, "first_response_minutes": 30, "resolution_minutes": 60}
            ).insert()
        else:
            # Projenin kendi kuralı. Örnek kullanıcılar `istoc` projesindedir.
            frappe.get_doc(
                {"doctype": "SP Destek SLA", "proje": "istoc", "oncelik": "orta", "etkin": etkin, "cozum_dakika": 60}
            ).insert()
        self.ol(ORTAK)

    def kural_deposunu_dene(self, tradehub: bool) -> None:
        with patch.object(destek, "tablo_var", return_value=tradehub):
            # Kural yokken hazır süre geçerlidir: orta öncelik 1440 dakika.
            self.assertEqual(destek.sla_dakikalari("istoc"), {"acil": 240, "yuksek": 480, "orta": 1440, "dusuk": 4320})
            frappe.db.savepoint("sure_kurali")
            self.sure_kurali_yaz(tradehub, etkin=1)
            self.assertEqual(destek.sla_dakikalari("istoc")["orta"], 60)
            # TLP-0007 saat 09:00'da açıldı. 60 dakikalık süre tam 10:00'da dolar.
            self.assertEqual(self.talep("TLP-0007")["sla_durumu"], "yaklasiyor")
            self.assertEqual(self.talep("TLP-0001")["sla_durumu"], "gecti")
            frappe.db.rollback(save_point="sure_kurali")
            # Kapatılan kuralın önceliğinde süre yoktur.
            self.sure_kurali_yaz(tradehub, etkin=0)
            talep = self.talep("TLP-0007")
            self.assertEqual([talep["sla_durumu"], talep["sla_cumlesi"]], ["yok", "Bu talep için çözüm süresi tanımlı değil."])

    def test_sure_kurali_bu_uygulamanin_tablosundan_okunur(self):
        self.kural_deposunu_dene(tradehub=False)

    def test_sure_kurali_tradehub_tablosundan_okunur(self):
        if not frappe.db.exists("DocType", "Helpdesk SLA Policy"):
            self.skipTest("tradehub_core kurulu değil.")
        self.kural_deposunu_dene(tradehub=True)

    def test_simdi_ayardan_okunur(self):
        self.assertEqual(depo.simdi(), an(SIMDI))
        with patch.dict(frappe.conf, {"sp_simdi": None, "sp_bugun": "2026-11-18"}):
            gercek = frappe.utils.now_datetime()
            simdi = depo.simdi()
            self.assertEqual(simdi.date().isoformat(), "2026-11-18")
            self.assertLess(abs(simdi.hour * 60 + simdi.minute - gercek.hour * 60 - gercek.minute), 2)
        with patch.dict(frappe.conf, {"sp_simdi": "2026-11-20 08:15:00", "sp_bugun": None}):
            self.assertEqual(depo.bugun(), "2026-11-20")


class TestTalepGuncelleme(DestekTesti):
    """5. kural: durum geçişleri, öncelik, sorumlu ve sürüm."""

    def test_gecis_tablosu(self):
        for durum, kod in DURUM_ORNEKLERI.items():
            ayrinti = destek.talep_getir(self.b, kod)
            self.assertEqual(ayrinti["talep"]["durum"], durum)
            self.assertEqual(ayrinti["sonraki_durumlar"], GECISLER[durum], durum)
            for hedef in ("acik", "yanitlandi", "beklemede", "cozuldu", "kapali"):
                frappe.db.savepoint("gecis")
                istek = {"durum": hedef, "surum": ayrinti["talep"]["surum"]}
                if hedef in GECISLER[durum] or hedef == durum:
                    self.assertEqual(destek.talep_guncelle(self.b, kod, istek)["talep"]["durum"], hedef, f"{durum} -> {hedef}")
                else:
                    self.assertEqual(self.hata(409, destek.talep_guncelle, kod, istek).kod, "gecis-yok", f"{durum} -> {hedef}")
                    self.assertEqual(self.talep(kod)["durum"], durum)
                frappe.db.rollback(save_point="gecis")

    def test_cozulen_talep_cozum_zamanini_alir_ve_kayda_olay_yazilir(self):
        veri = self.degistir("TLP-0001", durum="cozuldu")
        self.assertEqual([veri["talep"]["durum"], veri["talep"]["acik"], veri["talep"]["sla_durumu"]], ["cozuldu", False, "yok"])
        self.assertEqual(veri["akis"][-1]["metin"], "Seda Özdemir durumu “Çözüldü” yaptı.")
        self.assertEqual([veri["akis"][-1]["tur"], veri["akis"][-1]["siz"]], ["olay", True])
        self.assertIsNotNone(frappe.db.get_value("HD Ticket", talep_adi("TLP-0001"), "resolution_date"))
        self.assertEqual(destek.rapor(self.b)["cozulen_sayisi"], 3)
        # Talep KSI-0001 kişisine bağlıdır. Kişinin geçmişine olay yazılır.
        olay = kayitlar.kisi_getir(self.b, "KSI-0001")["hareketler"][0]
        self.assertEqual(
            [olay["tur"], olay["cumle"], olay["ozet"]],
            ["destek", "Destek talebini çözdünüz.", "Stok ekranı açılmıyor"],
        )
        # Çözülen talep yeniden açılınca çözüm zamanı silinir.
        veri = self.degistir("TLP-0001", durum="acik")
        self.assertEqual([veri["talep"]["durum"], veri["talep"]["bekleyen"]], ["acik", "biz"])
        self.assertIsNone(frappe.db.get_value("HD Ticket", talep_adi("TLP-0001"), "resolution_date"))

    def test_eski_surum_409_doner_ve_talep_degismez(self):
        self.assertEqual(self.hata(409, destek.talep_guncelle, "TLP-0001", {"durum": "cozuldu", "surum": "eski"}).kod, "surum-eski")
        self.assertEqual(self.hata(409, destek.talep_guncelle, "TLP-0001", {"oncelik": "acil"}).kod, "surum-eski")
        self.assertEqual([self.talep("TLP-0001")["durum"], self.talep("TLP-0001")["oncelik"]], ["acik", "yuksek"])

    def test_oncelik_degisir_ve_sure_yeniden_hesaplanir(self):
        once = self.talep("TLP-0007")
        veri = self.degistir("TLP-0007", oncelik="acil")
        self.assertEqual([veri["talep"]["oncelik"], veri["talep"]["oncelik_adi"]], ["acil", "Acil"])
        self.assertNotEqual(veri["talep"]["surum"], once["surum"])
        # Açılış 09:00, acil süre 240 dakika. Süre 13:00'te dolar.
        self.assertEqual(veri["talep"]["sla_cumlesi"], "Çözüm süresi 18 Kasım 2026 Çarşamba günü saat 13:00’te doluyor.")
        self.assertEqual(veri["akis"][-1]["metin"], "Seda Özdemir önceliği “Acil” yaptı.")

    def test_eksik_ve_gecersiz_istek_400_doner(self):
        surum = self.surum("TLP-0001")
        self.assertEqual(self.hata(400, destek.talep_guncelle, "TLP-0001", {"surum": surum}).kod, "alan-eksik")
        self.assertEqual(self.hata(400, destek.talep_guncelle, "TLP-0001", {"durum": "bitti", "surum": surum}).kod, "durum-gecersiz")
        self.assertEqual(self.hata(400, destek.talep_guncelle, "TLP-0001", {"oncelik": 3, "surum": surum}).kod, "oncelik-gecersiz")

    def test_ortak_sorumluyu_degistiremez(self):
        ayrinti = destek.talep_getir(self.b, "TLP-0007")
        self.assertEqual(ayrinti["sorumlular"], [])
        istek = {"sorumlu_kodu": "istoc-cozum-05", "surum": ayrinti["talep"]["surum"]}
        self.assertEqual(self.hata(403, destek.talep_guncelle, "TLP-0007", istek).kod, "yetki-yok")
        istek = {"sorumlu_kodu": None, "surum": self.surum("TLP-0001")}
        self.assertEqual(self.hata(403, destek.talep_guncelle, "TLP-0001", istek).kod, "yetki-yok")
        self.assertEqual(self.talep("TLP-0001")["sorumlu_kodu"], "istoc-cozum-05")

    def test_sahip_sorumluyu_atar_degistirir_ve_kaldirir(self):
        self.ol(SAHIP)
        kodlar = [s["kod"] for s in destek.talep_getir(self.b, "TLP-0007")["sorumlular"]]
        # Sorumlunun kodu ortağın kodudur. Yönetim ekibinde `personel:` önekiyle e-posta adresidir.
        for kod in ("istoc-cozum-01", "istoc-cozum-03", "istoc-cozum-05", f"personel:{SAHIP}", f"personel:{OPERASYON}"):
            self.assertIn(kod, kodlar)
        # Muhasebe ve hesabı kapalı kullanıcı listede olmaz.
        self.assertNotIn(f"personel:{MUHASEBE}", kodlar)
        self.assertNotIn("istoc-cozum-02", kodlar)
        once = self.surum("TLP-0007")
        veri = self.degistir("TLP-0007", sorumlu_kodu="istoc-cozum-01")
        self.assertEqual([veri["talep"]["sorumlu_kodu"], veri["talep"]["sorumlu_adi"]], ["istoc-cozum-01", "Zeynep Doğan"])
        self.assertNotEqual(veri["talep"]["surum"], once)
        self.assertEqual([veri["akis"][-1]["tur"], veri["akis"][-1]["metin"]], ["olay", "Murat Bey talebi Zeynep Doğan adlı kişiye atadı."])
        # Talebin tek sorumlusu olur. Yeni atama eskisini kaldırır.
        veri = self.degistir("TLP-0007", sorumlu_kodu=f"personel:{SAHIP}")
        self.assertEqual(veri["talep"]["sorumlu_kodu"], f"personel:{SAHIP}")
        self.assertEqual(self.kodlar(kapsam="benim"), ["TLP-0007"])
        self.assertEqual(frappe.db.get_value("HD Ticket", talep_adi("TLP-0007"), "_assign"), f'["{SAHIP}"]')
        veri = self.degistir("TLP-0007", sorumlu_kodu=None)
        self.assertEqual([veri["talep"]["sorumlu_kodu"], veri["akis"][-1]["metin"]], [None, "Murat Bey talebin sorumlusunu kaldırdı."])
        self.assertIn("TLP-0007", self.kodlar(kapsam="atanmamis"))
        # Atama e-posta kuyruğuna bildirim koymaz.
        self.assertEqual(self.kuyruk("TLP-0007"), [])

    def test_listede_olmayan_sorumlu_400_doner(self):
        self.ol(SAHIP)
        for kod in ("olmayan-kod", MUHASEBE, f"personel:{MUHASEBE}", "istoc-cozum-02", SAHIP, 7):
            istek = {"sorumlu_kodu": kod, "surum": self.surum("TLP-0007")}
            self.assertEqual(self.hata(400, destek.talep_guncelle, "TLP-0007", istek).kod, "sorumlu-gecersiz")
        self.assertIsNone(self.talep("TLP-0007")["sorumlu_kodu"])

    def test_adi_listede_olmayan_helpdesk_durumu_turunden_eslenir(self):
        frappe.set_user("Administrator")
        frappe.get_doc(
            {"doctype": "HD Ticket Status", "label_agent": "Tedarikçi bekleniyor", "category": "Paused", "enabled": 1, "color": "Gray"}
        ).insert()
        destek.durumu_yaz(talep_adi("TLP-0001"), "Tedarikçi bekleniyor")
        self.ol(ORTAK)
        ayrinti = destek.talep_getir(self.b, "TLP-0001")
        self.assertEqual([ayrinti["talep"]["durum"], ayrinti["talep"]["bekleyen"]], ["beklemede", "musteri"])
        self.assertEqual(ayrinti["sonraki_durumlar"], ["acik", "cozuldu"])


class TestTalepYaniti(EpostaTesti, DestekTesti):
    """6. kural: yanıt, iç not ve yazışma akışı."""

    def test_yanit_tek_e_postayi_kuyruga_alir_ve_talep_yanitlandi_olur(self):
        veri = destek.talep_yanitla(self.b, "TLP-0001", {"tur": "yanit", "metin": "Merhaba,\nSorunu inceliyoruz."})
        self.assertEqual([veri["talep"]["durum"], veri["talep"]["durum_adi"], veri["talep"]["bekleyen"]], ["yanitlandi", "Yanıtlandı", "musteri"])
        # Yanıttan sonra akışa kuyruk olayı yazılır. Olayı sistem yazar.
        son, olay = veri["akis"][-2:]
        self.assertEqual([olay["tur"], olay["yazan_adi"], olay["siz"], olay["metin"]], ["olay", "Sistem", False, "Yanıt e-posta kuyruğuna alındı."])
        self.assertEqual([son["tur"], son["yazan_adi"], son["siz"], son["metin"], son["ekler"]], ["yanit", "Seda Özdemir", True, "Merhaba,\nSorunu inceliyoruz.", []])
        self.assertEqual(veri["talep"]["son_hareket_zamani"], son["zaman"])
        frappe.set_user("Administrator")
        ad = talep_adi("TLP-0001")
        kuyruklar = self.kuyruk("TLP-0001")
        self.assertEqual(len(kuyruklar), 1)
        kuyruk = kuyruklar[0]
        # E-posta kuyruktadır. Gerçek e-posta gönderilmez.
        self.assertEqual([kuyruk.status, kuyruk.email_account, kuyruk.sender], ["Not Sent", "Mailgun", "Segika <satis@ornek.test>"])
        self.assertIn("Reply-To: seda.ozdemir.istoc@localhost.test", kuyruk.message)
        self.assertEqual(frappe.get_all("Email Queue Recipient", filters={"parent": kuyruk.name}, pluck="recipient"), ["kisi01@ornek.test"])
        gonderimler = frappe.get_all(
            "SP Eposta Gonderimi",
            filters={"belge_turu": "HD Ticket", "belge_adi": ad},
            fields=["tur", "durum", "konu", "kuyruk_kaydi", "iletisim_kaydi", "alici_adresi", "duz_metin", "mesaj_kimligi"],
        )
        self.assertEqual(len(gonderimler), 1)
        gonderim = gonderimler[0]
        self.assertEqual(
            [gonderim.tur, gonderim.durum, gonderim.konu, gonderim.kuyruk_kaydi, gonderim.alici_adresi],
            ["destek", "kuyrukta", "Re: Stok ekranı açılmıyor (TLP-0001)", kuyruk.name, "kisi01@ornek.test"],
        )
        self.assertEqual(gonderim.duz_metin, "Sayın Selin Akın,\n\nMerhaba,\nSorunu inceliyoruz.\n\nSeda Özdemir\nSatış danışmanı\n(0555) 000 00 00\nSegika\n")
        yanitlar = frappe.get_all(
            "Communication",
            filters={"reference_doctype": "HD Ticket", "reference_name": ad, "sent_or_received": "Sent"},
            fields=["name", "subject", "user", "recipients", "sender", "content", "message_id"],
        )
        self.assertEqual(len(yanitlar), 1)
        yanit = yanitlar[0]
        self.assertEqual(
            [yanit.name, yanit.subject, yanit.user, yanit.recipients, yanit.sender],
            [kuyruk.communication, "Re: Stok ekranı açılmıyor (TLP-0001)", ORTAK, "kisi01@ornek.test", "satis@ornek.test"],
        )
        self.assertEqual([yanit.name, yanit.message_id], [gonderim.iletisim_kaydi, gonderim.mesaj_kimligi])
        # Helpdesk ilk yanıt zamanını yazar.
        self.assertIsNotNone(frappe.db.get_value("HD Ticket", ad, "first_responded_on"))
        self.assertEqual(frappe.db.get_value("HD Ticket", ad, "status"), "Replied")

    def test_kapali_talebe_yanit_yazilmaz_ic_not_yazilir(self):
        hata = self.hata(409, destek.talep_yanitla, "TLP-0006", {"tur": "yanit", "metin": "Merhaba."})
        self.assertEqual([hata.kod, hata.mesaj], ["talep-kapali", "Kapalı talebe yanıt yazılmaz. Önce talebi yeniden açın."])
        # Kapalı talebe iç not yazılır. Bu yüzden form kapalı talepte de açıktır.
        self.assertTrue(destek.talep_getir(self.b, "TLP-0006")["yanitlanabilir"])
        veri = destek.talep_yanitla(self.b, "TLP-0006", {"tur": "ic-not", "metin": "Müşteri telefonla teşekkür etti."})
        self.assertEqual(veri["talep"]["durum"], "kapali")
        son = veri["akis"][-1]
        self.assertEqual([son["tur"], son["siz"], son["yazan_adi"], son["metin"]], ["ic-not", True, "Seda Özdemir", "Müşteri telefonla teşekkür etti."])
        self.assertEqual(self.kuyruk("TLP-0006"), [])
        # İç not Helpdesk'in iç not kaydıdır. Müşteriye mesaj olarak yazılmaz.
        self.assertEqual(
            frappe.db.count("Comment", {"reference_doctype": "HD Ticket", "reference_name": talep_adi("TLP-0006"), "comment_type": "Comment"}), 1
        )

    def test_musterinin_adresi_yoksa_yanit_409_doner(self):
        frappe.db.set_value("HD Ticket", talep_adi("TLP-0001"), "raised_by", "Administrator", update_modified=False)
        self.assertIsNone(self.talep("TLP-0001")["musteri_eposta"])
        self.assertEqual(self.hata(409, destek.talep_yanitla, "TLP-0001", {"tur": "yanit", "metin": "Merhaba."}).kod, "eposta-yok")
        self.assertEqual(self.kuyruk("TLP-0001"), [])

    def test_e_posta_ayarlari_eksikse_yanit_409_doner(self):
        self.ayar_yaz(gonderim_yolu="frappe-hesabi", eposta_hesabi="Olmayan Hesap")
        self.assertEqual(self.hata(409, destek.talep_yanitla, "TLP-0001", {"tur": "yanit", "metin": "Merhaba."}).kod, "eposta-hazir-degil")
        self.ayar_yaz(gonderim_yolu="mailgun-api")
        self.assertEqual(self.hata(409, destek.talep_yanitla, "TLP-0001", {"tur": "yanit", "metin": "Merhaba."}).kod, "eposta-hazir-degil")
        self.assertEqual(self.talep("TLP-0001")["durum"], "acik")
        self.assertEqual(frappe.db.count("SP Eposta Gonderimi", {"belge_turu": "HD Ticket"}), 0)
        # İç not e-posta ayarı istemez.
        self.assertEqual(destek.talep_yanitla(self.b, "TLP-0001", {"tur": "ic-not", "metin": "Not."})["akis"][-1]["tur"], "ic-not")

    def test_mailgun_api_yolunda_yanit_kuyruga_degil_arka_plan_isine_gider(self):
        self.ayar_yaz(gonderim_yolu="mailgun-api", api_anahtari="key-deneme-anahtari")
        veri = destek.talep_yanitla(self.b, "TLP-0001", {"tur": "yanit", "metin": "Merhaba."})
        self.assertEqual(veri["talep"]["durum"], "yanitlandi")
        self.assertEqual(self.kuyruk("TLP-0001"), [])
        gonderim = frappe.get_all(
            "SP Eposta Gonderimi", filters={"belge_turu": "HD Ticket"}, fields=["gonderim_yolu", "durum", "html"]
        )[0]
        self.assertEqual([gonderim.gonderim_yolu, gonderim.durum], ["mailgun-api", "kuyrukta"])
        self.assertIn("<p>Merhaba.</p>", gonderim.html)

    def test_alici_e_posta_almak_istemiyorsa_yanit_409_doner(self):
        frappe.set_user("Administrator")
        frappe.get_doc({"doctype": "Email Unsubscribe", "email": "kisi01@ornek.test", "global_unsubscribe": 1}).insert()
        self.ol(ORTAK)
        hata = self.hata(409, destek.talep_yanitla, "TLP-0001", {"tur": "yanit", "metin": "Merhaba."})
        # Yönlendirici bu hatada yazılanları geri alır. Yanıt gönderilmiş gibi kalmaz.
        self.assertEqual([hata.kod, hata.mesaj], ["eposta-gonderilmedi", "Alıcı e-posta almak istemiyor. E-posta gönderilmedi."])
        self.assertEqual(self.kuyruk("TLP-0001"), [])

    def test_uzun_konulu_talebe_yanit_yazilir(self):
        uzun = "Çok uzun konu " * 10
        alanlar = {"konu": uzun[:140], "aciklama": "Deneme.", "kategori": "satis-oncesi", "kisi_kodu": "KSI-0005"}
        kod = destek.talep_ekle(self.b, {"alanlar": alanlar})["talep"]["kod"]
        self.assertEqual(destek.talep_yanitla(self.b, kod, {"tur": "yanit", "metin": "Merhaba."})["talep"]["durum"], "yanitlandi")
        konu = frappe.get_all("SP Eposta Gonderimi", filters={"belge_adi": talep_adi(kod), "belge_turu": "HD Ticket"}, pluck="konu")[0]
        self.assertLessEqual(len(konu), 140)
        self.assertTrue(konu.startswith("Re: Çok uzun konu") and konu.endswith(f"({kod})"), konu)

    def test_etiket_olmayan_acili_parantez_metinde_kalir(self):
        self.assertEqual(destek.metni_temizle("Adresim <ali@firma.test> oldu. 3 < 5 ve 7 > 2."), "Adresim <ali@firma.test> oldu. 3 < 5 ve 7 > 2.")
        self.assertEqual(destek.metni_temizle("<p>Bir</p><br/><a href='x'>iki</a><!-- gizli --><my-tag>üç</my-tag>"), "Birikiüç")
        self.assertEqual(destek.html_duz_metin("<p>Bir</p><div>iki &amp; üç</div>&lt;script&gt;x()&lt;/script&gt;"), "Bir\niki & üç")

    def test_html_temizlenir_ve_kacislanir(self):
        ham = "<b>Merhaba</b><script>alert(1)</script>\n<img src=x onerror=alert(2)>Sorun 3 < 5 iken çözüldü."
        temiz = "Merhaba\nSorun 3 < 5 iken çözüldü."
        veri = destek.talep_yanitla(self.b, "TLP-0001", {"tur": "yanit", "metin": ham})
        self.assertEqual([veri["akis"][-2]["tur"], veri["akis"][-2]["metin"]], ["yanit", temiz])
        veri = destek.talep_yanitla(self.b, "TLP-0001", {"tur": "ic-not", "metin": ham})
        self.assertEqual([veri["akis"][-1]["tur"], veri["akis"][-1]["metin"]], ["ic-not", temiz])
        frappe.set_user("Administrator")
        ad = talep_adi("TLP-0001")
        yanit = frappe.get_all(
            "Communication", filters={"reference_name": ad, "reference_doctype": "HD Ticket", "sent_or_received": "Sent"}, pluck="content"
        )[0]
        notu = frappe.get_all("Comment", filters={"reference_name": ad, "reference_doctype": "HD Ticket", "comment_type": "Comment"}, pluck="content")[0]
        gonderim = frappe.get_all("SP Eposta Gonderimi", filters={"belge_adi": ad, "belge_turu": "HD Ticket"}, pluck="html")[0]
        for saklanan in (yanit, notu, gonderim):
            for yasak in ("<script", "<b>", "<img", "alert(1)", "onerror"):
                self.assertNotIn(yasak, saklanan)
            self.assertIn("3 &lt; 5", saklanan)

    def test_bos_metin_ve_taninmayan_tur_400_doner(self):
        beklenen = [
            ({"tur": "yanit", "metin": "  "}, "metin-bos", "Metni yazın."),
            ({"tur": "yanit"}, "metin-bos", "Metni yazın."),
            ({"tur": "sms", "metin": "Merhaba."}, "tur-gecersiz", "Tür yanit ya da ic-not olmalı."),
            ({"metin": "Merhaba."}, "tur-gecersiz", "Tür yanit ya da ic-not olmalı."),
            ({"tur": "yanit", "metin": "<p></p>"}, "metin-bos", "Metni yazın."),
            ({"tur": "yanit", "metin": "a" * 5001}, "metin-uzun", "Metin en çok 5000 karakter olabilir."),
            (None, "tur-gecersiz", "Tür yanit ya da ic-not olmalı."),
        ]
        for govde, kod, mesaj in beklenen:
            hata = self.hata(400, destek.talep_yanitla, "TLP-0001", govde)
            self.assertEqual([hata.kod, hata.mesaj], [kod, mesaj], str(govde)[:40])
        self.assertEqual(self.kuyruk("TLP-0001"), [])

    def test_akis_dort_tur_satiri_eskiden_yeniye_birlestirir(self):
        destek.talep_yanitla(self.b, "TLP-0002", {"tur": "ic-not", "metin": "Teklifi yarın göndereceğim."})
        veri = self.degistir("TLP-0002", durum="beklemede")
        akis = veri["akis"]
        self.assertEqual([s["tur"] for s in akis], ["musteri", "yanit", "ic-not", "olay"])
        self.assertEqual([s["zaman"] for s in akis], sorted(s["zaman"] for s in akis))
        self.assertEqual([akis[0]["yazan_adi"], akis[0]["siz"], akis[0]["zaman"]], ["Kerem Demirtaş", False, "2026-11-18T08:00:00+03:00"])
        self.assertEqual(akis[0]["metin"], "Merhaba,\nBaşlangıç paketinin yıllık fiyatını öğrenebilir miyim?")
        self.assertEqual(veri["aciklama"], akis[0]["metin"])
        self.assertEqual([akis[1]["yazan_adi"], akis[1]["siz"], akis[1]["zaman"]], ["Seda Özdemir", True, "2026-11-18T08:30:00+03:00"])
        self.assertEqual(akis[3]["metin"], "Seda Özdemir durumu “Beklemede” yaptı.")
        self.assertEqual(set(akis[0]), {"kod", "tur", "yazan_adi", "siz", "zaman", "metin", "ekler", "gonderim"})
        # Başka kullanıcı aynı satırları "siz" olmadan görür.
        self.ol(SAHIP)
        self.assertEqual([s["siz"] for s in destek.talep_getir(self.b, "TLP-0002")["akis"]], [False, False, False, False])

    def test_akis_ek_dosyalarin_adini_tasir(self):
        frappe.set_user("Administrator")
        ad = talep_adi("TLP-0002")
        mesaj = frappe.get_all(
            "Communication", filters={"reference_doctype": "HD Ticket", "reference_name": ad, "sent_or_received": "Received"}, pluck="name"
        )[0]
        dosya = frappe.new_doc("File")
        dosya.update({"file_name": "ekran-goruntusu.png", "attached_to_doctype": "Communication", "attached_to_name": mesaj, "is_private": 1})
        dosya.name = "sp-destek-testi-dosya"
        # Test verisi: yalnız dosyanın satırı yazılır. Diske dosya yazılmaz.
        dosya.db_insert()
        self.ol(ORTAK)
        akis = destek.talep_getir(self.b, "TLP-0002")["akis"]
        self.assertEqual([s["ekler"] for s in akis], [["ekran-goruntusu.png"], []])

    def test_tradehub_sure_uyarisi_akista_olay_olur(self):
        frappe.set_user("Administrator")
        frappe.get_doc(
            {"doctype": "HD Ticket Comment", "reference_ticket": talep_adi("TLP-0001"), "commented_by": "Administrator", "content": "[SLA-RESOLUTION-BREACH] Bu talep çözüm süresini aştı."}
        ).insert()
        self.ol(ORTAK)
        son = destek.talep_getir(self.b, "TLP-0001")["akis"][-1]
        self.assertEqual([son["tur"], son["metin"], son["siz"]], ["olay", "Bu talep çözüm süresini aştı.", False])


class TestTalepAcma(DestekTesti):
    """7. kural: talep açma ve form şemaları."""

    ALANLAR = {
        "konu": "Fatura ekranı <b>yavaş</b>",
        "aciklama": "Merhaba,\n<script>alert(1)</script>Fatura ekranı çok yavaş açılıyor.",
        "kategori": "satis-sonrasi",
        "kisi_kodu": "KSI-0005",
    }

    def test_ortak_musteri_adina_talep_acar_ve_sorumlusu_olur(self):
        kuyruk_once = frappe.db.count("Email Queue")
        veri = destek.talep_ekle(self.b, {"alanlar": self.ALANLAR})
        talep = veri["talep"]
        self.assertRegex(talep["kod"], r"^TLP-\d{4}$")
        self.assertNotIn(talep["kod"], ORNEK_KODLAR)
        self.assertEqual(
            [talep["konu"], talep["durum"], talep["oncelik"], talep["kategori"], talep["kategori_adi"], talep["bekleyen"]],
            ["Fatura ekranı yavaş", "acik", "orta", "satis-sonrasi", "Satış sonrası destek", "biz"],
        )
        # Müşteri seçilen kişidir. Kurum kişinin kurumundan bulunur.
        self.assertEqual(
            [talep["musteri_adi"], talep["musteri_eposta"], talep["kisi_kodu"], talep["kurum_kodu"], talep["kurum_adi"]],
            ["Zeynep Kara", "kisi05@ornek.test", "KSI-0005", "KRM-0001", "Akın Mobilya"],
        )
        self.assertEqual([talep["sorumlu_kodu"], talep["sorumlu_adi"]], ["istoc-cozum-05", "Seda Özdemir"])
        self.assertEqual(veri["aciklama"], "Merhaba,\nFatura ekranı çok yavaş açılıyor.")
        # Akış müşterinin ilk mesajıyla başlar. Talep açılınca akışa olay satırı yazılmaz.
        self.assertEqual([(s["tur"], s["yazan_adi"], s["siz"]) for s in veri["akis"]], [("musteri", "Zeynep Kara", False)])
        self.assertEqual(veri["akis"][0]["metin"], veri["aciklama"])
        self.assertEqual([veri["sonraki_durumlar"], veri["yanitlanabilir"], veri["sorumlular"]], [["beklemede", "cozuldu"], True, []])
        # Helpdesk kaydında müşteri, talebi açan kullanıcı değil seçilen kişidir.
        kayit = frappe.db.get_value("HD Ticket", talep_adi(talep["kod"]), ["raised_by", "contact", "description", "sp_kategori"], as_dict=True)
        self.assertEqual([kayit.raised_by, kayit.sp_kategori], ["kisi05@ornek.test", "satis-sonrasi"])
        self.assertEqual(kayit.contact, frappe.db.get_value("Contact", {"sp_kod": "KSI-0005"}, "name"))
        self.assertNotIn("<script", kayit.description)
        # Talep açılınca müşteriye e-posta gitmez.
        self.assertEqual(frappe.db.count("Email Queue"), kuyruk_once)
        self.assertIn(talep["kod"], self.kodlar())
        # Kişinin geçmişine olay yazılır.
        olay = kayitlar.kisi_getir(self.b, "KSI-0005")["hareketler"][0]
        self.assertEqual([olay["tur"], olay["cumle"], olay["ozet"]], ["destek", "Destek talebi açtınız.", "Fatura ekranı yavaş"])
        self.ol(SAHIP)
        self.assertEqual(kayitlar.kisi_getir(self.b, "KSI-0005")["hareketler"][0]["cumle"], "Seda Özdemir destek talebi açtı.")

    def test_yonetim_ekibinin_actigi_talebin_sorumlusu_yoktur(self):
        self.ol(OPERASYON)
        alanlar = {"konu": "Paket sorusu", "aciklama": "Fiyat nedir?", "kategori": "satis-oncesi", "oncelik": "acil", "tur": "Question", "firsat_kodu": "FRS-0007"}
        talep = destek.talep_ekle(self.b, {"alanlar": alanlar})["talep"]
        self.assertEqual([talep["sorumlu_kodu"], talep["oncelik"], talep["tur_adi"]], [None, "acil", "Soru"])
        # Kişi ve kurum fırsattan bulunur.
        self.assertEqual([talep["firsat_kodu"], talep["kisi_kodu"], talep["kurum_kodu"], talep["musteri_eposta"]], ["FRS-0007", "KSI-0006", "KRM-0005", "kisi06@ornek.test"])
        # Fırsat ağ liderinindir. Lider talebi görür, ortak görmez.
        self.ol(LIDER)
        self.assertIn(talep["kod"], self.kodlar())
        self.assertEqual(kayitlar.firsat_getir(self.b, "FRS-0007")["hareketler"][0]["cumle"], "Kerem Polat destek talebi açtı.")
        self.ol(ORTAK)
        self.hata(404, destek.talep_getir, talep["kod"])

    def test_ag_liderinin_actigi_talebin_sorumlusu_kendisidir(self):
        self.ol(LIDER)
        alanlar = {"konu": "Matbaa paketi", "aciklama": "Bilgi istiyorum.", "kategori": "satis-oncesi", "aday_kodu": "ADY-0008"}
        talep = destek.talep_ekle(self.b, {"alanlar": alanlar})["talep"]
        self.assertEqual([talep["sorumlu_kodu"], talep["aday_kodu"], talep["musteri_adi"], talep["musteri_eposta"]], ["istoc-cozum-03", "ADY-0008", "Ozan Tekin", "aday08@ornek.test"])

    def test_eksik_ve_gecersiz_alan_400_doner(self):
        tam = {"konu": "Deneme", "aciklama": "Deneme.", "kategori": "satis-oncesi", "musteri_eposta": "musteri@ornek.test"}
        hatali = [
            {**tam, "konu": ""},
            {**tam, "aciklama": None},
            {**tam, "kategori": "diger"},
            {**tam, "oncelik": "cok-acil"},
            {**tam, "tur": "Olmayan Tür"},
            {**tam, "musteri_eposta": "adres-degil"},
            {**tam, "aciklama": "<p></p>"},
            # E-posta da kişi de aday da yoksa müşteri bilinmez.
            {k: v for k, v in tam.items() if k != "musteri_eposta"},
            # Başka ortağın kişisi formun listesinde yoktur.
            {**tam, "kisi_kodu": "KSI-0006"},
            {**tam, "kurum_kodu": "KRM-0005"},
            {**tam, "firsat_kodu": "FRS-0007"},
            {**tam, "aday_kodu": "ADY-0008"},
        ]
        for alanlar in hatali:
            # E-posta da kişi de aday da yoksa kod `eposta-gerekli` olur. Öteki hatalar alan hatasıdır.
            kod = "alan-gecersiz" if "musteri_eposta" in alanlar else "eposta-gerekli"
            self.assertEqual(self.hata(400, destek.talep_ekle, {"alanlar": alanlar}).kod, kod, str(alanlar))
        self.hata(400, destek.talep_ekle, None)
        self.assertEqual(sorted(self.kodlar()), ORTAGIN_TALEPLERI)

    def test_form_semalari(self):
        sema = kayitlar.sema_getir(self.b, "destek-talep")["sema"]
        self.assertEqual(sema["required"], ["konu", "aciklama", "kategori"])
        alanlar = sema["properties"]
        self.assertEqual(
            list(alanlar),
            ["konu", "aciklama", "kategori", "oncelik", "tur", "musteri_eposta", "kisi_kodu", "kurum_kodu", "firsat_kodu", "aday_kodu"],
        )
        self.assertEqual([alanlar["aciklama"]["type"], alanlar["aciklama"]["format"]], ["string", "cok-satir"])
        self.assertEqual([alanlar["kategori"]["enum"], alanlar["oncelik"]["default"]], [["satis-oncesi", "satis-sonrasi"], "orta"])
        self.assertEqual(alanlar["oncelik"]["x-etiketler"], {"dusuk": "Düşük", "orta": "Orta", "yuksek": "Yüksek", "acil": "Acil"})
        self.assertIn("Question", alanlar["tur"]["enum"])
        self.assertEqual(alanlar["tur"]["x-etiketler"]["Question"], "Soru")
        # Listelerde yalnız ortağın gördüğü kayıtlar vardır.
        self.assertEqual(len(alanlar["kisi_kodu"]["enum"]), 6)
        self.assertNotIn("KSI-0006", alanlar["kisi_kodu"]["enum"])
        self.assertEqual(len(alanlar["aday_kodu"]["enum"]), 7)
        self.assertNotIn("FRS-0007", alanlar["firsat_kodu"]["enum"])
        yanit = kayitlar.sema_getir(self.b, "destek-yanit")["sema"]
        self.assertEqual([yanit["required"], yanit["properties"]["tur"]["enum"]], [["tur", "metin"], ["yanit", "ic-not"]])
        self.assertEqual([yanit["properties"]["metin"]["format"], yanit["properties"]["metin"]["maxLength"]], ["cok-satir", 5000])
        hazir = kayitlar.sema_getir(self.b, "hazir-yanit")["sema"]
        self.assertEqual([hazir["required"], list(hazir["properties"])], [["baslik", "icerik"], ["baslik", "icerik", "kategori"]])
        self.assertEqual(hazir["properties"]["icerik"]["format"], "cok-satir")


class TestHazirYanitlar(DestekTesti):
    """8. kural: hazır yanıtlar."""

    YENI = {"alanlar": {"baslik": "İlk karşılama", "icerik": "Sayın {musteri_adi},\n{talep_kodu} numaralı talebinizle {sorumlu_adi} ilgileniyor. {bilinmeyen}", "kategori": "satis-sonrasi"}}

    def ekle(self, kullanici: str = SAHIP, **degisen) -> dict:
        onceki = frappe.session.user
        self.ol(kullanici)
        yanit = destek.hazir_yanit_ekle(self.b, {"alanlar": {**self.YENI["alanlar"], **degisen}})
        self.ol(onceki)
        return yanit

    def basliklar(self) -> list[str]:
        return [y["baslik"] for y in destek.hazir_yanit_listesi(self.b)["hazir_yanitlar"]]

    def depoyu_dene(self) -> None:
        yanit = self.ekle()
        self.assertRegex(yanit["kod"], r"^HZY-\d{4}$")
        self.assertEqual(set(yanit), {"kod", "baslik", "icerik", "kategori", "surum"})
        self.assertEqual([yanit["baslik"], yanit["icerik"], yanit["kategori"]], ["İlk karşılama", self.YENI["alanlar"]["icerik"], "satis-sonrasi"])
        self.ekle(OPERASYON, baslik="Fiyat bilgisi", icerik="Fiyat listesini <b>ekte</b> bulabilirsiniz.", kategori=None)
        # Yanıt yazabilen her rol listeyi alır. Liste başlığa göre sıralıdır.
        for kullanici in (ORTAK, LIDER, OPERASYON, SAHIP):
            self.ol(kullanici)
            self.assertEqual(self.basliklar(), ["Fiyat bilgisi", "İlk karşılama"], kullanici)
        fiyat = destek.hazir_yanit_listesi(self.b)["hazir_yanitlar"][0]
        self.assertEqual([fiyat["icerik"], fiyat["kategori"]], ["Fiyat listesini ekte bulabilirsiniz.", None])
        # Ortak, ağ lideri ve muhasebe hazır yanıtı değiştiremez.
        degisiklik = {"alanlar": {"baslik": "Değişti", "icerik": "Yeni metin."}, "surum": yanit["surum"]}
        for kullanici in (ORTAK, LIDER, MUHASEBE):
            self.ol(kullanici)
            for is_, *girdiler in ((destek.hazir_yanit_ekle, self.YENI), (destek.hazir_yanit_guncelle, yanit["kod"], degisiklik), (destek.hazir_yanit_sil, yanit["kod"])):
                hata = self.hata(403, is_, *girdiler)
                self.assertEqual([hata.kod, hata.mesaj], ["yetki-yok", "Bu bilgiyi görme izniniz yok."])
        # Muhasebe yanıt yazamaz. Hazır yanıtları göremez ve dolduramaz.
        self.assertEqual(self.hata(403, destek.hazir_yanit_listesi).kod, "yetki-yok")
        self.assertEqual(self.hata(403, destek.hazir_yanit_doldur, yanit["kod"], "TLP-0001").kod, "yetki-yok")
        # Yer tutucular talebin bilgisiyle dolar. Tanınmayan yer tutucu olduğu gibi kalır.
        self.ol(ORTAK)
        self.assertEqual(
            destek.hazir_yanit_doldur(self.b, yanit["kod"], "TLP-0001"),
            {"metin": "Sayın Selin Akın,\nTLP-0001 numaralı talebinizle Seda Özdemir ilgileniyor. {bilinmeyen}"},
        )
        # Sorumlusu olmayan talepte yanıtı yazanın adı kullanılır.
        self.assertIn("talebinizle Seda Özdemir ilgileniyor", destek.hazir_yanit_doldur(self.b, yanit["kod"], "TLP-0007")["metin"])
        self.hata(404, destek.hazir_yanit_doldur, yanit["kod"], "TLP-0009")
        self.hata(404, destek.hazir_yanit_doldur, "HZY-9999", "TLP-0001")
        # Talep kodu yoksa talep bulunamadı sayılır.
        self.assertEqual(self.hata(404, destek.hazir_yanit_doldur, yanit["kod"], None).kod, "kayit-yok")
        # Değiştirme sürüm ister. Aynı başlık ikinci kez kullanılamaz.
        self.ol(OPERASYON)
        self.assertEqual(self.hata(409, destek.hazir_yanit_guncelle, yanit["kod"], {**degisiklik, "surum": "eski"}).kod, "surum-eski")
        ayni = {"alanlar": {"baslik": "FİYAT BİLGİSİ", "icerik": "Metin."}, "surum": yanit["surum"]}
        self.assertEqual(self.hata(400, destek.hazir_yanit_guncelle, yanit["kod"], ayni).kod, "baslik-var")
        self.assertEqual(self.hata(400, destek.hazir_yanit_ekle, {"alanlar": ayni["alanlar"]}).kod, "baslik-var")
        self.assertEqual(self.hata(400, destek.hazir_yanit_ekle, {"alanlar": {"baslik": "Eksik"}}).kod, "alan-gecersiz")
        yeni = destek.hazir_yanit_guncelle(self.b, yanit["kod"], degisiklik)
        self.assertEqual([yeni["kod"], yeni["baslik"], yeni["icerik"], yeni["kategori"]], [yanit["kod"], "Değişti", "Yeni metin.", None])
        self.assertNotEqual(yeni["surum"], yanit["surum"])
        self.assertEqual(self.basliklar(), ["Değişti", "Fiyat bilgisi"])
        self.assertIsNone(destek.hazir_yanit_sil(self.b, yanit["kod"]))
        self.assertEqual(self.basliklar(), ["Fiyat bilgisi"])
        self.hata(404, destek.hazir_yanit_sil, yanit["kod"])
        self.hata(404, destek.hazir_yanit_guncelle, yanit["kod"], degisiklik)

    def test_hazir_yanit_helpdesk_tablosunda(self):
        # tradehub_core kurulu değilken hazır yanıt Helpdesk'in kendi tablosunda durur.
        with patch.object(destek, "tablo_var", return_value=False):
            self.depoyu_dene()
            kayit = frappe.get_all("HD Saved Reply", fields=["title", "scope", "sp_kod", "sp_kategori", "message"])
            self.assertEqual([(k.title, k.scope) for k in kayit], [("Fiyat bilgisi", "Global")])
            self.assertRegex(kayit[0].sp_kod, r"^HZY-\d{4}$")
            self.assertNotIn("<b>", kayit[0].message)
        self.assertFalse(frappe.db.exists("DocType", "SP Hazir Yanit"))

    def test_hazir_yanit_tradehub_tablosunda(self):
        if not frappe.db.exists("DocType", "Helpdesk Canned Response"):
            self.skipTest("tradehub_core kurulu değil.")
        self.depoyu_dene()
        kayit = frappe.get_all("Helpdesk Canned Response", fields=["title", "scope", "is_active", "sp_kod", "content"])
        self.assertEqual([(k.title, k.scope, k.is_active) for k in kayit], [("Fiyat bilgisi", "platform", 1)])
        self.assertNotIn("<b>", kayit[0].content)
        self.assertEqual(frappe.db.count("HD Saved Reply"), 0)


class TestDestekRaporu(DestekTesti):
    """9. kural: rapor sayıları örnek veriden elle hesaplandı."""

    def test_ortagin_raporu(self):
        # İlk yanıt: 30, 120, 20 ve 60 dakika. Çözüm: 6 ve 10 saat. TLP-0006 süresinden sonra çözüldü.
        self.assertEqual(
            destek.rapor(self.b),
            {
                "acik_sayisi": 5,
                "cozulen_sayisi": 2,
                "ilk_yanit_dakika": 57.5,
                "cozum_saat": 8.0,
                "sla_uyum_orani": 0.5,
                "kategoriler": [
                    {"kod": "satis-oncesi", "ad": "Satış öncesi soru", "sayi": 4},
                    {"kod": "satis-sonrasi", "ad": "Satış sonrası destek", "sayi": 3},
                ],
                "sorumlular": [
                    {"kod": "istoc-cozum-05", "ad": "Seda Özdemir", "acik_sayisi": 4, "cozulen_sayisi": 2, "sla_gecen_sayisi": 1},
                    {"kod": None, "ad": "Sorumlusu yok", "acik_sayisi": 1, "cozulen_sayisi": 0, "sla_gecen_sayisi": 0},
                ],
            },
        )

    def test_sahibin_raporu_butun_talepleri_kapsar(self):
        self.ol(SAHIP)
        veri = destek.rapor(self.b)
        self.assertEqual(
            [veri["acik_sayisi"], veri["cozulen_sayisi"], veri["ilk_yanit_dakika"], veri["cozum_saat"], veri["sla_uyum_orani"]],
            [7, 2, 57.5, 8.0, 0.5],
        )
        self.assertEqual([k["sayi"] for k in veri["kategoriler"]], [5, 4])
        self.assertEqual(
            [(s["kod"], s["acik_sayisi"], s["cozulen_sayisi"], s["sla_gecen_sayisi"]) for s in veri["sorumlular"]],
            [("istoc-cozum-05", 4, 2, 1), ("istoc-cozum-03", 1, 0, 0), ("istoc-cozum-01", 1, 0, 0), (None, 1, 0, 0)],
        )

    def test_satirlarin_toplami_ozetle_aynidir_ve_listeyle_aynidir(self):
        for kullanici in (None, SAHIP):
            if kullanici:
                self.ol(kullanici)
            veri = destek.rapor(self.b)
            hepsi = veri["acik_sayisi"] + veri["cozulen_sayisi"]
            self.assertEqual(sum(s["acik_sayisi"] for s in veri["sorumlular"]), veri["acik_sayisi"])
            self.assertEqual(sum(s["cozulen_sayisi"] for s in veri["sorumlular"]), veri["cozulen_sayisi"])
            self.assertEqual(sum(k["sayi"] for k in veri["kategoriler"]), hepsi)
            # Rapordaki satır bu listeyi açar. Listede satırın saydığı talepler vardır.
            liste = destek.talep_listesi(self.b, None, "atanmamis", None, None)["talepler"]
            self.assertEqual(len([t for t in liste if t["acik"]]), veri["sorumlular"][-1]["acik_sayisi"])

    def test_verisi_olmayan_sureler_bos_doner(self):
        self.ol(DIGER_ORTAK)
        veri = destek.rapor(self.b)
        self.assertEqual([veri["acik_sayisi"], veri["cozulen_sayisi"]], [1, 0])
        self.assertEqual([veri["ilk_yanit_dakika"], veri["cozum_saat"], veri["sla_uyum_orani"]], [None, None, None])
        self.assertEqual([k["sayi"] for k in veri["kategoriler"]], [1, 0])


class TestMusteriGorunumu(DestekTesti):
    """10. kural: kayıt ayrıntısındaki destek talepleri."""

    def talepler(self, is_, kod: str) -> list[str]:
        return [t["kod"] for t in is_(self.b, kod)["destek_talepleri"]]

    def test_dort_kayit_turu_bagli_talepleri_yeniden_eskiye_tasir(self):
        self.assertEqual(self.talepler(kayitlar.aday_getir, "ADY-0002"), ["TLP-0003"])
        self.assertEqual(self.talepler(kayitlar.firsat_getir, "FRS-0002"), ["TLP-0002"])
        self.assertEqual(self.talepler(kayitlar.kisi_getir, "KSI-0002"), ["TLP-0002", "TLP-0006"])
        self.assertEqual(self.talepler(kayitlar.kurum_getir, "KRM-0002"), ["TLP-0002", "TLP-0006"])
        self.assertEqual(self.talepler(kayitlar.kurum_getir, "KRM-0004"), ["TLP-0005"])
        self.assertEqual(self.talepler(kayitlar.firsat_getir, "FRS-0004"), ["TLP-0005"])
        self.assertEqual(self.talepler(kayitlar.aday_getir, "ADY-0001"), [])
        self.assertEqual(self.talepler(kayitlar.kisi_getir, "KSI-0010"), [])
        talep = kayitlar.kisi_getir(self.b, "KSI-0001")["destek_talepleri"][0]
        self.assertEqual(talep, self.talep("TLP-0001"))
        self.ol(LIDER)
        self.assertEqual(self.talepler(kayitlar.kisi_getir, "KSI-0006"), ["TLP-0008"])
        # KSI-0011 aynı kişinin ikinci kaydıdır. Talep e-posta adresiyle eşleşir.
        self.assertEqual(self.talepler(kayitlar.kisi_getir, "KSI-0011"), ["TLP-0008"])

    def test_kayit_sayfasi_yalniz_bagli_taleplerin_adresini_denetler(self):
        # Bağı, projesi ve sorumlusu olmayan talep müşterinin adresinden eşlenir. Bu denetim talep başına sorgu yapar.
        # Kişi sayfası başka müşterilerin taleplerini denetlerse talep sayısı arttıkça yavaşlar.
        self.ol(SAHIP)
        for no in ("KSI-0001", "KSI-0002", "KSI-0010"):
            self._bagsiz_talep(no)
        for is_, kod, bagli in (
            (kayitlar.kisi_getir, "KSI-0002", {"kisi02@ornek.test"}),
            (kayitlar.kurum_getir, "KRM-0002", {"kisi02@ornek.test"}),
            (kayitlar.firsat_getir, "FRS-0002", set()),
            (kayitlar.aday_getir, "ADY-0001", set()),
        ):
            with self.subTest(kod=kod), patch.object(
                destek.Talepler, "_adres_tek_projede", autospec=True, return_value=True
            ) as denetim_:
                is_(self.b, kod)
                self.assertLessEqual({cagri.args[1] for cagri in denetim_.call_args_list}, bagli)

    def test_kayit_sayfasi_ile_talep_listesi_ayni_talepleri_verir(self):
        self.ol(SAHIP)
        for no in ("KSI-0001", "KSI-0002", "KSI-0010"):
            self._bagsiz_talep(no)
        for kullanici in (SAHIP, ORTAK, LIDER):
            self.ol(kullanici)
            d = depo.Depo(self.b)
            hepsi = {t["kod"]: t for t in destek.talep_listesi(self.b, None, None, None, None)["talepler"]}
            for tur, alan in (("kisi", "_kisi"), ("aday", "_aday"), ("firsat", "_firsat"), ("kurum", "_kurum")):
                for kayit in d.liste(tur):
                    dar = destek.bagli_talepler(depo.Depo(self.b), tur, kayit)
                    tam_depo = depo.Depo(self.b)
                    tam = [
                        s["kod"]
                        for s in destek.talep_deposu(tam_depo).satirlar
                        if s[alan] == kayit["_ad"]
                        or (kayit.get("eposta") and tur in ("kisi", "aday") and s["_adres"] == destek.eposta_anahtari(kayit["eposta"]))
                    ]
                    with self.subTest(kullanici=kullanici, kod=kayit["kod"]):
                        self.assertEqual(sorted(t["kod"] for t in dar), sorted(tam))
                        self.assertEqual(dar, [hepsi[t["kod"]] for t in dar])

    def _bagsiz_talep(self, kisi_kodu: str) -> None:
        """Kişinin adresinden gelen, hiçbir kayda bağlı olmayan talep. Adres büyük harflidir."""
        adres = frappe.db.get_value("Contact", {"sp_kod": kisi_kodu}, "email_id")
        frappe.set_user("Administrator")
        belge = frappe.get_doc(
            {"doctype": "HD Ticket", "subject": f"Bağsız talep {kisi_kodu}", "description": "<p>Merhaba</p>", "raised_by": adres.upper()}
        ).insert()
        bos = dict.fromkeys(("sp_kisi", "sp_kurum", "sp_firsat", "sp_aday", "sp_proje", "_assign"))
        frappe.db.set_value("HD Ticket", belge.name, bos, update_modified=False)
        self.ol(SAHIP)

    def test_destek_kurulu_degilse_alan_gelmez_ve_uclar_409_doner(self):
        with patch.object(destek, "kurulu", return_value=False):
            for is_, kod in ((kayitlar.aday_getir, "ADY-0002"), (kayitlar.firsat_getir, "FRS-0002"), (kayitlar.kisi_getir, "KSI-0002"), (kayitlar.kurum_getir, "KRM-0002")):
                self.assertNotIn("destek_talepleri", is_(self.b, kod))
            uclar = [
                (destek.talep_listesi, None, None, None, None),
                (destek.talep_getir, "TLP-0001"),
                (destek.talep_ekle, {"alanlar": {}}),
                (destek.talep_guncelle, "TLP-0001", {}),
                (destek.talep_yanitla, "TLP-0001", {}),
                (destek.hazir_yanit_listesi,),
                (destek.hazir_yanit_doldur, "HZY-0001", "TLP-0001"),
                (destek.rapor,),
            ]
            for is_, *girdiler in uclar:
                hata = self.hata(409, is_, *girdiler)
                self.assertEqual([hata.kod, hata.mesaj], ["kurulum-eksik", "Destek uygulaması kurulu değil. Yöneticinize haber verin."])
            # CRM'in geri kalanı çalışır. Destek formu da listesiz çizilir.
            self.assertEqual(len(kayitlar.aday_listesi(self.b, None)["adaylar"]), 7)
            self.assertEqual(kayitlar.sema_getir(self.b, "destek-talep")["sema"]["properties"]["tur"]["enum"], [])


class TestOrnekTalepler(DestekTesti):
    """11. kural: örnek veri."""

    def test_ornek_veri_yeniden_yuklenince_cogalmaz(self):
        frappe.set_user("Administrator")
        alanlar = {"fields": ["name", "sp_kod", "modified"], "order_by": "name asc"}
        once = frappe.get_all("HD Ticket", **alanlar)
        self.assertEqual(sorted(t.sp_kod for t in once if t.sp_kod in ORNEK_KODLAR), ORNEK_KODLAR)
        tohum.calistir()
        self.assertEqual(frappe.get_all("HD Ticket", **alanlar), once)
        self.assertGreaterEqual(NamingSeries("TLP-.####").get_current_value(), 9)
        # Örnek veri iki kategoriyi, beş durumu ve sorumlusu olmayan bir talebi taşır.
        self.ol(SAHIP)
        talepler = destek.talep_listesi(self.b, None, None, None, None)["talepler"]
        self.assertEqual({t["kategori"] for t in talepler}, {"satis-oncesi", "satis-sonrasi"})
        self.assertEqual({t["durum"] for t in talepler}, set(GECISLER))
        self.assertEqual([t["kod"] for t in talepler if t["sorumlu_kodu"] is None], ["TLP-0007"])
        # Örnek veri e-posta kuyruğuna hiçbir şey koymaz.
        self.assertEqual(frappe.db.count("Email Queue", {"reference_doctype": "HD Ticket"}), 0)
        self.assertEqual(frappe.db.count("SP Eposta Gonderimi", {"belge_turu": "HD Ticket"}), 0)

    def test_ornek_kodu_almis_baska_talep_yeni_kod_alir(self):
        frappe.set_user("Administrator")
        ornek = talep_adi("TLP-0009")
        yabanci = frappe.get_doc(
            {"doctype": "HD Ticket", "subject": "Karşılama talebi", "description": "<p>Merhaba</p>", "raised_by": "yabanci@ornek.test"}
        ).insert()
        # Yama örnek veriden önce çalışırsa eski talep örnek kodu alır. Durum burada elle kurulur.
        frappe.db.set_value("HD Ticket", ornek, "sp_kod", None, update_modified=False)
        frappe.db.set_value("HD Ticket", yabanci.name, "sp_kod", "TLP-0009", update_modified=False)
        tohum.calistir()
        yeni_kod = frappe.db.get_value("HD Ticket", yabanci.name, "sp_kod")
        self.assertRegex(yeni_kod, r"^TLP-\d{4}$")
        self.assertNotIn(yeni_kod, ORNEK_KODLAR)
        self.assertEqual(frappe.db.get_value("HD Ticket", {"sp_kod": "TLP-0009"}, "subject"), "Şantiye paketinde kaç kullanıcı var?")
        self.assertEqual(frappe.db.count("HD Ticket", {"sp_kod": "TLP-0009"}), 1)


class TestOrnekApiDavranislari(EpostaTesti, DestekTesti):
    """Ön yüzün örnek API'sinin beklediği davranışlar. Kaynak: `crmDestek.ts` ve `crmEkler.ts`."""

    def setUp(self):
        super().setUp()
        self._dosyalar: list[str] = []
        kullanici = frappe.session.user
        yerel_denetim_satirlarini_ayikla()
        frappe.set_user(kullanici)

    def tearDown(self):
        # Geri alma dosya kaydını siler ama diskteki dosyayı silmez. Testin yazdığı dosyalar burada silinir.
        frappe.set_user("Administrator")
        for ad in self._dosyalar:
            yol = frappe.db.get_value("File", ad, "file_url")
            if yol and os.path.exists(frappe.get_site_path("private", "files", os.path.basename(yol))):
                os.remove(frappe.get_site_path("private", "files", os.path.basename(yol)))
        super().tearDown()

    def ekle(self, kod: str, ad: str = "ekran.txt", icerik: bytes = b"ekran") -> dict:
        sonuc = ekler.ek_ekle(self.b, "talep", kod, ad, icerik)
        kullanici = frappe.session.user
        frappe.set_user("Administrator")
        self._dosyalar.append(frappe.db.get_value("SP CRM Ek", sonuc["kod"], "dosya"))
        frappe.set_user(kullanici)
        return sonuc

    def test_cozulen_ve_kapanan_talebin_sure_cumlesi_ve_bitis_ani(self):
        cozulen, kapanan, acik = self.talep("TLP-0005"), self.talep("TLP-0006"), self.talep("TLP-0001")
        self.assertEqual(
            [cozulen["sla_durumu"], cozulen["sla_cumlesi"], cozulen["cozum_bitis_zamani"], cozulen["bekleyen"]],
            ["yok", "Bu talep çözüldü.", None, "yok"],
        )
        self.assertEqual(
            [kapanan["sla_durumu"], kapanan["sla_cumlesi"], kapanan["cozum_bitis_zamani"]],
            ["yok", "Bu talep kapandı.", None],
        )
        # Yüksek öncelikli talebin süresi 480 dakikadır: 17 Kasım 16:00 + 8 saat.
        self.assertEqual([acik["sla_durumu"], acik["cozum_bitis_zamani"]], ["gecti", "2026-11-18T00:00:00+03:00"])
        # Saatin eki son okunan sayıya uyar: 14:00’te, 16:30’da.
        self.assertEqual(destek.ekli_saat(frappe.utils.get_datetime("2026-11-18 14:00:00")), "14:00’te")
        self.assertEqual(destek.ekli_saat(frappe.utils.get_datetime("2026-11-18 16:30:00")), "16:30’da")
        yaklasan = self.talep("TLP-0003")
        self.assertEqual(yaklasan["sla_cumlesi"], "Çözüm süresi 18 Kasım 2026 Çarşamba günü saat 11:30’da doluyor.")

    def test_acik_talepte_son_yazisma_bizim_yanitimizsa_sira_musteridedir(self):
        self.assertEqual(self.talep("TLP-0001")["bekleyen"], "biz")
        destek.talep_yanitla(self.b, "TLP-0001", {"tur": "yanit", "metin": "İnceliyoruz."})
        self.assertEqual([self.talep("TLP-0001")["durum"], self.talep("TLP-0001")["bekleyen"]], ["yanitlandi", "musteri"])
        self.degistir("TLP-0001", durum="beklemede")
        yeniden = self.degistir("TLP-0001", durum="acik")["talep"]
        self.assertEqual([yeniden["durum"], yeniden["bekleyen"]], ["acik", "musteri"])

    def test_yanit_kapali_disindaki_her_durumdan_yanitlandi_yapar_ve_kuyruk_olayini_yazar(self):
        for kod, once in (("TLP-0001", "acik"), ("TLP-0004", "beklemede"), ("TLP-0005", "cozuldu")):
            self.assertEqual(self.talep(kod)["durum"], once)
            veri = destek.talep_yanitla(self.b, kod, {"tur": "yanit", "metin": "Merhaba."})
            self.assertEqual(veri["talep"]["durum"], "yanitlandi", kod)
            self.assertEqual(
                [[s["tur"], s["yazan_adi"], s["metin"]] for s in veri["akis"][-2:]],
                [["yanit", "Seda Özdemir", "Merhaba."], ["olay", "Sistem", "Yanıt e-posta kuyruğuna alındı."]],
                kod,
            )

    def test_akis_musterinin_ilk_mesajiyla_baslar(self):
        self.ol(SAHIP)
        for talep in destek.talep_listesi(self.b, None, None, None, None)["talepler"]:
            veri = destek.talep_getir(self.b, talep["kod"])
            self.assertEqual(veri["akis"][0]["tur"], "musteri", talep["kod"])
            self.assertEqual(veri["akis"][0]["metin"], veri["aciklama"], talep["kod"])
        # Helpdesk ekranından açılan talebin mesaj kaydı yoktur. İlk mesaj açıklamadan kurulur.
        frappe.set_user("Administrator")
        ad = talep_adi("TLP-0007")
        frappe.db.delete("Communication", {"reference_doctype": "HD Ticket", "reference_name": ad})
        self.ol(SAHIP)
        veri = destek.talep_getir(self.b, "TLP-0007")
        ilk = veri["akis"][0]
        self.assertEqual(
            [ilk["kod"], ilk["tur"], ilk["siz"], ilk["zaman"], ilk["ekler"]],
            ["TLP-0007-ILK", "musteri", False, veri["talep"]["acilis_zamani"], []],
        )
        self.assertEqual(ilk["metin"], veri["aciklama"])

    def test_atama_sorumlu_kodunu_yazar_atanan_kisiye_bildirir_ve_denetime_yazar(self):
        self.ol(SAHIP)
        veri = self.degistir("TLP-0007", sorumlu_kodu="istoc-cozum-01")
        self.assertEqual(veri["talep"]["sorumlu_kodu"], "istoc-cozum-01")
        operasyona = self.degistir("TLP-0007", sorumlu_kodu=f"personel:{OPERASYON}")["talep"]
        self.assertEqual([operasyona["sorumlu_kodu"], operasyona["sorumlu_adi"]], [f"personel:{OPERASYON}", "Kerem Polat"])
        self.degistir("TLP-0007", oncelik="acil")
        kayitlar_ = denetim.denetim_listesi(self.b, "kayit-degisikligi", None, None)["kayitlar"][:3]
        self.assertEqual(
            [[k["cumle"], k["kayit_kodu"], k["kayit_adi"]] for k in kayitlar_],
            [
                ["Murat Bey “Paketler hakkında bilgi” adlı destek talebinin önceliği “Acil” yaptı.", "TLP-0007", "Paketler hakkında bilgi"],
                ["Murat Bey “Paketler hakkında bilgi” adlı destek talebini Kerem Polat adlı kişiye atadı.", "TLP-0007", "Paketler hakkında bilgi"],
                ["Murat Bey “Paketler hakkında bilgi” adlı destek talebini Zeynep Doğan adlı kişiye atadı.", "TLP-0007", "Paketler hakkında bilgi"],
            ],
        )
        self.ol(DIGER_ORTAK)
        ilk = bildirim.bildirim_listesi(self.b)["okunmamis"][0]
        self.assertEqual(
            [ilk["tur"], ilk["kayit_turu"], ilk["kayit_kodu"], ilk["kayit_adi"], ilk["cumle"]],
            ["talep", "talep", "TLP-0007", "Paketler hakkında bilgi", "Murat Bey “Paketler hakkında bilgi” talebini size atadı."],
        )
        # Kendine atayan kişi bildirim almaz.
        self.ol(OPERASYON)
        once = bildirim.bildirim_listesi(self.b)["okunmamis_sayisi"]
        self.degistir("TLP-0009", sorumlu_kodu=f"personel:{OPERASYON}")
        self.assertEqual(bildirim.bildirim_listesi(self.b)["okunmamis_sayisi"], once)

    def test_kurum_kisiden_ya_da_firsattan_bulunur(self):
        tam = {"konu": "Kurum denemesi", "aciklama": "Deneme.", "kategori": "satis-oncesi"}
        kisiden = destek.talep_ekle(self.b, {"alanlar": {**tam, "kisi_kodu": "KSI-0005"}})["talep"]
        self.assertEqual([kisiden["kisi_kodu"], kisiden["kurum_kodu"], kisiden["kurum_adi"]], ["KSI-0005", "KRM-0001", "Akın Mobilya"])
        firsattan = destek.talep_ekle(self.b, {"alanlar": {**tam, "firsat_kodu": "FRS-0002"}})["talep"]
        self.assertEqual([firsattan["firsat_kodu"], firsattan["kurum_kodu"]], ["FRS-0002", "KRM-0002"])
        # Talep bağlı olduğu her kaydın geçmişine yazılır.
        for okuyucu, kod in ((kayitlar.firsat_getir, "FRS-0002"), (kayitlar.kurum_getir, "KRM-0002")):
            olay = okuyucu(self.b, kod)["hareketler"][0]
            self.assertEqual([olay["tur"], olay["cumle"], olay["ozet"]], ["destek", "Destek talebi açtınız.", "Kurum denemesi"])
        self.ol(SAHIP)
        son = denetim.denetim_listesi(self.b, "kayit-ekleme", None, None)["kayitlar"][0]
        self.assertEqual(
            [son["cumle"], son["kayit_kodu"]], ["Seda Özdemir “Kurum denemesi” adlı destek talebini açtı.", firsattan["kod"]]
        )

    def test_yanit_ve_ic_not_denetime_yazilir(self):
        destek.talep_yanitla(self.b, "TLP-0001", {"tur": "ic-not", "metin": "Not."})
        destek.talep_yanitla(self.b, "TLP-0001", {"tur": "yanit", "metin": "Merhaba."})
        self.ol(SAHIP)
        cumleler = [[k["eylem"], k["cumle"]] for k in denetim.denetim_listesi(self.b, None, None, None)["kayitlar"][:2]]
        self.assertEqual(
            cumleler,
            [
                ["eposta", "Seda Özdemir “Stok ekranı açılmıyor” adlı destek talebine yazdığı yanıtı gönderim sırasına aldı."],
                ["kayit-degisikligi", "Seda Özdemir “Stok ekranı açılmıyor” adlı destek talebine iç not yazdı."],
            ],
        )

    def test_ortak_gorebildigi_talebe_dosya_ekler_sorumlusu_oldugu_talebin_dosyasini_siler(self):
        self.assertEqual(ekler.ek_listesi(self.b, "talep", "TLP-0001")["ekler"], [])
        eklenen = self.ekle("TLP-0001", "ekran-goruntusu.txt")
        self.assertEqual(
            [eklenen["ad"], eklenen["siz"], eklenen["silinebilir"]], ["ekran-goruntusu.txt", True, True]
        )
        self.assertEqual(
            [e["ad"] for e in ekler.ek_listesi(self.b, "talep", "TLP-0001")["ekler"]], ["ekran-goruntusu.txt"]
        )
        # Talebin kayıt geçmişi yoktur. Dosya bağlı kişinin geçmişine yazılmaz.
        self.assertNotEqual(kayitlar.kisi_getir(self.b, "KSI-0001")["hareketler"][0]["tur"], "dosya")
        ekler.ek_sil(self.b, eklenen["kod"])
        self.assertEqual(ekler.ek_listesi(self.b, "talep", "TLP-0001")["ekler"], [])

    def test_goremedigi_talebi_bulunamadi_sayar_muhasebe_talebe_dosya_ekleyemez(self):
        # TLP-0009 başka ortağın kişisine bağlıdır.
        self.hata(404, ekler.ek_listesi, "talep", "TLP-0009")
        self.hata(404, ekler.ek_ekle, "talep", "TLP-0009", "a.txt", b"a")
        self.ol(MUHASEBE)
        self.assertEqual(ekler.ek_listesi(self.b, "talep", "TLP-0009")["ekler"], [])
        hata = self.hata(403, ekler.ek_ekle, "talep", "TLP-0009", "a.txt", b"a")
        self.assertEqual(hata.kod, "salt-okur")

    def test_talebe_dosya_eklenince_denetim_kaydina_yazar_ve_sorumluya_bildirir(self):
        self.ol(SAHIP)
        self.ekle("TLP-0001", "cozum.txt")
        ilk = denetim.denetim_listesi(self.b, "dosya", None, None)["kayitlar"][0]
        self.assertEqual(
            [ilk["cumle"], ilk["kayit_kodu"]],
            ["Murat Bey “Stok ekranı açılmıyor” talebine “cozum.txt” dosyasını ekledi.", "TLP-0001"],
        )
        self.ol(ORTAK)
        yeni = bildirim.bildirim_listesi(self.b)["okunmamis"][0]
        self.assertEqual(
            [yeni["tur"], yeni["kayit_turu"], yeni["kayit_kodu"], yeni["cumle"]],
            ["dosya", "talep", "TLP-0001", "Murat Bey “Stok ekranı açılmıyor” talebine “cozum.txt” dosyasını ekledi."],
        )
        # Sorumlusu olmayan talepte dosyayı yönetim ekibi siler, bildirim yazılmaz.
        self.ol(SAHIP)
        sahipsiz = self.ekle("TLP-0007")
        self.assertTrue(sahipsiz["silinebilir"])

    def test_gorev_ve_not_talebe_baglanmaz(self):
        self.ol(SAHIP)
        gorev = {"kayit_turu": "talep", "kayit_kodu": "TLP-0001", "alanlar": {"baslik": "Arayın.", "bitis_tarihi": "2026-11-20"}}
        self.assertEqual(self.hata(400, kayitlar.gorev_ekle, gorev).kod, "kayit-gecersiz")
        not_ = {"kayit_turu": "talep", "kayit_kodu": "TLP-0001", "metin": "Not."}
        self.assertEqual(self.hata(400, kayitlar.not_ekle, not_).kod, "kayit-gecersiz")

    def test_talep_takvimi_acik_talepleri_cozum_suresinin_bittigi_gunde_gosterir(self):
        veri = gorunum.takvim(self.b, "2026-11", "talep")
        olaylar = {o["kimlik"]: (g["tarih"], o) for g in veri["gunler"] for o in g["olaylar"]}
        self.assertEqual(veri["olay_sayisi"], len(olaylar))
        self.assertEqual({o["tur"] for _, o in olaylar.values()}, {"talep-bitis"})
        self.assertEqual({o["kayit_turu"] for _, o in olaylar.values()}, {"talep"})
        # Çözülen ve kapanan talep takvimde olmaz. Başka ortağın talebi de olmaz.
        for kod in ("TLP-0005", "TLP-0006", "TLP-0009"):
            self.assertNotIn(kod, olaylar)
        gun, olay = olaylar["TLP-0001"]
        self.assertEqual(
            [gun, olay["baslik"], olay["kayit_kodu"], olay["kayit_adi"]],
            ["2026-11-18", "Çözüm süresi saat 00:00’da doldu.", "TLP-0001", "Stok ekranı açılmıyor"],
        )
        self.assertEqual(olaylar["TLP-0003"][1]["baslik"], "Çözüm süresi saat 11:30’da doluyor.")
        # Talep çözülünce takvimden çıkar.
        self.degistir("TLP-0003", durum="cozuldu")
        sonra = gorunum.takvim(self.b, "2026-11", "talep")
        self.assertNotIn("TLP-0003", [o["kimlik"] for g in sonra["gunler"] for o in g["olaylar"]])
        self.assertEqual(sonra["olay_sayisi"], veri["olay_sayisi"] - 1)
