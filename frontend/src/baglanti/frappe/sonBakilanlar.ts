import type { Bakilan } from '../api/mock/crmArama';
import { bakilanDeposuKur } from '../api/mock/crmArama';

/**
 * Frappe CRM kipinde son bakılan kayıtlar bu tarayıcıda durur. O kurulumda bu projenin tabloları yoktur.
 * Yalnız kaydın türü ve kodu saklanır. Adı ve iletişim bilgisi saklanmaz.
 * Kullanıcının göremediği kayıt Frappe'den gelmez, bu yüzden listede de görünmez.
 */
const ONEK = 'sp-crm-son-bakilanlar:';

const bakilanMi = (deger: unknown): deger is Bakilan =>
  typeof deger === 'object' &&
  deger !== null &&
  'tur' in deger &&
  'kod' in deger &&
  typeof deger.kod === 'string';

export function sonBakilanlariTarayicidaSakla(): void {
  bakilanDeposuKur({
    oku: (anahtar) => {
      try {
        const ham: unknown = JSON.parse(localStorage.getItem(ONEK + anahtar) ?? '[]');
        return Array.isArray(ham) ? ham.filter(bakilanMi) : [];
      } catch {
        return [];
      }
    },
    yaz: (anahtar, liste) => {
      try {
        localStorage.setItem(ONEK + anahtar, JSON.stringify(liste));
      } catch {
        // Tarayıcı saklayamıyorsa liste boş kalır. Kayıt sayfası yine çalışır.
      }
    },
  });
}
