# 0001. Yazılım yığını ve sürümler

Bu karar 18 Kasım 2026 Çarşamba günü alındı.

Bu karar kabul edildi.

## Bağlam

Ön yüz React, TypeScript ve Vite ile yazılır. Arayüz parçaları Ant Design ailesinden gelir. Bu kurallar `AGENTS.md` dosyasının 2. bölümündedir.

Paketlerin birbiriyle uyumlu olması gerekir. Bu yüzden her paketin sürümü elle seçildi.

## Sürüm seçme kuralı

Sürümler şu kurala göre seçildi:

1. Yalnız kararlı sürüm seçilir. Deneme sürümü seçilmez.
2. Sürüm en geç 4 Kasım 2026 Çarşamba günü yayımlanmış olmalı. Bu tarih karar gününden iki hafta öncedir.
3. Her sürüm `package.json` dosyasına tam numarasıyla yazılır. Sürüm aralığı yazılmaz.
4. `package-lock.json` dosyası depoya eklenir.
5. Paketlerin birbirine bağımlılığı `npm view` komutuyla denetlenir.

## Seçilen sürümler

### Uygulama paketleri

| Paket | Sürüm | Neden bu sürüm? |
|---|---|---|
| `react` ve `react-dom` | 19.3.1 | React 19 serisinin kararlı sürümüdür. |
| `antd` | 6.6.8 | Ant Design 6 serisinin kararlı sürümüdür. `@ant-design/x` bu seriyi ister. |
| `@ant-design/x` | 2.10.0 | Asistan yüzeyleri için kullanılır. `antd` 6.1.1 ve sonrasını ister. |
| `@ant-design/x-card` | 2.10.0 | X Cards paketidir. Asistanın yapılı kartlarını çizer. |
| `@ant-design/icons` | 6.3.4 | `antd` 6 ile uyumlu simge paketidir. |
| `@phosphor-icons/react` | 2.1.10 | Liste araçlarının simgeleridir. MIT lisanslıdır. |
| `@tanstack/react-query` | 5.105.3 | Sunucu verisini yönetir. |
| `@tanstack/react-router` | 1.170.46 | Türlü adresleri ve arama değerlerini yönetir. |
| `i18next` | 26.7.1 | Çeviri altyapısıdır. |
| `react-i18next` | 17.1.12 | React için çeviri bağlantısıdır. |
| `openapi-fetch` | 0.17.0 | Türlü API istemcisidir. |
| `@fontsource/outfit` | 5.3.0 | Outfit yazı tipini depo içinden sunar. |
| `dayjs` | 1.11.23 | `antd` tarih alanları bu paketi kullanır. |

### Geliştirme paketleri

| Paket | Sürüm | Neden bu sürüm? |
|---|---|---|
| `typescript` | 5.9.3 | Diğer araçlar 7.x sürümünü henüz desteklemez. |
| `vite` | 8.3.5 | Derleme ve geliştirme sunucusudur. |
| `@vitejs/plugin-react` | 6.2.1 | Vite 8 ile uyumlu React eklentisidir. |
| `openapi-typescript` | 7.13.0 | API belgesinden TypeScript türleri üretir. |
| `msw` | 3.0.3 | Örnek veri için sahte API sunar. |
| `@stoplight/spectral-cli` | 6.17.0 | API belgesini denetler. |
| `vitest` | 5.1.0 | Birim testlerini çalıştırır. |
| `jsdom` | 30.1.3 | Birim testlerinde tarayıcı ortamı sağlar. |
| `@testing-library/react` | 16.3.3 | Bileşen testlerinde kullanılır. |
| `@testing-library/dom` | 10.4.1 | `@testing-library/react` bu paketi ister. |
| `@testing-library/jest-dom` | 7.0.1 | Testlere ek denetimler ekler. |
| `@testing-library/user-event` | 14.6.8 | Testlerde kullanıcı hareketini taklit eder. |
| `@playwright/test` | 1.64.1 | Tarayıcı testlerini çalıştırır. |
| `@axe-core/playwright` | 4.14.0 | Tarayıcı testlerinde erişilebilirlik taraması yapar. |
| `axe-core` | 4.14.0 | Birim testlerinde erişilebilirlik taraması yapar. |
| `eslint` | 10.14.0 | Kod kurallarını denetler. |
| `@eslint/js` | 10.0.1 | ESLint 10 ile gelen temel kurallardır. |
| `typescript-eslint` | 8.72.1 | TypeScript kurallarını denetler. |
| `eslint-plugin-react-hooks` | 7.1.1 | React kancalarının kurallarını denetler. |
| `globals` | 17.14.0 | ESLint için ortam değişkenlerini tanımlar. |
| `prettier` | 3.9.10 | Kod biçimini düzenler. |
| `@types/react` ve `@types/react-dom` | 19.3.0 | React 19 türleridir. |
| `@types/node` | 26.6.6 | Node.js türleridir. |

## TypeScript neden 7.x değil?

TypeScript 7.x yayımlandı. Ama iki araç bu sürümü desteklemez:

- `typescript-eslint` 8.72.1, TypeScript 6.1 öncesini destekler.
- `openapi-typescript` 7.13, TypeScript 5.x ister.

Bu yüzden TypeScript 5.9.3 seçildi.

## Çeviri paketleri neden en yeni sürüm değil?

`react-i18next` 18.x sürümü çok yenidir. Bu sürüm iki hafta kuralını geçmez. Ayrıca `i18next` 27 sürümünü ister.

Bu yüzden `react-i18next` 17.1.12 ve `i18next` 26.7.1 birlikte seçildi.

## Pro bileşenler neden kurulmadı?

`AGENTS.md` dosyası `@ant-design/pro-components` paketini de anar. Bu paket kurulmadı.

Nedenler şunlardır:

1. Paketin son kararlı sürümü 2.8.10 sürümüdür.
2. Bu sürüm yalnız `antd` 4.24 ve 5.11 serilerini destekler.
3. `antd` 6 desteği yalnız 3.x deneme sürümlerinde vardır. Deneme sürümü seçme kuralına uymaz.
4. `@ant-design/x` 2.x sürümü `antd` 6 ister.
5. Aynı uygulamada `antd` 5 ve `antd` 6 birlikte kullanılamaz.

Karar şudur: Uygulama şimdi `antd` 6 ve `@ant-design/x` 2 ile kurulur. Tablolar ve formlar `antd` içindeki `Table` ve `Form` ile yapılır. Bu parçalar `src/katalog/` içinde sarılır.

Bu konu sonraki işlere eklendi. Pro bileşenlerin `antd` 6 için kararlı sürümü çıkabilir. O zaman bu karar yeniden incelenir.

## Katman sınırı kuralı

Özellik klasörleri birbirini içe aktarmamalı. Bu kural ESLint ile denetlenir.

Kural ek bir eklenti olmadan yazıldı. Kural `eslint.config.js` dosyasının içinde yerel bir kuraldır. Adı `sinir/katman-siniri` olur. Kuralın testi `scripts/sinir-denetim.test.mjs` dosyasındadır.

## Sonuçlar

- Paket sürümü yalnız yeni bir kararla değişir.
- Yeni sürüm de aynı seçme kuralına uyar.
- Pro bileşenler kararı açık bir sonraki iş olarak kalır.
