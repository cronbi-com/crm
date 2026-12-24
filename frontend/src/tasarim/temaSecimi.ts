/**
 * Tema seçimi: aydınlık ya da karanlık.
 *
 * Karar iki yerden gelir:
 * - Uygulama tek başına çalışırken sistemin tercihi geçerlidir (`prefers-color-scheme`).
 * - Uygulama bir ev sahibi sayfanın içinde modül olarak çalışırken ev sahibi geçerlidir.
 *   Ev sahibi karanlık temada `html` öğesine `dark` sınıfını koyar.
 *
 * Karar değişince tema hemen değişir. Sayfa yenilenmez.
 * Seçim `data-sp-tema` özniteliğiyle öğelere yazılır. CSS değişkenleri bu özniteliğe bakar.
 * Kaynağı dinleyen ve öğelere yazan yer `TasarimSaglayici` parçasıdır.
 */
import { TEMA_OZNITELIGI } from './cssDegiskenleri';
import type { TemaModu } from './tokenlar';

export { TEMA_OZNITELIGI };
export type { TemaModu };

/** Ev sahibinin karanlık temada `html` öğesine koyduğu sınıf. */
export const EV_SAHIBI_KARANLIK_SINIFI = 'dark';

const KARANLIK_SORGUSU = '(prefers-color-scheme: dark)';

/**
 * Temanın kaynağı. `oku` şimdiki temayı verir.
 * `aboneOl` değişimi bildirir ve aboneliği kapatan işlevi döndürür.
 */
export interface TemaKaynagi {
  oku(): TemaModu;
  aboneOl(bildir: () => void): () => void;
}

/** Sistemin tercihini izleyen kaynak. Tarayıcı dışında aydınlık döner. */
export function sistemTemaKaynagi(pencere?: Window): TemaKaynagi {
  const hedef = pencere ?? (typeof window === 'undefined' ? undefined : window);
  const sorgu = () =>
    hedef && typeof hedef.matchMedia === 'function' ? hedef.matchMedia(KARANLIK_SORGUSU) : null;
  return {
    oku: () => (sorgu()?.matches ? 'karanlik' : 'aydinlik'),
    aboneOl(bildir) {
      const liste = sorgu();
      if (!liste || typeof liste.addEventListener !== 'function') return () => undefined;
      liste.addEventListener('change', bildir);
      return () => liste.removeEventListener('change', bildir);
    },
  };
}

/**
 * Ev sahibi sayfayı izleyen kaynak. `html` öğesinde `dark` sınıfı varsa tema karanlıktır.
 * Sınıf değişince kaynak hemen bildirir.
 */
export function evSahibiTemaKaynagi(belge: Document): TemaKaynagi {
  const kok = belge.documentElement;
  const karanlikMi = () => kok.classList.contains(EV_SAHIBI_KARANLIK_SINIFI);
  return {
    oku: () => (karanlikMi() ? 'karanlik' : 'aydinlik'),
    aboneOl(bildir) {
      const Izleyici = belge.defaultView?.MutationObserver ?? globalThis.MutationObserver;
      if (typeof Izleyici !== 'function') return () => undefined;
      let onceki = karanlikMi();
      const izleyici = new Izleyici(() => {
        const simdi = karanlikMi();
        if (simdi === onceki) return;
        onceki = simdi;
        bildir();
      });
      izleyici.observe(kok, { attributes: true, attributeFilter: ['class'] });
      return () => izleyici.disconnect();
    },
  };
}

/**
 * Tema değişirken öğelerde duran işaret. `temel.css` bu işaret varken bütün geçişleri kapatır.
 * Böylece eski ve yeni renk üst üste solmaz, ekran yeni temaya tek karede geçer (HAREKET.md).
 */
export const TEMA_DEGISIM_OZNITELIGI = 'data-sp-tema-degisiyor';

/**
 * Temayı verilen öğelere yazar. Öznitelik CSS değişkenlerini seçer.
 * `color-scheme` satır içi yazılır. Böylece ev sahibinin kuralı modülün kaydırma çubuğunu
 * ve tarayıcı denetimlerini yanlış temada bırakamaz.
 * Öğe başka bir temadaysa geçişler iki kare boyunca kapatılır.
 */
export function temayiYaz(mod: TemaModu, hedefler: readonly Element[]): void {
  const degisenler: Element[] = [];
  for (const hedef of hedefler) {
    const onceki = hedef.getAttribute(TEMA_OZNITELIGI);
    if (onceki !== null && onceki !== mod) {
      hedef.setAttribute(TEMA_DEGISIM_OZNITELIGI, '');
      degisenler.push(hedef);
    }
    hedef.setAttribute(TEMA_OZNITELIGI, mod);
    if ('style' in hedef) {
      (hedef as HTMLElement).style.colorScheme = mod === 'karanlik' ? 'dark' : 'light';
    }
  }
  if (degisenler.length === 0) return;
  const birak = () => {
    for (const hedef of degisenler) hedef.removeAttribute(TEMA_DEGISIM_OZNITELIGI);
  };
  // Yeni renkler bir karede boyanır. İşaret ondan sonraki karede kalkar.
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => requestAnimationFrame(birak));
  } else {
    birak();
  }
}

/** Temayı öğelerden siler. */
export function temayiSil(hedefler: readonly Element[]): void {
  for (const hedef of hedefler) {
    hedef.removeAttribute(TEMA_OZNITELIGI);
    hedef.removeAttribute(TEMA_DEGISIM_OZNITELIGI);
    if ('style' in hedef) (hedef as HTMLElement).style.colorScheme = '';
  }
}
