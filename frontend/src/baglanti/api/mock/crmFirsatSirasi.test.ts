/**
 * Örnek API'nin sıradaki fırsat ucu. Aynı kurallar backend'de
 * `crm/test_firsat_sirasi.py` dosyasındadır.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { api, ApiHatasi } from '@/baglanti/api';
import { crmSifirla } from './crm';
import { ASAMALAR } from './crmVeri';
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

interface Sorgu {
  ara?: string;
  sirala?: string;
  asama?: Sema<'CrmAsamaKodu'>;
}

const asamaYeri = (kod: string) => ASAMALAR.findIndex((a) => a.kod === kod);

/** Ekrandaki sıra. Sıralama seçilmediyse ekran fırsatları aşama sırasıyla dizer. */
async function ekran({ asama, ...query }: Sorgu) {
  const { data } = await api.GET('/crm/firsatlar', { params: { query } });
  const firsatlar = data?.firsatlar ?? [];
  const sirali = query.sirala
    ? firsatlar
    : [...firsatlar].sort((x, y) => asamaYeri(x.asama) - asamaYeri(y.asama));
  return sirali.filter((f) => !asama || f.asama === asama).map(({ kod, ad }) => ({ kod, ad }));
}

const komsular = async (kod: string, query: Sorgu = {}) =>
  (await api.GET('/crm/firsatlar/{kod}/komsular', { params: { path: { kod }, query } })).data;

describe('önceki ve sıradaki fırsat', () => {
  it('ekranın süzgecini, sırasını ve pano sütununu izler', async () => {
    const sorgular: Sorgu[] = [{}, { sirala: '-tutar' }, { ara: 'a' }, { asama: 'gorusme' }];
    for (const sorgu of sorgular) {
      const firsatlar = await ekran(sorgu);
      expect(firsatlar.length).toBeGreaterThan(1);
      for (const [i, firsat] of firsatlar.entries()) {
        expect(await komsular(firsat.kod, sorgu)).toEqual({
          onceki: firsatlar[i - 1] ?? null,
          sonraki: firsatlar[i + 1] ?? null,
          sira: i + 1,
          toplam: firsatlar.length,
        });
      }
    }
  });

  it('listeden çıkan fırsatta listenin ilk fırsatını verir', async () => {
    const sutun = await ekran({ asama: 'gorusme' });
    const [disarida] = await ekran({ asama: 'teklif' });
    expect(await komsular(disarida?.kod ?? '', { asama: 'gorusme' })).toEqual({
      onceki: null,
      sonraki: sutun[0],
      sira: null,
      toplam: sutun.length,
    });
  });

  it('başka satışçının fırsatını göstermez', async () => {
    const hepsi = await ekran({});
    ornekRolSec('ortak');
    const benim = await ekran({});
    const baska = hepsi.find((f) => !benim.some((x) => x.kod === f.kod));
    const hata: unknown = await komsular(baska?.kod ?? '').catch((e: unknown) => e);
    expect(hata).toBeInstanceOf(ApiHatasi);
    expect((hata as ApiHatasi).durum).toBe(404);
  });
});
