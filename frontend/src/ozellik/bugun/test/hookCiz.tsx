import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { render, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect } from 'vitest';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { OturumPortuSaglayici, type Oturum, type OturumPortu, type Rol } from '@/baglanti/oturum';

function oturumOlustur(rol: Rol): Oturum {
  return {
    kullanici: { ad: 'Deneme Kişi', eposta: 'deneme@ornek.test' },
    roller: [rol],
    aktifRol: rol,
    ortakKodu: null,
    proje: 'istoc',
  };
}

function sahtePort(oturum: Oturum): OturumPortu {
  return {
    mevcutOturum: () => Promise.resolve(oturum),
    girisYap: () => Promise.resolve(oturum),
    cikisYap: () => Promise.resolve(),
    csrfBelirteci: () => null,
  };
}

export interface HookKaydi<T> {
  son: T | null;
  /** Adresin yolu ve sorgusu. */
  yol: () => string;
}

/**
 * Bir görünüm modeli kancasını yönlendirici, sorgu istemcisi ve sahte oturumla çizer.
 * Örnek API aynı rolle cevap verir. `yol` açılacak adrestir.
 */
export function hookCiz<T>(
  kanca: () => T,
  rol: Rol,
  yol = '/',
  /** Verilirse sayfa olarak bu çizilir. Kanca o zaman yalnız modeli verir. */
  icerik: ReactNode = null,
): HookKaydi<T> {
  ornekRolSec(rol);
  const kayit: HookKaydi<T> = { son: null, yol: () => '' };
  function Yakala() {
    kayit.son = kanca();
    return icerik;
  }
  const gecmis = createMemoryHistory({ initialEntries: [yol] });
  const kok = createRootRoute();
  const sayfa = createRoute({
    getParentRoute: () => kok,
    path: yol.split('?')[0] ?? '/',
    component: Yakala,
  });
  const yonlendirici = createRouter({ routeTree: kok.addChildren([sayfa]), history: gecmis });
  kayit.yol = () => `${gecmis.location.pathname}${gecmis.location.search}`;
  const istemci = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={istemci}>
      <OturumPortuSaglayici port={sahtePort(oturumOlustur(rol))}>
        <RouterProvider router={yonlendirici} />
      </OturumPortuSaglayici>
    </QueryClientProvider>,
  );
  return kayit;
}

/** Koşul sağlanana kadar bekler ve son modeli döner. */
export async function bekle<T>(kayit: HookKaydi<T>, kosul: (model: T) => boolean): Promise<T> {
  await waitFor(
    () => {
      expect(kayit.son !== null && kosul(kayit.son)).toBe(true);
    },
    { timeout: 5000 },
  );
  if (kayit.son === null) throw new Error('Görünüm modeli yok');
  return kayit.son;
}
