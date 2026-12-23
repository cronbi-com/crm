// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { ornekRolSec } from './oturumSecimi';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { sunucu } from './sunucu';

/**
 * Kabul cümlesi:
 * "Ödemelerim" ekranı bir AI eylemini yalnız sunucuda karşılığı varsa açar.
 * Bu test ekranın açtığı ve kapattığı eylemlerin sunucudaki karşılığını sınar.
 * Ödeme satırı açıklanır ve raporlanır. Yıl özeti ve ay özeti yalnız raporlanır.
 */
const api = istemciOlustur('http://localhost/api/v1');

type Uc = '/aciklama/{nesne}/{kimlik}' | '/rapor/{nesne}/{kimlik}';

async function durumAl(uc: Uc, nesne: string, kimlik: string): Promise<number> {
  try {
    await api.GET(uc, { params: { path: { nesne, kimlik } } });
    return 200;
  } catch (hata) {
    if (hata instanceof ApiHatasi) return hata.durum;
    throw hata;
  }
}

async function ilkOdeme(durum: 'bekleyen' | 'yapilan'): Promise<string> {
  const { data } = await api.GET('/odemeler', { params: { query: { durum, sayfa: 1 } } });
  const no = data?.odeme_talepleri[0]?.no;
  if (!no) throw new Error('Ödeme bekleniyordu');
  return no;
}

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('ödemeler ekranının AI eylemlerinin sunucudaki karşılığı', () => {
  for (const rol of ['ortak', 'ag-lideri', 'sahip', 'muhasebe', 'operasyon'] as const) {
    it(`${rol}: ödeme satırının açıklaması ve raporu vardır`, async () => {
      ornekRolSec(rol);
      for (const liste of ['bekleyen', 'yapilan'] as const) {
        const no = await ilkOdeme(liste);
        expect(await durumAl('/aciklama/{nesne}/{kimlik}', 'odeme', no)).toBe(200);
        expect(await durumAl('/rapor/{nesne}/{kimlik}', 'odeme', no)).toBe(200);
      }
    });

    it(`${rol}: yıl özetinin raporu vardır, açıklaması yoktur`, async () => {
      ornekRolSec(rol);
      const { data } = await api.GET('/odemeler', { params: { query: { durum: 'yapilan' } } });
      const yil = String(data?.ozet?.yil);
      expect(await durumAl('/rapor/{nesne}/{kimlik}', 'odeme-yili', yil)).toBe(200);
      expect(await durumAl('/aciklama/{nesne}/{kimlik}', 'odeme-yili', yil)).toBe(404);
    });
  }

  for (const rol of ['sahip', 'muhasebe', 'operasyon'] as const) {
    it(`${rol}: sıradaki ödemenin ayının talep özeti raporlanır, açıklaması yoktur`, async () => {
      ornekRolSec(rol);
      const { data } = await api.GET('/odemeler', { params: { query: { durum: 'bekleyen' } } });
      const ay = data?.durum_ozeti?.siradaki?.ay;
      expect(ay).toBe('2026-10');
      expect(await durumAl('/rapor/{nesne}/{kimlik}', 'odeme-ozeti', String(ay))).toBe(200);
      expect(await durumAl('/aciklama/{nesne}/{kimlik}', 'odeme-ozeti', String(ay))).toBe(404);
    });
  }

  it('ortak ay özetinin raporunu açamaz', async () => {
    ornekRolSec('ortak');
    const durum = await durumAl('/rapor/{nesne}/{kimlik}', 'odeme-ozeti', '2026-10');
    expect([403, 404]).toContain(durum);
  });
});
