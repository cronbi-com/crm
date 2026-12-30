"""Altı CRM listesinin sayfa ve arama testleri: aday, fırsat, kişi, kurum, görev ve destek talebi.

Kabul cümlesi: `sayfa` gönderilmezse yanıt eskisiyle aynıdır. `sayfa` gönderilirse yalnız o sayfa gelir.
Sayfalar art arda eklenince sayfasız liste çıkar. Toplam, süzgeçten ve aramadan geçen kayıtların sayısıdır.
Ortak yalnız kendi kayıtlarının sayfasını ve toplamını alır. Başka projenin kaydı listeye, toplama ve aramaya girmez.

Her istek gerçek yönlendiriciden geçer: `sinama.cagir`. Saf kurallar `test_sayfalama.py` dosyasındadır.
Örnek veri `crm/tohum.py` ile yüklenir. Her test yazdığını geri alır.
"""

import json
from unittest.mock import patch

import frappe

from sales_partner_core import sinama
from sales_partner_core.bicim import kucuk
from sales_partner_core.crm import depo, destek, kayitlar, liste_sayfalari, sayfalama
from sales_partner_core.crm.depo import Depo
from sales_partner_core.crm.test_bugun_dashboard import DIGER_ORTAK, ROLLER, OzetTesti
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, OPERASYON, ORTAK, SAHIP
from sales_partner_core.crm.test_proje_yalitimi import GIZLI, YalitimTesti
from sales_partner_core.crm.yetki import crm_baglami, satis_ekibi_var

# Liste -> (yol, yanıttaki alan, yalın ad, ekli ad, aranan alanlar).
LISTELER = {
    "aday": ("crm/adaylar", "adaylar", "aday", "adayın", ("ad", "kurum_adi", "eposta")),
    "firsat": ("crm/firsatlar", "firsatlar", "fırsat", "fırsatın", ("ad", "kurum_adi", "kisi_adi")),
    "kisi": ("crm/kisiler", "kisiler", "kişi", "kişinin", ("ad", "kurum_adi", "eposta")),
    "kurum": ("crm/kurumlar", "kurumlar", "kurum", "kurumun", ("ad", "sehir")),
    "gorev": ("crm/gorevler", "gorevler", "görev", "görevin", ("baslik", "kayit_adi")),
    "talep": ("crm/destek/talepler", "talepler", "talep", "talebin", ("konu", "musteri_adi", "musteri_eposta", "kod")),
}
SAYFA_ALANLARI = ["cumle", "gorunen", "sayfa", "sayfa_boyutu", "sayfa_sayisi", "toplam"]
GECERSIZ_SAYFA = {"kod": "sayfa-gecersiz", "mesaj": "Sayfa 1 ya da daha büyük bir tam sayı olmalı."}
GECERSIZ_BOYUT = {"kod": "sayfa-gecersiz", "mesaj": "Sayfa boyutu 1 ile 200 arasında bir tam sayı olmalı."}
BOYUT_TEK_BASINA = {"kod": "sayfa-gecersiz", "mesaj": "Sayfa boyutunu sayfa numarasıyla birlikte gönderin."}


def cumle(liste: str, toplam: int, gorunen: int) -> str:
    _, _, yalin, ekli, _ = LISTELER[liste]
    if toplam == 0:
        return f"Gösterilecek {yalin} yok."
    if toplam == 1:
        return f"1 {yalin} görünüyor."
    return f"{toplam} {ekli} hepsi görünüyor." if gorunen >= toplam else f"{toplam} {ekli} {gorunen} tanesi görünüyor."


class ListeYardimcisi:
    """Liste uçlarını çağıran yardımcılar. Test sınıfı `al` ve `govde` işlevlerini verir."""

    def tam(self, kullanici: str, liste: str, /, **sorgu) -> dict:
        return self.govde(kullanici, LISTELER[liste][0], **sorgu)

    def sayfa(self, kullanici: str, liste: str, sayfa: int, boyut: int | None = None, /, **sorgu) -> dict:
        ek = {"sayfa": str(sayfa), **({"sayfa_boyutu": str(boyut)} if boyut is not None else {})}
        return self.govde(kullanici, LISTELER[liste][0], **ek, **sorgu)

    def butun_sayfalar(self, kullanici: str, liste: str, boyut: int, /, **sorgu) -> tuple[list[dict], list[dict]]:
        """Bütün sayfaları sırayla ister. `(art arda eklenen kayıtlar, sayfaların gövdeleri)` döner."""
        alan = LISTELER[liste][1]
        ilk = self.sayfa(kullanici, liste, 1, boyut, **sorgu)
        govdeler = [ilk, *(self.sayfa(kullanici, liste, s, boyut, **sorgu) for s in range(2, ilk["sayfalama"]["sayfa_sayisi"] + 1))]
        return [k for g in govdeler for k in g[alan]], govdeler


class ListeTesti(ListeYardimcisi, OzetTesti):
    pass


class TestSayfasizListe(ListeTesti):
    def test_sayfa_gonderilmezse_yanit_eski_islevin_yanitidir(self):
        """Yeni sorgu değerleri yoksa yanıt eski işlevden gelir: alanlar, sıra ve sayılar aynıdır. `sayfalama` alanı yoktur."""
        eski = {
            "aday": lambda b: kayitlar.aday_listesi(b, None),
            "firsat": kayitlar.firsat_panosu,
            "kisi": kayitlar.kisi_listesi,
            "kurum": kayitlar.kurum_listesi,
            "gorev": lambda b: kayitlar.gorev_listesi(b, None),
            "talep": lambda b: destek.talep_listesi(b, None, None, None, None),
        }
        for kullanici in (*ROLLER.values(), DIGER_ORTAK):
            for liste, is_ in eski.items():
                yanit = self.tam(kullanici, liste)
                self.assertNotIn("sayfalama", yanit)
                frappe.set_user(kullanici)
                self.assertEqual(yanit, json.loads(json.dumps(is_(crm_baglami()))), f"{kullanici} {liste}")
        # Eski süzgeçler de eskisi gibi çalışır.
        frappe.set_user(ORTAK)
        b = crm_baglami()
        self.assertEqual(self.tam(ORTAK, "aday", durum="yeni"), json.loads(json.dumps(kayitlar.aday_listesi(b, "yeni"))))
        self.assertEqual(self.tam(ORTAK, "gorev", durum="acik"), json.loads(json.dumps(kayitlar.gorev_listesi(b, "acik"))))
        self.assertEqual(self.tam(ORTAK, "talep", kapsam="benim"), json.loads(json.dumps(destek.talep_listesi(b, None, "benim", None, None))))
        self.assertEqual(self.al(ORTAK, "crm/adaylar", durum="olmayan")[0], 400)

    def test_kisiler_ve_kurumlar_ada_gore_adlar_esitse_koda_gore_siralanir(self):
        from sales_partner_core.crm.depo import tr_anahtar

        # Aynı adlı ikinci bir kişi eklenir. Kodu büyük olan sonra gelir. Kurumun adı tekildir: iki kurum aynı adı taşıyamaz.
        frappe.set_user("Administrator")
        ilk_kisi = self.tam(SAHIP, "kisi")["kisiler"][0]
        ad, _, soyad = ilk_kisi["ad"].partition(" ")
        frappe.get_doc({"doctype": "Contact", "first_name": ad, "last_name": soyad, "sp_sahip": ORTAK}).insert(ignore_permissions=True)
        kisiler = self.tam(SAHIP, "kisi")["kisiler"]
        esler = [k for k in kisiler if k["ad"] == ilk_kisi["ad"]]
        self.assertEqual(len(esler), 2)
        self.assertLess(esler[0]["kod"], esler[1]["kod"])
        for liste, alan in (("kisi", "kisiler"), ("kurum", "kurumlar")):
            kayitlar_ = self.tam(SAHIP, liste)[alan]
            sira = [(tr_anahtar(k["ad"]), k["kod"]) for k in kayitlar_]
            self.assertEqual(sira, sorted(sira), liste)
            sayfali, _ = self.butun_sayfalar(SAHIP, liste, 4)
            self.assertEqual(sayfali, kayitlar_, liste)


class TestAzOkuma(ListeTesti):
    """Aday listesi okunmadan bulunan kayıt, bütün liste okunduğunda bulunan kayıtla aynıdır."""

    def test_tek_aday_ve_bagli_kayitlar_butun_listeyle_aynidir(self):
        for kullanici in (SAHIP, LIDER, ORTAK):
            frappe.set_user(kullanici)
            b = crm_baglami()
            tam, az = Depo(b), Depo(b)
            self.assertTrue(tam.adaylar)
            for ad in ("gorevler", "notlar", "hareketler"):
                self.assertEqual(getattr(az, ad), getattr(tam, ad), (kullanici, ad))
            frappe.set_user(SAHIP)
            kodlar = [a["kod"] for a in Depo(crm_baglami()).adaylar]
            frappe.set_user(kullanici)
            for kod in (*kodlar, "ADY-9999", "ady-0001", None, "", {"a": 1}):
                self.assertEqual(az.bul("aday", kod), tam.bul("aday", kod), (kullanici, kod))
            self.assertNotIn("adaylar", az.__dict__, "Aday listesinin tamamı okundu.")
            self.assertEqual(destek.talep_deposu(az).satirlar, destek.talep_deposu(tam).satirlar, kullanici)
            self.assertNotIn("adaylar", az.__dict__, "Destek talepleri aday listesinin tamamını okudu.")
            for (tablo, ad), kayit in tam._addan.items():
                self.assertEqual(az.adindan(tablo, ad), kayit)
            # Aday listesi sonradan okunursa eski kısa okuma yanıtı eksiltmez.
            sonra = Depo(b)
            self.assertEqual(sonra.notlar, tam.notlar)
            self.assertTrue(sonra.adaylar)
            self.assertEqual(sonra.gorevler, tam.gorevler)
            self.assertEqual(sonra.hareketler, tam.hareketler)

    def test_gorusulmemis_aday_sayisi_listeyle_aynidir(self):
        for kullanici in (SAHIP, LIDER, ORTAK):
            frappe.set_user(kullanici)
            b = crm_baglami()
            liste = kayitlar.aday_listesi(b, "yeni")["adaylar"]
            beklenen = sum(1 for a in liste if not a["son_temas_tarihi"])
            self.assertEqual(liste_sayfalari.gorusulmemis_aday_sayisi(b), beklenen, kullanici)

    def test_kodu_olmayan_durum_listede_ve_kartta_aynidir(self):
        """Frappe CRM'in bazı sürümlerinde aday durumunun türü yoktur. "Nurture" orada önceki eşlenmiş duruma düşer."""
        frappe.set_user("Administrator")
        sira = frappe.db.get_value("CRM Lead Status", {"sp_kod": "gorusuluyor"}, "position")
        frappe.get_doc({"doctype": "CRM Lead Status", "lead_status": "Türsüz Deneme", "position": sira}).insert()
        frappe.db.set_value("CRM Lead Status", "Türsüz Deneme", {"sp_kod": None, "position": sira})
        frappe.set_user(SAHIP)
        aday = next(a for a in kayitlar.aday_listesi(crm_baglami(), "yeni")["adaylar"] if not a["son_temas_tarihi"])
        frappe.db.set_value("CRM Lead", {"sp_kod": aday["kod"]}, "status", "Türsüz Deneme")
        with patch.dict(depo.ADAY_DURUMU_TURDEN, clear=True):
            b = crm_baglami()
            for durum in ("yeni", "gorusuluyor"):
                sayfali = liste_sayfalari.aday_listesi(b, durum, 1, 200)["adaylar"]
                self.assertEqual(sorted(a["kod"] for a in sayfali), sorted(a["kod"] for a in kayitlar.aday_listesi(b, durum)["adaylar"]))
                self.assertEqual({a["durum"] for a in sayfali}, {durum})
            self.assertIn(aday["kod"], [a["kod"] for a in sayfali])
            beklenen = sum(1 for a in kayitlar.aday_listesi(b, "yeni")["adaylar"] if not a["son_temas_tarihi"])
            self.assertEqual(liste_sayfalari.gorusulmemis_aday_sayisi(b), beklenen)

    def test_olay_siniri_asilinca_en_yeni_olay_kalir(self):
        frappe.set_user(ORTAK)
        b = crm_baglami()
        tam = [h["kod"] for h in Depo(b).hareketler]
        d = Depo(b)
        self.assertGreater(len(d._addan), 1)
        self.assertGreater(len(tam), 5)
        with patch.object(depo.sabitler, "KAYIT_SINIRI", 1):
            self.assertEqual([h["kod"] for h in d.hareketler], tam[-5:])

    def test_ortak_baskasinin_aday_olaylarini_veritabanindan_okumaz(self):
        frappe.set_user(ORTAK)
        d = Depo(crm_baglami())
        with patch.object(Depo, "_bagli", return_value=[]) as bagli:
            self.assertEqual(d.hareketler, [])
        gelen = bagli.call_args.args[0]
        adaylar = {s.belge_adi for s in gelen if s.belge_turu == "CRM Lead"}
        self.assertTrue(adaylar)
        self.assertLessEqual(adaylar, {a["_ad"] for a in Depo(crm_baglami()).adaylar})


class TestSayfalar(ListeTesti):
    def test_ilk_sayfa_boyut_kadar_kayit_tasir_toplam_ve_cumle_dogrudur(self):
        for kullanici in (SAHIP, ORTAK):
            for liste, (yol, alan, *_rest) in LISTELER.items():
                tam = self.tam(kullanici, liste)[alan]
                govde = self.sayfa(kullanici, liste, 1, 3)
                bilgi = govde["sayfalama"]
                self.assertEqual(sorted(bilgi), SAYFA_ALANLARI)
                self.assertEqual(govde[alan], tam[:3], f"{kullanici} {liste}")
                self.assertEqual(
                    bilgi,
                    {"sayfa": 1, "sayfa_boyutu": 3, "sayfa_sayisi": max(1, -(-len(tam) // 3)), "toplam": len(tam), "gorunen": min(3, len(tam)), "cumle": cumle(liste, len(tam), 3)},
                    f"{kullanici} {liste}",
                )
                # Boyut verilmezse 50 kullanılır. 200 kabul edilir.
                self.assertEqual(self.sayfa(kullanici, liste, 1)["sayfalama"]["sayfa_boyutu"], 50)
                buyuk = self.sayfa(kullanici, liste, 1, 200)
                self.assertEqual([buyuk["sayfalama"]["sayfa_boyutu"], buyuk[alan]], [200, tam])
        self.assertEqual(self.sayfa(SAHIP, "aday", 1, 3)["sayfalama"]["cumle"], "12 adayın 3 tanesi görünüyor.")
        self.assertEqual(self.sayfa(SAHIP, "talep", 1, 3)["sayfalama"]["cumle"], "9 talebin 3 tanesi görünüyor.")

    def test_sayfalar_art_arda_eklenince_sayfasiz_liste_cikar(self):
        """Kayıt yinelenmez ve sıra sabittir. Öteki alanlar her sayfada sayfasız yanıttaki değerdir."""
        for kullanici in (*ROLLER.values(), DIGER_ORTAK):
            for liste, (yol, alan, *_rest) in LISTELER.items():
                tam = self.tam(kullanici, liste)
                for boyut in (1, 4, 5):
                    sayfali, govdeler = self.butun_sayfalar(kullanici, liste, boyut)
                    self.assertEqual(sayfali, tam[alan], f"{kullanici} {liste} {boyut}")
                    self.assertEqual(len({k["kod"] for k in sayfali}), len(sayfali))
                    for sira, govde in enumerate(govdeler, start=1):
                        # Özetler ve sayılar sayfaya bağlı değildir.
                        self.assertEqual({a: d for a, d in govde.items() if a not in (alan, "sayfalama")}, {a: d for a, d in tam.items() if a != alan})
                        self.assertEqual(govde["sayfalama"]["gorunen"], min(len(tam[alan]), sira * boyut))
                    # Son sayfa kalan kayıtları taşır. Cümle hepsinin göründüğünü söyler.
                    self.assertEqual(govdeler[-1]["sayfalama"]["cumle"], cumle(liste, len(tam[alan]), len(tam[alan])))

    def test_suzgecsiz_aday_sayfasini_veritabani_kurar_dizin_okunmaz(self):
        """On binlerce adayda bütün satırlar okunmaz. Yanıt, dizinden kurulan yanıtla aynıdır."""
        for kullanici in (*ROLLER.values(), DIGER_ORTAK):
            for no, boyut in ((1, 3), (2, 3), (1, 100), (99, 3)):
                with patch.object(liste_sayfalari, "_aday_sayfasi", return_value=None):
                    dizinden = self.sayfa(kullanici, "aday", no, boyut)
                with patch.object(liste_sayfalari, "aday_suzgec_dizini", side_effect=AssertionError("dizin okundu")):
                    self.assertEqual(self.sayfa(kullanici, "aday", no, boyut), dizinden, (kullanici, no, boyut))

    def test_son_sayfadan_buyuk_sayfa_bos_liste_ve_dogru_toplam_doner(self):
        for liste, (yol, alan, *_rest) in LISTELER.items():
            toplam = len(self.tam(SAHIP, liste)[alan])
            govde = self.sayfa(SAHIP, liste, 99, 5)
            self.assertEqual(govde[alan], [], liste)
            self.assertEqual(
                govde["sayfalama"],
                {"sayfa": 99, "sayfa_boyutu": 5, "sayfa_sayisi": -(-toplam // 5), "toplam": toplam, "gorunen": toplam, "cumle": cumle(liste, toplam, toplam)},
            )

    def test_gecersiz_sayfa_ve_sayfa_boyutu_400_doner(self):
        for liste, (yol, *_rest) in LISTELER.items():
            for kullanici in (SAHIP, ORTAK):
                for sayfa in ("0", "-1", "bir", "1.5", ""):
                    self.assertEqual(self.al(kullanici, yol, sayfa=sayfa), (400, GECERSIZ_SAYFA), f"{liste} {sayfa!r}")
                for boyut in ("0", "201", "elli", ""):
                    self.assertEqual(self.al(kullanici, yol, sayfa="1", sayfa_boyutu=boyut), (400, GECERSIZ_BOYUT), f"{liste} {boyut!r}")
                self.assertEqual(self.al(kullanici, yol, sayfa_boyutu="50"), (400, BOYUT_TEK_BASINA), liste)
        # Eski hatalar değişmedi. Geçersiz durum yine `durum-gecersiz` kodunu döner.
        self.assertEqual(self.al(SAHIP, "crm/adaylar", durum="olmayan", sayfa="1")[1]["kod"], "durum-gecersiz")
        self.assertEqual(self.al(SAHIP, "crm/gorevler", durum="olmayan", sayfa="1")[1]["kod"], "durum-gecersiz")
        self.assertEqual(self.al(SAHIP, "crm/destek/talepler", kapsam="olmayan", sayfa="1")[1]["kod"], "kapsam-gecersiz")
        frappe.set_user("Guest")
        for yol, *_rest in LISTELER.values():
            durum, govde, _ = sinama.cagir("GET", yol, sorgu={"sayfa": "1"})
            self.assertEqual([yol, durum, govde["kod"]], [yol, 401, "oturum-yok"])

    def test_ortak_yalniz_kendi_kayitlarinin_sayfasini_ve_toplamini_alir(self):
        for liste, (yol, alan, *_rest) in LISTELER.items():
            proje = {k["kod"] for k in self.tam(SAHIP, liste)[alan]}
            ortak, _ = self.butun_sayfalar(ORTAK, liste, 4)
            diger, govdeler = self.butun_sayfalar(DIGER_ORTAK, liste, 4)
            kodlar, diger_kodlar = {k["kod"] for k in ortak}, {k["kod"] for k in diger}
            self.assertTrue(kodlar < proje and diger_kodlar < proje, liste)
            self.assertEqual(self.sayfa(ORTAK, liste, 1, 4)["sayfalama"]["toplam"], len(kodlar))
            self.assertEqual(govdeler[0]["sayfalama"]["toplam"], len(diger_kodlar))
            if liste != "talep":
                # İki ortağın kayıtları ayrıdır. Destek talebi iki ortağa da görünebilir.
                self.assertFalse(kodlar & diger_kodlar, liste)
        # Yönetim ekibinin üç rolü aynı sayfayı ve toplamı alır.
        for liste in LISTELER:
            sayfalar = [self.sayfa(k, liste, 2, 4) for k in (SAHIP, MUHASEBE, OPERASYON)]
            if liste == "talep":
                # Muhasebe talep atayamaz. Bu yüzden atanabilecek kişilerin listesi ona boş gelir.
                kisiler = [s.pop("sorumlular") for s in sayfalar]
                self.assertTrue(kisiler[0])
                self.assertEqual(kisiler, [kisiler[0], [], kisiler[0]])
            self.assertEqual(sayfalar[0], sayfalar[1], liste)
            self.assertEqual(sayfalar[0], sayfalar[2], liste)

    def test_ag_lideri_ekibinin_kayitlarini_da_sayfalar(self):
        if not satis_ekibi_var():
            self.skipTest("tradehub_core kurulu değil. Satış ekibi tablosu yok.")
        once = {liste: self.sayfa(LIDER, liste, 1, 4)["sayfalama"]["toplam"] for liste in LISTELER}
        frappe.set_user("Administrator")
        ekip = frappe.get_doc({"doctype": "Sales Team", "team_name": "Sayfa Ekibi", "leader": LIDER, "is_active": 1, "members": [{"agent": ORTAK}]})
        ekip.flags.ignore_validate = True
        ekip.insert(ignore_permissions=True)
        for liste, (yol, alan, *_rest) in LISTELER.items():
            tam = self.tam(LIDER, liste)[alan]
            sayfali, govdeler = self.butun_sayfalar(LIDER, liste, 4)
            self.assertEqual(sayfali, tam, liste)
            self.assertGreater(govdeler[0]["sayfalama"]["toplam"], once[liste], liste)
        self.assertEqual(self.sayfa(LIDER, "aday", 1, 4)["sayfalama"]["cumle"], "10 adayın 4 tanesi görünüyor.")


class TestSuzgecVeArama(ListeTesti):
    def ara(self, kayitlar_: list[dict], liste: str, metin: str) -> list[dict]:
        """Beklenen arama sonucu: metin alanlardan birinde geçiyorsa kayıt bulunur. Harfler Türkçe kurala göre eşlenir."""
        aranan = kucuk(metin.strip())
        return [k for k in kayitlar_ if any(aranan in kucuk(k[alan] or "") for alan in LISTELER[liste][4])]

    def test_arama_butun_kayitlarda_yapilir_sonra_sayfalanir(self):
        aramalar = {
            "aday": ("KILIÇ", "aydın", " an "), "firsat": ("AKIN", "paket", "ı"), "kisi": ("ege", "DEMİRTAŞ", "a"),
            "kurum": ("İSTANBUL", "mobilya", "a"), "gorev": ("ARAYIN", "akın", "teklif"), "talep": ("STOK", "tlp-000", "e"),
        }  # fmt: skip
        for kullanici in (SAHIP, ORTAK, LIDER):
            for liste, metinler in aramalar.items():
                alan = LISTELER[liste][1]
                tam = self.tam(kullanici, liste)
                for metin in metinler:
                    beklenen = self.ara(tam[alan], liste, metin)
                    # `ara` tek başına da gönderilir. O zaman bulunan bütün kayıtlar gelir ve `sayfalama` gelmez.
                    yalniz_arama = self.tam(kullanici, liste, ara=metin)
                    self.assertEqual(yalniz_arama[alan], beklenen, f"{kullanici} {liste} {metin!r}")
                    self.assertNotIn("sayfalama", yalniz_arama)
                    sayfali, govdeler = self.butun_sayfalar(kullanici, liste, 2, ara=metin)
                    self.assertEqual(sayfali, beklenen, f"{kullanici} {liste} {metin!r}")
                    self.assertEqual(govdeler[0]["sayfalama"]["toplam"], len(beklenen))
                    self.assertEqual(govdeler[0]["sayfalama"]["cumle"], cumle(liste, len(beklenen), 2))
        # Arama gerçekten daraltır ve gerçekten bulur.
        self.assertEqual([a["ad"] for a in self.tam(SAHIP, "aday", ara="KILIÇ")["adaylar"]], ["Seda Kılıç"])
        self.assertEqual(self.tam(SAHIP, "aday", ara="KİLİÇ")["adaylar"], [])
        self.assertEqual(self.sayfa(SAHIP, "aday", 1, ara="KİLİÇ")["sayfalama"]["toplam"], 0)
        self.assertEqual([k["kod"] for k in self.sayfa(SAHIP, "talep", 1, ara="tlp-0003")["talepler"]], ["TLP-0003"])

    def test_kutu_telefonu_epostayi_ve_kayit_kodunu_da_bulur(self):
        """Telefon boşluk, ayraç, baştaki sıfır ve ülke kodu farkından etkilenmez. Sayfalı ve sayfasız yanıt aynıdır."""

        def yazimlar(telefon: str) -> tuple:
            r = sayfalama.telefon_rakamlari(telefon)
            return r, f"0{r}", f"+90 {r[:3]} {r[3:6]} {r[6:]}", f"0 ({r[:3]}) {r[3:6]}-{r[6:]}", f"0090{r}", r[-4:]

        for kullanici in (SAHIP, ORTAK):
            for liste in ("aday", "kisi"):
                satirlar = self.tam(kullanici, liste)[LISTELER[liste][1]]
                kayit = next(k for k in satirlar if k["telefon"] and k["eposta"])
                for metin in (*yazimlar(kayit["telefon"]), kayit["eposta"].upper().replace("I", "i"), kayit["kod"], kayit["kod"].lower(), kayit["kod"][-4:]):
                    bulunan = [k["kod"] for k in self.tam(kullanici, liste, ara=metin)[LISTELER[liste][1]]]
                    self.assertIn(kayit["kod"], bulunan, f"{kullanici} {liste} {metin!r}")
                    sayfali, _ = self.butun_sayfalar(kullanici, liste, 5, ara=metin)
                    self.assertEqual([k["kod"] for k in sayfali], bulunan, f"{kullanici} {liste} {metin!r}")
                self.assertEqual([k["kod"] for k in self.tam(kullanici, liste, ara=kayit["kod"])[LISTELER[liste][1]]], [kayit["kod"]])
        # Fırsat kişisinin telefonuyla, görev bağlı kaydının telefonuyla ve koduyla bulunur.
        kisiler = {k["kod"]: k for k in self.tam(SAHIP, "kisi")["kisiler"]}
        firsat = next(f for f in self.tam(SAHIP, "firsat")["firsatlar"] if f["kisi_kodu"] and kisiler[f["kisi_kodu"]]["telefon"])
        adaylar = {a["kod"]: a for a in self.tam(SAHIP, "aday")["adaylar"]}
        gorev = next(g for g in self.tam(SAHIP, "gorev")["gorevler"] if g["kayit_turu"] == "aday" and adaylar[g["kayit_kodu"]]["telefon"])
        kurum = self.tam(SAHIP, "kurum")["kurumlar"][0]
        for liste, kayit, metinler in (
            ("firsat", firsat, (firsat["kod"], kisiler[firsat["kisi_kodu"]]["eposta"], *yazimlar(kisiler[firsat["kisi_kodu"]]["telefon"]))),
            ("gorev", gorev, (gorev["kod"], gorev["kayit_kodu"], *yazimlar(adaylar[gorev["kayit_kodu"]]["telefon"]))),
            ("kurum", kurum, (kurum["kod"], kurum["kod"].lower())),
        ):
            alan = LISTELER[liste][1]
            for metin in metinler:
                bulunan = [k["kod"] for k in self.tam(SAHIP, liste, ara=metin)[alan]]
                self.assertIn(kayit["kod"], bulunan, f"{liste} {metin!r}")
                sayfali, _ = self.butun_sayfalar(SAHIP, liste, 3, ara=metin)
                self.assertEqual([k["kod"] for k in sayfali], bulunan, f"{liste} {metin!r}")
        # Pano da aynı kutuyu kullanır.
        aday = next(a for a in adaylar.values() if a["telefon"])
        pano = self.govde(SAHIP, "crm/gruplar", liste="aday", ara=yazimlar(aday["telefon"])[1])
        self.assertIn(aday["kod"], [kod for g in pano["gruplar"] for kod in g["kayit_kodlari"]])

    def test_ortak_baskasinin_telefonuyla_ve_koduyla_kayit_bulamaz(self):
        gorunen = {a["kod"] for a in self.tam(ORTAK, "aday")["adaylar"]}
        baska = next(a for a in self.tam(SAHIP, "aday")["adaylar"] if a["kod"] not in gorunen and a["telefon"])
        for metin in (baska["telefon"], baska["kod"], baska["eposta"] or baska["ad"]):
            for liste in ("aday", "gorev"):
                self.assertEqual(self.sayfa(ORTAK, liste, 1, ara=metin)["sayfalama"]["toplam"], 0, f"{liste} {metin}")

    def test_bos_arama_arama_yok_demektir_ve_uzun_metin_kisaltilir(self):
        for liste, (yol, alan, *_rest) in LISTELER.items():
            tam = self.tam(SAHIP, liste)[alan]
            self.assertEqual(self.tam(SAHIP, liste, ara="   ")[alan], tam, liste)
            self.assertEqual(self.sayfa(SAHIP, liste, 1, 200, ara="")[alan], tam, liste)
            self.assertEqual(self.al(SAHIP, yol, sayfa="1", ara="x" * 500)[0], 200, liste)

    def test_hic_kayit_bulunmazsa_cumle_bunu_soyler(self):
        for liste, (yol, alan, yalin, *_rest) in LISTELER.items():
            govde = self.sayfa(SAHIP, liste, 1, ara="hiçbirkayıttayok")
            self.assertEqual(govde[alan], [], liste)
            self.assertEqual(
                govde["sayfalama"],
                {"sayfa": 1, "sayfa_boyutu": 50, "sayfa_sayisi": 1, "toplam": 0, "gorunen": 0, "cumle": f"Gösterilecek {yalin} yok."},
            )

    def test_arama_metni_sorguya_yazilmaz(self):
        """Tırnak, yüzde işareti ve SQL parçası taşıyan metin hata vermez ve hiçbir kaydı sızdırmaz."""
        for metin in ("' or 1=1 --", "%", "_", '"; drop table `tabCRM Lead`; --', "\\", "a%' or 'a'='a"):
            for liste, (yol, alan, *_rest) in LISTELER.items():
                beklenen = self.ara(self.tam(ORTAK, liste)[alan], liste, metin)
                govde = self.sayfa(ORTAK, liste, 1, 200, ara=metin)
                self.assertEqual(govde[alan], beklenen, f"{liste} {metin!r}")
        self.assertEqual(len(self.tam(SAHIP, "aday")["adaylar"]), 12)

    def test_aday_durumu_suzulur_sonra_sayfalanir_ozet_sayfaya_bagli_degildir(self):
        tam = self.tam(SAHIP, "aday")
        for durum in ("yeni", "gorusuluyor", "uygun", "kayip", "donustu"):
            beklenen = [a for a in tam["adaylar"] if a["durum"] == durum]
            sayfali, govdeler = self.butun_sayfalar(SAHIP, "aday", 2, durum=durum)
            self.assertEqual(sayfali, beklenen, durum)
            self.assertEqual([g["sayfalama"]["toplam"] for g in govdeler], [len(beklenen)] * len(govdeler))
            self.assertTrue(all(g["ozet"] == tam["ozet"] for g in govdeler), durum)
            # Süzgeç, arama ve sayfa birlikte çalışır. Toplam süzülen toplamdır.
            aranan = self.ara(beklenen, "aday", "a")
            govde = self.sayfa(SAHIP, "aday", 1, 1, durum=durum, ara="a")
            self.assertEqual([govde["adaylar"], govde["sayfalama"]["toplam"], govde["ozet"]], [aranan[:1], len(aranan), tam["ozet"]], durum)
        self.assertGreater(tam["ozet"]["toplam"], 0)

    def test_gorev_durumu_suzulur_sonra_sayfalanir(self):
        tam = self.tam(ORTAK, "gorev")
        for durum in ("acik", "tamamlandi"):
            beklenen = [g for g in tam["gorevler"] if g["durum"] == durum]
            sayfali, govdeler = self.butun_sayfalar(ORTAK, "gorev", 3, durum=durum)
            self.assertEqual(sayfali, beklenen, durum)
            self.assertEqual(govdeler[0]["sayfalama"]["toplam"], len(beklenen))
            self.assertEqual(govdeler[0]["ozet"], tam["ozet"])
        self.assertEqual(self.sayfa(ORTAK, "gorev", 1, 3, durum="tamamlandi")["sayfalama"]["cumle"], "1 görev görünüyor.")
        # Görevler güne, günler eşitse koda göre sıralıdır.
        sira = [(g["bitis_tarihi"], g["kod"]) for g in tam["gorevler"]]
        self.assertEqual(sira, sorted(sira))

    def test_firsat_asamalari_aramaya_uyar_ozet_uymaz_ikisi_de_sayfaya_bagli_degildir(self):
        tam = self.tam(SAHIP, "firsat")
        govde = self.sayfa(SAHIP, "firsat", 2, 3, ara="paket")
        uyan = self.ara(tam["firsatlar"], "firsat", "paket")
        self.assertEqual(govde["ozet"], tam["ozet"])
        self.assertEqual({a["kod"]: a["firsat_sayisi"] for a in govde["asamalar"]}, {a["kod"]: len([f for f in uyan if f["asama"] == a["kod"]]) for a in tam["asamalar"]})
        self.assertEqual(self.tam(SAHIP, "firsat", ara="paket")["asamalar"], govde["asamalar"])
        self.assertEqual(govde["firsatlar"], self.ara(tam["firsatlar"], "firsat", "paket")[3:6])
        self.assertEqual(self.sayfa(SAHIP, "firsat", 2, 3)["asamalar"], tam["asamalar"])

    def test_destek_talebinde_suzgecler_sayfayla_birlikte_calisir(self):
        tam = self.tam(SAHIP, "talep")
        for sorgu in ({"kapsam": "atanmamis"}, {"kapsam": "benim"}, {"durum": "acik"}, {"oncelik": "yuksek"}, {"durum": "acik", "oncelik": "yuksek", "ara": "stok"}):
            beklenen = self.tam(SAHIP, "talep", **sorgu)
            sayfali, govdeler = self.butun_sayfalar(SAHIP, "talep", 2, **sorgu)
            self.assertEqual(sayfali, beklenen["talepler"], sorgu)
            for govde in govdeler:
                # Özet görünen bütün talepleri sayar. Durum sayıları süzgeçten ve aramadan geçen bütün talepleri sayar.
                self.assertEqual([govde["ozet"], govde["durumlar"]], [tam["ozet"], beklenen["durumlar"]], sorgu)
                self.assertEqual(govde["sayfalama"]["toplam"], len(beklenen["talepler"]))
        ortak = self.sayfa(ORTAK, "talep", 1, 3, kapsam="benim")
        self.assertEqual(ortak["sayfalama"]["toplam"], len(self.tam(ORTAK, "talep", kapsam="benim")["talepler"]))

    def test_gorulemeyen_kurumun_adi_aramada_bulunmaz(self):
        """Kullanıcı bir kurumu göremiyorsa o kurumun adı `kurum_adi` alanında gelmez. Arama da o adı bulmaz."""
        # Başka ortağın kurumu: Bozkurt Yapı. Ortağın bir kişisi o kuruma bağlanır.
        frappe.set_user("Administrator")
        kurum = frappe.db.get_value("CRM Organization", {"organization_name": "Bozkurt Yapı"}, "name")
        self.assertTrue(kurum)
        kisi = self.tam(ORTAK, "kisi")["kisiler"][0]
        frappe.db.set_value("Contact", {"sp_kod": kisi["kod"]}, "company_name", kurum, update_modified=False)
        ortak = self.sayfa(ORTAK, "kisi", 1, 200, ara="bozkurt")
        self.assertEqual([ortak["kisiler"], ortak["sayfalama"]["toplam"]], [[], 0])
        self.assertEqual(self.tam(ORTAK, "kisi", ara="bozkurt")["kisiler"], [])
        satir = next(k for k in self.sayfa(ORTAK, "kisi", 1, 200)["kisiler"] if k["kod"] == kisi["kod"])
        self.assertIsNone(satir["kurum_adi"])
        # Yönetim ekibi kurumu görür. Aynı arama kişiyi bulur.
        sahip = self.sayfa(SAHIP, "kisi", 1, 200, ara="bozkurt")
        self.assertIn(kisi["kod"], [k["kod"] for k in sahip["kisiler"]])


class TestSayfaYalitimi(ListeYardimcisi, YalitimTesti):
    """Proje yalıtımı: başka projenin kaydı listeye, toplama ve aramaya girmez. İki yönde, bütün rollerde denenir."""

    def al(self, kullanici: str, yol: str, /, **sorgu):
        return self.istek(kullanici, "GET", yol, sorgu=sorgu or None)

    def govde(self, kullanici: str, yol: str, /, **sorgu) -> dict:
        durum, govde = self.al(kullanici, yol, **sorgu)
        self.assertEqual(durum, 200, f"{kullanici} {yol} {sorgu}: {govde}")
        return govde

    def test_oteki_projenin_kaydi_listeye_toplama_ve_aramaya_girmez(self):
        ekip = sinama.ikinci_proje_ekibini_kur()
        istoc_kullanicilari = (SAHIP, MUHASEBE, OPERASYON, LIDER, ORTAK)
        # Örnek verinin sayıları. Varsayılan proje ayarı testte yoktur: sorumlusu profilsiz olan bir kişi hiçbir projeye görünmez.
        ornek_toplamlar = {"aday": 12, "firsat": 10, "kisi": 11, "kurum": 9, "gorev": 14}
        for liste, (yol, alan, yalin, *_rest) in LISTELER.items():
            # Birinci projenin kullanıcısı ikinci projenin gizli kaydını arar: hiçbir kayıt ve sıfır toplam.
            for kullanici in istoc_kullanicilari:
                for metin in (GIZLI, "segika", "Marmara"):
                    govde = self.sayfa(kullanici, liste, 1, 200, ara=metin)
                    self.assertEqual([govde[alan], govde["sayfalama"]["toplam"]], [[], 0], f"{kullanici} {liste} {metin}")
                    self.assertEqual(govde["sayfalama"]["cumle"], f"Gösterilecek {yalin} yok.")
                    self.assertEqual(self.tam(kullanici, liste, ara=metin)[alan], [])
                sayfali, govdeler = self.butun_sayfalar(kullanici, liste, 5)
                self.assertNotIn(GIZLI, json.dumps(govdeler, ensure_ascii=False), f"{kullanici} {liste}")
            # Birinci projenin toplamı ikinci projenin eklediği kayıtlarla değişmez.
            if liste in ornek_toplamlar:
                self.assertEqual(self.sayfa(SAHIP, liste, 1, 5)["sayfalama"]["toplam"], ornek_toplamlar[liste], liste)
            # İkinci projenin kullanıcısı birinci projenin kaydını arar: hiçbir kayıt ve sıfır toplam.
            for rol, kullanici in ekip.items():
                for metin in ("Akın", "Mehmet", "Stok", "ADY-0001", "arayın"):
                    govde = self.sayfa(kullanici, liste, 1, 200, ara=metin)
                    self.assertEqual([govde[alan], govde["sayfalama"]["toplam"]], [[], 0], f"{rol} {liste} {metin}")
                sayfali, govdeler = self.butun_sayfalar(kullanici, liste, 5)
                metin = json.dumps(govdeler, ensure_ascii=False)
                for iz in ("Akın Mobilya", "Mehmet Öztürk", "Selin Akın", "Stok ekranı", "istoc-cozum"):
                    self.assertNotIn(iz, metin, f"{rol} {liste}: {iz}")

    def test_ikinci_projenin_kullanicilari_kendi_kayitlarini_sayfa_sayfa_gorur(self):
        ortak, sahip = self.ikinci["ortak"], self.ikinci["sahip"]
        for liste, (yol, alan, *_rest) in LISTELER.items():
            for kullanici in (sahip, ortak):
                tam = self.tam(kullanici, liste)[alan]
                sayfali, govdeler = self.butun_sayfalar(kullanici, liste, 1)
                self.assertEqual(sayfali, tam, f"{kullanici} {liste}")
                self.assertEqual(govdeler[0]["sayfalama"]["toplam"], len(tam))
                bulunan = self.sayfa(kullanici, liste, 1, 200, ara=GIZLI)
                self.assertGreater(bulunan["sayfalama"]["toplam"], 0, f"{kullanici} {liste}")
        # Gizli adayın toplamı yalnız ikinci projede sayılır: iki aday eklendi.
        self.assertEqual(self.sayfa(sahip, "aday", 1, 200, ara=GIZLI)["sayfalama"]["cumle"], "2 adayın hepsi görünüyor.")
