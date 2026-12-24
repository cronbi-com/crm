import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CevapBolumu } from '@/katalog/CevapBolumu';

describe('CevapBolumu', () => {
  it('başlık verilince başlıkla adlandırılmış bir bölüm çizer', () => {
    render(
      <CevapBolumu baslik="Bu ayın özeti">
        <p>Bu ay 12.450 ₺ kazandınız.</p>
      </CevapBolumu>,
    );
    const bolum = screen.getByRole('region', { name: 'Bu ayın özeti' });
    expect(bolum.tagName).toBe('SECTION');
    expect(bolum).toHaveTextContent('Bu ay 12.450 ₺ kazandınız.');
  });

  it('başlık h2 olarak görünür', () => {
    render(
      <CevapBolumu baslik="Bu ayın özeti">
        <p>Metin</p>
      </CevapBolumu>,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Bu ayın özeti' })).toBeInTheDocument();
  });

  it('içeriği koyu bölümün içine koyar', () => {
    render(
      <CevapBolumu>
        <p>Bu ay 12.450 ₺ kazandınız.</p>
      </CevapBolumu>,
    );
    const metin = screen.getByText('Bu ay 12.450 ₺ kazandınız.');
    expect(metin.closest('.sp-koyu')).not.toBeNull();
  });

  it('yoğun biçimde bölümün adı kalır, cümleler düz yazı olarak akar', () => {
    render(
      <CevapBolumu baslik="Adayların özeti" yogun>
        <p>11 açık aday var.</p>
      </CevapBolumu>,
    );
    const bolum = screen.getByRole('region', { name: 'Adayların özeti' });
    expect(bolum).toHaveTextContent('11 açık aday var.');
    expect(bolum).toHaveAttribute('data-katalog', 'cevap-bolumu');
  });

  it('başlık yoksa aria-labelledby koymaz', () => {
    const { container } = render(
      <CevapBolumu>
        <p>Metin</p>
      </CevapBolumu>,
    );
    expect(container.querySelector('[aria-labelledby]')).toBeNull();
  });
});
