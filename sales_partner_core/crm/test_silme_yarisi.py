"""Aynı anda gelen silme, geri alma ve ekleme isteklerinin testleri. Her istek kendi veritabanı bağlantısıyla çalışır.

Kabul cümlesi: İki istekten yalnız biri başarır. Silinen kaydın notu, görevi ya da dosyası geride kalmaz.

Öteki testler tek bağlantıda çalışır ve kilidi deneyemez. Bu testler kayıtları kesinleştirir ve sonunda siler.
"""

import threading
import time
from unittest.mock import patch

import frappe

from sales_partner_core.baglam import ApiHatasi, ayni_anda_yazmaya_izin_ver
from sales_partner_core.crm import (
    baglanti, eposta, erpnext_randevu, gelen_eposta, gorusme_sonucu, hizli_kayit, kayitlar, proje_izni, silme, silme_deposu, yazi_duzeltme,
)  # fmt: skip
from sales_partner_core.crm.test_crm import BUGUN, SAHIP, CrmTesti
from sales_partner_core.crm.test_kisa_eposta import kisa
from sales_partner_core.crm.test_teklif_yarisi import yeniden_dene
from sales_partner_core.crm.yetki import crm_baglami

BEKLEME = 1.5
# ERPNext kaydı ilk kez yazılırken birçok dosya yüklenir. O iş kilidini bu sürede alır.
UZUN_BEKLEME = 5
# Testin yazdığı satırların tabloları. Yeni satırlar testten önceki adlarla karşılaştırılıp silinir.
TABLOLAR = (
    "CRM Lead", "FCRM Note", "CRM Task", "ToDo", "SP CRM Hareket", "SP CRM Denetim", "SP CRM Bildirim", "SP CRM Son Bakilan",
    "SP CRM Silinen Kayit", "Comment", "Version", "Notification Log", "CRM Notification", "CRM Status Change Log",
    "SP Eposta Gonderimi", "Communication", "Communication Link", "Email Queue", "Email Queue Recipient", "Event", "Appointment",
)  # fmt: skip


class TestSilmeYarisi(CrmTesti):
    def setUp(self):
        super().setUp()
        self.seriler = frappe.db.sql("select name, current from `tabSeries`")
        self.eskiler = {tablo: set(frappe.get_all(tablo, pluck="name", limit=0)) for tablo in TABLOLAR if frappe.db.table_exists(tablo)}
        self.addCleanup(self.temizle)
        alanlar = {"ad": "Yarış Adayı", "kurum_adi": "Yarış Mobilya", "eposta": "yaris@ornek.test", "kaynak": "fuar"}
        self.kod = kayitlar.aday_ekle(self.b, {"alanlar": alanlar})["aday"]["kod"]
        self.yeni_not()
        frappe.db.commit()

    def tearDown(self):
        frappe.set_user("Administrator")
        proje_izni.onbellegi_temizle()

    def temizle(self):
        yeniden_dene(self._temizle)

    def yeniler(self, tablo: str) -> list[str]:
        """Testin yazdığı satırlar. Zamana bakılmaz: sanal makine saatini geri alabilir."""
        return sorted(set(frappe.get_all(tablo, pluck="name", limit=0)) - self.eskiler[tablo])

    def _temizle(self):
        frappe.db.rollback()
        frappe.set_user("Administrator")
        for tablo in self.eskiler:
            if yeniler := self.yeniler(tablo):
                frappe.db.delete(tablo, {"name": ("in", yeniler)})
        for ad, sayi in self.seriler:
            frappe.db.sql("update `tabSeries` set current = %s where name = %s", (sayi, ad))
        frappe.db.commit()

    def yeni_not(self):
        frappe.set_user(SAHIP)
        return kayitlar.not_ekle(crm_baglami(), {"kayit_turu": "aday", "kayit_kodu": self.kod, "metin": "Yarış notu."})

    def sil(self):
        frappe.set_user(SAHIP)
        surum = kayitlar.aday_getir(crm_baglami(), self.kod)["aday"]["surum"]
        return silme.sil(crm_baglami(), "adaylar", self.kod, surum)

    def geri_al(self):
        frappe.set_user(SAHIP)
        return silme.geri_al(crm_baglami(), self.silinen_kod)

    def birlikte(self, ilk, ikinci, durak: tuple, sonra: bool = False, bekleme: float = BEKLEME) -> list:
        """`ilk` iş `durak` işlevinde bekler. O sırada `ikinci` iş başlar. İki işin sonucu sırayla döner.

        `durak` (modül, işlev adı) ikilisidir. `sonra` doğruysa iş, işlev bittikten sonra bekler.
        """
        modul, ad = durak
        site, sonuclar, durdu = frappe.local.site, [None, None], threading.Event()
        gercek, ilk_is = getattr(modul, ad), {}

        def bekleyen(*girdi, **adli):
            if threading.get_ident() != ilk_is.get("kimlik") or durdu.is_set():
                return gercek(*girdi, **adli)
            deger = gercek(*girdi, **adli) if sonra else None
            durdu.set()
            time.sleep(bekleme)
            return deger if sonra else gercek(*girdi, **adli)

        def calis(sira, is_):
            try:
                frappe.init(site=site)
                frappe.connect()
                frappe.conf.sp_bugun = BUGUN
                frappe.conf.sp_varsayilan_proje = None
                frappe.flags.in_test = True
                ayni_anda_yazmaya_izin_ver()
                frappe.db.commit()
                if sira == 0:
                    ilk_is["kimlik"] = threading.get_ident()
                else:
                    durdu.wait(20)
                try:
                    sonuclar[sira] = is_()
                    frappe.db.commit()
                except ApiHatasi as hata:
                    frappe.db.rollback()
                    sonuclar[sira] = (hata.durum, hata.kod)
                except (frappe.QueryDeadlockError, frappe.QueryTimeoutError):
                    # Yönlendirici bu hatada işlemi geri alır ve 409 verir: `rest.calistir`.
                    frappe.db.rollback()
                    sonuclar[sira] = (409, "kayit-mesgul")
            except Exception as hata:  # noqa: BLE001
                sonuclar[sira] = hata
            finally:
                # İş durağa varmadan biterse öteki iş beklemez.
                durdu.set()
                frappe.destroy()

        with patch.object(modul, ad, bekleyen):
            isler = [threading.Thread(target=calis, args=x) for x in enumerate((ilk, ikinci))]
            for i in isler:
                i.start()
            for i in isler:
                i.join(40)
        self.assertFalse([i.name for i in isler if i.is_alive()], "İş 40 saniyede bitmedi.")
        for sonuc in sonuclar:
            if isinstance(sonuc, Exception):
                raise sonuc
        frappe.db.commit()
        return sonuclar

    def test_iki_silmeden_ve_iki_geri_almadan_biri_409_alir(self):
        ilk, ikinci = self.birlikte(self.sil, self.sil, (silme_deposu, "sakla"))
        self.assertEqual(ilk["ad"], "Yarış Adayı")
        self.assertEqual(ikinci, (409, "surum-eski"))
        self.assertEqual(frappe.db.count(silme_deposu.TABLO, {"kod": self.kod}), 1)
        self.silinen_kod = ilk["silinen_kod"]
        ilk, ikinci = self.birlikte(self.geri_al, self.geri_al, (silme_deposu, "geri_yaz"))
        self.assertEqual([ilk["tur"], ilk["kod"]], ["adaylar", self.kod])
        self.assertEqual(ikinci, (409, "geri-alinamaz"))
        self.assertEqual(frappe.db.count("CRM Lead", {"sp_kod": self.kod}), 1)

    def test_silinirken_eklenen_not_geride_kalmaz(self):
        ilk, ikinci = self.birlikte(self.sil, self.yeni_not, (silme_deposu, "sakla"))
        self.assertEqual(ikinci, (404, "kayit-yok"))
        self.assertEqual(len(self.yeniler("FCRM Note")), 0)

    def test_silinirken_yazilan_gorusme_randevu_ve_eposta_geride_kalmaz(self):
        """Bu işler görev, olay, gönderim ve ileti satırı yazar. Silinen adaya hiçbiri yazılamaz."""

        def b():
            frappe.set_user(SAHIP)
            return crm_baglami()

        aday = frappe.db.get_value("CRM Lead", {"sp_kod": self.kod})
        hedef = {"tur": "aday", "tablo": "CRM Lead", "ad": aday, "kod": self.kod, "sahip": SAHIP, "musteri": "Yarış", "gecmise_yaz": True, "alicilar": [SAHIP]}
        ileti = frappe._dict(name="yaris-iletisi", subject="Yanıt")
        isler = {
            "gorusme": lambda: gorusme_sonucu.kaydet(b(), self.kod, {"takip_tarihi": "2026-11-25", "not": "x", "gorusme_turu": "arama"}),
            "randevu": lambda: hizli_kayit.randevu_ver(b(), self.kod, "yaris-randevu-0001", {"tur": "ziyaret", "tarih": "2026-11-19", "saat": "15:30"}),
            "eposta": lambda: eposta.gonder(b(), kisa(kayit_kodu=self.kod)),
            "gelen": lambda: gelen_eposta._yaz(ileti, hedef),
        }
        for ad, is_ in isler.items():
            with self.subTest(is_=ad):
                ilk, ikinci = self.birlikte(self.sil, is_, (silme_deposu, "sakla"))
                self.assertEqual(ikinci, None if ad == "gelen" else (404, "kayit-yok"))
                for tablo, alan in (
                    ("CRM Task", "reference_docname"), ("SP CRM Hareket", "belge_adi"), ("SP Eposta Gonderimi", "belge_adi"),
                    ("Communication", "reference_name"), ("Email Queue", "reference_name"),
                ):  # fmt: skip
                    self.assertEqual(frappe.db.count(tablo, {alan: aday}), 0, tablo)
                self.assertEqual(frappe.db.count("SP CRM Bildirim", {"kayit_kodu": self.kod}), 0)
                self.silinen_kod = ilk["silinen_kod"]
                self.geri_al()
                frappe.db.commit()

    def test_eposta_giderken_silme_beklemez_ve_nedenini_soyler(self):
        """Gönderen iş satırı kilitli tutar. Silme o işi beklemez ve hiçbir satıra dokunmaz."""
        frappe.set_user(SAHIP)
        kod = eposta.gonder(crm_baglami(), kisa(kayit_kodu=self.kod))["kod"]
        # Kullanıcı kaydı e-posta gitmeden önce açtı.
        surum = kayitlar.aday_getir(crm_baglami(), self.kod)["aday"]["surum"]
        frappe.set_user("Administrator")
        frappe.db.commit()

        def sil():
            frappe.set_user(SAHIP)
            return silme.sil(crm_baglami(), "adaylar", self.kod, surum)

        _, silme_sonucu = self.birlikte(lambda: eposta.mailgun_ile_gonder(kod), sil, (eposta, "ayar_belgesi"))
        self.assertEqual(silme_sonucu, (409, "gonderim-suruyor"))
        self.assertTrue(frappe.db.exists("CRM Lead", {"sp_kod": self.kod}))
        self.assertTrue(frappe.db.exists("SP Eposta Gonderimi", kod))

    def test_not_eklenirken_silinen_kayit_o_notu_da_goturur(self):
        ilk, ikinci = self.birlikte(self.yeni_not, self.sil, (kayitlar, "ust_kaydi_kilitle"), sonra=True)
        self.assertEqual([ilk["metin"], ikinci["ad"]], ["Yarış notu.", "Yarış Adayı"])
        self.assertEqual(len(self.yeniler("FCRM Note")), 0)
        self.silinen_kod = ikinci["silinen_kod"]
        self.geri_al()
        frappe.db.commit()
        # Kurulumda yazılan not ile yarışta yazılan not birlikte döner.
        self.assertEqual(len(self.yeniler("FCRM Note")), 2)

    def test_not_geri_gelirken_silinen_aday_o_notu_da_goturur(self):
        frappe.set_user(SAHIP)
        kod = frappe.db.get_value("FCRM Note", self.yeniler("FCRM Note")[0], "sp_kod")
        self.silinen_kod = silme.not_sil(crm_baglami(), kod, None)["silinen_kod"]
        frappe.db.commit()
        ilk, ikinci = self.birlikte(self.geri_al, self.sil, (silme_deposu, "dislari_kilitle"), sonra=True)
        self.assertEqual([ilk["kod"], ikinci["ad"]], [kod, "Yarış Adayı"])
        self.assertEqual(len(self.yeniler("FCRM Note")), 0)

    def test_silinirken_duzeltilen_notun_yeni_metni_saklanir(self):
        frappe.set_user(SAHIP)
        n = kayitlar.aday_getir(crm_baglami(), self.kod)["notlar"][0]

        def duzelt():
            frappe.set_user(SAHIP)
            return yazi_duzeltme.not_guncelle(crm_baglami(), n["kod"], {"metin": "Yeni metin.", "surum": n["surum"]})

        ilk, ikinci = self.birlikte(duzelt, self.sil, (yazi_duzeltme, "denetim_yaz"))
        self.assertEqual([ilk["metin"], ikinci["ad"]], ["Yeni metin.", "Yarış Adayı"])
        self.silinen_kod = ikinci["silinen_kod"]
        self.geri_al()
        self.assertEqual(kayitlar.aday_getir(crm_baglami(), self.kod)["notlar"][0]["metin"], "Yeni metin.")
        frappe.db.commit()

    # --- Kilitlenme -----------------------------------------------------------------------

    def randevulu(self) -> str:
        """Adaya randevu verir. ERPNext'teki kaydın adını döner."""
        if not erpnext_randevu.kurulu():
            self.skipTest("ERPNext bu sitede kurulu değil.")
        frappe.set_user(SAHIP)
        hizli_kayit.randevu_ver(crm_baglami(), self.kod, f"yaris-{frappe.generate_hash(length=12)}", {"tur": "ziyaret", "tarih": "2026-11-19", "saat": "15:30"})
        self.surumu = kayitlar.aday_getir(crm_baglami(), self.kod)["aday"]["surum"]
        frappe.set_user("Administrator")
        frappe.db.commit()
        self.aday = frappe.db.get_value("CRM Lead", {"sp_kod": self.kod})
        return frappe.db.get_value("Appointment", {"party": self.aday}, "name")

    def agir_is(self) -> None:
        """Veritabanı kilitlenmede az satır yazan işi geri alır. Bu satırlar geri alınan işi belirler."""
        an = frappe.utils.now_datetime()
        frappe.db.bulk_insert("Version", ["name", "creation"], [(f"yaris-{frappe.generate_hash(length=10)}", an) for _ in range(500)])

    def yerinde_ya_da_arsivde(self) -> None:
        """Aday, görevi ve notu ya tabloda durur ya da arşivdedir. İkisi birden ya da hiçbiri olmaz."""
        yerinde = frappe.db.count("CRM Lead", {"sp_kod": self.kod})
        arsiv = frappe.get_all(silme_deposu.TABLO, filters={"kod": self.kod, "geri_alindi": 0}, pluck="veri")
        self.assertEqual(yerinde + len(arsiv), 1, "Kayıt kayboldu ya da iki yerde.")
        if arsiv:
            tablolar = [s["tablo"] for s in silme_deposu.veriyi_oku(arsiv[0])["satirlar"]]
        else:
            tablolar = [t for t in ("FCRM Note", "CRM Task") for _ in range(frappe.db.count(t, {"reference_docname": self.aday}))]
        self.assertIn("FCRM Note", tablolar)
        self.assertIn("CRM Task", tablolar)

    def silme_kilitlenir(self) -> None:
        """Silme önce görevi, sonra randevuyu kilitler. ERPNext önce randevuyu, sonra görevi kilitler."""
        randevu = self.randevulu()

        def sil():
            frappe.set_user(SAHIP)
            return silme.sil(crm_baglami(), "adaylar", self.kod, self.surumu)

        def erpnext():
            frappe.set_user("Administrator")
            self.agir_is()
            belge = frappe.get_doc("Appointment", randevu)
            belge.scheduled_time = "2026-11-19 16:30:00"
            belge.save()
            return "yazildi"

        ilk, ikinci = self.birlikte(sil, erpnext, (silme_deposu, "tazele"), sonra=True, bekleme=UZUN_BEKLEME)
        self.yerinde_ya_da_arsivde()
        self.assertEqual([ilk, ikinci], [(409, "kayit-mesgul"), "yazildi"])
        self.assertTrue(frappe.db.exists("CRM Lead", self.aday))

    def test_silme_ile_erpnext_kilitlenirse_kayit_kaybolmaz(self):
        self.silme_kilitlenir()
        # Kilit kalkınca aynı silme başarır.
        self.sil()
        frappe.db.commit()
        self.yerinde_ya_da_arsivde()

    def test_kancanin_yukselttigi_kilitlenme_tek_basina_korur(self):
        """Birinci koruma: `erpnext_randevu._guvenli` kilitlenmeyi yutmaz. İkinci koruma bu testte kapalıdır."""
        with (
            patch.object(silme_deposu, "islemi_dogrula", lambda: None),
            patch.object(silme_deposu, "_arsivi_dogrula", lambda *_: None),
        ):
            self.silme_kilitlenir()

    def test_islem_denetimi_tek_basina_korur(self):
        """İkinci koruma: kanca kilitlenmeyi yutsa da silme bütünlüğü denetler. Birinci koruma bu testte kapalıdır."""
        yutulan = []

        def yutan(is_, gorev):
            frappe.db.savepoint(erpnext_randevu.NOKTA)
            try:
                is_()
            except Exception as hata:  # noqa: BLE001
                yutulan.append(type(hata))
                baglanti.hatayi_kaydet(erpnext_randevu.NOKTA, "Deneme", gorev)

        with patch.object(erpnext_randevu, "_guvenli", yutan):
            self.silme_kilitlenir()
        self.assertEqual(yutulan, [frappe.QueryDeadlockError])

    def test_geri_alma_ile_erpnext_kilitlenirse_gorev_kaybolmaz(self):
        """Geri alma önce adayı, sonra randevuyu kilitler. Öteki iş önce randevuyu yazar, sonra adayı ister."""
        randevu = self.randevulu()
        frappe.set_user(SAHIP)
        gorev = frappe.db.get_value("CRM Task", {"sp_randevu": randevu}, "sp_kod")
        surum = next(g["surum"] for g in kayitlar.aday_getir(crm_baglami(), self.kod)["gorevler"] if g["kod"] == gorev)
        self.silinen_kod = silme.sil(crm_baglami(), "gorevler", gorev, surum)["silinen_kod"]
        frappe.set_user("Administrator")
        frappe.db.commit()

        def erpnext():
            frappe.set_user("Administrator")
            self.agir_is()
            belge = frappe.get_doc("Appointment", randevu)
            belge.customer_details = "ERPNext notu"
            belge.save()
            kayitlar.kaydi_kilitle("CRM Lead", self.aday)
            return "yazildi"

        def bir_yerde() -> bool:
            """Görev tablodaysa doğru, yalnız arşivdeyse yanlış döner. İkisi de değilse test düşer."""
            yerinde = bool(frappe.db.exists("CRM Task", {"sp_kod": gorev}))
            veri = silme_deposu.veriyi_oku(frappe.db.get_value(silme_deposu.TABLO, self.silinen_kod, "veri"))
            self.assertNotEqual(yerinde, bool(veri), "Görev kayboldu ya da iki yerde.")
            return yerinde

        ilk, ikinci = self.birlikte(self.geri_al, erpnext, (silme_deposu, "geri_yaz"), sonra=True, bekleme=UZUN_BEKLEME)
        self.assertFalse(bir_yerde())
        self.assertEqual([ilk, ikinci], [(409, "kayit-mesgul"), "yazildi"])
        self.geri_al()
        frappe.db.commit()
        self.assertTrue(bir_yerde())

    def test_kanca_islemi_bitirirse_silme_ve_geri_alma_durur(self):
        """Başka bir uygulamanın kancası hatayı yutup işlemi geri alabilir ya da yarıda kesinleştirebilir."""
        self.aday = frappe.db.get_value("CRM Lead", {"sp_kod": self.kod})
        frappe.set_user(SAHIP)
        kayitlar.gorev_ekle(crm_baglami(), {"kayit_turu": "aday", "kayit_kodu": self.kod, "alanlar": {"baslik": "Arayın.", "bitis_tarihi": "2026-11-20"}})
        frappe.db.commit()
        for bitir in ("rollback", "commit"):
            with self.subTest(bitir=bitir):

                def kanca(*_, **__):
                    getattr(frappe.db, bitir)()

                # Frappe 16 kancaları bir kez yükler. Bu yüzden kancalardan hemen sonra çalışan adım değiştirilir.
                bul = silme_deposu.kopanlari_bul
                with patch.object(silme_deposu, "kopanlari_bul", lambda satirlar: (kanca(), bul(satirlar))[1]), self.assertRaises(ApiHatasi) as hata:
                    self.sil()
                self.assertEqual([hata.exception.durum, hata.exception.kod], [409, "kayit-mesgul"])
                frappe.db.rollback()
                self.assertTrue(frappe.db.exists("CRM Lead", self.aday))
                self.assertEqual(frappe.db.count("FCRM Note", {"reference_docname": self.aday}), 1)
                self.silinen_kod = self.sil()["silinen_kod"]
                frappe.db.commit()
                with patch.object(baglanti, "gorev_degisti", kanca), self.assertRaises(ApiHatasi) as hata:
                    self.geri_al()
                self.assertEqual([hata.exception.durum, hata.exception.kod], [409, "kayit-mesgul"])
                frappe.db.rollback()
                veri = frappe.db.get_value(silme_deposu.TABLO, self.silinen_kod, "veri")
                self.assertTrue(veri)
                if bitir == "rollback":
                    self.geri_al()
                    frappe.db.commit()
                    self.assertTrue(frappe.db.exists("CRM Lead", self.aday))

    def test_arama_dizini_ve_sifreli_alan_geri_gelir(self):
        """Bu iki tablonun adı `tab` ile başlamaz. Satırları kayıtla gider ve kayıtla döner."""
        ad = frappe.db.get_value("CRM Lead", {"sp_kod": self.kod})
        frappe.db.sql("insert into `__Auth` (doctype, name, fieldname, password, encrypted) values ('CRM Lead', %s, 'deneme', 'x', 1)", (ad,))
        frappe.db.sql("insert into `__global_search` (doctype, name, title, content) values ('CRM Lead', %s, 'Yarış', 'Yarış')", (ad,))
        frappe.db.commit()

        def say() -> list[int]:
            return [frappe.db.sql(f"select count(*) from `{t}` where doctype = 'CRM Lead' and name = %s", (ad,))[0][0] for t in ("__Auth", "__global_search")]

        try:
            self.silinen_kod = self.sil()["silinen_kod"]
            # Dizin satırı geri alınamaz. Bu yüzden ancak işlem kesinleşince silinir.
            self.assertEqual(say(), [0, 1])
            frappe.db.commit()
            self.assertEqual(say(), [0, 0])
            self.geri_al()
            # Dizin satırı ancak işlem kesinleşince yazılır.
            self.assertEqual(say(), [1, 0])
            frappe.db.commit()
            self.assertEqual(say(), [1, 1])
        finally:
            for tablo in ("__Auth", "__global_search"):
                frappe.db.sql(f"delete from `{tablo}` where doctype = 'CRM Lead' and name = %s", (ad,))
            frappe.db.commit()

    def test_gelen_eposta_ile_gonderen_is_kilitlenmez(self):
        """İki iş de önce gönderimi, sonra adayı kilitler. Müşteriye giden e-postanın sonucu kaybolmaz."""
        frappe.set_user(SAHIP)
        kod = eposta.gonder(crm_baglami(), kisa(kayit_kodu=self.kod))["kod"]
        frappe.set_user("Administrator")
        frappe.db.commit()
        aday = frappe.db.get_value("CRM Lead", {"sp_kod": self.kod})
        hedef = {"tur": "aday", "tablo": "CRM Lead", "ad": aday, "kod": self.kod, "sahip": SAHIP, "musteri": "Yarış", "gecmise_yaz": True, "alicilar": [SAHIP]}

        def gonderen():
            kayit = frappe.get_doc("SP Eposta Gonderimi", kod, for_update=True)
            eposta.durumu_yaz(kayit, "gonderildi", "Gitti.")
            # Gönderen iş sonucu yazarken adayı da kilitler.
            return kayitlar.kaydi_kilitle("CRM Lead", aday)

        def gelen():
            self.agir_is()
            return gelen_eposta._yaz(frappe._dict(name="yaris-iletisi-2", subject="Yanıt"), hedef)

        ilk, ikinci = self.birlikte(gonderen, gelen, (eposta, "durumu_yaz"), bekleme=UZUN_BEKLEME)
        self.assertEqual([ilk, ikinci], [True, None])
        self.assertEqual(frappe.db.get_value("SP Eposta Gonderimi", kod, "durum"), "gonderildi")

    def test_kurum_degisikligi_yalniz_kendi_teklifinin_gonderimini_bekletir(self):
        """Teklifin gönderimleri indeksten kilitlenir. Dolu satır beklenmez, istek hemen 409 alır."""
        teklif = frappe._dict(name="YARIS-TEKLIF", durum="taslak")
        for ad in (teklif.name, "BASKA-TEKLIF"):
            kayit = frappe.get_doc({"doctype": "SP Eposta Gonderimi", "teklif": ad, "durum": "hata"})
            kayit.flags.ignore_validate = kayit.flags.ignore_mandatory = kayit.flags.ignore_links = True
            kayit.db_insert()
        frappe.db.commit()

        def gonderen(ad):
            frappe.db.get_values("SP Eposta Gonderimi", {"teklif": ad}, "name", for_update=True, order_by=None)
            # Durak. İş kilidi tutarken burada bekler.
            return kayitlar.posta_alani({})

        def degistir():
            basla = time.monotonic()
            try:
                return kayitlar._teklif_gitti([teklif], kilitle=True)
            finally:
                self.assertLess(time.monotonic() - basla, 1)

        for ad, beklenen in (("BASKA-TEKLIF", False), (teklif.name, (409, "kayit-mesgul"))):
            with self.subTest(ad=ad):
                sonuc = self.birlikte(lambda ad=ad: gonderen(ad), degistir, (kayitlar, "posta_alani"))[1]
                self.assertEqual(sonuc, beklenen)
