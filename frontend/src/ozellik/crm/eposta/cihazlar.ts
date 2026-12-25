/** Tam ekran önizlemenin cihazları. Ölçüler CSS pikselidir ve cihazın dikey tutuluşuna göredir. */
export const CIHAZLAR = {
  telefon: { en: 390, boy: 844, doner: true },
  tablet: { en: 820, boy: 1180, doner: true },
  // Dizüstü bilgisayarın ekranı dönmez.
  dizustu: { en: 1366, boy: 768, doner: false },
} as const;
export type Cihaz = keyof typeof CIHAZLAR;
export type Yon = 'dikey' | 'yatay';
export interface Olcu {
  en: number;
  boy: number;
}

/** Önizleme bundan daha küçük çizilmez. Daha büyük cihaz sahnenin içinde kaydırılır. */
const EN_KUCUK_OLCEK = 0.5;
/** Cihazın boyu sığsın diye yazı bundan daha çok küçülmez. Kalan bölüm aşağı kaydırılır. */
const BOY_ICIN_EN_KUCUK_OLCEK = 0.75;

export function ekranOlcusu(cihaz: Cihaz, yon: Yon): Olcu {
  const { en, boy, doner } = CIHAZLAR[cihaz];
  return doner && yon === 'yatay' ? { en: boy, boy: en } : { en, boy };
}

/** Cihazın sahneye sığdığı ölçek. Cihaz büyütülmez. */
export function sigdirmaOlcegi(olcu: Olcu, alan: Olcu): number {
  if (alan.en <= 0 || alan.boy <= 0) return 1;
  const boyOlcegi = Math.max(BOY_ICIN_EN_KUCUK_OLCEK, alan.boy / olcu.boy);
  return Math.max(EN_KUCUK_OLCEK, Math.min(1, alan.en / olcu.en, boyOlcegi));
}
