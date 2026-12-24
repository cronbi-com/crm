import { ORNEK_VERI_ETKIN, type Sema } from '@/baglanti/api';
import { UCLU_EYLEMLER, type AiBaglami, type AiUretim } from '@/katalog/ai';

/**
 * İki sayfanın yapay zekâ bağlamı.
 *
 * Yapay zekâ düğmesi yalnız sunucunun açıklayabildiği kayıtta çizilir. Kaydı sunucu verir.
 * Örneğin karar, ay kapanışı, ödeme talebi ve hakediş ayı açıklanabilir.
 * Kayıt yoksa düğme çizilmez. Böylece ekran cevap veremeyeceği bir eylem sunmaz.
 * Verinin kaynağı dürüstçe söylenir: örnek veri "örnek", sunucunun hesabı "kural" olarak işaretlenir.
 */
export const VERI_URETIMI: AiUretim = ORNEK_VERI_ETKIN ? 'ornek' : 'kural';

/** Sunucunun verdiği açıklanabilir kayıttan AI bağlamı kurar. Kayıt yoksa `undefined` döner. */
export function kayitAi(
  kayit: Sema<'AciklamaHedefi'> | null | undefined,
  konu: string,
): AiBaglami | undefined {
  if (!kayit) return undefined;
  return {
    nesne: { tur: kayit.nesne, kimlik: kayit.kimlik },
    konu,
    uretim: VERI_URETIMI,
    eylemler: UCLU_EYLEMLER,
  };
}
