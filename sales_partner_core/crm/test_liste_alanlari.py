"""CRM listelerinde koşullu filtre, sütun sıralaması ve alan listesinin testleri. Örnek veri `crm/tohum.py` ile yüklenir.

Kabul cümlesi: Filtre yalnız kullanıcının gördüğü kayıtları süzer. Sayfa, toplam, pano ve dosya aynı kayıtları verir.
Her istek gerçek yönlendiriciden geçer. Saf kurallar `test_liste_suzgeci.py` dosyasındadır.
"""

import json
from unittest.mock import patch

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm import liste_alanlari, liste_sayfalari, segment
from sales_partner_core.crm.depo import tr_anahtar
from sales_partner_core.crm.test_bugun_dashboard import OzetTesti
from sales_partner_core.crm.test_crm import LIDER, ORTAK, SAHIP
from sales_partner_core.crm.test_liste_sayfalari import LISTELER, ListeYardimcisi
from sales_partner_core.crm.yetki import crm_baglami


def kosul(*kurallar, bag="ve") -> str:
    return json.dumps({"bag": bag, "kurallar": [dict(zip(("alan", "islem", "deger"), k)) for k in kurallar]})


class SuzgecTesti(ListeYardimcisi, OzetTesti):
    def kodlar(self, kullanici, liste, **sorgu) -> list[str]:
        return [k["kod"] for k in self.tam(kullanici, liste, **sorgu)[LISTELER[liste][1]]]

    def alanlar(self, kullanici, liste) -> dict[str, dict]:
        return {a["alan"]: a for a in self.govde(kullanici, "crm/liste-alanlari", liste=liste)["alanlar"]}


class TestAlanListesi(SuzgecTesti):
    def test_her_alan_satirda_vardir_ve_secenekler_doludur(self):
        for liste in LISTELER:
            satirlar = self.tam(SAHIP, liste)[LISTELER[liste][1]]
            self.assertTrue(satirlar, liste)
            alanlar = self.alanlar(SAHIP, liste)
            self.assertTrue(any(a["varsayilan"] for a in alanlar.values()))
            for ad, alan in alanlar.items():
                self.assertEqual(set(alan), {"alan", "ad", "tur", "secenekler", "varsayilan", "ozel"})
                if not alan["ozel"]:
                    self.assertIn(ad, satirlar[0], liste)
                if alan["tur"] == "secim" and not alan["ozel"]:
                    degerler = {s[ad] for s in satirlar} - {None, "", "Belirtilmedi"}
                    if ad in segment.COKLU:
                        degerler = {parca for deger in degerler for parca in deger.split("|")}
                    self.assertLessEqual(degerler, {s["kod"] for s in alan["secenekler"]}, (liste, ad))

    def test_aday_sorumlulari_adaylar_tek_tek_okunmadan_bulunur(self):
        """Sütun listesi on binlerce adayı beklemez. Sorumlular, bütün adaylardan toplananlarla aynıdır."""
        for kullanici in (SAHIP, ORTAK):
            satirlar = self.govde(kullanici, "crm/adaylar")["adaylar"]
            beklenen = {a["sahip_adi"] for a in satirlar if a["sahip_adi"]}
            with patch.object(liste_sayfalari, "aday_suzgec_dizini", side_effect=AssertionError("dizin okundu")):
                alanlar = self.alanlar(kullanici, "aday")
            self.assertEqual({x["kod"] for x in alanlar["sahip_adi"]["secenekler"]}, beklenen, kullanici)

    def test_ortak_baska_sorumlunun_adini_secenekte_gormez(self):
        for liste, alan in (("aday", "sahip_adi"), ("firsat", "sahip_adi"), ("gorev", "sorumlu_adi")):
            gorulen = {s[alan] for s in self.tam(ORTAK, liste)[LISTELER[liste][1]]}
            self.assertEqual({s["kod"] for s in self.alanlar(ORTAK, liste)[alan]["secenekler"]}, gorulen, liste)

    def test_gecersiz_liste_400_doner(self):
        for ek in ({}, {"liste": "urun"}, {"liste": "_x"}):
            self.assertEqual(self.al(SAHIP, "crm/liste-alanlari", **ek)[0], 400)

    def test_aday_dizini_aday_satiriyla_ayni_degerleri_tasir(self):
        for kullanici in (SAHIP, LIDER, ORTAK):
            satirlar = {a["kod"]: a for a in self.tam(kullanici, "aday")["adaylar"]}
            frappe.set_user(kullanici)
            d, s = liste_sayfalari._sorgular(crm_baglami(), "CRM Lead")
            dizin = {a["kod"]: a for a in liste_sayfalari.aday_suzgec_dizini(d, s)}
            self.assertEqual(set(dizin), set(satirlar))
            for alan, *_ in liste_alanlari.ALANLAR["aday"]:
                self.assertEqual({k: a[alan] for k, a in dizin.items()}, {k: a[alan] for k, a in satirlar.items()}, alan)


class TestSuzme(SuzgecTesti):
    def test_kosul_dogru_kayitlari_getirir_ozet_degismez(self):
        tam = self.tam(SAHIP, "firsat")
        esik = sorted(f["tutar"] for f in tam["firsatlar"])[len(tam["firsatlar"]) // 2]
        k = kosul(("tutar", "buyuk", esik))
        yanit = self.tam(SAHIP, "firsat", kosul=k)
        beklenen = [f for f in tam["firsatlar"] if f["tutar"] > esik]
        self.assertTrue(0 < len(beklenen) < len(tam["firsatlar"]))
        self.assertEqual(yanit["firsatlar"], beklenen)
        self.assertEqual(yanit["ozet"], tam["ozet"])
        self.assertEqual(sum(a["firsat_sayisi"] for a in yanit["asamalar"]), len(beklenen))

    def test_alti_listede_sayfalar_birlesince_suzulmus_liste_cikar(self):
        ornek = {
            "aday": (kosul(("durum", "hicbiri", ["yeni"])), "-kayit_tarihi,ad"),
            "firsat": (kosul(("asama", "biri", ["gorusme", "teklif"]), ("tutar", "en-az", 1), bag="veya"), "-tutar"),
            "kisi": (kosul(("ad", "icerir", "a")), "-ad"),
            "kurum": (kosul(("sehir", "dolu")), "sehir,-kisi_sayisi"),
            "gorev": (kosul(("kayit_turu", "biri", ["aday", "firsat"])), "sorumlu_adi,-bitis_tarihi"),
            "talep": (kosul(("oncelik", "hicbiri", ["dusuk"])), "-acilis_zamani"),
        }
        for liste, (k, sirala) in ornek.items():
            for kullanici in (SAHIP, ORTAK):
                tam = self.kodlar(kullanici, liste, kosul=k, sirala=sirala)
                self.assertLessEqual(set(tam), set(self.kodlar(kullanici, liste)), liste)
                sayfali, govdeler = self.butun_sayfalar(kullanici, liste, 3, kosul=k, sirala=sirala)
                self.assertEqual([x["kod"] for x in sayfali], tam, liste)
                self.assertEqual({g["sayfalama"]["toplam"] for g in govdeler}, {len(tam)}, liste)
            self.assertTrue(self.kodlar(SAHIP, liste, kosul=k), liste)

    def test_aday_sayfasi_butun_satirlara_uygulanan_suzgecle_aynidir(self):
        """Dizin yalnız gereken sütunları okur. Her alanın süzgeci ve sırası, tam satırlara uygulanan kuralla aynıdır."""
        frappe.set_user("Administrator")
        for sira, ad in enumerate(frappe.get_all("CRM Lead", filters={"sp_kod": ("is", "set")}, pluck="name", order_by="name asc")):
            # Harf büyüklüğü farklı iş merkezi başka değerdir. Veritabanı ikisini aynı sayar.
            yer = [("istanbul", "Bağcılar", "İSTOÇ"), ("İstanbul", "Bağcılar", "istoç"), ("Berlin", None, ""), (None, None, None)][sira % 4]
            frappe.db.set_value("CRM Lead", ad, dict(zip(("sp_sehir", "sp_ilce", "sp_is_merkezi"), yer)))
        merkez, baska = ("is_merkezi", "biri", ["İSTOÇ"]), ("ilce", "hicbiri", ["Bağcılar"])
        for kullanici in (SAHIP, LIDER, ORTAK):
            frappe.set_user(kullanici)
            d = liste_sayfalari.Depo(crm_baglami())
            tam = self.tam(kullanici, "aday")
            # Özel alanın değeri liste satırında yoktur. Onu `test_ozel_alan_suzulur_ve_siralanir` sınar.
            alanlar = {ad: a for ad, a in liste_alanlari.tanimlar(d, "aday").items() if not a["ozel"]}
            istekler = [{"kosul": kosul(merkez, baska, bag=bag)} for bag in ("ve", "veya")]
            istekler += [{"kosul": kosul(merkez, baska)}, {"kosul": kosul(merkez), "sirala": "-ad"}]
            istekler += [{"kosul": json.dumps({"bag": "veya", "kurallar": [json.loads(kosul(merkez, ("sehir", "dolu"))), json.loads(kosul(baska))]})}]
            for alan, tanim in alanlar.items():
                istekler += [{"kosul": kosul((alan, "dolu"))}, {"kosul": kosul((alan, "bos"))}, {"sirala": alan}, {"sirala": f"-{alan}"}]
                if tanim["tur"] == "secim":
                    kodlar = sorted({a[alan] for a in tam["adaylar"] if a[alan]})[:2]
                    istekler += [{"kosul": kosul((alan, islem, kodlar))} for islem in ("biri", "hicbiri") if kodlar]
            for istek in istekler:
                suzgec = liste_alanlari.suzgec_oku(d, "aday", istek.get("kosul"), istek.get("sirala"))
                beklenen = suzgec.uygula(tam["adaylar"])
                govde = self.sayfa(kullanici, "aday", 1, 200, **istek)
                self.assertEqual([a["kod"] for a in govde["adaylar"]], [a["kod"] for a in beklenen], (kullanici, istek))
                self.assertEqual((govde["ozet"], govde["sayfalama"]["toplam"]), (tam["ozet"], len(beklenen)), (kullanici, istek))

    def test_kayit_siniri_asilinca_suzgec_en_yeni_adaylarda_calisir(self):
        """Sınır, süzgeçten önce uygulanır. Özet de aynı en yeni adayları sayar."""
        frappe.set_user("Administrator")
        frappe.db.set_value("CRM Lead", {"sp_kod": ("is", "set")}, "sp_is_merkezi", "İSTOÇ")
        adlar = frappe.get_all("CRM Lead", filters={"sp_kod": ("is", "set")}, pluck="sp_kod", order_by="creation desc, name desc")
        with patch.object(liste_sayfalari, "KAYIT_SINIRI", 4):
            govde = self.sayfa(SAHIP, "aday", 1, 200, kosul=kosul(("is_merkezi", "biri", ["İSTOÇ"])))
        self.assertEqual({a["kod"] for a in govde["adaylar"]}, set(adlar[:4]))
        self.assertLessEqual(govde["ozet"]["toplam"], 4)

    def test_siralama_butun_listeyi_dizer(self):
        adlar = [a["ad"] for a in self.tam(SAHIP, "aday", sirala="-ad")["adaylar"]]
        self.assertEqual(adlar, sorted(adlar, key=tr_anahtar, reverse=True))
        self.assertEqual(len(adlar), len(self.kodlar(SAHIP, "aday")))
        tutarlar = [f["tutar"] for f in self.tam(SAHIP, "firsat", sirala="tutar")["firsatlar"]]
        self.assertEqual(tutarlar, sorted(tutarlar))

    def test_kosul_durum_ve_arama_ile_birlikte_calisir(self):
        k = kosul(("ad", "dolu"))
        self.assertEqual(self.kodlar(SAHIP, "aday", durum="yeni", ara="a", kosul=k), self.kodlar(SAHIP, "aday", durum="yeni", ara="a"))
        oncelik = kosul(("oncelik", "hicbiri", ["dusuk"]))
        hepsi = self.tam(SAHIP, "talep", kosul=oncelik)
        acik = self.tam(SAHIP, "talep", kosul=oncelik, durum="acik")
        self.assertEqual(acik["durumlar"], hepsi["durumlar"])
        self.assertEqual(len(acik["talepler"]), next(d["sayi"] for d in acik["durumlar"] if d["kod"] == "acik"))

    def test_gecersiz_kosul_ve_siralama_400_doner(self):
        for liste in LISTELER:
            for ek in ({"kosul": "{"}, {"kosul": kosul(("_sahip", "dolu"))}, {"sirala": "surum"}, {"sirala": "_ad"}):
                durum, govde = self.al(SAHIP, LISTELER[liste][0], **ek)
                self.assertEqual((durum, govde["kod"]), (400, "suzgec-gecersiz"), (liste, ek))

    def test_ozel_alan_suzulur_ve_siralanir(self):
        frappe.set_user(SAHIP)
        proje = crm_baglami().proje
        frappe.set_user("Administrator")
        frappe.get_doc(
            {"doctype": "SP CRM Ozel Alan", "proje": proje, "anahtar": "sinama_calisan_sayisi", "hedef": "aday", "etiket": "Çalışan sayısı", "tur": "sayi", "etkin": 1, "sira": 99}
        ).insert(ignore_permissions=True)
        ilk, ikinci = self.kodlar(SAHIP, "aday")[:2]
        for kod, deger in ((ilk, 5), (ikinci, 40)):
            frappe.db.set_value("CRM Lead", {"sp_kod": kod}, "sp_ozel", json.dumps({"sinama_calisan_sayisi": deger}))
        self.assertTrue(self.alanlar(SAHIP, "aday")["ozel.sinama_calisan_sayisi"]["ozel"])
        self.assertEqual(self.kodlar(SAHIP, "aday", kosul=kosul(("ozel.sinama_calisan_sayisi", "buyuk", 10))), [ikinci])
        self.assertEqual(self.kodlar(SAHIP, "aday", sirala="-ozel.sinama_calisan_sayisi")[:2], [ikinci, ilk])
        tam = self.govde(SAHIP, "crm/liste-ozeti", liste="aday")
        dar = self.govde(SAHIP, "crm/liste-ozeti", liste="aday", alanlar="ozel.sinama_calisan_sayisi")
        self.assertEqual(dar["alanlar"], [a for a in tam["alanlar"] if a["alan"] == "ozel.sinama_calisan_sayisi"])
        self.assertEqual(sum(d["sayi"] for d in dar["alanlar"][0]["dilimler"]), 2)


class TestListeOzeti(SuzgecTesti):
    def ozet(self, kullanici, liste, **sorgu) -> dict:
        return self.govde(kullanici, "crm/liste-ozeti", liste=liste, **sorgu)

    def test_telefon_yazimlari_ozet_ve_sayfada_ayni(self):
        kod = self.kodlar(SAHIP, "aday")[0]
        frappe.db.set_value("CRM Lead", {"sp_kod": kod}, "mobile_no", "+90 (555) 000-01-01")
        for ara in ("0555", "5550000101", "+90 555 000 01 01"):
            k = kosul(("telefon", "icerir", ara))
            sayfa = self.govde(SAHIP, "crm/adaylar", kosul=k, sayfa="1", sayfa_boyutu="200")
            self.assertIn(kod, [x["kod"] for x in sayfa["adaylar"]])
            self.assertEqual(self.ozet(SAHIP, "aday", kosul=k)["toplam"], len(self.kodlar(SAHIP, "aday", kosul=k)))

    def test_genis_ozet_yalniz_istenen_alan_icin(self):
        for alan in self.ozet(SAHIP, "aday", metin_alani="kurum_adi")["alanlar"]:
            if alan["alan"] in ("kurum_adi", "unvan"):
                self.assertIn("gizli", alan)
                self.assertLessEqual(len(alan["degerler"]), 200 if alan["alan"] == "kurum_adi" else 6)

    def test_toplam_listedeki_kayit_sayisidir(self):
        """Her rol, altı listede, düğmede yazan sayı kadar kayıt görür."""
        for kullanici in (SAHIP, LIDER, ORTAK):
            for liste in LISTELER:
                ilk = next(iter(self.alanlar(kullanici, liste)))
                for k in (None, kosul((ilk, "dolu")), kosul((ilk, "icerir", "a"), (ilk, "bos"), bag="veya")):
                    ek = {"kosul": k} if k else {}
                    ozet = self.ozet(kullanici, liste, **ek)
                    self.assertEqual(ozet["toplam"], len(self.kodlar(kullanici, liste, **ek)), (kullanici, liste, k))
                    self.assertEqual([a["alan"] for a in ozet["alanlar"]], list(self.alanlar(kullanici, liste)))

    def test_secenegin_sayisi_o_secilince_gelen_kayittir(self):
        tutar = ("tutar", "en-az", 50000)
        asama = next(a for a in self.ozet(SAHIP, "firsat", kosul=kosul(tutar))["alanlar"] if a["alan"] == "asama")
        self.assertTrue(any(d["sayi"] for d in asama["degerler"]))
        for d in asama["degerler"]:
            self.assertEqual(d["sayi"], len(self.kodlar(SAHIP, "firsat", kosul=kosul(tutar, ("asama", "biri", [d["kod"]])))), d)

    def test_durum_ve_arama_sayilara_yansir(self):
        for liste, ek in (("aday", {"durum": "yeni", "ara": "a"}), ("kurum", {"ara": "a"}), ("talep", {"durum": "acik"}), ("gorev", {"durum": "acik"}), ("gorev", {"durum": "acik", "ara": "a"})):
            self.assertEqual(self.ozet(SAHIP, liste, **ek)["toplam"], len(self.kodlar(SAHIP, liste, **ek)), (liste, ek))

    def test_dar_ozette_unvan_kaynagin_yazimini_korur(self):
        kod = self.kodlar(SAHIP, "aday")[0]
        kaynak = "Satış, Pazarlama"
        frappe.db.set_value("CRM Lead", {"sp_kod": kod}, {"job_title": kaynak, "sp_unvan": "SATIŞ, PAZARLAMA"})
        k = kosul(("unvan", "esit", kaynak))
        tam = self.ozet(SAHIP, "aday", kosul=k, metin_alani="unvan")
        dar = self.ozet(SAHIP, "aday", kosul=k, metin_alani="unvan", alanlar="unvan")
        self.assertEqual(dar, {**tam, "alanlar": [a for a in tam["alanlar"] if a["alan"] == "unvan"]})
        self.assertIn(kaynak, [d["kod"] for d in dar["alanlar"][0]["degerler"]])

    def test_telefon_kosulu_baska_ulkenin_adayini_toplu_isleme_almaz(self):
        ilk, ikinci = self.kodlar(SAHIP, "aday")[:2]
        for kod, telefon in [(ilk, "+47 22 12 34 56"), (ikinci, "+90 472 212 34 56")]:
            frappe.db.set_value("CRM Lead", {"sp_kod": kod}, "mobile_no", telefon)
        frappe.set_user(SAHIP)
        for numara, beklenen in [("004722123456", ilk), ("04722123456", ikinci)]:
            k = kosul(("telefon", "esit", numara))
            self.assertEqual(liste_sayfalari.secilen_kodlar(crm_baglami(), "aday", kosul=k), [beklenen])
            self.assertEqual(self.ozet(SAHIP, "aday", kosul=k)["toplam"], 1)

    def test_telefon_dis_bosluklari_toplu_islem_sayisini_degistirmez(self):
        ilk, ikinci = self.kodlar(SAHIP, "aday")[:2]
        for kod, telefon in [(ilk, "05550000102"), (ikinci, " 05550000102 ")]:
            frappe.db.set_value("CRM Lead", {"sp_kod": kod}, "mobile_no", telefon)
        frappe.set_user(SAHIP)
        k = kosul(("telefon", "esit", "05550000102"))
        secilen = liste_sayfalari.secilen_kodlar(crm_baglami(), "aday", kosul=k)
        ozet = self.ozet(SAHIP, "aday", kosul=k, alanlar="telefon", metin_alani="telefon")
        self.assertIn(ilk, secilen)
        self.assertIn(ikinci, secilen)
        self.assertEqual(ozet["toplam"], len(secilen))
        self.assertIn(len(secilen), [x["sayi"] for x in ozet["alanlar"][0]["degerler"] if x["kod"].strip() == "05550000102"])

    def test_istenen_alanlar_tam_yanitin_ayni_alanlarina_esittir(self):
        """`alanlar` yalnız yanıtı daraltır. Sayılar, toplam ve alanların sırası değişmez."""
        merkez = ("sehir", "dolu")
        for kullanici in (SAHIP, LIDER, ORTAK):
            for liste in LISTELER:
                adlar = list(self.alanlar(kullanici, liste))
                istekler = [{}, {"ara": "a"}, {"kosul": kosul((adlar[0], "dolu"), (adlar[2], "dolu"))}]
                if "sehir" in adlar:
                    istekler += [{"kosul": kosul(merkez)}, {"kosul": kosul(merkez, ("sahip_adi", "bos"), bag="veya")}]
                if liste == "aday":
                    istekler += [{"durum": "yeni", "kosul": kosul(merkez)}, {"adim": "arama", "ara": "a", "kosul": kosul(("son_temas_tarihi", "bos"), ("ihtiyac", "dolu"))}]
                for istek in istekler:
                    tam = self.ozet(kullanici, liste, **istek)
                    for secilen in ([ad] for ad in adlar) if liste == "aday" else (adlar[:1], adlar[1:4]):
                        # Yazılış sırası ve yineleme yanıtı değiştirmez.
                        dar = self.ozet(kullanici, liste, alanlar=",".join([*reversed(secilen), secilen[0]]), **istek)
                        beklenen = {**tam, "alanlar": [a for a in tam["alanlar"] if a["alan"] in secilen]}
                        self.assertEqual(dar, beklenen, (kullanici, liste, istek, secilen))
                    self.assertEqual(self.ozet(kullanici, liste, alanlar="", **istek), tam)
                    self.assertEqual(self.ozet(kullanici, liste, alanlar=",".join(adlar), **istek), tam)

    def test_gecersiz_istek_400_doner(self):
        for alanlar in ("olmayan", "sehir,olmayan", "sehir,", "_ad", "kod", "ozel.olmayan"):
            durum, govde = self.al(SAHIP, "crm/liste-ozeti", liste="aday", alanlar=alanlar)
            self.assertEqual((durum, govde["kod"]), (400, "suzgec-gecersiz"), alanlar)
        self.assertEqual(self.al(SAHIP, "crm/liste-ozeti", liste="gorev", alanlar="sehir")[0], 400)
        for ek in ({}, {"liste": "urun"}, {"liste": "firsat", "kosul": "{"}, {"liste": "aday", "durum": "olmayan"}, {"liste": "gorev", "durum": "olmayan"}, {"liste": "aday", "kosul": kosul(("_sahip", "dolu"))}):
            self.assertEqual(self.al(SAHIP, "crm/liste-ozeti", **ek)[0], 400, ek)


class TestPanoVeDosya(SuzgecTesti):
    def test_pano_yalniz_suzulen_kayitlari_sayar(self):
        for liste, k in (("kisi", kosul(("ad", "icerir", "a"))), ("kurum", kosul(("kisi_sayisi", "buyuk", 0))), ("gorev", kosul(("kayit_turu", "biri", ["aday", "firsat"])))):
            beklenen = sorted(self.kodlar(SAHIP, liste, kosul=k))
            eski = self.govde(SAHIP, "crm/gruplar", liste=liste, kosul=k)
            sinirli = self.govde(SAHIP, "crm/gruplar", liste=liste, kosul=k, kart_boyutu="200", sutun_boyutu="200")
            for yanit in (eski, sinirli):
                self.assertEqual(sorted(kod for g in yanit["gruplar"] for kod in g["kayit_kodlari"]), beklenen, liste)
                self.assertEqual(yanit["toplam"], len(beklenen))
                self.assertTrue(all(g["sayi"] == len(g["kayit_kodlari"]) for g in yanit["gruplar"]))

    def test_dosya_ekrandaki_kayitlari_ekrandaki_sirayla_tasir(self):
        for liste in ("aday", "firsat", "kisi", "kurum"):
            sorgu = {"kosul": kosul(("ad", "icerir", "a")), "sirala": "-ad"}
            frappe.set_user(SAHIP)
            durum, icerik, _ = sinama.cagir("GET", "crm/disa-aktar", sorgu={"tur": liste, **sorgu})
            self.assertEqual(durum, 200)
            satirlar = icerik.decode("utf-8").lstrip("\ufeff").splitlines()[1:]
            self.assertEqual([s.split(";")[0].strip('"') for s in satirlar], self.kodlar(SAHIP, liste, **sorgu), liste)


class TestSegmentler(SuzgecTesti):
    def test_ortak_alanlar(self):
        for liste in ("aday", "kisi"):
            alanlar = self.alanlar(SAHIP, liste)
            self.assertEqual(list(alanlar)[:2], ["ad", "taraf"])
            for ad in ("sektor", "isletme_turu", "telefon_turu", "eposta_turu", "sehir", "ilce", "is_merkezi", "unvan", "etiket", "durum"):
                self.assertIn(ad, alanlar)

    def test_segment_yazma(self):
        aday = frappe.get_doc("CRM Lead", frappe.get_all("CRM Lead", pluck="name", limit=1)[0])
        aday.job_title = "Alıcı Kırtasiye & Oyuncak"
        aday.sp_taraf = None
        aday.sp_sektor = None
        aday.save(ignore_permissions=True)
        aday.reload()
        self.assertEqual(aday.sp_taraf, "Alıcı")
        self.assertEqual(set(aday.sp_sektor.split("|")), {"Kırtasiye", "Oyuncak"})
        aday.sp_taraf = "Satıcı"
        aday.save(ignore_permissions=True)
        aday.reload()
        self.assertEqual(aday.sp_taraf, "Satıcı")

    def test_yetkisiz_doldurma(self):
        from sales_partner_core.crm.segment_doldurma import baslat

        frappe.set_user(ORTAK)
        with self.assertRaises(frappe.PermissionError):
            baslat("ornek", yaz=1)

    def test_doldurma_ve_geri_alma(self):
        import tempfile
        from pathlib import Path
        from sales_partner_core.crm import segment_doldurma as arac

        frappe.set_user("Administrator")
        ad = frappe.db.get_value("CRM Lead", {"sp_kod": ("is", "set")})
        frappe.db.set_value("CRM Lead", ad, {"job_title": "Tedarikçi", "sp_taraf": None})
        with (
            tempfile.TemporaryDirectory() as klasor,
            patch.object(arac, "_yol", side_effect=lambda dosya: Path(klasor) / dosya),
            patch.object(frappe.db, "commit"),
        ):
            self.assertIsNone(arac.doldur("istoc")["dosya"])
            self.assertFalse(frappe.db.get_value("CRM Lead", ad, "sp_taraf"))
            dosya = arac.doldur("istoc", yaz=1)["dosya"]
            self.assertEqual(frappe.db.get_value("CRM Lead", ad, "sp_taraf"), "Satıcı")
            self.assertFalse(arac.doldur("istoc")["sayilar"].get("CRM Lead"))
            self.assertGreater(arac.geri_al("istoc", dosya)["uygun"], 0)
            arac.geri_al("istoc", dosya, yaz=1)
            self.assertFalse(frappe.db.get_value("CRM Lead", ad, "sp_taraf"))

    def test_gizli_aday_kisiye_tasinmaz(self):
        frappe.set_user("Administrator")
        ad = frappe.db.get_value("CRM Lead", {"lead_owner": ("!=", ORTAK)})
        kisi = frappe.db.get_value("Contact", {"sp_sahip": ORTAK, "user": ("is", "not set")})
        posta = "gizli-eslesme@example.test"
        frappe.db.set_value("CRM Lead", ad, {"sp_eposta_anahtari": posta, "sp_sektor": "Gizli sektör"})
        frappe.db.set_value("Contact", kisi, {"email_id": posta, "company_name": None, "sp_sektor": None})
        self.assertNotIn("Gizli sektör", {x["kod"] for x in self.alanlar(ORTAK, "kisi")["sektor"]["secenekler"]})
