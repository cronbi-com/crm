import {
  createRootRoute,
  createRoute,
  createRouter,
  redirect,
  type AnyRoute,
  type ErrorComponentProps,
  type RouterHistory,
} from '@tanstack/react-router';
import { lazy, Suspense } from 'react';
import { HataDurumu } from '@/katalog/HataDurumu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { ADRESLER, type AdresTanimi } from '@/uygulama/adresler';
import { MODUL_KOKU, disYol, icYol } from './adresDonusumu';
import { BulunamadiDurumu, ModulKoku } from './ModulKoku';

/**
 * Modülün yönlendiricisi.
 *
 * Rotalar uygulamanın tek adres tablosundan (`adresler.ts`) gelir. Burada yol yazılmaz.
 * Yalnız satış takibi (CRM) adresleri alınır. Sayfalar özelliğin kendi girişinden yüklenir.
 * Uygulamanın yönlendiricisi (`uygulama/yonlendirici`) içe aktarılmaz.
 * O dosya içe aktarılınca tarayıcı geçmişine bağlanan ikinci bir yönlendirici kurar.
 */

/** Modülün gösterdiği adresler. */
export const MODUL_ADRESLERI: readonly AdresTanimi[] = ADRESLER.filter((a) => a.ozellik === 'crm');

/** Modülün köküne gelen kullanıcının gittiği adres. */
export const ACILIS_YOLU = '/crm/adaylar';

// Özelliğin girişi ayrı parçadır (chunk). Her ekran da kendi parçasını açılınca indirir.
const CrmSayfasi = lazy(() => import('@/ozellik/crm'));

function sayfaKur(kimlik: string) {
  return function ModulSayfasi() {
    return (
      <Suspense fallback={<YukleniyorDurumu />}>
        <CrmSayfasi adresKimligi={kimlik} />
      </Suspense>
    );
  };
}

function HataSayfasi({ reset }: ErrorComponentProps) {
  return <HataDurumu tekrarDene={reset} />;
}

const kokRota = createRootRoute({
  component: ModulKoku,
  notFoundComponent: BulunamadiDurumu,
  errorComponent: HataSayfasi,
});

function rotaKur(adres: AdresTanimi): AnyRoute {
  return createRoute({
    getParentRoute: () => kokRota,
    path: adres.yol,
    staticData: { adresKimligi: adres.kimlik, acik: false },
    component: sayfaKur(adres.kimlik),
  });
}

/** Modülün kökü boş bir sayfa değildir. Kullanıcı aday listesine gider. */
const acilisRotasi = createRoute({
  getParentRoute: () => kokRota,
  path: MODUL_KOKU,
  beforeLoad: () => {
    throw redirect({ to: ACILIS_YOLU, replace: true });
  },
});

const rotaAgaci = kokRota.addChildren([acilisRotasi, ...MODUL_ADRESLERI.map(rotaKur)]);

export interface ModulYonlendiriciSecenegi {
  /** Modülün ev sahibindeki kök yolu. Örnek: `/panel/crm`. */
  tabanYol: string;
  gecmis: RouterHistory;
}

/**
 * Yönlendiriciyi kurar. İç adres `/crm/...` biçimindedir.
 * Tarayıcıdaki adres taban yolla başlar. İki yönde çeviri burada yapılır.
 * Kaydırma yerini modül yönetmez. Sayfayı kaydıran ev sahibidir.
 */
export function modulYonlendiricisiOlustur({ tabanYol, gecmis }: ModulYonlendiriciSecenegi) {
  const yonlendirici = createRouter({
    routeTree: rotaAgaci,
    history: gecmis,
    rewrite: {
      input: ({ url }) => {
        const ic = icYol(url.pathname, tabanYol);
        if (ic !== null) url.pathname = ic;
        return url;
      },
      output: ({ url }) => {
        const dis = disYol(url.pathname, tabanYol);
        if (dis !== null) url.pathname = dis;
        return url;
      },
    },
    defaultNotFoundComponent: BulunamadiDurumu,
    defaultErrorComponent: HataSayfasi,
    defaultPendingComponent: YukleniyorDurumu,
    scrollRestoration: false,
  });

  /*
   * Modülün başlattığı gezinme pencereyi başa kaydırmaz. Süzgeç ya da sekme değişince sayfa zıplamaz.
   * Yeni sayfada başa dönmek ev sahibinin işidir. Bağlantı kendi isteğini açıkça verirse o geçerlidir.
   */
  const asilKayit = yonlendirici.commitLocation;
  yonlendirici.commitLocation = (sonraki) =>
    asilKayit({ ...sonraki, resetScroll: sonraki.resetScroll ?? false });

  return yonlendirici;
}
