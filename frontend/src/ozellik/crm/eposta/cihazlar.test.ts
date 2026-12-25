import { expect, it } from 'vitest';
import { ekranOlcusu, sigdirmaOlcegi } from './cihazlar';

it('telefon ve tablet döner, dizüstü dönmez', () => {
  expect(ekranOlcusu('telefon', 'dikey')).toEqual({ en: 390, boy: 844 });
  expect(ekranOlcusu('telefon', 'yatay')).toEqual({ en: 844, boy: 390 });
  expect(ekranOlcusu('tablet', 'yatay')).toEqual({ en: 1180, boy: 820 });
  expect(ekranOlcusu('dizustu', 'yatay')).toEqual({ en: 1366, boy: 768 });
});

it('cihazı ekrana sığdırır, büyütmez ve okunmaz hâle getirmez', () => {
  const dizustu = ekranOlcusu('dizustu', 'yatay');
  expect(sigdirmaOlcegi(dizustu, { en: 1366, boy: 576 })).toBe(0.75);
  expect(sigdirmaOlcegi(dizustu, { en: 3000, boy: 2000 })).toBe(1);
  expect(sigdirmaOlcegi(dizustu, { en: 288, boy: 500 })).toBe(0.5);
  // Alçak ekranda telefonun yazısı okunur kalır. Telefonun altı kaydırılarak görünür.
  expect(sigdirmaOlcegi(ekranOlcusu('telefon', 'dikey'), { en: 390, boy: 250 })).toBe(0.75);
});
