import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'karar-karti',
  ad: 'KararKarti',
  amac: 'Karar kuyruğundaki tek bir kararı ve son gününü gösterir.',
  ozellikler: {
    baslik: 'Kararın adı.',
    aciklama: 'Kararı anlatan yalın cümle.',
    neden: 'Kararın neden beklediğini anlatan cümle.',
    baslikKimligi: 'Başlığın kimliği. Düğmeler aria-describedby ile kullanır.',
    tutarCumlesi: 'Tutarı anlatan cümle.',
    sonTarih: 'YYYY-AA-GG biçiminde son gün.',
    eylem: 'Tek ana eylem yuvası.',
    durum: 'bekliyor, gecikti ya da tamamlandi.',
    seviye: 'Başlık seviyesi, 2 ya da 3.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
    aiDugmesi:
      'Yanlışsa parça AI düğmesini çizmez. Özellik aynı alana kendi düğmesini koyduysa kullanılır. Varsayılan doğru.',
  },
  telefon: 'Kart tam genişliktedir. Eylem en altta durur.',
  masaustu: 'Kart kuyruk sütununun genişliğini alır.',
  erisilebilirlik: [
    'Kart article öğesidir. Adını başlığından alır.',
    'Karttaki düğmeler aria-describedby ile kartın başlığını gösterir.',
    'Durum yalnız renkle değil, yazıyla da verilir.',
    'Renkli kenar çizgisi kullanılmaz.',
    'Kayıt varsa AI düğmesi başlık satırının sağ üstündedir. Durum dar ekranda başlığın altına iner.',
  ],
  ai: {
    anlam: 'Karar kuyruğundaki tek bir kararı ve son gününü gösteren kart.',
    eylemler: ['acikla', 'sor', 'rapor'],
    uretilebilir: true,
    veriSemasi: {
      type: 'object',
      additionalProperties: false,
      properties: {
        baslik: {
          type: 'string',
          description: 'Kararın adı.',
        },
        aciklama: {
          type: 'string',
          description: 'Kararı anlatan cümle.',
        },
        neden: {
          type: 'string',
          description: 'Kararın neden beklediği.',
        },
        tutarCumlesi: {
          type: 'string',
          description: 'Tutarı anlatan cümle. Tutar sunucudan gelir.',
        },
        sonTarih: {
          type: 'string',
          pattern: '^\\d{4}-\\d{2}-\\d{2}$',
          description: 'Son gün.',
        },
        durum: {
          enum: ['bekliyor', 'gecikti', 'tamamlandi'],
        },
      },
      required: ['baslik', 'aciklama'],
    },
    akis: false,
    dugme: 'alan',
  },
};
