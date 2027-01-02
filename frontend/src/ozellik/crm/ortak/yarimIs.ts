/**
 * Yarım iş: kaydedilmemiş yazı ya da seçim. Yazı ekrandaki parçayla birlikte durur.
 * Parçayı kaldırabilen yüzey, parçanın ne zaman yerinde kaldığını burada söyler.
 * `AyrilmaSorusu` bu bilgiyle yalnız yazı gerçekten gidecekse sorar.
 */
import { useSearch } from '@tanstack/react-router';
import { createContext, useCallback, useMemo, useState } from 'react';
import { akissiz } from './adimli/akisSorgusu';
import { adresAnahtari } from './useSayfalama';

export interface Yer {
  pathname: string;
  search: object;
}

export interface YarimIsYuzeyi {
  /** Kaydın yarım işi başladı ya da bitti. */
  bildir: (kod: string, yarim: boolean) => void;
  /** Adres değişince kayıt ekranda kalır mı? */
  kalirMi: (kod: string, simdiki: Yer, sonraki: Yer) => boolean;
}

/** Yüzey yoksa kayıt kendi sayfasındadır ve sayfa değişmedikçe yerinde kalır. */
export const YarimIsBaglami = createContext<YarimIsYuzeyi | null>(null);

const deger = (yer: Yer, ad: string) => (yer.search as Record<string, unknown>)[ad];

/** "Liste ve ayrıntı" görünümünde süzgeç yalnız listeyi değiştirir. Başka kayıt ve görünüm yazıyı siler. */
const listedeKalir: YarimIsYuzeyi['kalirMi'] = (kod, simdiki, sonraki) => {
  if (simdiki.pathname !== sonraki.pathname) return false;
  if (deger(simdiki, 'gorunum') !== deger(sonraki, 'gorunum')) return false;
  const secili = deger(sonraki, 'secili');
  return secili === undefined || secili === kod;
};

/**
 * Listesi yarım işli kaydı tutmayan "Liste ve ayrıntı" görünümü için kural.
 * Yazı yalnız aynı kaydın adımı değişince kalır. Seçim ya da süzgeç değişirse kişiye sorulur.
 */
export const yalnizAdimDegisir: YarimIsYuzeyi['kalirMi'] = (kod, simdiki, sonraki) => {
  const secili = deger(sonraki, 'secili');
  if (simdiki.pathname !== sonraki.pathname) return false;
  if (secili !== kod && secili !== deger(simdiki, 'secili')) return false;
  const gerisi = (yer: Yer) =>
    JSON.stringify({ ...akissiz(yer.search as Record<string, unknown>), secili: undefined });
  return gerisi(simdiki) === gerisi(sonraki);
};

/**
 * Yarım işi olan kayıt, liste süzülürken ekranda tutulur. Kayıt yeni listede olmasa da kalır.
 * İş kaydedilince kayıt hemen kaybolmaz. Liste yeniden değişince ya da başka kayıt seçilince bırakılır.
 */
export function useTutulanKayit(acik: boolean): { tutulan: string | null; yuzey: YarimIsYuzeyi } {
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const anahtar = adresAnahtari(arama);
  const [kayit, setKayit] = useState<{ kod: string; yarim: boolean; anahtar: string } | null>(null);

  let guncel = kayit;
  if (guncel?.yarim && guncel.anahtar !== anahtar) guncel = { ...guncel, anahtar };
  if (guncel && !guncel.yarim) {
    const baskasi = arama.secili !== undefined && arama.secili !== guncel.kod;
    if (!acik || baskasi || guncel.anahtar !== anahtar) guncel = null;
  }
  if (guncel !== kayit) setKayit(guncel);

  const bildir = useCallback(
    (kod: string, yarim: boolean) =>
      setKayit((onceki) => {
        // Anahtarı çizim doldurur.
        if (yarim) return { kod, yarim, anahtar: '' };
        return onceki?.kod === kod ? { ...onceki, yarim } : onceki;
      }),
    [],
  );
  const yuzey = useMemo(() => ({ bildir, kalirMi: listedeKalir }), [bildir]);
  return { tutulan: acik ? (guncel?.kod ?? null) : null, yuzey };
}

/** Karttan açılan pencere listenin içindedir. Listenin adresi değişirse pencere de gider. */
export const listeDurur = (_kod: string, simdiki: Yer, sonraki: Yer) =>
  simdiki.pathname === sonraki.pathname &&
  JSON.stringify(simdiki.search) === JSON.stringify(sonraki.search);
