import { gorunumDeposuKur, type SaklananGorunum } from '../api/mock/crmKayitliGorunum';

/**
 * Frappe CRM kipinde kayıtlı görünümler bu tarayıcıda durur. O kurulumda bu projenin tabloları yoktur.
 * Görünüm yalnız listenin ayarını taşır. Başkası göremediği için ekibe açılamaz.
 */
const ANAHTAR = 'sp-crm-kayitli-gorunumler';

const gorunumMu = (deger: unknown): deger is SaklananGorunum =>
  typeof deger === 'object' &&
  deger !== null &&
  ['kod', 'sahip', 'proje', 'liste', 'ad', 'surum'].every(
    (alan) => typeof (deger as Record<string, unknown>)[alan] === 'string',
  ) &&
  'ayar' in deger &&
  typeof deger.ayar === 'object' &&
  deger.ayar !== null;

export function gorunumleriTarayicidaSakla(): void {
  gorunumDeposuKur({
    oku: () => {
      try {
        const ham: unknown = JSON.parse(localStorage.getItem(ANAHTAR) ?? '[]');
        return Array.isArray(ham) ? ham.filter(gorunumMu) : [];
      } catch {
        return [];
      }
    },
    yaz: (liste) => {
      try {
        localStorage.setItem(ANAHTAR, JSON.stringify(liste));
      } catch {
        // Tarayıcı saklayamıyorsa görünüm listeye eklenmez. Liste yine çalışır.
      }
    },
    paylasilir: false,
  });
}
