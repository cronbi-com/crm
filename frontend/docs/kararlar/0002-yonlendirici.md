# 0002. Adres yönetimi: TanStack Router

Bu karar 18 Kasım 2026 Çarşamba günü alındı.

Bu karar kabul edildi.

## Bağlam

Uygulamanın her ekranı bir adresle açılır. Örneğin `/hakedis/2026-11` adresi Kasım 2026 hakedişini açar.

Adresler için bir kütüphane gerekir. Ön yüz planında iki aday vardı:

- TanStack Router,
- React Router.

Plan bu seçimi bir karar kaydına bıraktı. Bu belge o karar kaydıdır.

## Karar

Adres yönetimi için TanStack Router kullanıyoruz. Sürüm 1.170.46'dır.

## Neden TanStack Router?

1. **Tür güvenliği vardır.** TypeScript yanlış adres parametresini derlemede yakalar. Örneğin `$ay` parametresi unutulursa derleme hata verir.
2. **Arama parametreleri de türlüdür.** Süzgeçler adreste durur. Örneğin `?tur=cozum-ortagi`. TanStack Router bu değerleri doğrular.
3. **Aynı aileden gelir.** Sunucu verisi için TanStack Query kullanıyoruz. İki kütüphane birlikte iyi çalışır.
4. **Kod bölme kolaydır.** Her ekranın kodu ayrı dosyada iner. Kullanıcı yalnız açtığı ekranın kodunu indirir.

React Router da iyi bir kütüphanedir. Ancak arama parametrelerini kendisi doğrulamaz. Bu iş için ek kod yazmak gerekir.

## Nasıl kurduk?

### Tek adres tablosu

Bütün adresler `src/uygulama/adresler.ts` dosyasındadır. Başka dosyada adres yazılmaz.

Rota ağacını `src/uygulama/yonlendirici.tsx` dosyası kurar. Bu dosya adres tablosunu okur. Tablodaki her satır için bir rota oluşturur.

Dosya tabanlı rota üretici kullanmadık. Adres tablosu zaten tek kaynaktır. Denetim betikleri ve Playwright testleri de bu tabloyu okur.

Bunun bir bedeli vardır. Yollar tablodan çalışma anında gelir. Bu yüzden TypeScript yolları tek tek bilmez. Yol türü düz metin olur. Parametre ve arama doğrulaması ise rota içinde yapılır.

### Ekranların yüklenmesi

Her ekran kendi özellik klasöründedir: `src/ozellik/<ad>/index.tsx`.

`src/uygulama/ozellikYukleyici.ts` dosyası bu sayfaları bulur. Sayfa açılınca kodunu indirir. Kod inerken "Yükleniyor" durumu görünür.

Her sayfa `adresKimligi` adlı bir bilgi alır. Sayfa başlığını ve sorusunu bu kimlikle çeviri dosyasından okur.

### Ay parametresi

Bazı adreslerde ay vardır. Örneğin `/hakedis/2026-11`. Ay `2026-11` biçiminde olmalıdır.

Ay yanlış yazılırsa "Sayfa bulunamadı" ekranı açılır. Örneğin `/hakedis/2026-13` adresi bu ekranı açar.

### Giriş denetimi

Bazı ekranlar giriş istemez. Bu ekranlar giriş, yetki yok ve sorun ekranlarıdır. Adres tablosunda `acik: true` olarak işaretlidir. Bu ekranlar menüsüz açılır.

Diğer ekranlarda oturum denetlenir. Oturum yoksa kullanıcı giriş sayfasına gider.

Bu denetimi kabuk bileşeni yapar. Rotanın `beforeLoad` adımında yapmadık. Bileşen içindeki denetim daha basittir. Testi de daha kolaydır.

### Rol denetimi yok

Ön yüz rolleri adres düzeyinde engellemez. Aynı adres her rolde açılır. Sunucu her role yalnız yetkili olduğu veriyi verir.

Menü ise role göre değişir. Örneğin "Yönetim" grubunu yalnız Sahip, Muhasebe ve Operasyon görür. Bu bir kolaylıktır, güvenlik önlemi değildir.

### Geri tuşu

Yönlendirici tarayıcının normal geçmişini kullanır. Bu yüzden geri tuşu her zaman önceki ekrana döner.

### Sayfa başlığı

Tarayıcı sekmesinde ekranın adı yazar. Biçim şudur: "Aylar | Satış Ortaklığı".

## Sonuçlar

- Yeni ekran için adres tablosuna bir satır eklenir.
- Aynı özellik klasörüne bir sayfa eklenir.
- Çeviri dosyasına başlık ve soru yazılır.
- Yönlendirici dosyası düzenlenmez.
