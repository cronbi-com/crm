import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { tutar } from '@/uygulama/bicim';
import type { GrafikCubugu } from '../useKarlilikSayfasi';
import stiller from './CubukGrafigi.module.css';

export interface CizilecekCubuk extends GrafikCubugu {
  /** Ekranda görünen ad, örneğin "Kasım 2026" ya da "Marka elçisi". */
  ad: string;
}

export interface CubukGrafigiOzellikleri {
  /** Testler ve stil için grafiğin kısa adı. */
  ad: string;
  /** Grafiği anlatan cümleler. Figür açıklaması olur. */
  aciklamalar: string[];
  cubuklar: CizilecekCubuk[];
  /** Veri tablosunun ilk sütun başlığı, örneğin "Ay". */
  adSutunu: string;
  /** Veri tablosunun tutar sütun başlığı. */
  degerSutunu: string;
  /** Veri tablosunun adı. */
  tabloAdi: string;
}

type CubukStili = CSSProperties & { '--cubuk-bas': string; '--cubuk-boy': string };

/**
 * Yatay çubuk grafiği. Sıfır çizgisi ortaktır.
 * Artı tutar sıfırın sağına, eksi tutar soluna uzanır.
 * Her çubuk bir resim olarak adlandırılır. Veri tablosu aynı bilgiyi yazıyla verir.
 * Grafikte hareket yoktur.
 */
export function CubukGrafigi({
  ad,
  aciklamalar,
  cubuklar,
  adSutunu,
  degerSutunu,
  tabloAdi,
}: CubukGrafigiOzellikleri) {
  const { t } = useTranslation();
  // Çizim ölçeği: sağ ve sol kolun en uzun çubukları. Para hesabı değildir.
  const sag = Math.max(0, ...cubuklar.filter((c) => !c.negatif).map((c) => c.oran));
  const sol = Math.max(0, ...cubuklar.filter((c) => c.negatif).map((c) => c.oran));
  const genislik = sag + sol || 1;
  const sifir = (sol / genislik) * 100;

  return (
    <figure className={stiller.grafik} data-grafik={ad}>
      <figcaption className={stiller.aciklama}>
        {aciklamalar.map((cumle) => (
          <span key={cumle}>{cumle} </span>
        ))}
      </figcaption>
      <ul className={stiller.cubuklar}>
        {cubuklar.map((c) => {
          const boy = (c.oran / genislik) * 100;
          const stil: CubukStili = {
            '--cubuk-bas': `${c.negatif ? sifir - boy : sifir}%`,
            '--cubuk-boy': `${boy}%`,
          };
          return (
            <li key={c.anahtar} className={stiller.satir}>
              <div className={stiller.ust} aria-hidden="true">
                <span className={stiller.ad}>{c.ad}</span>
                <span className={stiller.deger} data-negatif={c.negatif || undefined}>
                  {tutar(c.deger)}
                </span>
              </div>
              <div
                className={stiller.iz}
                role="img"
                aria-label={t('yonetim-karlilik:grafik.cubuk', {
                  etiket: c.ad,
                  tutar: tutar(c.deger),
                })}
                style={{ '--sifir': `${sifir}%` } as CSSProperties}
              >
                <span className={stiller.sifir} />
                {c.oran > 0 ? (
                  <span
                    className={stiller.cubuk}
                    data-negatif={c.negatif || undefined}
                    style={stil}
                  />
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      <details className={stiller.veriler}>
        <summary className={stiller.ozet}>{t('yonetim-karlilik:grafik.veriler')}</summary>
        <div className={stiller.tabloBolgesi}>
          <table className={stiller.tablo}>
            <caption className={stiller.tabloAdi}>{tabloAdi}</caption>
            <thead>
              <tr>
                <th scope="col">{adSutunu}</th>
                <th scope="col" className={stiller.tutarHucresi}>
                  {degerSutunu}
                </th>
              </tr>
            </thead>
            <tbody>
              {cubuklar.map((c) => (
                <tr key={c.anahtar}>
                  <th scope="row">{c.ad}</th>
                  <td className={stiller.tutarHucresi}>{tutar(c.deger)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
