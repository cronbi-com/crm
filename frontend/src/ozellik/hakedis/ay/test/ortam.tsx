import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { render } from '@testing-library/react';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import type { Rol } from '@/baglanti/oturum';
import { sarmalayici } from '@/test/sarmalayici';
import { AySayfasi } from '../AySayfasi';

/**
 * Bu ekranın testleri için küçük ortam.
 * Sahte oturum ve sorgu istemcisi ortak yardımcıdan gelir: `src/test/sarmalayici.tsx`.
 */

/** Örnek API'nin rolünü ve oturumun rolünü birlikte seçer. Sarmalayıcı döndürür. */
export function rolSarmalayicisi(rol: Rol) {
  ornekRolSec(rol);
  return sarmalayici(rol);
}

/**
 * Ekranı verilen adreste çizer.
 * `ayRotasi` yanlışsa yalnız kök rota kurulur. Böylece parametresiz açılış da sınanır.
 */
export function adresteCiz(yol: string, rol: Rol, ayRotasi = true) {
  const Sarmalayici = rolSarmalayicisi(rol);
  const kok = ayRotasi ? createRootRoute() : createRootRoute({ component: AySayfasi });
  const agac = ayRotasi
    ? kok.addChildren([
        createRoute({ getParentRoute: () => kok, path: '/hakedis/$ay', component: AySayfasi }),
      ])
    : kok;
  const yonlendirici = createRouter({
    routeTree: agac,
    history: createMemoryHistory({ initialEntries: [yol] }),
  });
  return render(
    <Sarmalayici>
      <RouterProvider router={yonlendirici} />
    </Sarmalayici>,
  );
}
