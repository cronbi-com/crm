import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { UretimEtiketi, veriZamaniMetni } from '@/katalog/UretimEtiketi';

describe('UretimEtiketi', () => {
  it('kural üretimini söyler', () => {
    render(<UretimEtiketi uretim="kural" />);
    expect(screen.getByText('Kurallar hesapladı')).toBeInTheDocument();
  });

  it('yapay zekâ üretimini söyler', () => {
    render(<UretimEtiketi uretim="yapay-zeka" />);
    expect(screen.getByText('Yapay zekâ yazdı')).toBeInTheDocument();
  });

  it('örnek veriyi söyler', () => {
    render(<UretimEtiketi uretim="ornek" />);
    expect(screen.getByText('Örnek veri')).toBeInTheDocument();
  });

  it('veri zamanını gün adı ve saatle yazar', () => {
    expect(veriZamaniMetni('2026-11-19T02:10:00')).toBe('19 Kasım 2026 Perşembe 02.10');
    expect(veriZamaniMetni('2026-11-19')).toBe('19 Kasım 2026 Perşembe');
    expect(veriZamaniMetni('dün')).toBeNull();
  });
});
