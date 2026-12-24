import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'markali-secim',
  ad: 'MarkaliSecim',
  amac: 'Markalı açılır listeyle tek bir seçenek seçtirir.',
  ozellikler: {
    etiket: 'Görünür etiket. Zorunludur.',
    kisaEtiket:
      'Kutunun içinde yazan kısa ad. Verilirse etiket üstte çizilmez, kutu tek satır yer tutar.',
    options: 'Seçenekler. Ant Design Select ile aynıdır.',
    onChange: 'Seçim değişince çağrılır.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
  },
  telefon:
    'Etiket üstte, kutu tam genişliktedir. Kutu en az 44 px yüksekliğindedir. Açılan liste yapışık çubukların arasındaki boş yere sığar, kendi kutusunu örtmez ve ekrandan taşmaz. Fazla seçenek listenin içinde kayar.',
  masaustu: 'Aynı görünüm kullanılır. Kutu kapsayıcının genişliğini alır.',
  erisilebilirlik: [
    'İşletim sisteminin açılır listesi kullanılmaz.',
    'Etiket label ve aria-labelledby ile kutuya bağlıdır.',
    'Enter, Boşluk ve aşağı ok listeyi açar. Oklar seçeneği değiştirir.',
  ],
  ai: {
    anlam: 'Etiketli, markalı seçim kutusu.',
    eylemler: [],
    uretilebilir: false,
    veriSemasi: {},
    akis: false,
    dugme: 'yok',
  },
};
