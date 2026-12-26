/**
 * Aday sayfasının geldiği liste. Listenin süzgeci adayın adresinde taşınır.
 * Böylece "Sıradaki aday" aynı listede ilerler ve geri bağlantısı aynı listeyi açar.
 */
import { defaultStringifySearch } from '@tanstack/react-router';
import { filtreOku, siralaOku, siralaYaz } from '../ortak/liste/kosul';
import { adayAdimiCoz, aramaMetni } from '../ortak/model';
import { listeyiKoru } from '../ortak/useGorunum';
import type { AdayAdimi, AdayListesiSorgusu } from '../sorgular';

const LISTE_ADRESI = '/crm/adaylar';
type Arama = Record<string, unknown>;

/** Listeye ait olan değerler. Tanınmayan değer adrese taşınmaz. */
function listeAramasi(arama: Arama): Arama {
  const adim = adayAdimiCoz(arama.adim);
  const ara = aramaMetni(arama.ara);
  return { ...(adim ? { adim } : {}), ...(ara ? { ara } : {}), ...listeyiKoru(arama) };
}

/**
 * Adayın adresi. `sutun`, kartın durduğu pano sütunudur.
 * Listede o sütun seçili değilse adrese ayrıca yazılır. Geri dönünce pano süzülmüş açılmaz.
 */
export function adayAdresi(kod: string, arama: Arama, sutun: AdayAdimi | null = null): string {
  const liste = listeAramasi(arama);
  const ek = sutun && sutun !== liste.adim ? { sutun } : {};
  return `${LISTE_ADRESI}/${kod}${defaultStringifySearch({ ...liste, ...ek })}`;
}

/** Geri bağlantısının adresi: kullanıcının geldiği liste. */
export const listeAdresi = (arama: Arama): string =>
  `${LISTE_ADRESI}${defaultStringifySearch(listeAramasi(arama))}`;

/** Önceki ve sıradaki adayı bulan sorgu. */
export function komsuSorgusu(arama: Arama): AdayListesiSorgusu {
  const adim = adayAdimiCoz(arama.sutun) ?? adayAdimiCoz(arama.adim);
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
