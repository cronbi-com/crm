# 19ekim kural incelemesi

Bu belge 19ekim deposundaki satış ortaklığı kurallarını özetler. Kaynak `origin/main` dalıdır. Son kayıt 17 Kasım 2026 Salı günü yapıldı.

İnceleme 18 Kasım 2026 Çarşamba günü yapıldı. Bütün dosyalar yalnız okundu.

## En önemli bulgu

Depoda iki kural katmanı birlikte duruyor:

1. **Yeni katman:** "Kazanç planı" bölümüdür. 16 ve 17 Kasım 2026 kararlarıdır. Dosyası `src/data/kazancPlani.ts` dosyasıdır.
2. **Eski katman:** Rol rehberleridir. 3 Kasım 2026 kararlarıdır. Dosyaları `src/data/politikaAkislari/` ve `src/data/politikalar/` klasörlerindedir.

Sayfa iki katmanı da gösterir. Yeni plan eski katmanın yalnız birkaç değerini değiştirir. Bu değerler oran, maaş ve kota çarpanıdır. Bu iş `planliAyar` işlevinde yapılır (`kazancPlani.ts:264-276`).

Bu yüzden aynı sayfada birbiriyle çelişen sayılar görünür.

## Rol eşleşmesi

| Sekme | Koddaki adı | Durum |
|---|---|---|
| Çözüm ortağı | `cozum` | İlk sekmedir |
| Kadrolu uzman | `kadrolu` | Planın dışındadır |
| Mevcut müşteri | `tavsiye` | Çelişki var |
| Marka elçisi | `elci` | Çelişki var |

"Öncü ortak" rolü 17 Kasım 2026 kararıyla sayfadan kalktı (`PolitikaSekmeleriPage.tsx:12-15`).

## Yeni planın kuralları

Bu kurallar iki proje için de geçerlidir. Segika'da bazıları kalıcı kural olarak işaretlidir.

- Kadrolu uzman dışında herkes aynı koşulla kazanır (`kazancPlani.ts:4-8`).
- Satışı kapatan kişi demo ve kurulumu da yapar.
- Satışı kapatanın oranı %15, %20, %25 ve %30'dur. Eşikler 30.000, 70.000 ve 120.000 ₺'dir.
- Tanıştıranın oranı %0, %7, %10 ve %15'tir. iStoc eşikleri 30.000, 60.000 ve 100.000 ₺'dir. Segika eşikleri 30.000, 70.000 ve 100.000 ₺'dir.
- Ulaşılan oran ayın bütün cirosuna uygulanır (`kazancPlani.ts:122-139`).
- 13. aydan sonra satışı kapatan %10, %7 ve %5 alır. Tanıştıran %5 ve %2,5 alır.
- Kişi ilk 12 ayda K1 eşiğine ulaşmazsa 13. aydan sonra pay almaz.
- Tanıştırma 6 ay geçerlidir. Süre geçerse tanıştıran pay almaz.
- İki kişi varsa tanıştıranın oranı kapatanın oranından düşülür.
- Kadrolu uzman 50.000 ile 60.000 ₺ maaş alır. Kotası maaşın 2,5 katıdır. Prim oranı belirlenmedi.

## Eski katmandaki çelişkiler

| Konu | Yeni plan | Eski rehber |
|---|---|---|
| Mevcut müşterinin ödülü | Nakit, tanıştırma oranıyla | 2 ay ücretsiz kullanım, yılda en çok 3 tavsiye |
| Marka elçisinin oranı | K1 altında %0, K1'de %7 | Örnek hesapta %0 görünür |
| Kadrolu uzmanın primi | Belirlenmedi | iStoc'ta kota üstü %5, Segika'da %10 |
| Segika çözüm ortağı | Ortak plan | %25 ve desteği kendisi verir |
| Komisyonun tabanı | Aylık ciro | Yıllık paket bedeli |
| Ödeme zamanı | Yazılmamış | %70'i 14. gün, kalanı 60. gün |
| iStoc kadrolu uzmanı | Kota baştan başlar | İlk 2 ay kota yok |
| Segika çözüm ortağının eğitimi | Yazılmamış | Yılda 8 saat ücretsiz, fazlası saat başı 1.500 ₺ komisyondan düşülür |

Kaynaklar şunlardır: `kararlar.ts:243-288`, `satisOrtakligi.ts:133-154`, `politikaAkislari/istoc/tavsiye.ts:31-38` ve `politikaAkislari/istoc/kadrolu.ts:22-31`.

## Belirsiz kalan konular

Hesap motorunun bu sorulara cevap bulması gerekir:

1. Kota hesabındaki "aylık ciro" hangi parayı sayar? Yalnız o ay kapanan yeni satışlar mı, yoksa ortağın o ayki bütün tahsilatı mı?
2. Kota artışı yalnız satış ayında mı uygulanır, yoksa satıştan sonraki ilk 12 ayın her ayında mı? Sayfadaki sonuç kartı "Cari ay, satıştan sonraki ilk 12 aydır" der (`KazancPlaniBolumu.tsx:742`).
3. "İlk 12 ayda K1'e ulaşma" kuralı nasıl ölçülür? Koddaki örnek yalnız seçilen aylık ciroya bakar.
4. Ciroya KDV dahil mi? Fatura tarihi mi, tahsilat tarihi mi esas alınır?
5. Müşteri iade ederse ya da ayrılırsa ödenen hakediş geri alınır mı?
6. Asgari ödeme tutarı ve ödeme günü nedir?
7. Ortağın faturası ve stopaj nasıl işler?
8. Segika'da müşterinin çalışan sayısı değişirse hakediş nasıl değişir?

## İlk simülasyonun hataları

İlk simülasyon bu incelemeden önce kuruldu. Şu eksikleri vardı:

- Yalnız iStoc hesaplandı. Segika hiç yoktu.
- Kota artışı yalnız satış ayına uygulandı. Bu yorum kesin değildir.
- Mevcut müşteri nakit ödülle hesaplandı. Eski rehberdeki ücretsiz kullanım ödülü hesaba girmedi.
- Kadrolu uzmana hiç prim verilmedi.
- Ödeme zamanı, %70 ve %30 bölünmesi hesaba girmedi.
- Tanıştırma hep 2 ay içinde satışa döndü. 6 aylık sürenin aşıldığı durum denenmedi.
- iStoc'un yıllık paket seçeneği denenmedi. Bütün müşteriler aylık ödedi.
