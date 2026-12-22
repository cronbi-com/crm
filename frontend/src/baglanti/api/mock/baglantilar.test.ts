// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { istemciOlustur } from '../istemci';
import { sunucu } from './sunucu';
import { ornekRolSec } from './oturumSecimi';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { sureEkle, takipSuresi } from './baglantilar';

const api = istemciOlustur('http://localhost/api/v1');

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('bağlantılar örnek API', () => {
  it('ortak yalnız kendi bağlantısını ve türünün takip süresini alır', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/baglantilar');
    expect(data?.baglantilar.map((b) => b.ortak_kodu)).toEqual(['istoc-cozum-05']);
    expect(data?.baglantilar[0]?.takip_suresi).toEqual({ deger: 6, birim: 'ay' });
  });

  it('sahip projenin bütün bağlantılarını alır', async () => {
    const { data } = await api.GET('/baglantilar');
    expect(data?.baglantilar.length).toBeGreaterThan(10);
    expect(data?.baglantilar.every((b) => b.ortak_kodu.startsWith('istoc-'))).toBe(true);
  });

  it('takip süresini yürürlükteki kural setinden okur', () => {
    expect(takipSuresi('istoc', 'marka-elcisi')).toEqual({ deger: 6, birim: 'ay' });
    expect(takipSuresi('istoc', 'olmayan-tur')).toEqual({ deger: 6, birim: 'ay' });
  });

  it('süreyi ay sonunu taşırmadan ekler', () => {
    expect(sureEkle('2026-08-31', { deger: 6, birim: 'ay' })).toBe('2027-02-28');
    expect(sureEkle('2026-01-10', { deger: 120, birim: 'gun' })).toBe('2026-05-10');
  });
});
