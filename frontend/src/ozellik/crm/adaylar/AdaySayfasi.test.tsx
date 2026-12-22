/**
 * Kabul cümlesi: Bir adayın sayfasında yazılan taslak ve sonuç cümlesi başka adaya taşınmaz.
 * Yönlendirici aynı adres için bileşeni yeniden kurmaz. Bu yüzden sayfa gövdesi kayıt koduyla
 * anahtarlanır.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { OturumPortuSaglayici, type Oturum } from '@/baglanti/oturum';
import AdaySayfasi from './AdaySayfasi';

const OTURUM: Oturum = {
  kullanici: { ad: 'Deneme Kişi', eposta: 'deneme@ornek.test' },
  roller: ['ortak'],
  aktifRol: 'ortak',
  ortakKodu: 'istoc-cozum-05',
  proje: 'istoc',
};

// jsdom IntersectionObserver sağlamaz. Ant Design X balon listesi bunu kullanır.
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

describe('AdaySayfasi', () => {
  it('bir adaya yazılan not taslağı başka adayın sayfasına taşınmaz', async () => {
    ornekRolSec('ortak');
    const kok = createRootRoute();
    const sayfa = createRoute({
      getParentRoute: () => kok,
      path: '/crm/adaylar/$adayKodu',
      component: () => <AdaySayfasi adresKimligi="crm-aday" />,
    });
    const yonlendirici = createRouter({
      routeTree: kok.addChildren([sayfa]),
      history: createMemoryHistory({ initialEntries: ['/crm/adaylar/ADY-0001'] }),
    });
    const istemci = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={istemci}>
        <OturumPortuSaglayici
          port={{
            mevcutOturum: () => Promise.resolve(OTURUM),
            girisYap: () => Promise.resolve(OTURUM),
            cikisYap: () => Promise.resolve(),
            csrfBelirteci: () => null,
          }}
        >
          <RouterProvider router={yonlendirici} />
        </OturumPortuSaglayici>
      </QueryClientProvider>,
    );

    expect(
      await screen.findByRole('heading', { name: 'Ayşe Korkmaz' }, { timeout: 15_000 }),
    ).toBeInTheDocument();
    const not = screen.getByRole('textbox', { name: 'Yeni not' });
    await userEvent.type(not, 'Yalnız Ayşe Hanım için taslak.');
    expect(not).toHaveValue('Yalnız Ayşe Hanım için taslak.');

    await act(() =>
      yonlendirici.navigate({ to: '/crm/adaylar/$adayKodu', params: { adayKodu: 'ADY-0002' } }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Mehmet Öztürk' }, { timeout: 15_000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Yeni not' })).toHaveValue('');
  }, 40_000);
});
