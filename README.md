# CRM

Bu depo satış takibi (CRM) ürününü içerir. Ürün iki parçadır: bir Frappe uygulaması ve bir ön yüz.

## Ürün ne yapar?

- Satış ekibi adayları, fırsatları, kişileri, kurumları ve görevleri takip eder.
- Ekip müşteriye tanıtım e-postası ve fiyat teklifi gönderir. Teklif PDF olarak eklenir.
- Destek ekibi müşteri taleplerini aynı ekranlardan yanıtlar.
- Sunucu satış ortaklarının hakedişini hesaplar. Hakediş, ortağın satıştan kazandığı paydır.
- İşletme sahibi kullanıcıları, rolleri ve ayarları yönetir.

## Depo nasıl düzenlendi?

| Klasör | İçerik |
|---|---|
| `sales_partner_core/` | Frappe uygulaması. Sunucu tarafıdır. |
| `frontend/` | Ön yüz. React ve Ant Design ile yazıldı. |
| `frontend/api/` | Sunucu ile ön yüz arasındaki sözleşme (OpenAPI). |
| `deploy/local/` | Yerel kurulum dosyaları. |
| `docs/SUNUCU.md` | Sunucunun kurulumu ve ayrıntıları. |

Deponun kökü Frappe uygulamasıdır. Bu yüzden `bench get-app` komutu depoyu doğrudan kurar.

## Sunucu neye dayanır?

- Frappe Framework 15 ya da 16.
- Resmî Frappe CRM uygulaması. Aday, fırsat, kişi ve kurum kayıtları bu uygulamanın tablolarında durur.
- Frappe Helpdesk uygulaması. Destek talepleri bu uygulamanın tablolarında durur.

Bu iki uygulama bu depoda yoktur. Kurulum onları ayrıca indirir.

## Nasıl çalıştırılır?

1. Sunucuyu kurun. Adımlar `docs/SUNUCU.md` dosyasındadır.
2. Ön yüzü kurun. Adımlar `frontend/README.md` dosyasındadır.
3. Ön yüz örnek veriyle de açılır. Bunun için sunucu gerekmez.

## Durum

- Sunucu, ön yüzün kullandığı bütün uçları sunar.
- Gmail, Outlook ve takvim bağlantıları gerçek hesapla denenmedi.
- Sunucudaki asistan, açıklama ve süzgeç cevaplarını kurallar üretir. Yapay zekâ modeli yoktur.
- Gerçek Mailgun gönderimi denenmedi.
- Ürün gerçek telefonda denenmedi.

## Testler

- Sunucu: `bench --site <site> run-tests --app sales_partner_core`
- Hakediş hesabı, Frappe olmadan: `python3 -m unittest discover -s sales_partner_core/hakedis -t . -p "test_*.py"`
- Ön yüz: `frontend` klasöründe `npm run kalite`

## Güvenlik açığı bildirimi

Güvenlik açığını herkese açık kayıt olarak yazmayın. GitHub'daki "Security" sekmesinden özel bildirim gönderin.

## Lisans

Bu depodaki kod MIT lisansıyla yayımlanır. Lisans metni `LICENSE` dosyasındadır.

Ürün Frappe CRM ve Frappe Helpdesk ile birlikte çalışır. Bu iki uygulamanın lisansı AGPL-3.0 lisansıdır. O uygulamaları kendi lisanslarına göre kullanın.
