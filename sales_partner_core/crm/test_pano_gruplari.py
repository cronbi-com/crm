"""Pano sütunlarının sınırlı cevabı: `GET /crm/gruplar`.

Çalıştırma: `bench --site sales-partner.localhost run-tests --skip-before-tests --module sales_partner_core.crm.test_pano_gruplari`

Kabul cümleleri:
- Yeni sorgu değeri gönderilmezse yanıt eskisiyle bayt bayt aynıdır.
- Yeni değer gönderilirse her sütunda en çok `kart_boyutu` kart ve en çok `sutun_boyutu` sütun gelir.
  Sütunun sayısı ve toplam bütün kartları sayar.
- Bir sütunun kartları sayfa sayfa gelir. Sayfalar art arda eklenince eski cevaptaki sütun çıkar.
- Sütunlar sayfa sayfa gelir. Sayfalar art arda eklenince eski cevaptaki sütunlar çıkar.
- Her cevap sayaç cümlesi taşır. Cümleyi backend yazar.
- Geçersiz değer 400 döner. Olmayan sütun 404 döner.
- Ortak yalnız kendi kayıtlarını alır. Başka projenin kaydı hiçbir sütuna, hiçbir sayıya ve aramaya girmez.
- Arama metni hiçbir sorguya yazılmaz.

Her istek gerçek yönlendiriciden geçer: `sinama.cagir`. Beklenen değerler eski işlevden okunur: `gorunum.gruplar`.
Örnek veri `crm/tohum.py` ile yüklenir. Her test yazdığını geri alır.
"""

import json
import pathlib

import frappe

from sales_partner_core import sinama
from sales_partner_core.bicim import kucuk
from sales_partner_core.crm import gorunum, pano_gruplari, sayfalama
from sales_partner_core.crm.test_bugun_dashboard import DIGER_ORTAK, ROLLER, OzetTesti
from sales_partner_core.crm.test_crm import ORTAK, SAHIP
from sales_partner_core.crm.test_proje_yalitimi import GIZLI, YalitimTesti
from sales_partner_core.crm.yetki import crm_baglami

LISTELER = ("aday", "kisi", "kurum", "gorev")
KULLANICILAR = (*ROLLER.values(), DIGER_ORTAK)
# Liste -> (liste ucunun yolu, yanıttaki alan). Arama liste ucunun aramasıyla karşılaştırılır.
LISTE_UCLARI = {"aday": ("crm/adaylar", "adaylar"), "kisi": ("crm/kisiler", "kisiler"), "kurum": ("crm/kurumlar", "kurumlar"), "gorev": ("crm/gorevler", "gorevler")}
SAYFA_ALANLARI = ["cumle", "gorunen", "sayfa", "sayfa_boyutu", "sayfa_sayisi", "toplam"]
BUYUK = {"kart_boyutu": "200", "sutun_boyutu": "200"}
SQL_ISARETI = "zxqv%'_\" or 1=1 --"


def sutun_ozeti(govde: dict) -> list:
    return [[g["kod"], g["ad"], g["sayi"], g["kayit_kodlari"]] for g in govde["gruplar"]]


class PanoYardimcisi:
    def eski(self, kullanici: str, liste: str) -> dict:
        """Eski işlevin cevabı. Yanıt gövdesiyle aynı biçimde: JSON'dan geçmiş."""
        frappe.set_user(kullanici)
        return json.loads(json.dumps(gorunum.gruplar(crm_baglami(), liste)))

    def ham(self, kullanici: str, /, **sorgu) -> tuple[int, bytes]:
        frappe.set_user(kullanici)
        durum, govde, _ = sinama.cagir("GET", "crm/gruplar", sorgu=sorgu, ham=True)
        return durum, govde

    def pano(self, kullanici: str, /, **sorgu) -> tuple[int, dict]:
        frappe.set_user(kullanici)
        durum, govde, _ = sinama.cagir("GET", "crm/gruplar", sorgu=sorgu)
        return durum, govde

    def yeni(self, kullanici: str, liste: str, /, **sorgu) -> dict:
        durum, govde = self.pano(kullanici, liste=liste, **sorgu)
        self.assertEqual(durum, 200, f"{kullanici} {liste} {sorgu}: {govde}")
        return govde

    def sql_say(self, kullanici: str, /, **sorgu) -> tuple[int, list]:
        """İsteğin çalıştırdığı SQL cümlelerinin sayısı ve metinleri."""
        gorulen: list = []
        asil = frappe.db.sql

        def izle(sorgu_metni, *girdiler, **adli):
            gorulen.append(f"{sorgu_metni} {girdiler} {adli}")
            return asil(sorgu_metni, *girdiler, **adli)

        frappe.set_user(kullanici)
        frappe.db.sql = izle
        try:
            durum, _, _ = sinama.cagir("GET", "crm/gruplar", sorgu=sorgu)
        finally:
            frappe.db.sql = asil
        self.assertEqual(durum, 200, sorgu)
        return len(gorulen), gorulen


class PanoTesti(PanoYardimcisi, OzetTesti):
    pass


class TestEskiYanit(PanoTesti):
    def test_yeni_deger_yoksa_yanit_bayt_bayt_eskisidir(self):
        for kullanici in KULLANICILAR:
            for liste in LISTELER:
                frappe.set_user(kullanici)
                beklenen = json.dumps(gorunum.gruplar(crm_baglami(), liste), ensure_ascii=False).encode("utf-8")
                durum, govde = self.ham(kullanici, liste=liste)
                self.assertEqual([durum, govde], [200, beklenen], f"{kullanici} {liste}")
                # Eski cevabın alanları: yeni alan sızmaz.
                cozulen = json.loads(govde)
                self.assertEqual(sorted(cozulen), ["gruplar", "toplam"], f"{kullanici} {liste}")
                self.assertEqual({tuple(sorted(g)) for g in cozulen["gruplar"]} - {("ad", "kayit_kodlari", "kod", "sayi")}, set(), f"{kullanici} {liste}")
        # Geçersiz liste de eskisi gibi reddedilir.
        hata = json.dumps({"kod": "liste-gecersiz", "mesaj": "Liste listedeki değerlerden biri olmalı."}, ensure_ascii=False).encode("utf-8")
        self.assertEqual(self.ham(SAHIP, liste="firsat"), (400, hata))
        self.assertEqual(self.ham(SAHIP), (400, hata))
        # Tanınmayan sorgu değeri cevabı değiştirmez.
        self.assertEqual(self.ham(SAHIP, liste="aday", bilinmeyen="1"), self.ham(SAHIP, liste="aday"))

    def test_ornek_verinin_bilinen_sutunlari(self):
        """Eski işlev de yanlışsa karşılaştırma bir şey kanıtlamaz. Bu sayılar örnek veriden elle okunmuştur."""
        gorevler = self.eski(ORTAK, "gorev")
        self.assertEqual([[g["kod"], g["sayi"]] for g in gorevler["gruplar"]], [["gecikti", 2], ["bugun", 3], ["sonra", 4], ["tamamlandi", 1]])
        self.assertEqual([gorevler["gruplar"][0]["kayit_kodlari"], gorevler["toplam"]], [["GRV-0002", "GRV-0007"], 10])
        yeni = self.yeni(ORTAK, "gorev", kart_boyutu="1")
        self.assertEqual([[g["kod"], g["sayi"], g["kayit_kodlari"]] for g in yeni["gruplar"]][0], ["gecikti", 2, ["GRV-0002"]])
        self.assertEqual(yeni["toplam"], 10)


class TestSinirliYanit(PanoTesti):
    def test_her_sutun_en_cok_kart_boyutu_kadar_kart_tasir_sayilar_butun_kartlari_sayar(self):
        for kullanici in (SAHIP, ORTAK):
            for liste in LISTELER:
                eski = self.eski(kullanici, liste)
                yeni = self.yeni(kullanici, liste, kart_boyutu="2", sutun_boyutu="200")
                self.assertEqual(sorted(yeni), ["cumle", "gruplar", "sutunlar", "toplam"], liste)
                self.assertEqual(yeni["toplam"], eski["toplam"], f"{kullanici} {liste}")
                self.assertEqual(len(yeni["gruplar"]), len(eski["gruplar"]), f"{kullanici} {liste}")
                for sutun, onceki in zip(yeni["gruplar"], eski["gruplar"]):
                    self.assertEqual(sorted(sutun), ["ad", "kartlar", "kayit_kodlari", "kod", "sayi"])
                    self.assertEqual(sorted(sutun["kartlar"]), SAYFA_ALANLARI)
                    n = onceki["sayi"]
                    self.assertEqual([sutun["kod"], sutun["ad"], sutun["sayi"], sutun["kayit_kodlari"]], [onceki["kod"], onceki["ad"], n, onceki["kayit_kodlari"][:2]], f"{kullanici} {liste}")
                    self.assertEqual(
                        sutun["kartlar"],
                        {"sayfa": 1, "sayfa_boyutu": 2, "sayfa_sayisi": max(1, -(-n // 2)), "toplam": n, "gorunen": min(n, 2), "cumle": sayfalama.sayfa_cumlesi(liste, n, min(n, 2))},
                        f"{kullanici} {liste} {sutun['kod']}",
                    )
                gorunen = sum(min(g["sayi"], 2) for g in eski["gruplar"])
                self.assertEqual(yeni["cumle"], sayfalama.sayfa_cumlesi(liste, eski["toplam"], gorunen), f"{kullanici} {liste}")

    def test_varsayilan_sinirlar_on_kart_ve_on_iki_sutundur(self):
        self.assertEqual([pano_gruplari.VARSAYILAN_KART_BOYUTU, pano_gruplari.VARSAYILAN_SUTUN_BOYUTU], [10, 12])
        for sorgu in ({"sutun_sayfasi": "1"}, {"kart_boyutu": "10"}, {"ara": ""}, {"sutun_boyutu": "12"}):
            yeni = self.yeni(SAHIP, "aday", **sorgu)
            self.assertEqual([yeni["sutunlar"]["sayfa"], yeni["sutunlar"]["sayfa_boyutu"]], [1, 12], sorgu)
            self.assertEqual({g["kartlar"]["sayfa_boyutu"] for g in yeni["gruplar"]}, {10}, sorgu)
        # En büyük sınır 200 değeridir.
        yeni = self.yeni(SAHIP, "aday", **BUYUK)
        self.assertEqual([yeni["sutunlar"]["sayfa_boyutu"], yeni["gruplar"][0]["kartlar"]["sayfa_boyutu"]], [200, 200])

    def test_buyuk_sinirla_yeni_cevap_eski_cevabin_sutunlarini_ve_sirasini_tasir(self):
        """Her rol için: sütunlar, sütunların sırası, sayılar ve kartların sırası eski cevaptakiyle aynıdır."""
        for kullanici in KULLANICILAR:
            for liste in LISTELER:
                eski = self.eski(kullanici, liste)
                yeni = self.yeni(kullanici, liste, **BUYUK)
                self.assertEqual(sutun_ozeti(yeni), sutun_ozeti(eski), f"{kullanici} {liste}")
                self.assertEqual(yeni["toplam"], eski["toplam"], f"{kullanici} {liste}")

    def test_bir_sutunun_kartlari_sayfa_sayfa_gelir_ve_yinelenmez(self):
        for kullanici in (SAHIP, ORTAK):
            for liste in LISTELER:
                eski = self.eski(kullanici, liste)
                for sutun in eski["gruplar"]:
                    for boyut in (1, 3):
                        toplanan, sayfa = [], 1
                        while True:
                            yeni = self.yeni(kullanici, liste, grup=sutun["kod"], kart_boyutu=str(boyut), kart_sayfasi=str(sayfa))
                            self.assertEqual([yeni["sutunlar"], yeni["cumle"]], [None, None])
                            self.assertEqual(yeni["toplam"], eski["toplam"])
                            (gelen,) = yeni["gruplar"]
                            bilgi = gelen["kartlar"]
                            self.assertEqual([gelen["kod"], gelen["ad"], gelen["sayi"]], [sutun["kod"], sutun["ad"], sutun["sayi"]])
                            self.assertLessEqual(len(gelen["kayit_kodlari"]), boyut)
                            toplanan += gelen["kayit_kodlari"]
                            self.assertEqual([bilgi["sayfa"], bilgi["toplam"], bilgi["gorunen"]], [sayfa, sutun["sayi"], len(toplanan)])
                            self.assertEqual(bilgi["cumle"], sayfalama.sayfa_cumlesi(liste, sutun["sayi"], len(toplanan)))
                            if sayfa >= bilgi["sayfa_sayisi"]:
                                break
                            sayfa += 1
                        self.assertEqual(toplanan, sutun["kayit_kodlari"], f"{kullanici} {liste} {sutun['kod']} {boyut}")
                        self.assertEqual(len(set(toplanan)), len(toplanan))
        # Son sayfadan büyük sayfa boş gelir. Sayılar değişmez.
        sutun = self.eski(SAHIP, "gorev")["gruplar"][0]
        (bos,) = self.yeni(SAHIP, "gorev", grup=sutun["kod"], kart_sayfasi="99")["gruplar"]
        self.assertEqual([bos["kayit_kodlari"], bos["sayi"], bos["kartlar"]["gorunen"]], [[], sutun["sayi"], sutun["sayi"]])
        # `kart_sayfasi` verilmezse sütunun ilk kartları gelir.
        (ilk,) = self.yeni(SAHIP, "gorev", grup=sutun["kod"], kart_boyutu="1")["gruplar"]
        self.assertEqual([ilk["kayit_kodlari"], ilk["kartlar"]["sayfa"]], [sutun["kayit_kodlari"][:1], 1])

    def test_sutunlar_sayfa_sayfa_gelir_ve_yinelenmez(self):
        for kullanici in (SAHIP, ORTAK):
            for liste in LISTELER:
                eski = self.eski(kullanici, liste)
                n = len(eski["gruplar"])
                # Sınırın bir eksiği, kendisi ve bir fazlası da denenir.
                for boyut in sorted({1, 2, max(1, n - 1), max(1, n), n + 1}):
                    toplanan, sayfa = [], 1
                    while True:
                        yeni = self.yeni(kullanici, liste, sutun_sayfasi=str(sayfa), sutun_boyutu=str(boyut), kart_boyutu="200")
                        bilgi = yeni["sutunlar"]
                        self.assertEqual(sorted(bilgi), SAYFA_ALANLARI)
                        self.assertLessEqual(len(yeni["gruplar"]), boyut)
                        toplanan += yeni["gruplar"]
                        self.assertEqual(
                            bilgi,
                            {
                                "sayfa": sayfa, "sayfa_boyutu": boyut, "sayfa_sayisi": max(1, -(-n // boyut)), "toplam": n, "gorunen": min(n, sayfa * boyut),
                                "cumle": sayfalama.sayac_cumlesi(sayfalama.SUTUN_ADLARI, n, min(n, sayfa * boyut)),
                            },
                            f"{kullanici} {liste} {boyut} {sayfa}",
                        )  # fmt: skip
                        self.assertEqual(yeni["toplam"], eski["toplam"])
                        if sayfa >= bilgi["sayfa_sayisi"]:
                            break
                        sayfa += 1
                    self.assertEqual(sutun_ozeti({"gruplar": toplanan}), sutun_ozeti(eski), f"{kullanici} {liste} {boyut}")
        # Son sayfadan büyük sütun sayfası boş gelir. Toplam değişmez.
        eski = self.eski(SAHIP, "gorev")
        bos = self.yeni(SAHIP, "gorev", sutun_sayfasi="9", sutun_boyutu="3")
        self.assertEqual([bos["gruplar"], bos["toplam"], bos["sutunlar"]["gorunen"]], [[], eski["toplam"], 4])

    def test_sayac_cumlelerinin_dort_kalibi(self):
        # Örnek veride ortağın görevleri: gecikmiş 2, bugün 3, sonra 4 ve tamamlanan 1.
        sutunlar = {g["kod"]: g for g in self.yeni(ORTAK, "gorev", kart_boyutu="2")["gruplar"]}
        self.assertEqual(
            [sutunlar[kod]["kartlar"]["cumle"] for kod in ("gecikti", "bugun", "sonra", "tamamlandi")],
            ["2 görevin hepsi görünüyor.", "3 görevin 2 tanesi görünüyor.", "4 görevin 2 tanesi görünüyor.", "1 görev görünüyor."],
        )
        tam = self.yeni(ORTAK, "gorev", kart_boyutu="2")
        self.assertEqual([tam["sutunlar"]["cumle"], tam["cumle"]], ["4 sütunun hepsi görünüyor.", "10 görevin 7 tanesi görünüyor."])
        self.assertEqual(self.yeni(ORTAK, "gorev", sutun_boyutu="3")["sutunlar"]["cumle"], "4 sütunun 3 tanesi görünüyor.")
        self.assertEqual(self.yeni(ORTAK, "gorev", sutun_boyutu="3", sutun_sayfasi="2")["sutunlar"]["cumle"], "4 sütunun hepsi görünüyor.")
        self.assertEqual(self.yeni(ORTAK, "gorev", kart_boyutu="200")["cumle"], "10 görevin hepsi görünüyor.")
        # Panonun cümlesi ilk sütun sayfasından bu sayfanın sonuna kadar olan sütunlarda görünen kartları sayar.
        # İlk üç sütunda 2, 2 ve 2 kart görünür. İkinci sayfa son sütunun tek kartını ekler.
        self.assertEqual(self.yeni(ORTAK, "gorev", kart_boyutu="2", sutun_boyutu="3")["cumle"], "10 görevin 6 tanesi görünüyor.")
        self.assertEqual(self.yeni(ORTAK, "gorev", kart_boyutu="2", sutun_boyutu="3", sutun_sayfasi="2")["cumle"], "10 görevin 7 tanesi görünüyor.")
        # Son sayfadan büyük sütun sayfasında da cümle dört kalıptan biridir.
        self.assertEqual(self.yeni(ORTAK, "gorev", kart_boyutu="2", sutun_boyutu="3", sutun_sayfasi="9")["cumle"], "10 görevin 7 tanesi görünüyor.")
        # Tek sütun isteğinde cümle sütunun kartlarını sayar. Sütun bilgisi ve pano cümlesi boştur.
        tek = self.yeni(ORTAK, "gorev", grup="sonra", kart_boyutu="2", kart_sayfasi="2")
        (ikinci,) = tek["gruplar"]
        self.assertEqual([ikinci["kartlar"]["cumle"], tek["sutunlar"], tek["cumle"]], ["4 görevin hepsi görünüyor.", None, None])
        # Hiçbir kayıt bulunmazsa: sabit sütunlu listede sütunlar boş gelir. Öteki listede sütun kalmaz.
        bos = self.yeni(ORTAK, "gorev", ara="hiçbir görevde geçmeyen söz")
        self.assertEqual([[g["sayi"], g["kartlar"]["cumle"]] for g in bos["gruplar"]], [[0, "Gösterilecek görev yok."]] * 4)
        self.assertEqual([bos["toplam"], bos["cumle"], bos["sutunlar"]["cumle"]], [0, "Gösterilecek görev yok.", "4 sütunun hepsi görünüyor."])
        bos = self.yeni(ORTAK, "kisi", ara="hiçbir kişide geçmeyen söz")
        self.assertEqual([bos["gruplar"], bos["toplam"], bos["cumle"], bos["sutunlar"]["cumle"]], [[], 0, "Gösterilecek kişi yok.", "Gösterilecek sütun yok."])
        # Tek sütun kalınca sütun cümlesi tekil kalıbı kullanır.
        tek_sehir = self.eski(SAHIP, "kurum")["gruplar"][0]
        tek = self.yeni(SAHIP, "kurum", sutun_boyutu="1")
        if len(self.eski(SAHIP, "kurum")["gruplar"]) == 1:
            self.assertEqual(tek["sutunlar"]["cumle"], "1 sütun görünüyor.")
        self.assertEqual(tek["gruplar"][0]["kod"], tek_sehir["kod"])

    def test_gecersiz_deger_400_doner(self):
        kart_sayisi = "Kart sayısı 1 ile 200 arasında bir tam sayı olmalı."
        kart_sayfasi = "Kart sayfası 1 ya da daha büyük bir tam sayı olmalı."
        sutun_sayfasi = "Sütun sayfası 1 ya da daha büyük bir tam sayı olmalı."
        sutun_sayisi = "Sütun sayısı 1 ile 200 arasında bir tam sayı olmalı."
        grup = "Sütunun kodu boş olamaz ve en çok 140 harf olabilir."
        beklenenler = [
            *[({"kart_boyutu": deger}, "kart-gecersiz", kart_sayisi) for deger in ("0", "201", "-1", "1.5", "on", "", " 5")],
            *[({"grup": "yeni", "kart_sayfasi": deger}, "kart-gecersiz", kart_sayfasi) for deger in ("0", "-1", "iki", "", "1e1")],
            ({"kart_sayfasi": "2"}, "kart-gecersiz", "Kart sayfasını sütunun koduyla birlikte gönderin."),
            *[({"sutun_sayfasi": deger}, "sutun-gecersiz", sutun_sayfasi) for deger in ("0", "-3", "bir", "")],
            *[({"sutun_boyutu": deger}, "sutun-gecersiz", sutun_sayisi) for deger in ("0", "201", "çok", "")],
            ({"grup": "yeni", "sutun_sayfasi": "1"}, "sutun-gecersiz", "Tek sütun isteğinde sütun sayfası ve sütun sayısı gönderilmez."),
            ({"grup": "yeni", "sutun_boyutu": "5"}, "sutun-gecersiz", "Tek sütun isteğinde sütun sayfası ve sütun sayısı gönderilmez."),
            ({"grup": ""}, "grup-gecersiz", grup),
            ({"grup": "a" * 141}, "grup-gecersiz", grup),
        ]
        for sorgu, kod, mesaj in beklenenler:
            for kullanici in (SAHIP, ORTAK):
                self.assertEqual(self.pano(kullanici, liste="aday", **sorgu), (400, {"kod": kod, "mesaj": mesaj}), sorgu)
        # Liste önce denetlenir. Hata gövdesi öteki uçlardaki gövdedir: `kod` ve `mesaj`.
        self.assertEqual(self.pano(SAHIP, liste="firsat", kart_boyutu="0"), (400, {"kod": "liste-gecersiz", "mesaj": "Liste listedeki değerlerden biri olmalı."}))
        self.assertEqual(self.pano(SAHIP, kart_boyutu="5")[0], 400)
        # Oturumsuz istek 401 alır.
        frappe.set_user("Guest")
        self.assertEqual(sinama.cagir("GET", "crm/gruplar", sorgu={"liste": "aday", "kart_boyutu": "5"})[0], 401)

    def test_olmayan_sutun_404_doner(self):
        yok = {"kod": "grup-yok", "mesaj": "Bu sütun bulunamadı."}
        for liste in LISTELER:
            self.assertEqual(self.pano(SAHIP, liste=liste, grup="olmayan-sutun"), (404, yok), liste)
            # Yalnız boşluktan oluşan kod geçerli bir değerdir: sütun yoksa 404 gelir.
            self.assertEqual(self.pano(SAHIP, liste=liste, grup="   "), (404, yok), liste)
        # Sabit sütunlu listede boş sütun vardır ve boş gelir.
        durumlar = {g["kod"]: g["sayi"] for g in self.eski(ORTAK, "aday")["gruplar"]}
        bos_durum = next((kod for kod, sayi in durumlar.items() if sayi == 0), None)
        if bos_durum:
            (bos,) = self.yeni(ORTAK, "aday", grup=bos_durum)["gruplar"]
            self.assertEqual([bos["sayi"], bos["kayit_kodlari"], bos["kartlar"]["cumle"]], [0, [], "Gösterilecek aday yok."])
        # Ortak, işletme sahibinin gördüğü ama kendisinin göremediği kurum sütununu alamaz.
        sahibin = {g["kod"] for g in self.eski(SAHIP, "kisi")["gruplar"]}
        ortagin = {g["kod"] for g in self.eski(ORTAK, "kisi")["gruplar"]}
        for kod in sorted(sahibin - ortagin)[:3]:
            self.assertEqual(self.pano(ORTAK, liste="kisi", grup=kod), (404, yok), kod)

    def test_sutunu_olmayan_kart_hata_vermez_ve_sayilmaz(self):
        """Durumu tanınmayan aday hiçbir sütuna girmez. Eski cevap o adayı saymaz. Sınırlı cevap da saymaz ve hata vermez."""
        from unittest.mock import patch

        asil = pano_gruplari.liste_sayfalari.aday_dizini

        def bozuk_durumlu(d, s, is_gunu=True):
            dizin = asil(d, s, is_gunu=is_gunu)
            return [*dizin, {"_ad": "x", "kod": "ADY-9998", "ad": "Tanınmayan Durum", "kurum_adi": "", "adim": "listede-olmayan-durum", "gun": None}]

        eski = self.eski(SAHIP, "aday")
        with patch.object(pano_gruplari.liste_sayfalari, "aday_dizini", bozuk_durumlu):
            yeni = self.yeni(SAHIP, "aday", **BUYUK)
            aranan = self.yeni(SAHIP, "aday", ara="Tanınmayan Durum")
        self.assertEqual([yeni["toplam"], sutun_ozeti(yeni)], [eski["toplam"], sutun_ozeti(eski)])
        self.assertNotIn("ADY-9998", json.dumps(yeni))
        self.assertEqual([aranan["toplam"], aranan["cumle"]], [0, "Gösterilecek aday yok."])

    def test_arama_liste_ucunun_aramasiyla_ayni_kayitlari_bulur(self):
        for kullanici in (SAHIP, ORTAK):
            for liste, (yol, alan) in LISTE_UCLARI.items():
                frappe.set_user(kullanici)
                hepsi = sinama.cagir("GET", yol)[1][alan]
                ilk = hepsi[0]
                metin = (ilk.get("ad") or ilk.get("baslik")).split()[0]
                # Büyük harfle yazılan arama da bulur: harfler Türkçe kurala göre eşlenir.
                for aranan in (metin, kucuk(metin).upper().replace("I", "I"), f"  {metin}  "):
                    bulunan = {k["kod"] for k in sinama.cagir("GET", yol, sorgu={"ara": aranan})[1][alan]}
                    self.assertTrue(bulunan, f"{liste} {aranan}")
                    eski = self.eski(kullanici, liste)
                    yeni = self.yeni(kullanici, liste, ara=aranan, **BUYUK)
                    beklenen = [[g["kod"], [kod for kod in g["kayit_kodlari"] if kod in bulunan]] for g in eski["gruplar"]]
                    if liste in ("kisi", "kurum"):
                        # Kayıt bulunmayan kurum ve şehir sütunu gelmez.
                        beklenen = [b for b in beklenen if b[1]]
                    self.assertEqual([[g["kod"], g["kayit_kodlari"]] for g in yeni["gruplar"]], beklenen, f"{kullanici} {liste} {aranan}")
                    self.assertEqual([yeni["toplam"], sum(g["sayi"] for g in yeni["gruplar"])], [len(bulunan), len(bulunan)], f"{kullanici} {liste} {aranan}")

    def test_arama_metni_ve_sutun_kodu_hicbir_sorguya_yazilmaz(self):
        for liste in LISTELER:
            adet, sorgular = self.sql_say(SAHIP, liste=liste, ara=SQL_ISARETI)
            self.assertGreater(adet, 0)
            for sorgu in sorgular:
                self.assertNotIn("zxqv", sorgu, liste)
            self.assertEqual(self.yeni(SAHIP, liste, ara=SQL_ISARETI)["toplam"], 0, liste)
            frappe.set_user(SAHIP)
            gorulen: list = []
            asil = frappe.db.sql

            def izle(sorgu_metni, *girdiler, **adli):
                gorulen.append(f"{sorgu_metni} {girdiler} {adli}")
                return asil(sorgu_metni, *girdiler, **adli)

            frappe.db.sql = izle
            try:
                durum, _, _ = sinama.cagir("GET", "crm/gruplar", sorgu={"liste": liste, "grup": SQL_ISARETI})
            finally:
                frappe.db.sql = asil
            self.assertEqual(durum, 404, liste)
            self.assertFalse([s for s in gorulen if "zxqv" in s], liste)

    def test_sorgu_sayisi_sinirlara_bagli_degildir(self):
        for liste in LISTELER:
            kucuk_sinir, _ = self.sql_say(SAHIP, liste=liste, kart_boyutu="1", sutun_boyutu="1")
            buyuk_sinir, _ = self.sql_say(SAHIP, liste=liste, **BUYUK)
            aramali, _ = self.sql_say(SAHIP, liste=liste, ara="a", **BUYUK)
            eski, _ = self.sql_say(SAHIP, liste=liste)
            # Görev araması bağlı adayın ve kişinin telefonunu da okur. Bu iki sorgu kayıt sayısına bağlı değildir.
            self.assertEqual([kucuk_sinir, aramali], [buyuk_sinir, buyuk_sinir + (2 if liste == "gorev" else 0)], liste)
            # Sınırlı cevap eski cevaptan daha çok sorgu çalıştırmaz.
            self.assertLessEqual(buyuk_sinir, eski, liste)

    def test_cevap_sozlesme_parcasindaki_semaya_uyar(self):
        """Sözleşme parçası `docs/crm/openapi-crm-gruplar.yaml` dosyasıdır. Gerçek cevaplar o şemadan geçer."""
        import yaml
        from jsonschema import Draft202012Validator

        dosya = pathlib.Path(frappe.get_app_path("sales_partner_core")).parent / "docs" / "crm" / "openapi-crm-gruplar.yaml"
        belge = yaml.safe_load(dosya.read_text(encoding="utf-8"))
        semalar = belge["components"]["schemas"]

        def hatalar(ad: str, govde) -> list:
            sema = {"$ref": f"#/components/schemas/{ad}", "components": belge["components"]}
            return [h.message for h in Draft202012Validator(sema).iter_errors(govde)]

        girdiler = {g["name"]: g["schema"] for g in belge["paths"]["/crm/gruplar"]["get"]["parameters"]}
        self.assertEqual(sorted(girdiler), ["ara", "grup", "kart_boyutu", "kart_sayfasi", "liste", "sutun_boyutu", "sutun_sayfasi"])
        self.assertEqual(girdiler["liste"]["enum"], list(pano_gruplari.LISTELER))
        self.assertEqual(
            [girdiler["kart_boyutu"]["default"], girdiler["kart_boyutu"]["maximum"], girdiler["sutun_boyutu"]["default"], girdiler["sutun_boyutu"]["maximum"]],
            [pano_gruplari.VARSAYILAN_KART_BOYUTU, pano_gruplari.EN_BUYUK_KART_BOYUTU, pano_gruplari.VARSAYILAN_SUTUN_BOYUTU, pano_gruplari.EN_BUYUK_SUTUN_BOYUTU],
        )
        self.assertEqual(girdiler["grup"]["maxLength"], pano_gruplari.GRUP_EN_UZUN)
        # Uzun arama metni reddedilmez, kısaltılır. Bu yüzden şemada uzunluk sınırı yoktur, açıklamada yazar.
        self.assertNotIn("maxLength", girdiler["ara"])
        self.assertIn(str(sayfalama.ARAMA_EN_UZUN), belge["paths"]["/crm/gruplar"]["get"]["parameters"][-1]["description"])
        self.assertEqual(self.yeni(SAHIP, "aday", ara="a" * 300)["toplam"], self.yeni(SAHIP, "aday", ara="a" * sayfalama.ARAMA_EN_UZUN)["toplam"])
        # Sayfa değerleri en çok dokuz basamaklıdır.
        for ad in ("kart_sayfasi", "sutun_sayfasi"):
            self.assertEqual(girdiler[ad]["maximum"], 999999999)
            self.assertEqual(self.pano(SAHIP, liste="aday", grup="arama", kart_sayfasi="999999999")[0] if ad == "kart_sayfasi" else self.pano(SAHIP, liste="aday", sutun_sayfasi="999999999")[0], 200)
            self.assertEqual(self.pano(SAHIP, liste="aday", grup="arama", kart_sayfasi="1000000000")[0] if ad == "kart_sayfasi" else self.pano(SAHIP, liste="aday", sutun_sayfasi="1000000000")[0], 400)
        self.assertEqual(sorted(semalar["CrmSinirliGrupListesi"]["required"]), ["cumle", "gruplar", "sutunlar", "toplam"])
        for kullanici in (SAHIP, ORTAK):
            for liste in LISTELER:
                self.assertEqual(hatalar("CrmGrupListesi", self.eski(kullanici, liste)), [], f"eski {liste}")
                # Eski cevap sınırlı şemaya uymaz, sınırlı cevap eski şemaya uymaz: iki biçim karışmaz.
                self.assertTrue(hatalar("CrmSinirliGrupListesi", self.eski(kullanici, liste)), liste)
                sutun = self.eski(kullanici, liste)["gruplar"][0]["kod"]
                for sorgu in ({"kart_boyutu": "2"}, {"sutun_boyutu": "1", "sutun_sayfasi": "2"}, {"grup": sutun, "kart_sayfasi": "2"}, {"ara": "hiçbir kayıtta geçmeyen söz"}):
                    yeni = self.yeni(kullanici, liste, **sorgu)
                    self.assertEqual(hatalar("CrmSinirliGrupListesi", yeni), [], f"{liste} {sorgu}")
                    self.assertTrue(hatalar("CrmGrupListesi", yeni), f"{liste} {sorgu}")
        durum, hata = self.pano(SAHIP, liste="aday", kart_boyutu="0")
        self.assertEqual([durum, hatalar("Hata", hata)], [400, []])
        kodlar = belge["paths"]["/crm/gruplar"]["get"]["responses"]["400"]["description"]
        for kod in ("liste-gecersiz", "kart-gecersiz", "sutun-gecersiz", "grup-gecersiz"):
            self.assertIn(kod, kodlar)
        self.assertIn("grup-yok", belge["paths"]["/crm/gruplar"]["get"]["responses"]["404"]["description"])


class TestPanoYalitimi(PanoYardimcisi, YalitimTesti):
    """İki proje, iki yön. Öteki projenin kaydı hiçbir sütuna, hiçbir sayıya ve aramaya girmez."""

    def test_ikinci_projenin_kaydi_birinci_projenin_panosuna_girmez(self):
        kodlar = [self.kodlar[tur] for tur in ("aday", "kisi", "kurum", "gorev")]
        for kullanici in (SAHIP, ORTAK):
            for liste in LISTELER:
                eski = self.eski(kullanici, liste)
                yeni = self.yeni(kullanici, liste, **BUYUK)
                metin = json.dumps(yeni, ensure_ascii=False)
                for kod in kodlar:
                    self.assertNotIn(f'"{kod}"', metin, f"{kullanici} {liste}")
                self.assertNotIn(GIZLI, metin, f"{kullanici} {liste}")
                self.assertEqual([yeni["toplam"], sutun_ozeti(yeni)], [eski["toplam"], sutun_ozeti(eski)], f"{kullanici} {liste}")
                # Öteki projenin kayıtlarındaki söz aranınca hiçbir şey bulunmaz ve hiçbir sayı değişmez.
                aranan = self.yeni(kullanici, liste, ara=GIZLI, **BUYUK)
                self.assertEqual([aranan["toplam"], sum(g["sayi"] for g in aranan["gruplar"])], [0, 0], f"{kullanici} {liste}")
        # Öteki projenin kurumu bir sütun kodudur. O sütun istenince 404 gelir: sütunun varlığı söylenmez.
        yok = (404, {"kod": "grup-yok", "mesaj": "Bu sütun bulunamadı."})
        self.assertEqual(self.pano(SAHIP, liste="kisi", grup=self.kodlar["kurum"]), yok)
        self.assertEqual(self.pano(ORTAK, liste="kisi", grup=self.kodlar["kurum"]), yok)
        # Eski cevap da bayt bayt eskisidir ve öteki projenin kaydını taşımaz.
        for liste in LISTELER:
            frappe.set_user(SAHIP)
            beklenen = json.dumps(gorunum.gruplar(crm_baglami(), liste), ensure_ascii=False).encode("utf-8")
            durum, govde = self.ham(SAHIP, liste=liste)
            self.assertEqual([durum, govde], [200, beklenen], liste)
            self.assertNotIn(GIZLI.encode("utf-8"), govde)

    def test_birinci_projenin_kaydi_ikinci_projenin_panosuna_girmez(self):
        sahip2, ortak2 = self.ikinci["sahip"], self.ikinci["ortak"]
        birinci = {liste: self.eski(SAHIP, liste) for liste in LISTELER}
        birinci_kodlar = {kod for liste in LISTELER for g in birinci[liste]["gruplar"] for kod in g["kayit_kodlari"]}
        self.assertGreater(len(birinci_kodlar), 20)
        beklenen_kod = {"aday": "aday", "kisi": "kisi", "kurum": "kurum", "gorev": "gorev"}
        for kullanici in (sahip2, ortak2):
            for liste in LISTELER:
                eski = self.eski(kullanici, liste)
                yeni = self.yeni(kullanici, liste, **BUYUK)
                gelen = {kod for g in yeni["gruplar"] for kod in g["kayit_kodlari"]}
                self.assertFalse(gelen & birinci_kodlar, f"{kullanici} {liste}")
                self.assertEqual([yeni["toplam"], sutun_ozeti(yeni)], [eski["toplam"], sutun_ozeti(eski)], f"{kullanici} {liste}")
                # Karşı deneme: çit her şeyi kapatmıyor. İkinci proje kendi kaydını görür ve arayınca bulur.
                self.assertIn(self.kodlar[beklenen_kod[liste]], gelen, f"{kullanici} {liste}")
                aranan = self.yeni(kullanici, liste, ara=GIZLI, **BUYUK)
                self.assertGreater(aranan["toplam"], 0, f"{kullanici} {liste}")
                frappe.set_user(kullanici)
                bayt = json.dumps(gorunum.gruplar(crm_baglami(), liste), ensure_ascii=False).encode("utf-8")
                self.assertEqual(self.ham(kullanici, liste=liste), (200, bayt), f"{kullanici} {liste}")
        # Birinci projenin kurum sütunu ikinci projede yoktur.
        sutun = next(g["kod"] for g in birinci["kisi"]["gruplar"] if g["kod"] != gorunum.KURUMSUZ)
        self.assertEqual(self.pano(sahip2, liste="kisi", grup=sutun)[0], 404)
        # Kendi kurumunun sütunu vardır.
        (kendi,) = self.yeni(sahip2, "kisi", grup=self.kodlar["kurum"])["gruplar"]
        self.assertIn(self.kodlar["kisi"], kendi["kayit_kodlari"])
