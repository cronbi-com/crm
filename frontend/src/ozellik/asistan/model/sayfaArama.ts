import { ADRESLER } from '@/uygulama/adresler';

/**
 * "Ara" kipi. Sayfaları adına ve sorusuna göre bulur.
 * Bu arama asistana gitmez. Yalnız adres tablosunu ve çeviri metinlerini okur.
 */
export interface SayfaSonucu {
  kimlik: string;
  baslik: string;
  soru: string;
  yol: string;
}

export interface AramaSecenegi {
  /** Sahip, muhasebe ya da operasyon ise doğrudur. Ortak yönetim sayfalarını görmez. */
  personel: boolean;
  /** `$ay` parametresi bu ayla dolar. */
  ay: string;
  cevir: (anahtar: string) => string;
}

const EN_COK = 8;

/** Adı değişen sayfanın eski adı. Eski adı yazan kişi de sayfayı bulur. Sonuçta yeni ad yazar. */
const ESKI_ADLAR: Readonly<Record<string, string>> = { dashboard: 'Dashboard' };

/** Küçük harfe çevirir ve Türkçe harfleri sadeleştirir. "Ödeme" ile "odeme" eşleşir. */
export function sadelestir(metin: string): string {
  return metin
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .trim();
}

export function sayfalariAra(sorgu: string, secenek: AramaSecenegi): SayfaSonucu[] {
  const aranan = sadelestir(sorgu);
  if (!aranan) return [];
  const sonuclar: SayfaSonucu[] = [];
  for (const adres of ADRESLER) {
    if (adres.acik) continue;
    if (adres.bolum === 'yonetim' && !secenek.personel) continue;
    const yol = adres.yol.replace('$ay', secenek.ay);
    if (yol.includes('$')) continue;
    const baslik = secenek.cevir(`${adres.ozellik}:rotalar.${adres.kimlik}.baslik`);
    const soru = secenek.cevir(`${adres.ozellik}:rotalar.${adres.kimlik}.soru`);
    if (sadelestir(`${baslik} ${soru} ${ESKI_ADLAR[adres.kimlik] ?? ''}`).includes(aranan)) {
      sonuclar.push({ kimlik: adres.kimlik, baslik, soru, yol });
    }
  }
  return sonuclar.slice(0, EN_COK);
}
