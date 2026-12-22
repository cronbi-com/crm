import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { UyariKutusu } from '@/katalog/UyariKutusu';

describe('UyariKutusu', () => {
  it('"Uyarı" sözünü ve uyarı ikonunu gösterir', () => {
    const { container } = render(<UyariKutusu>Fatura eksik.</UyariKutusu>);
    expect(screen.getByText('Uyarı')).toBeVisible();
    expect(container.querySelector('.anticon-warning')).not.toBeNull();
    expect(container.querySelector('.anticon-info-circle')).toBeNull();
  });

  it('durum bildirimi olarak okunur', () => {
    render(<UyariKutusu baslik="Fatura eksik">Kasım faturanızı yükleyin.</UyariKutusu>);
    const kutu = screen.getByRole('status');
    expect(kutu).toHaveTextContent('Fatura eksik');
    expect(kutu).toHaveTextContent('Kasım faturanızı yükleyin.');
  });

  it('bilgi kutusundan farklı görünür', () => {
    render(<UyariKutusu>A</UyariKutusu>);
    render(<BilgiKutusu>B</BilgiKutusu>);
    const uyariKutusu = screen.getByRole('status');
    const bilgiKutusu = screen.getByRole('note');
    expect(uyariKutusu).not.toHaveTextContent('Bilgi');
    expect(bilgiKutusu).not.toHaveTextContent('Uyarı');
    expect(uyariKutusu.className).not.toBe(bilgiKutusu.className);
    expect(uyariKutusu.getAttribute('data-tur')).toBe('uyari');
    expect(bilgiKutusu.getAttribute('data-tur')).toBe('bilgi');
  });
});
