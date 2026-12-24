// @vitest-environment node
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sohbetDosyalari } from './sohbetDosyalari';

function klasor(icerik: Record<string, string>) {
  const yol = mkdtempSync(join(tmpdir(), 'sohbet-'));
  for (const [ad, metin] of Object.entries(icerik)) writeFileSync(join(yol, ad), metin);
  return yol;
}

describe('sohbetDosyalari', () => {
  it('klasördeki bütün dosyaları tek klasör adı altında verir', () => {
    const { klasorAdi, dosyalar } = sohbetDosyalari(klasor({ 'kayit.js': 'a', 'x.css': 'b' }));
    expect(klasorAdi).toMatch(/^sohbet-modul-[0-9a-f]{12}\/$/);
    expect(dosyalar.map((d) => d.fileName)).toEqual([`${klasorAdi}kayit.js`, `${klasorAdi}x.css`]);
  });

  it('bir dosya değişince klasörün adı da değişir', () => {
    const eski = sohbetDosyalari(klasor({ 'kayit.js': 'a' })).klasorAdi;
    expect(sohbetDosyalari(klasor({ 'kayit.js': 'a' })).klasorAdi).toBe(eski);
    expect(sohbetDosyalari(klasor({ 'kayit.js': 'c' })).klasorAdi).not.toBe(eski);
  });

  it('giriş dosyası yoksa derlemeyi durdurur', () => {
    expect(() => sohbetDosyalari(klasor({ 'x.css': 'b' }))).toThrow('kayit.js');
  });
});
