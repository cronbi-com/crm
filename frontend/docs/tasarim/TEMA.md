# Tema: aydınlık ve karanlık

Bu belge frontend ekranlarının iki temasını yazar.
Kurallar 23 Aralık 2026 Çarşamba günü yazıldı.

## Temaya kim karar verir?

Uygulamada tema düğmesi yoktur. Temaya iki yerden biri karar verir.

- Uygulama tek başına çalışıyorsa sistemin tercihi geçerlidir (`prefers-color-scheme`).
- Uygulama panelin içinde modül olarak çalışıyorsa panel geçerlidir.
  Panel karanlık temada `html` öğesine `dark` sınıfını koyar. Modül bu sınıfa bakar.

Karar değişince ekran hemen değişir. Sayfa yenilenmez.
Renkler tek karede değişir. Eski renk ile yeni renk üst üste solmaz.

Kararı `src/tasarim/temaSecimi.ts` verir ve `data-sp-tema` özniteliğiyle yazar.
Tek başına çalışan uygulamada öznitelik `html` öğesindedir.
Modülde öznitelik modülün kökünde ve açılır pencere katmanındadır.
Panelin kendi sayfası değişmez.

## Renkler nereden gelir?

Bütün renkler `src/tasarim/tokenlar.ts` dosyasındadır. Bileşen renk yazmaz, yalnız tokenı kullanır.
Dört renk bölgesi vardır.

| Bölge          | Nerede kullanılır                         | Zemin     |
| -------------- | ----------------------------------------- | --------- |
| `acik`         | Aydınlık temada sayfa                     | `#F4F2EC` |
| `koyu`         | Aydınlık temada koyu bölüm                | `#12161D` |
| `karanlik`     | Karanlık temada sayfa                     | `#121110` |
| `karanlikKoyu` | Karanlık temada koyu bölüm                | `#232A36` |

Her bölgenin yüzey, metin, kenar, ayırıcı, bağlantı, odak ve durum renkleri vardır.
Ana yüzeyin üstündeki işaretin de kendi rengi vardır: `birincilUstuIsaret`.
Simge, odak çizgisi ve seçili nokta bu rengi kullanır.
Karanlık sayfada ana yüzey kâğıt rengidir. Marka sarısı orada okunmaz, işaret koyu tondadır.
İpucu balonu sayfanın tersi tondadır: `ipucuZemin` ve `ipucuMetin`.
Onay kutusunun işareti, seçim noktası ve anahtarın topuzu ana düğme üstü metin rengindedir.
Gölgeler temaya göre ayrıdır. Karanlık temada yüzeyi ince açık bir çizgi de ayırır.
Ant Design aynı renkleri temadan alır. Açılan liste, çekmece, pencere ve tablo da temaya uyar.
Grafik renklerini kendi durduğu bölgeden alır ve tema değişince yeniler.
Grafiği kuran kod renk okumaz. Yalnız tokenın adını verir: `grafikRengi('--sp-renk-yuzey')`.
Grafiğin eksen ve gösterge yazısı ikincil metin rengidir. Izgara çizgisi ayırıcı rengidir.
Bu renkler grafiğin temasındadır ve her eksen türüne uygulanır (`grafikTemasi.ts`).
Huni ve halka dilimlerinin kenarı yüzey rengidir. Karanlık yüzeyde beyaz kenar çizilmez.
`color-scheme` de yazılır. Böylece tarayıcının kendi denetimleri ve kaydırma çubuğu temaya uyar.

## Ant Design renkleri

Ant Design her rengi bir tohum renkten kendisi türetir. Türetilen renk bizim denetimimizden geçmez.
Bu yüzden kullandığımız parçaların okuduğu her renk tokenı açıkça eşlenir.
Eşleme `src/tasarim/antdRenkleri.ts` dosyasındadır. Her değer `tokenlar.ts` içindeki bir tokendır.
Örneğin seçim kutusunun oku ve tarih simgesi kenar rengidir. Yüzeyde en az 3:1 kontrast verir.
Açılan listede üzerinde durulan seçenek ikincil yüzeydedir. Seçili seçenek bilgi tonundadır.
Katalogdaki seçim kutusu ile şema formunun seçim kutusu aynı durumları gösterir.

`src/tasarim/antdRenkleri.test.tsx` kullanılan parçaları çizer.
Test, parçaların okuduğu renk tokenlarını antd'nin kendi sayacından alır.
Eşlenmemiş bir renk tokenı okunursa test durur.

## "Üstü" renkleri

Bazı renkler yalnız kendi dolgusunun üstünde okunur.
Örneğin vurgu üstü metin marka sarısının üstünde okunur, karanlık yüzeyde kaybolur.
Bu renkler şunlardır: `vurguUstuMetin`, `birincilUstuMetin` ve `birincilUstuIsaret`.

Kural şudur. Üstü rengini dolguyu boyayan kurala yazın.
İçindeki öğelerde `color: inherit` kullanın.
Böylece dolgu kalkınca yazı rengi de kalkar.
`npm run denetim:kontrast` dolgusuz kullanılan üstü rengini reddeder.

## Karanlık temada koyu bölüm

Aydınlık temada koyu bölüm sayfanın en belirgin parçasıdır. Örneğin cevap bloğu ve özet kartı.
Karanlık temada sayfa zaten koyudur. Bölüm orada yükseltilmiş yüzey olur.
Bölüm sayfadan açık bir ton alır ve mürekkep mavisidir. Sayfa ve sıradan kartlar sıcak gri tondadır.
Böylece bölüm hem tonla hem renkle ayrılır. Marka sarısı bölümde ana düğme olarak kalır.

## Bilerek açık kalanlar

Teklif belgesi ve e-posta önizlemesi kâğıttır. Kâğıt her temada beyazdır.
Bu kutular `--sp-belge-kagit` ve `--sp-belge-murekkep` tokenlarını kullanır.
Karanlık temada kutuyu yüzey gölgesinin ince açık çizgisi çerçeveler.

## Kapılar

- `npm run denetim:kontrast` her metin ve zemin çiftini dört bölgede denetler.
- `src/tasarim/temaSecimi.test.ts` kararı sınar: panel sınıfı, sistem tercihi ve canlı değişim.
- `testler/e2e/karanlik-tema.spec.ts` beş ekranı iki temada açar ve yüzey renklerini ölçer.
  İlk ekran 320 × 480 pikseldir (iPhone 4). İkinci ekran masaüstüdür.
- `testler/e2e/katmanlar-320x480.spec.ts` her katmanı 320 × 480 pikselde iki temada ölçer.
- `testler/e2e/karanlik-tema-modul.spec.ts` modülün derlemesini küçük bir ev sahibi sayfaya bağlar.
  Test ayrıca modülün stil dosyasındaki hiçbir kuralın dışarı sızmadığını denetler.

Ekran görüntüleri `docs/tasarim/kanit/tema/` klasöründedir.
