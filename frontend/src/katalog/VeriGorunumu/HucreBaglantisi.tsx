import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

/** Hücrenin bağlantısı. Uygulamanın kendi adresi sayfa yenilenmeden açılır. `tel:` ve `mailto:` dışarı gider. */
export function HucreBaglantisi({
  adres,
  className,
  children,
}: {
  adres: string;
  className?: string;
  children: ReactNode;
}) {
  if (adres.startsWith('/')) {
    return (
      <Link to={adres} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <a href={adres} className={className}>
      {children}
    </a>
  );
}
