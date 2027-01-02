import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { render } from '@testing-library/react';
import { OturumPortuSaglayici, type Oturum } from '@/baglanti/oturum';
import AdayListesi from '../adaylar/AdayListesi';
import AdaySayfasi from '../adaylar/AdaySayfasi';
import YeniAdaySayfasi from '../adaylar/YeniAdaySayfasi';

const OTURUM: Oturum = {
  kullanici: { ad: 'Deneme Kişi', eposta: 'deneme@ornek.test' },
  roller: ['ortak'],
  aktifRol: 'ortak',
  ortakKodu: 'istoc-cozum-05',
  proje: 'istoc',
};

/** Aday listesini, yeni aday ve aday sayfalarını gerçek yönlendiriciyle çizer. */
export function adaySayfaCiz(yol: string, rol: 'ortak' | 'sahip' = 'ortak') {
  const kok = createRootRoute();
  const liste = createRoute({
    getParentRoute: () => kok,
    path: '/crm/adaylar',
    component: () => <AdayListesi adresKimligi="crm-adaylar" />,
  });
  const yeni = createRoute({
    getParentRoute: () => kok,
    path: '/crm/adaylar/yeni',
    component: () => <YeniAdaySayfasi adresKimligi="crm-aday-yeni" />,
  });
  const aday = createRoute({
    getParentRoute: () => kok,
    path: '/crm/adaylar/$adayKodu',
    component: () => <AdaySayfasi adresKimligi="crm-aday" />,
  });
  const yonlendirici = createRouter({
    routeTree: kok.addChildren([liste, yeni, aday]),
    history: createMemoryHistory({ initialEntries: [yol] }),
  });
  const oturum: Oturum =
    rol === 'ortak' ? OTURUM : { ...OTURUM, roller: ['sahip'], aktifRol: 'sahip', ortakKodu: null };
  render(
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
    </QueryClientProvider>,
  );
  return yonlendirici;
}
