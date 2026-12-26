// @vitest-environment node
/**
 * Kabul cümlesi: Yönetim ekibi her temsilcinin ne yaptığını seçtiği tarihlerde görür.
 * Ortak yalnız kendini görür. Sayı ile sayının arkasındaki liste aynıdır.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { istemciOlustur } from '../istemci';
import { crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

const api = istemciOlustur('http://localhost/api/v1');
const SEDA = 'istoc-cozum-05';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('temsilci raporu örnek API', () => {
  it('ortak yalnız kendini, yönetim ekibi projedeki temsilcileri görür', async () => {
    ornekRolSec('ortak');
    const kendi = (await api.GET('/crm/rapor/temsilciler')).data;
    expect(kendi?.temsilciler.map((t) => t.kod)).toEqual([SEDA]);
    ornekRolSec('sahip');
    const butun = (await api.GET('/crm/rapor/temsilciler')).data;
    expect(butun?.temsilciler.length).toBeGreaterThan(3);
    expect(butun?.temsilciler.every((t) => t.kod.startsWith('istoc-'))).toBe(true);
    expect(butun?.temsilciler.find((t) => t.kod === SEDA)).toEqual(kendi?.temsilciler[0]);
  });

  it('her sayının arkasındaki liste sayı kadar kayıt taşır', async () => {
    ornekRolSec('sahip');
    const query = { sorumlu: SEDA, donem: 'bu-ay' } as const;
    const satir = (await api.GET('/crm/rapor/temsilciler', { params: { query } })).data
      ?.temsilciler[0];
    const sayilar = {
      arama: satir?.arama_sayisi,
      eposta: satir?.eposta_sayisi,
      gorusme: satir?.gorusme_sayisi,
      'biten-gorev': satir?.biten_gorev_sayisi,
      'geciken-gorev': satir?.geciken_gorev_sayisi,
      'aranmamis-aday': satir?.aranmamis_aday_sayisi,
    } as const;
    expect(satir?.arama_sayisi).toBeGreaterThan(0);
    for (const [olcut, sayi] of Object.entries(sayilar)) {
      const { data } = await api.GET('/crm/rapor/temsilci-kayitlari', {
        params: { query: { ...query, olcut: olcut as keyof typeof sayilar } },
      });
      expect([data?.toplam, data?.kayitlar.length], olcut).toEqual([sayi, sayi]);
    }
  });

  it('aralık kapanan fırsatı süzer, açık fırsatı süzmez', async () => {
    ornekRolSec('ortak');
    const butun = (await api.GET('/crm/rapor')).data;
    const { data } = await api.GET('/crm/rapor', {
      params: { query: { baslangic: '2020-01-01', bitis: '2020-12-31' } },
    });
    expect(data?.donem).toEqual({ baslangic: '2020-01-01', bitis: '2020-12-31' });
    expect(data?.hat.acik_sayisi).toBe(butun?.hat.acik_sayisi);
    expect([data?.hat.kazanilan_sayisi, data?.hat.kaybedilen_sayisi]).toEqual([0, 0]);
    expect(data?.kayip_nedenleri).toEqual([]);
  });

  it('görülmeyen temsilci 404, hatalı aralık 400 alır', async () => {
    ornekRolSec('ortak');
    const iste = (query: Record<string, string>) =>
      api.GET('/crm/rapor/temsilciler', { params: { query } });
    await expect(iste({ sorumlu: 'istoc-cozum-01' })).rejects.toMatchObject({ durum: 404 });
    await expect(iste({ baslangic: '2026-11-02', bitis: '2026-11-01' })).rejects.toMatchObject({
      durum: 400,
      kod: 'aralik-gecersiz',
    });
    await expect(iste({ baslangic: '2026-02-30', bitis: '2026-03-01' })).rejects.toMatchObject({
      durum: 400,
    });
  });
});
