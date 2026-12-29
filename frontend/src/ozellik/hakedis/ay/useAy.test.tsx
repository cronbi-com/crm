/**
 * Kabul cümlesi:
 * Ortak bir ayı açınca ayın özetini, müşteri ve döneme göre gruplanmış satırlarını
 * ve ayrı bir bölümde düzeltme ile geri alma satırlarını görür.
 * Her satır "Bu tutar neden bu kadar?" ekranına gider. Yönetim ekibi bu bağlantıda
 * ortağın kodunu da taşır. Bordrolu ortak maaş ve prim bilgisini görür.
 * Ücretsiz kullanım ortağı o ayın ödüllerini görür.
 */
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Sema } from '@/baglanti/api';
import { ORNEK_ORTAK_ANAHTARI } from '@/baglanti/api/mock/hakedis';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import type { Rol } from '@/baglanti/oturum';
import { rolSarmalayicisi } from './test/ortam';
import { ayParametresi, geriAdresi, ortakParametresi, useAy, type AyModeli } from './useAy';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  window.localStorage.clear();
});
afterAll(() => sunucu.close());

function rolOl(rol: Rol, ortakKodu?: string) {
  const sarmalayici = rolSarmalayicisi(rol);
  if (ortakKodu) window.localStorage.setItem(ORNEK_ORTAK_ANAHTARI, ortakKodu);
  return sarmalayici;
}

async function hazirModel(
  ay: string,
  ortak: string | null,
  rol: Rol,
  ortakKodu?: string,
): Promise<Extract<AyModeli, { durum: 'hazir' }>> {
  const { result } = renderHook(() => useAy(ay, ortak), { wrapper: rolOl(rol, ortakKodu) });
  await waitFor(() => expect(result.current.durum).toBe('hazir'), { timeout: 4000 });
  const model = result.current;
  if (model.durum !== 'hazir') throw new Error('Model hazır değil.');
  return model;
}

/** Testte kullanılan küçük satır kurucusu. Tutarlar sabit verilir. */
function satir(
  no: number,
  musteri: string,
  donem: Sema<'Donem'>,
  ek: Partial<Sema<'HakedisSatiri'>> = {},
): Sema<'HakedisSatiri'> {
  return {
    id: `HS-${no}`,
    no,
    satir_turu: 'hakedis',
    ilgili_satir: null,
    ortak_kodu: 'istoc-cozum-05',
    ortak_adi: 'Deneme Ortak',
    proje: 'istoc',
    ay: '2026-11',
    tarih: `2026-11-${String(no).padStart(2, '0')}`,
    musteri_kodu: `IST-${musteri}`,
    musteri_adi: musteri,
    odeme_kimligi: `OD-${no}`,
    katki: 'kapatir',
    donem,
    kota_seviyesi: null,
    kisi_aylik_ciro: 1000,
    odeme_tutari: 1000,
    oran: 0.1,
    hakedis: 100,
    kural_surumu: 1,
    iz: [],
    odeme_plani: null,
    ...ek,
  };
}

function ayOzeti(ek: Partial<Sema<'Ay'>> = {}): Sema<'Ay'> {
  return {
    ay: '2026-11',
    toplam_hakedis: 300,
    satir_sayisi: 4,
    odeme_tarihi: '2026-12-31',
    durum: 'on_kapanis',
    odeme_bicimi: 'nakit',
    tahsilat: 5000,
    kota_seviyesi: 0,
    oran: 0.1,
    maas: null,
    ucretsiz_ay: null,
    ...ek,
  };
}

describe('adres parametreleri', () => {
  it('geçerli ayı kabul eder, eksik ya da bozuk ayı reddeder', () => {
    expect(ayParametresi('2026-11')).toBe('2026-11');
    expect(ayParametresi(undefined)).toBeNull();
    expect(ayParametresi('2026-13')).toBeNull();
    expect(ayParametresi(42)).toBeNull();
  });

  it('ortak kodu yalnız dolu metinse kullanılır', () => {
    expect(ortakParametresi('istoc-cozum-05')).toBe('istoc-cozum-05');
    expect(ortakParametresi('')).toBeNull();
    expect(ortakParametresi(undefined)).toBeNull();
  });
});

describe('useAy', () => {
  it('ortak için normal satırları müşteri ve döneme göre ilk görülme sırasıyla gruplar', async () => {
    const model = await hazirModel('2026-11', null, 'ortak');
    expect(model.personel).toBe(false);
    expect(model.ozet.odeme_bicimi).toBe('nakit');
    const normalSayisi = model.gruplar.reduce((t, g) => t + g.satirlar.length, 0);
    expect(normalSayisi).toBe(14);
    expect(model.gruplar[0]?.musteriAdi).toBe('Doğan Gıda');
    expect(model.gruplar[0]?.donem).toBe('ilk_12_ay');
    const aksoy = model.gruplar.find((g) => g.musteriAdi === 'Aksoy Ambalaj');
    expect(aksoy?.satirlar.map((s) => s.no)).toEqual([2, 5]);
    expect(model.gruplar[1]).toBe(aksoy);
    const anahtarlar = model.gruplar.map((g) => g.anahtar);
    expect(new Set(anahtarlar).size).toBe(anahtarlar.length);
  });

  it('geri alma satırını gruplara karıştırmaz, ayrı bölüme koyar', async () => {
    const model = await hazirModel('2026-11', null, 'ortak');
    const gruptakiTurler = model.gruplar.flatMap((g) => g.satirlar.map((s) => s.satirTuru));
    expect(gruptakiTurler.every((t) => t === 'hakedis')).toBe(true);
    expect(model.duzeltmeler).toHaveLength(1);
    expect(model.duzeltmeler[0]).toMatchObject({ no: 15, satirTuru: 'geri_alma', ilgiliNo: 14 });
    expect(model.duzeltmeler[0]?.hakedis).toBeLessThan(0);
    expect(model.duzeltmeler[0]?.adres).toEqual({ yol: '/hakedis/2026-11/satir/15' });
    expect(model.duzeltmeler[0]?.ilgiliAdres).toEqual({ yol: '/hakedis/2026-11/satir/14' });
    expect(model.gruplar[0]?.satirlar[0]?.ilgiliAdres).toBeNull();
  });

  it('ortağın bağlantısı ortak kodu taşımaz', async () => {
    const model = await hazirModel('2026-11', null, 'ortak');
    expect(model.gruplar[0]?.satirlar[0]?.adres).toEqual({ yol: '/hakedis/2026-11/satir/1' });
  });

  it('ulaşılan seviyeyi 1 fazlasıyla verir, çünkü 0 ilk seviyedir', async () => {
    const model = await hazirModel('2026-11', null, 'ortak');
    expect(model.seviye).toEqual({ tahsilat: 308961.66, seviye: 4, oran: 0.3 });
  });

  it('düzeltme satırını sunucu yanıtından ayrı bölüme alır ve sırayı korur', async () => {
    sunucu.use(
      http.get('*/api/v1/hakedis', () =>
        HttpResponse.json({
          ay: ayOzeti(),
          ortak: { kod: 'istoc-cozum-05', ad: 'Deneme Ortak' },
          satirlar: [
            satir(1, 'Beta', 'ilk_12_ay'),
            satir(2, 'Alfa', '2_yil'),
            satir(3, 'Beta', 'ilk_12_ay', {
              satir_turu: 'duzeltme',
              ilgili_satir: { id: 'HS-1', ay: '2026-11', no: 1 },
              hakedis: -20,
            }),
            satir(4, 'Beta', '2_yil'),
          ],
        } satisfies Sema<'HakedisAyi'>),
      ),
    );
    const model = await hazirModel('2026-11', null, 'ortak');
    expect(model.gruplar.map((g) => [g.musteriAdi, g.donem])).toEqual([
      ['Beta', 'ilk_12_ay'],
      ['Alfa', '2_yil'],
      ['Beta', '2_yil'],
    ]);
    expect(model.duzeltmeler.map((s) => [s.no, s.satirTuru, s.ilgiliNo])).toEqual([
      [3, 'duzeltme', 1],
    ]);
    expect(model.seviye).toEqual({ tahsilat: 5000, seviye: 1, oran: 0.1 });
    expect(model.ozet.durum).toBe('on_kapanis');
  });

  it('yönetim ekibi süzgeçsiz bakınca satırlar önce ortağa, sonra müşteriye göre gruplanır', async () => {
    const model = await hazirModel('2026-11', null, 'sahip');
    expect(model.personel).toBe(true);
    expect(model.seviye).toBeNull();
    expect(model.ortakAdi).toBeNull();
    expect(model.gruplar).toEqual([]);
    const ortaklar = model.ortaklar ?? [];
    expect(ortaklar.length).toBeGreaterThan(1);
    const kodlar = ortaklar.map((o) => o.kod);
    expect(new Set(kodlar).size).toBe(kodlar.length);
    const cozum05 = ortaklar.find((o) => o.kod === 'istoc-cozum-05');
    expect(cozum05?.adres).toEqual({ yol: '/hakedis/2026-11', arama: { ortak: 'istoc-cozum-05' } });
    expect(cozum05?.gruplar.flatMap((g) => g.satirlar)).toHaveLength(14);
    const ilk = ortaklar[0]?.gruplar[0]?.satirlar[0];
    expect(ilk?.adres.arama?.ortak).toBe(ortaklar[0]?.kod);
    expect(model.duzeltmeler[0]?.ilgiliAdres).toEqual({
      yol: '/hakedis/2026-11/satir/14',
      arama: { ortak: 'istoc-cozum-05' },
    });
  });

  it('ortak adı sunucunun uyguladığı süzgeçten gelir, satırdan alınmaz', async () => {
    sunucu.use(
      http.get('*/api/v1/hakedis', () =>
        HttpResponse.json({
          ay: ayOzeti(),
          ortak: { kod: 'istoc-cozum-05', ad: 'Süzgeç Adı' },
          satirlar: [satir(1, 'Beta', 'ilk_12_ay', { ortak_adi: 'Satır Adı' })],
        } satisfies Sema<'HakedisAyi'>),
      ),
    );
    const model = await hazirModel('2026-11', 'istoc-cozum-05', 'sahip');
    expect(model.ortakAdi).toBe('Süzgeç Adı');
    expect(model.ortaklar).toBeNull();
    expect(model.gruplar).toHaveLength(1);
  });

  it('seçilen ortak bulunmazsa ortak yok durumuna geçer', async () => {
    const { result } = renderHook(() => useAy('2026-11', 'yok-boyle-ortak'), {
      wrapper: rolOl('sahip'),
    });
    await waitFor(() => expect(result.current.durum).toBe('ortakYok'), { timeout: 4000 });
  });

  it('geri bağlantısı ayın yılını taşır', () => {
    expect(geriAdresi('2026-11')).toEqual({ yol: '/hakedis', arama: { yil: 2026 } });
    expect(geriAdresi(null)).toEqual({ yol: '/hakedis' });
  });

  it('yönetim ekibi tek ortağı seçince yalnız o ortağın satırları gelir', async () => {
    const model = await hazirModel('2026-11', 'istoc-cozum-05', 'sahip');
    expect(model.ortakAdi).toBeTruthy();
    expect(model.ortaklar).toBeNull();
    expect(model.ozet.satir_sayisi).toBe(15);
    expect(model.duzeltmeler[0]?.adres).toEqual({
      yol: '/hakedis/2026-11/satir/15',
      arama: { ortak: 'istoc-cozum-05' },
    });
  });

  it('bordrolu ortak satır yerine maaş ve prim bilgisini alır', async () => {
    const { result } = renderHook(() => useAy('2026-11', null), {
      wrapper: rolOl('ortak', 'istoc-kadrolu-01'),
    });
    await waitFor(() =>
      expect(result.current.durum === 'hazir' && result.current.bordro?.durum).toBe('hazir'),
    );
    const hazir = result.current;
    if (hazir.durum !== 'hazir' || hazir.bordro?.durum !== 'hazir') throw new Error('hazır değil');
    expect(hazir.ozet.odeme_bicimi).toBe('bordro');
    expect(hazir.gruplar).toEqual([]);
    expect(hazir.bos).toBe(false);
    expect(hazir.oduller).toBeNull();
    expect(hazir.bordro.veri).toMatchObject({ maas: 50000, kota_tamam: true, prim: 20973.64 });
  });

  it('ücretsiz kullanım ortağı yalnız o ayın ödüllerini alır', async () => {
    const { result } = renderHook(() => useAy('2026-05', null), {
      wrapper: rolOl('ortak', 'istoc-musteri-03'),
    });
    await waitFor(() =>
      expect(result.current.durum === 'hazir' && result.current.oduller?.durum).toBe('hazir'),
    );
    const hazir = result.current;
    if (hazir.durum !== 'hazir' || hazir.oduller?.durum !== 'hazir') throw new Error('hazır değil');
    expect(hazir.ozet.odeme_bicimi).toBe('ucretsiz_kullanim');
    expect(hazir.oduller.veri.map((o) => o.musteri_adi)).toEqual([
      'Arslan Oto Yedek',
      'Yılmaz Oto Yedek',
      'Ünal Hırdavat',
    ]);
    expect(hazir.bos).toBe(false);
  });

  it('satırı olmayan nakit ay boş sayılır', async () => {
    sunucu.use(
      http.get('*/api/v1/hakedis', () =>
        HttpResponse.json({
          ay: ayOzeti({ satir_sayisi: 0, toplam_hakedis: 0, kota_seviyesi: null }),
          ortak: { kod: 'istoc-cozum-05', ad: 'Deneme Ortak' },
          satirlar: [],
        } satisfies Sema<'HakedisAyi'>),
      ),
    );
    const model = await hazirModel('2026-11', null, 'ortak');
    expect(model.bos).toBe(true);
    expect(model.gruplar).toEqual([]);
    expect(model.duzeltmeler).toEqual([]);
    expect(model.seviye).toBeNull();
  });

  it('sunucu hata verirse hata durumuna geçer ve yeniden denemeyi sunar', async () => {
    sunucu.use(
      http.get('*/api/v1/hakedis', () =>
        HttpResponse.json({ kod: 'sunucu-hatasi', mesaj: 'Sorun oldu.' }, { status: 500 }),
      ),
    );
    const { result } = renderHook(() => useAy('2026-11', null), { wrapper: rolOl('ortak') });
    expect(result.current.durum).toBe('yukleniyor');
    await waitFor(() => expect(result.current.durum).toBe('hata'));
    const model = result.current;
    expect(model.durum === 'hata' && typeof model.tekrarDene).toBe('function');
  });
});
