import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';

describe('SayfaBasligi', () => {
  it('tek bir h1 başlık çizer', () => {
    render(<SayfaBasligi baslik="Bugün" />);
    const basliklar = screen.getAllByRole('heading', { level: 1 });
    expect(basliklar).toHaveLength(1);
    expect(basliklar[0]).toHaveTextContent('Bugün');
  });

  it('açıklamayı düz paragraf olarak çizer', () => {
    render(<SayfaBasligi baslik="Bugün" aciklama="Bu ay ne kadar kazandınız?" />);
    const aciklama = screen.getByText('Bu ay ne kadar kazandınız?');
    expect(aciklama.tagName).toBe('P');
  });

  it('açıklama yoksa paragraf çizmez', () => {
    const { container } = render(<SayfaBasligi baslik="Bugün" />);
    expect(container.querySelector('p')).toBeNull();
  });

  it('üst yuvayı başlıktan önce çizer', () => {
    render(<SayfaBasligi baslik="Hakediş" ust={<a href="/">Geri dönün</a>} />);
    const baglanti = screen.getByRole('link', { name: 'Geri dönün' });
    const baslik = screen.getByRole('heading', { level: 1 });
    expect(
      baglanti.compareDocumentPosition(baslik) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});
