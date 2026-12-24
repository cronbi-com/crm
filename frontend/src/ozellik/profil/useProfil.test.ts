/**
 * Kabul cümlesi:
 * Ortak bilgilerini türünün şemasından çizilen formda görür ve kaydeder.
 * Hata mesajları Türkçedir. Vergi profilinin özetini görür.
 * Şemaya yeni alan eklenince form kod değişmeden o alanı gösterir.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { sarmalayiciKur } from './test/cizim';
import { useProfil } from './useProfil';

beforeAll(() => sunucu.listen());
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

function ciz() {
  return renderHook(() => useProfil(), { wrapper: sarmalayiciKur() });
}

describe('useProfil', () => {
  it('ortak için profili, türün şemasını ve vergi özetini verir', async () => {
    ornekRolSec('ortak');
    const { result } = ciz();
    expect(result.current.yukleniyor).toBe(true);
    await waitFor(() => expect(result.current.yukleniyor).toBe(false));
    expect(result.current.hata).toBe(false);
    expect(result.current.kip).toBe('ortak');
    expect(result.current.kullanici).toEqual({
      ad: 'Seda Özdemir',
      eposta: 'seda.ozdemir.istoc@localhost.test',
    });
    expect(result.current.ortak).toEqual({
      ortakKodu: 'istoc-cozum-05',
      tur: 'cozum-ortagi',
      turAdi: 'Çözüm ortağı',
    });
    // Form, türün şema uç noktasından gelen şemayla çizilir.
    expect(result.current.sema?.properties?.sirket_turu?.title).toBe('Şirket türü');
    expect(result.current.sema?.required).toEqual(['sirket_turu', 'uzmanlik_alani']);
    expect(result.current.baslangic).toMatchObject({
      sirket_turu: 'limited',
      demo_yapabilir: true,
    });
    expect(result.current.vergi).toEqual({
      kod: 'fatura',
      ad: 'Şirket faturası',
      aciklama: 'Ortak her ay hakediş için fatura keser.',
      belgeTuru: 'fatura',
      stopajOrani: null,
    });
    expect(result.current.kaydedildi).toBe(false);
    expect(result.current.kayitHatasi).toBeNull();
  });

  it('formu profildeki şemadan değil türün şema uç noktasından alır', async () => {
    ornekRolSec('ortak');
    let istenenTur: string | null = null;
    sunucu.use(
      http.get('*/api/v1/sema/ortak-turu/:tur', ({ params }) => {
        istenenTur = String(params.tur);
        return HttpResponse.json({
          tur: 'cozum-ortagi',
          sema: {
            type: 'object',
            properties: { web_sitesi: { type: 'string', format: 'uri', title: 'Web siteniz' } },
          },
        });
      }),
    );
    const { result } = ciz();
    await waitFor(() => expect(result.current.yukleniyor).toBe(false));
    expect(istenenTur).toBe('cozum-ortagi');
    expect(Object.keys(result.current.sema?.properties ?? {})).toEqual(['web_sitesi']);
  });

  it('yönetim ekibinde form ve şema isteği yoktur', async () => {
    let semaIstendi = false;
    sunucu.use(
      http.get('*/api/v1/sema/ortak-turu/:tur', () => {
        semaIstendi = true;
        return HttpResponse.json({ tur: 'x', sema: { type: 'object' } });
      }),
    );
    const { result } = ciz();
    await waitFor(() => expect(result.current.yukleniyor).toBe(false));
    expect(result.current.kip).toBe('yonetim');
    expect(result.current.kullanici?.ad).toBe('Murat Bey');
    expect(result.current.roller).toEqual(['sahip']);
    expect(result.current.ortak).toBeNull();
    expect(result.current.sema).toBeNull();
    expect(result.current.vergi).toBeNull();
    expect(semaIstendi).toBe(false);
  });

  it('şema geçersizse hata durumuna geçer', async () => {
    ornekRolSec('ortak');
    sunucu.use(
      http.get('*/api/v1/sema/ortak-turu/:tur', () =>
        HttpResponse.json({ tur: 'cozum-ortagi', sema: { type: 'object', required: 'ad' } }),
      ),
    );
    const { result } = ciz();
    await waitFor(() => expect(result.current.hata).toBe(true));
    expect(result.current.sema).toBeNull();
  });

  it('profil gelmezse hata verir ve yeniden dener', async () => {
    ornekRolSec('ortak');
    sunucu.use(
      http.get(
        '*/api/v1/profil',
        () => HttpResponse.json({ kod: 'sunucu-hatasi', mesaj: 'Sorun' }, { status: 500 }),
        { once: true },
      ),
    );
    const { result } = ciz();
    await waitFor(() => expect(result.current.hata).toBe(true));
    act(() => result.current.yenidenDene());
    await waitFor(() => expect(result.current.hata).toBe(false));
    await waitFor(() => expect(result.current.kip).toBe('ortak'));
  });

  it('sunucunun Türkçe hata mesajını verir', async () => {
    ornekRolSec('ortak');
    const { result } = ciz();
    await waitFor(() => expect(result.current.yukleniyor).toBe(false));
    act(() => result.current.kaydet({ uzmanlik_alani: '' }));
    await waitFor(() =>
      expect(result.current.kayitHatasi).toBe('Uzmanlık alanı alanını doldurun.'),
    );
    expect(result.current.kaydedildi).toBe(false);
    expect(result.current.kaydediliyor).toBe(false);
  });

  it('alanları kaydeder ve profili günceller', async () => {
    ornekRolSec('ortak');
    let gonderilen: unknown = null;
    sunucu.use(
      http.put('*/api/v1/profil', async ({ request }) => {
        gonderilen = await request.clone().json();
        return undefined;
      }),
    );
    const { result } = ciz();
    await waitFor(() => expect(result.current.yukleniyor).toBe(false));
    act(() =>
      result.current.kaydet({
        sirket_turu: 'anonim',
        uzmanlik_alani: 'Lojistik',
        demo_yapabilir: false,
      }),
    );
    await waitFor(() => expect(result.current.kaydedildi).toBe(true));
    expect(gonderilen).toEqual({
      alanlar: { sirket_turu: 'anonim', uzmanlik_alani: 'Lojistik', demo_yapabilir: false },
    });
    expect(result.current.kayitHatasi).toBeNull();
    expect(result.current.baslangic).toMatchObject({
      sirket_turu: 'anonim',
      uzmanlik_alani: 'Lojistik',
      demo_yapabilir: false,
    });
  });
});
