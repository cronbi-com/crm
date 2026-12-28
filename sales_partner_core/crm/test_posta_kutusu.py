"""Şirket posta kutusunun testleri.

Kabul cümlesi: Çalışan şirket kutusunu adresi ve parolasıyla bağlar. Müşteri yanıtlayınca yanıt kaydın geçmişine düşer.
İlgisiz e-posta hiç saklanmaz. Parola hiçbir yanıtta, günlükte, hata kaydında ve denetim kaydında geçmez.

Testlerde ağ yoktur. IMAP sunucusu bellekte duran bir sahtedir. Ad çözümleme de sahtedir.
"""

import email
import email.policy
import imaplib
import inspect
import json
import re
import socket
import ssl
from email.message import EmailMessage
from unittest.mock import MagicMock, patch

import frappe
from frappe.model.base_document import get_controller
from frappe.utils.password import get_decrypted_password
from rq.timeouts import JobTimeoutException

from sales_partner_core import sinama
from sales_partner_core.crm import eposta, gelen_eposta, kayitlar, kurulum, posta_kutusu, posta_sunucusu, sabah_isi
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, ORTAK, SAHIP
from sales_partner_core.crm.test_gelen_eposta import GelenEpostaTesti

ADRES = "seda@sirket-ornek.com"
DESTEK = "destek@sirket-ornek.com"
SUNUCU = "mail.sirket-ornek.com"
LISTE = f"sirket-ornek.com = {SUNUCU}"
GENEL_IP = "93.184.216.34"
KUTU = "crm/posta-kutusu"


def cozumle(*adresler: str):
    """`socket.getaddrinfo` sahtesi."""

    def sahte(ad, kapi, *_, **__):
        return [(socket.AF_INET6 if ":" in a else socket.AF_INET, socket.SOCK_STREAM, 6, "", (a, kapi)) for a in adresler]

    return patch.object(posta_sunucusu.socket, "getaddrinfo", sahte)


def ileti(gonderen: str, konu: str = "Ynt: Fiyat listesi", metin: str = "Merhaba, teklifi aldım.", **basliklar) -> bytes:
    m = EmailMessage()
    m["From"], m["To"], m["Subject"] = gonderen, basliklar.pop("To", ADRES), konu
    m["Message-ID"] = basliklar.pop("Kimlik", f"<{frappe.generate_hash(length=12)}@musteri.test>")
    m["Date"] = "Wed, 18 Nov 2026 09:00:00 +0300"
    for ad, deger in basliklar.items():
        m[ad.replace("_", "-")] = deger
    m.set_content(metin)
    return m.as_bytes()


class SahteImap:
    """`imaplib` arayüzünün bu işte kullanılan kısmı. Komutları kaydeder ve işaretleri değiştirmeyi reddeder."""

    def __init__(self, parola: str, gecerlilik: int = 7, iletiler: dict[int, bytes] | None = None):
        self.parola, self.gecerlilik, self.iletiler = parola, gecerlilik, iletiler or {}
        self.siradaki = max(self.iletiler, default=0) + 1
        self.capabilities = ("IMAP4REV1", "AUTH=PLAIN")
        self.komutlar: list[str] = []
        self.giris_yaniti = "[AUTHENTICATIONFAILED] Authentication failed."
        self.koptu = False
        # `FETCH` isteğine sunucunun `NO` dediği numaralar ve yanıtı. Kanca her `FETCH` isteğinden önce çağrılır.
        self.reddedilen: dict[int, str] = {}
        self.okununca = None

    def ekle(self, ham: bytes) -> int:
        numara = self.siradaki
        self.iletiler[numara] = ham
        self.siradaki += 1
        return numara

    def authenticate(self, yontem, nesne):
        self.komutlar.append("AUTHENTICATE")
        self._giris(nesne(b"").decode().split("\0")[2])

    def login(self, adres, password):
        self.komutlar.append("LOGIN")
        self._giris(password)

    def _giris(self, password):
        if password != self.parola:
            raise imaplib.IMAP4.error(self.giris_yaniti)

    def status(self, klasor, istenen):
        return "OK", [f"{klasor} (UIDVALIDITY {self.gecerlilik} UIDNEXT {self.siradaki})".encode()]

    def select(self, klasor, readonly=False):
        assert readonly, "Kutu yalnız okunur açılmalıdır."
        self.komutlar.append("EXAMINE")
        return "OK", [str(len(self.iletiler)).encode()]

    def uid(self, komut, *girdiler):
        self.komutlar.append(f"{komut} {' '.join(str(g) for g in girdiler if g is not None)}")
        if self.koptu:
            raise imaplib.IMAP4.abort("socket error")
        if komut == "SEARCH":
            bas = int(re.search(r"UID (\d+):\*", girdiler[1]).group(1))
            # Gerçek sunucu gibi: yeni e-posta yoksa `n:*` son e-postayı döner.
            uyan = [n for n in self.iletiler if n >= bas] or sorted(self.iletiler)[-1:]
            return "OK", [" ".join(map(str, uyan)).encode()]
        if self.okununca:
            self.okununca(int(girdiler[0]))
        if int(girdiler[0]) in self.reddedilen:
            return "NO", [self.reddedilen[int(girdiler[0])].encode()]
        ham = self.iletiler.get(int(girdiler[0]))
        if ham is None:
            return "OK", [None]
        assert "PEEK" in girdiler[1], "Okuma e-postayı okundu yapmamalıdır."
        return "OK", [(b"1 (BODY[]<0> {1}", ham.split(b"\n\n")[0] + b"\n\n" if "HEADER" in girdiler[1] else ham), b")"]

    def logout(self):
        self.komutlar.append("LOGOUT")


# --- Sunucu listesi ve adres denetimi -------------------------------------------------------


class TestPostaSunucusu(GelenEpostaTesti):
    def test_liste_satirlari_eslemeye_cevrilir(self):
        esleme, hata = posta_sunucusu.listeyi_coz(" Ornek.com=MAIL.ornek.com \n\n ikinci.com.tr = imap.ikinci.com.tr")
        self.assertEqual([esleme, hata], [{"ornek.com": "mail.ornek.com", "ikinci.com.tr": "imap.ikinci.com.tr"}, None])
        self.assertEqual(posta_sunucusu.listeyi_coz(None), ({}, None))

    def test_gercek_alan_adi_olmayan_sunucu_reddedilir(self):
        for ad in (
            "127.0.0.1", "10.0.0.5", "2130706433", "0x7f.1", "[::1]", "localhost", "posta", "redis-cache", "mail.localhost",
            "mail.local", "db.internal", "nas.lan", "mail.home.arpa", "mail..com", "-a.com", "mail.ornek.com:143",
            "kisi@mail.com", "mail.ornek.com/a", "http://mail.com", "mail_1.com", "a" * 64 + ".com", "mail.ornek.com.",
        ):
            with self.subTest(ad=ad):
                self.assertFalse(posta_sunucusu.ad_gecerli(ad))
                esleme, hata = posta_sunucusu.listeyi_coz(f"ornek.com = {ad}")
                self.assertEqual(esleme, {})
                self.assertTrue(hata.startswith("Şirket posta sunucuları, 1. satır:"), hata)

    def test_hata_cumlesi_satiri_soyler(self):
        for metin, sonu in (
            ("ornek.com", "Alan adını, eşittir işaretini ve posta sunucusunu yazın."),
            ("ornek = mail.ornek.com", "Alan adı geçerli değil. Örneğin: ornek.com"),
            ("ornek.com = a.com\nornek.com = b.com", "Bu alan adını iki kez yazdınız."),
        ):
            self.assertTrue(posta_sunucusu.listeyi_coz(metin)[1].endswith(sonu))
        cok = "\n".join(f"a{i}.com = m{i}.com" for i in range(11))
        self.assertEqual(posta_sunucusu.listeyi_coz(cok)[1], "En çok 10 posta sunucusu yazabilirsiniz.")

    def test_ic_aga_cozulen_ad_reddedilir(self):
        for adresler in (
            ["127.0.0.1"], ["10.1.2.3"], ["172.17.0.2"], ["192.168.1.1"], ["169.254.169.254"], ["100.64.0.1"], ["0.0.0.0"],
            ["224.0.0.1"], ["::1"], ["fd00::1"], ["fe80::1"], ["::ffff:10.0.0.1"], ["2002:7f00:1::"], ["64:ff9b::7f00:1"],
            [GENEL_IP, "10.0.0.1"], [],
        ):
            with self.subTest(adresler=adresler), cozumle(*adresler), self.assertRaises(posta_sunucusu.SunucuyaUlasilamadi):
                posta_sunucusu.adresleri_coz(SUNUCU)
        with cozumle(GENEL_IP, "2606:2800:220:1:248:1893:25c8:1946", GENEL_IP):
            self.assertEqual(posta_sunucusu.adresleri_coz(SUNUCU), [GENEL_IP, "2606:2800:220:1:248:1893:25c8:1946"])

    def test_baglanti_denetlenen_adrese_993_kapisindan_ve_sertifika_denetimiyle_acilir(self):
        """Ad ikinci kez çözülmez. Böylece denetimden sonra değişen DNS kaydı bağlantıyı iç ağa götüremez."""
        acilan, sarilan = [], []

        def sahte_sar(baglam, yuva, server_hostname=None, **_):
            sarilan.append((server_hostname, baglam.verify_mode, baglam.check_hostname))
            raise ssl.SSLCertVerificationError("sertifika uymadı")

        def sahte_ac(hedef, timeout=None, *_, **__):
            acilan.append((hedef, timeout))
            return MagicMock()

        with (
            cozumle(GENEL_IP),
            patch.object(posta_sunucusu.socket, "create_connection", sahte_ac),
            patch.object(ssl.SSLContext, "wrap_socket", sahte_sar),
            self.assertRaises(posta_sunucusu.SunucuyaUlasilamadi),
        ):
            posta_sunucusu.baglan(SUNUCU)
        self.assertEqual(acilan, [((GENEL_IP, 993), posta_sunucusu.SURE_SINIRI)])
        self.assertEqual(sarilan, [(SUNUCU, ssl.CERT_REQUIRED, True)])

    def test_ic_ag_adresine_hic_baglanilmaz(self):
        with (
            cozumle("127.0.0.1"),
            patch.object(posta_sunucusu.socket, "create_connection", side_effect=AssertionError("bağlanmamalı")),
            self.assertRaises(posta_sunucusu.SunucuyaUlasilamadi),
        ):
            posta_sunucusu.baglan(SUNUCU)

    def test_gecici_red_parola_hatasi_sayilmaz(self):
        imap = SahteImap("dogru")
        for yanit, beklenen in (
            ("[UNAVAILABLE] Temporary failure", posta_sunucusu.SunucuyaUlasilamadi),
            ("[LIMIT] Too many connections", posta_sunucusu.SunucuyaUlasilamadi),
            ("[AUTHENTICATIONFAILED] no", posta_sunucusu.GirisReddedildi),
        ):
            imap.giris_yaniti = yanit
            with patch.object(posta_sunucusu, "baglan", lambda _: imap), self.assertRaises(beklenen):
                with posta_sunucusu.kutu(SUNUCU, ADRES, "yanlis"):
                    pass
        self.assertEqual(imap.komutlar.count("LOGOUT"), 3)

    def test_plain_desteklenmezse_login_kullanilir(self):
        imap = SahteImap("dogru")
        imap.capabilities = ("IMAP4REV1",)
        with patch.object(posta_sunucusu, "baglan", lambda _: imap), posta_sunucusu.kutu(SUNUCU, ADRES, "dogru") as k:
            self.assertEqual([k.gecerlilik, k.siradaki], [7, 1])
        self.assertIn("LOGIN", imap.komutlar)


# --- Uçlar -----------------------------------------------------------------------------------


class KutuTesti(GelenEpostaTesti):
    def setUp(self):
        super().setUp()
        frappe.set_user("Administrator")
        kurulum.calistir()
        self.parola = f"Şifre-{frappe.generate_hash(length=16)}"
        self.imap = SahteImap(self.parola, iletiler={1: ileti("eski@musteri.test"), 4: ileti("aday01@ornek.test", "Eski yanıt")})
        self.baglananlar: list[str] = []
        self.listeyi_yaz(LISTE)
        self.sayaclari_sil()

        def baglan(sunucu):
            self.baglananlar.append(sunucu)
            return self.imap

        yama = patch.object(posta_sunucusu, "baglan", baglan)
        yama.start()
        self.addCleanup(yama.stop)

    def listeyi_yaz(self, metin: str | None, proje: str = "istoc"):
        frappe.set_user("Administrator")
        belge = eposta.ayar_belgesi(proje)
        belge.posta_sunuculari = metin
        belge.save(ignore_permissions=True)

    def sayaclari_sil(self):
        frappe.cache.delete_keys("sp_posta_kutusu:deneme")

    def istek(self, kullanici: str, yontem: str, yol: str = KUTU, govde=None):
        frappe.set_user(kullanici)
        durum, yanit, _ = sinama.cagir(yontem, yol, govde)
        return durum, yanit

    def bagla(self, kullanici: str = ORTAK, adres: str = ADRES, parola: str | None = None, tur: str = "kisisel"):
        return self.istek(kullanici, "POST", f"{KUTU}/{tur}", {"adres": adres, "parola": parola or self.parola})

    def kutu_satiri(self, kullanici: str = ORTAK, tur: str = "kisisel") -> dict | None:
        durum, yanit = self.istek(kullanici, "GET")
        self.assertEqual(durum, 200, yanit)
        return next((s for s in yanit["kutular"] if s["tur"] == tur), None)

    def hesap(self, adres: str = ADRES):
        frappe.set_user("Administrator")
        ad = frappe.db.get_value("Email Account", {"email_id": adres})
        return frappe.get_doc("Email Account", ad) if ad else None

    def cek(self, adres: str = ADRES):
        """Frappe'nin kendi çekme işini çağırır. Kancayı da Frappe'nin işten önce yaptığı gibi çalıştırır."""
        hesap = self.hesap(adres)
        posta_kutusu.cekmeyi_bagla(method="x", kwargs={}, transaction_type="job")
        with patch.object(frappe.db, "commit", lambda: None):
            frappe.call(posta_kutusu.CEKME_ISI, email_account=hesap.name)

    def saklanan(self, adres: str = ADRES) -> list[str]:
        frappe.set_user("Administrator")
        return frappe.get_all("Communication", filters={"email_account": self.hesap(adres).name}, pluck="subject", order_by="creation")


class TestBaglama(KutuTesti):
    def test_bagli_degilken_adres_hazir_gelir(self):
        frappe.db.set_value("User", ORTAK, "email", ADRES)
        durum, yanit = self.istek(ORTAK, "GET")
        self.assertEqual(durum, 200)
        self.assertEqual(yanit["alan_adlari"], ["sirket-ornek.com"])
        self.assertEqual(
            yanit["kutular"],
            [
                {
                    "tur": "kisisel",
                    "durum": "bagli-degil",
                    "cumle": "Bağlı posta kutusu yok.",
                    "adres": None,
                    "onerilen_adres": ADRES,
                    "son_esitleme": None,
                    "esitleme_cumlesi": None,
                }
            ],
        )

    def test_listede_olmayan_adres_onerilmez(self):
        self.assertIsNone(self.kutu_satiri()["onerilen_adres"])

    def test_ortak_kutuyu_yalniz_isletme_sahibi_gorur_ve_baglar(self):
        self.assertEqual(self.kutu_satiri(SAHIP, "ortak")["durum"], "bagli-degil")
        for kullanici in (ORTAK, LIDER, MUHASEBE):
            self.assertIsNone(self.kutu_satiri(kullanici, "ortak"))
            for yontem, yol in (("POST", "ortak"), ("POST", "ortak/esitle"), ("DELETE", "ortak")):
                durum, yanit = self.istek(kullanici, yontem, f"{KUTU}/{yol}", {"adres": DESTEK, "parola": self.parola} if yol == "ortak" else None)
                self.assertEqual([durum, yanit["kod"]], [403, "yetki-yok"], f"{kullanici} {yontem} {yol}")
        self.assertEqual(self.baglananlar, [])

    def test_oturum_yoksa_401_doner(self):
        for yontem, yol in (("GET", KUTU), ("POST", f"{KUTU}/kisisel"), ("POST", f"{KUTU}/kisisel/esitle"), ("DELETE", f"{KUTU}/kisisel")):
            durum, yanit = self.istek("Guest", yontem, yol)
            self.assertEqual([durum, yanit["kod"]], [401, "oturum-yok"], yol)
        self.assertEqual(self.istek(ORTAK, "POST", f"{KUTU}/baska")[0], 404)

    def test_dogru_parola_kutuyu_frappe_hesabi_olarak_kurar(self):
        durum, yanit = self.bagla(adres=f"  {ADRES.upper()} ")
        self.assertEqual([durum, yanit["durum"], yanit["adres"]], [200, "bagli", ADRES], yanit)
        self.assertEqual(self.baglananlar, [SUNUCU])
        h = self.hesap()
        self.assertEqual(
            [h.enable_incoming, h.use_imap, h.use_ssl, int(h.incoming_port), h.email_server, h.auth_method, h.email_sync_option],
            [1, 1, 1, 993, SUNUCU, "Basic", "ALL"],
        )
        self.assertEqual([h.enable_outgoing, h.create_contact, h.enable_auto_reply, h.default_incoming], [0, 0, 0, 0])
        self.assertEqual([h.sp_proje, h.sp_kutu, h.connected_user, h.sp_hata], ["istoc", "kisisel", ORTAK, None])
        # Bağlanınca kutudaki eski e-postaların yeri not edilir. Okuma sıradaki numaradan başlar.
        self.assertEqual([(k.folder_name, k.uidvalidity, k.uidnext) for k in h.imap_folder], [("INBOX", "7", "5")])
        self.assertEqual(self.kutu_satiri()["durum"], "bagli")

    def test_parola_yalniz_sifreli_alanda_durur(self):
        gunluk = []
        with patch.object(frappe.db, "commit", lambda: None), patch.object(frappe, "logger", lambda *a, **k: MagicMock(warning=lambda *x: gunluk.append(x))):
            yanitlar = [self.bagla()]
            yanitlar.append(self.istek(ORTAK, "GET"))
            self.sayaclari_sil()
            yanitlar.append(self.bagla(parola=f"{self.parola}-yanlis"))
            with patch.object(posta_kutusu, "_kaydet", side_effect=RuntimeError(self.parola)):
                yanitlar.append(self.bagla())
        self.assertEqual([y[0] for y in yanitlar], [200, 200, 400, 409])
        h = self.hesap()
        self.assertEqual(get_decrypted_password("Email Account", h.name, "password"), self.parola)
        self.assertNotIn(self.parola, json.dumps(yanitlar, ensure_ascii=False))
        self.assertNotIn(self.parola, str(gunluk))
        self.assertNotIn(self.parola, json.dumps(h.as_dict(), default=str, ensure_ascii=False))
        for tablo in ("Error Log", "SP CRM Denetim", "Version", "Comment", "Activity Log"):
            metin = json.dumps(frappe.get_all(tablo, fields=["*"], order_by="creation desc", limit=50), default=str, ensure_ascii=False)
            self.assertNotIn(self.parola, metin, tablo)
        self.assertNotIn("parola", frappe.local.form_dict)

    def test_istek_govdesindeki_parola_form_verisinden_de_silinir(self):
        frappe.set_user(ORTAK)
        frappe.local.form_dict = frappe._dict(parola="x", adres="y")
        govde = {"parola": "x"}
        self.assertEqual(posta_kutusu._parolayi_al(govde), "x")
        self.assertEqual([govde, dict(frappe.local.form_dict)], [{}, {"adres": "y"}])

    def test_yanlis_parola_400_alir_ve_hicbir_sey_yazilmaz(self):
        once = frappe.db.count("SP CRM Denetim")
        durum, yanit = self.bagla(parola="yanlis")
        self.assertEqual(
            [durum, yanit["kod"], yanit["mesaj"]],
            [400, "giris-reddedildi", "Adres ya da parola yanlış. İkisini denetleyin ve yeniden deneyin."],
        )
        self.assertIsNone(self.hesap())
        self.assertEqual(frappe.db.count("SP CRM Denetim"), once)

    def test_sunucuya_ulasilamazsa_409_doner_ve_hicbir_sey_yazilmaz(self):
        with patch.object(posta_sunucusu, "baglan", side_effect=posta_sunucusu.SunucuyaUlasilamadi):
            durum, yanit = self.bagla()
        self.assertEqual([durum, yanit["kod"]], [409, "sunucuya-ulasilamadi"])
        self.assertIsNone(self.hesap())

    def test_hatali_girdi_sunucuya_gitmeden_reddedilir(self):
        for govde, parca in (
            ({}, "Parolanızı yazın."),
            ({"adres": ADRES, "parola": ""}, "Parolanızı yazın."),
            ({"adres": ADRES, "parola": 12345}, "Parolanızı yazın."),
            ({"adres": ADRES, "parola": "a\r\nA2 DELETE INBOX"}, "geçersiz bir karakter"),
            ({"adres": ADRES, "parola": "a" * 257}, "geçersiz bir karakter"),
            ({"adres": "seda", "parola": "x"}, "Geçerli bir e-posta adresi yazın."),
            ({"adres": "a b@sirket-ornek.com", "parola": "x"}, "Geçerli bir e-posta adresi yazın."),
            ({"adres": 'a"@sirket-ornek.com', "parola": "x"}, "Geçerli bir e-posta adresi yazın."),
            ({"adres": "seda@baska-ornek.com", "parola": "x"}, "“baska-ornek.com” adresleri bağlanamaz."),
            ({"adres": "seda@alt.sirket-ornek.com", "parola": "x", "sunucu": "10.0.0.1"}, "adresleri bağlanamaz."),
        ):
            durum, yanit = self.istek(ORTAK, "POST", f"{KUTU}/kisisel", govde)
            self.assertEqual(durum, 400, govde)
            self.assertIn(parca, yanit["mesaj"])
        self.assertEqual(self.baglananlar, [])

    def test_istekteki_sunucu_adi_kullanilmaz(self):
        govde = {"adres": ADRES, "parola": self.parola, "sunucu": "baska.ornek.com", "email_server": "x.com", "kapi": 143}
        self.assertEqual(self.istek(ORTAK, "POST", f"{KUTU}/kisisel", govde)[0], 200)
        self.assertEqual(self.baglananlar, [SUNUCU])

    def test_liste_bossa_baglanti_kurulmadi_der(self):
        self.listeyi_yaz(None)
        satir = self.kutu_satiri()
        self.assertEqual([satir["durum"], satir["cumle"]], ["kurulmadi", "Yöneticiniz şirket e-postasını henüz kurmadı."])
        self.assertEqual(self.kutu_satiri(SAHIP)["cumle"], "Önce posta sunucunuzu “E-posta ayarları” ekranında yazın.")
        durum, yanit = self.bagla()
        self.assertEqual([durum, yanit["kod"]], [409, "baglanti-kurulmadi"])

    def test_kanca_satiri_eksikse_baglanti_acilmaz(self):
        gercek = frappe.get_hooks

        def eksik(ad=None, *a, **k):
            return [] if ad == "before_job" else gercek(ad, *a, **k)

        with patch.object(posta_kutusu.frappe, "get_hooks", eksik):
            self.assertEqual(self.kutu_satiri()["durum"], "kurulmadi")
            self.assertEqual(self.kutu_satiri(SAHIP)["cumle"], posta_kutusu.KANCA_EKSIK)

    def test_on_dakikada_en_cok_bes_deneme_yapilir(self):
        for _ in range(5):
            self.assertEqual(self.bagla(parola="yanlis")[0], 400)
        durum, yanit = self.bagla()
        self.assertEqual([durum, yanit["kod"]], [429, "cok-deneme"])
        self.assertEqual(len(self.baglananlar), 5)
        # Sınır kişiye özeldir ve süreyle kalkar.
        self.assertEqual(self.bagla(SAHIP, "murat@sirket-ornek.com")[0], 200)
        sure = frappe.cache.ttl(frappe.cache.make_key(f"sp_posta_kutusu:deneme:{ORTAK}"))
        self.assertTrue(0 < sure <= 600, sure)

    def test_ayni_adresi_cok_kisi_denerse_adres_de_sinirlanir(self):
        for kullanici in (ORTAK, LIDER):
            for _ in range(5):
                self.assertEqual(self.bagla(kullanici, parola="yanlis")[0], 400)
        durum, yanit = self.bagla(SAHIP)
        self.assertEqual([durum, yanit["kod"], len(self.baglananlar)], [429, "cok-deneme", 10])
        # Adres sayacın adında açık yazılmaz. Öteki adresler etkilenmez.
        self.assertFalse([k for k in frappe.cache.get_keys("sp_posta_kutusu:deneme") if b"sirket-ornek" in k])
        self.assertEqual(self.bagla(SAHIP, "murat@sirket-ornek.com")[0], 200)

    def test_baska_hesaptaki_adres_baglanamaz(self):
        # Frappe 16 yalnız gönderen hesabın adresini ikinci kayda da açar. Bu yüzden hesap burada okuyan bir hesaptır.
        frappe.db.set_value("Email Account", "Mailgun", {"email_id": ADRES, "enable_incoming": 1})
        once = frappe.db.get_value("Email Account", "Mailgun", ["email_server", "enable_incoming", "sp_kutu"])
        durum, yanit = self.bagla()
        self.assertEqual([durum, yanit["kod"]], [409, "adres-kullaniliyor"])
        self.assertEqual(frappe.db.get_value("Email Account", "Mailgun", ["email_server", "enable_incoming", "sp_kutu"]), once)
        self.assertEqual(self.baglananlar, [])

    def test_baska_kullanicinin_kutusu_alinamaz_ve_gorunmez(self):
        self.bagla()
        durum, yanit = self.bagla(LIDER)
        self.assertEqual([durum, yanit["kod"]], [409, "adres-kullaniliyor"])
        self.assertEqual(self.kutu_satiri(LIDER)["durum"], "bagli-degil")
        self.assertEqual(self.istek(LIDER, "DELETE", f"{KUTU}/kisisel")[0], 200)
        self.assertEqual([self.hesap().connected_user, self.hesap().enable_incoming], [ORTAK, 1])

    def test_yeni_adres_eski_kutuyu_kapatir(self):
        self.bagla()
        self.assertEqual(self.bagla(adres="seda.yeni@sirket-ornek.com")[1]["adres"], "seda.yeni@sirket-ornek.com")
        self.assertEqual(self.hesap().enable_incoming, 0)
        self.assertIsNone(get_decrypted_password("Email Account", self.hesap().name, "password", raise_exception=False))

    def test_baglama_ve_kaldirma_denetime_parolasiz_yazilir(self):
        self.bagla(SAHIP, DESTEK, tur="ortak")
        self.istek(SAHIP, "DELETE", f"{KUTU}/ortak")
        frappe.set_user("Administrator")
        cumleler = frappe.get_all("SP CRM Denetim", filters={"cumle": ("like", "%posta kutusunu%")}, pluck="cumle", order_by="name")
        self.assertEqual([c.split(" “")[1] for c in cumleler[-2:]], [f"{DESTEK}” ortak posta kutusunu bağladı.", f"{DESTEK}” ortak posta kutusunu kaldırdı."])


class TestKaldirmaVeEsitleme(KutuTesti):
    def test_kaldirma_kutuyu_kapatir_ve_parolayi_siler(self):
        self.bagla()
        durum, yanit = self.istek(ORTAK, "DELETE", f"{KUTU}/kisisel")
        self.assertEqual([durum, yanit["durum"], yanit["adres"]], [200, "bagli-degil", None])
        h = self.hesap()
        self.assertEqual([h.enable_incoming, h.password], [0, None])
        self.assertFalse(frappe.db.exists("__Auth", {"doctype": "Email Account", "name": h.name, "fieldname": "password"}))
        self.assertFalse(frappe.db.exists("User Email", {"email_account": h.name}))
        # İkinci kaldırma da başarılıdır. Kutu yeniden bağlanabilir ve aynı kayıt kullanılır.
        self.assertEqual(self.istek(ORTAK, "DELETE", f"{KUTU}/kisisel")[0], 200)
        self.assertEqual(self.bagla()[0], 200)
        self.assertEqual(frappe.db.count("Email Account", {"email_id": ADRES}), 1)

    def test_hesap_kapaninca_kisisel_kutunun_parolasi_silinir_ortak_kutu_kalir(self):
        def parola_var(adres: str) -> bool:
            return bool(frappe.db.exists("__Auth", {"doctype": "Email Account", "name": self.hesap(adres).name, "fieldname": "password"}))

        self.assertEqual(self.bagla()[0], 200)
        self.assertEqual(self.bagla(SAHIP, DESTEK, tur="ortak")[0], 200)
        frappe.set_user("Administrator")
        # Hesap açıkken yapılan kayıt kutuya dokunmaz.
        frappe.get_doc("User", ORTAK).save(ignore_permissions=True)
        self.assertEqual([parola_var(ADRES), parola_var(DESTEK)], [True, True])
        for kullanici in (ORTAK, SAHIP):
            belge = frappe.get_doc("User", kullanici)
            belge.enabled = 0
            belge.save(ignore_permissions=True)
        self.assertEqual([parola_var(ADRES), parola_var(DESTEK)], [False, True])
        h = self.hesap()
        self.assertEqual([h.enable_incoming, h.password, h.sp_hata], [0, None, None])
        self.assertFalse(frappe.db.exists("User Email", {"email_account": h.name}))
        self.assertEqual(self.hesap(DESTEK).enable_incoming, 1)
        # Hesap yeniden açılırsa kullanıcı kutusunu yeniden bağlar.
        belge = frappe.get_doc("User", ORTAK)
        belge.enabled = 1
        belge.save(ignore_permissions=True)
        self.assertEqual(self.kutu_satiri()["durum"], "bagli-degil")
        self.assertEqual(self.bagla()[0], 200)

    def parola_var(self, adres: str = ADRES) -> bool:
        return bool(frappe.db.exists("__Auth", {"doctype": "Email Account", "name": self.hesap(adres).name, "fieldname": "password"}))

    def test_kanca_calismadan_kapanan_hesabin_parolasini_goc_ve_okuma_siler(self):
        from sales_partner_core.crm import kurulum

        for yol in (kurulum.calistir, self.cek):
            self.sayaclari_sil()
            self.assertEqual(self.bagla()[0], 200)
            # Göç açık hesabın kutusuna dokunmaz.
            posta_kutusu.kapali_hesaplari_temizle()
            self.assertTrue(self.parola_var())
            frappe.db.set_value("User", ORTAK, "enabled", 0)
            yol()
            self.assertFalse(self.parola_var(), str(yol))
            self.assertEqual(self.hesap().enable_incoming, 0)
            frappe.db.set_value("User", ORTAK, "enabled", 1)

    def test_kullanici_silinirken_kisisel_kutunun_parolasi_silinir(self):
        self.assertEqual(self.bagla()[0], 200)
        self.assertEqual(self.bagla(SAHIP, DESTEK, tur="ortak")[0], 200)
        frappe.set_user("Administrator")
        frappe.get_doc("User", ORTAK).run_method("on_trash")
        self.assertEqual([self.parola_var(), self.parola_var(DESTEK)], [False, True])

    def test_temizlik_hata_verirse_kullanici_yine_kaydedilir(self):
        self.assertEqual(self.bagla()[0], 200)
        frappe.set_user("Administrator")
        belge = frappe.get_doc("User", ORTAK)
        belge.enabled = 0
        gercek = posta_kutusu._parolayi_sil

        def yarida_kalan(kayit):
            gercek(kayit)
            raise RuntimeError("deneme hatası")

        once = frappe.db.count("Error Log")
        with patch.object(posta_kutusu, "_parolayi_sil", yarida_kalan):
            belge.save(ignore_permissions=True)
        self.assertEqual(frappe.db.get_value("User", ORTAK, "enabled"), 0)
        self.assertEqual(frappe.db.count("Error Log"), once + 1)
        # Yarım temizlik geri alındı. Sonraki göç işi bitirir.
        self.assertTrue(self.parola_var())
        posta_kutusu.kapali_hesaplari_temizle()
        self.assertFalse(self.parola_var())

    def test_simdi_denetle_frappenin_isini_siraya_koyar(self):
        durum, yanit = self.istek(ORTAK, "POST", f"{KUTU}/kisisel/esitle")
        self.assertEqual([durum, yanit["kod"]], [409, "baglanti-yok"])
        self.bagla()
        with patch.object(posta_kutusu.frappe, "enqueue") as sira:
            durum, yanit = self.istek(ORTAK, "POST", f"{KUTU}/kisisel/esitle")
        self.assertEqual([durum, yanit["durum"]], [202, "bagli"])
        ad = self.hesap().name
        sira.assert_called_once_with(
            posta_kutusu.CEKME_ISI,
            queue="short",
            job_name=f"pull_from_email_account|{ad}",
            job_id=f"pull_from_email_account|{ad}",
            deduplicate=True,
            enqueue_after_commit=True,
            email_account=ad,
        )
        self.assertTrue(callable(frappe.get_attr(posta_kutusu.CEKME_ISI)))


# --- Çekme ------------------------------------------------------------------------------------


class TestCekme(KutuTesti):
    def test_musteri_yaniti_gecmise_ve_bildirime_duser(self):
        self.bagla()
        self.imap.ekle(ileti("Ayşe Korkmaz <aday01@ornek.test>", metin="Merhaba, teklifi aldım."))
        self.cek()
        olaylar = self.yanit_olaylari(ORTAK, kayitlar.aday_getir, "ADY-0001")
        self.assertEqual(len(olaylar), 1)
        self.assertEqual(
            olaylar[0]["eposta"],
            {
                "yon": "gelen",
                "etiket": "Gelen e-posta",
                "kutu_adi": "Şirket e-postası",
                "gonderen": "Ayşe Korkmaz (aday01@ornek.test)",
                "konu": "Ynt: Fiyat listesi",
                "alinti": "Merhaba, teklifi aldım.",
            },
        )
        self.assertEqual([s["kayit_kodu"] for s in self.yanit_bildirimleri(ORTAK)], ["ADY-0001"])
        satir = self.kutu_satiri()
        self.assertEqual(satir["durum"], "bagli")
        self.assertTrue(satir["son_esitleme"].endswith("+03:00"))

    def test_baglanmadan_onceki_eposta_okunmaz(self):
        self.bagla()
        self.cek()
        self.assertEqual(self.saklanan(), [])
        self.assertFalse([k for k in self.imap.komutlar if k.startswith("FETCH")])

    def test_ilgisiz_eposta_hic_saklanmaz_ve_icerigi_indirilmez(self):
        self.bagla()
        numara = self.imap.ekle(ileti("doktor@hastane.test", "Tahlil sonucunuz", "Özel bilgi"))
        self.imap.ekle(ileti(LIDER, "Ekip içi not"))
        self.imap.ekle(ileti("aday01@ornek.test", "Teslim edilemedi", Return_Path="<>"))
        hata = frappe.db.count("Error Log")
        self.cek()
        self.assertEqual(self.saklanan(), [])
        self.assertEqual(frappe.db.count("Unhandled Email", {"email_account": self.hesap().name}), 0)
        self.assertEqual(frappe.db.count("Error Log"), hata)
        self.assertEqual([k for k in self.imap.komutlar if k.startswith(f"FETCH {numara} ") and "HEADER" not in k], [])

    def test_kutu_salt_okunur_acilir_ve_ayni_eposta_ikinci_kez_okunmaz(self):
        self.bagla()
        self.imap.ekle(ileti("aday01@ornek.test"))
        self.cek()
        self.imap.komutlar.clear()
        self.cek()
        # Yeni e-posta yoksa sunucu son e-postayı döner. O e-posta yeniden okunmaz.
        self.assertEqual([k.split()[0] for k in self.imap.komutlar], ["AUTHENTICATE", "EXAMINE", "SEARCH", "LOGOUT"])
        self.assertEqual(len(self.saklanan()), 1)

    def test_baskasinin_musterisi_kisisel_kutudan_yazilmaz(self):
        """ADY-0001 kaydının temsilcisi başka ortaktır. Liderin kutusuna düşen e-posta o kaydı değiştirmez."""
        self.bagla(LIDER, "lider@sirket-ornek.com")
        self.imap.ekle(ileti("aday01@ornek.test", To="lider@sirket-ornek.com"))
        self.cek("lider@sirket-ornek.com")
        self.assertEqual(self.saklanan("lider@sirket-ornek.com"), [])
        self.assertEqual(self.yanit_olaylari(ORTAK, kayitlar.aday_getir, "ADY-0001"), [])

    def test_saklanan_eposta_kaydin_iznine_uyar_ve_listede_sizmaz(self):
        self.bagla()
        self.imap.ekle(ileti("aday01@ornek.test"))
        self.cek()
        ad = frappe.db.get_value("Communication", {"email_account": self.hesap().name})
        belge = frappe.get_doc("Communication", ad)
        self.assertEqual([belge.reference_doctype, belge.reference_name], ["CRM Lead", self.frappe_adi("CRM Lead", "ADY-0001")])
        baska_proje = sinama.ikinci_proje_kur()["sahip"]
        frappe.set_user("Administrator")
        # Frappe'nin CRM rolü e-posta okuma izni vermez.
        for kullanici in (LIDER, baska_proje):
            self.assertFalse(frappe.has_permission("Communication", "read", doc=ad, user=kullanici), kullanici)
        # "Inbox User" rolü o izni verir. O zaman bile e-postanın izni kaydın iznidir ve liste boş kalır.
        for kullanici in (ORTAK, LIDER, baska_proje):
            frappe.get_doc("User", kullanici).add_roles("Inbox User")
            kaydi_okur = frappe.has_permission("CRM Lead", "read", doc=belge.reference_name, user=kullanici)
            self.assertEqual(frappe.has_permission("Communication", "read", doc=ad, user=kullanici), kaydi_okur, kullanici)
        self.assertFalse(frappe.has_permission("Communication", "read", doc=ad, user=baska_proje))
        for kullanici in (LIDER, baska_proje):
            frappe.set_user(kullanici)
            self.assertNotIn(ad, frappe.get_list("Communication", pluck="name", limit=0))

    def test_parola_degisirse_kutu_hata_durumuna_gecer_ve_giris_yinelenmez(self):
        self.bagla()
        eski, self.imap.parola = self.imap.parola, "yeni-parola"
        self.cek()
        self.assertEqual(self.kutu_satiri()["durum"], "hata")
        self.assertEqual(self.kutu_satiri()["cumle"], posta_kutusu.HATA_CUMLELERI["parola"])
        self.assertEqual(self.kutu_satiri()["adres"], ADRES)
        deneme = len(self.baglananlar)
        self.cek()
        self.assertEqual(len(self.baglananlar), deneme)
        durum, yanit = self.istek(ORTAK, "POST", f"{KUTU}/kisisel/esitle")
        self.assertEqual([durum, yanit["kod"]], [409, "baglanti-hatali"])
        # Kutu dururken gelen yanıt yeniden bağlanınca okunur.
        self.imap.ekle(ileti("aday01@ornek.test"))
        self.assertNotEqual(eski, self.imap.parola)
        self.assertEqual(self.bagla(parola="yeni-parola")[1]["durum"], "bagli")
        self.cek()
        self.assertEqual(len(self.saklanan()), 1)

    def test_sunucu_kesintisi_hata_durumu_yapmaz_ve_kaldigi_yerden_surer(self):
        self.bagla()
        self.imap.ekle(ileti("aday01@ornek.test"))
        self.imap.koptu = True
        self.cek()
        self.assertEqual(self.kutu_satiri()["durum"], "bagli")
        self.imap.koptu = False
        self.cek()
        self.assertEqual(len(self.saklanan()), 1)

    def test_yonetici_sunucuyu_degistirirse_parola_yeni_sunucuya_gitmez(self):
        for liste in (None, "sirket-ornek.com = imap.sirket-ornek.com"):
            self.listeyi_yaz(LISTE)
            self.sayaclari_sil()
            self.bagla()
            self.listeyi_yaz(liste)
            once = len(self.baglananlar)
            self.cek()
            self.assertEqual(len(self.baglananlar), once)
            self.assertEqual(self.kutu_satiri()["cumle"], posta_kutusu.HATA_CUMLELERI["sunucu"])

    def test_numaralar_yenilenirse_eski_eposta_okunmaz(self):
        self.bagla()
        self.imap.gecerlilik = 8
        self.imap.ekle(ileti("aday01@ornek.test", "Eski"))
        self.cek()
        self.imap.ekle(ileti("aday01@ornek.test", "Yeni"))
        self.cek()
        self.assertEqual(self.saklanan(), ["Yeni"])

    def test_bozuk_eposta_kutuyu_durdurmaz_ve_icerigi_hata_kaydina_yazilmaz(self):
        self.bagla()
        self.imap.ekle(b"Subject: gizli-konu\n\ngizli-metin")
        self.imap.ekle(b"From: =?bozuk-kod?Q?=41?= <aday01@ornek.test>\nSubject: gizli-konu\nMessage-ID: <b@x>\n\ngizli-metin")
        self.imap.ekle(ileti("aday01@ornek.test", "Sağlam"))
        self.cek()
        # Python 3.14 ikinci iletinin bozuk gönderen satırını okuyabilir. O sürümde o ileti de saklanır.
        self.assertIn("Sağlam", self.saklanan())
        kayitlar_ = json.dumps(frappe.get_all("Error Log", fields=["method", "error"], order_by="creation desc", limit=5), ensure_ascii=False)
        self.assertNotIn("gizli", kayitlar_)

    def test_kilitlenen_veritabaninda_eposta_atlanmaz(self):
        self.bagla()
        self.imap.ekle(ileti("aday01@ornek.test"))
        with patch.object(gelen_eposta, "cozumle", side_effect=frappe.QueryDeadlockError), patch.object(frappe.db, "rollback", lambda **_: None):
            self.cek()
        self.cek()
        self.assertEqual(len(self.saklanan()), 1)

    def test_olay_yazilirken_kilitlenme_olursa_eposta_atlanmaz(self):
        """Kilitlenme Frappe'nin hatasıdır. Bildirimin içinde yutulsa da son hatanın bağlamında durur."""
        self.bagla()
        self.imap.ekle(ileti("aday01@ornek.test"))

        def sarili(*_, **__):
            try:
                raise frappe.QueryDeadlockError
            except Exception:
                raise RuntimeError("geri alma noktası yok")

        for hata in (frappe.QueryDeadlockError, frappe.QueryTimeoutError, sarili):
            with (
                patch.object(gelen_eposta.bildirim, "bildirim_yaz", side_effect=hata),
                patch.object(frappe.db, "rollback", self.kutuyu_silmeyen_geri_alma()),
            ):
                self.cek()
            self.assertEqual(self.saklanan(), [])
        self.cek()
        self.assertEqual(len(self.saklanan()), 1)

    def kutuyu_silmeyen_geri_alma(self):
        """Testte her şey tek işlemdedir. İşlemin tamamı yerine yalnız e-postanın yazdıkları geri alınır."""
        gercek = frappe.db.rollback
        return lambda *, save_point=None: gercek(save_point=save_point or posta_kutusu.GERI_ALMA_NOKTASI)

    def test_sure_sinirina_takilan_is_epostayi_atlamaz(self):
        self.bagla()
        self.imap.ekle(ileti("aday01@ornek.test", "gizli-konu"))
        yerler = ((gelen_eposta, "cozumle"), (gelen_eposta.bildirim, "bildirim_yaz"))
        for hedef, ad in yerler:
            with (
                patch.object(hedef, ad, side_effect=JobTimeoutException("süre doldu")),
                patch.object(frappe.db, "rollback", self.kutuyu_silmeyen_geri_alma()),
                self.assertRaises(JobTimeoutException) as tutulan,
            ):
                self.cek()
            # Frappe işin hatasını izle birlikte yazar. İz e-postayı taşıyan çerçeveye uzanmaz.
            iz = tutulan.exception.__traceback__
            adlar = []
            while iz:
                adlar.append(iz.tb_frame.f_code.co_name)
                iz = iz.tb_next
            self.assertNotIn("_birini_isle", adlar)
            self.assertIsNone(tutulan.exception.__context__)
        self.assertEqual(self.saklanan(), [])
        self.cek()
        self.assertEqual(len(self.saklanan()), 1)

    def test_sunucunun_vermedigi_eposta_atlanir_ve_kaydedilir(self):
        self.bagla()
        numara = self.imap.ekle(ileti("aday01@ornek.test", "Bozuk"))
        self.imap.ekle(ileti("aday01@ornek.test", "Sağlam"))
        self.imap.reddedilen[numara] = "gizli-yanıt"
        onceki = sinama.hata_adlari()
        self.cek()
        self.assertEqual(self.saklanan(), ["Sağlam"])
        kayit = sinama.yeni_hata_kaydi(onceki)
        self.assertEqual(kayit.method, "Posta kutusundaki bir e-posta okunamadı")
        self.assertIn(f"E-posta numarası: {numara}", kayit.error)
        self.assertNotIn("gizli", kayit.error)

    def test_sunucu_gecici_hata_derse_eposta_atlanmaz(self):
        self.bagla()
        numara = self.imap.ekle(ileti("aday01@ornek.test"))
        self.imap.reddedilen[numara] = "[UNAVAILABLE] Try later"
        self.cek()
        self.assertEqual(self.saklanan(), [])
        self.imap.reddedilen.clear()
        self.cek()
        self.assertEqual(len(self.saklanan()), 1)

    def test_yanit_adresi_ve_ozgun_gonderen_kimlik_sayilmaz(self):
        """`Reply-To` ve `X-Original-From` satırlarını gönderen istediği gibi yazar. Kimlik yalnız `From` satırıdır."""
        self.bagla()
        self.imap.ekle(ileti("kimse@baska.test", Reply_To="aday01@ornek.test"))
        self.imap.ekle(ileti("kimse@baska.test", X_Original_From="aday01@ornek.test"))
        # Kutunun sahibi gibi görünen e-posta da giden e-posta sayılmaz.
        self.imap.ekle(ileti("kimse@baska.test", To="aday01@ornek.test", Reply_To=ADRES))
        self.cek()
        self.assertEqual(self.saklanan(), [])
        self.imap.ekle(ileti("Ayşe Korkmaz <aday01@ornek.test>", Reply_To="baska@baska.test"))
        self.cek()
        belge = frappe.get_last_doc("Communication", {"email_account": self.hesap().name})
        self.assertEqual([belge.sender, belge.sender_full_name], ["aday01@ornek.test", "Ayşe Korkmaz"])

    def test_okuma_surerken_kaldirilan_kutunun_kalan_epostalari_okunmaz(self):
        self.bagla()
        for sira in range(3):
            self.imap.ekle(ileti("aday01@ornek.test", f"{sira}. e-posta"))
        ad = self.hesap().name

        def kaldir(numara):
            if numara == 6 and frappe.db.get_value("Email Account", ad, "enable_incoming"):
                posta_kutusu._kapat(ad)

        self.imap.okununca = kaldir
        self.cek()
        self.assertEqual(self.saklanan(), ["0. e-posta", "1. e-posta"])
        self.assertIsNone(self.hesap().sp_son_esitleme)

    def test_eski_okumanin_hatasi_yeni_baglanan_kutuya_yazilmaz(self):
        self.bagla()
        eski = self.hesap()
        yeni_parola = f"{self.parola}-yeni"
        gercek_kutu = posta_sunucusu.kutu

        def once_yeniden_baglan(sunucu, adres, password):
            # Okuma eski parolayla başladı. Kullanıcı o sırada kutuyu yeni parolasıyla yeniden bağladı.
            with patch.object(posta_sunucusu, "kutu", gercek_kutu):
                self.imap.parola = yeni_parola
                self.assertEqual(self.bagla(parola=yeni_parola)[0], 200)
            return gercek_kutu(sunucu, adres, password)

        with patch.object(posta_sunucusu, "kutu", once_yeniden_baglan), patch.object(frappe.db, "commit", lambda: None):
            posta_kutusu.cek(eski)
        self.assertEqual([self.hesap().enable_incoming, self.hesap().sp_hata], [1, None])
        self.assertEqual(self.kutu_satiri()["durum"], "bagli")
        # Parola gerçekten yanlışsa hata yine yazılır.
        self.imap.parola = "baska"
        self.cek()
        self.assertEqual(self.kutu_satiri()["durum"], "hata")

    def test_dugmeye_basan_kullanici_ekli_epostayi_da_okur(self):
        """“Şimdi denetleyin” işini kuyruk düğmeye basan kullanıcıyla çalıştırır. Ortağın Frappe izinleri dardır."""
        self.bagla()
        m = email.message_from_bytes(ileti("aday01@ornek.test", "Ekli yanıt"), policy=email.policy.default)
        m.add_attachment(b"deneme eki", maintype="text", subtype="plain", filename="not.txt")
        self.imap.ekle(m.as_bytes())
        hesap = self.hesap().name
        bizim = {"method": ("like", "%posta%")}
        hata = frappe.db.count("Error Log", bizim)
        posta_kutusu.cekmeyi_bagla(method="x", kwargs={}, transaction_type="job")
        frappe.set_user(ORTAK)
        with patch.object(frappe.db, "commit", lambda: None):
            frappe.call(posta_kutusu.CEKME_ISI, email_account=hesap)
        self.assertEqual(frappe.session.user, ORTAK)
        self.assertEqual(self.saklanan(), ["Ekli yanıt"])
        self.assertEqual(frappe.db.count("Error Log", bizim), hata)
        ad = frappe.db.get_value("Communication", {"email_account": hesap})
        ekler = frappe.get_all("File", filters={"attached_to_doctype": "Communication", "attached_to_name": ad}, fields=["file_name", "is_private"])
        self.assertEqual([(e.file_name.startswith("not"), e.is_private) for e in ekler], [(True, 1)])
        self.assertEqual(len(self.yanit_olaylari(ORTAK, kayitlar.aday_getir, "ADY-0001")), 1)

    def talep_ac(self, **alanlar) -> str:
        """Müşterinin 1 gün önce açtığı talep ve o talebin bir iletisi. İletiye yazılan yanıt talebe bağlanır."""
        frappe.set_user("Administrator")
        belge = frappe.get_doc(
            {"doctype": "HD Ticket", "subject": "Kurulum", "description": "x", "raised_by": "kimse@baska.test", "sp_proje": "istoc", **alanlar}
        ).insert(ignore_permissions=True)
        frappe.db.set_value("HD Ticket", belge.name, "creation", "2026-11-17 09:00:00", update_modified=False)
        frappe.get_doc(
            {
                "doctype": "Communication", "communication_type": "Communication", "communication_medium": "Email", "sent_or_received": "Sent",
                "subject": "Kurulum", "content": "x", "sender": DESTEK, "recipients": "kimse@baska.test", "message_id": "talep@sirket-ornek.com",
                "reference_doctype": "HD Ticket", "reference_name": belge.name,
            }
        ).insert(ignore_permissions=True)
        return str(belge.name)

    def test_kisisel_kutu_sahibinin_goremedigi_talebe_yazmaz(self):
        from sales_partner_core.crm import destek

        talep = self.talep_ac()
        self.bagla()
        self.imap.ekle(ileti("kimse@baska.test", "Birinci", In_Reply_To="<talep@sirket-ornek.com>"))
        self.cek()
        self.assertEqual(self.saklanan(), [])
        # Talep ortağa atanınca ortak talebi görür. Yeni yanıt o zaman yazılır.
        destek.sorumlu_yaz(talep, ORTAK, SAHIP, "Destek talebi")
        self.imap.ekle(ileti("kimse@baska.test", "İkinci", In_Reply_To="<talep@sirket-ornek.com>"))
        self.cek()
        self.assertEqual(self.saklanan(), ["İkinci"])
        self.assertEqual(frappe.db.get_value("Communication", {"subject": "İkinci"}, "reference_name"), talep)

    def test_kapali_kullanicinin_kutusu_okunmaz(self):
        self.bagla()
        frappe.db.set_value("User", ORTAK, "enabled", 0)
        once = len(self.baglananlar)
        self.cek()
        self.assertEqual(len(self.baglananlar), once)

    def test_ayni_anda_ikinci_okuma_calismaz(self):
        self.bagla()
        kilit = frappe.cache.make_key(f"sp_posta_kutusu:cekme:{self.hesap().name}")
        frappe.cache.set(kilit, 1, ex=60)
        self.addCleanup(frappe.cache.delete, kilit)
        once = len(self.baglananlar)
        self.cek()
        self.assertEqual(len(self.baglananlar), once)

    def test_oteki_hesaplari_frappe_kendi_islevi_okur(self):
        posta_kutusu.cekmeyi_bagla()
        posta_kutusu.cekmeyi_bagla()
        sinif = get_controller("Email Account")
        with patch.object(sinif, "get_inbound_mails", return_value=[]) as frappe_oku, patch.object(posta_kutusu, "cek") as bizim:
            frappe.get_doc("Email Account", "Mailgun").receive()
        frappe_oku.assert_called_once()
        bizim.assert_not_called()

    def test_kancalar_hooks_dosyasina_baglidir_ve_yeni_zamanlanmis_is_yoktur(self):
        self.assertIn(posta_kutusu.CEKME_KANCASI, frappe.get_hooks("before_job"))
        self.assertIn(posta_kutusu.CEKME_KANCASI, frappe.get_hooks("before_request"))
        self.assertIn(posta_kutusu.SAKLAMA_KANCASI, frappe.get_hooks("doc_events")["Communication"]["before_insert"])
        # Tek zamanlanmış iş sabah işidir. O iş posta kutusunu okumaz.
        self.assertEqual(
            frappe.get_hooks("scheduler_events", app_name="sales_partner_core"),
            {"cron": {"0 9 * * *": ["sales_partner_core.crm.sabah_isi.sabah_isi"]}},
        )
        kaynak = inspect.getsource(sabah_isi)
        for ad in ("posta_kutusu", "posta_sunucusu", "Email Account", "email_account"):
            self.assertNotIn(ad, kaynak)


class TestOrtakKutu(KutuTesti):
    def setUp(self):
        super().setUp()
        self.assertEqual(self.bagla(SAHIP, DESTEK, tur="ortak")[0], 200)

    def test_yanit_kaydin_temsilcisine_bildirilir(self):
        self.assertIsNone(self.hesap(DESTEK).connected_user)
        self.imap.ekle(ileti("aday01@ornek.test", To=DESTEK))
        self.cek(DESTEK)
        olay = self.yanit_olaylari(ORTAK, kayitlar.aday_getir, "ADY-0001")
        self.assertEqual([o["eposta"]["kutu_adi"] for o in olay], ["Ortak e-posta"])
        self.assertEqual([s["kayit_kodu"] for s in self.yanit_bildirimleri(ORTAK)], ["ADY-0001"])
        self.assertEqual(self.yanit_bildirimleri(SAHIP), [])

    def test_taninmayan_gonderen_saklanmaz(self):
        self.imap.ekle(ileti("kimse@baska.test", To=DESTEK))
        self.cek(DESTEK)
        self.assertEqual(self.saklanan(DESTEK), [])

    def test_ortak_kutu_oteki_projenin_kaydina_yazmaz(self):
        ikinci = sinama.ikinci_proje_kur()
        frappe.set_user("Administrator")
        frappe.get_doc(
            {"doctype": "CRM Lead", "first_name": "Ayşe", "last_name": "Korkmaz", "email": "aday01@ornek.test", "lead_owner": ikinci["ortak"]}
        ).insert(ignore_permissions=True)
        # Bilgi satırındaki öteki proje kullanıcısı da hedefi değiştiremez.
        self.imap.ekle(ileti("aday01@ornek.test", To=DESTEK, Cc=ikinci["ortak"]))
        self.cek(DESTEK)
        self.assertEqual(len(self.yanit_bildirimleri(ORTAK)), 1)
        self.assertEqual(self.yanit_bildirimleri(ikinci["ortak"]), [])

    def test_oteki_projenin_sahibi_kutuyu_gormez(self):
        ikinci = sinama.ikinci_proje_kur()
        self.assertEqual(self.kutu_satiri(ikinci["sahip"], "ortak")["durum"], "kurulmadi")
        self.assertEqual(self.istek(ikinci["sahip"], "DELETE", f"{KUTU}/ortak")[0], 200)
        self.assertEqual(self.hesap(DESTEK).enable_incoming, 1)


class TestOauthKutusununGizliligi(KutuTesti):
    """Gmail ve Outlook kutusunu Frappe'nin işlevi okur. Saklama kancası o kutuda da geçerlidir."""

    def ekle(self, gonderen: str, **alanlar):
        belge = frappe.get_doc(
            {
                "doctype": "Communication", "communication_type": "Communication", "communication_medium": "Email",
                "sent_or_received": "Received", "subject": "Ynt", "content": "x", "sender": gonderen, "recipients": ORTAK,
                "email_account": "Mailgun", **alanlar,
            }
        )
        belge.flags.in_receive = True
        return belge.insert(ignore_permissions=True)

    def test_ilgisiz_eposta_saklanmaz_ve_bagli_olmayan_hesap_etkilenmez(self):
        frappe.set_user("Administrator")
        # Mailgun hesabı bağlı kutu değildir. O hesapta Frappe'nin davranışı değişmez.
        self.assertTrue(self.ekle("kimse@baska.test").name)
        kutu = {"tur": "gmail", "kullanici": ORTAK, "proje": "istoc", "adres": "seda@gmail.test"}
        with patch.object(gelen_eposta, "bagli_kutu", return_value=kutu):
            with self.assertRaises(posta_kutusu.SentEmailInInboxError):
                self.ekle("kimse@baska.test")
            # Göndereni okunamayan e-posta da ilgisizdir.
            with self.assertRaises(posta_kutusu.SentEmailInInboxError):
                self.ekle("")
            self.assertEqual(self.ekle("aday01@ornek.test").reference_name, self.frappe_adi("CRM Lead", "ADY-0001"))
            with patch.object(gelen_eposta, "_gonderenden", side_effect=RuntimeError("x")), self.assertRaises(posta_kutusu.SentEmailInInboxError):
                self.ekle("aday01@ornek.test")

    def hesap_bagla(self, **alanlar):
        """Sitedeki "Mailgun" hesabını, projenin Gmail bağlantısında seçili `Connected App` kaydıyla çalışır yapar."""
        frappe.set_user("Administrator")
        frappe.db.set_value("Email Account", "Mailgun", {"connected_app": "ornek-uygulama", "connected_user": ORTAK, **alanlar})
        yama = patch.object(gelen_eposta.baglanti, "_uygulamanin_turu", return_value="gmail")
        yama.start()
        self.addCleanup(yama.stop)

    def test_helpdesk_destek_hesabinin_epostasi_elenmez(self):
        """Helpdesk hesabı CRM'de seçili uygulamayı kullanabilir. Hesap yine kişisel kutu sayılmaz."""
        self.hesap_bagla(sp_proje="istoc")
        with self.assertRaises(posta_kutusu.SentEmailInInboxError):
            self.ekle("kimse@baska.test")
        frappe.db.set_value("Email Account", "Mailgun", "append_to", "HD Ticket")
        self.assertTrue(self.ekle("kimse@baska.test").name)
        frappe.db.set_value("Email Account", "Mailgun", "append_to", None)
        frappe.get_doc(
            {
                "doctype": "IMAP Folder", "parent": "Mailgun", "parenttype": "Email Account", "parentfield": "imap_folder",
                "folder_name": "INBOX", "append_to": "HD Ticket",
            }
        ).db_insert()
        self.assertTrue(self.ekle("kimse@baska.test").name)

    def test_crmin_kurmadigi_hesapta_talep_epostasi_elenmez(self):
        talep = frappe.get_doc({"doctype": "HD Ticket", "subject": "Yeni", "description": "x", "raised_by": "kimse@baska.test"}).insert()
        self.hesap_bagla(sp_proje=None)
        self.assertEqual(self.ekle("kimse@baska.test", reference_doctype="HD Ticket", reference_name=talep.name).reference_name, str(talep.name))

    def test_sutun_yoksa_kanca_hic_sorgu_yapmaz(self):
        """`migrate` bitmeden ya da CRM kurulu değilken `sp_kutu` sütunu yoktur. Alım bozulmamalıdır."""
        gercek = frappe.db.get_value

        def sutunsuz(tablo, *a, **k):
            if tablo == "Email Account" and "sp_kutu" in str(a):
                raise frappe.db.OperationalError(1054, "Unknown column 'sp_kutu'")
            return gercek(tablo, *a, **k)

        hata = frappe.db.count("Error Log")
        with patch.object(frappe.db, "has_column", return_value=False), patch.object(frappe.db, "get_value", sutunsuz):
            self.assertTrue(self.ekle("kimse@baska.test").name)
        self.assertEqual(frappe.db.count("Error Log"), hata)

    def test_kancanin_kendi_hatasi_baska_hesabin_epostasini_engellemez(self):
        with patch.object(gelen_eposta, "bagli_kutu", side_effect=RuntimeError("x")):
            self.assertTrue(self.ekle("kimse@baska.test").name)
            with patch.object(gelen_eposta.frappe, "log_error", side_effect=RuntimeError("y")):
                self.assertTrue(self.ekle("kimse@baska.test").name)

    def test_gmail_kutusunda_da_kimlik_yalniz_from_satiridir(self):
        """Kutuyu Frappe okur. Gönderen, e-posta `Communication` kaydına dönüşmeden önce düzeltilir."""
        ham = ileti("Kimse <kimse@baska.test>", Reply_To="aday01@ornek.test")

        class Hesap:
            name, get = "Mailgun", staticmethod(lambda alan: None)

            def receive(self):
                raise AssertionError("bu testte çağrılmaz")

            def get_inbound_mails(self):
                return [posta_kutusu.InboundMail(ham, frappe.get_doc("Email Account", "Mailgun"))]

        with patch.object(posta_kutusu, "get_controller", return_value=Hesap):
            posta_kutusu.cekmeyi_bagla()
            posta_kutusu.cekmeyi_bagla()
        # Bağlı olmayan hesapta Frappe'nin kuralı değişmez.
        self.assertEqual(Hesap().get_inbound_mails()[0].from_email, "aday01@ornek.test")
        self.hesap_bagla(sp_proje="istoc")
        posta = Hesap().get_inbound_mails()[0]
        self.assertEqual([posta.from_email, posta.from_real_name], ["kimse@baska.test", "Kimse"])


# --- Yönetici ayarı -----------------------------------------------------------------------------


class TestYoneticiAyari(KutuTesti):
    def yaz(self, liste: str, kullanici: str = SAHIP):
        durum, ayar = self.istek(SAHIP, "GET", "crm/eposta/ayarlar")
        self.assertEqual(durum, 200, ayar)
        alanlar = {**ayar["alanlar"], "gonderim_yolu": "frappe-hesabi", "gonderen_adi": "Örnek", "gonderen_adresi": "satis@ornek.test"}
        govde = {"surum": ayar["surum"], "bolum": "eposta-gonderimi", "alanlar": {**alanlar, "posta_sunuculari": liste}}
        return self.istek(kullanici, "PUT", "crm/eposta/ayarlar", govde)

    def test_sahip_listeyi_duzenler(self):
        with cozumle(GENEL_IP):
            durum, yanit = self.yaz("Yeni-Ornek.com=imap.yeni-ornek.com")
        self.assertEqual(durum, 200, yanit)
        self.assertEqual(yanit["alanlar"]["posta_sunuculari"], "yeni-ornek.com = imap.yeni-ornek.com")
        self.assertEqual(self.istek(ORTAK, "GET")[1]["alan_adlari"], ["yeni-ornek.com"])

    def test_ic_aga_cozulen_ya_da_hatali_satir_kaydedilmez(self):
        with cozumle("10.0.0.7"):
            durum, yanit = self.yaz("yeni-ornek.com = imap.yeni-ornek.com")
        self.assertEqual([durum, yanit["mesaj"]], [400, "“imap.yeni-ornek.com” sunucusu internette bulunamadı. Sunucunun adını denetleyin."])
        durum, yanit = self.yaz("yeni-ornek.com = 127.0.0.1")
        self.assertEqual(durum, 400)
        self.assertIn("1. satır", yanit["mesaj"])
        frappe.set_user("Administrator")
        self.assertEqual(eposta.ayar_belgesi("istoc").posta_sunuculari, LISTE)

    def test_degismeyen_sunucu_yeniden_cozulmez(self):
        with patch.object(posta_sunucusu.socket, "getaddrinfo", side_effect=OSError):
            self.assertEqual(self.yaz(LISTE)[0], 200)

    def test_ortak_ayari_degistiremez(self):
        self.assertEqual(self.yaz(LISTE, ORTAK)[0], 403)
