import { describe, expect, it } from 'vitest';
import * as tokenlar from '../src/tasarim/tokenlar.ts';
import { metniDenetle, tokenlariDenetle, denetlenirMi } from './hareket-denetim.mjs';

const izinli = [tokenlar.hareket.egri.varsayilan, tokenlar.hareket.egri.guclu];

describe('metniDenetle', () => {
  it('kötü CSS örneğini yakalar', () => {
    const kotu = `
      .a { transition: all 200ms ease; }
      .b { transition-property: all; }
      .c { transition-timing-function: cubic-bezier(0.4, 0, 0.2, 1); }
      .d { animation: donme 1s linear infinite; }
      .e { transition: opacity var(--sp-sure-kisa-acilis) ease-in-out; }
    `;
    const hatalar = metniDenetle(kotu, 'kotu.css', izinli);
    const metin = hatalar.map((hata) => hata.neden).join('\n');
    expect(metin).toContain('all');
    expect(metin).toContain('cubic-bezier');
    expect(metin).toContain('ease');
    expect(metin).toContain('linear');
    expect(metin).toContain('süre');
    expect(hatalar.some((hata) => hata.satir === 2)).toBe(true);
  });

  it('kötü TS stil nesnesini yakalar', () => {
    const kotu = `const stil = { transition: 'transform 0.3s ease-out' };`;
    expect(metniDenetle(kotu, 'kotu.tsx', izinli).length).toBeGreaterThan(0);
  });

  it('iyi örneği geçirir', () => {
    const iyi = `
      .a { transition: opacity var(--sp-sure-kisa-acilis) var(--sp-egri); }
      .b { transition-property: opacity, transform; transition-duration: var(--sp-sure-orta-kapanis); }
      .c { transition-timing-function: cubic-bezier(.65, 0, .35, 1); }
      .d { transition-timing-function: cubic-bezier(0.76, 0, 0.24, 1); }
      .e { transition: none; }
      .f { animation: none; }
      .g { background: linear-gradient(red, blue); }
    `;
    expect(metniDenetle(iyi, 'iyi.css', izinli)).toEqual([]);
  });
});

describe('tokenlariDenetle', () => {
  it('gerçek tokenları geçirir', () => {
    expect(tokenlariDenetle(tokenlar.hareket)).toEqual([]);
  });

  it('yanlış eğriyi ve sıfır süreyi yakalar', () => {
    const kotu = {
      egri: { varsayilan: 'ease', guclu: tokenlar.hareket.egri.guclu },
      sure: { ...tokenlar.hareket.sure, kisaKapanis: 0 },
    };
    expect(tokenlariDenetle(kotu).length).toBe(2);
  });
});

describe('denetlenirMi', () => {
  it('testleri ve üretilen API tiplerini atlar', () => {
    expect(denetlenirMi('src/katalog/A/A.tsx')).toBe(true);
    expect(denetlenirMi('src/tasarim/temel.css')).toBe(true);
    expect(denetlenirMi('src/katalog/A/A.test.tsx')).toBe(false);
    expect(denetlenirMi('src/baglanti/api/tipler.ts')).toBe(false);
    expect(denetlenirMi('src/katalog/A/A.md')).toBe(false);
  });
});
