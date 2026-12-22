# 0009. Ekranda yetkiye göre görünen bölüm, blok ve alanlar

Bu karar 19 Kasım 2026 Perşembe günü alındı.

Bu karar kabul edildi.

## Bağlam

Eskiden iki ana ekran vardı. Ortak "Bugün" ekranını açıyordu. Yönetim ekibi "Özet" ekranını açıyordu.

Murat Bey iki ekranın birleşmesini istedi. Murat Bey şöyle dedi:

> "Hepsi Bugün adlı sayfada birleşsin. Yetkisi olan, yetkili olduğu field, block, section görür."

Bu yüzden herkes aynı ekranı açar. Herkes yalnız izni olan parçaları görür.

## Karar

### 1. İzin anahtarı üç katmanlıdır

Ekran üç katmandan oluşur:

1. Bölüm, ekranın büyük parçasıdır. Anahtarı `bugun.<bolum>` olur.
2. Blok, bölümün içindeki parçadır. Anahtarı `bugun.<bolum>.<blok>` olur.
3. Alan, bloğun içindeki tek bilgidir. Anahtarı `bugun.<bolum>.<blok>.<alan>` olur.

Örneğin katkı payı rakamının anahtarı `bugun.rakamlar.sirket.katki-payi` olur.

Alt parça yalnız üst parçası da açıksa görünür. Örneğin bu rakam için iki anahtar daha gerekir: `bugun.rakamlar` ve `bugun.rakamlar.sirket`.

### 2. İzinleri sunucu verir

Ön yüz izinleri `GET /yetkiler?ekran=bugun` ucundan okur. Sunucu `{ ekran, izinler }` döner. `izinler` verilen anahtarların listesidir.

Listede olmayan parça ekranda görünmez.

### 3. Asıl yetki sunucudadır

Ön yüzdeki gizleme yalnız kolaylıktır. Sunucu izin verilmeyen veriyi hiç göndermez.

Örneğin operasyon rolü özet isteğinde tutarları almaz. Katkı payını da almaz. Muhasebe rolü karar sayısını almaz.

Son olayları görme izni olmayan rol `/hareketler` ucundan 403 alır.

Örnek sunucu bu tabloyu `src/baglanti/api/mock/yetkiler.ts` dosyasından okur. Özet işleyicisi de aynı tabloyu kullanır.

### 4. Ön yüz parçaları

Ön yüz parçaları `src/uygulama/hooks/useYetkiler.tsx` dosyasındadır. Üç parça vardır:

- `useYetkiler(ekran)` izinleri sunucudan okur.
- `yetkiliMi(izinler, anahtar)` anahtarın ve üst anahtarların açık olup olmadığını söyler. Görünüm modeli bunu kullanır.
- `<Yetkili anahtar="...">` izin varsa içeriği çizer. İzin yoksa hiçbir şey çizmez.

İzinler gelene kadar ekran iskeleti bir kez görünür. Gizli içerik bir an bile görünmez.

## İzin tablosu

Aşağıda her rolün açık parçaları yazılıdır. Bir parçanın üst anahtarları da o rolde açıktır.

### Sahip

Sahip bütün anahtarları görür. Verisi gelmeyen parça yine çizilmez. Örneğin Sahip yönetim özetini alır. Bu yüzden ortağın kendi rakamları Sahip'in ekranında çizilmez.

### Muhasebe

Muhasebe para bloklarını ve ay kapanışını görür. Karar listesini ve karar düğmesini görmez.

- Cevap bölümünde ödenecek tutarı, katkı payını ve ay kapanışını görür.
- Rakamlarda tahsilatı, ortak ödemesini ve katkı payını görür.
- Ödeme halkası. Bu halka ortak ödemesinin türlere dağılımıdır.
- Ödeme günleri.
- Ay kapanışı.
- Diğer ekranlarda ödeme taleplerine ve vergi profillerine gider.

Muhasebe ekranın ana düğmesiyle ay kapanışını açar.

### Operasyon

Operasyon kararları, ay kapanışını, işleri ve son olayları görür. Tutarları ve katkı payını görmez.

- Cevap bölümünde bekleyen kararları ve ay kapanışını görür.
- Rakamlarda yalnız bekleyen karar sayısını görür.
- Yapılacaklar.
- Sizi bekleyen kararlar ve "Kararları görün" düğmesi.
- Ay kapanışı.
- Son olaylar.
- Diğer ekranlarda ortaklara gider.

### Ağ lideri

Ağ lideri kendi rakamlarını, seviyesini, işlerini ve olaylarını görür. Ayrıca kendi ağının bloğunu görür.

- Cevap bölümünde kendi kazancını ve ödeme gününü görür.
- Kendi rakamları.
- Seviye.
- Yapılacaklar.
- Son hakediş satırları.
- Son olaylar.
- Ağınız bloğu.

### Ortak

Ortak, ağ liderinin gördüklerini görür. Yalnız ağ bloğunu görmez.

## Anahtar listesi

Aşağıdaki liste bütün anahtarları gösterir. Parantez içinde anahtarı alan roller yazılıdır.

- `bugun.cevap.kendi` (Sahip, Ağ lideri, Ortak)
- `bugun.cevap.sirket` (Sahip, Muhasebe, Operasyon)
  - `.odenecek` (Sahip, Muhasebe)
  - `.katki-payi` (Sahip, Muhasebe)
  - `.kararlar` (Sahip, Operasyon)
  - `.kapanis` (Sahip, Muhasebe, Operasyon)
- `bugun.rakamlar.kendi` (Sahip, Ağ lideri, Ortak)
- `bugun.rakamlar.sirket` (Sahip, Muhasebe, Operasyon)
  - `.tahsilat` (Sahip, Muhasebe)
  - `.ortak-odemesi` (Sahip, Muhasebe)
  - `.katki-payi` (Sahip, Muhasebe)
  - `.kararlar` (Sahip, Operasyon)
- `bugun.rakamlar.odeme-dagilimi` (Sahip, Muhasebe)
- `bugun.rakamlar.odeme-gunleri` (Sahip, Muhasebe)
- `bugun.seviye.durum` (Sahip, Ağ lideri, Ortak)
- `bugun.yapilacaklar.liste` (Sahip, Operasyon, Ağ lideri, Ortak)
- `bugun.kararlar.liste` (Sahip, Operasyon)
  - `.eylem` (Sahip, Operasyon)
- `bugun.kapanis.durum` (Sahip, Muhasebe, Operasyon)
- `bugun.hareketler.liste` (Sahip, Ağ lideri, Ortak)
- `bugun.olaylar.liste` (Sahip, Operasyon, Ağ lideri, Ortak)
- `bugun.ag.kendi` (Sahip, Ağ lideri)
- `bugun.baglantilar.yonetim` (Sahip, Muhasebe, Operasyon)
  - `.odemeler` (Sahip, Muhasebe)
  - `.vergi` (Sahip, Muhasebe)
  - `.ortaklar` (Sahip, Operasyon)

## Ana düğme

Ekranda tek ana düğme vardır. Düğme izne göre seçilir:

1. Karar düğmesi açıksa düğme "Kararları görün" olur.
2. Karar düğmesi kapalıysa ve ay kapanışı açıksa düğme "Ay kapanışını görün" olur.
3. Ortak ve ağ lideri için düğme "Bu ayın ayrıntısını görün" olur.

## Sonuçlar

- `/yonetim` adresi silinmedi. Adres paylaşılmış bağlantılar için durur. Adres geçmişe kayıt açmadan "Bugün" ekranına yönlenir.
- Menülerde ayrı "Özet" bağlantısı yoktur.
- Yeni bir rol ya da parça eklenince önce bu tablo güncellenir. Sonra örnek sunucunun tablosu güncellenir.
- Gerçek sunucu gelince tablo sunucuya taşınır. Ön yüz kodu değişmez.
