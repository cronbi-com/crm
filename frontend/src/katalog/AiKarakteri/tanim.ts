import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'ai-karakteri',
  ad: 'AiKarakteri',
  amac: 'Yapay zekânın sarı dairedeki hareketli robot yüzüdür. Asistan çubuğu ve AI düğmesi bunu kullanır.',
  ozellikler: {
    boyut: '"kucuk" AI düğmesinde, "orta" asistan çubuğunda ve karşılamada kullanılır.',
    bakis: 'Gözlerin baktığı yön: "sag" ya da "asagi".',
    bakiyor: 'Doğruysa gözler sürekli bakış yönüne bakar. Örneğin asistan düşünürken.',
    dikkat:
      'Doğruysa orta boy karakter sayfa açıldıktan sonraki 5 saniyede en çok üç dikkat hareketi yapar. Sonra dinlenir. Üzerine gelince yeniden bir kez hareket eder.',
    className: 'Dışarıdan eklenen sınıf. Örneğin AI düğmesinin üzerine gelme gölgesi.',
    ai: 'AI bağlamı. Karakter süstür. Genelde boş kalır.',
  },
  telefon: 'Sarı daire. Küçük boy 32, orta boy 44 CSS pikseldir.',
  masaustu: 'Telefondakiyle aynıdır. Daire düğmenin ya da çubuğun içinde durur.',
  erisilebilirlik: [
    'Karakter süstür. Ekran okuyucudan gizlenir. Düğmenin adı ayrıca yazılır.',
    'Az hareket tercihinde yüz durağandır ve dikkat hareketi oynamaz.',
    'Dikkat hareketleri yanıp sönme değildir. Saniyede üç kezden az değişir.',
    'Hareket kendiliğinden sürekli sürmez (WCAG 2.2.2). Kendiliğinden hareket yalnız sayfa açıldıktan sonraki 5 saniyededir.',
    'Dinlenen karakter yalnız üzerine gelince ya da klavye odağı gelince yeniden canlanır.',
    'Küçük karakter hiç kendiliğinden hareket etmez. Yalnız düğmesinin üzerine gelince canlanır.',
  ],
  ai: {
    anlam: 'Yapay zekânın görünen yüzü. Bir kayıt göstermez.',
    eylemler: [],
    uretilebilir: false,
    veriSemasi: {},
    akis: false,
    dugme: 'yok',
  },
};
