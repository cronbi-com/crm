import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';

describe('YukleniyorDurumu', () => {
  it('meşgul durum bölgesi ve görünür "Yükleniyor" sözü çizer', () => {
    render(<YukleniyorDurumu />);
    const durum = screen.getByRole('status');
    expect(durum).toHaveAttribute('aria-busy', 'true');
    expect(durum).toHaveTextContent('Yükleniyor');
  });

  it('verilen metni gösterir', () => {
    render(<YukleniyorDurumu metin="Hakedişiniz yükleniyor" />);
    expect(screen.getByRole('status')).toHaveTextContent('Hakedişiniz yükleniyor');
  });
});
