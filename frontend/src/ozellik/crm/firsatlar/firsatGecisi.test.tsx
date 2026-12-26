/**
 * Kabul cümlesi: Satışçı fırsatı süzdüğü listeden ya da panodan açar.
 * "Sıradaki fırsat" aynı listede ilerler. Panodan açılan fırsatta aynı sütunda kalır.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { sayfaCiz } from '../test/sayfaCiz';
import FirsatSayfasi from './FirsatSayfasi';
import { useFirsatPanosu } from './useFirsatPanosu';

class GozlemciYerine {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

beforeAll(() => {
  vi.stubGlobal('IntersectionObserver', GozlemciYerine);
  sunucu.listen({ onUnhandledFrame: 'error' });
});
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => {
  sunucu.close();
  vi.unstubAllGlobals();
});

const adresi = (baglanti: HTMLElement) =>
  new URL(baglanti.getAttribute('href') ?? '', 'https://ornek.test');

describe('Fırsat bağlantıları', () => {
  it('listenin sırasını ve pano sütununu adreste taşır', async () => {
    const pano = hookCiz(
      useFirsatPanosu,
      'ortak',
      '/crm/firsatlar',
      '/crm/firsatlar?sirala=-tutar',
    );
    const { asamalar } = await bekle(pano, (m) => m.kartlar.length > 0);
    for (const kart of asamalar.flatMap((asama) => asama.kartlar)) {
      const adres = new URL(kart.adres, 'https://ornek.test');
      expect(adres.pathname).toBe(`/crm/firsatlar/${kart.kod}`);
      expect(adres.searchParams.get('sirala')).toBe('-tutar');
      expect(adres.searchParams.get('sutun')).toBe(kart.asamaKodu);
    }
  });

  it('tabloda sütunu taşımaz, görünümü taşır', async () => {
    const yol = '/crm/firsatlar?gorunum=tablo';
    const tablo = hookCiz(useFirsatPanosu, 'ortak', '/crm/firsatlar', yol);
    const { kartlar } = await bekle(tablo, (m) => m.kartlar.length > 0);
    const kart = kartlar[0];
    expect(kart?.adres).toBe(`/crm/firsatlar/${kart?.kod}?gorunum=tablo`);
  });
});

describe('Fırsat sayfasındaki geçiş', () => {
  const ac = (yol: string) =>
    sayfaCiz(
      () => <FirsatSayfasi adresKimligi="crm-firsat" />,
      'ortak',
      '/crm/firsatlar/$firsatKodu',
      yol,
    );

  it('listedeki yeri ve sıradaki fırsatı gösterir, süzgeci korur', async () => {
    ac('/crm/firsatlar/FRS-0001?sirala=ad');
    const gecis = await screen.findByRole('navigation', { name: 'Fırsatlar arasında geçiş' });
    expect(
      within(gecis).getByText(/^Listede \d+\. fırsat\. Toplam \d+ fırsat var\.$/),
    ).toBeVisible();
    const baglantilar = within(gecis).getAllByRole('link');
    expect(baglantilar.length).toBeGreaterThan(0);
    for (const baglanti of baglantilar) {
      expect(baglanti).toHaveAccessibleName(/^(Önceki|Sıradaki) fırsat: /);
      expect(adresi(baglanti).searchParams.get('sirala')).toBe('ad');
    }
    for (const geri of screen.getAllByRole('link', { name: /Fırsatlara dönün/ })) {
      expect(adresi(geri).searchParams.get('sirala')).toBe('ad');
    }
  });

  it('fırsat o sütunda değilse bunu söyler', async () => {
    ac('/crm/firsatlar/FRS-0001?sutun=gorusme');
    await waitFor(() =>
      expect(screen.getByText('Bu fırsat seçtiğiniz listede yok.')).toBeVisible(),
    );
    expect(adresi(screen.getByRole('link', { name: /^Sıradaki fırsat: / })).search).toBe(
      '?sutun=gorusme',
    );
  });
});
