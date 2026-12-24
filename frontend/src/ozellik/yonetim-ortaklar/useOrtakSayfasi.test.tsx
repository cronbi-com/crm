/**
 * Kabul cümlesi: Sahip bir ortağın sayfasını açar. Sayfa "Bu ortak nasıl çalışıyor?"
 * sorusunu cevaplar. Sahip ortağın toplam ve bu ayki hakedişini, türünü, başlangıç
 * gününü, türün alanlarını, performans cümlelerini, müşterilerini ve aylık hakedişini
 * görür. Türün alan adları sunucunun şemasından gelir. Varsayılan olarak son 12 ay
 * görünür. Bilinmeyen kodda "bulunamadı" durumu görünür. Ortak rolü sayfayı göremez.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { sunucu } from '@/baglanti/api/mock/sunucu';
function testSorguIstemcisi() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}
import { SON_AY_SAYISI, alanSatirlari, useOrtakSayfasi } from './useOrtakSayfasi';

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

function ciz(kod: string, butunAylar = false) {
  const aylariDegistir = vi.fn();
  const sonuc = renderHook(() => useOrtakSayfasi(kod, butunAylar, aylariDegistir), {
    wrapper: sarmalayici(),
  });
  return { ...sonuc, aylariDegistir };
}

describe('alanSatirlari', () => {
  it('alan adlarını ve seçenek adlarını şemadan okur', () => {
    const sema = {
      type: 'object',
      properties: {
        uzmanlik: { type: 'string', title: 'Uzmanlık alanı', 'x-sira': 2 },
        sirket: {
          type: 'string',
          title: 'Şirket türü',
          enum: ['sahis'],
          'x-etiketler': { sahis: 'Şahıs şirketi' },
          'x-sira': 1,
        },
        demo: { type: 'boolean', title: 'Demo yapabilir' },
        baslangic: { type: 'string', format: 'date', title: 'İşe başlama tarihi' },
        maas: { type: 'number', title: 'Aylık maaş' },
        gizli: { type: 'string', title: 'Gizli', 'x-gizli': true },
        bos: { type: 'string', title: 'Boş alan' },
      },
    };
    const alanlar = {
      uzmanlik: 'Tekstil',
      sirket: 'sahis',
      demo: false,
      baslangic: '2025-01-06',
      maas: 55000,
      gizli: 'x',
      bilinmeyen: 'y',
    };
    expect(alanSatirlari(sema, alanlar)).toEqual([
      { anahtar: 'sirket', etiket: 'Şirket türü', deger: { tur: 'metin', metin: 'Şahıs şirketi' } },
      { anahtar: 'uzmanlik', etiket: 'Uzmanlık alanı', deger: { tur: 'metin', metin: 'Tekstil' } },
      { anahtar: 'demo', etiket: 'Demo yapabilir', deger: { tur: 'evetHayir', deger: false } },
      {
        anahtar: 'baslangic',
        etiket: 'İşe başlama tarihi',
        deger: { tur: 'tarih', deger: '2025-01-06' },
      },
      { anahtar: 'maas', etiket: 'Aylık maaş', deger: { tur: 'sayi', deger: 55000 } },
    ]);
  });

  it('şema yoksa ya da bozuksa boş liste döner', () => {
    expect(alanSatirlari(undefined, { a: 1 })).toEqual([]);
    expect(alanSatirlari({ type: 5 }, { a: 1 })).toEqual([]);
  });
});

describe('useOrtakSayfasi', () => {
  it('vergi profilinin kodunu değil adını verir', async () => {
    const { result } = ciz('istoc-cozum-05');
    await waitFor(() => expect(result.current.vergiProfili).toBe('Şirket faturası'));
  });

  it('vergi listesi okunamazsa boş alan yerine ne yapılacağını söyler', async () => {
    sunucu.use(http.get('*/vergi/profiller', () => new HttpResponse(null, { status: 500 })));
    const { result } = ciz('istoc-cozum-05');
    expect(result.current.vergiProfili).toBe('Bilgi yükleniyor.');
    await waitFor(() =>
      expect(result.current.vergiProfili).toBe(
        'Vergi profilinin adı okunamadı. Sayfayı yenileyin.',
      ),
    );
  });

  it('sahip ortağın ayrıntısını ve şemadan adlandırılmış alanlarını görür', async () => {
    const { result } = ciz('istoc-cozum-01');
    expect(result.current.durum).toBe('yukleniyor');
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
    const ayrinti = result.current.ayrinti;
    expect(ayrinti?.ortak.ad).toBe('Zeynep Doğan');
    expect(typeof ayrinti?.toplam_hakedis).toBe('number');
    expect(typeof ayrinti?.bu_ay_hakedis).toBe('number');
    expect(ayrinti?.performans.length).toBeGreaterThan(0);
    expect(Array.isArray(ayrinti?.musteriler)).toBe(true);

    await waitFor(() => expect(result.current.alanlar.length).toBeGreaterThan(0));
    expect(result.current.alanlar).toContainEqual({
      anahtar: 'sirket_turu',
      etiket: 'Şirket türü',
      deger: { tur: 'metin', metin: 'Şahıs şirketi' },
    });
    expect(result.current.alanlar).toContainEqual({
      anahtar: 'demo_yapabilir',
      etiket: expect.any(String) as string,
      deger: { tur: 'evetHayir', deger: true },
    });
  });

  it('varsayılan olarak son 12 ayı, istenince bütün ayları gösterir', async () => {
    const kisa = ciz('istoc-cozum-02');
    await waitFor(() => expect(kisa.result.current.durum).toBe('hazir'));
    const toplam = kisa.result.current.toplamAySayisi;
    expect(toplam).toBeGreaterThan(SON_AY_SAYISI);
    expect(kisa.result.current.gorunenAylar).toHaveLength(SON_AY_SAYISI);
    expect(kisa.result.current.dahaFazlaAyVar).toBe(true);
    const aylar = kisa.result.current.gorunenAylar.map((a) => a.ay);
    expect([...aylar].sort().reverse()).toEqual(aylar);

    act(() => kisa.result.current.aylariDegistir());
    expect(kisa.aylariDegistir).toHaveBeenLastCalledWith(true);

    const uzun = ciz('istoc-cozum-02', true);
    await waitFor(() => expect(uzun.result.current.durum).toBe('hazir'));
    expect(uzun.result.current.gorunenAylar).toHaveLength(toplam);
    act(() => uzun.result.current.aylariDegistir());
    expect(uzun.aylariDegistir).toHaveBeenLastCalledWith(false);
  });

  it('bilinmeyen kodda bulunamadı durumunu verir', async () => {
    const { result } = ciz('olmayan-ortak-99');
    await waitFor(() => expect(result.current.durum).toBe('bulunamadi'));
  });

  it('geçersiz kodda istek atmadan bulunamadı durumunu verir', () => {
    const { result } = ciz('Kötü Kod');
    expect(result.current.durum).toBe('bulunamadi');
  });

  it('ortak rolü yasak durumunu ve sunucu mesajını alır', async () => {
    ornekRolSec('ortak');
    const { result } = ciz('istoc-cozum-01');
    await waitFor(() => expect(result.current.durum).toBe('yasak'));
    expect(result.current.hataMesaji).toBeTruthy();
  });

  it('muhasebe ayrıntıyı görür', async () => {
    ornekRolSec('muhasebe');
    const { result } = ciz('istoc-cozum-01');
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
  });
});
