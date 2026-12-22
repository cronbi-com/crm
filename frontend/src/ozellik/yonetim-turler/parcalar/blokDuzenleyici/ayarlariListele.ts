/**
 * Bloğun ayarlarını okunur bir tanım listesine çevirir.
 *
 * Etiket şemadaki başlıktan gelir. Seçenek adı `x-etiketler` uzantısından gelir.
 * Başlığında "oran" geçen 0 ile 1 arası sayı yüzde yazılır.
 * Açıklamasında ₺ geçen sayı tutar olarak yazılır. Bu yalnız biçimdir, hesap değildir.
 */
import i18next, { type TFunction } from 'i18next';
import { asilTur, siraliAlanlar, type JsonSema } from '@/katalog/semaForm';
import { sayi, tutar, yuzde } from '@/uygulama/bicim';
import { jsonLogicMi } from './bloklar';

export interface AyarSatiri {
  anahtar: string;
  etiket: string;
  deger?: string;
  altSatirlar?: AyarSatiri[];
}

function nesneMi(deger: unknown): deger is Record<string, unknown> {
  return typeof deger === 'object' && deger !== null && !Array.isArray(deger);
}

/** ["a", "b", "c"] → "a, b ve c". */
export function listeyiBirlestir(parcalar: readonly string[], t: TFunction = i18next.t): string {
  if (parcalar.length <= 1) {
    return parcalar.join('');
  }
  const ve = t('yonetim-turler:blok.ve');
  return `${parcalar.slice(0, -1).join(', ')} ${ve} ${parcalar.at(-1) ?? ''}`;
}

/** Şemasız anahtarı okunur yapar: "tanistirma_gecerli" → "Tanistirma gecerli". */
function anahtarEtiketi(anahtar: string): string {
  const metin = anahtar.replace(/[_-]+/g, ' ').trim();
  return metin.charAt(0).toLocaleUpperCase('tr') + metin.slice(1);
}

interface Baglam {
  /** Liste öğesinin başlığı yoksa üst alanın başlığı ve açıklaması kullanılır. */
  baslik: string;
  aciklama: string;
}

function sayiyiYaz(deger: number, baglam: Baglam): string {
  const oranMi = baglam.baslik.toLocaleLowerCase('tr').includes('oran');
  if (oranMi && deger >= 0 && deger <= 1) {
    return yuzde(deger);
  }
  if (baglam.aciklama.includes('₺')) {
    return tutar(deger);
  }
  return sayi(deger);
}

function tekDegeriYaz(sema: JsonSema, deger: unknown, baglam: Baglam, t: TFunction): string {
  if (deger === null || deger === undefined || deger === '') {
    return t('yonetim-turler:blok.bos');
  }
  if (typeof deger === 'boolean') {
    return deger ? t('yonetim-turler:blok.evet') : t('yonetim-turler:blok.hayir');
  }
  if (typeof deger === 'number') {
    return sayiyiYaz(deger, baglam);
  }
  if (typeof deger === 'string') {
    return sema['x-etiketler']?.[deger] ?? deger;
  }
  if (Array.isArray(deger)) {
    if (deger.length === 0) {
      return t('yonetim-turler:blok.listeBos');
    }
    const ogeSemasi = sema.items ?? {};
    const ogeBaglami: Baglam = {
      baslik: ogeSemasi.title ?? baglam.baslik,
      aciklama: ogeSemasi.description ?? baglam.aciklama,
    };
    return listeyiBirlestir(
      deger.map((oge) => tekDegeriYaz(ogeSemasi, oge, ogeBaglami, t)),
      t,
    );
  }
  return JSON.stringify(deger);
}

function satirKur(
  anahtar: string,
  ad: string,
  sema: JsonSema,
  deger: unknown,
  t: TFunction,
): AyarSatiri {
  const etiket = sema.title ?? anahtarEtiketi(ad);
  if (nesneMi(deger) && (asilTur(sema) === 'object' || asilTur(sema) === null)) {
    return { anahtar, etiket, altSatirlar: satirlariKur(sema, deger, anahtar, t) };
  }
  const baglam: Baglam = { baslik: etiket, aciklama: sema.description ?? '' };
  return { anahtar, etiket, deger: tekDegeriYaz(sema, deger, baglam, t) };
}

function satirlariKur(
  sema: JsonSema,
  ayarlar: Record<string, unknown>,
  onEk: string,
  t: TFunction,
): AyarSatiri[] {
  const yol = (ad: string) => (onEk ? `${onEk}.${ad}` : ad);
  const alanlar = siraliAlanlar(sema);
  if (alanlar.length === 0) {
    return Object.entries(ayarlar).map(([ad, deger]) => satirKur(yol(ad), ad, {}, deger, t));
  }
  return alanlar
    .filter(([ad, alt]) => !jsonLogicMi(alt) && ad in ayarlar)
    .map(([ad, alt]) => satirKur(yol(ad), ad, alt, ayarlar[ad], t));
}

/** Ayarları şemanın sırasıyla tanım listesi satırlarına çevirir. */
export function ayarlariListele(
  sema: JsonSema,
  ayarlar: Record<string, unknown>,
  t: TFunction = i18next.t,
): AyarSatiri[] {
  return satirlariKur(sema, ayarlar, '', t);
}
