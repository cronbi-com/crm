import { useTranslation } from 'react-i18next';
import type { NiyetKipi } from '../model/konusmaDeposu';
import type { KipSecenegi } from '../model/useNiyetYuzeyi';
import { RadyoSecimi } from './RadyoSecimi';

/** Dört kip: Ara, Sor, Taslak hazırla, İşlem yap. */
export function KipSecimi({
  kip,
  kipler,
  kipSec,
}: {
  kip: NiyetKipi;
  kipler: KipSecenegi[];
  kipSec: (kip: NiyetKipi) => void;
}) {
  const { t } = useTranslation();
  return (
    <RadyoSecimi
      etiket={t('asistan:niyet.kipEtiketi')}
      deger={kip}
      secenekler={kipler}
      sec={kipSec}
    />
  );
}
