# 5. Sürdürülebilirlik planı

Bu belge sistemin yıllarca bakım görebilmesi için alınan önlemleri anlatır.

Belge 18 Kasım 2026 Çarşamba günü yazıldı.

## Neden tasarım desenleri yetmez

Modüler monolit, OOP, MVC ve MVVM kodun düzenini iyileştirir. Ancak tek başına yetmez. Düzen zamanla bozulur. Kurallar değişir. Kişiler değişir. Kütüphaneler eskir.

Bu yüzden sürdürülebilirlik üç katmanda kurulur:

1. **Yapı:** Kodun nasıl bölüneceği.
2. **Otomatik koruma:** Yapı bozulunca bunu hemen yakalayan denetimler.
3. **Bilgi:** Kararların ve nedenlerinin yazılı kalması.

## 1. Yapı

### Modüler monolit

Sistem tek uygulama olarak çalışır. İçinde ayrı modüller vardır. Modüller birbirinin iç dosyasını kullanmaz.

Neden mikro servis değil? Ekip küçüktür. Mikro servis sunucu, ağ ve izleme yükü getirir. Modüler monolit bu yükü taşımaz. Gerekirse bir modül ileride ayrı servise taşınabilir.

### Desenlerin yeri

Desenler yalnız somut bir sorunu çözdüğü yerde kullanılır.

| Desen | Yer | Çözdüğü sorun |
|---|---|---|
| Strateji (OOP) | Kural blokları | Her blok farklı hesaplar. Yeni blok eskiyi değiştirmeden eklenir. |
| Eklenti kaydı | `hooks.py` | Başka uygulama çekirdeğe dokunmadan blok ekler. |
| Saf işlev | Hesap motoru | Hesap veritabanı olmadan test edilir. |
| MVC | Frappe kayıtları | Frappe'nin kendi yapısıdır. Ayrıca katman eklenmez. |
| MVVM | Ön yüz | Ekran mantığı görünümden ayrılır. Görünüm modeli ayrı test edilir. |
| Bağlantı noktası ve uyarlayıcı | Oturum, muhasebe, olay kaynakları | Keycloak gibi dış sistem değişince yalnız uyarlayıcı değişir. |

Bağlantı noktası, sistemin dış dünyayla konuştuğu tek kapıdır. Uyarlayıcı, bu kapının belirli bir dış sisteme bağlanan parçasıdır.

### Sözleşme önce

API önce belge olarak yazılır. Belge OpenAPI biçimindedir. Sunucu ve ön yüz bu belgeye göre yazılır. Ön yüzün API istemcisi belgeden otomatik üretilir.

## 2. Otomatik koruma

Bu denetimler her değişiklikte çalışır. Biri başarısız olursa değişiklik birleştirilmez.

| Denetim | Yakaladığı bozulma |
|---|---|
| Modül sınırı denetimi | Bir modülün başka modülün iç dosyasını kullanması |
| Motor bağımsızlık denetimi | Hesap motorunun Frappe'yi içe aktarması |
| API kırılma denetimi | API'de eski istemcileri bozan değişiklik |
| Şema sürüm denetimi | Blok ayar şemasının sürüm almadan değişmesi |
| Altın kayıt testi | Hesap sonucunun sessizce değişmesi |
| Mutasyon testi | Testlerin hatayı gerçekten yakalayıp yakalamadığı |
| Eksik çeviri denetimi | Türkçesi olmayan ekran metni |
| Türkçe metin denetimi | Uzun, devrik ya da belirsiz cümle |
| Kontrast ve odak testi | Okunmayan renk ve yasak odak halkası |
| Paket boyutu bütçesi | Ön yüzün gereksiz büyümesi |

Mutasyon testi, kodu bilerek bozar ve testlerin bunu yakalayıp yakalamadığını ölçer.

## 3. Bilgi

### Karar kayıtları

Her önemli karar bir dosyaya yazılır. Dosya şu soruları cevaplar:

- Karar nedir?
- Neden alındı?
- Hangi seçenekler düşünüldü?
- Kim, hangi tarihte karar verdi?

İş kararları da kaydedilir. Örneğin "Aylık ciro ayın bütün tahsilatıdır. Kullanıcı kararı, 18 Kasım 2026 Çarşamba."

### Sözlük

Türkçe ve İngilizce terimler bir sözlükte eşlenir. Kodda İngilizce, ekranda Türkçe kullanılır.

| Ekranda | Kodda |
|---|---|
| Hakediş | commission |
| Ortak | partner |
| Ortak türü | partner_type |
| Kural seti | rule_set |
| Kural bloğu | rule_block |
| Tanıştırma | introduction |
| Satışı kapatma | closing |
| Ay kapanışı | period_close |

### Sahiplik

Her modülün bir sorumlusu olur. Sorumlu o modüldeki değişiklikleri inceler. Sorumlular depodaki `CODEOWNERS` dosyasına yazılır.

## 4. Değişime hazırlık

### Kural şemalarının sürümü

Her kural bloğunun ayar şemasının sürümü vardır. Şema değişince yeni sürüm açılır. Eski sürümle kaydedilmiş kural setleri çalışmaya devam eder. Gerekirse eski ayarı yeni şemaya çeviren bir geçiş işlevi yazılır.

### Bağımlılık güncellemesi

- Frappe, ERPNext, Ant Design ve diğer kütüphanelerin sürümleri sabitlenir.
- Güncelleme ayda bir, ekip toplantısında elle yapılır.
- Güncellemeden önce bütün testler çalıştırılır.
- Büyük sürüm geçişi ayrı bir iş olarak planlanır.

### Veri taşınabilirliği

- Kural setleri JSON olarak dışa ve içe aktarılır.
- 19ekim kazanç planının JSON çıktısı doğrudan içe aktarılır.
- Hakediş defteri CSV ve JSON olarak dışa aktarılır.

## 5. İşletme

### Açıklanabilirlik destek yükünü azaltır

Her tutarın bir izi vardır. Ortak "Neden bu tutar?" diye sorduğunda cevap ekranda hazırdır. Bu, destek taleplerini azaltır.

### İzleme

Sistem şu ölçüleri tutar:

- olay işleme süresi,
- işlenemeyen olay sayısı,
- gölge hesap farkı,
- ay kapanışının süresi.

### Ay kapanışı elle başlar

Ay kapanışını Murat Bey bir düğmeyle başlatır. Kapanış kendiliğinden çalışmaz. Böylece hiçbir ödeme habersiz hesaplanmaz.

### Geri dönüş

Her yayın bir geri dönüş planıyla yapılır. DevOps mühendisi geri dönüşü canlıya çıkmadan önce bir kez dener.
