# Hakediş eşleştirmesi

Bu belge 22 Aralık 2026 Salı günü yazıldı.

Hakediş, ortağın bir satıştan kazandığı paydır.

İki ayrı kod tabanı hakedişi iki ayrı biçimde tutuyor. Bu belge ikisini yan yana koyar.

Belge yalnız bir incelemedir. Bu iş için hiçbir kod değişmedi.

## Kısa sonuç

1. İki taraf aynı kelimeyi kullanıyor ama farklı şeyi hesaplıyor.
2. Ön yüzde hakediş, müşterinin her ödemesinden doğar.
3. `tradehub_core` içinde hakediş, kazanılan fırsattan bir kez doğar.
4. Proje sahibinin kuralına göre ön yüzün modeli geçerlidir.
5. `tradehub_core` kayıtları olay kaynağı olur: kazanılan fırsat, satış ekibi ve paket.
6. `sales_partner_core` 49 yeni uç yazmalıdır. Uç, sunucunun cevap verdiği adrestir.

## Kısa adlar

Dosya yolları uzun. Bu yüzden belgede üç kısa ad kullandım.

| Kısa ad | Anlamı |
|---|---|
| `WEB` | `sales-partner-web` deposunun kök klasörü. |
| `TH` | `tradehub_core` deposundaki `tradehub_core` klasörü. |
| `SPC` | `sales-partner-core` deposundaki `sales_partner_core` klasörü. |

Örneğin `TH/hooks.py` yolu `tradehub_core/tradehub_core/hooks.py` dosyasını gösterir.

## Kelimeler

| Kelime | Anlamı |
|---|---|
| Ortak | Satışa aracılık eden ve bunun için pay alan kişi. |
| Ağ lideri | Altında başka ortaklar olan ortak. |
| Fırsat | Satış takibindeki satış kaydı. Frappe'de adı `CRM Deal` olur. |
| Tahsilat | Müşteriden alınan ödeme. |
| Sözleşme | Sunucunun hangi adreste ne döneceğini yazan belge. Dosyası `WEB/api/openapi.yaml` olur. |
| Örnek API | Sunucu hazır değilken ön yüzün konuştuğu sahte sunucu. Klasörü `WEB/src/baglanti/api/mock` olur. |
| DocType | Frappe'deki kayıt türü. Her DocType bir tablodur. |
| Kanca | Bir kayıt değişince Frappe'nin kendiliğinden çağırdığı kod. |
| Kural seti | Bir ortak türünün hakediş kurallarının sürümlü listesi. |
| Kural bloğu | Kural setinin tek bir kuralı hesaplayan parçası. |
| Kota | Ortağın bir dönemde ulaşması beklenen satış ya da ciro eşiği. |
| Defter | Hakediş satırlarının değişmeyen listesi. |
| Ters kayıt | Eski bir satırı silmeden, eksi tutarlı yeni satırla geri alma. |
| Ay kapanışı | Bir ayın hakedişini kesinleştiren iş. |
| Ödeme talebi | Bir ortağa bir ay için ödenecek tutarın kaydı. |
| KDV | Katma değer vergisi. |
| Stopaj | Ödeme yapılırken kesilen ve devlete yatırılan vergi. |
| Bordro | Çalışanın maaş belgesi. |
| Uyarlayıcı | Bir sistemin kaydını başka bir sistemin biçimine çeviren kod. |

## Okuduğum kaynaklar

- `WEB/api/openapi.yaml`, `WEB/api/paths/*.yaml` ve `WEB/api/schemas/*.yaml`
- `WEB/src/baglanti/api/mock` klasörü ve `veri` alt klasörü
- `WEB/docs/plan/01-ESNEKLIK_MODELI.md`, `02-BACKEND_PLANI.md`, `06-ENTEGRASYON_PLANI.md` ve `GAP_ANALIZI.md`
- `WEB/docs/ai-first/PLAN.md` ve `WEB/docs/is-paketleri` klasörü
- `WEB/veri/simulasyon/uret2.py` dosyasının başı
- `TH/tradehub_core/utils/field_commission.py`
- `TH/api/v1/field_commission.py` ve `TH/api/v1/sales_team.py`
- `TH/permissions.py`, satır 2712 ile 2762 arası
- `TH/hooks.py`, satır 140 ile 180, 345 ile 346, 847 ile 854 arası
- `TH/tradehub_core/doctype` altındaki sekiz kayıt türünün JSON dosyası
- `SPC/rest.py`, `SPC/baglam.py`, `SPC/kararlar.py`, `SPC/crm/yetki.py`, `SPC/crm/kayitlar.py`, `SPC/crm/kurulum.py`
- `sales-partner-core/README.md`

## 1. Kavram eşleştirmesi

Her tablo bir konuyu karşılaştırır. "Durum" sütunu üç değerden birini alır: aynı, farklı ya da yok.

### 1.1 Kim kazanır

| Kavram | Ön yüz | `tradehub_core` | Durum | Çakışma |
|---|---|---|---|---|
| Kazanan kişi | `Ortak` şeması. Dosya: `WEB/api/schemas/ortaklar.yaml`. Veri: `mock/veri/ortaklar.json`. | `Field Commission.agent` alanı. Alan bir Frappe kullanıcısıdır. | Farklı | Ön yüzde ortağın kodu, türü ve projesi var. `tradehub_core` yalnız kullanıcıyı tutuyor. |
| Ortak türü | `OrtakTuru` şeması. Örnek veride dört tür var. Dosya: `mock/veri/turler.json`. | Yok. Yalnız iki rol var: `Saha Pazarlama` ve `Saha Ekip Lideri`. | Yok | `tradehub_core` kazananın türünü bilmiyor. |
| Katkı | `Katki` değeri: `tanistir` ya da `kapatir`. Bir ödemeden iki kişi pay alabilir. | Tek kişi kazanır: `deal_owner`. Dosya: `field_commission.py`, satır 141. | Farklı | `tradehub_core` tanıştıran kişiyi tutmuyor. |
| Ağ liderinin kazancı | `ag-payi` bloğu katalogda var. Örnek kural setlerinin hiçbiri bu bloğu kullanmıyor. | Lider pay almaz. `kind` alanında `Pay` seçeneği var ama onu üreten kod yok. | Aynı | İki tarafta da lider bugün ağdan pay almıyor. |
| Ekip yapısı | Ağaç. Her ortağın `ust_ortak_kodu` alanı var. | `Sales Team`: bir lider ve üyeler. Bir üye yalnız bir etkin ekipte olur. | Farklı | Ön yüz çok seviyeli ağ bekliyor. `tradehub_core` tek seviye tutuyor. |

### 1.2 Hangi olayda kazanır

| Kavram | Ön yüz | `tradehub_core` | Durum | Çakışma |
|---|---|---|---|---|
| Hakedişi doğuran olay | Müşterinin ödemesi. Alan: `HakedisSatiri.odeme_kimligi`. Dosya: `WEB/api/schemas/hakedis.yaml`. | Fırsatın kazanılması. Kanca: `generate_on_deal_won`. Dosya: `field_commission.py`, satır 131 ile 171 arası. | Farklı | Olayın kendisi farklı. Bu, en büyük çakışmadır. |
| Olayın şartları | Ödeme iade değilse satır doğar. Alan: `MusteriOdemesi.iade`. | Üç şart var: durum türü `Won`, `deal_owner` dolu, `custom_subscription_plan` dolu. | Farklı | `custom_subscription_plan` alanını açan kod yok. Kaynak: `TH/hooks.py`, satır 144 ile 178 arası. Kanca bugün iş yapmıyor. |
| Tekrar | Müşteri ödedikçe her ödeme yeni satır doğurur. | Fırsat başına bir kayıt. `period_index` her zaman 1 olur. | Farklı | `Tekrarlayan` ve `Belirli süre` kipleri kayıtlı ama onları işleyen kod yok. |
| Aynı olayın iki kez işlenmemesi | Anahtar `odeme_kimligi` alanıdır. | Anahtar `deal` ve `period_index` çiftidir. Satır 146. | Farklı | Anahtarlar farklı kayıtları gösteriyor. |
| İade ve iptal | `geri-alma` bloğu ve `satir_turu` alanı var. Değerler: `hakedis`, `duzeltme`, `geri_alma`. | Yok. Fırsat kazanılmış durumdan çıksa bile kayıt geri alınmaz. | Yok | `tradehub_core` içinde ters kayıt yok. |
| Tanıştırma | `Musteri.tanistiran_kodu` ve `tanistirma_tarihi`. `takip-suresi` bloğu geçerlilik süresini tutar. | Yok. | Yok | `tradehub_core` tanıştırmayı tutmuyor. |

### 1.3 Oran, sabit tutar ve bonus kuralları

| Kavram | Ön yüz | `tradehub_core` | Durum | Çakışma |
|---|---|---|---|---|
| Kuralın kaynağı | Ortak türünün kural seti. Şema: `KuralSeti`. Veri: `mock/veri/kural-setleri.json`. | Paket kaydı. Alanlar `Subscription Plan` üzerindedir. Satır 101 ile 128 arası. | Farklı | Ön yüzde kural ortağın türüne bağlı. `tradehub_core` içinde kural pakete bağlı. |
| Yüzde oran | `taban-oran` ve `kota` blokları. Oran 0 ile 1 arasındadır. Örnek: 0,15. | `field_commission_rate` alanı. Oran 0 ile 100 arasındadır. Örnek: 15. | Farklı | Birim farklı. Kaynak farklı. |
| Sabit tutar | Yok. Blok kataloğunda satış başına sabit tutar bloğu yok. Dosya: `mock/veri/kural-bloklari.json`. | `Sabit Ücret` türü. Alan: `field_commission_fixed_amount`. | Yok | Ön yüz sabit tutarı tanımıyor. |
| Esas tutar | Ödemenin tutarı. Alan: `odeme_tutari`. | Sırayla `custom_sale_amount`, `monthly_price`, `yearly_price`. Satır 24 ile 32 arası. | Farklı | `tradehub_core` fırsatın `deal_value` alanını okumuyor. Paketin liste fiyatını kullanıyor. |
| Kota | Ortağın o ayki cirosu eşiği geçerse oran artar. Oran ayın bütün cirosuna uygulanır. | Onaylı satış sayısı eşiği geçerse sabit bonus kaydı açılır. Satır 174 ile 224 arası. | Farklı | Ön yüz ciroyu sayar ve oran verir. `tradehub_core` satış adedini sayar ve sabit tutar verir. |
| Kota eşikleri | Kural setinin `kota` bloğunda. Örnek eşikler: 30.000, 70.000 ve 120.000 lira. | `Field Commission Quota Tier` satırları. Alanlar: `min_sales` ve `bonus_amount`. Paket başına tutulur. | Farklı | Eşiğin birimi farklı: lira ve adet. |
| Kıdem | `kidem` bloğu. Müşterinin 2. yılından başlayarak oran düşer. | Yok. | Yok | |
| Hak kazanma şartı | `hak-kazanma` bloğu. Ortak ilk 12 ayda eşiği geçmelidir. | Yok. | Yok | |
| Pay bölme | `pay-bolme` bloğu. Tanıştıranın oranı kapatanın oranından düşülür. | Yok. | Yok | |
| Maaş ve prim | `maas-prim` bloğu. Şema: `KadroluAyi`. Uç: `GET /hakedis/prim`. | Yok. | Yok | |
| Ücretsiz kullanım ödülü | `ucretsiz-kullanim` bloğu. Şema: `UcretsizKullanimOdulu`. | Yok. | Yok | |
| Kural sürümü | Kural seti sürümlüdür. Durumlar: `taslak`, `onayli`, `yururlukte`, `eski`. | Sürüm yok. Paket alanı yerinde değişir. Kayıt, açıldığı andaki oranı saklar. | Farklı | `tradehub_core` kuralın geçmişini tutmuyor. |
| Kuralı denemek | Senaryo. Uç: `POST /senaryolar`. | Yok. | Yok | |
| Para birimi | Yalnız Türk lirası. Kaynak: `WEB/api/openapi.yaml`, satır 12. | Paketin para birimi. Varsayılan değer `EUR`. | Farklı | Tutarlar farklı para biriminde olabilir. |

### 1.4 Dönemler

| Kavram | Ön yüz | `tradehub_core` | Durum | Çakışma |
|---|---|---|---|---|
| Hesap dönemi | Her zaman aydır. Biçim: `2026-11`. Şema: `AyKodu`. | `quota_period` ayarı: `Aylık`, `Çeyrek` ya da `Yıllık`. Satır 35 ile 44 arası. | Farklı | Ön yüz çeyrek ve yıl dönemini tanımıyor. |
| Dönemi belirleyen gün | Müşterinin ödeme günü. Alan: `HakedisSatiri.tarih`. | Kaydın açıldığı an. Kod `now_datetime()` kullanıyor. | Farklı | Aynı satış iki tarafta farklı aya düşebilir. |
| Müşterinin yaşı | `Donem` değeri: `ilk_12_ay`, `2_yil`, `3_yil`, `4_yil`. | `period_index` alanı. Değer her zaman 1 olur. | Farklı | `tradehub_core` müşterinin kaçıncı yılında olduğunu bilmiyor. |
| Aylık ekstre | `Ay` ve `HakedisAyi` şemaları. Uçlar: `GET /hakedis/aylar` ve `GET /hakedis`. | Yok. Liste yalnız durum ve para birimine göre toplam verir. Dosya: `TH/api/v1/field_commission.py`, satır 48 ile 76 arası. | Yok | |
| Ayın durumu | `AyDurumu`: `acik`, `on_kapanis`, `onayli`, `odendi`. | Yok. Durum her kayıtta ayrı tutulur. | Yok | |

### 1.5 Onay akışı

| Kavram | Ön yüz | `tradehub_core` | Durum | Çakışma |
|---|---|---|---|---|
| Satırın onayı | Yok. Satırı sunucu hesaplar. Onay ayda ve ödeme talebinde verilir. | Her kayıt iki aşamadan geçer: `Lider Onayı Bekliyor`, sonra `Süperadmin Onayı Bekliyor`. | Farklı | Onayın birimi farklı: ay ve kayıt. |
| Liderin onayı | Yok. Ağ lideri yönetim uçlarından 403 alır. | `leader_approve` ve `leader_reject`. Dosya: `TH/api/v1/field_commission.py`, satır 222 ile 257 arası. | Yok | Ön yüzde liderin onay ekranı yok. |
| Yönetimin onayı | Sahip rolü ayı kapatır ve ödeme talebini onaylar. | `approve_commission`. Roller: `System Manager` ve `Marketplace Admin`. | Farklı | |
| Reddetme | Satır reddedilmez. Hata `duzeltme` ya da `geri_alma` satırıyla düzelir. | `Reddedildi` durumu. `note` alanı zorunludur. | Farklı | `tradehub_core` kaydın durumunu değiştirir. Ön yüzde defter değişmez. |
| Karar kuyruğu | `Karar` şeması. Türler: `ay_kapanisi`, `kural_seti`, `odeme_talebi`, `politika`. | Yok. | Yok | |
| Kuralın onayı | `PATCH /turler/{tur}/kurallar/{surum}`. Yalnız Sahip yayınlar. Önce senaryo çalışmalıdır. | Yönetici paketi doğrudan düzenler. | Farklı | |

### 1.6 Ay kapanışı

| Kavram | Ön yüz | `tradehub_core` | Durum | Çakışma |
|---|---|---|---|---|
| Kapanış akışı | Dört durum: `acik`, `on_kapanis`, `onayli`, `odeme_talebi_acildi`. Şema: `AyKapanisi`. | Yok. | Yok | `tradehub_core` içinde ay kapanışı yok. |
| Kimin yaptığı | Ön kapanışı ve kapatmayı Sahip yapar. Ödeme talebini Sahip ve muhasebe açar. Dosya: `mock/yonetim.ts`, satır 166 ile 170 arası. | Yok. | Yok | |
| Yeniden hesap | Ön kapanışta sunucu tutarları yeniden hesaplar. Fark `AyKapanisiFarki` olarak döner. | Günlük iş bonusu yeniden hesaplar. Bekleyen bonusun tutarı yerinde değişir. Satır 203 ile 208 arası. | Farklı | Ön yüzde fark ayrı satır olur. `tradehub_core` eski tutarın üstüne yazar. |
| Kendiliğinden çalışma | Kapanış kendiliğinden çalışmaz. Kaynak: `WEB/docs/plan/02-BACKEND_PLANI.md`. | Bonus işi her gün kendiliğinden çalışır. Dosya: `TH/hooks.py`, satır 345 ile 346 arası. | Farklı | |

### 1.7 Ödeme

| Kavram | Ön yüz | `tradehub_core` | Durum | Çakışma |
|---|---|---|---|---|
| Ödemenin birimi | Ortak ve ay başına bir `OdemeTalebi`. Taksitli ödemede her ödeme günü için bir talep açılır. Örnek numara: `OT-2026-10-0001`. | Kayıt başına ödeme. İşlev: `mark_paid`. | Farklı | |
| Ödeme durumları | `bekliyor`, `bekletildi`, `onaylandi`, `odendi`. | `Onaylandı`, sonra `Ödendi`. | Farklı | `tradehub_core` içinde bekletme yok. |
| Ödeme günü | `odeme_tarihi` alanı. Örnek API bir ayın hakedişini sonraki ayın son günü öder. Dosya: `mock/bicim.ts`. | `paid_at` alanı. Değer, düğmeye basılan andır. | Farklı | |
| Ödeme biçimi | `nakit`, `ucretsiz_kullanim` ya da `bordro`. | Yalnız para tutarı. | Farklı | |
| Belge | `Belge` şeması. Ortak belgeyi `POST /belgeler` ile yükler. | Yok. | Yok | |
| Bölünmüş ödeme | `odeme-takvimi` bloğu. En çok 6 taksit. Hesap: `hakedis/odeme_plani.py`. Örnek veride yalnız çözüm ortağının taslak sürümünde var. | Yok. | Yok | |

### 1.8 Vergi ve stopaj

| Kavram | Ön yüz | `tradehub_core` | Durum | Çakışma |
|---|---|---|---|---|
| Vergi profili | `VergiProfili` şeması. Beş profil var. Dosya: `mock/veri/vergi-profilleri.json`. | Yok. | Yok | `tradehub_core` vergiyi hiç tutmuyor. |
| KDV | `kdv_orani` ve `kdv_tutari`. Sunucu hesaplar. | Yok. | Yok | |
| Stopaj | `stopaj_orani` ve `stopaj_tutari`. Oran belli değilse alan boş döner. | Yok. | Yok | |
| Belge türü | `BelgeTuru`: `fatura`, `serbest_meslek_makbuzu`, `gider_pusulasi`, `bordro`, `yok`. | Yok. | Yok | |

Örnek verideki vergi oranları kesin değildir. `mock/yonetim.ts` dosyası oranları mali müşavirin onaylaması gerektiğini yazıyor.

### 1.9 Role göre görünürlük

| Kavram | Ön yüz | `tradehub_core` | Durum | Çakışma |
|---|---|---|---|---|
| Roller | Beş rol: `sahip`, `muhasebe`, `operasyon`, `ag-lideri`, `ortak`. Şema: `Rol`. | Dört rol: `System Manager`, `Marketplace Admin`, `Saha Ekip Lideri`, `Saha Pazarlama`. | Farklı | `muhasebe` ve `operasyon` rollerinin karşılığı yok. |
| Ortağın gördüğü | Yalnız kendi verisi. Dosya: `mock/yardimci.ts`, satır 87 ile 90 arası. | Yalnız `agent` alanı kendisi olan kayıtlar. Dosya: `TH/permissions.py`, satır 2741 ile 2742 arası. | Aynı | |
| Liderin gördüğü | Görünürlük politikası belirler. Örnek: 2 seviye alt, ad ve toplam görünür, müşteri adı gizli. | Lider ekibinin kayıtlarını bütün alanlarıyla görür. Satır 2737 ile 2740 arası. | Farklı | Ön yüz liderden ayrıntıyı gizleyebiliyor. `tradehub_core` gizlemiyor. |
| Yönetimin gördüğü | Üç yönetim rolü projenin bütün verisini görür. İşlem yetkisi role göre değişir. | İki yönetici rolü her şeyi görür ve her işi yapar. | Farklı | |
| Proje ayrımı | `Proje` değeri: `istoc` ya da `segika`. Yönetim yalnız kendi projesini görür. | Yok. `Field Commission` kaydında proje alanı yok. | Yok | |
| Ödülün nakit karşılığı | Ortak `deger` alanını boş alır. Dosya: `mock/hakedis.ts`, satır 392 ile 402 arası. | Yok. | Yok | |

## 2. Gerçek çakışmalar

Proje sahibinin kuralı şudur: İki taraf çakışırsa ön yüzde yapılan geçerlidir.

Bu kurala göre aşağıdaki çakışmaların hepsinde ön yüz kazanır. Tablo, bunun veriye etkisini yazar.

| No | Çakışma | Kazanan | Veriye etkisi |
|---|---|---|---|
| 1 | Hakedişi fırsat mı doğurur, ödeme mi? | Ön yüz: ödeme. | Kazanılan fırsat hakediş satırı açmaz. Fırsat müşteriyi ve satışı kapatan ortağı kaydeder. Hakediş, ödeme kaydı gelince doğar. |
| 2 | Oran paketten mi gelir, kural setinden mi? | Ön yüz: kural seti. | Paketin `field_commission_*` alanları hesapta kullanılmaz. Paket yalnız adı ve fiyatı verir. |
| 3 | Kota adet mi sayar, ciro mu? | Ön yüz: ciro. | `Field Commission Quota Tier` satırları hesapta kullanılmaz. Eşikler kural setinin `kota` bloğunda durur. |
| 4 | Dönem ay mı, çeyrek ya da yıl mı? | Ön yüz: ay. | `quota_period` ayarı okunmaz. Satırın ayını ödeme günü belirler. |
| 5 | Onay kayıtta mı verilir, ayda mı? | Ön yüz: ay ve ödeme talebi. | Kayıt başına iki aşamalı onay kalkar. Liderin onay adımı da kalkar. |
| 6 | Ödeme kayıt başına mı, ay başına mı? | Ön yüz: ortak ve ay başına ödeme talebi. | `mark_paid` kullanılmaz. Ödeme `SP Odeme Talebi` kaydında izlenir. |
| 7 | Tutar değişince eski tutar silinir mi? | Ön yüz: silinmez. | Satırlar yalnız eklenir. Düzeltme yeni satırdır. |
| 8 | Kazanan bir kullanıcı mı, bir ortak mı? | Ön yüz: ortak. | Her saha kullanıcısı için bir ortak kaydı gerekir. Kayıt türü, projeyi ve vergi profilini taşır. |
| 9 | Ekip tek seviye mi, ağaç mı? | Ön yüz: ağaç. | `Sales Team` ağacın bir seviyesini verir. Lider, üyelerin üst ortağı olur. |
| 10 | Tutar hangi para biriminde? | Ön yüz: Türk lirası. | Avro ya da dolar ödeme liraya çevrilir. Kur, satırla birlikte saklanmalıdır. |
| 11 | Lider ekibin ayrıntısını görür mü? | Ön yüz: politika belirler. | Liderin gördüğü alanları türün görünürlük politikası sınırlar. |

### Tek veri kuralının sonucu

Proje sahibi verinin tek olmasını istiyor. Bu yüzden şu üç sonuç çıkar:

1. Fırsat yalnız `CRM Deal` tablosunda durur. `sales_partner_core` fırsatın kopyasını tutmaz.
2. Hakediş yalnız `sales_partner_core` defterinde durur. `Field Commission` tablosuna yeni kayıt yazılmaz.
3. `custom_subscription_plan` alanı açılmamalıdır. Alan açılırsa `tradehub_core` kancası da kayıt üretir. O zaman aynı satış iki yerde hakediş doğurur.

Üçüncü madde bir öneridir. `tradehub_core` deposunu bu iş değiştirmez. Kancayı kaldırma kararı `tradehub_core` ekibinindir.

### Kaybolan iki özellik

Ön yüz kazanınca `tradehub_core` içindeki iki özellik karşılıksız kalır. Proje sahibi bu ikisini bilerek bırakmalıdır.

1. **Liderin onayı.** `tradehub_core` içinde lider ekibinin hakedişini onaylar. Sözleşmede böyle bir uç yok.
2. **Satış başına sabit tutar.** `tradehub_core` içinde paket sabit tutar verebilir. Blok kataloğunda böyle bir blok yok.

Bu iki özellik istenirse önce sözleşmeye eklenmelidir. Sözleşmeyi bu iş değiştirmez.

## 3. Bir tarafın istediği, öbür tarafta olmayan veri

### 3.1 Ön yüzün istediği, `tradehub_core` içinde olmayan veri

| Veri | Ön yüzde nerede | `tradehub_core` içinde durum |
|---|---|---|
| Müşterinin her ödemesi | `MusteriOdemesi`: `id`, `tarih`, `tutar`, `iade`. | `Subscription Payment` kaydı var. Bu kaydı fırsata ya da ortağa bağlayan alan bulamadım. |
| Müşteri kaydı | `Musteri`: `paket`, `aylik_fiyat`, `odeme_tipi`, `satis_tarihi`, `durum`, `ayrilma_tarihi`. | Yok. Fırsat ve kurum var ama abonelik bilgisi fırsatta yok. |
| Tanıştıran ortak | `Musteri.tanistiran_kodu` ve `tanistirma_tarihi`. | Yok. |
| Ortak kaydı | `Ortak`: `kod`, `tur`, `proje`, `baslangic_tarihi`, `ust_ortak_kodu`, `alanlar`, `vergi_profili_kodu`. | Yok. Yalnız kullanıcı ve rol var. |
| Ortak türü | `OrtakTuru`: katkılar, ödeme biçimi, alan şeması, görünürlük politikası. | Yok. |
| Sürümlü kural seti | `KuralSeti` ve `KuralBlogu`. | Yok. |
| Hesap izi | `HakedisSatiri.iz`. Her adım bloğu, girdiyi, sonucu ve cümleyi taşır. | Yok. Kayıt yalnız esas tutarı, oranı ve sonucu tutar. |
| Maaş ve kota | `KadroluAyi`: `maas`, `kota`, `ciro`, `prim`. | Yok. |
| Ücretsiz kullanım ödülü | `UcretsizKullanimOdulu`. | Yok. |
| Vergi bilgisi | `VergiProfili`, KDV ve stopaj alanları. | Yok. |
| Proje | `Proje`: `istoc` ya da `segika`. | Yok. |
| Takip bağlantısı ve tıklama | `Baglanti`: `tiklama_sayisi`, `tanistirma_sayisi`, `satis_sayisi`. | Yok. |
| Satışın kapandığı gün | `Musteri.satis_tarihi`. | `Field Commission` kaydında yalnız `creation` zamanı var. |

### 3.2 `tradehub_core` içinde olan, sözleşmede olmayan veri

| Veri | `tradehub_core` içinde nerede | Sözleşmede durum |
|---|---|---|
| Satırın fırsatı | `Field Commission.deal` | `HakedisSatiri` şemasında fırsat kodu yok. Yalnız `musteri_kodu` ve `odeme_kimligi` var. |
| Satırın paketi | `Field Commission.plan` | Satırda paket yok. Paket yalnız `Musteri.paket` alanında var. |
| Ekibin o andaki hali | `team` ve `team_leader`. Kayıt açılırken kopyalanır. | Yok. Sözleşme ağı bugünkü haliyle verir. |
| Liderin onayı | `leader_approved_by` ve `leader_approved_at` | Yok. |
| Onaylayan kişi | `approved_by` ve `approved_at` | Satırda yok. Ay kapanışının `gecmis` listesinde kişi var. |
| Red nedeni | `note` | Yok. |
| Para birimi | `currency` | Yok. Bütün tutarlar liradır. |
| Bonus kaydı | `kind` alanı `Bonus` olan kayıt | Yok. Kota ayrı kayıt açmaz, oranı değiştirir. |
| Dönem seçimi | `Field Commission Settings.quota_period` | Yok. |
| Komisyon kipi | `commission_mode` ve `field_commission_duration` | Yok. Tekrarı kural setinin `kidem` bloğu belirler. |

Fırsat kodu satırda olmadığı için ekran satırdan fırsata gidemez. Bu bağı `sales_partner_core` kendi tablosunda tutabilir. Ekranda göstermek için sözleşme değişmelidir.

## 4. Öneri

### 4.1 Genel düzen

`sales_partner_core` hakediş sözleşmesini sunar. `tradehub_core` kayıtları yalnız olay kaynağıdır.

Bağ, `sales_partner_core` içinde yeni bir `hakedis` paketi olur. Düzen `SPC/crm` paketinin düzeniyle aynıdır.

`tradehub_core` kurulu olmayabilir. `WEB/docs/plan/02-BACKEND_PLANI.md` dosyası Segika'nın da aynı uygulamayı kullanacağını yazıyor. Bu yüzden `tradehub_core` bağı isteğe bağlı bir uyarlayıcı olmalıdır. Uyarlayıcı, `tradehub_core` kurulu değilse hiçbir şey yapmaz. `SPC/crm/kurulum.py` dosyası Frappe CRM için aynı yolu izliyor.

Akış şöyle işler:

1. Kullanıcı fırsatı kazanıldı aşamasına taşır. Uç: `PATCH /crm/firsatlar/{kod}`.
2. Frappe `CRM Deal` kaydını günceller.
3. `sales_partner_core` kancası çalışır. Kanca fırsatın durum türüne bakar.
4. Durum türü `Won` ise kanca bir `SP Musteri` kaydı açar.
5. Kanca satışı kapatan ortağı `deal_owner` alanından bulur.
6. Kanca tanıştıran ortağı fırsatın `sp_tanistiran` alanından okur.
7. Müşterinin ödemesi gelince bir `SP Gelir Olayi` kaydı açılır.
8. Hesap motoru olayı işler. Motor, ortağın türünün geçerli kural setini kullanır.
9. Motor `SP Hakedis Satiri` kaydını hesap iziyle yazar.
10. Sahip ay bitince ay kapanışını başlatır.
11. Kapanış bitince her ortak için bir `SP Odeme Talebi` açılır.

Kazanılan fırsat tek başına hakediş satırı açmaz. Bu, 2. bölümdeki 1 numaralı çakışmanın sonucudur.

### 4.2 `tradehub_core` kayıtlarından okunanlar

`sales_partner_core` bu kayıtları yalnız okur. Hiçbirine yazmaz.

| Kayıt | Okunan alanlar | Neye dönüşür |
|---|---|---|
| `CRM Deal` | `status`, `deal_owner`, `organization`, `deal_value`, `sp_kod` | Satış olayı. `SP Musteri` kaydını ve kapatan ortağı verir. |
| `CRM Deal Status` | `type` | Fırsatın kazanılıp kazanılmadığını söyler. |
| `Sales Team` ve `Sales Team Member` | `leader`, `is_active`, `agent` | Ağın bir seviyesi. Lider, üyelerin `ust_ortak_kodu` değeri olur. |
| `Subscription Plan` | `plan_code`, `plan_name`, `monthly_price`, `yearly_price`, `currency` | Müşterinin `paket`, `aylik_fiyat` ve `odeme_tipi` alanları. |
| `Subscription Payment` | `amount`, `currency`, `status`, `confirmed_at`, `plan`, `store` | Ödeme olayı adayı. Bağ eksik. Aşağıdaki açık karara bakın. |
| `Field Commission` | Bütün alanlar | Yalnız bir kez okunur. Eski kayıtlar deftere "aktarılmış" etiketiyle yazılır. |

`CRM Deal` iki uygulamanın ortak tablosudur. Tabloyu resmî Frappe CRM uygulaması kurar.

Okunmayan alanlar şunlardır: `field_commission_type`, `field_commission_rate`, `field_commission_fixed_amount`, `field_commission_mode`, `field_commission_duration` ve `quota_tiers`. Bu alanların işini kural seti yapar.

### 4.3 Yazılan kayıtlar

`sales_partner_core` yalnız kendi tablolarına yazar. Bütün yeni tabloların adı `SP` ile başlar.

| Yeni DocType | İçerik | Sözleşmedeki karşılığı | Değişir mi? |
|---|---|---|---|
| `SP Ortak` | Kod, ad, kullanıcı, tür, proje, durum, başlangıç günü, üst ortak, tür alanları, vergi profili. | `Ortak` | Evet |
| `SP Ortak Turu` | Kod, ad, katkılar, ödeme biçimi, alan şeması, vergi profili, görünürlük politikası. | `OrtakTuru` | Evet |
| `SP Kural Seti` | Tür, sürüm, durum, yürürlük günü, anlatım, son senaryo. | `KuralSeti` | Yalnız taslakken |
| `SP Kural Blogu` | Kural setinin alt satırı: sıra, blok türü, ayarlar. | `KuralBlogu` | Yalnız taslakken |
| `SP Musteri` | Kod, ad, proje, paket, aylık fiyat, ödeme tipi, tanıştıran, kapatan, satış günü, durum, fırsat bağı. | `Musteri` | Evet |
| `SP Gelir Olayi` | Olay kimliği, tür, kaynak, müşteri, tutar, para birimi, kur, gün, belge. | `MusteriOdemesi` | Hayır, yalnız eklenir. |
| `SP Hakedis Satiri` | Ortak, ay, gün, müşteri ve ödeme kimliği. Satır türü, ilgili satır, katkı ve dönem. Oran, tutar, kural sürümü ve iz. | `HakedisSatiri` | Hayır, yalnız eklenir. |
| `SP Prim Satiri` | Ortak, ay, maaş, kota, ciro, prim. | `KadroluAyi` | Hayır, yalnız eklenir. |
| `SP Kullanim Odulu` | Tavsiye eden ortak, yeni müşteri, gün, durum, ücretsiz ay sayıları, değer. | `UcretsizKullanimOdulu` | Evet |
| `SP Ay Kapanisi` | Proje, ay, durum, başlatan, farklar ve geçmiş alt satırları. | `AyKapanisi` | Evet |
| `SP Odeme Talebi` | Numara, ortak, ay, tutar, ödeme biçimi, durum, ödeme günü, KDV ve stopaj alanları, belge durumu. | `OdemeTalebi` ve `YonetimOdemeTalebi` | Evet |
| `SP Vergi Profili` | Kod, ad, belge türü, yasal biçim, KDV oranı, stopaj oranı. | `VergiProfiliAyrintisi` | Evet |
| `SP Belge` | Ödeme talebi, belge türü, dosya, durum. | `Belge` | Evet |
| `SP Takip Baglantisi` | Kod, ortak, adres, açılış günü, takip süresi, sayılar. | `Baglanti` | Evet |
| `SP Senaryo` | Numara, tür, kural sürümü, durum, sonuç. | `Senaryo` | Hayır, yalnız eklenir. |

Blok kataloğu tablo olmaz. Katalog kodda durur. `WEB/docs/plan/01-ESNEKLIK_MODELI.md` dosyası her bloğun bir kod parçası olduğunu yazıyor.

`SP Kullanici Profili` tablosu bugün `ortak_kodu` alanını düz metin tutuyor. `SP Ortak` açılınca bu alan o kayda bağlanmalıdır.

`SP Karar` tablosu bugün var. Kararların listesi ise örnek dosyadan geliyor. Dosya: `SPC/kararlar.py`. Hakediş gerçek veriye geçince liste de gerçek kayıtlardan üretilmelidir.

### 4.4 `CRM Deal` tablosuna eklenecek alanlar

Alanları `SPC/crm/kurulum.py` dosyası ekler. Bütün alanların adı `sp_` ile başlar.

| Alan | Tür | Neden gerekli |
|---|---|---|
| `sp_tanistiran` | Kullanıcı bağı | Tanıştıran ortağı tutar. `pay-bolme` bloğu bu bilgiyi ister. |
| `sp_tanistirma_tarihi` | Gün | `takip-suresi` bloğu tanıştırmanın geçerli olup olmadığına bakar. |
| `sp_paket` | Metin | Satılan paketin kodunu tutar. `tradehub_core` kuruluysa değer `plan_code` olur. |
| `sp_odeme_tipi` | Seçim: `aylik` ya da `yillik` | `Musteri.odeme_tipi` alanını doldurur. |

`sp_paket` alanı bağ değil, metin olmalıdır. `Subscription Plan` tablosu `tradehub_core` kurulu değilken yoktur.

Ön yüz fırsat formunu sunucunun şemasından çizer. Kaynak: `WEB/docs/teslim/CRM-DURUM.md`, satır 58. Yeni alanlar bu şemaya eklenmelidir. Bu iş `/crm/*` uçlarının kodunu değiştirir. Bu yüzden ayrı bir karardır.

### 4.5 Yazılacak uçlar

Sözleşmede 120 işlem var. Sayım `WEB/api/openapi.yaml` dosyasından ve bağlı yol dosyalarından yapıldı.

| Grup | İşlem sayısı |
|---|---|
| Bütün sözleşme | 120 |
| `/crm/*` | 53 |
| `/crm/*` dışında kalan | 67 |
| Kapsam dışı gruplar: `/oturum`, `/asistan/*`, `/taslaklar*`, `/yetkiler`, `/yonetim/kararlar` | 18 |
| **Yazılacak uç** | **49** |

Yazılacak 49 ucun 37 tanesi `GET` ucudur. Kalan 12 uç veri değiştirir ya da gövde alır.

Kapsam dışı 18 işlemin 12 tanesini `SPC/rest.py` bugün sunuyor. Kalan 6 işlem yol tablosunda yok. Bunlar şunlardır: `POST /oturum`, `DELETE /oturum`, `POST /oturum/keycloak`, `GET /asistan/isler`, `POST /asistan/geri-bildirim` ve `GET /asistan/arama`. Bu 6 işlem 49 sayısına dahil değildir.

#### Hakediş: 5 uç

| Yöntem | Yol |
|---|---|
| `GET` | `/hakedis` |
| `GET` | `/hakedis/aylar` |
| `GET` | `/hakedis/prim` |
| `GET` | `/hakedis/oduller` |
| `GET` | `/hakedis/{id}/aciklama` |

#### Özet ve hareketler: 2 uç

| Yöntem | Yol |
|---|---|
| `GET` | `/ozet` |
| `GET` | `/hareketler` |

#### Müşteriler: 3 uç

| Yöntem | Yol |
|---|---|
| `GET` | `/musteriler` |
| `GET` | `/musteriler/{kod}` |
| `GET` | `/musteriler/{kod}/odemeler` |

#### Ortaklar ve ağ: 5 uç

| Yöntem | Yol |
|---|---|
| `GET` | `/ortaklar` |
| `GET` | `/ortaklar/{kod}` |
| `GET` | `/ortaklar/{kod}/odemeler` |
| `GET` | `/ag` |
| `GET` | `/ag/{ortak_kodu}` |

#### Profil: 2 uç

| Yöntem | Yol |
|---|---|
| `GET` | `/profil` |
| `PUT` | `/profil` |

#### Ortak türleri, kurallar ve şemalar: 11 uç

| Yöntem | Yol |
|---|---|
| `GET` | `/turler` |
| `POST` | `/turler` |
| `GET` | `/turler/{tur}` |
| `GET` | `/turler/{tur}/kurallar/{surum}` |
| `POST` | `/turler/{tur}/kurallar/{surum}` |
| `PUT` | `/turler/{tur}/kurallar/{surum}` |
| `PATCH` | `/turler/{tur}/kurallar/{surum}` |
| `GET` | `/kural-bloklari` |
| `GET` | `/kural-matrisi` |
| `GET` | `/sema/ortak-turu/{tur}` |
| `GET` | `/sema/kural-blogu/{tur}` |

#### Senaryolar ve karlılık: 4 uç

| Yöntem | Yol |
|---|---|
| `GET` | `/senaryolar` |
| `POST` | `/senaryolar` |
| `GET` | `/senaryolar/{no}` |
| `GET` | `/karlilik` |

#### Ay kapanışı ve takvim: 4 uç

| Yöntem | Yol |
|---|---|
| `GET` | `/yonetim/ay-kapanisi/{ay}` |
| `PATCH` | `/yonetim/ay-kapanisi/{ay}` |
| `POST` | `/ay-kapanisi/{ay}/baslat` |
| `GET` | `/takvim` |

#### Ödemeler, belgeler ve vergi: 7 uç

| Yöntem | Yol |
|---|---|
| `GET` | `/odemeler` |
| `GET` | `/yonetim/odemeler` |
| `PATCH` | `/yonetim/odemeler` |
| `PATCH` | `/yonetim/odemeler/{no}` |
| `GET` | `/belgeler` |
| `POST` | `/belgeler` |
| `GET` | `/vergi/profiller` |

#### Açıklama, rapor, süzgeç ve bağlantılar: 6 uç

| Yöntem | Yol |
|---|---|
| `GET` | `/aciklama/{nesne}/{kimlik}` |
| `GET` | `/rapor/{nesne}/{kimlik}` |
| `POST` | `/suzgec/cozumle` |
| `GET` | `/suzgec/oneriler` |
| `GET` | `/baglantilar` |
| `GET` | `/baglantilar/huni` |

Grupların toplamı 49 eder: 5, 2, 3, 5, 2, 11, 4, 4, 7 ve 6.

### 4.6 İş sırası

İş yedi aşamada yapılır. Her aşama bir öncekinin kaydını kullanır.

1. **0. aşama: kararlar.** Proje sahibi aşağıdaki açık kararları verir. Köprü alanları kesinleşir.
2. **1. aşama: ana kayıtlar.** Ortak, tür, kural seti ve vergi profili tabloları açılır. Örnek veri tohum olarak yüklenir. Okuma uçları yazılır.
3. **2. aşama: olay, motor ve defter.** Müşteri ve gelir olayı tabloları açılır. `tradehub_core` uyarlayıcısı yazılır. Hesap motoru yazılır. Hakediş uçları yazılır.
4. **3. aşama: ay kapanışı ve ödeme.** Ay kapanışı, ödeme talebi ve belge tabloları açılır. Yönetim uçları yazılır.
5. **4. aşama: kural düzenleme ve senaryo.** Taslak açma, kaydetme ve yayınlama uçları yazılır. Senaryo ve karlılık uçları yazılır.
6. **5. aşama: açıklama, rapor, süzgeç ve bağlantılar.** Cümle üreten uçlar yazılır.
7. **6. aşama: geçiş.** Kararlar ve asistan örnek dosyadan gerçek kayda geçer. Eski `Field Commission` kayıtları aktarılır. Sözleşme testi çalışır.

Motor için hazır bir başlangıç var. `WEB/veri/simulasyon/uret2.py` dosyası kuralları Python ile hesaplıyor. Dosya 395 satırdır.

Motor Frappe'ye bağlı olmamalıdır. Bu kural `WEB/docs/plan/02-BACKEND_PLANI.md` dosyasında yazıyor.

### 4.7 Proje sahibinin vermesi gereken kararlar

1. **Ödeme olayı nereden gelecek?** `Subscription Payment` kaydı bir aday. Ama bu kaydı fırsata bağlayan alan yok. İkinci yol, yönetimin ödemeyi elle girmesidir. `WEB/docs/teslim/CRM-DURUM.md` dosyası ödemenin elle alınacağını yazıyor.
2. **Kazanılan fırsat ilk ödeme sayılsın mı?** Sayılırsa hakediş, ödeme beklenmeden doğar. Bu, ön yüzün "hakediş ödemeden doğar" kuralını gevşetir.
3. **Saha kullanıcısı hangi ortak türüne girecek?** `tradehub_core` tür tutmuyor. Her kullanıcı için tür seçilmelidir.
4. **Liderin onayı kalksın mı?** Kalkmazsa sözleşmeye yeni uç eklenmelidir.
5. **Sabit tutar kalksın mı?** Kalkmazsa blok kataloğuna yeni blok eklenmelidir.
6. **Dövizli ödeme hangi kurla çevrilecek?** `SP CRM Kur` tablosu para birimi başına tek kur tutuyor. Tablo tarihe göre kur tutmuyor.
7. **`tradehub_core` kancası ne olacak?** Kanca kalırsa `custom_subscription_plan` alanı hiç açılmamalıdır.

## 5. Büyüklük tahmini

Bu bölümdeki gün sayıları benim tahminimdir. Sayılar hiçbir kaynak dosyada yazmıyor.

### Varsayımlar

1. İşi tek geliştirici yapar.
2. Gün sayısına testler dahildir.
3. Sözleşme iş boyunca değişmez.
4. Proje sahibi 4.7 bölümündeki kararları 0. aşamada verir.
5. Yerel deneme sunucusu hazırdır. `sales-partner-core/deploy/local` klasörü bu sunucuyu kuruyor.
6. Motor `uret2.py` dosyasından uyarlanır. Sıfırdan yazılmaz.
7. Cümleler örnek API'deki cümlelerle aynı olur. Yeni metin yazılmaz.
8. Bir iş günü tam bir çalışma günüdür.

### Tahmine girmeyen işler

- Ön yüzdeki ekran değişiklikleri.
- ERPNext bağlantısı, elektronik fatura ve bordro sistemi.
- Tıklamayı kaydeden yönlendirme adresi. Sözleşmede bu adres yok.
- Canlı sunucuya kurulum.
- Bağımsız kod incelemesi.
- Frappe v16 denemesi.

### Aşamalar

| Aşama | İçerik | Uç sayısı | Tahmini iş günü |
|---|---|---|---|
| 0 | Kararlar ve köprü alanları | 0 | 2 ile 3 arası |
| 1 | Ana kayıtlar ve okuma uçları | 14 | 7 ile 9 arası |
| 2 | Olay, motor ve defter | 10 | 14 ile 18 arası |
| 3 | Ay kapanışı, ödeme talebi, belge ve takvim | 11 | 9 ile 12 arası |
| 4 | Kural düzenleme, senaryo ve karlılık | 8 | 8 ile 11 arası |
| 5 | Açıklama, rapor, süzgeç ve bağlantılar | 6 | 8 ile 12 arası |
| 6 | Geçiş ve sözleşme testi | 0 | 4 ile 6 arası |
| **Toplam** | | **49** | **52 ile 71 arası** |

Aşamalara düşen uçlar şunlardır:

| Aşama | Uçlar |
|---|---|
| 1 | `GET /ortaklar` ve `GET /ortaklar/{kod}` |
| 1 | `GET /ag` ve `GET /ag/{ortak_kodu}` |
| 1 | `GET /profil` ve `PUT /profil` |
| 1 | `GET /turler` ve `GET /turler/{tur}` |
| 1 | `GET /turler/{tur}/kurallar/{surum}` |
| 1 | `GET /kural-bloklari` ve `GET /kural-matrisi` |
| 1 | `GET /sema/ortak-turu/{tur}` ve `GET /sema/kural-blogu/{tur}` |
| 1 | `GET /vergi/profiller` |
| 2 | `/hakedis` grubunun 5 ucu |
| 2 | `/musteriler` grubunun 3 ucu |
| 2 | `GET /ozet` ve `GET /hareketler` |
| 3 | Ay kapanışının 3 ucu |
| 3 | `/yonetim/odemeler` grubunun 3 ucu |
| 3 | `GET /odemeler` ve `GET /ortaklar/{kod}/odemeler` |
| 3 | `GET /belgeler` ve `POST /belgeler` |
| 3 | `GET /takvim` |
| 4 | `POST /turler` |
| 4 | Kural setinin `POST`, `PUT` ve `PATCH` uçları |
| 4 | `/senaryolar` grubunun 3 ucu |
| 4 | `GET /karlilik` |
| 5 | `GET /aciklama/{nesne}/{kimlik}` ve `GET /rapor/{nesne}/{kimlik}` |
| 5 | `/suzgec` grubunun 2 ucu |
| 5 | `/baglantilar` grubunun 2 ucu |

1. aşamadaki `/ortaklar` ve `/ag` uçları hakediş toplamı da döner. Bu toplamlar 2. aşama bitene kadar sıfır gelir.

### Tahmini neye dayandırdım

- Örnek API'nin `/crm/*` dışındaki mantığı yaklaşık 9.900 satırdır. Sayıma testler, asistan, taslak ve oturum dosyaları girmedi.
- En büyük parçalar rapor ve açıklama dosyalarıdır. `rapor.ts`, `raporKayitlari.ts` ve `raporKurallar.ts` toplam 3.046 satırdır.
- `kurallar.ts` 1.130 satırdır. `yonetim.ts` 736 satırdır. `hakedis.ts` 448 satırdır.
- `SPC/crm` paketi 6.679 satır Python'dur. Bu sayıya 1.282 satır test dahildir.

Satır sayısı işin süresini kesin vermez. Sayılar yalnız parçaların birbirine göre büyüklüğünü gösterir.

### Belirleyemediklerim

1. Canlı sistemde kaç `Field Commission` kaydı olduğunu bilmiyorum. Aktarımın süresi buna bağlıdır.
2. Canlı sistemde `custom_subscription_plan` alanının açık olup olmadığını bilmiyorum.
3. Kazanılan fırsatın müşterisinin mağaza kaydına nasıl bağlandığını bulamadım. `CRM Deal.seller` alanı fırsatın sahibi olan mağazayı tutuyor. Alan alıcıyı tutmuyor. Kaynak: `TH/patches/seed_seller_field_on_crm_doctypes.py`.
4. Satışın kapandığı günün `CRM Deal` tablosunda hangi alanda durduğunu doğrulamadım.
5. KDV ve stopaj oranlarını bilmiyorum. Örnek API bu oranların onaylanması gerektiğini yazıyor.
6. Segika sitesinde `tradehub_core` kurulup kurulmayacağını bilmiyorum.
7. CRM işinin kaç gün sürdüğünü bulamadım. Bu yüzden tahmini geçmiş bir süreyle karşılaştıramadım.

## 6. Doğrulanmayanlar

Bu maddeleri dosyalardan çıkardım. Hiçbirini kod çalıştırarak denemedim.

1. Bu iş için sunucu, test ve Docker çalıştırmadım.
2. Kazanılan fırsatın `tradehub_core` kancasını çalıştırdığını ben denemedim. Bu bilgiyi görevi veren taraf yerel sunucuda doğruladı.
3. `sales_partner_core` ve `tradehub_core` kancalarının aynı kayıtta birlikte çalışacağını varsaydım. Frappe birden çok uygulamanın kancasını çağırır. Çağırma sırasını denemedim.
4. `Pay` türünde kayıt üreten kod bulamadım. Aramayı yalnız `TH` klasöründe yaptım. Başka bir depoda böyle bir kod olabilir.
5. `Tekrarlayan` ve `Belirli süre` kiplerini işleyen kod bulamadım. `field_commission.py` dosyasının başı bu işin 2. aşamaya bırakıldığını yazıyor.
6. `Subscription Payment` kaydının gerçek bir tahsilatı gösterdiğini alan adlarından çıkardım. Kaydı üreten kodu okumadım.
7. Örnek API'nin davranışını gerçek kural saydım. Sözleşme bir kuralı yazmıyorsa örnek API'ye baktım. Örneğin ödeme gününü örnek API belirliyor.
8. `ag-payi` bloğunun hiçbir kural setinde olmadığını örnek veriden gördüm. Canlı kural setleri farklı olabilir.
9. `tradehub_core` deposunda başka bir çalışma sürüyor olabilir. Ben `version-15` dalındaki dosyaları okudum. Rol ve izin değişikliklerine bakmadım.
10. Uç sayısını bir betikle saydım. Betik `openapi.yaml` dosyasındaki yolları ve bağlı yol dosyalarını okudu.
11. Gün tahminini hiçbir ölçümle sınamadım.

Bu belge gerçek okurla denenmedi.
