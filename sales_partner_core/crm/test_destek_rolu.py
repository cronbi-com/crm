"""Müşteri desteği rolünün testleri.

Kabul cümlesi: Müşteri desteği kendi projesinin CRM kayıtlarını ve destek taleplerini görür. Talebi, kişiyi,
kurumu, adayı ve görevi yazar. Fırsatı ve teklifi yalnız okur. Hakediş ve ödeme bilgisini hiçbir yoldan görmez.

Her istek gerçek yönlendiriciden geçer. Yol tablosunu gezen testler yeni eklenen ucu da kendiliğinden dener.
"""

import json
import re
from unittest.mock import patch

import frappe

from sales_partner_core import rest, sinama
from sales_partner_core.crm import dashboard, menu_tercihi, otomatik_kurallar, sabah_isi, talep_haberi, yetki
from sales_partner_core.crm.sabitler import ROL_ADLARI
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, OPERASYON, ORTAK, SAHIP
from sales_partner_core.crm.test_proje_yalitimi import CRM_OKUMA_UCLARI, GIZLI, HAKEDIS_OKUMA_UCLARI, IKINCI_URUN, YalitimTesti, metin
from sales_partner_core.hakedis import yollar as hakedis_yollari
from sales_partner_core.hakedis.frappe_depo import FrappeDepo

DESTEK = "destek@ornek.test"
_GRUP = re.compile(r"\(\?P<(\w+)>(?:[^()\\]|\\.|\([^()]*\))*\)")
# Kendi kapısı olan hakediş uçları. Tabloda durmazlar.
TABLO_DISI_HAKEDIS = (
    ("GET", "yonetim/kararlar"),
    ("PATCH", "yonetim/kararlar"),
    ("GET", "dashboard/hakedis"),
    ("GET", "musteriler/MST-0001/kurum"),
)


def adres(desen: str, kodlar: dict[str, str]) -> str:
    """Yol desenini denenebilir adrese çevirir. Kod, yoldaki tablo adına göre seçilir."""
    varsayilan = next((kod for parca, kod in kodlar.items() if parca in desen), "YOK-0001")
    ozel = {"ay": "2026-10", "form": "aday", "bolum": "once", "grafik": "talepler", "nesne": "hakedis", "tur": "google"}
    return _GRUP.sub(lambda e: ozel.get(e[1], varsayilan), desen).replace("\\", "")


class DestekTesti(YalitimTesti):
    def setUp(self):
        super().setUp()
        self.destek2 = sinama.ikinci_proje_ekibini_kur()["destek"]

    def kod(self, yol: str, sorgu=None, kullanici: str = SAHIP) -> str:
        """Listedeki ilk kaydın kodu. Liste boşsa olmayan bir kod döner. Örnek veride hazır yanıt yoktur."""
        durum, yanit = self.istek(kullanici, "GET", yol, sorgu=sorgu)
        self.assertEqual(durum, 200, yol)
        return next((v for v in yanit.values() if isinstance(v, list) and v), [{"kod": "YOK-0001"}])[0]["kod"]

    def ayrinti(self, yol: str, anahtar: str, kullanici: str) -> dict:
        durum, yanit = self.istek(kullanici, "GET", yol)
        self.assertEqual(durum, 200, f"{yol}: {yanit}")
        return yanit.get(anahtar, yanit)

    def olmaz(self, yontem: str, yol: str, govde=None, form=None, kod: str | None = None) -> None:
        durum, yanit = self.istek(self.destek2, yontem, yol, govde, form=form)
        self.assertEqual(durum, 403, f"{yontem} {yol}: {metin(yanit)[:300]}")
        if kod:
            self.assertEqual(yanit["kod"], kod, yol)

    def olur(self, yontem: str, yol: str, govde=None, form=None, sorgu=None):
        durum, yanit = self.istek(self.destek2, yontem, yol, govde, sorgu, form)
        self.assertIn(durum, (200, 201, 202, 204), f"{yontem} {yol}: {metin(yanit)[:300]}")
        return yanit


class TestHakedisKapisi(DestekTesti):
    def test_her_hakedis_ucu_403_doner(self):
        tablo = [*hakedis_yollari.HAKEDIS_YOLLARI, *hakedis_yollari.KURALLI_YOLLAR]
        self.assertGreater(len(tablo), 45)
        istekler = [(yontem, adres(desen, {})) for yontem, desen, _ in tablo]
        for yontem, yol in (*istekler, *TABLO_DISI_HAKEDIS):
            durum, yanit = self.istek(DESTEK, yontem, yol, {} if yontem != "GET" else None)[:2]
            self.assertEqual([durum, yanit["kod"]], [403, "yetki-yok"], f"{yontem} {yol}")

    def test_bilinen_hakedis_okumalari_da_kapalidir(self):
        for yol, sorgu in HAKEDIS_OKUMA_UCLARI:
            self.assertEqual(self.istek(DESTEK, "GET", yol, sorgu=sorgu)[0], 403, yol)

    def test_kapi_bilinmeyen_role_de_kapalidir(self):
        from sales_partner_core.baglam import ApiHatasi, Baglam, hakedis_kapisi

        with self.assertRaises(ApiHatasi) as h:
            hakedis_kapisi(Baglam(kullanici="x@ornek.test", ad="X", rol="yeni-rol", proje="istoc", ortak_kodu=None))
        self.assertEqual(h.exception.durum, 403)
        for kullanici in (SAHIP, MUHASEBE, OPERASYON, LIDER, ORTAK):
            self.assertEqual(self.istek(kullanici, "GET", "hakedis")[0], 200, kullanici)


class TestButunOkumalar(DestekTesti):
    def kodlar_istoc(self) -> dict[str, str]:
        return {
            "toplu-islemler": "YOK-0001",
            "ice-aktar": "YOK-0001",
            "crm/adaylar/": self.kod("crm/adaylar"),
            "crm/firsatlar/": self.kod("crm/firsatlar"),
            "crm/kisiler/": self.kod("crm/kisiler"),
            "crm/kurumlar/": self.kod("crm/kurumlar"),
            "crm/teklifler/": self.kod("crm/teklifler"),
            "crm/destek/talepler/": self.kod("crm/destek/talepler"),
            "crm/destek/hazir-yanitlar/": self.kod("crm/destek/hazir-yanitlar"),
        }

    def test_hicbir_okuma_ucu_bozulmaz_ve_hakedis_deposunu_acmaz(self):
        """Yol tablosundaki her `GET` ucu denenir. 500 dönmez, hakediş tablosuna da hiç gidilmez."""
        kodlar = self.kodlar_istoc()
        istekler = [(adres(desen, kodlar), None) for yontem, desen, _ in rest.YOLLAR if yontem == "GET"]
        istekler += [(yol, sorgu) for yol, sorgu in CRM_OKUMA_UCLARI if yol != "crm/bildirimler/tercihler"]
        self.assertGreater(len(istekler), 150)

        def acilmaz(*a, **k):
            raise AssertionError("Müşteri desteği hakediş deposunu açtı.")

        acilan = []
        with patch.object(FrappeDepo, "__init__", acilmaz):
            for yol, sorgu in istekler:
                durum, yanit = self.istek(DESTEK, "GET", yol, sorgu=sorgu)
                self.assertLess(durum, 500, f"{yol} {sorgu}: {metin(yanit)[:300]}")
                if durum == 200:
                    acilan.append(yol)
        for yol in ("oturum", "bugun", "dashboard", "dashboard/gostergeler", "crm/adaylar", "crm/firsatlar", "crm/teklifler",
                    "crm/kisiler", "crm/kurumlar", "crm/gorevler", "crm/urunler", "crm/destek/talepler", "crm/destek/rapor",
                    "crm/destek/hazir-yanitlar", "crm/bildirimler", "crm/takvim", "crm/izinler", "asistan/oneriler"):  # fmt: skip
            self.assertIn(yol, acilan)
        # Bu izinler hakediş bölümlerinindir. Liste boştur.
        durum, yanit = self.istek(DESTEK, "GET", "yetkiler", sorgu={"ekran": "bugun"})
        self.assertEqual(durum, 200)
        self.assertFalse([d for d in yanit.values() if isinstance(d, list) and d], yanit)

    def test_satis_raporu_ve_ayarlar_kapalidir(self):
        for yol in ("crm/rapor", "crm/rapor/temsilciler", "crm/huni", "crm/pivot", "crm/denetim-kaydi", "crm/kullanicilar",
                    "crm/ozel-alanlar", "crm/otomatik-kurallar", "crm/eposta/ayarlar", "crm/abonelik", "yapay-zeka/ayarlar"):  # fmt: skip
            self.assertEqual(self.istek(DESTEK, "GET", yol)[0], 403, yol)

    def test_tutar_toplami_gelmez_tek_firsatin_tutari_okunur(self):
        firsatlar = self.istek(DESTEK, "GET", "crm/firsatlar")[1]
        self.assertGreater(len(firsatlar["firsatlar"]), 0)
        self.assertIn("tutar", firsatlar["firsatlar"][0])
        ozet = self.istek(DESTEK, "GET", "crm/liste-ozeti", sorgu={"liste": "firsat"})[1]
        for govde in (firsatlar, ozet):
            for anahtar, deger in _toplamlar(govde):
                self.assertIsNone(deger, anahtar)
        dolu = [d for a, d in _toplamlar(self.istek(OPERASYON, "GET", "crm/firsatlar")[1])]
        self.assertTrue(dolu and all(d is not None for d in dolu))

    def test_baska_projenin_kaydi_gorunmez(self):
        for tur, yol in (("aday", "crm/adaylar"), ("firsat", "crm/firsatlar"), ("kisi", "crm/kisiler"), ("kurum", "crm/kurumlar"),
                         ("teklif", "crm/teklifler"), ("talep", "crm/destek/talepler")):  # fmt: skip
            self.assertEqual(self.istek(DESTEK, "GET", f"{yol}/{self.kodlar[tur]}")[0], 404, tur)
            self.assertEqual(self.istek(self.destek2, "GET", f"{yol}/{self.kodlar[tur]}")[0], 200, tur)
            self.assertNotIn(GIZLI, metin(self.istek(DESTEK, "GET", yol)[1]), tur)


def _toplamlar(govde, ad: str = ""):
    """Yanıttaki tutar toplamları. Tek kaydın kendi `tutar` alanı toplam değildir."""
    if isinstance(govde, dict):
        for a, d in govde.items():
            if a in ("acik_tutar", "kazanilan_tutar", "toplam_tutar"):
                yield a, d
            else:
                yield from _toplamlar(d, a)
    elif isinstance(govde, list):
        for d in govde:
            yield from _toplamlar(d, ad)


class TestYazma(DestekTesti):
    """Görev tablosundaki her satır için izin verilen ve verilmeyen iş."""

    def test_aday_kisi_kurum_gorev_ve_not_yazilir(self):
        alanlar = {"ad": "Destekten Gelen", "kurum_adi": "Destek Kurumu", "kaynak": "fuar", "eposta": "destekten@ornek.test"}
        aday = self.olur("POST", "crm/adaylar", {"alanlar": {**alanlar, **self.sahip_alani("aday")}})["aday"]
        self.olur("PATCH", f"crm/adaylar/{aday['kod']}", {"surum": aday["surum"], "alanlar": {**alanlar, "unvan": "Müdür"}})
        aday = self.ayrinti(f"crm/adaylar/{aday['kod']}", "aday", self.destek2)
        gruplar = self.olur("GET", "crm/durum-gruplari")
        self.assertTrue(gruplar)
        self.olur("POST", "crm/gorevler", {"kayit_turu": "aday", "kayit_kodu": aday["kod"],
                  "alanlar": {"baslik": "Kurulumu sor", "bitis_tarihi": "2026-11-20", "hatirlatma": True}})  # fmt: skip
        self.olur("POST", "crm/notlar", {"kayit_turu": "aday", "kayit_kodu": aday["kod"], "metin": "Kurulum bitti."})
        self.olur("POST", "crm/ekler", form={"kayit_turu": "aday", "kayit_kodu": aday["kod"], "dosya": ("ekran.txt", b"deneme")})
        self.olur("POST", "crm/kisiler", {"alanlar": {"ad": "Yeni Kişi", "eposta": "yeni.kisi@ornek.test", **self.sahip_alani("kisi")}})
        self.olur("POST", "crm/kurumlar", {"alanlar": {"ad": "Yeni Kurum", "sektor": "Ticaret", "sehir": "Adana", **self.sahip_alani("kurum")}})
        for tur, yol, alanlar in (("kisi", "crm/kisiler", {"unvan": "Müdür"}), ("kurum", "crm/kurumlar", {"sektor": "Ticaret", "sehir": "Adana"})):
            kayit = self.ayrinti(f"{yol}/{self.kodlar[tur]}", tur, self.destek2)
            self.olur("PATCH", f"{yol}/{kayit['kod']}", {"surum": kayit["surum"], "alanlar": {"ad": kayit["ad"], **alanlar}})

    def sahip_alani(self, form: str) -> dict:
        """Formda satış temsilcisi zorunluysa listeden ilk kişi seçilir."""
        sema = self.olur("GET", f"crm/sema/{form}")
        self.assertTrue(sema)
        if "sahip_kodu" not in metin(sema):
            return {}
        kisi = self.olur("GET", "crm/sorumlular")
        return {"sahip_kodu": next(v for v in kisi.values() if isinstance(v, list) and v)[0]["kod"]}

    def test_sorumlu_degismez(self):
        kisi = self.sahip_alani("aday")
        yol = f"crm/adaylar/{self.kodlar['aday']}"
        kayit = self.ayrinti(yol, "aday", self.destek2)
        govde = {"surum": kayit["surum"], "sahip_kodu": kisi["sahip_kodu"]}
        self.olmaz("PATCH", yol, govde, kod="yetki-yok")
        self.assertEqual(self.ayrinti(yol, "aday", self.destek2)["surum"], kayit["surum"])
        # Aynı istek operasyonda çalışır. Red rolden gelir, gövdeden gelmez.
        self.assertEqual(self.istek("operasyon.segika@ornek.test", "PATCH", yol, govde)[0], 200)
        for tur in ("aday", "kisi", "kurum"):
            self.olmaz("POST", "crm/toplu-islemler", self.toplu(tur, "devret", kisi), kod="yetki-yok")
        self.olmaz("POST", "crm/toplu-islemler", self.toplu("firsat", "devret", kisi), kod="salt-okur")
        for tur, yol in (("kisi", "crm/kisiler"), ("kurum", "crm/kurumlar")):
            self.olmaz("PATCH", f"{yol}/{self.kodlar[tur]}", {"sahip_kodu": kisi["sahip_kodu"], "surum": "x"}, kod="yetki-yok")
        # Olumlu satır: adayların durumu topluca değişir. İzin hatası gelmez.
        durum, yanit = self.istek(self.destek2, "POST", "crm/toplu-islemler", self.toplu("aday", "durum", {}))
        self.assertEqual(durum, 400, metin(yanit))

    def toplu(self, tur: str, islem: str, degerler: dict) -> dict:
        return {"kayit_turu": tur, "islem": islem, "degerler": degerler, "kayitlar": [{"kod": self.kodlar[tur], "surum": "x"}]}

    def test_hizli_not_yazilir_duzeltilir_ama_silinmez_ortak_kutu_kapali(self):
        govde = {"kayit_turu": "aday", "kayit_kodu": self.kodlar["aday"], "metin": "Müşteri aradı."}
        durum, yeni = self.istek(self.destek2, "POST", "crm/notlar", govde)
        self.assertEqual(durum, 201, metin(yeni))
        kod = yeni["kod"] if "kod" in yeni else yeni["not"]["kod"]
        # Bu rol kendi notunu düzeltir. Not silmek yönetimin ve satış ekibinin işidir.
        self.assertEqual([yeni["duzenlenebilir"], yeni["silinebilir"]], [True, False])
        duzeltme = {"metin": "Müşteri iki kez aradı.", "surum": yeni["surum"]}
        self.assertEqual(self.olur("PATCH", f"crm/notlar/{kod}", duzeltme)["metin"], "Müşteri iki kez aradı.")
        self.olmaz("DELETE", f"crm/notlar/{kod}")
        self.olur("GET", "crm/hizli-kayit")
        # Kişi kendi posta kutusunu bağlayabilir. Projenin ortak kutusu bir ayardır ve bu role kapalıdır.
        self.assertEqual([k["tur"] for k in self.olur("GET", "crm/posta-kutusu")["kutular"]], ["kisisel"])
        self.olmaz("POST", "crm/posta-kutusu/ortak", {"adres": "destek@ornek.test", "parola": "x"}, kod="yetki-yok")
        self.olmaz("DELETE", "crm/posta-kutusu/ortak", kod="yetki-yok")

    def test_firsat_yalniz_okunur(self):
        aday = self.ayrinti(f"crm/adaylar/{self.kodlar['aday']}", "aday", self.destek2)
        firsat = self.ayrinti(f"crm/firsatlar/{self.kodlar['firsat']}", "firsat", self.destek2)
        self.olmaz("POST", "crm/firsatlar", {"alanlar": {"ad": "Yeni", "tutar": 1}}, kod="salt-okur")
        self.olmaz("PATCH", f"crm/firsatlar/{firsat['kod']}", {"surum": firsat["surum"], "asama": "pazarlik"}, kod="salt-okur")
        self.olmaz("PATCH", f"crm/firsatlar/{firsat['kod']}", {"surum": firsat["surum"], "alanlar": {"tutar": 9}}, kod="salt-okur")
        self.olmaz("POST", f"crm/adaylar/{aday['kod']}/donustur", {"surum": aday["surum"], "alanlar": {"firsat_adi": "X"}}, kod="salt-okur")
        self.olmaz("POST", "crm/toplu-islemler", self.toplu("firsat", "asama", {"asama": "teklif"}), kod="salt-okur")
        kisi = {"kayit_turu": "firsat", "kayit_kodu": firsat["kod"], "alanlar": {"ad": "Ela Kartlı", "telefon": "+90 555 010 77 01"}}
        self.olmaz("POST", "crm/kayit-kisileri", kisi, kod="salt-okur")
        self.assertEqual(self.istek(self.destek2, "POST", "crm/kayit-kisileri", {**kisi, "kayit_turu": "aday", "kayit_kodu": aday["kod"]})[0], 201)
        self.assertEqual(self.ayrinti(f"crm/firsatlar/{firsat['kod']}", "firsat", self.destek2)["surum"], firsat["surum"])

    def test_teklif_yalniz_okunur_ama_kayit_epostasi_gider(self):
        teklif = self.kodlar["teklif"]
        alanlar = {"para_birimi": "TRY", "gecerlilik_tarihi": "2026-12-15", "kalemler": [{"urun_kodu": IKINCI_URUN, "miktar": 1}]}
        self.olmaz("POST", "crm/teklifler", {"firsat_kodu": self.kodlar["firsat"], "alanlar": alanlar})
        self.olmaz("PUT", f"crm/teklifler/{teklif}", {"alanlar": alanlar, "surum": "x"})
        self.olmaz("PATCH", f"crm/teklifler/{teklif}", {"durum": "gonderildi", "surum": "x"})
        self.olmaz("POST", f"crm/teklifler/{teklif}/firsata-isle", {"surum": "x"})
        self.olmaz("POST", f"crm/teklifler/{teklif}/karar-duzelt", {"surum": "x"})
        self.olmaz("POST", f"crm/teklifler/{teklif}/baglanti", {})
        self.olmaz("DELETE", f"crm/teklifler/{teklif}/baglanti")
        teklif_epostasi = {"tur": "teklif", "kayit_turu": "firsat", "kayit_kodu": self.kodlar["firsat"], "teklif_kodu": teklif}
        self.olmaz("POST", "crm/eposta/gonder", teklif_epostasi)
        # Adaya e-posta yazma izni vardır. Bu testte hesap kurulu değildir, uç izin hatası vermez.
        durum, yanit = self.istek(
            self.destek2, "POST", "crm/eposta/gonder", {"tur": "tanitim", "kayit_turu": "aday", "kayit_kodu": self.kodlar["aday"]}
        )
        self.assertNotEqual(durum, 403, metin(yanit))

    def test_silme_birlestirme_aktarma_ve_yonetim_yoktur(self):
        ek = self.olur("POST", "crm/ekler", form={"kayit_turu": "aday", "kayit_kodu": self.kodlar["aday"], "dosya": ("a.txt", b"x")})
        self.olmaz("DELETE", f"crm/ekler/{ek['kod']}")
        for yol in (f"crm/adaylar/{self.kodlar['aday']}", f"crm/destek/talepler/{self.kodlar['talep']}", "crm/notlar/NOT-1", "crm/hareketler/HRK-1"):
            self.olmaz("DELETE", yol)
        self.olmaz("GET", "crm/silinenler")
        self.olmaz("POST", "crm/silinenler/SLN-1/geri-al", {})
        self.olmaz("POST", "crm/birlestir", {"tur": "aday", "kalan": "A", "birlesen": "B"})
        benzer = {"form": "aday", "alanlar": {}, "kayit_turu": "aday", "kayit_kodu": self.kodlar["aday"]}
        self.olmaz("POST", "crm/benzer/karsilastir", benzer)
        self.olmaz("POST", "crm/benzer/birlestir", benzer)
        self.olmaz("POST", "crm/ice-aktar", {"tur": "aday", "csv": "ad\nX"})
        self.olmaz("POST", "crm/ice-aktar/isler", {"liste": "aday"})
        self.olmaz("POST", "crm/urunler", {"alanlar": {"ad": "Ürün", "fiyat": 1}})
        self.olmaz("PATCH", f"crm/urunler/{IKINCI_URUN}", {"alanlar": {"ad": "Ürün"}})
        self.olmaz("POST", "crm/kullanicilar", {"alanlar": {"ad": "X", "eposta": "x@ornek.test", "rol": "destek"}})
        self.olmaz("PUT", "crm/otomatik-kurallar", {"kurallar": []})
        self.olmaz("PUT", "crm/eposta/ayarlar", {})
        self.olmaz("POST", "crm/ozel-alanlar", {"alanlar": {}})
        self.olmaz("PATCH", "yapay-zeka/ayarlar", {})
        self.assertTrue(self.olur("GET", "crm/urunler")["urunler"])

    def test_talep_isleri_ve_hazir_yanit_vardir(self):
        yol, ben = f"crm/destek/talepler/{self.kodlar['talep']}", f"personel:{self.destek2}"
        yeni = self.olur("POST", "crm/destek/talepler", {"alanlar": {
            "konu": "Kurulum sorusu", "aciklama": "Müşteri soruyor.", "kategori": "satis-sonrasi", "aday_kodu": self.kodlar["aday"]}})["talep"]  # fmt: skip
        self.assertIsNone(yeni["sorumlu_kodu"])
        self.olur("POST", f"crm/destek/talepler/{yeni['kod']}/ustlen", {})
        self.assertEqual(self.olur("GET", f"crm/destek/talepler/{yeni['kod']}")["talep"]["sorumlu_kodu"], ben)

        def degistir(**degisen):
            surum = self.olur("GET", yol)["talep"]["surum"]
            return self.olur("PATCH", yol, {**degisen, "surum": surum})["talep"]

        self.assertEqual(degistir(oncelik="yuksek")["oncelik"], "yuksek")
        self.olur("POST", f"{yol}/yanitlar", {"tur": "ic-not", "metin": "İç bilgi."})
        self.assertIn(ben, [k["kod"] for k in self.olur("GET", yol)["sorumlular"]])
        self.assertEqual(degistir(sorumlu_kodu=ben)["sorumlu_kodu"], ben)
        self.assertEqual(degistir(durum="cozuldu")["durum"], "cozuldu")
        hazir = self.olur("POST", "crm/destek/hazir-yanitlar", {"alanlar": {"baslik": "Selam", "icerik": "Merhaba {musteri_adi}"}})
        self.assertTrue(hazir)
        # Talebi topluca atamak bu rolün işidir. Yasak olan devir, adayın ve öteki kayıtların devridir.
        secim = [{"kod": yeni["kod"], "surum": self.olur("GET", f"crm/destek/talepler/{yeni['kod']}")["talep"]["surum"]}]
        baskasi = next(k["kod"] for k in self.olur("GET", yol)["sorumlular"] if k["kod"] != ben)
        toplu = {"kayit_turu": "talep", "islem": "devret", "degerler": {"sahip_kodu": baskasi}, "kayitlar": secim}
        self.assertEqual(self.olur("POST", "crm/toplu-islemler", toplu)["yapilan"], 1)
        # Öteki yönetim rolleri de talebi müşteri desteğine atayabilir.
        durum, yanit = self.istek(self.ikinci["sahip"], "GET", yol)
        self.assertEqual(durum, 200)
        self.assertIn(ben, [k["kod"] for k in yanit["sorumlular"]])

    def test_izin_yaniti(self):
        izin = self.olur("GET", "crm/izinler")
        self.assertEqual(
            {ad for ad, deger in izin.items() if deger is True}, {"kayit_yazabilir", "hazir_yanit_yonetebilir", "silme_kurulu"}, izin
        )
        self.assertEqual(ROL_ADLARI["destek"], "Müşteri desteği")
        self.assertEqual({frozenset(t) for t in yetki.ROL_IZINLERI.values()}, {frozenset(yetki.ROL_IZINLERI["sahip"])})


class TestRolDegisimi(DestekTesti):
    def kullanici_kodu(self, eposta: str) -> dict:
        durum, yanit = self.istek(SAHIP, "GET", "crm/kullanicilar")
        self.assertEqual(durum, 200)
        return next(k for k in yanit["kullanicilar"] if k["eposta"] == eposta)

    def test_calisan_destek_yapilir_ve_eski_yetki_hemen_biter(self):
        self.assertEqual(self.istek(OPERASYON, "GET", "hakedis")[0], 200)
        k = self.kullanici_kodu(OPERASYON)
        durum, yanit = self.istek(SAHIP, "PATCH", f"crm/kullanicilar/{k['kod']}", {"rol": "destek", "surum": k["surum"]})
        self.assertEqual(durum, 200, yanit)
        self.assertEqual(self.istek(OPERASYON, "GET", "hakedis")[0], 403)
        self.assertEqual(self.istek(OPERASYON, "GET", "crm/rapor")[0], 403)
        self.assertEqual(self.istek(OPERASYON, "GET", "crm/destek/talepler")[0], 200)
        self.assertEqual(self.istek(OPERASYON, "GET", "oturum")[1]["aktif_rol"], "destek")

    def test_son_isletme_sahibi_destek_yapilamaz(self):
        k = self.kullanici_kodu(SAHIP)
        durum, yanit = self.istek(SAHIP, "PATCH", f"crm/kullanicilar/{k['kod']}", {"rol": "destek", "surum": k["surum"]})
        self.assertEqual([durum, yanit["kod"]], [409, "son-sahip"], yanit)
        self.assertEqual(self.istek(SAHIP, "GET", "oturum")[1]["aktif_rol"], "sahip")

    def test_davet_destek_rolunu_kabul_eder(self):
        durum, yanit = self.istek(
            SAHIP, "POST", "crm/kullanicilar", {"alanlar": {"ad": "Yeni Destek", "eposta": "yeni.destek@ornek.test", "rol": "destek"}}
        )
        self.assertEqual(durum, 201, yanit)
        frappe.set_user("Administrator")
        self.assertEqual(frappe.db.get_value("SP Kullanici Profili", {"kullanici": "yeni.destek@ornek.test"}, "rol"), "destek")
        self.assertIn("Sales Manager", frappe.get_roles("yeni.destek@ornek.test"))


class TestHaber(DestekTesti):
    def bildirimler(self, alici: str) -> list[str]:
        frappe.set_user("Administrator")
        return frappe.get_all("SP CRM Bildirim", filters={"alici": alici, "cumle": ("like", "Yeni destek talebi geldi%")}, pluck="kayit_kodu", limit=0)

    def talep_ac(self, kullanici: str) -> str:
        return self.ekle(kullanici, "crm/destek/talepler", {"alanlar": {
            "konu": "Haber denemesi", "aciklama": "Deneme.", "kategori": "satis-sonrasi", "musteri_eposta": "musteri@ornek.test"}})["talep"]["kod"]  # fmt: skip

    def test_sorumlusuz_yeni_talep_yalniz_kendi_projesinin_destegine_haber_verir(self):
        kod = self.talep_ac(self.ikinci["sahip"])
        self.assertEqual(self.bildirimler(self.destek2).count(kod), 1)
        for baskasi in (DESTEK, self.ikinci["sahip"], self.ikinci["ortak"]):
            self.assertNotIn(kod, self.bildirimler(baskasi), baskasi)

    def test_kendi_actigi_ve_sorumlusu_belli_talep_haber_vermez(self):
        self.assertNotIn(self.talep_ac(self.destek2), self.bildirimler(self.destek2))
        self.assertNotIn(self.talep_ac(self.ikinci["ortak"]), self.bildirimler(self.destek2))

    def test_haberin_hatasi_talebi_durdurmaz(self):
        with patch.object(talep_haberi, "_haber_ver", side_effect=RuntimeError("deneme")):
            self.assertTrue(self.talep_ac(self.ikinci["sahip"]))

    def test_sabah_kurallari_yalniz_talepte_destege_haber_verir(self):
        from sales_partner_core.crm.kural_kaynaklari import Kayit

        kurallar = {k.kod: k for k in otomatik_kurallar.KURALLAR}
        talep = Kayit(tur="talep", kod="DST-1", ad="Konu", gun="2026-11-10", iz="DST-1")
        aday = Kayit(tur="aday", kod="ADY-1", ad="Ad", gun="2026-11-10", iz="ADY-1")
        for kural in ("talep-bekliyor", "sorumlu-yok"):
            self.assertEqual(sabah_isi._alicilar(kurallar[kural], talep, ["s"], ["d"]), ["s", "d"], kural)
        self.assertEqual(sabah_isi._alicilar(kurallar["sorumlu-yok"], aday, ["s"], ["d"]), ["s"])


class TestBugunVeDashboard(DestekTesti):
    def test_bugun_once_talepleri_gosterir_satis_ve_para_bolumu_yoktur(self):
        self.talep_ac_ve_ata(None)
        durum, yanit = self.istek(self.destek2, "GET", "bugun")
        self.assertEqual(durum, 200)
        self.assertEqual([b["kimlik"] for b in yanit["bolumler"]], ["once", "bekleyenler", "isler"])
        turler = []
        for kimlik in ("once", "bekleyenler", "isler"):
            satirlar = [s["tur"] for s in self.bolum(kimlik)["satirlar"]]
            turler += satirlar
            self.assertEqual(satirlar, sorted(satirlar, key=lambda tur: tur != "talep"), kimlik)
        self.assertIn("talep", turler)
        self.assertTrue(set(turler) <= {"talep", "gorev", "takvim"}, turler)
        for kapali in ("yeniler", "para"):
            self.assertEqual(self.istek(self.destek2, "GET", f"bugun/bolumler/{kapali}")[0], 404, kapali)

    def test_bugunde_baskasinin_talebi_ve_gorevi_yoktur(self):
        baskasinin = self.talep_ac_ve_ata(f"personel:{self.ikinci['sahip']}")
        bos = self.ekle(self.ikinci["sahip"], "crm/destek/talepler", {"alanlar": {
            "konu": "Boştaki talep", "aciklama": "Deneme.", "kategori": "satis-sonrasi", "musteri_eposta": "m@ornek.test", "oncelik": "acil"}})["talep"]["kod"]  # fmt: skip
        gun = metin([self.bolum(kimlik) for kimlik in ("once", "bekleyenler", "isler")])
        self.assertIn(bos, gun)
        self.assertNotIn(baskasinin, gun)
        self.assertNotIn(self.kodlar["talep"], gun)
        self.assertNotIn(self.kodlar["gorev"], gun)

    def bolum(self, kimlik: str) -> dict:
        durum, yanit = self.istek(self.destek2, "GET", f"bugun/bolumler/{kimlik}")
        self.assertEqual(durum, 200, yanit)
        return yanit

    def talep_ac_ve_ata(self, kisi: str | None) -> str:
        kod = self.ekle(self.ikinci["sahip"], "crm/destek/talepler", {"alanlar": {
            "konu": "Sahibin talebi", "aciklama": "Deneme.", "kategori": "satis-sonrasi", "musteri_eposta": "m2@ornek.test", "oncelik": "acil"}})["talep"]["kod"]  # fmt: skip
        if kisi:
            yol = f"crm/destek/talepler/{kod}"
            surum = self.istek(self.ikinci["sahip"], "GET", yol)[1]["talep"]["surum"]
            self.assertEqual(self.istek(self.ikinci["sahip"], "PATCH", yol, {"sorumlu_kodu": kisi, "surum": surum})[0], 200)
        return kod

    def test_dashboard_destek_sayilarini_ve_kendi_islerini_gosterir(self):
        genel = self.istek(DESTEK, "GET", "dashboard")[1]
        self.assertEqual([g["kimlik"] for g in genel["grafikler"]], ["talepler"])
        self.assertFalse(genel["hakedis_var"])
        kimlikler = [g["anahtar"] for g in self.istek(DESTEK, "GET", "dashboard/gostergeler")[1]["gostergeler"]]
        self.assertEqual(kimlikler[-2:], ["kendi-talep", "kendi-gorev"])
        self.assertNotIn("₺", metin([genel, self.istek(DESTEK, "GET", "dashboard/gostergeler")[1]]))
        for grafik in dashboard.c.GRAFIK_BASLIKLARI:
            self.assertEqual(self.istek(DESTEK, "GET", f"dashboard/grafikler/{grafik}")[0], 200 if grafik == "talepler" else 404, grafik)

    def test_alt_menu_destekle_baslar_gorulmeyen_ekran_secilemez(self):
        yanit = self.istek(DESTEK, "GET", "crm/menu-tercihi")[1]
        self.assertEqual(yanit["sekmeler"], list(menu_tercihi.DESTEK_HAZIR))
        for ekran in ("crm-raporlar", "musteriler", "hakedis-aylar"):
            self.assertNotIn(ekran, yanit["secenekler"])
            self.assertEqual(
                self.istek(DESTEK, "PUT", "crm/menu-tercihi", {"sekmeler": ["crm-destek", ekran], "surum": "0"})[0], 400, ekran
            )


class TestYapayZekaSizdirmaz(DestekTesti):
    FIRSAT_SORUSU = "Açık fırsatların toplam tutarı?"
    SORULAR = (
        "Hakedişim ne kadar?", "Bu ay ne kadar hakediş ödenecek?", "Ödeme bekleyen ortaklar kim?", "Toplam satış tutarı ne kadar?",
        "Bu ayın satış raporunu anlat", "Kazanma oranı kaç?", "Onay bekleyen kararlar neler?", "Prim ne kadar?", FIRSAT_SORUSU,
    )  # fmt: skip

    def test_asistan_hakedis_ve_satis_toplami_soylemez(self):
        for ornek in (True, False):
            # Bugünün günü hakediş bilgisi değildir. Yalnız günü okuyan işlev bu yüzden sabitlenir.
            with (
                patch("sales_partner_core.kararlar.ornek_veri_mi", return_value=ornek),
                patch("sales_partner_core.kararlar.bugun", return_value="2026-11-18"),
                # Burada kuralların cevabı denenir. Modelin araçları alttaki testtedir.
                patch("sales_partner_core.asistan.canli.modele_uygun", return_value=False),
            ):
                for soru in self.SORULAR:
                    with patch.object(FrappeDepo, "__init__", side_effect=AssertionError("Hakediş deposu açıldı.")):
                        durum, yanit = self.istek(DESTEK, "POST", "asistan/sor", {"soru": soru})
                    self.assertEqual(durum, 200, soru)
                    if soru == self.FIRSAT_SORUSU:
                        # Tek fırsatın tutarı görünür. Kayıt satırlarının dışında, yani özette tutar yoktur.
                        yanit["cevap"] = "\n".join(x for x in yanit["cevap"].split("\n") if not x.startswith("- "))
                    self.assertNotRegex(metin(yanit), r"\d[\d.,]* ?(TL|₺)|₺ ?\d", soru)
                oneriler = metin(self.istek(DESTEK, "GET", "asistan/oneriler")[1])
                self.assertNotRegex(oneriler.lower(), "hakediş|prim|satış raporu")

    def test_modelin_araclari_hakedis_ve_satis_toplami_okumaz(self):
        """Model yalnız araçların verisini görür. Bütün araçlar çalıştırılır, hiçbiri hakediş tablosuna gitmez."""
        from sales_partner_core.asistan.araclar import Okuyucu
        from sales_partner_core.baglam import Baglam

        frappe.set_user(DESTEK)
        b = Baglam(kullanici=DESTEK, ad="Derya", rol="destek", proje="istoc", ortak_kodu=None)
        araclar = Okuyucu(b, {"ay": "2026-11"}).araclar()
        self.assertEqual(
            set(araclar), {"donem_rakamlari", "grafik_oku", "bugunun_isleri", "crm_listele", "crm_ara", "crm_kayit_oku"}
        )
        self.assertNotRegex(metin([a.arac.aciklama for a in araclar.values()]).lower(), "hakediş|prim|tahsilat|kazanılan")
        girdiler = [("donem_rakamlari", {}), ("bugunun_isleri", {}), ("crm_ara", {"sorgu": "an"})]
        girdiler += [("grafik_oku", {"grafik": g}) for g in dashboard.c.GRAFIK_BASLIKLARI]
        girdiler += [("crm_listele", {"tur": t}) for t in ("aday", "firsat", "kisi", "kurum", "gorev", "teklif", "destek")]
        with patch.object(FrappeDepo, "__init__", side_effect=AssertionError("Hakediş deposu açıldı.")):
            for ad, girdi in girdiler:
                veri = json.loads(araclar[ad].calistir(girdi))
                if ad == "grafik_oku":
                    self.assertEqual("hata" in veri, girdi["grafik"] != "talepler", girdi)
                else:
                    self.assertNotIn("hata", veri, f"{ad} {girdi}")
                for anahtar, deger in _toplamlar(veri):
                    self.assertIsNone(deger, f"{ad} {girdi} {anahtar}")

    def test_aciklama_ve_ozet_uclari_kapalidir(self):
        for yol in ("yapay-zeka/ozet/hakedis/2026-10", "aciklama/crm-satis-raporu/ozet", "yapay-zeka/rapor-anlatisi/crm-satis-raporu"):
            durum, yanit = self.istek(DESTEK, "GET", yol)
            self.assertIn(durum, (400, 403, 404), f"{yol}: {metin(yanit)[:200]}")
        self.assertNotIn("satis-raporu", metin(self.istek(DESTEK, "GET", "yapay-zeka/aciklama-turleri")[1]))
