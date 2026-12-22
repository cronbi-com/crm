"""Liste görünümlerinin testleri: görev panosu, sayım, takvim, iş çizelgesi ve destek hunisi.

Kabul cümlesi: Görev, destek, kurum ve kişi listelerinin pano, sayım, takvim ve çizelge görünümlerini sunucu hesaplar.
Her görünüm yalnız kullanıcının görebildiği kayıtları sayar.

Beklenen değerler ön yüzün örnek API testlerinden alındı. Kaynak: sales-partner-web deposundaki
`src/baglanti/api/mock/crmIsCizelgesi.test.ts` dosyası. İstekler gerçek yönlendiriciden geçer.
Örnek API sürümü 1, 2, 3 diye sayar. Sunucuda sürüm kaydın değişme zamanıdır.
"""

import re

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm.test_crm import MUHASEBE, ORTAK, SAHIP, CrmTesti

GUN_DEGISMEZ = "Görevin günü panodan değişmez. Görevi yalnız “Tamamlandı” sütununa taşıyabilirsiniz."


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
        durum, ret = self.tasi("GRV-0002", {"grup": "sonra", "surum": ilk})
        self.assertEqual([durum, ret["kod"], ret["mesaj"]], [409, "gun-degismez", GUN_DEGISMEZ])
        durum, tamam = self.tasi("GRV-0002", {"grup": "tamamlandi", "surum": ilk})
        self.assertEqual([durum, tamam["durum"]], [200, "tamamlandi"])
        self.assertNotEqual(tamam["surum"], ilk)
        # Tamamlanan görev başka sütuna bırakılınca yeniden açılır ve gününe göre yerleşir.
        durum, acik = self.tasi("GRV-0002", {"grup": "bugun", "surum": tamam["surum"]})
        self.assertEqual([durum, acik["durum"], acik["zaman"]], [200, "acik", "gecikti"])
        # Aynı sütuna bırakmak bir şey değiştirmez ve sürüm artmaz.
        durum, ayni = self.tasi("GRV-0002", {"grup": "gecikti", "surum": acik["surum"]})
        self.assertEqual([durum, ayni["surum"]], [200, acik["surum"]])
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
