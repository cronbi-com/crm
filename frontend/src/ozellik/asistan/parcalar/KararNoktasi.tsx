import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { KararGorunumu } from '@/baglanti/asistan';
import { icYolMu } from '../kartlar/katalog';
import { IcBaglanti } from './IcBaglanti';
import stiller from './parcalar.module.css';

/**
 * İnsan kararı gereken noktalar. Asistan kararı vermez.
 * Her nokta kararın verileceği normal ekranın bağlantısını gösterir.
 */
export function KararNoktasi({ kararlar }: { kararlar: KararGorunumu[] }) {
  const { t } = useTranslation();
  const baslik = useId();
  const gecerli = kararlar.filter((k) => icYolMu(k.adres));
  if (gecerli.length === 0) return null;
  return (
    <section aria-labelledby={baslik} className={stiller.kararNoktasi}>
      <h3 id={baslik} className={stiller.altBaslik}>
        {t('asistan:karar.baslik')}
      </h3>
      <p className={stiller.aciklama}>{t('asistan:karar.aciklama')}</p>
      <ul className={stiller.kararListesi}>
        {gecerli.map((k) => (
          <li key={k.kararKodu} className={stiller.kararOgesi}>
            <p className={stiller.kararOzeti}>{k.ozet}</p>
            <IcBaglanti adres={k.adres} className={stiller.kaynakBaglantisi}>
              {k.eylemMetni}
            </IcBaglanti>
          </li>
        ))}
      </ul>
    </section>
  );
}
