"""Posta kutusu ve takvim bağlantılarının testleri.

Kabul cümlesi: Kullanıcı Gmail, Outlook, Google Takvim ve Microsoft Takvim hesabını kendisi bağlar.
Günü olan görev bağlı takvime yazılır. Takvimde yapılan değişiklik göreve döner.

Gerçek Google ya da Microsoft hesabı yoktur. Testler dış servise istek göndermez:
- Sağlayıcıdan dönüş, Frappe'nin `Token Cache.update_data` işleviyle taklit edilir. Dönüş ucunun kendisi çalışmaz.
- Google'a giden istek, Frappe'nin `get_google_calendar_object` işlevi değiştirilerek taklit edilir.
- Microsoft Graph isteği `requests.request` değiştirilerek taklit edilir.
Belirteçler ve istemci gizli anahtarı test sırasında rastgele üretilir. Dosyada gizli değer yoktur.
"""

import contextlib
import json
from unittest.mock import MagicMock, patch
from urllib.parse import parse_qs, urlsplit

import frappe
import requests

from sales_partner_core import sinama
from sales_partner_core.crm import baglanti, kayitlar, takvim_bildirimi
from sales_partner_core.crm.test_crm import LIDER, ORTAK, CrmTesti

# Örnek kullanıcıların projesi. Bağlantı ayarı projeye aittir.
PROJE = "istoc"

GOOGLE = "frappe.integrations.doctype.google_calendar.google_calendar.get_google_calendar_object"
YETKI_ADRESI = "https://saglayici.ornek.test/yetki"
GOREV_ALANLARI = {"baslik": "Kataloğu gönderin.", "bitis_tarihi": "2026-11-20", "hatirlatma": True}


class BaglantiTesti(CrmTesti):
    def setUp(self):
        super().setUp()
        self.uygulamalar: dict[str, str] = {}
        self.sira: list[tuple[str, dict]] = []
        self.esitleme_calissin = False
        # Liste verilirse işler hemen çalışmaz, listede bekler. Canlıda iş kayıt kesinleştikten sonra çalışır.
        self.bekleyen: list | None = None
        # Takvim işi kayıt kesinleşince arka planda çalışır. Testte iş sıraya girdiği anda çalıştırılır.
        self._gercek_sira = frappe.enqueue
        self._sira_yamasi = patch.object(baglanti.frappe, "enqueue", side_effect=self.isi_calistir)
        self._sira_yamasi.start()
        # Takvim işleri okuduğunu kesinleştirir. Test satırları geri alınabilsin diye kesinleştirme kapatılır.
        yama = patch.object(frappe.db, "commit", lambda: None)
        yama.start()
        self.addCleanup(yama.stop)

    def isi_calistir(self, yontem, *args, **girdiler):
        if not (isinstance(yontem, str) and yontem.startswith(("sales_partner_core.crm.baglanti.", "sales_partner_core.crm.takvim_bildirimi."))):
            # Frappe'nin kendi işleri olağan yoldan sıraya girer.
            return self._gercek_sira(yontem, *args, **girdiler)
        self.assertTrue(girdiler.pop("enqueue_after_commit"), "İş kayıt kesinleşince çalışmalı.")
        girdiler.pop("queue", None)
        girdiler.pop("timeout", None)
        self.sira.append((yontem, girdiler))
        if yontem.endswith(".baglantiyi_esitle") and not self.esitleme_calissin:
            # Eşitleme işi dış servise gider. Test işi yalnız kendi taklidiyle çalıştırır.
            return None
        if self.bekleyen is not None:
            self.bekleyen.append((yontem, girdiler))
            return None
        return frappe.get_attr(yontem)(**girdiler)

    def gorevi_sil(self, ad: str) -> None:
        """Görevi canlıdaki sırayla siler: önce Frappe'nin bağ denetimi, sonra arka plan işi çalışır."""
        frappe.set_user("Administrator")
        self.bekleyen = []
        frappe.delete_doc("CRM Task", ad)
        isler, self.bekleyen = self.bekleyen, None
        for yontem, girdiler in isler:
            frappe.get_attr(yontem)(**girdiler)

    def tearDown(self):
        self._sira_yamasi.stop()
        super().tearDown()
        # Frappe `Google Settings` kaydını önbellekte tutar. Geri alınan ayar önbellekte kalmamalı.
        frappe.clear_document_cache("Google Settings", "Google Settings")

    def uygulama_kur(self, tur: str, **alanlar) -> str:
        """Yöneticinin açtığı `Connected App` kaydını kurar ve ayarlara bağlar. Gizli anahtar rastgeledir."""
        frappe.set_user("Administrator")
        kayit = frappe.get_doc(
            {
                "doctype": "Connected App",
                "provider_name": baglanti.TURLER[tur]["ad"],
                "client_id": f"istemci-{tur}",
                "client_secret": frappe.generate_hash(length=24),
                "authorization_uri": YETKI_ADRESI,
                "token_uri": "https://saglayici.ornek.test/belirtec",
                "scopes": [{"scope": "ornek.okuma"}],
                **alanlar,
            }
        ).insert()
        # Bağlantı projenin ayar kaydında yazar. Örnek kullanıcılar `istoc` projesindedir.
        frappe.db.set_value(baglanti.AYAR_TABLOSU, PROJE, baglanti.TURLER[tur]["alan"], kayit.name)
        self.uygulamalar[tur] = kayit.name
        self.ol(ORTAK)
        return kayit.name

    def google_ayarini_kur(self):
        frappe.set_user("Administrator")
        ayar = frappe.get_single("Google Settings")
        ayar.enable = 1
        ayar.client_id = "istemci-google-takvim"
        ayar.client_secret = frappe.generate_hash(length=24)
        ayar.save()
        frappe.clear_document_cache("Google Settings", "Google Settings")
        self.ol(ORTAK)

    def izin_ver(self, tur: str, kullanici: str = ORTAK):
        """Sağlayıcıdan dönüşü taklit eder: Frappe belirteci `Token Cache` kaydına yazar."""
        self.baslat(tur, kullanici)
        frappe.set_user("Administrator")
        onbellek = frappe.get_doc("Token Cache", f"{self.uygulamalar[tur]}-{kullanici}")
        with patch.object(frappe.db, "commit", lambda: None):
            onbellek.update_data(
                {
                    "access_token": frappe.generate_hash(length=32),
                    "refresh_token": frappe.generate_hash(length=32),
                    "expires_in": 3600,
                    "token_type": "Bearer",
                }
            )
        self.ol(ORTAK)

    def baglam(self, kullanici: str):
        self.ol(kullanici)
        return self.b

    def durum(self, tur: str, kullanici: str = ORTAK) -> dict:
        return next(s for s in baglanti.durumlar(self.baglam(kullanici))["baglantilar"] if s["tur"] == tur)

    def baslat(self, tur: str, kullanici: str = ORTAK) -> dict:
        # Frappe yetki adresini kurarken işlemi kendisi kesinleştirir. Testte kesinleştirme kapatılır.
        with patch.object(frappe.db, "commit", lambda: None):
            return baglanti.baslat(self.baglam(kullanici), tur)

    def gorev_ekle(self, kod: str = "ADY-0007") -> dict:
        self.ol(ORTAK)
        return kayitlar.gorev_ekle(self.b, {"kayit_turu": "aday", "kayit_kodu": kod, "alanlar": GOREV_ALANLARI})

    def randevu_ekle(self) -> str:
        """Saati olan görev. Durum seçimi kurulum ve demo randevusunu böyle açar."""
        from sales_partner_core.crm import aday_durumu

        self.ol(ORTAK)
        aday = frappe.db.get_value("CRM Lead", {"sp_kod": "ADY-0007"})
        aday_durumu._gorev_ac({"_ad": aday}, "Kurulum görüşmesini yapın. Saat 14:30.", "2026-11-20", "14:30", grup="tanisma")
        return frappe.db.get_value("CRM Task", {"reference_docname": aday, "sp_durum_gorevi": 1})

    def adayi_devret(self, kullanici: str = LIDER):
        """Yönetici adayı başka temsilciye verir."""
        frappe.set_user("Administrator")
        aday = frappe.get_doc("CRM Lead", {"sp_kod": "ADY-0007"})
        aday.lead_owner = kullanici
        aday.save()


class TestDurumVeBaslatma(BaglantiTesti):
    def test_yonetici_kurmadiysa_durum_bunu_soyler_ve_baslatma_hata_doner(self):
        self.assertEqual(
            baglanti.durumlar(self.b),
            {
                "baglantilar": [
                    {
                        "tur": tur,
                        "ad": t["ad"],
                        "is": t["is"],
                        "durum": "kurulmadi",
                        "cumle": "Yöneticiniz bu bağlantıyı henüz kurmadı.",
                        "adres": None,
                        "son_esitleme": None,
                        "esitleme_cumlesi": None,
                    }
                    for tur, t in baglanti.TURLER.items()
                ],
                "cumle": "Henüz bağlı hesabınız yok.",
                "kurulum": [],
            },
        )
        self.assertEqual(list(baglanti.TURLER), ["gmail", "outlook", "google-takvim", "microsoft-takvim", "google-kisiler", "microsoft-kisiler"])
        for tur in baglanti.TURLER:
            hata = self.hata(409, baglanti.baslat, tur)
            self.assertEqual([hata.kod, hata.mesaj], ["baglanti-kurulmadi", "Yöneticiniz bu bağlantıyı henüz kurmadı."])
        self.assertEqual(self.hata(404, baglanti.baslat, "olmayan").kod, "kayit-yok")

    def test_eksik_kurulan_istemci_kurulmamis_sayilir(self):
        self.uygulama_kur("gmail", client_secret=None)
        self.assertEqual(self.durum("gmail")["durum"], "kurulmadi")
        self.uygulama_kur("outlook", authorization_uri=None)
        self.assertEqual(self.durum("outlook")["durum"], "kurulmadi")
        # Google Takvim için Frappe'nin Google ayarı da açık olmalıdır. Hazır eşitleme o ayarı kullanır.
        self.uygulama_kur("google-takvim")
        self.assertEqual(self.durum("google-takvim")["durum"], "kurulmadi")
        self.google_ayarini_kur()
        self.assertEqual(self.durum("google-takvim")["durum"], "bagli-degil")

    def test_baslatma_frappe_nin_kurdugu_yetki_adresini_doner(self):
        ad = self.uygulama_kur("gmail")
        self.assertEqual([self.durum("gmail")[a] for a in ("durum", "cumle")], ["bagli-degil", "Gmail hesabınız bağlı değil."])
        yanit = self.baslat("gmail")
        self.assertEqual(yanit["tur"], "gmail")
        self.assertTrue(yanit["adres"].startswith(f"{YETKI_ADRESI}?"), yanit["adres"])
        self.assertIn("client_id=istemci-gmail", yanit["adres"])
        self.assertIn("response_type=code", yanit["adres"])
        # Frappe durum değerini kullanıcının `Token Cache` kaydına yazar. Dönüş ucu bu değeri doğrular.
        durum_degeri = frappe.db.get_value("Token Cache", f"{ad}-{ORTAK}", "state")
        self.assertTrue(durum_degeri)
        self.assertIn(f"state={durum_degeri}", yanit["adres"])
        # İzin verilmeden bağlantı bağlı sayılmaz.
        self.assertEqual(self.durum("gmail")["durum"], "bagli-degil")
        # Gizli anahtar adreste ve yanıtta yoktur.
        gizli = frappe.get_doc("Connected App", ad).get_password("client_secret")
        self.assertNotIn(gizli, json.dumps(yanit))


class TestKisiKurulumu(BaglantiTesti):
    """Kişi bağlantısı takvimin istemcisini kullanır. Yönetici gizli anahtarı ikinci kez girmez."""

    def test_sistem_yoneticisi_kisi_baglantisini_takvimin_ayariyla_kurar(self):
        takvim = frappe.get_doc("Connected App", self.uygulama_kur("microsoft-takvim", userinfo_uri="https://saglayici.ornek.test/ben"))
        b = self.sahip()
        onceki = next(k for k in baglanti.durumlar(b)["kurulum"] if k["tur"] == "microsoft-kisiler")
        self.assertEqual([onceki["kuruldu"], onceki["takvimle_kurulur"], onceki["donus_adresi"]], [False, True, None])
        yanit = baglanti.kisi_baglantisini_kur(b, "microsoft-kisiler")
        satir = next(k for k in yanit["kurulum"] if k["tur"] == "microsoft-kisiler")
        self.assertEqual([satir["kuruldu"], satir["takvimle_kurulur"]], [True, False])
        self.assertTrue(satir["donus_adresi"].endswith(f"connected_app.callback/crm-microsoft-kisiler-{PROJE}"), satir["donus_adresi"])
        kisi = frappe.get_doc("Connected App", f"crm-microsoft-kisiler-{PROJE}")
        self.assertEqual([kisi.client_id, kisi.token_uri, kisi.userinfo_uri], [takvim.client_id, takvim.token_uri, takvim.userinfo_uri])
        self.assertEqual(kisi.get_password("client_secret"), takvim.get_password("client_secret"))
        self.assertEqual([s.scope for s in kisi.scopes], ["offline_access", "User.Read", "Contacts.ReadWrite"])
        # Takvimin kaydı ve izinleri değişmez.
        self.assertEqual([s.scope for s in frappe.get_doc("Connected App", takvim.name).scopes], ["ornek.okuma"])
        # Gizli anahtar yanıtta ve denetim kaydında yoktur.
        gizli = takvim.get_password("client_secret")
        self.assertNotIn(gizli, json.dumps(yanit))
        self.assertNotIn(gizli, json.dumps(frappe.get_all("SP CRM Denetim", fields=["*"], limit=5), default=str))
        # İkinci basış yeni kayıt açmaz.
        baglanti.kisi_baglantisini_kur(b, "microsoft-kisiler")
        self.assertEqual(frappe.db.count("Connected App", {"client_id": takvim.client_id}), 2)

    def test_sistem_yoneticisi_olmayan_kuramaz_ve_adresi_gormez(self):
        self.uygulama_kur("microsoft-takvim")
        self.ol(ORTAK)
        self.assertEqual(self.hata(403, baglanti.kisi_baglantisini_kur, "microsoft-kisiler").kod, "yetki-yok")
        self.assertEqual(self.sahip_hatasi(403, "microsoft-kisiler", yonetici=False).kod, "yetki-yok")
        satirlar = baglanti.durumlar(self.b)["kurulum"]
        self.assertFalse(any(s["takvimle_kurulur"] or s["donus_adresi"] for s in satirlar))
        self.assertFalse(frappe.db.exists("Connected App", f"crm-microsoft-kisiler-{PROJE}"))

    def test_kurulum_takvim_yoksa_ve_kisi_turu_degilse_baslamaz(self):
        self.assertEqual(self.sahip_hatasi(409, "google-kisiler").mesaj, "Önce Google Takvim bağlantısını kurun.")
        self.assertEqual(self.sahip_hatasi(404, "gmail").kod, "kayit-yok")

    def sahip(self, yonetici: bool = True):
        """İşletme sahibi. `yonetici` ise ona gerçek `System Manager` rolü verilir. Yetki denetimi taklit edilmez."""
        if yonetici:
            self.sistem_yoneticisi_yap(True)
            # Frappe testleri sınıf bitince geri alır. Rol sonraki teste kalmasın.
            self.addCleanup(self.sistem_yoneticisi_yap, False)
        self.ol(SAHIP)
        return self.b

    def sistem_yoneticisi_yap(self, olsun: bool):
        frappe.set_user("Administrator")
        kullanici = frappe.get_doc("User", SAHIP)
        (kullanici.add_roles if olsun else kullanici.remove_roles)("System Manager")

    def sahip_hatasi(self, durum: int, tur: str, yonetici: bool = True):
        self.sahip(yonetici)
        return self.hata(durum, baglanti.kisi_baglantisini_kur, tur)


class TestDonusAdresi(BaglantiTesti):
    """Sağlayıcı kullanıcıyı oturumunun açık olduğu adrese geri gönderir."""

    def setUp(self):
        super().setUp()
        self.onceki = frappe.conf.get("sp_on_yuz_adresi")
        self.ad = self.uygulama_kur("microsoft-takvim")
        self.anahtarlar = []

    def tearDown(self):
        frappe.conf.sp_on_yuz_adresi = self.onceki
        for anahtar in self.anahtarlar:
            frappe.cache().delete_value(anahtar)
        super().tearDown()

    def ekranlar(self, adres: str, backende_ulasiyor: bool):
        frappe.conf.sp_on_yuz_adresi = {PROJE: f"{adres}/panel"}
        self.anahtarlar.append(f"sp_backend_adresi:{adres}")
        frappe.cache().set_value(self.anahtarlar[-1], int(backende_ulasiyor))

    def baglat(self, yol="/panel/hesap/baglantilar"):
        with patch.object(frappe.db, "commit", lambda: None):
            adres = baglanti.baslat(self.baglam(ORTAK), "microsoft-takvim", {"donus_yolu": yol})["adres"]
        donus = parse_qs(urlsplit(adres).query)["redirect_uri"][0]
        self.assertEqual(frappe.db.get_value("Connected App", self.ad, "redirect_uri"), donus)
        return donus, frappe.db.get_value("Token Cache", f"{self.ad}-{ORTAK}", "success_uri")

    def test_pazaryerinde_donus_projenin_alan_adina_gelir(self):
        self.ekranlar("https://pazar.ornek.test", True)
        self.assertEqual(self.baglat(), (f"https://pazar.ornek.test{baglanti.DONUS_UCU}{self.ad}", "/panel/hesap/baglantilar"))

    def test_ekranlar_ayri_adresteyse_donus_backende_sonra_ekrana_gelir(self):
        self.ekranlar("https://ekran.ornek.test", False)
        kendi = "{0.scheme}://{0.netloc}".format(urlsplit(frappe.utils.get_url()))
        self.assertEqual(self.baglat(), (f"{kendi}{baglanti.DONUS_UCU}{self.ad}", "https://ekran.ornek.test/panel/hesap/baglantilar"))

    def test_yonetici_ayari_kaydedince_dogru_adresi_gorur(self):
        self.ekranlar("https://pazar.ornek.test", True)
        frappe.set_user("Administrator")
        frappe.get_doc(baglanti.AYAR_TABLOSU, PROJE).save()
        self.assertEqual(frappe.db.get_value("Connected App", self.ad, "redirect_uri"), f"https://pazar.ornek.test{baglanti.DONUS_UCU}{self.ad}")


class TestPostaKutusu(BaglantiTesti):
    def test_izin_verilince_kullanicinin_posta_kutusu_frappe_hesabi_olarak_kurulur(self):
        ad = self.uygulama_kur("gmail")
        self.izin_ver("gmail")
        self.assertEqual(
            [self.durum("gmail")[a] for a in ("durum", "cumle", "adres")], ["bagli", "Gmail hesabınız bağlı.", ORTAK]
        )
        # İlk eşitleme belirteç kaydı kesinleşince arka planda yapılır.
        self.assertIn(("sales_partner_core.crm.baglanti.baglantiyi_esitle", {"tur": "gmail", "kullanici": ORTAK}), self.sira)
        hesap = frappe.get_doc("Email Account", {"connected_app": ad, "connected_user": ORTAK})
        self.assertEqual(
            [hesap.email_id, hesap.service, hesap.auth_method, hesap.enable_incoming, hesap.use_imap, hesap.email_server, hesap.enable_outgoing],
            [ORTAK, "GMail", "OAuth", 1, 1, "imap.gmail.com", 0],
        )
        self.assertEqual([f.folder_name for f in hesap.imap_folder], ["INBOX"])
        # Frappe hesabın belirtecini kullanıcının `Token Cache` kaydından okur.
        self.assertEqual(hesap.get_oauth_token().name, f"{ad}-{ORTAK}")
        # İkinci izin ikinci hesabı açmaz.
        self.izin_ver("gmail")
        self.assertEqual(frappe.db.count("Email Account", {"connected_app": ad, "connected_user": ORTAK}), 1)

    def test_outlook_kendi_sunucusuyla_kurulur_ve_hesabin_adresi_saglayicidan_okunur(self):
        ad = self.uygulama_kur("outlook", userinfo_uri="https://saglayici.ornek.test/ben")
        yanit = MagicMock(ok=True)
        yanit.json.return_value = {"mail": "seda@firma.ornek.test"}
        with patch.object(baglanti.requests, "get", return_value=yanit) as istek:
            self.izin_ver("outlook")
        self.assertEqual(istek.call_args.args[0], "https://saglayici.ornek.test/ben")
        self.assertEqual(istek.call_args.kwargs["timeout"], baglanti.DIS_ISTEK_SURESI)
        hesap = frappe.get_doc("Email Account", {"connected_app": ad, "connected_user": ORTAK})
        self.assertEqual([hesap.email_id, hesap.service, hesap.email_server], ["seda@firma.ornek.test", "Outlook.com", "outlook.office365.com"])

    def test_baglanti_kullaniciya_ozeldir_ve_kaldirilinca_belirtec_silinir(self):
        ad = self.uygulama_kur("gmail")
        self.izin_ver("gmail")
        # Başka kullanıcı bağlı görünmez.
        self.assertEqual(self.durum("gmail", LIDER)["durum"], "bagli-degil")
        # Başka kullanıcının kaldırma isteği bu kullanıcının bağlantısına dokunmaz.
        baglanti.kaldir(self.baglam(LIDER), "gmail")
        self.assertEqual(self.durum("gmail")["durum"], "bagli")
        sonuc = baglanti.kaldir(self.baglam(ORTAK), "gmail")
        self.assertEqual([sonuc["durum"], sonuc["cumle"]], ["bagli-degil", "Gmail hesabınız bağlı değil."])
        self.assertFalse(frappe.db.exists("Token Cache", f"{ad}-{ORTAK}"))
        self.assertEqual(frappe.db.get_value("Email Account", {"connected_app": ad, "connected_user": ORTAK}, "enable_incoming"), 0)

    def test_bagli_kutuya_gelen_eposta_kutunun_sahibinin_kaydina_yazilir(self):
        from sales_partner_core.crm import bildirim, gelen_eposta

        ad = self.uygulama_kur("gmail")
        self.izin_ver("gmail")
        hesap = frappe.db.get_value("Email Account", {"connected_app": ad, "connected_user": ORTAK}, "name")
        frappe.set_user("Administrator")
        # Alıcı adresi bir kullanıcının adresi değildir. E-postanın kullanıcısı posta kutusundan bulunur.
        frappe.get_doc(
            {
                "doctype": "Communication",
                "communication_type": "Communication",
                "communication_medium": "Email",
                "sent_or_received": "Received",
                "subject": "Ynt: Katalog",
                "content": "Merhaba",
                "sender": "aday02@ornek.test",
                "recipients": "baska-bir-adres@ornek.test",
                "email_account": hesap,
            }
        ).insert(ignore_permissions=True)
        self.ol(ORTAK)
        liste = bildirim.bildirim_listesi(self.b)["okunmamis"]
        self.assertEqual(
            [(s["cumle"], s["kayit_kodu"]) for s in liste if s["tur"] == gelen_eposta.BILDIRIM_TURU],
            [("Mehmet Öztürk adlı müşteri e-postanızı yanıtladı.", "ADY-0002")],
        )

    def test_baska_hesabin_adresi_devralinmaz(self):
        # Kullanıcının adresi sitenin gönderim hesabında kayıtlı olsun. O hesaba dokunulmaz.
        frappe.set_user("Administrator")
        frappe.db.set_value("Email Account", "Mailgun", "email_id", ORTAK)
        once = frappe.db.get_value("Email Account", "Mailgun", ["auth_method", "enable_outgoing", "connected_user"])
        self.uygulama_kur("gmail")
        hata_kayitlari = frappe.db.count("Error Log")
        self.izin_ver("gmail")
        self.assertEqual(frappe.db.get_value("Email Account", "Mailgun", ["auth_method", "enable_outgoing", "connected_user"]), once)
        self.assertEqual(frappe.db.count("Email Account", {"connected_user": ORTAK}), 0)
        self.assertEqual(frappe.db.count("Error Log"), hata_kayitlari + 1)

    def test_belirtec_yenilenince_kurulum_yeniden_calismaz(self):
        self.uygulama_kur("gmail")
        self.izin_ver("gmail")
        with patch.object(baglanti, "posta_hesabini_kur") as kurulum:
            frappe.set_user("Administrator")
            onbellek = frappe.get_doc("Token Cache", f"{self.uygulamalar['gmail']}-{ORTAK}")
            with patch.object(frappe.db, "commit", lambda: None):
                onbellek.update_data({"access_token": frappe.generate_hash(length=32), "expires_in": 3600, "token_type": "Bearer"})
        self.assertFalse(kurulum.called)

    def test_kurulum_hata_verirse_belirtec_yine_kaydedilir(self):
        self.uygulama_kur("gmail")
        hata_kayitlari = frappe.db.count("Error Log")
        with patch.object(baglanti, "posta_hesabini_kur", side_effect=RuntimeError("deneme hatası")):
            self.izin_ver("gmail")
        self.assertEqual(self.durum("gmail")["durum"], "bagli")
        self.assertEqual(frappe.db.count("Error Log"), hata_kayitlari + 1)


class TestGoogleTakvim(BaglantiTesti):
    def setUp(self):
        super().setUp()
        self.uygulama_kur("google-takvim")
        self.google_ayarini_kur()
        self.izin_ver("google-takvim")
        self.takvim = frappe.db.get_value("Google Calendar", {"user": ORTAK}, "name")
        frappe.db.set_value("Google Calendar", self.takvim, "google_calendar_id", "ornek-takvim")
        self.sira.clear()

    def google(self):
        """Google'ın takvim servisinin taklidi. Frappe'nin `Event` kancası bu nesneyi çağırır."""
        servis = MagicMock()
        servis.events.return_value.insert.return_value.execute.return_value = {"id": "google-etkinlik-1"}
        servis.events.return_value.get.return_value.execute.return_value = {"id": "google-etkinlik-1", "status": "confirmed"}
        servis.events.return_value.update.return_value.execute.return_value = {"id": "google-etkinlik-1"}
        return servis

    def hesap(self):
        return frappe.get_doc("Google Calendar", self.takvim)

    def test_izin_verilince_frappe_nin_google_takvim_kaydi_kurulur(self):
        kayit = self.hesap()
        self.assertEqual([kayit.user, kayit.enable, kayit.pull_from_google_calendar, kayit.push_to_google_calendar], [ORTAK, 1, 1, 1])
        # Hazır eşitleme yenileme belirtecini bu kaydın şifreli alanından okur.
        onbellek = frappe.get_doc("Token Cache", f"{self.uygulamalar['google-takvim']}-{ORTAK}")
        self.assertEqual(kayit.get_password("refresh_token"), onbellek.get_password("refresh_token"))
        self.assertEqual(self.durum("google-takvim")["durum"], "bagli")

    def test_gunu_olan_gorev_takvime_yazilir(self):
        servis = self.google()
        with patch(GOOGLE, side_effect=lambda ad: (servis, self.hesap())):
            gorev = self.gorev_ekle()
        ad = frappe.db.get_value("CRM Task", {"sp_kod": gorev["kod"]}, "name")
        etkinlik = frappe.get_doc("Event", {"reference_doctype": "CRM Task", "reference_docname": ad})
        self.assertEqual(
            [etkinlik.subject, str(etkinlik.starts_on), etkinlik.all_day, etkinlik.owner, etkinlik.event_type, etkinlik.google_calendar],
            ["Kataloğu gönderin.", "2026-11-20 00:00:00", 1, ORTAK, "Private", self.takvim],
        )
        # Google'a yazan Frappe'nin hazır kancasıdır. İstek tek etkinlik taşır.
        ekleme = servis.events.return_value.insert.call_args.kwargs
        self.assertEqual([ekleme["calendarId"], ekleme["body"]["summary"]], ["ornek-takvim", "Kataloğu gönderin."])
        self.assertEqual(ekleme["body"]["start"]["date"], "2026-11-20")
        self.assertEqual(frappe.db.get_value("Event", etkinlik.name, "google_calendar_event_id"), "google-etkinlik-1")
        self.assertEqual(frappe.db.count("Event", {"reference_doctype": "CRM Task", "reference_docname": ad}), 1)

    def test_saati_olan_randevu_takvimde_o_saatte_durur(self):
        servis = self.google()
        with patch(GOOGLE, side_effect=lambda ad: (servis, self.hesap())):
            ad = self.randevu_ekle()
        etkinlik = frappe.get_doc("Event", {"reference_doctype": "CRM Task", "reference_docname": ad})
        # Takvim saati kendisi gösterir. Başlıkta saat olsaydı randevu taşınınca eski saat kalırdı.
        self.assertEqual(etkinlik.subject, "Kurulum görüşmesini yapın.")
        self.assertEqual([str(etkinlik.starts_on), str(etkinlik.ends_on), etkinlik.all_day], ["2026-11-20 14:30:00", "2026-11-20 15:00:00", 0])
        self.assertEqual(servis.events.return_value.insert.call_args.kwargs["body"]["start"]["dateTime"], "2026-11-20T14:30:00")

    def test_googledan_geri_gelen_eski_saat_yeni_saati_ezmez(self):
        """Google, CRM'in yazdığı etkinliği de geri gönderir. O sırada görev CRM'de değişmiş olabilir."""
        from frappe.integrations.doctype.google_calendar.google_calendar import update_event_in_calendar

        with patch(GOOGLE, side_effect=lambda ad: (self.google(), self.hesap())):
            ad = self.randevu_ekle()
            frappe.db.set_value("CRM Task", ad, "due_date", "2026-11-20 16:00:00")
            frappe.set_user("Administrator")
            zaman = {a: {"dateTime": f"2026-11-20T{s}:00+03:00", "timeZone": "Europe/Istanbul"} for a, s in (("start", "14:30"), ("end", "15:00"))}
            update_event_in_calendar(self.hesap(), {"id": "google-etkinlik-1", "summary": "Kurulum görüşmesini yapın.", **zaman})
        self.assertEqual(str(frappe.db.get_value("CRM Task", ad, "due_date")), "2026-11-20 16:00:00")

    def test_degismeyen_gorev_google_a_yeniden_yazilmaz(self):
        """Kişi saati Google'da yeni değiştirmiş olabilir. Boş bir yazma o saati geri alırdı."""
        servis = self.google()
        with patch(GOOGLE, side_effect=lambda ad: (servis, self.hesap())):
            ad = self.randevu_ekle()
            # Örnek verinin öteki görevleri takvime burada ilk kez girer.
            baglanti.acik_gorevleri_takvime_yaz(ORTAK, "google-takvim")
            servis.reset_mock()
            baglanti.gorevi_esitle(ad)
            baglanti.acik_gorevleri_takvime_yaz(ORTAK, "google-takvim")
        self.assertEqual(servis.events.return_value.update.call_count, 0)
        self.assertEqual(servis.events.return_value.insert.call_count, 0)

    def test_oteki_takvimin_esitlemesi_google_a_yazmaz(self):
        servis = self.google()
        with patch(GOOGLE, side_effect=lambda ad: (servis, self.hesap())):
            ad = self.randevu_ekle()
            frappe.db.set_value("CRM Task", ad, "due_date", "2026-11-20 16:00:00")
            servis.reset_mock()
            baglanti.acik_gorevleri_takvime_yaz(ORTAK, "microsoft-takvim")
        self.assertEqual(servis.events.return_value.update.call_count, 0)

    def test_baslik_degisince_googledaki_yeni_saat_korunur(self):
        """CRM'in henüz okumadığı saat, başlık yazılmadan önce okunur."""
        servis = self.google()
        with patch(GOOGLE, side_effect=lambda ad: (servis, self.hesap())):
            ad = self.randevu_ekle()
            servis.events.return_value.list.return_value.execute.return_value = {
                "items": [
                    {
                        "id": "google-etkinlik-1",
                        "status": "confirmed",
                        "summary": "Kurulum görüşmesini yapın.",
                        "start": {"dateTime": "2026-11-20T17:00:00+03:00", "timeZone": "Europe/Istanbul"},
                        "end": {"dateTime": "2026-11-20T18:00:00+03:00", "timeZone": "Europe/Istanbul"},
                    }
                ]
            }
            frappe.set_user("Administrator")
            gorev = frappe.get_doc("CRM Task", ad)
            gorev.title = "Demo görüşmesini yapın. Saat 14:30."
            gorev.save()
        gorev = frappe.get_doc("CRM Task", ad)
        self.assertEqual([gorev.title, str(gorev.due_date)], ["Demo görüşmesini yapın. Saat 17:00.", "2026-11-20 17:00:00"])
        etkinlik = frappe.get_doc("Event", {"reference_doctype": "CRM Task", "reference_docname": ad})
        # Kişinin Google'da uzattığı süre de korunur.
        self.assertEqual(
            [etkinlik.subject, str(etkinlik.starts_on), str(etkinlik.ends_on)],
            ["Demo görüşmesini yapın.", "2026-11-20 17:00:00", "2026-11-20 18:00:00"],
        )

    def test_google_takvimi_yoksa_once_takvim_acilir(self):
        """Bağlantıdan hemen sonra açılan görev kimliksiz takvime yazılmaya çalışılmaz."""
        frappe.db.set_value("Google Calendar", self.takvim, "google_calendar_id", None)
        servis = self.google()
        acilan = []

        def ac(ad):
            if not frappe.db.get_value("Google Calendar", ad, "google_calendar_id"):
                acilan.append(ad)
                frappe.db.set_value("Google Calendar", ad, "google_calendar_id", "yeni-takvim")
            return servis, self.hesap()

        with patch(GOOGLE, side_effect=ac):
            self.gorev_ekle()
        self.assertEqual(acilan, [self.takvim])
        self.assertEqual(servis.events.return_value.insert.call_args.kwargs["calendarId"], "yeni-takvim")

    def test_takvimin_adi_projeyi_soyler(self):
        proje = frappe.db.get_value("SP Proje", PROJE, "ad")
        self.assertEqual(self.hesap().calendar_name, f"{proje} CRM ({ORTAK})")

    def test_devredilen_adayin_randevusu_eski_takvimden_cikar(self):
        with patch(GOOGLE, side_effect=lambda ad: (self.google(), self.hesap())):
            ad = self.randevu_ekle()
            self.adayi_devret()
        self.assertFalse(frappe.db.exists("Event", {"reference_doctype": "CRM Task", "reference_docname": ad}))
        self.assertEqual(frappe.db.get_value("CRM Task", ad, "status"), "Todo")

    def test_silinen_gorevin_etkinligi_takvimden_de_silinir(self):
        """Etkinlik görevi gösterir. Frappe bağlı kaydı silmez, bu yüzden bağ silme anında kesilmelidir."""
        servis = self.google()
        with patch(GOOGLE, side_effect=lambda ad: (servis, self.hesap())):
            ad = self.randevu_ekle()
            etkinlik = frappe.db.get_value("Event", {"reference_doctype": "CRM Task", "reference_docname": ad}, "name")
            self.gorevi_sil(ad)
        self.assertFalse(frappe.db.exists("CRM Task", ad))
        self.assertFalse(frappe.db.exists("Event", etkinlik))
        # Frappe Google'daki etkinliği "iptal" durumuyla kaldırır.
        self.assertEqual(servis.events.return_value.update.call_args.kwargs["body"]["status"], "cancelled")

    def test_hesabini_kaldiran_temsilcinin_randevusu_devredilir(self):
        """Google'a ulaşılamasa da sitedeki etkinlik silinir. Burada Frappe'nin takvim işlevi taklit edilmez."""
        with patch(GOOGLE, side_effect=lambda ad: (self.google(), self.hesap())):
            ad = self.randevu_ekle()
        baglanti.kaldir(self.baglam(ORTAK), "google-takvim")
        self.adayi_devret()
        self.assertFalse(frappe.db.exists("Event", {"reference_doctype": "CRM Task", "reference_docname": ad}))

    def test_goreve_elle_baglanan_etkinlik_korunur(self):
        elle = {"doctype": "Event", "subject": "Ekip toplantısı", "starts_on": "2026-11-20 09:00:00", "event_type": "Private"}
        with patch(GOOGLE, side_effect=lambda ad: (self.google(), self.hesap())):
            ad = self.randevu_ekle()
            frappe.set_user("Administrator")
            etkinlik = frappe.get_doc({**elle, "reference_doctype": "CRM Task", "reference_docname": ad}).insert()
            gorev = frappe.get_doc("CRM Task", ad)
            gorev.status = "Canceled"
            gorev.save()
        self.assertEqual(frappe.get_all("Event", {"reference_docname": ad}, pluck="name"), [etkinlik.name])
        self.assertEqual(frappe.db.get_value("Event", etkinlik.name, "subject"), "Ekip toplantısı")

    def test_baska_google_hesabi_baglaninca_takvim_yeniden_acilir(self):
        with patch(GOOGLE, side_effect=lambda ad: (self.google(), self.hesap())):
            ad = self.randevu_ekle()
        frappe.db.set_value("Google Calendar", self.takvim, "next_sync_token", "eski-isaret")

        def yok(_):
            try:
                raise type("HttpError", (Exception,), {"resp": MagicMock(status=404)})()
            except Exception:
                frappe.throw("Could not find Calendar")

        with patch(GOOGLE, side_effect=RuntimeError("Google yanıt vermedi")):
            self.izin_ver("google-takvim")
        self.assertEqual(self.hesap().google_calendar_id, "ornek-takvim")
        with patch(GOOGLE, side_effect=yok):
            self.izin_ver("google-takvim")
        self.assertEqual([self.hesap().google_calendar_id, self.hesap().next_sync_token], [None, None])
        self.assertIsNone(frappe.db.get_value("Event", {"reference_docname": ad}, "google_calendar_event_id"))
        self.assertEqual(frappe.db.get_value("CRM Task", ad, "status"), "Todo")

    def test_takvimde_saati_degisen_randevu_goreve_doner(self):
        servis = self.google()
        with patch(GOOGLE, side_effect=lambda ad: (servis, self.hesap())):
            ad = self.randevu_ekle()
            etkinlik = frappe.get_doc("Event", {"reference_doctype": "CRM Task", "reference_docname": ad})
            frappe.set_user("Administrator")
            etkinlik.update({"starts_on": "2026-11-21 16:00:00", "ends_on": "2026-11-21 16:30:00"})
            etkinlik.save(ignore_permissions=True)
            kayit = frappe.db.get_value("CRM Task", ad, ["title", "due_date"], as_dict=True)
            self.assertEqual([kayit.title, str(kayit.due_date)], ["Kurulum görüşmesini yapın. Saat 16:00.", "2026-11-21 16:00:00"])
            # Kullanıcı takvimde randevuyu bütün güne çevirirse başlıkta eski saat kalmaz.
            etkinlik.update({"all_day": 1, "starts_on": "2026-11-21 00:00:00"})
            etkinlik.save(ignore_permissions=True)
        kayit = frappe.db.get_value("CRM Task", ad, ["title", "due_date"], as_dict=True)
        self.assertEqual([kayit.title, str(kayit.due_date)], ["Kurulum görüşmesini yapın.", "2026-11-21 00:00:00"])

    def test_takvimde_degisen_etkinlik_goreve_doner(self):
        from frappe.integrations.doctype.google_calendar.google_calendar import update_event_in_calendar

        servis = self.google()
        with patch(GOOGLE, side_effect=lambda ad: (servis, self.hesap())):
            gorev = self.gorev_ekle()
            # Frappe'nin hazır eşitlemesi Google'daki değişikliği bu işlevle `Event` kaydına yazar.
            frappe.set_user("Administrator")
            update_event_in_calendar(
                self.hesap(),
                {"id": "google-etkinlik-1", "summary": "Kataloğu ve fiyatı gönderin.", "start": {"date": "2026-11-25"}, "end": {"date": "2026-11-26"}},
            )
        gorev_kaydi = frappe.db.get_value("CRM Task", {"sp_kod": gorev["kod"]}, ["title", "due_date"], as_dict=True)
        self.assertEqual([gorev_kaydi.title, str(gorev_kaydi.due_date)[:10]], ["Kataloğu ve fiyatı gönderin.", "2026-11-25"])
        self.ol(ORTAK)
        satir = next(g for g in kayitlar.gorev_listesi(self.b, None)["gorevler"] if g["kod"] == gorev["kod"])
        self.assertEqual([satir["baslik"], satir["bitis_tarihi"]], ["Kataloğu ve fiyatı gönderin.", "2026-11-25"])

    def test_takvim_istegi_gorev_kaydi_kesinlesince_arka_planda_yapilir(self):
        servis = self.google()
        with patch(GOOGLE, side_effect=lambda ad: (servis, self.hesap())):
            gorev = self.gorev_ekle()
        ad = frappe.db.get_value("CRM Task", {"sp_kod": gorev["kod"]}, "name")
        self.assertEqual(self.sira, [("sales_partner_core.crm.baglanti.gorevi_esitle", {"gorev": ad})])

    def google_da_sil(self, kimlik="google-etkinlik-1"):
        """Frappe'nin hazır eşitlemesini, Google'da silinen bir etkinlikle çalıştırır."""
        from frappe.integrations.doctype.google_calendar.google_calendar import sync_events_from_google_calendar

        servis = self.google()
        servis.events.return_value.list.return_value.execute.return_value = {
            "items": [{"id": kimlik, "status": "cancelled"}],
            "nextSyncToken": "isaret",
        }
        frappe.set_user("Administrator")
        with patch(GOOGLE, side_effect=lambda ad: (servis, self.hesap())):
            sync_events_from_google_calendar(self.takvim)

    def test_googledan_silinen_randevu_iptal_olur_ve_temsilci_haber_alir(self):
        with patch(GOOGLE, side_effect=lambda ad: (self.google(), self.hesap())):
            ad = self.randevu_ekle()
        self.google_da_sil()
        self.assertEqual(frappe.db.get_value("CRM Task", ad, "status"), "Canceled")
        cumle = frappe.db.get_value("SP CRM Bildirim", {"alici": ORTAK, "kayit_kodu": "ADY-0007", "cumle": ("like", "%iptal edildi%")}, "cumle")
        self.assertIn("20 Kasım 2026 Cuma günü saat 14:30 randevusu iptal edildi. Kaydın durumunu değiştirin.", cumle)

    def test_googledan_silinen_saatsiz_gorev_crmde_kalir(self):
        with patch(GOOGLE, side_effect=lambda ad: (self.google(), self.hesap())):
            gorev = self.gorev_ekle()
        self.google_da_sil()
        self.assertEqual(frappe.db.get_value("CRM Task", {"sp_kod": gorev["kod"]}, "status"), "Todo")

    def test_baskasinin_actigi_etkinlik_gorevi_degistiremez(self):
        servis = self.google()
        with patch(GOOGLE, side_effect=lambda ad: (servis, self.hesap())):
            gorev = self.gorev_ekle()
            ad = frappe.db.get_value("CRM Task", {"sp_kod": gorev["kod"]}, "name")
            # Başka bir kullanıcı aynı göreve bağlı bir etkinlik açar. Etkinlik onun kendi kaydıdır.
            frappe.set_user("Administrator")
            sahte = frappe.get_doc(
                {
                    "doctype": "Event",
                    "subject": "Sızma denemesi",
                    "starts_on": "2026-12-31 00:00:00",
                    "event_type": "Private",
                    "reference_doctype": "CRM Task",
                    "reference_docname": ad,
                }
            ).insert(ignore_permissions=True)
            sahte.db_set("owner", LIDER, update_modified=False)
            sahte.subject = "Sızma denemesi 2"
            sahte.save(ignore_permissions=True)
            # Etkinlik temsilcinin takvimini gösterse de sahibi temsilci değilse görev değişmez.
            sahte.update({"sync_with_google_calendar": 1, "google_calendar": self.takvim, "subject": "Sızma denemesi 3"})
            sahte.save(ignore_permissions=True)
        kayit = frappe.db.get_value("CRM Task", ad, ["title", "due_date"], as_dict=True)
        self.assertEqual([kayit.title, str(kayit.due_date)[:10]], ["Kataloğu gönderin.", "2026-11-20"])

    def test_google_hata_verirse_gorev_yine_kaydedilir(self):
        hata_kayitlari = frappe.db.count("Error Log")
        with patch(GOOGLE, side_effect=RuntimeError("Google yanıt vermedi")):
            gorev = self.gorev_ekle()
        self.assertTrue(frappe.db.exists("CRM Task", {"sp_kod": gorev["kod"]}))
        self.assertFalse(frappe.db.exists("Event", {"reference_doctype": "CRM Task"}))
        self.assertGreater(frappe.db.count("Error Log"), hata_kayitlari)

    def test_takvimi_bagli_olmayan_temsilcinin_gorevi_etkinlik_acmaz(self):
        baglanti.kaldir(self.baglam(ORTAK), "google-takvim")
        self.gorev_ekle()
        self.assertFalse(frappe.db.exists("Event", {"reference_doctype": "CRM Task"}))


class MicrosoftTesti(BaglantiTesti):
    """HTTP isteği burada taklit edilir. Gerçek hesapla deneme elle yapılır."""

    def setUp(self):
        super().setUp()
        self.uygulama_kur("microsoft-takvim")
        self.izin_ver("microsoft-takvim")
        self.istekler: list[tuple] = []
        # Bağlı hesabın takviminin kimliği. Başka hesap başka kimlik verir.
        self.takvim_kimligi: str | None = "takvim-a"
        self.yanitlar: dict[str, dict | None] = {"POST": {"id": "ms-etkinlik-1"}, "PATCH": {"id": "ms-etkinlik-1"}, "DELETE": {}}
        self.sira.clear()

    def graph(self, yontem, adres, headers=None, data=None, timeout=None):
        if "/me/calendar?" in adres:
            yanit = MagicMock(status_code=200 if self.takvim_kimligi else 404, content=b"{}")
            yanit.json.return_value = {"id": self.takvim_kimligi, "owner": {"address": f"{self.takvim_kimligi}@ornek.test"}}
            return yanit
        self.istekler.append((yontem, adres, json.loads(data) if data else None, timeout, headers))
        govde = self.yanitlar.get(yontem)
        yanit = MagicMock(status_code=404 if govde is None else 200, content=b"{}")
        yanit.json.return_value = govde
        return yanit

    def etkinlik(self, **alanlar) -> dict:
        return {
            "subject": "Kurulum görüşmesini yapın.",
            "isAllDay": False,
            "start": {"dateTime": "2026-11-21T16:00:00.0000000", "timeZone": "Turkey Standard Time"},
            "isCancelled": False,
            **alanlar,
        }


class TestMicrosoftTakvim(MicrosoftTesti):
    def test_gunu_olan_gorev_graph_ile_takvime_yazilir(self):
        with patch.object(baglanti.requests, "request", side_effect=self.graph):
            gorev = self.gorev_ekle()
        yontem, adres, govde, sure, basliklar = self.istekler[0]
        self.assertEqual([yontem, adres, sure], ["POST", "https://graph.microsoft.com/v1.0/me/events", baglanti.DIS_ISTEK_SURESI])
        self.assertEqual(
            [govde["subject"], govde["isAllDay"], govde["start"]["dateTime"], govde["end"]["dateTime"]],
            ["Kataloğu gönderin.", True, "2026-11-20T00:00:00", "2026-11-21T00:00:00"],
        )
        self.assertTrue(basliklar["Authorization"].startswith("Bearer "))
        self.assertEqual(frappe.db.get_value("CRM Task", {"sp_kod": gorev["kod"]}, "sp_ms_etkinlik"), "ms-etkinlik-1")
        self.assertEqual(self.durum("microsoft-takvim")["durum"], "bagli")

    def test_saati_olan_randevu_takvimde_o_saatte_durur(self):
        with patch.object(baglanti.requests, "request", side_effect=self.graph):
            self.randevu_ekle()
        govde = self.istekler[0][2]
        self.assertEqual(
            [govde["subject"], govde["isAllDay"], govde["start"]["dateTime"], govde["end"]["dateTime"], govde["showAs"]],
            ["Kurulum görüşmesini yapın.", False, "2026-11-20T14:30:00", "2026-11-20T15:00:00", "busy"],
        )

    def test_takvimde_saati_degisen_randevu_goreve_doner(self):
        with patch.object(baglanti.requests, "request", side_effect=self.graph):
            ad = self.randevu_ekle()
            # Graph saati UTC olarak verir. Görev sitenin saatini taşır.
            self.yanitlar["GET"] = {
                "subject": "Kurulum görüşmesini yapın.",
                "isAllDay": False,
                "start": {"dateTime": "2026-11-21T13:00:00.0000000", "timeZone": "UTC"},
                "isCancelled": False,
            }
            with patch.object(baglanti.frappe.utils, "get_system_timezone", return_value="Europe/Istanbul"):
                baglanti.microsoft_takviminden_cek(ORTAK)
        kayit = frappe.db.get_value("CRM Task", ad, ["title", "due_date"], as_dict=True)
        self.assertEqual([kayit.title, str(kayit.due_date)], ["Kurulum görüşmesini yapın. Saat 16:00.", "2026-11-21 16:00:00"])

    def test_microsoftta_degisen_saat_google_takvimine_de_gecer(self):
        self.uygulama_kur("google-takvim")
        self.google_ayarini_kur()
        self.izin_ver("google-takvim")
        takvim = frappe.db.get_value("Google Calendar", {"user": ORTAK}, "name")
        frappe.db.set_value("Google Calendar", takvim, "google_calendar_id", "ornek-takvim")
        servis = MagicMock()
        servis.events.return_value.insert.return_value.execute.return_value = {"id": "google-etkinlik-1"}
        servis.events.return_value.get.return_value.execute.return_value = {"id": "google-etkinlik-1", "status": "confirmed"}
        servis.events.return_value.update.return_value.execute.return_value = {"id": "google-etkinlik-1"}
        with (
            patch.object(baglanti.requests, "request", side_effect=self.graph),
            patch(GOOGLE, side_effect=lambda ad: (servis, frappe.get_doc("Google Calendar", takvim))),
        ):
            ad = self.randevu_ekle()
            self.yanitlar["GET"] = self.etkinlik(lastModifiedDateTime="2090-01-01T00:00:00.0000000Z")
            self.istekler.clear()
            baglanti.microsoft_takviminden_cek(ORTAK)
        self.assertEqual(servis.events.return_value.update.call_args.kwargs["body"]["start"]["dateTime"], "2026-11-21T16:00:00")
        # Değişikliğin geldiği takvime yeniden yazılmaz. Yoksa kişinin uzattığı süre kısalırdı.
        self.assertEqual([i[0] for i in self.istekler], ["GET"])
        self.assertEqual(str(frappe.db.get_value("CRM Task", ad, "due_date")), "2026-11-21 16:00:00")

    def test_gorev_degisince_etkinlik_guncellenir_ve_silinince_kaldirilir(self):
        with patch.object(baglanti.requests, "request", side_effect=self.graph):
            gorev = self.gorev_ekle()
            self.ol(ORTAK)
            kayitlar.gorev_guncelle(self.b, gorev["kod"], {"durum": "tamamlandi", "surum": gorev["surum"]})
            ad = frappe.db.get_value("CRM Task", {"sp_kod": gorev["kod"]}, "name")
            self.gorevi_sil(ad)
        self.assertEqual(
            [(i[0], i[1].rsplit("/v1.0", 1)[1]) for i in self.istekler],
            [("POST", "/me/events"), ("PATCH", "/me/events/ms-etkinlik-1"), ("DELETE", "/me/events/ms-etkinlik-1")],
        )

    def test_takvimde_degisen_etkinlik_goreve_doner(self):
        with patch.object(baglanti.requests, "request", side_effect=self.graph):
            gorev = self.gorev_ekle()
            self.yanitlar["GET"] = {"subject": "Kataloğu ve fiyatı gönderin.", "isAllDay": True, "start": {"dateTime": "2026-11-25T00:00:00.0000000", "timeZone": "UTC"}, "isCancelled": False}
            self.istekler.clear()
            baglanti.microsoft_takviminden_cek(ORTAK)
        self.assertEqual(self.istekler[0][0], "GET")
        self.assertIn("/me/events/ms-etkinlik-1", self.istekler[0][1])
        # Takvimden gelen değişiklik yeniden takvime yazılmaz.
        self.assertEqual([i[0] for i in self.istekler], ["GET"])
        gorev_kaydi = frappe.db.get_value("CRM Task", {"sp_kod": gorev["kod"]}, ["title", "due_date"], as_dict=True)
        self.assertEqual([gorev_kaydi.title, str(gorev_kaydi.due_date)[:10]], ["Kataloğu ve fiyatı gönderin.", "2026-11-25"])

    def test_takvimden_silinen_randevu_iptal_olur(self):
        with patch.object(baglanti.requests, "request", side_effect=self.graph):
            ad = self.randevu_ekle()
            self.yanitlar["GET"] = None
            baglanti.microsoft_takviminden_cek(ORTAK)
        self.assertEqual(frappe.db.get_value("CRM Task", ad, "status"), "Canceled")

    def test_devredilen_adayin_randevusu_yeni_temsilcinin_takvimine_gecer(self):
        self.izin_ver("microsoft-takvim", LIDER)
        with patch.object(baglanti.requests, "request", side_effect=self.graph):
            ad = self.randevu_ekle()
            self.istekler.clear()
            self.yanitlar.update({"GET": self.etkinlik(lastModifiedDateTime="2020-01-01T00:00:00Z"), "POST": {"id": "ms-etkinlik-2"}})
            self.adayi_devret()
        self.istekler = [i for i in self.istekler if i[0] != "GET"]
        self.assertEqual([(i[0], i[1].rsplit("/", 1)[1]) for i in self.istekler], [("DELETE", "ms-etkinlik-1"), ("POST", "events")])
        # Silme isteği eski temsilcinin, yazma isteği yeni temsilcinin belirtecini taşır.
        self.assertNotEqual(self.istekler[0][4]["Authorization"], self.istekler[1][4]["Authorization"])
        self.assertEqual(frappe.db.get_value("CRM Task", ad, ["status", "sp_ms_etkinlik"]), ("Todo", "ms-etkinlik-2"))

    def test_baska_hesap_baglaninca_randevu_iptal_olmaz(self):
        with patch.object(baglanti.requests, "request", side_effect=self.graph):
            ad = self.randevu_ekle()
            self.assertEqual(self.durum("microsoft-takvim")["adres"], "takvim-a@ornek.test")
            self.izin_ver("microsoft-takvim")
            self.takvim_kimligi = "takvim-b"
            # Eski etkinlik yeni hesapta yoktur.
            self.yanitlar.update({"GET": None, "PATCH": None, "POST": {"id": "ms-etkinlik-2"}})
            self.istekler.clear()
            baglanti.baglantiyi_esitle("microsoft-takvim", ORTAK)
        self.assertEqual(frappe.db.get_value("CRM Task", ad, ["status", "sp_ms_etkinlik"]), ("Todo", "ms-etkinlik-2"))
        # Yeni hesaba eski etkinliğin kimliğiyle istek gitmez.
        self.assertFalse([i for i in self.istekler if "ms-etkinlik-1" in i[1]])
        self.assertEqual(self.durum("microsoft-takvim")["adres"], "takvim-b@ornek.test")

    def test_ayni_hesap_yeniden_baglaninca_randevu_cogalmaz(self):
        with patch.object(baglanti.requests, "request", side_effect=self.graph):
            ad = self.randevu_ekle()
            self.izin_ver("microsoft-takvim")
            self.istekler.clear()
            baglanti.gorevi_esitle(ad)
        self.assertEqual([(i[0], i[1].rsplit("/", 1)[1]) for i in self.istekler], [("PATCH", "ms-etkinlik-1")])
        self.assertEqual(frappe.db.get_value("CRM Task", ad, "sp_ms_etkinlik"), "ms-etkinlik-1")

    def test_hesap_okunamazsa_randevu_ve_bagi_korunur(self):
        with patch.object(baglanti.requests, "request", side_effect=self.graph):
            ad = self.randevu_ekle()
            self.izin_ver("microsoft-takvim")
            self.takvim_kimligi, self.yanitlar["GET"] = None, None
            baglanti.baglantiyi_esitle("microsoft-takvim", ORTAK)
        self.assertEqual(frappe.db.get_value("CRM Task", ad, ["status", "sp_ms_etkinlik"]), ("Todo", "ms-etkinlik-1"))

    def test_devirden_once_eski_takvimdeki_son_saat_okunur(self):
        self.izin_ver("microsoft-takvim", LIDER)
        with patch.object(baglanti.requests, "request", side_effect=self.graph):
            ad = self.randevu_ekle()
            self.yanitlar["GET"] = self.etkinlik(lastModifiedDateTime="2090-01-01T00:00:00.0000000Z")
            self.istekler.clear()
            self.adayi_devret()
        self.assertEqual([i[0] for i in self.istekler], ["GET", "DELETE", "POST"])
        self.assertEqual(self.istekler[-1][2]["start"]["dateTime"], "2026-11-21T16:00:00")
        self.assertEqual(str(frappe.db.get_value("CRM Task", ad, "due_date")), "2026-11-21 16:00:00")

    def test_devirde_eski_etkinlik_yoksa_randevu_iptal_olmaz(self):
        """Eski etkinliği yarıda kalan başka bir devir işi silmiş olabilir."""
        self.izin_ver("microsoft-takvim", LIDER)
        with patch.object(baglanti.requests, "request", side_effect=self.graph):
            ad = self.randevu_ekle()
            self.yanitlar.update({"GET": None, "DELETE": None, "POST": {"id": "ms-etkinlik-2"}})
            self.adayi_devret()
        self.assertEqual(frappe.db.get_value("CRM Task", ad, ["status", "sp_ms_etkinlik"]), ("Todo", "ms-etkinlik-2"))

    def test_eski_takvim_hata_verse_de_yeni_temsilcinin_takvimine_yazilir(self):
        self.izin_ver("microsoft-takvim", LIDER)
        with patch.object(baglanti.requests, "request", side_effect=self.graph):
            ad = self.randevu_ekle()
        self.yanitlar.update({"GET": self.etkinlik(lastModifiedDateTime="2020-01-01T00:00:00Z"), "POST": {"id": "ms-etkinlik-2"}})

        def istek(yontem, adres, **girdiler):
            if yontem == "DELETE":
                raise baglanti.requests.ConnectionError("ağ yok")
            return self.graph(yontem, adres, **girdiler)

        with patch.object(baglanti.requests, "request", side_effect=istek):
            self.adayi_devret()
        self.assertEqual(frappe.db.get_value("CRM Task", ad, ["status", "sp_ms_etkinlik"]), ("Todo", "ms-etkinlik-2"))

    def test_microsoft_belirteci_yenilenemezse_takvim_isi_bir_kez_dener(self):
        """Açık görev çok olabilir. Her görev ağ hatasını ayrıca beklerse iş süresi dolar."""
        kayit = f"{self.uygulamalar['microsoft-takvim']}-{ORTAK}"
        frappe.db.set_value("Token Cache", kayit, {"expires_in": 0, "modified": "2020-01-01 00:00:00"}, update_modified=False)
        with patch("requests_oauthlib.OAuth2Session.refresh_token", side_effect=requests.Timeout()) as yenile:
            baglanti.baglantiyi_esitle("microsoft-takvim", ORTAK)
        self.assertEqual([yenile.call_count, self.durum("microsoft-takvim")["durum"]], [1, "bagli"])

    def test_yeniden_baglanan_hesap_yeniden_kurulur(self):
        onbellek = f"{self.uygulamalar['microsoft-takvim']}-{ORTAK}"
        frappe.db.set_value("Token Cache", onbellek, {"sp_hata": 1, "sp_hesap": "eski", "sp_haber": "eski-istek"})
        self.sira.clear()
        self.baslat("microsoft-takvim")
        # İzin sayfası açıkken bağlantı düzelmiş sayılmaz.
        self.assertEqual((self.sira, frappe.db.get_value("Token Cache", onbellek, "sp_hata")), ([], 1))
        self.izin_ver("microsoft-takvim")
        self.assertIn("sales_partner_core.crm.baglanti.baglantiyi_kur", [y for y, _ in self.sira])
        # Yeni izin başka hesaba ait olabilir. Eski hesabın kimliği ve haber isteği silinir.
        silinen = [alan for alan in baglanti.HESABA_BAGLI_ALANLAR if alan != baglanti.ADRES_ALANI]
        self.assertEqual(frappe.db.get_value("Token Cache", onbellek, silinen), (None,) * len(silinen))
        self.assertEqual(self.durum("microsoft-takvim")["durum"], "bagli")
        # Frappe belirteci kendisi yenileyince kurulum yeniden çalışmaz.
        self.sira.clear()
        frappe.set_user("Administrator")
        frappe.get_doc("Token Cache", onbellek).save(ignore_permissions=True)
        self.assertEqual(self.sira, [])

    def test_bir_etkinligin_hatasi_otekini_durdurmaz(self):
        with patch.object(baglanti.requests, "request", side_effect=self.graph):
            ad = self.randevu_ekle()
            gorev = self.gorev_ekle()
            frappe.db.set_value("CRM Task", {"sp_kod": gorev["kod"]}, "sp_ms_etkinlik", "bozuk")
        self.yanitlar["GET"] = self.etkinlik()

        def istek(yontem, adres, **girdiler):
            yanit = self.graph(yontem, adres, **girdiler)
            if "bozuk" in adres:
                yanit.raise_for_status.side_effect = baglanti.requests.HTTPError(response=MagicMock(status_code=400))
            return yanit

        with patch.object(baglanti.requests, "request", side_effect=istek):
            self.assertEqual(baglanti.microsoft_takviminden_cek(ORTAK), 1)
        self.assertEqual(str(frappe.db.get_value("CRM Task", ad, "due_date")), "2026-11-21 16:00:00")

    def test_izin_kalkinca_baglanti_hatali_gorunur(self):
        def istek(*_, **__):
            yanit = MagicMock(status_code=401, content=b"{}")
            yanit.raise_for_status.side_effect = baglanti.requests.HTTPError(response=yanit)
            return yanit

        with patch.object(baglanti.requests, "request", side_effect=istek):
            self.gorev_ekle()
        self.assertEqual(self.durum("microsoft-takvim")["durum"], "hata")

    def test_crmde_sonradan_degisen_saati_eski_takvim_ezmez(self):
        with patch.object(baglanti.requests, "request", side_effect=self.graph):
            ad = self.randevu_ekle()
            self.yanitlar["GET"] = self.etkinlik(lastModifiedDateTime="2020-01-01T00:00:00.0000000Z")
            baglanti.microsoft_takviminden_cek(ORTAK)
            self.assertEqual(str(frappe.db.get_value("CRM Task", ad, "due_date")), "2026-11-20 14:30:00")
            self.yanitlar["GET"] = self.etkinlik(lastModifiedDateTime="2090-01-01T00:00:00.0000000Z")
            baglanti.microsoft_takviminden_cek(ORTAK)
        self.assertEqual(str(frappe.db.get_value("CRM Task", ad, "due_date")), "2026-11-21 16:00:00")

    def test_esitleme_once_takvimi_okur(self):
        """CRM'deki eski saat takvimde değişen saatin üstüne yazılmaz."""
        with patch.object(baglanti.requests, "request", side_effect=self.graph):
            ad = self.randevu_ekle()
            self.yanitlar["GET"] = self.etkinlik()
            self.istekler.clear()
            baglanti.baglantiyi_esitle("microsoft-takvim", ORTAK)
        self.assertEqual(str(frappe.db.get_value("CRM Task", ad, "due_date")), "2026-11-21 16:00:00")
        self.assertEqual(self.istekler[0][0], "GET")
        self.assertIn("2026-11-21T16:00:00", [i[2]["start"]["dateTime"] for i in self.istekler if i[0] == "PATCH"])

    def kesinlesme_izi(self):
        """Kesinleştirmeyi `istekler` listesine yazar. Test böylece sırayı görür. Testte işlem gerçekten kesinleşmez."""
        return patch.object(frappe.db, "commit", lambda: self.istekler.append(("KESIN", "", None, None, None)))

    def test_takvimden_okunan_saat_takvime_yazmadan_once_kesinlesir(self):
        """Yazma sırasında kilitlenme olursa okunan saat kaybolmaz."""
        with patch.object(baglanti.requests, "request", side_effect=self.graph):
            self.randevu_ekle()
            self.yanitlar["GET"] = self.etkinlik()
            self.istekler.clear()
            with self.kesinlesme_izi():
                baglanti.baglantiyi_esitle("microsoft-takvim", ORTAK)
        sira = [i[0] for i in self.istekler]
        self.assertLess(sira.index("GET"), sira.index("KESIN"))
        self.assertLess(sira.index("KESIN"), sira.index("PATCH"))

    def test_islem_kaybolursa_takvim_isleri_durur(self):
        """`hatayi_kaydet` yanlış dönerse önceki yazılar da gitmiştir. İş sürerse eski saat takvime yazılırdı."""
        with patch.object(baglanti.requests, "request", side_effect=self.graph):
            self.randevu_ekle()

        def kilitlen(*_, **__):
            raise frappe.QueryDeadlockError

        with patch.object(baglanti, "hatayi_kaydet", return_value=False), patch.object(baglanti, "microsoft_etkinligini_isle", kilitlen):
            for is_ in (
                lambda: baglanti.microsoft_takviminden_cek(ORTAK),
                lambda: baglanti._guvenli(kilitlen, "deneme"),
                lambda: baglanti._takvim_isi("microsoft-takvim", ORTAK, "deneme", kilitlen),
            ):
                self.assertRaises(frappe.QueryDeadlockError, is_)
            with patch.object(baglanti, "acik_gorevleri_takvime_yaz") as yaz:
                baglanti.baglantiyi_esitle("microsoft-takvim", ORTAK)
            yaz.assert_not_called()

    def test_hata_kaydi_yazilamazsa_islem_yerinde_sayilmaz(self):
        frappe.db.savepoint("sp_deneme")
        with patch.object(baglanti.frappe, "log_error", side_effect=frappe.QueryDeadlockError):
            self.assertFalse(baglanti.hatayi_kaydet("sp_deneme", "Deneme", "deneme"))

    def test_graph_hata_verirse_gorev_yine_kaydedilir(self):
        with patch.object(baglanti.requests, "request", side_effect=baglanti.requests.ConnectionError("ağ yok")):
            gorev = self.gorev_ekle()
        self.assertTrue(frappe.db.exists("CRM Task", {"sp_kod": gorev["kod"]}))
        self.assertIsNone(frappe.db.get_value("CRM Task", {"sp_kod": gorev["kod"]}, "sp_ms_etkinlik"))

    def test_baglantisi_olmayan_kullanici_esitleyemez(self):
        hata = self.hata(409, baglanti.esitle, "gmail")
        self.assertEqual([hata.kod, hata.mesaj], ["baglanti-yok", "Gmail hesabınız bağlı değil."])


class TestMicrosoftHaberi(MicrosoftTesti):
    """Microsoft takvimdeki değişikliği backend'e haber verir. Uç oturum istemez."""

    ADRES = "https://pazar.ornek.com"

    def setUp(self):
        super().setUp()
        self.onceki = frappe.conf.get("sp_on_yuz_adresi")
        frappe.conf.sp_on_yuz_adresi = self.ADRES
        frappe.cache().set_value(f"sp_backend_adresi:{self.ADRES}", 1)
        self.onbellek = f"{self.uygulamalar['microsoft-takvim']}-{ORTAK}"

    def tearDown(self):
        frappe.conf.sp_on_yuz_adresi = self.onceki
        frappe.cache().delete_value(f"sp_backend_adresi:{self.ADRES}")
        super().tearDown()

    def haber_iste(self) -> str:
        """Haber isteğini açar ve sırrını döner."""
        self.yanitlar["POST"] = {"id": "haber-1"}
        takvim_bildirimi.aboneligi_sagla(ORTAK)
        self.yanitlar["POST"] = {"id": "ms-etkinlik-1"}
        return self.istekler[-1][2]["clientState"]

    def haber(self, sir, **alanlar):
        govde = {"value": [{"subscriptionId": "haber-1", "clientState": sir, **alanlar}]}
        frappe.set_user("Guest")
        self.sira.clear()
        durum, _, _ = sinama.cagir("POST", takvim_bildirimi.YOL, govde)
        self.assertEqual(durum, 202)
        return [yontem.rsplit(".", 1)[1] for yontem, _ in self.sira]

    def test_haber_istegi_acilir_ve_sir_duz_yazi_saklanmaz(self):
        with patch.object(baglanti.requests, "request", side_effect=self.graph):
            sir = self.haber_iste()
            yontem, adres, govde, *_ = self.istekler[-1]
            self.assertEqual((yontem, adres), ("POST", "https://graph.microsoft.com/v1.0/subscriptions"))
            self.assertEqual((govde["resource"], govde["changeType"]), ("/me/events", "updated,deleted"))
            uc = f"{self.ADRES}/api/method/sales_partner_core.rest.yonlendir?yol=takvim/microsoft-bildirimi"
            self.assertEqual((govde["notificationUrl"], govde["lifecycleNotificationUrl"]), (uc, uc))
            self.assertLessEqual(len(sir), 128)
            # Süre uzunken yeni istek gitmez.
            self.istekler.clear()
            takvim_bildirimi.aboneligi_sagla(ORTAK)
        self.assertEqual(self.istekler, [])
        satir = frappe.db.get_value("Token Cache", self.onbellek, "*", as_dict=True)
        self.assertEqual(satir.sp_haber, "haber-1")
        self.assertNotIn(sir, [str(x) for x in satir.values()])

    def test_disaridan_acilmayan_site_haber_istemez(self):
        frappe.conf.sp_on_yuz_adresi = None
        with patch.object(baglanti.requests, "request", side_effect=self.graph):
            takvim_bildirimi.aboneligi_sagla(ORTAK)
        self.assertEqual(self.istekler, [])

    def test_sinirdan_fazla_haber_429_alir_ve_hicbir_is_acilmaz(self):
        with (
            patch.object(frappe.cache, "incrby", return_value=takvim_bildirimi.UC_SINIRI + 1),
            patch.object(takvim_bildirimi, "haberleri_al") as isle,
        ):
            durum, govde, _ = sinama.cagir("POST", takvim_bildirimi.YOL, {"value": []})
        self.assertEqual((durum, govde["kod"]), (429, "cok-istek"))
        isle.assert_not_called()

    def test_adres_dogrulamasi_degeri_duz_yazi_verir(self):
        frappe.set_user("Guest")
        durum, govde, basliklar = sinama.cagir("POST", takvim_bildirimi.YOL, sorgu={"validationToken": "Validation: <b>1</b>"})
        self.assertEqual((durum, basliklar["Content-Type"], basliklar["X-Content-Type-Options"]), (200, "text/plain; charset=utf-8", "nosniff"))
        self.assertEqual(govde.decode() if isinstance(govde, bytes) else govde, "Validation: <b>1</b>")

    def test_degisen_randevu_haberle_hemen_goreve_gelir(self):
        with patch.object(baglanti.requests, "request", side_effect=self.graph):
            sir = self.haber_iste()
            ad = self.randevu_ekle()
            self.yanitlar["GET"] = self.etkinlik()
            self.assertEqual(self.haber(sir, changeType="updated", resourceData={"id": "ms-etkinlik-1"}), ["etkinligi_oku"])
        self.assertEqual(str(frappe.db.get_value("CRM Task", ad, "due_date")), "2026-11-21 16:00:00")

    def test_haberle_okunan_saat_haber_istegi_uzatilmadan_once_kesinlesir(self):
        sira = []
        with patch.object(baglanti.requests, "request", side_effect=self.graph):
            self.randevu_ekle()
            self.yanitlar["GET"] = self.etkinlik()
            with (
                patch.object(frappe.db, "commit", lambda: sira.append("kesin")),
                patch.object(takvim_bildirimi, "aboneligi_sagla", lambda *_: sira.append("haber")),
            ):
                takvim_bildirimi.etkinligi_oku(ORTAK, "ms-etkinlik-1")
        self.assertEqual(sira, ["kesin", "haber"])

    def test_yanlis_sir_ve_ozel_etkinlik_is_acmaz(self):
        with patch.object(baglanti.requests, "request", side_effect=self.graph):
            sir = self.haber_iste()
            self.randevu_ekle()
            olay = {"changeType": "updated", "resourceData": {"id": "ms-etkinlik-1"}}
            self.assertEqual(self.haber("yanlis", **olay), [])
            self.assertEqual(self.haber(None, **olay), [])
            self.assertEqual(self.haber(sir, changeType="updated", resourceData={"id": "dis-hekimi"}), [])
            self.assertEqual(self.haber(sir, changeType="updated", resourceData="bozuk"), [])
        for govde in (None, [], {"value": "x"}, {"value": [None, 1, {"subscriptionId": {}}]}):
            self.assertEqual(sinama.cagir("POST", takvim_bildirimi.YOL, govde)[0], 202)

    def test_microsoft_isteyince_sure_uzar_ve_silinen_istek_yeniden_acilir(self):
        with patch.object(baglanti.requests, "request", side_effect=self.graph):
            sir = self.haber_iste()
            self.istekler.clear()
            self.haber(sir, lifecycleEvent="reauthorizationRequired")
            self.assertEqual([(i[0], i[1].rsplit("/v1.0", 1)[1]) for i in self.istekler], [("PATCH", "/subscriptions/haber-1")])
            self.assertEqual(list(self.istekler[0][2]), ["expirationDateTime"])
            self.istekler.clear()
            self.yanitlar.update({"PATCH": None, "POST": {"id": "haber-2"}})
            self.haber(sir, lifecycleEvent="subscriptionRemoved")
        self.assertEqual([i[0] for i in self.istekler], ["PATCH", "POST"])
        self.assertEqual(frappe.db.get_value("Token Cache", self.onbellek, "sp_haber"), "haber-2")

    def test_kacan_haberde_takvimin_tamami_okunur(self):
        with patch.object(baglanti.requests, "request", side_effect=self.graph):
            sir = self.haber_iste()
            ad = self.randevu_ekle()
            self.yanitlar["GET"] = self.etkinlik()
            self.assertEqual(self.haber(sir, lifecycleEvent="missed"), ["hepsini_oku"])
        self.assertEqual(str(frappe.db.get_value("CRM Task", ad, "due_date")), "2026-11-21 16:00:00")


class FrappeKutusu:
    """Kişisel Gmail kutusunun sunucusu. İşaretleri tutar: Frappe okuduğu e-postayı işlemeden önce "okundu" yapar."""

    def __init__(self, ham: bytes):
        self.ham, self.okundu = ham, False

    def select(self, *_, **__):
        return "OK", [b"1"]

    def status(self, *_):
        return "OK", [b"INBOX (UIDVALIDITY 7 UIDNEXT 6)"]

    def uid(self, komut, *girdiler):
        if komut.upper() == "SEARCH":
            return "OK", [b"" if self.okundu else b"5"]
        if komut.upper() == "STORE":
            self.okundu = girdiler[1] == "+FLAGS"
            return "OK", [b""]
        return "OK", [(b"1 (UID 5 BODY[] {1}", self.ham), b" FLAGS ())"]

    def logout(self):
        return "BYE", []


class TestGmailKilitlenmesi(BaglantiTesti):
    """Kişisel kutuyu Frappe'nin kendi işlevi okur. Kilitlenmede e-posta kaybolmaz, sonraki okumada gelir."""

    def oku(self) -> None:
        """Testte her şey tek işlemdedir. Kesinleştirme bir nokta koyar, geri alma o noktaya döner."""
        geri_al = frappe.db.rollback
        frappe.db.savepoint("sp_kesin")
        with (
            patch.object(frappe.db, "commit", lambda: frappe.db.savepoint("sp_kesin")),
            patch.object(frappe.db, "rollback", lambda *, save_point=None: geri_al(save_point=save_point or "sp_kesin")),
            patch("frappe.email.receive.imaplib.IMAP4_SSL", return_value=self.kutu),
            patch("frappe.email.receive.Oauth"),
            patch("frappe.core.doctype.communication.communication.Communication.send_email"),
        ):
            with contextlib.suppress(Exception):
                frappe.get_doc("Email Account", self.hesap).receive()
            for yontem, girdiler in self.isler:
                frappe.get_attr(yontem)(**girdiler)
        self.isler.clear()

    def isi_calistir(self, yontem, *args, **girdiler):
        if isinstance(yontem, str) and yontem.endswith(".gelen_eposta.yeniden_okut"):
            # Kanca hata verince işlem geri alınır. Kesinleşmeyi bekleyen iş hiç çalışmazdı.
            self.assertFalse(girdiler.pop("enqueue_after_commit", False))
            self.isler.append((yontem, girdiler))
            return None
        return super().isi_calistir(yontem, *args, **girdiler)

    def test_kilitlenen_eposta_yeniden_okunur(self):
        from sales_partner_core.crm import gelen_eposta
        from sales_partner_core.crm.test_posta_kutusu import ileti

        self.isler: list = []
        self.uygulama_kur("gmail")
        self.izin_ver("gmail")
        frappe.set_user("Administrator")
        self.hesap = frappe.db.get_value("Email Account", {"connected_user": ORTAK}, "name")
        frappe.db.set_value("IMAP Folder", {"parent": self.hesap}, "uidvalidity", "7")
        for hedef, ad in ((gelen_eposta, "yaniti_isle"), (gelen_eposta, "cozumle"), (gelen_eposta, "bagli_kutu")):
            with self.subTest(yer=ad):
                konu = f"Kilitlenen {ad}"
                self.kutu = FrappeKutusu(ileti("aday01@ornek.test", konu, To=ORTAK))
                with patch.object(hedef, ad, side_effect=frappe.QueryDeadlockError):
                    self.oku()
                self.assertEqual(frappe.db.count("Communication", {"subject": konu}), 0)
                # E-postanın ham hâli Frappe'nin hata tablosunda da durmaz.
                self.assertEqual(frappe.db.count("Unhandled Email", {"email_account": self.hesap}), 0)
                self.assertFalse(self.kutu.okundu)
                self.oku()
                self.assertEqual(frappe.db.count("Communication", {"subject": konu}), 1)
                self.assertTrue(self.kutu.okundu)


class TestKancalar(BaglantiTesti):
    def test_kancalar_hooks_dosyasina_baglidir_ve_tek_zamanlanmis_is_vardir(self):
        olaylar = frappe.get_hooks("doc_events")
        self.assertIn("sales_partner_core.crm.baglanti.gorev_degisti", olaylar["CRM Task"]["on_update"])
        self.assertIn("sales_partner_core.crm.baglanti.gorev_silindi", olaylar["CRM Task"]["on_trash"])
        self.assertIn("sales_partner_core.crm.baglanti.etkinlik_degisti", olaylar["Event"]["on_update"])
        self.assertIn("sales_partner_core.crm.baglanti.belirtec_degisti", olaylar["Token Cache"]["on_update"])
        self.assertIn("sales_partner_core.crm.baglanti.yorum_eklendi", olaylar["Comment"]["after_insert"])
        self.assertIn("sales_partner_core.crm.erpnext_randevu.randevuyu_yaz", olaylar["CRM Task"]["on_update"])
        self.assertIn("sales_partner_core.crm.erpnext_randevu.randevuyu_birak", olaylar["CRM Task"]["on_trash"])
        for tablo in ("CRM Lead", "CRM Deal"):
            self.assertIn("sales_partner_core.crm.baglanti.sahip_degisti", olaylar[tablo]["on_update"])
        # Bu uygulamanın tek zamanlanmış işi otomatik kurallardır. Takvim ve posta için iş eklenmez.
        from sales_partner_core import hooks

        self.assertEqual(hooks.scheduler_events, {"cron": {"0 9 * * *": ["sales_partner_core.crm.sabah_isi.sabah_isi"]}})


# ---------------------------------------------------------------------------
# Sözleşmedeki dört uç. Beklenen değerler ön yüzün örnek API testlerinden alındı.
# Kaynak: sales-partner-web deposundaki `src/baglanti/api/mock/crmBaglanti.test.ts` dosyası.
# Örnek API hesabı örnek onay sayfasıyla bağlar. Burada sağlayıcıdan dönüş `izin_ver` ile taklit edilir.
# ---------------------------------------------------------------------------

from sales_partner_core.crm.test_crm import MUHASEBE, OPERASYON, SAHIP  # noqa: E402

KURULU = ("gmail", "outlook", "google-takvim")
SIMDI = "2026-11-18 09:30:00"


class UcTesti(BaglantiTesti):
    """Örnek verideki kurulum: Gmail, Outlook ve Google Takvim kuruludur. Microsoft Takvim kurulmamıştır."""

    def setUp(self):
        super().setUp()
        for tur in KURULU:
            self.uygulama_kur(tur)
        self.google_ayarini_kur()
        self._onceki_simdi = frappe.conf.get("sp_simdi")
        frappe.conf.sp_simdi = SIMDI

    def tearDown(self):
        frappe.conf.sp_simdi = self._onceki_simdi
        super().tearDown()

    def istek(self, kullanici: str, yontem: str, yol: str, govde=None):
        frappe.set_user(kullanici)
        with patch.object(frappe.db, "commit", lambda: None):
            durum, yanit, _ = sinama.cagir(yontem, yol, govde)
        return durum, yanit

    def liste(self, kullanici: str = ORTAK) -> dict:
        durum, yanit = self.istek(kullanici, "GET", "crm/baglantilar")
        self.assertEqual(durum, 200, yanit)
        return yanit

    def satir(self, tur: str, kullanici: str = ORTAK) -> dict:
        return next(s for s in self.liste(kullanici)["baglantilar"] if s["tur"] == tur)

    def bagla(self, tur: str, kullanici: str = ORTAK):
        """Kullanıcı başlatır ve sağlayıcıda izin verir. İlk eşitleme işi çalışmış sayılır."""
        durum, _ = self.istek(kullanici, "POST", f"crm/baglantilar/{tur}/baslat", {"donus_yolu": "/crm/ayarlar/baglantilar"})
        self.assertEqual(durum, 200)
        frappe.set_user("Administrator")
        onbellek = frappe.get_doc("Token Cache", f"{self.uygulamalar[tur]}-{kullanici}")
        with patch.object(frappe.db, "commit", lambda: None):
            onbellek.update_data({"access_token": frappe.generate_hash(length=32), "refresh_token": frappe.generate_hash(length=32), "expires_in": 3600, "token_type": "Bearer"})
        baglanti._durumu_yaz(tur, kullanici, {baglanti.ESITLEME_ALANI: SIMDI})

    def eposta_ekle(self, tur: str, yon: str, musteri: str, konu: str, metin: str, kullanici: str = ORTAK, **alanlar):
        """Bağlı kutuya düşen e-postayı gerçek `Communication` kaydı olarak ekler."""
        hesap = frappe.db.get_value("Email Account", {"connected_app": self.uygulamalar[tur], "connected_user": kullanici}, ["name", "email_id"], as_dict=True)
        frappe.set_user("Administrator")
        return frappe.get_doc(
            {
                "doctype": "Communication",
                "communication_type": "Communication",
                "communication_medium": "Email",
                "sent_or_received": "Received",
                "subject": konu,
                "content": metin,
                "sender": musteri if yon == "gelen" else hesap.email_id,
                "recipients": hesap.email_id if yon == "gelen" else musteri,
                "email_account": hesap.name,
                **alanlar,
            }
        ).insert(ignore_permissions=True)

    def ornek_postalar(self, tur: str = "gmail"):
        """Örnek API'nin onaydan sonra yazdığı iki ileti: adaya ve fırsata giden ve gelen e-posta."""
        firsat = {"reference_doctype": "CRM Deal", "reference_name": frappe.db.get_value("CRM Deal", {"sp_kod": "FRS-0001"}, "name")}
        giden = "<p>Merhaba, konuştuğumuz fiyat listesini ekte bulabilirsiniz.</p>"
        gelen = "<div>Teşekkür ederim. Listeyi inceledim.<br>Perşembe günü görüşebilir miyiz?</div><script>alert(1)</script>"
        self.eposta_ekle(tur, "giden", "aday01@ornek.test", "Fiyat listemiz", giden)
        self.eposta_ekle(tur, "gelen", "Ayşe Korkmaz <aday01@ornek.test>", "Ynt: Fiyat listemiz", gelen)
        self.eposta_ekle(tur, "giden", "kisi01@ornek.test", "Fiyat listemiz", giden, **firsat)
        self.eposta_ekle(tur, "gelen", "kisi01@ornek.test", "Ynt: Fiyat listemiz", gelen, sender_full_name="Selin Akın", **firsat)

    def postalar(self, kullanici: str, yol: str) -> list[dict]:
        durum, yanit = self.istek(kullanici, "GET", yol)
        self.assertEqual(durum, 200, yanit)
        return [h for h in yanit["hareketler"] if h["eposta"] is not None]

    def gorevler(self, kullanici: str = ORTAK) -> list[dict]:
        return self.istek(kullanici, "GET", "crm/gorevler")[1]["gorevler"]


class TestBaglantiDurumuUcu(UcTesti):
    def test_ortak_baglantilarini_durum_cumlesiyle_gorur(self):
        veri = self.liste()
        self.assertEqual([veri["cumle"], veri["kurulum"]], ["Henüz bağlı hesabınız yok.", []])
        self.assertEqual(
            [[x["tur"], x["ad"], x["is"], x["durum"], x["cumle"]] for x in veri["baglantilar"]],
            [
                ["gmail", "Gmail", "posta", "bagli-degil", "Gmail hesabınız bağlı değil."],
                ["outlook", "Outlook", "posta", "bagli-degil", "Outlook hesabınız bağlı değil."],
                ["google-takvim", "Google Takvim", "takvim", "bagli-degil", "Google Takvim hesabınız bağlı değil."],
                ["microsoft-takvim", "Microsoft Takvim", "takvim", "kurulmadi", "Yöneticiniz bu bağlantıyı henüz kurmadı."],
                ["google-kisiler", "Google Kişiler", "kisi", "kurulmadi", "Yöneticiniz bu bağlantıyı henüz kurmadı."],
                ["microsoft-kisiler", "Microsoft Kişiler", "kisi", "kurulmadi", "Yöneticiniz bu bağlantıyı henüz kurmadı."],
            ],
        )
        for x in veri["baglantilar"]:
            self.assertEqual([x["adres"], x["son_esitleme"], x["esitleme_cumlesi"]], [None, None, None])
            self.assertEqual(sorted(x), ["ad", "adres", "cumle", "durum", "esitleme_cumlesi", "is", "son_esitleme", "tur"])

    def test_yanit_parola_ya_da_belirtec_alani_tasimaz(self):
        self.bagla("gmail")
        yanit = self.liste()
        metin = json.dumps(yanit, ensure_ascii=False).lower()
        for yasak in ("parola", "sifre", "token", "belirtec", "secret", "gizli"):
            self.assertNotIn(yasak, metin)
        # Gerçek belirteç ve istemci gizli anahtarı da yanıtta yoktur.
        frappe.set_user("Administrator")
        onbellek = frappe.get_doc("Token Cache", f"{self.uygulamalar['gmail']}-{ORTAK}")
        for gizli in (onbellek.get_password("access_token"), onbellek.get_password("refresh_token"), frappe.get_doc("Connected App", self.uygulamalar["gmail"]).get_password("client_secret")):
            self.assertNotIn(gizli, json.dumps(yanit))

    def test_isletme_sahibi_her_baglantinin_kurulum_durumunu_da_gorur(self):
        self.assertEqual(
            [[x["tur"], x["ad"], x["kuruldu"], x["cumle"]] for x in self.liste(SAHIP)["kurulum"]],
            [
                ["gmail", "Gmail", True, "Gmail bağlantısı kuruldu. Kullanıcılar hesabını bağlayabilir."],
                ["outlook", "Outlook", True, "Outlook bağlantısı kuruldu. Kullanıcılar hesabını bağlayabilir."],
                ["google-takvim", "Google Takvim", True, "Google Takvim bağlantısı kuruldu. Kullanıcılar hesabını bağlayabilir."],
                ["microsoft-takvim", "Microsoft Takvim", False, "Microsoft Takvim bağlantısı kurulmadı. Kurulumu sunucunun ayar sayfasında yapın."],
                ["google-kisiler", "Google Kişiler", False, "Google Kişiler bağlantısı kurulmadı. Kurulumu sunucunun ayar sayfasında yapın."],
                ["microsoft-kisiler", "Microsoft Kişiler", False, "Microsoft Kişiler bağlantısı kurulmadı. Kurulumu sunucunun ayar sayfasında yapın."],
            ],
        )
        for kullanici in (MUHASEBE, OPERASYON, LIDER, ORTAK):
            self.assertEqual(self.liste(kullanici)["kurulum"], [], kullanici)

    def test_hata_durumundaki_baglanti_yeniden_baglamayi_soyler(self):
        self.bagla("gmail", OPERASYON)
        baglanti._durumu_yaz("gmail", OPERASYON, {baglanti.ESITLEME_ALANI: "2026-11-17 16:05:00"})
        baglanti.hatali_yap("gmail", OPERASYON)
        satir = self.satir("gmail", OPERASYON)
        self.assertEqual(
            [satir[a] for a in ("durum", "cumle", "adres", "son_esitleme", "esitleme_cumlesi")],
            ["hata", "Gmail bağlantısı çalışmıyor. Hesabınızı yeniden bağlayın.", OPERASYON, "2026-11-17T16:05:00+03:00", "Son eşitleme 17 Kasım 2026 Salı günü saat 16.05 idi."],
        )
        durum, yanit = self.istek(OPERASYON, "POST", "crm/baglantilar/gmail/esitle")
        self.assertEqual([durum, yanit["kod"], yanit["mesaj"]], [409, "baglanti-hatali", "Gmail bağlantısı çalışmıyor. Hesabınızı yeniden bağlayın."])
        # Hata durumundaki hesap sayılmaz.
        self.assertEqual(self.liste(OPERASYON)["cumle"], "Henüz bağlı hesabınız yok.")
        self.bagla("gmail", OPERASYON)
        satir = self.satir("gmail", OPERASYON)
        self.assertEqual([satir["durum"], satir["cumle"]], ["bagli", "Gmail hesabınız bağlı."])

    def test_oturum_yoksa_401_doner(self):
        for yontem, yol in (("GET", "crm/baglantilar"), ("POST", "crm/baglantilar/gmail/baslat"), ("DELETE", "crm/baglantilar/gmail"), ("POST", "crm/baglantilar/gmail/esitle")):
            durum, yanit = self.istek("Guest", yontem, yol)
            self.assertEqual([durum, yanit["kod"]], [401, "oturum-yok"], yol)


class TestBaslatmaVeKaldirmaUcu(UcTesti):
    def test_baslatma_saglayicinin_yetki_adresini_doner(self):
        durum, yanit = self.istek(ORTAK, "POST", "crm/baglantilar/gmail/baslat", {"donus_yolu": "/crm/ayarlar/baglantilar"})
        self.assertEqual([durum, sorted(yanit), yanit["tur"]], [200, ["adres", "tur"], "gmail"])
        self.assertTrue(yanit["adres"].startswith(f"{YETKI_ADRESI}?"))
        # Kullanıcı onaylamadan hesap bağlanmaz.
        self.assertEqual(self.satir("gmail")["durum"], "bagli-degil")
        # Dönüş yolu sitenin içindeki yol olarak saklanır. Frappe'nin dönüş ucu kullanıcıyı bu yola gönderir.
        self.assertEqual(frappe.db.get_value("Token Cache", f"{self.uygulamalar['gmail']}-{ORTAK}", "success_uri"), "/crm/ayarlar/baglantilar")
        # Gövde boş olabilir.
        self.assertEqual(self.istek(ORTAK, "POST", "crm/baglantilar/gmail/baslat")[0], 200)
        self.assertIsNone(frappe.db.get_value("Token Cache", f"{self.uygulamalar['gmail']}-{ORTAK}", "success_uri"))

    def test_kurulmamis_baglanti_ve_bilinmeyen_tur_baslamaz(self):
        durum, yanit = self.istek(ORTAK, "POST", "crm/baglantilar/microsoft-takvim/baslat")
        self.assertEqual([durum, yanit["kod"], yanit["mesaj"]], [409, "baglanti-kurulmadi", "Yöneticiniz bu bağlantıyı henüz kurmadı."])
        durum, yanit = self.istek(ORTAK, "POST", "crm/baglantilar/yahoo/baslat")
        self.assertEqual([durum, yanit["kod"]], [404, "kayit-yok"])

    def test_donus_yolu_bu_sitenin_disina_cikamaz(self):
        kotu_yollar = [
            "https://kotu.example/x",
            "//kotu.example",
            "crm/ayarlar",
            "/\\kotu",
            "\\\\kotu.example",
            "/yol\\..\\kotu",
            "/a" * 101,
            "/yol\r\nLocation: https://kotu.example",
            "",
            7,
            ["/crm"],
        ]
        for yol in kotu_yollar:
            durum, yanit = self.istek(ORTAK, "POST", "crm/baglantilar/gmail/baslat", {"donus_yolu": yol})
            self.assertEqual([durum, yanit.get("kod"), yanit.get("mesaj")], [400, "donus-gecersiz", "Dönüş yolu bu sitenin içinde olmalı."], repr(yol))
        # Reddedilen istek hiçbir dönüş yolu kaydetmez. Sağlayıcıdan dönüş başka siteye gidemez.
        self.assertFalse(frappe.db.exists("Token Cache", f"{self.uygulamalar['gmail']}-{ORTAK}"))
        # Geçerli yoldan sonra gelen kötü yol eski kaydı da değiştirmez.
        self.istek(ORTAK, "POST", "crm/baglantilar/gmail/baslat", {"donus_yolu": "/panel/crm/ayarlar/baglantilar"})
        self.istek(ORTAK, "POST", "crm/baglantilar/gmail/baslat", {"donus_yolu": "//kotu.example"})
        self.assertEqual(frappe.db.get_value("Token Cache", f"{self.uygulamalar['gmail']}-{ORTAK}", "success_uri"), "/panel/crm/ayarlar/baglantilar")

    def test_onaydan_sonra_hesap_baglanir_adresi_ve_esitleme_cumlesi_yazar(self):
        self.bagla("gmail")
        gmail = self.satir("gmail")
        self.assertEqual(
            [gmail[a] for a in ("durum", "cumle", "adres", "son_esitleme", "esitleme_cumlesi")],
            ["bagli", "Gmail hesabınız bağlı.", ORTAK, "2026-11-18T09:30:00+03:00", "Son eşitleme 18 Kasım 2026 Çarşamba günü saat 09.30 idi."],
        )
        self.assertEqual(self.liste()["cumle"], "1 hesabınız bağlı.")
        # Hesap bağlıyken uç yine adres döner. Kullanıcı hesabını yeniden bağlayabilir.
        self.assertEqual(self.istek(ORTAK, "POST", "crm/baglantilar/gmail/baslat")[0], 200)

    def test_saglayicidan_donus_dis_istek_yapmaz_kurulum_arka_plan_isidir(self):
        # Kanca Frappe'nin dönüş ucunun içinde çalışır. Adres okuma ve posta kutusu kurulumu işe bırakılır.
        with patch.object(baglanti, "baglantiyi_kur") as kur, patch.object(baglanti.requests, "get") as dis_istek:
            self.bagla("gmail")
        kur.assert_called_once_with(tur="gmail", kullanici=ORTAK)
        dis_istek.assert_not_called()
        self.assertFalse(frappe.db.exists("Email Account", {"connected_user": ORTAK}))
        satir = self.satir("gmail")
        self.assertEqual([satir["durum"], satir["adres"]], ["bagli", None])
        # İş çalışınca adres yazılır ve posta kutusu kurulur.
        baglanti.baglantiyi_kur("gmail", ORTAK)
        self.assertEqual(self.satir("gmail")["adres"], ORTAK)
        self.assertTrue(frappe.db.exists("Email Account", {"connected_user": ORTAK, "enable_incoming": 1}))

    def test_baglanti_kullaniciya_ozeldir(self):
        self.bagla("google-takvim")
        self.assertEqual(self.satir("google-takvim", LIDER)["durum"], "bagli-degil")
        self.assertEqual(self.satir("google-takvim", SAHIP)["durum"], "bagli-degil")
        self.assertEqual(self.satir("google-takvim", ORTAK)["durum"], "bagli")
        # Başka kullanıcının kaldırma ve eşitleme isteği bu kullanıcının bağlantısına dokunmaz.
        for kullanici in (LIDER, SAHIP):
            durum, yanit = self.istek(kullanici, "DELETE", "crm/baglantilar/google-takvim")
            self.assertEqual([durum, yanit["durum"]], [200, "bagli-degil"])
            self.assertEqual(self.istek(kullanici, "POST", "crm/baglantilar/google-takvim/esitle")[0], 409)
            self.assertIsNone(yanit["adres"])
        self.assertEqual(self.satir("google-takvim", ORTAK)["durum"], "bagli")
        # Yanıtta başka kullanıcının adresi yoktur.
        self.assertNotIn(ORTAK, json.dumps(self.liste(SAHIP)))

    def test_muhasebe_de_kendi_hesabini_baglar(self):
        self.bagla("outlook", MUHASEBE)
        satir = self.satir("outlook", MUHASEBE)
        self.assertEqual([satir["durum"], satir["adres"]], ["bagli", MUHASEBE])

    def test_kaldirilan_baglanti_bagli_degil_olur_ve_uc_yinelenebilir(self):
        self.bagla("gmail")
        durum, yanit = self.istek(ORTAK, "DELETE", "crm/baglantilar/gmail")
        self.assertEqual(
            [durum, *(yanit[a] for a in ("tur", "durum", "cumle", "adres", "son_esitleme"))],
            [200, "gmail", "bagli-degil", "Gmail hesabınız bağlı değil.", None, None],
        )
        durum, yanit = self.istek(ORTAK, "DELETE", "crm/baglantilar/gmail")
        self.assertEqual([durum, yanit["durum"]], [200, "bagli-degil"])
        durum, yanit = self.istek(ORTAK, "DELETE", "crm/baglantilar/yahoo")
        self.assertEqual([durum, yanit["kod"]], [404, "kayit-yok"])
        # Kurulmamış bağlantıda da uç durumu döner.
        durum, yanit = self.istek(ORTAK, "DELETE", "crm/baglantilar/microsoft-takvim")
        self.assertEqual([durum, yanit["durum"]], [200, "kurulmadi"])


class TestEsitlemeUcu(UcTesti):
    def test_bagli_olmayan_hesap_esitlenmez(self):
        durum, yanit = self.istek(ORTAK, "POST", "crm/baglantilar/outlook/esitle")
        self.assertEqual([durum, yanit["kod"], yanit["mesaj"]], [409, "baglanti-yok", "Outlook hesabınız bağlı değil."])
        # Kurulmamış bağlantı da aynı yanıtı alır.
        durum, yanit = self.istek(ORTAK, "POST", "crm/baglantilar/microsoft-takvim/esitle")
        self.assertEqual([durum, yanit["kod"], yanit["mesaj"]], [409, "baglanti-yok", "Microsoft Takvim hesabınız bağlı değil."])
        durum, yanit = self.istek(ORTAK, "POST", "crm/baglantilar/yahoo/esitle")
        self.assertEqual([durum, yanit["kod"]], [404, "kayit-yok"])

    def test_esitleme_istegi_202_doner_ve_isi_siraya_koyar(self):
        self.bagla("gmail")
        self.sira.clear()
        durum, yanit = self.istek(ORTAK, "POST", "crm/baglantilar/gmail/esitle")
        self.assertEqual([durum, yanit["tur"], yanit["durum"]], [202, "gmail", "bagli"])
        self.assertEqual(self.sira, [("sales_partner_core.crm.baglanti.baglantiyi_esitle", {"tur": "gmail", "kullanici": ORTAK})])

    def test_esitleme_isi_posta_kutusunu_okur_ve_son_esitleme_zamanini_yazar(self):
        self.bagla("gmail")
        frappe.conf.sp_simdi = "2026-11-18 11:45:00"
        with patch("frappe.email.doctype.email_account.email_account.EmailAccount.receive") as oku:
            baglanti.baglantiyi_esitle("gmail", ORTAK)
        self.assertEqual(oku.call_count, 1)
        satir = self.satir("gmail")
        self.assertEqual(
            [satir["son_esitleme"], satir["esitleme_cumlesi"]],
            ["2026-11-18T11:45:00+03:00", "Son eşitleme 18 Kasım 2026 Çarşamba günü saat 11.45 idi."],
        )

    def test_saglayici_belirteci_geri_cevirirse_durum_hata_olur(self):
        class AuthenticationError(Exception):
            pass

        self.bagla("gmail")
        yol = "frappe.email.doctype.email_account.email_account.EmailAccount.receive"
        # Ağ hatası bağlantıyı hata durumuna almaz. Yalnız hata kaydı açılır.
        with patch(yol, side_effect=ConnectionError("ağ yok")):
            baglanti.baglantiyi_esitle("gmail", ORTAK)
        self.assertEqual(self.satir("gmail")["durum"], "bagli")
        with patch(yol, side_effect=AuthenticationError("izin geri alındı")):
            baglanti.baglantiyi_esitle("gmail", ORTAK)
        self.assertEqual(self.satir("gmail")["durum"], "hata")

    def test_yalniz_izin_geri_alininca_baglanti_hataya_duser(self):
        """Ağ hatası ya da süresi dolan istemci şifresi kullanıcının iznini bozmaz. Kullanıcı yeniden bağlanmamalıdır."""
        from oauthlib.oauth2 import InvalidClientError, InvalidGrantError

        self.bagla("outlook")
        kayit = f"{baglanti.uygulama_adi('outlook', self.b.proje)}-{ORTAK}"
        frappe.db.set_value("Token Cache", kayit, {"expires_in": 0, "modified": "2020-01-01 00:00:00"}, update_modified=False)
        yenile = "requests_oauthlib.OAuth2Session.refresh_token"
        for gecici in (requests.Timeout(), requests.ConnectionError(), InvalidClientError(), ValueError("HTML yanıtı")):
            with patch(yenile, side_effect=gecici), self.assertRaises(baglanti.BelirtecYenilenemedi) as h:
                baglanti.belirtec("outlook", ORTAK)
            self.assertFalse(baglanti.yetki_hatasi_mi(h.exception))
            self.assertEqual(self.satir("outlook")["durum"], "bagli", gecici)
        with patch(yenile, side_effect=InvalidGrantError()):
            self.assertIsNone(baglanti.belirtec("outlook", ORTAK))
        self.assertEqual(self.satir("outlook")["durum"], "hata")

    def test_suresi_dolan_belirtec_yenilenir(self):
        self.bagla("outlook")
        kayit = f"{baglanti.uygulama_adi('outlook', self.b.proje)}-{ORTAK}"
        frappe.db.set_value("Token Cache", kayit, {"expires_in": 0, "modified": "2020-01-01 00:00:00"}, update_modified=False)
        yeni = {"access_token": "yeni-belirtec", "expires_in": 3600, "token_type": "Bearer"}
        with patch("requests_oauthlib.OAuth2Session.refresh_token", return_value=yeni) as yenile, patch.object(frappe.db, "commit", lambda: None):
            self.assertEqual(baglanti.belirtec("outlook", ORTAK).get_password("access_token"), "yeni-belirtec")
        self.assertTrue(yenile.call_args.kwargs["timeout"])

    def test_ilk_esitleme_acik_gorevleri_takvime_yazar(self):
        self.bagla("google-takvim")
        takvim = frappe.db.get_value("Google Calendar", {"user": ORTAK}, "name")
        frappe.db.set_value("Google Calendar", takvim, "google_calendar_id", "ornek-takvim")
        servis = MagicMock()
        servis.events.return_value.insert.return_value.execute.return_value = {"id": "google-etkinlik"}
        cekme = "frappe.integrations.doctype.google_calendar.google_calendar.sync_events_from_google_calendar"
        with patch(GOOGLE, side_effect=lambda ad: (servis, frappe.get_doc("Google Calendar", takvim))), patch(cekme) as cek:
            baglanti.baglantiyi_esitle("google-takvim", ORTAK)
        # Örnek ortağın 9 açık görevi vardır. Kaynak: `crmIsCizelgesi.test.ts`, görev panosundaki açık görevler.
        acik = [g for g in self.gorevler() if g["durum"] == "acik"]
        self.assertEqual(len(acik), 9)
        self.assertEqual(frappe.db.count("Event", {"reference_doctype": "CRM Task", "owner": ORTAK}), 9)
        self.assertEqual(servis.events.return_value.insert.call_count, 9)
        cek.assert_called_once_with(takvim)


class TestEpostaGecmisi(UcTesti):
    """E-postalar kaydın geçmişine düşer. Olay `eposta` alanında yönü, kutuyu, göndereni ve alıntıyı taşır."""

    def test_baglanti_yokken_gecmiste_posta_kutusu_iletisi_yoktur(self):
        self.assertEqual(self.postalar(ORTAK, "crm/adaylar/ADY-0001"), [])
        self.assertEqual(self.postalar(ORTAK, "crm/firsatlar/FRS-0001"), [])
        durum, yanit = self.istek(ORTAK, "GET", "crm/adaylar/ADY-0001")
        self.assertTrue(all("eposta" in h for h in yanit["hareketler"]))

    def test_gelen_ve_giden_eposta_adayin_ve_firsatin_gecmisinde_etiketiyle_yazar(self):
        self.bagla("gmail")
        self.ornek_postalar()
        aday = self.postalar(ORTAK, "crm/adaylar/ADY-0001")
        self.assertEqual(
            [[h["tur"], h["cumle"], h["eposta"]["etiket"], h["eposta"]["kutu_adi"]] for h in aday],
            [
                ["eposta", "Müşteri e-postanızı yanıtladı.", "Gelen e-posta", "Gmail"],
                ["eposta", "Posta kutunuzdan e-posta gönderdiniz.", "Giden e-posta", "Gmail"],
            ],
        )
        self.assertEqual(
            aday[0]["eposta"],
            {
                "yon": "gelen",
                "etiket": "Gelen e-posta",
                "kutu_adi": "Gmail",
                "gonderen": "Ayşe Korkmaz (aday01@ornek.test)",
                "konu": "Ynt: Fiyat listemiz",
                # Alıntı düz metindir. HTML etiketleri ve betik atılır.
                "alinti": "Teşekkür ederim. Listeyi inceledim. Perşembe günü görüşebilir miyiz?",
            },
        )
        self.assertEqual(aday[0]["ozet"], "Ynt: Fiyat listemiz")
        self.assertEqual([aday[1]["eposta"]["yon"], aday[1]["eposta"]["gonderen"]], ["giden", f"Seda Özdemir ({ORTAK})"])
        self.assertEqual(aday[1]["eposta"]["alinti"], "Merhaba, konuştuğumuz fiyat listesini ekte bulabilirsiniz.")
        firsat = self.postalar(ORTAK, "crm/firsatlar/FRS-0001")
        self.assertEqual(len(firsat), 2)
        self.assertEqual(firsat[0]["eposta"]["gonderen"], "Selin Akın (kisi01@ornek.test)")
        # Giden e-posta bildirim üretmez. Gelen e-posta temsilciye bildirilir.
        durum, bildirimler = self.istek(ORTAK, "GET", "crm/bildirimler")
        self.assertEqual(len([s for s in bildirimler["okunmamis"] if s["tur"] == "musteri-yaniti"]), 2)

    def test_alinti_en_cok_200_harftir_ve_tam_metin_saklanmaz(self):
        self.bagla("gmail")
        self.eposta_ekle("gmail", "gelen", "aday01@ornek.test", "Uzun ileti", "<p>" + "çok uzun metin " * 60 + "</p>")
        ilk = self.postalar(ORTAK, "crm/adaylar/ADY-0001")[0]
        self.assertEqual(len(ilk["eposta"]["alinti"]), 200)
        self.assertNotIn("<", ilk["eposta"]["alinti"])
        self.assertEqual(max(len(s.posta_alintisi or "") for s in frappe.get_all("SP CRM Hareket", fields=["posta_alintisi"], limit=5000)), 200)

    def test_firsatin_epostalari_kisinin_ve_kurumun_gecmisinde_de_gorunur(self):
        self.bagla("outlook")
        self.ornek_postalar("outlook")
        for yol in ("crm/kisiler/KSI-0001", "crm/kurumlar/KRM-0001"):
            self.assertEqual(
                [[h["eposta"]["yon"], h["eposta"]["kutu_adi"], h["kayit_kodu"]] for h in self.postalar(ORTAK, yol)],
                [["gelen", "Outlook", "FRS-0001"], ["giden", "Outlook", "FRS-0001"]],
                yol,
            )

    def test_baska_kullanici_ayni_olayi_siz_demeden_okur(self):
        self.bagla("gmail")
        self.ornek_postalar()
        aday = self.postalar(SAHIP, "crm/adaylar/ADY-0001")
        self.assertEqual([h["cumle"] for h in aday], ["Müşteri e-postayı yanıtladı.", "Seda Özdemir posta kutusundan e-posta gönderdi."])

    def test_baglanti_kaldirilinca_eski_epostalar_gecmiste_kalir(self):
        self.bagla("gmail")
        self.ornek_postalar()
        self.istek(ORTAK, "DELETE", "crm/baglantilar/gmail")
        self.assertEqual(len(self.postalar(ORTAK, "crm/adaylar/ADY-0001")), 2)

    def test_elle_yazilan_eposta_gorusmesi_posta_kutusu_etiketi_tasimaz(self):
        govde = {"kayit_turu": "aday", "kayit_kodu": "ADY-0001", "alanlar": {"tur": "eposta", "ozet": "Fiyatı yazdım."}}
        durum, yanit = self.istek(ORTAK, "POST", "crm/hareketler", govde)
        self.assertEqual([durum, yanit["eposta"]], [201, None])
        ilk = self.istek(ORTAK, "GET", "crm/adaylar/ADY-0001")[1]["hareketler"][0]
        self.assertEqual([ilk["tur"], ilk["cumle"], ilk["eposta"]], ["eposta", "E-posta gönderdiniz.", None])

    def test_eposta_yalniz_kaydin_kapsaminda_gorunur(self):
        from sales_partner_core.crm.test_gelen_eposta import BASKA_ORTAK

        self.bagla("gmail")
        self.ornek_postalar()
        # Başka ortak kaydı göremez. E-postayı da göremez.
        durum, _ = self.istek(BASKA_ORTAK, "GET", "crm/adaylar/ADY-0001")
        self.assertEqual(durum, 404)
        # Kutunun sahibi başka ortağın müşterisine yazarsa e-posta o ortağın kaydına yazılmaz.
        once = frappe.db.count("SP CRM Hareket")
        bildirim_once = frappe.db.count("SP CRM Bildirim", {"tur": "musteri-yaniti"})
        self.eposta_ekle("gmail", "giden", "aday11@ornek.test", "Başkasının müşterisi", "<p>Merhaba</p>")
        self.assertEqual(frappe.db.count("SP CRM Hareket"), once)
        # Gelen e-posta da yalnız kutunun sahibinin kaydına yazılır. Başka ortağın adayı bu kutudan haber almaz.
        self.eposta_ekle("gmail", "gelen", "aday11@ornek.test", "Gizli konu", "<p>Gizli metin</p>")
        # Bilgi satırındaki başka kullanıcı da e-postayı kendi kaydına çekemez.
        self.eposta_ekle("gmail", "gelen", "aday11@ornek.test", "Gizli konu", "<p>Gizli metin</p>", cc=BASKA_ORTAK)
        # Frappe'nin bağı başka ortağın kaydını gösterse de sonuç değişmez.
        yabanci = frappe.db.get_value("CRM Lead", {"email": "aday11@ornek.test"}, "name")
        self.assertTrue(yabanci)
        bag = {"reference_doctype": "CRM Lead", "reference_name": yabanci}
        self.eposta_ekle("gmail", "gelen", "aday11@ornek.test", "Gizli konu", "<p>Gizli metin</p>", **bag)
        self.assertEqual(frappe.db.count("SP CRM Hareket"), once)
        self.assertEqual(frappe.db.count("SP CRM Bildirim", {"tur": "musteri-yaniti"}), bildirim_once)
        # İkinci projenin kullanıcısı birinci projenin e-postasını göremez.
        ikinci = sinama.ikinci_proje_kur()
        for kullanici in ikinci.values():
            durum, yanit = self.istek(kullanici, "GET", "crm/adaylar/ADY-0001")
            self.assertEqual(durum, 404)
            self.assertNotIn("Fiyat listemiz", json.dumps(yanit, ensure_ascii=False))


class TestGorevTakvimdeMi(UcTesti):
    def googlea_yazildi(self):
        """Google'ın bütün görevleri kabul ettiği durumu kurar."""
        frappe.set_user("Administrator")
        for ad in frappe.get_all("CRM Task", pluck="name", limit=0):
            frappe.get_doc(
                {
                    "doctype": "Event",
                    "subject": "Görev",
                    "starts_on": "2026-11-20 00:00:00",
                    "all_day": 1,
                    "event_type": "Private",
                    "reference_doctype": "CRM Task",
                    "reference_docname": ad,
                    baglanti.ETKINLIK_ISARETI: 1,
                    "google_calendar_event_id": f"google-{ad}",
                }
            ).insert(ignore_permissions=True)

    def test_takvim_bagli_degilken_gorev_takvimde_degildir(self):
        gorevler = self.gorevler()
        self.assertGreater(len(gorevler), 0)
        for g in gorevler:
            self.assertEqual([g["takvimde"], g["takvim_cumlesi"]], [False, None])

    def test_sorumlu_takvimini_baglayinca_gorevleri_takvime_yazilir(self):
        self.bagla("google-takvim")
        for g in self.gorevler():
            # Google kaydı henüz almadı. Ekran "yazıldı" demez. Biten görev takvime sonradan yazılmaz.
            beklenen = "Bu görev henüz Google Takvim hesabınıza yazılmadı." if g["durum"] == "acik" else None
            self.assertEqual([g["takvimde"], g["takvim_cumlesi"]], [False, beklenen])
        self.googlea_yazildi()
        for g in self.gorevler():
            self.assertEqual([g["takvimde"], g["takvim_cumlesi"]], [True, "Bu görev Google Takvim hesabınıza yazıldı."])
        aday = self.istek(ORTAK, "GET", "crm/adaylar/ADY-0001")[1]
        self.assertTrue(aday["gorevler"][0]["takvimde"])

    def test_iki_takvim_bagliysa_cumle_ikisini_de_soyler(self):
        self.uygulama_kur("microsoft-takvim")
        self.bagla("google-takvim")
        self.bagla("microsoft-takvim")
        self.googlea_yazildi()
        self.assertEqual(
            {g["takvim_cumlesi"] for g in self.gorevler() if g["durum"] == "acik"},
            {"Bu görev Google Takvim hesabınıza yazıldı. Bu görev henüz Microsoft Takvim hesabınıza yazılmadı."},
        )
        frappe.db.sql("update `tabCRM Task` set sp_ms_etkinlik = name")
        self.assertEqual(
            {g["takvim_cumlesi"] for g in self.gorevler()}, {"Bu görev Google Takvim ve Microsoft Takvim hesabınıza yazıldı."}
        )

    def test_baska_kullanici_gorevin_sorumlusunun_takviminde_oldugunu_okur(self):
        self.bagla("google-takvim")
        bekleyen = next(g for g in self.gorevler(SAHIP) if g["kod"] == "GRV-0001")
        self.assertEqual([bekleyen["takvimde"], bekleyen["takvim_cumlesi"]], [False, "Bu görev henüz sorumlusunun takvimine yazılmadı."])
        self.googlea_yazildi()
        liste = self.gorevler(SAHIP)
        ortaginki = next(g for g in liste if g["kod"] == "GRV-0001")
        self.assertEqual([ortaginki["takvimde"], ortaginki["takvim_cumlesi"]], [True, "Bu görev sorumlusunun takvimine yazıldı."])
        # Takvimini bağlamayan sorumlunun görevi takvimde değildir.
        self.assertTrue(any(not g["takvimde"] for g in liste))

    def test_posta_kutusu_baglantisi_gorevi_takvime_yazmaz(self):
        self.bagla("gmail")
        self.assertTrue(all(not g["takvimde"] for g in self.gorevler()))

    def test_takvim_kaldirilinca_ve_hata_durumunda_gorev_takvimden_cikar(self):
        self.bagla("google-takvim")
        baglanti.hatali_yap("google-takvim", ORTAK)
        self.assertTrue(all(not g["takvimde"] for g in self.gorevler()))
        self.bagla("google-takvim")
        self.googlea_yazildi()
        self.assertTrue(all(g["takvimde"] for g in self.gorevler()))
        self.istek(ORTAK, "DELETE", "crm/baglantilar/google-takvim")
        self.assertTrue(all(not g["takvimde"] for g in self.gorevler()))
        # Takvim kaydındaki yenileme belirtecinin kopyası da silinir.
        takvim = frappe.db.get_value("Google Calendar", {"user": ORTAK}, "name")
        self.assertFalse(frappe.get_doc("Google Calendar", takvim).get_password("refresh_token", False))

    def test_yeni_gorev_ve_degisen_gorev_de_takvim_alanlarini_tasir(self):
        self.bagla("microsoft-takvim") if "microsoft-takvim" in self.uygulamalar else None
        govde = {"kayit_turu": "aday", "kayit_kodu": "ADY-0007", "alanlar": GOREV_ALANLARI}
        durum, yeni = self.istek(ORTAK, "POST", "crm/gorevler", govde)
        self.assertEqual([durum, yeni["takvimde"], yeni["takvim_cumlesi"]], [201, False, None])
        durum, degisen = self.istek(ORTAK, "PATCH", f"crm/gorevler/{yeni['kod']}", {"durum": "tamamlandi", "surum": yeni["surum"]})
        self.assertEqual([durum, "takvimde" in degisen, "takvim_cumlesi" in degisen], [200, True, True])
