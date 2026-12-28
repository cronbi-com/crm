"""Talebi üzerine alma, dosyalı yanıt ve “Gönderin ve çözüldü yapın” testleri.

Örnek veri ve hesap anı `test_destek.py` ile aynıdır. TLP-0007 talebinin sorumlusu yoktur.
Bu talep ortağın adayına bağlıdır, bu yüzden ortak talebi görür.
"""

import json
import os
from unittest.mock import patch

import frappe

from sales_partner_core.crm import bildirim, denetim, destek, destek_ekleri, ekler, eposta, eposta_sonucu
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, OPERASYON, ORTAK, SAHIP, EpostaTesti
from sales_partner_core.crm.test_destek import DestekTesti, talep_adi


class TestTalepUstlenme(DestekTesti):
    def test_ortak_sorumlusu_olmayan_talebi_ustune_alir(self):
        self.assertTrue(destek.talep_getir(self.b, "TLP-0007")["ustlenilebilir"])
        veri = destek.talep_ustlen(self.b, "TLP-0007")
        self.assertEqual([veri["talep"]["sorumlu_adi"], veri["ustlenilebilir"]], ["Seda Özdemir", False])
        self.assertEqual([veri["akis"][-1]["tur"], veri["akis"][-1]["metin"]], ["olay", "Seda Özdemir talebi üzerine aldı."])
        frappe.set_user("Administrator")
        atamalar = frappe.get_all(
            "ToDo", filters={"reference_type": "HD Ticket", "reference_name": talep_adi("TLP-0007"), "status": "Open"}, pluck="allocated_to"
        )
        self.assertEqual(atamalar, [ORTAK])
        self.ol(SAHIP)
        ilk = denetim.denetim_listesi(self.b, "kayit-degisikligi", None, None)["kayitlar"][0]
        self.assertEqual(ilk["kayit_kodu"], "TLP-0007")
        self.assertIn("üzerine aldı", ilk["cumle"])

    def test_kisi_kendine_bildirim_almaz_ve_ikinci_basis_bir_sey_degistirmez(self):
        onceki = len(bildirim.bildirim_listesi(self.b)["okunmamis"])
        destek.talep_ustlen(self.b, "TLP-0007")
        self.assertEqual(len(bildirim.bildirim_listesi(self.b)["okunmamis"]), onceki)
        akis = len(destek.talep_getir(self.b, "TLP-0007")["akis"])
        self.assertEqual(len(destek.talep_ustlen(self.b, "TLP-0007")["akis"]), akis)

    def test_baskasinin_talebi_ustune_alinmaz(self):
        self.ol(SAHIP)
        self.assertFalse(destek.talep_getir(self.b, "TLP-0001")["ustlenilebilir"])
        hata = self.hata(409, destek.talep_ustlen, "TLP-0001")
        self.assertEqual([hata.kod, hata.mesaj], ["talep-ustlenilmis", "Bu talebi Seda Özdemir üzerine aldı. Sayfayı yenileyin."])
        self.assertEqual(self.talep("TLP-0001")["sorumlu_adi"], "Seda Özdemir")

    def test_iki_kisi_ayni_anda_basarsa_ilk_yazan_kazanir(self):
        # İkinci istek talebi sorumlusu yokken okumuştur. Kilitten sonra atama yeniden okunur.
        eski = destek.Talepler(destek.Depo(self.b)).bul_ya_da_404("TLP-0007")
        self.ol(SAHIP)
        destek.talep_ustlen(self.b, "TLP-0007")
        self.ol(ORTAK)
        with patch.object(destek.Talepler, "bul_ya_da_404", return_value=eski):
            self.assertEqual(self.hata(409, destek.talep_ustlen, "TLP-0007").kod, "talep-ustlenilmis")
        self.assertEqual(self.talep("TLP-0007")["sorumlu_adi"], "Murat Bey")

    def test_yetkisiz_gorunmeyen_ve_kapali_talep(self):
        self.hata(404, destek.talep_ustlen, "TLP-0009")
        self.ol(MUHASEBE)
        self.assertEqual(self.hata(403, destek.talep_ustlen, "TLP-0007").kod, "salt-okur")
        self.assertFalse(destek.talep_getir(self.b, "TLP-0007")["ustlenilebilir"])
        self.ol(OPERASYON)
        frappe.db.set_value("HD Ticket", talep_adi("TLP-0007"), "status", "Closed", update_modified=False)
        self.assertFalse(destek.talep_getir(self.b, "TLP-0007")["ustlenilebilir"])
        self.assertEqual(self.hata(409, destek.talep_ustlen, "TLP-0007").kod, "talep-kapali")


class YanitTesti(EpostaTesti, DestekTesti):
    """Talebe dosya ekleyen ve yanıt yazan testlerin ortak kurulumu."""

    def setUp(self):
        super().setUp()
        self._yollar: list[str] = []

    def tearDown(self):
        # Geri alma dosya kaydını siler ama diskteki dosyayı silmez. Testin yazdığı dosyalar burada silinir.
        for yol in self._yollar:
            if os.path.exists(yol):
                os.remove(yol)
        super().tearDown()

    def ekle(self, kod: str, ad: str = "ekran.txt", icerik: bytes = b"ekran") -> dict:
        sonuc = ekler.ek_ekle(self.b, "talep", kod, ad, icerik)
        adres = frappe.db.get_value("File", frappe.db.get_value("SP CRM Ek", sonuc["kod"], "dosya"), "file_url")
        self._yollar.append(frappe.get_site_path("private", "files", os.path.basename(adres)))
        return sonuc

    def yanitla(self, ekler_=None, **alanlar) -> dict:
        return destek.talep_yanitla(
            self.b, "TLP-0001", {"tur": "yanit", "metin": "Belge ektedir.", **({"ekler": ekler_} if ekler_ is not None else {}), **alanlar}
        )


class TestDosyaliYanit(YanitTesti):
    """Dosya önce talebe eklenir, sonra yanıta bağlanır."""

    def test_yanitin_dosyasi_e_postaya_eklenir_ve_akista_gorunur(self):
        ek = self.ekle("TLP-0001", "kilavuz.txt", b"kilavuz metni")
        veri = self.yanitla([ek["kod"]])
        self.assertEqual(veri["akis"][-2]["ekler"], ["kilavuz.txt"])
        frappe.set_user("Administrator")
        kuyruk = frappe.get_doc("Email Queue", self.kuyruk("TLP-0001")[0].name)
        dosyalar = json.loads(kuyruk.attachments)
        self.assertEqual(len(dosyalar), 1)
        self.assertEqual(frappe.get_doc("File", dosyalar[0]["fid"]).get_content(), "kilavuz metni")
        # Talebin dosya listesi değişmez. Yanıta bağlanan dosya ayrı bir kayıttır.
        self.ol(ORTAK)
        self.assertEqual([e["ad"] for e in ekler.ek_listesi(self.b, "talep", "TLP-0001")["ekler"]], ["kilavuz.txt"])

    def test_mailgun_yolunda_dosya_istege_eklenir(self):
        self.ayar_yaz(gonderim_yolu="mailgun-api", api_anahtari="key-deneme-anahtari")
        ek = self.ekle("TLP-0001", "kilavuz.txt", b"kilavuz metni")
        self.yanitla([ek["kod"]])
        frappe.set_user("Administrator")
        ad = frappe.get_all("SP Eposta Gonderimi", filters={"belge_turu": "HD Ticket"}, pluck="name")[0]
        with (
            patch.object(eposta, "mailgun_adresi", return_value="https://ornek.test"),
            patch.object(eposta, "_mailgun_cagir") as cagri,
        ):
            cagri.return_value.status_code = 200
            cagri.return_value.json.return_value = {"id": "<1@ornek.test>"}
            eposta.mailgun_ile_gonder(ad)
        self.assertEqual(cagri.call_args.kwargs["files"], [("attachment", ("kilavuz.txt", b"kilavuz metni", "text/plain"))])

    def test_baska_talebin_dosyasi_ve_bozuk_liste_reddedilir(self):
        baska = self.ekle("TLP-0002", "baska.txt")
        for gelen in ([baska["kod"]], ["yok"]):
            self.assertEqual(self.hata(400, destek.talep_yanitla, "TLP-0001", {"tur": "yanit", "metin": "A.", "ekler": gelen}).kod, "ek-bulunamadi")
        for gelen in ("metin", [1], ["x"] * (destek_ekleri.EN_COK + 1)):
            self.assertEqual(self.hata(400, destek.talep_yanitla, "TLP-0001", {"tur": "yanit", "metin": "A.", "ekler": gelen}).kod, "ek-gecersiz")
        self.assertEqual(self.kuyruk("TLP-0001"), [])

    def test_toplam_boyut_sinirlidir_ve_ic_nota_dosya_baglanmaz(self):
        ek = self.ekle("TLP-0001")
        with patch.object(destek_ekleri, "TOPLAM_EN_BUYUK", 3):
            hata = self.hata(400, destek.talep_yanitla, "TLP-0001", {"tur": "yanit", "metin": "A.", "ekler": [ek["kod"]]})
        self.assertEqual(hata.kod, "ek-buyuk")
        hata = self.hata(400, destek.talep_yanitla, "TLP-0001", {"tur": "ic-not", "metin": "A.", "ekler": [ek["kod"]]})
        self.assertEqual(hata.kod, "ek-ic-notta-yok")

    def test_gonder_ve_cozuldu_yap(self):
        surum = self.surum("TLP-0001")
        ek = self.ekle("TLP-0001")
        # Dosya eklemek talebin sürümünü değiştirmez. Ekrandaki sürüm geçerli kalır.
        veri = self.yanitla([ek["kod"]], coz=True, surum=surum)
        self.assertEqual(veri["talep"]["durum"], "cozuldu")
        self.assertEqual([s["tur"] for s in veri["akis"][-3:]], ["yanit", "olay", "olay"])
        self.assertEqual(veri["akis"][-1]["metin"], "Seda Özdemir durumu “Çözüldü” yaptı.")
        self.assertEqual(len(self.kuyruk("TLP-0001")), 1)

    def test_eski_surumle_cozuldu_yapilmaz_ve_yanit_gitmez(self):
        eski = self.surum("TLP-0001")
        self.degistir("TLP-0001", oncelik="acil")
        for govde in ({"surum": eski}, {}):
            self.assertEqual(
                self.hata(409, destek.talep_yanitla, "TLP-0001", {"tur": "yanit", "metin": "A.", "coz": True, **govde}).kod, "surum-eski"
            )
        self.assertEqual(self.kuyruk("TLP-0001"), [])
        self.assertEqual(self.hata(400, destek.talep_yanitla, "TLP-0001", {"tur": "ic-not", "metin": "A.", "coz": True}).kod, "coz-gecersiz")
        self.assertEqual(self.hata(400, destek.talep_yanitla, "TLP-0001", {"tur": "yanit", "metin": "A.", "coz": "evet"}).kod, "coz-gecersiz")


class TestYanitinSonucu(YanitTesti):
    """Yanıt gönderimin gerçek durumunu taşır. Gitmeyen yanıt aynı kayıtla yeniden gönderilir."""

    def gonderim(self) -> dict:
        """Talebin son yanıtının ekrandaki gönderimi."""
        return [m for m in destek.talep_getir(self.b, "TLP-0001")["akis"] if m["tur"] == "yanit"][-1]["gonderim"]

    def kuyruga_yaz(self, durum: str) -> str:
        """Frappe kuyruğunun yazacağı sonucu yazar."""
        kullanici = frappe.session.user
        frappe.set_user("Administrator")
        kuyruk = self.kuyruk("TLP-0001")[-1].name
        frappe.db.set_value("Email Queue", kuyruk, {"status": durum, "error": "smtplib.SMTPServerDisconnected: sır" if durum == "Error" else None})
        self.ol(kullanici)
        return kuyruk

    def gitmesin(self, ekler_=None) -> str:
        self.yanitla(ekler_)
        self.kuyruga_yaz("Error")
        return self.gonderim()["kod"]

    def test_yanit_sirada_bekler_ve_kuyruk_gonderince_gonderildi_olur(self):
        veri = self.yanitla()
        g = next(m for m in veri["akis"] if m["tur"] == "yanit" and m["metin"] == "Belge ektedir.")["gonderim"]
        self.assertEqual([g["durum"], g["durum_adi"], g["bekliyor"], g["alici_adresi"]], ["kuyrukta", "Gönderim sırasında", True, "kisi01@ornek.test"])
        self.assertIn("yanıtın altında", g["sonraki_adim"])
        self.ol(SAHIP)
        ilk = denetim.denetim_listesi(self.b, "eposta", None, None)["kayitlar"][0]
        self.assertIn("gönderim sırasına aldı", ilk["cumle"])
        self.ol(ORTAK)
        self.kuyruga_yaz("Sent")
        frappe.local.flags.commit = False
        self.assertEqual(self.gonderim()["durum"], "gonderildi")
        # `GET` isteğinin yazdığı sonuç kalıcı olur.
        self.assertTrue(frappe.local.flags.commit)
        self.assertEqual(eposta_sonucu.gonderim_getir(self.b, g["kod"])["durum"], "gonderildi")
        # Müşterinin mesajı, iç not ve olay gönderim taşımaz.
        self.assertEqual({m["tur"] for m in destek.talep_getir(self.b, "TLP-0001")["akis"] if m["gonderim"]}, {"yanit"})

    def test_gitmeyen_yanit_dosyasiyla_yeniden_gonderilir_ikinci_basis_e_posta_uretmez(self):
        ek = self.ekle("TLP-0001", "kilavuz.txt", b"kilavuz metni")
        kod = self.gitmesin([ek["kod"]])
        g = self.gonderim()
        self.assertEqual([g["durum"], g["yeniden_gonderilebilir"], g["neden"]], ["hata", True, "E-posta sunucusu e-postayı kabul etmedi."])
        akis = len(destek.talep_getir(self.b, "TLP-0001")["akis"])
        for _ in range(2):
            self.assertEqual(eposta_sonucu.yeniden_gonder(self.b, kod)["durum"], "kuyrukta")
        self.assertEqual(len(destek.talep_getir(self.b, "TLP-0001")["akis"]), akis)
        frappe.set_user("Administrator")
        (satir,) = self.kuyruk("TLP-0001")
        self.assertEqual(satir.status, "Not Sent")
        self.assertEqual(len(json.loads(frappe.db.get_value("Email Queue", satir.name, "attachments"))), 1)
        self.assertEqual(frappe.db.get_value("SP Eposta Gonderimi", kod, "deneme"), 2)
        self.assertEqual(frappe.db.count("SP Eposta Gonderimi", {"belge_turu": "HD Ticket"}), 1)
        self.ol(ORTAK)
        self.kuyruga_yaz("Sent")
        self.assertEqual(eposta_sonucu.gonderim_getir(self.b, kod)["durum"], "gonderildi")
        self.assertEqual(eposta_sonucu.yeniden_gonder(self.b, kod)["durum"], "gonderildi")

    def test_kuyruk_satiri_silinen_yanit_yeni_satirla_ayni_dosya_ve_metinle_gider(self):
        ek = self.ekle("TLP-0001", "kilavuz.txt", b"kilavuz metni")
        kod = self.gitmesin([ek["kod"]])
        # Geri dönen e-posta yeni kuyruk satırı ister. Aynı satır uyanmaz.
        frappe.db.set_value("SP Eposta Gonderimi", kod, "neden", "adres")
        self.assertIn("doğrulayın", self.gonderim()["sonraki_adim"])
        self.assertEqual(eposta_sonucu.yeniden_gonder(self.b, kod)["durum"], "kuyrukta")
        frappe.set_user("Administrator")
        kayit = frappe.get_doc("SP Eposta Gonderimi", kod)
        yeni = frappe.get_doc("Email Queue", kayit.kuyruk_kaydi)
        self.assertEqual(len(self.kuyruk("TLP-0001")), 2)
        (dosya,) = json.loads(yeni.attachments)
        self.assertEqual(frappe.get_doc("File", dosya["fid"]).get_content(), "kilavuz metni")
        self.assertIn("Belge ektedir.", yeni.message)
        # Müşterinin yanıtı yeni kimlikle aynı talebe bağlanır.
        self.assertEqual(frappe.db.get_value("Communication", kayit.iletisim_kaydi, "message_id"), kayit.mesaj_kimligi)

    def test_mailgun_yolunda_gitmeyen_yanit_ayni_kayitla_yeniden_siraya_girer(self):
        self.ayar_yaz(gonderim_yolu="mailgun-api", api_anahtari="key-deneme-anahtari")
        self.yanitla()
        kod = self.gonderim()["kod"]
        frappe.db.set_value("SP Eposta Gonderimi", kod, {"durum": "hata", "neden": "baglanti"})
        with patch.object(eposta, "mailgun_isini_ac") as is_:
            for _ in range(2):
                self.assertEqual(eposta_sonucu.yeniden_gonder(self.b, kod)["durum"], "kuyrukta")
        is_.assert_called_once_with(kod)

    def test_goremeyen_yetkisiz_ve_oteki_proje_yeniden_gonderemez(self):
        kod = self.gitmesin()
        self.ol(MUHASEBE)
        # Muhasebe sonucu okur ama yeniden gönderemez.
        self.assertEqual(eposta_sonucu.gonderim_getir(self.b, kod)["durum"], "hata")
        self.assertEqual(self.hata(403, eposta_sonucu.yeniden_gonder, kod).kod, "salt-okur")
        self.ol(LIDER)
        self.hata(404, eposta_sonucu.gonderim_getir, kod)
        self.hata(404, eposta_sonucu.yeniden_gonder, kod)
        self.ol(ORTAK)
        frappe.db.set_value("SP Eposta Gonderimi", kod, "proje", "segika")
        self.hata(404, eposta_sonucu.gonderim_getir, kod)
        self.hata(404, eposta_sonucu.yeniden_gonder, kod)
        self.assertEqual(self.kuyruk("TLP-0001")[0].status, "Error")

    def test_kapali_talebin_yaniti_yeniden_gonderilmez(self):
        kod = self.gitmesin()
        frappe.db.set_value("HD Ticket", talep_adi("TLP-0001"), "status", "Closed", update_modified=False)
        g = self.gonderim()
        self.assertEqual([g["yeniden_gonderilebilir"], g["sonraki_adim"]], [False, "Önce talebi yeniden açın. Sonra yanıtı yeniden gönderin."])
        self.assertEqual(eposta_sonucu.gonderim_getir(self.b, kod), g)
        self.assertEqual(self.hata(409, eposta_sonucu.yeniden_gonder, kod).kod, "talep-kapali")

    def test_gitmis_olabilecek_yanit_yeniden_gonderilmez(self):
        kod = self.gitmesin()
        frappe.db.set_value("SP Eposta Gonderimi", kod, "neden", "belirsiz")
        g = self.gonderim()
        self.assertFalse(g["yeniden_gonderilebilir"])
        self.assertIn("yeni bir yanıt yazın", g["sonraki_adim"])
        self.assertEqual(self.hata(409, eposta_sonucu.yeniden_gonder, kod).kod, "yeniden-gonderilemez")
