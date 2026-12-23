"""Bugün ve Dashboard sayfalarının cümle ve sayı tanımlarının saf testleri.

Kabul cümlesi: Bütün cümleleri backend yazar. Cümle tekilde, çoğulda, sıfırda ve boş günde doğrudur.
Dönem sınırları ay sonunu ve yıl sonunu doğru geçer.

Frappe ve veritabanı gerekmez. Beklenen cümleler frontend deposundaki sözleşme notundan ve örnek API'den alındı.
Kaynak: `src/baglanti/api/mock/bugun.ts` ve `src/baglanti/api/mock/dashboard.ts`.
"""

import unittest

from sales_partner_core.crm import bugun_cumleleri as c

BUGUN = "2026-11-18"


class TestGunVeSure(unittest.TestCase):
    def test_onceki_is_gunu_hafta_sonunu_atlar(self):
        # 18 Kasım 2026 Çarşamba günüdür. 16 Kasım 2026 Pazartesi günüdür.
        self.assertEqual(c.onceki_is_gunu("2026-11-18"), "2026-11-17")
        self.assertEqual(c.onceki_is_gunu("2026-11-16"), "2026-11-13")
        self.assertEqual(c.onceki_is_gunu("2026-11-15"), "2026-11-13")
        self.assertEqual(c.onceki_is_gunu("2026-11-14"), "2026-11-13")
        # Yıl sonu: 1 Ocak 2027 Cuma günüdür.
        self.assertEqual(c.onceki_is_gunu("2027-01-01"), "2026-12-31")
        self.assertEqual(c.onceki_is_gunu("2027-01-04"), "2027-01-01")

    def test_gun_farki_ay_ve_yil_sonunu_gecer(self):
        self.assertEqual(c.gun_farki("2026-11-16", "2026-11-18"), 2)
        self.assertEqual(c.gun_farki("2026-12-31", "2027-01-01"), 1)
        self.assertEqual(c.gun_farki("2026-11-18", "2026-11-18"), 0)

    def test_sure_metni_dakika_saat_ve_gun_yazar(self):
        self.assertEqual(c.sure_metni(0), "1 dakika")
        self.assertEqual(c.sure_metni(59), "1 dakika")
        self.assertEqual(c.sure_metni(45 * 60), "45 dakika")
        self.assertEqual(c.sure_metni(59 * 60 + 59), "59 dakika")
        self.assertEqual(c.sure_metni(60 * 60), "1 saat")
        self.assertEqual(c.sure_metni(3 * 3600 + 1800), "3 saat")
        self.assertEqual(c.sure_metni(24 * 3600 - 1), "23 saat")
        self.assertEqual(c.sure_metni(24 * 3600), "1 gün")
        self.assertEqual(c.sure_metni(2 * 24 * 3600 + 5), "2 gün")

    def test_ayrintili_sure_saat_ve_dakikayi_birlikte_yazar(self):
        self.assertEqual(c.ayrintili_sure(0), "0 dakika")
        self.assertEqual(c.ayrintili_sure(45), "45 dakika")
        self.assertEqual(c.ayrintili_sure(120), "2 saat")
        self.assertEqual(c.ayrintili_sure(147), "2 saat 27 dakika")

    def test_gun_sozu_bugunu_dunu_ve_eski_gunu_soyler(self):
        self.assertEqual(c.gun_sozu("2026-11-18", BUGUN), "Bugün")
        self.assertEqual(c.gun_sozu("2026-11-17", BUGUN), "Dün")
        self.assertEqual(c.gun_sozu("2026-11-13", BUGUN), "13 Kasım 2026 Cuma günü")

    def test_buyuk_harf_turkce_kurala_uyar(self):
        self.assertEqual(c.buyuk_harfle("yanıtınızı"), "Yanıtınızı")
        self.assertEqual(c.buyuk_harfle("işiniz"), "İşiniz")
        self.assertEqual(c.buyuk_harfle("ılık"), "Ilık")
        self.assertEqual(c.buyuk_harfle(""), "")


class TestBolumCumleleri(unittest.TestCase):
    def test_once_bolumu_sifirda_yoklugu_soyler(self):
        self.assertEqual(c.bolum_cumlesi("once", "ortak", 3, BUGUN), "Geciken 3 iş var.")
        self.assertEqual(c.bolum_cumlesi("once", "ortak", 1, BUGUN), "Geciken 1 iş var.")
        self.assertEqual(c.bolum_cumlesi("once", "sahip", 0, BUGUN), "Geciken iş yok.")

    def test_isler_bolumu_ortaga_sizin_isiniz_der_yonetime_demez(self):
        self.assertEqual(c.bolum_cumlesi("isler", "ortak", 7, BUGUN), "Bugün 7 işiniz var.")
        self.assertEqual(c.bolum_cumlesi("isler", "ag-lideri", 0, BUGUN), "Bugün için planlı işiniz yok.")
        self.assertEqual(c.bolum_cumlesi("isler", "sahip", 8, BUGUN), "Bugün 8 iş var.")
        self.assertEqual(c.bolum_cumlesi("isler", "operasyon", 0, BUGUN), "Bugün için planlı iş yok.")

    def test_bekleyenler_bolumu_role_gore_bekleneni_soyler(self):
        self.assertEqual(c.bolum_cumlesi("bekleyenler", "ortak", 2, BUGUN), "2 iş yanıtınızı bekliyor.")
        self.assertEqual(c.bolum_cumlesi("bekleyenler", "operasyon", 0, BUGUN), "Yanıtınızı bekleyen iş yok.")
        self.assertEqual(c.bolum_cumlesi("bekleyenler", "sahip", 6, BUGUN), "6 iş yanıtınızı ya da onayınızı bekliyor.")
        self.assertEqual(c.bolum_cumlesi("bekleyenler", "sahip", 0, BUGUN), "Yanıtınızı ya da onayınızı bekleyen iş yok.")
        self.assertEqual(c.bolum_cumlesi("bekleyenler", "muhasebe", 1, BUGUN), "1 iş onayınızı ya da ödemenizi bekliyor.")
        self.assertEqual(c.bolum_cumlesi("bekleyenler", "muhasebe", 0, BUGUN), "Onayınızı ya da ödemenizi bekleyen iş yok.")

    def test_yeniler_bolumu_onceki_is_gununu_soyler(self):
        self.assertEqual(c.bolum_cumlesi("yeniler", "ortak", 1, BUGUN), "Dünden beri 1 yeni kayıt geldi.")
        self.assertEqual(c.bolum_cumlesi("yeniler", "ortak", 0, BUGUN), "Dünden beri yeni kayıt gelmedi.")
        # Pazartesinin önceki iş günü cumadır. Cümle günü tam yazar.
        self.assertEqual(
            c.bolum_cumlesi("yeniler", "sahip", 2, "2026-11-16"), "13 Kasım 2026 Cuma gününden beri 2 yeni kayıt geldi."
        )
        self.assertEqual(
            c.bolum_cumlesi("yeniler", "sahip", 0, "2026-11-16"), "13 Kasım 2026 Cuma gününden beri yeni kayıt gelmedi."
        )

    def test_para_bolumu_role_gore_cumle_verir(self):
        self.assertEqual(c.bolum_cumlesi("para", "ortak", 2, BUGUN), "Kazancınız ve beklenen ödemeniz.")
        self.assertEqual(c.bolum_cumlesi("para", "ag-lideri", 0, BUGUN), "Kazancınız ve beklenen ödemeniz.")
        self.assertEqual(c.bolum_cumlesi("para", "muhasebe", 1, BUGUN), "Yapılacak ödemeler.")
        self.assertEqual(c.bolum_cumlesi("para", "sahip", 2, BUGUN), "Bu ayın tahsilatı ve ortaklara ödenecek tutar.")

    def test_fazlasi_cumlesi_yalniz_fazla_is_varsa_dolar(self):
        self.assertIsNone(c.fazlasi_cumlesi(7, 7, "iş"))
        self.assertIsNone(c.fazlasi_cumlesi(0, 7, "iş"))
        self.assertEqual(c.fazlasi_cumlesi(8, 7, "iş"), "8 işin ilk 7 tanesi görünüyor.")
        self.assertEqual(c.fazlasi_cumlesi(8, 5, "karar"), "8 kararın ilk 5 tanesi görünüyor.")

    def test_rolun_bolumleri_sozlesmedeki_siradadir(self):
        self.assertEqual(c.BOLUMLER["sahip"], ("once", "isler", "bekleyenler", "yeniler", "para"))
        self.assertEqual(c.BOLUMLER["muhasebe"], ("once", "bekleyenler", "para"))
        self.assertEqual(c.BOLUMLER["operasyon"], ("once", "isler", "bekleyenler", "yeniler"))
        self.assertEqual(c.BOLUMLER["ag-lideri"], c.BOLUMLER["ortak"])


class TestGununOzeti(unittest.TestCase):
    def test_ortak_gorusmesini_ve_isini_sayar(self):
        self.assertEqual(
            c.gunun_ozeti("ortak", gorusme=2, diger=5, geciken=3, bekleyen=2),
            "Bugün 2 görüşmeniz ve 5 işiniz var. Geciken 3 iş ve sizi bekleyen 2 iş var.",
        )

    def test_yonetim_ekibinin_isini_soyler(self):
        self.assertEqual(
            c.gunun_ozeti("sahip", gorusme=1, diger=7, geciken=5, bekleyen=6),
            "Bugün 1 görüşmeniz ve ekibinizin 7 işi var. Geciken 5 iş ve sizi bekleyen 6 iş var.",
        )

    def test_sifir_olan_parca_cumleye_yazilmaz(self):
        self.assertEqual(c.gunun_ozeti("ortak", gorusme=0, diger=5, geciken=0, bekleyen=0), "Bugün 5 işiniz var.")
        self.assertEqual(c.gunun_ozeti("ortak", gorusme=1, diger=0, geciken=0, bekleyen=2), "Bugün 1 görüşmeniz var. Sizi bekleyen 2 iş var.")
        self.assertEqual(c.gunun_ozeti("operasyon", gorusme=0, diger=3, geciken=1, bekleyen=0), "Bugün ekibinizin 3 işi var. Geciken 1 iş var.")

    def test_gorusme_ve_is_yoksa_planli_is_olmadigini_soyler(self):
        self.assertEqual(
            c.gunun_ozeti("ortak", gorusme=0, diger=0, geciken=2, bekleyen=0), "Bugün için planlı işiniz yok. Geciken 2 iş var."
        )

    def test_muhasebenin_bugunun_isleri_bolumu_yoktur(self):
        self.assertEqual(c.gunun_ozeti("muhasebe", gorusme=0, diger=0, geciken=1, bekleyen=0), "Geciken 1 iş var.")
        self.assertEqual(c.gunun_ozeti("muhasebe", gorusme=0, diger=0, geciken=1, bekleyen=2), "Geciken 1 iş ve sizi bekleyen 2 iş var.")

    def test_bos_gun_cumleleri_sabittir(self):
        self.assertEqual(c.BOS_GUN_BASLIGI, "Bugün bekleyen işiniz yok.")
        self.assertEqual(c.BOS_GUN_CUMLESI, "Geciken iş, bugünün işi ve yanıt bekleyen iş yok.")
        self.assertEqual(
            c.siradaki_cumle("2026-12-10", "firsat", "Marmara Bordro paket alımı"),
            "Sıradaki iş 10 Aralık 2026 Perşembe günü. “Marmara Bordro paket alımı” fırsatının kapanış günü.",
        )
        self.assertEqual(
            c.siradaki_cumle("2026-11-19", "gorev", "Adayı arayın."), "Sıradaki iş 19 Kasım 2026 Perşembe günü. “Adayı arayın.” görevinin günü."
        )


class TestSatirCumleleri(unittest.TestCase):
    def test_geciken_islerin_cumleleri(self):
        self.assertEqual(c.gorev_durumu(2), "2 gün gecikti.")
        self.assertEqual(c.gorev_durumu(1), "1 gün gecikti.")
        self.assertEqual(c.gorev_durumu(0), "Günü bugün.")
        self.assertEqual(c.talep_suresi_doldu(3600), "Çözüm süresi 1 saat önce doldu.")
        self.assertEqual(c.firsat_gecikti(3), "Beklenen kapanış günü 3 gün önceydi.")
        self.assertEqual(c.odeme_gunu_cumlesi("2026-11-16", BUGUN), "Ödeme günü 2 gün önceydi.")
        self.assertEqual(c.odeme_gunu_cumlesi("2026-11-30", BUGUN), "Ödeme günü 30 Kasım 2026 Pazartesi.")
        self.assertEqual(c.odeme_gunu_cumlesi("2026-11-18", BUGUN), "Ödeme günü 18 Kasım 2026 Çarşamba.")

    def test_karar_cumlesi_gecikmeyi_son_gunu_ya_da_beklemeyi_soyler(self):
        self.assertEqual(c.karar_durumu("politika", "2026-11-05", True, BUGUN), "Son gün 13 gün önceydi.")
        self.assertEqual(c.karar_durumu("odeme_talebi", "2026-12-31", False, BUGUN), "Son gün 31 Aralık 2026 Perşembe.")
        self.assertEqual(c.karar_durumu("kural_seti", None, False, BUGUN), "Onayınızı bekliyor.")
        self.assertEqual(c.karar_durumu("ay_kapanisi", None, False, BUGUN), "Kapanış bekliyor.")

    def test_bekleyen_ve_yeni_kayit_cumleleri(self):
        self.assertEqual(c.talep_yanit_bekliyor(30 * 60), "Yanıt bekliyor. Talep 30 dakika önce açıldı.")
        self.assertEqual(c.talep_yanit_bekliyor(26 * 3600), "Yanıt bekliyor. Talep 1 gün önce açıldı.")
        self.assertEqual(c.odeme_bildirimi_cumlesi(4500, "2026-11-18"), "4.500,00 ₺ ödeme 18 Kasım 2026 Çarşamba günü yapıldı.")
        self.assertEqual(c.yeni_kayit_cumlesi("2026-11-17", BUGUN, "geldi"), "Dün geldi.")
        self.assertEqual(c.yeni_kayit_cumlesi("2026-11-18", BUGUN, "açıldı"), "Bugün açıldı.")
        self.assertEqual(c.yeni_kayit_cumlesi("2026-11-13", "2026-11-16", "size atandı"), "13 Kasım 2026 Cuma günü size atandı.")
        self.assertEqual(c.sorumlu_cumlesi("Seda Özdemir"), "Sorumlusu Seda Özdemir.")

    def test_para_cumleleri(self):
        self.assertEqual(
            c.bekleyen_odeme_cumlesi(72826.7, "2026-11-30"), "72.826,70 ₺ ödeme 30 Kasım 2026 Pazartesi günü bekleniyor."
        )
        self.assertEqual(
            c.yapilacak_odeme_cumlesi(28, 862976.37, "2026-11-30"),
            "28 ortağa toplam 862.976,37 ₺ ödenecek. Ödeme günü 30 Kasım 2026 Pazartesi.",
        )
        self.assertEqual(c.tahsilat_cumlesi("Bu ay", 3795814.68), "Bu ay müşterilerden 3.795.814,68 ₺ tahsil edildi.")
        self.assertEqual(c.odenecek_cumlesi("2026-11", 529270.9), "Kasım 2026 için ortaklara 529.270,90 ₺ ödenecek.")

    def test_kazanc_cumlesi_odeme_bicimine_gore_degisir(self):
        nakit = {"odeme_bicimi": "nakit", "bu_ay_hakedis": 55171.75, "ucretsiz_kullanim": None}
        self.assertEqual(c.kazanc_cumlesi(nakit), ("Bu ay 55.171,75 ₺ kazandınız.", 55171.75))
        bordro = {"odeme_bicimi": "bordro", "bu_ay_hakedis": 12000, "ucretsiz_kullanim": None}
        self.assertEqual(c.kazanc_cumlesi(bordro), ("Bu ay 12.000,00 ₺ prim kazandınız.", 12000))
        # Mevcut müşteri tutar görmez.
        bir = {"odeme_bicimi": "ucretsiz_kullanim", "bu_ay_hakedis": 0, "ucretsiz_kullanim": {"bu_ay_ucretsiz_ay": 1}}
        self.assertEqual(c.kazanc_cumlesi(bir), ("Bu ay 1 ücretsiz ay kazandınız.", None))
        sifir = {"odeme_bicimi": "ucretsiz_kullanim", "bu_ay_hakedis": 0, "ucretsiz_kullanim": {"bu_ay_ucretsiz_ay": 0}}
        self.assertEqual(c.kazanc_cumlesi(sifir), ("Bu ay ücretsiz ay kazanmadınız.", None))
        self.assertEqual(c.kazanc_degeri(sifir), "0 ücretsiz ay")
        self.assertEqual(c.kazanc_degeri(nakit), "55.171,75 ₺")


class TestDonem(unittest.TestCase):
    def test_bilinmeyen_donem_bos_doner(self):
        self.assertIsNone(c.donem_bilgisi("bu-yil", BUGUN))
        self.assertIsNone(c.donem_bilgisi("", BUGUN))
        self.assertEqual(c.donem_bilgisi(None, BUGUN)["kod"], "bu-ay")
        self.assertEqual([d["kod"] for d in c.DONEMLER], ["bu-hafta", "bu-ay", "bu-ceyrek"])
        self.assertEqual(c.DONEM_GECERSIZ, "Dönem bu-hafta, bu-ay ya da bu-ceyrek olmalı.")

    def test_bu_hafta_pazartesiden_bugune_surer(self):
        d = c.donem_bilgisi("bu-hafta", BUGUN)
        self.assertEqual([d["ad"], d["bas"], d["bit"]], ["Bu hafta", "2026-11-16", "2026-11-18"])
        self.assertEqual([d["onceki_bas"], d["onceki_bit"], d["onceki_ad"]], ["2026-11-09", "2026-11-11", "Geçen haftanın ilk 3 günü"])
        self.assertEqual(c.aralik_cumlesi(d), "16 Kasım 2026 Pazartesi ile 18 Kasım 2026 Çarşamba arası.")

    def test_bu_ay_ve_bu_ceyrek_ornek_gunde(self):
        ay = c.donem_bilgisi("bu-ay", BUGUN)
        self.assertEqual([ay["bas"], ay["bit"], ay["onceki_bas"], ay["onceki_bit"]], ["2026-11-01", "2026-11-18", "2026-10-01", "2026-10-18"])
        self.assertEqual(ay["onceki_ad"], "Geçen ayın ilk 18 günü")
        self.assertEqual(c.aralik_cumlesi(ay), "1 Kasım 2026 Pazar ile 18 Kasım 2026 Çarşamba arası.")
        self.assertEqual(c.karsilastirma_cumlesi(ay), "Rakamlar şu dönemle karşılaştırılır: Geçen ayın ilk 18 günü.")
        ceyrek = c.donem_bilgisi("bu-ceyrek", BUGUN)
        self.assertEqual([ceyrek["bas"], ceyrek["onceki_bas"], ceyrek["onceki_bit"]], ["2026-10-01", "2026-07-01", "2026-08-18"])
        self.assertEqual(ceyrek["onceki_ad"], "Geçen çeyreğin ilk 49 günü")

    def test_onceki_donem_kendi_sinirini_asmaz(self):
        # 31 Mart: önceki ay şubattır ve 28 çeker. 29., 30. ve 31. gün sayılmaz.
        d = c.donem_bilgisi("bu-ay", "2027-03-31")
        self.assertEqual([d["onceki_bas"], d["onceki_bit"], d["onceki_ad"]], ["2027-02-01", "2027-02-28", "Geçen ayın ilk 31 günü"])

    def test_donem_yil_sonunu_gecer(self):
        # 1 Ocak 2027 Cuma günüdür. Hafta 28 Aralık 2026 Pazartesi günü başlar.
        hafta = c.donem_bilgisi("bu-hafta", "2027-01-01")
        self.assertEqual([hafta["bas"], hafta["bit"], hafta["onceki_bas"], hafta["onceki_bit"]], ["2026-12-28", "2027-01-01", "2026-12-21", "2026-12-25"])
        self.assertEqual(c.aralik_cumlesi(hafta), "28 Aralık 2026 Pazartesi ile 1 Ocak 2027 Cuma arası.")
        ay = c.donem_bilgisi("bu-ay", "2027-01-05")
        self.assertEqual([ay["bas"], ay["onceki_bas"], ay["onceki_bit"]], ["2027-01-01", "2026-12-01", "2026-12-05"])
        ceyrek = c.donem_bilgisi("bu-ceyrek", "2027-01-05")
        self.assertEqual([ceyrek["bas"], ceyrek["onceki_bas"], ceyrek["onceki_bit"]], ["2027-01-01", "2026-10-01", "2026-10-05"])
        # Pazartesi günü hafta tek gündür.
        pazartesi = c.donem_bilgisi("bu-hafta", "2026-11-16")
        self.assertEqual([pazartesi["bas"], pazartesi["onceki_bit"], pazartesi["onceki_ad"]], ["2026-11-16", "2026-11-09", "Geçen haftanın ilk 1 günü"])

    def test_zaman_parcalari_donemi_boler(self):
        hafta = c.zaman_parcalari(c.donem_bilgisi("bu-hafta", BUGUN))
        self.assertEqual([p["ad"] for p in hafta], ["16 Kasım", "17 Kasım", "18 Kasım"])
        self.assertEqual([hafta[0]["bas"], hafta[0]["bit"]], ["2026-11-16", "2026-11-16"])
        ay = c.zaman_parcalari(c.donem_bilgisi("bu-ay", BUGUN))
        self.assertEqual([p["ad"] for p in ay], ["1–7 Kasım", "8–14 Kasım", "15–18 Kasım"])
        self.assertEqual([[p["bas"], p["bit"]] for p in ay], [["2026-11-01", "2026-11-07"], ["2026-11-08", "2026-11-14"], ["2026-11-15", "2026-11-18"]])
        ceyrek = c.zaman_parcalari(c.donem_bilgisi("bu-ceyrek", BUGUN))
        self.assertEqual([p["ad"] for p in ceyrek], ["Ekim 2026", "Kasım 2026"])
        self.assertEqual([ceyrek[1]["bas"], ceyrek[1]["bit"]], ["2026-11-01", "2026-11-18"])
        # Yıl sonunu geçen hafta: gün adları iki ayı da taşır.
        yil_sonu = c.zaman_parcalari(c.donem_bilgisi("bu-hafta", "2027-01-01"))
        self.assertEqual([p["ad"] for p in yil_sonu], ["28 Aralık", "29 Aralık", "30 Aralık", "31 Aralık", "1 Ocak"])


class TestDashboardCumleleri(unittest.TestCase):
    def test_donem_ozeti_sifir_sayiyi_yazmaz(self):
        self.assertEqual(c.donem_cumlesi("Bu ay", 9, 2), "Bu ay 9 yeni aday geldi ve 2 fırsat kazanıldı.")
        self.assertEqual(c.donem_cumlesi("Bu ay", 0, 0), "Bu ay yeni aday gelmedi ve fırsat kazanılmadı.")
        self.assertEqual(c.donem_cumlesi("Bu hafta", 1, 0), "Bu hafta 1 yeni aday geldi ve fırsat kazanılmadı.")
        self.assertEqual(c.donem_cumlesi("Bu çeyrek", 0, 3), "Bu çeyrek yeni aday gelmedi ve 3 fırsat kazanıldı.")

    def test_rakam_cumleleri_dolu_ve_bos(self):
        self.assertEqual(c.yeni_aday_cumlesi("Bu ay", 9), "Bu ay 9 yeni aday geldi.")
        self.assertEqual(c.yeni_aday_cumlesi("Bu ay", 0), "Bu ay yeni aday gelmedi.")
        self.assertEqual(c.donusum_cumlesi("Bu ay", 3, 2), "Bu ay kapanan 3 fırsatın 2 tanesi kazanıldı.")
        self.assertEqual(c.donusum_cumlesi("Bu ay", 0, 0), "Bu ay kapanan fırsat yok.")
        self.assertEqual(c.acik_hat_cumlesi(7, 624500), "7 açık fırsatın toplam değeri 624.500,00 ₺.")
        self.assertEqual(c.acik_hat_cumlesi(0, 0), "Açık fırsat yok.")
        self.assertEqual(c.kazanilan_cumlesi("Bu ay", 2), "Bu ay 2 fırsat kazanıldı.")
        self.assertEqual(c.kazanilan_cumlesi("Bu ay", 0), "Bu ay kazanılan fırsat yok.")
        self.assertEqual(c.teklif_cumlesi("Bu ay", 1, 0), "Bu ay 1 teklif gönderildi. Kabul edilen teklif yok.")
        self.assertEqual(c.teklif_cumlesi("Bu ay", 3, 2), "Bu ay 3 teklif gönderildi. 2 teklif kabul edildi.")
        self.assertEqual(c.teklif_cumlesi("Bu ay", 0, 0), "Bu ay gönderilen teklif yok.")
        self.assertEqual(c.acik_talep_cumlesi(8, 7), "8 açık talebin 7 tanesi süresinde. Süreye uyum %88.")
        self.assertEqual(c.acik_talep_cumlesi(0, 0), "Açık destek talebi yok.")
        self.assertEqual(
            c.ilk_yanit_cumlesi("Bu ay", 147), "Bu ay açılan taleplere ortalama 2 saat 27 dakika içinde ilk yanıt verildi."
        )
        self.assertEqual(c.ilk_yanit_cumlesi("Bu ay", None), "Bu ay yanıtlanan destek talebi yok.")
        self.assertEqual(c.bekleyen_talep_cumlesi(28), "28 ödeme talebi ödenmeyi bekliyor.")
        self.assertEqual(c.bekleyen_talep_cumlesi(0), "Ödenmeyi bekleyen talep yok.")

    def test_oran_tam_sayiya_yuvarlanir(self):
        self.assertEqual(c.yuzde(2, 3), 67)
        self.assertEqual(c.yuzde(7, 8), 88)
        self.assertEqual(c.yuzde(1, 2), 50)
        self.assertIsNone(c.yuzde(0, 0))

    def test_degisim_yonu_tonu_ve_metni(self):
        cumle = "Geçen ayın ilk 18 gününde 1 aday gelmişti."
        self.assertEqual(c.degisim(9, 1, "adet", "artti", cumle), {"yon": "artti", "ton": "iyi", "metin": "8 fazla", "cumle": cumle})
        self.assertEqual(c.degisim(1, 2, "adet", "artti", "x")["metin"], "1 az")
        self.assertEqual(c.degisim(1, 2, "adet", "artti", "x")["ton"], "kotu")
        self.assertEqual(c.degisim(3, 3, "adet", "artti", "x"), {"yon": "ayni", "ton": "notr", "metin": "Değişmedi", "cumle": "x"})
        self.assertEqual(c.degisim(None, 3, "puan", "artti", "x"), {"yon": "yok", "ton": "notr", "metin": "Karşılaştırma yok", "cumle": "x"})
        self.assertEqual(c.degisim(3, None, "sure", "azaldi", "x")["yon"], "yok")
        self.assertEqual(c.degisim(67, 55, "puan", "artti", "x")["metin"], "12 puan arttı")
        self.assertEqual(c.degisim(50, 55, "puan", "artti", "x")["metin"], "5 puan azaldı")
        # İlk yanıt süresinin azalması iyidir.
        kisaldi = c.degisim(100, 145, "sure", "azaldi", "x")
        self.assertEqual([kisaldi["yon"], kisaldi["ton"], kisaldi["metin"]], ["azaldi", "iyi", "45 dakika kısaldı"])
        uzadi = c.degisim(150, 120, "sure", "azaldi", "x")
        self.assertEqual([uzadi["yon"], uzadi["ton"], uzadi["metin"]], ["artti", "kotu", "30 dakika uzadı"])
        self.assertEqual(c.degisim(102, 100, "tutar", "artti", "x")["metin"], "%2 arttı")
        self.assertEqual(c.degisim(34, 100, "tutar", "artti", "x")["metin"], "%66 azaldı")
        self.assertEqual(c.degisim(34, 0, "tutar", "artti", "x")["metin"], "Önceki dönemde yoktu")

    def test_onceki_donem_cumleleri(self):
        ad = "Geçen ayın ilk 18 günü"
        self.assertEqual(c.onceki_aday_cumlesi(ad, 1), "Geçen ayın ilk 18 gününde 1 aday gelmişti.")
        self.assertEqual(c.onceki_aday_cumlesi(ad, 0), "Geçen ayın ilk 18 gününde aday gelmemişti.")
        self.assertEqual(c.onceki_oran_cumlesi(ad, 55), "Geçen ayın ilk 18 gününde oran %55 idi.")
        self.assertEqual(c.onceki_oran_cumlesi(ad, None), "Geçen ayın ilk 18 gününde kapanan fırsat yoktu.")
        self.assertEqual(c.onceki_kazanilan_cumlesi(ad, 2, 42750.5), "Geçen ayın ilk 18 gününde 42.750,50 ₺ satış kazanılmıştı.")
        self.assertEqual(c.onceki_kazanilan_cumlesi(ad, 0, 0), "Geçen ayın ilk 18 gününde kazanılan fırsat yoktu.")
        self.assertEqual(c.onceki_teklif_cumlesi(ad, 2), "Geçen ayın ilk 18 gününde 2 teklif gönderilmişti.")
        self.assertEqual(c.onceki_teklif_cumlesi(ad, 0), "Geçen ayın ilk 18 gününde teklif gönderilmemişti.")
        self.assertEqual(c.onceki_yanit_cumlesi(ad, 150), "Geçen ayın ilk 18 gününde ortalama 2 saat 30 dakika idi.")
        self.assertEqual(c.onceki_yanit_cumlesi(ad, None), "Geçen ayın ilk 18 gününde yanıtlanan talep yoktu.")
        self.assertEqual(c.onceki_tahsilat_cumlesi(ad, 100), "Geçen ayın ilk 18 gününde 100,00 ₺ tahsil edilmişti.")

    def test_grafik_cumleleri(self):
        self.assertEqual(
            c.huni_ozeti(7, 624500, "Görüşme"), "7 açık fırsatın toplam değeri 624.500,00 ₺. En çok fırsat Görüşme aşamasında."
        )
        self.assertEqual(c.temsilci_ozeti("Bu ay", "Sibel Şahin", 24000), "Bu ay en çok satışı Sibel Şahin yaptı. Tutar 24.000,00 ₺.")
        self.assertEqual(c.talep_ozeti("Bu ay", 10, 8), "Bu ay 10 destek talebi açıldı. 8 talep hâlâ sürüyor.")
        self.assertEqual(c.kayip_ozeti("Bu ay", 1, "Fiyat yüksek geldi"), "Bu ay 1 fırsat kaybedildi. En sık neden “Fiyat yüksek geldi”.")
        self.assertEqual(c.dagilim_ozeti("Çözüm ortağı"), "Ödenecek tutarın en büyük payı Çözüm ortağı türünde.")

    def test_hakedis_cumleleri(self):
        self.assertEqual(c.kararlar_cumlesi(4), "Onayınızı bekleyen 4 karar var.")
        self.assertEqual(c.kararlar_cumlesi(1), "Onayınızı bekleyen 1 karar var.")
        self.assertEqual(c.kararlar_cumlesi(0), "Onayınızı bekleyen karar yok.")
        self.assertEqual(c.kapanis_durumu("acik", "2026-11"), ("Açık", "Kasım 2026 ayı açık. Ay bitince kapanışı başlatın."))
        self.assertEqual(c.kapanis_durumu("on_kapanis", "2026-11"), ("Ön kapanış", "Kasım 2026 ayı ön kapanışta. Farkları inceleyin."))
        self.assertEqual(c.kapanis_durumu("onayli", "2026-11"), ("Onaylı", "Kasım 2026 ayı onaylandı. Ödeme taleplerini açın."))
        self.assertEqual(
            c.kapanis_durumu("odeme_talebi_acildi", "2026-11"), ("Ödeme talebi açıldı", "Kasım 2026 ayı kapandı. Ödeme talepleri açıldı.")
        )
        nakit = {"odeme_bicimi": "nakit", "bu_ay_hakedis": 55171.75, "ucretsiz_kullanim": None, "odeme_tarihi": "2026-12-31"}
        self.assertEqual(c.ortak_hakedis_cumlesi(nakit), "Bu ay 55.171,75 ₺ kazandınız. Ödeme günü 31 Aralık 2026 Perşembe.")
        musteri = {
            "odeme_bicimi": "ucretsiz_kullanim", "bu_ay_hakedis": 0, "odeme_tarihi": "2026-12-31",
            "ucretsiz_kullanim": {"bu_ay_ucretsiz_ay": 0, "toplam_ucretsiz_ay": 2},
        }  # fmt: skip
        self.assertEqual(c.ortak_hakedis_cumlesi(musteri), "Bu ay ücretsiz ay kazanmadınız. Toplam 2 ücretsiz ayınız var.")
        self.assertEqual(c.musteri_odemesi_cumlesi(308961.66), "Müşterileriniz bu ay 308.961,66 ₺ ödedi.")


if __name__ == "__main__":
    unittest.main()
