/**
 * Kabul cümlesi:
 * Ortak hangi faturayı keseceğini numaralı adımlarla görür.
 * Faturaya yazacağı tutarları görür.
 * Kestiği faturayı yükler ve eşleşme durumunu görür.
 * Kadrolu uzman "Priminiz bordroya eklenir." cümlesini görür.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { File as NodeDosyasi } from 'node:buffer';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { yuklenenBelgeleriSifirla } from '@/baglanti/api/mock/odemeler';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { sarmalayici, testOturumu } from './test/cizim';
import { useBelgeler, useBelgeYukleme } from './useBelgeler';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  vi.unstubAllGlobals();
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  yuklenenBelgeleriSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

const BELGE_NO = 'BL-2026-10-0005';

async function hazirBelgeler(rol: 'ortak' | 'sahip' = 'ortak') {
  ornekRolSec(rol);
  const sonuc = renderHook(() => useBelgeler(), { wrapper: sarmalayici(testOturumu(rol)) });
  await waitFor(() => expect(sonuc.result.current.durum).toBe('hazir'));
  return sonuc;
}

describe('useBelgeler', () => {
  it('ortağa sıradaki faturayı, tutarları ve adımları verir', async () => {
    const { result } = await hazirBelgeler('ortak');
    const vm = result.current;
    expect(vm.kip).toBe('ortak');
    expect(vm.cevap.ana).toBe('Ekim 2026 için 87.392,04 ₺ tutarında fatura kesin.');
    expect(vm.cevap.ek).toEqual(['Son gün 30 Kasım 2026 Pazartesi.']);
    expect(vm.siradaki?.no).toBe(BELGE_NO);

    const cumleler = vm.siradaki?.faturaCumleleri ?? [];
    expect(cumleler.map((c) => c.anahtar)).toEqual(['kdvHaric', 'kdv', 'toplam', 'stopaj']);
    expect(cumleler.find((c) => c.anahtar === 'kdvHaric')).toMatchObject({ deger: 72826.7 });
    expect(cumleler.find((c) => c.anahtar === 'kdv')).toMatchObject({
      deger: 14565.34,
      kalip: 'KDV %20 oranıyla {{tutar}} olur.',
    });
    expect(cumleler.find((c) => c.anahtar === 'toplam')).toMatchObject({ deger: 87392.04 });
    expect(cumleler.find((c) => c.anahtar === 'stopaj')).toMatchObject({
      deger: null,
      kalip: 'Bu faturadan stopaj kesilmez.',
    });

    expect(vm.siradaki?.alici.map((a) => a.etiket)).toEqual([
      'Şirketin adı',
      'Vergi dairesi',
      'Vergi numarası',
      'Adres',
    ]);
    expect(vm.siradaki?.alici[0]?.deger).toBe('iStoc Örnek Teknoloji Anonim Şirketi');
    expect(vm.siradaki?.adimlar.length).toBeGreaterThanOrEqual(5);
    expect(vm.siradaki?.adimlar[0]?.metin).toBe('Fatura programınızda yeni bir fatura açın.');
  });

  it('ortağın belge listesini düz sözlerle ve durumla verir', async () => {
    const { result } = await hazirBelgeler('ortak');
    const vm = result.current;
    expect(vm.ortakSutunu).toBe(false);
    const ilk = vm.durumSatirlari[0];
    expect(ilk).toMatchObject({
      kimlik: BELGE_NO,
      ay: 'Ekim 2026',
      belgeTuru: 'Fatura',
      toplam: '87.392,04 ₺',
      sonGun: '30 Kasım 2026 Pazartesi',
      etiket: { durum: 'bekliyor', metin: 'Yüklemeniz bekleniyor' },
      dosya: 'Yüklenmedi',
    });
    const onayli = vm.durumSatirlari.find((s) => s.kimlik !== BELGE_NO);
    expect(onayli?.etiket).toEqual({ durum: 'onayli', metin: 'Ödemeyle eşleşti' });
  });

  it('yönetim ekibine bekleyen belge sayısını verir ve yükleme vermez', async () => {
    const { result } = await hazirBelgeler('sahip');
    const vm = result.current;
    expect(vm.kip).toBe('yonetim');
    expect(vm.siradaki).toBeNull();
    expect(vm.ortakSutunu).toBe(true);
    expect(vm.cevap.ana).toMatch(/^Ortaklardan \d+ belge bekleniyor\.$/);
    expect(vm.durumSatirlari).toHaveLength(12);
    expect(vm.dahaFazlaVar).toBe(true);
    act(() => vm.dahaFazlaGoster());
    expect(result.current.durumSatirlari).toHaveLength(24);
  });

  it('kadrolu uzmana primin bordroya eklendiğini söyler', async () => {
    sunucu.use(
      http.get('*/api/v1/belgeler', () =>
        HttpResponse.json({ belgeler: [], ortak_belge_turu: 'bordro' }),
      ),
    );
    const { result } = await hazirBelgeler('ortak');
    expect(result.current.kip).toBe('bordro');
    expect(result.current.cevap.ana).toBe('Priminiz bordroya eklenir.');
    expect(result.current.cevap.ek).toEqual(['Fatura kesmeniz gerekmez.']);
    expect(result.current.siradaki).toBeNull();
  });

  it('mevcut müşteri ortağa belge gerekmediğini söyler', async () => {
    sunucu.use(
      http.get('*/api/v1/belgeler', () =>
        HttpResponse.json({ belgeler: [], ortak_belge_turu: 'yok' }),
      ),
    );
    const { result } = await hazirBelgeler('ortak');
    expect(result.current.kip).toBe('ucretsiz');
    expect(result.current.cevap.ana).toBe('Belge kesmeniz gerekmez.');
    expect(result.current.siradaki).toBeNull();
  });

  it('sunucu hata verirse hata durumuna geçer', async () => {
    sunucu.use(
      http.get('*/api/v1/belgeler', () =>
        HttpResponse.json(
          { kod: 'sunucu-hatasi', mesaj: 'Sunucuda bir sorun oldu.' },
          { status: 500 },
        ),
      ),
    );
    ornekRolSec('ortak');
    const { result } = renderHook(() => useBelgeler(), { wrapper: sarmalayici() });
    await waitFor(() => expect(result.current.durum).toBe('hata'));
  });
});

describe('useBelgeYukleme', () => {
  function yuklemeyiCiz() {
    ornekRolSec('ortak');
    return renderHook(() => ({ yukleme: useBelgeYukleme(BELGE_NO), liste: useBelgeler() }), {
      wrapper: sarmalayici(),
    });
  }

  it('dosya seçilmeden yüklenmez', () => {
    const { result } = yuklemeyiCiz();
    act(() => result.current.yukleme.yukle());
    expect(result.current.yukleme.hata).toBe('Yüklemek için bir dosya seçin.');
  });

  it('PDF dışı bir metin dosyasını göndermeden reddeder', () => {
    const { result } = yuklemeyiCiz();
    act(() =>
      result.current.yukleme.dosyaSec(new File(['merhaba'], 'not.txt', { type: 'text/plain' })),
    );
    expect(result.current.yukleme.dosyaAdi).toBe('not.txt');
    expect(result.current.yukleme.hata).toBe('Dosya PDF, XML, JPG ya da PNG olmalı.');
  });

  it('5 MB üstündeki dosyayı göndermeden reddeder', () => {
    const { result } = yuklemeyiCiz();
    const buyuk = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'buyuk.pdf', {
      type: 'application/pdf',
    });
    act(() => result.current.yukleme.dosyaSec(buyuk));
    expect(result.current.yukleme.hata).toBe('Dosya en çok 5 MB olmalı.');
    act(() => result.current.yukleme.yukle());
    expect(result.current.yukleme.yukleniyor).toBe(false);
  });

  it('faturayı yükler ve durum listesi kontrol ediliyor olur', async () => {
    // jsdom kendi FormData ve File sınıflarını kurar. Node fetch bu sınıfları çok parçalı
    // gövdeye çeviremez. Bu testte Node'un kendi sınıfları kullanılır. Tarayıcıda sorun yoktur.
    const yerelFormData = (await new Response(new URLSearchParams('a=b')).formData()).constructor;
    vi.stubGlobal('FormData', yerelFormData);
    vi.stubGlobal('File', NodeDosyasi);
    const { result } = yuklemeyiCiz();
    await waitFor(() => expect(result.current.liste.durum).toBe('hazir'));
    act(() =>
      result.current.yukleme.dosyaSec(
        new File(['%PDF-1.4'], 'ekim-faturasi.pdf', { type: 'application/pdf' }),
      ),
    );
    expect(result.current.yukleme.hata).toBeNull();
    act(() => result.current.yukleme.yukle());
    await waitFor(() => expect(result.current.yukleme.basarili).toBe(true));
    await waitFor(() =>
      expect(result.current.liste.durumSatirlari.find((s) => s.kimlik === BELGE_NO)).toMatchObject({
        etiket: { durum: 'acik', metin: 'Kontrol ediliyor' },
        dosya: 'ekim-faturasi.pdf',
      }),
    );
    expect(result.current.liste.siradaki).toBeNull();
  });

  it('sunucunun Türkçe hata mesajını gösterir', async () => {
    sunucu.use(
      http.post('*/api/v1/belgeler', () =>
        HttpResponse.json(
          { kod: 'dosya-turu', mesaj: 'Dosya PDF, XML, JPG ya da PNG olmalı.' },
          { status: 400 },
        ),
      ),
    );
    const { result } = yuklemeyiCiz();
    act(() =>
      result.current.yukleme.dosyaSec(new File(['%PDF'], 'a.pdf', { type: 'application/pdf' })),
    );
    act(() => result.current.yukleme.yukle());
    await waitFor(() =>
      expect(result.current.yukleme.hata).toBe('Dosya PDF, XML, JPG ya da PNG olmalı.'),
    );
    expect(result.current.yukleme.basarili).toBe(false);
  });
});
