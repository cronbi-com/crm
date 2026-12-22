# 0003. Örnek veri stratejisi

Bu karar 18 Kasım 2026 Çarşamba günü alındı.

Bu karar kabul edildi.

## Bağlam

Ön yüz yalnız API ile konuşur. Frappe sunucusu henüz yok. Ekranları yapmak için gerçeğe yakın veri gerekir.

19ekim simülasyonu bu veriyi verir. Simülasyon `veri/simulasyon/` klasöründedir.

## Karar

### 1. Sözleşme önce yazılır

API sözleşmesi `api/openapi.yaml` dosyasındadır. Sözleşme OpenAPI 3.1 biçimindedir. Her alanın yolları `api/paths/` klasöründe durur. Her alanın şemaları `api/schemas/` klasöründe durur.

Ön yüzün tipleri bu sözleşmeden üretilir. Tip dosyası `src/baglanti/api/tipler.ts` dosyasıdır.

### 2. Örnek API tarayıcıda çalışır

Örnek API için MSW kullanılır. MSW, tarayıcının isteklerini yakalayan bir araçtır. İstek sunucuya gitmez. MSW cevabı örnek veriden verir.

Her alanın kendi işleyici dosyası vardır. Dosyalar `src/baglanti/api/mock/` klasöründedir. Örneğin `hakedis.ts` hakediş uçlarını cevaplar.

Testler aynı işleyicileri kullanır. Testler `src/baglanti/api/mock/sunucu.ts` dosyasını çağırır.

### 3. Veriyi bir üretici yazar

Üretici `scripts/fixtur-uret.mjs` dosyasıdır. Üretici simülasyonun üç dosyasını okur. Sonra `src/baglanti/api/mock/veri/` klasörüne JSON dosyaları yazar.

Üreticinin kuralları şunlardır:

1. Üretici rastgele sayı kullanmaz.
2. Aynı girdi her zaman aynı dosyaları verir.
3. Hakediş tutarları simülasyondan gelir. Üretici tutarı yeniden hesaplamaz.
4. Tutarlar kuruşa yuvarlanır.
5. İz cümleleri yalın Türkçedir. Tarih "14 Kasım 2026 Cumartesi" biçiminde yazılır.

Ön yüz hiçbir tutarı hesaplamaz. Ekran tutarı ve cümleyi API'den alır.

### 4. Örnek veri her zaman etiketlenir

Örnek API her cevaba `X-Ornek-Veri: 1` başlığını ekler. Uygulama örnek veri açıkken ekranda "Örnek veri" etiketini gösterir.

Örnek asistan yapay zekâ kullanmaz. Cevaplar sabit kurallarla üretilir. Cevapta `uretim` alanı `kural` değerini taşır. Ekran bu cevabı canlı yapay zekâ gibi göstermez.

### 5. Örnek API sunucu gibi yetki denetler

Yetki gerçekte sunucuda denetlenir. Örnek API de aynı davranışı taklit eder:

- Ortak yalnız kendi verisini alır.
- Ağ lideri alt ortakları görünürlük politikasına göre görür. Alt ortakların adını ve toplamını görür. Müşteri adlarını görmez.
- Sahip, muhasebe ve operasyon projenin bütün verisini görür.
- Yönetim uçları ortağa ve ağ liderine 403 döner.
- Ay kapanışını yalnız Sahip başlatır.

Böylece ekranlar yetkiyi kendisi süzmez. Ekran yalnız gelen veriyi çizer.

### 6. Rol geliştirme sırasında seçilir

Geliştirici rolü tarayıcıda seçer. Seçim `sp-ornek-rol` anahtarında saklanır. Seçim yoksa Sahip rolü kullanılır.

| Rol | Örnek kullanıcı |
|---|---|
| Sahip | Murat Bey |
| Muhasebe | Elif Aksoy |
| Operasyon | Kerem Polat |
| Ağ lideri | `istoc-cozum-03` kodlu ortak |
| Ortak | `istoc-cozum-05` kodlu ortak |

Simülasyonda ağ ağacı yoktur. Bu yüzden üretici her projede küçük bir örnek ağ kurar. Ağın tepesinde `cozum-03` kodlu ortak durur. Ortak rolü için `cozum-05` seçildi. Bu ortağın Kasım 2026 ayında 14 hakediş satırı vardır.

Geliştirici Ortak rolü için başka bir ortak da seçebilir. Seçim `sp-ornek-ortak` anahtarında saklanır. Örneğin `istoc-kadrolu-01` değeri bir kadrolu uzmanı seçer. `istoc-elci-01` değeri bir marka elçisini seçer. Kod örnek veride yoksa `cozum-05` kodlu ortak kullanılır. Kod başka projeye aitse de aynı ortak kullanılır. Bu anahtar yalnız Ortak rolünü etkiler.

Proje alan adından seçilir. Alan adında `segika` geçerse proje Segika olur. Diğer durumlarda proje iStoc olur.

### 7. Örnek verinin "bugünü"

Simülasyonun bugünü 18 Kasım 2026 Çarşamba günüdür. İçinde bulunulan ay Kasım 2026 olur.

Örnek veride ödeme günü şöyle seçildi: Bir ayın hakedişi sonraki ayın son günü ödenir. Bu kural henüz kesin değildir.

## Nasıl kullanılır

### Örnek veriyi kapatmak

`VITE_ORNEK_VERI` değişkenine `kapali` değerini verin. Örnek:

```sh
VITE_ORNEK_VERI=kapali npm run dev
```

Bu durumda uygulama MSW'yi başlatmaz. İstekler gerçek API'ye gider.

### Veriyi yeniden üretmek

Simülasyon değişince şu komutu çalıştırın:

```sh
npm run fixtur:uret
```

Komut `src/baglanti/api/mock/veri/` klasöründeki dosyaları yeniden yazar. Komutu iki kez çalıştırırsanız dosyalar değişmez.

### Sözleşmeyi değiştirmek

Sözleşmeyi değiştirince şu iki komutu çalıştırın:

```sh
npm run api:denetim
npm run api:tipler
```

İlk komut sözleşmeyi denetler. İkinci komut tip dosyasını yeniden üretir.

## Bilinen sınırlar

- Spectral 6.17 sürümünde bir hata var. Ayrı dosyadaki yol tanımını hatalı sayar. Bu yüzden `oas3-schema` kuralı kapatıldı. Aynı denetim çözülmüş belge üzerinde `sp-belge-semasi` kuralıyla yapılır.
- Hakediş dosyası küçük kalsın diye bazı alanlar dosyaya yazılmaz. Ortak adı, müşteri adı ve kural sürümü bu alanlardandır. İşleyiciler bu alanları cevaba ekler.
- Örnek API yeni senaryo çalıştıramaz. Bu istek 501 döner.
- Kasım 2026 ayı bitmediği için kapatılamaz. Ay kapanışı isteği bu ay için 409 döner.
- Oturum ve değişiklikler bellekte tutulur. Sayfa yenilenince oturum yeniden açık başlar.

## Sonuçlar

- Ekranlar sunucu olmadan yapılabilir ve test edilebilir.
- Gerçek sunucu gelince yalnız örnek veri kapatılır. Ekran kodu değişmez.
- Sözleşme değişirse tipler de değişir. Derleyici uyumsuz ekranı gösterir.
