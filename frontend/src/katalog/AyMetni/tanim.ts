import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'ay-metni',
  ad: 'AyMetni',
  amac: 'Ayı ay adı ve yılla yazar.',
  ozellikler: {
    deger: 'YYYY-AA biçiminde ay.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
  },
  telefon: 'Satır içinde düz metindir.',
  masaustu: 'Satır içinde düz metindir.',
  erisilebilirlik: [
    'time öğesi makine için dateTime değerini taşır.',
    'Parça kendi AI düğmesini çizmez. İçinde durduğu alanın düğmesi onu da kapsar.',
  ],
  ai: {
    anlam: 'Bir ayı "Kasım 2026" biçiminde yazan metin.',
    eylemler: [],
    uretilebilir: true,
    veriSemasi: {
      type: 'object',
      additionalProperties: false,
      properties: {
        deger: {
          type: 'string',
          pattern: '^\\d{4}-\\d{2}$',
        },
      },
      required: ['deger'],
    },
    akis: false,
    dugme: 'satirIci',
  },
};
