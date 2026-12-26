// @vitest-environment node
/** Kabul cümlesi: Müşteri ve kurum yalnız gerçekten eşleşiyorsa birbirine bağlanır. */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { istemciOlustur } from '../istemci';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

const api = istemciOlustur('http://localhost/api/v1');
const yol = (kod: string) => ({ params: { path: { kod } } });

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('müşteri ve kurum eşleşmesi örnek API', () => {
  it('adı aynı olan müşteri ve kurumu iki yönde bağlar', async () => {
    ornekRolSec('sahip');
    const kurumdan = await api.GET('/crm/kurumlar/{kod}/musteriler', yol('KRM-0003'));
    expect(kurumdan.data?.musteriler.map((m) => m.kod)).toEqual(['IST-0088', 'IST-0348']);
    const musteriden = await api.GET('/musteriler/{kod}/kurum', yol('IST-0088'));
    expect(musteriden.data).toEqual({ kurum: { kod: 'KRM-0003', ad: 'Yıldız Tekstil' } });
  });

  it('eşleşme yoksa bağlantı vermez', async () => {
    ornekRolSec('sahip');
    expect((await api.GET('/musteriler/{kod}/kurum', yol('IST-0001'))).data).toEqual({
      kurum: null,
    });
    // KRM-0005 ile KRM-0009 aynı kurumdur. Hangisi olduğu belli değildir.
    expect((await api.GET('/crm/kurumlar/{kod}/musteriler', yol('KRM-0005'))).data).toEqual({
      musteriler: [],
    });
  });

  it('ortak görmediği müşteriyi ve kurumu almaz', async () => {
    ornekRolSec('ortak');
    expect((await api.GET('/crm/kurumlar/{kod}/musteriler', yol('KRM-0003'))).data).toEqual({
      musteriler: [],
    });
    await expect(api.GET('/crm/kurumlar/{kod}/musteriler', yol('KRM-0005'))).rejects.toMatchObject({
      durum: 404,
    });
    await expect(api.GET('/musteriler/{kod}/kurum', yol('IST-0088'))).rejects.toMatchObject({
      durum: 404,
    });
  });
});
