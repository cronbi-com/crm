"""Bugün ve Dashboard uçlarının testleri.

Kabul cümlesi: Rol ve proje oturumdan gelir. Bir projenin kullanıcısı öteki projenin sayısını, cümlesini, adını
ve bağlantısını göremez. Ortak yalnız kendi kayıtlarını ve kendi hakedişini görür. Bütün cümleleri backend yazar.

Her istek gerçek yönlendiriciden geçer: `sinama.cagir`. "Şimdi" 18 Kasım 2026 Çarşamba günü saat 10:00 olur.
Testler zamanı `bugun.simdi` işlevini değiştirerek kurar. Örnek veri `crm/tohum.py` ve `hakedis/tohum.py` ile yüklenir.
Sayılar liste uçlarının sayılarıyla karşılaştırılır. Böylece özet ile liste aynı kaydı sayar.
Her test yazdığını geri alır.
"""

import datetime
import json
from unittest.mock import patch

import frappe

from sales_partner_core import kararlar, sinama
from sales_partner_core.crm import bugun, destek
from sales_partner_core.crm import bugun_cumleleri as c
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, OPERASYON, ORTAK, SAHIP
from sales_partner_core.crm.test_destek import ORNEK_KODLAR
from sales_partner_core.crm.test_proje_yalitimi import GIZLI, ISTOC_IZLERI, YalitimTesti, metin
from sales_partner_core.crm.yetki import satis_ekibi_var
from sales_partner_core.hakedis.test_frappe import HakedisTesti

AN = datetime.datetime(2026, 11, 18, 10, 0, 0)
BUGUN = "2026-11-18"
DIGER_ORTAK = "zeynep.dogan.istoc@localhost.test"
ROLLER = {"sahip": SAHIP, "muhasebe": MUHASEBE, "operasyon": OPERASYON, "ag-lideri": LIDER, "ortak": ORTAK}
BOLUMLER = {
    "sahip": ["once", "isler", "bekleyenler", "yeniler", "para"],
    "muhasebe": ["once", "bekleyenler", "para"],
    "operasyon": ["once", "isler", "bekleyenler", "yeniler"],
    "ag-lideri": ["once", "isler", "bekleyenler", "yeniler", "para"],
    "ortak": ["once", "isler", "bekleyenler", "yeniler", "para"],
}
SATIS_ANAHTARLARI = ["yeni-aday", "donusum", "acik-hat", "kazanilan", "teklif", "acik-talep", "ilk-yanit"]
GOSTERGELER = {
    "sahip": [*SATIS_ANAHTARLARI, "tahsilat", "hakedis"],
    "muhasebe": ["tahsilat", "hakedis", "bekleyen-odeme"],
    "operasyon": SATIS_ANAHTARLARI,
    "ag-lideri": [*SATIS_ANAHTARLARI, "kazanc"],
    "ortak": [*SATIS_ANAHTARLARI, "kazanc"],
}
GRAFIKLER = ["huni", "zaman", "temsilciler", "talepler", "kayip-nedenleri"]
ALTI_UC = (
    ("bugun", None),
    *((f"bugun/bolumler/{k}", None) for k in c.BOLUM_KIMLIKLERI),
    *(("dashboard", {"donem": d["kod"]}) for d in c.DONEMLER),
    *(("dashboard/gostergeler", {"donem": d["kod"]}) for d in c.DONEMLER),
    *((f"dashboard/grafikler/{g}", {"donem": "bu-ceyrek"}) for g in GRAFIKLER),
    ("dashboard/hakedis", None),
)
BAGLANTI_ALANLARI = {"metin", "adres_kimligi", "parametreler", "arama"}
# Birinci projenin örnek kayıt kodları. Kodlar site genelinde sıralıdır: ikinci projenin yeni kaydı daha büyük kod alır.
ISTOC_KODLARI = (
    *(f'"ADY-{no:04d}"' for no in range(1, 13)),
    *(f'"FRS-{no:04d}"' for no in range(1, 11)),
    *(f'"TLP-{no:04d}"' for no in range(1, 10)),
)


class OzetTesti(HakedisTesti):
    """Zamanı sabitler ve örnek olmayan destek taleplerini listeden çıkarır."""

    def setUp(self):
        super().setUp()
        self.zaman(AN)
        if destek.kurulu():
            # Sitede örnek olmayan talepler de olabilir. Örneğin Helpdesk'in karşılama talebi. Sayılar örnek veridendir.
            # Satır silinmez, "birleştirilmiş" işaretlenir. Gerekçe `test_destek.py` dosyasındadır.
            frappe.set_user("Administrator")
            for ad in frappe.get_all("HD Ticket", filters={"sp_kod": ("not in", ORNEK_KODLAR)}, pluck="name"):
                frappe.db.set_value("HD Ticket", ad, "is_merged", 1, update_modified=False)
        self.ol(ORTAK)

    def zaman(self, an: datetime.datetime) -> None:
        """Bütün uçların "şimdi" saydığı anı değiştirir. Liste uçlarının günü de aynı güne çekilir."""
        for ad in ("_simdi_yamasi", "_ayar_yamasi"):
            if getattr(self, ad, None):
                getattr(self, ad).stop()
        self._simdi_yamasi = patch.object(bugun, "simdi", lambda: an)
        self._ayar_yamasi = patch.dict(frappe.conf, {"sp_bugun": an.date().isoformat(), "sp_simdi": an.isoformat(sep=" ")})
        self._simdi_yamasi.start()
        self._ayar_yamasi.start()
        self.addCleanup(self._simdi_yamasi.stop)
        self.addCleanup(self._ayar_yamasi.stop)

    def al(self, kullanici: str, yol: str, /, **sorgu):
        frappe.set_user(kullanici)
        durum, govde, _ = sinama.cagir("GET", yol, sorgu=sorgu or None)
        return durum, govde

    def govde(self, kullanici: str, yol: str, /, **sorgu) -> dict:
        durum, govde = self.al(kullanici, yol, **sorgu)
        self.assertEqual(durum, 200, f"{kullanici} {yol}: {govde}")
        return govde

    def bolum(self, kullanici: str, kimlik: str) -> dict:
        return self.govde(kullanici, f"bugun/bolumler/{kimlik}")

    def gosterge(self, kullanici: str, anahtar: str, donem: str = "bu-ay") -> dict:
        liste = self.govde(kullanici, "dashboard/gostergeler", donem=donem)["gostergeler"]
        return next(g for g in liste if g["anahtar"] == anahtar)

    def yaz(self, kullanici: str, yontem: str, yol: str, govde: dict, beklenen: int = 201) -> dict:
        frappe.set_user(kullanici)
        durum, yanit, _ = sinama.cagir(yontem, yol, govde)
        self.assertEqual(durum, beklenen, f"{yol}: {yanit}")
        return yanit

    def aday_ekle(self, kullanici: str, ad: str, gun: str) -> str:
        """Kullanıcı bir aday ekler. Adayın kayıt günü `gun` gününe çekilir: sonuç testin çalıştığı güne bağlı kalmaz."""
        kod = self.yaz(kullanici, "POST", "crm/adaylar", {"alanlar": {"ad": ad, "kurum_adi": f"{ad} Ltd", "kaynak": "fuar", "eposta": f"aday{len(ad)}@ornek.test"}, "mukerrer_onayi": True})["aday"]["kod"]
        frappe.db.set_value("CRM Lead", {"sp_kod": kod}, "creation", f"{gun} 09:00:00", update_modified=False)
        return kod

    def gorev_ekle(self, kullanici: str, aday_kodu: str, baslik: str, gun: str) -> str:
        govde = {"kayit_turu": "aday", "kayit_kodu": aday_kodu, "alanlar": {"baslik": baslik, "bitis_tarihi": gun, "hatirlatma": False}}
        yanit = self.yaz(kullanici, "POST", "crm/gorevler", govde)
        return (yanit.get("gorev") or yanit)["kod"]

    def firsat_ekle(self, kullanici: str, ad: str, tutar: float, asama: str | None = None, kapanis_gunu: str | None = None) -> str:
        """Kullanıcı bir aday açar ve fırsata dönüştürür. `asama` verilirse fırsat o aşamaya taşınır.

        `kapanis_gunu` verilirse aşama geçişinin günü o güne çekilir. Fırsatın kodunu döner.
        Adayın ve fırsatın kayıt günü 1 Eylül 2026 Salı gününe çekilir. O gün denenen bütün dönemlerin dışındadır.
        """
        aday = self.yaz(kullanici, "POST", "crm/adaylar", {"alanlar": {"ad": ad, "kurum_adi": f"{ad} Ltd", "kaynak": "fuar", "eposta": f"aday{len(ad)}@ornek.test"}, "mukerrer_onayi": True})["aday"]
        govde = {"surum": aday["surum"], "alanlar": {"firsat_adi": ad, "tutar": tutar}}
        kod = self.yaz(kullanici, "POST", f"crm/adaylar/{aday['kod']}/donustur", govde)["firsat_kodu"]
        for tablo, kayit_kodu in (("CRM Lead", aday["kod"]), ("CRM Deal", kod)):
            frappe.db.set_value(tablo, {"sp_kod": kayit_kodu}, "creation", "2026-09-01 09:00:00", update_modified=False)
        if asama:
            surum = self.govde(kullanici, f"crm/firsatlar/{kod}")["firsat"]["surum"]
            degisen = {"asama": asama, **({"kayip_nedeni": "fiyat"} if asama == "kaybedildi" else {})}
            self.yaz(kullanici, "PATCH", f"crm/firsatlar/{kod}", {"surum": surum, **degisen}, 200)
        if kapanis_gunu:
            ad_ = frappe.db.get_value("CRM Deal", {"sp_kod": kod}, "name")
            frappe.db.set_value("SP CRM Hareket", {"belge_adi": ad_, "asama": 1}, "tarih", kapanis_gunu, update_modified=False)
        return kod

    def baglantilar(self, govde) -> list[dict]:
        """Gövdedeki bütün `SayfaBaglantisi` nesneleri."""
        bulunan = []

        def gez(deger):
            if isinstance(deger, dict):
                if set(deger) == BAGLANTI_ALANLARI:
                    bulunan.append(deger)
                for alt in deger.values():
                    gez(alt)
            elif isinstance(deger, list):
                for alt in deger:
                    gez(alt)

        gez(govde)
        return bulunan


class TestBugunRolleri(OzetTesti):
    def test_her_rol_kendi_bolumlerini_sirayla_alir_ve_gormedigi_bolum_404_doner(self):
        for rol, kullanici in ROLLER.items():
            cerceve = self.govde(kullanici, "bugun")
            self.assertEqual([rol, [b["kimlik"] for b in cerceve["bolumler"]]], [rol, BOLUMLER[rol]])
            self.assertEqual([b["baslik"] for b in cerceve["bolumler"]], [c.BOLUM_BASLIKLARI[k] for k in BOLUMLER[rol]])
            self.assertEqual([cerceve["tarih"], cerceve["bos_gun"]], [BUGUN, None])
            for kimlik in c.BOLUM_KIMLIKLERI:
                durum, govde = self.al(kullanici, f"bugun/bolumler/{kimlik}")
                self.assertEqual([rol, kimlik, durum], [rol, kimlik, 200 if kimlik in BOLUMLER[rol] else 404])
                if durum == 200:
                    self.assertEqual([govde["kimlik"], govde["baslik"]], [kimlik, c.BOLUM_BASLIKLARI[kimlik]])
                    self.assertLessEqual(len(govde["satirlar"]), 7)
                    self.assertGreaterEqual(govde["toplam"], len(govde["satirlar"]))
                else:
                    self.assertEqual(govde, {"kod": "kayit-yok", "mesaj": "Aradığınız kayıt bulunamadı."})
            self.assertEqual(self.al(kullanici, "bugun/bolumler/olmayan")[0], 404)

    def test_rol_ve_proje_istekten_okunmaz(self):
        """İstekteki rol ve proje parametresi yanıtı değiştirmez. Ortak, sahip ya da öteki proje olamaz."""
        for yol in ("bugun", "bugun/bolumler/once", "bugun/bolumler/para", "dashboard", "dashboard/gostergeler", "dashboard/hakedis"):
            asil = self.govde(ORTAK, yol)
            self.assertEqual(self.govde(ORTAK, yol, rol="sahip", proje="segika", ortak="istoc-cozum-01", kullanici=SAHIP), asil, yol)
        self.assertEqual(self.al(ORTAK, "dashboard/grafikler/temsilciler", rol="sahip")[0], 404)

    def test_oturumu_olmayan_istek_401_alir(self):
        for yol, sorgu in ALTI_UC:
            frappe.set_user("Guest")
            durum, govde, _ = sinama.cagir("GET", yol, sorgu=sorgu)
            self.assertEqual([yol, durum, govde["kod"]], [yol, 401, "oturum-yok"])

    def test_uclar_yalniz_okur(self):
        """Altı uç hiçbir satır yazmaz ve Frappe'den kesinleştirme istemez."""
        tablolar = ("SP CRM Bildirim", "SP CRM Denetim", "SP CRM Hareket", "SP Denetim Kaydi", "CRM Task", "CRM Lead", "ToDo")
        for kullanici in (SAHIP, MUHASEBE, ORTAK):
            frappe.set_user("Administrator")
            once = {t: frappe.db.count(t) for t in tablolar}
            for yol, sorgu in ALTI_UC:
                frappe.set_user(kullanici)
                sinama.cagir("GET", yol, sorgu=sorgu)
                self.assertEqual([yol, sinama.son_istek.bayrak, sinama.son_istek.kesinlestirme], [yol, False, 0])
            frappe.set_user("Administrator")
            self.assertEqual({t: frappe.db.count(t) for t in tablolar}, once)


class TestBugunOrtak(OzetTesti):
    def test_once_bolumu_ortagin_geciken_islerini_verir_en_cok_geciken_oncedir(self):
        b = self.bolum(ORTAK, "once")
        self.assertEqual([b["cumle"], b["toplam"], b["fazlasi_cumlesi"]], ["Geciken 3 iş var.", 3, None])
        self.assertEqual(
            [[s["tur"], s["baslik"], s["kayit_adi"], s["durum_cumlesi"]] for s in b["satirlar"]],
            [
                ["gorev", "Fiyat listesini gönderin.", "Mehmet Öztürk", "2 gün gecikti."],
                ["gorev", "Teklifin cevabını sorun.", "Akın Mobilya yıllık paket", "1 gün gecikti."],
                # Talep 17 Kasım 2026 Salı günü saat 16:00’da açıldı. Yüksek öncelikte süre 8 saattir. Şimdi saat 10:00.
                ["talep", "Stok ekranı açılmıyor", "Selin Akın", "Çözüm süresi 10 saat önce doldu."],
            ],
        )
        self.assertTrue(all(s["vurgu"] == "gecikti" and s["sorumlu_cumlesi"] is None and s["kayit"] is None for s in b["satirlar"]))
        self.assertEqual(b["satirlar"][0]["baglanti"], {"metin": "Adayı açın", "adres_kimligi": "crm-aday", "parametreler": {"adayKodu": "ADY-0002"}, "arama": {}})
        self.assertEqual(b["tumu"], {"metin": "Bütün görevleri açın", "adres_kimligi": "crm-gorevler", "parametreler": {}, "arama": {}})
        # Geciken görevler görev listesinin "gecikti" görevleriyle aynıdır.
        gorevler = self.govde(ORTAK, "crm/gorevler")["gorevler"]
        self.assertEqual(
            sorted(s["anahtar"] for s in b["satirlar"] if s["tur"] == "gorev"),
            sorted(f"gorev-{g['kod']}" for g in gorevler if g["durum"] == "acik" and g["zaman"] == "gecikti"),
        )
        # Süresi geçen talepler destek listesinin süresi geçen açık talepleriyle aynıdır.
        talepler = self.govde(ORTAK, "crm/destek/talepler")["talepler"]
        self.assertEqual(
            sorted(s["anahtar"] for s in b["satirlar"] if s["tur"] == "talep"),
            sorted(f"talep-{t['kod']}" for t in talepler if t["sla_durumu"] == "gecti"),
        )

    def test_cerceve_gunu_cumleyle_soyler_ve_en_acil_isi_ana_eylem_yapar(self):
        cerceve = self.govde(ORTAK, "bugun")
        isler, once, bekleyenler = (self.bolum(ORTAK, k)["toplam"] for k in ("isler", "once", "bekleyenler"))
        self.assertEqual(cerceve["ozet_cumlesi"], f"Bugün {isler} işiniz var. Geciken {once} iş ve sizi bekleyen {bekleyenler} iş var.")
        self.assertEqual(
            cerceve["ana_eylem"], {"metin": "En çok geciken işi açın", "adres_kimligi": "crm-aday", "parametreler": {"adayKodu": "ADY-0002"}, "arama": {}}
        )

    def test_isler_bolumu_saatli_isleri_saat_sirasiyla_once_saatsizleri_sonra_verir(self):
        # Kullanıcının bağlı takviminden gelen iki kayıt: biri bugün, biri yarın. Başkasının kaydı görünmez.
        frappe.set_user("Administrator")
        for sahip, konu, baslangic in (
            (ORTAK, "Teklifi müşteriyle görüşün.", "2026-11-18 10:30:00"),
            (ORTAK, "Yarınki toplantı", "2026-11-19 09:00:00"),
            (DIGER_ORTAK, "Başkasının görüşmesi", "2026-11-18 09:00:00"),
        ):
            belge = frappe.get_doc({"doctype": "Event", "subject": konu, "starts_on": baslangic, "event_type": "Private", "event_category": "Call"})
            belge.insert(ignore_permissions=True)
            belge.db_set("owner", sahip, update_modified=False)
        # Saati yazılmış görev saatli işlerin arasına girer.
        gorev = self.gorev_ekle(ORTAK, "ADY-0001", "Saatli görev", BUGUN)
        frappe.db.set_value("CRM Task", {"sp_kod": gorev}, "due_date", "2026-11-18 15:45:00", update_modified=False)
        b = self.bolum(ORTAK, "isler")
        self.assertEqual(
            [[s["saat"], s["tur"], s["baslik"]] for s in b["satirlar"]],
            [
                ["10:30", "gorusme", "Teklifi müşteriyle görüşün."],
                # Talebin çözüm süresi bugün bu saatte doluyor: acil talep 07:30’da açıldı, süre 4 saattir.
                ["11:30", "talep", "Deneme hesabına giriş yapılamıyor"],
                ["15:45", "gorev", "Saatli görev"],
                [None, "gorev", "Adayı arayın."],
                [None, "gorev", "Adayı yeniden arayın."],
                [None, "gorev", "Sözleşme taslağını gönderin."],
            ],
        )
        self.assertEqual([b["cumle"], b["toplam"], b["tumu"]["adres_kimligi"]], ["Bugün 6 işiniz var.", 6, "crm-gorevler"])
        gorusme = b["satirlar"][0]
        self.assertEqual([gorusme["tur_adi"], gorusme["durum_cumlesi"], gorusme["vurgu"]], ["Görüşme", "Takviminizde bu saatte kayıtlı.", "bugun"])
        self.assertEqual(b["satirlar"][1]["durum_cumlesi"], "Çözüm süresi bu saatte doluyor.")
        self.assertEqual(b["satirlar"][3]["durum_cumlesi"], "Günü bugün.")
        self.assertNotIn("Başkasının görüşmesi", metin(b))
        self.assertTrue(self.govde(ORTAK, "bugun")["ozet_cumlesi"].startswith("Bugün 1 görüşmeniz ve 5 işiniz var."))
        # Bugünün görevleri görev listesinin "bugün" görevleriyle aynıdır.
        gorevler = self.govde(ORTAK, "crm/gorevler")["gorevler"]
        self.assertEqual(
            sorted(s["anahtar"] for s in b["satirlar"] if s["tur"] == "gorev"),
            sorted(f"gorev-{g['kod']}" for g in gorevler if g["durum"] == "acik" and g["zaman"] == "bugun"),
        )

    def test_ayni_talep_yalniz_bir_bolumde_gorunur(self):
        gorulen: dict[str, str] = {}
        for kullanici in (ORTAK, SAHIP, OPERASYON, LIDER):
            gorulen.clear()
            for kimlik in ("once", "isler", "bekleyenler", "yeniler"):
                for s in self.bolum(kullanici, kimlik)["satirlar"]:
                    if s["anahtar"].startswith("talep-"):
                        self.assertNotIn(s["anahtar"], gorulen, f"{kullanici}: {s['anahtar']} iki bölümde")
                        gorulen[s["anahtar"]] = kimlik
            # Bölümlerdeki talepler destek listesinin açık talepleridir.
            acik = {f"talep-{t['kod']}" for t in self.govde(kullanici, "crm/destek/talepler")["talepler"] if t["acik"]}
            self.assertLessEqual(set(gorulen), acik, kullanici)

    def test_bekleyenler_bolumu_yanit_bekleyen_talebi_ve_kesilecek_belgeyi_verir(self):
        # Ortağa atanmış, yanıt bekleyen yeni bir talep. Bugün 09:30’da açıldı.
        kod = self.yaz(SAHIP, "POST", "crm/destek/talepler", {"alanlar": {"konu": "Tanıtım toplantısı istiyor", "aciklama": "Müşteri toplantı istiyor.", "oncelik": "dusuk", "kategori": "satis-oncesi", "aday_kodu": "ADY-0001"}})["talep"]["kod"]
        frappe.db.set_value("HD Ticket", {"sp_kod": kod}, "creation", "2026-11-18 09:30:00", update_modified=False)
        b = self.bolum(ORTAK, "bekleyenler")
        # Talepler açılış sırasıyla gelir. Sonra para işleri gelir. Örnek talep 09:00’da, yeni talep 09:30’da açıldı.
        self.assertEqual(
            [[s["tur"], s["baslik"]] for s in b["satirlar"]],
            [["talep", "Paketler hakkında bilgi"], ["talep", "Tanıtım toplantısı istiyor"], ["belge", "Ekim 2026 belgenizi kesin."]],
        )
        self.assertEqual([b["cumle"], b["toplam"]], ["3 iş yanıtınızı bekliyor.", 3])
        self.assertEqual([s["durum_cumlesi"] for s in b["satirlar"][:2]], ["Yanıt bekliyor. Talep 1 saat önce açıldı.", "Yanıt bekliyor. Talep 30 dakika önce açıldı."])
        belge = b["satirlar"][2]
        self.assertEqual([belge["durum_cumlesi"], belge["vurgu"], belge["baglanti"]["adres_kimligi"]], ["Ödeme için belgeniz bekleniyor.", "bekliyor", "belgeler"])
        self.assertEqual(belge["kayit"]["nesne"], "odeme")
        # Süresi geçen talep yalnız "Önce bunlar" bölümündedir.
        self.assertNotIn("Stok ekranı açılmıyor", metin(b))
        self.assertEqual(b["tumu"], {"metin": "Açık destek taleplerini açın", "adres_kimligi": "crm-destek", "parametreler": {}, "arama": {"durum": "acik"}})

    def test_yeniler_bolumu_onceki_is_gununden_beri_geleni_verir_ve_ayni_adayi_iki_kez_gostermez(self):
        b = self.bolum(ORTAK, "yeniler")
        adaylar = [[s["tur"], s["baslik"], s["kayit_adi"], s["durum_cumlesi"]] for s in b["satirlar"] if s["tur"] == "aday"]
        self.assertEqual(adaylar, [["aday", "Gül Aydın", "Aydın Oyuncak", "Dün geldi."]])
        self.assertEqual(b["cumle"], f"Dünden beri {b['toplam']} yeni kayıt geldi.")
        self.assertEqual(b["tumu"]["arama"], {"adim": "arama"})
        # Dün gelen aday bugün ağ liderine atanır. Aday hem yeni hem yeni atanmış olur. Satır tektir.
        aday = self.govde(SAHIP, "crm/adaylar/ADY-0005")["aday"]
        self.yaz(SAHIP, "PATCH", "crm/adaylar/ADY-0005", {"sahip_kodu": "istoc-cozum-03", "surum": aday["surum"]}, 200)
        lider = self.bolum(LIDER, "yeniler")
        self.assertEqual([s["baslik"] for s in lider["satirlar"] if s["baglanti"]["parametreler"].get("adayKodu") == "ADY-0005"], ["Gül Aydın"])
        # Eski bir adayın atanması ayrı bir "Atama" satırı olur.
        eski = self.govde(SAHIP, "crm/adaylar/ADY-0001")["aday"]
        self.yaz(SAHIP, "PATCH", "crm/adaylar/ADY-0001", {"sahip_kodu": "istoc-cozum-03", "surum": eski["surum"]}, 200)
        lider = self.bolum(LIDER, "yeniler")
        atama = next(s for s in lider["satirlar"] if s["baglanti"]["parametreler"].get("adayKodu") == "ADY-0001")
        self.assertEqual([atama["tur_adi"], atama["durum_cumlesi"], atama["vurgu"]], ["Atama", "Bugün size atandı.", "yeni"])

    def test_pazartesi_gunu_onceki_is_gunu_cumadir(self):
        self.zaman(datetime.datetime(2026, 11, 16, 9, 0, 0))
        self.aday_ekle(ORTAK, "Cuma Adayı", "2026-11-13")
        self.aday_ekle(ORTAK, "Perşembe Adayı", "2026-11-12")
        b = self.bolum(ORTAK, "yeniler")
        self.assertIn("13 Kasım 2026 Cuma gününden beri", b["cumle"])
        cumleler = {s["baslik"]: s["durum_cumlesi"] for s in b["satirlar"]}
        self.assertEqual(cumleler.get("Cuma Adayı"), "13 Kasım 2026 Cuma günü geldi.")
        self.assertNotIn("Perşembe Adayı", cumleler)

    def test_ortak_baska_ortagin_isini_gormez_lider_ekibini_gorur(self):
        ortak = "".join(metin(self.bolum(ORTAK, k)) for k in BOLUMLER["ortak"])
        # Ozan Tekin ağ liderinin adayıdır. Hakan Bozkurt başka ortağın kişisidir.
        for yasak in ("Ozan Tekin", "Ege Ambalaj", "Hakan Bozkurt", "Şantiye paketinde", "Seda Kılıç"):
            self.assertNotIn(yasak, ortak)
        lider = "".join(metin(self.bolum(LIDER, k)) for k in BOLUMLER["ag-lideri"])
        self.assertIn("Ozan Tekin", lider)
        self.assertNotIn("Mehmet Öztürk", lider)

    def test_gun_gece_yarisi_degisir(self):
        """Günün sınırı sitenin saat diliminde gece yarısıdır. Bugünün görevi ertesi gün geciken görev olur."""
        self.zaman(datetime.datetime(2026, 11, 18, 23, 59, 59))
        self.assertEqual(self.govde(ORTAK, "bugun")["tarih"], "2026-11-18")
        bugunku = [s["baslik"] for s in self.bolum(ORTAK, "isler")["satirlar"] if s["tur"] == "gorev"]
        self.assertEqual(bugunku, ["Adayı arayın.", "Adayı yeniden arayın.", "Sözleşme taslağını gönderin."])
        self.zaman(datetime.datetime(2026, 11, 19, 0, 0, 0))
        self.assertEqual(self.govde(ORTAK, "bugun")["tarih"], "2026-11-19")
        once = {s["baslik"]: s["durum_cumlesi"] for s in self.bolum(ORTAK, "once")["satirlar"] if s["tur"] == "gorev"}
        for baslik in bugunku:
            self.assertEqual(once.get(baslik), "1 gün gecikti.", baslik)
        self.assertEqual(once.get("Fiyat listesini gönderin."), "3 gün gecikti.")


class TestBugunYonetim(OzetTesti):
    def test_sahip_projenin_islerini_sorumlusuyla_gorur(self):
        b = self.bolum(SAHIP, "once")
        gorevler = [s for s in b["satirlar"] if s["tur"] == "gorev"]
        self.assertEqual(gorevler[0]["sorumlu_cumlesi"], "Sorumlusu Seda Özdemir.")
        self.assertTrue(all(s["sorumlu_cumlesi"] for s in gorevler))
        # İlk satır en çok geciken iştir: ay kapanışının son günü 5 Kasım 2026 Perşembe günüydü.
        self.assertEqual(
            [b["satirlar"][0]["tur"], b["satirlar"][0]["baslik"], b["satirlar"][0]["durum_cumlesi"]],
            ["ay-kapanisi", "Ekim 2026 ayını kapatın.", "Son gün 13 gün önceydi."],
        )
        self.assertEqual(b["satirlar"][0]["baglanti"], {"metin": "Ay kapanışını açın", "adres_kimligi": "yonetim-ay-kapanisi", "parametreler": {"ay": "2026-10"}, "arama": {}})
        self.assertEqual(b["satirlar"][0]["kayit"], {"nesne": "ay-kapanisi", "kimlik": "2026-10"})
        # Geciken görev sayısı projenin görev listesiyle aynıdır.
        liste = self.govde(SAHIP, "crm/gorevler")
        self.assertEqual(len(gorevler), liste["ozet"]["gecikti"])
        isler = self.bolum(SAHIP, "isler")
        self.assertEqual(len([s for s in isler["satirlar"] if s["tur"] == "gorev"]), liste["ozet"]["bugun"])
        self.assertEqual(isler["cumle"], f"Bugün {isler['toplam']} iş var.")
        cerceve = self.govde(SAHIP, "bugun")
        self.assertIn(f"ekibinizin {isler['toplam']} işi", cerceve["ozet_cumlesi"])

    def test_yediden_fazla_iste_yedi_satir_doner_ve_toplam_hepsini_sayar(self):
        once = self.bolum(SAHIP, "once")["toplam"]
        for sira in range(1, 7):
            self.gorev_ekle(ORTAK, "ADY-0001", f"Ek gecikmiş görev {sira}", f"2026-11-{sira:02d}")
        b = self.bolum(SAHIP, "once")
        self.assertEqual([b["toplam"], len(b["satirlar"])], [once + 6, 7])
        self.assertEqual([b["cumle"], b["fazlasi_cumlesi"]], [f"Geciken {once + 6} iş var.", f"{once + 6} işin ilk 7 tanesi görünüyor."])
        # En çok geciken öncedir: 1 Kasım görevi 17 gün gecikti.
        self.assertEqual([b["satirlar"][0]["baslik"], b["satirlar"][0]["durum_cumlesi"]], ["Ek gecikmiş görev 1", "17 gün gecikti."])
        gecikmeler = [s["durum_cumlesi"] for s in b["satirlar"]]
        self.assertEqual(gecikmeler[:6], ["17 gün gecikti.", "16 gün gecikti.", "15 gün gecikti.", "14 gün gecikti.", "13 gün gecikti.", "Son gün 13 gün önceydi."])

    def test_sahip_bekleyen_kararlari_gorur_sayi_karar_listesiyle_aynidir(self):
        frappe.set_user(SAHIP)
        beklenen = kararlar.kararlari_getir()["bekleyen_sayisi"]
        satirlar = [*self.bolum(SAHIP, "once")["satirlar"], *self.bolum(SAHIP, "bekleyenler")["satirlar"]]
        karar_satirlari = [s for s in satirlar if s["tur"] in ("karar", "ay-kapanisi")]
        self.assertEqual(len(karar_satirlari), beklenen)
        self.assertGreater(beklenen, 0)
        for s in karar_satirlari:
            if s["tur"] == "karar":
                self.assertEqual([s["baglanti"]["adres_kimligi"], s["kayit"]["nesne"]], ["yonetim-kararlar", "karar"])
        self.assertEqual(self.bolum(SAHIP, "bekleyenler")["cumle"].split(" iş ")[1], "yanıtınızı ya da onayınızı bekliyor.")
        # Operasyon kararları ve parayı görmez. Projenin taleplerini görür.
        operasyon = "".join(metin(self.bolum(OPERASYON, k)) for k in BOLUMLER["operasyon"])
        for yasak in ('"karar"', '"ay-kapanisi"', '"tahsilat"', "₺"):
            self.assertNotIn(yasak, operasyon)
        self.assertIn("Stok ekranı açılmıyor", operasyon)

    def test_muhasebe_satis_isi_gormez_yalniz_para_islerini_gorur(self):
        cerceve = self.govde(MUHASEBE, "bugun")
        self.assertEqual(cerceve["ozet_cumlesi"], "Geciken 1 iş var.")
        hepsi = metin(cerceve) + "".join(metin(self.bolum(MUHASEBE, k)) for k in BOLUMLER["muhasebe"])
        for yasak in ("Fiyat listesini", "Stok ekranı", "Akın Mobilya", "Gül Aydın", "crm-aday", "crm-firsat", "crm-destek-talep", "crm-gorevler"):
            self.assertNotIn(yasak, hepsi)
        once = self.bolum(MUHASEBE, "once")
        self.assertEqual([[s["tur"], s["baslik"]] for s in once["satirlar"]], [["ay-kapanisi", "Ekim 2026 ayını kapatın."]])
        # Önceki ayın kapanışı bitmedi. Ödeme talepleri açılmadı. Bağlantılar ay kapanışına gider.
        bekleyenler = self.bolum(MUHASEBE, "bekleyenler")
        self.assertEqual([bekleyenler["satirlar"], bekleyenler["cumle"]], [[], "Onayınızı ya da ödemenizi bekleyen iş yok."])
        para = self.bolum(MUHASEBE, "para")
        self.assertEqual(para["cumle"], "Yapılacak ödemeler.")
        for baglanti in (once["tumu"], bekleyenler["tumu"], para["tumu"], para["satirlar"][0]["baglanti"]):
            self.assertEqual(baglanti, {"metin": "Ay kapanışını açın", "adres_kimligi": "yonetim-ay-kapanisi", "parametreler": {"ay": "2026-10"}, "arama": {}})
        # Satırın rakamı ödeme listesinin ödenmemiş talepleriyle aynıdır.
        talepler = [t for t in self.govde(MUHASEBE, "odemeler")["odeme_talepleri"] if t["durum"] != "odendi" and t["ay"] == "2026-10"]
        toplam = round(sum(t["tutar"] for t in talepler), 2)
        self.assertEqual(para["satirlar"][0]["tutar"], toplam)
        self.assertEqual(para["satirlar"][0]["durum_cumlesi"], c.yapilacak_odeme_cumlesi(len(talepler), toplam, "2026-11-30"))
        self.assertRegex(para["satirlar"][0]["durum_cumlesi"], r"^\d+ ortağa toplam [\d.]+,\d\d ₺ ödenecek\. Ödeme günü 30 Kasım 2026 Pazartesi\.$")

    def test_muhasebe_onay_bekleyen_odeme_bildirimini_gorur(self):
        self.yaz(SAHIP, "POST", "crm/abonelik/odemeler", {"alanlar": {"odeme_tarihi": BUGUN, "tutar": 4500, "dekont_no": "DKT-OZET-1"}})
        b = self.bolum(MUHASEBE, "bekleyenler")
        self.assertEqual(b["cumle"], "1 iş onayınızı ya da ödemenizi bekliyor.")
        s = b["satirlar"][0]
        self.assertEqual([s["tur"], s["tur_adi"], s["baslik"], s["tutar"]], ["odeme-bildirimi", "Ödeme bildirimi", "Ödeme bildirimini inceleyin.", 4500])
        self.assertEqual(s["durum_cumlesi"], "4.500,00 ₺ ödeme 18 Kasım 2026 Çarşamba günü yapıldı.")
        self.assertEqual([s["baglanti"]["adres_kimligi"], s["kayit"]], ["crm-abonelik", None])
        self.assertIn("DKT-OZET-1", s["kayit_adi"])
        # Sahip ve ortak bu satırı görmez. Satır muhasebenin işidir.
        self.assertNotIn("DKT-OZET-1", metin(self.bolum(SAHIP, "bekleyenler")) + metin(self.bolum(ORTAK, "bekleyenler")))

    def test_kapanisi_biten_ayin_odemeleri_muhasebenin_isi_olur(self):
        """Ay kapanışı bitince ödeme talepleri açılır. O ayın işi artık ödemedir ve bağlantılar ödeme listesine gider."""
        from sales_partner_core.hakedis import kapanis as kapanis_modulu

        with patch.object(kapanis_modulu, "talepleri_acik_mi", lambda g, ay: True):
            bekleyenler = self.bolum(MUHASEBE, "bekleyenler")
            odeme = next(s for s in bekleyenler["satirlar"] if s["tur"] == "odeme-talebi")
            self.assertEqual([odeme["baslik"], odeme["durum_cumlesi"], odeme["vurgu"]], ["Ekim 2026 ödemelerini yapın.", "Ödeme günü 30 Kasım 2026 Pazartesi.", "bekliyor"])
            self.assertEqual(odeme["baglanti"], {"metin": "Ödeme taleplerini açın", "adres_kimligi": "yonetim-odemeler", "parametreler": {}, "arama": {"ay": "2026-10", "durum": "bekliyor"}})
            self.assertEqual(bekleyenler["tumu"]["arama"], {"ay": "2026-10", "durum": "bekliyor"})
            self.assertEqual(self.bolum(MUHASEBE, "para")["tumu"], {"metin": "Ödeme taleplerini açın", "adres_kimligi": "yonetim-odemeler", "parametreler": {}, "arama": {"ay": "2026-10"}})
            # Ödeme günü geçince iş "Önce bunlar" bölümüne geçer.
            self.zaman(datetime.datetime(2026, 12, 2, 10, 0, 0))
            once = self.bolum(MUHASEBE, "once")
            gecen = next(s for s in once["satirlar"] if s["anahtar"] == "odeme-talebi-2026-10")
            self.assertEqual([gecen["durum_cumlesi"], gecen["vurgu"]], ["Ödeme günü 2 gün önceydi.", "gecikti"])


class TestBugunPara(OzetTesti):
    def test_para_bolumu_ozet_ucundaki_rakamlari_soyler(self):
        ozet = self.govde(SAHIP, "ozet")
        b = self.bolum(SAHIP, "para")
        self.assertEqual([[s["tur"], s["tutar"]] for s in b["satirlar"]], [["tahsilat", ozet["tahsilat"]], ["hakedis", ozet["ortaklara_odenecek"]]])
        self.assertEqual(b["satirlar"][0]["durum_cumlesi"], c.tahsilat_cumlesi("Bu ay", ozet["tahsilat"]))
        self.assertEqual(b["satirlar"][1]["durum_cumlesi"], c.odenecek_cumlesi("2026-11", ozet["ortaklara_odenecek"]))
        self.assertEqual(b["satirlar"][1]["kayit"], {"nesne": "ay-kapanisi", "kimlik": "2026-11"})
        self.assertEqual([b["cumle"], b["tumu"]["adres_kimligi"]], ["Bu ayın tahsilatı ve ortaklara ödenecek tutar.", "yonetim-ay-kapanisi"])
        for kullanici in (ORTAK, LIDER):
            ozet = self.govde(kullanici, "ozet")
            b = self.bolum(kullanici, "para")
            self.assertEqual([s["tur"] for s in b["satirlar"]][:1], ["hakedis"])
            kazanc = b["satirlar"][0]
            self.assertEqual([kazanc["tutar"], kazanc["baslik"]], [ozet["bu_ay_hakedis"], "Kasım 2026 kazancınız"])
            self.assertRegex(kazanc["durum_cumlesi"], r"^Bu ay [\d.]+,\d\d ₺ kazandınız\.$")
            self.assertEqual(kazanc["kayit"], {"nesne": "hakedis-ayi", "kimlik": "2026-11"})
            # Beklenen ödemeler ortağın ödenmemiş kendi talepleridir.
            talepler = [t for t in self.govde(kullanici, "odemeler")["odeme_talepleri"] if t["durum"] != "odendi"]
            self.assertEqual(sorted(s["anahtar"] for s in b["satirlar"][1:]), sorted(f"odeme-{t['no']}" for t in talepler))
            self.assertEqual([b["cumle"], b["tumu"]], ["Kazancınız ve beklenen ödemeniz.", {"metin": "Ödemelerinizi açın", "adres_kimligi": "odemeler", "parametreler": {}, "arama": {}}])

    def test_mevcut_musteri_tutar_gormez_kadrolu_uzman_primini_gorur(self):
        frappe.set_user("Administrator")
        profil = frappe.db.get_value("SP Kullanici Profili", {"kullanici": ORTAK}, "name")
        frappe.db.set_value("SP Kullanici Profili", profil, "ortak_kodu", "istoc-musteri-01")
        b = self.bolum(ORTAK, "para")
        self.assertEqual([[s["durum_cumlesi"], s["tutar"], s["kayit"]] for s in b["satirlar"]], [["Bu ay ücretsiz ay kazanmadınız.", None, None]])
        self.assertNotIn("₺", metin(b))
        hakedis = self.govde(ORTAK, "dashboard/hakedis")
        toplam = self.govde(ORTAK, "ozet")["ucretsiz_kullanim"]["toplam_ucretsiz_ay"]
        self.assertEqual(hakedis["cumle"], f"Bu ay ücretsiz ay kazanmadınız. Toplam {toplam} ücretsiz ayınız var.")
        self.assertEqual([[r["anahtar"], r["deger_metni"]] for r in hakedis["rakamlar"]], [["kazanc", "0 ücretsiz ay"]])
        self.assertEqual([hakedis["kayit"], "₺" in metin(hakedis)], [None, False])
        kazanc = self.gosterge(ORTAK, "kazanc")
        self.assertEqual([kazanc["deger_metni"], kazanc["cumle"]], ["0 ücretsiz ay", "Bu ay ücretsiz ay kazanmadınız."])
        frappe.set_user("Administrator")
        frappe.db.set_value("SP Kullanici Profili", profil, "ortak_kodu", "istoc-kadrolu-01")
        b = self.bolum(ORTAK, "para")
        self.assertRegex(b["satirlar"][0]["durum_cumlesi"], r"^Bu ay [\d.]+,\d\d ₺ prim kazandınız\.$")

    def test_aciklanabilir_kayit_aciklama_ucunda_gercekten_vardir(self):
        """`kayit` alanı dolu olan her satırın açıklaması aynı kullanıcıya 200 döner. Öteki satırlarda alan boştur."""
        gorulen = set()
        for rol, kullanici in ROLLER.items():
            govdeler = [self.bolum(kullanici, k) for k in BOLUMLER[rol]]
            durum, hakedis = self.al(kullanici, "dashboard/hakedis")
            if durum == 200:
                govdeler.append({"satirlar": [hakedis, *((hakedis["kararlar"] or {}).get("satirlar") or [])]})
            for govde in govdeler:
                for s in govde["satirlar"]:
                    if s.get("tur") in ("gorev", "talep", "aday", "firsat", "gorusme", "odeme-bildirimi", "tahsilat"):
                        self.assertIsNone(s["kayit"], s["anahtar"])
                    if s["kayit"]:
                        durum, aciklama = self.al(kullanici, f"aciklama/{s['kayit']['nesne']}/{s['kayit']['kimlik']}")
                        self.assertEqual(durum, 200, f"{rol} {s['kayit']}: {aciklama}")
                        gorulen.add(s["kayit"]["nesne"])
        self.assertEqual(gorulen, {"karar", "ay-kapanisi", "odeme", "hakedis-ayi"})


class TestTalepKurali(OzetTesti):
    """Özet uçları destek talebini `GET /crm/destek/talepler` ucundaki kuralla görür. İki uç aynı talebi aynı adla verir."""

    def karsilastir(self, kullanici: str) -> int:
        from sales_partner_core.crm import ozet_talepleri
        from sales_partner_core.crm.depo import Depo
        from sales_partner_core.crm.ozet_sorgulari import Sorgular
        from sales_partner_core.crm.yetki import crm_baglami

        liste = self.govde(kullanici, "crm/destek/talepler")["talepler"]
        frappe.set_user(kullanici)
        sorgular = Sorgular(Depo(crm_baglami()), BUGUN)
        ozet = ozet_talepleri.gorunen_talepler(sorgular, AN, "2000-01-01")
        beklenen = sorted([t["kod"], t["musteri_adi"], t["durum"], t["acik"], (t["cozum_bitis_zamani"] or "")[:19], t["sorumlu_adi"]] for t in liste)
        bulunan = sorted(
            [t["kod"], t["musteri_adi"], t["durum"], t["acik"], t["bitis"].isoformat(timespec="seconds") if t["bitis"] else "", sorgular.rehber.ad(t["sorumlu"]) if t["sorumlu"] else None]
            for t in ozet
        )
        self.assertEqual(bulunan, beklenen, kullanici)
        # Dönem verilmezse yalnız açık talepler gelir.
        acik = ozet_talepleri.gorunen_talepler(sorgular, AN)
        self.assertEqual(sorted(t["kod"] for t in acik), sorted(t["kod"] for t in liste if t["acik"]), kullanici)
        return len(liste)

    def test_ozet_uclari_destek_listesiyle_ayni_talepleri_gorur(self):
        segika = sinama.ikinci_proje_ekibini_kur()
        # E-postayla eşleşen talep: adres ortağın adayının adresidir. Talep hiçbir kayda bağlı değildir.
        self.yaz(SAHIP, "POST", "crm/destek/talepler", {"alanlar": {"konu": "Bahçe paketi", "aciklama": "Bilgi istiyorum.", "kategori": "satis-oncesi", "musteri_eposta": "ADAY07@ornek.test"}})
        # Ortak başkasının kişisinin adresiyle talep açar. Müşterinin adını yalnız yönetim ekibi görür.
        self.yaz(ORTAK, "POST", "crm/destek/talepler", {"alanlar": {"konu": "Deneme", "aciklama": "Deneme.", "kategori": "satis-oncesi", "musteri_eposta": "kisi06@ornek.test"}})
        # Başka ortak, ilk ortağın kişisinin adresiyle aday açar. E-posta eşleşmesi bağın önüne geçmez.
        self.yaz(DIGER_ORTAK, "POST", "crm/adaylar", {"alanlar": {"ad": "Sahte Aday", "kurum_adi": "Sahte Kurum", "kaynak": "fuar", "eposta": "kisi01@ornek.test"}, "mukerrer_onayi": True})
        # Helpdesk ekranından açılan talep hiçbir kayda bağlı değildir. Projesi sitenin varsayılan projesidir.
        frappe.set_user("Administrator")
        frappe.get_doc({"doctype": "HD Ticket", "subject": "Dışarıdan açılan talep", "description": "<p>Merhaba</p>", "raised_by": "yabanci@ornek.test"}).insert()
        kullanicilar = (*ROLLER.values(), DIGER_ORTAK, *segika.values())
        for varsayilan in (None, "istoc", "segika"):
            with patch.dict(frappe.conf, {"sp_varsayilan_proje": varsayilan}):
                sayilar = {k: self.karsilastir(k) for k in kullanicilar}
            # Bağsız talep yalnız varsayılan projenin yönetim ekibine görünür.
            self.assertEqual(sayilar[SAHIP] - sayilar[segika["sahip"]] > 0, True)
            self.assertEqual(sayilar[segika["sahip"]], 1 if varsayilan == "segika" else 0, varsayilan)
        self.assertGreater(sayilar[ORTAK], sayilar[DIGER_ORTAK])


class TestKayitKurali(OzetTesti):
    """Özet sorguları liste uçlarıyla aynı kayıtları sayar: aday, fırsat ve görev. Kural her rolde ve ağ liderinin ekibinde aynıdır."""

    def karsilastir(self, kullanici: str) -> list[int]:
        from sales_partner_core.crm.depo import Depo
        from sales_partner_core.crm.ozet_sorgulari import Sorgular
        from sales_partner_core.crm.yetki import crm_baglami

        adaylar = self.govde(kullanici, "crm/adaylar")["adaylar"]
        gorevler = self.govde(kullanici, "crm/gorevler")["ozet"]
        hat = self.govde(kullanici, "crm/rapor")["hat"]
        frappe.set_user(kullanici)
        s = Sorgular(Depo(crm_baglami()), BUGUN)
        self.assertEqual(sum(s.aday_gunleri("2000-01-01", "2100-01-01").values()), len(adaylar), kullanici)
        self.assertEqual([s.gorevler("gecikti", 1)[1], s.gorevler("bugun", 1)[1]], [gorevler["gecikti"], gorevler["bugun"]], kullanici)
        acik = {a["kod"] for a in s.d.asamalar if a["acik"]}
        dagilim = [(s.asama_kodu(f.status), int(f.adet), float(f.tutar or 0)) for f in s.firsat_dagilimi()]
        bulunan = [
            sum(n for kod, n, _ in dagilim if kod in acik),
            round(sum(t for kod, _, t in dagilim if kod in acik), 2),
            sum(n for kod, n, _ in dagilim if kod == "kazanildi"),
            sum(n for kod, n, _ in dagilim if kod == "kaybedildi"),
        ]
        self.assertEqual(bulunan, [hat["acik_sayisi"], hat["acik_tutar"], hat["kazanilan_sayisi"], hat["kaybedilen_sayisi"]], kullanici)
        # Kapanan fırsatların sayısı da aynıdır: her kapanan fırsatın bir kapanış günü vardır.
        kapanan = s.kapanan_firsatlar("2000-01-01", "2100-01-01")
        self.assertEqual(sum(int(k.adet) for k in kapanan), hat["kazanilan_sayisi"] + hat["kaybedilen_sayisi"], kullanici)
        return [len(adaylar), hat["acik_sayisi"], gorevler["gecikti"] + gorevler["bugun"]]

    def test_ozet_sorgulari_liste_uclariyla_ayni_kayitlari_sayar(self):
        segika = sinama.ikinci_proje_ekibini_kur()
        # Sorumlusu olmayan aday varsayılan projenin kaydıdır. Varsayılan proje yoksa hiçbir projenin değildir.
        frappe.set_user("Administrator")
        sahipsiz = self.aday_ekle(ORTAK, "Sahipsiz Aday", BUGUN)
        frappe.db.set_value("CRM Lead", {"sp_kod": sahipsiz}, "lead_owner", None, update_modified=False)
        # Müşteri desteği satış raporunu göremez. Karşılaştırma o raporla yapılır.
        kullanicilar = (*ROLLER.values(), DIGER_ORTAK, *(k for rol, k in segika.items() if rol != "destek"))
        sonuclar = {}
        for varsayilan in (None, "istoc", "segika"):
            with patch.dict(frappe.conf, {"sp_varsayilan_proje": varsayilan}):
                sonuclar[varsayilan] = {k: self.karsilastir(k) for k in kullanicilar}
        # Sahipsiz aday yalnız varsayılan projenin yönetim ekibine görünür. Ortaklara hiç görünmez.
        self.assertEqual([sonuclar[v][SAHIP][0] for v in (None, "istoc", "segika")], [12, 13, 12])
        self.assertEqual([sonuclar[v][segika["sahip"]][0] for v in (None, "istoc", "segika")], [0, 0, 1])
        self.assertEqual({sonuclar[v][ORTAK][0] for v in sonuclar}, {7})
        for v in sonuclar:
            self.assertEqual(sonuclar[v][MUHASEBE], sonuclar[v][SAHIP], v)

    def test_ag_lideri_ekibinin_kayitlarini_da_sayar(self):
        if not satis_ekibi_var():
            self.skipTest("tradehub_core kurulu değil. Satış ekibi tablosu yok.")
        once = self.karsilastir(LIDER)
        frappe.set_user("Administrator")
        ekip = frappe.get_doc({"doctype": "Sales Team", "team_name": "Özet Ekibi", "leader": LIDER, "is_active": 1, "members": [{"agent": ORTAK}]})
        ekip.flags.ignore_validate = True
        ekip.insert(ignore_permissions=True)
        sonra = self.karsilastir(LIDER)
        # Lider kendi 3 adayını ve ekip üyesinin 7 adayını görür.
        self.assertEqual([once[0], sonra[0]], [3, 10])
        gorevler = {s["baslik"] for s in self.bolum(LIDER, "once")["satirlar"]}
        self.assertIn("Fiyat listesini gönderin.", gorevler)
        self.assertNotIn("Seda Kılıç", metin(self.bolum(LIDER, "once")))
        adaylar = self.govde(LIDER, "crm/adaylar")["adaylar"]
        bu_ay = len([a for a in adaylar if "2026-11-01" <= a["kayit_tarihi"] <= BUGUN])
        self.assertEqual([self.gosterge(LIDER, "yeni-aday")["deger_metni"], bu_ay > 5], [str(bu_ay), True])


class TestBosGunVeHata(OzetTesti):
    def setUp(self):
        super().setUp()
        try:
            self.segika = sinama.ikinci_proje_ekibini_kur()
        except BaseException:
            self.tearDown()
            raise

    def test_bos_gunde_is_bolumleri_gelmez_ve_siradaki_is_soylenir(self):
        operasyon = self.segika["operasyon"]
        cerceve = self.govde(operasyon, "bugun")
        self.assertEqual([cerceve["bolumler"], cerceve["ana_eylem"], cerceve["ozet_cumlesi"]], [[], None, "Bugün bekleyen işiniz yok."])
        self.assertEqual(
            cerceve["bos_gun"],
            {
                "baslik": "Bugün bekleyen işiniz yok.",
                "cumle": "Geciken iş, bugünün işi ve yanıt bekleyen iş yok.",
                "siradaki_cumle": "Sıradaki iş 10 Aralık 2026 Perşembe günü. “Marmara Bordro paket alımı” fırsatının kapanış günü.",
                "baglanti": {"metin": "Fırsatı açın", "adres_kimligi": "crm-firsat", "parametreler": {"firsatKodu": "FRS-5001"}, "arama": {}},
            },
        )
        # Bölümler tek başına da çalışır ve yokluğu söyler.
        cumleler = [self.bolum(operasyon, k)["cumle"] for k in BOLUMLER["operasyon"]]
        self.assertEqual(cumleler, ["Geciken iş yok.", "Bugün için planlı iş yok.", "Yanıtınızı bekleyen iş yok.", "Dünden beri yeni kayıt gelmedi."])
        # Daha yakın günlü bir görev sıradaki iş olur.
        ortak = self.segika["ortak"]
        aday = self.aday_ekle(ortak, "Eski Segika Adayı", "2026-10-01")
        self.gorev_ekle(ortak, aday, "Sözleşmeyi hazırlayın.", "2026-11-25")
        cerceve = self.govde(operasyon, "bugun")
        self.assertEqual(cerceve["bos_gun"]["siradaki_cumle"], "Sıradaki iş 25 Kasım 2026 Çarşamba günü. “Sözleşmeyi hazırlayın.” görevinin günü.")
        self.assertEqual(cerceve["bos_gun"]["baglanti"]["parametreler"], {"adayKodu": aday})

    def test_bos_gunde_para_goren_rol_yalniz_para_bolumunu_alir(self):
        # Segika ağ liderinin işi yoktur ama hakedişi vardır.
        cerceve = self.govde(self.segika["ag-lideri"], "bugun")
        self.assertEqual([b["kimlik"] for b in cerceve["bolumler"]], ["para"])
        self.assertEqual([cerceve["bos_gun"]["baslik"], cerceve["bos_gun"]["siradaki_cumle"], cerceve["bos_gun"]["baglanti"]], ["Bugün bekleyen işiniz yok.", None, None])

    def test_bir_bolumun_hatasi_oteki_bolumleri_ve_cerceveyi_durdurmaz(self):
        def bozuk(self_):
            raise RuntimeError("takvim okunamadı")

        with patch.object(bugun.Gun, "takvim_satirlari", bozuk):
            cerceve = self.govde(ORTAK, "bugun")
            # Hatalı bölüm listede kalır. Gün boş sayılmaz. Öteki bölümlerin sayıları cümlededir.
            self.assertEqual([b["kimlik"] for b in cerceve["bolumler"]], BOLUMLER["ortak"])
            self.assertIsNone(cerceve["bos_gun"])
            self.assertIn("Geciken 3 iş", cerceve["ozet_cumlesi"])
            for kimlik in ("once", "bekleyenler", "yeniler", "para"):
                self.assertEqual(self.al(ORTAK, f"bugun/bolumler/{kimlik}")[0], 200, kimlik)
            with self.assertRaises(RuntimeError):
                self.al(ORTAK, "bugun/bolumler/isler")

    def test_helpdesk_kurulu_degilse_uclar_talepsiz_calisir(self):
        with patch.object(destek, "kurulu", lambda: False):
            for yol, sorgu in ALTI_UC:
                frappe.set_user(SAHIP)
                durum, govde, _ = sinama.cagir("GET", yol, sorgu=sorgu)
                self.assertEqual([yol, durum], [yol, 200])
                self.assertNotIn("crm-destek-talep", metin(govde))
            self.assertEqual(self.gosterge(SAHIP, "acik-talep")["cumle"], "Açık destek talebi yok.")

    def test_profili_olmayan_kullanici_crm_uclarindaki_kurali_alir(self):
        frappe.set_user("Administrator")
        eposta = "profilsiz.ozet@ornek.test"
        kullanici = frappe.get_doc({"doctype": "User", "email": eposta, "first_name": "Profilsiz", "send_welcome_email": 0, "enabled": 1}).insert()
        # CRM rolü de profili de olmayan hesap: CRM uçlarındaki gibi 403 `profil-yok`.
        for yol, sorgu in ALTI_UC:
            frappe.set_user(eposta)
            durum, govde, _ = sinama.cagir("GET", yol, sorgu=sorgu)
            self.assertEqual([yol, durum, govde["kod"]], [yol, 403, "profil-yok"])
        frappe.set_user("Administrator")
        kullanici.add_roles("Sales User")
        # İki proje var ve varsayılan proje ayarı yok: proje belirlenemez. Yanıt yine 403 olur.
        self.assertEqual(self.al(eposta, "bugun")[0], 403)
        with patch.dict(frappe.conf, {"sp_varsayilan_proje": "istoc"}):
            # Profili olmayan satış kullanıcısı varsayılan projenin ortağıdır. Kendi kaydı yoktur. Para bilgisi alamaz.
            cerceve = self.govde(eposta, "bugun")
            self.assertEqual([cerceve["bolumler"], cerceve["bos_gun"]["baslik"]], [[], "Bugün bekleyen işiniz yok."])
            self.assertEqual(self.al(eposta, "bugun/bolumler/para")[0], 404)
            self.assertEqual(self.bolum(eposta, "once")["toplam"], 0)
            pano = self.govde(eposta, "dashboard")
            self.assertEqual([pano["hakedis_var"], pano["ozet_cumlesi"]], [False, "Bu ay yeni aday gelmedi ve fırsat kazanılmadı."])
            self.assertEqual([g["anahtar"] for g in self.govde(eposta, "dashboard/gostergeler")["gostergeler"]], SATIS_ANAHTARLARI)
            self.assertEqual(self.al(eposta, "dashboard/hakedis")[0], 404)
            hepsi = "".join(metin(self.al(eposta, yol, **(sorgu or {}))[1]) for yol, sorgu in ALTI_UC)
            for iz in (*ISTOC_IZLERI, "₺ kazandınız", "Marmara"):
                self.assertNotIn(iz, hepsi)


class TestDashboardDonem(OzetTesti):
    def test_donem_cercevesi_ve_gecersiz_donem(self):
        pano = self.govde(SAHIP, "dashboard")
        self.assertEqual([pano["donem"], pano["donem_adi"]], ["bu-ay", "Bu ay"])
        self.assertEqual(pano["aralik_cumlesi"], "1 Kasım 2026 Pazar ile 18 Kasım 2026 Çarşamba arası.")
        self.assertEqual([pano["onceki_donem_adi"], pano["karsilastirma_cumlesi"]], ["Geçen ayın ilk 18 günü", "Rakamlar şu dönemle karşılaştırılır: Geçen ayın ilk 18 günü."])
        self.assertEqual(pano["donemler"], [{"kod": "bu-hafta", "ad": "Bu hafta"}, {"kod": "bu-ay", "ad": "Bu ay"}, {"kod": "bu-ceyrek", "ad": "Bu çeyrek"}])
        hafta = self.govde(SAHIP, "dashboard", donem="bu-hafta")
        self.assertEqual([hafta["aralik_cumlesi"], hafta["onceki_donem_adi"]], ["16 Kasım 2026 Pazartesi ile 18 Kasım 2026 Çarşamba arası.", "Geçen haftanın ilk 3 günü"])
        ceyrek = self.govde(SAHIP, "dashboard", donem="bu-ceyrek")
        self.assertEqual([ceyrek["aralik_cumlesi"], ceyrek["onceki_donem_adi"]], ["1 Ekim 2026 Perşembe ile 18 Kasım 2026 Çarşamba arası.", "Geçen çeyreğin ilk 49 günü"])
        hata = {"kod": "donem-gecersiz", "mesaj": "Dönem bu-hafta, bu-ay ya da bu-ceyrek olmalı."}
        for yol in ("dashboard", "dashboard/gostergeler", "dashboard/grafikler/huni", "dashboard/grafikler/olmayan", "dashboard/hakedis"):
            for kullanici in (SAHIP, ORTAK, MUHASEBE, OPERASYON):
                for donem in ("bu-yil", "", "BU-AY", "bu-ay "):
                    self.assertEqual(self.al(kullanici, yol, donem=donem), (400, hata), f"{kullanici} {yol} {donem!r}")
        # Dönem geçerliyse bilinmeyen grafik 404 döner.
        self.assertEqual(self.al(SAHIP, "dashboard/grafikler/olmayan", donem="bu-ay"), (404, {"kod": "kayit-yok", "mesaj": "Aradığınız kayıt bulunamadı."}))

    def test_donem_ay_sonunu_ve_yil_sonunu_gecer(self):
        # Kayıtlar: önceki yılın son haftası, yeni yılın ilk günü ve aralık ayının ortası.
        self.aday_ekle(ORTAK, "Yıl Sonu Adayı", "2026-12-30")
        self.aday_ekle(ORTAK, "Yeni Yıl Adayı", "2027-01-01")
        self.aday_ekle(ORTAK, "Aralık Adayı", "2026-12-15")
        self.aday_ekle(ORTAK, "Geçen Hafta Adayı", "2026-12-22")
        self.firsat_ekle(ORTAK, "Yıl Sonu Satışı", 10000, "kazanildi", "2026-12-31")
        self.firsat_ekle(ORTAK, "Yeni Yıl Satışı", 5000, "kazanildi", "2027-01-01")
        # 1 Ocak 2027 Cuma günüdür. Hafta 28 Aralık 2026 Pazartesi günü başlar.
        self.zaman(datetime.datetime(2027, 1, 1, 12, 0, 0))
        hafta = self.govde(ORTAK, "dashboard", donem="bu-hafta")
        self.assertEqual(hafta["aralik_cumlesi"], "28 Aralık 2026 Pazartesi ile 1 Ocak 2027 Cuma arası.")
        self.assertEqual(hafta["ozet_cumlesi"], "Bu hafta 2 yeni aday geldi ve 2 fırsat kazanıldı.")
        yeni = self.gosterge(ORTAK, "yeni-aday", "bu-hafta")
        self.assertEqual([yeni["deger_metni"], yeni["degisim"]["metin"], yeni["degisim"]["cumle"]], ["2", "1 fazla", "Geçen haftanın ilk 5 gününde 1 aday gelmişti."])
        zaman = self.govde(ORTAK, "dashboard/grafikler/zaman", donem="bu-hafta")
        self.assertEqual(zaman["kategoriler"], ["28 Aralık", "29 Aralık", "30 Aralık", "31 Aralık", "1 Ocak"])
        self.assertEqual([s["degerler"] for s in zaman["seriler"]], [[0, 0, 1, 0, 1], [0, 0, 0, 1, 1]])
        # Bu ay yalnız ocak ayını sayar. Önceki dönem aralık ayının ilk günüdür.
        ay = self.govde(ORTAK, "dashboard", donem="bu-ay")
        self.assertEqual([ay["aralik_cumlesi"], ay["ozet_cumlesi"]], ["1 Ocak 2027 Cuma ile 1 Ocak 2027 Cuma arası.", "Bu ay 1 yeni aday geldi ve 1 fırsat kazanıldı."])
        kazanilan = self.gosterge(ORTAK, "kazanilan", "bu-ay")
        self.assertEqual([kazanilan["deger_metni"], kazanilan["degisim"]["metin"]], ["5.000,00 ₺", "Önceki dönemde yoktu"])
        # Çeyrek 1 Ocak günü başlar. Önceki çeyrek 1 Ekim günü başlar.
        ceyrek = self.govde(ORTAK, "dashboard", donem="bu-ceyrek")
        self.assertEqual([ceyrek["aralik_cumlesi"], ceyrek["onceki_donem_adi"]], ["1 Ocak 2027 Cuma ile 1 Ocak 2027 Cuma arası.", "Geçen çeyreğin ilk 1 günü"])
        self.assertEqual(self.govde(ORTAK, "dashboard/grafikler/zaman", donem="bu-ceyrek")["kategoriler"], ["Ocak 2027"])
        # 31 Aralık günü ay dönemi aralık ayının tamamıdır: dört aday ve bir satış.
        self.zaman(datetime.datetime(2026, 12, 31, 12, 0, 0))
        aralik = self.govde(ORTAK, "dashboard", donem="bu-ay")
        self.assertEqual([aralik["onceki_donem_adi"], aralik["ozet_cumlesi"]], ["Geçen ayın ilk 31 günü", "Bu ay 3 yeni aday geldi ve 1 fırsat kazanıldı."])
        zaman = self.govde(ORTAK, "dashboard/grafikler/zaman", donem="bu-ay")
        self.assertEqual(zaman["kategoriler"], ["1–7 Aralık", "8–14 Aralık", "15–21 Aralık", "22–28 Aralık", "29–31 Aralık"])
        self.assertEqual(zaman["seriler"][0]["degerler"], [0, 0, 1, 1, 1])
        # Önceki dönem kasım ayının tamamıdır: kasımda 30 gün vardır. Örnek veride kasımda ortağın 5 adayı vardır.
        yeni = self.gosterge(ORTAK, "yeni-aday", "bu-ay")
        self.assertEqual([yeni["deger_metni"], yeni["degisim"]["cumle"]], ["3", "Geçen ayın ilk 31 gününde 5 aday gelmişti."])

    def test_firsatin_kapandigi_gun_asama_gecisinin_gunudur(self):
        # Ekim sonunda ve kasım başında kazanılan iki fırsat. Geçiş günü ay sınırının iki yanındadır.
        once = self.gosterge(ORTAK, "kazanilan")
        self.firsat_ekle(ORTAK, "Ekim Sonu Satışı", 7000, "kazanildi", "2026-10-31")
        self.firsat_ekle(ORTAK, "Kasım Başı Satışı", 3000, "kazanildi", "2026-11-01")
        self.firsat_ekle(ORTAK, "Ekim Kaybı", 2000, "kaybedildi", "2026-10-10")
        simdi = self.gosterge(ORTAK, "kazanilan")
        self.assertEqual(simdi["cumle"], "Bu ay 2 fırsat kazanıldı.")
        self.assertEqual(simdi["deger_metni"], "21.750,50 ₺")
        self.assertEqual(once["deger_metni"], "18.750,50 ₺")
        # Önceki dönem ekim ayının ilk 18 günüdür. 31 Ekim satışı o döneme girmez. 10 Ekim kaybı girer.
        donusum = self.gosterge(ORTAK, "donusum")
        self.assertEqual([donusum["degisim"]["cumle"], donusum["degisim"]["metin"]], ["Geçen ayın ilk 18 gününde oran %0 idi.", "67 puan arttı"])
        # Çeyrek ekim ayını da sayar: üç satış ve iki kayıp.
        ceyrek = self.gosterge(ORTAK, "donusum", "bu-ceyrek")
        self.assertEqual([ceyrek["deger_metni"], ceyrek["cumle"]], ["%60", "Bu çeyrek kapanan 5 fırsatın 3 tanesi kazanıldı."])
        zaman = self.govde(ORTAK, "dashboard/grafikler/zaman", donem="bu-ceyrek")
        self.assertEqual([zaman["kategoriler"], zaman["seriler"][1]["degerler"]], [["Ekim 2026", "Kasım 2026"], [1, 2]])
        kayip = self.govde(ORTAK, "dashboard/grafikler/kayip-nedenleri", donem="bu-ceyrek")
        self.assertEqual(kayip["ozet"], "Bu çeyrek 2 fırsat kaybedildi. En sık neden “Fiyat yüksek geldi”.")
        self.assertEqual(kayip["tablo"]["satirlar"], [{"anahtar": "fiyat", "hucreler": ["Fiyat yüksek geldi", "2", "33.000,00 ₺"]}])


class TestDashboardRakamlari(OzetTesti):
    def test_her_rol_kendi_rakamlarini_grafiklerini_ve_hakedis_bolumunu_alir(self):
        for rol, kullanici in ROLLER.items():
            liste = self.govde(kullanici, "dashboard/gostergeler")
            self.assertEqual([rol, liste["donem"], [g["anahtar"] for g in liste["gostergeler"]]], [rol, "bu-ay", GOSTERGELER[rol]])
            pano = self.govde(kullanici, "dashboard")
            beklenen = [] if rol == "muhasebe" else [g for g in GRAFIKLER if g != "temsilciler" or rol in ("sahip", "operasyon")]
            self.assertEqual([rol, [g["kimlik"] for g in pano["grafikler"]], pano["hakedis_var"]], [rol, beklenen, rol != "operasyon"])
            for grafik in GRAFIKLER:
                durum, govde = self.al(kullanici, f"dashboard/grafikler/{grafik}")
                self.assertEqual([rol, grafik, durum], [rol, grafik, 200 if grafik in beklenen else 404])
                if durum == 200:
                    self.assertEqual([govde["kimlik"], govde["baslik"]], [grafik, c.GRAFIK_BASLIKLARI[grafik]])
                    for seri in govde["seriler"]:
                        self.assertEqual(len(seri["degerler"]), len(govde["kategoriler"]))
            durum, hakedis = self.al(kullanici, "dashboard/hakedis")
            self.assertEqual([rol, durum], [rol, 404 if rol == "operasyon" else 200])
            if rol in ("sahip", "muhasebe"):
                anahtarlar = ["odenecek", "sirkete-kalan", "tahsilat"] if rol == "sahip" else ["odenecek", "tahsilat"]
                self.assertEqual([r["anahtar"] for r in hakedis["rakamlar"]], anahtarlar)
                self.assertEqual([hakedis["dagilim"]["baslik"], hakedis["dagilim"]["tablo"]["sutunlar"]], ["Türlere göre dağılım", ["Ortak türü", "Ödenecek tutar"]])
                self.assertEqual([hakedis["kapanis"]["durum"], hakedis["kapanis"]["durum_adi"], hakedis["kapanis"]["cumle"]], ["acik", "Açık", "Kasım 2026 ayı açık. Ay bitince kapanışı başlatın."])
                self.assertEqual(hakedis["kararlar"] is None, rol == "muhasebe")
                self.assertEqual(hakedis["kayit"], {"nesne": "ay-kapanisi", "kimlik": "2026-11"})
            elif rol != "operasyon":
                self.assertEqual([r["anahtar"] for r in hakedis["rakamlar"]], ["kazanc", "tahsilat"])
                self.assertEqual([hakedis["dagilim"], hakedis["kapanis"], hakedis["kararlar"]], [None, None, None])
                self.assertEqual(hakedis["kayit"], {"nesne": "hakedis-ayi", "kimlik": "2026-11"})
                self.assertIn("Ödeme günü 31 Aralık 2026 Perşembe.", hakedis["cumle"])

    def test_sahibin_rakamlari_ornek_veriden_hesaplanir_ve_listelerle_aynidir(self):
        g = {x["anahtar"]: x for x in self.govde(SAHIP, "dashboard/gostergeler")["gostergeler"]}
        self.assertEqual([g["yeni-aday"]["deger_metni"], g["yeni-aday"]["cumle"]], ["9", "Bu ay 9 yeni aday geldi."])
        self.assertEqual(g["yeni-aday"]["degisim"], {"yon": "artti", "ton": "iyi", "metin": "8 fazla", "cumle": "Geçen ayın ilk 18 gününde 1 aday gelmişti."})
        self.assertEqual([g["donusum"]["deger_metni"], g["donusum"]["cumle"]], ["%67", "Bu ay kapanan 3 fırsatın 2 tanesi kazanıldı."])
        self.assertEqual(g["donusum"]["degisim"]["metin"], "Karşılaştırma yok")
        self.assertEqual(g["donusum"]["baslik"], "Kapanan fırsatları kazanma oranı")
        self.assertEqual([g["acik-hat"]["deger_metni"], g["acik-hat"]["cumle"], g["acik-hat"]["degisim"]], ["624.500,00 ₺", "7 açık fırsatın toplam değeri 624.500,00 ₺.", None])
        self.assertEqual([g["kazanilan"]["deger_metni"], g["kazanilan"]["cumle"]], ["42.750,50 ₺", "Bu ay 2 fırsat kazanıldı."])
        self.assertEqual([g["teklif"]["deger_metni"], g["teklif"]["cumle"]], ["1", "Bu ay 1 teklif gönderildi. Kabul edilen teklif yok."])
        self.assertEqual(g["acik-talep"]["cumle"], "7 açık talebin 6 tanesi süresinde. Süreye uyum %86.")
        self.assertEqual([g["yeni-aday"]["baglanti"]["adres_kimligi"], g["donusum"]["baglanti"]["adres_kimligi"], g["ilk-yanit"]["baglanti"]["adres_kimligi"]], ["crm-adaylar", "crm-raporlar", "crm-destek-rapor"])
        # Liste uçlarıyla karşılaştırma: aynı kayıtlar sayılır.
        adaylar = self.govde(SAHIP, "crm/adaylar")["adaylar"]
        self.assertEqual(len([a for a in adaylar if "2026-11-01" <= a["kayit_tarihi"] <= BUGUN]), 9)
        hat = self.govde(SAHIP, "crm/rapor")["hat"]
        self.assertEqual([hat["acik_sayisi"], hat["acik_tutar"]], [7, 624500])
        talepler = self.govde(SAHIP, "crm/destek/talepler")["talepler"]
        acik = [t for t in talepler if t["acik"]]
        self.assertEqual([len(acik), len([t for t in acik if t["sla_durumu"] != "gecti"])], [7, 6])
        # İlk yanıt süresi: bu ay açılan ve yanıtlanan taleplerin ortalaması. Destek raporu bütün zamanların ortalamasıdır.
        self.assertRegex(g["ilk-yanit"]["cumle"], r"^Bu ay açılan taleplere ortalama .+ içinde ilk yanıt verildi\.$")
        # Para rakamları özet ucundaki rakamlardır.
        ozet = self.govde(SAHIP, "ozet")
        self.assertEqual(g["tahsilat"]["cumle"], c.tahsilat_cumlesi("Bu ay", ozet["tahsilat"]))
        self.assertEqual([g["hakedis"]["cumle"], g["hakedis"]["degisim"]], [c.odenecek_cumlesi("2026-11", ozet["ortaklara_odenecek"]), None])
        self.assertEqual(self.govde(MUHASEBE, "dashboard")["ozet_cumlesi"], c.tahsilat_cumlesi("Bu ay", ozet["tahsilat"]))
        bekleyen = self.gosterge(MUHASEBE, "bekleyen-odeme")
        talepler = [t for t in self.govde(MUHASEBE, "odemeler")["odeme_talepleri"] if t["durum"] != "odendi"]
        self.assertGreater(len(talepler), 0)
        self.assertEqual(bekleyen["cumle"], f"{len(talepler)} ödeme talebi ödenmeyi bekliyor.")
        self.assertEqual(bekleyen["baglanti"], {"metin": "Ödeme taleplerini açın", "adres_kimligi": "yonetim-odemeler", "parametreler": {}, "arama": {}})

    def test_ortak_yalniz_kendi_kayitlarindan_hesaplanan_rakamlari_gorur(self):
        g = {x["anahtar"]: x for x in self.govde(ORTAK, "dashboard/gostergeler")["gostergeler"]}
        self.assertEqual([g["yeni-aday"]["deger_metni"], g["acik-hat"]["cumle"]], ["5", "4 açık fırsatın toplam değeri 330.500,00 ₺."])
        self.assertEqual([g["kazanilan"]["deger_metni"], g["donusum"]["cumle"]], ["18.750,50 ₺", "Bu ay kapanan 2 fırsatın 1 tanesi kazanıldı."])
        adaylar = self.govde(ORTAK, "crm/adaylar")["adaylar"]
        self.assertEqual(len([a for a in adaylar if "2026-11-01" <= a["kayit_tarihi"] <= BUGUN]), 5)
        hat = self.govde(ORTAK, "crm/rapor")["hat"]
        self.assertEqual([hat["acik_sayisi"], hat["acik_tutar"]], [4, 330500])
        ozet = self.govde(ORTAK, "ozet")
        self.assertEqual([g["kazanc"]["deger_metni"], g["kazanc"]["degisim"]], [c.kazanc_degeri(ozet), None])
        self.assertEqual(g["kazanc"]["baglanti"], {"metin": "Ayın hakedişini açın", "adres_kimligi": "hakedis-ay", "parametreler": {"ay": "2026-11"}, "arama": {}})
        hakedis = self.govde(ORTAK, "dashboard/hakedis")
        self.assertEqual(hakedis["rakamlar"][1]["cumle"], c.musteri_odemesi_cumlesi(ozet["tahsilat"]))
        # Başka ortağın satışı ortağın yanıtında yoktur.
        hepsi = "".join(metin(self.al(ORTAK, yol, **(sorgu or {}))[1]) for yol, sorgu in ALTI_UC)
        for yasak in ("Kardelen", "Sibel Şahin", "Zeynep Doğan", "Ege Ambalaj", "24.000,00"):
            self.assertNotIn(yasak, hepsi)

    def test_grafikler_ozeti_serileri_ve_tabloyu_verir(self):
        huni = self.govde(SAHIP, "dashboard/grafikler/huni")
        self.assertEqual([huni["tur"], huni["ozet"]], ["huni", "7 açık fırsatın toplam değeri 624.500,00 ₺. En çok fırsat Görüşme aşamasında."])
        self.assertEqual([huni["kategoriler"], huni["seriler"]], [["Görüşme", "Teklif", "Pazarlık"], [{"ad": "Fırsat sayısı", "degerler": [3, 2, 2]}]])
        self.assertEqual(huni["tablo"]["satirlar"][0], {"anahtar": "gorusme", "hucreler": ["Görüşme", "3", "162.000,00 ₺"]})
        # Huninin sayıları fırsat panosunun sayılarıyla aynıdır.
        pano = self.govde(SAHIP, "crm/huni")
        self.assertEqual(sum(huni["seriler"][0]["degerler"]), self.govde(SAHIP, "crm/rapor")["hat"]["acik_sayisi"])
        self.assertTrue(pano)
        zaman = self.govde(SAHIP, "dashboard/grafikler/zaman")
        self.assertEqual([zaman["tur"], zaman["ozet"], zaman["kategoriler"]], ["cizgi", "Bu ay 9 yeni aday geldi ve 2 fırsat kazanıldı.", ["1–7 Kasım", "8–14 Kasım", "15–18 Kasım"]])
        self.assertEqual([s["degerler"] for s in zaman["seriler"]], [[4, 2, 3], [0, 2, 0]])
        temsilci = self.govde(SAHIP, "dashboard/grafikler/temsilciler")
        self.assertEqual([temsilci["tur"], temsilci["ozet"]], ["cubuk", "Bu ay en çok satışı Sibel Şahin yaptı. Tutar 24.000,00 ₺."])
        self.assertEqual(temsilci["tablo"]["sutunlar"], ["Temsilci", "Kazanılan fırsat", "Kazanılan tutar", "Açık fırsat"])
        self.assertEqual([s["hucreler"] for s in temsilci["tablo"]["satirlar"]], [["Sibel Şahin", "1", "24.000,00 ₺", "1"], ["Seda Özdemir", "1", "18.750,50 ₺", "4"], ["Zeynep Doğan", "0", "0,00 ₺", "2"]])
        # Kazanılan satış olmayan dönemde çubuk çizilmez. Tablo açık fırsat sayılarını yine gösterir.
        hafta = self.govde(SAHIP, "dashboard/grafikler/temsilciler", donem="bu-hafta")
        self.assertEqual([hafta["bos_cumle"], hafta["seriler"], len(hafta["tablo"]["satirlar"])], ["Bu hafta kazanılan fırsat yok.", [], 3])
        talep = self.govde(SAHIP, "dashboard/grafikler/talepler")
        self.assertEqual([talep["tur"], talep["ozet"]], ["halka", "Bu ay 9 destek talebi açıldı. 7 talep hâlâ sürüyor."])
        self.assertEqual(sum(talep["seriler"][0]["degerler"]), 9)
        kayip = self.govde(SAHIP, "dashboard/grafikler/kayip-nedenleri")
        self.assertEqual([kayip["ozet"], kayip["kategoriler"]], ["Bu ay 1 fırsat kaybedildi. En sık neden “Fiyat yüksek geldi”.", ["Fiyat yüksek geldi"]])
        # Kayıp nedenleri satış raporundaki nedenlerle aynıdır.
        rapor = self.govde(SAHIP, "crm/rapor")["kayip_nedenleri"]
        self.assertEqual([[n["ad"], str(n["firsat_sayisi"])] for n in rapor], [s["hucreler"][:2] for s in kayip["tablo"]["satirlar"]])
        bos = self.govde(SAHIP, "dashboard/grafikler/kayip-nedenleri", donem="bu-hafta")
        self.assertEqual([bos["bos_cumle"], bos["ozet"], bos["seriler"], bos["tablo"]["satirlar"]], ["Bu dönemde kaybedilen fırsat yok.", "Bu dönemde kaybedilen fırsat yok.", [], []])

    def test_hakedis_bolumu_ozet_ucuyla_ve_karar_listesiyle_aynidir(self):
        ozet = self.govde(SAHIP, "ozet")
        hakedis = self.govde(SAHIP, "dashboard/hakedis")
        self.assertEqual([hakedis["baslik"], hakedis["ay"], hakedis["cumle"]], ["Hakediş", "2026-11", c.odenecek_cumlesi("2026-11", ozet["ortaklara_odenecek"])])
        from sales_partner_core.bicim import tutar_metni

        self.assertEqual([r["deger_metni"] for r in hakedis["rakamlar"]], [tutar_metni(ozet[a]) for a in ("ortaklara_odenecek", "sirkete_kalan", "tahsilat")])
        self.assertEqual(hakedis["dagilim"]["seriler"][0]["degerler"], [t["tutar"] for t in ozet["ortak_odemesi_turleri"]])
        self.assertEqual(round(sum(hakedis["dagilim"]["seriler"][0]["degerler"]), 2), ozet["ortaklara_odenecek"])
        frappe.set_user(SAHIP)
        beklenen = kararlar.kararlari_getir()["bekleyen_sayisi"]
        self.assertEqual([hakedis["kararlar"]["toplam"], hakedis["kararlar"]["cumle"]], [beklenen, c.kararlar_cumlesi(beklenen)])
        self.assertEqual(hakedis["kararlar"]["tumu"], {"metin": "Bütün kararları açın", "adres_kimligi": "yonetim-kararlar", "parametreler": {}, "arama": {}})
        # Geciken karar öncedir.
        self.assertEqual(hakedis["kararlar"]["satirlar"][0]["vurgu"], "gecikti")
        self.assertLessEqual(len(hakedis["kararlar"]["satirlar"]), 5)


class TestOzetYalitimi(YalitimTesti):
    """Proje yalıtımı: iki yönde, bütün rollerde, altı uçta. Yanıtın bütün metninde öteki projenin izleri aranır."""

    def setUp(self):
        super().setUp()
        self._yama = patch.object(bugun, "simdi", lambda: AN)
        self._yama.start()
        self.addCleanup(self._yama.stop)
        frappe.set_user("Administrator")
        # İkinci projenin kayıtları testte bugün eklendi. Kayıt günleri örnek verinin gününe çekilir.
        for tablo, alan in (("CRM Lead", "lead_name"), ("CRM Deal", "sp_ad"), ("HD Ticket", "subject")):
            if frappe.db.exists("DocType", tablo):
                for ad in frappe.get_all(tablo, filters={alan: ("like", f"{GIZLI}%")}, pluck="name"):
                    frappe.db.set_value(tablo, ad, "creation", "2026-11-18 09:00:00", update_modified=False)
        if destek.kurulu():
            # Helpdesk'in karşılama talebi örnek veri değildir. Listeden çıkarılır.
            ornek = [*ORNEK_KODLAR, self.kodlar["talep"]]
            for ad in frappe.get_all("HD Ticket", filters={"sp_kod": ("not in", ornek)}, pluck="name"):
                frappe.db.set_value("HD Ticket", ad, "is_merged", 1, update_modified=False)

    def hepsi(self, kullanici: str) -> dict[str, object]:
        yanitlar = {}
        for yol, sorgu in ALTI_UC:
            durum, govde = self.istek(kullanici, "GET", yol, sorgu=sorgu)
            # Müşteri desteği hakediş ucunda 403 alır. Öteki roller görmediği parçada 404 alır.
            kapali = 403 if kullanici.startswith("destek") and yol == "dashboard/hakedis" else 404
            self.assertIn(durum, (200, kapali), f"{kullanici} {yol}: {govde}")
            yanitlar[f"{yol}?{sorgu}"] = govde
        return yanitlar

    def test_istoc_kullanicisi_segika_kaydini_segika_kullanicisi_istoc_kaydini_gormez(self):
        ekip = sinama.ikinci_proje_ekibini_kur()
        segika_izleri = (GIZLI, "Marmara", "FRS-5001", "KRM-5001", "KSI-5001", "segika", "Segika", *self.kodlar.values())
        for kullanici in ROLLER.values():
            for anahtar, govde in self.hepsi(kullanici).items():
                for iz in segika_izleri:
                    self.assertNotIn(iz, metin(govde), f"{kullanici} {anahtar}: {iz}")
        for rol, kullanici in ekip.items():
            for anahtar, govde in self.hepsi(kullanici).items():
                for iz in (*ISTOC_IZLERI, *ISTOC_KODLARI, "Mehmet Öztürk", "Gül Aydın", "istoc", "Seda Özdemir"):
                    self.assertNotIn(iz, metin(govde), f"{rol} {anahtar}: {iz}")

    def test_ikinci_projenin_kayitlari_yalniz_kendi_projesinin_sayilarini_degistirir(self):
        """İkinci projenin ortağının eklediği aday, görev, fırsat ve talep birinci projenin hiçbir sayısına girmez."""
        ortak, sahip = self.ikinci["ortak"], self.ikinci["sahip"]
        # İkinci projenin görevi 17 Kasım günlüdür: gecikti. Adayları bugün eklendi. Talebi açıktır.
        once = self.istek(sahip, "GET", "bugun/bolumler/once")[1]
        self.assertIn(f"{GIZLI} görev", metin(once))
        self.assertIn(f"{GIZLI} görev", metin(self.istek(ortak, "GET", "bugun/bolumler/once")[1]))
        yeniler = self.istek(sahip, "GET", "bugun/bolumler/yeniler")[1]
        self.assertIn(f"{GIZLI} İkinci", metin(yeniler))
        gostergeler = {g["anahtar"]: g for g in self.istek(sahip, "GET", "dashboard/gostergeler")[1]["gostergeler"]}
        self.assertEqual(gostergeler["yeni-aday"]["deger_metni"], "2")
        self.assertEqual(gostergeler["acik-hat"]["cumle"], "2 açık fırsatın toplam değeri 130.000,00 ₺.")
        # Birinci projenin sayıları örnek verinin sayılarıdır.
        istoc = {g["anahtar"]: g for g in self.istek(SAHIP, "GET", "dashboard/gostergeler")[1]["gostergeler"]}
        self.assertEqual([istoc["yeni-aday"]["deger_metni"], istoc["acik-hat"]["cumle"]], ["9", "7 açık fırsatın toplam değeri 624.500,00 ₺."])
        self.assertEqual(self.istek(ORTAK, "GET", "bugun/bolumler/once")[1]["toplam"], 3)

    def test_iki_projenin_para_rakamlari_ayridir(self):
        def para(kullanici):
            return [s["tutar"] for s in self.istek(kullanici, "GET", "bugun/bolumler/para")[1]["satirlar"]]

        istoc, segika = para(SAHIP), para(self.ikinci["sahip"])
        self.assertEqual(segika, [6272540, 1022835.6])
        self.assertEqual(istoc, [3795814.68, 529270.9])
        # Dashboard rakamları da aynı ayrımı taşır.
        for kullanici, tahsilat, odenecek in ((SAHIP, "3.795.814,68 ₺", "529.270,90 ₺"), (self.ikinci["sahip"], "6.272.540,00 ₺", "1.022.835,60 ₺")):
            g = {x["anahtar"]: x["deger_metni"] for x in self.istek(kullanici, "GET", "dashboard/gostergeler")[1]["gostergeler"]}
            self.assertEqual([g["tahsilat"], g["hakedis"]], [tahsilat, odenecek])
            hakedis = self.istek(kullanici, "GET", "dashboard/hakedis")[1]
            self.assertEqual([r["deger_metni"] for r in hakedis["rakamlar"] if r["anahtar"] in ("tahsilat", "odenecek")], [odenecek, tahsilat])
        # Ortağın kazancı kendi kazancıdır. İki projenin ortakları birbirinin tutarını görmez.
        kazanclar = {k: self.istek(k, "GET", "bugun/bolumler/para")[1]["satirlar"][0]["tutar"] for k in (ORTAK, self.ikinci["ortak"])}
        self.assertEqual(kazanclar, {ORTAK: 55171.75, self.ikinci["ortak"]: 41560})
        for kullanici, baskasi in ((ORTAK, "41.560,00"), (self.ikinci["ortak"], "55.171,75")):
            self.assertNotIn(baskasi, json.dumps(self.hepsi(kullanici), ensure_ascii=False))

    def test_baglantilar_adres_degil_sayfa_baglantisidir(self):
        """Backend adres yazmaz. Her bağlantı dört alanlı `SayfaBaglantisi` nesnesidir ve kimliği sözleşmedeki kimliktir."""
        kimlikler = {
            "crm-aday", "crm-firsat", "crm-kisi", "crm-kurum", "crm-destek-talep", "crm-gorevler", "crm-adaylar", "crm-firsatlar", "crm-destek",
            "crm-destek-rapor", "crm-raporlar", "crm-abonelik", "crm-bildirimler", "yonetim-kararlar", "yonetim-ay-kapanisi", "yonetim-odemeler",
            "yonetim-karlilik", "yonetim-ortaklar", "hakedis-ay", "odemeler", "belgeler", "musteriler",
        }  # fmt: skip
        gorulen = set()

        def gez(deger):
            if isinstance(deger, dict):
                if "adres_kimligi" in deger:
                    self.assertEqual(set(deger), BAGLANTI_ALANLARI)
                    self.assertIn(deger["adres_kimligi"], kimlikler)
                    self.assertTrue(all(isinstance(v, str) for v in (*deger["parametreler"].values(), *deger["arama"].values())))
                    self.assertTrue(deger["metin"].endswith(("açın", "açın.")), deger["metin"])
                    gorulen.add(deger["adres_kimligi"])
                for alt in deger.values():
                    gez(alt)
            elif isinstance(deger, list):
                for alt in deger:
                    gez(alt)

        for kullanici in (*ROLLER.values(), self.ikinci["sahip"], self.ikinci["ortak"]):
            govdeler = self.hepsi(kullanici)
            gez(list(govdeler.values()))
            self.assertNotRegex(json.dumps(govdeler, ensure_ascii=False), r'"/|https?://')
        self.assertGreaterEqual(len(gorulen), 12)
