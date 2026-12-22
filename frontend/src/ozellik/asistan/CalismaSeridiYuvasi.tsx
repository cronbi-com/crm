import { useAktifAdres } from '@/uygulama/hooks/useAktifAdres';
import { CalismaSeridi } from './CalismaSeridi';

/** Kabuktaki şerit. "Asistan" sayfasında sayfa şeridi kendisi gösterir. */
export function CalismaSeridiYuvasi() {
  const { kimlik } = useAktifAdres();
  return kimlik === 'asistan' ? null : <CalismaSeridi />;
}
