import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';

describe('BilgiKutusu', () => {
  it('"Bilgi" sözünü ve bilgi ikonunu gösterir', () => {
    const { container } = render(<BilgiKutusu>Ödeme her ayın sonunda yapılır.</BilgiKutusu>);
    expect(screen.getByText('Bilgi')).toBeVisible();
    expect(container.querySelector('.anticon-info-circle')).not.toBeNull();
    expect(container.querySelector('.anticon-warning')).toBeNull();
  });

  it('not olarak okunur ve başlığı gösterir', () => {
    render(<BilgiKutusu baslik="Ödeme günü">Ödeme her ayın sonunda yapılır.</BilgiKutusu>);
    const kutu = screen.getByRole('note');
    expect(kutu).toHaveTextContent('Ödeme günü');
    expect(kutu).toHaveTextContent('Ödeme her ayın sonunda yapılır.');
  });
});
