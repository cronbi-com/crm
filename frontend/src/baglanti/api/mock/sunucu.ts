/**
 * Testler için örnek API sunucusu (msw/node).
 *
 * Kullanım: `sunucu.listen()` testlerden önce, `sunucu.resetHandlers()` her testten sonra,
 * `sunucu.close()` en sonda çağrılır.
 */
import { setupServer } from 'msw/node';
import { isleyiciler } from './isleyiciler';

export const sunucu = setupServer(...isleyiciler);
