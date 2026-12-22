import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { IzAdimlari } from './IzAdimlari';

const adimlar = [
  { blok: 'tahsilat', aciklama: 'Yılmaz Tekstil 12 Kasım 2026 Perşembe günü 22.068 ₺ ödedi.' },
  { blok: 'sahiplik', aciklama: 'Bu müşteriyi siz getirdiniz.' },
  {
    blok: 'oran',
    aciklama: '22.068 ₺ × %30 = 6.620 ₺ hakediş kazandınız.',
    kuralSurumu: '3',
  },
];

describe('IzAdimlari', () => {
  it('varsayılan başlığı ve numaralı adımları gösterir', () => {
    render(<IzAdimlari adimlar={adimlar} />);
    expect(screen.getByRole('heading', { name: 'Bu tutar neden bu kadar?' })).toBeInTheDocument();
    const liste = screen.getByRole('list');
    expect(liste.tagName).toBe('OL');
    const satirlar = within(liste).getAllByRole('listitem');
    expect(satirlar).toHaveLength(3);
    expect(satirlar[0]).toHaveTextContent(
      'Yılmaz Tekstil 12 Kasım 2026 Perşembe günü 22.068 ₺ ödedi.',
    );
  });

  it('kural sürümünü yalnız verilen adımda gösterir', () => {
    render(<IzAdimlari adimlar={adimlar} />);
    expect(screen.getAllByText('Kural sürümü 3')).toHaveLength(1);
  });

  it('başlık değiştirilebilir', () => {
    render(<IzAdimlari adimlar={adimlar} baslik="Hesabın adımları" seviye={3} />);
    expect(screen.getByRole('heading', { level: 3, name: 'Hesabın adımları' })).toBeInTheDocument();
  });
});
