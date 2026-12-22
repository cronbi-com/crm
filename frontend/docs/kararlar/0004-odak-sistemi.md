# 0004. Odak sistemi

Bu karar 18 Kasım 2026 Çarşamba günü kabul edildi.

## Kural

Odaklı öğenin çevresine halka çizilmez.
Bu yasak outline, box-shadow ve kütüphane varsayılanları için geçerlidir.
Yasak fare, dokunma ve klavye için aynıdır.
Odak hiçbir zaman kaldırılmaz.
Kod `blur()` çağırmaz ve `tabindex` değerini silmez.
Seçili durum odak çizgisini kullanmaz.
Örneğin seçili sekme kendi görünümünü korur.

## Alt çizgi

Klavye odağını tek bir düz çizgi gösterir.
Çizgi öğenin hemen altındadır ve öğeyi çevrelemez.
Çizgi şu gölgeyle çizilir: `0 var(--sp-odak-kalinlik) 0 0 var(--sp-odak-renk)`.
Bu gölgede yalnız dikey kayma vardır.
Bulanıklık ve yayılma sıfırdır.
Bu yöntem girdi kutularında da çalışır.

Bazı antd denetimlerinde gerçek odak içteki gizli girdidedir.
Örneğin Select ve Checkbox böyledir.
Bu denetimlerde çizgi dıştaki kabuğun altına çizilir.

## Klavye modu

Klavye modu kapalı başlar.
Yalnız Tab ve Shift+Tab tuşları modu açar.
Ok tuşları, Escape ve yazı yazmak modu açmaz.
Fare ya da dokunma modu kapatır.
Mod açıkken sistem `<html>` öğesine `data-klavye="acik"` yazar.
Çizgi yalnız bu modda görünür.
Diyalog kapanınca odak eski öğeye döner.
Mod açıksa çizgi de görünür kalır.

Kod tarafında `odakModunuBaslat()` dinleyicileri kurar.
`useKlavyeModu()` modun durumunu React bileşenine verir.

## Zorunlu renk istisnası

Windows yüksek karşıtlık modunda tarayıcı gölgeleri siler.
Bu modun adı `forced-colors: active` durumudur.
Bu durumda klavye modu açıksa tek istisna geçerlidir.
Odaklı öğe `outline: 2px solid CanvasText` alır.
Klavye modu kapalıysa bu outline da görünmez.

## antd nasıl susturulur

İki katman birlikte çalışır.

1. `src/tasarim/odak/tema.ts` antd tokenlarını sıfırlar.
   Örnekler `focusOutline: false`, `lineWidthFocus: 0` ve `controlOutlineWidth: 0` değerleridir.
   `controlOutline` saydam olur.
   Input, InputNumber, DatePicker ve Mentions için `activeShadow` kapanır.
   Select için `activeOutlineColor` saydam olur.
   Button gölgeleri kapanır.
2. `src/tasarim/odak/odak.css` kalan halkaları siler.
   Dosya `:focus`, `:focus-visible` ve antd `-focused` sınıflarını sıfırlar.
   Dosya antd tıklama dalgasını da gizler.
   Bu kurallar `!important` kullanır.
   Neden şudur: antd seçicileri daha özgüldür.

## Testler nasıl kanıtlar

1. `odakDegerlendir()` saf bir işlevdir.
   İşlev hesaplanmış outline ve box-shadow değerini okur.
   Halka, parıltı ve görünmez klavye odağı başarısız olur.
   Alt çizgi geçer.
   Birim testleri kötü örneklerin yakalandığını gösterir.
2. `scripts/odak-denetim.mjs` CSS ve TS dosyalarını tarar.
   Betik yasak bir outline bulursa 1 koduyla çıkar.
   Betik odakta çevreleyen gölge bulursa da 1 koduyla çıkar.
   Komut `npm run denetim:odak` biçimindedir.
3. `testler/odak.spec.ts` gerçek tarayıcıda Tab ile gezer.
   Test her odaklı öğeyi değerlendiriciyle denetler.
   Test fareyle tıklamayı ve forced-colors durumunu da dener.
   Bir test sayfaya kasıtlı halka ekler.
   Bu testte değerlendiricinin başarısız sonuç vermesi beklenir.
