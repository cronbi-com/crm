/**
 * Kabul cümlesi: Kullanıcı panoda fırsatı başka aşamaya taşır. Taşımaya sunucu karar verir.
 * Sunucu taşımayı reddederse kullanıcı sunucunun cümlesini görür.
 */
import { act } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { useFirsatPanosu } from './useFirsatPanosu';
import { useFirsatTasima } from './useFirsatTasima';

const ciz = () =>
  hookCiz(
    () => ({ pano: useFirsatPanosu(), tasima: useFirsatTasima() }),
    'ortak',
    '/crm/firsatlar',
    '/crm/firsatlar',
  );
const sutun = (m: ReturnType<typeof useFirsatPanosu>, kod: string) =>
  m.asamalar.find((a) => a.kod === kod)?.kartlar.map((k) => k.kod) ?? [];

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useFirsatTasima', () => {
  it('fırsatı başka aşamaya taşır ve sonucu cümleyle söyler', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (m) => !m.pano.yukleniyor);
    const kart = ilk.pano.asamalar.find((a) => a.kod === 'gorusme')?.kartlar[0];
    expect(kart).toBeDefined();
    act(() => ilk.tasima.tasi({ kod: kart?.kod ?? '', surum: kart?.surum ?? '' }, 'teklif'));
    const sonra = await bekle(kayit, (m) => m.tasima.sonuc !== null);
    expect(sonra.tasima.sonuc).toBe('Fırsatı “Teklif” aşamasına taşıdınız.');
    const guncel = await bekle(kayit, (m) => sutun(m.pano, 'teklif').includes(kart?.kod ?? ''));
    expect(sutun(guncel.pano, 'gorusme')).not.toContain(kart?.kod);
  });

  it('sunucu reddederse sunucunun cümlesini verir, aynı aşamaya taşımada istek göndermez', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (m) => !m.pano.yukleniyor);
    const kart = ilk.pano.asamalar.find((a) => a.kod === 'gorusme')?.kartlar[0];
    const hedef = { kod: kart?.kod ?? '', surum: kart?.surum ?? '' };
    act(() => ilk.tasima.tasi(hedef, 'kaybedildi'));
    const hatali = await bekle(kayit, (m) => m.tasima.hata !== null);
    expect(hatali.tasima.hata).toBe('Kayıp nedenini seçin.');
    act(() => hatali.tasima.tasi({ ...hedef, asama: 'gorusme' }, 'gorusme'));
    const ayni = await bekle(kayit, () => true);
    expect(ayni.tasima.bekliyor).toBe(false);
  });
});
