import { QueryClientProvider } from '@tanstack/react-query';
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { testSorguIstemcisi } from '@/test/cizim';

/** Bir hata ekranını uygulamadaki gibi yönlendirici ve sorgu istemcisiyle çizer. */
export function giristeCizHata(icerik: ReactNode, yol = '/sorun') {
  const kok = createRootRoute({ component: () => <Outlet /> });
  const sayfa = createRoute({ getParentRoute: () => kok, path: '/sorun', component: () => icerik });
  return render(
    <QueryClientProvider client={testSorguIstemcisi()}>
      <RouterProvider
        router={createRouter({
          routeTree: kok.addChildren([sayfa]),
          history: createMemoryHistory({ initialEntries: [yol] }),
        })}
      />
    </QueryClientProvider>,
  );
}
