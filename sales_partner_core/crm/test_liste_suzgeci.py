"""CRM listelerinin koşullu filtresinin ve sütun sıralamasının saf testleri. Frappe ve veritabanı gerekmez.

Kabul cümlesi: Koşul yalnız listenin kendi alanlarını sorabilir. Tanınmayan alan, işlem ve değer 400 verir.
Koşullar "ve" ya da "veya" ile bağlanır. Bir koşul grubu en çok bir kat içe girer.
Boş değer sıralamada iki yönde de sondadır. Türkçe harfler Türkçe alfabeye göre dizilir.
"""

import json
import unittest

from sales_partner_core.bicim import tr_anahtar
from sales_partner_core.crm import liste_suzgeci as s

BUGUN = "2026-12-25"  # Cuma
ALANLAR = {
    a["alan"]: a
    for a in (
        {"alan": "ad", "ad": "Ad", "tur": "metin"},
        {"alan": "tutar", "ad": "Tutar", "tur": "tutar"},
        {"alan": "gun", "ad": "Gün", "tur": "tarih"},
        {"alan": "durum", "ad": "Durum", "tur": "secim", "secenekler": [{"kod": "yeni", "ad": "Yeni"}, {"kod": "eski", "ad": "Eski"}]},
        {"alan": "ozel.vip", "ad": "Öncelikli", "tur": "evet-hayir"},
    )
}
SATIRLAR = [
    {"kod": "1", "ad": "Çınar Isı", "tutar": 100.0, "gun": "2026-12-25", "durum": "yeni", "ozel.vip": True},
    {"kod": "2", "ad": "Can İnşaat", "tutar": 0.0, "gun": "2026-12-21", "durum": "eski", "ozel.vip": False},
    {"kod": "3", "ad": "Deniz", "tutar": None, "gun": None, "durum": None, "ozel.vip": None},
    {"kod": "4", "ad": "", "tutar": 2500.5, "gun": "2027-01-04T10:00:00+03:00", "durum": "yeni"},
]


def kural(alan, islem, deger=None) -> dict:
    return {"alan": alan, "islem": islem, **({} if deger is None else {"deger": deger})}


class TelefonTesti(unittest.TestCase):
    def test_telefon_sayfa_aramasiyla_ayni(self):
        alanlar = {"telefon": {"alan": "telefon", "tur": "metin", "ad": "Telefon"}}
        for ara in ("0555", "5550000101", "+90 555 000 01 01", "00905550000101", "55", "abc"):
            for islem in ("icerir", "icermez"):
                kosul = s.kosul_oku(json.dumps({"bag": "ve", "kurallar": [kural("telefon", islem, ara)]}), alanlar)
                for no in ("+90 (555) 000-01-01", "05550000101", "02120000000", None):
                    beklenen = bool(no and "555" in no and ara not in ("55", "abc"))
                    self.assertEqual(s.uyar(kosul, {"telefon": no}, BUGUN), beklenen == (islem == "icerir"), (ara, no))


class Yardimci(unittest.TestCase):
    def bul(self, *kurallar, bag="ve") -> str:
        kosul = s.kosul_oku(json.dumps({"bag": bag, "kurallar": list(kurallar)}), ALANLAR)
        return "".join(x["kod"] for x in SATIRLAR if s.uyar(kosul, x, BUGUN))

    def hata(self, metin) -> str:
        with self.assertRaises(s.SuzgecGecersiz) as yakalanan:
            s.kosul_oku(metin if isinstance(metin, str) else json.dumps(metin), ALANLAR)
        return str(yakalanan.exception)


class TestIslemler(Yardimci):
    def test_metin(self):
        self.assertEqual(self.bul(kural("ad", "icerir", "ısı")), "1")
        self.assertEqual(self.bul(kural("ad", "icerir", "INŞ")), "")
        self.assertEqual(self.bul(kural("ad", "icerir", " İNŞ ")), "2")
        # Olumsuz işlem boş değeri de getirir.
        self.assertEqual(self.bul(kural("ad", "icermez", "can")), "134")
        self.assertEqual(self.bul(kural("ad", "esit", "deniz")), "3")
        self.assertEqual(self.bul(kural("ad", "esit-degil", "deniz")), "124")
        self.assertEqual(self.bul(kural("ad", "baslar", "ç")), "1")
        self.assertEqual(self.bul(kural("ad", "biter", "at")), "2")
        self.assertEqual(self.bul(kural("ad", "bos")), "4")
        self.assertEqual(self.bul(kural("ad", "dolu")), "123")

    def test_sayi(self):
        self.assertEqual(self.bul(kural("tutar", "esit", 0)), "2")
        self.assertEqual(self.bul(kural("tutar", "esit-degil", 0)), "134")
        self.assertEqual(self.bul(kural("tutar", "buyuk", 100)), "4")
        self.assertEqual(self.bul(kural("tutar", "en-az", 100)), "14")
        self.assertEqual(self.bul(kural("tutar", "kucuk", 100)), "2")
        self.assertEqual(self.bul(kural("tutar", "en-cok", 100)), "12")
        self.assertEqual(self.bul(kural("tutar", "arasinda", [0, 100])), "12")
        # Sıfır boş değildir.
        self.assertEqual(self.bul(kural("tutar", "bos")), "3")
        self.assertEqual(self.bul(kural("tutar", "dolu")), "124")

    def test_tarih(self):
        self.assertEqual(self.bul(kural("gun", "gunu", "2026-12-25")), "1")
        self.assertEqual(self.bul(kural("gun", "once", "2026-12-25")), "2")
        self.assertEqual(self.bul(kural("gun", "sonra", "2026-12-25")), "4")
        self.assertEqual(self.bul(kural("gun", "arasinda", ["2026-12-21", "2026-12-25"])), "12")
        self.assertEqual(self.bul(kural("gun", "bos")), "3")
        for donem, beklenen in {
            "bugun": "1", "dun": "", "yarin": "", "bu-hafta": "12", "gecen-hafta": "", "gelecek-hafta": "",
            "bu-ay": "12", "gecen-ay": "", "gelecek-ay": "4",
        }.items():  # fmt: skip
            self.assertEqual(self.bul(kural("gun", "donem", donem)), beklenen, donem)
        # Son 5 gün bugünü de sayar: 21 Aralık ile 25 Aralık arası.
        self.assertEqual(self.bul(kural("gun", "son-gun", 5)), "12")
        self.assertEqual(self.bul(kural("gun", "son-gun", 4)), "1")
        self.assertEqual(self.bul(kural("gun", "gelecek-gun", 11)), "14")
        self.assertEqual(self.bul(kural("gun", "gelecek-gun", 10)), "1")

    def test_secim_ve_evet_hayir(self):
        self.assertEqual(self.bul(kural("durum", "biri", ["yeni"])), "14")
        self.assertEqual(self.bul(kural("durum", "biri", ["yeni", "eski"])), "124")
        self.assertEqual(self.bul(kural("durum", "hicbiri", ["yeni"])), "23")
        # Listeden kalkmış seçenek hata vermez. Kayıt bulunmaz.
        self.assertEqual(self.bul(kural("durum", "biri", ["kalkmis"])), "")
        self.assertEqual(self.bul(kural("durum", "bos")), "3")
        self.assertEqual(self.bul(kural("ozel.vip", "esit", True)), "1")
        self.assertEqual(self.bul(kural("ozel.vip", "esit", False)), "2")
        self.assertEqual(self.bul(kural("ozel.vip", "bos")), "34")


class TestDonemSinirlari(unittest.TestCase):
    def test_ay_ve_hafta_sinirlari_yil_degisiminde_dogrudur(self):
        self.assertEqual(s.donem_araligi("gecen-ay", "2027-01-15"), ("2026-12-01", "2026-12-31"))
        self.assertEqual(s.donem_araligi("gelecek-ay", "2026-12-31"), ("2027-01-01", "2027-01-31"))
        self.assertEqual(s.donem_araligi("bu-ay", "2028-02-10"), ("2028-02-01", "2028-02-29"))
        # Hafta pazartesi başlar.
        self.assertEqual(s.donem_araligi("bu-hafta", "2027-01-03"), ("2026-12-28", "2027-01-03"))
        self.assertEqual(s.donem_araligi("gelecek-hafta", "2026-12-25"), ("2026-12-28", "2027-01-03"))


class TestBaglar(Yardimci):
    def test_ve_ile_veya(self):
        iki = (kural("durum", "biri", ["yeni"]), kural("tutar", "buyuk", 100))
        self.assertEqual(self.bul(*iki), "4")
        self.assertEqual(self.bul(*iki, bag="veya"), "14")

    def test_grup_kendi_bagiyla_calisir(self):
        grup = {"bag": "veya", "kurallar": [kural("ad", "bos"), kural("ad", "baslar", "ç")]}
        self.assertEqual(self.bul(kural("durum", "biri", ["yeni"]), grup), "14")
        self.assertEqual(self.bul(kural("tutar", "en-cok", 100), grup), "1")

    def test_bos_kosul_filtre_yok_demektir(self):
        for metin in (None, "", '{"bag":"ve","kurallar":[]}'):
            self.assertIsNone(s.kosul_oku(metin, ALANLAR))


class TestGecersizKosul(Yardimci):
    def test_bicim_bozuksa_reddedilir(self):
        for metin in ("{", "[]", "1", '"a"', {"bag": "ya", "kurallar": []}, {"bag": "ve"}, {"bag": "ve", "kurallar": {}}, {"bag": "ve", "kurallar": [1]}):
            self.assertEqual(self.hata(metin), "Filtre okunamadı. Filtreyi temizleyip yeniden kurun.", metin)
        derin = '{"bag":"ve","kurallar":' * 900
        self.assertTrue(self.hata(derin))
        self.assertTrue(self.hata("[" * 7000))

    def test_ikinci_kat_grup_ve_bos_grup_reddedilir(self):
        ic = {"bag": "ve", "kurallar": [kural("ad", "dolu")]}
        self.assertIn("okunamadı", self.hata({"bag": "ve", "kurallar": [{"bag": "ve", "kurallar": [ic]}]}))
        self.assertIn("okunamadı", self.hata({"bag": "ve", "kurallar": [{"bag": "ve", "kurallar": []}]}))

    def test_tanimayan_alan_islem_ve_deger_reddedilir(self):
        def tek(k):
            return self.hata({"bag": "ve", "kurallar": [k]})

        for alan in ("_sahip", "__class__", "parola", 5, None, ["ad"]):
            self.assertEqual(tek(kural(alan, "dolu")), "Filtredeki alan bu listede yok.")
        self.assertEqual(tek(kural("ad", "buyuk", 5)), "“Ad” alanı için bu koşul kullanılamaz.")
        self.assertEqual(tek(kural("ad", ["dolu"])), "“Ad” alanı için bu koşul kullanılamaz.")
        for bozuk in (
            kural("ad", "icerir"), kural("ad", "icerir", "  "), kural("ad", "icerir", 5), kural("ad", "icerir", "a" * 141),
            kural("tutar", "esit", "5"), kural("tutar", "esit", True), kural("tutar", "arasinda", [1]), kural("tutar", "arasinda", [2, 1]),
            kural("gun", "gunu", "2026-02-30"), kural("gun", "gunu", "25.12.2026"), kural("gun", "gunu", "20261225"), kural("gun", "donem", "bu-yil"),
            kural("gun", "son-gun", 0), kural("gun", "son-gun", 1.5), kural("gun", "son-gun", 3651), kural("gun", "arasinda", ["2026-12-25", "2026-12-24"]),
            kural("durum", "biri", []), kural("durum", "biri", "yeni"), kural("durum", "biri", [1]), kural("ozel.vip", "esit", "evet"),
        ):  # fmt: skip
            ad = ALANLAR[bozuk["alan"]]["ad"]
            self.assertEqual(tek(bozuk), f"“{ad}” alanının filtre değerini düzeltin.", bozuk)
        self.assertEqual(self.hata('{"bag":"ve","kurallar":[{"alan":"tutar","islem":"esit","deger":NaN}]}'), "“Tutar” alanının filtre değerini düzeltin.")
        self.assertTrue(self.hata('{"bag":"ve","kurallar":[{"alan":"tutar","islem":"esit","deger":1e999}]}'))

        # Yüzlerce haneli tam sayı kayan noktaya sığmaz. Yanıt yine 400 olur.
        self.assertTrue(self.hata('{"bag":"ve","kurallar":[{"alan":"tutar","islem":"esit","deger":' + "9" * 400 + "}]}"))

    def test_en_cok_yirmi_kosul_olur(self):
        kurallar = [kural("ad", "dolu")] * 10
        self.assertIsNotNone(s.kosul_oku(json.dumps({"bag": "ve", "kurallar": [*kurallar, {"bag": "ve", "kurallar": kurallar}]}), ALANLAR))
        cok = {"bag": "ve", "kurallar": [*kurallar, {"bag": "ve", "kurallar": [*kurallar, kural("ad", "dolu")]}]}
        self.assertEqual(self.hata(cok), "Bir filtrede en çok 20 koşul olabilir.")


class TestSiralama(unittest.TestCase):
    def sirala(self, metin) -> str:
        return "".join(x["kod"] for x in s.sirala(SATIRLAR, s.sirala_oku(metin, ALANLAR), ALANLAR))

    def test_turkce_alfabe_ve_bos_deger_sonda(self):
        self.assertEqual(self.sirala("ad"), "2134")
        self.assertEqual(self.sirala("-ad"), "3124")
        self.assertEqual(self.sirala("tutar"), "2143")
        self.assertEqual(self.sirala("-tutar"), "4123")
        self.assertEqual(self.sirala("gun"), "2143")

    def test_ad_sirasi_on_yuzle_aynidir(self):
        """Aynı liste ön yüzde `crmListeSuzgeci.test.ts` dosyasındadır."""
        sirali = ["3M", "42 Yapı", "Ali Veli", "Alican", "Çınar", "Hâlâ", "Halat", "Isı", "İnci", "Papatya", "Quark", "Rüya", "Şen", "Wolf", "Zorlu", "Яна"]
        self.assertEqual(sorted(reversed(sirali), key=tr_anahtar), sirali)

    def test_secim_secenek_sirasiyla_esitler_sonraki_sutunla_ayrilir(self):
        self.assertEqual(self.sirala("durum"), "1423")
        self.assertEqual(self.sirala("durum,-tutar"), "4123")
        self.assertEqual(self.sirala("-durum,tutar"), "2143")

    def test_gecersiz_siralama_reddedilir(self):
        self.assertEqual(s.sirala_oku(None, ALANLAR), [])
        self.assertEqual(s.sirala_oku("", ALANLAR), [])
        for metin in ("yok", "-", "ad,,tutar", "ad,ad", "ad,-ad", "ad,tutar,gun,durum", "_sahip"):
            with self.assertRaises(s.SuzgecGecersiz, msg=metin):
                s.sirala_oku(metin, ALANLAR)


if __name__ == "__main__":
    unittest.main()
