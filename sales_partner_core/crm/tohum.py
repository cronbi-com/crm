"""Örnek CRM verisi. Ön yüzün örnek API'sindeki kayıtların aynısını yerel siteye yükler.

Çalıştırma: `bench --site <site> execute sales_partner_core.crm.tohum.calistir`
Kaynak: sales-partner-web deposundaki `src/baglanti/api/mock/crmVeri.ts` dosyası.
Bütün kişi, kurum, telefon ve e-posta uydurmadır.

İşlev yeniden çalışınca zarar vermez. Kodu var olan kaydı yeniden eklemez.
İşlev işlemi kesinleştirmez. `bench execute` komutu iş bitince kendisi kesinleştirir.

Günler 18 Kasım 2026 Çarşamba gününe göre seçildi. Örnek veriyi doğru görmek için
siteye `sp_bugun` ayarını yazın: `bench --site <site> set-config sp_bugun 2026-11-18`.
Yüklemeden sonra CRM yanıtları `X-Ornek-Veri: 1` başlığını taşır.
"""

import json
import os

import frappe
from frappe.model.naming import NamingSeries
from frappe.utils.password import update_password

from sales_partner_core import ornek_veri as v
from sales_partner_core import tohum as genel_tohum
from sales_partner_core.crm import destek, kurulum
from sales_partner_core.crm.sabitler import HELPDESK_DURUMLARI, HELPDESK_ONCELIKLERI, TABLOLAR, VARSAYILAN_ESLEME
from sales_partner_core.crm.yollar import ORNEK_VERI_AYARI

# Örnek veride adayların ve fırsatların sahibi olan ortaklar.
A = "istoc-cozum-05"
B = "istoc-cozum-03"
C = "istoc-cozum-01"
# Örnek API'de ağ lideri oturumu B ortağıdır.
ORTAK_ROLLERI = {A: "ortak", B: "ag-lideri", C: "ortak"}
YONETIM = ("murat@ornek.test", "muhasebe@ornek.test", "operasyon@ornek.test")

# Örnek sayılar bu olasılıklarla yazıldı: görüşme %20, teklif %50, pazarlık %80.
ASAMA_OLASILIKLARI = {"gorusme": 20, "teklif": 50, "pazarlik": 80, "kazanildi": 100, "kaybedildi": 0}

# Şirketin aday formuna eklediği alanlar. Gerçek kurulumda bu alanları işletme sahibi ekler.
# (sabit ad, etiket, tür, seçenekler)
OZEL_ALANLAR = [
    ("calisan_sayisi", "Çalışan sayısı", "sayi", []),
    (
        "ilgilendigi_paket",
        "İlgilendiği paket",
        "secim",
        [{"kod": "baslangic", "ad": "Başlangıç"}, {"kod": "magaza", "ad": "Mağaza"}, {"kod": "kurumsal", "ad": "Kurumsal"}],
    ),
]
# Hesabı kapalı örnek ortak. Kullanıcılar ekranı kapalı hesabı bu kayıtla gösterir.
KAPALI_ORTAK = "istoc-cozum-02"
# Örnek API'deki kullanıcı kodları: (kullanıcı ya da ortak kodu, kod).
KULLANICI_KODLARI = [
    ("murat@ornek.test", "KLN-0001"),
    ("muhasebe@ornek.test", "KLN-0002"),
    ("operasyon@ornek.test", "KLN-0003"),
    ("istoc-cozum-01", "KLN-0004"),
    ("istoc-cozum-02", "KLN-0005"),
    ("istoc-cozum-03", "KLN-0006"),
    ("istoc-cozum-05", "KLN-0007"),
]
# Örnek bildirim: (kod, alıcı ortak, tür, cümle, kayıt türü, kayıt kodu, gün, okundu).
BILDIRIMLER = [
    ("BLD-0001", A, "atama", "Kerem Polat “Gül Aydın” adlı adayı size atadı.", "aday", "ADY-0005", "2026-11-17", 1),
]
# Yönetim ekibinin geçmiş işlemleri. Ortakların geçmiş işlemleri kayıt geçmişinden türetilir.
# (zaman, kullanıcı, eylem, cümlenin kişiden sonraki kısmı, kayıt kodu, kayıt adı)
PERSONEL_DENETIMI = [
    ("2026-11-03 09:15:00", "murat@ornek.test", "ayar", "e-posta ayarlarını değiştirdi.", None, None),
    (
        "2026-11-17 16:40:00",
        "operasyon@ornek.test",
        "kayit-degisikligi",
        "“Gül Aydın” adlı adayı Seda Özdemir adlı sorumluya atadı.",
        "ADY-0005",
        "Gül Aydın",
    ),
]
# Örnek dosyalar: (kod, kayıt türü, kayıt kodu, ad, içerik türü, içerik, ekleyen ortak, gün).
EKLER = [
    (
        "EKL-0001",
        "firsat",
        "FRS-0001",
        "Kesif-notlari.txt",
        "text/plain",
        "Örnek dosya. Keşif notları burada durur.\n",
        A,
        "2026-11-10",
    ),
    ("EKL-0002", "kurum", "KRM-0005", "Urun-listesi.csv", "text/csv", "Ürün;Adet\r\nKoli;40\r\n", B, "2026-11-12"),
]
# Abonelik planı. Ödeme elle alınır: havale ya da EFT. Kart bilgisi tutulmaz.
ABONELIK = {
    "plan_adi": "Ekip",
    "kullanici_siniri": 10,
    "donem": "aylik",
    "donem_tutari": 4500,
    "durum": "etkin",
    "bitis_tarihi": "2026-11-30",
}
# (kod, ödeme günü, tutar, dekont, durum, bildiren, kararı veren, karar günü)
ODEME_BILDIRIMLERI = [
    ("ODM-0001", "2026-10-28", 4500, "2026-10-0042", "onaylandi", "murat@ornek.test", "muhasebe@ornek.test", "2026-10-29"),
]

# (no, ad, kurum, kaynak, durum, sahip, kayıt günü, son görüşme günü, telefon var mı)
ADAYLAR = [
    (1, "Ayşe Korkmaz", "Korkmaz Züccaciye", "web-formu", "yeni", A, "2026-11-16", None, True),
    (2, "Mehmet Öztürk", "Öztürk Hırdavat", "tavsiye", "gorusuluyor", A, "2026-11-05", "2026-11-12", True),
    (3, "Fatma Şahin", "Şahin Ev Tekstili", "fuar", "uygun", A, "2026-10-28", "2026-11-14", True),
    (4, "Emre Çelik", "Çelik Otomotiv", "telefon", "gorusuluyor", A, "2026-11-02", "2026-11-09", True),
    (5, "Gül Aydın", "Aydın Oyuncak", "web-formu", "yeni", A, "2026-11-17", None, True),
    (6, "Can Polat", "Polat Elektrik", "tavsiye", "kayip", A, "2026-10-10", "2026-10-24", True),
    (7, "Nur Güneş", "Güneş Bahçe", "fuar", "gorusuluyor", A, "2026-11-08", "2026-11-15", False),
    (8, "Ozan Tekin", "Tekin Matbaa", "web-formu", "yeni", B, "2026-11-15", None, True),
    (9, "İpek Arslan", "Arslan Çanta", "tavsiye", "gorusuluyor", B, "2026-11-04", "2026-11-11", True),
    (10, "Kaan Yavuz", "Yavuz Boya", "telefon", "uygun", B, "2026-10-30", "2026-11-13", True),
    (11, "Seda Kılıç", "Kılıç Cam", "fuar", "yeni", C, "2026-11-14", None, True),
    (12, "Barış Erdem", "Erdem Plastik", "web-formu", "gorusuluyor", C, "2026-11-06", "2026-11-10", True),
]
ADAY_IHTIYACLARI = {
    2: "Mağazası için stok takibi istiyor.",
    3: "İki mağazasını tek yerden yönetmek istiyor.",
    4: "Servis randevularını takip etmek istiyor.",
}
ADAY_OZEL_DEGERLERI = {
    2: {"calisan_sayisi": 12, "ilgilendigi_paket": "magaza"},
    3: {"calisan_sayisi": 30},
}

# (kod, ad, sektör, şehir, sahip). KRM-0009 mükerrer örneğidir: aynı kurum iki adla kaydedilmiş.
KURUMLAR = [
    ("KRM-0001", "Akın Mobilya", "Mobilya", "Bursa", A),
    ("KRM-0002", "Demirtaş Lojistik", "Lojistik", "İstanbul", A),
    ("KRM-0003", "Yıldız Tekstil", "Tekstil", "Denizli", A),
    ("KRM-0004", "Poyraz Gıda", "Gıda", "İzmir", A),
    ("KRM-0005", "Ege Ambalaj", "Ambalaj", "Manisa", B),
    ("KRM-0006", "Kardelen Kırtasiye", "Kırtasiye", "Ankara", B),
    ("KRM-0007", "Bozkurt Yapı", "İnşaat", "Konya", C),
    ("KRM-0009", "Ege Ambalaj A.Ş.", "Ambalaj", "Manisa", B),
    ("KRM-0008", "Deniz Kozmetik", "Kozmetik", "İstanbul", C),
]

# (no, ad, unvan, kurum, sahip, e-posta sırası). KSI-0011 mükerrer örneğidir. E-postası KSI-0006 ile aynıdır.
KISILER = [
    (1, "Selin Akın", "Satın alma müdürü", "KRM-0001", A, 1),
    (2, "Kerem Demirtaş", "Genel müdür", "KRM-0002", A, 2),
    (3, "Elif Yıldız", "İşletme sahibi", "KRM-0003", A, 3),
    (4, "Burak Poyraz", "Operasyon müdürü", "KRM-0004", A, 4),
    (5, "Zeynep Kara", "Muhasebe sorumlusu", "KRM-0001", A, 5),
    (6, "Onur Ege", "Satış müdürü", "KRM-0005", B, 6),
    (7, "Derya Kardelen", "İşletme sahibi", "KRM-0006", B, 7),
    (8, "Hakan Bozkurt", "Proje müdürü", "KRM-0007", C, 8),
    (9, "Aslı Deniz", "Pazarlama müdürü", "KRM-0008", C, 9),
    (10, "Tuna Aksoy", None, None, A, 10),
    (11, "Onur Ege", "Satış müdürü", "KRM-0009", B, 6),
]

# (no, ad, kurum, kişi, tutar, aşama, beklenen kapanış, sahip, kayıt günü)
FIRSATLAR = [
    (1, "Akın Mobilya yıllık paket", "KRM-0001", "KSI-0001", 96000, "teklif", "2026-11-30", A, "2026-10-20"),
    (2, "Demirtaş Lojistik başlangıç paketi", "KRM-0002", "KSI-0002", 42000, "gorusme", "2026-12-15", A, "2026-11-03"),
    (3, "Yıldız Tekstil mağaza paketi", "KRM-0003", "KSI-0003", 128500, "pazarlik", "2026-11-25", A, "2026-10-12"),
    (4, "Poyraz Gıda ek kullanıcı", "KRM-0004", "KSI-0004", 18750.5, "kazanildi", "2026-11-10", A, "2026-10-05"),
    (5, "Akın Mobilya ek depo", "KRM-0001", "KSI-0005", 31000, "kaybedildi", "2026-11-05", A, "2026-09-28"),
    (6, "Poyraz Gıda yıllık yenileme", "KRM-0004", "KSI-0004", 64000, "gorusme", "2026-12-20", A, "2026-11-11"),
    (7, "Ege Ambalaj kurumsal paket", "KRM-0005", "KSI-0006", 150000, "teklif", "2026-12-05", B, "2026-10-25"),
    (8, "Kardelen Kırtasiye başlangıç paketi", "KRM-0006", "KSI-0007", 24000, "kazanildi", "2026-11-08", B, "2026-10-01"),
    (9, "Bozkurt Yapı şantiye paketi", "KRM-0007", "KSI-0008", 88000, "pazarlik", "2026-11-28", C, "2026-10-15"),
    (10, "Deniz Kozmetik mağaza paketi", "KRM-0008", "KSI-0009", 56000, "gorusme", None, C, "2026-11-09"),
]
FIRSAT_IHTIYACLARI = {
    1: "Üç mağaza için yıllık paket istiyor.",
    3: "Mağaza ve depo için tek sistem istiyor.",
    4: "Beş ek kullanıcı istiyor.",
    5: "Ek depo için kullanıcı istiyordu.",
    7: "Bütün şubeler için kurumsal paket istiyor.",
}
FIRSAT_KAYIP_NEDENLERI = {5: "fiyat"}

# (no, kayıt türü, kayıt kodu, başlık, gün, durum)
GOREVLER = [
    (1, "aday", "ADY-0001", "Adayı arayın.", "2026-11-18", "acik"),
    (2, "aday", "ADY-0002", "Fiyat listesini gönderin.", "2026-11-16", "acik"),
    (3, "aday", "ADY-0003", "Tanıtım toplantısını planlayın.", "2026-11-20", "acik"),
    (4, "aday", "ADY-0004", "Adayı yeniden arayın.", "2026-11-18", "acik"),
    (5, "aday", "ADY-0005", "Adayı arayın.", "2026-11-19", "acik"),
    (6, "aday", "ADY-0002", "Tanışma görüşmesini yapın.", "2026-11-12", "tamamlandi"),
    (7, "firsat", "FRS-0001", "Teklifin cevabını sorun.", "2026-11-17", "acik"),
    (8, "firsat", "FRS-0003", "Sözleşme taslağını gönderin.", "2026-11-18", "acik"),
    (9, "firsat", "FRS-0002", "İhtiyaç listesini çıkarın.", "2026-11-23", "acik"),
    (10, "firsat", "FRS-0006", "Yenileme teklifini hazırlayın.", "2026-11-27", "acik"),
    (11, "aday", "ADY-0008", "Adayı arayın.", "2026-11-18", "acik"),
    (12, "firsat", "FRS-0007", "Teklifi gönderin.", "2026-11-19", "acik"),
    (13, "firsat", "FRS-0009", "Fiyatı yeniden görüşün.", "2026-11-21", "acik"),
    (14, "aday", "ADY-0011", "Adayı arayın.", "2026-11-17", "acik"),
]

# (no, kayıt türü, kayıt kodu, metin, yazan, gün)
NOTLAR = [
    (1, "aday", "ADY-0002", "İlk görüşmede fiyat listesi istedi.", A, "2026-11-12"),
    (2, "aday", "ADY-0002", "Karar için ortağına danışacak.", A, "2026-11-13"),
    (3, "aday", "ADY-0003", "Fuarda standımıza geldi. Ürünü beğendi.", A, "2026-10-28"),
    (4, "firsat", "FRS-0001", "Teklifi e-postayla gönderdim.", A, "2026-11-10"),
    (5, "firsat", "FRS-0003", "İndirim istedi. Yıllık ödemede indirim önerdim.", A, "2026-11-15"),
    (6, "kurum", "KRM-0001", "İki mağazası var. Üçüncü mağaza açılacak.", A, "2026-11-01"),
    (7, "kisi", "KSI-0001", "Sabah saatlerinde aranmak istiyor.", A, "2026-11-03"),
    (8, "firsat", "FRS-0007", "Teklif için ürün listesi bekliyor.", B, "2026-11-12"),
]

# (no, kayıt türü, kayıt kodu, olay türü, yapan, gün, yeni ad, aşama olayı mı)
HAREKETLER = [
    (1, "aday", "ADY-0001", "kayit", A, "2026-11-16", None, 0),
    (2, "aday", "ADY-0002", "kayit", A, "2026-11-05", None, 0),
    (3, "aday", "ADY-0002", "arama", A, "2026-11-12", None, 0),
    (4, "aday", "ADY-0002", "durum", A, "2026-11-12", "Görüşülüyor", 0),
    (5, "aday", "ADY-0003", "kayit", A, "2026-10-28", None, 0),
    (6, "aday", "ADY-0003", "toplanti", A, "2026-11-14", None, 0),
    (7, "aday", "ADY-0003", "durum", A, "2026-11-14", "Uygun", 0),
    (8, "aday", "ADY-0004", "kayit", A, "2026-11-02", None, 0),
    (9, "aday", "ADY-0004", "arama", A, "2026-11-09", None, 0),
    (10, "aday", "ADY-0005", "kayit", A, "2026-11-17", None, 0),
    (11, "aday", "ADY-0006", "kayit", A, "2026-10-10", None, 0),
    (12, "aday", "ADY-0006", "durum", A, "2026-10-24", "Kayıp", 0),
    (13, "aday", "ADY-0007", "kayit", A, "2026-11-08", None, 0),
    (14, "aday", "ADY-0007", "eposta", A, "2026-11-15", None, 0),
    (15, "firsat", "FRS-0001", "kayit", A, "2026-10-20", None, 0),
    (16, "firsat", "FRS-0001", "durum", A, "2026-11-10", "Teklif", 1),
    (17, "firsat", "FRS-0002", "kayit", A, "2026-11-03", None, 0),
    (18, "firsat", "FRS-0003", "kayit", A, "2026-10-12", None, 0),
    (19, "firsat", "FRS-0003", "toplanti", A, "2026-11-15", None, 0),
    (20, "firsat", "FRS-0003", "durum", A, "2026-11-15", "Pazarlık", 1),
    (21, "firsat", "FRS-0004", "kayit", A, "2026-10-05", None, 0),
    (22, "firsat", "FRS-0004", "durum", A, "2026-11-10", "Kazanıldı", 1),
    (23, "firsat", "FRS-0005", "kayit", A, "2026-09-28", None, 0),
    (24, "firsat", "FRS-0005", "durum", A, "2026-11-05", "Kaybedildi", 1),
    (25, "firsat", "FRS-0006", "kayit", A, "2026-11-11", None, 0),
    (26, "aday", "ADY-0008", "kayit", B, "2026-11-15", None, 0),
    (27, "firsat", "FRS-0007", "kayit", B, "2026-10-25", None, 0),
    (28, "firsat", "FRS-0009", "kayit", C, "2026-10-15", None, 0),
]

# Kişilerle yapılan örnek görüşmeler. Kişi çizelgesi bu görüşmeleri sayar. Bu satırlar denetim kaydına eklenmez.
KISI_GORUSMELERI = [
    (29, "kisi", "KSI-0001", "arama", A, "2026-11-16", None, 0),
    (30, "kisi", "KSI-0001", "eposta", A, "2026-11-16", None, 0),
    (31, "kisi", "KSI-0001", "toplanti", A, "2026-11-18", None, 0),
    (32, "kisi", "KSI-0003", "ziyaret", A, "2026-11-17", None, 0),
    (33, "kisi", "KSI-0006", "arama", B, "2026-11-17", None, 0),
]
# Tamamlanan örnek görevin tamamlandığı gün: görev kodu -> gün.
GOREV_TAMAMLANMA_GUNLERI = {"GRV-0006": "2026-11-12"}

# Kayıtlara harcanan süreler: (kayıt türü, kayıt kodu, gün, dakika). Süreyi kaydın sahibi girmiştir.
ZAMAN_KAYITLARI = [
    ("firsat", "FRS-0001", "2026-11-10", 60),
    ("firsat", "FRS-0003", "2026-11-12", 120),
    ("firsat", "FRS-0001", "2026-11-16", 45),
    ("firsat", "FRS-0001", "2026-11-17", 30),
    ("firsat", "FRS-0003", "2026-11-16", 60),
    ("firsat", "FRS-0003", "2026-11-17", 90),
    ("firsat", "FRS-0003", "2026-11-18", 45),
    ("aday", "ADY-0002", "2026-11-16", 20),
    ("aday", "ADY-0004", "2026-11-18", 15),
    ("firsat", "FRS-0007", "2026-11-16", 50),
]

# Ürün kataloğu. Fiyatlar Türk lirasıdır ve KDV hariçtir. KDV yüzde 20'dir.
# Segika "Otomasyon" ve "Teşvik" paketlerinin özellikleri. Kaynak: işletme sahibinin paket listesi.
OTOMASYON_OZELLIKLERI = [
    "SGK araçları",
    "SGK sağlık raporu otomatik onaylama",
    "SGK iş kazası takibi",
    "İŞKUR işgücü çizelgesi otomatik bildirimi",
    "MYK takip ve analizi",
    "Entegrasyon",
    "İK araçları",
    "Otomatik Emniyet ve Jandarma kimlik bildirimi",
    "Toplu işlem",
]
TESVIK_OZELLIKLERI = ["SGK teşvik hesaplama"]
# (kod, ad, birim fiyat, özellikler). Bütün fiyatlar örnek değerdir. Gerçek fiyatı işletme sahibi girer.
# Katalog projeye aittir. Bu beş ürün birinci projenin kataloğudur. Üç Segika paketi ikinci projededir.
URUNLER = [
    ("URN-0001", "Başlangıç paketi (yıllık)", 24000, []),
    ("URN-0002", "Mağaza paketi (yıllık)", 48000, []),
    ("URN-0003", "Kurumsal paket (yıllık)", 96000, []),
    ("URN-0004", "Ek kullanıcı (yıllık)", 3600, []),
    ("URN-0005", "Kurulum ve eğitim", 7500, []),
]
# Örnek kurlar: bir birimin Türk lirası karşılığı.
KURLAR = {"USD": 40, "EUR": 44}

# --- İkinci örnek proje ------------------------------------------------------------------
# Sitede iki işletme birlikte çalışabilir. Ayarlar ve kayıtlar projeye aittir.
# İkinci proje yerel sitede bu ayrımı gösterir. Değerler ön yüzün örnek API'sindeki Segika projesinin değerleridir.
# Kaynak: `crmVeri.ts`, `crmSegikaVeri.ts`, `crmEpostaVeri.ts`, `crmYonetimVeri.ts` ve `crmDestekVeri.ts`.
IKINCI_PROJE = {"kod": "segika", "ad": "Segika"}
# (e-posta, ad, soyad, rol, Frappe CRM rolü, ortak kodu). Adresler `sinama.py` dosyasındaki adreslerle aynıdır.
# Örnek API'de Segika'nın beş kullanıcısı vardır. Burada iki kullanıcı vardır: bir hesap tek projeye bağlanır.
IKINCI_PROJE_KULLANICILARI = [
    ("sahip.segika@ornek.test", "Sahip", "Segika", "sahip", "Sales Manager", None),
    ("ortak.segika@ornek.test", "Ortak", "Segika", "ortak", "Sales User", "segika-cozum-01"),
]
IKINCI_PROJE_ORTAGI = "ortak.segika@ornek.test"
# Üç Segika paketi eski kodlarını korur. Bu yüzden birinci projenin sıradaki ürün kodu URN-0009 olur.
IKINCI_PROJE_URUNLERI = [
    ("URN-0006", "Teşvik", 30000, TESVIK_OZELLIKLERI),
    ("URN-0007", "Otomasyon", 60000, OTOMASYON_OZELLIKLERI),
    ("URN-0008", "Teşvik + Otomasyon", 80000, [*TESVIK_OZELLIKLERI, *OTOMASYON_OZELLIKLERI]),
]
IKINCI_PROJE_KURLARI = {"USD": 42, "EUR": 48}
IKINCI_PROJE_EPOSTA_AYARLARI = {
    "gonderim_yolu": "frappe-hesabi",
    "eposta_hesabi": "Segika Mailgun",
    "gonderen_adi": "Segika",
    "gonderen_adresi": "satis@segika.ornek.test",
    "gonderen_kisi": "kullanici",
    "yanit_adresi": "destek@segika.ornek.test",
    "api_tabani": "https://api.eu.mailgun.net",
    "alan_adi": "mg.segika.ornek.test",
    "imza_unvani": "Segika danışmanı",
    "imza_telefonu": "(0555) 000 05 00",
    "firma_adi": "Segika Örnek A.Ş.",
    "firma_adresi": "Örnek Ticaret Merkezi Kat 4\nBağcılar, İstanbul",
    # Segika'nın yardım kişileri İstoç'tan farklıdır. Operasyonun adı girilmemiştir.
    # İşletme sahibinin adresi bilerek boştur. Böylece örnek ekran girilmemiş adresi de gösterir.
    "yardim_muhasebe_adi": "Segika muhasebe ekibi",
    "yardim_muhasebe_eposta": "muhasebe@segika.ornek.test",
    "yardim_operasyon_eposta": "destek@segika.ornek.test",
    "firma_telefonu": "(0212) 000 05 00",
    "firma_sitesi": "https://segika.ornek.test",
    "teklif_kosullari": "Fiyatlara KDV dahildir.\nKurulum ve eğitim ücretsizdir.",
}
IKINCI_PROJE_ABONELIGI = {
    "plan_adi": "Başlangıç",
    "kullanici_siniri": 6,
    "donem": "aylik",
    "donem_tutari": 8000,
    "durum": "etkin",
    "bitis_tarihi": "2026-12-15",
}
# (kod, ödeme günü, tutar, dekont, durum, bildiren, kararı veren, karar günü). Kod örnek API'deki koddur.
IKINCI_PROJE_ODEMELERI = [
    ("ODM-5001", "2026-11-15", 8000, "2026-11-0311", "onaylandi", "sahip.segika@ornek.test", "sahip.segika@ornek.test", "2026-11-16"),
]
# Önceliğe göre çözüm süresi, dakika. Birinci proje hazır süreleri kullanır.
IKINCI_PROJE_COZUM_SURELERI = {"acil": 120, "yuksek": 240, "orta": 720, "dusuk": 2880}
# İkinci projenin küçük CRM örneği: bir kurum, bir kişi ve bir fırsat. Kodlar örnek API'deki kodlardır.
# Kodlar 5001'den başlar ve sayaçları ilerletmez. Böylece birinci projenin sıradaki kodu değişmez.
IKINCI_PROJE_KURUMU = ("KRM-5001", "Marmara Bordro Hizmetleri", "Muhasebe", "İstanbul")
IKINCI_PROJE_KISISI = ("KSI-5001", "Defne Aydın", "İnsan kaynakları müdürü", "+90 555 000 05 01", "kisi5001@ornek.test")
IKINCI_PROJE_FIRSATI = {
    "kod": "FRS-5001",
    "ad": "Marmara Bordro paket alımı",
    "tutar": 80000,
    "asama": "gorusme",
    "kapanis": "2026-12-10",
    "kayit": "2026-11-10",
    "ihtiyac": "Teşvik hesabını ve SGK işlerini tek panelde istiyor.",
}

# (kod, fırsat, durum, oluşturma günü, geçerlilik günü, ürün, miktar)
TEKLIFLER = [
    ("TKL-0001", "FRS-0001", "gonderildi", "2026-11-10", "2026-11-30", "URN-0002", 2),
    ("TKL-0002", "FRS-0007", "taslak", "2026-11-12", None, "URN-0003", 1),
]


# Örnek destek talepleri. Zamanlar 18 Kasım 2026 Çarşamba günü saat 10:00'a göre seçildi.
# O anda TLP-0001 talebinin çözüm süresi geçmiştir. TLP-0003 ve TLP-0008 taleplerinin süresi yaklaşmıştır.
# TLP-0007 talebinin sorumlusu yoktur. TLP-0008 ağ liderinin, TLP-0009 başka bir ortağın talebidir.
# (no, konu, kategori, öncelik, durum, tür, bağlar, sorumlu, açılış, ilk yanıt, çözüm)
TALEPLER = [
    (1, "Stok ekranı açılmıyor", "satis-sonrasi", "yuksek", "acik", "Bug",
     {"kisi": "KSI-0001", "kurum": "KRM-0001"}, A, "2026-11-17 16:00:00", None, None),
    (2, "Başlangıç paketinin fiyatı", "satis-oncesi", "orta", "yanitlandi", "Question",
     {"firsat": "FRS-0002", "kisi": "KSI-0002", "kurum": "KRM-0002"}, A,
     "2026-11-18 08:00:00", "2026-11-18 08:30:00", None),
    (3, "Deneme hesabına giriş yapılamıyor", "satis-oncesi", "acil", "acik", "Incident",
     {"aday": "ADY-0002"}, A, "2026-11-18 07:30:00", None, None),
    (4, "Ek kullanıcı fiyatı", "satis-oncesi", "dusuk", "beklemede", "Question",
     {"kisi": "KSI-0003", "kurum": "KRM-0003"}, A, "2026-11-16 10:00:00", "2026-11-16 12:00:00", None),
    (5, "Yeni kullanıcı eklenemiyor", "satis-sonrasi", "orta", "cozuldu", "Bug",
     {"firsat": "FRS-0004", "kisi": "KSI-0004", "kurum": "KRM-0004"}, A,
     "2026-11-12 09:00:00", "2026-11-12 09:20:00", "2026-11-12 15:00:00"),
    (6, "Rapor dışa aktarılamıyor", "satis-sonrasi", "yuksek", "kapali", "Bug",
     {"kisi": "KSI-0002", "kurum": "KRM-0002"}, A, "2026-11-10 09:00:00", "2026-11-10 10:00:00", "2026-11-10 19:00:00"),
    (7, "Paketler hakkında bilgi", "satis-oncesi", "orta", "acik", "Question",
     {"aday": "ADY-0005"}, None, "2026-11-18 09:00:00", None, None),
    (8, "Etiket yazıcısı tanınmıyor", "satis-sonrasi", "orta", "acik", "Incident",
     {"kisi": "KSI-0006", "kurum": "KRM-0005"}, B, "2026-11-17 14:00:00", None, None),
    (9, "Şantiye paketinde kaç kullanıcı var?", "satis-oncesi", "yuksek", "acik", "Question",
     {"kisi": "KSI-0008", "kurum": "KRM-0007"}, C, "2026-11-18 09:30:00", None, None),
]
TALEP_MESAJLARI = {
    1: "Merhaba,\nStok ekranını açınca sayfa boş geliyor. Dün akşamdan beri böyle.",
    2: "Merhaba,\nBaşlangıç paketinin yıllık fiyatını öğrenebilir miyim?",
    3: "Deneme hesabıma giriş yapamıyorum. Parolamı yenileme e-postası da gelmiyor.",
    4: "Paketimize beş kullanıcı daha eklemek istiyoruz. Fiyatı ne olur?",
    5: "Yeni çalışanımızı kullanıcı olarak ekleyemiyorum. Kaydet düğmesi çalışmıyor.",
    6: "Aylık satış raporunu Excel dosyası olarak alamıyorum.",
    7: "Hangi paketin bize uygun olduğunu öğrenmek istiyorum.",
    8: "Yeni aldığımız etiket yazıcısı sistemde görünmüyor.",
    9: "Şantiye paketinde kaç kullanıcı açabiliyoruz?",
}
TALEP_YANITLARI = {
    2: "Başlangıç paketinin yıllık fiyatını teklif olarak gönderiyorum.",
    4: "Ek kullanıcı fiyatını hazırlıyorum. Kaç ay kullanacağınızı yazar mısınız?",
    5: "Sorunu düzelttik. Kullanıcıyı şimdi ekleyebilirsiniz.",
    6: "Rapor ekranını güncelledik. Dosyayı yeniden indirebilirsiniz.",
}


def calistir() -> None:
    if not kurulum.crm_kurulu():
        print("Frappe CRM kurulu değil. Örnek CRM verisi yüklenmedi.")
        return
    eksik = [k for k in YONETIM if not frappe.db.exists("User", k)]
    if eksik:
        frappe.throw("Önce genel örnek kurulumu çalıştırın: sales_partner_core.tohum.calistir")
    kurulum.calistir()
    # Eski örnek kurulumda müşteri desteği kullanıcısı yoktur. Eksikse burada açılır.
    genel_tohum.kisiyi_ekle(genel_tohum.DESTEK)
    kullanicilar = _kullanicilari_hazirla()
    _ozel_alanlari_hazirla()
    _eslesmeleri_hazirla()
    _urunleri_hazirla()
    _kurumlari_ekle(kullanicilar)
    _kisileri_ekle(kullanicilar)
    _adaylari_ekle(kullanicilar)
    _firsatlari_ekle(kullanicilar)
    _gorevleri_ekle()
    _notlari_ekle(kullanicilar)
    _hareketleri_ekle(kullanicilar)
    _zaman_kayitlarini_ekle(kullanicilar)
    _teklifleri_ekle()
    _epostayi_hazirla()
    _talepleri_ekle(kullanicilar)
    _ozel_degerleri_yaz()
    _kullanici_kodlarini_yaz(kullanicilar)
    _bildirimleri_ekle(kullanicilar)
    _denetimi_ekle(kullanicilar)
    _ekleri_ekle(kullanicilar)
    _aboneligi_hazirla()
    _sayaclari_ilerlet()
    # İkinci proje sayaçlardan sonra kurulur. Böylece kullanıcıları örnek kodlardan sonraki kodu alır.
    _ikinci_projeyi_hazirla()
    # Örnek kodu boşaltılan eski talep, örnek kodlardan sonraki kodu alır.
    kurulum.eksik_kodlari_ver()
    frappe.db.set_default(ORNEK_VERI_AYARI, 1)
    print("Örnek CRM verisi hazır.")


def _kullanicilari_hazirla() -> dict[str, str]:
    """Ortak kodu -> kullanıcı. Eksik ortak kullanıcılarını açar ve Frappe CRM rollerini verir."""
    ortaklar = v.ortak_haritasi()
    parola = os.environ.get("SP_ORNEK_PAROLA")
    kullanicilar = {}
    for kod, rol in ORTAK_ROLLERI.items():
        ortak = ortaklar[kod]
        eposta = ortak["eposta"]
        kullanicilar[kod] = eposta
        if not frappe.db.exists("User", eposta):
            ad, _, soyad = ortak["ad"].partition(" ")
            frappe.get_doc(
                {
                    "doctype": "User",
                    "email": eposta,
                    "first_name": ad,
                    "last_name": soyad,
                    "send_welcome_email": 0,
                    "enabled": 1,
                }
            ).insert()
            if parola:
                update_password(eposta, parola)
        if not frappe.db.exists("SP Kullanici Profili", eposta):
            frappe.get_doc(
                {
                    "doctype": "SP Kullanici Profili",
                    "kullanici": eposta,
                    "rol": rol,
                    "proje": genel_tohum.PROJE["kod"],
                    "ortak_kodu": kod,
                }
            ).insert()
        elif frappe.db.get_value("SP Kullanici Profili", eposta, "rol") != rol:
            profil = frappe.get_doc("SP Kullanici Profili", eposta)
            profil.rol = rol
            profil.save()
        # Ortak Frappe CRM'de yalnız kendi kaydını okur. Bu, `Sales User` rolünün kuralıdır.
        _rol_ver(eposta, "Sales User")
    _kapali_ortagi_hazirla(ortaklar[KAPALI_ORTAK])
    for eposta in (*YONETIM, genel_tohum.DESTEK["eposta"]):
        # Yönetim ekibi Frappe CRM'de bütün kayıtları okur. Bu, `Sales Manager` rolünün kuralıdır.
        # Bu rol olmadan yönetim ekibi kayıtları okuyamaz. `test_crm.py` içindeki rol testi bunu gösterir.
        _rol_ver(eposta, "Sales Manager")
    return kullanicilar


def _kapali_ortagi_hazirla(ortak: dict) -> None:
    """Hesabı kapalı örnek ortağı açar. Kullanıcı ilk açılışta kapatılır, sonra elle açılırsa açık kalır."""
    eposta = ortak["eposta"]
    if frappe.db.exists("SP Kullanici Profili", eposta):
        return
    if not frappe.db.exists("User", eposta):
        ad, _, soyad = ortak["ad"].partition(" ")
        frappe.get_doc(
            {
                "doctype": "User",
                "email": eposta,
                "first_name": ad,
                "last_name": soyad,
                "send_welcome_email": 0,
                "enabled": 0,
            }
        ).insert()
    frappe.get_doc(
        {
            "doctype": "SP Kullanici Profili",
            "kullanici": eposta,
            "rol": "ortak",
            "proje": genel_tohum.PROJE["kod"],
            "ortak_kodu": ortak["kod"],
        }
    ).insert()


def _rol_ver(kullanici: str, rol: str) -> None:
    """Rolü yalnız eksikse verir. Rol varsa kullanıcı kaydına dokunmaz."""
    if not frappe.db.exists("Has Role", {"parenttype": "User", "parent": kullanici, "role": rol}):
        frappe.get_doc("User", kullanici).add_roles(rol)


def _eslesmeleri_hazirla() -> None:
    for kod, yuzde in ASAMA_OLASILIKLARI.items():
        ad = frappe.db.get_value("CRM Deal Status", {"sp_kod": kod}, "name")
        if ad and frappe.db.get_value("CRM Deal Status", ad, "probability") != yuzde:
            asama = frappe.get_doc("CRM Deal Status", ad)
            asama.probability = yuzde
            asama.save()
    _kurlari_hazirla(genel_tohum.PROJE["kod"], KURLAR)


def _kurlari_hazirla(proje: str, kurlar: dict) -> None:
    """Projenin örnek kurlarını yazar. Kur projeye aittir. Dolu kura dokunmaz."""
    for para_birimi, kur in kurlar.items():
        if not frappe.db.exists("SP CRM Kur", {"proje": proje, "para_birimi": para_birimi}):
            frappe.get_doc({"doctype": "SP CRM Kur", "proje": proje, "para_birimi": para_birimi, "kur": kur}).insert()


def _urunleri_hazirla(proje: str | None = None, urunler: list | None = None) -> None:
    """Projenin örnek kataloğunu yazar. Ürün projeye aittir. Var olan ürüne dokunmaz."""
    proje = proje or genel_tohum.PROJE["kod"]
    for kod, ad, fiyat, ozellikler in URUNLER if urunler is None else urunler:
        if frappe.db.exists("CRM Product", kod):
            if frappe.db.get_value("CRM Product", kod, "sp_proje") != proje:
                # Bu kodlar örnek ürünlere ayrılmıştır. Eski örnek kurulumda ürünün projesi yoktur ya da farklıdır.
                # Yalnız proje yazılır, ürünün kuralları bu alanla ilgilenmez.
                frappe.db.set_value("CRM Product", kod, "sp_proje", proje, update_modified=False)
            continue
        frappe.get_doc(
            {
                "doctype": "CRM Product",
                "product_code": kod,
                "product_name": ad,
                "standard_rate": fiyat,
                "sp_kdv_yuzdesi": 20,
                "sp_ozellikler": "\n".join(ozellikler) or None,
                "sp_proje": proje,
            }
        ).insert()


def _var(tablo: str, kod: str) -> bool:
    return bool(frappe.db.exists(tablo, {"sp_kod": kod}))


def _ad(tur: str, kod: str) -> str:
    """Örnek kaydın Frappe adı."""
    return frappe.db.get_value(TABLOLAR[tur], {"sp_kod": kod}, "name")


def _gecmise_tasi(tablo: str, ad: str, tarih: str, sahip: str | None = None) -> None:
    """Örnek kaydın açılış gününü ve yazanını geçmişe taşır.

    Frappe açılış gününü ve yazanı kendisi yazar. Örnek veri geçmiş günlere aittir.
    Bu yüzden iki alan burada doğrudan yazılır. Kaydın kuralları bu alanlarla ilgilenmez.
    """
    degerler = {"creation": f"{tarih} 09:00:00"}
    if sahip:
        degerler["owner"] = sahip
    frappe.db.set_value(tablo, ad, degerler, update_modified=False)


def _kurumlari_ekle(kullanicilar: dict) -> None:
    for kod, ad, sektor, sehir, sahip in KURUMLAR:
        if _var("CRM Organization", kod):
            continue
        if not frappe.db.exists("CRM Industry", sektor):
            frappe.get_doc({"doctype": "CRM Industry", "industry": sektor}).insert()
        frappe.get_doc(
            {
                "doctype": "CRM Organization",
                "organization_name": ad,
                "industry": sektor,
                "sp_sehir": sehir,
                "sp_sahip": kullanicilar[sahip],
                "sp_kod": kod,
            }
        ).insert()


def _kisileri_ekle(kullanicilar: dict) -> None:
    for no, ad, unvan, kurum, sahip, eposta_no in KISILER:
        kod = f"KSI-{no:04d}"
        if _var("Contact", kod):
            continue
        ilk_ad, _, soyad = ad.partition(" ")
        frappe.get_doc(
            {
                "doctype": "Contact",
                "first_name": ilk_ad,
                "last_name": soyad,
                "designation": unvan,
                "company_name": _ad("kurum", kurum) if kurum else None,
                "email_ids": [{"email_id": f"kisi{eposta_no:02d}@ornek.test", "is_primary": 1}],
                "phone_nos": [{"phone": f"+90 555 000 02 {no:02d}", "is_primary_mobile_no": 1}],
                "sp_sahip": kullanicilar[sahip],
                "sp_kod": kod,
            }
        ).insert()


def _adaylari_ekle(kullanicilar: dict) -> None:
    for no, ad, kurum, kaynak, durum, sahip, kayit, son_temas, telefon_var in ADAYLAR:
        kod = f"ADY-{no:04d}"
        if _var("CRM Lead", kod):
            continue
        ilk_ad, _, soyad = ad.partition(" ")
        kayip = durum == "kayip"
        belge = frappe.get_doc(
            {
                "doctype": "CRM Lead",
                "first_name": ilk_ad,
                "last_name": soyad,
                "organization": kurum,
                "mobile_no": f"+90 555 000 01 {no:02d}" if telefon_var else None,
                "email": f"aday{no:02d}@ornek.test",
                "source": frappe.db.get_value("CRM Lead Source", {"sp_kod": kaynak}, "name"),
                "status": frappe.db.get_value("CRM Lead Status", {"sp_kod": durum}, "name"),
                "lost_reason": VARSAYILAN_ESLEME["CRM Lost Reason"]["diger"] if kayip else None,
                "lost_notes": "Başka neden" if kayip else None,
                "lead_owner": kullanicilar[sahip],
                "sp_ihtiyac": ADAY_IHTIYACLARI.get(no),
                "sp_son_temas": son_temas,
                "sp_kod": kod,
                "sp_ozel": json.dumps(ADAY_OZEL_DEGERLERI[no], ensure_ascii=False) if no in ADAY_OZEL_DEGERLERI else None,
            }
        ).insert()
        _gecmise_tasi("CRM Lead", belge.name, kayit)


def _firsatlari_ekle(kullanicilar: dict) -> None:
    for no, ad, kurum, kisi, tutar, asama, kapanis, sahip, kayit in FIRSATLAR:
        kod = f"FRS-{no:04d}"
        if _var("CRM Deal", kod):
            continue
        neden = FIRSAT_KAYIP_NEDENLERI.get(no)
        belge = frappe.get_doc(
            {
                "doctype": "CRM Deal",
                "organization": _ad("kurum", kurum),
                "contacts": [{"contact": _ad("kisi", kisi), "is_primary": 1}] if kisi else [],
                "deal_value": tutar,
                "status": frappe.db.get_value("CRM Deal Status", {"sp_kod": asama}, "name"),
                "expected_closure_date": kapanis,
                "deal_owner": kullanicilar[sahip],
                "lost_reason": frappe.db.get_value("CRM Lost Reason", {"sp_kod": neden}, "name") if neden else None,
                "sp_ad": ad,
                "sp_ihtiyac": FIRSAT_IHTIYACLARI.get(no),
                "sp_kod": kod,
            }
        ).insert()
        _gecmise_tasi("CRM Deal", belge.name, kayit)


def _gorevleri_ekle() -> None:
    for no, tur, kayit, baslik, tarih, durum in GOREVLER:
        kod = f"GRV-{no:04d}"
        if _var("CRM Task", kod):
            continue
        frappe.get_doc(
            {
                "doctype": "CRM Task",
                "title": baslik,
                "due_date": f"{tarih} 00:00:00",
                "status": "Done" if durum == "tamamlandi" else "Todo",
                "reference_doctype": TABLOLAR[tur],
                "reference_docname": _ad(tur, kayit),
                "sp_hatirlatma": 1,
                "sp_kod": kod,
            }
        ).insert()
    for kod, tarih in GOREV_TAMAMLANMA_GUNLERI.items():
        # Yalnız tamamlanma günü yazılır. Görevin kuralları bu alanla ilgilenmez.
        if not frappe.db.get_value("CRM Task", {"sp_kod": kod}, "sp_tamamlanma"):
            frappe.db.set_value("CRM Task", {"sp_kod": kod}, "sp_tamamlanma", tarih, update_modified=False)


def _notlari_ekle(kullanicilar: dict) -> None:
    for no, tur, kayit, metin, yazan, tarih in NOTLAR:
        kod = f"NOT-{no:04d}"
        if _var("FCRM Note", kod):
            continue
        belge = frappe.get_doc(
            {
                "doctype": "FCRM Note",
                "title": metin[:60],
                "content": frappe.utils.escape_html(metin),
                "reference_doctype": TABLOLAR[tur],
                "reference_docname": _ad(tur, kayit),
                "sp_kod": kod,
            }
        ).insert()
        _gecmise_tasi("FCRM Note", belge.name, tarih, kullanicilar[yazan])


def _hareketleri_ekle(kullanicilar: dict) -> None:
    for no, tur, kayit, olay, yapan, tarih, ek, asama in (*HAREKETLER, *KISI_GORUSMELERI):
        ad = f"HRK-{no:04d}"
        if frappe.db.exists("SP CRM Hareket", ad):
            continue
        belge = frappe.get_doc(
            {
                "doctype": "SP CRM Hareket",
                "kayit_turu": tur,
                "belge_turu": TABLOLAR[tur],
                "belge_adi": _ad(tur, kayit),
                "tur": olay,
                "ek": ek,
                "asama": asama,
                "yapan": kullanicilar[yapan],
                "tarih": tarih,
            }
        )
        # Örnek olayın kodu örnek API'deki kodla aynı olsun diye ad elle verilir.
        belge.name = ad
        belge.flags.name_set = True
        belge.insert()
        _gecmise_tasi("SP CRM Hareket", ad, tarih)


def _zaman_kayitlarini_ekle(kullanicilar: dict) -> None:
    sahipler = {f"FRS-{f[0]:04d}": f[7] for f in FIRSATLAR} | {f"ADY-{a[0]:04d}": a[5] for a in ADAYLAR}
    for tur, kayit, tarih, dakika in ZAMAN_KAYITLARI:
        anahtar = {"belge_turu": TABLOLAR[tur], "belge_adi": _ad(tur, kayit), "tarih": tarih, "dakika": dakika}
        if frappe.db.exists("SP CRM Zaman Kaydi", anahtar):
            continue
        frappe.get_doc(
            {"doctype": "SP CRM Zaman Kaydi", "kayit_turu": tur, "kullanici": kullanicilar[sahipler[kayit]], **anahtar}
        ).insert()


def _teklifleri_ekle() -> None:
    urunler = {kod: (ad, fiyat) for kod, ad, fiyat, _ in URUNLER}
    for ad, firsat, durum, olusturma, gecerlilik, urun, miktar in TEKLIFLER:
        if frappe.db.exists("SP CRM Teklif", ad):
            continue
        belge = frappe.get_doc(
            {
                "doctype": "SP CRM Teklif",
                "firsat": _ad("firsat", firsat),
                "durum": durum,
                "para_birimi": "TRY",
                "kur": 1,
                "olusturma_tarihi": olusturma,
                "gecerlilik_tarihi": gecerlilik,
                "kalemler": [
                    {
                        "urun": urun,
                        "urun_adi": urunler[urun][0],
                        "miktar": miktar,
                        "birim_fiyat": urunler[urun][1],
                        "iskonto_yuzdesi": 0,
                        "kdv_yuzdesi": 20,
                    }
                ],
            }
        )
        belge.name = ad
        belge.flags.name_set = True
        belge.insert()


# Örnek e-posta ayarları. Gönderim Frappe'nin "Mailgun" adlı e-posta hesabıyla yapılır.
EPOSTA_AYARLARI = {
    "gonderim_yolu": "frappe-hesabi",
    "eposta_hesabi": "Mailgun",
    "gonderen_adi": "Segika",
    "gonderen_adresi": "satis@ornek.test",
    "gonderen_kisi": "kullanici",
    "yanit_adresi": "satis@ornek.test",
    "api_tabani": "https://api.mailgun.net",
    "alan_adi": "mg.ornek.test",
    "imza_unvani": "Satış danışmanı",
    "imza_telefonu": "(0555) 000 00 00",
    "firma_adi": "Örnek Yazılım A.Ş.",
    "firma_adresi": "Örnek Mahallesi Örnek Sokak No 1\nBağcılar, İstanbul",
    "firma_telefonu": "(0212) 000 00 00",
    "firma_sitesi": "https://www.ornek.test",
    "teklif_kosullari": "Fiyatlara KDV dahildir.\nTeknik destek ücretsizdir.\nYıllık alımda 1 yıl boyunca zam uygulanmaz.",
    # Yardım ekranının iletişim kişileri. Adresler örnektir ve `.test` alan adındadır.
    # Bu değerler yalnız örnek veridedir. Canlı sitede adresleri işletme sahibi girer.
    "yardim_muhasebe_adi": "Elif Aksoy",
    "yardim_muhasebe_eposta": "muhasebe@ornek.test",
    "yardim_operasyon_adi": "Kerem Polat",
    "yardim_operasyon_eposta": "operasyon@ornek.test",
    "yardim_sahip_adi": "Murat Bey",
    "yardim_sahip_eposta": "murat@ornek.test",
}
YARDIM_ALANLARI = (
    "yardim_muhasebe_adi",
    "yardim_muhasebe_eposta",
    "yardim_operasyon_adi",
    "yardim_operasyon_eposta",
    "yardim_sahip_adi",
    "yardim_sahip_eposta",
)


def _epostayi_hazirla() -> None:
    """Örnek e-posta ayarlarını ve parolasız örnek e-posta hesabını yazar.

    Hesabın parolası yoktur. Bu hesap gerçek e-posta gönderemez.
    Yerel sitede `mute_emails` ayarı da açıktır. Kuyruğa giren e-posta gönderilmez.
    """
    _proje_epostasini_hazirla(genel_tohum.PROJE["kod"], EPOSTA_AYARLARI)


def _proje_epostasini_hazirla(proje: str, ayarlar: dict) -> None:
    """Projenin örnek e-posta ayarlarını ve örnek gönderim hesabını yazar. Dolu ayara dokunmaz.

    Ayar da hesap da projeye aittir. Bir proje başka projenin hesabıyla e-posta gönderemez.
    """
    hesap = ayarlar["eposta_hesabi"]
    if not frappe.db.exists("Email Account", hesap):
        belge = frappe.get_doc(
            {
                "doctype": "Email Account",
                "email_account_name": hesap,
                "email_id": ayarlar["gonderen_adresi"],
                "enable_outgoing": 1,
                "smtp_server": "smtp.mailgun.org",
                "smtp_port": 587,
                "use_tls": 1,
                "awaiting_password": 1,
                "sp_proje": proje,
            }
        )
        # Frappe hesabı kaydederken SMTP sunucusuna bağlanmayı dener. Örnek hesabın parolası yoktur.
        # Bu yüzden yalnız bu örnek kayıtta doğrulama atlanır. Gerçek hesabı yönetici Frappe ekranından açar.
        belge.flags.ignore_validate = True
        belge.insert()
    elif not frappe.db.get_value("Email Account", hesap, "sp_proje"):
        # Eski örnek hesapta proje yoktur. Yalnız proje yazılır, hesabın kuralları bu alanla ilgilenmez.
        frappe.db.set_value("Email Account", hesap, "sp_proje", proje, update_modified=False)
    if not frappe.db.exists("SP Eposta Ayarlari", proje):
        frappe.get_doc({"doctype": "SP Eposta Ayarlari", "proje": proje, **ayarlar}).insert()
    elif not frappe.db.get_value("SP Eposta Ayarlari", proje, "gonderen_adresi"):
        ayar = frappe.get_doc("SP Eposta Ayarlari", proje)
        ayar.update(ayarlar)
        ayar.save()
    yardim_kisilerini_yaz(proje, ayarlar)


def ornek_yardim_kisilerini_yaz() -> None:
    """Var olan örnek sitede iki örnek projenin yardım kişilerini yazar. Dolu kayda dokunmaz.

    Çalıştırma: `bench --site <site> execute sales_partner_core.crm.tohum.ornek_yardim_kisilerini_yaz`
    Örnek veri yeniden kurulurken bu iş kendiliğinden yapılır. Bu işlev yalnız eski örnek site içindir.
    """
    yardim_kisilerini_yaz(genel_tohum.PROJE["kod"], EPOSTA_AYARLARI)
    yardim_kisilerini_yaz(IKINCI_PROJE["kod"], IKINCI_PROJE_EPOSTA_AYARLARI)
    frappe.db.commit()


def yardim_kisilerini_yaz(proje: str, ayarlar: dict) -> None:
    """Örnek projenin yardım kişilerini yazar. Altı alandan biri bile doluysa kayda dokunmaz.

    Eski örnek sitede ayar kaydı vardır ama yardım alanları boştur. Bu işlev yalnız o boşluğu doldurur.
    İşlev yalnız örnek veri kurulurken çalışır. Canlı sitede bu dosya çalışmaz.
    """
    kayit = frappe.db.get_value("SP Eposta Ayarlari", proje, list(YARDIM_ALANLARI), as_dict=True)
    if not kayit or any((kayit.get(alan) or "").strip() for alan in YARDIM_ALANLARI):
        return
    degerler = {alan: ayarlar[alan] for alan in YARDIM_ALANLARI if ayarlar.get(alan)}
    if degerler:
        # Yalnız yardım alanları yazılır. Kaydın öteki alanları ve değişme zamanı aynı kalır.
        frappe.db.set_value("SP Eposta Ayarlari", proje, degerler, update_modified=False)


def _talepleri_ekle(kullanicilar: dict) -> None:
    """Örnek destek taleplerini Frappe Helpdesk'e yazar. Helpdesk kurulu değilse hiçbir şey yapmaz.

    İşlev e-posta göndermez ve kuyruğa e-posta koymaz. Yanıtlar yalnız `Communication` kaydıdır.
    İşlevi yönetici çalıştırır. Bu yüzden Helpdesk kayıtları yönetici kimliğiyle yazılır.
    """
    if not destek.kurulu():
        return
    takim = destek.destek_takimi()
    for no, konu, kategori, oncelik, durum, tur, baglar, sorumlu, acilis, ilk_yanit, cozum in TALEPLER:
        kod = f"TLP-{no:04d}"
        mevcut = frappe.db.get_value("HD Ticket", {"sp_kod": kod}, ["name", "subject"], as_dict=True)
        if mevcut and mevcut.subject == konu:
            continue
        if mevcut:
            # Bu kod örnek talebe ayrılmıştır. Kodu daha önce almış talep yeni kod alır.
            # Yalnız kod alanı yazılır. Kaydın kuralları bu alanla ilgilenmez.
            frappe.db.set_value("HD Ticket", mevcut.name, "sp_kod", None, update_modified=False)
        kisi = _ad("kisi", baglar["kisi"]) if baglar.get("kisi") else None
        if kisi:
            adres, musteri = frappe.db.get_value("Contact", kisi, ["email_id", "full_name"])
        else:
            adres, musteri = frappe.db.get_value("CRM Lead", _ad("aday", baglar["aday"]), ["email", "lead_name"])
        belge = frappe.get_doc(
            {
                "doctype": "HD Ticket",
                "subject": konu,
                "description": destek.metin_html(TALEP_MESAJLARI[no]),
                "raised_by": adres,
                "contact": kisi,
                "priority": HELPDESK_ONCELIKLERI[oncelik],
                "ticket_type": tur if frappe.db.exists("HD Ticket Type", tur) else None,
                "agent_group": takim,
                "sp_kategori": kategori,
                "sp_kisi": kisi,
                "sp_kurum": _ad("kurum", baglar["kurum"]) if baglar.get("kurum") else None,
                "sp_firsat": _ad("firsat", baglar["firsat"]) if baglar.get("firsat") else None,
                "sp_aday": _ad("aday", baglar["aday"]) if baglar.get("aday") else None,
                "sp_kod": kod,
            }
        ).insert()
        ad = str(belge.name)
        destek.ilk_mesaji_musteriye_yaz(ad, adres, musteri)
        yazan = kullanicilar[sorumlu] if sorumlu else None
        if ilk_yanit:
            gonderen = f"{frappe.db.get_value('User', yazan, 'full_name')} <{yazan}>"
            destek.yanit_kaydi_ekle(ad, f"Re: {konu} ({kod})", TALEP_YANITLARI[no], gonderen, adres, yazan)
        if durum == "kapali":
            # Helpdesk kapanan talebin çözüm zamanını çözüldüğü anda yazar.
            # Talep önce çözülür, sonra kapanır.
            destek.durumu_yaz(ad, HELPDESK_DURUMLARI["cozuldu"])
        if durum != "acik":
            destek.durumu_yaz(ad, HELPDESK_DURUMLARI[durum])
        if yazan:
            destek.sorumlu_yaz(ad, yazan, yazan, f"Destek talebi {kod}: {konu}")
        _talebi_gecmise_tasi(ad, acilis, ilk_yanit, cozum)


def _talebi_gecmise_tasi(ad: str, acilis: str, ilk_yanit: str | None, cozum: str | None) -> None:
    """Örnek talebin ve mesajlarının zamanlarını geçmişe taşır.

    Helpdesk açılışı, ilk yanıtı ve çözümü o anki saatle yazar. Örnek veri geçmiş günlere aittir.
    Bu yüzden zaman alanları burada doğrudan yazılır. Gerekçe `_gecmise_tasi` işleviyle aynıdır.
    """
    frappe.db.set_value(
        "HD Ticket",
        ad,
        {
            "creation": acilis,
            "opening_date": acilis[:10],
            "opening_time": acilis[11:],
            "first_responded_on": ilk_yanit,
            "resolution_date": cozum,
        },
        update_modified=False,
    )
    # Sistem işi: örnek talebin kendi mesajları okunur. Kullanıcıya veri dönmez.
    mesajlar = frappe.get_all(
        "Communication",
        filters={"reference_doctype": "HD Ticket", "reference_name": ad},
        fields=["name", "sent_or_received"],
    )
    for mesaj in mesajlar:
        zaman = acilis if mesaj.sent_or_received == "Received" else ilk_yanit
        frappe.db.set_value(
            "Communication", mesaj.name, {"creation": zaman, "communication_date": zaman}, update_modified=False
        )


def _ozel_alanlari_hazirla() -> None:
    for sira, (anahtar, etiket, tur, secenekler) in enumerate(OZEL_ALANLAR):
        if frappe.db.exists("SP CRM Ozel Alan", anahtar):
            if not frappe.db.get_value("SP CRM Ozel Alan", anahtar, "proje"):
                # Eski örnek kayıtta proje yoktur. Örnek alanlar örnek projeye aittir.
                frappe.db.set_value("SP CRM Ozel Alan", anahtar, "proje", genel_tohum.PROJE["kod"], update_modified=False)
            continue
        frappe.get_doc(
            {
                "doctype": "SP CRM Ozel Alan",
                "anahtar": anahtar,
                "proje": genel_tohum.PROJE["kod"],
                "etiket": etiket,
                "tur": tur,
                "secenekler": json.dumps(secenekler, ensure_ascii=False),
                "zorunlu": 0,
                "etkin": 1,
                "sira": sira + 1,
            }
        ).insert()


def _ozel_degerleri_yaz() -> None:
    """Daha önce yüklenmiş örnek adaylara özel alan değerlerini yazar. Dolu değere dokunmaz."""
    for no, degerler in ADAY_OZEL_DEGERLERI.items():
        ad = frappe.db.get_value("CRM Lead", {"sp_kod": f"ADY-{no:04d}"}, "name")
        if ad and not frappe.db.get_value("CRM Lead", ad, "sp_ozel"):
            frappe.db.set_value(
                "CRM Lead", ad, "sp_ozel", json.dumps(degerler, ensure_ascii=False), update_modified=False
            )


def _kullanici_kodlarini_yaz(kullanicilar: dict) -> None:
    """Örnek kullanıcılara örnek API'deki kodları verir. Kod başka profildeyse o profil yeni kod alır."""
    ortaklar = v.ortak_haritasi()
    for kimlik, kod in KULLANICI_KODLARI:
        kullanici = kullanicilar.get(kimlik) or (ortaklar[kimlik]["eposta"] if kimlik in ortaklar else kimlik)
        if not frappe.db.exists("SP Kullanici Profili", kullanici):
            continue
        if frappe.db.get_value("SP Kullanici Profili", kullanici, "kod") == kod:
            continue
        baska = frappe.db.get_value("SP Kullanici Profili", {"kod": kod}, "name")
        if baska:
            frappe.db.set_value("SP Kullanici Profili", baska, "kod", None, update_modified=False)
        frappe.db.set_value("SP Kullanici Profili", kullanici, "kod", kod, update_modified=False)
    # Kodu boşalan profil sıradaki kodu alır.
    kurulum.kullanici_kodlarini_ver()


def _adli_kayit(tablo: str, ad: str, alanlar: dict):
    """Örnek kaydı örnek API'deki kodla ekler. Kayıt varsa `None` döner."""
    if frappe.db.exists(tablo, ad):
        return None
    belge = frappe.get_doc({"doctype": tablo, **alanlar})
    belge.name = ad
    belge.flags.name_set = True
    belge.insert()
    return belge


def _bildirimleri_ekle(kullanicilar: dict) -> None:
    for kod, alici, tur, cumle, kayit_turu, kayit_kodu, tarih, okundu in BILDIRIMLER:
        _adli_kayit(
            "SP CRM Bildirim",
            kod,
            {
                "alici": kullanicilar[alici],
                "tur": tur,
                "cumle": cumle,
                "kayit_turu": kayit_turu,
                "kayit_kodu": kayit_kodu,
                "tarih": tarih,
                "okundu": okundu,
            },
        )


def _denetim_satirlari(kullanicilar: dict) -> list[dict]:
    """Denetim kaydının başlangıcı. Ortakların geçmiş işlemleri kayıt geçmişinden türetilir."""
    adlar = {f"ADY-{a[0]:04d}": a[1] for a in ADAYLAR} | {f"FRS-{f[0]:04d}": f[1] for f in FIRSATLAR}
    ortaklar = v.ortak_haritasi()
    satirlar = []
    for sira, (_no, tur, kayit, olay, yapan, tarih, ek, asama) in enumerate(HAREKETLER):
        ad = adlar.get(kayit, kayit)
        ne = f"“{ad}” kaydına görüşme yazdı."
        if olay == "kayit":
            ne = f"“{ad}” adlı {'aday' if tur == 'aday' else 'fırsat'} kaydını ekledi."
        elif olay == "durum" and asama:
            ne = f"“{ad}” adlı fırsatı “{ek}” aşamasına taşıdı."
        elif olay == "durum":
            ne = f"“{ad}” adlı adayın durumunu “{ek}” yaptı."
        satirlar.append(
            {
                "zaman": f"{tarih} {10 + sira % 8:02d}:{sira * 7 % 60:02d}:00",
                "kullanici": kullanicilar[yapan],
                "yapan_adi": ortaklar[yapan]["ad"],
                "eylem": "kayit-ekleme" if olay == "kayit" else "kayit-degisikligi",
                "ne": ne,
                "kayit_kodu": kayit,
                "kayit_adi": ad,
            }
        )
    for zaman, kullanici, eylem, ne, kayit_kodu, kayit_adi in PERSONEL_DENETIMI:
        satirlar.append(
            {
                "zaman": zaman,
                "kullanici": kullanici,
                "yapan_adi": frappe.db.get_value("User", kullanici, "full_name") or kullanici,
                "eylem": eylem,
                "ne": ne,
                "kayit_kodu": kayit_kodu,
                "kayit_adi": kayit_adi,
            }
        )
    return sorted(satirlar, key=lambda s: s["zaman"])


def _denetimi_ekle(kullanicilar: dict) -> None:
    for sira, s in enumerate(_denetim_satirlari(kullanicilar)):
        _adli_kayit(
            "SP CRM Denetim",
            f"DNT-{sira + 1:04d}",
            {
                "zaman": s["zaman"],
                "kullanici": s["kullanici"],
                "yapan_adi": s["yapan_adi"],
                "proje": genel_tohum.PROJE["kod"],
                "eylem": s["eylem"],
                "cumle": f"{s['yapan_adi']} {s['ne']}",
                "kayit_kodu": s["kayit_kodu"],
                "kayit_adi": s["kayit_adi"],
            },
        )


def _ekleri_ekle(kullanicilar: dict) -> None:
    for kod, tur, kayit, ad, icerik_turu, icerik, ekleyen, tarih in EKLER:
        if frappe.db.exists("SP CRM Ek", kod):
            continue
        baytlar = icerik.encode("utf-8")
        dosya = frappe.get_doc(
            {
                "doctype": "File",
                "file_name": ad,
                "content": baytlar,
                "is_private": 1,
                "attached_to_doctype": TABLOLAR[tur],
                "attached_to_name": _ad(tur, kayit),
            }
        ).insert()
        _adli_kayit(
            "SP CRM Ek",
            kod,
            {
                "kayit_turu": tur,
                "belge_turu": TABLOLAR[tur],
                "belge_adi": _ad(tur, kayit),
                "ad": ad,
                "tur": icerik_turu,
                "boyut": len(baytlar),
                "dosya": dosya.name,
                "ekleyen": kullanicilar[ekleyen],
                "tarih": tarih,
            },
        )


def _plani_hazirla(proje: str, plan_alanlari: dict) -> None:
    """Projenin örnek planını yazar. Abonelik projeye aittir. Dolu plana dokunmaz."""
    if not frappe.db.exists("SP CRM Abonelik", proje):
        frappe.get_doc({"doctype": "SP CRM Abonelik", "proje": proje, **plan_alanlari}).insert()
    elif not frappe.db.get_value("SP CRM Abonelik", proje, "plan_adi"):
        plan = frappe.get_doc("SP CRM Abonelik", proje)
        plan.update(plan_alanlari)
        plan.save()


def _aboneligi_hazirla() -> None:
    """Örnek planı ve örnek ödeme bildirimini yazar. Dolu plana dokunmaz."""
    proje = genel_tohum.PROJE["kod"]
    _plani_hazirla(proje, ABONELIK)
    _odemeleri_ekle(proje, ODEME_BILDIRIMLERI)


def _odemeleri_ekle(proje: str, odemeler: list) -> None:
    """Projenin örnek ödeme bildirimlerini yazar. Bildirim projesini taşır. Var olan bildirime dokunmaz."""
    for kod, odeme_tarihi, tutar, dekont, durum, bildiren, karar_veren, karar_tarihi in odemeler:
        _adli_kayit(
            "SP CRM Odeme Bildirimi",
            kod,
            {
                "proje": proje,
                "odeme_tarihi": odeme_tarihi,
                "tutar": tutar,
                "dekont_no": dekont,
                "durum": durum,
                "bildiren": bildiren,
                "bildiren_adi": frappe.db.get_value("User", bildiren, "full_name") or bildiren,
                "karar_veren": karar_veren,
                "karar_veren_adi": frappe.db.get_value("User", karar_veren, "full_name") or karar_veren,
                "karar_tarihi": karar_tarihi,
            },
        )


def _ikinci_projeyi_hazirla() -> None:
    """İkinci örnek projeyi kurar: iki kullanıcı, katalog, kur, e-posta ayarları ve abonelik.

    Böylece yerel sitede iki işletmenin ayarları yan yana görünür. Her işletme yalnız kendi ayarını görür.
    İşlev yeniden çalışınca zarar vermez. Var olan kullanıcıya ve dolu ayara dokunmaz.
    """
    proje = IKINCI_PROJE["kod"]
    if not frappe.db.exists("SP Proje", proje):
        frappe.get_doc({"doctype": "SP Proje", **IKINCI_PROJE}).insert()
    parola = os.environ.get("SP_ORNEK_PAROLA")
    for eposta, ad, soyad, rol, frappe_rolu, ortak_kodu in IKINCI_PROJE_KULLANICILARI:
        if not frappe.db.exists("User", eposta):
            frappe.get_doc(
                {
                    "doctype": "User",
                    "email": eposta,
                    "first_name": ad,
                    "last_name": soyad,
                    "send_welcome_email": 0,
                    "enabled": 1,
                }
            ).insert()
            if parola:
                update_password(eposta, parola)
        if not frappe.db.exists("SP Kullanici Profili", eposta):
            frappe.get_doc(
                {
                    "doctype": "SP Kullanici Profili",
                    "kullanici": eposta,
                    "rol": rol,
                    "proje": proje,
                    "ortak_kodu": ortak_kodu,
                }
            ).insert()
        _rol_ver(eposta, frappe_rolu)
    _urunleri_hazirla(proje, IKINCI_PROJE_URUNLERI)
    _kurlari_hazirla(proje, IKINCI_PROJE_KURLARI)
    _proje_epostasini_hazirla(proje, IKINCI_PROJE_EPOSTA_AYARLARI)
    _plani_hazirla(proje, IKINCI_PROJE_ABONELIGI)
    _odemeleri_ekle(proje, IKINCI_PROJE_ODEMELERI)
    for oncelik, dakika in IKINCI_PROJE_COZUM_SURELERI.items():
        if not frappe.db.exists("SP Destek SLA", {"proje": proje, "oncelik": oncelik}):
            frappe.get_doc(
                {"doctype": "SP Destek SLA", "proje": proje, "oncelik": oncelik, "etkin": 1, "cozum_dakika": dakika}
            ).insert()
    _ikinci_projenin_kayitlarini_ekle()


def _ikinci_projenin_kayitlarini_ekle() -> None:
    """İkinci projenin örnek kurumunu, kişisini ve fırsatını ekler. Kayıtların sahibi ikinci projenin ortağıdır."""
    sahip = IKINCI_PROJE_ORTAGI
    kurum_kodu, kurum_adi, sektor, sehir = IKINCI_PROJE_KURUMU
    if not _var("CRM Organization", kurum_kodu):
        if not frappe.db.exists("CRM Industry", sektor):
            frappe.get_doc({"doctype": "CRM Industry", "industry": sektor}).insert()
        frappe.get_doc(
            {
                "doctype": "CRM Organization",
                "organization_name": kurum_adi,
                "industry": sektor,
                "sp_sehir": sehir,
                "sp_sahip": sahip,
                "sp_kod": kurum_kodu,
            }
        ).insert()
    kisi_kodu, ad, unvan, telefon, eposta = IKINCI_PROJE_KISISI
    if not _var("Contact", kisi_kodu):
        ilk_ad, _, soyad = ad.partition(" ")
        frappe.get_doc(
            {
                "doctype": "Contact",
                "first_name": ilk_ad,
                "last_name": soyad,
                "designation": unvan,
                "company_name": _ad("kurum", kurum_kodu),
                "email_ids": [{"email_id": eposta, "is_primary": 1}],
                "phone_nos": [{"phone": telefon, "is_primary_mobile_no": 1}],
                "sp_sahip": sahip,
                "sp_kod": kisi_kodu,
            }
        ).insert()
    f = IKINCI_PROJE_FIRSATI
    if not _var("CRM Deal", f["kod"]):
        belge = frappe.get_doc(
            {
                "doctype": "CRM Deal",
                "organization": _ad("kurum", kurum_kodu),
                "contacts": [{"contact": _ad("kisi", kisi_kodu), "is_primary": 1}],
                "deal_value": f["tutar"],
                "status": frappe.db.get_value("CRM Deal Status", {"sp_kod": f["asama"]}, "name"),
                "expected_closure_date": f["kapanis"],
                "deal_owner": sahip,
                "sp_ad": f["ad"],
                "sp_ihtiyac": f["ihtiyac"],
                "sp_kod": f["kod"],
            }
        ).insert()
        _gecmise_tasi("CRM Deal", belge.name, f["kayit"])


def _sayaclari_ilerlet() -> None:
    """Sıradaki kod örnek kodlarla çakışmasın diye kod sayaçlarını ilerletir."""
    en_buyuk = {
        "ADY": len(ADAYLAR),
        "FRS": len(FIRSATLAR),
        "KRM": len(KURUMLAR),
        "KSI": len(KISILER),
        "GRV": len(GOREVLER),
        "NOT": len(NOTLAR),
        "HRK": len(HAREKETLER) + len(KISI_GORUSMELERI),
        "TKL": len(TEKLIFLER),
        "TLP": len(TALEPLER),
        "BLD": len(BILDIRIMLER),
        "DNT": len(HAREKETLER) + len(PERSONEL_DENETIMI),
        "EKL": len(EKLER),
        "ODM": len(ODEME_BILDIRIMLERI),
        "KLN": len(KULLANICI_KODLARI),
    }
    # "EPG" gönderim kodlarının sayacı ilerletilmez. Örnek veride gönderim yoktur.
    for onek, sayi in en_buyuk.items():
        seri = NamingSeries(f"{onek}-.####")
        if seri.get_current_value() < sayi:
            seri.update_counter(sayi)
