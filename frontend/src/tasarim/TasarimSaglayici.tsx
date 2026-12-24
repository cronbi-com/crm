/**
 * Tasarım sağlayıcı.
 *
 * Uygulamanın en dışında bir kez kullanılır.
 * Markayı ve temayı seçer, antd temasını ve Türkçe dili verir.
 * CSS değişkenlerini bir stil öğesiyle bir kez ekler.
 *
 * Tema aydınlık ya da karanlıktır. Tek başına çalışan uygulama sistemin tercihini izler.
 * Modül ev sahibi sayfayı izler. Tema değişince ekran hemen değişir, sayfa yenilenmez.
 */
import { App, ConfigProvider } from 'antd';
import trTR from 'antd/locale/tr_TR';
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { cssMetni } from './cssDegiskenleri';
import { gorunenAlaniIzle } from './gorunenAlan';
import { sayfaTemasi } from './tema';
import {
  sistemTemaKaynagi,
  temayiSil,
  temayiYaz,
  type TemaKaynagi,
  type TemaModu,
} from './temaSecimi';
import type { MarkaKimligi } from './tokenlar';

const VARSAYILAN_MARKA: MarkaKimligi = 'istoc';

const MarkaBaglami = createContext<MarkaKimligi>(VARSAYILAN_MARKA);

/** Adres adında "segika" geçerse segika, yoksa istoc döner. */
export function markaSec(hostname: string): MarkaKimligi {
  return hostname.toLowerCase().includes('segika') ? 'segika' : VARSAYILAN_MARKA;
}

const TemaBaglami = createContext<TemaModu>('aydinlik');

/** Geçerli temayı verir: "aydinlik" ya da "karanlik". */
export function useTemaModu(): TemaModu {
  return useContext(TemaBaglami);
}

/** Tek başına çalışan uygulamanın tema kaynağı: sistemin tercihi. */
const SISTEM_KAYNAGI = sistemTemaKaynagi();
const sunucudaTema = (): TemaModu => 'aydinlik';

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
  /** Temanın kaynağı. Verilmezse sistemin tercihi izlenir. Modül ev sahibini izleyen kaynağı verir. */
  temaKaynagi?: TemaKaynagi;
  /**
   * Temanın yazıldığı öğeler. Verilmezse `html` öğesidir.
   * Modül kendi kökünü ve açılır pencere katmanını verir. Böylece ev sahibinin sayfası değişmez.
   */
  temaHedefleri?: readonly Element[];
}

export function TasarimSaglayici({
  children,
  marka,
  temaKaynagi = SISTEM_KAYNAGI,
  temaHedefleri,
}: TasarimSaglayiciOzellikleri) {
  const seciliMarka = marka ?? adrestenMarka();
  const azHareket = useAzHareket();
  const mod = useSyncExternalStore(temaKaynagi.aboneOl, temaKaynagi.oku, sunucudaTema);
  const tema = useMemo(() => {
    const sayfa = sayfaTemasi(seciliMarka, mod);
    return { ...sayfa, token: { ...sayfa.token, motion: !azHareket } };
  }, [seciliMarka, mod, azHareket]);
  const stil = useMemo(() => cssMetni(seciliMarka), [seciliMarka]);

  /*
   * Tema öğelere boyamadan önce yazılır. Böylece ilk çizimde yanlış tema görünmez.
   * Tema değişince renkler hemen değişir. Eski ve yeni renk üst üste solmaz (HAREKET.md).
   */
  const hedefler = useMemo<readonly Element[]>(
    () => temaHedefleri ?? (typeof document === 'undefined' ? [] : [document.documentElement]),
    [temaHedefleri],
  );
  // Yazma ve silme ayrı iştir. Tema değişince öznitelik silinmez, yalnız değeri değişir.
  useLayoutEffect(() => temayiYaz(mod, hedefler), [mod, hedefler]);
  useLayoutEffect(() => () => temayiSil(hedefler), [hedefler]);
  // Ekran klavyesinin payı bu öğelerin içindeki alt sayfalara yazılır. Alt sayfa klavyenin üstünde kalır.
  useEffect(() => gorunenAlaniIzle(hedefler), [hedefler]);

  return (
    <MarkaBaglami.Provider value={seciliMarka}>
      <TemaBaglami.Provider value={mod}>
        {/* React 19 bu öğeyi head içine taşır ve aynı href için bir kez ekler. */}
        <style href={`sp-tasarim-${seciliMarka}`} precedence="sp-tasarim">
          {stil}
        </style>
        <ConfigProvider locale={trTR} theme={tema}>
          <App component={false}>{children}</App>
        </ConfigProvider>
      </TemaBaglami.Provider>
    </MarkaBaglami.Provider>
  );
}
