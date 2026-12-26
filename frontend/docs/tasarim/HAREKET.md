# Hareket sistemi

Bu belge frontend ekranlarındaki hareketin kurallarını yazar.
Kurallar 23 Aralık 2026 Çarşamba günü yazıldı.
Sahibin kalıcı hareket sözleşmesi bu belgenin üstündedir.
Bu belge sözleşmeyi gevşetmez, yalnız bu ürüne uygular.

## Hareket ne işe yarar?

Hareket kullanıcıya tek bir şey söyler: "Ekranda şu parça değişti."
Hareket süs değildir ve işi yavaşlatmaz.
Kullanıcı bir öğeye tıklar. Yeni içerik hemen görünür.
Hareket bu değişimi yalnız yumuşatır.

Eski sistemin kusuru şuydu.
Eski ve yeni içerik aynı anda ekranda duruyordu.
Yazılar üst üste biniyor ve kırpılıyordu.
Her liste satırı ve her kart sayfa açılınca kendiliğinden giriyordu.
Yeni sistem bu üç kusuru kuralla yasaklar.

## Süreler ve eğri

Bütün değerler `src/tasarim/tokenlar.ts` dosyasındaki `hareket` nesnesindedir.
CSS bu değerleri `--sp-sure-*`, `--sp-egri`, `--sp-gecikme-*` ve `--sp-mesafe-*` adlarıyla kullanır.
Kod `src/tasarim/hareket.ts` dosyasındaki `hareketSuresi` işlevini kullanır.
Ant Design aynı değerleri temadan alır.

Eğri tektir: `cubic-bezier(.65, 0, .35, 1)`.
Giriş ve çıkış aynı eğriyi kullanır.
Güçlü eğri `cubic-bezier(.76, 0, .24, 1)` yalnız gerekçesi yazılı bir yerde kullanılır.
Bugün ekranlarımız güçlü eğriyi kullanmaz.

| Süre  | Açılış | Kapanış | Nerede kullanılır                                       |
| ----- | ------ | ------- | ------------------------------------------------------- |
| Kısa  | 120 ms | 100 ms  | Üzerine gelme, basma ve seçim. Yalnız renk ve gölge.    |
| Orta  | 160 ms | 120 ms  | Yerinde değişen içerik, açılan bölüm, sekme başparmağı. |
| Uzun  | 220 ms | 160 ms  | Çekmece, pencere, alt sayfa ve AI çubuğu.               |

Bu sayıları şu nedenlerle seçtik.

- İnsan 100 milisaniyenin altındaki değişimi anlık görür. Kısa süre bu sınırın hemen üstündedir.
- İçerik değişimi 160 milisaniye sürer. Bu süre yumuşaklığı gösterir ama okumayı bekletmez.
- Katman yol alır. Bu yüzden katman biraz daha uzun sürer.
- Kapanış açılıştan kısadır. Kullanıcı giden şeyi beklemez.
- Hiçbir süre 240 milisaniyeyi geçmez. Eski sistemde sahne girişi 520 milisaniyeydi.

Gecikme varsayılan olarak sıfırdır. Tek gecikme şudur.

- Yükleniyor iskeleti 300 milisaniye bekler. Cevap bu süreden önce gelirse iskelet hiç görünmez.

Giren katman 8 piksel yol alır.
Yerinde değişen içerik ilk karede yüzde 40 belirginlikle başlar.
Böylece yeni içerik ilk karede okunur.

## Kalıplar

Yalnız bu kalıplar vardır. Kalıplar `src/tasarim/hareket.css` dosyasındadır.
Bileşen kalıbı `data-gecis` özniteliğiyle seçer. Bileşen kendi `@keyframes` kuralını yazmaz.

### 1. Yerinde değişim

Aynı yerde duran bir kayıt başka bir kayıtla değişir.
Örneğin kullanıcı listeden başka bir karar seçer.

1. Eski kayıt hemen gider.
2. Yeni kayıt hemen çizilir.
3. Yeni kayıt 160 milisaniyede belirginleşir. Yalnız saydamlık değişir.

Bu işi katalogdaki `Gecis` parçası yapar.
`Gecis` parçası `belir` kalıbını ve `--sp-sure-orta-acilis` süresini kullanır.
Yüzeyi (zemin, gölge, dolgu) `Gecis` parçasının `className` özelliğine verin.
Böylece yüzey yerinde kalır ve yalnız içerik değişir.
Yeni kayıt henüz yükleniyorsa `Gecis` eski yüksekliği tutar. Sayfa kısalıp uzamaz.
Giriş bitince hareket işareti kalkar. Gizlenip yeniden görünen içerik girişi tekrar oynamaz.

Bu bir metin ve anlam güncellemesidir.
Sahibin sözleşmesi metin güncellemesini bekletmeyi ve zorla soldurmayı istemez.
Bu yüzden eski kayıt çıkış hareketi oynamaz. Bu belge sözleşmeden ayrılmaz.

`Gecis` yalnız bir kaydın yerine başka bir kayıt geldiğinde kullanılır.
Bir parça akışta beliriyor ya da kayboluyorsa 2. kalıp kullanılır.

### 2. Akışta belirme ve kaybolma

Bir parça akışta belirir ya da kaybolur. Örneğin düğmeye basınca açılan küçük form.
Bu bir açılma ve kapanmadır. Sözleşme iki yönde de pozitif süre ister.

1. Belirirken yer hemen açılır. İçerik sonra 160 milisaniyede görünür olur.
2. Kaybolurken içerik 120 milisaniyede silikleşir. Yer sonra kapanır.

Bu işi katalogdaki `Acilir` parçası yapar. `Acilir` parçası `acilir` kalıbını kullanır.
Hareket bir CSS geçişidir. Kullanıcı vazgeçerse geçiş kaldığı yerden geri döner.
İçerik ağaçtan geçişin gerçek bitiş olayıyla kalkar. Zamanlayıcı kullanılmaz.
Parça kapanınca içerik hemen odaklanamaz olur ve ekran okuyucudan gizlenir.

### 3. Açılma ve kapanma

Bir bölüm açılır ya da kapanır. Örneğin ağaçtaki alt liste ve antd açılır paneli.

1. Açılırken yer hemen açılır. İçerik sonra 160 milisaniyede görünür olur.
2. Kapanırken içerik 120 milisaniyede silikleşir. Yer sonra hemen kapanır.

Yükseklik hareket etmez. Böylece yazı hiçbir karede kırpılmaz.
Tıklanan başlık yerinde kalır.
Kalıp: `acilir` ve `data-acik`. antd panelleri için uyarlama `hareket.css` içindedir.

### 4. Katman açılışı ve kapanışı

Çekmece, pencere, alt sayfa, açılan seçim listesi ve AI çubuğu bu kalıptadır.
Katman saydamlık ve 8 piksel kayma ile gelir. Aynı yolla gider.
Açılış 220, kapanış 160 milisaniyedir.
antd katmanları süreyi ve eğriyi temadan alır.
Kendi katmanımız `katman` kalıbını ve `data-acik` özniteliğini kullanır.
Kendi katmanımızın hareketi bir geçiştir. Kullanıcı hareket bitmeden vazgeçerse katman sıçramaz.
Katman kaldığı yerden geri döner.
Katman ağaçtan geçişin gerçek bitiş olayıyla kalkar. Zamanlayıcı kullanılmaz.

### 5. Sayfa değişimi

Sayfa değişince hareket yoktur. Yeni sayfa hemen çizilir.
Sayfadaki kart ve satırlar kendiliğinden girmez.

### 6. Basma ve üzerine gelme

Yalnız renk ve gölge değişir. Süre kısadır: 120 ve 100 milisaniye.
Öğenin kutusu, dolgusu ve dokunma alanı değişmez.

### 7. Sürükleme

Sürüklenen kart parmağı ya da fareyi gecikmesiz izler. Arada geçiş yoktur.
Bırakılan kart yeni yerine hemen oturur.
Hedef sütun rengini kısa süreyle değiştirir.

### 8. Yükleniyor

İskelet 300 milisaniye bekler, sonra görünür olur.
İçerik gelince iskelet hemen gider. İskelet ile içerik üst üste görünmez.
Ekran okuyucu "yükleniyor" durumunu hemen duyar. Bekleyen yalnız görüntüdür.

## Kesin kurallar

1. Aynı bölgenin iki okunur sürümü aynı anda görünmez. Yazı ve düğme üst üste çapraz solmaz.
2. Yazı taşıyan kutunun boyutu hareket etmez. `height`, `width`, `max-height` ve benzerleri geçmez.
3. Yer açılacaksa yer hemen açılır. Yazı hiçbir karede kırpılmaz.
4. Varsayılan olarak yalnız `opacity` ve `transform` hareket eder. Renk ve gölge yalnız geri bildirimdir.
5. `clip-path` hareket etmez.
6. Hızlı tıklamada son hedef hemen kazanır. Sıra oluşmaz ve eski kare kalmaz.
7. Odak, `aria-*` değerleri, adres ve veri hemen güncellenir. Hareket bunları bekletmez.
   Odak sessizce kaybolmaz. Odak çoğu zaman listededir ve orada kalır.
   Odak değişen içeriğin içindeyse yeni içeriğin başlığına geçer.
8. İlk çizimde hareket yoktur.
9. Hızlı cevapta iskelet parlamaz.
10. Kaydırma yeri ve tıklanan öğe yerinde kalır.
11. Kullanıcı az hareket isterse (`prefers-reduced-motion`) hiçbir hareket oynamaz.
12. `transition: all` yazılmaz. Geçen özellikler tek tek yazılır.
13. Süre ve eğri yalnız tokenlardan gelir. Her açılışın bir kapanışı vardır ve ikisi de pozitiftir.
14. Zamanlayıcıyla hareket taklit edilmez. Hareketin bitişi gerçek bitiş olayından öğrenilir.
15. Açılma ve kapanma iki yönde de pozitif sürelidir ve yarıda geri dönebilir.
16. `none` ve sıfır süre yalnız az hareket dalında yazılır.

## Süs hareketi

Süs hareketi bir durum geçişi değildir. İçerik taşımaz ve hiçbir işi bekletmez.
Süs hareketi de tokenları kullanır: eğri token eğrisidir, süre bir süre tokenından türer.
Süresi ölçeğin dışındadır. Bu yüzden her biri denetim betiğinde tek tek kayıtlıdır.
Az hareket tercihinde hiçbiri oynamaz.

| Süs hareketi                        | Süre                    | Neden ölçek dışı                         |
| ----------------------------------- | ----------------------- | ---------------------------------------- |
| AI karakterinin dalga ve kalp jesti | 660 ms, tek sefer       | Jest birkaç adımdır, kısa sürede okunmaz |
| AI karakterinin titreme jesti       | 330 ms, tek sefer       | Üç küçük sallanmadır                     |
| AI karakterinin baş, bakış ve göz döngüleri | 2,9 ile 6,8 saniye | Yavaş döngüdür, yalnız ilk 5 saniyede oynar |
| İskelet parıltısı                   | 1,3 saniyelik döngü     | Bekleyişi gösteren sürekli döngüdür      |
| Okunan kartın parıltısı (`parilti`) | 1,3 saniyelik döngü     | Yalnız kart okunurken geçer              |

Süre tokenı çarpılarak uzatılamaz. Denetim betiği çarpımı reddeder.
Yeni bir süs hareketi isterseniz önce ürün sahibine sorun, sonra betiğe gerekçesiyle kaydedin.

Sekme başparmağı da kayıtlı bir istisnadır. antd başparmağın yerini `left` ve `width` ile verir.
Başparmak yazı taşımaz. Süresi orta süredir (160 ms), eğrisi token eğrisidir.
Seçim grubunun kayan dolgusu istisna değildir. Dolgu yalnız yer değiştirir (`transform`).
antd dolgunun genişliğini de hareket ettirir. `hareket.css` bu hareketi kaldırır.

## Ant Design

- Tema bütün eğrileri varsayılan eğriye bağlar. Hızlı, orta ve yavaş süre kısa, orta ve uzun tokendir.
- Seçim listesi, açılır menü, ipucu ve pencere ölçeklenerek açılır. Uyarlama ölçeği kaldırır.
  Bu katmanlar saydamlık ve 8 piksel kayma ile açılır ve aynı yolla kapanır.
  Böylece listedeki seçenek açılırken de kendi boyundadır.
- Sekmelerde içerik geçişi kapalıdır. Yalnız başparmak kayar.
- Az hareket tercihinde antd hareketi tamamen kapanır.

## Kapılar

- `npm run denetim:hareket` kaynağı tarar. Yukarıdaki 2, 4, 5, 12, 13 ve 16. kuralları reddeder.
  Ortak dosya dışında `@keyframes` ve adlı `animation` yazılmasını da reddeder.
  Eski ve yeni içeriği üst üste gösterebilen araçları da reddeder.
  Örneğin view transition ve hareket kütüphaneleri reddedilir.
  Hareket bildiriminde hareket tokenı olmayan değişkeni reddeder.
  Yalnız `:hover` içinde tanımlı geçişi reddeder. Böyle geçişin dönüş yolu yoktur.
  Betikle yazılan hareketi ve tema dışındaki kütüphane hareket ayarını reddeder.
- İstisnalar betikte gerekçesiyle kayıtlıdır. Kullanılmayan istisna denetimi durdurur.
  Bugün altı istisna vardır.
  1. antd açılır panelinin basamaklı yüksekliği.
  2. Sekme başparmağı.
  3. Odak çizgisinin geçişsiz görünmesi.
  4. Tema değişimi.
  5. AI karakterinin süs döngüsü.
  6. İskeletin ve okunan kartın parıltısı.
- `src/katalog/Gecis/Gecis.test.tsx` 1, 6, 7 ve 8. kuralları sınar.
- `src/katalog/Gecis/Acilir.test.tsx` 15. kuralı sınar.
- `testler/e2e/hareket.spec.ts` gerçek tarayıcıda kareleri ölçer.
  Test karar ekranını ve CRM fırsat listesini Chromium ve WebKit ile açar.
  Test masaüstünde ve 320 pikselde çalışır. Az hareket tercihini de sınar.
- `testler/e2e/katmanlar-320x480.spec.ts` katmanları 320 × 480 pikselde (iPhone 4) ölçer.
  Test çekmeceyi, pencereyi, alt sayfayı ve seçim listesini iki temada açar.
  Katman ekrana sığmalıdır. Düğmeler en az 44, yazı en az 14 piksel olmalıdır.
- Ölçüm aracı `testler/olcum/hareket.olcum.ts` dosyasıdır. Kabul testi değildir, sayı ve kare toplar.

## Ölçüm: önce ve sonra

Ölçüm karar ekranında yapıldı. Tarayıcı Chromium, genişlik 1440 pikseldi.
Kullanıcı dört kez hızlıca tıkladı. Tıklamalar arası 70 milisaniyeydi.

| Ölçü                                   | Önce            | Sonra    |
| -------------------------------------- | --------------- | -------- |
| İki başlığın birlikte göründüğü kare   | 33              | 0        |
| İki ana düğmenin birlikte göründüğü kare | 12            | 0        |
| Yazının kırpıldığı kare                | 34              | 0        |
| Bir karede süren en çok animasyon      | 19              | 1        |
| Hareket eden özellikler                | kırpma ve kayma | saydamlık |
| Eylem satırının en büyük sapması       | 32 piksel       | 0 piksel |
| Son tıklamadan durulmaya kadar süre    | 640 ms          | 138 ms   |

Aynı tıklamanın aynı anındaki kareler `docs/tasarim/kanit/hareket/` klasöründedir.
