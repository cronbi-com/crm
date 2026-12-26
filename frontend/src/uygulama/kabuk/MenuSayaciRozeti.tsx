import type { MenuSayaci } from './gezinme';
import stiller from './MenuSayaciRozeti.module.css';

/**
 * Okunmamış sayısının rozeti. Bir düğme değildir, bağlantının ya da düğmenin parçasıdır.
 * Sayı CSS ile çizilir. Ekran okuyucu sayıyı öğenin adından cümleyle okur, ikinci kez okumaz.
 */
export function MenuSayaciRozeti({
  sayac,
  kosede = false,
}: {
  sayac: MenuSayaci | undefined;
  /** Rozet simgenin köşesinde durur. Verilmezse satırın sonunda durur. */
  kosede?: boolean;
}) {
  if (!sayac) return null;
  return (
    <span
      className={stiller.rozet}
      data-menu-sayaci={sayac.metin}
      data-yer={kosede ? 'kose' : undefined}
      aria-hidden="true"
    />
  );
}
