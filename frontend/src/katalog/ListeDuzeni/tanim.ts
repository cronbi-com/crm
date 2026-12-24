import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'liste-duzeni',
  ad: 'ListeDuzeni',
  amac: 'Liste sayfasının başlığını, araçlarını ve kayıtlarını dizer. Kayıtlar ilk ekranda başlar.',
  ozellikler: {
    baslik: 'Ekranın adı.',
    soru: 'Ekranın cevapladığı soru. Özet varsa yalnız ekran okuyucu okur.',
    ozet: 'Listenin kısa özeti. Başlıkla aynı satırda durur.',
    anaEylem: 'Sayfanın tek ana düğmesi: adı ve yaptığı iş.',
    suzgec: 'Arama kutusu ve tek seçimli süzgeçler.',
    onSecim: 'Araç satırının başındaki seçim. Örneğin açık ve tamamlanan görevler.',
    gorunum: 'Görünüm seçimi. Örneğin liste, tablo ve pano.',
    acilanlar: 'Seyrek kullanılan araçlar. Kapalı başlar.',
    children: 'Kayıtlar.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
  },
  telefon:
    'Ekran adını kabuk yazar. Özet düz yazıdır. Araç satırında arama kutusu, ayar düğmesi ve artı düğmesi yan yanadır. Süzgeç ve görünüm ayar düğmesinin altında açılır.',
  masaustu:
    'Birinci satırda ekranın adı, özet ve ana düğme durur. İkinci satırda arama, süzgeçler, görünüm ve seyrek araçlar durur.',
  erisilebilirlik: [
    'Simge düğmelerinin adı vardır ve dokunma alanı en az 44 pikseldir.',
    'Arama kutusunun adı ekran okuyucu için ayrıca yazılıdır.',
    'Açılan bölüm düğmesine bağlıdır. Düğme açık ya da kapalı olduğunu söyler.',
  ],
  ai: {
    anlam: 'Kayıt listesi sayfasının düzeni.',
    eylemler: [],
    uretilebilir: false,
    veriSemasi: {},
    akis: false,
    dugme: 'yok',
  },
};
