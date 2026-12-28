/**
 * Randevu saatlerinin örnek kuralları. Aynı kurallar backend'de `crm/randevu.py` dosyasındadır.
 *
 * Saatler adayın sorumlusuna göre hesaplanır. Örnek API'de sorumlunun takvimi yoktur.
 * Bu yüzden yalnız sorumlunun öbür adaylarındaki randevular saati doldurur.
 */
import { SIMDI } from './crmDestekVeri';

export interface RandevuKaydi {
  aday_kodu: string;
  sahip_kodu: string;
  tarih: string;
  saat: string;
  /** Tür yoksa kayıt demo ya da kurulum randevusudur. */
  tur?: 'arama' | 'ziyaret';
  /** Ziyaretin açtığı görev. */
  gorev?: string;
}

/** Temsilci 08:00 ile 20:00 arasında randevu verir. Saatler yarım saatte birdir. */
const SAATLER = Array.from(
  { length: 25 },
  (_, i) => `${String(8 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`,
);
const YARIM_SAAT = 30;
const dakika = (saat: string) => Number(saat.slice(0, 2)) * 60 + Number(saat.slice(3));

export const saatGectiMi = (tarih: string, saat: string) => `${tarih}T${saat}` < SIMDI.slice(0, 16);

export function saatDoluMu(
  randevular: readonly RandevuKaydi[],
  aday: { kod: string; sahip_kodu: string },
  tarih: string,
  saat: string,
): boolean {
  return randevular.some(
    (r) =>
      r.sahip_kodu === aday.sahip_kodu &&
      // Adayın kendi demo ya da kurulum randevusu sayılmaz. Randevu yakın bir saate taşınabilir.
      (r.aday_kodu !== aday.kod || r.tur !== undefined) &&
      r.tarih === tarih &&
      Math.abs(dakika(r.saat) - dakika(saat)) < YARIM_SAAT,
  );
}

export function bosSaatler(
  randevular: readonly RandevuKaydi[],
  aday: { kod: string; sahip_kodu: string },
  tarih: string,
): string[] {
  return SAATLER.filter((s) => !saatGectiMi(tarih, s) && !saatDoluMu(randevular, aday, tarih, s));
}
