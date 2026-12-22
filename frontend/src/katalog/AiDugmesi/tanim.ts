import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'ai-dugmesi',
  ad: 'AiDugmesi',
  amac: 'Bir kaydın yapay zekâ girişidir. Basınca üçlü eylem çubuğu açılır: açıklama, soru ve rapor.',
  ozellikler: {
    ai: 'Kaydın AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler. Kayıt yoksa düğme çizilmez.',
    yer: '"serbest", "baslik" ya da "satir". Yerleşimi ana parça verir. Varsayılan "serbest".',
    className: 'Yerleşim için dışarıdan eklenen sınıf.',
  },
  telefon:
    'Küçük sarı daire. Dokunma alanı 48 CSS pikseldir. Basınca eylemler alttan açılan sayfada yan yana çıkar. Alanda başlık satırının sağında durur. Satırda satırın sonunda durur.',
  masaustu:
    'Küçük sarı daire. Dokunma alanı 44 CSS pikseldir. Basınca eylemler düğmenin yanında hap çubukta çıkar. Tabloda son hücrede durur.',
  erisilebilirlik: [
    'Gerçek bir düğmedir. Tab ile gelinir. Enter ve Space çubuğu açar.',
    'Erişilebilir adı "Yapay zekâ eylemleri" ve kaydın adıdır.',
    'Çubuk açıkken düğme aria-expanded taşır. Odak çubuğa geçer.',
    'Escape çubuğu kapatır. Odak düğmeye geri döner.',
    'Robot yüzü süstür. Ekran okuyucu görmez.',
    'Düğme akışın içindedir. Metnin üstüne binmez. Dokunma alanı yalnız dikeyde taşar.',
    'Alan ve satır parçaları düğmeyi kendisi çizer: aiAlani, AiBaslikSatiri ya da yer="satir".',
  ],
  ai: {
    anlam: 'Bir kaydın yapay zekâ eylemlerini açan düğme.',
    eylemler: ['acikla', 'sor', 'rapor'],
    uretilebilir: false,
    veriSemasi: {},
    akis: false,
    dugme: 'yok',
  },
};
