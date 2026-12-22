# 0005. Açık sayfa ve koyu bölüm

Bu karar 18 Kasım 2026 Çarşamba günü alındı.

Bu karar kabul edildi.

## Bağlam

Kullanıcı ekranı ilk bakışta anlamalı. Göz önce en önemli bilgiye gitmeli.

Bütün ekran koyu olursa hiçbir bölüm öne çıkmaz. Bütün ekran açık olursa da önemli bilgi kaybolur.

Bu kural `AGENTS.md` dosyasının 5. bölümündedir.

## Karar

Sayfa her zaman açık renktir. Uygulamada koyu mod düğmesi yoktur.

Bir ekranda en çok bir ana koyu bölüm olur. Koyu bölüm şu yerlerde kullanılır:

- cevap bölümü, örneğin "Bu ay 12.450 ₺ kazandınız.",
- karar kuyruğu,
- asistan sonuç kartı.

## Nasıl çalışır

Geliştirici koyu bölümü `KoyuBolum` bileşeniyle kurar. Bileşen `src/tasarim/KoyuBolum.tsx` dosyasındadır.

`KoyuBolum` iki iş yapar:

1. Bileşen içeriği iç içe bir antd `ConfigProvider` ile sarar. Bu sağlayıcı koyu temayı verir.
2. Bileşen içeriği `sp-koyu` sınıflı bir öğeyle sarar. Bu sınıf CSS değişkenlerini koyu değerlere çevirir.

Koyu tema antd koyu algoritmasını kullanır. Renkler yine bizim tokenlarımızdan gelir.

antd koyu algoritması ana rengi kendiliğinden koyulaştırır. Bu yüzden temaya bir algoritma daha eklendi. Bu algoritmanın adı `tokenRenkleriniKoru`. Algoritma token renklerini son adımda geri yazar. Böylece ekranda denetlenen renk görünür.

CSS değişkenlerinin adı iki bölümde de aynıdır. Örneğin `--sp-renk-metin` açık sayfada koyu metni verir. Aynı değişken koyu bölümde açık metni verir. Bileşenler bu yüzden iki bölümde aynı kodla çalışır.

## Kontrast

Açık ve koyu renk setleri ayrı denetlenir. İki marka da denetlenir.

`npm run denetim:kontrast` komutu şu eşikleri denetler:

- Gövde, ikincil ve başlık metni en az 7:1 olur.
- Bağlantı ve düğme metni en az 7:1 olur.
- Durum metni kendi zemininde en az 7:1 olur.
- Kenar, odak çizgisi ve durum ikonu en az 3:1 olur.
- Devre dışı metin en az 4,5:1 olur.

Marka sarısı açık sayfada metin olamaz. Sarı açık sayfada yalnız dolgu olur. Koyu bölümde sarı vurgu metni olabilir.

## Sonuçlar

Ekran tasarımcısı bir ekranda yalnız bir koyu bölüm seçer.

Yeni renk eklenirse kontrast denetimi bu rengi de ölçmeli. Eşiğin altında kalan renk birleştirilmez.
