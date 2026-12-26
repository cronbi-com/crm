# Bugün ve Genel özet sayfalarının tasarım notu

Bu not iki sayfanın tasarım kararlarını anlatır. Karar 23 Aralık 2026 Çarşamba günü yazıldı.

## Eski sayfada ne yanlıştı?

- Sayfanın adı "Bugün" idi. İçerik ise ayın hakediş özetiydi.
- Kullanıcı o gün ne yapacağını sayfadan öğrenemiyordu.
- Koyu kart dardı. Başlık her satıra tek kelime düşüyordu.
- Olay listesinde metin kesiliyordu.
- Kartların boyları birbirini tutmuyordu. Sağ sütunun yarısı boş kalıyordu.

Yeni tasarım bu hataları şöyle önler:

- Her sayfa tek soruya cevap verir. Soru sayfanın başında yazar.
- İçerik kart mozaiği değildir. İçerik aynı yapıdaki satırlardan oluşur.
- Metin kesilmez. Uzun metin kelime arasından alt satıra geçer.
- İki sütun yalnız iki sütun da doluysa kurulur.
- Dar koyu kart yoktur. Başlıklar bütün genişliği kullanır.

## İki sayfa, iki soru

| Sayfa | Soru | İçerik |
| --- | --- | --- |
| Genel özet | İş nasıl gidiyor? | Seçilen dönemin rakamları, grafikleri ve hakediş özeti. |
| Bugün | Bugün ne yapmalıyım? | Bugünün işleri. Rapor değildir. |

Menüde ilk öğe "Genel özet", ikinci öğe "Bugün" olur. Kullanıcı giriş yapınca "Genel özet" açılır.
Sayfanın eski adı "Dashboard" idi. Adresi `/dashboard` olarak kaldı. Eski adla yapılan sayfa araması da bu sayfayı bulur.

## Bilgi sırası

### Bugün

1. Gün başlığı: tarih, bir özet cümlesi ve en çok bir ana düğme.
2. "Önce bunlar": geciken ve kullanıcıya ait işler.
3. "Bugünün işleri": saatli işler önce, saatsiz işler sonra gelir.
4. "Yanıt bekleyenler": kullanıcının cevabını bekleyen işler.
5. "Yeni gelenler": önceki iş gününden beri gelen kayıtlar.
6. "Bugün para": role göre bugünün ve bu haftanın para bilgisi.
7. Gün boşsa sakin bir boş durum çıkar. Boş durum sıradaki işi söyler.

Hangi bölümün görüneceğine backend karar verir. Her cümleyi ve her sayıyı backend yazar.

### Genel özet

1. Başlık, dönem seçimi ve dönemin özet cümlesi.
2. Ana rakamlar: her rakamın önceki döneme göre değişimi ve bir cümlesi vardır.
3. Grafikler: her grafiğin bir özet cümlesi ve bir tablosu vardır.
4. "Hakediş": ödenecek tutar, şirkete kalan, türlere göre dağılım, ay kapanışı ve bekleyen kararlar.

Dönem adreste durur: `?donem=bu-ay`. Her rakam, özetlediği listeye ya da rapora bağlanır.

## Satırın yapısı

Bütün iş satırları aynı yapıdadır. İki sayfa da aynı satır parçasını kullanır.

| Parça | Ne söyler? | Örnek |
| --- | --- | --- |
| Saat | İşin saati. Yalnız "Bugünün işleri" bölümünde vardır. | 10:30 |
| Başlık | İşin ne olduğunu söyler. | Fiyat listesini gönderin. |
| Kayıt | İşin hangi kayda ait olduğunu söyler. | Görev, Mehmet Öztürk |
| Durum | İşin ne kadar geciktiğini ya da neyi beklediğini söyler. | 2 gün gecikti. |
| Ok | Satırın tek bağlantısını gösterir. | |

- Satırın tamamı tek bağlantıdır. Satırın en az yüksekliği dokunma alanı kadardır.
- Durum yalnız renkle anlatılmaz. Durumun bir simgesi ve bir cümlesi vardır.
- Bir bölüm en çok 7 satır gösterir. Fazlası için süzülmüş listeye giden bağlantı vardır.

## Yerleşim

| Genişlik | Bugün | Genel özet |
| --- | --- | --- |
| 320 px | Tek sütun. Durum cümlesi kaydın altına iner. | Rakamlar tek sütun. Grafikler alt alta. |
| 390 px | Tek sütun. | Rakamlar tek sütun. Grafikler alt alta. |
| 768 px | Tek sütun. Durum cümlesi satırın sağına geçer. | Rakamlar 2 ya da 3 sütun. Grafikler alt alta. |
| 1280 px | İki sütun. Solda işler, sağda gelenler ve para. | Rakamlar 3 ya da 4 sütun. Grafikler iki sütun. |
| 1440 px | 1280 px ile aynı. İçerik en çok 1200 px olur. | 1280 px ile aynı. |

- Kırılma noktasını içeriğin genişliği belirler. Bu yüzden kapsayıcı sorgusu (container query) kullanılır.
- Bugün sayfasında sağ sütunun bölümü yoksa sayfa tek sütun kalır. Böylece yarı boş sütun olmaz.
- Telefonda sıra yukarıdaki bilgi sırasıdır.
- Tablo kendi kabında yatay kayar. Sayfa yatay kaymaz.

## Yoğunluk ve boşluk

- Bölümler arasında `--sp-bolum-arasi` boşluğu vardır.
- Bölümün başlığı ile satırları arasında `--sp-bosluk-b3` boşluğu vardır.
- Satırın iç boşluğu `--sp-bosluk-b3` ve `--sp-bosluk-b4` değerleridir.
- Bir bölümün satırları tek bir beyaz yüzeyde durur. Satırları ince çizgi ayırır.
- Yüzeyin içinde ikinci bir kutu yoktur. Renkli kenar çizgisi yoktur.
- Ana rakamlar tek yüzeyde durur. Hücreleri ince çizgi ayırır. Böylece boylar eşit kalır.
- Gövde metni 16 px, yardımcı metin 14 px olur. Metin sığsın diye küçültülmez.
- Renklerin hepsi tasarım tokenıdır. Sabit renk yazılmaz.

## Boş, yükleniyor ve hata durumları

- Her bölüm kendi isteğini yapar. Bir bölüm hata verirse yalnız o bölüm hata gösterir.
- Hata veren bölümde "Tekrar deneyin" düğmesi vardır. Öteki bölümler çalışmaya devam eder.
- Yükleme iskeleti yalnız cevap gecikirse görünür. Hızlı cevapta ekran titremez.
- Boş bölüm tek cümle gösterir. Örneğin "Geciken işiniz yok."
- Günün hiç işi yoksa sayfa sakin bir boş durum gösterir. Boş durum sıradaki işi adıyla söyler.
- Grafiğin verisi yoksa grafik çizilmez. Yerine backend'in boş cümlesi yazılır.

## İlk ekran: 320 × 480 piksel

İlk kabul ekranı 320 × 480 pikseldir. Alt sekmeler bu ekranın 64 pikselini alır.
Sayfanın en önemli içeriği kaydırmadan görünür.

- "Bugün" sayfasında başlık, özet cümlesi ve tek ana düğme ilk ekrandadır.
- Genel özet sayfasında başlık, özet cümlesi ve dönem seçimi ilk ekrandadır.
- Telefonda tarih, soru ve asistanın gördüğü kapsam ana içeriğin altına iner.
- Telefonda özet cümlesi 16 piksel ve kalındır. Başlık ile özet arası 8 pikseldir.
- Masaüstünde tarih başlığın üstünde, soru ve kapsam başlığın altında durur.

Ölçüm 23 Aralık 2026 Çarşamba günü izole Chromium ile yapıldı. Tema açık temadır.

| Ölçü | 320 × 480 | 1440 × 900 |
| --- | --- | --- |
| Sayfa kenarı, sol ve sağ | 16 px ve 16 px | 32 px ve 32 px |
| Bölümler arası boşluk | 32 px | 48 px |
| Yapışık üst satır | 60 px | 78 px |
| Sabit alt çubuk | 64 px | 0 px |
| "Bugün": özet cümlesinin alt kenarı | 196 px, sahip | 397 px |
| "Bugün": ana düğmenin alt kenarı | 248 px, sahip. Sınır 416 px | 394 px |
| Genel özet: dönem seçiminin alt kenarı | 228 px. Sınır 416 px | 422 px |
| En küçük yazı | 14 px | 14 px |
| 44 pikselden küçük dokunma hedefi | 0 adet | 0 adet |
| Sayfanın yatay taşması | 0 px | 0 px |

Telefon sayıları kabuk yeniden kurulduktan sonra ölçüldü. Kabuğun kuralları `KABUK-320.md` belgesindedir.
Örnek veri şeridi 60 piksel, kabuğun üst satırı 60 piksel tutar. Şerit sayfayla kayar, üst satır yapışıktır.
Ekran adı üst satırda yazar. Sayfanın `h1` başlığı aynı adı ikinci kez çizmez.
Gerçek backend ile örnek veri şeridi çıkmaz. O zaman ilk ekranda 60 piksel daha yer kalır.

## Yapay zekâ yüzeyi

- Yapay zekâ düğmesi yalnız backend'in açıklayabildiği kayıtta çizilir. Kaydı backend verir.
- Açıklanabilen kayıtlar şunlardır: karar, ay kapanışı, ödeme talebi ve hakediş ayı.
- Düğme katalogdaki ana düğmedir. Üç eylem açar: "Açıklayın", "Asistana sorun", "Rapor oluşturun".
- "Bugün" sayfasında düğme satırın sonundadır. Düğme satırın bağlantısının dışındadır.
- Genel özet sayfasında düğme "Hakediş" başlığının sağındadır. Karar satırlarında da düğme vardır.
- Görev, destek talebi, aday ve fırsat satırlarında düğme yoktur. Backend bu kayıtları henüz açıklamaz.
- Satış rakamlarında da düğme yoktur. Ekran cevap veremeyeceği bir eylem sunmaz.
- Verinin kaynağı dürüstçe işaretlenir: örnek veri "örnek", backend hesabı "kural" olur.
- Asistan çubuğu sayfanın kapsamını görür. Kapsam çubuğu bunu kullanıcıya söyler.

## Adresler ve menü

| Sayfa | Adres kimliği | Uygulamadaki adres | Yönetim panelindeki adres |
| --- | --- | --- | --- |
| Genel özet | `dashboard` | `/dashboard` | `<ortaklık kökü>/dashboard` |
| Bugün | `bugun` | `/` | `<ortaklık kökü>` |

- İki sayfa aynı özellik klasöründedir: `src/ozellik/bugun`.
- "Bugün" sayfasının adresi değişmedi. Eski bağlantılar çalışır.
- Kullanıcı giriş yapınca Genel özet açılır. Kullanıcı belli bir sayfa istediyse o sayfa açılır.
- Eski `/yonetim` adresi Genel özet sayfasına yönlenir.
- Modülde iki sayfa da ortaklık kökünün altındadır. Modül bu kök verilmezse iki sayfayı çizmez.
- Satış ekranlarını gören kişinin telefon sekmeleri şunlardır: "Bugün", "Adaylar", "Fırsatlar" ve "Daha fazla".
- "Genel özet" telefonda "Daha fazla" listesinin ilk öğesidir.

## Hareket

Bu sayfalar yeni geçiş eklemez. Hareket sistemi ayrı bir işte yeniden kuruluyor.
Sayfalar yalnız katalog parçalarının kendi hareketini kullanır.
