import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

/** Hücrenin bağlantısı. Uygulamanın kendi adresi sayfa yenilenmeden açılır. `tel:` ve `mailto:` dışarı gider. */
export function HucreBaglantisi({
  adres,
  className,
  tiklandi,
  children,
}: {
  adres: string;
  className?: string;
  /** `tel:` ve `mailto:` bağlantısına basılınca çalışır. Bağlantıyı engellemez. */
  tiklandi?: (() => void) | undefined;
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
    <a href={adres} className={className} onClick={tiklandi}>
      {children}
    </a>
  );
}
