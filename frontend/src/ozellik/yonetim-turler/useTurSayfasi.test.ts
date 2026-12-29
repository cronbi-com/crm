/**
 * Kabul cümlesi: Sahip bir türün özetini ve kural sürümlerini okur.
 * Açık taslak varsa "Taslağı açın" ile taslağa gider.
 * Taslak yoksa "Yeni taslak açın" yürürlükteki sürümden taslak açar ve taslağa gider.
 * Muhasebe ve operasyon yalnız okur. Ortak bu ekranı göremez.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createElement, type ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import type { KuralSeti, KuralSetiOzeti, OrtakTuruAyrintisi } from './sorgular';
import { turAnaEylemi, useTurSayfasi } from './useTurSayfasi';

const API = '*/api/v1';

function ozet(surum: number, durum: KuralSetiOzeti['durum'], tarih: string | null) {
  return { tur: 'cozum-ortagi', surum, durum, yururluk_tarihi: tarih, aciklama: `Sürüm ${surum}` };
}

function ayrinti(kural_setleri: KuralSetiOzeti[], duzenleyebilir = true): OrtakTuruAyrintisi {
  return {
    duzenleyebilir,
    kural_setleri,
    tur: {
      kod: 'cozum-ortagi',
      ad: 'Çözüm ortağı',
      aciklama: 'Satışı kapatır.',
      katkilar: ['kapatir', 'tanistir'],
      odeme_bicimi: 'nakit',
      alan_semasi: {
        type: 'object',
        required: ['sirket_turu'],
        properties: {
          sirket_turu: { type: 'string', title: 'Şirket türü', enum: ['sahis', 'limited'] },
          demo_yapabilir: { type: 'boolean', title: 'Demo yapabilirim' },
        },
      },
      gecerli_kural_seti: ozet(1, 'yururlukte', '2024-05-01'),
      vergi_profili: 'fatura',
      gorunurluk_politikasi: {
        alt_seviye_sayisi: 2,
        ad_gorunur: true,
        toplam_gorunur: true,
        musteri_adi_gorunur: false,
        aciklama: 'Ortak 2 seviye altını görür.',
      },
      ortak_sayisi: 12,
    },
  };
}

function turuSun(veri: OrtakTuruAyrintisi) {
  sunucu.use(http.get(`${API}/turler/:tur`, () => HttpResponse.json(veri)));
}

function sarmalayici() {
  const istemci = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: istemci }, children);
}

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => sunucu.resetHandlers());
afterAll(() => sunucu.close());

describe('turAnaEylemi', () => {
  it('taslak varsa taslağı açar', () => {
    expect(
      turAnaEylemi([ozet(2, 'taslak', null), ozet(1, 'yururlukte', '2024-05-01')], true),
    ).toEqual({ tur: 'taslagiAc', surum: 2 });
    expect(turAnaEylemi([ozet(2, 'taslak', null)], false)).toEqual({ tur: 'taslagiAc', surum: 2 });
  });

  it('taslak yoksa en yeni onaylı ya da yürürlükteki sürümden yeni taslak açar', () => {
    expect(
      turAnaEylemi(
        [
          ozet(3, 'onayli', '2027-01-01'),
          ozet(2, 'yururlukte', '2025-01-01'),
          ozet(1, 'eski', '2024-01-01'),
        ],
        true,
      ),
    ).toEqual({ tur: 'yeniTaslak', kaynak: 3 });
  });

  it('salt okunur rolde taslak yoksa ana eylem yoktur', () => {
    expect(turAnaEylemi([ozet(1, 'yururlukte', '2024-05-01')], false)).toBeNull();
  });
});

describe('useTurSayfasi', () => {
  it('türün özetini ve sürüm satırlarını cümleyle hazırlar', async () => {
    turuSun(ayrinti([ozet(2, 'taslak', '2027-01-01'), ozet(1, 'yururlukte', '2024-05-01')]));
    const { result } = renderHook(() => useTurSayfasi({ tur: 'cozum-ortagi', git: vi.fn() }), {
      wrapper: sarmalayici(),
    });
    await waitFor(() => expect(result.current.durum.tur).toBe('hazir'));
    const { ozet: o, surumler } = result.current;
    expect(o?.katkiCumlesi).toBe('Bu türdeki ortak satışı kapatır ve müşteri tanıştırır.');
    expect(o?.odemeCumlesi).toBe('Bu türün hakedişi nakit ödenir.');
    expect(o?.ortakCumlesi).toBe('Bu türde 12 ortak var.');
    expect(o?.alanlar).toEqual([
      {
        anahtar: 'sirket_turu',
        baslik: 'Şirket türü',
        turCumlesi: 'Bu bir seçim alanıdır.',
        zorunlu: true,
      },
      {
        anahtar: 'demo_yapabilir',
        baslik: 'Demo yapabilirim',
        turCumlesi: 'Bu bir evet ya da hayır alanıdır.',
        zorunlu: false,
      },
    ]);
    expect(surumler.map((s) => [s.ad, s.etiket, s.yururluk])).toEqual([
      [
        'Sürüm 2',
        { durum: 'taslak' },
        'Bu taslak yayınlanırsa 1 Ocak 2027 Cuma günü yürürlüğe girer.',
      ],
      [
        'Sürüm 1',
        { durum: 'onayli', metin: 'Yürürlükte' },
        'Bu sürüm 1 Mayıs 2024 Çarşamba gününden beri geçerli.',
      ],
    ]);
    expect(surumler[0]?.adres).toBe('/yonetim/turler/cozum-ortagi/kurallar/2');
    expect(result.current.anaEylem).toEqual({ tur: 'taslagiAc', surum: 2 });
    expect(result.current.saltOkunur).toBe(false);
  });

  it('"Taslağı açın" taslağa gider', async () => {
    turuSun(ayrinti([ozet(2, 'taslak', null), ozet(1, 'yururlukte', '2024-05-01')]));
    const git = vi.fn();
    const { result } = renderHook(() => useTurSayfasi({ tur: 'cozum-ortagi', git }), {
      wrapper: sarmalayici(),
    });
    await waitFor(() => expect(result.current.durum.tur).toBe('hazir'));
    await act(() => result.current.anaEylemiYap());
    expect(git).toHaveBeenCalledWith('/yonetim/turler/cozum-ortagi/kurallar/2');
  });

  it('"Yeni taslak açın" yürürlükteki sürümü kopyalar ve yeni taslağa gider', async () => {
    turuSun(ayrinti([ozet(1, 'yururlukte', '2024-05-01')]));
    const istenen: string[] = [];
    sunucu.use(
      http.post(`${API}/turler/:tur/kurallar/:surum`, ({ params }) => {
        istenen.push(`${String(params.tur)}/${String(params.surum)}`);
        const yeni: KuralSeti = {
          ...ozet(2, 'taslak', null),
          degisiklikler: [],
          bloklar: [],
          duzenleyebilir: true,
          son_senaryo_no: null,
          yayin_engeli: null,
          gecmis: [],
          odeme_takvimi: null,
        };
        return HttpResponse.json(yeni, { status: 201 });
      }),
    );
    const git = vi.fn();
    const { result } = renderHook(() => useTurSayfasi({ tur: 'cozum-ortagi', git }), {
      wrapper: sarmalayici(),
    });
    await waitFor(() => expect(result.current.anaEylem).toEqual({ tur: 'yeniTaslak', kaynak: 1 }));
    await act(() => result.current.anaEylemiYap());
    expect(istenen).toEqual(['cozum-ortagi/1']);
    expect(git).toHaveBeenCalledWith('/yonetim/turler/cozum-ortagi/kurallar/2');
  });

  it('sunucu 409 dönerse mesajı gösterir ve gitmez', async () => {
    turuSun(ayrinti([ozet(1, 'yururlukte', '2024-05-01')]));
    sunucu.use(
      http.post(`${API}/turler/:tur/kurallar/:surum`, () =>
        HttpResponse.json(
          { kod: 'taslak-var', mesaj: 'Bu türün açık bir taslağı var.' },
          { status: 409 },
        ),
      ),
    );
    const git = vi.fn();
    const { result } = renderHook(() => useTurSayfasi({ tur: 'cozum-ortagi', git }), {
      wrapper: sarmalayici(),
    });
    await waitFor(() => expect(result.current.durum.tur).toBe('hazir'));
    await act(() => result.current.anaEylemiYap());
    expect(git).not.toHaveBeenCalled();
    expect(result.current.islemHatasi).toBe('Bu türün açık bir taslağı var.');
  });

  it('salt okunur rol için yazma eylemi vermez', async () => {
    turuSun(ayrinti([ozet(1, 'yururlukte', '2024-05-01')], false));
    const { result } = renderHook(() => useTurSayfasi({ tur: 'cozum-ortagi', git: vi.fn() }), {
      wrapper: sarmalayici(),
    });
    await waitFor(() => expect(result.current.durum.tur).toBe('hazir'));
    expect(result.current.saltOkunur).toBe(true);
    expect(result.current.anaEylem).toBeNull();
  });

  it('403 yanıtında sunucunun mesajıyla yasak durumuna geçer', async () => {
    sunucu.use(
      http.get(`${API}/turler/:tur`, () =>
        HttpResponse.json(
          { kod: 'yetki-yok', mesaj: 'Bu bilgiyi görme yetkiniz yok.' },
          { status: 403 },
        ),
      ),
    );
    const { result } = renderHook(() => useTurSayfasi({ tur: 'cozum-ortagi', git: vi.fn() }), {
      wrapper: sarmalayici(),
    });
    await waitFor(() =>
      expect(result.current.durum).toEqual({
        tur: 'yasak',
        mesaj: 'Bu bilgiyi görme yetkiniz yok.',
      }),
    );
  });

  it('bilinmeyen tür için bulunamadı durumuna geçer', async () => {
    sunucu.use(
      http.get(`${API}/turler/:tur`, () =>
        HttpResponse.json({ kod: 'kayit-yok', mesaj: 'Kayıt yok.' }, { status: 404 }),
      ),
    );
    const { result } = renderHook(() => useTurSayfasi({ tur: 'yok', git: vi.fn() }), {
      wrapper: sarmalayici(),
    });
    await waitFor(() => expect(result.current.durum.tur).toBe('bulunamadi'));
  });
});
