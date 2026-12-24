import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'gecis',
  ad: 'Gecis',
  amac: 'Aynı yerde duran içerik değişince eski içeriği hemen kaldırır ve yenisini kısa bir girişle gösterir.',
  ozellikler: {
    anahtar: 'İçeriğin kimliği. Değişince içerik hemen değişir ve yeni içerik girer.',
    children: 'Gösterilen içerik.',
    className: 'Sabit kabın sınıfı. Yüzey bu kapta durur ve içerik değişince kıpırdamaz.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
  },
  telefon: 'Aynı davranış. Süre hareket tokenlarından gelir.',
  masaustu: 'Bölünmüş görünümlerin ayrıntı panelinde kullanılır.',
  erisilebilirlik: [
    'Ekranda aynı anda yalnız bir içerik durur. Eski ve yeni içerik üst üste binmez.',
    'Yeni içerik hemen okunur. Ekran okuyucu ve odak hareketi beklemez.',
    'Az hareket tercihinde içerik hareketsiz değişir.',
  ],
  ai: {
    anlam: 'İçerik değişince eski içeriği hemen kaldıran ve yeni içeriği gösteren kap.',
    eylemler: [],
    uretilebilir: false,
    veriSemasi: {},
    akis: false,
    dugme: 'yok',
  },
};
