/**
 * Kabul cümlesi: Kayıt araması üst çubuktadır ve tek dokunuşla açılır.
 * Asistanın olmadığı kurulumda Ctrl+K arama sayfasını açar. Asistan varsa kısayol asistanındır.
 */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { yonlendiriciIleCiz } from '@/test/cizim';

const OGELER = [{ kimlik: 'crm-ara', yol: '/crm/ara', etiket: 'Arama' }];

afterEach(() => {
  vi.doUnmock('@/baglanti/kip');
  vi.resetModules();
});

async function girisiYukle(asistan: boolean) {
  vi.resetModules();
  vi.doMock('@/baglanti/kip', async (asil) => ({
    ...(await asil<object>()),
    ASISTAN_ACIK: asistan,
  }));
  return (await import('./AramaGirisi')).AramaGirisi;
}

describe('üst çubuktaki kayıt araması', () => {
  it('iki kabukta da adı olan bir bağlantıdır', async () => {
    const AramaGirisi = await girisiYukle(true);
    yonlendiriciIleCiz(<AramaGirisi ogeler={OGELER} kisa />);
    const baglanti = await screen.findByRole('link', { name: 'Kayıt arayın' });
    expect(baglanti).toHaveAttribute('href', '/crm/ara');
    expect(baglanti).not.toHaveAttribute('aria-keyshortcuts');
  });

  it('rol arama sayfasını görmüyorsa çizilmez', async () => {
    const AramaGirisi = await girisiYukle(true);
    yonlendiriciIleCiz(
      <>
        <AramaGirisi ogeler={[]} />
        <p>sayfa</p>
      </>,
    );
    await screen.findByText('sayfa');
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('asistan kapalıyken Ctrl+K arama sayfasına gider, açıkken karışmaz', async () => {
    for (const asistan of [false, true]) {
      const AramaGirisi = await girisiYukle(asistan);
      const { unmount } = yonlendiriciIleCiz(<AramaGirisi ogeler={OGELER} />);
      await screen.findByRole('link', { name: 'Kayıt arayın' });
      const olay = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, cancelable: true });
      fireEvent(window, olay);
      await waitFor(() => expect(olay.defaultPrevented).toBe(!asistan));
      unmount();
    }
  });
});
