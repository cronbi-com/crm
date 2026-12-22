import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';

describe('TutarCumlesi', () => {
  it('tutarı biçimleyip cümlenin içine yerleştirir', () => {
    const { container } = render(
      <TutarCumlesi deger={12450} kalip="Bu ay {{tutar}} kazandınız." />,
    );
    expect(container).toHaveTextContent('Bu ay 12.450 ₺ kazandınız.');
  });

  it('tutarı varsayılan olarak vurgular', () => {
    render(<TutarCumlesi deger={12450} kalip="Bu ay {{tutar}} kazandınız." />);
    const vurgu = screen.getByText('12.450 ₺');
    expect(vurgu.tagName).toBe('STRONG');
  });

  it('vurgu kapalıysa tutarı düz yazar', () => {
    render(<TutarCumlesi deger={22068.69} kalip="Müşteri {{tutar}} ödedi." vurgu={false} />);
    const tutar = screen.getByText('22.068,69 ₺');
    expect(tutar.tagName).not.toBe('STRONG');
  });

  it('kalıpta tutar yeri yoksa hata verir', () => {
    expect(() => render(<TutarCumlesi deger={5} kalip="Tutar yok." />)).toThrow(RangeError);
  });
});
