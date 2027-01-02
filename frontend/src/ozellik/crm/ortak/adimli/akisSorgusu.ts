/** Açık adımın adresteki adı. `adim` sorgusu listede kaydın durum süzgecidir, burada kullanılmaz. */
export const AKIS_SORGUSU = 'akis';

/** Adresteki adımı çıkarır. Başka kayda geçen kişi orada ilk adımdan başlar. */
export function akissiz(arama: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(arama).filter(([ad]) => ad !== AKIS_SORGUSU));
}
