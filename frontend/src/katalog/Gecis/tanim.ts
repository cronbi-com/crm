import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'gecis',
  ad: 'Gecis',
  amac: 'Seçim ya da içerik değişince eski içeriği yumuşakça çıkarır, yenisini yumuşakça sokar.',
  ozellikler: {
    anahtar: 'İçeriğin kimliği. Değişince geçiş oynar.',
    tur: '"panel" yan panel için, "icerik" sayfa içeriği için.',
    children: 'Gösterilen içerik.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
  },
  telefon: 'Aynı hareket. Süreler tokenlardan gelir.',
  masaustu: 'Bölünmüş görünümlerin sağ panelinde kullanılır.',
  erisilebilirlik: [
    'Çıkan içerik ekran okuyucudan gizlidir ve tıklanamaz.',
    'Saydamlık geçişi yoktur. Hareket kaydırma ve kırpmayla olur.',
    'Az hareket tercihinde içerik hemen değişir.',
  ],
  ai: {
    anlam: 'İçerik değişince eski ve yeni içeriği hareketle değiştiren kap.',
    eylemler: [],
    uretilebilir: false,
    veriSemasi: {},
    akis: false,
    dugme: 'yok',
  },
};
