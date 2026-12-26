import { useTranslation } from 'react-i18next';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import ortak from '../ortak/crm.module.css';
import stiller from './SutunEsleme.module.css';
import type { IceAktarmaModeli } from './useIceAktarma';

/** Dosyanın sütunları. Kullanıcı her sütunun hangi bilgi olduğunu görür ve değiştirir. */
export function SutunEsleme({ model }: { model: IceAktarmaModeli }) {
  const { t } = useTranslation();
  return (
    <ol className={stiller.sutunlar} aria-label={t('crm:aktarim.sutun.liste')}>
      {model.sutunlar.map((sutun) => (
        <li key={sutun.sira} className={stiller.sutun}>
          <MarkaliSecim
            etiket={sutun.etiket}
            value={sutun.secilen}
            options={model.alanSecenekleri}
            onChange={(alan) => model.sutunSec(sutun.sira, alan)}
            disabled={model.bekliyor}
          />
          {sutun.ornek ? <p className={ortak.ikincilCumle}>{sutun.ornek}</p> : null}
          {sutun.not ? <p className={ortak.ikincilCumle}>{sutun.not}</p> : null}
        </li>
      ))}
    </ol>
  );
}
