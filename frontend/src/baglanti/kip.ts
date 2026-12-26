/**
 * Uygulamanın hangi arka uçla çalıştığını söyler.
 *
 * `VITE_ARKA_UC=frappe-crm` ise ekran, hazır bir Frappe CRM sitesine doğrudan kendi API'siyle bağlanır.
 * O sitede bu projenin sunucu uygulaması kurulu değildir. Bu yüzden Frappe CRM'de karşılığı olmayan
 * bölümler (hakediş, ortaklar, teklif, destek, dosya) menüde ve sayfalarda yer almaz.
 * Değer verilmezse uygulama eskisi gibi çalışır.
 */
export const CRM_KIPI: boolean = import.meta.env.VITE_ARKA_UC === 'frappe-crm';

/**
 * `VITE_ARKA_UC=sales-partner` ise ekran, başka bir alan adındaki Sales Partner Core uygulamasına bağlanır.
 * Giriş Frappe OAuth ile yapılır. İstekler bu projenin kendi sözleşmesiyle gider, bu yüzden bütün bölümler açıktır.
 */
export const SALES_PARTNER_KIPI: boolean = import.meta.env.VITE_ARKA_UC === 'sales-partner';

/** Ekran sunucudan ayrı bir alan adında mı? Bu kiplerde giriş OAuth iledir ve örnek veri yoktur. */
export const UZAK_KIP: boolean = CRM_KIPI || SALES_PARTNER_KIPI;

/** Asistan bu projenin sunucusunda çalışır. Hazır Frappe CRM sitesinde sunucusu yoktur, ekranda yer almaz. */
export const ASISTAN_ACIK: boolean = !CRM_KIPI;

/**
 * Sales Partner kipinde kapalı bölümler. Destek için sitede Helpdesk gerekir.
 * `VITE_DESTEK=acik` verilirse destek bölümü açılır.
 */
function salesPartnerdeAcik(kimlik: string): boolean {
  return import.meta.env.VITE_DESTEK === 'acik' || !kimlik.startsWith('crm-destek');
}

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
  'crm-kisi-yeni',
  'crm-kisi',
  'crm-kurumlar',
  'crm-kurum-yeni',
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
  if (SALES_PARTNER_KIPI) return salesPartnerdeAcik(kimlik);
  return !CRM_KIPI || CRM_KIPI_ADRESLERI.has(kimlik);
}

/** Frappe CRM süre kaydı tutmaz. Süreyi gösteren görünüm o kipte listeden çıkar. */
export function sureGorunumuSuz<K extends string>(gorunumler: readonly K[]): readonly K[] {
  return CRM_KIPI ? gorunumler.filter((g) => g !== 'zaman') : gorunumler;
}
