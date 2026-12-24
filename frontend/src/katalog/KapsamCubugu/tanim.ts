import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'kapsam-cubugu',
  ad: 'KapsamCubugu',
  amac: 'Ekranın, ayın, seçili kaydın ve süzgeçlerin kısa listesini gösterir. Asistan aynı kapsamı görür.',
  ozellikler: {
    parcalar: 'Kapsam parçaları: ekran, ay, kayıt ve süzgeç. Her parçanın kısa bir sözü vardır.',
    kaldir: 'Kaldırma düğmesi bunu çağırır. Ekran yeni adresi geçmişe ekler.',
    yogun:
      'Yoğun biçim. Telefon kabuğunda çubuk tek satırlık düz yazıdır. Kaldırılabilen parça hap olarak kalır.',
    ai: 'AI bağlamı. Çubuk bir kayıt göstermez. Genelde boş kalır.',
  },
  telefon:
    'Telefon kabuğunda yoğun biçimdedir: başlığın altında tek satırlık düz yazı. Satır dolarsa parçalar alt satıra geçer. Yazı küçülmez.',
  masaustu: 'Başlığın altında tek satırda durur. Satır dolarsa parçalar alt satıra geçer.',
  erisilebilirlik: [
    'Parçalar bir listedir. Liste adı ekran okuyucuya okunur.',
    'Her parçanın türü ikonla ve sözle ayrılır. Yalnız renge dayanmaz.',
    'Kaldırma düğmesinin adı parçanın sözünü söyler. Dokunma alanı en az 44 pikseldir.',
    'Yazı en az 14 CSS pikseldir.',
  ],
  ai: {
    anlam: 'Asistanın gördüğü ekran kapsamını gösteren çubuk: ekran, ay, kayıt ve süzgeçler.',
    eylemler: [],
    uretilebilir: false,
    veriSemasi: {},
    akis: false,
    dugme: 'yok',
  },
};
