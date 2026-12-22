# 1. Esneklik modeli

Bu belge sistemin esnekliğini tanımlar. Diğer bütün belgeler bu modele dayanır.

Belge 18 Kasım 2026 Çarşamba günü yazıldı.

## Amaç

Murat Bey yeni bir ortak türü ekleyebilmeli. Türün kurallarını ekrandan kurabilmeli. Yeni bir özel durumu da kod beklemeden tanımlayabilmeli.

Örnek istek şudur: "Marka elçisi bağlantı paylaşır. Müşteri 4 ay sonra satın alırsa elçi yine kazanır." Bu istek kod değişikliği olmadan kurulabilmelidir.

## Drupal benzetmesi

Drupal'da her içeriğin bir türü vardır. Her türün kendi alanları vardır. Davranış eklentilerle değişir.

Bu sistemde de aynı mantık kullanılır:

| Drupal | Bu sistem | Örnek |
|---|---|---|
| İçerik türü | Ortak türü | Çözüm ortağı |
| Türün alanları | Tür alanları | Vergi numarası, uzmanlık alanı |
| Eklenti | Kural bloğu | Kota bloğu, pay bölme bloğu |
| Görünüm | Görünürlük politikası | Ortak altındaki ağın toplamını görür |
| Sürüm | Kural seti sürümü | 1 Ocak 2027 Cuma gününden geçerli sürüm |

## Yedi temel kavram

### 1. Ortak türü

Ortak türü bir ortak grubunun kimliğidir. Murat Bey istediği kadar tür ekler.

Bir ortak türü şu bilgileri taşır:

- adı ve kısa adı, örneğin "Çözüm ortağı" ve `cozum-ortagi`,
- yapabildiği katkılar, örneğin tanıştırma ve satışı kapatma,
- ödeme biçimi: nakit, ücretsiz kullanım ya da bordro,
- tür alanları,
- geçerli kural seti,
- varsayılan vergi profili,
- görünürlük politikası.

Başlangıçta dört tür kurulur: Çözüm ortağı, Kadrolu uzman, Mevcut müşteri ve Marka elçisi.

### 2. Tür alanları

Her türün kendine özel bilgi alanları olabilir. Alanlar JSON Schema ile tanımlanır. JSON Schema, bir verinin hangi alanlardan oluştuğunu anlatan standart bir biçimdir.

Örnek: Marka elçisi türünde "sosyal medya hesabı" alanı vardır. Kadrolu uzman türünde "SGK sicil numarası" alanı vardır.

- Sunucu her kaydı bu şemaya göre doğrular.
- Ön yüz formu bu şemadan kendisi çizer. Yeni alan için ön yüz kodu yazılmaz.

### 3. Kural seti

Kural seti bir türün hakediş kurallarıdır. Kural seti kural bloklarının sıralı listesidir.

Kural setinin dört özelliği vardır:

1. **Sürümlüdür.** Her değişiklik yeni sürüm açar.
2. **Yürürlük tarihi vardır.** Örneğin "1 Ocak 2027 Cuma gününden itibaren geçerli".
3. **Onaylanınca değişmez.** Onaylı sürüm düzenlenemez. Değişiklik için yeni taslak açılır.
4. **Önce denenir.** Taslak, yayından önce geçmiş veriyle denenir. Bu denemeye senaryo denir.

### 4. Kural bloğu

Kural bloğu tek bir kuralı hesaplayan parçadır. Her bloğun üç parçası vardır:

- **Ayar şeması:** Bloğun hangi ayarları aldığını söyler. Ön yüz ayar formunu bu şemadan çizer.
- **Hesap işlevi:** Girdiyi alır ve sonuç verir. Veritabanına dokunmaz.
- **Açıklama işlevi:** Sonucu yalın Türkçe bir cümleyle anlatır. Örneğin "Bu ay 132.000 ₺ tahsilat yaptınız. Bu yüzden oranınız %30 oldu."

Blok kataloğu şunlardır:

| Blok | Görevi | 19ekim karşılığı |
|---|---|---|
| Takip süresi | Bağlantının ve tanıştırmanın geçerlilik süresi | Tanıştırmanın geçerlilik süresi |
| Taban oran | Katkı türüne göre ilk oran | İlk 12 ayın oranı |
| Kota | Ciro eşiği ve eklenen puan | Seviye atlamak için gereken aylık ciro, seviye atlayınca eklenen puan |
| Kıdem | Müşterinin yaşına göre oran | 13. aydan sonraki oranlar, sonraki 4 yılın payı |
| Hak kazanma şartı | Koşul sağlanmazsa payı keser | İlk 12 ayda K1 kuralı |
| Pay bölme | İki kişi varsa payı böler | Ahmet tanıştırır, Mehmet kapatır. İlk satışta ve kota artışında pay. |
| Maaş ve prim | Kota üstü prim hesaplar | Kadrolu uzmanın prim koşulları |
| Ücretsiz kullanım | Nakit yerine kullanım süresi verir | Mevcut müşterinin tavsiyesi |
| Ağ payı | Üst ortaklara pay verir | Çok seviyeli ağ |
| Geri alma | İade ve ayrılmada payı düzeltir | İade ve iptal kuralı |
| Ödeme takvimi | Ne zaman, ne kadar ödenir | %70 ve %30 bölünmesi, asgari tutar |
| Koşullu kural | Kod olmadan özel durum tanımlar | Marka elçisinin özel durumları |

### 5. Koşullu kural bloğu

Koşullu kural bloğu en esnek bloktur. "Eğer bu koşul varsa şunu yap" biçiminde çalışır. Koşullar güvenli bir ifade diliyle yazılır.

Örnek kural şudur:

> Eğer ortak türü "Marka elçisi" ise ve müşteri bağlantıya 120 gün içinde tıkladıysa tanıştırma geçerlidir.

İfade dili için JSONLogic adaylardan biridir. JSONLogic, kuralı JSON olarak yazan bir biçimdir. Aynı kural hem sunucuda hem ön yüzde çalışır. Böylece Murat Bey kuralı kaydetmeden önce sonucunu görür.

İfade dili kod çalıştırmaz. Yalnız izin verilen alanları ve işlemleri kullanır. Kütüphane seçimi uygulama aşamasında bakım durumuna göre yapılır.

### 6. Hesap hattı

Hesap hattı blokların çalışma sırasıdır. Sıra sabittir. Böylece aynı olay her zaman aynı sırayla işlenir.

1. Olay alınır. Örneğin "fatura ödendi".
2. Müşterinin ortağı bulunur.
3. Katkı türü belirlenir: tanıştırma ya da kapatma.
4. Taban oran uygulanır.
5. Kota uygulanır.
6. Kıdem oranı uygulanır.
7. Pay bölme uygulanır.
8. Hak kazanma şartı kontrol edilir.
9. Ağ payı hesaplanır.
10. Geri alma kontrol edilir.
11. Vergi hesaplanır.
12. Ödeme takvimi yazılır.

Her adım bir iz bırakır. İz şu bilgileri tutar:

- hangi blok çalıştı,
- hangi kural sürümü kullanıldı,
- girdi neydi,
- sonuç neydi.

Murat Bey bir tutara tıklayınca bu izi görür. Ortak da kendi tutarının izini görür.

### 7. Eklenti kaydı

Yeni bir blok türü gerekirse geliştirici yeni bir blok yazar. Blok `hooks.py` dosyasında kaydedilir. Çekirdek koda dokunulmaz.

Her yeni blok şu dört şartı sağlamadan kabul edilmez:

1. ayar şeması,
2. saf hesap işlevi,
3. Türkçe açıklama işlevi,
4. önce yazılmış testleri.

## Ciro tanımı da bir ayardır

19ekim'de "aylık ciro" belirsizdi. Kullanıcı "ayın bütün tahsilatı" kararını verdi. Bu karar koda yazılmaz. Kota bloğunun bir ayarı olur.

Kota bloğunun ciro ayarı üç seçenek alır:

- ortağın o ayki bütün tahsilatı,
- yalnız o ay kapanan yeni satışlar,
- fatura tutarı.

Oranın uygulanma biçimi de bir ayardır:

- ulaşılan oran ayın bütün cirosuna uygulanır,
- ya da her eşiğin oranı yalnız kendi dilimine uygulanır.

## Görünürlük politikası

Her türün görünürlük politikası vardır. Politika ortağın ağında neyi göreceğini söyler.

Örnek politika şudur:

- Ortak kendi bütün kayıtlarını görür.
- Ortak 2 seviye altındaki kişilerin adını görür.
- Ortak alttaki kişilerin yalnız toplam hakedişini görür. Müşteri adlarını görmez.

Bu politika sunucuda uygulanır. Ön yüz yalnız izin verilen veriyi alır.

## Senaryo ve gölge hesap

### Senaryo

Murat Bey yeni bir kural taslağı hazırlar. Yayınlamadan önce "Dene" düğmesine basar. Sistem taslağı geçmiş veriyle hesaplar. Sonucu eski kuralla yan yana gösterir.

Örnek sonuç şudur: "Bu taslakla geçen 12 ayda ortaklara 1,2 milyon ₺ daha fazla ödenirdi."

19ekim simülasyonu ilk senaryo verisidir.

### Gölge hesap

Yeni kural yayınlandıktan sonra eski kural bir süre arka planda çalışmaya devam eder. Sistem iki sonucu karşılaştırır. Fark beklenenden büyükse Murat Bey uyarı alır.

## Değişmeyen kurallar

Bu kurallar esnekliğin sınırıdır. Ayarla değiştirilemez:

1. Hakediş defteri silinmez. Düzeltme ters kayıtla yapılır.
2. Geçmiş hesap kendi tarihindeki kural sürümüyle yapılır.
3. Aynı olay iki kez işlenmez. Her olayın tek bir kimliği vardır.
4. Yetki kontrolü sunucuda yapılır. Ön yüze güvenilmez.
5. Yapay zekâ kural yayınlayamaz ve ödeme onaylayamaz. Yalnız taslak hazırlar. Onayı Murat Bey verir.
