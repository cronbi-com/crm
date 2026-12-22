import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'ai-eylemleri',
  ad: 'AiEylemleri',
  amac: 'Bir tutarın ya da durumun yanında "Açıklayın", "Asistana sorun" ve "Taslak hazırlayın" eylemlerini gösterir.',
  ozellikler: {
    konu: 'Eylemlerin ilgili olduğu şeyin yalın adı. Ekran okuyucu düğmeyle birlikte okur.',
    aciklayin: 'Verilirse "Açıklayın" düğmesi çizilir. Açıklama panelini açar.',
    asistanaSorun: 'Verilirse "Asistana sorun" düğmesi çizilir. Asistanı bu konuyla açar.',
    taslakHazirlayin: 'Verilirse "Taslak hazırlayın" düğmesi çizilir. Taslağı bir insan onaylar.',
    ai: 'Parçanın AI bağlamı.',
  },
  telefon: 'Düğmeler tutarın altında yan yana durur. Sığmazsa alt satıra geçer.',
  masaustu: 'Düğmeler tutarın altında ya da tablo satırının sonunda yan yana durur.',
  erisilebilirlik: [
    'Ana parça AiEylemCubugu\'dur. Bu parça onun "satir" biçimini kullanır.',
    'Her eylem gerçek bir button öğesidir.',
    'Tab ile her eyleme gidilir. Enter ve Space eylemi çalıştırır.',
    'Düğmenin adı konuyu da içerir. Böylece aynı sözlü düğmeler birbirinden ayrılır.',
    'Dokunma alanı en az 44 CSS pikseldir. Yazı en az 16 CSS pikseldir.',
    'Odak çevreleyen halka değil, ortak alt çizgiyle gösterilir.',
  ],
  ai: {
    anlam: 'Bir kaydın yanındaki yapay zekâ eylem düğmeleri.',
    eylemler: [],
    uretilebilir: false,
    veriSemasi: {},
    akis: false,
    dugme: 'yok',
  },
};
