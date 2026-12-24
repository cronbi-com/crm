# Yapay zekâ ayar ekranı: ölçümler

Bu belge ekrandan sayılan pikselleri yazar.
Ölçüm 23 Aralık 2026 Çarşamba günü yapıldı.
Sayıları `testler/olcum/yapay-zeka-ayar.olcum.ts` betiği saydı.
Betik Chromium ve WebKit ile çalıştı. İki tarayıcı aynı sayıları verdi.
Ölçümden önce Roboto yazı tipi yüklendi.
Ölçüm örnek veriyle yapıldı. Gerçek cihaz kullanılmadı.

## 320 × 480 piksel

Aydınlık ve karanlık temada sayılar aynıdır.

| Ölçü | Sayı |
| --- | --- |
| Sayfanın sol ve sağ kenar boşluğu | 16 piksel |
| Başlık ile cevap bölümü arası | 12 piksel |
| Bölümler arası | 32 piksel |
| Sağlayıcı yüzeyleri arası | 16 piksel |
| Sağlayıcı yüzeyinin iç boşluğu | 16 piksel |
| En küçük dokunma hedefi | 44 piksel yüksek |
| En küçük yazı | 14 piksel |
| Gövde yazısı | 16 piksel |
| Üstteki sabit çubuk | 112,5 piksel |
| Alttaki sabit çubuk | 64 piksel |
| Sabit çubukların toplamı | 176,5 piksel |
| Sabit çubuklar arasında kalan alan | 303,5 piksel |
| Yatay taşma | 0 piksel |
| Sayfanın boyu | 4950 piksel |

Sabit çubuklar ilk 480 pikselin 176,5 pikselini kaplar.

### İlk görünüm

Örnek veri şeridi 110 piksel yüksektir. Şerit sabit değildir, kaydırınca gider.
Gerçek sunucuda örnek veri şeridi hiç yoktur.

Sayfa açılınca cevap cümlesi 403. pikselde biter.
Alttaki çubuk 416. pikselde başlar. Cümle kaydırmadan görünür.

Sayfa açılınca ana düğme 455. pikselde biter.
Düğme o anda alttaki çubuğun arkasındadır.
Kullanıcı sayfayı 40 piksel kaydırınca düğme görünür.

Şerit kayınca cevap cümlesi 225. pikselde başlar.
Ana düğme 337. pikselde biter.
İkisi de iki sabit çubuğun arasında, 112,5 ile 416 piksel arasında durur.

## 1440 × 900 piksel

Aydınlık ve karanlık temada sayılar aynıdır.

| Ölçü | Sayı |
| --- | --- |
| İçeriğin sol ve sağ kenar boşluğu | 32 piksel |
| Başlık ile cevap bölümü arası | 12 piksel |
| Bölümler arası | 48 piksel |
| Sağlayıcı yüzeyleri arası | 16 piksel |
| Sağlayıcı yüzeyinin iç boşluğu | 16 piksel |
| En küçük dokunma hedefi | 44 piksel yüksek |
| En küçük yazı | 14 piksel |
| Gövde yazısı | 16 piksel |
| Üstteki sabit çubuk | 78 piksel |
| Alttaki sabit çubuk | yok |
| Yatay taşma | 0 piksel |
| Sayfanın boyu | 5123 piksel |

Sayfa açılınca cevap cümlesi 385. pikselde, ana düğme 437. pikselde biter.
İkisi de ilk 900 pikselin içindedir.

## Görüntüler

Her görüntü dört kez vardır: iki boyut ve iki tema.

1. `1-ilk-gorunum` görüntüsü sayfa açılınca görünen ekranı gösterir.
2. `2-cubuk-yapisik` görüntüsü örnek veri şeridi kaydıktan sonraki ekranı gösterir.
3. `3-anahtarlar` görüntüsü açık bir sağlayıcıyı ve anahtarlarını gösterir.
4. `4-anahtar-cekmecesi` görüntüsü anahtar ekleme çekmecesini gösterir.
5. `5-tam-sayfa` görüntüsü sayfanın tamamını gösterir.

Sayıların tamamı `olcumler-chromium.json` ve `olcumler-webkit.json` dosyalarındadır.
