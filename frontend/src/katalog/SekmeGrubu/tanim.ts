import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'sekme-grubu',
  ad: 'SekmeGrubu',
  amac: 'Birkaç seçenekten birini seçtirir. Süzgeç, görünüm ve durum seçimleri bu parçadır.',
  ozellikler: {
    '...SegmentedProps': 'Ant Design Segmented özellikleri. Stil özellikleri verilmez.',
    blok: 'Doğruysa grup tam genişliktedir.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
  },
  telefon: 'Gerekirse tam genişlikte durur. Her düğme en az 44 CSS piksel yüksektir.',
  masaustu: 'İçeriği kadar geniştir.',
  erisilebilirlik: [
    'Köşe yalnız grubun başında ve sonundadır. Ortadaki düğmelerde köşe yoktur.',
    'Seçili düğme koyu zeminde açık yazıyla durur. Seçim değişince dolgu yeni düğmeye kayar.',
    'Az hareket tercihinde kayma olmaz.',
    'Özellikler bu parçaya stil vermez. Tasarım tek dosyadan gelir.',
  ],
  ai: {
    anlam: 'Görünümler arasında seçim yapan düğme grubu.',
    eylemler: [],
    uretilebilir: false,
    veriSemasi: {},
    akis: false,
    dugme: 'yok',
  },
};
