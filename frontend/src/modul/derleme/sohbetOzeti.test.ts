// @vitest-environment node
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const KLASOR = fileURLToPath(new URL('../../../public/sohbet-modul/', import.meta.url));

// Modül burada değiştirilmez. Asıl dosyalar sohbet deposundadır.
// Sohbet deposunda şu komut bu klasörü yeniler:
// node frontend/araclar/modul-ozeti.mjs --hedef <bu klasör>
it('sohbet modülünün dosyaları kendi özetine uyar', () => {
  const beklenen: unknown = JSON.parse(readFileSync(`${KLASOR}ozet.json`, 'utf8'));
  const bulunan = Object.fromEntries(
    readdirSync(KLASOR)
      .filter((ad) => ad !== 'ozet.json' && !ad.startsWith('.'))
      .map((ad) => [
        ad,
        createHash('sha256')
          .update(readFileSync(KLASOR + ad))
          .digest('hex'),
      ]),
  );
  expect(bulunan).toEqual(beklenen);
});
