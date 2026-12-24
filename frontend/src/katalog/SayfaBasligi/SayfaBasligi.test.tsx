import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { KabukBasligiSaglayici } from '@/uygulama/hooks/useKabukBasligi';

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

  it('kabuk aynı adı yazıyorsa başlığı ikinci kez çizmez ama h1 sayfada kalır', () => {
    render(
      <KabukBasligiSaglayici baslik="Bugün">
        <SayfaBasligi baslik="Bugün" aciklama="Bugün ne yapmalıyım?" />
      </KabukBasligiSaglayici>,
    );
    const basliklar = screen.getAllByRole('heading', { level: 1 });
    expect(basliklar).toHaveLength(1);
    expect(basliklar[0]).toHaveTextContent('Bugün');
    expect(basliklar[0]).toHaveAttribute('data-gorunmez');
    expect(screen.getByText('Bugün ne yapmalıyım?')).toBeInTheDocument();
  });

  it('kabuk başka bir ad yazıyorsa başlık görünür kalır', () => {
    render(
      <KabukBasligiSaglayici baslik="Bir ortak">
        <SayfaBasligi baslik="Zeynep Doğan" />
      </KabukBasligiSaglayici>,
    );
    expect(screen.getByRole('heading', { level: 1 })).not.toHaveAttribute('data-gorunmez');
  });

  it('kabuk ad yazmıyorsa başlık görünür kalır', () => {
    render(<SayfaBasligi baslik="Bugün" />);
    expect(screen.getByRole('heading', { level: 1 })).not.toHaveAttribute('data-gorunmez');
  });

  it('özet verilince özeti başlığın yanına yazar, soruyu yalnız ekran okuyucu okur', () => {
    render(
      <SayfaBasligi
        baslik="Adaylarım"
        aciklama="Bugün hangi adayla ilgilenmeliyim?"
        ozet="11 açık aday var."
      />,
    );
    expect(screen.getByText('11 açık aday var.')).toBeVisible();
    expect(screen.getByText('Bugün hangi adayla ilgilenmeliyim?')).toHaveAttribute(
      'data-gorunmez',
      'true',
    );
  });
});
