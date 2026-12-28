"""Yeni kişi ve yeni kurum eklemenin, bir de kişinin kurumunu değiştirmenin testleri.

Kabul cümlesi: Kullanıcı kişiyi ve kurumu dosya yüklemeden, formla ekler. Benzer kayıt varsa önce onu görür.
Kişinin kurumunu düzenleme formundan seçer. İstekler gerçek yönlendiriciden geçer.
"""

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm.test_ayar_yalitimi import AyarYalitimTesti
from sales_partner_core.crm.test_crm import MUHASEBE, ORTAK, SAHIP, CrmTesti

KISI = {"ad": "Deniz Aktaş", "unvan": "Satın alma uzmanı", "telefon": "+90 555 111 22 33", "eposta": "deniz@akin.test"}
KURUM = {"ad": "Yeni Ticaret", "sektor": "Ticaret", "sehir": "Adana"}


class EklemeTesti(CrmTesti):
    def istek(self, kullanici: str, yontem: str, yol: str, govde=None, sorgu=None):
        frappe.set_user(kullanici)
        durum, yanit, _ = sinama.cagir(yontem, yol, govde, sorgu)
        return durum, yanit


class TestKisiEkleme(EklemeTesti):
    def test_ortak_kisiyi_kurumuyla_ekler(self):
        durum, yanit = self.istek(ORTAK, "POST", "crm/kisiler", {"alanlar": {**KISI, "kurum_kodu": "KRM-0001"}})
        self.assertEqual(durum, 201, yanit)
        kisi = yanit["kisi"]
        self.assertEqual([kisi[a] for a in KISI], list(KISI.values()))
        self.assertEqual(kisi["kurum_adi"], "Akın Mobilya")
        belge = frappe.db.get_value("Contact", {"sp_kod": kisi["kod"]}, ["sp_sahip", "company_name"], as_dict=True)
        self.assertEqual([belge.sp_sahip, belge.company_name], [ORTAK, "Akın Mobilya"])
        _, kayit = self.istek(SAHIP, "GET", "crm/denetim-kaydi")
        self.assertIn("“Deniz Aktaş” adlı kişi kaydını ekledi.", kayit["kayitlar"][0]["cumle"])

    def test_yonetim_temsilci_secer_ve_temsilci_haber_alir(self):
        durum, yanit = self.istek(SAHIP, "POST", "crm/kisiler", {"alanlar": KISI})
        self.assertEqual([durum, yanit["kod"], yanit["mesaj"]], [400, "alan-gecersiz", "Satış temsilcisi alanını doldurun."])
        durum, yanit = self.istek(SAHIP, "POST", "crm/kisiler", {"alanlar": {**KISI, "sahip_kodu": "istoc-cozum-05"}})
        self.assertEqual(durum, 201, yanit)
        cumleler = [s["cumle"] for s in self.istek(ORTAK, "GET", "crm/bildirimler")[1]["okunmamis"]]
        self.assertTrue(any("“Deniz Aktaş” adlı kişiyi sizin adınıza kaydetti." in c for c in cumleler), cumleler)

    def test_benzer_kisi_onaysiz_eklenmez(self):
        benzer = {"ad": "Başka Biri", "eposta": "KISI01@ornek.test"}
        durum, yanit = self.istek(ORTAK, "POST", "crm/mukerrer-denetimi", {"kayit_turu": "kisi", "alanlar": benzer})
        self.assertEqual([durum, yanit["eslesmeler"][0]["kayit_kodu"]], [200, "KSI-0001"])
        durum, yanit = self.istek(ORTAK, "POST", "crm/kisiler", {"alanlar": benzer})
        self.assertEqual([durum, yanit["kod"]], [409, "mukerrer"])
        durum, _ = self.istek(ORTAK, "POST", "crm/kisiler", {"alanlar": benzer, "mukerrer_onayi": True})
        self.assertEqual(durum, 201)

    def test_ayni_kurumda_ayni_adli_kisi_de_benzerdir(self):
        alanlar = {"ad": "selin akın", "kurum_kodu": "KRM-0001"}
        durum, yanit = self.istek(ORTAK, "POST", "crm/kisiler", {"alanlar": alanlar})
        self.assertEqual([durum, yanit["kod"]], [409, "mukerrer"])

    def test_salt_okur_rol_ve_gecersiz_alan_reddedilir(self):
        self.assertEqual(self.istek(MUHASEBE, "POST", "crm/kisiler", {"alanlar": KISI})[0], 403)
        for alanlar, cumle in (
            ({}, "Ad ve soyad alanını doldurun."),
            ({**KISI, "eposta": "adres-degil"}, "E-posta alanını düzeltin."),
            ({**KISI, "kurum_kodu": "KRM-9999"}, "Kurum alanını düzeltin."),
        ):
            durum, yanit = self.istek(ORTAK, "POST", "crm/kisiler", {"alanlar": alanlar})
            self.assertEqual([durum, yanit["mesaj"]], [400, cumle])
        self.assertEqual(self.istek(ORTAK, "POST", "crm/kisiler", {"alanlar": KISI, "mukerrer_onayi": True})[0], 201)


class TestKurumEkleme(EklemeTesti):
    def test_ortak_kurum_ekler(self):
        durum, yanit = self.istek(ORTAK, "POST", "crm/kurumlar", {"alanlar": KURUM})
        self.assertEqual(durum, 201, yanit)
        self.assertEqual([yanit["kurum"][a] for a in KURUM], list(KURUM.values()))
        sahip = frappe.db.get_value("CRM Organization", {"sp_kod": yanit["kurum"]["kod"]}, "sp_sahip")
        self.assertEqual(sahip, ORTAK)

    def test_ayni_adli_kurum_once_sorulur_sonra_ikinci_kez_acilmaz(self):
        benzer = {**KURUM, "ad": "akın mobilya"}
        durum, yanit = self.istek(ORTAK, "POST", "crm/mukerrer-denetimi", {"kayit_turu": "kurum", "alanlar": benzer})
        self.assertEqual([e["kayit_kodu"] for e in yanit["eslesmeler"]], ["KRM-0001"])
        self.assertEqual(self.istek(ORTAK, "POST", "crm/kurumlar", {"alanlar": benzer})[1]["kod"], "mukerrer")
        durum, yanit = self.istek(ORTAK, "POST", "crm/kurumlar", {"alanlar": benzer, "mukerrer_onayi": True})
        # Ad bir kez sorumlunun koduyla açılır. İkinci denemede o ad da doludur.
        self.assertEqual(durum, 201, yanit)
        durum, yanit = self.istek(ORTAK, "POST", "crm/kurumlar", {"alanlar": benzer, "mukerrer_onayi": True})
        self.assertEqual([durum, yanit["kod"]], [409, "kurum-adi-dolu"])

    def test_yetkisiz_ve_eksik_istek_reddedilir(self):
        self.assertEqual(self.istek(MUHASEBE, "POST", "crm/kurumlar", {"alanlar": KURUM})[0], 403)
        durum, yanit = self.istek(ORTAK, "POST", "crm/kurumlar", {"alanlar": {"ad": "Yarım"}})
        self.assertEqual([durum, yanit["mesaj"]], [400, "Sektör alanını doldurun."])
        durum, yanit = self.istek(ORTAK, "POST", "crm/mukerrer-denetimi", {"kayit_turu": "gorev", "alanlar": {}})
        self.assertEqual([durum, yanit["kod"]], [400, "tur-gecersiz"])


class TestKisininKurumu(EklemeTesti):
    def kisi(self) -> dict:
        return self.istek(ORTAK, "GET", "crm/kisiler/KSI-0001")[1]["kisi"]

    def yaz(self, ek: dict):
        kisi = self.kisi()
        alanlar = {**{a: kisi["form_degerleri"].get(a) for a in ("ad", "unvan", "telefon", "eposta")}, **ek}
        return self.istek(ORTAK, "PATCH", "crm/kisiler/KSI-0001", {"alanlar": alanlar, "surum": kisi["surum"]})

    def test_kurum_secilir_degisir_ve_kaldirilir(self):
        sema = self.istek(ORTAK, "GET", "crm/sema/kisi-duzenle")[1]["sema"]["properties"]["kurum_kodu"]
        self.assertIn("KRM-0002", sema["enum"])
        self.assertEqual(self.kisi()["form_degerleri"]["kurum_kodu"], "KRM-0001")
        durum, yanit = self.yaz({"kurum_kodu": "KRM-0002"})
        self.assertEqual([durum, yanit["kisi"]["kurum_kodu"]], [200, "KRM-0002"])
        self.assertEqual(self.yaz({"kurum_kodu": None})[1]["kisi"]["kurum_kodu"], None)

    def test_kurum_gonderilmezse_degismez_yabanci_kurum_reddedilir(self):
        self.assertEqual(self.yaz({})[1]["kisi"]["kurum_kodu"], "KRM-0001")
        durum, yanit = self.yaz({"kurum_kodu": "KRM-0005"})
        self.assertEqual([durum, yanit["mesaj"]], [400, "Kurum alanını düzeltin."])
        self.assertEqual(self.kisi()["kurum_kodu"], "KRM-0001")


class TestProjeAyrimi(AyarYalitimTesti):
    def test_yeni_kayit_yalniz_oturumdaki_projede_gorunur(self):
        kisi = self.ekle(self.ortak2, "crm/kisiler", {"alanlar": KISI})["kisi"]
        kurum = self.ekle(self.ortak2, "crm/kurumlar", {"alanlar": KURUM})["kurum"]
        for yol, kod in (("kisiler", kisi["kod"]), ("kurumlar", kurum["kod"])):
            self.assertEqual(self.istek(self.sahip2, "GET", f"crm/{yol}/{kod}")[0], 200)
            self.assertEqual(self.istek(SAHIP, "GET", f"crm/{yol}/{kod}")[0], 404)
        # Başka projenin kaydı benzer diye gösterilmez.
        durum, yanit = self.istek(ORTAK, "POST", "crm/mukerrer-denetimi", {"kayit_turu": "kisi", "alanlar": KISI})
        self.assertEqual([durum, yanit["eslesmeler"]], [200, []])
