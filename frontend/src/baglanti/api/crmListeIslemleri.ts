/**
 * CRM listelerinin filtre kuralları: hangi alan türünde hangi koşul kullanılır.
 * Filtre penceresi ve örnek API aynı tabloyu okur. Asıl denetimi sunucu yapar: `crm/liste_suzgeci.py`.
 */
import type { components } from './tipler';

export type ListeAdi = components['schemas']['CrmListeAdi'];
export type ListeAlani = components['schemas']['CrmListeAlani'];
export type AlanTuru = ListeAlani['tur'];
export type ListeKurali = components['schemas']['CrmListeKurali'];
export type ListeKuralGrubu = components['schemas']['CrmListeKuralGrubu'];
export type ListeKosulu = components['schemas']['CrmListeKosulu'];
export type Islem = ListeKurali['islem'];

export const EN_COK_KURAL = 20;
export const EN_COK_SIRA = 3;
export const METIN_EN_UZUN = 140;
export const GUN_EN_COK = 3650;
const SECENEK_EN_COK = 100;
const GUN = /^\d{4}-\d{2}-\d{2}$/;

export const DONEMLER = [
  'bugun',
  'dun',
  'yarin',
  'bu-hafta',
  'gecen-hafta',
  'gelecek-hafta',
  'bu-ay',
  'gecen-ay',
  'gelecek-ay',
] as const;
export type Donem = (typeof DONEMLER)[number];

const SAYI_ISLEMLERI: readonly Islem[] = [
  'esit',
  'esit-degil',
  'buyuk',
  'en-az',
  'kucuk',
  'en-cok',
  'arasinda',
  'bos',
  'dolu',
];

/** İlk koşul varsayılandır. Yeni kural bu koşulla açılır. */
export const ISLEMLER: Record<AlanTuru, readonly Islem[]> = {
  metin: ['icerir', 'icermez', 'esit', 'esit-degil', 'baslar', 'biter', 'bos', 'dolu'],
  sayi: SAYI_ISLEMLERI,
  tutar: SAYI_ISLEMLERI,
  tarih: ['donem', 'gunu', 'once', 'sonra', 'arasinda', 'son-gun', 'gelecek-gun', 'bos', 'dolu'],
  secim: ['biri', 'hicbiri', 'bos', 'dolu'],
  'evet-hayir': ['esit', 'bos', 'dolu'],
};

/** Değer istemeyen koşul mu? */
export const degersizMi = (islem: Islem) => islem === 'bos' || islem === 'dolu';

/** Kural mı, kural grubu mu? */
export function grupMu(oge: ListeKurali | ListeKuralGrubu): oge is ListeKuralGrubu {
  return 'kurallar' in oge;
}

export const sayiMi = (deger: unknown): deger is number =>
  typeof deger === 'number' && Number.isFinite(deger);
const gunMu = (deger: unknown): deger is string => {
  if (typeof deger !== 'string' || !GUN.test(deger)) return false;
  const gun = new Date(`${deger}T00:00:00Z`);
  return !Number.isNaN(gun.getTime()) && gun.toISOString().startsWith(deger);
};
function aralikMi(deger: unknown, uygun: (x: unknown) => boolean): boolean {
  if (!Array.isArray(deger) || deger.length !== 2 || !deger.every(uygun)) return false;
  const [bas, bit] = deger as [number | string, number | string];
  return bas <= bit;
}

/** Koşulun değeri alanın türüne uyuyor mu? Değer istemeyen koşul hep uyar. */
export function degerUygunMu(tur: AlanTuru, islem: Islem, deger: unknown): boolean {
  if (degersizMi(islem)) return true;
  switch (tur) {
    case 'metin':
      return typeof deger === 'string' && deger.trim() !== '' && deger.length <= METIN_EN_UZUN;
    case 'sayi':
    case 'tutar':
      return islem === 'arasinda' ? aralikMi(deger, sayiMi) : sayiMi(deger);
    case 'tarih':
      if (islem === 'donem') return DONEMLER.some((d) => d === deger);
      if (islem === 'son-gun' || islem === 'gelecek-gun') {
        return Number.isInteger(deger) && Number(deger) >= 1 && Number(deger) <= GUN_EN_COK;
      }
      return islem === 'arasinda' ? aralikMi(deger, gunMu) : gunMu(deger);
    case 'secim':
      return (
        Array.isArray(deger) &&
        deger.length > 0 &&
        deger.length <= SECENEK_EN_COK &&
        deger.every((x) => typeof x === 'string' && x.length <= METIN_EN_UZUN)
      );
    case 'evet-hayir':
      return typeof deger === 'boolean';
  }
}

const ALFABE = 'abcçdefgğhıijklmnoöpqrsştuüvwxyz';
const [ISARET, RAKAM, HARF, YABANCI] = [1, 2_000_000, 3_000_000, 4_000_000];

function harfSirasi(harf: string): number {
  const yer = ALFABE.indexOf(harf);
  if (yer >= 0) return HARF + yer;
  const kod = harf.codePointAt(0) ?? 0;
  if (/\s/.test(harf)) return 0;
  if (/[0-9]/.test(harf)) return RAKAM + kod;
  if (!/\p{L}/u.test(harf)) return ISARET + kod;
  // Şapkalı ve aksanlı harf kendi harfiyle aynı yerdedir: `â` ile `a` gibi.
  const yalin = ALFABE.indexOf(harf.normalize('NFD').charAt(0));
  return yalin >= 0 ? HARF + yalin : YABANCI + kod;
}

/**
 * İki metni Türkçe alfabeye göre karşılaştırır. Boşluk, işaret ve rakam harflerden önce gelir.
 * Backend'deki `bicim.tr_anahtar` aynı sırayı verir. Tarayıcının sıralaması sürüme göre değişebilir.
 */
export function trSirala(x: string, y: string): number {
  const [a, b] = [x, y].map((metin) =>
    Array.from(metin.normalize('NFC').toLocaleLowerCase('tr'), harfSirasi),
  ) as [number[], number[]];
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
    const fark = (a[i] ?? 0) - (b[i] ?? 0);
    if (fark !== 0) return fark;
  }
  return a.length - b.length;
}

/**
 * Filtrenin adreste tutabileceği en çok harf. Uygulama sunucusu istek satırında 4094 bayt kabul eder.
 * Kalan yer adresin öteki değerleri içindir.
 */
export const KOSUL_ADRES_EN_COK = 3000;
export const kosulUzunMu = (kosul: ListeKosulu): boolean =>
  encodeURIComponent(JSON.stringify(kosul)).length > KOSUL_ADRES_EN_COK;
