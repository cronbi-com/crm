"""Frappe'nin kendi yollarında proje yalıtımının testleri.

Kabul cümlesi: Proje kullanıcısı, öteki projenin CRM kaydını Frappe'nin kendi adreslerinden de
okuyamaz, listeleyemez, arayamaz, değiştiremez, silemez, yeniden adlandıramaz, paylaşamaz ve atayamaz.
Örnek adresler: `/api/resource/CRM Lead`, `frappe.client.get_list`, `frappe.desk.reportview.get`.
Proje kullanıcısı profili olan kullanıcıdır ya da profili olmayan CRM rollü kullanıcıdır.

Çok projeli sitede istek kuralı bu adreslerin çoğunu proje kullanıcısına zaten kapatır.
İzin kancaları ikinci katmandır. Bu dosya o katmanı ve istek kuralının kararını süreç içinde dener.

Satış rolleri (`Sales Manager`, `Sales User`) bu tabloları Frappe'nin kendi izinleriyle okur.
Proje kuralını `crm/proje_izni.py` dosyasındaki Frappe kancaları uygular.
Kancalar yalnız daraltır. Proje kullanıcısı olmayan kullanıcıda görüş bildirmez.

Testler Frappe'nin uçlarının çağırdığı işlevleri kullanıcının kimliğiyle çağırır.
Gerçek HTTP isteğiyle yapılan testler `test_frappe_yollari_http.py` dosyasındadır.
Her olumsuz beklentinin yanında olumlu bir satır vardır.
"""

import json
from unittest.mock import patch

import frappe
import frappe.share
from frappe.desk.form import assign_to
from frappe.desk.form.load import getdoc
from frappe.desk.reportview import get as rapor_listesi
from frappe.desk.reportview import get_count as rapor_sayisi
from frappe.desk.search import search_link

from sales_partner_core.crm import proje_izni
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, OPERASYON, ORTAK, SAHIP
from sales_partner_core.crm.test_proje_yalitimi import YalitimTesti

DESTEK = "destek@ornek.test"
BIRINCI_PROJE = (SAHIP, MUHASEBE, OPERASYON, LIDER, ORTAK)
# Sözleşme kodu -> tablo. Kayıtların Frappe adı `sp_kod` alanından bulunur.
TABLOLAR = {
    "aday": "CRM Lead",
    "firsat": "CRM Deal",
    "kisi": "Contact",
    "kurum": "CRM Organization",
    "gorev": "CRM Task",
    "not": "FCRM Note",
}
# Birinci projenin örnek kayıtları. Sahibi `istoc-cozum-05` ortağıdır.
BIRINCI_KODLAR = {
    "aday": "ADY-0001",
    "firsat": "FRS-0001",
    "kisi": "KSI-0001",
    "kurum": "KRM-0001",
    "gorev": "GRV-0001",
    "not": "NOT-0001",
}


def ad(tablo: str, kod: str) -> str:
    sonuc = frappe.db.get_value(tablo, {"sp_kod": kod}, "name")
    assert sonuc, f"{tablo} {kod} bulunamadı."
    return sonuc


class FrappeYoluTesti(YalitimTesti):
    """İki projenin kayıt adlarını hazırlar. `self.ikinci_adlar` ikinci projenin, `self.birinci_adlar` birincinin."""

    def setUp(self):
        super().setUp()
        frappe.set_user("Administrator")
        self.ikinci_adlar = {tur: ad(tablo, self.kodlar[tur]) for tur, tablo in TABLOLAR.items()}
        self.birinci_adlar = {tur: ad(tablo, BIRINCI_KODLAR[tur]) for tur, tablo in TABLOLAR.items()}
        self.sahip2, self.ortak2 = self.ikinci["sahip"], self.ikinci["ortak"]
        proje_izni.onbellegi_temizle()

    def tearDown(self):
        frappe.local.form_dict = frappe._dict()
        proje_izni.onbellegi_temizle()
        super().tearDown()
        # Bazı testler kullanıcıya geçici rol verir. Rol geri alınır ama rol önbelleği Redis'te kalır.
        # Önbellek burada boşaltılır. Böylece geçici rol sonraki teste ve çalışan siteye taşınmaz.
        for kullanici in (self.sahip2, self.ortak2):
            frappe.clear_cache(user=kullanici)

    def ol(self, kullanici: str):
        frappe.set_user(kullanici)
        # Her HTTP isteği kullanıcının projesini yeniden okur. Test bunu taklit eder.
        proje_izni.onbellegi_temizle()

    def liste(self, kullanici: str, tablo: str, **girdiler) -> list[str]:
        self.ol(kullanici)
        return frappe.get_list(tablo, pluck="name", limit=0, **girdiler)

    def yonler(self):
        """(kullanıcılar, kendi adları, yabancı adlar) üçlüleri: önce birinci proje, sonra ikinci proje."""
        return (
            (BIRINCI_PROJE, self.birinci_adlar, self.ikinci_adlar),
            ((self.sahip2, self.ortak2), self.ikinci_adlar, self.birinci_adlar),
        )


class TestListeYollari(FrappeYoluTesti):
    def test_liste_sorgusu_oteki_projenin_satirini_vermez(self):
        for kullanicilar, kendi, yabanci in self.yonler():
            for kullanici in kullanicilar:
                for tur, tablo in TABLOLAR.items():
                    adlar = self.liste(kullanici, tablo)
                    self.assertNotIn(yabanci[tur], adlar, f"{kullanici} {tablo}")
                    self.assertEqual(self.liste(kullanici, tablo, filters={"name": yabanci[tur]}), [], f"{kullanici} {tablo}")
        # Olumlu satır: işletme sahibi kendi projesinin kaydını her tabloda görür.
        for sahip, kendi in ((SAHIP, self.birinci_adlar), (self.sahip2, self.ikinci_adlar)):
            for tur, tablo in TABLOLAR.items():
                self.assertIn(kendi[tur], self.liste(sahip, tablo), f"{sahip} {tablo}")
        # Yönetici bütün projeleri görür. Kanca yöneticide görüş bildirmez.
        for tur, tablo in TABLOLAR.items():
            adlar = self.liste("Administrator", tablo)
            self.assertIn(self.birinci_adlar[tur], adlar)
            self.assertIn(self.ikinci_adlar[tur], adlar)

    def test_frappe_nin_liste_sayim_arama_ve_rapor_uclari_oteki_projeyi_vermez(self):
        for kullanicilar, kendi, yabanci in self.yonler():
            kullanici = kullanicilar[0]
            for tur, tablo in TABLOLAR.items():
                self.ol(kullanici)
                suzgec = {"name": yabanci[tur]}
                self.assertEqual(frappe.client.get_list(tablo, filters=suzgec), [], f"{kullanici} {tablo}")
                self.assertEqual(frappe.client.get_count(tablo, filters=suzgec), 0, f"{kullanici} {tablo}")
                self.assertFalse(frappe.client.get_value(tablo, "name", suzgec), f"{kullanici} {tablo}")
                # Rapor görünümü ve sayımı.
                frappe.local.form_dict = frappe._dict(doctype=tablo, fields=json.dumps(["name"]), filters=json.dumps([[tablo, "name", "=", yabanci[tur]]]))
                sonuc = rapor_listesi()
                self.assertFalse(sonuc.get("values") if isinstance(sonuc, dict) else sonuc, f"{kullanici} {tablo}")
                frappe.local.form_dict = frappe._dict(doctype=tablo, fields="[]", filters=json.dumps([[tablo, "name", "=", yabanci[tur]]]))
                self.assertEqual(rapor_sayisi(), 0, f"{kullanici} {tablo}")
                frappe.local.form_dict = frappe._dict()
                # Bağlantı alanının araması.
                bulunan = [str(s["value"]) for s in search_link(tablo, str(yabanci[tur]), page_length=50)]
                self.assertNotIn(str(yabanci[tur]), bulunan, f"{kullanici} {tablo}")
                # Olumlu satır: kendi kaydını sayar ve arar.
                self.assertEqual(frappe.client.get_count(tablo, filters={"name": kendi[tur]}), 1, f"{kullanici} {tablo}")
                bulunan = [str(s["value"]) for s in search_link(tablo, str(kendi[tur]), page_length=50)]
                self.assertIn(str(kendi[tur]), bulunan, f"{kullanici} {tablo}")

    def test_frappe_crm_in_kendi_liste_ucu_da_oteki_projeyi_vermez(self):
        from crm.api.doc import get_data

        for kullanicilar, kendi, yabanci in self.yonler():
            self.ol(kullanicilar[0])
            for tur in ("aday", "firsat"):
                veri = get_data(TABLOLAR[tur], {}, "modified desc", page_length=500, view={"type": "list"})
                adlar = [s["name"] for s in veri["data"]]
                self.assertNotIn(yabanci[tur], adlar, f"{kullanicilar[0]} {tur}")
                self.assertIn(kendi[tur], adlar, f"{kullanicilar[0]} {tur}")


class TestKayitYollari(FrappeYoluTesti):
    def test_oteki_projenin_kaydi_okunamaz_degistirilemez_ve_silinemez(self):
        for kullanicilar, kendi, yabanci in self.yonler():
            for kullanici in kullanicilar:
                self.ol(kullanici)
                for tur, tablo in TABLOLAR.items():
                    for izin in ("read", "write", "delete", "share"):
                        self.assertFalse(frappe.has_permission(tablo, izin, doc=yabanci[tur]), f"{kullanici} {tablo} {izin}")
                    with self.assertRaises(frappe.PermissionError, msg=f"{kullanici} {tablo}"):
                        frappe.client.get(tablo, yabanci[tur])
                    with self.assertRaises(frappe.PermissionError, msg=f"{kullanici} {tablo}"):
                        getdoc(tablo, str(yabanci[tur]))
        # Olumlu satır: işletme sahibi kendi projesinin kaydını okur.
        for sahip, kendi in ((SAHIP, self.birinci_adlar), (self.sahip2, self.ikinci_adlar)):
            self.ol(sahip)
            for tur, tablo in TABLOLAR.items():
                self.assertTrue(frappe.has_permission(tablo, "read", doc=kendi[tur]), f"{sahip} {tablo}")
                self.assertEqual(frappe.client.get(tablo, kendi[tur])["name"], kendi[tur])

    def test_frappe_nin_yazma_uclari_oteki_projenin_kaydini_degistiremez(self):
        alanlar = {"aday": "sp_ihtiyac", "firsat": "sp_ihtiyac", "kisi": "designation", "kurum": "sp_sehir", "gorev": "title", "not": "title"}
        for kullanicilar, kendi, yabanci in self.yonler():
            sahip = kullanicilar[0]
            for tur, tablo in TABLOLAR.items():
                once = frappe.db.get_value(tablo, yabanci[tur], [alanlar[tur], "modified"])
                self.ol(sahip)
                with self.assertRaises(frappe.PermissionError, msg=f"{sahip} set_value {tablo}"):
                    frappe.client.set_value(tablo, yabanci[tur], alanlar[tur], "Sızma denemesi")
                with self.assertRaises(frappe.PermissionError, msg=f"{sahip} save {tablo}"):
                    belge = frappe.get_doc(tablo, yabanci[tur]).as_dict()
                    frappe.client.save({**belge, alanlar[tur]: "Sızma denemesi"})
                with self.assertRaises(frappe.PermissionError, msg=f"{sahip} delete {tablo}"):
                    frappe.client.delete(tablo, yabanci[tur])
                frappe.set_user("Administrator")
                self.assertEqual(frappe.db.get_value(tablo, yabanci[tur], [alanlar[tur], "modified"]), once, f"{sahip} {tablo}")
        # Olumlu satır: işletme sahibi kendi adayını Frappe'nin ucundan değiştirir.
        self.ol(self.sahip2)
        frappe.client.set_value("CRM Lead", self.ikinci_adlar["aday"], "sp_ihtiyac", "Kendi projesinin notu")
        self.assertEqual(frappe.db.get_value("CRM Lead", self.ikinci_adlar["aday"], "sp_ihtiyac"), "Kendi projesinin notu")

    def test_kayit_baska_projeye_tasinamaz_ve_sahibi_degistirilerek_ele_gecirilemez(self):
        # Kendi kaydını öteki projenin kullanıcısına devretmek: kayıt öteki projeye geçerdi.
        self.ol(self.sahip2)
        with self.assertRaises(frappe.PermissionError):
            frappe.client.set_value("CRM Lead", self.ikinci_adlar["aday"], "lead_owner", ORTAK)
        with self.assertRaises(frappe.PermissionError):
            frappe.client.set_value("CRM Organization", self.ikinci_adlar["kurum"], "sp_sahip", ORTAK)
        # Öteki projenin kaydını kendine devretmek: kanca kaydın saklı hâline de bakar.
        with self.assertRaises(frappe.PermissionError):
            frappe.client.set_value("CRM Lead", self.birinci_adlar["aday"], "lead_owner", self.sahip2)
        with self.assertRaises(frappe.PermissionError):
            frappe.client.set_value("CRM Deal", self.birinci_adlar["firsat"], "deal_owner", self.ortak2)
        # Görevi ve notu öteki projenin kaydına bağlamak.
        with self.assertRaises(frappe.PermissionError):
            frappe.client.set_value("CRM Task", self.ikinci_adlar["gorev"], "reference_docname", self.birinci_adlar["aday"])
        frappe.set_user("Administrator")
        self.assertEqual(frappe.db.get_value("CRM Lead", self.birinci_adlar["aday"], "lead_owner"), ORTAK)
        self.assertEqual(frappe.db.get_value("CRM Lead", self.ikinci_adlar["aday"], "lead_owner"), self.ortak2)
        # Olumlu satır: işletme sahibi adayı kendi projesindeki ortağa devreder.
        self.ol(self.sahip2)
        frappe.client.set_value("CRM Lead", self.ikinci_adlar["aday"], "lead_owner", self.ortak2)

    def test_oteki_projenin_kaydina_bagli_satir_eklenemez(self):
        yabanci_aday = self.birinci_adlar["aday"]
        self.ol(self.sahip2)
        for belge in (
            {"doctype": "FCRM Note", "title": "Sızma", "content": "Sızma", "reference_doctype": "CRM Lead", "reference_docname": yabanci_aday},
            {"doctype": "CRM Task", "title": "Sızma", "reference_doctype": "CRM Lead", "reference_docname": yabanci_aday},
            {"doctype": "ToDo", "description": "Sızma", "reference_type": "CRM Lead", "reference_name": yabanci_aday},
            {"doctype": "CRM Lead", "first_name": "Sızma", "lead_owner": ORTAK},
            # `upload_file` ucu dosyayı bu kayıtla ekler. Öteki projenin kaydına dosya ve yorum bağlanamaz.
            {"doctype": "File", "file_name": "sizma.txt", "content": "Sızma", "is_private": 1, "attached_to_doctype": "CRM Lead", "attached_to_name": yabanci_aday},
            {"doctype": "Comment", "comment_type": "Comment", "content": "Sızma", "reference_doctype": "CRM Lead", "reference_name": yabanci_aday},
        ):
            with self.assertRaises(frappe.PermissionError, msg=belge["doctype"]):
                frappe.client.insert(belge)
        # Aynı kararı kanca kendi başına da verir. Bu satırlar Frappe'nin öteki denetimlerine bağlı değildir.
        kendi_aday = self.ikinci_adlar["aday"]
        for tablo, (tablo_alani, ad_alani) in proje_izni.GENEL_TABLOLAR.items():
            yabanci_satir = frappe.new_doc(tablo, **{tablo_alani: "CRM Lead", ad_alani: yabanci_aday})
            kendi_satir = frappe.new_doc(tablo, **{tablo_alani: "CRM Lead", ad_alani: kendi_aday})
            self.assertIs(proje_izni.kayit_izni(yabanci_satir, "create", self.sahip2), False, tablo)
            self.assertIsNone(proje_izni.kayit_izni(kendi_satir, "create", self.sahip2), tablo)
        frappe.set_user("Administrator")
        self.assertFalse(frappe.db.exists("File", {"attached_to_doctype": "CRM Lead", "attached_to_name": yabanci_aday, "file_name": "sizma.txt"}))
        self.ol(self.sahip2)
        # Olumlu satır: kendi adayına dosya bağlar.
        dosya = frappe.client.insert(
            {"doctype": "File", "file_name": "kendi.txt", "content": "Kendi", "is_private": 1, "attached_to_doctype": "CRM Lead", "attached_to_name": self.ikinci_adlar["aday"]}
        )
        self.assertTrue(dosya["name"])
        # Olumlu satır: kendi adayına not ekler.
        eklenen = frappe.client.insert(
            {"doctype": "FCRM Note", "title": "Kendi notu", "content": "Not", "reference_doctype": "CRM Lead", "reference_docname": self.ikinci_adlar["aday"]}
        )
        self.assertTrue(eklenen["name"])

    def test_kayit_oteki_projeyle_paylasilamaz_ve_oteki_projeye_atanamaz(self):
        kendi, yabanci = self.ikinci_adlar["aday"], self.birinci_adlar["aday"]
        self.ol(self.sahip2)
        # Öteki projenin kaydını kendisiyle paylaşamaz.
        with self.assertRaises(frappe.PermissionError):
            frappe.share.add("CRM Lead", yabanci, self.sahip2, read=1)
        # Kendi kaydını öteki projenin kullanıcısıyla ya da herkesle paylaşamaz. Paylaşım proje kuralını aşardı.
        with self.assertRaises(frappe.PermissionError):
            frappe.share.add("CRM Lead", kendi, SAHIP, read=1)
        # Proje kullanıcısı olmayan biriyle de paylaşamaz. O kişi de projenin dışındadır.
        with self.assertRaises(frappe.PermissionError):
            frappe.share.add("CRM Lead", kendi, "Administrator", read=1)
        with self.assertRaises(frappe.PermissionError):
            frappe.share.add("CRM Lead", kendi, everyone=1, read=1)
        # Kendi kaydını öteki projenin kullanıcısına atayamaz. Atama kaydı o kullanıcıyla paylaşırdı.
        with self.assertRaises(frappe.PermissionError):
            assign_to.add({"doctype": "CRM Lead", "name": kendi, "assign_to": [SAHIP]})
        with self.assertRaises(frappe.PermissionError):
            assign_to.add({"doctype": "CRM Lead", "name": yabanci, "assign_to": [self.ortak2]})
        # Yapılacak iş kaydı da öteki projenin kullanıcısına açılamaz. Frappe CRM o kayıtta adayın sahibini değiştirir.
        with self.assertRaises(frappe.PermissionError):
            frappe.get_doc(
                {"doctype": "ToDo", "description": "Sızma", "reference_type": "CRM Lead", "reference_name": kendi, "allocated_to": SAHIP}
            ).insert(ignore_permissions=True)
        frappe.set_user("Administrator")
        self.assertEqual(frappe.db.get_value("CRM Lead", kendi, "lead_owner"), self.ortak2)
        self.assertFalse(frappe.db.exists("DocShare", {"share_doctype": "CRM Lead", "share_name": kendi, "user": SAHIP}))
        self.assertFalse(frappe.db.exists("DocShare", {"share_doctype": "CRM Lead", "share_name": yabanci, "user": self.sahip2}))
        self.assertNotIn(self.birinci_adlar["aday"], self.liste(self.sahip2, "CRM Lead"))
        # Olumlu satır: kendi projesindeki kullanıcıyla paylaşır.
        self.ol(self.sahip2)
        frappe.share.add("CRM Lead", kendi, self.ortak2, read=1)
        self.assertTrue(frappe.db.exists("DocShare", {"share_doctype": "CRM Lead", "share_name": kendi, "user": self.ortak2}))
        # Olumlu satır: kendi projesindeki kullanıcıya atar.
        assign_to.add({"doctype": "CRM Lead", "name": kendi, "assign_to": [self.ortak2]})
        self.assertTrue(frappe.db.exists("ToDo", {"reference_type": "CRM Lead", "reference_name": kendi, "allocated_to": self.ortak2}))

    def test_oteki_projenin_kurumu_yeniden_adlandirilamaz_ve_birlestirilemez(self):
        yabanci, kendi = self.birinci_adlar["kurum"], self.ikinci_adlar["kurum"]
        self.ol(self.sahip2)
        # Frappe yazma iznini kendisi de sorar. O denetim de bu kancadan geçer ve doğrulama hatası verir.
        with self.assertRaises((frappe.ValidationError, frappe.PermissionError)):
            frappe.client.rename_doc("CRM Organization", yabanci, "Sızma Kurumu")
        with self.assertRaises((frappe.ValidationError, frappe.PermissionError)):
            frappe.client.rename_doc("CRM Organization", kendi, yabanci, merge=True)
        frappe.set_user("Administrator")
        self.assertTrue(frappe.db.exists("CRM Organization", yabanci))
        self.assertTrue(frappe.db.exists("CRM Organization", kendi))


class BagliSatirTesti(FrappeYoluTesti):
    """İki projenin adayına bağlı yorum, iş, etiket, dosya, e-posta ve sürüm satırlarını kurar."""

    GENEL = ("Comment", "ToDo", "Tag Link", "File", "Communication", "Version")

    def satirlari_kur(self):
        frappe.set_user("Administrator")
        if not frappe.db.exists("Tag", "deneme"):
            frappe.get_doc({"doctype": "Tag", "name": "deneme"}).insert()
        self.satirlar = {}
        for proje, adlar in (("birinci", self.birinci_adlar), ("ikinci", self.ikinci_adlar)):
            aday = adlar["aday"]
            self.satirlar[proje] = {
                "Comment": frappe.get_doc(
                    {"doctype": "Comment", "comment_type": "Comment", "reference_doctype": "CRM Lead", "reference_name": aday, "content": f"{proje} yorum"}
                ).insert().name,
                "ToDo": frappe.get_doc(
                    {"doctype": "ToDo", "description": f"{proje} iş", "reference_type": "CRM Lead", "reference_name": aday}
                ).insert().name,
                "Tag Link": frappe.get_doc(
                    {"doctype": "Tag Link", "document_type": "CRM Lead", "document_name": aday, "tag": "deneme", "title": f"{proje} etiket", "parenttype": "CRM Lead", "parent": aday}
                ).insert().name,
                "File": frappe.get_doc(
                    {"doctype": "File", "file_name": f"{proje}.txt", "content": b"deneme", "is_private": 1, "attached_to_doctype": "CRM Lead", "attached_to_name": aday}
                ).insert().name,
                "Communication": frappe.get_doc(
                    {"doctype": "Communication", "communication_type": "Communication", "communication_medium": "Other", "subject": f"{proje} ileti", "content": "x", "reference_doctype": "CRM Lead", "reference_name": aday}
                ).insert().name,
                "Version": frappe.get_doc(
                    {"doctype": "Version", "ref_doctype": "CRM Lead", "docname": aday, "data": json.dumps({"changed": [["lead_name", "a", "b"]]})}
                ).insert().name,
            }
        # Görevin yorumu: iki kademe bağ. Yorum göreve, görev adaya bağlıdır.
        for proje, adlar in (("birinci", self.birinci_adlar), ("ikinci", self.ikinci_adlar)):
            self.satirlar[proje]["Gorev yorumu"] = frappe.get_doc(
                {"doctype": "Comment", "comment_type": "Comment", "reference_doctype": "CRM Task", "reference_name": adlar["gorev"], "content": f"{proje} görev yorumu"}
            ).insert().name
        # Hiçbir CRM kaydına bağlı olmayan satır. Kanca bu satırda görüş bildirmez.
        self.bagsiz = frappe.get_doc({"doctype": "Comment", "comment_type": "Comment", "reference_doctype": "User", "reference_name": "Administrator", "content": "bağsız"}).insert().name



class TestBagliSatirlar(BagliSatirTesti):
    """Yorum, dosya, yapılacak iş, etiket, sürüm ve e-posta satırı bağlı olduğu kaydın projesindedir."""

    def setUp(self):
        super().setUp()
        frappe.set_user("Administrator")
        # Bu tabloların bir kısmını satış rolü okuyamaz. Kanca rol genişlese de daraltmalıdır.
        # Bu yüzden ikinci projenin sahibine test süresince geniş roller verilir.
        frappe.get_doc("User", self.sahip2).add_roles("System Manager", "Agent")
        self.satirlari_kur()

    def test_bagli_satir_oteki_projede_listelenmez_ve_okunmaz(self):
        for tablo in ("Comment", "ToDo", "Tag Link", "File", "Communication", "Version"):
            adlar = self.liste(self.sahip2, tablo)
            self.assertIn(self.satirlar["ikinci"][tablo], adlar, tablo)
            self.assertNotIn(self.satirlar["birinci"][tablo], adlar, tablo)
            self.assertFalse(frappe.has_permission(tablo, "read", doc=self.satirlar["birinci"][tablo]), tablo)
            self.assertTrue(frappe.has_permission(tablo, "read", doc=self.satirlar["ikinci"][tablo]), tablo)
        yorumlar = self.liste(self.sahip2, "Comment")
        self.assertIn(self.satirlar["ikinci"]["Gorev yorumu"], yorumlar)
        self.assertNotIn(self.satirlar["birinci"]["Gorev yorumu"], yorumlar)
        # CRM kaydına bağlı olmayan satırda kanca görüş bildirmez. Satır eskisi gibi görünür.
        self.assertIn(self.bagsiz, yorumlar)

    def test_destek_talebi_ve_yazismalari_oteki_projede_gorunmez(self):
        frappe.set_user("Administrator")
        kendi = ad("HD Ticket", self.kodlar["talep"])
        yabanci = ad("HD Ticket", "TLP-0001")
        talepler = self.liste(self.sahip2, "HD Ticket")
        self.assertIn(kendi, [str(t) for t in talepler])
        self.assertNotIn(yabanci, [str(t) for t in talepler])
        self.assertFalse(frappe.has_permission("HD Ticket", "read", doc=yabanci))
        self.assertTrue(frappe.has_permission("HD Ticket", "read", doc=kendi))
        # Talebin yazışması ve ataması da talebin projesindedir.
        frappe.set_user("Administrator")
        yazisma = frappe.get_all("Communication", filters={"reference_doctype": "HD Ticket", "reference_name": yabanci}, pluck="name", limit=1)
        atama = frappe.get_all("ToDo", filters={"reference_type": "HD Ticket", "reference_name": yabanci}, pluck="name", limit=1)
        self.assertTrue(yazisma and atama)
        self.assertNotIn(yazisma[0], self.liste(self.sahip2, "Communication"))
        self.assertNotIn(atama[0], self.liste(self.sahip2, "ToDo"))
        self.assertFalse(frappe.has_permission("Communication", "read", doc=yazisma[0]))


class TestBagliSatirlarOlaganRolle(BagliSatirTesti):
    """Aynı denetim olağan satış rolleriyle. Kullanıcıya hiçbir ek rol verilmez."""

    def setUp(self):
        super().setUp()
        self.satirlari_kur()

    def kancasiz(self, tablo: str, ad: str) -> bool:
        """Proje kancası hiç olmasaydı kullanıcı bu satırı okur muydu?"""
        with patch.object(proje_izni, "kayit_izni", return_value=None):
            return bool(frappe.has_permission(tablo, "read", doc=ad))

    def test_satis_rolu_oteki_projenin_bagli_satirini_okuyamaz_ve_listeleyemez(self):
        okunan = 0
        for kullanici, kendi, yabanci in ((self.sahip2, "ikinci", "birinci"), (self.ortak2, "ikinci", "birinci"), (SAHIP, "birinci", "ikinci"), (ORTAK, "birinci", "ikinci")):
            self.assertNotIn("System Manager", frappe.get_roles(kullanici))
            for tablo in self.GENEL:
                self.ol(kullanici)
                self.assertFalse(frappe.has_permission(tablo, "read", doc=self.satirlar[yabanci][tablo]), f"{kullanici} {tablo}")
                if frappe.has_permission(tablo, "read"):
                    self.assertNotIn(self.satirlar[yabanci][tablo], frappe.get_list(tablo, pluck="name", limit=0), f"{kullanici} {tablo}")
                # Olumlu satır: kanca kendi projesinin satırında hiçbir şeyi değiştirmez.
                beklenen = self.kancasiz(tablo, self.satirlar[kendi][tablo])
                self.assertEqual(bool(frappe.has_permission(tablo, "read", doc=self.satirlar[kendi][tablo])), beklenen, f"{kullanici} {tablo}")
                okunan += beklenen
            # Görevin yorumu iki kademe bağlıdır.
            self.assertFalse(frappe.has_permission("Comment", "read", doc=self.satirlar[yabanci]["Gorev yorumu"]), kullanici)
            # CRM kaydına bağlı olmayan satırda kanca görüş bildirmez.
            self.assertEqual(bool(frappe.has_permission("Comment", "read", doc=self.bagsiz)), self.kancasiz("Comment", self.bagsiz), kullanici)
        # Satış rolleri bu satırların bir kısmını gerçekten okur. Olumlu satır boş kalmamalıdır.
        self.assertGreater(okunan, 0)

    def test_kanca_olmasa_satis_rolu_oteki_projenin_satirini_okurdu(self):
        # Bu test olumsuz beklentinin anlamlı olduğunu gösterir: reddeden kancadır, rolün izni değildir.
        self.ol(self.sahip2)
        okunan = [t for t in self.GENEL if self.kancasiz(t, self.satirlar["birinci"][t])]
        self.assertTrue(okunan, "Satış rolü hiçbir genel tabloyu okumuyor. Test bir şey kanıtlamıyor.")
        for tablo in okunan:
            self.assertFalse(frappe.has_permission(tablo, "read", doc=self.satirlar["birinci"][tablo]), tablo)


class TestKancaninSinirlari(FrappeYoluTesti):
    def profilsiz_kullanici(self, *roller: str, eposta: str = "profilsiz.satis@ornek.test") -> str:
        frappe.set_user("Administrator")
        kullanici = frappe.get_doc(
            {"doctype": "User", "email": eposta, "first_name": "Profilsiz", "send_welcome_email": 0, "enabled": 1}
        ).insert()
        if roller:
            kullanici.add_roles(*roller)
        frappe.clear_cache(user=eposta)
        return eposta

    def test_profili_olmayan_crm_rollu_kullanici_varsayilan_projenin_kullanicisidir(self):
        """Bu uygulamanın uçları profili olmayan CRM rollü kullanıcıyı varsayılan projeye bağlar. Kancalar da öyle yapar."""
        eposta = self.profilsiz_kullanici("Sales Manager")
        frappe.conf.sp_varsayilan_proje = "istoc"
        try:
            for tur, tablo in TABLOLAR.items():
                adlar = self.liste(eposta, tablo)
                self.assertNotIn(self.ikinci_adlar[tur], adlar, tablo)
                self.assertIs(proje_izni.kayit_izni(frappe.get_doc(tablo, self.ikinci_adlar[tur]), "read", eposta), False, tablo)
                # Olumlu satır: varsayılan projenin kaydını görür ve okur.
                self.assertIn(self.birinci_adlar[tur], adlar, tablo)
                self.assertIsNone(proje_izni.kayit_izni(frappe.get_doc(tablo, self.birinci_adlar[tur]), "read", eposta), tablo)
            # Varsayılan proje değişince aynı kullanıcı öteki projeyi görür.
            frappe.conf.sp_varsayilan_proje = "segika"
            adlar = self.liste(eposta, "CRM Deal")
            self.assertIn(self.ikinci_adlar["firsat"], adlar)
            self.assertNotIn(self.birinci_adlar["firsat"], adlar)
            # Varsayılan proje belirsizse hiçbir CRM kaydını görmez. Bağsız yorum görünür kalır.
            frappe.conf.sp_varsayilan_proje = None
            self.assertIsNone(proje_izni.varsayilan_proje())
            self.ol(eposta)
            self.assertEqual(proje_izni.sorgu_kosulu(eposta, doctype="CRM Lead"), "(1 = 0)")
            self.assertEqual(self.liste(eposta, "CRM Deal"), [])
            self.assertIs(proje_izni.kayit_izni(frappe.get_doc("CRM Deal", self.birinci_adlar["firsat"]), "read", eposta), False)
            yorum = frappe.get_doc({"doctype": "Comment", "comment_type": "Comment", "reference_doctype": "User", "reference_name": eposta, "content": "bağsız"}).insert(ignore_permissions=True)
            self.assertIsNone(proje_izni.kayit_izni(yorum, "read", eposta))
        finally:
            frappe.conf.sp_varsayilan_proje = None
        # Olumlu satır: CRM rolü olmayan kullanıcıda ve sistem yöneticisinde kanca görüş bildirmez.
        rolsuz = self.profilsiz_kullanici("Accounts User", eposta="rolsuz@ornek.test")
        yonetici = self.profilsiz_kullanici("Sales Manager", "System Manager", eposta="profilsiz.yonetici@ornek.test")
        for kullanici in (rolsuz, yonetici, "Administrator", "Guest", None):
            proje_izni.onbellegi_temizle()
            self.assertEqual(proje_izni.sorgu_kosulu(kullanici, doctype="CRM Lead"), "", str(kullanici))
            self.assertIsNone(proje_izni.kayit_izni(frappe.get_doc("CRM Lead", self.ikinci_adlar["aday"]), "read", kullanici), str(kullanici))
        adlar = self.liste(yonetici, "CRM Deal")
        self.assertIn(self.birinci_adlar["firsat"], adlar)
        self.assertIn(self.ikinci_adlar["firsat"], adlar)
        # Karar: profili olmayan ve yalnız destek rolü olan kullanıcı platformun destek çalışanıdır.
        # Proje kuralı onu bağlamaz. O kullanıcı her projenin destek talebini görür. Karar README'de yazar.
        destek_rolleri = [r for r in ("Agent", "Agent Manager", "Support Manager") if frappe.db.exists("Role", r)]
        if destek_rolleri:
            destekci = self.profilsiz_kullanici(*destek_rolleri, eposta="profilsiz.destek@ornek.test")
            proje_izni.onbellegi_temizle()
            self.assertEqual(proje_izni.kapsam(destekci), (False, None))
            self.assertEqual(proje_izni.sorgu_kosulu(destekci, doctype="HD Ticket"), "")
            self.assertIsNone(self.frappe_istegi(destekci, "/api/method/helpdesk.api.doc.get_list_data"))
            # Olumlu satır: aynı kişiye profil verilince kural onu bağlar.
            frappe.set_user("Administrator")
            frappe.get_doc({"doctype": "SP Kullanici Profili", "kullanici": destekci, "rol": "operasyon", "proje": "segika"}).insert()
            proje_izni.onbellegi_temizle()
            self.assertEqual(proje_izni.kapsam(destekci), (True, "segika"))
            with self.assertRaises(frappe.PermissionError):
                self.frappe_istegi(destekci, "/api/method/helpdesk.api.doc.get_list_data")

    def test_tek_projeli_ve_projesiz_sitede_profili_olmayan_kullanici_eskisi_gibi_gorur(self):
        """Çok projeli olmayan sitede sızacak başka proje yoktur. Kancalar profili olmayan kullanıcıda görüş bildirmez."""
        eposta = self.profilsiz_kullanici("Sales Manager")
        frappe.db.delete("SP Kullanici Profili", {"proje": ("!=", "istoc")})
        frappe.db.delete("SP Proje", {"name": ("!=", "istoc")})
        # Site ayarı olmayan bir projeyi gösterse de sonuç değişmez. Eski davranış ayara bağlı değildi.
        for ayar in (None, "olmayan-proje"):
            frappe.conf.sp_varsayilan_proje = ayar
            try:
                proje_izni.onbellegi_temizle()
                for tur, tablo in TABLOLAR.items():
                    self.assertEqual(proje_izni.sorgu_kosulu(eposta, doctype=tablo), "", f"{ayar} {tablo}")
                    self.assertIsNone(proje_izni.kayit_izni(frappe.get_doc(tablo, self.ikinci_adlar[tur]), "write", eposta), f"{ayar} {tablo}")
                for tur in ("firsat", "kurum", "kisi"):
                    adlar = self.liste(eposta, TABLOLAR[tur])
                    self.assertIn(self.birinci_adlar[tur], adlar, tur)
                    self.assertIn(self.ikinci_adlar[tur], adlar, tur)
            finally:
                frappe.conf.sp_varsayilan_proje = None
        # Hiç proje kaydı olmayan site: bu uygulamanın projelerini kullanmayan pazaryeri sitesi.
        frappe.db.delete("SP Kullanici Profili")
        frappe.db.delete("SP Proje")
        proje_izni.onbellegi_temizle()
        for kullanici in (eposta, SAHIP, ORTAK):
            self.assertEqual(proje_izni.sorgu_kosulu(kullanici, doctype="CRM Deal"), "", kullanici)
        self.assertIn(self.birinci_adlar["firsat"], self.liste(eposta, "CRM Deal"))

    def test_kanca_kapsam_disindaki_tabloda_sorgu_calistirmaz(self):
        self.ol(self.sahip2)
        belge = frappe.get_doc("User", self.sahip2)
        with patch.object(proje_izni, "kapsam", side_effect=AssertionError("Sıcak yolda kullanıcının projesi okunmamalı.")):
            self.assertIsNone(proje_izni.kayit_izni(belge, "read", self.sahip2))
            self.assertEqual(proje_izni.sorgu_kosulu(self.sahip2, doctype="User"), "")
        # Kullanıcının projesi istek boyunca bir kez okunur.
        proje_izni.onbellegi_temizle()
        with patch.object(frappe.db, "get_value", wraps=frappe.db.get_value) as okuma:
            for _ in range(5):
                self.assertEqual(proje_izni.profil_projesi(self.sahip2), "segika")
        self.assertEqual(okuma.call_count, 1)
        # Varsayılan proje de istek boyunca bir kez okunur. Eski kod her koşulda site ayarını yeniden okurdu.
        proje_izni.onbellegi_temizle()
        with patch.object(proje_izni, "varsayilan_proje", wraps=proje_izni.varsayilan_proje) as okuma:
            for tablo in ("CRM Lead", "CRM Deal", "Contact", "FCRM Note", "Comment"):
                proje_izni.sorgu_kosulu(self.sahip2, doctype=tablo)
            proje_izni.kayit_izni(frappe.get_doc("CRM Lead", self.ikinci_adlar["aday"]), "write", self.sahip2)
        self.assertEqual(okuma.call_count, 1)

    def test_kanca_hata_verirse_kayit_tablosu_kapanir_genel_tabloda_yalniz_crm_satiri_gizlenir(self):
        aday = frappe.get_doc("CRM Lead", self.birinci_adlar["aday"])
        frappe.set_user("Administrator")
        yorum = frappe.get_doc({"doctype": "Comment", "comment_type": "Comment", "reference_doctype": "User", "reference_name": "Administrator", "content": "bağsız"}).insert()
        aday_yorumu = frappe.get_doc({"doctype": "Comment", "comment_type": "Comment", "reference_doctype": "CRM Lead", "reference_name": aday.name, "content": "adayın yorumu"}).insert()
        # Bağlı tablosu CRM tablosu ama bağlı kaydı boş olan satır. Frappe böyle bir satırı eklerken reddeder, alan sonradan boşaltılır.
        bos_bagli = frappe.get_doc({"doctype": "Comment", "comment_type": "Comment", "reference_doctype": "User", "reference_name": "Administrator", "content": "adı boş"}).insert()
        frappe.db.set_value("Comment", bos_bagli.name, {"reference_doctype": "CRM Lead", "reference_name": ""}, update_modified=False)
        bos_bagli.reload()
        with (
            patch.object(proje_izni, "kapsam", side_effect=RuntimeError("deneme hatası")),
            patch.object(proje_izni, "mevcut", side_effect=AssertionError("Hata durumunda tablo listesi okunmamalı.")),
        ):
            # Kullanıcının projesi okunamadı. CRM kayıt tabloları kapalı tarafa düşer. Hata isteğe çıkmaz.
            for tablo in proje_izni.KAYIT_TABLOLARI:
                self.assertEqual(proje_izni.sorgu_kosulu(SAHIP, doctype=tablo), "(1 = 0)", tablo)
            self.assertIs(proje_izni.kayit_izni(aday, "read", SAHIP), False)
            # Genel tablolar bütün sitenindir. O tablolarda yalnız CRM kaydına bağlı satır gizlenir.
            # Koşul yalnız sabitlerden kurulur. Hiçbir tablo okunmaz. Pazaryerinin satırları görünür kalır.
            for tablo in proje_izni.GENEL_TABLOLAR:
                kosul = proje_izni.sorgu_kosulu(SAHIP, doctype=tablo)
                self.assertTrue(kosul.startswith("(not ") and kosul.endswith(")"), f"{tablo}: {kosul}")
                self.assertNotIn("select", kosul.lower(), tablo)
                for kayit_tablosu in proje_izni.KAYIT_TABLOLARI:
                    self.assertIn(f"'{kayit_tablosu}'", kosul, tablo)
            kosul = proje_izni.sorgu_kosulu(SAHIP, doctype="Comment")
            gorunen = {s[0] for s in frappe.db.sql(f"select name from `tabComment` where {kosul}")}
            self.assertIn(yorum.name, gorunen)
            self.assertIn(bos_bagli.name, gorunen)
            self.assertNotIn(aday_yorumu.name, gorunen)
            self.assertIsNone(proje_izni.kayit_izni(yorum, "read", SAHIP))
            self.assertIsNone(proje_izni.kayit_izni(bos_bagli, "read", SAHIP))
            self.assertIs(proje_izni.kayit_izni(aday_yorumu, "read", SAHIP), False)
            # Olumlu satır: site yöneticisinde kanca hiç çalışmaz.
            self.assertEqual(proje_izni.sorgu_kosulu("Administrator", doctype="CRM Lead"), "")
            self.assertEqual(proje_izni.sorgu_kosulu("Administrator", doctype="Comment"), "")
            self.assertIsNone(proje_izni.kayit_izni(aday_yorumu, "read", "Administrator"))
        # Proje kullanıcısında koşul kurulurken hata olursa kanca kapalı tarafa düşer. Hata yine dışarı çıkmaz.
        with patch.object(proje_izni, "_kosul", side_effect=RuntimeError("deneme hatası")):
            self.assertEqual(proje_izni.sorgu_kosulu(self.sahip2, doctype="CRM Lead"), "(1 = 0)")
        with patch.object(proje_izni, "_belge_projede", side_effect=RuntimeError("deneme hatası")):
            self.assertIs(proje_izni.kayit_izni(aday, "read", self.sahip2), False)

    def test_paylasim_atama_ve_adlandirma_karar_verilemezse_reddedilir(self):
        """Eski kod kullanıcının projesi okunamazsa kullanıcıyı kapsam dışı sayıp işlemi geçiriyordu."""
        kendi = self.ikinci_adlar["aday"]
        frappe.set_user("Administrator")
        bagli_dosya = frappe.get_doc({"doctype": "File", "file_name": "bagli.txt", "content": b"x", "is_private": 1, "attached_to_doctype": "CRM Lead", "attached_to_name": kendi}).insert()
        bagsiz_dosya = frappe.get_doc({"doctype": "File", "file_name": "bagsiz.txt", "content": b"x", "is_private": 1}).insert()
        self.ol(self.sahip2)

        def paylasim(tablo, ad_):
            return frappe.get_doc({"doctype": "DocShare", "share_doctype": tablo, "share_name": ad_, "user": self.ortak2, "read": 1})

        with patch.object(proje_izni, "kapsam", side_effect=RuntimeError("deneme hatası")):
            # CRM kayıt tablosundaki hedef: karar verilemedi, işlem reddedilir.
            with self.assertRaises(frappe.PermissionError):
                proje_izni.paylasim_denetle(paylasim("CRM Lead", kendi))
            with self.assertRaises(frappe.PermissionError):
                proje_izni.atama_denetle(frappe.get_doc({"doctype": "ToDo", "reference_type": "CRM Lead", "reference_name": kendi, "allocated_to": self.ortak2}))
            with self.assertRaises(frappe.PermissionError):
                proje_izni.yeniden_adlandirma_denetle(frappe.get_doc("CRM Organization", self.ikinci_adlar["kurum"]), old=self.ikinci_adlar["kurum"], new="Yeni Ad")
            # Genel tablodaki hedef: yalnız CRM kaydına bağlı satır reddedilir.
            with self.assertRaises(frappe.PermissionError):
                proje_izni.paylasim_denetle(paylasim("File", bagli_dosya.name))
            self.assertIsNone(proje_izni.paylasim_denetle(paylasim("File", bagsiz_dosya.name)))
            # Olumlu satır: kapsam dışındaki tabloda kanca hiçbir şeye bakmaz.
            self.assertIsNone(proje_izni.paylasim_denetle(paylasim("User", self.sahip2)))
            self.assertIsNone(proje_izni.atama_denetle(frappe.get_doc({"doctype": "ToDo", "reference_type": "User", "reference_name": self.sahip2, "allocated_to": self.ortak2})))
            self.assertIsNone(proje_izni.yeniden_adlandirma_denetle(frappe.get_doc("User", self.sahip2), old=self.sahip2, new="x@y.test"))
            # Olumlu satır: site yöneticisinde karar koduna hiç girilmez.
            frappe.set_user("Administrator")
            self.assertIsNone(proje_izni.paylasim_denetle(paylasim("CRM Lead", kendi)))
        # Olumlu satır: hata yokken kendi projesine paylaşım geçer.
        self.ol(self.sahip2)
        self.assertIsNone(proje_izni.paylasim_denetle(paylasim("CRM Lead", kendi)))

    def test_kurulu_olmayan_tablo_kurala_girmez_ve_liste_hata_vermez(self):
        """Helpdesk ya da Frappe CRM kurulu olmayan sitede kanca hata vermemeli ve ilgisiz belgeyi reddetmemelidir."""
        asil = frappe.get_all

        def tablolar(kurulu):
            def get_all(doctype, *args, **kwargs):
                if doctype == "DocType" and kwargs.get("pluck") == "name":
                    return [t for t in asil(doctype, *args, **kwargs) if t in kurulu]
                return asil(doctype, *args, **kwargs)

            return get_all

        self.ol(self.sahip2)
        yorum = frappe.get_doc({"doctype": "Comment", "comment_type": "Comment", "reference_doctype": "User", "reference_name": "Administrator", "content": "bağsız"}).insert(ignore_permissions=True)
        # Helpdesk kurulu değil: destek talebi koşulu hiç kurulmaz.
        helpdesksiz = set(proje_izni.KAPSAM) - {"HD Ticket"}
        with patch.object(frappe, "get_all", side_effect=tablolar(helpdesksiz)):
            proje_izni.onbellegi_temizle()
            self.assertEqual(proje_izni.sorgu_kosulu(self.sahip2, doctype="HD Ticket"), "")
            for tablo in ("Comment", "ToDo", "File", "Communication"):
                kosul = proje_izni.sorgu_kosulu(self.sahip2, doctype=tablo)
                self.assertNotIn("HD Ticket", kosul, tablo)
                self.assertIn("CRM Lead", kosul, tablo)
            # Olumlu satır: CRM kuralı sürer.
            adlar = frappe.get_list("CRM Deal", pluck="name", limit=0)
            self.assertIn(self.ikinci_adlar["firsat"], adlar)
            self.assertNotIn(self.birinci_adlar["firsat"], adlar)
            self.assertIs(proje_izni.kayit_izni(frappe.get_doc("CRM Deal", self.birinci_adlar["firsat"]), "read", self.sahip2), False)
        # Frappe CRM ve Helpdesk kurulu değil: yalnız Frappe'nin kendi tabloları vardır.
        yalniz_frappe = set(proje_izni.GENEL_TABLOLAR) | {"Contact"}
        with patch.object(frappe, "get_all", side_effect=tablolar(yalniz_frappe)):
            proje_izni.onbellegi_temizle()
            for tablo in ("CRM Lead", "CRM Deal", "CRM Organization", "CRM Product", "CRM Task", "FCRM Note", "CRM Call Log", "HD Ticket"):
                self.assertEqual(proje_izni.sorgu_kosulu(self.sahip2, doctype=tablo), "", tablo)
            for tablo in proje_izni.GENEL_TABLOLAR:
                kosul = proje_izni.sorgu_kosulu(self.sahip2, doctype=tablo)
                self.assertNotIn("tabCRM", kosul, tablo)
                self.assertNotIn("tabHD", kosul, tablo)
                self.assertNotIn("tabFCRM", kosul, tablo)
                # Liste sorgusu gerçekten çalışır. Koşul geçerli SQL'dir.
                frappe.db.sql(f"select count(*) from `tab{tablo}` where {kosul}")
            self.assertIsNone(proje_izni.kayit_izni(yorum, "read", self.sahip2))
            # Kişi tablosu Frappe'nindir. Kural kişide sürer.
            self.assertIn("tabContact", proje_izni.sorgu_kosulu(self.sahip2, doctype="Contact"))
        # Hiçbir tablo yok: kanca hiçbir belgeyi reddetmez ve hata vermez.
        with patch.object(frappe, "get_all", side_effect=tablolar(set())):
            proje_izni.onbellegi_temizle()
            for tablo in proje_izni.KAPSAM:
                self.assertEqual(proje_izni.sorgu_kosulu(self.sahip2, doctype=tablo), "", tablo)
            self.assertIsNone(proje_izni.kayit_izni(yorum, "read", self.sahip2))
        proje_izni.onbellegi_temizle()

    def test_sahibi_bos_yeni_kayit_ekleyenin_projesine_yazilir(self):
        """Frappe ekranından sahipsiz eklenen kayıt varsayılan projeye düşerdi. Kanca sahibi yazar."""
        kurum = frappe.db.get_value("CRM Organization", self.ikinci_adlar["kurum"], "name")
        # Bu sitede `tradehub_core` da boş sahibi doldurur. Test o kancayı susturur.
        # Böylece `tradehub_core` kurulu olmayan sitedeki durum denenir: sahibi yalnız bu uygulama yazar.
        try:
            from tradehub_core.utils import crm_seller_autoset
        except ImportError:
            crm_seller_autoset = None
        if crm_seller_autoset:
            susturucu = patch.object(crm_seller_autoset, "autoset_owner", lambda *a, **k: None)
            susturucu.start()
            self.addCleanup(susturucu.stop)
        self.ol(self.ortak2)
        # Frappe boş bırakılan alana alanın varsayılanını yazar. Boş metin gönderilirse varsayılan yazılmaz.
        aday = frappe.get_doc({"doctype": "CRM Lead", "first_name": "Sahipsiz Aday", "lead_owner": ""}).insert()
        kisi = frappe.get_doc({"doctype": "Contact", "first_name": "Sahipsiz Kişi"}).insert()
        yeni_kurum = frappe.get_doc({"doctype": "CRM Organization", "organization_name": "Sahipsiz Kurum"}).insert()
        firsat = frappe.get_doc({"doctype": "CRM Deal", "organization": kurum, "deal_owner": ""}).insert()
        self.assertEqual(frappe.db.get_value("CRM Lead", aday.name, "lead_owner"), self.ortak2)
        self.assertEqual(frappe.db.get_value("CRM Deal", firsat.name, "deal_owner"), self.ortak2)
        # Kişide ve kurumda `sp_sahip` boş kalır. O alanı bu uygulamanın uçları yazar. Sahip kaydı açan kullanıcıdır.
        self.assertEqual(frappe.db.get_value("Contact", kisi.name, ["sp_sahip", "owner"]), (None, self.ortak2))
        self.assertEqual(frappe.db.get_value("CRM Organization", yeni_kurum.name, ["sp_sahip", "owner"]), (None, self.ortak2))
        # Dört kayıt da ekleyenin projesindedir: ikinci projenin sahibi görür, birinci projenin sahibi görmez.
        for tablo, ad_ in (("CRM Lead", aday.name), ("CRM Deal", firsat.name), ("Contact", kisi.name), ("CRM Organization", yeni_kurum.name)):
            self.assertIn(ad_, self.liste(self.sahip2, tablo), tablo)
            self.assertNotIn(ad_, self.liste(SAHIP, tablo), tablo)
        # Olumlu satır: yazılı sahip korunur.
        self.ol(self.sahip2)
        devredilen = frappe.get_doc({"doctype": "CRM Lead", "first_name": "Sahipli Aday", "lead_owner": self.ortak2}).insert()
        self.assertEqual(frappe.db.get_value("CRM Lead", devredilen.name, "lead_owner"), self.ortak2)
        # Kanca yalnız proje kullanıcısında çalışır. Site yöneticisinin eklediği kişiye sahip yazılmaz.
        frappe.set_user("Administrator")
        proje_izni.onbellegi_temizle()
        yonetici_kisisi = frappe.get_doc({"doctype": "Contact", "first_name": "Yönetici Kişisi"}).insert()
        self.assertFalse(frappe.db.get_value("Contact", yonetici_kisisi.name, "sp_sahip"))

    def test_kendi_kisi_karti_ayricaligi_sahip_kuralini_asmaz(self):
        """Eski kod kullanıcıya bağlı kişi kartını sahibine bakmadan açardı. Sahip yazılıysa sahip kuralı işler."""
        frappe.set_user("Administrator")
        yabanci = frappe.get_doc({"doctype": "Contact", "first_name": "Yabancı Kart", "sp_sahip": ORTAK, "user": self.sahip2}).insert()
        kendi = frappe.get_doc({"doctype": "Contact", "first_name": "Kendi Kartı", "user": self.sahip2}).insert()
        frappe.db.set_value("Contact", kendi.name, "sp_sahip", None, update_modified=False)
        self.ol(self.sahip2)
        for izin in ("read", "write"):
            self.assertIs(proje_izni.kayit_izni(frappe.get_doc("Contact", yabanci.name), izin, self.sahip2), False, izin)
        self.assertNotIn(yabanci.name, frappe.get_list("Contact", pluck="name", limit=0))
        # Yeni kartta da aynı kural: başka projenin sahibi yazılı kart eklenemez.
        with self.assertRaises(frappe.PermissionError):
            frappe.client.insert({"doctype": "Contact", "first_name": "Sızma Kartı", "sp_sahip": ORTAK, "user": self.sahip2})
        # Olumlu satır: sahibi yazılı olmayan kendi kartını okur ve listeler.
        self.assertIsNone(proje_izni.kayit_izni(frappe.get_doc("Contact", kendi.name), "write", self.sahip2))
        self.assertIn(kendi.name, frappe.get_list("Contact", pluck="name", limit=0))

    def test_adinda_yuzde_ve_tirnak_olan_kayit_iki_yolda_da_ayni_sonucu_verir(self):
        """Eski kod liste yolunda yüzde işaretini ikiliyor, tek kayıt yolunda ikilemiyordu."""
        self.ol(self.ortak2)
        kisi = frappe.get_doc({"doctype": "Contact", "first_name": "İndirim %50 O'Neil"}).insert()
        notu = frappe.get_doc({"doctype": "FCRM Note", "title": "Yüzde notu", "content": "x", "reference_doctype": "Contact", "reference_docname": kisi.name}).insert()
        self.assertIn("%", kisi.name)
        for kullanici, gorur in ((self.sahip2, True), (self.ortak2, True), (SAHIP, False), (ORTAK, False)):
            self.ol(kullanici)
            self.assertEqual(kisi.name in frappe.get_list("Contact", pluck="name", limit=0), gorur, kullanici)
            self.assertEqual(bool(frappe.has_permission("Contact", "read", doc=kisi.name)), gorur, kullanici)
            self.assertEqual(notu.name in frappe.get_list("FCRM Note", pluck="name", limit=0), gorur, kullanici)
            self.assertEqual(bool(frappe.has_permission("FCRM Note", "read", doc=notu.name)), gorur, kullanici)
            self.assertEqual(frappe.get_list("Contact", filters={"name": kisi.name}, pluck="name"), [kisi.name] if gorur else [], kullanici)

    # İzinli listede olmayan işlevlerden örnekler. İlk on beşi Frappe CRM, Helpdesk ve telefon uygulamasının uçlarıdır.
    KAPALI_UCLAR = (
        "crm.api.dashboard.get_dashboard",
        "crm.api.dashboard.get_chart",
        "crm.api.session.get_users",
        "crm.api.user.update_user_role",
        "crm.api.user.remove_crm_roles_from_user",
        "crm.api.invite_by_email",
        "crm.api.doc.get_data",
        "crm.api.session.get_organizations",
        "crm.fcrm.doctype.crm_lead.api.get_lead",
        "crm.api.activities.get_activities",
        "helpdesk.api.doc.get_list_data",
        "helpdesk.api.ticket.assign_ticket_to_agent",
        "helpdesk.helpdesk.doctype.hd_ticket.api.get_one",
        # Telefon uygulaması: numaradan kişi arar ve arama kaydını izin denetimi olmadan okur.
        "telephony.api.get_contact_by_phone_number",
        "telephony.api.get_call_log",
        # Frappe'nin genel veri işlevleri ve başka işlevi girdisinden çağıran işlevler.
        "frappe.client.get_list",
        "frappe.client.get",
        "frappe.client.get_count",
        "frappe.client.validate_link",
        "frappe.client.validate_link_and_fetch",
        "frappe.client.set_value",
        "frappe.desk.reportview.get",
        "frappe.desk.search.search_link",
        "frappe.desk.form.load.getdoctype",
        "frappe.desk.listview.get_group_by_count",
        "frappe.utils.global_search.search",
        "frappe.model.mapper.make_mapped_doc",
        "frappe.model.mapper.map_docs",
        "frappe.core.doctype.user.user.sign_up",
        "run_doc_method",
        "runserverobj",
        # Adı izinli bir ada benzeyen işlevler.
        "loginx",
        "frappe.pingx",
        "sales_partner_corex.rest.yonlendir",
        "tradehub_corex.api.deneme",
        "olmayan_uygulama.api.deneme",
    )
    IZINLI_UCLAR = (
        "sales_partner_core.rest.yonlendir",
        "sales_partner_core.api.oturum",
        "sales_partner_core.eposta.mailgun_olayi",
        "login",
        "logout",
        "ping",
        "frappe.ping",
        "upload_file",
        "frappe.auth.get_logged_user",
        "frappe.core.doctype.user.user.update_password",
        "frappe.core.doctype.user.user.test_password_strength",
        "frappe.core.doctype.user.user.reset_password",
        "frappe.www.third_party_apps.delete_client",
        "tradehub_core.api.v1.auth.get_session_user",
        "tradehub_core.api.order.get_orders",
        # Adı kapalı bir modülün adıyla başlayan ama başka modül olan ad açıktır.
        "tradehub_core.api.seller_application.get_status",
        "tradehub_core.api.v1.sales_teams_report.ozet",
    )
    KAPALI_ADRESLER = (
        "/api/resource/User",
        "/api/resource/CRM Lead",
        "/api/resource/CRM Lead/ad",
        "/api/v1/resource/CRM Lead",
        "/api/v2/document/CRM Lead",
        "/api/v2/document/CRM Lead/ad",
        "/api/v2/doctype/CRM Lead/count",
        "/api/v2/doctype/CRM Lead/meta",
        "/api/v2/method/CRM Lead/get_title",
        "/api/method/sales_partner_core.rest.yonlendir/ek",
        "/api/method",
        "/api/method/",
        "/api",
        "/api/olmayan",
        "/app",
        "/app/crm-lead",
        "/desk",
        "/desk/user",
        "/crm",
        "/crm/leads",
        "/helpdesk",
        "/helpdesk/tickets",
        # Yazdırma sayfası kaydı adıyla açar. Var olan ve olmayan kayıtta yanıtı farklıdır.
        "/printview",
        "/printview/ek",
        "/print",
        "/list",
    )
    # Proje kullanıcısının açabildiği sayfa adresleri. Liste izin listesidir. Yazım farkları da aynı sayfadır.
    ACIK_ADRESLER = (
        "/", "/index", "/index.html", "/login", "/login/", "/ login", "/login.html", "/LOGIN", "/update-password",
        "/update-password.html", "/me", "/me/", "/website_script.js", "/third_party_apps", "/baglanti/giris", "/baglanti/davet",
        "/assets/frappe/a.js", "/files/a.png", "/private/files/a.pdf",
        # Ürünün kendi ön yüzü Frappe'nin içinden `/panel` adresinde sunulabilir. Alt adresleri ön yüz çözer.
        "/panel", "/panel/", "/panel.html", "/panel/crm/adaylar", "/panel/crm/adaylar/ADY-0001", "/panel/ayarlar/x/y",
    )  # fmt: skip
    # İzin listesinde olmayan her sayfa kapalıdır. İlk altısı 23 Aralık 2026 Çarşamba günü ölçülen adreslerdir.
    KAPALI_SAYFALAR = (
        "/ app", "/CRM Lead", "/CRM Lead/CRM-LEAD-2026-00001", "/CRM Lead/yok-boyle-kayit", "/crm lead/CRM-LEAD-2026-00001", "/APP",
        "/app.html", "/app/index", "/apps", "/search", "/profile", "/message", "/application",
        "/crm-tanitim", "/teklif/abc", "/update-profile/a@b.test", "/request-for-account-deletion", "/backups/a.sql.gz",
        "/.well-known/security.txt", "/Contact/Ad Soyad", "/printviewer", "/listeler", "/mee", "/login/ek", "/baglanti", "/baglanti/yok", "/baglanti/giris/ek", "/baglanti/../app",
        # `/panel` yalnız kendi adıyla ve kendi alt adresleriyle açıktır. Benzer ad ve üst klasöre çıkan adres kapalıdır.
        "/panelx", "/panel-yonetim", "/panell/crm", "/panel/../app", "/panel/..", "/Panel/../CRM Lead/x",
        # Dosya önekleri yazımı tam tutmalıdır. Üst klasöre çıkan adres kapalıdır.
        "/Files/a.png", "/assets", "/files", "/private/a.pdf", "/files/../app", "/assets/../CRM Lead/x", "/files/..", "/assets\\..\\app",
    )  # fmt: skip

    def frappe_istegi(self, kullanici: str, yol: str, sorgu: dict | None = None, form: dict | None = None, govde=None, basliklar: dict | None = None, yontem: str | None = None):
        """`auth_hooks` kancasını gerçek bir istek nesnesiyle çalıştırır. Kanca reddederse hata fırlar.

        İstek nesnesini ve form sözlüğünü Frappe'nin kendi işlevi kurar. Böylece `cmd` alanı gerçek istekteki yerinden okunur.
        """
        from frappe.app import make_form_dict
        from werkzeug.test import EnvironBuilder
        from werkzeug.wrappers import Request

        frappe.set_user(kullanici)
        proje_izni.onbellegi_temizle()
        yontem = yontem or ("POST" if form is not None or govde is not None else "GET")
        ortam = EnvironBuilder(method=yontem, path=yol, query_string=sorgu, data=form, json=govde, headers=basliklar).get_environ()
        frappe.local.request = Request(ortam)
        make_form_dict(frappe.local.request)
        try:
            return proje_izni.istek_denetle()
        finally:
            frappe.local.request = None
            frappe.local.form_dict = frappe._dict()

    def bicimler(self, uc: str):
        """Bir işlevin bütün çağrı biçimleri: adres, `cmd` alanı ve yem adresle birlikte `cmd` alanı."""
        yem = "/api/method/sales_partner_core.rest.yonlendir"
        return (
            {"yol": f"/api/method/{uc}"},
            {"yol": f"/api/v1/method/{uc}"},
            {"yol": f"/api/v2/method/{uc}"},
            {"yol": "/", "sorgu": {"cmd": uc}},
            {"yol": "/", "form": {"cmd": uc}},
            {"yol": "/", "govde": {"cmd": uc}},
            {"yol": "/api/method/frappe.ping", "sorgu": {"cmd": uc}},
            {"yol": yem, "sorgu": {"yol": "oturum", "cmd": uc}},
            {"yol": yem, "form": {"cmd": uc}},
            {"yol": yem, "govde": {"cmd": uc}},
            {"yol": "/login", "sorgu": {"cmd": uc}},
        )

    def test_cok_projeli_sitede_proje_kullanicisi_yalniz_izinli_islevleri_cagirir(self):
        kullanicilar = (SAHIP, MUHASEBE, OPERASYON, LIDER, ORTAK, self.sahip2, self.ortak2)
        for uc in self.KAPALI_UCLAR:
            for kullanici in kullanicilar if uc in self.KAPALI_UCLAR[:3] else (self.sahip2, self.ortak2):
                for bicim in self.bicimler(uc):
                    with self.assertRaises(frappe.PermissionError, msg=f"{kullanici} {uc} {bicim}"):
                        self.frappe_istegi(kullanici, **bicim)
        # `cmd` alanı metin değilse istek kapalıdır.
        with self.assertRaises(frappe.PermissionError):
            self.frappe_istegi(self.sahip2, "/api/method/frappe.ping", govde={"cmd": ["crm.api.session.get_users"]})
        # `upload_file` ucu `method` girdisindeki işlevi çalıştırır. O girdi de izinli olmalıdır.
        for yol in ("/api/method/upload_file", "/api/v2/method/upload_file"):
            for girdi in ({"sorgu": {"method": "crm.api.session.get_users"}}, {"form": {"method": "crm.api.session.get_users"}}):
                with self.assertRaises(frappe.PermissionError, msg=f"{yol} {girdi}"):
                    self.frappe_istegi(self.sahip2, yol, **girdi)
        with self.assertRaises(frappe.PermissionError):
            self.frappe_istegi(self.sahip2, "/", form={"cmd": "upload_file", "method": "frappe.client.get_list"})
        # Olumlu satır: izinli işlevler her çağrı biçiminde geçer.
        for uc in self.IZINLI_UCLAR:
            for kullanici in (self.sahip2, self.ortak2, SAHIP):
                for bicim in self.bicimler(uc):
                    self.assertIsNone(self.frappe_istegi(kullanici, **bicim), f"{kullanici} {uc} {bicim}")
        self.assertIsNone(self.frappe_istegi(self.sahip2, "/api/method/upload_file", form={"method": "sales_partner_core.api.oturum"}))
        # Olumlu satır: bu uygulamanın ucundaki `method` girdisi işlev adı sayılmaz.
        self.assertIsNone(self.frappe_istegi(self.sahip2, "/api/method/sales_partner_core.rest.yonlendir", sorgu={"yol": "oturum", "method": "crm.x"}))

    def test_hesap_baglama_donus_adresi_ek_parcasiyla_acik_kalir(self):
        """Posta kutusu ve takvim bağlanırken sağlayıcı tarayıcıyı Frappe'nin dönüş adresine yollar.

        Adres işlev adından sonra `Connected App` kaydının adını taşır. Kullanıcı o anda oturumdadır.
        """
        donus = "frappe.integrations.doctype.connected_app.connected_app.callback"
        sorgu = {"code": "deneme", "state": "deneme"}
        for kullanici in (self.sahip2, self.ortak2, ORTAK):
            for yol in (f"/api/method/{donus}/Segika Gmail", f"/api/v1/method/{donus}/Segika Gmail", f"/api/method/{donus}"):
                self.assertIsNone(self.frappe_istegi(kullanici, yol, sorgu=sorgu), f"{kullanici} {yol}")
        # Olumsuz satırlar: ek parça yalnız bu işlevde, yalnız bir parça olarak ve yalnız eski adres biçiminde geçer.
        for yol, girdi in (
            (f"/api/method/{donus}/a/b", {}),
            (f"/api/v2/method/{donus}/Segika Gmail", {}),
            (f"/api/method/{donus}/Segika Gmail", {"sorgu": {"cmd": "crm.api.session.get_users"}}),
            (f"/api/method/{donus}/Segika Gmail", {"form": {"cmd": "frappe.client.get_list"}}),
            ("/api/method/frappe.client.get_list/Segika Gmail", {}),
            ("/api/method/sales_partner_core.rest.yonlendir/Segika Gmail", {}),
            (f"/api/method/crm.api.session.get_users/{donus}", {}),
        ):
            with self.assertRaises(frappe.PermissionError, msg=f"{yol} {girdi}"):
                self.frappe_istegi(self.sahip2, yol, **girdi)

    def test_kapsamdaki_tabloyu_anan_her_tradehub_modulu_kapali_ya_da_incelenmis_olmalidir(self):
        """`tradehub_core` dosyaları taranır. Yeni bir modül kapsamdaki bir tabloyu anarsa bu test kalır.

        Modülü okuyun. CRM verisi okuyorsa kapalı listeye, okumuyorsa incelenenler listesine nedeniyle ekleyin.
        """
        import sys
        import unittest

        from sales_partner_core.crm import tradehub_modulleri as th

        if "tradehub_core" not in frappe.get_installed_apps():
            neden = "tradehub_core kurulu değil. Modül taraması çalışmadı."
            print(f"\nATLANDI: {neden}", file=sys.stderr, flush=True)
            raise unittest.SkipTest(neden)
        bulunan = th.tabloyu_anan_moduller(frappe.get_app_path("tradehub_core"))
        self.assertGreater(len(bulunan), 50, "Tarama neredeyse hiçbir modül bulmadı. Tarama bozuk olabilir.")
        # Tarama `User` tablosuna da bakar. O tablo kapsamda değildir ama kullanıcı listesi proje dışına sızabilir.
        self.assertIn("User", th.TARANAN_TABLOLAR)
        self.assertTrue(set(proje_izni.KAPSAM) <= set(th.TARANAN_TABLOLAR))
        kapali = set(th.KAPALI_TRADEHUB_MODULLERI)
        incelenen = th.INCELENEN_ACIK_TRADEHUB_MODULLERI
        karar_verilmemis = sorted(m for m in bulunan if m not in kapali and m not in incelenen)
        self.assertEqual(karar_verilmemis, [], "Bu modüller kapsamdaki bir tabloyu anıyor ama ne kapalı ne incelenmiş.")
        # Bir modül iki listede birden olamaz. Her incelenen modülün yanında nedeni yazar.
        self.assertEqual(sorted(kapali & set(incelenen)), [])
        for modul, neden in incelenen.items():
            self.assertTrue(neden.strip().endswith("."), modul)
            self.assertTrue(proje_izni.uc_izinli(f"{modul}.deneme"), modul)
        # CRM tablosunu anan modül açık listede olamaz. O tablolar yalnız kapalı modüllerde geçer.
        crm_tablolari = set(proje_izni.KAYIT_TABLOLARI)
        for modul, tablolar in bulunan.items():
            if set(tablolar) & crm_tablolari:
                self.assertIn(modul, kapali, f"{modul}: {sorted(set(tablolar) & crm_tablolari)}")
        # İstek kuralı aynı kapalı listeyi kullanır.
        self.assertIs(proje_izni.KAPALI_TRADEHUB_MODULLERI, th.KAPALI_TRADEHUB_MODULLERI)

    def test_tradehub_modullerinden_crm_verisi_okuyanlar_kapalidir(self):
        for modul in proje_izni.KAPALI_TRADEHUB_MODULLERI:
            self.assertTrue(modul.startswith("tradehub_core."), modul)
            for ad in (modul, f"{modul}.deneme", f"{modul}.alt.deneme"):
                with self.assertRaises(frappe.PermissionError, msg=ad):
                    self.frappe_istegi(self.ortak2, f"/api/method/{ad}")
            # Olumlu satır: adı aynı harflerle başlayan başka modül açıktır.
            self.assertIsNone(self.frappe_istegi(self.ortak2, f"/api/method/{modul}x.deneme"), modul)
        self.assertEqual(len(proje_izni.KAPALI_TRADEHUB_MODULLERI), 14)
        # Her izinli işlevin yanında nedeni yazar.
        for ad, neden in proje_izni.IZINLI_UCLAR.items():
            self.assertTrue(neden.strip().endswith("."), ad)

    def test_genel_veri_adresleri_ve_yonetim_ekranlari_proje_kullanicisina_kapalidir(self):
        for yol in self.KAPALI_ADRESLER:
            for kullanici in (self.sahip2, self.ortak2, ORTAK):
                with self.assertRaises(frappe.PermissionError, msg=f"{kullanici} {yol}"):
                    self.frappe_istegi(kullanici, yol)
        # Olumlu satır: izinli sayfalar ve dosya adresleri açıktır.
        for yol in self.ACIK_ADRESLER:
            self.assertIsNone(self.frappe_istegi(self.sahip2, yol), yol)

    def test_kural_kimlere_uygulanmaz(self):
        ornekler = [{"yol": f"/api/method/{uc}"} for uc in self.KAPALI_UCLAR[:6]]
        ornekler += [{"yol": yol} for yol in self.KAPALI_ADRESLER[:8]]
        ornekler += [{"yol": "/api/method/frappe.ping", "sorgu": {"cmd": "crm.api.session.get_users"}}]
        # Site yöneticisi, misafir, CRM rolü olmayan kullanıcı ve profili olmayan sistem yöneticisi kapatılmaz.
        rolsuz = self.profilsiz_kullanici("Accounts User", eposta="rolsuz@ornek.test")
        yonetici = self.profilsiz_kullanici("Sales Manager", "System Manager", eposta="profilsiz.yonetici@ornek.test")
        for kullanici in ("Administrator", "Guest", rolsuz, yonetici):
            for ornek in ornekler:
                if kullanici == "Guest" and ornek.get("sorgu"):
                    # Misafirken gelen yem istek ayrı bir kuralla reddedilir. O kuralın testi aşağıdadır.
                    continue
                self.assertIsNone(self.frappe_istegi(kullanici, **ornek), f"{kullanici} {ornek}")
        # Profili olan sistem yöneticisi de kapatılmaz.
        frappe.set_user("Administrator")
        frappe.get_doc("User", self.sahip2).add_roles("System Manager")
        frappe.clear_cache(user=self.sahip2)
        for ornek in ornekler:
            self.assertIsNone(self.frappe_istegi(self.sahip2, **ornek), str(ornek))
        # Olumsuz satır: profili olmayan CRM rollü kullanıcı proje kullanıcısıdır ve kapatılır.
        profilsiz = self.profilsiz_kullanici("Sales User")
        for ornek in ornekler:
            with self.assertRaises(frappe.PermissionError, msg=str(ornek)):
                self.frappe_istegi(profilsiz, **ornek)
        self.assertIsNone(self.frappe_istegi(profilsiz, "/api/method/sales_partner_core.rest.yonlendir", sorgu={"yol": "oturum"}))

    def test_tek_projeli_sitede_hicbir_istek_kapatilmaz(self):
        # Tek projeli sitede sızacak başka proje yoktur. Ekip panelinin eski CRM ekranları bu uçları çağırır.
        frappe.set_user("Administrator")
        frappe.db.delete("SP Proje", {"name": ("!=", "istoc")})
        profilsiz = self.profilsiz_kullanici("Sales User")
        for kullanici in (SAHIP, ORTAK, profilsiz):
            for uc in self.KAPALI_UCLAR:
                self.assertIsNone(self.frappe_istegi(kullanici, f"/api/method/{uc}"), f"{kullanici} {uc}")
                self.assertIsNone(self.frappe_istegi(kullanici, "/api/method/frappe.ping", sorgu={"cmd": uc}), f"{kullanici} {uc}")
            for yol in self.KAPALI_ADRESLER:
                self.assertIsNone(self.frappe_istegi(kullanici, yol), f"{kullanici} {yol}")

    YAZAN_UCLAR = (
        "frappe.client.set_value", "frappe.client.insert", "frappe.client.insert_many", "frappe.client.save",
        "frappe.client.delete", "frappe.client.bulk_update", "frappe.client.rename_doc", "frappe.client.attach_file",
        "frappe.desk.form.save.savedocs", "frappe.desk.form.save.cancel", "frappe.desk.reportview.delete_items",
        "frappe.desk.doctype.bulk_update.bulk_update.submit_cancel_or_update_docs", "frappe.desk.form.assign_to.add",
        "frappe.model.mapper.make_mapped_doc", "frappe.model.rename_doc.update_document_title", "run_doc_method", "runserverobj",
        "crm.api.doc.delete_bulk_docs", "crm.fcrm.doctype.crm_deal.crm_deal.create_deal",
        "crm.fcrm.doctype.crm_lead.crm_lead.convert_to_deal", "tradehub_core.api.seller_crm.lead_to_deal",
        "tradehub_core.api.v1.crm_overrides.save_contact", "tradehub_core.api.public.bulk_update_tickets",
    )  # fmt: skip

    def tek_projeye_indir(self):
        frappe.set_user("Administrator")
        frappe.db.delete("SP Proje", {"name": ("!=", "istoc")})
        proje_izni.onbellegi_temizle()

    def kisitlilar(self) -> list[str]:
        """Müşteri desteği, muhasebe ve profili olmayan muhasebe kullanıcısı."""
        muhasebeci = [self.profilsiz_kullanici("CRM Accountant", eposta="muhasebeci@ornek.test")] if frappe.db.exists("Role", "CRM Accountant") else []
        return [DESTEK, MUHASEBE, *muhasebeci]

    def test_tek_projeli_sitede_destek_ve_muhasebe_frappe_adresinden_yazamaz(self):
        self.tek_projeye_indir()
        kisitlilar = self.kisitlilar()
        yazmalar = [{"yol": yol, "form": {}} for yol in ("/api/resource/CRM Deal", "/api/v2/document/CRM Deal", "/app/crm-deal")]
        yazmalar += [
            {"yol": f"{kok}/CRM Deal/ad", "govde": {"deal_value": 1}, "yontem": yontem}
            for kok in ("/api/resource", "/api/v1/resource", "/api/v2/document")
            for yontem in ("PUT", "PATCH", "DELETE")
        ]
        # Okuma gibi görünen ama belgenin ya da girdinin işlevini çalıştıran istekler.
        yazmalar += [
            {"yol": "/api/resource/CRM Deal/ad", "sorgu": {"run_method": "x"}},
            {"yol": "/api/v2/document/CRM Deal/ad/method/x"},
            {"yol": "/api/v2/method/CRM Deal/x"},
            {"yol": "/api/method/frappe.desk.search.search_link", "form": {"doctype": "CRM Deal", "txt": "", "query": "frappe.client.delete"}},
            {"yol": "/api/method/upload_file", "form": {"method": "frappe.client.set_value"}},
            {"yol": "/api/resource/CRM Deal", "sorgu": {"cmd": "frappe.client.set_value"}},
        ]
        yazmalar += [bicim for uc in self.YAZAN_UCLAR for bicim in self.bicimler(uc)]
        for kullanici in kisitlilar:
            for istek in yazmalar:
                with self.assertRaises(frappe.PermissionError, msg=f"{kullanici} {istek}"):
                    self.frappe_istegi(kullanici, **istek)
        # Öteki rollerde tek projeli sitenin davranışı değişmez.
        for kullanici in (SAHIP, OPERASYON, LIDER, ORTAK):
            for istek in yazmalar:
                self.assertIsNone(self.frappe_istegi(kullanici, **istek), f"{kullanici} {istek}")

    def test_tek_projeli_sitede_destek_ve_muhasebenin_okumasi_ve_kendi_uclari_acik_kalir(self):
        self.tek_projeye_indir()
        okumalar = [{"yol": yol} for yol in ("/api/resource/CRM Deal", "/api/resource/CRM Deal/ad", "/api/v2/document/CRM Deal/ad", "/app", "/crm/deals")]
        okumalar += [{"yol": yol} for yol in self.ACIK_ADRESLER]
        okumalar += [{"yol": f"/api/method/{uc}", "form": {"doctype": "CRM Deal"}} for uc in sorted(proje_izni.OKUMA_UCLARI)]
        okumalar += [{"yol": f"/api/method/{uc}", "form": {}} for uc in (*self.IZINLI_UCLAR, "tradehub_core.api.v1.crm_overrides.crm_search_leads")]
        for kullanici in self.kisitlilar():
            for istek in okumalar:
                self.assertIsNone(self.frappe_istegi(kullanici, **istek), f"{kullanici} {istek}")
        # Sistem yöneticisi kuralın dışındadır. Rol okunamazsa yazan istek kapalı tarafa düşer.
        frappe.set_user("Administrator")
        with patch.object(proje_izni, "kisitli_rol_mu", side_effect=RuntimeError("deneme hatası")):
            with self.assertRaises(frappe.PermissionError):
                self.frappe_istegi(DESTEK, "/api/resource/CRM Deal", form={})
        # Çok projeli sitedeki kural değişmez: orada okuma da kapalıdır.
        with patch.object(proje_izni, "cok_projeli_mi", return_value=True):
            with self.assertRaises(frappe.PermissionError):
                self.frappe_istegi(DESTEK, "/api/resource/CRM Deal")

    OAUTH = "frappe.integrations.oauth2"
    # Ayrı adresteki ekranın girişinde oturumla ya da belirteçle açılan adresler ve yöntemleri.
    GIRIS_ISTEKLERI = (("authorize", "GET"), ("approve", "POST"), ("openid_profile", "GET"))

    def test_tek_projeli_sitede_destek_ve_muhasebe_ayri_adresteki_ekrana_girer(self):
        self.tek_projeye_indir()
        sorgu = {"client_id": "x", "redirect_uri": "https://ekran.ornek.test/giris", "response_type": "code", "scope": "all openid"}
        for kullanici in self.kisitlilar():
            for ad, yontem in self.GIRIS_ISTEKLERI:
                istek = {"yol": f"/api/method/{self.OAUTH}.{ad}", "sorgu": sorgu, "yontem": yontem}
                self.assertIsNone(self.frappe_istegi(kullanici, **istek), f"{kullanici} {istek}")

    def test_oauth_girisi_baska_hicbir_adresi_acmaz(self):
        self.tek_projeye_indir()
        yetki = f"/api/method/{self.OAUTH}.authorize"
        kapalilar = [
            # Belirteci ekran çerezsiz ister. O istekte kullanıcı misafirdir, bu yüzden oturuma açılmaz.
            *({"yol": f"/api/method/{self.OAUTH}.{ad}", "form": {}} for ad in ("get_token", "revoke_token", "introspect_token", "register_client", "olmayan")),
            {"yol": f"/api/method/{self.OAUTH}"},
            {"yol": f"/api/method/{self.OAUTH}.get_oauth_server"},
            {"yol": f"{yetki}x"},
            {"yol": f"{yetki}/ek"},
            {"yol": "/api/method/frappe.oauth.authorize"},
            {"yol": "/api/resource/OAuth Client", "form": {}},
            {"yol": "/api/resource/OAuth Client/ad", "govde": {"skip_authorization": 1}, "yontem": "PUT"},
            # Giriş adresiyle birlikte başka işlev çalıştıran istekler.
            {"yol": yetki, "sorgu": {"cmd": "frappe.client.set_value"}},
            {"yol": yetki, "form": {"cmd": "frappe.client.delete"}},
            {"yol": yetki, "govde": {"cmd": ["frappe.client.delete"]}},
            {"yol": yetki, "sorgu": {"run_method": "x"}},
            {"yol": "/api/method/frappe.ping", "sorgu": {"cmd": f"{self.OAUTH}.authorize"}},
            {"yol": "/api/resource/CRM Deal", "sorgu": {"cmd": f"{self.OAUTH}.authorize"}, "form": {}},
            # Ekranın kullanmadığı çağrı biçimleri.
            {"yol": "/", "form": {"cmd": f"{self.OAUTH}.approve"}},
            {"yol": f"/api/v2/method/{self.OAUTH}.approve", "form": {}},
        ]
        for kullanici in self.kisitlilar():
            for istek in kapalilar:
                with self.assertRaises(frappe.PermissionError, msg=f"{kullanici} {istek}"):
                    self.frappe_istegi(kullanici, **istek)

    def test_cok_projeli_sitede_oauth_adresleri_kapali_kalir(self):
        for kullanici in (DESTEK, MUHASEBE, ORTAK, self.sahip2, self.ortak2):
            for ad, yontem in self.GIRIS_ISTEKLERI:
                with self.assertRaises(frappe.PermissionError, msg=f"{kullanici} {ad}"):
                    self.frappe_istegi(kullanici, f"/api/method/{self.OAUTH}.{ad}", yontem=yontem)

    def test_okuma_listesindeki_her_islev_sitede_vardir(self):
        """Listede yazım hatası kalmaz. Kurulu olmayan uygulamanın işlevi atlanır."""
        # Frappe 16 bu işlevlerin adını değiştirdi. Her sürümde eski ya da yeni ad vardır.
        degisen = (
            ("frappe.client.validate_link", "frappe.client.validate_link_and_fetch"),
            ("frappe.desk.desktop.get_workspace_sidebar_items", "frappe.desk.desktop.get_workspaces"),
        )

        def var_mi(uc: str) -> bool:
            modul, ad = uc.rsplit(".", 1)
            return callable(getattr(frappe.get_module(modul), ad, None))

        for adlar in degisen:
            self.assertTrue(any(var_mi(uc) for uc in adlar), adlar)
            self.assertLessEqual(set(adlar), proje_izni.OKUMA_UCLARI)
        for uc in sorted(proje_izni.OKUMA_UCLARI - {uc for adlar in degisen for uc in adlar}):
            if uc.split(".")[0] in frappe.get_installed_apps():
                self.assertTrue(var_mi(uc), uc)

    def test_muhasebe_crm_kaydina_dosya_yukleyemez(self):
        """Yasak tek ve çok projeli sitede aynıdır. Tablo adı sorgudan, formdan ya da JSON gövdeden gelebilir."""
        yasaklar = [
            {"yol": yol, alan: {"doctype": tablo, "docname": "x"}}
            for yol in ("/api/method/upload_file", "/api/v2/method/upload_file")
            for tablo in (*proje_izni.KAYIT_TABLOLARI, "crm deal", "CRM DEAL", "Communication", "Comment")
            for alan in ("sorgu", "form", "govde")
            if frappe.db.exists("DocType", tablo)
        ]
        self.assertGreater(len(yasaklar), 30)
        yasaklar += [
            {"yol": "/", "form": {"cmd": "upload_file", "doctype": "CRM Deal", "docname": "x"}},
            {"yol": "/api/method/upload_file", "sorgu": {"doctype": "ToDo"}, "form": {"doctype": "CRM Deal", "docname": "x"}},
            {"yol": "/api/method/upload_file", "govde": {"doctype": ["CRM Deal"], "docname": "x"}},
        ]
        acik = ({"form": {"is_private": "1"}}, {"form": {"doctype": "", "docname": ""}}, {"form": {"doctype": "ToDo", "docname": "x"}})
        yonetici = self.profilsiz_kullanici("System Manager", eposta="yonetici.muhasebe@ornek.test")
        frappe.get_doc({"doctype": "SP Kullanici Profili", "kullanici": yonetici, "rol": "muhasebe", "proje": "istoc"}).insert(ignore_permissions=True)
        for tek in (False, True):
            if tek:
                self.tek_projeye_indir()
            for istek in yasaklar:
                with self.assertRaises(frappe.PermissionError, msg=f"tek proje: {tek} {istek}"):
                    self.frappe_istegi(MUHASEBE, **istek)
            # Öteki roller ve sistem yöneticisi etkilenmez. Kayda bağlı olmayan yükleme muhasebeye de açıktır.
            for kullanici in (DESTEK, SAHIP, ORTAK, yonetici):
                self.assertIsNone(self.frappe_istegi(kullanici, **yasaklar[1]), kullanici)
            for girdi in acik:
                self.assertIsNone(self.frappe_istegi(MUHASEBE, "/api/method/upload_file", **girdi), str(girdi))
            # Rol okunamazsa dosya bağlayan istek kapalı tarafa düşer.
            with patch.object(proje_izni, "_rolu", side_effect=RuntimeError("deneme hatası")), self.assertRaises(frappe.PermissionError):
                self.frappe_istegi(DESTEK, **yasaklar[1])

    # Test modülleri Frappe işlevlerini kendi adlarıyla içe aktarır. Örnek: bu dosyanın başındaki satırlar.
    ICE_AKTARILAN_UCLAR = tuple(f"sales_partner_core.crm.test_frappe_yollari.{ad}" for ad in ("search_link", "rapor_listesi", "rapor_sayisi", "getdoc"))

    def test_test_modulundeki_frappe_islevi_bu_uygulamanin_adiyla_cagrilamaz(self):
        for uc in self.ICE_AKTARILAN_UCLAR:
            self.assertIn(frappe.get_attr(uc), frappe.whitelisted, uc)
        kapali = (*self.ICE_AKTARILAN_UCLAR, "tradehub_core.tests.test_x.set_value", "tradehub_core.api.test_x.get_list")
        for tek, kullanicilar in ((False, (self.sahip2, self.ortak2, ORTAK)), (True, (DESTEK, MUHASEBE))):
            if tek:
                self.tek_projeye_indir()
            for kullanici in kullanicilar:
                for uc in kapali:
                    for bicim in self.bicimler(uc):
                        with self.assertRaises(frappe.PermissionError, msg=f"{kullanici} {bicim}"):
                            self.frappe_istegi(kullanici, **bicim)

    def test_onek_yalniz_o_uygulamada_tanimlanan_islevi_acar(self):
        """Test olmayan bir modül de Frappe işlevini içe aktarabilir. Ada değil, işlevin tanımına bakılır."""
        from sales_partner_core import api
        from sales_partner_core.crm import tradehub_modulleri

        with patch.object(api, "yabanci", search_link, create=True):
            self.assertFalse(proje_izni.uc_izinli("sales_partner_core.api.yabanci"))
        # Dışarıya açık olmayan ve var olmayan işlev de izinli değildir.
        self.assertFalse(proje_izni.uc_izinli("sales_partner_core.crm.proje_izni.onbellegi_temizle"))
        self.assertFalse(proje_izni.uc_izinli("sales_partner_core.api.olmayan"))
        # Kapalı modüldeki bir okuma adı, içe aktarılmış Frappe işlevi olabilir.
        kapali_modul = tradehub_modulleri.KAPALI_TRADEHUB_MODULLERI[0]
        for tanim, okuma in (("frappe.desk.search", False), (kapali_modul, True)):
            with patch.object(proje_izni, "_tanim_modulu", return_value=tanim):
                self.assertFalse(proje_izni.uc_izinli("tradehub_core.api.order.search_x"), tanim)
                self.assertEqual(proje_izni.okuma_ucu(f"{kapali_modul}.search_x"), okuma, tanim)

    def test_uygulama_modulleri_baska_uygulamanin_acik_islevini_tasimaz(self):
        """Test olmayan bir modül başka uygulamanın açık işlevini içe aktarırsa bu test kalır. İşlevi modülüyle çağırın."""
        import importlib
        import os

        kok = frappe.get_app_path("sales_partner_core")
        yabancilar, bakilan = [], 0
        for klasor, alt_klasorler, dosyalar in os.walk(kok):
            alt_klasorler[:] = [k for k in alt_klasorler if k not in ("tests", "node_modules", "__pycache__")]
            for dosya in dosyalar:
                if not dosya.endswith(".py") or dosya.startswith("test_"):
                    continue
                ad = "sales_partner_core." + os.path.relpath(os.path.join(klasor, dosya), kok)[: -len(".py")].replace(os.sep, ".")
                try:
                    modul = importlib.import_module(ad.removesuffix(".__init__"))
                except ImportError:
                    # Kurulu olmayan isteğe bağlı bir uygulamayı kullanan modül. O modülü Frappe de yükleyemez.
                    continue
                bakilan += 1
                for islev_adi, islev in vars(modul).items():
                    modulu = getattr(islev, "__module__", None) or ""
                    if callable(islev) and any(islev is acik for acik in frappe.whitelisted) and not modulu.startswith("sales_partner_core."):
                        yabancilar.append(f"{ad}.{islev_adi}")
        self.assertGreater(bakilan, 50)
        self.assertEqual(yabancilar, [])

    def test_adi_okuma_olan_ama_yazan_tradehub_islevleri_kisitli_role_kapalidir(self):
        self.tek_projeye_indir()
        uc = "/api/method/tradehub_core.api.seller.get_inquiry"
        for kullanici in (DESTEK, MUHASEBE):
            with self.assertRaises(frappe.PermissionError, msg=kullanici):
                self.frappe_istegi(kullanici, uc)
            # Mağaza sayfası oturumsuz ziyaretçiye açıktır. Oturumu açık çalışana da açılır.
            self.assertIsNone(self.frappe_istegi(kullanici, "/api/method/tradehub_core.api.seller.get_storefront_layout"), kullanici)
        self.assertIsNone(self.frappe_istegi(SAHIP, uc))
        self.assertIsNone(self.frappe_istegi(DESTEK, "/api/method/tradehub_core.api.seller.get_reviews"))

    def test_izinli_istekte_sorgu_calismaz_ve_kanca_hata_verirse_istek_surer(self):
        # Kanca önce isteğe bakar. İzinli istekte kullanıcının projesi ve proje sayısı okunmaz.
        with (
            patch.object(proje_izni, "kapsam", side_effect=AssertionError("Sıcak yolda kullanıcının projesi okunmamalı.")),
            patch.object(proje_izni, "cok_projeli_mi", side_effect=AssertionError("Sıcak yolda proje sayılmamalı.")),
        ):
            for uc in self.IZINLI_UCLAR:
                self.assertIsNone(self.frappe_istegi(self.sahip2, f"/api/method/{uc}"), uc)
            for yol in self.ACIK_ADRESLER:
                self.assertIsNone(self.frappe_istegi(self.sahip2, yol), yol)
        # Proje sayısı bir istekte bir kez okunur.
        proje_izni.onbellegi_temizle()
        with patch.object(frappe.db, "count", wraps=frappe.db.count) as sayim:
            for _ in range(4):
                self.assertTrue(proje_izni.cok_projeli_mi())
        self.assertEqual(sayim.call_count, 1)
        # Olumlu satır: karar verilirken hata olsa da izinli istek geçer. İzinli istekte o koda hiç girilmez.
        with patch.object(proje_izni, "kapsam", side_effect=RuntimeError("deneme hatası")):
            self.assertIsNone(self.frappe_istegi(self.sahip2, "/api/method/sales_partner_core.rest.yonlendir", sorgu={"yol": "oturum"}))

    def test_karar_verilirken_hata_olursa_izinli_olmayan_istek_reddedilir(self):
        """Eski kod bu durumda isteği geçiriyordu. Karar verilemeyen istek artık kapalı tarafa düşer."""
        ornekler = (
            {"yol": "/api/resource/User"},
            {"yol": "/api/method/crm.api.session.get_users"},
            {"yol": "/api/method/frappe.ping", "sorgu": {"cmd": "crm.api.session.get_users"}},
            {"yol": "/app"},
        )
        for hatali in ("kapsam", "cok_projeli_mi"):
            with patch.object(proje_izni, hatali, side_effect=RuntimeError("deneme hatası")):
                for ornek in ornekler:
                    for kullanici in (self.sahip2, self.ortak2, SAHIP):
                        with self.assertRaises(frappe.PermissionError, msg=f"{hatali} {kullanici} {ornek}"):
                            self.frappe_istegi(kullanici, **ornek)
                    # Olumlu satır: site yöneticisi kuralın dışındadır. Onun isteğinde karar koduna hiç girilmez.
                    self.assertIsNone(self.frappe_istegi("Administrator", **ornek), str(ornek))
        # Rol okunamazsa da istek reddedilir.
        with patch.object(frappe, "get_roles", side_effect=RuntimeError("deneme hatası")):
            with self.assertRaises(frappe.PermissionError):
                self.frappe_istegi(self.sahip2, "/api/resource/User")

    def test_sayfa_adresleri_izin_listesidir(self):
        for yol in self.KAPALI_SAYFALAR:
            for kullanici in (self.sahip2, self.ortak2):
                with self.assertRaises(frappe.PermissionError, msg=f"{kullanici} {yol!r}"):
                    self.frappe_istegi(kullanici, yol)
        # Olumlu satır: izinli sayfalar ve dosya adresleri açıktır.
        for yol in self.ACIK_ADRESLER:
            for kullanici in (self.sahip2, self.ortak2):
                self.assertIsNone(self.frappe_istegi(kullanici, yol), f"{kullanici} {yol!r}")
        # Olumlu satır: kural sistem yöneticisine, misafire ve tek projeli siteye uygulanmaz.
        for yol in self.KAPALI_SAYFALAR:
            for kullanici in ("Administrator", "Guest"):
                self.assertIsNone(self.frappe_istegi(kullanici, yol), f"{kullanici} {yol!r}")
        frappe.set_user("Administrator")
        frappe.db.delete("SP Proje", {"name": ("!=", "istoc")})
        for yol in self.KAPALI_SAYFALAR:
            self.assertIsNone(self.frappe_istegi(SAHIP, yol), yol)

    def test_dosya_adresiyle_ya_da_kutuphane_adiyla_yukleme_kapalidir(self):
        """`upload_file` ucu var olan bir dosyayı adresiyle ya da kayıt adıyla yeniden bağlayabilir.

        Bu uygulamanın ekranı dosyayı `crm/ekler` ucundan yükler. Ekip paneli dosyanın içeriğini gönderir.
        İki ekran da bu iki girdiyi kullanmaz. Girdi varsa istek kapalıdır.
        """
        for yol in ("/api/method/upload_file", "/api/v2/method/upload_file"):
            for alan, deger in (("file_url", "/private/files/gizli.pdf"), ("library_file_name", "abc123")):
                for girdi in ({"sorgu": {alan: deger}}, {"form": {alan: deger, "is_private": "1"}}, {"govde": {alan: deger}}):
                    for kullanici in (self.sahip2, self.ortak2, ORTAK):
                        with self.assertRaises(frappe.PermissionError, msg=f"{kullanici} {yol} {girdi}"):
                            self.frappe_istegi(kullanici, yol, **girdi)
        with self.assertRaises(frappe.PermissionError):
            self.frappe_istegi(self.sahip2, "/", form={"cmd": "upload_file", "file_url": "/private/files/gizli.pdf"})
        # Olumlu satır: içerikle yükleme açıktır. Boş girdi de isteği kapatmaz.
        for girdi in ({"form": {"is_private": "1", "doctype": "CRM Lead", "docname": "x"}}, {"form": {"file_url": "", "library_file_name": ""}}, {}):
            self.assertIsNone(self.frappe_istegi(self.sahip2, "/api/method/upload_file", **girdi), str(girdi))
        # Olumlu satır: başka bir uçtaki `file_url` girdisi kurala girmez.
        self.assertIsNone(self.frappe_istegi(self.sahip2, "/api/method/sales_partner_core.rest.yonlendir", sorgu={"yol": "oturum", "file_url": "/private/files/a.pdf"}))
        # Olumlu satır: sistem yöneticisi ve tek projeli site etkilenmez.
        self.assertIsNone(self.frappe_istegi("Administrator", "/api/method/upload_file", form={"file_url": "/private/files/gizli.pdf"}))
        frappe.set_user("Administrator")
        frappe.db.delete("SP Proje", {"name": ("!=", "istoc")})
        self.assertIsNone(self.frappe_istegi(SAHIP, "/api/method/upload_file", form={"file_url": "/private/files/gizli.pdf"}))

    def test_misafirken_gelen_yem_istek_reddedilir(self):
        """Öteki uygulamaların kimlik kancaları bu kancadan sonra çalışır ve misafiri bir kullanıcıya çevirebilir.

        Frappe sonra `cmd` alanındaki işlevi çalıştırır. Bu yüzden misafir isteği iki durumda reddedilir:
        adresteki işlev adı ile `cmd` alanı farklıysa ve izinli olmayan istek kimlik başlığı taşıyorsa.
        """
        katalog = "/api/method/tradehub_core.api.v1.catalog.list_products"
        mcp = "/api/method/tradehub_core.seo_helper.mcp.api.list_tools"
        hedef = "crm.api.session.get_users"
        jeton = {"Authorization": "Bearer deneme-jeton"}
        for yol in (katalog, mcp, "/api/method/frappe.ping", "/api/v2/method/ping"):
            for girdi in ({"sorgu": {"cmd": hedef}}, {"form": {"cmd": hedef}}, {"govde": {"cmd": hedef}}):
                for basliklar in (jeton, {"X-MCP-Key": "deneme"}, None):
                    with self.assertRaises(frappe.PermissionError, msg=f"{yol} {girdi} {basliklar}"):
                        self.frappe_istegi("Guest", yol, basliklar=basliklar, **girdi)
        # İzinli bir ad da yem olamaz: iki ad farklıysa istek reddedilir.
        with self.assertRaises(frappe.PermissionError):
            self.frappe_istegi("Guest", katalog, sorgu={"cmd": "tradehub_core.api.v1.catalog.delete_product"}, basliklar=jeton)
        # Kimlik başlığı taşıyan misafir isteği izinli olmayan bir adrese gidemez.
        for yol in ("/api/method/crm.api.session.get_users", "/api/resource/User", "/api/v2/document/CRM Lead", "/app", "/CRM Lead/x"):
            for basliklar in (jeton, {"Authorization": "token a:b"}, {"Authorization": "Basic YTpi"}, {"X-MCP-Key": "deneme"}):
                with self.assertRaises(frappe.PermissionError, msg=f"{yol} {basliklar}"):
                    self.frappe_istegi("Guest", yol, basliklar=basliklar)
        with self.assertRaises(frappe.PermissionError):
            self.frappe_istegi("Guest", "/", sorgu={"cmd": hedef}, basliklar=jeton)
        # Olumlu satırlar: olağan misafir istekleri geçer.
        for yol, girdi in (
            ("/api/method/login", {"form": {"usr": "a@b.test", "pwd": "x"}}),
            ("/", {"form": {"cmd": "login", "usr": "a@b.test", "pwd": "x"}}),
            ("/api/method/login", {"form": {"cmd": "login"}}),
            (katalog, {"basliklar": jeton}),
            (mcp, {"basliklar": {"X-MCP-Key": "deneme"}}),
            ("/api/method/tradehub_core.api.observability.metrics", {"basliklar": jeton}),
            ("/api/method/sales_partner_core.eposta.mailgun_olayi", {"govde": {"signature": {}}}),
            ("/api/method/sales_partner_core.rest.yonlendir", {"sorgu": {"yol": "teklif-baglantisi/abc"}}),
            ("/api/resource/CRM Lead", {}),
            ("/api/method/crm.api.session.get_users", {}),
            ("/app", {}),
            ("/login", {}),
        ):
            self.assertIsNone(self.frappe_istegi("Guest", yol, **girdi), f"{yol} {girdi}")
        # Olumlu satır: tek projeli sitede misafir isteği hiç reddedilmez.
        frappe.set_user("Administrator")
        frappe.db.delete("SP Proje", {"name": ("!=", "istoc")})
        self.assertIsNone(self.frappe_istegi("Guest", katalog, sorgu={"cmd": hedef}, basliklar=jeton))
        self.assertIsNone(self.frappe_istegi("Guest", "/api/resource/User", basliklar=jeton))

    def test_bu_kancadan_sonra_calisan_her_kimlik_kancasi_incelenmis_olmalidir(self):
        """Yeni bir `auth_hooks` kancası eklenirse bu test kalır. Kancayı okuyun ve listeye notuyla ekleyin.

        Sonradan çalışan kanca kullanıcıyı değiştirebilir. İstek kuralı o kullanıcıyı görmeden karar vermiş olur.
        """
        kancalar = frappe.get_hooks("auth_hooks")
        kendi = "sales_partner_core.crm.proje_izni.istek_denetle"
        self.assertIn(kendi, kancalar)
        otekiler = [k for k in kancalar if k != kendi]
        incelenmemis = [k for k in otekiler if k not in proje_izni.INCELENEN_KIMLIK_KANCALARI]
        self.assertEqual(incelenmemis, [], "İncelenmemiş kimlik kancası var. Kancayı okuyun, sonra `INCELENEN_KIMLIK_KANCALARI` listesine ekleyin.")
        for kanca, notu in proje_izni.INCELENEN_KIMLIK_KANCALARI.items():
            self.assertTrue(notu.strip().endswith("."), kanca)
        # Listedeki kanca kurulu uygulamada gerçekten varsa çözülebilmelidir. Adı değişen kanca listeden düşer.
        for kanca in otekiler:
            self.assertTrue(callable(frappe.get_attr(kanca)), kanca)
        # Öteki kancaların okuduğu kimlik başlıkları kuralın bildiği başlıklardır.
        self.assertEqual(set(proje_izni.KIMLIK_BASLIKLARI), {"Authorization", "X-MCP-Key"})

    def test_kural_karar_verdikten_sonra_rol_onbellegini_tasimaz(self):
        """`tradehub_core` ekip kapısı bu kancadan sonra kullanıcının rollerini yeniden okur. İzin kancaları güncel role bakmalıdır."""
        profilsiz = self.profilsiz_kullanici("Sales User")
        with self.assertRaises(frappe.PermissionError):
            self.kararli_istek(profilsiz, "/api/resource/User")
        # Rol bu istek içinde değişir. Karar önbelleği taşınsaydı kullanıcı hâlâ proje kullanıcısı sayılırdı.
        with patch.object(frappe, "get_roles", return_value=["Sales User", "System Manager", "All"]):
            self.assertEqual(proje_izni.kapsam(profilsiz), (False, None))

    def kararli_istek(self, kullanici: str, yol: str):
        """`frappe_istegi` gibidir ama istek önbelleğini karardan sonra silmez."""
        from frappe.app import make_form_dict
        from werkzeug.test import EnvironBuilder
        from werkzeug.wrappers import Request

        frappe.set_user(kullanici)
        proje_izni.onbellegi_temizle()
        frappe.local.request = Request(EnvironBuilder(method="GET", path=yol).get_environ())
        make_form_dict(frappe.local.request)
        try:
            return proje_izni.istek_denetle()
        finally:
            frappe.local.request = None
            frappe.local.form_dict = frappe._dict()

    def test_satis_kullanicisi_kisiye_ve_kuruma_bagli_notu_ve_gorevi_listeleyemez(self):
        """Frappe CRM, kişiye ve kuruma bağlı notu ve görevi bütün satış kullanıcılarına açar.

        Frappe CRM'in koşulu üst düzeyde "or" taşır ve parantezsiz döner. Frappe koşulları parantezsiz "and" ile birleştirir.
        Proje koşulu o yüzden yalnız son "or" parçasına bağlanırdı. Sunucu öteki uygulamaların koşulunu parantezle sarar.
        """
        frappe.set_user("Administrator")
        satirlar = {}
        for proje, adlar in (("birinci", self.birinci_adlar), ("ikinci", self.ikinci_adlar)):
            for tablo in ("FCRM Note", "CRM Task"):
                for hedef, tur in (("Contact", "kisi"), ("CRM Organization", "kurum")):
                    belge = frappe.get_doc(
                        {"doctype": tablo, "title": f"{proje} {tablo} {tur}", "content": "x", "reference_doctype": hedef, "reference_docname": adlar[tur]}
                    ).insert()
                    satirlar.setdefault((proje, tablo), []).append(belge.name)
        for kullanici, kendi, yabanci in ((self.ortak2, "ikinci", "birinci"), (ORTAK, "birinci", "ikinci"), (LIDER, "birinci", "ikinci")):
            for tablo in ("FCRM Note", "CRM Task"):
                adlar = self.liste(kullanici, tablo)
                for ad in satirlar[(yabanci, tablo)]:
                    self.assertNotIn(ad, adlar, f"{kullanici} {tablo}")
                # Olumlu satır: Frappe CRM'in kuralı proje içinde sürer. Satış kullanıcısı kendi projesinin satırını görür.
                for ad in satirlar[(kendi, tablo)]:
                    self.assertIn(ad, adlar, f"{kullanici} {tablo}")
        # Birinci projenin örnek notları da ikinci projenin ortağına görünmez.
        ornekler = [f"NOT-000{no}" for no in range(1, 9)]
        ornek_adlar = set(frappe.get_all("FCRM Note", filters={"sp_kod": ("in", ornekler)}, pluck="name"))
        self.assertEqual(len(ornek_adlar), 8)
        self.assertFalse(set(self.liste(self.ortak2, "FCRM Note")) & ornek_adlar)
        self.assertTrue(ornek_adlar <= set(self.liste(SAHIP, "FCRM Note")))

    def test_baska_uygulamanin_kosulu_parantezle_doner_bos_kosul_bos_kalir(self):
        proje_izni.kosullari_sar()
        # Frappe CRM'in koşulu satış kullanıcısında üst düzeyde "or" taşır. Sarılınca tek parça olur.
        # Not ve görev koşulu her Frappe CRM sürümünde yoktur. Test yalnız kurulu sürümün kancasındaki yolları dener.
        kancadaki = {yol for yollar in frappe.get_hooks("permission_query_conditions").values() for yol in yollar}
        yollar = [
            yol
            for yol in (
                "crm.permissions.reference_records.get_note_permission_query_conditions",
                "crm.permissions.reference_records.get_task_permission_query_conditions",
                "crm.permissions.org_hierarchy.get_lead_permission_query_conditions",
                "crm.permissions.org_hierarchy.get_deal_permission_query_conditions",
            )
            if yol in kancadaki
        ]
        self.assertGreaterEqual(len(yollar), 2)
        for yol in yollar:
            islev = frappe.get_attr(yol)
            kosul = frappe.call(islev, self.ortak2, doctype="FCRM Note")
            self.assertIn(" OR ", kosul, yol)
            self.assertTrue(kosul.startswith("(") and kosul.endswith(")"), yol)
            # Dıştaki parantez bütün koşulu sarar: içteki derinlik sona kadar sıfıra inmez.
            derinlik = 0
            for sira, harf in enumerate(kosul):
                derinlik += (harf == "(") - (harf == ")")
                self.assertTrue(derinlik > 0 or sira == len(kosul) - 1, yol)
            # Boş koşul boş kalır. Satış yöneticisinde Frappe CRM koşul vermez.
            self.assertFalse(frappe.call(islev, self.sahip2, doctype="FCRM Note"), yol)
            # İşlev bir kez sarılır. Adı ve imzası korunur.
            self.assertTrue(getattr(islev, proje_izni.SARILI, False), yol)
            proje_izni.onbellegi_temizle()
            proje_izni.kosullari_sar()
            self.assertIs(frappe.get_attr(yol), islev, yol)
            self.assertEqual(islev.__name__, yol.rsplit(".", 1)[1])
        # Üst düzeyde "or" taşımayan koşul olduğu gibi kalır. Öteki uygulamanın testleri koşulun metnini karşılaştırır.
        ornekler = {
            "`tabX`.`a` = 'b'": False,
            "(`tabX`.`a` = 'b' or `tabX`.`c` = 'd')": False,
            "`tabX`.`a` in (select `n` from `tabY` where `p` = 1 or `q` = 2)": False,
            "`tabX`.`a` = 'x or y' and `tabX`.`b` = 1": False,
            "`tabX`.`or` = 1": False,
            "`tabX`.`a` = 'it''s or' and 1 = 1": False,
            "`tabX`.`a` = 1 or `tabX`.`b` = 2": True,
            "(`tabX`.`a` = 1) OR (`tabX`.`b` = 2)": True,
            "`tabX`.`a` = 1 xor `tabX`.`b` = 2": True,
            "`tabX`.`a` = 1 || `tabX`.`b` = 2": True,
            "`tabX`.`a` = 1) or (1 = 1": True,
            "`tabX`.`a` = 'bitmeyen": True,
            # "or" kelimesinin ardından boşluk gelmeyebilir: ters tırnak, tırnak ya da parantez gelir.
            "`tabX`.`a` = 1 or`tabX`.`b` = 2": True,
            "a = 1 or'x' = b": True,
            'a = 1 or"x" = b': True,
            "a = 1 or(b = 2)": True,
            "(a = 1)or(b = 2)": True,
            "a = 'x'or b = 2": True,
            "a = 1 OR\nb = 2": True,
            "a = 1 xor`b` = 2": True,
            "a = 1or b = 2": True,
            # Yorum parantezi gizleyebilir. Yorum işareti taşıyan koşul her zaman sarılır.
            "a = 1 /* ( */ or b = 2 /* ) */": True,
            "(a = 1 /* ) or ( */ and b = 2)": True,
            "(a = 1 -- )\n or b = 2)": True,
            "(a = 1 # )\n or b = 2)": True,
            "a = 1 -- yorum": True,
            # "or" başka bir kelimenin parçasıysa koşul olduğu gibi kalır.
            "`tabX`.`a` = 1 and color = 2 and sorter = 3": False,
            "order_no = 1 and (factor = 2 or x = 3)": False,
        }
        for kosul, beklenen in ornekler.items():
            self.assertEqual(proje_izni.ust_duzey_or_var(kosul), beklenen, kosul)
        tradehub = "tradehub_core.permissions.helpdesk_ticket_query_conditions"
        if frappe.db.exists("DocType", "Helpdesk Canned Response"):
            self.assertTrue(getattr(frappe.get_attr(tradehub), proje_izni.SARILI, False))
        # Bu uygulamanın kendi koşulu da her zaman parantezlidir.
        kendi = proje_izni.sorgu_kosulu(self.ortak2, doctype="CRM Lead")
        self.assertTrue(kendi.startswith("(") and kendi.endswith(")"))
        # Sarma hata verirse istek durmaz ve işlev olduğu gibi kalır.
        proje_izni.onbellegi_temizle()
        with patch.object(proje_izni, "_sar", side_effect=RuntimeError("deneme hatası")):
            self.assertIsNone(proje_izni.kosullari_sar())

    def test_projesi_ve_bagi_olmayan_satir_varsayilan_projenindir(self):
        frappe.set_user("Administrator")
        # Sahibi olmayan aday ve bağı olmayan, yöneticinin açtığı not. İkisinin de projesi yazılı değildir.
        aday = frappe.get_doc({"doctype": "CRM Lead", "first_name": "Sahipsiz", "lead_owner": None}).insert(ignore_permissions=True)
        frappe.db.set_value("CRM Lead", aday.name, "lead_owner", None, update_modified=False)
        not_ = frappe.get_doc({"doctype": "FCRM Note", "title": "Bağsız not", "content": "x"}).insert(ignore_permissions=True)
        onceki = frappe.conf.get("sp_varsayilan_proje")
        try:
            frappe.conf.sp_varsayilan_proje = None
            for kullanici in (SAHIP, self.sahip2):
                self.assertNotIn(aday.name, self.liste(kullanici, "CRM Lead"), kullanici)
                self.assertNotIn(not_.name, self.liste(kullanici, "FCRM Note"), kullanici)
            frappe.conf.sp_varsayilan_proje = "segika"
            self.assertIn(aday.name, self.liste(self.sahip2, "CRM Lead"))
            self.assertIn(not_.name, self.liste(self.sahip2, "FCRM Note"))
            self.assertNotIn(aday.name, self.liste(SAHIP, "CRM Lead"))
            self.assertNotIn(not_.name, self.liste(SAHIP, "FCRM Note"))
        finally:
            frappe.conf.sp_varsayilan_proje = onceki
