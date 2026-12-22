import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'tarih-metni',
  ad: 'TarihMetni',
  amac: 'Tarihi gün, ay adı, yıl ve gün adıyla yazar.',
  ozellikler: {
    deger: 'YYYY-AA-GG biçiminde tarih.',
    gunu: 'Doğruysa sona "günü" eklenir.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
  },
  telefon: 'Satır içinde düz metindir.',
  masaustu: 'Satır içinde düz metindir.',
  erisilebilirlik: [
    'time öğesi makine için dateTime değerini taşır.',
    'Parça kendi AI düğmesini çizmez. İçinde durduğu alanın düğmesi onu da kapsar.',
  ],
  ai: {
    anlam: 'Bir günü "30 Kasım 2026 Pazartesi" biçiminde yazan metin.',
    eylemler: [],
    uretilebilir: true,
    veriSemasi: {
      type: 'object',
      additionalProperties: false,
      properties: {
        deger: {
          type: 'string',
          pattern: '^\\d{4}-\\d{2}-\\d{2}$',
          description: 'Gösterilecek gün.',
        },
        gunu: {
          type: 'boolean',
        },
      },
      required: ['deger'],
    },
    akis: false,
    dugme: 'satirIci',
  },
};
