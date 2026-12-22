import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VeriGorunumu } from './VeriGorunumu';
import { enAzGenislik } from './model';
import { ORNEK_MODEL } from './ornekVeri';

function ekranGenisligi(genis: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation((sorgu: string) => ({
    matches: genis && sorgu === '(min-width: 1024px)',
    media: sorgu,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  }));
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('VeriGorunumu', () => {
  it('dar ekranda satır listesi gösterir, tablo göstermez', () => {
    ekranGenisligi(false);
    render(<VeriGorunumu model={ORNEK_MODEL} baslik="Ödüller" />);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Ödüller' })).toBeInTheDocument();
  });

  it('geniş ekranda tablo gösterir', () => {
    ekranGenisligi(true);
    render(<VeriGorunumu model={ORNEK_MODEL} baslik="Ödüller" />);
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Ödüller' })).not.toBeInTheDocument();
  });
});

describe('enAzGenislik', () => {
  it('içerik türüne göre en az genişlik verir', () => {
    expect(enAzGenislik({ anahtar: 'a', baslik: 'A', deger: () => '', tur: 'kimlik' })).toBe(
      '12rem',
    );
    expect(enAzGenislik({ anahtar: 'a', baslik: 'A', deger: () => '', tur: 'tutar' })).toBe('9rem');
    expect(enAzGenislik({ anahtar: 'a', baslik: 'A', deger: () => '', tur: 'tarih' })).toBe(
      '14rem',
    );
    expect(enAzGenislik({ anahtar: 'a', baslik: 'A', deger: () => '', tur: 'durum' })).toBe('8rem');
    expect(enAzGenislik({ anahtar: 'a', baslik: 'A', deger: () => '', enAzGenislik: 20 })).toBe(
      '20rem',
    );
  });
});
