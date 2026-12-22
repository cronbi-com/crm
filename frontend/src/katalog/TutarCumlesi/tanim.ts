import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'tutar-cumlesi',
  ad: 'TutarCumlesi',
  amac: 'Tutarı her zaman bir cümlenin içinde gösterir.',
  ozellikler: {
    deger: 'Sunucudan gelen tutar. Burada hesap yapılmaz.',
    kalip: 'Tam cümle. Tutarın yeri {{tutar}} ile gösterilir.',
    vurgu: 'Tutar kalın yazılsın mı? Varsayılan: evet.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
  },
  telefon: 'Cümle kelime sınırından alt satıra geçer. Tutar bölünmez.',
  masaustu: 'Cümle akış içinde durur. Tutar kalın yazılır.',
  erisilebilirlik: [
    'Tutar tek başına yazılmaz. Ekran okuyucu tam cümleyi okur.',
    'Tutar Türkçe biçimle yazılır. Örneğin 12.450 ₺.',
    'Parça kendi AI düğmesini çizmez. İçinde durduğu alanın düğmesi onu da kapsar.',
  ],
  ai: {
    anlam: 'Sunucudan gelen bir tutarı tam cümle içinde gösteren metin.',
    eylemler: ['acikla', 'sor', 'rapor'],
    uretilebilir: true,
    veriSemasi: {
      type: 'object',
      additionalProperties: false,
      properties: {
        deger: {
          type: 'number',
          description: 'Sunucudan gelen tutar. Asistan tutar üretmez.',
        },
        kalip: {
          type: 'string',
          pattern: '\\{\\{tutar\\}\\}',
        },
        vurgu: {
          type: 'boolean',
        },
      },
      required: ['deger', 'kalip'],
    },
    akis: false,
    dugme: 'satirIci',
  },
};
