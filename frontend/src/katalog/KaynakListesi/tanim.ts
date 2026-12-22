import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'kaynak-listesi',
  ad: 'KaynakListesi',
  amac: 'Bir cevabın dayandığı kayıtları uygulama içi bağlantılarla listeler.',
  ozellikler: {
    kaynaklar: 'Kaynaklar: başlık ve uygulama içi adres. Başka siteye giden adres atılır.',
    baslik: 'Listenin başlığı.',
    aciklama: 'Başlığın altındaki kısa cümle.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
  },
  telefon: 'Bağlantılar alt alta durur. Uzun başlık kelime arasından sarılır.',
  masaustu: 'Aynı görünüm kullanılır.',
  erisilebilirlik: [
    'Ana parça Ant Design X Sources parçasıdır. Özellikler Sources parçasını doğrudan almaz.',
    'Liste hep açıktır. Başlık düğme gibi davranmaz.',
    'Her kaynak gerçek bir bağlantıdır. Dokunma alanı en az token kadardır.',
  ],
  ai: {
    anlam: 'Bir cevabın ya da açıklamanın kaynak listesi.',
    eylemler: [],
    uretilebilir: false,
    veriSemasi: {},
    akis: false,
    dugme: 'yok',
  },
};
