import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useRouterState,
} from '@tanstack/react-router';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { OturumPortuSaglayici, type OturumPortu } from '@/baglanti/oturum';

/** Giriş sonrası gidilen sayfayı yazar. Testler bu yazıyı arar. */
function HedefSayfa() {
  const adres = useRouterState({ select: (s) => s.location.href });
  return <p>Hedef: {adres}</p>;
}

/**
 * Bir parçayı `/giris` adresinde çizer. Diğer her adres "Hedef: <adres>" yazar.
 * Böylece testler girişten sonra hangi sayfanın açıldığını görür.
 */
export function giristeCiz(
  icerik: ReactNode,
  { port, yol = '/giris', istemci }: { port: OturumPortu; yol?: string; istemci?: QueryClient },
) {
  const kok = createRootRoute({ component: () => <Outlet /> });
  const giris = createRoute({ getParentRoute: () => kok, path: '/giris', component: () => icerik });
  const hedef = createRoute({ getParentRoute: () => kok, path: '$', component: HedefSayfa });
  const ana = createRoute({ getParentRoute: () => kok, path: '/', component: HedefSayfa });
  const yonlendirici = createRouter({
    routeTree: kok.addChildren([giris, ana, hedef]),
    history: createMemoryHistory({ initialEntries: [yol] }),
  });
  const sorgu =
    istemci ?? new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: {} } });
  return {
    istemci: sorgu,
    ...render(
      <QueryClientProvider client={sorgu}>
        <OturumPortuSaglayici port={port}>
          <RouterProvider router={yonlendirici} />
        </OturumPortuSaglayici>
      </QueryClientProvider>,
    ),
  };
}
