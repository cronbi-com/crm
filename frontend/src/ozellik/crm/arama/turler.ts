import type { AramaTuru } from './useSonBakilan';

/** Arama sekmelerinin sırası. Sunucunun sırasıyla aynıdır. */
export const TURLER: readonly AramaTuru[] = ['aday', 'firsat', 'kisi', 'kurum', 'teklif'];

const ADRES: Record<AramaTuru, string> = {
  aday: '/crm/adaylar',
  firsat: '/crm/firsatlar',
  kisi: '/crm/kisiler',
  kurum: '/crm/kurumlar',
  teklif: '/crm/teklifler',
};

/** Kaydın sayfasının adresi. */
export const kayitAdresi = (tur: AramaTuru, kod: string): string => `${ADRES[tur]}/${kod}`;
