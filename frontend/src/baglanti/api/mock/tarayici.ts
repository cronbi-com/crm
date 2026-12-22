/**
 * Tarayıcıda örnek API'yi başlatır.
 *
 * Uygulama bu dosyayı yalnız `ORNEK_VERI_ETKIN` doğruysa dinamik olarak yükler.
 * Böylece örnek veri gerçek derlemenin ana paketine girmez.
 */
import { setupWorker } from 'msw/browser';
import { ornekVeriyiCanliTut } from './canliTutma';
import { isleyiciler } from './isleyiciler';

export const calisan = setupWorker(...isleyiciler);

export async function ornekVeriyiBaslat(): Promise<void> {
  await calisan.start({
    onUnhandledFrame: 'bypass',
    quiet: true,
    serviceWorker: { url: `${import.meta.env.BASE_URL}mockServiceWorker.js` },
  });
  // Tarayıcı çalışanı durdurursa sayfa kendini çalışana yeniden tanıtır.
  ornekVeriyiCanliTut();
}
