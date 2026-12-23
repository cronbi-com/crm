"""Bugün ve Dashboard uçlarının gerçek HTTP testleri.

Kabul cümlesi: Altı uç gerçek oturumla, gerçek yönlendiriciden doğru gövdeyi döner. Rol ve proje oturumdan gelir.
İşletme sahibi, muhasebe ve ortak kendi parçalarını alır. Öteki projenin izi hiçbir yanıtta yoktur.

Bu testler çalışan sunucuya gerçek istek atar. Kurallar `test_frappe_yollari_http.py` dosyasındaki kurallardır:
- Sunucu örnek veriyi taşımalı ve güncel kodla çalışmalıdır. Kod değişince önce `backend` servisi yeniden başlatılır.
- Parola `SP_ORNEK_PAROLA` ortam değişkeninden okunur. Değişken ya da sunucu yoksa testler atlanır.

Testler hiçbir kayıt yazmaz. Uçlar yalnız okur. Test bunu veritabanını ayrı bir işlemde sayarak da dener.
Çalışan sunucunun günü `sp_bugun` site ayarıdır. Saat sunucunun o anki saatidir. Bu yüzden saate bağlı sayılar
sabit sayıyla karşılaştırılmaz. Saate bağlı olmayan sayılar örnek verinin sayılarıdır.
"""

import json

import frappe
import requests

from sales_partner_core.crm import depo
from sales_partner_core.crm.test_bugun_dashboard import ALTI_UC, BOLUMLER, GOSTERGELER, GRAFIKLER
from sales_partner_core.crm.test_frappe_yollari_http import ADRES, KENDI_UCU, ORTAK, ORTAK2, SAHIP, SAHIP2, SURE, HttpTesti, Oturum
from sales_partner_core.crm.test_proje_yalitimi import ISTOC_IZLERI

MUHASEBE = "muhasebe@ornek.test"
SEGIKA_IZLERI = ("Marmara", "FRS-5001", "KRM-5001", "KSI-5001", "segika", "Segika", "6.272.540", "1.022.835")
HATA_ALANLARI = {"kod", "mesaj"}
SAYILAN_TABLOLAR = ("SP CRM Bildirim", "SP CRM Denetim", "SP CRM Hareket", "SP CRM Odeme Bildirimi", "CRM Task", "CRM Lead", "CRM Deal", "ToDo")


class OzetHttpTesti(HttpTesti):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.oturumlar[MUHASEBE] = Oturum(MUHASEBE, cls.parola)

    def uc(self, kullanici: str, yol: str, /, **sorgu) -> requests.Response:
        return self.oturumlar[kullanici].al(KENDI_UCU, yol=yol, **sorgu)

    def govde(self, kullanici: str, yol: str, /, **sorgu) -> dict:
        yanit = self.uc(kullanici, yol, **sorgu)
        self.assertEqual(yanit.status_code, 200, f"{kullanici} {yol}: {yanit.text[:200]}")
        return yanit.json()

    def hepsi(self, kullanici: str) -> str:
        """Kullanıcının altı uçtaki bütün yanıtlarının metni."""
        return "".join(self.uc(kullanici, yol, **(sorgu or {})).text for yol, sorgu in ALTI_UC)


class TestAltiUc(OzetHttpTesti):
    def test_sahip_muhasebe_ve_ortak_alti_ucu_gercek_oturumla_cagirir(self):
        gun = depo.bugun()
        for kullanici, rol in ((SAHIP, "sahip"), (MUHASEBE, "muhasebe"), (ORTAK, "ortak"), (SAHIP2, "sahip"), (ORTAK2, "ortak")):
            cerceve = self.uc(kullanici, "bugun")
            self.assertEqual(cerceve.status_code, 200, f"{kullanici}: {cerceve.text[:200]}")
            # Gövde Frappe'nin `{message: ...}` zarfına girmez. Yanıt önbelleğe alınmaz. Örnek veri başlığı vardır.
            self.assertEqual(
                [cerceve.headers["Content-Type"], cerceve.headers["Cache-Control"], cerceve.headers.get("X-Ornek-Veri")],
                ["application/json; charset=utf-8", "no-store", "1"],
            )
            govde = cerceve.json()
            self.assertEqual(sorted(govde), ["ana_eylem", "bolumler", "bos_gun", "ozet_cumlesi", "tarih"])
            self.assertEqual(govde["tarih"], gun)
            kimlikler = [b["kimlik"] for b in govde["bolumler"]]
            self.assertLessEqual(set(kimlikler), set(BOLUMLER[rol]))
            for kimlik in ("once", "isler", "bekleyenler", "yeniler", "para"):
                bolum = self.uc(kullanici, f"bugun/bolumler/{kimlik}")
                self.assertEqual([kullanici, kimlik, bolum.status_code], [kullanici, kimlik, 200 if kimlik in BOLUMLER[rol] else 404])
                if bolum.status_code == 200:
                    b = bolum.json()
                    self.assertEqual(sorted(b), ["baslik", "cumle", "fazlasi_cumlesi", "kimlik", "satirlar", "toplam", "tumu"])
                    self.assertLessEqual(len(b["satirlar"]), 7)
                else:
                    self.assertEqual(bolum.json(), {"kod": "kayit-yok", "mesaj": "Aradığınız kayıt bulunamadı."})
            for donem in ("bu-hafta", "bu-ay", "bu-ceyrek"):
                pano = self.govde(kullanici, "dashboard", donem=donem)
                self.assertEqual([pano["donem"], pano["hakedis_var"]], [donem, True])
                liste = self.govde(kullanici, "dashboard/gostergeler", donem=donem)
                self.assertEqual([g["anahtar"] for g in liste["gostergeler"]], GOSTERGELER[rol], f"{kullanici} {donem}")
            beklenen = {"sahip": GRAFIKLER, "muhasebe": [], "ortak": [g for g in GRAFIKLER if g != "temsilciler"]}[rol]
            for grafik in GRAFIKLER:
                yanit = self.uc(kullanici, f"dashboard/grafikler/{grafik}", donem="bu-ceyrek")
                self.assertEqual([kullanici, grafik, yanit.status_code], [kullanici, grafik, 200 if grafik in beklenen else 404])
            hakedis = self.govde(kullanici, "dashboard/hakedis")
            self.assertEqual([hakedis["baslik"], hakedis["ay"]], ["Hakediş", gun[:7]])
            self.assertEqual(hakedis["kararlar"] is not None, rol == "sahip")

    def test_saate_bagli_olmayan_sayilar_ornek_verinin_sayilaridir(self):
        g = {x["anahtar"]: x for x in self.govde(SAHIP, "dashboard/gostergeler")["gostergeler"]}
        self.assertEqual([g["yeni-aday"]["cumle"], g["acik-hat"]["cumle"]], ["Bu ay 9 yeni aday geldi.", "7 açık fırsatın toplam değeri 624.500,00 ₺."])
        self.assertEqual(g["tahsilat"]["cumle"], "Bu ay müşterilerden 3.795.814,68 ₺ tahsil edildi.")
        self.assertEqual(self.govde(MUHASEBE, "dashboard")["ozet_cumlesi"], "Bu ay müşterilerden 3.795.814,68 ₺ tahsil edildi.")
        ortak = {x["anahtar"]: x for x in self.govde(ORTAK, "dashboard/gostergeler")["gostergeler"]}
        self.assertEqual([ortak["yeni-aday"]["deger_metni"], ortak["kazanc"]["cumle"]], ["5", "Bu ay 55.171,75 ₺ kazandınız."])
        para = self.govde(ORTAK, "bugun/bolumler/para")
        self.assertEqual([para["satirlar"][0]["tutar"], para["satirlar"][0]["kayit"]], [55171.75, {"nesne": "hakedis-ayi", "kimlik": "2026-11"}])
        # Yanıttaki açıklanabilir kayıt, açıklama ucunda gerçekten vardır.
        self.assertEqual(self.uc(ORTAK, "aciklama/hakedis-ayi/2026-11").status_code, 200)
        once = self.govde(ORTAK, "bugun/bolumler/once")
        gorevler = [[s["baslik"], s["durum_cumlesi"]] for s in once["satirlar"] if s["tur"] == "gorev"]
        self.assertEqual(gorevler, [["Fiyat listesini gönderin.", "2 gün gecikti."], ["Teklifin cevabını sorun.", "1 gün gecikti."]])
        segika = self.govde(SAHIP2, "bugun/bolumler/para")
        self.assertEqual([s["tutar"] for s in segika["satirlar"]], [6272540, 1022835.6])

    def test_rol_ve_proje_istekten_okunmaz(self):
        for yol in ("bugun", "bugun/bolumler/para", "dashboard/gostergeler", "dashboard/hakedis"):
            asil = self.uc(ORTAK, yol)
            sahte = self.uc(ORTAK, yol, rol="sahip", proje="segika", ortak="segika-cozum-01", kullanici=SAHIP2)
            self.assertEqual([yol, sahte.status_code, sahte.json()], [yol, 200, asil.json()])
        self.assertEqual(self.uc(ORTAK, "dashboard/grafikler/temsilciler", rol="sahip").status_code, 404)
        self.assertEqual(self.uc(MUHASEBE, "bugun/bolumler/isler", rol="sahip").status_code, 404)

    def test_oturumsuz_ve_gecersiz_istekler_sozlesmenin_hatasini_alir(self):
        for yol, sorgu in ALTI_UC:
            yanit = requests.get(f"{ADRES}{KENDI_UCU}", params={"yol": yol, **(sorgu or {})}, headers={"Host": frappe.local.site}, timeout=SURE)
            self.assertEqual([yol, yanit.status_code, yanit.json()["kod"]], [yol, 401, "oturum-yok"])
        hata = {"kod": "donem-gecersiz", "mesaj": "Dönem bu-hafta, bu-ay ya da bu-ceyrek olmalı."}
        for yol in ("dashboard", "dashboard/gostergeler", "dashboard/grafikler/huni", "dashboard/hakedis"):
            for donem in ("bu-yil", ""):
                yanit = self.uc(SAHIP, yol, donem=donem)
                self.assertEqual([yol, yanit.status_code, yanit.json()], [yol, 400, hata])
        for yol in ("bugun/bolumler/olmayan", "dashboard/grafikler/olmayan"):
            yanit = self.uc(SAHIP, yol)
            self.assertEqual([yol, yanit.status_code, set(yanit.json())], [yol, 404, HATA_ALANLARI])
        # Bu uçlar yalnız `GET` yöntemini kabul eder.
        o = self.oturumlar[SAHIP]
        yanit = o.yaz("POST", KENDI_UCU, govde={}, sorgu={"yol": "bugun"})
        self.assertEqual([yanit.status_code, yanit.json()["kod"]], [405, "yontem-yok"])


class TestYalitimVeOkuma(OzetHttpTesti):
    def test_iki_proje_birbirinin_izini_hicbir_yanitta_gormez(self):
        for kullanici in (SAHIP, MUHASEBE, ORTAK):
            yanitlar = self.hepsi(kullanici)
            for iz in SEGIKA_IZLERI:
                self.assertNotIn(iz, yanitlar, f"{kullanici}: {iz}")
        for kullanici in (SAHIP2, ORTAK2):
            yanitlar = self.hepsi(kullanici)
            for iz in (*ISTOC_IZLERI, "Mehmet Öztürk", "ADY-00", "FRS-00", "TLP-00", "istoc", "3.795.814", "529.270", "55.171"):
                self.assertNotIn(iz, yanitlar, f"{kullanici}: {iz}")
        # Ortak başka ortağın kazancını ve yönetimin rakamlarını görmez.
        ortak = self.hepsi(ORTAK)
        for iz in ("3.795.814", "529.270", "Ortaklara ödenecek", "yonetim-", "Sibel Şahin", "Zeynep Doğan"):
            self.assertNotIn(iz, ortak, iz)

    def test_uclar_hicbir_satir_yazmaz(self):
        def say() -> dict:
            frappe.db.rollback()
            frappe.set_user("Administrator")
            return {t: frappe.db.count(t) for t in SAYILAN_TABLOLAR}

        once = say()
        for kullanici in (SAHIP, MUHASEBE, ORTAK, SAHIP2, ORTAK2):
            for yol, sorgu in ALTI_UC:
                self.assertIn(self.uc(kullanici, yol, **(sorgu or {})).status_code, (200, 404))
        self.assertEqual(say(), once)

    def test_govde_adres_tasimaz(self):
        """Backend adres yazmaz. Bağlantı, adres tablosundaki kimlik ve parametrelerdir."""
        for kullanici in (SAHIP, MUHASEBE, ORTAK):
            for yol, sorgu in ALTI_UC:
                yanit = self.uc(kullanici, yol, **(sorgu or {}))
                if yanit.status_code == 200:
                    self.assertNotRegex(json.dumps(yanit.json(), ensure_ascii=False), r'"/|https?://', f"{kullanici} {yol}")
