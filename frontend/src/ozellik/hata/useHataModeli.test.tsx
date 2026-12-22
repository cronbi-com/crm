import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useRouterState,
} from '@tanstack/react-router';
import { act, render, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { useHataModeli, type HataModeli } from './useHataModeli';

let model: HataModeli | null = null;

function bildir(yeni: HataModeli): void {
  model = yeni;
}

function Kosum({ kimlik }: { kimlik: string }) {
  const yeni = useHataModeli(kimlik);
  useEffect(() => bildir(yeni));
  return <p>Hata ekranı</p>;
}

function Hedef() {
  const adres = useRouterState({ select: (s) => s.location.href });
  return <p>Hedef: {adres}</p>;
}

function ciz(kimlik: string, yol = '/sorun') {
  const kok = createRootRoute({ component: () => <Outlet /> });
  const hata = createRoute({
    getParentRoute: () => kok,
    path: yol.split('?')[0] ?? '/sorun',
    component: () => <Kosum kimlik={kimlik} />,
  });
  const diger = createRoute({ getParentRoute: () => kok, path: '$', component: Hedef });
  const ana = createRoute({ getParentRoute: () => kok, path: '/', component: Hedef });
  const yonlendirici = createRouter({
    routeTree: kok.addChildren([hata, ana, diger]),
    history: createMemoryHistory({ initialEntries: [yol] }),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={yonlendirici} />
    </QueryClientProvider>,
  );
}

function m(): HataModeli {
  if (!model) throw new Error('Model hazır değil.');
  return model;
}

function baglantiAyarla(cevrimici: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => cevrimici });
  window.dispatchEvent(new Event(cevrimici ? 'online' : 'offline'));
}

afterEach(() => {
  model = null;
  baglantiAyarla(true);
});

describe('useHataModeli', () => {
  it('403 says the user has no permission and offers the home page', async () => {
    ciz('hata-403', '/yetki-yok');
    await screen.findByText('Hata ekranı');
    expect(m().tur).toBe('yetki-yok');
    expect(m().baslik).toBe('Yetkiniz yok');
    expect(m().aciklama[0]).toBe('Bu sayfayı görme izniniz yok.');
    expect(m().eylemEtiketi).toBe('Ana sayfaya dönün');
    act(() => m().eylem());
    expect(await screen.findByText('Hedef: /')).toBeInTheDocument();
  });

  it('500 offers to retry the page in ?donus=', async () => {
    ciz('hata-500', '/sorun?donus=%2Fhakedis%2F2026-11');
    await screen.findByText('Hata ekranı');
    expect(m().eylemEtiketi).toBe('Yeniden deneyin');
    act(() => m().eylem());
    expect(await screen.findByText('Hedef: /hakedis/2026-11')).toBeInTheDocument();
  });

  it('500 without a return address offers the home page', async () => {
    ciz('hata-500', '/sorun');
    await screen.findByText('Hata ekranı');
    expect(m().eylemEtiketi).toBe('Ana sayfaya dönün');
  });

  it('500 never follows a ?donus= that leaves the site', async () => {
    ciz('hata-500', `/sorun?donus=${encodeURIComponent('https://kotu.ornek.test')}`);
    await screen.findByText('Hata ekranı');
    expect(m().eylemEtiketi).toBe('Ana sayfaya dönün');
  });

  it('switches to the offline page when the connection drops, and back', async () => {
    ciz('hata-500', '/sorun');
    await screen.findByText('Hata ekranı');
    act(() => baglantiAyarla(false));
    await waitFor(() => expect(m().tur).toBe('cevrimdisi'));
    expect(m().baslik).toBe('İnternet bağlantınız yok');
    expect(m().eylemEtiketi).toBe('Yeniden deneyin');
    act(() => baglantiAyarla(true));
    await waitFor(() => expect(m().tur).toBe('sorun'));
  });

  it('says the connection is still missing when retrying offline', async () => {
    baglantiAyarla(false);
    ciz('hata-cevrimdisi', '/baglanti-yok');
    await screen.findByText('Hata ekranı');
    expect(m().durumMesaji).toBeNull();
    act(() => m().eylem());
    expect(m().durumMesaji).toContain('hâlâ yok');
    act(() => baglantiAyarla(true));
    await waitFor(() => expect(m().durumMesaji).toBeNull());
  });

  it('retrying while online goes on to the return address', async () => {
    ciz('hata-cevrimdisi', '/baglanti-yok?donus=%2Fodemeler');
    await screen.findByText('Hata ekranı');
    act(() => m().eylem());
    expect(await screen.findByText('Hedef: /odemeler')).toBeInTheDocument();
  });
});
