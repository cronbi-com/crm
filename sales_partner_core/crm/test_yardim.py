"""Yardım ekranının iletişim kişileri.

Kabul cümlesi: Yardım ekranının iletişim kişileri backend'den gelir ve projeye özeldir.
Oturumu açık her rol okur. Adresleri işletme sahibi e-posta ayarları formunda girer.
Adresi girilmemiş kişi bağlantı taşımaz. Cümle adresin girilmediğini ve kimin gireceğini söyler.

İlk yedi test frontend'in örnek API testlerinin karşılığıdır. Kaynak: `src/baglanti/api/mock/yardim.test.ts`.
Öteki testler canlı siteyi dener: ayarı olmayan proje hiçbir örnek adres dönmez.
"""

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, OPERASYON, ORTAK, SAHIP, CrmTesti

GIRILMEDI = "Bu e-posta adresi henüz girilmedi. Adresi işletme sahibi girer."
GIRILMEDI_SAHIP = "Bu e-posta adresi henüz girilmedi. Adresi “Yardım ekranındaki kişiler” ekranında girin."
ISTOC = [
    ["muhasebe", "Elif Aksoy", "muhasebe@ornek.test", True, "Bu konuya Elif Aksoy bakar."],
    ["operasyon", "Kerem Polat", "operasyon@ornek.test", True, "Bu konuya Kerem Polat bakar."],
    ["sahip", "Murat Bey", "murat@ornek.test", True, "Bu konuya Murat Bey bakar."],
]
SEGIKA = [
    ["muhasebe", "Segika muhasebe ekibi", "muhasebe@segika.ornek.test", True, "Bu konuya Segika muhasebe ekibi bakar."],
    ["operasyon", None, "destek@segika.ornek.test", True, "Bu konuya operasyon ekibi bakar."],
    ["sahip", None, None, False, GIRILMEDI],
]
SAHIP2, ORTAK2 = sinama.IKINCI_PROJE_KULLANICILARI["sahip"][0], sinama.IKINCI_PROJE_KULLANICILARI["ortak"][0]
ALAN_ADLARI = [f"yardim_{rol}_{ek}" for rol in ("muhasebe", "operasyon", "sahip") for ek in ("adi", "eposta")]


class YardimTesti(CrmTesti):
    def setUp(self):
        super().setUp()
        frappe.set_user("Administrator")

    def istek(self, kullanici: str, yontem: str, yol: str, govde=None):
        frappe.set_user(kullanici)
        try:
            return sinama.cagir(yontem, yol, govde)
        finally:
            frappe.set_user("Administrator")

    def kisiler(self, kullanici: str) -> list[dict]:
        durum, govde, _ = self.istek(kullanici, "GET", "yardim/kisiler")
        self.assertEqual(durum, 200, govde)
        self.assertEqual(list(govde), ["kisiler"])
        return govde["kisiler"]

    def ozet(self, kullanici: str) -> list[list]:
        return [[k["rol"], k["ad"], k["eposta"], k["ayarli"], k["cumle"]] for k in self.kisiler(kullanici)]

    def ayar_yaz(self, sahip: str, degisiklik: dict):
        """İşletme sahibi e-posta ayarları formunda yardım alanlarını değiştirir."""
        durum, ayar, _ = self.istek(sahip, "GET", "crm/eposta/ayarlar")
        self.assertEqual(durum, 200, ayar)
        return self.istek(sahip, "PUT", "crm/eposta/ayarlar", {"alanlar": {**ayar["alanlar"], **degisiklik}, "surum": ayar["surum"]})[:2]


class TestYardimKisileri(YardimTesti):
    def test_her_rol_projesinin_uc_kisisini_sirayla_okur(self):
        for kullanici in (ORTAK, LIDER, MUHASEBE, OPERASYON, SAHIP):
            self.assertEqual(self.ozet(kullanici), ISTOC, kullanici)
        # Her kişi sözleşmedeki beş alanı taşır, başka alan taşımaz.
        self.assertEqual([sorted(k) for k in self.kisiler(ORTAK)], [["ad", "ayarli", "cumle", "eposta", "rol"]] * 3)

    def test_oturum_kapaliysa_401_doner(self):
        durum, govde, _ = self.istek("Guest", "GET", "yardim/kisiler")
        self.assertEqual([durum, govde], [401, {"kod": "oturum-yok", "mesaj": "Oturumunuz kapalı. Lütfen giriş yapın."}])

    def test_her_proje_kendi_kisilerini_gorur_girilmemis_adres_bostur_ve_cumle_bunu_soyler(self):
        self.assertEqual(self.ozet(ORTAK), ISTOC)
        self.assertEqual(self.ozet(ORTAK2), SEGIKA)
        # İşletme sahibi adresi kendisi girer. Cümle ona ekranın adını söyler.
        self.assertEqual(
            self.kisiler(SAHIP2)[2], {"rol": "sahip", "ad": None, "eposta": None, "ayarli": False, "cumle": GIRILMEDI_SAHIP}
        )

    def test_adi_girilmemis_kiside_cumle_konuya_bakan_ekibi_soyler(self):
        durum, _ = self.ayar_yaz(SAHIP, {"yardim_muhasebe_adi": "", "yardim_operasyon_adi": "", "yardim_sahip_adi": ""})
        self.assertEqual(durum, 200)
        self.assertEqual(
            [[k["ad"], k["cumle"]] for k in self.kisiler(ORTAK)],
            [
                [None, "Bu konuya muhasebe ekibi bakar."],
                [None, "Bu konuya operasyon ekibi bakar."],
                [None, "Bu konuya işletme sahibi bakar."],
            ],
        )

    def test_isletme_sahibi_adresi_eposta_ayarlari_formunda_girer_ve_siler(self):
        durum, govde, _ = self.istek(SAHIP2, "GET", "crm/sema/eposta-ayarlari")
        sema = govde["sema"]
        self.assertEqual(
            sema["properties"]["yardim_sahip_eposta"],
            {"type": "string", "title": "Yardım ekranında işletme sahibinin e-posta adresi", "format": "email", "x-sira": 22},
        )
        self.assertEqual(
            sema["properties"]["yardim_sahip_adi"],
            {"type": "string", "title": "Yardım ekranında işletme sahibinin adı", "maxLength": 80, "x-sira": 21},
        )
        self.assertEqual([ad for ad in sema["required"] if ad.startswith("yardim_")], [])
        # Geçersiz adres reddedilir. Cümle alanın adını söyler.
        durum, hata = self.ayar_yaz(SAHIP2, {"yardim_sahip_eposta": "adres-degil"})
        self.assertEqual(
            [durum, hata],
            [400, {"kod": "alan-gecersiz", "mesaj": "Yardım ekranında işletme sahibinin e-posta adresi alanını düzeltin."}],
        )
        durum, _ = self.ayar_yaz(SAHIP2, {"yardim_sahip_adi": "Deniz Yurt", "yardim_sahip_eposta": "deniz@segika.ornek.test"})
        self.assertEqual(durum, 200)
        self.assertEqual(
            self.kisiler(ORTAK2)[2],
            {"rol": "sahip", "ad": "Deniz Yurt", "eposta": "deniz@segika.ornek.test", "ayarli": True, "cumle": "Bu konuya Deniz Yurt bakar."},
        )
        # Adres silinince kişi ayarsız olur. Ad kalsa da bağlantı yoktur.
        durum, _ = self.ayar_yaz(SAHIP2, {"yardim_muhasebe_eposta": ""})
        self.assertEqual(durum, 200)
        self.assertEqual(
            self.kisiler(ORTAK2)[0],
            {"rol": "muhasebe", "ad": "Segika muhasebe ekibi", "eposta": None, "ayarli": False, "cumle": GIRILMEDI},
        )

    def test_bir_projedeki_degisiklik_oteki_projenin_kisilerini_degistirmez(self):
        durum, _ = self.ayar_yaz(SAHIP2, {"yardim_sahip_eposta": "deniz@segika.ornek.test"})
        self.assertEqual(durum, 200)
        self.assertEqual(self.ozet(ORTAK), ISTOC)
        durum, _ = self.ayar_yaz(SAHIP, {"yardim_operasyon_eposta": ""})
        self.assertEqual(durum, 200)
        self.assertEqual(
            [k["eposta"] for k in self.kisiler(ORTAK2)],
            ["muhasebe@segika.ornek.test", "destek@segika.ornek.test", "deniz@segika.ornek.test"],
        )

    def test_adresleri_yalniz_isletme_sahibi_degistirir(self):
        for kullanici in (MUHASEBE, OPERASYON, LIDER, ORTAK):
            durum, hata, _ = self.istek(
                kullanici, "PUT", "crm/eposta/ayarlar", {"alanlar": {"yardim_muhasebe_eposta": "baska@ornek.test"}, "surum": "1"}
            )
            self.assertEqual(durum, 403, f"{kullanici}: {hata}")
        self.assertEqual(self.ozet(ORTAK), ISTOC)


class TestAyarBolumleri(YardimTesti):
    """Teklif koşulları ve yardım kişileri kendi ekranlarında durur. Bir bölümün kaydı öteki bölümü değiştirmez."""

    def ayarlar(self, kullanici: str = SAHIP) -> dict:
        durum, govde, _ = self.istek(kullanici, "GET", "crm/eposta/ayarlar")
        self.assertEqual(durum, 200)
        return govde

    def bolum_yaz(self, bolum, alanlar: dict, kullanici: str = SAHIP):
        surum = self.ayarlar(kullanici)["surum"]
        durum, govde, _ = self.istek(kullanici, "PUT", "crm/eposta/ayarlar", {"bolum": bolum, "alanlar": alanlar, "surum": surum})
        return durum, govde

    def test_bolumlerin_formu_butun_formu_eksiksiz_ve_tekrarsiz_boler(self):
        def alanlar(form):
            durum, govde, _ = self.istek(SAHIP, "GET", f"crm/sema/{form}")
            self.assertEqual(durum, 200, form)
            return govde["sema"]

        butun = alanlar("eposta-ayarlari")
        bolumler = [alanlar(b) for b in ("eposta-gonderimi", "teklif-kosullari", "yardim-kisileri")]
        self.assertEqual([ad for b in bolumler for ad in b["properties"]], list(butun["properties"]))
        self.assertEqual(list(bolumler[1]["properties"]), ["teklif_kosullari"])
        self.assertEqual(sorted(bolumler[2]["properties"]), sorted(ALAN_ADLARI))
        self.assertEqual([b["required"] for b in bolumler], [butun["required"], [], []])
        # Ayar ekranında altyapının adı yazmaz.
        for a in butun["properties"].values():
            yazilar = [a["title"], a.get("x-yardim", ""), *(s.get("title", "") for s in a.get("oneOf", []))]
            for terim in ("Frappe", "API", "SMTP", "webhook"):
                self.assertNotIn(terim, " ".join(yazilar))

    def test_bolum_yalniz_kendi_alanlarini_degistirir(self):
        once = self.ayarlar()["alanlar"]
        durum, govde = self.bolum_yaz("teklif-kosullari", {"teklif_kosullari": "Yeni koşul.", "gonderen_adi": "Yok sayılır"})
        self.assertEqual(durum, 200)
        self.assertEqual(govde["alanlar"], {**once, "teklif_kosullari": "Yeni koşul."})
        durum, govde = self.bolum_yaz("yardim-kisileri", {"yardim_sahip_adi": "Deniz"})
        self.assertEqual(durum, 200)
        # Boş gönderilen yardım alanları silinir. Öteki bölümler yerinde kalır.
        self.assertEqual([ad for ad in govde["alanlar"] if ad.startswith("yardim_")], ["yardim_sahip_adi"])
        self.assertEqual([govde["alanlar"]["teklif_kosullari"], govde["alanlar"]["gonderen_adi"]], ["Yeni koşul.", once["gonderen_adi"]])
        gonderim = {ad: d for ad, d in once.items() if ad != "teklif_kosullari" and not ad.startswith("yardim_")}
        durum, govde = self.bolum_yaz("eposta-gonderimi", {**gonderim, "gonderen_adi": "Satış"})
        self.assertEqual(durum, 200)
        self.assertEqual(govde["alanlar"], {**gonderim, "gonderen_adi": "Satış", "teklif_kosullari": "Yeni koşul.", "yardim_sahip_adi": "Deniz"})
        cumleler = [k["cumle"] for k in self.istek(SAHIP, "GET", "crm/denetim-kaydi")[1]["kayitlar"][:3]]
        self.assertEqual(len(set(cumleler)), 3, cumleler)

    def test_taninmayan_bolum_eski_surum_ve_yetkisiz_kullanici_reddedilir(self):
        for bolum in ("yok", "eposta-ayarlari", 1, ["teklif-kosullari"]):
            durum, hata = self.bolum_yaz(bolum, {})
            self.assertEqual([durum, hata["kod"]], [400, "bolum-gecersiz"], bolum)
        govde = {"bolum": "teklif-kosullari", "alanlar": {"teklif_kosullari": "x"}, "surum": "eski"}
        self.assertEqual(self.istek(SAHIP, "PUT", "crm/eposta/ayarlar", govde)[0], 409)
        for kullanici in (MUHASEBE, OPERASYON, LIDER, ORTAK):
            self.assertEqual(self.istek(kullanici, "PUT", "crm/eposta/ayarlar", govde)[0], 403)

    def test_bir_projenin_bolumu_oteki_projeyi_degistirmez(self):
        once = self.ayarlar(SAHIP)["alanlar"]
        durum, _ = self.bolum_yaz("teklif-kosullari", {"teklif_kosullari": "Yalnız ikinci proje."}, SAHIP2)
        self.assertEqual(durum, 200)
        self.assertEqual(self.ayarlar(SAHIP)["alanlar"], once)
        self.assertEqual(self.ayarlar(SAHIP2)["alanlar"]["teklif_kosullari"], "Yalnız ikinci proje.")


class TestYardimFormu(YardimTesti):
    def test_form_alti_alani_sozlesmedeki_baslik_ve_sirayla_tasir(self):
        durum, govde, _ = self.istek(SAHIP, "GET", "crm/sema/eposta-ayarlari")
        alanlar = govde["sema"]["properties"]
        self.assertEqual(
            [[ad, alanlar[ad]["title"], alanlar[ad]["x-sira"], alanlar[ad].get("maxLength"), alanlar[ad].get("format")] for ad in ALAN_ADLARI],
            [
                ["yardim_muhasebe_adi", "Yardım ekranında muhasebe kişisinin adı", 17, 80, None],
                ["yardim_muhasebe_eposta", "Yardım ekranında muhasebe e-posta adresi", 18, None, "email"],
                ["yardim_operasyon_adi", "Yardım ekranında operasyon kişisinin adı", 19, 80, None],
                ["yardim_operasyon_eposta", "Yardım ekranında operasyon e-posta adresi", 20, None, "email"],
                ["yardim_sahip_adi", "Yardım ekranında işletme sahibinin adı", 21, 80, None],
                ["yardim_sahip_eposta", "Yardım ekranında işletme sahibinin e-posta adresi", 22, None, "email"],
            ],
        )
        self.assertEqual(
            alanlar["yardim_muhasebe_adi"]["x-yardim"],
            "Ortaklar bu kişileri Yardım ekranında görür. Adresi boş bırakırsanız ekran adresin girilmediğini söyler.",
        )
        self.assertEqual([ad for ad in ALAN_ADLARI if "x-yardim" in alanlar[ad]], ["yardim_muhasebe_adi"])

    def test_degerlerin_basindaki_ve_sonundaki_bosluk_atilir_yalniz_bosluk_girilmemis_sayilir(self):
        durum, _ = self.ayar_yaz(SAHIP, {"yardim_muhasebe_adi": "  Ayşe Kaya  ", "yardim_muhasebe_eposta": "  ayse@ornek.test ", "yardim_operasyon_adi": "   "})
        self.assertEqual(durum, 200)
        kisiler = self.kisiler(ORTAK)
        self.assertEqual([kisiler[0]["ad"], kisiler[0]["eposta"], kisiler[0]["cumle"]], ["Ayşe Kaya", "ayse@ornek.test", "Bu konuya Ayşe Kaya bakar."])
        self.assertEqual([kisiler[1]["ad"], kisiler[1]["cumle"]], [None, "Bu konuya operasyon ekibi bakar."])
        # Tabloda yalnız boşluk olan değer de girilmemiş sayılır. Örneğin kayıt masaüstünden yazıldıysa.
        frappe.db.set_value("SP Eposta Ayarlari", "istoc", {"yardim_sahip_adi": "   ", "yardim_sahip_eposta": "  "}, update_modified=False)
        self.assertEqual(self.kisiler(ORTAK)[2], {"rol": "sahip", "ad": None, "eposta": None, "ayarli": False, "cumle": GIRILMEDI})

    def test_80_harften_uzun_ad_ve_gecersiz_adres_reddedilir_degisiklik_denetim_kaydina_yazilir(self):
        durum, hata = self.ayar_yaz(SAHIP, {"yardim_operasyon_adi": "a" * 81})
        self.assertEqual([durum, hata["kod"]], [400, "alan-gecersiz"])
        for alan, baslik in (("yardim_muhasebe_eposta", "Yardım ekranında muhasebe e-posta adresi"), ("yardim_operasyon_eposta", "Yardım ekranında operasyon e-posta adresi")):
            durum, hata = self.ayar_yaz(SAHIP, {alan: "bozuk@"})
            self.assertEqual([durum, hata["mesaj"]], [400, f"{baslik} alanını düzeltin."])
        self.assertEqual(self.ozet(ORTAK), ISTOC)
        # Deneme günü sabittir. Sitede elle bırakılmış daha geç saatli bir kayıt yeni kaydın önüne geçebilir.
        frappe.db.delete("SP CRM Denetim")
        durum, _ = self.ayar_yaz(SAHIP, {"yardim_operasyon_eposta": "yeni.operasyon@ornek.test"})
        self.assertEqual(durum, 200)
        durum, kayit, _ = self.istek(SAHIP, "GET", "crm/denetim-kaydi")
        self.assertEqual(kayit["kayitlar"][0]["cumle"], "Murat Bey e-posta ayarlarını değiştirdi.")
        # Ayar yanıtı altı alanı da taşır. Böylece form kayıtlı değerle açılır.
        durum, ayar, _ = self.istek(SAHIP, "GET", "crm/eposta/ayarlar")
        self.assertEqual(ayar["alanlar"]["yardim_operasyon_eposta"], "yeni.operasyon@ornek.test")
        self.assertEqual(ayar["alanlar"]["yardim_sahip_adi"], "Murat Bey")


class TestYardimCanliSite(YardimTesti):
    """Canlı sitede ayar kaydı yoktur. Uç hiçbir örnek adres dönmez."""

    BOS = [
        ["muhasebe", None, None, False, GIRILMEDI],
        ["operasyon", None, None, False, GIRILMEDI],
        ["sahip", None, None, False, GIRILMEDI],
    ]

    def test_ayari_olmayan_proje_uc_kisiyi_de_girilmedi_diye_doner_ornek_adres_donmez(self):
        frappe.db.delete("SP Eposta Ayarlari")
        for kullanici in (ORTAK, ORTAK2, MUHASEBE):
            self.assertEqual(self.ozet(kullanici), self.BOS, kullanici)
        self.assertEqual([k["cumle"] for k in self.kisiler(SAHIP)], [GIRILMEDI_SAHIP] * 3)
        durum, govde, _ = self.istek(SAHIP2, "GET", "yardim/kisiler")
        self.assertNotIn("ornek.test", frappe.as_json(govde))
        # Okuma hiçbir kayıt açmaz: ayar kaydı yine yoktur.
        self.assertEqual(frappe.db.count("SP Eposta Ayarlari"), 0)

    def test_yeni_acilan_proje_baska_projenin_kisilerini_gormez(self):
        from sales_partner_core.crm import ilk_kurulum

        ilk_kurulum.proje_kur("yeni-yardim", "Yeni Yardım")
        hesap = "yeni-yardim-sahibi@canli-test.test"
        frappe.get_doc({"doctype": "User", "email": hesap, "first_name": "Yeni", "send_welcome_email": 0, "enabled": 1}).insert().add_roles("Sales Manager")
        ilk_kurulum.profil_ver("yeni-yardim", [{"kullanici": hesap, "rol": "sahip"}])
        self.assertEqual([k["cumle"] for k in self.kisiler(hesap)], [GIRILMEDI_SAHIP] * 3)
        self.assertEqual([[k["ad"], k["eposta"], k["ayarli"]] for k in self.kisiler(hesap)], [[None, None, False]] * 3)
        # Yeni projenin sahibi kendi adresini girer. Öteki iki proje değişmez.
        durum, _ = self.ayar_yaz(hesap, {"gonderim_yolu": "frappe-hesabi", "gonderen_adi": "Yeni", "gonderen_adresi": "satis@yeni.ornek.test", "yardim_sahip_eposta": "sahip@yeni.ornek.test"})
        self.assertEqual(durum, 200)
        self.assertEqual([k["eposta"] for k in self.kisiler(hesap)], [None, None, "sahip@yeni.ornek.test"])
        self.assertEqual(self.ozet(ORTAK), ISTOC)
        self.assertEqual(self.ozet(ORTAK2), SEGIKA)

    def test_profili_olmayan_kullanici_icin_kural_crm_uclariyla_aynidir(self):
        frappe.conf.sp_varsayilan_proje = "istoc"
        try:
            # Profili olmayan yönetici varsayılan projenin sahibidir. Girilmemiş adreste sahibin cümlesini görür.
            frappe.db.set_value("SP Eposta Ayarlari", "istoc", "yardim_sahip_eposta", None, update_modified=False)
            yonetici = self.kisiler("Administrator")
            self.assertEqual([k["eposta"] for k in yonetici], ["muhasebe@ornek.test", "operasyon@ornek.test", None])
            self.assertEqual(yonetici[2]["cumle"], GIRILMEDI_SAHIP)
            rolsuz = "yardim-rolsuz@canli-test.test"
            frappe.get_doc({"doctype": "User", "email": rolsuz, "first_name": "Rolsüz", "send_welcome_email": 0, "enabled": 1}).insert()
            durum, govde, _ = self.istek(rolsuz, "GET", "yardim/kisiler")
            self.assertEqual([durum, govde["kod"]], [403, "profil-yok"])
        finally:
            frappe.conf.sp_varsayilan_proje = None

    def test_ornek_veri_basligi_yalniz_ornek_veri_yukluyken_gelir(self):
        durum, _, basliklar = self.istek(ORTAK, "GET", "yardim/kisiler")
        self.assertEqual(basliklar.get("X-Ornek-Veri"), "1")
        frappe.db.delete("DefaultValue", {"defkey": "sp_crm_ornek_veri"})
        frappe.clear_cache()
        durum, _, basliklar = self.istek(ORTAK, "GET", "yardim/kisiler")
        self.assertEqual([durum, basliklar.get("X-Ornek-Veri")], [200, None])
