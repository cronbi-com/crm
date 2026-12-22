# Frappe gap analizi

Bu belge Frappe ve ERPNext'in hakediş sistemi isteklerini ne kadar karşıladığını gösterir. "Gap" eksik demektir. Her eksik için çözüm yolu da yazıldı.

Kullanıcı 18 Kasım 2026 Çarşamba günü çekirdek platform olarak Frappe'yi seçti. İnceleme aynı gün bu bilgisayardaki deneme ortamında yapıldı. Ortamda Frappe 16.56 ve ERPNext 16.55 çalışıyor.

**Önemli not:** TradeHub çekirdeği Frappe v15 kullanıyor. ERPNext de orada zorunlu uygulama değil. Bu yüzden uygulama v15 ile çalışacak ve ERPNext'e yalnız isteğe bağlı bir uyarlayıcıyla bağlanacak. Ayrıntı `02-BACKEND_PLANI.md` dosyasındadır.

OpenPartner için yazılan eski analiz `arsiv-openpartner` klasöründedir.

## Kısa sonuç

Frappe ve ERPNext isteklerin çoğunu hazır karşılıyor. Türkçe, vergi, yetki, ağaç yapısı, abonelik ve muhasebe hazır. Eksik olan asıl parça hakediş motorudur. Bağlantı takibi ve ortak paneli de yazılmalıdır.

## Durum işaretleri

- **Var:** Frappe ya da ERPNext bunu bugün yapıyor.
- **Kısmen:** Temeli var ama isteği tam karşılamıyor.
- **Yok:** Sıfırdan yapılması gerekiyor.

## 1. Dil ve Türkçe

| İstek | Durum | Açıklama |
|---|---|---|
| Çok dilli altyapı | Var | Her metin çeviri işlevinden geçer. Her uygulamanın kendi çeviri dosyası olur. |
| Türkçe çeviri | Kısmen | Frappe metinlerinin yaklaşık %75'i, ERPNext metinlerinin yaklaşık %90'ı Türkçe. Bu oranlar çeviri dosyalarından sayıldı. |
| Eksik çeviriyi düzeltme | Var | "Translation" kaydıyla site içinde çeviri eklenebilir. Kod gerekmez. |

**Çözüm:** Hakediş uygulamasının bütün metinleri baştan Türkçe çeviriyle yazılır. Frappe'nin eksik çevirileri "Translation" kaydıyla tamamlanır.

## 2. Ortak türleri

| İstek | Durum | Açıklama |
|---|---|---|
| Drupal gibi tür sistemi | Var | Frappe'de her kayıt bir "DocType"tır. DocType, Drupal'daki içerik türüne benzer. Alan ekleme ekrandan yapılır. |
| Sınırsız ortak türü | Yok | Hakedişe özel bir "Ortak Türü" kaydı yok. |
| Türe bağlı sürümlü kural seti | Yok | ERPNext'te ortağın tek bir komisyon oranı var. |

**Çözüm:** "Ortak Türü" ve "Kural Seti" kayıtları yazılır. Kural seti sürümlüdür ve yürürlük tarihi taşır. Yapısı 19ekim kazanç planının JSON çıktısıyla uyumludur.

## 3. Hakediş kuralları

| Kural | Durum | Açıklama |
|---|---|---|
| Tek oranlı komisyon | Var | Satış ortağına oran verilir. Faturada oran elle değiştirilebilir. |
| Aylık ciro kotası ve seviye | Yok | Motor yazılmalı. |
| Seviye oranının ayın bütün cirosuna uygulanması | Yok | Ay kapanışında yeniden hesap yapan bir iş yazılmalı. Frappe zamanlanmış işleri destekler. |
| İlk 12 ay ve sonraki yılların oranları | Yok | Motor yazılmalı. |
| K1 kuralı | Yok | Motor yazılmalı. |
| Tanıştıran ve kapatan ayrı kişi, "düş" kuralı | Yok | Faturada tek satış ortağı alanı var. Satış ekibi tablosu çok kişi alır ama pay bölme kuralı yok. |
| Kadrolu uzman maaş, kota ve prim | Kısmen | Satış elemanı kaydı ve hedef tanımı var. Prim hesabı yok. Bordro için HRMS uygulaması kurulmalı. |
| Mevcut müşterinin ücretsiz kullanım ödülü | Kısmen | Abonelikte ücretsiz dönem ve alacak dekontu var. Ödül kuralı ve yıllık sınır yok. |
| İade düzeltmesi | Var | İade faturası komisyonu eksi olarak düzeltir. |

**Çözüm:** Hakediş motoru ayrı bir Python paketi olarak yazılır. Simülasyondaki motor zaten Python'dur ve bütün kuralları karşılar. Motor bu uygulamaya taşınır.

## 4. Vergi ve fatura

| İstek | Durum | Açıklama |
|---|---|---|
| KDV hariç hakediş | Var | Komisyon net tutar üzerinden hesaplanır. |
| Ortağın faturası ve KDV | Var | Ortağın kestiği fatura "alış faturası" olarak girilir. KDV vergi şablonuyla eklenir. |
| Stopaj | Var | "Tax Withholding Category" kaydı kesinti oranını tutar. |
| Ortağın vergi profili | Kısmen | Tedarikçi kaydında vergi bilgisi var. Hakedişe bağlı profil seçimi yok. |
| e-Fatura, e-Arşiv ve e-SMM | Yok | Türkiye'nin elektronik belge sistemine bağlantı yok. Bir özel entegratör seçilmeli. |

**Çözüm:** Her ortak ERPNext'te bir tedarikçiyle eşlenir. Hakediş onaylanınca taslak alış faturası açılır. Vergi şablonu ortağın profilinden gelir.

**Uyarı:** Oranları ve belge türlerini bir mali müşavir onaylamalıdır.

## 5. Yetki ve görünürlük

| İstek | Durum | Açıklama |
|---|---|---|
| Murat Bey her şeyi yönetir | Var | Rol tabanlı yetki ve "System Manager" rolü var. |
| İnce yönetici rolleri | Var | Roller ve izinler ekrandan tanımlanır. |
| Ortak yalnız kendi verisini görür | Var | Kullanıcı izni ve sahip kuralı var. |
| Ortak altındaki ağı görür | Kısmen | Ağaç yapısı hazır. Ağacın alt dallarını gösteren yetki kuralı yazılmalı. |
| Çok seviyeli ağ | Var | Frappe ağaç kayıtlarını hazır destekler. Örneğin satış elemanı kaydı ağaçtır. |

**Çözüm:** "Ortak" kaydı ağaç olarak yazılır. Yetki kancası ortağa yalnız kendini ve alt dallarını gösterir. Kaç seviye görüneceği kural setinden gelir.

## 6. Karlılık

| İstek | Durum | Açıklama |
|---|---|---|
| Gelir ve gider kayıtları | Var | ERPNext tam muhasebe yapar. |
| Ortak, tür ve proje başına kâr | Kısmen | "Accounting Dimension" ile yeni boyut eklenir. Kâr-zarar raporu boyuta göre süzülür. |
| Kadrolu maliyeti | Kısmen | Bordro için HRMS uygulaması gerekir. |
| Karlılık ekranı | Yok | Rapor ve gösterge paneli yazılmalı. |

**Çözüm:** Ortak, ortak türü ve proje muhasebe boyutu olur. Hakediş gideri bu boyutlarla kaydedilir. Karlılık raporu muhasebe kayıtlarından okur.

## 7. Bağlantı takibi

| İstek | Durum | Açıklama |
|---|---|---|
| Kaynak bilgisi | Var | Satış faturasında UTM kaynak, ortam ve kampanya alanları var. |
| Satış ortağı tanıtım kodu | Var | Satış ortağı kaydında tanıtım kodu alanı var. |
| Tıklama takibi ve çerez | Yok | Yönlendirme adresi ve tıklama kaydı yazılmalı. |
| Türe göre geçerlilik süresi | Yok | Çerez ömrü türün kural setinden alınmalı. Örneğin elçi için 120 gün. |
| Sahte tıklama denetimi | Yok | Hız sınırı ve inceleme listesi yazılmalı. |

**Çözüm:** Küçük bir takip modülü yazılır. Modül bağlantıya tıklayanı kaydeder ve çerez bırakır. Müşteri kaydolunca tıklama müşteriye bağlanır.

## 8. Ortak paneli

| İstek | Durum | Açıklama |
|---|---|---|
| Ortağın giriş yaptığı panel | Kısmen | Frappe'de portal sayfaları var. Modern bir ortak paneli yok. |
| Mobil öncelikli ekran | Yok | Panel 320 piksel genişlikten başlayarak tasarlanmalı. |

**Çözüm:** Ortak paneli ayrı bir ön yüz olarak yazılır. Genel kurallarınıza göre ön yüz Ant Design ailesini kullanır. Panel Frappe API'sinden okur.

## 9. Abonelik ve tahsilat

| İstek | Durum | Açıklama |
|---|---|---|
| Aylık ve yıllık abonelik | Var | ERPNext abonelik kaydı fatura üretir. |
| Tahsilat kaydı | Var | Ödeme kaydı faturayı kapatır. |

**Karar gerekiyor:** iStoc ve Segika'nın faturası bugün başka bir sistemde kesiliyorsa veri aktarımı gerekir. Bu sistemin adı henüz bilinmiyor.

## 10. Eksiklerin büyüklüğü

| İş paketi | Büyüklük | Neden |
|---|---|---|
| Hakediş motoru | Orta | Motorun taslağı simülasyonda Python olarak hazır. |
| Ortak türleri ve sürümlü kurallar | Orta | Yeni kayıtlar ve yönetim ekranı gerekir. |
| Ağ ve görünürlük | Küçük | Ağaç yapısı hazır. Yetki kancası yazılır. |
| Vergi bağlantısı | Küçük | Vergi altyapısı hazır. Profil eşleme ve taslak fatura yazılır. |
| e-Belge bağlantısı | Orta | Entegratör seçimi ve sözleşme gerekir. |
| Bağlantı takibi | Orta | Yönlendirme, tıklama kaydı ve sahte tıklama denetimi yazılır. |
| Ortak paneli | Büyük | Yeni ön yüz yazılır. |
| Karlılık | Orta | Muhasebe hazır. Rapor ve maliyet girdileri gerekir. |
| Türkçe | Küçük | Altyapı hazır. Eksik çeviriler tamamlanır. |

## 11. Lisans notu

Frappe MIT lisanslıdır. ERPNext ve HRMS GPLv3 lisanslıdır. Hakediş uygulaması ERPNext'e bağlanacağı için lisansı GPLv3 ile uyumlu olmalıdır. Lisansı siz seçersiniz. Ben seçmedim.
