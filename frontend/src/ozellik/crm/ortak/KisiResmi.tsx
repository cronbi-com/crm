import { useState } from 'react';
import stiller from './KisiResmi.module.css';

/** Adın baş harfleri: ilk ve son kelimenin ilk harfi. Örnek: "Seda Özdemir" için "SÖ". */
export function basHarfler(ad: string): string {
  const kelimeler = ad.trim().split(/\s+/).filter(Boolean);
  if (kelimeler.length === 0) return '';
  const ilk = kelimeler[0];
  const son = kelimeler.length > 1 ? kelimeler[kelimeler.length - 1] : '';
  return [ilk, son]
    .map((kelime) => Array.from(kelime)[0] ?? '')
    .join('')
    .toLocaleUpperCase('tr');
}

export interface KisiResmiOzellikleri {
  ad: string;
  /** Profil resminin adresi. Backend verir. Boşsa baş harfler çizilir. */
  resim: string | null;
}

/**
 * Kişinin yuvarlak profil resmi. Resim yoksa ya da açılmazsa adın baş harfleri çizilir.
 * Resim süstür. Kişinin adını yanındaki yazı söyler.
 */
export function KisiResmi({ ad, resim }: KisiResmiOzellikleri) {
  // Açılmayan adres saklanır. Adres değişirse yeni resim yeniden denenir.
  const [acilmayan, setAcilmayan] = useState<string | null>(null);
  if (resim && resim !== acilmayan) {
    return (
      <img
        className={stiller.resim}
        src={resim}
        alt=""
        decoding="async"
        onError={() => setAcilmayan(resim)}
      />
    );
  }
  return (
    <span className={stiller.harfler} aria-hidden="true">
      {basHarfler(ad)}
    </span>
  );
}
