// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { istemciOlustur } from '../istemci';
import { sunucu } from './sunucu';
import { ornekRolSec } from './oturumSecimi';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ORNEK_ORTAK_ANAHTARI } from './hakedis';

const api = istemciOlustur('http://localhost/api/v1');

/** Node ortamında `localStorage` yoktur. Ortak seçimi için küçük bir depo kurulur. */
const depo = new Map<string, string>();
const sahteDepo = {
  getItem: (a: string) => depo.get(a) ?? null,
  setItem: (a: string, d: string) => void depo.set(a, d),
  removeItem: (a: string) => void depo.delete(a),
  clear: () => depo.clear(),
  key: () => null,
  length: 0,
};

beforeAll(() => {
  Object.defineProperty(globalThis, 'window', {
    value: { localStorage: sahteDepo, location: { hostname: 'localhost' } },
    configurable: true,
  });
  sunucu.listen({ onUnhandledFrame: 'error' });
});
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  depo.clear();
  ornekRolSec('sahip');
});
afterAll(() => {
  sunucu.close();
  Reflect.deleteProperty(globalThis, 'window');
});

function ortakOl(kod?: string) {
  ornekRolSec('ortak');
  if (kod) depo.set(ORNEK_ORTAK_ANAHTARI, kod);
}

describe('hakediş örnek API', () => {
  it('ay listesi dört durumdan birini ve ödeme biçimini verir', async () => {
    ortakOl();
    const { data } = await api.GET('/hakedis/aylar');
    const aylar = data?.aylar ?? [];
    expect(aylar[0]?.ay).toBe('2026-11');
    expect(aylar[0]?.durum).toBe('acik');
    // Ekim 2026 durumu ay kapanışından gelir (mock/yonetim.ts). Kapanış açık başlar.
    expect(aylar.find((a) => a.ay === '2026-10')?.durum).toBe('acik');
    expect(aylar.find((a) => a.ay === '2026-09')?.durum).toBe('odendi');
    expect(aylar.every((a) => a.odeme_bicimi === 'nakit')).toBe(true);
  });

  it('satırlar ayın içinde 1den başlayan numara taşır', async () => {
    ortakOl();
    const { data } = await api.GET('/hakedis', { params: { query: { ay: '2026-10' } } });
    const satirlar = data?.satirlar ?? [];
    expect(satirlar.map((s) => s.no)).toEqual(satirlar.map((_, i) => i + 1));
    expect(satirlar.every((s) => s.satir_turu === 'hakedis' && s.ilgili_satir === null)).toBe(true);
  });

  it('geri alma ayrı bir ters kayıttır ve eski satırı gösterir', async () => {
    ortakOl();
    const { data } = await api.GET('/hakedis', { params: { query: { ay: '2026-11' } } });
    const satirlar = data?.satirlar ?? [];
    const geri = satirlar.find((s) => s.satir_turu === 'geri_alma');
    expect(geri).toBeDefined();
    const eski = satirlar.find((s) => s.id === geri?.ilgili_satir?.id);
    expect(eski?.no).toBe(geri?.ilgili_satir?.no);
    expect(geri?.hakedis).toBe(-(eski?.hakedis ?? 0));
    expect(data?.ay.satir_sayisi).toBe(satirlar.length);
  });

  it('geri alma satırının açıklaması iz adımlarıyla gelir', async () => {
    ortakOl();
    const { data: ay } = await api.GET('/hakedis', { params: { query: { ay: '2026-11' } } });
    const geri = ay?.satirlar.find((s) => s.satir_turu === 'geri_alma');
    const { data } = await api.GET('/hakedis/{id}/aciklama', {
      params: { path: { id: geri?.id ?? '' } },
    });
    expect(data?.satir.no).toBe(geri?.no);
    expect(data?.iz.map((a) => a.blok)).toEqual(['olay', 'geri-alma', 'sonuc']);
  });

  it('kadrolu uzmanın ayları prim ve maaş taşır', async () => {
    ortakOl('istoc-kadrolu-01');
    const { data } = await api.GET('/hakedis/aylar');
    const kasim = data?.aylar.find((a) => a.ay === '2026-11');
    expect(kasim).toMatchObject({ odeme_bicimi: 'bordro', maas: 50000, toplam_hakedis: 20973.64 });
  });

  it('mevcut müşterinin ayları nakit değil ücretsiz ay taşır', async () => {
    ortakOl('istoc-musteri-03');
    const { data } = await api.GET('/hakedis/aylar');
    expect(data?.aylar.length).toBeGreaterThan(0);
    expect(
      data?.aylar.every((a) => a.odeme_bicimi === 'ucretsiz_kullanim' && a.toplam_hakedis === 0),
    ).toBe(true);
    expect(data?.aylar.find((a) => a.ay === '2026-05')?.ucretsiz_ay).toBe(6);
  });

  it('başka projenin ortağı seçilemez', async () => {
    ortakOl('segika-kadrolu-01');
    const { data } = await api.GET('/hakedis/aylar');
    expect(data?.aylar.every((a) => a.odeme_bicimi === 'nakit')).toBe(true);
  });

  it('Sahip bir ortağın satırlarını ortak süzgeciyle alır', async () => {
    const { data } = await api.GET('/hakedis', {
      params: { query: { ay: '2026-11', ortak: 'istoc-cozum-05' } },
    });
    expect(new Set(data?.satirlar.map((s) => s.ortak_kodu))).toEqual(new Set(['istoc-cozum-05']));
    expect(data?.satirlar.map((s) => s.no)).toEqual(data?.satirlar.map((_, i) => i + 1));
  });
});

describe('hakediş örnek API: süzgeç ve gizlilik', () => {
  it('uygulanan ortak süzgecini geri bildirir', async () => {
    const { data: hepsi } = await api.GET('/hakedis', { params: { query: { ay: '2026-11' } } });
    expect(hepsi?.ortak).toBeNull();
    const { data: tek } = await api.GET('/hakedis', {
      params: { query: { ay: '2026-11', ortak: 'istoc-cozum-05' } },
    });
    expect(tek?.ortak?.kod).toBe('istoc-cozum-05');
    const { data: yanlis } = await api.GET('/hakedis', {
      params: { query: { ay: '2026-11', ortak: 'yok-boyle-biri' } },
    });
    expect(yanlis?.ortak).toBeNull();
  });

  it('ortak kendi satırlarında kendi bilgisini alır', async () => {
    ortakOl();
    const { data } = await api.GET('/hakedis', { params: { query: { ay: '2026-11' } } });
    expect(data?.ortak?.kod).toBe('istoc-cozum-05');
  });

  it('mevcut müşteri ödülün nakit karşılığını almaz', async () => {
    ortakOl('istoc-musteri-03');
    const { data } = await api.GET('/hakedis/oduller');
    expect(data?.oduller.length).toBeGreaterThan(0);
    expect(data?.oduller.every((o) => o.deger === null)).toBe(true);
    const { data: ozet } = await api.GET('/ozet');
    if (ozet?.tur !== 'ortak') throw new Error('ortak özeti bekleniyordu');
    expect(ozet.ucretsiz_kullanim?.son_oduller.every((o) => o.deger === null)).toBe(true);
  });

  it('Sahip ödülün nakit karşılığını görür', async () => {
    const { data } = await api.GET('/hakedis/oduller');
    expect(data?.oduller.some((o) => typeof o.deger === 'number')).toBe(true);
  });
});

describe('özet örnek API', () => {
  it('nakit ortak son hareketleri numarayla alır', async () => {
    ortakOl();
    const { data } = await api.GET('/ozet');
    if (data?.tur !== 'ortak') throw new Error('ortak özeti bekleniyordu');
    expect(data.odeme_bicimi).toBe('nakit');
    expect(data.son_hareketler[0]?.satir_turu).toBe('geri_alma');
    expect(data.son_hareketler.every((h) => h.no >= 1 && h.ay.length === 7)).toBe(true);
    expect(data.bordro).toBeNull();
    expect(data.ucretsiz_kullanim).toBeNull();
  });

  it('kadrolu uzman maaş, kota ve prim alır', async () => {
    ortakOl('istoc-kadrolu-03');
    const { data } = await api.GET('/ozet');
    if (data?.tur !== 'ortak') throw new Error('ortak özeti bekleniyordu');
    expect(data.odeme_bicimi).toBe('bordro');
    expect(data.bordro).toMatchObject({ kota_tamam: false, prim: 0 });
    expect(data.bordro?.kotaya_kalan).toBeGreaterThan(0);
    expect(data.bordro?.son_aylar.length).toBe(3);
  });

  it('mevcut müşteri ücretsiz ay alır, nakit almaz', async () => {
    ortakOl('istoc-musteri-03');
    const { data } = await api.GET('/ozet');
    if (data?.tur !== 'ortak') throw new Error('ortak özeti bekleniyordu');
    expect(data.odeme_bicimi).toBe('ucretsiz_kullanim');
    expect(data.bu_ay_hakedis).toBe(0);
    expect(data.son_hareketler).toEqual([]);
    expect(data.ucretsiz_kullanim?.toplam_ucretsiz_ay).toBeGreaterThan(0);
    expect(data.ucretsiz_kullanim?.son_oduller.length).toBeLessThanOrEqual(3);
  });
});
