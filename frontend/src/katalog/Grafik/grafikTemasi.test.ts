import { describe, expect, it } from 'vitest';
import { cssDegiskenleri } from '@/tasarim/cssDegiskenleri';
import { BOLGELER, markaliRenkler } from '@/tasarim/tokenlar';
import { grafikTemasi } from './grafikTemasi';

/**
 * Kabul cümlesi: Grafiğin çizdiği her yazı ve her çizgi rengini bölgenin tokenlarından alır.
 * Eksen türü ne olursa olsun (kategori, değer, zaman) eksen yazısı okunur.
 *
 * Sahibin bulgusu: karanlık temada yatay çubuk grafiğinin eksen yazıları çok silikti.
 * Renk eksenin seçeneğine yazılıyordu. Eksen türü değişince ECharts o rengi atıyordu.
 * Renk artık ECharts temasındadır. Tema her eksen türüne ayrı ayrı uygulanır.
 */
const EKSENLER = ['categoryAxis', 'valueAxis', 'logAxis', 'timeAxis'] as const;

describe('grafikTemasi', () => {
  for (const bolge of BOLGELER) {
    it(`${bolge}: eksen, gösterge, ızgara ve ipucu renkleri bölgenin tokenlarıdır`, () => {
      const degiskenler = {
        ...cssDegiskenleri('istoc', 'acik'),
        ...cssDegiskenleri('istoc', bolge),
      };
      const renkler = markaliRenkler('istoc')[bolge];
      const { tema } = grafikTemasi((ad) => degiskenler[ad] ?? '');
      for (const eksen of EKSENLER) {
        expect(tema[eksen].axisLabel.color, eksen).toBe(renkler.metinIkincil);
        expect(tema[eksen].nameTextStyle.color, eksen).toBe(renkler.metinIkincil);
        expect(tema[eksen].axisLine.lineStyle.color, eksen).toBe(renkler.ayirici);
        expect(tema[eksen].axisTick.lineStyle.color, eksen).toBe(renkler.ayirici);
        expect(tema[eksen].splitLine.lineStyle.color, eksen).toBe(renkler.ayirici);
      }
      // Dilimlerin kenarı yüzey rengidir. ECharts varsayılanı beyazdır ve karanlık yüzeyde parlar.
      expect(tema.funnel.itemStyle.borderColor, 'huni').toBe(renkler.yuzey);
      expect(tema.pie.itemStyle.borderColor, 'halka').toBe(renkler.yuzey);
      expect(tema.legend.textStyle.color).toBe(renkler.metinIkincil);
      expect(tema.textStyle.color).toBe(renkler.metin);
      expect(tema.tooltip.backgroundColor).toBe(renkler.yuzey);
      expect(tema.tooltip.borderColor).toBe(renkler.ayirici);
      expect(tema.tooltip.textStyle.color).toBe(renkler.metin);
      expect(tema.color[0]).toBe(renkler.birincil);
    });
  }

  it('temada tokenlardan gelmeyen renk yoktur', () => {
    // Her token ayrı bir işaret döndürür. Temadaki her renk bu işaretlerden biri olmalıdır.
    const { tema } = grafikTemasi((ad) => `<${ad}>`);
    const renkler: string[] = [];
    const topla = (deger: unknown, ad: string) => {
      if (typeof deger === 'string' && /color/i.test(ad)) renkler.push(deger);
      else if (Array.isArray(deger)) deger.forEach((oge) => topla(oge, ad));
      else if (deger && typeof deger === 'object') {
        for (const [anahtar, ic] of Object.entries(deger)) topla(ic, anahtar);
      }
    };
    topla(tema, '');
    expect(renkler.length).toBeGreaterThan(20);
    for (const renk of renkler)
      expect(renk === 'transparent' || /^<--sp-/.test(renk), renk).toBe(true);
  });

  it('yazı boyutu en az 14 pikseldir ve hareket süresi tokendan gelir', () => {
    const { tema, taban } = grafikTemasi((ad) =>
      ad === '--sp-sure-orta-acilis' ? '160ms' : '#000',
    );
    for (const eksen of EKSENLER) expect(tema[eksen].axisLabel.fontSize).toBeGreaterThanOrEqual(14);
    expect(tema.legend.textStyle.fontSize).toBeGreaterThanOrEqual(14);
    expect(taban.animationDuration).toBe(160);
  });
});
