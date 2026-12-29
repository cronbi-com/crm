import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { PencilSimpleIcon, TrashIcon } from '@/tasarim/simge';
import stiller from './silme.module.css';

/** Notun ve görüşmenin satırındaki iki küçük düğme. Yetkiyi satırla birlikte sunucu verir. */
export function YaziDugmeleri({
  duzelt,
  sil,
}: {
  duzelt: { ad: string; tikla: () => void; kimlik?: string } | null;
  sil: { ad: string; tikla: () => void } | null;
}) {
  const { t } = useTranslation();
  if (!duzelt && !sil) return null;
  return (
    <span className={stiller.yaziDugmeleri}>
      {duzelt ? (
        <IkincilDugme
          yalnizSimge
          id={duzelt.kimlik}
          aria-label={duzelt.ad}
          title={t('crm:silme.duzeltin')}
          icon={<PencilSimpleIcon aria-hidden size="1.25em" />}
          onClick={duzelt.tikla}
        />
      ) : null}
      {sil ? (
        <IkincilDugme
          yalnizSimge
          data-ton="tehlike"
          aria-label={sil.ad}
          title={t('crm:silme.sil')}
          icon={<TrashIcon aria-hidden size="1.25em" />}
          onClick={sil.tikla}
        />
      ) : null}
    </span>
  );
}
