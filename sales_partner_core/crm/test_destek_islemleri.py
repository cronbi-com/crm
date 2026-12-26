"""Talebi üzerine alma, dosyalı yanıt ve “Gönderin ve çözüldü yapın” testleri.

Örnek veri ve hesap anı `test_destek.py` ile aynıdır. TLP-0007 talebinin sorumlusu yoktur.
Bu talep ortağın adayına bağlıdır, bu yüzden ortak talebi görür.
"""

import json
import os
from unittest.mock import patch

import frappe

from sales_partner_core.crm import bildirim, denetim, destek, destek_ekleri, ekler, eposta
from sales_partner_core.crm.test_crm import MUHASEBE, OPERASYON, ORTAK, SAHIP, EpostaTesti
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


class TestDosyaliYanit(EpostaTesti, DestekTesti):
    """Dosya önce talebe eklenir, sonra yanıta bağlanır."""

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
