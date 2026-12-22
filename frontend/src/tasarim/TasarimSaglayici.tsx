/**
 * Tasarım sağlayıcı.
 *
 * Uygulamanın en dışında bir kez kullanılır.
 * Markayı seçer, antd açık temasını ve Türkçe dili verir.
 * CSS değişkenlerini bir stil öğesiyle bir kez ekler.
 */
import { App, ConfigProvider } from 'antd';
import trTR from 'antd/locale/tr_TR';
import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { cssMetni } from './cssDegiskenleri';
import { acikTema } from './tema';
import type { MarkaKimligi } from './tokenlar';

const VARSAYILAN_MARKA: MarkaKimligi = 'istoc';

const MarkaBaglami = createContext<MarkaKimligi>(VARSAYILAN_MARKA);

/** Adres adında "segika" geçerse segika, yoksa istoc döner. */
export function markaSec(hostname: string): MarkaKimligi {
  return hostname.toLowerCase().includes('segika') ? 'segika' : VARSAYILAN_MARKA;
}

/** Geçerli markayı verir. */
export function useMarka(): MarkaKimligi {
  return useContext(MarkaBaglami);
}

const AZ_HAREKET_SORGUSU = '(prefers-reduced-motion: reduce)';

function azHareketAboneOl(bildir: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) {
    return () => undefined;
  }
  const sorgu = window.matchMedia(AZ_HAREKET_SORGUSU);
  sorgu.addEventListener('change', bildir);
  return () => sorgu.removeEventListener('change', bildir);
}

function azHareketIstenirMi(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) {
    return false;
  }
  return window.matchMedia(AZ_HAREKET_SORGUSU).matches;
}

/** Kullanıcı az hareket istiyorsa true döner. */
export function useAzHareket(): boolean {
  return useSyncExternalStore(azHareketAboneOl, azHareketIstenirMi, () => false);
}

function adrestenMarka(): MarkaKimligi {
  return typeof window === 'undefined' ? VARSAYILAN_MARKA : markaSec(window.location.hostname);
}

export interface TasarimSaglayiciOzellikleri {
  children: ReactNode;
  /** Verilmezse marka adresten seçilir. */
  marka?: MarkaKimligi;
}

export function TasarimSaglayici({ children, marka }: TasarimSaglayiciOzellikleri) {
  const seciliMarka = marka ?? adrestenMarka();
  const azHareket = useAzHareket();
  const tema = useMemo(() => {
    const acik = acikTema(seciliMarka);
    return { ...acik, token: { ...acik.token, motion: !azHareket } };
  }, [seciliMarka, azHareket]);
  const stil = useMemo(() => cssMetni(seciliMarka), [seciliMarka]);

  return (
    <MarkaBaglami.Provider value={seciliMarka}>
      {/* React 19 bu öğeyi head içine taşır ve aynı href için bir kez ekler. */}
      <style href={`sp-tasarim-${seciliMarka}`} precedence="sp-tasarim">
        {stil}
      </style>
      <ConfigProvider locale={trTR} theme={tema}>
        <App component={false}>{children}</App>
      </ConfigProvider>
    </MarkaBaglami.Provider>
  );
}
