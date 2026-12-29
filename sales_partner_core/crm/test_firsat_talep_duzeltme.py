"""Fırsatın ve destek talebinin bilgilerini düzeltme testleri.

Kabul cümlesi: Fırsatın adı, kurumu ve kişisi, talebin kategorisi ve bağları sonradan değişir.
Müşterinin yazdığı konu ve mesaj değişmez. Kullanıcı görmediği kaydı bağlayamaz ve görmediği bağı bozamaz.
"""

import frappe

from sales_partner_core.crm.test_crm import MUHASEBE, OPERASYON, ORTAK, SAHIP
from sales_partner_core.crm.test_silme import DESTEK, SilmeTesti

FIRSAT = "FRS-0002"
TALEP = "TLP-0002"


class DuzeltmeTesti(SilmeTesti):
    def form(self, tur: str, kod: str, kullanici: str = SAHIP) -> dict:
        """Ekranın düzenleme formunun ilk değerleri."""
        yanit = self.al(kullanici, f"crm/{tur}/{kod}")
        return yanit["form_degerleri"] if tur == "destek/talepler" else yanit["firsat"]["form_degerleri"]

    def duzelt(self, tur: str, kod: str, degisen: dict, kullanici: str = SAHIP, surum: str | None = None, **ek) -> tuple:
        """Ekran gibi yazar: form bütün alanlarıyla gider, boş alanın anahtarı gitmez. Kaldırılan tür açıkça `null` gider."""
        durum, yanit = self.istek(kullanici, "GET", f"crm/{tur}/{kod}")
        ilk = self.form(tur, kod, kullanici) if durum == 200 else {}
        surum = surum or self.surum(tur, kod)
        alanlar = {ad: deger for ad, deger in {**ilk, **degisen}.items() if deger is not None or (ad == "tur" and ad in degisen)}
        return self.istek(kullanici, "PATCH", f"crm/{tur}/{kod}", {"alanlar": alanlar, "surum": surum, **ek})

    def denetim(self, kod: str) -> str:
        satirlar = frappe.get_all(
            "SP CRM Denetim", filters={"kayit_kodu": kod}, pluck="cumle", order_by="creation desc, name desc", limit=5
        )
        return " ".join(satirlar)

    def ad(self, tablo: str, kod: str) -> str:
        return frappe.db.get_value(tablo, {"sp_kod": kod}, "name")


class TestFirsat(DuzeltmeTesti):
    def firsat(self, alanlar: dict, kod: str = FIRSAT, kullanici: str = SAHIP, **ek) -> dict:
        durum, yanit = self.duzelt("firsatlar", kod, {"tutar": 42000, **alanlar}, kullanici, **ek)
        self.assertEqual(durum, 200, yanit)
        return yanit["firsat"]

    def kisiler(self, kod: str = FIRSAT) -> list:
        return frappe.get_all(
            "CRM Contacts",
            filters={"parent": self.ad("CRM Deal", kod)},
            fields=["contact", "is_primary"],
            order_by="is_primary desc, idx asc",
        )

    def test_form_olusturma_formunun_alanlarini_tasir(self):
        yeni, eski = (self.al(ORTAK, f"crm/sema/{form}")["sema"] for form in ("firsat", "firsat-duzenle"))
        for alan in ("ad", "kurum_kodu", "kisi_kodu", "tutar", "beklenen_kapanis", "ihtiyac"):
            self.assertEqual(yeni["properties"][alan], eski["properties"][alan], alan)
        self.assertNotIn("sahip_kodu", eski["properties"])
        self.assertIn("ad", eski["required"])

    def test_ad_kurum_ve_kisi_degisir_ve_denetime_yazilir(self):
        for kullanici in (ORTAK, SAHIP, OPERASYON):
            with self.subTest(kullanici):
                frappe.db.savepoint("deneme")
                f = self.firsat({"ad": "Yeni ad", "kurum_kodu": "KRM-0003", "kisi_kodu": "KSI-0003"}, kullanici=kullanici)
                self.assertEqual([f["ad"], f["kurum_kodu"], f["kisi_kodu"], f["tutar"]], ["Yeni ad", "KRM-0003", "KSI-0003", 42000])
                self.assertEqual([s.contact for s in self.kisiler()], [self.ad("Contact", "KSI-0003")])
                cumle = self.denetim(FIRSAT)
                for parca in ("“Yeni ad”", f["kurum_adi"], f["kisi_adi"]):
                    self.assertIn(parca, cumle)
                frappe.db.rollback(save_point="deneme")

    def test_form_degerleri_aynen_gelince_bilgi_degismez(self):
        once = self.ayrinti("firsatlar", FIRSAT)
        self.assertLessEqual({"ad", "kurum_kodu", "kisi_kodu", "tutar"}, set(self.form("firsatlar", FIRSAT)))
        self.assertEqual({**self.firsat({}), "surum": None}, {**once, "surum": None})

    def test_bos_alanlar(self):
        self.assertIsNone(self.firsat({"kisi_kodu": None})["kisi_kodu"])
        for alan in ("ad", "kurum_kodu"):
            # Adı hiç göndermeyen istek eski ekrandandır. Boş ad ise hatadır.
            durum, yanit = self.duzelt("firsatlar", FIRSAT, {alan: "" if alan == "ad" else None})
            self.assertEqual([durum, yanit["kod"]], [400, "alan-gecersiz"], alan)

    def test_eski_ekran_adi_kurumu_ve_kisiyi_degistirmez(self):
        once = self.ayrinti("firsatlar", FIRSAT)
        durum, yanit = self.istek(SAHIP, "PATCH", f"crm/firsatlar/{FIRSAT}", {"alanlar": {"tutar": 7}, "surum": once["surum"]})
        self.assertEqual(durum, 200, yanit)
        for alan in ("ad", "kurum_kodu", "kisi_kodu"):
            self.assertEqual(yanit["firsat"][alan], once[alan])
        self.assertEqual(yanit["firsat"]["tutar"], 7)

    def test_oteki_kisiler_kalir(self):
        durum, yanit = self.istek(
            SAHIP, "POST", "crm/kayit-kisileri", {"kayit_turu": "firsat", "kayit_kodu": FIRSAT, "alanlar": {"ad": "İkinci Kişi", "telefon": "+90 555 000 08 08"}}
        )
        self.assertIn(durum, (200, 201), yanit)
        ilk, ikinci = (s.contact for s in self.kisiler())
        ikinci_kod = frappe.db.get_value("Contact", ikinci, "sp_kod")
        # Kayıttaki öteki kişi seçilirse iki kişi de kalır.
        self.assertEqual(self.firsat({"kisi_kodu": ikinci_kod})["kisi_kodu"], ikinci_kod)
        self.assertEqual({s.contact for s in self.kisiler()}, {ilk, ikinci})
        self.assertEqual(sum(s.is_primary for s in self.kisiler()), 1)
        # Yeni kişi yalnız görüşülen kişinin yerine geçer.
        self.firsat({"kisi_kodu": "KSI-0003"})
        self.assertEqual({s.contact for s in self.kisiler()}, {ilk, self.ad("Contact", "KSI-0003")})
        # Görüşülen kişi kaldırılınca sıradaki kişi görüşülen kişi olur. Denetim onun adını yazar.
        f = self.firsat({"kisi_kodu": None})
        self.assertEqual([s.contact for s in self.kisiler()], [ilk])
        self.assertIn(f["kisi_adi"], self.denetim(FIRSAT).split("adlı fırsatın bilgilerini değiştirdi.")[1])

    def test_gorulmeyen_kayit_baglanmaz(self):
        once = self.ayrinti("firsatlar", FIRSAT)
        for kullanici, alanlar in (
            (ORTAK, {"kurum_kodu": "KRM-0007"}),
            (ORTAK, {"kisi_kodu": "KSI-0008"}),
            (SAHIP, {"kurum_kodu": "KRM-5001"}),
            (SAHIP, {"kisi_kodu": "KSI-5001"}),
        ):
            durum, yanit = self.duzelt("firsatlar", FIRSAT, {"tutar": 1, **alanlar}, kullanici)
            self.assertEqual([durum, yanit["kod"]], [400, "alan-gecersiz"], alanlar)
        self.assertEqual(self.ayrinti("firsatlar", FIRSAT), once)

    def test_gorulmeyen_bag_bozulmaz(self):
        for tablo, kod in (("CRM Organization", "KRM-0002"), ("Contact", "KSI-0002")):
            frappe.db.set_value(tablo, {"sp_kod": kod}, "sp_sahip", "zeynep.dogan.istoc@localhost.test", update_modified=False)
        self.assertEqual({"kurum_kodu", "kisi_kodu"} & set(self.form("firsatlar", FIRSAT, ORTAK)), set())
        self.firsat({"ad": "Yeni ad"}, kullanici=ORTAK)
        self.assertEqual(frappe.db.get_value("CRM Deal", {"sp_kod": FIRSAT}, "organization"), self.ad("CRM Organization", "KRM-0002"))
        self.assertEqual(self.kisiler()[0].contact, self.ad("Contact", "KSI-0002"))
        for alanlar in ({"kurum_kodu": "KRM-0003"}, {"kisi_kodu": "KSI-0003"}):
            durum, yanit = self.duzelt("firsatlar", FIRSAT, {"tutar": 1, **alanlar}, ORTAK)
            self.assertEqual([durum, yanit["kod"]], [409, "bag-gorunmuyor"])

    def test_eski_surum_ve_roller(self):
        surum = self.surum("firsatlar", FIRSAT)
        self.firsat({"ad": "İlk değişiklik"})
        durum, yanit = self.duzelt("firsatlar", FIRSAT, {"tutar": 1, "ad": "Eski"}, surum=surum)
        self.assertEqual([durum, yanit["kod"]], [409, "surum-eski"])
        for kullanici, beklenen in ((MUHASEBE, 403), (DESTEK, 403), (self.sahip2, 404)):
            self.assertEqual(self.duzelt("firsatlar", FIRSAT, {"tutar": 1, "ad": "Olmaz"}, kullanici)[0], beklenen, kullanici)
        self.assertEqual(self.ayrinti("firsatlar", FIRSAT)["ad"], "İlk değişiklik")

    def test_kazanilan_firsatin_kurumu_degismez_tutari_hakedisi_degistirmez(self):
        durum, yanit = self.istek(
            SAHIP, "PATCH", f"crm/firsatlar/{FIRSAT}", {"asama": "kazanildi", "surum": self.surum("firsatlar", FIRSAT)}
        )
        self.assertEqual(durum, 200, yanit)
        musteri = frappe.db.sql("select * from `tabSP HK Musteri` where firsat = %s", self.ad("CRM Deal", FIRSAT), as_dict=True)
        durum, yanit = self.duzelt("firsatlar", FIRSAT, {"tutar": 42000, "kurum_kodu": "KRM-0003"})
        self.assertEqual([durum, yanit["kod"]], [409, "kurum-degismez"])
        self.assertEqual(self.ayrinti("firsatlar", FIRSAT)["kurum_kodu"], "KRM-0002")
        f = self.firsat({"ad": "Yeni ad", "tutar": 50000})
        self.assertEqual([f["ad"], f["tutar"], f["asama"]], ["Yeni ad", 50000, "kazanildi"])
        self.assertEqual(
            musteri, frappe.db.sql("select * from `tabSP HK Musteri` where firsat = %s", self.ad("CRM Deal", FIRSAT), as_dict=True)
        )

    def test_taslak_teklifin_surumu_kurumla_degisir(self):
        # Belge hazırlayan istek eski kurumun adını yazamaz: teklifin sürümü değişmiştir.
        teklif = self.ekle(SAHIP, "crm/teklifler", {"firsat_kodu": FIRSAT, "alanlar": {"para_birimi": "TRY", "kalemler": [{"urun_kodu": "URN-0001", "miktar": 1}]}})
        self.firsat({"kurum_kodu": "KRM-0003"})
        self.assertNotEqual(self.al(SAHIP, f"crm/teklifler/{teklif['kod']}")["surum"], teklif["surum"])

    def test_musteriye_giden_teklifin_kurumu_degismez(self):
        teklif = frappe.get_all("SP CRM Teklif", filters={"durum": ("!=", "taslak")}, fields=["firsat"], limit=1)[0]
        kod = frappe.db.get_value("CRM Deal", teklif.firsat, "sp_kod")
        frappe.db.set_value("CRM Deal", teklif.firsat, "status", self_durum(FIRSAT))
        frappe.db.delete("SP HK Musteri", {"firsat": teklif.firsat})
        durum, yanit = self.duzelt("firsatlar", kod, {"tutar": 1, "kurum_kodu": "KRM-0003" if self.ayrinti("firsatlar", kod)["kurum_kodu"] != "KRM-0003" else "KRM-0002"})
        self.assertEqual([durum, yanit["kod"]], [409, "kurum-degismez"])
        self.assertIn("teklif", yanit["mesaj"])


def self_durum(kod: str) -> str:
    return frappe.db.get_value("CRM Deal", {"sp_kod": kod}, "status")


class TestTalep(DuzeltmeTesti):
    def talep(self, alanlar: dict, kod: str = TALEP, kullanici: str = SAHIP) -> dict:
        durum, yanit = self.duzelt("destek/talepler", kod, alanlar, kullanici)
        self.assertEqual(durum, 200, yanit)
        return yanit["talep"]

    def test_form_olusturma_formunun_alanlarini_tasir(self):
        yeni, eski = (self.al(DESTEK, f"crm/sema/{form}")["sema"] for form in ("destek-talep", "destek-talep-duzenle"))
        self.assertEqual(set(eski["properties"]), {"kategori", "oncelik", "tur", "kisi_kodu", "kurum_kodu", "firsat_kodu", "aday_kodu"})
        for alan, tanim in eski["properties"].items():
            self.assertEqual(yeni["properties"][alan], tanim, alan)

    def test_kategori_ve_baglar_degisir(self):
        alanlar = {"kategori": "satis-sonrasi", "oncelik": "acil", "kisi_kodu": "KSI-0003", "kurum_kodu": "KRM-0003", "firsat_kodu": "FRS-0003", "aday_kodu": "ADY-0002"}
        once = self.al(SAHIP, f"crm/destek/talepler/{TALEP}")
        for kullanici in (DESTEK, ORTAK, SAHIP, OPERASYON):
            with self.subTest(kullanici):
                frappe.db.savepoint("deneme")
                t = self.talep(alanlar, kullanici=kullanici)
                self.assertEqual({a: t[a] for a in alanlar}, alanlar)
                self.assertEqual([t["konu"], t["musteri_eposta"]], [once["talep"]["konu"], once["talep"]["musteri_eposta"]])
                cumle = self.denetim(TALEP)
                self.assertIn("kategorisini", cumle)
                self.assertIn("bağlı fırsatını", cumle)
                akis = [m["metin"] for m in self.al(SAHIP, f"crm/destek/talepler/{TALEP}")["akis"] if m["tur"] == "olay"]
                self.assertTrue(any("bağlı kişiyi değiştirdi" in m for m in akis), akis)
                # Bağlanan kaydı göremeyen kişi de akışı okur. Kaydın adı akışta yazmaz.
                self.assertNotIn(t["kurum_adi"], " ".join(akis))
                self.assertIn(TALEP, [x["kod"] for x in self.al(SAHIP, "crm/firsatlar/FRS-0003")["destek_talepleri"]])
                frappe.db.rollback(save_point="deneme")

    def tur(self) -> str | None:
        return frappe.db.get_value("HD Ticket", self.ad("HD Ticket", TALEP), "ticket_type")

    def test_tur_degisir_ve_denetime_yazilir(self):
        turler = self.al(DESTEK, "crm/sema/destek-talep-duzenle")["sema"]["properties"]["tur"]["enum"]
        yeni = next(t for t in turler if t != self.tur())
        t = self.talep({"tur": yeni}, kullanici=DESTEK)
        self.assertEqual(self.tur(), yeni)
        self.assertEqual(self.form("destek/talepler", TALEP)["tur"], yeni)
        self.assertTrue(t["tur_adi"])
        self.assertIn("türünü", self.denetim(TALEP))
        # Aynı tür yeni olay yazmaz.
        once = self.al(SAHIP, f"crm/destek/talepler/{TALEP}")["akis"]
        self.talep({"kategori": "satis-sonrasi"})
        yeniler = [m["metin"] for m in self.al(SAHIP, f"crm/destek/talepler/{TALEP}")["akis"] if m not in once and m["tur"] == "olay"]
        self.assertFalse(any("türü" in m for m in yeniler), yeniler)

    def test_gecersiz_ve_kapali_tur(self):
        durum, yanit = self.duzelt("destek/talepler", TALEP, {"tur": "olmayan-tur"})
        self.assertEqual([durum, yanit["kod"]], [400, "alan-gecersiz"])
        frappe.set_user("Administrator")
        kapali = frappe.get_doc({"doctype": "HD Ticket Type", "name": "Kapalı tür", "__newname": "Kapalı tür"}).insert(ignore_permissions=True).name
        frappe.db.set_value("HD Ticket", self.ad("HD Ticket", TALEP), "ticket_type", kapali, update_modified=False)
        frappe.db.set_value("HD Ticket Type", kapali, "disabled", 1)
        # Kapatılan tür listede yoktur. Başka alan düzeltilince talebin türü yerinde kalır.
        self.assertNotIn("tur", self.form("destek/talepler", TALEP))
        self.talep({"kategori": "satis-sonrasi"})
        self.assertEqual(self.tur(), kapali)

    def test_bos_tur(self):
        turler = self.al(DESTEK, "crm/sema/destek-talep-duzenle")["sema"]["properties"]["tur"]["enum"]
        varsayilan, oteki = turler[:2]
        for ayar, beklenen in ((None, None), (varsayilan, varsayilan)):
            frappe.db.set_single_value("HD Settings", "default_ticket_type", ayar)
            self.talep({"tur": oteki})
            self.talep({"tur": None})
            # Tür boşalınca Helpdesk kendi varsayılan türünü yazar.
            self.assertEqual(self.tur() or None, beklenen)

    def test_musterinin_yazdigi_degismez(self):
        once = self.al(SAHIP, f"crm/destek/talepler/{TALEP}")
        for alan in ("konu", "aciklama", "musteri_eposta"):
            durum, yanit = self.duzelt("destek/talepler", TALEP, {alan: "baska@ornek.test", "kategori": "satis-sonrasi"})
            self.assertEqual([durum, yanit["kod"]], [409, "alan-degismez"], alan)
        # Aynı değer hata değildir. Ekran formu bütün alanlarıyla gönderebilir.
        self.talep({"konu": once["talep"]["konu"], "aciklama": once["aciklama"], "musteri_eposta": once["talep"]["musteri_eposta"]})
        self.assertEqual(self.al(SAHIP, f"crm/destek/talepler/{TALEP}"), once)

    def adres(self, adres: str, **alanlar) -> None:
        frappe.db.set_value("HD Ticket", {"sp_kod": TALEP}, {"raised_by": adres, **alanlar}, update_modified=False)

    def test_bag_kaldirilir(self):
        self.adres("bilinmeyen@ornek.test")
        t = self.talep({"firsat_kodu": None, "kisi_kodu": None, "kurum_kodu": None})
        self.assertEqual([t["firsat_kodu"], t["kisi_kodu"], t["kurum_kodu"]], [None, None, None])
        self.assertEqual(self.duzelt("destek/talepler", TALEP, {"kategori": ""})[1]["kod"], "alan-gecersiz")

    def test_yerine_baska_kayit_gorunecek_bag_kaldirilamaz(self):
        adres = self.ayrinti("kisiler", "KSI-0002")["eposta"]
        self.adres(adres, sp_kisi=None)
        self.assertEqual(self.ayrinti("destek/talepler", TALEP)["kisi_kodu"], "KSI-0002")
        self.talep({})  # Adresten bulunan kişi formda durur ve kaydetmeyi durdurmaz.
        for alan in ("kisi_kodu", "kurum_kodu"):
            durum, yanit = self.duzelt("destek/talepler", TALEP, {alan: None})
            self.assertEqual([durum, yanit["kod"]], [409, "bag-kaldirilamaz"], alan)

    def test_kisi_degisince_formdaki_kurum_kalir(self):
        # Kurum yalnız eski kişiden geliyor. Kullanıcı formda bu kurumu gördü ve değiştirmedi.
        self.adres("bilinmeyen@ornek.test", sp_kurum=None)
        t = self.talep({"kisi_kodu": "KSI-0003"})
        self.assertEqual([t["kisi_kodu"], t["kurum_kodu"]], ["KSI-0003", "KRM-0002"])

    def test_cozum_olayi_yeni_bagli_kayda_yazilir(self):
        def say():
            return frappe.db.count("SP CRM Hareket", {"tur": "destek", "ek": "cozuldu", "belge_adi": self.ad("CRM Deal", "FRS-0003")})

        once = say()
        durum, yanit = self.duzelt("destek/talepler", TALEP, {"firsat_kodu": "FRS-0003"}, durum="cozuldu")
        self.assertEqual([durum, yanit["talep"]["durum"]], [200, "cozuldu"])
        self.assertEqual(say(), once + 1)

    def test_gorulmeyen_kayit_baglanmaz_ve_gorulmeyen_bag_bozulmaz(self):
        for kullanici, alanlar in (
            (ORTAK, {"kisi_kodu": "KSI-0008"}), (ORTAK, {"firsat_kodu": "FRS-0009"}),
            (SAHIP, {"kurum_kodu": "KRM-5001"}), (SAHIP, {"firsat_kodu": "FRS-5001"}), (SAHIP, {"kisi_kodu": "KSI-5001"}),
        ):  # fmt: skip
            durum, yanit = self.duzelt("destek/talepler", TALEP, alanlar, kullanici)
            self.assertEqual([durum, yanit["kod"]], [400, "alan-gecersiz"], alanlar)
        gizli = self.ad("CRM Deal", "FRS-0009")
        frappe.db.set_value("HD Ticket", {"sp_kod": TALEP}, "sp_firsat", gizli, update_modified=False)
        durum, yanit = self.duzelt("destek/talepler", TALEP, {"firsat_kodu": "FRS-0003"}, ORTAK)
        self.assertEqual([durum, yanit["kod"]], [409, "bag-gorunmuyor"])
        self.talep({"firsat_kodu": None, "kategori": "satis-sonrasi"}, kullanici=ORTAK)
        self.assertEqual(frappe.db.get_value("HD Ticket", {"sp_kod": TALEP}, "sp_firsat"), gizli)

    def test_kisi_talebi_goremez_hale_getirmez(self):
        # TLP-0007 yalnız adayla görünür. Bağ giderse ortak talebi kaybeder.
        frappe.db.set_value("HD Ticket", {"sp_kod": "TLP-0007"}, "raised_by", "bilinmeyen@ornek.test", update_modified=False)
        durum, yanit = self.duzelt("destek/talepler", "TLP-0007", {"aday_kodu": None}, ORTAK)
        self.assertEqual([durum, yanit["kod"]], [409, "talep-gorunmez-olur"])
        self.assertEqual(self.ayrinti("destek/talepler", "TLP-0007")["aday_kodu"], "ADY-0005")

    def test_eski_surum_ve_roller(self):
        surum = self.surum("destek/talepler", TALEP)
        self.talep({"kategori": "satis-sonrasi"})
        durum, yanit = self.duzelt("destek/talepler", TALEP, {"firsat_kodu": "FRS-0003"}, surum=surum)
        self.assertEqual([durum, yanit["kod"]], [409, "surum-eski"])
        for kullanici, beklenen in ((MUHASEBE, 403), (self.sahip2, 404)):
            self.assertEqual(self.duzelt("destek/talepler", TALEP, {"kategori": "satis-oncesi"}, kullanici)[0], beklenen)
        self.assertEqual(self.duzelt("destek/talepler", "TLP-0009", {"kategori": "satis-sonrasi"}, ORTAK)[0], 404)
