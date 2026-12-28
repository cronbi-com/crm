/**
 * Bölge bilgisi: şehir, ilçe ve iş merkezi. Kurallar sunucudaki `crm/bolge.py` ile aynıdır.
 * Tanınan ad listedeki yazımıyla saklanır. Tanınmayan şehir ve iş merkezi olduğu gibi kalır.
 */
import { sadeMetin } from '../sadeMetin';
import { ILLER, IS_MERKEZLERI } from './crmBolgeVeri';
import type { Sema } from './tipler';

export type Bolge = Record<'sehir' | 'ilce' | 'is_merkezi', string | null>;

const metin = (deger: unknown) => (typeof deger === 'string' && deger ? deger : null);

/** Kaydın ya da formun bölgesi. Yazılmayan alan boştur. */
export const bolgeOku = (kayit: object): Bolge => {
  const k = kayit as Partial<Record<keyof Bolge, unknown>>;
  return { sehir: metin(k.sehir), ilce: metin(k.ilce), is_merkezi: metin(k.is_merkezi) };
};

const ayni = (x: string, y: string) => sadeMetin(x) === sadeMetin(y);

const ilAdi = (metin: string | null) =>
  Object.keys(ILLER).find((ad) => ayni(ad, metin ?? '')) ?? null;

/** Şehrin listedeki yazımı. Tanınmayan şehir olduğu gibi kalır. */
export const sehirYaz = (metin: string) => ilAdi(metin) ?? metin;

function merkezBul(yazilan: string, il: string | null) {
  const uyanlar = IS_MERKEZLERI.filter((m) => [m.ad, ...m.yazimlar].some((y) => ayni(y, yazilan)));
  return uyanlar.find((m) => m.il === il) ?? (uyanlar.length === 1 ? (uyanlar[0] ?? null) : null);
}

/** Üç alanı birlikte denetler. Kendine özgü iş merkezi boş şehri ve ilçeyi doldurur. Çelişkiyi kullanıcı düzeltir. */
export function bolgeyiDuzelt(alanlar: object): { yer: Bolge } | { mesaj: string } {
  let { sehir, ilce, is_merkezi: merkez } = bolgeOku(alanlar);
  let il = ilAdi(sehir);
  sehir = il ?? sehir;
  let bilinen = merkez ? merkezBul(merkez, il) : null;
  // "Laleli" gibi yaygın ad şehri göstermez. Şehir yazılana kadar metin olduğu gibi kalır.
  if (bilinen?.il_sart && !sehir) bilinen = null;
  if (bilinen && sehir && bilinen.il !== sehir) {
    if (!bilinen.il_sart) {
      return {
        mesaj: `${bilinen.ad}, ${bilinen.il} şehrindedir. Şehri ya da iş merkezini düzeltin.`,
      };
    }
    bilinen = null;
  }
  if (bilinen) {
    merkez = bilinen.ad;
    il = bilinen.il;
    sehir = il;
    ilce ??= bilinen.ilce;
  }
  const yazilan = ilce;
  if (yazilan && il) {
    const bulunan = ILLER[il]?.find((ad) => ayni(ad, yazilan));
    if (!bulunan) {
      return { mesaj: `${il} şehrinde “${yazilan}” adlı ilçe yok. Şehri ya da ilçeyi düzeltin.` };
    }
    ilce = bulunan;
  } else if (yazilan && !sehir) {
    const adaylar = Object.entries(ILLER).flatMap(([ad, ilceler]) =>
      ilceler.filter((x) => ayni(x, yazilan)).map((x) => [ad, x] as const),
    );
    const [ilk] = adaylar;
    if (!ilk) return { mesaj: `“${yazilan}” adlı ilçeyi bulamadık. Şehri de yazın.` };
    if (adaylar.length > 1) {
      return { mesaj: `“${ilk[1]}” adlı ilçe birden çok ilde var. Şehri de yazın.` };
    }
    [sehir, ilce] = ilk;
  }
  return { yer: { sehir, ilce, is_merkezi: merkez } };
}

/** `GET /crm/bolgeler` yanıtı. */
export const BOLGELER: Sema<'CrmBolgeler'> = {
  iller: Object.entries(ILLER).map(([ad, ilceler]) => ({ ad, ilceler: [...ilceler] })),
  is_merkezleri: IS_MERKEZLERI.map(({ ad, il, ilce, tur, sektor }) => ({
    ad,
    il,
    ilce,
    tur,
    sektor,
  })),
};
