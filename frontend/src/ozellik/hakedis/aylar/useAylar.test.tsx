/**
 * Kabul cümlesi:
 * Ortak "Aylar" ekranında seçili yılın aylarını görür. Yıl adresteki `yil` değerinden gelir.
 * Değer yoksa ya da geçersizse en yeni yıl gösterilir. Yıl seçenekleri sunucu listesindeki yıllardır.
 * Her ay için ay adı, durum, kazanç cümlesi ve ödeme günü cümlesi vardır.
 * Ücretsiz kullanım kazanan ortakta hiçbir cümlede "₺" yoktur.
 * Liste boşsa boş durum, istek hata verirse hata durumu gösterilir.
 */
import { waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Sema } from '@/baglanti/api';
import { ORNEK_ORTAK_ANAHTARI } from '@/baglanti/api/mock/hakedis';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import type { Rol } from '@/baglanti/oturum';
import { tutar } from '@/uygulama/bicim';
import { adresteCiz } from './test/ortam';
import { useAylar, yilCoz, type AylarGorunumu } from './useAylar';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  window.localStorage.clear();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

function rolSec(rol: Rol, ortak?: string) {
  ornekRolSec(rol);
  if (ortak) window.localStorage.setItem(ORNEK_ORTAK_ANAHTARI, ortak);
}

/** Görünüm modelini yönlendirici ve sorgu istemcisi içinde çalıştırır. */
function modeliCalistir(yol: string, rol: Rol = 'ortak') {
  const sonuc: { son: AylarGorunumu | null } = { son: null };
  function Yoklayici() {
    sonuc.son = useAylar();
    return null;
  }
  const yonlendirici = adresteCiz(Yoklayici, yol, rol);
  const model = () => {
    if (!sonuc.son) throw new Error('Model henüz çizilmedi.');
    return sonuc.son;
  };
  return { model, yonlendirici };
}

async function hazirBekle(m: () => AylarGorunumu) {
  await waitFor(() => expect(m().durum).not.toBe('yukleniyor'), { timeout: 5000 });
}

function ornekAy(ek: Partial<Sema<'Ay'>>): Sema<'Ay'> {
  return {
    ay: '2026-11',
    toplam_hakedis: 1250,
    satir_sayisi: 3,
    odeme_tarihi: '2026-12-31',
    durum: 'acik',
    odeme_bicimi: 'nakit',
    tahsilat: null,
    kota_seviyesi: null,
    oran: null,
    maas: null,
    ucretsiz_ay: null,
    ...ek,
  };
}

describe('yilCoz', () => {
  const yillar = [2026, 2025, 2024];
  it('geçerli yılı olduğu gibi verir', () => {
    expect(yilCoz(2025, yillar)).toBe(2025);
    expect(yilCoz('2024', yillar)).toBe(2024);
  });
  it('yıl yoksa ya da geçersizse en yeni yılı verir', () => {
    expect(yilCoz(undefined, yillar)).toBe(2026);
    expect(yilCoz('abc', yillar)).toBe(2026);
    expect(yilCoz(2019, yillar)).toBe(2026);
    expect(yilCoz('2025.5', yillar)).toBe(2026);
  });
  it('liste boşsa yıl yoktur', () => {
    expect(yilCoz(2026, [])).toBeNull();
  });
});

describe('useAylar', () => {
  it('yıl yoksa en yeni yılı gösterir ve yıl seçeneklerini yeniden eskiye sıralar', async () => {
    rolSec('ortak');
    const { model } = modeliCalistir('/hakedis');
    await hazirBekle(model);
    expect(model().durum).toBe('hazir');
    expect(model().yil).toBe(2026);
    expect(model().yilSecenekleri.map((s) => s.value)).toEqual(['2026', '2025']);
    expect(model().satirlar.every((s) => s.ay.startsWith('2026-'))).toBe(true);
    expect(model().satirlar[0]?.ay).toBe('2026-11');
    expect(model().girisCumlesi).toBe('2026 yılında 11 ayın kaydı var.');
    expect(model().baslik).toBe('Aylar');
    expect(model().terim).toBe('Hakediş, ortak olarak kazandığınız paradır.');
  });

  it('adresteki geçerli yılı gösterir', async () => {
    rolSec('ortak');
    const { model } = modeliCalistir('/hakedis?yil=2025');
    await hazirBekle(model);
    expect(model().yil).toBe(2025);
    expect(model().satirlar.every((s) => s.ay.startsWith('2025-'))).toBe(true);
    expect(model().girisCumlesi).toBe('2025 yılında 10 ayın kaydı var.');
  });

  it('geçersiz yılda çökmez ve en yeni yılı gösterir', async () => {
    rolSec('ortak');
    const { model } = modeliCalistir('/hakedis?yil=abc');
    await hazirBekle(model);
    expect(model().yil).toBe(2026);
  });

  it('yıl seçimi adresi ?yil=YYYY yapar', async () => {
    rolSec('ortak');
    const { model, yonlendirici } = modeliCalistir('/hakedis');
    await hazirBekle(model);
    model().yilSec('2025');
    await waitFor(() => expect(yonlendirici.state.location.search).toEqual({ yil: 2025 }));
    await waitFor(() => expect(model().yil).toBe(2025));
  });

  it('nakit ayda kazanç, ödeme ve durum cümlesini verir', async () => {
    rolSec('ortak');
    const { model } = modeliCalistir('/hakedis');
    await hazirBekle(model);
    const kasim = model().satirlar.find((s) => s.ay === '2026-11');
    expect(kasim?.ayAdi).toBe('Kasım 2026');
    expect(kasim?.adres).toBe('/hakedis/2026-11');
    expect(kasim?.durum).toBe('acik');
    expect(kasim?.kazanc.kalip).toBe('{{tutar}} kazandınız.');
    expect(kasim?.kazanc.metin).toBe(`${tutar(kasim?.kazanc.tutar ?? NaN)} kazandınız.`);
    expect(kasim?.odemeCumlesi).toBe('Ödemenizi 31 Aralık 2026 Perşembe günü yapacağız.');
    expect(kasim?.durumCumlesi).toBe('Bu ay sürüyor. Kazancınız ay sonuna kadar değişebilir.');
    const eylul = model().satirlar.find((s) => s.ay === '2026-09');
    expect(eylul?.durum).toBe('odendi');
    expect(eylul?.odemeCumlesi).toBe('Ödemenizi 31 Ekim 2026 Cumartesi günü yaptık.');
  });

  it('kadrolu uzmanda prim cümlesi verir', async () => {
    rolSec('ortak', 'istoc-kadrolu-01');
    const { model } = modeliCalistir('/hakedis');
    await hazirBekle(model);
    expect(model().satirlar[0]?.kazanc.metin).toBe('20.973,64 ₺ prim kazandınız.');
  });

  it('kadrolu uzman prim kazanmadıysa tutarsız cümle verir', async () => {
    rolSec('ortak', 'istoc-kadrolu-03');
    const { model } = modeliCalistir('/hakedis');
    await hazirBekle(model);
    const kasim = model().satirlar[0];
    expect(kasim?.kazanc.metin).toBe('Prim kazanmadınız.');
    expect(kasim?.kazanc.kalip).toBeNull();
  });

  it('mevcut müşteride ücretsiz ay cümlesi verir ve hiç ₺ yazmaz', async () => {
    rolSec('ortak', 'istoc-musteri-03');
    const { model } = modeliCalistir('/hakedis');
    await hazirBekle(model);
    const mayis = model().satirlar.find((s) => s.ay === '2026-05');
    expect(mayis?.kazanc.metin).toBe('6 ay ücretsiz kullanım kazandınız.');
    expect(mayis?.kazanc.kalip).toBeNull();
    expect(mayis?.odemeCumlesi).toBe(
      'Ücretsiz aylarınızı 30 Haziran 2026 Salı günü hesabınıza geçirdik.',
    );
    expect(mayis?.odemeBicimi).toBe('ucretsiz_kullanim');
    expect(mayis?.durumCumlesi).toBe('Ücretsiz aylarınız hesabınıza geçti.');
    expect(model().terim).toBe('Ücretsiz kullanım, ürünü bedava kullandığınız aydır.');
    expect(model().sutunBasliklari.kazanc).toBe('Kazandığınız aylar');
    expect(model().sutunBasliklari.odeme).toBe('Hesaba geçiş günü');
    const m = model();
    const tumMetin = [
      m.terim,
      m.girisCumlesi,
      ...Object.values(m.sutunBasliklari),
      ...m.satirlar.flatMap((s) => [s.durumCumlesi, s.kazanc.metin, s.odemeCumlesi]),
    ].join(' ');
    expect(tumMetin).not.toContain('₺');
    expect(tumMetin).not.toContain('Ödeme');
    expect(tumMetin).not.toContain('Ödendi');
    expect(tumMetin).not.toMatch(/tutar/i);
  });

  it('yönetim ekibinde ortaklara yazılan hakediş cümlesi verir', async () => {
    rolSec('sahip');
    const { model } = modeliCalistir('/hakedis', 'sahip');
    await hazirBekle(model);
    await waitFor(() =>
      expect(model().satirlar[0]?.kazanc.kalip).toBe('Ortaklara {{tutar}} hakediş yazıldı.'),
    );
  });

  it('ön kapanıştaki ayın durum cümlesini verir', async () => {
    sunucu.use(
      http.get('*/api/v1/hakedis/aylar', () =>
        HttpResponse.json({ aylar: [ornekAy({ durum: 'on_kapanis' })] }),
      ),
    );
    const { model } = modeliCalistir('/hakedis');
    await hazirBekle(model);
    expect(model().satirlar[0]?.durum).toBe('on_kapanis');
    expect(model().satirlar[0]?.durumCumlesi).toBe('Ay kapanıyor. Ekibimiz tutarları denetliyor.');
    expect(model().satirlar[0]?.odemeCumlesi).toBe(
      'Ödemenizi 31 Aralık 2026 Perşembe günü yapacağız.',
    );
  });

  it('liste boşsa boş durum verir', async () => {
    sunucu.use(http.get('*/api/v1/hakedis/aylar', () => HttpResponse.json({ aylar: [] })));
    const { model } = modeliCalistir('/hakedis?yil=2026');
    await hazirBekle(model);
    expect(model().durum).toBe('bos');
    expect(model().yil).toBeNull();
    expect(model().yilSecenekleri).toEqual([]);
    expect(model().bosBaslik).toBe('Henüz bir ayınız yok.');
  });

  it('istek hata verirse hata durumu verir', async () => {
    sunucu.use(http.get('*/api/v1/hakedis/aylar', () => HttpResponse.json({}, { status: 500 })));
    const { model } = modeliCalistir('/hakedis');
    await hazirBekle(model);
    expect(model().durum).toBe('hata');
    expect(model().hataBaslik).toBe('Kazanç bilgileriniz gelmedi.');
    expect(model().baslik).toBe('Aylar');
    expect(model().soru).toBe('Hangi ay ne kadar kazandım?');
  });
});
