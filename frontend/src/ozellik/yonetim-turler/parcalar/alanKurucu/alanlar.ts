/**
 * Alan kurucunun saf işlevleri.
 *
 * İşletme sahibi tür alanlarını satır satır kurar. Bu dosya satırları
 * JSON Schema (draft 2020-12) belgesine çevirir. Ortak formu bu şemadan çizilir.
 * Burada ekran kodu yoktur. Bütün işlevler yeni liste döndürür.
 */
import type { JsonSema } from '@/katalog/semaForm';

/** Alan kurucudaki alan türleri. */
export type AlanTuru = 'metin' | 'eposta' | 'sayi' | 'tamSayi' | 'tarih' | 'evetHayir' | 'secenek';

export const ALAN_TURLERI: readonly AlanTuru[] = [
  'metin',
  'eposta',
  'sayi',
  'tamSayi',
  'tarih',
  'evetHayir',
  'secenek',
];

export interface SecenekTaslagi {
  /** Yalnız ekranın kullandığı yerel kimlik. Şemaya yazılmaz. */
  kimlik: string;
  etiket: string;
}

export interface AlanTaslagi {
  /** Yalnız ekranın kullandığı yerel kimlik. Şemaya yazılmaz. */
  kimlik: string;
  baslik: string;
  tur: AlanTuru;
  zorunlu: boolean;
  aciklama: string;
  /** Yalnız seçenek listesi türünde kullanılır. */
  secenekler: SecenekTaslagi[];
}

/** Üretilen şema. Kök belge `$schema` anahtarını da taşır. */
export type TurAlanSemasi = JsonSema & { $schema: string };

export const SEMA_SURUMU = 'https://json-schema.org/draft/2020-12/schema';

/** Kimliklerin tek kaynağı. Form hata olunca bu kimliklere odaklanır. */
export const alanKimligi = {
  baslik: (k: string) => `alan-${k}-baslik`,
  tur: (k: string) => `alan-${k}-tur`,
  zorunlu: (k: string) => `alan-${k}-zorunlu`,
  aciklama: (k: string) => `alan-${k}-aciklama`,
  secenekler: (k: string) => `alan-${k}-secenekler`,
  secenek: (k: string, s: string) => `alan-${k}-secenek-${s}`,
  yukari: (k: string) => `alan-${k}-yukari`,
  asagi: (k: string) => `alan-${k}-asagi`,
};

export function bosAlan(kimlik: string): AlanTaslagi {
  return { kimlik, baslik: '', tur: 'metin', zorunlu: false, aciklama: '', secenekler: [] };
}

export function alanEkle(alanlar: AlanTaslagi[], kimlik: string): AlanTaslagi[] {
  return [...alanlar, bosAlan(kimlik)];
}

export function alanSil(alanlar: AlanTaslagi[], kimlik: string): AlanTaslagi[] {
  return alanlar.filter((a) => a.kimlik !== kimlik);
}

export function alanGuncelle(
  alanlar: AlanTaslagi[],
  kimlik: string,
  yama: Partial<Omit<AlanTaslagi, 'kimlik' | 'secenekler'>>,
): AlanTaslagi[] {
  return alanlar.map((a) => (a.kimlik === kimlik ? { ...a, ...yama } : a));
}

/** Alanı bir sıra yukarı (-1) ya da aşağı (1) taşır. Uçtaki alan taşınmaz. */
export function alanTasi(alanlar: AlanTaslagi[], kimlik: string, yon: -1 | 1): AlanTaslagi[] {
  const yer = alanlar.findIndex((a) => a.kimlik === kimlik);
  const hedef = yer + yon;
  if (yer < 0 || hedef < 0 || hedef >= alanlar.length) return alanlar;
  const yeni = [...alanlar];
  const [tasinan] = yeni.splice(yer, 1);
  if (tasinan) yeni.splice(hedef, 0, tasinan);
  return yeni;
}

function seceneklerGuncelle(
  alanlar: AlanTaslagi[],
  kimlik: string,
  degistir: (secenekler: SecenekTaslagi[]) => SecenekTaslagi[],
): AlanTaslagi[] {
  return alanlar.map((a) =>
    a.kimlik === kimlik ? { ...a, secenekler: degistir(a.secenekler) } : a,
  );
}

export function secenekEkle(
  alanlar: AlanTaslagi[],
  alanKimligi: string,
  kimlik: string,
): AlanTaslagi[] {
  return seceneklerGuncelle(alanlar, alanKimligi, (s) => [...s, { kimlik, etiket: '' }]);
}

export function secenekSil(
  alanlar: AlanTaslagi[],
  alanKimligi: string,
  kimlik: string,
): AlanTaslagi[] {
  return seceneklerGuncelle(alanlar, alanKimligi, (s) => s.filter((x) => x.kimlik !== kimlik));
}

export function secenekGuncelle(
  alanlar: AlanTaslagi[],
  alanKimligi: string,
  kimlik: string,
  etiket: string,
): AlanTaslagi[] {
  return seceneklerGuncelle(alanlar, alanKimligi, (s) =>
    s.map((x) => (x.kimlik === kimlik ? { ...x, etiket } : x)),
  );
}

const TURKCE_HARFLER: Record<string, string> = {
  ç: 'c',
  Ç: 'c',
  ğ: 'g',
  Ğ: 'g',
  ı: 'i',
  I: 'i',
  İ: 'i',
  ö: 'o',
  Ö: 'o',
  ş: 's',
  Ş: 's',
  ü: 'u',
  Ü: 'u',
};

/** Başlıktan ASCII kısa ad üretir: "Sosyal medya hesabı" → "sosyal_medya_hesabi". */
export function kisaAd(baslik: string): string {
  const ad = baslik
    .replace(/[çÇğĞıIİöÖşŞüÜ]/g, (harf) => TURKCE_HARFLER[harf] ?? harf)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return ad || 'alan';
}

/** Aynı kısa ad ikinci kez gelirse sonuna `_2`, `_3` ekler. */
function tekilAdUretici(): (baslik: string) => string {
  const kullanilan = new Set<string>();
  return (baslik) => {
    const temel = kisaAd(baslik);
    let ad = temel;
    for (let ek = 2; kullanilan.has(ad); ek += 1) ad = `${temel}_${ek}`;
    kullanilan.add(ad);
    return ad;
  };
}

function alanSemasi(alan: AlanTaslagi, sira: number): JsonSema {
  const baslik = alan.baslik.trim();
  const aciklama = alan.aciklama.trim();
  const ortak: JsonSema = {
    title: baslik,
    ...(aciklama ? { description: aciklama } : {}),
  };
  let tur: JsonSema;
  switch (alan.tur) {
    case 'eposta':
      tur = { type: 'string', format: 'email' };
      break;
    case 'sayi':
      tur = { type: 'number' };
      break;
    case 'tamSayi':
      tur = { type: 'integer' };
      break;
    case 'tarih':
      tur = { type: 'string', format: 'date' };
      break;
    case 'evetHayir':
      tur = { type: 'boolean' };
      break;
    case 'secenek': {
      const secenekAdi = tekilAdUretici();
      const etiketler: Record<string, string> = {};
      const degerler = alan.secenekler.map((s) => {
        const etiket = s.etiket.trim();
        const ad = secenekAdi(etiket);
        etiketler[ad] = etiket;
        return ad;
      });
      return { type: 'string', ...ortak, enum: degerler, 'x-etiketler': etiketler, 'x-sira': sira };
    }
    default:
      tur = { type: 'string' };
  }
  return { ...tur, ...ortak, 'x-sira': sira };
}

/** Alan satırlarından tür alanlarının JSON Schema belgesini üretir. */
export function alanlardanSema(alanlar: readonly AlanTaslagi[], baslik: string): TurAlanSemasi {
  const alanAdi = tekilAdUretici();
  const ozellikler: Record<string, JsonSema> = {};
  const zorunlu: string[] = [];
  alanlar.forEach((alan, yer) => {
    const ad = alanAdi(alan.baslik);
    ozellikler[ad] = alanSemasi(alan, yer + 1);
    if (alan.zorunlu) zorunlu.push(ad);
  });
  return {
    $schema: SEMA_SURUMU,
    type: 'object',
    title: baslik,
    properties: ozellikler,
    required: zorunlu,
  };
}
