/**
 * Kabul cümlesi: Yönetici kurduğu kuralı düz Türkçe bir cümle olarak görür.
 */
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';
import { jsonLogictenModel } from './model';
import { kosulOnizleme, kuralOnizleme, sonucOnizleme } from './onizleme';
import { ORNEK_DEGISKENLER, ORNEK_SONUC_SEMASI, TOHUM_KOSUL } from './testVerisi';

const t = i18next.t.bind(i18next);
const tohumModeli = jsonLogictenModel(TOHUM_KOSUL);
if (!tohumModeli) throw new Error('Tohum modeli okunamadı.');
const tohum = tohumModeli;

describe('kosulOnizleme', () => {
  it('tohum koşulunu düz cümle parçasına çevirir', () => {
    expect(kosulOnizleme(tohum, ORNEK_DEGISKENLER, t)).toBe(
      'ortak türü Marka elçisi ise ve bağlantıya tıklamadan satışa geçen gün en çok 120 gün ise',
    );
  });

  it('her karşılaştırmayı ve veya bağlacını yazar', () => {
    const metin = kosulOnizleme(
      {
        baglac: 'or',
        satirlar: [
          { degisken: 'katki', islec: '!=', deger: 'tanistir' },
          { degisken: 'musteri_yasi_ay', islec: '<', deger: 6 },
          { degisken: 'musteri_yasi_ay', islec: '>', deger: 12 },
          { degisken: 'aylik_tahsilat', islec: '>=', deger: 50000 },
          { degisken: 'musteri_yasi_ay', islec: '==', deger: 3 },
        ],
      },
      ORNEK_DEGISKENLER,
      t,
    );
    expect(metin).toBe(
      'katkı Tanıştırma değilse veya müşterinin yaşı 6 ay değerinden azsa veya ' +
        'müşterinin yaşı 12 ay değerinden fazlaysa veya ortağın aylık tahsilatı en az 50.000 ₺ ise' +
        ' veya müşterinin yaşı 3 ay ise',
    );
  });
});

describe('sonucOnizleme', () => {
  it('doğru seçilen anahtarları küçük harfle yazar', () => {
    expect(sonucOnizleme({ tanistirma_gecerli: true }, ORNEK_SONUC_SEMASI, t)).toBe(
      'tanıştırma geçerli olsun',
    );
    expect(sonucOnizleme({ hakedis_dogmasin: true }, ORNEK_SONUC_SEMASI, t)).toBe(
      'hakediş doğmasın',
    );
  });

  it('oranı yüzde olarak yazar ve birden çok sonucu ve ile bağlar', () => {
    expect(sonucOnizleme({ oran: 0.1 }, ORNEK_SONUC_SEMASI, t)).toBe('uygulanacak oran %10 olsun');
    expect(sonucOnizleme({ tanistirma_gecerli: true, oran: 0.25 }, ORNEK_SONUC_SEMASI, t)).toBe(
      'tanıştırma geçerli olsun ve uygulanacak oran %25 olsun',
    );
  });

  it('hiçbir şey seçilmediyse bunu söyler', () => {
    expect(sonucOnizleme({}, ORNEK_SONUC_SEMASI, t)).toBe('hiçbir değer değişmesin');
    expect(sonucOnizleme({ hakedis_dogmasin: false }, ORNEK_SONUC_SEMASI, t)).toBe(
      'hiçbir değer değişmesin',
    );
  });
});

describe('kuralOnizleme', () => {
  it('tohum kuralını tam cümle olarak yazar', () => {
    expect(
      kuralOnizleme(tohum, ORNEK_DEGISKENLER, { tanistirma_gecerli: true }, ORNEK_SONUC_SEMASI, t),
    ).toBe(
      'Eğer ortak türü Marka elçisi ise ve bağlantıya tıklamadan satışa geçen gün en çok 120 gün ise, tanıştırma geçerli olsun.',
    );
  });

  it('koşul yoksa bunu söyler', () => {
    expect(kuralOnizleme({ baglac: 'and', satirlar: [] }, ORNEK_DEGISKENLER, {}, {}, t)).toBe(
      'Henüz koşul eklenmedi.',
    );
  });
});
