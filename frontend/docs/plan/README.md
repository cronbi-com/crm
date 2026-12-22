# Sales Partner planı

Bu klasör Sales Partner uygulamasının planıdır. Uygulama ortakların hakedişini hesaplar ve yönetir. Murat Bey öder. Ortaklar kazanır.

Plan 18 Kasım 2026 Çarşamba günü yazıldı. Henüz kod yazılmadı.

## Okuma sırası

1. [GAP_ANALIZI.md](GAP_ANALIZI.md): Frappe'de neyin hazır olduğunu ve neyin eksik olduğunu gösterir.
2. [01-ESNEKLIK_MODELI.md](01-ESNEKLIK_MODELI.md): Ortak türleri, kural blokları ve senaryoları anlatır. Bütün plan bu modele dayanır.
3. [02-BACKEND_PLANI.md](02-BACKEND_PLANI.md): Frappe uygulamasını, modülleri, defteri ve yetkiyi anlatır.
4. [03-FRONTEND_PLANI.md](03-FRONTEND_PLANI.md): Ant Design ile yazılacak ön yüzü, adresleri ve görsel dili anlatır.
5. [04-TEST_VE_KALITE_PLANI.md](04-TEST_VE_KALITE_PLANI.md): Test önce ve mobil öncelikli çalışmayı anlatır.
6. [05-SURDURULEBILIRLIK.md](05-SURDURULEBILIRLIK.md): Sistemin yıllarca bakım görmesi için alınan önlemleri anlatır.
7. [06-ENTEGRASYON_PLANI.md](06-ENTEGRASYON_PLANI.md): TradeHub muhasebe uygulaması ve ERPNext ile bağlantıyı anlatır.

## Aşamalar

Her aşama bir öncekinin kabul ölçütü sağlanınca başlar. Her aşamada önce test yazılır.

| Aşama | İş | Kabul ölçütü |
|---|---|---|
| 0 | Depolar, sürekli entegrasyon ve karar kayıtları | Boş uygulama bütün kalite kapılarından geçer. |
| 1 | Saf hesap motoru ve altın kayıt testi | Motor 19ekim simülasyonunu kuruşu kuruşuna aynı hesaplar. |
| 2 | Ortak türleri, tür alanları ve sürümlü kural setleri | Murat Bey kod yazmadan yeni tür ekler. |
| 3 | Olay girişi, hakediş defteri ve ay kapanışı | Simülasyon olaylarla yüklenir ve plan sonucu çıkar. |
| 4 | Yetki, roller ve ağ görünürlüğü | Ortak başka ortağın verisini API ile bile göremez. |
| 5 | Ön yüz kabuğu, tasarım tokenları ve "Bugün" ekranı | 320 pikselde testler ve bir bakış denemesi geçer. |
| 6 | Hakediş, açıklama, ağ ve ödeme ekranları | Ortak "Bu tutar neden bu kadar?" sorusunu yardımsız cevaplar. |
| 7 | Murat Bey ekranları, senaryo ve ay kapanışı | Murat Bey yeni kuralın maliyetini yayından önce görür. |
| 8 | Vergi, ödeme talebi ve ERPNext bağlantısı | Mali müşavir örnek belgeleri onaylar. |
| 9 | Bağlantı takibi | 120 gün önce tıklanan elçi bağlantısı doğru ortağa yazılır. |
| 10 | Yapay zekâ: MCP, Ant Design X ve X Cards | Asistan yalnız taslak hazırlar. Her cevabı kaynak gösterir. |
| 11 | Karlılık | Simülasyon verisinde katkı payı elle hesapla eşleşir. |
| 12 | Eski saha komisyonu aktarımı ve canlıya çıkış | Eski ve yeni toplamlar eşleşir. Geri dönüş bir kez denenir. |

Canlıya çıkışta DevOps mühendisi sunucuyu ve geri dönüşü hazırlar. DevOps mühendisi DNS kaydını yazar. alan adı sorumlusu kaydı GoDaddy'de girer. DevOps mühendisi sonucu doğrular.

## Murat Bey'in kararları

1. Hakediş hangi gün ödenir?
2. İade ya da ayrılmada ödenen hakediş geri alınır mı?
3. K1 kuralı tek ayda mı, ortalamayla mı ölçülür?
4. Ağda kaç seviyeye ödeme yapılır?
5. Kota eşikleri bütün tahsilata göre mi kalacak?
6. Ortakların vergi profilleri nedir? Bu kararı mali müşavirle birlikte verin.
7. Elçi ile çözüm ortağı aynı müşteriye ulaşırsa kim kazanır?

## Ekibin kararları

1. Uygulamanın adı ve depoları ne olacak?
2. Depoların lisansı ne olacak?
3. Ayrı uygulama kararı TradeHub ekibiyle onaylanacak mı?
4. TradeHub muhasebe uygulaması nerede yazılacak?
5. ERPNext canlı sitede kurulu mu?
6. Yazı tipi Outfit mi olacak, yoksa iStoc'un yazı tipi mi?
7. Alan adları ne olacak?

## Eski belgeler

- `arsiv-v1`: Frappe için yazılan ilk plan. Esnekliği yeterince tanımlamadığı için yenilendi.
- `arsiv-openpartner`: OpenPartner için yazılan plan. Çekirdek Frappe seçildiği için bırakıldı.
