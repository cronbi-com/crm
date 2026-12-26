"""Kısa e-posta, CC, BCC ve dosya eki.

Kabul cümlesi: Kullanıcı şablon kullanmadan düz metin yazar. İmzası eklenir. İsterse CC, BCC ve dosya ekler.
Aramayın kaydına ve abonelikten çıkan adrese e-posta gitmez.
"""

import email
import json
from email import policy
from unittest.mock import MagicMock, patch

import frappe

from sales_partner_core.crm import eposta, eposta_ekleri, randevu
from sales_partner_core.crm.test_crm import MUHASEBE, ORTAK, SAHIP, EpostaTesti, tanitim, teklif_postasi
from sales_partner_core.crm.test_yonetim import YonetimTesti

METIN = "Merhaba Ayşe Hanım,\n\nBugün konuştuk.\nYarın saat 10'da ararım. <b>"


def kisa(kayit_turu: str = "aday", kayit_kodu: str = "ADY-0001", **ek) -> dict:
    return {
        "tur": "kisa",
        "kayit_turu": kayit_turu,
        "kayit_kodu": kayit_kodu,
        "alanlar": {},
        "metinler": {"kisa:konu": "Yarınki arama", "kisa:govde": METIN},
        **ek,
    }


class KisaTesti(YonetimTesti, EpostaTesti):
    def gonderim(self, kod: str):
        frappe.set_user("Administrator")
        return frappe.get_doc("SP Eposta Gonderimi", kod)

    def abonelikten_cikar(self, adres: str) -> None:
        kullanici = frappe.session.user
        frappe.set_user("Administrator")
        frappe.get_doc({"doctype": "Email Unsubscribe", "email": adres, "global_unsubscribe": 1}).insert()
        self.ol(kullanici)


class TestKisaEposta(KisaTesti):
    def test_yazilan_metin_satirlariyla_ve_imzayla_gider(self):
        y = eposta.onizle(self.b, kisa())
        self.assertEqual([y["konu"], y["konu_anahtari"], y["ekler"], y["belge_html"]], ["Yarınki arama", "kisa:konu", [], None])
        self.assertIn("Merhaba Ayşe Hanım,</td>", y["html"])
        self.assertIn("Bugün konuştuk.<br>Yarın saat 10&#39;da ararım. &lt;b&gt;</td>", y["html"])
        self.assertIn("Seda Özdemir", y["html"])
        # Şablonun logosu, kartları ve düğmesi kısa e-postada yoktur. Abonelikten çıkma satırı kalır.
        for yok in ("<svg", "data-bolum", "Ücretsiz deneyin", "data-metin"):
            self.assertNotIn(yok, y["html"])
        self.assertIn("Bu e-postaları almak istemiyorsanız", y["html"])
        self.assertIn("Bugün konuştuk.\nYarın saat 10'da ararım. <b>\n\nSeda Özdemir", y["duz_metin"])
        self.assertIn("Bu e-postaları almak istemiyorsanız bize yazın:", y["duz_metin"])

    def test_adaya_ve_firsata_gider_gecmise_yazilir_eposta_durumu_degismez(self):
        aday_adi = frappe.db.get_value("CRM Lead", {"sp_kod": "ADY-0001"}, "name")
        onceki = frappe.db.get_value("CRM Lead", aday_adi, "sp_eposta_durumu")
        sonuc = eposta.gonder(self.b, kisa(), "kisa-1")
        self.assertEqual(sonuc["durum"], "kuyrukta")
        self.assertEqual(eposta.gonder(self.b, kisa(), "kisa-1")["kod"], sonuc["kod"])
        self.assertEqual(eposta.gonder(self.b, kisa("firsat", "FRS-0001"))["durum"], "kuyrukta")
        from sales_partner_core.crm import kayitlar

        hareketler = [h for h in kayitlar.aday_getir(self.b, "ADY-0001")["hareketler"] if h["tur"] == "eposta"]
        self.assertEqual(hareketler[0]["ozet"], "Yarınki arama")
        # E-posta durumu tanıtım e-postasının sonucudur. Kısa e-posta onu değiştirmez.
        self.assertEqual(frappe.db.get_value("CRM Lead", aday_adi, "sp_eposta_durumu"), onceki)
        self.assertEqual(self.gonderim(sonuc["kod"]).tur, "kisa")

    def test_yalniz_bu_epostaya_ozel_imza_kayitli_imzayi_degistirmez(self):
        onceki = eposta.imza_getir(self.b)
        ozel = {"imza:unvan": "Proje sorumlusu", "imza:eposta": "ozel@ornek.test"}
        for istek in (kisa(), tanitim("ADY-0001")):
            istek = {**istek, "metinler": {**istek.get("metinler", {}), **ozel}}
            y = eposta.onizle(self.b, istek)
            for parca in ozel.values():
                self.assertIn(parca, y["html"])
                self.assertIn(parca, y["duz_metin"])
            self.assertTrue(y["marka"])
        # Teklif belgesi resmîdir. Teklifte hesabın imzası kalır.
        teklif = eposta.onizle(self.b, {**teklif_postasi("TKL-0001"), "metinler": ozel})
        self.assertNotIn("Proje sorumlusu", teklif["html"] + teklif["belge_html"])
        eposta.taslak_yaz(self.b, kisa(metinler=ozel))
        self.assertEqual(eposta.imza_getir(self.b), onceki)
        self.assertNotIn("Proje sorumlusu", eposta.onizle(self.b, kisa())["html"])
        # Yanıt adresi imzadan değil hesaptan gelir.
        self.assertNotEqual(y["yanit_adresi"], "ozel@ornek.test")
        self.hata(400, eposta.onizle, kisa(metinler={"imza:eposta": "bozuk"}))

    def test_randevu_baglantisi_adayin_epostasina_eklenir(self):
        istek = kisa(randevu_baglantisi=True)
        # Bağlantı yoksa e-posta bağlantısız hazırlanır. Önizleme bağlantı oluşturmaz.
        self.assertIsNone(eposta.onizle(self.b, istek)["randevu_baglantisi"])
        self.assertIsNone(randevu.bilgi(self.b, "ADY-0001")["baglanti"])
        adres = randevu.baglanti_olustur(self.b, "ADY-0001")["adres"]
        for govde in (istek, {**tanitim("ADY-0001"), "randevu_baglantisi": True}):
            y = eposta.onizle(self.b, govde)
            self.assertEqual(y["randevu_baglantisi"], adres)
            self.assertIn(f'href="{adres}"', y["html"])
            self.assertIn(adres, y["duz_metin"])
        self.assertIsNone(eposta.onizle(self.b, kisa())["randevu_baglantisi"])
        self.assertTrue(eposta.taslak_yaz(self.b, istek)["randevu_baglantisi"])
        self.assertTrue(eposta.taslak_getir(self.b, "kisa", "aday", "ADY-0001")["randevu_baglantisi"])
        # Kullanıcı bakarken bağlantı iptal edilirse e-posta gitmez.
        iz = eposta.onizle(self.b, istek)["kaynak_izi"]
        randevu.baglanti_iptal(self.b, "ADY-0001")
        self.assertEqual(self.hata(409, eposta.gonder, {**istek, "kaynak_izi": iz}).kod, "onizleme-eski")
        self.assertIsNone(eposta.onizle(self.b, istek)["randevu_baglantisi"])

    def test_randevu_baglantisini_yazamayan_kullanici_gormez(self):
        randevu.baglanti_olustur(self.b, "ADY-0001")
        self.hata(400, eposta.onizle, kisa("firsat", "FRS-0001", randevu_baglantisi=True))
        self.hata(400, eposta.onizle, kisa(randevu_baglantisi="evet"))
        self.hata(404, eposta.onizle, kisa(kayit_kodu="ADY-0008", randevu_baglantisi=True))
        self.ol(MUHASEBE)
        y = eposta.onizle(self.b, kisa(randevu_baglantisi=True))
        self.assertIsNone(y["randevu_baglantisi"])
        self.assertNotIn("/randevu/", y["html"])

    def test_bos_konu_ve_bos_metin_gonderilmez_ama_onizlenir(self):
        bos = kisa(metinler={})
        self.assertIn("Seda Özdemir", eposta.onizle(self.b, bos)["html"])
        self.assertEqual(self.hata(400, eposta.gonder, bos).mesaj, "Konuyu yazın.")
        konulu = kisa(metinler={"kisa:konu": "Merhaba", "kisa:govde": " \n "})
        self.assertEqual(self.hata(400, eposta.gonder, konulu).mesaj, "E-postanın metnini yazın.")
        uzun = kisa(metinler={"kisa:konu": "a", "kisa:govde": "a" * 4001})
        self.hata(400, eposta.onizle, uzun)

    def test_aramayin_kaydina_gitmez(self):
        frappe.db.set_value("CRM Lead", {"sp_kod": "ADY-0001"}, "sp_arama", "aramayin")
        hata = self.hata(409, eposta.onizle, kisa())
        self.assertEqual([hata.kod, hata.mesaj], ["aramayin", "Bu müşteri aranmak istemiyor. E-posta gönderilmez."])

    def test_yetkisiz_kullanici_ve_gorulmeyen_kayit(self):
        self.hata(404, eposta.gonder, kisa(kayit_kodu="ADY-0008"))
        self.hata(400, eposta.gonder, kisa("kisi", "KSI-0001"))
        self.ol(MUHASEBE)
        self.hata(403, eposta.gonder, kisa())

    def test_taslak_konuyu_metni_adresleri_ve_ekleri_saklar(self):
        ek = self.ekle("aday", "ADY-0001", "Liste.pdf")["kod"]
        icerik = {"alanlar": {}, "metinler": {"kisa:govde": METIN}, "cc": ["bir@ornek.test"], "bcc": ["iki@ornek.test"], "ekler": [ek]}
        self.assertEqual(eposta.taslak_yaz(self.b, {**kisa(), **icerik}), icerik)
        self.assertEqual(eposta.taslak_getir(self.b, "kisa", "aday", "ADY-0001"), icerik)
        # Kısa e-postanın taslağı tanıtım e-postasının taslağına karışmaz.
        self.assertEqual(eposta.taslak_getir(self.b, "tanitim", "aday", "ADY-0001"), {"alanlar": {}, "metinler": {}})
        # Silinen dosya taslağı kilitlemez.
        frappe.db.delete("SP CRM Ek", {"name": ek})
        self.assertNotIn("ekler", eposta.taslak_getir(self.b, "kisa", "aday", "ADY-0001"))
        eposta.gonder(self.b, kisa())
        self.assertEqual(eposta.taslak_getir(self.b, "kisa", "aday", "ADY-0001"), {"alanlar": {}, "metinler": {}})


class TestCcVeBcc(KisaTesti):
    def test_cc_gorunur_bcc_hicbir_iletide_gorunmez(self):
        sonuc = eposta.gonder(self.b, kisa(cc=["cc@ornek.test"], bcc=["gizli@ornek.test"]))
        kayit = self.gonderim(sonuc["kod"])
        self.assertEqual([kayit.cc, kayit.bcc], ["cc@ornek.test", "gizli@ornek.test"])
        kuyruk = frappe.get_doc("Email Queue", kayit.kuyruk_kaydi)
        self.assertEqual({r.recipient for r in kuyruk.recipients}, {"aday01@ornek.test", "cc@ornek.test", "gizli@ornek.test"})
        from frappe.email.doctype.email_queue.email_queue import SendMailContext

        # Kuyruk her alıcı için ayrı ileti kurar. Üç iletinin başlığı da aynı iki adresi gösterir.
        for alici in kuyruk.recipients:
            ham = SendMailContext(kuyruk).build_message(alici.recipient)
            ham = ham.decode() if isinstance(ham, bytes) else ham
            ileti = email.message_from_string(ham, policy=policy.default)
            self.assertEqual([ileti["To"], ileti["Cc"], ileti["Bcc"]], ["aday01@ornek.test", "cc@ornek.test", None])
            self.assertNotIn("gizli@ornek.test", ham)
        iletisim = frappe.get_doc("Communication", kayit.iletisim_kaydi)
        self.assertEqual([iletisim.cc, iletisim.bcc], ["cc@ornek.test", "gizli@ornek.test"])

    def test_tanitim_ve_teklif_epostasina_da_eklenir(self):
        for govde in (tanitim("ADY-0001"), teklif_postasi("TKL-0001")):
            self.ol(ORTAK)
            kod = eposta.gonder(self.b, {**govde, "cc": ["cc@ornek.test"]})["kod"]
            self.assertEqual(self.gonderim(kod).cc, "cc@ornek.test")

    def test_bozuk_adres_ve_fazla_adres_reddedilir(self):
        for bozuk in ("yok", "a@b", "a@ornek.test\nBcc: x@ornek.test", "a@ornek.test, b@ornek.test", "Ad <a@ornek.test>", "", 5):
            for alan in ("cc", "bcc"):
                self.hata(400, eposta.onizle, kisa(**{alan: [bozuk]}))
        self.hata(400, eposta.onizle, kisa(cc="cc@ornek.test"))
        self.hata(400, eposta.onizle, kisa(cc=[f"a{n}@ornek.test" for n in range(eposta_ekleri.EN_COK_ADRES + 1)]))

    def test_ayni_adres_bir_kez_yazilir(self):
        cc, bcc = eposta_ekleri.adresler({"cc": ["A@ornek.test", "a@ornek.test", "ADAY01@ornek.test"], "bcc": ["a@ornek.test", "b@ornek.test"]}, "aday01@ornek.test")
        self.assertEqual([cc, bcc], [["A@ornek.test"], ["b@ornek.test"]])

    def test_abonelikten_cikan_ya_da_aranmak_istemeyen_adres_eklenmez(self):
        self.abonelikten_cikar("cikan@ornek.test")
        frappe.db.set_value("CRM Lead", {"sp_kod": "ADY-0002"}, {"sp_arama": "aramayin", "email": "aramayin@ornek.test"})
        for adres in ("Cikan@ornek.test", "aramayin@ornek.test"):
            for alan in ("cc", "bcc"):
                hata = self.hata(400, eposta.gonder, kisa(**{alan: [adres]}))
                self.assertEqual(hata.mesaj, f"Bu adres e-posta almak istemiyor: {adres}. Adresi çıkarın.")

    def test_alici_abonelikten_ciktiysa_cc_adresine_de_gitmez(self):
        self.abonelikten_cikar("aday01@ornek.test")
        sonuc = eposta.gonder(self.b, kisa(cc=["cc@ornek.test"]))
        self.assertEqual([sonuc["durum"], sonuc["neden"]], ["hata", "Müşteri e-posta almak istemiyor."])
        frappe.set_user("Administrator")
        self.assertFalse(self.gonderim(sonuc["kod"]).kuyruk_kaydi)

    def test_ayni_anahtarla_degisen_cc_gonderilmis_sayilmaz(self):
        eposta.gonder(self.b, kisa(), "cc-1")
        red = self.hata(409, lambda b, g: eposta.gonder(b, g, "cc-1"), kisa(cc=["cc@ornek.test"]))
        self.assertEqual(red.kod, "onceki-gonderildi")


class TestEpostayaDosyaEki(KisaTesti):
    def test_kaydin_dosyasi_onizlemede_gorunur_ve_epostayla_gider(self):
        ek = self.ekle("aday", "ADY-0001", "Liste.txt", b"dosya-icerigi")
        govde = kisa(ekler=[ek["kod"]])
        self.assertEqual(
            eposta.onizle(self.b, govde)["ekler"],
            [{"ad": "Liste.txt", "tur": "text/plain", "aciklama": "Dosya 13 bayt boyutunda."}],
        )
        kayit = self.gonderim(eposta.gonder(self.b, govde)["kod"])
        self.assertEqual(json.loads(kayit.ekler), [ek["kod"]])
        ileti = email.message_from_string(frappe.db.get_value("Email Queue", kayit.kuyruk_kaydi, "message"), policy=policy.default)
        ekler = {e.get_filename(): e.get_content() for e in ileti.iter_attachments()}
        self.assertIn("dosya-icerigi", str(ekler["Liste.txt"]))
        self.assertEqual(frappe.db.get_value("Communication", kayit.iletisim_kaydi, "has_attachment"), 1)

    def test_teklif_belgesinin_yanina_dosya_eklenir(self):
        ek = self.ekle("firsat", "FRS-0001", "Kosullar.pdf")
        adlar = [e["ad"] for e in eposta.onizle(self.b, {**teklif_postasi("TKL-0001"), "ekler": [ek["kod"]]})["ekler"]]
        self.assertEqual(adlar, ["Teklif-TKL-0001.pdf", "Kosullar.pdf"])

    def test_gorulmeyen_ya_da_baska_kayda_ait_dosya_eklenemez(self):
        self.ol(SAHIP)
        gorulmeyen = self.ekle("aday", "ADY-0008")["kod"]
        baska = self.ekle("aday", "ADY-0002")["kod"]
        self.ol(ORTAK)
        for kod in (gorulmeyen, "EK-9999"):
            self.hata(404, eposta.onizle, kisa(ekler=[kod]))
            self.hata(404, eposta.gonder, kisa(ekler=[kod]))
            self.hata(404, eposta.taslak_yaz, kisa(ekler=[kod]))
        self.assertEqual(self.hata(400, eposta.onizle, kisa(ekler=[baska])).mesaj, "Yalnız bu kaydın dosyalarını ekleyebilirsiniz.")
        self.hata(400, eposta.onizle, kisa(ekler="EK-1"))

    def test_dosya_sayisi_ve_toplam_boyut_sinirlidir(self):
        kodlar = [self.ekle("aday", "ADY-0001", f"{n}.txt", b"a")["kod"] for n in range(eposta_ekleri.EN_COK_EK + 1)]
        self.assertEqual(self.hata(400, eposta.onizle, kisa(ekler=kodlar)).mesaj, "En çok 5 dosya ekleyebilirsiniz.")
        frappe.db.set_value("SP CRM Ek", kodlar[0], "boyut", eposta_ekleri.EN_BUYUK_TOPLAM)
        hata = self.hata(400, eposta.onizle, kisa(ekler=kodlar[:2]))
        self.assertEqual(hata.mesaj, "Dosyaların toplamı en çok 10 MB olabilir.")


class TestMailgunYolu(KisaTesti):
    def gonder(self, govde, once=None):
        self.ayar_yaz(gonderim_yolu="mailgun-api", api_anahtari="key-deneme-anahtari")
        kod = eposta.gonder(self.b, govde)["kod"]
        if once:
            once()
        frappe.set_user("Administrator")
        yanit = MagicMock(status_code=200)
        yanit.json.return_value = {"id": "<1@mg.ornek.test>"}
        with patch("sales_partner_core.crm.eposta.requests.post", return_value=yanit) as istek:
            eposta.mailgun_ile_gonder(kod)
        return self.gonderim(kod), istek

    def test_cc_bcc_ve_dosya_istege_eklenir(self):
        ek = self.ekle("aday", "ADY-0001", "Liste.txt", b"icerik")["kod"]
        _, istek = self.gonder(kisa(cc=["cc@ornek.test"], bcc=["gizli@ornek.test"], ekler=[ek]))
        veri = istek.call_args.kwargs["data"]
        self.assertEqual([veri["to"], veri["cc"], veri["bcc"]], ["aday01@ornek.test", "cc@ornek.test", "gizli@ornek.test"])
        self.assertEqual(istek.call_args.kwargs["files"], [("attachment", ("Liste.txt", b"icerik", "text/plain"))])

    def test_cc_adresinin_teslim_hatasi_musterinin_sonucunu_degistirmez(self):
        kayit, _ = self.gonder(kisa(cc=["cc@ornek.test"]))
        olay = {"event": "failed", "severity": "permanent", "user-variables": {"sp_gonderim": kayit.name}}
        for alici, durum in (("cc@ornek.test", "gonderildi"), ("aday01@ornek.test", "hata")):
            eposta._bildirimi_uygula({**olay, "recipient": alici}, {eposta.gonderimin_projesi(kayit)})
            self.assertEqual(self.gonderim(kayit.name).durum, durum)

    def test_alici_abonelikten_ciktiysa_istek_gitmez(self):
        self.abonelikten_cikar("aday01@ornek.test")
        kayit, istek = self.gonder(kisa(cc=["cc@ornek.test"]))
        self.assertEqual([kayit.durum, kayit.cumle], ["hata", "E-posta gönderilemedi. Müşteri e-posta almak istemiyor."])
        istek.assert_not_called()

    def test_kuyrukta_beklerken_abonelikten_cikan_cc_adresi_dusulur(self):
        _, istek = self.gonder(kisa(cc=["cc@ornek.test", "kalan@ornek.test"]), lambda: self.abonelikten_cikar("cc@ornek.test"))
        self.assertEqual(istek.call_args.kwargs["data"]["cc"], "kalan@ornek.test")

    def test_dosya_gonderimden_once_silinirse_eposta_eksik_gitmez(self):
        ek = self.ekle("aday", "ADY-0001", "Liste.txt", b"icerik")["kod"]
        kayit, istek = self.gonder(kisa(ekler=[ek]), lambda: frappe.db.delete("SP CRM Ek", {"name": ek}))
        self.assertEqual([kayit.durum, kayit.cumle], ["hata", "E-posta gönderilemedi. Ekteki dosya silinmiş."])
        istek.assert_not_called()
