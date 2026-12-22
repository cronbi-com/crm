# Satış Ortaklığı paneli: teslim raporu

Bu rapor 18 Kasım 2026 Çarşamba tarihinde yazıldı.

Bu raporda yapılan iş, adresler, denetim sonuçları ve eksikler vardır.

## Ne yapıldı?

- Ortak ekranları yapıldı. Ortak bugünkü kazancını ve aylarını görür. Tek tutarın nedenini de görür. Ağ, müşteri, bağlantı, ödeme, belge ve profil ekranları da vardır.
- Yönetim ekranları yapıldı. Sahip, muhasebe ve operasyon bu ekranları kullanır. Ekranlar özet, karar, ay kapanışı, ödeme talebi ve vergi içindir. Ortak, ortak türü, kural, senaryo ve kârlılık ekranları da vardır.
- Asistan yapıldı. Asistan soruya kaynakla cevap verir. Cevap durdurulabilir. Örnek asistan yapay zekâ kullanmaz.
- Giriş, çıkış ve hata ekranları yapıldı. Oturum kapanınca kullanıcı giriş sayfasına gider. Giriş bitince aynı sayfaya döner.
- Bütün veri örnek API'den gelir. Ekranlar tutar hesaplamaz. Her ekranda "Örnek veri" yazısı görünür.

## Denetim sonuçları

| Denetim | Sonuç | Açıklama |
|---|---|---|
| Temiz kurulum (npm ci) | `pass` (Geçti) | node_modules silindi ve yeniden kuruldu. |
| npm run kalite | `pass` (Geçti) | 134 test dosyası ve 1183 birim testi geçti. Tip, kod, biçim, çeviri, metin, kontrast, odak, hareket ve API denetimleri geçti. |
| npm run build | `pass` (Geçti) | Derleme hatasız bitti. |
| Uçtan uca testler (Chromium ve WebKit) | `pass` (Geçti) | 2068 test geçti. Hiçbir test başarısız olmadı. Testler 2 işçiyle çalıştı. |
| Ekran görüntüleri | `pass` (Geçti) | 31 adres, 2 rol ve 2 genişlikte 124 görüntü alındı. Taşma yok. Başlık ve örnek veri yazısı her sayfada var. |
| Her rol için bütün genişlik ve adres matrisi | `not_run` (Çalıştırılmadı) | Adres testleri her adresi 8 genişlikte Sahip rolüyle açar. Öteki roller paket testlerinde ayrı sınanır. |
| Gerçek cihaz (iPhone Safari, Android) | `not_run` (Çalıştırılmadı) | Gerçek cihazla denenmedi. |
| Bağımsız QA incelemesi | `not_run` (Çalıştırılmadı) | Uygulayıcıdan bağımsız inceleme yapılmadı. |
| Firefox | `not_applicable` (Uygulanmaz) | Kullanıcı kararıyla Firefox testi çalıştırılmaz. |

## Birleştirmeler

Paketler bu sırayla birleştirildi. Parantez içindeki sayı geçen test sayısıdır. İkinci sayı düzeltmeden sonra yeniden çalışan testlerdir.

| Paket | Birleştirme | Kalite | Uçtan uca |
|---|---|---|---|
| P3 Ödemeler, belgeler, profil, yardım | `fa3cd61` | pass (539) | pass (780) |
| P7 Oturum, giriş, hata ekranları | `6cc8a4f` | pass (672) | pass (906) |
| P2 Ağ, müşteriler, bağlantılar | `7f41181` | pass (715) | pass (1132) |
| P6 Asistan | `0f77088` | pass (792) | pass (1226) |
| P4 Yönetim operasyon | `81937ae` | pass (858) | pass (1420) |
| P5 Yönetim kuralları | `fef379f` | pass (1077) | pass (1621 ve 90) |
| P1 Bugün ve hakediş | `de8fc5a` | pass (1183) | pass (1986 ve 322) |

## Adresler ve ekran görüntüleri

Görüntüler `ekran/` klasöründedir. Ad biçimi `<kimlik>-<rol>-<genişlik>.jpg` olur.

| Ekran | Adres | Ortak 390 | Ortak 1440 | Sahip 390 | Sahip 1440 |
|---|---|---|---|---|---|
| Bugün | `/` | [görüntü](ekran/bugun-ortak-390.jpg) | [görüntü](ekran/bugun-ortak-1440.jpg) | [görüntü](ekran/bugun-sahip-390.jpg) | [görüntü](ekran/bugun-sahip-1440.jpg) |
| Aylar | `/hakedis` | [görüntü](ekran/hakedis-aylar-ortak-390.jpg) | [görüntü](ekran/hakedis-aylar-ortak-1440.jpg) | [görüntü](ekran/hakedis-aylar-sahip-390.jpg) | [görüntü](ekran/hakedis-aylar-sahip-1440.jpg) |
| Aylık hakediş | `/hakedis/2026-11` | [görüntü](ekran/hakedis-ay-ortak-390.jpg) | [görüntü](ekran/hakedis-ay-ortak-1440.jpg) | [görüntü](ekran/hakedis-ay-sahip-390.jpg) | [görüntü](ekran/hakedis-ay-sahip-1440.jpg) |
| Tek tutar | `/hakedis/2026-11/satir/1` | [görüntü](ekran/hakedis-satir-ortak-390.jpg) | [görüntü](ekran/hakedis-satir-ortak-1440.jpg) | [görüntü](ekran/hakedis-satir-sahip-390.jpg) | [görüntü](ekran/hakedis-satir-sahip-1440.jpg) |
| Müşterilerim | `/musteriler` | [görüntü](ekran/musteriler-ortak-390.jpg) | [görüntü](ekran/musteriler-ortak-1440.jpg) | [görüntü](ekran/musteriler-sahip-390.jpg) | [görüntü](ekran/musteriler-sahip-1440.jpg) |
| Ağım | `/ag` | [görüntü](ekran/ag-ortak-390.jpg) | [görüntü](ekran/ag-ortak-1440.jpg) | [görüntü](ekran/ag-sahip-390.jpg) | [görüntü](ekran/ag-sahip-1440.jpg) |
| Bir alt ortak | `/ag/istoc-cozum-02` | [görüntü](ekran/ag-ortak-ortak-390.jpg) | [görüntü](ekran/ag-ortak-ortak-1440.jpg) | [görüntü](ekran/ag-ortak-sahip-390.jpg) | [görüntü](ekran/ag-ortak-sahip-1440.jpg) |
| Bağlantılarım | `/baglantilar` | [görüntü](ekran/baglantilar-ortak-390.jpg) | [görüntü](ekran/baglantilar-ortak-1440.jpg) | [görüntü](ekran/baglantilar-sahip-390.jpg) | [görüntü](ekran/baglantilar-sahip-1440.jpg) |
| Ödemelerim | `/odemeler` | [görüntü](ekran/odemeler-ortak-390.jpg) | [görüntü](ekran/odemeler-ortak-1440.jpg) | [görüntü](ekran/odemeler-sahip-390.jpg) | [görüntü](ekran/odemeler-sahip-1440.jpg) |
| Belgelerim | `/belgeler` | [görüntü](ekran/belgeler-ortak-390.jpg) | [görüntü](ekran/belgeler-ortak-1440.jpg) | [görüntü](ekran/belgeler-sahip-390.jpg) | [görüntü](ekran/belgeler-sahip-1440.jpg) |
| Profilim | `/profil` | [görüntü](ekran/profil-ortak-390.jpg) | [görüntü](ekran/profil-ortak-1440.jpg) | [görüntü](ekran/profil-sahip-390.jpg) | [görüntü](ekran/profil-sahip-1440.jpg) |
| Yardım | `/yardim` | [görüntü](ekran/yardim-ortak-390.jpg) | [görüntü](ekran/yardim-ortak-1440.jpg) | [görüntü](ekran/yardim-sahip-390.jpg) | [görüntü](ekran/yardim-sahip-1440.jpg) |
| Asistan | `/asistan` | [görüntü](ekran/asistan-ortak-390.jpg) | [görüntü](ekran/asistan-ortak-1440.jpg) | [görüntü](ekran/asistan-sahip-390.jpg) | [görüntü](ekran/asistan-sahip-1440.jpg) |
| Yetkiniz yok | `/yonetim` | [görüntü](ekran/yonetim-ozet-ortak-390.jpg) | [görüntü](ekran/yonetim-ozet-ortak-1440.jpg) | [görüntü](ekran/yonetim-ozet-sahip-390.jpg) | [görüntü](ekran/yonetim-ozet-sahip-1440.jpg) |
| Kararlarım | `/yonetim/kararlar` | [görüntü](ekran/yonetim-kararlar-ortak-390.jpg) | [görüntü](ekran/yonetim-kararlar-ortak-1440.jpg) | [görüntü](ekran/yonetim-kararlar-sahip-390.jpg) | [görüntü](ekran/yonetim-kararlar-sahip-1440.jpg) |
| Ay kapanışı | `/yonetim/ay-kapanisi/2026-11` | [görüntü](ekran/yonetim-ay-kapanisi-ortak-390.jpg) | [görüntü](ekran/yonetim-ay-kapanisi-ortak-1440.jpg) | [görüntü](ekran/yonetim-ay-kapanisi-sahip-390.jpg) | [görüntü](ekran/yonetim-ay-kapanisi-sahip-1440.jpg) |
| Ortaklar | `/yonetim/ortaklar` | [görüntü](ekran/yonetim-ortaklar-ortak-390.jpg) | [görüntü](ekran/yonetim-ortaklar-ortak-1440.jpg) | [görüntü](ekran/yonetim-ortaklar-sahip-390.jpg) | [görüntü](ekran/yonetim-ortaklar-sahip-1440.jpg) |
| Bir ortak | `/yonetim/ortaklar/istoc-cozum-01` | [görüntü](ekran/yonetim-ortak-ortak-390.jpg) | [görüntü](ekran/yonetim-ortak-ortak-1440.jpg) | [görüntü](ekran/yonetim-ortak-sahip-390.jpg) | [görüntü](ekran/yonetim-ortak-sahip-1440.jpg) |
| Ortak türleri | `/yonetim/turler` | [görüntü](ekran/yonetim-turler-ortak-390.jpg) | [görüntü](ekran/yonetim-turler-ortak-1440.jpg) | [görüntü](ekran/yonetim-turler-sahip-390.jpg) | [görüntü](ekran/yonetim-turler-sahip-1440.jpg) |
| Bir tür | `/yonetim/turler/cozum-ortagi` | [görüntü](ekran/yonetim-tur-ortak-390.jpg) | [görüntü](ekran/yonetim-tur-ortak-1440.jpg) | [görüntü](ekran/yonetim-tur-sahip-390.jpg) | [görüntü](ekran/yonetim-tur-sahip-1440.jpg) |
| Kural sürümü | `/yonetim/turler/cozum-ortagi/kurallar/1` | [görüntü](ekran/yonetim-kural-surumu-ortak-390.jpg) | [görüntü](ekran/yonetim-kural-surumu-ortak-1440.jpg) | [görüntü](ekran/yonetim-kural-surumu-sahip-390.jpg) | [görüntü](ekran/yonetim-kural-surumu-sahip-1440.jpg) |
| Senaryolar | `/yonetim/senaryolar` | [görüntü](ekran/yonetim-senaryolar-ortak-390.jpg) | [görüntü](ekran/yonetim-senaryolar-ortak-1440.jpg) | [görüntü](ekran/yonetim-senaryolar-sahip-390.jpg) | [görüntü](ekran/yonetim-senaryolar-sahip-1440.jpg) |
| Senaryo | `/yonetim/senaryolar/S-0001` | [görüntü](ekran/yonetim-senaryo-ortak-390.jpg) | [görüntü](ekran/yonetim-senaryo-ortak-1440.jpg) | [görüntü](ekran/yonetim-senaryo-sahip-390.jpg) | [görüntü](ekran/yonetim-senaryo-sahip-1440.jpg) |
| Ödeme talepleri | `/yonetim/odemeler` | [görüntü](ekran/yonetim-odemeler-ortak-390.jpg) | [görüntü](ekran/yonetim-odemeler-ortak-1440.jpg) | [görüntü](ekran/yonetim-odemeler-sahip-390.jpg) | [görüntü](ekran/yonetim-odemeler-sahip-1440.jpg) |
| Karlılık | `/yonetim/karlilik` | [görüntü](ekran/yonetim-karlilik-ortak-390.jpg) | [görüntü](ekran/yonetim-karlilik-ortak-1440.jpg) | [görüntü](ekran/yonetim-karlilik-sahip-390.jpg) | [görüntü](ekran/yonetim-karlilik-sahip-1440.jpg) |
| Vergi profilleri | `/yonetim/vergi` | [görüntü](ekran/yonetim-vergi-ortak-390.jpg) | [görüntü](ekran/yonetim-vergi-ortak-1440.jpg) | [görüntü](ekran/yonetim-vergi-sahip-390.jpg) | [görüntü](ekran/yonetim-vergi-sahip-1440.jpg) |
| Giriş | `/giris` | [görüntü](ekran/giris-ortak-390.jpg) | [görüntü](ekran/giris-ortak-1440.jpg) | [görüntü](ekran/giris-sahip-390.jpg) | [görüntü](ekran/giris-sahip-1440.jpg) |
| Yetkiniz yok | `/yetki-yok` | [görüntü](ekran/hata-403-ortak-390.jpg) | [görüntü](ekran/hata-403-ortak-1440.jpg) | [görüntü](ekran/hata-403-sahip-390.jpg) | [görüntü](ekran/hata-403-sahip-1440.jpg) |
| Bir sorun oldu | `/sorun` | [görüntü](ekran/hata-500-ortak-390.jpg) | [görüntü](ekran/hata-500-ortak-1440.jpg) | [görüntü](ekran/hata-500-sahip-390.jpg) | [görüntü](ekran/hata-500-sahip-1440.jpg) |
| İnternet bağlantınız yok | `/baglanti-yok` | [görüntü](ekran/hata-cevrimdisi-ortak-390.jpg) | [görüntü](ekran/hata-cevrimdisi-ortak-1440.jpg) | [görüntü](ekran/hata-cevrimdisi-sahip-390.jpg) | [görüntü](ekran/hata-cevrimdisi-sahip-1440.jpg) |
| Sayfa bulunamadı | `/boyle-bir-sayfa-yok` | [görüntü](ekran/hata-404-ortak-390.jpg) | [görüntü](ekran/hata-404-ortak-1440.jpg) | [görüntü](ekran/hata-404-sahip-390.jpg) | [görüntü](ekran/hata-404-sahip-1440.jpg) |

## Bilinen eksikler

- Bazı API şemaları satır içinde duruyor. Örneğin ödeme dökümü ve belge dosyası böyledir. Bu şemalar ileride adlı bileşen olabilir.
- Eski POST ve DELETE /oturum uçları sözleşmede duruyor. Uyarlayıcılar bu uçları artık kullanmıyor.
- Asistanın kip seçimi ve kapsam düğmeleri katalog parçası değil. Bu parçalar şimdilik asistan klasöründe.
- Ortağın ödeme ekranı ay kapanışı durumunu okumuyor. Ödeme talepleri veri dosyasından geliyor.
- Koşullu kural şemasının bir bölümünü örnek API çalışırken ekliyor. Eklenen ortak türleri bu yüzden koşulda görünüyor.
- Yardım ekranındaki e-posta adresleri örnektir. Gerçek adresler sunucudan ya da ayardan gelmeli.
- Örnek veride Ekim 2026 kapanışı açık başlar. Bu yüzden "Onaylı" ay durumu uçtan uca testte görünmez. Bu durum birim testiyle sınanır.
- Hakediş paketinin önerdiği ek kök şemalar eklenmedi. Örnekler AyOrtagi, SatirTuru ve IlgiliSatir şemalarıdır.
- Ant Design Pro bileşenleri kurulmadı. Bu konu 0001 kararında açık iş olarak duruyor.

## Uygulama nasıl çalıştırılır?

1. Bilgisayarda Node.js kurulu olmalı.
2. Proje klasöründe `npm ci` komutunu çalıştırın.
3. Uygulamayı açmak için `npm run dev` komutunu çalıştırın.
4. Tarayıcıda `http://localhost:5600` adresini açın.
5. Kalite denetimi için `npm run kalite` komutunu çalıştırın.
6. Uçtan uca testler için `npm run test:e2e` komutunu çalıştırın.

Gerçek okurla denenmedi.
