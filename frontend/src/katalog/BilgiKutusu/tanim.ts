import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'bilgi-kutusu',
  ad: 'BilgiKutusu',
  amac: 'Yardımcı bir bilgiyi gösterir.',
  ozellikler: {
    baslik: 'Kısa bilgi başlığı.',
    children: 'Bilgi metni.',
    eylem: 'İsteğe bağlı eylem. Örneğin ikincil düğme. Metnin altında durur.',
    yuzey: '"kart" ya da "yok". Kutu bir kartın içindeyse "yok" seçilir. Kutu içinde kutu olmaz.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
    aiDugmesi:
      'Yanlışsa parça AI düğmesini çizmez. Özellik aynı alana kendi düğmesini koyduysa kullanılır. Varsayılan doğru.',
  },
  telefon: 'Kutu tam genişlikte durur. İkon solda, metin sağda yazar.',
  masaustu: 'Telefonla aynı görünür. Kutu antd Alert bileşeniyle çizilir.',
  erisilebilirlik: [
    'Kutuda "Bilgi" sözü ve bilgi ikonu vardır. Uyarı kutusundan ayrı görünür.',
    'Rolü note olur.',
    'Renkli kenar çizgisi yoktur. Ayrım zemin tonu, ikon ve sözle yapılır.',
    'Kayıt varsa AI düğmesi "Bilgi" satırının sağındadır. Metin tam genişliktedir.',
  ],
  ai: {
    anlam: 'Ekrandaki yardımcı bilgiyi anlatan kutu.',
    eylemler: ['acikla', 'sor', 'rapor'],
    uretilebilir: true,
    veriSemasi: {
      type: 'object',
      additionalProperties: false,
      properties: {
        baslik: {
          type: 'string',
          description: 'Kutunun kısa başlığı.',
        },
        metin: {
          type: 'string',
          description: 'Kutunun yalın açıklama cümlesi.',
        },
        yuzey: {
          enum: ['kart', 'yok'],
        },
      },
      required: ['metin'],
    },
    akis: false,
    dugme: 'alan',
  },
};
