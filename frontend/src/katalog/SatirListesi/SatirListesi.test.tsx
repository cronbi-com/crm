import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ORNEK_MODEL } from '@/katalog/VeriGorunumu/ornekVeri';
import { SatirListesi } from './SatirListesi';

describe('SatirListesi', () => {
  it('her satırı liste öğesi yapar ve birincil sütunu başlık gibi gösterir', () => {
    render(<SatirListesi model={ORNEK_MODEL} baslik="Ödüller" />);
    const liste = screen.getByRole('list', { name: 'Ödüller' });
    expect(liste.tagName).toBe('UL');
    const [ilk, ...digerleri] = within(liste).getAllByRole('listitem');
    expect(digerleri).toHaveLength(1);
    if (!ilk) throw new Error('İlk satır yok.');
    expect(within(ilk).getByText('Mevcut müşteri tavsiye ödülü')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('diğer sütunları etiket ve değer çifti olarak gösterir', () => {
    render(<SatirListesi model={ORNEK_MODEL} baslik="Ödüller" />);
    const [ilk] = screen.getAllByRole('listitem');
    if (!ilk) throw new Error('İlk satır yok.');
    const terimler = within(ilk)
      .getAllByRole('term')
      .map((t) => t.textContent);
    expect(terimler).toEqual(['Kayıt kodu', 'Tutar', 'Tarih', 'Durum', 'Açıklama']);
    expect(within(ilk).getByText('6.620 ₺')).toBeInTheDocument();
  });

  it('bağlantı verilince bütün satırı bağlantı yapar', () => {
    render(
      <SatirListesi
        model={{ ...ORNEK_MODEL, satirBaglantisi: (s) => `/oduller/${s.kimlik}` }}
        baslik="Ödüller"
      />,
    );
    const baglanti = screen.getByRole('link', { name: /Mevcut müşteri tavsiye ödülü/ });
    expect(baglanti).toHaveAttribute('href', '/oduller/istoc-cozum-01');
  });
});
