"""Proje yalıtımının testleri.

Kabul cümlesi: Bir projenin kullanıcısı öteki projenin CRM, destek, teklif, dosya, bildirim ve hakediş
verisini okuyamaz, listeleyemez, arayamaz, dışa aktaramaz ve değiştiremez.

Sitede iki proje vardır: `istoc` ve `segika`. Örnek CRM verisi `istoc` projesindedir.
Testler `segika` projesine iki kullanıcı açar: işletme sahibi ve ortak. Kayıtları bu kullanıcılar uçlardan ekler.
İkinci projenin her kaydının adında `Segikagizli` kelimesi geçer. Öteki projenin yanıtında bu kelime aranır.

Her istek gerçek yönlendiriciden geçer. Böylece oturum, rol, kapsam ve yanıt gövdesi birlikte denenir.
Beklenen sonuç sözleşmenin kuralıdır: görülemeyen kayıt 404 döner.
"""

import json
from unittest.mock import patch

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, OPERASYON, ORTAK, SAHIP
from sales_partner_core.hakedis.test_frappe import HakedisTesti

GIZLI = "Segikagizli"
# Katalog projeye aittir. İkinci projenin teklifi kendi örnek ürünüyle hazırlanır.
IKINCI_URUN = "URN-0006"
DOSYA = "Segikagizli dosyanın içeriği.".encode()
BIRINCI_PROJE = (SAHIP, MUHASEBE, OPERASYON, LIDER, ORTAK)
# Birinci projenin örnek kayıtları. İkinci projenin yanıtında bu değerler aranır.
ISTOC_IZLERI = ("Ayşe Korkmaz", "Akın Mobilya", "Selin Akın", "istoc-cozum", "Stok ekranı açılmıyor", "aday01@ornek.test")
# Gövde istemeyen okuma uçları. Her uç her kullanıcıyla çağrılır.
# Her kayda uyan filtre. Yalıtım bozulursa öteki projenin kaydı da gelir.
DOLU_AD = '{"bag":"ve","kurallar":[{"alan":"ad","islem":"dolu"}]}'
CRM_OKUMA_UCLARI = (
    ("crm/adaylar", None),
    ("crm/firsatlar", None),
    ("crm/kisiler", None),
    ("crm/kurumlar", None),
    ("crm/gorevler", None),
    ("crm/sorumlular", None),
    ("crm/otomatik-kurallar", None),
    ("crm/huni", None),
    ("crm/pivot", None),
    ("crm/pivot", {"satir": "ay"}),
    ("crm/takvim", {"ay": "2026-11"}),
    ("crm/takvim", {"ay": "2026-12"}),
    ("crm/gruplar", {"liste": "aday"}),
    ("crm/gruplar", {"liste": "kisi"}),
    ("crm/gruplar", {"liste": "kurum"}),
    ("crm/aday-hunisi", None),
    ("crm/sayim", {"liste": "aday"}),
    ("crm/sayim", {"liste": "kurum"}),
    ("crm/rapor", None),
    ("crm/rapor", {"donem": "bu-ay"}),
    ("crm/rapor/temsilciler", None),
    ("crm/zaman-cizelgesi", None),
    ("crm/mukerrerler", None),
    ("crm/teklifler", None),
    ("crm/teklif-baslangiclari", None),
    ("crm/teklif-baslangiclari", {"ara": "segika"}),
    ("crm/ara", {"q": GIZLI}),
    ("crm/ara", {"q": "segika"}),
    ("crm/ara", {"q": GIZLI, "tur": "kurum", "sayfa": "1"}),
    ("crm/son-bakilanlar", None),
    ("crm/toplu-islemler", None),
    ("crm/kayitli-gorunumler", {"liste": "aday"}),
    ("crm/disa-aktar", {"tur": "aday"}),
    ("crm/disa-aktar", {"tur": "firsat"}),
    ("crm/disa-aktar", {"tur": "kisi"}),
    ("crm/disa-aktar", {"tur": "kurum"}),
    ("crm/eposta/secenekler", None),
    ("crm/destek/talepler", None),
    ("crm/destek/talepler", {"ara": GIZLI}),
    ("crm/destek/rapor", None),
    ("crm/bildirimler", None),
    ("crm/bildirimler/sayi", None),
    ("crm/bildirimler/tercihler", None),
    ("crm/menu-tercihi", None),
    ("crm/hizli-kayit", None),
    ("crm/denetim-kaydi", None),
    ("crm/kullanicilar", None),
    ("crm/sema/aday", None),
    ("crm/sema/firsat", None),
    ("crm/sema/destek-talep", None),
    # Sonradan eklenen uçlar: liste görünümleri, iş çizelgesi, destek hunisi, bağlantılar ve içe aktarma formu.
    ("crm/gruplar", {"liste": "gorev"}),
    ("crm/sayim", {"liste": "gorev"}),
    ("crm/sayim", {"liste": "talep"}),
    ("crm/takvim", {"ay": "2026-11", "kayit_turu": "kurum", "kapsam": "bagli"}),
    ("crm/takvim", {"ay": "2026-11", "kayit_turu": "kisi", "kapsam": "bagli"}),
    ("crm/takvim", {"ay": "2026-11", "olay": "gorev"}),
    # Filtre ekranının alanları: seçeneklerde sorumlu, şehir ve sektör adı yazar.
    ("crm/liste-alanlari", {"liste": "aday"}),
    ("crm/liste-alanlari", {"liste": "firsat"}),
    ("crm/liste-alanlari", {"liste": "kisi"}),
    ("crm/liste-alanlari", {"liste": "kurum"}),
    ("crm/liste-alanlari", {"liste": "gorev"}),
    ("crm/liste-alanlari", {"liste": "talep"}),
    ("crm/liste-ozeti", {"liste": "aday"}),
    ("crm/liste-ozeti", {"liste": "firsat"}),
    ("crm/liste-ozeti", {"liste": "kisi"}),
    ("crm/liste-ozeti", {"liste": "kurum"}),
    ("crm/liste-ozeti", {"liste": "gorev"}),
    ("crm/liste-ozeti", {"liste": "talep"}),
    ("crm/adaylar", {"kosul": DOLU_AD, "sirala": "-ad"}),
    ("crm/firsatlar", {"kosul": DOLU_AD, "sirala": "-ad"}),
    ("crm/kisiler", {"kosul": DOLU_AD, "sirala": "-ad"}),
    ("crm/kurumlar", {"kosul": DOLU_AD, "sirala": "-ad"}),
    ("crm/gruplar", {"liste": "aday", "kosul": DOLU_AD}),
    ("crm/disa-aktar", {"tur": "aday", "kosul": DOLU_AD, "sirala": "-ad"}),
    ("crm/disa-aktar", {"tur": "firsat", "kosul": DOLU_AD, "sirala": "-ad"}),
    ("crm/zaman-cizelgesi", {"kayit_turu": "aday"}),
    ("crm/is-cizelgesi", {"liste": "gorev", "hafta": "2026-11-16"}),
    ("crm/is-cizelgesi", {"liste": "talep", "hafta": "2026-11-16"}),
    ("crm/is-cizelgesi", {"liste": "kurum", "hafta": "2026-11-16"}),
    ("crm/is-cizelgesi", {"liste": "kurum", "hafta": "2026-12-14"}),
    ("crm/destek/huni", None),
    ("crm/baglantilar", None),
    ("crm/sema/kurum-duzenle", None),
    ("crm/sema/kisi-duzenle", None),
    ("crm/sema/ice-aktar-kayit", None),
)
HAKEDIS_OKUMA_UCLARI = (
    ("hakedis", None),
    ("ozet", None),
    ("musteriler", None),
    ("belgeler", None),
    ("profil", None),
    ("odemeler", None),
    ("ag", None),
    ("baglantilar", None),
    ("baglantilar/huni", None),
    ("takvim", None),
    ("ortaklar", None),
    ("turler", None),
    ("yonetim/odemeler", None),
    ("yonetim/ay-kapanisi/2026-10", None),
    ("karlilik", None),
    ("senaryolar", None),
    ("yonetim/kararlar", None),
    ("asistan/isler", None),
    ("asistan/arama", {"q": "segika"}),
    ("asistan/arama", {"q": "cozum"}),
)


def metin(govde) -> str:
    """Yanıt gövdesini aranabilir metne çevirir. JSON gövde Türkçe harfleri korur."""
    if isinstance(govde, bytes | bytearray):
        return bytes(govde).decode("utf-8", errors="replace")
    return json.dumps(govde, ensure_ascii=False)


def sorgusuz(govde):
    """Arama yanıtı aranan kelimeyi `sorgu` alanında geri yazar. Bu alan veri değildir, aramadan çıkarılır."""
    return {k: v for k, v in govde.items() if k != "sorgu"} if isinstance(govde, dict) else govde


class YalitimTesti(HakedisTesti):
    """İkinci projeye kullanıcı ve kayıt açar. Kayıtlar gerçek uçlardan eklenir."""

    def setUp(self):
        super().setUp()
        try:
            self.ikinci = sinama.ikinci_proje_kur()
            self.kodlar = self.ikinci_projenin_kayitlari()
        except BaseException:
            # Kurulum yarıda kalırsa `tearDown` çağrılmaz. Yazılanlar burada geri alınır.
            self.tearDown()
            raise

    def istek(self, kullanici: str, yontem: str, yol: str, govde=None, sorgu=None, form=None):
        frappe.set_user(kullanici)
        durum, yanit, _ = sinama.cagir(yontem, yol, govde, sorgu, form=form)
        return durum, yanit

    def ekle(self, kullanici: str, yol: str, govde=None, form=None) -> dict:
        durum, yanit = self.istek(kullanici, "POST", yol, govde, form=form)
        self.assertEqual(durum, 201, f"{yol}: {yanit}")
        return yanit

    def ikinci_projenin_kayitlari(self) -> dict[str, str]:
        """İkinci projenin ortağı aday, fırsat, kişi, kurum, görev, not, teklif, dosya ve talep ekler."""
        ortak, sahip = self.ikinci["ortak"], self.ikinci["sahip"]
        aday = self.ekle(
            ortak,
            "crm/adaylar",
            {
                "alanlar": {
                    "ad": f"{GIZLI} Aday",
                    "kurum_adi": f"{GIZLI} Kurum",
                    "kaynak": "fuar",
                    "eposta": "segikagizli.aday@ornek.test",
                }
            },
        )["aday"]
        acik_aday = self.ekle(
            ortak,
            "crm/adaylar",
            {"alanlar": {"ad": f"{GIZLI} İkinci", "kurum_adi": f"{GIZLI} Depo", "kaynak": "fuar", "eposta": "segikagizli.iki@ornek.test"}},
        )["aday"]
        donusum = self.ekle(
            ortak,
            f"crm/adaylar/{aday['kod']}/donustur",
            {"surum": aday["surum"], "alanlar": {"firsat_adi": f"{GIZLI} Fırsat", "tutar": 50000}},
        )
        firsat = {"kod": donusum["firsat_kodu"]}
        gorev = self.ekle(
            ortak,
            "crm/gorevler",
            {
                "kayit_turu": "aday",
                "kayit_kodu": acik_aday["kod"],
                "alanlar": {"baslik": f"{GIZLI} görev", "bitis_tarihi": "2026-11-17", "hatirlatma": True},
            },
        )
        not_ = self.ekle(ortak, "crm/notlar", {"kayit_turu": "aday", "kayit_kodu": acik_aday["kod"], "metin": f"{GIZLI} not"})
        teklif = self.ekle(
            ortak,
            "crm/teklifler",
            {
                "firsat_kodu": firsat["kod"],
                "alanlar": {"para_birimi": "TRY", "gecerlilik_tarihi": "2026-12-15", "kalemler": [{"urun_kodu": IKINCI_URUN, "miktar": 1}]},
            },
        )
        # Dosyayı işletme sahibi ekler. Böylece ortağa bildirim de yazılır.
        ek = self.ekle(
            sahip,
            "crm/ekler",
            form={"kayit_turu": "aday", "kayit_kodu": acik_aday["kod"], "dosya": ("segikagizli.txt", DOSYA)},
        )
        talep = self.ekle(
            ortak,
            "crm/destek/talepler",
            {
                "alanlar": {
                    "konu": f"{GIZLI} talep",
                    "aciklama": f"{GIZLI} müşterinin mesajı.",
                    "kategori": "satis-sonrasi",
                    "aday_kodu": acik_aday["kod"],
                }
            },
        )["talep"]
        durum, bildirimler = self.istek(ortak, "GET", "crm/bildirimler")
        self.assertEqual(durum, 200)
        self.assertGreater(len(bildirimler["okunmamis"]), 0, "İkinci projenin ortağı bildirim almalı.")
        return {
            "aday": acik_aday["kod"],
            "aday_surumu": acik_aday["surum"],
            "donusen_aday": aday["kod"],
            "firsat": firsat["kod"],
            "kisi": donusum["kisi_kodu"],
            "kurum": donusum["kurum_kodu"],
            "gorev": gorev["kod"],
            "not": not_["kod"],
            "teklif": teklif["kod"],
            "ek": ek["kod"],
            "talep": talep["kod"],
            "bildirim": bildirimler["okunmamis"][0]["kod"],
        }


class TestDonusumKisisi(YalitimTesti):
    """Aynı e-posta adresi başka projede ya da başka sorumluda da bulunabilir.

    Frappe CRM aynı adresli kişiyi bütün sitede arar. Bulursa onu bağlar ve bilgilerini adaya kopyalar.
    """

    def donustur(self, kullanici: str, eposta: str, ad: str = f"{GIZLI} Üçüncü") -> tuple[dict, dict]:
        aday = self.ekle(
            kullanici,
            "crm/adaylar",
            {"alanlar": {"ad": ad, "kurum_adi": f"{ad} Kurumu", "kaynak": "fuar", "eposta": eposta}, "mukerrer_onayi": True},
        )["aday"]
        yol = f"crm/adaylar/{aday['kod']}"
        sonuc = self.ekle(
            kullanici, f"{yol}/donustur", {"surum": aday["surum"], "alanlar": {"firsat_adi": f"{ad} fırsatı", "tutar": 100}}
        )
        durum, yanit = self.istek(kullanici, "GET", yol)
        self.assertEqual(durum, 200)
        return sonuc, yanit

    def kisi(self, eposta: str):
        ad = frappe.db.get_value("Contact Email", {"email_id": eposta, "parenttype": "Contact"}, "parent", order_by="creation asc")
        return frappe.db.get_value("Contact", ad, ["name", "sp_kod", "full_name", "sp_sahip", "owner", "modified"], as_dict=True)

    def adres_bulunur(self, kullanici: str, firsat_kodu: str) -> None:
        frappe.set_user(kullanici)
        from sales_partner_core.crm import eposta
        from sales_partner_core.crm.depo import Depo
        from sales_partner_core.crm.yetki import crm_baglami

        _, alici = eposta.alici_bul(Depo(crm_baglami()), "firsat", firsat_kodu)
        self.assertTrue(alici["adres"])

    def test_oteki_projenin_kisisi_baglanmaz_ve_bilgisi_adaya_gecmez(self):
        eposta = "ortak.adres@ornek.test"
        self.donustur(LIDER, eposta, "Birinci Projenin Kişisi")
        eski = self.kisi(eposta)
        sonuc, aday = self.donustur(self.ikinci["ortak"], eposta)
        self.assertNotIn("Birinci Projenin", metin(aday))
        self.assertNotEqual(sonuc["kisi_kodu"], eski.sp_kod)
        self.assertEqual(self.istek(self.ikinci["ortak"], "GET", f"crm/kisiler/{sonuc['kisi_kodu']}")[0], 200)
        self.adres_bulunur(self.ikinci["ortak"], sonuc["firsat_kodu"])
        self.assertEqual(self.kisi(eposta), eski)

    def test_baska_sorumlunun_kisisi_baglanmaz(self):
        eposta = "ayni.proje@ornek.test"
        ilk, _ = self.donustur(LIDER, eposta, "Liderin Kişisi")
        sonuc, aday = self.donustur(ORTAK, eposta, "Ortağın Kişisi")
        self.assertNotEqual(sonuc["kisi_kodu"], ilk["kisi_kodu"])
        self.assertNotIn("Liderin", metin(aday))
        kisi = self.istek(ORTAK, "GET", f"crm/kisiler/{sonuc['kisi_kodu']}")[1]
        self.assertEqual(kisi.get("kisi", kisi)["kurum_kodu"], sonuc["kurum_kodu"])
        self.adres_bulunur(ORTAK, sonuc["firsat_kodu"])

    def sabit_telefonlu(self, kullanici: str, ad: str) -> str:
        """Frappe ekranından girilen adayda yalnız sabit telefon bulunabilir. E-posta ve cep telefonu boştur."""
        aday = self.ekle(
            kullanici,
            "crm/adaylar",
            {"alanlar": {"ad": ad, "kurum_adi": f"{ad} Kurumu", "kaynak": "fuar", "eposta": "gecici@ornek.test"}, "mukerrer_onayi": True},
        )["aday"]
        kayit = frappe.db.get_value("CRM Lead", {"sp_kod": aday["kod"]}, "name")
        frappe.db.set_value("CRM Lead", kayit, {"email": None, "phone": "+90 212 555 01 99"}, update_modified=False)
        return self.ekle(
            kullanici,
            f"crm/adaylar/{aday['kod']}/donustur",
            {"surum": aday["surum"], "alanlar": {"firsat_adi": f"{ad} fırsatı", "tutar": 100}},
        )["kisi_kodu"]

    def test_yalniz_sabit_telefon_eslesirse_de_kural_aynidir(self):
        liderin = self.sabit_telefonlu(LIDER, "Liderin Telefonu")
        ortagin = self.sabit_telefonlu(ORTAK, "Ortağın Telefonu")
        self.assertNotEqual(ortagin, liderin)
        self.assertEqual(self.sabit_telefonlu(ORTAK, "Ortağın Telefonu"), ortagin)

    def test_kullanicinin_kendi_kisisi_yeniden_kullanilir(self):
        eposta = "ikinci.is@ornek.test"
        ilk, _ = self.donustur(ORTAK, eposta, "Aynı Kişi")
        ikinci, _ = self.donustur(ORTAK, eposta.upper(), "Aynı Kişi")
        self.assertEqual(ikinci["kisi_kodu"], ilk["kisi_kodu"])


class TestIkinciProjeKendiVerisiniGorur(YalitimTesti):
    """Kurulumun doğrulaması: ikinci projenin kullanıcıları kendi kayıtlarını görür."""

    def test_ikinci_projenin_sahibi_ve_ortagi_kayitlari_gorur(self):
        for kullanici in (self.ikinci["sahip"], self.ikinci["ortak"]):
            for yol in ("crm/adaylar", "crm/firsatlar", "crm/kisiler", "crm/kurumlar", "crm/teklifler", "crm/destek/talepler"):
                durum, yanit = self.istek(kullanici, "GET", yol)
                self.assertEqual(durum, 200, f"{kullanici} {yol}")
                self.assertIn(GIZLI, metin(yanit), f"{kullanici} {yol}")
            durum, yanit = self.istek(kullanici, "GET", "crm/ara", sorgu={"q": GIZLI})
            self.assertGreater(len(yanit["sonuclar"]), 0)


class TestBirinciProjeIkinciyiGormez(YalitimTesti):
    def test_listeler_arama_ve_disa_aktarma_ikinci_projeyi_tasimaz(self):
        kodlar = [self.kodlar[k] for k in ("aday", "donusen_aday", "firsat", "kisi", "kurum", "teklif", "talep", "ek")]
        for kullanici in BIRINCI_PROJE:
            for yol, sorgu in CRM_OKUMA_UCLARI:
                durum, yanit = self.istek(kullanici, "GET", yol, sorgu=sorgu)
                if durum in (403, 404):
                    # Rol bu ucu göremez. Gövdede hata cümlesinden başka şey yoktur.
                    self.assertEqual(sorted(yanit), ["kod", "mesaj"], f"{kullanici} {yol}")
                    continue
                self.assertEqual(durum, 200, f"{kullanici} {yol} {sorgu}: {yanit}")
                govde = metin(yanit)
                self.assertNotIn(GIZLI, govde, f"{kullanici} {yol} {sorgu}")
                self.assertNotIn("segikagizli", govde.lower(), f"{kullanici} {yol} {sorgu}")
                self.assertNotIn("sahip.segika", govde, f"{kullanici} {yol} {sorgu}")
                self.assertNotIn("ortak.segika", govde, f"{kullanici} {yol} {sorgu}")
                for kod in kodlar:
                    self.assertNotIn(f'"{kod}"', govde, f"{kullanici} {yol} {sorgu}")

    def test_kayit_koduyla_okuma_404_doner(self):
        k = self.kodlar
        yollar = (
            f"crm/adaylar/{k['aday']}",
            f"crm/adaylar/{k['donusen_aday']}",
            f"crm/firsatlar/{k['firsat']}",
            f"crm/kisiler/{k['kisi']}",
            f"crm/kurumlar/{k['kurum']}",
            f"crm/kurumlar/{k['kurum']}/musteriler",
            f"crm/teklifler/{k['teklif']}",
            f"crm/teklifler/{k['teklif']}/pdf",
            f"crm/ekler/{k['ek']}",
            f"crm/destek/talepler/{k['talep']}",
        )
        for kullanici in BIRINCI_PROJE:
            for yol in yollar:
                durum, yanit = self.istek(kullanici, "GET", yol)
                self.assertEqual(durum, 404, f"{kullanici} {yol}: {metin(yanit)[:200]}")
                self.assertEqual(yanit["kod"], "kayit-yok", f"{kullanici} {yol}")
            for sorgu in (
                {"kayit_turu": "aday", "kayit_kodu": k["aday"]},
                {"kayit_turu": "talep", "kayit_kodu": k["talep"]},
            ):
                durum, yanit = self.istek(kullanici, "GET", "crm/ekler", sorgu=sorgu)
                self.assertEqual(durum, 404, f"{kullanici} crm/ekler {sorgu}: {metin(yanit)[:200]}")
            durum, yanit = self.istek(kullanici, "GET", "crm/teklifler", sorgu={"firsat": k["firsat"]})
            self.assertNotIn(GIZLI, metin(yanit), kullanici)
            self.assertNotIn(k["teklif"], metin(yanit), kullanici)

    def test_yazma_istekleri_reddedilir_ve_kayit_degismez(self):
        k = self.kodlar
        gorev = {"baslik": "Sızma denemesi", "bitis_tarihi": "2026-11-20", "hatirlatma": False}
        teklif = {"para_birimi": "TRY", "gecerlilik_tarihi": "2026-12-15", "kalemler": [{"urun_kodu": "URN-0002", "miktar": 1}]}
        istekler = (
            ("PATCH", f"crm/adaylar/{k['aday']}", {"durum": "kayip", "surum": k["aday_surumu"]}, None),
            ("POST", f"crm/adaylar/{k['aday']}/donustur", {"surum": k["aday_surumu"], "alanlar": {"firsat_adi": "Sızma", "tutar": 1}}, None),
            ("PATCH", f"crm/firsatlar/{k['firsat']}", {"asama": "teklif", "surum": "1"}, None),
            ("PATCH", f"crm/kurumlar/{k['kurum']}", {"ust_kurum_kodu": None, "surum": "1"}, None),
            ("POST", "crm/gorevler", {"kayit_turu": "aday", "kayit_kodu": k["aday"], "alanlar": gorev}, None),
            ("PATCH", f"crm/gorevler/{k['gorev']}", {"durum": "tamamlandi", "surum": "1"}, None),
            ("POST", "crm/notlar", {"kayit_turu": "aday", "kayit_kodu": k["aday"], "metin": "Sızma denemesi"}, None),
            ("POST", "crm/hareketler", {"kayit_turu": "aday", "kayit_kodu": k["aday"], "alanlar": {"tur": "arama", "ozet": "Sızma"}}, None),
            ("POST", "crm/teklifler", {"firsat_kodu": k["firsat"], "alanlar": teklif}, None),
            ("POST", "crm/teklifler/onizle", {"firsat_kodu": k["firsat"], "alanlar": teklif}, None),
            ("PATCH", f"crm/teklifler/{k['teklif']}", {"durum": "gonderildi", "surum": "1"}, None),
            ("PUT", f"crm/teklifler/{k['teklif']}", {"alanlar": teklif, "surum": "1"}, None),
            ("POST", f"crm/teklifler/{k['teklif']}/firsata-isle", {"surum": "1", "firsat_surumu": "1"}, None),
            ("POST", "crm/birlestir", {"kayit_turu": "kisi", "hedef_kodu": "KSI-0001", "kaynak_kodu": k["kisi"]}, None),
            ("POST", "crm/birlestir", {"kayit_turu": "aday", "hedef_kodu": "ADY-0001", "kaynak_kodu": k["aday"]}, None),
            ("POST", "crm/birlestir", {"kayit_turu": "kurum", "hedef_kodu": k["kurum"], "kaynak_kodu": "KRM-0001"}, None),
            ("POST", "crm/benzer/karsilastir", {"form": "aday", "alanlar": {}, "kayit_turu": "aday", "kayit_kodu": k["aday"]}, None),
            ("POST", "crm/benzer/birlestir", {"form": "kisi", "alanlar": {}, "kayit_turu": "kisi", "kayit_kodu": k["kisi"]}, None),
            ("POST", "crm/eposta/onizle", {"tur": "tanitim", "kayit_turu": "aday", "kayit_kodu": k["aday"]}, None),
            ("POST", "crm/eposta/gonder", {"tur": "tanitim", "kayit_turu": "aday", "kayit_kodu": k["aday"]}, None),
            ("PATCH", f"crm/destek/talepler/{k['talep']}", {"durum": "cozuldu", "surum": "1"}, None),
            ("POST", f"crm/destek/talepler/{k['talep']}/yanitlar", {"tur": "ic-not", "metin": "Sızma denemesi"}, None),
            ("PATCH", f"crm/bildirimler/{k['bildirim']}", {"okundu": True}, None),
            ("DELETE", f"crm/ekler/{k['ek']}", None, None),
            ("PATCH", f"crm/kisiler/{k['kisi']}", {"alanlar": {"ad": "Sızma Denemesi"}, "surum": "1"}, None),
            ("PATCH", f"crm/kurumlar/{k['kurum']}", {"alanlar": {"ad": "Sızma", "sektor": "S", "sehir": "S"}, "surum": "1"}, None),
            ("PATCH", f"crm/gorevler/{k['gorev']}", {"grup": "tamamlandi", "surum": "1"}, None),
            ("POST", f"crm/teklifler/{k['teklif']}/baglanti", None, None),
            ("DELETE", f"crm/teklifler/{k['teklif']}/baglanti", None, None),
            ("POST", "crm/ekler", None, {"kayit_turu": "aday", "kayit_kodu": k["aday"], "dosya": ("sizma.txt", DOSYA)}),
            ("POST", "crm/ekler", None, {"kayit_turu": "talep", "kayit_kodu": k["talep"], "dosya": ("sizma.txt", DOSYA)}),
        )
        sayilar = self.ikinci_projenin_sayilari()
        for kullanici in BIRINCI_PROJE:
            for yontem, yol, govde, form in istekler:
                durum, yanit = self.istek(kullanici, yontem, yol, govde, form=form)
                # Görülemeyen kayıt 404 alır. Rolün hiç yapamadığı iş 403 alır. İkisi de kaydı değiştirmez.
                self.assertIn(durum, (403, 404), f"{kullanici} {yontem} {yol}: {durum} {metin(yanit)[:200]}")
                self.assertNotIn(GIZLI, metin(yanit), f"{kullanici} {yontem} {yol}")
        self.assertEqual(self.ikinci_projenin_sayilari(), sayilar)
        # Sahip her işi yapabilen roldür. Onun bütün istekleri "kayıt yok" yanıtı alır.
        for yontem, yol, govde, form in istekler:
            durum, yanit = self.istek(SAHIP, yontem, yol, govde, form=form)
            self.assertEqual(durum, 404, f"{yontem} {yol}: {metin(yanit)[:200]}")

    def test_oteki_projenin_kullanicisi_degistirilemez(self):
        kod = frappe.db.get_value("SP Kullanici Profili", self.ikinci["ortak"], "kod")
        self.assertTrue(kod, "Profil kaydı kod almalı.")
        durum, yanit = self.istek(SAHIP, "PATCH", f"crm/kullanicilar/{kod}", {"durum": "kapali", "surum": "1"})
        self.assertEqual(durum, 404, metin(yanit))
        self.assertEqual(frappe.db.get_value("User", self.ikinci["ortak"], "enabled"), 1)
        # Sahip adayı öteki projenin ortağına atayamaz.
        durum, aday = self.istek(SAHIP, "GET", "crm/adaylar/ADY-0001")
        govde = {"sahip_kodu": "segika-cozum-01", "surum": aday["aday"]["surum"]}
        durum, yanit = self.istek(SAHIP, "PATCH", "crm/adaylar/ADY-0001", govde)
        self.assertEqual([durum, yanit["kod"]], [400, "sorumlu-gecersiz"])

    def ikinci_projenin_sayilari(self) -> dict:
        """İkinci projenin kayıtlarının değişmediğini gösteren sayılar ve sürümler."""
        k = self.kodlar
        aday = frappe.db.get_value("CRM Lead", {"sp_kod": k["aday"]}, "name")
        return {
            "aday": frappe.db.get_value("CRM Lead", aday, ["status", "modified", "converted"]),
            "firsat": frappe.db.get_value("CRM Deal", {"sp_kod": k["firsat"]}, ["status", "modified"]),
            "gorev": frappe.db.count("CRM Task", {"reference_docname": aday}),
            "gorev_durumu": frappe.db.get_value("CRM Task", {"sp_kod": k["gorev"]}, "status"),
            "not": frappe.db.count("FCRM Note", {"reference_docname": aday}),
            "hareket": frappe.db.count("SP CRM Hareket", {"belge_adi": aday}),
            "teklif": frappe.db.get_value("SP CRM Teklif", k["teklif"], ["durum", "modified"]),
            "teklif_sayisi": frappe.db.count("SP CRM Teklif"),
            "ek": frappe.db.count("SP CRM Ek"),
            "talep": frappe.db.get_value("HD Ticket", {"sp_kod": k["talep"]}, ["status", "modified"]),
            "talep_mesaji": frappe.db.count("Communication", {"reference_doctype": "HD Ticket"}),
            "talep_notu": frappe.db.count("Comment", {"reference_doctype": "HD Ticket"}),
            "bildirim": frappe.db.get_value("SP CRM Bildirim", k["bildirim"], "okundu"),
            "kisi": frappe.db.count("Contact", {"sp_kod": k["kisi"]}),
        }

    def test_dosya_aktarimi_ikinci_projeden_okunmaz_ve_surdurulmez(self):
        govde = {"liste": "kurum", "satirlar": [["Ad", "Sektör", "Şehir"], [f"{GIZLI} Aktarım", "Ticaret", "Adana"]]}
        with patch.object(frappe, "enqueue"):
            durum, yanit = self.istek(self.ikinci["ortak"], "POST", "crm/ice-aktar/isler", govde)
        self.assertEqual(durum, 202, metin(yanit))
        kod = yanit["kod"]
        self.assertEqual(frappe.db.get_value("SP CRM Ice Aktarim", kod, "proje"), "segika")
        for kullanici in BIRINCI_PROJE:
            for yontem, yol in (("GET", f"crm/ice-aktar/isler/{kod}"), ("POST", f"crm/ice-aktar/isler/{kod}/devam"), ("POST", f"crm/ice-aktar/isler/{kod}/birak")):
                durum, yanit = self.istek(kullanici, yontem, yol)
                self.assertIn(durum, (403, 404), f"{kullanici} {yol}")
            durum, yanit = self.istek(kullanici, "GET", "crm/ice-aktar/isler", sorgu={"liste": "kurum"})
            self.assertNotIn(kod, metin(yanit), kullanici)
        self.assertEqual(frappe.db.get_value("SP CRM Ice Aktarim", kod, "durum"), "bekliyor")

    def test_hakedis_uclari_ikinci_projeyi_tasimaz(self):
        for kullanici in BIRINCI_PROJE:
            for yol, sorgu in HAKEDIS_OKUMA_UCLARI:
                durum, yanit = self.istek(kullanici, "GET", yol, sorgu=sorgu)
                if durum in (403, 404):
                    continue
                self.assertEqual(durum, 200, f"{kullanici} {yol}: {metin(yanit)[:200]}")
                self.assertNotIn("segika", metin(sorgusuz(yanit)).lower(), f"{kullanici} {yol} {sorgu}")

    def test_hakedis_kayitlari_koduyla_okunmaz_ve_degismez(self):
        from sales_partner_core.hakedis.frappe_depo import FrappeDepo

        depo = FrappeDepo()
        talep = depo.odeme_talepleri("segika")[-1]
        satir = depo.hakedis_satirlari("segika")[0]["id"]
        musteri = depo.musteriler("segika")[0]["kod"]
        okumalar = (
            "ortaklar/segika-cozum-01",
            "ortaklar/segika-cozum-01/hakedis",
            f"musteriler/{musteri}",
            f"musteriler/{musteri}/kurum",
            "senaryolar/S-0002",
            f"aciklama/hakedis-satiri/{satir}",
            f"aciklama/odeme-talebi/{talep['no']}",
            "aciklama/ortak/segika-cozum-01",
            f"aciklama/musteri/{musteri}",
            f"rapor/hakedis-satiri/{satir}",
            f"rapor/odeme-talebi/{talep['no']}",
            "rapor/ortak/segika-cozum-01",
            f"rapor/musteri/{musteri}",
        )
        for kullanici in BIRINCI_PROJE:
            for yol in okumalar:
                durum, yanit = self.istek(kullanici, "GET", yol)
                self.assertIn(durum, (403, 404), f"{kullanici} {yol}: {durum} {metin(yanit)[:200]}")
                self.assertNotIn("segika", metin({k: v for k, v in yanit.items() if k != "kod"}).lower(), f"{kullanici} {yol}")
        once = frappe.db.get_value("SP HK Odeme Talebi", {"anahtar": talep["no"]}, "veri")
        for kullanici in BIRINCI_PROJE:
            for govde in ({"islem": "onayla"}, {"islem": "beklet", "neden": "Sızma denemesi"}):
                durum, yanit = self.istek(kullanici, "PATCH", f"yonetim/odemeler/{talep['no']}", govde)
                self.assertIn(durum, (403, 404), f"{kullanici} {govde}: {durum} {metin(yanit)[:200]}")
        self.assertEqual(frappe.db.get_value("SP HK Odeme Talebi", {"anahtar": talep["no"]}, "veri"), once)


class TestIkinciProjeBirinciyiGormez(YalitimTesti):
    def test_listeler_arama_ve_disa_aktarma_birinci_projeyi_tasimaz(self):
        for kullanici in (self.ikinci["sahip"], self.ikinci["ortak"]):
            for yol, sorgu in CRM_OKUMA_UCLARI:
                if sorgu and sorgu.get("q") in (GIZLI, "segika"):
                    sorgu = {"q": "Akın"}
                durum, yanit = self.istek(kullanici, "GET", yol, sorgu=sorgu)
                if durum in (403, 404):
                    self.assertEqual(sorted(yanit), ["kod", "mesaj"], f"{kullanici} {yol}")
                    continue
                self.assertEqual(durum, 200, f"{kullanici} {yol} {sorgu}: {yanit}")
                govde = metin(yanit)
                for iz in ISTOC_IZLERI:
                    self.assertNotIn(iz, govde, f"{kullanici} {yol} {sorgu}: {iz}")
                for kod in ("ADY-0001", "FRS-0001", "KSI-0001", "KRM-0001", "TKL-0001", "TLP-0001", "EKL-0001", "GRV-0001"):
                    self.assertNotIn(f'"{kod}"', govde, f"{kullanici} {yol} {sorgu}: {kod}")

    def test_kayit_koduyla_okuma_ve_yazma_reddedilir(self):
        okumalar = (
            "crm/adaylar/ADY-0001",
            "crm/firsatlar/FRS-0001",
            "crm/kisiler/KSI-0001",
            "crm/kurumlar/KRM-0001",
            "crm/teklifler/TKL-0001",
            "crm/teklifler/TKL-0001/pdf",
            "crm/ekler/EKL-0001",
            "crm/destek/talepler/TLP-0001",
        )
        yazmalar = (
            ("PATCH", "crm/adaylar/ADY-0001", {"durum": "kayip", "surum": "1"}),
            ("PATCH", "crm/firsatlar/FRS-0001", {"asama": "teklif", "surum": "1"}),
            ("POST", "crm/notlar", {"kayit_turu": "aday", "kayit_kodu": "ADY-0001", "metin": "Sızma denemesi"}),
            ("POST", "crm/gorevler", {"kayit_turu": "aday", "kayit_kodu": "ADY-0001", "alanlar": {"baslik": "Sızma", "bitis_tarihi": "2026-11-20"}}),
            ("PATCH", "crm/gorevler/GRV-0001", {"durum": "tamamlandi", "surum": "1"}),
            ("PATCH", "crm/teklifler/TKL-0001", {"durum": "gonderildi", "surum": "1"}),
            ("POST", "crm/teklifler/TKL-0001/firsata-isle", {"surum": "1", "firsat_surumu": "1"}),
            ("PATCH", "crm/destek/talepler/TLP-0001", {"durum": "cozuldu", "surum": "1"}),
            ("POST", "crm/destek/talepler/TLP-0001/yanitlar", {"tur": "ic-not", "metin": "Sızma denemesi"}),
            ("PATCH", "crm/bildirimler/BLD-0001", {"okundu": True}),
            ("DELETE", "crm/ekler/EKL-0001", None),
        )
        teklif = {"para_birimi": "TRY", "kalemler": [{"urun_kodu": IKINCI_URUN, "miktar": 1}]}
        notlar = frappe.db.count("FCRM Note")
        gorevler = frappe.db.count("CRM Task")
        teklifler = frappe.db.count("SP CRM Teklif")
        for kullanici in (self.ikinci["sahip"], self.ikinci["ortak"]):
            # Öteki projenin teklifi kendi fırsatına başlangıç olmaz.
            govde = {"firsat_kodu": self.kodlar["firsat"], "alanlar": teklif, "kaynak_teklif": "TKL-0001"}
            durum, yanit = self.istek(kullanici, "POST", "crm/teklifler", govde)
            self.assertEqual(durum, 404, f"{kullanici}: {metin(yanit)[:200]}")
            for yol in okumalar:
                durum, yanit = self.istek(kullanici, "GET", yol)
                self.assertEqual(durum, 404, f"{kullanici} {yol}: {metin(yanit)[:200]}")
            for yontem, yol, govde in yazmalar:
                durum, yanit = self.istek(kullanici, yontem, yol, govde)
                self.assertEqual(durum, 404, f"{kullanici} {yontem} {yol}: {durum} {metin(yanit)[:200]}")
        self.assertEqual(frappe.db.count("FCRM Note"), notlar)
        self.assertEqual(frappe.db.count("CRM Task"), gorevler)
        self.assertEqual(frappe.db.count("SP CRM Teklif"), teklifler)

    def test_hakedis_uclari_birinci_projeyi_tasimaz(self):
        for kullanici in (self.ikinci["sahip"], self.ikinci["ortak"]):
            for yol, sorgu in HAKEDIS_OKUMA_UCLARI:
                if sorgu and sorgu.get("q") == "segika":
                    sorgu = {"q": "istoc"}
                durum, yanit = self.istek(kullanici, "GET", yol, sorgu=sorgu)
                if durum in (403, 404):
                    continue
                self.assertEqual(durum, 200, f"{kullanici} {yol}: {metin(yanit)[:200]}")
                self.assertNotIn("istoc", metin(sorgusuz(yanit)).lower(), f"{kullanici} {yol} {sorgu}")
            for yol in ("ortaklar/istoc-cozum-05", "ortaklar/istoc-cozum-05/hakedis", "aciklama/ortak/istoc-cozum-05", "rapor/ortak/istoc-cozum-05"):
                durum, yanit = self.istek(kullanici, "GET", yol)
                self.assertIn(durum, (403, 404), f"{kullanici} {yol}: {durum} {metin(yanit)[:200]}")


class TestTalepAdresEslesmesi(YalitimTesti):
    """Öteki projenin müşterisinin adresiyle aday açan kullanıcı o müşterinin talebini göremez."""

    def talepler(self, kullanici: str) -> str:
        durum, yanit = self.istek(kullanici, "GET", "crm/destek/talepler")
        self.assertEqual(durum, 200)
        return metin(yanit)

    def test_projesi_yazili_talep_adres_eslesse_de_oteki_projeye_gorunmez(self):
        # Birinci projenin sahibi yalnız e-posta adresiyle talep açar. Talep hiçbir kayda bağlı değildir.
        govde = {"alanlar": {"konu": "Birinci projenin gizli talebi", "aciklama": "Gizli mesaj.", "kategori": "satis-sonrasi", "musteri_eposta": "ortak.musteri@ornek.test"}}
        talep = self.ekle(SAHIP, "crm/destek/talepler", govde)["talep"]
        # İkinci projenin ortağı aynı adresle aday açar.
        aday = {"alanlar": {"ad": "Adres Avcısı", "kurum_adi": "Avcı Kurum", "kaynak": "fuar", "eposta": "ortak.musteri@ornek.test"}}
        self.ekle(self.ikinci["ortak"], "crm/adaylar", aday)
        for kullanici in (self.ikinci["ortak"], self.ikinci["sahip"]):
            self.assertNotIn("Birinci projenin gizli talebi", self.talepler(kullanici), kullanici)
            durum, _ = self.istek(kullanici, "GET", f"crm/destek/talepler/{talep['kod']}")
            self.assertEqual(durum, 404, kullanici)
        self.assertIn("Birinci projenin gizli talebi", self.talepler(SAHIP))

    def test_e_postayla_gelen_talep_adres_iki_projedeyse_adresle_eslenmez(self):
        # Talep Helpdesk ekranından açılır. Projesi yazılı değildir ve hiçbir kayda bağlı değildir.
        frappe.set_user("Administrator")
        frappe.get_doc(
            {"doctype": "HD Ticket", "subject": "Projesi yazılmamış talep", "description": "<p>Merhaba</p>", "raised_by": "aday01@ornek.test"}
        ).insert()
        # Adres yalnız birinci projede kayıtlıyken birinci projenin ortağı talebi görür.
        self.assertIn("Projesi yazılmamış talep", self.talepler(ORTAK))
        self.assertNotIn("Projesi yazılmamış talep", self.talepler(self.ikinci["ortak"]))
        # İkinci projenin ortağı aynı adresle aday açar. Adres artık iki projededir ve talebin projesini göstermez.
        aday = {"alanlar": {"ad": "Adres Avcısı", "kurum_adi": "Avcı Kurum", "kaynak": "fuar", "eposta": "aday01@ornek.test"}}
        self.ekle(self.ikinci["ortak"], "crm/adaylar", aday)
        for kullanici in (self.ikinci["ortak"], self.ikinci["sahip"]):
            self.assertNotIn("Projesi yazılmamış talep", self.talepler(kullanici), kullanici)


class TestProjesiBelirsizKayit(YalitimTesti):
    """Profili olmayan kullanıcının kaydı Frappe CRM ekranından gelir. Projesi sitenin varsayılan projesidir."""

    def setUp(self):
        super().setUp()
        frappe.set_user("Administrator")
        self.aday = frappe.get_doc(
            {"doctype": "CRM Lead", "first_name": "Belirsiz", "last_name": "Kayıt", "lead_owner": "Administrator"}
        ).insert(ignore_permissions=True)
        self.onceki = frappe.conf.get("sp_varsayilan_proje")

    def tearDown(self):
        frappe.conf.sp_varsayilan_proje = self.onceki
        super().tearDown()

    def gorenler(self) -> list[str]:
        gorenler = []
        for kullanici in (SAHIP, self.ikinci["sahip"]):
            durum, yanit = self.istek(kullanici, "GET", f"crm/adaylar/{self.aday.sp_kod}")
            self.assertIn(durum, (200, 404))
            if durum == 200:
                gorenler.append(kullanici)
        return gorenler

    def test_varsayilan_proje_yoksa_kaydi_hicbir_proje_gormez(self):
        frappe.conf.sp_varsayilan_proje = None
        self.assertEqual(self.gorenler(), [])

    def test_varsayilan_proje_varsa_kaydi_yalniz_o_proje_gorur(self):
        frappe.conf.sp_varsayilan_proje = "istoc"
        self.assertEqual(self.gorenler(), [SAHIP])
        frappe.conf.sp_varsayilan_proje = "segika"
        self.assertEqual(self.gorenler(), [self.ikinci["sahip"]])
