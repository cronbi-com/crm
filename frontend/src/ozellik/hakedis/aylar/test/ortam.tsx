import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import { render } from '@testing-library/react';
import type { FunctionComponent } from 'react';
import { OturumPortuSaglayici, type Rol } from '@/baglanti/oturum';
import { matchMediaKur } from '@/test/matchMediaTaklidi';
import { sahteOturumPortu } from '@/test/sahteOturum';
import { rolOturumu } from '@/test/sarmalayici';

/**
 * Yalnız bu klasörün testleri içindir.
 * Sahte oturum ve ekran genişliği ortak yardımcılardan gelir: `src/test/`.
 * Bu ekranın yönlendiricisi burada kurulur.
 */

/** Bir bileşeni verilen adreste, sorgu istemcisi ve sahte oturumla çizer. */
export function adresteCiz(Bilesen: FunctionComponent, yol: string, rol: Rol = 'ortak') {
  const yonlendirici = createRouter({
    routeTree: createRootRoute({ component: Bilesen }),
    history: createMemoryHistory({ initialEntries: [yol] }),
  });
  const istemci = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={istemci}>
      <OturumPortuSaglayici port={sahteOturumPortu(rolOturumu(rol))}>
        <RouterProvider router={yonlendirici} />
      </OturumPortuSaglayici>
    </QueryClientProvider>,
  );
  return yonlendirici;
}

/** Ekran genişliğini sabitler. VeriGorunumu 1024 piksel sorgusunu okur. */
export function genislikSabitle(genislik: number): void {
  matchMediaKur(genislik);
}
