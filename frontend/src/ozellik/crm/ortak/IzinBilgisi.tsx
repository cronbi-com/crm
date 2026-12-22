import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import type { IzinModeli } from './useIzinler';

/**
 * Yazma düğmelerinin yerine gelen tek cümle. Kullanıcı kayda yazamıyorsa nedenini okur.
 * İzinler gelene kadar hiçbir şey çizilmez. Böylece cümle bir an görünüp kaybolmaz.
 * `tur` cümleyi seçer: kayıt sayfası, liste ya da yeni kayıt formu.
 */
export function IzinBilgisi({
  izin,
  tur = 'kayit',
}: {
  izin: IzinModeli;
  tur?: 'kayit' | 'liste' | 'form';
}) {
  const { t } = useTranslation();
  if (izin.okunamadi) return <BilgiKutusu>{t('crm:izin.okunamadi')}</BilgiKutusu>;
  if (!izin.saltOkur) return null;
  switch (tur) {
    case 'kayit':
      return <BilgiKutusu>{t('crm:izin.saltOkurKayit')}</BilgiKutusu>;
    case 'liste':
      return <BilgiKutusu>{t('crm:izin.saltOkurListe')}</BilgiKutusu>;
    case 'form':
      return <BilgiKutusu>{t('crm:izin.saltOkurForm')}</BilgiKutusu>;
  }
}
