import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'sayfa-basligi',
  ad: 'SayfaBasligi',
  amac: 'Ekranın adını, cevapladığı soruyu ve asistanın gördüğü kapsamı gösterir.',
  ozellikler: {
    baslik: 'Ekranın adı. Ekranda tek h1 olur.',
    aciklama: 'Ekranın cevapladığı soru. Düz paragraf olarak yazılır.',
    ust: 'Başlığın üstündeki yuva. Örneğin geri bağlantısı.',
    kapsam:
      'Kapsam çubuğu. Varsayılan olarak açıktır. Ekran, ay, seçili kayıt ve süzgeçleri gösterir. Asistan aynı kapsamı görür.',
    kapsamAyi: 'Ekranın gösterdiği ay adreste yoksa verilir. Kapsam çubuğu bu ayı yazar.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
  },
  telefon:
    'Telefon kabuğu ekran adını kendi yapışık satırında yazar. Başlık aynı adı taşıyorsa ekranda ikinci kez çizilmez, h1 sayfada kalır. Soru gövde boyundadır ve kapsam çubuğu tek satırlık yoğun biçimdedir. Başlığı kendi kartında çizen ekran SayfaKapsami parçasıyla aynı kapsam çubuğunu kullanır. Uzun başlık kelime sınırından alt satıra geçer.',
  masaustu: 'Başlık çalışma alanının üstünde durur. Yazı boyutu küçülmez.',
  erisilebilirlik: [
    'Her ekranda yalnız bir h1 vardır. Telefon kabuğunda h1 görünmese de ekran okuyucu onu okur.',
    'Açıklama düz paragraf olarak okunur.',
    'Kapsam çubuğu adı olan bir listedir. Kaldırma düğmeleri klavyeyle açılır.',
    'Yazı boyutu tokenlardan gelir ve ekrana sığdırmak için küçültülmez.',
  ],
  ai: {
    anlam: 'Ekranın adını ve cevapladığı soruyu gösteren başlık.',
    eylemler: [],
    uretilebilir: false,
    veriSemasi: {},
    akis: false,
    dugme: 'yok',
  },
};
