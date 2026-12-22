/**
 * Kural sürümünün durumunu ve yürürlük tarihini yalın sözle anlatan saf işlevler.
 * İki ekran da bu işlevleri kullanır.
 */
import i18next, { type TFunction } from 'i18next';
import type { EtiketDurumu } from '@/katalog/DurumEtiketi';
import { tarih, tarihGunu } from '@/uygulama/bicim';
import type { KuralSetiOzeti } from '../../sorgular';

export type SurumDurumu = KuralSetiOzeti['durum'];

export interface SurumEtiketi {
  durum: EtiketDurumu;
  metin?: string;
}

/** Sürüm durumunu katalog etiketine eşler. Yürürlükteki ve eski sürüm kendi sözünü taşır. */
export function surumEtiketi(durum: SurumDurumu, t: TFunction = i18next.t): SurumEtiketi {
  switch (durum) {
    case 'taslak':
      return { durum: 'taslak' };
    case 'onayli':
      return { durum: 'onayli' };
    case 'yururlukte':
      return { durum: 'onayli', metin: t('yonetim-turler:surum.yururlukte') };
    case 'eski':
      return { durum: 'kapandi', metin: t('yonetim-turler:surum.eski') };
  }
}

/** Yürürlük tarihini sürümün durumuna göre tam cümleyle yazar. */
export function yururlukCumlesi(
  durum: SurumDurumu,
  yururlukTarihi: string | null,
  t: TFunction = i18next.t,
): string {
  if (durum === 'eski') {
    return t('yonetim-turler:surum.cumle.eski');
  }
  if (!yururlukTarihi) {
    return t('yonetim-turler:surum.cumle.tarihsiz');
  }
  switch (durum) {
    case 'yururlukte':
      return t('yonetim-turler:surum.cumle.yururlukte', { tarih: tarih(yururlukTarihi) });
    case 'onayli':
      return t('yonetim-turler:surum.cumle.onayli', { tarih: tarihGunu(yururlukTarihi) });
    case 'taslak':
      return t('yonetim-turler:surum.cumle.taslakTarihli', { tarih: tarihGunu(yururlukTarihi) });
  }
}
