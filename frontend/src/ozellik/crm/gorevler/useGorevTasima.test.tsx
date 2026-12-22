/**
 * Kabul cümlesi: Kullanıcı görev kartını panoda başka sütuna bırakır. Görevde neyin değişeceğine
 * sunucu karar verir. Sunucu izin vermezse kullanıcı nedenini cümleyle okur.
 */
import { act } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { useGorevler } from './useGorevler';
import { useGorevTasima } from './useGorevTasima';

const YOL = '/crm/gorevler';
const ciz = () => hookCiz(useGorevTasima, 'ortak', YOL, `${YOL}?gorunum=pano`);
const gorev = (kod: string) => crmDeposu().gorevler.find((g) => g.kod === kod);

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useGorevTasima', () => {
  it('kart “Tamamlandı” sütununa bırakılınca görevi tamamlar', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, () => true);
    act(() => ilk.tasi({ kod: 'GRV-0002', surum: '1' }, 'gecikti', 'tamamlandi'));
    const sonra = await bekle(kayit, (m) => m.sonuc !== null);
    expect(sonra.sonuc).toBe('Görevi tamamladınız.');
    expect(gorev('GRV-0002')?.durum).toBe('tamamlandi');
  });

  it('tamamlanan görev başka sütuna bırakılınca yeniden açılır', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, () => true);
    act(() => ilk.tasi({ kod: 'GRV-0006', surum: '1' }, 'tamamlandi', 'bugun'));
    const sonra = await bekle(kayit, (m) => m.sonuc !== null);
    expect(sonra.sonuc).toBe('Görevi yeniden açtınız.');
    expect(gorev('GRV-0006')?.durum).toBe('acik');
  });

  it('sunucu görevin gününü panodan değiştirmez ve nedenini söyler', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, () => true);
    act(() => ilk.tasi({ kod: 'GRV-0002', surum: '1' }, 'gecikti', 'sonra'));
    const sonra = await bekle(kayit, (m) => m.hata !== null);
    expect(sonra.hata).toBe(
      'Görevin günü panodan değişmez. Görevi yalnız “Tamamlandı” sütununa taşıyabilirsiniz.',
    );
    expect(gorev('GRV-0002')).toMatchObject({ durum: 'acik', bitis_tarihi: '2026-11-16' });
  });

  it('aynı sütuna bırakmak ve bilinmeyen sütun istek göndermez', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, () => true);
    act(() => ilk.tasi({ kod: 'GRV-0002', surum: '1' }, 'gecikti', 'gecikti'));
    act(() => ilk.tasi({ kod: 'GRV-0002', surum: '1' }, 'gecikti', 'yarin'));
    expect(kayit.son?.bekliyor).toBe(false);
    expect(gorev('GRV-0002')?.surum).toBe('1');
  });
});

describe('useGorevler: görünüm', () => {
  it('seçim değişirken seçili görünüm adreste kalır', async () => {
    const kayit = hookCiz(useGorevler, 'ortak', YOL, `${YOL}?gorunum=tablo`);
    const ilk = await bekle(kayit, (m) => !m.yukleniyor);
    act(() => ilk.secimDegistir('tamamlandi'));
    await bekle(kayit, (m) => m.secim === 'tamamlandi');
    expect(kayit.yol()).toBe('/crm/gorevler?gorunum=tablo&durum=tamamlandi');
  });
});
