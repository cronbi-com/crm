/**
 * Kabul cümlesi: Kullanıcı tek aramayla adayı, fırsatı, kişiyi ve kurumu bulur.
 * Arama adrese yazılır. Sonuçları sunucu eşler.
 */
import { act } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { useArama } from './useArama';

const ciz = (yol = '/crm/ara') => hookCiz(useArama, 'ortak', '/crm/ara', yol);

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useArama', () => {
  it('arama yokken ne yapılacağını söyler, arama adrese yazılır', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, () => true);
    expect(ilk.durumCumlesi).toBe('Aramak için en az 2 harf yazın.');
    act(() => ilk.aramaYap('akın'));
    const sonra = await bekle(kayit, (m) => m.sonuclar.length > 0);
    expect(kayit.yol()).toBe('/crm/ara?ara=ak%C4%B1n');
    expect(sonra.durumCumlesi).toBe('4 kayıt bulundu.');
    expect(sonra.sonuclar.map((s) => [s.turAdi, s.adres])).toEqual([
      ['Fırsat', '/crm/firsatlar/FRS-0005'],
      ['Fırsat', '/crm/firsatlar/FRS-0001'],
      ['Kişi', '/crm/kisiler/KSI-0001'],
      ['Kurum', '/crm/kurumlar/KRM-0001'],
    ]);
  });

  it('bulamayınca bunu söyler, tek harfte istek göndermez', async () => {
    const yok = await bekle(ciz('/crm/ara?ara=zzzz'), (m) => !m.yukleniyor);
    expect(yok.bos).toBe(true);
    const kisa = await bekle(ciz('/crm/ara?ara=a'), () => true);
    expect(kisa.durumCumlesi).toBe('En az 2 harf yazın.');
    expect(kisa.yukleniyor).toBe(false);
  });
});
