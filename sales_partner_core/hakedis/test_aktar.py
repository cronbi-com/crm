"""Eski hakediş kayıtlarının aktarımının testleri.

Kabul cümlesi: Eski `Field Commission` kayıtları ve satış ekipleri bu uygulamanın ortaklarına, ağına ve
hakediş satırlarına aktarılır. İkinci çalışmada hiçbir tutar iki kez sayılmaz. Aktarılamayan kayıt nedeniyle raporlanır.

Testler gerçek `Field Commission`, `Sales Team` ve `CRM Deal` kayıtlarıyla çalışır.
Bu tablolar `tradehub_core` kuruluysa vardır. Kurulu değilse testler atlanır.
Beklenen tutarlar eski kaydın kendi tutarıdır. Aktarım tutarı değiştirmez.
"""

from __future__ import annotations

import unittest
from unittest.mock import patch

try:
    import frappe
except ImportError as hata:
    raise unittest.SkipTest("Bu testler Frappe ister. Bench ile çalıştırın.") from hata

from sales_partner_core.crm.test_crm import LIDER, ORTAK
from sales_partner_core.hakedis import aktar
from sales_partner_core.hakedis.frappe_depo import MUSTERI, ORTAK as ORTAK_TABLOSU
from sales_partner_core.hakedis.frappe_depo import SATIR
from sales_partner_core.hakedis.test_frappe import HakedisTesti

YENI_TEMSILCI = "eski.temsilci@ornek.test"
BU_AY = "2026-11"
BUGUN = "2026-11-18"


class AktarimTesti(HakedisTesti):
    def setUp(self):
        super().setUp()
        if not frappe.db.exists("DocType", aktar.ESKI_TABLO):
            self.skipTest("tradehub_core kurulu değil. Field Commission tablosu yok.")
        frappe.set_user("Administrator")
        if not frappe.db.exists("User", YENI_TEMSILCI):
            frappe.get_doc(
                {"doctype": "User", "email": YENI_TEMSILCI, "first_name": "Eski", "last_name": "Temsilci", "send_welcome_email": 0}
            ).insert()
        self.kazanildi = frappe.get_all("CRM Deal Status", filters={"type": "Won"}, pluck="name")[0]
        self.acik = frappe.get_all("CRM Deal Status", filters={"type": "Open"}, pluck="name")[0]

    def firsat(self, sahip: str, kurum: str, durum: str | None = None):
        if not frappe.db.exists("CRM Organization", kurum):
            frappe.get_doc({"doctype": "CRM Organization", "organization_name": kurum}).insert(ignore_permissions=True)
        return frappe.get_doc(
            {"doctype": "CRM Deal", "organization": kurum, "deal_owner": sahip, "status": durum or self.acik, "deal_value": 12000}
        ).insert(ignore_permissions=True)

    def eski_kayit(self, temsilci: str, firsat=None, durum: str = "Onaylandı", **alanlar):
        """Eski hakediş kaydını ekler. Tutar: 12.000 liranın yüzde 10'u, 1.200 lira."""
        return frappe.get_doc(
            {
                "doctype": aktar.ESKI_TABLO,
                "agent": temsilci,
                "deal": firsat.name if firsat else None,
                "kind": "Satış",
                "status": durum,
                "currency": "TRY",
                "commission_type": "Yüzde",
                "base_amount": 12000,
                "commission_rate": 10,
                "period_key": "2026-09",
                **alanlar,
            }
        ).insert(ignore_permissions=True)

    def ekip(self, lider: str, *uyeler: str):
        belge = frappe.get_doc(
            {"doctype": "Sales Team", "team_name": "Aktarım Ekibi", "leader": lider, "is_active": 1, "members": [{"agent": u} for u in uyeler]}
        )
        # Ekip kaydı testin kurulumudur. Kendi kuralları bu testin konusu değildir.
        belge.flags.ignore_validate = True
        belge.insert(ignore_permissions=True)
        return belge

    def satirlar(self, kayit) -> list:
        return frappe.get_all(
            SATIR,
            filters={"kaynak_turu": aktar.ESKI_TABLO, "kaynak_adi": kayit.name},
            fields=["name", "proje", "ortak_kodu", "ay", "tarih", "musteri_kodu", "satir_turu", "hakedis"],
            order_by="name asc",
        )

    def sayilar(self) -> list[int]:
        return [frappe.db.count(t) for t in (ORTAK_TABLOSU, MUSTERI, SATIR, aktar.ESKI_TABLO)]


class TestAktarim(AktarimTesti):
    def test_deneme_calismasi_rapor_verir_ve_hicbir_sey_yazmaz(self):
        kayit = self.eski_kayit(YENI_TEMSILCI, self.firsat(YENI_TEMSILCI, "Deneme Kurumu"))
        once = self.sayilar()
        rapor = aktar.calistir(proje="istoc")
        self.assertTrue(rapor["deneme"])
        self.assertEqual(rapor["eski_kayit_sayisi"], 1)
        self.assertEqual([s["kayit"] for s in rapor["aktarilan_satirlar"]], [kayit.name])
        self.assertEqual(len(rapor["acilan_ortaklar"]), 1)
        self.assertEqual(self.sayilar(), once)
        self.assertEqual(self.satirlar(kayit), [])

    def test_onaylanan_kayit_ortak_musteri_ve_bu_ayin_satiri_olur(self):
        firsat = self.firsat(YENI_TEMSILCI, "Aktarım Kurumu")
        kayit = self.eski_kayit(YENI_TEMSILCI, firsat)
        rapor = aktar.calistir(proje="istoc", deneme=False)
        ortak = rapor["acilan_ortaklar"][0]
        self.assertEqual(ortak["kullanici"], YENI_TEMSILCI)
        self.assertRegex(ortak["kod"], r"^istoc-saha-\d{2}$")
        self.assertEqual(
            frappe.db.get_value(ORTAK_TABLOSU, ortak["kod"], ["proje", "tur", "kullanici", "ad"]),
            ("istoc", "cozum-ortagi", YENI_TEMSILCI, "Eski Temsilci"),
        )
        self.assertEqual(rapor["acilan_musteriler"], [firsat.sp_kod])
        self.assertEqual(
            frappe.db.get_value(MUSTERI, firsat.sp_kod, ["proje", "kapatan_kodu", "firsat"]), ("istoc", ortak["kod"], firsat.name)
        )
        satirlar = self.satirlar(kayit)
        self.assertEqual(len(satirlar), 1)
        s = satirlar[0]
        self.assertEqual(
            [s.name, s.proje, s.ortak_kodu, s.ay, str(s.tarih), s.musteri_kodu, s.satir_turu, s.hakedis],
            [f"HS-FC-{kayit.name}", "istoc", ortak["kod"], BU_AY, BUGUN, firsat.sp_kod, "duzeltme", 1200],
        )
        self.assertEqual(rapor["aktarilan_tutar"], 1200)
        self.assertEqual(rapor["aktarilamayanlar"], [])
        # Eski kayıt değişmez ve silinmez.
        self.assertEqual(frappe.db.get_value(aktar.ESKI_TABLO, kayit.name, ["status", "commission_amount"]), ("Onaylandı", 1200))

    def test_ikinci_calisma_hicbir_tutari_iki_kez_saymaz(self):
        self.ekip(LIDER, YENI_TEMSILCI)
        kayit = self.eski_kayit(YENI_TEMSILCI, self.firsat(YENI_TEMSILCI, "Tekrar Kurumu"))
        odenen = self.eski_kayit(YENI_TEMSILCI, self.firsat(YENI_TEMSILCI, "Tekrar Deposu"), durum="Ödendi", paid_at="2026-09-20 10:00:00")
        aktar.calistir(proje="istoc", deneme=False)
        once = self.sayilar()
        toplam = frappe.db.sql("select sum(hakedis) from `tabSP HK Hakedis Satiri`")[0][0]
        rapor = aktar.calistir(proje="istoc", deneme=False)
        self.assertEqual(self.sayilar(), once)
        self.assertEqual(frappe.db.sql("select sum(hakedis) from `tabSP HK Hakedis Satiri`")[0][0], toplam)
        self.assertEqual(sorted(rapor["onceden_aktarilanlar"]), sorted([kayit.name, odenen.name]))
        self.assertEqual(
            [rapor[a] for a in ("acilan_ortaklar", "acilan_musteriler", "aktarilan_satirlar", "baglanan_uyeler", "aktarilan_tutar")],
            [[], [], [], 0, 0],
        )

    def test_odenen_kayit_eksi_satirla_dengelenir_ve_yeniden_odenmez(self):
        kayit = self.eski_kayit(
            YENI_TEMSILCI, self.firsat(YENI_TEMSILCI, "Ödenen Kurum"), durum="Ödendi", paid_at="2026-09-20 10:00:00"
        )
        rapor = aktar.calistir(proje="istoc", deneme=False)
        satirlar = self.satirlar(kayit)
        # Örnek veride Eylül 2026 kapanmıştır. Kapanan aya satır yazılmaz. İki satır da bu aya yazılır.
        self.assertEqual(
            [(s.name, s.ay, s.hakedis) for s in satirlar],
            [(f"HS-FC-{kayit.name}", BU_AY, 1200), (f"HS-FC-{kayit.name}-OD", BU_AY, -1200)],
        )
        self.assertEqual(sum(s.hakedis for s in satirlar), 0)
        self.assertEqual(rapor["odenmis_satirlar"], [kayit.name])

    def test_odenen_kayit_ay_aciksa_odendigi_aya_yazilir(self):
        kayit = self.eski_kayit(
            YENI_TEMSILCI, self.firsat(YENI_TEMSILCI, "Açık Ay Kurumu"), durum="Ödendi", paid_at="2026-09-20 10:00:00"
        )
        with patch.object(aktar.olaylar, "ay_acik_mi", return_value=True):
            aktar.calistir(proje="istoc", deneme=False)
        self.assertEqual([(s.ay, str(s.tarih), s.hakedis) for s in self.satirlar(kayit)], [("2026-09", "2026-09-20", 1200), ("2026-09", "2026-09-20", -1200)])

    def test_aktarimdan_sonra_odenen_kayit_sonraki_calismada_eksi_satir_alir(self):
        bekleyen = self.eski_kayit(YENI_TEMSILCI, self.firsat(YENI_TEMSILCI, "Sonradan Ödenen Kurum"))
        reddedilecek = self.eski_kayit(YENI_TEMSILCI, self.firsat(YENI_TEMSILCI, "Sonradan Reddedilen Kurum"))
        aktar.calistir(proje="istoc", deneme=False)
        self.assertEqual([s.hakedis for s in self.satirlar(bekleyen)], [1200])
        # Kayıtlar eski sistemde sonradan değişir: biri ödenir, öteki reddedilir.
        frappe.db.set_value(aktar.ESKI_TABLO, bekleyen.name, {"status": "Ödendi", "paid_at": "2026-11-18 12:00:00"})
        frappe.db.set_value(aktar.ESKI_TABLO, reddedilecek.name, "status", "Reddedildi")
        rapor = aktar.calistir(proje="istoc", deneme=False)
        self.assertEqual(rapor["odenmis_satirlar"], [bekleyen.name])
        self.assertEqual(rapor["geri_alinan_satirlar"], [reddedilecek.name])
        self.assertEqual(
            [(s.name, s.hakedis) for s in self.satirlar(bekleyen)],
            [(f"HS-FC-{bekleyen.name}", 1200), (f"HS-FC-{bekleyen.name}-OD", -1200)],
        )
        self.assertEqual(
            [(s.name, s.hakedis) for s in self.satirlar(reddedilecek)],
            [(f"HS-FC-{reddedilecek.name}", 1200), (f"HS-FC-{reddedilecek.name}-RD", -1200)],
        )
        # Üçüncü çalışma yeni satır yazmaz.
        once = frappe.db.count(SATIR)
        ucuncu = aktar.calistir(proje="istoc", deneme=False)
        self.assertEqual([frappe.db.count(SATIR), ucuncu["odenmis_satirlar"], ucuncu["geri_alinan_satirlar"]], [once, [], []])

    def test_profili_olan_kullanicinin_ortagi_kendi_projesinde_acilir(self):
        frappe.get_doc({"doctype": "SP Kullanici Profili", "kullanici": YENI_TEMSILCI, "rol": "operasyon", "proje": "segika"}).insert()
        self.eski_kayit(YENI_TEMSILCI, self.firsat(YENI_TEMSILCI, "Profilli Temsilcinin Kurumu"))
        rapor = aktar.calistir(proje="istoc", deneme=False)
        kod = rapor["acilan_ortaklar"][0]["kod"]
        self.assertRegex(kod, r"^segika-saha-\d{2}$")
        self.assertEqual(frappe.db.get_value(ORTAK_TABLOSU, kod, "proje"), "segika")

    def test_ortagi_olan_temsilciye_yeni_ortak_acilmaz(self):
        kayit = self.eski_kayit(ORTAK, self.firsat(ORTAK, "Var Olan Ortağın Kurumu"))
        rapor = aktar.calistir(proje="segika", deneme=False)
        self.assertEqual(rapor["acilan_ortaklar"], [])
        # Ortağın projesi kendi projesidir. Komuttaki proje yalnız yeni ortak içindir.
        self.assertEqual([(s.ortak_kodu, s.proje) for s in self.satirlar(kayit)], [("istoc-cozum-05", "istoc")])

    def test_satis_ekibinin_lideri_uyenin_ust_ortagi_olur(self):
        self.ekip(LIDER, YENI_TEMSILCI, ORTAK)
        rapor = aktar.calistir(proje="istoc", deneme=False)
        yeni = rapor["acilan_ortaklar"][0]["kod"]
        self.assertEqual(frappe.db.get_value(ORTAK_TABLOSU, yeni, "ust_ortak_kodu"), "istoc-cozum-03")
        self.assertEqual(frappe.db.get_value(ORTAK_TABLOSU, "istoc-cozum-05", "ust_ortak_kodu"), "istoc-cozum-03")
        self.assertGreaterEqual(rapor["baglanan_uyeler"], 1)

    def test_aktarilamayan_kayit_nedeniyle_raporlanir(self):
        firsat = self.firsat(YENI_TEMSILCI, "Neden Kurumu")
        reddedilen = self.eski_kayit(YENI_TEMSILCI, firsat, durum="Reddedildi")
        dovizli = self.eski_kayit(YENI_TEMSILCI, self.firsat(YENI_TEMSILCI, "Dövizli Kurum"), currency="USD")
        firsatsiz = self.eski_kayit(YENI_TEMSILCI, None, kind="Bonus", commission_type="Sabit Ücret", commission_amount=500)
        tutarsiz = self.eski_kayit(YENI_TEMSILCI, self.firsat(YENI_TEMSILCI, "Tutarsız Kurum"), commission_rate=0)
        once = frappe.db.count(SATIR)
        rapor = aktar.calistir(proje="istoc", deneme=False)
        self.assertEqual(
            sorted((a["kayit"], a["neden_kodu"]) for a in rapor["aktarilamayanlar"]),
            sorted(
                [
                    (reddedilen.name, "reddedildi"),
                    (dovizli.name, "para-birimi"),
                    (firsatsiz.name, "firsat-yok"),
                    (tutarsiz.name, "tutar-yok"),
                ]
            ),
        )
        self.assertTrue(all(a["neden"] == aktar.NEDENLER[a["neden_kodu"]] for a in rapor["aktarilamayanlar"]))
        self.assertEqual(frappe.db.count(SATIR), once)
        # Aktarılamayan kayıt eski tabloda durur.
        for kayit in (reddedilen, dovizli, firsatsiz, tutarsiz):
            self.assertTrue(frappe.db.exists(aktar.ESKI_TABLO, kayit.name))

    def test_aktarilan_satir_ortagin_hakedis_ucunda_gorunur(self):
        kayit = self.eski_kayit(ORTAK, self.firsat(ORTAK, "Uçta Görünen Kurum"))
        aktar.calistir(proje="istoc", deneme=False)
        durum, yanit, _ = self.cagir("ortak", "GET", "hakedis", sorgu={"ay": BU_AY})
        self.assertEqual(durum, 200)
        satir = next(s for s in yanit["satirlar"] if s["id"] == f"HS-FC-{kayit.name}")
        self.assertEqual([satir["satir_turu"], satir["hakedis"], satir["musteri_adi"]], ["duzeltme", 1200, "Uçta Görünen Kurum"])
        self.assertIn(kayit.name, satir["iz"][0]["aciklama"])


class TestIkiSisteminTutarliligi(AktarimTesti):
    """Bu uygulamanın fırsat kancası çalışırken eski kanca da kayıt açarsa satış iki kez sayılmaz."""

    def plan(self) -> str:
        # Eski kanca paketi `Subscription Plan` tablosundan okur. Bu sitede paket yoktur. Test en küçük paketi açar.
        # Paket testin geri alma noktasında silinir.
        belge = frappe.get_doc(
            {
                "doctype": "Subscription Plan",
                "plan_code": "sp-aktarim-denemesi",
                "plan_name": "Aktarım denemesi",
                "currency": "TRY",
                "monthly_price": 12000,
                "field_commission_type": "Yüzde",
                "field_commission_rate": 10,
                "field_commission_mode": "Tek seferlik",
            }
        )
        belge.flags.ignore_validate = True
        belge.flags.ignore_links = True
        belge.insert(ignore_permissions=True)
        return belge.name

    def test_eski_kanca_ayni_satis_icin_kayit_acarsa_satir_iki_kez_yazilmaz(self):
        from tradehub_core.tradehub_core.utils.field_commission import generate_on_deal_won

        # Fırsat kazanılır. Bu uygulamanın kancası müşteriyi yazar.
        firsat = self.firsat(ORTAK, "Çift Kayıt Kurumu", self.kazanildi)
        self.assertTrue(frappe.db.exists(MUSTERI, firsat.sp_kod))
        # Eski kanca paketi fırsatın `custom_subscription_plan` alanından okur. Alan bu sitede açık değildir.
        # Test alanı bellekte doldurur ve eski kancayı doğrudan çağırır.
        self.assertFalse(frappe.get_meta("CRM Deal").has_field("custom_subscription_plan"))
        firsat.custom_subscription_plan = self.plan()
        # Eski kanca bu uygulama kuruluyken artık kayıt açmaz. Test, düzeltmeden önce açılmış kaydı kurar.
        kurulu_mu = "tradehub_core.tradehub_core.utils.field_commission.new_commission_app_installed"
        with patch(kurulu_mu, return_value=False, create=True):
            generate_on_deal_won(firsat)
        eski = frappe.get_all(aktar.ESKI_TABLO, filters={"deal": firsat.name}, pluck="name")
        self.assertEqual(len(eski), 1)
        once = frappe.db.count(SATIR)
        rapor = aktar.calistir(proje="istoc", deneme=False)
        self.assertEqual([(a["kayit"], a["neden_kodu"]) for a in rapor["aktarilamayanlar"]], [(eski[0], "cift-kayit")])
        self.assertEqual(frappe.db.count(SATIR), once)
        self.assertEqual(rapor["aktarilan_satirlar"], [])

    def test_cift_kayit_karari_kancalarin_calisma_sirasina_bagli_degildir(self):
        # Eski kanca bu uygulamanın kancasından önce çalışmış olsun: eski kayıt müşteriden önce yazılır.
        firsat = self.firsat(ORTAK, "Sıra Kurumu")
        eski = self.eski_kayit(ORTAK, firsat)
        frappe.db.set_value("CRM Deal", firsat.name, "status", self.kazanildi)
        frappe.get_doc("CRM Deal", firsat.name).save(ignore_permissions=True)
        self.assertTrue(frappe.db.exists(MUSTERI, firsat.sp_kod))
        self.assertGreater(
            frappe.db.get_value(MUSTERI, firsat.sp_kod, "creation"), frappe.db.get_value(aktar.ESKI_TABLO, eski.name, "creation")
        )
        rapor = aktar.calistir(proje="istoc", deneme=False)
        self.assertEqual([(a["kayit"], a["neden_kodu"]) for a in rapor["aktarilamayanlar"]], [(eski.name, "cift-kayit")])

    def test_aktarimin_actigi_musterinin_ikinci_eski_kaydi_cift_kayit_sayilmaz(self):
        firsat = self.firsat(YENI_TEMSILCI, "İki Kayıtlı Kurum")
        self.eski_kayit(YENI_TEMSILCI, firsat)
        aktar.calistir(proje="istoc", deneme=False)
        self.assertEqual(frappe.db.get_value(MUSTERI, firsat.sp_kod, "kaynak_turu"), aktar.ESKI_TABLO)
        ikinci = self.eski_kayit(YENI_TEMSILCI, firsat, kind="Pay", period_index=2)
        rapor = aktar.calistir(proje="istoc", deneme=False)
        self.assertEqual([s["kayit"] for s in rapor["aktarilan_satirlar"]], [ikinci.name])
        self.assertEqual(rapor["aktarilamayanlar"], [])

    def test_alan_acik_degilken_eski_kanca_kayit_acmaz(self):
        # Bu sitede `custom_subscription_plan` alanı yoktur. Eski kanca fırsat kazanılınca kayıt açmaz.
        once = frappe.db.count(aktar.ESKI_TABLO)
        self.firsat(ORTAK, "Tek Kayıt Kurumu", self.kazanildi)
        self.assertEqual(frappe.db.count(aktar.ESKI_TABLO), once)
