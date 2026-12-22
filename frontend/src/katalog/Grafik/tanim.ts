import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'grafik',
  ad: 'Grafik',
  amac: 'Sunucu verisini çubuk, çizgi, halka ya da huni grafiği olarak gösterir.',
  ozellikler: {
    ozet: 'Grafiğin söylediği şeyin düz cümlesi. Zorunludur.',
    secenek: 'ECharts seçeneği. Renk verilmez, renkler tokenlardan gelir.',
    yukseklik: 'CSS piksel. Varsayılan 240.',
    children: 'Aynı verinin metin hali.',
    yuzey: '"kart" ya da "yok". Grafik bir kartın içindeyse "yok" seçilir. Kutu içinde kutu olmaz.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
    aiDugmesi:
      'Yanlışsa parça AI düğmesini çizmez. Özellik aynı alana kendi düğmesini koyduysa kullanılır. Varsayılan doğru.',
  },
  telefon: 'Tam genişlikte durur. Yükseklik 240 CSS pikseldir. Yazılar en az 14 CSS pikseldir.',
  masaustu: 'Kapsayıcının genişliğini alır.',
  erisilebilirlik: [
    'Grafik çizimi ekran okuyucudan gizlidir. Bilgi özet cümlesinde ve metin halindedir.',
    'ECharts motoru yalnız grafik ekrana gelince indirilir.',
    'Renk tek başına anlam taşımaz. Her değerin yazılı karşılığı vardır.',
    'Kayıt varsa AI düğmesi özet cümlesinin sağındadır.',
  ],
  ai: {
    anlam: 'Sayıları görsel olarak gösteren grafik. Asıl bilgi özet cümlesindedir.',
    eylemler: ['acikla', 'sor', 'rapor'],
    uretilebilir: false,
    veriSemasi: {},
    akis: false,
    dugme: 'alan',
  },
};
