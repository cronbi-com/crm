/**
 * Uygulamanın hangi arka uçla çalıştığını söyler.
 *
 * `VITE_ARKA_UC=frappe-crm` ise ekran, hazır bir Frappe CRM sitesine doğrudan kendi API'siyle bağlanır.
 * O sitede bu projenin sunucu uygulaması kurulu değildir. Bu yüzden Frappe CRM'de karşılığı olmayan
 * bölümler (hakediş, ortaklar, teklif, destek, dosya) menüde ve sayfalarda yer almaz.
 * Değer verilmezse uygulama eskisi gibi çalışır.
 */
export const CRM_KIPI: boolean = import.meta.env.VITE_ARKA_UC === 'frappe-crm';

/** Frappe CRM kipinde açılan adresler. Kimlikler `uygulama/adresler.ts` tablosundadır. */
const CRM_KIPI_ADRESLERI: ReadonlySet<string> = new Set([
  'crm-adaylar',
  'crm-aday-yeni',
  'crm-aday',
  'crm-eposta-aday',
  'crm-firsatlar',
  'crm-firsat-yeni',
  'crm-firsat',
  'crm-eposta-firsat',
  'crm-kisiler',
  'crm-kisi',
  'crm-kurumlar',
  'crm-kurum',
  'crm-mukerrerler',
  'crm-raporlar',
  'crm-ara',
  'crm-gorevler',
  'giris',
  'hata-403',
  'hata-500',
  'hata-cevrimdisi',
]);

/** Adres bu kurulumda var mı? Ekran, olmayan sayfaya giden düğmeyi çizmez. */
export function adresEtkinMi(kimlik: string): boolean {
  return !CRM_KIPI || CRM_KIPI_ADRESLERI.has(kimlik);
}

/** Frappe CRM süre kaydı tutmaz. Süreyi gösteren görünüm o kipte listeden çıkar. */
export function sureGorunumuSuz<K extends string>(gorunumler: readonly K[]): readonly K[] {
  return CRM_KIPI ? gorunumler.filter((g) => g !== 'zaman') : gorunumler;
}
