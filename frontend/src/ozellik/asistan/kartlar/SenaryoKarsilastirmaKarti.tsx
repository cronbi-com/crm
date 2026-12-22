import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { tutar } from '@/uygulama/bicim';
import type { DogrulanmisKart } from './katalog';
import { KartAltBilgisi } from './KartAltBilgisi';
import stiller from './kartlar.module.css';

type Kart = Extract<DogrulanmisKart, { kimlik: 'senaryo-karsilastirma' }>;

/** Senaryo karşılaştırma kartı. Bugünkü kural ile denenen kuralı yan yana anlatır. */
export function SenaryoKarsilastirmaKarti({ kart }: { kart: Kart }) {
  const { t } = useTranslation();
  const baslik = useId();
  const satirBasligi = useId();
  const a = kart.alanlar;
  return (
    <article aria-labelledby={baslik} className={stiller.kart} data-kart={kart.kimlik}>
      <h3 id={baslik} className={stiller.baslik}>
        {kart.baslik}
      </h3>
      <p className={stiller.vurgu}>{a.ozet_cumlesi}</p>
      <dl className={stiller.karsilastirma}>
        <div>
          <dt>{t('asistan:kart.senaryo.eskiKural')}</dt>
          <dd>{a.eski_kural}</dd>
          <dd>{t('asistan:kart.senaryo.eskiToplam', { tutar: tutar(a.toplam.eski_tutar) })}</dd>
        </div>
        <div>
          <dt>{t('asistan:kart.senaryo.yeniKural')}</dt>
          <dd>{a.yeni_kural}</dd>
          <dd>{t('asistan:kart.senaryo.yeniToplam', { tutar: tutar(a.toplam.yeni_tutar) })}</dd>
        </div>
      </dl>
      <p className={stiller.metin}>
        {t('asistan:kart.senaryo.fark', { tutar: tutar(a.toplam.fark) })}
      </p>
      {a.satirlar.length > 0 ? (
        <section aria-labelledby={satirBasligi}>
          <h4 id={satirBasligi} className={stiller.altBaslik}>
            {t('asistan:kart.senaryo.satirlarBasligi')}
          </h4>
          <ul className={stiller.liste}>
            {a.satirlar.map((s) => (
              <li key={s.etiket}>
                <span className={stiller.etiket}>{s.etiket}</span>{' '}
                {t('asistan:kart.senaryo.satir', {
                  eski: tutar(s.eski_tutar),
                  yeni: tutar(s.yeni_tutar),
                })}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <KartAltBilgisi kart={kart} />
    </article>
  );
}
