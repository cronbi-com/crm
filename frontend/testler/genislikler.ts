/** Kabul sırası: önce 320, sonra genişleyen ekranlar. */
export const GENISLIKLER = [
  { ad: '320', width: 320, height: 640 },
  { ad: '360', width: 360, height: 740 },
  { ad: '375', width: 375, height: 812 },
  { ad: '390', width: 390, height: 844 },
  { ad: 'yatay-telefon', width: 844, height: 390 },
  { ad: 'tablet', width: 768, height: 1024 },
  { ad: '1024x768', width: 1024, height: 768 },
  { ad: 'masaustu', width: 1440, height: 900 },
] as const;

export type Genislik = (typeof GENISLIKLER)[number];
