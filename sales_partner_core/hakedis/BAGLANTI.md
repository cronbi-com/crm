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

1. `ekipleri_esitle` gerçek `Sales Team` kayıtlarıyla denenmedi.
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

- Bu modül `Field Commission` tablosuna yazmaz ve o tabloyu okumaz.
- Bu modül `tradehub_core` kodunu içe aktarmaz. Her bağ önce tablonun varlığına bakar.
- `tradehub_core` kendi kancasıyla fırsattan hakediş üretebilir. Kanca `custom_subscription_plan` alanını ister.
- Bu alan açılırsa aynı satış iki yerde hakediş doğurur. Alanı açmayın.
- Eski `Field Commission` kayıtlarının aktarımı yazılmadı.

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
- Motor `ag-payi`, `odeme-takvimi` ve `kosullu-kural` bloklarını uygulamaz. Yürürlükteki kural setlerinde bu bloklar yok.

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
