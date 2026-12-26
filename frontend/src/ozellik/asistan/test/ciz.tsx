/**
 * Asistan testlerinin çizim yardımcısı.
 * Parçayı yönlendirici, sorgu istemcisi, sahte oturum ve sahte asistan portuyla çizer.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import {
  AsistanPortuSaglayici,
  type AsistanOlayi,
  type AsistanPortu,
  type KipliOneri,
} from '@/baglanti/asistan';
import { OturumPortuSaglayici, type Oturum, type OturumPortu, type Rol } from '@/baglanti/oturum';

export function testOturumu(rol: Rol = 'ortak'): Oturum {
  return {
    kullanici: { ad: 'Deneme Kişi', eposta: 'deneme@ornek.com' },
    roller: [rol],
    aktifRol: rol,
    ortakKodu: rol === 'ortak' ? 'istoc-cozum-05' : null,
    ortakAdi: rol === 'ortak' ? 'Seda Özdemir' : null,
    proje: 'istoc',
  };
}

function oturumPortu(oturum: Oturum | null): OturumPortu {
  return {
    mevcutOturum: () => Promise.resolve(oturum),
    girisYap: () => Promise.reject(new Error('kullanılmaz')),
    cikisYap: () => Promise.resolve(),
    csrfBelirteci: () => null,
  };
}

export const ORNEK_OLAYLAR: AsistanOlayi[] = [
  {
    tur: 'adim',
    arac: 'ozet_getir',
    durum: 'bitti',
    ozet: 'Ayın özeti okundu.',
    sira: 1,
    girdi: { ay: '2026-11' },
    sonuc: 'Kasım 2026 ayında 12.450,00 ₺ kazandınız.',
  } as AsistanOlayi,
  { tur: 'metin', parca: 'Kasım 2026 ayında 12.450,00 ₺ kazandınız.' },
  {
    tur: 'kart',
    katalogKimligi: 'kaynak',
    veri: {
      baslik: 'Bu cevabın kaynakları',
      kaynak: { baslik: 'Örnek veri', adres: '/hakedis/2026-11' },
      zaman: '2026-11-18',
      alanlar: { kaynaklar: [{ tur: 'ay', baslik: 'Kasım 2026', adres: '/hakedis/2026-11' }] },
    },
  },
  { tur: 'kaynak', baslik: 'Kasım 2026', adres: '/hakedis/2026-11' },
  { tur: 'bitti', uretim: 'kural', zaman: '2026-11-18' } as AsistanOlayi,
];

export const ORNEK_ONERILER: KipliOneri[] = [
  { kimlik: 'bu-ay-kazanc', metin: 'Bu ay ne kadar kazandım?', kip: 'sor' },
  { kimlik: 'kural-taslagi', metin: 'Kural taslağı hazırlayın.', kip: 'taslak' },
];

export function sahteAsistan(olaylar: AsistanOlayi[] = ORNEK_OLAYLAR) {
  const sor = vi.fn(async function* () {
    for (const olay of olaylar) yield olay;
  });
  const port: AsistanPortu = {
    oneriler: vi.fn(() => Promise.resolve(ORNEK_ONERILER)),
    sor,
  };
  return { port, sor };
}

export function asistanIleCiz(
  icerik: ReactNode,
  {
    yol = '/',
    oturum = testOturumu(),
    port = sahteAsistan().port,
    rota = { yol: '/', kimlik: 'bugun' },
  }: {
    yol?: string;
    oturum?: Oturum | null;
    port?: AsistanPortu;
    /** Testteki tek rota. Yol `$ay` gibi parametre alabilir. */
    rota?: { yol: string; kimlik: string };
  } = {},
) {
  const kok = createRootRoute({ component: () => <Outlet /> });
  const sayfa = createRoute({
    getParentRoute: () => kok,
    path: rota.yol,
    staticData: { adresKimligi: rota.kimlik },
    component: () => <>{icerik}</>,
  });
  const yonlendirici = createRouter({
    routeTree: kok.addChildren([sayfa]),
    history: createMemoryHistory({ initialEntries: [yol] }),
  });
  const istemci = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={istemci}>
      <OturumPortuSaglayici port={oturumPortu(oturum)}>
        <AsistanPortuSaglayici port={port}>
          <RouterProvider router={yonlendirici} />
        </AsistanPortuSaglayici>
      </OturumPortuSaglayici>
    </QueryClientProvider>,
  );
}
