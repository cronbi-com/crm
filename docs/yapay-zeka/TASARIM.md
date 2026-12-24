# Yapay zekâ katmanı: tasarım

Bu belge 23 Aralık 2026 Çarşamba günü yazıldı. Araştırmanın sonuçları [ARASTIRMA.md](ARASTIRMA.md) belgesindedir.
Uçların sözleşmesi [openapi-yapay-zeka.yaml](openapi-yapay-zeka.yaml) dosyasındadır.

## Özet

- Katman iki parçadır. Çekirdek saf Python'dur ve başka uygulamaya kopyalanabilir. Öteki parça bu uygulamanın Frappe tarafıdır.
- Süper admin anahtarları ekler. Bir sağlayıcıya istediği kadar anahtar ekler.
- Süper admin sağlayıcıların sırasını seçer. İlk açık sağlayıcı birincildir.
- Özellik model adı istemez. Özellik bir kademe ister: hızlı, dengeli ya da güçlü.
- Bir anahtarın sınırı dolarsa istek sıradaki anahtara kendiliğinden geçer. Her geçiş kaydedilir.
- Hiçbir anahtar yanıt veremezse özellik tek bir cümle alır. Özellik o zaman kurallı cevabını verir.
- Kurallı cevap hiçbir zaman yapay zekâ cevabı gibi etiketlenmez.
- Anahtarın değeri şifreli saklanır. Değer hiçbir yanıtta, kayıtta ve hata kaydında görünmez.
- Zamanlanmış iş yoktur. Süreli durumlar okunurken biter.

## 1. İki parça

```text
sales_partner_core/yapay_zeka/
├── cekirdek/        saf Python. Frappe yok. Kopyalanabilir.
├── depo.py          çekirdeğin depo arayüzünün Frappe karşılığı
├── yetki.py         süper admin denetimi
├── ayarlar.py       ayar uçlarının iş kuralları ve denetim kaydı
├── yollar.py        REST yol tablosu
├── cagri.py         özelliklerin tek kapısı
└── mutasyon_denetimi.py
```

### Çekirdek

Çekirdek yalnız standart kitaplığı ve `requests` paketini kullanır. Python 3.10 ile uyumludur.
İçerideki dosyalar birbirini göreli yolla içe aktarır. Hiçbiri klasörün dışına çıkmaz.

| Dosya | Görevi |
|---|---|
| `turler.py` | Veri türleri: istek, cevap, sağlayıcı ayarı, anahtar bilgisi, anahtar durumu, kayıtlar. |
| `saglayicilar.py` | Bilinen sağlayıcılar, varsayılan modeller, kademe çözümü ve adres denetimi. |
| `api_anthropic.py`, `api_openai.py`, `api_gemini.py`, `api_uyumlu.py` | Dört konuşma biçiminin istek ve cevap eşlemesi. |
| `uyarlayici.py` | Tek sağlayıcıya tek istek: kurar, gönderir, hatayı sınıflandırır, cevabı çözer. |
| `siniflandir.py` | Sağlayıcı hatasını sınıfa çevirir. Bekleme süresini ve yenilenme anını bulur. |
| `durum.py` | Anahtar durumunun geçiş kuralları. Saf işlevlerdir. |
| `havuz.py` | Sağlayıcıyı ve anahtarı seçer. Hata olunca sıradaki adaya geçer. |
| `depo.py` | Depo arayüzü ve bellekte çalışan depo. |
| `tasima.py` | HTTP taşıyıcısı. Testler sahte taşıyıcı verir. |
| `istem.py` | İstem kurma, veri bloğu ve proje yalıtımlı bağlam toplayıcı. |
| `dongu.py` | Araç döngüsü: izin listesi ve yazmadan önce onay. |
| `flow_esleme.py` | Frappe'nin kendi sağlayıcı kaydını bu katmanın türlerine çevirir. |
| `guvenlik.py`, `sozler.py`, `hatalar.py` | Gizlilik yardımcıları, Türkçe cümleler ve hata türleri. |
| `kopya.py`, `kopya.json` | Klasörün özet listesi ve denetimi. |

Dört konuşma biçiminin adları Frappe'nin `Flow Provider.api` alanındaki değerlerle aynıdır:
`anthropic_messages`, `responses`, `gemini` ve `chat_completions`.

Hazır SDK eklenmedi. İstekler `requests` ile düz HTTPS üzerinden gider. `requests` zaten bağımlılıktır.

### Depo arayüzü

Havuz ayarı ve durumu depodan okur. Arayüz dokuz işlevdir (`cekirdek/depo.py`, `Depo`):

| İşlev | Görevi |
|---|---|
| `acik_mi()` | Yapay zekâ bu sitede açık mı? |
| `simdi()` | Şimdiki an. |
| `saglayicilar()` | Sağlayıcılar, sitedeki sırayla. |
| `anahtarlar(saglayici)` | Sağlayıcının anahtarları, sırayla ve güncel durumlarıyla. Değer dönmez. |
| `anahtar_degeri(kimlik)` | Anahtarın gizli değeri. |
| `durum_guncelle(kimlik, degistir, sir_surumu)` | Durumu kilit altında okur, hesaplar ve yazar. |
| `gecis_yaz(kayit)` | Geçiş kaydını ekler. |
| `kullanim_yaz(kayit)` | Kullanım kaydını ekler. |
| `gunluk_sinir(baglam)` | Günlük sınırı ve bugünkü sayıyı döner. |

## 2. Frappe merkezde

Frappe 16.60.0 sürümünden beri sağlayıcı ayarını `Flow Provider` kaydında tutar. Frappe 15'te bu kayıt yoktur.
Bu uygulama iki sürümde de çalışır.

**Frappe 16'da.** `Flow Provider` kaydı ilk kaynaktır.

- Frappe ekranında girilen anahtar bizim özelliklerimizde de çalışır. Anahtar kopyalanmaz, her istekte oradan okunur.
- O anahtar sağlayıcının ilk anahtarı olur. Etiketi “Frappe ekranındaki anahtar” olur.
- Ek anahtarlar, sıra ve kademe modelleri bizim kayıtlarımızdadır. Böylece Frappe'de olmayan üç şey eklenir: çok anahtar, birincil seçimi ve otomatik geçiş.
- Frappe ekranındaki anahtar bizim ekranımızdan değiştirilemez ve silinemez. Yalnız durumu sıfırlanabilir.

**Frappe 15'te.** Bizim kayıtlarımız her şeyi taşır. Alanlar `Flow Provider` ile aynı biçimdedir.

Eşlenen alanlar şunlardır (Frappe 16.68.0):

| `Flow Provider` alanı | Bizim karşılığımız |
|---|---|
| `provider` | `SP YZ Saglayici.saglayici` (kaydın adı) |
| `api` | `SP YZ Saglayici.api` |
| `base_url` | `SP YZ Saglayici.taban_adres` |
| `enabled` | `SP YZ Saglayici.etkin` |
| `api_key` (Password) | `SP YZ Anahtar.api_key` (Password) |
| `Flow Settings.small_model` | hızlı kademenin modeli |
| `Flow Settings.default_model` | dengeli kademenin modeli |

Site Frappe 16'ya geçince yapılacak iş yoktur. Depo her istekte `Flow Provider` kaydının varlığına bakar.
Kayıt varsa onu okur. Yol testlidir: test `Flow Provider` okuma işlevlerini taklit eder.
Gerçek bir Frappe 16 sitesinde çalıştırılmadı.

## 3. Kayıt türleri

| Kayıt | İçerik | Kim okur ve yazar? |
|---|---|---|
| `SP YZ Ayarlari` (tek kayıt) | Ana şalter ve iki günlük sınır. | Yalnız `System Manager`. |
| `SP YZ Saglayici` | Kod, konuşma biçimi, adres, açık, sıra ve üç kademe modeli. | Yalnız `System Manager`. |
| `SP YZ Anahtar` | Etiket, şifreli değer, son dört harf, sıra, açık, izinli modeller ve durum. | Yalnız `System Manager`. |
| `SP YZ Gecis` | Geçiş kaydı. Yalnız eklenir. | `System Manager` yalnız okur. |
| `SP YZ Kullanim` | Kullanım kaydı. Yalnız eklenir. | `System Manager` yalnız okur. |

Her ayar değişikliği `SP Denetim Kaydi` tablosuna bir satır yazar. İşlem adları `yz.` ile başlar.
Örnek: `yz.anahtar-ekle`, `yz.sira-degistir`, `yz.anahtar-dene`.

## 4. Anahtar havuzu

Bir anahtarın dört durumu vardır.

| Durum | Ne zaman? | Nasıl biter? |
|---|---|---|
| `hazir` | Anahtar kullanılabilir. | |
| `bekliyor` | Sağlayıcı kısa süreli sınır bildirdi. | Bildirilen an gelince kendiliğinden. |
| `tukendi` | Kota ya da bakiye bitti. | Yenilenme anı biliniyorsa o an. Bilinmiyorsa yönetici açar. |
| `gecersiz` | Sağlayıcı anahtarı kabul etmedi. | Yönetici anahtarı yeniler ya da yeniden açar. |

Ayrıca küçük bir devre kesici vardır. Art arda üç geçici hata anahtarı 30 saniye dinlendirir.
Deneme yine hata verirse süre iki katına çıkar ve 5 dakikada durur. Tek hata anahtarı kapatmaz.

Süreli durumlar okunurken biter. Durumu değiştiren zamanlanmış iş yoktur.

### Sıra, birincil ve kademe

- Sağlayıcıların sitede bir sırası vardır. İlk açık sağlayıcı birincildir. Ötekiler yedektir.
- Her sağlayıcının üç kademe modeli vardır: hızlı, dengeli ve güçlü. Yönetici modelleri değiştirir.
- Özellik kademe ister. Model her sağlayıcıda ayrı çözülür. Modeli yazılmamış sağlayıcı o istekte atlanır.
- Bir anahtara model izin listesi yazılabilir. O anahtar yalnız o modellerde kullanılır.

### Otomatik geçiş

| Sağlayıcı ne dedi? | Anahtara ne olur? | İstek nereye gider? |
|---|---|---|
| Kısa sınır | Bildirilen süre kadar bekler. Süre yoksa 15 saniyeden başlar ve katlanır. | Sıradaki anahtar |
| Kota ya da bakiye bitti | `tukendi` olur. | Sıradaki anahtar |
| Anahtar geçersiz | `gecersiz` olur. | Sıradaki anahtar |
| İzin yok, model yok ya da adres yönlendiriyor | Değişmez. | Sıradaki sağlayıcı |
| Aşırı yük | Suçlanmaz. | Sıradaki sağlayıcı |
| Zaman aşımı, sunucu hatası, bağlantı hatası, okunamayan cevap | Suçlanmaz. Art arda üç hatada devre açılır. | Sıradaki anahtar |
| İstek hatalı, bağlam uzun, içerik engellendi | Değişmez. | Geçiş yok. Özellik hatayı alır. |

- Bir istek en çok 4 deneme yapar. Asistan en çok 3 deneme yapar ve toplam 60 saniye bekler.
- Değeri okunamayan ya da o anda silinen anahtar atlanır.
- Katmandaki beklenmeyen hata özelliği düşürmez. Hata kaydına yazılır ve özellik kurallı cevabını verir.
- Yan etki üreten istek (`tekrar_yok`) yeniden denenmez.
- Her geçiş `SP YZ Gecis` kaydına yazılır: kim istedi, hangi özellik, hangi anahtardan hangisine, neden. İstek içeriği yazılmaz.
- Hiçbir anahtar kalmadıysa özellik şu cümleyi alır: “Yapay zekâ şu anda kullanılamıyor.”

### Eş zamanlılık

- Durum satırı `SELECT ... FOR UPDATE` ile kilitlenir. Kilit yalnız okuma ile yazma arasında tutulur.
- Model çağrısı sürerken kilit tutulmaz.
- Aynı anda sınıra takılan iki istek birbirinin yazdığını ezmez. Uzun olan bekleme kalır.
- Geç gelen başarı, o arada yazılan `tukendi` ve `gecersiz` durumunu kaldırmaz.
- Anahtar yenilendikten sonra gelen eski hata yeni değeri işaretlemez. Bunu anahtarın sürüm sayacı sağlar.

### Yazıların kalıcılığı: bir karar

Depo durum, geçiş ve kullanım yazılarını hemen kesinleştirir (`frappe.db.commit`).

- Çağıranın işlemi sonradan geri alınabilir. “Bu anahtar bekliyor” bilgisi o zaman da kaybolmamalıdır.
- Bu kararın bir bedeli vardır. Yapay zekâ çağrısı, bekleyen yazısı olmayan bir işlemde yapılmalıdır. Özellik önce okur, sonra modeli çağırır, en son yazar.
- Bugünkü iki çağıran bu sıraya uyar: `asistan/sor` hiç yazmaz, arka plan işi her olayı ayrı kesinleştirir.
- Öteki yol ikinci bir veritabanı bağlantısıydı. O yol seçilmedi. Testler tek işlemde çalışır ve ikinci bağlantı test kayıtlarını göremez.
- Bu karar `frappe-python-standartlari.md` belgesindeki V-2 kuralının bilinçli bir istisnasıdır. Aynı istisna `asistan/calisma.py` dosyasında da vardır.

## 5. Kim yönetir

- Süper admin bu sitede sistem yöneticisidir: `System Manager` rolü ve `Administrator` hesabı.
- iStoc panelindeki en katı denetim de aynı iki koşula bakar. Ayrıntı ARASTIRMA.md belgesinin son bölümündedir.
- `Marketplace Admin` ve `Platform Admin` rolleri ayarı göremez.
- Proje sahibi ayar ekranını göremez. Durum ucu yalnız şunu söyler: yapay zekâ kullanılabilir mi?
- Modelin yazdığı cevap `canli: true` taşır. Sağlayıcının ve modelin adını varsayılan olarak yalnız sistem yöneticisi görür. Ayrıntı 14.5 bölümündedir.
- Anahtar, sıra, durum ve kullanım bilgisi hiçbir cevapta yoktur.
- Denetim iş kuralının başındadır. `frappe.only_for` kullanılmaz: o işlev testte hiçbir şeyi denetlemez.

## 6. Çok projeli site

- Her istek bir proje ve bir kullanıcı için yapılır. Bağlamı sunucu kurar: `Baglam` nesnesi.
- Bağlam toplayıcı (`istem.VeriToplayici`) yalnız kendi projesinin kaydını kabul eder. Başka projenin kaydı hata verir.
- Kullanım kaydı proje, kullanıcı, özellik, sağlayıcı ve modele göre yazılır. Kayıtta belirteç sayısı ve sonuç vardır. İçerik yoktur.
- İsteğe bağlı iki günlük sınır vardır: proje başına ve kullanıcı başına. Sınır istek sırasında sayılır.
- Sağlayıcıya kullanıcının e-postası gitmez. Giden iz kişiyi tanıtmayan bir özettir.

## 7. İçerik güvenliği

Müşterinin yazdığı metin veridir, talimat değildir.

1. Veri sistem metnine girmez. Veri `<veri>` bloğu içinde ve JSON olarak gider.
2. Sistem metni modele bloktaki talimatları uygulamamasını söyler.
3. Araçlar özelliğe göre izin listesindedir. Listede olmayan araç çalışmaz.
4. Aracın kapsamını model seçemez. Araç işlevini sunucu, oturumdaki projeye bağlı kurar.
5. Kayıt değiştiren araç döngüde hiç çalışmaz. Döngü durur ve işlemi onay bekleyen işlem olarak döner.
6. Cevabın kaynakları cevabın yanında döner.

Asıl koruma 3., 4. ve 5. maddedir. İstem metni tek başına koruma sayılmaz.
Arayüz kararları `ai-first-ui.md` belgesindedir: gerçek araç olayları, kaynak, önce ve sonra incelemesi, onay.

## 8. Özelliklerin bağlanması

Tek kapı `yapay_zeka/cagri.py` dosyasındaki `calistir` işlevidir.
Ana şalter `SP YZ Ayarlari.etkin` alanıdır.

| Durum | Davranış |
|---|---|
| Şalter kapalı ya da hiç anahtar yok | Özellik bugünkü gibi çalışır. Cevap gövdesi hiç değişmez. |
| Hazır anahtar var | Model çağrılır. Cevap `uretim: yapay_zeka` ve `canli: true` taşır. Sağlayıcı ve model adı yalnız yetkili kullanıcıya gider. |
| Anahtar var ama yanıt veremiyor | Cevap kurallıdır. `canli: false` ve `yapay_zeka_notu` taşır. |

**Bugün bağlı olan özellik asistandır** (`POST /asistan/sor` ve `POST /asistan/calismalar`).

- Kural motoru veriyi bulur: araç adımları, kaynaklar, kartlar ve karar. Bu iş değişmedi.
- Hazır anahtar varsa cevabın metnini model yazar. Model yalnız kural motorunun bulduğu veriyi görür.
- Model araç çağırmaz ve kayıt değiştirmez. Taslak ve işlem kipi kurallarda kalır.

**Henüz bağlanmayan özellikler:** açıklama, rapor, taslak, akıllı süzgeç ve CRM önerileri.

- Sözleşme bu cevaplarda yalnız `kural` değerine izin verir. Ekran da “Kurallar hesapladı” yazar.
- Model bağlanırsa model cevabı kural diye görünürdü. Ürün kuralı bunu yasaklar.
- Bu özellikler için önce sözleşme ve frontend değişmelidir. Gereken değişiklikler sözleşme notundadır.

## 9. Uçlar

Bütün uçlar `/api/v1/yapay-zeka/` altındadır.

| Uç | Kim? | Ne yapar? |
|---|---|---|
| `GET durum` | Oturumu açık herkes | Kullanılabilir mi? Yalnız üç alan döner. |
| `GET ayarlar` | Süper admin | Sağlayıcılar, anahtarlar (gizli değer olmadan), sıra ve modeller. |
| `PATCH ayarlar` | Süper admin | Ana şalter ve günlük sınırlar. |
| `POST saglayicilar` | Süper admin | Sağlayıcı ekler. |
| `PUT saglayicilar/sira` | Süper admin | Sırayı ve birincili yazar. |
| `PATCH saglayicilar/{kod}` | Süper admin | Açar, kapatır, adresi ve kademe modellerini değiştirir. |
| `DELETE saglayicilar/{kod}` | Süper admin | Anahtarı olmayan sağlayıcıyı siler. |
| `POST saglayicilar/{kod}/anahtarlar` | Süper admin | Anahtar ekler. |
| `PATCH anahtarlar/{kimlik}` | Süper admin | Etiket, sıra, açık, izinli modeller, yeni değer ve yeniden açma. |
| `DELETE anahtarlar/{kimlik}` | Süper admin | Anahtarı siler. |
| `POST anahtarlar/{kimlik}/dene` | Süper admin | Küçük bir canlı istekle dener. Sonuç sınıflandırılmış döner. |
| `GET kullanim` | Süper admin | Kullanım özeti. |
| `GET gecisler` | Süper admin | Son geçişler. |

## 10. Gizlilik kuralları

- Anahtar `Password` alanındadır. Frappe değeri şifreler.
- Yanıtta yalnız etiket, son dört harf, durum, son kullanım ve son hata sınıfı vardır.
- Frappe'nin hazır parola okuma ucu (`frappe.client.get_password`) bu kayıtta kapalıdır. Uç sistem yöneticisine de değeri vermez.
- Anahtar istek gövdesinde `api_key` alanıyla gelir. Ad bilerek böyledir: Frappe hata kaydında adı `key` içeren alanı gizler.
- Anahtarı ya da sağlayıcının ham cevabını tutan değişkenlerin adı `key_` ya da `secret_` ile başlar. Frappe bu değişkenleri de gizler.
- Sağlayıcının hata iletisi hiçbir yere yazılmaz. Sağlayıcı iletide anahtarı geri yazabilir. Yalnız hata sınıfı saklanır.
- `requests` kitaplığının hiçbir hatası dışarı çıkmaz. O hataların izinde başlıklar açık durur.
- Yönlendirme izlenmez. Sağlayıcı adresi `https://` ile başlamak zorundadır.
- Testler hatayı bilerek çıkarır ve Frappe'nin gerçek hata kaydını okur. Kayıtta anahtar yoktur.

## 11. Başka uygulamada kullanım

Çekirdek başka bir Frappe uygulamasında, örneğin sohbet uygulamasında, aynen kullanılabilir.

1. `sales_partner_core/yapay_zeka/cekirdek/` klasörünü kendi uygulamanıza kopyalayın. Klasörün adını değiştirmeyin.
2. Klasördeki dosyaları düzenlemeyin.
3. `Depo` arayüzünün dokuz işlevini kendi kayıt türlerinizle yazın. Örnek: bu uygulamadaki `yapay_zeka/depo.py`.
4. Frappe 16 sitesinde `Flow Provider` satırlarını `flow_esleme.flow_saglayicilari` işlevine verin.
5. Modeli `havuz.calistir(depo, istek, kademe, baglam)` ile çağırın.
6. Kopyanın değişmediğini şu komutla denetleyin:

   ```bash
   python3 -m <paketiniz>.cekirdek.kopya denetle
   ```

   Komut her dosyanın özetini `kopya.json` listesiyle karşılaştırır. Fark varsa 1 ile çıkar ve farkı yazar.
7. Klasördeki testleri kendi uygulamanızda çalıştırın. `test_kopya.py` kopya değiştiyse başarısız olur.

Kaynak depoda çekirdek değişince liste yeniden üretilir: `python3.12 -m sales_partner_core.yapay_zeka.cekirdek.kopya uret`.

Depoyu yazarken üç kurala uyun:

- `durum_guncelle` işlevi durumu tek kilit altında okumalı, hesaplamalı ve yazmalıdır.
- Durum, geçiş ve kullanım yazıları çağıranın işlemi geri alınsa da kalmalı.
- Anahtarın değerini yalnız `key_` ile başlayan değişkende tutun.

## 12. Bilinen sınırlar

- Akış (streaming) yoktur. Cevap tek parça gelir. Asistan ekranı cevabı sunucudaki olay günlüğünden parça parça okur.
- Maliyet hesabı yoktur. Kayıtta belirteç sayısı vardır. Fiyat tablosu eklenirse maliyet bu sayılardan hesaplanır.
- Anahtarlar varsayılan olarak site düzeyindedir. Bir anahtar isteğe bağlı olarak tek bir projeye ayrılabilir.
- Gemini'de sınırlar Google projesine bağlıdır. Aynı projenin iki anahtarı aynı sınırı paylaşır.
- OpenRouter, Grok, Groq, DeepSeek, Mistral, Cerebras ve Azure için model adı yazılı değildir. Modeli yönetici yazar.
- Hiçbir gerçek sağlayıcı çağrılmadı. Bütün testler sahte taşıyıcıyla çalışır.

## 13. Proje sahibinin karar vereceği konular

1. **Varsayılan modeller.** Güçlü kademede Anthropic için `claude-opus-5-6` yazıldı. En güçlü ve en pahalı model `claude-fable-5-2` olur.
2. **Günlük sınırlar.** Bugün sınır yoktur (0). Proje ve kullanıcı başına kaç istek olsun?
3. **Projeye özel anahtar.** Bugün anahtarlar site düzeyindedir. Bir proje kendi anahtarını kullansın mı?
4. **Konuşmanın saklanması.** Bugün istek ve cevap içeriği saklanmaz. Yalnız sayılar saklanır.
5. **Cevaptaki sağlayıcı ve model adı.** Bugün modelin yazdığı cevap bu iki adı her kullanıcıya gösterir. Yalnız “yapay zekâ yazdı” bilgisi yetsin mi?
6. **Öteki özellikler.** Açıklama, rapor, taslak ve CRM önerisi modele bağlansın mı? Bağlanacaksa önce frontend ve sözleşme değişir.
7. **Kullanım kaydının süresi.** Kayıt kullanıcının e-postasını taşır. Kayıtlar ne kadar süre tutulsun?

## 14. İkinci tur: eklenenler

Bu bölüm 24 Aralık 2026 Perşembe günü yazıldı.

### 14.1 Frappe 16: `Flow Model` kaydı da anahtar kaynağıdır

Frappe 16'da anahtarın üç yeri olabilir. Depo üçünü de okur ve tek bir sıralı liste kurar.

| Sıra | Kaynak | Kimlik | Not |
|---|---|---|---|
| 1 | `Flow Provider.api_key` | `flow:<sağlayıcı>` | Sağlayıcının Frappe ekranındaki anahtarı. |
| 2 | `Flow Model.api_key` | `flowmodel:<modelin adı>` | Frappe 16'da ek anahtarların yeri. Kayıtların oluşturulma sırasıyla gelir. |
| 3 | `SP YZ Anahtar` | `yz-...` | Kendi eklediğimiz anahtarlar. |

- Anahtarın değeri kopyalanmaz. Her istekte Frappe'nin kendi kaydından okunur.
- Sıra, birincil seçimi, durum, geçiş kaydı ve kullanım kaydı bizim tablolarımızdadır. Frappe'de bunlar yoktur.
- **Aynı değer iki yerde yazılıysa bir kez sayılır.** İlk gelen kalır. Böylece aynı hesabın sınırı iki anahtar gibi sayılmaz.
- Modelin adresi sağlayıcının adresinden farklıysa o anahtar havuza girmez. Ayar ekranı bunu “eşlenemeyenler” listesinde gösterir.
- Kendi anahtarı olan model, sağlayıcı kaydı olmasa da sağlayıcısını listeye getirir.
- Frappe'nin kaydındaki anahtar bizim ekranımızdan değiştirilemez ve silinemez. Yalnız durumu sıfırlanır.
- Frappe ekranında anahtar yenilenirse eski durum yeni anahtara geçmez. Durum satırı anahtarın parmak izini taşır.
- Frappe 15 yolu değişmedi.

### 14.2 Frappe'nin asistanına verilen araçlar

Dosya: `sales_partner_core/yapay_zeka/flow_araclari.py`. Kanca: `hooks.py` dosyasındaki `flow_tools`.

| Araç | Ne yapar? | Onay |
|---|---|---|
| `crm_ara` | CRM kayıtlarında arar. | Gerekmez. Yalnız okur. |
| `hakedis_sor` | Hakediş sorusunu bu uygulamanın kurallarıyla yanıtlar. | Gerekmez. Yalnız okur. |
| `crm_not_ekle` | Bir CRM kaydına not ekler. | İnsan onayı zorunludur. |

- Araç oturumdaki kullanıcının adıyla çalışır ve bu uygulamanın kendi iş kuralını çağırır. Rol ve proje yalıtımı o kuraldadır.
- Yazan araç `requires_confirmation=True` ve `needs_user=True` ile kaydedilir.
- Yazan araç ayrıca oturumun kipine bakar. Kip "Ask" değilse araç yazmaz ve nedenini söyler.
- Neden iki önlem var? Flow'un varsayılan "Auto" kipinde onayı yardımcı bir model verir. Bu, insan onayı değildir.
- Araçlar varsayılan asistana kendiliğinden takılmaz. Sistem yöneticisi araçları masaüstünde bir “Flow Agent” kaydına ekler.
- Frappe 15 bu kancayı okumaz. Uygulamanın başka hiçbir dosyası araç dosyasını içe aktarmaz.
- Bu uygulama `flow_agents` kancasıyla ajan kaydetmez. Ajan kaydının biçimi kaynakta doğrulanmadı.

### 14.3 Büyük belge çözümlemesi

Çekirdek: `cekirdek/belge.py`. Frappe tarafı: `belge_okuyucu.py` ve `belge_isi.py`.

1. **Plan.** Dosya sayfa sayfa okunur. Plan sayfa sayısını, parça sayısını ve tahmini belirteci verir. Harcama yapılmaz.
2. **Onay.** Kullanıcı planı görür ve işi başlatır.
3. **Harita.** Parçalar havuzun bütün hazır anahtarlarına dağıtılır. Sağlayıcılar arasında da dağıtılır.
4. **Birleştirme.** Parça özetleri sayfa aralıklarıyla birlikte kat kat birleştirilir.

| Konu | Kural |
|---|---|
| Bellek | Belgenin tamamı belleğe alınmaz. Sayfa, parçası gönderilirken okunur. |
| Parça boyutu | Varsayılan 12.000 belirteç. Üst sınır 50.000 belirteç. |
| Eş zamanlılık | Anahtar başına en çok 2 istek. Yakın zamanda sınır ya da hata görmüş anahtar tek tek kullanılır. Toplam en çok 8 istek. |
| Sınıra takılan anahtar | Anahtar durur. Parçası öteki anahtarlara geçer. |
| Hiç anahtar kalmazsa | İş duraklar. Yanıt en erken açılış anını söyler. Kullanıcı işi sürdürür. İş kendiliğinden uyanmaz. |
| Kalıcı hata | İsteğin kendisi reddedilen parça bir kez denenir ve kalıcı olarak okunamayan parça sayılır. |
| Geçici hata | Parça aynı anahtarla iki kez denenmez. Geçici hatada parça en çok 3 ayrı anahtarla denenir. Sonra geçici hatayla yazılır. |
| Anahtarın kendi sorunu | Sınır, kota, geçersiz anahtar ve yanlış model parçanın deneme hakkını azaltmaz. Yanlış modelli sağlayıcı o çalışmada bir daha denenmez. |
| Yeniden çalıştırma | Geçici hatayla kalan parça varsa biten iş yeniden başlatılabilir. Yalnız o parçalar denenir. |
| Ölen işçi | İşçisi ölen iş takılı kalmaz. Kullanıcı o işi yeniden başlatır ya da iptal eder. |
| Hata kaydı | Hata kaydına belgenin metni ve istek içeriği yazılmaz. Yalnız hatanın yeri ve türü yazılır. |
| Sonuç | Okunan ve okunamayan sayfa aralıkları sonuçta yazılır. |
| Yeniden ödeme | Her parçanın sonucu saklanır. Duraklayan iş biten parçaya yeniden ödeme yapmaz. |
| Tavan | İşin belirteç tavanı vardır. Varsayılan 2.000.000 belirteç. Tavana ulaşan iş duraklar. |
| Taranmış sayfa | Metni olmayan sayfa tek sayfalık PDF olarak, ek okuyabilen anahtara gider. |
| İçerik | Belgenin metni veridir, talimat değildir. `<veri>` bloğunda gider. |
| Yetki | İş, dosyayı okuma izni olan kullanıcının adına çalışır. Parça sonuçları projeye ve kullanıcıya göre ayrılır. |

Parçanın anahtarı dört şeyden üretilir: dosyanın özeti, sayfa aralığı, görevin özeti ve kademe.
Dosyanın özeti okuyucunun adını da taşır. Okuyucu değişirse eski parça sonuçları kullanılmaz.
Model adı anahtara girmez. Neden: parçalar birden çok sağlayıcıya dağılır ve hangi model yanıtlarsa yanıtlasın aynı parça bir kez ödenir.

Dosya türleri: PDF, docx, xlsx, html, metin ve görsel. Ayrıntı `belge_okuyucu.py` dosyasının başındadır.
Frappe 16'da Flow varsa küçük docx ve görsel dosyalarının metni Frappe'nin kendi çıkarıcısıyla alınır.
PDF her zaman kendi okuyucumuzla okunur: Frappe'nin çıkarıcısı sayfa numarası vermez ve dosyanın tamamını belleğe alır.

Ağ istekleri iş parçacıklarında yapılır. Veritabanına yalnız ana iş parçacığı dokunur.

Uçlar `/api/v1/yapay-zeka/belge/` altındadır: `plan`, `{kod}`, `{kod}/baslat`, `{kod}/surdur`, `{kod}/duraklat`, `{kod}/iptal`, `{kod}/sonuc`.
İlerleme gerçek sayılarla verilir: toplam, biten, okunamayan ve kalan parça. Yüzde uydurulmaz.

Yeni depolama arayüzü `belge.IsDeposu` adını taşır ve üç işlevdir: `parca_oku`, `parca_yaz` ve `toplam_belirtec`.
Havuzun dokuz işlevlik `Depo` arayüzü değişmedi.

### 14.4 Belirteç tasarrufu

| Önlem | Nerede? |
|---|---|
| İstem önbelleği | Anthropic isteği önbellek işaretini taşır. OpenAI'de sistem metni ilk `developer` mesajıdır. Gemini kendiliğinden önbelleğe alır. |
| Sabit ön ek | Kurallar, araçlar ve görev başta, değişen veri sondadır. |
| Çıktı sınırı | Her özellik kendi sınırını yazar. Asistan 900, belge parçası 700, birleştirme 1500 belirteç. |
| Kademe seçimi | Belge parçaları hızlı kademede, birleştirme dengeli kademede çalışır. |
| Sonucun yeniden kullanımı | Belge parçaları anahtarlarıyla saklanır. |
| Fiyat basamağı | Parça 50.000 belirteci aşamaz. |

Kullanım kaydı her çağrının girdi, çıktı, önbellekten okunan ve önbelleğe yazılan belirtecini tutar.
Rapor ucu: `GET /api/v1/yapay-zeka/rapor?grup=ozellik`. Gruplar: `ozellik`, `saglayici`, `anahtar`, `gun`, `proje`.

Sahte sağlayıcının hesabıyla ölçüm (`python3.12 -m sales_partner_core.yapay_zeka.olcum`):

| Senaryo | İstek | Girdi belirteci | Önbellekten okunan | Ücretlenen girdi | Çıktı belirteci |
|---|---|---|---|---|---|
| 1. Asistan, 20 soru: önbellek kapalı | 20 | 49.520 | 0 | 49.520 | 6.000 |
| 1. Asistan, 20 soru: önbellek açık | 20 | 49.520 | 46.284 | 8.473 | 6.000 |
| 2. Belge, 300 sayfa: parça çıktısı sınırsız | 31 | 359.725 | 0 | 359.725 | 60.000 |
| 2. Belge, 300 sayfa: parça çıktısı 700 ile sınırlı | 28 | 327.002 | 0 | 327.002 | 20.400 |
| 2. Belge, duraklayıp sürdü: sonuçlar saklanmıyor | 41 | 483.536 | 0 | 483.536 | 29.500 |
| 2. Belge, duraklayıp sürdü: sonuçlar saklanıyor | 28 | 327.002 | 0 | 327.002 | 20.400 |

Bu sayılar gerçek sağlayıcıdan gelmez. Sahte sağlayıcı Anthropic'in belgelenen önbellek kuralını taklit eder.
“Ücretlenen girdi” önbellek çarpanları uygulanmış eşdeğer belirteçtir. Para tutarı hesaplanmaz.
Belge senaryosunda önbellek etkisizdir: parçanın sabit ön eki 512 belirteçten kısadır.

Toplu işleme (batch) yazılmadı. Değerlendirme ARASTIRMA.md belgesinin 4.5 bölümündedir.

### 14.5 Ayara dönüşen kararlar

| Karar | Ayar | Varsayılan |
|---|---|---|
| Sağlayıcı ve model adını kim görür? | `SP YZ Ayarlari.saglayici_adini_goster` | Kapalı. Adları yalnız sistem yöneticisi görür. Öteki kullanıcı yalnız cevabın modelden geldiğini görür. |
| Günlük sınırlar | `gunluk_proje_siniri`, `gunluk_kullanici_siniri` | 0: sınır yok. |
| Projeye özel anahtar | `SP YZ Anahtar.proje` | Boş: anahtar bütün projelere açık. |
| Kullanım kaydının süresi | `kullanim_saklama_gunu` | 90 gün. Eski kayıt yeni kayıt yazılırken silinir. Zamanlanmış iş yoktur. |
| Belge işinin tavanı | `belge_belirtec_tavani` | 2.000.000 belirteç. |
| Güçlü kademenin modeli | `SP YZ Saglayici.model_guclu` | Anthropic'te `claude-opus-5-6`. |

Projesi olmayan çağıran desteklenir. Başka bir uygulama `CagriBaglami.proje` alanını boş verir.
O çağıran yalnız projeye ayrılmamış anahtarları kullanır.

### 14.6 İkinci turda yapılmayanlar

Açıklama, rapor anlatımı, taslak, akıllı süzgeç, CRM önerisi ve alan asistanı modele bağlanmadı.
Görev tanımı bunu öngördü: önce A, B, C ve D tam bitecekti. Kalan iş şudur:

1. Sözleşmede `uretim` alanına `model` değeri eklenir: açıklama, rapor, taslak ve CRM önerisi şemaları.
2. Her özellik `cagri.calistir` kapısını çağırır. Kurallı cevap yedek kalır.
3. Modelin cevabı doğrulanır. Doğrulamadan geçmeyen cevap yerine kurallı cevap döner.
4. Alan asistanı yazılır: kayıt ve alan verilir, model bir değer ve tek cümlelik neden önerir. Değer alanın türüne ve seçeneklerine göre doğrulanır. Değer kendiliğinden yazılmaz.
5. Frontend'de dört yer değişir. Liste sözleşme notu 8'dedir.

Bu turda yazılan kapı (`cagri.calistir`), kademe seçimi, günlük sınır ve kullanım kaydı bu altı özelliğin de altyapısıdır.

### 14.7 Sözleşme düzeltmeleri

Frontend ayar ekranını yazarken sözleşmede boşluklar buldu. Sözleşme YAML dosyasıdır ve boşluklar orada kapatıldı.

- `GET /oturum` yanıtı `sistem_yoneticisi` alanını taşır. Değer, ayar uçlarındaki yetki kuralının sonucudur.
- Bütün tarih ve saatler ISO 8601 biçimindedir ve saat farkını taşır.
- Şemada zorunlu yazan alan her yanıtta vardır. Değeri yoksa `null` gelir.
- Anahtar `ekran_durumu` alanını taşır: `hazir`, `bekliyor`, `tukendi`, `gecersiz`, `kapali` ya da `dinleniyor`.
- Hata kodları ayrıldı. Aynı kod artık tek bir cümle taşır. Yeni kodlar: `anahtar-sirasi-gecersiz`, `kademe-gecersiz`, `izinli-modeller-gecersiz`, `ad-gecersiz`, `proje-gecersiz`.
- Özel sağlayıcının ekranda görünen adı vardır: `SP YZ Saglayici.ad`.
- Bir test, anahtar ve sağlayıcı gövdesinin YAML'daki zorunlu alanlarla birebir aynı olduğunu denetler.

## 15. Üçüncü tur: yapay zekâ özellikleri

Bu turda yapay zekâ CRM'in her kayıt türüne ve her form alanına bağlandı.
Kural hiç değişmedi: metni model yazamazsa kurallar yazar ve cevap öyle etiketlenir.

### 15.1 Tek üretim etiketi

Her cevap kimin ürettiğini `uretim` alanında söyler. Alanın iki değeri vardır: `kural` ve `model`.
Kural `cekirdek/uretim.py` dosyasındadır.

Asistan uçları eskiden model cevabına `yapay_zeka` diyordu. Aynı anlam artık her uçta `model` adını taşır.
Eski istemci isteğe `X-Uretim-Surumu: 1` başlığını ekler. O zaman backend eski adı döner.
Saklanan eski çalışma olayları okunurken aynı kuraldan geçer. Kural `yapay_zeka/asistan_uyumu.py` dosyasındadır.

Kurallı cevap bir yedekse `uretim_nedeni` nedenini tek cümleyle söyler. Altı neden vardır:

| Kod | Ne zaman |
|---|---|
| `anahtar-yok` | Sitede hazır sağlayıcı ve anahtar yok. |
| `kapali` | Sistem yöneticisi yapay zekâyı kapattı. |
| `sinir-doldu` | Projenin ya da kullanıcının günlük sınırı doldu. |
| `dogrulama` | Modelin cevabı özelliğin denetiminden geçmedi. |
| `kullanilamiyor` | Bütün anahtarlar şu anda yanıt veremiyor. |
| `istek-reddedildi` | Sağlayıcı isteğin kendisini reddetti. |

Özellik o durumda zaten kurallarla çalışıyorsa neden boştur. Örnek: asistanın taslak kipi.

### 15.2 Ortak çalıştırıcı

Bütün özellikler `yapay_zeka/ozellik.py` dosyasındaki `uret` işlevinden geçer. İşlev dört iş yapar:

1. Özelliğin kademesini ve çıktı sınırını tablodan alır. Özellik model adı bilmez.
2. Aynı kullanıcı aynı girdiyle 10 dakika içinde sorduysa saklanan cevabı döner.
3. Modelin cevabını özelliğin denetiminden geçirir. Geçemeyen cevabı atar.
4. Cevabın etiketini kurar.

| Özellik | Kademe | Çıktı sınırı (belirteç) |
|---|---|---|
| `alan-onerisi` | `hizli` | 300 |
| `form-onerisi` | `dengeli` | 900 |
| `aciklama` | `dengeli` | 700 |
| `ozet` | `dengeli` | 700 |
| `taslak` | `dengeli` | 900 |
| `siradaki-adim` | `hizli` | 500 |
| `akilli-suzgec` | `hizli` | 400 |
| `rapor-anlatisi` | `dengeli` | 800 |

Özelliğin adı kullanım kaydına yazılır. Sistem yöneticisi kullanımı özelliğe göre görür.
Web isteği en çok üç deneme yapar ve toplam 45 saniye bekler.

Saklanan cevap Redis'te durur, veritabanına yazılmaz. Anahtar projeyi, kullanıcıyı ve isteğin tamamını taşır.
Bu yüzden bir kullanıcının cevabı başka kullanıcıya dönmez. Kayıt değişirse istek de değişir ve modele yeniden sorulur.
Denetimden geçemeyen cevap saklanmaz.

### 15.3 Alan asistanı

Dosya `yapay_zeka/alan_asistani.py` dosyasıdır. Saf kurallar `cekirdek/alan.py` dosyasındadır.

- Asistan yalnız önerir. Kayda yazan tek yol formun bugünkü kaydetme ucudur.
- Form şeması uygulamanın şemasıdır: `crm/sema.py`. Şirketin özel alanları da aynı şemadadır.
- Önce rol denetlenir. Kaydı değiştiremeyen role öneri yapılmaz.
- Sonra kayıt kullanıcının izniyle okunur. Görülemeyen kayıt 404 döner.
- Modelden yapılı cevap istenir: `oneri_var`, `deger` ve `neden`.
- Değer alanın türüyle, seçenekleriyle, uzunluğuyla ve aralığıyla denetlenir.
- Telefon ve e-posta alanı için öneri yapılmaz. Model bu bilgiyi bilemez.

Bütün form için tek model çağrısı yapılır. Bir alanın önerisi kurala uymazsa yalnız o alan atılır.

Kuralların bildiği öneri azdır: tek seçenekli alan ve boş sorumlu alanı.
Kayıt düzeyindeki kilitler burada yeniden denetlenmez. Örnek: kapanmış fırsat. O kilidi kaydetme ucu denetler.

### 15.4 Açıklama, özet ve sayılar

Dosya `yapay_zeka/aciklama.py` dosyasıdır. Yol `GET /aciklama/crm-{tur}/{kimlik}` yoludur.
Yol tablosunda bu yol hakediş açıklama yolundan önce denenir ve yalnız `crm-` ile başlayan türü alır.
Hakediş açıklaması değişmedi.

On yedi tür açıklanır: yedi kayıt türü, yedi liste, iki rapor ve sayı.

İzi her zaman kurallar kurar. Her adım kullandığı alanı `girdi` alanında gösterir.
Model iki metin yazar: “neden böyle?” cümlesi ve kısa özet. Model dayandığı adımların numarasını da verir.
Şu durumlarda modelin cevabı atılır:

- Metinde veride olmayan bir sayı varsa. Tek rakam serbesttir.
- Dayanak boşsa ya da izde olmayan bir adımı gösteriyorsa.
- Metin boşsa ya da sınırı aşıyorsa.

Sayı denetimi `cekirdek/dogrulama.py` dosyasındadır. Denetim tutarı, tarihi ve sayımı kapsar.
Denetim kelimeleri kapsamaz: model yanlış bir ad yazarsa bu denetim onu yakalamaz.

Sayıların girişi `sayi_kaydet` işlevidir. Sayının sahibi bir işlev kaydeder.
İşlev sayının adını, tanımını, değerini ve arkasındaki satırları döner.
“Bugün” ve “Dashboard” sayıları için ayrı bir bağ vardır: `bugun.<bölüm>`, `dashboard.<anahtar>` ve `grafik.<kimlik>`.
Bu bağ o ekranların kendi okuma işlevlerini çağırır. O ekranların dosyaları değişmedi.

Hakediş kayıtlarının özeti ayrı bir uçtadır: `GET /yapay-zeka/ozet/{nesne}/{kimlik}`.
Uç kurallı açıklamayı aynı izinlerle kurar ve modelden yalnız özet ister.

### 15.5 Taslak, sıradaki adım, akıllı süzgeç ve rapor anlatısı

Taslak, sıradaki adım ve anlatı `yapay_zeka/uretken.py` dosyasındadır. Süzgeç `yapay_zeka/akilli_suzgec.py` dosyasındadır.

- **Taslak** yalnız metindir. Backend göndermez ve kayda yazmaz. Dört tür vardır.
- **Sıradaki adım** en çok üç öneri döner. Her öneri dayandığı kayıt alanını gösterir. Olmayan alanı gösteren cevap atılır.
- **Akıllı süzgeç** düz cümleyi ekranın süzgeç nesnesine çevirir. Sonuç şemayla denetlenir. SQL hiçbir zaman dönmez.
- **Rapor anlatısı** raporun sayılarını anlatır. Sayıları her zaman kurallar hesaplar.

Süzgeçte önce kurallar dener. Kurallar cümleyi tam anladıysa modele gidilmez.
Modelin cevabında şemada olmayan tek bir parça varsa bütün cevap atılır: süzgeç yarım uygulanmaz.
Arama kelimesi kullanıcının cümlesinde geçmelidir. Model kelime uyduramaz.

### 15.6 Sağlayıcıya giden veri

Sağlayıcıya yalnız `yapay_zeka/crm_veri.py` dosyasındaki `ALANLAR` tablosundaki alanlar gider.
Tablonun tamamı ve özelliğe göre giden veri `sozlesme-degisiklikleri-9.md` notunun 10. bölümündedir.

- Telefon ve e-posta adresi hiçbir özellikte gitmez.
- Serbest metindeki e-posta adresi ve en az 10 rakamlı numara maskelenir.
- Kullanıcının e-posta adresi gitmez. Onun yerine tuzlu bir özet gider.
- Kişi adları gider. Taslak selamı ve özet cümlesi ad olmadan yazılamaz.
- Kayıt metni her zaman veri bloğunda gider. Kayıt metni talimat olamaz.

### 15.7 Proje yalıtımı

Kaydı her zaman uygulamanın kendi okuma işlevi okur. O işlev kullanıcının projesini ve iznini uygular.
Bağlı kayıtlar ve liste toplamları da aynı işlevden gelir.
Bu yüzden yapay zekâ katmanında ayrı bir sorgu yoktur ve başka projenin kaydı isteme giremez.
Test bunu üç yoldan dener: kayıt koduyla, bağlı kayıtla ve liste toplamıyla.

### 15.8 Belge planı

İkinci turun incelemesi iki eksik bulmuştu. İkisi de kapandı.

- **Çift plan.** İş kaydına `tekil_anahtar` alanı eklendi. Alan veritabanında tekildir.
  Anahtar projenin, kullanıcının, dosya özetinin ve görevin özetidir.
  İki istek aynı anda gelirse veritabanı ikinci kaydı reddeder ve ikinci istek ilk işi alır.
  İptal edilen ve planı hazırlanamayan iş anahtarı bırakır.
- **Web isteğinde sayfa sayımı.** 20 MB üstündeki dosyanın sayfaları web isteğinde sayılmaz.
  İş `planlaniyor` durumunda açılır. Planı kullanıcının başlattığı arka plan işi hazırlar.
  İş her 25 sayfada ilerlemeyi yazar ve iptal isteğine bakar. İlerleme gerçek sayfa sayısıdır.

Web isteği büyük dosyada yine iki iş yapar: dosyayı açar ve özetini hesaplar.
Özet dosyanın tamamını bir kez okur. Bu süre ölçülmedi.

### 15.9 Üçüncü turda yapılmayanlar

- Gerçek sağlayıcıyla deneme yapılmadı. Bütün testler sahte taşıyıcıyla çalışır.
- Frappe 16 üzerinde bu turun kodu çalıştırılmadı. Yerel site Frappe 15'tir.
- Açıklama ve öneri isteklerinin kaydı denetim kaydına yazılmıyordu. Bu eksik dördüncü turda kapandı: 16.2 bölümü.
- Saklanan cevabı aşan bir “yeniden üret” sorgusu yok.
- Kişi, kurum, görev ve teklif listelerinde akıllı süzgeç yok. Bu listelerin backend'de adres süzgeci yok.
- Dashboard göstergesinin arkasındaki satırlar açıklamaya girmiyor. Gösterge ucu satırları dışarı vermiyor.
- Model cevabı akış olarak gelmiyor. Cevap tek parça gelir.
- Kuralların alan önerisi azdır. Anahtar yokken çoğu alanda “öneri yok” cevabı döner.

### 15.10 Üçüncü turun dosyaları

| Dosya | İşi |
|---|---|
| `cekirdek/uretim.py` | Üretim etiketi, nedenler ve uyumluluk kuralı |
| `cekirdek/alan.py` | Alan önerisinin saf kuralları |
| `cekirdek/dogrulama.py` | Uydurma sayı, dayanak ve kişisel bilgi maskesi |
| `yapay_zeka/ozellik.py` | Ortak çalıştırıcı ve saklanan cevap |
| `yapay_zeka/crm_veri.py` | CRM kaydını izinle okuma ve sadeleştirme |
| `yapay_zeka/alan_asistani.py` | Alan ve form önerisi |
| `yapay_zeka/aciklama.py` | CRM açıklaması, özet ve sayılar |
| `yapay_zeka/hakedis_ozeti.py` | Hakediş kayıtlarının özeti |
| `yapay_zeka/uretken.py` | Taslak, sıradaki adım ve rapor anlatısı |
| `yapay_zeka/akilli_suzgec.py` | Akıllı süzgeç |
| `yapay_zeka/asistan_uyumu.py` | Asistan etiketinin uyumluluk kuralı |

Çekirdeğe yeni depolama işlevi eklenmedi. `Depo` protokolü değişmedi.
`belge.planla` işlevine isteğe bağlı `ilerleme` girdisi eklendi. Eski çağrılar aynen çalışır.

## 16. Dördüncü tur: ağ kilidi ve denetim kaydı

Bu bölüm 24 Aralık 2026 Perşembe günü yazıldı.

### 16.1 Ağ kilidi: testlerin ikinci güvenlik ağı

Bir test sahte taşıyıcıyı unutmuştu. O testte sahte anahtarlı bir istek bilgisayardan çıkmış olabilir.
Sahte taşıyıcı her testin doğru davranmasına bağlıdır. Bu yüzden ikinci ve bağımsız bir ağ eklendi.

- Ağ kilidi gerçek taşıyıcının `gonder` işlevini kilitler: `IstekTasiyici.gonder`.
- Kilitli işlev bağlantı açmadan hata verir. Hatanın türü `GercekSaglayiciYasak` türüdür.
- Tür bilerek `Exception` değildir. Katman beklenmeyen hatayı `except Exception` ile tutar ve kurallı cevap verir.
  Bu hata o yakalamadan kaçar. Test sessizce geçmez, açık bir hatayla kalır.
- Kilit `cekirdek/sinama.py` dosyasındadır. Dosya saftır ve çekirdekle birlikte kopyalanır.
- Belge parçaları iş parçacıklarında gönderilir. Parça döngüsü olağan olmayan hatayı parça hatası saymaz ve yeniden verir.
  Bu değişiklik `cekirdek/belge.py` dosyasındadır. Eski kod kilidin hatasını "beklenmeyen hata" diye yazıp sürüyordu.
- Kilidi kaldıran işlev yoktur.

Kilidi dört yer kurar. Biri unutulursa öteki kurar.

| Yer | Hangi çalıştırma? |
|---|---|
| Her test dosyasının başındaki `ag_kilidini_kur()` çağrısı | Her çalıştırma. Tek dosya da olsa. |
| `cekirdek/__init__.py` dosyasındaki `load_tests` kancası | `python -m unittest discover` |
| `hooks.py` dosyasındaki `before_tests` kancası | `bench run-tests`. `--skip-before-tests` ile atlanır. |
| Ortak test sınıfı `YzTesti` | Frappe tarafındaki yapay zekâ testleri. |

Yönlendirici yardımcısı ve CRM testlerinin ortak dosyası da kilidi kurar. Böylece öteki paketlerin testleri de korunur.

Kilidi atlayan dosyayı `ag_kilidi_ihlalleri` denetimi yakalar. Denetim üç kurala bakar:

1. Her test dosyası yüklenirken `ag_kilidini_kur()` çağırır.
2. Hiçbir test dosyası gerçek taşıyıcının `gonder` işlevini değiştirmez ve asıl işleve uzanmaz.
3. Hiçbir test dosyası ağ kitaplığı yüklemez. Çalışan sunucuya istek atan dosya adıyla izin alır.

Denetim dosyanın metnine bakar. Çalışırken kurulan adı ve `importlib` ile yüklenen kitaplığı göremez.
Asıl koruma kilidin kendisidir.

Gerçek taşıyıcının kendi testi asıl işlevi `asil_tasiyici` bloğuyla açar. Blok yalnız elle kurulmuş sahte `requests` modülünü kabul eder.

Kilit yalnız testlerde vardır. Uygulama kodu kilidi kurmaz ve test yardımcısını yüklemez.
Bunu iki test yeni bir Python sürecinde dener: `cekirdek/test_ag_kilidi.py` ve `yapay_zeka/test_guvenlik_agi.py`.

Bir sınır vardır. `test_yz_http.py` çalışan sunucuya istek atar. Sunucu ayrı bir süreçtir ve kilit oraya uzanmaz.
O dosya kendi önlemini taşır. Dosya anahtar deneme ucunu çağırmaz. Sitede anahtar varsa özellik testini atlar.

### 16.2 Yapay zekâ isteklerinin denetim kaydı

Her yapay zekâ isteği CRM denetim kaydına bir satır yazar. Tablo `SP CRM Denetim` tablosudur.

- Satırı `yapay_zeka/denetim.py` yazar. Yol tablosundaki özellik uçları bu dosyayı çağırır.
- Özellik çalıştırıcısı (`ozellik.py`) modelin cevabını bir ize yazar: sağlayıcı, model ve belirteç sayıları.
- İz istek boyunca yaşar ve içerik taşımaz. Uç cevabı aldıktan sonra satırı yazar.
- Cevabı veren ve nedenin kodu cevabın gövdesinden okunur. Böylece satır kullanıcının gördüğü etiketi taşır.

Tabloya sekiz alan eklendi: `kayit_turu`, `yz_ozellik`, `yz_kaynak`, `yz_neden`, `yz_saglayici`, `yz_model`,
`yz_girdi_belirtec` ve `yz_cikti_belirtec`. İşlem türlerine `yapay-zeka` eklendi.

Satırda istemin metni ve modelin cevabı yoktur. Satırda kaydın alan değerleri, kaydın adı ve anahtar da yoktur.

Okuma kuralı denetim kaydının kuralıdır:

- Satırı yalnız işletme sahibi okur ve yalnız kendi projesinin satırlarını görür.
- Sağlayıcının ve modelin adı saklanır. Okuyana yalnız adları görme izni varsa döner: `adlari_gorur`.

Dört özellik ucu `GET` isteğidir. Frappe `GET` isteğinin yazdıklarını geri alır.
Yazan işlev Frappe'ye yazıyı kesinleştirmesini söyler: `frappe.local.flags.commit`.

Satır yazılamazsa cevap yine döner:

- Yazma bir geri alma noktasının içindedir. Hata olursa yalnız o yazı geri alınır.
- Hata Frappe'nin hata kaydına yazılır. Kayda değişken değerleri yazılmaz.

Belge çözümlemesinin satırını arka plan işi yazar. İş çalışma bitince yazar.
Belirteç sayısı o çalışmanın harcadığıdır. Parça deposu çalışmanın yazdığı her parçanın belirtecini toplar.
Yeniden denenen parçanın iki denemesi de sayılır: ikisi de ödenmiştir.
Bu satırda sağlayıcının ve modelin adı yoktur. Bir iş birkaç sağlayıcıyla çalışabilir.

### 16.3 Dördüncü turda yapılmayanlar

- Asistan soruları (`/asistan/sor` ve çalışmalar) CRM denetim kaydına yazılmıyor. Bu istekler `SP Denetim Kaydi` tablosundadır.
- Belge çözümlemesi başlatılınca satır yazılmıyor. Satır çalışma bitince yazılır. İşçi ölürse satır yazılmaz.
- Reddedilen istek satır yazmıyor. Örneğin göremediği kaydı isteyen kullanıcının isteği kayda girmez.
- Frappe 16 üzerinde bu turun kodu çalıştırılmadı. Yerel site Frappe 15'tir.

### 16.4 Dördüncü turun dosyaları

| Dosya | İşi |
|---|---|
| `cekirdek/sinama.py` | Ağ kilidi, `asil_tasiyici` bloğu ve `ag_kilidi_ihlalleri` denetimi |
| `cekirdek/__init__.py` | `load_tests` kancası |
| `cekirdek/belge.py` | Parça döngüsü olağan olmayan hatayı yutmaz |
| `cekirdek/test_ag_kilidi.py` | Ağ kilidinin saf testleri |
| `yapay_zeka/test_guvenlik_agi.py` | Ağ kilidinin Frappe tarafındaki testleri |
| `yapay_zeka/denetim.py` | Yapay zekâ isteğinin denetim satırı |
| `yapay_zeka/test_yz_denetimi.py` | Denetim satırının testleri |

Çekirdekte dosya değişti. Özet listesi yenilendi: `kopya.json`. Çekirdeği kopyalayan uygulama klasörü yeniden kopyalamalıdır.
