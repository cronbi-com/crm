import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { sayi } from '@/uygulama/bicim';
import type { Parcali } from '@/uygulama/hooks/useParcali';

/** Uzun listenin sonundaki düğme. Bütün kayıtlar görünüyorsa çizilmez. */
export function DahaFazla({ parcali }: { parcali: Pick<Parcali<unknown>, 'kalan' | 'dahaFazla'> }) {
  const { t } = useTranslation();
  if (parcali.kalan === 0) return null;
  return (
    <IkincilDugme onClick={parcali.dahaFazla}>
      {t('crm:parca.dahaFazla', { sayi: sayi(parcali.kalan) })}
    </IkincilDugme>
  );
}
