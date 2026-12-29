"""Hızlı kaydın testleri.

Kabul cümlesi: Sahadaki satış temsilcisi numarayı, adı, notları ve randevuyu telefondan sırayla gönderir.
İnternet kesilir ve telefon aynı isteği yeniden gönderirse ikinci kayıt açılmaz.
"""

from unittest.mock import patch

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm import hizli_kayit, istek_tekrari, randevu
from sales_partner_core.crm.test_crm import MUHASEBE, ORTAK, SAHIP
from sales_partner_core.crm.test_randevu import ADAY, OTEKI_ADAY, YARIN, RandevuTesti

SEGIKA_ORTAK = sinama.IKINCI_PROJE_KULLANICILARI["ortak"][0]
ANAHTAR = "0b1c2d3e-1111-4222-8333-444455556666"
YENI = {"ad": "Deniz Örnek", "telefon": "+90 555 010 20 30", "kaynak": "fuar", "kurum_adi": "Örnek Kırtasiye"}


class HizliKayitTesti(RandevuTesti):
    def gonder(self, yol, govde=None, kullanici=ORTAK, anahtar=ANAHTAR, beklenen=201, yontem="POST", **girdiler):
        basliklar = {"Idempotency-Key": anahtar} if anahtar else {}
        durum, yanit, _ = self.istek(kullanici, yontem, yol, govde=govde, basliklar=basliklar, **girdiler)
        self.assertEqual(durum, beklenen, yanit)
        return yanit

    def aday(self, kod=ADAY):
        return self.istek(SAHIP, "GET", f"crm/adaylar/{kod}")[1]

    def randevu_ver(self, tur="ziyaret", saat="14:30", kod=ADAY, tarih=YARIN, **ek):
        return self.gonder(f"crm/adaylar/{kod}/randevu", {"tur": tur, "tarih": tarih, "saat": saat}, **ek)

    def isler(self, kod=ADAY, **suzgec):
        ad = frappe.db.get_value("CRM Lead", {"sp_kod": kod})
        return frappe.get_all(
            "CRM Task",
            filters={"reference_docname": ad, "sp_randevu_turu": ("is", "set"), **suzgec},
            fields=["title", "due_date", "status", "sp_randevu_turu"],
            order_by="creation",
        )


class TestSecenekler(HizliKayitTesti):
    def oku(self, kullanici=ORTAK):
        return self.gonder("crm/hizli-kayit", yontem="GET", kullanici=kullanici, beklenen=200)

    def test_hazir_not_ve_randevu_turu_urune_gore_gelir(self):
        yanit = self.oku()
        self.assertEqual(yanit["bugun"], "2026-11-18")
        self.assertEqual([t["kod"] for t in yanit["randevu_turleri"]], ["arama", "ziyaret", "tanisma"])
        self.assertEqual(yanit["randevu_turleri"][2]["ad"], "Kurulum")
        metinler = [n["metin"] for n in yanit["hazir_notlar"]]
        self.assertIn("Fiyat sordu.", metinler)
        self.assertIn("Kurulum istiyor.", metinler)
        self.assertNotIn("Demo istiyor.", metinler)
        segika = self.oku(SEGIKA_ORTAK)
        self.assertEqual(segika["randevu_turleri"][2]["ad"], "Demo")
        self.assertIn("Demo istiyor.", [n["metin"] for n in segika["hazir_notlar"]])

    def test_kaynak_son_secilendir(self):
        self.gonder("crm/adaylar", {"alanlar": {**YENI, "kaynak": "tavsiye"}})
        self.assertEqual(self.oku()["kaynak"], "tavsiye")
        # Hiç aday açmamış kişinin hazır kaynağı vardır. Başkasının seçimi gelmez.
        frappe.db.delete("CRM Lead", {"owner": SEGIKA_ORTAK})
        self.assertEqual(self.oku(SEGIKA_ORTAK)["kaynak"], hizli_kayit.HAZIR_KAYNAK)

    def test_yonetimde_satis_temsilcisi_son_secilendir_ortakta_yoktur(self):
        self.assertIsNone(self.oku()["sahip_kodu"])
        frappe.db.delete("CRM Lead", {"owner": SAHIP})
        self.assertIsNone(self.oku(SAHIP)["sahip_kodu"])
        kod = self.aday()["aday"]["sahip_kodu"]
        self.gonder("crm/adaylar", {"alanlar": {**YENI, "sahip_kodu": kod}}, SAHIP)
        self.assertEqual(self.oku(SAHIP)["sahip_kodu"], kod)

    def test_oturumsuz_401(self):
        self.assertEqual(self.istek("Guest", "GET", "crm/hizli-kayit")[0], 401)


class TestTekrar(HizliKayitTesti):
    def test_ayni_istek_ikinci_adayi_acmaz(self):
        once = frappe.db.count("CRM Lead")
        ilk = self.gonder("crm/adaylar", {"alanlar": YENI})
        self.assertEqual(self.gonder("crm/adaylar", {"alanlar": YENI})["aday"]["kod"], ilk["aday"]["kod"])
        self.assertEqual(frappe.db.count("CRM Lead"), once + 1)
        # Yeni anahtar yeni istektir. O zaman benzer kayıt kuralı çalışır.
        self.assertEqual(self.gonder("crm/adaylar", {"alanlar": YENI}, anahtar=ANAHTAR[:-1] + "7", beklenen=409)["kod"], "mukerrer")

    def test_ayni_istek_ikinci_notu_yazmaz(self):
        govde = {"kayit_turu": "aday", "kayit_kodu": ADAY, "metin": "Fiyat sordu."}
        ilk = self.gonder("crm/notlar", govde)
        self.assertEqual(self.gonder("crm/notlar", govde), ilk)
        ikinci = self.gonder("crm/notlar", govde, anahtar=ANAHTAR[:-1] + "7")
        self.assertNotEqual(ikinci["kod"], ilk["kod"])

    def test_ayni_istek_ikinci_dosyayi_eklemez(self):
        form = lambda: {"kayit_turu": "aday", "kayit_kodu": ADAY, "dosya": ("kartvizit.txt", b"ornek")}  # noqa: E731
        ilk = self.gonder("crm/ekler", form=form())
        self.assertEqual(self.gonder("crm/ekler", form=form())["kod"], ilk["kod"])

    def test_anahtar_kisiye_ve_isleme_ozeldir(self):
        govde = {"kayit_turu": "aday", "kayit_kodu": ADAY, "metin": "Broşür verdim."}
        ilk = self.gonder("crm/notlar", govde)
        self.assertNotEqual(self.gonder("crm/notlar", govde, kullanici=SAHIP)["kod"], ilk["kod"])
        self.assertIn("aday", self.gonder("crm/adaylar", {"alanlar": YENI}))
        self.gonder("crm/notlar", govde, kullanici=SEGIKA_ORTAK, beklenen=404)
        self.gonder("crm/notlar", govde, kullanici=MUHASEBE, beklenen=403)

    def test_basarisiz_istek_anahtari_harcamaz(self):
        self.gonder("crm/adaylar", {"alanlar": {**YENI, "ad": ""}}, beklenen=400)
        self.assertEqual(self.gonder("crm/adaylar", {"alanlar": YENI})["aday"]["ad"], "Deniz Örnek")

    def test_bicimi_bozuk_anahtar_400_anahtarsiz_istek_eskisi_gibi(self):
        govde = {"kayit_turu": "aday", "kayit_kodu": ADAY, "metin": "Fiyat sordu."}
        self.assertEqual(self.gonder("crm/notlar", govde, anahtar="kısa", beklenen=400)["kod"], "anahtar-gecersiz")
        ilk = self.gonder("crm/notlar", govde, anahtar=None)
        self.assertNotEqual(self.gonder("crm/notlar", govde, anahtar=None)["kod"], ilk["kod"])

    def test_ayni_anda_gelen_istek_ilkinin_sonucunu_alir(self):
        govde = {"kayit_turu": "aday", "kayit_kodu": ADAY, "metin": "Fiyat sordu."}
        ilk = self.gonder("crm/notlar", govde)
        gercek, sira = istek_tekrari.onceki, []

        def ilk_bakista_yok(*girdiler):
            sira.append(1)
            return None if len(sira) == 1 else gercek(*girdiler)

        # İkinci istek geldiğinde birincisi daha kesinleşmemiştir. Satırı veritabanı reddeder.
        with patch.object(istek_tekrari, "onceki", ilk_bakista_yok):
            self.assertEqual(self.gonder("crm/notlar", govde)["kod"], ilk["kod"])


class TestKartvizit(HizliKayitTesti):
    def test_unvan_ve_sehir_saklanir_ve_duzenlenir(self):
        yanit = self.gonder("crm/adaylar", {"alanlar": {**YENI, "unvan": "Satın Alma Müdürü", "sehir": "Bursa"}})
        kod = yanit["aday"]["kod"]
        self.assertEqual((yanit["aday"]["unvan"], yanit["aday"]["sehir"]), ("Satın Alma Müdürü", "Bursa"))
        self.assertEqual(yanit["form_degerleri"]["sehir"], "Bursa")
        alanlar = {**YENI, "sehir": "İzmir"}
        yeni = self.gonder(f"crm/adaylar/{kod}", {"alanlar": alanlar, "surum": yanit["aday"]["surum"]}, yontem="PATCH", beklenen=200)
        self.assertEqual((yeni["aday"]["unvan"], yeni["aday"]["sehir"]), (None, "İzmir"))

    def test_kisa_adayda_iki_alan_bostur(self):
        aday = self.gonder("crm/adaylar", {"alanlar": YENI})["aday"]
        self.assertEqual((aday["unvan"], aday["sehir"]), (None, None))


class TestNotuGeriAl(HizliKayitTesti):
    def yaz(self, kullanici=ORTAK):
        return self.gonder("crm/notlar", {"kayit_turu": "aday", "kayit_kodu": ADAY, "metin": "Yanlış not."}, kullanici)["kod"]

    def sil(self, kod, kullanici=ORTAK, beklenen=200):
        return self.gonder(f"crm/notlar/{kod}", kullanici=kullanici, beklenen=beklenen, yontem="DELETE", anahtar=None)

    def test_kisi_kendi_notunu_geri_alir(self):
        kod = self.yaz()
        self.sil(kod)
        self.assertNotIn(kod, [n["kod"] for n in self.aday()["notlar"]])
        self.sil(kod, beklenen=404)

    def test_baskasinin_notu_silinmez_dunku_kendi_notu_silinir(self):
        kod = self.yaz(SAHIP)
        self.assertEqual(self.sil(kod, beklenen=403)["mesaj"], "Bu yazıyı siz yazmadınız. Yalnız kendi yazdığınızı değiştirebilirsiniz.")
        self.sil(kod, SEGIKA_ORTAK, 404)
        self.sil(kod, MUHASEBE, 403)
        kod = self.yaz()
        frappe.db.set_value("FCRM Note", {"sp_kod": kod}, "creation", "2026-11-17 10:00:00", update_modified=False)
        self.sil(kod)
        self.assertNotIn(kod, [n["kod"] for n in self.aday()["notlar"]])


class TestRandevu(HizliKayitTesti):
    def test_ziyaret_saatli_is_acar_ve_durumu_degistirmez(self):
        once = self.aday()["aday"]
        yanit = self.randevu_ver()
        self.assertEqual(yanit, {"aday_kodu": ADAY, "tur": "ziyaret", "tarih": YARIN, "saat": "14:30"})
        is_ = self.isler()[0]
        self.assertEqual((is_.title, str(is_.due_date), is_.status), ("Müşteriyi ziyaret edin. Saat 14:30.", f"{YARIN} 14:30:00", "Todo"))
        sonra = self.aday()
        self.assertEqual((sonra["aday"]["arama"], sonra["aday"]["tanisma"]), (once["arama"], once["tanisma"]))
        self.assertIn("19 Kasım 2026 Perşembe günü saat 14:30 için ziyaret planladı.", str(sonra["hareketler"]))

    def test_arama_ve_kurulum_durumu_da_yazar(self):
        self.randevu_ver("arama", "10:00")
        self.assertEqual(self.aday()["aday"]["arama"], "tekrar-aranacak")
        self.randevu_ver("tanisma", "11:00", anahtar=ANAHTAR[:-1] + "7")
        self.assertEqual(self.aday()["aday"]["tanisma"], "planlandi")
        self.assertEqual([i.sp_randevu_turu for i in self.isler()], ["arama", "tanisma"])

    def test_ayni_istek_ikinci_randevuyu_vermez_ve_dolu_demez(self):
        for tur in ("arama", "ziyaret", "tanisma"):
            anahtar = f"{ANAHTAR}-{tur}"
            saat = {"arama": "10:00", "ziyaret": "11:00", "tanisma": "12:00"}[tur]
            self.assertEqual(self.randevu_ver(tur, saat, anahtar=anahtar), self.randevu_ver(tur, saat, anahtar=anahtar))
            self.assertEqual(len(self.isler(sp_randevu_turu=tur)), 1)

    def test_dolan_saat_409_ve_ayni_anahtarla_baska_saat_secilir(self):
        self.randevu_ver(kod=OTEKI_ADAY, anahtar=ANAHTAR + "-iki")
        for tur in ("arama", "ziyaret", "tanisma"):
            self.assertEqual(self.randevu_ver(tur, beklenen=409)["kod"], "saat-dolu")
        self.randevu_ver(saat="15:00")
        saatler = self.gonder(f"crm/adaylar/{ADAY}/bos-saatler", yontem="GET", sorgu={"tarih": YARIN}, beklenen=200)["saatler"]
        self.assertNotIn("14:30", saatler)

    def test_takvim_kilidi_beklerken_istek_gecici_hata_alir(self):
        gercek = frappe.db.sql

        def mesgul(sorgu, *a, **k):
            return ((0,),) if "get_lock" in str(sorgu) else gercek(sorgu, *a, **k)

        with patch.object(frappe.db, "sql", mesgul):
            self.assertEqual(self.randevu_ver(beklenen=503)["kod"], "takvim-mesgul")
        self.assertEqual(self.isler(), [])

    def test_kilit_beklenirken_sorumlu_degisirse_yeni_sorumlunun_takvimi_kilitlenir(self):
        gercek, kilitler = randevu.temsilciyi_kilitle, []

        def once_devredilir(kullanici):
            gercek(kullanici)
            kilitler.append(kullanici)
            frappe.db.set_value("CRM Lead", {"sp_kod": ADAY}, "lead_owner", SAHIP)

        with patch.object(randevu, "temsilciyi_kilitle", once_devredilir):
            self.randevu_ver(kullanici=SAHIP)
        self.assertEqual(kilitler, [ORTAK, SAHIP])
        self.assertEqual(len(self.isler()), 1)

    def test_yeni_ziyaret_eskisinin_yerine_gecer_kapanan_kayitta_iptal_olur(self):
        self.randevu_ver()
        self.randevu_ver(saat="16:00", anahtar=ANAHTAR + "-iki")
        self.assertEqual([i.status for i in self.isler()], ["Canceled", "Todo"])
        self.durum("arama", "ulasilamadi")
        self.assertEqual([i.status for i in self.isler()], ["Canceled", "Canceled"])

    def test_aramayin_diyen_musteriye_randevu_verilmez(self):
        self.durum("arama", "aramayin")
        for tur in ("arama", "ziyaret", "tanisma"):
            self.assertEqual(self.randevu_ver(tur, kullanici=SAHIP, beklenen=409)["kod"], "aramayin")

    def test_hatali_girdi_yetki_ve_proje(self):
        self.assertEqual(self.randevu_ver("olmayan", beklenen=400)["mesaj"], "Ne yapacağınızı seçin.")
        self.assertEqual(self.randevu_ver(tarih="2026-02-31", beklenen=400)["mesaj"], "Günü seçin.")
        self.assertEqual(self.randevu_ver(saat="25:00", beklenen=400)["mesaj"], "Saati seçin.")
        self.assertEqual(self.randevu_ver(tarih="2026-11-17", beklenen=400)["mesaj"], "Bu saat geçti. Daha sonraki bir saati seçin.")
        self.randevu_ver(kullanici=MUHASEBE, beklenen=403)
        self.randevu_ver(kullanici=SEGIKA_ORTAK, beklenen=404)
        self.assertEqual(self.istek("Guest", "POST", f"crm/adaylar/{ADAY}/randevu", govde={})[0], 401)

    def test_erpnext_kuruluysa_her_tur_appointment_acar(self):
        from sales_partner_core.crm import erpnext_randevu

        yazilan = []
        with (
            patch.object(erpnext_randevu, "kurulu", return_value=True),
            patch.object(erpnext_randevu, "_kaydi_yaz", side_effect=lambda gorev: yazilan.append(gorev.sp_randevu_turu)),
        ):
            for sira, tur in enumerate(("arama", "ziyaret", "tanisma")):
                self.randevu_ver(tur, f"1{sira}:00", anahtar=f"{ANAHTAR}-{tur}")
        self.assertEqual(sorted(set(yazilan)), ["arama", "tanisma", "ziyaret"])

    def test_musterinin_baglantisi_ziyaret_saatini_dolu_sayar(self):
        self.randevu_ver(kod=OTEKI_ADAY)
        self.assertNotIn("14:30", randevu.bos_saatler(ORTAK, "yok").get(YARIN, []))
