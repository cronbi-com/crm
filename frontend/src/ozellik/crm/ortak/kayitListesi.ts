/**
 * Kayıt sayfasının geldiği liste. Listenin süzgeci kaydın adresinde taşınır.
 * Böylece "sıradaki kayıt" aynı listede ilerler ve geri bağlantısı aynı listeyi açar.
 */
import { defaultStringifySearch } from '@tanstack/react-router';
import { filtreOku, siralaOku, siralaYaz } from './liste/kosul';
import { aramaMetni } from './model';
import { listeyiKoru } from './useGorunum';

type Arama = Record<string, unknown>;

export interface KayitListesi<A extends string = string> {
  /** Kaydın türü. Örnek: `aday` ya da `firsat`. */
  tur: string;
  /** Listenin adresi. Örnek: `/crm/adaylar`. */
  adres: string;
  /** Adresteki `adim` ve `sutun` değerini denetler. Adımı olmayan liste `() => null` verir. */
  adimCoz: (deger: unknown) => A | null;
}

/** Önceki ve sıradaki kaydı bulan sorgu. */
export interface KomsuSorgusu<A extends string = string> {
  adim?: A;
  ara?: string;
  kosul?: string;
  sirala?: string;
}

/** Listeye ait olan değerler. Tanınmayan değer adrese taşınmaz. */
function listeAramasi(liste: KayitListesi, arama: Arama): Arama {
  const adim = liste.adimCoz(arama.adim);
  const ara = aramaMetni(arama.ara);
  return { ...(adim ? { adim } : {}), ...(ara ? { ara } : {}), ...listeyiKoru(arama) };
}

/**
 * Kaydın adresi. `sutun`, kartın durduğu pano sütunudur.
 * Listede o sütun seçili değilse adrese ayrıca yazılır. Geri dönünce pano süzülmüş açılmaz.
 */
export function kayitAdresi<A extends string>(
  liste: KayitListesi<A>,
  kod: string,
  arama: Arama,
  sutun: A | null = null,
): string {
  const degerler = listeAramasi(liste, arama);
  const ek = sutun && sutun !== degerler.adim ? { sutun } : {};
  return `${liste.adres}/${kod}${defaultStringifySearch({ ...degerler, ...ek })}`;
}

/** Geri bağlantısının adresi: kullanıcının geldiği liste. */
export const listeAdresi = (liste: KayitListesi, arama: Arama): string =>
  `${liste.adres}${defaultStringifySearch(listeAramasi(liste, arama))}`;

export function komsuSorgusu<A extends string>(
  liste: KayitListesi<A>,
  arama: Arama,
): KomsuSorgusu<A> {
  const adim = liste.adimCoz(arama.sutun) ?? liste.adimCoz(arama.adim);
  const ara = aramaMetni(arama.ara);
  const kosul = filtreOku(arama.filtre);
  const siralar = siralaOku(arama.sirala);
  return {
    ...(adim ? { adim } : {}),
    ...(ara ? { ara } : {}),
    ...(kosul ? { kosul: JSON.stringify(kosul) } : {}),
    ...(siralar.length > 0 ? { sirala: siralaYaz(siralar) } : {}),
  };
}
