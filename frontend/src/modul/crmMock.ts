/**
 * Modülün örnek veri yanıtlayıcısı.
 *
 * Bu dosya yalnız önizleme derlemesinde ayrı bir parça (chunk) olarak çıkar.
 * Dosya adındaki "Mock" bilerek seçildi. Yönetim panelinin `check:no-mock` kapısı
 * `...Mock...-<özet>.js` adlı parçaları arar. Önizleme derlemesi yanlışlıkla yayına girerse kapı durdurur.
 *
 * Servis çalışanı (service worker) kullanılmaz. İstek sayfanın içinde yanıtlanır.
 * Böylece ev sahibinin kendi istekleri etkilenmez ve kaldırılacak bir çalışan kalmaz.
 */
import { getResponse, isPassthroughResponse } from 'msw';
import { isleyiciler } from '@/baglanti/api/mock/isleyiciler';

/** İsteği örnek işleyicilere sorar. İşleyici yoksa `undefined` döner. */
export async function ornekYanit(istek: Request): Promise<Response | undefined> {
  const yanit = await getResponse(isleyiciler, istek);
  if (!yanit || isPassthroughResponse(yanit)) return undefined;
  return yanit;
}
