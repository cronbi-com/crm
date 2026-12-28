"""“Hesabım” uçlarının testleri. Kişi yalnız kendi kaydını okur ve yalnız izinli alanları yazar."""

from unittest.mock import patch

import frappe
from frappe.utils.password import check_password, update_password

from sales_partner_core import hesabim
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, OPERASYON, ORTAK, SAHIP
from sales_partner_core.crm.test_proje_yalitimi import YalitimTesti

DESTEK = "destek@ornek.test"
ESKI = "eski-Deneme-parolasi-51"
YENI = "yeni-Deneme-parolasi-84"


class TestHesabim(YalitimTesti):
    def setUp(self):
        super().setUp()
        for kisi in (ORTAK, SAHIP):
            frappe.cache.delete(hesabim.sayac_adi(kisi))

    def oku(self, kisi):
        durum, yanit = self.istek(kisi, "GET", "hesabim")
        self.assertEqual(durum, 200, yanit)
        return yanit

    def test_her_rol_kendi_hesabini_okur(self):
        for kisi, rol in ((SAHIP, "sahip"), (MUHASEBE, "muhasebe"), (OPERASYON, "operasyon"), (DESTEK, "destek"), (LIDER, "ag-lideri"), (ORTAK, "ortak")):
            yanit = self.oku(kisi)
            self.assertEqual([yanit["eposta"], yanit["rol"], yanit["proje_adi"]], [kisi, rol, frappe.db.get_value("SP Proje", "istoc", "ad")])
        self.assertEqual(self.istek("Guest", "GET", "hesabim")[0], 401)

    def test_kisi_adini_ve_telefonunu_degistirir_baska_alan_degismez(self):
        roller = sorted(frappe.get_roles(ORTAK))
        durum, yanit = self.istek(
            ORTAK,
            "PUT",
            "hesabim",
            {
                "ad": " Deneme  İkinci ",
                "soyad": "Kişi",
                "telefon": "0555 111 22 33",
                # Hepsi yok sayılır. Kişi başkasının hesabını ve kendi rolünü yazamaz.
                "eposta": "baska@ornek.test",
                "rol": "sahip",
                "kullanici": SAHIP,
                "name": SAHIP,
                "enabled": 0,
                "roles": [{"role": "System Manager"}],
            },
        )
        self.assertEqual(durum, 200, yanit)
        self.assertEqual([yanit["ad"], yanit["soyad"], yanit["telefon"]], ["Deneme İkinci", "Kişi", "+90 555 111 22 33"])
        self.assertEqual([yanit["eposta"], yanit["rol"]], [ORTAK, "ortak"])
        frappe.set_user("Administrator")
        kayit = frappe.db.get_value("User", ORTAK, ["full_name", "enabled", "mobile_no"], as_dict=True)
        self.assertEqual([kayit.full_name, kayit.enabled, kayit.mobile_no], ["Deneme İkinci Kişi", 1, "+90 555 111 22 33"])
        self.assertEqual(sorted(frappe.get_roles(ORTAK)), roller)
        self.assertNotEqual(frappe.db.get_value("User", SAHIP, "first_name"), "Deneme İkinci")
        # Oturum yanıtı yeni adı taşır. Menüdeki ad böyle değişir.
        self.assertEqual(self.istek(ORTAK, "GET", "oturum")[1]["kullanici"]["ad"], "Deneme İkinci Kişi")

    def test_yanlis_bilgi_kaydedilmez(self):
        once = self.oku(ORTAK)
        for govde, kod in (
            (None, "alan-eksik"),
            ({"ad": "  ", "soyad": "", "telefon": ""}, "ad-gerekli"),
            ({"ad": "A" * 61, "soyad": "", "telefon": ""}, "ad-uzun"),
            ({"ad": "<b>Ad</b>", "soyad": "", "telefon": ""}, "ad-gecersiz"),
            ({"ad": ["x"], "soyad": "", "telefon": ""}, "ad-gerekli"),
            ({"ad": "Ad", "soyad": "", "telefon": "abc"}, "telefon-gecersiz"),
        ):
            durum, yanit = self.istek(ORTAK, "PUT", "hesabim", govde)
            self.assertEqual([durum, yanit["kod"]], [400, kod], govde)
        self.assertEqual(self.oku(ORTAK), once)

    def test_rolleri_degistirmez(self):
        """User kaydını baştan kaydetmek ERPNext'in “Employee” rolünü siler. Ad değişince roller aynı kalmalıdır."""
        frappe.set_user("Administrator")
        for rol in ("Employee", "Employee Self Service"):
            if not frappe.db.exists("Role", rol):
                frappe.get_doc({"doctype": "Role", "role_name": rol}).insert(ignore_permissions=True)
            frappe.get_doc({"doctype": "Has Role", "parent": ORTAK, "parenttype": "User", "parentfield": "roles", "role": rol}).db_insert()

        def oku():
            return sorted(frappe.get_all("Has Role", {"parent": ORTAK, "parenttype": "User"}, pluck="role"))

        once = oku()
        self.assertEqual(self.istek(ORTAK, "PUT", "hesabim", {"ad": "Yeni", "soyad": "Ad", "telefon": ""})[0], 200)
        frappe.set_user("Administrator")
        self.assertEqual(oku(), once)

    def test_kayit_hatasi_anlasilir_doner(self):
        for hata, beklenen in (
            (frappe.TimestampMismatchError("iç bilgi"), [409, "kayit-degisti"]),
            (frappe.ValidationError("iç bilgi"), [400, "bilgi-gecersiz"]),
        ):
            with patch.object(hesabim, "_yaz", side_effect=hata):
                durum, yanit = self.istek(ORTAK, "PUT", "hesabim", {"ad": "Yeni", "soyad": "Ad", "telefon": ""})
            self.assertEqual([durum, yanit["kod"]], beklenen)
            self.assertNotIn("iç bilgi", yanit["mesaj"])

    def test_baskasinin_telefonu_yazilamaz(self):
        self.assertEqual(self.istek(SAHIP, "PUT", "hesabim", {"ad": "Sahip", "soyad": "", "telefon": "0555 444 33 22"})[0], 200)
        durum, yanit = self.istek(ORTAK, "PUT", "hesabim", {"ad": "Ortak", "soyad": "", "telefon": "0555 444 33 22"})
        self.assertEqual([durum, yanit["kod"]], [409, "telefon-kullaniliyor"])
        self.assertNotIn(SAHIP, yanit["mesaj"])

    def parola(self, kisi, mevcut, yeni):
        return self.istek(kisi, "POST", "hesabim/parola", {"mevcut": mevcut, "yeni": yeni})

    def test_parola_kurallari(self):
        update_password(ORTAK, ESKI)
        for mevcut, yeni, kod in (
            ("yanlis", YENI, "parola-yanlis"),
            ("", YENI, "parola-gerekli"),
            (ESKI, "", "parola-gerekli"),
            (ESKI, "kisa1", "parola-kisa"),
            (ESKI, "x" * 600, "parola-uzun"),
            (ESKI, ESKI, "parola-ayni"),
            (["a"], YENI, "parola-gerekli"),
        ):
            frappe.cache.delete(hesabim.sayac_adi(ORTAK))
            durum, yanit = self.parola(ORTAK, mevcut, yeni)
            self.assertEqual([durum, yanit["kod"]], [400, kod])
        frappe.set_user("Administrator")
        self.assertEqual(check_password(ORTAK, ESKI), ORTAK)

    def test_frappenin_parola_gucu_kurali_uygulanir(self):
        update_password(ORTAK, ESKI)
        frappe.db.set_single_value("System Settings", {"enable_password_policy": 1, "minimum_password_score": 4})
        frappe.clear_cache()
        durum, yanit = self.parola(ORTAK, ESKI, "password1")
        self.assertEqual([durum, yanit["kod"]], [400, "parola-zayif"])
        self.assertNotIn("password1", yanit["mesaj"])

    def test_cok_deneme_durdurulur_ve_yalniz_o_kisiyi_etkiler(self):
        update_password(ORTAK, ESKI)
        for _ in range(hesabim.DENEME_SINIRI):
            self.assertEqual(self.parola(ORTAK, "yanlis", YENI)[0], 400)
        durum, yanit = self.parola(ORTAK, ESKI, YENI)
        self.assertEqual([durum, yanit["kod"]], [429, "cok-deneme"])
        update_password(SAHIP, ESKI)
        self.assertEqual(self.parola(SAHIP, "yanlis", YENI)[1]["kod"], "parola-yanlis")

    def test_dogru_parola_sayaci_hemen_siler(self):
        update_password(ORTAK, ESKI)
        for _ in range(hesabim.DENEME_SINIRI - 1):
            self.parola(ORTAK, "yanlis", YENI)
        # Parola doğru, yeni parola uygun değil. Bu bir parola tahmini değildir.
        self.assertEqual(self.parola(ORTAK, ESKI, ESKI)[1]["kod"], "parola-ayni")
        self.assertIsNone(frappe.cache.get(hesabim.sayac_adi(ORTAK)))
        self.assertEqual(self.parola(ORTAK, "yanlis", YENI)[1]["kod"], "parola-yanlis")

    def test_sayac_suresiz_kalmaz(self):
        update_password(ORTAK, ESKI)
        sayac = hesabim.sayac_adi(ORTAK)
        frappe.cache.set(sayac, 2)
        self.assertEqual(frappe.cache.ttl(sayac), -1)
        self.parola(ORTAK, "yanlis", YENI)
        self.assertEqual(int(frappe.cache.get(sayac)), 3)
        self.assertTrue(0 < frappe.cache.ttl(sayac) <= hesabim.DENEME_SURESI)

    def test_oteki_oturumlar_kapanmazsa_parola_yine_degisir_ve_sonuc_soylenir(self):
        update_password(ORTAK, ESKI)
        with patch.object(hesabim, "clear_sessions", side_effect=RuntimeError(YENI)):
            durum, yanit = self.parola(ORTAK, ESKI, YENI)
        self.assertEqual([durum, yanit["diger_oturumlar_kapandi"]], [200, False])
        self.assertNotIn(YENI, str(yanit))
        frappe.set_user("Administrator")
        self.assertEqual(check_password(ORTAK, YENI), ORTAK)
        self.assertIs(self.parola(ORTAK, YENI, ESKI)[1]["diger_oturumlar_kapandi"], True)

    def test_parolasi_olmayan_hesap(self):
        frappe.db.delete("__Auth", {"doctype": "User", "name": ORTAK, "fieldname": "password"})
        self.assertIs(self.oku(ORTAK)["parola_var"], False)
        durum, yanit = self.parola(ORTAK, "herhangi", YENI)
        self.assertEqual([durum, yanit["kod"]], [409, "parola-yok"])

    def test_beklenmeyen_hata_parolayi_tasimaz(self):
        update_password(ORTAK, ESKI)
        with patch.object(hesabim, "update_password", side_effect=RuntimeError(YENI)):
            durum, yanit = self.parola(ORTAK, ESKI, YENI)
        self.assertEqual([durum, yanit["kod"]], [500, "sunucu-hatasi"])
        self.assertNotIn(YENI, str(yanit))
