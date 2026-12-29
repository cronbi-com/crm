// @vitest-environment node
/** Kabul cümlesi: Aynı adlı iki kayıt karşılaştırılır. Seçilen bilgi kalır, bağlı kayıtlar taşınır. */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import type { components } from '../tipler';
import { crmDeposu, crmSifirla } from './crm';
import type { AdayKaydi } from './crmVeri';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

const api = istemciOlustur('http://localhost/api/v1');
const ESKI = 'ADY-0701';
const YENI = 'ADY-0702';

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

function adayEkle(kod: string, alanlar: Partial<AdayKaydi>) {
  const [ornek] = crmDeposu().adaylar;
  if (!ornek) throw new Error('örnek aday yok');
  crmDeposu().adaylar.push({ ...ornek, ozel: {}, ihtiyac: null, kod, ad: 'Onur Ege', ...alanlar });
}
const aday = (kod: string) => crmDeposu().adaylar.find((a) => a.kod === kod);
const karsilastir = (iki = YENI, bir = ESKI) =>
  api.GET('/crm/mukerrerler/karsilastir', {
    params: { query: { kayit_turu: 'aday', bir, iki } },
  });
const birlestir = (ek: Partial<components['schemas']['CrmBirlestirmeIstegi']> = {}) =>
  api.POST('/crm/birlestir', {
    body: { kayit_turu: 'aday', kaynak_kodu: YENI, hedef_kodu: ESKI, ...ek },
  });

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => {
  ornekRolSec('ortak');
  adayEkle(ESKI, { kurum_adi: 'Ege Kuruyemiş', telefon: '+90 555 700 10 20', eposta: null });
  adayEkle(YENI, {
    kurum_adi: 'Ege Gıda',
    telefon: '0555 7001020',
    eposta: 'satis@ornek.test',
  });
});
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('CRM örnek API: mükerrer adaylar', () => {
  it('telefonu farklı yazılmış iki adayı gruplar ve türe göre süzer', async () => {
    const { data } = await api.GET('/crm/mukerrerler', {
      params: { query: { tur: 'aday', sayfa: 1, sayfa_boyutu: 24 } },
    });
    expect(data?.gruplar).toHaveLength(1);
    expect(data?.gruplar[0]?.kayitlar).toMatchObject([
      { kayit_kodu: ESKI, kurum_adi: 'Ege Kuruyemiş', sorumlu_adi: 'Seda Özdemir' },
      { kayit_kodu: YENI, eposta: 'satis@ornek.test' },
    ]);
    expect(data?.turler).toContainEqual({ kod: 'aday', sayi: 1 });
    expect(data?.sayfalama?.cumle).toBe('1 grup görünüyor.');
    const kurum = await api.GET('/crm/mukerrerler', { params: { query: { tur: 'kurum' } } });
    expect(kurum.data?.gruplar).toEqual([]);
  });

  it('bölgesi daha dolu olan kayıt önerilir ve birleşince bilgisi kalır', async () => {
    const oneri = async () => {
      const { data } = await karsilastir();
      return data?.alanlar.find((a) => a.kod === 'sehir')?.onerilen_kod;
    };
    const yaz = (kod: string, sehir: string, ilce: string | null) =>
      Object.assign(aday(kod) ?? {}, { sehir, ilce, is_merkezi: null });
    yaz(ESKI, 'İstanbul', null);
    yaz(YENI, 'Ankara', 'Yenimahalle');
    expect(await oneri()).toBeNull();
    yaz(YENI, 'İstanbul', 'Bağcılar');
    expect(await oneri()).toBe(YENI);
    await birlestir();
    expect(aday(ESKI)).toMatchObject({ sehir: 'İstanbul', ilce: 'Bağcılar' });
  });

  it('seçilen bilgiyi yazar, boş alanı doldurur ve bağlı kayıtları taşır', async () => {
    const depo = crmDeposu();
    const not = depo.notlar[0];
    if (!not) throw new Error('örnek not yok');
    not.kayit_kodu = YENI;
    const { data } = await karsilastir();
    expect(data?.alanlar.find((a) => a.kod === 'kurum')?.degerler).toEqual([
      'Ege Kuruyemiş',
      'Ege Gıda',
    ]);
    expect(data?.kayitlar[1]?.baglilar).toContainEqual({ ad: 'not', sayi: 1 });
    expect((await birlestir({ alanlar: { kurum: YENI, telefon: ESKI } })).data?.kayit_kodu).toBe(
      ESKI,
    );
    expect(aday(ESKI)).toMatchObject({
      kurum_adi: 'Ege Gıda',
      telefon: '+90 555 700 10 20',
      eposta: 'satis@ornek.test',
    });
    expect(aday(YENI)).toBeUndefined();
    expect(depo.notlar[0]?.kayit_kodu).toBe(ESKI);
  });

  it('dönüşen adayı silmez, iki dönüşen adayı birleştirmez', async () => {
    const yeni = aday(YENI);
    if (yeni) yeni.durum = 'donustu';
    expect((await karsilastir()).data?.kalmasi_gereken).toBe(YENI);
    expect(await hataAl(birlestir())).toMatchObject({ durum: 409, kod: 'donusmus-aday' });
    const eski = aday(ESKI);
    if (eski) eski.durum = 'donustu';
    expect((await karsilastir()).data?.engel).toContain('birleşmez');
  });

  it('"Aramayın" durumunu korur, ortağa sorumlu seçtirmez, eski sürümü reddeder', async () => {
    const yeni = aday(YENI);
    if (yeni) yeni.gruplar = { arama: 'aramayin' };
    const durum = (await karsilastir()).data?.alanlar.find((a) => a.kod === 'durum');
    expect(durum?.zorunlu_kod).toBe(YENI);
    for (const alan of ['durum', 'sorumlu']) {
      const kod = alan === 'durum' ? ESKI : YENI;
      expect(await hataAl(birlestir({ alanlar: { [alan]: kod } }))).toMatchObject({
        durum: 409,
        kod: 'secim-olmaz',
      });
    }
    expect(await hataAl(birlestir({ alanlar: { yok: ESKI } }))).toMatchObject({ durum: 400 });
    expect(await hataAl(birlestir({ kaynak_surum: '99' }))).toMatchObject({ kod: 'surum-eski' });
    await birlestir();
    expect(aday(ESKI)?.gruplar?.arama).toBe('aramayin');
  });

  it('göremediği kaydı ve yetkisiz rolü reddeder', async () => {
    expect(await hataAl(karsilastir('ADY-0009'))).toMatchObject({ durum: 404 });
    expect(await hataAl(karsilastir(ESKI))).toMatchObject({ durum: 400 });
    ornekRolSec('operasyon');
    expect(await hataAl(karsilastir())).toMatchObject({ durum: 403, kod: 'silemez' });
  });
});
