"""Aynı anda gelen iki isteğin testleri. Her istek kendi veritabanı bağlantısıyla çalışır.

Kabul cümlesi: Müşterinin okuduğu belge ile teklifin içindeki paketler hiçbir zaman ayrışmaz.

Öteki testler tek bağlantıda çalışır ve kilidi deneyemez. Bu testler kayıtları kesinleştirir ve sonunda siler.
E-posta kuyruğuna hiçbir şey yazılmaz. Kuyruk işlevi testte boş bir işlevle değiştirilir.
"""

import threading
import time
from unittest.mock import MagicMock, patch

import frappe

from sales_partner_core.baglam import ApiHatasi, ayni_anda_yazmaya_izin_ver
from sales_partner_core.crm import eposta, eposta_sonucu, proje_izni, teklif, teklif_baglantisi, teklif_islemleri, teklif_onayi
from sales_partner_core.crm.test_crm import BUGUN, ORTAK, CrmTesti, teklif_postasi
from sales_partner_core.crm.test_teklif_degisikligi import secenekli
from sales_partner_core.crm.yetki import crm_baglami

BEKLEME = 1.5
# Testin yazdığı satırların tabloları. Satırlar oluşma zamanıyla bulunur ve silinir.
TABLOLAR = (
    "SP CRM Teklif", "SP CRM Teklif Kalemi", "SP CRM Teklif Baglantisi", "SP Eposta Gonderimi", "Communication",
    "SP CRM Hareket", "SP CRM Denetim", "SP CRM Bildirim", "Communication Link", "Comment", "Version", "Email Queue",
)  # fmt: skip
YENI_KALEMLER = [{"urun_kodu": "URN-0003", "miktar": 1}, {"urun_kodu": "URN-0001", "miktar": 5}]


class TestAyniAnda(CrmTesti):
    def setUp(self):
        super().setUp()
        self.seriler = frappe.db.sql("select name, current from `tabSeries`")
        self.baslama = frappe.utils.now_datetime()
        self.t = teklif.teklif_ekle(self.b, {"firsat_kodu": "FRS-0001", "alanlar": secenekli()})
        self.kod = self.t["kod"]
        self.addCleanup(self.temizle)
        frappe.db.commit()

    def tearDown(self):
        frappe.set_user("Administrator")
        proje_izni.onbellegi_temizle()

    def temizle(self):
        frappe.db.rollback()
        frappe.set_user("Administrator")
        for ad in frappe.get_all(teklif_baglantisi.TABLO, filters={"teklif": self.kod}, pluck="name"):
            frappe.db.sql("delete from `__Auth` where doctype = %s and name = %s", (teklif_baglantisi.TABLO, ad))
        for tablo in TABLOLAR:
            if frappe.db.table_exists(tablo):
                frappe.db.delete(tablo, {"creation": (">=", self.baslama)})
        for ad, sayi in self.seriler:
            frappe.db.sql("update `tabSeries` set current = %s where name = %s", (sayi, ad))
        frappe.db.commit()

    def birlikte(self, ilk, ikinci, durak: tuple, sonra: bool = False) -> list:
        """`ilk` iş `durak` işlevinde bekler. O sırada `ikinci` iş başlar. İki işin sonucu sırayla döner.

        `durak` (modül, işlev adı) ikilisidir. `sonra` doğruysa iş, işlev bittikten sonra bekler.
        """
        site, sonuclar, durdu = frappe.local.site, [None, None], threading.Event()
        modul, ad = durak
        gercek, ilk_is = getattr(modul, ad), {}

        def bekleyen(*girdi, **adli):
            if threading.get_ident() != ilk_is.get("kimlik") or durdu.is_set():
                return gercek(*girdi, **adli)
            deger = gercek(*girdi, **adli) if sonra else None
            durdu.set()
            time.sleep(BEKLEME)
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
                    sonuclar[sira] = hata.kod
            except Exception as hata:  # noqa: BLE001
                sonuclar[sira] = hata
            finally:
                frappe.destroy()

        with (
            patch.object(modul, ad, bekleyen),
            patch.object(eposta, "hazir_mi", return_value=True),
            patch.object(eposta, "eposta_hesabi", return_value=object()),
            patch.object(eposta, "_frappe_kuyruguna_al", lambda kayit, *_, **__: kayit.save(ignore_permissions=True)),
        ):
            isler = [threading.Thread(target=calis, args=x) for x in enumerate((ilk, ikinci))]
            for i in isler:
                i.start()
            for i in isler:
                i.join(40)
        for sonuc in sonuclar:
            if isinstance(sonuc, Exception):
                raise sonuc
        frappe.db.commit()
        return sonuclar

    def ortak(self):
        frappe.set_user(ORTAK)
        return crm_baglami()

    def duzenle(self):
        govde = {"alanlar": secenekli(kalemler=YENI_KALEMLER), "surum": self.t["surum"]}
        return teklif_islemleri.teklif_duzenle(self.ortak(), self.kod, govde)

    def baglanti(self):
        return teklif_baglantisi.baglanti_olustur(self.ortak(), self.kod)

    def gonder(self):
        return eposta.gonder(self.ortak(), teklif_postasi(self.kod))

    def giden(self, **alanlar) -> str:
        """Kesinleşmiş bir teklif gönderimi. `alanlar` gönderim satırına yazılır."""
        with (
            patch.object(eposta, "hazir_mi", return_value=True),
            patch.object(eposta, "eposta_hesabi", return_value=object()),
            patch.object(eposta, "_frappe_kuyruguna_al", lambda kayit, *_, **__: kayit.save(ignore_permissions=True)),
        ):
            kod = eposta.gonder(self.ortak(), teklif_postasi(self.kod), "yaris")["kod"]
        frappe.db.set_value("SP Eposta Gonderimi", kod, alanlar)
        frappe.db.commit()
        return kod

    def musteri(self) -> dict:
        """Müşterinin açtığı sayfa. Belgedeki fiyatlar ile seçilecek paketler aynı olmalıdır."""
        self.ol(ORTAK)
        belirtec = teklif.teklif_getir(self.b, self.kod)["baglanti"]["belirtec"]
        s = teklif_baglantisi.satir_oku(belirtec)
        t = teklif_onayi._teklif_oku(s.teklif)
        yanit = teklif_onayi._yanit(s, t)
        for p in yanit["onay"]["paketler"]:
            self.assertIn(p["ad"], yanit["belge_html"])
            self.assertIn(p["fiyat_metni"], yanit["belge_html"])
        self.assertEqual(yanit["belge_html"].count("data-paket="), len(yanit["onay"]["paketler"]))
        return yanit

    def test_gonderilirken_teklif_duzenlenemez(self):
        giden, duzenlenen = self.birlikte(self.gonder, self.duzenle, (eposta, "belge_girdisi"), sonra=True)
        self.assertEqual(giden["durum"], "kuyrukta")
        self.assertEqual(duzenlenen, "gonderim-suruyor")
        self.assertEqual(len(self.musteri()["onay"]["paketler"]), 3)

    def test_duzenlenirken_gonderilen_teklif_eski_belgeyle_gitmez(self):
        duzenlenen, giden = self.birlikte(self.duzenle, self.gonder, (teklif_islemleri, "belgeyi_yenile"), sonra=True)
        self.assertEqual(len(duzenlenen["kalemler"]), 2)
        self.assertEqual(giden, "surum-eski")
        self.assertEqual(frappe.db.count("SP Eposta Gonderimi", {"teklif": self.kod}), 0)

    def test_baglanti_olusurken_duzenlenen_teklifin_belgesi_yenilenir(self):
        olusan, duzenlenen = self.birlikte(self.baglanti, self.duzenle, (eposta, "belge_girdisi"), sonra=True)
        self.assertIn("belirtec", olusan)
        self.assertEqual(len(duzenlenen["kalemler"]), 2)
        self.assertEqual(len(self.musteri()["onay"]["paketler"]), 2)

    def test_iki_istek_tek_baglanti_olusturur(self):
        ilk, ikinci = self.birlikte(self.baglanti, self.baglanti, (eposta, "belge_girdisi"), sonra=True)
        self.assertEqual(ilk["belirtec"], ikinci["belirtec"])
        self.assertEqual(frappe.db.count(teklif_baglantisi.TABLO, {"teklif": self.kod}), 1)

    def test_onaylanirken_duzenlenen_teklif_degismez(self):
        belirtec = self.baglanti()["belirtec"]
        surum = teklif_onayi.belge_surumu(teklif_baglantisi.satir_oku(belirtec).belge_html)
        frappe.db.commit()

        def onayla():
            frappe.set_user("Guest")
            with patch.object(teklif_onayi, "sayacla", lambda is_: is_()):
                return teklif_onayi.onayla(belirtec, surum, 2)

        onaylanan, duzenlenen = self.birlikte(onayla, self.duzenle, (teklif_onayi, "_onayi_yaz"))
        self.assertEqual([onaylanan["onay"]["durum"], onaylanan["onay"]["secilen_paket"]], ["onaylandi", 2])
        self.assertEqual(duzenlenen, "surum-eski")
        self.assertEqual(len(self.musteri()["onay"]["paketler"]), 3)

    def test_duzenlenirken_gelen_onay_yazilmaz(self):
        belirtec = self.baglanti()["belirtec"]
        surum = teklif_onayi.belge_surumu(teklif_baglantisi.satir_oku(belirtec).belge_html)
        frappe.db.commit()

        def onayla():
            frappe.set_user("Guest")
            with patch.object(teklif_onayi, "sayacla", lambda is_: is_()):
                return teklif_onayi.onayla(belirtec, surum, 2)

        duzenlenen, onaylanan = self.birlikte(self.duzenle, onayla, (teklif_islemleri, "belgeyi_yenile"), sonra=True)
        self.assertEqual(len(duzenlenen["kalemler"]), 2)
        self.assertIn(onaylanan, ("teklif-degisti", "teklif-hazir-degil"))
        self.assertEqual(frappe.db.get_value("SP CRM Teklif", self.kod, ["durum", "secilen_paket"]), ("taslak", 0))

    def mailgun_ile(self, kod_: int):
        """Mailgun işi gönderim satırını tutarken satışçı taslağı düzenler."""
        gonderim = self.giden(gonderim_yolu="mailgun-api")
        yanit = MagicMock(status_code=kod_)
        yanit.json.return_value = {"id": "<yaris@mg.ornek.test>"}
        with (
            patch("frappe.model.document.Document.get_password", return_value="deneme"),
            patch.object(eposta, "mailgun_adresi", return_value="https://mailgun.ornek.test"),
            patch.object(eposta, "pdf_uret", return_value=b"%PDF-"),
            patch.object(eposta, "_mailgun_cagir", return_value=yanit),
        ):
            sonuc = self.birlikte(lambda: eposta.mailgun_ile_gonder(gonderim), self.duzenle, (eposta, "_mailgun_cagir"))
        return sonuc[1], frappe.db.get_value("SP Eposta Gonderimi", gonderim, "durum")

    def test_mailgun_gonderirken_taslak_duzenlenmez(self):
        baslama = time.monotonic()
        self.assertEqual(self.mailgun_ile(200), ("gonderim-suruyor", "gonderildi"))
        # Düzenleme satırı beklemez, hemen yanıt alır. Kilit beklemesi elli saniye sürerdi.
        self.assertLess(time.monotonic() - baslama, 15)
        self.assertEqual(frappe.db.get_value("SP CRM Teklif", self.kod, "durum"), "gonderildi")
        self.assertEqual(len(self.musteri()["onay"]["paketler"]), 3)

    def test_mailgun_reddederse_taslak_sonra_duzenlenir(self):
        self.assertEqual(self.mailgun_ile(400), ("gonderim-suruyor", "hata"))
        self.assertEqual(frappe.db.get_value("SP CRM Teklif", self.kod, "durum"), "taslak")
        self.assertEqual(len(self.duzenle()["kalemler"]), 2)
        frappe.db.commit()
        self.assertEqual(len(self.musteri()["onay"]["paketler"]), 2)

    def yeniden(self, gonderim: str):
        return eposta_sonucu.yeniden_gonder(self.ortak(), gonderim)

    def test_yeniden_gonderilirken_taslak_duzenlenmez(self):
        gonderim = self.giden(durum="hata", neden="baglanti")
        durak = (teklif_baglantisi, "kilitli_baglanti")
        giden, duzenlenen = self.birlikte(lambda: self.yeniden(gonderim), self.duzenle, durak, sonra=True)
        self.assertEqual([giden["durum"], duzenlenen], ["kuyrukta", "gonderim-suruyor"])
        self.assertEqual(len(self.musteri()["onay"]["paketler"]), 3)

    def test_duzenlenirken_eski_eposta_yeniden_gonderilmez(self):
        gonderim = self.giden(durum="hata", neden="baglanti")
        durak = (teklif_islemleri, "belgeyi_yenile")
        duzenlenen, giden = self.birlikte(self.duzenle, lambda: self.yeniden(gonderim), durak, sonra=True)
        self.assertEqual([len(duzenlenen["kalemler"]), giden], [2, "surum-eski"])
        self.assertEqual(frappe.db.get_value("SP Eposta Gonderimi", gonderim, "durum"), "hata")
        self.assertEqual(len(self.musteri()["onay"]["paketler"]), 2)

    def test_yinelenen_gonderim_sonuc_isiyle_kilitlenmez(self):
        """Sonuç işi önce gönderimi, sonra teklifi kilitler. Aynı anahtarlı istek de bu sırayı izler."""
        gonderim = self.giden()
        kuyruk = frappe.get_doc({"doctype": "Email Queue", "sender": "a@ornek.test", "message": "x", "status": "Sent"})
        kuyruk.insert(ignore_permissions=True)
        frappe.db.set_value("SP Eposta Gonderimi", gonderim, "kuyruk_kaydi", kuyruk.name)
        frappe.db.commit()

        def sonuc():
            frappe.set_user("Administrator")
            return eposta._sonuclari_isle([gonderim])

        def yinele():
            return eposta.gonder(self.ortak(), teklif_postasi(self.kod), "yaris")

        islenen, yanit = self.birlikte(sonuc, yinele, (eposta_sonucu, "yan_etkiler"))
        self.assertEqual([islenen, yanit["kod"], yanit["durum"]], [1, gonderim, "gonderildi"])
        self.assertEqual(frappe.db.count("SP Eposta Gonderimi", {"teklif": self.kod}), 1)
