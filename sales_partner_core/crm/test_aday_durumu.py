"""Adayın durum gruplarını değiştiren uçların testleri.

Kabul cümlesi: Arayan yalnız durumu seçer. Görevi, genel durumu, geçmişi ve haberi CRM yazar.
"Aramayın" diyen müşteriye tanıtım e-postası gitmez. Kaydını yalnız yönetim yeniden açar.
Her istek gerçek yönlendiriciden geçer: `sinama.cagir`. Her test yazdığını geri alır.
"""

import datetime
from unittest.mock import patch

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm import aday_durumu, depo, durum_gruplari, eposta, kayitlar, kurulum
from sales_partner_core.crm.test_crm import BUGUN, MUHASEBE, OPERASYON, ORTAK, SAHIP, CrmTesti

ADAY = "ADY-0001"
YARIN = (datetime.date.fromisoformat(BUGUN) + datetime.timedelta(days=1)).isoformat()
SEGIKA_SAHIP, SEGIKA_ORTAK = (sinama.IKINCI_PROJE_KULLANICILARI[r][0] for r in ("sahip", "ortak"))


class DurumTesti(CrmTesti):
    def istek(self, kullanici, yontem, yol, govde=None, **sorgu):
        frappe.set_user(kullanici)
        try:
            return sinama.cagir(yontem, yol, govde, sorgu=sorgu or None)[:2]
        finally:
            frappe.set_user("Administrator")

    def aday(self, kod=ADAY, kullanici=ORTAK):
        durum, govde = self.istek(kullanici, "GET", f"crm/adaylar/{kod}")
        self.assertEqual(durum, 200, govde)
        return govde

    def sec(self, grup, durum, kod=ADAY, kullanici=ORTAK, beklenen=200, surum=None, **cevaplar):
        govde = {"grup": grup, "durum": durum, "cevaplar": cevaplar, "surum": surum or self.aday(kod, SAHIP)["aday"]["surum"]}
        kod_, yanit = self.istek(kullanici, "POST", f"crm/adaylar/{kod}/durum", govde)
        self.assertEqual(kod_, beklenen, yanit)
        return yanit

    def durum_gorevleri(self, kod=ADAY):
        ad = frappe.db.get_value("CRM Lead", {"sp_kod": kod})
        return [
            (g.title, str(g.due_date)[:10], g.status)
            for g in frappe.get_all(
                "CRM Task",
                filters={"reference_docname": ad, "sp_durum_gorevi": 1},
                fields=["title", "due_date", "status"],
                order_by="creation asc, name asc",
            )
        ]


class TestKatalogUcu(DurumTesti):
    def test_projenin_listesi_doner(self):
        durum, govde = self.istek(ORTAK, "GET", "crm/durum-gruplari")
        self.assertEqual(durum, 200)
        self.assertEqual([g["ad"] for g in govde["gruplar"]], ["Arama", "E-posta", "İlgi", "Kurulum", "Abonelik"])
        self.assertEqual(sorted(govde), ["gruplar", "konular", "nedenler"])


class TestRandevuGorevi(DurumTesti):
    """Randevu görevi yalnız randevu değişince kapanır. Yapılan iş “iptal” sayılmaz."""

    def saatler(self, kod=ADAY):
        ad = frappe.db.get_value("CRM Lead", {"sp_kod": kod})
        alanlar = ["due_date", "status", "sp_durum_grubu", "sp_tamamlanma"]
        satirlar = frappe.get_all("CRM Task", filters={"reference_docname": ad, "sp_durum_gorevi": 1}, fields=alanlar, order_by="due_date asc, creation asc")
        return [(str(s.due_date)[:16], s.status, s.sp_durum_grubu) for s in satirlar], satirlar

    def test_randevudan_once_aranan_musterinin_randevusu_kalir(self):
        self.sec("tanisma", "planlandi", tarih="2026-11-20", saat="14:30")
        self.sec("arama", "tekrar-aranacak", tarih=YARIN, saat="10:00")
        self.assertEqual(self.saatler()[0], [(f"{YARIN} 10:00", "Todo", "arama"), ("2026-11-20 14:30", "Todo", "tanisma")])
        yanit = self.sec("arama", "gorusuldu")
        # Müşteri arandı. Arama görevi biter, randevu yerinde kalır.
        self.assertEqual(self.saatler()[0], [(f"{YARIN} 10:00", "Done", "arama"), ("2026-11-20 14:30", "Todo", "tanisma")])
        self.assertEqual(yanit["aday"]["tanisma"], "planlandi")

    def test_erken_yapilan_is_tamamlanmis_sayilir(self):
        self.sec("tanisma", "planlandi", tarih="2026-11-20", saat="14:30")
        self.sec("tanisma", "gelmedi")
        kayit = self.saatler()[1]
        self.assertEqual([k.status for k in kayit if str(k.due_date).endswith("14:30:00")], ["Done"])

    def test_ertelenen_ve_kapanan_randevu_iptal_sayilir(self):
        self.sec("tanisma", "planlandi", tarih="2026-11-20", saat="14:30")
        self.sec("tanisma", "planlandi", tarih="2026-11-23", saat="11:00")
        self.sec("arama", "aramayin")
        self.assertEqual([s[1] for s in self.saatler()[0]], ["Canceled", "Canceled"])
        self.assertEqual([k.sp_tamamlanma for k in self.saatler()[1]], [None, None])


class TestDurumSecimi(DurumTesti):
    def test_acilmayan_telefon_sonraki_is_gunune_gorev_acar(self):
        yanit = self.sec("arama", "acmadi")
        self.assertEqual((yanit["aday"]["adim"], yanit["aday"]["durum_adi"]), ("arama", "Açmadı"))
        self.assertEqual(self.durum_gorevleri(), [("Müşteriyi yeniden arayın.", YARIN, "Todo")])
        self.assertEqual(yanit["hareketler"][0]["cumle"], "Durumu “Açmadı” yaptınız.")

    def test_yeni_durum_onceki_durumun_gorevini_kapatir(self):
        self.sec("arama", "acmadi")
        self.sec("arama", "gorusuldu")
        self.assertEqual([g[2] for g in self.durum_gorevleri()], ["Done"])
        elle = frappe.get_all("CRM Task", filters={"sp_durum_gorevi": 0, "status": "Todo"}, limit=1)
        self.assertTrue(elle)

    def test_kapanan_kaydin_gorevi_tamamlanmis_sayilmaz(self):
        self.sec("arama", "acmadi")
        self.sec("arama", "ulasilamadi")
        self.assertEqual([g[2] for g in self.durum_gorevleri()], ["Canceled"])

    def test_kurulum_planlaninca_gorev_ve_haber_yazilir(self):
        frappe.db.delete("SP CRM Bildirim", {"kayit_kodu": ADAY})
        yanit = self.sec("tanisma", "planlandi", tarih=YARIN, saat="14:30")
        self.assertEqual(self.durum_gorevleri(), [("Kurulum görüşmesini yapın. Saat 14:30.", YARIN, "Todo")])
        # Randevunun saati görevde durur. Takvimler randevuyu o saatte gösterir.
        self.assertEqual(str(frappe.db.get_value("CRM Task", {"sp_durum_gorevi": 1, "status": "Todo"}, "due_date")), f"{YARIN} 14:30:00")
        a = yanit["aday"]
        self.assertEqual((a["arama"], a["ilgi"], a["tanisma"], a["durum"]), ("gorusuldu", "ilgileniyor", "planlandi", "uygun"))
        bildirimler = frappe.get_all("SP CRM Bildirim", filters={"kayit_kodu": ADAY}, fields=["alici", "cumle"])
        self.assertEqual({x.alici for x in bildirimler}, {SAHIP, OPERASYON})
        self.assertIn("saat 14:30 için planlandı.", bildirimler[0].cumle)

    def test_istemeyen_musterinin_nedeni_masaya_da_yazilir(self):
        self.assertEqual(self.sec("ilgi", "istemiyor", beklenen=400)["mesaj"], "Nedeni seçin.")
        yanit = self.sec("ilgi", "istemiyor", neden="baska-site")
        self.assertEqual((yanit["aday"]["adim"], yanit["aday"]["neden"], yanit["aday"]["durum"]), ("kapali", "baska-site", "kayip"))
        belge = frappe.get_doc("CRM Lead", {"sp_kod": ADAY})
        self.assertTrue(belge.lost_reason)
        self.assertEqual(belge.lost_notes, "İstemiyor")
        yanit = self.sec("arama", "aranacak")
        self.assertEqual((yanit["aday"]["adim"], yanit["aday"]["durum"]), ("arama", "yeni"))

    def test_yeni_numara_kayda_yazilir(self):
        yanit = self.sec("arama", "numara-yanlis", telefon="+905550000999")
        self.assertEqual((yanit["aday"]["arama"], yanit["aday"]["telefon"]), ("aranacak", "+905550000999"))
        self.sec("arama", "numara-yanlis", telefon="0555", beklenen=400)

    def test_gecersiz_istek_reddedilir(self):
        for grup, durum, cevap in (
            ("eposta_durumu", "gonderildi", {}), ("arama", "olmayan", {}), ("olmayan", "acmadi", {}), (None, None, {}),
            ("tanisma", "ertelendi", {}), ("arama", "tekrar-aranacak", {}), ("arama", "tekrar-aranacak", {"tarih": "2020-01-01"}),
            ("arama", "tekrar-aranacak", {"tarih": "2026-02-31"}), ("arama", "tekrar-aranacak", {"tarih": YARIN, "saat": "25:00"}),
            ("arama", "acmadi", {"neden": "fiyat"}), ("ilgi", "bilgi-istedi", {"konu": "tesvik"}),
            ("ilgi", "istemiyor", {"neden": ["fiyat"]}),
        ):  # fmt: skip
            self.sec(grup, durum, beklenen=400, **cevap)
        self.sec("arama", "acmadi", surum="eski", beklenen=409)

    def test_yetki(self):
        self.sec("arama", "acmadi", kullanici=MUHASEBE, beklenen=403)
        self.sec("arama", "acmadi", kullanici=SEGIKA_ORTAK, beklenen=404)
        self.sec("arama", "acmadi", kullanici=SEGIKA_SAHIP, beklenen=404)

    def test_masadaki_durum_degisirse_gruplar_uyar(self):
        self.sec("arama", "acmadi")
        surum = self.aday()["aday"]["surum"]
        durum, yanit = self.istek(ORTAK, "PATCH", f"crm/adaylar/{ADAY}", {"durum": "uygun", "surum": surum})
        self.assertEqual((durum, yanit["aday"]["ilgi"], yanit["aday"]["adim"]), (200, "ilgileniyor", "tanisma"))


class TestAramayin(DurumTesti):
    def test_kaydi_yalniz_yonetim_acar(self):
        self.sec("arama", "aramayin")
        self.assertEqual(self.sec("arama", "aranacak", beklenen=403)["kod"], "aramayin")
        self.assertEqual(self.sec("ilgi", "ilgileniyor", kullanici=SAHIP, beklenen=409)["kod"], "aramayin")
        surum = self.aday()["aday"]["surum"]
        self.assertEqual(self.istek(SAHIP, "PATCH", f"crm/adaylar/{ADAY}", {"durum": "yeni", "surum": surum})[0], 409)
        self.assertEqual(self.sec("arama", "aranacak", kullanici=SAHIP)["aday"]["adim"], "arama")

    def test_tanitim_epostasi_gitmez(self):
        kitle = eposta.sablon.veri(eposta.sablon.KOK_PROJE)["kitleler"][0]["kod"]
        govde = {"tur": "tanitim", "kayit_turu": "aday", "kayit_kodu": ADAY, "alanlar": {"kitle": kitle}}
        self.assertEqual(self.istek(ORTAK, "POST", "crm/eposta/onizle", govde)[0], 200)
        self.sec("arama", "aramayin")
        for yol in ("crm/eposta/onizle", "crm/eposta/gonder"):
            durum, yanit = self.istek(ORTAK, "POST", yol, govde)
            self.assertEqual((durum, yanit["kod"]), (409, "aramayin"))


    def test_ulasmayan_gonderim_yalniz_son_gonderimse_adaya_yazilir(self):
        ad = frappe.db.get_value("CRM Lead", {"sp_kod": ADAY})
        eski, yeni = (
            frappe.get_doc(
                {"doctype": "SP Eposta Gonderimi", "tur": "tanitim", "durum": "gonderildi", "belge_turu": "CRM Lead", "belge_adi": ad, "kullanici": ORTAK}
            ).insert(ignore_permissions=True, ignore_mandatory=True)
            for _ in range(2)
        )
        frappe.db.set_value("SP Eposta Gonderimi", eski.name, "creation", "2026-01-01 10:00:00", update_modified=False)
        eski.reload()
        aday_durumu.eposta_durumunu_yaz(ad, "gonderildi")
        for kayit, beklenen in ((eski, "gonderildi"), (yeni, "ulasmadi")):
            kayit.flags.ignore_mandatory = True
            eposta.durumu_yaz(kayit, "hata", "E-posta ulaşmadı.")
            self.assertEqual(self.aday()["aday"]["eposta_durumu"], beklenen)

    def test_konunun_karti_epostada_basa_gelir(self):
        proje = eposta.sablon.KOK_PROJE
        veri = eposta.sablon.veri(proje)
        kartlar = veri["kitleler"][0]["kartlar"]
        self.assertEqual(eposta.konu_kartlari(proje, {"konu": None}, veri, kartlar), kartlar)
        for konu in durum_gruplari.katalog(proje)["konular"]:
            sirali = eposta.konu_kartlari(proje, {"konu": konu["kod"]}, veri, kartlar)
            self.assertEqual(sirali[0], durum_gruplari.konu(proje, konu["kod"])["kart"])
            self.assertLessEqual(len(sirali), veri["en_cok_kart"])


class TestBirArada(DurumTesti):
    """Aynı anda gelen yazılar birbirini ezmez. Ham istek durumu değiştirmez."""

    def lead(self):
        return frappe.db.get_value("CRM Lead", {"sp_kod": ADAY})

    def test_o_an_gelen_yanit_ezilmez(self):
        ad, asil = self.lead(), kayitlar.kilitli_belge
        aday_durumu.eposta_durumunu_yaz(ad, "gonderildi")

        def araya_giren(*args, **kwargs):
            aday_durumu.eposta_durumunu_yaz(ad, "yanit-geldi")
            return asil(*args, **kwargs)

        with patch.object(kayitlar, "kilitli_belge", araya_giren):
            self.sec("arama", "gorusuldu")
        self.assertEqual(self.aday()["aday"]["eposta_durumu"], "yanit-geldi")

    def test_ham_istek_aramayin_durumunu_kaldiramaz(self):
        self.sec("arama", "aramayin")
        belge = frappe.get_doc("CRM Lead", self.lead())
        belge.sp_arama = "aranacak"
        belge.sp_ihtiyac = "Deneme"
        belge.save()
        self.assertEqual(frappe.db.get_value("CRM Lead", belge.name, ["sp_arama", "sp_ihtiyac"]), ("aramayin", "Deneme"))

    def test_eski_durum_ucu_da_gorevi_kapatir(self):
        self.sec("arama", "acmadi")
        govde = {"durum": "kayip", "surum": self.aday()["aday"]["surum"]}
        self.assertEqual(self.istek(ORTAK, "PATCH", f"crm/adaylar/{ADAY}", govde)[0], 200)
        self.assertEqual([g[2] for g in self.durum_gorevleri()], ["Canceled"])

    def test_aramayin_diyen_aday_firsata_donusmez(self):
        frappe.db.set_value("CRM Lead", self.lead(), "sp_arama", "aramayin")
        govde = {"alanlar": {"firsat_adi": "Deneme", "tutar": 1000}, "surum": self.aday()["aday"]["surum"]}
        self.assertEqual(self.istek(ORTAK, "POST", f"crm/adaylar/{ADAY}/donustur", govde)[0], 409)

    def test_bozuk_gonderim_kaydi_bildirimleri_durdurmaz(self):
        kuyruk = frappe.get_doc(
            {"doctype": "Email Queue", "sender": "a@ornek.test", "message": "x", "status": "Sent", "recipients": [{"recipient": "b@ornek.test"}]}
        ).insert(ignore_permissions=True)
        for _ in range(2):
            frappe.get_doc(
                {
                    "doctype": "SP Eposta Gonderimi", "tur": "tanitim", "durum": "kuyrukta", "belge_turu": "CRM Lead",
                    "belge_adi": self.lead(), "kullanici": ORTAK, "kuyruk_kaydi": kuyruk.name,
                }
            ).insert(ignore_permissions=True, ignore_mandatory=True)
        asil, sayac = eposta.kuyruk_durumunu_isle, []

        def ilki_bozuk(kayit):
            sayac.append(kayit.name)
            if len(sayac) == 1:
                raise frappe.TimestampMismatchError
            kayit.flags.ignore_mandatory = True
            asil(kayit)

        with patch.object(eposta, "kuyruk_durumunu_isle", ilki_bozuk):
            self.assertEqual(eposta.kuyrugu_isle(ORTAK), 1)
        self.assertEqual(len(sayac), 2)


class TestOneriler(DurumTesti):
    def oneri(self):
        return [o["kimlik"] for o in self.aday()["oneriler"]]

    def test_uc_ayri_gun_acmayan_musteri(self):
        gunler = [(datetime.date.fromisoformat(BUGUN) + datetime.timedelta(days=i)).isoformat() for i in range(3)]
        for gun in gunler[:2]:
            with patch.object(depo, "bugun", return_value=gun):
                self.sec("arama", "acmadi")
                self.sec("arama", "acmadi")
        self.assertNotIn("tanitim-epostasi", self.oneri())
        with patch.object(depo, "bugun", return_value=gunler[2]):
            self.sec("arama", "acmadi")
        self.assertIn("tanitim-epostasi", self.oneri())
        ad = frappe.db.get_value("CRM Lead", {"sp_kod": ADAY})
        aday_durumu.eposta_durumunu_yaz(ad, "gonderildi")
        self.assertIn("ulasilamadi", self.oneri())
        self.sec("arama", "gorusuldu")
        self.assertNotIn("ulasilamadi", self.oneri())


class TestEpostaDurumu(DurumTesti):
    def test_eposta_durumu_kilitli_okunur(self):
        """Kilitsiz okunsaydı aynı anda yazılan iki durumdan eskisi yenisini ezerdi."""
        ad = frappe.db.get_value("CRM Lead", {}, "name")
        with patch.object(frappe.db, "get_value", wraps=frappe.db.get_value) as oku:
            aday_durumu.eposta_durumunu_yaz(ad, "yanit-geldi", yalniz=("gonderildi",))
        self.assertTrue(oku.call_args_list[0].kwargs.get("for_update"))

    def test_yanit_ve_hata(self):
        ad = frappe.db.get_value("CRM Lead", {"sp_kod": ADAY})
        surum = self.aday()["aday"]["surum"]
        aday_durumu.eposta_durumunu_yaz(ad, "yanit-geldi", yalniz=("gonderildi",))
        self.assertEqual(self.aday()["aday"]["eposta_durumu"], "gonderilmedi")
        aday_durumu.eposta_durumunu_yaz(ad, "gonderildi")
        aday_durumu.eposta_durumunu_yaz(ad, "yanit-geldi", yalniz=("gonderildi",))
        self.assertEqual(self.aday()["aday"]["eposta_durumu"], "yanit-geldi")
        self.assertEqual(self.aday()["aday"]["surum"], surum)

    def test_eski_gonderim_goc_sirasinda_adaya_yazilir(self):
        ad = frappe.db.get_value("CRM Lead", {"sp_kod": ADAY})
        frappe.get_doc(
            {"doctype": "SP Eposta Gonderimi", "tur": "tanitim", "durum": "hata", "belge_turu": "CRM Lead", "belge_adi": ad, "kullanici": ORTAK}
        ).insert(ignore_permissions=True, ignore_mandatory=True)
        kurulum.eposta_durumlarini_yaz()
        self.assertEqual(self.aday()["aday"]["eposta_durumu"], "ulasmadi")


class TestListe(DurumTesti):
    def test_liste_pano_ozet_ve_disa_aktarma_ayni_adimi_kullanir(self):
        self.sec("ilgi", "bilgi-istedi", konu="google")
        _, liste = self.istek(ORTAK, "GET", "crm/adaylar", adim="ilgi")
        kodlar = sorted(a["kod"] for a in liste["adaylar"])
        self.assertIn(ADAY, kodlar)
        self.assertTrue(all(a["adim"] == "ilgi" for a in liste["adaylar"]))
        _, pano = self.istek(ORTAK, "GET", "crm/gruplar", liste="aday")
        self.assertEqual([g["ad"] for g in pano["gruplar"]], ["Arama", "İlgi", "Kurulum", "Abonelik", "Fırsat", "Kapalı"])
        self.assertEqual(next(g["kayit_kodlari"] for g in pano["gruplar"] if g["kod"] == "ilgi"), kodlar)
        _, alanlar = self.istek(ORTAK, "GET", "crm/liste-alanlari", liste="aday")
        tanisma = next(a for a in alanlar["alanlar"] if a["alan"] == "tanisma")
        self.assertEqual((tanisma["ad"], len(tanisma["secenekler"])), ("Kurulum", 6))
        self.assertEqual(self.istek(ORTAK, "GET", "crm/adaylar", adim="olmayan")[0], 400)

    def test_rapor_konulari_randevuya_gore_siralar(self):
        self.sec("ilgi", "bilgi-istedi", konu="google")
        self.sec("ilgi", "ilgileniyor", kod="ADY-0002", konu="komisyon-yok")
        self.sec("tanisma", "planlandi", kod="ADY-0002", tarih=YARIN, saat="10:00")
        _, rapor = self.istek(SAHIP, "GET", "crm/rapor")
        self.assertEqual(
            [(k["kod"], k["aday_sayisi"], k["randevu_sayisi"]) for k in rapor["aday_konulari"]],
            [("komisyon-yok", 1, 1), ("google", 1, 0)],
        )
