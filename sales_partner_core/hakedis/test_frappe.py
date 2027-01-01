"""Hakediş modülünün Frappe üstündeki testleri.

Öteki hakediş testleri Frappe istemez ve bellekteki depoyla çalışır. Bu dosya aynı uçları
gerçek yönlendiriciden, gerçek tablolarla ve her rolle çağırır.

Beklenen durum kodları ve sayılar ön yüzün örnek API'sinden alındı. Örnek veri `hakedis/tohum.py`
ile yüklenir. Yükleme yaklaşık 12.000 kayıt yazar ve bir kez yapılır.

Çalıştırma: `bench --site <site> run-tests --app sales_partner_core`
Her test yazdığını geri alır.
"""

from __future__ import annotations

import re
import unittest
from unittest import mock

try:
    import frappe
except ImportError as hata:
    # Öteki hakediş testleri Frappe istemez. Bu dosya Frappe yoksa atlanır.
    raise unittest.SkipTest("Bu testler Frappe ister. Bench ile çalıştırın.") from hata

from sales_partner_core import kararlar, rest, sinama
from sales_partner_core.crm import kayitlar
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, OPERASYON, ORTAK, SAHIP, CrmTesti
from sales_partner_core.hakedis import kancalar, kurulum, taksit, tohum, yollar
from sales_partner_core.hakedis import test_yollar as yol_testi
from sales_partner_core.hakedis.frappe_depo import MUSTERI, OLAY, SATIR, FrappeDepo

ROLLER = {"sahip": SAHIP, "muhasebe": MUHASEBE, "operasyon": OPERASYON, "ag-lideri": LIDER, "ortak": ORTAK}
YONETIM = {"sahip": 200, "muhasebe": 200, "operasyon": 200, "ag-lideri": 403, "ortak": 403}
HERKES = dict.fromkeys(ROLLER, 200)
# Uç -> role göre beklenen durum kodu. Değerler ön yüzün örnek API'sinden ölçüldü.
OKUMA_UCLARI = {
    "hakedis": HERKES,
    "ozet": HERKES,
    "musteriler": HERKES,
    "belgeler": HERKES,
    "profil": HERKES,
    "odemeler": HERKES,
    "ag": HERKES,
    "baglantilar": HERKES,
    "ortaklar": YONETIM,
    "turler": YONETIM,
    "yonetim/ay-kapanisi/2026-10": YONETIM,
    "yonetim/odemeler": YONETIM,
    "karlilik": YONETIM,
    "senaryolar": YONETIM,
    "vergi/profiller": YONETIM,
}


class HakedisTesti(CrmTesti):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        frappe.set_user("Administrator")
        # Geri alınan bir test işareti önbellekte boş bırakabilir. İşaret veritabanından okunur.
        frappe.cache_manager.clear_defaults_cache()
        if not frappe.db.get_default(yollar.ORNEK_VERI_AYARI):
            # Örnek hakediş verisi yüklü değilse bir kez yüklenir. Yükleme işlemi kendisi kesinleştirir.
            tohum.calistir()

    def cagir(self, rol: str, yontem: str, yol: str, govde=None, sorgu: dict | None = None):
        frappe.set_user(ROLLER[rol])
        durum, yanit, basliklar = sinama.cagir(yontem, yol, govde, sorgu)
        return durum, yanit, basliklar


class TestYolTablosu(HakedisTesti):
    def test_hakedis_yollari_yonlendiricide_kayitlidir_ve_baska_yolla_cakismaz(self):
        hakedis_isleri = {id(is_) for _, _, is_ in yollar.HAKEDIS_YOLLARI}
        self.assertEqual(len(yollar.HAKEDIS_YOLLARI), 45)
        self.assertEqual(len([y for y in rest.YOLLAR if id(y[2]) in hakedis_isleri]), 45)
        # Yazılan her uç yönlendiricide tam bir yolla eşleşir ve o yol hakediş yoludur.
        for yontem, yol in yol_testi._uclar(yol_testi.YAZILAN_UCLAR):
            eslesen = [is_ for y, desen, is_ in rest.YOLLAR if y == yontem and re.fullmatch(desen, yol)]
            self.assertEqual(len(eslesen), 1, f"{yontem} {yol}")
            self.assertIn(id(eslesen[0]), hakedis_isleri, f"{yontem} {yol}")
        # Hakediş dışındaki hiçbir yol bir hakediş yolunu gölgelemez.
        for yontem, yol in (("GET", "crm/takvim"), ("GET", "yonetim/kararlar"), ("GET", "oturum"), ("GET", "yetkiler")):
            eslesen = [is_ for y, desen, is_ in rest.YOLLAR if y == yontem and re.fullmatch(desen, yol)]
            self.assertEqual(len(eslesen), 1, yol)
            self.assertNotIn(id(eslesen[0]), hakedis_isleri, yol)

    def test_kuralli_uclar_yonlendiricide_kayitlidir(self):
        # Açıklama, rapor ve süzgeç uçları eskiden yazılmamıştı ve `uc-yok` dönüyordu.
        kuralli = {id(is_) for _, _, is_ in yollar.KURALLI_YOLLAR}
        for yontem, yol in yol_testi._uclar(yol_testi.KURALLI_UCLAR):
            eslesen = [is_ for y, desen, is_ in rest.YOLLAR if y == yontem and re.fullmatch(desen, yol)]
            self.assertEqual(len(eslesen), 1, f"{yontem} {yol}")
            self.assertIn(id(eslesen[0]), kuralli, f"{yontem} {yol}")
            durum, govde, _ = self.cagir("sahip", yontem, yol, {} if yontem == "POST" else None)
            self.assertNotEqual(govde.get("kod") if isinstance(govde, dict) else None, "uc-yok", f"{yontem} {yol}")
            self.assertIn(durum, (200, 400, 404), f"{yontem} {yol}")
        # Sözleşmede olmayan adres yine `uc-yok` döner.
        durum, govde, _ = self.cagir("sahip", "GET", "aciklama/hakedis-ayi")
        self.assertEqual([durum, govde["kod"]], [404, "uc-yok"])

    def test_oturumu_olmayan_istek_401_alir(self):
        frappe.set_user("Guest")
        durum, govde, _ = sinama.cagir("GET", "hakedis")
        self.assertEqual([durum, govde["kod"]], [401, "oturum-yok"])


class TestRoller(HakedisTesti):
    def test_her_rol_okuma_uclarindan_ornek_api_ile_ayni_durum_kodunu_alir(self):
        for yol, beklenen in OKUMA_UCLARI.items():
            for rol, durum in beklenen.items():
                gelen, govde, basliklar = self.cagir(rol, "GET", yol)
                self.assertEqual(gelen, durum, f"{rol} {yol}: {str(govde)[:200]}")
                self.assertEqual(basliklar.get("X-Ornek-Veri"), "1", f"{rol} {yol}")
                if durum == 403:
                    self.assertEqual(set(govde), {"kod", "mesaj"}, f"{rol} {yol}")

    def test_ortak_kendi_hakedisini_ve_ozetini_gorur(self):
        durum, govde, _ = self.cagir("ortak", "GET", "hakedis")
        self.assertEqual(durum, 200)
        self.assertEqual(govde["ortak"], {"kod": "istoc-cozum-05", "ad": "Seda Özdemir"})
        ay = govde["ay"]
        self.assertEqual(
            [ay["ay"], ay["toplam_hakedis"], ay["satir_sayisi"], ay["odeme_tarihi"], ay["durum"], ay["tahsilat"]],
            ["2026-11", 55171.75, 15, "2026-12-31", "acik", 308961.66],
        )
        self.assertEqual([ay["kota_seviyesi"], ay["oran"], ay["odeme_bicimi"]], [3, 0.3, "nakit"])
        self.assertEqual(len(govde["satirlar"]), 15)
        self.assertTrue(all(s["ortak_kodu"] == "istoc-cozum-05" for s in govde["satirlar"]))
        durum, ozet, _ = self.cagir("ortak", "GET", "ozet")
        self.assertEqual([durum, ozet["ay"], ozet["bu_ay_hakedis"]], [200, "2026-11", 55171.75])
        # Ortak başka ortağın ayrıntısını göremez.
        durum, govde, _ = self.cagir("ortak", "GET", "ortaklar/istoc-cozum-03")
        self.assertEqual(durum, 403)

    def test_belgede_ornek_alici_sirket_yazar(self):
        durum, govde, _ = self.cagir("ortak", "GET", "belgeler")
        self.assertEqual(durum, 200)
        self.assertGreater(len(govde["belgeler"]), 0)
        self.assertEqual(govde["belgeler"][0]["alici"]["unvan"], "iStoc Örnek Teknoloji Anonim Şirketi")


class TestAyKapanisi(HakedisTesti):
    def test_kapanis_ilerler_ve_karar_listesi_ayni_kapanisi_gorur(self):
        durum, kapanis, _ = self.cagir("sahip", "GET", "yonetim/ay-kapanisi/2026-10")
        self.assertEqual(
            [durum, kapanis["durum"], kapanis["sonraki_islem"], kapanis["islem_yapabilir"], kapanis["toplam_hakedis"]],
            [200, "acik", "on_kapanis", True, 862976.37],
        )
        # Kapanış açıkken karar listesinde kapanış kararı vardır. Karar hakediş modülünün kaydından okunur.
        self.ol(SAHIP)
        self.assertEqual(kararlar.ay_kapanisi_bul("istoc", "2026-10")["durum"], "acik")
        self.assertEqual(kararlar.gosterim_ayi(), "2026-10")
        self.assertIn("K-AK-2026-10", [k["no"] for k in kararlar.proje_kararlari("istoc")])
        # Muhasebe ön kapanışı başlatamaz.
        durum, govde, _ = self.cagir("muhasebe", "POST", "ay-kapanisi/2026-10/baslat", {})
        self.assertEqual([durum, govde["kod"]], [403, "yalniz-sahip"])
        durum, govde, _ = self.cagir("sahip", "POST", "ay-kapanisi/2026-10/baslat", {})
        self.assertEqual([durum, govde["durum"], govde["sonraki_islem"]], [200, "on_kapanis", "kapat"])
        # Ön kapanış başlayınca ayın satırları kesinleşir. Kesin satır değişmez ve silinmez.
        frappe.set_user("Administrator")
        ad = frappe.get_all(SATIR, filters={"proje": "istoc", "ay": "2026-10", "kesin": 1}, pluck="name", limit=1)[0]
        satir = frappe.get_doc(SATIR, ad)
        satir.veri = "{}"
        self.assertRaises(frappe.ValidationError, satir.save)
        self.assertRaises(frappe.ValidationError, frappe.delete_doc, SATIR, ad)
        frappe.clear_messages()
        durum, govde, _ = self.cagir("sahip", "PATCH", "yonetim/ay-kapanisi/2026-10", {"islem": "kapat"})
        self.assertEqual([durum, govde["durum"], govde["sonraki_islem"]], [200, "onayli", "odeme_talebi_ac"])
        durum, govde, _ = self.cagir("muhasebe", "PATCH", "yonetim/ay-kapanisi/2026-10", {"islem": "odeme_talebi_ac"})
        self.assertEqual([durum, govde["durum"], govde["sonraki_islem"]], [200, "odeme_talebi_acildi", None])
        # Kapanış bitince kapanış kararı listeden çıkar. İki ekran aynı durumu gösterir.
        self.ol(SAHIP)
        self.assertEqual(kararlar.ay_kapanisi_bul("istoc", "2026-10")["durum"], "odeme_talebi_acildi")
        self.assertNotIn("K-AK-2026-10", [k["no"] for k in kararlar.proje_kararlari("istoc")])
        # Sırası gelmeyen adım 409 alır.
        durum, govde, _ = self.cagir("sahip", "PATCH", "yonetim/ay-kapanisi/2026-10", {"islem": "kapat"})
        self.assertEqual([durum, govde["kod"]], [409, "sira-disi"])


class TestKancalar(HakedisTesti):
    """Hakediş kaydı giren kişiye değil, kaydın satış temsilcisine yazılır."""

    def kazanilan_firsat(self) -> str:
        """Yönetim ekibi adayı ortak adına girer, fırsata dönüştürür ve fırsatı kazanır. Fırsatın kodunu döner."""
        self.ol(OPERASYON)
        alanlar = {"ad": "Kartvizit Müşterisi", "kurum_adi": "Kartvizit Ltd", "kaynak": "fuar", "eposta": "kartvizit@ornek.test", "sahip_kodu": "istoc-cozum-05"}
        aday = kayitlar.aday_ekle(self.b, {"alanlar": alanlar})["aday"]
        donusum = {"surum": aday["surum"], "alanlar": {"firsat_adi": "Kartvizit paketi", "tutar": 5000}}
        kod = kayitlar.aday_donustur(self.b, aday["kod"], donusum)["firsat_kodu"]
        firsat = kayitlar.firsat_getir(self.b, kod)["firsat"]
        self.assertEqual(firsat["sahip_kodu"], "istoc-cozum-05")
        kayitlar.firsat_guncelle(self.b, kod, {"asama": "kazanildi", "surum": firsat["surum"]})
        return kod

    def musteri(self, kod: str) -> dict | None:
        frappe.set_user("Administrator")
        ad = frappe.db.exists(MUSTERI, kod)
        return frappe.parse_json(frappe.db.get_value(MUSTERI, ad, "veri")) if ad else None

    def test_kazanilan_firsat_musteriyi_satis_temsilcisinin_adina_kaydeder(self):
        kod = self.kazanilan_firsat()
        musteri = self.musteri(kod)
        self.assertIsNotNone(musteri)
        # Kaydı operasyon girdi. Satışı kapatan ortak, fırsatın satış temsilcisidir.
        self.assertEqual([musteri["kapatan_kodu"], musteri["proje"], musteri["aylik_fiyat"]], ["istoc-cozum-05", "istoc", 5000])
        self.assertEqual(kancalar._ortak_kodu(OPERASYON), None)
        self.assertEqual(kancalar._ortak_kodu(ORTAK), "istoc-cozum-05")
        # Kazanılan fırsat tek başına hakediş satırı açmaz.
        self.assertEqual(frappe.db.count(SATIR, {"musteri_kodu": kod}), 0)

    def test_acik_firsat_musteri_kaydi_acmaz(self):
        self.ol(ORTAK)
        alanlar = {"ad": "Açık fırsat", "kurum_kodu": "KRM-0001", "tutar": 1000}
        kod = kayitlar.firsat_ekle(self.b, {"alanlar": alanlar})["firsat"]["kod"]
        self.assertIsNone(self.musteri(kod))

    def test_odeme_hakedisi_satis_temsilcisine_yazar_ve_ayni_odeme_ikinci_kez_yazilmaz(self):
        kod = self.kazanilan_firsat()
        # Satış günü fırsatın kapandığı gündür. Ölçülen davranış: satış gününden önceki ödeme satır doğurmaz.
        # Bu yüzden ödeme satış gününde yapılır.
        gun = self.musteri(kod)["satis_tarihi"]
        frappe.set_user("Administrator")
        once = frappe.db.count(OLAY)
        sonuc = kancalar.odeme_kaydet("ODEME-DENEME-1", kod, gun, 5000)
        self.assertTrue(sonuc["eklendi"])
        self.assertEqual(frappe.db.count(OLAY), once + 1)
        satirlar = frappe.get_all(SATIR, filters={"musteri_kodu": kod}, fields=["ortak_kodu", "ay", "hakedis"])
        self.assertGreater(len(satirlar), 0)
        self.assertEqual({s.ortak_kodu for s in satirlar}, {"istoc-cozum-05"})
        self.assertEqual({s.ay for s in satirlar}, {gun[:7]})
        self.assertGreater(sum(s.hakedis for s in satirlar), 0)
        # Aynı kimlik ikinci kez gelirse yeni satır doğmaz.
        ikinci = kancalar.odeme_kaydet("ODEME-DENEME-1", kod, gun, 5000)
        self.assertFalse(ikinci["eklendi"])
        self.assertEqual(frappe.db.count(SATIR, {"musteri_kodu": kod}), len(satirlar))
        # Ortak yeni müşterisinin hakedişini o ayın listesinde görür.
        durum, govde, _ = self.cagir("ortak", "GET", "hakedis", sorgu={"ay": gun[:7]})
        self.assertEqual(durum, 200, govde)
        self.assertIn(kod, [s["musteri_kodu"] for s in govde["satirlar"]])

    def test_abonelik_odemesi_musteri_bagi_olmadan_is_yapmaz(self):
        # `Subscription Payment` kaydında müşteriyi gösteren alan yoktur. Kanca bu yüzden iş yapmaz.
        frappe.set_user("Administrator")
        once = [frappe.db.count(OLAY), frappe.db.count(SATIR)]
        odeme = frappe._dict(name="SP-DENEME", status="confirmed", amount=1000, currency="TRY", confirmed_at="2026-11-18")
        self.assertIsNone(kancalar.abonelik_odemesi(odeme))
        self.assertEqual([frappe.db.count(OLAY), frappe.db.count(SATIR)], once)
        # Kanca `hooks.py` dosyasına bağlı değildir. Başka uygulamanın kendi kancaları bu denetime girmez.
        bagli = str(frappe.get_hooks("doc_events").get("Subscription Payment", {}))
        self.assertNotIn("sales_partner_core", bagli)


# Bu ortağın örnek veride geri alma satırı yoktur. Böylece sayılar yalnız testin ödemesinden gelir.
ORTAK_KODU = "istoc-cozum-01"


class TestOdemeTakvimi(HakedisTesti):
    """Ödeme takviminin gerçek tablolardaki yolu: kural, ödeme, kapanış, onay, iade ve devir."""

    def gun(self, tarih: str):
        """Sunucunun "bugün" saydığı günü test boyunca değiştirir."""
        yama = mock.patch.object(FrappeDepo, "bugun", return_value=tarih)
        yama.start()
        self.addCleanup(yama.stop)

    def test_kurulum_taslak_acar_ve_ikinci_kez_dokunmaz(self):
        frappe.set_user("Administrator")
        frappe.get_doc({"doctype": "SP Proje", "kod": "kurulum-denemesi", "ad": "Kurulum denemesi"}).insert()
        depo = FrappeDepo()
        self.assertEqual(kurulum.kur(depo, "kurulum-denemesi")["taslaklar"], ["cozum-ortagi", "marka-elcisi"])
        kurallar = depo.kural_setleri("kurulum-denemesi")
        self.assertEqual({(k["durum"], k["yururluk_tarihi"]) for k in kurallar}, {("taslak", None)})
        self.assertEqual(taksit.kuralin_takvimi(kurallar[0]), taksit.denetle(kurulum.TAKVIM))
        self.assertEqual(kurulum.kur(FrappeDepo(), "kurulum-denemesi"), {"turler": [], "taslaklar": []})
        self.assertEqual(FrappeDepo().kural_setleri("kurulum-denemesi"), kurallar)

    def test_yanlis_takvim_400_ve_yetkisiz_rol_403_alir(self):
        yol = "turler/cozum-ortagi/kurallar/2"
        govde = {"yururluk_tarihi": "2027-02-01", "bloklar": [{"tur": "odeme-takvimi", "ayarlar": {"taksitler": [{"oran": 0.9, "gun": 14}]}}]}
        durum, yanit, _ = self.cagir("sahip", "PUT", yol, govde)
        self.assertEqual([durum, yanit["kod"]], [400, "takvim-gecersiz"])
        govde["bloklar"][0]["ayarlar"]["taksitler"][0]["oran"] = 1
        for rol in ("muhasebe", "operasyon", "ag-lideri", "ortak"):
            self.assertEqual(self.cagir(rol, "PUT", yol, govde)[0], 403, rol)
        durum, yanit, _ = self.cagir("sahip", "PUT", yol, govde)
        self.assertEqual(durum, 200, yanit)
        self.assertEqual(yanit["odeme_takvimi"]["taksitler"], [{"oran": 1, "gun": 14}])
        self.assertEqual(yanit["gecmis"][0]["islem"], "kaydedildi")
        self.assertTrue(yanit["gecmis"][0]["kisi"])

    def test_taksit_onaylanir_ve_iade_eksi_bakiye_birakir(self):
        frappe.set_user("Administrator")
        depo = FrappeDepo()
        eski = next(k for k in depo.kural_setleri("istoc") if k["tur"] == "cozum-ortagi" and k["surum"] == 1)
        blok = {"sira": 99, "tur": "odeme-takvimi", "ad": "Ödeme takvimi", "aciklama": "", "ayar_semasi": {}, "ayarlar": kurulum.TAKVIM}
        depo.kural_seti_yaz(
            {**eski, "surum": 3, "durum": "onayli", "yururluk_tarihi": "2026-11-20", "yayin_zamani": "x", "bloklar": [*eski["bloklar"], blok]}
        )
        musteri = next(m for m in depo.musteriler("istoc") if m["kapatan_kodu"] == ORTAK_KODU and not m.get("tanistiran_kodu"))
        self.gun("2026-11-25")
        self.assertTrue(kancalar.odeme_kaydet("TAKSIT-DENEME", musteri["kod"], "2026-11-20", 10000)["eklendi"])
        self.gun("2026-12-02")
        for islem in (None, "kapat", "odeme_talebi_ac"):
            yol = "ay-kapanisi/2026-11/baslat" if islem is None else "yonetim/ay-kapanisi/2026-11"
            durum, yanit, _ = self.cagir("sahip", "POST" if islem is None else "PATCH", yol, {"islem": islem} if islem else {})
            self.assertEqual(durum, 200, yanit)

        def satir():
            durum, ay, _ = self.cagir("sahip", "GET", "hakedis", sorgu={"ay": "2026-11", "ortak": ORTAK_KODU})
            self.assertEqual(durum, 200, ay)
            return next(s for s in ay["satirlar"] if s["odeme_kimligi"] == "TAKSIT-DENEME")

        s = satir()
        self.assertEqual(s["kural_surumu"], 3)
        ilk, ikinci = s["odeme_plani"]["taksitler"]
        self.assertEqual([ilk["vade"], ikinci["vade"]], ["2026-12-04", "2027-01-19"])
        self.assertAlmostEqual(ilk["tutar"] + ikinci["tutar"], s["hakedis"], places=2)
        self.assertEqual({ilk["durum"], ikinci["durum"]}, {"vade_bekliyor"})
        onay = ("PATCH", f"yonetim/odemeler/{ilk['talep_no']}", {"islem": "onayla"})
        durum, yanit, _ = self.cagir("sahip", *onay)
        self.assertEqual([durum, yanit["kod"]], [409, "vade-gelmedi"])
        self.gun("2026-12-04")
        self.assertEqual(self.cagir("muhasebe", *onay)[0], 403)
        self.assertEqual(self.cagir("sahip", *onay)[0], 200)
        frappe.set_user("Administrator")
        kancalar.odeme_iade_et("TAKSIT-DENEME")
        self.assertEqual([t["durum"] for t in satir()["odeme_plani"]["taksitler"]], ["onaylandi", "iptal"])
        odemeler = ("sahip", "GET", f"ortaklar/{ORTAK_KODU}/odemeler")
        durum, yanit, _ = self.cagir(*odemeler)
        self.assertEqual(durum, 200)
        # Onaylanan taksitin tamamı geri alınır. Tutar öteki bekleyen taksitlerden düşülür ya da devreder.
        dusulen = sum(t["dusulen"] for t in yanit["odeme_talepleri"])
        self.assertAlmostEqual(dusulen + yanit["devreden_bakiye"], ilk["tutar"], places=2)
        # İkinci iade çağrısı hiçbir şeyi değiştirmez.
        frappe.set_user("Administrator")
        kancalar.odeme_iade_et("TAKSIT-DENEME")
        self.assertEqual(self.cagir(*odemeler)[1], yanit)
