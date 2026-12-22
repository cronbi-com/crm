/**
 * Koşul kurucunun saf modeli.
 *
 * Desteklenen JSONLogic biçimi dardır:
 * - tek karşılaştırma: `{"<=": [{"var": "ad"}, 120]}`,
 * - ya da tek düzey `and` veya `or` içinde karşılaştırma listesi.
 * İç içe grup ve başka işlem desteklenmez. Bu durumda model `null` olur.
 * Bu dosya komisyon hesabı yapmaz. Yalnız ekran için koşulu okur ve yazar.
 */
import i18next from 'i18next';

export interface KosulDegiskeni {
  ad: string;
  etiket: string;
  tur: 'secim' | 'sayi' | 'tutar';
  birim?: string;
  secenekler?: Record<string, string>;
}

export type Islec = '==' | '!=' | '<' | '<=' | '>' | '>=';

export interface KosulSatiri {
  degisken: string;
  islec: Islec;
  deger: string | number | null;
}

export interface KosulModeli {
  baglac: 'and' | 'or';
  satirlar: KosulSatiri[];
}

export const TUM_ISLECLER: readonly Islec[] = ['==', '!=', '<', '<=', '>', '>='];
const SECIM_ISLECLERI: readonly Islec[] = ['==', '!='];
const DEGISKEN_TURLERI = ['secim', 'sayi', 'tutar'] as const;

function nesneMi(deger: unknown): deger is Record<string, unknown> {
  return typeof deger === 'object' && deger !== null && !Array.isArray(deger);
}

function islecMi(deger: string): deger is Islec {
  return (TUM_ISLECLER as readonly string[]).includes(deger);
}

/** Alan türüne uyan karşılaştırmaları verir. */
export function islecleriSec(tur: KosulDegiskeni['tur']): Islec[] {
  return [...(tur === 'secim' ? SECIM_ISLECLERI : TUM_ISLECLER)];
}

function degiskenOku(oge: unknown): KosulDegiskeni | null {
  if (!nesneMi(oge)) return null;
  const { ad, etiket, tur, birim, secenekler } = oge;
  if (typeof ad !== 'string' || ad === '' || typeof etiket !== 'string') return null;
  if (!(DEGISKEN_TURLERI as readonly unknown[]).includes(tur)) return null;
  const degisken: KosulDegiskeni = { ad, etiket, tur: tur as KosulDegiskeni['tur'] };
  if (typeof birim === 'string' && birim !== '') degisken.birim = birim;
  if (nesneMi(secenekler)) {
    const temiz: Record<string, string> = {};
    for (const [anahtar, yazi] of Object.entries(secenekler)) {
      if (typeof yazi === 'string') temiz[anahtar] = yazi;
    }
    degisken.secenekler = temiz;
  }
  return degisken;
}

/** Koşul şemasındaki `x-degiskenler` listesini güvenle okur. Bozuk öğeleri atlar. */
export function degiskenleriOku(kosulSemasi: unknown): KosulDegiskeni[] {
  if (!nesneMi(kosulSemasi)) return [];
  const liste = kosulSemasi['x-degiskenler'];
  if (!Array.isArray(liste)) return [];
  return liste.map(degiskenOku).filter((d): d is KosulDegiskeni => d !== null);
}

/** Alanın koşul kurucuyla düzenlenip düzenlenmeyeceğini söyler. */
export function jsonLogicDuzenleyiciMi(alanSemasi: unknown): boolean {
  return nesneMi(alanSemasi) && alanSemasi['x-duzenleyici'] === 'jsonlogic';
}

function tekAnahtar(deger: unknown): [string, unknown] | null {
  if (!nesneMi(deger)) return null;
  const girdiler = Object.entries(deger);
  const [ilk] = girdiler;
  return girdiler.length === 1 && ilk ? ilk : null;
}

function satirOku(ifade: unknown): KosulSatiri | null {
  const girdi = tekAnahtar(ifade);
  if (!girdi) return null;
  const [islec, islenenler] = girdi;
  if (!islecMi(islec) || !Array.isArray(islenenler) || islenenler.length !== 2) return null;
  const [sol, sag] = islenenler as [unknown, unknown];
  const degiskenGirdisi = tekAnahtar(sol);
  if (!degiskenGirdisi || degiskenGirdisi[0] !== 'var' || typeof degiskenGirdisi[1] !== 'string') {
    return null;
  }
  const sayiMi = typeof sag === 'number' && Number.isFinite(sag);
  if (!sayiMi && typeof sag !== 'string' && sag !== null) return null;
  return { degisken: degiskenGirdisi[1], islec, deger: sag as string | number | null };
}

/** JSONLogic değerini modele çevirir. Desteklenmeyen biçimde `null` verir. */
export function jsonLogictenModel(jsonLogic: unknown): KosulModeli | null {
  const girdi = tekAnahtar(jsonLogic);
  if (!girdi) return null;
  const [anahtar, icerik] = girdi;
  if (anahtar === 'and' || anahtar === 'or') {
    if (!Array.isArray(icerik)) return null;
    const satirlar: KosulSatiri[] = [];
    for (const oge of icerik) {
      const satir = satirOku(oge);
      if (!satir) return null;
      satirlar.push(satir);
    }
    return { baglac: anahtar, satirlar };
  }
  const satir = satirOku(jsonLogic);
  return satir ? { baglac: 'and', satirlar: [satir] } : null;
}

function satirYaz(satir: KosulSatiri): Record<string, unknown> {
  return { [satir.islec]: [{ var: satir.degisken }, satir.deger] };
}

/** Modeli JSONLogic olarak yazar. Tek satırda ve/veya sarmalı kullanmaz. */
export function modeldenJsonLogic(model: KosulModeli): Record<string, unknown> {
  const [tek] = model.satirlar;
  if (model.satirlar.length === 1 && tek) {
    return satirYaz(tek);
  }
  return { [model.baglac]: model.satirlar.map(satirYaz) };
}

/** Modeldeki eksikleri düz Türkçe cümlelerle verir. Boş liste hata yok demektir. */
export function modelHatalari(model: KosulModeli, degiskenler: KosulDegiskeni[]): string[] {
  const t = i18next.t.bind(i18next);
  if (model.satirlar.length === 0) {
    return [t('yonetim-turler:kosul.hata.kosulYok')];
  }
  const hatalar: string[] = [];
  model.satirlar.forEach((satir, konum) => {
    const sira = konum + 1;
    const degisken = degiskenler.find((d) => d.ad === satir.degisken);
    if (!degisken) {
      hatalar.push(t('yonetim-turler:kosul.hata.bilinmeyenAlan', { sira }));
      return;
    }
    if (!islecleriSec(degisken.tur).includes(satir.islec)) {
      hatalar.push(t('yonetim-turler:kosul.hata.uymayanIslec', { sira }));
      return;
    }
    if (satir.deger === null || satir.deger === '') {
      hatalar.push(t('yonetim-turler:kosul.hata.bosDeger', { sira }));
      return;
    }
    const listeDisi =
      degisken.tur === 'secim'
        ? !Object.hasOwn(degisken.secenekler ?? {}, String(satir.deger))
        : typeof satir.deger !== 'number';
    if (listeDisi) {
      hatalar.push(t('yonetim-turler:kosul.hata.listeDisi', { sira }));
    }
  });
  return hatalar;
}

const DESTEKLENMIYOR = Symbol('desteklenmiyor');
type Sonuc = unknown;

function esitMi(a: unknown, b: unknown): boolean {
  if (a === null || a === undefined || b === null || b === undefined) {
    return (a ?? null) === (b ?? null);
  }
  if (typeof a === 'number' || typeof b === 'number') {
    return Number(a) === Number(b);
  }
  return String(a) === String(b);
}

function sirala(a: unknown, b: unknown, karsilastir: (x: number, y: number) => boolean): boolean {
  if (a === null || a === undefined || b === null || b === undefined || a === '' || b === '') {
    return false;
  }
  const x = Number(a);
  const y = Number(b);
  return Number.isFinite(x) && Number.isFinite(y) && karsilastir(x, y);
}

function degerlendir(ifade: unknown, ornek: Record<string, unknown>): Sonuc {
  if (Array.isArray(ifade)) return DESTEKLENMIYOR;
  if (!nesneMi(ifade)) return ifade;
  const girdi = tekAnahtar(ifade);
  if (!girdi) return DESTEKLENMIYOR;
  const [islem, icerik] = girdi;
  if (islem === 'var') {
    return typeof icerik === 'string' ? (ornek[icerik] ?? null) : DESTEKLENMIYOR;
  }
  if (!Array.isArray(icerik)) return DESTEKLENMIYOR;
  const degerler: unknown[] = [];
  for (const oge of icerik) {
    const deger = degerlendir(oge, ornek);
    if (deger === DESTEKLENMIYOR) return DESTEKLENMIYOR;
    degerler.push(deger);
  }
  if (islem === 'and') return degerler.every(Boolean);
  if (islem === 'or') return degerler.some(Boolean);
  if (!islecMi(islem) || degerler.length !== 2) return DESTEKLENMIYOR;
  const [a, b] = degerler;
  switch (islem) {
    case '==':
      return esitMi(a, b);
    case '!=':
      return !esitMi(a, b);
    case '<':
      return sirala(a, b, (x, y) => x < y);
    case '<=':
      return sirala(a, b, (x, y) => x <= y);
    case '>':
      return sirala(a, b, (x, y) => x > y);
    case '>=':
      return sirala(a, b, (x, y) => x >= y);
  }
}

/**
 * Koşulu örnek değerlerle dener. Yalnız önizleme içindir.
 * Desteklenen işlemler: and, or, var ve altı karşılaştırma. Başkası için `null` verir.
 */
export function kosuluDene(jsonLogic: unknown, ornek: Record<string, unknown>): boolean | null {
  if (!nesneMi(jsonLogic)) return null;
  const sonuc = degerlendir(jsonLogic, ornek);
  return sonuc === DESTEKLENMIYOR ? null : Boolean(sonuc);
}
