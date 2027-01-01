import { useSyncExternalStore } from 'react';
import { CUBUK, kaydirmaPayiniKaldir, kaydirmaPayiniYaz, odaktaGetir } from './kaydirmaPayi';

/**
 * Klavye odak modu.
 * Mod kapalı başlar. Yalnız Tab ve Shift+Tab modu açar.
 * pointerdown ve touchstart modu kapatır. Diğer tuşlar modu değiştirmez.
 * Mod açıkken `<html data-klavye="acik">` olur. Odak hiçbir zaman kaldırılmaz.
 *
 * Mod açıkken odaklanan öğe ekrana getirilir. Tarayıcı kısmen görünen öğeyi her zaman
 * kaydırmaz (WebKit, metin girdisi). Odak çizgisi öğenin altındadır ve o zaman görünmez.
 * Öğe en yakın kenara gelir. Zaten görünen öğe yerinden oynamaz.
 * Çizgi için bırakılan boşluk `odak.css` içindeki `scroll-margin` değeridir.
 * Kabuğun çubukları için bırakılan yer `kaydirmaPayi.ts` içinde ölçülür.
 * Pay yalnız öğe ekrana getirilirken yazılıdır. Kalıcı pay çubuğun içindeki denetimi zıplatır.
 */

export const KLAVYE_OZNITELIGI = 'data-klavye';
/** Panelin içinde çalışan modülün kökü ve açılır katmanı (`src/modul/stil.ts` ile aynı adlar). */
const MODUL_KOKU = '.sp-crm-modulu';
const MODUL_ALANI = '.sp-crm-modulu, .sp-crm-modulu-katman';
const ACIK = 'acik';
/** Çizim gelmezse (arka plandaki sekme) kök kaydırma payı bu süre sonunda kalkar, milisaniye. */
const PAY_SURESI = 250;

type Dinleyici = () => void;

let klavyeModu = false;
const dinleyiciler = new Set<Dinleyici>();

function moduAyarla(belge: Document, acik: boolean): void {
  if (acik) {
    belge.documentElement.setAttribute(KLAVYE_OZNITELIGI, ACIK);
  } else {
    belge.documentElement.removeAttribute(KLAVYE_OZNITELIGI);
  }
  if (klavyeModu === acik) return;
  klavyeModu = acik;
  for (const dinleyici of dinleyiciler) dinleyici();
}

interface Kayit {
  sayac: number;
  kaldir: () => void;
}

const kayitlar = new WeakMap<Document, Kayit>();

/**
 * Odak modunu belgeye bağlar. Aynı belge için yeniden çağrılırsa dinleyici eklemez.
 * Dönen işlev bağlantıyı bırakır. Son bağlantı bırakılınca dinleyiciler kalkar.
 */
export function odakModunuBaslat(belge: Document = document): () => void {
  const mevcut = kayitlar.get(belge);
  if (mevcut) {
    mevcut.sayac += 1;
  } else {
    const ekranYuksekligi = () => belge.defaultView?.innerHeight ?? 0;
    const modulIcinde = () => belge.querySelector(MODUL_KOKU) !== null;
    const pencere = belge.defaultView;
    /** Payın kalkmasını bekleyen iş. Yeni odak gelirse iptal edilir. */
    let bekleyen: { kare: number; sure: number } | undefined;
    const bekleyeniIptalEt = () => {
      if (!bekleyen) return;
      pencere?.cancelAnimationFrame(bekleyen.kare);
      pencere?.clearTimeout(bekleyen.sure);
      bekleyen = undefined;
    };
    /**
     * Payı tarayıcının kendi kaydırmasından sonra kaldırır: iki çizim sonra.
     * Sekme arka plandaysa çizim gelmez. O zaman süre dolunca kaldırılır.
     */
    const payiSonraBirak = () => {
      if (!pencere) {
        kaydirmaPayiniKaldir(belge);
        return;
      }
      const birak = () => {
        bekleyeniIptalEt();
        kaydirmaPayiniKaldir(belge);
      };
      const kayit = { kare: 0, sure: pencere.setTimeout(birak, PAY_SURESI) };
      kayit.kare = pencere.requestAnimationFrame(() => {
        kayit.kare = pencere.requestAnimationFrame(birak);
      });
      bekleyen = kayit;
    };
    const tusaBasildi = (olay: KeyboardEvent) => {
      if (olay.key !== 'Tab') return;
      moduAyarla(belge, true);
    };
    const isaretciKullanildi = () => moduAyarla(belge, false);
    const odakGeldi = (olay: FocusEvent) => {
      if (!klavyeModu) return;
      const hedef = olay.target;
      if (!(hedef instanceof Element)) return;
      // Modül panelin belgesinde çalışır. Panelin kendi öğelerine dokunulmaz.
      if (modulIcinde() && !hedef.closest(MODUL_ALANI)) return;
      const yukseklik = ekranYuksekligi();
      if (modulIcinde()) {
        odaktaGetir(hedef, yukseklik);
        return;
      }
      /*
       * Kök kaydırma payı kalıcı değildir. Kalıcı pay çubuğun içindeki denetimi zıplatır:
       * denetim payın içinde durur, tarayıcı onu dışarı taşımak ister ama çubuk sayfayla gelir.
       * Örneğin çekmece kapanınca odak üst satırdaki düğmeye döner ve sayfa yüzlerce piksel kayar.
       *
       * Tarayıcılar odak olayını ve kendi kaydırmasını farklı sırada yapar:
       * - Chromium önce kaydırır, sonra olayı verir. Pay o anda yazılı olmamalıdır.
       * - WebKit önce olayı verir, sonra kaydırır. Çubuktaki denetimde pay burada kaldırılır.
       *   Sayfadaki öğede pay tarayıcının kaydırması bitene kadar durur. WebKit bu kaydırmayı
       *   olaydan birkaç milisaniye sonra, bir sonraki çizimden önce yapar (ölçüm: 5 ms).
       *   Pay bu yüzden iki çizim sonra kalkar.
       * Pay her seferinde gerçek çubuktan ölçülür. Ekran dönünce eski ölçü kalmaz.
       */
      bekleyeniIptalEt();
      if (hedef.closest(CUBUK)) {
        kaydirmaPayiniKaldir(belge);
        return;
      }
      kaydirmaPayiniYaz(belge, yukseklik);
      odaktaGetir(hedef, yukseklik);
      payiSonraBirak();
    };
    /*
     * Safari tıklanan düğmeye odak vermez. Pencere kapanınca odak açan düğmeye dönemez.
     * Bu yüzden düğme odağı, tıklama işlenmeden önce burada alır. Diğer tarayıcılarda odak zaten oradadır.
     * Basmayı kendisi yöneten düğme (örneğin yazı kutusunu temizleyen) odağı bilerek almaz.
     */
    let basilan: Element | null = null;
    const dugmeyeBasildi = (olay: MouseEvent) => {
      const dugme = olay.target instanceof Element ? olay.target.closest('button') : null;
      const bizim = dugme && (!modulIcinde() || dugme.closest(MODUL_ALANI));
      basilan = bizim && !olay.defaultPrevented ? dugme : null;
    };
    const dugmeTiklandi = (olay: MouseEvent) => {
      const dugme = olay.target instanceof Element ? olay.target.closest('button') : null;
      if (dugme && dugme === basilan && belge.activeElement !== dugme) {
        dugme.focus({ preventScroll: true });
      }
      basilan = null;
    };
    const secenek: AddEventListenerOptions = { capture: true, passive: true };

    belge.addEventListener('keydown', tusaBasildi, true);
    belge.addEventListener('pointerdown', isaretciKullanildi, secenek);
    belge.addEventListener('touchstart', isaretciKullanildi, secenek);
    belge.addEventListener('focusin', odakGeldi, secenek);
    // Basma, sayfanın kendi dinleyicilerinden sonra okunur. Düğmenin basmayı yönetip yönetmediği o zaman bellidir.
    pencere?.addEventListener('mousedown', dugmeyeBasildi);
    belge.addEventListener('click', dugmeTiklandi, true);
    moduAyarla(belge, false);

    kayitlar.set(belge, {
      sayac: 1,
      kaldir: () => {
        belge.removeEventListener('keydown', tusaBasildi, true);
        belge.removeEventListener('pointerdown', isaretciKullanildi, secenek);
        belge.removeEventListener('touchstart', isaretciKullanildi, secenek);
        belge.removeEventListener('focusin', odakGeldi, secenek);
        pencere?.removeEventListener('mousedown', dugmeyeBasildi);
        belge.removeEventListener('click', dugmeTiklandi, true);
        bekleyeniIptalEt();
        kaydirmaPayiniKaldir(belge);
        moduAyarla(belge, false);
      },
    });
  }

  let birakildi = false;
  return () => {
    if (birakildi) return;
    birakildi = true;
    const kayit = kayitlar.get(belge);
    if (!kayit) return;
    kayit.sayac -= 1;
    if (kayit.sayac === 0) {
      kayit.kaldir();
      kayitlar.delete(belge);
    }
  };
}

function abone(dinleyici: Dinleyici): () => void {
  dinleyiciler.add(dinleyici);
  return () => {
    dinleyiciler.delete(dinleyici);
  };
}

/** Klavye odak modunun o anki değeri. Bileşen dışında kullanılır, değişimi izlemez. */
export const klavyeModuAcikMi = (): boolean => klavyeModu;
const sunucuDegeri = () => false;

/** Klavye odak modu açıksa true verir. */
export function useKlavyeModu(): boolean {
  return useSyncExternalStore(abone, klavyeModuAcikMi, sunucuDegeri);
}
