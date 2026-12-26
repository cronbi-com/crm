/**
 * Kabul cümlesi: Ortak satış hattının değerini, satış tahminini, kendi performansını ve
 * kayıp nedenlerini cümlelerle görür. Sayıları ve oranları sunucu verir.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { useRapor } from './useRapor';

const ciz = (rol: Parameters<typeof hookCiz>[1] = 'ortak') =>
  hookCiz(useRapor, rol, '/crm/raporlar', '/crm/raporlar');

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useRapor', () => {
  it('hat özetini cümleyle ve sunucunun toplamlarıyla verir', async () => {
    const m = await bekle(ciz(), (x) => !x.yukleniyor);
    expect(m.ozetBasligi).toBe('Satış hattınızın özeti');
    expect(m.ozet.acikCumlesi).toBe('Bugün 4 açık fırsatınız var.');
    expect(m.ozet.acikTutar).toBe(330500);
    expect(m.ozet.beklenenTutar).toBe(172000);
    expect(m.ozet.kazanmaCumlesi).toBe(
      'Bütün tarihlerde kapanan fırsatların %50 kadarını kazandınız.',
    );
  });

  it('tahmini aylara göre, kayıp nedenlerini cümleyle verir', async () => {
    const m = await bekle(ciz(), (x) => !x.yukleniyor);
    expect(m.tahmin.map((a) => [a.ad, a.sayiCumlesi, a.toplam, a.beklenen])).toEqual([
      ['Kasım 2026', '2 fırsat Kasım 2026 ayında kapanabilir.', 224500, 150800],
      ['Aralık 2026', '2 fırsat Aralık 2026 ayında kapanabilir.', 106000, 21200],
    ]);
    expect(m.kayipNedenleri).toEqual([
      {
        kod: 'fiyat',
        ad: 'Fiyat yüksek geldi',
        sayiCumlesi: 'Bütün tarihlerde bu neden 1 fırsat kaybettirdi.',
        tutar: 31000,
      },
    ]);
  });

  it('ortağa yalnız kendi satırını, yönetim ekibine bütün sorumluları verir', async () => {
    const ortak = await bekle(ciz(), (x) => !x.yukleniyor);
    expect(ortak.sorumlular).toHaveLength(1);
    expect(ortak.sorumlular[0]?.kazanmaOrani).toBe('%50');
    const sahip = await bekle(ciz('sahip'), (x) => !x.yukleniyor);
    expect(sahip.ozetBasligi).toBe('Projenin satış hattı');
    expect(sahip.ozet.acikCumlesi).toBe('Projede bugün 7 açık fırsat var.');
    expect(sahip.sorumlular).toHaveLength(3);
    const belirsiz = sahip.tahmin.at(-1);
    expect(belirsiz?.ad).toBe('Günü belirsiz');
    expect(belirsiz?.sayiCumlesi).toMatch(/fırsatın kapanış günü belirsiz\.$/);
    expect(belirsiz?.belirsiz).toBe(true);
    expect(sahip.tahmin[0]?.belirsiz).toBe(false);
    expect(sahip.ozet.kazanmaCumlesi).toBe(
      'Bütün tarihlerde kapanan fırsatların %66,67 kadarını ortaklar kazandı.',
    );
  });
});
