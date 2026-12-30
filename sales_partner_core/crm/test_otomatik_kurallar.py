"""Otomatik kuralların ve sabah işinin testleri.

Kabul cümlesi: CRM her sabah kuralları bir kez uygular ve yalnız ekibe haber verir.
Aynı olay ikinci kez bildirilmez. Eski kayıtlar toplu bildirim üretmez. Bir hata öteki kişileri durdurmaz.
Müşteriye hiçbir ileti gitmez.

Testler gerçek kuyruğa iş koymaz ve gerçek zamanlayıcıyı çalıştırmaz.
"""

import datetime
import json
from contextlib import contextmanager
from unittest.mock import patch

import frappe
from frappe.tests.utils import FrappeTestCase

from sales_partner_core.crm import anlik_bildirim, bildirim, bildirim_eposta, eposta_sonucu, kural_ayari, kural_kaynaklari, sabah_isi
from sales_partner_core.crm import otomatik_kurallar as ok
from sales_partner_core.crm.kural_kaynaklari import Kayit
from sales_partner_core.crm.test_crm import BUGUN, LIDER, MUHASEBE, OPERASYON, ORTAK, SAHIP
from sales_partner_core.crm.test_proje_yalitimi import GIZLI, YalitimTesti

DESTEK = "destek@ornek.test"
DUN = "2026-11-17"
CUMARTESI = "2026-11-21"
TABLO = "SP CRM Bildirim"


def kayit(**ek) -> Kayit:
    return Kayit(**{"tur": "aday", "kod": "ADY-1", "ad": "Ayşe", "gun": DUN, "iz": "ADY-1", "sorumlu": ORTAK, **ek})


def ortam(**ek) -> ok.Ortam:
    return ok.Ortam(**{"bugun": BUGUN, "baslangic": "2026-11-01", "gun": 1, **ek})


class TestKosullar(FrappeTestCase):
    """Her koşul tek başına denenir. Veritabanı gerekmez."""

    def test_sure_takvim_gunuyle_dolar(self):
        for gun, adet, beklenen in ((BUGUN, 0, True), (DUN, 1, True), (DUN, 2, False), ("2026-11-15", 3, True), ("2026-11-16", 3, False)):
            self.assertEqual(ok.suresi_doldu(kayit(gun=gun), ortam(gun=adet)), beklenen, f"{gun} {adet}")

    def test_is_gunu_hafta_sonunu_atlar(self):
        self.assertEqual(ok.is_gunu_ekle("2026-11-20", 1), "2026-11-23")
        self.assertEqual(ok.is_gunu_ekle("2026-11-21", 1), "2026-11-23")
        self.assertEqual(ok.is_gunu_ekle("2026-11-18", 3), "2026-11-23")
        cuma = kayit(gun="2026-11-20")
        self.assertFalse(ok.suresi_doldu(cuma, ortam(bugun="2026-11-22", is_gunu=True)))
        self.assertTrue(ok.suresi_doldu(cuma, ortam(bugun="2026-11-23", is_gunu=True)))

    def test_eski_olay_bildirilmez(self):
        # Süre 18 Kasım'da doldu. Kural o gün başladıysa olay yenidir, bir gün sonra başladıysa eskidir.
        self.assertTrue(ok.yeni_olay(kayit(), ortam(baslangic=BUGUN)))
        self.assertFalse(ok.yeni_olay(kayit(), ortam(baslangic="2026-11-19")))
        # Kural çok önce başlamış olsa da geriye en çok 30 gün bakılır.
        self.assertTrue(ok.yeni_olay(kayit(gun="2026-10-18"), ortam(baslangic="2025-01-01")))
        self.assertFalse(ok.yeni_olay(kayit(gun="2026-10-17"), ortam(baslangic="2025-01-01")))

    def test_okuma_siniri_hicbir_yeni_olayi_disarida_birakmaz(self):
        for adet in range(1, ok.GUN_EN_COK + 1):
            for is_gunu in (False, True):
                o = ortam(gun=adet, is_gunu=is_gunu, baslangic="2025-01-01")
                once = ok.gun_ekle(o.okuma_siniri, -1)
                self.assertFalse(ok.yeni_olay(kayit(gun=once), o), f"{adet} {is_gunu}")

    def test_kaydin_durumu(self):
        o = ortam()
        self.assertEqual([ok.kapanmamis(kayit(), o), ok.kapanmamis(kayit(kapali=True), o)], [True, False])
        self.assertEqual([ok.aranabilir(kayit(), o), ok.aranabilir(kayit(aramayin=True), o)], [True, False])
        self.assertEqual([ok.yanit_bekliyor(kayit(bekliyor=True), o), ok.yanit_bekliyor(kayit(), o)], [True, False])
        self.assertEqual([ok.acik_gorevi_yok(kayit(), o), ok.acik_gorevi_yok(kayit(acik_gorev=True), o)], [True, False])
        for ek, var in (({}, True), ({"sorumlu": None}, False), ({"sorumlu_acik": False}, False)):
            self.assertEqual([ok.sorumlusu_var(kayit(**ek), o), ok.sorumlusu_yok(kayit(**ek), o)], [var, not var])

    def test_hafta_sonu(self):
        self.assertEqual([ok.hafta_sonu_mu(g) for g in ("2026-11-20", CUMARTESI, "2026-11-22", "2026-11-23")], [False, True, True, False])


class TestKayitDefteri(FrappeTestCase):
    def test_kurallar_eksiksizdir(self):
        kodlar = [k.kod for k in ok.KURALLAR]
        self.assertEqual(
            kodlar, ["gorev-gunu", "gorev-gecikti", "aday-aranmadi", "sorumlu-yok", "teklif-karari", "talep-bekliyor", "eposta-gitmedi"]
        )
        self.assertEqual({k.kod: k.gun for k in ok.KURALLAR if k.gun}, {"gorev-gecikti": 3, "aday-aranmadi": 1, "teklif-karari": 3, "talep-bekliyor": 1})
        turler = frappe.get_meta(TABLO).get_field("tur").options.split("\n")
        for k in ok.KURALLAR:
            self.assertIn(k.olay, ("sabah", "eposta-sonucu"))
            self.assertIn(k.eylem, ("hatirlat", "bildir", "gorev-ac"))
            self.assertIn(k.alici, ("sorumlu", "yonetim", "sorumlu-ya-da-yonetim"))
            self.assertIn(k.tur, turler)
            self.assertEqual("{gun}" in k.cumle, k.gun is not None, k.kod)
            self.assertTrue(k.acik)

    def test_ortak_kosullar_her_sabah_kuralinda_vardir(self):
        for k in ok.KURALLAR:
            if k.oku:
                self.assertIn(ok.kapanmamis, k.kosullar, k.kod)
                self.assertIn(ok.yeni_olay, k.kosullar, k.kod)
            # Destek talebini müşteri kendisi açar. “Aramayın” yanıt yazmayı engellemez.
            if k.oku and k.kod != "talep-bekliyor":
                self.assertIn(ok.aranabilir, k.kosullar, k.kod)

    def test_uygulamanin_tek_zamanlanmis_isi_sabah_dokuzdadir(self):
        isler = [
            (tur, cron, yol)
            for tur, olaylar in frappe.get_hooks("scheduler_events").items()
            for cron, yollar in (olaylar.items() if isinstance(olaylar, dict) else [(None, olaylar)])
            for yol in yollar
            if "sales_partner_core" in yol
        ]
        self.assertEqual([(tur, cron, yol.rsplit(".", 1)[1]) for tur, cron, yol in isler], [("cron", sabah_isi.CRON, "sabah_isi")])
        self.assertEqual(sabah_isi.CRON, "0 9 * * *")


class TestSaat(FrappeTestCase):
    def test_istanbul_dokuzu_sitenin_saatine_cevrilir(self):
        for bolge, gun, cron in (
            ("Europe/Istanbul", BUGUN, "0 9 * * *"),
            ("UTC", BUGUN, "0 6 * * *"),
            ("Asia/Kolkata", BUGUN, "30 11 * * *"),
            ("Europe/Berlin", BUGUN, "0 7 * * *"),
            ("Europe/Berlin", "2026-07-01", "0 8 * * *"),
        ):
            self.assertEqual(sabah_isi.site_saati(bolge, gun), cron, f"{bolge} {gun}")

    def test_goc_isin_saatini_yazar(self):
        ad = frappe.db.get_value("Scheduled Job Type", {"method": ("like", "%.sabah_isi")})
        self.assertTrue(ad, "İş zamanlayıcıya kayıtlı değil. Önce migrate çalıştırın.")
        for bolge, cron in (("UTC", "0 6 * * *"), ("Europe/Istanbul", "0 9 * * *")):
            with patch.object(frappe.utils, "get_system_timezone", return_value=bolge):
                sabah_isi.saati_ayarla()
            self.assertEqual(frappe.db.get_value("Scheduled Job Type", ad, "cron_format"), cron)

    def test_frappe_saati_sitenin_saatiyle_karsilastirir(self):
        """İş saat 09.00'dan önce başlamaz. Sunucu o saatte kapalıysa iş açılınca bir kez çalışır."""
        ad = frappe.db.get_value("Scheduled Job Type", {"method": ("like", "%.sabah_isi")})
        belge = frappe.get_doc("Scheduled Job Type", ad)
        belge.cron_format, belge.last_execution = "0 9 * * *", "2026-11-17 09:01:00"
        self.assertEqual(str(belge.get_next_execution()), "2026-11-18 09:00:00")
        for simdi, calisir in (("2026-11-18 08:59:00", False), ("2026-11-18 09:02:00", True), ("2026-11-18 15:00:00", True)):
            self.assertEqual(belge.is_event_due(datetime.datetime.fromisoformat(simdi)), calisir, simdi)
        belge.last_execution = "2026-11-18 15:00:00"
        self.assertFalse(belge.is_event_due(datetime.datetime.fromisoformat("2026-11-18 15:04:00")))


class KuralTesti(YalitimTesti):
    def setUp(self):
        super().setUp()
        frappe.set_user("Administrator")
        # Sorumlusu olmayan kayıt varsayılan projeye aittir.
        frappe.conf.sp_varsayilan_proje = "istoc"
        self.sahip2, self.ortak2 = self.ikinci["sahip"], self.ikinci["ortak"]
        for proje in ("istoc", "segika"):
            kural_ayari.eksikleri_ac(proje)
        # Sitede hazır duran kayıtlar sayıları bozmasın. Test yalnız kendi kurduğu olayı bekler.
        frappe.db.sql("update `tabCRM Task` set status = 'Done'")
        frappe.db.sql("update `tabCRM Lead` set creation = '2026-01-01', lead_owner = %s where ifnull(lead_owner, '') = ''", (SAHIP,))
        frappe.db.sql("update `tabCRM Lead` set creation = '2026-01-01'")
        frappe.db.sql("update `tabHD Ticket` set is_merged = 1")
        frappe.db.sql("update `tabSP CRM Teklif` set durum = 'taslak', gonderim_tarihi = null")
        frappe.db.delete(TABLO)
        frappe.db.set_value("SP CRM Kural Ayari", {"kural": ("is", "set")}, "baslangic", "2026-11-01")
        self.sifirla()

    def tearDown(self):
        self.sifirla()
        # Hata günlüğü tablosu işlemle geri alınmaz. Testin yazdığı satır burada silinir.
        frappe.db.delete("Error Log", {"method": ("like", "Otomatik kural%")})
        frappe.conf.sp_varsayilan_proje = None
        super().tearDown()

    def sifirla(self):
        """Test işi kesinleştirmez. Bekleyen e-posta ve telefon işleri sonraki teste kalmaz."""
        bildirim_eposta._unut()
        frappe.db.after_commit.reset()

    @contextmanager
    def gun(self, gun: str):
        onceki = frappe.conf.get("sp_bugun")
        frappe.conf.sp_bugun = gun
        try:
            yield
        finally:
            frappe.conf.sp_bugun = onceki

    def calistir(self, gun: str = BUGUN, proje: str = "istoc") -> dict:
        frappe.set_user("Administrator")
        with self.gun(gun):
            return sabah_isi.proje_isi(proje)

    def bildirimler(self, *kullanicilar) -> list[tuple]:
        """`(alıcı, tür, kayıt kodu, cümle)`"""
        suzgec = {"alici": ("in", kullanicilar)} if kullanicilar else {}
        return [tuple(s) for s in frappe.get_all(TABLO, filters=suzgec, fields=["alici", "tur", "kayit_kodu", "cumle"], order_by="name", as_list=True)]

    def aday(self, kod="ADY-0001", gun=DUN, **alanlar) -> str:
        """Var olan adayı, verilen gün açılmış ve hiç aranmamış yeni aday yapar."""
        ad = frappe.db.get_value("CRM Lead", {"sp_kod": kod})
        frappe.db.set_value(
            "CRM Lead", ad, {"creation": f"{gun} 10:00:00", "status": "New", "converted": 0, "sp_arama": None, "sp_ilgi": None, "lead_owner": ORTAK, **alanlar}, update_modified=False
        )
        return ad

    def gorev(self, kod="ADY-0001", gun=BUGUN, saat="00:00", baslik="Teklifi hazırlayın.", tablo="CRM Lead", **ek):
        return frappe.get_doc(
            {
                "doctype": "CRM Task",
                "title": baslik,
                "due_date": f"{gun} {saat}:00",
                "status": "Todo",
                "reference_doctype": tablo,
                "reference_docname": frappe.db.get_value(tablo, {"sp_kod": kod}),
                "sp_hatirlatma": 1,
                **ek,
            }
        ).insert(ignore_permissions=True)

    def ayar(self, kural: str, proje="istoc", **degerler):
        frappe.db.set_value("SP CRM Kural Ayari", {"kural": kural, "proje": proje}, degerler)

    def teklif(self, kod="TKL-0001", gun="2026-11-15", **ek) -> str:
        frappe.db.set_value("SP CRM Teklif", kod, {"durum": "gonderildi", "gonderim_tarihi": gun, "takip_gorevi": None, **ek})
        firsat = frappe.db.get_value("SP CRM Teklif", kod, "firsat")
        acik = frappe.db.get_value("CRM Deal Status", {"sp_kod": "gorusme"})
        frappe.db.set_value("CRM Deal", firsat, {"deal_owner": ORTAK, "status": acik, "lead": None})
        return firsat

    def ac(self, kullanici: str, *turler, kanal="anlik"):
        from sales_partner_core.crm import bildirim_tercihi

        belge = frappe.new_doc(bildirim_tercihi.TABLO)
        proje = frappe.db.get_value("SP Kullanici Profili", {"kullanici": kullanici}, "proje")
        belge.update({"kullanici": kullanici, "proje": proje, **{f"{t.replace('-', '_')}_{kanal}": 1 for t in turler}})
        belge.insert(ignore_permissions=True)


class TestGorevKurallari(KuralTesti):
    def test_gunu_gelen_ve_gecen_gorev_sorumluya_bir_kez_hatirlatilir(self):
        self.gorev(baslik="Bugünkü iş")
        self.gorev(gun=DUN, baslik="Dünkü iş")
        self.gorev(gun="2026-11-19", baslik="Yarınki iş")
        self.assertEqual(self.calistir(), {"bildirim": 2, "gorev": 0, "hata": 0})
        self.assertEqual(
            [(s[0], s[3]) for s in self.bildirimler()], [(ORTAK, "“Bugünkü iş” görevinin günü bugün."), (ORTAK, "“Dünkü iş” görevinin günü geçti.")]
        )
        # İş aynı gün yeniden çalışırsa ve ertesi gün çalışırsa aynı görev yeniden bildirilmez.
        self.assertEqual(self.calistir()["bildirim"], 0)
        self.assertEqual([s[3] for s in self.yeni(lambda: self.calistir("2026-11-19"))], ["“Yarınki iş” görevinin günü bugün."])

    def yeni(self, is_) -> list[tuple]:
        once = self.bildirimler()
        is_()
        return [s for s in self.bildirimler() if s not in once]

    def test_hafta_sonu_yalniz_gorev_hatirlatilir(self):
        self.gorev(gun=CUMARTESI, saat="11:00", baslik="Demoyu yapın. Saat 11:00.")
        self.gorev(gun="2026-11-10", baslik="Eski iş")
        self.aday("ADY-0005", gun="2026-11-18")
        yeni = self.yeni(lambda: self.calistir(CUMARTESI))
        self.assertEqual({(s[0], s[1]) for s in yeni}, {(ORTAK, "hatirlatma")})
        self.assertEqual(len(yeni), 2)
        # Bekleyen kurallar pazartesi günü çalışır.
        pazartesi = self.yeni(lambda: self.calistir("2026-11-23"))
        self.assertEqual({(s[0], s[2]) for s in pazartesi}, {(ORTAK, "ADY-0005"), (SAHIP, "ADY-0001"), (OPERASYON, "ADY-0001")})

    def test_kapanan_kayit_aramayin_ve_silinen_gorev_atlanir(self):
        for ek in ({"sp_arama": "aramayin"}, {"status": frappe.db.get_value("CRM Lead Status", {"sp_kod": "kayip"})}):
            self.aday(gun="2026-01-01", **ek)
            self.gorev(gun="2026-11-10")
            self.assertEqual(self.calistir()["bildirim"], 0, ek)
        self.aday(gun="2026-01-01")
        frappe.delete_doc("CRM Task", self.gorev(gun="2026-11-10").name, force=True)
        self.gorev(gun="2026-11-10", status="Canceled")
        frappe.db.sql("update `tabCRM Task` set status = 'Done' where status = 'Todo'")
        self.assertEqual(self.calistir()["bildirim"], 0)

    def test_kaybedilen_firsatin_ve_aramayin_diyen_musterinin_firsat_gorevi_atlanir(self):
        firsat = self.teklif(gun="2026-01-01")
        kod = frappe.db.get_value("CRM Deal", firsat, "sp_kod")
        self.gorev(kod, gun="2026-11-10", tablo="CRM Deal")
        frappe.db.set_value("CRM Deal", firsat, "status", frappe.db.get_value("CRM Deal Status", {"sp_kod": "kaybedildi"}))
        self.assertEqual(self.calistir()["bildirim"], 0)
        frappe.db.set_value("CRM Deal", firsat, {"status": frappe.db.get_value("CRM Deal Status", {"sp_kod": "gorusme"}), "lead": self.aday(sp_arama="aramayin")})
        self.assertEqual(self.calistir()["bildirim"], 0)
        # Kazanılan fırsatın müşterisiyle iş sürer. Görevi hatırlatılır.
        frappe.db.set_value("CRM Deal", firsat, {"status": frappe.db.get_value("CRM Deal Status", {"sp_kod": "kazanildi"}), "lead": None})
        self.assertEqual({s[0] for s in self.yeni(self.calistir)}, {ORTAK, SAHIP, OPERASYON})

    def test_uc_gun_geciken_gorev_yonetime_bildirilir(self):
        self.gorev(gun="2026-11-16", baslik="İki gün gecikti")
        self.gorev(gun="2026-11-15", baslik="Üç gün gecikti")
        self.calistir()
        self.assertEqual(
            self.bildirimler(SAHIP, OPERASYON, MUHASEBE, LIDER),
            [(k, "hatirlatma", "ADY-0001", "“Üç gün gecikti” görevi 3 gündür gecikiyor. Sorumluyla konuşun.") for k in sorted((SAHIP, OPERASYON))],
        )
        # Eşiği proje değiştirir.
        self.ayar("gorev-gecikti", gun=2)
        self.assertEqual({s[3][:18] for s in self.yeni(self.calistir)}, {"“İki gün gecikti” "})

    def test_yonetici_kendi_gorevi_icin_ikinci_haber_almaz(self):
        self.aday(gun="2026-01-01", lead_owner=SAHIP)
        self.gorev(gun="2026-11-10")
        self.calistir()
        self.assertEqual([(s[0], s[3].rsplit(" ", 1)[1]) for s in self.bildirimler()], [(SAHIP, "geçti."), (OPERASYON, "konuşun.")])

    def test_kapali_kural_ne_sabah_ne_ekran_acilinca_calisir(self):
        self.gorev()
        self.ayar("gorev-gunu", acik=0)
        self.assertEqual(self.calistir()["bildirim"], 0)
        self.assertEqual(bildirim.hatirlatmalari_uret(ORTAK), (0, 0))
        self.ayar("gorev-gunu", acik=1)
        self.assertEqual(self.calistir()["bildirim"], 1)


class TestAdayKurallari(KuralTesti):
    def test_bir_is_gunu_aranmayan_yeni_aday_sorumluya_bildirilir(self):
        self.aday("ADY-0001")
        self.aday("ADY-0005", gun=BUGUN)
        self.calistir()
        ad = frappe.db.get_value("CRM Lead", {"sp_kod": "ADY-0001"}, "lead_name")
        self.assertEqual(self.bildirimler(), [(ORTAK, "hatirlatma", "ADY-0001", f"“{ad}” adlı yeni aday 1 iş günüdür aranmadı. Müşteriyi arayın.")])
        self.assertEqual(self.calistir()["bildirim"], 0)
        # Aday başkasına verilirse yeni sorumlu da haber alır.
        self.aday("ADY-0001", lead_owner=LIDER)
        self.calistir()
        self.assertEqual([s[0] for s in self.bildirimler()], [ORTAK, LIDER])

    def test_aranan_kapanan_ve_gorevli_aday_bildirilmez(self):
        kayip = frappe.db.get_value("CRM Lead Status", {"sp_kod": "kayip"})
        for ek in ({"sp_arama": "aramayin"}, {"sp_arama": "acmadi"}, {"status": kayip}, {"converted": 1}):
            self.aday(**ek)
            self.assertEqual(self.calistir()["bildirim"], 0, ek)
        self.aday()
        self.gorev(gun="2026-11-25")
        self.assertEqual(self.calistir()["bildirim"], 0)

    def test_plan_adayi_bildirim_uretmez(self):
        self.aday(lead_owner=None, sp_plan_adayi=1)
        self.assertEqual(self.calistir()["bildirim"], 0)
        self.assertEqual(self.calistir("2026-11-19")["bildirim"], 0)

    def test_sorumlusu_olmayan_aday_yonetime_bildirilir(self):
        self.aday(lead_owner=None)
        self.calistir()
        self.assertEqual({(s[0], s[1], s[2]) for s in self.bildirimler()}, {(SAHIP, "atama", "ADY-0001"), (OPERASYON, "atama", "ADY-0001")})
        self.assertTrue(self.bildirimler()[0][3].endswith("adlı adayın sorumlusu yok. Bir sorumlu seçin."))
        self.assertEqual(self.calistir()["bildirim"], 0)

    def test_kapali_hesabin_kayitlari_tek_satirdir(self):
        for kod in ("ADY-0001", "ADY-0002", "ADY-0005"):
            self.aday(kod, lead_owner=LIDER)
        frappe.db.set_value("User", LIDER, "enabled", 0)
        self.calistir()
        satirlar = self.bildirimler()
        self.assertEqual(sorted(s[0] for s in satirlar), sorted((SAHIP, OPERASYON)))
        self.assertRegex(satirlar[0][3], r"adlı kişinin hesabı kapalı\. Bu kişinin \d+ açık kaydı var\. Kayıtlara yeni sorumlu seçin\.")
        self.assertEqual(self.calistir()["bildirim"], 0)

    def test_eski_sorumlusuz_aday_ilk_kurulumda_bildirilmez(self):
        self.aday(lead_owner=None, gun="2026-10-30")
        self.assertEqual(self.calistir()["bildirim"], 0)


class TestTeklifKurali(KuralTesti):
    def gorevler(self) -> list:
        return frappe.get_all("CRM Task", filters={"status": "Todo"}, fields=["sp_kod", "title", "due_date", "reference_docname", "sp_hatirlatma"])

    def test_uc_gun_karar_gelmezse_sorumluya_arama_gorevi_acilir(self):
        firsat = self.teklif()
        self.assertEqual(self.calistir(), {"bildirim": 1, "gorev": 1, "hata": 0})
        (g,) = self.gorevler()
        self.assertEqual([g.title, str(g.due_date)[:10], g.reference_docname], ["Müşteriyi arayın. TKL-0001 numaralı teklifin kararını sorun.", BUGUN, firsat])
        self.assertEqual([(s[0], s[1]) for s in self.bildirimler()], [(ORTAK, "hatirlatma")])
        self.assertEqual(frappe.db.get_value("SP CRM Teklif", "TKL-0001", "takip_gorevi"), g.sp_kod)
        # Görev bitse de aynı teklif için ikinci görev açılmaz.
        frappe.db.sql("update `tabCRM Task` set status = 'Done'")
        self.assertEqual(self.calistir("2026-11-19"), {"bildirim": 0, "gorev": 0, "hata": 0})

    def test_ayni_gorev_aciksa_ikincisi_acilmaz(self):
        firsat = self.teklif()
        self.gorev(frappe.db.get_value("CRM Deal", firsat, "sp_kod"), gun="2026-11-30", baslik="Müşteriyi arayın.", tablo="CRM Deal")
        self.assertEqual(self.calistir()["gorev"], 0)
        self.assertEqual(len(self.gorevler()), 1)

    def test_suresi_dolmayan_kapanan_ve_karari_gelen_teklifte_gorev_acilmaz(self):
        self.teklif(gun="2026-11-16")
        self.assertEqual(self.calistir()["gorev"], 0)
        firsat = self.teklif()
        for asama in ("kazanildi", "kaybedildi"):
            frappe.db.set_value("CRM Deal", firsat, "status", frappe.db.get_value("CRM Deal Status", {"sp_kod": asama}))
            self.assertEqual(self.calistir()["gorev"], 0, asama)
        for durum in ("taslak", "kabul", "red"):
            self.teklif(durum=durum)
            self.assertEqual(self.calistir()["gorev"], 0, durum)
        self.teklif()
        frappe.db.set_value("CRM Deal", firsat, "lead", self.aday(sp_arama="aramayin"))
        self.assertEqual(self.calistir()["gorev"], 0)

    def test_gonderildigi_gun_teklif_kaydedilince_yazilir(self):
        belge = frappe.get_doc("SP CRM Teklif", "TKL-0001")
        self.assertIsNone(belge.gonderim_tarihi)
        belge.durum = "gonderildi"
        belge.save(ignore_permissions=True)
        self.assertEqual(str(belge.gonderim_tarihi), BUGUN)
        with self.gun("2026-11-25"):
            belge.durum = "kabul"
            belge.save(ignore_permissions=True)
        self.assertEqual(str(belge.gonderim_tarihi), BUGUN)

    def test_alan_eklenmeden_once_gonderilen_teklif_gorev_acmaz(self):
        self.teklif(gun=None)
        self.assertEqual(self.calistir()["gorev"], 0)
        belge = frappe.get_doc("SP CRM Teklif", "TKL-0001")
        belge.save(ignore_permissions=True)
        self.assertIsNone(belge.gonderim_tarihi)


class TestDestekKurali(KuralTesti):
    def setUp(self):
        super().setUp()
        self._simdi = frappe.conf.get("sp_simdi")
        self.talep = frappe.db.get_value("HD Ticket", {"sp_kod": "TLP-0001"})

    def talebi_kur(self, gun="2026-11-16", atanan=(ORTAK,), **ek):
        frappe.db.set_value("HD Ticket", self.talep, {"is_merged": 0, "status": "Open", "creation": f"{gun} 10:00:00", "sp_proje": "istoc", "_assign": json.dumps(list(atanan)), **ek}, update_modified=False)
        frappe.db.delete("Communication", {"reference_doctype": "HD Ticket", "reference_name": self.talep})

    def mesaj(self, yon: str, zaman: str):
        frappe.get_doc(
            {"doctype": "Communication", "communication_type": "Communication", "sent_or_received": yon, "communication_date": zaman, "content": "x", "subject": "x", "reference_doctype": "HD Ticket", "reference_name": self.talep}
        ).db_insert()

    def test_yanit_bekleyen_talep_sorumluya_bildirilir(self):
        self.talebi_kur()
        self.calistir()
        konu = frappe.db.get_value("HD Ticket", self.talep, "subject")
        self.assertEqual(self.bildirimler(), [(ORTAK, "talep", "TLP-0001", f"“{konu}” talebi 1 iş günüdür yanıt bekliyor. Müşteriye yanıt yazın.")])
        self.assertEqual(self.calistir()["bildirim"], 0)
        # Biz yanıt verince bekleyiş biter. Müşteri yeniden yazarsa yeni bir bekleyiş başlar.
        self.mesaj("Sent", "2026-11-18 10:00:00")
        self.assertEqual(self.calistir("2026-11-19")["bildirim"], 0)
        self.mesaj("Received", "2026-11-18 12:00:00")
        self.assertEqual(self.calistir("2026-11-19")["bildirim"], 1)

    def test_sorumlusuz_talep_yonetime_bildirilir(self):
        self.talebi_kur(gun=BUGUN, atanan=())
        self.calistir()
        self.assertEqual({(s[0], s[1], s[2]) for s in self.bildirimler()}, {(k, "atama", "TLP-0001") for k in (SAHIP, OPERASYON, DESTEK)})
        # Süresi dolunca yanıt bekleyen talebi de yönetim duyar.
        self.calistir("2026-11-19")
        self.assertEqual(sorted(s[1] for s in self.bildirimler(SAHIP)), ["atama", "talep"])

    def test_kapali_hesaba_atanmis_talep_yonetime_bildirilir(self):
        self.talebi_kur(gun="2026-01-01", atanan=(LIDER,))
        frappe.db.set_value("User", LIDER, "enabled", 0)
        self.calistir()
        self.assertEqual({s[0] for s in self.bildirimler() if s[2] == "TLP-0001"}, {SAHIP, OPERASYON, DESTEK})

    def test_kapanan_talep_bildirilmez(self):
        for durum in ("Resolved", "Closed"):
            self.talebi_kur(status=durum)
            self.assertEqual(self.calistir()["bildirim"], 0, durum)


class TestEpostaKurali(KuralTesti):
    def gonderim(self, onceki="kuyrukta", tur="tanitim", tablo="CRM Lead", kod="ADY-0001", **ek):
        kayit_ = frappe._dict(
            name="EPG-DENEME", durum="hata", neden="ayar", tur=tur, belge_turu=tablo, belge_adi=frappe.db.get_value(tablo, {"sp_kod": kod}),
            kullanici=SAHIP, proje="istoc", deneme=1, teklif=None, iletisim_kaydi=None, konu="Merhaba",
        )
        kayit_.update(ek)
        eposta_sonucu.yan_etkiler(kayit_, onceki)

    def test_gitmeyen_eposta_sorumluya_hemen_bildirilir(self):
        self.aday(gun="2026-01-01")
        self.gonderim()
        ad = frappe.db.get_value("CRM Lead", {"sp_kod": "ADY-0001"}, "lead_name")
        self.assertEqual(
            self.bildirimler(), [(ORTAK, "eposta-hatasi", "ADY-0001", f"“{ad}” kaydındaki e-postaya bakın. E-posta gönderilemedi. E-posta ayarları eksik.")]
        )
        # Aynı sonuç yeniden işlenirse bildirim yazılmaz. Yeniden gönderilen e-posta yine gitmezse yazılır.
        self.gonderim()
        self.gonderim(onceki="hata")
        self.assertEqual(len(self.bildirimler()), 1)
        self.gonderim(deneme=2)
        self.assertEqual(len(self.bildirimler()), 2)

    def test_sorumlu_yoksa_yazan_kisi_haber_alir(self):
        self.aday(gun="2026-01-01", lead_owner=None)
        self.gonderim()
        self.assertEqual([s[0] for s in self.bildirimler()], [SAHIP])

    def test_firsat_ve_destek_epostasi(self):
        firsat = self.teklif(gun=None)
        self.gonderim(tur="teklif", tablo="CRM Deal", kod=frappe.db.get_value("CRM Deal", firsat, "sp_kod"), neden=None)
        frappe.db.set_value("HD Ticket", {"sp_kod": "TLP-0001"}, "_assign", json.dumps([LIDER]))
        self.gonderim(tur="destek", tablo="HD Ticket", kod="TLP-0001", name="EPG-DENEME2")
        self.assertEqual([s[0] for s in self.bildirimler()], [ORTAK, LIDER])

    def test_giden_eposta_kapali_kural_aramayin_ve_ic_eposta_bildirim_yazmaz(self):
        self.aday(gun="2026-01-01")
        self.gonderim(durum="gonderildi")
        self.gonderim(tur="bildirim")
        self.ayar("eposta-gitmedi", acik=0)
        self.gonderim()
        self.ayar("eposta-gitmedi", acik=1)
        self.aday(gun="2026-01-01", sp_arama="aramayin")
        self.gonderim()
        self.assertEqual(self.bildirimler(), [])

    def test_kuralin_hatasi_gonderimin_sonucunu_bozmaz(self):
        self.aday(gun="2026-01-01")
        with patch.object(bildirim, "bildirim_yaz", side_effect=RuntimeError("deneme")):
            self.gonderim()
        self.assertEqual(self.bildirimler(), [])
        self.gonderim()
        self.assertEqual(len(self.bildirimler()), 1)


class TestSabahIsi(KuralTesti):
    def test_ilk_kurulumda_eski_kayitlar_toplu_bildirim_uretmez(self):
        frappe.db.set_value("SP CRM Kural Ayari", {"kural": ("is", "set")}, "baslangic", BUGUN)
        # Süresi kurulumdan önce dolmuş kayıtlar.
        for kod in ("ADY-0001", "ADY-0002"):
            self.aday(kod, gun="2026-11-10")
        self.aday("ADY-0005", gun="2026-11-10", lead_owner=None)
        self.teklif(gun="2026-11-10")
        for sira in range(5):
            self.gorev(gun="2026-11-10", baslik=f"Eski iş {sira}", sp_hatirlatma=0)
        self.assertEqual(self.calistir(), {"bildirim": 0, "gorev": 0, "hata": 0})
        # Süresi kurulum günü dolan kayıt bildirilir.
        self.aday("ADY-0006", gun=DUN)
        self.assertEqual(self.calistir()["bildirim"], 1)

    def test_ilk_sabah_eski_gorevler_toplu_hatirlatilmaz_yeni_gorev_hatirlatilir(self):
        frappe.db.set_value("SP CRM Kural Ayari", {"kural": ("is", "set")}, "baslangic", BUGUN)

        def eski(gun, **ek):
            """Kural başlamadan önce açılmış görev."""
            frappe.db.set_value("CRM Task", self.gorev(gun=gun, **ek).name, "creation", "2026-10-01 10:00:00", update_modified=False)

        for sira in range(5):
            eski("2026-11-10", baslik=f"Eski iş {sira}")
        eski(DUN, baslik="Dünkü eski iş")
        gunsuz = self.gorev(baslik="Günü olmayan eski iş").name
        frappe.db.set_value("CRM Task", gunsuz, {"due_date": None, "creation": "2026-10-01 10:00:00"}, update_modified=False)
        self.assertEqual(self.calistir(), {"bildirim": 0, "gorev": 0, "hata": 0})
        # Günü kuralın başladığı gün ya da sonra gelen görev hatırlatılır. Görevin ne zaman açıldığına bakılmaz.
        eski(BUGUN, baslik="Bugünkü iş")
        eski("2026-11-19", baslik="Yarınki iş")
        # Kural başladıktan sonra, günü geçmiş olarak açılan görev de hatırlatılır.
        self.gorev(gun="2026-11-10", baslik="Geç yazılan iş")
        self.calistir()
        self.assertEqual({s[3] for s in self.bildirimler(ORTAK)}, {"“Bugünkü iş” görevinin günü bugün.", "“Geç yazılan iş” görevinin günü geçti."})
        self.calistir("2026-11-19")
        self.assertIn("“Yarınki iş” görevinin günü bugün.", {s[3] for s in self.bildirimler(ORTAK)})
        # Eski görev kaybolmaz: kullanıcı bildirimlerini açınca hatırlatılır.
        with self.gun("2026-11-19"):
            self.assertEqual(bildirim.hatirlatmalari_uret(ORTAK), (7, 0))

    def test_yeni_bildirim_kuraldan_eski_gorevleri_toplu_hatirlatmaz(self):
        frappe.db.set_value("SP CRM Kural Ayari", {"kural": ("is", "set")}, "baslangic", BUGUN)
        for sira in range(3):
            gorev = self.gorev(gun="2026-11-10", baslik=f"Eski iş {sira}")
            frappe.db.set_value("CRM Task", gorev.name, "creation", "2026-10-01 10:00:00", update_modified=False)
        self.gorev(baslik="Bugünkü iş")
        with self.gun(BUGUN):
            bildirim.bildirim_yaz(ORTAK, "atama", "Yeni bir aday size atandı.", "aday", "ADY-0001")
            self.assertEqual(sorted(s[3] for s in self.bildirimler(ORTAK)), ["Yeni bir aday size atandı.", "“Bugünkü iş” görevinin günü bugün."])
            # Bildirim ekranı eskisi gibi hepsini üretir.
            self.assertEqual(bildirim.hatirlatmalari_uret(ORTAK), (3, 0))

    def test_ayari_yazilmamis_projede_yeni_bildirim_eski_gorevleri_hatirlatmaz(self):
        frappe.db.delete("SP CRM Kural Ayari")
        gorev = self.gorev(gun="2026-11-10", baslik="Eski iş")
        frappe.db.set_value("CRM Task", gorev.name, "creation", "2026-10-01 10:00:00", update_modified=False)
        with self.gun(BUGUN):
            bildirim.bildirim_yaz(ORTAK, "atama", "Yeni bir aday size atandı.", "aday", "ADY-0001")
        self.assertEqual([s[3] for s in self.bildirimler(ORTAK)], ["Yeni bir aday size atandı."])

    def test_bir_kisiye_bir_sabahta_en_cok_siniri_kadar_satir_yazilir(self):
        for kod in ("ADY-0001", "ADY-0002", "ADY-0005"):
            self.aday(kod)
        with patch.object(sabah_isi, "EN_COK_SATIR", 2), patch.object(kural_kaynaklari, "PARCA", 1):
            self.assertEqual(self.calistir()["bildirim"], 2)
            # İş aynı gün yeniden çalışırsa sınır yeniden açılmaz.
            self.assertEqual(self.calistir()["bildirim"], 0)
            # Kalan kayıt ertesi iş gününde bildirilir.
            self.assertEqual(self.calistir("2026-11-19")["bildirim"], 1)
            self.assertEqual(self.calistir("2026-11-20")["bildirim"], 0)

    def test_kayitlar_parca_parca_okunur(self):
        kodlar = ("ADY-0001", "ADY-0002", "ADY-0005")
        for kod in kodlar:
            self.aday(kod)
        with patch.object(kural_kaynaklari, "PARCA", 1):
            self.calistir()
        self.assertEqual(sorted(s[2] for s in self.bildirimler()), sorted(kodlar))

    def test_telefona_kisi_basina_tek_ozet_gider(self):
        self.ac(ORTAK, "hatirlatma")
        for sira in range(3):
            self.gorev(baslik=f"Bugün {sira}")
        for sira in range(2):
            self.gorev(gun=DUN, baslik=f"Dün {sira}")
        self.aday("ADY-0005")
        with patch.object(anlik_bildirim, "sirala") as tek, patch.object(anlik_bildirim, "ozet_sirala") as ozet:
            self.assertEqual(self.calistir()["bildirim"], 6)
        tek.assert_not_called()
        ozet.assert_called_once_with(ORTAK, "Bugün 3 göreviniz var. 2 göreviniz gecikti. 1 yeni bildiriminiz var.")
        with patch.object(anlik_bildirim, "sirala") as tek, patch.object(anlik_bildirim, "ozet_sirala") as ozet:
            self.calistir()
        tek.assert_not_called()
        ozet.assert_not_called()

    def test_tek_bildirim_kaydi_acan_bildirimdir(self):
        self.ac(ORTAK, "hatirlatma")
        self.gorev()
        with patch.object(anlik_bildirim, "sirala") as tek, patch.object(anlik_bildirim, "ozet_sirala") as ozet:
            self.calistir()
        ozet.assert_not_called()
        tek.assert_called_once_with(frappe.db.get_value(TABLO, {"alici": ORTAK}))

    def test_kapali_tercih_telefona_ve_epostaya_gitmez(self):
        self.ac(ORTAK, "talep", "atama")
        self.gorev()
        self.gorev(gun=DUN)
        with patch.object(anlik_bildirim, "sirala") as tek, patch.object(anlik_bildirim, "ozet_sirala") as ozet, patch.object(bildirim_eposta, "sirala") as posta:
            self.assertEqual(self.calistir()["bildirim"], 2)
        for kanal in (tek, ozet, posta):
            kanal.assert_not_called()

    def test_ozet_isi_yalniz_acik_hesabin_cihazlarina_gider(self):
        with patch.object(anlik_bildirim, "_cihazlarina_gonder", return_value={"gonderildi": 1}) as gonder:
            self.assertEqual(anlik_bildirim.ozet_gonder(ORTAK, "Bugün 2 göreviniz var."), {"gonderildi": 1})
            self.assertEqual(gonder.call_args.args[1]["yol"], "/bildirimler")
            frappe.db.set_value("User", ORTAK, "enabled", 0)
            self.assertEqual(anlik_bildirim.ozet_gonder(ORTAK, "x"), {})
        # Cihazı olmayan kişi için kuyruğa iş konmaz.
        with patch.object(frappe, "enqueue") as kuyruk:
            anlik_bildirim.ozet_sirala(ORTAK, "x")
        kuyruk.assert_not_called()

    def test_musteriye_hicbir_ileti_gitmez(self):
        self.aday()
        self.teklif()
        self.gorev(gun="2026-11-10")
        with patch.object(frappe, "sendmail") as posta:
            once = frappe.db.count("SP Eposta Gonderimi"), frappe.db.count("Email Queue")
            self.calistir()
            self.assertEqual((frappe.db.count("SP Eposta Gonderimi"), frappe.db.count("Email Queue")), once)
        posta.assert_not_called()

    def test_bir_kisinin_hatasi_otekileri_durdurmaz(self):
        self.gorev("ADY-0001", gun="2026-11-10")
        asil = bildirim.hatirlatmalari_uret

        def bozuk(kullanici):
            if kullanici == OPERASYON:
                raise RuntimeError("deneme")
            return asil(kullanici)

        with patch.object(bildirim, "hatirlatmalari_uret", bozuk):
            self.assertEqual(self.calistir(), {"bildirim": 2, "gorev": 0, "hata": 1})
        self.assertEqual({s[0] for s in self.bildirimler()}, {ORTAK, SAHIP})
        # Hata geçince eksik kalan kişi haberini alır. Ötekiler ikinci haber almaz.
        self.assertEqual(self.calistir()["bildirim"], 1)
        self.assertEqual({s[0] for s in self.bildirimler()}, {ORTAK, SAHIP, OPERASYON})

    def test_acilamayan_gorev_oteki_isleri_geri_almaz(self):
        self.gorev("ADY-0001", gun="2026-11-10")
        self.teklif()
        with patch.object(sabah_isi, "_gorev_ac", side_effect=RuntimeError("deneme")):
            sonuc = self.calistir()
        self.assertEqual([sonuc["gorev"], sonuc["hata"]], [0, 1])
        self.assertIn(ORTAK, {s[0] for s in self.bildirimler()})
        # Hata geçince görev açılır.
        self.assertEqual(self.calistir()["gorev"], 1)

    def test_canlida_kilitlenme_kayit_noktasini_silse_de_is_surer(self):
        with patch.object(frappe.db, "rollback") as geri:
            frappe.flags.in_test = False
            try:
                sabah_isi._geri_al()
            finally:
                frappe.flags.in_test = True
        geri.assert_called_once_with()

    def test_profili_olmayan_teknik_yonetici_satis_bildirimi_almaz(self):
        kisiler = {SAHIP: "sahip", OPERASYON: "operasyon", MUHASEBE: "muhasebe", "teknik@ornek.test": "sahip"}
        self.assertEqual(sabah_isi.yoneticiler("istoc", kisiler), [SAHIP, OPERASYON])
        self.assertEqual(sabah_isi.yoneticiler("istoc", {"teknik@ornek.test": "sahip"}), ["teknik@ornek.test"])

    def test_bir_kuralin_hatasi_oteki_kurallari_durdurmaz(self):
        self.aday()

        def bozuk(d, o):
            raise RuntimeError("deneme")
            yield

        kurallar = tuple(ok.Kural(**{**k.__dict__, "oku": bozuk}) if k.kod == "gorev-gecikti" else k for k in ok.KURALLAR)
        with patch.object(sabah_isi, "KURALLAR", kurallar):
            self.assertEqual(self.calistir(), {"bildirim": 1, "gorev": 0, "hata": 1})

    def test_bir_projenin_hatasi_oteki_projeyi_durdurmaz(self):
        def kuyruk(yol, **ek):
            if ek["proje"] == "istoc":
                raise RuntimeError("deneme")
            baslayan.append((ek["proje"], ek["queue"]))

        baslayan: list = []
        with patch.object(frappe, "enqueue", kuyruk):
            sabah_isi.sabah_isi()
        self.assertIn(("segika", "long"), baslayan)

    def test_projeler_birbirinin_kaydini_bildirmez(self):
        ad = frappe.db.get_value("CRM Lead", {"lead_owner": self.ortak2, "converted": 0})
        frappe.db.set_value("CRM Lead", ad, {"creation": f"{DUN} 10:00:00", "status": "New", "sp_arama": None}, update_modified=False)
        self.gorev(frappe.db.get_value("CRM Lead", {"lead_owner": self.ortak2, "converted": 1}, "sp_kod"), gun="2026-11-10", baslik=f"{GIZLI} iş")
        self.assertEqual(self.calistir(proje="istoc")["bildirim"], 0)
        self.aday()
        self.calistir(proje="segika")
        self.assertEqual({s[0] for s in self.bildirimler()}, {self.ortak2, self.sahip2})
        self.assertNotIn("ADY-0001", {s[2] for s in self.bildirimler()})

    def test_calisma_kaydi_gercek_sayilari_tasir(self):
        self.gorev()
        self.calistir()
        s = frappe.get_last_doc("SP CRM Kural Calismasi", {"proje": "istoc"})
        self.assertEqual([s.bildirim, s.gorev, s.hata, bool(s.bitti)], [1, 0, 0, True])

    def test_okuma_sorgulari_dizin_kullanir(self):
        for tablo, alanlar in sabah_isi.DIZINLER:
            self.assertTrue(frappe.db.has_index(f"tab{tablo}", "_".join([*alanlar, "index"])), f"{tablo} {alanlar}")
