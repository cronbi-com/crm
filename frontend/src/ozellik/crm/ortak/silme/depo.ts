/**
 * Silme penceresinin, satır penceresinin ve silme bildiriminin tek durumu.
 *
 * Silme her listeden ve her sayfadan başlar. Pencere ise bir tanedir ve `SilmeYuzeyi` onu çizer.
 * Böylece yüzlerce kart kendi penceresini taşımaz ve onay her yerde aynıdır.
 */
import { useSyncExternalStore } from 'react';
import type { SilinenTuru, SilmeIstegi } from './sorgular';

export interface SilinecekKayit extends SilmeIstegi {
  /** Kullanıcının tanıdığı ad. Notta ve görüşmede metnin kendisidir. */
  ad: string;
  /** Kaydın kendi sayfasındayken silinirse açılacak adres. Verilmezse türün listesidir. */
  donus?: string;
}

/** Telefonda listedeki satırın iki işi. */
export interface SatirIsi {
  ad: string;
  duzenle: (() => void) | null;
  /** Kayıt düzenlenemiyorsa nedeni ve kaydın sayfası. */
  engel: { neden: string; sayfa: string | null } | null;
  sil: SilinecekKayit | null;
}

export interface SilmeBildirimi {
  tur: SilinenTuru;
  ad: string;
  /** Geri almanın kodu. Eski sunucu göndermez, o zaman geri alma düğmesi çizilmez. */
  silinenKod: string | null;
  /** Bildirimin durduğu sayfa. Kullanıcı başka sayfaya geçince bildirim gider. */
  yol: string;
}

interface Durum {
  silinecek: SilinecekKayit | null;
  silmeAcik: boolean;
  satir: SatirIsi | null;
  satirAcik: boolean;
  bildirim: SilmeBildirimi | null;
}

const BOS: Durum = {
  silinecek: null,
  silmeAcik: false,
  satir: null,
  satirAcik: false,
  bildirim: null,
};

let durum = BOS;
const dinleyenler = new Set<() => void>();

function yaz(degisen: Partial<Durum>) {
  durum = { ...durum, ...degisen };
  for (const haber of dinleyenler) haber();
}

function dinle(haber: () => void) {
  dinleyenler.add(haber);
  return () => {
    dinleyenler.delete(haber);
  };
}

export const useSilmeDurumu = (): Durum => useSyncExternalStore(dinle, () => durum);

/**
 * Telefonda satır penceresini açan düğme. Silme penceresi satır penceresinin içinden açılır.
 * Satır penceresi kapanınca içindeki düğme kaybolur. Odak bu yüzden buraya döner.
 */
let satiriAcan: HTMLElement | null = null;

export function satiriAcanaOdaklan() {
  if (satiriAcan?.isConnected) satiriAcan.focus();
  satiriAcan = null;
}

/** Silme onayını açar. Hiçbir şey silmez. */
export function silmeIste(silinecek: SilinecekKayit) {
  if (!durum.satirAcik) satiriAcan = null;
  yaz({ silinecek, silmeAcik: true, satirAcik: false, bildirim: null });
}

/** Pencere kapanırken içeriği durur. Böylece yazı kapanış sırasında kaybolmaz. */
export const silmeyiKapat = () => yaz({ silmeAcik: false });

/** Açan düğme olaydan gelir. Safari basılan düğmeye odak vermez. */
export function satirAc(satir: SatirIsi, acan: HTMLElement) {
  satiriAcan = acan;
  yaz({ satir, satirAcik: true });
}
export const satiriKapat = () => yaz({ satirAcik: false });

export const bildir = (bildirim: SilmeBildirimi) => yaz({ bildirim });

/** Sayfa değişince açık pencereler kapanır. Bildirimi silmeyi yapan kanca kaldırır. */
export const pencereleriKapat = () => yaz({ silmeAcik: false, satirAcik: false });

export const bildirimiKapat = () => yaz({ bildirim: null });
