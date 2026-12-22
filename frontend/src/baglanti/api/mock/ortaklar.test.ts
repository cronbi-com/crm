// @vitest-environment node
/**
 * Kabul cümlesi: Yönetim ekibi bir ortağın ayrıntısını açar. Sunucu bu ayın hakedişini,
 * ortağın müşterilerini ve yalın performans cümlelerini hazır verir. Ekran hesap yapmaz.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { sunucu } from './sunucu';
import { ornekRolSec } from './oturumSecimi';
import { oturumDurumunuSifirla } from './oturumDurumu';
import type { Rol } from './tipler';

const api = istemciOlustur('http://localhost/api/v1');

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

async function ayrinti(kod: string) {
  const { data } = await api.GET('/ortaklar/{kod}', { params: { path: { kod } } });
  if (!data) throw new Error('Yanıt boş geldi');
  return data;
}

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
  vi.unstubAllGlobals();
});
afterAll(() => sunucu.close());

describe('GET /ortaklar/:kod', () => {
  it.each<Rol>(['sahip', 'muhasebe'])('%s ayrıntıyı alır', async (rol) => {
    ornekRolSec(rol);
    const data = await ayrinti('istoc-cozum-01');
    expect(data.ortak.kod).toBe('istoc-cozum-01');
    expect(Array.isArray(data.performans)).toBe(true);
    expect(Array.isArray(data.musteriler)).toBe(true);
    expect(typeof data.bu_ay_hakedis).toBe('number');
  });

  it.each<Rol>(['ortak', 'ag-lideri'])('%s 403 alır', async (rol) => {
    ornekRolSec(rol);
    const hata = await hataAl(
      api.GET('/ortaklar/{kod}', { params: { path: { kod: 'istoc-cozum-01' } } }),
    );
    expect(hata.durum).toBe(403);
  });

  it('başka projenin ortağı için 404 döner', async () => {
    const hata = await hataAl(
      api.GET('/ortaklar/{kod}', { params: { path: { kod: 'segika-cozum-01' } } }),
    );
    expect(hata.durum).toBe(404);
  });

  it('bilinen bir ortağın performans cümlelerini aynen yazar', async () => {
    const data = await ayrinti('istoc-cozum-01');
    expect(data.bu_ay_hakedis).toBe(3310.3);
    expect(data.toplam_hakedis).toBe(72826.67);
    expect(data.performans).toEqual([
      'Zeynep Doğan 8 Mayıs 2024 Çarşamba günü başladı.',
      'Şimdiye kadar toplam 72.826,67 ₺ hakediş kazandı.',
      'Bu ay 3.310,30 ₺ hakediş kazandı.',
      'En iyi ayı Haziran 2025 oldu.',
      'O ay 66.206,07 ₺ kazandı.',
      '2 müşteriyle çalıştı.',
      'Bu müşterilerden 2 tanesi hâlâ aktif.',
      'İlk 12 ayında 30.000 ₺ tahsilat eşiğini geçmedi.',
      'Bu yüzden 2. yıldan sonra pay almaz.',
      'Ortak şu anda pasif.',
    ]);
  });

  it('müşterileri kazanca göre sıralar ve katkıyı kapatıştan yana seçer', async () => {
    const data = await ayrinti('istoc-cozum-01');
    expect(data.musteriler).toEqual([
      {
        kod: 'IST-0248',
        ad: 'Bulut Ayakkabı',
        katki: 'kapatir',
        satis_tarihi: expect.any(String),
        durum: 'aktif',
        toplam_hakedis: 66206.07,
      },
      {
        kod: 'IST-0001',
        ad: 'Arslan Elektrik',
        katki: 'kapatir',
        satis_tarihi: '2026-10-14',
        durum: 'aktif',
        toplam_hakedis: 6620.6,
      },
    ]);
  });

  it('müşteri sırası kazanç azalan, eşitlikte ada göredir', async () => {
    const data = await ayrinti('istoc-cozum-02');
    expect(data.musteriler.length).toBeGreaterThan(2);
    for (const [once, sonra] of data.musteriler.slice(1).map((m, i) => [data.musteriler[i], m])) {
      if (!once || !sonra) throw new Error('Sıra okunamadı');
      expect(once.toplam_hakedis).toBeGreaterThanOrEqual(sonra.toplam_hakedis);
      if (once.toplam_hakedis === sonra.toplam_hakedis) {
        expect(once.ad.localeCompare(sonra.ad, 'tr')).toBeLessThanOrEqual(0);
      }
    }
  });

  it('cümleler kısa kalır ve her biri noktayla biter', async () => {
    for (const kod of ['istoc-cozum-02', 'istoc-kadrolu-01', 'istoc-musteri-03', 'istoc-elci-06']) {
      const data = await ayrinti(kod);
      expect(data.performans.length).toBeGreaterThan(3);
      for (const cumle of data.performans) {
        expect(cumle.split(' ').length).toBeLessThanOrEqual(15);
        expect(cumle.endsWith('.')).toBe(true);
        expect(cumle).not.toMatch(/[;—–]/);
      }
    }
  });

  it('K1 kuralını geçen ortak için olumlu cümle yazar', async () => {
    const data = await ayrinti('istoc-cozum-02');
    expect(data.performans).toContain(
      'İlk 12 ayında en az bir ay 30.000 ₺ tahsilat eşiğini geçti.',
    );
    expect(data.performans).not.toContain('Ortak şu anda pasif.');
  });

  it('kadrolu uzman için kota ve prim cümlesi yazar, K1 cümlesi yazmaz', async () => {
    const data = await ayrinti('istoc-kadrolu-01');
    expect(data.performans).toContain('Kotasını 20 ayda aştı.');
    expect(data.performans).toContain('Şimdiye kadar toplam 641.263,17 ₺ prim kazandı.');
    expect(data.performans.some((c) => c.includes('İlk 12 ayında'))).toBe(false);
  });

  it('mevcut müşteri ortağı için ücretsiz kullanım cümlesi yazar', async () => {
    const data = await ayrinti('istoc-musteri-03');
    expect(data.performans.some((c) => /ay ücretsiz kullanım kazandı\.$/.test(c))).toBe(true);
  });

  it('Segika alan adında Segika ortağını verir', async () => {
    vi.stubGlobal('window', { location: { hostname: 'segika.localhost' } });
    const data = await ayrinti('segika-cozum-01');
    expect(data.ortak.proje).toBe('segika');
    expect(data.performans.length).toBeGreaterThan(3);
    const hata = await hataAl(
      api.GET('/ortaklar/{kod}', { params: { path: { kod: 'istoc-cozum-01' } } }),
    );
    expect(hata.durum).toBe(404);
  });
});
