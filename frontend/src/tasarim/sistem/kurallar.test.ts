import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALAN_KURALLARI,
  ARAC_KURALLARI,
  CUBUK_KURALLARI,
  EYLEM_KURALLARI,
  kararVer,
  SECIM_KURALLARI,
} from './kurallar';

const HEPSI = [
  ...EYLEM_KURALLARI,
  ...CUBUK_KURALLARI,
  ...SECIM_KURALLARI,
  ...ARAC_KURALLARI,
  ...ALAN_KURALLARI,
];

describe('karar kuralları', () => {
  it.each([
    [{ sayi: 0, kisa: true, telefonda: true, yer: 'kayit' }, 'yok'],
    [{ sayi: 3, kisa: true, telefonda: true, yer: 'kayit' }, 'karo'],
    [{ sayi: 1, kisa: true, telefonda: true, yer: 'kayit' }, 'esit'],
    [{ sayi: 3, kisa: true, telefonda: true, yer: 'satir' }, 'uclu'],
    [{ sayi: 3, kisa: false, telefonda: true, yer: 'satir' }, 'esit'],
    [{ sayi: 3, kisa: true, telefonda: false, yer: 'kayit' }, 'dogal'],
  ] as const)('eylem satırı %o için %s olur', (durum, karar) => {
    expect(kararVer(EYLEM_KURALLARI, durum)).toBe(karar);
  });

  it('alt çubuk yalnız telefonda, kayıt hazırken ve ana düğme varken görünür', () => {
    expect(kararVer(CUBUK_KURALLARI, { telefonda: true, hazir: true, anaVar: true })).toBe(
      'goster',
    );
    expect(kararVer(CUBUK_KURALLARI, { telefonda: true, hazir: false, anaVar: true })).toBe('yok');
    expect(kararVer(CUBUK_KURALLARI, { telefonda: false, hazir: true, anaVar: true })).toBe('yok');
    expect(kararVer(CUBUK_KURALLARI, { telefonda: true, hazir: true, anaVar: false })).toBe('yok');
  });

  it('on seçenekten uzun listede arama açılır', () => {
    expect(kararVer(SECIM_KURALLARI, { secenekSayisi: 10 })).toBe('liste');
    expect(kararVer(SECIM_KURALLARI, { secenekSayisi: 11 })).toBe('aramali');
  });

  it('liste araçları yalnız telefonda ve ikiden çoksa karo olur', () => {
    expect(kararVer(ARAC_KURALLARI, { telefonda: true, sayi: 3 })).toBe('karo');
    expect(kararVer(ARAC_KURALLARI, { telefonda: true, sayi: 1 })).toBe('dogal');
    expect(kararVer(ARAC_KURALLARI, { telefonda: false, sayi: 5 })).toBe('dogal');
  });

  it('alanın genişliği beklenen yazıya uyar, telefonda alan tam genişliktedir', () => {
    expect(kararVer(ALAN_KURALLARI, { telefonda: false, tur: 'tarih' })).toBe('dar');
    expect(kararVer(ALAN_KURALLARI, { telefonda: false, tur: 'metin' })).toBe('orta');
    expect(kararVer(ALAN_KURALLARI, { telefonda: false, tur: 'uzun' })).toBe('tam');
    expect(kararVer(ALAN_KURALLARI, { telefonda: true, tur: 'tarih' })).toBe('tam');
  });

  it('koşulsuz son kuralı olmayan liste hata verir', () => {
    expect(() => kararVer([], {})).toThrow();
  });

  it('belgedeki kurallar ile koddaki kurallar aynıdır', () => {
    const belge = readFileSync(path.join(process.cwd(), 'docs/tasarim/SISTEM.md'), 'utf8');
    const belgedekiler = [...belge.matchAll(/^\| `((?:eylem|cubuk|secim|arac|alan)-\d+)`/gm)].map(
      (m) => m[1],
    );
    expect(belgedekiler).toEqual(HEPSI.map((kural) => kural.kimlik));
  });
});
