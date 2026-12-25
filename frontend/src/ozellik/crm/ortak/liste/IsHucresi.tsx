import { useTranslation } from 'react-i18next';
import type { IsZamani } from '../../sorgular';
import stiller from '../crm.module.css';
import { isZamaniCumlesi } from '../model';

/** Tablodaki sıradaki iş: işin adı ve altında günü. Satır kısa kalsın diye etiket çizilmez. */
export function IsHucresi({
  kayit,
}: {
  kayit: {
    siradaki_is: string | null;
    siradaki_is_tarihi: string | null;
    siradaki_is_zamani: IsZamani | null;
  };
}) {
  const { t } = useTranslation();
  return (
    <div className={stiller.cumleler}>
      {kayit.siradaki_is ? <p className={stiller.cumle}>{kayit.siradaki_is}</p> : null}
      <p className={stiller.ikincilCumle}>
        {isZamaniCumlesi(t, kayit.siradaki_is_zamani, kayit.siradaki_is_tarihi)}
      </p>
    </div>
  );
}
