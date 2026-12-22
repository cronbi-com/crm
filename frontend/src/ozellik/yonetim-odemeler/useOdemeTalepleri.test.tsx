import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { api } from '@/baglanti/api';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ayKapanislariniSifirla } from '@/baglanti/api/mock/yonetim';
import { aramayiGuncelle, suzgeciOku, useOdemeTalepleri } from './useOdemeTalepleri';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  sunucu.events.removeAllListeners();
  oturumDurumunuSifirla();
  ayKapanislariniSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

function sarmalayici() {
  const istemci = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Sarmal({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={istemci}>{children}</QueryClientProvider>;
  };
}

function ciz(arama: Record<string, unknown>) {
  return renderHook(() => useOdemeTalepleri(arama), { wrapper: sarmalayici() });
}

async function ekimTalepleriniAc(): Promise<void> {
  await api.POST('/ay-kapanisi/{ay}/baslat', { params: { path: { ay: '2026-10' } } });
  for (const islem of ['kapat', 'odeme_talebi_ac'] as const) {
    await api.PATCH('/yonetim/ay-kapanisi/{ay}', {
      params: { path: { ay: '2026-10' } },
      body: { islem },
    });
  }
}

describe('süzgeç doğrulaması', () => {
  it('geçerli değerleri okur, yanlış değerleri atar', () => {
    expect(suzgeciOku({ ay: '2026-09', durum: 'bekliyor', belge: 'geldi' })).toEqual({
      ay: '2026-09',
      durum: 'bekliyor',
      belge: 'geldi',
    });
    expect(suzgeciOku({ ay: '2026-13', durum: 'yok', belge: 5, fazla: 'x' })).toEqual({});
    expect(suzgeciOku({ ay: 202609 })).toEqual({});
  });

  it('bir alanı değiştirir ya da siler, diğerlerini korur', () => {
    const suzgec = { ay: '2026-09', durum: 'bekliyor' as const };
    expect(aramayiGuncelle(suzgec, 'belge', 'geldi')).toEqual({
      ay: '2026-09',
      durum: 'bekliyor',
      belge: 'geldi',
    });
    expect(aramayiGuncelle(suzgec, 'durum', undefined)).toEqual({ ay: '2026-09' });
  });
});

describe('useOdemeTalepleri', () => {
  it('yanlış süzgeçler sunucuya gitmez', async () => {
    const adresler: string[] = [];
    sunucu.events.on('request:start', ({ request }) => adresler.push(request.url));
    const { result } = ciz({ ay: 'kotu', durum: 'yok', belge: 'hic' });
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
    const istek = adresler.find((a) => a.includes('/yonetim/odemeler'));
    expect(istek).toBeDefined();
    expect(new URL(istek ?? '').search).toBe('');
    expect(result.current.suzgecVar).toBe(false);
  });

  it('ay yoksa Ekim 2026 seçili görünür ve talepler açılmamıştır', async () => {
    const { result } = ciz({});
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
    expect(result.current.secilenAy).toBe('2026-10');
    expect(result.current.ozet?.talepleriAcik).toBe(false);
    expect(result.current.ozet?.kapanisAdresi).toBe('/yonetim/ay-kapanisi/2026-10');
    expect(result.current.satirlar).toEqual([]);
    expect(result.current.aySecenekleri.some((s) => s.value === '2026-10')).toBe(true);
  });

  it('Eylül 2026 taleplerini vergi sözleriyle listeler', async () => {
    const { result } = ciz({ ay: '2026-09' });
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
    const satirlar = result.current.satirlar;
    expect(satirlar.length).toBeGreaterThan(0);
    expect(result.current.ozet?.talepSayisiCumlesi).toBe(
      `Eylül 2026 için ${satirlar.length} talep var.`,
    );
    const fatura = satirlar.find((s) => s.belge === 'Fatura');
    expect(fatura?.kdv).toMatch(/^[\d.,]+ ₺ \(%20\)$/);
    expect(fatura?.stopaj).toBe('Stopaj yok');
    const bordro = satirlar.find((s) => s.belge === 'Bordro');
    expect(bordro?.kdv).toBe('KDV yok');
    const belirsiz = satirlar.find((s) => s.stopaj === 'Belirlenmedi');
    expect(belirsiz).toBeDefined();
    expect(result.current.belirlenmeyenVar).toBe(true);
    for (const s of satirlar) {
      expect(s.kdvHaric).toMatch(/₺$/);
      expect(s.odenecek).toMatch(/₺$/);
      expect(s.odemeGunu).toMatch(/^\d{1,2} \p{L}+ \d{4} \p{L}+$/u);
      expect(['Belge bekleniyor', 'Belge geldi', 'Belge gerekmiyor']).toContain(
        s.belgeDurumu.metin,
      );
    }
  });

  it('süzgeçleri sunucuya gönderir', async () => {
    const adresler: string[] = [];
    sunucu.events.on('request:start', ({ request }) => adresler.push(request.url));
    const { result } = ciz({ ay: '2026-09', durum: 'odendi', belge: 'geldi' });
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
    const istek = new URL(adresler.find((a) => a.includes('/yonetim/odemeler')) ?? '');
    expect(istek.searchParams.get('ay')).toBe('2026-09');
    expect(istek.searchParams.get('durum')).toBe('odendi');
    expect(istek.searchParams.get('belge')).toBe('geldi');
    expect(result.current.suzgecVar).toBe(true);
    expect(result.current.satirlar.every((s) => s.durum.metin === 'Ödendi')).toBe(true);
  });

  it('Sahip Ekim taleplerini topluca onaylar', async () => {
    await ekimTalepleriniAc();
    const { result } = ciz({ ay: '2026-10' });
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
    expect(result.current.topluOnay.yapabilir).toBe(true);
    const bekleyen = result.current.ozet?.bekleyenSayisi ?? 0;
    expect(bekleyen).toBeGreaterThan(0);
    act(() => result.current.topluOnay.pencereyiAc());
    expect(result.current.topluOnay.pencereAcik).toBe(true);
    act(() => result.current.topluOnay.pencereyiKapat());
    expect(result.current.topluOnay.pencereAcik).toBe(false);
    act(() => result.current.topluOnay.pencereyiAc());
    act(() => result.current.topluOnay.onayla());
    await waitFor(() => expect(result.current.topluOnay.sonucCumlesi).not.toBeNull());
    expect(result.current.topluOnay.sonucCumlesi).toMatch(
      new RegExp(`^${bekleyen} talep onaylandı\\. Toplam [\\d.,]+ ₺ ödenecek\\.$`),
    );
    expect(result.current.topluOnay.pencereAcik).toBe(false);
    await waitFor(() => expect(result.current.ozet?.bekleyenSayisi).toBe(0));
    expect(result.current.topluOnay.yapabilir).toBe(false);
  });

  it('muhasebe toplu onay yapamaz ve yalnız Sahip cümlesini görür', async () => {
    await ekimTalepleriniAc();
    ornekRolSec('muhasebe');
    const { result } = ciz({ ay: '2026-10' });
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
    expect(result.current.topluOnay.yapabilir).toBe(false);
    expect(result.current.topluOnay.yalnizSahip).toBe(true);
  });

  it('ortak yetki yok durumuna düşer', async () => {
    ornekRolSec('ortak');
    const { result } = ciz({ ay: '2026-09' });
    await waitFor(() => expect(result.current.durum).toBe('yetkiYok'));
  });
});
