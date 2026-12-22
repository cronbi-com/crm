import { render, screen } from '@testing-library/react';
import { Button, theme } from 'antd';
import { describe, expect, it } from 'vitest';
import { KoyuBolum } from './KoyuBolum';
import { TasarimSaglayici } from './TasarimSaglayici';
import { markaliRenkler } from './tokenlar';

function Prob({ ad }: { ad: string }) {
  const { token } = theme.useToken();
  return (
    <span data-testid={ad}>
      {token.colorPrimary} {token.colorText} {token.colorTextLightSolid}
    </span>
  );
}

describe('KoyuBolum', () => {
  it('içindeki antd bileşenlerine koyu temayı verir', () => {
    render(
      <TasarimSaglayici marka="istoc">
        <Prob ad="disari" />
        <KoyuBolum etiket="Bu ayın cevabı">
          <Prob ad="iceri" />
          <Button type="primary">Ayrıntıyı açın</Button>
        </KoyuBolum>
      </TasarimSaglayici>,
    );
    const { acik, koyu } = markaliRenkler('istoc');
    expect(screen.getByTestId('disari')).toHaveTextContent(
      `${acik.birincil} ${acik.metin} ${acik.birincilUstuMetin}`,
    );
    expect(screen.getByTestId('iceri')).toHaveTextContent(
      `${koyu.birincil} ${koyu.metin} ${koyu.birincilUstuMetin}`,
    );
    expect(screen.getByRole('button', { name: 'Ayrıntıyı açın' })).toBeInTheDocument();
  });

  it('sp-koyu sınıflı ve etiketli bir bölüm çizer', () => {
    render(
      <TasarimSaglayici marka="istoc">
        <KoyuBolum etiket="Bu ayın cevabı">
          <p>İçerik</p>
        </KoyuBolum>
      </TasarimSaglayici>,
    );
    const bolum = screen.getByRole('region', { name: 'Bu ayın cevabı' });
    expect(bolum.tagName).toBe('SECTION');
    expect(bolum).toHaveClass('sp-koyu');
    expect(bolum).toHaveTextContent('İçerik');
  });

  it('istenirse div çizer', () => {
    const { container } = render(
      <TasarimSaglayici marka="segika">
        <KoyuBolum as="div">
          <Prob ad="iceri" />
        </KoyuBolum>
      </TasarimSaglayici>,
    );
    const kap = container.querySelector('.sp-koyu');
    expect(kap?.tagName).toBe('DIV');
    expect(screen.getByTestId('iceri')).toHaveTextContent(markaliRenkler('segika').koyu.birincil);
  });
});
