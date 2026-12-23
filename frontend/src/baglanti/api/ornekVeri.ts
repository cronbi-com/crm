import { CRM_KIPI } from '../kip';

/**
 * Örnek veri anahtarı.
 *
 * Gerçek sunucu gelene kadar API örnek veriden (MSW) gelir. Ekran bu durumda
 * "Örnek veri" etiketini gösterir. `VITE_ORNEK_VERI=kapali` örnek veriyi kapatır.
 */
export const ORNEK_VERI_ETKIN: boolean = !CRM_KIPI && import.meta.env.VITE_ORNEK_VERI !== 'kapali';

/** Sunucunun örnek veri yanıtlarına eklediği başlık. Değeri `1` olur. */
export const ORNEK_VERI_BASLIGI = 'X-Ornek-Veri';
