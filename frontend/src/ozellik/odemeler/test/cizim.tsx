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

/** Örnek API'deki rolün oturumu. Ortak kodu örnek veriyle aynıdır. */
export function rolOturumu(rol: Rol): Oturum {
  const ortakKodu =
    rol === 'ortak' ? 'istoc-cozum-05' : rol === 'ag-lideri' ? 'istoc-cozum-03' : null;
  return {
    kullanici: { ad: 'Deneme Kişi', eposta: 'deneme@ornek.com' },
    roller: [rol],
    aktifRol: rol,
    ortakKodu,
    proje: 'istoc',
  };
}

function sahtePort(oturum: Oturum | null): OturumPortu {
  return {
    mevcutOturum: () => Promise.resolve(oturum),
    girisYap: () => Promise.reject(new Error('Testte giriş yapılmaz.')),
    cikisYap: () => Promise.resolve(),
    csrfBelirteci: () => null,
  };
}

/** Sorgu istemcisi ve sahte oturumla saran bileşen. `renderHook` için. */
export function sarmalayiciKur(oturum: Oturum | null) {
  const istemci = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Sarmalayici({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={istemci}>
        <OturumPortuSaglayici port={sahtePort(oturum)}>{children}</OturumPortuSaglayici>
      </QueryClientProvider>
    );
  };
}

/**
 * Sayfayı yönlendirici, sorgu istemcisi ve sahte oturumla çizer.
 * `adres` verilirse sayfa o adreste açılır. Yönlendirici de döner. Test adresi ondan okur.
 */
export function sayfayiCiz(icerik: ReactNode, oturum: Oturum | null, adres = '/odemeler') {
  const Sarmalayici = sarmalayiciKur(oturum);
  const kok = createRootRoute({ component: () => <>{icerik}</> });
  const yonlendirici = createRouter({
    routeTree: kok,
    history: createMemoryHistory({ initialEntries: [adres] }),
  });
  const sonuc = render(
    <Sarmalayici>
      <RouterProvider router={yonlendirici} />
    </Sarmalayici>,
  );
  return { ...sonuc, yonlendirici };
}
