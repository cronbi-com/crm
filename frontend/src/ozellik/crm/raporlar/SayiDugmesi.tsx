import { useTranslation } from 'react-i18next';
import { sayi } from '@/uygulama/bicim';
import stiller from './rapor.module.css';

/** Temsilcinin bir sayısı. Sıfırdan büyükse basınca o sayının kayıtları açılır. */
export function SayiDugmesi({
  deger,
  ad,
  olcut,
  ac,
}: {
  deger: number;
  /** Temsilcinin adı. */
  ad: string;
  /** Sayının adı. Örneğin "Arama". */
  olcut: string;
  ac: () => void;
}) {
  const { t } = useTranslation();
  if (deger === 0) return sayi(0);
  return (
    <button
      type="button"
      className={stiller.sayi}
      aria-label={t('crm:rapor.temsilci.sayiAdi', { ad, olcut, sayi: sayi(deger) })}
      onClick={ac}
    >
      {sayi(deger)}
    </button>
  );
}
