import { configure } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { OturumPortuSaglayici, type Oturum, type OturumPortu, type Rol } from '@/baglanti/oturum';

/**
 * Yük altında veri 1 saniyeden geç gelebilir. Bu yüzden bekleme süresi 5 saniyedir.
 * Ayar yalnız bu yardımcıyı içe aktaran test dosyasını etkiler.
 */
configure({ asyncUtilTimeout: 5000 });

/** Test için oturum. Rol ortaksa örnek API'deki ortağın kodu kullanılır. */
export function testOturumu(rol: Rol = 'ortak'): Oturum {
  return {
    kullanici: { ad: 'Deneme Kişi', eposta: 'deneme@ornek.com' },
    roller: [rol],
    aktifRol: rol,
    ortakKodu: rol === 'ortak' ? 'istoc-cozum-05' : null,
    proje: 'istoc',
  };
}

function sahteOturumPortu(oturum: Oturum | null): OturumPortu {
  return {
    mevcutOturum: () => Promise.resolve(oturum),
    girisYap: () => Promise.reject(new Error('Testte giriş yapılmaz.')),
    cikisYap: () => Promise.resolve(),
    csrfBelirteci: () => null,
  };
}

function testSorguIstemcisi(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

/** `renderHook` için sağlayıcı sarmalayıcısı. */
export function sarmalayici(oturum: Oturum | null = testOturumu()) {
  const istemci = testSorguIstemcisi();
  const port = sahteOturumPortu(oturum);
  return function Sarmalayici({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={istemci}>
        <OturumPortuSaglayici port={port}>{children}</OturumPortuSaglayici>
      </QueryClientProvider>
    );
  };
}

/** Bir parçayı yönlendirici, sorgu istemcisi ve sahte oturumla çizer. */
export function yonlendiriciIleCiz(
  icerik: ReactNode,
  { oturum = testOturumu() }: { oturum?: Oturum | null } = {},
) {
  const kok = createRootRoute({ component: () => <>{icerik}</> });
  const yonlendirici = createRouter({
    routeTree: kok,
    history: createMemoryHistory({ initialEntries: ['/belgeler'] }),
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
