import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ayKapanislariniSifirla } from '@/baglanti/api/mock/yonetim';
import i18n from 'i18next';
import { dugmeSozu, izinSozu } from './parcalar/sozler';
import { useAyKapanisi } from './useAyKapanisi';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ayKapanislariniSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

function sarmalayici() {
  const istemci = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Sarmalayici({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={istemci}>{children}</QueryClientProvider>;
  };
}

function ciz(ay: string) {
  return renderHook(() => useAyKapanisi(ay), { wrapper: sarmalayici() });
}

async function hazirBekle(sonuc: ReturnType<typeof ciz>['result']) {
  await waitFor(() => expect(sonuc.current.kapanis).toBeDefined());
}

async function adimYap(sonuc: ReturnType<typeof ciz>['result'], beklenen: string) {
  act(() => sonuc.current.diyaloguAc());
  expect(sonuc.current.diyalogAcik).toBe(true);
  act(() => sonuc.current.onayla());
  await waitFor(() => expect(sonuc.current.sonIslem).toBe(beklenen));
  expect(sonuc.current.diyalogAcik).toBe(false);
}

const t = i18n.t.bind(i18n);

describe('useAyKapanisi', () => {
  it('Ekim 2026 açık başlar ve sıradaki adım ön kapanıştır', async () => {
    const { result } = ciz('2026-10');
    await hazirBekle(result);
    expect(result.current.kapanis?.durum).toBe('acik');
    expect(result.current.adimlar.map((a) => a.durum)).toEqual([
      'yapildi',
      'siradaki',
      'bekliyor',
      'bekliyor',
    ]);
    expect(result.current.eylem).toEqual({ islem: 'on_kapanis', yapabilir: true });
    expect(dugmeSozu(t, 'on_kapanis')).toBe('Ön kapanışı başlatın');
    expect(result.current.farkGorunumu).toBe('oncesi');
    expect(result.current.odemeBaglantisi).toBe(false);
    expect(result.current.diyalogAcik).toBe(false);
  });

  it('sayfa açılınca hiçbir adımı kendiliğinden çalıştırmaz', async () => {
    const ilk = ciz('2026-10');
    await hazirBekle(ilk.result);
    ilk.unmount();
    const ikinci = ciz('2026-10');
    await hazirBekle(ikinci.result);
    expect(ikinci.result.current.kapanis?.durum).toBe('acik');
    expect(ikinci.result.current.sonIslem).toBeNull();
  });

  it('Sahip üç adımı sırayla yapar ve adımlar güncellenir', async () => {
    const { result } = ciz('2026-10');
    await hazirBekle(result);

    await adimYap(result, 'on_kapanis');
    expect(result.current.kapanis?.durum).toBe('on_kapanis');
    expect(result.current.farkGorunumu).toBe('liste');
    expect(result.current.kapanis?.farklar.length).toBeGreaterThan(0);
    expect(result.current.eylem).toEqual({ islem: 'kapat', yapabilir: true });
    expect(result.current.adimlar.map((a) => a.durum)).toEqual([
      'yapildi',
      'yapildi',
      'siradaki',
      'bekliyor',
    ]);

    await adimYap(result, 'kapat');
    expect(result.current.kapanis?.durum).toBe('onayli');
    expect(result.current.eylem).toEqual({ islem: 'odeme_talebi_ac', yapabilir: true });

    await adimYap(result, 'odeme_talebi_ac');
    expect(result.current.kapanis?.durum).toBe('odeme_talebi_acildi');
    expect(result.current.adimlar.every((a) => a.durum === 'yapildi')).toBe(true);
    expect(result.current.eylem).toBeNull();
    expect(result.current.odemeBaglantisi).toBe(true);
  });

  it('vazgeçince hiçbir şey değişmez', async () => {
    const { result } = ciz('2026-10');
    await hazirBekle(result);
    act(() => result.current.diyaloguAc());
    act(() => result.current.diyaloguKapat());
    expect(result.current.diyalogAcik).toBe(false);
    expect(result.current.sonIslem).toBeNull();
    expect(result.current.kapanis?.durum).toBe('acik');
  });

  it('muhasebe ön kapanışı başlatamaz ama Sahip kapatınca ödeme taleplerini açar', async () => {
    const sahip = ciz('2026-10');
    await hazirBekle(sahip.result);
    await adimYap(sahip.result, 'on_kapanis');
    await adimYap(sahip.result, 'kapat');
    sahip.unmount();

    ornekRolSec('muhasebe');
    const { result } = ciz('2026-10');
    await hazirBekle(result);
    expect(result.current.eylem).toEqual({ islem: 'odeme_talebi_ac', yapabilir: true });
    await adimYap(result, 'odeme_talebi_ac');
    expect(result.current.kapanis?.durum).toBe('odeme_talebi_acildi');
  });

  it('muhasebe açık ayda eylem göremez ve bilgi metni alır', async () => {
    ornekRolSec('muhasebe');
    const { result } = ciz('2026-10');
    await hazirBekle(result);
    expect(result.current.eylem).toEqual({ islem: 'on_kapanis', yapabilir: false });
    expect(izinSozu(t, 'on_kapanis')).toBe('Bu adımı yapma izniniz yok. Bu adımı Sahip yapar.');
    expect(izinSozu(t, 'odeme_talebi_ac')).toContain('Sahip ya da muhasebe');
  });

  it('Kasım 2026 engel gösterir ve eylem yoktur', async () => {
    const { result } = ciz('2026-11');
    await hazirBekle(result);
    expect(result.current.kapanis?.engeller[0]).toContain('henüz bitmedi');
    expect(result.current.eylem).toBeNull();
  });

  it('ortak rolü yetki yok durumuna düşer', async () => {
    ornekRolSec('ortak');
    const { result } = ciz('2026-10');
    await waitFor(() => expect(result.current.yetkiYok).toBe(true));
    expect(result.current.kapanis).toBeUndefined();
  });

  it('kaydı olmayan ay için kayıt yok döner', async () => {
    const { result } = ciz('2019-01');
    await waitFor(() => expect(result.current.kayitYok).toBe(true));
  });
});
