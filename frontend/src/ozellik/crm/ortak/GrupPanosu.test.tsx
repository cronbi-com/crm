/** Kabul cümlesi: Kullanıcı sıralama seçince panonun kartları da o sırayla durur. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { GrupPanosu } from './GrupPanosu';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => sunucu.resetHandlers());
afterAll(() => sunucu.close());

it.each([
  [false, ['A', 'B', 'C']],
  [true, ['C', 'A', 'B']],
])('sirali=%s iken kartların sırası %j olur', async (sirali, beklenen) => {
  sunucu.use(
    http.get('*/crm/gruplar', () =>
      HttpResponse.json({
        gruplar: [{ kod: 'g', ad: 'Bir kurum', sayi: 3, kayit_kodlari: ['A', 'B', 'C'] }],
      }),
    ),
  );
  const kok = createRootRoute({
    component: () => (
      <GrupPanosu
        liste="kisi"
        etiket="Pano"
        kartlar={['C', 'A', 'B'].map((kod) => ({ kod }))}
        sirali={sirali}
        sayiCumlesi={(sayi) => `${sayi} kişi`}
        kartCiz={({ kod }) => (
          <span key={kod} data-testid="kart">
            {kod}
          </span>
        )}
      />
    ),
  });
  const yonlendirici = createRouter({
    routeTree: kok,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={yonlendirici} />
    </QueryClientProvider>,
  );
  const kartlar = await screen.findAllByTestId('kart');
  expect(kartlar.map((k) => k.textContent)).toEqual(beklenen);
});
