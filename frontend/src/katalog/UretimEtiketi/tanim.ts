import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'uretim-etiketi',
  ad: 'UretimEtiketi',
  amac: 'Bir bilgiyi kimin ürettiğini ve verinin zamanını söyler. Kurallar, yapay zekâ ya da örnek veri.',
  ozellikler: {
    uretim: 'kural, yapay-zeka ya da ornek. Söz buna göre seçilir.',
    veriZamani: 'Verinin zamanı. Gün, ay adı, yıl, gün adı ve saat olarak yazılır.',
    ai: 'AI bağlamı. Etiket bir kayıt göstermez. Genelde boş kalır.',
  },
  telefon: 'Satır içinde durur. Zaman sığmazsa alt satıra geçer.',
  masaustu: 'Satır içinde durur. Bölümün altında ya da başlığın yanında kullanılır.',
  erisilebilirlik: [
    'Üç biçim ikon, söz ve renkle ayrılır. Yalnız renge dayanmaz.',
    'İkon ekran okuyucudan gizlenir. Söz okunur.',
    'Yazı en az 14 CSS pikseldir.',
  ],
  ai: {
    anlam:
      'Bir bilginin kaynağını söyleyen etiket: kurallar hesapladı, yapay zekâ yazdı ya da örnek veri.',
    eylemler: [],
    uretilebilir: true,
    veriSemasi: {
      type: 'object',
      additionalProperties: false,
      properties: {
        uretim: { enum: ['kural', 'yapay-zeka', 'ornek'] },
        veriZamani: {
          type: 'string',
          description: 'ISO tarih ya da tarih saat. Örnek: 2026-11-19T02:10:00.',
        },
      },
      required: ['uretim'],
    },
    akis: false,
    dugme: 'yok',
  },
};
