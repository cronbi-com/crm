/** Aday listesinin tanımı ve adayın adresi. Ortak kurallar `ortak/kayitListesi` dosyasındadır. */
import { kayitAdresi, type KayitListesi } from '../ortak/kayitListesi';
import { adayAdimiCoz } from '../ortak/model';
import type { AdayAdimi } from '../sorgular';

export const ADAY_LISTESI: KayitListesi<AdayAdimi> = {
  tur: 'aday',
  adres: '/crm/adaylar',
  adimCoz: adayAdimiCoz,
};

export const adayAdresi = (
  kod: string,
  arama: Record<string, unknown>,
  sutun: AdayAdimi | null = null,
): string => kayitAdresi(ADAY_LISTESI, kod, arama, sutun);
