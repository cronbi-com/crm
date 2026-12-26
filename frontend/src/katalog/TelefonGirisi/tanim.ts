import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'telefon-girisi',
  ad: 'TelefonGirisi',
  amac: 'Telefon numarasını ülke koduyla yazdırır. Ülke bayraklı listeden seçilir.',
  ozellikler: {
    value: 'Ülke koduyla telefon. Örneğin "+90 555 000 00 00".',
    onChange: 'Yeni değeri verir. Numara boşsa boş metin gelir.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
  },
  telefon:
    'Ülke ve numara tek çerçevede durur. Ülke düğmesi bayrak, kod ve ok gösterir. Pencere 320 px ekrana sığar.',
  masaustu: 'Aynı görünüm kullanılır. Numara kutusu kalan genişliği alır.',
  erisilebilirlik: [
    'Alanın etiketi numara kutusunu adlandırır. Ülke düğmesi seçili ülkeyi adıyla söyler.',
    'Ülke adla, yabancı adla, kodla ve küçük yazım hatasıyla aranır.',
    'Bayrak süstür. Ülkenin adı ve kodu yazıyla görünür.',
  ],
  ai: {
    anlam: 'Ülke kodlu telefon numarası alanı.',
    eylemler: [],
    uretilebilir: false,
    veriSemasi: {},
    akis: false,
    dugme: 'yok',
  },
};
