// @vitest-environment node
/**
 * Kabul cümlesi: İşletme sahibi ve operasyon otomatik kuralları açar, kapatır ve gün sayısını değiştirir.
 * Örnek API'deki kurallar backend'in kayıt defteriyle aynıdır.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmDeposu, crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';
import type { Sema } from './tipler';

const api = istemciOlustur('http://localhost/api/v1');
type Degisiklik = Sema<'CrmOtomatikKuralDegisikligi'>;
const oku = async () => {
  const { data } = await api.GET('/crm/otomatik-kurallar');
  if (!data) throw new Error('Yanıt boş');
  return data;
};
const yaz = async (kurallar: Degisiklik[], surum: string) =>
  (await api.PUT('/crm/otomatik-kurallar', { body: { kurallar, surum } })).data;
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

describe('otomatik kurallar', () => {
  it('kurallar backend kayıt defteriyle aynıdır', async () => {
    const yol = '../../../../../sales_partner_core/crm/otomatik_kurallar.py';
    const kaynak = readFileSync(fileURLToPath(new URL(yol, import.meta.url)), 'utf8');
    const { kurallar, gun_en_az, gun_en_cok } = await oku();
    const alan = (ad: string) =>
      [...kaynak.matchAll(new RegExp(`^        ${ad}="(.+)",$`, 'gm'))].map((x) => x[1]);
    expect(kurallar.map((k) => k.kod)).toEqual(alan('kod'));
    expect(kurallar.map((k) => k.cumle)).toEqual(alan('cumle'));
    expect(kurallar.flatMap((k) => k.aciklama ?? [])).toEqual(alan('aciklama'));
    expect(kurallar.flatMap((k) => (k.gun === null ? [] : [String(k.gun)]))).toEqual(
      [...kaynak.matchAll(/^ {8}gun=(\d+),$/gm)].map((x) => x[1]),
    );
    expect([gun_en_az, gun_en_cok]).toEqual([1, 30]);
  });

  it('örnek veride kurallar hiç çalışmamıştır ve ekran bunu bilir', async () => {
    const { son_calisma } = await oku();
    expect(son_calisma).toMatchObject({ calisti: false, sorunlu: false });
    expect(son_calisma.cumle).toMatch(/^Kurallar henüz hiç çalışmadı\./);
  });

  it('değişikliği kaydeder ve denetim kaydına yazar', async () => {
    const yeni = await yaz([{ kod: 'gorev-gecikti', acik: true, gun: 5 }], '0');
    expect(yeni?.kurallar.find((k) => k.kod === 'gorev-gecikti')?.gun).toBe(5);
    expect(yeni?.surum).toBe('1');
    ornekRolSec('operasyon');
    expect(await oku()).toEqual(yeni);
    expect(crmDeposu().denetim.at(-1)?.cumle).toContain('gün sayısını 3 iken 5 yaptı');
  });

  it('yetkisi olmayan rol 403, yanlış istek 400, eski sürüm 409 alır', async () => {
    for (const rol of ['muhasebe', 'ag-lideri', 'ortak'] as const) {
      ornekRolSec(rol);
      expect(await hataKodu(oku())).toEqual([403, 'yetki-yok']);
    }
    ornekRolSec('sahip');
    const dogru: Degisiklik = { kod: 'gorev-gecikti', acik: true, gun: 4 };
    expect(await hataKodu(yaz([{ ...dogru, kod: 'yok' }], '0'))).toEqual([400, 'kural-gecersiz']);
    expect(await hataKodu(yaz([], '0'))).toEqual([400, 'kural-gecersiz']);
    expect(await hataKodu(yaz([{ ...dogru, gun: 31 }], '0'))).toEqual([400, 'gun-gecersiz']);
    await yaz([dogru], '0');
    expect(await hataKodu(yaz([dogru], '0'))).toEqual([409, 'surum-eski']);
  });

  it('kapalı hatırlatma kuralı görev hatırlatmaz', async () => {
    const hatirlatma = async () => {
      const { data } = await api.GET('/crm/bildirimler');
      const satirlar = [...(data?.okunmamis ?? []), ...(data?.okunmus ?? [])];
      return satirlar.filter((b) => b.cumle.includes('görevinin günü')).length;
    };
    await yaz([{ kod: 'gorev-gunu', acik: false, gun: null }], '0');
    ornekRolSec('ortak');
    const kapali = await hatirlatma();
    ornekRolSec('sahip');
    await yaz([{ kod: 'gorev-gunu', acik: true, gun: null }], '1');
    ornekRolSec('ortak');
    expect(await hatirlatma()).toBeGreaterThan(kapali);
  });
});
