import type { KosulDegiskeni } from './model';

/** Testlerde kullanılan örnek şema. Sunucunun kosullu-kural bloğu ayar şemasına benzer. */
export const ORNEK_KOSUL_SEMASI = {
  type: 'object',
  'x-duzenleyici': 'jsonlogic',
  'x-degiskenler': [
    {
      ad: 'ortak_turu',
      etiket: 'Ortak türü',
      tur: 'secim',
      secenekler: { 'marka-elcisi': 'Marka elçisi', bayi: 'Bayi' },
    },
    {
      ad: 'katki',
      etiket: 'Katkı',
      tur: 'secim',
      secenekler: { tanistir: 'Tanıştırma', kapatir: 'Satışı kapatma' },
    },
    {
      ad: 'tiklamadan_satisa_gun',
      etiket: 'Bağlantıya tıklamadan satışa geçen gün',
      tur: 'sayi',
      birim: 'gün',
    },
    { ad: 'musteri_yasi_ay', etiket: 'Müşterinin yaşı', tur: 'sayi', birim: 'ay' },
    { ad: 'aylik_tahsilat', etiket: 'Ortağın aylık tahsilatı', tur: 'tutar' },
  ],
};

export const ORNEK_DEGISKENLER: KosulDegiskeni[] = ORNEK_KOSUL_SEMASI[
  'x-degiskenler'
] as KosulDegiskeni[];

export const ORNEK_SONUC_SEMASI = {
  type: 'object',
  properties: {
    tanistirma_gecerli: { type: 'boolean', title: 'Tanıştırma geçerli olsun' },
    oran: { type: 'number', minimum: 0, maximum: 1, title: 'Uygulanacak oran' },
    hakedis_dogmasin: { type: 'boolean', title: 'Hakediş doğmasın' },
  },
};

export const TOHUM_KOSUL = {
  and: [
    { '==': [{ var: 'ortak_turu' }, 'marka-elcisi'] },
    { '<=': [{ var: 'tiklamadan_satisa_gun' }, 120] },
  ],
};
