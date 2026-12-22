import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'akilli-suzgec',
  ad: 'AkilliSuzgec',
  amac: 'Düz bir cümleyi listenin adres süzgecine çevirir.',
  ozellikler: {
    izinliAnahtarlar: 'Ekranın süzgeç anahtarları. Başka anahtar adrese yazılmaz.',
    dogrula: 'Ekranın adres doğrulayıcısı. Yanlış değeri atar.',
    mevcut: 'Adresin şu anki arama değerleri.',
    oneriler: 'Sunucunun örnek cümleleri. Aşağı ok ya da boş kutuya dokunmak listeyi açar.',
    cozumle: 'Cümleyi sunucuya gönderen işlev. Sözleşme C4.',
    uygula: 'Yeni süzgeci normal gezinmeyle adrese yazar.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
  },
  telefon: 'Kutu tam genişliktedir. Etiketler alt alta sarılır. Gönder düğmesi 44 px olur.',
  masaustu: 'Aynı görünüm kullanılır. Kutu süzgeç çubuğunun genişliğini alır.',
  erisilebilirlik: [
    'Kutunun görünür bir etiketi ve ipucu cümlesi vardır.',
    'Aşağı ok önerileri açar. Oklar öneri değiştirir. Enter seçer, Escape kapatır.',
    'Sonuç alanı role="status" ve aria-busy taşır. Bekleme sırasında sahte ilerleme yoktur.',
    'Her etiketin kaldırma düğmesi klavyeyle kullanılır ve adını söyler.',
    'Süzgeç geçmişe eklenir. Geri düğmesi süzgeci geri alır.',
  ],
  ai: {
    anlam: 'Kullanıcının düz cümlesini liste süzgecine çeviren arama alanı.',
    eylemler: [],
    uretilebilir: false,
    veriSemasi: {},
    akis: false,
    dugme: 'yok',
  },
};
