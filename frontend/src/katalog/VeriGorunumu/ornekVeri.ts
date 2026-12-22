import type { VeriModeli } from './model';

export interface OrnekOdul {
  kimlik: string;
  ad: string;
  tutar: string;
  tarih: string;
  durum: string;
  aciklama: string;
}

/** Testlerde ve örneklerde kullanılan gerçekçi satırlar. */
export const ORNEK_ODULLER: OrnekOdul[] = [
  {
    kimlik: 'istoc-cozum-01',
    ad: 'Mevcut müşteri tavsiye ödülü',
    tutar: '6.620 ₺',
    tarih: '30 Kasım 2026 Pazartesi',
    durum: 'Ödendi',
    aciklama: 'Yılmaz Tekstil kasım ayında 22.068 ₺ ödedi. Bu tutar oradan geldi.',
  },
  {
    kimlik: 'istoc-cozum-02',
    ad: 'Yeni mağaza açılış ödülü',
    tutar: '1.250 ₺',
    tarih: '12 Kasım 2026 Perşembe',
    durum: 'Bekliyor',
    aciklama: 'Demir Ayakkabı ilk kirasını ödeyince bu tutar kesinleşir.',
  },
];

export const ORNEK_MODEL: VeriModeli<OrnekOdul> = {
  sutunlar: [
    { anahtar: 'ad', baslik: 'Ödül adı', deger: (s) => s.ad, tur: 'kimlik', birincil: true },
    { anahtar: 'kimlik', baslik: 'Kayıt kodu', deger: (s) => s.kimlik, tur: 'kimlik' },
    { anahtar: 'tutar', baslik: 'Tutar', deger: (s) => s.tutar, tur: 'tutar' },
    { anahtar: 'tarih', baslik: 'Tarih', deger: (s) => s.tarih, tur: 'tarih' },
    { anahtar: 'durum', baslik: 'Durum', deger: (s) => s.durum, tur: 'durum' },
    { anahtar: 'aciklama', baslik: 'Açıklama', deger: (s) => s.aciklama, tur: 'aciklama' },
  ],
  satirlar: ORNEK_ODULLER,
  satirAnahtari: (s) => s.kimlik,
};
