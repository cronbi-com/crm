"""Okuma isteğinde yapılan yazıların testleri.

Frappe `GET` isteğinin yazdıklarını istek bitince geri alır. Yazı ancak `frappe.local.flags.commit` kalkarsa kalır.
Test yardımcısı `sinama.cagir` aynı kuralı uygular: bayrak kalkmadıysa okuma isteğinin yazdıklarını geri alır.
Bu dosya iki şeyi dener:
- Hiçbir `GET` ucu incelenmemiş bir yazı yapmaz. Yazan uçların listesi `YAZAN_UCLAR` değeridir.
- Yazan uç yazdığında Frappe'ye yazıyı kesinleştirmesini söyler. Yazmadığında söylemez.
Yapay zekâ isteği olan dört okuma ucu isteği denetim kaydına yazar. Ayrıntılı testleri `yapay_zeka/test_yz_denetimi.py` dosyasındadır.
Yazının çalışan sunucuda kaldığını `test_okuma_yazilari_http.py` dosyasındaki gerçek HTTP testleri dener.

Kabul cümlesi (hatırlatma): Günü gelen görev sorumlusuna bir kez hatırlatılır. Hatırlatma kodunu korur,
okundu yapılınca okunmuş kalır ve iki istek aynı anda gelse de iki kez yazılmaz.
"""

import re
from unittest.mock import patch

import frappe

from sales_partner_core import rest, sinama
from sales_partner_core.crm import bildirim
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, OPERASYON, ORTAK, SAHIP, CrmTesti
from sales_partner_core.yapay_zeka import yollar as yapay_zeka_yollari
from sales_partner_core.yapay_zeka.depo import FrappeDeposu

YAZMA = re.compile(r"^\s*(insert|update|delete|replace)\b", re.I)
# Yapay zekâ isteği olan okuma uçları: işlev -> örnek yol. Her biri isteği denetim kaydına yazar.
YAPAY_ZEKA_ORNEKLERI = {
    yapay_zeka_yollari.siradaki_adim: "yapay-zeka/siradaki-adim/aday/ADY-0001",
    yapay_zeka_yollari.rapor_anlatisi: "yapay-zeka/rapor-anlatisi/satis",
    yapay_zeka_yollari.ozet_getir: "yapay-zeka/ozet/crm-aday/ADY-0001",
    yapay_zeka_yollari.crm_aciklamasi: "aciklama/crm-aday/ADY-0001",
}
# Yol deseni -> örnek yol. Desen yol tablosundan okunur: desen değişirse liste kendiliğinden uyar.
YAPAY_ZEKA_YOLLARI = {desen: YAPAY_ZEKA_ORNEKLERI[is_] for yontem, desen, is_ in yapay_zeka_yollari.OZELLIK_YOLLARI if yontem == "GET" and is_ in YAPAY_ZEKA_ORNEKLERI}
# Okuma isteğinde yazan uçlar ve yazdıkları. Her biri incelendi ve yazısı kalıcı yapıldı.
YAZAN_UCLAR = {
    "crm/disa-aktar": "Denetim kaydına bir satır yazar.",
    "crm/bildirimler": "Günü gelen görevin hatırlatmasını yazar.",
    "crm/bildirimler/sayi": "Günü gelen görevin hatırlatmasını yazar.",
    r"taslaklar/(?P<kimlik>[^/]+)": "Hedefi değişen taslağı eskidi yapar ve işlemi kendisi kesinleştirir.",
    r"takvim-aboneligi/(?P<belirtec>[^/]+)\.ics": "Takvimin son okunduğu zamanı yazar.",
    **{desen: "Yapay zekâ isteğini denetim kaydına yazar." for desen in YAPAY_ZEKA_YOLLARI},
}
# Süreç içinde çağrılamayan uç. Bu uç oturum belirtecini yazar ve yazıyı kendisi kesinleştirir.
ATLANAN_UCLAR = {"oturum"}
ORNEK_KODLAR = {
    "adaylar": "ADY-0001", "firsatlar": "FRS-0001", "kisiler": "KSI-0001", "kurumlar": "KRM-0001",
    "teklifler": "TKL-0001", "talepler": "TLP-0001",
}  # fmt: skip
SORGULAR = {
    "crm/disa-aktar": {"tur": "aday"}, "crm/ara": {"q": "ak"}, "crm/ekler": {"kayit_turu": "aday", "kayit_kodu": "ADY-0001"},
    "crm/takvim": {"ay": "2026-11"}, "crm/gruplar": {"liste": "aday"}, "crm/sayim": {"liste": "aday"},
    "crm/liste-hunisi": {"liste": "kisi"}, "crm/is-cizelgesi": {"liste": "gorev"}, "crm/teklifler": {"firsat": "FRS-0001"},
    "yetkiler": {"ekran": "bugun"}, "asistan/arama": {"q": "ak"}, "hakedis": {"ay": "2026-11"},
}  # fmt: skip


class OkumaTesti(CrmTesti):
    def oku(self, kullanici: str, yol: str, sorgu: dict | None = None) -> tuple[int, object, list[str], bool]:
        """Okuma isteğini yönlendiriciden geçirir. `(durum, gövde, yazma sorguları, kesinleştirme bayrağı)` döner."""
        yazilan: list[str] = []
        asil = frappe.db.sql

        def izle(sorgu_metni, *girdiler, **adli):
            if YAZMA.match(str(sorgu_metni)):
                yazilan.append(" ".join(str(sorgu_metni).split())[:80])
            return asil(sorgu_metni, *girdiler, **adli)

        frappe.set_user(kullanici)
        with patch.object(frappe.db, "sql", izle):
            durum, govde, _ = sinama.cagir("GET", yol, None, sorgu)
        return durum, govde, yazilan, sinama.son_istek.bayrak


class TestGetUclariniTara(OkumaTesti):
    def yol_kur(self, desen: str) -> str:
        """Yol desenindeki değişkenleri örnek değerlerle doldurur."""
        if desen in YAPAY_ZEKA_YOLLARI:
            return YAPAY_ZEKA_YOLLARI[desen]
        onek = desen.split("/(?P<")[0].split("/")[-1]
        degerler = {"form": "aday", "ay": "2026-11", "kod": ORNEK_KODLAR.get(onek, "yok")}
        return re.sub(r"\(\?P<(\w+)>[^)]*\)", lambda m: degerler.get(m.group(1), "yok"), desen)

    def test_get_uclarindan_yalniz_incelenmis_olanlar_yazar_ve_yazdigini_kesinlestirir(self):
        """Yeni bir `GET` ucu yazı yaparsa bu test kalır. Yazıyı ya kaldırın ya da kalıcı yapın, sonra listeye ekleyin."""
        desenler = [desen for yontem, desen, _ in rest.YOLLAR if yontem == "GET" and desen not in ATLANAN_UCLAR]
        self.assertGreater(len(desenler), 80)
        # Sitede gerçek bir yapay zekâ anahtarı olabilir. Test yapay zekâyı kapatır: dışarı istek gitmez, cevap kurallıdır.
        kapali = patch.object(FrappeDeposu, "acik_mi", lambda _: False)
        kapali.start()
        self.addCleanup(kapali.stop)
        # Sitede önceki okumaların yazdığı hatırlatmalar olabilir. Test boş durumdan başlar: böylece ilk okuma yazar.
        frappe.db.delete("SP CRM Bildirim", {"tur": "hatirlatma"})
        yazanlar: dict[str, set] = {}
        for desen in desenler:
            yol = self.yol_kur(desen)
            for kullanici in (SAHIP, MUHASEBE, OPERASYON, LIDER, ORTAK):
                durum, _, yazilan, bayrak = self.oku(kullanici, yol, SORGULAR.get(desen))
                yer = f"{kullanici} GET {yol}: {yazilan[:2]}"
                if yazilan:
                    yazanlar.setdefault(desen, set()).add(kullanici)
                    self.assertIn(desen, YAZAN_UCLAR, f"İncelenmemiş bir okuma ucu yazıyor. {yer}")
                    # Yazan uç Frappe'den kesinleştirme ister ya da işlemi kendisi kesinleştirir. Yoksa yazı kaybolur.
                    kalici = bayrak or sinama.son_istek.kesinlestirme > 0
                    self.assertTrue(kalici, f"Uç yazdı ama yazısı kalıcı değil. {yer}")
                    self.assertLess(durum, 400, yer)
                else:
                    # Yazmayan istek hiçbir şeyi kesinleştirmez. Başarısız istek de öyle.
                    self.assertFalse(bayrak, f"Uç yazmadı ama kesinleştirme istedi. {yer}")
        # İncelenmiş uçlar gerçekten yazıyor. Liste eskirse bu satır söyler.
        # `crm/bildirimler/sayi` listede önce gelir ve hatırlatmaları yazar. Sonraki `crm/bildirimler` isteğine yazacak şey kalmaz.
        self.assertEqual(len(YAPAY_ZEKA_YOLLARI), 4)
        self.assertEqual(sorted(yazanlar), sorted(["crm/bildirimler/sayi", "crm/disa-aktar", *YAPAY_ZEKA_YOLLARI]))
        # Yapay zekâ isteğini beş rol de yapabilir: her rolün isteği yazılır. Sıradaki adımı yalnız kaydı gören rol alır.
        self.assertEqual(yazanlar[next(d for d, yol in YAPAY_ZEKA_YOLLARI.items() if "rapor-anlatisi" in yol)], {SAHIP, MUHASEBE, OPERASYON, LIDER, ORTAK})
        self.assertTrue(set(yazanlar) <= set(YAZAN_UCLAR))
        for neden in YAZAN_UCLAR.values():
            self.assertTrue(neden.endswith("."))

    def test_basarisiz_ve_yasak_okuma_hicbir_seyi_kesinlestirmez(self):
        for kullanici, yol, sorgu, beklenen in (
            (ORTAK, "crm/disa-aktar", {"tur": "aday", "bicim": "pdf"}, 400),
            (ORTAK, "crm/disa-aktar", {"tur": "gorev"}, 400),
            (ORTAK, "crm/denetim-kaydi", None, 403),
            (ORTAK, "crm/adaylar/ADY-9999", None, 404),
            (ORTAK, "aciklama/crm-aday/ADY-9999", None, 404),
            (ORTAK, "yapay-zeka/siradaki-adim/aday/ADY-9999", None, 404),
            (ORTAK, "yapay-zeka/rapor-anlatisi/olmayan", None, 404),
            (ORTAK, "yapay-zeka/ozet/crm-aday/ADY-9999", None, 404),
            ("Guest", "yapay-zeka/rapor-anlatisi/satis", None, 401),
            ("Guest", "crm/bildirimler/sayi", None, 401),
            ("Guest", "crm/disa-aktar", {"tur": "aday"}, 401),
        ):
            durum, _, yazilan, bayrak = self.oku(kullanici, yol, sorgu)
            self.assertEqual([durum, yazilan, bayrak], [beklenen, [], False], f"{kullanici} {yol}")


class TestHatirlatmaKalicidir(OkumaTesti):
    def hatirlatmalar(self, kullanici: str = ORTAK) -> list:
        frappe.set_user("Administrator")
        return frappe.get_all(
            "SP CRM Bildirim", filters={"alici": kullanici, "tur": "hatirlatma"}, fields=["name", "kaynak", "okundu"], order_by="name asc"
        )

    def test_ilk_okuma_hatirlatmayi_yazar_ve_kesinlestirir_sonraki_okuma_yazmaz(self):
        frappe.db.delete("SP CRM Bildirim", {"tur": "hatirlatma"})
        durum, sayi, yazilan, bayrak = self.oku(ORTAK, "crm/bildirimler/sayi")
        self.assertEqual([durum, sayi["okunmamis_sayisi"]], [200, 5])
        self.assertTrue(yazilan)
        self.assertTrue(bayrak, "Hatırlatma yazıldı ama istek yazıyı kesinleştirmiyor.")
        ilk = self.hatirlatmalar()
        self.assertEqual(len(ilk), 5)
        # İkinci okuma hiçbir şey yazmaz ve hiçbir şeyi kesinleştirmez. Hatırlatmalar kodunu korur.
        for yol in ("crm/bildirimler/sayi", "crm/bildirimler"):
            durum, govde, yazilan, bayrak = self.oku(ORTAK, yol)
            self.assertEqual([durum, yazilan, bayrak, govde["okunmamis_sayisi"]], [200, [], False, 5], yol)
        self.assertEqual(self.hatirlatmalar(), ilk)
        _, liste, _, _ = self.oku(ORTAK, "crm/bildirimler")
        self.assertEqual(sorted(s["kod"] for s in liste["okunmamis"]), [h.name for h in ilk])
        # Hatırlatması olmayan kullanıcının okuması hiçbir şey yazmaz.
        durum, _, yazilan, bayrak = self.oku(MUHASEBE, "crm/bildirimler/sayi")
        self.assertEqual([durum, yazilan, bayrak], [200, [], False])

    def test_okundu_yapilan_hatirlatma_okunmus_kalir_ve_yeniden_uretilmez(self):
        frappe.db.delete("SP CRM Bildirim", {"tur": "hatirlatma"})
        _, liste, _, _ = self.oku(ORTAK, "crm/bildirimler")
        kod = liste["okunmamis"][0]["kod"]
        frappe.set_user(ORTAK)
        durum, yanit, _ = sinama.cagir("PATCH", f"crm/bildirimler/{kod}", {"okundu": True})
        self.assertEqual([durum, yanit["okundu"]], [200, True])
        durum, liste, yazilan, bayrak = self.oku(ORTAK, "crm/bildirimler")
        self.assertEqual([liste["okunmamis_sayisi"], yazilan, bayrak], [4, [], False])
        self.assertEqual([s["kod"] for s in liste["okunmus"] if s["tur"] == "hatirlatma"], [kod])
        self.assertEqual(len(self.hatirlatmalar()), 5)

    def test_iki_istek_ayni_anda_gelirse_hatirlatma_iki_kez_yazilmaz(self):
        """Öteki istek aynı hatırlatmayı az önce yazmış olabilir. Bu istek o satırı henüz görmemiştir.

        Durum şöyle kurulur: hatırlatmalar yazılıdır ama "var olan hatırlatmalar" okuması boş döner.
        İstek aynı kaynağı yeniden yazmayı dener. Veritabanındaki tekil dizin bunu reddeder.
        Uç hatayı yutar, isteği sürdürür ve hatırlatmayı listede bir kez gösterir.
        """
        frappe.db.delete("SP CRM Bildirim", {"tur": "hatirlatma"})
        self.oku(ORTAK, "crm/bildirimler/sayi")
        ilk = self.hatirlatmalar()
        sayac = frappe.db.sql("select current from `tabSeries` where name = 'BLD-'")[0][0]
        asil = frappe.get_all

        def gormeyen(doctype, *girdiler, **adli):
            if doctype == bildirim.TABLO and adli.get("pluck") == "kaynak":
                return []
            return asil(doctype, *girdiler, **adli)

        with patch.object(frappe, "get_all", gormeyen):
            durum, liste, _, bayrak = self.oku(ORTAK, "crm/bildirimler")
        self.assertEqual([durum, liste["okunmamis_sayisi"]], [200, 5])
        self.assertFalse(bayrak, "Hiçbir şey yazılmadı. İstek kesinleştirme istememeli.")
        self.assertEqual(self.hatirlatmalar(), ilk)
        # Reddedilen yazı kod sayacını da ilerletmez.
        self.assertEqual(frappe.db.sql("select current from `tabSeries` where name = 'BLD-'")[0][0], sayac)
        # Tekil dizin veritabanındadır. Aynı kaynak doğrudan da iki kez yazılamaz.
        dizinler = frappe.db.sql("show index from `tabSP CRM Bildirim` where Column_name = 'kaynak'", as_dict=True)
        self.assertEqual([d["Non_unique"] for d in dizinler], [0])

    def test_tamamlanan_gorevin_hatirlatmasi_kapanir(self):
        frappe.db.delete("SP CRM Bildirim", {"tur": "hatirlatma"})
        _, liste, _, _ = self.oku(ORTAK, "crm/bildirimler")
        hedef = next(h for h in self.hatirlatmalar() if h.kaynak)
        gorev_kodu = hedef.kaynak.split(":", 1)[1]
        frappe.set_user(ORTAK)
        gorev = next(g for g in sinama.cagir("GET", "crm/gorevler")[1]["gorevler"] if g["kod"] == gorev_kodu)
        durum, yanit, _ = sinama.cagir("PATCH", f"crm/gorevler/{gorev_kodu}", {"durum": "tamamlandi", "surum": gorev["surum"]})
        self.assertEqual(durum, 200, yanit)
        self.assertEqual(frappe.db.get_value("SP CRM Bildirim", hedef.name, "okundu"), 1)
        # Tamamlanan görev yeniden hatırlatılmaz.
        durum, liste, yazilan, _ = self.oku(ORTAK, "crm/bildirimler")
        self.assertEqual([liste["okunmamis_sayisi"], yazilan], [4, []])


class TestYardimciFrappeKuraliniUygular(OkumaTesti):
    """`sinama.cagir` Frappe'nin istek sonu kuralını uygular. Uygulamasa bu dosyadaki testler hatayı göremezdi.

    Testler yol tablosuna geçici uçlar koyar. Her uç bir site değeri yazar. Değer istekten sonra okunur.
    """

    ANAHTAR = "sp_okuma_testi_degeri"

    def cagir(self, yontem: str, is_) -> tuple[int, str | None]:
        """Geçici ucu çağırır. `(durum, istekten sonra okunan değer)` döner."""
        with patch.object(rest, "YOLLAR", [(yontem, r"sinama/gecici", is_)]):
            durum, _, _ = sinama.cagir(yontem, "sinama/gecici")
        frappe.db.value_cache.clear()
        deger = frappe.db.sql("select defvalue from `tabDefaultValue` where defkey = %s", (self.ANAHTAR,))
        return durum, deger[0][0] if deger else None

    def yaz(self, deger: str) -> None:
        frappe.db.sql(
            "insert into `tabDefaultValue` (name, parent, parenttype, parentfield, defkey, defvalue) values (%s, '__global', '__default', 'system_defaults', %s, %s)",
            (frappe.generate_hash(length=10), self.ANAHTAR, deger),
        )

    def test_okuma_isteginin_yazdigi_bayrak_yoksa_geri_alinir(self):
        def yazan():
            self.yaz("bayraksız")
            return rest.json_yaniti({})

        self.assertEqual(self.cagir("GET", yazan), (200, None))
        self.assertEqual([sinama.son_istek.bayrak, sinama.son_istek.kesinlestirme], [False, 0])
        # Önceki bir isteğin bayrağı bu isteğe taşmaz. Gerçek istekte bayrak boş başlar.
        frappe.local.flags.commit = True
        try:
            self.assertEqual(self.cagir("GET", yazan), (200, None))
            self.assertFalse(sinama.son_istek.bayrak)
        finally:
            frappe.local.flags.commit = False

    def test_bayrak_kalkarsa_okuma_isteginin_yazdigi_kalir(self):
        def yazan():
            self.yaz("bayraklı")
            frappe.local.flags.commit = True
            return rest.json_yaniti({})

        self.assertEqual(self.cagir("GET", yazan), (200, "bayraklı"))
        self.assertTrue(sinama.son_istek.bayrak)
        # Bayrak bu isteğe aittir. Sonraki istek boş bayrakla başlar.
        self.assertFalse(frappe.local.flags.commit)

    def test_uc_islemi_kendisi_kesinlestirirse_o_ana_kadar_yazilan_kalir(self):
        def yazan():
            self.yaz("kesin")
            frappe.db.commit()
            frappe.db.sql("update `tabDefaultValue` set defvalue = 'sonradan' where defkey = %s", (self.ANAHTAR,))
            return rest.json_yaniti({})

        # Kesinleştirmeden sonra yazılan değişiklik geri alınır. Önceki yazı kalır.
        self.assertEqual(self.cagir("GET", yazan), (200, "kesin"))
        self.assertEqual([sinama.son_istek.bayrak, sinama.son_istek.kesinlestirme], [False, 1])

    def test_yazma_isteginin_yazdigi_bayrak_olmadan_kalir_hata_olursa_geri_alinir(self):
        def yazan():
            self.yaz("yazma")
            return rest.json_yaniti({})

        def hatali():
            self.yaz("hatalı")
            raise rest.ApiHatasi(409, "deneme", "Deneme hatası.")

        self.assertEqual(self.cagir("POST", yazan), (200, "yazma"))
        frappe.db.sql("delete from `tabDefaultValue` where defkey = %s", (self.ANAHTAR,))
        self.assertEqual(self.cagir("POST", hatali), (409, None))
        self.assertEqual(self.cagir("GET", hatali), (409, None))


class TestTaslakOkunurkenEskir(OkumaTesti):
    """Hedefi değişen taslak okunurken "eskidi" olur. Uç bu yazıyı kendisi kesinleştirir.

    Kabul cümlesi: Hedef karar taslaktan sonra verildiyse taslak ilk okumada eskir ve eskimiş kalır.
    """

    def test_hedefi_degisen_taslak_ilk_okumada_eskir_ve_eskimis_kalir(self):
        frappe.set_user(SAHIP)
        durum, kararlar_, _ = sinama.cagir("GET", "yonetim/kararlar")
        self.assertEqual(durum, 200)
        karar = next(k for k in kararlar_["kararlar"] if k["durum"] == "bekliyor" and k["tur"] != "ay_kapanisi")
        durum, taslak, _ = sinama.cagir("POST", "taslaklar", {"tur": "karar", "hedef": {"kod": karar["no"]}, "istek": "onayla"})
        self.assertEqual([durum, taslak["durum"]], [201, "taslak"], taslak)
        kimlik = taslak["kimlik"]
        # Olumsuz satır: hedef değişmediyse okuma hiçbir şey yazmaz.
        durum, govde, yazilan, _ = self.oku(SAHIP, f"taslaklar/{kimlik}")
        self.assertEqual([durum, govde["durum"], yazilan, sinama.son_istek.kesinlestirme], [200, "taslak", [], 0])
        # Karar taslak dışında verilir. Taslağın hedefi artık değişmiştir.
        frappe.set_user(SAHIP)
        durum, yanit, _ = sinama.cagir("PATCH", "yonetim/kararlar", {"no": karar["no"], "secim": "onayla"})
        self.assertEqual(durum, 200, yanit)
        durum, govde, yazilan, _ = self.oku(SAHIP, f"taslaklar/{kimlik}")
        self.assertEqual([durum, govde["durum"]], [200, "eskidi"])
        self.assertTrue(yazilan)
        # Uç işlemi kendisi kesinleştirdi. Yazı istek bitince kaybolmaz.
        self.assertEqual(sinama.son_istek.kesinlestirme, 1)
        frappe.set_user("Administrator")
        self.assertEqual(frappe.db.get_value("SP Taslak", kimlik, "durum"), "eskidi")
        # İkinci okuma yeniden yazmaz. Taslak eskimiş kalır.
        durum, govde, yazilan, _ = self.oku(SAHIP, f"taslaklar/{kimlik}")
        self.assertEqual([durum, govde["durum"], yazilan, sinama.son_istek.kesinlestirme], [200, "eskidi", [], 0])
