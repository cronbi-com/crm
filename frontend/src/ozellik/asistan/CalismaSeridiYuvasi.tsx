import { surenIslerGorunurMu } from '@/uygulama/adresler';
import { useAktifAdres } from '@/uygulama/hooks/useAktifAdres';
import { CalismaSeridi } from './CalismaSeridi';

/**
 * Kabuktaki şerit. Hangi ekranda görüneceğini adres tablosu söyler.
 * "Asistan" sayfası şeridi kendi içinde gösterir.
 */
export function CalismaSeridiYuvasi() {
  const { kimlik } = useAktifAdres();
  return surenIslerGorunurMu(kimlik) ? <CalismaSeridi /> : null;
}
