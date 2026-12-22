# 3. Ön yüz planı

Bu belge Sales Partner uygulamasının ön yüzünü anlatır. Ön yüz bu sistemin en kritik parçasıdır.

Belge 18 Kasım 2026 Çarşamba günü yazıldı.

## Tasarımın tek ölçütü

Ekran bir bakışta anlaşılmalıdır.

İki gerçek okur bu ölçütü belirler:

- **Okurken desteğe ihtiyaç duyan kişi:** Yalnız günlük kelimeleri bilir. Ekranı telefonda okur. Bir adımı anlamazsa sonraki adımı denemez.
- **Murat Bey:** Ekrana bakar. İncelemeden karar verir. Beğenmezse kullanmaz.

Bu yüzden her ekran şu üç soruya ilk bakışta cevap verir:

1. Burası neresi?
2. Bana ne söylüyor?
3. Şimdi ne yapmalıyım?

## Temel kararlar

| Konu | Karar |
|---|---|
| Uygulama | Bağımsız bir web uygulamasıdır. TradeHub ön yüzlerinin içinde değildir. |
| Bağlantı | %100 başsızdır. Başsız, ön yüzün yalnız API ile konuştuğu demektir. İş kuralı ön yüzde yazılmaz. |
| Arayüz kütüphanesi | Ant Design, Ant Design Pro Components, Ant Design X ve X Cards |
| Dil | TypeScript, katı mod |
| Derleme | Vite. TradeHub de Vite kullanıyor. |
| Veri | TanStack Query. TradeHub ön yüzü de TanStack Query kullanıyor. |
| Adres yönetimi | Tür güvenli adres yönetimi. Aday: TanStack Router. Seçim karar kaydıyla yapılır. |
| Çeviri | i18next. Varsayılan dil Türkçedir. TradeHub ön yüzü de i18next kullanıyor. |
| Yazı tipi | Outfit. Gövde metni en az 16, diğer okunur metinler en az 14 CSS piksel olur. |
| Öncelik | Önce telefon, 320 CSS piksel genişlikten başlar. Masaüstü tam desteklenir. |

Kütüphane sürümleri uygulama başında doğrulanır ve sabitlenir. Bu belge sürüm numarası iddia etmez.

## Mimari

### Katmanlar

Ön yüz MVVM düzeniyle yazılır:

| Katman | Görevi | Örnek |
|---|---|---|
| Model | API ile konuşur. OpenAPI belgesinden otomatik üretilir. | `api/hakedis.ts` |
| Görünüm modeli | Ekranın verisini ve eylemlerini hazırlar. | `useAyHakedisi()` |
| Görünüm | Yalnız çizer. Hesap yapmaz. | `AyHakedisiSayfasi.tsx` |

Görünüm modeli ayrı test edilir. Görünüm ise davranış ve görüntü testleriyle sınanır.

### Bağlantı noktaları

Dış sistemler bağlantı noktası ve uyarlayıcı ile bağlanır:

| Bağlantı noktası | Bugünkü uyarlayıcı | İleriki uyarlayıcı |
|---|---|---|
| Oturum | Frappe oturumu | Keycloak |
| API | Frappe REST | Aynı |
| Asistan | MCP ve sohbet akışı | Aynı |
| Olay bildirimi | Sayfa yenileme | Canlı bağlantı |

Keycloak'a geçişte yalnız oturum uyarlayıcısı değişir. Ekranlar değişmez.

### Şemadan çizilen ekranlar

Esnekliğin ön yüz karşılığı şudur: Yeni tür ya da yeni kural bloğu için ön yüz kodu yazılmaz.

- Tür alanları sunucudan JSON Schema olarak gelir. Form bu şemadan çizilir.
- Kural bloğunun ayarları da JSON Schema olarak gelir. Ayar formu bu şemadan çizilir.
- Şemadaki her alan türü, onaylı bir Ant Design bileşenine eşlenir. Bu eşlemeye bileşen kataloğu denir.

### Bileşen kataloğu

Bileşen kataloğu, ekranda kullanılabilecek bütün parçaların listesidir. Her parçanın şu bilgileri vardır:

- sabit kimliği,
- amacı, örneğin "tutarı göster" ya da "karar iste",
- aldığı veri,
- telefonda ve masaüstünde nasıl göründüğü,
- erişilebilirlik kuralları.

Yapay zekâ da yalnız bu katalogdaki parçaları kullanabilir. Yapay zekâ ekran kodu üretmez.

### Klasör yapısı

```text
sales-partner-web/
  src/
    uygulama/           Kabuk, adresler, tema sağlayıcı
    tasarim/            Tokenlar, koyu bölüm, yazı ölçeği, hareket
    katalog/            Onaylı ekran parçaları ve şema eşlemesi
    baglanti/           Oturum, API ve asistan uyarlayıcıları
    ozellik/
      bugun/            Ana sayfa
      hakedis/          Ay, satır ve açıklama ekranları
      ag/               Ağ ekranları
      baglantilar/      Takip bağlantıları
      odemeler/         Ödemeler ve belgeler
      yonetim/          Murat Bey'in ekranları
      asistan/          Ant Design X yüzeyleri
    ceviri/tr.json      Türkçe metinler
  testler/              Playwright testleri
```

## Adres düzeni

### Kurallar

1. Adresler Türkçe ve küçük harflidir. Türkçe harf yerine ASCII harf kullanılır. Örneğin `ag`, `odemeler`.
2. Adres bir yeri anlatır. İşlem adı adreste yer almaz.
3. Ay `2026-11` biçiminde yazılır. Ekranda ise "Kasım 2026" yazılır.
4. Süzgeçler soru işaretinden sonra gelir. Örneğin `?tur=cozum-ortagi&durum=bekliyor`.
5. Her adres paylaşılabilir. Geri tuşu her zaman bir önceki ekrana döner.
6. Aynı adres her rolde açılır. Kullanıcı yalnız yetkisi olan veriyi görür.
7. Proje adreste değil, alan adında yer alır. Örneğin iStoc için ayrı, Segika için ayrı alan adı kullanılır.

### Ortağın adresleri

| Adres | Ekran | Cevapladığı soru |
|---|---|---|
| `/` | Bugün | Bu ay ne kadar kazandım? Ne zaman ödenecek? |
| `/hakedis` | Aylar | Hangi ay ne kadar kazandım? |
| `/hakedis/2026-11` | Kasım 2026 | Bu ayki hakedişim nereden geldi? |
| `/hakedis/2026-11/satir/{no}` | Tek tutar | Bu tutar neden bu kadar? |
| `/musteriler` | Müşterilerim | Hangi müşteriler bana kazandırıyor? |
| `/ag` | Ağım | Altımdaki kişiler ne durumda? |
| `/ag/{ortak-kodu}` | Bir alt ortak | Bu kişi ne kadar kazandırdı? |
| `/baglantilar` | Bağlantılarım | Paylaşacağım bağlantı hangisi? |
| `/odemeler` | Ödemelerim | Hangi ödeme yapıldı, hangisi bekliyor? |
| `/belgeler` | Belgelerim | Hangi faturayı kesmeliyim? |
| `/profil` | Profilim | Bilgilerim doğru mu? |
| `/yardim` | Yardım | Kime soracağım? |

### Murat Bey'in adresleri

| Adres | Ekran | Cevapladığı soru |
|---|---|---|
| `/yonetim` | Özet | Bu ay ne ödeyeceğim? Şirkete ne kaldı? Benden ne bekleniyor? |
| `/yonetim/kararlar` | Kararlarım | Onay bekleyen işler hangileri? |
| `/yonetim/ay-kapanisi/2026-11` | Kasım 2026 kapanışı | Ayı kapatabilir miyim? |
| `/yonetim/ortaklar` | Ortaklar | Kim ne kadar kazandırıyor? |
| `/yonetim/ortaklar/{ortak-kodu}` | Bir ortak | Bu ortak nasıl çalışıyor? |
| `/yonetim/turler` | Ortak türleri | Hangi türler var? |
| `/yonetim/turler/{tur}` | Bir tür | Bu türün kuralları neler? |
| `/yonetim/turler/{tur}/kurallar/{surum}` | Kural sürümü | Bu sürümde ne değişti? |
| `/yonetim/senaryolar/{no}` | Senaryo | Bu kural bana kaça mal olur? |
| `/yonetim/odemeler` | Ödeme talepleri | Kime ne ödenecek? |
| `/yonetim/karlilik` | Karlılık | Hangi kanal para kazandırıyor? |
| `/yonetim/vergi` | Vergi profilleri | Kimden hangi belge gelecek? |

## Görsel dil

### Açık sayfa, koyu bölüm

Tema açık ve koyu olarak ikiye ayrılmaz. Sayfa açık renktir. En önemli bölümler koyu renktir. Böylece göz önce koyu bölüme gider.

Koyu bölüm yalnız şu yerlerde kullanılır:

- ana cevap bölümü, örneğin "Bu ay 12.450 ₺ kazandınız",
- karar bekleyen işler,
- asistan cevabındaki sonuç kartı.

Bir ekranda en çok bir ana koyu bölüm olur. Her şey koyu olursa hiçbir şey öne çıkmaz.

Ant Design iç içe tema sağlayıcıyı destekler. Koyu bölüm kendi tema sağlayıcısıyla sarılır. Bu davranış kurulu sürümde test edilerek doğrulanır.

### Kontrast

Kontrast her kullanıcının anlaması için yüksek tutulur:

| Öğe | En düşük oran |
|---|---|
| Gövde metni | 7:1 |
| Büyük başlık | 4,5:1 |
| Düğme ve alan kenarı | 3:1 |

Açık ve koyu bölüm için ayrı token setleri vardır. Her set ayrı test edilir.

Marka rengi metin rengi olarak kullanılmaz. Örneğin iStoc sarısı beyaz zeminde okunmaz. Sarı yalnız koyu zeminde vurgu ya da açık zeminde dolgu olarak kullanılır.

### Tokenlar

Bütün görsel değerler merkezi tokenlardan gelir:

- renk: açık bölüm, koyu bölüm, durum renkleri,
- yazı: aile, boyut, satır yüksekliği, ağırlık,
- boşluk: sayfa kenarı, öğe arası, yoğun tablo arası,
- köşe yarıçapı,
- dokunma alanı: en az 44 × 44, kaba dokunmada 48 × 48 CSS piksel,
- hareket: varsayılan eğri `cubic-bezier(.65, 0, .35, 1)`.

Ant Design'ın varsayılan görünümü tasarım kararı sayılmaz. Tokenlar Ant Design temasına ve kendi CSS'imize aynı kaynaktan verilir.

### Ekran parçası kuralları

1. **Her içerik türünün tek bir görünümü vardır.** Uyarı kutusu ile bilgi kutusu asla aynı görünmez. Uyarıda "Uyarı" sözü ve ayrı ikon bulunur.
2. **Sıralı iş numaralı adımdır.** Paragraf olarak yazılmaz.
3. **Telefonda tablo yerine satır listesi kullanılır.** Masaüstünde tablo kullanılır. İki görünüm aynı veriyi kullanır.
4. **Parçalar boşlukla ayrılır.** Her şey kart içine konmaz. Kenarlık yalnız işlevsel yerde kullanılır.
5. **Köşesi yuvarlak kutuya renkli kenar çizgisi konmaz.** Bu kullanıcının kesin kuralıdır.
6. **Her sayının yanında bir cümle vardır.** "12.450 ₺" tek başına yazılmaz. "Bu ay 12.450 ₺ kazandınız." yazılır.
7. **Tarih gün, ay adı, yıl ve gün adıyla yazılır.** Örneğin "30 Kasım 2026 Pazartesi".
8. **Ekranda tek bir ana düğme vardır.** Diğer eylemler ikincil görünür.
9. **Düğme yazısı fiille biter.** Örneğin "Ayı kapatın", "Bağlantıyı kopyalayın".

### Odak

- Öğeyi çevreleyen odak halkası kesinlikle yasaktır.
- Klavye odağı çevrelemeyen tek bir göstergeyle görünür. Örneğin öğenin altında düz bir çizgi.
- Görünür odak modu yalnız Tab ve Shift+Tab ile açılır.
- Odak, seçili durumdan ayrı görünür.

### Açılır listeler

İşletim sisteminin açılır listesi kullanılmaz. Ant Design'ın markalı ve erişilebilir seçim bileşeni kullanılır.

## Kabuklar

Telefon ve masaüstü aynı verileri ve aynı görünüm modellerini kullanır. Yalnız yerleşim değişir.

### Telefon kabuğu

- Üstte ekranın adı ve kullanıcının rolü yazar.
- Altta dört sekme vardır: Bugün, Hakediş, Ağım ve Daha fazla.
- Ana düğme ekranın altında sabit durur. Sanal klavye açılınca da görünür kalır.

### Masaüstü kabuğu

- Solda sabit bir menü vardır.
- Üstte çalışma alanı, proje ve ay seçimi görünür.
- Ortada asıl çalışma alanı bulunur.
- Sağda gerektiğinde ayrıntı paneli açılır.

Masaüstü kabuğu, genel kurallarınızdaki yapay zekâ öncelikli ana sayfa düzenine uyar:

| Bölge | Bu uygulamadaki karşılığı |
|---|---|
| Çalışma alanı kimliği | Proje, şirket ve ortam adı |
| Sabit menü | Bugün, Hakediş, Ağ, Ödemeler, Yönetim |
| Kapsam çubuğu | Seçili ay, ortak ve tür |
| Niyet yüzeyi | Ara, Sor, Taslak hazırla, İşlem yap |
| Çalışma alanı | Tablo, form, karşılaştırma |
| Ayrıntı paneli | Tutarın izi, kaynak ve geçmiş |
| Süren işler şeridi | Ay kapanışı, senaryo, aktarım |
| Karar kuyruğu | Murat Bey'in onay bekleyen işleri |

## Ana ekranlar

### Ortak için "Bugün"

Ekran yukarıdan aşağıya şu sırayla dizilir:

1. **Koyu ana bölüm:** "Bu ay 12.450 ₺ kazandınız. Ödeme 30 Kasım 2026 Pazartesi günü yapılacak."
2. **Seviye bölümü:** "Bu ay 132.000 ₺ tahsilat yaptınız. Oranınız %30 oldu." Altında bir sonraki seviyeye kalan tutar yazar.
3. **Yapılacaklar:** Numaralı liste. Örneğin "1. Kasım faturanızı kesin."
4. **Son hareketler:** En yeni üç tutar ve "Hepsini görün" bağlantısı.

### Murat Bey için "Özet"

İlk ekranda yalnız üç bilgi ve bir düğme vardır:

1. "Bu ay ortaklara 1.240.000 ₺ ödeyeceksiniz."
2. "Şirkete 3.100.000 ₺ katkı payı kaldı."
3. "3 karar sizi bekliyor."
4. Ana düğme: "Kararları görün".

Ayrıntılar aşağı kaydırınca gelir. İlk ekranda grafik yoktur.

### "Bu tutar neden bu kadar?"

Her tutarın açıklama ekranı vardır. Açıklama hesap izinden üretilir. Yapay zekâ kullanılmaz. Böylece açıklama her zaman doğrudur.

Örnek açıklama şudur:

1. "Yılmaz Tekstil 12 Kasım 2026 Perşembe günü 22.068 ₺ ödedi."
2. "Bu müşteriyi siz getirdiniz."
3. "Kasım ayında toplam 132.000 ₺ tahsilat yaptınız. Bu yüzden oranınız %30 oldu."
4. "22.068 ₺ × %30 = 6.620 ₺ hakediş kazandınız."

## Yapay zekâ

### İlkeler

- Ekranın temel işi yapay zekâ olmadan da çalışır.
- Yapay zekâ yalnız taslak hazırlar. Kural yayınlayamaz. Ödeme onaylayamaz.
- Yapay zekânın her cevabı kaynağını gösterir.
- Yapay zekâ özel düşüncesini göstermez. Yalnız gerçek araç adımlarını gösterir.
- Örnek veri ya da simülasyon, gerçek işlem gibi gösterilmez.

### Ant Design X kullanımı

| Bileşen | Nerede |
|---|---|
| Soru kutusu | Her ekranın "Sor" alanı |
| Konuşma balonları | Asistan paneli |
| Önerilen sorular | "Bu ay neden az kazandım?" gibi hazır sorular |
| Adım zinciri | Asistanın çalıştırdığı gerçek araç adımları |
| X Cards | Asistan cevabındaki yapılandırılmış kartlar |

X Cards ile kullanılacak kartlar şunlardır:

- hakediş açıklama kartı,
- senaryo karşılaştırma kartı,
- karar kartı,
- kaynak kartı.

### MCP ve Codex bağlantısı

- Sunucu bir MCP sunucusu sunar. MCP, yapay zekâ araçlarının sisteme bağlandığı standart bir yoldur.
- Codex, Claude ve diğer ajanlar bu sunucuya bağlanır.
- Araçlar kapsamlıdır: okuma, açıklama, senaryo ve taslak. Yayınlama ve ödeme aracı yoktur.
- Her araç çağrısı kaydedilir.
- Güvenlik düzeni TradeHub'daki mevcut MCP sunucusu örnek alınarak kurulur.

## Oturum

### Bugün

- Ön yüz ve API aynı alan adı altında çalışır. Böylece oturum çerezi güvenli kalır.
- Oturum Frappe oturumudur. TradeHub panelinin kullandığı çerez ve CSRF düzeni kullanılır.

### Keycloak'a geçiş

1. Keycloak, Frappe için kimlik sağlayıcı olarak tanımlanır.
2. Kullanıcı Keycloak'ta giriş yapar.
3. Frappe oturumu açılır.
4. Ön yüzde yalnız oturum uyarlayıcısı değişir.

API anahtarları ve MCP istemcileri ayrı kimlik bilgisi kullanır.

## Test önce ön yüz düzeni

Her ekran şu sırayla yapılır:

1. Ekranın cevaplayacağı soru yazılır. Örneğin "Bu ay ne kadar kazandım?"
2. Görünüm modeli testi yazılır ve başarısız olur.
3. 320 piksel Playwright testi yazılır ve başarısız olur.
4. Görünüm modeli yazılır.
5. Görünüm yazılır.
6. Testler geçer.
7. Diğer genişlikler sırayla eklenir.
8. Bir bakış ve görev denemesi yapılır.

Ayrıntılar `04-TEST_VE_KALITE_PLANI.md` dosyasındadır.

## Açık kararlar

1. Uygulamanın adı ve deposu ne olacak?
2. Yazı tipi Outfit mi olacak, yoksa iStoc'un kendi yazı tipi mi?
3. iStoc ve Segika için alan adları ne olacak? DNS kaydını DevOps mühendisi yazar, alan adı sorumlusu GoDaddy'de girer.
4. Adres yönetimi için TanStack Router mı, React Router mı seçilecek?
