import type { AiBaglami } from './tipler';

/**
 * AI düğmesi ile kabuktaki AI katmanı arasındaki pencere olayları.
 *
 * AI düğmesi basılınca `sp:ai-eylemleri-ac` olayını yayınlar. Kabuk olayı alır ve
 * üçlü eylem çubuğunu düğmenin yanında açar. Çubuk açılınca ve kapanınca kabuk
 * `sp:ai-eylemleri-durum` olayını yayınlar. Düğme açık durumunu buna göre günceller.
 */
export const AI_EYLEMLERI_AC_OLAYI = 'sp:ai-eylemleri-ac';
export const AI_EYLEMLERI_DURUM_OLAYI = 'sp:ai-eylemleri-durum';

export interface AiEylemleriAcAyrintisi {
  /** Basılan AI düğmesi. Çubuk bu düğmenin yanında açılır. Odak kapanınca buraya döner. */
  dugme: HTMLElement;
  /** Kaydın AI bağlamı. Eylemler verilmezse üç eylemin üçü de açıktır. */
  ai: AiBaglami;
}

export interface AiEylemleriDurumAyrintisi {
  /** Çubuğu açan öğe: AI düğmesi ya da klavye kısayolunda kaydın kendisi. */
  dugme: HTMLElement;
  /** Çubuk bu öğe için açıksa doğrudur. */
  acik: boolean;
}

/**
 * Çubuğu açma olayını yayınlar. Kabuk olayı işlediyse `true` döner.
 * Kabuk yoksa (örneğin katalog örneğinde) olay işlenmez ve `false` döner.
 * Çubuk bu düğme için zaten açıksa kabuk çubuğu kapatır.
 */
export function aiEylemleriniAc(ayrinti: AiEylemleriAcAyrintisi): boolean {
  if (typeof window === 'undefined') return false;
  const olay = new CustomEvent<AiEylemleriAcAyrintisi>(AI_EYLEMLERI_AC_OLAYI, {
    detail: ayrinti,
    cancelable: true,
  });
  return !window.dispatchEvent(olay);
}

/** Çubuğun açıldığını ya da kapandığını yayınlar. Düğme açık durumunu günceller. */
export function aiEylemleriDurumu(ayrinti: AiEylemleriDurumAyrintisi): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<AiEylemleriDurumAyrintisi>(AI_EYLEMLERI_DURUM_OLAYI, { detail: ayrinti }),
  );
}
