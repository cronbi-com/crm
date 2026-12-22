# 6. Entegrasyon planı

Bu belge Sales Partner uygulamasının diğer sistemlerle nasıl konuşacağını anlatır.

Belge 18 Kasım 2026 Çarşamba günü yazıldı. Kaynak, kullanıcının paylaştığı tahta fotoğrafı ve `tradehub-tr` depolarıdır.

## Görev sınırı

Her iş tek bir sistemde yapılır. Aynı iş iki sistemde yapılmaz.

| İş | Sorumlu sistem |
|---|---|
| Ortaklar, türler ve kurallar | Sales Partner |
| Hakediş hesabı ve defteri | Sales Partner |
| Ay kapanışı ve ödeme talebi | Sales Partner |
| Satış faturası, e-Fatura, e-Arşiv, proforma | TradeHub muhasebe uygulaması |
| Abonelik yaşam döngüsü | TradeHub muhasebe uygulaması |
| Ödeme hareketleri ve iade talepleri | TradeHub muhasebe uygulaması |
| Döviz çevirme | TradeHub muhasebe uygulaması |
| Cari, alış faturası, ödeme ve tahsilat | ERPNext muhasebe |
| Vergi motoru ve GİB bağlantısı | ERPNext muhasebe |
| Alıcı ve satıcı ekstresi | ERPNext muhasebe |

GİB, Gelir İdaresi Başkanlığı'dır. Elektronik faturalar GİB sistemine gönderilir.

## Tahtadaki maddelerin karşılığı

### TradeHub muhasebe uygulaması

| Tahtadaki madde | Sales Partner ile ilişkisi |
|---|---|
| Siparişten fatura oluşturma | Fatura ödenince Sales Partner'a "ödeme alındı" olayı gelir. |
| Fatura türleri | Yalnız ödenmiş satış faturası hakediş doğurur. Proforma hakediş doğurmaz. |
| Manuel fatura yükleme | Elle yüklenen fatura da olay üretir. |
| Fatura çıktısı | İlişkisi yok. |
| Ödeme hareketleri | Her ödeme bir olaydır. |
| Bildirim sistemleri entegrasyonu | Sales Partner aynı bildirim sistemini kullanır. |
| İade talep yönetimi | Onaylanan iade "iade yapıldı" olayı üretir. Hakediş ters kayıtla düzelir. |
| Bakiye yönetimi | Ortağın hakediş bakiyesi Sales Partner'da tutulur. Satıcı bakiyesiyle karıştırılmaz. |
| Abonelik yaşam döngüsü | Yenileme, iptal ve paket değişikliği olay üretir. |
| Saha satış komisyonu hakediş | **Bu madde Sales Partner uygulamasının kendisidir.** |
| Döviz kurları | Hakediş TL hesaplanır. Dövizli ödeme ödeme tarihindeki kurla çevrilir. |
| Muhasebe özel ekranı | Muhasebe rolü Sales Partner'da kendi ekranını görür. |
| Escrow yaşam döngüsü | Escrow, paranın bir süre güvenli hesapta beklemesidir. Para serbest kalınca olay üretir. Dropship karşılıklı komisyonu ayrı bir kural bloğu olabilir. Bu konu kararsızdır. |

### ERPNext muhasebe

| Tahtadaki madde | Sales Partner ile ilişkisi |
|---|---|
| Cari | Her ortak bir tedarikçi carisiyle eşlenir. |
| Alış faturaları | Ortağın kestiği fatura alış faturası olarak girer. |
| Satış faturaları | Gelir olayları ERPNext'ten de okunabilir. |
| Ödeme ve tahsilat | Hakediş ödemesi ERPNext'te ödeme kaydı olur. |
| Ödeme talebi oluşturma | Sales Partner ay kapanışında ödeme talebi açar. |
| Vergi motoru ve GİB | KDV ve stopaj ERPNext'in vergi kurallarıyla hesaplanır. |
| Çok satıcılı siparişten faturalama | Her satıcının cirosu ayrı olay olarak gelir. |
| Sipariş, irsaliye, fatura eşleştirme alarmı | Eşleşmeyen faturanın hakedişi beklemeye alınır. |
| Şüpheli işlem bildirimi | Sales Partner da şüpheli tıklama ve hakediş bildirir. |
| Alıcı ve satıcı ekstre dışa aktarma | Ortak ekstresi Sales Partner'dan dışa aktarılır. |
| Entegratör firma entegrasyonu | e-Fatura bu firma üzerinden gider. Sales Partner doğrudan bağlanmaz. |

## Olay sözleşmesi

Sistemler birbirine olay gönderir. Her olayın biçimi bir şemayla tanımlanır.

Bir gelir olayı şu alanları taşır:

| Alan | Açıklama |
|---|---|
| `olay_kimligi` | Tekil kimlik. Aynı olay iki kez işlenmez. |
| `olay_turu` | `odeme_alindi`, `iade`, `yenileme`, `iptal`, `paket_degisti` |
| `kaynak` | `tradehub`, `erpnext`, `segika`, `dosya` |
| `musteri` | Müşterinin kimliği |
| `tutar_kdv_haric` | KDV hariç tutar |
| `para_birimi` | Örneğin `TRY` |
| `tarih` | Olayın gerçekleştiği an |
| `belge` | Faturanın ya da ödemenin kimliği |

Olay iki yolla gelebilir:

1. imzalı web kancası,
2. kuyruk.

TradeHub'ın ürün API'si imzalı web kancası kullanıyor. Aynı yöntem örnek alınır.

## Ödeme talebi akışı

1. Murat Bey ayı kapatır ve onaylar.
2. Sales Partner her ortak için bir ödeme talebi açar.
3. Talepte KDV hariç hakediş, KDV ve stopaj ayrı yazar.
4. Nakit alan ortak için ERPNext'te taslak alış faturası açılır.
5. Ortak kendi faturasını keser ve sisteme yükler.
6. Muhasebe faturayı taslakla eşleştirir.
7. ERPNext ödemeyi yapar ve Sales Partner'a "ödendi" bilgisini gönderir.
8. Kadrolu uzmanın primi bordroya gider. Fatura açılmaz.
9. Mevcut müşterinin ödülü abonelik sistemine ücretsiz süre olarak gider.

## Oturum ve kimlik

- Bugün Frappe oturumu kullanılır.
- İleride Keycloak ortak kimlik sağlayıcı olur.
- TradeHub ve Sales Partner aynı Keycloak alanını kullanabilir. Böylece bir ortak tek girişle iki sisteme erişir.
- Sistemler arası çağrılar kullanıcı oturumu kullanmaz. Ayrı istemci kimliği kullanır.

## Yapay zekâ ajanları

- Sales Partner kendi MCP sunucusunu sunar.
- Codex ve Claude bu sunucuya kapsamlı anahtarla bağlanır.
- TradeHub deposundaki kural uyarınca değişiklikler üç ajanın incelemesinden geçer: Codex, Claude ve Argon.

## Açık kararlar

1. TradeHub muhasebe uygulaması nerede yazılacak? `tradehub_core` içinde mi, ayrı uygulamada mı?
2. ERPNext canlı sitede kurulu mu? Kurulu değilse ayrı bir ERPNext sitesi mi açılacak?
3. Olaylar web kancasıyla mı, kuyrukla mı taşınacak?
4. Hangi e-Fatura entegratör firması kullanılacak?
5. Escrow ve dropship komisyonu Sales Partner'ın işi mi olacak?
