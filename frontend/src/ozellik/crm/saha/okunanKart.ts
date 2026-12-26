/** Kartvizitten okunan bilgilerin forma yazılma kuralları. */
import type { Sema } from '@/baglanti/api';
import type { Alanlar, Taslak } from '@/baglanti/saha';

type Kartvizit = Sema<'YzKartvizit'>;
/** Formun alanı ile karttan okunan değeri. */
export type Oneriler = Record<string, string>;

const AD_EN_COK = 100;
const metin = (d: unknown): string => (typeof d === 'string' ? d : '');

/** Kartın alanlarını formun alanlarına çevirir. İlk adımda yazılan numara ya da e-posta burada yoktur. */
export function karttanOneriler(
  kart: Kartvizit,
  iletisim: Taslak['iletisim'],
): { oneriler: Oneriler; kontrol: string[] } {
  const adSoyad = [kart.ad, kart.soyad].filter(Boolean).join(' ');
  const uzun = adSoyad.length > AD_EN_COK;
  const telefonla = iletisim === 'telefon';
  const hepsi: Oneriler = {
    ad: uzun ? '' : adSoyad,
    kurum_adi: kart.kurum,
    unvan: kart.unvan,
    ...(telefonla ? { eposta: kart.eposta } : { telefon: kart.telefonlar[0] ?? '' }),
  };
  const sorunlu = new Set(kart.kontrol);
  const kontrol = [
    ...(uzun || sorunlu.has('ad') || sorunlu.has('soyad') ? ['ad'] : []),
    ...(sorunlu.has('kurum') ? ['kurum_adi'] : []),
    ...(sorunlu.has('unvan') ? ['unvan'] : []),
    ...(telefonla && sorunlu.has('eposta') ? ['eposta'] : []),
    ...(!telefonla && sorunlu.has('telefonlar') ? ['telefon'] : []),
  ];
  return { oneriler: Object.fromEntries(Object.entries(hepsi).filter(([, d]) => d)), kontrol };
}

/** Formda yeri olmayan bilgi. Kişi isterse nota ekler. */
export const kartEki = ({ adres, site }: Kartvizit): string =>
  [adres, site].filter(Boolean).join('\n');

/** Önceki kartvizitten gelen ve kişinin dokunmadığı değerleri siler. İki kartın bilgisi karışmaz. */
export function eskiOkumayiSil({ kart, okunan }: Taslak): Alanlar {
  return Object.fromEntries(
    Object.entries(kart).map(([ad, d]) => [ad, okunan?.[ad] && okunan[ad] === d ? '' : d]),
  );
}

/**
 * Yalnız boş alana yazar. Kişinin yazdığı değerin üzerine yazılmaz.
 * İmlecin durduğu alana da yazılmaz: kişi o an yazmaya başlıyor olabilir. O alan `kalan` içinde döner.
 */
export function bosAlanlaraYaz(
  kart: Alanlar,
  oneriler: Oneriler,
  odaktaki: string | null,
): { kart: Alanlar; yazilan: Oneriler; kalan: Oneriler } {
  const yazilan: Oneriler = {};
  const kalan: Oneriler = {};
  for (const [ad, deger] of Object.entries(oneriler)) {
    if (metin(kart[ad]).trim() !== '') continue;
    if (ad === odaktaki) kalan[ad] = deger;
    else yazilan[ad] = deger;
  }
  return { kart: { ...kart, ...yazilan }, yazilan, kalan };
}

export type AlanIsareti = 'okundu' | 'kontrol' | null;

/** Alanın altındaki işaret. Kişi değeri değiştirince işaret kalkar. */
export function alanIsareti(
  taslak: Pick<Taslak, 'kart' | 'okunan' | 'kontrol'>,
  ad: string,
): AlanIsareti {
  const deger = metin(taslak.kart[ad]);
  const okunan = taslak.okunan?.[ad];
  const kisininDegil = deger === '' || deger === okunan;
  if (taslak.kontrol?.includes(ad) && kisininDegil) return 'kontrol';
  return okunan !== undefined && deger === okunan ? 'okundu' : null;
}
