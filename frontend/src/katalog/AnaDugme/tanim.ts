import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'ana-dugme',
  ad: 'AnaDugme',
  amac: 'Ekranın tek ana eylemini başlatır.',
  ozellikler: {
    '...ButtonProps': 'Ant Design Button özellikleri. Tür her zaman primary olur.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
  },
  telefon: 'Ekranın altında sabit durabilir. Yazı alt satıra geçebilir.',
  masaustu: 'İçerik genişliğinde durur.',
  erisilebilirlik: [
    'Bir ekranda yalnız bir ana düğme vardır.',
    'Yazı fiille biter. Örneğin "Ayı kapatın".',
    'Yükseklik ve dokunma alanı en az 44 CSS piksel, kaba dokunmada 48 CSS pikseldir.',
    'Yazı en az 16 CSS pikseldir.',
  ],
  ai: {
    anlam: 'Ekranın tek ana eylem düğmesi.',
    eylemler: [],
    uretilebilir: false,
    veriSemasi: {},
    akis: false,
    dugme: 'yok',
  },
};
