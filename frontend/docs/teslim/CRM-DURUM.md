# CRM: devir notu

Bu not 22 Aralık 2026 Salı günü yazıldı.

Bu not CRM işinin devir notudur. İşi devralan kişi buradan devam eder.

CRM, satış takibi demektir. Aday, fırsat, kişi, kurum ve görev kayıtlarını tutar.

## Son durum

Bu bölüm 22 Aralık 2026 Salı günü gece yazıldı. Aşağıdaki bölümlerle çelişirse bu bölüm geçerlidir.

### 25 Aralık 2026 Cuma günü eklenenler

- Aday için beş durum grubu eklendi: Arama, E-posta, İlgi, Demo ya da Kurulum ve Abonelik.
- Aday sayfasında yalnız sırası gelen grubun durumları görünür.
- Liste, filtre, pano, huni ve dışa aktarma aynı grupları kullanır.
- Raporlar sayfası müşterinin ilgisini çeken konuları sayar.
- Tanıtım e-postası seçilen konunun kartıyla başlar.
- Listelerin filtre ekranı sadeleşti. Alanlar simgeyle ve tek kelimeyle görünür.
- Gün kutusu elle yazılan günü de kabul eder. Örneğin "25.11.2026" yazılabilir.

Kurallar `docs/SUNUCU.md` dosyasının "Adayın durum grupları" bölümündedir.

### Biten işler

- Frappe sunucusu ön yüzün kullandığı bütün uçları sunar.
- Hakediş sunucusu Frappe üzerinde çalışır. Açıklama, rapor, akıllı süzgeç ve "Süren işler" uçları da yazıldı.
- Personel yeni adayda satış temsilcisini seçer. Hakediş ortağı fırsatın sahibinden gelir.
- İskonto tutarı sıfırsa teklif belgesinde ve ekranda iskonto sütunu ve satırı görünmez.
- Yalnız okuyan rol yazma düğmelerini görmez.
- Destek talebinde dosya eki ve takvim görünümü vardır.
- İşletme sahibi kullanıcı davet eder. Sunucu plan sınırını uygular.
- Menü okunmamış bildirim sayısını gösterir.
- Hazır yanıtlar Helpdesk'in kendi kaydında durur. Diğer özel kayıt türlerinin gerekçesi sunucu belgesindedir.

### Roller

- tradehub_core beş rol tanımlar: CRM Owner, CRM Operations, CRM Accountant, CRM Network Leader ve CRM Partner.
- Bu adlar sırayla sahip, operasyon, muhasebe, ağ lideri ve ortak rolleridir.
- Yazma kararı veritabanındaki sahibe bakar. Kullanıcı başkasının kaydını kendi adına alamaz.
- Eski "Saha Pazarlama" ve "Saha Ekip Lideri" rollerinin tradehub_core davranışı değişmedi.
- Yönetim paneli beş rolü içeri alır. Kullanıcı girişten sonra CRM adaylarına iner.

### Doğrulama

| Kontrol | Sonuç |
|---|---|
| Sunucu testleri (bench) | 593 test geçti, 1 atlandı |
| Hakedişin Frappe gerektirmeyen testleri | 275 test geçti, 1 atlandı |
| tradehub_core rol testleri ve dört komşu dosya | 97 test geçti |
| Ön yüz gerçek sunucuda, tarayıcıda | 33 adımın 33'ü geçti |
| Modül derlenmiş panelin içinde, gerçek girişle | Aday, fırsat, destek ve teklif ekranları açıldı |
| CRM tarayıcı testleri (Chromium ve WebKit) | 270 testin 270'i geçti |
| Ön yüz birim testleri | 20 hata var. Hepsi bu işten önce de vardı |

### 23 Aralık 2026 Çarşamba günü eklenenler

Proje sahibi kalan eksiklerin kapatılmasını istedi. Keycloak girişi istenmedi ve kapsam dışıdır.

- "Ürünler" ekranı eklendi. Üç Segika paketi özellikleriyle katalogdadır. Paket fiyatları örnek değerdir.
- Teklif web bağlantısıyla da paylaşılır. Müşteri bağlantıyı giriş yapmadan açar.
- Altı listenin hepsi yedi görünümü sunar. Listeler fırsat, aday, kişi, kurum, görev ve destek listesidir.
- Aday, kişi, kurum ve görev listesinde yedi görünümün yanında düz liste de vardır.
- Özel alanlar aday, fırsat, kurum ve kişi formunda çalışır.
- Kişi ve kurum da içe aktarılır. Excel dosyası kabul edilir.
- "Hesap bağlantıları" ekranı eklendi: Gmail, Outlook, Google Takvim ve Microsoft Takvim.
- Gelen ve giden e-posta kaydın geçmişinde görünür. Müşteri yanıt verince satış temsilcisi bildirim alır.
- Yeni hakediş ekranları yönetim paneline `/ortaklik` adresiyle bağlandı. Eski ekranlar `/hakedis-eski` adresindedir.
- Yeni hakediş uygulaması kuruluyken eski hakediş kaydı üretilmez ve eski ekranın yazma işlemleri reddedilir.
- Eski hakediş kayıtlarını taşıyan araç yazıldı. Araç önce deneme kipinde çalışır.
- CRM rolündeki kullanıcı panelin sol şeridinde yalnız CRM ve Destek bölümlerini görür.
- İki proje arasındaki veri yalıtımı testlerle sınandı. Bulunan sızıntılar kapatıldı.

Doğrulama, 23 Aralık 2026 Çarşamba günü:

| Kontrol | Sonuç |
|---|---|
| Sunucu testleri (bench) | 781 test geçti, 1 atlandı |
| Hakedişin Frappe gerektirmeyen testleri | 276 test geçti, 2 atlandı |
| tradehub_core rol ve koruma testleri | 113 test geçti |
| Ön yüzün kullandığı uçlar | Hepsi sunucuda var |
| Ön yüz gerçek sunucuda, tarayıcıda | 43 adımın 43'ü geçti |
| Panel gerçek girişle, tarayıcıda | 57 kontrolün 57'si geçti |
| CRM tarayıcı testleri (Chromium ve WebKit) | 368 testin 368'i geçti |

Bu günün açık noktaları:

- Gerçek Google, Microsoft ve Mailgun hesabıyla hiçbir deneme yapılmadı.
- Posta ve takvimi Frappe'nin kendi zamanlayıcısı çeker. Yerel kurulumda zamanlayıcı çalışmaz.
- Giden e-postanın geçmişe düşmesi için posta kutusunun "gönderilenler" klasörü ayrıca okunmalıdır.
- E-postayla hatırlatma yoktur. Bu iş zamanlanmış görev ister.

### 23 Aralık 2026 Çarşamba günü: yedi görünüm ve proje yalıtımı

Bu bölüm ön yüzü ve örnek sunucuyu anlatır. Örnek sunucu, ön yüzle gelen deneme sunucusudur.

Yeni görünümler:

- Kişi listesine huni, özet tablo ve zaman çizelgesi eklendi.
- Kurum listesine huni eklendi.
- Görev listesine huni eklendi.
- Böylece altı listenin hepsi yedi görünümü sunar.
- Yeni görünümlerin sayılarını, oranlarını ve cümlelerini sunucu verir. Ön yüz yalnız çizer.
- Üç yeni huni tek ortak parçayla çizilir. Parça `src/ozellik/crm/ortak/ListeHunisi.tsx` dosyasındadır.

Sözleşme değişiklikleri:

- Yeni uç `GET /crm/liste-hunisi` ucudur. `liste` sorgusu `kisi`, `kurum` ya da `gorev` değerini alır.
- Her huni adımı sayıyı, ilk adıma oranı ve bir cümleyi taşır.
- `GET /crm/sayim` ucu `liste=kisi` değerini de alır.
- `GET /crm/is-cizelgesi` ucu `liste=kisi` değerini de alır. Hücrenin yeni işareti `gorusme` işaretidir.
- Görev hunisi için sunucu görevin tamamlandığı günü saklar. Bu gün yanıtta dönmez.

Örnek sunucuda proje yalıtımı:

- Kullanıcı yalnız kendi projesinin satırlarını görür ve değiştirir. Proje oturumdan gelir.
- Başka projenin kodu bilinmeyen kod gibi yanıt alır. Yanıt 404 `kayit-yok` yanıtıdır.
- Şu veriler her projede ayrıdır:
  - ürün kataloğu ve kurlar,
  - e-posta ayarları, imzalar ve gönderim kaydı,
  - hazır yanıtlar, çözüm süreleri ve destek talepleri,
  - abonelik, ödeme bildirimleri, kullanıcılar ve kullanıcı sınırı,
  - denetim kaydı ve bildirimler,
  - e-posta ve takvim bağlantıları,
  - özel alan tanımları. Form şeması ve aktarım sütunları bu tanımlardan kurulur.
- Sonradan eklenen ortak türü yalnız ekleyen projede görünür. Öteki projede taslak açılmaz.
- Dört hazır ortak türü iki projede de vardır.
- Teklif başka projenin ürününü kabul etmez. Yanıt bilinmeyen ürünün yanıtıyla aynıdır.
- Davet edilen e-posta sitede tektir. Aynı e-posta öteki projede de davet edilemez.
- Dekont numarası projenin içinde tektir.
- Üç Segika paketi örnek veride Segika projesinin kataloğundadır. Eski beş örnek ürün İstoç projesindedir.
- E-posta şablonunun hazır metinleri sabit dosyadır. Bu metinler iki projede aynıdır.
- Sunucuda kurulan bağlantı türleri iki projede aynıdır. Bu ayar uygulamadan değişmez.
- Aday, fırsat, kişi, kurum, görev, not ve teklif kaydını sahibinin projesi ayırır. Bu kural önceden de vardı.

Bu bölümün doğrulaması, 23 Aralık 2026 Çarşamba günü:

| Kontrol | Sonuç |
|---|---|
| Tür denetimi, lint ve biçim denetimi | Hata yok |
| Altı denetim betiği ve sözleşme denetimi | Hata yok |
| CRM, örnek sunucu ve modül birim testleri | 729 test geçti. 1 eski asistan testi geçmedi. Bu hata bu işten önce de vardı |
| CRM tarayıcı testleri (Chromium ve WebKit) | 378 testin 378'i geçti. Önceki çalıştırmada 1 eski test geçmedi. O test tekrarında 10 kez geçti |
| Uygulama ve modül derlemesi | İkisi de derlendi |

Bu bölümün açık noktaları:

- Yeni görünümler gerçek cihazla denenmedi.
- Yeni görünümlerin ön yüzü bağımsız bir incelemeden geçmedi.

### 23 Aralık 2026 Çarşamba günü: Excel ile dışa aktarma ve özel alan sütunları

Bu bölüm ön yüzü ve örnek sunucuyu anlatır.

Excel dosyası olarak dışa aktarma:

- Kullanıcı listeyi dışa aktarmadan önce dosya türünü seçer.
- İlk ve varsayılan tür "Excel dosyası" seçeneğidir. Öteki tür "CSV dosyası" seçeneğidir.
- `GET /crm/disa-aktar` ucu `bicim` sorgusunu alır. Değerler `csv` ve `xlsx` değerleridir.
- Sorgu verilmezse CSV dosyası döner. Tanınmayan değer 400 `bicim-gecersiz` döner.
- Excel dosyası tek sayfalıdır. Sayfanın adı Adaylar, Fırsatlar, Kişiler ya da Kurumlar olur.
- Excel dosyası CSV dosyasıyla aynı başlıkları ve aynı satırları aynı sırayla taşır.
- CSV dosyasının düz sayı yazdığı değer sayı hücresidir. Öteki değerler metin hücresidir.
- Denetim kaydının cümlesi iki dosya türünde de aynıdır.
- Örnek sunucu Excel dosyasını `write-excel-file` kitaplığıyla yazar. Sürüm 4.1.23, lisans MIT.
- Kitaplık yalnız Excel dosyası istenince indirilir. Ana pakete girmez.

İçe aktarmada özel alan sütunları:

- Sütunun başlığı açık bir özel alanın adıysa sunucu o sütunu o alana okur.
- Kural aday, kişi ve kurum dosyasında aynıdır.
- Başlıkta baştaki ve sondaki boşluk atılır. Büyük küçük harf Türkçe kurala göre yok sayılır.
- Değeri formun kuralı doğrular. Alan türleri metin, sayı, seçim, tarih ve evet ya da hayır türleridir.
- Geçersiz değer satırı hatalı yapar. Cümle sütunun adını söyler. Örnek: "Çalışan sayısı alanını düzeltin."
- Zorunlu özel alanın sütunu yoksa ya da hücresi boşsa satır hatalıdır.
- Kapalı alanın ve başka projenin alanının sütunu atlanır.
- Önizleme, eklenecek satırın altında okunan özel alanları gösterir.
- Dışa aktarılan dosya değiştirilmeden içe aktarılır. Özel alan değerleri aynı kalır.
- Bunun için içe aktarma, dışa aktarmanın koyduğu kesme işaretini geri alır. Örnek: `'+90 555 000 01 02`.
- Ekranda sütun eşleme adımı ve örnek dosya yoktur. Bu yüzden ikisi de eklenmedi.

Bu bölümün doğrulaması, 23 Aralık 2026 Çarşamba günü:

| Kontrol | Sonuç |
|---|---|
| Tür denetimi, lint ve biçim denetimi | Hata yok |
| Altı denetim betiği ve sözleşme denetimi | Hata yok |
| CRM, örnek sunucu ve modül birim testleri | 777 test geçti. 1 eski asistan testi geçmedi. Bu hata bu işten önce de vardı |
| CRM tarayıcı testleri (Chromium ve WebKit) | 382 testin 382'si geçti |
| Uygulama ve modül derlemesi | İkisi de derlendi |
| Gerçek sunucuda sunucu testleri | 937 test geçti. 1 test atlandı |
| Gerçek sunucuda tarayıcıyla deneme | 59 adımın 59'u geçti. Excel indirme, CSV indirme ve hatırlatma bu adımların içindedir |
| Sunucunun Excel dosyası ön yüzün okuma kitaplığıyla | Dört dosya açıldı. Başlıklar ve satır sayıları CSV ile aynıdır |

Gerçek sunucuda düzeltilen iki hata:

- Dışa aktarma denetim kaydına satır yazmıyordu. Frappe okuma isteğinin yazdıklarını geri alır. Kayıt artık kaydedilir.
- Görev hatırlatması kaydedilmiyordu ve okundu işareti tutmuyordu. Hatırlatma artık bir kez oluşur, kodunu korur ve okundu kalır.
- Sunucu bütün okuma uçlarını bu hata için taradı. Başka uçta bu hata bulunmadı.

Bu bölümün açık noktaları:

- İki iş gerçek cihazla denenmedi.
- Excel dosyası Microsoft Excel ile açılıp denenmedi. Testler dosyayı okuma kitaplığıyla açar.
- İki iş bağımsız bir incelemeden geçmedi.

### 23 Aralık 2026 Çarşamba günü: Yardım ekranının iletişim kişileri

Bu bölüm frontend'i ve örnek sunucuyu anlatır.

- Yardım ekranı üç örnek adresi frontend kodunda tutuyordu. Bu adresler panelin canlı modül paketine giriyordu.
- Frontend kodunda artık adres ve kişi adı yoktur.
- Yardım ekranı kişileri backend'den okur. Yeni uç `GET /yardim/kisiler` ucudur.
- Kişiler projeye özeldir. Oturumu açık her rol okur.
- İşletme sahibi adresleri "E-posta ayarları" ekranında girer. Form altı yeni alan aldı.
- Adresi girilmemiş kişide bağlantı yoktur. Ekran backend'in cümlesini gösterir.
- Ekran o kişi için şu cümleyi yazar: "Bu e-posta adresi henüz girilmedi. Adresi işletme sahibi girer."
- Ekranın tek ana düğmesi, adresi girilmiş ilk kişinin düğmesidir.
- Canlı modül paketinde `ornek.test` ve `localhost.test` metni kalmadı. Paket derlendi ve arandı.
- Depoda modül paketi için hazır bir "örnek veri yok" denetimi yoktur. Arama elle yapıldı.

Canlı sitede yanlış olacak iki cümle daha düzeltildi:

- Teklif ekranı "Döviz kuru örnek değerdir." cümlesini artık yalnız örnek veriyle çalışırken yazar.
- Vergi ekranı "Bu oranlar örnek veridir." cümlesini artık yalnız örnek veriyle çalışırken yazar.

Taramada bulunan ve değiştirilmeyen yerler:

- Adres tablosundaki `ornekYol` alanları örnek kayıt kodları taşır. Örnek: `/ag/istoc-cozum-02`.
- Bu alanları yalnız testler kullanır. Ekranda görünmezler, ama canlı pakete girerler.
- Doğrulama cümlelerindeki biçim örnekleri kaldı. Örnek: "Örneğin ad@ornek.com yazın."
- Arama kutusunun ipucu kaldı: "Örneğin Korkmaz".

Bu bölümün doğrulaması, 23 Aralık 2026 Çarşamba günü:

| Kontrol | Sonuç |
|---|---|
| Tür denetimi, lint ve biçim denetimi | Hata yok |
| Altı denetim betiği ve sözleşme denetimi | Hata yok |
| Bütün birim testleri | 1892 test geçti. 34 eski test geçmedi. Aynı 34 test bu işten önce de geçmiyordu |
| Yardım ekranının tarayıcı testleri (Chromium ve WebKit) | 46 testin 46'sı geçti |
| CRM tarayıcı testleri (Chromium ve WebKit) | YARDIM_CRM |
| Uygulama ve modül derlemesi | YARDIM_DERLEME |

Bu bölümün açık noktaları:

- İş gerçek backend ile ve gerçek cihazla denenmedi.
- İş bağımsız bir incelemeden geçmedi.

### 23 Aralık 2026 Çarşamba günü: proje kodu ve projenin adı

Bu bölüm frontend'i ve örnek sunucuyu anlatır.

- Frontend yalnız `istoc` ve `segika` proje kodlarını kabul ediyordu. Başka kodlu bir site giriş yapamıyordu.
- Frontend artık kodu bir listeyle sınırlamaz. Kodu backend verir.
- Kod küçük harf, rakam ve tire taşır. Frontend biçimi doğru her kodu kabul eder.
- Frontend eksik ya da bozuk kodu reddeder.
- Oturum yanıtı yeni ve seçmeli `proje_adi` alanını taşır. Kabuk projenin adını bu alandan yazar.
- Backend adı göndermezse kabuk projenin kodunu yazar. Etiket boş kalmaz.
- Masaüstü kabuğu eskiden adı marka tablosundan alıyordu. Başka kodda ekran çökerdi. Bu da düzeldi.
- Örnek sunucuda üçüncü bir proje vardır. Kodu `canli`, adı "Canlı Deneme" adıdır. Verisi boştur.
- Üçüncü proje `canli.localhost` adresinde açılır.
- Renk paketi alan adından seçilir. Tanınmayan alan adı varsayılan renk paketini alır.

Bu bölümün doğrulaması, 23 Aralık 2026 Çarşamba günü:

| Kontrol | Sonuç |
|---|---|
| Oturum okuyucusunun birim testleri | 25 testin 25'i geçti |
| Örnek sunucunun proje testleri | 59 testin 59'u geçti |
| Üçüncü projenin giriş testleri (Chromium ve WebKit) | 4 testin 4'ü geçti |

Bu bölümün açık noktaları:

- Düzeltme gerçek backend ile denenmedi. Backend `proje_adi` alanını henüz göndermiyor olabilir.
- Panel modülü kabuk çizmez. Bu yüzden modülde projenin adı kullanılmaz.

### 23 Aralık 2026 Çarşamba günü: “Ödemelerim” ekranı tek sütun oldu

Bu bölüm frontend'i ve örnek sunucuyu anlatır.

#### Sorun neydi

- Eski masaüstü ekranında solda “Yapılan ödemeler”, sağda “Bekleyen ödemeler” duruyordu.
- Sağ sütun bekleyen ödemelerin hepsini uzun kartlarla çiziyordu. Sütun aşağı doğru bitmiyordu.
- Yönetim ekibinde 28 bekleyen ödeme vardı. Sayfa 1440 piksel genişlikte 10.057 piksel uzundu.

#### Ekran şimdi nasıl çalışır

1. Ekranın üstünde özet bloğu durur. Bloğun başlığı ekranın sorusudur: “Hangi ödeme yapıldı? Hangisi bekliyor?”
   Ortak sıradaki ödemesinin gününü ve hesabına yatacak tutarı görür.
   Yönetim ekibi bekleyen ödeme sayısını, hakediş toplamını ve sıradaki ödeme gününü görür.
2. Özetin altında iki seçenekli bir seçim durur: “Bekleyen” ve “Yapılan”.
   Her seçenekte o listedeki ödeme sayısı yazar. Örnek: “Bekleyen (28)”.
3. Seçilen liste tek sütunda açılır. Öteki liste çizilmez.
4. Satırlar ödeme gününün altında durur. Gün başlığında o günün ödeme sayısı ve hakediş toplamı yazar.
5. Her satırda dört bilgi vardır: kim, hangi ay, tutar cümlesi ve durum.
   Ortak kendi ekranında ad yerine yalnız ayı görür.
6. Ekran listenin yalnız ilk sayfasını çizer. Altında sayaç cümlesi durur.
   Örnek: “28 ödemenin 12 tanesi görünüyor.”
7. Kullanıcı “Daha fazla gösterin” düğmesine basarsa sonraki sayfa listeye eklenir.
8. KDV ve stopaj dökümü kapalı başlar. Kullanıcı bir satırda “Dökümü görün” düğmesine basarsa o satırın dökümü açılır.
   Aynı anda yalnız bir satırın dökümü açıktır.

#### İlk ekran: 320 x 480 piksel

İlk kabul ekranı 320 x 480 pikseldir. Ölçüm Chromium ve WebKit ile yapıldı. İki tarayıcıda sayılar aynıdır.

| Ölçü | Örnek veri şeridiyle | Şerit yokken |
| --- | --- | --- |
| Örnek veri şeridi (sayfayla kayar) | 110 piksel | Yok |
| Üstte yapışan çubuk | 113 piksel | 113 piksel |
| Altta sabit sekmeler | 64 piksel | 64 piksel |
| Çubukların kapladığı toplam alan | 287 piksel | 177 piksel |
| İçeriğe kalan alan | 193 piksel | 303 piksel |
| Özetin başladığı yer | 295. piksel | 185. piksel |

- Şerit yalnız örnek veride görünür. “Şerit yokken” sütunu şerit gizlenerek ölçüldü. Gerçek backend ile ölçülmedi.
- Sayfanın kenar boşluğu 16 pikseldir. Bloklar arası boşluk telefonda 12 pikseldir.
- En küçük dokunma hedefi 44 x 44 pikseldir. En küçük yazı 14 pikseldir. Yatay kaydırma yoktur.
- Ortak ilk ekranda ekranın adını, soruyu ve cevabın ilk satırının başını görür. Alt sekmeler satırın altını örter.
  Şerit yokken cevabın ilk üç satırını görür.
- Sahip ilk ekranda ekranın adını, soruyu ve “Projede 28” satırının başını görür. Alt sekmeler satırın son 8 pikselini örter.
  Şerit yokken bekleyen ödeme sayısını ve toplamı görür.
- “Bekleyen” ve “Yapılan” seçimi ilk ekrana sığmaz. Sahipte seçim 609. pikselde, ortakta 942. pikselde başlar.

Bu ekran için yapılan sıkıştırma şudur:

1. Ekranın sorusu ayrı paragraf olarak yazılmaz. Soru özet bloğunun başlığıdır. Başlık 320 pikselde iki satırdır.
   Özet yüklenirken ya da hata verince soru ekranın adının altında yazar.
2. Asistanın kapsam çubuğu sayfanın sonuna taşındı.
3. Telefonda bloklar arası boşluk 32 pikselden 12 piksele indi. Geniş ekranda boşluk değişmedi.
4. Liste yüzeyinin yan dolgusu 320 pikselde 16 pikselden 12 piksele indi.
   Böylece durum etiketi ve “Dökümü görün” düğmesi tek sıraya sığar.

| Ölçü, 320 x 480 piksel | Önce | Sonra |
| --- | --- | --- |
| Özetin başladığı yer | 458. piksel | 295. piksel |
| Sahipte seçimin başladığı yer | 736. piksel | 609. piksel |
| Sahipte bir satırın yüksekliği | 211 piksel | 150 piksel |
| Ortakta bir satırın yüksekliği | 170 piksel | 133 piksel |
| Sahipte sayfa yüksekliği | 5.126 piksel | 4.526 piksel |

Klavye odağı sabit çubukların altında kalmaz.
Listedeki düğmeler ve bağlantılar kaydırma payı taşır. Üst pay 132, alt pay 80 pikseldir.
Test 12 satırın bütün düğmelerini ileri ve geri gezer.

#### Yapay zekâ yüzeyi

| Ekrandaki yer | Kayıt | Açık eylemler | Kapalı eylem |
| --- | --- | --- | --- |
| Ödeme satırı | Ödemenin kendisi | “Açıklayın”, “Asistana sorun”, “Rapor oluşturun” | Yok |
| Ortağın özeti | Sıradaki ödeme | “Açıklayın”, “Asistana sorun”, “Rapor oluşturun” | Yok |
| Yönetim ekibinin özeti | Sıradaki ödemenin ayının talepleri | “Asistana sorun”, “Rapor oluşturun” | “Açıklayın” |
| Yıl özeti kartı | Yılın yapılan ödemeleri | “Asistana sorun”, “Rapor oluşturun” | “Açıklayın” |

- Kapalı eylem çubukta kapalı görünür ve nedeni yazar: “Bu özetin adım adım açıklaması yok. Raporu açabilirsiniz.”
- Bekleyen ödeme yoksa özetin kaydı da yoktur. O zaman özet yapay zekâ düğmesi çizmez.
- Satırın içindeki tutar, durum etiketi ve döküm düğmesi aynı kaydı taşır ama eylem sunmaz.
- Liste seçimi, günün toplamı ve fatura uyarısı kayıt taşımaz. Bu parçalar yalnız kaynağı ve zamanı taşır.
- Listenin altında kaynak etiketi durur. Örnek veride etiket “Örnek veri” yazar. Gerçek veride “Kurallar hesapladı” yazar.
- Etiket verinin zamanını da yazar. Örnek: “Veri zamanı: 23 Aralık 2026 Çarşamba 20.21”.
- Ekran hiçbir sayıyı yapay zekâya mal etmez.

#### Hangi rol ne görür

| Rol | Ekran | Ne görür |
| --- | --- | --- |
| Ortak | “Ödemelerim” | Kendi ödemelerini görür. Faturası bekleniyorsa uyarı görür. |
| Ağ lideri | “Ödemelerim” | Kendi ödemelerini görür. |
| Sahip | “Ödemelerim” | Projedeki bütün ortakların ödemelerini görür. |
| Muhasebe | “Ödemelerim” | Projedeki bütün ortakların ödemelerini görür. |
| Operasyon | “Ödemelerim” | Projedeki bütün ortakların ödemelerini görür. |

- Yönetim ekibi ödemeleri yine “Ödeme talepleri” ekranında onaylar. O ekran değişmedi.
- “Ödeme talepleri” ekranı zaten sınırlı uzunluktadır. Tablo ve tek ayrıntı paneli kullanır.

#### Seçim adreste durur

- “Yapılan” seçilince adres `/odemeler?liste=yapilan` olur.
- Kullanıcı sayfayı yenilerse aynı liste açılır. Bağlantıyı alan kişi de aynı listeyi görür.

#### Sayılar nereden gelir

- Sıralamayı, sayfalamayı, sayıları, toplamları ve sayaç cümlesini backend verir.
- Frontend sayı ve toplam hesaplamaz. Frontend yalnız gelen değerleri gösterir.
- Sözleşme `GET /odemeler` ucuna `durum` ve `sayfa` sorgularını ekledi.
- Yeni alanlar isteğe bağlıdır. Backend bu alanları vermezse ekran yine açılır.
  O zaman ekran sayıları ve sayaç cümlesini yazmaz. Listenin bütün satırları tek seferde çizilir.

#### Tek görünüm

- Telefon ve masaüstü artık aynı görünümü kullanır. Ayrı telefon ve masaüstü dosyaları kaldırıldı.
- Yerleşim listenin kendi genişliğine göre değişir. Bu yüzden ekran panelin içinde de aynı çalışır.
- Dar alanda bir satır alt alta üç sıradır. Geniş alanda satır tek sıradır ve sütunlar hizalıdır.
- Ekran yeni bir geçiş ya da hareket eklemedi. Ekran yalnız katalog parçalarını ve ortak renk değerlerini kullanır.

#### Ölçüm

Ölçüm örnek veriyle, sahip rolüyle ve Chromium ile yapıldı. Gerçek cihazda ölçüm yapılmadı.

| Genişlik | Ölçü | Önce | Sonra |
| --- | --- | --- | --- |
| 1440 piksel | Sayfa yüksekliği | 10.057 piksel | 2.655 piksel |
| 1440 piksel | Sayfadaki öğe sayısı | 1.979 | 976 |
| 390 piksel | Sayfa yüksekliği | 13.621 piksel | 4.357 piksel |
| 390 piksel | Sayfadaki öğe sayısı | 1.750 | 733 |

#### Eksik kalanlar

- Backend yeni alanları henüz vermiyor. Örnek sunucu veriyor.
- Ekran gerçek telefonda ve gerçek backend ile denenmedi.
- Metinler gerçek okurla denenmedi.

### 23 Aralık 2026 Çarşamba günü: CRM listeleri sayfa sayfa açılır

Bu bölüm frontend'i ve örnek sunucuyu anlatır.

#### Sorun neydi

- Gerçek bir kurulumda 5.100 aday vardı. Aday listesi bütün adayları tek seferde çiziyordu.
- Sayfa 1440 piksel genişlikte yaklaşık 446.000 piksel uzundu. Telefonda yaklaşık 874.000 piksel uzundu.
- Sayfada 83.000 öğe vardı. Liste geç açılıyordu ve telefonda kaydırma takılıyordu.
- Kişiler, kurumlar, görevler ve fırsatlar da aynı sorunu yaşıyordu.
- Tablo ve pano görünümleri de bütün kayıtları çiziyordu.

#### Ekran şimdi nasıl çalışır

1. Liste önce ilk sayfasını çizer.
2. Listenin altında sayaç cümlesi durur. Örnek: “5.012 adayın 24 tanesi görünüyor.”
3. Kullanıcı “Daha fazla gösterin” düğmesine basarsa bir sayfa daha açılır.
4. Düğmeden sonra klavye odağı yeni gelen ilk satıra geçer. Düğme yerinde kalır.
5. Son sayfa açılınca düğme kalkar. Cümle “5.012 adayın hepsi görünüyor.” olur.
6. Liste tek sayfaya sığıyorsa cümle ve düğme hiç çizilmez. Küçük listeler eskisi gibi görünür.
7. Ekran okuyucu sayaç cümlesini kendiliğinden okur.

#### Bir sayfada kaç satır var

| Görünüm | Bir sayfadaki satır |
| --- | --- |
| Kart listesi | 24 kart |
| Tablo | 50 satır |
| “Liste ve ayrıntı” görünümünün liste tarafı | 30 satır |
| Pano | Her sütunda 10 kart |
| Pano sütunları | 12 sütun |
| Haftalık çizelge | 30 satır |
| “Görevlerim” listesindeki her grup | 24 görev |
| Mükerrer kayıt grupları | 24 grup |
| Bildirimler | Her bölümde 24 bildirim |

- Panoda her sütun kendi düğmesiyle açılır. Bir sütunu açmak öteki sütunları değiştirmez.
- Kişi panosunda her kurum bir sütundur. Bu yüzden pano önce ilk 12 sütunu çizer.

#### 320 x 480 piksel ekranda kabul

İlk kabul ekranı 320 piksel genişlikte ve 480 piksel yükseklikte ekrandır.
Bu ekranda üst çubuk 113 piksel, alt gezinme 64 piksel yer tutar. İçeriğe 303 piksel kalır.

| Ölçü | Sonuç |
| --- | --- |
| “Daha fazla gösterin” düğmesi | 188,5 piksel genişlikte, 44 piksel yükseklikte |
| Düğmenin yazısı | 16 piksel |
| Sayaç cümlesinin yazısı | 16 piksel, satır yüksekliği 24 piksel |
| Ekrandaki en küçük yazı | 14 piksel |
| Sayfanın kenar boşluğu | 16 piksel |
| Liste ile sayaç cümlesi arası | 16 piksel |
| Sayaç cümlesi ile düğme arası | 8 piksel |
| Yatay sayfa taşması | 0 piksel |

- Klavye odağı düğmeye gelince düğme iki çubuğun arasında durur. Çubuklar düğmeyi örtmez.
- Düğmeden sonra odak yeni gelen ilk satıra geçer. Ekran o satırı iki çubuğun arasına getirir.
  Örnek: aday tablosunda yeni satır 157 ile 408 piksel arasında durur. Alt gezinme 416 pikselde başlar.
- Satır boş alandan uzunsa satırın başı üst çubuğun hemen altına gelir.
  Örnek: fırsat tablosunun satırı 396 piksel uzundur. Satırın başı 120 pikselde durur.
- Ölçüm Chromium ve WebKit ile yapıldı. İki tarayıcı aynı sonucu verdi.
- Koyu tema bu dalda yoktur. Yeni parçalar yalnız renk tokenlarını kullanır.
  Koyu tema birleşince bu parçalar yeniden ölçülmelidir.

#### Arama ve süzgeç

- Arama ve süzgeç bütün kayıtlarda çalışır. Liste aramadan sonra kesilir.
  Örnek: ilk sayfada olmayan bir aday aranınca bulunur.
- Arama, süzgeç, hafta ya da görünüm değişirse liste ilk sayfaya döner.
- “Liste ve ayrıntı” görünümünde seçili kayıt adreste durur.
  Seçili kayıt ilk sayfada değilse liste o kaydın sayfasına kadar açılır. Kayıt seçili görünür.
- Dışa aktarma değişmedi. Dışa aktarma backend'de yapılır ve bütün kayıtları verir.

#### Hangi ekranlar değişti

| Ekran | Değişen görünümler |
| --- | --- |
| Adaylar | Liste, tablo, pano, “Liste ve ayrıntı” |
| Fırsatlar | Pano, tablo, “Liste ve ayrıntı”, zaman çizelgesi |
| Kişiler | Liste, tablo, pano, “Liste ve ayrıntı”, zaman çizelgesi |
| Kurumlar | Liste, tablo, pano, “Liste ve ayrıntı”, zaman çizelgesi |
| Görevler | Liste, tablo, pano, “Liste ve ayrıntı”, zaman çizelgesi |
| Destek talepleri | Tablo, pano, “Liste ve ayrıntı”, zaman çizelgesi |
| Mükerrer kayıtlar | Grup listesi |
| Bildirimler | Okunmamış ve okunmuş listeleri |

Şu görünümler değişmedi:

- Takvim bir ayı gösterir. Uzunluğu sınırlıdır.
- Özet tablo ve huni sayı gösterir. Kayıt satırı çizmez.
- Denetim kaydı zaten backend'den sayfa sayfa gelir.
- Arama sayfası zaten ilk kayıtları gösterir ve kalanını cümleyle söyler.
- Bir fırsatın teklifleri, bir kaydın notları ve geçmişi tek kayda bağlıdır. Bu listeler şimdi değişmedi.
  Çok eski bir kayıtta geçmiş listesi uzayabilir. Bu iş ayrı ele alınmalıdır.

#### Ölçüm

Ölçüm örnek sunucuda yapıldı. Örnek sunucuya 5.000 aday üretildi.
Yönetim ekibi 5.012 aday, 2.111 kişi, 1.559 kurum, 889 görev ve 860 fırsat gördü.
Tarayıcı Chromium'du. Uygulama geliştirme sunucusunda çalıştı.

1440 piksel genişlikte sonuçlar şöyledir:

| Ekran | Öğe sayısı önce | Öğe sayısı sonra | Sayfa yüksekliği önce | Sayfa yüksekliği sonra | Yerleşme önce | Yerleşme sonra |
| --- | --- | --- | --- | --- | --- | --- |
| Adaylar, liste | 81.763 | 1.199 | 293.871 px | 4.169 px | 3,1 sn | 1,3 sn |
| Adaylar, tablo | 57.461 | 1.228 | 404.045 px | 6.223 px | 3,8 sn | 1,6 sn |
| Adaylar, pano | 81.795 | 1.383 | 301.878 px | 4.406 px | 5,1 sn | 1,6 sn |
| Kişiler, liste | 19.597 | 819 | 107.613 px | 2.853 px | 2,0 sn | 1,2 sn |
| Kurumlar, liste | 21.152 | 943 | 96.649 px | 3.173 px | 2,3 sn | 1,3 sn |
| Görevler, liste | 11.314 | 1.680 | 93.018 px | 10.834 px | 2,1 sn | 1,3 sn |
| Fırsatlar, pano | 12.429 | 1.681 | 57.665 px | 5.101 px | 2,2 sn | 1,6 sn |
| Fırsatlar, tablo | 12.491 | 1.315 | 71.678 px | 5.912 px | 2,3 sn | 1,6 sn |

390 piksel genişlikte sonuçlar şöyledir:

| Ekran | Öğe sayısı önce | Öğe sayısı sonra | Sayfa yüksekliği önce | Sayfa yüksekliği sonra | Uzun görev önce | Uzun görev sonra |
| --- | --- | --- | --- | --- | --- | --- |
| Adaylar, liste | 81.498 | 934 | 877.629 px | 8.771 px | 5,3 sn | 0 sn |
| Adaylar, tablo | 122.330 | 1.591 | 1.318.269 px | 15.836 px | 6,0 sn | 0 sn |
| Adaylar, pano | 81.529 | 1.117 | 878.150 px | 10.951 px | 5,6 sn | 0 sn |
| Kişiler, liste | 19.332 | 554 | 312.876 px | 5.886 px | 0,1 sn | 0 sn |
| Kurumlar, liste | 20.887 | 678 | 275.104 px | 6.622 px | 0,3 sn | 0 sn |
| Görevler, liste | 11.047 | 1.415 | 105.320 px | 12.429 px | 0,1 sn | 0 sn |
| Fırsatlar, pano | 12.165 | 1.417 | 157.488 px | 15.596 px | 0,1 sn | 0 sn |
| Fırsatlar, tablo | 26.824 | 1.878 | 333.729 px | 21.566 px | 0,1 sn | 0 sn |

Tablodaki sütunların anlamı şöyledir:

- “Öğe sayısı” sayfadaki HTML öğelerinin sayısıdır.
- “Yerleşme” sayfanın açılmasından son çizime kadar geçen süredir.
- “Uzun görev” kaydırma sırasında tarayıcıyı 50 milisaniyeden uzun tutan işlerin toplam süresidir.
  Bu ölçümde işlemci 4 kat yavaşlatıldı. Sayfa 30 adımda aşağı kaydırıldı.

Ölçüm betiği depoda değildir. Ölçüm tek bilgisayarda, tek seferde yapıldı. Sayılar yaklaşık değerdir.

#### Backend'de ne değişti, ne değişmedi

- Ekranlar bugün eski isteği gönderir ve bütün kayıtları tek yanıtta alır.
  Örnek sunucuda 5.012 adayın yanıtı yaklaşık 2,1 MB tutar.
- Frontend yalnız çizdiği satır sayısını sınırlar. Yanıtın boyutu bu işle küçülmedi.
- Sözleşmeye altı liste için sayfalı istek eklendi: `sayfa`, `sayfa_boyutu` ve `ara`.
  50 adaylık ilk sayfanın yanıtı örnek sunucuda yaklaşık 22 KB tutar.
- Örnek sunucu sayfalı isteği uygular. Gerçek backend bu isteği henüz yazmadı.
- Backend isteği yazınca ekranlar sayfalı isteğe geçmelidir. Bu geçiş ayrı bir iştir.
- Pano görünümünün kullandığı `GET /crm/gruplar` ucu sayfalanmadı. Bu yanıt kayıt sayısıyla büyür.

#### Büyük örnek veri

- Büyük örnek veri yalnız test isteyince üretilir. Uygulamanın örnek verisi değişmedi.
- Birim testi `buyukVeriEkle` işlevini çağırır.
- Tarayıcı testi sayfa açılmadan önce `sp-ornek-buyuk-veri` anahtarına aday sayısını yazar.
- Anahtar yoksa hiçbir kayıt üretilmez.

#### Değişen metin

- Destek talepleri ekranındaki “7 talep görünüyor.” cümlesi “7 talep bulundu.” oldu.
  Neden: ekran artık bulunan taleplerin yalnız ilk sayfasını çizer. Eski cümle büyük listede yanlış olurdu.

#### Kontroller

| Kontrol | Sonuç |
| --- | --- |
| Örnek sunucu testleri, `crmSayfalama.test.ts` | 77 test geçti |
| Görünüm modeli testleri, `useSayfalama.test.tsx` | 23 test geçti |
| Tarayıcı testleri, `crm-sayfalama.spec.ts`, Chromium ve WebKit | 40 test geçti |

- Tarayıcı testleri 320 x 480 piksel, 320 x 640 piksel ve masaüstü ekranında çalıştı.
- Gerçek telefonda deneme yapılmadı.
- Gerçek backend ile deneme yapılmadı.

#### İki işin ortak doğrulaması

| Kontrol | Sonuç |
|---|---|
| Bütün birim testleri | 2.130 test geçti. 34 eski test geçmedi. Aynı 34 test bu işlerden önce de geçmiyordu |
| Tarayıcı testleri (Chromium ve WebKit) | 638 testin 606'sı geçti. Geçmeyen 30 test “Ödeme talepleri” ekranının eski testleridir. Bu ekran bu işlerde değişmedi. Öteki 2 test tekrarında 3 kez geçti |
| Tür denetimi, lint, biçim denetimi, altı denetim betiği, sözleşme denetimi | Hatasız |
| Uygulama ve modül derlemesi | İkisi de derlendi. Modül paketinde örnek veri metni yok |

### 23 Aralık 2026 Çarşamba günü: sunucuda proje yalıtımı

Bu bölüm gerçek sunucuyu anlatır. Sunucu `sales_partner_core` uygulamasıdır.

Ayarlar artık her projede ayrıdır:

- Ürün kataloğu, kurlar, e-posta ayarları, hazır yanıtlar ve çözüm süreleri her projede ayrıdır.
- Abonelik ve ödeme bildirimleri her projede ayrıdır.
- Eski ortak ayarları bir yama varsayılan projeye taşır. Yama hedef kayıt varsa durur ve hiçbir şeyi silmez.
- Yeni görünümlerin uçları sunucuda da vardır.

Frappe'nin kendi adresleri:

- Bizim uçlarımız veriyi önceden de projeye göre ayırıyordu.
- Frappe'nin kendi adresleri ayırmıyordu. İkinci projenin sahibi birinci projenin 12 adayını okuyabiliyordu.
- Şimdi iki katman vardır.
- Birinci katman izin kancalarıdır. Kancalar listeyi ve tek kaydı kullanıcının projesine daraltır.
- İkinci katman izin listesidir. Liste yalnız birden çok projesi olan sitede çalışır.
- Bu sitede proje kullanıcısı yalnız izin verilen adresleri açar.
- İzin verilen adresler bu uygulamanın uçları, giriş ve çıkış uçları ve panelin gerekli uçlarıdır.
- Frappe'nin veri adresleri, yönetim ekranı, Frappe CRM ekranı ve Helpdesk ekranı bu kullanıcıya kapalıdır. Yanıt 403 yanıtıdır.
- Sayfa adresleri de izin listesine bağlıdır. Liste dışındaki sayfa 403 alır.
- Kural kararını veremezse isteği reddeder.
- İki bağımsız inceleme yapıldı. Bulunan açıklar ölçüldü ve kapatıldı.
- Tek projeli sitede hiçbir adres kapanmaz.
- Sistem yöneticisi bu kuralın dışındadır.

Bu kuralın panele etkisi:

- Çok projeli sitede panelin eski CRM ve eski hakediş ekranları proje kullanıcısına veri vermez.
- Bu kullanıcı aynı işleri yeni modülün ekranlarından yapar.
- Tek projeli sitede eski ekranlar eskisi gibi çalışır.

Bu bölümün doğrulaması, 23 Aralık 2026 Çarşamba günü:

| Kontrol | Sonuç |
|---|---|
| Sunucu testleri | 895 test geçti. 1 test atlandı. Sonraki işlerle sayı 937 oldu |
| Hakediş testleri | 277 test geçti. 2 test atlandı |
| Gerçek adres üzerinden yalıtım testleri | 12 testin 12'si geçti |
| `tradehub_core` rol testleri | 83 testin 83'ü geçti |
| Sözleşme karşılaştırması | 161 ucun 158'i sunucuda var. Kalan 3 uç kapsam dışıdır |
| Açık ölçümü, iki projenin üç kullanıcısıyla | 23 isteğin 23'ü 403 aldı. Kullanıcının kendi uçları 200 aldı |
| Sayfa adresi ölçümü, ikinci projenin sahibiyle | Liste dışındaki 11 sayfa 403 aldı. Var olan ve olmayan kayıt aynı yanıtı aldı |
| Ön yüz gerçek sunucuda, tarayıcıyla | 57 adımın 57'si geçti. Yeni görünümler ve ikinci projenin ekranları bu adımların içindedir |
| Panel gerçek sunucuda, tarayıcıyla | 57 adımın 57'si geçti |

Bu bölümün açık noktaları:

- Sistem yöneticisi olan proje kullanıcısı izin listesinin dışındadır. Bu bir karardır.
- Profili olmayan destek personeli bütün projelerin taleplerini görür. Bir projenin kendi destek çalışanının profili olmalıdır.
- `tradehub_core` uygulamasının 14 modülü proje kullanıcısına kapatıldı. 64 modül okundu ve açık bırakıldı. Bu dosyalar baştan sona okunmadı, izin satırları okundu.
- Gerçek bir OAuth belirteciyle deneme yapılmadı. API anahtarıyla deneme yapıldı.
- Site sonradan çok projeli olursa paylaşım yaması elle yeniden çalıştırılır. Komut sunucu belgesindedir.
- Gerçek Mailgun, Google ve Microsoft hesabıyla deneme yapılmadı.

### 25 Aralık 2026 Cuma günü: listelerde sıralama, filtre ve sütun seçimi

Altı liste aynı araçları kullanır. Bu listeler adaylar, fırsatlar, kişiler, kurumlar, görevler ve destek talepleridir.

- Kullanıcı sütun başlığına basar. İlk basış sıralar. İkinci basış sırayı çevirir. Üçüncü basış sıralamayı kaldırır. “Sırala” penceresi en çok üç sütunu birlikte sıralar.
- Başlıktaki huni simgesi küçük bir pencere açar. Pencere yalnız o sütunun verisini gösterir ve filtreler.
- “Sütunlar” penceresi sütun ekler, çıkarır ve sütunun yerini değiştirir. Seçim kişinin tarayıcısında kalır.
- “Filtre” düğmesi bir pencere açar. Pencerede “Alanlar” ve “Koşullar” bölümleri vardır.
- “Alanlar” bölümünde kullanıcı bir alana basar. Ekran o alandaki gerçek seçenekleri ve kayıt sayılarını gösterir. Kullanıcı istediği satıra basar.
- Ana düğme sonucu önceden söyler. Örneğin düğmede “4 kaydı gösterin” yazar.
- “Koşullar” bölümü ayrıntılı filtre içindir. Her koşul bir cümledir. Kullanıcı “ve” sözüne basınca söz “ya da” olur. Kullanıcı koşul grubu da kurar.
- Filtre etkinken listenin üstünde tek satırlık bir çubuk görünür. Çubuk kayıt sayısını ve koşulları yazar. Kullanıcı her koşulu tek basışla kaldırır.

Liste araçlarının simgeleri Phosphor simgeleridir. Simgeler `src/tasarim/simge.ts` dosyasından gelir.

Filtre ve sıralama adreste durur. Adresi alan kişi aynı filtreyi açar. Bu kişi yalnız kendi görebildiği kayıtları görür.

Geniş ekranda listeler tabloyla açılır. Telefonda kart listesi açılır. Dışa aktarılan dosya ekrandaki filtreyi, sıralamayı ve aramayı kullanır.

Huni, özet tablo, takvim ve zaman çizelgesi bütün kayıtları gösterir. Bu görünümlerde filtre uygulanmaz ve ekran bunu yazar.

Eksik değer kalırsa filtre uygulanmaz. Ekran ilk eksik kutuya gider ve ne yazılacağını söyler.

Sayı kutuları Türkçe yazımı okur. Kullanıcı “50.000” yazınca değer elli bin olur. Bu düzeltme bütün formlarda geçerlidir.

Kod `src/ozellik/crm/ortak/liste/` klasöründedir. Backend kuralları `docs/SUNUCU.md` dosyasındadır.

### Gönderim

Gönderimler 22 Aralık 2026 Salı günü ve 23 Aralık 2026 Çarşamba günü yapıldı.

İlk gönderimlerden sonra iki ekip deposunda Beta, RC ve Prod sürümleri elle başlatıldı. İlk commit'ler v1.27.0 sürümüne girdi.

| Depo | Dal | Commit | Durum |
|---|---|---|---|
| `tradehub-tr/tradehub_core` | `version-15` | `ccc6e334`, `14292d19` ve `8a95b47c` | Ana dala gönderildi |
| `tradehub-tr/tradehub_core` | `crmkaraca` | `8a95b47c` | Ayrı dal olarak da gönderildi |
| `tradehub-tr/admin-panel` | `master` | `5d966e85` ve `94308347` | Ana dala gönderildi |
| `cronbi-com/crm` | `main` | `148cbca`, `2920937`, `6e5af73`, `eb8873a` ve `c46963b` | Herkese açık, MIT lisanslı |
| `sales-partner-web` | `feat/crm` | Yerel commit'ler | GitHub'a gönderilmedi |
| `sales-partner-core` | `feat/crm` | Yerel commit'ler, son commit `03908af` | Deponun uzak adresi yok |

- İki ekip deposunda ana dala gönderim alpha sunucusuna otomatik yayın başlatır.
- `8a95b47c` commit'i rol kurulumunu ve genel izin kancasını hataya karşı korur. Hata olursa site durmaz.
- Thoptan doğrulaması 23 Aralık 2026 Çarşamba günü `ccc6e334` commit'ini içeren sürüm için geçti. Kuyruk sonraki commit'leri sırayla doğrular.
- `cronbi-com/crm` deposunun kökü Frappe uygulamasıdır. Ön yüz `frontend` klasöründedir.
- `cronbi-com/crm` deposunda `feat/frappe-v16` adlı ayrı bir dal vardır. Dal bu çalışmanın değildir. Dal ön yüzü `/panel` adresinde sunar.
- Sayfa izin listesi `/panel` adresini açık tutar. Bu kural `c46963b` commit'iyle geldi.
- `cronbi-com/crm` içeriğini bir toplama betiği iki kaynak depodan toplar. Betik depo dışında durur.

### Açık kalanlar

- Gerçek Mailgun gönderimi denenmedi.
- Müşteri e-postayla yanıt verince bildirim gitmez.
- CRM rolündeki kullanıcı panelin sol şeridinde başka bölümleri de görür. Sunucu bu bölümlere izin vermez.
- Yayın hattı modül dosyalarını panele kopyalamaz. Kopya yoksa panel eski ekranı açar.
- Helpdesk, "Agent" rolündeki herkese talebe yanıt gönderme izni verir. Muhasebe de bu rolü taşır.
- Ağ lideri, raporda alt ortağın aylık tahsilatını ve oranını görür. Kural örnek sunucudan aynen taşındı.
- Gerçek telefonda deneme yapılmadı.

## Seviye

Bu iş PoC seviyesindedir. PoC, tek soruyu örnek veriyle sınayan deneme sürümüdür.

Ekranlar gerçek Frappe sunucusuna bağlı değildir. Veri örnek API'den gelir.

## Olmazsa olmazların durumu

Proje sahibi 22 Aralık 2026 Salı günü üç liste verdi. Aşağıdaki tablo o listeleri karşılaştırır.

"Var" sözü, ekranın örnek veriyle çalıştığını söyler. Gerçek sunucu bağlantısını söylemez.

| Konu | Durum | Açıklama |
|---|---|---|
| Kişi ve kurum kartları | Var | Kişi ve kurum sayfası bağlı kayıtların geçmişini tek akışta gösterir. |
| Ana ve alt şirket ilişkisi | Var | Kullanıcı kurumu bir üst kuruma bağlar. Üst kurum bağlı kurumlarını gösterir. Sunucu döngüyü engeller. |
| Mükerrer kayıt yakalama ve birleştirme | Var | Yeni adayda benzer kayıt uyarısı çıkar. Kişi ve kurum birleştirilir. |
| Aday (lead) yönetimi | Var | Kaynak tutulur. Yönetim ekibi sorumlu atar. Aday fırsata dönüşür. |
| Satış hattı (pipeline) | Var | Aşama, tutar, kapanış günü, kazanma olasılığı ve kayıp nedeni var. |
| Sürükle bırak pano | Var | Fareyle çalışan kullanıcı kartı başka aşamaya sürükler. Taşımayı sunucu yapar. Dokunmatik ekranda fırsat kendi sayfasından taşınır. |
| Liste görünümleri | Var | Fırsat, aday, kişi, kurum, görev ve destek listesi yedi görünümle açılır. Aday, kişi, kurum ve görev listesinde düz liste de vardır. Görünüm adreste durur. |
| Destek talepleri | Var | Satış öncesi soru ve satış sonrası destek aynı listededir. Ekip talebi yanıtlar, iç not yazar ve durumunu değiştirir. Sırayı, süreyi ve geçişi sunucu belirler. |
| Fırsatın 11 temel sorusu | Var | Fırsat sayfası soruları cevaplar. Eksik cevabı sunucu söyler. |
| Görüşme, görev ve not | Var | Arama, toplantı, e-posta ve ziyaret kaydedilir. Görev eklenir ve tamamlanır. |
| Hatırlatma ve bildirim | Var | "Bildirimler" ekranı okunmamış ve okunmuş bildirimleri gösterir. Sunucu günü gelen görevi hatırlatır. E-posta ve telefon bildirimi yok. |
| E-posta gönderimi | Var | Kullanıcı adaya tanıtım e-postası, fırsata fiyatlı teklif gönderir. Frappe e-postayı kuyruğa alır ve teklifi PDF olarak ekler. Gerçek Mailgun hesabıyla denenmedi. |
| Gmail, Outlook ve takvim bağlantısı | Yok | Proje sahibi bu işi commit'ten sonraya bıraktı. |
| Teklif ve ürün kataloğu | Var | Fırsattan teklif hazırlanır. İskontoyu, KDV'yi ve toplamı sunucu hesaplar. Ürün yönetim ekranı yok. |
| Arama ve süzme | Var | Her listede arama var. "Arama" ekranı bütün kayıtlarda arar. |
| Özel alanlar | Var | İşletme sahibi aday, fırsat, kurum ve kişi formuna alan ekler, alanı düzenler ve kapatır. Form, kayıt sayfası ve dışa aktarma açık alanları gösterir. Özel alanlar her projede ayrıdır. |
| Raporlar | Var | "Satış raporu" ekranı hat değerini, satış tahminini, sorumlu performansını ve kayıp nedenlerini gösterir. |
| İçe ve dışa aktarma | Var | Aday, fırsat, kişi ve kurum listesi Excel ya da CSV dosyası olarak iner. Kullanıcı adayları, kişileri ve kurumları Excel ya da CSV dosyasıyla ekler. Özel alan sütunları da okunur. Sunucu benzeri olan ve hatalı satırı eklemez. |
| Mobil kullanım | Var | Ekranlar önce 320 piksel için kuruldu. |
| Dosya ekleri | Var | Aday, fırsat, kişi ve kurum sayfasında "Dosyalar" bölümü var. Kullanıcı dosya ekler, indirir ve onaylayarak siler. Sunucu boyutu ve türü denetler. |
| Kayıt sorumluluğu | Var | Aday ve fırsat sorumluyu gösterir. |
| Veri doğrulama | Var | Sunucu form değerlerini şemayla doğrular. |
| Çok kiracılı yapı ve veri yalıtımı | Var | Kayıtlar ve ayarlar her projede ayrıdır. Gerçek sunucu Frappe'nin kendi adreslerini de kapatır. Ayrıntı “sunucuda proje yalıtımı” bölümündedir. |
| Kullanıcı, rol ve izin yönetimi | Kısmen | "Kullanıcılar" ekranında işletme sahibi rolü değiştirir, hesabı kapatır ve açar. Sunucu son sahibi korur. İşletme sahibi yeni kullanıcı davet eder. İzinleri sunucu verir. Davet e-postası ve daveti kabul ekranı yok. |
| Abonelik, ücretlendirme ve hesap yaşam döngüsü | Kısmen | "Abonelik" ekranı planı, bitiş gününü ve ödeme geçmişini gösterir. Sahip havaleyle yaptığı ödemeyi bildirir. Sahip ya da muhasebe onaylar. Plan değiştirme ve kendiliğinden askıya alma yok. |
| Denetim kaydı (audit log) | Var | "Denetim kaydı" ekranı kimin, ne zaman, ne yaptığını gösterir. Sunucu her yazma işlemini kaydeder, süzer ve sayfalar. |

## Biten işler

- CRM için API sözleşmesi yazıldı. Dosyalar `api/paths/crm.yaml` ve `api/schemas/crm.yaml` dosyalarıdır.
- Örnek API yazıldı. Ortak yalnız kendi kayıtlarını görür. Sayıları ve toplamları örnek API hesaplar.
- Otuz bir adres eklendi. Adresler `/crm` altındadır. Menüde "Satış takibi" grubu var.
- "Satış raporu" ekranı eklendi. Adresi `/crm/raporlar` adresidir.
- Teklif eklendi. Kullanıcı fırsat sayfasından teklif hazırlar. Teklif sayfasının adresi `/crm/teklifler/TKL-0001` biçimindedir.
- Teklif üç para biriminde hazırlanır: Türk lirası, ABD doları ve avro. Kurlar örnek değerdir.
- Kullanıcı teklifi tarayıcının yazdırma penceresinden PDF olarak kaydeder. Yazdırmada menüler basılmaz.
- Fırsat listesi yedi görünümle açılır: pano, tablo, liste ve ayrıntı, huni, özet tablo, takvim ve zaman çizelgesi.
- Aday, kişi, kurum ve görev listesi düz listeyle ve yedi görünümle açılır.
- Yedi görünüm şunlardır: tablo, pano, liste ve ayrıntı, huni, özet tablo, takvim ve zaman çizelgesi.
- Kişi panosu kişileri kurumuna göre dizer. Kurum panosu kurumları şehrine göre dizer.
- Kurum özet tablosu kurumları sektöre ve şehre göre sayar.
- Kişi özet tablosu kişileri kurumunun şehrine ve sektörüne göre sayar. Kurumu olmayan kişi "Kurumu yok" satırında sayılır.
- Kişi ve kurum hunisi ilişkinin fırsattan satışa nasıl ilerlediğini gösterir. Adımı en ileri fırsat belirler.
- Kişi ve kurum takvimi bağlı görevlerden kurulur. Kurum takvimi fırsatların kapanış günlerini de gösterir.
- Kişi zaman çizelgesi kişiyle yapılan görüşmeleri gün gün sayar. Kurum zaman çizelgesi günlük iş sayısını gösterir.
- Görev hunisi açılan, günü gelen, tamamlanan ve zamanında tamamlanan görevleri sayar.
- Grupları, sayıları ve oranları sunucu verir. Yeni uçlar `/crm/gruplar`, `/crm/aday-hunisi` ve `/crm/sayim` uçlarıdır.
- `/crm/takvim` ucu `kayit_turu` sorgusunu da alır. Aday takvimi yalnız aday görevlerini gösterir.
- Pano, liste ve ayrıntı ile görünüm seçici ortak parçadır. Dosyalar `src/ozellik/crm/ortak/` klasöründedir.
- Formlar sunucunun şemasından çizilir. Yeni alan için ön yüz kodu değişmez.
- Not günlüğü Ant Design X ile çizilir. Günlük yapay zekâ kullanmaz.
- Bağımsız incelemenin önemli bulguları işlendi. Liste aşağıdadır.

## E-posta ve teklif gönderimi

- Kullanıcı aday ve fırsat sayfasında "Tanıtım e-postası hazırlayın" düğmesine basar.
- Kullanıcı teklif sayfasında "Teklifi e-postayla gönderin" düğmesine basar.
- Sayfa önce alıcıyı ve önizlemeyi gösterir. Kullanıcı sonra "E-postayı gönderin" düğmesine basar.
- Alıcıyı, metni, eki ve teklif belgesini sunucu hazırlar. Ön yüz hesap ya da metin üretmez.
- Şablon `cronbi-com/segikaraca` deposundan uyarlandı (MIT lisansı). Uyarlanan dosya `src/lib/eposta-sablonu.ts` dosyasıdır.
- Teklif e-postasına teklif belgesi PDF olarak eklenir. Örnek sunucu PDF üretmez, yalnız belgenin önizlemesini verir.
- Aynı sayfa aynı e-postayı iki kez göndermez. İstek `Idempotency-Key` başlığı taşır.
- "E-posta ayarları" ekranını yalnız işletme sahibi görür. Adresi `/crm/ayarlar/eposta` adresidir.
- Ayar formu sunucunun şemasından çizilir. Gizli anahtar yazılırken görünmez ve sunucudan geri gelmez.
- Ayar ekranı Mailgun uç noktalarını listeler ve "Bağlantıyı sınayın" düğmesini taşır.

### Satış temsilcisi

- Proje sahibi 22 Aralık 2026 Salı günü şunu istedi: kayıt girilirken hakedişin kime yazılacağı belli olmalı.
- Kaydı giren kişi ile satışı getiren kişi farklı olabilir. Örneğin saha satış uzmanı kartvizit getirir, başkası kaydı girer.
- Personel yeni aday formunda "Satış temsilcisi" alanını doldurur. Alan zorunludur ve yazarak arama yapar.
- Ortak kendi adına kaydeder. Ortağın formunda bu alan yoktur.
- Fırsat formunda alan isteğe bağlıdır. Boşsa kurumun satış temsilcisi yazılır.
- Personel CSV ile aday eklerken de satış temsilcisini seçer.
- Kaydı başkası girdiyse satış temsilcisi bildirim alır.
- Aday sayfasındaki "Sorumlu" sözü "Satış temsilcisi" oldu. Alan aynı alandır: `sahip_kodu`.
- Frappe tarafı bu kuralı henüz uygulamıyor. İş sunucu sırasındadır.

### Yerleşim düzeltmeleri

Proje sahibi arama ekranında sonucun hangi bölüme ait olduğunu anlayamadı. 30 CRM ekranı masaüstünde ve telefonda tarandı.

- "Süren işler" bölümü her sayfanın sonundaydı ve sayfa içeriğine 16 piksel uzaktaydı. Bölüm artık ayrı yüzeyde ve geniş boşlukla durur.
- Arama sonuçları "Sonuçlar" başlığının altında durur. Sayı cümlesi ve liste aynı bölümdedir.
- Arama ekranındaki düğmenin adı "Aramayı temizleyin" oldu.
- Satış menüsü üç gruba ayrıldı: "Satış takibi", "Müşteri desteği" ve "Satış ayarları".
- Menü kendi içinde kayar. Açık sayfanın bağlantısı artık her zaman görünür.
- Teklif sayfasında toplamlar tablonun sağ kenarına hizalandı.
- Teklif sayfasında durum düğmeleri ile gönderme ve kaydetme düğmeleri ayrı bölümlere ayrıldı.
- Liste süzgeçlerindeki seçimler geniş ekranda yan yana durur. Telefonda alt alta durur.
- Testler `testler/e2e/crm.spec.ts` dosyasındaki "CRM yerleşimi" grubundadır.

### Teklif belgesi

- Proje sahibi ilk teklif belgesini beğenmedi. Belge 22 Aralık 2026 Salı günü yeniden tasarlandı.
- Belge dikey A4 biçimindedir ve dört bölümdür: kapak, özet, faydalar ve teklifin hesabı.
- En küçük yazı 16 pikseldir. Yazı tipi Roboto'dur ve belgeye gömülüdür.
- Özet sayfası geçerlilik süresini ve son geçerlilik gününü yazar. Süreyi sunucu hesaplar.
- İmza oturum açan kullanıcının bilgisidir: ad, unvan, e-posta ve telefon.
- Kullanıcı unvanını ve telefonunu e-posta ekranındaki "İmzanızı düzenleyin" düğmesiyle yazar.
- Belgenin metinleri `TEKLIF_SABLONU` verisidir. Dosya `src/baglanti/api/mock/crmTeklifBelgesi.ts` dosyasıdır.
- Belge sunucunun PDF aracıyla basıldı: 4 sayfa çıktı ve Türkçe harfler doğru.
- Frappe tarafı yeni belgeyi henüz kullanmıyor. Taşıma işi sunucu sırasındadır.
- Paketleri yan yana karşılaştıran sayfa yok.

### Yazı tipi

- Proje sahibi 22 Aralık 2026 Salı günü yazı tipinin her yerde Roboto olmasına karar verdi.
- Arayüz, e-posta ve PDF Roboto ile yazılır. Karar kaydı `docs/kararlar/0012-yazi-tipi-roboto.md` dosyasıdır.
- Yönetim panelinin kendi yazı tipi değişmedi. Proje sahibi 23 Aralık 2026 Çarşamba günü böyle kalmasına karar verdi.
- Panelin içindeki CRM modülü Roboto ile çizilir.

### E-posta kararları

- Sağlayıcı Mailgun'dur. Proje sahibi mailcow kararını iptal etti.
- istoc.com kurulumu Frappe'nin "Mailgun" adlı e-posta hesabını kullanır. Bu hesap SMTP ile gönderir. Kaynak `tradehub_core/setup/email_account.py` dosyasıdır.
- Mailgun'un e-posta gönderen bir HTTP ucu vardır. Bu yüzden ayarda iki yol bulunur: Frappe e-posta hesabı ve Mailgun API.
- Önerilen yol Frappe e-posta hesabıdır. Frappe gönderimi kuyruğa alır, yeniden dener ve kaydın geçmişine yazar.
- Gönderen kuralı şöyledir: kullanıcının adresi gönderen alan adındaysa e-posta kullanıcı adına gider.
- Alan adı farklıysa e-posta sabit adresten gider ve yanıt kullanıcıya döner.
- istoc.com için sabit adres `noreply@istoc.com` olur. `crm.segika.com` için sabit adres `satis@segika.com` olur.
- Mailgun uç adresleri bu oturumda Mailgun belgesinden doğrulanamadı. Belge sayfası açılmadı. Adresler ayarda değiştirilebilir.

## Frappe tarafı

- Backend kodu `sales-partner-core` deposundadır. Commit atılmadı.
- CRM uçları resmî Frappe CRM kayıtlarına bağlıdır. Kurulu sürüm Frappe CRM 15.1.3 sürümüdür.
- Eşleme şöyledir: aday `CRM Lead`, fırsat `CRM Deal`, kişi `Contact`, kurum `CRM Organization`, görev `CRM Task`, not `FCRM Note` kaydıdır.
- Frappe CRM'de karşılığı olmayan bilgi için yedi tablo eklendi. Adları `SP` ile başlar: hareket, teklif, teklif kalemi, zaman kaydı, kur, e-posta ayarları ve e-posta gönderimi.
- Frappe CRM kayıtlarına 20 özel alan eklendi. Alan adları `sp_` ile başlar.
- E-postayı Frappe'nin e-posta kuyruğu gönderir. Gönderim kaydın geçmişine ve Frappe CRM'in iletişim kaydına yazılır.
- Teklif PDF'ini Frappe üretir. PDF resmî teklif biçimindedir: logo, başlık, tarih, hitap, kalem tablosu, koşullar, imza ve firma bilgisi.
- Yerel sunucuda e-posta gönderimi kapalıdır (`mute_emails`). Gerçek e-posta gitmedi.
- Mailgun bildirim ucu imzayı denetler. Bildirimin alan adları Mailgun belgesinden doğrulanamadı.

### Frappe tarafının doğrulaması

| Denetim | Sonuç | Açıklama |
|---|---|---|
| Uygulama testleri | `pass` | `bench --site sales-partner.localhost run-tests --app sales_partner_core` komutu 91 testi geçirdi. |
| HTTP denetimi | `pass` | Yardımcı ajan 278 denetimin geçtiğini bildirdi. Bu denetim ikinci kez çalıştırılmadı. |
| Ön yüzün gerçek sunucuyla denenmesi | `pass` | Chromium ile 16 adım geçti: giriş, aday, fırsat, rapor, teklif, PDF indirme, e-posta önizlemesi, arama ve dışa aktarma. |
| Teklif PDF'inin görünümü | `pass` | Sunucunun ürettiği PDF gözle incelendi. Türkçe harfler doğru. |
| Gerçek Mailgun gönderimi | `not_run` | Yerel sunucudan gerçek e-posta gönderilmedi. |
| `tradehub_core` ile aynı sunucuda çalışma | `pass` | Altı uygulama tek sunucuya kuruldu: Frappe, ERPNext, Frappe CRM, Frappe Helpdesk, `tradehub_core` ve `sales_partner_core`. Uygulama testleri 99 testi geçirdi. |
| Panelin çağrı biçimi | `pass` | `tradehub_core` oturum belirteciyle okuma ve yazma çalıştı. Belirteçsiz istek reddedildi. |
| Rol testleri | `pass` | `tradehub_core` içindeki 17 rol testi geçti. Testler taklit rollerle çalışır. |
| Bağımsız inceleme | `not_run` | Sunucu kodu ayrıca incelenmedi. |

### İki uygulamanın çakıştığı yerler

- ERPNext ve `tradehub_core` aynı adlı `Sales Team` tablosunu tanımlar. Sonra kurulan uygulama kazanır.
- `tradehub_core` iki özel alanı yalnız yamayla kurar: `seller` ve `tradehub_tenant`. Yeni kurulumda alanlar eksik kalır ve CRM yazması hata verir.
- Frappe CRM ekip görünürlüğünü tanımaz. Ağ liderinin kapsamını `sales_partner_core` kurar.
- Frappe Helpdesk her temsilciyi sınırsız sayar. Kapsamı `tradehub_core` izin katmanı daraltır.
- Kazanılan fırsat `tradehub_core` hakediş kancasını çalıştırır. Kanca kayıt üretmez, çünkü `custom_subscription_plan` alanı hiçbir yerde kurulmaz.

### Hakediş eşleştirmesi

- Belge `sales-partner-core` deposunda `docs/hakedis-eslestirme.md` dosyasındadır. Belgeyi yardımcı ajan yazdı, satır satır denetlenmedi.
- Bu depodaki hakediş müşteri ödemesinden doğar. `tradehub_core` hakedişi kazanılan fırsattan doğar.
- Bu depoda sürümlü kural setleri, ay kapanışı, ödeme ve vergi vardır. `tradehub_core` içinde lider onayı vardır.
- Tahmin şöyledir: 49 uç ve 52 ile 71 iş günü. Varsayım tek geliştirici, testler dahil ve sabit sözleşmedir.
- Hakediş sunucusu yazılmadı. Proje sahibinin kararı gerekir.

### Frappe tarafında bilinen farklar

- Yönetim ekibinin eklediği adayın sorumlusu ekleyen kişidir.
- Frappe CRM'de kurum adı tekildir. Aynı adlı ikinci kurumun adına sorumlu kodu eklenir.
- Dönüştürmeyi Frappe CRM'in kendi işlevi yapar. Aynı e-postalı kişi varsa o kişi kullanılır.
- Aday telefonu Frappe'nin telefon denetiminden geçer. Ülke kodu olmayan telefon reddedilir.
- E-posta gönderimi adayın sürümünü değiştirir. Ekran yeni sürümü sunucudan alır.
- Kişi birleştirme Frappe'nin silme iznini atlar. Sunucu önce sahipliği ve yazma iznini denetler.
- Örnek yönetim kullanıcıları `Sales Manager` rolünü taşır. Bu rol olmadan Frappe CRM kayıtları okunamıyor.
- İçe aktarma istek içinde çalışır. Büyük dosyada arka plana alınması gerekebilir.

## Dosyalar, özel alanlar, bildirimler ve yönetim ekranları

Bu beş iş 22 Aralık 2026 Salı günü eklendi. Hepsi örnek sunucuyla çalışır.

- Yeni uçların Frappe sunucu tarafı henüz yazılmadı. Uçlar yalnız sözleşmede ve örnek sunucuda var.
- Dosya uçları `/crm/ekler` altındadır. Dosya en çok 10 MB olur.
- Sunucu dosya adını temizler ve dosyayı kaydın geçmişine yazar.
- Sunucu sekiz dosya türünü kabul eder: PDF, PNG, JPG, WEBP, DOCX, XLSX, CSV ve TXT.
- "Özel alanlar" ekranının adresi `/crm/ayarlar/ozel-alanlar` adresidir.
- Beş alan türü vardır: metin, sayı, seçim, tarih, evet ya da hayır.
- Kapalı alanın değerleri silinmez. Alanın türü sonradan değişmez.
- "Bildirimler" ekranının adresi `/crm/bildirimler` adresidir. Her bildirim kaydına götürür.
- Sunucu dört olayda bildirim yazar. Birinci olay, görevin gününün gelmesidir.
- İkinci olay, adayın size atanmasıdır. Üçüncü olay, teklifin kabul ya da reddedilmesidir.
- Dördüncü olay, kaydınıza başka birinin dosya eklemesidir.
- Kullanıcının kendi işi kendisine bildirim üretmez.
- "Kullanıcılar" ekranının adresi `/crm/ayarlar/kullanicilar` adresidir. Projede en az bir etkin sahip kalır.
- "Denetim kaydı" ekranının adresi `/crm/ayarlar/denetim-kaydi` adresidir. Süzgeç ve sayfa adreste durur.
- Örnek sunucudaki her yazma işleyicisi `denetimYaz` yardımcısını çağırır. Yardımcı `mock/crm.ts` dosyasındadır.
- "Abonelik" ekranının adresi `/crm/ayarlar/abonelik` adresidir. Ekranı işletme sahibi ve muhasebe görür.
- Ödeme sağlayıcısı yoktur. Ekran kart bilgisi istemez. Onay bitiş gününü bir dönem uzatır.
- Öteki ayar ekranlarını yalnız işletme sahibi görür. Öteki roller "Bu bilgiyi göremezsiniz." cümlesini okur.

## Yönetim paneli bağlantısı

- CRM modülü ayrı bir paket olarak derlenir. Komut `npm run build:modul` komutudur. Çıktı `dist-modul/` klasörüne yazılır.
- Modülün giriş kodu `src/modul/` klasöründedir. Giriş işlevi `crmModulunuBagla` işlevidir.
- Panel deposu `admin-panel` deposudur. Dal `feat/crm-modul` dalıdır. Commit atılmadı.
- Panel modülü `npm run sync:crm-modul` komutuyla kendi `public/crm-modul/` klasörüne kopyalar.
- Panelin `/crm` adresleri artık bu modülü gösterir. Gösteren dosya `CrmModulHost.vue` dosyasıdır.
- Eski Vue ekranları silinmedi. Eski ekranlar `/crm-eski` adresinde durur.
- CRM ayarları ve hakediş ekranları Vue ile çalışmaya devam eder.
- Panele yeni npm paketi eklenmedi. React modülün içinde gelir.
- Tarayıcı geçmişinin tek sahibi panelin yönlendiricisidir. Modül geçmişe panel üzerinden yazar.
- Canlı derlemede örnek veri dosyası yoktur. Panelin `check:no-mock` denetimi geçti.
- Canlı derlemede istekler `sales_partner_core.rest.yonlendir` adresine gider.

### Yönetim paneli bağlantısının doğrulaması

| Denetim | Sonuç | Açıklama |
|---|---|---|
| Modül derlemesi | `pass` | İki derleme de geçti: canlı ve örnek verili. |
| Panel derlemesi ve örnek veri denetimi | `pass` | `npm run build` ve `check:no-mock` geçti. |
| Panelin ilk yükleme bütçesi | `pass` | Giriş dosyası sınırın altında kaldı. |
| Tarayıcı denetimi | `pass` | Yardımcı ajan Chromium ile 48 denetimin geçtiğini bildirdi: 1440 ve 320 piksel. İki ekran görüntüsü gözle incelendi. |
| Panelin birim testleri | `fail` | 3301 testten 9'u başarısız. 8'i bu bilgisayarda olmayan `tradehubfront` deposunu ister. 1'i sabit yazılmış bir tarihe bağlıdır. |
| Panelin kod denetimi | `fail` | 6 hata var. Hataların hiçbiri bu işin dosyalarında değildir. |
| Panelin gerçek sunucuyla denenmesi | `not_run` | Panel girişi `tradehub_core` ister. Yerel sunucuda `tradehub_core` kurulu değildir. |
| Koyu tema, sağdan sola dil ve gerçek cihaz | `not_run` | Modül yalnız Türkçe ve açık temayla denendi. |

### Yönetim panelinde açık kalanlar

- Panel derlemesinden önce modülün derlenip kopyalanması gerekir. Yayın hattına bu adım eklenmedi.
- Modül İngilizce, Arapça ve Rusça seçilince Türkçe gösterir.
- Modül panelin koyu temasını almaz.
- Satıcı menüsü veritabanından gelir ve eski adları gösterir. Bağlantılar modüle yönlenir.

### Yönetim panelinde hakediş ekranları

Proje sahibi 22 Aralık 2026 Salı günü hakediş çatısının da birleşmesine karar verdi.
İki ürün çakışırsa yeni hakediş ürünü geçerlidir. Eski hakediş ekranları silinmedi.

- Modülün ikinci kökü vardır. Seçeneğin adı `ortaklikYolu` seçeneğidir.
- Panelin `/ortaklik` adresi uygulamanın `/` adresidir. Bu ekran "Bugün" ekranıdır.
- Panelin `/ortaklik/hakedis/2026-11` adresi uygulamanın `/hakedis/2026-11` adresidir.
- Panelin `/ortaklik/yonetim/...` adresleri uygulamanın `/yonetim/...` adresleridir.
- `/crm` adresleri eskisi gibi çalışır. Satış takibi adresi `/ortaklik` altında açılmaz.
- Panel `ortaklikYolu` vermezse modül yalnız satış takibi ekranlarını çizer.
- Uygulamanın kabuğu panelde çizilmez. Yan menü, alt sekmeler ve üst çubuk yoktur.
- Giriş ekranı modülde yoktur. Girişi panel yapar.
- Asistan sayfası modülde vardır. Adresi `/ortaklik/asistan` adresidir.
- Karar kuyruğu ve süren işler şeridi ortaklık ekranlarında çizilir.
- Karar kuyruğu yalnız geniş ekranda çizilir. Uygulamada da böyledir.
- Bu iki şerit satış takibi ekranlarında çizilmez.
- Her adres modülün bir kökünün altında kalır. Kural `kapaliDisYol` işlevindedir.
- Sunucu iç adres verirse modül adresi doğru köke çevirir. Örnek adres `/hakedis/2026-11` adresidir.
- Düz bağlantılar da yönlendiriciden geçer. Kod `src/modul/duzBaglanti.ts` dosyasındadır.
- Dosya ve API adreslerine dokunulmaz. Örnek adres `/files/ozet.pdf` adresidir.
- Ay kapanışı aysız açılırsa modül güncel aya gider.

Panel tarafında şunlar değişti:

- Eski adresler yeni ekrana gider. Örneğin `/hakedislerim` adresi `/ortaklik/hakedis` adresine gider.
- Eski ekranlar `/hakedis-eski` adresinin altındadır. Menüde "Eski hakediş ekranları" grubundadır.
- Eski saha rolü yeni ürünü kullanmaz. Bu kullanıcı eski ekranına gider.
- Ortak ve ağ lideri girişte "Bugün" ekranına iner. Yönetim ekibi aday listesine iner.
- Yalnız CRM rolü olan kullanıcının paneli dardır. Sol şeritte CRM ve Destek bölümleri vardır.
- Panelin metin kutusu sarmalayıcısı modülün içinde çalışmaz. Sarmalayıcı asistanın soru kutusunu bozuyordu.

#### Hakediş ekranlarının doğrulaması

| Denetim | Sonuç | Açıklama |
|---|---|---|
| Modül testleri | `pass` | `npx vitest run src/modul`: 70 test geçti. |
| Tür denetimi ve kod denetimi | `pass` | `npx tsc -b --noEmit` ve `npm run lint` geçti. |
| Modül derlemesi ve örnek veri denetimi | `pass` | `npm run build:modul` ve panelin `check:no-mock` denetimi geçti. |
| Panelde gerçek sunucuyla deneme | `pass` | Chromium, 1440 ve 320 piksel, ortak ve sahip: 48 denetim geçti. |
| Asistan sorusu ve araması | `pass` | Soru akışı ve kayıt araması panelin içinde çalıştı. |
| Eski saha rolüyle deneme | `not_run` | Yerel sunucuda eski saha rolünde kullanıcı yoktur. Kural birim testindedir. |
| WebKit, gerçek cihaz ve koyu tema | `not_run` | Deneme yalnız Chromium ve açık temayla yapıldı. |

#### Hakediş ekranlarında açık kalanlar

- AI düğmeleri panelin içinde çalışmaz. AI katmanı uygulamanın kabuğundadır ve modülde yoktur.
- Satış takibi ekranlarında da durum aynıdır.
- Modülün tek stil dosyası büyüdü. Dosya 88 kB idi, şimdi 343 kB oldu.
- Yönetici hesabının yeni üründe profili yoktur. Bu hesap ortaklık ekranında hata cümlesi görür.
- Bugünkü veride hakediş ekranından satış kaydına giden hazır bağlantı yoktur.
- Bu geçiş denemede modülün içine eklenen bir bağlantıyla yapıldı.

## Destek talepleri

Proje sahibi 22 Aralık 2026 Salı günü destek taleplerinin de bu modülle birleşmesine karar verdi.

- Veri resmî Frappe Helpdesk kayıtlarında durur. Ana kayıt `HD Ticket` kaydıdır.
- Sözleşme yazıldı. Uçlar `/crm/destek` altındadır: talepler, talep, yanıtlar, hazır yanıtlar ve rapor.
- Talep bir kişiye, kuruma, fırsata ya da adaya bağlanır. Mevcut yapıda bu bağ yoktur.
- Kişi, kurum, fırsat ve aday ayrıntısına `destek_talepleri` alanı eklendi. Alan şimdilik isteğe bağlıdır.
- Destek iki konuyu kapsar: satış öncesi soru ve satış sonrası teknik destek. Alanın adı `kategori` alanıdır.
- Durumlar şunlardır: açık, yanıtlandı, beklemede, çözüldü, kapalı.
- Yanıt müşteriye e-postayla gider. İç notu yalnız ekip görür.
- Çözüm süresinin durumunu ve cümlesini sunucu hesaplar.
- Ekranlar ve örnek sunucu yazıldı. Örnek sunucu `mock/crmDestek.ts` dosyasındadır.
- "Destek talepleri" ekranının adresi `/crm/destek` adresidir. Liste yedi görünümle açılır: tablo, pano, liste ve ayrıntı, takvim, huni, özet tablo ve zaman çizelgesi.
- Talep sayfasının adresi `/crm/destek/TLP-0001` biçimindedir. Yeni talep `/crm/destek/yeni` adresinde açılır.
- "Destek raporu" ekranının adresi `/crm/destek/rapor` adresidir.
- "Hazır yanıtlar" ekranının adresi `/crm/ayarlar/hazir-yanitlar` adresidir. Ekranı işletme sahibi ve operasyon görür.
- Aday, fırsat, kişi ve kurum sayfasında "Destek talepleri" bölümü var. Bölümden o kayda bağlı talep açılır.
- Talep atanınca ve müşteri yazınca sorumluya bildirim gider. Talep değişiklikleri denetim kaydına yazılır.
- Örnek sunucuda müşteri yanıtını gelen e-posta yerine `musteriMesajiEkle` işlevi ekler.
- Destek takvimi açık talebi çözüm süresinin bittiği günde gösterir.
- Talebe dosya eklenemez. Dosya bölümü yalnız aday, fırsat, kişi ve kurumda var.
- Muhasebe rolü aday, fırsat, kişi, kurum, görev, not ve talebi yalnız okur. Sunucu yazma isteğini reddeder.
- Operasyon rolü kayıt birleştiremez ve dosya silemez.

### Mevcut destek yapısı

- `tradehub_core` Helpdesk 1.22.1 sürümünü kullanır. Bağımlılık dosyada yazılı değildir.
- `tradehub_core` kendi hazır yanıt, etiket, kayıtlı süzgeç ve süre kuralı tablolarını tutar.
- Talep şu an yalnız siparişe, teklif isteğine ve ürüne bağlanır.
- Panelde talep listesi, talep sayfası, talep türleri, temsilciler, takımlar ve hazır yanıt ekranları vardır.
- Panelde destek raporu, bilgi bankası ve süre ekranı yoktur.

### Roller

- Beş rol `tradehub_core` deposuna eklenecek: Sahip, Muhasebe, Operasyon, Ağ lideri ve Ortak.
- Sahip ve Operasyon bütün talepleri görür. Ağ lideri takımının müşterilerinin taleplerini görür.
- Ortak kendi müşterilerinin taleplerini görür. Muhasebe yalnız okur.
- Bu iş `tradehub_core` deposunda `feat/crm-roller` dalında yapılıyor.

## Birleştirme kararları

- CRM verisi tektir. Veri resmî Frappe CRM kayıtlarında durur. `tradehub_core` aynı kayıtları kullanır.
- `sales_partner_core` ayrı bir Frappe uygulaması kalır. CRM uçlarını bu uygulama Frappe CRM kayıtlarına bağlar.
- Ön yüz modülü `tradehub-tr/admin-panel` deposuna hazır derlenmiş dosya olarak bağlanır. Panel Vue 3 ile yazılmıştır.
- Çakışmada bu depodaki sözleşme ve ekranlar geçerlidir. Bu, proje sahibinin kararıdır.
- İki depodaki "üç ajanlı inceleme" kuralı bu iş için istisnayla kalktı. Proje sahibi ekibe kendisi haber verecek.
- Commit iş bitince atılacak. Depolar `tradehub_core` ve `admin-panel` depolarıdır.
- `tradehub_core` içindeki hakediş yapısı (`Field Commission`) bu depodaki hakediş ekranlarıyla henüz eşleştirilmedi.

## Bağımsız incelemeden işlenenler

- Kayıt sayfası kayıt koduyla yeniden kurulur. Bir kaydın taslağı başka kayda taşınmaz.
- Örnek API sayıları ve bağlı kayıt adlarını yalnız görülebilen kayıtlardan kurar.
- E-posta bağlantısı yalnız adres harflerini kabul eder. Adrese başlık eklenemez.
- Not gönderme düğmesi artık ana düğme görünümünde değildir.
- Sürüm alanı opak metin oldu. Frappe sunucusunda bu değer `modified` alanıdır.
- Fırsatın açık olup olmadığını ve sonraki aşamayı sunucu verir.

## Kalan işler

- Tabloda "Yok" ve "Kısmen" yazan konular kaldı.
- Sunucu resmî Frappe CRM uygulamasının üstünde çalışır. Proje sahibi bu kararı 22 Aralık 2026 Salı günü verdi.
- Görev tamamlanınca odak sayfanın başına düşebilir. Tarayıcıda denenmedi.
- Aşama, aday durumu ve kaynak listeleri sözleşmede sabittir. Frappe CRM bunları veri olarak tutar.

## Dal ve commit

- Dal `feat/crm` dalıdır. Dal `main` dalının `fef38e4` commit'inden açıldı.
- Dalda yerel commit'ler vardır.
- Çalışma klasöründe commit edilmemiş değişiklik yoktur.
- Dal uzak depoya gönderilmedi.
- `.serena/` klasörü Serena aracına aittir. Bu klasörü commit'e eklemeyin. Dosyaları tek tek ekleyin.

## Ortak kodda değişenler

- `src/katalog/SekmeGrubu/sekmeTasarimi.module.css`: sekmenin dokunma alanı büyüdü.
- `src/katalog/semaForm/SemaForm.tsx`: seçim kutusunun açılan listesi alanın başlığıyla adlandırıldı.
- `src/katalog/semaForm/` klasörüne iki alan türü eklendi: gizli metin (`format: password`) ve uzun metin (`format: cok-satir`).
- `testler/e2e/yonetimYardimci.ts`: erişilebilirlik taraması isteğe bağlı bir seçiciyi atlayabiliyor. Yalıtılmış önizleme çerçevesi böyle atlanır.
- `src/uygulama/kabuk/` altındaki menü dosyaları: "Satış takibi" grubu eklendi.
- Aynı gruba beş sayfa daha eklendi. Sayfalar şunlardır: bildirimler, özel alanlar, kullanıcılar, denetim kaydı ve abonelik.
- Menü için değişen dosyalar `gezinme.ts` ve `menuIkonlari.tsx` dosyalarıdır.
- Yeni adresler `src/uygulama/adresler.ts` dosyasına eklendi.
- Yeni adreslerin rolleri `src/ozellik/giris/rolGezinmesi.ts` dosyasına eklendi. Muhasebe "Abonelik" ekranını da görür.
- Yeni sorgu anahtarları `src/baglanti/api/sorgular/anahtarlar.ts` dosyasına eklendi.
- İki kabuk dosyasına yazdırma kuralı eklendi. Dosyalar `src/uygulama/kabuk/` klasöründeki `TelefonKabugu.module.css` ve `MasaustuKabugu.module.css` dosyalarıdır. Yazdırmada menü ve çubuklar gizlenir. Bu kural bütün ekranlarda geçerlidir.

## Test sonuçları

| Denetim | Sonuç | Açıklama |
|---|---|---|
| Tip denetimi | `pass` | `npm run typecheck` hatasız bitti. |
| Kod denetimi | `pass` | `npm run lint` hatasız bitti. |
| CRM birim testleri | `pass` | CRM ve örnek sunucu klasörlerinde 445 testten 444'ü geçti. Başarısız tek test `mock/asistan.test.ts` dosyasındadır. Bu test bu işten eskidir. |
| Bütün birim testleri | `not_run` | E-posta işinden sonra bütün testler yeniden çalıştırılmadı. Önceki çalıştırmada 1397 testten 34'ü başarısızdı. Aynı 34 test `main` dalında da başarısız. Bu iş yeni hata eklemedi. |
| CRM tarayıcı testleri | `pass` | Chromium ve WebKit'te 226 test var. İlk çalıştırmada 219 test geçti. 3 test ikinci çalıştırmada geçti. Kalan 4 test, aynı anda süren başka bir değişiklik bitince geçti. Bütün dosya son hâliyle tek seferde yeniden çalıştırılmadı. |
| Adres, odak ve ilk görünüm testleri | `pass` | CRM adresleri için 496 test var. İlk çalıştırmada 470 test geçti. Kalan 26 test ikinci çalıştırmada geçti. |
| Çeviri, metin, kontrast, odak, hareket ve katalog denetimi | `pass` | Hata yok. |
| API sözleşme denetimi | `pass` | `npm run api:denetim` hatasız bitti. |
| Derleme | `pass` | `npm run build` hatasız bitti. |
| Biçim denetimi | `fail` | Tek uyarı `.serena/project.yml` dosyasındadır. Bu dosya bu işin parçası değildir. `src`, `api`, `testler` ve `docs` klasörleri temizdir. |
| Bütün tarayıcı testleri | `not_run` | Yalnız CRM, adres, odak ve ilk görünüm testleri çalıştı. |
| Bağımsız inceleme | `pass` | Engelleyici bulgu çıkmadı. İkinci tur inceleme yapılmadı. |
| Yeni işlerin bağımsız incelemesi | `not_run` | Dosya ekleri, özel alanlar, bildirimler, yönetim ekranları, abonelik, destek talepleri ve liste görünümleri ayrıca incelenmedi. |
| Gerçek cihaz | `not_run` | iPhone ve Android ile denenmedi. |
| Firefox | `not_applicable` | Proje kararıyla Firefox testi çalıştırılmaz. |

## Teknik borçlar

Teknik borç, bilerek bırakılan eksiktir.

- CRM kayıtlarında AI düğmesi yok. Açıklama ve rapor uçları CRM kayıtlarını tanımıyor.
- Zaman çizelgesine süre girilemez. Çizelge yalnız okunur.
- Listelerde sayfalama yok. Arama ön yüzde yapılır.
- Not eklemede çift gönderim koruması sunucuda yok.
- Huni ve zaman çizelgesi, Frappe CRM'in tutmadığı aşama geçmişine ve süre kaydına dayanır.
- Bazı testler uygulama kodundan sonra yazıldı. Örnek: `testler/e2e/crm.spec.ts`.
- Kayıt taşınmasını sınayan test, hata varken başarısız olarak görülmedi.
- E-posta önizlemesi her tuş vuruşunda sunucuya sorulur. Gerçek sunucuda bekleme süresi eklemek gerekebilir.
- Önizleme çerçevesindeki logo `www.segika.com` adresinden yüklenir. Site kapalıysa logo görünmez.
- Önizleme çerçevesinin yüksekliği sabittir. Kısa e-postada altta boşluk kalır.
- Erişilebilirlik taraması önizleme çerçevesinin içine bakmaz. Çerçevenin içi ekran okuyucuyla denenmedi.
- E-posta şablonunun metinleri Segika içindir. Başka kurulum için metinler sunucuda değiştirilmelidir.
- Teslim sonucu (iletildi, geri döndü) ekranda görünmez. Mailgun bildirim ucu sunucuda yazılmadı.
- Teklif kaydedildikten sonra kalemleri değiştirilemez. Kullanıcı yeni teklif hazırlar.
- Teklif müşteriye e-postayla gönderilmez. Kullanıcı durumu elle "Gönderildi" yapar.
- Teklif hesabı her tuş vuruşunda sunucuya sorulur. Gerçek sunucuda bekleme süresi eklemek gerekebilir.
- Teklif ve rapor testlerinin bir kısmı uygulama kodundan sonra yazıldı. Örnek: `YeniTeklifSayfasi.test.ts`.
- Yazdırılan teklif kâğıtta gözle denenmedi. Test yalnız menülerin gizlendiğini doğrular.
- Şema formunun gönder düğmesi katalog işareti taşımıyor. Test bu düğmeyi sınıf adıyla sayıyor.
- Şema formundaki tarih alanı klavyeyle yazılan günü kabul etmiyor. Bu, ortak katalog parçasının eski davranışıdır.
- Tarih penceresinin başlık düğmeleri 44 pikselden dar. Bu da ortak katalog parçasındadır.
- Menü okunmamış bildirim sayısını göstermez. Menü modeli sayı taşımıyor. Sayı yalnız "Bildirimler" ekranında yazar.
- Sunucu hatırlatmayı bildirimler okunurken üretir ve kaydeder. Bu iş zamanlanmış iş istemez. E-postayla hatırlatma zamanlanmış iş ister.
- Örnek sunucu eklenen dosyayı bellekte tutar. Sayfa yenilenince dosya gider.
- İşletme sahibi yeni kullanıcı davet eder. Davet e-postası gönderimi ve daveti kabul ekranı yoktur.
- Rol değişikliği örnek oturumu değiştirmez.
- Ödeme onayı ve reddi onay sorusu sormaz. Karar geri alınamaz.
- Abonelik süresi dolunca durum kendiliğinden değişmez. Plan değiştirilemez.
- Denetim kaydı ve kullanıcı listesi masaüstünde de satır listesidir. Tablo görünümü yok.
- Rol seçim kutusu istek sürerken kapatılmaz. Kapatılınca açık liste ekranda takılı kalıyor.
- `useOzelAlanlar.test.tsx` testi kancayla aynı adımda yazıldı. Bu test başarısız olarak görülmedi.
- Yalnız okuyan rol yazma düğmelerini görmez. İzinleri sunucu `GET /crm/izinler` ucuyla verir.
- Liste görünümlerinde arama ön yüzde yapılır. Pano sütununun sayısı aramadan etkilenmez.
- Aday panosunda "Fırsata dönüştü" sütununa bırakılan kartı sunucu reddeder. Ret cümlesi kod sözcükleri taşıyor.
- Seçim kutusunun seçenekleri 44 piksel yüksekliğindedir. 35 piksel ölçümü açılış hareketinin anlık değeriydi.
- Destek ekranlarının görünüm modeli testleri kancalardan önce yazıldı. Görünümlerin tarayıcı testleri görünümlerden sonra yazıldı.

## Sıradaki tek adım

Thoptan kuyruğunun kalan iki commit'i doğrulayıp doğrulamadığına bakın. Sonra gerçek Mailgun, Google ve Microsoft hesabıyla denemeyi yapın.

Gerçek okurla denenmedi.
