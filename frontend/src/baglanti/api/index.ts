import type { components } from './tipler';

export { api, ApiHatasi, API_KOKU, csrfAyarla, istemciOlustur } from './istemci';
export type { ApiIstemcisi } from './istemci';
export { ORNEK_VERI_ETKIN, ORNEK_VERI_BASLIGI } from './ornekVeri';
export { sorguAnahtari } from './sorgular';
export type { components, operations, paths } from './tipler';

/** Sözleşmedeki bir şemanın tipi. Örnek: `Sema<'HakedisSatiri'>`. */
export type Sema<Ad extends keyof components['schemas']> = components['schemas'][Ad];
