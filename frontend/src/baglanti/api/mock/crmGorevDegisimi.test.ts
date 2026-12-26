// @vitest-environment node
/** Kabul cümlesi: Görev yerinde bitirilir, ertelenir ve düzenlenir. Son görev bitince takip önerilir. */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmDeposu, crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';
import type { Sema } from './tipler';

const api = istemciOlustur('http://localhost/api/v1');
type Istek = Omit<Sema<'CrmGorevGuncelleme'>, 'surum'>;

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

const degistir = async (kod: string, istek: Istek, surum = '1') =>
  (await api.PATCH('/crm/gorevler/{kod}', { params: { path: { kod } }, body: { ...istek, surum } }))
    .data;

async function hataKodu(istek: Promise<unknown>): Promise<[number, string]> {
  const h = await istek.then(
    () => null,
    (e: unknown) => e,
  );
  if (!(h instanceof ApiHatasi)) throw new Error('hata bekleniyordu');
  return [h.durum, h.kod];
}

describe('görev değişikliği', () => {
  it('görevi yarına ve haftaya erteler, formla değiştirir', async () => {
    ornekRolSec('ortak');
    expect((await degistir('GRV-0002', { ertele: 'yarin' }))?.bitis_tarihi).toBe('2026-11-19');
    const haftaya = await degistir('GRV-0002', { ertele: 'haftaya' }, '2');
    expect(haftaya).toMatchObject({ bitis_tarihi: '2026-11-25', zaman: 'sonra', surum: '3' });
    const alanlar = { baslik: 'Listeyi yollayın.', bitis_tarihi: '2026-11-20', hatirlatma: false };
    expect(await degistir('GRV-0002', { alanlar }, '3')).toMatchObject({ ...alanlar, surum: '4' });
    expect((await degistir('GRV-0002', { alanlar }, '4'))?.surum).toBe('4');
  });

  it('kurala uymayan değişikliği geri çevirir', async () => {
    ornekRolSec('ortak');
    expect(await hataKodu(degistir('GRV-0002', { ertele: 'aya' as 'yarin' }))).toEqual([
      400,
      'erteleme-gecersiz',
    ]);
    expect(await hataKodu(degistir('GRV-0002', { alanlar: { baslik: '' } }))).toEqual([
      400,
      'alan-gecersiz',
    ]);
    expect(await hataKodu(degistir('GRV-0002', { ertele: 'yarin', durum: 'acik' }))).toEqual([
      400,
      'istek-gecersiz',
    ]);
    expect(await hataKodu(degistir('GRV-0002', { ertele: 'yarin' }, 'eski'))).toEqual([
      409,
      'surum-eski',
    ]);
    await degistir('GRV-0002', { durum: 'tamamlandi' });
    expect(await hataKodu(degistir('GRV-0002', { ertele: 'yarin' }, '2'))).toEqual([
      409,
      'gorev-tamamlandi',
    ]);
    ornekRolSec('muhasebe');
    expect((await hataKodu(degistir('GRV-0002', { ertele: 'yarin' }, '2')))[0]).toBe(403);
  });

  it('son görev bitince sıradaki görevi önerir', async () => {
    ornekRolSec('ortak');
    const biten = await degistir('GRV-0002', { durum: 'tamamlandi' });
    expect(biten?.siradaki_onerilir).toBe(true);
    expect((await degistir('GRV-0002', { durum: 'acik' }, '2'))?.siradaki_onerilir).toBe(false);
  });

  it('“Bugün” satırı görevi ve telefonu taşır', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/bugun/bolumler/{bolum}', {
      params: { path: { bolum: 'once' } },
    });
    const satir = data?.satirlar.find((s) => s.anahtar === 'gorev-GRV-0002');
    expect(satir?.gorev).toEqual({
      kod: 'GRV-0002',
      surum: '1',
      kayit_turu: 'aday',
      kayit_kodu: 'ADY-0002',
      ertelenebilir: true,
    });
    expect(satir?.telefon).toMatch(/^\+90/);
    // Müşteri "Aramayın" derse numara boşalır. Kural liste kartlarındaki kuralla aynıdır.
    const aday = crmDeposu().adaylar.find((x) => x.telefon === satir?.telefon);
    if (!aday) throw new Error('Aday bekleniyordu');
    aday.gruplar = { ...aday.gruplar, arama: 'aramayin' };
    const { data: sonra } = await api.GET('/bugun/bolumler/{bolum}', {
      params: { path: { bolum: 'once' } },
    });
    expect(sonra?.satirlar.find((x) => x.anahtar === satir?.anahtar)?.telefon).toBeNull();
  });
});
