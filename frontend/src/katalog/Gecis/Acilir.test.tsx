import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Acilir } from './Acilir';

/**
 * Kabul cümlesi: Akışta beliren ve kaybolan parça iki yönde de hareketle gelir ve gider.
 * Parça kapanınca anlam hemen güncellenir. İçerik çıkış hareketi bitince kaldırılır.
 * Kullanıcı hareket bitmeden geri açarsa içerik yeniden kurulmaz, hareket kaldığı yerden döner.
 */
function gecisiAc(sure: string) {
  const asil = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((oge, sozde) => {
    const stil = asil(oge, sozde);
    return new Proxy(stil, {
      get: (hedef, ad) => {
        if (ad === 'transitionDuration') return sure;
        const deger: unknown = Reflect.get(hedef, ad);
        return typeof deger === 'function' ? deger.bind(hedef) : deger;
      },
    });
  });
}

function kap(): HTMLElement {
  return document.querySelector('[data-gecis="acilir"]') as HTMLElement;
}

afterEach(() => vi.restoreAllMocks());

describe('Acilir', () => {
  it('açıkken içeriği gösterir ve ortak açılan bölüm kalıbını kullanır', () => {
    render(
      <Acilir acik>
        <p>Neden kötü buldunuz?</p>
      </Acilir>,
    );
    expect(kap()).toHaveAttribute('data-acik');
    expect(kap()).not.toHaveAttribute('inert');
    expect(screen.getByText('Neden kötü buldunuz?')).toBeInTheDocument();
  });

  it('kapalı başlarsa içerik çizilmez', () => {
    render(
      <Acilir acik={false}>
        <p>Neden kötü buldunuz?</p>
      </Acilir>,
    );
    expect(kap()).not.toHaveAttribute('data-acik');
    expect(kap()).toHaveAttribute('inert');
    expect(screen.queryByText('Neden kötü buldunuz?')).toBeNull();
  });

  it('kapanınca anlam hemen güncellenir ve içerik çıkış hareketi bitince kalkar', () => {
    gecisiAc('0.12s');
    const { rerender } = render(
      <Acilir acik>
        <p>Neden kötü buldunuz?</p>
      </Acilir>,
    );
    rerender(<Acilir acik={false}>{null}</Acilir>);
    // Durum hemen kapalıdır: içerik odaklanamaz ve ekran okuyucudan gizlidir.
    expect(kap()).not.toHaveAttribute('data-acik');
    expect(kap()).toHaveAttribute('inert');
    // İçerik silikleşirken ekranda kalır. Yoksa çıkış hareketi boş kutuda oynar.
    expect(screen.getByText('Neden kötü buldunuz?')).toBeInTheDocument();
    // Başka bir özelliğin geçişi içeriği kaldırmaz.
    fireEvent.transitionEnd(kap(), { propertyName: 'display' });
    expect(screen.getByText('Neden kötü buldunuz?')).toBeInTheDocument();
    fireEvent.transitionEnd(kap(), { propertyName: 'opacity' });
    expect(screen.queryByText('Neden kötü buldunuz?')).toBeNull();
  });

  it('hareket bitmeden geri açılırsa içerik yeniden kurulmaz', () => {
    gecisiAc('0.12s');
    const { rerender } = render(
      <Acilir acik>
        <input aria-label="Neden" defaultValue="" />
      </Acilir>,
    );
    const girdi = screen.getByRole('textbox', { name: 'Neden' });
    fireEvent.change(girdi, { target: { value: 'Yanlış sayı' } });
    rerender(
      <Acilir acik={false}>
        <input aria-label="Neden" defaultValue="" />
      </Acilir>,
    );
    rerender(
      <Acilir acik>
        <input aria-label="Neden" defaultValue="" />
      </Acilir>,
    );
    // Aynı öğe durur. Tarayıcı saydamlık geçişini kaldığı yerden geri çevirir.
    expect(screen.getByRole('textbox', { name: 'Neden' })).toBe(girdi);
    expect(girdi).toHaveValue('Yanlış sayı');
    expect(kap()).toHaveAttribute('data-acik');
    // Eski kapanışın bitiş olayı geç gelse de açık içerik kalkmaz.
    act(() => {
      fireEvent.transitionEnd(kap(), { propertyName: 'opacity' });
    });
    expect(screen.getByRole('textbox', { name: 'Neden' })).toBeInTheDocument();
  });

  it('hareket yoksa (az hareket tercihi) içerik hemen kalkar', () => {
    gecisiAc('0s');
    const { rerender } = render(
      <Acilir acik>
        <p>Neden kötü buldunuz?</p>
      </Acilir>,
    );
    rerender(<Acilir acik={false}>{null}</Acilir>);
    expect(screen.queryByText('Neden kötü buldunuz?')).toBeNull();
  });
});
