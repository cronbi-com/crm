# 0008. Asistan bağlantı noktası ve MCP uyarlayıcısı

Bu karar 18 Kasım 2026 Çarşamba günü alındı.

Bu karar kabul edildi.

Belgeyi 19 Kasım 2026 Perşembe günü güncelledik. Bağlantı noktasının 2. sürümü eklendi. Ayrıntı 12. bölümdedir.

Belgeyi aynı gün bir kez daha güncelledik. Sohbet durumu artık Ant Design X 2 SDK ile yönetilir. Ayrıntı [0011 numaralı karardadır](0011-ant-design-x-v2-sdk.md). 9. ve 12. bölümler buna göre değişti.

## Bağlam

Uygulamada bir asistan vardır. Asistan kullanıcının sorularını cevaplar. Bugün gerçek bir yapay zekâ sunucusu yoktur. Örnek veri açıkken cevabı örnek asistan verir.

İleride gerçek bir yapay zekâ ajanı gelecek. Ajan, kendi başına araç çalıştıran yapay zekâ programıdır. Ajan sisteme MCP ile bağlanacak. MCP, yapay zekâ araçlarının sisteme bağlandığı standart bir yoldur.

Ekranlar bu değişiklikten etkilenmemeli. Bu belge bağlantının nasıl kurulduğunu anlatır.

## Karar

### 1. Ekranlar yalnız bağlantı noktasını tanır

Bağlantı noktası `src/baglanti/asistan/port.ts` dosyasındadır. Adı `AsistanPortu` olur. Bu nokta en küçük sözleşmedir.

Bağlantı noktasının 1. sürümünde iki iş vardır:

1. `oneriler` hazır soruları getirir.
2. `sor` cevabı bir olay akışı olarak verir.

Bu iki iş değişmez. 2. sürüm isteğe bağlı `calisma` bölümünü ekler. Ayrıntı 12. bölümdedir.

Olay akışı sırayla gelen küçük parçalardır. 1. sürümde beş tür olay vardır:

- `adim` gerçek bir araç adımını anlatır.
- `metin` cevabın yazısını taşır.
- `kart` onaylı bir kartın verisini taşır.
- `kaynak` cevabın dayandığı kaydı gösterir.
- `bitti` akışı kapatır.

`src/baglanti/asistan/olaylar.ts` dosyası olaylara ek alan koyar. Ek alanlar isteğe bağlıdır. Ek alanlar şunlardır:

- Araç adımı `sira`, `girdi` ve `sonuc` alanlarını taşır.
- `bitti` olayı `uretim` ve `zaman` alanlarını taşır.
- Soru bir kip taşır. Kip `sor`, `taslak` ya da `islem` olur.

Ekran ek alanı koruyucu işlevlerle okur. Koruyucu tutmazsa ekran ek alanı yok sayar.

Ekranlar bağlantı noktasını `useAsistanPortu()` ile alır. Ekranlar uyarlayıcı dosyasını hiçbir zaman çağırmaz. Uyarlayıcı, bağlantı noktasını gerçek bir kaynağa bağlayan dosyadır. Testler sahte bir bağlantı noktası verir. Testler bunun için `AsistanPortuSaglayici` bileşenini kullanır.

### 2. Bugünkü uyarlayıcı HTTP ile çalışır

1. sürümün uyarlayıcısı `src/baglanti/asistan/uyarlayicilar/httpAsistan.ts` dosyasıdır. Uyarlayıcı iki uç çağırır:

- `GET /asistan/oneriler` hazır soruları getirir.
- `POST /asistan/sor` soruyu sorar.

Varsayılan uyarlayıcı artık `akisAsistan.ts` dosyasıdır. Bu dosya 1. sürüm işleri için HTTP uyarlayıcısını kullanır. Çalışma işlerini kendisi yapar.

Örnek veri açıkken bu istekleri MSW cevaplar. Cevabı "örnek asistan" verir. Örnek asistan yapay zekâ kullanmaz. Örnek asistan her seferinde aynı soruya aynı cevabı verir. Cevapta `uretim` alanı `kural` değerini taşır. Ekran bu cevabı "Örnek asistan" diye etiketler.

Uyarlayıcı sahte ilerleme üretmez. Uyarlayıcı uydurma bir "basladi" adımı göstermez. Ekranda yalnız sunucunun bildirdiği araç adımları görünür.

### 3. Gerçek ajan iki yoldan biriyle bağlanır

**A yolu tercih edilir.** Bu yolda iş sunucuda yapılır:

1. Sunucu ajanı çalıştırır.
2. Sunucu MCP istemcisini de çalıştırır.
3. Sunucu aynı `/asistan/sor` sözleşmesini korur.
4. Ön yüzdeki uyarlayıcı değişmez.

Sunucu cevabı parça parça da gönderir. Bunun için SSE kullanılır. SSE, sunucunun tarayıcıya sırayla veri gönderdiği bir yöntemdir. Her parça aynı olay türüne birebir karşılık gelir. Uçlar 12. bölümdedir.

**B yolu yedektir.** Bu yolda yeni bir uyarlayıcı yazılır:

1. Yeni dosya `src/baglanti/asistan/uyarlayicilar/mcpAsistan.ts` olur.
2. Yeni dosya `AsistanPortu` sözleşmesine uyar.
3. Uyarlayıcı `src/baglanti/asistan/saglayici.tsx` dosyasında seçilir.

İki yolda da ekran kodu değişmez.

### 4. Araçlar dar kapsamlıdır

Asistan yalnız dört araç çalıştırır:

| Araç | Kapsam | Ne yapar |
|---|---|---|
| `ozet_getir` | Okuma | Ayın özetini okur. |
| `hakedis_acikla` | Açıklama | Hakediş tutarının nedenini anlatır. |
| `senaryo_calistir` | Senaryo | Senaryo sonucunu karşılaştırır. |
| `kural_taslagi_hazirla` | Taslak | Kural için taslak önerisi yazar. |

Örnek veride `senaryo_calistir` senaryoyu yeniden hesaplamaz. Araç kayıtlı sonucu okur. `kural_taslagi_hazirla` taslağı hiçbir zaman kaydetmez.

Yayınlama aracı yoktur. Ödeme aracı yoktur. Onay aracı yoktur.

Her araç çağrısı girdisi ve sonucuyla kaydedilir. Kullanıcı da bu adımı ekranda görür.

### 5. Yetkiyi sunucu denetler

Sunucu rolün kapsamını denetler:

- Ortak yalnız kendi verisini görür.
- Personel yalnız kendi projesinin verisini görür.

Ön yüz kapsam düğmelerinin değerini gönderir. Bu değerler `ay` ve `ortak_kodu` alanlarıdır. Bu değerler yalnız ipucudur. Sunucu yetkiyi bu değerlere bakmadan kendisi denetler.

### 6. Son kararı insan verir

Bu düzene HITL denir. HITL, son kararı her zaman bir insanın verdiği düzendir.

Asistan yalnız iki şey üretebilir:

- Asistan taslak hazırlar.
- Asistan, işin yapılacağı ekranın bağlantısını verir.

Şu işleri bir insan normal ekranlarda yapar:

- Kural yayınlamak,
- Ödeme onaylamak,
- Ayı kapatmak.

Onayı Sahip rolündeki Murat Bey verir.

### 7. Kartlar onaylı bir katalogdan gelir

Asistan yalnız dört kart gösterebilir:

- `hakedis-aciklama`,
- `senaryo-karsilastirma`,
- `karar`,
- `kaynak`.

Kartlar X Cards ile çizilir. X Cards, Ant Design X ailesinin kart parçasıdır. Paket `@ant-design/x-card` paketidir. Ekran `XCard.Box` ve `XCard.Card` parçalarını kullanır. Kartlar A2UI v0.9 komutlarıyla kurulur. A2UI, ajanın arayüze hangi kartı göstereceğini söylediği bir biçimdir.

Kart kuralları şunlardır:

1. Katalogda olmayan kart kimliği atılır.
2. Kart verisi koruyucu işlevlerle denetlenir.
3. Koruyucular `src/ozellik/asistan/kartlar/katalog.ts` dosyasındadır.
4. Kart hiçbir zaman JSX, HTML ya da CSS taşımaz.
5. Her kart kaynağını ve zamanını gösterir.
6. Karttaki bağlantı yalnız uygulama içi bir yol olabilir. Yol `/` ile başlar. `//` ve `/\` ile başlayan yol atılır. Böylece kart başka siteye bağlantı veremez.
7. Her X Cards komutu `komutlariDenetle` koruyucusundan geçer. Koruyucu şunları denetler:
   - Sürüm yalnız `v0.9` olur.
   - Yüzey yalnız bizim katalog kimliğimizle kurulur. Kimlik `local://sp-asistan-kartlari` olur.
   - Bileşen adı onaylı dört karttan biri olur. Bileşen yalnız `kart: { path: '/kart' }` bağını taşır.
   - Veri modeli yalnız `/kart` yoluna yazılır. Kart katalogla yeniden doğrulanır.
   - Kurulmamış yüzeye gelen komut atılır.
8. Atılan kart ya da komut varsa ekran bunu bir bilgi kutusuyla söyler.

Kaynak kartı 2. sürüm akışında gönderilmez. Ekran kaynakları cevabın hemen altında gösterir. Bunun için Ant Design X `Sources` parçası kullanılır. 1. sürüm cevabı kaynak kartını taşımaya devam eder.

### 8. Süren işler şeridi

`GET /asistan/isler` ucu uzun süren işleri getirir. Örneğin ay kapanışı böyle bir iştir. Uç `api/paths/asistan.yaml` dosyasında tanımlıdır. Uç kök `api/openapi.yaml` belgesine bağlıdır.

`src/baglanti/asistan/isler.ts` dosyası ucu tipli API istemcisiyle çağırır. Tipler sözleşmeden üretilir. Gelen her kaydı yine de bir koruyucu denetler.

### 9. Konuşmalar oturuma aittir

Konuşmalar tarayıcının belleğinde durur. Kullanıcı sayfa değiştirince konuşma kaybolmaz.

Konuşma listesini `useXConversations` yönetir. Mesajları `useXChat` yönetir. Liste konuşma deposuna da yazılır. Ayrıntı 0011 kararının 5. ve 6. bölümlerindedir.

Oturum değişince konuşmalar silinir. Oturum değişikliği şunlardan biridir:

- Kullanıcı çıkış yapar ve başka kişi girer.
- Proje değişir.
- Rol değişir.

Oturum değişince önceki oturumun süren cevabı kesilir. Yeni konuşmanın kodu öncekilerden farklıdır. Böylece ortak cihazda sonraki kişi önceki cevabı görmez.

### 10. Ret cevaplarında kaynak yoktur

Port her cevapta en az bir kaynak ister. Bu kuralın bir istisnası vardır.

Asistan bazı isteklere araç çalıştırmadan "yapamam" der. Örneğin ödeme onayı istenirse asistan reddeder. Bu cevap veri okumaz. Bu yüzden kaynağı yoktur.

Ekran bu cevabı yine "Kurallı cevap" diye etiketler.

### 11. Dosya ekleme henüz yoktur

Ant Design X içinde dosya ekleme parçası vardır. Parçanın adı Attachments olur. Bu parça henüz kullanılmaz.

Sunucuda dosya yükleme ucu yoktur. Uç olmadan yükleme sahte olurdu. Bu yüzden parça eklenmedi.

### 12. Bağlantı noktasının 2. sürümü: çalışma ve sıralı olaylar

Her soru bir çalışma olur. Çalışmanın bir kodu vardır. Bölüm `AsistanPortu.calisma` alanıdır. Alan isteğe bağlıdır. Alan yoksa ekran 1. sürümün `sor` işini kullanır.

Bölümde üç iş vardır:

1. `baslat` çalışmayı sıraya alır ve kodunu döner.
2. `devamEt` verilen sıradan sonraki olayları akış olarak verir.
3. `iptalEt` sunucudan çalışmayı durdurmasını ister.

Her olay bir sıra numarası taşır. Sıra çalışma içinde 1'den başlar ve artarak gider. Ekran aynı ya da eski sırayı yok sayar. Böylece kaldığı yerden sürmek güvenlidir.

2. sürüm dört yeni olay türü ekler:

- `calisma_basladi` çalışmanın kodunu taşır.
- `durum` çalışmanın aşamasını taşır. Aşama `kuyrukta`, `calisiyor` ya da `bekliyor` olur.
- `karar_gerekli` insan kararı gereken noktayı taşır. Olay kararın verileceği ekranın bağlantısını verir.
- `hata` sunucunun hata kodunu ve yalın cümlesini taşır.

Eski olaylara isteğe bağlı alanlar eklendi:

- `adim` olayı önce `basladi`, sonra `bitti` ya da `hata` durumuyla gelir. İki olay aynı adım sırasını taşır.
- `metin` olayı cevabın bir parçasını taşır. Parçalar birleşince cevap çıkar.
- `kaynak` olayı kaynağın türünü de taşıyabilir.
- `bitti` olayı `sonuc` alanını taşır. Sonuç `tamam`, `durduruldu` ya da `hata` olur.

Uçlar şunlardır:

| Uç | Ne yapar |
|---|---|
| `POST /asistan/calismalar` | Çalışmayı başlatır. `202` ile kodu ve akış adresini döner. `Idempotency-Key` başlığı çift gönderimi önler. |
| `GET /asistan/calismalar/{kod}/olaylar?sonra=` | Olayları SSE akışı olarak verir. Çerçevenin `id` alanı sıra numarasıdır. `Accept: application/json` ile o ana kadarki olaylar liste olarak gelir. |
| `POST /asistan/calismalar/{kod}/iptal` | Çalışmayı durdurur. Akış `sonuc: durduruldu` ile kapanır. |

Akışı `fetch` ile okuyoruz. Akış için yeni paket eklemedik. Parçalar şu dosyalardadır:

- `src/baglanti/asistan/akis/sseCozucu.ts` SSE çerçevelerini çözer. Türkçe harf iki parçaya bölünse de bozulmaz.
- `src/baglanti/asistan/akis/yenidenBaglan.ts` bekleme süresini verir. Bekleme her denemede iki katına çıkar. En çok 3 deneme yapılır.
- `src/baglanti/asistan/uyarlayicilar/akisAsistan.ts` 2. sürümü uygular. Tanınmayan olay türünü atar.
- `src/baglanti/asistan/sohbet/istek.ts` çalışmayı yürütür. Bu dosya Ant Design X 2 istek sözleşmesine uyar. Eski `calismaYurutucu.ts` dosyası kaldırıldı. Ayrıntı 0011 kararındadır.

İstek sınıfı her olaydan sonra çalışma kodunu ve son sırayı sekmenin deposuna yazar. Depo `sessionStorage` olur. Kullanıcı sayfayı yenilerse asistan paneli açılınca çalışma son sıradan sonra sürer. Kayıt oturuma aittir. Başka oturumun kaydı silinir.

Kullanıcı "Cevabı durdurun" düğmesine basarsa sunucuya iptal isteği gider. Sunucu akışı 3 saniyede kapatmazsa ekran akışı kendisi keser. Gelen kısım ekranda kalır.

8 saniye boyunca olay gelmezse durum satırı "Cevap gecikiyor." der. Bu sahte ilerleme değildir. Ekran adım uydurmaz.

Ekranda şu parçalar vardır:

- Cevaplar `role="log"` bölgesindedir. Cevap sürerken bölge `aria-busy="true"` taşır.
- Durum satırı `role="status"` taşır. Satırın yanında durdurma düğmesi vardır.
- Araç adımları `ThoughtChain` ile çizilir. Zincire yalnız sunucunun `adim` olayları girer.
- Kaynaklar cevabın altında `Sources` ile listelenir. Bağlantılar uygulama içi yoldur.
- Karar noktası "Kararı siz verirsiniz" başlığıyla görünür. Asistan kararı veremez.

Örnek sunucu aynı kurallı cevabı zamanla gönderir. Olaylar yaklaşık 2 saniyeye yayılır. Testlerde bekleme yoktur. Örnek sunucu çalışmaları da sekmenin deposunda saklar. Böylece sayfa yenilense de çalışma kaybolmaz. Cevap yine "Örnek asistan" diye etiketlenir.

## Nasıl çalışır

Kullanıcı bir soru sorunca şu adımlar olur:

1. Ekran soruyu `useAsistanSohbeti` kancasına verir. Kanca bağlantı noktasını `useAsistanPortu()` ile alır.
2. Bağlantı noktasında `calisma` varsa istek sınıfı çalışmayı başlatır.
3. Uyarlayıcı `POST /asistan/calismalar` isteğini gönderir.
4. Sunucu `202` ile çalışma kodunu döner.
5. Uyarlayıcı olay akışını açar.
6. Sunucu araçları çalıştırır ve her adımı olay olarak gönderir.
7. Sohbet sağlayıcısı her olayı mesaja çevirir. Ekran mesajı gelir gelmez çizer.
8. Akış `bitti` olayıyla kapanır.

Bağlantı noktasında `calisma` yoksa ekran 1. sürümün `sor` işini kullanır. Bu yol eskisi gibi çalışır.

## Sınırlar

- Bugün gerçek bir yapay zekâ bağlı değildir. Cevapları örnek asistan verir.
- Dosya ekleme yoktur.
- Örnek asistan yeni senaryo hesaplamaz.
- Örnek asistan `hata` olayı göndermez. Ekran bu olayı yine de çizer.
- Yarım çalışma yalnız aynı sekmede sürer. Başka sekme ya da cihaz çalışmayı görmez.
- Kararı yanıtlama işi (`kararVer`) henüz yoktur. Karar noktası yalnız normal ekranın bağlantısını verir.
- Gerçek sunucuda akışın nasıl taşınacağı henüz seçilmedi. Seçim 3. aşamada ayrı bir kararla yapılacak.

## Sonuçlar

- Gerçek ajan gelince ekran kodu değişmez.
- A yolunda ön yüzün uyarlayıcısı da değişmez.
- Asistan hiçbir para işini kendisi yapamaz.
- Kullanıcı her araç adımını ve her kaynağı görür.
- Testler sunucu olmadan sahte bağlantı noktasıyla çalışır.
