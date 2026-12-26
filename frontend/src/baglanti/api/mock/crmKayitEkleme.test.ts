/**
 * Kabul cümlesi: Kullanıcı kişiyi ve kurumu formla ekler. Benzer kayıt varsa önce onu görür.
 * Kişinin kurumunu düzenleme formundan seçer. Kurallar backend testleriyle aynıdır.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { api } from '..';
import { crmSifirla } from './crm';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

const KISI = { ad: 'Deniz Aktaş', telefon: '+90 555 111 22 33', eposta: 'deniz@akin.test' };
const KURUM = { ad: 'Yeni Ticaret', sektor: 'Ticaret', sehir: 'Adana' };

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('yeni kişi ve yeni kurum', () => {
  it('ortak kişiyi kurumuyla ekler', async () => {
    ornekRolSec('ortak');
    const { data, response } = await api.POST('/crm/kisiler', {
      body: { alanlar: { ...KISI, kurum_kodu: 'KRM-0001' } },
    });
    expect(response.status).toBe(201);
    expect(data?.kisi).toMatchObject({ ...KISI, kurum_adi: 'Akın Mobilya' });
  });

  it('benzer kişiyi ve benzer kurumu onaysız eklemez', async () => {
    ornekRolSec('ortak');
    const kisi = { ad: 'Başka Biri', eposta: 'kisi01@ornek.test' };
    const denetim = await api.POST('/crm/mukerrer-denetimi', {
      body: { kayit_turu: 'kisi', alanlar: kisi },
    });
    expect(denetim.data?.eslesmeler.map((e) => e.kayit_kodu)).toContain('KSI-0001');
    await expect(api.POST('/crm/kisiler', { body: { alanlar: kisi } })).rejects.toMatchObject({
      durum: 409,
      kod: 'mukerrer',
    });
    const onayli = await api.POST('/crm/kisiler', {
      body: { alanlar: kisi, mukerrer_onayi: true },
    });
    expect(onayli.response.status).toBe(201);
    await expect(
      api.POST('/crm/kurumlar', { body: { alanlar: { ...KURUM, ad: 'akın mobilya' } } }),
    ).rejects.toMatchObject({ durum: 409, kod: 'mukerrer' });
    expect(
      (await api.POST('/crm/kurumlar', { body: { alanlar: KURUM } })).data?.kurum,
    ).toMatchObject(KURUM);
  });

  it('yönetimden satış temsilcisi ister, muhasebeyi durdurur', async () => {
    await expect(api.POST('/crm/kisiler', { body: { alanlar: KISI } })).rejects.toMatchObject({
      durum: 400,
      message: 'Satış temsilcisi alanını doldurun.',
    });
    ornekRolSec('muhasebe');
    await expect(api.POST('/crm/kurumlar', { body: { alanlar: KURUM } })).rejects.toMatchObject({
      durum: 403,
    });
  });

  it('kişinin kurumu seçilir, gönderilmezse değişmez, boş gelirse kalkar', async () => {
    ornekRolSec('ortak');
    const yol = { params: { path: { kod: 'KSI-0001' } } };
    const yaz = async (ek: Record<string, unknown>) => {
      const kisi = (await api.GET('/crm/kisiler/{kod}', yol)).data?.kisi;
      const alanlar = { ad: kisi?.ad, ...ek };
      const { data } = await api.PATCH('/crm/kisiler/{kod}', {
        ...yol,
        body: { alanlar, surum: kisi?.surum ?? '' },
      });
      return data?.kisi.kurum_kodu;
    };
    expect(await yaz({})).toBe('KRM-0001');
    expect(await yaz({ kurum_kodu: 'KRM-0002' })).toBe('KRM-0002');
    expect(await yaz({ kurum_kodu: null })).toBeNull();
  });
});
