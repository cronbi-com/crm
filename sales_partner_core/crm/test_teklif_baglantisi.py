"""Teklifin web bağlantısının testleri.

Kabul cümlesi: Kullanıcı teklif için web bağlantısı oluşturur. Müşteri bağlantıyı oturum açmadan
açar ve yalnız teklif belgesini görür. İptal edilen ve süresi dolan bağlantı açılmaz.

Beklenen değerler ön yüzün örnek API testlerinden alındı. Kaynak: sales-partner-web deposundaki
`src/baglanti/api/mock/crmTeklifBaglantisi.test.ts` dosyası. İstekler gerçek yönlendiriciden geçer.
Güvenlik kuralları proje sahibinin yazılı isteğidir: belirteç özet olarak aranır, süresi dolar, iptal edilir,
istek sayısı sınırlanır ve açık yanıt başka kaydın kodunu taşımaz. Telefon takvimi ucundan başka hiçbir uç oturumsuz çalışmaz.
"""

import hashlib
import json
import re
from unittest.mock import MagicMock, patch

import frappe

from sales_partner_core import rest, sinama
from sales_partner_core.crm import adres, teklif_baglantisi
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, ORTAK, CrmTesti

GECERSIZ = [404, "baglanti-gecersiz", "Bu bağlantı çalışmıyor. Teklifi gönderen kişiden yeni bağlantı isteyin."]
KASIM_CUMLESI = "Bu bağlantı 30 Kasım 2026 Pazartesi gününe kadar çalışır. O gün de çalışır."

UC = "/api/method/sales_partner_core.rest.yonlendir"


class BaglantiTesti(CrmTesti):
    def setUp(self):
        super().setUp()
        self.kullanici = ORTAK
        # Sitenin panel adresi ayarı testin sonucunu değiştirmesin. Ayarsız sitede adres isteğin geldiği sitedir.
        self._onceki_adres = frappe.conf.get(adres.ON_YUZ_AYARI)
        frappe.conf[adres.ON_YUZ_AYARI] = None
        self.sayaci_sifirla()

    def tearDown(self):
        frappe.conf[adres.ON_YUZ_AYARI] = self._onceki_adres
        self.sayaci_sifirla()
        super().tearDown()

    def sayaci_sifirla(self):
        """İstek sınırının sayacı önbellektedir ve geri alınmaz. Her test temiz sayaçla başlar."""
        for anahtar in frappe.cache.get_keys("rl:"):
            frappe.cache.delete(anahtar)

    def istek(self, yontem: str, yol: str, govde=None):
        frappe.set_user(self.kullanici)
        return sinama.cagir(yontem, yol, govde)

    def olustur(self, kod: str):
        durum, yanit, _ = self.istek("POST", f"crm/teklifler/{kod}/baglanti")
        return durum, yanit

    def iptal(self, kod: str):
        durum, yanit, _ = self.istek("DELETE", f"crm/teklifler/{kod}/baglanti")
        return durum, yanit

    def ac(self, belirtec: str):
        """Açık ucu oturumsuz çağırır."""
        frappe.set_user("Guest")
        return sinama.cagir("GET", f"teklif-baglantisi/{belirtec}")

    def teklif(self, kod: str) -> dict:
        durum, yanit, _ = self.istek("GET", f"crm/teklifler/{kod}")
        self.assertEqual(durum, 200, yanit)
        return yanit

    def hata(self, yanit: tuple) -> list:
        durum, govde = yanit[0], yanit[1]
        return [durum, govde["kod"], govde["mesaj"]]


class TestBaglanti(BaglantiTesti):
    def test_baglanti_olusturur_ayni_baglantiyi_yeniden_verir_ve_teklif_kaydinda_gosterir(self):
        self.assertIsNone(self.teklif("TKL-0001")["baglanti"])
        durum, ilk = self.olustur("TKL-0001")
        self.assertEqual(durum, 200, ilk)
        self.assertEqual([ilk["bitis_tarihi"], ilk["cumle"]], ["2026-11-30", KASIM_CUMLESI])
        belirtec = ilk["belirtec"]
        # Belirteç opaktır: en az 32 karakterdir ve adrese güvenle yazılır.
        self.assertRegex(belirtec, r"^[A-Za-z0-9_-]{32,}$")
        self.assertEqual(ilk["yol"], f"/teklif/{belirtec}")
        # Adres isteğin geldiği sitenin adresiyle kurulur. Test isteği `localhost` adresine gider.
        self.assertEqual(ilk["adres"], f"http://localhost{UC}?yol=teklif/{belirtec}")
        # Adresin yolunda kişi, kurum ya da teklif kodu yoktur.
        self.assertNotRegex(ilk["yol"], r"(?i)TKL|Ak[ıi]n|Selin|FRS")
        self.assertEqual(sorted(ilk), ["acilma_cumlesi", "adres", "belirtec", "bitis_tarihi", "cumle", "yol"])
        self.assertEqual(self.olustur("TKL-0001")[1]["belirtec"], belirtec)
        self.assertEqual(self.teklif("TKL-0001")["baglanti"], ilk)
        durum, liste, _ = self.istek("GET", "crm/teklifler")
        self.assertEqual({t["kod"]: t["baglanti"] for t in liste["teklifler"]}, {"TKL-0001": ilk})

    def test_musteri_adresi_acinca_belgeyi_sayfa_olarak_gorur(self):
        belirtec = self.olustur("TKL-0001")[1]["belirtec"]
        self.kullanici = "Guest"
        durum, html, basliklar = self.istek("GET", f"teklif/{belirtec}")
        html = html.decode("utf-8")
        self.assertEqual((durum, basliklar["Content-Type"]), (200, "text/html; charset=utf-8"))
        self.assertIn("Akın Mobilya için hazırlandı.", html)
        # Belge A4 genişliğindedir. Telefon sayfanın tamamını sığdırır.
        self.assertIn('content="width=794"', html)
        # Logo belgenin içinde gömülüdür. Frappe'nin kayıt süzgeci logoyu silmemelidir.
        self.assertIn('<img src="data:image/png;base64,', html)
        self.assertIn("sandbox", basliklar["Content-Security-Policy"])
        self.assertEqual(basliklar["X-Robots-Tag"], "noindex")
        durum, html, _ = self.istek("GET", "teklif/" + "a" * 43)
        self.assertEqual(durum, 404)
        self.assertIn("Bu bağlantı çalışmıyor", html.decode("utf-8"))

    def test_gecerlilik_gunu_olmayan_teklifin_baglantisi_30_gun_calisir(self):
        self.kullanici = LIDER
        durum, yanit = self.olustur("TKL-0002")
        self.assertEqual(
            [durum, yanit["bitis_tarihi"], yanit["cumle"]],
            [200, "2026-12-18", "Bu bağlantı 18 Aralık 2026 Cuma gününe kadar çalışır. O gün de çalışır."],
        )

    def test_acik_uc_oturum_istemez_ve_yalniz_belgeyi_cumleyi_ve_onay_bilgisini_doner(self):
        belirtec = self.olustur("TKL-0001")[1]["belirtec"]
        frappe.set_user("Guest")
        self.assertEqual(sinama.cagir("GET", "crm/teklifler/TKL-0001")[0], 401)
        durum, yanit, basliklar = self.ac(belirtec)
        self.assertEqual(durum, 200, yanit)
        self.assertEqual(sorted(yanit), ["belge_html", "cumle", "onay"])
        self.assertEqual(sorted(yanit["onay"]), ["belge_surumu", "cumle", "durum", "kosullar", "paketler", "secilen_paket", "toplam_cumlesi"])
        self.assertEqual(yanit["cumle"], KASIM_CUMLESI)
        self.assertIn("Akın Mobilya için hazırlandı.", yanit["belge_html"])
        self.assertIn("Teklif numarası: TKL-0001", yanit["belge_html"])
        self.assertEqual(
            [basliklar.get(a) for a in ("Cache-Control", "Referrer-Policy", "X-Robots-Tag")],
            ["no-store", "no-referrer", "noindex"],
        )

    def test_acik_yanit_baska_kaydin_kodunu_tasimaz(self):
        belirtec = self.olustur("TKL-0001")[1]["belirtec"]
        durum, yanit, _ = self.ac(belirtec)
        govde = json.dumps(yanit, ensure_ascii=False)
        # Teklifin kendi numarası belgede yazar. Fırsatın, kişinin, kurumun ve ortağın kodu yazmaz.
        for iz in ("FRS-", "KSI-", "KRM-", "ADY-", "istoc-cozum", "URN-", "CRM-DEAL", "CRM-LEAD"):
            self.assertNotIn(iz, govde, iz)

    def test_bilinmeyen_iptal_edilen_ve_suresi_dolan_baglanti_ayni_404_yanitini_alir(self):
        self.assertEqual(self.hata(self.ac("Bilinmeyen-belirtec-0123456789abcdef")), GECERSIZ)
        # Sözleşmedeki desene uymayan belirteç de aynı yanıtı alır.
        self.assertEqual(self.hata(self.ac("kisa")), GECERSIZ)
        self.assertEqual(self.hata(self.ac("a" * 129)), GECERSIZ)

        belirtec = self.olustur("TKL-0001")[1]["belirtec"]
        self.assertEqual(self.iptal("TKL-0001")[0], 204)
        iptal_edilen = self.ac(belirtec)
        self.assertEqual(self.hata(iptal_edilen), GECERSIZ)
        self.assertEqual(iptal_edilen[2].get("Referrer-Policy"), "no-referrer")
        self.assertIsNone(self.teklif("TKL-0001")["baglanti"])
        self.assertEqual(self.iptal("TKL-0001")[0], 404)

        # İptalden sonra yeni bağlantı başka belirteç taşır.
        yeni = self.olustur("TKL-0001")[1]["belirtec"]
        self.assertNotEqual(yeni, belirtec)
        self.assertEqual(self.ac(yeni)[0], 200)
        frappe.db.set_value(
            teklif_baglantisi.TABLO, {"belirtec_ozeti": teklif_baglantisi.ozet(yeni)}, "bitis_tarihi", "2026-11-17"
        )
        self.assertEqual(self.hata(self.ac(yeni)), GECERSIZ)
        self.assertIsNone(self.teklif("TKL-0001")["baglanti"])

    def test_bitis_gunu_dahildir(self):
        belirtec = self.olustur("TKL-0001")[1]["belirtec"]
        onceki = frappe.conf.get("sp_bugun")
        try:
            frappe.conf.sp_bugun = "2026-11-30"
            self.assertEqual(self.ac(belirtec)[0], 200)
            frappe.conf.sp_bugun = "2026-12-01"
            self.assertEqual(self.hata(self.ac(belirtec)), GECERSIZ)
        finally:
            frappe.conf.sp_bugun = onceki

    def test_gecerlilik_gunu_gecmis_teklif_icin_baglanti_olusturmaz(self):
        frappe.db.set_value("SP CRM Teklif", "TKL-0001", "gecerlilik_tarihi", "2026-11-10")
        self.assertEqual(
            self.hata(self.olustur("TKL-0001")),
            [409, "teklif-suresi-doldu", "Teklifin geçerlilik günü geçti. Teklifi kopyalayın ve kopyaya yeni bir gün yazın."],
        )

    def test_muhasebe_baglanti_olusturamaz_baska_ortak_teklifi_goremez(self):
        self.kullanici = MUHASEBE
        self.assertEqual(self.hata(self.olustur("TKL-0001"))[:2], [403, "salt-okur"])
        self.assertEqual(self.iptal("TKL-0001")[0], 403)
        # TKL-0001 başka ortağın fırsatına bağlıdır. Ağ lideri bu teklifi göremez.
        self.kullanici = LIDER
        self.assertEqual(self.hata(self.olustur("TKL-0001"))[:2], [404, "kayit-yok"])
        self.assertEqual(self.olustur("TKL-9999")[0], 404)
        # Ağ lideri başka ortağın bağlantısını iptal edemez.
        self.kullanici = ORTAK
        self.olustur("TKL-0001")
        self.kullanici = LIDER
        self.assertEqual(self.iptal("TKL-0001")[0], 404)
        self.kullanici = ORTAK
        self.assertIsNotNone(self.teklif("TKL-0001")["baglanti"])

    def test_teklif_epostasi_gecerli_baglantiyi_tasir(self):
        istek = {"tur": "teklif", "kayit_turu": "firsat", "kayit_kodu": "FRS-0001", "teklif_kodu": "TKL-0001", "alanlar": {}}
        once = self.istek("POST", "crm/eposta/onizle", istek)[1]
        self.assertNotIn("Teklifi tarayıcınızda açın", once["duz_metin"])
        adres = self.olustur("TKL-0001")[1]["adres"]
        sonra = self.istek("POST", "crm/eposta/onizle", istek)[1]
        self.assertIn(f"Teklifi tarayıcınızda açın: {adres}", sonra["duz_metin"])
        self.assertIn(f'href="{adres}"', sonra["html"])
        self.assertIn(">Teklifi tarayıcınızda açın</a>", sonra["html"])

    def test_olusturma_ve_iptal_denetim_kaydina_yazilir(self):
        self.olustur("TKL-0001")
        self.iptal("TKL-0001")
        cumleler = frappe.get_all(
            "SP CRM Denetim", filters={"kayit_kodu": "TKL-0001"}, fields=["eylem", "cumle"], order_by="creation desc, name desc", limit=2
        )
        self.assertEqual(
            [(s.eylem, s.cumle) for s in cumleler],
            [
                ("kayit-degisikligi", "Seda Özdemir TKL-0001 numaralı teklifin web bağlantısını iptal etti."),
                ("kayit-degisikligi", "Seda Özdemir TKL-0001 numaralı teklif için web bağlantısı oluşturdu."),
            ],
        )


class TestBelirtecGuvenligi(BaglantiTesti):
    def test_belirtec_256_bit_rastgeledir_ve_veritabaninda_duz_metin_olarak_durmaz(self):
        belirtec = self.olustur("TKL-0001")[1]["belirtec"]
        # 32 rastgele bayt adrese güvenli harflerle 43 karakter olur.
        self.assertEqual(len(belirtec), 43)
        satir = frappe.db.sql(
            "select * from `tabSP CRM Teklif Baglantisi` where teklif = %s", ("TKL-0001",), as_dict=True
        )[0]
        self.assertEqual(satir.belirtec_ozeti, hashlib.sha256(belirtec.encode()).hexdigest())
        # Tablonun hiçbir sütununda belirtecin kendisi yoktur. `Password` alanı sütunda yıldız tutar.
        self.assertNotIn(belirtec, json.dumps(satir, default=str))
        self.assertEqual(set(satir.belirtec), {"*"})
        # Şifreli değer de belirtecin kendisi değildir.
        sifreli = frappe.db.sql(
            "select `password` from `__Auth` where doctype = %s and name = %s and fieldname = 'belirtec'",
            (teklif_baglantisi.TABLO, satir.name),
        )[0][0]
        self.assertNotIn(belirtec, sifreli)

    def test_iki_baglantinin_belirteci_farklidir(self):
        ilk = self.olustur("TKL-0001")[1]["belirtec"]
        self.iptal("TKL-0001")
        ikinci = self.olustur("TKL-0001")[1]["belirtec"]
        self.assertNotEqual(ilk, ikinci)
        self.assertEqual(frappe.db.count(teklif_baglantisi.TABLO, {"teklif": "TKL-0001"}), 2)

    def test_belge_baglanti_olusturulurken_saklanir_ve_urun_degisse_de_degismez(self):
        belirtec = self.olustur("TKL-0001")[1]["belirtec"]
        once = self.ac(belirtec)[1]["belge_html"]
        urun = frappe.db.get_value("SP CRM Teklif Kalemi", {"parent": "TKL-0001"}, "urun")
        frappe.db.set_value("CRM Product", urun, "product_name", "Sonradan değişen ad")
        self.assertEqual(self.ac(belirtec)[1]["belge_html"], once)
        self.assertNotIn("Sonradan değişen ad", once)

    def test_acik_uc_istek_sayisini_sinirlar(self):
        belirtec = self.olustur("TKL-0001")[1]["belirtec"]
        durumlar = [self.ac(belirtec)[0] for _ in range(teklif_baglantisi.ACIK_UC_SINIRI)]
        self.assertEqual(set(durumlar), {200})
        durum, yanit, basliklar = self.ac(belirtec)
        self.assertEqual([durum, yanit["kod"]], [429, "cok-istek"])
        self.assertEqual(sorted(yanit), ["kod", "mesaj"])
        self.assertEqual(basliklar.get("Cache-Control"), "no-store")
        # Yanlış belirteç denemeleri de sayılır.
        self.assertEqual(self.ac("Bilinmeyen-belirtec-0123456789abcdef")[0], 429)


class TestSayacAnahtari(BaglantiTesti):
    def test_istemci_sorguya_cmd_yazarak_yeni_sayac_acamaz(self):
        belirtec = self.olustur("TKL-0001")[1]["belirtec"]
        frappe.set_user("Guest")
        durumlar = [
            sinama.cagir("GET", f"teklif-baglantisi/{belirtec}", sorgu={"cmd": f"baska-{sira}"})[0]
            for sira in range(teklif_baglantisi.ACIK_UC_SINIRI + 1)
        ]
        self.assertEqual(durumlar[-1], 429)
        self.assertEqual(set(durumlar[:-1]), {200})


class TestOturumsuzErisim(BaglantiTesti):
    """Oturumsuz çalışan uçlar müşterinin ve takvim uygulamasının uçlarıdır. Yol tablosundaki öteki bütün uçlar 401 döner."""

    ORNEKLER = ("X-0001", "aday", "kisisel", "x1", "2026-10", "bugun", "0" * 64)
    # Bu ucu kişi değil sohbet sitesi çağırır. Uç oturum yerine ortak imza ister (`sohbet/urun_ucu.py`).
    IMZALI_UCLAR = (("POST", r"sohbet/urunler"),)

    def ornek_yol(self, desen: str) -> str:
        # Seçenekli alanda ilk seçenek yazılır. Örneğin `(?P<tur>adaylar|firsatlar)` yerine `adaylar`.
        secili = re.sub(r"\(\?P<\w+>([a-z-]+)\|[^)]*\)", r"\1", desen)
        for ornek in self.ORNEKLER:
            yol = re.sub(r"\(\?P<\w+>[^)]*\)", ornek, secili)
            if re.fullmatch(desen, yol):
                return yol
        self.fail(f"Örnek yol kurulamadı: {desen}")

    def test_acik_uctan_baska_hicbir_uc_oturumsuz_calismaz(self):
        frappe.set_user("Guest")
        acik = []
        for yontem, desen, _ in rest.YOLLAR:
            yol = self.ornek_yol(desen)
            govde = None if yontem in ("GET", "DELETE") else {}
            durum, yanit, _ = sinama.cagir(yontem, yol, govde)
            if (yontem, desen) in self.IMZALI_UCLAR:
                # İmzasız istek gövdesiz reddedilir. Sohbet ayarı boşsa uç hiç yokmuş gibi 404 döner.
                self.assertIn(durum, (401, 404))
                self.assertFalse(yanit)
                continue
            if durum != 401:
                acik.append((yontem, desen, durum))
                continue
            self.assertEqual(yanit["kod"], "oturum-yok", f"{yontem} {yol}")
        # Açık uçlar adresteki gizli belirteçle korunur. Belirteç bilinmiyorsa 404 döner.
        self.assertCountEqual(
            acik,
            [
                ("GET", r"teklif-baglantisi/(?P<belirtec>[^/]+)", 404),
                ("POST", r"teklif-baglantisi/(?P<belirtec>[^/]+)/onay", 404),
                ("GET", r"teklif/(?P<belirtec>[^/]+)", 404),
                ("GET", r"teklif/(?P<belirtec>[^/]+)/onay", 404),
                ("POST", r"teklif/(?P<belirtec>[^/]+)/onay", 404),
                ("GET", r"takvim-aboneligi/(?P<belirtec>[^/]+)\.ics", 404),
                ("GET", r"randevu/(?P<belirtec>[^/.]+)\.ics", 404),
                ("GET", r"randevu/(?P<belirtec>[^/.]+)", 404),
                ("POST", r"randevu/(?P<belirtec>[^/.]+)", 404),
                ("POST", r"takvim/microsoft-bildirimi", 202),
            ],
        )
        self.assertGreater(len(rest.YOLLAR), 100)


class TestOnYuzAdresi(BaglantiTesti):
    def test_adres_site_ayarindaki_on_yuz_adresiyle_kurulur(self):
        onceki = frappe.conf.get(adres.ON_YUZ_AYARI)
        try:
            frappe.conf[adres.ON_YUZ_AYARI] = "https://ornek-on-yuz.test/panel"
            yanit = self.olustur("TKL-0001")[1]
        finally:
            frappe.conf[adres.ON_YUZ_AYARI] = onceki
        self.assertEqual(yanit["adres"], f"https://ornek-on-yuz.test{UC}?yol=teklif/{yanit['belirtec']}")


class TestBackendAdresi(BaglantiTesti):
    """Ekranların adresi backend'e ulaşmıyorsa müşteriye backend'in kendi adresi verilir."""

    ON_YUZ = "https://ekran.ornek.test"

    def setUp(self):
        super().setUp()
        frappe.conf[adres.ON_YUZ_AYARI] = f"{self.ON_YUZ}/panel"
        self.sakliyi_sil()
        self.son_sonucu_sil()

    def tearDown(self):
        self.sakliyi_sil()
        self.son_sonucu_sil()
        super().tearDown()

    def sakliyi_sil(self):
        frappe.cache().delete_value(f"sp_backend_adresi:{self.ON_YUZ}")

    def son_sonucu_sil(self):
        frappe.cache().delete_value(f"sp_backend_adresi:{self.ON_YUZ}:son")

    def yanit(self, durum=200, govde=None):
        y = MagicMock(status_code=durum)
        if govde is None:
            y.json.side_effect = ValueError("JSON değil")
        else:
            y.json.return_value = govde
        return y

    def bul(self, **taklit) -> str:
        with patch.object(adres.requests, "get", **taklit):
            return adres.backend_adresi("istoc")

    def test_istegi_ileten_alan_adi_kullanilir_ve_sonuc_saklanir(self):
        self.assertEqual(self.bul(return_value=self.yanit(govde={"message": "pong"})), self.ON_YUZ)
        self.assertEqual(self.bul(side_effect=AssertionError("İkinci istek gitmemeli.")), self.ON_YUZ)

    def test_yalniz_ekran_dosyasi_veren_alan_adi_kullanilmaz(self):
        kendi = adres._kok(frappe.utils.get_url())
        self.assertEqual(self.bul(return_value=self.yanit(404)), kendi)
        self.sakliyi_sil()
        # Bazı sunucular bilinmeyen adreste de 200 ile ekran dosyası verir.
        self.assertEqual(self.bul(return_value=self.yanit(200)), kendi)

    def test_ulasilamayan_adres_ayardaki_gibi_kalir(self):
        self.assertEqual(self.bul(side_effect=adres.requests.ConnectionError("ağ yok")), self.ON_YUZ)
        self.sakliyi_sil()
        self.assertEqual(self.bul(return_value=self.yanit(503)), self.ON_YUZ)

    def test_kesinti_son_kesin_sonucu_degistirmez(self):
        kendi = self.bul(return_value=self.yanit(404))
        self.sakliyi_sil()
        self.assertEqual(self.bul(return_value=self.yanit(502)), kendi)
        self.assertNotEqual(kendi, self.ON_YUZ)
