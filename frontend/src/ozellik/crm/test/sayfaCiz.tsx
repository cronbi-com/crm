import type { ComponentType } from 'react';
import type { Rol } from '@/baglanti/oturum';
import { hookCiz } from './hookCiz';

/** Bir sayfayı yönlendirici, sorgu istemcisi ve sahte oturumla çizer. Örnek API aynı rolle cevap verir. */
export function sayfaCiz(Sayfa: ComponentType, rol: Rol, rota: string, yol: string) {
  return hookCiz(() => null, rol, rota, yol, undefined, Sayfa);
}
