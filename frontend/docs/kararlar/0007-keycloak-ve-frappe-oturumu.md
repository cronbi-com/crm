# 0007. Oturum: Frappe bugün, Keycloak yarın

Bu karar 18 Kasım 2026 Çarşamba günü alındı.

Bu karar kabul edildi.

## Bağlam

Uygulama kullanıcıyı tanımalıdır. Kullanıcının kim olduğunu ve rolünü bilmelidir.

Bugün kimlik bilgisini Frappe tutar. İleride Keycloak ortak kimlik sağlayıcı olur.

Kimlik sağlayıcı, kullanıcının giriş yaptığı ayrı bir sistemdir. Örneğin Keycloak bir kimlik sağlayıcıdır.

TradeHub ve Sales Partner aynı Keycloak alanını kullanabilir. Böylece bir ortak tek girişle iki sisteme girer.

Ekranlar bu değişimden etkilenmemelidir. Bu yüzden oturum bir bağlantı noktası arkasındadır. Bağlantı noktası `src/baglanti/oturum/port.ts` dosyasıdır.

## Karar

1. Bugün Frappe oturum uyarlayıcısı kullanılır.
2. Keycloak uyarlayıcısı hazırdır. Bir ayarla açılır.
3. İki uyarlayıcıda da asıl oturum Frappe oturumudur.
4. Keycloak belirteçleri tarayıcıya gelmez.

Belirteç, kimliği kanıtlayan imzalı bir metindir. Örneğin erişim belirteci ve kimlik belirteci.

## Frappe oturumu nasıl çalışır?

Ön yüz ve API aynı alan adındadır. Bu yüzden Frappe oturum çerezi güvenle çalışır. Çerezin adı `sid`'dir.

Ön yüz çereze dokunmaz. Her istek çerezi kendiliğinden taşır.

### Giriş

1. Kullanıcı e-posta ve parolasını yazar.
2. Ön yüz bilgileri `POST /api/method/login` ucuna gönderir. Gövde `{ usr, pwd }` biçimindedir.
3. Frappe bilgileri doğrular. Doğruysa `sid` çerezini yazar.
4. Ön yüz `GET /api/v1/oturum` ucunu okur.
5. Bu uç kullanıcıyı, rolleri, projeyi ve CSRF belirtecini döndürür.

`/api/method/login` Frappe'nin kendi ucudur. Bu yüzden bizim API sözleşmemizde yoktur.

### Frappe hata kodları

Frappe hata gövdesini kendi biçiminde yazar. Ön yüz yalnız durum koduna bakar.

| Durum kodu | Anlamı | Ekrandaki metin |
|---|---|---|
| 401 | E-posta ya da parola yanlış. | "E-posta ya da parola yanlış. İkisini kontrol edin." |
| 403 | Hesap kapalı. | Aynı metin. Hesabın varlığı söylenmez. |
| 417 | Bilgi eksik. | Aynı metin. |
| 429 | Çok sayıda deneme yapıldı. | "Çok sayıda deneme yaptınız. Biraz bekleyin." |
| 500 ve üstü | Sunucuda sorun var. | "Sistemde bir sorun var. Birkaç dakika bekleyin." |

Sunucunun İngilizce iletisi ekranda gösterilmez.

### CSRF belirteci

CSRF, başka bir sitenin kullanıcı adına istek göndermesidir. Frappe buna karşı bir belirteç ister.

Düzen TradeHub yönetim panelindeki gibidir:

1. `GET /api/v1/oturum` yanıtında `csrf_belirteci` alanı gelir.
2. Uyarlayıcı belirteci yalnız bellekte tutar.
3. Belirteç tarayıcı deposuna yazılmaz.
4. Veri değiştiren her istek belirteci `X-Frappe-CSRF-Token` başlığıyla gönderir.
5. Sayfayı Frappe sunduysa `window.csrf_token` yedek olarak okunur.

Sayfa yenilenince bellek boşalır. Uyarlayıcı oturumu yeniden okur. Belirteç yeniden gelir.

### Çıkış

1. Ön yüz `POST /api/method/logout` ucuna istek gönderir. İstekte CSRF belirteci vardır.
2. Frappe oturumu kapatır.
3. Uyarlayıcı bellekteki belirteci siler.
4. Ön yüz önbellekteki kişisel veriyi siler.

### Oturum kapanınca dönüş

1. Uyarlayıcı `GET /api/v1/oturum` ucundan 401 alır.
2. Kullanıcının açık olduğu sayfayı sekmenin oturum deposuna yazar. Örneğin `/hakedis/2026-11`.
3. Kabuk kullanıcıyı giriş sayfasına gönderir.
4. Kullanıcı giriş yapar.
5. Giriş sayfası saklanan sayfayı açar.

Giriş sayfası `?donus=/hakedis/2026-11` adresini de kabul eder.

Dönüş adresi yalnız aynı sitedeki bir yol olabilir. Başka siteye giden adres yok sayılır. Böylece giriş sayfası kullanıcıyı sahte bir siteye göndermez.

## Keycloak nasıl bağlanır?

Akış OIDC Authorization Code + PKCE akışıdır.

OIDC, kimlik sağlayıcıyla giriş için ortak bir kuraldır.

PKCE, yetki kodu çalınırsa işe yaramasın diye eklenen bir korumadır.

### Ayar

Keycloak uyarlayıcısını üç ortam değişkeni açar:

| Değişken | Örnek değer | Anlamı |
|---|---|---|
| `VITE_OTURUM_UYARLAYICI` | `keycloak` | Uyarlayıcıyı seçer. Yoksa Frappe kullanılır. |
| `VITE_KEYCLOAK_ADRESI` | `https://kimlik.ornek.test/realms/sales-partner` | Keycloak alanının adresi. |
| `VITE_KEYCLOAK_ISTEMCI` | `sales-partner-web` | Keycloak'taki açık istemcinin adı. |

Adres ya da istemci eksikse uyarlayıcı "hazır değil" hatası verir. Giriş ekranı bunu yalın Türkçeyle söyler.

### Akışın adımları

1. Kullanıcı giriş sayfasında "Giriş yapın" düğmesine basar.
2. Uyarlayıcı üç rastgele değer üretir: PKCE doğrulayıcısı, `state` ve `nonce`.
3. Uyarlayıcı bu değerleri sekmenin oturum deposuna yazar.
4. Tarayıcı Keycloak giriş sayfasına gider. Adreste doğrulayıcının SHA-256 özeti vardır. Doğrulayıcının kendisi yoktur.
5. Kullanıcı Keycloak sayfasında e-posta ve parolasını yazar.
6. Keycloak tarayıcıyı `/giris?code=...&state=...` adresine geri gönderir.
7. Uyarlayıcı `state` değerini denetler. Değer tutmazsa giriş durur.
8. Uyarlayıcı kodu adres çubuğundan siler. Sayfa yenilenirse aynı kod ikinci kez gitmez.
9. Uyarlayıcı kodu ve doğrulayıcıyı `POST /api/v1/oturum/keycloak` ucuna gönderir.
10. Sunucu kodu Keycloak ile takas eder. Bu takasta doğrulayıcıyı da gönderir.
11. Sunucu kimlik belirtecini doğrular.
12. Sunucu Frappe oturumunu açar ve oturum bilgisini döndürür.
13. Giriş sayfası kullanıcıyı başladığı sayfaya geri götürür.

Sonraki her istek yine Frappe oturum çereziyle gider.

### Frappe Keycloak'a nasıl güvenir?

Bu iş sunucuda yapılır. Ön yüz bu kararı vermez.

Sunucu kimlik belirtecinde şunları denetler:

1. İmza Keycloak'ın yayınladığı anahtarla doğrulanır. Anahtarlar Keycloak'ın JWKS adresinden okunur.
2. `iss` değeri Keycloak alanının adresidir.
3. `aud` değeri Sales Partner istemcisidir.
4. `exp` değeri geçmemiştir.
5. `nonce` değeri ön yüzün gönderdiği değerle aynıdır.

Denetimler geçerse sunucu kullanıcıyı Frappe'de bulur. Bulma kuralları şunlardır:

1. Keycloak'taki kullanıcı kimliğinin adı `sub`'dır. Sunucu önce bu kimliğe bağlı Frappe kullanıcısını arar.
2. Bağlı kullanıcı yoksa sunucu `email` alanıyla arar. Bu arama yalnız `email_verified` doğruysa yapılır.
3. Sunucu bulduğu kullanıcıya `sub` değerini bir kez yazar. Sonraki girişlerde yalnız `sub` kullanılır.
4. Kullanıcıda başka bir `sub` kayıtlıysa sunucu girişi reddeder.
5. Keycloak'ta başka kimlik sağlayıcılar varsa "Trust email" ayarı kapalı kalır.

Bu kurallar başkasının e-postasını yazan kişinin o hesaba girmesini önler.

Kullanıcı Frappe'de yoksa sunucu 403 döner. Hesap kendiliğinden açılmaz. Ortağı Murat Bey ya da ekibi ekler. Ön yüz bu durumda "Bu hesap sistemde kayıtlı değil. Yöneticinize yazın." yazar.

### Kod takası ucunun korunması

`POST /api/v1/oturum/keycloak` ucu oturum açar. Bu yüzden sunucu şunları da denetler:

1. İstek gövdesi yalnız JSON olabilir.
2. `Origin` başlığı uygulamanın kendi alan adı olmalıdır. `Sec-Fetch-Site` değeri `same-origin` olmalıdır.
3. Sunucu girişin başında kısa ömürlü bir çerez yazabilir. Çerez `HttpOnly` olur. Çerezde `state` ve `nonce` değerlerinin özeti durur. Takas ucu bu özeti karşılaştırır.

Üçüncü madde bir sonraki sunucu sürümü için önerilir. Böylece başka bir site kullanıcıyı saldırganın hesabına sokamaz.

Sonra sunucu Frappe'nin oturum açma işlevini çağırır. Bu işlev `login_manager.login_as` işlevidir. Frappe `sid` çerezini yazar.

Roller Keycloak'tan gelmez. Roller Frappe'de durur. Böylece yetki tek yerde yönetilir.

### Neden Frappe'nin hazır sosyal girişi değil?

Frappe'nin hazır bir sosyal giriş özelliği vardır. Bu özellik de Keycloak ile çalışabilir.

Ancak bu özellik dönüşte Frappe'nin kendi sayfasını açar. Bizim uygulamamız ayrı bir web uygulamasıdır. Dönüşün bizim giriş sayfamıza gelmesi gerekir.

Ayrıca PKCE ile istek tarayıcıda başlar. Kod çalınsa bile doğrulayıcı olmadan işe yaramaz.

### Çıkış

1. Uyarlayıcı Frappe oturumunu kapatır.
2. Tarayıcı Keycloak çıkış adresine gider. Adreste `client_id` ve `post_logout_redirect_uri` vardır.
3. Keycloak "Çıkış yapmak istiyor musunuz?" diye sorar. Çünkü adreste kimlik belirteci yoktur. Kimlik belirteci tarayıcıya hiç gelmez.
4. Kullanıcı onaylar. Keycloak kendi oturumunu kapatır.
5. Keycloak tarayıcıyı giriş sayfasına geri gönderir.

Bu soru istenmezse sunucu çıkış adresini kendisi üretebilir. Sunucu adrese `id_token_hint` ekler. Bu iş sonraki sunucu sürümüne bırakıldı.

### Testler

Keycloak testleri gerçek bir sunucuya gitmez. Testler örnek bir kimlik sağlayıcı kullanır. Örnek sağlayıcı `src/baglanti/api/mock/oturum.ts` dosyasındadır.

Örnek sağlayıcı şunları yapar:

1. Yetki adresini denetler. Örneğin S256 yöntemini ister.
2. Tek kullanımlık bir kod üretir.
3. Kod takasında doğrulayıcının özetini kendisi hesaplar.
4. Özet tutmazsa girişi reddeder.

Testler `src/baglanti/oturum/uyarlayicilar/keycloak.test.ts` dosyasındadır.

## Sonuçlar

- Keycloak'a geçişte ekranlar değişmez. Yalnız ortam değişkenleri değişir.
- Sunucuda `POST /api/v1/oturum/keycloak` ucu yazılmalıdır. Bu uç bugün yalnız örnek API'de vardır.
- Keycloak'ta açık bir istemci tanımlanmalıdır. İstemcide PKCE zorunlu olmalıdır. Dönüş adresi `https://<alan adı>/giris` olmalıdır.
- API anahtarları ve MCP istemcileri bu akışı kullanmaz. Onlar ayrı istemci kimliği kullanır.
- Sistemler arası çağrılar kullanıcı oturumu kullanmaz.
