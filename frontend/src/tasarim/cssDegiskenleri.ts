/**
 * Tokenlardan CSS değişkenleri üretir.
 *
 * Açık set :root üzerine yazılır. Koyu set .sp-koyu sınıfına yazılır.
 * Böylece koyu bölümün içinde aynı değişken adları koyu değerleri taşır.
 */
import {
  acikDurumRenkleri,
  bosluk,
  dokunma,
  golge,
  hareket,
  koyuDurumRenkleri,
  markaliRenkler,
  odak,
  simgeDairesi,
  yaricap,
  yazi,
  yerlesim,
  type DurumRenkleri,
  type MarkaKimligi,
  type RenkSeti,
} from './tokenlar';

export type Bolge = 'acik' | 'koyu';

export type CssDegiskenHaritasi = Record<string, string>;

/** Koyu bölümün sınıf adı. KoyuBolum bu sınıfı kullanır. */
export const KOYU_SINIF = 'sp-koyu';

/**
 * "birincilUstuMetin" yazımını "birincil-ustu-metin" yapar.
 * Rakamın önüne tire konmaz. Örneğin "baslik1" adı "--sp-yazi-baslik1" olur.
 */
export function kebab(ad: string): string {
  return ad.replace(/[A-Z]/g, (harf) => `-${harf.toLowerCase()}`);
}

const px = (deger: number): string => `${deger}px`;

function renkDegiskenleri(renkler: RenkSeti): CssDegiskenHaritasi {
  const harita: CssDegiskenHaritasi = {};
  for (const [ad, deger] of Object.entries(renkler)) {
    harita[`--sp-renk-${kebab(ad)}`] = deger;
  }
  return harita;
}

function durumDegiskenleri(durumlar: DurumRenkleri): CssDegiskenHaritasi {
  const harita: CssDegiskenHaritasi = {};
  for (const [durum, renk] of Object.entries(durumlar)) {
    harita[`--sp-durum-${durum}-zemin`] = renk.zemin;
    harita[`--sp-durum-${durum}-metin`] = renk.metin;
    harita[`--sp-durum-${durum}-ikon`] = renk.ikon;
  }
  return harita;
}

/** Bölüme bağlı olmayan değişkenler. Yalnız :root üzerine yazılır. */
function ortakDegiskenler(): CssDegiskenHaritasi {
  const harita: CssDegiskenHaritasi = {
    '--sp-yazi-aile': yazi.aile,
    '--sp-yazi-aile-kod': yazi.aileKod,
    '--sp-satir-govde': String(yazi.satirYuksekligi.govde),
    '--sp-satir-baslik': String(yazi.satirYuksekligi.baslik),
    '--sp-sayfa-kenari': px(yerlesim.sayfaKenari.telefon),
    '--sp-oge-arasi': px(yerlesim.ogeArasi.normal),
    '--sp-bolum-arasi': px(yerlesim.bolumArasi.telefon),
    '--sp-tablo-dolgu': px(yerlesim.tabloHucreDolgusu.rahat),
    '--sp-kontrol-yuksekligi': px(dokunma.kontrolYuksekligi),
    '--sp-dokunma-alani': px(dokunma.alanInce),
    '--sp-egri': hareket.egri.varsayilan,
    '--sp-egri-guclu': hareket.egri.guclu,
    '--sp-odak-kalinlik': px(odak.cizgiKalinligi),
    '--sp-odak-aralik': px(odak.cizgiAraligi),
    '--sp-golge-yuzey': golge.yuzey,
    '--sp-golge-acilir': golge.acilir,
    '--sp-golge-cizgi': golge.cizgi,
    '--sp-golge-mikro': golge.mikro,
  };
  for (const [ad, deger] of Object.entries(yazi.boyut)) {
    harita[`--sp-yazi-${kebab(ad)}`] = px(deger);
  }
  for (const [ad, deger] of Object.entries(yazi.agirlik)) {
    harita[`--sp-agirlik-${ad}`] = String(deger);
  }
  for (const [ad, deger] of Object.entries(bosluk)) {
    harita[`--sp-bosluk-${ad}`] = px(deger);
  }
  for (const [ad, deger] of Object.entries(yaricap)) {
    harita[`--sp-yaricap-${ad}`] = px(deger);
  }
  for (const [ad, deger] of Object.entries(simgeDairesi)) {
    harita[`--sp-simge-${ad}`] = px(deger);
  }
  for (const [ad, deger] of Object.entries(hareket.sure)) {
    harita[`--sp-sure-${kebab(ad)}`] = `${deger}ms`;
  }
  return harita;
}

/**
 * Bir marka ve bölge için CSS değişken haritasını üretir.
 * Açık bölge bütün değişkenleri verir. Koyu bölge yalnız renk, durum ve odak rengini verir.
 */
export function cssDegiskenleri(marka: MarkaKimligi, bolge: Bolge = 'acik'): CssDegiskenHaritasi {
  const renkler = markaliRenkler(marka)[bolge];
  const durumlar = bolge === 'acik' ? acikDurumRenkleri : koyuDurumRenkleri;
  const bolgeyeBagli: CssDegiskenHaritasi = {
    ...renkDegiskenleri(renkler),
    ...durumDegiskenleri(durumlar),
    '--sp-odak-renk': renkler.odakGosterge,
  };
  return bolge === 'acik' ? { ...bolgeyeBagli, ...ortakDegiskenler() } : bolgeyeBagli;
}

function kural(secici: string, harita: CssDegiskenHaritasi): string {
  const satirlar = Object.entries(harita).map(([ad, deger]) => `  ${ad}: ${deger};`);
  return `${secici} {\n${satirlar.join('\n')}\n}`;
}

function medya(sorgu: string, harita: CssDegiskenHaritasi): string {
  const ic = kural(':root', harita)
    .split('\n')
    .map((satir) => `  ${satir}`)
    .join('\n');
  return `@media ${sorgu} {\n${ic}\n}`;
}

/** Bütün değişkenleri içeren stil metnini üretir. TasarimSaglayici bu metni bir kez ekler. */
export function cssMetni(marka: MarkaKimligi): string {
  const sifirSure: CssDegiskenHaritasi = {};
  for (const ad of Object.keys(hareket.sure)) {
    sifirSure[`--sp-sure-${kebab(ad)}`] = '0ms';
  }
  return [
    kural(':root', cssDegiskenleri(marka, 'acik')),
    kural(`.${KOYU_SINIF}`, cssDegiskenleri(marka, 'koyu')),
    medya(`(min-width: ${yerlesim.tabletEsigi}px)`, {
      '--sp-sayfa-kenari': px(yerlesim.sayfaKenari.tablet),
    }),
    medya(`(min-width: ${yerlesim.masaustuEsigi}px)`, {
      '--sp-sayfa-kenari': px(yerlesim.sayfaKenari.masaustu),
      '--sp-bolum-arasi': px(yerlesim.bolumArasi.masaustu),
    }),
    medya('(pointer: coarse)', { '--sp-dokunma-alani': px(dokunma.alanKaba) }),
    medya('(prefers-reduced-motion: reduce)', sifirSure),
  ].join('\n\n');
}
