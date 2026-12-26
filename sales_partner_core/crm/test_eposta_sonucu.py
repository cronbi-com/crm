"""Gönderilen e-postanın gerçek sonucu ve yeniden gönderme.

Kabul cümlesi: Sırada bekleyen, gönderilen, teslim edilen ve gitmeyen e-posta ayrı yazar.
"Gönderdiniz" cümlesi yalnız e-posta gidince çıkar. Yeniden gönderme müşteriye ikinci e-posta üretmez.
Gerçek e-posta gönderilmez. Frappe kuyruğunun ve Mailgun'ın sonucu elle yazılır.
"""

import json
from unittest.mock import MagicMock, patch

import frappe
import requests

from sales_partner_core.crm import eposta, eposta_sonucu, kayitlar, teklif, teklif_islemleri
from sales_partner_core.crm.test_crm import IMZA_ANAHTARI, LIDER, MUHASEBE, ORTAK, SAHIP, imzali_bildirim, tanitim, teklif_postasi
from sales_partner_core.crm.test_kisa_eposta import KisaTesti, kisa

GIDIS = "sales_partner_core.crm.eposta.requests.post"


class SonucTesti(KisaTesti):
    def kuyrukta(self, kod: str, durum: str, alicilar: dict | None = None) -> str:
        """Frappe kuyruğunun yazacağı sonucu yazar."""
        kullanici = frappe.session.user
        kuyruk = self.gonderim(kod).kuyruk_kaydi
        frappe.db.set_value("Email Queue", kuyruk, {"status": durum, "error": "smtplib.SMTPServerDisconnected: sır" if durum == "Error" else None})
        for adres, sonuc in (alicilar or {}).items():
            frappe.db.set_value("Email Queue Recipient", {"parent": kuyruk, "recipient": adres}, "status", sonuc)
        self.ol(kullanici)
        return kuyruk

    def epostalar(self, kod: str = "ADY-0001") -> list[dict]:
        ayrinti = kayitlar.aday_getir(self.b, kod) if kod.startswith("ADY") else kayitlar.firsat_getir(self.b, kod)
        return [h for h in ayrinti["hareketler"] if h["tur"] == "eposta" and h["gonderim"]]

    def aday_durumu(self) -> str:
        return kayitlar.aday_getir(self.b, "ADY-0001")["aday"]["eposta_durumu"]

    def mailgun(self, kod: str, **ek):
        yanit = MagicMock(status_code=200)
        yanit.json.return_value = {"id": f"<{frappe.generate_hash(length=8)}@mg.ornek.test>"}
        kullanici = frappe.session.user
        frappe.set_user("Administrator")
        with patch(GIDIS, **(ek or {"return_value": yanit})) as istek:
            eposta.mailgun_ile_gonder(kod)
        self.ol(kullanici)
        return istek

    def bildir(self, olay: str, kod: str, mesaj_kimligi: str = "", **ek):
        kullanici = frappe.session.user
        frappe.set_user("Guest")
        govde = {"event": olay, "user-variables": {"sp_gonderim": kod}, "message": {"headers": {"message-id": mesaj_kimligi}}, **ek}
        sonuc = eposta.mailgun_olayini_isle(imzali_bildirim(govde, frappe.generate_hash(length=20)))
        self.ol(kullanici)
        return sonuc[1]["durum"]


class TestKuyrukYolu(SonucTesti):
    def test_sirada_bekleyen_eposta_gonderildi_diye_yazilmaz(self):
        y = eposta.gonder(self.b, tanitim("ADY-0001"))
        self.assertEqual([y["durum"], y["durum_adi"], y["bekliyor"]], ["kuyrukta", "Gönderim sırasında", True])
        self.assertEqual([y["cumle"], y["neden"], y["yeniden_gonderilebilir"]], ["E-posta gönderim sırasında bekliyor.", None, False])
        self.assertEqual(y["alici_adresi"], "aday01@ornek.test")
        self.assertEqual(self.aday_durumu(), "gonderilmedi")
        (h,) = self.epostalar()
        self.assertEqual([h["cumle"], h["gonderim"]["durum"]], ["E-postanız gönderim sırasında bekliyor.", "kuyrukta"])
        denetim = frappe.get_all("SP CRM Denetim", filters={"eylem": "eposta"}, pluck="cumle", order_by="creation desc, name desc", limit=1)
        self.assertIn("gönderim sırasına aldı", denetim[0])
        # Sırada bekleyen e-posta görüşme sayılmaz.
        self.assertNotEqual(kayitlar.aday_getir(self.b, "ADY-0001")["aday"].get("son_gorusme"), h["ozet"])

    def test_kuyruk_gonderince_aday_gecmis_ve_ekran_ayni_sonucu_yazar(self):
        kod = eposta.gonder(self.b, tanitim("ADY-0001"))["kod"]
        self.kuyrukta(kod, "Sending")
        self.assertEqual(eposta_sonucu.gonderim_getir(self.b, kod)["durum"], "kuyrukta")
        self.kuyrukta(kod, "Sent")
        frappe.local.flags.commit = False
        y = eposta_sonucu.gonderim_getir(self.b, kod)
        # `GET` isteğinin yazdığı sonuç kalıcı olur.
        self.assertTrue(frappe.local.flags.commit)
        # Teslim bildirimi gelmeyen yolda "teslim edildi" denmez ve sonuç daha fazla beklenmez.
        self.assertEqual([y["durum"], y["cumle"], y["bekliyor"]], ["gonderildi", "E-postayı gönderdik.", False])
        self.assertIn("ulaşıp ulaşmadığını bilmiyoruz", y["sonraki_adim"])
        self.assertEqual(self.aday_durumu(), "gonderildi")
        self.assertEqual(self.epostalar()[0]["cumle"], "E-posta gönderdiniz.")

    def test_kaydi_acmak_da_bekleyen_sonucu_isler(self):
        kod = eposta.gonder(self.b, tanitim("ADY-0001"))["kod"]
        self.kuyrukta(kod, "Error")
        (h,) = self.epostalar()
        self.assertEqual(h["cumle"], "E-posta göndermek istediniz. E-posta gönderilemedi.")
        g = h["gonderim"]
        self.assertEqual([g["durum"], g["yeniden_gonderilebilir"], g["bekliyor"]], ["hata", True, False])
        self.assertEqual(g["neden"], "E-posta sunucusu e-postayı kabul etmedi.")
        self.assertIn("yeniden gönderin", g["sonraki_adim"])
        # Teknik ayrıntı ekrana çıkmaz, kayıtta kalır.
        self.assertNotIn("SMTP", json.dumps(h))
        self.assertIn("SMTP", self.gonderim(kod).hata)
        self.ol(ORTAK)
        self.assertEqual(self.aday_durumu(), "ulasmadi")

    def test_cc_hata_verse_bile_musteriye_giden_eposta_gonderildi_olur(self):
        kod = eposta.gonder(self.b, kisa(cc=["muhasebe@ornek.test"]))["kod"]
        self.kuyrukta(kod, "Partially Sent", {"aday01@ornek.test": "Sent"})
        self.assertEqual(eposta_sonucu.gonderim_getir(self.b, kod)["durum"], "gonderildi")

    def test_yeniden_gonder_ayni_kuyruk_satirini_kullanir_ve_ikinci_basis_bir_sey_yapmaz(self):
        kod = eposta.gonder(self.b, tanitim("ADY-0001"))["kod"]
        kuyruk = self.kuyrukta(kod, "Error")
        eposta_sonucu.gonderim_getir(self.b, kod)
        ilk = frappe.db.count("Email Queue")
        for _ in range(2):
            self.assertEqual(eposta_sonucu.yeniden_gonder(self.b, kod)["durum"], "kuyrukta")
        self.assertEqual(frappe.db.count("Email Queue"), ilk)
        self.assertEqual(frappe.db.get_value("Email Queue", kuyruk, ["status", "retry"]), ("Not Sent", 0))
        self.assertEqual(self.gonderim(kod).deneme, 2)
        self.ol(ORTAK)
        # Geçmişte tek e-posta satırı vardır.
        self.assertEqual([h["cumle"] for h in self.epostalar()], ["E-postanız gönderim sırasında bekliyor."])
        self.kuyrukta(kod, "Sent")
        self.assertEqual(eposta_sonucu.gonderim_getir(self.b, kod)["durum"], "gonderildi")
        self.assertEqual(self.aday_durumu(), "gonderildi")
        # Giden e-posta yeniden gönderilmez.
        self.assertEqual(eposta_sonucu.yeniden_gonder(self.b, kod)["durum"], "gonderildi")
        self.assertEqual(frappe.db.count("Email Queue"), ilk)

    def test_adres_duzeltilince_yeni_adrese_gider_epostayi_alan_cc_ikinci_kez_almaz(self):
        kod = eposta.gonder(self.b, kisa(cc=["alan@ornek.test", "almayan@ornek.test"]))["kod"]
        self.kuyrukta(kod, "Error", {"alan@ornek.test": "Sent"})
        eposta_sonucu.gonderim_getir(self.b, kod)
        frappe.set_user("Administrator")
        belge = frappe.get_doc("CRM Lead", frappe.db.get_value("CRM Lead", {"sp_kod": "ADY-0001"}, "name"))
        belge.email = "yeni@ornek.test"
        belge.save()
        self.ol(ORTAK)
        y = eposta_sonucu.yeniden_gonder(self.b, kod)
        self.assertEqual([y["durum"], y["alici_adresi"]], ["kuyrukta", "yeni@ornek.test"])
        yeni = self.gonderim(kod).kuyruk_kaydi
        alicilar = frappe.get_all("Email Queue Recipient", filters={"parent": yeni}, pluck="recipient")
        self.assertEqual(sorted(alicilar), ["almayan@ornek.test", "yeni@ornek.test"])

    def test_eposta_istemeyen_musteriye_yeniden_gonderilmez(self):
        self.abonelikten_cikar("aday01@ornek.test")
        y = eposta.gonder(self.b, kisa())
        self.assertEqual([y["durum"], y["yeniden_gonderilebilir"], y["neden"]], ["hata", False, "Müşteri e-posta almak istemiyor."])
        hata = self.hata(409, eposta_sonucu.yeniden_gonder, y["kod"])
        self.assertEqual(hata.kod, "yeniden-gonderilemez")

    def test_kayit_gorulmuyorsa_ve_rol_yasakliysa_sonuc_ve_yeniden_gonderme_yok(self):
        kod = eposta.gonder(self.b, tanitim("ADY-0001"))["kod"]
        self.kuyrukta(kod, "Error")
        self.hata(404, eposta_sonucu.gonderim_getir, "EPG-9999")
        self.ol(LIDER)
        gorur = kayitlar.Depo(self.b).bul("aday", "ADY-0001")
        self.assertIsNone(gorur)
        self.hata(404, eposta_sonucu.gonderim_getir, kod)
        self.hata(404, eposta_sonucu.yeniden_gonder, kod)
        self.ol(MUHASEBE)
        self.hata(403, eposta_sonucu.yeniden_gonder, kod)
        frappe.set_user("Administrator")
        frappe.db.set_value("SP Eposta Gonderimi", kod, "proje", "segika" if frappe.db.get_value("SP Eposta Gonderimi", kod, "proje") != "segika" else "istoc")
        self.ol(ORTAK)
        self.hata(404, eposta_sonucu.gonderim_getir, kod)


class TestTeklif(SonucTesti):
    def taslak(self) -> dict:
        alanlar = {"para_birimi": "TRY", "kalemler": [{"urun_kodu": "URN-0001", "miktar": 1}]}
        return teklif.teklif_ekle(self.b, {"firsat_kodu": "FRS-0001", "alanlar": alanlar})

    def test_teklif_sonuc_gelmeden_gonderildi_olmaz_ve_degismez(self):
        t = self.taslak()
        self.assertIsNone(t["eposta_gonderimi"])
        kod = eposta.gonder(self.b, teklif_postasi(t["kod"]))["kod"]
        t = teklif.teklif_getir(self.b, t["kod"])
        self.assertEqual([t["durum"], t["eposta_gonderimi"]["durum"]], ["taslak", "kuyrukta"])
        hata = self.hata(409, teklif_islemleri.teklif_duzenle, t["kod"], {"alanlar": t["form_degerleri"], "surum": t["surum"]})
        self.assertEqual(hata.kod, "gonderim-suruyor")
        self.assertEqual(self.hata(409, teklif.teklif_guncelle, t["kod"], {"durum": "gonderildi", "surum": t["surum"]}).kod, "gonderim-suruyor")
        self.kuyrukta(kod, "Sent")
        t = teklif.teklif_getir(self.b, t["kod"])
        self.assertEqual([t["durum"], t["eposta_gonderimi"]["durum"]], ["gonderildi", "gonderildi"])

    def test_gitmeyen_teklif_taslak_kalir_ve_degisen_teklif_yeniden_gonderilmez(self):
        t = self.taslak()
        kod = eposta.gonder(self.b, teklif_postasi(t["kod"]))["kod"]
        self.kuyrukta(kod, "Error")
        t = teklif.teklif_getir(self.b, t["kod"])
        self.assertEqual([t["durum"], t["eposta_gonderimi"]["durum"]], ["taslak", "hata"])
        alanlar = {**t["form_degerleri"], "kalemler": [{"urun_kodu": "URN-0001", "miktar": 4}]}
        teklif_islemleri.teklif_duzenle(self.b, t["kod"], {"alanlar": alanlar, "surum": t["surum"]})
        self.assertEqual(self.hata(409, eposta_sonucu.yeniden_gonder, kod).kod, "teklif-degisti")


class TestMailgunYolu(SonucTesti):
    def setUp(self):
        super().setUp()
        self.ayar_yaz(gonderim_yolu="mailgun-api", api_anahtari="key-deneme-anahtari", webhook_anahtari=IMZA_ANAHTARI)

    def test_mailgun_alinca_gonderildi_bildirim_gelince_teslim_edildi_olur(self):
        kod = eposta.gonder(self.b, tanitim("ADY-0001"))["kod"]
        self.assertEqual(self.aday_durumu(), "gonderilmedi")
        self.mailgun(kod)
        y = eposta_sonucu.gonderim_getir(self.b, kod)
        self.assertEqual([y["durum"], y["bekliyor"]], ["gonderildi", True])
        self.assertEqual(self.aday_durumu(), "gonderildi")
        self.assertEqual(self.bildir("delivered", kod), "tamam")
        y = eposta_sonucu.gonderim_getir(self.b, kod)
        self.assertEqual([y["durum"], y["durum_adi"], y["bekliyor"]], ["teslim", "Teslim edildi", False])
        self.assertEqual(self.epostalar()[0]["cumle"], "E-posta gönderdiniz. E-posta müşteriye ulaştı.")

    def test_geri_donen_eposta_yeniden_gonderilir_eski_bildirim_yeni_sonucu_bozmaz(self):
        kod = eposta.gonder(self.b, kisa(cc=["muhasebe@ornek.test"]))["kod"]
        self.mailgun(kod)
        eski = self.gonderim(kod).mesaj_kimligi
        self.ol(ORTAK)
        self.bildir("failed", kod, eski, severity="permanent", reason="bounce", recipient="aday01@ornek.test")
        y = eposta_sonucu.gonderim_getir(self.b, kod)
        self.assertEqual([y["durum"], y["cumle"], y["yeniden_gonderilebilir"]], ["hata", "E-posta müşteriye ulaşmadı.", True])
        self.assertEqual(eposta_sonucu.yeniden_gonder(self.b, kod)["durum"], "kuyrukta")
        istek = self.mailgun(kod)
        self.assertNotIn("cc", istek.call_args.kwargs["data"])
        self.assertEqual(self.bildir("failed", kod, eski, severity="permanent", recipient="aday01@ornek.test"), "atlandi")
        self.assertEqual(eposta_sonucu.gonderim_getir(self.b, kod)["durum"], "gonderildi")
        yeni = self.gonderim(kod).mesaj_kimligi
        self.ol(ORTAK)
        self.assertEqual(self.bildir("delivered", kod, yeni, recipient="aday01@ornek.test"), "tamam")

    def test_gitmis_olabilecek_eposta_yeniden_gonderilmez(self):
        for ek, neden, olur in (
            ({"side_effect": requests.ReadTimeout("süre doldu")}, "belirsiz", False),
            ({"side_effect": requests.ConnectionError("Connection aborted")}, "belirsiz", False),
            ({"return_value": MagicMock(status_code=502)}, "belirsiz", False),
            ({"side_effect": requests.ConnectTimeout("süre doldu")}, "baglanti", True),
            ({"side_effect": requests.ConnectionError("Failed to establish a new connection")}, "baglanti", True),
            ({"return_value": MagicMock(status_code=401)}, "ret", True),
        ):
            kod = eposta.gonder(self.b, kisa())["kod"]
            self.mailgun(kod, **ek)
            self.assertEqual(self.gonderim(kod).neden, neden)
            self.ol(ORTAK)
            self.assertEqual(eposta_sonucu.gonderim_getir(self.b, kod)["yeniden_gonderilebilir"], olur, neden)

    def test_yarida_kalan_is_sonsuza_kadar_bekletmez(self):
        kod = eposta.gonder(self.b, kisa())["kod"]
        self.assertEqual(eposta_sonucu.gonderim_getir(self.b, kod)["durum"], "kuyrukta")
        frappe.db.set_value("SP Eposta Gonderimi", kod, "modified", "2026-01-01 10:00:00", update_modified=False)
        y = eposta_sonucu.gonderim_getir(self.b, kod)
        self.assertEqual([y["durum"], y["cumle"]], ["hata", "E-postanın gidip gitmediğini bilmiyoruz."])
        self.assertEqual(self.mailgun(kod).call_count, 0)

    def test_yonetim_ortagin_kaydinin_gecmisinde_adiyla_okur(self):
        kod = eposta.gonder(self.b, kisa())["kod"]
        self.mailgun(kod)
        self.ol(SAHIP)
        self.assertEqual(self.epostalar()[0]["cumle"], "Seda Özdemir e-posta gönderdi.")
