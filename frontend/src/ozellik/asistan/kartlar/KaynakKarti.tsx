import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { KaynakEtiketleri } from '../parcalar/KaynakEtiketleri';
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
      <KaynakEtiketleri kaynaklar={kart.alanlar.kaynaklar} />
      <KartAltBilgisi kart={kart} />
    </article>
  );
}
