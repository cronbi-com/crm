// @vitest-environment node
/** Kabul cümlesi: Toplu işlem her kayıtta tekil işlemin kuralını uygular ve sonucu kayıt başına söyler. */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { istemciOlustur } from '../istemci';
import type { components } from '../tipler';
import { crmDeposu, crmSifirla } from './crm';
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

const HEDEF = 'istoc-cozum-03';
const adaylar = (n: number) =>
  crmDeposu()
    .adaylar.filter((a) => a.sahip_kodu.startsWith('istoc-') && a.sahip_kodu !== HEDEF)
    .slice(0, n);
const baslat = (body: components['schemas']['CrmTopluIslemIstegi']) =>
  api.POST('/crm/toplu-islemler', { body });
const devret = (kayitlar: { kod: string; surum: string }[]) =>
  baslat({ kayit_turu: 'aday', islem: 'devret', degerler: { sahip_kodu: HEDEF }, kayitlar });

describe('CRM örnek API: toplu işlem', () => {
  it('adayları devreder, değişmeyeni nedeniyle söyler ve tek bildirim yazar', async () => {
    ornekRolSec('sahip');
    const [a, b2] = adaylar(2);
    if (!a || !b2) throw new Error('örnek aday yok');
    const once = crmDeposu().bildirimler.filter(
      (x) => x.alici === HEDEF && x.tur === 'atama',
    ).length;
    const { data } = await devret([
      { kod: a.kod, surum: a.surum },
      { kod: b2.kod, surum: 'eski' },
      { kod: 'ADY-9999', surum: '1' },
    ]);
    expect(data).toMatchObject({ durum: 'bitti', toplam: 3, yapilan: 1, degismeyen: 2 });
    expect(data?.degismeyenler).toEqual([
      expect.objectContaining({ kod: b2.kod, ad: b2.ad }),
      { kod: 'ADY-9999', ad: null, neden: expect.stringContaining('bulunamadı') as string },
    ]);
    expect(crmDeposu().adaylar.find((x) => x.kod === a.kod)?.sahip_kodu).toBe(HEDEF);
    expect(crmDeposu().adaylar.find((x) => x.kod === b2.kod)?.sahip_kodu).toBe(b2.sahip_kodu);
    const sonra = crmDeposu().bildirimler.filter((x) => x.alici === HEDEF && x.tur === 'atama');
    expect(sonra.length).toBe(once + 1);
  });

  it('süzgece uyan hepsini seçer, sayı değiştiyse hiçbir kaydı değiştirmez', async () => {
    const liste = (await api.GET('/crm/adaylar', { params: { query: { durum: 'yeni' } } })).data;
    const sayi = liste?.adaylar.length ?? 0;
    expect(sayi).toBeGreaterThan(0);
    const istek = (beklenen_sayi: number) =>
      baslat({
        kayit_turu: 'aday',
        islem: 'devret',
        degerler: { sahip_kodu: HEDEF },
        suzgec: { durum: 'yeni' },
        beklenen_sayi,
      });
    await expect(istek(sayi + 1)).rejects.toMatchObject({ kod: 'secim-degisti' });
    expect((await istek(sayi)).data?.toplam).toBe(sayi);
  });

  it('yetkisiz devri, randevu durumunu ve sınırı aşan seçimi reddeder', async () => {
    const [a] = adaylar(1);
    if (!a) throw new Error('örnek aday yok');
    const kayit = { kod: a.kod, surum: a.surum };
    await expect(
      baslat({
        kayit_turu: 'aday',
        islem: 'durum',
        degerler: { grup: 'tanisma', durum: 'planlandi' },
        kayitlar: [kayit],
      }),
    ).rejects.toMatchObject({ kod: 'toplu-olmaz' });
    await expect(devret(Array.from({ length: 101 }, () => kayit))).rejects.toMatchObject({
      kod: 'secim-cok',
    });
    ornekRolSec('ortak');
    await expect(devret([kayit])).rejects.toMatchObject({ kod: 'yetki-yok' });
  });

  it('biten işin sonucu kapatılana kadar durur, başkasının işi görünmez', async () => {
    const [a] = adaylar(1);
    if (!a) throw new Error('örnek aday yok');
    const kod = (await devret([{ kod: a.kod, surum: a.surum }])).data?.kod ?? '';
    const oku = async () => (await api.GET('/crm/toplu-islemler')).data?.islemler.map((i) => i.kod);
    expect(await oku()).toEqual([kod]);
    ornekRolSec('operasyon');
    expect(await oku()).toEqual([]);
    ornekRolSec('sahip');
    const kapali = await api.POST('/crm/toplu-islemler/{kod}/kapat', { params: { path: { kod } } });
    expect(kapali.data?.islemler).toEqual([]);
  });
});
