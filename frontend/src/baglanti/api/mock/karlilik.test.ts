// @vitest-environment node
/**
 * Kabul cümlesi: Sahip karlılık ekranında her ortağın ve her ayın ciro, maliyet ve
 * şirkete kalan tutarını görür. Ortak satırları tür satırlarıyla aynı toplamı verir.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { sunucu } from './sunucu';
import { ornekRolSec } from './oturumSecimi';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { aylikOzetler, karlilik } from './veri';
import { BU_AY } from './yardimci';
import type { Proje, Rol } from './tipler';

const api = istemciOlustur('http://localhost/api/v1');

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

async function karlilikAl() {
  const { data } = await api.GET('/karlilik');
  if (!data) throw new Error('Yanıt boş geldi');
  return data;
}

function projeSec(proje: Proje): void {
  if (proje === 'segika') {
    vi.stubGlobal('window', { location: { hostname: 'segika.localhost' } });
  }
}

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
  vi.unstubAllGlobals();
});
afterAll(() => sunucu.close());

describe('GET /karlilik', () => {
  it.each<Rol>(['sahip', 'muhasebe'])('%s karlılığı alır', async (rol) => {
    ornekRolSec(rol);
    const data = await karlilikAl();
    expect(data.proje).toBe('istoc');
    expect(data.proje_adi).toBe('iStoc');
    expect(data.ortaklar.length).toBeGreaterThan(0);
    expect(data.aylar.length).toBeGreaterThan(0);
    expect(data.satirlar.length).toBe(4);
    expect(data.toplam.tur).toBe('toplam');
  });

  it.each<Rol>(['ortak', 'ag-lideri'])('%s 403 alır', async (rol) => {
    ornekRolSec(rol);
    const hata = await hataAl(api.GET('/karlilik'));
    expect(hata.durum).toBe(403);
  });

  it('ortak satırlarının biçimi doğrudur ve şirkete kalan azalan sıradadır', async () => {
    const data = await karlilikAl();
    for (const o of data.ortaklar) {
      expect(o.ortak_kodu.startsWith('istoc-')).toBe(true);
      expect(o.sirkete_kalan).toBeCloseTo(o.ciro - o.ortak_maliyeti, 2);
      expect(Number.isInteger(o.musteri_sayisi)).toBe(true);
      expect(typeof o.ad).toBe('string');
      expect(typeof o.tur_adi).toBe('string');
    }
    const kalanlar = data.ortaklar.map((o) => o.sirkete_kalan);
    expect(kalanlar).toEqual([...kalanlar].sort((a, b) => b - a));
  });

  it('aylar eski aydan bu aya kadar sıralıdır', async () => {
    const data = await karlilikAl();
    const aylar = data.aylar.map((a) => a.ay);
    expect(aylar[0]).toBe(data.donem_baslangic);
    expect(aylar.at(-1)).toBe(BU_AY);
    expect(aylar).toEqual([...new Set(aylar)].sort());
    for (const a of data.aylar) {
      expect(a.sirkete_kalan).toBeCloseTo(a.ciro - a.ortak_maliyeti, 2);
    }
  });

  describe.each<Proje>(['istoc', 'segika'])('%s mutabakatı', (proje) => {
    it('ortaklar türe göre toplanınca karlılık satırlarını verir', async () => {
      projeSec(proje);
      const data = await karlilikAl();
      expect(data.proje).toBe(proje);
      expect(data.proje_adi).toBe(proje === 'istoc' ? 'iStoc' : 'Segika');
      const satirlar = karlilik.filter((k) => k.proje === proje);
      expect(satirlar.length).toBe(4);
      for (const s of satirlar) {
        const turunkiler = data.ortaklar.filter((o) => o.tur === s.tur);
        const ciro = turunkiler.reduce((t, o) => t + o.ciro, 0);
        const maliyet = turunkiler.reduce((t, o) => t + o.ortak_maliyeti, 0);
        const sayi = turunkiler.reduce((t, o) => t + o.musteri_sayisi, 0);
        expect(Math.abs(ciro - s.ciro)).toBeLessThanOrEqual(0.01);
        expect(Math.abs(maliyet - s.ortak_maliyeti)).toBeLessThanOrEqual(0.01);
        expect(sayi).toBe(s.musteri_sayisi);
      }
    });

    it('ayların cirosu projenin toplam cirosunu verir', async () => {
      projeSec(proje);
      const data = await karlilikAl();
      const toplam = aylikOzetler.proje_toplamlari.find((p) => p.proje === proje);
      const ciro = data.aylar.reduce((t, a) => t + a.ciro, 0);
      expect(Math.abs(ciro - Number(toplam?.ciro))).toBeLessThanOrEqual(1);
    });

    it('ayların maliyeti ortakların maliyetini verir', async () => {
      projeSec(proje);
      const data = await karlilikAl();
      const aylik = data.aylar.reduce((t, a) => t + a.ortak_maliyeti, 0);
      const ortaklik = data.ortaklar.reduce((t, o) => t + o.ortak_maliyeti, 0);
      expect(Math.abs(aylik - ortaklik)).toBeLessThanOrEqual(1);
    });
  });
});
