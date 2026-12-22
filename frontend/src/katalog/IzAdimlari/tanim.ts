import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'iz-adimlari',
  ad: 'IzAdimlari',
  amac: 'Bir tutarın nasıl hesaplandığını numaralı adımlarla anlatır.',
  ozellikler: {
    adimlar: 'Sunucunun hesap izinden gelen cümleler.',
    baslik: 'Başlık. Varsayılan: "Bu tutar neden bu kadar?"',
    seviye: 'Başlık seviyesi, 2 ya da 3.',
    yuzey: '"kart" ya da "yok". Parça bir kartın içindeyse "yok" seçilir. Kutu içinde kutu olmaz.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
    aiDugmesi:
      'Yanlışsa parça AI düğmesini çizmez. Özellik aynı alana kendi düğmesini koyduysa kullanılır. Varsayılan doğru.',
  },
  telefon:
    'Adımlar zaman çizgisi gibi alt alta durur. Numara soldaki büyük dairede yazar. Tutarlar kalın yazılır. Son adım vurgulu bir sonuç kartında durur.',
  masaustu: 'Aynı numaralı liste kullanılır.',
  erisilebilirlik: [
    'Adımlar ol öğesidir. Ekran okuyucu sırayı okur.',
    'Cümleler sunucudan geldiği gibi yazılır. Parça hesap yapmaz.',
    'Kayıt varsa AI düğmesi başlık satırının sağındadır.',
  ],
  ai: {
    anlam: 'Bir tutarın sunucudaki hesap adımlarını sırayla gösteren liste.',
    eylemler: ['acikla', 'sor', 'rapor'],
    uretilebilir: true,
    veriSemasi: {
      type: 'object',
      additionalProperties: false,
      properties: {
        baslik: {
          type: 'string',
          description: 'Bölümün başlığı.',
        },
        adimlar: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              blok: {
                type: 'string',
                description: 'Hesap bloğunun adı.',
              },
              aciklama: {
                type: 'string',
                description: 'Sunucunun yazdığı cümle.',
              },
              kuralSurumu: {
                type: 'string',
                description: 'Kural sürümü.',
              },
            },
            required: ['blok', 'aciklama'],
          },
        },
      },
      required: ['adimlar'],
    },
    akis: true,
    dugme: 'alan',
  },
};
