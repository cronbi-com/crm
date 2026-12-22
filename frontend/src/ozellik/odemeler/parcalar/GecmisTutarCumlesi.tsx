import { useTranslation } from 'react-i18next';
import type { AiBaglami } from '@/katalog/ai';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import type { CevapSatiri } from '../useOdemeler';

/** TutarCumlesi kalıbındaki tutar yeri. Çeviri bu yeri olduğu gibi bırakır. */
const TUTAR = { tutar: '{{tutar}}' };

/**
 * Yapılmış bir ödemenin tutarını geçmiş zamanlı tek cümleyle yazar.
 * Tutar sunucudan gelir. Burada hesap yapılmaz.
 */
export function GecmisTutarCumlesi({
  satir,
  personel,
  ai,
}: {
  satir: CevapSatiri;
  personel: boolean;
  /** Ödemenin AI bağlamı. Eylemleri satırın AI düğmesi sunar. Tutar yalnız bağlamdır. */
  ai?: AiBaglami;
}) {
  const { t } = useTranslation();
  switch (satir.tur) {
    case 'odenecek':
      return (
        <TutarCumlesi
          deger={satir.tutar}
          ai={ai}
          kalip={
            personel
              ? t('odemeler:telefon.gecmis.yattiPersonel', TUTAR)
              : t('odemeler:telefon.gecmis.yatti', TUTAR)
          }
        />
      );
    case 'bordro':
      return (
        <TutarCumlesi
          deger={satir.tutar}
          ai={ai}
          kalip={
            personel
              ? t('odemeler:telefon.gecmis.bordroPersonel', TUTAR)
              : t('odemeler:telefon.gecmis.bordro', TUTAR)
          }
        />
      );
    case 'ucretsiz':
      return (
        <TutarCumlesi
          deger={satir.tutar}
          ai={ai}
          kalip={
            personel
              ? t('odemeler:telefon.gecmis.ucretsizPersonel', TUTAR)
              : t('odemeler:telefon.gecmis.ucretsiz', TUTAR)
          }
        />
      );
    case 'tutar':
      return (
        <TutarCumlesi
          deger={satir.tutar}
          ai={ai}
          kalip={t('odemeler:telefon.gecmis.tutar', TUTAR)}
        />
      );
    case 'odenecekBelirsiz':
      return <>{t('odemeler:telefon.gecmis.belirsiz')}</>;
  }
}
