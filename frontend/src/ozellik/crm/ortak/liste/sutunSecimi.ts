/** Kişinin sütun seçimi. Yalnız sütun adları saklanır. Kayıt bilgisi saklanmaz. */
import type { ListeAdi } from '@/baglanti/api/crmListeIslemleri';

const anahtar = (liste: ListeAdi) => `sp-crm-sutunlar:${liste}`;

/** Seçim yoksa ya da okunamıyorsa `null` döner. O zaman ilk sütunlar görünür. */
export function sutunSeciminiOku(liste: ListeAdi): readonly string[] | null {
  try {
    const ham: unknown = JSON.parse(window.localStorage.getItem(anahtar(liste)) ?? 'null');
    return Array.isArray(ham) && ham.every((x) => typeof x === 'string') ? ham : null;
  } catch {
    return null;
  }
}

/** Tarayıcı saklamaya izin vermezse seçim yalnız bu sayfada geçerli olur. */
export function sutunSeciminiYaz(liste: ListeAdi, secim: readonly string[] | null): void {
  try {
    if (secim) window.localStorage.setItem(anahtar(liste), JSON.stringify(secim));
    else window.localStorage.removeItem(anahtar(liste));
  } catch {
    // Saklama kapalıdır. Seçim ekranda yine çalışır.
  }
}
