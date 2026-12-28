# Tasarım sistemi

Bu belge bütün ekranların ortak tasarım kurallarını anlatır. Ekranlar kendi ölçüsünü yazmaz. Ekranlar ana bileşenleri kullanır.

## Görünüş dili

- Kenarlıklı kutu bir alandır. Kullanıcı bu alana yazar ya da bu alandan seçer.
- Dolgulu kutu bir düğmedir. Kullanıcı düğmeye basar ve bir iş olur.
- Aşağı bakan ok bir liste açılacağını söyler. Liste açan her düğmede bu ok vardır.
- Ekranda en çok bir koyu düğme vardır. Bu düğme ekranın ana işidir.

## Tek ölçü

| Yer | Ölçü |
| --- | --- |
| Düğme ve alan yüksekliği | 44 piksel |
| Düğmenin yan iç boşluğu | 16 piksel |
| Düğme yazısı | 16 piksel |
| Düğme ve alan köşesi | Orta yarıçap |
| İki düğmenin arası | 8 piksel |
| İki form alanının arası | 16 piksel |
| Etiket ile alanın arası | 4 piksel |
| Alan ile yardım yazısının arası | 4 piksel |
| Kartın iç boşluğu | 16 piksel |
| İki kartın arası | 16 piksel |

Bu ölçüler `src/tasarim/tokenlar.ts` ve `src/katalog/dugme.module.css` dosyalarındadır.

## Ana bileşenler

| İş | Bileşen |
| --- | --- |
| Ekranın ana işi | `AnaDugme` |
| Öteki işler | `IkincilDugme` |
| Yazısız küçük düğme | `IkincilDugme` ve `yalnizSimge` |
| Liste açan düğme | `SecimDugmesi` |
| Yan yana düğmeler | `EylemSatiri` |
| Form | `SemaForm` |
| Açılan seçim kutusu | `MarkaliSecim` |
| Kaydın üst kartı | `KayitBasi` |
| Telefondaki alt çubuk | `AltCubukluSayfa` |

Kaydın üst kartında sıra hep aynıdır. Önce ad ve durum gelir. Sonra kısa bilgi gelir. En altta eylemler durur.

## Karar kuralları

Bileşen biçimini kendisi seçmez. Durumunu kural listesine verir. İlk uyan kural kararı verir. Kurallar `src/tasarim/sistem/kurallar.ts` dosyasındadır.

### Yan yana düğmeler çizilirken

| Kural | Koşul | Karar |
| --- | --- | --- |
| `eylem-1` | Gösterilecek düğme yoksa | Satır çizilmez. |
| `eylem-2` | Telefonda, kaydın üst kartında birden çok eylem varsa | Simgeli karolar tek satırda durur. |
| `eylem-3` | Telefonda kısa adlı üç düğme varsa | Üç düğme tek satırda durur. |
| `eylem-4` | Telefonda başka bir yerdeyse | Düğmeler satırı eşit paylaşır. |
| `eylem-5` | Geniş ekrandaysa | Düğme yazısı kadar yer tutar. |

### Alt çubuk çizilirken

| Kural | Koşul | Karar |
| --- | --- | --- |
| `cubuk-1` | Geniş ekrandaysa | Çubuk çizilmez. |
| `cubuk-2` | Kayıt açılamadıysa | Çubuk çizilmez. Dönüş bağlantısı sayfanın üstündedir. |
| `cubuk-3` | Sayfanın ana düğmesi yoksa | Çubuk çizilmez. Dönüş bağlantısı sayfanın üstündedir. |
| `cubuk-4` | Telefonda kayıt hazırsa | Çubuk ana düğmeyi ve dönüş düğmesini taşır. |

### Seçim kutusu açılırken

| Kural | Koşul | Karar |
| --- | --- | --- |
| `secim-1` | Ondan çok seçenek varsa | Kullanıcı listede yazarak arar. |
| `secim-2` | On ya da daha az seçenek varsa | Liste doğrudan açılır. |

### Liste araçları çizilirken

| Kural | Koşul | Karar |
| --- | --- | --- |
| `arac-1` | Telefonda ikiden çok araç varsa | Simge üstte, kısa ad altta durur. |
| `arac-2` | Öteki durumlarda | Simge ve ad yan yanadır. |

### Form alanı çizilirken

| Kural | Koşul | Karar |
| --- | --- | --- |
| `alan-1` | Telefondaysa ya da uzun yazı alanıysa | Alan tam genişliktedir. |
| `alan-2` | Sayı ya da tarih alanıysa | Alan dardır. |
| `alan-3` | Öteki alanlarda | Alan orta genişliktedir. |

## Denetim

`npm run denetim:sistem` komutu ekranları denetler. Komut şu üç durumda hata verir:

1. Ekran, düğmenin yüksekliğini, iç boşluğunu, yazı boyunu ya da köşesini kendisi yazmıştır.
2. Ekran, ortak düğme yerine antd'nin `Button` bileşenini kullanmıştır.
3. Ortak düğmeye verilen sınıf bir ölçü yazmıştır.

`kurallar.test.ts` bu belgedeki kural adlarını koddaki adlarla karşılaştırır. Kural eklerseniz belgeyi de güncelleyin.
