"""Yapay zekâ katmanının Frappe tarafı: yetki, şifreli anahtar, depo, uçlar, hata kaydı ve asistan bağlantısı.

Çalıştırma: `bench --site sales-partner.localhost run-tests --module sales_partner_core.yapay_zeka.test_frappe_tarafi`

Hiçbir test gerçek sağlayıcıya gitmez. Sağlayıcının yerinde sahte taşıyıcı durur.
İstekler gerçek yönlendiriciden geçer: yol tablosu, oturum, rol ve hata çevirisi birlikte denenir.

Kabul cümleleri proje sahibinin isteğinden gelir:
- Anahtarı yalnız süper admin ekler ve görür. Bu sitede süper admin sistem yöneticisidir.
- Anahtarın değeri hiçbir yanıtta, hiçbir kayıtta ve hata kaydında görünmez.
- Bir anahtarın sınırı dolunca istek sıradaki anahtara geçer ve geçiş kaydedilir.
- Anahtar yokken özellikler bugünkü gibi çalışır. Kurallı cevap yapay zekâ diye etiketlenmez.
"""

from __future__ import annotations

import json
from contextlib import contextmanager, nullcontext
from unittest.mock import patch

import frappe
from frappe.utils.password import get_decrypted_password

from sales_partner_core import rest, sinama
from sales_partner_core.crm.test_crm import MUHASEBE, ORTAK, SAHIP, CrmTesti
from sales_partner_core.yapay_zeka import ayarlar, cagri, yollar
from sales_partner_core.yapay_zeka import depo as depo_modulu
from sales_partner_core.yapay_zeka.cekirdek import durum as durum_kurallari
from sales_partner_core.yapay_zeka.cekirdek import hatalar as h
from sales_partner_core.yapay_zeka.cekirdek import istem
from sales_partner_core.yapay_zeka.cekirdek.hatalar import Siniflama
from sales_partner_core.yapay_zeka.cekirdek.sinama import SahteTasiyici, ag_kilidi_kurulu, ag_kilidini_kur, yanit
from sales_partner_core.yapay_zeka.cekirdek.turler import CagriBaglami
from sales_partner_core.yapay_zeka.depo import ANAHTAR, GECIS, KULLANIM, SAGLAYICI, FrappeDeposu

ag_kilidini_kur()

KEY_1 = "sk-ant-TEST-GIZLI-birinci-anahtar-AAAA1111"
KEY_2 = "sk-ant-TEST-GIZLI-ikinci-anahtar-BBBB2222"
KEY_3 = "sk-oai-TEST-GIZLI-ucuncu-anahtar-CCCC3333"
KEY_FLOW = "sk-ant-TEST-GIZLI-frappe-ekrani-DDDD4444"
ANAHTARLAR = (KEY_1, KEY_2, KEY_3, KEY_FLOW)
YONETICI = "yz.yonetici@ornek.test"
PANEL_YONETICISI = "yz.panel@ornek.test"
SORU = "Bu ay ne kadar kazandım?"
MODEL_CEVABI = "Bu ay hakedişiniz hesaplandı. Ayrıntı aşağıdaki kaynaklardadır."

ANTHROPIC_TAMAM = {"content": [{"type": "text", "text": MODEL_CEVABI}], "stop_reason": "end_turn", "usage": {"input_tokens": 120, "output_tokens": 30}}
OPENAI_TAMAM = {
    "status": "completed",
    "output": [{"type": "message", "content": [{"type": "output_text", "text": MODEL_CEVABI}]}],
    "usage": {"input_tokens": 90, "output_tokens": 20},
}


def anthropic_hatasi(durum: int, tur: str, basliklar: dict | None = None, ileti: str = "x"):
    return yanit(durum, {"type": "error", "error": {"type": tur, "message": ileti}}, basliklar)


def anahtari_geri_yazan_yanitlar() -> tuple:
    """Sağlayıcı hata iletisinde anahtarı geri yazıyor. Yanıt bir işlevin içinde kurulur: test çerçevesinde açık durmaz."""
    return (anthropic_hatasi(429, "rate_limit_error", {"retry-after": "5"}, ileti=f"invalid x-api-key: {KEY_1}"),)


def patlayan_siniflandirma(api, durum, basliklar, secret_metin, simdi):
    """Gerçek işlevin imzasıyla hata verir. Sahte nesne kullanılmaz: onun çerçevesi girdileri açık yazardı."""
    raise RuntimeError("beklenmeyen")


def patlayan_yazma(self, kayit):
    raise RuntimeError("beklenmeyen")


@contextmanager
def kesinlestirmesiz():
    """Depo yazılarını hemen kesinleştirir. Testte kesinleştirme veritabanına gitmez: test bitince her şey geri alınır."""
    # Katman beklenmeyen hatada işlemi geri de alır. Testte o da veritabanına gitmez: testin kayıtları silinmesin.
    with patch.object(frappe.db, "commit", lambda *a, **k: None), patch.object(frappe.db, "rollback", lambda *a, **k: None):
        yield


@contextmanager
def sahte_saglayici(*yanitlar):
    tasiyici = SahteTasiyici(*yanitlar)
    with patch.object(cagri, "tasiyici", lambda: tasiyici):
        yield tasiyici


def kullanici_ac(eposta: str, rol: str) -> None:
    if not frappe.db.exists("User", eposta):
        kayit = frappe.get_doc({"doctype": "User", "email": eposta, "first_name": "YZ", "last_name": rol, "send_welcome_email": 0, "enabled": 1}).insert()
        kayit.add_roles(rol)


class YzTesti(CrmTesti):
    def setUp(self):
        super().setUp()
        frappe.set_user("Administrator")
        kullanici_ac(YONETICI, "System Manager")
        self.panel_rolu_var = bool(frappe.db.exists("Role", "Marketplace Admin"))
        if self.panel_rolu_var:
            kullanici_ac(PANEL_YONETICISI, "Marketplace Admin")
        # Test başka testin ya da sitenin bıraktığı ayardan etkilenmesin. Silme test bitince geri alınır.
        for tablo in (ANAHTAR, SAGLAYICI, GECIS, KULLANIM):
            frappe.db.delete(tablo)
        frappe.db.delete("Singles", {"doctype": depo_modulu.AYAR})
        # Birinci güvenlik ağı: test sahte sağlayıcı kurmayı unutursa istek ağa çıkmaz. Boş taşıyıcı her isteği reddeder.
        yama = patch.object(cagri, "tasiyici", lambda: SahteTasiyici())
        yama.start()
        self.addCleanup(yama.stop)
        # İkinci güvenlik ağı: test birinci ağı kaldırsa bile gerçek taşıyıcı hata verir. Kilit bu teste bağlı değildir.
        ag_kilidini_kur()
        self.assertTrue(ag_kilidi_kurulu(), "Ağ kilidi kurulu değil. Test gerçek sağlayıcıya gidebilir.")

    def cagir(self, yontem: str, yol: str, govde=None, sorgu=None):
        durum, cevap, _ = sinama.cagir(yontem, f"yapay-zeka/{yol}", govde, sorgu)
        return durum, cevap

    def yonetici_ol(self, kullanici: str = "Administrator"):
        frappe.set_user(kullanici)

    def anahtar_ekle(self, kod: str, etiket: str, key_degeri: str, beklenen: int = 201) -> dict:
        durum, cevap = self.cagir("POST", f"saglayicilar/{kod}/anahtarlar", {"etiket": etiket, "api_key": key_degeri})
        self.assertEqual(durum, beklenen, cevap)
        return cevap

    def gizli_yok(self, *degerler):
        metin = json.dumps(degerler, ensure_ascii=False, default=str)
        for key_degeri in ANAHTARLAR:
            self.assertNotIn(key_degeri, metin)


class TestYetki(YzTesti):
    def ornek_istekler(self) -> list:
        """Her ayar ucuna bir istek. Yol tablosu büyürse bu liste de büyümelidir."""
        istekler = [
            ("GET", "ayarlar", None),
            ("PATCH", "ayarlar", {"etkin": False}),
            ("POST", "saglayicilar", {"kod": "openai"}),
            ("PUT", "saglayicilar/sira", {"sira": []}),
            ("PATCH", "saglayicilar/anthropic", {"etkin": False}),
            ("DELETE", "saglayicilar/anthropic", None),
            ("POST", "saglayicilar/anthropic/anahtarlar", {"etiket": "Sızma", "api_key": KEY_2}),
            ("PATCH", f"anahtarlar/{self.kimlik}", {"etkin": False}),
            ("DELETE", f"anahtarlar/{self.kimlik}", None),
            ("POST", f"anahtarlar/{self.kimlik}/dene", None),
            ("GET", "kullanim", None),
            ("GET", "gecisler", None),
            ("GET", "rapor", None),
        ]
        self.assertEqual(len(istekler), len(yollar.AYAR_YOLLARI), "Her ayar ucunun yetki testi olmalı.")
        return istekler

    def setUp(self):
        super().setUp()
        self.kimlik = self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)["kimlik"]

    def test_ayar_uclarini_yalniz_sistem_yoneticisi_acar(self):
        onceki = frappe.get_all(ANAHTAR, fields=["name", "etkin", "durum"], order_by="name asc")
        reddedilenler = [("Guest", 401, "oturum-yok"), (SAHIP, 403, "yetki-yok"), (MUHASEBE, 403, "yetki-yok"), (ORTAK, 403, "yetki-yok")]
        if self.panel_rolu_var:
            # iStoc panelinin yöneticisi platform işletmecisidir, süper admin değildir.
            reddedilenler.append((PANEL_YONETICISI, 403, "yetki-yok"))
        for kullanici, beklenen_durum, beklenen_kod in reddedilenler:
            frappe.set_user(kullanici)
            with sahte_saglayici() as tasiyici:
                for yontem, yol, govde in self.ornek_istekler():
                    durum, cevap = self.cagir(yontem, yol, govde)
                    self.assertEqual((durum, cevap["kod"]), (beklenen_durum, beklenen_kod), (kullanici, yontem, yol))
                    self.gizli_yok(cevap)
            self.assertEqual(tasiyici.cagrilar, [], kullanici)
        frappe.set_user("Administrator")
        self.assertEqual(frappe.get_all(ANAHTAR, fields=["name", "etkin", "durum"], order_by="name asc"), onceki)
        self.assertFalse(frappe.db.exists(SAGLAYICI, "openai"))

    def test_sistem_yoneticisi_ve_administrator_ayari_acar(self):
        for kullanici in (YONETICI, "Administrator"):
            frappe.set_user(kullanici)
            durum, cevap = self.cagir("GET", "ayarlar")
            self.assertEqual(durum, 200, kullanici)
            self.assertEqual([s["kod"] for s in cevap["saglayicilar"]], ["anthropic"])

    def test_durum_ucunu_her_rol_okur_ve_yalniz_uc_alan_gorur(self):
        for kullanici in (SAHIP, MUHASEBE, ORTAK):
            frappe.set_user(kullanici)
            durum, cevap = self.cagir("GET", "durum")
            self.assertEqual(durum, 200, kullanici)
            self.assertEqual(cevap, {"kullanilabilir": True, "kod": None, "cumle": "Yapay zekâ kullanıma hazır."})
        frappe.set_user("Guest")
        self.assertEqual(self.cagir("GET", "durum")[0], 401)

    def test_proje_sahibi_kayitlari_frappe_yolundan_da_okuyamaz(self):
        frappe.set_user(SAHIP)
        for tablo in (ANAHTAR, SAGLAYICI, GECIS, KULLANIM, depo_modulu.AYAR):
            self.assertFalse(frappe.has_permission(tablo, "read"), tablo)
            self.assertFalse(frappe.has_permission(tablo, "write"), tablo)
        with self.assertRaises(frappe.PermissionError):
            frappe.get_list(ANAHTAR, fields=["name", "son_dort"])

    def test_gecis_ve_kullanim_kaydi_degistirilemez_ve_silinemez(self):
        with kesinlestirmesiz(), sahte_saglayici(anthropic_hatasi(500, "api_error")):
            ayarlar.anahtar_dene(self.kimlik, tasiyici=cagri.tasiyici())
        kayit = frappe.get_last_doc(KULLANIM)
        kayit.sonuc = "tamam"
        self.assertRaises(frappe.ValidationError, kayit.save)
        self.assertRaises(frappe.ValidationError, frappe.delete_doc, KULLANIM, kayit.name)


class TestAnahtarlar(YzTesti):
    def test_anahtar_sifreli_saklanir_ve_hicbir_yanitta_donmez(self):
        eklenen = self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)
        self.assertEqual((eklenen["etiket"], eklenen["son_dort"], eklenen["durum"], eklenen["kaynak"]), ("Ana anahtar", "1111", "hazir", "kendi"))
        self.assertEqual(eklenen["durum_cumlesi"], "Bu anahtar kullanıma hazır.")
        durum, gorunum = self.cagir("GET", "ayarlar")
        self.gizli_yok(eklenen, gorunum)
        # Bilinen sağlayıcıya ilk anahtar eklenince sağlayıcı varsayılan modellerle açılır ve birincil olur.
        (saglayici,) = gorunum["saglayicilar"]
        self.assertEqual((saglayici["kod"], saglayici["birincil"], saglayici["hazir_anahtar_sayisi"]), ("anthropic", True, 1))
        self.assertEqual(saglayici["modeller"], {"hizli": "claude-haiku-5-5", "dengeli": "claude-sonnet-5-6", "guclu": "claude-opus-5-6"})
        # Tabloda değer yoktur. Değer şifreli kasadadır ve yalnız sunucu çözer.
        kimlik = eklenen["kimlik"]
        self.assertNotIn(KEY_1, str(frappe.db.sql("select * from `tabSP YZ Anahtar` where name = %s", (kimlik,))))
        kasa = frappe.db.sql("select password from `__Auth` where doctype = %s and name = %s", (ANAHTAR, kimlik))
        self.assertNotIn(KEY_1, str(kasa))
        self.assertEqual(get_decrypted_password(ANAHTAR, kimlik, "api_key"), KEY_1)
        # Frappe'nin kendi kayıt ucu da değeri dönmez.
        self.assertNotIn(KEY_1, json.dumps(frappe.get_doc(ANAHTAR, kimlik).as_dict(), default=str))
        denetim = frappe.get_all("SP Denetim Kaydi", filters={"islem": "yz.anahtar-ekle", "belge_adi": kimlik}, fields=["kullanici", "ozet", "veri"])
        self.assertEqual(len(denetim), 1)
        self.assertEqual(denetim[0].kullanici, "Administrator")
        self.gizli_yok(denetim)

    def test_bir_saglayiciya_birden_cok_anahtar_eklenir_ve_sira_birincili_belirler(self):
        self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)
        self.anahtar_ekle("anthropic", "Yedek anahtar", KEY_2)
        self.anahtar_ekle("openai", "OpenAI anahtarı", KEY_3)
        _, gorunum = self.cagir("GET", "ayarlar")
        self.assertEqual([(s["kod"], s["birincil"], [a["etiket"] for a in s["anahtarlar"]]) for s in gorunum["saglayicilar"]],
                         [("anthropic", True, ["Ana anahtar", "Yedek anahtar"]), ("openai", False, ["OpenAI anahtarı"])])
        durum, yeni = self.cagir("PUT", "saglayicilar/sira", {"sira": ["openai", "anthropic"]})
        self.assertEqual(durum, 200, yeni)
        self.assertEqual([(s["kod"], s["birincil"]) for s in yeni["saglayicilar"]], [("openai", True), ("anthropic", False)])
        # Birincil kapatılınca sıradaki açık sağlayıcı birincil olur.
        _, kapali = self.cagir("PATCH", "saglayicilar/openai", {"etkin": False})
        self.assertEqual([(s["kod"], s["birincil"]) for s in kapali["saglayicilar"]], [("openai", False), ("anthropic", True)])
        self.assertEqual(frappe.db.count("SP Denetim Kaydi", {"islem": "yz.sira-degistir"}), 1)

    def test_kademe_modeli_degistirilir(self):
        self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)
        durum, cevap = self.cagir("PATCH", "saglayicilar/anthropic", {"modeller": {"guclu": "claude-fable-5-2"}})
        self.assertEqual(durum, 200, cevap)
        self.assertEqual(cevap["saglayicilar"][0]["modeller"]["guclu"], "claude-fable-5-2")
        self.assertEqual(cevap["saglayicilar"][0]["modeller"]["hizli"], "claude-haiku-5-5")

    def test_anahtar_kapatilir_yenilenir_ve_silinir(self):
        kimlik = self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)["kimlik"]
        with kesinlestirmesiz():
            FrappeDeposu().durum_guncelle(kimlik, durum_kurallari.hata(Siniflama(h.ANAHTAR_GECERSIZ), 1.0))
        _, kapali = self.cagir("PATCH", f"anahtarlar/{kimlik}", {"etkin": False})
        self.assertEqual((kapali["etkin"], kapali["durum"], kapali["durum_cumlesi"]), (False, "gecersiz", "Bu anahtar kapalı. Sistem bu anahtarı kullanmaz."))
        surum = frappe.db.get_value(ANAHTAR, kimlik, "sir_surumu")
        durum, yenilenen = self.cagir("PATCH", f"anahtarlar/{kimlik}", {"api_key": KEY_2, "etkin": True})
        self.assertEqual(durum, 200, yenilenen)
        # Yeni değer durumu sıfırlar, son dört harfi ve sürümü yeniler.
        self.assertEqual((yenilenen["son_dort"], yenilenen["durum"], yenilenen["etkin"]), ("2222", "hazir", True))
        self.assertEqual(frappe.db.get_value(ANAHTAR, kimlik, "sir_surumu"), surum + 1)
        self.assertEqual(get_decrypted_password(ANAHTAR, kimlik, "api_key"), KEY_2)
        self.gizli_yok(yenilenen)
        self.assertEqual(self.cagir("DELETE", f"anahtarlar/{kimlik}")[0], 204)
        self.assertFalse(frappe.db.exists(ANAHTAR, kimlik))
        self.assertEqual(self.cagir("DELETE", f"anahtarlar/{kimlik}")[0], 404)

    def test_hatali_girdiler(self):
        self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)
        durumlar = [
            ("POST", "saglayicilar/anthropic/anahtarlar", {"etiket": "Kısa", "api_key": "abc"}, 400, "anahtar-gecersiz"),
            ("POST", "saglayicilar/anthropic/anahtarlar", {"etiket": "Boşluklu", "api_key": "sk-ant boşluklu anahtar"}, 400, "anahtar-gecersiz"),
            ("POST", "saglayicilar/anthropic/anahtarlar", {"etiket": "", "api_key": KEY_2}, 400, "etiket-gecersiz"),
            ("POST", "saglayicilar/anthropic/anahtarlar", {"etiket": "Ana anahtar", "api_key": KEY_2}, 409, "etiket-var"),
            ("POST", "saglayicilar/anthropic/anahtarlar", [1], 400, "govde-gecersiz"),
            ("POST", "saglayicilar/bilinmeyen/anahtarlar", {"etiket": "X", "api_key": KEY_2}, 404, "saglayici-yok"),
            ("POST", "saglayicilar", {"kod": "sirket-ici", "api": "chat_completions", "taban_adres": "http://sifresiz.ornek.test/v1"}, 400, "saglayici-gecersiz"),
            ("POST", "saglayicilar", {"kod": "anthropic"}, 409, "saglayici-var"),
            ("PUT", "saglayicilar/sira", {"sira": ["openai"]}, 400, "sira-gecersiz"),
            ("PATCH", "saglayicilar/anthropic", {"modeller": {"en-iyi": "x"}}, 400, "kademe-gecersiz"),
            ("PATCH", "saglayicilar/anthropic", {"modeller": {"hizli": "boşluklu model"}}, 400, "model-gecersiz"),
            ("PATCH", "saglayicilar/anthropic", {"taban_adres": "http://sifresiz.ornek.test"}, 400, "saglayici-gecersiz"),
            ("POST", "saglayicilar/anthropic/anahtarlar", {"etiket": "Y", "api_key": KEY_2, "izinli_modeller": "claude"}, 400, "izinli-modeller-gecersiz"),
            ("POST", "saglayicilar/azure/anahtarlar", {"etiket": "Y", "api_key": KEY_2}, 404, "saglayici-yok"),
            ("PATCH", "ayarlar", {"gunluk_proje_siniri": -1}, 400, "sinir-gecersiz"),
            ("PATCH", "ayarlar", {"etkin": "evet"}, 400, "etkin-gecersiz"),
            ("PATCH", "anahtarlar/yok-boyle-bir-anahtar", {"etkin": False}, 404, "anahtar-yok"),
        ]
        for yontem, yol, govde, beklenen_durum, beklenen_kod in durumlar:
            durum, cevap = self.cagir(yontem, yol, govde)
            self.assertEqual((durum, cevap.get("kod")), (beklenen_durum, beklenen_kod), (yontem, yol, cevap))
            self.gizli_yok(cevap)
        self.assertEqual(frappe.db.count(ANAHTAR), 1)

    def test_ozel_saglayici_eklenir(self):
        durum, cevap = self.cagir("POST", "saglayicilar", {"kod": "sirket-ici", "api": "chat_completions", "taban_adres": "https://yz.ornek.test/v1", "modeller": {"dengeli": "model-a"}})
        self.assertEqual(durum, 201, cevap)
        (ozel,) = cevap["saglayicilar"]
        self.assertEqual((ozel["kod"], ozel["api"], ozel["modeller"]), ("sirket-ici", "chat_completions", {"hizli": None, "dengeli": "model-a", "guclu": None}))
        self.assertEqual(self.cagir("DELETE", "saglayicilar/sirket-ici")[0], 204)

    def test_anahtar_denemesi_sonucu_siniflandirir(self):
        kimlik = self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)["kimlik"]
        ileti = f"invalid x-api-key: {KEY_1}"
        with sahte_saglayici(anthropic_hatasi(401, "authentication_error", ileti=ileti)) as tasiyici:
            durum, kotu = self.cagir("POST", f"anahtarlar/{kimlik}/dene")
        self.assertEqual(durum, 200, kotu)
        self.assertEqual((kotu["tamam"], kotu["sinif"], kotu["cumle"]), (False, "anahtar-gecersiz", "Sağlayıcı bu anahtarı kabul etmedi."))
        self.assertEqual((kotu["anahtar"]["durum"], kotu["anahtar"]["durum_cumlesi"]), ("gecersiz", "Sağlayıcı bu anahtarı kabul etmedi. Anahtarı yenileyin ya da silin."))
        # Deneme küçük ve gerçek biçimli bir istektir: en ucuz kademe, kısa cevap.
        self.assertEqual(tasiyici.cagrilar[0]["govde"]["model"], "claude-haiku-5-5")
        self.assertEqual(tasiyici.cagrilar[0]["basliklar"]["x-api-key"], KEY_1)
        # Sağlayıcı anahtarı iletisinde geri yazdı. Yanıt ve kayıtlar bunu taşımaz.
        self.gizli_yok(kotu, frappe.get_all(KULLANIM, fields=["*"]), frappe.get_all("SP Denetim Kaydi", filters={"islem": "yz.anahtar-dene"}, fields=["*"]))
        with sahte_saglayici(yanit(200, ANTHROPIC_TAMAM, {"request-id": "req_42"})):
            _, iyi = self.cagir("POST", f"anahtarlar/{kimlik}/dene")
        self.assertEqual((iyi["tamam"], iyi["cumle"], iyi["istek_kimligi"]), (True, "Anahtar çalışıyor. Sağlayıcı deneme isteğini yanıtladı.", "req_42"))
        self.assertEqual(iyi["anahtar"]["durum"], "hazir")

    def test_yonetici_tukenen_anahtari_yeniden_acar(self):
        kimlik = self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)["kimlik"]
        with kesinlestirmesiz():
            FrappeDeposu().durum_guncelle(kimlik, durum_kurallari.hata(Siniflama(h.KOTA_BITTI), 1.0))
        _, gorunum = self.cagir("GET", "ayarlar")
        anahtar = gorunum["saglayicilar"][0]["anahtarlar"][0]
        self.assertEqual((anahtar["durum"], anahtar["kullanilabilir"]), ("tukendi", False))
        self.assertEqual(anahtar["durum_cumlesi"], "Bu anahtarın kotası ya da bakiyesi bitti. Hesabı doldurun, sonra anahtarı yeniden açın.")
        self.assertEqual((gorunum["kullanilabilir"], gorunum["durum_kodu"]), (False, "hepsi-kullanilamaz"))
        durum, acik = self.cagir("PATCH", f"anahtarlar/{kimlik}", {"yeniden_ac": True})
        self.assertEqual((durum, acik["durum"], acik["kullanilabilir"]), (200, "hazir", True))


class TestGecisVeKullanim(YzTesti):
    def setUp(self):
        super().setUp()
        self.a1 = self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)["kimlik"]
        self.a2 = self.anahtar_ekle("anthropic", "Yedek anahtar", KEY_2)["kimlik"]
        self.anahtar_ekle("openai", "OpenAI anahtarı", KEY_3)
        frappe.set_user(SAHIP)
        self.b = self.b.__class__(kullanici=SAHIP, ad="Murat Bey", rol="sahip", proje="istoc", ortak_kodu=None)
        self.istek = istem.istek_kur(gorev="Kısa bir selam yazın.")

    def test_sinira_takilan_anahtardan_yedege_gecilir_ve_gecis_kaydedilir(self):
        with kesinlestirmesiz(), sahte_saglayici(anthropic_hatasi(429, "rate_limit_error", {"retry-after": "30"}), yanit(200, ANTHROPIC_TAMAM)) as tasiyici:
            sonuc = cagri.calistir(self.b, "deneme-ozelligi", "dengeli", self.istek)
        self.assertTrue(sonuc.canli)
        self.assertEqual((sonuc.yanit.saglayici, sonuc.yanit.model, sonuc.yanit.anahtar_etiketi), ("anthropic", "claude-sonnet-5-6", "Yedek anahtar"))
        self.assertEqual([c["basliklar"]["x-api-key"] for c in tasiyici.cagrilar], [KEY_1, KEY_2])
        # Kullanıcının e-postası sağlayıcıya gitmez. Giden iz kişiyi tanıtmaz.
        giden = json.dumps([c["govde"] for c in tasiyici.cagrilar], ensure_ascii=False)
        self.assertNotIn(SAHIP, giden)
        self.assertRegex(tasiyici.cagrilar[0]["govde"]["metadata"]["user_id"], r"^[0-9a-f]{32}$")
        frappe.set_user("Administrator")
        self.assertEqual(frappe.db.get_value(ANAHTAR, self.a1, "durum"), "bekliyor")
        _, gecisler = self.cagir("GET", "gecisler")
        (gecis,) = gecisler["gecisler"]
        self.assertEqual((gecis["kullanici"], gecis["proje"], gecis["ozellik"], gecis["neden"]), (SAHIP, "istoc", "deneme-ozelligi", "kisa-sinir"))
        self.assertEqual((gecis["onceki"], gecis["sonraki"]), ({"saglayici": "anthropic", "anahtar": "Ana anahtar"}, {"saglayici": "anthropic", "anahtar": "Yedek anahtar"}))
        self.assertEqual(gecis["cumle"], "Anahtar kısa süreli sınıra takıldı. İstek “Ana anahtar” (Claude (Anthropic)) anahtarından “Yedek anahtar” (Claude (Anthropic)) anahtarına geçti.")
        self.assertIsNotNone(gecis["bekleme_bitis"])
        _, ozet = self.cagir("GET", "kullanim")
        self.assertEqual(ozet["toplam"], {"istek": 2, "yanitlanan": 1, "girdi_belirtec": 120, "cikti_belirtec": 30})
        self.assertEqual(
            [(k["proje"], k["kullanici"], k["ozellik"], k["saglayici"], k["model"], k["sonuc"], k["istek"]) for k in ozet["kalemler"]],
            [("istoc", SAHIP, "deneme-ozelligi", "anthropic", "claude-sonnet-5-6", "kisa-sinir", 1), ("istoc", SAHIP, "deneme-ozelligi", "anthropic", "claude-sonnet-5-6", "tamam", 1)],
        )
        _, gorunum = self.cagir("GET", "ayarlar")
        bekleyen = gorunum["saglayicilar"][0]["anahtarlar"][0]
        self.assertEqual((bekleyen["durum"], bekleyen["son_hata_sinifi"]), ("bekliyor", "kisa-sinir"))
        self.assertTrue(bekleyen["durum_cumlesi"].startswith("Bu anahtar kısa süreli sınıra takıldı. Sistem anahtarı "))
        self.gizli_yok(gecisler, ozet, gorunum, frappe.get_all(GECIS, fields=["*"]), frappe.get_all(KULLANIM, fields=["*"]))

    def test_butun_anahtarlar_tukenince_ozellik_tek_cumle_alir(self):
        kota = {"type": "error", "error": {"type": "billing_error", "message": "x"}}
        with kesinlestirmesiz(), sahte_saglayici(yanit(402, kota), yanit(402, kota), yanit(429, {"error": {"code": "credit_balance_exhausted"}})):
            sonuc = cagri.calistir(self.b, "deneme-ozelligi", "dengeli", self.istek)
        self.assertEqual((sonuc.canli, sonuc.kod, sonuc.cumle), (False, "hepsi-kullanilamaz", "Yapay zekâ şu anda kullanılamıyor."))
        durum, cevap = self.cagir("GET", "durum")
        self.assertEqual(cevap, {"kullanilabilir": False, "kod": "hepsi-kullanilamaz", "cumle": "Yapay zekâ şu anda kullanılamıyor."})

    def test_ana_salter_kapaliyken_saglayiciya_istek_gitmez(self):
        frappe.set_user("Administrator")
        self.assertEqual(self.cagir("PATCH", "ayarlar", {"etkin": False})[0], 200)
        frappe.set_user(SAHIP)
        with sahte_saglayici() as tasiyici:
            sonuc = cagri.calistir(self.b, "deneme-ozelligi", "dengeli", self.istek)
        self.assertEqual((sonuc.kod, sonuc.cumle, tasiyici.cagrilar), ("kapali", "Bu sitede yapay zekâ kapalı.", []))
        self.assertEqual(self.cagir("GET", "durum")[1]["kod"], "kapali")

    def test_gunluk_sinir_projeye_gore_sayilir(self):
        frappe.set_user("Administrator")
        self.assertEqual(self.cagir("PATCH", "ayarlar", {"gunluk_proje_siniri": 1})[0], 200)
        frappe.set_user(SAHIP)
        with kesinlestirmesiz(), sahte_saglayici(yanit(200, ANTHROPIC_TAMAM), yanit(200, ANTHROPIC_TAMAM)) as tasiyici:
            self.assertTrue(cagri.calistir(self.b, "deneme-ozelligi", "dengeli", self.istek).canli)
            dolu = cagri.calistir(self.b, "deneme-ozelligi", "dengeli", self.istek)
            self.assertEqual((dolu.kod, dolu.cumle), ("gunluk-sinir-proje", "Projenizin bugünkü yapay zekâ sınırı doldu. Sınır yarın yenilenir."))
            # Sınır projeye özeldir. Öteki projenin isteği geçer ve kendi projesine yazılır.
            oteki = self.b.__class__(kullanici="sahip.segika@ornek.test", ad="Sahip", rol="sahip", proje="segika", ortak_kodu=None)
            self.assertTrue(cagri.calistir(oteki, "deneme-ozelligi", "dengeli", self.istek).canli)
        self.assertEqual(len(tasiyici.cagrilar), 2)
        frappe.set_user("Administrator")
        self.assertEqual(sorted(frappe.get_all(KULLANIM, filters={"sonuc": "tamam"}, pluck="proje")), ["istoc", "segika"])

    def test_degisen_anahtarin_eski_sonucu_yeni_degeri_isaretlemez(self):
        depo = FrappeDeposu()
        surum = frappe.db.get_value(ANAHTAR, self.a1, "sir_surumu")
        with kesinlestirmesiz():
            ayni = depo.durum_guncelle(self.a1, durum_kurallari.hata(Siniflama(h.ANAHTAR_GECERSIZ), 5.0), sir_surumu=surum + 7)
            self.assertEqual((ayni.durum, frappe.db.get_value(ANAHTAR, self.a1, "durum")), ("hazir", "hazir"))
            yeni = depo.durum_guncelle(self.a1, durum_kurallari.hata(Siniflama(h.KISA_SINIR, bekleme=40), 5.0), sir_surumu=surum)
        okunan = next(a for a in FrappeDeposu().anahtarlar("anthropic") if a.kimlik == self.a1).durum
        self.assertEqual(okunan, yeni)
        self.assertEqual((okunan.durum, okunan.bitis, okunan.sinir_sayaci, okunan.son_hata_sinifi), ("bekliyor", 45.0, 1, "kisa-sinir"))


class TestFrappeEkrani(YzTesti):
    """Frappe 16 yolu. Bu sitede Frappe 15 çalışır: `Flow Provider` kaydı yoktur ve okuma işlevleri taklit edilir.

    Gerçek bir Frappe 16 sitesinde çalıştırılmadı.
    """

    @contextmanager
    def flow(self, satirlar: list, key_degeri: str | None = KEY_FLOW, modeller=(None, None)):
        with (
            patch.object(depo_modulu, "flow_var_mi", lambda: True),
            patch.object(depo_modulu, "flow_satirlari", lambda: [dict(s) for s in satirlar]),
            patch.object(depo_modulu, "flow_modelleri", lambda: modeller),
            patch.object(depo_modulu, "flow_anahtar_degeri", lambda kod: key_degeri),
        ):
            yield

    SATIR = {"name": "anthropic", "provider": "anthropic", "enabled": 1, "api": "", "base_url": None}

    def test_bu_sitede_frappe_kaydi_yoktur_ve_kendi_kayitlarimiz_yeter(self):
        if depo_modulu.flow_var_mi():
            self.skipTest("Bu sitede Frappe'nin kendi yapay zekâ kaydı var. Frappe 16 ile gelir.")
        self.assertFalse(depo_modulu.flow_var_mi())
        self.assertEqual(depo_modulu.flow_satirlari(), [])
        self.assertEqual(depo_modulu.flow_modelleri(), (None, None))
        _, gorunum = self.cagir("GET", "ayarlar")
        self.assertEqual(gorunum["frappe_ekrani"], {"var": False, "eslenemeyenler": []})
        self.assertEqual((gorunum["saglayicilar"], gorunum["durum_kodu"]), ([], "ayar-yok"))

    def test_frappe_ekraninda_girilen_anahtar_ilk_kaynak_olur(self):
        with self.flow([self.SATIR], modeller=("anthropic/claude-haiku-5-5", None)):
            _, gorunum = self.cagir("GET", "ayarlar")
            (saglayici,) = gorunum["saglayicilar"]
            self.assertEqual((saglayici["kod"], saglayici["kaynaklar"], saglayici["birincil"]), ("anthropic", ["frappe-flow"], True))
            (anahtar,) = saglayici["anahtarlar"]
            self.assertEqual((anahtar["kimlik"], anahtar["etiket"], anahtar["kaynak"], anahtar["son_dort"], anahtar["durum"]), ("flow:anthropic", "Sistem yönetimi ekranındaki anahtar", "frappe-flow", "4444", "hazir"))
            self.assertEqual(gorunum["frappe_ekrani"]["var"], True)
            self.gizli_yok(gorunum)
            frappe.set_user(SAHIP)
            b = self.b.__class__(kullanici=SAHIP, ad="Murat Bey", rol="sahip", proje="istoc", ortak_kodu=None)
            with kesinlestirmesiz(), sahte_saglayici(yanit(200, ANTHROPIC_TAMAM)) as tasiyici:
                sonuc = cagri.calistir(b, "deneme-ozelligi", "dengeli", istem.istek_kur(gorev="Selam yazın."))
            self.assertEqual((sonuc.yanit.saglayici, sonuc.yanit.anahtar_etiketi), ("anthropic", "Sistem yönetimi ekranındaki anahtar"))
            self.assertEqual(tasiyici.cagrilar[0]["basliklar"]["x-api-key"], KEY_FLOW)

    def test_frappe_anahtari_tukenince_kendi_ek_anahtarimiza_gecilir(self):
        with self.flow([self.SATIR]):
            ek = self.anahtar_ekle("anthropic", "Ek anahtar", KEY_2)
            _, gorunum = self.cagir("GET", "ayarlar")
            (saglayici,) = gorunum["saglayicilar"]
            # Sağlayıcı Frappe ekranından gelir. Ek anahtar için ikinci bir sağlayıcı kaydı açılmaz.
            self.assertEqual(saglayici["kaynaklar"], ["frappe-flow"])
            self.assertFalse(frappe.db.exists(SAGLAYICI, "anthropic"))
            self.assertEqual([a["etiket"] for a in saglayici["anahtarlar"]], ["Sistem yönetimi ekranındaki anahtar", "Ek anahtar"])
            frappe.set_user(SAHIP)
            b = self.b.__class__(kullanici=SAHIP, ad="Murat Bey", rol="sahip", proje="istoc", ortak_kodu=None)
            kota = yanit(402, {"type": "error", "error": {"type": "billing_error", "message": "x"}})
            with kesinlestirmesiz(), sahte_saglayici(kota, yanit(200, ANTHROPIC_TAMAM)) as tasiyici:
                sonuc = cagri.calistir(b, "deneme-ozelligi", "dengeli", istem.istek_kur(gorev="Selam yazın."))
            self.assertEqual(sonuc.yanit.anahtar_etiketi, "Ek anahtar")
            self.assertEqual([c["basliklar"]["x-api-key"] for c in tasiyici.cagrilar], [KEY_FLOW, KEY_2])
            frappe.set_user("Administrator")
            # Frappe anahtarının durumu kendi tablomuzda durur. Satır anahtarın değerini taşımaz.
            satir = frappe.db.get_value(ANAHTAR, "flow:anthropic", ["kaynak", "durum", "son_dort"], as_dict=True)
            self.assertEqual((satir.kaynak, satir.durum), ("frappe-flow", "tukendi"))
            self.assertIsNone(get_decrypted_password(ANAHTAR, "flow:anthropic", "api_key", raise_exception=False))
            _, sonra = self.cagir("GET", "ayarlar")
            self.assertEqual([(a["etiket"], a["durum"]) for a in sonra["saglayicilar"][0]["anahtarlar"]], [("Sistem yönetimi ekranındaki anahtar", "tukendi"), ("Ek anahtar", "hazir")])
            # Frappe ekranındaki anahtar bu ekrandan değiştirilemez ve silinemez. Yalnız yeniden açılır.
            self.assertEqual(self.cagir("PATCH", "anahtarlar/flow:anthropic", {"etkin": False})[1]["kod"], "frappe-anahtari")
            self.assertEqual(self.cagir("DELETE", "anahtarlar/flow:anthropic")[1]["kod"], "frappe-anahtari")
            durum, acik = self.cagir("PATCH", "anahtarlar/flow:anthropic", {"yeniden_ac": True})
            self.assertEqual((durum, acik["durum"]), (200, "hazir"))
            self.gizli_yok(gorunum, sonra, acik, ek)

    def test_frappe_ekraninda_anahtar_degisince_eski_sonuc_yeni_anahtari_isaretlemez(self):
        with self.flow([self.SATIR]):
            eski_surum = next(a for a in FrappeDeposu().anahtarlar("anthropic")).sir_surumu
        with self.flow([self.SATIR], key_degeri=KEY_1), kesinlestirmesiz():
            sonuc = FrappeDeposu().durum_guncelle("flow:anthropic", durum_kurallari.hata(Siniflama(h.ANAHTAR_GECERSIZ), 5.0), sir_surumu=eski_surum)
            self.assertEqual(sonuc.durum, "hazir")

    def test_kapali_ve_eslenemeyen_frappe_saglayicisi(self):
        satirlar = [{**self.SATIR, "enabled": 0}, {"name": "grove", "provider": "grove", "enabled": 1, "api": "", "base_url": None}]
        with self.flow(satirlar):
            _, gorunum = self.cagir("GET", "ayarlar")
            self.assertEqual([(s["kod"], s["etkin"]) for s in gorunum["saglayicilar"]], [("anthropic", False)])
            self.assertEqual([e["kod"] for e in gorunum["frappe_ekrani"]["eslenemeyenler"]], ["grove"])
            self.assertEqual(gorunum["durum_kodu"], "ayar-yok")


class TestIncelemeBulgulari(YzTesti):
    """Bağımsız incelemenin bulduğu durumlar."""

    def test_frappenin_parola_okuma_ucu_anahtari_yoneticiye_de_vermez(self):
        import frappe.client

        kimlik = self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)["kimlik"]
        with self.assertRaises(frappe.PermissionError):
            frappe.client.get_password(ANAHTAR, kimlik, "api_key")
        with self.assertRaises(frappe.PermissionError):
            frappe.get_doc(ANAHTAR, kimlik).get_password("api_key")
        # Sunucunun kendi okuma yolu çalışır.
        self.assertEqual(FrappeDeposu().anahtar_degeri(kimlik), KEY_1)

    def test_beklenmeyen_hata_ozelligi_dusurmez_ve_cevap_kurallidir(self):
        self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)
        onceki = sinama.hata_adlari()
        frappe.set_user(ORTAK)
        with sahte_saglayici(yanit(200, ANTHROPIC_TAMAM)), patch.object(FrappeDeposu, "kullanim_yaz", patlayan_yazma):
            durum, cevap, _ = sinama.cagir("POST", "asistan/sor", {"soru": SORU})
        self.assertEqual((durum, cevap["uretim"], cevap["canli"]), (200, "kural", False))
        self.assertEqual(cevap["yapay_zeka_notu"], "Yapay zekâ şu anda kullanılamıyor. Bu cevabı kurallar hazırladı.")
        frappe.set_user("Administrator")
        # Hata sessizce yutulmaz: hata kaydına yazılır. Kayıtta anahtar ve kullanıcının sorusu yoktur.
        kayit = sinama.yeni_hata_kaydi(onceki).error or ""
        self.assertIn("patlayan_yazma", kayit)
        self.assertNotIn(KEY_1, kayit)
        self.assertNotIn(SORU, kayit)

    def test_cagri_sirasinda_silinen_anahtar_cevabi_dusurmez(self):
        kimlik = self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)["kimlik"]
        b = self.b.__class__(kullanici=SAHIP, ad="Murat Bey", rol="sahip", proje="istoc", ortak_kodu=None)

        def sil_ve_yanitla(adres, secret_basliklar, govde):
            frappe.db.delete(ANAHTAR, {"name": kimlik})
            return yanit(200, ANTHROPIC_TAMAM)

        with kesinlestirmesiz(), sahte_saglayici(sil_ve_yanitla):
            sonuc = cagri.calistir(b, "deneme-ozelligi", "dengeli", istem.istek_kur(gorev="Selam yazın."))
        self.assertTrue(sonuc.canli)

    def test_sira_listesinde_metin_olmayan_deger_400_alir(self):
        self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)
        durum, cevap = self.cagir("PUT", "saglayicilar/sira", {"sira": ["anthropic", 7, None]})
        self.assertEqual((durum, cevap["kod"]), (400, "sira-gecersiz"))

    def test_frappe_ekraninda_yenilenen_anahtar_eski_durumu_tasimaz(self):
        satir = TestFrappeEkrani.SATIR
        with TestFrappeEkrani.flow(self, [satir]), kesinlestirmesiz():
            eski = next(a for a in FrappeDeposu().anahtarlar("anthropic"))
            FrappeDeposu().durum_guncelle("flow:anthropic", durum_kurallari.hata(Siniflama(h.ANAHTAR_GECERSIZ), 5.0), sir_surumu=eski.sir_surumu)
            self.assertEqual(next(a for a in FrappeDeposu().anahtarlar("anthropic")).durum.durum, "gecersiz")
        # Yönetici Frappe ekranında yeni bir anahtar girdi. Eski anahtarın durumu yeni anahtara geçmez.
        with TestFrappeEkrani.flow(self, [satir], key_degeri=KEY_2), kesinlestirmesiz():
            yeni = next(a for a in FrappeDeposu().anahtarlar("anthropic"))
            self.assertEqual((yeni.durum.durum, yeni.son_dort), ("hazir", "2222"))
            sonra = FrappeDeposu().durum_guncelle("flow:anthropic", durum_kurallari.hata(Siniflama(h.KISA_SINIR, bekleme=30), 5.0), sir_surumu=yeni.sir_surumu)
            self.assertEqual(sonra.durum, "bekliyor")


class TestHataKaydi(YzTesti):
    """Hata bilerek çıkarılır ve Frappe'nin gerçek hata kaydına yazdırılır. Kayıtta anahtar olmamalıdır."""

    def hata_kaydi(self, is_) -> str:
        """Frappe değişkenleri yalnız geliştirici ayarı açıkken yazar. Test sitenin ayarına bağlı kalmasın diye ayarı açar."""
        try:
            is_()
        except RuntimeError:
            with patch.dict(frappe.conf, {"developer_mode": 0}):
                sade = frappe.log_error("yapay zekâ gizlilik denemesi").error or ""
            with patch.dict(frappe.conf, {"developer_mode": 1}):
                kayit = frappe.log_error("yapay zekâ gizlilik denemesi")
        else:
            self.fail("Hata bekleniyordu.")
        # Canlı sitede ayar kapalıdır. O kayıtta da anahtar bulunmaz.
        self.assertIn("RuntimeError", sade)
        self.assertNotIn(KEY_1, sade)
        metin = kayit.error or ""
        # Kayıt gerçekten değişkenleri içeriyor mu? İçermiyorsa test hiçbir şeyi kanıtlamaz.
        self.assertIn("********", metin)
        return metin

    def test_anahtar_eklerken_cikan_hata_kayda_anahtari_yazmaz(self):
        govde = {"etiket": "Ana anahtar", "api_key": KEY_1}

        def ekle():
            girdiler = {"method": "POST", "path": "/api/method/sales_partner_core.rest.yonlendir", "query_string": {"yol": "yapay-zeka/saglayicilar/anthropic/anahtarlar"}}
            from werkzeug.test import EnvironBuilder
            from werkzeug.wrappers import Request

            frappe.local.request = Request(EnvironBuilder(**girdiler, data=json.dumps(govde), content_type="application/json").get_environ())
            with patch.object(ayarlar, "_sonraki_sira", side_effect=RuntimeError("beklenmeyen")):
                # Frappe JSON gövdesini işleve de girdi olarak verir. Test aynısını yapar.
                rest.yonlendir(yol="yapay-zeka/saglayicilar/anthropic/anahtarlar", **govde)

        onceki = getattr(frappe.local, "request", None)
        try:
            metin = self.hata_kaydi(ekle)
        finally:
            frappe.local.request = onceki
        self.assertIn("_sonraki_sira", metin)
        self.assertNotIn(KEY_1, metin)

    def test_model_cagrisinda_cikan_hata_kayda_anahtari_yazmaz(self):
        from sales_partner_core.yapay_zeka.cekirdek import uyarlayici

        self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)
        b = self.b.__class__(kullanici=SAHIP, ad="Murat Bey", rol="sahip", proje="istoc", ortak_kodu=None)
        # Hatanın çıktığı yer -> hata kaydında görülmesi beklenen satır. Satır, o çerçevenin kayda girdiğini kanıtlar.
        durumlar = {"tasiyicida": "sinama.py", "siniflandirirken": "patlayan_siniflandirma", "kayit_yazarken": "patlayan_yazma"}
        for ad, beklenen_satir in durumlar.items():

            def cagir(ad=ad):
                yamalar = {
                    # Bu anda sağlayıcının anahtarı geri yazan ham cevabı bellektedir.
                    "siniflandirirken": patch.object(uyarlayici, "siniflandir", patlayan_siniflandirma),
                    "kayit_yazarken": patch.object(FrappeDeposu, "gecis_yaz", patlayan_yazma),
                }
                # İlk durumda hata taşıyıcının kendi çerçevesinde çıkar: başlıklar o anda bellektedir.
                secret_hazir = (RuntimeError("beklenmeyen"),) if ad == "tasiyicida" else anahtari_geri_yazan_yanitlar()
                with kesinlestirmesiz(), sahte_saglayici(*secret_hazir), yamalar.get(ad) or nullcontext():
                    cagri.calistir(b, "deneme-ozelligi", "hizli", istem.istek_kur(gorev="Selam yazın."))

            # Katman hatayı kendisi yakalar ve hata kaydına yazar. Özellik kurallı cevabına döner.
            onceki = sinama.hata_adlari()
            cagir()
            metin = sinama.yeni_hata_kaydi(onceki).error or ""
            self.assertIn(beklenen_satir, metin, ad)
            self.assertNotIn(KEY_1, metin, ad)
            # Kayda değişken değerleri yazılmaz: isteğin metni ve müşteri verisi kayda girmez.
            self.assertNotIn("Selam yazın.", metin, ad)
            self.assertNotIn("********", metin, ad)


class TestAsistanBaglantisi(YzTesti):
    """Asistanın cevabı: anahtar yokken bugünkü kurallı cevap, anahtar varken modelin yazdığı cevap."""

    def sor(self, kullanici: str = ORTAK, soru: str = SORU, kip: str | None = None):
        frappe.set_user(kullanici)
        govde = {"soru": soru, **({"kip": kip} if kip else {})}
        durum, cevap, _ = sinama.cagir("POST", "asistan/sor", govde)
        self.assertEqual(durum, 200, cevap)
        return cevap

    def test_anahtar_yokken_cevap_bugunku_gibidir(self):
        with sahte_saglayici() as tasiyici:
            cevap = self.sor()
        self.assertEqual(cevap["uretim"], "kural")
        self.assertEqual(sorted(cevap), ["adimlar", "cevap", "kartlar", "kaynaklar", "kip", "soru", "uretim", "uretim_nedeni", "zaman"])
        self.assertEqual(cevap["uretim_nedeni"]["kod"], "anahtar-yok")
        self.assertTrue(cevap["adimlar"])
        self.assertEqual(tasiyici.cagrilar, [])

    def test_anahtar_varken_cevabi_model_yazar_ve_cevap_oyle_etiketlenir(self):
        kuralli = self.sor()
        frappe.set_user("Administrator")
        self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)
        with sahte_saglayici(yanit(200, ANTHROPIC_TAMAM)) as tasiyici:
            cevap = self.sor()
        self.assertEqual((cevap["uretim"], cevap["cevap"], cevap["canli"]), ("model", MODEL_CEVABI, True))
        # Varsayılan ayarda sağlayıcının ve modelin adını yalnız sistem yöneticisi görür.
        self.assertNotIn("saglayici", cevap)
        self.assertNotIn("model", cevap)
        # Model araç çağırmadı. Kuralların adımı modelin adımı gibi gösterilmez.
        self.assertTrue(kuralli["adimlar"])
        self.assertEqual((cevap["adimlar"], cevap["kaynaklar"], cevap["kartlar"]), ([], [], []))
        (cagri_,) = tasiyici.cagrilar
        govde = cagri_["govde"]
        self.assertTrue(govde["system"].startswith(istem.VERI_KURALI))
        # Modele yalnız okuma araçları verilir. Ortak, yönetimin araçlarını almaz.
        araclar = {a["name"] for a in govde["tools"]}
        self.assertLessEqual({"crm_listele", "donem_rakamlari", "hakedis_ozeti"}, araclar)
        self.assertFalse(araclar & {"bekleyen_kararlar", "prim_senaryosu"})
        giden = json.dumps(govde, ensure_ascii=False)
        self.assertIn("<veri", giden)
        # Kullanıcının sorusu ve bulunan veri sistem metnine girmez.
        self.assertNotIn(SORU, govde["system"])
        # Kullanıcının e-postası ve başka projenin adı sağlayıcıya gitmez.
        self.assertNotIn("segika", giden.lower())
        self.assertNotIn(ORTAK, giden)
        frappe.set_user("Administrator")
        (kullanim,) = frappe.get_all(KULLANIM, fields=["proje", "kullanici", "ozellik", "sonuc", "girdi_belirtec"])
        self.assertEqual((kullanim.proje, kullanim.kullanici, kullanim.ozellik, kullanim.sonuc, kullanim.girdi_belirtec), ("istoc", ORTAK, "asistan", "tamam", 120))

    def test_anahtar_var_ama_yanit_veremiyorsa_cevap_kurallidir_ve_nedeni_yazar(self):
        frappe.set_user("Administrator")
        self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)
        with sahte_saglayici(anthropic_hatasi(429, "rate_limit_error", {"retry-after": "60"})):
            cevap = self.sor()
        self.assertEqual((cevap["uretim"], cevap["canli"]), ("kural", False))
        self.assertEqual(cevap["yapay_zeka_notu"], "Yapay zekâ şu anda kullanılamıyor. Bu cevabı kurallar hazırladı.")
        self.assertNotIn("saglayici", cevap)

    @staticmethod
    def arac_ister(ad: str, girdi: dict | None = None, kimlik: str = "toolu_1"):
        blok = {"type": "tool_use", "id": kimlik, "name": ad, "input": girdi or {}}
        return yanit(200, {"content": [blok], "stop_reason": "tool_use", "usage": {"input_tokens": 100, "output_tokens": 20}})

    @staticmethod
    def metin_yazar(metin: str):
        return yanit(200, {**ANTHROPIC_TAMAM, "content": [{"type": "text", "text": metin}]})

    def anahtarli(self) -> None:
        frappe.set_user("Administrator")
        self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)

    def test_model_veriyi_kendisi_secer_ve_calisan_arac_adim_olur(self):
        self.anahtarli()
        with sahte_saglayici(self.arac_ister("crm_listele", {"tur": "firsat"}), self.metin_yazar("Akın Mobilya yıllık paket öne çıkıyor.")) as tasiyici:
            cevap = self.sor(kullanici=SAHIP, soru="En önemli fırsat hangisi?")
        self.assertEqual((cevap["uretim"], cevap["cevap"]), ("model", "Akın Mobilya yıllık paket öne çıkıyor."))
        (adim,) = cevap["adimlar"]
        self.assertEqual((adim["sira"], adim["arac"], adim["durum"], adim["girdi"]), (1, "crm_listele", "tamamlandi", {"tur": "firsat"}))
        # Kaynak, cevapta adı geçen kayıttır.
        self.assertEqual([(x["tur"], x["baslik"]) for x in cevap["kaynaklar"]], [("kayit", "Akın Mobilya yıllık paket")])
        self.assertTrue(cevap["kaynaklar"][0]["adres"].startswith("/crm/firsatlar/"))
        ikinci = json.dumps(tasiyici.cagrilar[1]["govde"], ensure_ascii=False)
        self.assertIn("arac-sonucu", ikinci)
        # Telefon, e-posta ve kullanıcının kodu araç sonucunda da gitmez.
        for gizli in ("ornek.test", "+90", SAHIP):
            self.assertNotIn(gizli, ikinci)

    def test_kuralin_tanimadigi_soruyu_model_cevaplar(self):
        self.anahtarli()
        with sahte_saglayici(self.metin_yazar("Merhaba. Size nasıl yardım edeyim?")):
            cevap = self.sor(kullanici=SAHIP, soru="Selam")
        self.assertEqual((cevap["uretim"], cevap["cevap"]), ("model", "Merhaba. Size nasıl yardım edeyim?"))

    def test_veride_olmayan_sayi_bir_kez_duzelttirilir(self):
        self.anahtarli()
        with sahte_saglayici(self.metin_yazar("Bu ay 987.654 ₺ kazandınız."), self.metin_yazar("Tutarı ekranda görebilirsiniz.")) as tasiyici:
            cevap = self.sor()
        self.assertEqual((cevap["uretim"], cevap["cevap"], len(tasiyici.cagrilar)), ("model", "Tutarı ekranda görebilirsiniz.", 2))
        self.assertIn("987.654", json.dumps(tasiyici.cagrilar[1]["govde"]["messages"][-1], ensure_ascii=False))
        uydurma = self.metin_yazar("Bu ay 987.654 ₺ kazandınız.")
        with sahte_saglayici(uydurma, uydurma):
            cevap = self.sor()
        self.assertEqual((cevap["uretim"], cevap["uretim_nedeni"]["kod"]), ("kural", "dogrulama"))
        self.assertNotIn("987.654", cevap["cevap"])

    def test_hakedis_ozeti_dashboard_ile_ayni_tutari_okur(self):
        self.anahtarli()
        with sahte_saglayici(self.arac_ister("hakedis_ozeti"), self.metin_yazar("Özet hazır.")) as tasiyici:
            self.sor(kullanici=SAHIP, soru="Bu ay ne kazandık?")
        frappe.set_user(SAHIP)
        _, hakedis, _ = sinama.cagir("GET", "dashboard/hakedis")
        giden = json.dumps(tasiyici.cagrilar[1]["govde"], ensure_ascii=False)
        self.assertEqual(len(hakedis["rakamlar"]), 3)
        for rakam in hakedis["rakamlar"]:
            # "529.270,90 ₺" araç sonucunda 529270.9 sayısıdır.
            sayi = float(rakam["deger_metni"].removesuffix(" ₺").replace(".", "").replace(",", "."))
            self.assertIn(str(sayi), giden, rakam["anahtar"])

    def test_operasyon_rolu_para_araclarini_almaz(self):
        from sales_partner_core.asistan.araclar import Okuyucu
        from sales_partner_core.baglam import Baglam

        para = {"hakedis_ozeti", "hakedis_acikla", "bekleyen_kararlar", "prim_senaryosu"}
        for rol, beklenen in (("operasyon", set()), ("muhasebe", para), ("sahip", para)):
            b = Baglam(kullanici=SAHIP, ad="", rol=rol, proje="istoc", ortak_kodu=None)
            self.assertEqual(set(Okuyucu(b, {"ay": "2026-11", "ortak_kodu": None}).araclar()) & para, beklenen, rol)

    def test_gecmis_yalniz_ayni_kisinin_calismasindan_okunur(self):
        from sales_partner_core.asistan import calisma

        self.anahtarli()
        frappe.set_user(ORTAK)
        with kesinlestirmesiz(), patch.object(frappe, "enqueue", lambda *a, **k: None):
            with sahte_saglayici(self.metin_yazar("Birinci cevap.")):
                ilk = calisma.baslat({"soru": "Birinci soru"}, None)["kod"]
                calisma.yurut(ilk)
            with sahte_saglayici(self.metin_yazar("İkinci cevap.")) as tasiyici:
                calisma.yurut(calisma.baslat({"soru": "Peki ya öteki?", "onceki_calisma": ilk}, None)["kod"])
            frappe.set_user(SAHIP)
            with sahte_saglayici(self.metin_yazar("Üçüncü cevap.")) as yabanci:
                calisma.yurut(calisma.baslat({"soru": "Ne konuştuk?", "onceki_calisma": ilk}, None)["kod"])
        mesajlar = tasiyici.cagrilar[0]["govde"]["messages"]
        self.assertEqual([m["role"] for m in mesajlar], ["user", "assistant", "user"])
        self.assertIn("Birinci cevap.", json.dumps(mesajlar[1], ensure_ascii=False))
        self.assertNotIn("Birinci", json.dumps(yabanci.cagrilar[0]["govde"]["messages"], ensure_ascii=False))

    def test_adim_calistigi_anda_yazilir_ve_durdurulan_calisma_modele_geri_donmez(self):
        from sales_partner_core.asistan import calisma

        self.anahtarli()
        frappe.set_user(SAHIP)
        with kesinlestirmesiz(), patch.object(frappe, "enqueue", lambda *a, **k: None):
            kod = calisma.baslat({"soru": "Fırsatlar nasıl?"}, None)["kod"]
            with sahte_saglayici(self.arac_ister("crm_listele", {"tur": "firsat"}), self.metin_yazar("İyi gidiyor.")):
                calisma.yurut(kod)
            olaylar, _ = calisma.olaylar(kod, 0)
            adimlar = [(o["adim"]["adim_no"], o["adim"]["durum"]) for o in olaylar if o["tur"] == "adim"]
            self.assertEqual(adimlar, [(1, "basladi"), (1, "tamamlandi")])
            kod = calisma.baslat({"soru": "Fırsatlar nasıl?"}, None)["kod"]
            asil = calisma._adim_yaz

            def durduran(k_, *a, **k):
                calisma.iptal(kod)
                return asil(k_, *a, **k)

            with patch.object(calisma, "_adim_yaz", durduran), sahte_saglayici(self.arac_ister("crm_listele", {"tur": "firsat"}), self.metin_yazar("Yazılmamalı.")) as tasiyici:
                calisma.yurut(kod)
            olaylar, bitti = calisma.olaylar(kod, 0)
        self.assertEqual((len(tasiyici.cagrilar), bitti, olaylar[-1]["bitti"]["sonuc"]), (1, True, "durduruldu"))

    def test_modelin_yarim_cevabi_kullanilmaz(self):
        frappe.set_user("Administrator")
        self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)
        yarim = {**ANTHROPIC_TAMAM, "stop_reason": "max_tokens"}
        with sahte_saglayici(yanit(200, yarim)):
            cevap = self.sor()
        self.assertEqual(cevap["uretim"], "kural")
        self.assertNotEqual(cevap["cevap"], MODEL_CEVABI)

    def test_reddedilen_emir_ve_taslak_kipi_modele_gitmez(self):
        frappe.set_user("Administrator")
        self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)
        with sahte_saglayici() as tasiyici:
            ret = self.sor(soru="Bu ayın ödemelerini onayla.")
            taslak = self.sor(kullanici=SAHIP, soru="Prim oranını yüzde 10 yapın.", kip="taslak")
        self.assertEqual((ret["uretim"], taslak["uretim"], tasiyici.cagrilar), ("kural", "kural", []))

    def test_arka_plan_calismasinin_bitis_olayi_uretimi_dogru_yazar(self):
        from sales_partner_core.asistan import calisma

        frappe.set_user("Administrator")
        self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)
        frappe.set_user(ORTAK)
        onceki_gecikme = frappe.conf.get("sp_olay_gecikmesi_ms")
        frappe.conf.sp_olay_gecikmesi_ms = 0
        try:
            with kesinlestirmesiz(), patch.object(frappe, "enqueue", lambda *a, **k: None), sahte_saglayici(yanit(200, ANTHROPIC_TAMAM)):
                kod = calisma.baslat({"soru": SORU}, None)["kod"]
                calisma.yurut(kod)
                olaylar, bitti = calisma.olaylar(kod, 0)
        finally:
            frappe.conf.sp_olay_gecikmesi_ms = onceki_gecikme
        self.assertTrue(bitti)
        son = olaylar[-1]
        self.assertEqual((son["tur"], son["bitti"]["sonuc"], son["bitti"]["uretim"], son["bitti"]["canli"]), ("bitti", "tamam", "model", True))
        self.assertNotIn("saglayici", son["bitti"])
        self.assertEqual("".join(o["parca"] for o in olaylar if o["tur"] == "metin"), MODEL_CEVABI)


class TestTurIki(YzTesti):
    """İkinci tur: Frappe modeli anahtarları, projeye ayrılan anahtar, adların gizlenmesi, önbellek sayıları ve saklama süresi."""

    SATIR = TestFrappeEkrani.SATIR
    MODELLER = [
        {"name": "Claude yedek", "provider": "anthropic", "model_id": "anthropic/claude-sonnet-5-6", "base_url": None},
        {"name": "Ayni deger", "provider": "anthropic", "model_id": "anthropic/claude-haiku-5-5", "base_url": None},
        {"name": "Baska adres", "provider": "anthropic", "model_id": "anthropic/claude-haiku-5-5", "base_url": "https://baska.ornek.test"},
        {"name": "Anahtarsiz", "provider": "anthropic", "model_id": "anthropic/claude-opus-5-6", "base_url": None},
        {"name": "Yalniz model", "provider": None, "model_id": "openai/gpt-6-luna", "base_url": None},
    ]
    DEGERLER = {"Claude yedek": KEY_2, "Ayni deger": KEY_FLOW, "Baska adres": KEY_3, "Yalniz model": KEY_3}

    @contextmanager
    def flow(self):
        with (
            patch.object(depo_modulu, "flow_var_mi", lambda: True),
            patch.object(depo_modulu, "flow_satirlari", lambda: [dict(self.SATIR)]),
            patch.object(depo_modulu, "flow_modelleri", lambda: (None, None)),
            patch.object(depo_modulu, "flow_anahtar_degeri", lambda kod: KEY_FLOW),
            patch.object(depo_modulu, "flow_model_satirlari", lambda: [dict(m) for m in self.MODELLER]),
            patch.object(depo_modulu, "flow_model_anahtar_degeri", lambda ad: self.DEGERLER.get(ad)),
        ):
            yield

    def test_frappe_modelindeki_anahtar_saglayicinin_ek_anahtari_olur(self):
        with self.flow():
            self.anahtar_ekle("anthropic", "Kendi anahtarımız", KEY_1)
            _, gorunum = self.cagir("GET", "ayarlar")
            anthropic, openai = gorunum["saglayicilar"]
            # Sıra: Frappe'nin sağlayıcı kaydı, Frappe modeli, kendi anahtarımız. Aynı değer bir kez sayılır.
            self.assertEqual(
                [(a["kimlik"], a["etiket"], a["kaynak"], a["son_dort"]) for a in anthropic["anahtarlar"]],
                [
                    ("flow:anthropic", "Sistem yönetimi ekranındaki anahtar", "frappe-flow", "4444"),
                    ("flowmodel:Claude yedek", "Sistem yönetimi modeli: Claude yedek", "frappe-flow-model", "2222"),
                    (anthropic["anahtarlar"][2]["kimlik"], "Kendi anahtarımız", "kendi", "1111"),
                ],
            )
            # Sağlayıcı kaydı olmayan ama kendi anahtarı olan model de sağlayıcısını listeye getirir.
            self.assertEqual((openai["kod"], [a["etiket"] for a in openai["anahtarlar"]]), ("openai", ["Sistem yönetimi modeli: Yalniz model"]))
            self.assertEqual([e["kod"] for e in gorunum["frappe_ekrani"]["eslenemeyenler"]], ["model:Baska adres"])
            self.gizli_yok(gorunum)
            frappe.set_user(SAHIP)
            b = self.b.__class__(kullanici=SAHIP, ad="Murat Bey", rol="sahip", proje="istoc", ortak_kodu=None)
            sinir = anthropic_hatasi(429, "rate_limit_error", {"retry-after": "30"})
            with kesinlestirmesiz(), sahte_saglayici(sinir, yanit(200, ANTHROPIC_TAMAM)) as tasiyici:
                sonuc = cagri.calistir(b, "deneme-ozelligi", "dengeli", istem.istek_kur(gorev="Selam yazın."))
            self.assertEqual(sonuc.yanit.anahtar_etiketi, "Sistem yönetimi modeli: Claude yedek")
            self.assertEqual([c["basliklar"]["x-api-key"] for c in tasiyici.cagrilar], [KEY_FLOW, KEY_2])
            frappe.set_user("Administrator")
            # Değer kopyalanmaz: bizim tablomuzda yalnız durum satırı vardır.
            self.assertEqual(frappe.db.get_value(ANAHTAR, "flow:anthropic", ["kaynak", "durum"]), ("frappe-flow", "bekliyor"))
            self.assertEqual(frappe.db.count("__Auth", {"doctype": ANAHTAR, "name": ("like", "flow%")}), 0)
            # Frappe modelindeki anahtar bu ekrandan silinemez.
            self.assertEqual(self.cagir("DELETE", "anahtarlar/flowmodel:Claude yedek")[1]["kod"], "frappe-anahtari")

    def test_projeye_ayrilan_anahtari_yalniz_o_proje_kullanir(self):
        sinama.ikinci_proje_kur()
        frappe.set_user("Administrator")
        durum, eklenen = self.cagir("POST", "saglayicilar/anthropic/anahtarlar", {"etiket": "Segika anahtarı", "api_key": KEY_1, "proje": "segika"})
        self.assertEqual((durum, eklenen["proje"]), (201, "segika"))
        self.assertEqual(self.cagir("POST", "saglayicilar/anthropic/anahtarlar", {"etiket": "X", "api_key": KEY_2, "proje": "yok-boyle-proje"})[1]["kod"], "proje-gecersiz")
        istoc = self.b.__class__(kullanici=SAHIP, ad="Murat Bey", rol="sahip", proje="istoc", ortak_kodu=None)
        segika = self.b.__class__(kullanici="sahip.segika@ornek.test", ad="Sahip", rol="sahip", proje="segika", ortak_kodu=None)
        with kesinlestirmesiz(), sahte_saglayici(yanit(200, ANTHROPIC_TAMAM)) as tasiyici:
            self.assertEqual(cagri.calistir(istoc, "deneme-ozelligi", "dengeli", istem.istek_kur(gorev="Selam.")).kod, "ayar-yok")
            self.assertTrue(cagri.calistir(segika, "deneme-ozelligi", "dengeli", istem.istek_kur(gorev="Selam.")).canli)
        self.assertEqual(len(tasiyici.cagrilar), 1)

    def test_saglayici_ve_model_adini_varsayilan_olarak_yalniz_sistem_yoneticisi_gorur(self):
        from sales_partner_core.asistan import canli

        self.assertFalse(canli.adlari_gorur(ORTAK))
        self.assertFalse(canli.adlari_gorur(SAHIP))
        self.assertTrue(canli.adlari_gorur("Administrator"))
        self.assertTrue(canli.adlari_gorur(YONETICI))
        self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)
        self.assertEqual(self.cagir("PATCH", "ayarlar", {"saglayici_adini_goster": True})[0], 200)
        frappe.set_user(ORTAK)
        with sahte_saglayici(yanit(200, ANTHROPIC_TAMAM)):
            _, cevap, _ = sinama.cagir("POST", "asistan/sor", {"soru": SORU})
        self.assertEqual((cevap["uretim"], cevap["saglayici"], cevap["model"]), ("model", "anthropic", "claude-sonnet-5-6"))

    def test_onbellek_belirtecleri_kayda_ve_rapora_girer(self):
        self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)
        b = self.b.__class__(kullanici=SAHIP, ad="Murat Bey", rol="sahip", proje="istoc", ortak_kodu=None)
        ilk = {**ANTHROPIC_TAMAM, "usage": {"input_tokens": 100, "output_tokens": 30, "cache_creation_input_tokens": 900}}
        ikinci = {**ANTHROPIC_TAMAM, "usage": {"input_tokens": 100, "output_tokens": 30, "cache_read_input_tokens": 900}}
        with kesinlestirmesiz(), sahte_saglayici(yanit(200, ilk), yanit(200, ikinci)) as tasiyici:
            cagri.calistir(b, "deneme-ozelligi", "dengeli", istem.istek_kur(gorev="Selam."))
            cagri.calistir(b, "baska-ozellik", "dengeli", istem.istek_kur(gorev="Selam."))
        # Anthropic isteği otomatik önbellek işaretini taşır.
        self.assertEqual(tasiyici.cagrilar[0]["govde"]["cache_control"], {"type": "ephemeral"})
        durum, rapor = self.cagir("GET", "rapor", sorgu={"grup": "ozellik"})
        self.assertEqual(durum, 200, rapor)
        self.assertEqual(
            [(k["anahtar"], k["deneme"], k["girdi_belirtec"], k["onbellek_okuma"], k["onbellek_yazma"], k["onbellek_yuzdesi"]) for k in rapor["kalemler"]],
            [("baska-ozellik", 1, 1000, 900, 0, 90), ("deneme-ozelligi", 1, 1000, 0, 900, 0)],
        )
        self.assertEqual(rapor["toplam"]["girdi_belirtec"], 2000)
        self.assertEqual(rapor["para_cumlesi"], "Para tutarı hesaplanmaz. Bu sitede fiyat ayarı yoktur.")
        for grup in ("saglayici", "anahtar", "gun", "proje"):
            self.assertEqual(self.cagir("GET", "rapor", sorgu={"grup": grup})[0], 200, grup)
        self.assertEqual(self.cagir("GET", "rapor", sorgu={"grup": "kullanici-adi"})[1]["kod"], "grup-gecersiz")
        self.gizli_yok(rapor)

    def test_suresi_dolan_kullanim_kaydi_yeni_kayit_yazilirken_silinir(self):
        from frappe.utils import add_days, today

        self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)
        b = self.b.__class__(kullanici=SAHIP, ad="Murat Bey", rol="sahip", proje="istoc", ortak_kodu=None)

        def eski_kayit(gun_once: int):
            return frappe.get_doc({"doctype": KULLANIM, "gun": add_days(today(), -gun_once), "ozellik": "eski", "sonuc": "tamam"}).insert(ignore_permissions=True).name

        cok_eski, yeni_sayilir = eski_kayit(91), eski_kayit(89)
        frappe.cache.delete_value(depo_modulu.SILME_ISARETI)
        with kesinlestirmesiz(), sahte_saglayici(yanit(200, ANTHROPIC_TAMAM), yanit(200, ANTHROPIC_TAMAM)):
            cagri.calistir(b, "deneme-ozelligi", "dengeli", istem.istek_kur(gorev="Selam."))
            # Varsayılan süre 90 gündür. 91 günlük kayıt silinir, 89 günlük kayıt kalır.
            self.assertFalse(frappe.db.exists(KULLANIM, cok_eski))
            self.assertTrue(frappe.db.exists(KULLANIM, yeni_sayilir))
            # Süre 0 ise kayıt silinmez.
            self.assertEqual(self.cagir("PATCH", "ayarlar", {"kullanim_saklama_gunu": 0})[0], 200)
            cok_eski = eski_kayit(400)
            frappe.cache.delete_value(depo_modulu.SILME_ISARETI)
            cagri.calistir(b, "deneme-ozelligi", "dengeli", istem.istek_kur(gorev="Selam."))
            self.assertTrue(frappe.db.exists(KULLANIM, cok_eski))
        frappe.cache.delete_value(depo_modulu.SILME_ISARETI)


class TestSozlesmeBosluklari(YzTesti):
    """Frontend'in sözleşmede bulduğu boşluklar ve ekrana eklenecek üç işlem."""

    ISO = r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$"

    def test_oturum_govdesi_ayar_ekranini_kimin_acabilecegini_soyler(self):
        durumlar = [(SAHIP, False), (ORTAK, False), (MUHASEBE, False)]
        for kullanici, beklenen in durumlar:
            frappe.set_user(kullanici)
            durum, govde, _ = sinama.cagir("GET", "oturum")
            self.assertEqual((durum, govde["sistem_yoneticisi"]), (200, beklenen), kullanici)
            # Bayrak ile ayar ucunun kararı aynıdır.
            self.assertEqual(self.cagir("GET", "ayarlar")[0], 200 if beklenen else 403, kullanici)
        # Çok projeli sitede profili olmayan sistem yöneticisi varsayılan proje ayarıyla oturum açar.
        sinama.ikinci_proje_kur()
        ikinci = sinama.IKINCI_PROJE_KULLANICILARI
        onceki = frappe.conf.get("sp_varsayilan_proje")
        frappe.conf.sp_varsayilan_proje = "istoc"
        try:
            for kullanici, beklenen in ((ikinci["sahip"][0], False), (ikinci["ortak"][0], False), (SAHIP, False), ("Administrator", True), (YONETICI, True)):
                frappe.set_user(kullanici)
                durum, govde, _ = sinama.cagir("GET", "oturum")
                self.assertEqual((durum, govde["sistem_yoneticisi"]), (200, beklenen), kullanici)
                self.assertEqual(self.cagir("GET", "ayarlar")[0], 200 if beklenen else 403, kullanici)
        finally:
            frappe.conf.sp_varsayilan_proje = onceki
        # Tek projeli sitede ayar gerekmez: sistem yöneticisi tek projenin oturumunu alır.
        frappe.set_user("Administrator")
        frappe.db.delete("SP Proje", {"name": ("!=", "istoc")})
        for kullanici, beklenen in (("Administrator", True), (YONETICI, True), (SAHIP, False), (ORTAK, False)):
            frappe.set_user(kullanici)
            durum, govde, _ = sinama.cagir("GET", "oturum")
            self.assertEqual((durum, govde["sistem_yoneticisi"]), (200, beklenen), kullanici)

    def test_butun_tarih_ve_saatler_saat_farkiyla_iso_bicimindedir(self):
        a1 = self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)["kimlik"]
        self.anahtar_ekle("anthropic", "Yedek anahtar", KEY_2)
        b = self.b.__class__(kullanici=SAHIP, ad="Murat Bey", rol="sahip", proje="istoc", ortak_kodu=None)
        with kesinlestirmesiz(), sahte_saglayici(anthropic_hatasi(429, "rate_limit_error", {"retry-after": "30"}), yanit(200, ANTHROPIC_TAMAM)):
            cagri.calistir(b, "deneme-ozelligi", "dengeli", istem.istek_kur(gorev="Selam."))
        _, gecisler = self.cagir("GET", "gecisler")
        (gecis,) = gecisler["gecisler"]
        _, gorunum = self.cagir("GET", "ayarlar")
        anahtarlar = {a["kimlik"]: a for a in gorunum["saglayicilar"][0]["anahtarlar"]}
        for ad, deger in (("gecis.zaman", gecis["zaman"]), ("gecis.bekleme_bitis", gecis["bekleme_bitis"]), ("anahtar.bekleme_bitis", anahtarlar[a1]["bekleme_bitis"])):
            self.assertRegex(deger or "", self.ISO, ad)
        yedek = next(a for a in anahtarlar.values() if a["etiket"] == "Yedek anahtar")
        self.assertRegex(yedek["son_kullanim"], self.ISO)
        # Alanlar her zaman vardır. Değer yoksa `null` gelir.
        for alan in ("bekleme_bitis", "son_kullanim", "son_hata_sinifi", "son_hata_cumlesi", "proje"):
            self.assertIn(alan, yedek)
        self.assertEqual((yedek["bekleme_bitis"], yedek["son_hata_sinifi"]), (None, None))

    def test_ekran_durumu_kapali_ve_dinlenen_anahtari_ayri_soyler(self):
        kimlik = self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)["kimlik"]
        self.assertEqual(self.cagir("PATCH", f"anahtarlar/{kimlik}", {"etkin": False})[1]["ekran_durumu"], "kapali")
        self.assertEqual(self.cagir("PATCH", f"anahtarlar/{kimlik}", {"etkin": True})[1]["ekran_durumu"], "hazir")
        with kesinlestirmesiz():
            for _ in range(3):
                FrappeDeposu().durum_guncelle(kimlik, durum_kurallari.hata(Siniflama(h.SUNUCU_HATASI), FrappeDeposu().simdi()))
        _, gorunum = self.cagir("GET", "ayarlar")
        anahtar = gorunum["saglayicilar"][0]["anahtarlar"][0]
        self.assertEqual((anahtar["durum"], anahtar["ekran_durumu"], anahtar["kullanilabilir"]), ("hazir", "dinleniyor", False))
        self.assertRegex(anahtar["bekleme_bitis"], self.ISO)

    def test_ozel_saglayicinin_ekrandaki_adi_yazilir_ve_degisir(self):
        durum, cevap = self.cagir("POST", "saglayicilar", {"kod": "sirket-ici", "ad": "Şirket içi model", "api": "chat_completions", "taban_adres": "https://yz.ornek.test/v1"})
        self.assertEqual((durum, cevap["saglayicilar"][0]["ad"]), (201, "Şirket içi model"))
        self.assertEqual(self.cagir("PATCH", "saglayicilar/sirket-ici", {"ad": "Yeni ad"})[1]["saglayicilar"][0]["ad"], "Yeni ad")
        self.assertEqual(self.cagir("PATCH", "saglayicilar/sirket-ici", {"ad": "a" * 81})[1]["kod"], "ad-gecersiz")
        # Adı yazılmamış özel sağlayıcıda kod, bilinen sağlayıcıda bilinen ad yazılır.
        self.assertEqual(self.cagir("PATCH", "saglayicilar/sirket-ici", {"ad": ""})[1]["saglayicilar"][0]["ad"], "sirket-ici")
        self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)
        _, gorunum = self.cagir("GET", "ayarlar")
        self.assertEqual({s["kod"]: s["ad"] for s in gorunum["saglayicilar"]}["anthropic"], "Claude (Anthropic)")

    def test_anahtar_sirasi_izinli_modeller_ve_saglayici_adresi_degisir(self):
        a1 = self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)["kimlik"]
        a2 = self.anahtar_ekle("anthropic", "Yedek anahtar", KEY_2)["kimlik"]
        b = self.b.__class__(kullanici=SAHIP, ad="Murat Bey", rol="sahip", proje="istoc", ortak_kodu=None)

        def kullanilan(kademe="dengeli"):
            with kesinlestirmesiz(), sahte_saglayici(yanit(200, ANTHROPIC_TAMAM)) as tasiyici:
                sonuc = cagri.calistir(b, "deneme-ozelligi", kademe, istem.istek_kur(gorev="Selam."))
            return sonuc.yanit.anahtar_etiketi, tasiyici.cagrilar[0]["adres"]

        self.assertEqual(kullanilan()[0], "Ana anahtar")
        # Anahtarın sırası: küçük sıra önce denenir.
        durum, degisen = self.cagir("PATCH", f"anahtarlar/{a2}", {"sira": 0})
        self.assertEqual((durum, degisen["sira"]), (200, 0))
        self.assertEqual(kullanilan()[0], "Yedek anahtar")
        _, gorunum = self.cagir("GET", "ayarlar")
        self.assertEqual([a["etiket"] for a in gorunum["saglayicilar"][0]["anahtarlar"]], ["Yedek anahtar", "Ana anahtar"])
        self.assertEqual(self.cagir("PATCH", f"anahtarlar/{a2}", {"sira": -1})[1]["kod"], "anahtar-sirasi-gecersiz")
        # İzinli modeller: anahtar yalnız listedeki modellerde kullanılır. Boş liste sınırı kaldırır.
        durum, sinirli = self.cagir("PATCH", f"anahtarlar/{a2}", {"izinli_modeller": ["claude-haiku-5-5"]})
        self.assertEqual((durum, sinirli["izinli_modeller"]), (200, ["claude-haiku-5-5"]))
        self.assertEqual((kullanilan("dengeli")[0], kullanilan("hizli")[0]), ("Ana anahtar", "Yedek anahtar"))
        self.assertEqual(self.cagir("PATCH", f"anahtarlar/{a2}", {"izinli_modeller": []})[1]["izinli_modeller"], [])
        self.assertEqual(kullanilan("dengeli")[0], "Yedek anahtar")
        # Sağlayıcının adresi: yalnız `https://` kabul edilir ve istek yeni adrese gider.
        durum, yeni = self.cagir("PATCH", "saglayicilar/anthropic", {"taban_adres": "https://gecit.ornek.test"})
        self.assertEqual((durum, yeni["saglayicilar"][0]["taban_adres"]), (200, "https://gecit.ornek.test"))
        self.assertEqual(kullanilan()[1], "https://gecit.ornek.test/v1/messages")
        self.assertEqual(self.cagir("PATCH", "saglayicilar/anthropic", {"taban_adres": "http://sifresiz.ornek.test"})[1]["kod"], "saglayici-gecersiz")
        self.assertEqual(frappe.db.count("SP Denetim Kaydi", {"islem": "yz.saglayici-degistir"}), 1)
        self.assertEqual(a1 != a2, True)

    def test_yanit_govdeleri_sozlesmedeki_semayla_ayni_alanlari_tasir(self):
        import pathlib

        import yaml

        from sales_partner_core.yapay_zeka.cekirdek import hatalar

        sozlesme = yaml.safe_load((pathlib.Path(frappe.get_app_path("sales_partner_core")).parent / "docs" / "yapay-zeka" / "openapi-yapay-zeka.yaml").read_text())
        semalar = sozlesme["components"]["schemas"]
        self.anahtar_ekle("anthropic", "Ana anahtar", KEY_1)
        _, gorunum = self.cagir("GET", "ayarlar")
        anahtar = gorunum["saglayicilar"][0]["anahtarlar"][0]
        # Sözleşme YAML dosyasıdır. Gövdedeki alanlar şemadaki zorunlu alanlarla birebir aynıdır.
        self.assertEqual(sorted(anahtar), sorted(semalar["YzAnahtar"]["required"]))
        self.assertEqual(sorted(gorunum["saglayicilar"][0]), sorted(semalar["YzSaglayici"]["required"]))
        self.assertLessEqual(set(semalar["YzAyarlar"]["required"]), set(gorunum))
        self.assertEqual(sorted(s_ for s_ in semalar["YzDeneme"]["properties"]["sinif"]["enum"] if s_), sorted(hatalar.BUTUN_SINIFLAR))
        self.assertIn(anahtar["ekran_durumu"], semalar["YzAnahtar"]["properties"]["ekran_durumu"]["enum"])
