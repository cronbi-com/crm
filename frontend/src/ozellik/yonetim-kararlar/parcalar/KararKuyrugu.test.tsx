import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import { render, screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ayKapanislariniSifirla } from '@/baglanti/api/mock/yonetim';
import { OturumPortuSaglayici, type Oturum, type OturumPortu, type Rol } from '@/baglanti/oturum';
import { KararKuyrugu } from './KararKuyrugu';

function oturum(rol: Rol): Oturum {
  return {
    kullanici: { ad: 'Deneme Kişi', eposta: 'deneme@ornek.com' },
    roller: [rol],
    aktifRol: rol,
    ortakKodu: rol === 'ortak' ? 'istoc-cozum-01' : null,
    proje: 'istoc',
  };
}

/** Kuyruğu verilen adreste ve rolde çizer. Kabuk yardımcıları sınır kuralı yüzünden kullanılmaz. */
function ciz(yol: string, rol: Rol) {
  const port: OturumPortu = {
    mevcutOturum: () => Promise.resolve(oturum(rol)),
    girisYap: () => Promise.resolve(oturum(rol)),
    cikisYap: () => Promise.resolve(),
    csrfBelirteci: () => null,
  };
  const yonlendirici = createRouter({
    routeTree: createRootRoute({ component: KararKuyrugu }),
    history: createMemoryHistory({ initialEntries: [yol] }),
  });
  const istemci = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={istemci}>
      <OturumPortuSaglayici port={port}>
        <RouterProvider router={yonlendirici} />
      </OturumPortuSaglayici>
    </QueryClientProvider>,
  );
}

const istekler: string[] = [];

beforeAll(() => {
  sunucu.listen({ onUnhandledFrame: 'error' });
  sunucu.events.on('request:start', ({ request }) => {
    istekler.push(new URL(request.url).pathname);
  });
});
afterEach(() => {
  istekler.length = 0;
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ayKapanislariniSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('KararKuyrugu', () => {
  it('Sahip başka ekrandayken bekleyen karar sayısını ve bağlantıyı görür', async () => {
    ciz('/yonetim/vergi', 'sahip');
    // Bağlantının adı tam cümledir. Üst çubuk darsa göz yalnız "4 karar" sözünü görür.
    const baglanti = await screen.findByRole('link', { name: '4 karar sizi bekliyor.' });
    expect(baglanti).toHaveAttribute('href', '/yonetim/kararlar');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('ortak rolünde hiçbir şey çizmez ve istek göndermez', async () => {
    ornekRolSec('ortak');
    const { container } = ciz('/', 'ortak');
    // Oturum okunana kadar bekler. Sonra kuyruk boş kalmalıdır.
    await waitFor(() => expect(container.querySelector('aside')).toBeNull());
    await new Promise((bitir) => setTimeout(bitir, 50));
    expect(container.querySelector('aside')).toBeNull();
    expect(istekler.some((yol) => yol.endsWith('/yonetim/kararlar'))).toBe(false);
  });
});
