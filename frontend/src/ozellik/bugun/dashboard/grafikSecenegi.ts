import type { Sema } from '@/baglanti/api';
import type { GrafikSecenegi } from '@/katalog/Grafik';
import { yazi } from '@/tasarim/tokenlar';

/** Eksen yazısı için kısa sayı: 150 B, 1,2 Mn. Tam değer tabloda yazar. */
const KISA_SAYI = new Intl.NumberFormat('tr-TR', { notation: 'compact', maximumFractionDigits: 1 });
const kisaSayi = (deger: number) => KISA_SAYI.format(deger);

/** Gösterge (legend) dar ekranda iki satır olur. Çizimin altında bu kadar yer bırakılır, piksel. */
const GOSTERGE_PAYI = 64;

/**
 * Sunucunun grafiğini ECharts seçeneğine çevirir. Hesap yapmaz, yalnız çizimi kurar.
 * Renk verilmez. Renkler katalog grafiğinin temasından, yani tasarım tokenlarından gelir.
 * Dilim ve huni adımlarının değeri grafiğin altındaki tabloda yazar.
 * Seri yoksa `null` döner. Ekran o zaman grafiği çizmez ve boş cümleyi gösterir.
 */
export function grafikSecenegi(grafik: Sema<'DashboardGrafigi'>): GrafikSecenegi | null {
  const ilk = grafik.seriler[0];
  if (!ilk) return null;
  const dilimler = grafik.kategoriler.map((name, sira) => ({
    name,
    value: ilk.degerler[sira] ?? 0,
  }));
  const yaziBoyu = yazi.boyut.taban;
  switch (grafik.tur) {
    case 'cizgi':
      return {
        tooltip: { trigger: 'axis' },
        legend: { show: true, bottom: 0 },
        grid: { left: 8, right: 16, top: 16, bottom: GOSTERGE_PAYI, containLabel: true },
        xAxis: {
          type: 'category',
          data: grafik.kategoriler,
          axisTick: { show: false },
          axisLabel: { hideOverlap: true, fontSize: yaziBoyu },
        },
        yAxis: { type: 'value', minInterval: 1, axisLabel: { fontSize: yaziBoyu } },
        series: grafik.seriler.map((seri) => ({
          type: 'line',
          name: seri.ad,
          data: seri.degerler,
          symbolSize: 8,
          lineStyle: { width: 3 },
        })),
      };
    case 'cubuk':
      return {
        tooltip: { show: false },
        legend: { show: false },
        grid: { left: 8, right: 24, top: 8, bottom: 8, containLabel: true },
        xAxis: {
          type: 'value',
          minInterval: 1,
          axisLabel: { fontSize: yaziBoyu, hideOverlap: true, formatter: kisaSayi },
        },
        yAxis: {
          type: 'category',
          data: grafik.kategoriler,
          inverse: true,
          axisTick: { show: false },
          axisLabel: { fontSize: yaziBoyu, width: 132, overflow: 'break' },
        },
        series: [{ type: 'bar', name: ilk.ad, data: ilk.degerler, barMaxWidth: 28 }],
      };
    case 'huni':
      return {
        tooltip: { show: false },
        legend: { show: true, bottom: 0 },
        xAxis: { show: false },
        yAxis: { show: false },
        series: [
          {
            type: 'funnel',
            sort: 'none',
            left: 0,
            right: 0,
            top: 8,
            bottom: GOSTERGE_PAYI,
            min: 0,
            max: Math.max(...ilk.degerler, 1),
            minSize: '12%',
            maxSize: '100%',
            gap: 4,
            label: { show: false },
            labelLine: { show: false },
            emphasis: { disabled: true },
            data: dilimler,
          },
        ],
      };
    case 'halka':
      return {
        tooltip: { show: false },
        legend: { show: true, bottom: 0 },
        xAxis: { show: false },
        yAxis: { show: false },
        series: [
          {
            type: 'pie',
            radius: ['40%', '62%'],
            center: ['50%', '36%'],
            label: { show: false },
            labelLine: { show: false },
            emphasis: { disabled: true },
            data: dilimler,
          },
        ],
      };
  }
}
