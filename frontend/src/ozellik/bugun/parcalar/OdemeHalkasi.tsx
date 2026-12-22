import { useId, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { AiBaglami } from '@/katalog/ai';
import { Grafik, type GrafikSecenegi } from '@/katalog/Grafik';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { tutar } from '@/uygulama/bicim';
import type { OdemeDagilimi, OdemeTuru } from '../useBugun';
import { yalnizBaglam } from '../ai';
import stiller from './OdemeHalkasi.module.css';

/** TutarCumlesi kalıbı için yer tutucu. */
const TUTAR_YERI = '{{tutar}}';

/** Tasarım tokenını CSS değişkeninden okur. Dilimlerin arası yüzey rengiyle açılır. */
function tokenOku(ad: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(ad).trim();
}

/** Halka grafiğin ECharts seçeneği. Dilim renkleri tokenlardan gelir. */
function halkaSecenegi(turler: OdemeTuru[]): GrafikSecenegi {
  return {
    legend: { show: false },
    // Ortak tema eksen çizer. Halkada eksen yoktur.
    xAxis: { show: false },
    yAxis: { show: false },
    tooltip: {
      trigger: 'item',
      valueFormatter: (v: unknown) => (typeof v === 'number' ? tutar(v) : ''),
    },
    series: [
      {
        type: 'pie',
        radius: ['52%', '82%'],
        center: ['50%', '50%'],
        avoidLabelOverlap: true,
        label: { show: false },
        labelLine: { show: false },
        itemStyle: { borderColor: tokenOku('--sp-renk-yuzey'), borderWidth: 3 },
        data: turler.map((t) => ({ name: t.turAdi, value: t.tutar })),
      },
    ],
  };
}

/**
 * Bu ay ortaklara ödenecek tutarın türlere dağılımı.
 * Halka görsel yardımdır. Her türün tutarı altında düz cümleyle yazılır.
 * Grafik kendi kartında durur. Bu yüzden bölümün kendisi kart değildir.
 * Grafiğin AI düğmesi ayın eylemlerini açar. Türlerin tutarları yalnız bağlamdır.
 */
export function OdemeHalkasi({
  bolum,
  yukseklik,
  ai,
}: {
  bolum: OdemeDagilimi;
  yukseklik: number;
  ai?: AiBaglami;
}) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  const secenek = useMemo(() => halkaSecenegi(bolum.turler), [bolum.turler]);
  return (
    <section className={stiller.kok} data-bolum="odeme-dagilimi" aria-labelledby={baslikKimligi}>
      <h2 id={baslikKimligi} className={stiller.baslik}>
        {bolum.baslik}
      </h2>
      <Grafik ozet={bolum.ozet} secenek={secenek} yukseklik={yukseklik} ai={ai}>
        <ul className={stiller.liste} role="list">
          {bolum.turler.map((tur, sira) => (
            <li key={tur.tur} className={stiller.oge}>
              <span className={stiller.isaret} data-sira={sira} aria-hidden="true" />
              <span className={stiller.metin}>
                <span className={stiller.turAdi}>{tur.turAdi}</span>
                <TutarCumlesi
                  deger={tur.tutar}
                  kalip={t('bugun:halka.tur', { tutar: TUTAR_YERI })}
                  ai={yalnizBaglam(ai)}
                />
              </span>
            </li>
          ))}
        </ul>
      </Grafik>
    </section>
  );
}
