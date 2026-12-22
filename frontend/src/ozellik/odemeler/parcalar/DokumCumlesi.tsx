import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type { AiBaglami } from '@/katalog/ai';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { yuzde } from '@/uygulama/bicim';
import type { DokumSatiri } from '../useOdemeler';

/** TutarCumlesi kalıbındaki tutar yeri. Çeviri bu yeri olduğu gibi bırakır. */
const TUTAR = { tutar: '{{tutar}}' };

/** Ortak kendi ödemesini görür. Yönetim ekibi ortağın ödemesini görür. */
function kalip(t: TFunction, satir: DokumSatiri, personel: boolean): string {
  switch (satir.tur) {
    case 'kdvHaric':
      return personel
        ? t('odemeler:satirPersonel.kdvHaric', TUTAR)
        : t('odemeler:satir.kdvHaric', TUTAR);
    case 'kdv':
      return satir.oran === null
        ? t('odemeler:satir.kdvOransiz', TUTAR)
        : t('odemeler:satir.kdv', { ...TUTAR, oran: yuzde(satir.oran) });
    case 'kdvYok':
      return t('odemeler:satir.kdvYok');
    case 'stopaj':
      return satir.oran === null
        ? t('odemeler:satir.stopajOransiz', TUTAR)
        : t('odemeler:satir.stopaj', { ...TUTAR, oran: yuzde(satir.oran) });
    case 'stopajYok':
      return t('odemeler:satir.stopajYok');
    case 'stopajBelirsiz':
      return t('odemeler:satir.stopajBelirsiz');
    case 'odenecek':
      return personel
        ? t('odemeler:satirPersonel.odenecek', TUTAR)
        : t('odemeler:satir.odenecek', TUTAR);
    case 'odenecekBelirsiz':
      return t('odemeler:satir.odenecekBelirsiz');
    case 'bordro':
      return personel ? t('odemeler:satirPersonel.bordro') : t('odemeler:satir.bordro');
    case 'ucretsiz':
      return personel ? t('odemeler:satirPersonel.ucretsiz') : t('odemeler:satir.ucretsiz');
    case 'tutar':
      return t('odemeler:satir.tutar', TUTAR);
  }
}

/**
 * Döküm satırını tam bir cümle olarak yazar. Tutar varsa cümlenin içindedir.
 * `ai` verilirse tutar cümlesi ödemenin AI bağlamını taşır.
 */
export function DokumCumlesi({
  satir,
  personel,
  ai,
}: {
  satir: DokumSatiri;
  personel: boolean;
  ai?: AiBaglami;
}) {
  const { t } = useTranslation();
  const metin = kalip(t, satir, personel);
  if ('tutar' in satir && metin.includes(TUTAR.tutar)) {
    return <TutarCumlesi deger={satir.tutar} kalip={metin} ai={ai} />;
  }
  return <>{metin}</>;
}
