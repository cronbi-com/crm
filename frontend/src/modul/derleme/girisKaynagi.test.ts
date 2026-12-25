// @vitest-environment node
import { expect, it } from 'vitest';
import { girisKaynagi, statikParcalar } from './girisKaynagi';

const paket = {
  'govde.js': { type: 'chunk' as const, fileName: 'govde.js', imports: ['a.js', 'b.js'] },
  'a.js': { type: 'chunk' as const, fileName: 'a.js', imports: ['c.js'] },
  'b.js': { type: 'chunk' as const, fileName: 'b.js', imports: ['c.js', 'govde.js'] },
  'c.js': { type: 'chunk' as const, fileName: 'c.js', imports: ['https://ornek.test/dis.js'] },
  'sayfa.js': { type: 'chunk' as const, fileName: 'sayfa.js', imports: ['a.js'] },
  'stil.css': { type: 'asset' as const, fileName: 'stil.css' },
};

it('gövdenin bütün statik parçalarını bulur, tembel sayfayı ve gövdeyi listeye koymaz', () => {
  expect(statikParcalar(paket, 'govde.js')).toEqual(['a.js', 'c.js', 'b.js']);
});

it('giriş dosyası önce gövdeyi, sonra öteki parçaları içe aktarır', () => {
  const satirlar = girisKaynagi('govde.js', 'stil.css', ['a.js', 'c.js']).split('\n');
  // Gövde ilk sıradadır. Böylece parçalar eski sırayla çalışır, yalnız indirme öne alınır.
  expect(satirlar.slice(0, 3)).toEqual([
    "import { crmModulunuBagla as bagla } from './govde.js';",
    "import './a.js';",
    "import './c.js';",
  ]);
});
