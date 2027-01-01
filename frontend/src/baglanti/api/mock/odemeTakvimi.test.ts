import { describe, expect, it } from 'vitest';
import { odemeTakvimiDenetle, odemeTakvimiOzeti } from './odemeTakvimi';

const IKI = [
  { oran: 0.7, gun: 14 },
  { oran: 0.3, gun: 60 },
];
const YENI = {
  olay: 'musteri_odemesi',
  kosul: 'iade_yoksa',
  taksitler: IKI,
  asgari_tutar: null,
};

describe('ödeme takvimi denetimi', () => {
  it('yeni ayarı kabul eder ve eski ayarı yeni biçime çevirir', () => {
    expect(odemeTakvimiDenetle({ taksitler: IKI })).toEqual(YENI);
    expect(
      odemeTakvimiDenetle({ ilk_odeme_orani: 0.7, ilk_odeme_gunu: 14, kalan_odeme_gunu: 60 }),
    ).toEqual(YENI);
    const uc = [0.3333, 0.3333, 0.3334].map((oran, i) => ({ oran, gun: i + 1 }));
    expect(odemeTakvimiDenetle({ taksitler: uc })).toMatchObject({ taksitler: uc });
  });

  it.each([
    [[], 'En az bir taksit ekleyin.'],
    [[{ oran: 0.9, gun: 1 }], 'Taksitlerin toplamı %100 olmalı. Şimdi toplam %90.'],
    [
      [
        { oran: 0.7, gun: 14 },
        { oran: 0.4, gun: 60 },
      ],
      'Taksitlerin toplamı %100 olmalı. Şimdi toplam %110.',
    ],
    [[{ oran: 1, gun: 0 }], '1. taksitin günü 1 ya da daha büyük bir tam sayı olmalı.'],
    [[{ oran: 1, gun: 366 }], '1. taksitin günü en çok 365 olabilir.'],
    [
      [
        { oran: 0.5, gun: 14 },
        { oran: 0.5, gun: 14 },
      ],
      '2. taksitin günü önceki taksitin gününden sonra olmalı.',
    ],
    [[{ oran: 1.2, gun: 1 }], '1. taksitin oranı %0’dan büyük olmalı. Oran en çok %100 olabilir.'],
    [
      Array.from({ length: 7 }, (_, i) => ({ oran: 0.1, gun: i + 1 })),
      'En çok 6 taksit ekleyebilirsiniz.',
    ],
  ])('yanlış taksitleri yalın cümleyle reddeder: %j', (taksitler, mesaj) => {
    expect(odemeTakvimiDenetle({ taksitler })).toBe(mesaj);
  });

  it('takvimi gerçek sunucunun cümleleriyle anlatır', () => {
    expect(odemeTakvimiOzeti({ ...YENI, olay: 'ay_kapanisi' })).toBe(
      'Ayın son gününden sonraki 14. gün hakedişin %70 kısmı ödenir. 60. gün %30 kısmı ödenir. Tutar ay kapanınca kesinleşir. Vade erken gelirse taksit, tutar kesinleşince ödenir. İade olursa taksit azalır ya da iptal olur.',
    );
    expect(odemeTakvimiOzeti({ taksitler: [] })).toBeNull();
  });
});
