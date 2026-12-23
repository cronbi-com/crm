"""Yapay zekâ ayar uçlarının gerçek HTTP testleri.

Çalıştırma: `bench --site sales-partner.localhost run-tests --module sales_partner_core.yapay_zeka.test_yz_http`

Yetki gerçek giriş yolunda denenir: çalışan sunucuya oturum çereziyle istek atılır.
Test iki geçici kullanıcı açar: sıradan bir proje kullanıcısı ve bir sistem yöneticisi.
Test geçici bir özel sağlayıcı ekler. Sitenin gerçek sağlayıcılarına ve anahtarlarına dokunmaz.
Sağlayıcıya hiçbir istek gitmez: anahtar denemesi ucu bu testte çağrılmaz.
Geçici kayıtlar sonunda silinir. Kural `crm/test_frappe_yollari_http.py` dosyasındaki kuraldır.
"""

from __future__ import annotations

import frappe
import requests
from frappe.utils.password import get_decrypted_password

from sales_partner_core.crm.test_frappe_yollari_http import (
    ADRES,
    GECICI,
    KENDI_UCU,
    SURE,
    HttpTesti,
    Oturum,
    gecici_kayitlari_supur,
    gecici_kullanici,
)
from sales_partner_core.yapay_zeka.depo import ANAHTAR, SAGLAYICI

GECICI_SAGLAYICI = "gecici-http-deneme"
KEY_HTTP = "sk-http-TEST-GIZLI-gecici-anahtar-EEEE5555"
DENETIM = "SP Denetim Kaydi"


class TestYzHttp(HttpTesti):
    def tearDown(self):
        frappe.db.rollback()
        frappe.set_user("Administrator")
        # Yalnız bu testin açtığı kayıtlar silinir. Şifreli değer de kasadan silinir.
        for kimlik in frappe.get_all(ANAHTAR, filters={"saglayici": GECICI_SAGLAYICI}, pluck="name"):
            frappe.db.delete("__Auth", {"doctype": ANAHTAR, "name": kimlik})
        frappe.db.delete(ANAHTAR, {"saglayici": GECICI_SAGLAYICI})
        frappe.db.delete(SAGLAYICI, {"name": GECICI_SAGLAYICI})
        frappe.db.delete(DENETIM, {"kullanici": ("like", f"{GECICI}%"), "islem": ("like", "yz.%")})
        frappe.db.commit()
        gecici_kayitlari_supur()
        super().tearDown()

    def uc(self, o: Oturum, yontem: str, yol: str, govde: dict | None = None) -> requests.Response:
        if yontem == "GET":
            return o.al(KENDI_UCU, yol=f"yapay-zeka/{yol}")
        return o.yaz(yontem, KENDI_UCU, govde=govde, sorgu={"yol": f"yapay-zeka/{yol}"})

    def test_ayar_uclari_gercek_http_ile_yalniz_sistem_yoneticisine_acilir(self):
        site = frappe.local.site
        misafir = requests.get(f"{ADRES}{KENDI_UCU}", params={"yol": "yapay-zeka/ayarlar"}, headers={"Host": site}, timeout=SURE)
        self.assertEqual((misafir.status_code, misafir.json()["kod"]), (401, "oturum-yok"))

        eposta, gecici_parola = gecici_kullanici("ortak", "Sales User")
        kullanici = Oturum(eposta, gecici_parola)
        durum = self.uc(kullanici, "GET", "durum")
        self.assertEqual(durum.status_code, 200, durum.text[:200])
        self.assertEqual(sorted(durum.json()), ["cumle", "kod", "kullanilabilir"])
        ozel = {"kod": GECICI_SAGLAYICI, "api": "chat_completions", "taban_adres": "https://yz.ornek.test/v1", "modeller": {"dengeli": "model-a"}}
        reddedilenler = [
            ("GET", "ayarlar", None),
            ("GET", "kullanim", None),
            ("GET", "gecisler", None),
            ("PATCH", "ayarlar", {"etkin": False}),
            ("POST", "saglayicilar", ozel),
            ("POST", f"saglayicilar/{GECICI_SAGLAYICI}/anahtarlar", {"etiket": "Sızma", "api_key": KEY_HTTP}),
        ]
        for yontem, yol, govde in reddedilenler:
            yanit = self.uc(kullanici, yontem, yol, govde)
            self.assertEqual((yanit.status_code, yanit.json()["kod"]), (403, "yetki-yok"), (yontem, yol))
        frappe.db.rollback()
        self.assertFalse(frappe.db.exists(SAGLAYICI, GECICI_SAGLAYICI))

        yonetici_adresi, yonetici_parolasi = gecici_kullanici("sahip", "System Manager")
        yonetici = Oturum(yonetici_adresi, yonetici_parolasi)
        eklenen = self.uc(yonetici, "POST", "saglayicilar", ozel)
        self.assertEqual(eklenen.status_code, 201, eklenen.text[:300])
        anahtar = self.uc(yonetici, "POST", f"saglayicilar/{GECICI_SAGLAYICI}/anahtarlar", {"etiket": "Geçici HTTP anahtarı", "api_key": KEY_HTTP})
        self.assertEqual(anahtar.status_code, 201, anahtar.text[:300])
        kimlik = anahtar.json()["kimlik"]
        self.assertEqual((anahtar.json()["son_dort"], anahtar.json()["durum"]), ("5555", "hazir"))
        gorunum = self.uc(yonetici, "GET", "ayarlar")
        self.assertEqual(gorunum.status_code, 200)
        saglayici = next(s for s in gorunum.json()["saglayicilar"] if s["kod"] == GECICI_SAGLAYICI)
        self.assertEqual([a["etiket"] for a in saglayici["anahtarlar"]], ["Geçici HTTP anahtarı"])
        # Anahtar hiçbir yanıtta yoktur. Sunucu değeri şifreli saklamıştır.
        for yanit in (eklenen, anahtar, gorunum):
            self.assertNotIn(KEY_HTTP, yanit.text)
        frappe.db.rollback()
        self.assertEqual(get_decrypted_password(ANAHTAR, kimlik, "api_key"), KEY_HTTP)
        self.assertEqual(frappe.db.get_value(DENETIM, {"islem": "yz.anahtar-ekle", "belge_adi": kimlik}, "kullanici"), yonetici_adresi)
        # Frappe'nin kendi kayıt ucu yöneticiye de değeri dönmez. Proje kullanıcısı kaydı hiç açamaz.
        self.assertNotIn(KEY_HTTP, yonetici.al(f"/api/resource/{ANAHTAR}/{kimlik}").text)
        self.assertIn(kullanici.al(f"/api/resource/{ANAHTAR}/{kimlik}").status_code, (403, 404))
        self.assertEqual(self.uc(yonetici, "DELETE", f"anahtarlar/{kimlik}").status_code, 204)
        self.assertEqual(self.uc(yonetici, "DELETE", f"saglayicilar/{GECICI_SAGLAYICI}").status_code, 204)
        frappe.db.rollback()
        self.assertFalse(frappe.db.exists(ANAHTAR, kimlik))
        self.assertFalse(frappe.db.exists("__Auth", {"doctype": ANAHTAR, "name": kimlik}))

    def test_ozellik_uclari_gercek_http_ile_calisir_ve_kural_cevabini_etiketler(self):
        """Özellik uçları çalışan sunucuda denenir. Sitede anahtar yoktur: her cevap kurallıdır ve nedenini yazar."""
        if frappe.db.count(ANAHTAR) or frappe.db.count(SAGLAYICI):
            self.skipTest("Sitede sağlayıcı ya da anahtar var. Test gerçek sağlayıcıya istek göndermemek için çalışmadı.")
        site = frappe.local.site
        for yol in ("aciklama/crm-aday-listesi/tum", "yapay-zeka/aciklama-turleri", "yapay-zeka/rapor-anlatisi/satis"):
            misafir = requests.get(f"{ADRES}{KENDI_UCU}", params={"yol": yol}, headers={"Host": site}, timeout=SURE)
            self.assertEqual((misafir.status_code, misafir.json()["kod"]), (401, "oturum-yok"), yol)

        eposta, gecici_parola = gecici_kullanici("ortak", "Sales User")
        kullanici = Oturum(eposta, gecici_parola)
        liste = kullanici.al(KENDI_UCU, yol="aciklama/crm-aday-listesi/tum")
        self.assertEqual(liste.status_code, 200, liste.text[:300])
        govde = liste.json()
        self.assertEqual((govde["nesne"], govde["uretim"], govde["uretim_nedeni"]["kod"]), ("crm-aday-listesi", "kural", "anahtar-yok"))
        self.assertEqual(govde["iz"][0]["aciklama"], "Listede 0 aday var.")
        turler = kullanici.al(KENDI_UCU, yol="yapay-zeka/aciklama-turleri")
        self.assertEqual((turler.status_code, len(turler.json()["turler"])), (200, 17))
        suzgec = kullanici.yaz("POST", KENDI_UCU, govde={"ekran": "crm-gorevler", "cumle": "tamamlanan görevler"}, sorgu={"yol": "yapay-zeka/suzgec"})
        self.assertEqual((suzgec.status_code, suzgec.json()["arama"], suzgec.json()["uretim"]), (200, {"durum": "tamamlandi"}, "kural"), suzgec.text[:300])
        oneri = kullanici.yaz("POST", KENDI_UCU, govde={"kayit_turu": "aday", "alan": "ihtiyac", "degerler": {"ad": "Deneme Kaydı"}}, sorgu={"yol": "yapay-zeka/alan-onerisi"})
        self.assertEqual(oneri.status_code, 200, oneri.text[:300])
        self.assertEqual((oneri.json()["oneri"], oneri.json()["uretim"], oneri.json()["uretim_nedeni"]["kod"]), (None, "kural", "anahtar-yok"))
        olmayan = kullanici.al(KENDI_UCU, yol="yapay-zeka/siradaki-adim/aday/ADY-YOK")
        self.assertEqual((olmayan.status_code, olmayan.json()["kod"]), (404, "kayit-yok"))
        # Hakediş açıklaması bu yoldan etkilenmez: tür `crm-` ile başlamıyorsa eski uç yanıtlar.
        eski = kullanici.al(KENDI_UCU, yol="aciklama/odeme/OLMAYAN")
        # Geçici ortağın ortak kodu yoktur: hakediş ucu 403 döner. Kodu olan ortak 404 alır. İkisi de eski ucun cevabıdır.
        self.assertIn((eski.status_code, eski.json()["kod"]), ((403, "yetki-yok"), (404, "kayit-yok")), eski.text[:200])
        # Özellik uçları veritabanına kayıt yazmaz: kullanım kaydı yalnız sağlayıcıya gidince yazılır.
        frappe.db.rollback()
        self.assertEqual(frappe.db.count("SP YZ Kullanim"), 0)
