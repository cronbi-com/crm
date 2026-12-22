import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { ayKapanislariniSifirla } from '@/baglanti/api/mock/yonetim';
import { useVergiProfilleri } from './useVergiProfilleri';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ayKapanislariniSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

function sarmala() {
  const istemci = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Sarmalayici({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={istemci}>{children}</QueryClientProvider>;
  };
}

async function hazirCiz() {
  const { result } = renderHook(() => useVergiProfilleri(), { wrapper: sarmala() });
  await waitFor(() => expect(result.current.durum).not.toBe('yukleniyor'));
  return result;
}

describe('useVergiProfilleri', () => {
  it('beş profili okunur metinlerle döner', async () => {
    const sonuc = await hazirCiz();
    expect(sonuc.current.durum).toBe('hazir');
    expect(sonuc.current.satirlar).toHaveLength(5);
    expect(sonuc.current.profilSayisiCumlesi).toBe('5 vergi profili var.');
  });

  it('şirket faturasında KDV %20, stopaj yok yazar', async () => {
    const sonuc = await hazirCiz();
    const fatura = sonuc.current.satirlar.find((s) => s.kod === 'fatura');
    expect(fatura).toMatchObject({
      ad: 'Şirket faturası',
      yasalBicim: 'Şirket',
      belge: 'Fatura',
      kdv: '%20',
      stopaj: 'Stopaj yok',
    });
    expect(fatura?.ortakSayisi).toMatch(/^\d+ ortak$/);
  });

  it('serbest meslekte stopajı muhasebe belirleyecek der', async () => {
    const sonuc = await hazirCiz();
    const satir = sonuc.current.satirlar.find((s) => s.kod === 'serbest-meslek');
    expect(satir?.belge).toBe('Serbest meslek makbuzu');
    expect(satir?.stopaj).toBe('Muhasebe belirleyecek');
  });

  it('bordroda KDV yok yazar', async () => {
    const sonuc = await hazirCiz();
    const satir = sonuc.current.satirlar.find((s) => s.kod === 'bordro');
    expect(satir?.belge).toBe('Bordro');
    expect(satir?.kdv).toBe('KDV yok');
  });

  it('belge gerekmeyen profili açıkça yazar', async () => {
    const sonuc = await hazirCiz();
    const satir = sonuc.current.satirlar.find((s) => s.kod === 'ucretsiz-kullanim');
    expect(satir?.belge).toBe('Belge gerekmiyor');
  });

  it.each(['muhasebe', 'operasyon'] as const)('%s rolü verileri görür', async (rol) => {
    ornekRolSec(rol);
    const sonuc = await hazirCiz();
    expect(sonuc.current.durum).toBe('hazir');
    expect(sonuc.current.satirlar).toHaveLength(5);
  });

  it.each(['ortak', 'ag-lideri'] as const)('%s rolü yetkiYok durumuna düşer', async (rol) => {
    ornekRolSec(rol);
    const sonuc = await hazirCiz();
    expect(sonuc.current.durum).toBe('yetkiYok');
    expect(sonuc.current.satirlar).toEqual([]);
  });
});
