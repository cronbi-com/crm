import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'uyari-kutusu',
  ad: 'UyariKutusu',
  amac: 'Dikkat isteyen bir durumu gösterir.',
  ozellikler: {
    baslik: 'Kısa uyarı başlığı.',
    children: 'Ne olduğunu ve ne yapılacağını söyleyen metin.',
    eylem: 'İsteğe bağlı eylem. Örneğin ikincil düğme. Metnin altında durur.',
    yuzey: '"kart" ya da "yok". Kutu bir kartın içindeyse "yok" seçilir. Kutu içinde kutu olmaz.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
    aiDugmesi:
      'Yanlışsa parça AI düğmesini çizmez. Özellik aynı alana kendi düğmesini koyduysa kullanılır. Varsayılan doğru.',
    duyurulur:
      'Yanlışsa kutu kendini duyurmaz. Saran canlı bölge ya da odak duyuruyorsa kullanılır. Varsayılan doğru.',
  },
  telefon: 'Kutu tam genişlikte durur. İkon solda, metin sağda yazar.',
  masaustu: 'Telefonla aynı görünür. Kutu antd Alert bileşeniyle çizilir.',
  erisilebilirlik: [
    'Kutuda "Uyarı" sözü ve uyarı ikonu vardır. Bilgi kutusundan ayrı görünür.',
    'Rolü status olur. Acil olmayan uyarı ekranı kesmez. Bu yüzden alert kullanılmaz.',
    'Renkli kenar çizgisi yoktur. Ayrım zemin tonu, ikon ve sözle yapılır.',
    'Kayıt varsa AI düğmesi "Uyarı" satırının sağındadır. Metin tam genişliktedir.',
  ],
  ai: {
    anlam: 'Dikkat isteyen bir durumu anlatan kutu.',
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
