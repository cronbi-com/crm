import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'numarali-adimlar',
  ad: 'NumaraliAdimlar',
  amac: 'Sıralı işleri numaralı adımlar olarak gösterir.',
  ozellikler: {
    adimlar: 'Adım listesi. Her adımda bir iş ve isteğe bağlı durum vardır.',
    baslik: 'Listenin adı. Örneğin "Yapılacaklar".',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
    aiDugmesi:
      'Yanlışsa parça AI düğmesini çizmez. Özellik aynı alana kendi düğmesini koyduysa kullanılır. Varsayılan doğru.',
  },
  telefon: 'Adımlar alt alta durur. Numara soldaki dairede yazar. İş metni sağda durur.',
  masaustu: 'Telefonla aynı görünür. Metin satırı okunur genişlikte kalır.',
  erisilebilirlik: [
    'Liste ol öğesidir. Numara görünür metindir.',
    'Yapılan adımda ikon ve "Yapıldı" sözü vardır. Durum yalnız renkle gösterilmez.',
    'Başlık verilirse liste bu başlıkla adlandırılır.',
    'Kayıt varsa AI düğmesi başlığın sağındadır. Başlık yoksa listenin üstünde sağdadır.',
  ],
  ai: {
    anlam: 'Sıralı işleri numaralı adımlarla gösteren liste.',
    eylemler: ['acikla', 'sor', 'rapor'],
    uretilebilir: true,
    veriSemasi: {
      type: 'object',
      additionalProperties: false,
      properties: {
        baslik: {
          type: 'string',
          description: 'Listenin başlığı.',
        },
        adimlar: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              metin: {
                type: 'string',
                description: 'Fiille biten tek iş.',
              },
              durum: {
                enum: ['yapildi', 'siradaki', 'bekliyor'],
              },
            },
            required: ['metin'],
          },
        },
      },
      required: ['adimlar'],
    },
    akis: true,
    dugme: 'alan',
  },
};
