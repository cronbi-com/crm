"""Müşterinin e-posta yanıtının testleri.

Kabul cümlesi: Müşteri e-postayı yanıtlayınca kaydın geçmişine bir olay yazılır.
Kaydın satış temsilcisi ve talebin sorumlusu bildirim alır. Başka ortak bildirimi almaz ve olayı görmez.

Beklenen cümle proje sahibinin yazılı isteğidir: "… adlı müşteri e-postanızı yanıtladı."
Testler gerçek `Communication` kaydı ekler. Böylece `doc_events` kancası Frappe'nin kendi yolundan çalışır.
Örnek kayıtlar `crm/tohum.py` dosyasındadır. Örneğin ADY-0001 kaydının temsilcisi örnek ortaktır.
"""

from unittest.mock import patch

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm import bildirim, gelen_eposta, kayitlar
from sales_partner_core.crm.test_crm import LIDER, ORTAK, SAHIP, CrmTesti

BASKA_ORTAK = "zeynep.dogan.istoc@localhost.test"
ORTAK_ADRESI = "seda.ozdemir.istoc@localhost.test"


class GelenEpostaTesti(CrmTesti):
    def iletisim_ekle(self, gonderen: str, alici: str = ORTAK_ADRESI, **alanlar):
        """Gelen e-postayı gerçek `Communication` kaydı olarak ekler. Kancayı Frappe çağırır."""
        frappe.set_user("Administrator")
        belge = frappe.get_doc(
            {
                "doctype": "Communication",
                "communication_type": "Communication",
                "communication_medium": "Email",
                "sent_or_received": "Received",
                "subject": "Ynt: Fiyat listesi",
                "content": "Merhaba, fiyat listesini aldım.",
                "sender": gonderen,
                "recipients": alici,
                **alanlar,
            }
        ).insert(ignore_permissions=True)
        return belge

    def frappe_adi(self, tablo: str, kod: str) -> str:
        return frappe.db.get_value(tablo, {"sp_kod": kod}, "name")

    def yanit_bildirimleri(self, kullanici: str) -> list[dict]:
        self.ol(kullanici)
        liste = bildirim.bildirim_listesi(self.b)
        return [s for s in [*liste["okunmamis"], *liste["okunmus"]] if s["tur"] == gelen_eposta.BILDIRIM_TURU]

    def yanit_olaylari(self, kullanici: str, getir, kod: str) -> list[dict]:
        self.ol(kullanici)
        return [h for h in getir(self.b, kod)["hareketler"] if "yanıtladı" in h["cumle"]]


class TestBagliKayit(GelenEpostaTesti):
    """Frappe e-postayı kayda kendi alanlarıyla bağlamıştır: `reference_doctype` ve `reference_name`."""

    def test_adayin_yaniti_gecmise_yazilir_ve_temsilci_bildirim_alir(self):
        self.iletisim_ekle(
            "aday01@ornek.test", reference_doctype="CRM Lead", reference_name=self.frappe_adi("CRM Lead", "ADY-0001")
        )
        olaylar = self.yanit_olaylari(ORTAK, kayitlar.aday_getir, "ADY-0001")
        self.assertEqual(len(olaylar), 1)
        self.assertEqual(olaylar[0]["tur"], "eposta")
        self.assertEqual(olaylar[0]["cumle"], "Müşteri e-postanızı yanıtladı.")
        self.assertEqual(olaylar[0]["ozet"], "Ynt: Fiyat listesi")
        self.assertEqual(
            self.yanit_bildirimleri(ORTAK),
            [
                {
                    "kod": self.yanit_bildirimleri(ORTAK)[0]["kod"],
                    "tur": "musteri-yaniti",
                    "cumle": "Ayşe Korkmaz adlı müşteri e-postanızı yanıtladı.",
                    "kayit_turu": "aday",
                    "kayit_kodu": "ADY-0001",
                    "kayit_adi": "Ayşe Korkmaz",
                    "tarih": "2026-11-18",
                    "okundu": False,
                }
            ],
        )

    def test_yanit_gelince_adayin_eposta_durumu_degisir(self):
        ad = self.frappe_adi("CRM Lead", "ADY-0001")
        # Tanıtım e-postası gitmeden gelen yanıt bu durumu değiştirmez.
        for once, sonra in (("gonderilmedi", "gonderilmedi"), ("gonderildi", "yanit-geldi"), ("ulasmadi", "yanit-geldi")):
            frappe.db.set_value("CRM Lead", ad, "sp_eposta_durumu", once)
            self.iletisim_ekle("aday01@ornek.test", reference_doctype="CRM Lead", reference_name=ad)
            self.assertEqual(frappe.db.get_value("CRM Lead", ad, "sp_eposta_durumu"), sonra)

    def test_yonetim_ekibi_olayi_baskasinin_cumlesiyle_gorur(self):
        self.iletisim_ekle(
            "aday01@ornek.test", reference_doctype="CRM Lead", reference_name=self.frappe_adi("CRM Lead", "ADY-0001")
        )
        olaylar = self.yanit_olaylari(SAHIP, kayitlar.aday_getir, "ADY-0001")
        self.assertEqual([h["cumle"] for h in olaylar], ["Müşteri e-postayı yanıtladı."])
        # Bildirim yalnız kaydın satış temsilcisine yazılır.
        self.assertEqual(self.yanit_bildirimleri(SAHIP), [])

    def test_firsatin_yaniti_firsatin_temsilcisine_gider(self):
        self.iletisim_ekle(
            "kisi01@ornek.test",
            sender_full_name="Selin Akın",
            reference_doctype="CRM Deal",
            reference_name=self.frappe_adi("CRM Deal", "FRS-0001"),
        )
        self.assertEqual(len(self.yanit_olaylari(ORTAK, kayitlar.firsat_getir, "FRS-0001")), 1)
        satirlar = self.yanit_bildirimleri(ORTAK)
        self.assertEqual(
            [(s["cumle"], s["kayit_turu"], s["kayit_kodu"]) for s in satirlar],
            [("Selin Akın adlı müşteri e-postanızı yanıtladı.", "firsat", "FRS-0001")],
        )

    def test_ayni_eposta_ikinci_kez_islenince_ikinci_olay_ve_bildirim_yazilmaz(self):
        belge = self.iletisim_ekle(
            "aday01@ornek.test", reference_doctype="CRM Lead", reference_name=self.frappe_adi("CRM Lead", "ADY-0001")
        )
        gelen_eposta.iletisim_eklendi(belge)
        gelen_eposta.iletisim_eklendi(belge, "after_insert")
        self.assertEqual(len(self.yanit_olaylari(ORTAK, kayitlar.aday_getir, "ADY-0001")), 1)
        self.assertEqual(len(self.yanit_bildirimleri(ORTAK)), 1)

    def test_gonderilen_eposta_ve_baska_tur_iletisim_islenmez(self):
        ad = self.frappe_adi("CRM Lead", "ADY-0001")
        self.iletisim_ekle("aday01@ornek.test", reference_doctype="CRM Lead", reference_name=ad, sent_or_received="Sent")
        self.iletisim_ekle(
            "aday01@ornek.test", reference_doctype="CRM Lead", reference_name=ad, communication_medium="Phone"
        )
        self.assertEqual(self.yanit_olaylari(ORTAK, kayitlar.aday_getir, "ADY-0001"), [])
        self.assertEqual(self.yanit_bildirimleri(ORTAK), [])

    def test_kendi_kullanicimizin_epostasi_musteri_yaniti_sayilmaz(self):
        self.iletisim_ekle(
            BASKA_ORTAK, reference_doctype="CRM Lead", reference_name=self.frappe_adi("CRM Lead", "ADY-0001")
        )
        self.assertEqual(self.yanit_bildirimleri(ORTAK), [])


class TestGonderenAdresi(GelenEpostaTesti):
    """Frappe e-postayı bir kayda bağlamamıştır. Kayıt gönderenin adresinden bulunur."""

    def test_adayin_adresi_eslesir(self):
        self.iletisim_ekle("aday02@ornek.test")
        self.assertEqual(len(self.yanit_olaylari(ORTAK, kayitlar.aday_getir, "ADY-0002")), 1)
        self.assertEqual(
            [(s["cumle"], s["kayit_kodu"]) for s in self.yanit_bildirimleri(ORTAK)],
            [("Mehmet Öztürk adlı müşteri e-postanızı yanıtladı.", "ADY-0002")],
        )

    def test_kisinin_adresi_eslesir_ve_ad_soyad_bicimindeki_gonderen_okunur(self):
        self.iletisim_ekle("Onur Ege <KISI06@ornek.test>", alici=LIDER)
        self.ol(LIDER)
        akis = [h for h in kayitlar.kisi_getir(self.b, "KSI-0006")["hareketler"] if "yanıtladı" in h["cumle"]]
        self.assertEqual(len(akis), 1)
        self.assertEqual(
            [(s["cumle"], s["kayit_turu"], s["kayit_kodu"]) for s in self.yanit_bildirimleri(LIDER)],
            [("Onur Ege adlı müşteri e-postanızı yanıtladı.", "kisi", "KSI-0006")],
        )

    def test_taninmayan_gonderende_hicbir_sey_olmaz(self):
        hareket = frappe.db.count("SP CRM Hareket")
        bildirimler = frappe.db.count("SP CRM Bildirim")
        belge = self.iletisim_ekle("kimse@baska-alan.test")
        self.assertTrue(frappe.db.exists("Communication", belge.name))
        self.assertEqual(frappe.db.count("SP CRM Hareket"), hareket)
        self.assertEqual(frappe.db.count("SP CRM Bildirim"), bildirimler)

    def test_baska_ortak_bildirim_almaz_ve_olayi_goremez(self):
        self.iletisim_ekle("aday02@ornek.test")
        self.assertEqual(self.yanit_bildirimleri(BASKA_ORTAK), [])
        self.assertEqual(self.yanit_bildirimleri(LIDER), [])
        self.ol(BASKA_ORTAK)
        self.hata(404, kayitlar.aday_getir, "ADY-0002")
        # Bildirim uçtan da okunur. Başka ortağın listesi boştur.
        frappe.set_user(BASKA_ORTAK)
        durum, govde, _ = sinama.cagir("GET", "crm/bildirimler")
        self.assertEqual(durum, 200)
        self.assertEqual([s for s in govde["okunmamis"] if s["tur"] == "musteri-yaniti"], [])

    def test_ayni_adres_iki_ortakta_varsa_yalniz_epostanin_gittigi_ortak_haber_alir(self):
        frappe.set_user("Administrator")
        frappe.get_doc(
            {
                "doctype": "CRM Lead",
                "first_name": "Mehmet",
                "last_name": "Öztürk",
                "email": "aday02@ornek.test",
                "lead_owner": BASKA_ORTAK,
            }
        ).insert(ignore_permissions=True)
        self.iletisim_ekle("aday02@ornek.test", alici=ORTAK_ADRESI)
        self.assertEqual(len(self.yanit_bildirimleri(ORTAK)), 1)
        self.assertEqual(self.yanit_bildirimleri(BASKA_ORTAK), [])


class TestProjeKapsami(GelenEpostaTesti):
    """Aynı adres iki projede kayıtlıysa e-posta yalnız kendi projesindeki kayda yazılır."""

    def setUp(self):
        super().setUp()
        self.ikinci = sinama.ikinci_proje_kur()
        frappe.set_user("Administrator")
        frappe.get_doc(
            {
                "doctype": "CRM Lead",
                "first_name": "Mehmet",
                "last_name": "Öztürk",
                "email": "aday02@ornek.test",
                "lead_owner": self.ikinci["ortak"],
            }
        ).insert(ignore_permissions=True)

    def test_alici_birinci_projedeyse_ikinci_projenin_temsilcisi_haber_almaz(self):
        self.iletisim_ekle("aday02@ornek.test", alici=ORTAK_ADRESI)
        self.assertEqual(len(self.yanit_bildirimleri(ORTAK)), 1)
        self.assertEqual(self.yanit_bildirimleri(self.ikinci["ortak"]), [])
        self.assertEqual(self.yanit_bildirimleri(self.ikinci["sahip"]), [])

    def test_alici_ikinci_projedeyse_birinci_projenin_temsilcisi_haber_almaz(self):
        self.iletisim_ekle("aday02@ornek.test", alici=self.ikinci["ortak"])
        self.assertEqual(self.yanit_bildirimleri(ORTAK), [])
        self.assertEqual(len(self.yanit_bildirimleri(self.ikinci["ortak"])), 1)

    def test_alici_bilinmiyorsa_ve_adres_iki_projedeyse_hicbir_sey_yazilmaz(self):
        bildirimler = frappe.db.count("SP CRM Bildirim")
        hareket = frappe.db.count("SP CRM Hareket")
        self.iletisim_ekle("aday02@ornek.test", alici="satis@ornek.test")
        self.assertEqual(frappe.db.count("SP CRM Bildirim"), bildirimler)
        self.assertEqual(frappe.db.count("SP CRM Hareket"), hareket)


class TestDestekTalebi(GelenEpostaTesti):
    """Beklenen davranış ön yüzün örnek API testinden alındı. Kaynak: `crmDestek.test.ts`.

    Test adı: "müşteri yazınca talep açılır, sıra bize geçer ve sorumluya bildirim gider".
    Örnek veride TLP-0002 yanıtlanmıştır, sorumlusu örnek ortaktır ve konusu "Başlangıç paketinin fiyatı" olur.
    """

    def talep(self, kod: str) -> str:
        return str(frappe.db.get_value("HD Ticket", {"sp_kod": kod}, "name"))

    def musteri_yazar(self, kod: str, gonderen: str, metin: str = "Teşekkürler. Bir sorum daha var."):
        self.iletisim_ekle(gonderen, reference_doctype="HD Ticket", reference_name=self.talep(kod), content=metin)

    def test_musteri_yazinca_talep_acilir_sira_bize_gecer_ve_sorumluya_bildirim_gider(self):
        from sales_partner_core.crm import destek

        self.ol(ORTAK)
        self.assertEqual(destek.talep_getir(self.b, "TLP-0002")["talep"]["durum"], "yanitlandi")
        sayi_once = bildirim.bildirim_sayisi(self.b)["okunmamis_sayisi"]
        self.musteri_yazar("TLP-0002", "kisi02@ornek.test")
        self.ol(ORTAK)
        veri = destek.talep_getir(self.b, "TLP-0002")
        self.assertEqual([veri["talep"]["durum"], veri["talep"]["bekleyen"]], ["acik", "biz"])
        self.assertEqual([veri["akis"][-1]["tur"], veri["akis"][-1]["siz"]], ["musteri", False])
        ilk = bildirim.bildirim_listesi(self.b)["okunmamis"][0]
        self.assertEqual(
            [ilk["tur"], ilk["kayit_turu"], ilk["kayit_kodu"], ilk["cumle"]],
            ["musteri-yaniti", "talep", "TLP-0002", "Müşteri “Başlangıç paketinin fiyatı” talebine yanıt yazdı."],
        )
        self.assertEqual(bildirim.bildirim_sayisi(self.b)["okunmamis_sayisi"], sayi_once + 1)
        # Her yeni müşteri yanıtı menüdeki sayıyı bir artırır.
        self.musteri_yazar("TLP-0002", "kisi02@ornek.test", "Bir şey daha soracağım.")
        self.ol(ORTAK)
        self.assertEqual(bildirim.bildirim_sayisi(self.b)["okunmamis_sayisi"], sayi_once + 2)
        # Başka ortak bildirim almaz.
        self.assertEqual(self.yanit_bildirimleri(BASKA_ORTAK), [])

    def test_talebi_acan_ilk_eposta_yanit_sayilmaz(self):
        frappe.set_user("Administrator")
        belge = frappe.get_doc(
            {"doctype": "HD Ticket", "subject": "E-postayla gelen talep", "description": "<p>Merhaba</p>", "raised_by": "aday05@ornek.test"}
        ).insert()
        from sales_partner_core.crm import destek

        # Talebin sorumlusu vardır. Yine de talebi açan e-posta bildirim üretmez.
        destek.sorumlu_yaz(str(belge.name), ORTAK, ORTAK, "Destek talebi")
        bildirimler = frappe.db.count("SP CRM Bildirim")
        self.iletisim_ekle("aday05@ornek.test", reference_doctype="HD Ticket", reference_name=str(belge.name))
        self.assertEqual(frappe.db.count("SP CRM Bildirim"), bildirimler)
        # Aynı talebe sonradan gelen e-posta yanıttır.
        frappe.db.set_value("HD Ticket", belge.name, "creation", "2026-11-17 09:00:00", update_modified=False)
        self.iletisim_ekle("aday05@ornek.test", reference_doctype="HD Ticket", reference_name=str(belge.name))
        # Bildirim yazılırken alıcının görev hatırlatmaları da üretilir. Bu yüzden yalnız yanıt bildirimi sayılır.
        yanitlar = self.yanit_bildirimleri(ORTAK)
        self.assertEqual([(s["kayit_turu"], s["cumle"]) for s in yanitlar], [("talep", "Müşteri “E-postayla gelen talep” talebine yanıt yazdı.")])

    def test_sorumlusu_olmayan_talepte_bildirim_yazilmaz_ama_talep_acilir(self):
        # TLP-0007 talebinin sorumlusu yoktur.
        bildirimler = frappe.db.count("SP CRM Bildirim")
        self.musteri_yazar("TLP-0007", "aday05@ornek.test")
        self.assertEqual(frappe.db.count("SP CRM Bildirim"), bildirimler)


class TestHataDayanikliligi(GelenEpostaTesti):
    def test_islem_hata_verirse_eposta_yine_kaydedilir_ve_hata_kaydi_yazilir(self):
        hata_kayitlari = frappe.db.count("Error Log")
        with patch.object(gelen_eposta.bildirim, "bildirim_yaz", side_effect=RuntimeError("deneme hatası")):
            belge = self.iletisim_ekle(
                "aday01@ornek.test",
                reference_doctype="CRM Lead",
                reference_name=self.frappe_adi("CRM Lead", "ADY-0001"),
            )
        self.assertTrue(frappe.db.exists("Communication", belge.name))
        self.assertEqual(frappe.db.count("Error Log"), hata_kayitlari + 1)
        # Yarım kalan yazı geri alınır. Geçmişe olay yazılmaz.
        self.assertEqual(self.yanit_olaylari(ORTAK, kayitlar.aday_getir, "ADY-0001"), [])

    def test_kanca_hooks_dosyasina_baglidir(self):
        kancalar = frappe.get_hooks("doc_events").get("Communication", {}).get("after_insert", [])
        self.assertIn("sales_partner_core.crm.gelen_eposta.iletisim_eklendi", kancalar)
