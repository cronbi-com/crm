/**
 * Kabul cümlesi: Fırsat ve destek talebi eklerken yazılan her alan sonra değişir.
 * Görülmeyen kayda bağlanamaz. Müşterinin yazdığı konu, mesaj ve e-posta adresi değişmez.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { api, ApiHatasi } from '@/baglanti/api';
import { crmDeposu, crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  crmSifirla();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

const alanAdlari = async (
  form: 'firsat' | 'firsat-duzenle' | 'destek-talep' | 'destek-talep-duzenle',
) => {
  const { data } = await api.GET('/crm/sema/{form}', { params: { path: { form } } });
  return Object.keys(data?.sema.properties ?? {}).sort();
};
const firsatOku = async () =>
  (await api.GET('/crm/firsatlar/{kod}', { params: { path: { kod: 'FRS-0001' } } })).data;
const talepOku = async () =>
  (await api.GET('/crm/destek/talepler/{kod}', { params: { path: { kod: 'TLP-0001' } } })).data;

describe('fırsat', () => {
  it('düzenleme formu ekleme formunun alanlarını taşır, temsilci kendi yoluyla değişir', async () => {
    ornekRolSec('operasyon');
    const ekleme = (await alanAdlari('firsat')).filter((ad) => ad !== 'sahip_kodu');
    expect(await alanAdlari('firsat-duzenle')).toEqual(ekleme);
  });

  it('ad, kurum ve kişi yazılır', async () => {
    ornekRolSec('operasyon');
    // Müşteriye giden teklif kurumu kilitler. Bu denemede teklif yoktur.
    crmDeposu().teklifler = crmDeposu().teklifler.filter((t) => t.firsat_kodu !== 'FRS-0001');
    const once = await firsatOku();
    const alanlar = {
      ...once?.firsat.form_degerleri,
      ad: 'Yeni ad',
      kurum_kodu: 'KRM-0002',
      kisi_kodu: '',
    };
    const { data } = await api.PATCH('/crm/firsatlar/{kod}', {
      params: { path: { kod: 'FRS-0001' } },
      body: { alanlar, surum: once?.firsat.surum ?? '' },
    });
    expect(data?.firsat).toMatchObject({ ad: 'Yeni ad', kurum_kodu: 'KRM-0002', kisi_kodu: null });
  });
});

describe('fırsatın kurumu', () => {
  it('kazanılan fırsatta değişmez ve hiçbir fırsatta boşaltılamaz', async () => {
    ornekRolSec('operasyon');
    const dene = async (kurum_kodu: string) => {
      const once = await firsatOku();
      return api
        .PATCH('/crm/firsatlar/{kod}', {
          params: { path: { kod: 'FRS-0001' } },
          body: {
            alanlar: { ...once?.firsat.form_degerleri, kurum_kodu },
            surum: once?.firsat.surum ?? '',
          },
        })
        .then(
          () => 'oldu',
          (h: unknown) => (h instanceof ApiHatasi ? h.kod : String(h)),
        );
    };
    expect(await dene('')).toBe('alan-gecersiz');
    const firsat = crmDeposu().firsatlar.find((f) => f.kod === 'FRS-0001');
    if (firsat) firsat.asama = 'kazanildi';
    expect(await dene('KRM-0002')).toBe('kurum-degismez');
  });
});

describe('destek talebi', () => {
  it('düzenleme formu sunucunun değiştirdiği alanları taşır', async () => {
    ornekRolSec('operasyon');
    const ekleme = (await alanAdlari('destek-talep')).filter(
      (ad) => !['konu', 'aciklama', 'musteri_eposta'].includes(ad),
    );
    expect(await alanAdlari('destek-talep-duzenle')).toEqual(ekleme);
  });

  it('konu dışındaki alanlar ve sorumlu tek istekte değişir', async () => {
    ornekRolSec('operasyon');
    const once = await talepOku();
    const { data } = await api.PATCH('/crm/destek/talepler/{kod}', {
      params: { path: { kod: 'TLP-0001' } },
      body: {
        alanlar: {
          ...once?.form_degerleri,
          kategori: 'satis-oncesi',
          oncelik: 'dusuk',
          kurum_kodu: 'KRM-0002',
          aday_kodu: 'ADY-0002',
        },
        sorumlu_kodu: null,
        surum: once?.talep.surum ?? '',
      },
    });
    expect(data?.talep).toMatchObject({
      kategori: 'satis-oncesi',
      oncelik: 'dusuk',
      kurum_kodu: 'KRM-0002',
      aday_kodu: 'ADY-0002',
      sorumlu_kodu: null,
    });
    expect(data?.form_degerleri).toMatchObject({ oncelik: 'dusuk', aday_kodu: 'ADY-0002' });
  });

  it('talebin türü formdan değişir ve boşaltılınca kalkar', async () => {
    ornekRolSec('operasyon');
    const yaz = async (tur: string | null) => {
      const once = await talepOku();
      return (
        await api.PATCH('/crm/destek/talepler/{kod}', {
          params: { path: { kod: 'TLP-0001' } },
          body: { alanlar: { ...once?.form_degerleri, tur }, surum: once?.talep.surum ?? '' },
        })
      ).data;
    };
    const istek = await yaz('istek');
    expect(istek?.talep.tur_adi).toBe('İstek');
    expect(istek?.form_degerleri).toMatchObject({ tur: 'istek' });
    expect(istek?.akis.at(-1)?.metin).toMatch(/talebin türünü “İstek” yaptı\.$/);
    expect((await yaz(null))?.talep.tur_adi).toBeNull();
  });

  it('görülmeyen kayda bağlanmaz, müşterinin yazısı ve adresi değişmez', async () => {
    ornekRolSec('ortak');
    const talep = crmDeposu().talepler.find((t) => t.sorumlu_kodu === 'istoc-cozum-05');
    if (!talep) throw new Error('Ortağın talebi yok');
    const yabanci = crmDeposu().adaylar.find((a) => a.sahip_kodu !== 'istoc-cozum-05');
    const dene = (alanlar: Record<string, unknown>) =>
      api
        .PATCH('/crm/destek/talepler/{kod}', {
          params: { path: { kod: talep.kod } },
          body: { alanlar: { kategori: talep.kategori, ...alanlar }, surum: talep.surum },
        })
        .then(
          () => 'oldu',
          (h: unknown) => (h instanceof ApiHatasi ? h.kod : String(h)),
        );
    expect(await dene({ aday_kodu: yabanci?.kod })).toBe('alan-gecersiz');
    expect(await dene({ konu: 'Başka konu' })).toBe('alan-degismez');
    expect(await dene({ musteri_eposta: 'yeni@ornek.test' })).toBe('alan-degismez');
  });
});
