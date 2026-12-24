import type { ComponentType, ReactElement, ReactNode } from 'react';
import { render } from '@testing-library/react';
import { ConfigProvider } from 'antd';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';

/**
 * Katalog örneklerinin ortak testi.
 *
 * Her `*.ornek.tsx` dosyasındaki her örnek hatasız çizilir.
 * Her örnekte axe erişilebilirlik ihlali olmaz.
 * `tanim.ts` dosyası olan her parçanın örnek ve test dosyası vardır.
 */

type OrnekModulu = { ornekler?: Record<string, () => ReactElement> };
type TasarimModulu = { TasarimSaglayici?: ComponentType<{ children: ReactNode }> };

const ornekDosyalari = import.meta.glob<OrnekModulu>('./**/*.ornek.tsx', { eager: true });
const tanimDosyalari = Object.keys(import.meta.glob('./**/tanim.ts'));
const testDosyalari = Object.keys(import.meta.glob('./**/*.test.tsx'));
const tasarimModulleri = import.meta.glob<TasarimModulu>('../tasarim/index.ts', { eager: true });
const TasarimSaglayici = Object.values(tasarimModulleri)[0]?.TasarimSaglayici;

function Saglayicilar({ children }: { children: ReactNode }) {
  if (TasarimSaglayici) {
    return <TasarimSaglayici>{children}</TasarimSaglayici>;
  }
  return <ConfigProvider>{children}</ConfigProvider>;
}

/** jsdom renk hesaplamaz. `region` kuralı tam sayfa için anlamlıdır. */
const AXE_AYARLARI: axe.RunOptions = {
  rules: {
    'color-contrast': { enabled: false },
    region: { enabled: false },
  },
};

const klasor = (dosya: string) => dosya.slice(0, dosya.lastIndexOf('/') + 1);

const ornekler = Object.entries(ornekDosyalari).flatMap(([dosya, modul]) =>
  Object.entries(modul.ornekler ?? {}).map(([ad, ciz]) => ({ dosya, ad, ciz })),
);

describe('katalog örnekleri', () => {
  it('katalogda en az bir örnek vardır', () => {
    expect(ornekler.length).toBeGreaterThan(0);
  });

  it.each(Object.entries(ornekDosyalari))('%s dosyası örnek dışa aktarır', (_dosya, modul) => {
    expect(Object.keys(modul.ornekler ?? {}).length).toBeGreaterThan(0);
  });

  it.each(ornekler)(
    '$dosya içindeki "$ad" örneği hatasız ve erişilebilir çizilir',
    async ({ ciz }) => {
      const { container, baseElement } = render(<Saglayicilar>{ciz()}</Saglayicilar>);
      // Çekmece ve pencere sayfanın sonunda çizilir. O zaman bütün gövdeye bakılır.
      const cekmece = baseElement.querySelector('[role="dialog"]');
      const kok = container.childElementCount > 0 ? container : cekmece;
      expect(kok).not.toBeNull();
      const sonuc = await axe.run(kok ?? container, AXE_AYARLARI);
      const ihlaller = sonuc.violations.map(
        (ihlal) => `${ihlal.id}: ${ihlal.help} (${ihlal.nodes.map((n) => n.html).join(' | ')})`,
      );
      expect(ihlaller).toEqual([]);
    },
  );
});

describe('katalog parçalarının dosyaları', () => {
  it('tanımı olan parçalar vardır', () => {
    expect(tanimDosyalari.length).toBeGreaterThan(0);
  });

  it.each(tanimDosyalari)('%s parçasının örnek ve test dosyası vardır', (tanim) => {
    const yer = klasor(tanim);
    const ornekVar = Object.keys(ornekDosyalari).some(
      (dosya) => klasor(dosya) === yer && dosya.endsWith('.ornek.tsx'),
    );
    const testVar = testDosyalari.some(
      (dosya) => klasor(dosya) === yer && dosya.endsWith('.test.tsx'),
    );
    expect({ parca: yer, ornekVar, testVar }).toEqual({
      parca: yer,
      ornekVar: true,
      testVar: true,
    });
  });
});
