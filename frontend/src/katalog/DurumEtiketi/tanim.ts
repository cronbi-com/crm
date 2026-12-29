import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'durum-etiketi',
  ad: 'DurumEtiketi',
  amac: 'Bir kaydın durumunu kısa bir sözle gösterir.',
  ozellikler: {
    durum:
      'bekliyor, odendi, iptal, taslak, onayli, on-kapanis, acik, kapandi, uyari, bagli-degil, kurulmadi ya da kayit.',
    metin: 'Varsayılan söz yerine kullanılır.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
  },
  telefon: 'Hap biçiminde satırın içinde durur. Uzun söz alt satıra geçer.',
  masaustu: 'Tablo hücresinde durur.',
  erisilebilirlik: [
    'Durum ikon ve sözle gösterilir. Yalnız renge dayanmaz.',
    'Yazı en az 14 CSS pikseldir. Zemin ve yazı en az 7:1 kontrastlıdır.',
    'İkon ekran okuyucudan gizlenir. Söz okunur.',
    'Parça kendi AI düğmesini çizmez. İçinde durduğu alanın düğmesi onu da kapsar.',
  ],
  ai: {
    anlam: 'Bir kaydın durumunu ikon ve sözle gösteren etiket.',
    eylemler: ['acikla', 'sor', 'rapor'],
    uretilebilir: true,
    veriSemasi: {
      type: 'object',
      additionalProperties: false,
      properties: {
        durum: {
          enum: [
            'bekliyor',
            'odendi',
            'iptal',
            'taslak',
            'onayli',
            'on-kapanis',
            'acik',
            'kapandi',
            'uyari',
            'bagli-degil',
            'kurulmadi',
            'kayit',
          ],
        },
        metin: {
          type: 'string',
          description: 'Varsayılan söz yerine kullanılır.',
        },
      },
      required: ['durum'],
    },
    akis: false,
    dugme: 'satirIci',
  },
};
