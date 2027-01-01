// @vitest-environment node
import { readFileSync } from 'node:fs';
import { it, expect } from 'vitest';

it('seçenek satırı ve oran çubuğu yalnız üzerine gelinebilen cihazda renk değiştirir', () => {
  const stiller = readFileSync(new URL('./liste.module.css', import.meta.url), 'utf8');
  const kosul = stiller.match(/@media \(hover: hover\)\s*\{(?:[^{}]|\{[^{}]*\})*\}/g) ?? [];
  expect(kosul.join('')).toContain('.secenek:hover');
  expect(kosul.reduce((css, bolum) => css.replace(bolum, ''), stiller)).not.toContain(
    '.secenek:hover',
  );
});
