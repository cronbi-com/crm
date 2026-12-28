"""Kayıtlı görünümlerin testleri.

Kabul cümlesi: Kullanıcı kurduğu filtreyi adıyla saklar ve ertesi gün tek dokunuşla açar.
Yetkili rol görünümü ekibe açar. Görünüm projesinin dışına çıkmaz.
"""

import frappe

from sales_partner_core.crm import kayitli_gorunum
from sales_partner_core.crm.test_ayar_yalitimi import AyarYalitimTesti
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, OPERASYON, ORTAK, SAHIP

YOL = "crm/kayitli-gorunumler"
KOSUL = '{"bag":"ve","kurallar":[{"alan":"ad","islem":"icerir","deger":"Akın"}]}'
AYAR = {"adim": "arama", "ara": "akın", "kosul": KOSUL, "sirala": "-ad", "gorunum": "tablo", "sutunlar": ["ad", "telefon"]}


class TestKayitliGorunum(AyarYalitimTesti):
    def setUp(self):
        super().setUp()
        frappe.db.delete(kayitli_gorunum.TABLO)

    def kaydet(self, kullanici: str, ad: str, liste="aday", ayar=None, **ek) -> dict:
        yanit = self.ekle(kullanici, YOL, {"liste": liste, "ad": ad, "ayar": AYAR if ayar is None else ayar, **ek})
        return next(g for g in yanit["gorunumler"] if g["kod"] == yanit["kod"])

    def adlar(self, kullanici: str, liste="aday") -> list:
        return [g["ad"] for g in self.al(kullanici, YOL, {"liste": liste})["gorunumler"]]

    def degistir(self, kullanici: str, g: dict, **govde):
        return self.istek(kullanici, "PATCH", f"{YOL}/{g['kod']}", {"surum": g["surum"], **govde})

    def test_gorunum_bes_listede_saklanir_ve_ayari_aynen_doner(self):
        g = self.kaydet(ORTAK, "  Akın   adayları ")
        self.assertEqual([g["ad"], g["ayar"], g["ekip"], g["degistirebilir"]], ["Akın adayları", AYAR, False, True])
        for liste in ("firsat", "kisi", "kurum", "gorev"):
            self.kaydet(ORTAK, "Günlük", liste, {"ara": "akın"})
            self.assertEqual(self.adlar(ORTAK, liste), ["Günlük"])
        self.assertEqual([self.adlar(ORTAK), self.adlar(SAHIP)], [["Akın adayları"], []])

    def test_gorunum_yeniden_adlandirilir_guncellenir_ve_silinir(self):
        g = self.kaydet(ORTAK, "Bir")
        self.assertEqual(self.hata(self.degistir(ORTAK, {**g, "surum": "1"}, ad="İki"))[:2], [409, "surum-eski"])
        durum, yanit = self.degistir(ORTAK, g, ad="İki", ayar={"gorunum": "pano"})
        self.assertEqual([durum, yanit["gorunumler"][0]["ad"], yanit["gorunumler"][0]["ayar"]], [200, "İki", {"gorunum": "pano"}])
        self.assertEqual(self.degistir(SAHIP, yanit["gorunumler"][0], ad="Üç")[0], 404)
        self.assertEqual(self.istek(SAHIP, "DELETE", f"{YOL}/{g['kod']}")[0], 404)
        self.assertEqual(self.istek(ORTAK, "DELETE", f"{YOL}/{g['kod']}")[0], 200)
        self.assertEqual(self.adlar(ORTAK), [])

    def test_ekibe_yalniz_yetkili_rol_acar(self):
        for kullanici in (ORTAK, LIDER, MUHASEBE):
            self.assertEqual(self.istek(kullanici, "POST", YOL, {"liste": "aday", "ad": "Ekip", "ayar": {}, "ekip": True})[0], 403, kullanici)
            self.assertFalse(self.al(kullanici, YOL, {"liste": "aday"})["paylasabilir"])
        g = self.kaydet(SAHIP, "Ekip", ekip=True)
        self.assertEqual([self.adlar(k) for k in (ORTAK, LIDER, MUHASEBE, OPERASYON)], [["Ekip"]] * 4)
        gorulen = self.al(ORTAK, YOL, {"liste": "aday"})["gorunumler"][0]
        self.assertFalse(gorulen["degistirebilir"])
        self.assertEqual(self.degistir(ORTAK, g, ad="Yeni")[0], 403)
        self.assertEqual(self.istek(ORTAK, "DELETE", f"{YOL}/{g['kod']}")[0], 403)
        # Aynı ad ekipte varsa kişisel görünüm o adı alamaz.
        self.assertEqual(self.hata(self.istek(ORTAK, "POST", YOL, {"liste": "aday", "ad": "ekip", "ayar": {}}))[:2], [409, "ad-dolu"])
        durum, yanit = self.degistir(OPERASYON, g, ekip=False)
        self.assertEqual([durum, [x["ad"] for x in yanit["gorunumler"]]], [200, ["Ekip"]])
        self.assertEqual([self.adlar(ORTAK), self.adlar(SAHIP)], [[], []])

    def test_oteki_proje_gorunumu_gormez(self):
        g = self.kaydet(SAHIP, "Ekip", ekip=True)
        self.assertEqual([self.adlar(self.sahip2), self.adlar(self.ortak2)], [[], []])
        self.assertEqual(self.degistir(self.sahip2, g, ad="Yeni")[0], 404)
        self.assertEqual(self.istek(self.sahip2, "DELETE", f"{YOL}/{g['kod']}")[0], 404)

    def test_gecersiz_istek(self):
        for govde, kod in (
            ({"liste": "yok", "ad": "A", "ayar": {}}, "liste-gecersiz"),
            ({"liste": "aday", "ad": " ", "ayar": {}}, "ad-gecersiz"),
            ({"liste": "aday", "ad": "x" * 41, "ayar": {}}, "ad-gecersiz"),
            ({"liste": "aday", "ad": "A", "ayar": {"kosul": "{"}}, "suzgec-gecersiz"),
            ({"liste": "aday", "ad": "A", "ayar": {"sirala": "yok"}}, "suzgec-gecersiz"),
            ({"liste": "aday", "ad": "A", "ayar": {"sutunlar": ["<b>"]}}, "ayar-gecersiz"),
            ({"liste": "aday", "ad": "A", "ayar": {"gorunum": 5}}, "ayar-gecersiz"),
            ({"liste": "aday", "ad": "A", "ayar": {"ara": ["x"]}}, "ayar-gecersiz"),
            ({"liste": "aday", "ad": "A", "ayar": {}, "ekip": "evet"}, "alan-gecersiz"),
        ):
            durum, yanit = self.istek(ORTAK, "POST", YOL, govde)
            self.assertEqual([durum, yanit["kod"]], [400, kod], govde)
        self.assertEqual(self.istek("Guest", "GET", YOL, sorgu={"liste": "aday"})[0], 401)

    def test_gorunum_sayisi_sinirlidir(self):
        for no in range(kayitli_gorunum.GORUNUM_SINIRI):
            self.kaydet(ORTAK, f"Görünüm {no}", ayar={})
        self.assertEqual(self.hata(self.istek(ORTAK, "POST", YOL, {"liste": "aday", "ad": "Son", "ayar": {}}))[:2], [409, "gorunum-cok"])
