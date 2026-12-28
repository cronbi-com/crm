"""Canlı siteye ilk kurulumun testleri.

Canlı sitede kayıtları Frappe CRM'in kendisi açmıştır. O kayıtlarda bu uygulamanın alanları boştur.
Bu dosya dört şeyi dener:
- İlk kurulum: proje bir kez açılır, yeniden çalışan kurulum hiçbir şeyi değiştirmez.
- Geri doldurma: eski kayıtlar kod alır. İş parti parti yapılır ve yarıda kalırsa kaldığı yerden sürer.
- Eski veri: tanınmayan durum, aşama, kaynak ve kayıp nedeni listeyi bozmaz ve kaydı gizlemez.
- Kullanıcılar: var olan Frappe kullanıcısı projeye eklenir. Profili olmayan kullanıcı ne gördüğünü bilir.

Kabul cümlesi: Frappe CRM'in açtığı kayıt kurulumdan sonra panelde koduyla görünür ve değiştirilebilir.
"""

from unittest.mock import patch

import frappe

from sales_partner_core import sinama
from sales_partner_core.baglam import ApiHatasi
from sales_partner_core.crm import kurulum, sabitler
from sales_partner_core.crm.test_crm import MUHASEBE, OPERASYON, ORTAK, SAHIP, CrmTesti

ESKI_TABLOLAR = ("CRM Lead", "CRM Deal", "Contact", "CRM Organization", "CRM Task", "FCRM Note")


class CanliTesti(CrmTesti):
    """Yardımcılar: Frappe CRM'in açtığı gibi kayıt açar ve kayıttan bu uygulamanın kodunu siler."""

    def setUp(self):
        super().setUp()
        frappe.set_user("Administrator")
        self._sayac = 0

    def istek(self, kullanici: str, yontem: str, yol: str, govde=None, sorgu=None):
        frappe.set_user(kullanici)
        try:
            return sinama.cagir(yontem, yol, govde, sorgu)[:2]
        finally:
            frappe.set_user("Administrator")

    def kullanici_ac(self, ad: str, *roller: str) -> str:
        eposta = f"{ad}@canli-test.test"
        if not frappe.db.exists("User", eposta):
            k = frappe.get_doc(
                {"doctype": "User", "email": eposta, "first_name": ad.capitalize(), "send_welcome_email": 0, "enabled": 1}
            ).insert()
            if roller:
                k.add_roles(*roller)
        return eposta

    def eski_kayit(self, tablo: str, zaman: str | None = None, **alanlar) -> str:
        """Kaydı Frappe'nin kendi yoluyla açar. Sonra kodunu siler: kayıt kurulumdan önce açılmış gibi olur."""
        self._sayac += 1
        hazir = {
            "CRM Lead": {"first_name": f"Eski{self._sayac}", "status": "New"},
            "CRM Deal": {"status": "Qualification"},
            "Contact": {"first_name": f"EskiKisi{self._sayac}"},
            "CRM Organization": {"organization_name": f"Eski Kurum {self._sayac} {frappe.generate_hash(length=5)}"},
            "CRM Task": {"title": f"Eski görev {self._sayac}"},
            "FCRM Note": {"title": f"Eski not {self._sayac}", "content": "<p>Eski not.</p>"},
        }[tablo]
        belge = frappe.get_doc({"doctype": tablo, **hazir, **alanlar}).insert()
        degisen = {"sp_kod": None}
        if zaman:
            degisen.update({"creation": zaman, "modified": zaman})
        frappe.db.set_value(tablo, belge.name, degisen, update_modified=False)
        return belge.name

    def kodlar(self, tablo: str, adlar: list[str]) -> list[str | None]:
        return [frappe.db.get_value(tablo, ad, "sp_kod") for ad in adlar]


# --- 1. İlk kurulum --------------------------------------------------------------------


class TestIlkKurulum(CanliTesti):
    def kur(self, kod, ad):
        from sales_partner_core.crm import ilk_kurulum

        return ilk_kurulum.proje_kur(kod, ad)

    def test_proje_bir_kez_acilir_ikinci_calisma_hicbir_seyi_degistirmez(self):
        sonuc = self.kur("deneme-proje", "Deneme Projesi")
        self.assertEqual(sonuc["proje"], "deneme-proje")
        self.assertEqual(frappe.db.get_value("SP Proje", "deneme-proje", "ad"), "Deneme Projesi")
        self.assertIn("“Deneme Projesi” projesi açıldı. Projenin kodu deneme-proje oldu.", sonuc["yapilanlar"])
        degisme = frappe.db.get_value("SP Proje", "deneme-proje", "modified")
        # İkinci çalışma projeyi yeniden açmaz ve adını değiştirmez.
        ikinci = self.kur("deneme-proje", "Başka Ad")
        self.assertEqual(frappe.db.count("SP Proje", {"kod": "deneme-proje"}), 1)
        self.assertEqual(frappe.db.get_value("SP Proje", "deneme-proje", ["ad", "modified"]), ("Deneme Projesi", degisme))
        self.assertIn("deneme-proje projesi zaten var. Proje değiştirilmedi.", ikinci["yapilanlar"])
        self.assertIn("Projenin kayıtlı adı “Deneme Projesi”. Gönderilen ad “Başka Ad” yazılmadı.", ikinci["uyarilar"])
        for cumle in [*sonuc["yapilanlar"], *sonuc["uyarilar"], *ikinci["yapilanlar"], *ikinci["uyarilar"]]:
            self.assertTrue(cumle.endswith("."), cumle)

    def test_gecersiz_kod_ve_bos_ad_reddedilir(self):
        for kod, ad in (("", "Ad"), ("Büyük Harf", "Ad"), ("alt_cizgi", "Ad"), ("bosluk var", "Ad"), ("nokta.li", "Ad"), ("x" * 41, "Ad"), ("gecerli", ""), ("gecerli", "   "), (None, "Ad"), ("gecerli", None)):
            with self.assertRaises(ApiHatasi, msg=f"{kod!r} {ad!r}") as yakalanan:
                self.kur(kod, ad)
            self.assertEqual(yakalanan.exception.durum, 400)
        self.assertFalse(frappe.db.exists("SP Proje", "gecerli"))

    def test_tek_projeli_sitede_varsayilan_proje_o_projedir_iki_projede_ayar_istenir(self):
        from sales_partner_core.crm import ilk_kurulum
        from sales_partner_core.crm.yetki import varsayilan_proje

        # Örnek sitede iki proje vardır ve test sınıfı varsayılan proje ayarını boşaltır.
        self.assertIsNone(varsayilan_proje())
        durum = ilk_kurulum.durum()
        self.assertEqual(durum["varsayilan_proje"], None)
        self.assertTrue(any("sp_varsayilan_proje" in u for u in durum["uyarilar"]), durum["uyarilar"])
        # Tek proje kalınca varsayılan proje odur. Ayar gerekmez.
        frappe.db.delete("SP Proje", {"name": ("!=", "istoc")})
        durum = ilk_kurulum.durum()
        self.assertEqual([durum["projeler"], durum["varsayilan_proje"]], [["istoc"], "istoc"])
        self.assertFalse(any("sp_varsayilan_proje" in u for u in durum["uyarilar"]), durum["uyarilar"])

    def test_site_ayari_projeyi_yalniz_hic_proje_yokken_ve_bir_kez_acar(self):
        from sales_partner_core.crm import ilk_kurulum

        # Sitede proje varken ayar hiçbir şey yapmaz.
        with patch.dict(frappe.local.conf, {"sp_ilk_proje": {"kod": "ayardan", "ad": "Ayardan Gelen"}}):
            self.assertIsNone(ilk_kurulum.ayardan_kur())
        self.assertFalse(frappe.db.exists("SP Proje", "ayardan"))
        frappe.db.delete("SP Kullanici Profili")
        frappe.db.delete("SP Proje")
        # Bozuk ayar göçü durdurmaz ve proje açmaz.
        for bozuk in ("yalnizkod", {"kod": "Büyük"}, {"ad": "Kodsuz"}, 5, ["a", "b"], {"kod": "tamam", "ad": ""}):
            with patch.dict(frappe.local.conf, {"sp_ilk_proje": bozuk}):
                sonuc = ilk_kurulum.ayardan_kur()
            self.assertEqual(frappe.db.count("SP Proje"), 0, bozuk)
            self.assertTrue(sonuc and sonuc["uyarilar"], bozuk)
        # Geçerli ayar projeyi açar. İki yazım da geçerlidir: nesne ve "kod:Ad" metni.
        with patch.dict(frappe.local.conf, {"sp_ilk_proje": "ayardan:Ayardan Gelen"}):
            sonuc = ilk_kurulum.ayardan_kur()
            self.assertEqual(sonuc["proje"], "ayardan")
            self.assertEqual(frappe.db.get_value("SP Proje", "ayardan", "ad"), "Ayardan Gelen")
            # İkinci göç projeyi yeniden açmaz.
            self.assertIsNone(ilk_kurulum.ayardan_kur())
        # Ayar sonradan değişse de proje yeniden adlandırılmaz ve ikinci proje açılmaz.
        with patch.dict(frappe.local.conf, {"sp_ilk_proje": {"kod": "baska", "ad": "Başka"}}):
            self.assertIsNone(ilk_kurulum.ayardan_kur())
        self.assertEqual(frappe.get_all("SP Proje", pluck="name"), ["ayardan"])

    def test_kurulum_ucunu_yalniz_sistem_yoneticisi_cagirir(self):
        from sales_partner_core.crm import ilk_kurulum

        for kullanici in (SAHIP, ORTAK, "Guest"):
            frappe.set_user(kullanici)
            for is_, girdiler in ((ilk_kurulum.ilk_kurulum, {"kod": "yasak-proje", "ad": "Yasak"}), (ilk_kurulum.kurulum_durumu, {}), (ilk_kurulum.profilleri_ver, {"proje": "istoc", "satirlar": "[]"})):
                with self.assertRaises(frappe.PermissionError, msg=f"{kullanici} {is_.__name__}"):
                    is_(**girdiler)
        frappe.set_user("Administrator")
        self.assertFalse(frappe.db.exists("SP Proje", "yasak-proje"))
        sonuc = ilk_kurulum.ilk_kurulum(kod="izinli-proje", ad="İzinli")
        self.assertEqual(sonuc["proje"], "izinli-proje")
        # Uçlar Frappe'nin izinli işlev listesindedir ve yazan uçlar yalnız POST kabul eder.
        # Frappe 15 yöntemleri liste, Frappe 16 demet olarak tutar.
        self.assertIn(ilk_kurulum.ilk_kurulum, frappe.whitelisted)
        self.assertEqual(list(frappe.allowed_http_methods_for_whitelisted_func[ilk_kurulum.ilk_kurulum]), ["POST"])
        self.assertEqual(list(frappe.allowed_http_methods_for_whitelisted_func[ilk_kurulum.profilleri_ver]), ["POST"])

    def test_masaustu_formu_gecersiz_kodu_kabul_etmez(self):
        for kod in ("Büyük Kod", "alt_cizgi", "bosluk var"):
            with self.assertRaises(frappe.ValidationError, msg=kod):
                frappe.get_doc({"doctype": "SP Proje", "kod": kod, "ad": "Ad"}).insert()
        belge = frappe.get_doc({"doctype": "SP Proje", "kod": "form-proje", "ad": "Form Projesi"}).insert()
        self.assertEqual(belge.name, "form-proje")

    def test_durum_raporu_eslesmesi_olmayan_kodu_ve_kodsuz_kaydi_soyler(self):
        from sales_partner_core.crm import ilk_kurulum

        frappe.db.set_value("CRM Deal Status", {"sp_kod": "pazarlik"}, "sp_kod", None, update_modified=False)
        self.eski_kayit("CRM Lead")
        durum = ilk_kurulum.durum()
        self.assertIn("“Pazarlık” aşaması hiçbir Frappe CRM kaydına bağlı değil. Bu aşama seçilemez.", durum["uyarilar"])
        self.assertEqual(durum["kodsuz_kayitlar"]["CRM Lead"], 1)
        self.assertTrue(any("1 aday kaydının kodu yok" in u for u in durum["uyarilar"]), durum["uyarilar"])


# --- 2. Geri doldurma ------------------------------------------------------------------


class TestGeriDoldurma(CanliTesti):
    def test_sayac_yokken_de_varken_de_araliklar_ust_uste_binmez(self):
        frappe.db.delete("Series", {"name": "DENEME-"})
        self.assertEqual([kurulum._numara_ayir("DENEME", adet) for adet in (3, 1, 5)], [1, 4, 5])
        self.assertEqual(frappe.db.sql("select `current` from `tabSeries` where `name` = 'DENEME-'")[0][0], 9)

    def eski_adaylar(self, adet: int) -> list[str]:
        """Açılış sırası kayıt adının tersidir. Böylece sıra gerçekten açılış zamanından okunur."""
        adlar = [self.eski_kayit("CRM Lead") for _ in range(adet)]
        for sira, ad in enumerate(adlar):
            zaman = f"2020-01-{28 - sira:02d} 10:00:00"
            frappe.db.set_value("CRM Lead", ad, {"creation": zaman, "modified": zaman}, update_modified=False)
        return list(reversed(adlar))

    def test_eski_kayitlar_acilis_sirasiyla_kod_alir_ve_degisme_zamani_korunur(self):
        sirali = self.eski_adaylar(7)
        ayni_an = [self.eski_kayit("CRM Lead", zaman="2020-02-01 09:00:00") for _ in range(3)]
        once = {ad: frappe.db.get_value("CRM Lead", ad, ["modified", "modified_by"]) for ad in [*sirali, *ayni_an]}
        postalar = [frappe.db.count(t) for t in ("Email Queue", "Notification Log", "ToDo", "Version", "Comment")]
        sayac = frappe.db.sql("select current from `tabSeries` where name = 'ADY-'")[0][0]
        sonuc = kurulum.eksik_kodlari_ver(parti=4)
        self.assertEqual(sonuc["CRM Lead"], 10)
        kodlar = self.kodlar("CRM Lead", [*sirali, *sorted(ayni_an)])
        # Kodlar sayacın kaldığı yerden sürer, açılış sırasını izler ve tekildir. Aynı anda açılan kayıtlar ada göre sıralanır.
        self.assertEqual(kodlar, [f"ADY-{sayac + n:04d}" for n in range(1, 11)])
        self.assertEqual(frappe.db.sql("select current from `tabSeries` where name = 'ADY-'")[0][0], sayac + 10)
        # Kaydın değişme zamanı ve değiştireni aynı kalır. E-posta, bildirim, atama ve sürüm kaydı yazılmaz.
        self.assertEqual({ad: frappe.db.get_value("CRM Lead", ad, ["modified", "modified_by"]) for ad in once}, once)
        self.assertEqual([frappe.db.count(t) for t in ("Email Queue", "Notification Log", "ToDo", "Version", "Comment")], postalar)
        # İkinci çalışma hiçbir kodu değiştirmez ve hiçbir şey yazmaz.
        yazilan = []
        asil = frappe.db.sql

        def izle(sorgu, *a, **k):
            if str(sorgu).lstrip().lower().startswith(("insert", "update", "delete")):
                yazilan.append(str(sorgu)[:60])
            return asil(sorgu, *a, **k)

        with patch.object(frappe.db, "sql", izle):
            self.assertEqual(sum(kurulum.eksik_kodlari_ver(parti=4).values()), 0)
        self.assertEqual(yazilan, [])
        self.assertEqual(self.kodlar("CRM Lead", [*sirali, *sorted(ayni_an)]), kodlar)

    def test_is_parti_parti_kesinlesir_ve_yarida_kalirsa_kaldigi_yerden_surer(self):
        sirali = self.eski_adaylar(11)
        sayac = frappe.db.sql("select current from `tabSeries` where name = 'ADY-'")[0][0]
        partiler = []

        def kesinlestir():
            partiler.append(frappe.db.count("CRM Lead", {"name": ("in", sirali), "sp_kod": ("is", "set")}))
            frappe.db.savepoint("sp_parti")

        # Üçüncü parti yazılırken süreç çöker. İlk iki parti kesinleşmiştir.
        asil = kurulum.kodlari_yaz
        cagri = []

        def cokerten(tablo, satirlar):
            cagri.append(len(satirlar))
            if len(cagri) == 3:
                raise RuntimeError("süreç çöktü")
            return asil(tablo, satirlar)

        frappe.db.savepoint("sp_parti")
        with patch.object(kurulum, "kodlari_yaz", cokerten), self.assertRaises(RuntimeError):
            kurulum.eksik_kodlari_ver(parti=3, kesinlestir=kesinlestir, tablolar=("CRM Lead",))
        frappe.db.rollback(save_point="sp_parti")
        self.assertEqual(partiler, [3, 6])
        yarim = self.kodlar("CRM Lead", sirali)
        self.assertEqual(yarim[:6], [f"ADY-{sayac + n:04d}" for n in range(1, 7)])
        self.assertEqual(yarim[6:], [None] * 5)
        # İkinci çalışma kalan kayıtları kodlar. Eski kodlar değişmez, sıra bozulmaz ve hiçbir kod iki kez verilmez.
        sonuc = kurulum.eksik_kodlari_ver(parti=3, kesinlestir=kesinlestir, tablolar=("CRM Lead",))
        self.assertEqual(sonuc["CRM Lead"], 5)
        hepsi = self.kodlar("CRM Lead", sirali)
        self.assertEqual(hepsi[:6], yarim[:6])
        self.assertEqual(len(set(hepsi)), 11)
        self.assertEqual(hepsi, sorted(hepsi))
        self.assertEqual(partiler, [3, 6, 9, 11])

    def test_butun_tablolar_kodlanir_kullanicinin_kendi_kisi_karti_kodlanmaz(self):
        adlar = {tablo: self.eski_kayit(tablo) for tablo in ESKI_TABLOLAR}
        hesap = self.kullanici_ac("kartli", "Sales User")
        kart = frappe.get_doc({"doctype": "Contact", "first_name": "Kartlı", "user": hesap}).insert().name
        frappe.db.set_value("Contact", kart, "sp_kod", None, update_modified=False)
        sonuc = kurulum.eksik_kodlari_ver()
        for tablo, ad in adlar.items():
            kod = frappe.db.get_value(tablo, ad, "sp_kod")
            self.assertRegex(kod or "", rf"^{sabitler.KOD_ONEKLERI[tablo]}-\d{{4,}}$", tablo)
            self.assertEqual(sonuc[tablo], 1, tablo)
        self.assertIsNone(frappe.db.get_value("Contact", kart, "sp_kod"))

    def test_dolu_kod_degismez(self):
        """İki süreç aynı anda çalışırsa ikincisi dolu koda yazmayı deneyebilir. Dolu kod değişmez."""
        kodlu = frappe.get_doc({"doctype": "CRM Lead", "first_name": "Kodlu", "status": "New"}).insert()
        kodsuz = self.eski_kayit("CRM Lead")
        kurulum.kodlari_yaz("CRM Lead", [(kodlu.name, "ADY-9991"), (kodsuz, "ADY-9992")])
        self.assertEqual(self.kodlar("CRM Lead", [kodlu.name, kodsuz]), [kodlu.sp_kod, "ADY-9992"])

    def test_gunu_gecmis_eski_gorev_hatirlatilmaz_gunu_gelmemis_gorev_hatirlatilir(self):
        """Kurulumdan önce açılmış ve günü geçmiş görevler ilk girişte yüzlerce hatırlatma üretirdi."""
        aday = self.eski_kayit("CRM Lead", lead_owner=ORTAK)
        bag = {"reference_doctype": "CRM Lead", "reference_docname": aday}
        gecmis = self.eski_kayit("CRM Task", due_date="2026-11-01", **bag)
        gunsuz = self.eski_kayit("CRM Task", zaman="2026-10-05 10:00:00", **bag)
        bugunku = self.eski_kayit("CRM Task", due_date="2026-11-18", **bag)
        ileri = self.eski_kayit("CRM Task", due_date="2026-12-01", **bag)
        # Bu uygulamanın açtığı görev kodludur. Geri doldurma ona dokunmaz.
        kodlu = frappe.get_doc({"doctype": "CRM Task", "title": "Kodlu görev", "due_date": "2026-11-01", **bag}).insert().name
        kurulum.eksik_kodlari_ver()
        self.assertEqual(
            [frappe.db.get_value("CRM Task", ad, "sp_hatirlatma") for ad in (gecmis, gunsuz, bugunku, ileri, kodlu)], [0, 0, 1, 1, 1]
        )
        durum, liste = self.istek(ORTAK, "GET", "crm/bildirimler")
        basliklar = [frappe.db.get_value("CRM Task", ad, "title") for ad in (gecmis, gunsuz, bugunku)]
        cumleler = " ".join(s["cumle"] for s in liste["okunmamis"])
        self.assertEqual([b in cumleler for b in basliklar], [False, False, True])

    def test_hicbir_sey_kalmadiysa_goc_sonrasi_is_ucuzdur(self):
        kurulum.calistir()
        sayac = [0]
        asil = frappe.db.sql

        def izle(sorgu, *a, **k):
            sayac[0] += 1
            return asil(sorgu, *a, **k)

        with patch.object(frappe.db, "sql", izle):
            kurulum.calistir()
        # Ölçülen değer 60 sorgunun altındadır. Sınır, kayıt başına sorgu yapan bir değişikliği yakalar.
        self.assertLess(sayac[0], 120)

    def test_helpdesk_sonradan_kurulunca_destek_alanlari_goc_beklemeden_acilir(self):
        kancalar = frappe.get_hooks("after_app_install", app_name="sales_partner_core")
        self.assertEqual(kancalar, ["sales_partner_core.crm.kurulum.uygulama_kurulunca"])
        with patch.object(kurulum, "calistir") as is_:
            for ad in ("helpdesk", "crm"):
                frappe.get_attr(kancalar[0])(ad)
            self.assertEqual(is_.call_count, 2)
            # Alan tanımı değişmeyen uygulama kurulunca hiçbir iş yapılmaz.
            frappe.get_attr(kancalar[0])("baska_uygulama")
            self.assertEqual(is_.call_count, 2)

    def test_kurulum_kancasi_goc_sonrasi_isiyle_ayni_isi_yapar(self):
        from sales_partner_core import hooks

        self.assertEqual(hooks.after_install, ["sales_partner_core.crm.kurulum.calistir"])
        self.assertEqual(hooks.after_migrate, ["sales_partner_core.crm.kurulum.calistir"])
        ad = self.eski_kayit("CRM Organization")
        frappe.get_attr(hooks.after_install[0])()
        self.assertTrue(frappe.db.get_value("CRM Organization", ad, "sp_kod"))


# --- 3. Eski veri gerçek yönlendiriciden ----------------------------------------------


class TestEskiVeri(CanliTesti):
    def setUp(self):
        super().setUp()
        for tablo, alanlar in (
            ("CRM Lead Status", {"lead_status": "Beklemede Kaldı", "type": "On Hold", "position": 50}),
            ("CRM Lead Status", {"lead_status": "Çöp", "type": "Lost", "position": 51}),
            ("CRM Deal Status", {"deal_status": "Demo Yapılıyor", "type": "Ongoing", "position": 2, "probability": 25}),
            ("CRM Lead Source", {"source_name": "Instagram"}),
            ("CRM Lost Reason", {"lost_reason": "Bütçe Yok"}),
        ):
            if not frappe.db.exists(tablo, next(iter(alanlar.values()))):
                frappe.get_doc({"doctype": tablo, **alanlar}).insert()

    def test_taninmayan_durum_asama_kaynak_ve_kayip_nedeni_listeyi_bozmaz(self):
        adaylar = {
            "bekleyen": self.eski_kayit("CRM Lead", status="Beklemede Kaldı", source="Instagram", lead_owner=None),
            "cop": self.eski_kayit("CRM Lead", status="Çöp", lost_reason="Bütçe Yok", source=None, lead_owner="Administrator"),
        }
        firsatlar = {
            "demo": self.eski_kayit("CRM Deal", status="Demo Yapılıyor", deal_owner=None),
            "kayip": self.eski_kayit("CRM Deal", status="Lost", lost_reason="Bütçe Yok", deal_owner=None),
        }
        kurulum.eksik_kodlari_ver()
        aday_kodu = {k: frappe.db.get_value("CRM Lead", ad, "sp_kod") for k, ad in adaylar.items()}
        firsat_kodu = {k: frappe.db.get_value("CRM Deal", ad, "sp_kod") for k, ad in firsatlar.items()}
        frappe.conf.sp_varsayilan_proje = "istoc"
        try:
            durum, liste = self.istek(SAHIP, "GET", "crm/adaylar")
            self.assertEqual(durum, 200)
            satir = {a["kod"]: a for a in liste["adaylar"]}
            # Frappe CRM 1.56'da aday durumunun türü yoktur. Tanınmayan durum sırada önceki duruma, burada "Junk"a düşer.
            bekleyen = "gorusuluyor" if frappe.get_meta("CRM Lead Status").has_field("type") else "kayip"
            self.assertEqual(
                [[satir[aday_kodu[k]][alan] for alan in ("durum", "kaynak", "sahip_kodu")] for k in ("bekleyen", "cop")],
                [[bekleyen, "diger", ""], ["kayip", "diger", "Administrator"]],
            )
            durum, pano = self.istek(SAHIP, "GET", "crm/firsatlar")
            satir = {f["kod"]: f for f in pano["firsatlar"]}
            self.assertEqual(
                [[satir[firsat_kodu[k]][alan] for alan in ("asama", "kayip_nedeni")] for k in ("demo", "kayip")],
                [["gorusme", None], ["kaybedildi", "diger"]],
            )
            # Kayıt sayfası, arama, huni, pivot, takvim, çizelge, mükerrer ekranı, rapor ve dışa aktarma da çalışır.
            for yol, sorgu in (
                (f"crm/adaylar/{aday_kodu['bekleyen']}", None), (f"crm/adaylar/{aday_kodu['cop']}", None),
                (f"crm/firsatlar/{firsat_kodu['demo']}", None), (f"crm/firsatlar/{firsat_kodu['kayip']}", None),
                ("crm/ara", {"q": "Eski"}), ("crm/huni", None), ("crm/aday-hunisi", None), ("crm/pivot", {"satir": "ay"}),
                ("crm/pivot", {"satir": "kurum"}), ("crm/takvim", {"ay": "2026-11"}), ("crm/zaman-cizelgesi", None),
                ("crm/gruplar", {"liste": "aday"}), ("crm/sayim", {"liste": "aday"}), ("crm/mukerrerler", None), ("crm/rapor", None),
                ("crm/disa-aktar", {"tur": "aday"}), ("crm/disa-aktar", {"tur": "aday", "bicim": "xlsx"}),
                ("crm/disa-aktar", {"tur": "firsat", "bicim": "xlsx"}), ("crm/gorevler", None), ("crm/is-cizelgesi", {"liste": "gorev"}),
            ):  # fmt: skip
                durum, govde = self.istek(SAHIP, "GET", yol, sorgu=sorgu)
                self.assertEqual(durum, 200, f"{yol} {sorgu}: {str(govde)[:200]}")
            durum, dosya = self.istek(SAHIP, "GET", "crm/disa-aktar", sorgu={"tur": "aday"})
            self.assertIn(aday_kodu["bekleyen"], dosya.decode("utf-8-sig"))
            # Tanınmayan durumdaki aday değiştirilebilir.
            durum, ayrinti = self.istek(SAHIP, "GET", f"crm/adaylar/{aday_kodu['bekleyen']}")
            durum, yanit = self.istek(SAHIP, "PATCH", f"crm/adaylar/{aday_kodu['bekleyen']}", {"durum": "uygun", "surum": ayrinti["aday"]["surum"]})
            self.assertEqual([durum, yanit["aday"]["durum"]], [200, "uygun"], yanit)
        finally:
            frappe.conf.sp_varsayilan_proje = None

    def test_sahibi_bos_ve_profilsiz_kullanicinin_kaydi_varsayilan_projenin_yonetimine_gorunur(self):
        satici = self.kullanici_ac("profilsiz-satici", "Sales User")
        bos = self.eski_kayit("CRM Lead", lead_owner=None)
        saticinin = self.eski_kayit("CRM Lead", lead_owner=satici)
        kurulum.eksik_kodlari_ver()
        kodlar = [frappe.db.get_value("CRM Lead", ad, "sp_kod") for ad in (bos, saticinin)]
        frappe.conf.sp_varsayilan_proje = "istoc"
        try:
            gorunen = {}
            for kullanici in ("Administrator", SAHIP, OPERASYON, MUHASEBE, ORTAK, satici, sinama.IKINCI_PROJE_KULLANICILARI["sahip"][0]):
                durum, liste = self.istek(kullanici, "GET", "crm/adaylar")
                self.assertEqual(durum, 200, kullanici)
                gorunen[kullanici] = [kod in {a["kod"] for a in liste["adaylar"]} for kod in kodlar]
            self.assertEqual(
                gorunen,
                {
                    # Varsayılan projenin yönetim ekibi iki kaydı da görür. Profili olmayan yönetici de öyle.
                    "Administrator": [True, True], SAHIP: [True, True], OPERASYON: [True, True], MUHASEBE: [True, True],
                    # Ortak yalnız sorumlusu olduğu kaydı görür. Profili olmayan satış kullanıcısı da öyle.
                    ORTAK: [False, False], satici: [False, True],
                    # Öteki projenin sahibi varsayılan projenin kaydını görmez.
                    sinama.IKINCI_PROJE_KULLANICILARI["sahip"][0]: [False, False],
                },
            )  # fmt: skip
        finally:
            frappe.conf.sp_varsayilan_proje = None

    def test_sinir_asilinca_en_yeni_kayit_gorunur_ve_yeni_kayit_acilabilir(self):
        """Eski kod en eski 5.000 kaydı okuyordu. 5.001. aday listede yoktu ve yeni aday 404 dönüyordu."""
        durum, liste = self.istek(SAHIP, "GET", "crm/adaylar")
        once = [a["kod"] for a in liste["adaylar"]]
        self.assertGreater(len(once), 6)
        with patch.object(sabitler, "KAYIT_SINIRI", 5):
            durum, liste = self.istek(SAHIP, "GET", "crm/adaylar")
            kodlar = sorted(a["kod"] for a in liste["adaylar"])
            # Sınır en yeni kayıtları bırakır. En eski kayıtlar listeden düşer. Sınır sitenin bütün adaylarını sayar.
            en_yeni = frappe.db.sql("select sp_kod from `tabCRM Lead` where sp_kod is not null order by creation desc, name desc limit 5", pluck=True)
            self.assertEqual(kodlar, sorted(k for k in en_yeni if k in once))
            self.assertGreater(len(kodlar), 0)
            durum, yeni = self.istek(SAHIP, "POST", "crm/adaylar", {"alanlar": {"ad": "Sınır Üstü Aday", "kurum_adi": "Sınır Ltd", "kaynak": "fuar", "eposta": "sinir@ornek.test", "sahip_kodu": "istoc-cozum-05"}})
            self.assertEqual(durum, 201, yeni)
            kod = yeni["aday"]["kod"]
            durum, ayrinti = self.istek(SAHIP, "GET", f"crm/adaylar/{kod}")
            self.assertEqual([durum, ayrinti["aday"]["ad"]], [200, "Sınır Üstü Aday"])
            durum, liste = self.istek(SAHIP, "GET", "crm/adaylar")
            self.assertIn(kod, [a["kod"] for a in liste["adaylar"]])
            self.assertLessEqual(len(liste["adaylar"]), 5)
            # En eski aday artık listede yoktur. Kodu bilinen kayıt sınıra takılmaz ve sayfası açılır.
            en_eski = frappe.db.sql("select sp_kod from `tabCRM Lead` where sp_kod is not null order by creation asc, name asc limit 1")[0][0]
            self.assertNotIn(en_eski, [a["kod"] for a in liste["adaylar"]])
            durum, ayrinti = self.istek(SAHIP, "GET", f"crm/adaylar/{en_eski}")
            self.assertEqual([durum, ayrinti["aday"]["kod"]], [200, en_eski])
        self.assertGreaterEqual(sabitler.KAYIT_SINIRI, 20000)


# --- 4. Kullanıcılar --------------------------------------------------------------------


class TestVarOlanKullanici(CanliTesti):
    def davet(self, kullanici: str, alanlar: dict):
        return self.istek(kullanici, "POST", "crm/kullanicilar", {"alanlar": alanlar})

    def test_var_olan_frappe_kullanicisi_projeye_eklenir_davet_e_postasi_gitmez(self):
        frappe.conf.sp_varsayilan_proje = "istoc"
        try:
            hesap = self.kullanici_ac("eski-satici", "Sales User")
            postalar = frappe.db.count("Email Queue")
            durum, satir = self.davet(SAHIP, {"ad": "Eski Satıcı", "eposta": hesap.upper(), "rol": "operasyon"})
            self.assertEqual(durum, 201, satir)
            self.assertEqual([satir["eposta"], satir["rol"], satir["durum"]], [hesap, "operasyon", "etkin"])
            self.assertEqual(frappe.db.get_value("SP Kullanici Profili", hesap, ["rol", "proje", "davet"]), ("operasyon", "istoc", 0))
            # Yönetim ekibi Frappe CRM'de bütün kayıtları okur. Hesaba bu rol de verilir. Eski rolü yerinde kalır.
            self.assertTrue({"Sales Manager", "Sales User"} <= set(frappe.get_roles(hesap)))
            # Hesap zaten vardır. Karşılama e-postası gönderilmez ve hesabın adı değişmez.
            self.assertEqual(frappe.db.count("Email Queue"), postalar)
            self.assertEqual(frappe.db.get_value("User", hesap, "first_name"), "Eski-satici")
            durum, liste = self.istek(SAHIP, "GET", "crm/kullanicilar")
            self.assertIn(hesap, [k["eposta"] for k in liste["kullanicilar"]])
            durum, kayit = self.istek(SAHIP, "GET", "crm/denetim-kaydi", sorgu={"eylem": "kullanici"})
            self.assertEqual(kayit["kayitlar"][0]["cumle"], "Murat Bey Eski-satici adlı kullanıcıyı “Operasyon” rolüyle projeye ekledi.")
            # Aynı kullanıcı ikinci kez eklenemez.
            durum, hata = self.davet(SAHIP, {"ad": "Eski Satıcı", "eposta": hesap, "rol": "muhasebe"})
            self.assertEqual([durum, hata["kod"]], [409, "eposta-var"])
        finally:
            frappe.conf.sp_varsayilan_proje = None

    def test_baska_projenin_kullanicisi_kapali_hesap_ve_yonetici_hesabi_eklenemez(self):
        frappe.conf.sp_varsayilan_proje = "istoc"
        try:
            kapali = self.kullanici_ac("kapali-hesap", "Sales User")
            frappe.db.set_value("User", kapali, "enabled", 0)
            oteki = sinama.IKINCI_PROJE_KULLANICILARI["ortak"][0]
            # İşletme sahibi, sistem yöneticisi olan bir hesabın rolünü belirleyemez.
            sistem = self.kullanici_ac("eklenemeyen-sistem", "System Manager", "Sales User")
            profiller = frappe.db.count("SP Kullanici Profili")
            for eposta in (oteki, kapali, sistem, "Administrator", "admin@example.com", "Guest", "guest@example.com", ORTAK):
                durum, hata = self.davet(SAHIP, {"ad": "Olmaz Kişi", "eposta": eposta, "rol": "operasyon"})
                # Yanıt her durumda aynıdır. Böylece uç, hesabın neden eklenemediğini dışarı söylemez.
                self.assertIn([durum, hata.get("kod")], ([409, "eposta-var"], [400, "alan-gecersiz"]), f"{eposta}: {hata}")
            self.assertEqual(frappe.db.count("SP Kullanici Profili"), profiller)
            self.assertEqual(frappe.db.get_value("SP Kullanici Profili", oteki, "proje"), "segika")
        finally:
            frappe.conf.sp_varsayilan_proje = None

    def test_iki_projeli_sitede_profilsiz_kullanici_yalniz_varsayilan_projeye_eklenir(self):
        """Profili olmayan kullanıcı varsayılan projenin kullanıcısıdır. Öteki proje onu kendine çekemez."""
        frappe.conf.sp_varsayilan_proje = "istoc"
        try:
            hesap = self.kullanici_ac("cekilen", "Sales User")
            sahip2 = sinama.IKINCI_PROJE_KULLANICILARI["sahip"][0]
            durum, hata = self.davet(sahip2, {"ad": "Çekilen Kişi", "eposta": hesap, "rol": "operasyon"})
            self.assertEqual([durum, hata["kod"]], [409, "eposta-var"])
            self.assertFalse(frappe.db.exists("SP Kullanici Profili", hesap))
            durum, satir = self.davet(SAHIP, {"ad": "Çekilen Kişi", "eposta": hesap, "rol": "operasyon"})
            self.assertEqual(durum, 201, satir)
        finally:
            frappe.conf.sp_varsayilan_proje = None

    def test_plan_siniri_var_olan_kullaniciyi_eklerken_de_gecerlidir(self):
        frappe.conf.sp_varsayilan_proje = "istoc"
        try:
            hesap = self.kullanici_ac("sinir-disi", "Sales User")
            frappe.db.set_value("SP CRM Abonelik", "istoc", "kullanici_siniri", 1)
            durum, hata = self.davet(SAHIP, {"ad": "Sınır Dışı", "eposta": hesap, "rol": "operasyon"})
            self.assertEqual([durum, hata["kod"]], [409, "plan-siniri"])
            self.assertFalse(frappe.db.exists("SP Kullanici Profili", hesap))
        finally:
            frappe.conf.sp_varsayilan_proje = None


class TestTopluProfil(CanliTesti):
    def ver(self, proje, satirlar):
        from sales_partner_core.crm import ilk_kurulum

        return ilk_kurulum.profil_ver(proje, satirlar)

    def test_toplu_profil_var_olan_kullanicilara_rol_verir_ve_yeniden_calisinca_degistirmez(self):
        yonetici = self.kullanici_ac("toplu-yonetici", "Sales User")
        satici = self.kullanici_ac("toplu-satici", "Sales User")
        rolsuz = self.kullanici_ac("toplu-rolsuz")
        kapali = self.kullanici_ac("toplu-kapali", "Sales User")
        frappe.db.set_value("User", kapali, "enabled", 0)
        postalar = frappe.db.count("Email Queue")
        satirlar = [
            {"kullanici": yonetici, "rol": "operasyon"},
            {"kullanici": satici, "rol": "ortak", "ortak_kodu": "toplu-ortak-01"},
            {"kullanici": rolsuz, "rol": "muhasebe"},
            {"kullanici": "olmayan@canli-test.test", "rol": "ortak"},
            {"kullanici": satici, "rol": "tanimsiz"},
            {"kullanici": ORTAK, "rol": "sahip"},
            {"kullanici": "Administrator", "rol": "sahip"},
            {"kullanici": kapali, "rol": "ortak", "ortak_kodu": "toplu-ortak-02"},
            "satır değil",
        ]
        sonuc = self.ver("istoc", satirlar)
        self.assertEqual(
            [frappe.db.get_value("SP Kullanici Profili", k, ["rol", "proje", "ortak_kodu"]) for k in (yonetici, satici, rolsuz)],
            [("operasyon", "istoc", None), ("ortak", "istoc", "toplu-ortak-01"), ("muhasebe", "istoc", None)],
        )
        # Yönetim rolü `Sales Manager`, ortak rolü `Sales User` rolünü de getirir. Eski roller silinmez.
        self.assertIn("Sales Manager", frappe.get_roles(yonetici))
        self.assertIn("Sales User", frappe.get_roles(satici))
        # Ortak yönetim rolü almaz: yoksa Frappe CRM'de bütün kayıtları okurdu.
        self.assertNotIn("Sales Manager", frappe.get_roles(satici))
        self.assertIn("Sales Manager", frappe.get_roles(rolsuz))
        self.assertEqual(sonuc["eklenen"], 3)
        self.assertEqual(len(sonuc["uyarilar"]), 6, sonuc["uyarilar"])
        self.assertIn(f"{kapali} hesabı kapalı. Profil açılmadı.", sonuc["uyarilar"])
        self.assertFalse(frappe.db.exists("SP Kullanici Profili", kapali))
        self.assertIn("olmayan@canli-test.test adresiyle bir kullanıcı yok. Profil açılmadı.", sonuc["uyarilar"])
        self.assertIn(f"{ORTAK} hesabının zaten bir profili var. Profil değiştirilmedi.", sonuc["uyarilar"])
        # Var olan profil değişmez: örnek ortağın rolü ve projesi yerindedir.
        self.assertEqual(frappe.db.get_value("SP Kullanici Profili", ORTAK, "rol"), "ortak")
        self.assertEqual(frappe.db.count("Email Queue"), postalar)
        # İkinci çalışma yeni profil açmaz.
        ikinci = self.ver("istoc", satirlar[:3])
        self.assertEqual([ikinci["eklenen"], len(ikinci["uyarilar"])], [0, 3])
        # Ortak kodu yazılmayan ortak için uyarı döner: yönetim ekibi ona kayıt atayamaz.
        kodsuz = self.kullanici_ac("toplu-kodsuz", "Sales User")
        ucuncu = self.ver("istoc", [{"kullanici": kodsuz, "rol": "ortak"}])
        self.assertEqual(ucuncu["eklenen"], 1)
        self.assertEqual(ucuncu["uyarilar"], [f"{kodsuz} profilinde ortak kodu yok. Yönetim ekibi bu kişiye kayıt atayamaz. Kodu profile yazın."])
        frappe.conf.sp_varsayilan_proje = "istoc"
        try:
            durum, sorumlular = self.istek(SAHIP, "GET", "crm/sorumlular")
            kodlar = [s["kod"] for s in sorumlular["sorumlular"]]
            self.assertIn("toplu-ortak-01", kodlar)
            self.assertNotIn(kodsuz, kodlar)
        finally:
            frappe.conf.sp_varsayilan_proje = None
        # Olmayan proje ve liste olmayan girdi reddedilir.
        for proje, girdi in (("olmayan-proje", satirlar[:1]), ("istoc", "liste değil"), ("istoc", None)):
            with self.assertRaises(ApiHatasi):
                self.ver(proje, girdi)

    def test_profil_adaylari_profili_olmayan_crm_kullanicilaridir(self):
        from sales_partner_core.crm import ilk_kurulum

        satici = self.kullanici_ac("aday-satici", "Sales User")
        yonetici = self.kullanici_ac("aday-yonetici", "Sales Manager")
        rolsuz = self.kullanici_ac("aday-rolsuz")
        adaylar = {a["kullanici"]: a["onerilen_rol"] for a in ilk_kurulum.durum()["profil_adaylari"]}
        self.assertEqual([adaylar.get(satici), adaylar.get(yonetici), adaylar.get(rolsuz)], ["ortak", "sahip", None])
        self.assertNotIn(ORTAK, adaylar)
        self.assertNotIn("Guest", adaylar)

    def test_profil_tablosu_masaustunden_toplu_ice_aktarilabilir(self):
        meta = frappe.get_meta("SP Kullanici Profili")
        self.assertEqual(meta.allow_import, 1)
        # Masaüstünden açılan profil de aynı denetimden geçer: kapalı hesaba ve olmayan projeye profil açılmaz.
        hesap = self.kullanici_ac("form-profil", "Sales User")
        with self.assertRaises(frappe.ValidationError):
            frappe.get_doc({"doctype": "SP Kullanici Profili", "kullanici": hesap, "rol": "ortak", "proje": "olmayan"}).insert()
        frappe.get_doc({"doctype": "SP Kullanici Profili", "kullanici": hesap, "rol": "ortak", "proje": "istoc"}).insert()
        self.assertEqual(frappe.db.get_value("SP Kullanici Profili", hesap, "kod")[:4], "KLN-")


# --- 5. Profili olmayan kullanıcı -------------------------------------------------------

# Hakediş, asistan, taslak ve karar uçlarından örnekler. CRM uçları ayrıca denenir.
ORTAK_UCLAR = ("hakedis", "hakedis/aylar", "ozet", "musteriler", "ortaklar", "ag", "odemeler", "belgeler", "asistan/oneriler", "asistan/isler", "yetkiler", "yonetim/kararlar", "profil", "takvim")  # fmt: skip
CRM_UCLARI = ("crm/izinler", "crm/adaylar", "crm/kullanicilar")


class TestProfilsizKullanici(CanliTesti):
    def durumlar(self, kullanici: str, uclar=ORTAK_UCLAR) -> dict:
        sonuc = {}
        for yol in uclar:
            durum, govde = self.istek(kullanici, "GET", yol, sorgu={"ekran": "bugun"} if yol == "yetkiler" else None)
            sonuc[yol] = (durum, govde.get("kod") if isinstance(govde, dict) and durum >= 400 else None)
        return sonuc

    def kisiler(self) -> dict:
        # Frappe CRM 1.56 sistem yöneticisine satış kayıtlarında hazır izin vermez. O sürümde satış rolü de gerekir.
        hazir_izinli = "System Manager" in {p.role for p in frappe.get_meta("CRM Organization").permissions}
        return {
            "sistem": self.kullanici_ac("profilsiz-sistem", "System Manager", *([] if hazir_izinli else ["Sales Manager"])),
            "satis_yoneticisi": self.kullanici_ac("profilsiz-yonetici", "Sales Manager"),
            "rolsuz": self.kullanici_ac("profilsiz-rolsuz"),
        }

    def test_tek_projeli_sitede_yonetici_her_ucta_projenin_yonetim_gorunumunu_alir(self):
        k = self.kisiler()
        frappe.db.delete("SP Kullanici Profili", {"proje": ("!=", "istoc")})
        frappe.db.delete("SP Proje", {"name": ("!=", "istoc")})
        sahibin = self.durumlar(SAHIP, (*ORTAK_UCLAR, *CRM_UCLARI))
        self.assertEqual({d for d, _ in sahibin.values()}, {200})
        # Yönetici ve profili olmayan sistem yöneticisi her uçta sahibin aldığı yanıtı alır.
        for kullanici in ("Administrator", k["sistem"]):
            self.assertEqual(self.durumlar(kullanici, (*ORTAK_UCLAR, *CRM_UCLARI)), sahibin, kullanici)
        durum, hakedis = self.istek("Administrator", "GET", "hakedis")
        durum, sahibin_hakedisi = self.istek(SAHIP, "GET", "hakedis")
        self.assertEqual(hakedis, sahibin_hakedisi)
        # Profili olmayan satış yöneticisi CRM'i kullanır. Öteki uçlar ona ne yapacağını söyler.
        self.assertEqual(self.durumlar(k["satis_yoneticisi"], CRM_UCLARI), {yol: (200, None) for yol in CRM_UCLARI})
        self.assertEqual(self.durumlar(k["satis_yoneticisi"]), {yol: (403, "profil-yok") for yol in ORTAK_UCLAR})
        # CRM rolü de olmayan kullanıcı hiçbir ucu kullanamaz.
        self.assertEqual(self.durumlar(k["rolsuz"], (*ORTAK_UCLAR, *CRM_UCLARI)), {yol: (403, "profil-yok") for yol in (*ORTAK_UCLAR, *CRM_UCLARI)})
        for kullanici in (k["satis_yoneticisi"], k["rolsuz"]):
            durum, govde = self.istek(kullanici, "GET", "hakedis")
            self.assertEqual(govde["mesaj"], "Bu hesabın Sales Partner profili yok. Yöneticinizden “Kullanıcılar” ekranında size profil açmasını isteyin.")

    def test_iki_projeli_sitede_varsayilan_proje_ayari_yoksa_yonetici_de_reddedilir_ve_ayarin_adi_soylenir(self):
        k = self.kisiler()
        beklenen = "Bu sitede birden çok proje var ve bu hesabın profili yok. Sistem yöneticisi `sp_varsayilan_proje` site ayarını yazmalı ya da bu hesaba profil açmalı."
        for kullanici in ("Administrator", k["sistem"]):
            self.assertEqual(self.durumlar(kullanici, (*ORTAK_UCLAR, *CRM_UCLARI)), {yol: (403, "profil-yok") for yol in (*ORTAK_UCLAR, *CRM_UCLARI)}, kullanici)
            for yol in ("hakedis", "crm/adaylar", "yetkiler"):
                durum, govde = self.istek(kullanici, "GET", yol)
                self.assertEqual(govde["mesaj"], beklenen, yol)
        durum, govde = self.istek(k["satis_yoneticisi"], "GET", "crm/adaylar")
        self.assertEqual([durum, govde["mesaj"]], [403, beklenen])
        # Ayar yazılınca yönetici varsayılan projenin yönetim görünümünü alır. Öteki projenin kaydını görmez.
        frappe.conf.sp_varsayilan_proje = "istoc"
        try:
            sahibin = self.durumlar(SAHIP, (*ORTAK_UCLAR, *CRM_UCLARI))
            for kullanici in ("Administrator", k["sistem"]):
                self.assertEqual(self.durumlar(kullanici, (*ORTAK_UCLAR, *CRM_UCLARI)), sahibin, kullanici)
            durum, yonetici_ortaklari = self.istek("Administrator", "GET", "ortaklar")
            durum, sahibin_ortaklari = self.istek(SAHIP, "GET", "ortaklar")
            self.assertEqual(yonetici_ortaklari, sahibin_ortaklari)
            self.assertEqual(self.durumlar(k["satis_yoneticisi"]), {yol: (403, "profil-yok") for yol in ORTAK_UCLAR})
        finally:
            frappe.conf.sp_varsayilan_proje = None

    def test_ayardaki_proje_kayitli_degilse_yanit_ayarin_yanlis_oldugunu_soyler(self):
        frappe.conf.sp_varsayilan_proje = "olmayan-proje"
        try:
            for yol in ("hakedis", "crm/adaylar"):
                durum, govde = self.istek("Administrator", "GET", yol)
                self.assertEqual(
                    [durum, govde["kod"], govde["mesaj"]],
                    [403, "profil-yok", "`sp_varsayilan_proje` site ayarındaki proje bu sitede kayıtlı değil. Sistem yöneticisi ayara kayıtlı bir projenin kodunu yazmalı."],
                )
        finally:
            frappe.conf.sp_varsayilan_proje = None

    def test_hic_proje_yoksa_yanit_projenin_nasil_acilacagini_soyler(self):
        k = self.kisiler()
        frappe.db.delete("SP Kullanici Profili")
        frappe.db.delete("SP Proje")
        beklenen = "Bu sitede henüz proje yok. Sistem yöneticisi önce projeyi açmalı: masaüstünde “SP Proje” listesine bir kayıt ekleyin."
        for kullanici, yollar in (("Administrator", ("hakedis", "crm/adaylar")), (k["sistem"], ("hakedis", "crm/adaylar")), (k["satis_yoneticisi"], ("crm/adaylar",))):
            for yol in yollar:
                durum, govde = self.istek(kullanici, "GET", yol)
                self.assertEqual([durum, govde["kod"], govde["mesaj"]], [403, "profil-yok", beklenen], f"{kullanici} {yol}")
        # Sistem yöneticisi olmayan kullanıcı hakediş ucunda kendi eksiğini okur: profili yoktur.
        durum, govde = self.istek(k["satis_yoneticisi"], "GET", "hakedis")
        self.assertEqual([durum, govde["mesaj"][:37]], [403, "Bu hesabın Sales Partner profili yok."])

    def test_profili_olan_kullanicinin_yaniti_degismez_ve_yonetim_gorunumu_yazma_yetkisi_de_verir(self):
        frappe.conf.sp_varsayilan_proje = "istoc"
        try:
            from sales_partner_core.baglam import baglam_al

            frappe.set_user(ORTAK)
            self.assertEqual([baglam_al().rol, baglam_al().proje], ["ortak", "istoc"])
            frappe.set_user("Administrator")
            b = baglam_al()
            self.assertEqual([b.kullanici, b.rol, b.proje, b.ortak_kodu], ["Administrator", "sahip", "istoc", None])
            frappe.set_user("Guest")
            with self.assertRaises(ApiHatasi) as yakalanan:
                baglam_al()
            self.assertEqual(yakalanan.exception.durum, 401)
        finally:
            frappe.set_user("Administrator")
            frappe.conf.sp_varsayilan_proje = None


# --- 6. Proje kodu ve projenin adı ------------------------------------------------------

GECERLI_KODLAR = ("istoc", "segika", "canli", "great-doers", "a", "7", "x-1", "-", "a" * 40)
GECERSIZ_KODLAR = ("", " ", "Buyuk", "bosluk var", "türkçe", "alt_cizgi", "nokta.li", "egik/cizgi", "a" * 41)
KOD_CUMLESI = "Projenin kodunda yalnız küçük harf, rakam ve tire kullanın. Kod en çok 40 karakter olur. Örnek: great-doers"


class TestProjeKoduVeAdi(CanliTesti):
    """Frontend proje kodunu bir listeyle sınırlamaz: `^[a-z0-9-]+$` desenine uyan her kodu kabul eder.

    Kabul cümlesi: Oturum yanıtı projenin kodunu ve adını taşır. Backend bu desenin dışında kod açmaz.
    """

    def setUp(self):
        super().setUp()
        # Projenin adını kurulum yazar. Ad siteye göre değişir, bu yüzden kayıttan okunur.
        self.istoc_adi = frappe.db.get_value("SP Proje", "istoc", "ad")
        self.assertTrue(self.istoc_adi)

    def oturum(self, kullanici: str) -> tuple[int, dict]:
        with patch("frappe.sessions.get_csrf_token", return_value="deneme-belirteci"):
            return self.istek(kullanici, "GET", "oturum")

    def test_oturum_iki_ornek_projede_projenin_adini_tasir(self):
        self.assertEqual(
            [[self.oturum(k)[1].get(alan) for alan in ("proje", "proje_adi", "aktif_rol")] for k in (SAHIP, ORTAK, sinama.IKINCI_PROJE_KULLANICILARI["sahip"][0])],
            [["istoc", self.istoc_adi, "sahip"], ["istoc", self.istoc_adi, "ortak"], ["segika", "Segika", "sahip"]],
        )
        durum, govde = self.oturum(SAHIP)
        self.assertEqual(durum, 200)
        # Yeni alan seçmelidir. Eski alanların hiçbiri değişmedi.
        # `sistem_yoneticisi` alanı yapay zekâ ayar ekranı için eklendi: frontend menüyü bu alana göre gösterir.
        self.assertEqual(sorted(govde), ["aktif_rol", "csrf_belirteci", "kullanici", "ortak_adi", "ortak_kodu", "proje", "proje_adi", "roller", "sistem_yoneticisi"])
        self.assertIs(govde["sistem_yoneticisi"], False)

    def test_oturum_yalniz_ortagin_kendi_kaydinin_adini_tasir(self):
        """Asistan kapsam düğmesinde ortağın kodu yerine bu ad yazar."""
        self.assertIsNone(self.oturum(SAHIP)[1]["ortak_adi"])
        govde = self.oturum(ORTAK)[1]
        self.assertEqual(govde["ortak_adi"], frappe.db.get_value("SP HK Ortak", govde["ortak_kodu"], "ad"))
        self.assertTrue(govde["ortak_adi"])
        # Ortak kaydı başka projedeyse ad oturuma çıkmaz.
        frappe.db.set_value("SP HK Ortak", govde["ortak_kodu"], "proje", "segika")
        self.assertIsNone(self.oturum(ORTAK)[1]["ortak_adi"])

    def test_ucuncu_projenin_kullanicisi_kendi_projesinin_kodunu_ve_adini_alir(self):
        from sales_partner_core.crm import ilk_kurulum

        ilk_kurulum.proje_kur("great-doers", "  Great Doers  ")
        hesap = self.kullanici_ac("ucuncu-sahip", "Sales Manager")
        ilk_kurulum.profil_ver("great-doers", [{"kullanici": hesap, "rol": "sahip"}])
        durum, govde = self.oturum(hesap)
        self.assertEqual([durum, govde["proje"], govde["proje_adi"], govde["aktif_rol"]], [200, "great-doers", "Great Doers", "sahip"])
        # Öteki projelerin oturumu değişmez.
        self.assertEqual(self.oturum(SAHIP)[1]["proje_adi"], self.istoc_adi)
        # Üçüncü projenin kullanıcısı CRM uçlarını da kullanır. Öteki projelerin kaydını görmez.
        durum, liste = self.istek(hesap, "GET", "crm/adaylar")
        self.assertEqual([durum, liste["adaylar"]], [200, []])

    def test_profili_olmayan_yonetici_varsayilan_projenin_adini_alir(self):
        frappe.conf.sp_varsayilan_proje = "segika"
        try:
            durum, govde = self.oturum("Administrator")
            self.assertEqual([durum, govde["proje"], govde["proje_adi"], govde["aktif_rol"]], [200, "segika", "Segika", "sahip"])
        finally:
            frappe.conf.sp_varsayilan_proje = None
        # Proje belirlenemiyorsa oturum yanıtı dönmez. Yanıt 403 olur ve eksik ayarı söyler.
        durum, govde = self.oturum("Administrator")
        self.assertEqual([durum, govde["kod"], "proje_adi" in govde], [403, "profil-yok", False])
        # Tek projeli sitede ayar gerekmez.
        frappe.db.delete("SP Kullanici Profili", {"proje": ("!=", "istoc")})
        frappe.db.delete("SP Proje", {"name": ("!=", "istoc")})
        durum, govde = self.oturum("Administrator")
        self.assertEqual([durum, govde["proje"], govde["proje_adi"]], [200, "istoc", self.istoc_adi])

    def test_adi_bos_kalan_eski_projede_ad_alani_bos_doner(self):
        """Ad zorunludur ama eski bir kayıtta boş kalmış olabilir. Frontend o zaman projenin kodunu yazar."""
        frappe.db.set_value("SP Proje", "istoc", "ad", "   ", update_modified=False)
        durum, govde = self.oturum(SAHIP)
        self.assertEqual([durum, govde["proje"], govde["proje_adi"]], [200, "istoc", None])

    def test_proje_acan_her_yol_ayni_kod_desenini_uygular(self):
        from sales_partner_core.crm import ilk_kurulum
        from sales_partner_core.sales_partner_core.doctype.sp_proje.sp_proje import KOD_KURALI, kod_gecerli

        self.assertEqual(KOD_KURALI.pattern, r"^[a-z0-9-]+$")
        self.assertEqual([k for k in GECERLI_KODLAR if not kod_gecerli(k)], [])
        self.assertEqual([k for k in GECERSIZ_KODLAR if kod_gecerli(k)], [])
        # Sonunda satır sonu olan kod da geçersizdir. Metin olmayan değer de öyle.
        self.assertEqual([kod_gecerli(k) for k in ("istoc\n", "\nistoc", None, 5, ["istoc"])], [False] * 5)
        for kod in GECERSIZ_KODLAR:
            # 1. İşlev.
            with self.assertRaises(ApiHatasi, msg=kod) as yakalanan:
                ilk_kurulum.proje_kur(kod, "Ad")
            self.assertEqual([yakalanan.exception.durum, yakalanan.exception.mesaj], [400, KOD_CUMLESI], kod)
            # 2. Sistem yöneticisinin çağırdığı uç.
            with self.assertRaises(frappe.ValidationError, msg=kod):
                ilk_kurulum.ilk_kurulum(kod=kod, ad="Ad")
            # 3. Masaüstü formu.
            if kod.strip():
                with self.assertRaises(frappe.ValidationError, msg=kod):
                    frappe.get_doc({"doctype": "SP Proje", "kod": kod, "ad": "Ad"}).insert()
            frappe.clear_messages()
        # 4. Site ayarı. Bozuk kod proje açmaz, uyarı döner ve cümle kuralı söyler.
        frappe.db.delete("SP Kullanici Profili")
        frappe.db.delete("SP Proje")
        for kod in GECERSIZ_KODLAR:
            for ayar in ({"kod": kod, "ad": "Ad"}, f"{kod}:Ad"):
                with patch.dict(frappe.local.conf, {"sp_ilk_proje": ayar}):
                    sonuc = ilk_kurulum.ayardan_kur()
                self.assertEqual(frappe.db.count("SP Proje"), 0, ayar)
                self.assertTrue(sonuc and any("küçük harf, rakam ve tire" in u for u in sonuc["uyarilar"]), ayar)
        # Desene uyan kod dört yolda da açılır. Her denemede site tek projelidir: ikinci proje ayrı bir kuralı tetikler.
        self.assertEqual(ilk_kurulum.proje_kur("great-doers", "Great Doers")["proje"], "great-doers")
        frappe.db.delete("SP Proje")
        self.assertEqual(ilk_kurulum.ilk_kurulum(kod="x-1", ad="X")["proje"], "x-1")
        frappe.db.delete("SP Proje")
        self.assertEqual(frappe.get_doc({"doctype": "SP Proje", "kod": "a", "ad": "A"}).insert().name, "a")
        frappe.db.delete("SP Proje")
        with patch.dict(frappe.local.conf, {"sp_ilk_proje": {"kod": "7", "ad": "Yedi"}}):
            self.assertEqual(ilk_kurulum.ayardan_kur()["proje"], "7")

    def test_asistan_baska_projenin_ortagini_kod_basindan_kendi_projesi_saymaz(self):
        """`istoc` projesinin kullanıcısı `istoc-yeni` projesinin ortağını soramaz. Eski kod yalnız kodun başına bakıyordu."""
        from sales_partner_core import ornek_veri
        from sales_partner_core.asistan import kurallar
        from sales_partner_core.baglam import Baglam

        b = Baglam(kullanici=SAHIP, ad="Murat Bey", rol="sahip", proje="istoc", ortak_kodu=None)
        harita = {**ornek_veri.ortak_haritasi(), "istoc-yeni-cozum-01": {"kod": "istoc-yeni-cozum-01", "proje": "istoc-yeni"}}
        with patch.object(ornek_veri, "ortak_haritasi", return_value=harita):
            kapsam = [kurallar.soru_kapsami(b, {"kapsam": {"ortak_kodu": kod}})["ortak_kodu"] for kod in ("istoc-cozum-05", "istoc-yeni-cozum-01", "segika-cozum-01")]
        self.assertEqual(kapsam, ["istoc-cozum-05", None, None])

    def test_ornek_verinin_proje_kodlari_desene_uyar(self):
        from sales_partner_core import tohum as genel_tohum
        from sales_partner_core.crm import tohum as crm_tohumu
        from sales_partner_core.hakedis.bellek import ORNEK_PROJELER
        from sales_partner_core.sales_partner_core.doctype.sp_proje.sp_proje import kod_gecerli

        kodlar = [genel_tohum.PROJE["kod"], crm_tohumu.IKINCI_PROJE["kod"], *ORNEK_PROJELER, sinama.IKINCI_PROJE]
        self.assertEqual([k for k in kodlar if not kod_gecerli(k)], [])
        self.assertEqual([k for k in frappe.get_all("SP Proje", pluck="name") if not kod_gecerli(k)], [])

    def test_desene_uymayan_eski_proje_kodu_durum_raporunda_uyari_olur(self):
        from sales_partner_core.crm import ilk_kurulum

        # Eski kayıt doğrudan tabloya yazılır: desen denetimi eklenmeden önce açılmış gibi.
        frappe.db.sql("insert into `tabSP Proje` (name, kod, ad, creation, modified, owner, modified_by) values ('Eski_Kod', 'Eski_Kod', 'Eski', now(), now(), 'Administrator', 'Administrator')")
        uyarilar = ilk_kurulum.durum()["uyarilar"]
        self.assertIn("Eski_Kod projesinin kodu kurala uymuyor. Frontend bu projede oturumu kabul etmez. Kodda yalnız küçük harf, rakam ve tire olmalı.", uyarilar)
