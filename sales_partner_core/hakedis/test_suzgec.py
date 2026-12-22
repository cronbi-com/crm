"""Süzgeç uçlarının testleri. Frappe gerekmez.

Çalıştırma: `python3 -m unittest sales_partner_core.hakedis.test_suzgec`

Kabul cümlesi: Sunucu düz cümleyi sabit kurallarla süzgece çevirir. Aynı cümle her zaman
aynı süzgeci verir. Sunucu anlamadığı parçayı uydurmaz, ayrıca bildirir.

Beklenen değerler ön yüzün örnek API'sinden alındı. Kaynak dosyalar: `suzgec.ts` ve `suzgec.test.ts`.
"""

from __future__ import annotations

import unittest

from sales_partner_core.hakedis import uclar_suzgec as us
from sales_partner_core.hakedis.test_uclar import Baglam, Temel

BU_AY = "2026-11"
ONCEKI_AY = "2026-10"
COZUM_ALANLARI = ["ekran", "arama", "parcalar", "aciklama", "anlasilmayan", "uretim"]
ANLASILMADI = "Bu cümleden bir süzgeç çıkaramadık. Önerilen cümlelerden birini deneyin."


class SuzgecTesti(Temel):
    def coz(self, ekran: str, cumle: str, b=None) -> dict:
        govde = self.govde(us.cumleyi_cozumle, b or self.sahip, govde={"ekran": ekran, "cumle": cumle})
        self.assertEqual(list(govde), COZUM_ALANLARI)
        self.assertEqual(govde["ekran"], ekran)
        self.assertEqual(govde["arama"], {p["anahtar"]: p["deger"] for p in govde["parcalar"]})
        for p in govde["parcalar"]:
            self.assertEqual(list(p), ["anahtar", "deger", "etiket"])
            self.assertRegex(p["anahtar"], r"^[a-z]+$")
        return govde

    def oneriler(self, ekran, b=None) -> list:
        govde = self.govde(us.onerileri_getir, b or self.sahip, ekran=ekran)
        self.assertEqual(list(govde), ["ekran", "oneriler"])
        self.assertEqual(govde["ekran"], ekran)
        return [o["cumle"] for o in govde["oneriler"]]


class Cozum(SuzgecTesti):
    def test_ortak_cumlesinden_tur_ve_durum_cikarir_ayi_anlamadigini_soyler(self):
        c = self.coz("yonetim-ortaklar", "Geçen ay pasif olan çözüm ortakları")
        self.assertEqual(c["arama"], {"durum": "pasif", "tur": "cozum-ortagi"})
        self.assertEqual(c["anlasilmayan"], ["Geçen ay"])
        self.assertEqual(
            c["parcalar"],
            [
                {"anahtar": "durum", "deger": "pasif", "etiket": "Durum: Pasif"},
                {"anahtar": "tur", "deger": "cozum-ortagi", "etiket": "Tür: Çözüm ortağı"},
            ],
        )
        self.assertEqual(c["aciklama"], "Durumu pasif olan, türü çözüm ortağı olan ortaklar gösteriliyor.")

    def test_cevabi_gercek_sunucunun_kurali_uretir(self):
        # Sözleşmede `kural` gerçek sunucunun sabit kurallarıdır. Cevap model çıktısı gibi sunulmaz.
        self.assertEqual(self.coz("musteriler", "Aktif müşteriler")["uretim"], "kural")

    def test_tirnakli_adi_ad_aramasina_yazar(self):
        c = self.coz("yonetim-ortaklar", 'Adında "Yıldız" geçen ortaklar')
        self.assertEqual(c["arama"], {"ara": "Yıldız"})
        self.assertEqual(c["anlasilmayan"], [])
        self.assertEqual(c["parcalar"], [{"anahtar": "ara", "deger": "Yıldız", "etiket": "Ad: Yıldız"}])
        self.assertEqual(c["aciklama"], "Adında “Yıldız” geçen ortaklar gösteriliyor.")
        c = self.coz("musteriler", "“Ayşe” isminde aktif müşterileri gösterin")
        self.assertEqual(c["arama"], {"durum": "aktif", "ara": "Ayşe"})
        self.assertEqual(c["aciklama"], "Durumu aktif olan, adında “Ayşe” geçen müşteriler gösteriliyor.")
        self.assertEqual(c["anlasilmayan"], [])

    def test_ikinci_tirnak_ve_ad_aramasindaki_gecen_ay_anlasilmaz(self):
        c = self.coz("yonetim-ortaklar", 'adı "Ali" olan "Veli" ortaklar geçen ay')
        self.assertEqual(c["arama"], {"ara": "Ali"})
        self.assertEqual(c["anlasilmayan"], ["geçen ay", "“Veli”"])
        c = self.coz("musteriler", 'geçen ayın "Arslan" adında müşterileri')
        self.assertEqual([c["arama"], c["anlasilmayan"]], [{"ara": "Arslan"}, ["geçen ayın"]])

    def test_ad_aramasi_olmayan_ekranda_tirnakli_ad_anlasilmaz(self):
        c = self.coz("yonetim-odemeler", 'Adında "Yıldız" geçen ortaklar')
        self.assertEqual(c["arama"], {})
        self.assertIn("“Yıldız”", c["anlasilmayan"])
        self.assertEqual(c["aciklama"], ANLASILMADI)

    def test_odeme_cumlesinden_ay_ve_belge_cikarir(self):
        self.assertEqual(
            self.coz("yonetim-odemeler", "Geçen ay faturası gelmeyen talepler")["arama"],
            {"ay": ONCEKI_AY, "belge": "bekleniyor"},
        )
        self.assertEqual(self.coz("yonetim-odemeler", "Bu ay ödenen talepler")["arama"], {"ay": BU_AY, "durum": "odendi"})
        c = self.coz("yonetim-odemeler", "geçtiğimiz ay ödenmiş talepler")
        self.assertEqual(c["arama"], {"ay": ONCEKI_AY, "durum": "odendi"})
        self.assertEqual(c["aciklama"], "Ekim 2026 ayına ait, ödenmiş ödeme talepleri gösteriliyor.")
        for cumle, belge, aciklama in (
            ("faturasız talepler", "bekleniyor", "Faturası beklenen ödeme talepleri gösteriliyor."),
            ("belgesi eksik ödemeleri listele", "bekleniyor", "Faturası beklenen ödeme talepleri gösteriliyor."),
            ("fatura gerekmeyen talepler", "gerekmiyor", "Fatura gerekmeyen ödeme talepleri gösteriliyor."),
        ):
            c = self.coz("yonetim-odemeler", cumle)
            self.assertEqual([c["arama"], c["aciklama"], c["anlasilmayan"]], [{"belge": belge}, aciklama, []], cumle)

    def test_yilsiz_ay_adi_geriye_dogru_en_yakin_aydir(self):
        c = self.coz("yonetim-odemeler", "aralık ayında ödenen talepler")
        self.assertEqual(c["arama"], {"ay": "2025-12", "durum": "odendi"})
        self.assertEqual(c["aciklama"], "Aralık 2025 ayına ait, ödenmiş ödeme talepleri gösteriliyor.")
        self.assertEqual(c["parcalar"][0], {"anahtar": "ay", "deger": "2025-12", "etiket": "Ay: Aralık 2025"})
        self.assertEqual(self.coz("yonetim-odemeler", "ekim ayı bekletilen ödemeler")["arama"], {"ay": "2026-10", "durum": "bekletildi"})
        self.assertEqual(self.coz("yonetim-odemeler", "Ekim 2025 onaylanan talepler")["arama"], {"ay": "2025-10", "durum": "onaylandi"})
        # Yıl ay adından önce yazılırsa ayın yılı sayılmaz.
        c = self.coz("yonetim-odemeler", "2026 kasım")
        self.assertEqual([c["arama"], c["anlasilmayan"]], [{"ay": "2026-11"}, ["2026"]])

    def test_ayni_anahtara_ikinci_deger_verilmez(self):
        c = self.coz("yonetim-ortaklar", "pasif ve etkin ortaklar")
        self.assertEqual([c["arama"], c["anlasilmayan"]], [{"durum": "pasif"}, ["etkin"]])
        c = self.coz("yonetim-ortaklar", "etkin pasif çözüm ortağı kadrolu uzman")
        self.assertEqual(c["arama"], {"durum": "pasif", "tur": "cozum-ortagi"})
        self.assertEqual(c["anlasilmayan"], ["kadrolu uzman", "etkin"])
        c = self.coz("yonetim-odemeler", "kasım 2025 ve aralık 2026 talepleri")
        self.assertEqual([c["arama"], c["anlasilmayan"]], [{"ay": "2025-11"}, ["aralık 2026"]])
        c = self.coz("yonetim-odemeler", "bu ay bu ay")
        self.assertEqual([c["arama"], c["anlasilmayan"]], [{"ay": "2026-11"}, ["bu ay"]])

    def test_uzun_kalip_kisa_kaliptan_once_denenir(self):
        c = self.coz("yonetim-ortaklar", "Etkin olmayan ortaklar")
        self.assertEqual([c["arama"], c["anlasilmayan"]], [{"durum": "pasif"}, []])
        c = self.coz("yonetim-odemeler", "Onay bekleyen ödeme talepleri")
        self.assertEqual([c["arama"], c["aciklama"]], [{"durum": "bekliyor"}, "Onay bekleyen ödeme talepleri gösteriliyor."])
        c = self.coz("yonetim-senaryolar", "devam eden senaryolar")
        self.assertEqual([c["arama"], c["aciklama"]], [{"durum": "calisiyor"}, "Hâlâ çalışan senaryolar gösteriliyor."])

    def test_senaryo_cumlesinden_tur_ve_durum_cikarir(self):
        c = self.coz("yonetim-senaryolar", "başarısız marka elçisi senaryoları")
        self.assertEqual(c["arama"], {"durum": "hata", "tur": "marka-elcisi"})
        self.assertEqual(c["aciklama"], "Hata vermiş, türü marka elçisi olan senaryolar gösteriliyor.")
        c = self.coz("yonetim-senaryolar", "Mevcut müşteri türündeki biten senaryolar")
        self.assertEqual(c["arama"], {"tur": "mevcut-musteri", "durum": "tamamlandi"})
        self.assertEqual(c["anlasilmayan"], [])

    def test_anlamadigi_cumlede_suzgec_vermez(self):
        c = self.coz("yonetim-senaryolar", "bugün hava güzel")
        self.assertEqual(c["arama"], {})
        self.assertEqual(c["parcalar"], [])
        self.assertEqual(c["anlasilmayan"], ["bugün hava güzel"])
        self.assertEqual(c["aciklama"], ANLASILMADI)
        c = self.coz("yonetim-ortaklar", "bana tüm pasif ortakları getirin lütfen")
        self.assertEqual([c["arama"], c["anlasilmayan"]], [{"durum": "pasif"}, ["lütfen"]])

    def test_buyuk_harf_ve_kesme_isareti(self):
        c = self.coz("yonetim-ortaklar", "MARKA ELÇİSİ etkin")
        self.assertEqual(c["arama"], {"tur": "marka-elcisi", "durum": "etkin"})
        self.assertEqual(c["aciklama"], "Türü marka elçisi olan, durumu etkin olan ortaklar gösteriliyor.")
        self.assertEqual(self.coz("musteriler", "İade edilen müşteriler")["aciklama"], "İade edilmiş müşteriler gösteriliyor.")
        # Türkçede büyük "I" harfinin küçüğü "ı" olur. "IADE" bu yüzden "iade" kökünü tutmaz.
        self.assertEqual(self.coz("musteriler", "IADE EDİLEN MÜŞTERİLER")["anlasilmayan"], ["IADE"])
        self.assertEqual(self.coz("musteriler", "Ali'nin müşterileri")["anlasilmayan"], ["Alinin"])
        c = self.coz("musteriler", "müşteri-aktif/iade")
        self.assertEqual([c["arama"], c["anlasilmayan"]], [{"durum": "aktif"}, ["iade"]])

    def test_ayni_cumle_her_zaman_ayni_cevabi_verir(self):
        ilk = self.coz("yonetim-odemeler", "Geçen ay faturası gelmeyen talepler")
        self.assertEqual(self.coz("yonetim-odemeler", "Geçen ay faturası gelmeyen talepler"), ilk)
        self.assertEqual(self.coz("yonetim-odemeler", "Geçen ay faturası gelmeyen talepler", self.muhasebe), ilk)

    def test_uc_veri_degistirmez(self):
        once = (len(self.depo.ortaklar()), len(self.depo.musteriler()), len(self.depo.odeme_talepleri()))
        self.coz("yonetim-ortaklar", "pasif çözüm ortakları")
        self.oneriler("yonetim-ortaklar")
        self.assertEqual((len(self.depo.ortaklar()), len(self.depo.musteriler()), len(self.depo.odeme_talepleri())), once)


class GecersizIstek(SuzgecTesti):
    def test_ekran_yoksa_ya_da_taninmiyorsa_400_doner(self):
        for govde in (None, [], "aktif", {}, {"cumle": "aktif"}, {"ekran": "yok", "cumle": "aktif"}, {"ekran": 5, "cumle": "a"}, {"ekran": ["musteriler"], "cumle": "a"}):
            for b in (self.sahip, self.ortak):
                h = self.hata(400, "ekran-gecersiz", us.cumleyi_cozumle, b, govde=govde)
                self.assertEqual(h.mesaj, 'Ekranın kimliğini yazın. Örneğin "yonetim-ortaklar" yazın.')
        for ekran in (None, "", "yok", "Musteriler"):
            for b in (self.sahip, self.ortak):
                self.hata(400, "ekran-gecersiz", us.onerileri_getir, b, ekran=ekran)

    def test_cumle_bos_ya_da_200_harften_uzunsa_400_doner(self):
        for cumle in (None, 5, "", "   ", "a" * 201):
            h = self.hata(400, "cumle-gecersiz", us.cumleyi_cozumle, self.ortak, govde={"ekran": "musteriler", "cumle": cumle})
            self.assertEqual(h.mesaj, "En fazla 200 harflik bir cümle yazın.")
        # Tam 200 harf kabul edilir. Baştaki ve sondaki boşluk sayılmaz.
        self.assertEqual(self.coz("musteriler", "a" * 200)["anlasilmayan"], ["a" * 200])
        self.assertEqual(self.coz("musteriler", "  " + "a" * 200 + "  ")["anlasilmayan"], ["a" * 200])

    def test_yalniz_tirnak_iceren_cumle_bos_cevap_verir(self):
        c = self.coz("yonetim-ortaklar", '"   "')
        self.assertEqual([c["arama"], c["anlasilmayan"], c["aciklama"]], [{}, [], ANLASILMADI])


class Roller(SuzgecTesti):
    def test_yonetim_ekranlarini_yalniz_yonetim_ekibi_kullanir(self):
        for ekran in ("yonetim-ortaklar", "yonetim-odemeler", "yonetim-senaryolar"):
            for b in (self.sahip, self.muhasebe, Baglam("operasyon")):
                self.assertTrue(self.oneriler(ekran, b))
                self.coz(ekran, "aktif", b)
            for b in (self.ortak, self.lider):
                self.hata(403, "yetki-yok", us.onerileri_getir, b, ekran=ekran)
                self.hata(403, "yetki-yok", us.cumleyi_cozumle, b, govde={"ekran": ekran, "cumle": "aktif"})
                # Yetki cümleden önce denetlenir. Ortak boş cümleyle de 403 alır.
                self.hata(403, "yetki-yok", us.cumleyi_cozumle, b, govde={"ekran": ekran, "cumle": None})

    def test_musteriler_ekranini_ortak_ve_ag_lideri_de_kullanir(self):
        for b in (self.sahip, self.muhasebe, Baglam("operasyon"), self.ortak, self.lider):
            self.assertEqual(self.oneriler("musteriler", b), ["Aktif müşteriler", "Ayrılan müşteriler", "İade edilen müşteriler"])
            self.assertEqual(self.coz("musteriler", "Ayrılan müşteriler", b)["arama"], {"durum": "ayrildi"})

    def test_cevapta_ortak_ya_da_musteri_verisi_yoktur(self):
        # Süzgeç yalnız cümleyi çözer. İki ortak aynı cümleye aynı cevabı alır, cevap kayıt taşımaz.
        baska = Baglam("ortak", "istoc-cozum-01")
        ilk = self.coz("musteriler", 'Adında "Arslan" geçen aktif müşteriler', self.ortak)
        self.assertEqual(self.coz("musteriler", 'Adında "Arslan" geçen aktif müşteriler', baska), ilk)
        self.assertEqual(ilk["arama"], {"ara": "Arslan", "durum": "aktif"})
        self.assertNotIn("IST-", str(ilk))


class Oneriler(SuzgecTesti):
    def test_ekranin_ornek_cumleleri(self):
        self.assertEqual(
            self.oneriler("yonetim-ortaklar"),
            ["Çözüm ortağı olan pasif ortaklar", "Kadrolu uzman olan etkin ortaklar", 'Adında "Zeynep" geçen ortaklar', "Etkin olmayan ortaklar"],
        )
        self.assertEqual(
            self.oneriler("yonetim-odemeler"),
            ["Onay bekleyen ödeme talepleri", "Geçen ay faturası gelmeyen talepler", "Bu ay ödenen talepler"],
        )
        self.assertEqual(
            self.oneriler("yonetim-senaryolar"), ["Tamamlanan senaryolar", "Hata veren senaryolar", "Çözüm ortağı türündeki senaryolar"]
        )

    def test_ad_onerisi_kullanicinin_kendi_projesinden_gelir(self):
        segika = Baglam("sahip", proje="segika")
        ad = self.depo.ortaklar("segika")[0]["ad"].split()[0]
        self.assertIn(f'Adında "{ad}" geçen ortaklar', self.oneriler("yonetim-ortaklar", segika))
        # Ortağı olmayan projede ad önerisi yoktur.
        bos = self.oneriler("yonetim-ortaklar", Baglam("sahip", proje="bos-proje"))
        self.assertEqual(len(bos), 3)
        self.assertFalse(any("Adında" in c for c in bos))

    def test_sunucu_her_oneriyi_cozebilir(self):
        for ekran in us.EKRANLAR:
            for cumle in self.oneriler(ekran):
                c = self.coz(ekran, cumle)
                self.assertTrue(c["arama"], f"{ekran}: {cumle}")
                self.assertEqual(c["anlasilmayan"], [], f"{ekran}: {cumle}")


class Yardimcilar(unittest.TestCase):
    def test_kok_en_az_dort_harftir(self):
        self.assertEqual([us.kok("Ortağı"), us.kok("çözüm"), us.kok("uzman"), us.kok("ay"), us.kok("Elçisi")], ["orta", "çözü", "uzma", "ay", "elçi"])

    def test_turkce_kucuk_ve_buyuk_harf(self):
        self.assertEqual(us.kucuk("IŞIK İLE"), "ışık ile")
        self.assertEqual([us.buyuk_basla("iade"), us.buyuk_basla("ısı"), us.buyuk_basla("çözüm"), us.buyuk_basla("")], ["İade", "Isı", "Çözüm", ""])

    def test_ay_kaliplari_sunucunun_ayina_gore_kurulur(self):
        turler = [{"kod": "cozum-ortagi", "ad": "Çözüm ortağı"}]
        c = us.cumleyi_coz("yonetim-odemeler", "geçen ay ocak", turler, "2027-01")
        self.assertEqual([c["arama"], c["anlasilmayan"]], [{"ay": "2026-12"}, ["ocak"]])
        self.assertEqual(us.cumleyi_coz("yonetim-odemeler", "ocak", turler, "2027-01")["arama"], {"ay": "2027-01"})
        self.assertEqual(us.cumleyi_coz("yonetim-odemeler", "şubat", turler, "2027-01")["arama"], {"ay": "2026-02"})


if __name__ == "__main__":
    unittest.main()
