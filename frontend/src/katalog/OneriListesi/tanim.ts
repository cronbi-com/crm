import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'oneri-listesi',
  ad: 'OneriListesi',
  amac: 'Hazır soruları ve sonraki en iyi adımları gösterir. Her önerinin nedeni yazar.',
  ozellikler: {
    oneriler: 'Öneriler: kimlik, metin, neden ve tür. Tür ikonu seçer.',
    sec: 'Bir öneri seçilince çağrılır. Parça işi kendisi yapmaz.',
    etiket: 'Listenin erişilebilir adı.',
    yon: '"yatay" yan yana sarar. "dikey" alt alta dizer.',
    bekliyor: 'Doğruysa öneriler geçici olarak seçilemez.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
  },
  telefon: 'Öğeler tam genişlikte alt alta durur. Neden cümlesi metnin altındadır.',
  masaustu: 'Öğeler yan yana sarılır. Her öğe en az 15rem genişliktedir.',
  erisilebilirlik: [
    'Ana parça Ant Design X Prompts parçasıdır. Özellikler Prompts parçasını doğrudan almaz.',
    'Her öneri gerçek bir button öğesidir. Tab, Enter ve Space çalışır.',
    'Liste role="group" ve görünmez bir adla okunur.',
    'Neden cümlesi düğmenin adına girer. Ekran okuyucu nedeni de okur.',
    'İkon süstür ve aria-hidden taşır. Türü metin ve neden anlatır.',
  ],
  ai: {
    anlam: 'Kurala dayalı sonraki adım önerilerinin listesi.',
    eylemler: [],
    uretilebilir: false,
    veriSemasi: {},
    akis: false,
    dugme: 'yok',
  },
};
