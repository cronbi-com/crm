/**
 * Kabul cümlesi: Sahip ortaklar listesini açar. Liste "Kim ne kadar kazandırıyor?"
 * sorusunu cevaplar. Sahip türe, duruma ve ad ya da koda göre süzer. Süzgeçler
 * adreste durur. Ortak ve ağ lideri listeyi göremez ve sunucunun mesajını okur.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { sunucu } from '@/baglanti/api/mock/sunucu';
function testSorguIstemcisi() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}
import {
  HEPSI,
  aramayaUyanlar,
  suzgeciOku,
  useOrtaklarSayfasi,
  type OrtaklarSuzgeci,
} from './useOrtaklarSayfasi';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

function sarmalayici() {
  const istemci = testSorguIstemcisi();
  return function Sarmalayici({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={istemci}>{children}</QueryClientProvider>;
  };
}

function ciz(suzgec: OrtaklarSuzgeci, degistir = vi.fn()) {
  const sonuc = renderHook(() => useOrtaklarSayfasi(suzgec, degistir), {
    wrapper: sarmalayici(),
  });
  return { ...sonuc, degistir };
}

describe('suzgeciOku', () => {
  it('bilinen değerleri okur ve bilinmeyenleri atar', () => {
    expect(suzgeciOku({ tur: 'cozum-ortagi', durum: 'etkin', ara: ' zey ' })).toEqual({
      tur: 'cozum-ortagi',
      durum: 'etkin',
      ara: 'zey',
    });
    expect(suzgeciOku({ tur: 'Kötü Tür', durum: 'silindi', ara: '' })).toEqual({});
    expect(suzgeciOku({ ara: 5 })).toEqual({ ara: '5' });
  });
});

describe('aramayaUyanlar', () => {
  it('adda ve kodda Türkçe büyük küçük harfe bakmadan arar', () => {
    const satirlar = [
      { ad: 'İlker Işık', kod: 'istoc-cozum-02' },
      { ad: 'Zeynep Doğan', kod: 'istoc-cozum-01' },
    ] as unknown as Parameters<typeof aramayaUyanlar>[0];
    expect(aramayaUyanlar(satirlar, 'ilker').map((s) => s.ad)).toEqual(['İlker Işık']);
    expect(aramayaUyanlar(satirlar, 'COZUM-01').map((s) => s.ad)).toEqual(['Zeynep Doğan']);
    expect(aramayaUyanlar(satirlar, undefined)).toHaveLength(2);
  });
});

describe('useOrtaklarSayfasi', () => {
  it('sahip bütün ortakları toplamlarıyla görür', async () => {
    const { result } = ciz({});
    expect(result.current.durum).toBe('yukleniyor');
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
    expect(result.current.sayi).toBeGreaterThan(0);
    expect(result.current.sayi).toBe(result.current.satirlar.length);
    expect(result.current.suzgecVar).toBe(false);
    const ilk = result.current.satirlar[0];
    expect(typeof ilk?.toplam_hakedis).toBe('number');
    expect(typeof ilk?.bu_ay_hakedis).toBe('number');
    await waitFor(() => expect(result.current.turSecenekleri.length).toBe(4));
  });

  it('tür ve durum süzgecini sunucuya gönderir', async () => {
    const { result } = ciz({ tur: 'marka-elcisi', durum: 'pasif' });
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
    expect(result.current.sayi).toBeGreaterThan(0);
    expect(result.current.satirlar.every((s) => s.tur === 'marka-elcisi')).toBe(true);
    expect(result.current.satirlar.every((s) => s.durum === 'pasif')).toBe(true);
    expect(result.current.suzgecVar).toBe(true);
    await waitFor(() => expect(result.current.seciliTurAdi).toBe('Marka elçisi'));
  });

  it('ad aramasını sunucu listesinde yapar', async () => {
    const { result } = ciz({ ara: 'istoc-cozum-01' });
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
    expect(result.current.satirlar.map((s) => s.kod)).toEqual(['istoc-cozum-01']);
  });

  it('süzgeç değişince yeni süzgeci bildirir', async () => {
    const { result, degistir } = ciz({ tur: 'cozum-ortagi', ara: 'zey' });
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
    act(() => result.current.durumSec('etkin'));
    expect(degistir).toHaveBeenLastCalledWith({ tur: 'cozum-ortagi', durum: 'etkin', ara: 'zey' });
    act(() => result.current.turSec(HEPSI));
    expect(degistir).toHaveBeenLastCalledWith({ ara: 'zey' });
    act(() => result.current.aramaYap('  '));
    expect(degistir).toHaveBeenLastCalledWith({ tur: 'cozum-ortagi' });
    act(() => result.current.suzgecleriTemizle());
    expect(degistir).toHaveBeenLastCalledWith({});
  });

  it('ortak rolü yasak durumunu ve sunucu mesajını alır', async () => {
    ornekRolSec('ortak');
    const { result } = ciz({});
    await waitFor(() => expect(result.current.durum).toBe('yasak'));
    expect(result.current.hataMesaji).toBeTruthy();
  });

  it('muhasebe listeyi görür', async () => {
    ornekRolSec('muhasebe');
    const { result } = ciz({});
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
    expect(result.current.sayi).toBeGreaterThan(0);
  });
});
