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
- Modelin yazdığı cevap sağlayıcının ve modelin adını taşır. Görev tanımı bunu istedi: ekran cevabı kimin yazdığını göstermelidir.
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
| Hazır anahtar var | Model çağrılır. Cevap `uretim: yapay_zeka`, `canli: true`, `saglayici` ve `model` taşır. |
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
- Anahtarlar site düzeyindedir. Projeye özel anahtar yoktur.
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
