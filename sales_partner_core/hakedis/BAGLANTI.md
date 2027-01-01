# Hakediş modülünü bağlama

Bu not 22 Aralık 2026 Salı günü yazıldı.

Hakediş, ortağın bir müşteri ödemesinden kazandığı paydır.

Bu modül hakedişi hesaplar ve sözleşmedeki uçları sunar. Sözleşme, ön yüzün `api/openapi.yaml` dosyasıdır.

Modül 22 Aralık 2026 Salı günü uygulamaya bağlandı. Bu not bağlama işini adım adım anlatır.

## Bağlamanın sonucu

Bu bölüm 22 Aralık 2026 Salı günü yerel sitede ölçüldü.

- Yollar `rest.py` içindeki `YOLLAR` listesine eklendi. 45 yol başka yolla çakışmıyor.
- Altı kurallı uç ayrı bir listededir. Ayrıntı "Kurallı uçlar" bölümündedir.
- nginx kuralı bütün `/api/v1` yollarını yönlendiriciye gönderiyor. Eski kural hakediş yollarını göndermiyordu.
- Göç komutu 13 tabloyu açtı. Örnek veri 22 saniyede yüklendi.
- 170 okuma isteğinin 141'i örnek API ile aynı yanıtı verdi. Durum kodlarının hepsi aynıdır.
- Kalan farklar veriden gelir: karar listesi, projenin adı ve ağ liderinin rol listesi.
- `kararlar.py` kapanışı `hakedis.kapanis.kapanis_bul` işlevinden okuyor.
- `firsat_degisti` kancası `hooks.py` dosyasına bağlı. Müşteri, fırsatın sahibi adına kaydediliyor.
- `abonelik_odemesi` kancası bağlı değil. Müşteri bağı alanı açılana kadar iş yapmaz.
- Örnek veri ikinci bir proje açar: `segika`. Profili olmayan kullanıcı için `sp_varsayilan_proje` ayarı gerekir.
- Bench testleri `hakedis/test_frappe.py` dosyasındadır. 11 test uçları gerçek yönlendiriciden her rolle çağırır.

Denenmeyenler şunlardır:

1. `ekipleri_esitle` gerçek `Sales Team` kayıtlarıyla denenmedi. Aktarım komutu aynı işi gerçek kayıtlarla yapar ve test edildi.
2. Belge yükleme (`POST /belgeler`) gerçek dosyayla denenmedi.
3. Kural kaydında asistan taslağının bağı denenmedi. `taslaklar.py` dosyasında o işlev yok.
4. Uçlar ön yüzle birlikte tarayıcıda denenmedi.
5. Büyük veride hız ölçülmedi.

## Kelimeler

| Kelime | Anlamı |
|---|---|
| Uç | Sunucunun cevap verdiği adres. |
| Göç | Yeni tabloları veritabanına açan komut. Komutun adı `bench migrate` olur. |
| Kanca | Bir kayıt değişince Frappe'nin kendiliğinden çağırdığı kod. |
| Depo | Verinin okunduğu ve yazıldığı katman. |
| Örnek API | Ön yüzün sahte sunucusu. Bu modül onun davranışını izler. |

## Şu anki durum

- Hesap motoru ve 45 uç yazıldı. Testler Frappe kurulu olmadan çalışıyor.
- Frappe tabloları, Frappe deposu ve örnek veri yükleyicisi yazıldı ve yerel sitede çalıştırıldı.
- `rest.py` ve `hooks.py` dosyaları bağlandı. `patches.txt` dosyası değişmedi.

## 1. adım: yolları bağlayın

Bu işi `rest.py` dosyasının sahibi yapar.

1. `rest.py` dosyasının başına şu satırı ekleyin:

   ```python
   from sales_partner_core.hakedis import yollar as hakedis_yollari
   ```

2. `YOLLAR` listesinin sonuna şu satırı ekleyin:

   ```python
   *hakedis_yollari.HAKEDIS_YOLLARI,
   ```

Hakediş yanıtı `X-Ornek-Veri` başlığını kendisi yazar. `rest.py` içinde ek iş gerekmez.

## 2. adım: tabloları açın

Göç komutu 13 yeni tablo açar. Tabloların adı `SP HK` ile başlar.

| Tablo | İçerik |
|---|---|
| `SP HK Ortak` | Satışa aracılık eden kişi. |
| `SP HK Ortak Turu` | Ortak türü ve görünürlük politikası. |
| `SP HK Kural Seti` | Türün sürümlü kural seti. Bloklar kaydın içindedir. |
| `SP HK Vergi Profili` | Belge türü, KDV ve stopaj oranı. |
| `SP HK Musteri` | Satışı kapanan müşteri. |
| `SP HK Gelir Olayi` | Müşterinin ödemesi. |
| `SP HK Hakedis Satiri` | Hakediş defterinin satırı. |
| `SP HK Prim Satiri` | Kadrolu uzmanın aylık maaşı, kotası ve primi. |
| `SP HK Kullanim Odulu` | Mevcut müşterinin ücretsiz kullanım ödülü. |
| `SP HK Ay Kapanisi` | Ayın kapanış durumu, farkları ve geçmişi. |
| `SP HK Odeme Talebi` | Bir ortağa bir ay için ödenecek tutar. |
| `SP HK Baglanti` | Ortağın takip bağlantısı. |
| `SP HK Senaryo` | Taslak kuralın geçmiş veriyle denemesi. |

Tablo tanımları elle yazıldı. Örnek alınan dosya `sp_proje.json` dosyasıdır.

Göçten sonra şunları denetleyin:

1. Göç komutu hata vermeden bitmeli.
2. Her tabloda `anahtar` ve `veri` alanı olmalı.
3. `SP HK Hakedis Satiri` tablosunda `kesin` alanı olmalı.

### Tabloların düzeni

Her kayıt iki tür alan taşır.

- Süzgeç alanları kaydı bulmaya yarar. Örneğin `proje`, `ortak_kodu` ve `ay`.
- `veri` alanı sözleşmedeki kaydın tamamını JSON olarak tutar. Uçlar kaydı bu alandan okur.

Bu düzen boş değer ile sıfırı ayırır. Örneğin kota seviyesi boş olabilir ya da 0 olabilir.

Tabloların yönetim ekranı salt okunurdur. Kayıtları yalnız `frappe_depo.py` yazar.

Eşleştirme belgesi blokları ayrı tabloda önermişti. Bu modül blokları kural setinin içinde tutar.

## 3. adım: örnek veriyi yükleyin

Örnek veri isteğe bağlıdır. Yalnız deneme sitesinde yükleyin.

```
bench --site <site> execute sales_partner_core.hakedis.tohum.calistir
```

- Komut yeniden çalışınca kayıtları ikinci kez eklemez.
- Komut gerçek verinin üstüne yüklemez. Tablolarda başka kayıt varsa durur.
- Örnek veri yüklüyken sunucu bugünü 18 Kasım 2026 Çarşamba günü sayar.
- Örnek veriyi `tohum.temizle` komutu siler.

Yükleme yaklaşık 12.000 kayıt yazar. Yerel sitede 22 saniye sürdü.

## 4. adım: kancaları bağlayın

Bu işi `hooks.py` dosyasının sahibi yapar. Kancalar `hakedis/kancalar.py` dosyasındadır.

### Müşteri ödemesi

Hakediş müşterinin ödemesinden doğar. Ödemeyi motora şu işlev verir:

```python
sales_partner_core.hakedis.kancalar.odeme_kaydet(kimlik, musteri_kodu, tarih, tutar)
```

- `kimlik` ödemenin tekil kimliğidir. Aynı kimlik ikinci kez gelirse yeni satır doğmaz.
- Tutar Türk lirasıdır.
- İadeyi `odeme_iade_et(kimlik)` işler.

`tradehub_core` kuruluysa ödeme kaydı `Subscription Payment` tablosundadır. Kanca satırı şudur:

```python
"Subscription Payment": {"on_update": "sales_partner_core.hakedis.kancalar.abonelik_odemesi"},
```

Bu kanca bugün iş yapmaz. `Subscription Payment` kaydında müşteriyi gösteren alan yoktur.

Kanca `sp_musteri_kodu` alanını okur. Bu alanı açma kararı proje sahibindedir.

### Kazanılan fırsat

Kazanılan fırsat tek başına hakediş satırı açmaz. Fırsat yalnız müşteriyi kaydeder.

```python
"CRM Deal": {"on_update": "sales_partner_core.hakedis.kancalar.firsat_degisti"},
```

- `hooks.py` içinde `CRM Deal` için bir kanca zaten var. Yeni satır o sözlüğe eklenir.
- Kanca fırsatın sahibini satışı kapatan ortak sayar. Sahip, CRM'deki satış temsilcisidir (`sahip_kodu`).
- Ortak önce `SP HK Ortak` kaydının `kullanici` alanından bulunur. Alan boşsa kullanıcının profilindeki ortak kodu kullanılır.
- Fırsatın sahibi ortak değilse kanca iş yapmaz.
- Kanca `sp_tanistiran`, `sp_tanistirma_tarihi`, `sp_paket` ve `sp_odeme_tipi` alanlarını okur.
- Bu dört alan henüz açılmadı. Alan yoksa kanca boş sayar.

### Satış ekipleri

`tradehub_core` kuruluysa satış ekipleri ağın bir seviyesini verir. Lider, üyelerin üst ortağı olur.

```
bench --site <site> execute sales_partner_core.hakedis.kancalar.ekipleri_esitle
```

Komut `Sales Team` tablosu yoksa iş yapmaz.

### Kullanıcı ile ortağın bağı

Kancalar kullanıcıyı `SP HK Ortak` kaydının `kullanici` alanından bulur.

Bu yüzden her saha kullanıcısı için bir ortak kaydı gerekir. Kaydı açan ekran henüz yok.

## `tradehub_core` ile çift sayımı önleme

Proje sahibinin kuralı şudur: iki sistem çakışırsa bu modül geçerlidir. Eski veri kaybolmaz.

- Bu modül `Field Commission` tablosuna yazmaz. Tabloyu yalnız aktarım komutu okur.
- Bu modül `tradehub_core` kodunu içe aktarmaz. Her bağ önce tablonun varlığına bakar.
- `tradehub_core` kendi kancasıyla fırsattan hakediş üretebilir. Kanca `custom_subscription_plan` alanını ister.
- Bu alan bugün açık değildir. Bu yüzden eski kanca bugün kayıt açmaz. Bu durum bench testiyle ölçüldü.
- Bu alan açılırsa aynı satış iki yerde hakediş doğurur. Alanı açmayın.

## Eski hakediş kayıtlarının aktarımı

Aktarım komutu `hakedis/aktar.py` dosyasındadır. Komut 22 Aralık 2026 Salı günü yazıldı.

Önce deneme çalışmasını yapın. Deneme hiçbir şey yazmaz, yalnız rapor verir:

```
bench --site <site> execute sales_partner_core.hakedis.aktar.calistir --kwargs "{'proje': 'segika'}"
```

Raporu inceleyin. Sonra kayıtları yazın:

```
bench --site <site> execute sales_partner_core.hakedis.aktar.calistir --kwargs "{'proje': 'segika', 'deneme': False}"
```

- `proje` yeni açılacak ortakların projesidir. Verilmezse sitenin varsayılan projesi kullanılır.
- `tur` yeni açılacak ortakların türüdür. Verilmezse `cozum-ortagi` kullanılır.
- Komut yeniden çalışınca aynı kaydı ikinci kez aktarmaz.
- Komut eski tabloya hiçbir şey yazmaz ve oradan hiçbir şey silmez.

Eşleme şöyledir:

| Eski kayıt | Bu modüldeki karşılığı |
|---|---|
| Kaydın `agent` kullanıcısı | `SP HK Ortak`. Ortak yoksa açılır. Kod örneği: `segika-saha-01`. |
| Etkin `Sales Team` kaydı | Lider, üyelerin üst ortağı olur (`ust_ortak_kodu`). |
| Kaydın fırsatı (`deal`) | `SP HK Musteri`. Müşteri yoksa açılır. |
| Kaydın kendisi | `SP HK Hakedis Satiri`. Satır düzeltme satırıdır. Kimliği `HS-FC-<eski kaydın adı>` olur. |

- Satırın `kaynak_turu` ve `kaynak_adi` alanları eski kaydı gösterir. Örnek: `Field Commission` ve `FC-2026-00001`.
- Satır düzeltme satırıdır. Motor bu satırı yeniden hesaplamaz ve silmez.
- Tutar eski kayıttaki tutardır. Aktarım tutarı değiştirmez.
- Onay bekleyen ve onaylanan kayıt bu ayın satırı olur. Ay kapanışında incelenir ve ödenir.
- Eski sistemde ödenen kayıt için ikinci bir eksi satır yazılır. Böylece tutar yeniden ödenmez.
- Ödenen kayıt ödendiği aya yazılır. O ay kapandıysa iki satır da bu aya yazılır.
- Kayıt aktarımdan sonra eski sistemde ödenebilir ya da reddedilebilir. Komut yeniden çalışınca eksik eksi satırı yazar.
- Ödeme satırının kimliği `-OD`, geri alma satırının kimliği `-RD` ile biter.
- Kullanıcının profili varsa yeni ortak o projede açılır. Komuttaki proje yalnız profili olmayan kullanıcı içindir.
- Aktarımın açtığı müşterinin `kaynak_turu` alanında `Field Commission` yazar.

Şu kayıtlar aktarılmaz. Rapor her birini nedeniyle yazar:

| Neden kodu | Neden |
|---|---|
| `reddedildi` | Kayıt eski sistemde reddedildi. |
| `tutar-yok` | Kaydın hakediş tutarı sıfır ya da boş. |
| `para-birimi` | Kaydın para birimi Türk lirası değil. Kur kararı proje sahibindedir. |
| `firsat-yok` | Kaydın fırsatı yok. Kota bonusu böyledir. Bu modülde her satır bir müşteriye bağlıdır. |
| `firsat-silinmis` | Kaydın fırsatı silinmiş. |
| `kullanici-yok` | Kaydın satış temsilcisi kullanıcı olarak kayıtlı değil. |
| `cift-kayit` | Bu satışı bu modül zaten izliyor. Eski kanca aynı satış için ikinci kayıt açmış. |
| `proje-farkli` | Ortak ile müşteri ayrı projelerde. |

Karar verilmesi gereken yerler şunlardır:

1. Kota bonusu (`Bonus`) satıra çevrilmedi. Bu modülde kota oranı motorun içindedir.
2. Aktarılan müşteri bundan sonra ödeme yaparsa hakediş bu modülün kurallarıyla doğar.
3. Aktarım ortağa kullanıcı profili açmaz. Ortağın CRM'e girmesi için profil ayrıca açılır.
4. Artı düzeltme satırı, ortağın o ay başka satırı olmasa da ödeme talebine girer.
5. Ortağa vergi profili atayan ekran henüz yoktur. İlk nakit ödemeden önce profil kaydı açılmalı ve ortağa atanmalıdır.

## İki sistemin bundan sonraki tutarlılığı

Karar şudur: bir satışın hakedişi yalnız bu modülde doğar. Eski tablo yalnız geçmiş kayıttır.

- Bu modülün kancası (`kancalar.firsat_degisti`) kazanılan fırsatı müşteri olarak kaydeder. Hakediş müşterinin ödemesinden doğar.
- Eski kanca (`generate_on_deal_won`) hâlâ `hooks.py` dosyasına bağlıdır. Her fırsat kaydında çalışır.
- Eski kanca bugün kayıt açmaz. Çünkü `CRM Deal` tablosunda `custom_subscription_plan` alanı yoktur.
- Alan açılırsa eski kanca aynı satış için ikinci bir hakediş kaydı açar. Bu durum bench testiyle denendi.
- Aktarım bu ikinci kaydı satıra çevirmez. Raporda `cift-kayit` nedeniyle yazar.
- Kural şudur: müşteriyi aktarım değil bu modülün kancası yazdıysa eski kayıt çift kayıttır.
- Kural kayıtların zamanına bakmaz. İki kanca hangi sırayla çalışırsa çalışsın sonuç aynıdır.
- Aktarılan kayıt eski ekranda ödenirse komutu yeniden çalıştırın. Komut tutarı sıfırlayan satırı yazar.

### `tradehub_core` bakımcılarına not

`tradehub_core` deposunda şu değişiklikler gerekir. İlk dördü 23 Aralık 2026 Çarşamba günü `tradehub_core` deposunda yapıldı. Beşinci madde açık kaldı: eski hakediş ekranı salt okunur yapılmadı. Sunucu eski ekranın yazma isteklerini zaten reddeder.

1. `tradehub_core/tradehub_core/utils/field_commission.py` dosyasındaki `generate_on_deal_won` işlevinin başına şu denetimi ekleyin:

   ```python
   if "sales_partner_core" in frappe.get_installed_apps():
       return
   ```

   Böylece `sales_partner_core` kuruluyken kazanılan fırsat `Field Commission` kaydı açmaz.
2. Aynı denetimi `process_quota_bonuses` işlevinin başına da ekleyin. Bu işlev `hooks.py` dosyasındaki günlük zamanlanmış iştir. Yeni `Bonus` kaydı açar.
3. `CRM Deal` tablosuna `custom_subscription_plan` ve `custom_sale_amount` alanlarını eklemeyin. `hooks.py` dosyasındaki yorum bu alanların yamaya eklenmesini öneriyor. `sales_partner_core` kuruluyken bu öneriyi uygulamayın.
4. `tradehub_core/api/v1/field_commission.py` dosyasındaki yazma uçlarını `sales_partner_core` kuruluyken kapatın. Uçlar şunlardır: `approve_commission`, `reject_commission`, `mark_paid`, `leader_approve` ve `leader_reject`. Aktarılan kayıt eski ekranda onaylanırsa ya da ödenirse iki sistem ayrışır.
5. Eski hakediş ekranını salt okunur yapın. Ekran yalnız geçmişi göstersin.

## Kararlar dosyasıyla bağ

`kararlar.py` ay kapanışını bugün örnek dosyadan okuyor.

Hakediş gerçek tabloya geçince kapanışı bu modülden okumalıdır. İşlevin adı `hakedis.kapanis.kapanis_bul` olur.

Bu değişiklik yapılmazsa iki ekran farklı kapanış durumu gösterir. Örneğin Ekim 2026 kapandıktan sonra karar listesi hâlâ kapanış kararını gösterir.

## Örnek API'den bilerek ayrılan yerler

1. Ortak kodu olmayan ortak hesabı 403 alır. Örnek API bu hesaba projenin verisini verirdi.
2. Ödeme talebi onaylanınca ortak da “onaylandı” durumunu görür. Örnek API hep “bekliyor” gösterirdi.
3. Ortak belgesini yükleyince “belgenizi kesin” işi listeden kalkar. Örnek API'de iş kalırdı.
4. Bağlantının tanıştırma ve satış sayısı müşteri kayıtlarından sayılır. Sayılar örnek veriyle aynıdır.
5. Ön kapanış farkları bekleyen düzeltme kayıtlarından gelir. Örnek veri iki örnek düzeltme taşır.
6. Belge adımlarında kesirli oran virgülle yazılır. Örneğin %12,5 yazılır.
7. Kural kaydında asistan taslağının bağı `taslaklar.py` ile denetlenir. Bu bağ denenmedi.

## Hesap kuralları

- Tutarlar ondalık sayı olarak tutulur. Yuvarlama örnek veriyi üreten betikle aynıdır.
- Açık ayın satırları her ödemede yeniden hesaplanır. Çünkü kota oranı ayın bütün cirosuna uygulanır.
- Ön kapanış başlayınca ayın satırları kesinleşir. Kesin satır değişmez ve silinmez.
- Kapanan aya gelen iade bu aya ters kayıt olarak yazılır.
- Kapanan aya geç gelen ödeme bu aya düzeltme satırı olarak yazılır.
- Motor `ag-payi` ve `kosullu-kural` bloklarını uygulamaz. Yürürlükteki kural setlerinde bu bloklar yok.
- `odeme-takvimi` bloğu tutarı değiştirmez. Blok ödeme günlerini belirler. Ayrıntı "Ödeme takvimi" bölümündedir.
- Onaylı sürüm yürürlük günü gelince geçerli olur. Sunucu bunu kaydı okurken hesaplar. Zamanlanmış iş yoktur.
- Kesin satır kendi kural sürümüyle kalır. Yeni sürüm eski satırı değiştirmez.

## Ödeme takvimi

Bu bölüm 29 Aralık 2026 Salı günü yazıldı. Hesap `taksit.py` ve `odeme_plani.py` dosyalarındadır.

### Kural

Kural üç parçadan oluşur:

- `olay` gün sayımını başlatır. Değer `musteri_odemesi` ya da `ay_kapanisi` olur. `ay_kapanisi` ayın son günüdür.
- `kosul` yalnız `iade_yoksa` olur.
- `taksitler` oranları ve günleri taşır. Örnek: `[{"oran": 0.7, "gun": 14}, {"oran": 0.3, "gun": 60}]`.

Sunucu her kayıtta ayarı denetler. Oranların toplamı tam %100 olmalı. Günler artmalı. En çok 6 taksit ve 365 gün yazılabilir. Yanlış ayar 400 `takvim-gecersiz` hatası alır.

Eski iki taksitli ayar da okunur. Yanıt her zaman yeni biçimi verir.

### Taksit ne zaman ödenir?

**Vade olaydan sayılır. Ancak taksit, tutar kesinleşmeden ödenmez.**

Kota oranı ay bitene kadar değişebilir. Bu yüzden ay açıkken hakedişin tutarı kesin değildir. Ayın kapanışı bitip ödeme talepleri açılınca taksit talep listesine düşer. Vade daha erken geldiyse ödeme günü, taleplerin açıldığı gün olur.

Bir müşterinin 5 Kasım 2026 Perşembe günü ödediğini düşünün. İlk vade 19 Kasım 2026 Perşembe günüdür. Talepler 2 Aralık 2026 Çarşamba günü açıldı. İlk taksitin ödeme günü 2 Aralık 2026 Çarşamba olur.

Ödeme takvimi olmayan sürümde eski kural sürer. Ayın toplamı sonraki ayın son günü ödenir.

### Ödeme talebi

- Aynı ortağın, aynı ayın ve aynı günün taksitleri tek talepte toplanır.
- İşletme sahibi taksit talebini ödeme günü gelmeden onaylayamaz. Sunucu 409 `vade-gelmedi` döner.
- Sistem para göndermez. Talebi işletme sahibi onaylar.
- Asgari tutarın altındaki ödeme sonraki ödemeye eklenir. Sonraki ödeme yoksa bekler.

### İade

- `kancalar.odeme_iade_et(kimlik)` ödemenin tamamını geri alır.
- `kancalar.odeme_iade_et(kimlik, tutar, iade_kimligi)` bir kısmını geri alır. Aynı iade kimliği ikinci kez işlenmez.
- Bekleyen taksit azalır ya da iptal olur.
- Onaylanan taksit değişmez. Fazlası eksi bakiyeye yazılır.
- Eksi bakiye en yakın bekleyen ödemeden düşülür. Kalan bakiye sonraki ödemeye devreder.
- Başka aydaki satırı eksilten düzeltme yalnız bir kez düşülür. Ay toplamına ayrıca girmez.

- Talebin tutarı değişirse eski belge geçmez. Ortak belgeyi yeniden yükler.
- Ortağın vergi profili yoksa nakit ödeme onaylanmaz. Sunucu 409 `vergi-profili-yok` döner.
- Vergi profili seçilmeden ortaktan belge istenmez.
- Aktarılan ortağın vergi profili türünden gelir. Aktarımdan önce türün vergi profilini muhasebe seçmelidir.

### Aynı anda gelen işler

Ödeme, iade, ay kapanışı ve onay önce projeyi kilitler. İkinci iş ilk işin bitmesini bekler. Arada kayıt değiştiyse sunucu 409 `kayit-degisti` döner. Kullanıcı sayfayı yenileyip işi yeniden yapar.

`odeme_kaydet` ve `odeme_iade_et` de bu hatayı verebilir. Bu işlevleri çağıran kod isteği yeniden göndermelidir.

### Yeni alanlar nerede durur?

Yeni alanlar kayıtların `veri` alanındadır. Yeni tablo ve sütun yoktur. Bu yüzden göç gerekmez.

### Boş sitede kurulum

Şu komut iki türü ve 70/30 taslağını ekler:

```
bench --site <site> execute sales_partner_core.hakedis.kurulum.calistir --kwargs "{'proje': 'istoc'}"
```

- Komut var olan türe ve sürüme dokunmaz. Yeniden çalıştırabilirsiniz.
- Sürüm taslak kalır. Yürürlük tarihi boştur. Taslağı yalnız işletme sahibi yayınlar.
- Türün vergi profili boş kalır. Vergi kararını muhasebe verir.
- Komut proje kaydı ister. Proje yoksa bunu yazar ve hiçbir şey eklemez.

### Gerçek ödemeyi bağlamak için gerekenler

1. Abonelik ödemesi kaydında müşterinin kodu durmalı. Alanın adı `sp_musteri_kodu` olur.
2. `hooks.py` dosyasına `abonelik_odemesi` kancası yazılmalı.
3. İade için ayrı bir kaynak gerekir. Bu kaynak `odeme_iade_et` işlevini çağırmalı.

## Testler

Testler Frappe ve veritabanı istemez. Depo klasöründe şu komut çalışır:

```
python3 -m unittest discover -s sales_partner_core/hakedis -t . -p "test_*.py"
```

Testler örnek verinin 3.162 hakediş satırını motorla yeniden üretir. Sayılar ve cümleler birebir tutar.

## İlk yazımda denenmeyenler

Bu liste modül bağlanmadan önce yazıldı. Güncel durum "Bağlamanın sonucu" bölümündedir.

1. Göç komutu 13 tablo tanımını kabul ediyor mu?
2. `frappe_depo.py` dosyasının okuma ve yazma işlevleri doğru çalışıyor mu?
3. `tohum.py` örnek veriyi yüklüyor mu ve yükleme ne kadar sürüyor?
4. `yollar.py` oturumu, gövdeyi ve yüklenen dosyayı doğru okuyor mu?
5. `kancalar.py` dosyasındaki üç kanca gerçek kayıtlarla çalışıyor mu?
6. Belge dosyası gizli Frappe dosyası olarak saklanıyor mu?
7. Kesin satır değiştirilemiyor ve silinemiyor mu?
8. Uçlar gerçek sunucuda ön yüzle birlikte çalışıyor mu?
9. Büyük veride uçlar yeterince hızlı mı? Her istek projenin bütün satırlarını okur.

## Kalan işler

1. Ortak, müşteri ve ödeme giriş ekranı ya da ucu yok. Sözleşmede de böyle bir uç yok.
2. `SP Kullanici Profili` kaydının `ortak_kodu` alanı `SP HK Ortak` kaydına bağlanmadı.
3. Dövizli ödemenin liraya çevrilmesi yazılmadı. Kur kararı proje sahibindedir.
4. Projenin alıcı şirket bilgisi site ayarındaki `sp_hk_alici` anahtarından okunur. Ayar henüz yazılmadı.
5. Vergi oranları örnektir. Mali müşavir oranları onaylamalıdır.

## Kurallı uçlar

Bu bölüm 22 Aralık 2026 Salı günü yazıldı. Eskiden yazılmayan dört uç ve iki asistan ucu bu pakete eklendi.

| Uç | Dosya |
|---|---|
| `GET /asistan/isler` ve `GET /asistan/arama` | `uclar_asistan.py` |
| `POST /suzgec/cozumle` ve `GET /suzgec/oneriler` | `uclar_suzgec.py` |
| `GET /aciklama/{nesne}/{kimlik}` | `uclar_aciklama.py` |
| `GET /rapor/{nesne}/{kimlik}` | `uclar_rapor.py`, `rapor_kayitlar.py`, `rapor_kurallar.py` ve `rapor_ortak.py` |

- Altı uç `yollar.py` dosyasındaki `KURALLI_TABLO` listesindedir. `rest.py` bu listeyi `KURALLI_YOLLAR` adıyla ekler.
- Kurallı ucun yanıtı `X-Ornek-Veri` başlığını her zaman taşır. Hakediş ucu başlığı yalnız örnek veri yüklüyken taşır.
- Uçlar saf Python'dur ve bellekteki depoyla denenir. Testler `test_asistan.py`, `test_suzgec.py`, `test_aciklama.py` ve `test_rapor.py` dosyalarındadır.
- Gerçek yönlendiriciden geçen testler `sales_partner_core/asistan/test_kuralli_uclar.py` dosyasındadır.
- Kararın nedeni, etkisi ve gecikmesi `kapanis.py` dosyasındaki `karar_bul` işlevinden okunur.

Kurallı uçlar örnek API'den şu yerlerde bilerek ayrılır:

1. Süzgeç cevabında `uretim` alanı `kural` olur. Örnek API `ornek-kural` yazar. Sözleşmede `kural` gerçek sunucunun kurallarıdır.
2. Geri alma satırı da açıklanır. Örnek API bu satır için 404 döner, çünkü satır onun dosyasında yoktur.
3. Bekletilen ödeme talebi açıklamada ve raporda "onay bekliyor" sayılır. Örnek API bekletmeyi hiç görmez.
4. Onaylanan ve ödenen talep güncel durumuyla anlatılır. Örnek API talebin ilk durumunu anlatır.
5. Kural sürümü yürürlükteki kural setinden okunur. Örnek API sabit sürüm numarası yazar. Örnek veride ikisi de 1 olur.
6. Aktarım işinin cümlesi yalnız onay bekleyen talepleri sayar. Örnek veride sayı aynıdır.
7. Oturumu olmayan istek her zaman 401 alır. Örnek API bazı hatalı isteklerde önce 400 ya da 404 döner.
8. Ortak kodu olmayan ortak hesabı aramada, açıklamada ve raporda 403 alır.
9. Geri bildirimde cevabın kodu en çok 140 harftir. Örnek API uzunluğa bakmaz.
10. Ay kodunda yıl 1900 ile 2999 arasında olmalıdır. Örnek API 0000 yılını da kabul eder.

Bu not gerçek okurla denenmedi.
