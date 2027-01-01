/**
 * Kabul cümlesi: Satış ekibi il, ilçe ve iş merkezi seçer. İSTOÇ'taki bütün adaylar ve kurumlar
 * tek listede görünür. Kurallar sunucudaki `test_bolge.py` ve `test_liste_bolge.py` ile aynıdır.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { api } from '..';
import { crmSifirla } from './crm';
import { bolgeyiDuzelt } from './crmBolge';
import { formSemasi } from './crmSema';
import { ILLER, IS_MERKEZLERI } from './crmBolgeVeri';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

const ISTOC = { sehir: 'İstanbul', ilce: 'Bağcılar', is_merkezi: 'İSTOÇ' };
const kosul = JSON.stringify({
  bag: 've',
  kurallar: Object.entries(ISTOC).map(([alan, deger]) => ({ alan, islem: 'biri', deger: [deger] })),
});
const alanlar = async (liste: 'aday' | 'firsat' | 'kisi' | 'kurum') => {
  const { data } = await api.GET('/crm/liste-alanlari', { params: { query: { liste } } });
  return new Map(data?.alanlar.map((a) => [a.alan, a]));
};

describe('örnek veri', () => {
  it('sunucudaki listenin aynı yazılmış bir parçasıdır', () => {
    const oku = (ad: string): unknown =>
      JSON.parse(readFileSync(resolve('../sales_partner_core/crm/veri', ad), 'utf8'));
    const iller = oku('iller.json') as Record<string, string[]>;
    const merkezler = oku('is_merkezleri.json') as Record<string, unknown>[];
    for (const [il, ilceler] of Object.entries(ILLER)) expect(ilceler).toEqual(iller[il]);
    for (const m of IS_MERKEZLERI) {
      expect(merkezler.find((x) => x.ad === m.ad)).toMatchObject({ ...m });
    }
  });
});

describe('bölgenin düzeltilmesi', () => {
  it('yazımı düzeltir ve bilinen merkezden boş ili ve ilçeyi doldurur', () => {
    expect(bolgeyiDuzelt({ is_merkezi: 'istoc' })).toEqual({ yer: ISTOC });
    expect(bolgeyiDuzelt({ sehir: 'ISTANBUL', ilce: 'bagcilar' })).toEqual({
      yer: { sehir: 'İstanbul', ilce: 'Bağcılar', is_merkezi: null },
    });
    expect(bolgeyiDuzelt({ ilce: 'inegol' })).toMatchObject({ yer: { sehir: 'Bursa' } });
  });
  it('yaygın ad şehri göstermez, şehir yazılıysa ilçeyi doldurur', () => {
    expect(bolgeyiDuzelt({ is_merkezi: 'laleli' })).toEqual({
      yer: { sehir: null, ilce: null, is_merkezi: 'laleli' },
    });
    expect(bolgeyiDuzelt({ sehir: 'İstanbul', is_merkezi: 'laleli' })).toEqual({
      yer: { sehir: 'İstanbul', ilce: 'Fatih', is_merkezi: 'Laleli' },
    });
  });
  it('tanınmayan şehir ve merkez olduğu gibi kalır', () => {
    expect(bolgeyiDuzelt({ sehir: 'Berlin', ilce: 'Mitte', is_merkezi: 'Küçük Çarşı' })).toEqual({
      yer: { sehir: 'Berlin', ilce: 'Mitte', is_merkezi: 'Küçük Çarşı' },
    });
  });
  it.each([
    [
      { sehir: 'Ankara', is_merkezi: 'İSTOÇ' },
      'İSTOÇ, İstanbul şehrindedir. Şehri ya da iş merkezini düzeltin.',
    ],
    [
      { sehir: 'Ankara', ilce: 'Bağcılar' },
      'Ankara şehrinde “Bağcılar” adlı ilçe yok. Şehri ya da ilçeyi düzeltin.',
    ],
    [{ ilce: 'Yokilçe' }, '“Yokilçe” adlı ilçeyi bulamadık. Şehri de yazın.'],
  ])('çelişkiyi söyler: %o', (deger, mesaj) => {
    expect(bolgeyiDuzelt(deger)).toEqual({ mesaj });
  });
});

describe('listeler', () => {
  it('ilçe ve iş merkezi seçeneği şehirlerini taşır, öteki seçenekler taşımaz', async () => {
    for (const liste of ['aday', 'firsat', 'kisi', 'kurum'] as const) {
      const a = await alanlar(liste);
      const merkez = a.get('is_merkezi')?.secenekler.find((s) => s.kod === 'İSTOÇ');
      expect(merkez, liste).toEqual({ kod: 'İSTOÇ', ad: 'İSTOÇ', sehirler: ['İstanbul'] });
      expect(a.get('ilce')?.varsayilan).toBe(false);
      expect(a.get('sehir')?.secenekler[0]).not.toHaveProperty('sehirler');
    }
  });

  it('aday ve kurum bölgeye göre süzülür, toplam doğrudur', async () => {
    const query = { kosul, sayfa: 1, sayfa_boyutu: 1 };
    const aday = (await api.GET('/crm/adaylar', { params: { query } })).data;
    expect([aday?.adaylar.length, aday?.sayfalama?.toplam]).toEqual([1, 3]);
    expect(aday?.adaylar[0]).toMatchObject(ISTOC);
    const kurum = (await api.GET('/crm/kurumlar', { params: { query } })).data;
    expect([kurum?.kurumlar.length, kurum?.sayfalama?.toplam]).toEqual([1, 2]);
  });

  it('filtredeki şehrin yazımı düzelir', async () => {
    const suz = async (sehir: string) => {
      const kurallar = [{ alan: 'sehir', islem: 'biri', deger: [sehir] }];
      const query = { kosul: JSON.stringify({ bag: 've', kurallar }) };
      const { data } = await api.GET('/crm/kurumlar', { params: { query } });
      return data?.kurumlar.map((k) => k.kod);
    };
    expect(await suz('ISTANBUL')).toEqual(await suz('İstanbul'));
    expect(await suz('ISTANBUL')).toContain('KRM-0002');
  });

  it('fırsat ve kişi bölgesini kurumundan alır', async () => {
    const firsat = (await api.GET('/crm/firsatlar', { params: { query: { kosul } } })).data;
    const kisi = (await api.GET('/crm/kisiler', { params: { query: { kosul } } })).data;
    for (const satirlar of [firsat?.firsatlar, kisi?.kisiler]) {
      expect(satirlar?.length).toBeGreaterThan(0);
      for (const s of satirlar ?? []) {
        expect(['KRM-0002', 'KRM-0008']).toContain(s.kurum_kodu);
        expect(s).toMatchObject(ISTOC);
      }
    }
  });

  it('kurum iş merkeziyle de aranır', async () => {
    const { data } = await api.GET('/crm/kurumlar', { params: { query: { ara: 'istoç' } } });
    expect(data?.kurumlar.map((k) => k.kod).sort()).toEqual(['KRM-0002', 'KRM-0008']);
  });
});

describe('formlar', () => {
  it('öneri listesi gelir', async () => {
    const { data } = await api.GET('/crm/bolgeler');
    expect(data?.iller.find((i) => i.ad === 'İstanbul')?.ilceler).toContain('Bağcılar');
    expect(data?.is_merkezleri[0]).toEqual({
      ad: 'İSTOÇ',
      il: 'İstanbul',
      ilce: 'Bağcılar',
      tur: 'toptancı sitesi',
      sektor: 'Genel toptan',
    });
  });

  it('aynı anahtarlı eski özel alan CRM alanının yerine geçmez', () => {
    const eski = { anahtar: 'ilce', etiket: 'Eski ilçe', tur: 'metin', zorunlu: true, etkin: true };
    const ozelAlanlar = ['aday', 'kurum'].map((hedef) => ({ ...eski, hedef })) as never;
    for (const form of ['aday', 'aday-duzenle', 'kurum', 'kurum-duzenle']) {
      const sema = formSemasi(form, { kurumlar: [], kisiler: [], ozelAlanlar });
      expect(sema?.properties.ilce?.title, form).toBe('İlçe');
      expect(sema?.required, form).not.toContain('ilce');
    }
  });

  it('aday düzeltilerek kaydedilir, gönderilmeyen alan silinir', async () => {
    const ek = await api.POST('/crm/adaylar', {
      body: {
        alanlar: {
          ad: 'Bölge Deneme',
          kaynak: 'fuar',
          telefon: '+90 555 123 45 67',
          sahip_kodu: 'istoc-cozum-05',
          is_merkezi: 'istoc',
        },
      },
    });
    expect(ek.data?.aday).toMatchObject(ISTOC);
    const degerler = { ...ek.data?.form_degerleri } as Record<string, string>;
    expect(degerler).toMatchObject(ISTOC);
    delete degerler.is_merkezi;
    const { data } = await api.PATCH('/crm/adaylar/{kod}', {
      params: { path: { kod: ek.data?.aday.kod ?? '' } },
      body: { surum: ek.data?.aday.surum ?? '', alanlar: degerler, mukerrer_onayi: true },
    });
    expect([data?.aday.ilce, data?.aday.is_merkezi]).toEqual(['Bağcılar', null]);
  });

  it('kurumda çelişen ilçe 400 alır, doğru ilçe kaydedilir', async () => {
    const gonder = (ilce: string) =>
      api.PATCH('/crm/kurumlar/{kod}', {
        params: { path: { kod: 'KRM-0001' } },
        body: {
          surum: '1',
          alanlar: { ad: 'Akın Mobilya', sektor: 'Mobilya', sehir: 'Bursa', ilce },
        },
      });
    await expect(gonder('Bağcılar')).rejects.toMatchObject({ durum: 400, kod: 'alan-gecersiz' });
    expect((await gonder('inegol')).data?.kurum).toMatchObject({ sehir: 'Bursa', ilce: 'İnegöl' });
  });
});

describe('liste özetinin alanları', () => {
  const ozet = (ek: { alanlar?: string; kosul?: string }) =>
    api.GET('/crm/liste-ozeti', { params: { query: { liste: 'aday', ...ek } } });

  it('istenen alanlar tam yanıtın aynı alanlarına eşittir', async () => {
    const { data: tam } = await ozet({ kosul });
    const { data: dar } = await ozet({ kosul, alanlar: 'is_merkezi,sehir,ilce' });
    const bolge = tam?.alanlar.filter((a) => ['sehir', 'ilce', 'is_merkezi'].includes(a.alan));
    expect(bolge).toHaveLength(3);
    expect(dar).toEqual({ ...tam, alanlar: bolge });
  });

  it('listede olmayan alan 400 verir', async () => {
    for (const alanlar of ['sehir,olmayan', 'sehir,', 'x'.repeat(2001)]) {
      await expect(ozet({ alanlar })).rejects.toMatchObject({ durum: 400, kod: 'suzgec-gecersiz' });
    }
  });
});
