/**
 * Kabul cümlesi: Kullanıcı hiç kaydı bulmayan filtreyi kaldırınca ekran "hiç kayıt yok" demez.
 * Yeni liste gelene kadar ekranda eski boş liste durur. Eski listenin boş olması bir şey söylemez.
 */
import { act } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { useTalepler } from '../../destek/useTalepler';
import { useFirsatPanosu } from '../../firsatlar/useFirsatPanosu';
import { useGorevler } from '../../gorevler/useGorevler';
import { useKisiListesi } from '../../kisiler/useKisiler';
import { useKurumListesi } from '../../kurumlar/useKurumlar';
import { bekle, hookCiz } from '../../test/hookCiz';
import type { ListeDenetimi } from './useListeDenetimi';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
});
afterAll(() => sunucu.close());

interface Model {
  bos: boolean;
  toplam: number | null;
  yenileniyor: boolean;
  denetim: ListeDenetimi;
}
const HOOKLAR: [yol: string, alan: string, kanca: () => Model][] = [
  ['/crm/kisiler', 'ad', useKisiListesi],
  ['/crm/kurumlar', 'ad', useKurumListesi],
  ['/crm/gorevler', 'baslik', useGorevler],
  ['/crm/firsatlar', 'ad', useFirsatPanosu],
  ['/crm/destek', 'konu', useTalepler],
];

describe('filtre kalkınca', () => {
  it.each(HOOKLAR)('%s "hiç kayıt yok" demez', async (yol, alan, kanca) => {
    const filtre = { bag: 've', kurallar: [{ alan, islem: 'icerir', deger: 'zzzz' }] };
    const gorulen: Model[] = [];
    const kayit = hookCiz(
      () => {
        const model = kanca();
        gorulen.push(model);
        return model;
      },
      'sahip',
      yol,
      `${yol}?filtre=${encodeURIComponent(JSON.stringify(filtre))}`,
    );
    const suzulu = await bekle(kayit, (x) => x.toplam === 0);
    gorulen.length = 0;
    act(() => suzulu.denetim.kosulYaz(null));
    await bekle(kayit, (x) => (x.toplam ?? 0) > 0);
    const kosulsuz = gorulen.filter((x) => x.denetim.kosul === null);
    expect(kosulsuz.some((x) => x.yenileniyor)).toBe(true);
    expect(kosulsuz.some((x) => x.bos)).toBe(false);
  });
});
