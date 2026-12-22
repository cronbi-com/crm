import { useSyncExternalStore } from 'react';

/**
 * Klavye odak modu.
 * Mod kapalı başlar. Yalnız Tab ve Shift+Tab modu açar.
 * pointerdown ve touchstart modu kapatır. Diğer tuşlar modu değiştirmez.
 * Mod açıkken `<html data-klavye="acik">` olur. Odak hiçbir zaman kaldırılmaz.
 */

export const KLAVYE_OZNITELIGI = 'data-klavye';
const ACIK = 'acik';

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
    const tusaBasildi = (olay: KeyboardEvent) => {
      if (olay.key === 'Tab') moduAyarla(belge, true);
    };
    const isaretciKullanildi = () => moduAyarla(belge, false);
    const secenek: AddEventListenerOptions = { capture: true, passive: true };

    belge.addEventListener('keydown', tusaBasildi, true);
    belge.addEventListener('pointerdown', isaretciKullanildi, secenek);
    belge.addEventListener('touchstart', isaretciKullanildi, secenek);
    moduAyarla(belge, false);

    kayitlar.set(belge, {
      sayac: 1,
      kaldir: () => {
        belge.removeEventListener('keydown', tusaBasildi, true);
        belge.removeEventListener('pointerdown', isaretciKullanildi, secenek);
        belge.removeEventListener('touchstart', isaretciKullanildi, secenek);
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

const anlikDeger = () => klavyeModu;
const sunucuDegeri = () => false;

/** Klavye odak modu açıksa true verir. */
export function useKlavyeModu(): boolean {
  return useSyncExternalStore(abone, anlikDeger, sunucuDegeri);
}
