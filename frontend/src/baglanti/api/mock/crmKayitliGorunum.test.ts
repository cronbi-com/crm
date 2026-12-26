// @vitest-environment node
/** Kabul cümlesi: Kullanıcı listenin ayarını adıyla saklar. Yetkili rol görünümü ekibe açar. */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { istemciOlustur } from '../istemci';
import { crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

const api = istemciOlustur('http://localhost/api/v1');

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

const ekle = (ad: string, ekip = false) =>
  api.POST('/crm/kayitli-gorunumler', {
    body: { liste: 'aday', ad, ekip, ayar: { ara: 'mobilya', sutunlar: ['ad', 'telefon'] } },
  });
const oku = async () =>
  (await api.GET('/crm/kayitli-gorunumler', { params: { query: { liste: 'aday' } } })).data;

describe('CRM örnek API: kayıtlı görünümler', () => {
  it('görünümü saklar, adını değiştirir ve siler', async () => {
    const kod = (await ekle('Mobilyacılar')).data?.kod ?? '';
    expect((await oku())?.gorunumler).toMatchObject([
      { kod, ad: 'Mobilyacılar', ekip: false, ayar: { ara: 'mobilya' } },
    ]);
    await expect(ekle('mobilyacılar')).rejects.toMatchObject({ kod: 'ad-dolu' });
    const yol = { params: { path: { kod } } };
    await api.PATCH('/crm/kayitli-gorunumler/{kod}', {
      ...yol,
      body: { surum: '1', ad: 'Yeni ad' },
    });
    await expect(
      api.PATCH('/crm/kayitli-gorunumler/{kod}', { ...yol, body: { surum: '1', ad: 'Üçüncü' } }),
    ).rejects.toMatchObject({ kod: 'surum-eski' });
    expect((await oku())?.gorunumler[0]?.ad).toBe('Yeni ad');
    await api.DELETE('/crm/kayitli-gorunumler/{kod}', yol);
    expect((await oku())?.gorunumler).toEqual([]);
  });

  it('ekibe açık görünümü ortak görür ama değiştiremez ve açamaz', async () => {
    const kod = (await ekle('Ekibin listesi', true)).data?.kod ?? '';
    await ekle('Benim listem');
    ornekRolSec('ortak');
    const liste = await oku();
    expect(liste?.paylasabilir).toBe(false);
    expect(liste?.gorunumler).toMatchObject([{ kod, degistirebilir: false }]);
    await expect(ekle('Ortağın listesi', true)).rejects.toMatchObject({ kod: 'yetki-yok' });
    await expect(
      api.DELETE('/crm/kayitli-gorunumler/{kod}', { params: { path: { kod } } }),
    ).rejects.toMatchObject({ kod: 'yetki-yok' });
  });
});
