import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { adresiAyir } from './adres';

/**
 * Uygulama içi bağlantı. Sayfa yenilenmez. Böylece konuşma kaybolmaz.
 * Adresteki arama değerleri ayrı verilir.
 */
export function IcBaglanti({
  adres,
  children,
  className,
}: {
  adres: string;
  children: ReactNode;
  className?: string;
}) {
  const { yol, arama } = adresiAyir(adres);
  return (
    <Link to={yol} search={arama} className={className}>
      {children}
    </Link>
  );
}
