import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'yukleniyor-durumu',
  ad: 'YukleniyorDurumu',
  amac: 'Veri gelirken bekleme durumunu gösterir.',
  ozellikler: {
    metin: 'Görünür metin. Verilmezse "Yükleniyor" yazar.',
    bicim: 'İskeletin biçimi: paragraf, liste, kayit ya da sayfa. Gelecek içeriğin biçimi seçilir.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
  },
  telefon: 'Yazı üstte durur. Altında içeriğe benzeyen iskelet satırları vardır.',
  masaustu: 'Liste ve kayıt biçimi gerçek ızgarayla aynı sütunları açar.',
  erisilebilirlik: [
    'Rolü status olur ve aria-busy taşır.',
    'İskeletin üstünde her zaman yazı vardır.',
    'İskelet süstür ve ekran okuyucudan gizlenir.',
    'Hareket azaltma tercihinde iskelet parıltısı durur.',
  ],
  ai: {
    anlam: 'Veri gelirken içeriğin yerini tutan iskelet.',
    eylemler: [],
    uretilebilir: false,
    veriSemasi: {},
    akis: false,
    dugme: 'yok',
  },
};
