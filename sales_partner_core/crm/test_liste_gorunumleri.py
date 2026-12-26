"""Liste görünümlerinin testleri: görev panosu, sayım, takvim, iş çizelgesi ve destek hunisi.

Kabul cümlesi: Görev, destek, kurum ve kişi listelerinin pano, sayım, takvim ve çizelge görünümlerini sunucu hesaplar.
Her görünüm yalnız kullanıcının görebildiği kayıtları sayar.

Beklenen değerler ön yüzün örnek API testlerinden alındı. Kaynak: sales-partner-web deposundaki
`src/baglanti/api/mock/crmIsCizelgesi.test.ts` dosyası. İstekler gerçek yönlendiriciden geçer.
Örnek API sürümü 1, 2, 3 diye sayar. Sunucuda sürüm kaydın değişme zamanıdır.
"""

import json
import re

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm.test_crm import MUHASEBE, ORTAK, SAHIP, CrmTesti
from sales_partner_core.crm.test_destek import ORNEK_KODLAR

GUN_GECMIS = "Görev geçmiş bir güne taşınamaz. Kartı “Bugün” ya da “Sonra” sütununa bırakın."


class GorunumTesti(CrmTesti):
    def setUp(self):
        super().setUp()
        self.kullanici = ORTAK
        self._onceki_simdi = frappe.conf.get("sp_simdi")
        # Destek taleplerinin süresi bu ana göre hesaplanır. Örnek veri bu ana göre yazılmıştır.
        frappe.conf.sp_simdi = "2026-11-18 10:00:00"

    def tearDown(self):
        frappe.conf.sp_simdi = self._onceki_simdi
        super().tearDown()

    def al(self, yol: str, **sorgu):
        frappe.set_user(self.kullanici)
        durum, yanit, _ = sinama.cagir("GET", yol, sorgu=sorgu or None)
        return durum, yanit

    def veri(self, yol: str, **sorgu) -> dict:
        durum, yanit = self.al(yol, **sorgu)
        self.assertEqual(durum, 200, yanit)
        return yanit

    def tasi(self, kod: str, govde: dict):
        frappe.set_user(self.kullanici)
        durum, yanit, _ = sinama.cagir("PATCH", f"crm/gorevler/{kod}", govde)
        return durum, yanit

    def gorev(self, kod: str) -> dict:
        return next(g for g in self.veri("crm/gorevler")["gorevler"] if g["kod"] == kod)

    @staticmethod
    def dolu(satir: dict) -> list:
        return [[h["tarih"][8:], h["isaret"], h["metin"]] for h in satir["hucreler"] if h["isaret"] != "bos"]


class TestGorevGorunumleri(GorunumTesti):
    def test_gorevleri_pano_sutunlarina_ayirir_ve_sorumluya_gore_sayar(self):
        gruplar = self.veri("crm/gruplar", liste="gorev")
        self.assertEqual(
            [[g["kod"], g["ad"], g["sayi"]] for g in gruplar["gruplar"]],
            [["gecikti", "Gecikmiş", 2], ["bugun", "Bugün", 3], ["sonra", "Sonra", 4], ["tamamlandi", "Tamamlandı", 1]],
        )
        self.assertEqual(gruplar["gruplar"][0]["kayit_kodlari"], ["GRV-0002", "GRV-0007"])
        self.assertEqual(gruplar["toplam"], 10)

        self.kullanici = SAHIP
        sayim = self.veri("crm/sayim", liste="gorev")
        self.assertEqual([sayim["satir_basligi"], sayim["sutun_basligi"]], ["Sorumlu", "Durum"])
        self.assertEqual([s["ad"] for s in sayim["sutunlar"]], ["Gecikmiş", "Bugün", "Sonra", "Tamamlandı"])
        self.assertEqual(sayim["toplam"], 14)
        self.assertEqual(len(sayim["satirlar"]), 3)
        self.assertEqual([h["sayi"] for h in sayim["sutun_toplamlari"]], [3, 4, 6, 1])
        self.assertEqual(sorted(s["kod"] for s in sayim["satirlar"]), ["istoc-cozum-01", "istoc-cozum-03", "istoc-cozum-05"])

    def test_gorev_satiri_sorumlunun_adini_tasir(self):
        self.kullanici = SAHIP
        gorevler = self.veri("crm/gorevler")["gorevler"]
        self.assertTrue(next(g for g in gorevler if g["kod"] == "GRV-0012")["sorumlu_adi"])
        self.assertEqual(len({g["sorumlu_adi"] for g in gorevler}), 3)
        self.kullanici = ORTAK
        self.assertEqual({g["sorumlu_adi"] for g in self.veri("crm/gorevler")["gorevler"]}, {"Seda Özdemir"})

    def test_pano_birakmasi_yalniz_sunucunun_izin_verdigi_degisikligi_yapar(self):
        ilk = self.gorev("GRV-0002")["surum"]
        durum, tamam = self.tasi("GRV-0002", {"grup": "tamamlandi", "surum": ilk})
        self.assertEqual([durum, tamam["durum"]], [200, "tamamlandi"])
        self.assertNotEqual(tamam["surum"], ilk)
        # Yanlış tamamlanan görev "Gecikmiş" sütununa bırakılınca eski günüyle yeniden açılır.
        durum, acik = self.tasi("GRV-0002", {"grup": "gecikti", "surum": tamam["surum"]})
        self.assertEqual([durum, acik["durum"], acik["zaman"]], [200, "acik", "gecikti"])
        # Aynı sütuna bırakmak bir şey değiştirmez ve sürüm artmaz.
        durum, ayni = self.tasi("GRV-0002", {"grup": "gecikti", "surum": acik["surum"]})
        self.assertEqual([durum, ayni["surum"]], [200, acik["surum"]])
        # Sütun görevin gününü değiştirir. Görev geçmiş bir güne taşınmaz.
        durum, bugun = self.tasi("GRV-0002", {"grup": "bugun", "surum": acik["surum"]})
        self.assertEqual([durum, bugun["bitis_tarihi"]], [200, "2026-11-18"])
        durum, acik = self.tasi("GRV-0002", {"grup": "sonra", "surum": bugun["surum"]})
        self.assertEqual([durum, acik["bitis_tarihi"]], [200, "2026-11-19"])
        durum, ret = self.tasi("GRV-0002", {"grup": "gecikti", "surum": acik["surum"]})
        self.assertEqual([durum, ret["kod"], ret["mesaj"]], [409, "gun-gecmis", GUN_GECMIS])
        durum, gecersiz = self.tasi("GRV-0002", {"grup": "yarin", "surum": acik["surum"]})
        self.assertEqual(
            [durum, gecersiz["kod"], gecersiz["mesaj"]],
            [400, "grup-gecersiz", "Sütun gecikti, bugun, sonra ya da tamamlandi olmalı."],
        )
        # Eski gövde aynen çalışır.
        durum, eski = self.tasi("GRV-0002", {"durum": "tamamlandi", "surum": acik["surum"]})
        self.assertEqual([durum, eski["durum"]], [200, "tamamlandi"])
        # Muhasebe panoda kart taşıyamaz.
        self.kullanici = MUHASEBE
        durum, salt = self.tasi("GRV-0002", {"grup": "tamamlandi", "surum": eski["surum"]})
        self.assertEqual([durum, salt["kod"]], [403, "salt-okur"])

    def test_gorev_takvimi_yalniz_gorevleri_gorev_cizelgesi_haftanin_gorevlerini_verir(self):
        takvim = self.veri("crm/takvim", ay="2026-11", olay="gorev")
        self.assertEqual({o["tur"] for g in takvim["gunler"] for o in g["olaylar"]}, {"gorev"})
        self.assertEqual(takvim["olay_sayisi"], 9)

        hafta = self.veri("crm/is-cizelgesi", liste="gorev")
        self.assertEqual(
            [hafta[a] for a in ("liste", "hafta_baslangici", "onceki_hafta", "sonraki_hafta", "cumle")],
            ["gorev", "2026-11-16", "2026-11-09", "2026-11-23", "Bu hafta 7 açık görevin günü var."],
        )
        self.assertEqual([g["tarih"] for g in hafta["gunler"] if g["bugun"]], ["2026-11-18"])
        self.assertEqual([g["hafta_gunu"] for g in hafta["gunler"]], [1, 2, 3, 4, 5, 6, 7])
        ilk = hafta["satirlar"][0]
        self.assertEqual(
            [ilk[a] for a in ("anahtar", "ad", "kayit_turu", "kayit_kodu", "cumle")],
            ["GRV-0002", "Fiyat listesini gönderin.", "aday", "ADY-0002", "Görevin günü 16 Kasım 2026 Pazartesi. Kayıt: Mehmet Öztürk."],
        )
        self.assertEqual(self.dolu(ilk), [["16", "gun", "Günü"]])
        self.assertEqual(len(ilk["hucreler"]), 7)
        self.assertEqual(self.veri("crm/is-cizelgesi", liste="gorev", hafta="2026-12-07")["cumle"], "Bu hafta günü gelen açık görev yok.")
        durum, yanit = self.al("crm/is-cizelgesi", liste="gorev", hafta="2026-11-17")
        self.assertEqual([durum, yanit["kod"], yanit["mesaj"]], [400, "hafta-gecersiz", "Hafta bir Pazartesi günü olmalı."])
        durum, yanit = self.al("crm/is-cizelgesi", liste="firsat")
        self.assertEqual([durum, yanit["kod"], yanit["mesaj"]], [400, "liste-gecersiz", "Liste listedeki değerlerden biri olmalı."])


class TestDestekGorunumleri(GorunumTesti):
    def setUp(self):
        super().setUp()
        # Sitede örnek olmayan talepler de olabilir. Sayılar yalnız örnek veridendir.
        # Satır silinmez, "birleştirilmiş" işaretlenir. Gerekçe `test_destek.py` dosyasındadır.
        frappe.set_user("Administrator")
        for ad in frappe.get_all("HD Ticket", filters={"sp_kod": ("not in", ORNEK_KODLAR)}, pluck="name"):
            frappe.db.set_value("HD Ticket", ad, "is_merged", 1, update_modified=False)
        self.kullanici = SAHIP

    def test_talepleri_durum_hunisine_dizer(self):
        huni = self.veri("crm/destek/huni")
        self.assertEqual([[a["kod"], a["ad"]] for a in huni["adimlar"]], [["acik", "Açılan"], ["yanitlandi", "Yanıtlanan"], ["cozuldu", "Çözülen"], ["kapali", "Kapanan"]])
        sayilar = [a["ulasan_sayisi"] for a in huni["adimlar"]]
        # Örnek veride 9 talep vardır: 5 açık, 1 yanıtlanan, 1 bekleyen, 1 çözülen ve 1 kapanan.
        self.assertEqual(sayilar, [9, 4, 2, 1])
        self.assertIsNone(huni["adimlar"][0]["gecis_orani"])
        self.assertEqual([a["gecis_orani"] for a in huni["adimlar"][1:]], [0.4444, 0.5, 0.5])
        self.assertEqual(huni["cozum_orani"], 0.2222)
        self.assertEqual(huni["cumle"], "9 talebin 2 tanesi çözüldü.")
        self.kullanici = ORTAK
        self.assertLess(self.veri("crm/destek/huni")["adimlar"][0]["ulasan_sayisi"], 9)

    def test_talepleri_konuya_ve_oncelige_gore_sayar(self):
        sayim = self.veri("crm/sayim", liste="talep")
        self.assertEqual([sayim["satir_basligi"], sayim["sutun_basligi"]], ["Konu", "Öncelik"])
        self.assertEqual([s["ad"] for s in sayim["satirlar"]], ["Satış öncesi soru", "Satış sonrası destek"])
        self.assertEqual([s["ad"] for s in sayim["sutunlar"]], ["Düşük", "Orta", "Yüksek", "Acil"])
        self.assertEqual(sayim["toplam"], self.veri("crm/destek/huni")["adimlar"][0]["ulasan_sayisi"])
        # Örnek veride 5 satış öncesi ve 4 satış sonrası talep vardır. Kaynak: `tohum.TALEPLER`.
        self.assertEqual([s["toplam"] for s in sayim["satirlar"]], [5, 4])

    def test_talep_cizelgesi_acilistan_son_gune_kadar_sureyi_verir(self):
        hafta = self.veri("crm/is-cizelgesi", liste="talep")
        self.assertRegex(hafta["cumle"], r"^Bu hafta \d+ açık talebin süresi işliyor\.$")
        # TLP-0001 17 Kasım günü saat 16:00'da açıldı. Önceliği yüksektir, süresi 8 saattir.
        ilk = next(s for s in hafta["satirlar"] if s["anahtar"] == "TLP-0001")
        self.assertEqual([ilk["kayit_turu"], ilk["kayit_kodu"]], ["talep", "TLP-0001"])
        self.assertEqual(ilk["cumle"], "Talep 17 Kasım 2026 Salı günü açıldı. Çözüm için son gün 18 Kasım 2026 Çarşamba.")
        self.assertEqual(self.dolu(ilk), [["17", "baslangic", "Açıldı"], ["18", "bitis", "Son gün"]])
        # Çözülen ve kapanan talep çizelgede yoktur.
        kodlar = {s["anahtar"] for s in hafta["satirlar"]}
        talepler = self.veri("crm/destek/talepler")["talepler"]
        kapali = [t["kod"] for t in talepler if t["durum"] in ("cozuldu", "kapali")]
        self.assertEqual(len(kapali), 2)
        self.assertFalse(kodlar.intersection(kapali))


class TestKurumVeKisiGorunumleri(GorunumTesti):
    def olaylar(self, **sorgu) -> list[dict]:
        veri = self.veri("crm/takvim", ay="2026-11", kapsam="bagli", **sorgu)
        return [{**o, "tarih": g["tarih"]} for g in veri["gunler"] for o in g["olaylar"]]

    def test_kurum_takvimi_kurumun_firsatlarindan_ve_gorevlerinden_kurulur(self):
        olaylar = self.olaylar(kayit_turu="kurum")
        akin = [o for o in olaylar if o.get("ilgili_adi") == "Akın Mobilya"]
        self.assertEqual(
            [[o["tarih"], o["tur"], o["kayit_kodu"]] for o in akin],
            [["2026-11-17", "gorev", "FRS-0001"], ["2026-11-30", "kapanis", "FRS-0001"]],
        )
        # Her olay bir kuruma aittir.
        self.assertTrue(all(isinstance(o.get("ilgili_adi"), str) for o in olaylar))
        # Aday görevleri kurum takviminde yoktur.
        self.assertFalse(any(o["kayit_turu"] == "aday" for o in olaylar))

    def test_kisi_takvimi_kisinin_gorevlerinden_kurulur(self):
        olaylar = self.olaylar(kayit_turu="kisi")
        self.assertTrue(all(o["tur"] == "gorev" for o in olaylar))
        self.assertEqual(next(o for o in olaylar if o["kayit_kodu"] == "FRS-0001")["ilgili_adi"], "Selin Akın")
        self.assertEqual(next(o for o in olaylar if o["kayit_kodu"] == "FRS-0003")["ilgili_adi"], "Elif Yıldız")
        durum, yanit = self.al("crm/takvim", ay="2026-11", kapsam="hepsi")
        self.assertEqual([durum, yanit["kod"], yanit["mesaj"]], [400, "sorgu-gecersiz", "Kapsam bagli, olay gorev olmalı."])
        durum, yanit = self.al("crm/takvim", ay="2026-11", olay="kapanis")
        self.assertEqual([durum, yanit["kod"]], [400, "sorgu-gecersiz"])
        # Bağlı olmayan takvimde olay `ilgili_adi` taşımaz.
        duz = self.veri("crm/takvim", ay="2026-11")
        self.assertFalse(any("ilgili_adi" in o for g in duz["gunler"] for o in g["olaylar"]))

    def test_kurum_cizelgesi_gunluk_is_sayisini_verir(self):
        hafta = self.veri("crm/is-cizelgesi", liste="kurum")
        akin = next(s for s in hafta["satirlar"] if s["ad"] == "Akın Mobilya")
        self.assertEqual(
            [akin["kayit_turu"], akin["kayit_kodu"], akin["cumle"]], ["kurum", "KRM-0001", "Bu hafta bu kurumla 1 iş var."]
        )
        self.assertEqual(self.dolu(akin), [["17", "is", "1 iş"]])
        self.assertEqual(hafta["cumle"], f"Bu hafta {len(hafta['satirlar'])} kurumla iş var.")
        # Başka ortağın kurumu görünmez.
        self.assertFalse(any(s["ad"] == "Ege Ambalaj" for s in hafta["satirlar"]))
        self.kullanici = SAHIP
        self.assertTrue(any(re.match(r"^\d+ iş$", h["metin"]) for s in self.veri("crm/is-cizelgesi", liste="kurum")["satirlar"] for h in s["hucreler"]))

    def test_aday_zaman_cizelgesi_yalniz_adaylara_harcanan_sureyi_verir(self):
        veri = self.veri("crm/zaman-cizelgesi", kayit_turu="aday")
        self.assertEqual([[s["kayit_kodu"], s["toplam_dakika"]] for s in veri["satirlar"]], [["ADY-0002", 20], ["ADY-0004", 15]])
        self.assertEqual(veri["toplam_dakika"], 35)
        firsat = self.veri("crm/zaman-cizelgesi", kayit_turu="firsat")
        self.assertTrue(firsat["satirlar"])
        self.assertTrue(all(s["kayit_turu"] == "firsat" for s in firsat["satirlar"]))
        durum, yanit = self.al("crm/zaman-cizelgesi", kayit_turu="kisi")
        self.assertEqual([durum, yanit["kod"], yanit["mesaj"]], [400, "tur-gecersiz", "Kayıt türü aday ya da firsat olmalı."])


class TestListeHunileri(GorunumTesti):
    """`GET /crm/liste-hunisi`. Beklenen değerler örnek API testlerinden alındı: `crmListeGorunumu.test.ts`, "liste hunileri"."""

    def huni(self, liste: str) -> dict:
        return self.veri("crm/liste-hunisi", liste=liste)

    def adimlar(self, liste: str) -> list:
        return [[a["kod"], a["ad"], a["ulasan_sayisi"], a["ilk_adima_orani"]] for a in self.huni(liste)["adimlar"]]

    def sayilar(self, liste: str) -> list[int]:
        return [a["ulasan_sayisi"] for a in self.huni(liste)["adimlar"]]

    def gorev_guncelle(self, kod: str, durum: str) -> None:
        durum_kodu, yanit = self.tasi(kod, {"durum": durum, "surum": self.gorev(kod)["surum"]})
        self.assertEqual(durum_kodu, 200, yanit)

    def test_kisi_hunisi_iliskinin_nereye_vardigini_kisinin_en_ileri_firsatindan_sayar(self):
        ortak = self.huni("kisi")
        self.assertEqual(ortak["liste"], "kisi")
        self.assertEqual(
            self.adimlar("kisi"),
            [["kisi", "Kişi", 6, 1], ["firsat", "Fırsatı olan", 5, 0.8333], ["teklif", "Teklif alan", 3, 0.5], ["kazanildi", "Kazanılan", 1, 0.1667]],
        )
        self.assertEqual(
            [a["cumle"] for a in ortak["adimlar"]],
            ["Listenizde 6 kişi var.", "5 kişinin fırsatı var.", "3 kişi teklif aldı.", "1 kişiyle satış kazanıldı."],
        )
        self.assertEqual(ortak["cumle"], "6 kişinin 1 tanesiyle satış kazanıldı.")
        self.assertEqual(sorted(ortak), ["adimlar", "cumle", "liste"])
        self.assertEqual(sorted(ortak["adimlar"][0]), ["ad", "cumle", "ilk_adima_orani", "kod", "ulasan_sayisi"])
        self.kullanici = SAHIP
        self.assertEqual(
            self.adimlar("kisi"),
            [["kisi", "Kişi", 11, 1], ["firsat", "Fırsatı olan", 9, 0.8182], ["teklif", "Teklif alan", 6, 0.5455], ["kazanildi", "Kazanılan", 2, 0.1818]],
        )

    def test_kaybedilen_firsat_kisiyi_ve_kurumu_yalniz_firsati_olan_adiminda_sayar(self):
        # KSI-0005 kişisinin tek fırsatı kaybedildi. Kişi teklif adımında sayılmaz.
        self.assertEqual(self.sayilar("kisi")[1:3], [5, 3])
        # Kişinin fırsatı kazanılınca kişi son adıma ulaşır.
        frappe.set_user(self.kullanici)
        _, firsat, _ = sinama.cagir("GET", "crm/firsatlar/FRS-0002")
        durum, yanit, _ = sinama.cagir("PATCH", "crm/firsatlar/FRS-0002", {"asama": "kazanildi", "surum": firsat["firsat"]["surum"]})
        self.assertEqual(durum, 200, yanit)
        self.assertEqual(self.sayilar("kisi"), [6, 5, 4, 2])
        self.assertEqual(self.huni("kisi")["cumle"], "6 kişinin 2 tanesiyle satış kazanıldı.")
        self.assertEqual(self.sayilar("kurum"), [4, 4, 4, 2])

    def test_kurum_hunisi_kurumun_en_ileri_firsatini_sayar(self):
        self.kullanici = SAHIP
        sahip = self.huni("kurum")
        self.assertEqual(sahip["liste"], "kurum")
        self.assertEqual(
            self.adimlar("kurum"),
            [["kurum", "Kurum", 9, 1], ["firsat", "Fırsatı olan", 8, 0.8889], ["teklif", "Teklif alan", 6, 0.6667], ["kazanildi", "Kazanılan", 2, 0.2222]],
        )
        self.assertEqual(
            [a["cumle"] for a in sahip["adimlar"]],
            ["Listenizde 9 kurum var.", "8 kurumun fırsatı var.", "6 kurum teklif aldı.", "2 kurumla satış kazanıldı."],
        )
        self.assertEqual(sahip["cumle"], "9 kurumun 2 tanesiyle satış kazanıldı.")
        self.kullanici = ORTAK
        self.assertEqual(
            self.adimlar("kurum"),
            [["kurum", "Kurum", 4, 1], ["firsat", "Fırsatı olan", 4, 1], ["teklif", "Teklif alan", 3, 0.75], ["kazanildi", "Kazanılan", 1, 0.25]],
        )

    def test_gorev_hunisi_acilan_gunu_gelen_tamamlanan_ve_zamaninda_tamamlanan_gorevi_sayar(self):
        self.kullanici = SAHIP
        sahip = self.huni("gorev")
        self.assertEqual(
            self.adimlar("gorev"),
            [
                ["acilan", "Açılan görev", 14, 1],
                ["gunu-gelen", "Günü gelen", 8, 0.5714],
                ["tamamlanan", "Tamamlanan", 1, 0.0714],
                ["zamaninda", "Zamanında tamamlanan", 1, 0.0714],
            ],
        )
        self.assertEqual(
            [a["cumle"] for a in sahip["adimlar"]],
            ["14 görev açıldı.", "8 görevin günü geldi.", "Günü gelen görevlerin 1 tanesi tamamlandı.", "1 görev gününde ya da daha önce tamamlandı."],
        )
        self.assertEqual(sahip["cumle"], "Günü gelen 8 görevin 1 tanesi tamamlandı.")
        self.kullanici = ORTAK
        self.assertEqual(self.sayilar("gorev"), [10, 6, 1, 1])
        # Tamamlanma günü sözleşmede yoktur. Görev yanıtı değişmedi.
        self.assertNotIn("tamamlanma", json.dumps(self.veri("crm/gorevler")))

    def test_gec_tamamlanan_gorev_zamaninda_sayilmaz_gunu_gelmeyen_gorev_yalniz_ilk_adimda_sayilir(self):
        # GRV-0002 görevinin günü 16 Kasım 2026 idi. Bugün 18 Kasım 2026. Görev geç tamamlanır.
        self.gorev_guncelle("GRV-0002", "tamamlandi")
        self.assertEqual(self.sayilar("gorev"), [10, 6, 2, 1])
        # GRV-0001 görevinin günü bugündür. Görev zamanında tamamlanır.
        self.gorev_guncelle("GRV-0001", "tamamlandi")
        self.assertEqual(self.sayilar("gorev"), [10, 6, 3, 2])
        # GRV-0003 görevinin günü 20 Kasım 2026. Günü gelmediği için yalnız ilk adımda sayılır.
        self.gorev_guncelle("GRV-0003", "tamamlandi")
        self.assertEqual(self.sayilar("gorev"), [10, 6, 3, 2])
        # Yeniden açılan görev tamamlanmış sayılmaz. Sunucu tamamlanma gününü siler.
        self.gorev_guncelle("GRV-0001", "acik")
        self.assertEqual(self.sayilar("gorev"), [10, 6, 2, 1])
        self.assertIsNone(frappe.db.get_value("CRM Task", {"sp_kod": "GRV-0001"}, "sp_tamamlanma"))
        self.assertEqual(str(frappe.db.get_value("CRM Task", {"sp_kod": "GRV-0002"}, "sp_tamamlanma")), "2026-11-18")

    def test_kayit_yoksa_oran_bostur_ve_cumle_bunu_soyler_taninmayan_liste_400_doner(self):
        # İkinci projenin ağ liderinin hiç kaydı yoktur.
        self.kullanici = sinama.ikinci_proje_ekibini_kur()["ag-lideri"]
        self.assertEqual(
            self.adimlar("kisi"),
            [["kisi", "Kişi", 0, None], ["firsat", "Fırsatı olan", 0, None], ["teklif", "Teklif alan", 0, None], ["kazanildi", "Kazanılan", 0, None]],
        )
        self.assertEqual(self.huni("kisi")["cumle"], "Henüz kişi yok.")
        self.assertEqual(self.huni("kurum")["cumle"], "Henüz kurum yok.")
        self.assertEqual([self.huni("gorev")["cumle"], self.sayilar("gorev")], ["Henüz görev yok.", [0, 0, 0, 0]])
        for liste in ("aday", None, "firsat"):
            durum, yanit = self.al("crm/liste-hunisi", **({"liste": liste} if liste else {}))
            self.assertEqual([durum, yanit["kod"], yanit["mesaj"]], [400, "liste-gecersiz", "Liste listedeki değerlerden biri olmalı."])


class TestKisiSayimiVeCizelgesi(GorunumTesti):
    """Beklenen değerler örnek API testlerinden alındı: `crmListeGorunumu.test.ts` ve `crmIsCizelgesi.test.ts`."""

    def cizelge(self, hafta: str | None = None) -> dict:
        return self.veri("crm/is-cizelgesi", liste="kisi", **({"hafta": hafta} if hafta else {}))

    def test_kisileri_kurumunun_sehrine_ve_sektorune_gore_sayar_kurumsuz_kisiyi_ayri_yazar(self):
        kisi = self.veri("crm/sayim", liste="kisi")
        self.assertEqual([kisi["satir_basligi"], kisi["sutun_basligi"], kisi["toplam"]], ["Şehir", "Sektör", 6])
        self.assertEqual([s["ad"] for s in kisi["sutunlar"]], ["Gıda", "Lojistik", "Mobilya", "Tekstil", "Kurumu yok"])
        self.assertEqual(
            [[s["ad"], [h["sayi"] for h in s["hucreler"]], s["toplam"]] for s in kisi["satirlar"]],
            [
                ["Bursa", [0, 0, 2, 0, 0], 2],
                ["Denizli", [0, 0, 0, 1, 0], 1],
                ["İstanbul", [0, 1, 0, 0, 0], 1],
                ["İzmir", [1, 0, 0, 0, 0], 1],
                ["Kurumu yok", [0, 0, 0, 0, 1], 1],
            ],
        )
        self.assertEqual([h["sayi"] for h in kisi["sutun_toplamlari"]], [1, 1, 2, 1, 1])
        self.assertEqual(kisi["satirlar"][-1]["kod"], "kurumsuz")
        self.kullanici = SAHIP
        self.assertEqual(self.veri("crm/sayim", liste="kisi")["toplam"], 11)

    def test_kisi_cizelgesi_kisiyle_yapilan_gunluk_gorusme_sayisini_verir(self):
        hafta = self.cizelge()
        self.assertEqual([hafta["liste"], hafta["hafta_baslangici"]], ["kisi", "2026-11-16"])
        self.assertEqual(
            [[s["ad"], s["kayit_turu"], s["kayit_kodu"], s["cumle"]] for s in hafta["satirlar"]],
            [
                ["Elif Yıldız", "kisi", "KSI-0003", "Bu hafta bu kişiyle 1 görüşme yapıldı."],
                ["Selin Akın", "kisi", "KSI-0001", "Bu hafta bu kişiyle 3 görüşme yapıldı."],
            ],
        )
        self.assertEqual(self.dolu(hafta["satirlar"][1]), [["16", "gorusme", "2 görüşme"], ["18", "gorusme", "1 görüşme"]])
        self.assertEqual(len(hafta["satirlar"][1]["hucreler"]), 7)
        self.assertEqual(hafta["cumle"], "Bu hafta 2 kişiyle görüşme yapıldı.")
        # Başka ortağın kişisi görünmez. Yönetim ekibi projenin bütün kişilerini görür.
        self.kullanici = SAHIP
        self.assertEqual([s["ad"] for s in self.cizelge()["satirlar"]], ["Elif Yıldız", "Onur Ege", "Selin Akın"])

    def test_kisi_cizelgesi_kisinin_firsatina_yazilan_gorusmeyi_de_sayar_notu_saymaz(self):
        # FRS-0003 fırsatının kişisi Elif Yıldız. Toplantı 15 Kasım 2026 Pazar günü yazıldı.
        onceki = self.cizelge("2026-11-09")
        self.assertEqual([[s["ad"], self.dolu(s)] for s in onceki["satirlar"]], [["Elif Yıldız", [["15", "gorusme", "1 görüşme"]]]])
        self.assertEqual(onceki["cumle"], "Bu hafta 1 kişiyle görüşme yapıldı.")
        # FRS-0001 fırsatının kişisi Selin Akın. Yeni görüşme bugüne yazılır.
        frappe.set_user(self.kullanici)
        govde = {"kayit_turu": "firsat", "kayit_kodu": "FRS-0001", "alanlar": {"tur": "arama", "ozet": "Teklifi sordum."}}
        self.assertEqual(sinama.cagir("POST", "crm/hareketler", govde)[0], 201)
        not_govdesi = {"kayit_turu": "kisi", "kayit_kodu": "KSI-0001", "metin": "Not görüşme değildir."}
        self.assertEqual(sinama.cagir("POST", "crm/notlar", not_govdesi)[0], 201)
        selin = next(s for s in self.cizelge()["satirlar"] if s["kayit_kodu"] == "KSI-0001")
        self.assertEqual(self.dolu(selin), [["16", "gorusme", "2 görüşme"], ["18", "gorusme", "2 görüşme"]])
        self.assertEqual(selin["cumle"], "Bu hafta bu kişiyle 4 görüşme yapıldı.")
        bos = self.cizelge("2026-11-23")
        self.assertEqual([bos["satirlar"], bos["cumle"]], [[], "Bu hafta kişilerle görüşme yapılmadı."])
        durum, yanit = self.al("crm/is-cizelgesi", liste="kisi", hafta="2026-11-17")
        self.assertEqual([durum, yanit["kod"], yanit["mesaj"]], [400, "hafta-gecersiz", "Hafta bir Pazartesi günü olmalı."])
