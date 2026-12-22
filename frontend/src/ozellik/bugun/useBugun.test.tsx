/**
 * Kabul cümlesi: Ortak "Bugün" ekranında bu ay ne kadar kazandığını ve ne zaman ödeneceğini görür.
 * Sonra seviyesini, yapacağı işleri ve son üç hareketini görür.
 * Kadrolu uzman maaşını, kotasını ve primini görür.
 * Mevcut müşteri yalnız ücretsiz kullanım ayını görür. Ona hiçbir tutar gösterilmez.
 * Yönetim ekibi ortaklara ödenecek tutarı, şirkete kalan payı ve bekleyen kararları görür.
 * Her rol yalnız izni olan bölüm, blok ve alanları görür. Sunucu izinsiz alanı göndermez.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { api, type Sema } from '@/baglanti/api';
import { ORNEK_ORTAK_ANAHTARI } from '@/baglanti/api/mock/hakedis';
import { ortakOzeti } from '@/baglanti/api/mock/ozet';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { cumleMetni, useBugun, type BugunDurumu, type Cumle } from './useBugun';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  window.localStorage.clear();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

function yeniIstemci(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

function sarmalayici({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={yeniIstemci()}>{children}</QueryClientProvider>;
}

function ortakOl(kod?: string) {
  ornekRolSec('ortak');
  if (kod) window.localStorage.setItem(ORNEK_ORTAK_ANAHTARI, kod);
}

async function hazirGorunum() {
  const { result } = renderHook(() => useBugun(), { wrapper: sarmalayici });
  await waitFor(() => expect(result.current.durum).toBe('hazir'));
  const durum = result.current as Extract<BugunDurumu, { durum: 'hazir' }>;
  return durum.gorunum;
}

function metinler(cumleler: readonly Cumle[]): string[] {
  return cumleler.map(cumleMetni);
}

function ortakOzetiIle(degisiklik: (o: Sema<'OrtakOzeti'>) => Sema<'OrtakOzeti'>) {
  sunucu.use(
    http.get('*/api/v1/ozet', () => HttpResponse.json(degisiklik(ortakOzeti('istoc-cozum-05')))),
  );
}

describe('useBugun', () => {
  it('veri gelirken yükleniyor durumundadır', () => {
    ortakOl();
    const { result } = renderHook(() => useBugun(), { wrapper: sarmalayici });
    expect(result.current.durum).toBe('yukleniyor');
  });

  it('nakit ortak: kazancı, ödeme gününü, seviyeyi, işleri ve son hareketleri verir', async () => {
    ortakOl();
    const g = await hazirGorunum();
    expect(g.tur).toBe('ortak');
    if (g.tur !== 'ortak') return;
    expect(g.bicim).toBe('nakit');
    expect(g.cevapBasligi).toBe('Kasım 2026');
    expect(metinler(g.cevap)).toEqual([
      'Bu ay 55.171,75 ₺ kazandınız.',
      'Ödemenizi 31 Aralık 2026 Perşembe günü yapacağız.',
    ]);
    expect(g.ikinci?.baslik).toBe('Seviyeniz');
    expect(g.ikinci?.aciklama).toEqual([
      'Seviye, kazanç oranınızı belirler.',
      'Oran, tahsilattan aldığınız paydır.',
      'Tahsilat, müşterilerinizden alınan ödemedir.',
    ]);
    expect(metinler(g.ikinci?.cumleler ?? [])).toEqual([
      'Bu ay 308.961,66 ₺ tahsilat yaptınız.',
      'Oranınız %30 oldu.',
      'En üst seviyedesiniz.',
    ]);
    expect(g.yapilacaklar?.isler.map((i) => i.no)).toEqual(
      [...(g.yapilacaklar?.isler.map((i) => i.no) ?? [])].sort((a, b) => a - b),
    );
    expect(g.yapilacaklar?.isler.at(-1)).toEqual({
      no: g.yapilacaklar?.isler.length,
      metin: 'Profil bilgilerinizi kontrol edin.',
      adres: '/profil',
    });
    expect(g.hareketler?.satirlar).toHaveLength(3);
    expect(g.hareketler?.hepsi).toEqual({ metin: 'Hepsini görün', adres: '/hakedis' });
    for (const s of g.hareketler?.satirlar ?? []) {
      expect(s.adres).toMatch(/^\/hakedis\/\d{4}-\d{2}\/satir\/\d+$/);
      expect(s.tarih).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('geri alma hareketini açıkça geri alma olarak anlatır', async () => {
    ortakOl();
    const g = await hazirGorunum();
    if (g.tur !== 'ortak') throw new Error('ortak görünümü beklenirdi');
    const geri = g.hareketler?.satirlar[0];
    expect(geri?.adres).toBe('/hakedis/2026-11/satir/15');
    expect(geri?.etiket).toEqual({ tur: 'geri_alma', metin: 'Geri alma' });
    const cumleler = metinler(geri?.cumleler ?? []);
    expect(cumleler).toEqual([
      'Bu satırın tutarı −1.103,43 ₺.',
      'Bu tutar hakedişinizden çıkarılır.',
    ]);
    expect(cumleler.join(' ')).not.toMatch(/geri alındı/);
  });

  it('düzeltme hareketini düzeltme olarak anlatır ve adı gizli müşteriyi yazar', async () => {
    ortakOl();
    ortakOzetiIle((o) => ({
      ...o,
      son_hareketler: [
        {
          id: 'd1',
          ay: '2026-11',
          no: 16,
          satir_turu: 'duzeltme',
          tarih: '2026-11-18',
          musteri_adi: null,
          katki: 'tanistir',
          hakedis: 120.5,
        },
      ],
    }));
    const g = await hazirGorunum();
    if (g.tur !== 'ortak') throw new Error('ortak görünümü beklenirdi');
    const satir = g.hareketler?.satirlar[0];
    expect(satir?.etiket).toEqual({ tur: 'duzeltme', metin: 'Düzeltme' });
    expect(satir?.baslik).toBe('Adı gizli müşteri');
    expect(satir?.katki).toBe('Müşteriyi siz tanıştırdınız.');
    expect(metinler(satir?.cumleler ?? [])).toEqual([
      'Bu satırın tutarı 120,50 ₺.',
      'Bu satır eski bir satırı düzeltir.',
    ]);
  });

  it('sonraki seviyeye kalan tutar varsa kalanı ve sonraki oranı yazar', async () => {
    ortakOl();
    ortakOzetiIle((o) => ({ ...o, oran: 0.25, sonraki_seviye_kalan: 9656.55, sonraki_oran: 0.3 }));
    const g = await hazirGorunum();
    if (g.tur !== 'ortak') throw new Error('ortak görünümü beklenirdi');
    const cumleler = metinler(g.ikinci?.cumleler ?? []);
    expect(cumleler).toContain('Oranınız %25 oldu.');
    expect(cumleler).toContain('Sonraki seviye için 9.656,55 ₺ tahsilat daha gerekiyor.');
    expect(cumleler).toContain('Sonraki seviyede oranınız %30 olur.');
    expect(cumleler).not.toContain('En üst seviyedesiniz.');
  });

  it('oran yoksa oran ve seviye cümlesi yazmaz', async () => {
    ortakOl();
    ortakOzetiIle((o) => ({ ...o, oran: null, sonraki_seviye_kalan: null, sonraki_oran: null }));
    const g = await hazirGorunum();
    if (g.tur !== 'ortak') throw new Error('ortak görünümü beklenirdi');
    expect(metinler(g.ikinci?.cumleler ?? [])).toEqual(['Bu ay 308.961,66 ₺ tahsilat yaptınız.']);
    expect(g.ikinci?.aciklama).toEqual([]);
  });

  it('ağ lideri de kendi nakit özetini görür', async () => {
    ornekRolSec('ag-lideri');
    const g = await hazirGorunum();
    if (g.tur !== 'ortak') throw new Error('ortak görünümü beklenirdi');
    expect(g.bicim).toBe('nakit');
    expect(metinler(g.ikinci?.cumleler ?? [])).toContain(
      'Sonraki seviye için 9.656,55 ₺ tahsilat daha gerekiyor.',
    );
  });

  it('kadrolu uzman kotayı doldurduysa maaşı ve primi görür', async () => {
    ortakOl('istoc-kadrolu-01');
    const g = await hazirGorunum();
    if (g.tur !== 'ortak') throw new Error('ortak görünümü beklenirdi');
    expect(g.bicim).toBe('bordro');
    expect(metinler(g.cevap)).toEqual([
      'Bu ay 50.000 ₺ maaş alacaksınız.',
      'Maaşınız 30 Kasım 2026 Pazartesi günü ödenecek.',
    ]);
    expect(g.ikinci?.baslik).toBe('Kotanız');
    expect(metinler(g.ikinci?.cumleler ?? [])).toEqual([
      'Bu ay 264.824,28 ₺ satış yaptınız.',
      'Kotanız 125.000 ₺.',
      'Kotayı doldurdunuz.',
      'Bu ay 20.973,64 ₺ prim kazandınız.',
      'Priminiz maaşınızla birlikte ödenir.',
    ]);
    expect(g.hareketler?.satirlar.map((s) => s.adres)).toEqual([
      '/hakedis/2026-11',
      '/hakedis/2026-10',
      '/hakedis/2026-09',
    ]);
    expect(g.hareketler?.satirlar[0]?.baslik).toBe('Kasım 2026');
    expect(metinler(g.hareketler?.satirlar[0]?.cumleler ?? [])).toEqual([
      'Maaşınız 50.000 ₺.',
      'Priminiz 20.973,64 ₺.',
    ]);
  });

  it('kadrolu uzman kotayı dolduramadıysa kalanı görür', async () => {
    ortakOl('istoc-kadrolu-03');
    const g = await hazirGorunum();
    if (g.tur !== 'ortak') throw new Error('ortak görünümü beklenirdi');
    const cumleler = metinler(g.ikinci?.cumleler ?? []);
    expect(cumleler).toContain('Kotanın dolmasına 14.656,55 ₺ kaldı.');
    expect(cumleler).toContain('Kotayı doldurursanız prim kazanırsınız.');
    expect(cumleler).not.toContain('Kotayı doldurdunuz.');
  });

  it('bordro bilgisi yoksa boş durum verir', async () => {
    ortakOl();
    ortakOzetiIle((o) => ({ ...o, odeme_bicimi: 'bordro', bordro: null }));
    const g = await hazirGorunum();
    expect(g.tur).toBe('bordroYok');
  });

  it('mevcut müşteri yalnız ücretsiz ay görür ve hiçbir tutar görmez', async () => {
    ortakOl('istoc-musteri-03');
    const g = await hazirGorunum();
    if (g.tur !== 'ortak') throw new Error('ortak görünümü beklenirdi');
    expect(g.bicim).toBe('ucretsiz_kullanim');
    expect(metinler(g.cevap)).toEqual([
      'Bugüne kadar 12 ay ücretsiz kullanım kazandınız.',
      'Bu ay yeni ücretsiz ay kazanmadınız.',
    ]);
    expect(g.ikinci?.aciklama[0]).toBe(
      'Ücretsiz kullanım, ürünü para ödemeden kullandığınız aydır.',
    );
    expect(metinler(g.ikinci?.cumleler ?? [])).toEqual(['Sonucu beklenen tavsiyeniz yok.']);
    expect(g.hareketler?.satirlar[0]?.baslik).toBe('Ünal Hırdavat');
    expect(metinler(g.hareketler?.satirlar[0]?.cumleler ?? [])).toEqual([
      'Ünal Hırdavat müşterimiz oldu.',
      'Siz 2 ay ücretsiz kullanım kazandınız.',
    ]);
    const hepsi = JSON.stringify(g);
    expect(hepsi).not.toContain('₺');
    expect(hepsi).not.toContain('tutar');
    expect(hepsi).not.toMatch(/nakit/i);
  });

  it('bekleyen tavsiye ve diğer ödül durumlarını anlatır', async () => {
    ortakOl('istoc-musteri-03');
    sunucu.use(
      http.get('*/api/v1/ozet', () => {
        const o = ortakOzeti('istoc-musteri-03');
        const odul = (
          durum: Sema<'UcretsizKullanimOdulu'>['durum'],
          ad: string,
        ): Sema<'UcretsizKullanimOdulu'> => ({
          ortak_kodu: 'istoc-musteri-03',
          musteri_kodu: ad,
          musteri_adi: ad,
          tarih: '2026-11-10',
          durum,
          tavsiye_eden_ucretsiz_ay: 0,
          yeni_musteri_ucretsiz_ay: 1,
          deger: null,
        });
        return HttpResponse.json({
          ...o,
          ucretsiz_kullanim: {
            bu_ay_ucretsiz_ay: 3,
            toplam_ucretsiz_ay: 10,
            bekleyen_tavsiye: 2,
            son_oduller: [odul('bekliyor', 'A'), odul('kosul_yok', 'B'), odul('sinir_doldu', 'C')],
          },
        });
      }),
    );
    const g = await hazirGorunum();
    if (g.tur !== 'ortak') throw new Error('ortak görünümü beklenirdi');
    expect(metinler(g.cevap)[1]).toBe('Bu ay 3 ay ücretsiz kullanım kazandınız.');
    expect(metinler(g.ikinci?.cumleler ?? [])).toEqual(['2 tavsiyenizin sonucu bekleniyor.']);
    const [a, b, c] = (g.hareketler?.satirlar ?? []).map((s) => metinler(s.cumleler));
    expect(a).toEqual(['A için sonuç bekleniyor.']);
    expect(b).toEqual([
      'B için ödül şartları tamamlanmadı.',
      'Bu tavsiyeden ücretsiz ay kazanmadınız.',
    ]);
    expect(c).toEqual([
      'C müşterimiz oldu.',
      'Ödül sınırınız doluydu.',
      'Bu tavsiye için ödül vermedik.',
    ]);
  });

  it('sahip ortaklara ödenecek tutarı, şirket payını ve kararları görür', async () => {
    ornekRolSec('sahip');
    const g = await hazirGorunum();
    expect(g.tur).toBe('yonetim');
    if (g.tur !== 'yonetim') return;
    const [odenecek, kalan, karar] = metinler(g.cevap);
    expect(odenecek).toMatch(/^Bu ay ortaklara [\d.,]+ ₺ ödeyeceksiniz\.$/);
    expect(kalan).toMatch(/^Ortaklara ödemeden sonra şirkete [\d.,]+ ₺ kalır\.$/);
    expect(karar).toMatch(/^\d+ karar sizi bekliyor\.$|^Sizi bekleyen karar yok\.$/);
    expect(g.anaEylem).toEqual({ metin: 'Kararları görün', adres: '/yonetim/kararlar' });
    expect(g.rakamlar?.ogeler.map((r) => r.anahtar)).toEqual([
      'sirketTahsilati',
      'ortakOdemesi',
      'katkiPayi',
      'bekleyenKarar',
    ]);
    expect(g.odemeDagilimi).not.toBeNull();
    expect(g.kapanis).not.toBeNull();
    expect(g.olaylar).toBe(true);
  });

  it('muhasebe para bloklarını görür, karar listesini ve son olayları görmez', async () => {
    ornekRolSec('muhasebe');
    const g = await hazirGorunum();
    if (g.tur !== 'yonetim') throw new Error('yönetim görünümü beklenirdi');
    expect(g.rakamlar?.ogeler.map((r) => r.anahtar)).toEqual([
      'sirketTahsilati',
      'ortakOdemesi',
      'katkiPayi',
    ]);
    expect(g.kararlar).toBeNull();
    expect(g.yapilacaklar).toBeNull();
    expect(g.olaylar).toBe(false);
    expect(g.anaEylem?.metin).toBe('Ay kapanışını görün');
    expect(g.kapanis?.baglanti).toBeNull();
  });

  it('operasyon katkı payını ve tutarları görmez, sunucu da göndermez', async () => {
    ornekRolSec('operasyon');
    const g = await hazirGorunum();
    if (g.tur !== 'yonetim') throw new Error('yönetim görünümü beklenirdi');
    expect(metinler(g.cevap).some((m) => m.includes('₺'))).toBe(false);
    expect(g.rakamlar?.ogeler.map((r) => r.anahtar)).toEqual(['bekleyenKarar']);
    expect(g.odemeDagilimi).toBeNull();
    expect(g.odemeGunleri).toBeNull();
    const { data } = await api.GET('/ozet');
    expect(data && 'sirkete_kalan' in data).toBe(false);
  });

  it('sunucu hata verirse hata durumuna geçer ve yeniden dener', async () => {
    ortakOl();
    let istek = 0;
    sunucu.use(
      http.get('*/api/v1/ozet', () => {
        istek += 1;
        return HttpResponse.json({ kod: 'sunucu-hatasi', mesaj: 'Sorun oldu.' }, { status: 500 });
      }),
    );
    const { result } = renderHook(() => useBugun(), { wrapper: sarmalayici });
    await waitFor(() => expect(result.current.durum).toBe('hata'));
    const durum = result.current as Extract<BugunDurumu, { durum: 'hata' }>;
    durum.tekrarDene();
    await waitFor(() => expect(istek).toBe(2));
  });
});
