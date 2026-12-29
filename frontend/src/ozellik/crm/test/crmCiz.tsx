import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { render } from '@testing-library/react';
import { StrictMode } from 'react';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { OturumPortuSaglayici, type Oturum, type Rol } from '@/baglanti/oturum';
import { ADRESLER } from '@/uygulama/adresler';
import CrmSayfasi from '../index';

/**
 * CRM'i bütün sayfaları ve ortak pencereleriyle çizer. Örnek API aynı rolle cevap verir.
 * Bir sayfadan ötekine geçen akışlar bununla denenir. Örneğin silme ve geri alma.
 */
export function crmCiz(yol: string, rol: Rol) {
  ornekRolSec(rol);
  const oturum: Oturum = {
    kullanici: { ad: 'Deneme Kişi', eposta: 'deneme@ornek.test' },
    roller: [rol],
    aktifRol: rol,
    ortakKodu: rol === 'ortak' ? 'istoc-cozum-05' : null,
    proje: 'istoc',
  };
  const kok = createRootRoute();
  const yonlendirici = createRouter({
    routeTree: kok.addChildren(
      ADRESLER.filter((adres) => adres.ozellik === 'crm').map((adres) =>
        createRoute({
          getParentRoute: () => kok,
          path: adres.yol,
          component: () => <CrmSayfasi adresKimligi={adres.kimlik} />,
        }),
      ),
    ),
    history: createMemoryHistory({ initialEntries: [yol] }),
  });
  // Uygulama da StrictMode ile çizilir. Etkinin iki kez çalışması gerçek hataları gösterir.
  render(
    <StrictMode>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <OturumPortuSaglayici
          port={{
            mevcutOturum: () => Promise.resolve(oturum),
            girisYap: () => Promise.resolve(oturum),
            cikisYap: () => Promise.resolve(),
            csrfBelirteci: () => null,
          }}
        >
          <RouterProvider router={yonlendirici} />
        </OturumPortuSaglayici>
      </QueryClientProvider>
    </StrictMode>,
  );
  return yonlendirici;
}
