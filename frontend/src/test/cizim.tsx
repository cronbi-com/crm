import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { OturumPortuSaglayici, type Oturum } from '@/baglanti/oturum';
import { sahteOturumPortu } from './sahteOturum';

export function testSorguIstemcisi(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

/** Bir parçayı yönlendirici, sorgu istemcisi ve sahte oturumla çizer. */
export function yonlendiriciIleCiz(
  icerik: ReactNode,
  { yol = '/', oturum = null }: { yol?: string; oturum?: Oturum | null } = {},
) {
  const kok = createRootRoute({ component: () => <>{icerik}</> });
  const yonlendirici = createRouter({
    routeTree: kok,
    history: createMemoryHistory({ initialEntries: [yol] }),
  });
  const istemci = testSorguIstemcisi();
  return render(
    <QueryClientProvider client={istemci}>
      <OturumPortuSaglayici port={sahteOturumPortu(oturum)}>
        <RouterProvider router={yonlendirici} />
      </OturumPortuSaglayici>
    </QueryClientProvider>,
  );
}
