/**
 * Kabul cümlesi: İşletme sahibi "Hangi türler var?" sorusunun cevabını tek bakışta görür.
 * Her türün katkısı, ödeme biçimi, ortak sayısı, geçerli kuralı ve görünürlüğü cümleyle yazılır.
 * Yeni tür düğmesi yalnız sunucu izin verirse görünür. Ortak bu ekranı göremez.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createElement, type ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import type { OrtakTuru, OrtakTuruListesi } from './sorgular';
import { useTurlerSayfasi } from './useTurlerSayfasi';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

/** Testte sorgu yeniden denenmez. */
function yeniIstemci() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

function sarmala({ children }: { children: ReactNode }) {
  return createElement(QueryClientProvider, { client: yeniIstemci() }, children);
}

function ciz() {
  return renderHook(() => useTurlerSayfasi(), { wrapper: sarmala });
}

const GORUNURLUK = {
  alt_seviye_sayisi: 0,
  ad_gorunur: false,
  toplam_gorunur: false,
  musteri_adi_gorunur: false,
  aciklama: 'Ortak yalnız kendi kayıtlarını görür.',
};

const TURLER: OrtakTuru[] = [
  {
    kod: 'cozum-ortagi',
    ad: 'Çözüm ortağı',
    aciklama: 'Satışı kapatır.',
    katkilar: ['kapatir', 'tanistir'],
    odeme_bicimi: 'nakit',
    alan_semasi: {},
    gecerli_kural_seti: {
      tur: 'cozum-ortagi',
      surum: 1,
      durum: 'yururlukte',
      yururluk_tarihi: '2024-05-01',
      aciklama: '',
    },
    vergi_profili: 'fatura',
    gorunurluk_politikasi: GORUNURLUK,
    ortak_sayisi: 12,
  },
  {
    kod: 'etkinlik-ortagi',
    ad: 'Etkinlik ortağı',
    aciklama: 'Etkinlikte tanıştırır.',
    katkilar: ['tanistir'],
    odeme_bicimi: 'ucretsiz_kullanim',
    alan_semasi: {},
    gecerli_kural_seti: {
      tur: 'etkinlik-ortagi',
      surum: 1,
      durum: 'taslak',
      yururluk_tarihi: null,
      aciklama: '',
    },
    vergi_profili: 'fatura',
    gorunurluk_politikasi: GORUNURLUK,
    ortak_sayisi: 0,
  },
];

function listeVer(govde: OrtakTuruListesi) {
  sunucu.use(http.get('*/api/v1/turler', () => HttpResponse.json(govde)));
}

describe('useTurlerSayfasi', () => {
  it('türleri cümlelere çevirir', async () => {
    listeVer({ duzenleyebilir: true, turler: TURLER });
    const { result } = ciz();
    expect(result.current.durum).toBe('yukleniyor');
    await waitFor(() => expect(result.current.durum).toBe('hazir'));

    expect(result.current.sayiCumlesi).toBe('2 ortak türü var.');
    expect(result.current.duzenleyebilir).toBe(true);
    expect(result.current.satirlar).toEqual([
      {
        kod: 'cozum-ortagi',
        ad: 'Çözüm ortağı',
        aciklama: 'Satışı kapatır.',
        katkilar: 'Tanıştırma, Satışı kapatma',
        odemeBicimi: 'Nakit',
        ortakCumlesi: 'Bu türde 12 ortak var.',
        kuralCumlesi: 'Sürüm 1, 1 Mayıs 2024 Çarşamba gününden beri geçerli.',
        gorunurluk: 'Ortak yalnız kendi kayıtlarını görür.',
      },
      {
        kod: 'etkinlik-ortagi',
        ad: 'Etkinlik ortağı',
        aciklama: 'Etkinlikte tanıştırır.',
        katkilar: 'Tanıştırma',
        odemeBicimi: 'Ücretsiz kullanım',
        ortakCumlesi: 'Bu türde henüz ortak yok.',
        kuralCumlesi: 'Sürüm 1 henüz taslak.',
        gorunurluk: 'Ortak yalnız kendi kayıtlarını görür.',
      },
    ]);
  });

  it('sunucu izin vermezse yeni tür eklenemez ve çekmece açılmaz', async () => {
    listeVer({ duzenleyebilir: false, turler: TURLER });
    const { result } = ciz();
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
    expect(result.current.duzenleyebilir).toBe(false);
    act(() => result.current.cekmeceyiAc());
    expect(result.current.cekmeceAcik).toBe(false);
  });

  it('sahip çekmeceyi açar ve kapatır', async () => {
    listeVer({ duzenleyebilir: true, turler: TURLER });
    const { result } = ciz();
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
    act(() => result.current.cekmeceyiAc());
    expect(result.current.cekmeceAcik).toBe(true);
    act(() => result.current.cekmeceyiKapat());
    expect(result.current.cekmeceAcik).toBe(false);
  });

  it('örnek API sahibe dört türü ve ekleme iznini verir', async () => {
    const { result } = ciz();
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
    expect(result.current.sayiCumlesi).toBe('4 ortak türü var.');
    expect(result.current.duzenleyebilir).toBe(true);
  });

  it('muhasebe türleri görür ama ekleyemez', async () => {
    ornekRolSec('muhasebe');
    const { result } = ciz();
    await waitFor(() => expect(result.current.durum).toBe('hazir'));
    expect(result.current.duzenleyebilir).toBe(false);
  });

  it('ortak için sunucunun 403 mesajını verir', async () => {
    ornekRolSec('ortak');
    const { result } = ciz();
    await waitFor(() => expect(result.current.durum).toBe('yasak'));
    expect(result.current.hataMesaji).toBe('Bu bilgiyi görme izniniz yok.');
  });

  it('başka hatada yeniden denemeyi sunar', async () => {
    sunucu.use(
      http.get('*/api/v1/turler', () =>
        HttpResponse.json(
          { kod: 'sunucu-hatasi', mesaj: 'Sunucuda bir sorun oldu.' },
          { status: 500 },
        ),
      ),
    );
    const { result } = ciz();
    await waitFor(() => expect(result.current.durum).toBe('hata'));
    expect(result.current.hataMesaji).toBe('Sunucuda bir sorun oldu.');
    expect(typeof result.current.tekrarDene).toBe('function');
  });
});
