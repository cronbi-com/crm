"""Kişi eşitlemesinin testleri.

Kabul cümlesi: Kullanıcı Google ya da Microsoft rehberini bağlar. Sorumlu olduğu kişiler rehberinde görünür.
Bir yanda yapılan değişiklik öteki yana gider. Rehberdeki yeni kişi CRM'e yalnız kullanıcı seçince girer.

Testler dış servise istek göndermez. `requests.request` yerine bellekte duran küçük bir rehber yanıt verir.
"""

import json
from unittest.mock import patch
from urllib.parse import parse_qs, unquote, urlsplit

import frappe
import requests

from sales_partner_core.baglam import ApiHatasi
from sales_partner_core.crm import baglanti, baglanti_donusu, kayitlar, rehber, rehber_saglayici
from sales_partner_core.crm.test_baglanti import BaglantiTesti
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, ORTAK

GOOGLE, MICROSOFT = "google-kisiler", "microsoft-kisiler"


class Yanit:
    def __init__(self, veri, durum=200, basliklar=None):
        self.headers = basliklar or {}
        self.veri, self.status_code, self.ok = veri, durum, durum < 400
        self.content = b"x" if veri is not None else b""

    def json(self):
        return self.veri

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(f"{self.status_code}", response=self)


class SahteGoogle:
    """People API'nin testte kullanılan parçası."""

    def __init__(self):
        self.kisiler: dict[str, dict] = {}
        self.sira, self.istekler, self.hata = 0, [], None
        self.hesap, self.adresler = "ben@ornek.test", []
        # Google bu adı taşıyan kişiyi kabul etmez ve bütün parçayı geri çevirir.
        self.kabul_edilmeyen = None
        # Google'ın listesi geç güncellenir. Verilirse liste bu eski hâli gösterir.
        self.eski_liste = None

    def kisi(self, ad, telefon=None, eposta=None, **ek) -> str:
        self.sira += 1
        ilk, _, soyad = ad.rpartition(" ")
        kimlik = f"people/c{self.sira}"
        self.kisiler[kimlik] = {
            "resourceName": kimlik,
            "etag": f"e{self.sira}",
            "names": [{"givenName": ilk or soyad, "familyName": soyad if ilk else "", "displayName": ad}],
            "phoneNumbers": [{"value": telefon, "type": "mobile"}] if telefon else [],
            "emailAddresses": [{"value": eposta, "type": "work"}] if eposta else [],
            **ek,
        }
        return kimlik

    def telefon(self, kimlik):
        return [t["value"] for t in self.kisiler[kimlik].get("phoneNumbers") or []]

    def adlar(self) -> list[str]:
        return sorted(f"{k['names'][0]['givenName']} {k['names'][0]['familyName']}".strip() for k in self.kisiler.values())

    def bul(self, ad: str) -> str:
        return next(k for k, v in self.kisiler.items() if f"{v['names'][0]['givenName']} {v['names'][0]['familyName']}" == ad)

    def reddet(self, kisiler) -> bool:
        return any(self.kabul_edilmeyen in json.dumps(k, ensure_ascii=False) for k in kisiler) if self.kabul_edilmeyen else False

    def __call__(self, yontem, adres, headers=None, data=None, timeout=None):
        assert timeout and headers["Authorization"].startswith("Bearer ")
        self.adresler.append(adres)
        if adres == rehber_saglayici.GOOGLE_HESABI:
            return Yanit({"email": self.hesap} if self.hesap else {}, self.hata or 200)
        assert adres.startswith(rehber_saglayici.PEOPLE + "/"), adres
        yol, govde = adres[len(rehber_saglayici.PEOPLE) :], json.loads(data) if data else None
        self.istekler.append((yontem, yol.split("?")[0], govde))
        if self.hata:
            return Yanit({}, self.hata)
        if yol.startswith("/people/me/connections"):
            liste = self.eski_liste or [frappe.parse_json(json.dumps(k)) for k in self.kisiler.values()]
            sayfa = int((parse_qs(urlsplit(adres).query).get("pageToken") or ["0"])[0])
            sonraki = {"nextPageToken": str(sayfa + 1)} if (sayfa + 1) * 10 < len(liste) else {}
            return Yanit({"connections": liste[sayfa * 10 : sayfa * 10 + 10], **sonraki})
        if yol.startswith("/people:batchGet"):
            istenen = parse_qs(urlsplit(adres).query)["resourceNames"]
            return Yanit({"responses": [{"person": frappe.parse_json(json.dumps(self.kisiler[k]))} if k in self.kisiler else {} for k in istenen]})
        if yol.endswith(":batchCreateContacts"):
            assert len(govde["contacts"]) <= 200
            if self.reddet(govde["contacts"]):
                return Yanit({}, 400)
            acilan = []
            for c in govde["contacts"]:
                self.sira += 1
                kimlik = f"people/c{self.sira}"
                self.kisiler[kimlik] = {"resourceName": kimlik, "etag": "yeni", **c["contactPerson"]}
                acilan.append({"person": self.kisiler[kimlik]})
            return Yanit({"createdPeople": acilan})
        if yol.endswith(":batchUpdateContacts"):
            if self.reddet(govde["contacts"].values()) or any(y["etag"] != self.kisiler[k]["etag"] for k, y in govde["contacts"].items()):
                return Yanit({}, 400)
            for kimlik, yeni in govde["contacts"].items():
                yeni.pop("etag"), yeni.pop("metadata")
                assert sorted(yeni) == sorted(govde["updateMask"].split(",")), "Maskede olmayan alan silinmez, eksik alan boşalır."
                self.kisiler[kimlik] |= {**yeni, "etag": self.kisiler[kimlik]["etag"] + "+"}
            return Yanit({"updateResult": {k: {"person": self.kisiler[k]} for k in govde["contacts"]}})
        if yol.endswith(":batchDeleteContacts"):
            for kimlik in govde["resourceNames"]:
                self.kisiler.pop(kimlik)
            return Yanit({})
        raise AssertionError(yol)


class SahteMicrosoft:
    """Graph kişilerinin testte kullanılan parçası."""

    def __init__(self):
        self.kisiler: dict[str, dict] = {}
        self.sira, self.kalan_hata, self.hata_kodu = 0, 0, 429
        self.hesap, self.isaretler, self.yanit_kaybolur = "ben@ornek.test", {}, False

    def kisi(self, **alanlar) -> str:
        self.sira += 1
        kimlik = f"AAA={self.sira}"
        self.kisiler[kimlik] = {"id": kimlik, "emailAddresses": [], "businessPhones": [], "homePhones": [], "mobilePhone": None, **alanlar}
        return kimlik

    def __call__(self, yontem, adres, headers=None, data=None, timeout=None):
        assert adres.startswith(baglanti.GRAPH + "/"), adres
        if adres.startswith(f"{baglanti.GRAPH}/me?"):
            return Yanit({"mail": None, "userPrincipalName": self.hesap})
        if yontem == "GET":
            atla = int((parse_qs(urlsplit(adres).query).get("$skip") or ["0"])[0])
            liste = list(self.kisiler.values())
            ek = {"@odata.nextLink": f"{baglanti.GRAPH}/me/contacts?$skip={atla + 10}"} if atla + 10 < len(liste) else {}
            return Yanit({"value": [dict(k) for k in liste[atla : atla + 10]], **ek})
        istekler = json.loads(data)["requests"]
        assert len(istekler) <= 20
        yanit = Yanit({"responses": [{"id": i["id"], **self.tek(i)} for i in reversed(istekler)]})
        if self.yanit_kaybolur and istekler[0]["method"] == "POST":
            self.yanit_kaybolur = False
            raise requests.Timeout
        return yanit

    def tek(self, i) -> dict:
        if self.kalan_hata:
            self.kalan_hata -= 1
            return {"status": self.hata_kodu, "headers": {"Retry-After": "7"}, "body": {"error": {}}}
        if i["method"] == "GET":
            suzgec = parse_qs(urlsplit(i["url"]).query)["$filter"][0]
            bulunan = [self.kisiler[k] for k, (ad, kod) in self.isaretler.items() if k in self.kisiler and f"'{ad}'" in suzgec and f"'{kod}'" in suzgec]
            return {"status": 200, "body": {"value": bulunan}}
        kimlik = unquote(i["url"].removeprefix("/me/contacts").strip("/"))
        if i["method"] == "POST":
            isaret = i["body"].pop("singleValueExtendedProperties")[0]
            kimlik = self.kisi(**i["body"])
            self.isaretler[kimlik] = (isaret["id"], isaret["value"])
            return {"status": 201, "body": self.kisiler[kimlik]}
        if i["method"] == "DELETE":
            self.kisiler.pop(kimlik)
            return {"status": 204}
        self.kisiler[kimlik] |= i["body"]
        return {"status": 200, "body": self.kisiler[kimlik]}


class RehberTesti(BaglantiTesti):
    TUR, SAHTE = GOOGLE, SahteGoogle

    def setUp(self):
        super().setUp()
        self.uzak = self.SAHTE()
        self.an = frappe.utils.get_datetime("2026-11-18 09:30:00")
        self.beklenen: list[int] = []
        yamalar = [
            patch.object(rehber_saglayici.time, "sleep", self.beklenen.append),
            patch.object(rehber_saglayici.requests, "request", side_effect=lambda *a, **k: self.uzak(*a, **k)),
            # Testin yazdıkları test bitince geri alınır.
            patch.object(rehber, "_kesinlestir", lambda: None),
            patch.object(rehber, "simdi", lambda: self.an),
        ]
        for y in yamalar:
            y.start()
            self.addCleanup(y.stop)

    def bagla(self, kullanici=ORTAK):
        if self.TUR not in self.uygulamalar:
            self.uygulama_kur(self.TUR)
        self.izin_ver(self.TUR, kullanici)

    def esitle(self, kullanici=ORTAK, dakika=15):
        """Araya zaman koyar ve eşitler. Google yeni yazılan bilgiyi geç gösterebilir."""
        self.an += frappe.utils.datetime.timedelta(minutes=dakika)
        with patch.object(frappe.db, "commit", lambda: None):
            baglanti.baglantiyi_esitle(self.TUR, kullanici)
        self.ol(ORTAK)

    def kisilerim(self, kullanici=ORTAK) -> dict[str, dict]:
        self.ol(kullanici)
        d = rehber.Depo(self.b)
        self.ol(ORTAK)
        return {k["ad"]: k for k in d.kisiler if k["_sahip"] == kullanici}

    def ilk_kisi(self) -> dict:
        return next(k for k in self.kisilerim().values() if k["telefon"] and k["eposta"])

    def crm_degistir(self, k: dict, **alanlar):
        self.ol(ORTAK)
        guncel = next(x for x in self.kisilerim().values() if x["kod"] == k["kod"])
        govde = {a: guncel[a] for a in ("ad", "unvan", "telefon", "eposta") if guncel[a]} | alanlar
        return kayitlar.kisi_guncelle(self.b, k["kod"], {"surum": guncel["surum"], "alanlar": govde})

    def es(self, kod: str, kullanici=ORTAK):
        return frappe.db.get_value("SP Rehber Kaydi", {"kisi_kodu": kod, "kullanici": kullanici}, "*", as_dict=True)


class TestGoogleRehberi(RehberTesti):
    def test_baglanmayan_kullanicida_istek_gitmez(self):
        self.uygulama_kur(GOOGLE)
        self.esitle()
        self.assertEqual(self.uzak.istekler, [])

    def test_sorumlu_oldugum_kisiler_rehbere_yazilir_baskasininki_yazilmaz(self):
        self.bagla()
        self.esitle()
        self.assertEqual(self.uzak.adlar(), sorted(self.kisilerim()))
        self.assertEqual(self.durum(GOOGLE)["durum"], "bagli")
        self.assertTrue(self.durum(GOOGLE)["son_esitleme"])
        k = self.ilk_kisi()
        kisi = self.uzak.kisiler[self.es(k["kod"]).dis_kimlik]
        self.assertEqual([self.uzak.telefon(kisi["resourceName"]), kisi["emailAddresses"][0]["value"]], [[k["telefon"]], k["eposta"]])

    def test_ikinci_esitleme_hicbir_sey_yazmaz(self):
        self.bagla()
        self.esitle()
        self.uzak.istekler.clear()
        self.esitle()
        self.assertEqual({yontem for yontem, _, _ in self.uzak.istekler}, {"GET"})

    def test_rehberdeki_degisiklik_crm_kisisine_yazilir_ve_denetime_girer(self):
        self.bagla()
        self.esitle()
        k = self.ilk_kisi()
        uzak = self.uzak.kisiler[self.es(k["kod"]).dis_kimlik]
        uzak["phoneNumbers"][0]["value"] = "+90 (555) 000-11-22"
        uzak["names"] = [{"givenName": "Yeni", "familyName": "Soyadı"}]
        self.esitle()
        yeni = next(x for x in self.kisilerim().values() if x["kod"] == k["kod"])
        self.assertEqual([yeni["ad"], yeni["telefon"], yeni["eposta"]], ["Yeni Soyadı", "+90 (555) 000-11-22", k["eposta"]])
        self.uzak.istekler.clear()
        self.esitle()
        self.assertEqual({y for y, _, _ in self.uzak.istekler}, {"GET"}, "Değişiklik geri yazılmamalı.")

    def test_crm_degisikligi_rehbere_yazilir_oteki_numaralar_kalir(self):
        self.bagla()
        self.esitle()
        k = self.ilk_kisi()
        kimlik = self.es(k["kod"]).dis_kimlik
        self.uzak.kisiler[kimlik]["phoneNumbers"].append({"value": "+90 212 000 00 00", "type": "home"})
        self.crm_degistir(k, telefon="+90 555 000 33 44", unvan="Müdür")
        self.esitle()
        self.assertEqual(self.uzak.telefon(kimlik), ["+90 555 000 33 44", "+90 212 000 00 00"])
        self.assertEqual(self.uzak.kisiler[kimlik]["organizations"][0]["title"], "Müdür")

    def test_iki_yerde_degisen_bilgide_crm_kalir_farkli_bilgiler_birlesir(self):
        self.bagla()
        self.esitle()
        k = self.ilk_kisi()
        kimlik = self.es(k["kod"]).dis_kimlik
        self.uzak.kisiler[kimlik]["phoneNumbers"][0]["value"] = "+90 555 000 00 01"
        self.uzak.kisiler[kimlik]["emailAddresses"][0]["value"] = "yeni@ornek.test"
        self.crm_degistir(k, telefon="+90 555 000 00 02")
        self.esitle()
        yeni = next(x for x in self.kisilerim().values() if x["kod"] == k["kod"])
        self.assertEqual([yeni["telefon"], yeni["eposta"]], ["+90 555 000 00 02", "yeni@ornek.test"])
        self.assertEqual(self.uzak.telefon(kimlik), ["+90 555 000 00 02"])
        self.assertEqual(self.uzak.kisiler[kimlik]["emailAddresses"][0]["value"], "yeni@ornek.test")

    def test_yeni_yazilan_kayitta_googlein_eski_listesi_crmi_geri_almaz(self):
        self.bagla()
        self.esitle()
        k = self.ilk_kisi()
        kimlik = self.es(k["kod"]).dis_kimlik
        self.crm_degistir(k, telefon="+90 555 000 33 44")
        self.esitle()
        self.uzak.kisiler[kimlik]["phoneNumbers"][0]["value"] = k["telefon"]  # Google'ın geciken listesi
        self.esitle(dakika=1)
        self.assertEqual(next(x for x in self.kisilerim().values() if x["kod"] == k["kod"])["telefon"], "+90 555 000 33 44")
        # Gerçek değişiklik bekleme süresinden sonra gelir.
        self.uzak.kisiler[kimlik]["phoneNumbers"][0]["value"] = "+90 555 000 55 66"
        self.esitle(dakika=1)
        self.esitle()
        self.assertEqual(next(x for x in self.kisilerim().values() if x["kod"] == k["kod"])["telefon"], "+90 555 000 55 66")

    def test_rehberde_bosaltilan_ve_gecersiz_bilgi_crmi_bozmaz(self):
        self.bagla()
        self.esitle()
        k = self.ilk_kisi()
        uzak = self.uzak.kisiler[self.es(k["kod"]).dis_kimlik]
        uzak["emailAddresses"] = []
        uzak["phoneNumbers"][0]["value"] = "dahili 12"
        self.esitle()
        yeni = next(x for x in self.kisilerim().values() if x["kod"] == k["kod"])
        self.assertEqual([yeni["telefon"], yeni["eposta"]], [k["telefon"], k["eposta"]])

    def test_rehberde_silinen_kisi_crmde_kalir_ve_geri_yazilmaz(self):
        self.bagla()
        self.esitle()
        k = self.ilk_kisi()
        kimlik = self.es(k["kod"]).dis_kimlik
        self.uzak.kisiler.pop(kimlik)
        self.esitle()
        self.esitle()
        self.assertIn(k["ad"], self.kisilerim())
        self.assertNotIn(k["ad"], self.uzak.adlar())

    def test_rehberde_bulunan_kisi_ikinci_kez_acilmaz_bos_bilgiler_dolar(self):
        k = self.ilk_kisi()
        benzer = f"{k['ad'].split()[0]} Rehberdeki"
        kimlik = self.uzak.kisi(benzer, telefon="0" + "".join(c for c in k["telefon"] if c.isdigit())[-10:])
        self.bagla()
        self.esitle()
        self.assertEqual(self.es(k["kod"]).dis_kimlik, kimlik)
        self.assertEqual(self.uzak.kisiler[kimlik]["emailAddresses"][0]["value"], k["eposta"])
        self.assertIn(benzer, self.uzak.adlar(), "Farklı ad iki yanda da olduğu gibi kalır.")
        self.assertIn(k["ad"], self.kisilerim())
        self.assertEqual(self.es(k["kod"]).biz_actik, 0)

    def test_ayni_santral_numarasini_tasiyan_iki_kisi_tek_kisi_sayilmaz(self):
        k = self.ilk_kisi()
        for ad in ("Başka Biri", "Öteki Kişi"):
            self.uzak.kisi(ad, telefon=k["telefon"])
        self.bagla()
        self.esitle()
        self.assertIn(k["ad"], self.uzak.adlar())

    def test_numarasi_ayni_adi_baska_olan_kisiler_karismaz(self):
        """Santral numarasını taşıyan iki çalışan. Birinin e-postası ötekinin kaydına yazılmamalıdır."""
        k = self.ilk_kisi()
        self.crm_degistir(k, eposta="")
        kimlik = self.uzak.kisi("Bambaşka Çalışan", telefon=k["telefon"], eposta="calisan@ornek.test")
        self.bagla()
        self.esitle()
        self.assertIsNone(next(x for x in self.kisilerim().values() if x["kod"] == k["kod"])["eposta"])
        self.assertIn(k["ad"], self.uzak.adlar())
        self.assertNotIn("organizations", self.uzak.kisiler[kimlik])

    def test_google_tek_kisiyi_kabul_etmezse_otekiler_yazilir(self):
        self.bagla()
        self.uzak.kabul_edilmeyen = self.ilk_kisi()["telefon"]
        self.esitle()
        self.assertEqual(len(self.uzak.kisiler), len(self.kisilerim()) - 1)
        self.assertTrue(frappe.db.exists("Error Log", {"method": "Rehber bazı kişileri kabul etmedi"}))
        # Değişiklikte de aynı kural geçerlidir. Başka temsilciye geçen kişi yine silinir.
        kodlar = [k for k in self.kisilerim().values() if self.es(k["kod"])][:3]
        self.uzak.kabul_edilmeyen = "Kabul Edilmeyen"
        self.crm_degistir(kodlar[0], unvan="Kabul Edilmeyen")
        self.crm_degistir(kodlar[1], unvan="Müdür")
        frappe.db.set_value("Contact", kodlar[2]["_ad"], "sp_sahip", LIDER)
        kimlik = self.es(kodlar[1]["kod"]).dis_kimlik
        self.esitle()
        self.assertEqual(self.uzak.kisiler[kimlik]["organizations"][0]["title"], "Müdür")
        self.assertNotIn(kodlar[2]["ad"], self.uzak.adlar())

    def test_yalniz_degisen_alan_gider_ve_herkese_acik_profil_okunmaz(self):
        self.bagla()
        self.esitle()
        k = self.ilk_kisi()
        self.uzak.istekler.clear()
        self.crm_degistir(k, telefon="+90 555 000 33 44")
        self.esitle()
        govde = next(g for _, yol, g in self.uzak.istekler if yol.endswith("batchUpdateContacts"))
        self.assertEqual(govde["updateMask"], "phoneNumbers")
        okuma = [a for a in self.uzak.adresler if "/connections" in a or "batchGet" in a]
        self.assertTrue(okuma and all("sources=READ_SOURCE_TYPE_CONTACT" in a for a in okuma))

    def test_arka_arkaya_iki_degisiklik_googlein_eski_listesiyle_de_yazilir(self):
        self.bagla()
        self.esitle()
        k = self.ilk_kisi()
        kimlik = self.es(k["kod"]).dis_kimlik
        self.uzak.eski_liste = [frappe.parse_json(json.dumps(x)) for x in self.uzak.kisiler.values()][:10]
        self.crm_degistir(k, telefon="+90 555 000 33 44")
        self.esitle(dakika=1)
        self.crm_degistir(k, unvan="Müdür")
        self.esitle(dakika=1)
        self.assertEqual([self.uzak.telefon(kimlik), self.uzak.kisiler[kimlik]["organizations"][0]["title"]], [["+90 555 000 33 44"], "Müdür"])

    def test_cok_istek_yanitinda_is_bekler_uzun_beklemede_durur(self):
        self.bagla()
        asil, sayac = self.uzak, []

        def dolu(yontem, adres, **k):
            if "/connections" in adres and len(sayac) < 2:
                sayac.append(1)
                return Yanit({}, 429, {"Retry-After": "3"})
            return asil(yontem, adres, **k)

        self.uzak = dolu
        self.esitle()
        self.assertEqual([self.beklenen, asil.adlar()], [[3, 3], sorted(self.kisilerim())])
        son = self.durum(GOOGLE)["son_esitleme"]
        self.uzak = lambda *a, **k: Yanit({}, 429, {"Retry-After": "600"})
        self.esitle()
        self.assertEqual([self.beklenen, self.durum(GOOGLE)["son_esitleme"]], [[3, 3], son], "Bitmeyen eşitleme bitmiş görünmez.")

    def test_crm_gecici_hata_verirse_rehberdeki_degisiklik_kaybolmaz(self):
        self.bagla()
        self.esitle()
        k = self.ilk_kisi()
        self.uzak.kisiler[self.es(k["kod"]).dis_kimlik]["phoneNumbers"][0]["value"] = "+90 555 000 55 66"
        with patch.object(kayitlar, "kisi_bilgilerini_yaz", side_effect=frappe.QueryTimeoutError):
            self.esitle()
        self.esitle()
        self.assertEqual(next(x for x in self.kisilerim().values() if x["kod"] == k["kod"])["telefon"], "+90 555 000 55 66")

    def test_googleda_birlestirilen_kisi_esini_korur(self):
        self.bagla()
        self.esitle()
        k = self.ilk_kisi()
        eski = self.uzak.kisiler.pop(self.es(k["kod"]).dis_kimlik)
        self.uzak.kisiler["people/birlesik"] = {**eski, "resourceName": "people/birlesik"}
        self.esitle()
        es = self.es(k["kod"])
        self.assertEqual([es.dis_kimlik, es.birakildi], ["people/birlesik", 0])

    def test_profili_olmayan_crm_kullanicisinin_rehberi_de_esitlenir(self):
        self.bagla()
        with patch.object(rehber, "crm_baglami", side_effect=ApiHatasi(403, "profil-yok", "x")):
            self.esitle()
        self.assertEqual([self.uzak.kisiler, self.durum(GOOGLE)["son_esitleme"]], [{}, None], "Yapılmayan eşitleme bitmiş görünmez.")
        from sales_partner_core.crm import yetki

        with (
            patch.object(yetki, "baglam_al", side_effect=ApiHatasi(403, "profil-yok", "x")),
            patch.object(yetki.frappe, "get_roles", return_value=["Sales User"]),
            patch.object(yetki, "varsayilan_proje", return_value=self.b.proje),
        ):
            self.esitle()
        self.assertTrue(self.durum(GOOGLE)["son_esitleme"])

    def test_baska_temsilciye_gecen_kisi_eski_temsilcinin_rehberinden_silinir(self):
        self.bagla()
        self.esitle()
        k = self.ilk_kisi()
        benim = self.uzak.kisi("Aile Üyesi", telefon="+90 555 999 88 77")
        frappe.db.set_value("Contact", k["_ad"], "sp_sahip", LIDER)
        self.esitle()
        self.assertNotIn(k["ad"], self.uzak.adlar())
        self.assertIn(benim, self.uzak.kisiler)
        self.assertIsNone(self.es(k["kod"]))

    def test_kullanicinin_kendi_kaydi_crmden_silinen_kisiyle_silinmez(self):
        k = self.ilk_kisi()
        kimlik = self.uzak.kisi(k["ad"], telefon=k["telefon"])
        self.bagla()
        self.esitle()
        frappe.db.set_value("Contact", k["_ad"], "sp_sahip", LIDER)
        self.esitle()
        self.assertIn(kimlik, self.uzak.kisiler)

    def test_yarida_kalan_isten_sonra_kisi_iki_kez_acilmaz(self):
        self.bagla()
        self.esitle()
        frappe.db.delete("SP Rehber Kaydi", {"kullanici": ORTAK})
        once = len(self.uzak.kisiler)
        self.esitle()
        self.assertEqual(len(self.uzak.kisiler), once)
        self.assertEqual(self.es(self.ilk_kisi()["kod"]).biz_actik, 1)

    def test_baska_hesap_baglaninca_eski_esler_kullanilmaz(self):
        self.bagla()
        self.esitle()
        baglanti._durumu_yaz(GOOGLE, ORTAK, {baglanti.ADRES_ALANI: "oteki@ornek.test"})
        self.uzak = SahteGoogle()
        self.esitle()
        self.assertEqual(self.uzak.adlar(), sorted(self.kisilerim()))

    def test_yeniden_baglanan_hesap_eski_esleri_birakmaz(self):
        """Yeni izin başka hesaba ait olabilir. Adres sağlayıcıdan okunmadan eşitleme başlamaz."""
        self.bagla()
        self.esitle()
        eski = self.uzak
        self.uzak = SahteGoogle()
        self.uzak.hesap = "oteki@ornek.test"
        self.bagla()
        self.assertEqual(self.durum(GOOGLE)["adres"], "oteki@ornek.test")
        self.esitle()
        self.assertEqual(self.uzak.adlar(), sorted(self.kisilerim()))
        self.assertEqual(frappe.db.count("SP Rehber Kaydi", {"kullanici": ORTAK, "birakildi": 1}), 0)
        self.uzak = eski
        self.bagla()
        self.esitle()
        self.assertEqual(self.uzak.adlar(), sorted(self.kisilerim()), "İlk hesaba dönünce kişiler ikinci kez açılmaz.")

    def test_hesabin_adresi_okunamazsa_eslesme_yapilmaz(self):
        self.uzak.hesap = None
        self.bagla()
        self.esitle()
        self.assertEqual([self.uzak.kisiler, self.durum(GOOGLE)["son_esitleme"]], [{}, None])
        self.uzak.hesap = "ben@ornek.test"
        self.esitle()
        self.assertEqual([self.uzak.adlar(), self.durum(GOOGLE)["adres"]], [sorted(self.kisilerim()), "ben@ornek.test"])

    def test_google_izni_geri_cevirirse_baglanti_hata_durumuna_gecer(self):
        self.bagla()
        self.uzak.hata = 401
        self.esitle()
        self.assertEqual(self.durum(GOOGLE)["durum"], "hata")

    def test_okuma_hatasinda_kisi_silinmis_sayilmaz(self):
        self.bagla()
        self.esitle()
        self.uzak.hata = 503
        self.esitle()
        self.uzak.hata = None
        self.assertEqual(frappe.db.count("SP Rehber Kaydi", {"kullanici": ORTAK, "birakildi": 1}), 0)
        self.assertEqual(self.durum(GOOGLE)["durum"], "bagli")

    def test_hesabi_kapatilan_kullanicinin_rehberine_yazilmaz(self):
        self.bagla()
        frappe.db.set_value("User", ORTAK, "enabled", 0)
        with patch.object(frappe.db, "commit", lambda: None):
            baglanti.baglantiyi_esitle(GOOGLE, ORTAK)
        self.assertEqual(self.uzak.istekler, [])

    def test_kayit_yazamayan_rolde_rehber_crmi_degistirmez(self):
        k = self.ilk_kisi()
        frappe.db.set_value("Contact", k["_ad"], "sp_sahip", MUHASEBE)
        self.bagla(MUHASEBE)
        self.esitle(MUHASEBE)
        self.uzak.kisiler[self.es(k["kod"], MUHASEBE).dis_kimlik]["phoneNumbers"][0]["value"] = "+90 555 000 00 09"
        self.esitle(MUHASEBE)
        self.assertEqual(self.kisilerim(MUHASEBE)[k["ad"]]["telefon"], k["telefon"])


class TestRehberIstegi(RehberTesti):
    """CRM'de kişi değişince eşitleme bir kez istenir."""

    def setUp(self):
        super().setUp()
        self.istenen = []
        yama = patch.object(rehber, "siraya_koy", side_effect=lambda *a: self.istenen.append(a))
        yama.start()
        self.addCleanup(yama.stop)
        self.sonra = []
        geri = patch.object(frappe.db, "after_commit", frappe._dict(add=self.sonra.append))
        geri.start()
        self.addCleanup(geri.stop)

    def kesinles(self):
        while self.sonra:
            self.sonra.pop(0)()

    def test_ayni_istekteki_degisiklikler_tek_is_ister(self):
        self.bagla()
        self.kesinles()
        self.istenen.clear()
        for telefon in ("+90 555 000 00 03", "+90 555 000 00 04"):
            self.crm_degistir(self.ilk_kisi(), telefon=telefon)
        self.assertEqual(self.istenen, [], "İş kayıt kesinleşmeden istenmez.")
        self.kesinles()
        self.assertEqual(self.istenen, [(GOOGLE, ORTAK)])
        self.crm_degistir(self.ilk_kisi(), telefon="+90 555 000 00 05")
        self.kesinles()
        self.assertEqual(len(self.istenen), 2, "Sonraki kayıt yeniden iş ister.")

    def test_baglantisi_olmayan_kullanicida_is_istenmez(self):
        self.crm_degistir(self.ilk_kisi(), telefon="+90 555 000 00 03")
        self.kesinles()
        self.assertEqual(self.istenen, [])

    def test_sorumlu_degisince_iki_temsilcinin_rehberi_de_istenir(self):
        self.bagla()
        self.bagla(LIDER)
        self.kesinles()
        self.istenen.clear()
        frappe.set_user("Administrator")
        belge = frappe.get_doc("Contact", self.ilk_kisi()["_ad"])
        belge.sp_sahip = LIDER
        belge.save()
        self.kesinles()
        self.assertEqual(sorted(self.istenen), sorted([(GOOGLE, LIDER), (GOOGLE, ORTAK)]))


class TestTekIs(RehberTesti):
    def test_ayni_rehberde_ikinci_is_calismaz_istek_kaybolmaz(self):
        self.bagla()
        sayi = []

        def yavas(tur, kullanici):
            sayi.append(1)
            if len(sayi) == 1:
                # İlk iş sürerken yeni istek gelir. İkinci iş hemen çıkar, ilk iş bir kez daha eşitler.
                self.assertFalse(rehber.esitle(tur, kullanici))
            return True

        with patch.object(rehber, "_rehberi_esitle", side_effect=yavas):
            self.assertTrue(rehber.esitle(GOOGLE, ORTAK))
        self.assertEqual(len(sayi), 2)

    def test_bekleyen_istek_varken_yeni_is_siraya_girmez(self):
        frappe.cache.delete(rehber._anahtar(GOOGLE, ORTAK, "istek"))
        with patch.object(rehber.frappe, "enqueue") as sira:
            rehber.siraya_koy(GOOGLE, ORTAK)
            rehber.siraya_koy(GOOGLE, ORTAK)
        frappe.cache.delete(rehber._anahtar(GOOGLE, ORTAK, "istek"))
        self.assertEqual(sira.call_count, 1)


class TestRehberdenAlma(RehberTesti):
    def test_yalniz_crmde_olmayan_kisiler_listelenir_ve_secilen_eklenir(self):
        k = self.ilk_kisi()
        self.uzak.kisi("Zaten Var", telefon=k["telefon"])
        self.uzak.kisi("İletişimi Yok")
        yeni = self.uzak.kisi("Çiğdem Yeni", telefon="0555\u00a0777 66 55", eposta="cigdem@ornek.test")
        self.uzak.kisi("Aile Üyesi", telefon="+90 555 999 88 77")
        self.bagla()
        liste = rehber.yeni_kisiler(self.b, GOOGLE)
        self.assertEqual([x["ad"] for x in liste["kisiler"]], ["Aile Üyesi", "Çiğdem Yeni"])
        self.assertEqual(liste["cumle"], "Rehberinizde CRM'de olmayan 2 kişi var.")
        sonuc = rehber.kisileri_al(self.b, GOOGLE, {"kimlikler": [yeni, "people/bilinmeyen"]})
        self.assertEqual(sonuc, {"eklenen": 1, "atlanan": [], "cumle": "1 kişi CRM'e eklendi."})
        kisi = self.kisilerim()["Çiğdem Yeni"]
        self.assertEqual([kisi["telefon"], kisi["eposta"]], ["0555 777 66 55", "cigdem@ornek.test"])
        self.assertNotIn("Aile Üyesi", self.kisilerim())
        # Eklenen kişi rehberde ikinci kez açılmaz.
        self.esitle()
        self.assertEqual(self.uzak.adlar().count("Çiğdem Yeni"), 1)

    def test_gecersiz_ve_tekrar_eden_kisi_nedeniyle_atlanir(self):
        kotu = self.uzak.kisi("Hatalı Adres", telefon="+90 555 111 00 00", eposta="adres-degil")
        bir = self.uzak.kisi("Aynı Numara", telefon="+90 555 222 00 00")
        iki = self.uzak.kisi("Aynı Numara İki", telefon="0555 222 00 00")
        self.bagla()
        sonuc = rehber.kisileri_al(self.b, GOOGLE, {"kimlikler": [kotu, bir, iki]})
        self.assertEqual([sonuc["eklenen"], [a["ad"] for a in sonuc["atlanan"]]], [1, ["Hatalı Adres", "Aynı Numara İki"]])

    def test_izinler_ve_hatali_istek(self):
        self.uygulama_kur(GOOGLE)
        with self.assertRaises(ApiHatasi) as h:
            rehber.yeni_kisiler(self.b, GOOGLE)
        self.assertEqual([h.exception.durum, h.exception.kod], [409, "baglanti-yok"])
        self.bagla()
        for govde in (None, {}, {"kimlikler": []}, {"kimlikler": "x"}, {"kimlikler": [1]}, {"kimlikler": ["x"] * 201}):
            with self.assertRaises(ApiHatasi) as h:
                rehber.kisileri_al(self.b, GOOGLE, govde)
            self.assertEqual(h.exception.durum, 400)
        with self.assertRaises(ApiHatasi) as h:
            rehber.kisileri_al(self.baglam(MUHASEBE), GOOGLE, {"kimlikler": ["x"]})
        self.assertEqual(h.exception.durum, 403)
        self.ol(ORTAK)
        with self.assertRaises(ApiHatasi) as h:
            rehber.yeni_kisiler(self.b, "gmail")
        self.assertEqual(h.exception.durum, 404)
        self.uzak.hata = 503
        with self.assertRaises(ApiHatasi) as h:
            rehber.yeni_kisiler(self.b, GOOGLE)
        self.assertEqual([h.exception.durum, h.exception.kod], [502, "rehber-okunamadi"])


class TestMicrosoftRehberi(RehberTesti):
    TUR, SAHTE = MICROSOFT, SahteMicrosoft

    def test_kisiler_yazilir_degisir_ve_silinir(self):
        self.bagla()
        self.esitle()
        self.assertEqual(sorted(k["displayName"] for k in self.uzak.kisiler.values()), sorted(self.kisilerim()))
        k = self.ilk_kisi()
        kimlik = self.es(k["kod"]).dis_kimlik
        self.uzak.kisiler[kimlik]["mobilePhone"] = "+90 555 000 11 22"
        self.esitle()
        self.assertEqual(next(x for x in self.kisilerim().values() if x["kod"] == k["kod"])["telefon"], "+90 555 000 11 22")
        self.crm_degistir(k, unvan="Müdür", eposta="yeni@ornek.test")
        self.esitle()
        uzak = self.uzak.kisiler[kimlik]
        self.assertEqual([uzak["jobTitle"], uzak["emailAddresses"][0]["address"], uzak["mobilePhone"]], ["Müdür", "yeni@ornek.test", "+90 555 000 11 22"])
        frappe.db.set_value("Contact", k["_ad"], "sp_sahip", LIDER)
        self.esitle()
        self.assertNotIn(kimlik, self.uzak.kisiler)

    def test_is_telefonu_kendi_alaninda_degisir(self):
        k = self.ilk_kisi()
        ilk, _, soyad = k["ad"].rpartition(" ")
        kimlik = self.uzak.kisi(givenName=ilk, surname=soyad, businessPhones=[k["telefon"], "+90 212 000 00 00"])
        self.bagla()
        self.esitle()
        self.crm_degistir(k, telefon="+90 555 000 33 44")
        self.esitle()
        self.assertEqual(self.uzak.kisiler[kimlik]["businessPhones"], ["+90 555 000 33 44", "+90 212 000 00 00"])
        self.assertIsNone(self.uzak.kisiler[kimlik]["mobilePhone"])

    def test_cok_istek_yaniti_alan_kisi_ayni_iste_yeniden_denenir(self):
        self.bagla()
        self.uzak.kalan_hata = 1
        self.esitle()
        self.assertEqual([len(self.uzak.kisiler), self.beklenen], [len(self.kisilerim()), [7]])
        self.assertTrue(self.durum(MICROSOFT)["son_esitleme"])

    def test_yaniti_kaybolan_kisiler_ikinci_kez_acilmaz_ve_kopyasi_silinebilir(self):
        self.bagla()
        self.uzak.yanit_kaybolur = True
        self.esitle()
        self.assertIsNone(self.durum(MICROSOFT)["son_esitleme"])
        acilan = len(self.uzak.kisiler)
        self.assertTrue(acilan)
        self.esitle()
        self.assertEqual(sorted(k["displayName"] for k in self.uzak.kisiler.values()), sorted(self.kisilerim()))
        self.assertEqual({self.es(k["kod"]).biz_actik for k in self.kisilerim().values()}, {1})

    def test_reddedilen_tek_istek_sonraki_esitlemede_yeniden_denenir(self):
        self.bagla()
        self.uzak.kalan_hata, self.uzak.hata_kodu = 1, 400
        with patch.object(rehber_saglayici.MicrosoftKisiler, "isaretliler", return_value={}):
            self.esitle()
        self.assertEqual(len(self.uzak.kisiler), len(self.kisilerim()) - 1)
        self.esitle()
        self.assertEqual(sorted(k["displayName"] for k in self.uzak.kisiler.values()), sorted(self.kisilerim()))

    def test_sonraki_sayfa_baska_siteye_gidemez(self):
        self.bagla()
        with patch.object(SahteMicrosoft, "__call__", lambda *a, **k: Yanit({"value": [], "@odata.nextLink": "https://baska.ornek.test/x"})):
            with self.assertRaises(rehber_saglayici.RehberOkunamadi):
                rehber_saglayici.SAGLAYICILAR[MICROSOFT].oku(ORTAK)


class TestKisiKarti(RehberTesti):
    def test_kart_kisinin_bilgilerini_tasir_ve_satir_acilamaz(self):
        k = self.ilk_kisi()
        self.crm_degistir(k, ad="Ayşe; Ek\nTEL:1 Uzun", unvan="Satış, Pazarlama")
        kart = rehber.kisi_karti(self.b, k["kod"])
        satirlar = kart["icerik"].split("\r\n")
        self.assertEqual(satirlar[:3], ["BEGIN:VCARD", "VERSION:3.0", "N:Uzun;Ayşe\\; Ek TEL:1;;;"])
        self.assertIn("TITLE:Satış\\, Pazarlama", satirlar)
        self.assertIn(f"TEL;TYPE=CELL:{k['telefon']}", satirlar)
        self.assertEqual(kart["dosya_adi"], f"{k['kod']}.vcf")

    def test_baskasinin_kisisi_404_verir_toplu_kart_yalniz_benimkileri_tasir(self):
        toplu = rehber.kisi_kartlari(self.b)
        self.assertEqual([toplu["kisi_sayisi"], toplu["icerik"].count("BEGIN:VCARD")], [len(self.kisilerim())] * 2)
        k = self.ilk_kisi()
        frappe.db.set_value("Contact", k["_ad"], "sp_sahip", "Administrator")
        with self.assertRaises(ApiHatasi) as h:
            rehber.kisi_karti(self.baglam(ORTAK), k["kod"])
        self.assertEqual(h.exception.durum, 404)


class TestIzinSayfasindanDonus(RehberTesti):
    """Kullanıcı izin vermeden dönünce ham hata sayfası görmez."""

    def donus(self, kullanici=ORTAK, durum=None, **sorgu):
        kayit = f"{self.uygulamalar[GOOGLE]}-{ORTAK}"
        durum = durum or frappe.db.get_value("Token Cache", kayit, "state")
        frappe.set_user(kullanici)
        frappe.local.response = frappe._dict()
        istek = frappe._dict(path=f"{baglanti.DONUS_UCU}{self.uygulamalar[GOOGLE]}", url="https://ornek.test/")
        with patch.object(frappe.local, "request", istek, create=True), patch.object(frappe.local, "form_dict", frappe._dict(sorgu)):
            baglanti_donusu.donus(code=sorgu.get("code"), state=durum)
        return frappe.local.response

    def baslat_yolla(self):
        self.uygulama_kur(GOOGLE, scopes=[{"scope": "https://www.googleapis.com/auth/contacts"}, {"scope": "openid"}])
        self.ol(ORTAK)
        with patch.object(frappe.db, "commit", lambda: None):
            baglanti.baslat(self.b, GOOGLE, {"donus_yolu": "/crm/ayarlar/baglantilar"})

    def sorgu(self, yanit) -> dict:
        self.assertEqual(yanit["type"], "redirect")
        self.assertTrue(urlsplit(yanit["location"]).path.endswith("/crm/ayarlar/baglantilar"))
        return {k: v[0] for k, v in parse_qs(urlsplit(yanit["location"]).query).items()}

    def test_nedenler_ekrana_yazilir(self):
        self.baslat_yolla()
        for sorgu, neden in (
            ({"error": "access_denied"}, "izin-verilmedi"),
            ({}, "izin-verilmedi"),
            ({"error": "access_denied", "error_description": "AADSTS90094: admin"}, "yonetici-onayi"),
            ({"error": "server_error"}, "baglanamadi"),
            ({"code": "x", "scope": "openid"}, "izin-eksik"),
        ):
            self.assertEqual(self.sorgu(self.donus(**sorgu)), {"baglanti_sonucu": neden, "tur": GOOGLE}, sorgu)

    def test_belirtec_alinirsa_tamam_alinamazsa_hata_yazilir(self):
        self.baslat_yolla()
        with patch.object(baglanti_donusu.connected_app, "callback") as asil:
            self.assertEqual(self.sorgu(self.donus(code="x"))["baglanti_sonucu"], "tamam")
            asil.assert_called_once()
        with (
            patch.object(baglanti_donusu.connected_app, "callback", side_effect=ValueError),
            patch.object(frappe.db, "commit", lambda: None),
            patch.object(frappe.db, "rollback", lambda *a, **k: None),
        ):
            self.assertEqual(self.sorgu(self.donus(code="x"))["baglanti_sonucu"], "baglanamadi")

    def test_yanlis_durum_ve_oturumsuz_donus_frappeye_kalir(self):
        self.baslat_yolla()
        for kullanici, durum in ((ORTAK, "yanlis"), ("Guest", None), (LIDER, None)):
            with patch.object(baglanti_donusu.connected_app, "callback") as asil:
                self.donus(kullanici, durum, code="x")
                asil.assert_called_once()


