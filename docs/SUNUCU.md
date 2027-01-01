# Sales Partner Core

Bu depo bir Frappe uygulamasıdır. Uygulamanın adı `sales_partner_core` olur.

Uygulama asistanın kayıtlarını sunucuda saklar. Bu kayıtlar şunlardır:

- asistan çalışmaları,
- olay günlüğü,
- araç çağrıları,
- sürümlü taslaklar,
- kararlar,
- denetim kaydı.

Uygulama CRM uçlarını da sunar. CRM kayıtları resmî Frappe CRM uygulamasının tablolarında durur. Ayrıntı "CRM" bölümündedir.

Bu uygulama 2. aşamanın sunucu tarafıdır. Plan, bu depodaki `frontend/docs/ai-first/PLAN.md` dosyasındadır.

Cevapları sunucudaki kurallar verir. Cevaplar örnek veriye dayanır. Bu yüzden her yanıt `X-Ornek-Veri: 1` başlığını taşır.

Yapay zekâ modeli isteğe bağlıdır. Sistem yöneticisi bir sağlayıcı anahtarı eklerse asistan cevabının metnini model yazar. Anahtar yoksa uygulama eskisi gibi çalışır. Ayrıntı "Yapay zekâ" bölümündedir.

## Kurulum

Canlı siteye Frappe Press ile kurulum ayrı belgededir: [docs/KURULUM-PRESS.md](docs/KURULUM-PRESS.md).
Bu bölüm yerel kurulumu anlatır.

Kurulum Colima ile çalışır. Docker Desktop gerekmez.

Kurulum bu bilgisayardaki diğer kapsayıcılara dokunmaz. Kurulumun kendi proje adı vardır: `sales-partner-core`.

1. `deploy/local/.env.example` dosyasını `deploy/local/.env` adıyla kopyalayın.
2. `.env` dosyasındaki parolaları yazın. Bu dosya Git'e girmez.
3. `deploy/local` klasöründe `docker compose up -d` komutunu çalıştırın.
4. İlk kurulum yaklaşık 1 dakika sürer.
5. Site `http://127.0.0.1:8510` adresinde açılır.

Kurulumun parçaları şunlardır:

| Parça | Görevi |
|---|---|
| `frontend` | nginx. Yalnız `127.0.0.1:8510` adresinde açılır. |
| `backend` | Frappe v15 uygulama sunucusu. |
| `queue-short` | Örnek verili asistan çalışmalarını yürüten arka plan işçisi. Gerçek sitede `default` kuyruğu gerekir. |
| `websocket` | Frappe'nin anlık bağlantı sunucusu. |
| `db` | MariaDB 10.11. |
| `redis-cache` ve `redis-queue` | Önbellek ve iş kuyruğu. |
| `crm-kur` | Resmî Frappe CRM uygulamasını indirir. Kurulumda bir kez çalışır, sonra durur. |
| `configurator` ve `create-site` | Kurulumda bir kez çalışır, sonra durur. |

Kurulumun ayrıntıları şunlardır:

- Kalıp `frappe/erpnext:v15.124.5` olur. Siteye Frappe, bu uygulama ve Frappe CRM kurulur.
- ERPNext'i `compose.tradehub.yml` dosyası kurar. ERPNext'i elle de kurabilirsiniz: `bench --site <site> install-app erpnext`.
- Frappe CRM sürümü `.env` dosyasındaki `CRM_SURUMU` değeridir. Değer yoksa `v15.1.3` kullanılır.
- Frappe CRM'in kodu `crm-uygulamasi` biriminde durur. Ek Python paketleri `crm-paketleri` birimindedir.
- Frappe CRM'in ön yüz dosyaları derlenmez. Bu yüzden `/crm` adresindeki Frappe CRM ekranı açılmaz.
- Site adı `sales-partner.localhost` olur. Geliştirici kipi açıktır.
- Depo klasörü kapsayıcıya bağlanır. Kod değişince `backend` ve `queue-short` parçalarını yeniden başlatın.
- `backend` yeniden başlayınca ağ adresi değişebilir. Site 502 dönerse `frontend` parçasını da yeniden başlatın.

Örnek kullanıcılar şunlardır. Parolaları `.env` dosyasındaki `SP_ORNEK_PAROLA` değeridir.

| E-posta | Rol |
|---|---|
| `murat@ornek.test` | Sahip |
| `muhasebe@ornek.test` | Muhasebe |
| `operasyon@ornek.test` | Operasyon |
| `destek@ornek.test` | Müşteri desteği |
| `seda.ozdemir.istoc@localhost.test` | Ortak (`istoc-cozum-05`) |

Hepsinin projesi `istoc` olur. Yönetici hesabı `Administrator` olur. Bu hesabın parolası `.env` dosyasındaki `ADMIN_PASSWORD` değeridir.

### Frappe v16 ile deneme

Uygulama Frappe 15 ve 16 ile kurulur. v16 yerelde Frappe 16.56.0, ERPNext 16.55.0 ve Frappe CRM 1.83.0 ile denendi.

1. `deploy/local/.env.example` dosyasını `deploy/local/.env.v16` adıyla kopyalayın.
2. `compose.v16.yml` dosyasının başındaki değerleri bu dosyaya yazın.
3. `deploy/local` klasöründe şu komutu çalıştırın:

```sh
docker compose -p sales-partner-v16 --env-file .env.v16 -f compose.yml -f compose.v16.yml up -d
```

Bu kurulumun proje adı ayrıdır. v15 kurulumunun verisine dokunmaz. Veritabanı MariaDB 11.8 olur.

MariaDB 11.8 aynı satırı değiştiren iki istekten birini 1020 hatasıyla keser.
Uygulama bu kuralı yalnız kendi bağlantısında kapatır. Kod `baglam.py` dosyasındaki `ayni_anda_yazmaya_izin_ver` işlevidir.
Dışarıya istek gönderen yeni bir arka plan işi yazarsanız işin başında bu işlevi çağırın.

## Ön yüzü Frappe sitesinde açma

Ön yüz, uygulamanın kurulu olduğu sitede `/panel` adresinde açılır. Ayrı ön yüz sunucusu ve nginx kuralı gerekmez.

- `bench build --app sales_partner_core` kökteki `package.json` dosyasını okur ve ön yüzü derler. Node 24 ya da üstü gerekir.
- Elle derlemek için `frontend` klasöründe `npm run build:frappe` komutunu çalıştırın.
- Çıktı `sales_partner_core/public/panel` ve `sales_partner_core/www/panel.html` olur. Bu dosyalar Git'e girmez.
- Bu derlemede örnek veri yoktur.

Frappe CRM kurulu bir siteye kurarken sıra şudur:

1. Sitenin yedeğini alın.
2. `bench --site <site> install-app sales_partner_core` komutunu çalıştırın. Var olan adaylar korunur ve panelde görünür.
3. Bir `SP Proje` kaydı açın. Ön yüz yalnız `istoc` ve `segika` kodlarını tanır.
4. Kullanıcılara `SP Kullanici Profili` kaydı açın. Profil yoksa rol Frappe rolünden okunur: `Sales Manager` ve `System Manager` sahip olur, `Sales User` ortak olur. Bugün, Hakediş ve asistan ekranları profil kaydı ister.
5. Bildirimlerdeki bağlantılar için `sp_on_yuz_adresi` ayarını `https://<site>/panel` yapın.

Frappe Helpdesk isteğe bağlıdır. Kurulu değilse destek uçları 409 döner, diğer ekranlar çalışır.

`sales_partner_core.tohum.calistir` komutunu gerçek sitede çalıştırmayın. Bu komut örnek kullanıcı ve örnek kayıt ekler.

## Tablolar

Bütün tablolar "Sales Partner Core" modülündedir.

| Tablo | İçerik | Değişir mi? |
|---|---|---|
| `SP Proje` | Proje kodu ve adı. | Evet |
| `SP Kullanici Profili` | Kullanıcının rolü, projesi ve ortak kodu. | Evet |
| `SP Asistan Calismasi` | Bir çalışma. Durumu ve son sıra numarası. | Evet |
| `SP Asistan Olayi` | Çalışmanın olayları. | Hayır, yalnız eklenir. |
| `SP Arac Cagrisi` | Her araç adımının girdisi, sonucu ve süresi. | Hayır, yalnız eklenir. |
| `SP Taslak` | Taslağın kimliği, hedefi, son sürümü ve durumu. | Evet |
| `SP Taslak Surumu` | Her sürümün tam içeriği. | Hayır, yalnız eklenir. |
| `SP Karar` | Karara verilen cevap ve taslağın sürümü. | Hayır, yalnız eklenir. |
| `SP Denetim Kaydi` | Bütün yazma işleri. Asistan cevabının geri bildirimi de buradadır. | Hayır, yalnız eklenir. |

Yalnız eklenen tablolarda hiçbir rolün yazma ya da silme izni yoktur. Kayıt değiştirilmek istenirse sunucu hata verir. Silme de hata verir.

Yetkiyi sunucu denetler. Çalışmayı yalnız onu başlatan kullanıcı görür. Kullanıcının projesi ve rolü de aynı olmalıdır. Başkasının çalışması için sunucu 404 döner. Taslak için de aynı kural geçerlidir.

## Uç eşlemesi

Ön yüz `/api/v1/...` adreslerini çağırır. nginx bu adresleri tek bir Frappe yöntemine çevirir:

```text
/api/v1/<yol>?<sorgu>  ->  /api/method/sales_partner_core.rest.yonlendir?yol=<yol>&<sorgu>
```

HTTP yöntemi değişmez. Gövde Frappe'nin `{message: ...}` zarfına girmez. Gövde OpenAPI şemasıyla aynıdır. Kural `deploy/local/nginx/frappe.conf.template` dosyasındadır.

`/panel` derlemesi bu çeviriyi tarayıcıda yapar ve nginx kuralı istemez. Ayrıntı "Ön yüzü Frappe sitesinde açma" bölümündedir.

Aynı işler `/api/method/sales_partner_core.api.<ad>` adreslerinden de çağrılabilir.

| OpenAPI yolu | Frappe yöntemi | Durum kodu |
|---|---|---|
| `GET /oturum` | `sales_partner_core.api.oturum` | 200, 401 |
| `POST /oturum/cikis` | yalnız REST yolu | 200, 400, 401 |
| `GET /hesabim` | yalnız REST yolu | 200, 401, 403 |
| `PUT /hesabim` | yalnız REST yolu | 200, 400, 409 |
| `POST /hesabim/parola` | yalnız REST yolu | 200, 400, 409, 429 |
| `POST /hesabim/diger-oturumlar/kapat` | yalnız REST yolu | 204, 401 |
| `GET /asistan/oneriler` | yalnız REST yolu | 200 |
| `POST /asistan/sor` | yalnız REST yolu | 200, 400 |
| `POST /asistan/calismalar` | `sales_partner_core.api.calisma_baslat` | 202, 400 |
| `GET /asistan/calismalar/{kod}/olaylar?sonra=N` | `sales_partner_core.api.calisma_olaylari?kod=` | 200, 404 |
| `POST /asistan/calismalar/{kod}/iptal` | `sales_partner_core.api.calisma_iptal?kod=` | 204, 404 |
| `GET /asistan/isler` | yalnız REST yolu | 200 |
| `POST /asistan/geri-bildirim` | yalnız REST yolu | 202, 400 |
| `GET /asistan/arama?q=` | yalnız REST yolu | 200, 400, 403 |
| `POST /suzgec/cozumle` | yalnız REST yolu | 200, 400, 403 |
| `GET /suzgec/oneriler?ekran=` | yalnız REST yolu | 200, 400, 403 |
| `GET /aciklama/{nesne}/{kimlik}` | yalnız REST yolu | 200, 403, 404 |
| `GET /rapor/{nesne}/{kimlik}` | yalnız REST yolu | 200, 403, 404 |
| `POST /taslaklar` | `sales_partner_core.api.taslak_hazirla` | 201, 400, 403, 404, 409 |
| `GET /taslaklar/{kimlik}` | `sales_partner_core.api.taslak_getir?kimlik=` | 200, 403, 404 |
| `POST /taslaklar/{kimlik}/reddet` | `sales_partner_core.api.taslak_reddet?kimlik=` | 200, 400, 409 |
| `GET /yetkiler?ekran=bugun` | `sales_partner_core.api.yetkiler` | 200, 400 |
| `GET /yonetim/kararlar` | `sales_partner_core.api.kararlar` | 200, 403 |
| `PATCH /yonetim/kararlar` | `sales_partner_core.api.karar_ver` | 200, 400, 403, 404, 409 |
| `GET /bugun` | yalnız REST yolu | 200, 401, 403 |
| `GET /bugun/bolumler/{bolum}` | yalnız REST yolu | 200, 401, 403, 404 |
| `GET /dashboard?donem=` | yalnız REST yolu | 200, 400, 401, 403 |
| `GET /dashboard/gostergeler?donem=` | yalnız REST yolu | 200, 400, 401, 403 |
| `GET /dashboard/grafikler/{grafik}?donem=` | yalnız REST yolu | 200, 400, 401, 403, 404 |
| `GET /dashboard/hakedis?donem=` | yalnız REST yolu | 200, 400, 401, 403, 404 |
| `/crm/...` | yalnız REST yolu. Yol tablosu `sales_partner_core/crm/yollar.py` dosyasındadır. | 200, 201, 202, 204, 400, 401, 403, 404, 409 |
| Hakediş uçları | yalnız REST yolu. Yol tablosu `sales_partner_core/hakedis/yollar.py` dosyasındadır. | 200, 201, 400, 401, 403, 404, 409 |
| `/yapay-zeka/...` | yalnız REST yolu. Yol tablosu `sales_partner_core/yapay_zeka/yollar.py` dosyasındadır. | 200, 201, 204, 400, 401, 403, 404, 409 |
| Mailgun bildirimi | `sales_partner_core.eposta.mailgun_olayi` | 200, 401, 413 |

Giriş ve çıkış Frappe'nin kendi uçlarıdır: `POST /api/method/login` ve `POST /api/method/logout`.

Veri değiştiren isteklerde CSRF belirteci gerekir. Belirteç `GET /api/v1/oturum` yanıtındaki `csrf_belirteci` alanıdır. Ön yüz belirteci `X-Frappe-CSRF-Token` başlığıyla gönderir. Belirteç yoksa Frappe 400 döner. Bu hata gövdesi Frappe'nin kendi biçimindedir.

Ön yüzün Vite sunucusu `/api` isteklerini `http://127.0.0.1:8510` adresine iletir. Sitenin adını nginx sabit gönderir. Bu yüzden `Host` başlığını değiştirmek gerekmez. Oturum çerezi `sid` ön yüzün adresinde kalır.

## Çıkış

Ekran sunucudan ayrı bir alan adındaysa giriş Frappe OAuth ile yapılır. Kişi parolasını sunucunun giriş sayfasında yazar. O sayfa tarayıcıda bir oturum çerezi (`sid`) açar. Çıkış, ekranın belirteçlerini ve bu çerezin oturumunu birlikte kapatır.

1. Ekran `POST /oturum/cikis` isteğini gönderir. Sunucu erişim ve yenileme belirtecini iptal eder. Sonra tek kullanımlık bir bilet döner. Bilet iki dakika geçerlidir.
2. Ekran tarayıcıyı `/api/method/sales_partner_core.cikis.tamamla` adresine götürür. Sunucu bileti harcar ve yalnız bu tarayıcının oturumunu kapatır.
3. Sunucu kişiyi ekranın `/giris` sayfasına döndürür.

Dönüş adresi iki yerde birebir aynı yazılmalıdır:

- `sp_on_yuz_adresi` site ayarı ekranın adresini tutar. Örneğin `https://ekran.ornek.test` yazılır. Sunucu sonuna `/giris` ekler.
- OAuth istemcisinin “Redirect URIs” alanı tam adresi tutar. Örneğin `https://ekran.ornek.test/giris` yazılır.

Biri eksikse sunucu 400 döner ve hiçbir oturumu kapatmaz.

Tarayıcıda başka bir hesap açıksa sunucu o hesabı kendiliğinden kapatmaz. Ekran durumu söyler ve kişiye sorar. Sunucu her hesap için gizli bir işaret döner. İşaret kişinin kim olduğunu söylemez. Ekran işaretleri karşılaştırır. Açık hesap değiştiyse ekran yeniden sorar. Geçerli bileti olmayan istek hiçbir oturumu kapatmaz.

Ekran belirteci yeniledikçe eski yenileme belirteçleri geride kalır. Ekran bunları `eski_yenilemeler` alanında bildirir. Sunucu yalnız aynı kişinin aynı istemcideki belirteçlerini kapatır.

Ekran yeni, sunucu eski olabilir. O zaman ekran yalnız belirteci iptal eder. Kişiye sunucudaki oturumun açık kalabileceğini söyler. Bu yüzden önce sunucuyu, sonra ekranı yayımlayın.

Sunucu testleri `sales_partner_core/test_cikis_http.py` dosyasındadır. Tarayıcı testi `frontend/testler/e2e/gercek-cikis.spec.ts` dosyasındadır. Tarayıcı testi şu ortam değişkenlerini ister: `SP_GERCEK_EKRAN`, `SP_GERCEK_SUNUCU`, `SP_GERCEK_KISI`, `SP_GERCEK_BASKA_KISI`, `SP_GERCEK_PAROLA` ve `SP_GERCEK_ISTEMCI`. Değişken verilmezse test atlanır. `SP_GERCEK_IZINSIZ_KISI` isteğe bağlıdır. İzni olmayan hesabı dener.

## Çalışma nasıl yürür

1. Kullanıcı `POST /asistan/calismalar` ile soruyu gönderir.
2. Sunucu çalışmayı kaydeder. Sunucu `calisma_basladi` ve `durum: kuyrukta` olaylarını yazar.
3. Sunucu işi `frappe.enqueue` ile kuyruğa koyar. Yanıt hemen `202` ile döner.
4. Arka plan işçisi kurallı cevabı hesaplar. İşçi her olayı artan sıra numarasıyla yazar.
5. Ön yüz `GET .../olaylar?sonra=N` ile N'den sonraki olayları okur.
6. Son olay `bitti` olur. Bundan sonra yanıttaki `bitti` alanı `true` olur.

#### Gerçek sitede cevap

Örnek veri yüklü olmayan sitede asistan gerçek kayıtları okur. Cevap iki yoldan gelir:

- Sitede OpenAI anahtarı varsa cevabı yapay zekâ yazar (`asistan/yapay_zeka.py`). Yanıtın `uretim` değeri `yapay_zeka` olur.
- Anahtar yoksa ya da servis cevap vermezse sabit kurallar cevap verir (`asistan/gercek.py`). `uretim` değeri `kural` olur.

İki yol da aynı yedi okuma aracını kullanır (`asistan/araclar.py`). Yazan, gönderen ya da onaylayan araç yoktur. Araç, soruyu soran kullanıcının izniyle çalışır. Modele giden soruda, konuşma geçmişinde ve kayıtlarda telefon ve e-posta kapatılır. Kişi ve kurum adları, tutarlar ve notlar servise gider.

| Site ayarı | Anlamı |
| --- | --- |
| `openai_api_key` | OpenAI anahtarı. Yalnız site ayarında durur. |
| `sp_openai_model` | Model adı. Boşsa `gpt-4.1-mini` kullanılır. |

Gerçek sitede çalışma `default` kuyruğunda yürür. `POST /taslaklar` gerçek sitede 409 döner.

Kurallar ön yüzün örnek asistanından aktarıldı. Kaynak dosya `src/baglanti/api/mock/asistan.ts` dosyasıdır.

Olaylar arasında küçük bir bekleme vardır. Bekleme süresi `sp_olay_gecikmesi_ms` site ayarıdır. Yerel kurulumda 300 ms olur. Bu bekleme gerçek bir sunucunun hızını taklit eder. Ayar 0 olursa olaylar hemen yazılır.

Sayfa yenilense de olaylar tabloda durur. Ön yüz son sıra numarasıyla kaldığı yerden sürer.

Kullanıcı çalışmayı durdurabilir. Bunun için `POST .../iptal` çağrılır. Sunucu sona `sonuc: durduruldu` taşıyan `bitti` olayını yazar. İşçi bundan sonra olay yazmaz.

`Idempotency-Key` başlığı çift gönderimi önler. Aynı anahtarla gelen ikinci istek aynı çalışmayı döner.

`Accept: text/event-stream` ile gelen istek o ana kadarki olayları SSE çerçevesi olarak alır. Akış açık tutulmaz. İstemci `sonra` ile yeniden bağlanır. Asıl yol JSON yoludur.

## Kurallı uçlar

Yedi uç sabit kurallarla çalışır. Bu uçlar yapay zekâ modeli kullanmaz.

| Uç | Ne yapar? |
|---|---|
| `GET /asistan/isler` | Ay kapanışını, senaryoları ve ödeme listesinin aktarımını durumlarıyla verir. |
| `POST /asistan/geri-bildirim` | Bir cevabın faydalı olup olmadığını kaydeder. |
| `GET /asistan/arama` | Ortakları, müşterileri, ödemeleri ve kararları arar. |
| `POST /suzgec/cozumle` | Düz bir cümleyi liste süzgecine çevirir. |
| `GET /suzgec/oneriler` | Ekranın örnek süzgeç cümlelerini verir. |
| `GET /aciklama/{nesne}/{kimlik}` | Bir tutarı ya da durumu hesap iziyle açıklar. |
| `GET /rapor/{nesne}/{kimlik}` | Bir kaydın grafiğini, tablosunu ve neden ile sonuç çiftlerini verir. |

Kurallar ön yüzün örnek API'sinden aktarıldı. Kaynak dosyalar `src/baglanti/api/mock` klasöründedir.

- Altı ucun işi `sales_partner_core/hakedis` paketindedir. Yol tablosu `hakedis/yollar.py` dosyasındaki `KURALLI_TABLO` listesidir.
- Geri bildirim ucu `sales_partner_core/asistan/geri_bildirim.py` dosyasındadır.
- Yedi ucun yanıtı `X-Ornek-Veri: 1` başlığını her zaman taşır. Asistan uçları da böyle yapar.
- Açıklama ve rapor cevabında `uretim` alanı `kural` olur. Süzgeç cevabında da `kural` olur.
- Sözleşmede `kural` gerçek sunucunun sabit kurallarıdır. Örnek API süzgeçte `ornek-kural` yazar.

Yetki kuralları şunlardır:

- Ortak ve ağ lideri yalnız kendi kaydını açar. Başkasının kaydı için sunucu 404 döner.
- Yönetim ekibi yalnız kendi projesinin kaydını açar. Başka projenin kaydı için sunucu 404 döner.
- Süren işler listesi ortak ve ağ lideri için boştur.
- Arama ortak ve ağ lideri için yalnız kendi müşterilerini ve ödemelerini bulur. Sonuçta tutar yoktur.
- Yönetim ekranlarının süzgeci ortağa ve ağ liderine kapalıdır. Sunucu 403 döner.
- Ortak kodu olmayan ortak hesabı aramada, açıklamada ve raporda 403 alır.

Geri bildirim `SP Denetim Kaydi` tablosuna eklenir. İşlem adı `asistan.geri-bildirim` olur.

- Aynı cevaba ikinci bildirim öncekinin yerine geçer. Geçerli bildirim o cevabın son satırıdır.
- Önceki satır silinmez. Tablo yalnız eklenir.
- Yanıttaki kod satırın numarasından gelir. Örneğin `DK-0000123` satırı için kod `GB-0000123` olur.
- Cevabın kodu en çok 140 harftir. Neden en çok 280 harftir. Daha uzun kod 400 alır.

Açıklaması olan türler şunlardır: `hakedis-satiri`, `hakedis-ayi`, `seviye`, `odeme`, `odeme-talebi`, `karar`, `ay-kapanisi`, `karlilik-satiri`, `vergi-profili`, `belge-eslesmesi`, `huni-adimi`, `ag-payi`, `ortak`, `musteri` ve `senaryo`.

Sözleşmedeki `kapanis-adimi` türünün açıklaması yoktur. Örnek API de bu tür için 404 döner.

Raporu olan türlerin listesi `hakedis/uclar_rapor.py` dosyasındaki `RAPOR_NESNELERI` kümesidir.

## Taslak ve karar

1. Sahip `POST /taslaklar` ile taslak hazırlatır.
2. Aynı hedefin açık taslağı varsa kimlik aynı kalır. Sürüm bir artar.
3. Her sürüm `SP Taslak Surumu` tablosuna eklenir.
4. Sahip kararı `PATCH /yonetim/kararlar` ile verir. Gövde `taslak: {kimlik, surum}` taşıyabilir.
5. Gönderilen sürüm son sürüm değilse sunucu 409 döner. Kod `taslak-degisti` olur.
6. Hedef karar taslaktan sonra değiştiyse taslak eskir. Sunucu 409 döner. Kod `taslak-eskidi` olur.
7. Onay başarılı olursa `SP Karar` satırı eklenir. Taslağın durumu `onaylandi` olur.

Kararların ilk hâli örnek veri dosyasındadır. Kararın şimdiki durumu `SP Karar` tablosundaki son cevaptan okunur.

## Bugün ve Genel özet sayfaları

Altı uç iki sayfayı besler. Yol tablosu `sales_partner_core/crm/ozet_yollari.py` dosyasındadır.

- Bugün sayfası "Bugün ne yapmalıyım?" sorusunu cevaplar.
- Genel özet sayfası (adresi `/dashboard`) "İş nasıl gidiyor?" sorusunu cevaplar.
- Bütün cümleleri ve bütün sayıları backend yazar. Frontend hesap yapmaz.
- Backend adres yazmaz. Backend sayfanın kimliğini, yol parametrelerini ve süzgeci verir. Adresi frontend kurar.
- Rol ve proje oturumdan gelir. İstekteki rol ve proje parametresi okunmaz.
- Altı uç yalnız okur. Hiçbir satır yazmaz. Zamanlanmış iş kullanmaz.

| Uç | Ne döner? |
|---|---|
| `GET /bugun` | Günün tarihi, özet cümlesi, tek ana eylem ve rolün gördüğü bölümler. |
| `GET /bugun/bolumler/{bolum}` | Bölümün cümlesi, toplamı ve en çok 7 satırı. |
| `GET /dashboard` | Dönem, dönemin özet cümlesi ve rolün gördüğü grafikler. |
| `GET /dashboard/gostergeler` | Dönemin ana rakamları. Her rakam önceki dönemle karşılaştırılır. |
| `GET /dashboard/grafikler/{grafik}` | Grafiğin özet cümlesi, serileri ve tablosu. |
| `GET /dashboard/hakedis` | Dönemin bittiği ayın hakediş özeti. |

Bölüm kimlikleri `once`, `isler`, `bekleyenler`, `yeniler` ve `para` olur. Grafik kimlikleri `huni`, `zaman`, `temsilciler`, `talepler` ve `kayip-nedenleri` olur.

Her parça ayrı istektir ve tek başına çalışır. Bir bölüm hata verirse öteki bölümler çalışmayı sürdürür.

### Kim neyi görür

| Parça | Sahip | Muhasebe | Operasyon | Müşteri desteği | Ağ lideri ve ortak |
|---|---|---|---|---|---|
| Geciken ve bugünkü işler | Projenin işleri | Yalnız para işleri | Projenin işleri | Kendi talepleri, sorumlusu olmayan talepler ve kendi görevleri | Kendi işleri |
| Bekleyen kararlar | Görür | Yalnız ay kapanışı | Görmez | Görmez | Görmez |
| "Bugün para" bölümü | Tahsilat ve ödenecek tutar | Yapılacak ödemeler | Görmez | Görmez | Kazancı ve ödemesi |
| Satış rakamları ve grafikler | Projenin | Görmez | Projenin | Yalnız destek rakamları ve talep grafiği | Kendi kayıtlarının |
| "Temsilciye göre satış" grafiği | Görür | Görmez | Görür | Görmez | Görmez |
| Hakediş bölümü | Hepsini görür | Kararlar hariç görür | Görmez | Görmez | Kendi hakedişini görür |

- Rolün görmediği bölüm ve grafik 404 döner.
- Ortak yalnız sorumlusu olduğu kaydı görür. Ağ lideri ekibinin kayıtlarını da görür.
- Yönetim ekibi yalnız kendi projesinin kaydını görür. Öteki projenin kaydı hiçbir sayıya ve cümleye girmez.
- Destek talebinde görme kuralı `GET /crm/destek/talepler` ucundaki kuraldır. Kod o kuralı yeniden yazmaz, çağırır.
- Para rakamları `GET /ozet` ucundaki rakamlarla aynıdır.

Profili olmayan kullanıcı için kural CRM uçlarındaki kuraldır. Para bilgisinde hakediş uçlarının kuralı geçerlidir:

- Profili olmayan hesap para bilgisi almaz.
- Ortak kodu olmayan ortak hesabı da para bilgisi almaz.
- Bu hesaplarda "Bugün para" bölümü ve hakediş bölümü 404 döner.

### "Bugün" nasıl belirlenir

- Backend zamanı tek işlevden okur: `sales_partner_core.crm.bugun.simdi`. Testler bu işlevi değiştirir.
- Zaman CRM uçlarının zamanıdır. `sp_simdi` ve `sp_bugun` site ayarları burada da geçerlidir.
- Ayar yoksa backend sunucunun gerçek zamanını kullanır.
- Zaman sitenin saat dilimindedir. Gün sitenin saat diliminde gece yarısı değişir.
- Önceki iş günü hafta sonunu atlar. Pazartesinin önceki iş günü cumadır. Resmî tatiller hesaba girmez.
- Hakediş rakamları da aynı güne bakar. Bölüm, o günün ayını gösterir.

### Dönem

Genel özet uçları `donem` parametresini alır. Değerler `bu-hafta`, `bu-ay` ve `bu-ceyrek` olur.

- Parametre yoksa backend `bu-ay` dönemini kullanır.
- Bilinmeyen dönem 400 döner. Hata kodu `donem-gecersiz` olur.
- Dönem bugünde biter. Hafta pazartesi günü başlar.
- Önceki dönem bir önceki haftanın, ayın ya da çeyreğin aynı gün sayısıdır.
- Önceki dönem kendi sınırını aşmaz. Örneğin 31 Mart günü önceki dönem şubat ayının tamamıdır.
- Fırsatın kapandığı gün, "Kazanıldı" ya da "Kaybedildi" aşamasına geçtiği gündür.
- Geçiş kaydı yoksa backend beklenen kapanış gününü kullanır.

### Satırların kaynağı

| Satır | Kaynak |
|---|---|
| Görev | `CRM Task`. Saati yazılmış görev saatli işlerin arasına girer. |
| Görüşme | Kullanıcının bugünkü saatli `Event` kaydı. Bağlı Google takviminin kayıtları bu tabloya gelir. |
| Destek talebi | `HD Ticket`. Çözüm süresi önceliğe göre hesaplanır. |
| Fırsat | `CRM Deal`. Beklenen kapanış günü geçen açık fırsat. |
| Atama | `SP CRM Bildirim`. Kullanıcının okunmamış atama bildirimi. |
| Karar ve ay kapanışı | Hakediş modülü. Liste `GET /yonetim/kararlar` ucundaki listedir. |
| Ödeme, belge ve kazanç | Hakediş modülü. |
| Ödeme bildirimi | `SP CRM Odeme Bildirimi`. Onay bekleyen abonelik ödemesi. |

Satırın `kayit` alanı açıklanabilen kaydı gösterir. Frontend yapay zekâ düğmesini yalnız bu alan doluyken çizer.
Backend alanı ancak `GET /aciklama/{nesne}/{kimlik}` ucu o kaydı o kullanıcıya açıklıyorsa doldurur.
Açıklama sabit kurallarla üretilir. Yapay zekâ modeli kullanılmaz.

Görev satırının `gorev` alanı görevin kodunu ve sürümünü taşır. Kullanıcı görevi satırdan bitirir ve erteler.
Kullanıcı yazamıyorsa bu alan `null` olur. `telefon` alanı kaydın numarasıdır. Numara yoksa `null` olur.

### Sorgular

- Sayılar ve toplamlar veritabanında hesaplanır. Sorgular `crm/ozet_sorgulari.py` dosyasındadır.
- Sorgular `frappe.qb` ile kurulur. Değerler girdi olarak gider. Döngüde sorgu yoktur.
- Görme ölçütü sorgunun içindedir. Ölçüt `Kapsam.sahip` işlevindedir.
- Bu uçlar liste uçlarının deposunu kullanmaz. O depo bütün kayıtları okur.
- Hakediş rakamları hakediş modülünün görünümünden okunur. O görünüm projenin bütün satırlarını okur.

### Sınırlar

- Takvim kaydı işin nasıl yapılacağını söylemez. Görüşme satırının cümlesi yalnız kaydın saatini söyler.
- Microsoft Takvim'den yalnız CRM görevlerinin değişikliği gelir. Kişinin öteki etkinlikleri gelmez. Görüşme satırı yalnız Frappe'nin `Event` tablosundan okunur.
- Görüşme satırı CRM kaydına ancak takvim kaydının katılımcısı bir CRM kaydıysa bağlanır.
- Frappe CRM'in satır izni bu sorgularda ayrıca uygulanmaz. Uçlar tablonun okuma iznini denetler.
- Destek talepleri en çok 5.000 aday talepten süzülür. Sınır liste ucundaki sınırdır.

### Testler

```sh
bench --site sales-partner.localhost run-tests --skip-before-tests --module sales_partner_core.crm.test_bugun_cumleleri
bench --site sales-partner.localhost run-tests --skip-before-tests --module sales_partner_core.crm.test_bugun_dashboard
bench --site sales-partner.localhost run-tests --skip-before-tests --module sales_partner_core.crm.test_bugun_dashboard_http
bench --site sales-partner.localhost run-tests --skip-before-tests --module sales_partner_core.crm.test_bugun_sozlesme
```

- İlk dosya saf testtir. Cümleleri ve dönem tanımlarını dener.
- İkinci dosya altı ucu her rolle ve iki projeyle dener. Yalıtımı iki yönde dener.
- Üçüncü dosya çalışan sunucuya gerçek istek atar. Parola `SP_ORNEK_PAROLA` değişkeninden okunur.
- Dördüncü dosya gerçek yanıtları frontend deposundaki OpenAPI şemalarıyla karşılaştırır.
- Şema klasörünün yeri `SP_SOZLESME_KLASORU` değişkeniyle verilir. Klasör yoksa test atlanır.

## Ödemeler listesi

`GET /odemeler` ucu iki sorgu değeri alır. İkisi de isteğe bağlıdır.

| Sorgu | Değer | Anlamı |
|---|---|---|
| `durum` | `bekleyen` ya da `yapilan` | İstenen liste. |
| `sayfa` | 1 ya da daha büyük tam sayı | İstenen sayfa. Değer yoksa backend 1 kullanır. |

- `durum` yoksa yanıt eskisi gibidir. Bütün talepler gelir ve yeni ay öncedir. Yanıta yalnız `durum_ozeti` eklenir.
- `durum` varsa yalnız o listenin istenen sayfası gelir. Bir sayfada 12 ödeme vardır.
- Bekleyen listede durumu "ödendi" olmayan talepler vardır. Yapılan listede durumu "ödendi" olan talepler vardır.
- Son sayfadan sonraki sayfa hata değildir. Liste boş gelir.

Sıra kuralı şudur:

- Bekleyen listede ödeme günü yakın olan önce gelir. Aynı günde eski ay önce gelir.
- Yapılan listede yeni ödeme günü önce gelir. Aynı günde yeni ay önce gelir.
- Aynı ayda ortak adı Türkçe alfabe sırasıyla gelir. Adlar da eşitse talep numarası küçük olan önce gelir.

Yanıta eklenen alanlar şunlardır:

| Alan | Ne zaman gelir | Anlamı |
|---|---|---|
| `durum_ozeti` | Her yanıtta | Bekleyen ve yapılan ödemelerin özeti. Listeye ve sayfaya bağlı değildir. |
| `gunler` | `durum` varsa | Sayfadaki satırların ödeme günleri. Günün sayısı ve toplamı o günün bütün ödemelerini kapsar. |
| `toplam`, `gorunen`, `sayfa`, `sayfa_sayisi` | `durum` varsa | Sayfa bilgisi. |
| `cumle` | `durum` varsa | Sayaç cümlesi. Backend yazar. |

Sayaç cümlesi dört kalıptan biridir:

| Durum | Cümle |
|---|---|
| Hiç ödeme yok | "Gösterilecek ödeme yok." |
| Tek ödeme var | "1 ödeme görünüyor." |
| Ödemelerin hepsi geldi | "28 ödemenin hepsi görünüyor." |
| Ödemelerin bir kısmı geldi | "305 ödemenin 12 tanesi görünüyor." |

Geçersiz değer 400 döner:

- Geçersiz `durum` için kod `durum-gecersiz` olur. Cümle "Liste bekleyen ya da yapilan olmalı." olur.
- Geçersiz `sayfa` için kod `sayfa-gecersiz` olur. Cümle "Sayfa 1 ya da daha büyük bir tam sayı olmalı." olur.

Yetki kuralı değişmedi:

- Ortak ve ağ lideri yalnız kendi ödemelerini görür.
- Sahip, muhasebe ve operasyon kendi projesindeki bütün ortakların ödemelerini görür.
- Özet sayıları da yalnız bu ödemeleri sayar. Öteki projenin ödemesi hiçbir sayıya girmez.

Kod `hakedis/odeme_listesi.py` dosyasındadır. Testler `hakedis/test_odeme_listesi.py` ve `hakedis/test_odeme_sayfalari.py` dosyalarındadır.

- Hakediş modülü projenin taleplerini okur. Sıralama ve sayfa bellekte yapılır.
- Proje süzgeci sorgudadır. Ortağın kendi talepleri bellekte seçilir.
- Yüklenen belgeler istek başına bir kez okunur. Eski kod bu listeyi talep başına yeniden okuyordu.

## CRM

CRM uçları `sales_partner_core/crm` paketindedir. Sözleşme `sales-partner-web` deposundaki `api/openapi.yaml` dosyasıdır.

### Kayıtlar nerede durur

CRM verisi tek yerde durur: resmî Frappe CRM uygulamasının tablolarında. Bu uygulama o tabloların ikinci kopyasını tutmaz.

| Sözleşmedeki kayıt | Frappe tablosu |
|---|---|
| Aday | `CRM Lead` |
| Fırsat | `CRM Deal` |
| Kişi | `Contact` |
| Kurum | `CRM Organization` |
| Görev | `CRM Task` |
| Not | `FCRM Note` |
| Aşama | `CRM Deal Status` |
| Aday durumu | `CRM Lead Status` |
| Aday kaynağı | `CRM Lead Source` |
| Kayıp nedeni | `CRM Lost Reason` |
| Ürün | `CRM Product` |

### Adayın durum grupları

Adayın durumu beş gruptadır. Gruplar müşterinin yolunu izler. E-posta grubu bu yolla aynı anda ilerler.

| Grup | Soru | Durumu kim değiştirir |
|---|---|---|
| Arama | Müşteriye ulaştık mı? | Arayan kişi |
| E-posta | Tanıtım e-postası ne oldu? | CRM |
| İlgi | Müşteri ne dedi? | Arayan kişi |
| Demo ya da Kurulum | Müşteri ürünü gördü mü? | Uzman ya da kurulum ekibi |
| Abonelik | Müşteri kullanıyor ve ödüyor mu? | Müşteriyle ilgilenen kişi |

Segika "Demo" grubunu kullanır. iStoc ve Thoptan "Kurulum" grubunu kullanır.

Durumların listesi `crm/veri/durum_gruplari.json` dosyasındadır. Kurallar `crm/durum_gruplari.py` dosyasındadır. Durumu `crm/aday_durumu.py` yazar.

| Uç | İşi |
|---|---|
| `GET /crm/durum-gruplari` | Projenin gruplarını, durumlarını, konularını ve nedenlerini verir. |
| `POST /crm/adaylar/{kod}/durum` | Seçilen durumu yazar. |

Backend durumu yazarken şu işleri de yapar:

- Gereken görevi ekler ve önceki durumun görevini kapatır.
- Kaydın geçmişine olayı yazar.
- Randevu planlanınca yönetime haber verir. Kaydın sorumlusu değişmez.
- `CRM Lead Status` alanını yeni duruma uydurur.

Kurallar şunlardır:

- Sırası gelmeyen grubun durumu seçilemez.
- Önceki gruba dönülürse sonraki grupların durumu silinir.
- "Aramayın" seçilirse tanıtım e-postası gitmez. Kaydı yalnız yönetim yeniden açar.
- Fırsata dönüşen adayda yalnız "Abonelik" durumu ve "Aramayın" seçilir.
- "Açmadı" seçilirse görev sonraki iş gününe eklenir.
- Müşterinin ilgisini çeken konu kayda yazılır. Tanıtım e-postası o konunun kartıyla başlar.

Eski beş durum silinmez. Grubu seçilmemiş adayda backend eski durumu okurken yeni gruba çevirir.

Durum alanlarını yalnız bu uygulama yazar. Frappe'nin kendi ucundan gelen değer kayda geçmez.

Frappe CRM'de karşılığı olmayan bilgi bu uygulamanın tablolarında durur.

| Tablo | İçerik |
|---|---|
| `SP CRM Hareket` | Kaydın geçmişi: açılış, görüşme, durum, atama, dönüşüm ve teklif olayları. |
| `SP CRM Teklif` ve `SP CRM Teklif Kalemi` | Teklif ve kalemleri. Teklif, hazırlandığı andaki fiyatı, KDV'yi ve kuru saklar. |
| `SP CRM Zaman Kaydi` | Kayıtlara harcanan süre. |
| `SP CRM Kur` | Bir dövizin Türk lirası karşılığı. Her projenin kendi kuru vardır. Bu tabloyu yönetici doldurur. |
| `SP Eposta Ayarlari` | E-posta gönderim ayarları. Her projenin bir kaydı vardır. Gizli anahtarlar şifreli durur. |
| `SP Eposta Gonderimi` | Her e-posta gönderiminin durumu, projesi ve tekrar önleme anahtarı. |
| `SP Eposta Taslagi` | Kullanıcının bir kayda yazdığı e-postanın taslağı. Taslağı yalnız yazan kullanıcı görür. |
| `SP CRM Son Bakilan` | Kullanıcının açtığı son kayıtların türü ve kodu. Listeyi yalnız o kullanıcı görür. |
| `SP CRM Kayitli Gorunum` | Bir listenin adıyla saklanan filtresi, sırası, sütunları ve görünümü. Kayıt bilgisi taşımaz. |
| `SP CRM Toplu Islem` | Toplu işlemin seçimi, ilerlemesi ve kayıt başına sonucu. İşlemi yalnız başlatan kullanıcı görür. |
| `SP Destek SLA` | Projenin önceliğe göre çözüm süresi. Her proje yalnız kendi kuralını okur. |
| `SP CRM Bildirim` | Uygulama içi bildirim ve görev hatırlatması. |
| `SP CRM Bildirim Tercihi` | Kullanıcının bir projede hangi bildirimi hangi yoldan aldığı. Bütün yollar kapalı başlar. |
| `SP CRM Denetim` | CRM denetim kaydı: kim, ne zaman, ne yaptı, hangi değeri değiştirdi. Yalnız eklenir. |
| `SP CRM Ek` | Kayda eklenen dosyanın adı, türü ve ekleyeni. Baytlar Frappe'nin `File` kaydındadır. |
| `SP CRM Ozel Alan` | Şirketin aday, fırsat, kurum ya da kişi formuna eklediği alanın tanımı. |
| `SP CRM Abonelik` | Abonelik planı. Her projenin bir kaydı vardır. |
| `SP CRM Odeme Bildirimi` | Elle yapılan abonelik ödemesinin bildirimi. Bildirim projesini taşır. |
| `SP CRM Teklif Baglantisi` | Teklifin müşteriyle paylaşılan web bağlantısı. Belirtecin özeti ve o günkü belge saklanır. |
| `SP CRM Randevu Baglantisi` | Müşterinin randevu saatini seçtiği bağlantı. Belirtecin özeti ve son günü saklanır. |
| `SP CRM Takvim Aboneligi` | Kullanıcının telefon takvimi için gizli adresi. Her kullanıcının en çok bir adresi vardır. |
| `SP CRM Ice Aktarim` | Arka planda süren dosya aktarımı: ilerleme, sayılar ve eklenmeyen satırlar. Satırların kendisi aktarım bitince silinir. |
| `SP CRM Anlik Cihaz` | Kullanıcının anlık bildirim açtığı telefon ya da bilgisayar. Gizli adres şifreli saklanır. |
| `SP CRM Anlik Anahtar` | Anlık bildirimi imzalayan anahtar. Kurulum bir kez üretir. |

### Neden kendi tablomuz var

Kural şudur: iş Frappe'nin ve Frappe CRM'in hazır tablosuyla yapılabiliyorsa hazır tablo kullanılır. Bu karar 22 Aralık 2026 Salı günü verildi.

Aşağıdaki tablo her kendi tablomuzun nedenini bir cümleyle söyler.

| Tablo | Karar | Neden |
|---|---|---|
| `SP Hazir Yanit` | Kaldırıldı | Hazır yanıt Helpdesk'in `HD Saved Reply` tablosuna taşındı. Kod ve kategori iki ek alandır. |
| Geri bildirim tablosu | Açılmadı | Geri bildirim `SP Denetim Kaydi` tablosuna eklenir. Bu tablo işi, kişiyi, zamanı ve veriyi zaten tutar. |
| `SP Destek SLA` | Duruyor | Helpdesk'in süre kuralı bekleme süresini bitiş anına ekler. Sözleşme süreyi açılıştan sayar ve beklemeyi düşmez. `tradehub_core` tablosunda öncelik tektir ve tablo proje başına satır tutamaz. |
| `SP CRM Bildirim` | Duruyor | Frappe CRM'in bildirim tablosunda türler sabittir ve hatırlatmanın tekrarını önleyen anahtar yoktur. |
| `SP CRM Bildirim Tercihi` | Eklendi | Frappe'nin bildirim ayarı tür başına iki yolu ve projeyi tutamaz. |
| `SP CRM Ozel Alan` | Duruyor | Frappe'nin seçim alanı kod ile adı ayırmaz. Sözleşme adı değişen seçeneğin kodunu korur ve aynı adı dört formda ayrı ayrı kullanır. |
| `SP CRM Hareket` | Duruyor | Frappe CRM yalnız aşama değişikliğini kaydeder. Bu tablo görüşmeyi, notu, dosyayı ve işi yapan kişiyi de kaydeder. Görüşme sonucuyla yazılan not `not_metni` alanındadır. |
| `SP CRM Denetim` | Duruyor | Frappe'nin sürüm kaydı yalnız alan değişikliğini tutar. Dışa aktarma ve e-posta gönderme gibi işleri tutmaz. |
| `SP Eposta Ayarlari` | Duruyor | Frappe'de Mailgun yolunu, gönderen kuralını ve firma bilgisini tutan hazır tablo yoktur. |
| `SP Eposta Gonderimi` | Duruyor | Tekrar önleme anahtarı ve Mailgun teslim durumu için Frappe'de hazır tablo yoktur. |
| `SP CRM Teklif` ve `SP CRM Teklif Kalemi` | Duruyor | Frappe CRM'de teklif tablosu yoktur. ERPNext'in teklif tablosu ERPNext'in kendi müşteri ve ürün kayıtlarını ister. |
| `SP CRM Silinen Kayit` | Eklendi | Frappe'nin `Deleted Document` kaydı bağlı satırları ve projeyi tutmaz. Kaydı aynı kodla geri getiremez. |
| `SP CRM Zaman Kaydi` | Duruyor | Frappe CRM'de kayda harcanan süreyi tutan tablo yoktur. |
| `SP CRM Kur` | Duruyor | Teklifin kurunu yönetici elle yazar. Frappe'nin kur tablosu ERPNext ile gelir. |
| `SP CRM Ek` | Duruyor | Baytlar Frappe'nin `File` kaydındadır. Bu tablo sözleşmedeki kodu, temiz adı ve ekleyeni tutar. |
| `SP CRM Abonelik` ve `SP CRM Odeme Bildirimi` | Duruyor | Elle bildirilen ve onaylanan ödeme için Frappe'de hazır tablo yoktur. |
| `SP CRM Teklif Baglantisi` | Eklendi | Frappe'nin paylaşım anahtarı (`Document Share Key`) belirteci düz metin saklar ve belgenin o günkü hâlini tutmaz. |
| `SP CRM Randevu Baglantisi` | Eklendi | Bu tablo yalnız müşterinin gizli bağlantısını tutar. Randevunun kendisi ERPNext'in `Appointment` kaydıdır. |
| `SP CRM Takvim Aboneligi` | Eklendi | Frappe'nin takvim çıktısı oturum ister. Telefonun takvim uygulaması oturum açamaz. |
| `SP CRM Ice Aktarim` | Eklendi | Frappe'nin `Data Import` kaydı projeyi, benzer kayıt kuralını ve özel alanları bilmez. Kullanıcıya tablo izni de ister. |
| `SP CRM Anlik Cihaz` ve `SP CRM Anlik Anahtar` | Eklendi | Frappe'nin anlık bildirimi dış bir aktarma sunucusu ister. Bu iki tablo bildirimi doğrudan tarayıcının servisine gönderir. |
| `SP Rehber Kaydi` | Eklendi | CRM kişisi ile rehberdeki kaydı eşler. Frappe'nin kişi kaydı kullanıcı başına ayrı kimlik tutamaz. |
| `SP CRM Menu Tercihi` | Eklendi | Frappe'de telefonun alt menüsünü kullanıcı ve proje başına tutan hazır tablo yoktur. |
| `SP CRM Kural Ayari` | Eklendi | Otomatik kuralın projedeki ayarını tutar: açık mı, kaç gün bekler, hangi gün başladı. Frappe'nin `Notification` kaydı projeyi ve iş gününü bilmez. |
| `SP CRM Kural Calismasi` | Eklendi | Her sabah çalışmasının saatini, bildirim sayısını ve hata sayısını tutar. Ekran son çalışmayı buradan yazar. |
| Posta kutusu ve takvim tablosu | Açılmadı | Bağlantı Frappe'nin `Connected App`, `Token Cache`, `Email Account`, `Google Calendar` ve `Event` kayıtlarıyla kurulur. |
| Müşteri yanıtı tablosu | Açılmadı | Gelen e-posta Frappe'nin `Communication` kaydıdır. Olay `SP CRM Hareket`, bildirim `SP CRM Bildirim` tablosuna yazılır. |
| Ürün özelliği tablosu | Açılmadı | Özellikler `CRM Product` kaydının `sp_ozellikler` alanındadır. Her satır bir özelliktir. |

İki tablonun açıklaması şudur:

- `SP Destek SLA` için karar kaynak koddan okundu. Helpdesk bekleme süresini `total_hold_time` alanında toplar ve bitiş anına ekler. Bu karar testle ölçülmedi.
- `SP CRM Ozel Alan` değerleri kaydın `sp_ozel` alanında JSON olarak durur. Alan aday, fırsat, kurum ve kişi kaydında vardır. Bu yüzden değerler Frappe CRM'in kendi ekranında, süzgecinde ve raporunda görünmez. Bu bir eksiktir.
- Özel alanı Frappe'nin `Custom Field` kaydına taşımak mümkündür. Taşıma için seçenek kodlarını ayrıca saklamak ve tablo yapısını arka plan işinde değiştirmek gerekir. Bu iş yapılmadı.

Frappe CRM tablolarına eklenen alanların adı `sp_` ile başlar.

| Tablo | Eklenen alanlar |
|---|---|
| `CRM Lead` | `sp_kod`, `sp_ihtiyac`, `sp_son_temas`, `sp_ozel` |
| `CRM Deal` | `sp_kod`, `sp_ad`, `sp_ihtiyac`, `sp_ozel` |
| `CRM Organization` | `sp_kod`, `sp_sahip`, `sp_sehir`, `sp_ilce`, `sp_is_merkezi`, `sp_ust_kurum`, `sp_ozel` |
| `Contact` | `sp_kod`, `sp_sahip`, `sp_ozel` |
| `CRM Task` | `sp_kod`, `sp_hatirlatma`, `sp_tamamlanma`, `sp_durum_gorevi`, `sp_durum_grubu`, `sp_randevu`, `sp_ms_etkinlik`, `sp_ms_hesabi` |
| `FCRM Note` | `sp_kod` |
| `HD Saved Reply` ve `Helpdesk Canned Response` | `sp_kod`, `sp_kategori`, `sp_proje`, `sp_baslik` |
| `CRM Deal Status`, `CRM Lead Status`, `CRM Lead Source`, `CRM Lost Reason` | `sp_kod` |
| `CRM Product` | `sp_kdv_yuzdesi`, `sp_ozellikler`, `sp_proje` |
| `Email Account` | `sp_proje` |
| `HD Ticket` | `sp_kod`, `sp_kategori`, `sp_kisi`, `sp_kurum`, `sp_firsat`, `sp_aday`, `sp_proje` |
| `Event` | `sp_gorev_etkinligi` |
| `Token Cache` | `sp_adres`, `sp_hesap`, `sp_son_esitleme`, `sp_hata`, `sp_haber`, `sp_haber_ozeti`, `sp_haber_bitisi` |

Alanları `crm/kurulum.py` dosyası ekler. Dosya her `bench migrate` sonunda çalışır. Dosya yeniden çalışınca zarar vermez.

### Kod ve sürüm

- Sözleşmedeki `kod`, kaydın `sp_kod` alanıdır. Örnek: `ADY-0001`.
- Kodu `before_insert` kancası verir. Frappe CRM ekranından açılan kayıt da kod alır.
- Sözleşmedeki `surum`, kaydın `modified` değeridir. Yazma isteğindeki sürüm eskiyse sunucu 409 döner.
- Aşama, durum, kaynak ve kayıp nedeni kodları sabittir. Frappe CRM kaydının `sp_kod` alanı o kaydı koda bağlar.
- İlk bağlar Frappe CRM'in hazır kayıtlarına kurulur. Örneğin `gorusme` kodu `Qualification` aşamasına bağlanır.

### Yetki

- Yönetim ekibi projenin bütün kayıtlarını görür. Ortak ve ağ lideri yalnız sorumlusu olduğu kaydı görür.
- Görülemeyen kayıt 404 döner.
- Adayın sorumlusu `lead_owner`, fırsatın sorumlusu `deal_owner` alanıdır. Kişinin ve kurumun sorumlusu `sp_sahip` alanıdır.
- Rol `SP Kullanici Profili` kaydından okunur. Profil yoksa Frappe rollerine bakılır.

| Frappe rolü | Sales Partner rolü |
|---|---|
| `System Manager`, `Marketplace Admin`, `Sales Manager` | Sahip |
| `Saha Ekip Lideri` | Ağ lideri |
| `Saha Pazarlama`, `Sales User` | Ortak |

Okuma ve yazma Frappe'nin izin denetiminden geçer. Bu yüzden kullanıcının Frappe CRM rolü de olmalıdır. Yönetim ekibine `Sales Manager`, ortağa ve ağ liderine `Sales User` rolü verin.

Profili olmayan kullanıcının projesi `sp_varsayilan_proje` site ayarından gelir. Ayar yoksa ve tek `SP Proje` kaydı varsa sunucu o projeyi kullanır. Proje belirlenemiyorsa `GET /oturum` ve CRM uçları 403 `profil-yok` döner.

Profili olmayan kullanıcı için kural bütün uçlarda aynıdır. Kural `baglam.py` dosyasındaki `baglam_al` işlevindedir.

- Sistem yöneticisi varsayılan projenin yönetim görünümünü alır. Rolü "sahip" olur.
- Sistem yöneticisi `System Manager` rollü kullanıcıdır. `Administrator` hesabı da böyledir.
- Kural CRM, hakediş, asistan, taslak ve karar uçlarında geçerlidir.
- Eski kod hakediş uçlarında yöneticiye 403 dönüyordu. CRM uçları ise aynı kullanıcıyı sahip sayıyordu.
- Öteki profilsiz kullanıcı hakediş, asistan, taslak ve karar uçlarında 403 `profil-yok` alır.
- Yanıt ne yapılacağını söyler. Örneğin eksik site ayarının adını yazar.
- Cümleler [docs/KURULUM-PRESS.md](docs/KURULUM-PRESS.md) dosyasının 5. bölümündedir.

```sh
docker compose exec -T backend bench --site sales-partner.localhost \
  set-config sp_varsayilan_proje istoc
```

#### Proje yalıtımı

Bir sitede birden çok proje olabilir. Örneğin `istoc` ve `segika`. Bir projenin kullanıcısı öteki projenin verisini göremez ve değiştiremez.

- Kaydın projesi, kaydın satış temsilcisinin projesidir. Temsilcinin projesi `SP Kullanici Profili` kaydındadır.
- Profili olmayan temsilcinin kaydı Frappe CRM ekranından gelmiştir. Bu kaydın projesi `sp_varsayilan_proje` ayarındaki projedir.
- Sitede iki proje varsa ve bu ayar yoksa bu kayıtların projesi belirsizdir. Belirsiz kaydı hiçbir projenin ekibi görmez.
- Destek talebinin projesi `sp_proje` alanındadır. Bu uçlardan açılan talepte alan doludur.
- Alan boşsa proje sırayla şuradan bulunur: bağlı kayıt, sorumlu, müşterinin adresi ve varsayılan proje.
- Müşterinin adresi iki projede de kayıtlıysa adres talebin projesini göstermez.
- Teklif, dosya, görev, not ve geçmiş bağlı kaydın projesindedir. Bildirim yalnız alıcısına görünür.
- Bildirim tercihi kullanıcıya ve projeye aittir. Kullanıcı başka projeye geçerse yollar kapalı başlar.
- Hakediş kayıtları `proje` alanıyla ayrılır. Denetim kaydı da `proje` alanıyla ayrılır.
- Öteki projenin kaydı 404 `kayit-yok` döner. Testler `crm/test_proje_yalitimi.py` dosyasındadır.

Ayarlar da projeye aittir. Proje oturumdan gelir. Kullanıcı istekte proje göndermez.

| Ayar | Nerede durur | Kural |
|---|---|---|
| Ürün kataloğu | `CRM Product`, `sp_proje` alanı | Her proje yalnız kendi ürünlerini görür, değiştirir ve teklife ekler. |
| E-posta ayarları | `SP Eposta Ayarlari`, proje başına bir kayıt | Gönderen, Mailgun alan adı, anahtarlar, imza, firma bilgisi ve teklif koşulları projenindir. |
| Gönderim hesabı | `Email Account`, `sp_proje` alanı | Bir proje başka projenin hesabıyla e-posta gönderemez. |
| Posta kutusu, takvim ve kişi istemcisi | `SP Eposta Ayarlari` kaydındaki altı `Connected App` bağı | Kullanıcının bağlantısı kendi projesinin istemcisiyle kurulur. |
| E-posta gönderimi | `SP Eposta Gonderimi`, `proje` alanı | Mailgun bildirimi yalnız imzasını doğrulayan projenin gönderimini değiştirir. |
| E-posta taslağı | `SP Eposta Taslagi`, `proje` alanı | Taslak kullanıcının, projesinin ve kaydınındır. |
| Son bakılan kayıtlar | `SP CRM Son Bakilan`, `proje` alanı | Liste kullanıcının ve oturumdaki projenindir. |
| Kayıtlı görünümler | `SP CRM Kayitli Gorunum`, `proje` alanı | Kullanıcı kendi görünümlerini ve projesinin ekibe açık görünümlerini görür. |
| Toplu işlemler | `SP CRM Toplu Islem`, `proje` alanı | İşlem kullanıcının ve oturumdaki projenindir. Arka plandaki iş aynı projede çalışır. |
| Hazır yanıt | `HD Saved Reply` ya da `Helpdesk Canned Response`, `sp_proje` alanı | Her proje yalnız kendi hazır yanıtlarını görür, değiştirir ve siler. |
| Çözüm süresi kuralı | `SP Destek SLA`, `proje` alanı | Her proje yalnız kendi kuralını okur. |
| Abonelik | `SP CRM Abonelik`, proje başına bir kayıt | Plan, kullanıcı sınırı, dönem ve bitiş günü projenindir. |
| Ödeme bildirimi | `SP CRM Odeme Bildirimi`, `proje` alanı | Bildirimi yalnız aynı projenin sahibi ve muhasebesi görür ve karara bağlar. |
| Kur | `SP CRM Kur`, `proje` alanı | Teklif, çağıranın projesinin kuruyla hesaplanır. |
| Özel alan tanımı | `SP CRM Ozel Alan`, `proje` alanı | İşletme sahibi yalnız kendi projesinin alanlarını görür. |
| Dosya aktarımı | `SP CRM Ice Aktarim`, `proje` ve `kullanici` alanları | Aktarımı yalnız başlatan kullanıcı, kendi projesinde görür ve sürdürür. |
| Ortak türü | `SP HK Ortak Turu`, `proje` alanı | Bir projenin eklediği tür yalnız o projenindir. İlk taslak yalnız o projeye yazılır. |
| Ön yüzün adresi | `sp_on_yuz_adresi` site ayarı | Ayar sözlükse her projenin teklif ve randevu bağlantısı kendi alan adını taşır. |

- Öteki projenin ayar kaydı 404 `kayit-yok` döner. Rolün hiç yapamadığı iş 403 döner.
- Ad denetimi projenin içinde yapılır. İki proje aynı ürün adını, aynı hazır yanıt başlığını ve aynı dekont numarasını kullanabilir.
- Teklif, başka projenin ürün kodunu bilinmeyen kod gibi reddeder. Cümle şudur: "Her kalemde ürünü listeden seçin."
- Projesi yazılmamış ürün, hazır yanıt ve gönderim hesabı sitenin varsayılan projesine aittir.
- Varsayılan proje belirsizse projesi yazılmamış kaydı hiçbir proje görmez.
- Ürün kodu sitede tektir. Sıradaki kod projenin en büyük numarasından sürer. O numara doluysa sonraki boş numara verilir.
- Hazır yanıt kaydının adı sitede tektir. Başlık başka kayıtta varsa ada projenin kodu eklenir. Örneğin "Teşekkür (segika)".
- Kullanıcı bu adı görmez. Yanıt başlığı `sp_baslik` alanından verir.
- Proje kuralı Frappe'nin kendi adreslerinde de geçerlidir. Ayrıntı aşağıdaki "Frappe'nin kendi adresleri" başlığındadır.
- Ön yüzün örnek API'si eklenen ortak türünü bütün projelere ekler ve her projeye taslak açar. Sunucu türü yalnız ekleyen projeye ekler. Bu fark veri yalıtımı için bilerek bırakıldı.
- Testler `crm/test_ayar_yalitimi.py` dosyasındadır.

Eski kurulumda bu ayarlar ortaktı. `ayarlari_projeye_tasi` yaması eski kayıtları sitenin varsayılan projesine taşır.

- Varsayılan proje `sp_varsayilan_proje` site ayarıdır. Ayar yoksa ve sitede tek proje varsa o proje kullanılır.
- Proje belirlenemiyorsa yama durur ve nedenini söyler. Yama tahmin yürütmez.
- O durumda yönetici ayarı yazar ve `bench migrate` komutunu yeniden çalıştırır.
- Yama yeniden çalışınca zarar vermez. Gizli anahtarlar yeni kayda şifreli taşınır.
- Yama değer taşıyan eski kaydı hiçbir zaman kendisi silmez.
- Projenin kaydı zaten var olabilir. Eski kayıt da hâlâ değer ya da gizli anahtar taşıyorsa yama durur.
- Yama o durumda iki kaydın adını söyler. Yönetici geçersiz olanı siler ve `bench migrate` komutunu yeniden çalıştırır.
- Aynı kural eski kur ve çözüm süresi satırında da geçerlidir. Örnek: eski `USD` satırı ve projenin `istoc-USD` satırı.
- Sonradan açılan `Email Account` kaydının "Sales Partner projesi" alanı boş kalabilir. O hesap sessizce varsayılan projenin hesabı sayılır.
- Bu yüzden yönetici yeni hesabı açarken alanı doldurmalıdır. Örneğin Segika'nın hesabında alan `segika` olur.
- Hiç `SP Proje` kaydı olmayan sitede yama hiçbir şey yapmaz. Örnek: yalnız pazaryeri olan site.
- Eski tek kayıtta yeni tabloda karşılığı olmayan bir değer olabilir. Yama o değeri silmez.
- Değer `tabSingles` tablosunda kalır. Yama kaç değerin kaldığını çıktıya yazar.
- Yama açık anahtarı adında `secret` geçen değişkende tutar. Frappe hata günlüğünde bu adı maskeler.

İkinci yama `proje_disi_paylasimlari_sil` yamasıdır:

- Yama çok projeli sitede proje dışına açılmış eski paylaşımları siler. Paylaşılan kayıt izin kancalarını aşar.
- Yama `ayarlari_projeye_tasi` yamasından önce çalışır.
- Silinen paylaşımlar herkese açık paylaşım ve başka projenin kullanıcısına açık paylaşımdır.
- Yama CRM kayıt tablolarına ve genel tablolardaki CRM kaydına bağlı satırlara bakar.
- CRM kaydına bağlı olmayan dosyanın ve yorumun paylaşımı pazaryerinindir. Yama o paylaşıma dokunmaz.
- Yama tahmin yürütmez. Varsayılan proje belirsizse bazı paylaşımların projesi belirlenemez.
- Örneğin kaydın sahibinin profili yoktur ve `sp_varsayilan_proje` ayarı yazılmamıştır.
- Böyle bir paylaşım varsa yama durur ve hiçbir şeyi silmez. Yönetici ayarı yazar ve `bench migrate` komutunu yeniden çalıştırır.
- Yama çıktıya yalnız sayıları tabloya göre yazar. Kayıt adı ve kullanıcı adı yazmaz.
- Yönetici önce sayım işlevini çalıştırır. Sayım işlevi hiçbir şeyi silmez:
  `bench --site <site> execute sales_partner_core.patches.proje_disi_paylasimlari_sil.say`
- Site sonradan çok projeli olabilir. İkinci `SP Proje` kaydı eklenince aynı temizlik kendiliğinden çalışır.
- O anda projesi belirlenemeyen bir paylaşım varsa proje eklenmez. Yönetici önce `sp_varsayilan_proje` ayarını yazar.

Bazı kayıtlar bilerek ortak bırakıldı. Aşağıdaki tablo her birinin nedenini bir cümleyle söyler.

| Ortak kalan | Neden |
|---|---|
| Aşama, aday durumu, aday kaynağı ve kayıp nedeni (`CRM Deal Status`, `CRM Lead Status`, `CRM Lead Source`, `CRM Lost Reason`) | Bu kayıtlar Frappe CRM'in kendi ana verisidir. Sözleşmedeki kodlar sabittir ve hiçbir uç bu kayıtları değiştirmez. |
| Talep türü, durumu, önceliği ve destek takımı (`HD Ticket Type`, `HD Ticket Status`, `HD Ticket Priority`, `HD Team`) | Bu kayıtlar Helpdesk'in kendi ana verisidir. Hiçbir uç bu kayıtları değiştirmez. |
| Platformun çözüm süresi kuralı (`Helpdesk SLA Policy`) | Bu tablo `tradehub_core` uygulamasınındır ve öncelik başına tek satır tutar. Kural bütün projelerin başlangıç değeridir. Projenin kendi kuralı bu değeri ezer. |
| Dört hazır ortak türü, vergi profilleri (`SP HK Vergi Profili`) ve kural bloğu kataloğu | Bu kayıtlar kurulumla gelir. Hiçbir uç bu kayıtları değiştirmez. Vergi profili yasayı anlatır, işletmenin verisini taşımaz. |
| Tanıtım e-postasının ve teklif belgesinin hazır metinleri ile logo (`crm/veri` klasörü) | Bu dosyalar kodun parçasıdır ve ön yüzün örnek API'siyle bayt bayt aynıdır. Dosyalar işletmenin girdiği veriyi taşımaz. |
| Kayıt kodlarının sayaçları (örneğin `ADY-`, `TKL-`, `HZY-`) | Kod kaydın adıdır ve Frappe'de ad sitede tektir. |
| Giriş hesabı (`User`) | Hesap Frappe'nin kendi kaydıdır ve e-posta adresi sitede tektir. Bir kişi tek projeye bağlanır. |
| Google Takvim ayarı (`Google Settings`) | Frappe'nin hazır Google eşitlemesi tek kayıtlı bu ayarı kullanır. Sitede tek Google takvim istemcisi çalışır. |
| Kurulum ayarları (`sp_bugun`, `sp_simdi`, `sp_varsayilan_proje`, örnek veri işareti) | Bu ayarlar kurulumu anlatır. Ayarları yalnız sunucu yöneticisi yazar. |

Ortak kalan kayıtların üç sınırı vardır:

- Hazır metin dosyaları Segika'nın adını ve logosunu taşır. Başka bir işletme bu metinleri kendi adına göre değiştiremez. Bu ayrım için proje sahibinin kararı gerekir.
- Kurum adı ve özel alanın sabit adı sitede tektir. Ad başka projede varsa ada ek gelir. Bu ek, adın başka bir yerde kullanıldığını sezdirir.
- Davet edilen e-posta adresi başka projede kayıtlıysa uç 409 `eposta-var` döner. Bu yanıt adresin sitede kayıtlı olduğunu söyler.
- Adres var olan ve profili olmayan bir Frappe kullanıcısına aitse kullanıcı projeye eklenir. Davet e-postası gitmez.
- Eklenebilen hesabın koşulları `crm/yonetim.py` dosyasındaki `var_olan_hesap` işlevindedir.

#### Frappe'nin kendi adresleri

Satış rolleri CRM tablolarını Frappe'nin kendi adreslerinden de okur ve yazar. Örnek adresler şunlardır: `/api/resource/CRM Lead`, `frappe.client.get_list`, `frappe.desk.reportview.get`, `/app` ve `/crm`.

Proje kuralı bu adreslerde iki katmanla uygulanır. İki katman da `crm/proje_izni.py` dosyasındadır.

1. İstek kuralı çok projeli sitede proje kullanıcısının çağırabildiği adresleri bir izin listesine indirir.
   Tek projeli sitede yalnız müşteri desteği ve muhasebe rolünün yazan isteklerini kapatır.
2. İzin kancaları her sitede liste sorgusunu ve tek kaydı projeye göre daraltır.

Proje kullanıcısı şu iki kişiden biridir:

- Profili olan kullanıcı. Profil `SP Kullanici Profili` kaydıdır ve projeyi taşır.
- Çok projeli sitede profili olmayan ama CRM ya da saha rolü olan kullanıcı. Bu kullanıcının projesi sitenin varsayılan projesidir.
- Tek projeli sitede profili olmayan kullanıcı proje kullanıcısı değildir. Kancalar o kullanıcıda görüş bildirmez.
- Çok projeli sitede varsayılan proje belirsizse bu kullanıcı hiçbir CRM kaydını göremez. Yönetici `sp_varsayilan_proje` ayarını yazmalıdır.
- Roller şunlardır: `CRM Owner`, `CRM Operations`, `CRM Accountant`, `CRM Network Leader`, `CRM Partner`, `Sales Manager`, `Sales User`, `Saha Ekip Lideri` ve `Saha Pazarlama`.
- Aynı eşleme bu uygulamanın `/api/v1` uçlarında da geçerlidir. Kural `crm/yetki.py` dosyasındaki `crm_baglami` işlevidir.
- Profili olmayan sistem yöneticisi proje kullanıcısı değildir. `Marketplace Admin` rolü de tek başına proje kullanıcısı yapmaz.
- `Administrator`, misafir ve arka plan işi proje kullanıcısı değildir.

##### İstek kuralı: çok projeli sitede izin listesi

Bu bölümdeki listeler sitede birden çok `SP Proje` kaydı varken geçerlidir.

Tek projeli sitede kural yalnız müşteri desteği ve muhasebe rolüne uygulanır:

- Bu iki rol fırsatı yalnız okur. Hesaplarındaki `Sales Manager` rolü ise Frappe'nin genel adreslerinden yazabilir.
- Bu yüzden iki rolün yazan istekleri kapanır. İstek 403 alır. Örnek: `PUT /api/resource/CRM Deal/<ad>`, `frappe.client.set_value`, `run_doc_method` ve toplu silme.
- Okuma açık kalır: genel veri adreslerinin `GET` isteği, sayfalar ve `crm/proje_izni.py` dosyasındaki `OKUMA_UCLARI` listesi.
- Bu iki rol ayrı adresteki ekrana OAuth ile girer. Bunun için yalnız üç adres açıktır: `frappe.integrations.oauth2` modülünün `authorize`, `approve` ve `openid_profile` işlevleri.
- `get_token` ve `revoke_token` bu iki role açılmaz. Ekran bu iki adresi çerezsiz çağırır, istek misafirin isteğidir. Bu yüzden giriş çalışır.
- Çok projeli sitede bu adresler proje kullanıcısına kapalıdır. O sitede ayrı adresteki ekrana giriş çalışmaz.
- `run_method` girdisi taşıyan `GET` isteği ve `query` girdisi taşıyan arama kapalıdır. Bu girdiler başka bir işlev çalıştırır.
- Profili olmayan `CRM Accountant` kullanıcısı da muhasebe sayılır.
- Öteki rollerde tek projeli sitede hiçbir adres kapatılmaz.

Muhasebe `upload_file` ucuyla CRM kaydına ve destek talebine dosya bağlayamaz. Bu yasak tek ve çok projeli sitede aynıdır.
Kayda bağlı olmayan yükleme muhasebeye açıktır.

Uygulama öneki tek başına izin vermez:

- `sales_partner_core.` ve `tradehub_core.` adıyla çağrılan işlev o uygulamada tanımlanmış olmalıdır.
- Test modüllerindeki adlar kapalıdır. Bu modüller Frappe'nin işlevlerini kendi adlarıyla içe aktarır.

Kural proje kullanıcısına uygulanır. Sistem yöneticisine, `Administrator` hesabına ve misafire uygulanmaz.

Çok projeli sitede proje kullanıcısı şunları açar:

| Açık adres | Neden |
|---|---|
| Adı `sales_partner_core.` ile başlayan işlevler | Bu uygulamanın uçlarıdır. Her uç oturumu ve projeyi kendisi denetler. |
| `login`, `logout` | Giriş ve çıkış. |
| `ping`, `frappe.ping` | Sunucunun ayakta olduğunu söyler. Veri taşımaz. |
| `frappe.auth.get_logged_user` | Oturumdaki kullanıcının kendi adını verir. |
| `frappe.core.doctype.user.user.update_password` | Kullanıcı kendi parolasını belirler. Davet bağlantısı bu işlevi çağırır. |
| `frappe.core.doctype.user.user.test_password_strength` | Parola sayfası yazılan parolanın gücünü sorar. |
| `frappe.core.doctype.user.user.reset_password` | Kullanıcı parola sıfırlama e-postası ister. |
| `upload_file`, yalnız dosyanın içeriğiyle | Ekip paneli dosya yükler. Dosyanın bağlandığı kayıt izin kancasından geçer. |
| `web_logout` | Giriş ve parola sayfalarındaki çıkış bağlantısı. |
| `frappe.integrations.doctype.connected_app.connected_app.callback` | Posta kutusu ve takvim bağlanırken sağlayıcı tarayıcıyı bu adrese yollar. İşlev `state` değerini denetler. |
| Adı `tradehub_core.` ile başlayan işlevler, aşağıdaki 14 modül dışında | Ekip paneli bu işlevleri çağırır. |
| Beş sayfa adresi ve üç dosya öneki | Liste aşağıdadır. |

Çok projeli sitede proje kullanıcısı şunları açamaz. İstek 403 alır:

| Kapalı adres | Örnek |
|---|---|
| İzin listesinde olmayan bütün işlevler | `crm.api.session.get_users`, `helpdesk.api.doc.get_list_data`, `telephony.api.get_call_log`, `frappe.client.get_list`, `frappe.desk.reportview.get`, `frappe.utils.global_search.search`, `frappe.model.mapper.make_mapped_doc`, `run_doc_method` |
| Frappe'nin genel veri adresleri | `/api/resource/...`, `/api/v1/resource/...`, `/api/v2/document/...`, `/api/v2/doctype/...` |
| İki parçalı işlev adresi. Tek istisna hesap bağlama dönüşüdür. | `/api/v2/method/CRM Lead/get_title` |
| İzin listesinde olmayan bütün sayfa adresleri | `/app`, `/desk`, `/crm`, `/helpdesk`, `/apps`, `/printview`, `/list`, `/CRM Lead`, `/CRM Lead/<kayıt adı>` |
| Var olan bir dosyayı gösteren yükleme | `upload_file` isteğinde `file_url` ya da `library_file_name` girdisi |
| `tradehub_core` uygulamasının 14 modülü | Liste aşağıdadır. |

- Yanıttaki cümle hep aynıdır: "Bu adres hesabınıza kapalı. Aynı işi uygulamanın kendi ekranından yapın."
- Yanıt kaydın var olup olmadığını söylemez. Var olan ve olmayan kayıt aynı yanıtı alır.
- Kural isteğin bütün adlarına bakar. Adlar adresteki işlev adı ve `cmd` alanıdır.
- `cmd` alanı sorgudan, formdan ya da JSON gövdeden gelebilir. Frappe önce `cmd` alanındaki işlevi çalıştırır.
- İstek ancak bütün adlar izinliyse geçer. Örnek: `/api/method/frappe.ping?cmd=crm.api.session.get_users` isteği kapalıdır.
- `upload_file` ucu `method` girdisindeki işlevi de çalıştırır. Kural o girdiyi de ad sayar.
- Hesap bağlama dönüşünün adresi işlev adından sonra `Connected App` kaydının adını taşır. Yalnız bu işlevde ek parça geçer.
- Kural `auth_hooks` kancasıdır. Frappe bu kancayı çerez, API anahtarı ve belirteç doğrulamasından sonra çağırır.
- Bu yüzden kural API anahtarıyla gelen istekte de çalışır. Eski kural `before_request` kancasıydı ve o istekte çalışmıyordu.
- Kural neden izin listesidir: Frappe bir işlevi başka bir işlevin girdisiyle de çağırır. Yasak listesi bu yüzden tamamlanamaz.
- Proje kullanıcısının ekranı yalnız bu uygulamanın uçlarını, `login` ve `logout` işlevlerini çağırır. Kural o ekranı bozmaz.
- Telefon ve e-posta sağlayıcısının bildirimleri oturumsuz gelir. Açık teklif bağlantısı ve takvim adresi de oturumsuz açılır. Kural bunlara dokunmaz.
- Karar verilirken hata olursa izinli olmayan istek reddedilir. Örnek: proje sayısı ya da kullanıcının rolü okunamadı.
- `upload_file` ucu var olan bir dosyayı adresiyle ya da kayıt adıyla yeniden bağlayabilir. Bu iki girdi proje kullanıcısına kapalıdır.
- Bu uygulamanın ekranı dosyayı `crm/ekler` ucundan yükler. Ekip paneli dosyanın içeriğini gönderir. İkisi de bu girdileri kullanmaz.

Sayfa adresleri de izin listesidir. Proje kullanıcısı yalnız şu sayfaları açar:

| Sayfa | Neden |
|---|---|
| `/` | Sitenin kök adresi. |
| `/login` | Giriş sayfası. Frappe oturumu açık kullanıcıyı buradan `/apps` adresine yollar. O adres kapalıdır. |
| `/update-password` | Parola belirleme sayfası. Davet ve parola sıfırlama e-postası bu sayfaya gelir. |
| `/me` | Ekipteki kişiyi CRM'deki “Hesabım” sayfasına gönderir. Ekip dışındaki kişi kısa hesap sayfasını görür. |
| `/third_party_apps` | Kullanıcının izin verdiği uygulamalar. Yalnız kendi izinlerini gösterir. |
| `/baglanti/<ad>` | E-postadaki kısa bağlantı. Yalnız `crm/kisa_yol.py` listesindeki adlar açıktır. |
| `/website_script.js` | Giriş ve parola sayfalarının yüklediği site betiği. Veri taşımaz. |
| `/panel` ve alt adresleri | Ürünün kendi ön yüzü. Sayfa veri taşımaz. Veriyi ön yüz bu uygulamanın uçlarından alır. |
| `/assets/...`, `/files/...`, `/private/files/...` | Dosyalar. Gizli dosyayı Frappe bağlı kaydın iznine göre verir. |

- Adres önce Frappe'nin yaptığı gibi sadeleşir. Baştaki ve sondaki eğik çizgi ile boşluk atılır.
- `.html` ve `.md` eki düşer. `index` adresi kök adrestir. Sayfa adı küçük harfle karşılaştırılır.
- Dosya önekleri harfi harfine karşılaştırılır. Üst klasöre çıkan adres kapalıdır. Örnek: `/files/../app`.
- Listede olmayan her sayfa 403 alır. Var olan kayıt ile olmayan kayıt aynı yanıtı alır.
- `/logout` çıkış sayfasıdır. Bu listede yoktur, bu yüzden proje kullanıcısına kapalıdır. Proje kullanıcısı CRM'deki düğmeyle çıkar.
- Bu uygulamanın ekranı Frappe'nin hiçbir sayfasını açmaz. Ekran yalnız `/api/v1` uçlarını çağırır.
- Hesap bağlama dönüşü bir sayfa değil, bir işlev adresidir. Frappe sonra kullanıcıyı ekranın verdiği yola yollar.
- Ekran o yolu vermezse Frappe kullanıcıyı `/app/connected-app/...` adresine yollar. O adres proje kullanıcısına kapalıdır.
- Parolasını belirleyen kullanıcı “Girişe geçin” düğmesini görür. Düğme CRM'in giriş sayfasını açar.

Misafir isteği iki durumda reddedilir:

- Öteki uygulamaların kimlik kancaları bu kuraldan sonra çalışır. Bir kanca misafiri bir kullanıcıya çevirebilir.
- Frappe sonra `cmd` alanındaki işlevi o kullanıcıyla çalıştırır. Kural o kullanıcıyı görmeden karar vermiş olur.
- Bu yüzden adresteki işlev adı ile `cmd` alanı farklıysa misafir isteği reddedilir. Olağan istemci ikisini birlikte göndermez.
- İzinli olmayan misafir isteği bir kimlik başlığı taşıyorsa da reddedilir. Başlıklar `Authorization` ve `X-MCP-Key` başlıklarıdır.
- İki kural da yalnız çok projeli sitede çalışır.

İncelenen kimlik kancaları şunlardır. Liste `crm/proje_izni.py` dosyasındaki `INCELENEN_KIMLIK_KANCALARI` değeridir:

| Kanca | Ne yapar |
|---|---|
| `tradehub_core.api.observability.authenticate_metrics_scrape` | Ölçüm sırrı doğruysa her adreste sabit bir teknik kullanıcı atar. O kullanıcının hiçbir tabloda izni yoktur. |
| `tradehub_core.api.v1._catalog_auth.authenticate_catalog_bearer` | Yalnız katalog adreslerinde jetonla mağaza sahibini atar. `cmd` alanını korur. |
| `tradehub_core.seo_helper.mcp.auth.authenticate_mcp_client` | Yalnız MCP adreslerinde anahtarla mağaza sahibini ya da ajan kullanıcısını atar. `cmd` alanını korur. |
| `tradehub_core.shared_sync.team_lifecycle.begin_access` | Kullanıcıyı değiştirmez. Ekibe bağlı kişinin rollerini veritabanından yeniden okur. |
| `helpdesk.auth.authenticate` | Kullanıcıyı değiştirmez. Ayar açıksa sistem kullanıcısı olmayanın adreslerini daraltır. |

- Yeni bir kimlik kancası eklenirse bir test kalır. Kanca okunmadan ve listeye yazılmadan test geçmez.
- Hiçbir kanca izin listesinin dışındaki bir adreste proje kullanıcısı atamaz. Katalog ve MCP adresleri izin listesindedir.
- Ekip kapısı rolleri bu kuraldan sonra yeniden okur. İzin kancaları kararı o güncel rollerle yeniden verir.

Kapalı `tradehub_core` modülleri aşağıdadır. Bu modüllerin kodu şu tablolardan birini okur ya da yazar. Tablolar CRM, destek, kişi, satış ekibi ve eski hakediş tablolarıdır.

- `tradehub_core.api.canned_response`
- `tradehub_core.api.public`
- `tradehub_core.api.saved_filter`
- `tradehub_core.api.seller`
- `tradehub_core.api.seller_crm`
- `tradehub_core.api.ticket_tag`
- `tradehub_core.api.v1.buyer_team`
- `tradehub_core.api.v1.crm_overrides`
- `tradehub_core.api.v1.field_commission`
- `tradehub_core.api.v1.permission_console`
- `tradehub_core.api.v1.sales_team`
- `tradehub_core.audit.log`
- `tradehub_core.tradehub_core.api.dashboard_engine`
- `tradehub_core.utils.seller_capabilities`

Liste iki taramayla tutulur:

- İlk tarama kelime taramasıydı. Açık işlevi olan 206 modüle bakıldı.
- Kodunda şu altı kelimeden biri geçen modül kapatıldı: `CRM `, `HD `, `Contact`, `FCRM`, `Sales Team`, `Field Commission`.
- İkinci tarama bir testtir. Test `tradehub_core` dosyalarını okur ve açık işlevi olan modülleri bulur.
- Test proje kuralındaki tabloları ve `User` tablosunu arar. 75 modül bu tablolardan birini anar.
- 75 modülün 11'i kapalı listededir. Kalan 64 modül incelendi ve açık bırakıldı.
- İncelenen her modülün yanında nedeni yazar. Liste `crm/tradehub_modulleri.py` dosyasındadır.
- Açık kalan 64 modülün hiçbiri CRM tablosu anmaz. Bu modüller yalnız kullanıcı, dosya, sürüm ve iş tablolarını anar.
- Yeni bir modül bu tablolardan birini anarsa test kalır. Modül okunmadan ve bir listeye yazılmadan test geçmez.
- `tradehub_core` kurulu değilse test atlanır. Atlama nedeni çıktıda `ATLANDI:` satırıyla yazar.

Ekip panelinin etkilenen çağrıları şunlardır:

- Ekip paneli dört genel Frappe işlevini çağırır: `frappe.client.get`, `frappe.client.get_count`, `frappe.desk.search.search_link` ve `frappe.desk.form.load.getdoctype`.
- Bu dört işlev çok projeli sitede proje kullanıcısına kapalıdır. Ekip panelinin bu çağrıları o kullanıcıda 403 alır.
- Ekip panelinin eski CRM ve satış ekibi ekranları da kapalı modülleri çağırır.
- Tek projeli sitede ve sistem yöneticisinde bu dört işlev eskisi gibi çalışır.
- Tek projeli sitede müşteri desteği ve muhasebe, kapalı modüllerin yalnız okuyan işlevlerini çağırır. Yazan işlevler 403 alır.

##### İzin kancaları

| Kanca | İş |
|---|---|
| `auth_hooks` | İstek kuralını uygular. Tek projeli sitede yalnız müşteri desteği ve muhasebe rolünde çalışır. |
| `permission_query_conditions` | Liste sorgusuna projenin koşulunu ekler. |
| `has_permission`, `*` anahtarı | Tek kaydın okunmasını, yazılmasını, silinmesini ve paylaşılmasını denetler. |
| `DocShare` kaydının `validate` olayı | Kaydın proje dışına paylaşılmasını durdurur. Paylaşılan kayıt izin kancalarını aşar. |
| `ToDo` kaydının `validate` olayı | Kaydın proje dışına atanmasını durdurur. Frappe CRM atanan kişiyi kaydın sahibi yapar. |
| Kayıt tablolarının `before_rename` olayı | Öteki projenin kaydının yeniden adlandırılmasını ve birleştirilmesini durdurur. |
| Adayın ve fırsatın `before_insert` olayı | Sahibi boş yeni kayda ekleyen proje kullanıcısını yazar. Böylece kayıt varsayılan projeye düşmez. |
| Ürünün `before_insert` olayı | Proje kullanıcısının eklediği ürüne projesini yazar. |
| `SP Proje` kaydının `after_insert` olayı | İkinci proje eklenince proje dışına açılmış eski paylaşımları siler. |
| `before_request` ve `before_job` | Öteki uygulamaların liste koşulunu parantezle sarar. |

- Kancalar yalnız proje kullanıcısında çalışır. Öteki herkeste görüş bildirmez.
- Kancalar yalnız daraltır. Hiçbir izni genişletmez.
- Kullanıcının projesi ve sitenin varsayılan projesi bir istekte bir kez okunur. Kapsam dışındaki tabloda hiç sorgu çalışmaz.
- Kanca hata verirse hata isteğe çıkmaz. Hata günlüğe yazılır.
- Kullanıcının projesi okunamadıysa CRM kayıt tablolarında satır görünmez. Bu tablolar yalnız CRM'indir.
- Aynı durumda genel tablolarda yalnız CRM kaydına bağlı satır gizlenir. Koşul yalnız sabitlerden kurulur.
- Genel tablolar yorum, dosya, yapılacak iş, etiket, sürüm ve e-posta tablolarıdır. Bu tablolar bütün sitenindir.
- Bozuk bir okuma pazaryerinin kendi satırlarını gizlememelidir. Pazaryerinin satırları o durumda da görünür.
- Paylaşım, atama ve yeniden adlandırma kancaları aynı durumda CRM kaydındaki işlemi reddeder.
- Proje kullanıcısında koşul kurulamadıysa satır görünmez.
- Kişide ve kurumda boş sahibin yerine kaydı açan kullanıcı geçer. Bu yüzden o iki tabloda sahip yazan kanca yoktur.
- Paylaşılan kayıt izin kancalarını aşar. Eski paylaşımları `proje_disi_paylasimlari_sil` yaması siler.

Kapsamdaki tablolar şunlardır:

| Tablo | Satırın projesi |
|---|---|
| `CRM Lead`, `CRM Deal`, `CRM Organization`, `Contact` | Sahibinin projesi. Sahip alanları `lead_owner`, `deal_owner` ve `sp_sahip` alanlarıdır. |
| `CRM Product` | `sp_proje` alanı. |
| `CRM Task`, `FCRM Note`, `CRM Call Log` | Bağlı olduğu adayın, fırsatın, kişinin ya da kurumun projesi. |
| `HD Ticket` | `sp_proje` alanı. Alan boşsa bağlı kayıt, o da yoksa sorumlu. |
| `Comment`, `Communication`, `File`, `ToDo`, `Tag Link`, `Version` | Bağlı olduğu CRM kaydının projesi. Kanca başka kayda bağlı satırda görüş bildirmez. |

- Sahibi ya da bağı olmayan satır, satırı açan kullanıcının projesindedir.
- Sahibin ya da açanın profili yoksa satır sitenin varsayılan projesindedir. Varsayılan proje belirsizse o satırı hiçbir proje kullanıcısı görmez.
- Kullanıcının kendi kişi kartı kendisine görünür. Kartta başka bir sahip yazıyorsa kart o sahibin projesindedir.
- Bu uygulamanın kendi tablolarında (`SP ...`) satış rolünün Frappe izni yoktur. O tablolar bu adreslerden hiç okunmaz.
- Kurulu olmayan uygulamanın tablosu kurala girmez. Örneğin Helpdesk kurulu değilse destek talebi koşulu hiç kurulmaz.

Öteki uygulamaların liste koşulu parantezle sarılır:

- Frappe, liste kancalarının koşullarını parantezsiz "and" ile birleştirir.
- Frappe CRM'in koşulu üst düzeyde "or" taşır ve parantezsiz döner. Örneğin not koşulu altı "or" parçasıdır.
- SQL'de "and", "or"dan önce işlenir. Bu yüzden proje koşulu yalnız komşu "or" parçasına bağlanıyordu.
- Bu yüzden ikinci projenin ortağı, birinci projenin kişiye ve kuruma bağlı 2 notunu listeledi.
- Sunucu her web isteğinde ve her arka plan işinde ilk sorgudan önce `kosullari_sar` işlevini çalıştırır.
- İşlev, kapsamdaki tablolara bağlı öteki uygulama kancalarını bulur. Her kancanın yerine bir sarmalayıcı koyar.
- Sarmalayıcı, üst düzeyde "or" taşıyan sonucu parantez içinde döndürür. Boş sonuç boş kalır.
- Üst düzeyde "or" taşımayan sonuç olduğu gibi kalır. O sonuç "and" ile güvenle birleşir.
- Bir ifadenin tamamını parantezlemek anlamını değiştirmez. Tek projeli sitede ve öteki uygulamada sonuç aynı kalır.
- Öteki uygulamanın dosyası değişmez. Değişen yalnız çalışan süreçteki işlev bağıdır.
- Bu uygulamanın kendi koşulu da her zaman parantez içinde döner.
- Tarayıcı "or" kelimesini tırnağa, ters tırnağa ya da paranteze bitişik yazılmışken de bulur. Örnek: ``a = 1 or`b` = 2``.
- Yorum işareti taşıyan koşul her zaman sarılır. Yorum parantezi gizleyebilir.
- Sarmanın bir sınırı vardır. Komut satırı sürecinde ilk liste sorgusu Frappe'nin kendi kancalarını sarmadan önce çağırır.
- Frappe 15.126'nın bu tablolara bağlı kendi koşulları üst düzeyde "or" taşımaz. Bu yüzden o ilk sorgu da doğru sonuç verir.

Ölçüm 23 Aralık 2026 Çarşamba günü gerçek HTTP isteğiyle yapıldı. İstekleri ikinci projenin işletme sahibi ve ortağı gönderdi. İki kullanıcının sonucu aynıdır.

| İstek | İzin listesinden önce | İzin listesinden sonra |
|---|---|---|
| `/api/method/frappe.ping?cmd=crm.api.session.get_users` | 200, 19 kullanıcı | 403 |
| Aynı istek, `cmd` alanı form gövdesinde | 200, 19 kullanıcı | 403 |
| Aynı istek, `cmd` alanı JSON gövdede | 200, 19 kullanıcı | 403 |
| `sales_partner_core.rest.yonlendir` adresi ve `cmd` alanı | 200, 19 kullanıcı | 403 |
| `frappe.model.mapper.make_mapped_doc`, `method=crm.api.dashboard.get_dashboard` | 200, sitenin panosu | 403 |
| `upload_file`, `method=crm.api.session.get_users` | 200 | 403 |
| `frappe.utils.global_search.search`, birinci projenin kişisinin adı | 200, 1 sonuç | 403 |
| `frappe.desk.listview.get_group_by_count`, `CRM Lead` | 200, 3 grup | 403 |
| `/api/resource/User` | 200, 19 kullanıcı | 403 |
| `/api/resource/CRM Lead` | 200, 0 satır | 403 |
| `frappe.client.get`, birinci projenin kişisi | 403 | 403 |
| `frappe.client.get`, hiç olmayan kişi | 404 | 403 |
| `frappe.client.validate_link`, birinci projenin kişisi | 200, kişinin adı | 403 |
| `/api/resource/Contact Phone?parent=Contact` | 200, 1 satır | 403 |
| `/api/v2/document/CRM Lead` | 200, 0 satır | 403 |
| `/api/v2/doctype/CRM Lead/count` | 200, sayı 0 | 403 |
| `/api/v2/method/CRM Lead/get_title` | 417 | 403 |
| `/app` | 200 | 403 |
| `/crm`, `/helpdesk` | 404 | 403 |
| `/printview`, birinci projenin kişisi | 403 | 403 |
| `/printview`, hiç olmayan kişi | 404 | 403 |
| `/%20app` (başında boşluk olan adres) | 200, yönetim ekranı | 403 |
| `/CRM%20Lead` | 200 | 403 |
| `/CRM%20Lead/<birinci projenin adayı>` | 403 | 403 |
| `/CRM%20Lead/<olmayan kayıt>` | 404 | 403, gövde aynı |
| `/crm%20lead/<birinci projenin adayı>` | 500 | 403 |
| `/apps`, `/third_party_apps`, `/search`, `/profile`, `/message` | 200 | 403 |
| `/me`, `/update-password` | 200 | 200 |
| `upload_file`, `file_url=<birinci projenin gizli dosyası>` | 403, Frappe'nin dosya izni | 403, istek kuralı |
| Birinci projenin gizli dosyası | 403 | 403 |
| `sales_partner_core.rest.yonlendir?yol=oturum` | 200 | 200 |
| `frappe.auth.get_logged_user` | 200 | 200 |

Aynı gün ikinci projenin ortağına geçici bir API anahtarı üretildi. Anahtar ölçümden sonra silindi.

| API anahtarıyla istek | İzin listesinden önce | İzin listesinden sonra |
|---|---|---|
| `crm.api.session.get_users` | 200, 19 kullanıcı | 403 |
| `/api/method/frappe.ping?cmd=crm.api.session.get_users` | 200, 19 kullanıcı | 403 |
| `/api/resource/User` | 200, 19 kullanıcı | 403 |
| `/api/resource/CRM Lead` | 200, 0 satır | 403 |
| `sales_partner_core.rest.yonlendir?yol=oturum` | 200 | 200 |

Aşağıdaki eski ölçümler izin kancalarını gösterir. Ölçüm izin listesinden önce yapıldı. O gün genel veri adresleri proje kullanıcısına açıktı.

İstekleri ikinci projenin işletme sahibi gerçek HTTP isteğiyle gönderdi.

| İstek | Kancalardan önce | Kancalardan sonra |
|---|---|---|
| `/api/resource/CRM Lead` | 12 satır, hepsi birinci projenin | 0 satır |
| `/api/resource/CRM Deal` | 10 satır | 1 satır, kendi fırsatı |
| `/api/resource/Contact` | 31 satır | 2 satır: kendi kişisi ve kendi kişi kartı |
| `/api/resource/CRM Organization` | 9 satır | 1 satır, kendi kurumu |
| `/api/resource/CRM Task` | 14 satır | 0 satır |
| `/api/resource/FCRM Note` | 8 satır | 0 satır |
| `/api/resource/File` | 5 satır | 3 satır. Üçü de hiçbir kayda bağlı olmayan açık dosyadır. |
| `/api/resource/Tag Link` | 9 satır | 0 satır |
| `crm.api.dashboard.get_dashboard` | Toplam aday sayısı 12 | 403 |
| `crm.api.session.get_users` | 19 kullanıcının adı ve adresi | 403 |
| Birinci projenin adayını adıyla okuma | 200 | 403 |

İkinci projenin ortağı (`Sales User` rolü) ile yapılan ölçüm şudur:

| İstek | Sarmadan önce | Sarmadan sonra |
|---|---|---|
| `/api/resource/FCRM Note` | 2 satır, ikisi de birinci projenin | 0 satır |
| `/api/resource/CRM Task` | 0 satır | 0 satır |

Destek talebi geçici destek rolleriyle ölçüldü. Roller ölçümden sonra geri alındı.

| İstek | Kanca yokken | Kanca varken |
|---|---|---|
| İkinci projenin sahibi, `/api/resource/HD Ticket` | 10 talep | 0 talep |
| İkinci projenin sahibi, birinci projenin talebini adıyla okuma | Okunur | 403 |
| Birinci projenin sahibi, `/api/resource/HD Ticket` | 10 talep | 9 talep, hepsi kendi projesinin |

- "Kanca yokken" sütunu aynı izin motoruyla süreç içinde ölçüldü. "Kanca varken" sütunu gerçek HTTP isteğiyle ölçüldü.
- Onuncu talebin projesi, bağı ve profili olan sorumlusu yoktur. Bu talebi profili olan kullanıcı Frappe adreslerinden göremez.

Üç karar bilerek verildi. Bunlar açık değil, kuraldır:

1. Profili olan sistem yöneticisi platform çalışanıdır.
   - İstek kuralı sistem yöneticisine uygulanmaz. O kullanıcı Frappe'nin bütün adreslerini açar.
   - Sistem yöneticisi her projenin ayarını okuyabilir. Örnek: e-posta ayarı ve abonelik.
   - İzin kancaları profili olan sistem yöneticisinin CRM listesini yine kendi projesine daraltır.
   - Bir projenin kendi çalışanına `System Manager` rolü verilmez.
2. Profili olmayan ve yalnız destek rolü olan kullanıcı platformun destek çalışanıdır.
   - Destek rolleri `Agent`, `Agent Manager` ve `Support Manager` rolleridir.
   - Proje kuralı bu kullanıcıyı bağlamaz. Bu kullanıcı her projenin destek talebini görür.
   - Bir projenin kendi destek çalışanının profili olmalıdır. Profil kullanıcıyı projeye bağlar.
3. Açık kalan `tradehub_core` modülleri taramayla seçildi.
   - Modüller satır satır okunmadı. İncelemede anma satırlarına ve açık işlevlerin koruma satırlarına bakıldı.
   - Bir modül CRM verisini başka bir modülün işleviyle okuyorsa tarama o modülü bulamaz.
   - `tradehub_core.api.v1.auth.check_email_exists` ucu misafire de açıktır. Uç bir adresin kayıtlı olduğunu söyler.

Bilinen sınırlar şunlardır:

- Tek projeli sitede müşteri desteği ve muhasebe dışındaki rollere hiçbir adres kapatılmaz. O rollerde yalnız izin kancaları çalışır.
- Proje kullanıcısı olmayan kullanıcı kuralın dışındadır. Örnek: yalnız pazaryeri rolü olan kullanıcı. O kullanıcı Frappe izninin verdiği her satırı görür.
- `/files` altındaki açık dosyalar adresini bilen herkese açıktır. Bu Frappe'nin kendi davranışıdır.
- Sarmanın komut satırı sürecindeki sınırı yukarıda yazar.
- Ekip kapısı bir isteğin içinde kullanıcıya yeni bir rol yazabilir. İstek kuralı o istekte eski role göre karar vermiştir.
- Sonraki istekte kural yeni rolü görür. İzin kancaları yeni rolü aynı istekte görür.
- Ölçüm sırrını bilen biri teknik ölçüm kullanıcısı olarak izinli adresleri çağırabilir. O kullanıcının hiçbir tabloda izni yoktur.

Denetlenmeyen yerler şunlardır. Bu yerlerde açık olup olmadığı bilinmiyor:

- Anlık bildirim kanalı (`socket.io`) denenmedi.
- OAuth belirteciyle gelen istek gerçek bir OAuth istemcisiyle denenmedi. API anahtarıyla gelen istek denendi. İkisi aynı kancadan geçer.
- Katalog jetonu ve MCP anahtarı gerçek bir jetonla denenmedi. Yem istek geçersiz jetonla ve süreç içinde denendi.
- Tek projeli sitede `/app` ve `/crm` ekranları tarayıcıda denenmedi.
- Sistem yöneticisinin çağırabildiği Frappe CRM ve Helpdesk uçları tek tek denetlenmedi.

Testler `crm/test_frappe_yollari.py` ve `crm/test_frappe_yollari_http.py` dosyalarındadır. İkinci dosya çalışan sunucuya gerçek istek atar. Kod değişince önce `backend` servisini yeniden başlatın. Gerçek HTTP testleri şu komutla çalışır:

```sh
docker compose exec -T -e SP_ORNEK_PAROLA=<örnek kullanıcıların parolası> backend \
  bench --site sales-partner.localhost run-tests --app sales_partner_core --skip-before-tests \
  --module sales_partner_core.crm.test_frappe_yollari_http
```

- Parola yoksa testler atlanır. Atlama nedeni çıktıda `ATLANDI:` satırıyla yazar.
- Üç test çalışan sitede geçici kayıt yazar ve sonunda siler. Kayıtlar iki geçici kullanıcı ve birkaç gizli dosyadır.
- Geçici kullanıcının adresi ve geçici dosyanın adı `sp-http-gecici-` ile başlar. Parola her çalışmada rastgele üretilir.
- Bir geçici kullanıcı API anahtarı alır. Öteki `System Manager` rolü alır. Örnek kullanıcılara rol ya da anahtar yazılmaz.
- Süreç yarıda kesilirse geçici kayıt sitede kalır. Sonraki çalışma o kayıtları başta süpürür.
- Geçici kullanıcı profil, aday ve görev yazınca kod sayaçları ilerler. Temizlik bu sayaçları geri alır.
- Sayaç hiçbir zaman tabloda duran en büyük kodun altına inmez. Böylece sonraki kod var olan kodla çakışmaz.
- tradehub_core iki günlük tutar: `Role Change Log` ve `Authorization Decision Log`. Uygulama bu satırların silinmesini yasaklar.
- Testler bu yasağı aşmaz. Geçici kullanıcıya rol verilince ve dosya yüklenince yazılan günlük satırları sitede kalır.
- Örnek kullanıcıda fazladan bir rol ya da bir API anahtarı varsa testler atlanmaz, kalır.

Yazma izni role göre değişir. Kural tek yerdedir: `crm/yetki.py` dosyasındaki `yazma_izni` işlevi.

| Rol | Yazma izni |
|---|---|
| Sahip | Bütün kayıtlara yazar, kayıt siler, geri alır ve birleştirir. |
| Operasyon | Bütün kayıtlara yazar ve ürün kataloğunu yönetir. Kaydı ve dosyayı siler, sileni geri alır. Kayıt birleştiremez. |
| Müşteri desteği | Talebi, hazır yanıtı, kişiyi, kurumu, adayı, görevi ve notu yazar. Fırsatı ve teklifi yalnız okur. Hiçbir kaydı silemez. |
| Muhasebe | Kayıtları okur. Teklifin durumunu değiştirir ve abonelik ödemesine karar verir. Başka yazma yapamaz. |
| Ağ lideri | Kendi kayıtlarına ve ekibindeki üyelerin kayıtlarına yazar. Bu kayıtları birleştirir. Kendi notunu, görüşmesini ve açtığı görevi siler. |
| Ortak | Yalnız kendi kayıtlarına yazar. Kendi kayıtlarını birleştirir. Kendi notunu, görüşmesini ve açtığı görevi siler. |

- Muhasebe aday, fırsat, kurum, görev, not ve görüşme yazamaz.
- Muhasebe teklif hazırlayamaz, dosyadan aday ekleyemez ve e-posta gönderemez.
- Muhasebe arama, dışa aktarma ve önizleme uçlarını kullanır.
- Muhasebenin kayıt yazması 403 `salt-okur` döner. Cümle şudur: "Muhasebe rolü bu kaydı değiştiremez. Kaydı yalnız okuyabilir."
- Operasyonun birleştirmesi 403 `silemez` döner. Silme kuralları "Silme, geri alma ve düzeltme" bölümündedir.
- Müşteri desteğinin fırsat ve teklif yazması 403 `salt-okur` döner. Birleştirmesi ve silmesi 403 `silemez` döner.
- Öteki yasak yazmalar 403 `yetki-yok` döner. Örneğin muhasebe e-posta gönderemez.
- Ön yüzün örnek API'si muhasebenin e-posta göndermesini engellemez. Sunucu engeller. Bu fark bilerek bırakıldı.
- `GET /crm/izinler` oturumdaki kullanıcının izinlerini verir. Ekran düğmeyi bu yanıta göre gösterir.
- Ağ lideri ekibindeki üyenin kurumunu değiştirir ve adayını fırsata dönüştürür.
- Frappe CRM lidere üyenin kaydında izin vermeyebilir. Sunucu bu kayıtlarda Frappe'nin izin denetimini atlar. Kapsamı `Sales Team` kaydı belirler.

#### Müşteri desteği rolü

Rolün kodu `destek`, adı "Müşteri desteği" olur. Bu rol satıştan sonra müşteriyle ilgilenen kişi içindir. Frappe rolü `Sales Manager` olur.

| İş | İzin |
|---|---|
| Destek talebi açmak, yanıtlamak, üstlenmek ve başkasına atamak | Var |
| Hazır yanıtları yönetmek | Var |
| Aday, kişi, kurum, görev, not, görüşme ve randevu yazmak | Var |
| Kayda dosya eklemek ve kayıttan e-posta göndermek | Var |
| Fırsatı ve teklifi okumak | Var |
| Fırsatı ve teklifi yazmak ya da adayı fırsata dönüştürmek | Yok |
| Kaydın sorumlusunu değiştirmek ve kayıtları topluca devretmek | Yok |
| Silmek, birleştirmek ve dosyadan kayıt eklemek | Yok |
| Ürünleri, ayarları, kullanıcıları ve denetim kaydını yönetmek | Yok |
| Destek raporunu görmek | Var |
| Satış raporunu, huniyi ve satış toplamlarını görmek | Yok |
| Hakediş ve ödeme bilgisini görmek | Yok |

- Hakediş uçlarının hepsi bu role 403 `yetki-yok` döner. Kapı tek yerdedir: `baglam.py` dosyasındaki `hakedis_kapisi` işlevi.
- Kapı izin listesiyle çalışır. Listede olmayan yeni bir rol hakediş bilgisini göremez.
- Tek fırsatın tutarı görünür. Toplam alanları bu rolde `null` olur. Örneğin `toplam_tutar` ve `acik_tutar` boş gelir.
- Asistan bu role yalnız CRM kayıtlarından cevap verir. Hakediş ve satış toplamı söylemez.
- Sorumlusu olmayan yeni talep gelince sistem bu role hemen bildirim yazar. Kod `crm/talep_haberi.py` dosyasındadır.
- Sabah işi `talep-bekliyor` ve `sorumlu-yok` kurallarını bu role de yazar. Yalnız destek talepleri yazılır.
- Yetki testleri `crm/test_destek_rolu.py` dosyasındadır. Test yol tablosundaki bütün uçları gezer.

### Örnek veri ve bugünün günü

```sh
docker compose exec -T backend bench --site sales-partner.localhost \
  execute sales_partner_core.crm.tohum.calistir
docker compose exec -T backend bench --site sales-partner.localhost \
  set-config sp_bugun 2026-11-18
```

- İlk komut ön yüzün örnek CRM kayıtlarını yükler. Komut yeniden çalışınca kayıt çoğalmaz.
- Örnek ortaklar şunlardır: `istoc-cozum-05` ortak, `istoc-cozum-03` ağ lideri, `istoc-cozum-01` ortak.
- Komut ikinci bir örnek proje de kurar: `segika`.
- İkinci projenin iki kullanıcısı vardır: `sahip.segika@ornek.test` işletme sahibi ve `ortak.segika@ornek.test` ortak.
- İkinci projenin kataloğu üç Segika paketidir: `URN-0006`, `URN-0007` ve `URN-0008`. Birinci projenin kataloğu beş üründür.
- İkinci projenin e-posta ayarı, kuru, çözüm süreleri ve aboneliği de ayrıdır. Değerler ön yüzün örnek API'sindeki değerlerdir.
- İkinci projenin bir kurumu, bir kişisi ve bir fırsatı vardır: `KRM-5001`, `KSI-5001` ve `FRS-5001`.
- Böylece yerel sitede iki işletmenin ayarları yan yana görünür. Her işletme yalnız kendi ayarını görür.
- Örnek veri 18 Kasım 2026 Çarşamba gününe göre yazıldı. `sp_bugun` ayarı sunucunun "bugün" saydığı günü değiştirir.
- `sp_bugun` ayarı yoksa sunucu gerçek günü kullanır.
- Destek taleplerinin çözüm süresi saate de bakar. Saat şu sırayla bulunur:
  1. `sp_simdi` ayarı doluysa sunucu o zamanı kullanır. Örnek: `set-config sp_simdi "2026-11-18 10:00:00"`.
  2. `sp_simdi` yoksa ve `sp_bugun` doluysa gün `sp_bugun` günüdür. Saat sunucunun o anki saatidir.
  3. İki ayar da yoksa sunucu gerçek zamanı kullanır.
- Testler `sp_simdi` ayarını 18 Kasım 2026 Çarşamba günü saat 10:00 yapar. Yerel sitede bu ayar yoktur.
- Örnek veri yüklüyken CRM yanıtları `X-Ornek-Veri: 1` başlığını taşır.

### CRM testleri

```sh
docker compose exec -T backend bench --site sales-partner.localhost set-config allow_tests true
docker compose exec -T backend bench --site sales-partner.localhost run-tests --app sales_partner_core
docker compose exec -T backend bench --site sales-partner.localhost set-config allow_tests false
```

Testler `crm/test_crm.py`, `crm/test_destek.py`, `crm/test_yonetim.py`, `crm/test_proje_yalitimi.py`, `crm/test_ayar_yalitimi.py`, `crm/test_excel_aktarim.py`, `crm/test_frappe_yollari.py`, `crm/test_frappe_yollari_http.py`, `crm/test_okuma_yazilari.py`, `crm/test_okuma_yazilari_http.py`, `crm/test_canli_kurulum.py`, `crm/test_yardim.py` ve `hakedis/test_frappe.py` dosyalarındadır. Her test yazdığını geri alır. `sales_partner_core/sinama.py` bir isteği gerçek yönlendiriciden geçirir. 23 Aralık 2026 Çarşamba günü uygulamanın 992 bench testi geçti. 1 test atlandı.

### Arama, dışa aktarma ve içe aktarma

- `GET /crm/ara?q=` adaylarda, fırsatlarda, kişilerde, kurumlarda ve tekliflerde arar. Arama en az 2 harf ister.
- Aranan alanlar listelerin arama kutusuyla aynıdır. Listede bulunan kayıt burada da bulunur. Teklif koduyla aranır.
- Adı, kodu, e-postası ya da telefonu tam eşleşen kayıt en üsttedir. Sonra tür sırası, sonra ad sırası gelir.
- `tur` yalnız o türü verir. `turler` alanı her türün sayısını taşır. Bu sayılar `tur` seçimine bağlı değildir.
- Bir istek 30 kayıt verir. Sonraki kayıtlar `sayfa` ile istenir.
- Arama önce dizinleri okur. Sonra yalnız istenen sayfanın kayıtlarını okur.
- 50.000 adaylı denemede bir arama yaklaşık 500 ms sürdü. Ölçüm 26 Aralık 2026 Cumartesi günü yapıldı.

#### Son bakılan kayıtlar

- Ekran, kayıt sayfası açılınca `POST /crm/son-bakilanlar` isteğini gönderir. Gövde `kayit_turu` ve `kayit_kodu` taşır.
- `GET /crm/son-bakilanlar` kullanıcının oturumdaki projede açtığı son 10 kaydı verir.
- `SP CRM Son Bakilan` satırı yalnız kaydın türünü ve kodunu taşır. Ad ve açıklama her okumada kayıttan gelir.
- Silinen kayıt ve kullanıcının artık göremediği kayıt bu yüzden listede yer almaz.
- Backend kullanıcı başına 30 satır saklar. Eski satırları yeni satır yazılırken siler.
- Frappe CRM kipinde bu tablo yoktur. O kipte tür ve kod kullanıcının tarayıcısında durur.

#### Toplu işlem

- `POST /crm/toplu-islemler` seçilen kayıtlarda aynı işi yapar. Kayıt türünün işleri aşağıdaki tablodadır.

| Kayıt türü | İş | Ne olur? |
|---|---|---|
| `aday` | `devret`, `durum` | Temsilci ya da durum değişir. |
| `firsat` | `devret`, `asama` | Temsilci ya da aşama değişir. |
| `kisi`, `kurum` | `devret` | Temsilci değişir. |
| `gorev` | `devret` | Görevin bağlı olduğu kayıt yeni temsilciye geçer. |
| `gorev` | `gun` | Görevin günü `bitis_tarihi` olur. |
| `gorev` | `tamamla` | Görev biter. |
| `talep` | `devret` | Destek talebinin sorumlusu değişir. |

- Görevin ayrı bir sorumlusu yoktur. Görevin sorumlusu, bağlı olduğu kaydın temsilcisidir.
- Aynı kayda bağlı iki görev seçildiyse kayıt bir kez geçer.
- Backend her kaydı tekil işlemin koduyla değiştirir. Yetki, sürüm denetimi, geçmiş ve denetim kaydı aynıdır.
- `kayitlar` en çok 100 kayıt taşır. Bu iş istek içinde biter.
- `suzgec` listeye uyan bütün kayıtları seçer. `beklenen_sayi` listedeki sayıdan farklıysa yanıt 409 `secim-degisti` olur.
- 100 kayıttan çok seçim `frappe.enqueue` ile `long` kuyruğunda işlenir. İşi kullanıcının isteği başlatır. Zamanlanmış iş yoktur.
- `GET /crm/toplu-islemler/<kod>` ilerlemeyi, değişen sayıyı ve değişmeyen kayıtların nedenini verir.
- İş 10 dakika ilerlemezse durumu `yarim` olur. O ana kadar değişen kayıtlar değişmiş kalır.
- Randevu günü ve yeni telefon numarası topluca yazılmaz. Bu bilgiler her müşteride ayrıdır.
- Talebin yeni sorumlusu `degerler.sahip_kodu` alanındadır. İzin tekil atamayla aynıdır.
- Sorumlunun kodu, talep listesinin `sorumlular` alanındaki kodlardan biridir. Atama izni olmayan kullanıcıda bu liste boştur.
- Yeni temsilci ya da yeni sorumlu bütün iş için tek bildirim alır. Kayıt başına bildirim ve e-posta gitmez.
- 50.000 adaylı denemede 100 adayın devri 9,3 saniye sürdü. 100 adayın durumu 4,4 saniyede değişti. Ölçüm 26 Aralık 2026 Cumartesi günü yapıldı.

#### Kayıtlı görünümler

- `/crm/kayitli-gorunumler` bir listenin arama, filtre, sıra, sütun ve görünüm seçimini adıyla saklar.
- Kullanıcı bir listede en çok 20 görünüm saklar. Ad en çok 40 harftir ve listede tektir.
- İşletme sahibi ve operasyon görünümü ekibe açar. Ekibe açık görünümü yalnız bu roller değiştirir ve siler.
- Görünüm yetki vermez. Kullanıcı açtığı görünümde yine yalnız görebildiği kayıtları görür.
- Frappe CRM kipinde görünümler tarayıcıda durur ve ekibe açılmaz. Toplu işlem o kipte yoktur.

#### Dışa aktarma

`GET /crm/disa-aktar?tur=&bicim=` bir listeyi dosya olarak verir. Listeler aday, fırsat, kişi ve kurum listeleridir.

| `bicim` | Dosya | Örnek dosya adı |
|---|---|---|
| verilmez ya da `csv` | CSV dosyası. UTF-8 işaretiyle başlar ve noktalı virgülle ayrılır. | `adaylar.csv` |
| `xlsx` | Tek sayfalı Excel dosyası. Sayfanın adı "Adaylar", "Fırsatlar", "Kişiler" ya da "Kurumlar" olur. | `adaylar.xlsx` |

- Tanınmayan `bicim` değeri 400 `bicim-gecersiz` döner. Cümle şudur: "Dosya biçimini listeden seçin."
- Boş `bicim` değeri de tanınmayan değerdir. Sunucu önce `tur` değerini denetler.
- İki dosya aynı tablodan üretilir. Başlıklar, satırlar ve sıra aynıdır.
- Kayıt türünün açık özel alanları son sütunlar olur. Bu kural dört listede de geçerlidir.
- İzin, kapsam ve proje kuralı iki dosyada aynıdır. Ortak yalnız kendi kayıtlarını indirir.
- İki dosya denetim kaydına aynı cümleyi yazar. Cümle dosyanın türünü söylemez.
- Dışa aktarma bir `GET` isteğidir. Frappe `GET` isteğinin yazdıklarını geri alır.
- Bu yüzden uç Frappe'ye yazıyı kesinleştirmesini söyler. Denetim kaydı böylece kalıcı olur.

Excel dosyasının hücre kuralı şudur:

- CSV dosyasında düz sayı yazan değer sayı hücresidir. Örnekler fırsatın tutarı ve sayı türündeki özel alandır.
- Öteki bütün değerler metin hücresidir. Metin CSV hücresindeki metnin aynısıdır.
- Tarih de metin hücresidir. Örnek: `2026-11-30`. Böylece Excel tarihi kendi biçimine çevirmez.
- Boş değer boş hücredir. Hücre hiç yazılmaz.
- Dosyayı `openpyxl` yazar. Bu kütüphane Frappe ile gelir. Yeni bir bağımlılık eklenmedi.

Formül koruması iki dosyada da vardır:

- Bazı metinler formül gibi başlar. Bu metinler `=`, `+`, `-`, `@`, sekme ya da satır başı ile başlar.
- Sunucu bu metnin başına kesme işareti koyar. Böylece Excel hücreyi çalıştırmaz.
- Telefon `+` ile başladığı için bu kurala girer. Örnek: `'+90 555 000 01 02`.
- Excel dosyasında bu değer metin hücresidir. Dosyada hiç formül hücresi yoktur.

#### İçe aktarma

- `POST /crm/ice-aktar/onizle` dosyayı denetler, kayıt eklemez. `POST /crm/ice-aktar` yalnız yeni satırları ekler.
- İçe aktarma üç listeyi ekler: aday, kişi ve kurum. Gövdedeki `liste` alanı listeyi seçer. Alan yoksa liste adaydır.
- Dosya iki biçimde gelir. `csv` alanı CSV metnidir. `satirlar` alanı Excel'den çevrilmiş satır listesidir.
- İki alan birlikte gelirse sunucu `satirlar` alanını kullanır. Excel ve CSV dosyasını ön yüz satırlara çevirir.
- Sınırlar iki biçimde de aynıdır. Dosya en çok 50 sütun olur. Hemen eklenen dosya en çok 500 satırdır. Arka planda eklenen dosya en çok 50.000 satırdır. Bir hücre en çok 500 harf olur. Her hücre metin olmalıdır.
- Aday ve kişi listesi "Ad" başlığını ister. Kurum listesi "Ad", "Sektör" ve "Şehir" başlığını ister.
- Kişinin kurumu, satış temsilcisinin kendi kurumlarında adıyla aranır. Kurum yoksa satır hatalıdır.
- Kişide benzer kayıt e-postaya ya da ad ile kuruma bakar. Kurumda benzer kayıt ada bakar.
- Ülke kodu yazılmamış Türkiye numarası `+90` ile tamamlanır. Kuralı `crm/telefon.py` uygular.
- 10 haneli, `0` ile 11 haneli, `90` ile 12 haneli ve `0090` ile 14 haneli yazım tamamlanır. `5321234567.0` yazımı da tamamlanır.
- Öteki numaralar tahmin edilmez. Numara geçersizse satır hatalıdır.
- Adayda benzer kayıt tamamlanan numarayla da aranır. `tamamlanan_telefon_sayisi` tamamlanan numaraların sayısıdır.
- Kurumun telefon sütunu yoktur.
- E-posta adresi Türkçe kurala göre küçültülmez. Türkçe kural "I" harfini "ı" yapar ve adres eşleşmez.
- Ortağın içe aktardığı kaydın sorumlusu kendisidir. Yönetim ekibi üç listede de satış temsilcisini seçer.
- Yönetim ekibi yalnız kendi projesindeki temsilciyi seçebilir.

Kullanıcı sütunları kendi eşleyebilir:

- `GET /crm/ice-aktar/sablon` örnek Excel ya da CSV dosyasını verir. Dosyadaki örnek satır içe aktarılmaz.
- `POST /crm/ice-aktar/sutunlar` her sütunun alanını bulur. "Firma", "Cep Tel" ve "Mail" gibi yaygın başlıklar için alan önerir.
- Yanıttaki cümle tanınmayan sütunları adıyla söyler.
- Gövdedeki `esleme` alanı sütunların alan kodlarını sırayla taşır. Atlanan sütun `null` olur.
- `esleme` yoksa sunucu yalnız listenin kendi başlıklarını ve özel alan adlarını tanır.

500 satırdan büyük dosya arka planda aktarılır:

- `POST /crm/ice-aktar/isler` satırları `SP CRM Ice Aktarim` kaydına yazar ve işi `long` kuyruğuna koyar. Zamanlanmış iş yoktur.
- İş satırları 25 satırlık parçalarla ekler. Parçanın kayıtları ve ilerlemesi aynı işlemde kesinleşir.
- İşçi kapanırsa iş `durdu` görünür. Kullanıcı `POST /crm/ice-aktar/isler/{kod}/devam` ile işi sürdürür.
- Sürdürülen iş kaldığı satırdan başlar. Eklenen kayıt yeniden eklenmez.
- Aynı dosyanın bitmemiş işi varsa yeni iş açılmaz, o iş döner. Başka iş sürüyorsa sunucu 409 döner.
- İş bitince dosyanın satırları silinir. Eklenmeyen ilk 200 satır ve nedeni kalır.
- Yarıda kalan işin satırları iş bitene ya da kullanıcı işi bırakana kadar durur. Bu satırlar kişisel bilgi taşıyabilir.
- Kullanıcı `POST /crm/ice-aktar/isler/{kod}/birak` ile bitmemiş işi bırakır. Sunucu satırları ve eklenmeyen satır listesini o anda siler.
- Bırakılan işin eklediği kayıtlar kalır. İşçi çalışıyorsa sıradaki parçayı eklemeden durur. Biten iş bırakılamaz, sunucu 409 döner.
- Aktarımın çalışması için sitede `long` kuyruğunu dinleyen bir işçi gerekir.

İçe aktarma özel alan sütunlarını da okur. Kural üç listede de aynıdır:

- Sunucu her başlığı önce temel başlıklarda arar. Bulamazsa başlığı özel alanlarda arar.
- Aranan alan çağıranın projesinin alanıdır, dosyanın kayıt türüne aittir ve açıktır.
- Başlık alanın adına eşitse sütun o alana okunur. Baştaki ve sondaki boşluk atılır.
- Büyük küçük harf Türkçe kurala göre yok sayılır. Örnek: "İLGİLENDİĞİ PAKET" başlığı "İlgilendiği paket" alanıdır.
- Kapalı alanın, başka kayıt türünün alanının ve başka projenin alanının sütunu atlanır. Hücresi denetlenmez.
- Aynı alan iki sütunda varsa son sütun geçerlidir. Son sütunun hücresi boşsa alan boş kalır.
- Boş hücre değer yazmaz.

Hücre alanın türüne göre okunur:

| Alan türü | Kabul edilen yazım |
|---|---|
| Metin | Her metin. En çok 200 harf. |
| Sayı | `12`, `12.5` ya da `12,5`. Binlik ayracı yazılmaz. Sayı 0 ya da daha büyük olmalıdır. |
| Seçim | Seçeneğin adı ya da kodu. Adda büyük küçük harf Türkçe kurala göre yok sayılır. |
| Tarih | Yıl, ay ve gün. Örnek: `2026-11-13`. |
| Evet ya da hayır | `Evet`, `Hayır`, `hayir`, `true` ya da `false`. |

- Değeri formun kuralı doğrular. Aday için `aday`, kişi için `kisi-duzenle`, kurum için `kurum-duzenle` formu kullanılır.
- Geçersiz değer satırı hatalı yapar. Cümle alanın adını söyler. Örnek: "Çalışan sayısı alanını düzeltin."
- Zorunlu özel alanın hücresi boşsa satır hatalıdır. Örnek cümle: "Bölge alanını doldurun."
- Zorunlu özel alanın sütunu dosyada yoksa her satır hatalıdır. Cümle aynıdır.
- Hatalı satır eklenmez. Öteki satırlar eklenir.
- Önizleme satırı `ozel_alanlar` alanını taşır. Alan yalnız eklenecek satırda doludur.
- Alan okunan değerleri kayıt sayfasındaki yazımla verir. Örnek: sayı `12.5`, tarih "1 Aralık 2026 Salı".

İçe aktarma, dışa aktarmanın koyduğu kesme işaretini geri alır:

- Kural kesme işaretiyle başlayan hücrede işler. Hücrenin ikinci harfi formül harfi olmalıdır.
- Formül harfleri `=`, `+`, `-`, `@`, sekme ve satır başıdır.
- Sunucu bu hücrenin başındaki kesme işaretini atar. Örnek: `'+90 555 000 01 02` telefonu `+90 555 000 01 02` olur.
- Öteki hücrelerde kesme işareti kalır. Örnek: `'Ege` metni `'Ege` olarak yazılır.
- Kural temel sütunlarda ve özel alan sütunlarında geçerlidir.
- Böylece dışa aktarılan aday, kişi ve kurum dosyası değiştirilmeden geri içe aktarılır. Özel alan değerleri aynı kalır.
- `Kod`, `Durum`, `Sorumlu` ve `Kayıt günü` sütunları içe aktarmada tanınmaz ve atlanır.
- Kayıtlar yerindeyse satırlar "benzeri var" sayılır ve eklenmez.

Testler `crm/test_excel_aktarim.py`, `crm/test_ice_aktarim_liste.py` ve `crm/test_crm.py` dosyalarındadır.

### E-posta ve teklif belgesi

Sağlayıcı Mailgun'dur. Gönderimin iki yolu vardır. Yolu projenin `SP Eposta Ayarlari` kaydındaki "Gönderim yolu" alanı seçer.

E-posta ayarları projeye aittir. Her projenin bir kaydı vardır. Kaydın adı projenin kodudur. Gönderim, önizleme, imza ve teklif belgesi çağıranın projesinin ayarını kullanır.

| Yol | Nasıl çalışır |
|---|---|
| `frappe-hesabi` | Olağan yol. E-posta Frappe'nin e-posta kuyruğuna girer. Kuyruk e-postayı adı ayarda yazan "Email Account" kaydıyla gönderir. |
| `mailgun-api` | E-posta arka plan işinde Mailgun'ın HTTP adresine gönderilir. Bu yol gerçek Mailgun hesabıyla denenmedi. |

- Her gönderim bir `Communication` kaydı açar. Frappe CRM e-postayı kaydın zaman akışında bu kayıtla gösterir.
- Her gönderim kaydın geçmişine "eposta" olayı yazar.
- Aynı `Idempotency-Key` başlığıyla gelen ikinci istek ikinci e-postayı göndermez.
- Gizli anahtar hata günlüğüne yazılmaz. Frappe geliştirici kipinde hatanın izine yerel değişkenleri de yazar.
- Frappe adında `key`, `secret`, `token` ya da `password` geçen değişkeni maskeler. Türkçe adı maskelemez.
- Bu yüzden açık anahtar `api_key` ve `imza_key` adlı değişkenlerde durur.
- Mailgun isteği `_mailgun_cagir` işlevinden geçer. Kütüphanenin içindeki hata bu işlevden yeni bir hata olarak çıkar.
- Böylece kütüphanenin anahtarı taşıyan çerçeveleri hata günlüğüne girmez.
- E-postanın HTML'ini sunucu üretir. Şablon `crm/eposta_sablonu.py` dosyasındadır. Hazır metinler `crm/veri/eposta.json` dosyasındadır.
- Kuyruğa önizlemenin HTML belgesi girer. Müşteri önizlemede ne varsa onu görür.
- Frappe'nin kendi e-posta kabı kullanılmaz. O kap e-postanın altına "Sent via ERPNext" yazar.
- "Email Account" kaydındaki imza ve alt yazı bu e-postalara eklenmez. İmzayı CRM yazar.
- Kurum adının sonundaki sorumlu kodu müşteriye yazılmaz. Kural `musteriye_kurum_adi` işlevindedir.

Kullanıcı metni e-postanın üstünde değiştirir. Kuralı şudur:

- Değişebilen her metin HTML gövdede `data-metin` özniteliği taşır. Özniteliğin değeri metnin anahtarıdır.
- İstek değişen metinleri `metinler` alanında taşır. Anahtarı olmayan metin hazır metindir.
- Boş metnin yerine hazır metin yazılır. HTML etiketleri düz yazı olur.
- Konu en çok 120, giriş ve kapanış en çok 1.200, kısa e-postanın metni en çok 4.000 karakterdir. Öteki metinler en çok 400 karakterdir.
- `duzenleme_html` düzenleme ekranının belgesidir. Yalnız bu belgede imzanın boş satırları da çizilir.
- Değiştirilebilen metinleri `data-metin` özniteliği işaretler. Müşteriye giden `html` bu işareti taşımaz.
- Ekran taslağı `GET` ve `PUT /crm/eposta/taslak` uçlarıyla okur ve kaydeder. E-posta gidince sunucu taslağı siler.
- Önizleme `kaynak_izi` değerini verir. Alıcı, yanıt adresi ya da teklif değişince bu değer de değişir.
- Ekran gönderirken gördüğü `kaynak_izi` değerini yollar. Değer eskiyse sunucu göndermez ve 409 `onizleme-eski` döner.
- Aynı `Idempotency-Key` değişen bir metinle gelirse sunucu göndermez. Yanıt 409 `onceki-gonderildi` olur.
- İki şablon aynı çıktıyı verir: `crm/eposta_sablonu.py` ve örnek API'nin şablonu. Beklenen çıktı `crm/veri/sablon_eslik.json` dosyasındadır.
- Şablonu değiştirince `node sales_partner_core/crm/veri/eslik_uret.mjs frontend` komutunu çalıştırın.

Kısa e-posta (`tur: "kisa"`) şablonsuz e-postadır. Kuralı şudur:

- Kısa e-posta adaya ya da fırsata gider. Kullanıcı konuyu `kisa:konu`, düz metni `kisa:govde` anahtarıyla yollar.
- Boş satır yeni paragraf açar. Tek satır sonu aynı paragrafta alt satıra geçer.
- Sunucu metnin altına imzayı, künyeyi ve abonelikten çıkma satırını ekler.
- Aranmak istemeyen müşteriye kısa e-posta da gitmez. Yanıt 409 `aramayin` olur.
- Kısa e-posta kuyruktan, geçmişten ve denetim kaydından tanıtım e-postasıyla aynı yoldan geçer.
- Kısa e-posta adayın "Tanıtım e-postası" durumunu değiştirmez.

CC, BCC ve dosya eki üç e-posta türünde de vardır. Kurallar `crm/eposta_ekleri.py` dosyasındadır:

- İstek adresleri `cc` ve `bcc` listelerinde taşır. Bir listede en çok 10 adres olur.
- Müşteri CC adreslerini görür. BCC adresi hiçbir iletinin başlığında yazmaz.
- Abonelikten çıkan adres ve projedeki "Aramayın" kaydının adresi eklenemez. Yanıt 400 olur.
- Müşteri abonelikten çıktıysa e-posta CC ve BCC adreslerine de gitmez.
- İstek dosyaları `ekler` listesinde `SP CRM Ek` koduyla taşır. En çok 5 dosya ve toplam 10 MB eklenir.
- Dosya e-postanın bağlı olduğu kaydın dosyası olmalıdır. Kullanıcının göremediği dosya 404 döner.
- Mailgun HTTP yolunda dosyayı arka plan işi okur. Dosya bu arada silindiyse e-posta gitmez ve gönderim "hata" olur.
- CC ya da BCC adresinin teslim hatası müşterinin sonucunu değiştirmez.

Logo e-postaya PNG resmi olarak girer. Resim, e-postanın gizli bir ek parçasıdır. Bu yönteme CID denir. Dışarıdan resim yüklenmez.

- Şablon resmi HTML'in içine yazar, çünkü ekrandaki önizleme CID resmini gösteremez.
- E-posta giderken `crm/eposta_resmi.py` resmi ek parçaya çevirir. Frappe kuyruğu ve Mailgun yolu aynı işlevi kullanır.
- HTML'in içinde kalan resme Outlook uyarı verir. Gmail ve SOGo o resmi göstermez.
- Resim görünmezse yerinde marka adı yazar. Safari ailesi bu yazı yerine boş çerçeve gösterir.
- Resim ve çizim projenin `eposta.json` dosyasındaki `logo` alanındadır. Web sayfaları çizimi kullanır.

Projenin tasarımı projenin `eposta.json` dosyasındadır. `renk` ve `tasarim` alanları bu dosyada durur.

| Proje | Tanıtım e-postasının tasarımı |
|---|---|
| `segika` | Segika'nın e-posta hazırlama sayfasındaki tasarımdır. |
| `istoc` | Thoptan ve iStoc için onaylanan tasarımdır. Üstte Thoptan logosu ve "connect to istoc.com" yazar. |
| `thoptan` | iStoc ile aynı onaylı tasarımdır. Metin tek dosyada durur. `veri/thoptan/eposta.json` yalnız Thoptan'ın markasını, logosunu, firma unvanını ve e-posta adresini taşır. |

- iStoc ve Thoptan formunda randevu alanları vardır. Gün, saat, görüşme türü ve bağlantı yazılır.
- Günü olmayan randevu 400 döner. `https://` ile başlamayan görüşme bağlantısı da 400 döner.
- iStoc'un teklif e-postası iStoc logosunu taşır. Çünkü ekteki teklif belgesi iStoc adınadır.

E-postanın öteki kuralları şunlardır:

- Teklif e-postasına `Teklif-<kod>.pdf` dosyası eklenir. Aynı dosyayı `GET /crm/teklifler/{kod}/pdf` de verir.
- Taslak teklifin durumu e-posta gerçekten gidince "gonderildi" olur. E-posta sırada beklerken teklif taslak kalır.

Gönderimin sonucunu `crm/eposta_sonucu.py` dosyası yazar:

| Durum | Ekrandaki ad | Ne zaman yazılır? |
|---|---|---|
| `kuyrukta` | Gönderim sırasında | E-posta sıraya girince. |
| `gonderildi` | Gönderildi | E-posta hizmeti e-postayı alınca. |
| `teslim` | Teslim edildi | Mailgun'ın imzalı teslim bildirimi gelince. |
| `hata` | Gönderilemedi | E-posta gitmeyince ya da ulaşmayınca. Neden ve sonraki adım da yazar. |

- Sunucu sonucu üç yerde alır: kayıt okununca, kullanıcı uygulamayı açınca ve sabah işinde.
- E-posta gitmezse "E-posta gönderilemezse" kuralı kaydın sorumlusuna bildirim yazar.
- Frappe kuyruğu teslim bilgisi vermez. Bu yolda "Teslim edildi" hiç yazmaz.
- Geçmişteki "eposta" olayı ve adayın e-posta durumu e-posta gidince yazılır.
- Yeniden gönderme aynı gönderim kaydını kullanır. Yalnız `hata` durumundaki gönderim yeniden gider.
- E-postanın gittiği belli değilse sunucu yeniden göndermez. Kullanıcı önce müşteriye sorar.
- Önizleme `marka` alanında markanın adını verir. Ekran bu adı göndermeden önceki özette yazar.
- `metinler` alanındaki `imza:ad`, `imza:unvan`, `imza:telefon` ve `imza:eposta` anahtarları yalnız o e-postanın imzasını değiştirir. Kayıtlı imza aynı kalır. Teklif e-postası bu anahtarları yok sayar.

Adayın randevu bağlantısı e-postaya şöyle eklenir:

- İstek `randevu_baglantisi: true` alanını taşır. Adresi sunucu bulur, istek adres taşımaz.
- Bağlantı yalnız adayın e-postasına eklenir. Başka kayıtta yanıt 400 olur.
- Önizleme bağlantı oluşturmaz. Ekran önce `POST /crm/adaylar/{kod}/randevu-baglantisi` ucunu çağırır.
- Bağlantı çalışmıyorsa önizlemenin `randevu_baglantisi` alanı boştur ve e-postada satır yoktur.
- Kullanıcı bakarken bağlantı iptal edilirse e-posta gitmez. Yanıt 409 `onizleme-eski` olur.

Teklif kararının düzeltmesi `crm/teklif_karari.py` dosyasındadır:

- Kararı sahip, operasyon ve muhasebe düzeltir. Gerekçe zorunludur.
- Müşterinin web sayfasından verdiği onay düzeltilmez. Fırsatı kapanan teklifin kararı da düzeltilmez.
- Eski karar ve gerekçe fırsatın geçmişinde ve denetim kaydında kalır.
- Düzeltme fırsatın tutarını ve aşamasını değiştirmez.

Teklif belgesini `crm/teklif_belgesi.py` dosyası üretir. Belge dikey A4 sayfalardan oluşur. Dört bölümü vardır:

| Bölüm | İçerik |
|---|---|
| Kapak | Logo, teklif numarası, başlık, firmanın adı, teklif günü ve hazırlayan kişi. |
| Özet | Firma, yetkili, teklif günü, geçerlilik süresi, son geçerlilik günü, genel toplam ve dört sayı. |
| Özellikler | Segika'nın on özelliği. |
| Hesap | Kalem tablosu, koşullar, toplamlar, başlangıç adımları, imza ve firma bilgisi. |

- Thoptan'ın teklif belgesindeki bilgiler thoptan.com satıcı sayfasından ve onaylı e-postadan alındı. Fiyat ve firma unvanı hazır metinde yazmaz.
- Belgenin hazır metinleri `crm/veri/teklif_sablonu.json` dosyasındadır. Başka kurulum bu dosyayı değiştirir, kodu değiştirmez.
- "Geçerlilik süresi" teklif günü ile son geçerlilik günü arasındaki tam gün sayısıdır. Örneğin "20 gün" yazar.
- "Son geçerlilik günü" gün adıyla yazılır. Örneğin "30 Kasım 2026 Pazartesi günü" yazar.
- Teklifin geçerlilik günü yoksa iki satırda da "Belirtilmedi" yazar.
- Kalemin altına ürünün özellikleri madde olarak yazılabilir. Ürün kaydında özellik alanı henüz yoktur. Bu yüzden liste boştur.
- Uzun teklifte hesap bölümü kendiliğinden yeni sayfaya taşar.
- Kullanıcının yazdığı her metin belgeye kaçışlanarak girer.
- Belge ön yüzün örnek API'sindeki `crmTeklifBelgesi.ts` dosyasıyla bayt bayt aynı çıktıyı verir.
- Eşliği `crm/veri/sablon_eslik.json` dosyası ve `test_sablon_cikti_ornek_api_ile_birebir_aynidir` testi denetler.
- Örnek API değişince hazır metinleri ve eşlik dosyasını şu komut yeniden üretir: `node sales_partner_core/crm/veri/eslik_uret.mjs <sales-partner-web deposunun yolu>`. Komut Node 24 ister.

Belgenin yazı tipi Roboto'dur:

- Dört WOFF dosyası `crm/veri/yazi-tipi/` klasöründedir. İki dosya temel Latin, iki dosya genişletilmiş Latin harflerini taşır.
- Her harf kümesinin ince (400) ve kalın (700) dosyası vardır. Türkçe harflerin bir bölümü genişletilmiş Latin kümesindedir.
- Dosyalar `@fontsource/roboto` paketinin 5.3.1 sürümünden kopyalandı. Lisans SIL Open Font License 1.1 lisansıdır.
- Lisansın tam metni aynı klasördeki `LICENSE` dosyasındadır. Kısa açıklama `OKU.md` dosyasındadır.
- Sunucu yazı tipini ve logoyu belgeye gömer. Logo `crm/veri/segika-logo.png` dosyasıdır.
- Belge bu yüzden büyüktür. Bir belgenin HTML'i yaklaşık 140 KB tutar.
- E-posta gövdesi yazı tipi gömmez. E-postada sıra Roboto, Arial ve Helvetica'dır.

PDF'i `crm/eposta.py` dosyasındaki `pdf_uret` işlevi üretir:

- İşlev wkhtmltopdf aracını `pdfkit` paketiyle doğrudan çağırır. Seçenekler `PDF_SECENEKLERI` değerindedir.
- Sayfa dikey A4'tür. Dört kenar boşluğu sıfırdır. Küçültme kapalıdır. Baskı stilleri kullanılır. Kodlama UTF-8'dir.
- Belge betik çalıştırmaz ve sunucudaki dosyaları okuyamaz.
- PDF üretilirken ağdan dosya istenmez. Yazı tipi ve logo belgenin içindedir.
- Frappe'nin `get_pdf` işlevi kullanılmaz. O işlev HTML'i yeniden yazar, stilleri ayrıştırır ve yan boşluk ekler.
- Örnek teklifin (`TKL-0001`) PDF'i dört sayfadır. Roboto PDF'e gömülür.
- Roboto'da olmayan işaretler DejaVu Sans ile yazılır. Örneğin "✓" işareti böyledir. Bu yazı tipi sunucuda kuruludur.
- `mailgun-api` yolunda belgenin HTML'i `SP Eposta Gonderimi` kaydının `belge_html` alanında saklanır. Arka plan işi PDF'i bu HTML'den üretir.

İmzanın kuralı şudur:

- E-postanın ve teklif belgesinin imzası oturumdaki kullanıcınındır. Destek yanıtının imzası da aynıdır.
- Ad, unvan, telefon ve görünen e-posta adresi kullanıcının kendi imza kaydından gelir. Tablo `SP Kullanici Imzasi` tablosudur.
- Kullanıcı adını ya da e-posta adresini yazmadıysa Frappe hesabındaki değer kullanılır.
- Kullanıcı unvanını ya da telefonunu yazmadıysa ayarlardaki ortak değer kullanılır. Ayar alanları `imza_unvani` ve `imza_telefonu` alanlarıdır.
- İmzadaki e-posta adresi yalnız görünen adrestir. Gönderen ve yanıt adresi bundan etkilenmez.
- Gönderen satırındaki ad imzadaki addır. Ayardaki yanıt adresi belgeye yazılmaz.
- Uçlar `GET` ve `PUT /crm/eposta/imza` uçlarıdır. Formun şemasını `GET /crm/sema/eposta-imza` verir.
- Ad ve unvan en çok 80, telefon en çok 40 karakterdir. İstekte olmayan alan değişmez. Boş gönderilen alan hazır değere döner.
- Kullanıcı yalnız kendi imzasını okur ve değiştirir. Kaydın sahibi istekten değil oturumdan gelir.
- Her rol kendi imzasını yazar. Muhasebe CRM kaydına yazamaz ama kendi imzasını yazar.
- İmza `SP Kullanici Profili` kaydına yazılmaz. Profili olmayan kullanıcı da böylece imzasını yazar ve rolü değişmez.

Gönderen satırının kuralı şudur:

1. Ayar "sabit" ise e-posta her zaman gönderen adresinden gider. Yanıt, yanıt adresine döner.
2. Ayar "kullanici" ise kullanıcının alan adına bakılır. Alan adı gönderen adresiyle aynıysa e-posta kullanıcının adresinden gider.
3. Alan adı farklıysa e-posta gönderen adresinden gider. Yanıt kullanıcının adresine döner.

Ayarları yalnız işletme sahibi görür ve değiştirir. İşletme sahibi yalnız kendi projesinin ayarını görür. Uçlar `GET` ve `PUT /crm/eposta/ayarlar` ile `POST /crm/eposta/ayarlar/sina` uçlarıdır. API anahtarı ve bildirim imza anahtarı yanıtta yer almaz.

- Projenin ayar kaydı yoksa uç boş ayar döner. Kayıt projenin ilk yazmasında açılır.
- Ayar kaydının üç bölümü vardır. Bölümler `eposta-gonderimi`, `teklif-kosullari` ve `yardim-kisileri` adını taşır.
- Her bölümün formunu `GET /crm/sema/{bolum}` verir. Her bölümün frontend'de kendi ekranı vardır.
- `PUT` gövdesinde `bolum` varsa yalnız o bölümün alanları doğrulanır ve yazılır. Öteki alanlar değişmez.
- `bolum` yoksa bütün form yazılır. Tanınmayan bölüm 400 `bolum-gecersiz` alır.
- Ayar ekranında "Frappe", "API" ve "SMTP" yazmaz. Bağlantı adresleri kapalı "Teknik bilgi" bölümündedir.
- Ayardaki "Email Account" kaydı da projeye aittir. Kaydın "Sales Partner projesi" alanı projeyi gösterir.
- Başka projenin hesabı yok sayılır. Sınama o hesap için "Frappe’de yok" der ve gönderim 409 `eposta-hazir-degil` döner.
- Her gönderim kaydı projesini taşır. Mailgun arka plan işi ayarı gönderimin projesinden okur.

Mailgun teslim sonucunu şu adrese bildirir: `/api/method/sales_partner_core.eposta.mailgun_olayi`. Bu adresi Mailgun paneline yazın. Sunucu bildirimin imzasını doğrular. İmzasız, yanlış imzalı ve 15 dakikadan eski bildirim 401 alır.

- Adres bütün projeler için aynıdır. Sunucu bildirimin projesini imzadan bulur.
- Her projenin kendi imza anahtarı vardır. Bildirimi hangi projenin anahtarı doğrularsa bildirim o projenindir.
- Bildirim yalnız o projenin gönderimini değiştirir. Başka projenin gönderimini gösteren bildirim "kayıt yok" yanıtını alır.
- Hiçbir projenin anahtarıyla doğrulanmayan bildirim 401 alır.
- İki proje aynı Mailgun hesabını kullanıyorsa anahtarları da aynıdır. O durumda bildirim iki projede de geçerlidir.

Yerel kurulum gerçek e-posta göndermez:

- Sitede `mute_emails` ayarı açıktır. Kuyruğa giren e-posta kuyrukta kalır.
- Örnek "Mailgun" ve "Mailgun Segika" e-posta hesaplarının parolası yoktur.
- Gerçek kurulumda her projenin gönderim hesabını yönetici Frappe ekranından açar. SMTP parolası depoya yazılmaz.
- Yönetici hesabın "Sales Partner projesi" alanına projeyi yazar. Alan boşsa hesap sitenin varsayılan projesine aittir.

### Sistem e-postaları, giriş ve parola sayfası

Sistem e-postasını Frappe ya da başka bir uygulama gönderir. Davet, parola, giriş kodu ve bildirim e-postaları böyledir.
Bu e-postalar projenin logosunu ve iletişim bilgisini taşır. Frappe ve ERPNext adı e-postada yazmaz.

İşi iki parça yapar:

- `templates/emails/` klasöründeki dosyalar, Frappe'nin aynı adlı şablonlarının yerine geçer. Türkçe metinler bu dosyalardadır.
- `crm/eposta_kabugu.py` dosyası, kuyruğa giren her e-postayı projenin kabuğuna koyar. Frappe'ye eklenen yeni şablon da bu kabukla gider.

Kabuk şu e-postalarda metni değiştirmez:

- Teklif ve tanıtım e-postaları olduğu gibi gider. Bu e-postaların kendi logosu vardır.
- Başka bir uygulamanın tam HTML tasarımı da olduğu gibi gider.
- Bir kişinin yazdığı konu ve metin değişmez. Yalnız logo ve iletişim bilgisi eklenir.
- Alıntıdaki yazı, bağlantı ve resim değişmez. Rapor tablosunun hücreleri ve bültenin biçimi de değişmez.
- Çeviri yalnız sistemden geldiği kesin olan e-postada çalışır. Kararı `sistemden_mi` işlevi verir.

Sistem e-postasında gönderenin adı projenin adıdır. Gönderenin adresi değişmez. Kişinin yazdığı e-postada gönderenin adı da değişmez.

Kabuk çizilirken hata olursa özgün e-posta gider. Hata “Error Log” kaydına yazılır.

Sitede birden çok proje varsa logo şu sırayla seçilir:

1. E-postanın bağlı olduğu kaydın projesi
2. Gönderen kişinin projesi
3. Alıcının projesi
4. Sitenin varsayılan projesi

Projenin hazır metni yoksa logo yerine projenin adı yazar. Projenin adı da yoksa o satır e-postada yer almaz.

#### Yeni bir İngilizce cümle görürseniz

1. Cümle bir Frappe şablonundan geliyorsa `templates/emails/` klasörüne aynı adla Türkçe dosya ekleyin.
2. Cümle kodun içinden geliyorsa `crm/eposta_kabugu.py` dosyasındaki `CUMLELER` listesine ekleyin. Yalnız o e-postada geçen uzun bir cümleyi `IMZA_CUMLELERI` listesine de ekleyin.
3. `test_sistem_epostalari` testini çalıştırın. Test, kurulu uygulamaların bütün e-posta şablonlarını dener.

Bu testler her PR'da ve `main` dalına her gönderimde kendiliğinden çalışır. İş `.github/workflows/sistem-epostalari.yml` dosyasındadır.
İş, Frappe 16 sitesini `.github/ci/frappe-kur.sh` ile kurar. Frappe'yi şu sırayla yükseltin:

1. Önce `.github/ci/frappe-kur.sh` dosyasındaki sürümü yükseltin.
2. Testlerin geçmesini bekleyin. Test düşerse eksik metni ya da sayfayı ekleyin.
3. Testler geçince canlı siteyi yükseltin.

Bu denetim için zamanlanmış iş yoktur. Sürümü yükselten kişi bu sırayı uygular.

#### Giriş ve ileti sayfaları

`www/` klasöründeki sayfalar Frappe'nin aynı adresteki sayfalarının yerine geçer. Sayfalar giriş, parola, çıkış, ileti, hata, 404 ve kare kod sayfalarıdır.
Ortak görünüm `templates/sayfa.html` dosyasındadır. Logo, renk ve Türkçe metin `crm/sayfa_kabugu.py` dosyasından gelir.

- Girişi Frappe'nin kendi betiği yapar. İki adımlı giriş, parola yenileme ve dönüş adresinin denetimi değişmez.
- Betiğe yeni bir cümle eklenirse `test_giris_sayfalari` testi düşer. Cümleyi `GIRIS_METINLERI` listesine ekleyin.
- Sunucunun yeni bir iletisi İngilizce görünürse `SAYFA_CUMLELERI` listesine ekleyin.
- Hatanın teknik ayrıntısını yalnız “System Manager” rolü olan kişi görür.
- `/me` ve `/portal` adresleri ekipteki kişiyi CRM'deki “Hesabım” sayfasına götürür. Ekip dışındaki kişi kısa bir hesap sayfası görür.
- `/third_party_apps` sayfası, kişinin izin verdiği uygulamaları gösterir. Kişi “İzni kaldırın” düğmesiyle izni geri alır.
- ERPNext portal menüsü `/me` sayfasında görünmez. O menünün açtığı sayfalar henüz projenin görünümünü taşımaz.
- Frappe'nin `www` klasöründeki her sayfa ya burada ezilir ya da nedeni `EZILMEYEN_SAYFALAR` listesinde yazar. Yeni sayfa çıkarsa test düşer.
- Yönetici masaüstü (`/desk`) değişmez.

#### Parola sayfası

Davet ve parola e-postasındaki düğme `/update-password` sayfasını açar. Sayfa `www/update-password.html` dosyasındadır.
Parolayı Frappe'nin kendi `update_password` ucu kaydeder. Parolanın gücüne ve bağlantının süresine de o uç bakar.

- Bağlantının süresini Frappe'deki “System Settings” kaydı belirler. Alanın adı `reset_password_link_expiry_duration` olur. E-posta bu süreyi yazar.
- Parola anahtarı adreste `#` işaretinden sonra durur. Tarayıcı bu bölümü sunucuya göndermez. Anahtar bu yüzden sunucu günlüğüne yazılmaz.
- Sayfa açılırken bağlantının geçerli olup olmadığına bakılmaz. Giriş yapmamış birine anahtar deneten bir uç açmak istemiyoruz. Kişi bağlantının geçersiz olduğunu parolayı kaydederken öğrenir.
- Parola değişince kişinin öteki cihazlardaki oturumları kapanır.
- Kişi parolasını kaydedince “Girişe geçin” düğmesini görür. Düğme `sp_on_yuz_adresi` ayarındaki sitenin giriş sayfasını açar.
- Ekip dışındaki kişi “Devam edin” düğmesini görür. Düğme kişinin istediği sayfayı açar. Başka siteye giden adres kullanılmaz.

#### E-postadaki kısa bağlantılar

Frappe bazı bağlantılara kendi işlevinin uzun adını yazar. E-postada bu adın yerine `/baglanti/<ad>` yazar. Örneğin giriş bağlantısı `/baglanti/giris?key=...` olur.
Kısa yolu sunucu açar ve asıl işleve yönlendirir. Kod `crm/kisa_yol.py` dosyasındadır.

- Yalnız `KISA_YOLLAR` listesindeki adlar açılır. Öteki adlar 404 alır.
- Kısa yol başka siteye yönlendirmez ve yetki vermez. İmzayı ve anahtarı asıl işlev denetler.
- Uygulama anahtarı günlüğe yazmaz. Web sunucusunun erişim günlüğü sorguyu yazabilir. Bu, uzun adreste de böyledir.
- Abonelikten çıkma adresi tek alıcılı e-postada kısalır. Frappe 16'da alıcı birden çoksa uzun adres kalır. Frappe o adreste kişinin e-posta adresini şifreler.
- `tradehub_core` bu kısa yolu kullanmaz.

#### Düz metindeki adresler

E-postanın düz metninde sunucunun adresi yerine `<ekran adresi>/gecis#...` yazar. Ekran bu adresten sunucunun sayfasına geçer.
Önce sunucuyu, hemen ardından ekranı yayınlayın. Ekran yayınlanana kadar düz metindeki bağlantı çalışmaz. HTML'deki düğme bu arada da çalışır.

`tradehub_core` bu kancayı ve şablonları kullanmaz. O sitelerin sistem e-postaları kendi markasını taşır.

### Destek talepleri

Destek uçları `crm/destek.py` dosyasındadır. Uçlar `/crm/destek` altındadır. Talep iki konuyu kapsar: satış öncesi soru ve satış sonrası teknik destek.

Veri tek yerde durur. Bu yer resmî Frappe Helpdesk uygulamasının tablolarıdır.

| Sözleşmedeki kayıt | Frappe tablosu |
|---|---|
| Talep | `HD Ticket` |
| Müşterinin mesajı ve müşteriye yazılan yanıt | `Communication` |
| İç not ve olay satırı | `Comment` |
| Sorumlu | `ToDo` |
| Talep türü, durum ve öncelik | `HD Ticket Type`, `HD Ticket Status`, `HD Ticket Priority` |
| Hazır yanıt | `Helpdesk Canned Response`. `tradehub_core` kurulu değilse Helpdesk'in `HD Saved Reply` tablosu. Hazır yanıt projeye aittir. |
| Çözüm süresi kuralı | Projenin kuralı `SP Destek SLA` tablosundadır. `tradehub_core` kuruluysa `Helpdesk SLA Policy` bütün projelerin başlangıç değeridir. |

`HD Ticket` tablosuna eklenen alanlar şunlardır: `sp_kod`, `sp_kategori`, `sp_kisi`, `sp_kurum`, `sp_firsat`, `sp_aday`. `Helpdesk Canned Response` tablosuna `sp_kod` ve `sp_kategori` eklenir. Talebin kodu `TLP-0001` biçimindedir. Helpdesk ekranından ya da e-postayla açılan talep de kod alır.

Durumlar Helpdesk durumlarına şöyle bağlanır: açık `Open`, yanıtlandı `Replied`, beklemede `Paused`, çözüldü `Resolved`, kapalı `Closed`. Helpdesk 15 `Paused` durumunu hazır getirmez. Bu durumu `crm/kurulum.py` açar. Adı bu listede olmayan durum türüne göre bağlanır.

Görme kuralı şudur:

- Sahip, operasyon, müşteri desteği ve muhasebe bütün talepleri görür. Muhasebe destek talebine yazamaz.
- Ortak kendisine atanan talebi görür. Kendi kişisine, kurumuna, fırsatına ya da adayına bağlı talebi de görür.
- Ortak, müşterisinin e-posta adresinden açılmış talebi de görür. Adres ortağın kişisinin ya da adayının adresidir.
- E-posta eşleşmesi yalnız bağı olmayan talepte geçerlidir. Bağı olan talebi bağlı kaydın sahibi görür.
- Ağ lideri ayrıca ekibindeki üyelere atanan ve onların kayıtlarına bağlı talepleri görür.
- Görülemeyen talep 404 döner. Sorumluyu yalnız sahip, operasyon, müşteri desteği ve ağ lideri değiştirir.

`POST /crm/destek/talepler/{kod}/ustlen` ucu sorumlusu olmayan talebi kullanıcıya verir:

- Talebi gören ve destek yazma izni olan herkes ucu kullanır. Uç gövde istemez.
- İki kişi aynı anda basarsa talebin kilidini ilk alan kazanır. İkincisi 409 `talep-ustlenilmis` alır.
- Kullanıcı iki kez basarsa ikinci basış bir şey değiştirmez.
- Başkasının talebi bu uçla alınmaz. Onu yalnız sorumluyu değiştirebilen roller alır.
- Ayrıntıdaki `ustlenilebilir` alanı düğmenin çizilip çizilmeyeceğini söyler.

Çözüm süresinin kuralı şudur:

- Süre önceliğe göre dakikadır ve talebin açılışından sayılır. Çalışma saati ve bekleme süresi düşülmez.
- Kuralı yazılmamış öncelik hazır süreyi kullanır: acil 240, yüksek 480, orta 1.440, düşük 4.320 dakika.
- Kural projeye aittir ve üç katmandan okunur. Sonraki katman öncekini ezer.
  1. Hazır süre.
  2. `tradehub_core` kuruluysa platformun ortak kuralı okunur. Kural `Helpdesk SLA Policy` tablosundadır.
  3. Projenin kendi kuralı `SP Destek SLA` tablosundadır. Her proje yalnız kendi satırını okur.
- Kuralın yazma ucu yoktur. Kuralı yönetici Frappe ekranından yazar.
- Kuralı kapatılmış öncelikte süre yoktur.
- Süre dolduktan sonra durum "geçti" olur. Sürenin beşte birinden azı ya da 2 saatten azı kaldıysa durum "yaklaşıyor" olur.
- Çözülen ve kapanan talepte süre durumu yoktur.

Yanıt şöyle gönderilir:

1. Kullanıcı yanıtı yazar. Sunucu metindeki HTML etiketlerini atar.
2. Sunucu yanıtı talebe `Communication` kaydı olarak ekler. Helpdesk ilk yanıt zamanını yazar.
3. Sunucu e-postayı CRM e-postasıyla aynı yoldan kuyruğa alır. Ayarlar `SP Eposta Ayarlari` kaydındadır.
4. E-postanın konusu `Re: <konu> (<kod>)` olur. Gönderen satırının kuralı CRM e-postasındaki kuraldır.
5. Talep "yanıtlandı" olur. Her yanıt için bir `SP Eposta Gonderimi` kaydı açılır.

- Akıştaki her yanıt `gonderim` alanında kendi e-postasının gerçek sonucunu taşır. Yanıt önce gönderim sırasındadır.
- Talep okununca sıradaki yanıtın sonucu tazelenir. Gitmeyen yanıtı `POST /crm/eposta/gonderimler/{kod}/yeniden-gonder` yeniden sıraya alır.
- Yeniden gönderim aynı yanıtı ve dosyaları kullanır. İkinci basış ikinci e-postayı üretmez. Kapalı talepte sunucu 409 `talep-kapali` döner.
- Yanıtın sonucunu talebi gören herkes okur. Yanıtı yalnız destek yazma izni olan kullanıcı yeniden gönderir.
- Kapalı talebe yanıt yazılmaz. Sunucu 409 `talep-kapali` döner. İç not her durumda yazılır ve müşteriye gitmez.
- Yanıt `ekler` alanında en çok 5 dosya kodu taşır. Dosya önce `POST /crm/ekler` ile talebe eklenir. Toplam sınır 15 MB'tır.
- Dosya başka talebin dosyasıysa backend 400 `ek-bulunamadi` döner. İç not dosya taşımaz.
- `coz` doğruysa talep yanıttan sonra "çözüldü" olur. Bu istek `surum` ister. Müşteri o sırada yazdıysa backend 409 `surum-eski` döner.
- Yanıt, kapalı olmayan her durumdaki talebi "yanıtlandı" yapar. Akışa "Yanıt e-posta kuyruğuna alındı." olayı yazılır.
- İzin verilmeyen durum geçişi 409 `gecis-yok` döner.
- Müşterinin e-posta adresi yoksa yanıt 409 `eposta-yok` döner. E-posta ayarları eksikse 409 `eposta-hazir-degil` döner.
- Alıcı e-posta almak istemiyorsa yanıt 409 `eposta-gonderilmedi` döner. Sunucu yanıt kaydını geri alır.
- Gönderim yolu `mailgun-api` ise yanıt Frappe kuyruğuna girmez. Yanıt arka plan işiyle Mailgun'a gider.
- Talep açılınca ve çözülünce bağlı CRM kaydının geçmişine olay yazılır. Olay "destek" türüyle yazılır ve talebin bağlı olduğu her kayda eklenir.
- Kişi, kurum, fırsat ve aday ayrıntısı `destek_talepleri` alanını taşır. Kurumun talepleri kurumun kişilerinin taleplerini de kapsar.
- Helpdesk kurulu değilse destek uçları 409 `kurulum-eksik` döner. `destek_talepleri` alanı yanıta girmez. CRM'in geri kalanı çalışır.

Helpdesk "Agent" rolü olmayan kullanıcıyı müşteri sayar. CRM kullanıcısının bu rolü yoktur. Bu yüzden sunucu talebi sistem kaydı olarak okur ve sistem kimliğiyle yazar. Kapsamı yukarıdaki görme kuralı kurar. Hedef talebi kullanıcı seçmez. İşi yapan kişi mesajda, iç notta, olayda ve atamada ayrıca yazar. Gerekçe `crm/destek.py` içindeki `sistem_kimligi` açıklamasındadır.

Destek taleplerinin sınırları şunlardır:

- Helpdesk kaydında talebi açan ve son değiştiren kullanıcı "Administrator" görünür. Neden yukarıdaki sistem kimliğidir.
- Helpdesk'in kendi süre kuralı (`HD Service Level Agreement`) çalışmaya devam eder. Bu uçlar o kuralı okumaz.
- Olay satırını yalnız bu uçlar yazar. Helpdesk ekranından yapılan durum değişikliği akışa olay olarak girmez.
- Helpdesk ekranında birleştirilen talep listede görünmez.
- Atama `ToDo` kaydıyla yapılır. Atanan kişiye e-posta yalnız kendisi istediyse gider.
- Kullanıcı başka bir rol sayesinde "Agent" olsa da bu uçlar aynı görme kuralını uygular.
- Ortak, bağı olmayan talebi müşterinin adresiyle görür. Adresi kendi adayına yazan ortak da o talebi görür.
- Bir istek en çok 5.000 talep okur. Sınır aşılırsa en yeni talepler okunur.
- Aynı yanıt isteği iki kez gelirse iki e-posta gider. Sözleşmede yanıt için tekrar önleme anahtarı yoktur.
- `tradehub_core` genel destek takımını (`Platform Support`) Helpdesk 15'te açamaz. Takım varsa yeni talep o takıma yazılır. Takımı yönetici Helpdesk ekranından açar.
- Helpdesk ayarında karşılama ya da puan e-postası açıksa o e-postayı Helpdesk kuyruğa alır. Yerel sitede iki ayar da kapalıdır.
- `HD Ticket` tablosunda tam metin dizini vardır. MariaDB 10.11.19, geri alma noktasına dönülen silme yinelenince çöker. `crm/test_silme.py` talebi siler ve bu çökmeyi 29 Aralık 2026 Salı günü görmedi. Test sunucusu çökerse önce buraya bakın.

### Satış temsilcisi

Kaydı giren kişi ile satışı getiren kişi farklı olabilir. Hakediş satış temsilcisine yazılır.

- Yönetim ekibinin aday formunda "Satış temsilcisi" alanı vardır. Alan zorunludur ve aranarak seçilir.
- Fırsat formunda alan isteğe bağlıdır. Seçilmezse sorumlu kurumun sorumlusudur.
- Dosyadan içe aktarmada alan zorunludur. Önizleme seçim istemez.
- Ortağın ve ağ liderinin formunda alan yoktur. Ortak her zaman kendi adına kaydeder.
- Seçilen kişi kaydın sorumlusudur. `PATCH sahip_kodu` aynı alanı değiştirir. Aday fırsata dönüşünce sorumlu korunur.
- `PATCH sahip_kodu` adayda, fırsatta, kişide ve kurumda çalışır. İstek `surum` taşır ve başka değişiklik taşımaz.
- Temsilciyi yalnız `sorumlu_atayabilir` izni olan rol değiştirir. Kurallar `crm/devir.py` dosyasındadır.
- Fırsatın kişisi ve kurumu da yeni temsilciye geçer. Eski temsilcinin başka açık fırsatındaki kayıt yerinde kalır.
- Kazanılan fırsatın devri yeni hakediş müşterisi açmaz.
- Hesabı kapalı kişiye kayıt verilmez. Backend 400 `sorumlu-gecersiz` döner.
- Kişi ve kurum satırı temsilcinin adını `sahip_adi` alanında taşır.
- Kaydı başkası girdiyse satış temsilcisi bildirim alır.

### Bildirim, dosya, özel alan, kullanıcı, denetim kaydı ve abonelik

| Uçlar | Dosya | Özet |
|---|---|---|
| `/crm/bildirimler` | `crm/bildirim.py` | Kullanıcı yalnız kendi bildirimini görür. Günü gelen görev hatırlatılır. |
| `GET`, `PUT /crm/bildirimler/tercihler` | `crm/bildirim_tercihi.py` | Kullanıcı kendi e-posta ve anlık bildirim yollarını açar ve kapatır. |
| `/crm/anlik-bildirim` | `crm/anlik_bildirim.py` | Kullanıcı telefonunda ve bilgisayarında anlık bildirimi kendisi açar. |
| `GET /crm/destek/rapor` | `crm/destek.py` | Sorumlu satırlarının toplamı özetteki sayılara eşittir. Sorumlusu olmayan talepler son satırdadır. |
| `/crm/ekler` | `crm/ekler.py` | Dosya en çok 10 MB olur. Yalnız izinli uzantılar kabul edilir. |
| `/crm/ozel-alanlar` | `crm/ozel_alan.py` | İşletme sahibi aday, fırsat, kurum ya da kişi formuna alan ekler, düzenler, kapatır ve açar. |
| `PATCH /crm/kurumlar/{kod}` ve `PATCH /crm/kisiler/{kod}` | `crm/kayitlar.py` | Kurumun ve kişinin bilgileri ile özel alanları düzenleme formuyla değişir. |
| `POST /crm/kisiler` ve `POST /crm/kurumlar` | `crm/kayit_ekleme.py` | Kişi ve kurum formla eklenir. Formların adı `kisi` ve `kurum` olur. Benzer kayıt varsa cevap 409 `mukerrer` olur. Onaylı istek `mukerrer_onayi` taşır. |
| `POST /crm/mukerrer-denetimi` | `crm/kayit_ekleme.py` | Yeni kaydın benzerlerini arar. `kayit_turu` aday, kişi ya da kurum olur. Boşsa aday aranır. `aday_kodu` düzenlenen adaydır, yalnız değişen telefon ve e-posta aranır. |
| `PATCH /crm/kisiler/{kod}` içinde `kurum_kodu` | `crm/kayitlar.py` | Kişinin kurumunu değiştirir. Alan gelmezse kurum aynı kalır. Boş gelirse kurum kalkar. |
| `/crm/baglantilar` | `crm/baglanti.py` | Kullanıcı posta kutusunu ve takvimini bağlar, kaldırır ve eşitler. |
| `/crm/kullanicilar` | `crm/yonetim.py` | İşletme sahibi rol değiştirir, hesap kapatır ve kullanıcı davet eder. |
| `/crm/silinenler` ve silme uçları | `crm/silme.py` | Kaydı siler, silinenleri listeler ve geri alır. Ayrıntı "Silme, geri alma ve düzeltme" bölümündedir. |
| `/crm/denetim-kaydi` | `crm/denetim.py` | Her yazma işi denetim kaydına yazılır. Kaydı yalnız işletme sahibi görür. Yapay zekâ istekleri de bu kayıttadır. `ilk_gun` ve `son_gun` satırları güne göre süzer. `degisiklikler` değişen alanların eski ve yeni değerini verir. |
| `/crm/abonelik` | `crm/abonelik.py` | Projenin aboneliği. Sahip ödemeyi bildirir. Aynı projenin sahibi ya da muhasebesi onaylar ya da reddeder. |
| `/crm/gruplar`, `/crm/aday-hunisi`, `/crm/sayim` | `crm/gorunum.py` | Liste görünümlerinin grupları ve sayıları. Görev, talep ve kişi listeleri de sayılır. |
| `/crm/gruplar` (sınırlı cevap) | `crm/pano_gruplari.py` | Sütun ve kart sınırı, sütun sayfası ve sayaç cümleleri. Ayrıntı "Pano sütunları" bölümündedir. |
| `/crm/liste-hunisi` | `crm/gorunum.py` | Kişi, kurum ve görev listesinin hunisi. |
| `/crm/is-cizelgesi` | `crm/is_cizelgesi.py` | Bir haftanın görevleri, destek talepleri, kurum işleri ya da kişi görüşmeleri. |
| `/crm/destek/huni` | `crm/destek.py` | Destek taleplerinin durum hunisi. |
| `GET`, `POST /crm/urunler` ve `PATCH /crm/urunler/{kod}` | `crm/urun.py` | Projenin ürün kataloğu. Projedeki herkes okur. Sahip ve operasyon ekler, düzenler, kapatır ve açar. |
| `GET`, `PUT /crm/otomatik-kurallar` | `crm/kural_ayari.py` | Projenin otomatik kuralları ve son çalışma. Yalnız sahip ve operasyon okur ve değiştirir. |
| `POST`, `DELETE /crm/teklifler/{kod}/baglanti` | `crm/teklif_baglantisi.py` | Teklifin web bağlantısını oluşturur ve iptal eder. |
| `PUT /crm/teklifler/{kod}` | `crm/teklif_islemleri.py` | Taslak teklifi düzenler. |
| `GET /crm/teklif-baslangiclari` | `crm/teklif.py` | Yeni teklife başlangıç olabilecek son 20 teklifi verir ve arar. |
| `GET /crm/eposta/gonderimler/{kod}` | `crm/eposta_sonucu.py` | Gönderimin son durumunu okur. |
| `POST /crm/eposta/gonderimler/{kod}/yeniden-gonder` | `crm/eposta_sonucu.py` | Gitmeyen e-postayı aynı kayıtla yeniden gönderir. |
| `POST /crm/teklifler/{kod}/karar-duzelt` | `crm/teklif_karari.py` | Kabul ya da ret kararını gerekçeyle düzeltir. |
| `POST /crm/teklifler/{kod}/firsata-isle` | `crm/teklif_islemleri.py` | Kabul edilen teklifle fırsatın tutarını ve aşamasını birlikte yazar. |
| `GET /teklif-baglantisi/{belirtec}` ve `POST /teklif-baglantisi/{belirtec}/onay` | `crm/teklif_onayi.py` | Uygulamanın kendi önizleme sayfası teklif belgesini okur ve onay adımını dener. |
| `GET /teklif/{belirtec}` | `crm/teklif_onayi.py` | Müşteri teklif belgesini oturum açmadan sayfa olarak görür. |
| `GET`, `POST /teklif/{belirtec}/onay` | `crm/teklif_onayi.py` | Müşteri toplamı görür ve teklifi onaylar. |
| `POST`, `DELETE /crm/adaylar/{kod}/randevu-baglantisi` | `crm/randevu.py` | Adayın randevu bağlantısını oluşturur ve iptal eder. |
| `POST /crm/adaylar/{kod}/gorusme-sonucu` | `crm/gorusme_sonucu.py` | Görüşmenin durumunu, notunu ve takip gününü tek geçmiş kaydına yazar. |
| `GET /crm/adaylar/{kod}/komsular` | `crm/aday_sirasi.py` | Süzülen listede önceki ve sıradaki adayı döner. |
| `GET /crm/firsatlar/{kod}/komsular` | `crm/firsat_sirasi.py` | Süzülen listede ya da pano sütununda önceki ve sıradaki fırsatı döner. |
| `GET /crm/adaylar/{kod}/randevu` | `crm/randevu.py` | Adayın bekleyen randevusunu ve çalışan bağlantısını döner. |
| `GET /crm/adaylar/{kod}/bos-saatler` | `crm/randevu.py` | Adayın sorumlusunun bir gündeki boş saatlerini döner. |
| `GET /crm/ice-aktar/sablon` ve `POST /crm/ice-aktar/sutunlar` | `crm/aktarim_esleme.py` | Örnek dosyayı verir ve dosyanın sütunlarını alanlarla eşler. |
| `GET`, `POST /crm/ice-aktar/isler`, `GET /crm/ice-aktar/isler/{kod}` ve `POST /crm/ice-aktar/isler/{kod}/devam`, `/birak` | `crm/aktarim_isi.py` | Büyük dosyayı arka planda aktarır ve ilerlemeyi döner. Yarıda kalan işi sürdürür ya da bırakır. |
| `GET`, `POST /randevu/{belirtec}` | `crm/randevu.py` | Müşteri boş saatleri oturum açmadan görür ve bir saat seçer. |
| `GET /randevu/{belirtec}.ics` | `crm/randevu.py` | Müşterinin takvimine ekleyeceği dosya. |
| `GET`, `POST`, `DELETE /crm/telefon-takvimi` | `crm/takvim_aboneligi.py` | Kullanıcının kendi takvim adresini okur, açar ve kapatır. |
| `POST /crm/telefon-takvimi/yenile` | `crm/takvim_aboneligi.py` | Yeni takvim adresi verir. Eski adres hemen çalışmaz olur. |
| `GET /takvim-aboneligi/{belirtec}.ics` | `crm/takvim_aboneligi.py` | Takvim uygulaması görevleri oturum açmadan okur. Oturumsuz çalışan öteki uçlar teklif bağlantısı, randevu bağlantısı ve Microsoft bildirimidir. |
| `POST /takvim/microsoft-bildirimi` | `crm/takvim_bildirimi.py` | Microsoft Takvim değişen etkinliği bu uca haber verir. Uç oturum istemez ve haberin sırrını denetler. |

#### Bildirimin e-posta ve anlık bildirim yolları

- Her bildirim uygulamada görünür. E-posta ve anlık bildirim ek yollardır ve kapalı başlar.
- Tercihi yalnız `bildirim_tercihi.kanal_acik(kullanici, tur, kanal)` işlevi okur.
- Dağıtımı yalnız `bildirim._kanallara_dagit` yapar. Bildirim tabloya yazılınca çalışır.
- E-postayı `crm/bildirim_eposta.py` gönderir. Gönderen, projenin gönderen adresidir.
- E-posta, istek kesinleşince başlayan arka plan işiyle kuyruğa girer. Bu iş zamanlanmış iş değildir.
- Bir istekte aynı kişiye yazılan bildirimler tek e-postada gider. E-postada en çok 20 bildirim yazar.
- Aynı bildirim iki kez gitmez. Gönderim kaydının anahtarı `bildirim:<ilk bildirimin adı>` olur.
- E-posta ayarı eksikse e-posta gitmez ve hata çıkmaz. Ekran bunu kullanıcıya söyler.
- Anlık bildirimi `anlik_bildirim.sirala(bildirim_adi)` gönderir. İşlev yalnız yol açıksa çağrılır.
- Yolun hatası kullanıcının işini durdurmaz. Hata Frappe'nin hata günlüğüne yazılır.
- Hatırlatma her sabah saat 09.00'da hazırlanır. Kullanıcı o saatten önce uygulamayı açarsa o anda hazırlanır.
- Sabah işi telefona kişi başına tek özet gönderir. Ayrıntı "Otomatik kurallar" bölümündedir.

#### Denetim kaydının gün süzgeci ve kayıt bağlantısı

- `ilk_gun` ve `son_gun` `YYYY-AA-GG` biçimindedir. İki gün de aralığa girer.
- Bozuk gün 400 `tarih-gecersiz` alır. Ters aralık 400 `tarih-araligi` alır.
- Her satır `kayit_baglantisi` taşır: kaydın türü ve kodu. Kaynak `crm/denetim_baglantisi.py` dosyasıdır.
- Kayıt silindiyse, birleştirildiyse ya da kullanıcı kaydı göremiyorsa bağlantı boştur. Satırın cümlesi yine görünür.
- Bir sayfanın bağlantıları tür başına tek sorguyla okunur.

#### Denetim kaydında eski ve yeni değer

Her satır `degisiklikler` listesini taşır. Değişen alan yoksa liste boştur. Eski satırların listesi de boştur.

```json
"degisiklikler": [{ "alan": "Telefon", "eski": "+90 555 000 01 02", "yeni": "+90 555 414 02 02" }]
```

- `alan` kullanıcının formda gördüğü addır. Ad form şemasından gelir. `null` boş değer demektir.
- Değer ekranda okunacak hâldedir. Örnekler: seçimin adı, `29 Aralık 2026`, `42.000 ₺`, sorumlunun adı.
- Şu değişiklikler değer yazar:
  - adayın, kişinin, kurumun ve fırsatın bilgileri, özel alanların değerleri,
  - üst kurum, durum, aşama ve sorumlu,
  - görev, düzeltilen not ve düzeltilen görüşme,
  - destek talebi, ürün, teklif, kullanıcının rolü ve hesabının durumu,
  - iki kaydın birleştirilmesi.
- Ayar değişikliği, parola, bağlantı anahtarı ve API anahtarı değer yazmaz. İç not ve talebe yazılan yanıt da değer yazmaz.
- Yeni kayıt ve silme satırının listesi boştur. Satırın cümlesi işi anlatır.
- Silme ve geri alma satırının işlem türü `silme` olur. Dosya silme satırının türü `dosya` kalır.
- 29 Aralık 2026 Salı gününden önceki silme satırları eski türüyle kalır.
- Bir değer en çok 1000 karakterdir. Uzun metin kesilir ve kesildiği değerin sonunda yazar.
- Bir satırdaki değerler en çok 20.000 karakterdir. Sığmayan alanların sayısı son satırda yazar.
- İki sınır `crm/denetim_degerleri.py` dosyasının başındadır.
- Satır işle aynı işlemde yazılır. İş geri alınırsa satır da geri alınır.
- Başka projenin kurum adı yazılmaz. Yerine "Görme izniniz olmayan bir kurum" yazar.
- Toplu işlem bugünkü gibi yazar: her kayıt için bir satır ve sonda bir özet satırı. Eski ve yeni değer kaydın satırındadır.
- Denetim satırı değişmez ve silinmez. Kayıt silinse de satırdaki eski telefon, e-posta ve not metni kalır.

`SP CRM Denetim` tablosuna `degisiklikler` alanı eklendi. Kod güncellenince siteyi göç ettirin: `bench --site <site> migrate`.
Göç yapılmadan da liste açılır, kayıtlar değişir ve silinir. O sırada yazılan satır eski ve yeni değer taşımaz.
O sırada silme satırı eski türüyle yazılır: ürün için `ayar`, öteki kayıtlar için `kayit-degisikligi`. Özel alanın türü de `ayar` olur.

Testler `crm/test_denetim_degerleri.py` ve `crm/test_denetim_degisiklikleri.py` dosyalarındadır.

#### Liste görünümleri

- `PATCH /crm/gorevler/{kod}` gövdesi `{ grup, surum }` olabilir. Kurallar aşağıdaki “Görevi yerinde değiştirme” bölümündedir.
- Takvim ucu iki sorgu daha alır. `olay=gorev` yalnız açık görevleri verir. `kapsam=bagli` bağlı kayıtların işlerini de verir.
- Bağlı takvimde her olay `ilgili_adi` alanında kurumun ya da kişinin adını taşır.
- Zaman çizelgesi ucu `kayit_turu` sorgusu alır. Değer `aday` ya da `firsat` olur.
- Her görev `sorumlu_adi` taşır. Sorumlu, görevin bağlı olduğu kaydın satış temsilcisidir.
- `GET /crm/liste-hunisi?liste=` kişi, kurum ya da görev listesinin hunisini verir. Her adım bir önceki adımın içindedir.
- Kişi ve kurum hunisinde adımı kaydın en ileri fırsatı belirler. Kaybedilen fırsat yalnız "Fırsatı olan" adımında sayılır.
- Görev hunisinde günü gelmeyen görev yalnız ilk adımda sayılır. Görev erken tamamlansa da böyledir.
- Sunucu görevin tamamlandığı günü `sp_tamamlanma` alanında saklar. Görev yeniden açılınca sunucu bu günü siler. Bu gün yanıta çıkmaz.
- `GET /crm/sayim?liste=kisi` kişileri kurumunun şehrine ve sektörüne göre sayar. Kurumu olmayan kişi "Kurumu yok" satırındadır.
- Kullanıcının göremediği kurum da kurumu yok sayılır. Böylece başkasının kurumu sızmaz.
- `GET /crm/is-cizelgesi?liste=kisi` kişiyle yapılan günlük görüşme sayısını verir. Görüşme arama, e-posta, toplantı ya da ziyarettir.
- Kişinin görüşmeleri iki yerden toplanır: kişinin kendi kaydı ve görüşülen kişi olduğu görünen fırsatlar.

#### Ürün kataloğu

- Ürün `CRM Product` kaydıdır. Özellikler `sp_ozellikler` alanındadır. Kapalı ürün `disabled` işaretlidir.
- Katalog projeye aittir. Ürünün projesi `sp_proje` alanındadır. Her proje yalnız kendi ürünlerini görür ve teklife ekler.
- Başka projenin ürün kodu bilinmeyen kod sayılır. Düzenleme 404 döner. Teklif kalemi 400 `alan-gecersiz` döner.
- Teklifte kullanılan ürün silinmez, kapatılır. Kapalı ürün yeni teklifte seçilemez.
- Hiçbir teklifte kullanılmayan ürün silinebilir. Silinen ürünün kodu yeni ürüne verilmez.
- Teklifin kalemi ürünün o günkü adını, fiyatını, KDV oranını ve özelliklerini saklar. Ürün değişince kayıtlı teklif değişmez.
- Teklif belgesi özellikleri ürün adının altına yazar.
- Örnek API ürünün sürümünü 1, 2, 3 diye sayar. Sunucuda sürüm kaydın `modified` değeridir.

#### Teklifin web bağlantısı

- Belirteç `secrets` modülünden gelen 32 rastgele bayttır. Bu 256 bit eder.
- Açık uç bağlantıyı belirtecin SHA-256 özetiyle bulur. Özet `belirtec_ozeti` alanındadır.
- Belirtecin kendisi düz metin olarak saklanmaz. Frappe'nin şifreli `Password` alanında durur.
- Gerekçe şudur: sözleşme bağlantıyı teklif kaydında yeniden gösterir. Yalnız özet saklansaydı bağlantı yeniden gösterilemezdi.
- Bağlantının son günü teklifin geçerlilik günüdür. Bu gün yoksa bağlantı 30 gün çalışır. Son gün dahildir.
- Bilinmeyen, süresi dolan ve iptal edilen bağlantı aynı 404 `baglanti-gecersiz` yanıtını alır.
- Açık yanıt yalnız `belge_html`, `cumle` ve `onay` alanlarını taşır. Belge, bağlantı oluşturulurken saklanan belgedir.
- Kullanıcı paylaşılan taslağı düzenlerse saklanan belge ve son gün de yenilenir. Adres aynı kalır.
- Açık ucu Frappe'nin istek sınırlayıcısı korur: bir adres bir dakikada en çok 30 istek gönderir. Fazlası 429 `cok-istek` alır.
- Sözleşmede 429 yanıtı yazmaz. Bu yanıt sunucunun ekidir.
- Müşterinin sayfasını backend çizer. Adres şöyledir: `https://<alan adı>/api/method/sales_partner_core.rest.yonlendir?yol=teklif/<belirtec>`.
- Bu adres her sitede ek ayar istemeden çalışır. Pazar yerinin frontend'inde `/teklif/…` sayfası yoktur.
- Belge yalıtılmış açılır. Belge betik çalıştırmaz ve sitenin çerezlerini göremez.
- Alan adı `sp_on_yuz_adresi` site ayarından alınır. Ayar yoksa Frappe sitesinin adresi kullanılır.
- Bazı sitelerde bu alan adı yalnız ekran dosyalarını verir ve isteği backend'e iletmez. Örneğin `crm.segika.com` böyledir.
- Backend bunu kendisi anlar: `crm/adres.py`. Bu adrese küçük bir istek gönderir ve sonucu bir gün saklar.
- Alan adı isteği backend'e iletmiyorsa müşteriye Frappe sitesinin adresi verilir.
- Ayar tek adres ya da sözlük olabilir. Sözlük proje kodundan adrese gider. Örneğin `{"istoc": "https://a.ornek.test", "segika": "https://b.ornek.test"}`.
- Sözlükte her projenin bağlantısı kendi adresini taşır. Adresi yazılmamış proje Frappe sitesinin adresini kullanır.

```sh
docker compose exec -T backend bench --site sales-partner.localhost \
  set-config sp_on_yuz_adresi https://ornek-on-yuz.test
```

#### Müşterinin teklif onayı

Kod `crm/teklif_onayi.py` dosyasındadır.

- Müşteri önce belgeyi görür. Belgenin altındaki düğme onay sayfasını açar. Onay sayfasındaki düğme teklifi onaylar.
- Yalnız `POST` isteği onay sayılır. E-posta önizleme robotunun `GET` isteği teklifi değiştirmez.
- Onay isteği müşterinin okuduğu belgenin özetini taşır. Belge o arada değiştiyse yanıt 409 `teklif-degisti` olur.
- Onay önce teklifi, sonra bağlantıyı kilitler. Aynı anda gelen ikinci istek yeni kayıt yazmaz.
- İptal edilen ve süresi dolan bağlantı 404 alır. Okuma ve onay aynı istek sınırına girer.
- CRM ekibinden biri müşterinin yerine onaylayamaz ve 403 `ekip-onaylayamaz` alır.
- Sayfanın ilk açılması ve onay fırsatın sorumlusuna bildirilir. Ekibin ve bilinen robotların isteği açılma sayılmaz.
- Açılmanın yalnız zamanı saklanır. Müşterinin adresi ve cihazı saklanmaz.
- Onay fırsatı değiştirmez. Sorumlu, teklif sayfasındaki düğmeyle fırsatı kazanıldı yapar.
- Fırsatın tutarına teklifin KDV hariç lira tutarı yazılır. Hakediş de fırsatın tutarından hesaplanır.

### Müşterinin randevu bağlantısı

Kod `crm/randevu.py` dosyasındadır. Satış temsilcisi aday sayfasında bağlantıyı kopyalar ve müşteriye gönderir.

1. Müşteri bağlantıyı giriş yapmadan açar.
2. Müşteri bir gün ve boş bir saat seçer.
3. Sistem adayın durumunu “Planlandı” yapar ve temsilciye bir görev açar.
4. Sistem temsilciye haber verir. Görev temsilcinin bağlı takvimine de gider.
5. Müşteri randevuyu kendi takvimine ekler.

Boş saatler şöyle hesaplanır:

- ERPNext'te "Appointment Booking Settings" açıksa çalışma günleri, saatler ve tatiller o kayıttan okunur.
- O kayıt kapalıysa müşteri hafta içi günleri ve 09:00 ile 18:00 arasını görür. O zaman resmî tatiller hesaba katılmaz.
- Sayfa bugünden başlayarak 14 günün iş günlerini gösterir. Her randevu 30 dakika sürer.
- İlk boş saat en erken iki saat sonradır.
- Temsilcinin saatli görevi ve kendi takvim etkinliği o saati kapatır.
- Saati olmayan görev ve bütün gün süren etkinlik saati kapatmaz.
- Temsilcinin yalnız Microsoft takvimine yazdığı etkinlik backend'e gelmez. O saat boş görünür.

Temsilci de telefonda randevu verebilir. Bunun için “Planlandı” durumunu ve günü seçer.

- Backend adayın sorumlusunun takvimine bakar. Başka biri randevu verse de bu kural değişmez.
- Temsilci 08:00 ile 20:00 arasındaki boş saatleri görür. Hafta sonu da seçilebilir.
- Yanıtta yalnız saatler vardır. Takvimdeki işin adı yazılmaz.
- Kayıt sırasında takvim yeniden okunur. Saat dolduysa uç 409 ve `saat-dolu` kodunu döner.

Adayın durumu değişince randevu görevine şu olur:

- Arama ya da ilgi durumu değişirse randevu yerinde kalır. Örneğin temsilci müşteriyi randevudan önce yeniden aradı.
- Randevu başka güne alınırsa eski görev iptal edilir.
- Görüşme erken yapılırsa görev tamamlanmış sayılır.
- Aday kapanırsa görev iptal edilir.

#### ERPNext'teki randevu kaydı

Demo ve kurulum randevusu ERPNext'in `Appointment` tablosuna da yazılır. Kod `crm/erpnext_randevu.py` dosyasındadır.

- Randevunun CRM görevi ile `Appointment` kaydı birlikte değişir. Değişiklik iki yönde de geçer.
- Adayın e-postası yoksa da `Appointment` kaydı değişir. Sunucu e-postayı yalnız adaya bağlı olmayan randevuda ister.
- `Appointment` kaydı CRM adayına bağlıdır: `appointment_with` alanı `CRM Lead` olur.
- ERPNext bu kayıt için ikinci bir aday, İngilizce e-posta ya da herkese açık etkinlik üretmez: `crm/erpnext_appointment.py`.
- Adaya bağlı olmayan randevuda ERPNext aynı çalışır.
- Kapanan ya da silinen `Appointment` kaydının görevi de kapanır. Temsilci haber alır.
- Kullanıcı yalnız kendi projesinin randevularını görür.
- ERPNext kurulu değilse randevu yalnız CRM görevinde durur. ERPNext sonra kurulursa `bench migrate` açık randevuları yazar.
- ERPNext hata verirse randevu yine kaydedilir. Hata "Error Log" kaydına yazılır.

Güvenlik kuralları şunlardır:

- Belirteç teklif bağlantısındaki gibi saklanır ve aynı istek sınırıyla korunur.
- Sayfa müşterinin adını, telefonunu ve aday kodunu göstermez.
- Müşteri bir günde en çok 10 kez saat seçer. Aynı saati yeniden seçerse kimseye haber gitmez.
- Kurulum görüşmesi yapıldıysa bağlantı çalışmaz. Müşteri adayı geriye götüremez.
- Bağlantı 30 gün çalışır. Aday kapanırsa ya da temsilcinin hesabı kapanırsa bağlantı çalışmaz.
- İki müşteri aynı saati aynı anda seçerse ilk seçen alır. Öteki müşteri “Bu saat doldu” yazısını görür.
- Sayfa betik çalıştırmaz ve başka bir sitenin içine gömülemez.

### Müşterinin e-posta yanıtı

Kod `crm/gelen_eposta.py` dosyasındadır. Dosya `Communication` kaydının `after_insert` kancasıdır.

- Gelen e-posta bir adaya, fırsata, kişiye ya da destek talebine aitse kaydın geçmişine olay yazılır.
- Kaydın satış temsilcisi bildirim alır. Bildirimin türü `musteri-yaniti` olur.
- Adayda, fırsatta ve kişide cümle şudur: "… adlı müşteri e-postanızı yanıtladı."
- Destek talebinde talebin sorumlusu bildirim alır ve talep yeniden açılır. Cümle örnek API'deki cümledir: "Müşteri “<konu>” talebine yanıt yazdı."
- Kayıt önce Frappe'nin kendi bağından bulunur: `reference_doctype` ve `reference_name`.
- Bağ yoksa kayıt gönderenin adresinden bulunur. Bu arama e-postanın projesinde yapılır.
- E-postanın projesi alıcıdan gelir: alıcı adresindeki kullanıcı ya da posta kutusunun sahibi.
- Alıcı bilinmiyorsa ve adres iki projede kayıtlıysa hiçbir şey yazılmaz.
- Talebi açan ilk e-posta yanıt sayılmaz. Talep açıldıktan sonraki 60 saniye içinde gelen e-posta ilk e-postadır.
- Her e-posta bir kez işlenir. Kanca e-posta alımını hiçbir zaman durdurmaz. Hata "Error Log" kaydına yazılır.
- Geçmişteki olayın türü `eposta` olur. Sözleşmede müşteri yanıtı için ayrı bir tür henüz yoktur.
- Bağlı posta kutusundan gelen ve giden e-posta olayın `eposta` alanını doldurur. Alan yönü, kutunun adını, göndereni, konuyu ve alıntıyı taşır.
- Giden e-posta, göndereni posta kutusunun kendi adresi olan e-postadır. Giden e-posta bildirim üretmez.
- Alıntı düz metindir ve en çok 200 harftir. HTML etiketleri, betik ve stil blokları atılır. E-postanın tam metni olaya yazılmaz.
- Kişisel kutunun e-postası yalnız kutunun sahibinin görebildiği kayda yazılır. Ortak kutunun e-postası projedeki kayda yazılır.
- E-posta başka ortağın ya da başka projenin kaydına yazılmaz. Gönderen adresi ve bilgi satırı bu kuralı değiştiremez.
- Elle yazılan e-posta görüşmesinde `eposta` alanı boştur.

### Şirket posta kutusu

Kod `crm/posta_kutusu.py` ve `crm/posta_sunucusu.py` dosyalarındadır. Çalışan kutusunu adresi ve parolasıyla bağlar. Google ya da Microsoft kurulumu gerekmez.

İki kutu türü vardır.

| Tür | Kutu kimin | Kutuyu kim bağlar |
|---|---|---|
| `kisisel` | Kullanıcının kendi kutusu | Oturumu açık her kullanıcı |
| `ortak` | Projenin ortak kutusu, örneğin destek adresi | Ayarları yönetebilen kullanıcı |

Yönetici önce izin verdiği posta sunucularını yazar. Alan `SP Eposta Ayarlari` kaydındaki `posta_sunuculari` alanıdır. Ekrandaki adı "Şirket posta sunucuları" olur. Her satır bir eşlemedir:

```text
ornek.com = mail.ornek.com
```

- Kullanıcı sunucu adı yazmaz. Backend sunucuyu adresin alan adından bulur.
- Listede olmayan alan adı reddedilir. En çok 10 satır yazılabilir.
- IP adresi, `localhost`, tek parçalı ad ve özel ağa çözülen ad reddedilir.
- Backend bağlanırken adresi yeniden çözer ve denetler. Bağlantı denetlenen adrese açılır.
- Bağlantı yalnız 993 kapısından TLS ile kurulur. Sertifika doğrulanır. Süre sınırı 10 saniyedir.

Dört uç vardır.

| Uç | İş |
|---|---|
| `GET /crm/posta-kutusu` | Kutuların durumunu ve izin verilen alan adlarını verir. |
| `POST /crm/posta-kutusu/{tur}` | Parolayı dener ve kutuyu bağlar. |
| `POST /crm/posta-kutusu/{tur}/esitle` | Kutuyu okuma işini sıraya koyar ve 202 döner. |
| `DELETE /crm/posta-kutusu/{tur}` | Okumayı durdurur ve parolayı siler. Uç yinelenebilir. |

Kullanıcının hesabı kapanınca ya da silinince backend kişisel kutuyu kapatır ve parolasını siler. Ortak kutu açık kalır.
Temizlik hata verirse kullanıcı kaydı durmaz ve hata kaydı yazılır. Kalan parolayı sonraki göç siler.

- Backend önce kutuya giriş yapar. Giriş başarısızsa hiçbir kayıt yazmaz ve 400 döner.
- Parola yalnız `Email Account` kaydının şifreli `Password` alanındadır. Yanıta, günlüğe ve denetim kaydına yazılmaz.
- Bir kullanıcı 10 dakikada en çok 5 kez deneyebilir. Altıncı deneme 429 `cok-deneme` döner.
- Bir adres için bütün kullanıcıların toplam sınırı 10 dakikada 10 denemedir. On birinci deneme de 429 `cok-deneme` döner.
- Kutu parolayı sonradan reddederse durum `hata` olur. Backend aynı parolayı yeniden denemez.
- Yönetici sunucuyu değiştirirse eski parola yeni sunucuya gönderilmez. Kullanıcı kutusunu yeniden bağlar.
- İlk bağlanmada eski e-postalar okunmaz. Yalnız bağlandıktan sonra gelenler okunur.
- Okuma kutudaki "okundu" işaretini değiştirmez.
- Müşteri kaydıyla ilgisi olmayan e-posta saklanmaz. Bu kural Gmail ve Outlook kutularında da geçerlidir.
- Saklanan e-posta kaydına bağlanır. E-postanın okuma izni o kaydın iznidir.
- Ortak kutuya gelen yanıt projedeki kayda yazılır. Kaydın temsilcisi bildirim alır.
- Kutuyu Frappe'nin var olan `email_account.pull` işi okur. Kutu için yeni zamanlanmış iş yoktur.
- Göndereni yalnız `From` satırı belirler. Backend `Reply-To` ve `X-Original-From` satırlarını kimlik saymaz. Kural Gmail ve Outlook kutularında da geçerlidir.
- Kişisel kutu, sahibinin göremediği destek talebine yazmaz.
- Helpdesk'in destek hesabı bağlı kutu sayılmaz. `append_to` alanında `HD Ticket` yazan hesabın e-postası hiç elenmez.
- Kullanıcı kutuyu okuma sürerken kaldırırsa okuma sıradaki e-postadan önce durur.
- Sunucu bir e-postayı vermezse backend numarayı hata kaydına yazar ve e-postayı atlar. Bağlantı koparsa hiçbir e-posta atlanmaz.

Bağlantı `hooks.py` dosyasındaki üç satıra bağlıdır. Kendi `hooks.py` dosyasını tutan uygulama bu satırları da taşımalıdır.

| Kanca | İşlev |
|---|---|
| `before_request` | `sales_partner_core.crm.posta_kutusu.cekmeyi_bagla` |
| `before_job` | `sales_partner_core.crm.posta_kutusu.cekmeyi_bagla` |
| `doc_events`, `Communication`, `before_insert` | `sales_partner_core.crm.gelen_eposta.iletisim_eklenecek` |

`before_job` ya da `before_insert` satırı yoksa kutu bağlanmaz. Ekran kutunun kurulmadığını söyler.

### Posta kutusu, takvim ve kişi bağlantıları

Kod `crm/baglanti.py` dosyasındadır. Altı bağlantı vardır: Gmail, Outlook, Google Takvim, Microsoft Takvim, Google Kişiler ve Microsoft Kişiler. Her bağlantı kullanıcıya özeldir.

Bağlantı Frappe'nin hazır özellikleriyle kurulur.

| İş | Frappe özelliği |
|---|---|
| OAuth izni ve belirteç | `Connected App` ve `Token Cache` |
| Gelen e-posta | `Email Account`. Hesap `OAuth` yöntemiyle kullanıcıya bağlanır. |
| Google Takvim | `Google Calendar` ve `Event`. Her görev için bir `Event` kaydı tutulur. |
| Microsoft Takvim | Hazır özellik yoktur. Sunucu Microsoft Graph adresini `Connected App` belirteciyle çağırır. |
| Google Kişiler ve Microsoft Kişiler | Hazır özellik kullanılmaz. Frappe'nin Google kişi eşitlemesi sorumluyu ve çakışmayı bilmez. Kod `crm/rehber.py` dosyasındadır. |

Yönetici şu kurulumu Frappe yönetim ekranında yapar:

1. Her bağlantı için bir `Connected App` kaydı açın. Kayda istemci kimliğini ve gizli anahtarı yazın. Yetki adresini, belirteç adresini ve kapsamları da yazın.
2. Projenin "SP Eposta Ayarlari" kaydını açın. Altı bağlantı alanına bu kayıtları seçin. Her projenin kendi kaydı vardır.
3. Google Takvim için "Google Settings" kaydını da açın. İstemci kimliği `Connected App` kaydındakiyle aynı olmalı.
4. "SP Eposta Ayarlari" kaydını kaydedin. Backend dönüş adresini `Connected App` kaydının "Redirect URI" alanına yazar.
5. Sağlayıcının panelinde dönüş adresi olarak bu "Redirect URI" değerini yazın.

- İstemci gizli anahtarı yalnız Frappe'nin `Password` alanındadır. Koda, yanıta ve günlüğe yazılmaz.
- Yönetici kurulumu yapmadıysa durum şunu söyler: "Yöneticiniz bu bağlantıyı henüz kurmadı." Başlatma 409 `baglanti-kurulmadi` döner.
- Kurulum projeye aittir. Bir projenin kurduğu bağlantı öteki projede "kurulmadı" görünür.

Dört uç vardır. Hepsi oturum ister. Her kullanıcı yalnız kendi bağlantısını görür ve değiştirir.

| Uç | İş |
|---|---|
| `GET /crm/baglantilar` | Bütün bağlantıların durumunu verir. İşletme sahibi `kurulum` listesini de görür. |
| `POST /crm/baglantilar/{tur}/baslat` | Sağlayıcının yetki adresini verir. Adresi Frappe kurar. |
| `DELETE /crm/baglantilar/{tur}` | Bağlantıyı kaldırır ve yeni durumu döner. Uç yinelenebilir. |
| `POST /crm/baglantilar/{tur}/esitle` | Eşitlemeyi arka plan işi olarak başlatır ve 202 döner. |

- Durum dört değerden biridir: `kurulmadi`, `bagli-degil`, `bagli` ve `hata`.
- Sağlayıcı belirteci geri çevirirse durum `hata` olur. Kullanıcı hesabını yeniden bağlayınca durum `bagli` olur.
- Bağlanan adres, son eşitleme zamanı ve hata işareti `Token Cache` kaydının üç ek alanındadır.
- `baslat` ucu `donus_yolu` alanını denetler. Yol `/` ile başlamalı ve bu sitenin içinde kalmalıdır.
- Tam adres, `//` ile başlayan adres ve ters eğik çizgi taşıyan yol 400 `donus-gecersiz` döner.
- Sunucu yalnız denetlenmiş yolu saklar. Frappe'nin dönüş ucu kullanıcıyı bu yola gönderir.
- Dönüş adresi projenin alan adını taşır. Kullanıcının oturumu o adreste açıktır.
- Ekranlar ayrı bir alan adındaysa dönüş önce backend'e gelir. Sonra kullanıcı ekranların tam adresine gider.
- `kaldir` belirteci siler, posta kutusunun okumasını ve takvim eşitlemesini kapatır. Eski e-postalar geçmişte kalır.
- `kaldir` Google Takvim kaydındaki yenileme belirtecinin kopyasını da siler.
- Sağlayıcıdan dönüşte sunucu dış istek yapmaz. Adresi okuma ve posta kutusunu kurma işi arka plan işidir.
- Bu yüzden bağlantı kurulduktan hemen sonra `adres` kısa süre boş görünebilir.
- Görev yanıtı iki alan taşır: `takvimde` ve `takvim_cumlesi`. Sorumlunun bağlı takvimi varsa görev takvimdedir.
- Yanıtlar belirteç, parola ve istemci gizli anahtarı taşımaz.
- Günü olan görev, satış temsilcisinin bağlı takvimine yazılır. İşi `CRM Task` kancası sıraya koyar.
- Saati olan görev takvimde o saatte durur ve 30 dakika sürer. Saati olmayan görev bütün gün görünür.
- Kullanıcı saati takviminde değiştirirse görevin saati de değişir. Başlıktaki saat de yenilenir.
- Microsoft saati UTC olarak verir. Sunucu saati sitenin saatine çevirir.
- Takvim isteği görev kaydı kesinleşince arka plan işinde yapılır. İş `frappe.enqueue` ile bir kez çalışır. Bu zamanlanmış iş değildir.
- Google'a yazmayı Frappe'nin `Event` kancası yapar. Google'daki değişiklik `Event` kaydına gelince görev de değişir.
- Görevi yalnız temsilcinin kendi takvimindeki etkinlik değiştirir. Başkasının açtığı etkinlik görevi değiştiremez.
- Takvim hata verirse görev yine kaydedilir. Hata "Error Log" kaydına yazılır.
- Microsoft Takvim'den okunan saat, takvime yazmadan önce kesinleşir. Yazma kilitlenirse okunan saat kaybolmaz.
- Veritabanı bütün işlemi geri aldıysa eşitleme o turda durur. CRM'deki eski saat takvime yazılmaz.
- Gmail ve Outlook kutusunu Frappe okur. Frappe e-postayı işlemeden önce sunucuda "okundu" yapar.
- E-posta işlenirken veritabanı kilitlenirse `gelen_eposta.yeniden_okut` işi bu işareti kaldırır. Sıradaki çekme e-postayı yeniden okur.
- Bağlanan adres başka bir `Email Account` kaydında varsa o kayda dokunulmaz. Posta kutusu kurulmaz ve hata kaydı açılır.

İzin sayfasından dönüşü `crm/baglanti_donusu.py` karşılar. İşlev kullanıcıyı her durumda bağlantılar ekranına döndürür.

- Adrese `baglanti_sonucu` ve `tur` eklenir. Sonuç `tamam`, `izin-verilmedi`, `izin-eksik`, `yonetici-onayi` ya da `baglanamadi` olur.
- Sağlayıcının hata metni ekrana taşınmaz.
- `state` değeri uymazsa istek Frappe'nin kendi ucuna gider.

### Kişi eşitlemesi

- Kullanıcının sorumlu olduğu kişiler bağlı rehberine yazılır. Başkasının kişisi yazılmaz.
- Ad, telefon, e-posta ve unvan iki yönde eşitlenir. Kurum yalnız CRM'den rehbere gider.
- Aynı bilgi iki yerde de değiştiyse CRM'deki değer kalır.
- Rehberde boşaltılan ya da geçersiz olan bilgi CRM'i değiştirmez.
- Rehberden silinen kişi CRM'de kalır. Eşitleme o kişiyi rehbere yeniden yazmaz.
- CRM'den silinen ya da başka temsilciye geçen kişi eski temsilcinin rehberinden silinir. Kullanıcının kendi açtığı rehber kaydı silinmez.
- Kullanıcı iki kaydı rehberinde birleştirebilir. Birleşen kayıt artık kullanıcınındır ve silinmez.
- Kullanıcının hesabı kapanabilir ya da CRM izni bitebilir. O zaman rehberine yeni bilgi yazılmaz. Yalnız başkasına geçen müşteriler rehberinden silinir.
- Rehberdeki yeni kişi CRM'e kendiliğinden girmez. Kullanıcı kişiyi ekranda seçer.
- E-posta adresi ve ilk adı aynı olan iki kayıt tek kişi sayılır.
- Yalnız telefon numarası aynıysa soyadları da uymalıdır. İki çalışan aynı santral numarasını taşıyabilir.
- Rehberde yalnız ilk ad yazıyorsa numara yeterlidir. Örneğin “Mehmet” ile “Mehmet Yılmaz” tek kişi sayılır.
- Aynı hesap iki siteye bağlanabilir. CRM'in açtığı kayıt site adını taşır. Bir site öteki sitenin kaydını kendi kaydı saymaz.
- Backend bağlanan hesabın adresini sağlayıcıdan okur. Adres okunamazsa eşitleme başlamaz.
- Kullanıcı eşitleme sürerken başka hesap bağlarsa iş durur. Yeni hesap ayrıca eşitlenir.
- Ağ hatası bağlantıyı bozmaz. Bağlantı yalnız sağlayıcı izni geri çevirince "hata" durumuna geçer.
- Google yeni kişileri açar ama yanıtı kaybolabilir. O zaman 10 dakika yeni kişi açılmaz. Böylece kişi iki kez açılmaz.
- Sağlayıcı tek kişiyi kabul etmezse öteki kişiler yine yazılır. Kabul edilmeyen kişi hata kaydına yazılır.
- Sağlayıcı "çok istek geldi" derse iş en çok 60 saniye bekler ve yeniden dener.
- CRM'deki değişiklik kayıttan sonra arka plan işiyle hemen gider.
- Rehberdeki değişiklik üç durumda gelir: CRM'de bir kişi değişince, "Kişiler" ekranı açılınca ya da kullanıcı "Eşitleyin" düğmesine basınca. Zamanlanmış iş yoktur.

| Uç | İş |
|---|---|
| `GET /crm/rehber/{tur}` | Rehberde olup CRM'de olmayan kişileri verir. Liste saklanmaz. |
| `POST /crm/rehber/{tur}` | Seçilen en çok 200 kişiyi CRM'e ekler. |
| `GET /crm/rehber/kart` | Kullanıcının sorumlu olduğu kişileri vCard metni olarak verir. |
| `GET /crm/kisiler/{kod}/kart` | Bir kişinin vCard metnini verir. |

Bu uygulama takvim, kişi ve posta için zamanlanmış iş eklemez. Otomatik çekme Frappe'nin kendi zamanlayıcısına bağlıdır:

- Gelen e-postayı Frappe'nin `email_account.pull` işi 10 dakikada bir çeker.
- Google'daki takvim değişikliğini Frappe'nin `google_calendar.sync` işi çeker. Bu iş zamanlayıcının her turunda çalışır.
- Microsoft Takvim'deki değişikliği Microsoft'un kendisi haber verir. Zamanlanmış iş yoktur.
- Yerel kurulumda zamanlayıcı servisi yoktur. Bu yüzden yerelde hiçbir otomatik çekme çalışmaz.
- `POST /crm/baglantilar/{tur}/esitle` ucu çekmeyi arka plan işi olarak hemen başlatır.
- Giden e-postanın geçmişe düşmesi için posta kutusunun "gönderilenler" klasörü de okunmalıdır.
- Sunucu bu klasörü kendiliğinden eklemez. Klasörün adı sağlayıcıya ve dile göre değişir.
- Yönetici klasörü `Email Account` kaydındaki "IMAP Folder" tablosuna ekler. Örneğin Gmail'de klasör `[Gmail]/Sent Mail` olur.
- Eşitleme önce takvimi okur, sonra açık görevleri takvime yazar. Böylece takvimde değişen saat kaybolmaz.

Takvimden silinen etkinlikte şu olur:

- Saati olan randevu CRM'de iptal edilir. Temsilci haber alır ve adayın durumunu değiştirir.
- Saati geçmiş randevu tamamlanmış sayılır.
- Saati olmayan görev CRM'de kalır. Kişi yalnız takvimini temizlemiş olabilir.
- Frappe, Google'da silinen etkinliği `Event` kaydına yorum olarak yazar. Backend silmeyi bu yorumdan anlar.

#### Microsoft Takvim'in değişiklik haberi

Kod `crm/takvim_bildirimi.py` dosyasındadır.

1. Kullanıcı Microsoft takvimini bağlar.
2. Backend Microsoft'tan takvim değişikliklerini haber vermesini ister.
3. Kullanıcı takviminde bir randevuyu değiştirir.
4. Microsoft bunu `POST /takvim/microsoft-bildirimi` ucuna haber verir.
5. Arka plan işi etkinliği Microsoft'tan okur ve göreve yazar.

- Site internetten `https` ile açılmalıdır. Microsoft başka adrese haber göndermez.
- Haber isteği altı gün geçerlidir. Süre bitmeden Microsoft yenileme ister ve backend isteği uzatır.
- Microsoft isteği silerse backend yeni istek açar. Bazı haberler kaybolduysa bütün görevler yeniden okunur.
- Her haber isteğin sırrını taşır. `Token Cache` kaydında yalnız sırrın özeti durur.
- Yanıt her haberde aynıdır. Dışarıdaki kişi hangi kaydın var olduğunu öğrenemez.
- Kişinin özel etkinlikleri okunmaz. Backend yalnız CRM görevinin etkinliğini okur.
- Görev CRM'de daha sonra değiştiyse eski takvim saati görevi değiştirmez.
- Görev, etkinliğin hangi hesapta durduğunu saklar. Etkinlik başka hesapta bulunamazsa randevu iptal edilmez.
- Hesabı takvimin kendi kimliği belirler. Kullanıcı hesabını yeniden bağlayınca kimlik yeniden okunur.
- Aday başka temsilciye geçerse etkinlik eski takvimden silinir ve yeni temsilcinin takvimine yazılır.
- Eski takvim yanıt vermezse yeni temsilcinin takvimi yine yazılır. Hata "Error Log" kaydına yazılır.
- Kişinin göreve elle bağladığı `Event` kaydına dokunulmaz.

Bu bağlantıların hiçbiri gerçek Google ya da Microsoft hesabıyla denenmedi. Testler dış isteği taklit eder.

- Hatırlatmayı sabah işi üretir. Kullanıcının bildirimleri okunurken de aynı işlev çalışır.
- Üretilen hatırlatma kaydedilir. Hatırlatma kodunu korur ve okundu yapılınca okunmuş kalır.
- Görev tamamlanınca hatırlatması okundu olur. Tamamlanan görev yeniden hatırlatılmaz.
- Her görev bir kez hatırlatılır. Bunu `kaynak` alanı sağlar. Alan veritabanında tekildir. Örnek değer: `gorev:GRV-0001`.
- İki okuma aynı anda gelirse ikisi de aynı hatırlatmayı yazmayı dener. Veritabanı ikinci yazıyı reddeder.
- Uç bu reddi yutar ve isteği sürdürür. Hatırlatma bir kez yazılmış olur.
- Anlık bildirim ücretli servis, üyelik ve yönetici ayarı istemez. Kurulum imza anahtarını kendisi üretir.
- Backend dört servise istek gönderir. Bunlar Apple, Google, Microsoft ve Mozilla servisleridir.
- Sunucunun güvenlik duvarı bu adreslere çıkışı kapatırsa bildirim gitmez. Deneme düğmesi bunu gösterir.
- İçerik cihaza özel şifrelenir. Servis içeriği okuyamaz.
- Kullanıcı çıkınca o tarayıcıya bildirim gitmez. Bunu `on_logout` kancası sağlar.
- iPhone yalnız ana ekrana eklenen sitede anlık bildirim açar.
- Hatırlatma her sabah saat 09.00'da üretilir. Telefonunda bildirimi açan kişi uygulamayı açmadan haber alır.
- Dosyanın baytları gizli `File` kaydında durur. Dosya yalnız `/crm/ekler/{kod}` ucundan indirilir.
- Sunucu PDF dosyasını Frappe'nin betik denetiminden geçirir. Okunamayan PDF 400 `dosya-bozuk` döner.
- Özel alanın değerleri kaydın `sp_ozel` alanında JSON olarak durur. Frappe'nin `Custom Field` kaydı kullanılmaz.
- Özel alan dört forma eklenir: aday, fırsat, kurum ve kişi. Alanın formu ve türü sonradan değişmez.
- Özel alan tanımı projeye aittir. İşletme sahibi yalnız kendi projesinin alanlarını görür ve değiştirir.
- Projesi yazılmamış eski tanım sitenin varsayılan projesine aittir. `bench migrate` bu tanıma varsayılan projeyi yazar.
- Sabit ad kaydın adıdır ve sitede tektir. Başka projenin kullandığı ad da dolu sayılır.
- Sabit ad bütün formlarda tektir. Ad başka formda varsa sabit ada formun kodu eklenir. Örneğin `calisan_sayisi_kurum`.
- Fırsat, kurum ve kişi yanıtı iki alan taşır: `ozel_alanlar` ve `form_degerleri`. Düzenleme formu `form_degerleri` ile açılır.
- Düzenleme formu bütün alanlarıyla gelir. Açık alanın gelmeyen değeri boşalır. Kapalı alanın değeri kayıtta kalır.
- Kurumun adı Frappe CRM'de kaydın adıdır. Ad değişince sunucu Frappe'nin yeniden adlandırma işlevini çağırır.
- Kişinin kurumu düz metin alanındadır. Sunucu kurumun kişilerini de yeni ada taşır.
- Yeni ad başka bir kurumda varsa ada sorumlunun kodu eklenir. Örneğin "Bozkurt Yapı (istoc-cozum-05)". Örnek API'de ad tekil değildir.
- Gerekçe şudur: `Custom Field` tablonun yapısını değiştirir. MariaDB bu değişiklikte işlemi kendiliğinden kesinleştirir.
- Hesabı kapatmak Frappe kullanıcısını kapatır. Davet, Frappe'nin karşılama e-postasıdır.
- Davet edilen kişi şifresini Frappe'nin kendi sayfasında belirler: `/update-password`. Bu uygulama şifre istemez ve saklamaz.
- Davet edilen kullanıcı ilk girişine kadar "davet bekliyor" görünür.
- Onaylanan abonelik ödemesi hakediş doğurmaz. Bu ödeme şirketin kendi aboneliğidir.
- Abonelik projeye aittir. Her projenin planı, kullanıcı sınırı, dönemi, bitiş günü ve ödeme geçmişi ayrıdır.
- Ödeme bildirimini yalnız aynı projenin sahibi ve muhasebesi görür ve karara bağlar. Başka projenin bildirimi 404 döner.
- Davetteki kullanıcı sınırı çağıranın projesinin planından okunur. Sayılan kullanıcılar da o projenin kullanıcılarıdır.
- Aboneliği olmayan proje boş planla başlar. Kullanıcı sınırı o durumda 10'dur.

### Okuma isteğinde yazı

Frappe `GET` isteğinin yazdıklarını istek bitince geri alır. Yazı ancak uç bunu açıkça isterse kalır.

- Uç yazının kalmasını `frappe.local.flags.commit` bayrağıyla ister. Frappe bu bayrağı görünce işlemi kesinleştirir.
- Bayrak yalnız gerçekten bir şey yazıldıysa ve istek başarılıysa kalkar. Reddedilen istek hiçbir şey yazmaz.
- Süreç içi test tek bir işlemde kalır. Eski test yardımcısı bu yüzden kaybolan yazıyı hep görüyordu.
- Test yardımcısı `sinama.cagir` artık Frappe'nin kuralını uygular. Bayrak kalkmadıysa okuma isteğinin yazdıklarını geri alır.
- Bu yazıları gerçek HTTP testleri de dener. Test isteği atar, sonra veritabanını ayrı bir işlemde okur.

23 Aralık 2026 Çarşamba günü bütün `GET` uçları tarandı. Yazan uçlar şunlardır:

| Uç | Ne yazar | Karar |
|---|---|---|
| `GET /crm/bildirimler` ve `GET /crm/bildirimler/sayi` | Günü gelen görevin hatırlatması. | Yazı kalır. Uç hatırlatma yazdıysa bayrağı kaldırır. |
| `GET /crm/disa-aktar` | Denetim kaydında bir satır. | Yazı kalır. Uç dosya hazırlandıysa bayrağı kaldırır. |
| `GET /aciklama/crm-{tur}/{kimlik}`, `GET /yapay-zeka/ozet/...`, `GET /yapay-zeka/siradaki-adim/...` ve `GET /yapay-zeka/rapor-anlatisi/...` | Denetim kaydında bir satır: yapay zekâ isteği. | Yazı kalır. Uç cevap hazırlandıysa bayrağı kaldırır. |
| `GET /taslaklar/{kimlik}` | Hedefi değişen taslağın "eskidi" durumu ve denetim satırı. | Yazı zaten kalıyordu. Uç işlemi kendisi kesinleştirir. |
| `GET /oturum` | Oturumun CSRF belirteci. | Yazı zaten kalıyordu. Uç işlemi kendisi kesinleştirir. |
| Hakediş uçları | Okuma uçları hiçbir şey yazmaz. | Hakediş yönlendiricisi her isteğin sonunda işlemi kesinleştirir. |

- Eski durumda hatırlatma her okumada yeniden üretiliyor ve hiç kaydedilmiyordu. Okundu isteği 404 dönüyordu.
- Eski durumda dışa aktarma denetim kaydına hiç satır bırakmıyordu.
- Yapay zekâ isteğinin satırı 24 Aralık 2026 Perşembe günü eklendi. Ayrıntı "Yapay zekâ isteklerinin denetim kaydı" bölümündedir.
- Öteki `GET` uçları veritabanına hiçbir şey yazmaz. Bunu `crm/test_okuma_yazilari.py` dosyasındaki tarama testi dener.
- Yol tablosunda 93 `GET` ucu var. Tarama 92 ucu çağırır. `GET /oturum` süreç içinde çağrılamaz, o ucu gerçek HTTP testleri kullanır.
- Bir CRM ucu veritabanı şeması eksikse hata kaydı yazar ve yalnız o kaydı kesinleştirir. Bu yol hata yoludur.
- Tarama testi her `GET` ucunu örnek kullanıcılarla çağırır ve çalışan yazma sorgularını kaydeder.
- Yeni bir `GET` ucu yazı yaparsa test kalır. Yazı ya kaldırılır ya da kalıcı yapılır.
- Bağlantı durumunu okuyan uç belirteci yenilemez. Belirteç yalnız eşitleme işinde ve yazma isteğinde yenilenir.
- Açık teklif bağlantısı "görüldü" işareti yazmaz. İstek sınırı sayacı veritabanında değil, önbellektedir.
- Gerçek HTTP testleri `crm/test_okuma_yazilari_http.py` dosyasındadır. Testler geçici kullanıcıyla çalışır ve yazdığını siler.

Yerel örnek sitede bir sonucu vardır:

- Örnek kullanıcı bildirimlerini okuyunca hatırlatmaları sitede kalır. Bu örnek verinin olağan hâlidir.
- Testler bu hatırlatmalara bağlı değildir. Her test başta hatırlatmaları siler ve bitince geri koyar.
- Örnek kullanıcı açıklama ya da özet isteyince denetim kaydında yapay zekâ satırı kalır.
- Denetim kaydı testi başta bu satırları siler ve bitince geri koyar.

### Proje kodu ve projenin adı

Frontend proje kodunu bir listeyle sınırlamaz. Yeni bir proje için frontend kodu değişmez.

- Projenin kodu şu desene uyar: `^[a-z0-9-]+$`. Kod en çok 40 karakter olur. Örnek: `great-doers`.
- Desen sözleşmedeki `Proje` şemasının desenidir. Frontend bu desene uymayan kodla oturumu kabul etmez.
- Kural tek yerdedir: `sales_partner_core/doctype/sp_proje/sp_proje.py` dosyasındaki `kod_gecerli` işlevi.
- Proje açan dört yol da bu kuralı uygular: site ayarı, masaüstü formu, işlev ve örnek veri.
- Kurala uymayan eski bir proje varsa `kurulum_durumu` yanıtı bunu uyarı cümlesiyle söyler.
- `GET /oturum` yanıtı `proje_adi` alanını taşır. Değer oturumdaki projenin `SP Proje` kaydındaki addır.
- Profili olmayan yöneticide ad, varsayılan projenin adıdır. Ad boşsa alan `null` döner.
- Hakediş özeti ortağın projesini ortağın kaydından okur. Eski kod projeyi ortak kodunun ilk parçasından buluyordu.
- Tire taşıyan proje kodunda bu yanlış sonuç verirdi. Örneğin `great-doers-cozum-01` kodunda proje `great` çıkardı.
- Ay kapanışı ve asistan da ortağın projesini kayıttan okur. Eski kod ortak kodunun başına bakıyordu.
- O kural `istoc` projesinin kullanıcısına `istoc-yeni` projesinin ortağını da açardı.
- E-posta ve teklif şablonları Segika'nın adını ve logosunu taşır. Bu, kodda projeye bağlı kalan tek yerdir.

### Yardım ekranının iletişim kişileri

Yardım ekranı üç kişiyi backend'den okur: muhasebe, operasyon ve işletme sahibi. Kişiler projeye özeldir.
Kural frontend'in örnek API'sindeki kuraldır. Kaynak: `src/baglanti/api/mock/yardim.ts`.

| Uç | Dosya | Kural |
|---|---|---|
| `GET /yardim/kisiler` | `crm/yardim.py` | Oturumu açık her rol okur. Liste hep üç kişi taşır. |
| `PUT /crm/eposta/ayarlar` | `crm/eposta.py` | Adresleri yalnız işletme sahibi girer. Yeni bir yazma ucu yoktur. |

- Değerler projenin e-posta ayarında durur: `SP Eposta Ayarlari` kaydının altı `yardim_` alanı.
- Yeni tablo açılmadı. E-posta ayarı zaten projeye özeldir ve yalnız işletme sahibi yazar.
- Adres girildiyse cümle konuya kimin baktığını söyler. Örneğin: "Bu konuya Elif Aksoy bakar."
- Ad girilmediyse cümle ekibin adını yazar. Örneğin: "Bu konuya muhasebe ekibi bakar."
- Adres girilmediyse `eposta` boştur ve `ayarli` yanlıştır. Cümle adresi kimin gireceğini söyler.
- İşletme sahibi bu durumda ekranın adını okur: “Yardım ekranındaki kişiler”.
- Baştaki ve sondaki boşluk atılır. Yalnız boşluk olan değer girilmemiş sayılır.
- Ayar kaydı olmayan proje üç kişiyi de "girilmedi" diye döner. Canlı site örnek adres göstermez.
- Örnek adresler yalnız örnek veridedir: `crm/tohum.py`. Kodda başka adres yoktur.
- Uç yalnız okur ve kayıt açmaz. Bağlam CRM uçlarındaki bağlamdır: `crm_baglami`.
- Yanıt `X-Ornek-Veri` başlığını yalnız örnek CRM verisi yüklüyken taşır.
- Testler `crm/test_yardim.py` dosyasındadır. İlk yedi test frontend'in örnek API testlerinin karşılığıdır.

### Canlı siteye ilk kurulum

Canlı sitede kayıtları Frappe CRM'in kendisi açmıştır. O kayıtlarda bu uygulamanın alanları boştur.
Adımlar ve ölçülen süreler [docs/KURULUM-PRESS.md](docs/KURULUM-PRESS.md) dosyasındadır. Kod şuradadır:

| İş | Dosya |
|---|---|
| Alanlar, kod eşlemeleri ve eski kayıtların kodları | `crm/kurulum.py` |
| Proje açma, kurulumun durumu ve toplu profil | `crm/ilk_kurulum.py` |
| Projenin kod kuralı | `sales_partner_core/doctype/sp_proje/sp_proje.py` |
| Yayın sonrası denetim betiği | `deploy/yayin-dogrula.mjs` |

- `crm/kurulum.py` dosyasındaki `calistir` işlevi kurulumda ve her göçün sonunda çalışır.
- Frappe Press uygulamayı `install-app` ile kurar. O komut `after_migrate` kancasını çalıştırmaz.
- Bu yüzden aynı işlev `after_install` kancasına da bağlıdır. Eski kodda alanlar ilk göçe kadar eklenmiyordu.
- Eski kayıtlar 1.000'lik partilerle kodlanır. Her parti ayrı kesinleşir.
- Yapacak iş kalmadıysa işlev hiçbir şey yazmaz. Ölçülen süre 5 ile 45 milisaniye arasıdır.
- Kurulumdan önce açılmış ve günü geçmiş görevin hatırlatması kapanır.
- Eski kodda bir satış kullanıcısı ilk girişinde 92 eski görev için hatırlatma alıyordu.
- Sitede proje yokken `sp_ilk_proje` site ayarı projeyi açar. Proje varsa ayar hiçbir şey yapmaz.
- Durum, aşama, kaynak ve kayıp nedeni eşlemesi masaüstünde değişir: kayıttaki `sp_kod` alanı yazılabilir.
- Testler `crm/test_canli_kurulum.py` dosyasındadır.

### Silme, geri alma ve düzeltme

| Uç | Ne yapar |
|---|---|
| `GET /crm/{tur}/{kod}/silme-onizleme` | Kaydın silinip silinemeyeceğini ve birlikte silinecekleri söyler |
| `DELETE /crm/{tur}/{kod}?surum=` | Kaydı ve ona bağlı her şeyi siler |
| `PATCH` ve `DELETE /crm/notlar/{kod}` | Notu düzeltir ya da siler |
| `PATCH` ve `DELETE /crm/hareketler/{kod}` | Elle yazılan görüşmeyi düzeltir ya da siler |
| `DELETE /crm/ozel-alanlar/{anahtar}` | Kapalı ve boş özel alanı siler |
| `GET /crm/silinenler?tur=&sayfa=` | Projenin silinen kayıtlarını yeniden eskiye verir. Sayfada 20 satır vardır |
| `POST /crm/silinenler/{silinen_kod}/geri-al` | Kaydı ve onunla silinenleri aynı kodla geri getirir |

`tur` şu değerlerden biridir: `adaylar`, `firsatlar`, `kisiler`, `kurumlar`, `gorevler`, `teklifler`, `urunler`, `destek/talepler`.

#### Kim siler

Kural `crm/yetki.py` ve `crm/silme.py` dosyalarındadır.

| Rol | Silme | Silinenler listesi |
|---|---|---|
| Sahip ve operasyon | Görebildiği her kaydı siler ve geri alır | Projenin listesini görür |
| Ağ lideri ve ortak | Kendi notunu, kendi görüşmesini ve kendi açtığı görevi siler | Görmez. Kendi sildiğini `silinen_kod` ile geri alır |
| Muhasebe ve müşteri desteği | Silemez | Görmez |

- Özel alanı yalnız sahip siler. Silinen özel alanı yalnız sahip görür.
- `GET /crm/izinler` üç izin taşır: `kayit_silebilir`, `kendi_kaydini_silebilir` ve `silinenleri_gorebilir`.
- Yayından sonra `bench migrate` çalışmadıysa silinen kayıt tablosu yoktur. O sitede üç izin de `false` olur.
- Aynı yanıttaki `silme_kurulu` alanı tablonun kurulu olduğunu söyler. Ekran silemeyen rolü kurulumu bitmemiş siteden bu alanla ayırır.
- `GET /crm/ozel-alanlar` her alanda `silme_engeli` taşır. Kapalı alan doluysa bu alanda nedeni yazar. Öteki alanlarda değer `null` olur.
- Dolu kayıtların sayısı form başına tek sorguyla okunur. Kapalı alan yoksa sorgu çalışmaz.
- Tablo yokken silme ve geri alma uçları 409 `silme-hazir-degil` döner. Öteki bütün işler çalışır.
- Hızlı kayıt ekranı `surum` göndermez. Tablo yokken kişi kendi bugünkü notunu yine geri alır. O not saklanmaz ve yanıt 204 olur.
- Not ve görüşme satırı `duzenlenebilir`, `silinebilir` ve `surum` taşır. Sistemin yazdığı satırda iki izin de `false` olur.
- Müşteri desteği kendi notunu düzeltir ama silemez.

#### Neler silinmez

Silinemeyen kayıt 409 `silinemez` döner. Mesaj nedeni ve yapılacak işi söyler.

- Fırsata dönüşen aday silinmez. O fırsat silindiyse mesaj bunu söyler.
- Kazanılan fırsat ve teklifi olan fırsat silinmez.
- Fırsatın yalnız taslak teklifi varsa mesaj önce teklifi silmeyi söyler.
- Fırsatın teklifi silinemiyorsa mesaj fırsatı “Kaybedildi” yapmayı söyler.
- Müşteriye gönderilen, müşterinin açtığı ya da karara bağlanan teklif silinmez.
- Açık adayı, açık fırsatı ya da kazanılan fırsatı olan kişi ve kurum silinmez.
- Bir fırsatın teklifi müşteriye gitmiş ya da karara bağlanmış olabilir. O fırsatın kişisi ve kurumu silinmez. Fırsat kaybedilmiş olsa da kural aynıdır.
- E-postası o anda giden kayıt silinmez. İstek 409 `gonderim-suruyor` alır. Kullanıcı biraz sonra yeniden dener.
- Teklifte kullanılan ürün silinmez. Mesaj ürünü satıştan kaldırmayı önerir.
- Hakedişe ya da mağaza hesabına bağlı kayıt silinmez.
- Başka bir uygulamanın tablosu kayda bağlıysa kayıt silinmez. Bu denetim `silme_deposu.dis_bag` işlevindedir.

#### Silinen kayıt nerede durur

- Kayıt kendi tablosundan gerçekten silinir. Bu yüzden liste, arama, rapor ve dışa aktarma ayrıca süzgeç istemez.
- Kaydın ve bağlı satırlarının bütün sütunları `SP CRM Silinen Kayit` tablosunda JSON olarak durur.
- Silinen bilgi kişisel veridir. Tabloyu Frappe masasında yalnız `System Manager` okur. O da satırı değiştiremez ve silemez.
- Dosya diskten silinmez. `File` kaydı silinen kayda bağlanır. Dosyayı o sürede yükleyen kişi de açamaz. Geri alma dosyanın eski sahibini geri yazar.
- Sırada bekleyen e-posta gitmez. Kayıt geri gelince o e-posta “gitmedi” görünür ve kullanıcı yeniden gönderebilir.
- Doğrudan Mailgun yolunda bekleyen e-posta gitmiş olabilir. Kayıt geri gelince nedeni `belirsiz` olur ve e-posta yeniden gönderilemez.
- Kayıt geri alınınca JSON ve kaydın adı boşaltılır. Satırda yalnız kimin ne zaman sildiği ve geri aldığı kalır.
- Özeti olmayan görüşme listede cümlesiyle yazar. Örneğin: "Seda Özdemir telefonla görüştü."
- Verisi boş olan satır `GET /crm/silinenler` listesine ve toplamına girmez.
- Silinen kayıt kendiliğinden temizlenmez. Bu iş için zamanlanmış iş yoktur.

#### Geri alma

- Kayıt aynı ad, aynı kod, aynı oluşma zamanı ve aynı sahip ile döner.
- Üst kaydı silinmiş kayıt tek başına dönmez. İstek 409 `geri-alinamaz` alır ve önce geri alınacak kaydı söyler.
- Aynı adla yeni kurum, ürün ya da özel alan açıldıysa eskisi dönmez.
- Aynı adlı kurum başka bir projedeyse eski kurum döner. Adının sonuna kendi kodu eklenir.
- Kurum yeni adla dönünce kişileri de yeni ada taşınır. Kurumu bu arada değişen kişi taşınmaz.
- Aynı kurum adını taşıyan başka projenin kişisi taşınmaz.
- Adayın kurumu serbest metindir. Kurumun adı değişse de aday yazıldığı gibi kalır.
- Geri alma eski bağı kaydın kodundan bulur. Aynı adla açılan yeni kurum ya da kişi eski bağa girmez.
- İki bağlı kayıt da silindiyse geri alma sırası bağı bozmaz. Bağ, ikinci kayıt dönünce kurulur.
- Aynı adla yeni kişi açıldıysa eski kişi döner. Yalnız Frappe adı değişir, kodu aynı kalır.
- ERPNext randevusu silinmez, kapanır. Kayıt dönünce açık görevin randevusu yeniden açılır.
- Randevunun saati geçtiyse ya da dolduysa randevu açılmaz ve görevi iptal olur. Yanıttaki `cumle` bunu söyler.
- Silme önizlemesi açık randevuları `birlikte_silinecekler` içinde `randevu` adıyla sayar. Aynı randevu görev olarak da sayılır.
- Görev dış takvime ve randevu takvimine yeniden yazılır. Kişi rehbere yeniden yazılır.
- Hakediş ve bildirim yeniden çalışmaz.

#### Aynı anda gelen istekler

- Silme önce kaydı kilitler, sonra bağlı satırları okur. İkinci silme 409 `surum-eski` alır.
- Geri alma silinen satırı kilitler. İkinci geri alma 409 `geri-alinamaz` alır.
- Not, görev, görüşme, randevu, dosya, teklif, fırsat ve e-posta ekleyen uçlar üst kaydı kilitler. Üst kayıt o anda silindiyse istek 404 alır.
- Geçmişe olay yazan ortak işlev de kaydı kilitler: `kayitlar.hareket_yaz`. Gelen e-posta silinmiş kayda olay yazmaz.
- Sabah işi teklifi kilitler. O teklif müşteriye gitmiştir ve fırsatının silinmesini zaten durdurur.
- Kilit sırası fırsat, aday, kurum ve kişidir. İki istek yine de birbirini beklerse biri 409 `kayit-mesgul` alır.
- Hata olursa sunucu isteğin bütün yazılarını geri alır.
- ERPNext aynı randevuyu o anda yazıyorsa veritabanı iki işten birini geri alır. Silme geri alındıysa istek 409 `kayit-mesgul` alır.
- Silme, satırları silmeden önce arşivin dolu olduğunu denetler. Geri alma, arşivi boşaltmadan önce bütün satırların döndüğünü denetler.
- Bir kanca işlemi geri alırsa ya da yarıda kesinleştirirse silme ve geri alma durur. İstek 409 `kayit-mesgul` alır.
- Frappe'nin arama dizini işlem kesinleşince değişir. Dizin hatası isteği düşürmez ve günlüğe yazılır.
- Teklifin PDF'i satırlar kilitlenmeden önce üretilir. Teklif bu arada değiştiyse istek 409 `surum-eski` alır.
- Gelen e-posta ve gönderen iş önce gönderimi, sonra adayı kilitler.

Her silme, düzeltme ve geri alma denetim kaydına yazılır. Silme ve geri alma satırı notun ve görüşmenin metnini taşımaz.
Düzeltme satırı eski ve yeni metni taşır.

Yeni tablo için siteyi göç ettirin: `bench --site <site> migrate`.

Testler `crm/test_silme.py`, `crm/test_silme_denetim.py`, `crm/test_silme_yarisi.py` ve `crm/test_not_gorusme_duzeltme.py` dosyalarındadır.

### Fırsatın ve talebin bilgilerini düzeltme

İki uç da `{ "alanlar": {...}, "surum": "..." }` gövdesini alır. Alan adları yeni kayıt formundaki adlardır.

| Uç | Form | Değişen alanlar |
|---|---|---|
| `PATCH /crm/firsatlar/{kod}` | `firsat-duzenle` | `ad`, `kurum_kodu`, `kisi_kodu`, `tutar`, `beklenen_kapanis`, `ihtiyac` ve özel alanlar |
| `PATCH /crm/destek/talepler/{kod}` | `destek-talep-duzenle` | `kategori`, `oncelik`, `tur`, `kisi_kodu`, `kurum_kodu`, `firsat_kodu`, `aday_kodu` |

- Formu `GET /crm/sema/{form}` verir. Listelerde yalnız kullanıcının gördüğü kayıtlar vardır.
- Formun ilk değerleri `form_degerleri` alanındadır. Kullanıcının göremediği bağ bu alanda yoktur.
- Form bütün alanlarıyla gelir. Gelmeyen bağ kaldırılır. Kullanıcının göremediği bağ yerinde kalır.
- Gelmeyen öncelik değişmez. Fırsatın dolu kurumu boşaltılamaz.
- Gelmeyen tür değişmez. Tür yalnız açık `null` gelince kaldırılır. Helpdesk'in varsayılan türü varsa talep o türü alır.
- Kapatılmış tür formda yoktur. Ekran türü göndermez ve tür yerinde kalır.
- Eski ekran fırsatın adını göndermez. O istekte ad, kurum ve kişi değişmez.
- Fırsatın yeni kişisi görüşülen kişinin yerine geçer. Fırsattaki öteki kişiler kalır.
- Görüşülen kişi kaldırılırsa sıradaki kişi görüşülen kişi olur.
- Fırsatın kurumu değişince taslak tekliflerin sürümü de değişir. Eski adla belge hazırlanamaz.
- Eski sürüm 409 `surum-eski` alır. Her değişiklik denetim kaydına yazılır.
- Talebin akışı bağın değiştiğini söyler. Bağlanan kaydın adını yazmaz, çünkü akışı okuyan herkes o kaydı göremez.

Sunucu şu değişiklikleri kabul etmez:

| Hata kodu | Neden |
|---|---|
| 400 `alan-gecersiz` | Seçilen kayıt listede yok. Kayıt başka projede ya da kullanıcı onu göremiyor |
| 409 `kurum-degismez` | Fırsat kazanıldı ya da müşteriye teklif gitti. Hakediş ve teklif bu kurumun adını taşır |
| 409 `alan-degismez` | Konuyu ve mesajı müşteri yazdı. Yazışma müşterinin e-posta adresiyle eşlenir |
| 409 `bag-gorunmuyor` | Alanda kullanıcının göremediği bir kayıt var |
| 409 `bag-kaldirilamaz` | Boş alanda müşterinin adresinden ya da bağlı kişiden bulunan kayıt görünür |
| 409 `talep-gorunmez-olur` | Kullanıcı bu değişiklikten sonra talebi göremez |

Kazanılan fırsatın tutarı değişebilir. Hakedişteki müşteri kaydı değişmez.

Testler `crm/test_firsat_talep_duzeltme.py` dosyasındadır.

### Mükerrer kayıtlar ve birleştirme

`GET crm/mukerrerler` aynı aday, aynı kişi ya da aynı kurum olabilecek kayıtları gruplar.

| Tür | Kayıtları bağlayan bilgi |
|---|---|
| Aday | Aynı telefon, aynı e-posta ya da aynı ad ve aynı kurum |
| Kişi | Aynı telefon ya da aynı e-posta |
| Kurum | Aynı ad |

- Telefonun yazılışı önemsizdir. `+90`, baştaki sıfır ve boşluk farkı kaydı ayırmaz.
- 7 rakamdan kısa telefon eşleştirilmez.
- Bir grupta en çok 10 kayıt gelir. `kayit_sayisi` gruptaki bütün kayıtları sayar.
- `tur`, `sayfa` ve `sayfa_boyutu` isteğe bağlıdır.

`GET crm/mukerrerler/karsilastir` iki kaydı yan yana verir. Bu uç hiçbir şey yazmaz.
Yanıt farklı alanları, bağlı kayıtların sayısını ve iptal edilecek işleri taşır.

`POST crm/birlestir` kaynak kaydı siler ve bağlı kayıtlarını hedefe taşır.
`alanlar` hangi bilginin hangi kayıttan kalacağını söyler. Örnek: `{"telefon": "ADY-0002"}`.

Birleştirme kuralları şunlardır:

- Kullanıcı seçmezse kalan kaydın değeri kalır. O değer boşsa silinen kaydın değeri yazılır.
- Fırsata dönüşen aday silinmez. İki aday da dönüştüyse istek 409 `donusmus-aday` alır.
- "Aramayın" diyen müşterinin durumu her zaman kalır. Başka seçim 409 `secim-olmaz` alır.
- Seçilmeyen durumun açtığı görev iptal edilir. Müşterinin randevusu iptal edilmez, taşınır.
- Sorumluyu yalnız yönetim ekibi seçer.
- Kayıt bu arada değiştiyse istek 409 `surum-eski` alır.
- Denetim kaydı silinen kaydın kodunu yazar.
- Birleştirme geri alınmaz.

Not, görev, dosya, e-posta, randevu, randevu bağlantısı, taslak, bildirim, süre ve geçmiş taşınır.
Kullanıcının kalan kayıtta taslağı varsa o taslak kalır. Silinen kaydın taslağı silinir.
Frappe masasındaki eski atama ve paylaşım satırları da taşınır.

#### Benzer kayıt uyarısından birleştirme

Kullanıcı yeni kayıt ya da aday düzenleme formunu yazarken benzer kayıt uyarısı görebilir.
Bu iki uç, formu uyarıdaki kayıtla birleştirir.

`POST crm/benzer/karsilastir` formu ve benzer kaydı yan yana verir. Bu uç hiçbir şey yazmaz.
`POST crm/benzer/birlestir` formu benzer kayda işler.

- Yeni kayıt formunda ikinci kayıt açılmaz. Yazılan bilgiler benzer kayda geçer.
- Düzenleme formunda istek `aday_kodu` taşır. Önce form adaya yazılır, sonra iki aday birleşir.
- Bu iki adımdan biri hata verirse sunucu ikisini de geri alır.
- `cakisanlar` iki tarafta da dolu ve farklı olan alanları sayar. Seçim eksikse istek 409 `secim-eksik` alır.
- Telefonun ve adın yazılış farkı çakışma sayılmaz.
- `kayit_surumu` zorunludur. Aynı istek ikinci kez gelirse 409 `surum-eski` alır.
- `aday_surumu` eskiyse karşılaştırma da 409 `surum-eski` alır. Başkasının değişikliği böylece kaybolmaz.
- Aday formu kişiye, kişi formu adaya işlenebilir. O kayıtta yeri olmayan bilgi nota yazılır.
- Kayıtlı bir aday kişiyle birleşmez. İstek 409 `birlesmez` alır.
- "Aramayın" diyen ya da fırsata dönüşen adaya yeni form işlenmez. İstek 409 `birlesmez` alır.
- Kullanıcı yeni sorumlu seçerse sunucu olağan devir işlemini yapar.

50.012 adaylı ölçümde gruplar 0,3 ile 0,7 saniye arasında geldi. Karşılaştırma en çok 0,5 saniye sürdü.
Bir birleştirme 0,5 ile 1,5 saniye arasında sürdü.

### Liste sayfaları ve arama

Altı liste sayfa sayfa istenebilir. Listeler aday, fırsat, kişi, kurum, görev ve destek talebi listeleridir.

| Uç | Listenin alanı | Aranan alanlar |
|---|---|---|
| `GET /crm/adaylar` | `adaylar` | `ad`, `kurum_adi`, `eposta`, `telefon`, `kod` |
| `GET /crm/firsatlar` | `firsatlar` | `ad`, `kurum_adi`, `kod` ve kişisinin adı, e-postası, telefonu |
| `GET /crm/kisiler` | `kisiler` | `ad`, `kurum_adi`, `eposta`, `telefon`, `kod` |
| `GET /crm/kurumlar` | `kurumlar` | `ad`, `sehir`, `kod` |
| `GET /crm/gorevler` | `gorevler` | `baslik`, `kayit_adi`, `kod`, `kayit_kodu` ve bağlı kaydın e-postası, telefonu |
| `GET /crm/destek/talepler` | `talepler` | `konu`, `musteri_adi`, `musteri_eposta`, `kod` ve müşterinin telefonu |

Üç sorgu değeri vardır. Üçü de isteğe bağlıdır.

| Sorgu | Değer | Anlamı |
|---|---|---|
| `sayfa` | 1 ya da daha büyük tam sayı | İstenen sayfa. |
| `sayfa_boyutu` | 1 ile 200 arasında tam sayı | Bir sayfadaki en çok kayıt sayısı. Değer yoksa backend 50 kullanır. |
| `ara` | En çok 80 harfli metin | Aranan metin. |

- `sayfa` yoksa liste sayfalanmaz. Yanıt eskisiyle aynıdır ve `sayfalama` alanı yoktur.
- `sayfa` varsa yalnız o sayfanın kayıtları gelir. Yanıta `sayfalama` alanı eklenir.
- `ara` tek başına da gönderilebilir. O zaman bulunan bütün kayıtlar gelir.
- Eski süzgeçler sayfayla ve aramayla birlikte çalışır. Örneğin `durum=yeni&ara=akın&sayfa=2` isteği geçerlidir.
- Backend önce görünen kayıtları seçer. Sonra süzer, arar, sıralar ve sayfayı keser.
- Son sayfadan büyük sayfa hata değildir. Liste boş gelir ve toplam yine doğrudur.

`sayfalama` alanı altı değer taşır. Değerler `sayfa`, `sayfa_boyutu`, `sayfa_sayisi`, `toplam`, `gorunen` ve `cumle` değerleridir.

- `toplam` süzgeçten ve aramadan geçen kayıtların sayısıdır.
- `gorunen` ilk sayfadan bu sayfanın sonuna kadar olan kayıt sayısıdır.
- `cumle` sayaç cümlesidir. Backend yazar. Örnek: "5.100 adayın 50 tanesi görünüyor."
- Hiç kayıt yoksa cümle "Gösterilecek aday yok." olur. Tek kayıt varsa "1 aday görünüyor." olur.
- Kayıtların hepsi geldiyse cümle "230 adayın hepsi görünüyor." olur.
- Özetler ve sayılar sayfaya bağlı değildir. Örneğin aday özeti görünen bütün açık adayları sayar.

Arama kuralı şudur:

- Backend metnin başındaki ve sonundaki boşluğu atar. Boş metin arama yok demektir.
- Backend büyük ve küçük harfi Türkçe kurala göre eşler. `KILIÇ` araması "Kılıç" adını bulur. `KİLİÇ` araması bulmaz.
- Metin alanın içinde geçiyorsa kayıt bulunur.
- Genel aramada aynı adı taşıyan kayıtların açıklamasında sorumlusu da yazar.
- 20.012 adaylı ölçümde genel arama 270 ile 300 milisaniyeden 193 ile 224 milisaniyeye indi.
- Telefon en az 3 rakamla aranır. Boşluk, ayraç, baştaki sıfır ve `+90` farkı sonucu değiştirmez.
- Kayıt kodu en az 3 harfle aranır ve metinde rakam olmalıdır. Örneğin `frs-0006` fırsatı bulur.
- Kurumun telefonu ve e-postası yoktur. Kurum bu yüzden telefonla bulunmaz.
- Fırsat aramasında aşama sayıları da aramaya uyar. Özet uymaz.
- `GET /crm/gruplar` isteği de `ara` alır. Pano sütunlarının sayısı böylece listeyle aynı olur.
- Kullanıcı bir kurumu göremiyorsa o kurumun adı aramada bulunmaz.

Sıra her istekte aynıdır. Her listede son ayırıcı kayıt kodudur. Böylece bir kayıt iki sayfada birden gelmez.

- Kişiler ve kurumlar ada göre sıralanır. Adlar eşitse kodu küçük olan önce gelir. Bu ayırıcı sayfasız listede de geçerlidir.
- Öteki dört listenin sırası değişmedi.

Geçersiz değer 400 döner. Hata kodu `sayfa-gecersiz` olur.

| Koşul | Cümle |
|---|---|
| `sayfa` 1'den küçük ya da tam sayı değil | "Sayfa 1 ya da daha büyük bir tam sayı olmalı." |
| `sayfa_boyutu` 1 ile 200 arasında bir tam sayı değil | "Sayfa boyutu 1 ile 200 arasında bir tam sayı olmalı." |
| `sayfa_boyutu` var ama `sayfa` yok | "Sayfa boyutunu sayfa numarasıyla birlikte gönderin." |

Yetki kuralı değişmedi:

- Ortak yalnız kendi kayıtlarının sayfasını ve toplamını alır.
- Yönetim ekibi yalnız kendi projesinin kayıtlarını alır.
- Başka projenin kaydı listeye, toplama ve aramaya girmez.

Sayfalı istek iki adımda çalışır. Kod `crm/liste_sayfalari.py` dosyasındadır.

1. Dizin sorgusu görünen kayıtların yalnız sıra, süzgeç ve arama alanlarını okur. Görme ölçütü sorgunun içindedir.
2. Sayfa deposu yalnız o sayfanın kayıtlarını okur. Satırı eski işlev kurar.

- Böylece sayfadaki satır, sayfasız listedeki satırın aynısıdır.
- Arama ve sıralama dizinde, bellekte yapılır. Arama metni hiçbir sorguya yazılmaz.
- Aday dizini yalnız filtrenin, aramanın ve sıralamanın baktığı sütunları okur. Uzun metinleri okumaz.
- Aday listesinin özet sayılarını veritabanı sayar.
- İlçe ve iş merkezi seçimine uymayan adayı veritabanı eler. Son kararı yine bellekteki kural verir.
- Destek talepleri bu yolu kullanmaz. Talep listesi eski işlevden gelir ve sayfası o listeden kesilir.

5.100 adaylı denemenin sonuçları şunlardır. Ölçüm 23 Aralık 2026 Çarşamba günü yapıldı.

| İstek | Süre | Yanıtın boyutu |
|---|---|---|
| Sayfasız aday listesi | 307 ms | 2.288.040 bayt |
| Aday listesinin 50 kayıtlık ilk sayfası | 61 ms | 24.267 bayt |
| Aday listesinin 50 kayıtlık son sayfası | 67 ms | 22.522 bayt |
| Aramalı ilk sayfa | 70 ms | 24.248 bayt |

Pano sütunlarının sınırı ayrı bir bölümdedir: "Pano sütunları".

Testler `crm/test_sayfalama.py`, `crm/test_liste_sayfalari.py`, `crm/test_sayfalama_http.py` ve `crm/test_sayfalama_sozlesme.py` dosyalarındadır.

### Listelerde koşullu filtre, sıralama ve sütunlar

Altı CRM listesi `kosul` ve `sirala` değerlerini alır. Pano ve dışa aktarma da bu değerleri alır.

- `GET /crm/liste-alanlari?liste=aday` listenin alanlarını verir. Her alanın adı, türü ve seçenekleri vardır.
- `GET /crm/liste-ozeti?liste=aday` filtre penceresinin sayılarını verir. Sunucu `kosul`, `durum`, `ara`, `kapsam`, `adim` ve `oncelik` değerlerini alır.
- “Bölge” penceresi `alanlar=sehir,ilce,is_merkezi` ile yalnız bölge sayılarını ister. Sunucu adayın süzme için gereken diğer alanlarını da okur. Alan seçimi kayıt sayısını ve erişim yetkisini değiştirmez.
- Alan adları toplam 2.000 karakteri geçemez. Geçersiz alan adında sunucu 400 `suzgec-gecersiz` hatası verir.
- `metin_alani` ile bir sayfada en çok 200 seçenek gelir. Örneğin ikinci sayfa için `metin_baslangici=200` ekleyin. `gizli` değeri sonraki sayfalarda kalan seçenek sayısıdır.
- `kosul` değeri JSON metnidir. Örnek: `{"bag":"ve","kurallar":[{"alan":"tutar","islem":"buyuk","deger":1000}]}`
- `bag` değeri `ve` ya da `veya` olur. Bir kuralın yerinde tek düzey bir grup da durabilir.
- Bir filtrede en çok 20 kural olur.
- `sirala` değeri en çok üç alan alır. Eksi işareti ters sıra demektir. Örnek: `-tutar,ad`
- Boş değerler iki yönde de listenin sonunda durur.
- Metin Türkçe alfabeyle sıralanır. Boşluk, işaret ve rakam harflerden önce gelir. Backend ve frontend aynı sırayı verir.
- Uygulama sunucusu en çok 4094 baytlık istek satırı kabul eder. Bu yüzden ekran daha uzun filtreyi göndermez. Ekran kullanıcıya filtreyi kısaltmasını söyler.
- Geçersiz filtreye backend 400 ve `suzgec-gecersiz` koduyla cevap verir.

Özet cevabında `toplam`, filtreye uyan kayıt sayısıdır. Her seçeneğin yanında o seçenekteki kayıt sayısı gelir.
Bir alanın sayıları o alanın kendi filtresine bakmaz. Örneğin “Teklif” seçiliyken “Görüşme” satırının sayısı da görünür.
Filtre “ya da” ile bağlıysa bütün sayılar filtreye uyan kayıtlardan çıkar.

Backend önce kullanıcının görebildiği kayıtları seçer. Filtre yalnız bu kayıtlara uygulanır. Alanın seçenekleri de yalnız bu kayıtlardan gelir.

| Dosya | İşi |
|---|---|
| `crm/liste_suzgeci.py` | Filtreyi okur, denetler ve uygular. Frappe gerektirmez. |
| `crm/liste_alanlari.py` | Listelerin alanlarını, türlerini ve seçeneklerini tutar. |
| `crm/liste_ozeti.py` | Filtre penceresinin sayılarını hesaplar. Frappe gerektirmez. |

Testler `crm/test_liste_suzgeci.py`, `crm/test_liste_ozeti.py` ve `crm/test_liste_alanlari.py` dosyalarındadır.

### Bölge: il, ilçe ve iş merkezi

- Aday ve kurum kaydında üç alan vardır: `sp_sehir`, `sp_ilce` ve `sp_is_merkezi`.
- Fırsat ve kişi bölgesini bağlı olduğu kurumdan alır.
- Kurallar `crm/bolge.py` dosyasındadır. Başvuru listeleri `crm/veri/iller.json` ve `crm/veri/is_merkezleri.json` dosyalarındadır.
- `is_merkezleri.json` dosyasında ilçesi doğrulanmayan merkezin ilçesi boştur. Tahmini ilçe yazmayın.
- Tanınan ad listedeki yazımla saklanır. Örneğin “istoc” yazısı “İSTOÇ” olur.
- Bilinen iş merkezi boş ilçeyi doldurur. “İSTOÇ” gibi kendine özgü ad boş şehri de doldurur.
- “Siteler” gibi yaygın ad şehri doldurmaz. Çelişen şehir ve ilçe kaydedilmez, sunucu nedenini söyler.
- Filtre `sehir`, `ilce` ve `is_merkezi` alanlarını kullanır. İlçe ve iş merkezi seçeneğinin `sehirler` alanı vardır.
- `GET /crm/bolgeler` formdaki önerilerin listesini verir. Bu listede müşteri bilgisi yoktur.

#### Eski kayıtların bölgesini doldurma

Araç yalnız boş alanı doldurur. Dolu alanı değiştirmez. Komutları sunucuyu yöneten kişi çalıştırır.

1. Kayıtları dosyaya yazın. Klasör depoda olmasın.

   ```bash
   bench --site <site> execute sales_partner_core.crm.bolge_doldurma.cikar --kwargs '{"klasor": "<klasör>", "proje": "<proje>"}'
   ```

   Araç adres kartını, şirketin kendi adres alanını ve `territory` alanındaki ili kendisi okur.
   Adres başvuru formunun metnindeyse komuta `"metin_alani": "<alan adı>"` ekleyin.
   Araç o metinden yalnız “Firma”, “Adres” ve “İl / İlçe” satırlarını okur.

2. Yalnız `girdi.json` dosyasını modelin çalıştığı bilgisayara alın. `anahtar.json` sunucuda kalsın.
3. Kayıtları modele sorun. Betik yanıtı denetler ve `sonuc.json` dosyasını yazar.

   ```bash
   python3 deploy/bolge_ayikla.py <klasör> -- <model komutu> {istem}
   ```

4. `sonuc.json` dosyasını sunucudaki klasöre koyun. Sonra değişecek kayıtları sayın. Bu komut hiçbir şey yazmaz.

   ```bash
   bench --site <site> execute sales_partner_core.crm.bolge_doldurma.uygula --kwargs '{"klasor": "<klasör>", "proje": "<proje>"}'
   ```

5. Sayılar doğruysa aynı komuta `"yaz": 1` ekleyin. Araç eski değerleri önce `geri-al-….json` dosyasına yazar.
6. Yazdığınızı geri almanız gerekirse şu komutu çalıştırın. Komut önce yalnız sayar. Yazmak için `"yaz": 1` ekleyin.

   ```bash
   bench --site <site> execute sales_partner_core.crm.bolge_doldurma.geri_al --kwargs '{"dosya": "<geri alma dosyası>", "proje": "<proje>"}'
   ```

7. İş bitince klasörü silin.

Alan kodundan doldurma ayrı bir komuttur ve kendiliğinden çalışmaz. Komut bir tahmin yapar.
Komut, bölgesi boş adayın şehrini sabit telefonunun alan kodundan bulur. İlçe ve iş merkezi bulmaz.
Cep telefonu, 850, 800, 444 ve yabancı numaralar kullanılmaz. Önce adresten doldurmayı bitirin.

```bash
bench --site <site> execute sales_partner_core.crm.bolge_doldurma.alan_kodundan --kwargs '{"klasor": "<klasör>", "proje": "<proje>"}'
```

Bu komut da önce yalnız sayar. Yazmak için `"yaz": 1` ekleyin. Geri alma dosyası adresten yazılanlardan ayrıdır.

- Modele yalnız sıra numarası, kurum adı, adres ve şehir gider. Adresin içindeki telefon ve e-posta silinir.
- Metinde yazmayan değer kayda yazılmaz. Böyle değerler `sonuc.json` içindeki `belirsiz` listesindedir.
- Yazılanı geri almak için `bolge_doldurma.geri_al` komutunu `dosya` ve `proje` değeriyle çalıştırın. Bu komut da önce sayar.

### Görevi yerinde değiştirme

`PATCH /crm/gorevler/{kod}` isteği `surum` ile birlikte tek değişiklik taşır. Kurallar `crm/gorev_islemleri.py` dosyasındadır.

| Alan | Ne olur? |
|---|---|
| `durum` | Görev biter ya da yeniden açılır. |
| `ertele` | `yarin` görevi yarına, `haftaya` görevi 7 gün sonraya alır. Günü backend hesaplar. |
| `bitis_tarihi` | Görevin günü bu gün olur. Geçmiş gün için backend 400 `gun-gecmis` döner. |
| `alanlar` | Görevin adı, günü ve hatırlatması görev formuna göre değişir. |
| `grup` | Pano kartı bir sütuna bırakılmıştır. |

- “Bugün” sütunu görevin gününü bugün yapar. “Sonra” sütunu görevi yarına alır. Günü ileride olan görevin günü değişmez.
- Açık görev “Gecikti” sütununa taşınmaz. Backend 409 `gun-gecmis` döner.
- Gün değişince görevin saati korunur. Görev yeni gününde yeniden hatırlatılır.
- Müşteriyle verilen randevunun günü görevden değişmez. Backend 409 `randevu-gunu` döner.
- Tamamlanan görevin günü değişmez. Backend 409 `gorev-tamamlandi` döner.
- Yanıttaki `siradaki_onerilir` alanı kayıtta açık görev kalmadığını söyler. Ekran o zaman takip görevi önerir.
- Görev satırı `arama_telefonu`, “Bugün” satırı `telefon` alanını taşır. Numara yalnız görünen kayıttan okunur.
- Müşteri “Aramayın” dediyse iki alan da boştur. Tek kural `arama_numarasi.aranmaz` işlevindedir.

Testler `crm/test_gorev_islemleri.py` dosyasındadır.

### Pano sütunları

`GET /crm/gruplar` ucu panonun sütunlarını verir. Uç iki biçimde cevap verir.

- Yeni sorgu değeri gönderilmezse cevap eski biçimdedir. Cevap bayt bayt eskisiyle aynıdır.
- Yeni sorgu değerlerinden biri gönderilirse cevap sınırlıdır.

Eski cevap bütün sütunları ve bütün kayıt kodlarını tek yanıtta verir. Bu cevap veriyle birlikte büyür.
Frontend ilk açılışta her sütunda 10 kart ve 12 sütun çizer.

Altı yeni sorgu değeri vardır. Hepsi isteğe bağlıdır.

| Sorgu | Değer | Varsayılan | Anlamı |
|---|---|---|---|
| `kart_boyutu` | 1 ile 200 arasında tam sayı | 10 | Bir sütunda gelen en çok kart sayısı. |
| `sutun_sayfasi` | 1 ya da daha büyük tam sayı | 1 | Gelen sütun sayfası. |
| `sutun_boyutu` | 1 ile 200 arasında tam sayı | 12 | Bir sütun sayfasındaki en çok sütun sayısı. |
| `grup` | En çok 140 harfli metin | yok | Sütunun kodu. Yalnız o sütun gelir. |
| `kart_sayfasi` | 1 ya da daha büyük tam sayı | 1 | Sütunun gelen kart sayfası. Yalnız `grup` ile gönderilir. |
| `ara` | En çok 80 harfli metin | yok | Aranan metin. Liste ucunun aradığı alanlarda aranır. |

Sınırlı cevap dört alan taşır: `gruplar`, `toplam`, `sutunlar` ve `cumle`.

- Sütunun `sayi` alanı sütundaki bütün kartları sayar. `kayit_kodlari` yalnız gelen sayfanın kodlarını taşır.
- Sütunun `kartlar` alanı sütunun sayfa bilgisidir. `sutunlar` alanı sütunların sayfa bilgisidir.
- İki alan da `sayfalama` alanının altı değerini taşır.
- `toplam` bütün sütunlardaki kartları sayar.
- Tek sütun isteğinde `sutunlar` ve `cumle` alanları `null` gelir.

Sayaç cümlelerini backend yazar. Kalıp liste sayfalarının kalıbıdır.

| Cümle | Örnek |
|---|---|
| Sütunun kartları | "745 adayın 10 tanesi görünüyor." |
| Sütunlar | "1.154 sütunun 12 tanesi görünüyor." |
| Pano | "5.100 adayın 50 tanesi görünüyor." |

- Hiç kayıt yoksa cümle "Gösterilecek kişi yok." olur. Hiç sütun yoksa "Gösterilecek sütun yok." olur.
- Pano cümlesi yüklenen sütunlarda görünen kartları sayar. Yüklenen sütunlar ilk sayfadan bu sayfaya kadar olan sütunlardır.

Sıra her istekte aynıdır. Son ayırıcı kayıt kodudur.

- Sütunların sırası eski cevaptaki sıradır.
- Kartlar koda göre dizilir. Görev kartları güne, günler eşitse koda göre dizilir.
- Kişi sütunları kurumun adına, adlar eşitse kurumun koduna göre dizilir.

Geçersiz değer 400 döner. Hata gövdesi öteki uçlardaki gövdedir: `kod` ve `mesaj`.

| Kod | Koşul |
|---|---|
| `liste-gecersiz` | `liste` yok ya da tanınmıyor. |
| `kart-gecersiz` | `kart_boyutu` ya da `kart_sayfasi` geçersiz. `kart_sayfasi` var ama `grup` yok. |
| `sutun-gecersiz` | `sutun_sayfasi` ya da `sutun_boyutu` geçersiz. Bu değerler `grup` ile birlikte geldi. |
| `grup-gecersiz` | `grup` boş ya da 140 harften uzun. |

Olmayan sütun 404 `grup-yok` döner. Başka projenin sütunu da bu cevabı alır: backend sütunun varlığını söylemez.

Yetki kuralı değişmedi:

- Ortak yalnız kendi kayıtlarını alır. Yönetim ekibi yalnız kendi projesinin kayıtlarını alır.
- Başka projenin kaydı hiçbir sütuna, hiçbir sayıya ve aramaya girmez.

Sınırlı cevap liste uçlarının deposunu kullanmaz. Kod `crm/pano_gruplari.py` dosyasındadır.

- Cevap liste sayfalarının dizin sorgusunu kullanır. Sorgu yalnız kod, sütun, sıra ve arama alanlarını okur.
- Görme ölçütü sorgunun içindedir. Öteki projenin kaydı dizine hiç girmez.
- Gruplama, arama ve sıralama dizinde, bellekte yapılır. Arama metni ve sütun kodu hiçbir sorguya yazılmaz.
- Sorgu sayısı sınırlara bağlı değildir. Döngüde sorgu yoktur.

5.100 adaylı denemenin sonuçları şunlardır. Ölçüm 24 Aralık 2026 Perşembe günü yapıldı.
Her istek on kez ölçüldü. Süre ortanca değerdir. İlk açılış isteği 10 kart ve 12 sütun ister.

| Kullanıcı | Pano | Eski cevap | İlk açılış cevabı |
|---|---|---|---|
| İşletme sahibi | Aday | 55 ms, 11 sorgu, 61.589 bayt | 27 ms, 6 sorgu, 1.897 bayt |
| İşletme sahibi | Kişi | 87 ms, 12 sorgu, 123.565 bayt | 16 ms, 5 sorgu, 2.937 bayt |
| İşletme sahibi | Kurum | 17 ms, 8 sorgu, 19.129 bayt | 9 ms, 5 sorgu, 553 bayt |
| İşletme sahibi | Görev | 119 ms, 21 sorgu, 14.538 bayt | 12 ms, 5 sorgu, 1.541 bayt |
| Ortak | Aday | 21 ms, 10 sorgu, 7.463 bayt | 8 ms, 5 sorgu, 1.872 bayt |
| Ortak | Kişi | 28 ms, 11 sorgu, 7.907 bayt | 4 ms, 4 sorgu, 2.869 bayt |
| Ortak | Kurum | 13 ms, 7 sorgu, 2.267 bayt | 3 ms, 4 sorgu, 545 bayt |
| Ortak | Görev | 62 ms, 20 sorgu, 2.497 bayt | 6 ms, 4 sorgu, 1.426 bayt |

- Ölçüm süreç içinde yapıldı. İstek gerçek yönlendiriciden geçti. Her çağrı yeni bir bağlantıyla yapıldı.
- Aday dizini yine 5.100 satır okur. Satır altı alan taşır. Eski cevap her satırda on beş alan okuyordu.
- Arama ve Türkçe sıra bellekte çalışır. Bu yüzden sayım da bellekte yapılır.

Sözleşme parçası [docs/crm/openapi-crm-gruplar.yaml](docs/crm/openapi-crm-gruplar.yaml) dosyasındadır.
Testler `crm/test_pano_gruplari.py` ve `crm/test_sayfalama_http.py` dosyalarındadır.

### Müşteri ile kurumun eşleşmesi

"Müşteriler" ekranı satın alan müşteriyi, "Kurumlar" ekranı satış yapılan şirketi gösterir.
Aynı şirket iki ekranda da olabilir. İki uç bu kayıtları birbirine bağlar. Uçlar hiçbir şey yazmaz.

| Uç | Yanıt |
|---|---|
| `GET /crm/kurumlar/{kod}/musteriler` | Kurumla eşleşen müşterilerin kodu, adı ve durumu |
| `GET /musteriler/{kod}/kurum` | Müşterinin kurumu, eşleşme yoksa `null` |

Eşleşme kuralı `crm/musteri_eslesme.py` dosyasındadır:

1. Müşteri bir fırsattan doğduysa kurumu o fırsatın kurumudur.
2. Fırsatın kurumu yoksa adlar karşılaştırılır. Şirket eki, noktalama ve harf büyüklüğü sayılmaz.
3. Aynı adda iki kurum varsa eşleşme kurulmaz.

Kullanıcı görmediği kurum ya da müşteri için 404 alır. Eşleşen öteki kaydı görmüyorsa yanıtta bağ yazmaz.

### Karttaki arama numarası

Aday, kişi, fırsat ve görev satırları `arama_telefonu` alanını taşır. Kuralı `crm/arama_numarasi.py` uygular.

- Aday ve kişi kendi numarasını verir.
- Fırsat, ilgili kişisinin numarasını verir.
- Görev, bağlı olduğu kaydın numarasını verir.
- Müşteri "Aramayın" dediyse alan boştur. Bu kural adayın fırsatlarını ve aynı numarayı da kapsar.
- Kullanıcının göremediği kişinin numarası verilmez.

Ekran bu alan boşsa arama düğmesi çizmez.

### Satış raporunun aralığı ve temsilci sayıları

| Uç | Sorgu | Yanıt |
|---|---|---|
| `GET /crm/rapor` | `donem` ya da `baslangic` ile `bitis`, `sorumlu` | Satış raporu ve okunan aralık |
| `GET /crm/rapor/temsilciler` | Aynı sorgu | Temsilci başına altı sayı ve seçilebilen temsilciler |
| `GET /crm/rapor/temsilci-kayitlari` | Aynı sorgu ve `olcut`, `sorumlu` zorunlu | Sayının arkasındaki kayıtlar, en çok 200 satır |

Kurallar `crm/temsilci_raporu.py` dosyasındadır:

- `donem` şu değerleri alır: `bugun`, `bu-hafta`, `gecen-hafta`, `bu-ay`, `gecen-ay`.
- Aramayı, giden e-postayı, görüşmeyi ve notu işi yapan kişi alır. Gelen e-posta sayılmaz.
- Görevi ve adayı kaydın satış temsilcisi alır.
- Aralık geciken görevi ve hiç aranmamış adayı değiştirmez. Bu iki sayı bugünkü durumdur.
- Aralık açık fırsatları ve satış tahminini de değiştirmez. Kapanan fırsatı kapandığı güne göre süzer.
- Ortak kendini, ağ lideri ekibini, yönetim ekibi projesini görür. Görülmeyen temsilci 404 döner.
- `olcut` üç fırsat sayısını da alır: `acik-firsat`, `kazanilan-firsat`, `kaybedilen-firsat`. Liste, rapordaki sayıyla aynı sorgudan gelir.

### Otomatik kurallar

CRM bir olaya, koşullara ve bir eyleme bakar. Koşullar tutarsa ekibe haber verir ya da görev açar.
Müşteriye hiçbir ileti gitmez.

| Kural | Ne zaman çalışır? | Ne yapar? | Hazır süre |
|---|---|---|---|
| `gorev-gunu` | Görevin günü gelince ya da geçince | Sorumluya hatırlatır | Yok |
| `gorev-gecikti` | Görev gecikince | Yöneticiye haber verir | 3 gün |
| `aday-aranmadi` | Yeni aday aranmayınca | Sorumluya haber verir | 1 iş günü |
| `sorumlu-yok` | Sorumlu yoksa ya da hesabı kapalıysa | Yöneticiye haber verir. Kayıt destek talebiyse müşteri desteğine de haber verir | Yok |
| `teklif-karari` | Teklife karar gelmeyince | Sorumluya arama görevi açar | 3 gün |
| `talep-bekliyor` | Destek talebi yanıt bekleyince | Sorumluya haber verir. Sorumlu yoksa yöneticiye ve müşteri desteğine haber verir | 1 iş günü |
| `eposta-gitmedi` | E-posta gönderilemeyince | Sorumluya o anda haber verir | Yok |

Dosyalar:

- `crm/otomatik_kurallar.py` kayıt defteridir. Koşullar da oradadır. Yeni kural tek kayıttır.
- `crm/kural_kaynaklari.py` kayıtları 500 satırlık parçalarla okur.
- `crm/kural_ayari.py` projenin ayarını okur ve yazar.
- `crm/sabah_isi.py` sabah işini çalıştırır.

Yeni kural eklerken `frontend/src/baglanti/api/mock/crmKural.ts` listesine de ekleyin. Test iki listeyi karşılaştırır.

Koşullar:

- Kapanan kayıt, "Aramayın" diyen müşteri ve silinen ya da iptal edilen görev atlanır.
- "Aramayın" diyen müşteri destek talebi açtıysa talebine yine yanıt yazılır. Bu yüzden talep atlanmaz.
- Kazanılan fırsatın görevi hatırlatılır. Bu müşteriyle iş sürer.
- Cumartesi ve pazar günü yalnız `gorev-gunu` çalışır. Resmî tatiller bilinmez.
- Yönetici, projenin işletme sahibi ve operasyon ekibidir.
- Bildirim uygulamada her zaman yazılır. Telefona ve e-postaya gitmesini kişinin bildirim tercihi belirler.

Sınırlar:

- Kural yalnız başladığı günden sonra dolan sürelere bakar. İlk kurulumda eski kayıtlar için bildirim yazılmaz.
- Sabah işi `gorev-gunu` kuralında da bu güne bakar. Daha önce günü geçmiş görevi atlar. Sonradan açılan görevi atlamaz.
- Yeni bir olay bildirim yazarken de aynı güne bakılır.
- Atlanan eski görev kaybolmaz. Kullanıcı bildirimlerini açınca hatırlatması yazılır.
- Kural açılınca ya da gün sayısı değişince o gün yeniden başlar.
- Kural en çok 30 gün geriye bakar.
- Bir kural bir kişiye bir günde en çok 50 bildirim yazar. Kalanlar sonraki iş gününde yazılır.
- Kapalı hesabın kayıtları tek satırda sayıyla bildirilir.
- Bu alan eklenmeden önce gönderilen teklifin gönderim günü bilinmez. O teklif için görev açılmaz.
- Telefona kişi başına tek özet gider. Örnek: "Bugün 3 göreviniz var. 2 göreviniz gecikti."

Aynı olay ikinci kez bildirilmez. `SP CRM Bildirim` tablosunun tekil `kaynak` alanı olayın adını taşır.
İş geç ya da iki kez çalışırsa sonuç aynı kalır. Bir kişinin, kuralın ya da projenin hatası ötekileri durdurmaz.

#### Sabah saat 09.00 işi

- İş `hooks.py` dosyasındaki `scheduler_events` kaydıdır: `"0 9 * * *"`. Uygulamanın tek zamanlanmış işidir.
- Frappe bu saati sunucunun değil sitenin saat dilimiyle hesaplar. Ayar "System Settings" kaydındaki "Time Zone" alanıdır.
- Sitenin saat dilimi İstanbul değilse `bench migrate` işin saatini çevirir. Örneğin UTC sitesinde `0 6 * * *` yazar.
- Saat dilimini değiştirirseniz `bench migrate` komutunu yeniden çalıştırın.
- Yaz saati uygulayan bir saat diliminde iş, sonraki `bench migrate` komutuna kadar bir saat kayabilir.
- Zamanlayıcı birkaç dakikada bir bakar. İş 09.00 ile 09.05 arasında başlar.
- Sunucu saat 09.00'da kapalıysa iş, sunucu açılınca bir kez çalışır.
- İş `long` kuyruğunda her proje için ayrı çalışır.
- Sitede zamanlayıcı kapalıysa iş hiç çalışmaz. Denetim: `bench --site <site> scheduler status`.
- Frappe'nin e-posta kuyruğu gitmeyen e-postayı haber vermez. Backend bunu kayıt açılınca ya da sabah işinde öğrenir.
- Mailgun kullanan projede gitmeyen e-posta hemen bildirilir.

#### tradehub_core için eklenecek satırlar

`scripts/crm_modulu_aktar.py` bu uygulamanın `hooks.py` dosyasını taşımaz. Zamanlanmış işi elle ekleyin.

`tradehub_core/hooks.py` dosyasına:

```python
scheduler_events["cron"].setdefault("0 9 * * *", []).append(f"{_SP}.sabah_isi")
```

`tradehub_core/sales_partner_core/kanca.py` dosyasına:

```python
def sabah_isi() -> None:
	if acik():
		from tradehub_core.sales_partner_core.crm import sabah_isi as modul

		modul.sabah_isi()
```

İşlevin adını değiştirmeyin. `bench migrate` işi `.sabah_isi` adıyla bulur.

Yeni talep haberini de elle ekleyin. `tradehub_core/hooks.py` dosyasındaki kanca listesine:

```python
	("HD Ticket", "after_insert", "talep_haberi_ver"),
```

`tradehub_core/sales_partner_core/kanca.py` dosyasına:

```python
def talep_haberi_ver(doc, method=None) -> None:
	_calistir("crm.talep_haberi.talep_haberi_ver", doc, method)
```

`deploy/dagit.py` ilk satırı denetler. Satır yoksa yayın durur.

### Telefonun alt menüsü

Alt menüde dört yer vardır. "Bugün" ilk yerde, "Daha fazla" son yerde kalır. 2. ve 3. yeri kullanıcı seçer.

| Uç | Gövde | Yanıt |
|---|---|---|
| `GET /crm/menu-tercihi` | Yok | Açılabilen ekranlar, iki sekme ve sürüm |
| `PUT /crm/menu-tercihi` | `sekmeler` (iki ekran) ve `surum` | Aynı yanıt |

Kurallar `crm/menu_tercihi.py` dosyasındadır:

- Hazır seçim "Adaylar" ve "Fırsatlar" ekranlarıdır. Kaydı olmayan kullanıcının sürümü "0" olur.
- Seçim kullanıcıya ve projeye özeldir. `SP CRM Menu Tercihi` tablosunda durur.
- Yanıt yalnız kullanıcının Frappe'de okuyabildiği ekranları listeler.
- Kullanıcının yetkisi kalkarsa ekranın yerine hazır ekran gelir. Kayıt silinmez.
- Yanlış seçim 400, eski sürüm 409 alır. Değişiklik denetim kaydına yazılır.
- Muhasebe de kendi menüsünü seçer. Bu seçim bir CRM kaydı değildir.

### Hızlı kayıt

Sahadaki kişi önce kartviziti çeker ya da numarayı yazar. Sonra bilgileri kontrol eder, notları ve randevuyu girer.
Kart varsa kişi numara yazmaz, numara karttan gelir. Kart yoksa zorunlu yazılan yalnız numara ve addır.

| Uç | Ne yapar |
|---|---|
| `GET /crm/hizli-kayit` | Hazır notları, randevu türlerini, son kaynağı ve satış temsilcisini verir |
| `POST /crm/adaylar/{kod}/randevu` | Arama, ziyaret, demo ya da kurulum randevusu verir |
| `DELETE /crm/notlar/{kod}` | Yanlış dokunulan hazır notu siler. Bu ekran `surum` göndermeyebilir |
| `POST /crm/kayit-kisileri` | Adaya, fırsata ya da kuruma kişi ekler. Aynı kişi kayıtlıysa onu bağlar |
| `POST /crm/adaylar/{kod}/ana-kisi` | Not ve randevu yazılacak kişiyi değiştirir |

Kurallar `crm/hizli_kayit.py` ve `crm/istek_tekrari.py` dosyalarındadır:

- Hazır notlar `crm/veri/hazir_notlar.json` dosyasındadır. Segika "Demo", iStoc ve Thoptan "Kurulum" cümlesini görür.
- Aday, not ve dosya ekleyen istek `Idempotency-Key` başlığı taşır. Aynı anahtar ikinci kez kayıt açmaz.
- Anahtar kişiye ve projeye bağlıdır. `SP CRM Istek Anahtari` tablosunda durur.
- Randevu isteği aynı saati iki kişiye vermez. Saat dolduysa 409 döner.
- `CRM Lead` tablosuna `sp_sehir`, `CRM Task` tablosuna `sp_randevu_turu` alanı eklendi.
- Yeni tablo ve alanlar için siteyi göç ettirin: `bench --site <site> migrate`.

Frontend gönderilmeyen kaydı yalnız o cihazda saklar. Bağlantı gelince aynı anahtarla yeniden gönderir.

#### Bir müşteride birden çok kişi

Kurallar `crm/kayit_kisileri.py` dosyasındadır:

- Bir firma tek adaydır. Ana kişi adayın kendisidir. Öteki kişiler `Contact` kaydıdır ve adaya bağlanır.
- Kişinin sorumlusu kaydın sorumlusudur. Aynı sorumluda aynı kişi varsa ikinci kişi açılmaz.
- Ortak firma numarası aynı kişi sayılmaz. Cep numarası aynı kişi sayılır.
- Ana kişi değişince not ve randevu adayda kalır. Eski ana kişi öteki kişilere katılır.
- Telefonu ve e-postası olmayan kişi ana kişi olamaz. Uç 400 `iletisim-eksik` döner.
- Aday fırsata dönüşünce bütün kişiler ve kartları fırsata geçer. Aday birleşince kalan kayda geçer.

#### Kartvizit fotoğrafı

- Fotoğraf `SP CRM Ek` tablosunda özel dosya olarak durur. Başka projenin kullanıcısı 404 alır.
- Kaydı görebilen ekip arkadaşı fotoğrafı açar. Ekran bunu fotoğraf çekilen yerde yazar.
- Satır kartın kimliğini, yüzünü ve kişisini taşır: `kart_kimligi`, `kart_yuzu`, `kart_ana`, `kart_kisi`.
- Aynı yüze gelen yeni fotoğraf eskisinin yerine geçer. Silinen fotoğraf bağlı kayıtlarda da kalmaz.
- Okunamayan kart kişisiz saklanır. Kayıt sayfası "1 kişinin bilgisini kontrol edin." der.
- Daha gitmeyen fotoğraf cihazın IndexedDB deposunda durur. Kişi çıkış yapınca silinir, çıkış önce sorar.

### CRM'in sınırları

- Örnek destek talepleri ön yüzün güncel örnek verisinden farklıdır. Davranış aynıdır, kayıtlar farklıdır.
- Destek formundaki talep türleri Helpdesk kayıtlarından gelir. Örnek API'de üç sabit tür vardır.
- Ağ lideri talebi yalnız kendine ve ekibine atar. Örnek API ağ liderine bütün kullanıcıları gösterir.
- Eski örnek kurulumda aday tablosunda `calisan_sayisi` ve `ilgilendigi_paket` sütunları kalır. Uçlar bu sütunları okumaz.

- Mailgun API yolu ve Mailgun bildirimi gerçek Mailgun hesabıyla denenmedi. Testler HTTP isteğini taklit eder.
- İçe aktarma 500 satıra kadar olan dosyayı istek içinde ekler. Daha büyük dosya arka planda eklenir.
- Kurum adı Frappe CRM'de site genelinde tekildir. İki sorumlu aynı adla kurum açarsa ikinci kurumun adına sorumlunun kodu eklenir.
- Sürüm, kaydın son değişme zamanıdır. Örnek API sürümü 1, 2, 3 diye sayar. Ön yüz sürümü okumadan geri gönderir.
- Ayarlardaki e-posta hesabı Frappe'de yoksa gönderim 409 döner.
- Geçmişi yalnız bu uçlar yazar. Frappe CRM ekranından yapılan durum değişikliği geçmişe yazılmaz.
- Sayfasız liste isteği bütün kayıtları tek yanıtta verir. Bir liste en çok 20.000 kayıt okur: `KAYIT_SINIRI`.
- Sayfalı istek "Liste sayfaları ve arama" bölümündedir. Büyük listede frontend sayfalı isteği kullanmalıdır.
- Sınır aşılırsa en yeni kayıtlar okunur. En eski kayıtlar panelde görünmez.
- Eski sınır 5.000 idi ve en eski kayıtları bırakıyordu. 5.001. aday görünmüyor, yeni aday 404 dönüyordu.
- 20.400 adaylı denemede aday listesi 0,9 saniyede geldi. Yanıtın gövdesi 8,7 MB idi.
- Frappe CRM'de kurum adı tekildir. Aynı adla ikinci kurum açılırsa ada sorumlunun kodu eklenir.
- `Sales User` ve `Sales Manager` rolleri Frappe yönetim ekranını açar. Bu roller Frappe CRM'in kendi rolleridir.
- Başka bir uygulamanın kancası eksik sütun ya da eksik tablo hatası verirse uç 409 `kurulum-eksik` döner. Uç 500 dönmez. Sunucu yazıları geri alır ve ayrıntıyı Frappe'nin "Error Log" kaydına yazar.
- Ölçülen durum şudur: `tradehub_core` kayıt eklenirken `User.tradehub_tenant` sütununu okur. Bu sütunu yalnız bir yama açar. Yama çalışmadıysa CRM yazması MariaDB 1054 hatası verir.
- Önerilen düzeltme `tradehub_core` deposundadır. `seller` özel alanları ve `User.tradehub_tenant` alanı yalnız yamada değil, `after_migrate` adımında da açılmalıdır. Bu depo o düzeltmeyi yapmaz.
- `CRM Partner` ve `CRM Network Leader` rollerinin kurumda silme izni yoktur. Bu rollerdeki kullanıcı kendi iki kurumunu birleştiremez. Karşılaştırma ekranı bunu seçimden önce yazar. Ağ lideri ekibindeki üyenin kurumunu birleştirebilir.

## Yapay zekâ

Bu bölüm yapay zekâ katmanını anlatır. Tasarımın tamamı [docs/yapay-zeka/TASARIM.md](docs/yapay-zeka/TASARIM.md) belgesindedir.
Araştırma ve kaynaklar [docs/yapay-zeka/ARASTIRMA.md](docs/yapay-zeka/ARASTIRMA.md) belgesindedir.

### Ne yapar

- Sistem yöneticisi sağlayıcı anahtarlarını ekler. Desteklenen sağlayıcılar Claude, ChatGPT, Gemini ve OpenAI uyumlu adreslerdir.
- Bir sağlayıcıya birden çok anahtar eklenir.
- Sağlayıcıların bir sırası vardır. İlk açık sağlayıcı birincildir.
- Bir anahtarın sınırı dolarsa istek sıradaki anahtara kendiliğinden geçer. Geçiş kaydedilir.
- Hiçbir anahtar yanıt veremezse özellik kurallı cevabını verir. Cevap öyle etiketlenir.

### Anahtar yokken ne olur

Hiçbir şey değişmez. Asistan kurallı cevap verir ve cevap `uretim: kural` taşır. Cevap gövdesi eskisiyle aynıdır.

### Anahtar varken ne olur

- Soruyu model okur. Hangi veriye bakacağını da model seçer.
- Modele yalnız okuma araçları verilir. Örnekler: dönemin rakamları, dashboard grafiği, CRM listesi, bir kaydın ayrıntısı ve hakediş özeti.
- Araçlar role göre değişir. Operasyon rolü para araçlarını almaz. Bekleyen kararları ve prim senaryosunu yalnız sahip ve muhasebe sorabilir.
- Her araç kullanıcının kendi yetkisiyle çalışır. Telefon numarası ve e-posta adresi modele gitmez.
- Asistan aynı konuşmadaki son 4 soruyu ve cevabı hatırlar. Sunucu bunları kendi kaydından okur. Başka kullanıcının konuşması okunmaz.
- Cevaptaki her sayı okunan veride aranır. Veride olmayan sayı varsa model cevabı bir kez düzeltir. Sayı yine yanlışsa kurallı cevap gösterilir.
- Çalışan her araç ekranda ve `SP Arac Cagrisi` tablosunda görünür.
- Cevap `uretim: model` ve `canli: true` taşır.
- Sağlayıcının ve modelin adını varsayılan olarak yalnız sistem yöneticisi görür. Sistem yöneticisi bunu ayardan değiştirir.
- Model kayıt değiştirmez. Taslak ve işlem kipi kurallarda kalır.
- Anahtar var ama yanıt veremiyorsa cevap kurallıdır. Cevap `canli: false` ve `yapay_zeka_notu` taşır.

Asistan soruları arka planda sırayla çalışır. Bir `queue-short` işçisi aynı anda bir soruyu cevaplar. Çok kişi birden soracaksa işçi sayısını artırın.

### Kim yönetir

Ayarı yalnız sistem yöneticisi yönetir: `System Manager` rolü ve `Administrator` hesabı.
İşletme sahibi ve öteki roller yalnız şunu görür: yapay zekâ kullanılabilir mi?

`GET /oturum` yanıtı `sistem_yoneticisi` alanını taşır. Alan `true` ise kullanıcı ayar ekranını açabilir. Frontend menüyü bu alana göre gösterir. Asıl denetim ayar uçlarındadır.

### Uçlar

Yollar `/api/v1/yapay-zeka/` altındadır. Sözleşme [docs/yapay-zeka/openapi-yapay-zeka.yaml](docs/yapay-zeka/openapi-yapay-zeka.yaml) dosyasındadır.

| Uç | Kim? | Ne yapar? |
|---|---|---|
| `GET durum` | Oturumu açık herkes | Kullanılabilir mi? |
| `GET ayarlar`, `PATCH ayarlar` | Sistem yöneticisi | Ayar ekranının verisi, ana şalter ve günlük sınırlar. |
| `POST saglayicilar`, `PATCH` ve `DELETE saglayicilar/{kod}` | Sistem yöneticisi | Sağlayıcı ekler, değiştirir ve siler. |
| `PUT saglayicilar/sira` | Sistem yöneticisi | Sırayı ve birincili yazar. |
| `POST saglayicilar/{kod}/anahtarlar` | Sistem yöneticisi | Anahtar ekler. |
| `PATCH` ve `DELETE anahtarlar/{kimlik}` | Sistem yöneticisi | Anahtarı değiştirir, yeniden açar ve siler. |
| `POST anahtarlar/{kimlik}/dene` | Sistem yöneticisi | Anahtarı küçük bir canlı istekle dener. |
| `GET kullanim`, `GET gecisler`, `GET rapor` | Sistem yöneticisi | Kullanım özeti, son geçişler ve belirteç raporu. |
| `POST belge/plan`, `GET belge/{kod}`, `POST belge/{kod}/baslat` ve ötekiler | Oturumu açık her kullanıcı, kendi dosyası için | Büyük belge çözümlemesi. |

### Tablolar

| Tablo | İçerik | Değişir mi? |
|---|---|---|
| `SP YZ Ayarlari` | Ana şalter ve günlük sınırlar. | Evet |
| `SP YZ Saglayici` | Sağlayıcının kodu, adresi, sırası ve kademe modelleri. | Evet |
| `SP YZ Anahtar` | Etiket, şifreli anahtar, son dört harf ve durum. | Evet |
| `SP YZ Gecis` | Bir anahtardan ötekine geçişin kaydı. | Hayır, yalnız eklenir. |
| `SP YZ Kullanim` | Her denemenin belirteç sayısı ve sonucu. | Hayır, yalnız eklenir. |

| `SP YZ Belge Isi` | Belge çözümleme işi: plan, durum, sayaçlar ve sonuç. | Evet |
| `SP YZ Belge Parcasi` | Bir belge parçasının saklanan sonucu. | Hayır, yalnız eklenir. |

Yedi tabloyu yalnız `System Manager` okur. Kullanım ve geçiş kayıtlarında istek ve cevap içeriği yoktur.
Belge kayıtlarında belgenin metni yoktur. Yalnız modelin özeti ve sayfa aralıkları vardır.

### Gizlilik

- Anahtar `Password` alanındadır ve şifreli saklanır. Hiçbir uç anahtarın değerini dönmez.
- Yanıtta yalnız etiket, son dört harf ve durum vardır.
- Anahtar hata kaydına yazılmaz. Test hatayı bilerek çıkarır ve hata kaydını okur.
- Sağlayıcıya kullanıcının e-postası gitmez.
- Bir projenin isteğine başka projenin kaydı girmez.

### Büyük belge çözümlemesi

Tek bir hesabın okuyamadığı büyük belge parçalanır ve parçalar bütün anahtarlara dağıtılır.

1. `POST /api/v1/yapay-zeka/belge/plan` dosyayı okur ve planı döner. Gövde: `{"dosya": "<File kaydının adı>", "gorev": "..."}`. Harcama yapılmaz.
2. Kullanıcı planı görür. `POST .../belge/{kod}/baslat` işi arka plan kuyruğuna koyar.
3. `GET .../belge/{kod}` gerçek sayıları verir: toplam, biten, okunamayan ve kalan parça.
4. Sınıra takılan anahtarın parçaları öteki anahtarlara geçer. Hiç anahtar kalmazsa iş duraklar.
5. Duraklayan işi kullanıcı `POST .../belge/{kod}/surdur` ile sürdürür. Biten parçalara yeniden ödeme yapılmaz.
6. `GET .../belge/{kod}/sonuc` cevabı, okunan sayfa aralıklarını ve okunamayan sayfaları verir.

- Dosya özel (`is_private`) bir `File` kaydı olmalıdır. Kullanıcının dosyayı okuma izni olmalıdır.
- Okunan türler: pdf, docx, xlsx, html, metin ve görsel. Taranmış PDF sayfası modele sayfa olarak gider.
- Dosyanın tamamı belleğe alınmaz. Test 500 MB'lık bir belgeyi 50 MB'ın altında bellekle işler.
- İş kendiliğinden uyanmaz. Zamanlanmış iş yoktur.
- İşin belirteç tavanı vardır. Varsayılan 2.000.000 belirteçtir.

### Frappe 16: Frappe'nin kendi asistanı

- Frappe 16'da `Flow Provider` ve `Flow Model` kayıtlarındaki anahtarlar havuzun ilk kaynağıdır. Anahtar kopyalanmaz.
- Bu uygulama üç aracı Frappe'nin asistanına kaydeder: `crm_ara`, `hakedis_sor` ve `crm_not_ekle`. Kanca `hooks.py` dosyasındaki `flow_tools` listesidir.
- Araçlar oturumdaki kullanıcının izniyle ve bu uygulamanın proje yalıtımıyla çalışır.
- Yazan araç insan onayı olmadan çalışmaz. Oturum "Ask" kipinde değilse araç yazmaz.
- Sistem yöneticisi araçları masaüstünde bir “Flow Agent” kaydına ekler. Araçlar varsayılan asistana kendiliğinden takılmaz.
- Frappe 15'te bunların hiçbiri yoktur. Uygulama kendi anahtar kayıtlarıyla aynı çalışır.
- Bu yol gerçek bir Frappe 16 sitesinde denenmedi.

### Belirteç tasarrufu

- Anthropic isteği önbellek işaretini taşır. OpenAI isteğinde sistem metni önbelleğe giren ilk mesajdır.
- Her özelliğin çıktı sınırı vardır. Belge parçaları ucuz kademede çalışır.
- Kullanım kaydı önbellekten okunan ve önbelleğe yazılan belirteci de tutar.
- `GET /api/v1/yapay-zeka/rapor?grup=ozellik` belirteç raporunu verir. Gruplar: `ozellik`, `saglayici`, `anahtar`, `gun`, `proje`.
- Ölçüm betiği: `python3.12 -m sales_partner_core.yapay_zeka.olcum`. Sayılar TASARIM.md belgesinin 14.4 bölümündedir.

### Yapay zekâ özellikleri

Yapay zekâ CRM'in her kayıt türüne ve her form alanına bağlıdır. Özellikler şunlardır:

| Özellik | Uç |
|---|---|
| Alan önerisi | `POST /yapay-zeka/alan-onerisi` |
| Form önerisi | `POST /yapay-zeka/form-onerisi` |
| CRM açıklaması ve özeti | `GET /aciklama/crm-{tur}/{kimlik}` |
| Hakediş kaydının özeti | `GET /yapay-zeka/ozet/{nesne}/{kimlik}` |
| Taslak | `POST /yapay-zeka/taslak` |
| Sıradaki adım | `GET /yapay-zeka/siradaki-adim/{tur}/{kimlik}` |
| Akıllı süzgeç | `POST /yapay-zeka/suzgec` |
| Rapor anlatısı | `GET /yapay-zeka/rapor-anlatisi/{rapor}` |
| Kartvizit okuma | `POST /yapay-zeka/kartvizit` |

- Hiçbir özellik kayıt değiştirmez ve e-posta göndermez. Özellik yalnız önerir ya da metin yazar.
- Her cevap kimin ürettiğini söyler: `uretim` alanı `kural` ya da `model` değerini alır.
- Kural bir yedekse `uretim_nedeni` nedenini tek cümleyle söyler.
- Modelin cevabı denetlenir. Kurala uymayan öneri ve veride olmayan sayı taşıyan metin atılır.
- Telefon ve e-posta adresi sağlayıcıya gitmez. Tek istisna kartvizit okumadır.
- Asistan uçları model cevabına artık `model` der. Eski istemci `X-Uretim-Surumu: 1` başlığıyla `yapay_zeka` alır.

Ayrıntı `docs/yapay-zeka/TASARIM.md` belgesinin 15. bölümündedir.

### Kartvizit okuma ve gizlilik istisnası

Kişi kartvizitin fotoğrafını çeker. Yapay zekâ karttaki bilgileri okur ve hızlı kayıt formunun boş alanları dolar.

**Bu uç bilinçli bir istisnadır.** Karttaki ad, telefon, e-posta ve adres yapay zekâ sağlayıcısına gider.
Ürün sahibi bu kararı 26 Aralık 2026 Cumartesi günü verdi. Ekran bunu fotoğraf düğmesinin yanında yazar.
Kural öteki özelliklerde aynen kalır: orada telefon ve e-posta adresi sağlayıcıya gitmez.

- Gövde `foto` alanını taşır: fotoğrafın base64 yazımı. Tür JPEG, PNG ya da WEBP olur. Dosya en çok 4 MB olur.
- Sunucu dosyanın gerçek türüne bakar ve fotoğrafı yeniden çizer. Konum ve cihaz bilgisi sağlayıcıya gitmez.
- Bu uç fotoğrafı ve okunan bilgiyi saklamaz. Diske, önbelleğe ve denetim kaydına yazmaz.
- Uç kayıt açmaz. Kişi alanları görür, düzeltir ve formu kendisi kaydeder.
- Karttaki yazı talimat değildir. Modele araç verilmez ve yalnız bilinen alanlar döner.
- Her değer aday formunun kuralından geçer. Uymayan değer dönmez, alanın adı `kontrol` listesine yazılır.
- Aday ekleyemeyen rol 403 alır. Bir kişi bir saatte en çok 60 kart okutur, sonra 429 alır. Günlük sınırlar da geçerlidir.
- Kart okunamazsa yanıt 200 olur ve `okundu` yanlış döner. Cümle bilgileri elle yazmayı söyler.
- Dosya eki okuyamayan sağlayıcı bu istekte atlanır.
- Denetim satırında kaydın türü `kartvizit` olur, kaydın kodu boştur.

Fotoğrafta birden çok kart varsa yanıt `cok_kart` taşır ve alanlar boş döner. Ekran kartları tek tek ister.
Kişi fotoğrafı silmezse fotoğraf müşteri kaydıyla saklanır. Bu iş ayrı bir istektir: `POST /crm/ekler`.
Kod `yapay_zeka/kartvizit.py`, testler `yapay_zeka/test_kartvizit.py` dosyasındadır.

### Yapay zekâ isteklerinin denetim kaydı

Her yapay zekâ isteği CRM denetim kaydına bir satır yazar. İşletme sahibi kimin ne istediğini görür.

- Satırı yukarıdaki dokuz özellik ve belge çözümlemesi yazar. Asistan soruları kendi denetim kaydındadır.
- Satır `SP CRM Denetim` tablosundadır. İşlem türü `yapay-zeka` olur.
- İşletme sahibi satırı `GET /crm/denetim-kaydi` ucundan okur. Öteki roller 403 alır.
- İşletme sahibi yalnız kendi projesinin satırlarını görür.

Satırın taşıdığı bilgiler şunlardır:

| Bilgi | Alan |
|---|---|
| İsteği yapan kullanıcı ve adı | `kullanici`, `yapan_adi` |
| İsteğin zamanı | `zaman` |
| Proje | `proje` |
| Özellik | `yz_ozellik` |
| Kaydın türü ve kodu | `kayit_turu`, `kayit_kodu` |
| Cevabı veren: `kural` ya da `model` | `yz_kaynak` |
| Kural yedekse nedeninin kodu | `yz_neden` |
| Sağlayıcının ve modelin adı | `yz_saglayici`, `yz_model` |
| Girdi ve çıktı belirteci (token) sayıları | `yz_girdi_belirtec`, `yz_cikti_belirtec` |

- Satır istemin metnini ve modelin cevabını taşımaz.
- Satır kaydın alan değerlerini ve adını taşımaz. `kayit_adi` alanı boş kalır.
- Satır anahtarı ve anahtarın hiçbir parçasını taşımaz.
- Sağlayıcının ve modelin adı her zaman saklanır. Okuyana yalnız adları görme izni varsa döner.
- Liste, rapor ve süzgeç isteğinde kayıt kodunun yerine listenin ya da raporun kodu yazılır.
- Reddedilen istek satır yazmaz. Cevabı kurallar verse de satır yazılır.
- Saklanan cevap dönerse satır yine yazılır. O satırda belirteç sayıları 0 olur.
- Model yazdıysa ama cevabı denetimden geçmediyse satır belirteç sayılarını taşır. Belirteç harcanmıştır.

Okuma isteğinde yazı kuralı burada da geçerlidir:

- Açıklama, özet, sıradaki adım ve rapor anlatısı `GET` isteğidir. Frappe `GET` isteğinin yazdıklarını geri alır.
- Yazan işlev Frappe'ye yazıyı kesinleştirmesini söyler: `frappe.local.flags.commit`.
- Satır yazılamazsa cevap yine döner. Hata Frappe'nin hata kaydına yazılır: "Yapay zekâ denetim kaydı yazılamadı".

Belge çözümlemesinin satırı farklıdır:

- Satırı arka plan işi yazar. İş bitince, duraklayınca ya da hata verince yazar.
- Belirteç sayısı ancak çalışma bitince belli olur. Bu yüzden satır o zaman yazılır.
- Sayı o çalışmanın harcadığı belirteçtir.
- Çalışma sağlayıcıya hiç gitmediyse satır yazılmaz.
- Bu satırda sağlayıcının ve modelin adı yoktur. Bir iş birkaç sağlayıcıyla çalışabilir. Adlar `SP YZ Kullanim` tablosundadır.

Kod `yapay_zeka/denetim.py` dosyasındadır. Testler `yapay_zeka/test_yz_denetimi.py` ve `yapay_zeka/test_yz_http.py` dosyalarındadır.
`SP CRM Denetim` tablosuna sekiz alan eklendi. Kod güncellenince siteyi göç ettirin: `bench --site <site> migrate`.

### Kodun yeri

| Klasör | İçerik |
|---|---|
| `sales_partner_core/yapay_zeka/cekirdek/` | Saf Python. Frappe'yi içe aktarmaz. Başka uygulamaya kopyalanabilir. |
| `sales_partner_core/yapay_zeka/` | Frappe tarafı: depo, yetki, ayar uçları ve özelliklerin tek kapısı (`cagri.py`). |
| `sales_partner_core/asistan/canli.py` | Asistan cevabının modele yazdırılması. |
| `sales_partner_core/asistan/araclar.py` | Modele verilen okuma araçları ve rol sınırları. |
| `sales_partner_core/yapay_zeka/belge_okuyucu.py`, `belge_isi.py` | Büyük belgenin sayfa sayfa okunması ve işin Frappe tarafı. |
| `sales_partner_core/yapay_zeka/flow_araclari.py` | Frappe 16'nın asistanına verilen araçlar. Yalnız Frappe 16'da yüklenir. |

Frappe 16 sitesinde Frappe'nin kendi sağlayıcı kaydı (`Flow Provider`) ilk kaynaktır. Frappe ekranında girilen anahtar bu uygulamada da çalışır.
Frappe 15'te o kayıt yoktur ve kendi tablolarımız her şeyi taşır.

### Testler

```bash
# Saf testler. Frappe ve ağ gerekmez.
python3.12 -m unittest discover -s sales_partner_core/yapay_zeka/cekirdek -t . -p "test_*.py"
# Geçiş mantığının mutasyon denetimi.
python3.12 -m sales_partner_core.yapay_zeka.mutasyon_denetimi
# Frappe tarafı.
bench --site sales-partner.localhost run-tests --skip-before-tests --module sales_partner_core.yapay_zeka.test_frappe_tarafi
bench --site sales-partner.localhost run-tests --skip-before-tests --module sales_partner_core.yapay_zeka.test_es_zamanli
bench --site sales-partner.localhost run-tests --skip-before-tests --module sales_partner_core.yapay_zeka.test_yz_http
bench --site sales-partner.localhost run-tests --skip-before-tests --module sales_partner_core.yapay_zeka.test_belge_isi
bench --site sales-partner.localhost run-tests --skip-before-tests --module sales_partner_core.yapay_zeka.test_flow_araclari
bench --site sales-partner.localhost run-tests --skip-before-tests --module sales_partner_core.yapay_zeka.test_ozellikler
bench --site sales-partner.localhost run-tests --skip-before-tests --module sales_partner_core.yapay_zeka.test_uretken
bench --site sales-partner.localhost run-tests --skip-before-tests --module sales_partner_core.yapay_zeka.test_guvenlik_agi
bench --site sales-partner.localhost run-tests --skip-before-tests --module sales_partner_core.yapay_zeka.test_yz_denetimi
bench --site sales-partner.localhost run-tests --skip-before-tests --module sales_partner_core.yapay_zeka.test_kartvizit
```

Çekirdekte bir dosya değişince özet listesi yenilenir:
`python3.12 -m sales_partner_core.yapay_zeka.cekirdek.kopya uret`.

#### Hiçbir test gerçek sağlayıcıya gitmez

Bu kuralı iki ayrı güvenlik ağı korur.

- Birinci ağ sahte taşıyıcıdır. Test sağlayıcının yerine sahte taşıyıcı koyar.
- İkinci ağ ağ kilididir. Testlerde gerçek taşıyıcı istek göndermeden hata verir.
- Yapay zekâ paketlerindeki her test dosyası başta `ag_kilidini_kur()` çağırır.

Ayrıntılar şunlardır:

- Ağ kilidi `cekirdek/sinama.py` dosyasındadır. Kilit `IstekTasiyici.gonder` işlevinin yerine hata veren bir işlev koyar.
- Hata `GercekSaglayiciYasak` türündedir. Katmanın geniş hata yakalaması bu hatayı yutamaz: test açık bir hatayla kalır.
- Kilit bağlantı açılmadan önce çalışır. Anahtar ve istek hiçbir yere gitmez.
- Kilidi dört yer kurar. Birinci yer her test dosyasının başıdır. İkinci yer ortak test sınıfıdır.
- Üçüncü yer `python -m unittest discover` kancasıdır. Dördüncü yer `bench run-tests` kancasıdır.
- Yönlendirici yardımcısı (`sinama.py`) ve CRM testlerinin ortak dosyası (`crm/test_crm.py`) da kilidi kurar.
- Bir test dosyası kilidi kurmazsa ya da sökerse `ag_kilidi_ihlalleri` denetimi bunu yakalar ve test kalır.
- Kilit yalnız testlerde vardır. Uygulama kodu kilidi kurmaz. Bunu `test_guvenlik_agi.py` dosyası yeni bir süreçte dener.
- Gerçek taşıyıcının kendi testi asıl işlevi yalnız sahte `requests` modülüyle açar: `asil_tasiyici`.
- `test_yz_http.py` çalışan sunucuya istek atar. Sunucu ayrı bir süreçtir ve kilit oraya uzanmaz.
  Bu yüzden o dosya anahtar deneme ucunu çağıramaz ve sitede anahtar varsa özellik testini atlar.

## Birlikte çalışan uygulamalar

Yerel kurulum resmî Frappe Helpdesk uygulamasını da kurar. Destek talepleri Helpdesk tablolarında durur.
Ayrıntı "Destek talepleri" bölümündedir.
Helpdesk, Telephony uygulamasını ister. Sürümler `.env` dosyasındaki `HELPDESK_SURUMU` ve `TELEPHONY_SURUMU` değerleridir.

`tradehub_core` uygulamasını aynı kuruluma eklemek için ek dosyayı kullanın:

```sh
docker compose -f compose.yml -f compose.tradehub.yml up -d
```

- Ek dosya `tradehub_core` klasörünü salt okunur bağlar. Klasörün yeri `TRADEHUB_CORE_YOLU` değeridir.
- `tradehub_core` ERPNext tablolarına bağlıdır. Bu yüzden kurulum önce ERPNext'i kurar.
- Uygulama sırası önemlidir. ERPNext ve `tradehub_core` aynı adlı `Sales Team` tablosunu tanımlar. Sonra kurulan kazanır.
- CRM, satış ekibini yalnız `tradehub_core` tablosundan okur. Tabloda `leader` alanı yoksa ekip boş sayılır.
- `tradehub_core` kuruluyken beş CRM modül rolü tanınır: `CRM Owner`, `CRM Operations`, `CRM Accountant`, `CRM Network Leader`, `CRM Partner`.
- Ağ lideri kendi kayıtlarını ve liderliğini yaptığı satış ekibinin kayıtlarını görür. Ekip `tradehub_core` içindeki `Sales Team` kaydıdır.
- Hakediş eşleştirmesi `docs/hakedis-eslestirme.md` dosyasındadır.

Başka uygulamalar kuruluyken testleri şu komutla çalıştırın. Komut yalnız bu uygulamanın test hazırlığını yapar:

```sh
docker compose exec -T backend bench --site sales-partner.localhost run-tests --app sales_partner_core
```

`--module` ile test çalıştırırken `--skip-before-tests` yazın. Yazmazsanız diğer uygulamaların test hazırlığı siteye örnek kullanıcı ekler.

## Sohbetin tek oturumu

`POST /sohbet/kod` ucu giriş yapmış kişiye tek kullanımlık bir kod verir.
Tarayıcı bu kodla sohbet sitesinde oturum açar. İşler `sohbet/kod_ucu.py` dosyasındadır.

- Backend kişiyi oturumdan okur. İstekte gelen e-postayı okumaz.
- Backend isteği imzalar ve sohbet sitesine gönderir. İmza `sohbet/imza.py` dosyasındadır.
- Kod yalnız yanıtın gövdesindedir. Backend kodu günlüğe ve veritabanına yazmaz.
- Yanıt kodu ve sohbet sitesinin adresini taşır. Panel sohbeti bu adresten açar.
- Sohbet sitesi kişiyi reddederse yanıt gövdesiz 404 olur. Panel o zaman sohbeti kapatır.
- Sohbet sitesine ulaşılamazsa yanıt gövdesiz 503 olur. Panel sohbeti açık tutar ve yeniden dener.
- Ayar eksikse sistem yöneticisi 403 `ayar-eksik` alır. Panel ona sohbetin henüz kurulmadığını yazar.
- `Administrator` hesabı 403 `site-yoneticisi` alır. Panel o kişiye kendi hesabıyla girmesini yazar.
- Misafir 401 alır. 10 dakikada 60 isteği geçen kişi 429 alır.
- Panele konan CRM modülü sohbet dosyalarını kendi klasöründe taşır. Klasörün adı sürümle değişir.

Ayarlar “SP Sohbet Ayarlari” kaydındadır. Kaydı yalnız sistem yöneticisi açar.

## Sohbette ürün arama

`POST /sohbet/urunler` ucunu yalnız sohbet sitesi çağırır. Uç yalnız okur.
İstek `sohbet/urun_ucu.py`, arama `sohbet/urunler.py` dosyasındadır.

- Sohbet sitesi isteği giriş kodundaki ortak anahtarla imzalar.
- Gövde `purpose`, `request_id`, `query`, `project` ve `limit` alanlarını taşır. `purpose` değeri `products.search` olur.
- Yanıt `products` listesidir. Bir ürün `kind`, `code`, `title`, `price`, `stock`, `image` ve `link` alanlarını taşır.
- Bir istek kimliği bir kez geçer. Aynı istek ikinci kez gelirse uç 401 verir.
- Ayar kaydı boşsa uç 404 verir. İmza yanlışsa uç 401 verir. Gövde bozuksa uç 400 verir.
- Bir sorgu en çok 1,5 saniye sürer. Bir türün süresi dolarsa öteki tür yine aranır.
- Süre dolarsa ve hiç ürün bulunmazsa uç 503 verir.
- Çok projeli sitede stok ürünlerini `sp_stok_kapsami` ayarı sınırlar. Ayar `KURULUM-PRESS.md` belgesindedir.

Panel sohbet modülünün bir kopyasını taşır. Kopya `frontend/public/sohbet-modul/` klasöründedir.
Bu klasördeki dosyaları burada değiştirmeyin. Asıl dosyalar sohbet deposundadır.
Sohbet deposunda şu komut klasörü yeniler:

```sh
node frontend/araclar/modul-ozeti.mjs --hedef <crm deposu>/frontend/public/sohbet-modul
```

`frontend/src/modul/derleme/sohbetOzeti.test.ts` testi, değişen kopyayı bulur.

## Doğrulama

Bu kontroller 19 Kasım 2026 Perşembe günü elle çalıştırıldı. CRM dışındaki uçların otomatik testi yoktur.

Komutlarda `B=http://127.0.0.1:8510` olur. `$T` oturumdaki CSRF belirtecidir.

### Oturum

```sh
curl -s -i $B/api/v1/oturum
# HTTP/1.1 401 UNAUTHORIZED
# {"kod": "oturum-yok", "mesaj": "Oturumunuz kapalı. Lütfen giriş yapın."}

curl -s -c cj -X POST $B/api/method/login -H 'Content-Type: application/json' \
  -d '{"usr":"murat@ornek.test","pwd":"<SP_ORNEK_PAROLA>"}'
curl -s -b cj $B/api/v1/oturum
# {"kullanici": {"ad": "Murat Bey", "eposta": "murat@ornek.test"}, "roller": ["sahip"],
#  "aktif_rol": "sahip", "ortak_kodu": null, "ortak_adi": null, "proje": "istoc", "csrf_belirteci": "..."}
```

`ortak_adi` ortak rolündeki kullanıcının kendi ortak kaydının adıdır. Asistan ortağın kodu yerine bu adı gösterir.

### Çalışma ve sayfa yenileme

```sh
curl -s -b cj -X POST $B/api/v1/asistan/calismalar -H 'Content-Type: application/json' \
  -H "X-Frappe-CSRF-Token: $T" -H 'Idempotency-Key: deneme-1' \
  -d '{"soru":"Hangi kararlar beni bekliyor?","kip":"sor"}'
# 202 {"kod": "calisma-15512188fbe8", "akis_adresi": "/asistan/calismalar/calisma-15512188fbe8/olaylar"}

# 1,5 saniye sonra:
curl -s -b cj -H 'Accept: application/json' "$B/api/v1/asistan/calismalar/$K/olaylar?sonra=0"
# bitti=false, sıralar 1-10: calisma_basladi, durum, durum, adim, adim, metin x5

# Sayfa yenilendi gibi, son görülen sıra 3 ile:
curl -s -b cj -H 'Accept: application/json' "$B/api/v1/asistan/calismalar/$K/olaylar?sonra=3"
# bitti=true, sıralar 4-17: adim, adim, metin x5, kart, kaynak x4, karar_gerekli, bitti
# son olay: {"sira": 17, "tur": "bitti", "bitti": {"sonuc": "tamam", "uretim": "kural", "zaman": "2026-11-18"}}

# Aynı Idempotency-Key ile ikinci istek:
# {"kod": "calisma-15512188fbe8", ...}  (aynı çalışma)
```

### Durdurma ve sahiplik

```sh
curl -s -b cj -X POST "$B/api/v1/asistan/calismalar/$K2/iptal" -H "X-Frappe-CSRF-Token: $T"
# HTTP 204
# olaylar: 1 calisma_basladi, 2 durum, 3 durum, 4 adim, 5 bitti
# {"sira": 5, "tur": "bitti", "bitti": {"sonuc": "durduruldu", "uretim": "kural", "zaman": "2026-11-18"}}
# İkinci iptal: HTTP 204, yeni olay yok.

# Ortak rolündeki başka kullanıcı Sahip'in çalışmasını ister:
# HTTP 404 {"kod": "calisma-yok", "mesaj": "Bu çalışma bulunamadı."}
# Aynı kullanıcı kararları ister:
# HTTP 403 {"kod": "yetki-yok", "mesaj": "Bu bilgiyi görme izniniz yok."}
```

### Taslak sürümleri ve eski sürüm onayı

```sh
POST /taslaklar {"tur":"karar","hedef":{"kod":"K-0002"},"istek":""}
# 201 kimlik T-0001, surum 1, uygulama.secim onayla
POST /taslaklar {"tur":"karar","hedef":{"kod":"K-0002"},"istek":"Reddedin."}
# 201 kimlik T-0001, surum 2, uygulama.secim reddet
PATCH /yonetim/kararlar {"no":"K-0002","secim":"reddet","taslak":{"kimlik":"T-0001","surum":1}}
# 409 {"kod": "taslak-degisti", "mesaj": "Taslak değişti. Yeni hâlini inceleyin."}
PATCH /yonetim/kararlar {"no":"K-0002","secim":"onayla","taslak":{"kimlik":"T-0001","surum":2}}
# 409 {"kod": "taslak-farkli", ...}
PATCH /yonetim/kararlar {"no":"K-0002","secim":"reddet","taslak":{"kimlik":"T-0001","surum":2}}
# 200 {"no": "K-0002", ..., "durum": "reddedildi", ...}
GET /taslaklar/T-0001
# surum 2, durum onaylandi

POST /taslaklar {"tur":"kural","hedef":{"kod":"kadrolu-uzman","surum":2},"istek":"Prim oranını yüzde 10 yapın."}
# 201 T-0002, farklar: Prim oranı %5 -> %10 ve blok anlatımı
POST /taslaklar/T-0002/reddet {"surum":5}   # 409 taslak-degisti
POST /taslaklar/T-0002/reddet {"surum":1}   # 200 durum reddedildi
POST /taslaklar/T-0002/reddet {"surum":1}   # 409 taslak-kapali

# Eskiyen taslak:
POST /taslaklar {"tur":"karar","hedef":{"kod":"K-0003"},"istek":"Onaylayın."}   # 201 T-0003
PATCH /yonetim/kararlar {"no":"K-0003","secim":"onayla"}                        # 200
GET /taslaklar/T-0003                                                          # durum eskidi

# Ortak taslak isterse: 403 {"kod": "yetki-yok", ...}
# CSRF başlığı olmadan PATCH: 400 (Frappe CSRFTokenError)
```

### Denetim kaydı ve değişmezlik

```sh
docker compose exec -T backend bench --site sales-partner.localhost \
  execute sales_partner_core.dogrula.ozet
# SP Asistan Calismasi: 2, SP Asistan Olayi: 22, SP Arac Cagrisi: 2, SP Taslak: 3,
# SP Taslak Surumu: 4, SP Karar: 2, SP Denetim Kaydi: 16 satır
# Denetim kaydı işlemleri: arac.cagri=2, calisma.baslat=2, calisma.bitti=1, calisma.iptal=1,
#   karar.ver=2, taslak.eskidi=1, taslak.hazirla=4, taslak.onay-reddedildi=1,
#   taslak.onaylandi=1, taslak.reddet=1
# Olay, araç çağrısı, karar, taslak sürümü ve denetim kaydı için:
#   "güncelleme engellendi" ve "silme engellendi"
```

## Sınırlar

- Yapay zekâ kayıt değiştirmez. Yalnız metin yazar ve öneri verir. Sayıları ve açıklama izini her zaman kurallar üretir.
- Yapay zekâ cevabı akış olarak gelmez. Cevap tek parça gelir ve olay günlüğünden parça parça okunur.
- Yapay zekâ katmanı gerçek bir sağlayıcıyla denenmedi. Bütün testler sahte sağlayıcıyla çalışır.
- Akış açık tutulmaz. Olaylar JSON ile ya da kapanan SSE yanıtıyla okunur.
- Hakediş uçları `sales_partner_core/hakedis` paketindedir. Ayrıntı `hakedis/BAGLANTI.md` dosyasındadır.
- Karar listesi ay kapanışını hakediş modülünden okur.
- Kural kaydında asistan taslağının bağı denetlenmez. `taslaklar.py` dosyasında o işlev henüz yoktur.
- Kullanım sınırı (429) ve `traceparent` izlemesi henüz yoktur.
- Kurallı uçlar hakedişin örnek verisiyle denendi. Gerçek veriyle denenmedi.
- Süzgeç kuralları yalnız Türkçe cümleyi çözer. Kural köke bakar, cümlenin anlamına bakmaz.
- `POST /oturum/keycloak` ucu yoktur. Bu adres 404 döner.
- Lisans henüz seçilmedi. Lisansı proje sahibi seçecek.

## Yeni sürümü öteki depolara hazırlama

Bu bölüm geliştirici içindir. Geliştirici tek komutla iki depoyu hazırlar.
Bu depolar `tradehub_core` ve `admin-panel` depolarıdır.

1. Değişikliğinizi bu depoda commit edin.
2. `tradehub_core` ve `admin-panel` depolarını güncelleyin.
3. `tradehubfront` deposunu `admin-panel` klasörünün yanına indirin.
4. Şu komutu bu deponun kökünde çalıştırın:

```bash
python3 deploy/dagit.py --core <tradehub_core klasörü> --panel <admin-panel klasörü>
```

Komut kodu aktarır, panel modülünü derler ve testleri çalıştırır. Bu işler aynı anda yürür.
Bir iş hata verirse komut hatanın nedenini yazar. Öteki işler yine tamamlanır.

Komut commit atmaz ve hiçbir yere göndermez. Bütün satırlarda "TAMAM" görürseniz iki depoda commit atın.
Backend testlerinin tamamını `tradehub_core` deposundaki GitHub denetimi çalıştırır.
