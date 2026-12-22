import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'sekmeler',
  ad: 'Sekmeler',
  amac: 'Aynı kaydın farklı bölümlerini sekmelerle gösterir.',
  ozellikler: {
    '...TabsProps': 'Ant Design Tabs özellikleri. Stil özellikleri verilmez.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
  },
  telefon: 'Sekme satırı kendi içinde yana kayar.',
  masaustu: 'Sekme satırı içeriği kadar geniştir.',
  erisilebilirlik: [
    'Görünüm SekmeGrubu ile aynıdır. Köşe yalnız baştadır ve sondadır.',
    'Seçili sekmenin koyu dolgusu yeni sekmeye kayar.',
  ],
  ai: {
    anlam: 'İçerik değiştiren sekmeler.',
    eylemler: [],
    uretilebilir: false,
    veriSemasi: {},
    akis: false,
    dugme: 'yok',
  },
};
