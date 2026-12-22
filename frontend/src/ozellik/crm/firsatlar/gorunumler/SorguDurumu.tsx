import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { ApiHatasi } from '@/baglanti/api';
import { hataMesaji } from '../../ortak/model';

interface Sorgu<T> {
  data: T | undefined;
  isPending: boolean;
  error: unknown;
  refetch: () => unknown;
}

/**
 * Bir görünümün veri durumları: yükleniyor, yetkisiz ve hata.
 * Veri gelince içeriği çizer. Hata durumunda yeniden deneme yolu vardır.
 */
export function SorguDurumu<T>({
  sorgu,
  children,
}: {
  sorgu: Sorgu<T>;
  children: (veri: T) => ReactNode;
}) {
  const { t } = useTranslation();
  if (sorgu.data !== undefined) return <>{children(sorgu.data)}</>;
  if (sorgu.isPending) return <YukleniyorDurumu metin={t('crm:durum.yukleniyor')} />;
  if (sorgu.error instanceof ApiHatasi && sorgu.error.durum === 403) {
    return <BilgiKutusu>{t('crm:durum.yetkiYok')}</BilgiKutusu>;
  }
  return (
    <HataDurumu
      baslik={t('crm:durum.hataBaslik')}
      aciklama={hataMesaji(sorgu.error)}
      tekrarDene={() => void sorgu.refetch()}
    />
  );
}
