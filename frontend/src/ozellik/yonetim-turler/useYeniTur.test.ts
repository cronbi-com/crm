/**
 * Kabul cümlesi: İşletme sahibi yeni ortak türünü kod yazmadan ekler.
 * Form sözleşmedeki kuralları önceden denetler. İstek gövdesi tür alanlarının şemasını taşır.
 * Sunucu 400 ya da 409 dönerse form sunucunun mesajını gösterir ve değerleri korur.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createElement, type ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import type { YeniTurIstegi } from './sorgular';
import { useYeniTur, YENI_TUR_KIMLIKLERI } from './useYeniTur';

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

function ciz(eklendi = vi.fn()) {
  const sonuc = renderHook(() => useYeniTur({ eklendi }), { wrapper: sarmala });
  return { ...sonuc, eklendi };
}

const YANIT = {
  duzenleyebilir: true,
  kural_setleri: [],
  tur: {
    kod: 'etkinlik-ortagi',
    ad: 'Etkinlik ortağı',
    aciklama: '',
    katkilar: ['tanistir'],
    odeme_bicimi: 'nakit',
    alan_semasi: {},
    gecerli_kural_seti: {
      tur: 'etkinlik-ortagi',
      surum: 1,
      durum: 'taslak',
      yururluk_tarihi: null,
      aciklama: 'İlk taslak.',
    },
    vergi_profili: 'fatura',
    gorunurluk_politikasi: {
      alt_seviye_sayisi: 1,
      ad_gorunur: true,
      toplam_gorunur: false,
      musteri_adi_gorunur: false,
      aciklama: 'Ortak 1 seviye altındaki kişilerin adını görür.',
    },
    ortak_sayisi: 0,
  },
};

describe('useYeniTur', () => {
  it('vergi profillerini seçenek olarak verir', async () => {
    const { result } = ciz();
    await waitFor(() => expect(result.current.vergiProfilleri.length).toBeGreaterThan(0));
    const ilk = result.current.vergiProfilleri[0];
    expect(ilk).toEqual({
      value: expect.any(String) as string,
      label: expect.any(String) as string,
      aciklama: expect.any(String) as string,
    });
  });

  it('boş formu göndermez ve her eksiği yalın bir cümleyle söyler', async () => {
    const { result, eklendi } = ciz();
    expect(result.current.hatalar).toEqual({});

    let sonuc: Awaited<ReturnType<typeof result.current.gonder>> | undefined;
    await act(async () => {
      sonuc = await result.current.gonder();
    });

    expect(sonuc).toEqual({ gecerli: false, ilkHata: YENI_TUR_KIMLIKLERI.ad });
    expect(result.current.hatalar).toEqual({
      ad: 'Türün adını yazın. Ad 2 ile 60 harf arasında olur.',
      katkilar: 'En az bir katkı seçin.',
      vergiProfili: 'Vergi profilini seçin.',
    });
    expect(result.current.hataSayisi).toBe(3);
    expect(eklendi).not.toHaveBeenCalled();
  });

  it('alan başlığı ve seçenek listesi eksikse alanın hatasını verir', async () => {
    const { result } = ciz();
    act(() => {
      result.current.adDegistir('Etkinlik ortağı');
      result.current.katkilarDegistir(['tanistir']);
      result.current.vergiProfiliDegistir('fatura');
      result.current.alanEkle();
    });
    const kimlik = result.current.degerler.alanlar[0]?.kimlik ?? '';
    act(() => result.current.alanGuncelle(kimlik, { tur: 'secenek' }));

    let sonuc: Awaited<ReturnType<typeof result.current.gonder>> | undefined;
    await act(async () => {
      sonuc = await result.current.gonder();
    });
    expect(sonuc).toEqual({ gecerli: false, ilkHata: YENI_TUR_KIMLIKLERI.alanBasligi(kimlik) });
    expect(result.current.hatalar.alanlar?.[kimlik]).toEqual({
      baslik: 'Alanın başlığını yazın.',
      secenekler: 'En az bir seçenek yazın.',
    });

    act(() => {
      result.current.alanGuncelle(kimlik, { baslik: 'Bölge' });
      result.current.secenekEkle(kimlik);
    });
    // Seçeneğin adı boşsa alan yine eksiktir.
    expect(result.current.hatalar.alanlar?.[kimlik]).toEqual({
      secenekler: 'Her seçeneğin adını yazın.',
    });
  });

  it('istek gövdesini şemayla birlikte kurar, başarıda yeni türün kısa adını verir', async () => {
    let gelen: YeniTurIstegi | undefined;
    sunucu.use(
      http.post('*/api/v1/turler', async ({ request }) => {
        gelen = (await request.json()) as YeniTurIstegi;
        return HttpResponse.json(YANIT, { status: 201 });
      }),
    );
    const { result, eklendi } = ciz();
    act(() => {
      result.current.adDegistir('  Etkinlik ortağı ');
      result.current.aciklamaDegistir('Etkinlikte müşteri tanıştırır.');
      result.current.katkilarDegistir(['kapatir', 'tanistir']);
      result.current.odemeBicimiDegistir('ucretsiz_kullanim');
      result.current.vergiProfiliDegistir('fatura');
      result.current.altSeviyeDegistir(2);
      result.current.adGorunurDegistir(true);
      result.current.musteriAdiGorunurDegistir(true);
      result.current.alanEkle();
      result.current.alanEkle();
    });
    const [birinci, ikinci] = result.current.degerler.alanlar.map((a) => a.kimlik);
    act(() => {
      result.current.alanGuncelle(birinci ?? '', { baslik: 'Etkinlik adı', zorunlu: true });
      result.current.alanGuncelle(ikinci ?? '', { baslik: 'Salon', tur: 'secenek' });
      result.current.secenekEkle(ikinci ?? '');
      result.current.secenekEkle(ikinci ?? '');
    });
    const [s1, s2] = result.current.degerler.alanlar[1]?.secenekler.map((s) => s.kimlik) ?? [];
    act(() => {
      result.current.secenekGuncelle(ikinci ?? '', s1 ?? '', 'Büyük salon');
      result.current.secenekGuncelle(ikinci ?? '', s2 ?? '', 'Küçük salon');
    });

    expect(result.current.onizleme).toEqual([
      'Etkinlik adı: metin, zorunlu.',
      'Salon: seçenek listesi (Büyük salon, Küçük salon), isteğe bağlı.',
    ]);

    let sonuc: Awaited<ReturnType<typeof result.current.gonder>> | undefined;
    await act(async () => {
      sonuc = await result.current.gonder();
    });

    expect(sonuc).toEqual({ gecerli: true });
    expect(gelen).toEqual({
      ad: 'Etkinlik ortağı',
      aciklama: 'Etkinlikte müşteri tanıştırır.',
      katkilar: ['tanistir', 'kapatir'],
      odeme_bicimi: 'ucretsiz_kullanim',
      vergi_profili: 'fatura',
      gorunurluk: {
        alt_seviye_sayisi: 2,
        ad_gorunur: true,
        toplam_gorunur: false,
        musteri_adi_gorunur: true,
      },
      alan_semasi: {
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        type: 'object',
        title: 'Etkinlik ortağı bilgileri',
        properties: {
          etkinlik_adi: { type: 'string', title: 'Etkinlik adı', 'x-sira': 1 },
          salon: {
            type: 'string',
            title: 'Salon',
            enum: ['buyuk_salon', 'kucuk_salon'],
            'x-etiketler': { buyuk_salon: 'Büyük salon', kucuk_salon: 'Küçük salon' },
            'x-sira': 2,
          },
        },
        required: ['etkinlik_adi'],
      },
    });
    expect(eklendi).toHaveBeenCalledWith('etkinlik-ortagi');
    // Başarıdan sonra form boşalır.
    expect(result.current.degerler.ad).toBe('');
    expect(result.current.degerler.alanlar).toEqual([]);
  });

  it.each([
    [400, 'gecersiz-istek', 'Türün adı çok kısa.'],
    [409, 'cakisma', 'Bu adla bir tür zaten var.'],
  ])('%i yanıtında sunucunun mesajını gösterir ve değerleri korur', async (durum, kod, mesaj) => {
    sunucu.use(
      http.post('*/api/v1/turler', () => HttpResponse.json({ kod, mesaj }, { status: durum })),
    );
    const { result, eklendi } = ciz();
    act(() => {
      result.current.adDegistir('Çözüm ortağı');
      result.current.katkilarDegistir(['kapatir']);
      result.current.vergiProfiliDegistir('fatura');
    });

    let sonuc: Awaited<ReturnType<typeof result.current.gonder>> | undefined;
    await act(async () => {
      sonuc = await result.current.gonder();
    });

    expect(sonuc).toEqual({ gecerli: false, ilkHata: YENI_TUR_KIMLIKLERI.sunucuHatasi });
    expect(result.current.sunucuHatasi).toBe(mesaj);
    expect(result.current.degerler.ad).toBe('Çözüm ortağı');
    expect(eklendi).not.toHaveBeenCalled();
  });

  it('sunucuya ulaşılamazsa genel bir hata cümlesi gösterir', async () => {
    sunucu.use(http.post('*/api/v1/turler', () => HttpResponse.error()));
    const { result } = ciz();
    act(() => {
      result.current.adDegistir('Etkinlik ortağı');
      result.current.katkilarDegistir(['kapatir']);
      result.current.vergiProfiliDegistir('fatura');
    });
    await act(async () => {
      await result.current.gonder();
    });
    expect(result.current.sunucuHatasi).toBe('Tür eklenemedi. Lütfen yeniden deneyin.');
  });
});
