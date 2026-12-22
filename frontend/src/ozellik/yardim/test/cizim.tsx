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
import { OturumPortuSaglayici, type Oturum, type OturumPortu } from '@/baglanti/oturum';

/**
 * Yük altında veri 1 saniyeden geç gelebilir. Bu yüzden bekleme süresi 5 saniyedir.
 * Ayar yalnız bu yardımcıyı içe aktaran test dosyasını etkiler.
 */
configure({ asyncUtilTimeout: 5000 });

/** Testler için bellekte çalışan oturum portu. */
function sahteOturumPortu(oturum: Oturum | null): OturumPortu {
  return {
    mevcutOturum: () => Promise.resolve(oturum),
    girisYap: () => Promise.reject(new Error('Testte giriş yapılmaz.')),
    cikisYap: () => Promise.resolve(),
    csrfBelirteci: () => null,
  };
}

/** Yardım ekranını yönlendirici, sorgu istemcisi ve sahte oturumla çizer. */
export function yardimCiz(icerik: ReactNode, { oturum = null }: { oturum?: Oturum | null } = {}) {
  const kok = createRootRoute({ component: () => <>{icerik}</> });
  const yonlendirici = createRouter({
    routeTree: kok,
    history: createMemoryHistory({ initialEntries: ['/yardim'] }),
  });
  const istemci = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={istemci}>
      <OturumPortuSaglayici port={sahteOturumPortu(oturum)}>
        <RouterProvider router={yonlendirici} />
      </OturumPortuSaglayici>
    </QueryClientProvider>,
  );
}
