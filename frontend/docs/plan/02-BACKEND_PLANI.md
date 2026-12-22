# 2. Sunucu planı

Bu belge Sales Partner uygulamasının sunucu tarafını anlatır. Sunucu Frappe üzerinde çalışır. Esneklik kuralları `01-ESNEKLIK_MODELI.md` dosyasındadır.

Belge 18 Kasım 2026 Çarşamba günü yazıldı.

## TradeHub'dan gelen sınırlar

Bu sınırlar 18 Kasım 2026'da `tradehub-tr` depolarından okundu.

| Bulgu | Kaynak | Plana etkisi |
|---|---|---|
| Çekirdek Frappe v15 kullanıyor | `tradehub_core/pyproject.toml:55` | Uygulama Frappe v15 ile çalışmalı. v16 da ayrıca test edilir. |
| ERPNext zorunlu uygulama değil | `tradehub_core/hooks.py:35` | Uygulama ERPNext olmadan da çalışmalı. ERPNext bağlantısı isteğe bağlıdır. |
| Basit bir saha komisyonu modülü var | `field_commission` kayıt türleri | Yeni uygulama bu modülün yerini alır. Eski kayıtlar aktarılır. |
| Panelde hakediş sayfaları var | `admin-panel/frontend/src/router/index.js:1123-1168` | Bu sayfalar yeni uygulamaya yönlendirilir. |
| Hakediş dönemi ve ödeme kaydı yok | `istoc-api-entegrasyon-arge` belgesi, OD-05 | Bu boşluğu yeni uygulama doldurur. |
| MCP sunucusu ve taslak kaydı var | `tradehub_core/seo_helper/mcp` | Aynı güvenlik düzeni örnek alınır. |
| OpenAPI, Spectral ve Schemathesis kullanılıyor | `tradehub_core/.spectral.yaml` | Aynı sözleşme düzeni kullanılır. |
| Çekirdeğe ayrı uygulama yerine alt paket kararı var | `docs/adr/0003-ayri-app-degil-tek-monolit.md` | Ayrı uygulama kararı bir karar kaydıyla gerekçelendirilir. |

## Neden ayrı bir uygulama

TradeHub ekibi medya motoru için ayrı uygulama yerine alt paket seçti. Sales Partner için ayrı uygulama şu nedenlerle önerilir:

1. Uygulama yalnız iStoc için değildir. Segika da aynı uygulamayı kullanacaktır.
2. Hakediş kuralları TradeHub'dan farklı bir hızla değişir. Ayrı sürüm takvimi gerekir.
3. Uygulama ERPNext'e ve TradeHub'a yalnız uyarlayıcılarla bağlanır. Böylece iki sisteme de bağımlı kalmaz.

Bu gerekçe bir karar kaydına yazılır ve TradeHub ekibiyle konuşulur.

## Uygulamanın kimliği

- Frappe uygulamasının adı önerisi `sales_partner_core` olur. Adı siz seçersiniz.
- Zorunlu uygulama yalnız `frappe` olur.
- Python sürümü TradeHub ile aynı olur: 3.10 ve üstü.
- Kod biçimi TradeHub kurallarına uyar: Ruff, sekme girintisi ve 110 karakter satır.

## Modüller

Uygulama Frappe modüllerine bölünür. Her modül kendi sınırında kalır.

| Modül | Görevi | Temel kayıtlar |
|---|---|---|
| Ortak | Ortaklar, türler ve ağ ağacı | Ortak, Ortak Türü, Tür Alanı |
| Kural | Kural setleri ve bloklar | Kural Seti, Kural Bloğu |
| Takip | Bağlantı, tıklama ve tanıştırma | Takip Bağlantısı, Tıklama, Tanıştırma |
| Olay | Dış sistemlerden gelen gelir olayları | Gelir Olayı |
| Hakediş | Hesap, defter ve ay kapanışı | Hakediş Satırı, Hesap İzi, Ay Kapanışı |
| Ödeme | Ödeme talebi ve takvimi | Ödeme Talebi |
| Vergi | Vergi profili ve belge taslağı | Vergi Profili, Vergi Kuralı |
| Karlılık | Gelir ve maliyet birleştirme | Maliyet Kalemi, Karlılık Görünümü |
| Senaryo | Taslak kuralı geçmiş veriyle deneme | Senaryo, Senaryo Sonucu |
| Asistan | Yapay zekâ araçları ve taslaklar | Asistan İstemcisi, Asistan Taslağı, Araç Çağrısı |

## Saf hesap motoru

Motor `sales_partner_core/motor/` klasöründe ayrı bir Python paketidir.

- Motor Frappe'yi içe aktarmaz. Bu kural otomatik denetimle korunur.
- Girdi: gelir olayları, ortak bilgisi ve kural seti sürümü.
- Çıktı: hakediş satırları ve hesap izi.
- Her kural bloğu bir sınıftır. Her sınıf aynı arayüzü uygular: ayar şeması, hesap ve açıklama.

```text
motor/
  hat.py                Hesap hattı, blokları sırayla çalıştırır
  baglam.py             Hesaba giren veri yapıları
  iz.py                 Hesap izi
  bloklar/
    taban_oran.py
    kota.py
    kidem.py
    hak_kazanma.py
    pay_bolme.py
    maas_prim.py
    ucretsiz_kullanim.py
    ag_payi.py
    geri_alma.py
    odeme_takvimi.py
    kosullu_kural.py
  kayit.py              Blok kaydı ve eklenti yükleme
```

## Olay girişi

Uygulama gelir bilgisini dış sistemlerden olay olarak alır. Olay türleri şunlardır:

- ödeme alındı,
- iade yapıldı,
- abonelik yenilendi,
- abonelik iptal edildi,
- paket değişti.

Her olay kaynağı için ayrı bir uyarlayıcı yazılır:

| Kaynak | Uyarlayıcı |
|---|---|
| TradeHub muhasebe uygulaması | `uyarlayici/tradehub.py` |
| ERPNext | `uyarlayici/erpnext.py` |
| Segika faturalama sistemi | `uyarlayici/segika.py` |
| Elle yükleme ve simülasyon | `uyarlayici/dosya.py` |

Her olayın tek bir dış kimliği vardır. Aynı kimlikle ikinci olay gelirse yok sayılır.

## Hakediş defteri

Defter dört tür satır tutar:

1. **Tahakkuk:** Hakediş doğdu.
2. **Düzeltme:** Ay kapanışında oran değişti.
3. **Ters kayıt:** İade ya da iptal oldu.
4. **Ödeme:** Hakediş ödendi.

Satırlar Frappe'de "onaylı belge" olarak tutulur. Onaylı belge düzenlenemez. Her satır hesap izine bağlıdır.

## Ay kapanışı

Ay kapanışı dört durumdan geçer:

1. **Açık:** Olaylar gelir. Hakediş geçici hesaplanır.
2. **Ön kapanış:** Murat Bey "Ayı kapat" düğmesine basar. Kota oranı ayın bütün cirosuna yeniden uygulanır. Farklar düzeltme satırı olur.
3. **Onaylı:** Murat Bey sonucu inceler ve onaylar.
4. **Ödeme talebi açıldı:** Her ortak için ödeme talebi ve vergi belgesi taslağı açılır.

Kapanış kendiliğinden çalışmaz. Murat Bey başlatır.

## Yetki

### Roller

| Rol | Kim | Ne yapar |
|---|---|---|
| Sahip | Murat Bey | Her şeyi görür ve yönetir. Kural yayınlar. Ödeme onaylar. |
| Muhasebe | Muhasebe ekibi | Ödeme taleplerini ve belgeleri yönetir. Kural değiştiremez. |
| Operasyon | Ortak yöneticileri | Ortak ekler ve günceller. Ödeme onaylayamaz. |
| Ağ lideri | Altında ortak olan ortak | Kendini ve görünürlük politikasının izin verdiği alt ortakları görür. |
| Ortak | Her ortak | Yalnız kendi verisini görür. |

### Satır düzeyinde yetki

- Ortak kaydı ağaç olarak tutulur. Frappe ağaç kayıtlarını hazır destekler.
- Liste sorgusu kancası ortağa yalnız kendi dalını döndürür.
- Kayıt izni kancası tek kayıt açılışında aynı kuralı uygular.
- Görünürlük politikası hangi alanların görüneceğini de belirler. Örneğin alt ortağın müşteri adı gizlenebilir.

TradeHub'daki kiracı kontrolü ve OpenFGA çalışması da incelenir. Uygun olan yol tek bir karar kaydıyla seçilir.

## API

- API sürümlüdür. Adresler `/api/v1/...` biçimindedir.
- API önce OpenAPI 3.1 belgesi olarak yazılır. Spectral bu belgeyi denetler.
- Schemathesis API'yi belgeye karşı test eder.
- Her uç nokta tür ipucu taşır, yetki kontrolü yapar ve `frappe.qb` kullanır. Bu kurallar TradeHub'ın kurallarıdır.
- Hatalar tek bir hata kataloğunda tanımlanır. Her hatanın Türkçe ve yalın bir mesajı olur.

Örnek uç noktalar şunlardır:

| Adres | Görevi |
|---|---|
| `GET /api/v1/ozet` | Kullanıcının rolüne göre ana sayfa özeti |
| `GET /api/v1/hakedis?ay=2026-11` | Ayın hakediş satırları |
| `GET /api/v1/hakedis/{id}/aciklama` | Bir tutarın yalın Türkçe açıklaması ve izi |
| `GET /api/v1/ag` | Görünürlük politikasına göre ağ |
| `POST /api/v1/senaryo` | Taslak kuralı geçmiş veriyle dener |
| `POST /api/v1/ay-kapanisi/{ay}/baslat` | Ayı kapatır. Yalnız Sahip rolü. |
| `GET /api/v1/sema/ortak-turu/{tur}` | Türün alan şeması. Ön yüz formu buradan çizer. |

## Eski saha komisyonu modülünün aktarımı

1. Eski `field_commission` kayıtları okunur.
2. Her kayıt yeni deftere "aktarılmış" etiketiyle yazılır.
3. Eski ve yeni toplamlar karşılaştırılır.
4. Fark sıfırsa panel sayfaları yeni uygulamaya yönlendirilir.
5. Eski modül bir süre salt okunur kalır. Sonra TradeHub ekibiyle birlikte kaldırılır.

## Sürüm uyumu

- Uygulama Frappe v15'te geliştirilir. TradeHub çekirdeği v15'tedir.
- Sürekli entegrasyon v16'da da test çalıştırır. Böylece ileride geçiş kolay olur.
- Bu bilgisayardaki ERPNext deneme ortamı v16'dır. v15 için ayrı bir deneme ortamı kurulur.
