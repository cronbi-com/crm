import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { NumaraliAdimlar } from '@/katalog/NumaraliAdimlar';

const adimlar = [
  { metin: 'Kasım faturanızı kesin.', durum: 'yapildi' as const },
  { metin: 'Faturayı sisteme yükleyin.', durum: 'siradaki' as const },
  { metin: 'Ödemeyi bekleyin.' },
];

describe('NumaraliAdimlar', () => {
  it('sıralı liste çizer', () => {
    render(<NumaraliAdimlar adimlar={adimlar} />);
    const liste = screen.getByRole('list');
    expect(liste.tagName).toBe('OL');
    expect(within(liste).getAllByRole('listitem')).toHaveLength(3);
  });

  it('numaraları metin olarak gösterir', () => {
    render(<NumaraliAdimlar adimlar={adimlar} />);
    const ogeler = screen.getAllByRole('listitem');
    expect(ogeler[0]).toHaveTextContent('1');
    expect(ogeler[2]).toHaveTextContent('3');
  });

  it('yapılan adımda "Yapıldı" sözü ve ikon vardır', () => {
    render(<NumaraliAdimlar adimlar={adimlar} />);
    const [ilk] = screen.getAllByRole('listitem');
    expect(ilk).toHaveTextContent('Yapıldı');
    expect(ilk?.querySelector('[data-ikon="yapildi"]')).not.toBeNull();
  });

  it('sıradaki adımı sözle belirtir', () => {
    render(<NumaraliAdimlar adimlar={adimlar} />);
    expect(screen.getAllByRole('listitem')[1]).toHaveTextContent('Sıradaki iş');
  });

  it('başlık verilince listeyi başlıkla adlandırır', () => {
    render(<NumaraliAdimlar baslik="Yapılacaklar" adimlar={adimlar} />);
    expect(screen.getByRole('heading', { name: 'Yapılacaklar' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Yapılacaklar' })).toBeInTheDocument();
  });
});
