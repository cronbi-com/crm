"""Çıkış ve “Hesabım” uçlarının gerçek HTTP testleri.

Kabul cümlesi: Kullanıcı “Çıkış yapın” düğmesine basınca sunucudaki tarayıcı oturumu da kapanır.
Sonraki “Giriş yapın” parola ister. Biletsiz istek kimseyi çıkarmaz.
Kişi yalnız kendi adını, telefonunu ve parolasını değiştirir.

Testler çalışan sunucuya gider. Kullanıcıları ve OAuth istemcisini kendileri açar ve siler.
"""

import secrets

import frappe
import requests
from frappe.tests.utils import FrappeTestCase

from sales_partner_core import cikis
from sales_partner_core.crm.test_frappe_yollari_http import (
    ADRES,
    KENDI_UCU,
    SURE,
    Oturum,
    gecici_kayitlari_supur,
    gecici_kullanici,
)

EKRAN = "https://ekran.ornek.test/giris"
ISTEMCI_ADI = "Çıkış testi ekranı"
YETKI = "/api/method/frappe.integrations.oauth2.authorize"
BELIRTEC = "/api/method/frappe.integrations.oauth2.get_token"
TAMAMLA = "/api/method/sales_partner_core.cikis.tamamla"
YENI_PAROLA = "uzun-Bir-deneme-73-cumlesi"


def istemcileri_sil() -> None:
    for ad in frappe.get_all("OAuth Client", filters={"app_name": ISTEMCI_ADI}, pluck="name"):
        for tablo in ("OAuth Bearer Token", "OAuth Authorization Code"):
            frappe.db.delete(tablo, {"client": ad})
        frappe.delete_doc("OAuth Client", ad, force=True, ignore_permissions=True)


class OAuthTesti(FrappeTestCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        gecici_kayitlari_supur()
        istemcileri_sil()
        cls.istemci = frappe.get_doc(
            {
                "doctype": "OAuth Client",
                "app_name": ISTEMCI_ADI,
                "scopes": "all openid",
                "redirect_uris": f"{EKRAN} https://ikinci.ornek.test/giris",
                "default_redirect_uri": EKRAN,
                "grant_type": "Authorization Code",
                "response_type": "Code",
                "skip_authorization": 1,
            }
        ).insert(ignore_permissions=True).name
        frappe.db.commit()

    @classmethod
    def tearDownClass(cls):
        frappe.db.rollback()
        frappe.set_user("Administrator")
        istemcileri_sil()
        frappe.db.commit()
        gecici_kayitlari_supur()
        super().tearDownClass()

    def tearDown(self):
        frappe.db.rollback()
        frappe.set_user("Administrator")

    def oku(self, tablo, suzgec, alan):
        # Sunucu ayrı bir işlemde yazar. Açık işlem kapanmadan yeni değer görünmez.
        frappe.db.rollback()
        return frappe.db.get_value(tablo, suzgec, alan)

    def yetki_iste(self, tarayici: requests.Session) -> requests.Response:
        """“Giriş yapın” düğmesinin gittiği adres."""
        sorgu = {"client_id": self.istemci, "redirect_uri": EKRAN, "response_type": "code", "scope": "all openid", "state": "durum"}
        return tarayici.get(f"{ADRES}{YETKI}", params=sorgu, timeout=SURE, allow_redirects=False)

    def belirtec_al(self, eposta: str) -> dict:
        """Ekranın girişte aldığı belirteç satırını açar. İki projeli sitede giriş adresi kapalıdır, satır bu yüzden doğrudan yazılır."""
        frappe.db.rollback()
        satir = frappe.get_doc(
            {
                "doctype": "OAuth Bearer Token",
                "client": self.istemci,
                "user": eposta,
                "scopes": "all openid",
                "access_token": secrets.token_urlsafe(24),
                "refresh_token": secrets.token_urlsafe(24),
                "expires_in": 3600,
                "expiration_time": frappe.utils.add_to_date(None, hours=1, as_datetime=True),
                "status": "Active",
            }
        ).insert(ignore_permissions=True)
        frappe.db.commit()
        return {"access_token": satir.access_token, "refresh_token": satir.refresh_token}

    def uc(self, erisim: str | None, yontem: str, yol: str, govde=None) -> requests.Response:
        """Ekranın yaptığı gibi çerezsiz ve belirteçle istek gönderir."""
        basliklar = {"Host": frappe.local.site, **({"Authorization": f"Bearer {erisim}"} if erisim else {})}
        return requests.request(yontem, f"{ADRES}{KENDI_UCU}", params={"yol": yol}, json=govde, headers=basliklar, timeout=SURE)

    def tamamla(self, tarayici: requests.Session, **sorgu) -> requests.Response:
        sorgu = {"istemci": self.istemci, "donus": EKRAN, **sorgu}
        return tarayici.get(f"{ADRES}{TAMAMLA}", params=sorgu, timeout=SURE, allow_redirects=False)

    def girisli(self, tarayici: requests.Session) -> str:
        yanit = tarayici.get(f"{ADRES}/api/method/frappe.auth.get_logged_user", timeout=SURE)
        return yanit.json().get("message") if yanit.status_code == 200 else "Guest"

    def kisi(self) -> tuple[str, Oturum, dict]:
        eposta, parola = gecici_kullanici("ortak", "Sales User")
        o = Oturum(eposta, parola)
        o.parola = parola
        return eposta, o, self.belirtec_al(eposta)


class TestCikis(OAuthTesti):
    def test_cikis_sunucu_oturumunu_kapatir_ve_yeniden_giris_parola_ister(self):
        eposta, o, b = self.kisi()
        self.assertEqual(self.girisli(o.s), eposta)
        baslat = self.uc(b["access_token"], "POST", "oturum/cikis")
        self.assertEqual(baslat.status_code, 200, baslat.text[:200])
        bilet = baslat.json()["bilet"]

        # Erişim ve yenileme belirteci hemen ölür.
        self.assertEqual(self.uc(b["access_token"], "GET", "oturum").status_code, 401)
        yenile = requests.post(
            f"{ADRES}{BELIRTEC}",
            data={"grant_type": "refresh_token", "refresh_token": b["refresh_token"], "client_id": self.istemci},
            headers={"Host": frappe.local.site},
            timeout=SURE,
        )
        self.assertNotIn("access_token", yenile.text)

        # Bilet daha kullanılmadı. Sunucu oturumu bu yüzden açıktır.
        self.assertEqual(self.girisli(o.s), eposta)
        son = self.tamamla(o.s, bilet=bilet)
        self.assertEqual([son.status_code, son.headers["Location"]], [303, f"{EKRAN}?cikis=tamam"])
        self.assertEqual([son.headers["Cache-Control"], son.headers["Referrer-Policy"]], ["no-store", "no-referrer"])
        self.assertEqual(self.girisli(o.s), "Guest")
        frappe.db.rollback()
        self.assertEqual(frappe.db.count("Sessions", {"user": eposta}), 0)

        yetki = self.yetki_iste(o.s)
        self.assertTrue(yetki.headers["Location"].startswith("/login?"), yetki.headers["Location"])

    def test_bilet_yalniz_bu_tarayicinin_oturumunu_kapatir(self):
        eposta, o, b = self.kisi()
        oteki = Oturum(eposta, o.parola)
        self.tamamla(o.s, bilet=self.uc(b["access_token"], "POST", "oturum/cikis").json()["bilet"])
        self.assertEqual([self.girisli(o.s), self.girisli(oteki.s)], ["Guest", eposta])

    def test_biletsiz_ve_uydurma_istek_kimseyi_cikarmaz(self):
        eposta, o, _ = self.kisi()
        for bilet in (None, "", "uydurma", "a" * 43, "../../x", "ü" * 43):
            yanit = self.tamamla(o.s, **({} if bilet is None else {"bilet": bilet}))
            self.assertEqual(yanit.status_code, 303, bilet)
            self.assertTrue(yanit.headers["Location"].startswith(f"{EKRAN}?cikis=yarim#bilet="), yanit.headers["Location"])
            self.assertEqual(self.girisli(o.s), eposta, bilet)

    def test_bilet_tek_kullanimliktir(self):
        eposta, o, b = self.kisi()
        bilet = self.uc(b["access_token"], "POST", "oturum/cikis").json()["bilet"]
        self.tamamla(o.s, bilet=bilet)
        yeni = Oturum(eposta, o.parola)
        yanit = self.tamamla(yeni.s, bilet=bilet)
        self.assertIn("cikis=yarim", yanit.headers["Location"])
        self.assertEqual(self.girisli(yeni.s), eposta)

    def test_suresi_dolan_bilet_calismaz(self):
        eposta, o, b = self.kisi()
        bilet = self.uc(b["access_token"], "POST", "oturum/cikis").json()["bilet"]
        anahtar = cikis.bilet_anahtari(bilet)
        kalan = frappe.cache.ttl(anahtar)
        self.assertTrue(0 < kalan <= cikis.BILET_SURESI, kalan)
        frappe.cache.pexpire(anahtar, 1)
        self.assertIn("cikis=yarim", self.tamamla(o.s, bilet=bilet).headers["Location"])
        self.assertEqual(self.girisli(o.s), eposta)

    def test_tarayicida_baska_hesap_aciksa_o_hesap_sorulmadan_kapanmaz(self):
        eposta, o, b = self.kisi()
        oteki_eposta, oteki_parola = gecici_kullanici("ortak", "Sales User")
        # Kişi aynı tarayıcıda sunucuya başka hesapla girdi. Ekran hâlâ ilk hesapla açık.
        oteki = Oturum(oteki_eposta, oteki_parola)
        yanit = self.tamamla(oteki.s, bilet=self.uc(b["access_token"], "POST", "oturum/cikis").json()["bilet"])
        adres = yanit.headers["Location"]
        self.assertTrue(adres.startswith(f"{EKRAN}?cikis=baska-hesap#bilet="), adres)
        self.assertNotIn(oteki_eposta, adres)
        self.assertEqual(self.girisli(oteki.s), oteki_eposta)
        # Kişi ekranda onaylar. Yeni bilet yalnız açık olan hesabı kapatır.
        yeni_bilet = adres.split("#bilet=")[1]
        self.assertEqual(self.tamamla(oteki.s, bilet=yeni_bilet).headers["Location"], f"{EKRAN}?cikis=tamam")
        self.assertEqual(self.girisli(oteki.s), "Guest")

    def test_yalniz_kayitli_ekran_adresine_doner(self):
        eposta, o, b = self.kisi()
        bilet = self.uc(b["access_token"], "POST", "oturum/cikis").json()["bilet"]
        for sorgu in (
            {"donus": "https://kotu.ornek.test/giris"},
            {"donus": f"{EKRAN}/../baska"},
            {"donus": f"{EKRAN}?a=1"},
            {"donus": "//kotu.ornek.test/giris"},
            {"istemci": "olmayan"},
            {"istemci": ""},
        ):
            yanit = self.tamamla(o.s, bilet=bilet, **sorgu)
            self.assertEqual([yanit.status_code, yanit.headers.get("Location")], [400, None], sorgu)
        # Reddedilen istek bileti harcamaz ve kimseyi çıkarmaz.
        self.assertEqual(self.girisli(o.s), eposta)
        ikinci = self.tamamla(o.s, bilet=bilet, donus="https://ikinci.ornek.test/giris")
        self.assertEqual(ikinci.headers["Location"], "https://ikinci.ornek.test/giris?cikis=tamam")

    def test_oturumu_olmayan_tarayici_cikmis_sayilir(self):
        bos = requests.Session()
        bos.headers["Host"] = frappe.local.site
        self.assertEqual(self.tamamla(bos).headers["Location"], f"{EKRAN}?cikis=tamam")

    def test_cikis_belirtec_ister(self):
        _, o, _ = self.kisi()
        self.assertEqual(self.uc(None, "POST", "oturum/cikis").status_code, 401)
        # Çerezli istek bilet alamaz. Bilet yalnız ekranın belirteciyle verilir.
        cerezli = o.yaz("POST", KENDI_UCU, govde={}, sorgu={"yol": "oturum/cikis"})
        self.assertEqual([cerezli.status_code, cerezli.json()["kod"]], [400, "belirtec-gerekli"])

    def test_cikis_kancasi_bu_oturumun_bildirim_cihazini_siler(self):
        from sales_partner_core.crm import anlik_bildirim

        eposta, o, b = self.kisi()
        frappe.db.rollback()
        cihaz = frappe.get_doc(
            {
                "doctype": anlik_bildirim.TABLO,
                "ozet": frappe.generate_hash(length=64),
                "kullanici": eposta,
                "cihaz_adi": "Test",
                "adres": "https://fcm.googleapis.com/test",
                "acik_anahtar": "a",
                "gizli": "g",
                "oturum_ozeti": anlik_bildirim._ozet(o.s.cookies["sid"]),
            }
        ).insert(ignore_permissions=True)
        frappe.db.commit()
        self.tamamla(o.s, bilet=self.uc(b["access_token"], "POST", "oturum/cikis").json()["bilet"])
        self.assertFalse(self.oku(anlik_bildirim.TABLO, cihaz.name, "name"))


class TestHesabimHttp(OAuthTesti):
    def test_parola_degisir_ve_oteki_cihazlar_kapanir(self):
        eposta, o, b = self.kisi()
        oteki = self.belirtec_al(eposta)
        yanit = self.uc(b["access_token"], "POST", "hesabim/parola", {"mevcut": o.parola, "yeni": YENI_PAROLA})
        self.assertEqual(yanit.status_code, 200, yanit.text[:200])
        self.assertNotIn(YENI_PAROLA, yanit.text)
        # Bu ekran açık kalır. Öteki belirteç ve bütün çerez oturumları kapanır.
        self.assertEqual(self.uc(b["access_token"], "GET", "hesabim").status_code, 200)
        self.assertEqual(self.uc(oteki["access_token"], "GET", "hesabim").status_code, 401)
        self.assertEqual(self.girisli(o.s), "Guest")
        giris = lambda p: requests.post(  # noqa: E731
            f"{ADRES}/api/method/login", json={"usr": eposta, "pwd": p}, headers={"Host": frappe.local.site}, timeout=SURE
        ).status_code
        self.assertEqual([giris(o.parola), giris(YENI_PAROLA)], [401, 200])

    def test_parola_hicbir_kayda_yazilmaz(self):
        _, o, b = self.kisi()
        yanlis = "yanlis-Parola-izi-9164"
        self.assertEqual(self.uc(b["access_token"], "POST", "hesabim/parola", {"mevcut": yanlis, "yeni": YENI_PAROLA}).status_code, 400)
        self.assertEqual(self.uc(b["access_token"], "POST", "hesabim/parola", {"mevcut": o.parola, "yeni": YENI_PAROLA}).status_code, 200)
        frappe.db.rollback()
        for tablo, alanlar in {
            "Error Log": ("error", "method"),
            "Activity Log": ("subject", "content"),
            "SP Denetim Kaydi": ("ozet", "veri"),
            "Version": ("data",),
        }.items():
            for alan in alanlar:
                for iz in (yanlis, YENI_PAROLA, o.parola):
                    self.assertFalse(frappe.get_all(tablo, filters={alan: ("like", f"%{iz}%")}, limit=1), f"{tablo}.{alan}")

    def test_diger_cihazlardan_cikinca_yalniz_bu_ekran_acik_kalir(self):
        eposta, o, b = self.kisi()
        oteki = self.belirtec_al(eposta)
        baskasi, _, baskasinin = self.kisi()
        yanit = self.uc(b["access_token"], "POST", "hesabim/diger-oturumlar/kapat")
        self.assertEqual(yanit.status_code, 204, yanit.text[:200])
        self.assertEqual(self.uc(b["access_token"], "GET", "hesabim").json()["eposta"], eposta)
        self.assertEqual(self.uc(oteki["access_token"], "GET", "hesabim").status_code, 401)
        self.assertEqual(self.girisli(o.s), "Guest")
        # Başka kişinin oturumuna dokunulmaz.
        self.assertEqual(self.uc(baskasinin["access_token"], "GET", "hesabim").json()["eposta"], baskasi)
