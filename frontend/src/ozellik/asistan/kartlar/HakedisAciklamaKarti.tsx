import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { IzAdimlari } from '@/katalog/IzAdimlari';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import type { DogrulanmisKart } from './katalog';
import { KartAltBilgisi } from './KartAltBilgisi';
import stiller from './kartlar.module.css';

type Kart = Extract<DogrulanmisKart, { kimlik: 'hakedis-aciklama' }>;

/** Hakediş açıklama kartı. Tutar ve iz sunucudan gelir. Kart hesap yapmaz. */
export function HakedisAciklamaKarti({ kart }: { kart: Kart }) {
  const { t } = useTranslation();
  const baslik = useId();
  return (
    <article aria-labelledby={baslik} className={stiller.kart} data-kart={kart.kimlik}>
      <h3 id={baslik} className={stiller.baslik}>
        {kart.baslik}
      </h3>
      <p className={stiller.metin}>
        <TutarCumlesi
          deger={kart.alanlar.tutar}
          kalip={t('asistan:kart.hakedis.tutar', { tutar: '{{tutar}}' })}
        />
      </p>
      <p className={stiller.metin}>{kart.alanlar.ozet_cumlesi}</p>
      <IzAdimlari
        seviye={3}
        yuzey="yok"
        baslik={t('asistan:kart.hakedis.izBasligi')}
        adimlar={kart.alanlar.iz.map((a) => ({
          blok: a.blok,
          aciklama: a.aciklama,
          ...(a.kural_surumu ? { kuralSurumu: a.kural_surumu } : {}),
        }))}
      />
      <KartAltBilgisi kart={kart} />
    </article>
  );
}
