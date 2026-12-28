# Frappe Press ile kurulum

Bu belge uygulamayı Frappe Press ile canlı siteye kuran kişi içindir.
Belgedeki süreler ve sayılar 23 Aralık 2026 Çarşamba günü yerel deneme sitelerinde ölçüldü.
Gerçek Press sunucusunda hiçbir adım denenmedi. Denenmeyenler belgenin sonundadır.

## 1. Kurulumdan önce bilmeniz gerekenler

- Uygulamanın adı `sales_partner_core` şeklindedir.
- Uygulama Frappe CRM'in kayıtlarını kullanır. Siteye önce Frappe CRM kurulmuş olmalı.
- Uygulama var olan kayıtları silmez ve değiştirmez. Yalnız kendi alanlarını ekler.
- Frappe CRM'in kendi ekranları kurulumdan sonra da aynı çalışır.
- Kurulumda kabuk gerekmez. Bütün adımlar Press panelinden ve tarayıcıdan yapılır.

### Bench'te bulunması gereken uygulamalar

| Uygulama | Gerekli mi | Denenen sürüm |
|---|---|---|
| `frappe` | Evet | 15.126.1 |
| `crm` (Frappe CRM) | Evet | 15.1.3 |
| `helpdesk` ve `telephony` | Yalnız destek ekranları için | 15.3.0 ve `develop` dalı |
| `erpnext` | `tradehub_core` ve ERPNext randevu kaydı için | 15.124.5 |
| `tradehub_core` | Hayır | 1.27.0 |

- Uygulama Frappe 15 ve Frappe 16 ile kurulur. `pyproject.toml` dosyası bunu yazar: `frappe >=15.0.0,<17.0.0`.
- Frappe 16 denemesinde şu sürümler kullanıldı: Frappe 16.56.0, ERPNext 16.55.0, Frappe CRM 1.83.0, Helpdesk 16.3.0.
- 26 Aralık 2026 Cumartesi günü ikinci bir Frappe 16 denemesi yapıldı. Sürümler şunlardı: Frappe 16.68.0, ERPNext 16.32.1, Frappe CRM 16.10.0, Helpdesk 16.4.0.
- Tablodaki sürümler Frappe 15 denemesinin sürümleridir.
- Frappe 15 denemesinde Python 3.11.18 ve MariaDB 10.11.19 kullanıldı.
- Frappe 16 denemesinde MariaDB 11.8 kullanıldı.
- Helpdesk kurulu değilse destek ekranları 409 `kurulum-eksik` yanıtını verir. Öteki ekranlar çalışır.

## 2. Press panelindeki adımlar

Adımları bu sırayla yapın.

1. Bench grubuna uygulamayı ekleyin. Depo `https://github.com/cronbi-com/crm`, dal `main`.
2. Sitenin ayarlarına `sp_ilk_proje` anahtarını yazın. Değer aşağıdaki 3. bölümdedir.
3. Bench'i yayınlayın: “Deploy”.
4. Uygulamayı siteye kurun: sitenin “Apps” sekmesinde “Install App”.
5. Tarayıcıdan kurulumu doğrulayın. Adresler 7. bölümdedir.
6. Kullanıcılara profil verin. Yol 6. bölümdedir.

İkinci adımı atlarsanız kurulum yine tamamlanır. O zaman projeyi masaüstü formundan açarsınız.
Bu yol 4. bölümdedir.

### Helpdesk'i sonradan ekleme

Site çalışırken Helpdesk eklenebilir. Bu sıra 26 Aralık 2026 Cumartesi günü yerel deneme sitesinde denendi.

1. Bench grubuna Telephony'yi ekleyin. Depo `https://github.com/frappe/telephony`, dal `develop`.
2. Bench grubuna Helpdesk'i ekleyin. Depo `https://github.com/frappe/helpdesk`. Frappe 16 için dal `version-16` olur.
3. Sitenin yedeğini alın.
4. Bench'i yayınlayın ve siteyi yeni bench'e geçirin.
5. Siteye önce Telephony'yi, sonra Helpdesk'i kurun.
6. Ekranı ayrı adreste yayınlıyorsanız derlemeye `VITE_DESTEK=acik` değerini verin.

- Destek alanları Helpdesk kurulurken kendiliğinden eklenir. Uygulamanın eski sürümünde bunun için siteyi bir kez göçürün.
- Helpdesk kurulurken bir örnek kişi (“John Doe”) ve bir karşılama talebi ekler. İkisi CRM ekranında da görünür.

## 3. Site ayarları

Ayarları Press panelinde sitenin “Site Config” bölümüne yazın.

| Anahtar | Örnek değer | Ne yapar |
|---|---|---|
| `sp_ilk_proje` | `{"kod": "istoc", "ad": "İSTOÇ"}` | Sitede hiç proje yoksa bu projeyi açar. |
| `sp_varsayilan_proje` | `"istoc"` | Profili olmayan kullanıcının projesini söyler. |

`sp_ilk_proje` için kurallar şunlardır:

- Değerin türü JSON olmalı. Metin türü de geçerlidir: `"istoc:İSTOÇ"`.
- Kodda yalnız küçük harf, rakam ve tire kullanılır. Kod en çok 40 karakter olur. Örnek: `great-doers`.
- Frontend bu kurala uymayan kodla oturumu kabul etmez. Bu yüzden backend böyle bir kodu açmaz.
- Frontend projenin adını ekranda gösterir. Adı oturum yanıtındaki `proje_adi` alanından okur.
- Kod sonradan değişmez. Kayıtlar ve profiller projeye bu kodla bağlanır.
- Uygulama ayarı kurulumda ve her göçte okur.
- Sitede bir proje varsa ayar hiçbir şey yapmaz. Proje yeniden adlandırılmaz ve çoğalmaz.
- Ayar bozuksa proje açılmaz ve göç durmaz. Uyarı göç çıktısına yazılır.

`sp_varsayilan_proje` için kurallar şunlardır:

- Sitede tek proje varsa bu ayarı yazmayın. Tek proje kendiliğinden varsayılan projedir.
- Sitede iki proje varsa bu ayarı yazın. Yazmazsanız profili olmayan kullanıcı giremez.
- İkinci projeyi açmadan önce bu ayarı yazın. Yoksa eski kayıtların projesi belirsiz kalır.

Şu ayarları canlı siteye yazmayın: `sp_bugun`, `sp_simdi` ve `sp_olay_gecikmesi_ms`.
Bu ayarlar tanıtım ve test içindir. Örneğin `sp_bugun` bütün ekranlarda günü sabitler.

## 4. İlk kurulum: proje

Sitede proje yoksa hiçbir kullanıcı ürünü kullanamaz. Projeyi üç yoldan biriyle açarsınız.
Üç yol da aynı işi yapar ve yeniden çalışınca zarar vermez.

### Önerilen yol: site ayarı

- `sp_ilk_proje` ayarını uygulamayı kurmadan önce yazın.
- Uygulama siteye kurulurken projeyi açar. Başka bir adım gerekmez.
- Ayarı kurulumdan sonra yazdıysanız proje bir sonraki göçte açılır.

Bu yolu öneriyoruz. Ayar Press panelinden yazılır, kabuk ve masaüstü gerekmez.

### İkinci yol: masaüstü formu

1. Siteye `Administrator` hesabıyla girin.
2. Tarayıcıda `/app/sp-proje/new` adresini açın.
3. “Kod” ve “Ad” alanlarını doldurun. Örnek kod `istoc`, örnek ad `İSTOÇ`.
4. Kaydı kaydedin.

Proje kaydedildiği anda kullanılır. Göç beklemeniz gerekmez.

### Üçüncü yol: işlev

Sistem yöneticisi şu adrese POST isteği atar:
`/api/method/sales_partner_core.crm.ilk_kurulum.ilk_kurulum`. Gövde: `{"kod": "istoc", "ad": "İSTOÇ"}`.

Kabuk varsa aynı iş şu komutla yapılır:

```sh
bench --site <site> execute sales_partner_core.crm.ilk_kurulum.calistir --kwargs '{"kod": "istoc", "ad": "İSTOÇ"}'
```

İşlev yaptığı işi cümlelerle döner. Örneğin: “İSTOÇ” projesi açıldı. Projenin kodu istoc oldu.

### Projenin öteki kayıtları

Projenin başka zorunlu kaydı yoktur. Aşağıdaki kayıtlar yokken ürün varsayılanla çalışır.

| Kayıt | Kayıt yokken ne olur | Kaydı kim ekler |
|---|---|---|
| `SP CRM Abonelik` | Plan adı boştur. Kullanıcı sınırı 10 olur. | Sistem yöneticisi, masaüstünde. |
| `SP Eposta Ayarlari` | E-posta gönderimi “hazır değil” görünür. | İşletme sahibi, panelin ayar ekranında. |
| `SP Destek SLA` | Çözüm süreleri koddaki varsayılan sürelerdir. | Sistem yöneticisi, masaüstünde. |
| `SP CRM Kur` | USD ve EUR teklif 409 `kur-yok` yanıtını alır. TRY teklif çalışır. | Sistem yöneticisi, masaüstünde. |

Uygulama bu kayıtları kendisi açmaz. Fiyat, kur ve plan bilgisi uydurulmaz.

Yardım ekranının üç iletişim adresi de e-posta ayarlarındadır.

- Yeni kurulan sitede adres yoktur. Yardım ekranı adresin girilmediğini söyler.
- Ekran örnek bir adres göstermez.
- Adresleri işletme sahibi panelin “E-posta ayarları” ekranında girer.

Çalışan şirket e-postasını CRM'e kendisi bağlar. İşletme sahibi önce posta sunucusunu yazar.

1. “E-posta ayarları” ekranını açın.
2. “Şirket posta sunucuları” alanına alan adını ve posta sunucusunu yazın. Örneğin: `ornek.com = mail.ornek.com`
3. “Ayarları kaydedin” düğmesine basın.
4. Çalışanlara “Hesap bağlantıları” ekranını açmalarını söyleyin.

- Posta sunucusu IMAP bağlantısını 993 kapısından ve geçerli sertifikayla kabul etmelidir.
- Kutuların kendiliğinden okunması için sitenin zamanlayıcısı açık olmalıdır.

## 5. Kurulumdan hemen sonra yönetici ne görür

Kurulumdan sonra siteye ilk bakan kişi çoğu zaman profili olmayan bir yöneticidir.
Kural bütün uçlarda aynıdır.

| Kullanıcı | CRM uçları | Hakediş, asistan, taslak ve karar uçları |
|---|---|---|
| `Administrator` ve `System Manager` rollü kullanıcı | Varsayılan projenin yönetim görünümü | Varsayılan projenin yönetim görünümü |
| Profili olmayan `Sales Manager` | Varsayılan projenin yönetim görünümü | 403 `profil-yok` |
| Profili olmayan `Sales User` | Yalnız sorumlusu olduğu kayıtlar | 403 `profil-yok` |
| Profili ve CRM rolü olmayan kullanıcı | 403 `profil-yok` | 403 `profil-yok` |

- Yönetim görünümünde rol “sahip” olur. Yönetici Frappe'de zaten her kaydı okur.
- Yalnız CRM kurulu sitede hakediş ekranları boş gelir. Hata vermez.
- 403 yanıtı ne yapılacağını söyler. Üç cümleden biri gelir.

| Durum | Yanıttaki cümle |
|---|---|
| Sitede proje yok | Bu sitede henüz proje yok. Sistem yöneticisi önce projeyi açmalı: masaüstünde “SP Proje” listesine bir kayıt ekleyin. |
| Birden çok proje var, ayar yok | Bu sitede birden çok proje var ve bu hesabın profili yok. Sistem yöneticisi `sp_varsayilan_proje` site ayarını yazmalı ya da bu hesaba profil açmalı. |
| Ayardaki proje kayıtlı değil | `sp_varsayilan_proje` site ayarındaki proje bu sitede kayıtlı değil. Sistem yöneticisi ayara kayıtlı bir projenin kodunu yazmalı. |
| Kullanıcının profili yok | Bu hesabın Sales Partner profili yok. Yöneticinizden “Kullanıcılar” ekranında size profil açmasını isteyin. |

## 6. Kullanıcılara profil verme

Profil, kullanıcının projesini ve roldeki yerini söyler. Roller: sahip, muhasebe, operasyon, ağ lideri ve ortak.

### Profili olmayan kullanıcı ne görür

- Profili olmayan `Sales Manager` CRM'de sahip sayılır. Ayarları ve kullanıcıları da yönetir.
- Bunu istemiyorsanız o kullanıcıya dar bir rolle profil verin. Örneğin “operasyon”.
- Profili olmayan `Sales User` yalnız sorumlusu olduğu kayıtları görür.
- Profili olmayan kullanıcı panelin “Kullanıcılar” ekranında görünmez.
- Yönetim ekibi kaydı yalnız ortak kodu olan ortağa atar. Profilsiz satış kullanıcısına kayıt atanamaz.

### Tek kullanıcı: panelin “Kullanıcılar” ekranı

- İşletme sahibi “Kullanıcılar” ekranında kişinin e-posta adresini ve rolünü yazar.
- Adres var olan bir Frappe kullanıcısına aitse kullanıcı projeye eklenir. Davet e-postası gitmez.
- Adres yeni ise kullanıcı açılır ve Frappe'nin karşılama e-postası gider.
- Bu ekran yalnız üç rol verir: sahip, muhasebe ve operasyon.
- Eklenen hesaba `Sales Manager` rolü de verilir. Hesabın eski rolleri yerinde kalır.

Şu hesaplar bu ekrandan eklenemez. Yanıt 409 `eposta-var` olur.

- Kapalı hesap.
- `Administrator` ve `System Manager` rollü hesap.
- Başka bir projede profili olan hesap.
- İki projeli sitede, varsayılan projesi başka proje olan hesap.

### Toplu yol 1: masaüstünde içe aktarma

1. Siteye sistem yöneticisi olarak girin.
2. `/app/data-import/new` adresini açın.
3. Belge türü olarak “SP Kullanici Profili” seçin.
4. Şablonu indirin ve doldurun. Sütunlar: `kullanici`, `rol`, `proje` ve `ortak_kodu`.
5. Dosyayı yükleyin ve aktarımı başlatın.

Bu yol kullanıcıya Frappe rolü vermez. Kullanıcının `Sales Manager` ya da `Sales User` rolü olmalı.

### Toplu yol 2: işlev

Sistem yöneticisi şu adrese POST isteği atar:
`/api/method/sales_partner_core.crm.ilk_kurulum.profilleri_ver`.

```json
{
  "proje": "istoc",
  "satirlar": [
    {"kullanici": "ayse@ornek.com", "rol": "operasyon"},
    {"kullanici": "mehmet@ornek.com", "rol": "ortak", "ortak_kodu": "istoc-cozum-01"}
  ]
}
```

- İşlev var olan profili değiştirmez. Kapalı ve olmayan hesaba profil açmaz.
- Yönetim rolü `Sales Manager`, ortak rolü `Sales User` rolünü de getirir.
- Hatalı satır işi durdurmaz. Her hatalı satır için bir uyarı cümlesi döner.
- Ortak kodu yazılmayan ortak için de uyarı döner.

Profil adaylarını şu adres listeler: `/api/method/sales_partner_core.crm.ilk_kurulum.kurulum_durumu`.
Adresi sistem yöneticisi tarayıcıda açar. Yanıt hiçbir şey yazmaz.

## 6a. Yapay zekâ anahtarları

Bu adım isteğe bağlıdır. Anahtar girilmezse uygulama kurallı cevaplarla çalışır. Hiçbir ekran bozulmaz.

Anahtarı yalnız sistem yöneticisi girer: `System Manager` rolü ya da `Administrator` hesabı.

### Yol 1: Frappe masaüstü

1. Masaüstünde “SP YZ Saglayici” listesini açın ve yeni kayıt ekleyin.
2. “Sağlayıcı kodu” alanına kodu yazın. Örnek: `anthropic`, `openai` ya da `gemini`.
3. “Konuşma biçimi” ve “Taban adres” alanlarını aşağıdaki tablodan yazın.
4. Üç kademenin modelini yazın ve kaydı saklayın.
5. “SP YZ Anahtar” listesini açın ve yeni kayıt ekleyin.
6. “Kimlik” alanına kısa bir ad yazın. Örnek: `yz-anthropic-1`.
7. “Sağlayıcı kodu” alanına 2. adımdaki kodu yazın.
8. “Etiket” alanına anahtarı tanıtan bir ad yazın. Örnek: “Ana anahtar”.
9. “Anahtar” alanına sağlayıcının verdiği anahtarı yapıştırın ve kaydı saklayın.

| Sağlayıcı kodu | Konuşma biçimi | Taban adres | Hızlı, dengeli ve güçlü model |
|---|---|---|---|
| `anthropic` | `anthropic_messages` | `https://api.anthropic.com` | `claude-haiku-5-5`, `claude-sonnet-5-6`, `claude-opus-5-6` |
| `openai` | `responses` | `https://api.openai.com/v1` | `gpt-6-luna`, `gpt-6.2-sol`, `gpt-6.3-astra` |
| `gemini` | `gemini` | `https://generativelanguage.googleapis.com/v1beta` | `gemini-helium`, `gemini-4-neon`, `gemini-4-carbon` |

Aynı sağlayıcıya ikinci anahtarı eklemek için 5. adımdan 9. adıma kadar olan adımları yineleyin. “Sıra” alanı küçük olan anahtar önce denenir.

### Yol 2: uçlar

Aynı işi `/api/v1/yapay-zeka/` uçları yapar. Bu yol sağlayıcıyı varsayılan adres ve modellerle kendisi açar.
Uçların listesi README.md belgesinin “Yapay zekâ” bölümündedir. Panelde bu uçların ekranı henüz yoktur.

### Sıra ve birincil sağlayıcı

- “SP YZ Saglayici” kaydındaki “Sıra” alanı sırayı belirler. En küçük sıradaki açık sağlayıcı birincildir.
- Birincil sağlayıcının anahtarları bitince istek sıradaki sağlayıcıya geçer.

### Anahtarı deneme

`POST /api/v1/yapay-zeka/anahtarlar/{kimlik}/dene` ucu anahtarı küçük bir canlı istekle dener.
Yanıt sonucu söyler. Örnek: “Anahtar çalışıyor. Sağlayıcı deneme isteğini yanıtladı.”

### Kapatma

“SP YZ Ayarlari” kaydındaki “Yapay zekâ açık” kutusunu kaldırın. Uygulama o andan sonra sağlayıcıya istek göndermez.

### Frappe 16 sitesinde: Flow

Frappe 16.60 ve sonrası kendi asistanını (Flow) getirir. Bu uygulama Flow'a bağlanır ama Flow'u kurmaz.

Yayın sorumlusunun Press üzerinde denetleyeceği noktalar şunlardır:

1. Flow ayrı bir süreç ister: `bench flow-server serve`. Press bu süreci başlatıyor mu? Denetim: `bench flow-server status`.
2. Süreç yöneticisi ayarı ortak ayar dosyasındadır: `flow_server_manager`. Yerel kipte süreç çökerse ya da sunucu yeniden başlarsa kendiliğinden kalkmaz.
3. Flow sürecinin paketi `frappe-flow` adını taşır ve Python 3.14 ister. Frappe 16.68.0 da Python 3.14 ister.
4. Yazı tanıma için `libgl1` ve `libglib2.0-0` sistem paketleri gerekir.
5. Flow iki zamanlanmış iş ekler: her 5 dakikada tetikleyiciler ve günde bir bilgi kaynağı eşitlemesi. Bunlar Frappe'nin kendi işleridir. Bu uygulamanın tek zamanlanmış işi her sabah saat 09.00'da çalışan otomatik kurallardır.
6. Sağlayıcı ekranındaki anahtarlar (`Flow Provider`) ve model kayıtlarındaki anahtarlar (`Flow Model`) bu uygulamada da kullanılır. Ek bir iş gerekmez.
7. Bu uygulamanın üç aracı göçten sonra “Flow Tool” listesinde görünür: `sales_partner_core/crm_ara`, `sales_partner_core/hakedis_sor`, `sales_partner_core/crm_not_ekle`. Araçları kullanmak için bir “Flow Agent” kaydına ekleyin.
8. Yazan aracı (`crm_not_ekle`) kullanan asistan oturumu "Ask" kipinde açılmalıdır. Öteki kiplerde araç yazmaz.

Flow süreci çalışmasa da bu uygulamanın kendi uçları çalışır: asistan, belge çözümlemesi ve ayar ekranı Flow sürecini kullanmaz.
Bu bölümdeki adımlar gerçek bir Frappe 16 sitesinde ya da Press üzerinde denenmedi. Kaynak: Frappe v16.68.0 kodu.

### Frappe 15 sitesinde

- Flow yoktur. Anahtarların tek yeri “SP YZ Anahtar” kaydıdır.
- Asistan, belge çözümlemesi, anahtar havuzu, otomatik geçiş ve raporlar çalışır.
- Frappe'nin asistanına araç verme ve Frappe'nin metin çıkarıcısı yoktur. Uygulama kendi okuyucusunu kullanır.

### Büyük belge işi için

- İş arka plan kuyruğunun `long` sırasında çalışır. Bu sıranın bir işçisi olmalıdır.
- İşin süre sınırı 6 saattir. Süre dolarsa iş durur ve kullanıcı işi sürdürür. Biten parçalar saklıdır.
- Sunucunun geçici klasöründe boş yer olmalıdır: docx ve xlsx dosyalarının metni oraya yazılır.

### Bilmeniz gerekenler

- Anahtar şifreli saklanır. Ekran anahtarı bir daha göstermez.
- Anahtarı site ayarına (`site_config.json`) yazmayın. Anahtarın yeri “SP YZ Anahtar” kaydıdır.
- Sunucu sağlayıcının adresine çıkabilmelidir. Güvenlik duvarında 443 numaralı çıkış portu açık olmalıdır.
- Site Frappe 16 ise Frappe'nin kendi ekranında girilen anahtar da kullanılır. Ek bir iş gerekmez.
- Kullanım kaydı kullanıcının e-postasını taşır. Kaydı yalnız sistem yöneticisi okur.


### Üçüncü turun kurulum notları

- Bu sürüm `SP YZ Belge Isi` kayıt türüne iki alan ekler: `tekil_anahtar` ve `okunan_sayfa`.
  Sürümü aldıktan sonra `bench migrate` çalıştırın. Göç `tekil_anahtar` alanına tekil dizin kurar.
- Yeni kayıt türü yoktur ve veri taşıyan bir yama yoktur. Eski iş kayıtlarında `tekil_anahtar` boş kalır.
- Yapay zekâ özellikleri cevabı 10 dakika Redis'te saklar. Bunun için sitenin bugünkü Redis önbelleği kullanılır. Ek ayar gerekmez.
- 20 MB üstündeki belgenin planı arka plan işinde hazırlanır. İş `long` kuyruğuna girer. Kuyruk işçisi çalışıyor olmalıdır.
- Zamanlanmış iş eklenmedi.

## 6b. Sohbet bağlantısı

Panelin içindeki sohbet, kullanıcıyı parola sormadan içeri alır.
Bunun için sistem yöneticisi “SP Sohbet Ayarlari” kaydını doldurur.

| Alan | Ne yazılır? |
|---|---|
| Sohbet sitesinin adresi | Örneğin `https://chat.ornek.com`. Adres `https` ile başlar. |
| Sohbet sitesinin iç adresi | İsteğe bağlıdır. Canlı sitede boş bırakın. |
| Bu sitenin sohbetteki kaynak adı | Sohbet sitesinde bu site için açılan kaynağın adı. |
| Panelin adresleri | Kullanıcının tarayıcıda gördüğü adres. Birden çok adres varsa her satıra bir adres yazın. |
| İmza anahtarı | Sohbet sitesindeki kaynakla aynı anahtar. |

- İç adres dışındaki alanlardan biri boşsa panel sohbeti göstermez. Sistem yöneticisi sohbet sayfasında sohbetin henüz kurulmadığını okur.
- `Administrator` hesabı sohbete giremez. Sohbeti kendi hesabınızla deneyin.
- İmza anahtarı şifreli saklanır. Ekran anahtarı bir daha göstermez.
- Backend sohbet sitesinin adresine çıkabilmelidir.
- Bir kişi 10 dakikada en çok 60 kez giriş kodu ister.
- Kişileri, grupları, kanalları ve panele giriş iznini sohbet sitesinde yönetin. Bu sitede kişi listesi yoktur.
- Kişinin izni kalkınca paneldeki sohbet birkaç saniyede kapanır. İzin geri gelince sohbet yaklaşık 1 dakikada açılır.
- Sürümü aldıktan sonra `bench migrate` çalıştırın. Göç yeni ayar kaydını kurar.

### Destek taleplerinin sohbete bildirilmesi

Aynı ayar kaydı doluysa destek taleplerinin olayları da sohbete gider. Ek ayar gerekmez.

Şu olaylar bildirilir:

- Yeni talep açılır.
- Müşteri mesaj yazar.
- Temsilci müşteriye yanıt yazar.
- Talep bir kişiye atanır.
- Talebin durumu değişir.

Ekibin iç notları sohbete gitmez.
Müşterinin e-posta adresi de gitmez. Metindeki ve konudaki adresin yerine “[e-posta adresi]” yazılır.

Sitede birden çok proje varsa talebin projesi kesin olmalıdır.
Projeyi talebin kendisi, bağlı kaydı, sorumlusu ya da müşterinin adresi gösterir.
Hiçbiri projeyi göstermiyorsa bildirim gitmez. Böylece bir projenin talebi öteki projenin kanalına düşmez.
Talep bir kişiye atanınca sonraki olaylar o kişinin projesine gider.

Bildirimin düşeceği kanalı sohbet sitesindeki kaynak kaydı belirler.
Bildirimdeki bağlantı `sp_on_yuz_adresi` ayarıyla kurulur. Örnek değer: `https://crm.ornek.com`.
Panel alt adresteyse o yolu da yazın. Örnek değer: `https://ornek.com/panel`.
Bu adres, sohbet sitesindeki kaynağın adresiyle başlamalıdır.

Sohbet sitesi kapalıysa bildirim kaybolmaz. Bildirim “SP Sohbet Olayi” listesinde bekler.
Sonraki olay, bir kişinin sohbete girişi ya da ayar kaydı bekleyenleri yeniden gönderir.

Bir bildirim durduysa şu adımları izleyin:

1. “SP Sohbet Olayi” listesini açın.
2. Bildirimin “Son hata” alanını okuyun ve nedeni düzeltin.
3. Bildirimin durumunu “Bekliyor” yapın.
4. Kaydı kaydedin. Bildirim yeniden gönderilir.

Duran bildirim 30 gün sonra silinir. Talep silinirse bildirimleri de silinir.
- Zamanlanmış iş eklenmedi.

### Sohbette “/” ile ürün arama

Ekip üyesi sohbette `/ürün` yazar ve bu sitedeki ürünü mesaja bağlantı olarak ekler.
Aynı ayar kaydı doluysa bu sitede ek bir işlem gerekmez.

Aramada iki tür ürün çıkar:

| Tür | Hangi ürün çıkar? | Bağlantı nereye gider? |
|---|---|---|
| Vitrin ürünü (`Listing`) | Vitrinde yayında olan ilan. Askıdaki mağazanın ilanı çıkmaz. | Vitrindeki ürün sayfasına |
| Stok ürünü (`Item`) | Satışa açık ve etkin ürün | Bu sitedeki ürün kaydına. Bu sayfa giriş ister. |

- Sitede bu tablolardan biri yoksa o tür çıkmaz. İkisi de yoksa arama boş döner.
- Arama maliyeti, tedarikçiyi ve satıcıyı göstermez.
- Vitrin adresini tradehub_core verir. Başka adres kullanacaksanız sitenin `sp_vitrin_adresi` ayarını yazın.
- `sp_vitrin_adresi` tek adres olabilir. Örnek değer: `https://www.ornek.com`.
- Projelerin vitrini ayrıysa her proje için bir adres yazın. Örnek değer: `{"a-projesi": "https://a.ornek.com"}`.
- Vitrin adresi bilinmiyorsa vitrin ürünleri çıkmaz.

Sitede birden çok proje varsa stok ürünleri ilk kurulumda çıkmaz.
Sitenin `sp_stok_kapsami` ayarında her projeyi bir şirkete ya da depolara bağlayın. Örnek değer:

```json
{"a-projesi": {"sirket": "A Ticaret", "fiyat_listesi": "A Satış"}, "b-projesi": {"depolar": ["B Depo - B"]}}
```

- Kanal yalnız kendi projesinin ürününü ve stokunu gösterir.
- Projenin ayarı yoksa ya da yanlışsa o projede stok ürünü çıkmaz.
- `fiyat_listesi` yazmazsanız sistem sitenin genel satış listesini okur.
- Tek projeli sitede bu ayar gerekmez.

Aramayı sohbet sitesinde de açmanız gerekir. Bunun için şu adımları izleyin:

1. Sohbet sitesinde bu sitenin “Cronbi Chat Source” kaydını açın.
2. “Ürün araması açık” kutusunu işaretleyin.
3. “Ürün bağlantısı adresleri” alanına vitrinin adresini yazın.
4. Panel ile bu Frappe sitesi ayrı adreslerdeyse “Ürün sitesinin adresi” alanını doldurun. Alana bu sitenin adresini yazın.
5. Kaydı kaydedin.

## 6c. Telefon takvimi

Her kullanıcı CRM görevlerini kendi telefonunun takviminde görür.
Kullanıcı “Hesap bağlantıları” ekranında “Telefon takvimini açın” düğmesine basar.
Yöneticinin bu bölüm için ayar yapması gerekmez.

- Takvim iPhone Takvimi, Google Takvim ve Outlook ile çalışır.
- Bilgi tek yönde gider. Telefonda yapılan değişiklik CRM'e yazılmaz.
- Site internetten `https` ile açılmalıdır. Telefon bu bilgisayardaki deneme sitesine ulaşamaz.
- Takvim adresi site ayarındaki `host_name` değerinden kurulur. Bu değer sitenin gerçek adresi olmalıdır.
- Adres gizlidir. Kullanıcı isterse yeni adres alır. Eski adres hemen çalışmaz olur.
- Zamanlanmış iş yoktur. Takvim uygulaması adresi kendisi yeniden okur.

İki yönlü takvim başka bir bağlantıdır. Bunun için Google ya da Microsoft uygulaması gerekir.
Yönetici bu uygulamayı önce Google ya da Microsoft hesabında açar.
Sonra onu “SP Eposta Ayarlari” kaydında seçer ve kaydı kaydeder.
Backend dönüş adresini `Connected App` kaydının “Redirect URI” alanına yazar.
Yönetici bu adresi Google ya da Microsoft hesabına ekler.

- Google'daki değişiklik birkaç dakika içinde CRM'e gelir. Bunun için sitenin zamanlayıcısı açık olmalıdır.
- Microsoft'taki değişiklik hemen CRM'e gelir. Bunun için site internetten `https` ile açılmalıdır.
- Kişi iPhone, Mac, Android ya da Windows takvimine aynı Google ya da Microsoft hesabını ekler. O zaman bu takvimler de iki yönlü çalışır.

### Kişi eşitlemesi

Kullanıcı CRM kişilerini Google ya da Microsoft rehberiyle eşitler. Yönetici bağlantıyı önce kurar.
Kişi bağlantısı takvim bağlantısının ayarını kullanır. Gizli anahtarı yeniden yazmanız gerekmez.

1. Önce aynı sağlayıcının takvim bağlantısını kurun.
2. Google ya da Microsoft'taki uygulamaya aşağıdaki kişi iznini ekleyin.
3. CRM'i sistem yöneticisi hesabıyla açın. “Ayarlar” bölümünde “Hesap bağlantıları” ekranına gidin.
4. “Google Kişiler” ya da “Microsoft Kişiler” satırındaki “Kurun” düğmesine basın.
5. Aynı satırda dönüş adresini açın. “Adresi kopyalayın” düğmesine basın.
6. Adresi Google ya da Microsoft uygulamanızın dönüş adreslerine ekleyin.

Takvimin gizli anahtarı yenilenirse kişi kaydını da yenileyin. Yeni anahtarı `Connected App` kaydına yazın.
Kaydın adı `crm-google-kisiler-<proje>` ya da `crm-microsoft-kisiler-<proje>` biçimindedir.

| Sağlayıcı | “Kurun” düğmesinin yazdığı izinler | Ek ayar |
|---|---|---|
| Google | `openid`, `https://www.googleapis.com/auth/userinfo.email`, `https://www.googleapis.com/auth/contacts` | Google Cloud'da “People API” açık olmalıdır. |
| Microsoft | `offline_access`, `User.Read`, `Contacts.ReadWrite` | İzinler “Delegated” türünde olmalıdır. |

- Google kişi iznini hassas sayar. Uygulama doğrulanana kadar yalnız test kullanıcıları bağlanır.
- Zamanlanmış iş kurulmaz.

## 6d. ERPNext randevu kaydı

Demo ve kurulum randevusu ERPNext'in `Appointment` tablosuna da yazılır. Bunun için sitede ERPNext gerekir.

ERPNext yoksa CRM aynı çalışır. O zaman randevu yalnız CRM görevinde durur.

### ERPNext'i var olan siteye ekleme

Kurulumdan önce şirketin adını, ülkesini ve para birimini hazırlayın. ERPNext bu bilgileri sihirbazda ister.

Sitede şirket kaydı yoksa Frappe siteyi “kurulumu bitmemiş” sayar. O zaman masaüstünü açan herkes sihirbaza gider. Sihirbaz bitince masaüstü eski hâline döner.

1. Press panelinde sitenin yedeğini alın.
2. Bench grubuna `erpnext` uygulamasını ekleyin. Frappe 16 sitesinde `version-16` dalını seçin. Frappe 15 sitesinde `version-15` dalını seçin.
3. Bench'i yayınlayın: “Deploy”.
4. Sitenin “Apps” sekmesinde “Install App” düğmesine basın ve ERPNext'i seçin.
5. Masaüstünü `Administrator` hesabıyla açın. ERPNext'in kurulum sihirbazını şirket bilgisiyle bitirin.
6. Siteye “Migrate” işlemini uygulayın. Bu işlem açık randevuları ERPNext'e yazar.

### Sonucu denetleme

1. CRM'de bir adaya demo ya da kurulum randevusu verin.
2. Masaüstünde “Appointment” listesini açın. Yeni randevu listede görünür.
3. Randevunun saatini masaüstünde değiştirin. CRM'deki görevin saati de değişir.

### Bilmeniz gerekenler

- ERPNext bu uygulamadan sonra da kurulabilir. Kurulum sırası bu bağı bozmaz.
- ERPNext siteye çok sayıda tablo ve menü ekler. CRM kullanıcısının ekranı değişmez.
- ERPNext'i kaldırmak onun kayıtlarını siler. Kaldırmadan önce yedek alın.

## 6e. Otomatik kurallar

CRM her sabah saat 09.00'da kuralları uygular ve ekibe haber verir. Bunun için üç şey gerekir:

1. `bench migrate` komutunu çalıştırın. Göç iki tabloyu, üç dizini ve sabah işini kurar.
2. Sitenin zamanlayıcısını açın. Denetim: `bench --site <site> scheduler status`.
3. `long` kuyruğunun işçisi çalışsın. Sabah işi bu kuyrukta ilerler.

- Sitenin saat dilimi İstanbul değilse göç işin saatini kendisi çevirir.
- Kurallar göç günü başlar. Eski kayıtlar için toplu bildirim gitmez.
- Göçten önce günü geçmiş görevi sabah işi hatırlatmaz. Kullanıcı bildirimlerini açınca o görevi görür.
- İşletme sahibi ve operasyon ekibi kuralları “Otomatik kurallar” sayfasından değiştirir.
- Aynı sayfa son çalışmanın gününü ve saatini yazar. Ertesi sabah buradan denetleyin.

Kuralların ayrıntısı `docs/SUNUCU.md` dosyasının “Otomatik kurallar” bölümündedir.

## 6f. Paket seçenekli teklif

Bu sürüm teklif tablolarına yeni alanlar ekler. Alanları `bench migrate` kurar. Migrate çalışmadan teklif ekranı hata verir.

| Tablo | Yeni alanlar |
| --- | --- |
| `SP CRM Teklif` | `sunum`, `secilen_paket`, `kapak_yazisi`, `kosullar`, `kabul_tarihi`, `kabul_belgesi` |
| `SP CRM Teklif Kalemi` | `kapsam` |
| `SP CRM Teklif Baglantisi` | `teklif_izi` |

Eski teklifler tek toplamlı kalır. Eski web bağlantıları çalışmayı sürdürür.

### Migrate çalıştı mı

Press bazen “Update Site Pull” işini seçer. Bu iş yeni kodu alır, ama migrate çalıştırmaz. Bu yüzden her siteyi ayrı denetleyin.

Aşağıdaki adımları Segika, İstoç ve Thoptan sitelerinde sırayla yapın.

1. Yayından önce sitenin yedeğini alın.
2. Press'te sitenin “Jobs” sayfasını açın. Son güncelleme işine bakın.
3. İşin adı “Update Site Pull” ise migrate işini Press'ten elle başlatın.
4. Sitenin konsolunda aşağıdaki komutu çalıştırın.
5. Komut boş liste yazarsa site hazırdır.
6. Komut alan adı yazarsa migrate işini yeniden başlatın. Sonra dördüncü adıma dönün.

```python
beklenen = {
    "SP CRM Teklif": ["sunum", "secilen_paket", "kapak_yazisi", "kosullar", "kabul_tarihi", "kabul_belgesi"],
    "SP CRM Teklif Kalemi": ["kapsam"],
    "SP CRM Teklif Baglantisi": ["teklif_izi"],
}
[f"{tablo}: {alan}" for tablo, alanlar in beklenen.items() for alan in alanlar if not frappe.db.has_column(tablo, alan)]
```

Site hazır olunca CRM'de eski bir teklifi açın. Teklifin toplamı yayından önceki toplamla aynı olmalıdır.

## 7. Tarayıcıdan doğrulama

Aşağıdaki adresleri tarayıcının adres çubuğuna yazın. `<site>` yerine sitenin adresini yazın.

| Adres | Giriş | Beklenen yanıt |
|---|---|---|
| `<site>/api/method/sales_partner_core.rest.yonlendir?yol=oturum` | Yok | 401 ve `{"kod": "oturum-yok", ...}` |
| Aynı adres | `Administrator` | 200. Gövdede `aktif_rol` ve `proje` vardır. |
| `<site>/api/method/sales_partner_core.rest.yonlendir?yol=crm/adaylar` | `Administrator` | 200 ve aday listesi |
| `<site>/api/method/sales_partner_core.crm.ilk_kurulum.kurulum_durumu` | `Administrator` | 200. Projeler, kodsuz kayıt sayıları ve uyarılar. |
| `<site>/api/method/sales_partner_core.rest.yonlendir?yol=teklif-baglantisi/deneme` | Yok | 404 ve `{"kod": "baglanti-gecersiz", ...}` |
| `<site>/api/method/sales_partner_core.rest.yonlendir?yol=randevu/deneme` | Yok | 404 ve “Bağlantı çalışmıyor” sayfası |

Uygulama siteye kurulu değilse ilk adres 417 yanıtını verir.
Gövdede şu cümle geçer: `App sales_partner_core is not installed`.

`kurulum_durumu` yanıtında şunlara bakın:

- `projeler` listesinde projenizin kodu olmalı.
- `varsayilan_proje` dolu olmalı.
- `kodsuz_kayitlar` içindeki bütün sayılar 0 olmalı.
- `uyarilar` listesi boş olmalı. Doluysa her cümle bir eksiği söyler.

### Denetim betiği

Betik herhangi bir bilgisayardan çalışır. Node 24 ister, ek paket istemez ve siteye kayıt yazmaz.

```sh
node deploy/yayin-dogrula.mjs https://site-adresi
node deploy/yayin-dogrula.mjs https://site-adresi --kullanici kisi@ornek.com
```

- İlk komut giriş yapmadan denetler: uygulama kurulu mu, açık teklif bağlantısı, HTTPS ve dosya klasörü.
- İkinci komut parolayı terminalden sorar. Parola komut satırından ve dosyadan okunmaz.
- İkinci komut beş ürün ucunu okur ve oturumu kapatır.
- Her satır `GEÇTİ`, `KALDI`, `BİLGİ` ya da `ATLANDI` ile başlar. Bir denetim kalırsa betik 1 koduyla biter.

Betik yalnız yerel sitelerde denendi. Canlı sitede çalıştırılmadı.

### Kısa adres: `/api/v1`

Frontend uçları kısa adresle çağırır. Örnek: `/api/v1/crm/adaylar`.
Yerel kurulumda bu adresi nginx uzun adrese çevirir. Kural `deploy/local/nginx/frappe.conf.template` dosyasındadır.

- Press'in kendi nginx ayarında bu kural yoktur. Kısa adres Press'te kendiliğinden çalışmaz.
- Frontend'in önündeki sunucu aynı kuralı taşımalı ya da frontend uzun adresi kullanmalı.
- Denetim betiği bu durumu `BİLGİ` satırıyla söyler.
- Ekip panelindeki CRM modülü uzun adresi kendisi kullanır. Panelde bu kural gerekmez.
- Tek başına çalışan frontend için `feat/frappe-v16` dalındaki `/panel` derlemesi gerekir. O derleme adresi tarayıcıda çevirir. Dal henüz `main` dalına girmedi.

## 8. Kurulum var olan sitede neyi değiştirir

### Eklenen alanlar

Uygulama Frappe CRM'in tablolarına `sp_` ile başlayan alanlar ekler. Yalnız CRM kurulu sitede 13 tabloya 32 alan eklenir.

| Tablo | Eklenen alanlar |
|---|---|
| `CRM Lead` | `sp_kod`, `sp_ihtiyac`, `sp_son_temas`, `sp_ozel` |
| `CRM Deal` | `sp_kod`, `sp_ad`, `sp_ihtiyac`, `sp_ozel` |
| `CRM Organization` | `sp_kod`, `sp_sahip`, `sp_sehir`, `sp_ilce`, `sp_is_merkezi`, `sp_ust_kurum`, `sp_ozel` |
| `Contact` | `sp_kod`, `sp_sahip`, `sp_ozel` |
| `CRM Task` | `sp_kod`, `sp_hatirlatma`, `sp_tamamlanma`, `sp_durum_gorevi`, `sp_durum_grubu`, `sp_randevu`, `sp_ms_etkinlik`, `sp_ms_hesabi` |
| `FCRM Note` | `sp_kod` |
| `CRM Deal Status`, `CRM Lead Status`, `CRM Lead Source`, `CRM Lost Reason` | `sp_kod` |
| `CRM Product` | `sp_proje`, `sp_kdv_yuzdesi`, `sp_ozellikler` |
| `Email Account` | `sp_proje` |
| `Event` | `sp_gorev_etkinligi` |
| `Token Cache` | `sp_adres`, `sp_hesap`, `sp_son_esitleme`, `sp_hata`, `sp_haber`, `sp_haber_ozeti`, `sp_haber_bitisi` |

Helpdesk kuruluysa `HD Ticket` tablosuna 7 alan eklenir ve “Paused” durumu açılır.
Hazır yanıt tablosuna da 4 alan eklenir.

### Eski kayıtlar

- Her eski kayıt bir kod alır. Örnek: `ADY-0001`. Panel kayıtları bu kodla bulur.
- Kodlar açılış sırasıyla verilir. Aynı anda açılan kayıtlar ada göre sıralanır.
- Kod bir kez verilir ve değişmez. Göç yeniden çalışınca dolu koda dokunulmaz.
- İş 1.000 kayıtlık partilerle yapılır. Her parti ayrı kesinleşir.
- İş yarıda kesilirse sonraki göç kaldığı yerden sürdürür.
- Kaydın `modified` ve `modified_by` değeri değişmez. E-posta ve bildirim gönderilmez.
- Kurulumdan önce açılmış ve günü geçmiş görevlerde hatırlatma kapanır.
- Bu kapatılmasa kullanıcı ilk girişinde her eski görev için bir hatırlatma alırdı.
- Günü bugün ya da ileride olan eski görev hatırlatılır.

### Gelen e-posta

- Kaydı olmayan kişiden gelen e-posta artık saklanmaz.
- Bu kural bağlı Gmail, Outlook ve şirket posta kutularında geçerlidir.
- E-posta kişinin kendi posta kutusunda kalır. CRM o e-postayı silmez.
- Helpdesk'in destek hesabına gelen e-posta eskisi gibi saklanır.

### Kapanan hesabın posta kutusu

- Kullanıcının hesabı kapanınca kendi şirket posta kutusu da kapanır. CRM kutunun parolasını siler.
- Hesap yeniden açılırsa kullanıcı kutusunu yeniden bağlar.
- Projenin ortak posta kutusu açık kalır.
- Göç, daha önce kapanmış hesapların kalan parolalarını da siler.

### Müşteri desteği ve muhasebe

- Bu iki rol, Frappe'nin genel adreslerinden artık kayıt değiştiremez. Kural tek projeli sitede de geçerlidir.
- Bu iki rol `/crm` ve `/helpdesk` ekranlarını kullanamaz. İşini panelden yapar.
- `/crm` ve `/helpdesk` ekranları açılsa bile isteklerin bir bölümü 403 alır. `/app` ekranında da kaydetme isteği 403 alır.
- Kurulumdan önce bu iki roldeki kişilere paneli kullanacaklarını haber verin.
- Muhasebe fırsata, adaya, kişiye ve destek talebine dosya ekleyemez. Kural bütün sitelerde geçerlidir.

### Kaydın projesi

- Kayıtta proje alanı yoktur. Proje kaydın sorumlusundan bulunur.
- Sorumlunun profili varsa kayıt o profilin projesindedir.
- Sorumlunun profili yoksa ya da sorumlu boşsa kayıt varsayılan projededir.
- Sorumlusu boş kaydı yalnız yönetim ekibi görür. Ortak görmez.

### Tanınmayan değerler

Panelde durum, aşama, kaynak ve kayıp nedeni sabit listelerdir. Frappe CRM'deki öteki değerler şöyle görünür.

| Frappe CRM değeri | Panelde görünen |
|---|---|
| Aday durumu “Nurture” ve türü “Ongoing” ya da “On Hold” olan durumlar | Görüşülüyor |
| Aday durumu “Junk” ve türü “Lost” olan durumlar | Kayıp |
| Fırsat aşaması “Demo/Making” | Görüşme |
| Fırsat aşaması “Ready to Close” | Pazarlık |
| Eşlemesi olmayan ya da boş kaynak | Web formu |
| Eşlemesi olmayan kayıp nedeni | Başka neden |

- Tanınmayan değer listeyi bozmaz ve kaydı gizlemez.
- Eşlemeyi sistem yöneticisi masaüstünde değiştirir. Örneğin `/app/crm-lead-source` listesinde kaydı açar.
- Kayıttaki “Sales Partner kaynak kodu” alanına panel kodunu yazar. Örnek: `fuar`.

### Ölçülen süreler

Deneme sitesinde 5.100 aday, 870 fırsat ve 2.150 kişi vardı.
Ayrıca 1.585 kurum, 1.552 görev ve 1.050 not vardı.

| İş | Süre |
|---|---|
| Uygulamanın siteye kurulması (`install-app`): alanlar, 12.307 kod ve proje | 4,1 saniye |
| Kurulumdan sonraki ilk göç (`bench migrate`) | 1,8 saniye |
| İkinci göç | 2,4 saniye |
| Göç sonrası işin kendisi, yapacak iş yokken | 5 ile 45 milisaniye arası, 0 yazma sorgusu |
| ERPNext, Helpdesk ve tradehub_core kurulu sitede kurulum (2.944 kayıt, 121 talep) | 3,7 saniye |
| Aynı sitede göç | 12,2 ve 12,6 saniye |

Çok uygulamalı sitede göç süresinin neredeyse tamamı öteki uygulamalarındır.

## 9. Geri alma

Uygulamayı siteden kaldırmak için Press panelinde sitenin “Apps” sekmesini kullanın.
Yerel denemede `bench --site <site> uninstall-app sales_partner_core` komutu 1,0 saniye sürdü.

Kaldırma şunları siler:

- `SP` ile başlayan 38 tabloyu ve içindeki bütün veriyi. Örneğin profiller, teklifler ve denetim kaydı.
- 32 özel alan kaydını (`Custom Field`).

Kaldırma şunları silmez:

- Frappe CRM tablolarındaki `sp_` sütunlarını ve değerlerini. Kodlar tabloda kalır.
- Kod sayaçlarını (`Series` satırları).
- Frappe CRM'in kendi kayıtlarını. Frappe CRM ekranları kaldırmadan sonra aynı çalıştı.

Uygulama yeniden kurulursa eski kodlar kullanılır. Denemede `ADY-0001` kodu aynı adayda kaldı.
Profiller ve teklifler geri gelmez. Kaldırmadan önce site yedeği alın.

## 10. Bilinen sınırlar

- Listelerde sayfalama yoktur. Her liste bütün kayıtları tek istekte verir.
- Bir türde en çok 20.000 kayıt okunur. Fazlası varsa en eski kayıtlar panelde görünmez.
- 5.100 adaylı sitede aday listesi 0,3 saniyede geldi. Gövde 2,2 MB idi.
- 20.400 adaylı denemede aday listesi 0,9 saniyede geldi. Gövde 8,7 MB idi.
- Sınır sitenin bütün kayıtlarını sayar, projeyi saymaz.
- Destek ekranları Helpdesk ister.
- USD ve EUR teklif için kur kaydı gerekir.
- Kısa adres `/api/v1` Press'in nginx ayarında yoktur.
- Kartvizit dışındaki eklerde CRM, dosyanın içeriğini uzantısıyla karşılaştırmaz.

## 11. Denenmeyenler

- Gerçek Frappe Press sunucusu. Paneldeki adımların adları ve sırası denenmedi.
- Frappe 16 kurulumu yalnız yerelde denendi. Press üzerinde denenmedi.
- Gerçek e-posta gönderimi. Deneme sitelerinde e-posta kapalıydı.
- Gerçek canlı veri. Deneme verisi Frappe CRM'in kendi kod yollarıyla üretildi.
- tradehub_core'un kendi kayıt açma yolları. Kayıtlar tradehub_core kuruluyken Frappe CRM'in yollarıyla açıldı.
- Masaüstündeki içe aktarma ekranı elle denenmedi. Yalnız tablonun içe aktarmaya açık olduğu denendi.
- Frontend'in deneme sitesiyle birlikte çalışması. Uçlar HTTP ile denendi, ekranlar denenmedi.
- Kaldırma Press panelinden denenmedi. Yalnız `bench uninstall-app` komutu denendi.
