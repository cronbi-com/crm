// @vitest-environment node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const kok = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const eslint = new ESLint({ cwd: kok });

async function kurallar(goreliYol, metin) {
  const [sonuc] = await eslint.lintText(metin, { filePath: path.join(kok, goreliYol) });
  return sonuc.messages.map((m) => m.ruleId);
}

describe('katman sınırı kuralı (sinir/katman-siniri)', () => {
  it('bir özelliğin başka özelliği içe aktarmasını engeller', async () => {
    const bulunan = await kurallar(
      'src/ozellik/hakedis/x.ts',
      "import { a } from '@/ozellik/ag/index';\nexport const b = a;\n",
    );
    expect(bulunan).toContain('sinir/katman-siniri');
  });

  it('bir özelliğin oturum uyarlayıcısını içe aktarmasını engeller', async () => {
    const bulunan = await kurallar(
      'src/ozellik/ag/x.ts',
      "import { a } from '@/baglanti/oturum/uyarlayicilar/frappeSession';\nexport const b = a;\n",
    );
    expect(bulunan).toContain('sinir/katman-siniri');
  });

  it('göreli yolla başka özelliğe geçişi de engeller', async () => {
    const bulunan = await kurallar(
      'src/ozellik/hakedis/x.ts',
      "import { a } from '../ag/index';\nexport const b = a;\n",
    );
    expect(bulunan).toContain('sinir/katman-siniri');
  });

  it('katalog parçasını içe aktarmaya izin verir', async () => {
    const bulunan = await kurallar(
      'src/ozellik/ag/x.ts',
      "import { SayfaBasligi } from '@/katalog/SayfaBasligi';\nexport const b = SayfaBasligi;\n",
    );
    expect(bulunan).not.toContain('sinir/katman-siniri');
  });

  it('özellik testinin ortak test yardımcısını içe aktarmasına izin verir', async () => {
    const bulunan = await kurallar(
      'src/ozellik/ag/useAg.test.tsx',
      "import { sarmalayici } from '@/test/sarmalayici';\nexport const b = sarmalayici;\n",
    );
    expect(bulunan).not.toContain('sinir/katman-siniri');
  });

  it('katalog testinin ortak test yardımcısını içe aktarmasına izin verir', async () => {
    const bulunan = await kurallar(
      'src/katalog/SayfaBasligi/SayfaBasligi.test.tsx',
      "import { yonlendiriciIleCiz } from '@/test/cizim';\nexport const b = yonlendiriciIleCiz;\n",
    );
    expect(bulunan).not.toContain('sinir/katman-siniri');
  });

  it('özelliğin test dışı kodunun test yardımcısını içe aktarmasını engeller', async () => {
    const bulunan = await kurallar(
      'src/ozellik/ag/index.tsx',
      "import { sarmalayici } from '@/test/sarmalayici';\nexport const b = sarmalayici;\n",
    );
    expect(bulunan).toContain('sinir/katman-siniri');
  });

  it('tasarım katmanının uygulamayı içe aktarmasını engeller', async () => {
    const bulunan = await kurallar(
      'src/tasarim/x.ts',
      "import { ADRESLER } from '@/uygulama/adresler';\nexport const b = ADRESLER;\n",
    );
    expect(bulunan).toContain('sinir/katman-siniri');
  });
});

describe('genel kod kuralları', () => {
  it('any türünü bildirir', async () => {
    const bulunan = await kurallar('src/uygulama/x.ts', 'export const a: any = 1;\n');
    expect(bulunan).toContain('@typescript-eslint/no-explicit-any');
  });

  it('console.log kullanımını bildirir', async () => {
    const bulunan = await kurallar('src/uygulama/x.ts', "console.log('a');\n");
    expect(bulunan).toContain('no-console');
  });
});
