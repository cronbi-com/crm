import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { grafikRengi, tokenlariCoz } from './tokenCoz';

/**
 * Kabul cümlesi: Grafik renklerini kendi durduğu bölgeden alır ve tema değişince yeniler.
 * Grafiği kuran kod renk okumaz. Yalnız tokenın adını verir, rengi Grafik çözer.
 */
describe('tokenlariCoz', () => {
  const oku = (ad: string) =>
    ({ '--sp-renk-yuzey': '#1C1B18', '--sp-durum-bilgi-ikon': '#9CC8FF' })[ad] ?? '';

  it('seçeneğin her derinliğindeki token adını bölgenin rengine çevirir', () => {
    const secenek = {
      series: [
        { type: 'pie', itemStyle: { borderColor: grafikRengi('--sp-renk-yuzey'), borderWidth: 3 } },
        { type: 'line', lineStyle: { color: grafikRengi('--sp-durum-bilgi-ikon'), width: 3 } },
      ],
      baslik: 'var(--baska)',
    };
    const cozulmus = tokenlariCoz(secenek, oku) as typeof secenek;
    expect(cozulmus.series[0].itemStyle?.borderColor).toBe('#1C1B18');
    expect(cozulmus.series[1].lineStyle?.color).toBe('#9CC8FF');
    expect(cozulmus.series[0].itemStyle?.borderWidth).toBe(3);
    // Token olmayan metin değişmez.
    expect(cozulmus.baslik).toBe('var(--baska)');
    // Kaynak seçenek değişmez. Böylece tema değişince aynı seçenek yeniden çözülür.
    expect(secenek.series[0].itemStyle?.borderColor).toBe('var(--sp-renk-yuzey)');
  });

  it('işlevleri ve sayıları olduğu gibi bırakır', () => {
    const bicimle = (v: number) => String(v);
    const cozulmus = tokenlariCoz({ tooltip: { valueFormatter: bicimle }, veri: [1, 2] }, oku) as {
      tooltip: { valueFormatter: typeof bicimle };
      veri: number[];
    };
    expect(cozulmus.tooltip.valueFormatter).toBe(bicimle);
    expect(cozulmus.veri).toEqual([1, 2]);
  });

  it('tema değişince aynı seçenek yeni renge çözülür', () => {
    const secenek = { itemStyle: { borderColor: grafikRengi('--sp-renk-yuzey') } };
    const aydinlik = tokenlariCoz(secenek, () => '#FFFFFF') as typeof secenek;
    const karanlik = tokenlariCoz(secenek, () => '#1C1B18') as typeof secenek;
    expect(aydinlik.itemStyle.borderColor).toBe('#FFFFFF');
    expect(karanlik.itemStyle.borderColor).toBe('#1C1B18');
  });
});

/** Klasördeki TS ve TSX dosyaları. Test dosyaları atlanır. */
function kaynaklar(klasor: string): string[] {
  const sonuc: string[] = [];
  for (const oge of readdirSync(klasor, { withFileTypes: true })) {
    const yol = join(klasor, oge.name);
    if (oge.isDirectory()) sonuc.push(...kaynaklar(yol));
    else if (/\.tsx?$/.test(oge.name) && !/\.test\.tsx?$/.test(oge.name)) sonuc.push(yol);
  }
  return sonuc;
}

describe('renk okuma', () => {
  it('hiçbir dosya rengi html öğesinden okumaz', () => {
    // html öğesi modülde temayı taşımaz. Oradan okunan renk her zaman açık temanın rengidir.
    const okuyanlar = kaynaklar(join(process.cwd(), 'src')).filter((yol) =>
      /getComputedStyle\(\s*document\.documentElement\s*\)\s*\.getPropertyValue/.test(
        readFileSync(yol, 'utf8'),
      ),
    );
    expect(okuyanlar.map((yol) => yol.replace(process.cwd(), ''))).toEqual([]);
  });
});
