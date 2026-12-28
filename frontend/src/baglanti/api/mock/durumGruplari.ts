/**
 * Adayın durum gruplarının kuralları. Sunucudaki `crm/durum_gruplari.py` dosyasıyla aynıdır.
 * Grupların içeriği `veri/durumGruplari.json` dosyasındadır. O dosya sunucudaki dosyanın kopyasıdır.
 */
import { haftaGunluTarih } from './bicim';
import type { Sema } from './tipler';
import dosya from './veri/durumGruplari.json';

type Kol = 'segika' | 'istoc';
export type ElleGrup = 'arama' | 'ilgi' | 'tanisma' | 'abonelik';
export type GrupKodu = Sema<'CrmDurumGrubuKodu'>;
export type EskiDurum = Sema<'CrmAdayDurumu'>;
type Metin = string | Record<Kol, string>;
type HamDurum = {
  kod: string;
  ad: string;
  aciklama: Metin;
  sorular?: Partial<Record<Sema<'CrmDurumSorusu'>['alan'], boolean>>;
  kapatir?: boolean;
  bitirir?: boolean;
  projeler?: string[];
};
export type Konu = Sema<'CrmKonu'> & { kart: string };
export type Gruplar = Pick<
  Sema<'CrmAday'>,
  'arama' | 'eposta_durumu' | 'ilgi' | 'tanisma' | 'abonelik' | 'konu' | 'neden'
>;
export type GrupBilgisi = Gruplar & Pick<Sema<'CrmAday'>, 'adim' | 'grup_adi' | 'durum_adi'>;
type Katalog = Omit<Sema<'CrmDurumKatalogu'>, 'konular'> & { konular: Konu[] };

const ELLE: readonly ElleGrup[] = ['arama', 'ilgi', 'tanisma', 'abonelik'];
/** Grubu yazılmamış eski kaydın grupları. */
export const ESKI_DURUMDAN: Record<EskiDurum, { arama: string; ilgi: string }> = {
  yeni: { arama: 'aranacak', ilgi: 'anlatilmadi' },
  gorusuluyor: { arama: 'gorusuldu', ilgi: 'anlatilmadi' },
  uygun: { arama: 'gorusuldu', ilgi: 'ilgileniyor' },
  kayip: { arama: 'gorusuldu', ilgi: 'istemiyor' },
  donustu: { arama: 'gorusuldu', ilgi: 'ilgileniyor' },
};

export const kol = (proje: string): Kol => (proje === 'segika' ? 'segika' : 'istoc');

function katalogKur(k: Kol): Katalog {
  const metin = (m: Metin) => (typeof m === 'string' ? m : m[k]);
  return {
    gruplar: dosya.gruplar.map((g) => ({
      kod: g.kod as GrupKodu,
      ad: metin(g.ad),
      soru: metin(g.soru),
      otomatik: g.otomatik,
      durumlar: (g.durumlar as HamDurum[])
        .filter((d) => !d.projeler || d.projeler.includes(k))
        .map((d) => ({
          kod: d.kod,
          ad: d.ad,
          aciklama: metin(d.aciklama),
          sorular: Object.entries(d.sorular ?? {}).map(([alan, zorunlu]) => ({
            alan: alan as Sema<'CrmDurumSorusu'>['alan'],
            zorunlu,
          })),
          kapatir: d.kapatir ?? false,
          bitirir: d.bitirir ?? false,
        })),
    })),
    konular: dosya.konular[k],
    nedenler: dosya.nedenler[k],
  };
}

const KATALOGLAR: Record<Kol, Katalog> = {
  segika: katalogKur('segika'),
  istoc: katalogKur('istoc'),
};

export const katalog = (proje: string): Katalog => KATALOGLAR[kol(proje)];
export const grupBul = (proje: string, kod: unknown) =>
  katalog(proje).gruplar.find((g) => g.kod === kod) ?? null;
export const durumBul = (proje: string, grup: GrupKodu, kod: unknown) =>
  grupBul(proje, grup)?.durumlar.find((d) => d.kod === kod) ?? null;
export const konuBul = (proje: string, kod: unknown) =>
  katalog(proje).konular.find((x) => x.kod === kod) ?? null;
export const nedenBul = (proje: string, kod: unknown) =>
  katalog(proje).nedenler.find((x) => x.kod === kod) ?? null;

/** Panonun sütunları ve filtrenin adımları, müşterinin yolundaki sırayla. */
export const adimlar = (proje: string): { kod: Sema<'CrmAdayAdimi'>; ad: string }[] => [
  ...ELLE.map((kod) => ({ kod, ad: grupBul(proje, kod)?.ad ?? '' })),
  { kod: 'firsat', ad: 'Fırsat' },
  { kod: 'kapali', ad: 'Kapalı' },
];

function kapatan(proje: string, g: Gruplar) {
  for (const grup of ['arama', 'abonelik', 'ilgi'] as const) {
    const durum = durumBul(proje, grup, g[grup]);
    if (durum?.kapatir) return durum;
  }
  return null;
}

export function genelDurum(proje: string, g: Gruplar): EskiDurum {
  if (kapatan(proje, g)) return 'kayip';
  if (g.abonelik || g.ilgi === 'ilgileniyor') return 'uygun';
  return g.arama === 'gorusuldu' || g.ilgi !== 'anlatilmadi' ? 'gorusuluyor' : 'yeni';
}

export function coz(proje: string, eski: EskiDurum, ham: Partial<Gruplar>): Gruplar {
  const gecerli = (grup: GrupKodu) =>
    durumBul(proje, grup, ham[grup]) ? (ham[grup] ?? null) : null;
  const yazili = ELLE.some((grup) => gecerli(grup));
  const g: Gruplar = {
    arama: gecerli('arama') ?? 'aranacak',
    eposta_durumu: gecerli('eposta_durumu') ?? 'gonderilmedi',
    ilgi: gecerli('ilgi') ?? 'anlatilmadi',
    tanisma: gecerli('tanisma'),
    abonelik: gecerli('abonelik'),
    konu: konuBul(proje, ham.konu)?.kod ?? null,
    neden: nedenBul(proje, ham.neden)?.kod ?? null,
  };
  const uyumlu = yazili && (eski === 'donustu' || genelDurum(proje, g) === eski);
  if (g.arama !== 'aramayin' && !uyumlu) {
    Object.assign(g, ESKI_DURUMDAN[eski], { tanisma: null, abonelik: null, neden: null });
  }
  if (g.ilgi === 'ilgileniyor') g.tanisma ??= 'planlanacak';
  return g;
}

export function grupBilgisi(
  proje: string,
  eski: EskiDurum,
  ham: Partial<Gruplar> = {},
): GrupBilgisi {
  const g = coz(proje, eski, ham);
  if (eski === 'donustu' && g.arama !== 'aramayin') {
    const durum = durumBul(proje, 'abonelik', g.abonelik);
    return durum
      ? { ...g, adim: 'abonelik', grup_adi: 'Abonelik', durum_adi: durum.ad }
      : { ...g, adim: 'firsat', grup_adi: 'Fırsat', durum_adi: 'Fırsata dönüştü' };
  }
  const kapanis = kapatan(proje, g);
  if (kapanis) return { ...g, adim: 'kapali', grup_adi: 'Kapalı', durum_adi: kapanis.ad };
  let adim: ElleGrup = 'abonelik';
  if (g.arama !== 'gorusuldu') adim = 'arama';
  else if (g.ilgi !== 'ilgileniyor') adim = 'ilgi';
  else if (!g.abonelik && !durumBul(proje, 'tanisma', g.tanisma)?.bitirir) adim = 'tanisma';
  return {
    ...g,
    adim,
    grup_adi: grupBul(proje, adim)?.ad ?? '',
    durum_adi: durumBul(proje, adim, g[adim])?.ad ?? 'Seçilmedi',
  };
}

/** Seçilen durumdan sonra kaydın bütün grupları. */
export function degistir(
  proje: string,
  g: Gruplar,
  grup: ElleGrup,
  kod: string,
  cevap: Sema<'CrmDurumCevaplari'>,
): Gruplar {
  const secilen = durumBul(proje, grup, kod);
  const yeni: Gruplar = {
    arama: g.arama,
    eposta_durumu: g.eposta_durumu,
    ilgi: g.ilgi,
    tanisma: g.tanisma,
    abonelik: g.abonelik,
    konu: cevap.konu ?? g.konu,
    neden: null,
  };
  yeni[grup] = kod;
  if (grup === 'arama' && kod === 'numara-yanlis' && cevap.telefon) yeni.arama = 'aranacak';
  if (grup !== 'arama') yeni.arama = 'gorusuldu';
  if (grup === 'tanisma' || grup === 'abonelik') yeni.ilgi = 'ilgileniyor';
  if (grup === 'ilgi' && kod !== 'ilgileniyor') yeni.tanisma = yeni.abonelik = null;
  if (grup === 'tanisma' && !secilen?.bitirir) yeni.abonelik = null;
  if (secilen?.kapatir) return { ...yeni, neden: cevap.neden ?? null };
  if (grup === 'arama' && durumBul(proje, 'ilgi', yeni.ilgi)?.kapatir) yeni.ilgi = 'anlatilmadi';
  if (grup !== 'abonelik' && durumBul(proje, 'abonelik', yeni.abonelik)?.kapatir) {
    yeni.abonelik = null;
  }
  if (yeni.ilgi === 'ilgileniyor') yeni.tanisma ??= 'planlanacak';
  return yeni;
}

/** Kaydın durumu tek yazıda. Örnek: "Arama: Açmadı". */
export const durumEtiketi = (g: GrupBilgisi) =>
  g.adim === 'firsat' ? g.durum_adi : `${g.grup_adi}: ${g.durum_adi}`;

export function huniAdimi(proje: string, g: Gruplar): Sema<'CrmAdayHuniAdimi'>['kod'] {
  if (g.abonelik === 'ucretli' || g.abonelik === 'odeme-gecikti') return 'ucretli';
  if (g.abonelik || durumBul(proje, 'tanisma', g.tanisma)?.bitirir) return 'tanisma';
  if (g.ilgi === 'ilgileniyor') return 'ilgileniyor';
  return g.arama === 'gorusuldu' ? 'gorusuldu' : 'aday';
}

export const randevuVarMi = (g: Gruplar) =>
  Boolean(g.abonelik) || (g.tanisma !== null && g.tanisma !== 'planlanacak');

/** Verilen gün iş günüyse aynı gün, değilse sonraki ilk iş günü. */
export function ilkIsGunu(tarih: string): string {
  const gun = new Date(`${tarih}T00:00:00Z`).getUTCDay();
  return gun === 0 || gun === 6 ? sonrakiIsGunu(tarih) : tarih;
}

/** İlk arama önerisinin cümlesi. Cümle önerilen günü yazar. */
export const ilkAramaMetni = (gun: string, bugun: string) =>
  gun === bugun ? 'Adayı bugün arayın.' : `Adayı ${haftaGunluTarih(gun)} günü arayın.`;

/** Verilen günden sonraki ilk iş günü. Cumartesi ve pazar atlanır. */
export function sonrakiIsGunu(tarih: string): string {
  const gun = new Date(`${tarih}T00:00:00Z`);
  do gun.setUTCDate(gun.getUTCDate() + 1);
  while (gun.getUTCDay() === 0 || gun.getUTCDay() === 6);
  return gun.toISOString().slice(0, 10);
}
