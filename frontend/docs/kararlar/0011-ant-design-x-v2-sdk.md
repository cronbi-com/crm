# 0011. Asistan sohbeti Ant Design X 2 SDK ile yönetilir

Bu karar 19 Kasım 2026 Perşembe günü alındı.

Bu karar kabul edildi.

Bu karar 0008 numaralı kararın 9. ve 12. bölümlerini günceller.

## Bağlam

Asistan ekranı Ant Design X 2 parçalarını kullanır. Örneğin soru kutusu `Sender` parçasıdır. Mesaj listesi `Bubble.List` parçasıdır.

Ant Design X 2 sürümünde veri işi ayrı bir pakete taşındı. Paketin adı `@ant-design/x-sdk` olur. SDK, yazılımın hazır yardımcı parçalarıdır. Resmî geçiş rehberi bu paketi önerir.

Eskiden sohbet durumunu kendimiz yazmıştık. Konuşma deposu mesajları tutuyordu. Çalışma yürütücüsü akışı yönetiyordu.

Murat Bey asistanın önce Ant Design X 2 yapısına uymasını istedi. Bu yüzden sohbet durumu SDK kancalarına taşındı. Kanca, React içinde durum tutan bir işlevdir.

## Karar

### 1. Yeni paket tek bir pakettir

`@ant-design/x-sdk` paketi `2.10.0` sürümüyle eklendi. Sürüm sabittir. Paket diğer Ant Design X paketleriyle aynı sürümdedir.

Paketin bağımlılıkları şunlardır:

- React 18 ya da daha yeni sürüm ister. Projede React 19 vardır.
- `@rc-component/util` paketini kullanır. Bu paket zaten Ant Design ile gelir.

`@ant-design/x-markdown` paketi eklenmedi.

### 2. Paket yalnız bağlantı katmanında kullanılır

Paket yalnız `src/baglanti/asistan/sohbet/` klasöründe içe aktarılır. Ekranlar paketi doğrudan kullanmaz.

Ekranlar şu iki kancayı `@/baglanti/asistan` yolundan alır:

- `useAsistanSohbeti` mesajları, soruyu, durdurmayı ve aşamayı verir.
- `useAsistanKonusmalari` konuşma listesini verir. Konuşma açılır, seçilir ve silinir.

### 3. Bağlantı noktası değişmez

Bağlantı noktası 0008 kararındaki gibi kalır. 2. sürümde dört iş vardır:

1. Çalışma başlar.
2. Olaylar sıra numarasıyla gelir.
3. Akış koparsa son sıradan sonra sürer.
4. Kullanıcı çalışmayı durdurabilir.

Örnek asistan da aynı kalır.

SDK isteği `XRequest` sınıfıyla yapar. `XRequest` bir adrese doğrudan istek atar. Bizim asistanımız ise bir bağlantı noktasıdır. Bu yüzden kendi istek sınıfımızı yazdık.

Sınıf `src/baglanti/asistan/sohbet/istek.ts` dosyasındadır. Sınıf SDK'nın `AbstractXRequestClass` sözleşmesine uyar. Sınıf soruyu bağlantı noktasına gönderir.

### 4. Sohbet sağlayıcısı olayları mesaja çevirir

Sohbet sağlayıcısı (Chat Provider) `src/baglanti/asistan/sohbet/sohbetSaglayicisi.ts` dosyasındadır. Sağlayıcı SDK'nın `AbstractChatProvider` sınıfından türer.

Sağlayıcının üç işi vardır:

1. Sorunun girdisini hazırlar.
2. Kullanıcının sorusunu mesaja çevirir.
3. İsteğin her parçasını asistan mesajına çevirir.

Her olaydan sonra istek cevabın bütün görünümünü verir. Görünümü `olayUygula` işlevi kurar. Bu işlev artık `src/baglanti/asistan/sohbet/cevap.ts` dosyasındadır.

Mesajın içeriği cevap metnidir. Ek bilgiler mesajın `cevap` alanında durur. Ek bilgiler şunlardır:

- araç adımları,
- kaynaklar,
- kartlar,
- karar noktası,
- çalışmanın aşaması ve sonucu.

Ekran mesajı `SohbetMesaji` biçiminde alır. Bu biçim eski `Mesaj` biçimiyle aynıdır. Bu yüzden ekran parçaları değişmedi.

### 5. Mesajlar `useXChat` ile yönetilir

`useAsistanSohbeti` kancası SDK'nın `useXChat` kancasını kullanır. Kanca şunları yapar:

1. Soruyu `onRequest` ile gönderir.
2. Cevap gelene kadar bekleyen bir asistan mesajı gösterir.
3. Kullanıcı durdurunca `abort` çağrılır.
4. Hata olursa mesaja yalın hata cümlesi yazılır.

SDK durumları ekran durumlarına şöyle çevrilir:

| SDK durumu | Ekran durumu |
|---|---|
| `loading` ya da `updating` | `bekliyor` |
| `success` ya da `local` | `tamam` |
| `error` | `hata` |
| `abort` | Sunucu durdurmayı onayladıysa `tamam` olur. Onaylamadıysa `hata` olur. |

Mesajlar konuşma koduna göre saklanır. Çekmece kapanıp açılınca mesajlar kaybolmaz. Sağlayıcı her konuşma için bir kez kurulur. Bu yüzden çekmece kapansa da cevap gelmeye devam eder.

SDK her mesaja bir kimlik verir. Kancanın her yeni örneği bu sayıyı 0'dan başlatır. Panel yeniden kurulunca yeni mesaj eski mesajla aynı kimliği alabilirdi. Bu yüzden iki önlem vardır:

1. Her mesajın kendi kalıcı `anahtar` alanı vardır. Ekran bu anahtarı kullanır.
2. Kanca her istekten hemen önce eski SDK kimliklerini tekrar etmeyen kimliklere taşır.

Kanca konuşma kodu değişince depoyu bir ya da iki çizim sonra değiştirir. Bu arada önceki konuşmanın mesajları görünebilirdi. Bu yüzden kanca mesajları yalnız bu konuşmanın deposundan geliyorsa gösterir.

### 6. Konuşmalar `useXConversations` ile yönetilir

`useAsistanKonusmalari` kancası SDK'nın `useXConversations` kancasını kullanır.

Konuşma listesi her değişiklikte konuşma deposuna da yazılır. Depo `src/ozellik/asistan/model/konusmaDeposu.ts` dosyasındadır. Depo kullanıcıya, projeye ve role göre ayrılır. Depoda yalnız konuşma kodu, sırası ve başlığı durur. Mesajlar depoda durmaz.

Oturum değişince depo yeni boş bir liste açar. Kanca listeyi depodan yeniden okur. Yeni konuşmanın kodu öncekilerden farklıdır. Bu yüzden önceki kişinin mesajları görünmez.

Sayfa açılınca oturum bir an boştur. Bu sırada soru sorulmadıysa depo listeyi aynen tutar. Böylece etkin konuşmanın kodu değişmez.

Konuşma silinebilir. Her konuşmanın yanında "Konuşma işlemleri" düğmesi vardır. Düğme her zaman görünür. Düğme bir menü açar. Menüde "Konuşmayı silin" seçeneği vardır. Silinen konuşmada cevap sürüyorsa sunucuya iptal isteği gider. Son konuşma silinirse yeni boş bir konuşma açılır.

Oturum değişince önceki oturumun süren cevabı yalnız tarayıcıda kesilir. Yeni oturumun izniyle önceki oturumun çalışması durdurulamaz.

### 7. Yarım çalışma yine sürer

Sınıf her olaydan sonra çalışma kodunu ve son sırayı sekmenin deposuna yazar. Bu davranış 0008 kararındaki gibidir. Depoda tek kayıt yeri vardır. Bir çalışma kaydı yalnız kendi kaydıysa siler.

Kullanıcı çalışma kodu gelmeden durdurabilir. Bu durumda başlatma isteği kesilmez. Kod gelince sunucuya iptal isteği gider. Sunucu 3 saniyede kapatmazsa akış tarayıcıda kesilir.

Kullanıcı sayfayı yenilerse kanca kaydı okur. Kanca çalışmayı `onRequest` ile etkin konuşmada sürdürür. Kanca bunu yalnız bu konuşmanın deposu hazırsa yapar. Böylece cevap başka konuşmanın deposuna yazılmaz.

### 8. Mesaj listesinin açık yüksekliği vardır

Ant Design X 2 sürümünde `Bubble.List` kendi içinde kayar. Bunun için açık bir yükseklik ister.

Listenin yüksekliği `min(64dvh, 44rem)` olur. Bu değer ekranın yüksekliğinin yüzde 64'üdür. En çok 44rem olur. Telefonda da soru kutusu görünür kalır.

Liste `role="log"` bölgesinin içindedir. Cevap sürerken bölge `aria-busy="true"` taşır.

## Kurallar

- Ekranlar `@ant-design/x-sdk` paketini içe aktarmaz.
- Sınıf adım uydurmaz. Araç adımları yalnız sunucunun `adim` olaylarından gelir.
- Asistan yalnız onaylı katalogdaki kartları gösterir.
- Para ve kural işlerini yine yalnız insan yapar.

## Sınırlar

- SDK'nın OpenAI ve DeepSeek sağlayıcıları kullanılmaz.
- SDK'nın `XStream` parçası kullanılmaz. Akışı bizim SSE çözücümüz okur.
- İki konuşmada aynı anda cevap sürerse yenilemeden sonra yalnız son başlayan sürer.
- SDK mesaj depoları sayfa açık kaldıkça bellekte kalır. Silinen ya da önceki oturumun konuşmaları ekranda görünmez. Ama sayfa yenilenene kadar bellekte durur.
- Durdurulan çalışmada son araç adımı "Çalışıyor" görünebilir. Sunucu bu adımın bitişini göndermez. Bu durum önceki sürümde de vardı.

## Sonuçlar

- Asistan resmî Ant Design X 2 veri yapısına uyar.
- Ekran parçaları değişmedi. Görünüm aynı kaldı.
- Gerçek sunucu gelince yalnız bağlantı noktasının uyarlayıcısı değişir.
