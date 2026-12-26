/** Aday düzenleme ve kurumsuz aday. Aynı kurallar backend'de `crm/test_aday_duzenle.py` dosyasındadır. */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { api, ApiHatasi } from '@/baglanti/api';
import { crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => ornekRolSec('ortak'));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

const KOD = 'ADY-0001';
const TELEFON = '+90 555 111 22 33';

async function ayrinti(kod = KOD) {
  const { data } = await api.GET('/crm/adaylar/{kod}', { params: { path: { kod } } });
  if (!data) throw new Error('Yanıt boş.');
  return data;
}

async function duzenle(alanlar: Record<string, unknown>, kod = KOD, ek = {}) {
  const onceki = await ayrinti(kod);
  const { data } = await api.PATCH('/crm/adaylar/{kod}', {
    params: { path: { kod } },
    body: {
      surum: onceki.aday.surum,
      alanlar: { ...onceki.form_degerleri, ...alanlar },
      ...ek,
    },
  });
  if (!data) throw new Error('Yanıt boş.');
  return data.aday;
}

async function ekle(alanlar: Record<string, unknown>) {
  const { data } = await api.POST('/crm/adaylar', {
    body: { alanlar: { ad: 'Kurumsuz Aday', kaynak: 'fuar', ...alanlar } },
  });
  if (!data) throw new Error('Yanıt boş.');
  return data.aday;
}

const reddi = (istek: Promise<unknown>) =>
  istek.then(
    () => null,
    (h: unknown) => (h instanceof ApiHatasi ? [h.durum, h.kod, h.message] : h),
  );

describe('aday düzenleme', () => {
  it('bilgileri değiştirir ve sürümü ilerletir', async () => {
    const once = await ayrinti();
    expect(once.duzenleme).toEqual({ acik: true, cumle: null });
    const aday = await duzenle({ ad: 'Ayşe Nur Demir', telefon: TELEFON, kurum_adi: '' });
    expect(aday).toMatchObject({ ad: 'Ayşe Nur Demir', telefon: TELEFON, kurum_adi: '' });
    expect(aday.surum).not.toBe(once.aday.surum);
    // Değişmeyen form kaydı değiştirmez.
    expect((await duzenle({})).surum).toBe(aday.surum);
  });

  it('eski sürümü, yersiz isteği ve iletişimsiz formu reddeder', async () => {
    expect((await reddi(duzenle({ ad: 'X Y' }, KOD, { surum: '0' }))) as unknown[]).toContain(
      'surum-eski',
    );
    expect(await reddi(duzenle({}, KOD, { durum: 'uygun' }))).toContain(400);
    expect(await reddi(duzenle({ telefon: '', eposta: '' }))).toEqual([
      400,
      'alan-gecersiz',
      'Telefon ya da e-posta yazın. Biri yeterli.',
    ]);
    ornekRolSec('muhasebe');
    expect(await reddi(duzenle({ ad: 'X Y' }))).toContain(403);
  });

  it('değişen telefon başka kayıtta varsa onay ister, aday kendisine benzemez', async () => {
    await duzenle({ telefon: TELEFON });
    expect(await reddi(duzenle({ telefon: TELEFON }, 'ADY-0002'))).toContain('mukerrer');
    const { data } = await api.POST('/crm/mukerrer-denetimi', {
      body: { aday_kodu: 'ADY-0002', alanlar: { telefon: TELEFON } },
    });
    expect(data?.eslesmeler.map((e) => e.kayit_kodu)).toEqual([KOD]);
    const onayli = await duzenle({ telefon: TELEFON }, 'ADY-0002', { mukerrer_onayi: true });
    expect(onayli.telefon).toBe(TELEFON);
    expect((await duzenle({ ad: 'Yeni Ad' }, 'ADY-0002')).ad).toBe('Yeni Ad');
  });

  it('aramayın diyen adayı ortak düzenleyemez, yönetim düzenler', async () => {
    const { surum } = (await ayrinti()).aday;
    await api.POST('/crm/adaylar/{kod}/durum', {
      params: { path: { kod: KOD } },
      body: { grup: 'arama', durum: 'aramayin', cevaplar: {}, surum },
    });
    expect((await ayrinti()).duzenleme.acik).toBe(false);
    expect(await reddi(duzenle({ ad: 'X Y' }))).toContain('aramayin');
    ornekRolSec('sahip');
    expect((await duzenle({ ad: 'Doğru Ad' })).ad).toBe('Doğru Ad');
  });
});

describe('kurumsuz aday', () => {
  it('telefon ya da e-posta yeter, dönüştürme kurumu o anda sorar', async () => {
    expect(await reddi(ekle({ kurum_adi: 'Kurum Yetmez' }))).toContain(400);
    const aday = await ekle({ telefon: TELEFON });
    expect(aday.kurum_adi).toBe('');
    const donustur = (alanlar: Record<string, unknown>) =>
      api.POST('/crm/adaylar/{kod}/donustur', {
        params: { path: { kod: aday.kod } },
        body: { surum: aday.surum, alanlar: { firsat_adi: 'Deneme', tutar: 10, ...alanlar } },
      });
    expect(await reddi(donustur({}))).toEqual([400, 'alan-gecersiz', 'Kurum alanını doldurun.']);
    expect((await donustur({ kurum_adi: 'Sonradan Kurum' })).data?.kurum_kodu).toBeTruthy();
    const sonra = await ayrinti(aday.kod);
    expect([sonra.aday.kurum_adi, sonra.duzenleme.acik]).toEqual(['Sonradan Kurum', false]);
  });
});
