/**
 * Örnek API'nin görüşme sonucu ve sıradaki aday uçları. Aynı kurallar backend'de
 * `crm/test_gorusme_sonucu.py` ve `crm/test_aday_sirasi.py` dosyalarındadır.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { api, ApiHatasi } from '@/baglanti/api';
import { crmDeposu, crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';
import type { Sema } from './tipler';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

const KOD = 'ADY-0001';
const TAKIP = '2026-11-24';

async function kaydet(govde: Omit<Sema<'CrmGorusmeSonucu'>, 'surum'>) {
  const surum = crmDeposu().adaylar.find((a) => a.kod === KOD)?.surum ?? '';
  const { data } = await api.POST('/crm/adaylar/{kod}/gorusme-sonucu', {
    params: { path: { kod: KOD } },
    body: { ...govde, ...(govde.durum ? { surum } : {}) },
  });
  if (!data) throw new Error('Yanıt boş.');
  return data;
}
const reddi = (istek: Promise<unknown>) =>
  istek.then(
    () => null,
    (h: unknown) => (h instanceof ApiHatasi ? [h.durum, h.kod] : h),
  );
const acikTakipler = () =>
  crmDeposu()
    .gorevler.filter((g) => g.kayit_kodu === KOD && g.durum_gorevi && g.durum === 'acik')
    .map((g) => [g.baslik, g.bitis_tarihi]);

describe('görüşme sonucu', () => {
  it('sonuç, not ve takip günü tek olaya yazılır', async () => {
    ornekRolSec('ortak');
    const once = crmDeposu().hareketler.length;
    const notlar = crmDeposu().notlar.length;
    const yanit = await kaydet({
      grup: 'arama',
      durum: 'gorusuldu',
      gorusme_turu: 'arama',
      takip_tarihi: TAKIP,
      not: 'Fiyat listesini istedi.',
    });
    expect([crmDeposu().hareketler.length, crmDeposu().notlar.length]).toEqual([once + 1, notlar]);
    expect(yanit.hareketler[0]).toMatchObject({
      tur: 'arama',
      cumle: 'Telefonla görüştünüz. Durumu “Görüşüldü” yaptınız.',
      ozet: 'Sonraki takip günü 24 Kasım 2026 Salı. Not: Fiyat listesini istedi.',
    });
    expect(yanit.notlar.at(-1)?.metin).toBe('Fiyat listesini istedi.');
    expect(acikTakipler()).toEqual([['Müşteriyi yeniden arayın.', TAKIP]]);
    // Yeni takip günü eskisinin yerine geçer.
    await kaydet({ takip_tarihi: '2026-11-25' });
    expect(acikTakipler()).toEqual([['Müşteriyi yeniden arayın.', '2026-11-25']]);
  });

  it('ilk arama cümlesi kullanıcının kaydettiği günü yazar', async () => {
    ornekRolSec('ortak');
    const { data } = await api.POST('/crm/adaylar', {
      body: {
        alanlar: { ad: 'Öneri Adayı', telefon: '+90 555 333 44 55', kaynak: 'fuar' },
        mukerrer_onayi: true,
      },
    });
    const cumle = (yanit: typeof data) =>
      yanit?.oneriler.find((o) => o.kimlik === 'ilk-arama')?.metin;
    expect(cumle(data)).toBe('Adayı bugün arayın.');
    const sonra = await api.POST('/crm/adaylar/{kod}/gorusme-sonucu', {
      params: { path: { kod: data?.aday.kod ?? '' } },
      body: { takip_tarihi: '2026-11-20' },
    });
    expect(cumle(sonra.data)).toBe('Adayı 20 Kasım 2026 Cuma günü arayın.');
  });

  it('eksik bilgiyi, bitmiş adayı ve yetkisiz rolü reddeder', async () => {
    ornekRolSec('ortak');
    expect(await reddi(kaydet({}))).toEqual([400, 'alan-gecersiz']);
    expect(await reddi(kaydet({ takip_tarihi: '2026-11-17' }))).toEqual([400, 'alan-gecersiz']);
    expect(await reddi(kaydet({ grup: 'arama', durum: 'aramayin', takip_tarihi: TAKIP }))).toEqual([
      400,
      'alan-gecersiz',
    ]);
    expect(await reddi(kaydet({ not: 'x', tamamlanan_gorev: 'GRV-9999' }))).toEqual([
      404,
      'kayit-yok',
    ]);
    await kaydet({ grup: 'arama', durum: 'aramayin', not: 'Aranmak istemiyor.' });
    expect(await reddi(kaydet({ takip_tarihi: TAKIP }))).toEqual([409, 'aday-kapali']);
    ornekRolSec('muhasebe');
    expect(await reddi(kaydet({ not: 'x' }))).toEqual([403, 'salt-okur']);
  });
});

describe('önceki ve sıradaki aday', () => {
  it('listenin süzgecini ve sırasını izler', async () => {
    ornekRolSec('ortak');
    for (const query of [{}, { sirala: '-ad' }, { adim: 'arama' as const, ara: 'a' }]) {
      const { data: liste } = await api.GET('/crm/adaylar', { params: { query } });
      const adaylar = (liste?.adaylar ?? []).map(({ kod, ad }) => ({ kod, ad }));
      for (const [i, aday] of adaylar.entries()) {
        const { data } = await api.GET('/crm/adaylar/{kod}/komsular', {
          params: { path: { kod: aday.kod }, query },
        });
        expect(data).toEqual({
          onceki: adaylar[i - 1] ?? null,
          sonraki: adaylar[i + 1] ?? null,
          sira: i + 1,
          toplam: adaylar.length,
        });
      }
    }
  });
});
