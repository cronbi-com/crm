# 4. Test ve kalite planı

Bu belge test önce ve mobil öncelikli çalışma düzenini anlatır. Kurallar hem sunucu hem ön yüz için geçerlidir.

Belge 18 Kasım 2026 Çarşamba günü yazıldı.

## Test önce çalışma düzeni

"Test önce" şu demektir: Kod yazılmadan önce test yazılır. Test önce başarısız olur. Sonra kod yazılır ve test geçer.

Her yeni davranış şu sırayla yapılır:

1. Kabul ölçütü yalın bir cümleyle yazılır.
2. Ölçütü sınayan test yazılır.
3. Test çalıştırılır. Testin başarısız olduğu görülür ve kaydedilir.
4. En küçük kod yazılır. Test geçer.
5. Kod sadeleştirilir. Testler yine geçer.

Hata düzeltmesinde de aynı sıra izlenir. Önce hatayı yakalayan test yazılır.

## Test katmanları

| Katman | Ne sınanır | Araç adayı |
|---|---|---|
| Hesap motoru | Bloklar ve hesap hattı | `pytest` |
| Özellik testi | Rastgele girdide kuralların bozulmaması | `hypothesis` |
| Altın kayıt | 19ekim simülasyonunun birebir sonucu | `pytest` |
| Frappe bütünleşme | Kanca, yetki, ay kapanışı | Frappe test sınıfları |
| API sözleşmesi | API'nin belgesine uyması | `schemathesis` |
| Ön yüz görünüm modeli | Ekran mantığı | `vitest` |
| Ön yüz bileşeni | Bileşenin davranışı | Testing Library |
| Uçtan uca | Gerçek kullanıcı yolculuğu | Playwright |
| Erişilebilirlik | Kontrast, etiket, klavye | `axe-core` ve özel kontrast testi |

Araç adayları TradeHub depolarındaki mevcut araçlarla karşılaştırılır. Depoda aynı işi yapan araç varsa o kullanılır.

## Altın kayıt testi

Altın kayıt testi sistemin doğru cevap anahtarıdır.

- Girdi: 19ekim simülasyon verisi, yani `veri2.json` dosyası.
- Beklenen sonuç: `plan2_hakedis.csv` dosyası.
- Kabul: Her satır kuruşu kuruşuna eşleşir.

Kurallar değişince beklenen sonuç da değişir. Bu durumda yeni beklenen sonuç senaryo ekranından üretilir. Murat Bey farkı onaylar. Onaysız beklenen sonuç değiştirilmez.

## Özellik testleri

Bu kurallar her rastgele girdide doğru olmalıdır:

1. Hakediş hiçbir zaman eksi olmaz. Geri alma ayrı ters kayıttır.
2. İki kişiye bölünen pay, tek kişinin alacağı paydan büyük olmaz.
3. Aynı olay iki kez gelirse sonuç değişmez.
4. Olayların geliş sırası değişse de ay kapanışı sonucu değişmez.
5. Bir kural sürümü yayınlandıktan sonra eski aylar değişmez.

## Mobil öncelikli test sırası

Her ekran şu sırayla sınanır:

1. 320 CSS piksel genişlik,
2. 360, 375 ve 390 CSS piksel,
3. yatay telefon,
4. tablet,
5. dizüstü ve masaüstü, 1024 × 768 dahil.

Bir ekran 320 piksel kabulünü geçmeden geniş ekran işine geçilmez.

Her genişlikte şunlar sınanır:

- sayfada yatay taşma yoktur,
- tablo yalnız kendi kutusunda kayar,
- metin en az 14 CSS piksel, gövde metni en az 16 CSS piksel olur,
- dokunma alanı en az 44 × 44 CSS piksel olur,
- sanal klavye açılınca ana düğme görünür kalır,
- telefon çevrilince form verisi ve odak kaybolmaz.

## Tarayıcı kapsamı

- Chromium ve WebKit otomatik test edilir.
- Firefox kullanıcı kararıyla test edilmez.
- Gerçek iPhone Safari ve gerçek Android kontrolü emülasyondan ayrı raporlanır.

## Kontrast testi

Kullanıcı kararıyla kontrast, erişilebilirlik alt sınırının üstünde tutulur. Amaç her kullanıcının ekranı ilk bakışta anlamasıdır.

| Öğe | En düşük oran |
|---|---|
| Gövde metni | 7:1 |
| Büyük başlık | 4,5:1 |
| Düğme ve alan kenarı | 3:1 |
| Koyu bölümdeki metin | 7:1 |

Test her tema bölgesinde ayrı çalışır. Açık bölüm ve koyu bölüm ayrı ölçülür. Oran altında kalan renk testi başarısız yapar.

## Odak testi

Kullanıcının kesin kuralına göre öğeyi çevreleyen odak halkası yasaktır.

- Öğenin çevresini saran çizgi testi başarısız yapar.
- Klavye odağı hiç görünmüyorsa test yine başarısız olur.
- Görünür odak modu yalnız Tab ve Shift+Tab ile açılır.

## Hareket testi

- Geçişler merkezi hareket tokenlarını kullanır. Varsayılan eğri `cubic-bezier(.65, 0, .35, 1)` olur.
- Kullanıcı hareketi azaltmayı seçtiyse geçiş kapanır.
- Durum değişikliği animasyonu beklemeden hemen yazılır.

## Okur denemesi

Otomatik test anlaşılırlığı ölçemez. Bu yüzden gerçek okur denemesi yapılır.

### Bir bakış denemesi

Bu deneme Murat Bey için yapılır.

1. Kişiye ekran 5 saniye gösterilir.
2. Ekran kapanır.
3. Kişiye üç soru sorulur: "Bu ay ne kadar ödeyeceksiniz? Ne zaman ödeyeceksiniz? Sizden ne bekleniyor?"
4. Üç soru da doğru cevaplanırsa ekran geçer.

### Görev denemesi

Bu deneme okurken desteğe ihtiyaç duyan bir kişiyle yapılır.

1. Kişiye tek bir görev verilir. Örneğin "Bu ayki hakedişinizin neden bu tutar olduğunu bulun."
2. Kişi yardım almadan dener.
3. Kişi "anladım" ya da "anlamadım" der.
4. "Anlamadım" cevabı ekranın yeniden yazılmasını gerektirir.

Deneme sonuçları tarih, ekran ve sonuçla kaydedilir. Deneme yapılmadıysa raporda "Gerçek okurla denenmedi." yazılır.

## Kanıt kaydı

Her teslimde şunlar kaydedilir:

- çalıştırılan komutlar,
- tarayıcı, işletim sistemi, ekran genişliği ve giriş türü,
- ekran görüntüsü, fark görüntüsü ve iz kaydı,
- her kontrolün durumu: `pass`, `fail`, `not_run` ya da `not_applicable`.

Çalışmayan kontrol geçmiş gibi gösterilmez.
