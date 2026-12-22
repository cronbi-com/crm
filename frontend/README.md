# Satış Ortaklığı paneli

Bu depo Satış Ortaklığı panelinin ön yüzünü içerir.

## Uygulama ne yapar?

Satış ortakları bu panelde kazançlarını görür. Bu kazanca hakediş denir.

İşletme sahibi de bu paneli kullanır. Sahip ortak türlerini, kuralları ve ay kapanışını yönetir. Ödemeleri, vergiyi ve kârlılığı da buradan izler.

Panel yalnız bir HTTP API ile konuşur. Hesaplamaları sunucu yapar. Ön yüz yalnız sunucudan gelen veriyi gösterir.

## Gerekenler

Bilgisayarınızda şu iki araç kurulu olmalı:

- Node.js 24 ya da daha yeni bir sürüm,
- npm.

## Kurulum

1. Depoyu bilgisayarınıza indirin.
2. Terminalde depo klasörünü açın.
3. Bağımlılıkları kurun: `npm ci`.

## Uygulamayı açma

1. Geliştirme sunucusunu başlatın: `npm run dev`.
2. Tarayıcıda `http://localhost:5600` adresini açın.

Sunucu 5600 numaralı kapıyı kullanır. Bu kapı doluysa başka bir kapı seçin. Örneğin `PORT=5700 npm run dev` yazın.

## Örnek veri

Gerçek sunucu henüz hazır değil. Bu yüzden uygulama örnek veriyle çalışır. Örnek veri tarayıcının içinde üretilir.

Örnek veri açıkken ekranın üstünde "Örnek veri" bandı görünür. Bu bant, verinin gerçek olmadığını söyler.

Örnek veriyi kapatmak isterseniz şunu yazın: `VITE_ORNEK_VERI=kapali npm run dev`. Bu durumda uygulama gerçek API'yi arar.

## Testler

1. Bütün kalite kapılarını çalıştırın: `npm run kalite`.
2. Tarayıcı testlerini çalıştırın: `npm run test:e2e`.

`npm run kalite` komutu şu denetimleri sırayla yapar:

- tür denetimi,
- kod kuralları denetimi,
- biçim denetimi,
- birim testleri,
- eksik çeviri anahtarı denetimi,
- Türkçe metin denetimi,
- renk karşıtlığı denetimi,
- odak göstergesi denetimi,
- hareket denetimi,
- API belgesi denetimi,
- derleme.

Tarayıcı testleri yalnız Chromium ve WebKit ile çalışır. Firefox ile test yapılmaz.

Tarayıcı testleri kendi sunucusunu başlatır. Bu sunucu 5601 numaralı kapıyı kullanır. Başka bir kapı için `E2E_PORT` değerini değiştirin. Örneğin `E2E_PORT=5650 npm run test:e2e` yazın.

Tarayıcılar kurulu değilse önce şunu çalıştırın: `npx playwright install chromium webkit`.

## Örnek veriyi yeniden üretme

Örnek veri `veri/simulasyon/` klasöründeki dosyalardan üretilir. Bu dosyalar değişirse örnek veriyi yeniden üretin: `npm run fixtur:uret`.

Üretilen dosyalar `src/baglanti/api/mock/veri/` klasörüne yazılır.

## API türlerini yeniden üretme

API belgesi `api/openapi.yaml` dosyasıdır. Belge değişirse TypeScript türlerini yeniden üretin: `npm run api:tipler`.

Üretilen türler `src/baglanti/api/tipler.ts` dosyasına yazılır. Bu dosyayı elle düzenlemeyin.

API belgesini denetlemek için şunu çalıştırın: `npm run api:denetim`.

## Klasörler

| Klasör           | İçinde ne var?                                      |
| ---------------- | --------------------------------------------------- |
| `api/`           | API belgesi                                         |
| `src/uygulama/`  | Uygulama kabuğu, adres tablosu ve biçimlendiriciler |
| `src/ozellik/`   | Her ekranın kendi klasörü                           |
| `src/katalog/`   | Onaylı arayüz parçaları                             |
| `src/tasarim/`   | Renk, yazı, boşluk ve hareket değerleri             |
| `src/baglanti/`  | API istemcisi, oturum ve örnek veri                 |
| `src/ceviri/tr/` | Ekrandaki bütün Türkçe metinler                     |
| `scripts/`       | Denetim ve üretim betikleri                         |
| `testler/`       | Tarayıcı testleri                                   |
| `docs/kararlar/` | Mimari kararlar                                     |
| `docs/plan/`     | Ürün ve teknik plan                                 |

## Kurallar

Bu depoda çalışan herkes önce `AGENTS.md` dosyasını okur. Bu kural insanlar ve yapay zekâ ajanları için geçerlidir.

Önemli kararlar `docs/kararlar/` klasöründedir.
