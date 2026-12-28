/**
 * Kabul cümlesi: Sol menünün grupları açılıp kapanır, seçim hatırlanır ve açık sayfanın grubu açık gelir.
 * Üst çubuktaki ay seçimi yalnız ayı kullanan ekranda görünür ve orada sayfayı değiştirir.
 */
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryHistory } from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { OturumPortuSaglayici } from '@/baglanti/oturum';
import { testSorguIstemcisi } from '@/test/cizim';
import { matchMediaKur } from '@/test/matchMediaTaklidi';
import { ornekOturum, sahteOturumPortu } from '@/test/sahteOturum';
import { yonlendiriciOlustur } from '@/uygulama/yonlendirici';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'bypass' }));
afterEach(() => {
  sunucu.resetHandlers();
  ornekRolSec('sahip');
  window.localStorage.clear();
});
afterAll(() => sunucu.close());

function ac(yol: string) {
  matchMediaKur(1440);
  ornekRolSec('sahip');
  const yonlendirici = yonlendiriciOlustur(createMemoryHistory({ initialEntries: [yol] }));
  render(
    <QueryClientProvider client={testSorguIstemcisi()}>
      <OturumPortuSaglayici port={sahteOturumPortu(ornekOturum('sahip'))}>
        <RouterProvider router={yonlendirici} />
      </OturumPortuSaglayici>
    </QueryClientProvider>,
  );
  return yonlendirici;
}

async function grupDugmesi(ad: string) {
  const menu = await screen.findByRole('navigation', { name: 'Ana menü' });
  return within(menu).findByRole('button', { name: ad });
}

describe('sol menünün grupları', () => {
  it('grup kapanınca bağlantıları gider, seçim sonraki açılışta hatırlanır', async () => {
    ac('/crm/raporlar');
    const yonetim = await grupDugmesi('Yönetim');
    expect(yonetim).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'Ay kapanışı' })).toBeInTheDocument();

    fireEvent.click(yonetim);
    expect(yonetim).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('link', { name: 'Ay kapanışı' })).not.toBeInTheDocument();

    cleanup();
    ac('/crm/raporlar');
    expect(await grupDugmesi('Yönetim')).toHaveAttribute('aria-expanded', 'false');
    expect(await grupDugmesi('Satış takibi')).toHaveAttribute('aria-expanded', 'true');
  });

  it('açık sayfanın grubu kapalı bırakılmış olsa da açık gelir', async () => {
    window.localStorage.setItem('sp-menu-kapali-gruplar', '["yonetim","satis"]');
    const yonlendirici = ac('/yonetim/ay-kapanisi/2026-09');
    expect(await grupDugmesi('Yönetim')).toHaveAttribute('aria-expanded', 'true');
    expect(await grupDugmesi('Satış takibi')).toHaveAttribute('aria-expanded', 'false');

    await act(() => yonlendirici.navigate({ to: '/crm/raporlar' }));
    await waitFor(async () =>
      expect(await grupDugmesi('Satış takibi')).toHaveAttribute('aria-expanded', 'true'),
    );
    expect(await grupDugmesi('Yönetim')).toHaveAttribute('aria-expanded', 'false');
  });

  it('bozuk kayıt menüyü bozmaz', async () => {
    window.localStorage.setItem('sp-menu-kapali-gruplar', '{bozuk');
    ac('/crm/raporlar');
    expect(await grupDugmesi('Yönetim')).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('"Ayarlar" sayfası', () => {
  it('bir ayar ekranında menüde yalnız "Ayarlar" seçilidir ve dönüş bağlantısı vardır', async () => {
    const yonlendirici = ac('/crm/ayarlar/urunler');
    const menu = await screen.findByRole('navigation', { name: 'Ana menü' });
    const ayarlar = await within(menu).findByRole('link', { name: 'Ayarlar' });
    await waitFor(() => expect(ayarlar).toHaveAttribute('aria-current', 'page'));
    expect(within(menu).getByRole('link', { name: 'Hesap bağlantıları' })).not.toHaveAttribute(
      'aria-current',
    );

    const sayfa = screen.getByRole('main');
    fireEvent.click(await within(sayfa).findByRole('link', { name: 'Ayarlar' }));
    await waitFor(() => expect(yonlendirici.state.location.pathname).toBe('/crm/ayarlar'));
    const genel = await within(sayfa).findByRole('region', { name: 'Genel ayarlar' });
    expect(within(genel).getByRole('link', { name: /^Ürünler/ })).toHaveAttribute(
      'href',
      '/crm/ayarlar/urunler',
    );
  }, 20_000);
});

describe('üst çubuktaki ay seçimi', () => {
  it('satış takibi ekranında yoktur', async () => {
    ac('/crm/raporlar');
    await grupDugmesi('Yönetim');
    expect(screen.queryByRole('combobox', { name: 'Ay' })).not.toBeInTheDocument();
  });

  it('ay kapanışında adresteki ayı gösterir ve seçilen ayın sayfasını açar', async () => {
    const yonlendirici = ac('/yonetim/ay-kapanisi/2026-10');
    const kutu = await screen.findByRole('combobox', { name: 'Ay' });
    expect(kutu.closest('.ant-select')).toHaveTextContent('Ekim 2026');

    fireEvent.mouseDown(kutu);
    fireEvent.click(await screen.findByTitle('Eylül 2026'));
    await waitFor(() =>
      expect(yonlendirici.state.location.pathname).toBe('/yonetim/ay-kapanisi/2026-09'),
    );
  });
});

it('"Hesabım" girişi kişinin adıyla çıkış düğmesinin yanındadır ve sahip sayfayı açar', async () => {
  const yonlendirici = ac('/crm/raporlar');
  const menu = await screen.findByRole('navigation', { name: 'Ana menü' });
  const hesabim = await within(menu).findByRole('link', { name: /^Hesabım/ });
  expect(hesabim).toHaveAccessibleName(`Hesabım ${ornekOturum('sahip').kullanici.ad}`);
  expect(hesabim.parentElement).toContainElement(
    within(menu).getByRole('button', { name: 'Çıkış yapın' }),
  );
  await act(() => yonlendirici.navigate({ to: '/profil' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Hesabım' })).toBeInTheDocument();
  expect(hesabim).toHaveAttribute('aria-current', 'page');
});
