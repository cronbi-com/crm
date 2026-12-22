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

/** Bir hata ekranını yönlendiriciyle çizer. */
export function giristeCizHata(icerik: ReactNode, yol = '/sorun') {
  const kok = createRootRoute({ component: () => <Outlet /> });
  const sayfa = createRoute({ getParentRoute: () => kok, path: '/sorun', component: () => icerik });
  return render(
    <RouterProvider
      router={createRouter({
        routeTree: kok.addChildren([sayfa]),
        history: createMemoryHistory({ initialEntries: [yol] }),
      })}
    />,
  );
}
