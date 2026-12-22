import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'veri-gorunumu',
  ad: 'VeriGorunumu',
  amac: 'Aynı veriyi telefonda satır listesiyle, masaüstünde tabloyla gösterir.',
  ozellikler: {
    model: 'Sütunlar, satırlar, satır anahtarı ve isteğe bağlı satır bağlantısı.',
    baslik: 'Listenin ya da tablonun erişilebilir adı.',
    yuzey:
      '"kart" ya da "yok". Görünüm bir kartın içindeyse "yok" seçilir. Kutu içinde kutu olmaz.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
    satirAi: 'Her satırın AI bağlamını veren işlev. Her satır kendi kaydıdır.',
    aiDugmesi:
      'Yanlışsa satırlar AI düğmesini çizmez. Görünüm bu kararı tabloya ya da listeye aktarır.',
  },
  telefon: '1024 px altında SatirListesi gösterir. Tablo göstermez.',
  masaustu: '1024 px ve üstünde VeriTablosu gösterir.',
  erisilebilirlik: [
    'İki görünüm aynı veriyi ve aynı adı kullanır.',
    'Görünüm ekran genişliği değişince kendiliğinden değişir.',
    'Her satırın AI düğmesi iki görünümde de satırın sonundadır.',
  ],
  ai: {
    anlam: 'Kayıtları telefonda satır listesi, masaüstünde tablo olarak gösteren görünüm.',
    eylemler: ['acikla', 'sor', 'rapor'],
    uretilebilir: false,
    veriSemasi: {},
    akis: true,
    dugme: 'aktar',
  },
};
