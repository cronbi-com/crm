import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { IcBaglanti } from '../parcalar/IcBaglanti';
import type { DogrulanmisKart } from './katalog';
import { KartAltBilgisi } from './KartAltBilgisi';
import stiller from './kartlar.module.css';

type Kart = Extract<DogrulanmisKart, { kimlik: 'kaynak' }>;

/** Kaynak kartı. Cevabın dayandığı kayıtları bağlantı olarak listeler. */
export function KaynakKarti({ kart }: { kart: Kart }) {
  const { t } = useTranslation();
  const baslik = useId();
  return (
    <article aria-labelledby={baslik} className={stiller.kart} data-kart={kart.kimlik}>
      <h3 id={baslik} className={stiller.baslik}>
        {kart.baslik}
      </h3>
      <p className={stiller.metin}>{t('asistan:kart.kaynakListesi')}</p>
      <ul className={stiller.liste}>
        {kart.alanlar.kaynaklar.map((k) => (
          <li key={`${k.tur}-${k.adres}`}>
            <IcBaglanti adres={k.adres} className={stiller.baglanti}>
              {k.baslik}
            </IcBaglanti>
          </li>
        ))}
      </ul>
      <KartAltBilgisi kart={kart} />
    </article>
  );
}
