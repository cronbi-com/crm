"""Görevi yerinde bitirme, erteleme ve düzenleme testleri.

Çalıştırma: `bench --site sales-partner.localhost run-tests --skip-before-tests --module sales_partner_core.crm.test_gorev_islemleri`

Kabul cümleleri:
- Görev yarına ya da haftaya ertelenir. Görevin adı, günü ve hatırlatması formla değişir. Saat korunur.
- Pano aynı kuralı kullanır: "Bugün" ve "Sonra" sütunu görevin gününü değiştirir. Geçmiş güne taşıma reddedilir.
- Günü değişen görev yeni gününde yeniden hatırlatılır.
- Son görev bitince yanıt sıradaki takip görevini önerir. Kapanan kayıtta öneri yoktur.
- Müşteriyle verilen randevunun günü görevden değişmez.
- "Bugün" satırı görevin kodunu, sürümünü ve kaydın telefonunu taşır.
- Muhasebe yazamaz. Başka ortağın ve başka projenin görevi 404 döner. Eski sürüm 409 döner.

Zaman 18 Kasım 2026 Çarşamba günü saat 10:00 olur. Her istek gerçek yönlendiriciden geçer.
"""

import datetime

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm import bildirim, bugun
from sales_partner_core.crm.test_bugun_dashboard import DIGER_ORTAK, OzetTesti
from sales_partner_core.crm.test_crm import MUHASEBE, ORTAK, SAHIP
from sales_partner_core.crm.test_proje_yalitimi import YalitimTesti

GECIKEN = "GRV-0002"


class GorevYardimcisi:
    def gorev(self, kullanici: str, kod: str) -> dict:
        frappe.set_user(kullanici)
        _, govde, _ = sinama.cagir("GET", "crm/gorevler")
        return next(g for g in govde["gorevler"] if g["kod"] == kod)

    def degistir(self, kullanici: str, kod: str, /, surum: str | None = None, **istek) -> tuple[int, dict]:
        surum = surum or str(frappe.db.get_value("CRM Task", {"sp_kod": kod}, "modified"))
        frappe.set_user(kullanici)
        durum, govde, _ = sinama.cagir("PATCH", f"crm/gorevler/{kod}", {"surum": surum, **istek})
        return durum, govde


class TestGorevGunu(GorevYardimcisi, OzetTesti):
    def test_gorev_yarina_ve_haftaya_ertelenir(self):
        durum, yarin = self.degistir(ORTAK, GECIKEN, ertele="yarin")
        self.assertEqual([durum, yarin["bitis_tarihi"], yarin["zaman"], yarin["durum"]], [200, "2026-11-19", "sonra", "acik"])
        durum, haftaya = self.degistir(ORTAK, GECIKEN, surum=yarin["surum"], ertele="haftaya")
        self.assertEqual([durum, haftaya["bitis_tarihi"]], [200, "2026-11-25"])
        cumle = frappe.get_all("SP CRM Denetim", fields=["cumle"], order_by="creation desc, name desc", limit=1)[0].cumle
        self.assertIn("görevinin gününü 25 Kasım 2026 Çarşamba yaptı.", cumle)

    def test_gorev_listesi_telefonu_tasir(self):
        telefon = frappe.db.get_value("CRM Lead", {"sp_kod": self.gorev(ORTAK, GECIKEN)["kayit_kodu"]}, "mobile_no")
        self.assertTrue(telefon)
        for yol, sorgu in (("crm/gorevler", {}), ("crm/gorevler", {"sayfa": "1", "sayfa_boyutu": "50"})):
            _, govde, _ = sinama.cagir("GET", yol, sorgu=sorgu)
            satir = next(g for g in govde["gorevler"] if g["kod"] == GECIKEN)
            self.assertEqual([satir["arama_telefonu"], satir["ertelenebilir"]], [telefon, True])
        _, yeni = self.degistir(ORTAK, GECIKEN, ertele="yarin")
        self.assertEqual(yeni["arama_telefonu"], telefon)

    def test_erteleme_saati_korur(self):
        frappe.db.set_value("CRM Task", {"sp_kod": GECIKEN}, "due_date", "2026-11-18 14:30:00")
        durum, _ = self.degistir(ORTAK, GECIKEN, ertele="yarin")
        self.assertEqual(durum, 200)
        self.assertEqual(
            frappe.db.get_value("CRM Task", {"sp_kod": GECIKEN}, "due_date"), datetime.datetime(2026, 11, 19, 14, 30)
        )

    def test_gorev_formla_duzenlenir(self):
        alanlar = {"baslik": "Fiyat listesini yeniden gönderin.", "bitis_tarihi": "2026-11-20", "hatirlatma": False}
        durum, yeni = self.degistir(ORTAK, GECIKEN, alanlar=alanlar)
        self.assertEqual(durum, 200)
        self.assertEqual({a: yeni[a] for a in alanlar}, alanlar)
        # Aynı bilgiyi göndermek sürümü değiştirmez.
        durum, ayni = self.degistir(ORTAK, GECIKEN, surum=yeni["surum"], alanlar=alanlar)
        self.assertEqual([durum, ayni["surum"]], [200, yeni["surum"]])

    def test_bozuk_istek_400_doner(self):
        for istek, kod in (
            ({"ertele": "aya"}, "erteleme-gecersiz"),
            ({"alanlar": {"baslik": "", "bitis_tarihi": "2026-11-20"}}, "alan-gecersiz"),
            ({"alanlar": {"baslik": "Arayın.", "bitis_tarihi": "yarın"}}, "alan-gecersiz"),
            ({"ertele": "yarin", "durum": "tamamlandi"}, "istek-gecersiz"),
            ({}, "durum-gecersiz"),
        ):
            durum, govde = self.degistir(ORTAK, GECIKEN, **istek)
            self.assertEqual([istek, durum, govde["kod"]], [istek, 400, kod])
        self.assertEqual(self.gorev(ORTAK, GECIKEN)["bitis_tarihi"], "2026-11-16")

    def test_yetkisiz_eski_surum_ve_baskasinin_gorevi(self):
        for istek in ({"ertele": "yarin"}, {"alanlar": {"baslik": "Arayın.", "bitis_tarihi": "2026-11-20"}}, {"grup": "bugun"}):
            self.assertEqual(self.degistir(MUHASEBE, GECIKEN, **istek)[0], 403)
            self.assertEqual(self.degistir(DIGER_ORTAK, GECIKEN, **istek)[0], 404)
            durum, govde = self.degistir(ORTAK, GECIKEN, surum="eski", **istek)
            self.assertEqual([durum, govde["kod"]], [409, "surum-eski"])

    def test_tamamlanan_gorev_ertelenmez(self):
        durum, biten = self.degistir(ORTAK, GECIKEN, durum="tamamlandi")
        self.assertEqual(durum, 200)
        durum, govde = self.degistir(ORTAK, GECIKEN, surum=biten["surum"], ertele="yarin")
        self.assertEqual([durum, govde["kod"]], [409, "gorev-tamamlandi"])

    def test_pano_sutunu_gorevin_gununu_degistirir(self):
        durum, sonra = self.degistir(ORTAK, GECIKEN, grup="sonra")
        self.assertEqual([durum, sonra["bitis_tarihi"]], [200, "2026-11-19"])
        durum, bugun = self.degistir(ORTAK, GECIKEN, surum=sonra["surum"], grup="bugun")
        self.assertEqual([durum, bugun["bitis_tarihi"]], [200, "2026-11-18"])
        durum, govde = self.degistir(ORTAK, GECIKEN, surum=bugun["surum"], grup="gecikti")
        self.assertEqual([durum, govde["kod"]], [409, "gun-gecmis"])

    def test_musteri_randevusunun_gunu_gorevden_degismez(self):
        ad = frappe.db.get_value("CRM Task", {"sp_kod": GECIKEN}, "name")
        frappe.db.set_value(
            "CRM Task", ad, {"sp_durum_gorevi": 1, "sp_durum_grubu": "tanisma", "due_date": "2026-11-18 14:30:00"}
        )
        for istek in ({"ertele": "yarin"}, {"grup": "sonra"}, {"alanlar": {"baslik": "Arayın.", "bitis_tarihi": "2026-11-20"}}):
            durum, govde = self.degistir(ORTAK, GECIKEN, **istek)
            self.assertEqual([durum, govde["kod"]], [409, "randevu-gunu"])
        # Randevu görevi yine tamamlanır.
        self.assertEqual(self.degistir(ORTAK, GECIKEN, durum="tamamlandi")[0], 200)

    def test_gunu_degisen_gorev_yeni_gununde_yeniden_hatirlatilir(self):
        def okunmamis() -> list[str]:
            frappe.set_user(ORTAK)
            _, liste, _ = sinama.cagir("GET", "crm/bildirimler")
            return [x["cumle"] for x in liste["okunmamis"] if "Fiyat listesini" in x["cumle"]]

        self.assertEqual(okunmamis(), ["“Fiyat listesini gönderin.” görevinin günü geçti."])
        self.degistir(ORTAK, GECIKEN, ertele="yarin")
        self.assertEqual(okunmamis(), [])
        self.zaman(datetime.datetime(2026, 11, 19, 9, 0))
        self.assertEqual(okunmamis(), ["“Fiyat listesini gönderin.” görevinin günü bugün."])
        self.assertEqual(bildirim.hatirlatmalari_uret(ORTAK), (0, 0))


class TestSiradakiGorev(GorevYardimcisi, OzetTesti):
    def test_son_gorev_bitince_takip_gorevi_onerilir(self):
        ikinci = self.gorev_ekle(ORTAK, "ADY-0002", "Müşteriyi arayın.", "2026-11-20")
        durum, ilk = self.degistir(ORTAK, GECIKEN, durum="tamamlandi")
        self.assertEqual([durum, ilk["siradaki_onerilir"]], [200, False])
        durum, son = self.degistir(ORTAK, ikinci, durum="tamamlandi")
        self.assertEqual([durum, son["siradaki_onerilir"]], [200, True])
        # Yanlış tamamlanan görev yeniden açılır. O zaman öneri yoktur.
        durum, geri = self.degistir(ORTAK, ikinci, surum=son["surum"], durum="acik")
        self.assertEqual([durum, geri["durum"], geri["siradaki_onerilir"]], [200, "acik", False])

    def test_kapanan_kayitta_takip_gorevi_onerilmez(self):
        surum = self.govde(ORTAK, "crm/adaylar/ADY-0002")["aday"]["surum"]
        self.yaz(ORTAK, "PATCH", "crm/adaylar/ADY-0002", {"durum": "kayip", "surum": surum}, 200)
        durum, son = self.degistir(ORTAK, GECIKEN, durum="tamamlandi")
        self.assertEqual([durum, son["siradaki_onerilir"]], [200, False])


class TestBugunSatiri(GorevYardimcisi, OzetTesti):
    def satir(self, kullanici: str, bolum: str, anahtar: str) -> dict:
        return next(s for s in self.bolum(kullanici, bolum)["satirlar"] if s["anahtar"] == anahtar)

    def test_gorev_satiri_kodu_surumu_ve_telefonu_tasir(self):
        satir = self.satir(ORTAK, "once", f"gorev-{GECIKEN}")
        gorev = self.gorev(ORTAK, GECIKEN)
        self.assertEqual(
            satir["gorev"],
            {"kod": GECIKEN, "surum": gorev["surum"], "kayit_turu": "aday", "kayit_kodu": "ADY-0002", "ertelenebilir": True},
        )
        self.assertEqual(satir["telefon"], self.govde(ORTAK, "crm/adaylar/ADY-0002")["aday"]["telefon"])
        self.assertTrue(satir["telefon"])
        # Satırdaki sürümle görev bitirilir. Biten görev bölümden çıkar.
        self.assertEqual(self.degistir(ORTAK, GECIKEN, surum=satir["gorev"]["surum"], durum="tamamlandi")[0], 200)
        self.assertNotIn(f"gorev-{GECIKEN}", [s["anahtar"] for s in self.bolum(ORTAK, "once")["satirlar"]])

    def test_randevu_satiri_ertelenemez(self):
        ad = frappe.db.get_value("CRM Task", {"sp_kod": GECIKEN}, "name")
        frappe.db.set_value(
            "CRM Task", ad, {"sp_durum_gorevi": 1, "sp_durum_grubu": "tanisma", "due_date": "2026-11-18 14:30:00"}
        )
        self.assertFalse(self.satir(ORTAK, "isler", f"gorev-{GECIKEN}")["gorev"]["ertelenebilir"])

    def test_telefonu_olmayan_kayitta_telefon_bostur(self):
        frappe.db.set_value("CRM Lead", {"sp_kod": "ADY-0002"}, "mobile_no", None)
        self.assertIsNone(self.satir(ORTAK, "once", f"gorev-{GECIKEN}")["telefon"])

    def test_aramayin_diyen_musteride_numara_bostur_kural_listeyle_aynidir(self):
        listeler = {"aday": ("crm/adaylar", "adaylar"), "firsat": ("crm/firsatlar", "firsatlar"), "kisi": ("crm/kisiler", "kisiler")}

        def karsilastir() -> dict:
            kartlar = {tur: {k["kod"]: k["arama_telefonu"] for k in self.govde(SAHIP, yol)[alan]} for tur, (yol, alan) in listeler.items()}
            gorulen = {}
            for bolum in ("once", "isler", "bekleyenler", "yeniler"):
                for satir in self.bolum(SAHIP, bolum)["satirlar"]:
                    kayit = bugun.baglantidaki_kayit(satir["baglanti"])
                    if kayit and kayit[0] in listeler:
                        self.assertEqual(satir["telefon"], kartlar[kayit[0]][kayit[1]], kayit)
                        gorulen[kayit] = satir["telefon"]
            return gorulen

        once = karsilastir()
        firsatlar = [kod for (tur, kod), no in once.items() if tur == "firsat" and no]
        self.assertTrue(once[("aday", "ADY-0002")])
        self.assertTrue(firsatlar)
        # Aday "Aramayın" dedi. Adayın fırsatı başka numara taşısa da aranmaz.
        aday = frappe.db.get_value("CRM Lead", {"sp_kod": "ADY-0002"})
        frappe.db.set_value("CRM Lead", aday, "sp_arama", "aramayin")
        frappe.db.set_value("CRM Deal", {"sp_kod": firsatlar[0]}, "lead", aday)
        sonra = karsilastir()
        self.assertIsNone(sonra[("aday", "ADY-0002")])
        self.assertIsNone(sonra[("firsat", firsatlar[0])])

    def test_gorev_olmayan_satirda_gorev_bilgisi_bostur(self):
        for bolum in ("once", "isler", "bekleyenler", "yeniler"):
            for satir in self.bolum(SAHIP, bolum)["satirlar"]:
                self.assertEqual([satir["anahtar"], satir["gorev"] is not None], [satir["anahtar"], satir["tur"] == "gorev"])
        for satir in self.bolum(SAHIP, "para")["satirlar"]:
            self.assertEqual([satir["gorev"], satir["telefon"]], [None, None])


class TestGorevYalitimi(GorevYardimcisi, YalitimTesti):
    def test_baska_projenin_gorevi_404_doner(self):
        for istek in ({"ertele": "yarin"}, {"durum": "tamamlandi"}, {"alanlar": {"baslik": "A", "bitis_tarihi": "2026-11-20"}}):
            for kullanici in self.oteki_kullanicilar():
                self.assertEqual(self.degistir(kullanici, GECIKEN, **istek)[0], 404)

    def oteki_kullanicilar(self) -> list[str]:
        return [self.ikinci["sahip"], self.ikinci["ortak"]]
