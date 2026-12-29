import type { TFunction } from 'i18next';

/**
 * Teklifin düzenleme engeli. Yalnız açık fırsatın taslağı düzenlenir, o zaman `null` döner.
 * Gönderilen teklif kopyalanır. Kapanan fırsatın teklifi kopyalanamaz, cümle bunu önermez.
 */
export function teklifEngeli(t: TFunction, durum: string, firsatAcik: boolean): string | null {
  if (!firsatAcik) return t('crm:teklif.firsatiKapali');
  return durum === 'taslak' ? null : t('crm:teklif.duzenlenemez');
}
