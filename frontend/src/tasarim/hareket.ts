import { hareket } from './tokenlar';

/**
 * Hareketin JavaScript tarafı. CSS `--sp-sure-*` değişkenlerini kullanır, kod bu dosyayı kullanır.
 * İkisi de aynı tokenlardan beslenir. Kural ve kalıplar `docs/tasarim/HAREKET.md` dosyasındadır.
 */
export type SureAdi = keyof typeof hareket.sure;

const AZ_HAREKET_SORGUSU = '(prefers-reduced-motion: reduce)';

/** Kullanıcı az hareket istiyorsa true döner. Tarayıcı dışında false döner. */
export function azHareketMi(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(AZ_HAREKET_SORGUSU).matches;
}

/**
 * Bir hareketin süresini milisaniye olarak verir. Az hareket tercihinde 0 verir.
 * Kod bir hareketin bitmesini beklerken bu süreyi kullanır. Sabit sayı yazılmaz.
 */
export function hareketSuresi(ad: SureAdi): number {
  return azHareketMi() ? 0 : hareket.sure[ad];
}
