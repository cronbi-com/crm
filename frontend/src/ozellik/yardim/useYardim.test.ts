/**
 * Kabul cümlesi:
 * Kullanıcı kime soracağını, sık sorulan soruların numaralı cevaplarını
 * ve iletişim yollarını bir bakışta görür. İletişim kişileri backend'den gelir.
 * Adresi girilmemiş kişi bağlantı taşımaz. Ekran backend'in cümlesini gösterir.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createElement, type ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { ADRESLER } from '@/uygulama/adresler';
import { useYardim } from './useYardim';

function ciz() {
  const istemci = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const sarmal = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: istemci }, children);
  return renderHook(() => useYardim(), { wrapper: sarmal });
}

async function hazir() {
  const kanca = ciz();
  await waitFor(() => expect(kanca.result.current.kisiDurumu).toBe('hazir'));
  return kanca.result.current;
}

/** Backend'in yanıtını değiştirir. Adresi girilmemiş kişi böyle denenir. */
function kisileriVer(kisiler: unknown[]) {
  sunucu.use(http.get('*/api/v1/yardim/kisiler', () => HttpResponse.json({ kisiler })));
}
const GIRILMEDI = 'Bu e-posta adresi henüz girilmedi. Adresi işletme sahibi girer.';
const bos = (rol: string) => ({ rol, ad: null, eposta: null, ayarli: false, cumle: GIRILMEDI });

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useYardim', () => {
  it('kime sorulacağını kısa cevapla verir', () => {
    const { result } = ciz();
    expect(result.current.cevap.ana).toMatch(/muhasebe/i);
    expect(result.current.cevap.ek).toMatch(/operasyon/i);
  });

  it('kişiler gelene kadar yükleniyor durumundadır, sorular hemen hazırdır', () => {
    const { result } = ciz();
    expect(result.current.kisiDurumu).toBe('yukleniyor');
    expect(result.current.kisiler).toEqual([]);
    expect(result.current.sorular.length).toBeGreaterThanOrEqual(5);
  });

  it('ortağın sayfalarını anlatan sorular yalnız ortağa gösterilir', async () => {
    const kimlikler = async (rol: 'sahip' | 'ortak') => {
      ornekRolSec(rol);
      const kanca = ciz();
      await waitFor(() => expect(kanca.result.current.kisiDurumu).toBe('hazir'));
      return kanca.result.current.sorular.map((s) => s.kimlik);
    };
    expect(await kimlikler('sahip')).toEqual(['tutar', 'stopaj', 'kdv', 'ornekVeri']);
    expect(await kimlikler('ortak')).toEqual([
      'odeme',
      'fatura',
      'tutar',
      'bilgi',
      'stopaj',
      'kdv',
      'ornekVeri',
    ]);
  });

  it('üç konu kişisini backendden alır ve yalnız biri ana eylemdir', async () => {
    ornekRolSec('ortak');
    const { kisiler } = await hazir();
    expect(kisiler.map((k) => [k.kimlik, k.eposta, k.baglanti, k.cumle, k.ana])).toEqual([
      [
        'muhasebe',
        'muhasebe@ornek.test',
        'mailto:muhasebe@ornek.test',
        'Bu konuya Elif Aksoy bakar.',
        true,
      ],
      [
        'operasyon',
        'operasyon@ornek.test',
        'mailto:operasyon@ornek.test',
        'Bu konuya Kerem Polat bakar.',
        false,
      ],
      ['sahip', 'murat@ornek.test', 'mailto:murat@ornek.test', 'Bu konuya Murat Bey bakar.', false],
    ]);
    expect(kisiler[0]?.adresMetni).toBe('E-posta adresi: muhasebe@ornek.test');
  });

  it('konu, açıklama ve eylem yazısı kişi adı taşımaz ve eylem fiille biter', async () => {
    const { kisiler } = await hazir();
    expect(kisiler.map((k) => k.eylemEtiketi)).toEqual([
      'Muhasebeye e-posta yazın',
      'Operasyona e-posta yazın',
      'İşletme sahibine e-posta yazın',
    ]);
    for (const kisi of kisiler) {
      expect(kisi.konu.length).toBeGreaterThan(0);
      expect(kisi.aciklama).toMatch(/yazın\.$/);
      expect(`${kisi.konu} ${kisi.aciklama} ${kisi.eylemEtiketi}`).not.toMatch(/Murat|Elif|Kerem/);
    }
  });

  it('adresi girilmemiş kişi bağlantı taşımaz, ana eylem adresi olan ilk kişiye geçer', async () => {
    kisileriVer([
      bos('muhasebe'),
      {
        rol: 'operasyon',
        ad: null,
        eposta: 'destek@segika.ornek.test',
        ayarli: true,
        cumle: 'Bu konuya operasyon ekibi bakar.',
      },
      bos('sahip'),
    ]);
    const { kisiler } = await hazir();
    expect(kisiler.map((k) => [k.kimlik, k.eposta, k.baglanti, k.adresMetni, k.ana])).toEqual([
      ['muhasebe', null, null, null, false],
      [
        'operasyon',
        'destek@segika.ornek.test',
        'mailto:destek@segika.ornek.test',
        'E-posta adresi: destek@segika.ornek.test',
        true,
      ],
      ['sahip', null, null, null, false],
    ]);
    expect(kisiler[0]?.cumle).toBe(GIRILMEDI);
  });

  it('hiçbir adres girilmediyse ana eylem ve bağlantı yoktur', async () => {
    kisileriVer([bos('muhasebe'), bos('operasyon'), bos('sahip')]);
    const { kisiler } = await hazir();
    expect(kisiler).toHaveLength(3);
    expect(kisiler.every((k) => k.baglanti === null && !k.ana)).toBe(true);
  });

  it('ayarli yanlışsa adres gelse de bağlantı çizilmez, tanınmayan rol atlanır', async () => {
    kisileriVer([
      { rol: 'muhasebe', ad: null, eposta: '', ayarli: false, cumle: GIRILMEDI },
      { rol: 'bilinmeyen', ad: null, eposta: 'x@ornek.test', ayarli: true, cumle: 'x' },
    ]);
    const { kisiler } = await hazir();
    expect(kisiler.map((k) => [k.kimlik, k.baglanti])).toEqual([['muhasebe', null]]);
  });

  it('backend hata verince hata durumunu ve backendin cümlesini verir', async () => {
    sunucu.use(
      http.get('*/api/v1/yardim/kisiler', () =>
        HttpResponse.json({ kod: 'sunucu', mesaj: 'Kişiler şu an okunamıyor.' }, { status: 500 }),
      ),
    );
    const kanca = ciz();
    await waitFor(() => expect(kanca.result.current.kisiDurumu).toBe('hata'));
    expect(kanca.result.current.kisiHatasi).toBe('Kişiler şu an okunamıyor.');
    expect(kanca.result.current.kisiler).toEqual([]);
    // Kişiler gelmese de sorular görünür.
    expect(kanca.result.current.sorular).not.toHaveLength(0);
  });

  it('beş ile yedi arasında soruyu sırayla numaralar', () => {
    const { result } = ciz();
    const { sorular } = result.current;
    expect(sorular.length).toBeGreaterThanOrEqual(5);
    expect(sorular.length).toBeLessThanOrEqual(7);
    sorular.forEach((soru, sira) => {
      expect(soru.numara).toBe(`${sira + 1}.`);
      expect(soru.soru).toMatch(/\?$/);
      expect(soru.cevap.length).toBeGreaterThan(0);
    });
    expect(sorular[0]?.baglanti?.yol).toBe('/odemeler');
  });

  it('her bağlantı gerçek bir adrese gider', () => {
    const { result } = ciz();
    const yollar = new Set(ADRESLER.map((a) => a.yol));
    const baglantilar = result.current.sorular.flatMap((s) => (s.baglanti ? [s.baglanti] : []));
    expect(baglantilar.length).toBeGreaterThanOrEqual(4);
    for (const baglanti of baglantilar) {
      expect(yollar.has(baglanti.yol), baglanti.yol).toBe(true);
      expect(baglanti.etiket.length).toBeGreaterThan(0);
    }
  });

  it('stopajı gündelik sözle açıklar', () => {
    const { result } = ciz();
    const stopaj = result.current.sorular.find((s) => /stopaj/i.test(s.soru));
    expect(stopaj?.cevap).toContain('devlete ödenen vergidir');
  });
});
