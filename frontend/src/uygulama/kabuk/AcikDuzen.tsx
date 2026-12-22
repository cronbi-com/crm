import type { ReactNode } from 'react';
import stiller from './AcikDuzen.module.css';

/** Giriş ve hata ekranları için menüsüz, ortalanmış düzen. */
export function AcikDuzen({ children }: { children: ReactNode }) {
  return (
    <main id="ana-icerik" tabIndex={-1} className={stiller.kok}>
      <div className={stiller.icerik}>{children}</div>
    </main>
  );
}
