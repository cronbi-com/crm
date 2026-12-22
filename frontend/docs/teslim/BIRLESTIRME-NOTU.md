# Birleştirme notu

Bu not birleştirme ajanının devir notudur. Ajan durursa yeni ajan buradan devam eder.

## Sıra

Paketler şu sırayla birleştirilir:

1. P3 paketi birleştirildi.
2. P7 paketi birleştirildi.
3. P2 paketi birleştirildi. Kapılar geçti.
4. P6 paketi birleştirildi. Kapılar geçti.
5. P4 paketi birleştirildi. Kapılar geçti.
6. P5 paketi birleştirildi. Kapılar geçti.
7. P1 paketi birleştirildi. Kapılar geçti.
8. Son doğrulama yapıldı. Sonuçlar RAPOR.md ve index.html dosyasındadır.

## Kurallar

- Playwright şu ayarla çalışır: `E2E_PORT=5681 PORT=5680` ve `--workers=2`.
- Yalnız bekleme aşımı olan testler yeniden çalıştırılır. Diğer hatalar incelenir.
- Birleştirme düzeltmeleri ayrı commit olur: `fix(birlestirme): ...`.
- API dosyası değişince `npm run api:tipler` çalışır.

## Ortak kararlar

1. Başlık değişkenlerinin adı `--sp-yazi-baslik1/2/3` olur. Bir test tanımsız değişkeni yakalar.
2. Başlık beklemesi `testler/yardimci.ts` içindeki `BASLIK_BEKLEME` değeridir. Değer 15 saniyedir. P4 dalındaki 60 saniye bu değere çevrilir.
3. Örnek ortak seçimi tek yerdedir: `src/baglanti/api/mock/oturumOrtakSecimi.ts`. Anahtar `sp-ornek-ortak` olur. Bütün işleyiciler ortağı `ornekOturum()` üzerinden alır.
4. Ortak test yardımcıları `src/test/` klasöründedir. Özellik ve katalog testleri bu klasörü içe aktarabilir. Test dışı kod aktaramaz.
5. P6 karar kaydı 0008 numarasını alır. 0007 P7 kararıdır.

## Sonraki işler

- P6: 0007 kararını 0008 yapın. Asistan isteklerini uygulayın.
- P4: MarkaliSecim kontrastını ve liste adını düzeltin. Bu iş P5 isteğiyle birlikte yapılır.
- P4: Örnek veri şeridi isteği P2 birleştirmesinde yapıldı.
- P5 ve P1 isteklerini paket mesajlarına göre uygulayın.
- Son doğrulamayı `docs/is-paketleri/M-BIRLESTIRME.md` dosyasına göre yapın.
