import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'eylem-satiri',
  ad: 'EylemSatiri',
  amac: 'Yan yana duran düğmeleri tek düzende gösterir.',
  ozellikler: {
    eylemler: 'Eylemlerin verisi: tam ad, kısa ad, simge ve yapılacak iş.',
    children: 'Hazır düğmeler. Satır yalnız yerleşimi verir.',
    yer: 'Kaydın üst kartında "kayit", başka yerde "satir".',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
  },
  telefon: 'Düğmeler satırı eşit paylaşır. Kaydın üst kartında simge üstte, kısa ad alttadır.',
  masaustu: 'Her düğme yazısı kadar yer tutar.',
  erisilebilirlik: [
    'Kısa ad görünse de ekran okuyucu tam adı okur.',
    'Her düğmenin dokunma alanı en az 44 CSS pikseldir.',
  ],
  ai: {
    anlam: 'Bir kaydın ya da bölümün eylemleri.',
    eylemler: [],
    uretilebilir: false,
    veriSemasi: {},
    akis: false,
    dugme: 'yok',
  },
};
