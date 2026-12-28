"""Toplu işlemin testleri.

Kabul cümlesi: Yönetici işten ayrılan temsilcinin adaylarını tek işlemle başka temsilciye devreder.
Değişmeyen kaydın nedenini okur. Yetki ve sürüm denetimi tekil işlemle aynıdır.
"""

import json
from unittest.mock import patch

import frappe

from sales_partner_core.crm import destek, toplu_islem
from sales_partner_core.crm.test_ayar_yalitimi import AyarYalitimTesti
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, OPERASYON, ORTAK, SAHIP

YOL = "crm/toplu-islemler"
ORTAK_KODU, LIDER_KODU = "istoc-cozum-05", "istoc-cozum-02"


class TopluTesti(AyarYalitimTesti):
    def setUp(self):
        super().setUp()
        frappe.db.delete(toplu_islem.TABLO)
        frappe.db.delete("SP CRM Bildirim")

    def adaylar(self, kullanici: str, **sorgu) -> list[dict]:
        return self.al(kullanici, "crm/adaylar", sorgu)["adaylar"]

    def govde(self, adaylar: list[dict], islem="devret", **degerler) -> dict:
        return {"kayit_turu": "aday", "islem": islem, "degerler": degerler, "kayitlar": [{"kod": a["kod"], "surum": a["surum"]} for a in adaylar]}

    def yap(self, kullanici: str, govde: dict) -> dict:
        return self.ekle(kullanici, YOL, govde)

    def acik(self, kullanici: str, sayi: int) -> list[dict]:
        return [a for a in self.adaylar(kullanici) if a["durum"] == "yeni" and a["arama"] != "aramayin"][:sayi]


class TestTopluDevir(TopluTesti):
    def baskasi(self) -> str:
        return next(s["kod"] for s in self.al(SAHIP, "crm/sorumlular")["sorumlular"] if s["kod"] != ORTAK_KODU)

    def test_secilen_adaylar_devredilir_ve_yeni_temsilci_tek_bildirim_alir(self):
        secilen = [a for a in self.adaylar(SAHIP) if a["sahip_kodu"] != ORTAK_KODU][:3]
        self.assertGreater(len(secilen), 1)
        sonuc = self.yap(SAHIP, self.govde(secilen, sahip_kodu=ORTAK_KODU))
        self.assertEqual([sonuc[a] for a in ("durum", "toplam", "islenen", "yapilan", "degismeyen")], ["bitti", len(secilen), len(secilen), len(secilen), 0])
        yeni = {a["kod"] for a in self.adaylar(ORTAK)}
        self.assertLessEqual({a["kod"] for a in secilen}, yeni)
        bildirimler = [b for b in self.al(ORTAK, "crm/bildirimler")["okunmamis"] if "atadı" in b["cumle"]]
        self.assertEqual(len(bildirimler), 1)
        self.assertIn(f"size {len(secilen)} aday atadı.", bildirimler[0]["cumle"])
        cumleler = [k["cumle"] for k in self.al(SAHIP, "crm/denetim-kaydi")["kayitlar"]]
        self.assertIn(f"{len(secilen)} adayı topluca", cumleler[0])
        self.assertEqual(sum("adlı sorumluya atadı." in c and "topluca" not in c for c in cumleler[: len(secilen) + 1]), len(secilen))

    def test_frappe_kayit_basina_bildirim_gondermez_tekil_devir_gonderir(self):
        a, b = [x for x in self.adaylar(SAHIP) if x["sahip_kodu"] != ORTAK_KODU][:2]
        frappe.db.delete("Notification Log")
        self.yap(SAHIP, self.govde([a], sahip_kodu=ORTAK_KODU))
        self.assertEqual(frappe.db.count("Notification Log"), 0)
        self.assertEqual(self.istek(SAHIP, "PATCH", f"crm/adaylar/{b['kod']}", {"sahip_kodu": ORTAK_KODU, "surum": b["surum"]})[0], 200)
        self.assertEqual(frappe.db.count("Notification Log"), 1)

    def test_degismeyen_kaydin_nedeni_yazar_ve_otekiler_degisir(self):
        hedef = self.baskasi()
        a, eski, ayni = [x for x in self.adaylar(SAHIP) if x["sahip_kodu"] == ORTAK_KODU][:3]
        self.istek(SAHIP, "PATCH", f"crm/adaylar/{ayni['kod']}", {"sahip_kodu": hedef, "surum": ayni["surum"]})
        ayni = next(x for x in self.adaylar(SAHIP) if x["kod"] == ayni["kod"])
        govde = self.govde([a, {**eski, "surum": "2020-01-01 00:00:00"}, ayni, {"kod": "ADY-9999", "surum": "1"}], sahip_kodu=hedef)
        sonuc = self.yap(SAHIP, govde)
        self.assertEqual([sonuc["yapilan"], sonuc["degismeyen"]], [1, 3])
        nedenler = {k["kod"]: k["neden"] for k in sonuc["degismeyenler"]}
        self.assertEqual(nedenler[ayni["kod"]], "Aday zaten bu temsilcide.")
        self.assertEqual(nedenler["ADY-9999"], "Kayıt bulunamadı ya da bu kaydı göremiyorsunuz.")
        self.assertIn("değişti", nedenler[eski["kod"]])
        self.assertEqual({k["kod"]: k["ad"] for k in sonuc["degismeyenler"]}[eski["kod"]], eski["ad"])
        sahipler = {x["kod"]: x["sahip_kodu"] for x in self.adaylar(SAHIP)}
        self.assertEqual([sahipler[a["kod"]], sahipler[eski["kod"]]], [hedef, ORTAK_KODU])

    def test_filtreye_uyan_hepsi_arka_planda_degisir(self):
        hedef = self.baskasi()
        toplam = len([a for a in self.adaylar(SAHIP) if a["sahip_kodu"] == ORTAK_KODU])
        sahip_adi = next(a["sahip_adi"] for a in self.adaylar(SAHIP) if a["sahip_kodu"] == ORTAK_KODU)
        kosul = json.dumps({"bag": "ve", "kurallar": [{"alan": "sahip_adi", "islem": "biri", "deger": [sahip_adi]}]}, ensure_ascii=False)
        govde = {"kayit_turu": "aday", "islem": "devret", "degerler": {"sahip_kodu": hedef}, "suzgec": {"kosul": kosul}, "beklenen_sayi": toplam}
        self.assertEqual(self.hata(self.istek(SAHIP, "POST", YOL, {**govde, "beklenen_sayi": toplam + 1}))[:2], [409, "secim-degisti"])
        with patch.object(toplu_islem, "ISTEK_SINIRI", 1), patch.object(frappe, "enqueue") as sira:
            isi = self.yap(SAHIP, govde)
            self.assertEqual([isi["durum"], isi["toplam"], isi["islenen"]], ["sirada", toplam, 0])
            self.assertEqual(sira.call_args.kwargs["kod"], isi["kod"])
            # İş sürerken ikinci iş başlamaz ve sonuç kapanmaz.
            self.assertEqual(self.hata(self.istek(SAHIP, "POST", YOL, govde))[:2], [409, "is-suruyor"])
            self.assertEqual(self.hata(self.istek(SAHIP, "POST", f"{YOL}/{isi['kod']}/kapat"))[:2], [409, "is-suruyor"])
            frappe.set_user("Administrator")
            with patch.object(toplu_islem, "_kesinlestir") as kesin, patch.object(toplu_islem, "OBEK", 2):
                toplu_islem.calistir(isi["kod"])
            self.assertGreater(kesin.call_count, 2)
        biten = self.al(SAHIP, f"{YOL}/{isi['kod']}")
        self.assertEqual([biten["durum"], biten["yapilan"]], ["bitti", toplam])
        self.assertEqual([a for a in self.adaylar(SAHIP) if a["sahip_kodu"] == ORTAK_KODU], [])
        # Biten iş yeniden çalışmaz.
        toplu_islem.calistir(isi["kod"])
        self.assertEqual(self.al(SAHIP, f"{YOL}/{isi['kod']}"), biten)

    def test_yarida_kalan_is_acik_durumla_kalir(self):
        with patch.object(toplu_islem, "ISTEK_SINIRI", 1), patch.object(frappe, "enqueue"):
            toplam = len(self.adaylar(SAHIP))
            isi = self.yap(SAHIP, {"kayit_turu": "aday", "islem": "devret", "degerler": {"sahip_kodu": ORTAK_KODU}, "suzgec": {}, "beklenen_sayi": toplam})
        geri_al = frappe.db.rollback
        with (
            patch.object(toplu_islem, "_kesinlestir"),
            patch.object(toplu_islem, "_yurut", side_effect=RuntimeError("deneme")),
            patch.object(frappe.db, "rollback", side_effect=lambda **k: geri_al(**k) if k else None),
        ):
            toplu_islem.calistir(isi["kod"])
        self.assertEqual(self.al(SAHIP, f"{YOL}/{isi['kod']}")["durum"], "yarim")
        frappe.db.sql(f"update `tab{toplu_islem.TABLO}` set durum='suruyor', modified=date_sub(modified, interval 11 minute)")
        self.assertEqual(self.al(SAHIP, f"{YOL}/{isi['kod']}")["durum"], "yarim")

    def test_kuyrukta_uzun_bekleyen_is_yarim_gorunmez(self):
        with patch.object(toplu_islem, "ISTEK_SINIRI", 1), patch.object(frappe, "enqueue"):
            toplam = len(self.adaylar(SAHIP))
            isi = self.yap(SAHIP, {"kayit_turu": "aday", "islem": "devret", "degerler": {"sahip_kodu": ORTAK_KODU}, "suzgec": {}, "beklenen_sayi": toplam})
        frappe.db.sql(f"update `tab{toplu_islem.TABLO}` set modified=date_sub(modified, interval 11 minute)")
        with patch.object(toplu_islem, "_kuyrukta", return_value=True):
            self.assertEqual(self.al(SAHIP, f"{YOL}/{isi['kod']}")["durum"], "sirada")
            self.assertEqual(self.hata(self.istek(SAHIP, "POST", f"{YOL}/{isi['kod']}/kapat"))[:2], [409, "is-suruyor"])
        with patch.object(toplu_islem, "_kuyrukta", return_value=False):
            self.assertEqual(self.al(SAHIP, f"{YOL}/{isi['kod']}")["durum"], "yarim")

    def test_yetki_tekil_islemle_aynidir(self):
        secilen = self.adaylar(ORTAK)[:1]
        for kullanici, durum in ((ORTAK, 403), (LIDER, 403), (MUHASEBE, 403), ("Guest", 401)):
            self.assertEqual(self.istek(kullanici, "POST", YOL, self.govde(secilen, sahip_kodu=LIDER_KODU))[0], durum, kullanici)
        self.assertEqual(self.yap(OPERASYON, self.govde(secilen, sahip_kodu=self.baskasi()))["yapilan"], 1)

    def test_oteki_projenin_adayi_ve_temsilcisi_secilemez(self):
        gizli = self.ekle(self.ortak2, "crm/adaylar", {"alanlar": {"ad": "Segikagizli Kişi", "kurum_adi": "Segikagizli", "telefon": "+90 555 777 88 99", "kaynak": "fuar"}})["aday"]
        sonuc = self.yap(SAHIP, self.govde([gizli], sahip_kodu=ORTAK_KODU))
        self.assertEqual([sonuc["yapilan"], sonuc["degismeyenler"][0]["ad"]], [0, None])
        baska = self.al(self.sahip2, "crm/sorumlular")["sorumlular"][0]["kod"]
        self.assertEqual(self.hata(self.istek(SAHIP, "POST", YOL, self.govde(self.adaylar(SAHIP)[:1], sahip_kodu=baska)))[:2], [400, "sorumlu-gecersiz"])
        self.assertEqual(self.istek(self.sahip2, "GET", f"{YOL}/{sonuc['kod']}")[0], 404)
        self.assertEqual(self.istek(OPERASYON, "GET", f"{YOL}/{sonuc['kod']}")[0], 404)

    def test_sonuc_kapatilana_kadar_listede_kalir(self):
        sonuc = self.yap(SAHIP, self.govde(self.adaylar(SAHIP)[:1], sahip_kodu=ORTAK_KODU))
        self.assertEqual([i["kod"] for i in self.al(SAHIP, YOL)["islemler"]], [sonuc["kod"]])
        durum, yanit = self.istek(SAHIP, "POST", f"{YOL}/{sonuc['kod']}/kapat")
        self.assertEqual([durum, yanit], [200, {"islemler": []}])

    def test_gecersiz_istek(self):
        a = self.adaylar(SAHIP)[:1]
        tam = self.govde(a, sahip_kodu=ORTAK_KODU)
        cok = {**tam, "kayitlar": tam["kayitlar"] * (toplu_islem.ISTEK_SINIRI + 1)}
        for govde, kod in (
            (None, "islem-gecersiz"),
            ({**tam, "kayit_turu": "urun"}, "islem-gecersiz"),
            ({**tam, "islem": "asama"}, "islem-gecersiz"),
            ({**tam, "kayitlar": []}, "alan-gecersiz"),
            ({**tam, "kayitlar": [{"kod": "ADY-0001"}]}, "alan-gecersiz"),
            ({**tam, "suzgec": {}}, "alan-gecersiz"),
            (cok, "secim-cok"),
            ({**tam, "degerler": {"sahip_kodu": "yok"}}, "sorumlu-gecersiz"),
        ):
            durum, yanit = self.istek(SAHIP, "POST", YOL, govde)
            self.assertEqual([durum, yanit["kod"]], [400, kod], govde and govde.get("islem"))


class TestTopluDurum(TopluTesti):
    def test_ortak_kendi_adaylarinin_durumunu_degistirir(self):
        secilen = self.acik(ORTAK, 2)
        self.assertEqual(len(secilen), 2)
        sonuc = self.yap(ORTAK, self.govde(secilen, "durum", grup="arama", durum="acmadi"))
        self.assertEqual([sonuc["yapilan"], sonuc["degismeyen"]], [2, 0])
        self.assertIn("Arama", sonuc["hedef"])
        durumlar = {a["kod"]: a["arama"] for a in self.adaylar(ORTAK)}
        self.assertEqual({durumlar[a["kod"]] for a in secilen}, {"acmadi"})

    def test_aramayin_diyen_musteri_degismez(self):
        a, engelli = self.acik(ORTAK, 2)
        self.yap(ORTAK, self.govde([engelli], "durum", grup="arama", durum="aramayin"))
        guncel = {x["kod"]: x for x in self.adaylar(ORTAK)}
        sonuc = self.yap(ORTAK, self.govde([guncel[a["kod"]], guncel[engelli["kod"]]], "durum", grup="arama", durum="gorusuldu"))
        self.assertEqual([sonuc["yapilan"], sonuc["degismeyenler"][0]["kod"]], [1, engelli["kod"]])
        self.assertIn("aranmak istemiyor", sonuc["degismeyenler"][0]["neden"])

    def test_randevu_ve_eksik_bilgi_topluca_kabul_edilmez(self):
        secilen = self.acik(ORTAK, 1)
        for degerler, kod in (
            ({"grup": "tanisma", "durum": "planlandi", "cevaplar": {"tarih": "2099-01-01", "saat": "10:00"}}, "toplu-olmaz"),
            ({"grup": "arama", "durum": "yok"}, "durum-gecersiz"),
            ({"grup": "eposta_durumu", "durum": "yanitladi"}, "durum-gecersiz"),
            ({"grup": "arama", "durum": "acmadi", "cevaplar": {"telefon": "+90 555 000 00 00"}}, "toplu-olmaz"),
            ({"grup": "arama", "durum": "acmadi", "cevaplar": {"neden": "x"}}, "alan-gecersiz"),
        ):
            durum, yanit = self.istek(ORTAK, "POST", YOL, self.govde(secilen, "durum", **degerler))
            self.assertEqual([durum, yanit["kod"]], [400, kod], degerler)

    def test_firsatlarin_asamasi_topluca_degisir(self):
        firsatlar = [f for f in self.al(ORTAK, "crm/firsatlar")["firsatlar"] if f["asama"] not in ("kazanildi", "kaybedildi")][:2]
        govde = {**self.govde(firsatlar, "asama", asama="kaybedildi"), "kayit_turu": "firsat"}
        self.assertEqual(self.hata(self.istek(ORTAK, "POST", YOL, govde))[:2], [400, "kayip-nedeni-gerekli"])
        govde["degerler"]["kayip_nedeni"] = "diger"
        self.assertEqual(self.yap(ORTAK, govde)["yapilan"], len(firsatlar))
        self.assertEqual({f["asama"] for f in self.al(ORTAK, "crm/firsatlar")["firsatlar"] if f["kod"] in {x["kod"] for x in firsatlar}}, {"kaybedildi"})
        toplam = len(self.al(ORTAK, "crm/firsatlar", {"ara": firsatlar[0]["kod"]})["firsatlar"])
        govde = {"kayit_turu": "firsat", "islem": "asama", "degerler": {"asama": "gorusme"}, "suzgec": {"ara": firsatlar[0]["kod"]}, "beklenen_sayi": toplam}
        self.assertEqual(self.yap(ORTAK, govde)["yapilan"], toplam)


class TestTopluTalep(TopluTesti):
    """Yönetici seçilen destek taleplerini tek işlemle başka sorumluya verir. İzin tekil atamayla aynıdır."""

    def setUp(self):
        super().setUp()
        if not destek.kurulu():
            self.skipTest("Frappe Helpdesk kurulu değil.")
        self.talepler = {t["kod"]: t for t in self.liste(SAHIP)["talepler"]}

    def liste(self, kullanici: str, **sorgu) -> dict:
        return self.al(kullanici, "crm/destek/talepler", sorgu)

    def talep_govdesi(self, *kodlar: str, sorumlu: str) -> dict:
        return {**self.govde([self.talepler[k] for k in kodlar], sahip_kodu=sorumlu), "kayit_turu": "talep"}

    def sorumlu(self, haric: str = ORTAK_KODU) -> dict:
        return next(s for s in self.liste(SAHIP)["sorumlular"] if s["kod"] != haric)

    def test_secilen_talepler_atanir_yeni_sorumlu_tek_bildirim_alir(self):
        kodlar = [k for k, t in self.talepler.items() if t["sorumlu_kodu"] != ORTAK_KODU][:3]
        self.assertGreater(len(kodlar), 1)
        frappe.db.delete("Notification Log")
        govde = self.talep_govdesi(*kodlar, sorumlu=ORTAK_KODU)
        sonuc = self.yap(SAHIP, govde)
        self.assertEqual([sonuc[a] for a in ("kayit_turu", "durum", "yapilan", "degismeyen")], ["talep", "bitti", len(kodlar), 0])
        son = {t["kod"]: t["sorumlu_kodu"] for t in self.liste(SAHIP)["talepler"]}
        self.assertEqual({son[k] for k in kodlar}, {ORTAK_KODU})
        bildirimler = [b for b in self.al(ORTAK, "crm/bildirimler")["okunmamis"] if "atadı" in b["cumle"]]
        self.assertEqual([b["kayit_turu"] for b in bildirimler], ["talep"])
        self.assertIn(f"size {len(kodlar)} destek talebi atadı.", bildirimler[0]["cumle"])
        self.assertEqual(frappe.db.count("Notification Log"), 0)
        cumleler = [k["cumle"] for k in self.al(SAHIP, "crm/denetim-kaydi")["kayitlar"]]
        self.assertIn(f"{len(kodlar)} destek talebini topluca", cumleler[0])
        # Her talebin akışına tekil atamadaki olay yazılır.
        self.assertIn("adlı kişiye atadı.", self.al(SAHIP, f"crm/destek/talepler/{kodlar[0]}")["akis"][-1]["metin"])
        # İkinci basış hiçbir talebi değiştirmez ve ikinci bildirim yazmaz.
        tekrar = self.yap(SAHIP, govde)
        self.assertEqual([tekrar["yapilan"], tekrar["nedenler"][0]["neden"]], [0, "Talep zaten bu kişide."])
        self.assertEqual(len([b for b in self.al(ORTAK, "crm/bildirimler")["okunmamis"] if "atadı" in b["cumle"]]), 1)

    def test_personele_de_atanir_ve_eski_surum_degismez(self):
        personel = next(s for s in self.liste(SAHIP)["sorumlular"] if s["kod"].startswith("personel:"))
        a, eski = [k for k, t in self.talepler.items() if t["sorumlu_kodu"] == ORTAK_KODU][:2]
        govde = self.talep_govdesi(a, eski, sorumlu=personel["kod"])
        govde["kayitlar"][1]["surum"] = "2020-01-01 00:00:00"
        govde["kayitlar"].append({"kod": "TLP-9999", "surum": "1"})
        sonuc = self.yap(SAHIP, govde)
        self.assertEqual([sonuc["yapilan"], sonuc["hedef"]], [1, personel["ad"]])
        nedenler = {k["kod"]: k for k in sonuc["degismeyenler"]}
        self.assertIn("değişti", nedenler[eski]["neden"])
        self.assertEqual([nedenler[eski]["ad"], nedenler["TLP-9999"]["ad"]], [self.talepler[eski]["konu"], None])
        self.assertEqual(nedenler["TLP-9999"]["neden"], "Kayıt bulunamadı ya da bu kaydı göremiyorsunuz.")

    def test_yetki_tekil_atamayla_aynidir(self):
        kod = next(k for k, t in self.talepler.items() if t["sorumlu_kodu"] == ORTAK_KODU)
        govde = self.talep_govdesi(kod, sorumlu=self.sorumlu()["kod"])
        for kullanici, durum in ((ORTAK, 403), (MUHASEBE, 403), ("Guest", 401)):
            tekil = self.istek(kullanici, "PATCH", f"crm/destek/talepler/{kod}", {"sorumlu_kodu": ORTAK_KODU, "surum": self.talepler[kod]["surum"]})
            self.assertEqual([self.istek(kullanici, "POST", YOL, govde)[0], tekil[0]], [durum, durum], kullanici)
        self.assertEqual([self.liste(k)["sorumlular"] for k in (ORTAK, MUHASEBE)], [[], []])
        # Ağ liderinin listesinde yalnız kendisi ve ekibi vardır. Göremediği talep değişmez.
        lider = self.liste(LIDER)["sorumlular"]
        self.assertEqual(len(lider), 1)
        self.assertEqual(self.yap(LIDER, self.talep_govdesi(kod, sorumlu=lider[0]["kod"]))["yapilan"], 0)
        self.assertEqual(self.yap(OPERASYON, govde)["yapilan"], 1)

    def test_oteki_projenin_talebi_ve_kisisi_secilemez(self):
        alanlar = {"konu": "Segikagizli talep", "aciklama": "Deneme.", "kategori": "satis-oncesi", "musteri_eposta": "gizli@ornek.test"}
        durum, yanit = self.istek(self.sahip2, "POST", "crm/destek/talepler", {"alanlar": alanlar})
        self.assertEqual(durum, 201, yanit)
        gizli = yanit["talep"]
        govde = {**self.govde([gizli], sahip_kodu=ORTAK_KODU), "kayit_turu": "talep"}
        sonuc = self.yap(SAHIP, govde)
        self.assertEqual([sonuc["yapilan"], sonuc["degismeyenler"][0]["ad"]], [0, None])
        baska = self.liste(self.sahip2)["sorumlular"][0]["kod"]
        kod = next(iter(self.talepler))
        self.assertEqual(self.hata(self.istek(SAHIP, "POST", YOL, self.talep_govdesi(kod, sorumlu=baska)))[:2], [400, "sorumlu-gecersiz"])

    def test_filtreye_uyan_hepsi_listenin_suzgecleriyle_secilir(self):
        hedef = self.sorumlu()["kod"]
        sorgu = {"kapsam": "atanmamis"}
        toplam = len(self.liste(SAHIP, **sorgu)["talepler"])
        govde = {"kayit_turu": "talep", "islem": "devret", "degerler": {"sahip_kodu": hedef}, "suzgec": sorgu, "beklenen_sayi": toplam}
        self.assertGreater(toplam, 0)
        self.assertEqual(self.hata(self.istek(SAHIP, "POST", YOL, {**govde, "beklenen_sayi": toplam + 1}))[:2], [409, "secim-degisti"])
        self.assertEqual(self.istek(SAHIP, "POST", YOL, {**govde, "suzgec": {"adim": "x"}})[0], 400)
        with patch.object(toplu_islem, "ISTEK_SINIRI", 0), patch.object(frappe, "enqueue"):
            isi = self.yap(SAHIP, govde)
        self.assertEqual(isi["durum"], "sirada")
        frappe.set_user("Administrator")
        with patch.object(toplu_islem, "_kesinlestir"):
            toplu_islem.calistir(isi["kod"])
        self.assertEqual(self.al(SAHIP, f"{YOL}/{isi['kod']}")["yapilan"], toplam)
        self.assertEqual(self.liste(SAHIP, **sorgu)["talepler"], [])

    def test_talepte_baska_toplu_is_yoktur(self):
        govde = {**self.talep_govdesi(next(iter(self.talepler)), sorumlu=ORTAK_KODU), "islem": "durum"}
        self.assertEqual(self.hata(self.istek(SAHIP, "POST", YOL, govde))[:2], [400, "islem-gecersiz"])
