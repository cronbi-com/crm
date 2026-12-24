import { Link, useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import type { BaglantiModeli } from './baglanti';

export interface SayfaLinkiOzellikleri {
  baglanti: BaglantiModeli;
  className?: string;
  children: ReactNode;
}

/**
 * Sunucunun verdiği sayfa bağlantısı. Yolu yönlendirici kurar.
 * Böylece aynı bağlantı ana uygulamada ve yönetim panelinin içinde doğru adrese gider.
 */
export function SayfaLinki({ baglanti, className, children }: SayfaLinkiOzellikleri) {
  return (
    <Link
      to={baglanti.yol}
      params={baglanti.parametreler}
      search={baglanti.arama}
      className={className}
    >
      {children}
    </Link>
  );
}

/** Düğmenin açacağı sayfaya giden işlevi verir. */
export function useSayfayaGit(): (baglanti: BaglantiModeli) => void {
  const navigate = useNavigate();
  return (baglanti) =>
    void navigate({ to: baglanti.yol, params: baglanti.parametreler, search: baglanti.arama });
}
