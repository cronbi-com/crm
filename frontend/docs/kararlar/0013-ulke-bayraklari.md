# 0013. Ülke bayrakları yazı tipiyle çizilir

Bu karar 25 Aralık 2026 Cuma günü alındı.

Bu karar kabul edildi.

## Bağlam

Proje sahibi telefon alanında bayraklı bir ülke listesi istedi. Windows bayrak emojisi çizmez. Orada bayrak yerine iki harf görünür.

## Karar

- Bayraklar `country-flag-emoji-polyfill` paketindeki `TwemojiCountryFlags.woff2` dosyasından gelir. Dosya 78 kilobayttır ve kendi sunucumuzdan sunulur.
- Paketin yalnız yazı tipi dosyası kullanılır. Kodu çalışmaz.
- Bayrak yalnız `src/katalog/TelefonGirisi` parçasında çizilir. Tarayıcı dosyayı ilk bayrakta indirir.
- Ülke adları tarayıcının Türkçe adlarından gelir. Depoda yalnız ülke ve arama kodu tablosu durur.
- Numaranın asıl denetimini sunucu yapar. Arayüz yalnız hane sayısına bakar.

## Lisans

Paketin lisansı MIT lisansıdır. Bayrak çizimleri Twemoji projesinindir ve CC-BY 4.0 lisansıyla kullanılır: https://github.com/jdecked/twemoji

## Sonuç

- Bayraklar her işletim sisteminde aynı görünür.
- Sunucu şemasında `format: telefon` yazan her alan bu girişle çizilir.
