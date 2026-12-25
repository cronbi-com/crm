import {
  createRootRoute,
  createRoute,
  createRouter,
  notFound,
  redirect,
  type AnyRoute,
  type ErrorComponentProps,
  type RouterHistory,
  useMatch,
} from '@tanstack/react-router';
import { lazy, Suspense } from 'react';
import { HataDurumu } from '@/katalog/HataDurumu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { ADRESLER, AY_BICIMI, type AdresTanimi, type OzellikAdi } from '@/uygulama/adresler';
import { KAPSAM_AYLARI } from '@/uygulama/hooks/useKapsam';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { ozellikBileseni } from '@/uygulama/ozellikYukleyici';
import { MODUL_KOKU, disYol, icYol, kapaliDisYol, type ModulKokleri } from './adresDonusumu';
import { BulunamadiDurumu, ModulKoku } from './ModulKoku';

/**
 * Modülün yönlendiricisi.
 *
 * Rotalar uygulamanın tek adres tablosundan (`adresler.ts`) gelir. Burada yol yazılmaz.
 * Modülün iki yarısı vardır:
 * - Satış takibi (CRM): `/crm/...` adresleri. Ev sahibindeki kökü `tabanYol` seçeneğidir.
 * - Satış ortaklığı (hakediş): uygulamanın öteki adresleri. Kökü `ortaklikYolu` seçeneğidir.
 *   Ev sahibi bu kökü vermezse modül yalnız satış takibi adreslerini tanır.
 * Uygulamanın yönlendiricisi (`uygulama/yonlendirici`) içe aktarılmaz.
 * O dosya içe aktarılınca tarayıcı geçmişine bağlanan ikinci bir yönlendirici kurar.
 */

/** Satış takibi adresleri. */
export const MODUL_ADRESLERI: readonly AdresTanimi[] = ADRESLER.filter((a) => a.ozellik === 'crm');

/**
 * Modülde olmayan özellikler.
 * Giriş ve çıkış ev sahibinin işidir. Bu yüzden giriş ekranı modülde yoktur.
 */
const MODUL_DISI_OZELLIKLER: readonly OzellikAdi[] = ['giris'];

/** Satış ortaklığı adresleri: hakediş, ağ, müşteriler, ödemeler, belgeler ve yönetim ekranları. */
export const ORTAKLIK_ADRESLERI: readonly AdresTanimi[] = ADRESLER.filter(
  (a) => a.ozellik !== 'crm' && !MODUL_DISI_OZELLIKLER.includes(a.ozellik),
);

/** Modülün köküne gelen kullanıcının gittiği adres. */
export const ACILIS_YOLU = '/crm/adaylar';

/** Ay kapanışı ekranının aysız adresi. Ev sahibinin menüsü ayı bilmez ve bu adresi açar. */
const AY_KAPANISI_KOKU = '/yonetim/ay-kapanisi';

// Özelliğin girişi ayrı parçadır (chunk). Her ekran da kendi parçasını açılınca indirir.
const CrmSayfasi = lazy(() => import('@/ozellik/crm'));

/** Etkin rotanın adres kimliği. */
function useAdresKimligi(): string {
  return useMatch({ strict: false, select: (eslesme) => eslesme.staticData.adresKimligi }) ?? '';
}

/**
 * Satış takibinin bütün adresleri bu tek bileşeni kullanır. Adres değişince sayfa boş yere sökülmez.
 * Hangi ekranın çizileceğini etkin rota söyler.
 */
function ModulSayfasi() {
  const kimlik = useAdresKimligi();
  return (
    <Suspense fallback={<YukleniyorDurumu bicim="sayfa" />}>
      <CrmSayfasi adresKimligi={kimlik} />
    </Suspense>
  );
}

/** Ortaklık sayfası uygulamadaki gibi yerleşime göre yüklenir: telefon ya da masaüstü parçası. */
function ortaklikSayfasiUret(ozellik: OzellikAdi) {
  return function OrtaklikSayfasi() {
    const kimlik = useAdresKimligi();
    const Sayfa = ozellikBileseni(ozellik, useYerlesim());
    return (
      <Suspense fallback={<YukleniyorDurumu bicim="sayfa" />}>
        <Sayfa adresKimligi={kimlik} />
      </Suspense>
    );
  };
}

const ortaklikSayfalari = new Map<OzellikAdi, ReturnType<typeof ortaklikSayfasiUret>>();

/** Aynı özelliğin adresleri aynı bileşeni alır. Listeden kayıt seçince liste yerinde kalır. */
function ortaklikSayfasi(ozellik: OzellikAdi) {
  let sayfa = ortaklikSayfalari.get(ozellik);
  if (!sayfa) {
    sayfa = ortaklikSayfasiUret(ozellik);
    ortaklikSayfalari.set(ozellik, sayfa);
  }
  return sayfa;
}

function HataSayfasi({ reset }: ErrorComponentProps) {
  return <HataDurumu tekrarDene={reset} />;
}

/** `$ay` parametresi `2026-11` biçiminde değilse bulunamadı ekranı açılır. */
function ayiDenetle({ params }: { params: Record<string, string> }) {
  if ('ay' in params && !AY_BICIMI.test(params.ay)) {
    throw notFound();
  }
}

/** Rota ağacını kurar. Her yönlendiricinin kendi ağacı vardır. */
function rotaAgaciKur(
  ortaklikVar: boolean,
  crmSayfasiAcilirken: ModulYonlendiriciSecenegi['crmSayfasiAcilirken'],
) {
  const kokRota = createRootRoute({
    component: ModulKoku,
    notFoundComponent: BulunamadiDurumu,
    errorComponent: HataSayfasi,
  });

  const crmRotasi = (adres: AdresTanimi): AnyRoute =>
    createRoute({
      getParentRoute: () => kokRota,
      path: adres.yol,
      staticData: { adresKimligi: adres.kimlik, acik: false },
      // Söz beklenmez. Ekran çizimi ön yükleme yüzünden gecikmez.
      loader: ({ cause, params }) => {
        if (cause === 'enter') crmSayfasiAcilirken?.(adres.kimlik, params);
      },
      component: ModulSayfasi,
    });

  const ortaklikRotasi = (adres: AdresTanimi): AnyRoute =>
    createRoute({
      getParentRoute: () => kokRota,
      path: adres.yol,
      // Modülde oturum kapısı her ekranda aynıdır. Bu yüzden `acik` burada kullanılmaz.
      staticData: { adresKimligi: adres.kimlik, acik: false },
      beforeLoad: ayiDenetle,
      component: ortaklikSayfasi(adres.ozellik),
    });

  /** Satış takibinin kökü boş bir sayfa değildir. Kullanıcı aday listesine gider. */
  const acilisRotasi = createRoute({
    getParentRoute: () => kokRota,
    path: MODUL_KOKU,
    beforeLoad: () => {
      throw redirect({ to: ACILIS_YOLU, replace: true });
    },
  });

  /** Ay kapanışı aysız açılırsa güncel aya gider. Uygulamanın menüsü de bu ayı açar. */
  const ayKapanisiRotasi = createRoute({
    getParentRoute: () => kokRota,
    path: AY_KAPANISI_KOKU,
    beforeLoad: () => {
      throw redirect({
        to: '/yonetim/ay-kapanisi/$ay',
        params: { ay: KAPSAM_AYLARI[0] },
        replace: true,
      });
    },
  });

  return kokRota.addChildren([
    acilisRotasi,
    ...MODUL_ADRESLERI.map(crmRotasi),
    ...(ortaklikVar ? [ayKapanisiRotasi, ...ORTAKLIK_ADRESLERI.map(ortaklikRotasi)] : []),
  ]);
}

export interface ModulYonlendiriciSecenegi {
  /** Satış takibinin ev sahibindeki kök yolu. Örnek: `/panel/crm`. */
  tabanYol: string;
  /** Satış ortaklığı sayfalarının ev sahibindeki kök yolu. Örnek: `/panel/ortaklik`. */
  ortaklikYolu?: string;
  gecmis: RouterHistory;
  /** Satış takibi sayfası açılırken çağrılır. Bağlayan katman gerekenleri burada önden ister. */
  crmSayfasiAcilirken?: (
    adresKimligi: string,
    parametreler: Readonly<Record<string, string | undefined>>,
  ) => void;
}

/** Yönlendirici seçeneklerinden kök yolları kurar. */
export function modulKokleri(secenek: { tabanYol: string; ortaklikYolu?: string }): ModulKokleri {
  return { crm: secenek.tabanYol, ortaklik: secenek.ortaklikYolu };
}

/**
 * Yönlendiriciyi kurar. İç adres uygulamadaki adrestir: `/crm/...`, `/hakedis`, `/yonetim/...`.
 * Tarayıcıdaki adres ev sahibinin köküyle başlar. İki yönde çeviri burada yapılır.
 * Çevrilen her adres bir kökün altındadır. Modül ev sahibinin bilmediği adres üretmez.
 * Kaydırma yerini modül yönetmez. Sayfayı kaydıran ev sahibidir.
 */
export function modulYonlendiricisiOlustur(secenek: ModulYonlendiriciSecenegi) {
  const kokler = modulKokleri(secenek);
  const yonlendirici = createRouter({
    routeTree: rotaAgaciKur(secenek.ortaklikYolu !== undefined, secenek.crmSayfasiAcilirken),
    history: secenek.gecmis,
    rewrite: {
      input: ({ url }) => {
        const ic = icYol(url.pathname, kokler);
        if (ic !== null) url.pathname = ic;
        return url;
      },
      output: ({ url }) => {
        url.pathname = disYol(url.pathname, kokler) ?? kapaliDisYol(url.pathname, kokler);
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
