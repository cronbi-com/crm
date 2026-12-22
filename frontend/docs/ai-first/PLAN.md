# AI-first plan: PoC'den ölçek düzeyine

Bu plan üç araştırma raporunu birleştirir:

- [R1: Ant Design X envanteri](arastirma/R1-ant-design-x.md)
- [R2: Ekran ve parça haritası](arastirma/R2-ekran-haritasi.md)
- [R3: Ölçek mimarisi](arastirma/R3-olcek-mimarisi.md)

Planı 19 Kasım 2026 Perşembe günü proje sahibinin isteğiyle yazdık. İstek şuydu: "Her yer, her şey AI olacak. AI first olacak."

## Değişmeyen kurallar

1. Tutarları ve açıklamaları sunucunun hesap izi verir. Yapay zekâ tutar ya da açıklama üretmez.
2. Örnek veri ve örnek asistan her zaman "Örnek" diye yazılır. Sahte ilerleme gösterilmez.
3. Para ve kural işlemlerini her zaman bir insan onaylar. Para işlemleri şunlardır:
   - ödeme onayı,
   - ödeme bekletme,
   - toplu onay,
   - ay kapanışı,
   - kural yayımlama.
4. Asistan yalnız onaylı katalog parçalarını çizer. Asistan JSX, HTML ya da CSS üretmez.
5. Asistan yalnız kullanıcının yetkili olduğu bölümü, bloğu ve alanı görür. Yetkiyi sunucu denetler.
6. Modelin iç düşüncesi ekranda gösterilmez. Bu yüzden Ant Design X `Think` kullanılmaz.
7. Ekranda yalnız gerçek araç adımları gösterilir. Bunun için `ThoughtChain` kullanılır.
8. Hareket tokenları, kutu içinde kutu yasağı ve eş merkezli yarıçap kuralları geçerlidir. Ant Design X'in `typing`, `fadeIn` ve `blink` efektleri kullanılmaz.

## Sahibin kararını bekleyen sorular

Sahip karar verene kadar güvenli varsayılanlarla ilerliyoruz.

| Soru | Şimdilik varsayılan |
|---|---|
| `x-sdk` ve `x-markdown` paketleri eklensin mi? | Eklenmez. Akışı kendi bağlantı parçamız `fetch` akışıyla yapar. |
| Hangi işlemler para işlemi sayılır? | Yukarıdaki 3. kuraldaki liste. |
| Konuşmalar sunucuda saklanır mı? | Evet. Şimdilik örnek sunucu saklar. |
| Fatura okuma kapsamda mı? | Hayır, şimdilik kapsam dışında. |
| Sıradaki adım önerilerini kim belirler? | Sunucudaki kurallar belirler. |

## 1. aşama: şimdi uygulanan

| İş | Ne yapar | Ant Design X parçası |
|---|---|---|
| A1 Asistan bağlantısı 2. sürüm | Her çalışmanın bir kimliği olur. Olaylar sıra numarasıyla akış hâlinde gelir. Gerçek araç adımları zaman çizelgesinde görünür. x-card kataloğuna yalnız izin verilen kimlikler girer. | `Bubble.List`, `ThoughtChain`, `Sender`, `XCard` |
| A2 "Bu neden böyle?" | Her tutarın ve her durumun yanında bir açıklama düğmesi vardır. Açıklama sunucunun hesap izinden gelir. Kaynak kayıtlar da gösterilir. | `Actions`, `Sources`, `ThoughtChain` |
| A3 Düz cümleyle süzgeç | "Geçen ay pasif olan çözüm ortakları" gibi bir cümle adres süzgecine dönüşür. Geri düğmesi süzgeci geri alır. Yazarken öneriler çıkar. | `Sender`, `Suggestion` |
| A4 Asistan taslağı ve insan onayı | Asistan bir karar ya da kural değişikliği taslağı hazırlar. Taslak önce ve sonra hâliyle görünür. Onayı bir insan verir. | `XCard` (`taslak-degisiklik`), `Actions` |
| B1 Tek Bugün sayfası | Özet ile Bugün birleşir. Kişi yalnız yetkili olduğu bölümü, bloğu ve alanı görür. | `Prompts`, `Welcome` |

## 2. aşama: sunucu kalıcılığı

Bu aşamada çalışmalar, olay günlüğü, kararlar ve taslak sürümleri Frappe'de saklanır. Bu aşamada da model yoktur.

Kabul ölçütü şudur: Sayfa yenilense de bir çalışma kaldığı yerden sürer.

## 3. aşama: gerçek ajan

Gerçek ajan MCP araçlarını kullanır. Cevaplar akış hâlinde gelir. Maliyet ve kullanım sınırı vardır.

Kabul ölçütü şudur: Bütün araç adımları kayıt günlüğünde görünür.

## 4. aşama: ölçek

Bu aşamada şunlar yapılır:

- A2UI 1.0'a geçilir.
- Bütün yüzeyler tek kart kataloğunu kullanır.
- Birden fazla müşteri şirket aynı sistemi kullanır.
- Dış MCP bağlantıları kurulur.
- Arayüz olayları izleme sistemine gönderilir.
