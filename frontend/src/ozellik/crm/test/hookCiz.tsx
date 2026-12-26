import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { render, waitFor } from '@testing-library/react';
import type { ComponentType } from 'react';
import { expect } from 'vitest';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { OturumPortuSaglayici, type Oturum, type OturumPortu, type Rol } from '@/baglanti/oturum';

const ORTAK_KODLARI: Partial<Record<Rol, string>> = {
  ortak: 'istoc-cozum-05',
  'ag-lideri': 'istoc-cozum-03',
};

function oturumOlustur(rol: Rol): Oturum {
  return {
    kullanici: { ad: 'Deneme Kişi', eposta: 'deneme@ornek.test' },
    roller: [rol],
    aktifRol: rol,
    ortakKodu: ORTAK_KODLARI[rol] ?? null,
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
 * Örnek API aynı rolle cevap verir. `rota` adres tablosundaki yoldur.
 */
export function hookCiz<T>(
  kanca: () => T,
  rol: Rol,
  rota: string,
  yol: string,
  /** Sayfadan çıkıp dönmeyi deneyen test aynı istemciyi yeniden verir. */
  istemci = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  /** Kancayla birlikte çizilecek sayfa. */
  Sayfa?: ComponentType,
): HookKaydi<T> {
  ornekRolSec(rol);
  const kayit: HookKaydi<T> = { son: null, yol: () => '' };
  function Yakala() {
    kayit.son = kanca();
    return Sayfa ? <Sayfa /> : null;
  }
  const gecmis = createMemoryHistory({ initialEntries: [yol] });
  const kok = createRootRoute();
  const sayfa = createRoute({ getParentRoute: () => kok, path: rota, component: Yakala });
  const yonlendirici = createRouter({ routeTree: kok.addChildren([sayfa]), history: gecmis });
  kayit.yol = () => `${gecmis.location.pathname}${gecmis.location.search}`;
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
export async function bekle<T>(
  kayit: HookKaydi<T>,
  kosul: (model: T) => boolean,
  sure = 5000,
): Promise<T> {
  await waitFor(
    () => {
      expect(kayit.son !== null && kosul(kayit.son)).toBe(true);
    },
    { timeout: sure },
  );
  if (kayit.son === null) throw new Error('Görünüm modeli yok');
  return kayit.son;
}
