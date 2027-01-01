"""Denetim kaydında eski ve yeni değerin testleri.

Kabul cümlesi: İşletme sahibi bir satırda kimin, ne zaman, hangi kaydı, hangi değerden hangi değere değiştirdiğini okur.
Alanın adı formdaki adıdır, değer ekranda okunacak hâldedir. Her istek gerçek yönlendiriciden geçer.
"""

import json
from unittest.mock import patch

import frappe

from sales_partner_core.crm import denetim, yonetim
from sales_partner_core.crm.kayitlar import GORULMEYEN_KURUM
from sales_partner_core.crm.sabitler import ADAY_DURUM_ADLARI, ROL_ADLARI
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, OPERASYON, ORTAK, SAHIP
from sales_partner_core.crm.test_firsat_talep_duzeltme import FIRSAT, TALEP, DuzeltmeTesti
from sales_partner_core.crm.test_silme import DESTEK

ADAY = "ADY-0002"


def d(alan: str, eski: str | None, yeni: str | None) -> dict:
    return {"alan": alan, "eski": eski, "yeni": yeni}


class DegerTesti(DuzeltmeTesti):
    maxDiff = None

    def satirlar(self, adet: int = 1) -> list[dict]:
        """İşletme sahibinin gördüğü son satırlar. Yeni satır başta durur."""
        return self.al(SAHIP, "crm/denetim-kaydi")["kayitlar"][:adet]

    def son(self) -> list[dict]:
        return self.satirlar()[0]["degisiklikler"]

    def tamam(self, kullanici: str, yontem: str, yol: str, govde: dict) -> dict:
        durum, yanit = self.istek(kullanici, yontem, yol, govde)
        self.assertIn(durum, (200, 201), yanit)
        return yanit

    def yaz(self, tur: str, kod: str, degisen: dict, kullanici: str = SAHIP) -> dict:
        """Ekran gibi yazar: form bütün alanlarıyla gider, boş alanın anahtarı gitmez."""
        ilk = self.al(kullanici, f"crm/{tur}/{kod}")
        tekil = {"adaylar": "aday", "kisiler": "kisi", "kurumlar": "kurum", "firsatlar": "firsat"}[tur]
        form = ilk.get("form_degerleri") or ilk[tekil].get("form_degerleri")
        alanlar = {ad: deger for ad, deger in {**form, **degisen}.items() if deger is not None}
        return self.tamam(kullanici, "PATCH", f"crm/{tur}/{kod}", {"alanlar": alanlar, "surum": ilk[tekil]["surum"]})

    def ozel_alan(self, hedef: str, **alanlar) -> None:
        self.ekle(SAHIP, "crm/ozel-alanlar", {"alanlar": {"hedef": hedef, "tur": "metin", **alanlar}})


class TestKayitlar(DegerTesti):
    def test_adayin_degisen_bilgileri(self):
        self.ozel_alan("aday", etiket="Bayi türü")
        self.yaz("adaylar", ADAY, {"telefon": "+90 555 414 01 01", "kaynak": "fuar", "ihtiyac": "Eski ihtiyaç", "bayi_turu": None})
        self.yaz("adaylar", ADAY, {"telefon": "+90 555 414 02 02", "kaynak": "tavsiye", "ihtiyac": None, "bayi_turu": "Ana bayi"}, OPERASYON)
        satir = self.satirlar()[0]
        self.assertEqual(
            {x["alan"]: (x["eski"], x["yeni"]) for x in satir["degisiklikler"]},
            {
                "Telefon": ("+90 555 414 01 01", "+90 555 414 02 02"),
                self.baslik("aday-duzenle", "kaynak"): ("Fuar", "Tavsiye"),
                self.baslik("aday-duzenle", "ihtiyac"): ("Eski ihtiyaç", None),
                "Bayi türü": (None, "Ana bayi"),
            },
        )
        self.assertTrue(satir["yapan_adi"] and satir["zaman"])
        self.assertNotIn("+90 555", satir["cumle"])

    def baslik(self, form: str, alan: str) -> str:
        return self.al(SAHIP, f"crm/sema/{form}")["sema"]["properties"][alan]["title"]

    def test_adayin_durumu_ve_sorumlusu(self):
        a = self.ayrinti("adaylar", ADAY)
        sorumlu = next(s for s in self.al(SAHIP, "crm/sorumlular")["sorumlular"] if s["kod"] != a["sahip_kodu"])
        yeni = "uygun" if a["durum"] != "uygun" else "iletisim"
        self.tamam(SAHIP, "PATCH", f"crm/adaylar/{ADAY}", {"durum": yeni, "sahip_kodu": sorumlu["kod"], "surum": a["surum"]})
        sahip, durum = (x["degisiklikler"] for x in self.satirlar(2))
        self.assertEqual(sahip, [d("Satış temsilcisi", a["sahip_adi"], sorumlu["ad"])])
        self.assertEqual(durum[0], d("Adayın durumu", ADAY_DURUM_ADLARI[a["durum"]], ADAY_DURUM_ADLARI[yeni]))
        # Genel durum durum gruplarını da değiştirir. Aynı satır onları da yazar.
        self.assertGreater(len(durum), 1)

    def test_durum_grubu(self):
        a = self.ayrinti("adaylar", "ADY-0001")
        gruplar = self.al(ORTAK, "crm/durum-gruplari")["gruplar"]
        arama = next(g for g in gruplar if g["ad"] == "Arama")
        adlar = {x["kod"]: x["ad"] for x in arama["durumlar"]}
        self.assertNotEqual(a["arama"], "acmadi")
        self.tamam(ORTAK, "POST", "crm/adaylar/ADY-0001/durum", {"grup": "arama", "durum": "acmadi", "cevaplar": {}, "surum": a["surum"]})
        self.assertIn(d("Arama", adlar.get(a["arama"]), adlar["acmadi"]), self.son())

    def test_kisinin_ve_kurumun_bilgileri(self):
        self.ozel_alan("kisi", etiket="Doğum yeri")
        kisi = self.al(SAHIP, "crm/kisiler/KSI-0003")["kisi"]
        kurum = self.al(SAHIP, "crm/kurumlar/KRM-0002")["kurum"]
        self.yaz("kisiler", "KSI-0003", {"unvan": "Yeni unvan", "kurum_kodu": "KRM-0002", "dogum_yeri": "Bursa"})
        self.assertEqual(
            self.son(),
            [
                d(self.baslik("kisi-duzenle", "kurum_kodu"), kisi["kurum_adi"], kurum["ad"]),
                d(self.baslik("kisi-duzenle", "unvan"), kisi["unvan"] or None, "Yeni unvan"),
                d("Doğum yeri", None, "Bursa"),
            ],
        )
        self.yaz("kurumlar", "KRM-0002", {"ad": "Yeni Kurum Adı"})
        self.assertEqual(self.son(), [d(self.baslik("kurum-duzenle", "ad"), kurum["ad"], "Yeni Kurum Adı")])

    def test_ust_kurum(self):
        baslik = self.baslik("kurum-ust", "ust_kurum_kodu")
        eski, yeni = (self.al(SAHIP, f"crm/kurumlar/{kod}")["kurum"]["ad"] for kod in ("KRM-0002", "KRM-0003"))
        beklenen = []
        for ust, ad in (("KRM-0002", eski), ("KRM-0003", yeni), (None, None)):
            surum = self.surum("kurumlar", "KRM-0004")
            self.tamam(SAHIP, "PATCH", "crm/kurumlar/KRM-0004", {"ust_kurum_kodu": ust, "surum": surum})
            beklenen.append(ad)
            onceki = beklenen[-2] if len(beklenen) > 1 else None
            self.assertEqual(self.son(), [d(baslik, onceki, ad)])

    def test_firsatin_bilgileri_ve_asamasi(self):
        self.yaz("firsatlar", FIRSAT, {"tutar": 42000, "beklenen_kapanis": "2026-12-29"})
        once = self.ayrinti("firsatlar", FIRSAT)
        self.yaz("firsatlar", FIRSAT, {"ad": "Yeni ad", "tutar": 50000.5, "beklenen_kapanis": "2027-01-05", "kurum_kodu": "KRM-0003", "kisi_kodu": "KSI-0003"})
        f = self.ayrinti("firsatlar", FIRSAT)
        self.assertEqual(
            {x["alan"]: (x["eski"], x["yeni"]) for x in self.son()},
            {
                self.baslik("firsat-duzenle", "ad"): (once["ad"], "Yeni ad"),
                self.baslik("firsat-duzenle", "tutar"): ("42.000 ₺", "50.000,50 ₺"),
                self.baslik("firsat-duzenle", "beklenen_kapanis"): ("29 Aralık 2026", "5 Ocak 2027"),
                self.baslik("firsat-duzenle", "kurum_kodu"): (once["kurum_adi"], f["kurum_adi"]),
                self.baslik("firsat-duzenle", "kisi_kodu"): (once["kisi_adi"], f["kisi_adi"]),
            },
        )
        # Eski ekran yalnız tutarı gönderir. Göndermediği ad, kurum ve kişi değişmiş görünmez.
        self.tamam(SAHIP, "PATCH", f"crm/firsatlar/{FIRSAT}", {"alanlar": {"tutar": 7}, "surum": f["surum"]})
        alanlar = [x["alan"] for x in self.son()]
        for alan in ("ad", "kurum_kodu", "kisi_kodu"):
            self.assertNotIn(self.baslik("firsat-duzenle", alan), alanlar)
        surum = self.surum("firsatlar", FIRSAT)
        self.tamam(SAHIP, "PATCH", f"crm/firsatlar/{FIRSAT}", {"asama": "kaybedildi", "kayip_nedeni": "fiyat", "surum": surum})
        asama, neden = self.son()
        self.assertEqual([asama["alan"], asama["eski"]], ["Aşama", f["asama_adi"]])
        self.assertEqual(asama["yeni"], self.ayrinti("firsatlar", FIRSAT)["asama_adi"])
        self.assertEqual([neden["alan"], neden["eski"]], [self.baslik("kayip", "kayip_nedeni"), None])
        self.assertNotIn(neden["yeni"], (None, "fiyat"))

    def test_gorevin_bilgileri(self):
        g = self.ayrinti("gorevler", "GRV-0002")
        alanlar = {"baslik": "Yeni görev", "bitis_tarihi": "2027-01-05", "hatirlatma": not g["hatirlatma"]}
        g = self.tamam(SAHIP, "PATCH", "crm/gorevler/GRV-0002", {"alanlar": alanlar, "surum": g["surum"]})
        # Gün ve öteki bilgiler ayrı satırdır.
        bilgi, gun = (x["degisiklikler"] for x in self.satirlar(2))
        self.assertEqual([x["alan"] for x in bilgi], [self.baslik("gorev", a) for a in ("baslik", "hatirlatma")])
        self.assertEqual({bilgi[1]["eski"], bilgi[1]["yeni"]}, {"Evet", "Hayır"})
        self.assertEqual([gun[0]["alan"], gun[0]["yeni"]], [self.baslik("gorev", "bitis_tarihi"), "5 Ocak 2027"])
        self.tamam(SAHIP, "PATCH", "crm/gorevler/GRV-0002", {"durum": "tamamlandi", "surum": g["surum"]})
        self.assertEqual(self.son(), [d("Görevin durumu", "Açık", "Tamamlandı")])

    def test_not_ve_gorusme_duzeltme(self):
        hedef = {"kayit_turu": "aday", "kayit_kodu": ADAY}
        n = self.ekle(ORTAK, "crm/notlar", {**hedef, "metin": "İlk <b>hâli</b>."})
        self.tamam(ORTAK, "PATCH", f"crm/notlar/{n['kod']}", {"metin": "Son hâli.", "surum": n["surum"]})
        self.assertEqual(self.son(), [d("Not", "İlk <b>hâli</b>.", "Son hâli.")])
        h = self.ekle(ORTAK, "crm/hareketler", {**hedef, "alanlar": {"tur": "arama", "ozet": "İlk görüşme."}})
        yeni = {"tur": "arama", "ozet": "Son görüşme."}
        self.tamam(ORTAK, "PATCH", f"crm/hareketler/{h['kod']}", {"alanlar": yeni, "surum": h["surum"]})
        self.assertEqual(self.son(), [d(self.baslik("gorusme", "ozet"), "İlk görüşme.", "Son görüşme.")])

    def test_destek_talebi(self):
        once = self.al(SAHIP, f"crm/destek/talepler/{TALEP}")["talep"]
        durum, yanit = self.duzelt("destek/talepler", TALEP, {"kategori": "satis-sonrasi", "oncelik": "acil", "kurum_kodu": "KRM-0003"}, DESTEK)
        self.assertEqual(durum, 200, yanit)
        sonra = yanit["talep"]
        degisen = [x for s in self.satirlar(3) for x in s["degisiklikler"]]
        for alan in ("kategori", "oncelik"):
            self.assertIn(d(self.baslik("destek-talep-duzenle", alan), once[f"{alan}_adi"], sonra[f"{alan}_adi"]), degisen)
        self.assertIn(d(self.baslik("destek-talep-duzenle", "kurum_kodu"), once["kurum_adi"], sonra["kurum_adi"]), degisen)
        yeni = "beklemede" if sonra["durum"] != "beklemede" else "acik"
        t = self.tamam(DESTEK, "PATCH", f"crm/destek/talepler/{TALEP}", {"durum": yeni, "surum": sonra["surum"]})["talep"]
        self.assertEqual(self.son(), [d("Talebin durumu", sonra["durum_adi"], t["durum_adi"])])

    def test_silme_ve_geri_alma_ayri_islem_turudur(self):
        for tur, kod in self.ornekler().items():
            with self.subTest(tur):
                silinen = self.sil(tur, kod)
                self.silme_satiri(kod, silinen["ad"], "sildi")
                self.geri_al(silinen["silinen_kod"])
                self.silme_satiri(kod, silinen["ad"], "geri aldı")

    def test_yazi_ve_ozel_alan_silme(self):
        hedef = {"kayit_turu": "aday", "kayit_kodu": ADAY}
        aday = self.ayrinti("adaylar", ADAY)["ad"]
        n = self.ekle(ORTAK, "crm/notlar", {**hedef, "metin": "Gizli not metni."})
        h = self.ekle(ORTAK, "crm/hareketler", {**hedef, "alanlar": {"tur": "arama", "ozet": "Gizli görüşme."}})
        for tur, x in (("notlar", n), ("hareketler", h)):
            silinen = self.istek(ORTAK, "DELETE", f"crm/{tur}/{x['kod']}", sorgu={"surum": x["surum"]})[1]
            self.assertNotIn("Gizli", json.dumps(self.silme_satiri(ADAY, aday, "sildi"), ensure_ascii=False))
            self.geri_al(silinen["silinen_kod"])
            self.silme_satiri(ADAY, aday, "geri aldı")
        self.ozel_alan("aday", etiket="Bayi türü")
        alan = next(x for x in self.al(SAHIP, "crm/ozel-alanlar")["alanlar"] if x["anahtar"] == "bayi_turu")
        alan = self.tamam(SAHIP, "PATCH", "crm/ozel-alanlar/bayi_turu", {"etkin": False, "surum": alan["surum"]})
        surum = next(x for x in self.al(SAHIP, "crm/ozel-alanlar")["alanlar"] if x["anahtar"] == "bayi_turu")["surum"]
        durum, yanit = self.istek(SAHIP, "DELETE", "crm/ozel-alanlar/bayi_turu", sorgu={"surum": surum})
        self.assertEqual(durum, 200, yanit)
        self.silme_satiri("bayi_turu", "Bayi türü", "sildi")

    def silme_satiri(self, kod: str, ad: str, parca: str) -> dict:
        """Son satır silme türündedir. Kaydın kodunu ve adını taşır, değer taşımaz."""
        satir = self.satirlar()[0]
        self.assertEqual([satir["eylem"], satir["eylem_adi"], satir["degisiklikler"]], ["silme", "Silme ve geri alma", []], satir)
        self.assertEqual([satir["kayit_kodu"], satir["kayit_adi"]], [kod, ad])
        self.assertIn(parca, satir["cumle"])
        self.assertEqual(self.al(SAHIP, "crm/denetim-kaydi", {"eylem": "silme"})["kayitlar"][0], satir)
        return satir


class TestAyarlar(DegerTesti):
    def test_urun(self):
        urun = self.ekle(SAHIP, "crm/urunler", {"alanlar": {"ad": "Deneme ürünü", "birim_fiyat": 10, "kdv_yuzdesi": 20, "ozellikler": "Bir\nİki"}})
        ilk = {**self.ayrinti("urunler", urun["kod"])["form_degerleri"]}
        yeni = {**ilk, "birim_fiyat": 1250, "ozellikler": "Bir\nÜç"}
        u = self.tamam(SAHIP, "PATCH", f"crm/urunler/{urun['kod']}", {"alanlar": yeni, "surum": urun["surum"]})
        self.assertEqual(
            {x["alan"]: (x["eski"], x["yeni"]) for x in self.son()},
            {self.baslik("urun", "birim_fiyat"): ("10 ₺", "1.250 ₺"), self.baslik("urun", "ozellikler"): ("Bir\nİki", "Bir\nÜç")},
        )
        self.tamam(SAHIP, "PATCH", f"crm/urunler/{urun['kod']}", {"etkin": False, "surum": u["surum"]})
        self.assertEqual(self.son(), [d("Ürünün durumu", "Açık", "Kapalı")])

    baslik = TestKayitlar.baslik

    def test_kullanicinin_rolu(self):
        satir = next(k for k in self.al(SAHIP, "crm/kullanicilar")["kullanicilar"] if k["kod"] == "KLN-0002")
        self.tamam(SAHIP, "PATCH", "crm/kullanicilar/KLN-0002", {"rol": "operasyon", "surum": satir["surum"]})
        self.assertEqual(self.son(), [d("Rolü", satir["rol_adi"], ROL_ADLARI["operasyon"])])
        satir = next(k for k in self.al(SAHIP, "crm/kullanicilar")["kullanicilar"] if k["kod"] == "KLN-0007")
        self.tamam(SAHIP, "PATCH", "crm/kullanicilar/KLN-0007", {"durum": "kapali", "surum": satir["surum"]})
        self.assertEqual(self.son(), [d("Hesabın durumu", yonetim.DURUM_ADLARI["etkin"], "Kapalı")])

    def test_teklif_duzenleme_ve_durum(self):
        kalem = {"urun_kodu": "URN-0002", "miktar": 3, "iskonto_yuzdesi": 7}
        alanlar = {"para_birimi": "TRY", "gecerlilik_tarihi": "2026-12-15", "kalemler": [kalem]}
        t = self.ekle(SAHIP, "crm/teklifler", {"firsat_kodu": "FRS-0001", "alanlar": alanlar})
        t = self.tamam(SAHIP, "PUT", f"crm/teklifler/{t['kod']}", {"alanlar": alanlar, "surum": t["surum"]})
        self.assertEqual(self.son(), [])
        yeni = {**alanlar, "gecerlilik_tarihi": "2026-12-29", "kalemler": [{**kalem, "miktar": 5}]}
        t = self.tamam(SAHIP, "PUT", f"crm/teklifler/{t['kod']}", {"alanlar": yeni, "surum": t["surum"]})
        farklar = {x["alan"]: (x["eski"], x["yeni"]) for x in self.son()}
        self.assertEqual(farklar.pop(self.baslik("teklif", "gecerlilik_tarihi")), ("15 Aralık 2026", "29 Aralık 2026"))
        ((_, (eski, yeni)),) = farklar.items()
        self.assertTrue(eski.startswith("3 adet ") and yeni.startswith("5 adet "), farklar)
        self.assertIn("iskontosu yüzde 7", yeni)
        self.assertIn("₺", yeni)


class TestSinirlar(DegerTesti):
    def test_yalniz_isletme_sahibi_okur(self):
        self.yaz("adaylar", ADAY, {"telefon": "+90 555 414 02 02"})
        for kullanici in (OPERASYON, ORTAK, LIDER, MUHASEBE, DESTEK):
            self.assertEqual(self.istek(kullanici, "GET", "crm/denetim-kaydi")[0], 403, kullanici)
        self.assertNotIn("+90 555 414 02 02", json.dumps(self.al(self.sahip2, "crm/denetim-kaydi"), ensure_ascii=False))

    def test_eski_satir_ve_kurulmamis_sutun_bos_liste_verir(self):
        self.yaz("adaylar", ADAY, {"telefon": "+90 555 414 02 02"})
        self.assertTrue(self.son())
        frappe.db.sql("update `tabSP CRM Denetim` set degisiklikler = null")
        self.assertEqual([x["degisiklikler"] for x in self.satirlar(5)], [[]] * len(self.satirlar(5)))
        meta = type(frappe.get_meta(denetim.TABLO))
        gercek = meta.has_field
        with patch.object(meta, "has_field", lambda m, ad: ad != "degisiklikler" and gercek(m, ad)):
            self.assertEqual(self.son(), [])

    def test_ayar_degisikligi_deger_tasimaz(self):
        self.ozel_alan("aday", etiket="Bayi türü")
        self.assertEqual(self.son(), [])

    def test_taninmayan_islem_turu_listeyi_dusurmez(self):
        self.yaz("adaylar", ADAY, {"telefon": "+90 555 414 02 02"})
        frappe.db.sql("update `tabSP CRM Denetim` set eylem = 'yeni-surumun-turu' where kayit_kodu = %s", ADAY)
        satir = self.satirlar()[0]
        self.assertEqual([satir["eylem"], satir["eylem_adi"]], ["yeni-surumun-turu", "yeni-surumun-turu"])

    def test_goc_yapilmamis_sitede_silme_ve_duzenleme_calisir(self):
        """Yayından sonra `bench migrate` çalışmadıysa `silme` seçeneği ve değer alanı yoktur."""
        self.addCleanup(frappe.clear_cache, doctype=denetim.TABLO)
        alan = {"parent": denetim.TABLO, "fieldname": "eylem"}
        secenekler = frappe.db.get_value("DocField", alan, "options")
        frappe.db.set_value("DocField", alan, "options", secenekler.replace("silme\n", ""), update_modified=False)
        frappe.db.delete("DocField", {"parent": denetim.TABLO, "fieldname": "degisiklikler"})
        frappe.clear_cache(doctype=denetim.TABLO)
        self.assertFalse(frappe.get_meta(denetim.TABLO).has_field("degisiklikler"))
        self.yaz("adaylar", ADAY, {"telefon": "+90 555 414 02 02"})
        self.assertEqual(self.son(), [])
        destek = "helpdesk" in frappe.get_installed_apps()
        if not destek:
            durum, yanit = self.istek(SAHIP, "GET", "crm/destek/talepler")
            self.assertEqual((durum, yanit["kod"]), (409, "kurulum-eksik"))
        for tur, kod in self.ornekler(destek=destek).items():
            eylem = "ayar" if tur == "urunler" else "kayit-degisikligi"
            with self.subTest(tur):
                self.geri_al(self.sil(tur, kod)["silinen_kod"])
                self.assertEqual([x["eylem"] for x in self.satirlar(2)], [eylem, eylem])
        n = self.ekle(ORTAK, "crm/notlar", {"kayit_turu": "aday", "kayit_kodu": ADAY, "metin": "Silinecek."})
        durum, yanit = self.istek(ORTAK, "DELETE", f"crm/notlar/{n['kod']}", sorgu={"surum": n["surum"]})
        self.assertEqual([durum, self.satirlar()[0]["eylem"]], [200, "kayit-degisikligi"], yanit)


class TestKurumAdlari(DegerTesti):
    def kurum_adi(self, kod: str) -> str:
        return frappe.db.get_value("CRM Organization", {"sp_kod": kod}, "name")

    def test_baska_projenin_kurum_adi_yazilmaz(self):
        gizli = self.kurum_adi("KRM-5001")
        frappe.db.set_value("CRM Organization", self.kurum_adi("KRM-0004"), "sp_ust_kurum", gizli, update_modified=False)
        surum = self.surum("kurumlar", "KRM-0004")
        self.tamam(SAHIP, "PATCH", "crm/kurumlar/KRM-0004", {"ust_kurum_kodu": None, "surum": surum})
        self.assertEqual([[x["eski"], x["yeni"]] for x in self.son()], [[GORULMEYEN_KURUM, None]])
        frappe.db.set_value("Contact", {"sp_kod": "KSI-0003"}, "company_name", gizli, update_modified=False)
        self.yaz("kisiler", "KSI-0003", {"kurum_kodu": "KRM-0002"})
        self.assertEqual([[x["eski"], x["yeni"]] for x in self.son()], [[GORULMEYEN_KURUM, self.ayrinti("kurumlar", "KRM-0002")["ad"]]])
        ham = frappe.get_all(denetim.TABLO, pluck="degisiklikler", limit=0)
        self.assertNotIn(gizli, " ".join(str(json.loads(x)) for x in ham if x))

    def test_ayni_projede_gorulmeyen_kurumun_adi_yazilir(self):
        # Satırı işletme sahibi okur. Sahip bu kurumu görür.
        oteki = self.kurum_adi("KRM-0007")
        self.assertEqual(self.istek(ORTAK, "GET", "crm/kurumlar/KRM-0007")[0], 404)
        frappe.db.set_value("Contact", {"sp_kod": "KSI-0001"}, "company_name", oteki, update_modified=False)
        self.yaz("kisiler", "KSI-0001", {"kurum_kodu": "KRM-0002"}, ORTAK)
        self.assertEqual(self.son()[0]["eski"], self.ayrinti("kurumlar", "KRM-0007")["ad"])


class TestEskiOzelAlan(DegerTesti):
    def test_bolge_adli_eski_ozel_alan_temel_degeri_ezmez(self):
        """Bölge alanlarından önce açılan özel alanın sabit adı `ilce` olabilir."""
        for hedef, tur, kod in (("aday", "adaylar", ADAY), ("kurum", "kurumlar", "KRM-0002")):
            with self.subTest(tur):
                frappe.db.delete("SP CRM Ozel Alan", {"name": "ilce"})
                frappe.get_doc({"doctype": "SP CRM Ozel Alan", "anahtar": "ilce", "etiket": "İlçe", "tur": "metin", "hedef": hedef, "proje": "istoc", "etkin": 1}).insert(ignore_permissions=True)
                tablo = "CRM Lead" if tur == "adaylar" else "CRM Organization"
                yer = {"sp_sehir": "İstanbul", "sp_ilce": "Bağcılar", "sp_ozel": json.dumps({"ilce": "Eski özel değer"})}
                frappe.db.set_value(tablo, {"sp_kod": kod}, yer, update_modified=False)
                self.yaz(tur, kod, {"sehir": "İstanbul", "ilce": "Esenler"})
                self.assertIn(d("İlçe", "Bağcılar", "Esenler"), self.son())
