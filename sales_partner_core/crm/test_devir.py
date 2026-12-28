"""Satış temsilcisi değişikliğinin testleri: fırsat, kişi, kurum ve görev.

Kabul cümlesi: Yönetici işten ayrılan temsilcinin fırsatlarını, kişilerini, kurumlarını ve görevlerini devreder.
Yeni temsilci fırsatı açar ve müşterinin telefonunu görür.
"""

import json
from unittest.mock import patch

import frappe

from sales_partner_core.crm import baglanti, toplu_islem
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, OPERASYON, ORTAK, SAHIP
from sales_partner_core.crm.test_toplu_islem import ORTAK_KODU, YOL, TopluTesti

LIDER_KODU, KAPALI_KODU = "istoc-cozum-03", "istoc-cozum-02"
ESKI_SURUM = "2020-01-01 00:00:00"


class DevirTesti(TopluTesti):
    def liste(self, kullanici: str, tur: str, **sorgu) -> list[dict]:
        yol, alan = {
            "firsat": ("firsatlar", "firsatlar"), "kisi": ("kisiler", "kisiler"),
            "kurum": ("kurumlar", "kurumlar"), "gorev": ("gorevler", "gorevler"),
        }[tur]
        return self.al(kullanici, f"crm/{yol}", sorgu)[alan]

    def toplu(self, tur: str, islem: str, kayitlar: list[dict], **degerler) -> dict:
        return {**self.govde(kayitlar, islem, **degerler), "kayit_turu": tur}

    def cumleler(self) -> list[str]:
        return [k["cumle"] for k in self.al(SAHIP, "crm/denetim-kaydi")["kayitlar"]]


class TestFirsatDevri(DevirTesti):
    def devret(self, kullanici: str, f: dict, hedef: str, **ek) -> tuple:
        return self.istek(kullanici, "PATCH", f"crm/firsatlar/{f['kod']}", {"sahip_kodu": hedef, "surum": f["surum"], **ek})

    def kisili(self) -> dict:
        """Ortağın, kişisi başka açık fırsatta olmayan fırsatı."""
        hepsi = self.liste(ORTAK, "firsat")
        return next(
            f for f in hepsi
            if f["acik"] and f["kisi_kodu"] and not any(x["acik"] and x["kod"] != f["kod"] and (x["kisi_kodu"] == f["kisi_kodu"] or x["kurum_kodu"] == f["kurum_kodu"]) for x in hepsi)
        )

    def test_firsat_kisi_ve_kurumuyla_gecer_ve_bildirim_gider(self):
        f = self.kisili()
        durum, yanit = self.devret(SAHIP, f, LIDER_KODU)[:2]
        self.assertEqual(durum, 200, yanit)
        self.assertEqual(yanit["firsat"]["sahip_kodu"], LIDER_KODU)
        yeni = self.al(LIDER, f"crm/firsatlar/{f['kod']}")
        self.assertEqual([yeni["firsat"]["kisi_adi"], yeni["firsat"]["kurum_adi"]], [f["kisi_adi"], f["kurum_adi"]])
        self.assertTrue(any(h["cumle"].startswith("Sorumlu ") for h in yeni["hareketler"]))
        self.assertIn(f"“{f['ad']}” adlı fırsatı size atadı.", " ".join(b["cumle"] for b in self.al(LIDER, "crm/bildirimler")["okunmamis"]))
        self.assertTrue(any(f"“{f['ad']}” adlı fırsatı" in c for c in self.cumleler()))
        self.assertNotIn(f["kod"], [x["kod"] for x in self.liste(ORTAK, "firsat")])

    def test_baska_acik_firsatin_kisisi_yerinde_kalir(self):
        f = self.kisili()
        kardes = next(x for x in self.liste(ORTAK, "firsat") if x["kod"] != f["kod"] and x["acik"])
        # İkinci açık fırsat da aynı kişiyi ve kurumu kullanır.
        belge = frappe.get_doc("CRM Deal", {"sp_kod": kardes["kod"]})
        asil = frappe.get_doc("CRM Deal", {"sp_kod": f["kod"]})
        belge.organization = asil.organization
        belge.set("contacts", [{"contact": asil.contacts[0].contact, "is_primary": 1}])
        belge.save(ignore_permissions=True)
        self.assertEqual(self.devret(SAHIP, f, LIDER_KODU)[0], 200)
        self.assertIn(f["kisi_kodu"], [k["kod"] for k in self.liste(ORTAK, "kisi")])
        self.assertIn(f["kurum_kodu"], [k["kod"] for k in self.liste(ORTAK, "kurum")])

    def oteki_kisi(self, f: dict, ad: str) -> str:
        """Fırsata ikinci bir kişi ekler. Kişi eski temsilcinindir."""
        kisi = frappe.get_doc({"doctype": "Contact", "first_name": ad, "sp_sahip": ORTAK}).insert(ignore_permissions=True).name
        belge = frappe.get_doc("CRM Deal", {"sp_kod": f["kod"]})
        belge.append("contacts", {"contact": kisi, "is_primary": 0})
        belge.save(ignore_permissions=True)
        return kisi

    def test_firsatin_oteki_kisileri_de_gecer(self):
        f = self.kisili()
        gecen, kalan = self.oteki_kisi(f, "Ela"), self.oteki_kisi(f, "Efe")
        # Efe eski temsilcinin başka açık fırsatında da var. Bu yüzden onda kalır.
        kardes = next(x for x in self.liste(ORTAK, "firsat") if x["kod"] != f["kod"] and x["acik"])
        belge = frappe.get_doc("CRM Deal", {"sp_kod": kardes["kod"]})
        belge.append("contacts", {"contact": kalan, "is_primary": 0 if belge.contacts else 1})
        belge.save(ignore_permissions=True)
        guncel = next(x for x in self.liste(ORTAK, "firsat") if x["kod"] == f["kod"])
        self.assertEqual(self.devret(SAHIP, guncel, LIDER_KODU)[0], 200)
        sahipler = {k: frappe.db.get_value("Contact", k, "sp_sahip") for k in (gecen, kalan)}
        self.assertEqual(sahipler, {gecen: LIDER, kalan: ORTAK})

    def test_izin_ve_yalitim(self):
        f = self.kisili()
        for kullanici, durum in ((ORTAK, 403), (MUHASEBE, 403), ("Guest", 401)):
            self.assertEqual(self.devret(kullanici, f, LIDER_KODU)[0], durum, kullanici)
        self.assertEqual(self.devret(self.sahip2, f, LIDER_KODU)[0], 404)
        disaridan = self.al(self.sahip2, "crm/sorumlular")["sorumlular"][0]["kod"]
        self.assertEqual(self.hata(self.devret(SAHIP, f, disaridan))[:2], [400, "sorumlu-gecersiz"])
        # Hesabı kapalı temsilciye kayıt verilmez.
        for gecersiz in (KAPALI_KODU, 7):
            self.assertEqual(self.hata(self.devret(SAHIP, f, gecersiz))[:2], [400, "sorumlu-gecersiz"])
        self.assertEqual(self.devret(OPERASYON, f, LIDER_KODU)[0], 200)

    def test_eski_surum_ve_iki_degisiklik_reddedilir(self):
        f = self.kisili()
        self.assertEqual(self.hata(self.devret(SAHIP, {**f, "surum": ESKI_SURUM}, LIDER_KODU))[:2], [409, "surum-eski"])
        self.assertEqual(self.hata(self.devret(SAHIP, f, LIDER_KODU, asama="teklif"))[:2], [400, "istek-gecersiz"])
        self.assertIn(f["kod"], [x["kod"] for x in self.liste(ORTAK, "firsat")])

    def test_kazanilmis_firsatin_devri_hakedis_musterisi_acmaz(self):
        f = self.kisili()
        with patch("sales_partner_core.hakedis.kancalar.olaylar.satis_isle") as satis:
            sonuc = self.istek(SAHIP, "PATCH", f"crm/firsatlar/{f['kod']}", {"asama": "kazanildi", "surum": f["surum"]})
            self.assertEqual(sonuc[0], 200)
            satis.reset_mock()
            self.assertEqual(self.devret(SAHIP, sonuc[1]["firsat"], LIDER_KODU)[0], 200)
            satis.assert_not_called()


class TestTopluOtekiListeler(DevirTesti):
    def test_firsatlar_devredilir_yarida_kalanin_nedeni_yazar(self):
        a, eski = [f for f in self.liste(ORTAK, "firsat") if f["acik"]][:2]
        liderin = next(f for f in self.liste(LIDER, "firsat") if f["sahip_kodu"] == LIDER_KODU)
        sonuc = self.yap(SAHIP, self.toplu("firsat", "devret", [a, {**eski, "surum": ESKI_SURUM}, liderin], sahip_kodu=LIDER_KODU))
        self.assertEqual([sonuc["yapilan"], sonuc["degismeyen"]], [1, 2])
        nedenler = {k["kod"]: k["neden"] for k in sonuc["degismeyenler"]}
        self.assertEqual(nedenler[liderin["kod"]], "Fırsat zaten bu temsilcide.")
        self.assertIn("değişti", nedenler[eski["kod"]])
        sahipler = {f["kod"]: f["sahip_kodu"] for f in self.liste(SAHIP, "firsat")}
        self.assertEqual([sahipler[a["kod"]], sahipler[eski["kod"]]], [LIDER_KODU, ORTAK_KODU])
        self.assertIn("size 1 fırsat atadı.", " ".join(b["cumle"] for b in self.al(LIDER, "crm/bildirimler")["okunmamis"]))
        self.assertTrue(any("1 fırsatı topluca" in c for c in self.cumleler()))

    def test_kisi_ve_kurum_sorumlu_filtresiyle_secilir_ve_devredilir(self):
        for tur, ad in (("kisi", "kişi"), ("kurum", "kurum")):
            with self.subTest(tur):
                eskiler = self.liste(ORTAK, tur)
                self.assertGreater(len(eskiler), 1)
                self.assertTrue(eskiler[0]["sahip_adi"])
                kosul = json.dumps({"bag": "ve", "kurallar": [{"alan": "sahip_adi", "islem": "biri", "deger": [eskiler[0]["sahip_adi"]]}]})
                istek = {"kayit_turu": tur, "islem": "devret", "degerler": {"sahip_kodu": LIDER_KODU}, "suzgec": {"kosul": kosul}, "beklenen_sayi": len(eskiler)}
                sonuc = self.yap(SAHIP, istek)
                self.assertEqual([sonuc["yapilan"], sonuc["degismeyen"]], [len(eskiler), 0], sonuc["nedenler"])
                self.assertEqual(self.liste(ORTAK, tur), [])
                self.assertLessEqual({k["kod"] for k in eskiler}, {k["kod"] for k in self.liste(LIDER, tur)})
                self.assertIn(f"size {len(eskiler)} {ad} atadı.", " ".join(b["cumle"] for b in self.al(LIDER, "crm/bildirimler")["okunmamis"]))

    def test_kisi_ve_kurum_tekil_ucunda_izin_surum_ve_yalitim(self):
        for tur, yol in (("kisi", "kisiler"), ("kurum", "kurumlar")):
            k = self.liste(ORTAK, tur)[0]
            tam = {"sahip_kodu": LIDER_KODU, "surum": k["surum"]}
            for kullanici, durum in ((ORTAK, 403), (MUHASEBE, 403), (self.sahip2, 404)):
                self.assertEqual(self.istek(kullanici, "PATCH", f"crm/{yol}/{k['kod']}", tam)[0], durum, (tur, kullanici))
            self.assertEqual(self.hata(self.istek(SAHIP, "PATCH", f"crm/{yol}/{k['kod']}", {**tam, "surum": ESKI_SURUM}))[:2], [409, "surum-eski"])
            durum, yanit = self.istek(SAHIP, "PATCH", f"crm/{yol}/{k['kod']}", tam)[:2]
            self.assertEqual([durum, yanit[tur]["kod"]], [200, k["kod"]])

    def test_devredilen_kisinin_gorevi_yeni_takvime_gecer(self):
        k = self.liste(ORTAK, "kisi")[0]
        with patch.object(baglanti, "sahip_degisti") as tasi:
            self.yap(SAHIP, self.toplu("kisi", "devret", [k], sahip_kodu=LIDER_KODU))
        self.assertEqual(tasi.call_count, 1)

    def acik_gorevler(self) -> list[dict]:
        return [g for g in self.liste(ORTAK, "gorev", durum="acik") if g["ertelenebilir"]]

    def test_gorevler_topluca_biter_biten_gorevin_nedeni_yazar(self):
        a, b = self.acik_gorevler()[:2]
        self.assertEqual(self.istek(ORTAK, "PATCH", f"crm/gorevler/{b['kod']}", {"durum": "tamamlandi", "surum": b["surum"]})[0], 200)
        b = next(g for g in self.liste(ORTAK, "gorev") if g["kod"] == b["kod"])
        sonuc = self.yap(ORTAK, self.toplu("gorev", "tamamla", [a, b]))
        self.assertEqual([sonuc["yapilan"], sonuc["degismeyenler"]], [1, [{"kod": b["kod"], "ad": b["baslik"], "neden": "Görev zaten tamamlanmış."}]])
        self.assertIn(a["kod"], [g["kod"] for g in self.liste(ORTAK, "gorev", durum="tamamlandi")])

    def test_gorevlerin_gunu_degisir_gecmis_gun_reddedilir(self):
        secilen = self.acik_gorevler()[:2]
        for gun, kod in (("2020-01-01", "gun-gecmis"), ("yarın", "gun-gecersiz"), (None, "gun-gecersiz")):
            self.assertEqual(self.hata(self.istek(ORTAK, "POST", YOL, self.toplu("gorev", "gun", secilen, bitis_tarihi=gun)))[:2], [400, kod])
        sonuc = self.yap(ORTAK, self.toplu("gorev", "gun", [secilen[0], {**secilen[1], "surum": ESKI_SURUM}], bitis_tarihi="2027-03-04"))
        self.assertEqual([sonuc["yapilan"], sonuc["degismeyen"]], [1, 1])
        gunler = {g["kod"]: g["bitis_tarihi"] for g in self.liste(ORTAK, "gorev")}
        self.assertEqual([gunler[g["kod"]] for g in secilen], ["2027-03-04", secilen[1]["bitis_tarihi"]])

    def test_gorev_devri_bagli_kaydi_bir_kez_devreder(self):
        a = next(g for g in self.acik_gorevler() if g["kayit_turu"] == "aday")
        yeni = self.ekle(ORTAK, "crm/gorevler", {"kayit_turu": "aday", "kayit_kodu": a["kayit_kodu"], "alanlar": {"baslik": "İkinci iş", "bitis_tarihi": "2027-01-05"}})
        a = next(g for g in self.liste(ORTAK, "gorev") if g["kod"] == a["kod"])
        self.assertEqual(self.istek(ORTAK, "POST", YOL, self.toplu("gorev", "devret", [a], sahip_kodu=LIDER_KODU))[0], 403)
        sonuc = self.yap(SAHIP, self.toplu("gorev", "devret", [a, yeni], sahip_kodu=LIDER_KODU))
        self.assertEqual([sonuc["yapilan"], sonuc["degismeyen"]], [2, 0], sonuc["nedenler"])
        liderde = {g["kod"]: g for g in self.liste(LIDER, "gorev")}
        self.assertLessEqual({a["kod"], yeni["kod"]}, set(liderde))
        self.assertEqual(sum(f"“{a['kayit_adi']}” adlı adayı" in c for c in self.cumleler()), 1)
        bildirim = next(b for b in self.al(LIDER, "crm/bildirimler")["okunmamis"] if "2 görev atadı" in b["cumle"])
        self.assertEqual([bildirim["kayit_turu"], bildirim["kayit_kodu"]], ["aday", a["kayit_kodu"]])
        sonuc = self.yap(SAHIP, self.toplu("gorev", "devret", [liderde[a["kod"]]], sahip_kodu=LIDER_KODU))
        self.assertEqual(sonuc["nedenler"], [{"neden": "Görev zaten bu temsilcide.", "sayi": 1}])

    def test_gorev_listesinin_durum_secimi_secime_uyar(self):
        acik = self.liste(ORTAK, "gorev", durum="acik")
        istek = {"kayit_turu": "gorev", "islem": "gun", "degerler": {"bitis_tarihi": "2027-03-04"}, "suzgec": {"durum": "acik"}, "beklenen_sayi": len(acik)}
        self.assertEqual(self.yap(ORTAK, istek)["toplam"], len(acik))

    def test_oteki_projenin_kaydi_degismez(self):
        for tur, islem, degerler in (
            ("firsat", "devret", {}), ("kisi", "devret", {}), ("kurum", "devret", {}), ("gorev", "devret", {}), ("gorev", "tamamla", None),
        ):
            k = self.liste(ORTAK, tur)[0]
            degerler = {} if degerler is None else {"sahip_kodu": self.al(self.sahip2, "crm/sorumlular")["sorumlular"][0]["kod"]}
            sonuc = self.yap(self.sahip2, self.toplu(tur, islem, [k], **degerler))
            self.assertEqual([sonuc["yapilan"], sonuc["degismeyenler"][0]["ad"]], [0, None], (tur, islem))
            self.assertEqual(sonuc["nedenler"][0]["neden"], "Kayıt bulunamadı ya da bu kaydı göremiyorsunuz.")

    def test_listede_olmayan_islem_reddedilir(self):
        k = self.liste(ORTAK, "kisi")[0]
        for tur, islem in (("kisi", "durum"), ("kurum", "asama"), ("gorev", "durum"), ("talep", "durum"), ("urun", "devret")):
            self.assertEqual(self.hata(self.istek(SAHIP, "POST", YOL, self.toplu(tur, islem, [k])))[:2], [400, "islem-gecersiz"])
        self.assertEqual(set(toplu_islem.ISLEMLER), set(toplu_islem.KAYIT_TABLOLARI))
