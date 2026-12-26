# Telefon kabuğu ve katmanlar: 320 × 480 piksel

Bu belge telefon kabuğunun ve açılan katmanların kurallarını yazar.
Kurallar 23 Aralık 2026 Çarşamba günü yazıldı.
İlk kabul ekranı iPhone 4 ekranıdır: 320 × 480 CSS piksel.

## Eski ekranda ne yanlıştı?

Ekran ölçümü şu kusurları buldu.

- Sayfanın içeriği ilk ekrana girmiyordu. İlk içerik bloğu ortalama 321. pikselde başlıyordu.
- Ekran adı iki kez yazıyordu: kabuğun satırında ve sayfanın başlığında.
- Yapışık çubuklar ekranın yüzde 37'sini alıyordu.
- Açılan seçim listesi ekrandan taşıyor ve kendi kutusunu örtüyordu.
- Beş çekmecenin kapatma düğmesi 26 pikseldi.
- Form çekmecesinin ana düğmesi ekranın altında kalıyordu.
- Sekmeler ve süzgeç dar ekrana sığmıyor, son seçenek kesiliyordu.

## Üst satır

Kabuğun üstünde tek satır vardır. Satır yapışıktır.

| Parça | Yeri | Ne yapar? |
| --- | --- | --- |
| Ekran adı | Solda | Kullanıcıya nerede olduğunu söyler. |
| Kayıt araması | Asistan girişinin solunda | Kayıt aramasını tek dokunuşla açar. Yalnız simge görünür. |
| Asistan girişi | Sağda | Asistanı tek dokunuşla açar. |
| Rol | Geniş satırda ortada | Dar ekranda "Daha fazla" sayfasında yazar. |

- Ekran adı yalnız bu satırda görünür.
- Sayfanın `h1` başlığı aynı adı taşıyorsa ekranda ikinci kez çizilmez.
- `h1` sayfada kalır. Ekran okuyucu onu okur.
- Sayfanın başlığı farklıysa görünür kalır. Örneğin kaydın adı farklıdır.
- Asistan girişinde karakter ve "Asistan" yazısı vardır. Düğmenin adı da "Asistan" sözüdür.
- Uzun ekran adı kelime arasından alt satıra geçer. Ad kesilmez.

Bu işi `useKabukBasligi` kancası yapar. Kabuk adı verir, `SayfaBasligi` parçası okur.
Masaüstü kabuğu ve panel modülü ad vermez. Orada sayfa başlığı değişmez.

## Alt menü

Alt menüde dört yer vardır. Hazır sıra "Bugün, Adaylar, Fırsatlar, Daha fazla" olur.
Ortadaki artı düğmesi hızlı kaydı açar. Düğme 48 pikseldir ve yalnız aday ekleyebilen kullanıcıda görünür.

- "Bugün" ilk yerde, "Daha fazla" son yerde kalır.
- 2. ve 3. yeri kullanıcı seçer. Ayar "Daha fazla" sayfasının sonundadır.
- Ayar yalnız kullanıcının açabildiği ekranları listeler. Seçim kullanıcının hesabında durur.
- Kullanıcı öteki yerdeki ekranı seçerse iki ekran yer değiştirir.
- Panele gömülü modülde ve masaüstünde alt menü yoktur. Orada ayar da görünmez.
- Hazır Frappe CRM sitesinde seçimi saklayacak yer yoktur. O kurulumda ayar görünmez.

## Sayfa başlığı

Telefon kabuğunda sayfa başlığı yoğun biçimdedir.

- Soru cümlesi gövde boyundadır: 16 piksel.
- Kapsam çubuğu tek satırlık düz yazıdır. Yazı 14 pikseldir.
- Ekran adı kapsam çubuğunda ikinci kez yazmaz. Ad listede kalır, ekran okuyucu okur.
- Kaldırılabilen süzgeç hap olarak kalır. Düğmesinin dokunma alanı 44 pikseldir.
- "Geri dönün" bağlantısının dokunma alanı 44 pikseldir. Bağlantı yerleşimde yazı kadar yer tutar.
- Başlık yalnız ekranda kırpılır. Yazdırılan sayfada kabuğun üst satırı basılmaz, başlık görünür.

## Örnek veri şeridi

Şerit yalnız örnek veri açıkken vardır. Dar ekranda tek satırlık yer tutar.

- Cümle kısalmaz ve gizlenmez: "Bu ekranda örnek veri var. Sayılar gerçek değildir."
- Rol seçimi yalnız geliştirmede vardır. Dar ekranda kare bir düğmeye iner.
- 320 pikselde şerit 110 piksel yerine 60 piksel tutar.

## Kısa ekran

Kullanıcı telefonu yatay tutarsa yükseklik azalır. Eşik 420 pikseldir.

- Üst satırın dolgusu kalkar. Satır dokunma alanı kadardır.
- Alt sekmelerde ikon ve ad yan yana durur. Sekmeler 48 piksel olur.
- Asistan girişi düz durur. Girişin kenarı ve gölgesi yoktur.
- Alt sayfa bütün yüksekliği kullanır.

## Katman sözleşmesi

Bütün çekmeceler ve alt sayfalar aynı yerleşimi kullanır.
Kurallar tek dosyadadır: `src/tasarim/katman.css`. Bileşen bu değerleri yeniden yazmaz.

1. Başlıkta ad solda, kapatma düğmesi sağdadır.
2. Kapatma düğmesinin dokunma alanı en az 44 pikseldir.
3. Gövde kendi içinde kayar. Başlık ve alt alan yerinde kalır.
4. Ana düğme alt alandadır ve kaydırmadan görünür.
5. İç kenar tek değerdir: `--katman-kenari`. Telefonda sayfa kenarıyla aynıdır, 16 pikseldir.
6. İçeriğe göre boylanan alt sayfa en çok ekranın yüzde 88'ini kaplar.
7. Alt sayfa güvenli alanı hesaba katar. Çentik ve ana ekran çizgisi içeriği örtmez.
8. Ekran klavyesi açılınca alt sayfa klavyenin üstünde kalır.

Telefon ve masaüstü değerleri tek eşikte değişir: `yerlesim.masaustuEsigi`, 1024 piksel.
Kabuk da aynı tokenı kullanır. Değerleri `cssDegiskenleri.ts` üretir, stil dosyasına eşik yazılmaz.
Çekmecenin yeri ve boyu hareket etmez. Yalnız açılış ve kapanış hareketi oynar.

### Form çekmecesi

Form çekmecesinde gönder düğmesi alt alandadır.
`SemaForm` parçası `gonderYeri="disari"` alınca düğme çizmez. Düğmeyi çekmece çizer.
Sunucunun hata cümlesi düğmenin üstünde görünür.

Kullanıcı eksik alanla gönderirse form şunları yapar.

1. Form ilk hatalı alanı gövdenin görünen yerine getirir.
2. Form odağı o alana taşır.
3. Form özet cümlesini ekran okuyucuya duyurur. Örneğin "Form gönderilmedi. 2 alanı düzeltin."

Alanda Enter tuşu formu bir kez gönderir.

### Ekran klavyesi

Klavyenin kapladığı yüksekliği `src/tasarim/gorunenAlan.ts` ölçer.
Değer yalnız açık alt sayfaya yazılır: `--klavye-payi`. Belgenin köküne yazılmaz.

- Klavyenin açık olduğuna büyütmeden bağımsız karar verilir. Parmakla büyütme klavye değildir.
- iOS görünen alanı kaydırınca pay sürekli azalır. Pay sıfıra atlamaz.
- Büyütme varken klavye açılırsa pay kaybolmaz.
- Değer yuvarlanır ve yalnız değişince yazılır.

Klavyenin üstünde 240 pikselden az yer kalırsa alan kısadır. Örneğin yatay telefonda böyledir.
Başlık ve alt alan o zaman gövdeyle birlikte kayar. Kullanıcı yazdığı alanı görür.
Ana düğme formun sonundadır ve kaydırınca gelir.

Gerçek iOS ve Android klavyesiyle denenmedi. Testler görünen alanı taklit eder.

## Alt eylem çubuğu

Uzun formda ve kayıt sayfasında geri bağlantısı ve ana düğme telefonda altta sabit durur.

1. Çubuğu `ozellik/crm/ortak/altCubuk/AltEylemCubugu.tsx` içindeki `AltCubukluSayfa` çizer.
2. Sayfa ana düğmesini `SabitAnaEylem` ile sarar. Düğme telefonda çubuğa taşınır, sayfada ikinci kez çizilmez.
3. Çubuk alt sekmelerin üstüne yapışır. Panele gömülü modülde ekranın en altındadır.
4. Yükseklik 420 pikseli geçmezse çubuk yapışmaz. İçerik bu ekranda örtülmez.
5. Yükseklik 421 ile 500 piksel arasındaysa alt sekmeler yerini çubuğa bırakır.
   Böylece çubuklar ekranın yüzde 30'unu geçmez.
6. Masaüstünde çubuk yoktur. Geri bağlantısı başlığın üstündedir.

## Hızlı kayıt ekranı

Ekran `ozellik/crm/saha/` klasöründedir. Telefonda bütün ekranı kaplar, alt menü görünmez.

- Bir ekranda tek soru ve altta tek ana düğme vardır.
- Kutu görünen alana oturur. Klavye açılınca ana düğme klavyenin üstünde kalır.
- Dokunma alanı en az 48 piksel, yazı en az 16 pikseldir.
- Klavye açıkken alan kısaysa üst satır gizlenir. Soru ve yazılan alan kalır.
- Yazılan her şey cihazda saklanır. Geri dönmek ve sayfayı yenilemek yazılanı silmez.
- Karttan dolan alanın altında "Karttan okundu." yazar. Kişinin yazdığı alan değişmez.

## Telefondaki araç düğmeleri

Liste sayfasındaki düğmeler ne yaptığını yazıyla söyler: "Bulun", "Filtre", "Ayarlayın" ve "Ekleyin".
Tam ad ekran okuyucuda kalır. Örneğin "Ekleyin" düğmesinin tam adı "Yeni aday ekleyin" olur.

## Açılan seçim listesi

Liste açılmadan önce boş yer ölçülür. Hesap `acilirYerlesimi.ts` dosyasındadır.
Ölçü gerçek listeden gelir. Satır farede 44, parmakla kullanılan ekranda 48 pikseldir.
Liste açılınca gerçek satır boyu ve içerik yüksekliği okunur.
Seçenekler sonradan gelirse ya da süzülürse liste yeniden ölçülür.
Ekranın boyu değişirse ya da sayfa kayarsa liste yeniden yerleşir.

1. Önce yapışık çubukların arasındaki bant denenir. Liste çubukları örtmez.
2. Bantta dört seçeneklik yer yoksa ekranın tamamı kullanılır. Liste o zaman bir çubuğun üstüne açılabilir.
3. Liste yerin çok olduğu yöne açılır. Liste kendi kutusunu örtmez.
4. Fazla seçenek listenin içinde kayar.
5. Liste kayıyorsa son görünen seçenek yarım çizilir. Böylece listenin devam ettiği görünür.

Kabuğun yapışık çubukları `data-kabuk-cubugu` özniteliğini taşır.
Klavye odağı da bu özniteliği kullanır. Odaklanan öğe çubukların altında kalmaz.
Çubukların kapladığı yeri `src/tasarim/odak/kaydirmaPayi.ts` ölçer ve belgenin köküne yazar.
Pay kalıcı değildir. Yalnız odaklanan öğe ekrana getirilirken yazılıdır.
Kalıcı pay çubuğun içindeki denetimi bozar: denetim odak alınca sayfa zıplar.
İşletim sisteminin açılır listesi kullanılmaz.

## Sekmeler ve seçim grubu

Seçenekler kabına sığmazsa alt satıra geçer. Yazı küçülmez ve seçenek kesilmez.
Ölçümü `useSarma` kancası yapar.

- Kanca metnin kendi genişliğini ölçer. Esnemiş kutunun genişliğini ölçmez.
- Karar sınırda gidip gelmez. Sarılı şerit ancak 8 piksel boşluk kalınca açılır.
- Seçenekler değişince ve yazı tipi yüklenince şerit yeniden ölçülür.

- Seçim grubu her genişlikte böyledir.
- Sekmeler telefon yerleşiminde böyledir. Masaüstünde antd'nin "daha fazla" listesi sürer.
- Sarılı şeritte kayan dolgu yoktur. Seçili seçeneği kendi zemini gösterir.

## Masaüstünde sıkışık bağlantılar

Tablo ve liste satırındaki bağlantının yazısı 19 ile 24 piksel arasındadır.
Dokunma alanı sözde öğeyle 44 piksele çıkar. Yerleşim oynamaz.

Cümlenin içindeki bağlantı bu kuralın dışındadır (WCAG 2.2, hedef boyutu, satır içi istisnası).

## Ölçüm

Ölçüm 23 Aralık 2026 Çarşamba günü izole Chromium ile yapıldı. Ekran 320 × 480 pikseldi.
İlk içeriğin yeri örnek veri şeridi yokken ölçüldü. Kabuklu 104 ekranın hepsi ölçüldü.
Aydınlık ve karanlık temada sayılar aynıdır.
İlk içeriği 200. pikselden sonra başlayan üç ekran şunlardır: 208, 220 ve 240 piksel.

| Ölçü | Önce | Sonra |
| --- | --- | --- |
| İlk içerik bloğunun başladığı yer, ortanca | 321 px | 164 px |
| İlk içerik bloğunun başladığı yer, en kötü | 452 px | 240 px |
| Çubuklardan sonra içeriğe kalan pay, ortanca | yüzde 63,2 | yüzde 74,2 |
| İlk içeriği 200. pikselden sonra başlayan ekran | 99 | 3 |
| Ekran adının iki kez göründüğü ekran | 103 | 0 |
| Örnek veri şeridinin yüksekliği | 110 px | 60 px |
| Ekrandan taşan ya da kutusunu örten seçim listesi, 21 ekranda | 10 | 0 |
| 44 pikselden küçük kapatma düğmesi, 48 katmanda | 35 | 0 |
| Ana düğmesi ekranın altında kalan form çekmecesi, 14 çekmecede | 11 | 0 |
| Seçeneği kesilen sekme şeridi | 2 | 0 |
| Ölçek dışı boşluk | 25 | 0 |
| Yatay telefonda (480 × 320) içeriğe kalan pay | yüzde 44,8 | yüzde 71,3 |
| Masaüstünde 44 pikselden alçak bağlantı | 183 | 0 |

Ekran görüntüleri `docs/tasarim/kanit/kabuk-320/` klasöründedir.
Gerçek telefonla ve gerçek Safari ile denenmedi.

## Kapılar

- `testler/e2e/kabuk-320.spec.ts` bu sayıları Chromium ve WebKit ile sınar.
- `src/katalog/MarkaliSecim/acilirYerlesimi.test.ts` listenin yerini ve boyunu sınar.
- `src/tasarim/gorunenAlan.test.ts` klavye payını sınar.
- `src/uygulama/kabuk/Kabuk.test.tsx` üst satırı ve tek `h1` kuralını sınar.
