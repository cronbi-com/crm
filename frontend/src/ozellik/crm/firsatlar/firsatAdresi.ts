/** Fırsat listesinin tanımı ve fırsatın adresi. Ortak kurallar `ortak/kayitListesi` dosyasındadır. */
import { AKIS_SORGUSU } from '../ortak/adimli/akisSorgusu';
import { kayitAdresi, type KayitListesi } from '../ortak/kayitListesi';
import type { AsamaKodu } from '../sorgular';

const ASAMALAR: readonly AsamaKodu[] = ['gorusme', 'teklif', 'pazarlik', 'kazanildi', 'kaybedildi'];

export const FIRSAT_LISTESI: KayitListesi<AsamaKodu> = {
  tur: 'firsat',
  adres: '/crm/firsatlar',
  adimCoz: (deger) => ASAMALAR.find((a) => a === deger) ?? null,
};

/** `sutun`, kartın durduğu pano sütunudur. Panodan açılan fırsatta geçiş o sütunda kalır. */
export const firsatAdresi = (
  kod: string,
  arama: Record<string, unknown>,
  sutun: AsamaKodu | null = null,
): string => kayitAdresi(FIRSAT_LISTESI, kod, arama, sutun);

/** Teklif sayfasından dönülen yer. Kişi fırsatta kaldığı işe, "Teklif" adımına döner. */
export const teklifAdimiAdresi = (firsatKodu: string) =>
  `/crm/firsatlar/${firsatKodu}?${AKIS_SORGUSU}=teklif`;
