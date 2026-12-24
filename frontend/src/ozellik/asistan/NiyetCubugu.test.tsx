/**
 * Kabul cümlesi: Modül başka bir panelin içindeyken asistanın yalnız çekmecesi vardır.
 * Düğme ve Ctrl+K orada çizilmez. "Asistana sorun" çekmeceyi açar.
 */
import { act, fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { asistanaSorOlayiYayinla } from '@/uygulama/hooks/asistanaSor';
import { NiyetCubugu } from './NiyetCubugu';
import { asistanIleCiz } from './test/ciz';

const SORU = {
  nesne: { tur: 'ay', kimlik: '2026-11' },
  konu: 'Kasım 2026 hakedişi',
  soru: 'Kasım 2026 hakedişini açıklayın.',
};

describe('NiyetCubugu', () => {
  it('uygulamada düğmeyi çizer', async () => {
    asistanIleCiz(<NiyetCubugu />);
    const dugme = await screen.findByRole('button');
    expect(dugme).toHaveAttribute('aria-haspopup', 'dialog');
  });

  it('yalnız çekmece istenince düğme ve kısayol yoktur, soru çekmeceyi açar', async () => {
    asistanIleCiz(
      <>
        <p>Sayfa</p>
        <NiyetCubugu yalnizCekmece />
      </>,
    );
    await screen.findByText('Sayfa');
    expect(screen.queryByRole('button')).toBeNull();
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(screen.queryByRole('dialog')).toBeNull();

    let islendi = false;
    act(() => {
      islendi = asistanaSorOlayiYayinla(SORU);
    });
    expect(islendi).toBe(true);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});
