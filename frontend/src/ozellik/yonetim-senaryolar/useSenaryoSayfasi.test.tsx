/**
 * Kabul cümlesi: Sahip bir senaryoyu açınca "Bu kural bana kaça mal olur?" sorusunun cevabını
 * sunucunun cümlesiyle görür. Farkın yönü sunucunun farkının işaretinden seçilir. Aylar tablosu
 * önce son 12 ayı gösterir. Bulunmayan senaryo "bulunamadı", yetkisiz rol "yasak" durumuna düşer.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { useState, type ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import type { Senaryo } from './sorgular';
import { farkYonu, useSenaryoSayfasi } from './useSenaryoSayfasi';

function Sarmalayici({ children }: { children: ReactNode }) {
  const [istemci] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  return <QueryClientProvider client={istemci}>{children}</QueryClientProvider>;
}

function aylar(adet: number): Senaryo['aylar'] {
  return Array.from({ length: adet }, (_, i) => {
    const yil = 2024 + Math.floor((i + 4) / 12);
    const ayNo = ((i + 4) % 12) + 1;
    return {
      ay: `${yil}-${String(ayNo).padStart(2, '0')}`,
      eski_tutar: 100,
      yeni_tutar: 40,
      fark: -60,
    };
  });
}

const ORNEK: Senaryo = {
  no: 'S-7777',
  baslik: 'Deneme senaryosu',
  aciklama: 'Deneme açıklaması.',
  durum: 'tamamlandi',
  proje: 'istoc',
  tur: 'kadrolu-uzman',
  eski_kural: 'Eski kural cümlesi.',
  yeni_kural: 'Yeni kural cümlesi.',
  donem_baslangic: '2024-05',
  donem_bitis: '2026-11',
  satirlar: [{ kod: 'a', etiket: 'Ayşe', eski_tutar: 100, yeni_tutar: 40, fark: -60 }],
  toplam: { etiket: 'Toplam', eski_tutar: 3000, yeni_tutar: 1800, fark: -1200 },
  ozet_cumlesi: 'Sunucunun cümlesi.',
  kural_surumu: 2,
  turler: [
    {
      kod: 'kadrolu-uzman',
      etiket: 'Kadrolu uzman',
      eski_tutar: 3000,
      yeni_tutar: 1800,
      fark: -1200,
    },
    { kod: 'cozum-ortagi', etiket: 'Çözüm ortağı', eski_tutar: 500, yeni_tutar: 500, fark: 0 },
  ],
  sirket_toplami: { etiket: 'Şirket', eski_tutar: 3500, yeni_tutar: 2300, fark: -1200 },
  aylar: aylar(31),
  en_buyuk_degisiklikler: [
    { kod: 'a', etiket: 'Ayşe', eski_tutar: 100, yeni_tutar: 40, fark: -60 },
    { kod: 'b', etiket: 'Bora', eski_tutar: 10, yeni_tutar: 30, fark: 20 },
  ],
  notlar: ['Bir not.'],
};

function ornekSun(senaryo: Senaryo) {
  sunucu.use(
    http.get('*/api/v1/senaryolar/:no', () => HttpResponse.json(senaryo, { status: 200 })),
  );
}

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('farkYonu', () => {
  it('sunucunun farkının işaretinden yönü seçer', () => {
    expect(farkYonu(-0.01)).toBe('az');
    expect(farkYonu(12)).toBe('fazla');
    expect(farkYonu(0)).toBe('ayni');
  });
});

describe('useSenaryoSayfasi', () => {
  it('sonucu cümle seçimleriyle hazırlar', async () => {
    ornekSun(ORNEK);
    const { result } = renderHook(() => useSenaryoSayfasi({ no: 'S-7777', tumAylar: false }), {
      wrapper: Sarmalayici,
    });
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
    const g = result.current;
    if (g.durum !== 'hazir') throw new Error('hazır bekleniyordu');
    expect(g.senaryo.ozet_cumlesi).toBe('Sunucunun cümlesi.');
    expect(g.sonucHazir).toBe(true);
    expect(g.donem).toEqual({ baslangic: 'Mayıs 2024', bitis: 'Kasım 2026' });
    expect(g.toplamYonu).toBe('az');
    expect(g.turSatirlari.map((s) => s.yon)).toEqual(['az', 'ayni']);
    expect(g.sirketYonu).toBe('az');
    expect(g.degisiklikler).toEqual([
      { anahtar: 'a', etiket: 'Ayşe', miktar: 60, yon: 'az' },
      { anahtar: 'b', etiket: 'Bora', miktar: 20, yon: 'fazla' },
    ]);
    expect(g.taslakAdresi).toEqual({ tur: 'kadrolu-uzman', surum: '2' });
  });

  it('aylarda önce son 12 ayı, istenince bütün ayları verir', async () => {
    ornekSun(ORNEK);
    const kisa = renderHook(() => useSenaryoSayfasi({ no: 'S-7777', tumAylar: false }), {
      wrapper: Sarmalayici,
    });
    await waitFor(() => expect(kisa.result.current.durum).toBe('hazir'));
    const g = kisa.result.current;
    if (g.durum !== 'hazir') throw new Error('hazır bekleniyordu');
    expect(g.aylar).toHaveLength(12);
    expect(g.aylar[0]?.ay).toBe('2025-12');
    expect(g.aylar[11]?.ay).toBe('2026-11');
    expect(g.ayDugmesiGorunur).toBe(true);

    const uzun = renderHook(() => useSenaryoSayfasi({ no: 'S-7777', tumAylar: true }), {
      wrapper: Sarmalayici,
    });
    await waitFor(() => expect(uzun.result.current.durum).toBe('hazir'));
    const h = uzun.result.current;
    if (h.durum !== 'hazir') throw new Error('hazır bekleniyordu');
    expect(h.aylar).toHaveLength(31);
    expect(h.ayDugmesiGorunur).toBe(false);
  });

  it('artı fark ve değişmeyen toplam için doğru yönü seçer, sürüm yoksa adres vermez', async () => {
    ornekSun({
      ...ORNEK,
      toplam: { ...ORNEK.toplam, fark: 0 },
      kural_surumu: null,
      aylar: aylar(5),
      en_buyuk_degisiklikler: [],
    });
    const { result } = renderHook(() => useSenaryoSayfasi({ no: 'S-7777', tumAylar: false }), {
      wrapper: Sarmalayici,
    });
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
    const g = result.current;
    if (g.durum !== 'hazir') throw new Error('hazır bekleniyordu');
    expect(g.toplamYonu).toBe('ayni');
    expect(g.taslakAdresi).toBeNull();
    expect(g.degisiklikler).toEqual([]);
    expect(g.aylar).toHaveLength(5);
    expect(g.ayDugmesiGorunur).toBe(false);
  });

  it('bitmemiş senaryoda sonucu hazır saymaz', async () => {
    ornekSun({ ...ORNEK, durum: 'calisiyor' });
    const { result } = renderHook(() => useSenaryoSayfasi({ no: 'S-7777', tumAylar: false }), {
      wrapper: Sarmalayici,
    });
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
    const g = result.current;
    if (g.durum !== 'hazir') throw new Error('hazır bekleniyordu');
    expect(g.sonucHazir).toBe(false);
  });

  it('sıradaki senaryoyu sonuç gelene kadar kendiliğinden yeniler', async () => {
    let istek = 0;
    sunucu.use(
      http.get('*/api/v1/senaryolar/:no', () => {
        istek += 1;
        const durum = istek === 1 ? 'sirada' : 'tamamlandi';
        return HttpResponse.json({ ...ORNEK, durum }, { status: 200 });
      }),
    );
    const { result } = renderHook(() => useSenaryoSayfasi({ no: 'S-7777', tumAylar: false }), {
      wrapper: Sarmalayici,
    });
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
    expect(result.current.durum === 'hazir' && result.current.sonucHazir).toBe(false);
    await waitFor(
      () => expect(result.current.durum === 'hazir' && result.current.sonucHazir).toBe(true),
      { timeout: 8000 },
    );
    expect(istek).toBe(2);
  }, 12_000);

  it('bulunmayan senaryoda bulunamadı durumuna düşer', async () => {
    const { result } = renderHook(() => useSenaryoSayfasi({ no: '1', tumAylar: false }), {
      wrapper: Sarmalayici,
    });
    await waitFor(() => expect(result.current.durum).toBe('bulunamadi'));
  });

  it('boş numarada istek atmadan bulunamadı der', () => {
    const { result } = renderHook(() => useSenaryoSayfasi({ no: '', tumAylar: false }), {
      wrapper: Sarmalayici,
    });
    expect(result.current.durum).toBe('bulunamadi');
  });

  it('ortak rolünde sunucunun mesajıyla yasak durumuna düşer', async () => {
    ornekRolSec('ortak');
    const { result } = renderHook(() => useSenaryoSayfasi({ no: 'S-0001', tumAylar: false }), {
      wrapper: Sarmalayici,
    });
    await waitFor(() => expect(result.current.durum).toBe('yasak'));
    const g = result.current;
    if (g.durum !== 'yasak') throw new Error('yasak bekleniyordu');
    expect(g.mesaj).toBe('Bu bilgiyi görme izniniz yok.');
  });

  it('sunucu hatasında yeniden deneme verir', async () => {
    sunucu.use(
      http.get('*/api/v1/senaryolar/:no', () =>
        HttpResponse.json({ kod: 'sunucu-hatasi', mesaj: 'Sorun oldu.' }, { status: 500 }),
      ),
    );
    const { result } = renderHook(() => useSenaryoSayfasi({ no: 'S-7777', tumAylar: false }), {
      wrapper: Sarmalayici,
    });
    await waitFor(() => expect(result.current.durum).toBe('hata'));
    const g = result.current;
    if (g.durum !== 'hata') throw new Error('hata bekleniyordu');
    expect(typeof g.tekrarDene).toBe('function');
  });
});
