/**
 * Kabul cümlesi: Aday, kişi ve kurum listesi birden çok görünümle açılır. Görünüm adreste durur.
 * Aday panosunda kart başka duruma taşınır. Taşımaya sunucu izin verir ya da vermez.
 */
import { act } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { useAdayTasima } from '../adaylar/useAdayTasima';
import { bekle, hookCiz } from '../test/hookCiz';
import { useGorunum } from './useGorunum';

const GORUNUMLER = ['liste', 'tablo', 'pano'] as const;

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useGorunum', () => {
  it('görünümü adresten okur, tanımadığı değerde ilk görünümü seçer', async () => {
    const ciz = (yol: string) =>
      hookCiz(() => useGorunum('/crm/kisiler', GORUNUMLER), 'ortak', '/crm/kisiler', yol);
    expect((await bekle(ciz('/crm/kisiler'), () => true)).secili).toBe('liste');
    expect((await bekle(ciz('/crm/kisiler?gorunum=pano'), () => true)).secili).toBe('pano');
    expect((await bekle(ciz('/crm/kisiler?gorunum=huni'), () => true)).secili).toBe('liste');
  });

  it('görünümü adrese yazar, aramayı korur ve öteki görünümün seçimini siler', async () => {
    const kayit = hookCiz(
      () => useGorunum('/crm/kisiler', GORUNUMLER),
      'ortak',
      '/crm/kisiler',
      '/crm/kisiler?ara=selin&gorunum=bolunmus&secili=KSI-0001',
    );
    const ilk = await bekle(kayit, () => true);
    act(() => ilk.sec('tablo'));
    await bekle(kayit, (m) => m.secili === 'tablo');
    expect(kayit.yol()).toBe('/crm/kisiler?ara=selin&gorunum=tablo');
    const tablo = await bekle(kayit, (m) => m.secili === 'tablo');
    act(() => tablo.sec('liste'));
    await bekle(kayit, (m) => m.secili === 'liste');
    expect(kayit.yol()).toBe('/crm/kisiler?ara=selin');
  });
});

describe('useAdayTasima', () => {
  it('adayı başka duruma taşır, sunucunun ret cümlesini gösterir', async () => {
    const kayit = hookCiz(useAdayTasima, 'ortak', '/crm/adaylar', '/crm/adaylar');
    const ilk = await bekle(kayit, () => true);
    act(() => ilk.tasi({ kod: 'ADY-0001', surum: '1' }, 'yeni', 'donustu'));
    const ret = await bekle(kayit, (m) => m.hata !== null);
    expect(ret.hata).toBe('Durum yeni, gorusuluyor, uygun ya da kayip olmalı.');
    act(() => ret.tasi({ kod: 'ADY-0001', surum: '1' }, 'yeni', 'uygun'));
    const tasindi = await bekle(kayit, (m) => m.sonuc !== null);
    expect(tasindi.sonuc).toBe('Adayın durumunu “Uygun” yaptınız.');
  });
});
