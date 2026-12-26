import { render, screen } from '@testing-library/react';
import { ConfigProvider, theme } from 'antd';
import { useContext } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { TasarimSaglayici, markaSec, useMarka } from './TasarimSaglayici';
import { markaliRenkler } from './tokenlar';

function Prob() {
  const { token } = theme.useToken();
  const marka = useMarka();
  const { locale } = useContext(ConfigProvider.ConfigContext);
  return (
    <dl>
      <dd data-testid="marka">{marka}</dd>
      <dd data-testid="birincil">{token.colorPrimary}</dd>
      <dd data-testid="hareket">{String(token.motion)}</dd>
      <dd data-testid="dil">{locale?.locale}</dd>
    </dl>
  );
}

function stilSayisi(marka: string): number {
  return Array.from(document.querySelectorAll('style')).filter(
    (stil) =>
      stil.textContent?.includes('--sp-renk-zemin:') &&
      stil.getAttribute('data-href') === `sp-tasarim-${marka}`,
  ).length;
}

describe('markaSec', () => {
  it('segika adresinde segika seçer', () => {
    expect(markaSec('ortak.segika.com')).toBe('segika');
    expect(markaSec('SEGIKA.local')).toBe('segika');
  });

  it('diğer adreslerde istoc seçer', () => {
    expect(markaSec('localhost')).toBe('istoc');
    expect(markaSec('ortak.istoc.com')).toBe('istoc');
    // Thoptan iStoc ile aynı tasarımı kullanır.
    expect(markaSec('thoptan.com')).toBe('istoc');
    expect(markaSec('')).toBe('istoc');
  });
});

describe('TasarimSaglayici', () => {
  it('markayı, açık temayı ve Türkçe dili sağlar', () => {
    render(
      <TasarimSaglayici marka="segika">
        <Prob />
      </TasarimSaglayici>,
    );
    expect(screen.getByTestId('marka')).toHaveTextContent('segika');
    expect(screen.getByTestId('birincil')).toHaveTextContent(
      markaliRenkler('segika').acik.birincil,
    );
    expect(screen.getByTestId('dil')).toHaveTextContent('tr');
  });

  it('marka verilmezse adresten seçer', () => {
    render(
      <TasarimSaglayici>
        <Prob />
      </TasarimSaglayici>,
    );
    expect(screen.getByTestId('marka')).toHaveTextContent('istoc');
  });

  it('CSS değişkenlerini bir kez ekler', () => {
    render(
      <>
        <TasarimSaglayici marka="istoc">
          <p>bir</p>
        </TasarimSaglayici>
        <TasarimSaglayici marka="istoc">
          <p>iki</p>
        </TasarimSaglayici>
      </>,
    );
    expect(stilSayisi('istoc')).toBe(1);
    expect(document.head).toContainElement(
      document.querySelector('style[data-href="sp-tasarim-istoc"]'),
    );
  });

  it('azaltılmış hareket isteğinde antd hareketini kapatır', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (sorgu: string) =>
        ({
          matches: sorgu.includes('prefers-reduced-motion'),
          media: sorgu,
          onchange: null,
          addListener: () => undefined,
          removeListener: () => undefined,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
          dispatchEvent: () => false,
        }) as MediaQueryList,
    );
    render(
      <TasarimSaglayici marka="istoc">
        <Prob />
      </TasarimSaglayici>,
    );
    expect(screen.getByTestId('hareket')).toHaveTextContent('false');
  });

  it('normal durumda antd hareketini açık tutar', () => {
    render(
      <TasarimSaglayici marka="istoc">
        <Prob />
      </TasarimSaglayici>,
    );
    expect(screen.getByTestId('hareket')).toHaveTextContent('true');
  });
});
