// @vitest-environment node
/**
 * Kabul cümlesi: Kullanıcı telefon alt menüsünün 2. ve 3. yerini seçer. Seçim onun hesabında kalır.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';
import type { Sema } from './tipler';

const api = istemciOlustur('http://localhost/api/v1');
type Ekran = Sema<'CrmMenuEkrani'>;
const oku = async () => (await api.GET('/crm/menu-tercihi')).data;
const yaz = async (sekmeler: Ekran[], surum: string) =>
  (await api.PUT('/crm/menu-tercihi', { body: { sekmeler, surum } })).data;
async function hataKodu(istek: Promise<unknown>) {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return [sonuc.durum, sonuc.kod];
}

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('telefon alt menüsü', () => {
  it('seçim yapılmadıysa hazır sıra döner', async () => {
    expect(await oku()).toMatchObject({ sekmeler: ['crm-adaylar', 'crm-firsatlar'], surum: '0' });
  });

  it('seçim sırasıyla saklanır ve başka kullanıcıyı etkilemez', async () => {
    expect(await yaz(['crm-raporlar', 'crm-gorevler'], '0')).toMatchObject({
      sekmeler: ['crm-raporlar', 'crm-gorevler'],
      surum: '1',
    });
    ornekRolSec('muhasebe');
    expect((await oku())?.sekmeler).toEqual(['crm-adaylar', 'crm-firsatlar']);
    ornekRolSec('sahip');
    expect((await oku())?.sekmeler).toEqual(['crm-raporlar', 'crm-gorevler']);
  });

  it('eski sürüm 409, aynı ya da tanınmayan ekran 400 alır', async () => {
    await yaz(['crm-gorevler', 'crm-raporlar'], '0');
    expect(await hataKodu(yaz(['crm-gorevler', 'crm-ara'], '0'))).toEqual([409, 'surum-eski']);
    expect(await hataKodu(yaz(['crm-ara', 'crm-ara'], '1'))).toEqual([400, 'menu-gecersiz']);
    expect(await hataKodu(yaz(['crm-ara', 'olmayan' as Ekran], '1'))).toEqual([
      400,
      'menu-gecersiz',
    ]);
  });
});
