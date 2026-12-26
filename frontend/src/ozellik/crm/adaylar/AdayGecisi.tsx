import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeftIcon, ArrowRightIcon } from '@/tasarim/simge';
import stiller from './AdayGecisi.module.css';
import type { AdayGecisiModeli } from './useAdayGecisi';

/** Listedeki önceki ve sıradaki aday. Temsilci listeye dönmeden sıradaki müşteriyi açar. */
export function AdayGecisi({ gecis }: { gecis: AdayGecisiModeli }) {
  const { t } = useTranslation();
  if (gecis.yer === null) return null;
  return (
    <nav aria-label={t('crm:adayGecisi.etiket')} className={stiller.gecis}>
      <p className={stiller.yer}>{gecis.yer}</p>
      <div className={stiller.baglantilar}>
        {gecis.onceki ? (
          <Link
            to={gecis.onceki.adres}
            className={stiller.baglanti}
            aria-label={t('crm:adayGecisi.oncekiAdi', { ad: gecis.onceki.ad })}
          >
            <ArrowLeftIcon aria-hidden size="1.25em" />
            {t('crm:adayGecisi.onceki')}
          </Link>
        ) : null}
        {gecis.sonraki ? (
          <Link
            to={gecis.sonraki.adres}
            className={stiller.baglanti}
            data-yon="sonraki"
            aria-label={t('crm:adayGecisi.sonrakiAdi', { ad: gecis.sonraki.ad })}
          >
            {t('crm:adayGecisi.sonraki')}
            <ArrowRightIcon aria-hidden size="1.25em" />
          </Link>
        ) : null}
      </div>
    </nav>
  );
}
