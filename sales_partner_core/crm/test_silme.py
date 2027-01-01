"""Silme, önizleme ve geri alma uçlarının testleri.

Kabul cümlesi: Sahip ve operasyon gördüğü kaydı siler ve geri alır. Geri gelen kayıt, silinmeden önceki kayıtla
alan alan aynıdır. Notu, görevi, görüşmesi ve dosyası da onunla gider ve onunla gelir.

Her istek gerçek yönlendiriciden geçer. Karşılaştırma ham veritabanı satırlarıyla yapılır.
"""

import json
from unittest.mock import patch

import frappe
import pymysql

from sales_partner_core.baglam import ApiHatasi
from sales_partner_core.crm import baglanti, erpnext_randevu, rehber, silme, silme_deposu
from sales_partner_core.crm.sabitler import TABLOLAR
from sales_partner_core.crm.test_ayar_yalitimi import AyarYalitimTesti, metin
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, OPERASYON, ORTAK, SAHIP
from sales_partner_core.hakedis import kancalar

DESTEK = "destek@ornek.test"
SILENLER = (SAHIP, OPERASYON)
TURLER = ("adaylar", "firsatlar", "kisiler", "kurumlar", "gorevler", "teklifler", "urunler", "destek/talepler")
# Silmenin ve geri almanın kendi yazdığı tablolar. Karşılaştırmaya girmezler.
IZLER = {"SP CRM Silinen Kayit", "SP CRM Denetim"}
# Karşılaştırılan tablolar. Silmenin dokunduğu her tablo burada olmalıdır.
BAKILAN = (
    *TABLOLAR.values(), "CRM Contacts", "CRM Products", "CRM Status Change Log", "Contact Email", "Contact Phone", "Dynamic Link",
    "FCRM Note", "CRM Task", "SP CRM Hareket", "SP CRM Ek", "File", "SP CRM Zaman Kaydi", "SP Eposta Gonderimi", "SP Eposta Taslagi",
    "Communication", "Communication Link", "Comment", "ToDo", "Version", "DocShare", "Tag Link", "View Log", "Notification Log",
    "CRM Notification", "SP CRM Bildirim", "SP CRM Son Bakilan", "SP CRM Randevu Baglantisi", "SP CRM Teklif",
    "SP CRM Teklif Kalemi", "SP CRM Teklif Baglantisi", "CRM Product", "HD Ticket", "HD Ticket Comment", "HD Ticket Activity",
    "HD Notification", "SP CRM Ozel Alan", "SP HK Musteri", "SP HK Gelir Olayi",
)  # fmt: skip


def satirlar(tablo: str, kosul: str = "1=1", degerler=()) -> list[dict]:
    return frappe.db.sql(f"select * from `tab{tablo}` where {kosul} order by name", degerler, as_dict=True)


def goruntu() -> dict[str, list]:
    """Sitenin ilgili bütün satırları, ham hâliyle."""
    sonuc = {t: [dict(s) for s in satirlar(t)] for t in BAKILAN if frappe.db.table_exists(t)}
    # Bağlantının şifreli belirteci de geri gelmelidir.
    sonuc["__Auth"] = frappe.db.sql(
        "select * from `__Auth` where doctype in ('SP CRM Randevu Baglantisi', 'SP CRM Teklif Baglantisi') order by doctype, name",
        as_dict=True,
    )
    return sonuc


class SilmeTesti(AyarYalitimTesti):
    maxDiff = 4000

    def ayrinti(self, tur: str, kod: str, kullanici: str = SAHIP) -> dict:
        """Kaydın ekrana giden hâli. Sürüm buradan okunur."""
        if tur == "gorevler":
            return next(g for g in self.butun_gorevler(kullanici) if g["kod"] == kod)
        if tur == "urunler":
            return next(u for u in self.al(kullanici, "crm/urunler")["urunler"] if u["kod"] == kod)
        yanit = self.al(kullanici, f"crm/{tur}/{kod}")
        tekil = {"adaylar": "aday", "firsatlar": "firsat", "kisiler": "kisi", "kurumlar": "kurum", "destek/talepler": "talep"}
        return yanit[tekil[tur]] if tur in tekil else yanit

    def butun_gorevler(self, kullanici: str) -> list[dict]:
        yanit = self.al(kullanici, "crm/gorevler")
        return [g for deger in yanit.values() if isinstance(deger, list) for g in deger if isinstance(g, dict) and "kod" in g]

    def surum(self, tur: str, kod: str) -> str:
        return self.ayrinti(tur, kod)["surum"]

    def sil(self, tur: str, kod: str, kullanici: str = SAHIP, surum: str | None = None, beklenen: int = 200) -> dict:
        durum, yanit = self.istek(kullanici, "DELETE", f"crm/{tur}/{kod}", sorgu={"surum": surum or self.surum(tur, kod)})
        self.assertEqual(durum, beklenen, f"{kullanici} {tur}/{kod}: {metin(yanit)[:300]}")
        return yanit

    def geri_al(self, silinen_kod: str, kullanici: str = SAHIP, beklenen: int = 200) -> dict:
        durum, yanit = self.istek(kullanici, "POST", f"crm/silinenler/{silinen_kod}/geri-al", {})
        self.assertEqual(durum, beklenen, f"{silinen_kod}: {metin(yanit)[:300]}")
        return yanit

    def onizle(self, tur: str, kod: str, kullanici: str = SAHIP) -> dict:
        return self.al(kullanici, f"crm/{tur}/{kod}/silme-onizleme")

    def listede(self, silinen_kod: str, kullanici: str = SAHIP) -> dict | None:
        satir = self.al(kullanici, "crm/silinenler")["satirlar"]
        return next((s for s in satir if s["silinen_kod"] == silinen_kod), None)

    def esit(self, once: dict, sonra: dict) -> None:
        for tablo in once:
            self.assertEqual(once[tablo], sonra[tablo], tablo)

    def yok(self, tur: str, kod: str) -> None:
        if tur == "gorevler":
            self.assertNotIn(kod, [g["kod"] for g in self.butun_gorevler(SAHIP)])
        elif tur == "urunler":
            self.assertNotIn(kod, [u["kod"] for u in self.al(SAHIP, "crm/urunler")["urunler"]])
        else:
            self.assertEqual(self.istek(SAHIP, "GET", f"crm/{tur}/{kod}")[0], 404)

    def ornekler(self, *, destek=True) -> dict[str, str]:
        """Her türden silinebilen bir kayıt."""
        urun = self.ekle(SAHIP, "crm/urunler", {"alanlar": {"ad": "Silinecek ürün", "birim_fiyat": 10, "kdv_yuzdesi": 20}})
        kurum = self.ekle(SAHIP, "crm/kurumlar", {"alanlar": {"ad": "Silinecek Kurum", "sektor": "Mobilya", "sehir": "Bursa", "sahip_kodu": "istoc-cozum-05"}})
        kisi = self.ekle(
            SAHIP,
            "crm/kisiler",
            {"alanlar": {"ad": "Silinecek Kişi", "eposta": "silinecek@ornek.test", "telefon": "+90 555 000 09 09", "sahip_kodu": "istoc-cozum-05"}},
        )
        ornekler = {
            "adaylar": "ADY-0002",
            "firsatlar": "FRS-0009",
            "kisiler": (kisi.get("kisi") or kisi)["kod"],
            "kurumlar": (kurum.get("kurum") or kurum)["kod"],
            "gorevler": "GRV-0002",
            "teklifler": "TKL-0002",
            "urunler": urun["kod"],
        }
        if destek:
            ornekler["destek/talepler"] = self.al(SAHIP, "crm/destek/talepler")["talepler"][0]["kod"]
        return ornekler


class TestHerTur(SilmeTesti):
    def test_ozetsiz_gorusme_penceredeki_adla_anilir(self):
        """Özeti olmayan görüşmenin adı olayın cümlesidir. Adayın adı yazarsa aday silinmiş sanılır."""
        lead = frappe.db.get_value("CRM Lead", {"sp_kod": "ADY-0002"}, "name")

        def gorusme(**degerler) -> dict:
            self.ekle(ORTAK, "crm/hareketler", {"kayit_turu": "aday", "kayit_kodu": "ADY-0002", "alanlar": {"tur": "arama", "ozet": "Geçici özet."}})
            kod = frappe.db.get_value("SP CRM Hareket", {"belge_adi": lead, "ozet": "Geçici özet."})
            frappe.db.set_value("SP CRM Hareket", kod, {"ozet": None, **degerler}, update_modified=False)
            return kod

        uzak = "Seda Özdemir telefonla görüştü."
        for kullanici, degerler, pencere, listedeki in (
            (OPERASYON, {}, uzak, uzak),
            # Kendi görüşmesini silen kişi pencerede "siz" cümlesini görür. Listeyi işletme sahibi de okur: orada ad yazar.
            (ORTAK, {}, "Telefonla görüştünüz.", uzak),
            (OPERASYON, {"not_metni": "Yarın arayın."}, "Not: Yarın arayın.", "Not: Yarın arayın."),
        ):
            with self.subTest(kullanici=kullanici, **degerler):
                kod = gorusme(**degerler)
                olay = next(h for h in self.al(kullanici, "crm/adaylar/ADY-0002")["hareketler"] if h["kod"] == kod)
                self.assertEqual(olay["ozet"] or olay["cumle"], pencere)
                silinen = self.sil("hareketler", kod, kullanici, surum=olay["surum"])
                self.assertEqual([silinen["ad"], silinen["cumle"]], [pencere, f"“{pencere}” silindi."])
                self.assertEqual(self.listede(silinen["silinen_kod"])["ad"], listedeki)
                self.assertEqual(self.geri_al(silinen["silinen_kod"])["cumle"], f"“{listedeki}” geri alındı.")

    def test_her_tur_silinir_ve_alan_alan_ayni_geri_gelir(self):
        ornekler = self.ornekler()
        self.assertEqual(set(ornekler), set(TURLER))
        for tur, kod in ornekler.items():
            with self.subTest(tur=tur):
                on = self.onizle(tur, kod)
                self.assertEqual([on["silinebilir"], on["engel"]], [True, None], on)
                self.assertIn("silinecek", on["cumle"])
                surum = self.surum(tur, kod)
                once = goruntu()
                silinen = self.sil(tur, kod, OPERASYON, surum=surum)
                self.assertEqual(set(silinen), {"silinen_kod", "tur", "ad", "cumle"})
                self.assertEqual(silinen["tur"], tur)
                self.assertEqual(silinen["cumle"], f"“{silinen['ad']}” silindi.")
                self.yok(tur, kod)
                self.assertEqual(self.istek(SAHIP, "DELETE", f"crm/{tur}/{kod}", sorgu={"surum": surum})[0], 404)
                satir = self.listede(silinen["silinen_kod"])
                self.assertEqual(
                    [satir["tur"], satir["ad"], satir["geri_alinabilir"], satir["engel"]], [tur, silinen["ad"], True, None]
                )
                self.assertRegex(satir["silinme_zamani"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+03:00$")
                cumle = f"“{silinen['ad']}” geri alındı."
                self.assertEqual(self.geri_al(silinen["silinen_kod"]), {"tur": tur, "kod": kod, "cumle": cumle})
                self.esit(once, goruntu())
                self.assertIsNone(self.listede(silinen["silinen_kod"]))
                self.assertEqual(self.surum(tur, kod), surum)

    def test_denetim_kaydina_silme_ve_geri_alma_yazilir(self):
        silinen = self.sil("adaylar", "ADY-0002")
        self.geri_al(silinen["silinen_kod"], OPERASYON)
        cumleler = [s["cumle"] for s in self.al(SAHIP, "crm/denetim-kaydi")["kayitlar"][:2]]
        self.assertTrue(cumleler[0].endswith(f"“{silinen['ad']}” adlı aday kaydını geri aldı."), cumleler)
        self.assertTrue(cumleler[1].endswith(f"“{silinen['ad']}” adlı aday kaydını sildi."), cumleler)


class TestBirlikteSilinenler(SilmeTesti):
    def dolu_aday(self) -> str:
        """Notu, görevi, görüşmesi, dosyası, randevu bağlantısı ve bildirimi olan aday."""
        kod = self.aday_ac(ORTAK, "Dolu")
        hedef = {"kayit_turu": "aday", "kayit_kodu": kod}
        self.ekle(ORTAK, "crm/notlar", {**hedef, "metin": "Silinen <b>gizli</b> not."})
        self.ekle(ORTAK, "crm/gorevler", {**hedef, "alanlar": {"baslik": "Arayın.", "bitis_tarihi": "2026-11-20"}})
        self.ekle(ORTAK, "crm/hareketler", {**hedef, "alanlar": {"tur": "arama", "ozet": "Konuştuk."}})
        frappe.set_user(ORTAK)
        from sales_partner_core import sinama

        durum, ek, _ = sinama.cagir("POST", "crm/ekler", form={**hedef, "dosya": ("Sozlesme.txt", b"gizli dosya")})
        self.assertEqual(durum, 201, ek)
        self.ek = ek["kod"]
        self.assertEqual(self.istek(ORTAK, "POST", f"crm/adaylar/{kod}/randevu-baglantisi", {})[0], 200)
        self.al(ORTAK, f"crm/adaylar/{kod}")
        ad = frappe.db.get_value("CRM Lead", {"sp_kod": kod})
        frappe.set_user("Administrator")
        # Frappe'nin kendi ekranından gelen satırlar.
        lead = frappe.get_doc("CRM Lead", ad)
        lead.add_comment("Comment", "Masaüstü yorumu")
        lead.add_tag("sıcak")
        frappe.get_doc({"doctype": "Communication", "subject": "Gelen", "content": "Merhaba", "sent_or_received": "Received",
                        "reference_doctype": "CRM Lead", "reference_name": ad}).insert(ignore_permissions=True)  # fmt: skip
        return kod

    def test_not_gorev_gorusme_ve_dosya_birlikte_gider_ve_gelir(self):
        kod = self.dolu_aday()
        ad = frappe.db.get_value("CRM Lead", {"sp_kod": kod})
        on = self.onizle("adaylar", kod)
        self.assertEqual(
            on["birlikte_silinecekler"],
            [{"ad": "not", "sayi": 1}, {"ad": "görev", "sayi": 1}, {"ad": "görüşme", "sayi": 1}, {"ad": "dosya", "sayi": 1}],
        )
        self.assertIn("1 not, 1 görev, 1 görüşme ve 1 dosya silinecek.", on["cumle"])
        once = goruntu()
        silinen = self.sil("adaylar", kod)
        for tablo, alan in (
            ("FCRM Note", "reference_docname"), ("CRM Task", "reference_docname"), ("SP CRM Hareket", "belge_adi"),
            ("SP CRM Ek", "belge_adi"), ("Communication", "reference_name"), ("Comment", "reference_name"), ("Tag Link", "document_name"),
        ):  # fmt: skip
            self.assertEqual(satirlar(tablo, f"`{alan}` = %s", (ad,)), [], tablo)
        self.assertEqual(satirlar("SP CRM Randevu Baglantisi", "aday_kodu = %s", (kod,)), [])
        self.assertEqual(self.istek(SAHIP, "GET", f"crm/ekler/{self.ek}")[0], 404)
        self.geri_al(silinen["silinen_kod"])
        self.esit(once, goruntu())
        durum, baytlar = self.istek(ORTAK, "GET", f"crm/ekler/{self.ek}")
        self.assertEqual([durum, baytlar], [200, b"gizli dosya"])

    def test_silinen_kaydin_dosyasi_diskte_kalir_ve_yalniz_sistem_yoneticisine_acilir(self):
        kod = self.dolu_aday()
        dosya = frappe.db.get_value("SP CRM Ek", self.ek, "dosya")
        silinen = self.sil("adaylar", kod)
        belge = frappe.get_doc("File", dosya)
        self.assertEqual([belge.attached_to_doctype, belge.attached_to_name], ["SP CRM Silinen Kayit", silinen["silinen_kod"]])
        self.assertEqual(frappe.utils.cstr(belge.get_content()), "gizli dosya")
        for kullanici in (LIDER, MUHASEBE, self.sahip2):
            frappe.set_user(kullanici)
            self.assertFalse(frappe.has_permission("File", "read", doc=belge), kullanici)
            self.assertFalse(frappe.has_permission(silme_deposu.TABLO, "read"), kullanici)

    def test_ortak_dosya_oteki_kayitta_kalir(self):
        """Kartvizit birden çok kayda bağlı olabilir. Kayıtlardan biri silinince öteki kayıt dosyayı kaybetmez."""
        self.dolu_aday()
        kod = frappe.db.get_value("SP CRM Ek", self.ek, "belge_adi")
        aday_kodu = frappe.db.get_value("CRM Lead", kod, "sp_kod")
        dosya = frappe.db.get_value("SP CRM Ek", self.ek, "dosya")
        kurum = frappe.db.get_value("CRM Organization", {"sp_kod": "KRM-0001"})
        frappe.set_user("Administrator")
        oteki = frappe.copy_doc(frappe.get_doc("SP CRM Ek", self.ek))
        oteki.update({"kayit_turu": "kurum", "belge_turu": "CRM Organization", "belge_adi": kurum})
        oteki.insert(ignore_permissions=True)
        silinen = self.sil("adaylar", aday_kodu)
        self.assertEqual(frappe.db.get_value("File", dosya, ["attached_to_doctype", "attached_to_name"]), ("CRM Organization", kurum))
        self.assertEqual(self.istek(SAHIP, "GET", f"crm/ekler/{oteki.name}")[1], b"gizli dosya")
        # Öteki kayıttaki dosya da silinse bile çöpteki kaydın dosyası durur.
        self.assertEqual(self.istek(SAHIP, "DELETE", f"crm/ekler/{oteki.name}")[0], 204)
        self.geri_al(silinen["silinen_kod"])
        self.assertEqual(self.istek(SAHIP, "GET", f"crm/ekler/{self.ek}")[1], b"gizli dosya")

    def test_kaybedilen_firsat_kurumu_silinince_bagini_birakir_ve_geri_alir(self):
        kurum = self.ekle(SAHIP, "crm/kurumlar", {"alanlar": {"ad": "Eski Müşteri", "sektor": "Mobilya", "sehir": "Bursa", "sahip_kodu": "istoc-cozum-05"}})
        kod = (kurum.get("kurum") or kurum)["kod"]
        ad = frappe.db.get_value("CRM Organization", {"sp_kod": kod})
        kayip = frappe.db.get_value("CRM Deal", {"sp_kod": "FRS-0005"})
        frappe.db.set_value("CRM Deal", kayip, "organization", ad, update_modified=False)
        once = goruntu()
        silinen = self.sil("kurumlar", kod)
        self.assertFalse(frappe.db.get_value("CRM Deal", kayip, "organization"))
        self.geri_al(silinen["silinen_kod"])
        self.esit(once, goruntu())

    def eski_musteri(self) -> tuple[str, str, str]:
        """Kaybedilen fırsatı ve o fırsatta kişisi olan kurum: (kurum kodu, kurum adı, fırsat adı)."""
        kod = self.ekle(SAHIP, "crm/kurumlar", {"alanlar": {"ad": "Eski Müşteri", "sektor": "Mobilya", "sehir": "Bursa", "sahip_kodu": "istoc-cozum-05"}})
        kod = (kod.get("kurum") or kod)["kod"]
        ad = frappe.db.get_value("CRM Organization", {"sp_kod": kod})
        kayip = frappe.db.get_value("CRM Deal", {"sp_kod": "FRS-0005"})
        frappe.db.set_value("CRM Deal", kayip, "organization", ad, update_modified=False)
        return kod, ad, kayip

    def test_kurum_ve_firsati_hangi_sirayla_donerse_donsun_bag_kalir(self):
        kod, ad, kayip = self.eski_musteri()
        self.assertFalse(frappe.db.exists("SP CRM Teklif", {"firsat": kayip}))
        kurum = self.sil("kurumlar", kod)["silinen_kod"]
        firsat = self.sil("firsatlar", "FRS-0005")["silinen_kod"]
        self.geri_al(kurum)
        self.geri_al(firsat)
        self.assertEqual(frappe.db.get_value("CRM Deal", kayip, "organization"), ad)

    def test_kisi_ve_firsati_hangi_sirayla_donerse_donsun_bag_kalir(self):
        kisi_kodu = self.ornekler()["kisiler"]
        kisi = frappe.db.get_value("Contact", {"sp_kod": kisi_kodu})
        kayip = frappe.db.get_value("CRM Deal", {"sp_kod": "FRS-0005"})
        frappe.set_user("Administrator")
        belge = frappe.get_doc("CRM Deal", kayip)
        belge.append("contacts", {"contact": kisi})
        belge.save()
        bag = {"parent": kayip, "contact": kisi}
        for ilk_silinen, ilk_donen in ((0, 0), (0, 1), (1, 0), (1, 1)):
            isler = [("kisiler", kisi_kodu), ("firsatlar", "FRS-0005")]
            silinen = {}
            for tur, k in (isler[ilk_silinen], isler[1 - ilk_silinen]):
                silinen[k] = self.sil(tur, k)["silinen_kod"]
            for _, k in (isler[ilk_donen], isler[1 - ilk_donen]):
                self.geri_al(silinen[k])
            self.assertEqual(frappe.db.count("CRM Contacts", bag), 1, f"{ilk_silinen} {ilk_donen}")

    def test_silme_yarida_kalirsa_hicbir_sey_degismez(self):
        kod = self.dolu_aday()
        surum = self.surum("adaylar", kod)
        once = goruntu()
        with patch.object(silme, "denetim_yaz", side_effect=ApiHatasi(409, "yarida-kaldi", "Yarıda kaldı.")):
            self.assertEqual(self.istek(SAHIP, "DELETE", f"crm/adaylar/{kod}", sorgu={"surum": surum})[1]["kod"], "yarida-kaldi")
        self.esit(once, goruntu())
        silinen = self.sil("adaylar", kod)
        arada = goruntu()
        with patch.object(silme, "denetim_yaz", side_effect=ApiHatasi(409, "yarida-kaldi", "Yarıda kaldı.")):
            self.assertEqual(self.istek(SAHIP, "POST", f"crm/silinenler/{silinen['silinen_kod']}/geri-al", {})[1]["kod"], "yarida-kaldi")
        self.esit(arada, goruntu())
        self.assertTrue(self.listede(silinen["silinen_kod"])["geri_alinabilir"])


class TestKancalar(SilmeTesti):
    def test_gorevin_takvim_ve_randevu_kancalari_iki_yonde_calisir(self):
        with (
            patch.object(baglanti, "gorev_silindi") as silindi,
            patch.object(erpnext_randevu, "randevuyu_birak") as birakildi,
        ):
            silinen = self.sil("adaylar", "ADY-0002")
        gorevler = {"GRV-0002", "GRV-0006"}
        # tradehub_core kancayı sarmalayan işlevle çağırır. İki kurulumda da asıl işlev görevi alır.
        self.assertEqual({c.args[0].sp_kod for c in silindi.call_args_list}, gorevler)
        self.assertEqual({c.args[0].sp_kod for c in birakildi.call_args_list}, gorevler)
        with (
            patch.object(baglanti, "gorev_degisti") as degisti,
            patch.object(erpnext_randevu, "randevuyu_yaz") as yazildi,
        ):
            self.geri_al(silinen["silinen_kod"])
        self.assertEqual({c.args[0].sp_kod for c in degisti.call_args_list}, gorevler)
        self.assertEqual({c.args[0].sp_kod for c in yazildi.call_args_list}, gorevler)

    def randevu_ver(self, kod: str = "ADY-0002") -> str:
        """Adaya ziyaret randevusu verir ve görevinin kodunu döner."""
        govde = {"tur": "ziyaret", "tarih": "2026-11-19", "saat": "14:30"}
        durum, yanit = self.istek(ORTAK, "POST", f"crm/adaylar/{kod}/randevu", govde, basliklar={"Idempotency-Key": "silme-randevu-000001"})
        self.assertIn(durum, (200, 201), metin(yanit))
        return frappe.db.get_value("CRM Task", {"sp_randevu_turu": "ziyaret", "reference_docname": self.aday(kod)}, "sp_kod")

    def aday(self, kod: str) -> str:
        return frappe.db.get_value("CRM Lead", {"sp_kod": kod})

    def randevu(self, gorev: str) -> tuple | None:
        ad = frappe.db.get_value("CRM Task", {"sp_kod": gorev}, "sp_randevu")
        return ad and frappe.db.get_value("Appointment", ad, ["status", "party"])

    def test_randevulu_aday_silinir_randevusu_kapanir_ve_geri_acilir(self):
        if not erpnext_randevu.kurulu():
            self.skipTest("ERPNext kurulu değil.")
        gorev = self.randevu_ver()
        randevu = frappe.db.get_value("CRM Task", {"sp_kod": gorev}, "sp_randevu")
        self.assertTrue(randevu)
        silinen = self.sil("adaylar", "ADY-0002")["silinen_kod"]
        self.assertEqual(frappe.db.get_value("Appointment", randevu, ["status", "party"]), ("Closed", None))
        self.geri_al(silinen)
        self.assertEqual(self.randevu(gorev), ("Open", self.aday("ADY-0002")))

    def test_onizleme_kapanacak_randevuyu_sayar(self):
        once = {p["ad"]: p["sayi"] for p in self.onizle("adaylar", "ADY-0002")["birlikte_silinecekler"]}
        self.assertNotIn("randevu", once)
        gorev = self.randevu_ver()
        on = self.onizle("adaylar", "ADY-0002")
        sayilar = {p["ad"]: p["sayi"] for p in on["birlikte_silinecekler"]}
        self.assertEqual(sayilar["randevu"], 1)
        # Randevu ekranda görev olarak da görünür.
        self.assertEqual(sayilar["görev"], once.get("görev", 0) + 1)
        self.assertTrue(on["cumle"].endswith("silinecek. Müşteriyle verilen 1 randevu kapanacak. Kaydı geri alırsanız randevu yeniden açılır. Saat geçtiyse ya da dolduysa açılmaz."), on["cumle"])
        self.assertNotIn("randevu silinecek", on["cumle"])

        on = self.onizle("gorevler", gorev)
        self.assertEqual(on["birlikte_silinecekler"], [{"ad": "randevu", "sayi": 1}])
        self.assertIn("silinecek. Müşteriyle verilen 1 randevu kapanacak.", on["cumle"])
        # Randevusuz görevin önizlemesi değişmez.
        self.assertEqual(self.onizle("gorevler", "GRV-0002")["birlikte_silinecekler"], [])

    def test_randevu_gorevi_silinip_geri_alinir(self):
        if not erpnext_randevu.kurulu():
            self.skipTest("ERPNext kurulu değil.")
        gorev = self.randevu_ver()
        ad = frappe.db.get_value("CRM Task", {"sp_kod": gorev}, "sp_randevu")
        silinen = self.sil("gorevler", gorev, ORTAK)["silinen_kod"]
        self.assertEqual(frappe.db.get_value("Appointment", ad, "status"), "Closed")
        self.geri_al(silinen, ORTAK)
        self.assertEqual(self.randevu(gorev), ("Open", self.aday("ADY-0002")))

    def test_biten_randevu_sayilmaz_ve_geri_almada_acilmaz(self):
        gorev = self.randevu_ver()
        belge = frappe.get_doc("CRM Task", {"sp_kod": gorev})
        belge.status = "Done"
        belge.save(ignore_permissions=True)
        on = self.onizle("adaylar", "ADY-0002")
        self.assertNotIn("randevu", [p["ad"] for p in on["birlikte_silinecekler"]])
        self.assertNotIn("randevu", on["cumle"])
        self.geri_al(self.sil("adaylar", "ADY-0002")["silinen_kod"])
        if erpnext_randevu.kurulu():
            self.assertEqual(self.randevu(gorev)[0], "Closed")

    def test_firsata_tasinan_randevu(self):
        """Randevulu aday fırsata dönüşünce randevu ne olur? Fırsatın önizlemesi yalnız açık randevuyu söyler."""
        gorev = self.randevu_ver()
        ad = frappe.db.get_value("CRM Task", {"sp_kod": gorev})
        firsat = self.belge_adi("CRM Deal", "FRS-0009")
        frappe.db.set_value("CRM Task", ad, {"reference_doctype": "CRM Deal", "reference_docname": firsat}, update_modified=False)
        on = self.onizle("firsatlar", "FRS-0009")
        acik = bool(self.randevu(gorev)) and self.randevu(gorev)[0] != "Closed"
        self.assertEqual("randevu" in [p["ad"] for p in on["birlikte_silinecekler"]], acik)
        silinen = self.sil("firsatlar", "FRS-0009")["silinen_kod"]
        self.geri_al(silinen)
        if acik:
            self.assertIn("randevu yeniden açılmaz", on["cumle"])
            self.assertEqual(self.randevu(gorev)[0], "Closed")

    def belge_adi(self, tablo: str, kod: str) -> str:
        return frappe.db.get_value(tablo, {"sp_kod": kod})

    def test_dis_takvim_kimligi_geri_gelmez(self):
        """Silinen görevin etkinliği dış takvimden kalkar. Geri gelen görev eski kimliği taşırsa olmayan etkinliği günceller."""
        ad = frappe.db.get_value("CRM Task", {"sp_kod": "GRV-0002"})
        frappe.db.set_value("CRM Task", ad, {"sp_ms_etkinlik": "dis-1", "sp_ms_hesabi": "hesap"}, update_modified=False)
        silinen = self.sil("gorevler", "GRV-0002")
        self.geri_al(silinen["silinen_kod"])
        self.assertEqual(frappe.db.get_value("CRM Task", {"sp_kod": "GRV-0002"}, ["sp_ms_etkinlik", "sp_ms_hesabi"]), (None, None))

    def test_kisinin_rehberi_iki_yonde_esitlenir(self):
        kod = self.ornekler()["kisiler"]
        with patch.object(rehber, "iste") as istenen:
            silinen = self.sil("kisiler", kod)
            self.assertEqual({c.args[0] for c in istenen.call_args_list}, {ORTAK})
            istenen.reset_mock()
            self.geri_al(silinen["silinen_kod"])
            self.assertEqual({c.args[0] for c in istenen.call_args_list}, {ORTAK})

    def test_geri_gelen_firsat_hakedis_acmaz(self):
        silinen = self.sil("firsatlar", "FRS-0009")
        with patch.object(kancalar, "firsat_degisti") as hakedis:
            self.geri_al(silinen["silinen_kod"])
        hakedis.assert_not_called()


class TestEngeller(SilmeTesti):
    def engelli(self, tur: str, kod: str, parca: str) -> None:
        on = self.onizle(tur, kod)
        self.assertFalse(on["silinebilir"], kod)
        self.assertIn(parca, on["engel"])
        self.assertIn("silinemez", on["cumle"])
        yanit = self.sil(tur, kod, beklenen=409)
        self.assertEqual([yanit["kod"], yanit["mesaj"]], ["silinemez", on["engel"]])

    def test_firsata_donusen_aday(self):
        firsat = self.firsat_ac(ORTAK, "Dönüşen")
        lead = frappe.db.get_value("CRM Deal", {"sp_kod": firsat}, "lead")
        self.engelli("adaylar", frappe.db.get_value("CRM Lead", lead, "sp_kod"), "fırsata dönüştü")

    def test_teklifi_olan_ve_kazanilan_firsat(self):
        self.engelli(
            "firsatlar", "FRS-0001", "Bu fırsatın gönderilmiş teklifi var. Bu fırsat silinmez. Satış olmadıysa fırsatı “Kaybedildi” yapın."
        )
        self.engelli("firsatlar", "FRS-0004", "kazanıldı")

    def test_firsatin_teklifi_silinemiyorsa_cumle_gercek_yolu_soyler(self):
        taslak = frappe.db.get_value("SP CRM Teklif", "TKL-0002", "firsat")
        kod = frappe.db.get_value("CRM Deal", taslak, "sp_kod")
        # Yalnız taslak varsa teklif silinir, sonra fırsat silinir.
        self.engelli("firsatlar", kod, "Bu fırsatın 1 teklifi var. Önce teklifi silin.")
        for durum, soz in (("gonderildi", "gönderilmiş"), ("kabul", "karara bağlanmış"), ("red", "karara bağlanmış")):
            frappe.db.set_value("SP CRM Teklif", "TKL-0002", "durum", durum, update_modified=False)
            self.engelli("firsatlar", kod, f"Bu fırsatın {soz} teklifi var. Bu fırsat silinmez. Satış olmadıysa")
            self.assertNotIn("Önce teklifi silin", self.onizle("firsatlar", kod)["engel"])
        # Fırsat zaten kaybedildiyse aynı işi yeniden önermez.
        kayip = frappe.db.get_value("CRM Deal Status", {"type": "Lost"})
        frappe.db.set_value("CRM Deal", taslak, "status", kayip, update_modified=False)
        engel = self.onizle("firsatlar", kod)["engel"]
        self.assertEqual(engel, "Bu fırsatın karara bağlanmış teklifi var. Bu fırsat silinmez.")
        # Bir taslak ve bir gönderilmiş teklif birlikte durursa fırsat yine silinmez.
        frappe.db.set_value("SP CRM Teklif", "TKL-0002", {"durum": "taslak", "firsat": self.belge("CRM Deal", "FRS-0001")}, update_modified=False)
        self.engelli("firsatlar", "FRS-0001", "gönderilmiş teklifi var")

    def belge(self, tablo: str, kod: str) -> str:
        return frappe.db.get_value(tablo, {"sp_kod": kod})

    def test_gonderilen_ve_karara_baglanan_teklif(self):
        self.engelli("teklifler", "TKL-0001", "müşteriye gönderildi")
        for durum in ("kabul", "red"):
            frappe.db.set_value("SP CRM Teklif", "TKL-0001", "durum", durum, update_modified=False)
            self.engelli("teklifler", "TKL-0001", "karar")

    def test_epostasi_giden_ya_da_acilan_taslak_teklif(self):
        firsat = frappe.db.get_value("SP CRM Teklif", "TKL-0002", "firsat")
        frappe.set_user("Administrator")
        gonderim = frappe.new_doc("SP Eposta Gonderimi")
        gonderim.update({"tur": "teklif", "belge_turu": "CRM Deal", "belge_adi": firsat, "teklif": "TKL-0002", "durum": "kuyrukta"})
        gonderim.flags.ignore_mandatory = gonderim.flags.ignore_validate = True
        gonderim.insert(ignore_permissions=True)
        self.engelli("teklifler", "TKL-0002", "müşteriye gönderildi")
        frappe.db.set_value("SP Eposta Gonderimi", gonderim.name, "durum", "hata", update_modified=False)
        self.assertTrue(self.onizle("teklifler", "TKL-0002")["silinebilir"])

    def test_acik_ve_kazanilan_firsati_olan_kisi_ve_kurum(self):
        # Teklifi müşteriye gitmiş fırsatın kalıcı engeli önce söylenir.
        self.engelli("kurumlar", "KRM-0001", "teklifi var. Teklif kanıttır")
        frappe.db.set_value("SP CRM Teklif", {"durum": ("!=", "taslak")}, "firsat", "", update_modified=False)
        self.engelli("kurumlar", "KRM-0001", "açık fırsatı var")
        self.engelli("kisiler", "KSI-0001", "açık fırsatı var")
        kurum = frappe.db.get_value("CRM Organization", {"sp_kod": "KRM-0006"})
        self.assertTrue(frappe.db.exists("CRM Deal", {"organization": kurum}))
        self.engelli("kurumlar", "KRM-0006", "kazanılan fırsatı var")
        self.engelli("kisiler", "KSI-0007", "kazanılan fırsatı var")

    def test_acik_adayi_olan_kurum_ve_kisi(self):
        ornekler = self.ornekler()
        aday = self.aday_ac(ORTAK, "Bağlı")
        lead = frappe.db.get_value("CRM Lead", {"sp_kod": aday})
        frappe.db.set_value("CRM Lead", lead, "organization", "silinecek kurum", update_modified=False)
        self.engelli("kurumlar", ornekler["kurumlar"], "açık adayı var")
        frappe.set_user("Administrator")
        kisi = frappe.get_doc("Contact", {"sp_kod": ornekler["kisiler"]})
        kisi.append("links", {"link_doctype": "CRM Lead", "link_name": lead})
        kisi.save(ignore_permissions=True)
        self.engelli("kisiler", ornekler["kisiler"], "açık adayı var")
        # Aday kapanınca engel kalkar.
        self.sil("adaylar", aday)
        for tur in ("kisiler", "kurumlar"):
            self.assertTrue(self.onizle(tur, ornekler[tur])["silinebilir"], tur)

    def test_teklifte_kullanilan_urun_icin_satistan_kaldirma_yolu_gosterilir(self):
        self.engelli("urunler", "URN-0002", "satıştan kaldırın")

    def test_hakedise_bagli_firsat(self):
        ad = frappe.db.get_value("CRM Deal", {"sp_kod": "FRS-0009"})
        frappe.set_user("Administrator")
        musteri = frappe.get_doc({"doctype": "SP HK Musteri", "anahtar": "deneme-silme", "ad": "Deneme", "proje": "istoc", "firsat": ad})
        musteri.flags.ignore_mandatory = musteri.flags.ignore_validate = musteri.flags.ignore_links = True
        musteri.insert(ignore_permissions=True)
        self.engelli("firsatlar", "FRS-0009", "hakediş")

    def test_baska_ekranin_kullandigi_kayit(self):
        """Tanınmayan bir tablo kayda bağlıysa kayıt silinmez. Yoksa o tablonun bağı boşa çıkar."""
        kod = self.ornekler()["kisiler"]
        ad = frappe.db.get_value("Contact", {"sp_kod": kod})
        frappe.set_user("Administrator")
        gercek = silme_deposu.dis_bag
        with patch.object(silme_deposu, "dis_bag", lambda tablo, a: "User Invitation" if a == ad else gercek(tablo, a)):
            self.engelli("kisiler", kod, "başka bir ekran")


class TestSurum(SilmeTesti):
    def test_eski_ve_eksik_surum_409_doner_ve_kayit_kalir(self):
        for tur, kod in self.ornekler().items():
            for sorgu in ({"surum": "2020-01-01 00:00:00"}, {}):
                durum, yanit = self.istek(SAHIP, "DELETE", f"crm/{tur}/{kod}", sorgu=sorgu)
                self.assertEqual([durum, yanit["kod"]], [409, "surum-eski"], tur)
            self.assertTrue(self.ayrinti(tur, kod))


class TestRoller(SilmeTesti):
    def test_ortak_ve_ag_lideri_yonetim_silmesini_yapamaz(self):
        for tur, kod in self.ornekler().items():
            if tur == "gorevler":
                continue
            surum = self.surum(tur, kod)
            for kullanici in (ORTAK, LIDER):
                durum, yanit = self.istek(kullanici, "DELETE", f"crm/{tur}/{kod}", sorgu={"surum": surum})
                # Göremediği kayıt 404, gördüğü kayıt 403 döner.
                gorur = self.istek(kullanici, "GET", f"crm/{tur}/{kod}/silme-onizleme")
                if durum == 404:
                    self.assertEqual(gorur[0], 404, f"{kullanici} {tur}")
                    continue
                self.assertEqual([durum, yanit["kod"]], [403, "silemez"], f"{kullanici} {tur}")
                self.assertEqual([gorur[1]["silinebilir"], gorur[1]["engel"]], [False, yanit["mesaj"]])
        self.assertEqual(self.istek(ORTAK, "DELETE", "crm/adaylar/ADY-0002", sorgu={"surum": "x"})[0], 403)

    def test_muhasebe_ve_destek_silemez(self):
        for tur, kod in self.ornekler().items():
            surum = self.surum(tur, kod)
            for kullanici, hata in ((MUHASEBE, "salt-okur"), (DESTEK, "silemez")):
                durum, yanit = self.istek(kullanici, "DELETE", f"crm/{tur}/{kod}", sorgu={"surum": surum})
                self.assertEqual([durum, yanit["kod"]], [403, hata], f"{kullanici} {tur}")

    def test_ortak_yalniz_kendi_actigi_gorevi_siler_ve_kendi_isini_geri_alir(self):
        hedef = {"kayit_turu": "aday", "kayit_kodu": "ADY-0002", "alanlar": {"baslik": "Kataloğu gönderin.", "bitis_tarihi": "2026-11-20"}}
        yonetimin = self.ekle(SAHIP, "crm/gorevler", hedef)
        self.assertIn("siz açmadınız", self.onizle("gorevler", yonetimin["kod"], ORTAK)["engel"])
        self.assertEqual(self.sil("gorevler", yonetimin["kod"], ORTAK, surum=yonetimin["surum"], beklenen=403)["kod"], "silemez")
        kendi = self.ekle(ORTAK, "crm/gorevler", hedef)
        silinen = self.sil("gorevler", kendi["kod"], ORTAK, surum=kendi["surum"])
        for kullanici in (LIDER, self.ortak2, self.sahip2):
            self.assertEqual(self.geri_al(silinen["silinen_kod"], kullanici, 404)["kod"], "kayit-yok")
        self.assertEqual(self.geri_al(silinen["silinen_kod"], ORTAK)["kod"], kendi["kod"])
        # Yönetimin sildiği kayıt ortağa görünmez.
        silinen = self.sil("gorevler", kendi["kod"], SAHIP)
        self.geri_al(silinen["silinen_kod"], ORTAK, 404)

    def test_izinler_ucu_uc_yeni_izni_verir(self):
        beklenen = {
            SAHIP: (True, True, True),
            OPERASYON: (True, True, True),
            ORTAK: (False, True, False),
            LIDER: (False, True, False),
            MUHASEBE: (False, False, False),
            DESTEK: (False, False, False),
        }
        for kullanici, uclu in beklenen.items():
            i = self.al(kullanici, "crm/izinler")
            self.assertEqual((i["kayit_silebilir"], i["kendi_kaydini_silebilir"], i["silinenleri_gorebilir"]), uclu, kullanici)


class TestSizinti(SilmeTesti):
    def test_baska_projenin_kaydi_her_uc_icin_404_doner(self):
        for tur, kod in self.ornekler().items():
            surum = self.surum(tur, kod)
            for yontem, yol in (("GET", f"crm/{tur}/{kod}/silme-onizleme"), ("DELETE", f"crm/{tur}/{kod}")):
                durum, yanit = self.istek(self.sahip2, yontem, yol, sorgu={"surum": surum})
                self.assertEqual([durum, yanit["kod"]], [404, "kayit-yok"], yol)

    def test_silinenler_listesi_projeye_ve_role_kapalidir(self):
        silinen = self.sil("adaylar", "ADY-0002")
        for kullanici in SILENLER:
            self.assertEqual(self.listede(silinen["silinen_kod"], kullanici)["silen_adi"], self.listede(silinen["silinen_kod"])["silen_adi"])
        self.assertEqual(self.al(self.sahip2, "crm/silinenler"), {"satirlar": [], "toplam": 0})
        self.assertEqual(self.geri_al(silinen["silinen_kod"], self.sahip2, 404)["kod"], "kayit-yok")
        for kullanici in (ORTAK, LIDER, MUHASEBE, DESTEK, self.ortak2):
            durum, yanit = self.istek(kullanici, "GET", "crm/silinenler")
            self.assertEqual([durum, yanit["kod"]], [403, "yetki-yok"], kullanici)
            self.assertNotIn(silinen["ad"], metin(yanit))
        for kullanici, beklenen in ((MUHASEBE, 403), (DESTEK, 403), (ORTAK, 404), (LIDER, 404)):
            self.assertNotIn(silinen["ad"], metin(self.geri_al(silinen["silinen_kod"], kullanici, beklenen)))

    def test_silinen_ad_hicbir_listede_ve_aramada_gorunmez(self):
        kod = self.aday_ac(ORTAK, "Zürafasız")
        self.al(ORTAK, f"crm/adaylar/{kod}")
        self.sil("adaylar", kod)
        for kullanici in (SAHIP, OPERASYON, LIDER, ORTAK, MUHASEBE):
            for yol, sorgu in (
                ("crm/adaylar", None), ("crm/ara", {"q": "Zürafasız"}), ("crm/son-bakilanlar", None), ("crm/gorevler", None),
                ("crm/bildirimler", None), ("crm/disa-aktar", {"tur": "aday"}),
            ):  # fmt: skip
                durum, yanit = self.istek(kullanici, "GET", yol, sorgu=sorgu)
                yanit = {k: v for k, v in yanit.items() if k != "sorgu"} if isinstance(yanit, dict) else yanit
                self.assertNotIn("Zürafasız", metin(yanit), f"{kullanici} {yol} {durum}")

    def test_silinen_kayit_tablosunda_yalniz_sistem_yoneticisinin_izni_vardir(self):
        izinler = frappe.get_all("DocPerm", filters={"parent": silme_deposu.TABLO}, pluck="role")
        self.assertEqual(set(izinler), {"System Manager"})
        self.assertFalse(frappe.db.exists("Custom DocPerm", {"parent": silme_deposu.TABLO}))

    def test_liste_ture_gore_suzulur_ve_sayfalanir(self):
        ilk = self.sil("adaylar", "ADY-0002")["silinen_kod"]
        ikinci = self.sil("firsatlar", "FRS-0009")["silinen_kod"]
        yanit = self.al(SAHIP, "crm/silinenler")
        self.assertEqual([s["silinen_kod"] for s in yanit["satirlar"]], [ikinci, ilk])
        self.assertEqual(yanit["toplam"], 2)
        yanit = self.al(SAHIP, "crm/silinenler", {"tur": "adaylar"})
        self.assertEqual([[s["silinen_kod"], s["tur_adi"]] for s in yanit["satirlar"]], [[ilk, "Aday"]])
        self.assertEqual(self.al(SAHIP, "crm/silinenler", {"sayfa": "2"}), {"satirlar": [], "toplam": 2})
        self.assertEqual(self.istek(SAHIP, "GET", "crm/silinenler", sorgu={"tur": "olmayan"})[1]["kod"], "tur-gecersiz")


class TestGeriAlmaEngelleri(SilmeTesti):
    def geri_gelmez(self, silinen_kod: str, parca: str) -> None:
        satir = self.listede(silinen_kod)
        self.assertFalse(satir["geri_alinabilir"])
        self.assertIn(parca, satir["engel"])
        yanit = self.geri_al(silinen_kod, beklenen=409)
        self.assertEqual([yanit["kod"], yanit["mesaj"]], ["geri-alinamaz", satir["engel"]])

    def test_ust_kaydi_silinen_not_ve_gorev_once_ust_kaydi_ister(self):
        gorev = self.sil("gorevler", "GRV-0002")["silinen_kod"]
        aday = self.sil("adaylar", "ADY-0002")["silinen_kod"]
        self.geri_gelmez(gorev, "Önce o kaydı geri alın.")
        self.geri_al(aday)
        self.geri_al(gorev)
        self.assertEqual(self.ayrinti("gorevler", "GRV-0002")["kayit_kodu"], "ADY-0002")

    def test_iki_kez_geri_alinmaz(self):
        kod = self.sil("adaylar", "ADY-0002")["silinen_kod"]
        self.geri_al(kod)
        self.assertEqual(self.geri_al(kod, beklenen=409)["kod"], "geri-alinamaz")
        self.assertEqual(self.geri_al("SLN-999999", beklenen=404)["kod"], "kayit-yok")

    def test_geri_alinan_satirda_kisisel_veri_kalmaz(self):
        kod = self.sil("adaylar", "ADY-0002")["silinen_kod"]
        self.assertTrue(frappe.db.get_value(silme_deposu.TABLO, kod, "veri"))
        self.geri_al(kod)
        self.assertFalse(frappe.db.get_value(silme_deposu.TABLO, kod, "veri"))

    def test_ayni_adla_yeni_kurum_ve_urun_acildiysa(self):
        ornekler = self.ornekler()
        kurum = self.sil("kurumlar", ornekler["kurumlar"])["silinen_kod"]
        self.ekle(SAHIP, "crm/kurumlar", {"alanlar": {"ad": "Silinecek Kurum", "sektor": "Mobilya", "sehir": "Bursa", "sahip_kodu": "istoc-cozum-05"}})
        self.geri_gelmez(kurum, "Bu adla")
        urun = self.sil("urunler", ornekler["urunler"])["silinen_kod"]
        yeni = self.ekle(SAHIP, "crm/urunler", {"alanlar": {"ad": "Silinecek ürün", "birim_fiyat": 10, "kdv_yuzdesi": 20}})
        # Silinen ürünün kodu başka ürüne verilmez.
        self.assertNotEqual(yeni["kod"], ornekler["urunler"])
        self.geri_gelmez(urun, "Bu adla")

    def test_gorunmeyen_kurumun_ayni_adi_geri_almayi_durdurmaz_ve_sizmaz(self):
        kod = self.ornekler()["kurumlar"]
        silinen = self.sil("kurumlar", kod)["silinen_kod"]
        frappe.set_user("Administrator")
        frappe.get_doc({"doctype": "CRM Organization", "organization_name": "Silinecek Kurum", "sp_sahip": self.sahip2}).insert()
        self.assertIsNone(self.listede(silinen)["engel"])
        self.geri_al(silinen)
        self.assertEqual(self.ayrinti("kurumlar", kod)["ad"], f"Silinecek Kurum ({kod})")

    def test_ayni_anahtarli_satir_varsa_409_doner(self):
        silinen = self.sil("adaylar", "ADY-0002")["silinen_kod"]
        hata = pymysql.err.IntegrityError(1062, "Duplicate entry")
        with patch.object(silme_deposu, "geri_yaz", side_effect=hata):
            self.assertEqual(self.geri_al(silinen, beklenen=409)["kod"], "geri-alinamaz")
        self.geri_al(silinen)

    def test_adi_degisen_kurumun_silinen_firsati_yeni_ada_baglanir(self):
        silinen = self.sil("firsatlar", "FRS-0009")["silinen_kod"]
        eski = frappe.db.get_value("CRM Organization", {"sp_kod": "KRM-0007"})
        frappe.set_user("Administrator")
        frappe.rename_doc("CRM Organization", eski, "Yeni Bozkurt", force=True, show_alert=False)
        self.geri_al(silinen)
        self.assertEqual(frappe.db.get_value("CRM Deal", {"sp_kod": "FRS-0009"}, "organization"), "Yeni Bozkurt")

    def test_silinen_urunu_kullanan_teklif_once_urunu_ister(self):
        urun = frappe.db.get_value("SP CRM Teklif Kalemi", {"parent": "TKL-0002"}, "urun")
        teklif = self.sil("teklifler", "TKL-0002")["silinen_kod"]
        frappe.db.delete("SP CRM Teklif Kalemi", {"urun": urun})
        silinen_urun = self.sil("urunler", urun)["silinen_kod"]
        self.geri_gelmez(teklif, "Önce")
        self.geri_al(silinen_urun)
        self.geri_al(teklif)


class TestVeri(SilmeTesti):
    def test_saklanan_veri_json_olur_ve_her_satirin_tablosunu_tasir(self):
        kod = self.sil("adaylar", "ADY-0002")["silinen_kod"]
        veri = json.loads(frappe.db.get_value(silme_deposu.TABLO, kod, "veri"))
        self.assertEqual(veri["satirlar"][0]["tablo"], "CRM Lead")
        self.assertIn("FCRM Note", {s["tablo"] for s in veri["satirlar"]})
        self.assertFalse(IZLER & {s["tablo"] for s in veri["satirlar"]})
