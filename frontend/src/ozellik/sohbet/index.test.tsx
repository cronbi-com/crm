import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TemaKaynagi, TemaModu } from '@/tasarim';

type Pencere = { CronbiSohbet?: unknown };

/** Testin elle değiştirdiği tema kaynağı. */
function elleTemaKaynagi(ilk: TemaModu) {
  let mod = ilk;
  const dinleyenler = new Set<() => void>();
  const kaynak: TemaKaynagi = {
    oku: () => mod,
    aboneOl(bildir) {
      dinleyenler.add(bildir);
      return () => dinleyenler.delete(bildir);
    },
  };
  return {
    kaynak,
    degistir(yeni: TemaModu) {
      mod = yeni;
      dinleyenler.forEach((bildir) => bildir());
    },
  };
}

/** Sayfa adresi modül yüklenirken okur. Bu yüzden her test modülleri yeniden yükler. */
async function sayfayiCiz(sohbetAdresi: string, ilkTema: TemaModu = 'aydinlik') {
  vi.resetModules();
  vi.stubEnv('VITE_SOHBET_ADRESI', sohbetAdresi);
  const { TasarimSaglayici } = await import('@/tasarim');
  const { default: SohbetSayfasi } = await import('./index');
  const tema = elleTemaKaynagi(ilkTema);
  render(
    <TasarimSaglayici temaKaynagi={tema.kaynak}>
      <SohbetSayfasi adresKimligi="sohbet" />
    </TasarimSaglayici>,
  );
  return tema;
}

describe('SohbetSayfasi', () => {
  beforeEach(() => {
    delete (window as unknown as Pencere).CronbiSohbet;
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    delete (window as unknown as Pencere).CronbiSohbet;
  });

  it('sohbet adresi verilmemişse yalın bir cümle yazar ve modülü yüklemez', async () => {
    await sayfayiCiz('');
    expect(await screen.findByText('Sohbet şu anda kullanılamıyor.')).toBeInTheDocument();
    expect(document.querySelector('script[src*="sohbet-modul"]')).toBeNull();
  });

  it('modülü panelin temasıyla bağlar: aydınlık tema açık, karanlık tema koyu olur', async () => {
    const bagla = vi.fn(() => ({ kaldir: vi.fn(), temaAyarla: vi.fn() }));
    (window as unknown as Pencere).CronbiSohbet = { sohbetModulunuBagla: bagla };
    await sayfayiCiz('http://sohbet.ornek.test', 'karanlik');
    await waitFor(() => expect(bagla).toHaveBeenCalledTimes(1));
    const secenekler = (bagla.mock.calls[0] as unknown as [HTMLElement, { tema: string }])[1];
    expect(secenekler.tema).toBe('koyu');
  });

  it('panelin teması değişince modüle bildirir, modülü yeniden bağlamaz', async () => {
    const temaAyarla = vi.fn();
    const bagla = vi.fn(() => ({ kaldir: vi.fn(), temaAyarla }));
    (window as unknown as Pencere).CronbiSohbet = { sohbetModulunuBagla: bagla };
    const tema = await sayfayiCiz('http://sohbet.ornek.test', 'aydinlik');
    await waitFor(() => expect(bagla).toHaveBeenCalledTimes(1));
    expect((bagla.mock.calls[0] as unknown as [HTMLElement, { tema: string }])[1].tema).toBe(
      'acik',
    );

    act(() => tema.degistir('karanlik'));

    await waitFor(() => expect(temaAyarla).toHaveBeenLastCalledWith('koyu'));
    expect(bagla).toHaveBeenCalledTimes(1);
  });
});
