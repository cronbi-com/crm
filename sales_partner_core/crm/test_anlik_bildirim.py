"""Anlık bildirimin testleri. Hiçbir test bildirim servisine gerçek istek göndermez.

Kabul cümlesi: Kullanıcı bildirimi kendi cihazında açar. CRM kapalıyken bildirim o cihaza gelir. İçeriği yalnız
o cihaz okur. Cihaz başkasına geçince ya da kullanıcı çıkınca bildirim o cihaza artık gitmez.
"""

import json
from unittest.mock import patch

import frappe
import jwt
import requests
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from frappe.tests.utils import FrappeTestCase
from frappe.utils.password import get_decrypted_password, update_password

from sales_partner_core import sinama
from sales_partner_core.crm import anlik_bildirim as anlik
from sales_partner_core.crm import anlik_sifre as sifre
from sales_partner_core.crm.test_crm import LIDER, ORTAK, CrmTesti

KOK = "crm/anlik-bildirim"
APPLE = "https://web.push.apple.com/QGornek"
GOOGLE = "https://fcm.googleapis.com/fcm/send/ornek:APA91"


class Yanit:
    def __init__(self, kod: int):
        self.status_code = kod


class TestSifre(FrappeTestCase):
    def test_standardin_ornegi_ayni_sonucu_verir(self):
        """RFC 8291, 5. bölümdeki örnek."""
        sonuc = sifre.sifrele(
            b"When I grow up, I want to be a watermelon",
            "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
            "BTBZMqHH6r4Tts7J_aSIgg",
            gecici=sifre.ozel_anahtar("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"),
            tuz=sifre.b64_coz("DGv6ra1nlYgDCS1FRnbzlw"),
        )
        self.assertEqual(
            sifre.b64(sonuc),
            "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_"
            "yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
        )

    def test_imza_yalniz_o_servis_icin_ve_12_saat_gecerlidir(self):
        acik, ozel = sifre.anahtar_uret()
        baslik = sifre.imza_basligi(APPLE, acik, ozel, "https://ornek.com")
        belirtec = baslik.removeprefix("vapid t=").split(",")[0]
        icerik = jwt.decode(belirtec, sifre.ozel_anahtar(ozel).public_key(), algorithms=["ES256"], audience="https://web.push.apple.com")
        self.assertEqual(icerik["sub"], "https://ornek.com")
        self.assertTrue(baslik.endswith(f"k={acik}"))

    def test_uzun_metin_gonderilmez(self):
        acik, _ = sifre.anahtar_uret()
        with self.assertRaises(ValueError):
            sifre.sifrele(b"a" * (sifre.EN_UZUN_METIN + 1), acik, sifre.b64(b"0" * 16))


class AnlikTesti(CrmTesti):
    def setUp(self):
        super().setUp()
        anlik.anahtari_kur()
        frappe.db.delete(anlik.TABLO)
        self.cihaz_ozel = ec.generate_private_key(sifre.EGRI)
        self.gizli = sifre.b64(b"1234567890abcdef")

    def govde(self, adres: str = APPLE, **ek) -> dict:
        return {"adres": adres, "acik_anahtar": sifre.b64(sifre._nokta(self.cihaz_ozel.public_key())), "gizli": self.gizli, "cihaz_adi": "iPhone, Safari", **ek}

    def istek(self, kullanici: str, yontem: str, yol: str = KOK, govde=None, beklenen: int = 200):
        frappe.set_user(kullanici)
        durum, yanit, _ = sinama.cagir(yontem, yol, govde)
        self.assertEqual(durum, beklenen, yanit)
        return yanit

    def ac(self, kullanici: str = ORTAK, adres: str = APPLE) -> str:
        self.istek(kullanici, "POST", f"{KOK}/cihazlar", self.govde(adres))
        return anlik._ozet(adres)

    def bildirim(self, alici: str = ORTAK) -> str:
        return frappe.get_doc(
            {"doctype": anlik.BILDIRIM, "alici": alici, "tur": "atama", "cumle": "Örnek Gıda kaydı size verildi.", "kayit_turu": "aday", "kayit_kodu": "ADY-0001", "tarih": "2026-11-18", "okundu": 0}
        ).insert(ignore_permissions=True).name

    def coz(self, govde: bytes) -> dict:
        """Cihazın yaptığı iş: iletiyi kendi özel anahtarıyla açar."""
        tuz, nokta, sifreli = govde[:16], govde[21:86], govde[86:]
        ortak = self.cihaz_ozel.exchange(ec.ECDH(), ec.EllipticCurvePublicKey.from_encoded_point(sifre.EGRI, nokta))
        girdi = sifre._hkdf(sifre.b64_coz(self.gizli), ortak, b"WebPush: info\x00" + sifre._nokta(self.cihaz_ozel.public_key()) + nokta, 32)
        duz = AESGCM(sifre._hkdf(tuz, girdi, b"Content-Encoding: aes128gcm\x00", 16)).decrypt(sifre._hkdf(tuz, girdi, b"Content-Encoding: nonce\x00", 12), sifreli, None)
        self.assertEqual(duz[-1:], b"\x02")
        return json.loads(duz[:-1])


class TestCihaz(AnlikTesti):
    def test_kullanici_cihazini_acar_gorur_ve_kapatir(self):
        self.assertEqual(self.istek(ORTAK, "GET")["cihazlar"], [])
        kod = self.ac()
        durum = self.istek(ORTAK, "GET")
        self.assertEqual([(c["kod"], c["ad"]) for c in durum["cihazlar"]], [(kod, "iPhone, Safari")])
        self.assertEqual(self.istek(ORTAK, "DELETE", f"{KOK}/cihazlar/{kod}")["cihazlar"], [])
        self.assertFalse(frappe.db.sql("select 1 from `__Auth` where doctype=%s and name=%s", (anlik.TABLO, kod)))

    def test_ayni_cihaz_ikinci_kez_kaydolmaz(self):
        self.ac()
        self.ac()
        self.assertEqual(frappe.db.count(anlik.TABLO), 1)

    def test_yanit_gizli_degeri_ve_adresi_tasimaz(self):
        self.ac()
        metin = json.dumps(self.istek(ORTAK, "GET"))
        self.assertNotIn("QGornek", metin)
        self.assertNotIn(self.gizli, metin)
        self.assertNotIn(get_decrypted_password(anlik.ANAHTAR, anlik.ANAHTAR, "ozel_anahtar"), metin)
        self.assertNotIn("QGornek", frappe.db.get_value(anlik.TABLO, anlik._ozet(APPLE), "adres"))

    def test_baskasinin_cihazi_gorunmez_kapatilamaz_ve_denenemez(self):
        kod = self.ac(ORTAK)
        self.assertEqual(self.istek(LIDER, "GET")["cihazlar"], [])
        self.istek(LIDER, "DELETE", f"{KOK}/cihazlar/{kod}")
        self.assertTrue(frappe.db.exists(anlik.TABLO, kod))
        with patch.object(anlik.requests, "post") as post:
            self.istek(LIDER, "POST", f"{KOK}/cihazlar/{kod}/dene", beklenen=404)
        post.assert_not_called()

    def test_tarayiciya_baskasi_girince_cihaz_ona_gecer(self):
        kod = self.ac(ORTAK)
        self.ac(LIDER)
        self.assertEqual(self.istek(ORTAK, "GET")["cihazlar"], [])
        self.assertEqual(self.istek(LIDER, "GET")["cihazlar"][0]["kod"], kod)

    def test_bilinmeyen_adrese_istek_gonderilmez(self):
        for adres in (
            "http://web.push.apple.com/a", "https://localhost/a", "https://169.254.169.254/a", "https://fcm.googleapis.com.kotu.com/a",
            "https://kotu.com/web.push.apple.com", "https://fcm.googleapis.com@kotu.com/a", "https://kotu.com\\.push.apple.com/a",
            "https://web.push.apple.com:8443/a", "https://fcm.googleapis.com/\r\na", "https://[bozuk", "", None, 5, GOOGLE + "a" * 1000,
        ):
            self.istek(ORTAK, "POST", f"{KOK}/cihazlar", self.govde(adres), beklenen=400)
        self.assertEqual(frappe.db.count(anlik.TABLO), 0)
        for adres in (APPLE, GOOGLE, "https://wns2-am3p.notify.windows.com/w/?token=a", "https://updates.push.services.mozilla.com/wpush/v2/a"):
            self.assertTrue(anlik.adres_gecerli(adres), adres)

    def test_bozuk_anahtar_kaydedilmez(self):
        for ek in ({"acik_anahtar": "abc"}, {"gizli": "abc"}, {"acik_anahtar": sifre.b64(b"\x04" + b"1" * 64)}, {"gizli": None}, {"acik_anahtar": "ş"}):
            self.istek(ORTAK, "POST", f"{KOK}/cihazlar", self.govde(**ek), beklenen=400)

    def test_cihaz_siniri_asilmaz(self):
        with patch.object(anlik, "EN_COK_CIHAZ", 1):
            self.ac(ORTAK, APPLE)
            self.ac(ORTAK, APPLE)
            self.istek(ORTAK, "POST", f"{KOK}/cihazlar", self.govde(GOOGLE), beklenen=409)

    def oturumu_kapat(self, sid: str) -> None:
        """Kancayı Frappe'nin yaptığı sırayla çalıştırır: önce kanca, sonra oturumun silinmesi, sonra kesinleşen işlem."""
        eski = frappe.session.sid
        try:
            frappe.session.sid = sid
            with patch.object(frappe.db, "after_commit") as sirala, patch.object(anlik, "_kesinlestir"):
                anlik.oturum_kapandi()
                for cagri in sirala.add.call_args_list:
                    cagri.args[0]()
        finally:
            frappe.session.sid = eski

    def test_yonetici_baska_hesabi_kapatinca_kendi_cihazi_kalir(self):
        kod = self.ac(LIDER)
        frappe.db.set_value(anlik.TABLO, kod, "oturum_ozeti", anlik._ozet("yonetici-oturumu"))
        frappe.db.sql("insert into `tabSessions` (user, sid, lastupdate) values (%s, 'yonetici-oturumu', now())", (LIDER,))
        # Frappe kancayı yöneticinin oturumunda çağırır. Yöneticinin oturumu kapanmaz.
        self.oturumu_kapat("yonetici-oturumu")
        self.assertTrue(frappe.db.exists(anlik.TABLO, kod))

    def test_kapatilan_hesabin_cihazlari_silinir(self):
        kod, oteki = self.ac(ORTAK, APPLE), self.ac(LIDER, GOOGLE)
        anlik.hesap_kapandi(ORTAK)
        self.assertEqual(frappe.get_all(anlik.TABLO, pluck="name"), [oteki])
        self.assertNotEqual(kod, oteki)

    def test_parola_degisince_eski_cihaza_bildirim_gitmez(self):
        self.ac(ORTAK)
        update_password(ORTAK, "yalniz-bu-testin-parolasi-1")
        with patch.object(anlik.requests, "post") as post:
            self.assertEqual(anlik.gonder(self.bildirim()), {"silindi": 1})
        post.assert_not_called()
        self.assertEqual(frappe.db.count(anlik.TABLO), 0)
        # Kullanıcı yeni parolasıyla CRM'i açınca cihaz yeniden kaydolur.
        self.ac(ORTAK)
        with patch.object(anlik.requests, "post", return_value=Yanit(201)):
            self.assertEqual(anlik.gonder(self.bildirim()), {"gonderildi": 1})

    def test_cikis_yalniz_o_oturumun_cihazini_siler(self):
        a, b = self.ac(ORTAK, APPLE), self.ac(ORTAK, GOOGLE)
        frappe.db.set_value(anlik.TABLO, a, "oturum_ozeti", anlik._ozet("oturum-a"))
        frappe.db.set_value(anlik.TABLO, b, "oturum_ozeti", anlik._ozet("oturum-b"))
        self.oturumu_kapat("oturum-a")
        self.assertEqual(frappe.get_all(anlik.TABLO, pluck="name"), [b])
        self.assertIn("sales_partner_core.crm.anlik_bildirim.oturum_kapandi", frappe.get_hooks("on_logout"))

    def test_anahtar_bir_kez_uretilir(self):
        ilk = anlik._acik_anahtar()
        kod = self.ac()
        anlik.anahtari_kur()
        self.assertEqual(anlik._acik_anahtar(), ilk)
        self.assertTrue(frappe.db.exists(anlik.TABLO, kod))

    def test_gizli_deger_frappe_ucundan_okunamaz(self):
        self.ac()
        frappe.set_user("Administrator")
        for belge in (frappe.get_doc(anlik.TABLO, anlik._ozet(APPLE)), frappe.get_doc(anlik.ANAHTAR)):
            with self.assertRaises(frappe.PermissionError):
                belge.get_password("ozel_anahtar")
        for tablo in (anlik.TABLO, anlik.ANAHTAR):
            self.assertFalse(frappe.has_permission(tablo, "read", user=ORTAK))


class TestGonderim(AnlikTesti):
    def gonder(self, ad: str, *kodlar):
        with patch.object(anlik.requests, "post", side_effect=[k if isinstance(k, Exception) else Yanit(k) for k in kodlar]) as post:
            return anlik.gonder(ad), post

    def test_icerigi_yalniz_cihaz_acar_ve_kaydin_yolunu_tasir(self):
        self.ac()
        ad = self.bildirim()
        sonuc, post = self.gonder(ad, 201)
        self.assertEqual(sonuc, {"gonderildi": 1})
        self.assertEqual(post.call_args.args[0], APPLE)
        self.assertFalse(post.call_args.kwargs["allow_redirects"])
        govde = post.call_args.kwargs["data"]
        self.assertNotIn("Örnek Gıda".encode(), govde)
        self.assertEqual(self.coz(govde), {"baslik": "Yeni kayıt size verildi", "metin": "Örnek Gıda kaydı size verildi.", "yol": "/adaylar/ADY-0001", "etiket": ad})

    def test_her_turun_basligi_ve_her_kaydin_yolu_vardir(self):
        alanlar = {a.fieldname: (a.options or "").split("\n") for a in frappe.get_meta(anlik.BILDIRIM).fields if a.fieldtype == "Select"}
        self.assertEqual(set(anlik.BASLIKLAR), set(alanlar["tur"]))
        if "kayit_turu" in alanlar:
            self.assertEqual(set(anlik.YOLLAR), set(alanlar["kayit_turu"]))

    def test_silinen_cihaz_kayittan_cikar_otekine_gider(self):
        a, b = self.ac(ORTAK, APPLE), self.ac(ORTAK, GOOGLE)
        sonuc, _ = self.gonder(self.bildirim(), 410, 201)
        self.assertEqual(sonuc, {"silindi": 1, "gonderildi": 1})
        self.assertEqual(frappe.db.count(anlik.TABLO, {"name": ("in", [a, b])}), 1)

    def test_servis_hatasi_oteki_cihazi_durdurmaz(self):
        self.ac(ORTAK, APPLE)
        self.ac(ORTAK, GOOGLE)
        sonuc, _ = self.gonder(self.bildirim(), requests.ConnectionError("ağ yok"), 201)
        self.assertEqual(sonuc, {"hata": 1, "gonderildi": 1})
        self.assertEqual(frappe.db.count(anlik.TABLO), 2)

    def test_yonlendirme_basari_sayilmaz(self):
        self.ac()
        self.assertEqual(self.gonder(self.bildirim(), 302)[0], {"hata": 1})

    def test_okunan_bildirim_ve_kapali_hesap_icin_istek_gitmez(self):
        self.ac()
        ad = self.bildirim()
        frappe.db.set_value(anlik.BILDIRIM, ad, "okundu", 1)
        self.assertEqual(self.gonder(ad)[0], {})
        frappe.db.set_value(anlik.BILDIRIM, ad, "okundu", 0)
        frappe.db.set_value("User", ORTAK, "enabled", 0)
        self.assertEqual(self.gonder(ad)[0], {})

    def test_cihazi_olmayan_kullanici_icin_is_kuyruga_girmez(self):
        ad = self.bildirim()
        with patch.object(frappe, "enqueue") as kuyruk:
            anlik.sirala(ad)
            kuyruk.assert_not_called()
            self.ac()
            anlik.sirala(ad)
        self.assertTrue(kuyruk.call_args.kwargs["enqueue_after_commit"])
        self.assertEqual(kuyruk.call_args.kwargs["bildirim_adi"], ad)

    def test_deneme_sonucunu_dogru_soyler(self):
        kod = self.ac()
        for yanit, gitti, var in ((201, True, True), (500, False, True), (410, False, False)):
            with patch.object(anlik.requests, "post", return_value=Yanit(yanit)):
                self.assertEqual(self.istek(ORTAK, "POST", f"{KOK}/cihazlar/{kod}/dene")["gonderildi"], gitti)
            self.assertEqual(bool(frappe.db.exists(anlik.TABLO, kod)), var)
