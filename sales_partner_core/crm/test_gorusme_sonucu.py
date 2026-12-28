"""Görüşme sonucunun testleri.

Kabul cümlesi: Temsilci aramanın sonucunu, notunu ve sonraki takip gününü tek istekte kaydeder.
Geçmişe tek olay yazılır. Eski takip görevi kapanır. Yanlış bilgi gelirse hiçbir şey yazılmaz.
"""

from unittest.mock import patch

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm.test_aday_durumu import ADAY, YARIN, DurumTesti
from sales_partner_core.crm.test_crm import BUGUN, MUHASEBE, ORTAK, SAHIP

SEGIKA_ORTAK = sinama.IKINCI_PROJE_KULLANICILARI["ortak"][0]
TAKIP = "2026-11-24"


class SonucTesti(DurumTesti):
    def kaydet(self, kod=ADAY, kullanici=ORTAK, beklenen=200, surum=None, **govde):
        if "durum" in govde:
            govde["surum"] = surum or self.aday(kod, SAHIP)["aday"]["surum"]
        durum, yanit = self.istek(kullanici, "POST", f"crm/adaylar/{kod}/gorusme-sonucu", govde)
        self.assertEqual(durum, beklenen, yanit)
        return yanit


class TestTekKayit(SonucTesti):
    def test_sonuc_not_ve_takip_gunu_tek_olaya_yazilir(self):
        once = self.aday()
        yanit = self.kaydet(grup="arama", durum="gorusuldu", gorusme_turu="arama", takip_tarihi=TAKIP, **{"not": "Fiyat listesini <b>istedi</b>."})
        self.assertEqual(yanit["aday"]["arama"], "gorusuldu")
        self.assertEqual(len(yanit["hareketler"]), len(once["hareketler"]) + 1)
        olay = yanit["hareketler"][0]
        self.assertEqual((olay["tur"], olay["cumle"]), ("arama", "Telefonla görüştünüz. Durumu “Görüşüldü” yaptınız."))
        self.assertEqual(olay["ozet"], "Sonraki takip günü 24 Kasım 2026 Salı. Not: Fiyat listesini <b>istedi</b>.")
        # Not, notlar listesinde de görünür. İkinci bir not kaydı açılmaz.
        self.assertEqual((yanit["notlar"][-1]["metin"], yanit["notlar"][-1]["kod"]), ("Fiyat listesini <b>istedi</b>.", olay["kod"]))
        self.assertEqual(frappe.db.count("FCRM Note", {"content": ("like", "%Fiyat listesini%")}), 0)
        self.assertEqual(self.durum_gorevleri(), [("Müşteriyi yeniden arayın.", TAKIP, "Todo")])
        self.assertEqual(yanit["aday"]["son_temas_tarihi"], BUGUN)

    def test_acmayan_musteride_takip_gunu_kendiliginden_gelen_gunun_yerine_gecer(self):
        self.kaydet(grup="arama", durum="acmadi", takip_tarihi=TAKIP)
        self.assertEqual(self.durum_gorevleri(), [("Müşteriyi yeniden arayın.", TAKIP, "Todo")])
        # Sonraki sonuç eski takibi kapatır. İki açık takip kalmaz.
        self.kaydet(takip_tarihi="2026-11-25")
        self.assertEqual([g[1:] for g in self.durum_gorevleri()], [(TAKIP, "Done"), ("2026-11-25", "Todo")])

    def test_yalniz_not_not_kaydi_olur(self):
        once = self.aday()
        yanit = self.kaydet(**{"not": "Dükkânı iki şubeli."})
        self.assertEqual(yanit["notlar"][-1]["metin"], "Dükkânı iki şubeli.")
        self.assertEqual(yanit["hareketler"], once["hareketler"])
        self.assertEqual(self.durum_gorevleri(), [])

    def test_ziyaret_notu_durum_degismeden_yazilir(self):
        yanit = self.kaydet(gorusme_turu="ziyaret", **{"not": "Depoyu gezdik."})
        self.assertEqual((yanit["hareketler"][0]["tur"], yanit["hareketler"][0]["ozet"]), ("ziyaret", "Not: Depoyu gezdik."))
        self.assertEqual(yanit["aday"]["son_temas_tarihi"], BUGUN)

    def test_gorev_ayni_istekte_tamamlanir(self):
        gorev = next(g for g in self.aday()["gorevler"] if g["durum"] == "acik")
        yanit = self.kaydet(grup="arama", durum="gorusuldu", tamamlanan_gorev=gorev["kod"])
        self.assertEqual(next(g for g in yanit["gorevler"] if g["kod"] == gorev["kod"])["durum"], "tamamlandi")
        self.kaydet(tamamlanan_gorev="GRV-9999", beklenen=404, **{"not": "x"})

    def test_randevu_verilirken_saat_denetlenir(self):
        cevap = {"tarih": YARIN, "saat": "14:30"}
        self.kaydet(kod="ADY-0002", grup="tanisma", durum="planlandi", cevaplar=cevap, **{"not": "Bilgisayarı açık olacak."})
        self.assertEqual(self.kaydet(grup="tanisma", durum="planlandi", cevaplar=cevap, beklenen=409)["kod"], "saat-dolu")


class TestReddedilenler(SonucTesti):
    def reddi(self, mesaj, beklenen=400, **govde):
        once = self.aday()
        self.assertEqual(self.kaydet(beklenen=beklenen, **govde)["mesaj"], mesaj)
        self.assertEqual(self.aday(), once)

    def test_eksik_ve_hatali_bilgi_hicbir_sey_yazmaz(self):
        self.reddi("Görüşmenin sonucunu seçin ya da not yazın.")
        self.reddi("Görüşmenin sonucunu seçin ya da not yazın.", **{"not": "  "})
        self.reddi("Not en çok 1000 karakter olabilir.", grup="arama", durum="gorusuldu", **{"not": "a" * 1001})
        self.reddi("Takip günü bugünden önce olamaz.", grup="arama", durum="gorusuldu", takip_tarihi="2026-11-17")
        self.reddi("Gün takvimde yok. Günü düzeltin.", takip_tarihi="2026-02-31")
        self.reddi("Görüşme türünü listeden seçin.", gorusme_turu="mektup")
        self.reddi("Bu durum günü kendi sorar. Takip gününü boş bırakın.", grup="arama", durum="tekrar-aranacak", cevaplar={"tarih": YARIN}, takip_tarihi=TAKIP)
        self.reddi("Bu durum kaydı kapatır. Takip gününü boş bırakın.", grup="arama", durum="aramayin", takip_tarihi=TAKIP)

    def test_kapanan_adaya_takip_gunu_yazilmaz(self):
        self.kaydet(grup="arama", durum="aramayin", **{"not": "Aranmak istemiyor."})
        self.assertEqual(self.kaydet(takip_tarihi=TAKIP, beklenen=409)["kod"], "aday-kapali")

    def test_yetkisiz_ve_baska_projedeki_kullanici_yazamaz(self):
        self.kaydet(kullanici=MUHASEBE, beklenen=403, **{"not": "x"})
        self.kaydet(kullanici=SEGIKA_ORTAK, beklenen=404, **{"not": "x"})
        self.assertEqual(self.kaydet(grup="arama", durum="gorusuldu", surum="eski", beklenen=409)["kod"], "surum-eski")


class TestSistemOnerileri(SonucTesti):
    """Sistem takip gününü önerir. Dönüşen adayın fırsatı yalnız görebilen kişiye gelir."""

    def yeni_aday(self):
        alanlar = {"ad": "Öneri Adayı", "telefon": "+90 555 333 44 55", "kaynak": "fuar"}
        durum, yanit = self.istek(ORTAK, "POST", "crm/adaylar", {"alanlar": alanlar, "mukerrer_onayi": True})
        self.assertEqual(durum, 201, yanit)
        return yanit

    def test_kayittan_sonra_ilk_arama_gunu_onerilir(self):
        yeni = self.yeni_aday()
        kod = yeni["aday"]["kod"]
        self.assertEqual(yeni["takip_onerileri"]["ilk_arama"], BUGUN)
        self.assertEqual(yeni["gorevler"], [])
        sonra = self.kaydet(kod=kod, takip_tarihi=BUGUN)
        self.assertEqual(self.durum_gorevleri(kod), [("Müşteriyi arayın.", BUGUN, "Todo")])
        self.assertIsNone(sonra["takip_onerileri"]["ilk_arama"])

    def test_ilk_arama_cumlesi_onerilen_gunle_aynidir(self):
        def cumle(yanit):
            return next(o["metin"] for o in yanit["oneriler"] if o["kimlik"] == "ilk-arama")

        kod = self.yeni_aday()["aday"]["kod"]
        self.assertEqual(cumle(self.aday(kod)), "Adayı bugün arayın.")
        # 21 Kasım 2026 cumartesidir. Önerilen gün pazartesidir ve cümle aynı günü yazar.
        with patch("sales_partner_core.crm.depo.bugun", lambda: "2026-11-21"):
            hafta_sonu = self.aday(kod)
            self.assertEqual(hafta_sonu["takip_onerileri"]["ilk_arama"], "2026-11-23")
            self.assertEqual(cumle(hafta_sonu), "Adayı 23 Kasım 2026 Pazartesi günü arayın.")
        # Kullanıcı başka gün seçerse cümle seçilen günü yazar.
        self.assertEqual(cumle(self.kaydet(kod=kod, takip_tarihi="2026-11-20")), "Adayı 20 Kasım 2026 Cuma günü arayın.")

    def test_aranmis_ya_da_gorevi_olan_adaya_ilk_arama_onerilmez(self):
        self.assertIsNone(self.aday()["takip_onerileri"]["ilk_arama"])
        kod = self.yeni_aday()["aday"]["kod"]
        self.assertIsNone(self.kaydet(kod=kod, grup="arama", durum="gorusuldu")["takip_onerileri"]["ilk_arama"])

    def test_acmadi_icin_onerilen_gun_acilan_gorevin_gunudur(self):
        oneri = {x["durum"]: x["tarih"] for x in self.aday()["takip_onerileri"]["durumlar"]}
        self.assertEqual(oneri, {"acmadi": YARIN, "gelmedi": BUGUN})
        self.kaydet(grup="arama", durum="acmadi")
        self.assertEqual(self.durum_gorevleri(), [("Müşteriyi yeniden arayın.", oneri["acmadi"], "Todo")])

    def test_donusen_aday_firsatini_yalniz_gorebilene_verir(self):
        self.assertIsNone(self.aday()["donusen_firsat"])
        kod = self.yeni_aday()["aday"]["kod"]
        durum, yanit = self.istek(ORTAK, "POST", f"crm/adaylar/{kod}/donustur", {
            "surum": self.aday(kod)["aday"]["surum"],
            "alanlar": {"firsat_adi": "Öneri Fırsatı", "kurum_adi": "Öneri Kurumu", "tutar": 1000},
        })
        self.assertEqual(durum, 201, yanit)
        self.assertEqual(self.aday(kod)["donusen_firsat"], {"kod": yanit["firsat_kodu"], "ad": "Öneri Fırsatı", "cumle": None})
        # Fırsat başka temsilciye geçti. Adayın sahibi fırsatın kodunu ve adını görmez.
        firsat = frappe.db.get_value("CRM Deal", {"sp_kod": yanit["firsat_kodu"]})
        frappe.db.set_value("CRM Deal", firsat, "deal_owner", SAHIP)
        self.assertEqual(
            self.aday(kod)["donusen_firsat"],
            {"kod": None, "ad": None, "cumle": "Bu fırsatı görme izniniz yok. Fırsatın satış temsilcisine sorun."},
        )
        self.assertEqual(self.aday(kod, SAHIP)["donusen_firsat"]["kod"], yanit["firsat_kodu"])
        frappe.db.set_value("CRM Deal", firsat, "lead", None)
        self.assertEqual(self.aday(kod)["donusen_firsat"]["cumle"], "Fırsat kaydı bulunamadı. Kayıt silinmiş olabilir.")
