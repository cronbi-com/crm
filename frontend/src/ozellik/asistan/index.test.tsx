/** Kabul cümlesi: Asistan sayfasında geç gelen öneriler, görünen süren işleri aşağı itmez. */
import { act, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { KipliOneri } from '@/baglanti/asistan';
import AsistanSayfasi from './index';
import { asistanIleCiz, ORNEK_ONERILER, sahteAsistan } from './test/ciz';

vi.mock('./CalismaSeridi', () => ({ CalismaSeridi: () => <p>Süren işler</p> }));

function sayfayiCiz(oneriler: () => Promise<KipliOneri[]>) {
  const port = { ...sahteAsistan().port, oneriler };
  asistanIleCiz(<AsistanSayfasi adresKimligi="asistan" />, {
    port,
    rota: { yol: '/', kimlik: 'asistan' },
  });
}

describe('AsistanSayfasi', () => {
  it('süren işler öneriler çizilince görünür', async () => {
    let gonder: (oneriler: KipliOneri[]) => void = () => undefined;
    sayfayiCiz(() => new Promise((coz) => (gonder = coz)));
    await screen.findByRole('textbox', { name: 'Sorunuz' }, { timeout: 15_000 });
    expect(screen.queryByText('Süren işler')).toBeNull();
    act(() => gonder(ORNEK_ONERILER));
    expect(await screen.findByText('Süren işler')).toBeVisible();
    expect(screen.getByText('Bu ay ne kadar kazandım?')).toBeVisible();
  });

  it('öneriler gelmezse süren işler yine görünür', async () => {
    sayfayiCiz(() => Promise.reject(new Error('ağ')));
    expect(await screen.findByText('Süren işler', {}, { timeout: 15_000 })).toBeVisible();
  });
});
