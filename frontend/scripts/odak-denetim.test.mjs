import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { cssDenetle, denetlenirMi, kodDenetle, odakDenetimi } from './odak-denetim.mjs';

const kok = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('cssDenetle', () => {
  it('kötü örnekleri yakalar', () => {
    const kotu = [
      'button:focus-visible { outline: 2px solid blue }',
      'input:focus { box-shadow: 0 0 0 2px blue }',
      '.a:focus-within { box-shadow: 0 0 6px rgba(0, 0, 255, 0.5); }',
      '.b { outline-offset: 2px; }',
      '.c { &:focus { outline-width: 3px; } }',
    ].join('\n');
    const hatalar = cssDenetle(kotu, 'kotu.css');
    expect(hatalar.map((h) => h.satir)).toEqual([1, 2, 3, 4, 5]);
  });

  it('forced-colors dışındaki CanvasText outline başarısız olur', () => {
    const hatalar = cssDenetle(':focus-visible { outline: 2px solid CanvasText; }', 'a.css');
    expect(hatalar).toHaveLength(1);
  });

  it('izinli örnekler geçer', () => {
    const iyi = `
      :focus { outline: none !important; box-shadow: none; }
      .a { outline: 0; }
      html[data-klavye='acik'] :focus-visible {
        box-shadow: 0 var(--sp-odak-kalinlik) 0 0 var(--sp-odak-renk) !important;
      }
      .kart { box-shadow: 0 0 0 2px red; }
      @media (forced-colors: active) {
        html[data-klavye='acik'] :focus-visible { outline: 2px solid CanvasText !important; }
      }
    `;
    expect(cssDenetle(iyi, 'iyi.css')).toEqual([]);
  });

  it('uzun bölgenin üstündeki tek çizgiyi kabul eder, iç gölgeyi ve halkayı reddeder', () => {
    // Ekrandan uzun bölgede alt çizgi ekranın dışında kalır. Çizgi o zaman bölgenin üstünde durur.
    const iyi = `
      html[data-klavye='acik'] [role='region'][tabindex]:focus-visible {
        box-shadow: 0 calc(var(--sp-odak-kalinlik) * -1) 0 0 var(--sp-odak-renk) !important;
      }
      .a:focus-visible { box-shadow: 0 -3px 0 0 blue; }
    `;
    expect(cssDenetle(iyi, 'iyi.css')).toEqual([]);
    const kotu = [
      // İç gölgeyi öğenin içeriği örter. Çizgi görünmez.
      '.a:focus-visible { box-shadow: inset 0 3px 0 0 blue; }',
      '.b:focus-visible { box-shadow: inset 0 0 0 2px blue; }',
      // Üst ve alt çizgi birlikte öğeyi çevrelemeye başlar.
      '.c:focus-visible { box-shadow: 0 -3px 0 0 blue, 0 3px 0 0 blue; }',
      '.d:focus-visible { box-shadow: -3px -3px 0 0 blue; }',
      '.e:focus-visible { box-shadow: 0 -3px 4px 0 blue; }',
    ].join('\n');
    expect(cssDenetle(kotu, 'kotu.css').map((h) => h.satir)).toEqual([1, 2, 3, 4, 5]);
  });

  it('gerçek odak.css geçer', async () => {
    const yol = path.join(kok, 'src/tasarim/odak/odak.css');
    expect(cssDenetle(await readFile(yol, 'utf8'), yol)).toEqual([]);
  });
});

describe('kodDenetle', () => {
  it('TS stil nesnesindeki outline ve halkayı yakalar', () => {
    const kotu = `const s = { outline: '2px solid red', outlineOffset: 2, boxShadow: '0 0 0 3px blue' };`;
    expect(kodDenetle(kotu, 'kotu.tsx')).toHaveLength(3);
  });

  it('tip bildirimini ve none değerini yok sayar', () => {
    const iyi = `interface A { outlineStyle: string; outline: string }\nconst s = { outline: 'none' };`;
    expect(kodDenetle(iyi, 'iyi.ts')).toEqual([]);
  });
});

describe('denetlenirMi', () => {
  it('test dosyalarını atlar', () => {
    expect(denetlenirMi('src/a/b.test.ts')).toBe(false);
    expect(denetlenirMi('src/a/b.module.css')).toBe(true);
    expect(denetlenirMi('src/a/b.tsx')).toBe(true);
  });
});

describe('odakDenetimi', () => {
  it('src altında ihlal bulmaz', async () => {
    const hatalar = await odakDenetimi(path.join(kok, 'src'));
    expect(hatalar).toEqual([]);
  });
});
