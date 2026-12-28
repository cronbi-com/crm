import type { Sema } from '@/baglanti/api';

export type Yuz = Sema<'CrmKartYuzu'>;

/** Kartın bir yüzü: sunucudaki dosyanın kodu ya da bu cihazda bekleyen fotoğrafın kendisi. */
export interface KartFotosu {
  yuz: Yuz;
  kod: string;
  /** Fotoğraf daha gitmedi, bu cihazda duruyor. */
  yerel?: boolean;
}

export interface Kart {
  /** İki yüzde aynı olan kimlik. */
  kimlik: string;
  /** Karttaki kişinin adı. Kişi yazılmadıysa boştur. */
  ad: string;
  yuzler: readonly KartFotosu[];
}

export const sunucuKartlari = (kartlar: readonly Sema<'CrmKartvizit'>[] | undefined): Kart[] =>
  (kartlar ?? []).map(({ kimlik, kisi, yuzler }) => ({ kimlik, ad: kisi?.ad ?? '', yuzler }));

export const yuzu = (kart: Kart | undefined, yuz: Yuz): KartFotosu | undefined =>
  kart?.yuzler.find((y) => y.yuz === yuz);

export const digerYuz = (yuz: Yuz): Yuz => (yuz === 'on' ? 'arka' : 'on');

export const EN_AZ_OLCEK = 1;
export const EN_COK_OLCEK = 5;
/** Çift dokunuşun ve düğmenin verdiği ilk büyütme. Kartvizitin küçük yazısı bu ölçekte okunur. */
export const DOKUNUS_OLCEGI = 2.5;
export const ADIM = 1.5;

export const sinirla = (olcek: number): number =>
  Math.min(EN_COK_OLCEK, Math.max(EN_AZ_OLCEK, olcek));

/** Parmakların altındaki nokta yerinde kalsın diye yeni kaydırma yerini verir. */
export const yeniKaydirma = (kaydirma: number, odak: number, oran: number): number =>
  Math.max(0, (kaydirma + odak) * oran - odak);
