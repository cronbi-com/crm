/**
 * Kabul cümlesi: Ortak, kişilerini ve kurumlarını arar. Her kayıtta açık fırsat bilgisi cümleyle yazar.
 */
import { act } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';

import { useKisiListesi } from '../kisiler/useKisiler';
import { useKurum, useKurumListesi } from './useKurumlar';

const kisiler = (yol = '/crm/kisiler') => hookCiz(useKisiListesi, 'ortak', '/crm/kisiler', yol);
const kurumlar = (yol = '/crm/kurumlar') => hookCiz(useKurumListesi, 'ortak', '/crm/kurumlar', yol);

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useKisiListesi', () => {
  it('kişileri kurumu ve açık fırsatıyla cümle olarak verir', async () => {
    const m = await bekle(kisiler(), (x) => !x.yukleniyor);
    expect(m.kartlar).toHaveLength(6);
    const kisi = m.kartlar.find((k) => k.kod === 'KSI-0004');
    expect(kisi?.ad).toBe('Burak Poyraz');
    expect(kisi?.gorevCumlesi).toBe('Poyraz Gıda adlı kurumda Operasyon müdürü olarak çalışıyor.');
    expect(kisi?.firsatCumlesi).toBe('Bu kişiyle 1 açık fırsat var.');
    const kurumsuz = m.kartlar.find((k) => k.kod === 'KSI-0010');
    expect(kurumsuz?.gorevCumlesi).toBe('Bu kişinin kurumu kayıtlı değil.');
    expect(kurumsuz?.firsatCumlesi).toBe('Bu kişiyle açık fırsat yok.');
  });

  it('aramayı ada ve kuruma uygular ve adrese yazar', async () => {
    const kayit = kisiler();
    const m = await bekle(kayit, (x) => !x.yukleniyor);
    act(() => m.aramaYap('akın'));
    const sonra = await bekle(kayit, (x) => x.kartlar.length === 2);
    expect(kayit.yol()).toBe('/crm/kisiler?ara=ak%C4%B1n');
    expect(sonra.kartlar.map((k) => k.kod).sort()).toEqual(['KSI-0001', 'KSI-0005']);
    expect(sonra.aramaSonucu).toBe('“akın” için 2 kişi bulundu.');
  });
});

describe('useKurumListesi', () => {
  it('kurumları kişi sayısı, açık fırsat ve toplamıyla verir', async () => {
    const m = await bekle(kurumlar(), (x) => !x.yukleniyor);
    expect(m.kartlar.map((k) => k.ad)).toEqual([
      'Akın Mobilya',
      'Demirtaş Lojistik',
      'Poyraz Gıda',
      'Yıldız Tekstil',
    ]);
    const akin = m.kartlar[0];
    expect(akin?.kisiCumlesi).toBe('Bu kurumda 2 kişi kayıtlı.');
    expect(akin?.firsatCumlesi).toBe('Bu kurumla 1 açık fırsat var.');
    expect(akin?.acikTutar).toBe(96000);
    expect(akin?.sehir).toBe('Bursa');
  });

  it('aramayı kurum adına ve şehre uygular', async () => {
    const m = await bekle(kurumlar('/crm/kurumlar?ara=izmir'), (x) => !x.yukleniyor);
    expect(m.kartlar.map((k) => k.kod)).toEqual(['KRM-0004']);
  });
});

describe('useKurum: ana ve alt kurum', () => {
  const kurum = (kod: string) =>
    hookCiz(() => useKurum(kod), 'ortak', '/crm/kurumlar/$kurumKodu', `/crm/kurumlar/${kod}`);

  it('üst kurumu seçer, cümleyle söyler ve üst kurumda alt kurumu gösterir', async () => {
    const kayit = kurum('KRM-0002');
    const ilk = await bekle(kayit, (m) => m.durum === 'hazir');
    expect(ilk.ustKurum).toBeNull();
    await act(() => ilk.ustKurumSec({ ust_kurum_kodu: 'KRM-0001' }));
    const sonra = await bekle(kayit, (m) => m.ustKurum !== null);
    expect(sonra.ustKurum).toEqual({ kod: 'KRM-0001', ad: 'Akın Mobilya' });
    expect(sonra.ustKurumCumlesi).toBe('Bu kurum Akın Mobilya adlı kuruma bağlıdır.');
    const ust = await bekle(kurum('KRM-0001'), (m) => m.altKurumlar.length > 0);
    expect(ust.altKurumlar.map((k) => k.kod)).toEqual(['KRM-0002']);
  });
});
