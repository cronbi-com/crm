# 0006. Outfit yazı tipi

Bu karar 18 Kasım 2026 Çarşamba günü alındı.

Bu kararın yerine 22 Aralık 2026 Salı günü `0012-yazi-tipi-roboto.md` kararı geçti.

## Bağlam

Arayüzün bütün metinleri tek yazı tipiyle yazılır. Bu yazı tipi Outfit'tir. Bu kural `AGENTS.md` dosyasının 5. bölümündedir.

Türkçe metinde "ğ", "ş" ve "İ" gibi harfler vardır. Bu harfler Latin Extended harf kümesindedir. Yazı tipi bu kümeyi içermeli.

## Karar

Outfit kendi sunucumuzdan gelir. Uygulama yazı tipini dış bir servisten indirmez.

Yazı tipi `@fontsource/outfit` paketinden gelir. Paketin sürümü 5.3.0'dır.

Uygulama üç kalınlık kullanır:

| Kalınlık | Kullanım yeri |
|---|---|
| 400 | Gövde metni |
| 500 | Vurgulu metin |
| 600 | Başlık |

## Lisans

Yazı tipinin lisansı "SIL Open Font License, Version 1.1" lisansıdır. Bu bilgi `node_modules/@fontsource/outfit/LICENSE` dosyasında yazar. Paketin `package.json` dosyası da `OFL-1.1` yazar.

Bu lisans yazı tipini uygulamayla birlikte dağıtmaya izin verir. Yazı tipi tek başına satılamaz.

## Nasıl yüklenir

`src/tasarim/temel.css` dosyası üç CSS dosyasını içe aktarır:

1. `@fontsource/outfit/400.css`
2. `@fontsource/outfit/500.css`
3. `@fontsource/outfit/600.css`

Her dosya iki harf kümesi tanımlar. Birinci küme `latin`, ikinci küme `latin-ext` kümesidir. Tarayıcı yalnız sayfada geçen harflerin dosyasını indirir.

Vite bu WOFF2 dosyalarını derleme çıktısına kopyalar.

## Yazı ailesi

Yazı ailesi `src/tasarim/tokenlar.ts` dosyasındadır. Listede ilk sırada Outfit vardır. Outfit yüklenmezse tarayıcı sistem yazı tipini kullanır.

Kod metni sabit genişlikli yazı tipi kullanır.

## Boyut

Gövde metni 16 CSS pikseldir. Okunur her metin en az 14 CSS pikseldir. Kök yazı boyutu değiştirilmez. Kullanıcı tarayıcıda yazıyı büyütebilir.
