import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ORNEK_MODEL } from '@/katalog/VeriGorunumu/ornekVeri';
import { VeriTablosu } from './VeriTablosu';

describe('VeriTablosu', () => {
  it('tabloyu kendi kaydırma bölgesi içinde gösterir', () => {
    render(<VeriTablosu model={ORNEK_MODEL} baslik="Ödüller" />);
    const bolge = screen.getByRole('region', { name: 'Ödüller tablosu' });
    expect(bolge).toHaveAttribute('tabindex', '0');
    expect(within(bolge).getByRole('table')).toBeInTheDocument();
  });

  it('sütun başlıklarını ve uzun adları bölmeden gösterir', () => {
    render(<VeriTablosu model={ORNEK_MODEL} baslik="Ödüller" />);
    const basliklar = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(basliklar).toEqual(['Ödül adı', 'Kayıt kodu', 'Tutar', 'Tarih', 'Durum', 'Açıklama']);
    expect(screen.getByText('Mevcut müşteri tavsiye ödülü')).toBeInTheDocument();
    expect(screen.getByText('istoc-cozum-01')).toBeInTheDocument();
  });

  it('sütunlara içerik türüne göre en az genişlik verir', () => {
    render(<VeriTablosu model={ORNEK_MODEL} baslik="Ödüller" />);
    const tarihBasligi = screen.getByRole('columnheader', { name: 'Tarih' });
    expect(tarihBasligi.style.minWidth).toBe('14rem');
  });

  it('bağlantı verilince birincil hücreyi bağlantı yapar', () => {
    render(
      <VeriTablosu
        model={{ ...ORNEK_MODEL, satirBaglantisi: (s) => `/oduller/${s.kimlik}` }}
        baslik="Ödüller"
      />,
    );
    expect(screen.getByRole('link', { name: 'Yeni mağaza açılış ödülü' })).toHaveAttribute(
      'href',
      '/oduller/istoc-cozum-02',
    );
  });
});
