import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'secim-dugmesi',
  ad: 'SecimDugmesi',
  amac: 'Seçenek listesini açar.',
  ozellikler: {
    '...ButtonProps': 'Ant Design Button özellikleri. Tür ve simge değişmez.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
  },
  telefon: 'Yazı solda, aşağı ok sağdadır. Liste alttan açılır.',
  masaustu: 'İçerik genişliğinde durur. Liste pencerede açılır.',
  erisilebilirlik: [
    'Ekran okuyucu düğmenin pencere açtığını söyler.',
    'Yükseklik ve dokunma alanı en az 44 CSS pikseldir.',
  ],
  ai: {
    anlam: 'Seçenek listesini açan düğme.',
    eylemler: [],
    uretilebilir: false,
    veriSemasi: {},
    akis: false,
    dugme: 'yok',
  },
};
