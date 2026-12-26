"""Okuma isteğinde yapılan yazıların gerçek HTTP testleri.

Frappe `GET` isteğinin yazdıklarını istek bitince geri alır. Süreç içi testler bunu göremez: test tek işlemde kalır.
Bu testler çalışan sunucuya gerçek istek atar. Sonra veritabanını ayrı bir işlemde okur ve satırın kaldığına bakar.

Denenen iki yazı şunlardır:
- Bildirim okuması günü gelen görevin hatırlatmasını yazar.
- Dışa aktarma denetim kaydına bir satır yazar.

Testler örnek kullanıcıların bildirimlerine dokunmaz. Her test geçici bir kullanıcı açar.
Geçici kullanıcı kendi adayını ve görevlerini bu uygulamanın uçlarından ekler.
Geçici kayıtlar ve kod sayaçları sonunda geri alınır. Kural `test_frappe_yollari_http.py` dosyasındaki kuraldır.
"""

from concurrent.futures import ThreadPoolExecutor

import frappe
import requests

from sales_partner_core.crm.test_frappe_yollari_http import (
    ADRES,
    KENDI_UCU,
    KULLANICILAR,
    SAHIP2,
    SURE,
    HttpTesti,
    Oturum,
    gecici_kayitlari_supur,
    gecici_kullanici,
)

BILDIRIM = "SP CRM Bildirim"
DENETIM = "SP CRM Denetim"
# Örnek sitenin bugünü 18 Kasım 2026 günüdür. Bu günler ondan öncedir: görevlerin günü geçmiştir.
GECMIS_GUNLER = ("2026-11-10", "2026-11-11", "2026-11-12")


class OkumaHttpTesti(HttpTesti):
    def tearDown(self):
        gecici_kayitlari_supur()
        super().tearDown()

    def kullanici_ac(self) -> tuple[str, Oturum]:
        """İkinci projede geçici bir ortak açar ve oturumunu döner. Kod sayaçlarını `gecici_kullanici` işaretler."""
        eposta, gecici_parola = gecici_kullanici("ortak", "Sales User")
        return eposta, Oturum(eposta, gecici_parola)

    def uc(self, o: Oturum, yontem: str, yol: str, govde: dict | None = None, **sorgu) -> requests.Response:
        if yontem == "GET":
            return o.al(KENDI_UCU, yol=yol, **sorgu)
        return o.yaz(yontem, KENDI_UCU, govde=govde, sorgu={"yol": yol})

    def gorevli_aday_ekle(self, o: Oturum, gunler=GECMIS_GUNLER) -> list[str]:
        """Geçici kullanıcı bir aday ve günü geçmiş görevler ekler. Görev kodlarını döner."""
        aday = self.uc(o, "POST", "crm/adaylar", {"alanlar": {"ad": "Geçici Aday", "kurum_adi": "Geçici Kurum", "kaynak": "fuar", "eposta": "gecici@ornek.test"}})
        self.assertEqual(aday.status_code, 201, aday.text[:200])
        kod = aday.json()["aday"]["kod"]
        gorevler = []
        for sira, gun in enumerate(gunler, start=1):
            govde = {"kayit_turu": "aday", "kayit_kodu": kod, "alanlar": {"baslik": f"Geçici görev {sira}", "bitis_tarihi": gun, "hatirlatma": True}}
            yanit = self.uc(o, "POST", "crm/gorevler", govde)
            self.assertEqual(yanit.status_code, 201, yanit.text[:200])
            govde_ = yanit.json()
            gorevler.append((govde_.get("gorev") or govde_)["kod"])
        return gorevler

    def satirlar(self, tablo: str, alan: str, kullanici: str, alanlar: list[str]) -> list:
        """Tabloyu ayrı bir işlemde okur. Önce bu sürecin açık işlemi kapatılır: böylece okuma günceldir."""
        frappe.db.rollback()
        frappe.set_user("Administrator")
        return frappe.get_all(tablo, filters={alan: kullanici}, fields=alanlar, order_by="name asc", limit=0)

    def hatirlatmalar(self, kullanici: str) -> list:
        return [s for s in self.satirlar(BILDIRIM, "alici", kullanici, ["name", "tur", "kaynak", "okundu"]) if s.tur == "hatirlatma"]


class TestHatirlatmaKalir(OkumaHttpTesti):
    def test_okumada_yazilan_hatirlatma_kalir_kodunu_korur_ve_okundu_yapilir(self):
        """Eski durum: sayı 5 diyordu, veritabanında hatırlatma yoktu ve okundu isteği 404 dönüyordu."""
        eposta, o = self.kullanici_ac()
        gorevler = self.gorevli_aday_ekle(o)
        self.assertEqual(self.hatirlatmalar(eposta), [])
        # İlk okuma üç hatırlatmayı yazar. Satırlar veritabanında kalır.
        sayi = self.uc(o, "GET", "crm/bildirimler/sayi").json()
        self.assertEqual([sayi["okunmamis_sayisi"], sayi["cumle"]], [3, "3 okunmamış bildiriminiz var."])
        yazilan = self.hatirlatmalar(eposta)
        self.assertEqual(sorted(h.kaynak for h in yazilan), sorted(f"gorev:{kod}" for kod in gorevler))
        self.assertEqual([h.okundu for h in yazilan], [0, 0, 0])
        kodlar = sorted(h.name for h in yazilan)
        # Sonraki okumalar yeni satır yazmaz. Hatırlatma kodunu korur.
        for _ in range(3):
            liste = self.uc(o, "GET", "crm/bildirimler").json()
            self.assertEqual(sorted(s["kod"] for s in liste["okunmamis"]), kodlar)
            self.assertEqual(self.uc(o, "GET", "crm/bildirimler/sayi").json()["okunmamis_sayisi"], 3)
        self.assertEqual(sorted(h.name for h in self.hatirlatmalar(eposta)), kodlar)
        # Okundu yapılan hatırlatma okunmuş kalır.
        yanit = self.uc(o, "PATCH", f"crm/bildirimler/{kodlar[0]}", {"okundu": True})
        self.assertEqual([yanit.status_code, yanit.json().get("okundu")], [200, True], yanit.text[:200])
        self.assertEqual({h.name: h.okundu for h in self.hatirlatmalar(eposta)}[kodlar[0]], 1)
        self.assertEqual(self.uc(o, "GET", "crm/bildirimler/sayi").json()["okunmamis_sayisi"], 2)
        liste = self.uc(o, "GET", "crm/bildirimler").json()
        self.assertEqual([s["kod"] for s in liste["okunmus"]], [kodlar[0]])
        self.assertEqual(len(self.hatirlatmalar(eposta)), 3)
        # Görev tamamlanınca hatırlatması kapanır.
        acik = next(h for h in self.hatirlatmalar(eposta) if not h.okundu)
        gorev_kodu = acik.kaynak.split(":", 1)[1]
        gorev = next(g for g in self.uc(o, "GET", "crm/gorevler").json()["gorevler"] if g["kod"] == gorev_kodu)
        yanit = self.uc(o, "PATCH", f"crm/gorevler/{gorev_kodu}", {"durum": "tamamlandi", "surum": gorev["surum"]})
        self.assertEqual(yanit.status_code, 200, yanit.text[:200])
        self.assertEqual({h.name: h.okundu for h in self.hatirlatmalar(eposta)}[acik.name], 1)
        self.assertEqual(self.uc(o, "GET", "crm/bildirimler/sayi").json()["okunmamis_sayisi"], 1)
        # Olumsuz satır: başka bir kullanıcı bu hatırlatmayı okundu yapamaz ve kendi listesinde görmez.
        baskasi = self.oturumlar[SAHIP2]
        self.assertEqual(self.uc(baskasi, "PATCH", f"crm/bildirimler/{kodlar[1]}", {"okundu": True}).status_code, 404)
        self.assertEqual(len(self.hatirlatmalar(eposta)), 3)

    def test_ayni_anda_gelen_okumalar_hatirlatmayi_bir_kez_yazar(self):
        eposta, o = self.kullanici_ac()
        gorevler = self.gorevli_aday_ekle(o)
        self.assertEqual(self.hatirlatmalar(eposta), [])
        cerezler = o.s.cookies.get_dict()
        # `frappe.local` iş parçacığına özeldir. Sitenin adı iş parçacıklarından önce okunur.
        site = frappe.local.site

        def oku(_):
            yanit = requests.get(
                f"{ADRES}{KENDI_UCU}", params={"yol": "crm/bildirimler/sayi"}, cookies=cerezler,
                headers={"Host": site}, timeout=SURE,
            )  # fmt: skip
            return yanit.status_code, yanit.json().get("okunmamis_sayisi") if yanit.status_code == 200 else yanit.text[:120]

        with ThreadPoolExecutor(max_workers=8) as havuz:
            sonuclar = list(havuz.map(oku, range(16)))
        # Hiçbir istek hata vermez. Her istek üç hatırlatmayı sayar.
        self.assertEqual(sorted(set(sonuclar)), [(200, 3)], sonuclar)
        yazilan = self.hatirlatmalar(eposta)
        self.assertEqual(sorted(h.kaynak for h in yazilan), sorted(f"gorev:{kod}" for kod in gorevler))


class TestDisaAktarmaDenetimKaydiKalir(OkumaHttpTesti):
    def denetim(self, kullanici: str) -> list:
        return self.satirlar(DENETIM, "kullanici", kullanici, ["name", "eylem", "cumle"])

    def test_disa_aktarma_denetim_kaydini_yazar_ve_kayit_kalir(self):
        """Eski durum: 16 dosya indirildi ve denetim kaydına hiç satır yazılmadı."""
        eposta, o = self.kullanici_ac()
        self.assertEqual(self.denetim(eposta), [])
        excel = self.uc(o, "GET", "crm/disa-aktar", tur="aday", bicim="xlsx")
        self.assertEqual([excel.status_code, excel.content[:2]], [200, b"PK"])
        ilk = self.denetim(eposta)
        self.assertEqual([[k.eylem, k.cumle] for k in ilk], [["disa-aktarma", "Geçici Test aday listesini dışa aktardı."]])
        # İkinci indirme ikinci satırı yazar.
        csv = self.uc(o, "GET", "crm/disa-aktar", tur="kurum")
        self.assertEqual(csv.status_code, 200)
        self.assertEqual([k.cumle for k in self.denetim(eposta)], ["Geçici Test aday listesini dışa aktardı.", "Geçici Test kurum listesini dışa aktardı."])
        # Reddedilen ve oturumsuz istek hiçbir şey yazmaz.
        self.assertEqual(self.uc(o, "GET", "crm/disa-aktar", tur="aday", bicim="pdf").status_code, 400)
        self.assertEqual(self.uc(o, "GET", "crm/disa-aktar", tur="gorev").status_code, 400)
        oturumsuz = requests.get(f"{ADRES}{KENDI_UCU}", params={"yol": "crm/disa-aktar", "tur": "aday"}, headers={"Host": frappe.local.site}, timeout=SURE)
        self.assertEqual(oturumsuz.status_code, 401)
        self.assertEqual(len(self.denetim(eposta)), 2)
        # İşletme sahibi iki indirmeyi denetim kaydında görür. Yeni kayıt önce gelir.
        kayitlar = self.uc(self.oturumlar[SAHIP2], "GET", "crm/denetim-kaydi", eylem="disa-aktarma").json()["kayitlar"]
        self.assertEqual([k["cumle"] for k in kayitlar[:2]], ["Geçici Test kurum listesini dışa aktardı.", "Geçici Test aday listesini dışa aktardı."])
        # Okuma yapan başka bir uç hiçbir şey yazmaz: aday listesi denetim kaydı bırakmaz.
        self.assertEqual(self.uc(o, "GET", "crm/adaylar").status_code, 200)
        self.assertEqual(len(self.denetim(eposta)), 2)


class TestOturumProjeAdi(OkumaHttpTesti):
    """Oturum yanıtı projenin kodunu ve adını taşır. Frontend adı kabukta gösterir ve kod listesi tutmaz."""

    def test_oturum_iki_ornek_projede_projenin_kodunu_ve_adini_tasir(self):
        adlar = dict(frappe.get_all("SP Proje", fields=["name", "ad"], as_list=True))
        profiller = dict(frappe.get_all("SP Kullanici Profili", filters={"kullanici": ("in", list(KULLANICILAR))}, fields=["kullanici", "proje"], as_list=True))
        self.assertEqual(sorted(set(profiller.values())), ["istoc", "segika"])
        for kullanici in KULLANICILAR:
            yanit = self.uc(self.oturumlar[kullanici], "GET", "oturum")
            self.assertEqual(yanit.status_code, 200, kullanici)
            govde = yanit.json()
            self.assertEqual([govde["proje"], govde["proje_adi"]], [profiller[kullanici], adlar[profiller[kullanici]]], kullanici)
            self.assertRegex(govde["proje"], r"^[a-z0-9-]+$")
            self.assertTrue(govde["proje_adi"].strip())
        # Oturumu olmayan istek oturum gövdesi almaz.
        oturumsuz = requests.get(f"{ADRES}{KENDI_UCU}", params={"yol": "oturum"}, headers={"Host": frappe.local.site}, timeout=SURE)
        self.assertEqual([oturumsuz.status_code, "proje_adi" in oturumsuz.text], [401, False])
