"""Excel ile dışa aktarmanın ve özel alanlı içe aktarmanın testleri.

Kabul cümleleri:
- Kullanıcı bir listeyi Excel dosyası olarak da indirir. Dosya CSV dosyasıyla aynı başlıkları ve aynı satırları taşır.
- CSV dosyasında düz sayı yazan değer Excel dosyasında sayı hücresidir. Öteki bütün değerler metin hücresidir.
- Formül gibi başlayan değer iki dosyada da kesme işaretiyle başlar. Excel dosyasında formül hücresi yoktur.
- Dosya çağıranın projesinin ve kapsamının dışına çıkmaz. Dışa aktarma denetim kaydına yazılır.

İstekler gerçek yönlendiriciden geçer. Excel dosyası `openpyxl` ile açılır. Bu kütüphane Frappe ile gelir.
"""

import io
import json

import frappe
import openpyxl

from sales_partner_core import sinama
from sales_partner_core.crm import aktarim
from sales_partner_core.crm.test_crm import MUHASEBE, OPERASYON, ORTAK, SAHIP, CrmTesti

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
# Liste -> (dosya adı, sayfa adı).
DOSYALAR = {
    "aday": ("adaylar", "Adaylar"),
    "firsat": ("firsatlar", "Fırsatlar"),
    "kisi": ("kisiler", "Kişiler"),
    "kurum": ("kurumlar", "Kurumlar"),
}
# Formül gibi başlayan değerler. Excel bu harflerle başlayan hücreyi formül sayabilir.
FORMULLER = ("=SUM(A1)", "+90555", "-1+2", "@TOPLA(A1)")


class ExcelTesti(CrmTesti):
    def setUp(self):
        super().setUp()
        self.kullanici = ORTAK

    def istek(self, yontem: str, yol: str, govde=None, sorgu=None):
        frappe.set_user(self.kullanici)
        return sinama.cagir(yontem, yol, govde, sorgu)

    def csv_tablosu(self, tur: str) -> list[list[str]]:
        durum, govde, _ = self.istek("GET", "crm/disa-aktar", sorgu={"tur": tur})
        self.assertEqual(durum, 200)
        return self.csv_coz(govde)

    def csv_coz(self, govde: bytes) -> list[list[str]]:
        return aktarim.csv_oku(govde.decode("utf-8").removeprefix("\ufeff"), ";")

    def excel(self, tur: str):
        """Excel dosyasını indirir ve açar. `(sayfa, başlıklar)` döner."""
        durum, govde, basliklar = self.istek("GET", "crm/disa-aktar", sorgu={"tur": tur, "bicim": "xlsx"})
        self.assertEqual(durum, 200, govde[:200])
        kitap = openpyxl.load_workbook(io.BytesIO(govde))
        self.assertEqual(kitap.sheetnames, [DOSYALAR[tur][1]])
        return kitap[DOSYALAR[tur][1]], basliklar

    def satirlar(self, sayfa) -> list[list]:
        return [[h.value for h in satir] for satir in sayfa.iter_rows()]

    def ozel_alan(self, **alanlar) -> None:
        onceki, self.kullanici = self.kullanici, SAHIP
        durum, yanit, _ = self.istek("POST", "crm/ozel-alanlar", {"alanlar": alanlar})
        self.kullanici = onceki
        self.assertEqual(durum, 201, yanit)


class TestExcelDisaAktarma(ExcelTesti):
    def test_excel_dosyasi_csv_ile_ayni_basliklari_ve_satirlari_tasir(self):
        self.ozel_alan(etiket="Vergi dairesi", tur="metin", hedef="kurum")
        self.ozel_alan(etiket="Çalışan sayısı", tur="sayi", hedef="kurum")
        for tur, (dosya, sayfa_adi) in DOSYALAR.items():
            sayfa, basliklar = self.excel(tur)
            self.assertEqual(basliklar["Content-Type"], XLSX, tur)
            self.assertEqual(basliklar["Content-Disposition"], f'attachment; filename="{dosya}.xlsx"', tur)
            self.assertEqual(basliklar["Cache-Control"], "no-store", tur)
            csv = self.csv_tablosu(tur)
            tablo = self.satirlar(sayfa)
            # Aynı başlıklar, aynı satır sayısı ve aynı sıra.
            self.assertEqual(tablo[0], csv[0], tur)
            self.assertEqual(len(tablo), len(csv), tur)
            self.assertGreater(len(tablo), 1, tur)
            for sira, satir in enumerate(sayfa.iter_rows(min_row=2), start=1):
                for sutun, h in enumerate(satir):
                    beklenen = csv[sira][sutun] if sutun < len(csv[sira]) else ""
                    yer = f"{tur} satır {sira} sütun {tablo[0][sutun]}"
                    if h.value is None:
                        self.assertEqual(beklenen, "", yer)
                    elif h.data_type == "n":
                        # Sayı hücresi: CSV aynı sayıyı düz yazar.
                        self.assertEqual(aktarim.hucre(h.value), beklenen, yer)
                    else:
                        self.assertEqual([h.data_type, h.value], ["s", beklenen], yer)
        # Başlık hücreleri metindir.
        sayfa, _ = self.excel("kurum")
        self.assertEqual({h.data_type for h in sayfa[1]}, {"s"})
        self.assertEqual([h.value for h in sayfa[1]], ["Kod", "Ad", "Sektör", "Şehir", "İlçe", "İş merkezi", "Vergi dairesi", "Çalışan sayısı"])

    def test_sayi_sayi_hucresidir_tarih_ve_oteki_degerler_metin_hucresidir(self):
        sayfa, _ = self.excel("firsat")
        basliklar = [h.value for h in sayfa[1]]
        tutar, kapanis, kod = (basliklar.index(ad) for ad in ("Tutar", "Beklenen kapanış", "Kod"))
        satirlar = list(sayfa.iter_rows(min_row=2))
        self.assertTrue(all(s[kod].data_type == "s" for s in satirlar))
        dolu_tutarlar = [s[tutar] for s in satirlar if s[tutar].value is not None]
        self.assertTrue(dolu_tutarlar)
        self.assertTrue(all(h.data_type == "n" and isinstance(h.value, int | float) for h in dolu_tutarlar))
        # Tam sayı olan tutar ondalıksız yazılır: CSV dosyasında da öyledir.
        self.assertTrue(all(not isinstance(h.value, float) or not h.value.is_integer() for h in dolu_tutarlar))
        dolu_tarihler = [s[kapanis] for s in satirlar if s[kapanis].value is not None]
        self.assertTrue(dolu_tarihler)
        for h in dolu_tarihler:
            # Tarih metin hücresidir ve yıl-ay-gün yazar. Excel onu kendi tarih biçimine çevirmez.
            self.assertEqual(h.data_type, "s")
            self.assertRegex(h.value, r"^\d{4}-\d{2}-\d{2}$")
        # Adayın kayıt günü de metindir.
        sayfa, _ = self.excel("aday")
        gun = [h.value for h in sayfa[1]].index("Kayıt günü")
        self.assertTrue(all(s[gun].data_type == "s" for s in sayfa.iter_rows(min_row=2)))

    def test_bicim_verilmezse_ve_csv_ise_dosya_eskisi_gibidir_tanınmayan_bicim_reddedilir(self):
        for tur, (dosya, _) in DOSYALAR.items():
            _, olagan, basliklar = self.istek("GET", "crm/disa-aktar", sorgu={"tur": tur})
            durum, secili, secili_basliklar = self.istek("GET", "crm/disa-aktar", sorgu={"tur": tur, "bicim": "csv"})
            self.assertEqual(durum, 200, tur)
            self.assertEqual(secili, olagan, tur)
            self.assertTrue(olagan.startswith("\ufeff".encode()), tur)
            for b in (basliklar, secili_basliklar):
                self.assertEqual(b["Content-Type"], "text/csv; charset=utf-8", tur)
                self.assertEqual(b["Content-Disposition"], f'attachment; filename="{dosya}.csv"', tur)
        # Boş değer de tanınmayan değerdir. Yalnız hiç verilmeyen biçim CSV sayılır.
        for bicim in ("xls", "XLSX", "pdf", "", " "):
            durum, yanit, _ = self.istek("GET", "crm/disa-aktar", sorgu={"tur": "aday", "bicim": bicim})
            self.assertEqual([durum, yanit["kod"], yanit["mesaj"]], [400, "bicim-gecersiz", "Dosya biçimini listeden seçin."], bicim)
        # Liste denetimi biçim denetiminden önce gelmez: ikisi de hatalıysa yanıt yine 400 olur.
        durum, yanit, _ = self.istek("GET", "crm/disa-aktar", sorgu={"tur": "gorev", "bicim": "xlsx"})
        self.assertEqual([durum, yanit["kod"]], [400, "liste-gecersiz"])

    def test_formul_gibi_baslayan_deger_iki_dosyada_da_kesme_isaretiyle_baslar(self):
        self.ozel_alan(etiket="Vergi dairesi", tur="metin", hedef="kurum")
        satirlar = [["Ad", "Sektör", "Şehir"], *([deger, "Ticaret", "Adana"] for deger in FORMULLER)]
        durum, yanit, _ = self.istek("POST", "crm/ice-aktar", {"liste": "kurum", "satirlar": satirlar})
        self.assertEqual([durum, yanit["eklenen_sayisi"]], [201, len(FORMULLER)], yanit)
        # Özel alanın değeri de formül gibi başlayabilir.
        kurum = self.istek("GET", "crm/kurumlar/KRM-0001")[1]["kurum"]
        govde = {"alanlar": {**kurum["form_degerleri"], "vergi_dairesi": "=cmd|' /C calc'!A0"}, "surum": kurum["surum"]}
        self.assertEqual(self.istek("PATCH", "crm/kurumlar/KRM-0001", govde)[0], 200)
        sayfa, _ = self.excel("kurum")
        hucreler = [h for satir in sayfa.iter_rows() for h in satir if h.value is not None]
        # Dosyada hiç formül hücresi yoktur. Excel hiçbir hücreyi çalıştırmaz.
        self.assertFalse([h.coordinate for h in hucreler if h.data_type == "f"])
        metinler = {h.value for h in hucreler if h.data_type == "s"}
        for deger in (*FORMULLER, "=cmd|' /C calc'!A0"):
            self.assertIn(f"'{deger}", metinler, deger)
            self.assertNotIn(deger, metinler, deger)
        # CSV dosyası aynı metni taşır.
        csv_metinleri = {h for satir in self.csv_tablosu("kurum") for h in satir}
        for deger in (*FORMULLER, "=cmd|' /C calc'!A0"):
            self.assertIn(f"'{deger}", csv_metinleri, deger)
        # Olumlu satır: eksi işaretli sayı formül değildir. Sayı hücresi olarak kalır.
        self.assertEqual(aktarim.hucre(-5), "-5")
        self.assertEqual(aktarim.excel_hucresi(-5), -5)
        self.assertEqual(aktarim.excel_hucresi("-5"), "'-5")
        self.assertEqual(aktarim.excel_hucresi("Akın"), "Akın")
        self.assertEqual(aktarim.excel_hucresi(96000.0), 96000)
        # Tam sayı olan tutar tam sayı hücresidir. CSV dosyası da 96000 yazar, 96000.0 yazmaz.
        self.assertIsInstance(aktarim.excel_hucresi(96000.0), int)
        self.assertIsInstance(aktarim.excel_hucresi(18750.5), float)
        self.assertIsNone(aktarim.excel_hucresi(None))
        # Boş değer boş hücredir. Hücre hiç yazılmaz, boş metin de yazılmaz.
        self.assertIsNone(aktarim.excel_hucresi(""))
        sayfa = openpyxl.load_workbook(io.BytesIO(aktarim.xlsx("Deneme", ["A", "B"], [["", None], ["x", ""]])))["Deneme"]
        self.assertEqual([h.coordinate for satir in sayfa.iter_rows() for h in satir if h.value is not None], ["A1", "B1", "A3"])
        import zipfile

        with zipfile.ZipFile(io.BytesIO(aktarim.xlsx("Deneme", ["A", "B"], [["", None], ["x", ""]]))) as arsiv:
            sayfa_xml = arsiv.read("xl/worksheets/sheet1.xml").decode("utf-8")
        self.assertEqual(sayfa_xml.count("<c "), 3)


class TestOrnekApiIleAyniSonuc(ExcelTesti):
    """Ön yüzün örnek API testleriyle aynı beklentiler. Kaynak: `crmDisaAktarExcel.test.ts`."""

    def sutunlu(self, tur: str) -> tuple[list[str], dict]:
        """Sayfanın başlıkları ve koddan satıra sözlük."""
        tablo = self.satirlar(self.excel(tur)[0])
        return tablo[0], {satir[0]: satir for satir in tablo[1:]}

    def test_csv_duz_sayi_yaziyorsa_hucre_sayidir_oteki_butun_degerler_metindir(self):
        self.kullanici = SAHIP
        self.ozel_alan(etiket="Sözleşme günü", tur="tarih")
        self.ozel_alan(etiket="Bülten istiyor", tur="evet-hayir")
        # Örnek API testi değerleri aday düzenleme isteğiyle yazar. Sözleşmedeki aday düzenleme isteği form alanı taşımaz.
        # Bu yüzden değerler kayda doğrudan yazılır. Anahtarlar alanların sabit adlarıdır.
        frappe.set_user("Administrator")
        ozel = {"calisan_sayisi": 12.5, "ilgilendigi_paket": "magaza", "sozlesme_gunu": "2026-12-01", "bulten_istiyor": True}
        ad = frappe.db.get_value("CRM Lead", {"sp_kod": "ADY-0002"}, "name")
        frappe.db.set_value("CRM Lead", ad, "sp_ozel", json.dumps(ozel), update_modified=False)
        basliklar, adaylar = self.sutunlu("aday")
        self.assertEqual(basliklar[-4:], ["Çalışan sayısı", "İlgilendiği paket", "Sözleşme günü", "Bülten istiyor"])
        mehmet = dict(zip(basliklar, adaylar["ADY-0002"], strict=True))
        # Özel sayı alanı sayı hücresidir. Seçim, tarih ve evet ya da hayır metin hücresidir.
        self.assertEqual(mehmet["Çalışan sayısı"], 12.5)
        self.assertEqual(mehmet["İlgilendiği paket"], "Mağaza")
        self.assertEqual(mehmet["Sözleşme günü"], "2026-12-01")
        self.assertEqual(mehmet["Bülten istiyor"], "Evet")
        # Kayıt günü ve telefon da metindir. Değeri olmayan hücre boştur.
        self.assertEqual(mehmet["Kayıt günü"], "2026-11-05")
        self.assertIsInstance(mehmet["Telefon"], str)
        ayse = dict(zip(basliklar, adaylar["ADY-0001"], strict=True))
        self.assertIsNone(ayse["Çalışan sayısı"])
        self.assertIsNone(ayse["Sözleşme günü"])
        basliklar, firsatlar = self.sutunlu("firsat")
        tutar, kapanis = basliklar.index("Tutar"), basliklar.index("Beklenen kapanış")
        self.assertEqual(firsatlar["FRS-0001"][tutar], 96000)
        self.assertIsInstance(firsatlar["FRS-0001"][tutar], int)
        self.assertEqual(firsatlar["FRS-0004"][tutar], 18750.5)
        self.assertEqual(firsatlar["FRS-0001"][kapanis], "2026-11-30")
        self.assertIsNone(firsatlar["FRS-0010"][kapanis])

    def test_formul_gibi_baslayan_hucre_excel_dosyasinda_da_kesme_isaretiyle_baslar(self):
        frappe.set_user("Administrator")
        belge = frappe.get_doc("CRM Lead", frappe.db.get_value("CRM Lead", {"sp_kod": "ADY-0001"}, "name"))
        belge.first_name = "=TOPLA(A1;A2)"
        belge.last_name = None
        belge.organization = 'Korkmaz; "Züccaciye"'
        belge.save()
        _, adaylar = self.sutunlu("aday")
        self.assertEqual(adaylar["ADY-0001"][1:3], ["'=TOPLA(A1;A2)", 'Korkmaz; "Züccaciye"'])
        csv_satiri = next(s for s in self.csv_tablosu("aday") if s[0] == "ADY-0001")
        self.assertEqual(csv_satiri[1:3], adaylar["ADY-0001"][1:3])

    def test_kapsam_ve_denetim_kaydi_csv_ile_aynidir(self):
        self.kullanici = ORTAK
        ortak = self.satirlar(self.excel("aday")[0])
        self.assertEqual(len(ortak), 8)
        self.assertNotIn("ADY-0008", [s[0] for s in ortak])
        self.kullanici = MUHASEBE
        self.assertEqual(len(self.satirlar(self.excel("aday")[0])), 13)
        self.kullanici = SAHIP
        kayitlar = self.istek("GET", "crm/denetim-kaydi", sorgu={"eylem": "disa-aktarma"})[1]["kayitlar"]
        self.assertEqual(
            [k["cumle"] for k in kayitlar[:2]],
            ["Elif Aksoy aday listesini dışa aktardı.", "Seda Özdemir aday listesini dışa aktardı."],
        )

    def test_metin_hucresi_turu_acikca_yazilir(self):
        """`openpyxl` eşittir işaretiyle başlayan metni formül hücresi yapar. Açık tür bunu önler."""
        from unittest.mock import patch

        # Kesme işareti koruması devre dışıyken de dosyada formül hücresi olmamalıdır.
        with patch.object(aktarim, "guvenli_metin", str):
            bayt = aktarim.xlsx("Deneme", ["Ad"], [["=1+1"], ["@x"], ["Düz"]])
        sayfa = openpyxl.load_workbook(io.BytesIO(bayt))["Deneme"]
        self.assertEqual([[h.value, h.data_type] for (h,) in sayfa.iter_rows()], [["Ad", "s"], ["=1+1", "s"], ["@x", "s"], ["Düz", "s"]])


class TestExcelYetkiVeYalitim(ExcelTesti):
    def tablo(self, tur: str) -> list[list]:
        return self.satirlar(self.excel(tur)[0])

    def test_ortagin_excel_dosyasi_yalniz_kendi_kayitlarini_tasir(self):
        for tur in DOSYALAR:
            self.kullanici = ORTAK
            ortagin = self.tablo(tur)
            # Dosya CSV dosyasıyla aynı kayıtları aynı sırayla taşır.
            self.assertEqual([s[0] for s in ortagin], [s[0] for s in self.csv_tablosu(tur)], tur)
            self.assertEqual(len(ortagin), len(self.csv_tablosu(tur)), tur)
            self.kullanici = SAHIP
            sahibin = self.tablo(tur)
            # İşletme sahibi projenin bütün kayıtlarını görür. Ortak yalnız kendi kayıtlarını görür.
            self.assertGreater(len(sahibin), len(ortagin), tur)
            self.assertTrue({s[0] for s in ortagin[1:]} < {s[0] for s in sahibin[1:]}, tur)
        # Muhasebe ve operasyon da indirir. CSV dosyasında da öyledir.
        for kullanici in (MUHASEBE, OPERASYON):
            self.kullanici = kullanici
            self.assertEqual(len(self.tablo("aday")), len(self.csv_tablosu("aday")), kullanici)

    def test_ikinci_projenin_excel_dosyasi_birinci_projenin_satirini_ve_ozel_alanini_tasimaz(self):
        ikinci = sinama.ikinci_proje_kur()
        self.ozel_alan(etiket="Vergi dairesi", tur="metin", hedef="kurum")
        kurum = self.istek("GET", "crm/kurumlar/KRM-0001")[1]["kurum"]
        govde = {"alanlar": {**kurum["form_degerleri"], "vergi_dairesi": "Gizli Daire"}, "surum": kurum["surum"]}
        self.assertEqual(self.istek("PATCH", "crm/kurumlar/KRM-0001", govde)[0], 200)
        birinci_basliklari = {tur: self.tablo(tur)[0] for tur in DOSYALAR}
        self.assertIn("Vergi dairesi", birinci_basliklari["kurum"])
        self.assertIn("Gizli Daire", [h for s in self.tablo("kurum") for h in s])
        for kullanici in ikinci.values():
            self.kullanici = kullanici
            for tur in DOSYALAR:
                durum, govde_, _ = self.istek("GET", "crm/disa-aktar", sorgu={"tur": tur, "bicim": "xlsx"})
                self.assertEqual(durum, 200, f"{kullanici} {tur}")
                sayfa = openpyxl.load_workbook(io.BytesIO(govde_))[DOSYALAR[tur][1]]
                hucreler = [str(h) for s in self.satirlar(sayfa) for h in s if h is not None]
                for iz in ("Gizli Daire", "Vergi dairesi", "Akın Mobilya", "ADY-0001", "FRS-0001", "KSI-0001", "KRM-0001", "Seda Özdemir"):
                    self.assertNotIn(iz, hucreler, f"{kullanici} {tur} {iz}")
                # Dosyanın ham baytlarında da iz yoktur. Paylaşılan metin tablosu başka projenin metnini taşımaz.
                import zipfile

                with zipfile.ZipFile(io.BytesIO(govde_)) as arsiv:
                    ham = "".join(arsiv.read(ad).decode("utf-8", "ignore") for ad in arsiv.namelist())
                for iz in ("Gizli Daire", "Vergi dairesi", "Akın Mobilya"):
                    self.assertNotIn(iz, ham, f"{kullanici} {tur} {iz}")
        # Olumlu satır: ikinci projenin sahibi kendi kurumunu indirir.
        self.kullanici = ikinci["sahip"]
        self.assertIn("KRM-5001", [s[0] for s in self.tablo("kurum")])

    def test_excel_ile_disa_aktarma_denetim_kaydina_yazilir(self):
        once = frappe.db.count("SP CRM Denetim")
        self.excel("aday")
        self.assertEqual(frappe.db.count("SP CRM Denetim"), once + 1)
        kayit = frappe.get_all("SP CRM Denetim", fields=["eylem", "cumle", "kullanici"], order_by="creation desc, name desc", limit=1)[0]
        self.assertEqual([kayit.eylem, kayit.kullanici], ["disa-aktarma", ORTAK])
        self.assertIn("aday listesini dışa aktardı.", kayit.cumle)
        # Tanınmayan biçim denetim kaydı yazmaz.
        self.istek("GET", "crm/disa-aktar", sorgu={"tur": "aday", "bicim": "pdf"})
        self.assertEqual(frappe.db.count("SP CRM Denetim"), once + 1)
        # Oturumsuz istek dosya alamaz.
        frappe.set_user("Guest")
        durum, _, _ = sinama.cagir("GET", "crm/disa-aktar", None, {"tur": "aday", "bicim": "xlsx"})
        self.assertEqual(durum, 401)

    def test_disa_aktarmanin_denetim_kaydi_get_isteginde_de_kalici_olur(self):
        """Frappe `GET` isteğinin yazdıklarını geri alır. Dışa aktarma bir `GET` isteğidir ve denetim kaydı yazar.

        23 Aralık 2026 Çarşamba günü gerçek sunucuda 16 dosya indirildi ve denetim kaydına hiç satır yazılmadı.
        Uç artık Frappe'ye bu isteğin yazısını kesinleştirmesini söyler: `frappe.local.flags.commit`.
        """
        def satir_sayisi() -> int:
            return frappe.db.count("SP CRM Denetim", {"eylem": "disa-aktarma"})

        onceki = satir_sayisi()
        for sira, sorgu in enumerate(({"tur": "aday", "bicim": "xlsx"}, {"tur": "kurum"}, {"tur": "kisi", "bicim": "csv"}), start=1):
            durum, _, _ = self.istek("GET", "crm/disa-aktar", sorgu=sorgu)
            self.assertEqual(durum, 200, sorgu)
            self.assertTrue(sinama.son_istek.bayrak, sorgu)
            # Test yardımcısı Frappe'nin kuralını uygular. Bayrak kalkmasa satır istek bitince kaybolurdu.
            self.assertEqual(satir_sayisi(), onceki + sira, sorgu)
        # Olumsuz satır: reddedilen istek ve başka bir okuma isteği hiçbir şeyi kesinleştirmez.
        for yol, sorgu in (("crm/disa-aktar", {"tur": "aday", "bicim": "pdf"}), ("crm/disa-aktar", {"tur": "gorev"}), ("crm/adaylar", None)):
            self.istek("GET", yol, sorgu=sorgu)
            self.assertFalse(sinama.son_istek.bayrak, f"{yol} {sorgu}")
        self.assertEqual(satir_sayisi(), onceki + 3)


# --- İçe aktarma: özel alan sütunları ----------------------------------------------------
# Beklenen değerler ön yüzün örnek API testlerinden alındı. Kaynak: `crmIceAktarOzelAlan.test.ts`.

ADAY_BASLIGI = "Ad;Kurum;E-posta;Çalışan sayısı;İlgilendiği paket;Bölge;Sözleşme günü;Bülten istiyor"
KISI_BASLIGI = "Ad;Kurum;Lakap;Kıdem yılı;İlgi alanı;Doğum günü;Karar verici"
EKLENECEK_ADAY = ["yeni", "Bu aday eklenecek."]
EKLENECEK_KISI = ["yeni", "Bu kişi eklenecek."]


class IceAktarimTesti(ExcelTesti):
    def govde(self, liste: str, satirlar: list[str]) -> dict:
        return {"liste": liste, "csv": "\ufeff" + "\r\n".join(satirlar), **({"kaynak": "fuar"} if liste == "aday" else {})}

    def onizle(self, liste: str, satirlar: list[str]) -> dict:
        durum, yanit, _ = self.istek("POST", "crm/ice-aktar/onizle", self.govde(liste, satirlar))
        self.assertEqual(durum, 200, yanit)
        return yanit

    def aktar(self, liste: str, satirlar: list[str]) -> dict:
        durum, yanit, _ = self.istek("POST", "crm/ice-aktar", self.govde(liste, satirlar))
        self.assertEqual(durum, 201, yanit)
        return yanit

    def sonuclar(self, liste: str, satirlar: list[str]) -> list[list]:
        return [[s["durum"], s["cumle"]] for s in self.onizle(liste, satirlar)["satirlar"]]

    def kayit(self, liste: str, ad: str) -> dict | None:
        yol, tek = {"aday": ("adaylar", "aday"), "kisi": ("kisiler", "kisi"), "kurum": ("kurumlar", "kurum")}[liste]
        kod = next((k["kod"] for k in self.istek("GET", f"crm/{yol}")[1][yol] if k["ad"] == ad), None)
        return self.istek("GET", f"crm/{yol}/{kod}")[1][tek] if kod else None

    def degerler(self, liste: str, ad: str) -> list[list]:
        kayit = self.kayit(liste, ad)
        self.assertIsNotNone(kayit, ad)
        return [[a["etiket"], a["deger"]] for a in kayit["ozel_alanlar"]]

    def ham_ozel(self, tablo: str, ad: str) -> dict:
        """Kaydın saklanan özel değerleri. Kişi ve aday adı ilk ad ile soyaddır."""
        ilk, _, son = ad.partition(" ")
        suzgec = {"organization_name": ad} if tablo == "CRM Organization" else {"first_name": ilk, "last_name": son or None}
        return json.loads(frappe.db.get_value(tablo, suzgec, "sp_ozel") or "{}")

    def alan_kapat(self, anahtar: str) -> None:
        onceki, self.kullanici = self.kullanici, SAHIP
        surum = next(a["surum"] for a in self.istek("GET", "crm/ozel-alanlar")[1]["alanlar"] if a["anahtar"] == anahtar)
        durum, yanit, _ = self.istek("PATCH", f"crm/ozel-alanlar/{anahtar}", {"etkin": False, "surum": surum})
        self.kullanici = onceki
        self.assertEqual(durum, 200, yanit)

    def aday_alanlarini_kur(self) -> None:
        """Aday formuna üç alan daha ekler. Örnek veride sayı ve seçim alanı zaten var."""
        self.ozel_alan(etiket="Bölge", tur="metin")
        self.ozel_alan(etiket="Sözleşme günü", tur="tarih")
        self.ozel_alan(etiket="Bülten istiyor", tur="evet-hayir")

    def kisi_alanlarini_kur(self) -> None:
        self.ozel_alan(etiket="Lakap", tur="metin", hedef="kisi")
        self.ozel_alan(etiket="Kıdem yılı", tur="sayi", hedef="kisi")
        self.ozel_alan(etiket="İlgi alanı", tur="secim", secenekler="Satın alma\nMuhasebe", hedef="kisi")
        self.ozel_alan(etiket="Doğum günü", tur="tarih", hedef="kisi")
        self.ozel_alan(etiket="Karar verici", tur="evet-hayir", hedef="kisi")


class TestAdayOzelAlanlari(IceAktarimTesti):
    def test_basligi_ozel_alanin_adi_olan_sutunu_okur_onizlemede_gosterir_ve_kayda_yazar(self):
        self.aday_alanlarini_kur()
        # Başlıkta baştaki ve sondaki boşluk atılır. Büyük küçük harf Türkçe kurala göre yok sayılır.
        dosya = [
            "Ad;Kurum;E-posta;çalışan sayısı;İLGİLENDİĞİ PAKET; Bölge ;Sözleşme Günü;Bülten istiyor;Bilinmeyen",
            "Deniz Aktaş;Aktaş Züccaciye;deniz@aktas.test;12,5;mağaza; Ege ;2026-12-01;evet;atlanır",
            "Murat Kaya;Kaya Hırdavat;murat@kaya.test;;;;;;",
        ]
        once = len(self.istek("GET", "crm/adaylar")[1]["adaylar"])
        onizleme = self.onizle("aday", dosya)
        self.assertEqual([[s["durum"], s["cumle"]] for s in onizleme["satirlar"]], [EKLENECEK_ADAY, EKLENECEK_ADAY])
        self.assertEqual(
            onizleme["satirlar"][0]["ozel_alanlar"],
            [
                {"anahtar": "calisan_sayisi", "etiket": "Çalışan sayısı", "deger": "12.5"},
                {"anahtar": "ilgilendigi_paket", "etiket": "İlgilendiği paket", "deger": "Mağaza"},
                {"anahtar": "bolge", "etiket": "Bölge", "deger": "Ege"},
                {"anahtar": "sozlesme_gunu", "etiket": "Sözleşme günü", "deger": "1 Aralık 2026 Salı"},
                {"anahtar": "bulten_istiyor", "etiket": "Bülten istiyor", "deger": "Evet"},
            ],
        )
        # Boş hücre değer yazmaz.
        self.assertEqual(onizleme["satirlar"][1]["ozel_alanlar"], [])
        # Önizleme kayıt eklemez.
        self.assertEqual(len(self.istek("GET", "crm/adaylar")[1]["adaylar"]), once)
        self.assertEqual(self.aktar("aday", dosya)["cumle"], "2 adayı eklediniz. 0 satır eklenmedi.")
        self.assertEqual(
            self.degerler("aday", "Deniz Aktaş"),
            [
                ["Çalışan sayısı", "12.5"],
                ["İlgilendiği paket", "Mağaza"],
                ["Bölge", "Ege"],
                ["Sözleşme günü", "1 Aralık 2026 Salı"],
                ["Bülten istiyor", "Evet"],
            ],
        )
        self.assertEqual(self.degerler("aday", "Murat Kaya"), [])

    def test_gecerli_degerler(self):
        ornekler = (
            ("sayı tam yazılır", "12;;;;", "Çalışan sayısı=12"),
            ("sayı noktayla yazılır", "12.5;;;;", "Çalışan sayısı=12.5"),
            ("sayı virgülle yazılır", "0,75;;;;", "Çalışan sayısı=0.75"),
            ("seçim adıyla yazılır", ";KURUMSAL;;;", "İlgilendiği paket=Kurumsal"),
            ("seçim koduyla yazılır", ";baslangic;;;", "İlgilendiği paket=Başlangıç"),
            ("metin olduğu gibi yazılır", ";;İç Anadolu;;", "Bölge=İç Anadolu"),
            ("tarih yıl-ay-gün yazılır", ";;;2026-11-13;", "Sözleşme günü=13 Kasım 2026 Cuma"),
            ("evet yazılır", ";;;;EVET", "Bülten istiyor=Evet"),
            ("hayır yazılır", ";;;;Hayır", "Bülten istiyor=Hayır"),
            ("hayır Türkçe harfsiz yazılır", ";;;;hayir", "Bülten istiyor=Hayır"),
            ("Excel doğru hücresi okunur", ";;;;true", "Bülten istiyor=Evet"),
            ("Excel yanlış hücresi okunur", ";;;;false", "Bülten istiyor=Hayır"),
        )
        self.aday_alanlarini_kur()
        for sira, (ad, hucreler, beklenen) in enumerate(ornekler):
            # Her örnek ayrı bir aday ekler. Aynı ad ve kurum benzer kayıt sayılırdı.
            kisi = f"Deniz Aktaş{'a' * sira}"
            dosya = [ADAY_BASLIGI, f"{kisi};Aktaş Züccaciye {sira};deniz{sira}@aktas.test;{hucreler}"]
            self.assertEqual(self.sonuclar("aday", dosya), [EKLENECEK_ADAY], ad)
            self.aktar("aday", dosya)
            self.assertEqual(["=".join(d) for d in self.degerler("aday", kisi)], [beklenen], ad)

    def test_gecersiz_deger_satiri_hatali_yapar(self):
        ornekler = (
            ("sayı yerine yazı", "on iki;;;;", "Çalışan sayısı alanını düzeltin."),
            ("eksi sayı", "-3;;;;", "Çalışan sayısı alanını düzeltin."),
            ("binlik ayraçlı sayı", "1.234,5;;;;", "Çalışan sayısı alanını düzeltin."),
            ("listede olmayan seçenek", ";Dev paket;;;", "İlgilendiği paket alanını düzeltin."),
            ("çok uzun metin", f";;{'a' * 201};;", "Bölge alanını düzeltin."),
            ("gün-ay-yıl tarih", ";;;01.12.2026;", "Sözleşme günü alanını düzeltin."),
            ("evet ya da hayır değil", ";;;;belki", "Bülten istiyor alanını düzeltin."),
        )
        self.aday_alanlarini_kur()
        for sira, (ad, hucreler, cumle) in enumerate(ornekler):
            dosya = [ADAY_BASLIGI, f"Deniz Aktaş;Aktaş Züccaciye;deniz@aktas.test;{hucreler}", f"Murat Kaya{'a' * sira};Kaya Hırdavat {sira};murat{sira}@kaya.test;4;;;;"]
            onizleme = self.onizle("aday", dosya)
            self.assertEqual(
                [[s["durum"], s["cumle"], len(s["ozel_alanlar"])] for s in onizleme["satirlar"]],
                [["hatali", cumle, 0], [*EKLENECEK_ADAY, 1]],
                ad,
            )
            # Hatalı satır eklenmez. Öteki satır eklenir.
            self.assertEqual(self.aktar("aday", dosya)["cumle"], "1 adayı eklediniz. 1 satır eklenmedi.", ad)
            self.assertNotIn("Deniz Aktaş", [a["ad"] for a in self.istek("GET", "crm/adaylar")[1]["adaylar"]], ad)

    def test_zorunlu_ozel_alanin_sutunu_yoksa_ya_da_hucresi_bossa_satir_hatalidir(self):
        self.ozel_alan(etiket="Bölge", tur="metin", zorunlu=True)
        # Sütun yok: form da bu kaydı reddederdi.
        self.assertEqual(self.sonuclar("aday", ["Ad;Kurum", "Deniz Aktaş;Aktaş Züccaciye"]), [["hatali", "Bölge alanını doldurun."]])
        # Sütun var, hücre boş.
        self.assertEqual(
            self.sonuclar("aday", ["Ad;Kurum;E-posta;Bölge", "Deniz Aktaş;Aktaş Züccaciye;deniz@aktas.test;", "Murat Kaya;Kaya Hırdavat;murat@kaya.test;Ege"]),
            [["hatali", "Bölge alanını doldurun."], EKLENECEK_ADAY],
        )
        govde = {"alanlar": {"ad": "Deniz Aktaş", "kurum_adi": "Aktaş Züccaciye", "kaynak": "fuar"}}
        durum, yanit, _ = self.istek("POST", "crm/adaylar", govde)
        self.assertEqual([durum, yanit["mesaj"]], [400, "Bölge alanını doldurun."])

    def test_disa_aktarmanin_koydugu_kesme_isaretini_geri_alir_ayni_alanin_son_sutununu_okur(self):
        self.aday_alanlarini_kur()
        # Dışa aktarma "+" ile başlayan telefonun ve "=" ile başlayan metnin başına kesme işareti koyar.
        dosya = [
            "Ad;Kurum;Telefon;E-posta;Bölge;Çalışan sayısı;Çalışan sayısı",
            "Deniz Aktaş;Aktaş Züccaciye;\"'+90 555 111 22 33\";;'=Ege;5;9",
            "Murat Kaya;Kaya Hırdavat;;murat@kaya.test;'Ege;5;",
        ]
        self.assertEqual(self.sonuclar("aday", dosya), [EKLENECEK_ADAY, EKLENECEK_ADAY])
        self.aktar("aday", dosya)
        deniz = self.kayit("aday", "Deniz Aktaş")
        self.assertEqual(deniz["telefon"], "+90 555 111 22 33")
        self.assertEqual(self.ham_ozel("CRM Lead", "Deniz Aktaş"), {"bolge": "=Ege", "calisan_sayisi": 9})
        # Formül gibi başlamayan metinde kesme işareti kalır. Son sütun boşsa alan boş kalır.
        self.assertEqual(self.ham_ozel("CRM Lead", "Murat Kaya"), {"bolge": "'Ege"})

    def test_kapali_ozel_alanin_sutunu_atlanir(self):
        self.ozel_alan(etiket="Bölge", tur="metin", zorunlu=True)
        self.alan_kapat("bolge")
        self.alan_kapat("calisan_sayisi")
        dosya = ["Ad;Kurum;E-posta;Bölge;Çalışan sayısı", "Deniz Aktaş;Aktaş Züccaciye;deniz@aktas.test;Ege;sayı değil"]
        self.assertEqual([[s["durum"], s["ozel_alanlar"]] for s in self.onizle("aday", dosya)["satirlar"]], [["yeni", []]])
        self.aktar("aday", dosya)
        self.assertEqual(self.ham_ozel("CRM Lead", "Deniz Aktaş"), {})

    def test_baska_projenin_ozel_alaninin_sutunu_atlanir(self):
        ikinci = sinama.ikinci_proje_kur()
        # "SGK işyeri sayısı" ikinci projenin alanıdır. Birinci projede sütun tanınmaz ve değer denetlenmez.
        self.kullanici = ikinci["sahip"]
        durum, yanit, _ = self.istek("POST", "crm/ozel-alanlar", {"alanlar": {"etiket": "SGK işyeri sayısı", "tur": "sayi"}})
        self.assertEqual(durum, 201, yanit)
        self.kullanici = ORTAK
        birinci_dosyasi = ["Ad;Kurum;E-posta;SGK işyeri sayısı;Çalışan sayısı", "Deniz Aktaş;Aktaş Züccaciye;deniz@aktas.test;sayı değil;7"]
        satir = self.onizle("aday", birinci_dosyasi)["satirlar"][0]
        self.assertEqual(
            [satir["durum"], satir["ozel_alanlar"]],
            ["yeni", [{"anahtar": "calisan_sayisi", "etiket": "Çalışan sayısı", "deger": "7"}]],
        )
        self.aktar("aday", birinci_dosyasi)
        self.assertEqual(self.ham_ozel("CRM Lead", "Deniz Aktaş"), {"calisan_sayisi": 7})
        # Öteki yön: "Çalışan sayısı" birinci projenin alanıdır. İkinci proje yalnız kendi alanını okur.
        self.kullanici = ikinci["ortak"]
        ikinci_dosyasi = ["Ad;Kurum;E-posta;SGK işyeri sayısı;Çalışan sayısı", "Ece Tan;Tan Bordro;ece@tan.test;3;sayı değil"]
        satir = self.onizle("aday", ikinci_dosyasi)["satirlar"][0]
        self.assertEqual(
            [satir["durum"], satir["ozel_alanlar"]],
            ["yeni", [{"anahtar": "sgk_isyeri_sayisi", "etiket": "SGK işyeri sayısı", "deger": "3"}]],
        )
        self.aktar("aday", ikinci_dosyasi)
        self.assertEqual(self.ham_ozel("CRM Lead", "Ece Tan"), {"sgk_isyeri_sayisi": 3})
        self.assertEqual(
            self.sonuclar("aday", ["Ad;Kurum;SGK işyeri sayısı", "Can Er;Er Bordro;sayı değil"]),
            [["hatali", "SGK işyeri sayısı alanını düzeltin."]],
        )
        # Önizleme yanıtı öteki projenin alan adını taşımaz.
        self.assertNotIn("Çalışan sayısı", json.dumps(self.onizle("aday", ikinci_dosyasi), ensure_ascii=False))


class TestAyniAdliOzelAlanlar(IceAktarimTesti):
    """Aynı ad başka kayıt türünde ya da başka projede başka bir alan olabilir. Sütun yalnız dosyanın kendi alanına okunur."""

    def test_baska_kayit_turunde_ayni_adli_alan_sutunu_karistirmaz(self):
        # "Kıdem" aday formunda metin, kişi formunda sayı alanıdır.
        self.ozel_alan(etiket="Kıdem", tur="metin")
        self.ozel_alan(etiket="Kıdem", tur="sayi", hedef="kisi")
        self.assertEqual(self.sonuclar("kisi", ["Ad;Kıdem", "Ece Tan;7,5", "Can Er;yedi yıl"]), [EKLENECEK_KISI, ["hatali", "Kıdem alanını düzeltin."]])
        self.assertEqual(self.sonuclar("aday", ["Ad;Kurum;E-posta;Kıdem", "Deniz Aktaş;Aktaş Züccaciye;deniz@aktas.test;yedi yıl"]), [EKLENECEK_ADAY])
        self.aktar("kisi", ["Ad;Kıdem", "Ece Tan;7,5"])
        self.aktar("aday", ["Ad;Kurum;E-posta;Kıdem", "Deniz Aktaş;Aktaş Züccaciye;deniz@aktas.test;yedi yıl"])
        self.assertEqual(self.degerler("kisi", "Ece Tan"), [["Kıdem", "7.5"]])
        self.assertEqual(self.degerler("aday", "Deniz Aktaş"), [["Kıdem", "yedi yıl"]])

    def test_baska_projede_ayni_adli_alan_sutunu_karistirmaz(self):
        ikinci = sinama.ikinci_proje_kur()
        # "Çalışan sayısı" birinci projede sayı alanıdır. İkinci proje aynı adla bir metin alanı açar.
        self.kullanici = ikinci["sahip"]
        durum, yanit, _ = self.istek("POST", "crm/ozel-alanlar", {"alanlar": {"etiket": "Çalışan sayısı", "tur": "metin"}})
        self.assertEqual(durum, 201, yanit)
        # Sabit ad sitede tektir. İkinci projenin alanı başka bir sabit ad alır.
        alanlar = self.istek("GET", "crm/ozel-alanlar")[1]["alanlar"]
        anahtar = next(a["anahtar"] for a in alanlar if a["etiket"] == "Çalışan sayısı")
        self.assertNotEqual(anahtar, "calisan_sayisi")
        self.kullanici = ikinci["ortak"]
        dosya = ["Ad;Kurum;E-posta;Çalışan sayısı", "Ece Tan;Tan Bordro;ece@tan.test;on kadar"]
        satir = self.onizle("aday", dosya)["satirlar"][0]
        self.assertEqual([satir["durum"], satir["ozel_alanlar"]], ["yeni", [{"anahtar": anahtar, "etiket": "Çalışan sayısı", "deger": "on kadar"}]])
        self.aktar("aday", dosya)
        self.assertEqual(self.ham_ozel("CRM Lead", "Ece Tan"), {anahtar: "on kadar"})
        # Birinci projede aynı metin geçersizdir: orada alan sayıdır.
        self.kullanici = ORTAK
        self.assertEqual(
            self.sonuclar("aday", ["Ad;Kurum;E-posta;Çalışan sayısı", "Deniz Aktaş;Aktaş Züccaciye;deniz@aktas.test;on kadar"]),
            [["hatali", "Çalışan sayısı alanını düzeltin."]],
        )


class TestKisiVeKurumOzelAlanlari(IceAktarimTesti):
    def test_kisi_dosyasinda_bes_alan_turunu_de_okur_ve_kayda_yazar(self):
        self.kisi_alanlarini_kur()
        dosya = [KISI_BASLIGI, "Ece Tan;Akın Mobilya;Ece Hanım;7,5;muhasebe;1990-04-23;hayır", "Can Er;;;;;;"]
        onizleme = self.onizle("kisi", dosya)
        self.assertEqual([[s["durum"], s["cumle"]] for s in onizleme["satirlar"]], [EKLENECEK_KISI, EKLENECEK_KISI])
        beklenen = [
            ["Lakap", "Ece Hanım"],
            ["Kıdem yılı", "7.5"],
            ["İlgi alanı", "Muhasebe"],
            ["Doğum günü", "23 Nisan 1990 Pazartesi"],
            ["Karar verici", "Hayır"],
        ]
        self.assertEqual([[a["etiket"], a["deger"]] for a in onizleme["satirlar"][0]["ozel_alanlar"]], beklenen)
        self.aktar("kisi", dosya)
        self.assertEqual(self.degerler("kisi", "Ece Tan"), beklenen)
        self.assertEqual(self.degerler("kisi", "Can Er"), [])

    def test_kisi_dosyasinda_gecersiz_deger_satiri_hatali_yapar(self):
        ornekler = (
            ("sayı yerine yazı", ";yedi;;;", "Kıdem yılı alanını düzeltin."),
            ("listede olmayan seçenek", ";;Lojistik;;", "İlgi alanı alanını düzeltin."),
            ("çok uzun metin", f"{'a' * 201};;;;", "Lakap alanını düzeltin."),
            ("gün-ay-yıl tarih", ";;;23/04/1990;", "Doğum günü alanını düzeltin."),
            ("evet ya da hayır değil", ";;;;x", "Karar verici alanını düzeltin."),
        )
        self.kisi_alanlarini_kur()
        for ad, hucreler, cumle in ornekler:
            self.assertEqual(self.sonuclar("kisi", [KISI_BASLIGI, f"Ece Tan;;{hucreler}"]), [["hatali", cumle]], ad)

    def test_kisi_dosyasinda_zorunlu_alan_kapali_alan_ve_baska_kayit_turunun_alani(self):
        self.ozel_alan(etiket="Lakap", tur="metin", hedef="kisi", zorunlu=True)
        self.assertEqual(self.sonuclar("kisi", ["Ad", "Ece Tan"]), [["hatali", "Lakap alanını doldurun."]])
        self.assertEqual(
            self.sonuclar("kisi", ["Ad;Lakap", "Ece Tan;", "Can Er;Can Bey"]),
            [["hatali", "Lakap alanını doldurun."], EKLENECEK_KISI],
        )
        # "Çalışan sayısı" aday formunun alanıdır. Kişi dosyasında sütun atlanır.
        self.assertEqual(self.sonuclar("kisi", ["Ad;Lakap;Çalışan sayısı", "Can Er;Can Bey;sayı değil"]), [EKLENECEK_KISI])
        self.alan_kapat("lakap")
        dosya = ["Ad;Lakap", "Ece Tan;Ece Hanım"]
        self.assertEqual(self.onizle("kisi", dosya)["satirlar"][0]["ozel_alanlar"], [])
        self.aktar("kisi", dosya)
        self.assertEqual(self.ham_ozel("Contact", "Ece Tan"), {})

    def test_kurum_dosyasinda_da_ozel_alani_okur_ve_gecersiz_degeri_reddeder(self):
        self.ozel_alan(etiket="Şube sayısı", tur="sayi", hedef="kurum")
        self.ozel_alan(etiket="Bayi", tur="evet-hayir", hedef="kurum")
        dosya = ["Ad;Sektör;Şehir;Şube sayısı;Bayi", "Tan Bordro;Hizmet;Ankara;4;evet", "Er Yapı;İnşaat;Konya;dört;hayır"]
        self.assertEqual(
            self.sonuclar("kurum", dosya), [["yeni", "Bu kurum eklenecek."], ["hatali", "Şube sayısı alanını düzeltin."]]
        )
        self.aktar("kurum", dosya)
        self.assertEqual(self.degerler("kurum", "Tan Bordro"), [["Şube sayısı", "4"], ["Bayi", "Evet"]])


class TestDisaAktarilanDosyaGeriIceAktarilir(IceAktarimTesti):
    ADAY_SUTUNLARI = ("Ad", "Kurum", "Telefon", "E-posta", "Çalışan sayısı", "İlgilendiği paket", "Bölge", "Sözleşme günü", "Bülten istiyor")

    def sutunlar(self, tablo: list[list[str]], adlar) -> list[list[str]]:
        """Seçilen sütunların değerleri, ada göre sıralı. Kod ve kayıt günü yeni kayıtta değişir."""
        sira = [tablo[0].index(ad) for ad in adlar]
        return sorted([[satir[i] if i < len(satir) else "" for i in sira] for satir in tablo[1:]])

    def csv_dosyasi(self, tur: str) -> tuple[str, list[list[str]]]:
        durum, govde, _ = self.istek("GET", "crm/disa-aktar", sorgu={"tur": tur})
        self.assertEqual(durum, 200)
        return govde.decode("utf-8"), self.csv_coz(govde)

    def adaylari_hazirla(self) -> None:
        """Ortağın iki adayına beş türde özel değer yazar."""
        self.aday_alanlarini_kur()
        frappe.set_user("Administrator")
        for kod, ek in (
            ("ADY-0002", {"bolge": "Marmara", "sozlesme_gunu": "2026-12-01", "bulten_istiyor": True}),
            ("ADY-0003", {"ilgilendigi_paket": "kurumsal", "bulten_istiyor": False}),
        ):
            ad = frappe.db.get_value("CRM Lead", {"sp_kod": kod}, "name")
            eski = json.loads(frappe.db.get_value("CRM Lead", ad, "sp_ozel") or "{}")
            frappe.db.set_value("CRM Lead", ad, "sp_ozel", json.dumps({**eski, **ek}, ensure_ascii=False), update_modified=False)

    def adaylari_sil(self) -> None:
        """Ortağın adaylarını siler. Böylece içe aktarılan satırlar benzer kayıt sayılmaz. Silme test bitince geri alınır."""
        frappe.set_user("Administrator")
        for ad in frappe.get_all("CRM Lead", filters={"lead_owner": ORTAK}, pluck="name"):
            frappe.delete_doc("CRM Lead", ad, force=True, ignore_permissions=True, delete_permanently=True)
        self.assertEqual(self.istek("GET", "crm/adaylar")[1]["adaylar"], [])

    def test_csv_dosyasi_ozel_alan_degerleri_ayni_kalir(self):
        self.adaylari_hazirla()
        dosya, once = self.csv_dosyasi("aday")
        self.adaylari_sil()
        durum, sonuc, _ = self.istek("POST", "crm/ice-aktar", {"csv": dosya, "kaynak": "fuar"})
        self.assertEqual([durum, sonuc["cumle"]], [201, "7 adayı eklediniz. 0 satır eklenmedi."])
        _, sonra = self.csv_dosyasi("aday")
        self.assertEqual(self.sutunlar(sonra, self.ADAY_SUTUNLARI), self.sutunlar(once, self.ADAY_SUTUNLARI))
        # Değerler gerçekten doludur: iki adayın beş türde değeri var.
        dolu = [[s[0], *s[4:]] for s in self.sutunlar(sonra, self.ADAY_SUTUNLARI) if any(s[4:])]
        self.assertEqual(
            dolu,
            [["Fatma Şahin", "30", "Kurumsal", "", "", "Hayır"], ["Mehmet Öztürk", "12", "Mağaza", "Marmara", "2026-12-01", "Evet"]],
        )

    def test_excel_dosyasi_ozel_alan_degerleri_ayni_kalir(self):
        self.adaylari_hazirla()
        _, once = self.csv_dosyasi("aday")
        sayfa, _ = self.excel("aday")
        # Ön yüz Excel dosyasını satır listesine çevirir. Her hücre metin olur.
        satirlar = [["" if h is None else str(h) for h in satir] for satir in self.satirlar(sayfa)]
        self.adaylari_sil()
        durum, sonuc, _ = self.istek("POST", "crm/ice-aktar", {"satirlar": satirlar, "kaynak": "fuar"})
        self.assertEqual([durum, sonuc["cumle"]], [201, "7 adayı eklediniz. 0 satır eklenmedi."])
        _, sonra = self.csv_dosyasi("aday")
        self.assertEqual(self.sutunlar(sonra, self.ADAY_SUTUNLARI), self.sutunlar(once, self.ADAY_SUTUNLARI))
        # Yeni Excel dosyası da aynı değerleri taşır.
        yeni = [["" if h is None else h if isinstance(h, str) else aktarim.hucre(h) for h in s] for s in self.satirlar(self.excel("aday")[0])]
        self.assertEqual(self.sutunlar(yeni, self.ADAY_SUTUNLARI), self.sutunlar(once, self.ADAY_SUTUNLARI))

    def test_kisi_dosyasi_csv_ile_disa_aktarilan_ozel_degerler_geri_gelir(self):
        self.ozel_alan(etiket="Kıdem yılı", tur="sayi", hedef="kisi")
        self.ozel_alan(etiket="Karar verici", tur="evet-hayir", hedef="kisi")
        frappe.set_user("Administrator")
        selin = frappe.db.get_value("Contact", {"sp_kod": "KSI-0001"}, "name")
        frappe.db.set_value("Contact", selin, "sp_ozel", json.dumps({"kidem_yili": 6, "karar_verici": True}), update_modified=False)
        sutunlar = ("Ad", "Unvan", "Kurum", "Telefon", "E-posta", "Kıdem yılı", "Karar verici")
        dosya, once = self.csv_dosyasi("kisi")
        frappe.set_user("Administrator")
        for kod in [s[0] for s in once[1:]]:
            ad = frappe.db.get_value("Contact", {"sp_kod": kod}, "name")
            frappe.delete_doc("Contact", ad, force=True, ignore_permissions=True, delete_permanently=True)
        durum, sonuc, _ = self.istek("POST", "crm/ice-aktar", {"liste": "kisi", "csv": dosya})
        self.assertEqual([durum, sonuc["cumle"]], [201, f"{len(once) - 1} kişiyi eklediniz. 0 satır eklenmedi."])
        _, sonra = self.csv_dosyasi("kisi")
        self.assertEqual(self.sutunlar(sonra, sutunlar), self.sutunlar(once, sutunlar))
        self.assertEqual(next(s for s in self.sutunlar(sonra, sutunlar) if s[0] == "Selin Akın")[5:], ["6", "Evet"])
